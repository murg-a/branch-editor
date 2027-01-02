// Servizi · Esportazione — il documento in Word (.docx)
// Si scrive direttamente il formato di Word (OOXML): stili con nome, titoli numerati da Word,
// indice e note di chiusura veri. Chi apre il file cambia uno stile e cambia tutto il testo.

import { strToU8, zipSync, type Zippable } from 'fflate';
import type { StileEsportazione } from '../../motori/temi/esportazione';
import { BASE_DI, proporzione, stileDocumento, valore, type Filetto, type NomeStile, type StileDocumento, type StileParagrafo } from '../../motori/temi/stili-documento';
import { daWoff } from './caratteri';
import { firma, type DocumentoComposto } from './composto';
import { ancoreUsate, atomi, disponi, disponiCon, inizioTesto, type Aspetto, type Conta, type Corredo, type Figura, type Paragrafo, type Tabella, type Voce } from './disposizione';
import type { Impostazioni } from './impostazioni';
import type { Pezzo } from './markdown';
import { linguaPaese, TESTA_XML, xml } from './xml';

/** Nome e codice degli stili. I nomi inglesi sono quelli di Word, che li mostra tradotti. */
const STILI_WORD: Record<NomeStile, [codice: string, nome: string]> = {
  testo: ['Normal', 'Normal'],
  corpo: ['BodyText', 'Body Text'],
  corpoRientro: ['BodyTextFirstIndent', 'Body Text First Indent'],
  inizioCapitolo: ['InizioCapitolo', 'Inizio capitolo'],
  titolo1: ['Heading1', 'heading 1'],
  titolo2: ['Heading2', 'heading 2'],
  titolo3: ['Heading3', 'heading 3'],
  sottotitoloCapitolo: ['SottotitoloCapitolo', 'Sottotitolo del capitolo'],
  titoloFinale: ['TitoloSenzaNumero', 'Titolo senza numero'],
  titoloApertura: ['TOCHeading', 'TOC Heading'],
  titolo: ['Title', 'Title'],
  sottotitolo: ['Subtitle', 'Subtitle'],
  autore: ['Autore', 'Autore'],
  data: ['Date', 'Date'],
  riassunto: ['Riassunto', 'Riassunto'],
  indice1: ['TOC1', 'toc 1'],
  indice2: ['TOC2', 'toc 2'],
  citazione: ['Quote', 'Quote'],
  puntato: ['ListBullet', 'List Bullet'],
  numerato: ['ListNumber', 'List Number'],
  continua: ['ListContinue', 'List Continue'],
  codice: ['Codice', 'Codice'],
  stacco: ['Stacco', 'Stacco'],
  figura: ['Figura', 'Figura'],
  didascalia: ['Caption', 'caption'],
  cella: ['TestoTabella', 'Testo tabella'],
  cellaTestata: ['TestataTabella', 'Testata tabella'],
  cellaNumero: ['NumeroInTabella', 'Numero in tabella'],
  bibliografia: ['Bibliography', 'Bibliography'],
  nota: ['EndnoteText', 'endnote text'],
  testatina: ['Header', 'header'],
  piede: ['Footer', 'footer'],
};
/** Il paragrafo che si scrive dopo (Invio). */
/** Il paragrafo vuoto che fa scendere il titolo di un capitolo (Narrativa). */
const SPAZIO_CAPITOLO = 'SpazioCapitolo';
const SEGUENTE: Partial<Record<NomeStile, NomeStile>> = { titolo1: 'corpo', titolo2: 'corpo', titolo3: 'corpo', titoloFinale: 'corpo', inizioCapitolo: 'corpoRientro', corpo: 'corpoRientro', sottotitoloCapitolo: 'corpo', titolo: 'sottotitolo', figura: 'didascalia', didascalia: 'corpo', citazione: 'corpo' };
/** Gli stili in vista nella barra di Word. */
const IN_VISTA: NomeStile[] = ['corpo', 'titolo1', 'titolo2', 'titolo3', 'titolo', 'sottotitolo', 'autore', 'citazione', 'puntato', 'numerato', 'didascalia', 'titoloFinale', 'bibliografia', 'codice'];

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const SPAZI = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;

/** Ventesimi di punto. */
const pt = (x: number) => Math.round(x * 20);
const mm = (x: number) => Math.round(x * 56.6929);
const emu = (x: number) => Math.round(x * 36000);
const esa = (c: string) => c.replace('#', '').toUpperCase();

export function inWord(c: DocumentoComposto, imp: Impostazioni, stile: StileEsportazione, corredo: Corredo): Uint8Array {
  const d = stileDocumento(stile.id);
  const lingua = linguaPaese(c.lingua);
  const conta: Conta = { elenchi: 0 };
  const file: Zippable = {};
  const metti = (nome: string, testo: string) => (file[nome] = strToU8(TESTA_XML + testo));
  const accento = d.numeri.colore ?? '#1b1d20';
  const colore = (x: string) => (x === accento ? `<w:color w:val="${esa(x)}" w:themeColor="accent1"/>` : `<w:color w:val="${esa(x)}"/>`);
  const larghezzaTesto = d.pagina.larghezza - d.pagina.sinistra - d.pagina.destra;

  // --- Collegamenti fra le parti del file (immagini e indirizzi)
  interface Legami {
    voci: string[];
    perIndirizzo: Map<string, string>;
  }
  const nuovoLegame = (l: Legami, tipo: string, meta: string, esterno = false): string => {
    const chiave = tipo + meta;
    const gia = l.perIndirizzo.get(chiave);
    if (gia) return gia;
    const id = 'rId' + (l.voci.length + 1);
    l.voci.push(`<Relationship Id="${id}" Type="${R}/${tipo}" Target="${xml(meta)}"${esterno ? ' TargetMode="External"' : ''}/>`);
    l.perIndirizzo.set(chiave, id);
    return id;
  };
  const scriviLegami = (nome: string, l: Legami) => metti(nome, `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.voci.join('')}</Relationships>`);
  const nuovi = (): Legami => ({ voci: [], perIndirizzo: new Map() });
  const legami = nuovi();
  const legamiNote = nuovi();

  const usate = ancoreUsate([...c.corpo, ...c.note.flat(), ...c.riassunto]);
  const titoli = new Set(c.indice.map((v) => v.id));
  const nomeSegnalibro = (id: string) => (titoli.has(id) ? '_Toc_' : '_Ref_') + id.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 30);
  let segnalibri = 0;
  const conSegnalibro = (id: string | undefined, dentro: string): string => {
    if (!id || !(usate.has(id) || (titoli.has(id) && imp.indice))) return dentro;
    const n = ++segnalibri;
    return `<w:bookmarkStart w:id="${n}" w:name="${nomeSegnalibro(id)}"/>${dentro}<w:bookmarkEnd w:id="${n}"/>`;
  };

  // --- Testo
  const aspetto = (f: Aspetto): string => {
    const r = `${f.codice ? '<w:rStyle w:val="CodiceNelTesto"/>' : f.fonte ? '<w:rStyle w:val="FonteDellaCitazione"/>' : ''}${f.grassetto ? '<w:b/>' : ''}${f.corsivo ? '<w:i/>' : ''}${f.barrato ? '<w:strike/>' : ''}`;
    return r && `<w:rPr>${r}</w:rPr>`;
  };
  const corsa = (testo: string, proprieta = '') => `<w:r>${proprieta}${testo.split('\t').map((t) => (t ? `<w:t xml:space="preserve">${xml(t)}</w:t>` : '')).join('<w:tab/>')}</w:r>`;
  const campo = (istruzione: string, risultato: string, proprieta = '', sporco = false) =>
    `<w:r>${proprieta}<w:fldChar w:fldCharType="begin"${sporco ? ' w:dirty="true"' : ''}/></w:r><w:r>${proprieta}<w:instrText xml:space="preserve"> ${istruzione} </w:instrText></w:r><w:r>${proprieta}<w:fldChar w:fldCharType="separate"/></w:r>${corsa(risultato, proprieta)}<w:r>${proprieta}<w:fldChar w:fldCharType="end"/></w:r>`;
  let disegni = 0;
  const disegno = (src: string, alt: string, legame: Legami, larghezzaMax: number, altezzaMax: number): string | null => {
    const im = corredo.immagini.get(src);
    if (!im) return null;
    const nome = `media/immagine${[...corredo.immagini.keys()].indexOf(src) + 1}.${im.tipo}`;
    file['word/' + nome] = [im.dati, { level: 0 }];
    const id = nuovoLegame(legame, 'image', nome);
    // 96 pixel per pollice, ma dentro la larghezza del testo.
    const naturale = { l: (im.larghezza / 96) * 25.4, a: (im.altezza / 96) * 25.4 };
    const scala = Math.min(1, larghezzaMax / naturale.l, altezzaMax / naturale.a);
    const cx = emu(naturale.l * scala);
    const cy = emu(naturale.a * scala);
    const n = ++disegni;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Immagine ${n}" descr="${xml(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="Immagine ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  // Una nota è una sola: se il testo la richiama due volte (o la richiama il riassunto), gli altri
  // richiami sono riferimenti incrociati al primo.
  const noteScritte = new Set<number>();
  let soloRimandi = false;
  const nota = (n: number): string => {
    const stileNota = '<w:rPr><w:rStyle w:val="EndnoteReference"/></w:rPr>';
    if (soloRimandi || noteScritte.has(n)) return campo(`NOTEREF _Nota_${n} \\h`, String(n), stileNota);
    noteScritte.add(n);
    const s = ++segnalibri;
    return `<w:bookmarkStart w:id="${s}" w:name="_Nota_${n}"/><w:r>${stileNota}<w:endnoteReference w:id="${n}"/></w:r><w:bookmarkEnd w:id="${s}"/>`;
  };
  const scriviPezzi = (pezzi: readonly Pezzo[], legame: Legami): string => {
    let out = '';
    for (const a of atomi(pezzi)) {
      if (a.a === 'acapo') out += '<w:r><w:br/></w:r>';
      else if (a.a === 'nota') out += nota(a.numero);
      else if (a.a === 'immagine') out += disegno(a.src, a.alt, legame, larghezzaTesto, 120) ?? corsa(`[Immagine: ${a.src}]`);
      else {
        const r = corsa(a.testo, aspetto(a.aspetto));
        if (!a.link) out += r;
        else if (a.link.startsWith('#')) out += `<w:hyperlink w:anchor="${nomeSegnalibro(a.link.slice(1))}">${r}</w:hyperlink>`;
        else if (/^(https?|mailto|ftp):/i.test(a.link)) out += `<w:hyperlink r:id="${nuovoLegame(legame, 'hyperlink', indirizzo(a.link), true)}">${r}</w:hyperlink>`;
        else out += r;
      }
    }
    return out;
  };

  // --- Numerazioni: 1 = titoli, 2 = punti, 3 = numeri; poi una per ogni elenco numerato
  const elenchi: string[] = [];
  const numeroElenco = new Map<string, number>();
  const quale = (e: NonNullable<Paragrafo['elenco']>): number => {
    if (!e.ordinato) return 2;
    const gia = numeroElenco.get(String(e.elenco));
    if (gia) return gia;
    const n = 4 + elenchi.length;
    elenchi.push(`<w:num w:numId="${n}"><w:abstractNumId w:val="3"/><w:lvlOverride w:ilvl="${e.livello}"><w:startOverride w:val="${e.inizio}"/></w:lvlOverride></w:num>`);
    numeroElenco.set(String(e.elenco), n);
    return n;
  };
  // Word conta da solo i titoli: se un numero di Branch non sarebbe lo stesso (un ## prima del
  // primo #) lo si scrive a mano.
  const conteggio = { primo: 0, secondo: 0 };
  const senzaPrimi = !c.corpo.some((b) => b.b === 'titolo' && b.livello === 1);
  const numeroAutomatico = (livello: number): string => {
    if (livello === 1) {
      conteggio.primo++;
      conteggio.secondo = 0;
      return String(conteggio.primo);
    }
    conteggio.secondo++;
    return senzaPrimi ? String(conteggio.secondo) : `${conteggio.primo}.${conteggio.secondo}`;
  };

  // --- Paragrafi
  const spazio = (prima?: number, dopo?: number) => (prima === undefined && dopo === undefined ? '' : `<w:spacing${prima === undefined ? '' : ` w:before="${pt(prima)}"`}${dopo === undefined ? '' : ` w:after="${pt(dopo)}"`}/>`);
  interface Extra {
    nuovaPagina?: boolean;
    /** Spazio aggiunto sotto o sopra, accanto a una tabella. */
    prima?: number;
    dopo?: number;
    sezione?: string;
    /** Riquadro fermo in un punto della pagina (data in fondo al frontespizio). */
    riquadro?: string;
  }
  const paragrafo = (p: Paragrafo, legame: Legami, x: Extra = {}, testaTesto = ''): string => {
    let numerazione = '';
    let davanti = testaTesto;
    if (p.elenco) numerazione = `<w:numPr><w:ilvl w:val="${p.elenco.livello}"/><w:numId w:val="${quale(p.elenco)}"/></w:numPr>`;
    else if (p.titolo && imp.numeri && p.titolo.livello <= 2) {
      const auto = numeroAutomatico(p.titolo.livello);
      if (auto !== p.titolo.numero) {
        numerazione = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>';
        if (p.titolo.numero) davanti += corsa(p.titolo.numero + '  ');
      }
    }
    const codice = p.titolo && p.titolo.livello > 3 ? 'Heading' + p.titolo.livello : STILI_WORD[p.stile][0];
    const proprieta =
      `<w:pStyle w:val="${codice}"/>` +
      (p.conSeguente ? '<w:keepNext/>' : '') +
      (x.nuovaPagina || p.nuovaPagina ? '<w:pageBreakBefore/>' : x.nuovaPagina === false ? '<w:pageBreakBefore w:val="0"/>' : '') +
      (x.riquadro ?? '') +
      numerazione +
      spazio(x.prima ?? p.prima, x.dopo ?? p.dopo) +
      (p.sinistra === undefined && p.primaRiga === undefined ? '' : `<w:ind${p.sinistra === undefined ? '' : ` w:left="${mm(p.sinistra)}"`}${p.primaRiga === undefined ? '' : ` w:firstLine="${mm(p.primaRiga)}"`}/>`) +
      (x.sezione ?? '');
    return `<w:p><w:pPr>${proprieta}</w:pPr>${conSegnalibro(p.ancora, davanti + scriviPezzi(p.pezzi, legame))}</w:p>`;
  };
  const figura = (f: Figura, legame: Legami, x: Extra = {}): string => {
    const im = disegno(f.src, f.alt, legame, larghezzaTesto, 120) ?? corsa(`[Immagine: ${f.src}]`);
    const scritta = f.didascalia.length > 0;
    const didascalia = f.numero || scritta;
    const corpo = `<w:p><w:pPr><w:pStyle w:val="Figura"/>${didascalia ? '' : '<w:keepNext w:val="0"/>'}${x.nuovaPagina ? '<w:pageBreakBefore/>' : ''}${spazio(x.prima, didascalia ? undefined : valore(d, 'didascalia', 'dopo'))}</w:pPr>${conSegnalibro(f.ancora, im)}</w:p>`;
    if (!didascalia) return corpo;
    const forte = `<w:rPr>${d.sillabazione ? '<w:i/>' : '<w:b/>'}</w:rPr>`;
    const numero = f.numero ? corsa('Figura ', forte) + campo('SEQ Figura \\* ARABIC', String(f.numero), forte) + corsa('.', forte) + (scritta ? corsa(' ') : '') : '';
    return corpo + `<w:p><w:pPr><w:pStyle w:val="Caption"/>${spazio(undefined, x.dopo)}</w:pPr>${numero}${scriviPezzi(f.didascalia, legame)}</w:p>`;
  };
  const tabella = (t: Tabella, legame: Legami): string => {
    const larga = larghezzaTesto - d.tabella.sinistra;
    const colonne = t.colonne.map((k) => mm(larga * k.larghezza));
    // Una tabella corta resta su una pagina sola.
    const unita = t.righe.length <= 15;
    const cella = (testo: Pezzo[] | undefined, k: number, testata: boolean, insieme: boolean, ancora?: string) => {
      const col = t.colonne[k];
      const destra = col.numerica && !col.allinea;
      const stileCella = testata ? 'TestataTabella' : destra ? 'NumeroInTabella' : 'TestoTabella';
      const diretto = testata && destra ? `<w:ind w:right="${mm(d.stili.cellaNumero.destra ?? 0)}"/><w:jc w:val="right"/>` : col.allinea ? `<w:jc w:val="${col.allinea}"/>` : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${colonne[k]}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="${stileCella}"/>${insieme && !testata ? '<w:keepNext/>' : ''}${diretto}</w:pPr>${conSegnalibro(ancora, scriviPezzi(testo ?? [], legame))}</w:p></w:tc>`;
    };
    const riga = (r: Pezzo[][], testata: boolean, prima: boolean, insieme = true) =>
      `<w:tr><w:trPr><w:cantSplit/>${testata ? '<w:tblHeader/>' : ''}</w:trPr>${t.colonne.map((_, k) => cella(r[k], k, testata, insieme, prima && k === 0 ? t.ancora : undefined)).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TabellaBranch"/><w:tblW w:w="${colonne.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${d.tabella.sinistra ? `<w:tblInd w:w="${mm(d.tabella.sinistra)}" w:type="dxa"/>` : ''}<w:tblLayout w:type="fixed"/><w:tblLook w:val="0420" w:firstRow="${t.testa ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${colonne.map((k) => `<w:gridCol w:w="${k}"/>`).join('')}</w:tblGrid>${t.testa ? riga(t.testa, true, true) : ''}${t.righe.map((r, k) => riga(r, false, !t.testa && !k, unita && k < t.righe.length - 1)).join('')}</w:tbl>`;
  };
  /** Una sequenza di voci; la prima può cominciare una pagina (e allora senza spazio sopra). */
  const sequenza = (voci: readonly Voce[], legame: Legami, primaVoce: Extra = {}): string => {
    let out = '';
    voci.forEach((v, k) => {
      const prec = voci[k - 1];
      const seg = voci[k + 1];
      const x: Extra = k === 0 ? { ...primaVoce } : {};
      if (v.v === 'tabella') {
        // Due tabelle di fila in Word diventerebbero una; e una pagina non può cominciare da sé.
        if (prec?.v === 'tabella' || x.nuovaPagina) out += `<w:p><w:pPr><w:pStyle w:val="TestoTabella"/>${x.nuovaPagina ? '<w:pageBreakBefore/>' : ''}</w:pPr></w:p>`;
        out += tabella(v, legame);
        if (!seg) out += '<w:p><w:pPr><w:pStyle w:val="TestoTabella"/></w:pPr></w:p>';
        return;
      }
      const stileV: NomeStile = v.v === 'figura' ? 'figura' : v.stile;
      // Le tabelle di Word non hanno spazio intorno: lo mettono i paragrafi vicini.
      if (prec?.v === 'tabella') x.prima = Math.max(d.tabella.dopo, valore(d, stileV, 'prima') ?? 0);
      if (seg?.v === 'tabella') x.dopo = Math.max(d.tabella.prima, valore(d, v.v === 'figura' ? 'didascalia' : stileV, 'dopo') ?? 0);
      // In cima alla pagina Word può ignorare lo spazio sopra un titolo: a far scendere il capitolo
      // è un paragrafo vuoto con il suo stile, e il salto di pagina lo fa lui.
      if (v.v === 'paragrafo' && v.titolo?.livello === 1 && d.stili.titolo1.nuovaPagina) {
        out += `<w:p><w:pPr><w:pStyle w:val="${SPAZIO_CAPITOLO}"/>${x.nuovaPagina === false ? '<w:pageBreakBefore w:val="0"/>' : ''}</w:pPr></w:p>`;
        x.nuovaPagina = false;
        x.prima = 0;
      }
      out += v.v === 'figura' ? figura(v, legame, x) : paragrafo(v, legame, x);
    });
    return out;
  };

  // --- Sezioni: il frontespizio non ha numeri di pagina, il resto sì
  const pagina = (m: { alto: number; destra: number; basso: number; sinistra: number }) =>
    `<w:pgSz w:w="${mm(d.pagina.larghezza)}" w:h="${mm(d.pagina.altezza)}"/><w:pgMar w:top="${mm(m.alto)}" w:right="${mm(m.destra)}" w:bottom="${mm(m.basso)}" w:left="${mm(m.sinistra)}" w:header="${mm(d.testatina)}" w:footer="${mm(d.piede)}" w:gutter="0"/>`;
  const semplice = (stileP: NomeStile, testo: string, x: Extra = {}) => `<w:p><w:pPr><w:pStyle w:val="${STILI_WORD[stileP][0]}"/>${x.riquadro ?? ''}${spazio(x.prima, x.dopo)}${x.sezione ?? ''}</w:pPr>${testo}</w:p>`;
  const righe = (l: readonly string[]) => l.map((t) => corsa(t)).join('<w:r><w:br/></w:r>');

  const riassunto = (): string => {
    soloRimandi = true;
    const r = sequenza(disponiCon(c.riassunto, 'riassunto', d, conta), legami);
    soloRimandi = false;
    return r;
  };
  let apertura = '';
  const sezioneFrontespizio = (m: { alto: number; destra: number; basso: number; sinistra: number }) => `<w:sectPr>${pagina(m)}</w:sectPr>`;
  const riquadro = (x: string, largo: number) => `<w:framePr w:w="${mm(largo)}" w:hSpace="0" w:wrap="around" w:vAnchor="margin" ${x} w:yAlign="bottom"/>`;
  if (imp.frontespizio) {
    if (stile.apertura === 'testata') {
      apertura += semplice('titolo', corsa(c.titolo));
      // Il sommario sotto il titolo: il riassunto, o il sottotitolo se manca.
      if (c.riassunto.length) apertura += riassunto();
      else if (c.sottotitolo) apertura += semplice('sottotitolo', corsa(c.sottotitolo));
      if (c.autori.length || c.data) {
        const data = c.data ? corsa((c.autori.length ? '   ' : '') + c.data, `<w:rPr><w:b w:val="0"/><w:color w:val="5C616A"/></w:rPr>`) : '';
        apertura += semplice('autore', (c.autori.length ? corsa(firma(c.autori)) : '') + data);
      }
    } else if (d.copertina) {
      const k = d.copertina;
      const dentro = semplice('titolo', corsa(c.titolo)) + (c.sottotitolo ? semplice('sottotitolo', corsa(c.sottotitolo)) : '');
      // Un millimetro in più per lato: nessun filo bianco sul bordo del foglio.
      const larga = mm(d.pagina.larghezza + 2);
      const m = mm(k.margine + 1);
      const sopra = mm(k.margine);
      apertura += `<w:tbl><w:tblPr><w:tblW w:w="${larga}" w:type="dxa"/><w:tblInd w:w="${-mm(1)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="${m}" w:type="dxa"/><w:right w:w="${m}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${larga}"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="${mm(k.altezza)}" w:hRule="atLeast"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${larga}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${esa(k.colore)}" w:themeFill="accent1"/><w:tcMar><w:top w:w="${sopra}" w:type="dxa"/><w:left w:w="${m}" w:type="dxa"/><w:bottom w:w="${sopra}" w:type="dxa"/><w:right w:w="${m}" w:type="dxa"/></w:tcMar></w:tcPr>${dentro}</w:tc></w:tr></w:tbl>`;
      const posto = riquadro(`w:hAnchor="page" w:x="${mm(d.pagina.sinistra)}"`, larghezzaTesto);
      if (c.autori.length) apertura += semplice('autore', righe(c.autori), { riquadro: posto });
      if (c.data) apertura += semplice('data', corsa(c.data), { riquadro: posto });
      apertura += semplice('testo', '', { sezione: sezioneFrontespizio({ alto: 0, destra: 0, basso: k.margine, sinistra: 0 }) });
    } else {
      if (c.autori.length) apertura += semplice('autore', righe(c.autori));
      apertura += semplice('titolo', corsa(c.titolo));
      if (c.sottotitolo) apertura += semplice('sottotitolo', corsa(c.sottotitolo));
      if (c.data) apertura += semplice('data', corsa(c.data), { riquadro: riquadro('w:hAnchor="margin" w:xAlign="center"', larghezzaTesto) });
      apertura += semplice('testo', '', { sezione: sezioneFrontespizio(d.pagina) });
    }
  }
  // Il primo titolo di una pagina non ha spazio sopra, e nella prima pagina non la salta.
  let preliminari = '';
  const primoDiPagina: Extra = { prima: 0 };
  const titoloApertura = (testo: string): string => {
    const primo = !preliminari && stile.apertura !== 'testata';
    return paragrafo({ v: 'paragrafo', stile: 'titoloApertura', pezzi: [{ t: 'testo', testo }] }, legami, primo ? primoDiPagina : {}).replace('<w:pStyle w:val="TOCHeading"/>', primo && d.stili.titoloApertura.nuovaPagina ? '<w:pStyle w:val="TOCHeading"/><w:pageBreakBefore w:val="0"/>' : '<w:pStyle w:val="TOCHeading"/>');
  };
  if (imp.frontespizio && stile.nomeRiassunto && c.riassunto.length) preliminari += titoloApertura(stile.nomeRiassunto) + riassunto();
  // Nell'indice la parola «Note» è più corta della colonna dei numeri, e la tabulazione la
  // scambierebbe per un numero: qualche spazio fisso in coda la fa passare oltre.
  const colonna = d.stili.indice1.tabulazioni?.[0].mm ?? 0;
  const em = (valore(d, 'indice1', 'corpo') ?? 12) * 0.3528;
  const coda = imp.numeri && imp.indice ? '\u00a0'.repeat(Math.max(0, Math.ceil((colonna / em - 1.95) / 0.23) + 1)) : '';
  if (imp.indice && c.indice.length) {
    const voci = c.indice.map((v, k) => {
      const n = corredo.pagine.get(v.id);
      const segnalibro = nomeSegnalibro(v.id);
      const inizio = k ? '' : '<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>';
      const fine = k === c.indice.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : '';
      return `<w:p><w:pPr><w:pStyle w:val="TOC${v.livello}"/></w:pPr>${inizio}<w:hyperlink w:anchor="${segnalibro}" w:history="1">${corsa((v.numero ? v.numero + '\t' : '') + v.testo + (v.id === 'note' ? coda : '') + '\t')}${campo(`PAGEREF ${segnalibro} \\h`, n ? String(n) : '')}</w:hyperlink>${fine}</w:p>`;
    });
    preliminari += `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>${titoloApertura('Indice')}${voci.join('')}</w:sdtContent></w:sdt>`;
  }

  // --- Testo, bibliografia, note
  const corpo = disponi(c.corpo, d, conta);
  const inTesta = !apertura && !preliminari;
  const nuova = !inTesta && stile.apertura !== 'testata';
  const primo: Extra = {};
  const v0 = corpo[0];
  if (preliminari && nuova) primo.nuovaPagina = true;
  // Narrativa: il primo capitolo, se è già in cima a una pagina nuova, non ne salta un'altra.
  else if (d.stili.titolo1.nuovaPagina && !preliminari && v0?.v === 'paragrafo' && v0.titolo?.livello === 1) primo.nuovaPagina = false;
  if (v0?.v === 'paragrafo' && v0.titolo && !d.stili.titolo1.nuovaPagina) primo.prima = 0;
  let testo = sequenza(corpo, legami, primo);
  const titoloFinale = (t: string, id: string, nuovaPagina: boolean) => paragrafo({ v: 'paragrafo', stile: 'titoloFinale', pezzi: [{ t: 'testo', testo: t === 'Note' ? t + coda : t }], ancora: id }, legami, nuovaPagina ? { nuovaPagina, prima: 0 } : {});
  if (c.bibliografia.length)
    testo += titoloFinale('Bibliografia', 'bibliografia', d.finaleSuPaginaNuova) + c.bibliografia.map((p) => paragrafo({ v: 'paragrafo', stile: 'bibliografia', pezzi: p }, legami)).join('');
  if (c.note.length) testo += titoloFinale('Note', 'note', d.finaleSuPaginaNuova && !c.bibliografia.length);

  const numeroDiPagina = campo('PAGE', '1');
  const conTitolo = d.bordi === 'titoloENumeroSotto';
  const piede = (titolo: boolean) =>
    `<w:ftr ${SPAZI}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${conTitolo ? (titolo ? corsa(c.titolo, '<w:rPr><w:i/></w:rPr>') : '') + '<w:r><w:tab/></w:r>' : ''}${numeroDiPagina}</w:p></w:ftr>`;
  metti('word/footer1.xml', piede(true));
  const fondo = nuovoLegame(legami, 'footer', 'footer1.xml');
  let riferimenti = `<w:footerReference w:type="default" r:id="${fondo}"/>`;
  if (conTitolo) {
    metti('word/footer2.xml', piede(false));
    riferimenti += `<w:footerReference w:type="first" r:id="${nuovoLegame(legami, 'footer', 'footer2.xml')}"/>`;
  }
  if (d.bordi === 'titoloSopraNumeroADestra') {
    metti('word/header1.xml', `<w:hdr ${SPAZI}><w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>${corsa(c.titolo)}</w:p></w:hdr>`);
    riferimenti = `<w:headerReference w:type="default" r:id="${nuovoLegame(legami, 'header', 'header1.xml')}"/>` + riferimenti;
  }
  const ultima = `<w:sectPr>${riferimenti}<w:endnotePr><w:numFmt w:val="decimal"/></w:endnotePr>${pagina(d.pagina)}${conTitolo ? '<w:titlePg/>' : ''}</w:sectPr>`;
  metti('word/document.xml', `<w:document ${SPAZI}><w:body>${apertura}${preliminari}${testo}${ultima}</w:body></w:document>`);

  // --- Note di chiusura
  const voceNota = (blocchi: DocumentoComposto['note'][number], n: number): string => {
    const voci = disponiCon(blocchi, 'nota', d, conta);
    const segno = '<w:r><w:rPr><w:rStyle w:val="EndnoteReference"/><w:vertAlign w:val="baseline"/></w:rPr><w:endnoteRef/></w:r><w:r><w:tab/></w:r>';
    const [uno, ...altre] = voci;
    const prima: Paragrafo = uno?.v === 'paragrafo' && uno.stile === 'nota' ? uno : { v: 'paragrafo', stile: 'nota', pezzi: [] };
    const resto = prima === uno ? altre : voci;
    // I capoversi dopo il primo si allineano al testo, non al numero.
    const seguenti = sequenza(resto.map((v) => (v.v === 'paragrafo' && v.stile === 'nota' ? { ...v, primaRiga: 0 } : v)), legamiNote);
    return `<w:endnote w:id="${n}">${paragrafo(prima, legamiNote, {}, segno)}${seguenti}</w:endnote>`;
  };
  const vuota = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
  metti(
    'word/endnotes.xml',
    `<w:endnotes ${SPAZI}><w:endnote w:type="separator" w:id="-1">${vuota}</w:endnote><w:endnote w:type="continuationSeparator" w:id="0">${vuota}</w:endnote>${c.note.map((b, k) => voceNota(b, k + 1)).join('')}</w:endnotes>`,
  );

  // --- Stili
  metti('word/styles.xml', stiliWord(d, imp, lingua, colore));
  metti('word/numbering.xml', numerazioni(d, imp, senzaPrimi, colore, elenchi));
  metti(
    'word/settings.xml',
    `<w:settings xmlns:w="${W}"><w:zoom w:percent="100"/><w:embedTrueTypeFonts/><w:saveSubsetFonts/>${d.sillabazione ? '<w:autoHyphenation/>' : ''}<w:defaultTabStop w:val="709"/><w:characterSpacingControl w:val="doNotCompress"/><w:endnotePr><w:pos w:val="docEnd"/><w:numFmt w:val="decimal"/><w:endnote w:id="-1"/><w:endnote w:id="0"/></w:endnotePr><w:compat><w:doNotExpandShiftReturn/><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/><w:compatSetting w:name="overrideTableStyleFontSizeAndJustification" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/><w:compatSetting w:name="enableOpenTypeFeatures" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/><w:compatSetting w:name="doNotFlipMirrorIndents" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/></w:compat><w:themeFontLang w:val="${lingua.lingua}${lingua.paese && '-' + lingua.paese}"/><w:clrSchemeMapping w:bg1="light1" w:t1="dark1" w:bg2="light2" w:t2="dark2" w:accent1="accent1" w:accent2="accent2" w:accent3="accent3" w:accent4="accent4" w:accent5="accent5" w:accent6="accent6" w:hyperlink="hyperlink" w:followedHyperlink="followedHyperlink"/></w:settings>`,
  );
  metti('word/theme/theme1.xml', tema(stile.nome, accento, d));

  // --- Caratteri dentro il file
  const usati = new Set<string>(Object.values(d.stili).map((s) => s.famiglia).filter((f) => f !== undefined));
  const legamiCaratteri = nuovi();
  const famiglie = [...usati].map((f) => {
    const miei = corredo.caratteri.filter((x) => x.famiglia === f);
    const dentro = miei
      .map((x, k) => {
        const nome = `fonts/${f.replace(/ /g, '')}${k + 1}.odttf`;
        const chiave = chiaveCarattere(f + k);
        file['word/' + nome] = offusca(daWoff(x.woff), chiave);
        const posto = x.grassetto ? (x.corsivo ? 'embedBoldItalic' : 'embedBold') : x.corsivo ? 'embedItalic' : 'embedRegular';
        return { posto, xml: `<w:${posto} r:id="${nuovoLegame(legamiCaratteri, 'font', nome)}" w:fontKey="${chiave}"/>` };
      })
      .sort((a, b) => ORDINE_CARATTERI.indexOf(a.posto) - ORDINE_CARATTERI.indexOf(b.posto));
    const [alternativa, famiglia, passo] = f === 'EB Garamond' ? ['Garamond', 'roman', 'variable'] : f === 'Martian Mono' ? ['Consolas', 'modern', 'fixed'] : ['Arial', 'swiss', 'variable'];
    return `<w:font w:name="${f}"><w:altName w:val="${alternativa}"/><w:charset w:val="00"/><w:family w:val="${famiglia}"/><w:pitch w:val="${passo}"/>${dentro.map((x) => x.xml).join('')}</w:font>`;
  });
  metti('word/fontTable.xml', `<w:fonts xmlns:w="${W}" xmlns:r="${R}">${famiglie.join('')}</w:fonts>`);
  if (legamiCaratteri.voci.length) scriviLegami('word/_rels/fontTable.xml.rels', legamiCaratteri);
  if (legamiNote.voci.length) scriviLegami('word/_rels/endnotes.xml.rels', legamiNote);

  for (const [tipo, meta] of [['styles', 'styles.xml'], ['numbering', 'numbering.xml'], ['settings', 'settings.xml'], ['fontTable', 'fontTable.xml'], ['endnotes', 'endnotes.xml'], ['theme', 'theme/theme1.xml']]) nuovoLegame(legami, tipo, meta);
  scriviLegami('word/_rels/document.xml.rels', legami);
  metti(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${R}/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  const adesso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  metti(
    'docProps/core.xml',
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(c.titolo)}</dc:title>${c.sottotitolo ? `<dc:subject>${xml(c.sottotitolo)}</dc:subject>` : ''}<dc:creator>${xml(c.autori.join('; '))}</dc:creator><dc:language>${lingua.lingua}${lingua.paese && '-' + lingua.paese}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${adesso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${adesso}</dcterms:modified></cp:coreProperties>`,
  );
  metti('docProps/app.xml', '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Branch</Application></Properties>');

  const parte = (nome: string, tipo: string) => (file[nome] ? `<Override PartName="/${nome}" ContentType="application/vnd.openxmlformats-officedocument.${tipo}+xml"/>` : '');
  const ml = 'wordprocessingml.';
  const tipi =
    TESTA_XML +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${[
      parte('word/document.xml', ml + 'document.main'),
      parte('word/styles.xml', ml + 'styles'),
      parte('word/numbering.xml', ml + 'numbering'),
      parte('word/settings.xml', ml + 'settings'),
      parte('word/fontTable.xml', ml + 'fontTable'),
      parte('word/endnotes.xml', ml + 'endnotes'),
      parte('word/header1.xml', ml + 'header'),
      parte('word/footer1.xml', ml + 'footer'),
      parte('word/footer2.xml', ml + 'footer'),
      parte('word/theme/theme1.xml', 'theme'),
      parte('docProps/app.xml', 'extended-properties'),
    ].join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  // L'elenco dei contenuti va per primo nel file.
  return zipSync({ '[Content_Types].xml': strToU8(tipi), ...file }, { level: 6 });
}

/** Un indirizzo scritto in modo che Word lo accetti (niente spazi). */
function indirizzo(u: string): string {
  try {
    return new URL(u).href;
  } catch {
    return encodeURI(u);
  }
}

// ---------------------------------------------------------------------------
// Stili

function bordo(nome: string, f: Filetto | undefined): string {
  return f ? `<w:${nome} w:val="single" w:sz="${Math.max(2, Math.round(f.pt * 8))}" w:space="${Math.round(f.spazio)}" w:color="${esa(f.colore)}"/>` : '';
}

/** Proprietà di paragrafo di uno stile, nell'ordine che Word pretende. */
function diParagrafo(d: StileDocumento, nome: NomeStile, numerazione: string, numeri: boolean): string {
  const s = d.stili[nome];
  const tabulazioni = s.tabulazioni?.filter((t) => numeri || t.tipo !== 'left' || (nome !== 'indice1' && nome !== 'indice2'));
  // Paragrafi vicini con lo stesso filetto formano un gruppo: «between» lo ripete fra uno e l'altro.
  const bordi = bordo('top', s.sopra) + bordo('left', s.accanto) + (nome === 'indice1' || nome === 'indice2' ? bordo('between', s.sopra) : '');
  const riga = s.corpo !== undefined || s.interlinea !== undefined || s.famiglia !== undefined;
  const spazi = `${s.prima === undefined ? '' : ` w:before="${pt(s.prima)}"`}${s.dopo === undefined ? '' : ` w:after="${pt(s.dopo)}"`}${riga ? ` w:line="${Math.round(proporzione(d, nome) * 240)}" w:lineRule="auto"` : ''}`;
  const prima = s.primaRiga;
  const rientri = `${s.sinistra === undefined ? '' : ` w:left="${mm(s.sinistra)}"`}${s.destra === undefined ? '' : ` w:right="${mm(s.destra)}"`}${prima === undefined ? '' : prima < 0 ? ` w:hanging="${mm(-prima)}"` : ` w:firstLine="${mm(prima)}"`}`;
  const livello = nome === 'titolo1' || nome === 'titoloFinale' ? 0 : nome === 'titolo2' ? 1 : nome === 'titolo3' ? 2 : null;
  return (
    (s.conSeguente ? '<w:keepNext/><w:keepLines/>' : '') +
    (s.nuovaPagina ? '<w:pageBreakBefore/>' : '') +
    numerazione +
    (bordi ? `<w:pBdr>${bordi}</w:pBdr>` : '') +
    (tabulazioni?.length ? `<w:tabs>${tabulazioni.map((t) => `<w:tab w:val="${t.tipo}"${t.puntini ? ' w:leader="dot"' : ''} w:pos="${mm(t.mm)}"/>`).join('')}</w:tabs>` : '') +
    (d.sillabazione && (s.conSeguente || nome === 'titolo' || nome === 'sottotitolo' || nome === 'autore' || nome === 'codice' || nome === 'cella' || nome === 'indice1' || nome === 'indice2') ? '<w:suppressAutoHyphens/>' : '') +
    (spazi ? `<w:spacing${spazi}/>` : '') +
    (rientri ? `<w:ind${rientri}/>` : '') +
    (s.compatto ? '<w:contextualSpacing/>' : '') +
    (s.allinea ? `<w:jc w:val="${s.allinea}"/>` : '') +
    (livello === null ? '' : `<w:outlineLvl w:val="${livello}"/>`)
  );
}

function diCarattere(s: StileParagrafo, corpo: number, colore: (c: string) => string): string {
  return (
    (s.famiglia ? `<w:rFonts w:ascii="${s.famiglia}" w:hAnsi="${s.famiglia}" w:eastAsia="${s.famiglia}" w:cs="${s.famiglia}"/>` : '') +
    (s.grassetto === undefined ? '' : s.grassetto ? '<w:b/><w:bCs/>' : '<w:b w:val="0"/><w:bCs w:val="0"/>') +
    (s.corsivo === undefined ? '' : s.corsivo ? '<w:i/><w:iCs/>' : '<w:i w:val="0"/><w:iCs w:val="0"/>') +
    (s.colore ? colore(s.colore) : '') +
    (s.spaziatura ? `<w:spacing w:val="${pt(s.spaziatura * corpo)}"/>` : '') +
    (s.corpo ? `<w:sz w:val="${Math.round(s.corpo * 2)}"/><w:szCs w:val="${Math.round(s.corpo * 2)}"/>` : '')
  );
}

function stiliWord(d: StileDocumento, imp: Impostazioni, lingua: { lingua: string; paese: string }, colore: (c: string) => string): string {
  const base = d.stili.testo;
  const inutili = new Set<NomeStile>([...(d.rientri ? [] : (['corpoRientro'] as const)), ...(d.stili.titolo1.nuovaPagina ? [] : (['inizioCapitolo', 'sottotitoloCapitolo'] as const))]);
  const stili = (Object.keys(STILI_WORD) as NomeStile[])
    .filter((n) => !inutili.has(n))
    .map((n) => {
      const [codice, nome] = STILI_WORD[n];
      const s = d.stili[n];
      const da = BASE_DI[n];
      const seguente = SEGUENTE[n];
      const dopo = seguente && inutili.has(seguente) ? 'corpo' : seguente;
      const numerazione =
        imp.numeri && n === 'titolo1' ? '<w:numPr><w:numId w:val="1"/></w:numPr>' : imp.numeri && n === 'titolo2' ? '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>' : n === 'puntato' ? '<w:numPr><w:numId w:val="2"/></w:numPr>' : n === 'numerato' ? '<w:numPr><w:numId w:val="3"/></w:numPr>' : '';
      // Il testo di base è già nei valori generali del documento.
      const par = n === 'testo' ? '<w:widowControl/>' : diParagrafo(d, n, numerazione, imp.numeri);
      const car = n === 'testo' ? '' : diCarattere(s, valore(d, n, 'corpo') ?? 12, colore);
      const suo = !/^[A-Z]/.test(nome) ? false : ['InizioCapitolo', 'SottotitoloCapitolo', 'TitoloSenzaNumero', 'Autore', 'Riassunto', 'Codice', 'Stacco', 'Figura', 'TestoTabella', 'TestataTabella', 'NumeroInTabella'].includes(codice);
      return `<w:style w:type="paragraph"${n === 'testo' ? ' w:default="1"' : ''}${suo ? ' w:customStyle="1"' : ''} w:styleId="${codice}"><w:name w:val="${nome}"/>${da ? `<w:basedOn w:val="${STILI_WORD[da][0]}"/>` : ''}${dopo ? `<w:next w:val="${STILI_WORD[dopo][0]}"/>` : ''}<w:uiPriority w:val="${IN_VISTA.includes(n) ? IN_VISTA.indexOf(n) + 1 : 99}"/>${IN_VISTA.includes(n) || n === 'testo' ? '<w:qFormat/>' : ''}${par ? `<w:pPr>${par}</w:pPr>` : ''}${car ? `<w:rPr>${car}</w:rPr>` : ''}</w:style>`;
    });
  if (d.stili.titolo1.nuovaPagina)
    stili.push(
      `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${SPAZIO_CAPITOLO}"><w:name w:val="Spazio sopra il capitolo"/><w:basedOn w:val="Normal"/><w:next w:val="Heading1"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:before="0" w:after="0" w:line="${pt(d.stili.titolo1.prima ?? 0)}" w:lineRule="exact"/></w:pPr></w:style>`,
    );
  for (const k of [4, 5, 6]) stili.push(`<w:style w:type="paragraph" w:styleId="Heading${k}"><w:name w:val="heading ${k}"/><w:basedOn w:val="Heading3"/><w:next w:val="BodyText"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:outlineLvl w:val="${k - 1}"/></w:pPr></w:style>`);
  const t = d.tabella;
  const c = t.cella;
  const bordi = bordo('top', t.sopra) + bordo('bottom', t.sotto ?? t.righe) + bordo('insideH', t.righe);
  const corpoNota = d.fonteSotto;
  return `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>${diCarattere(base, base.corpo ?? 12, colore)}<w:lang w:val="${lingua.lingua}${lingua.paese && '-' + lingua.paese}" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.round(proporzione(d, 'testo') * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${stili.join('')}<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style><w:style w:type="character" w:styleId="EndnoteReference"><w:name w:val="endnote reference"/><w:uiPriority w:val="99"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/></w:style><w:style w:type="character" w:customStyle="1" w:styleId="CodiceNelTesto"><w:name w:val="Codice nel testo"/><w:uiPriority w:val="20"/><w:qFormat/><w:rPr><w:rFonts w:ascii="Martian Mono" w:hAnsi="Martian Mono" w:cs="Martian Mono"/><w:noProof/><w:sz w:val="${Math.round((base.corpo ?? 12) * 0.78 * 2)}"/></w:rPr></w:style>${corpoNota ? `<w:style w:type="character" w:customStyle="1" w:styleId="FonteDellaCitazione"><w:name w:val="Fonte della citazione"/><w:uiPriority w:val="20"/><w:qFormat/><w:rPr><w:rFonts w:ascii="${corpoNota.famiglia}" w:hAnsi="${corpoNota.famiglia}" w:cs="${corpoNota.famiglia}"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="${esa(corpoNota.colore)}"/><w:sz w:val="${Math.round(corpoNota.corpo * 2)}"/></w:rPr></w:style>` : ''}<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style><w:style w:type="table" w:customStyle="1" w:styleId="TabellaBranch"><w:name w:val="Tabella Branch"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="40"/><w:qFormat/><w:tblPr>${bordi ? `<w:tblBorders>${bordi}</w:tblBorders>` : ''}<w:tblCellMar><w:top w:w="${pt(c.verticale)}" w:type="dxa"/><w:left w:w="${mm(c.sinistra)}" w:type="dxa"/><w:bottom w:w="${pt(c.verticale)}" w:type="dxa"/><w:right w:w="${mm(c.destra)}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblStylePr w:type="firstRow"><w:tcPr><w:tcBorders>${bordo('bottom', t.testata)}</w:tcBorders></w:tcPr></w:tblStylePr></w:style></w:styles>`;
}

function numerazioni(d: StileDocumento, imp: Impostazioni, senzaPrimi: boolean, colore: (c: string) => string, elenchi: string[]): string {
  const n = d.numeri;
  const livelloTitolo = (k: 0 | 1) => {
    const largo = k ? n.secondo : n.primo;
    const testo = k ? (senzaPrimi ? '%2' : '%1.%2') : '%1';
    const par = largo === 'spazio' ? '' : `<w:pPr><w:tabs><w:tab w:val="num" w:pos="${n.fuori ? 0 : mm(largo)}"/></w:tabs><w:ind w:left="${n.fuori ? 0 : mm(largo)}" w:hanging="${mm(largo)}"/></w:pPr>`;
    // Il numero del secondo livello è sempre tondo e leggero, anche quando il titolo non lo è.
    const car = (k ? '<w:b w:val="0"/><w:i w:val="0"/>' : '') + (n.colore && !k ? colore(n.colore) : '');
    return `<w:lvl w:ilvl="${k}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${k + 1}"/>${largo === 'spazio' ? '<w:suff w:val="space"/>' : ''}<w:lvlText w:val="${testo}"/><w:lvlJc w:val="left"/>${par}${car ? `<w:rPr>${car}</w:rPr>` : ''}</w:lvl>`;
  };
  const posto = (k: number) => `<w:pPr><w:ind w:left="${mm(inizioTesto(d, k))}" w:hanging="${mm(d.elenco.passo)}"/></w:pPr>`;
  const c = d.elenco.colore ? colore(d.elenco.colore) : '';
  const livelli = Array.from({ length: 9 }, (_, k) => k);
  const punto = d.elenco.segno === '▪' ? { testo: '\uf0a7', car: `<w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings" w:hint="default"/>${c}` } : { testo: d.elenco.segno, car: c };
  return `<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>${imp.numeri ? livelloTitolo(0) + livelloTitolo(1) : ''}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${livelli.map((k) => `<w:lvl w:ilvl="${k}"><w:start w:val="1"/><w:numFmt w:val="bullet"/>${k ? '' : '<w:pStyle w:val="ListBullet"/>'}<w:lvlText w:val="${punto.testo}"/><w:lvlJc w:val="left"/>${posto(k)}${punto.car ? `<w:rPr>${punto.car}</w:rPr>` : ''}</w:lvl>`).join('')}</w:abstractNum><w:abstractNum w:abstractNumId="3"><w:multiLevelType w:val="multilevel"/>${livelli.map((k) => `<w:lvl w:ilvl="${k}"><w:start w:val="1"/><w:numFmt w:val="decimal"/>${k ? '' : '<w:pStyle w:val="ListNumber"/>'}<w:lvlText w:val="%${k + 1}."/><w:lvlJc w:val="left"/>${posto(k)}${c ? `<w:rPr><w:b/>${c}</w:rPr>` : ''}</w:lvl>`).join('')}</w:abstractNum>${[1, 2, 3].map((k) => `<w:num w:numId="${k}"><w:abstractNumId w:val="${k}"/></w:num>`).join('')}${elenchi.join('')}</w:numbering>`;
}

/** I colori del documento: «accento 1» è quello dello stile, e in Word si cambia da Progettazione › Colori. */
function tema(nome: string, accento: string, d: StileDocumento): string {
  const c = (n: string, x: string) => `<a:${n}><a:srgbClr val="${x}"/></a:${n}>`;
  const carattere = (f: string) => `<a:latin typeface="${f}"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const pieno = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const linea = `<a:ln w="6350">${pieno}</a:ln>`;
  const effetto = '<a:effectStyle><a:effectLst/></a:effectStyle>';
  return `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Branch ${nome}"><a:themeElements><a:clrScheme name="Branch ${nome}"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>${c('dk2', '41454C')}${c('lt2', 'E4E5E7')}${c('accent1', esa(accento))}${c('accent2', '5C616A')}${c('accent3', '3F6F62')}${c('accent4', 'C49A2C')}${c('accent5', '4A6C8C')}${c('accent6', '7A5C7C')}${c('hlink', '41454C')}${c('folHlink', '5C616A')}</a:clrScheme><a:fontScheme name="Branch ${nome}"><a:majorFont>${carattere(valore(d, 'titolo1', 'famiglia') ?? 'EB Garamond')}</a:majorFont><a:minorFont>${carattere(valore(d, 'testo', 'famiglia') ?? 'EB Garamond')}</a:minorFont></a:fontScheme><a:fmtScheme name="Branch"><a:fillStyleLst>${pieno.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${linea.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${effetto.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${pieno.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

// ---------------------------------------------------------------------------
// Caratteri: Word vuole i primi 32 byte mescolati con la chiave

const ORDINE_CARATTERI = ['embedRegular', 'embedBold', 'embedItalic', 'embedBoldItalic'];

function chiaveCarattere(seme: string): string {
  // Una chiave qualunque, ma sempre la stessa per lo stesso carattere.
  let h = 2166136261;
  let out = '';
  for (let k = 0; out.length < 32; k++) {
    for (const ch of seme + k) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  const x = out.toUpperCase();
  return `{${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}}`;
}

function offusca(ttf: Uint8Array, chiave: string): Uint8Array {
  const cifre = chiave.replace(/[{}-]/g, '');
  const byte = Array.from({ length: 16 }, (_, k) => parseInt(cifre.slice(k * 2, k * 2 + 2), 16)).reverse();
  const out = ttf.slice();
  for (let k = 0; k < 32; k++) out[k] ^= byte[k % 16];
  return out;
}

