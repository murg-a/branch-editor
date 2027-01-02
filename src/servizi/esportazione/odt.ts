// Servizi · Esportazione — il documento in ODT (LibreOffice, e anche Word)
// Si scrive direttamente il formato OpenDocument con gli stili che LibreOffice conosce già
// («Titolo 1», «Corpo del testo», «Citazioni»…): si cambiano dalla barra degli stili. Titoli
// numerati, indice, didascalie e note di chiusura sono quelli veri del programma.

import { strToU8, zipSync, type Zippable } from 'fflate';
import type { StileEsportazione } from '../../motori/temi/esportazione';
import { BASE_DI, proporzione, stileDocumento, valore, type Filetto, type NomeStile, type StileDocumento } from '../../motori/temi/stili-documento';
import { daWoff } from './caratteri';
import { firma, type DocumentoComposto } from './composto';
import { ancoreUsate, atomi, disponi, disponiCon, inizioTesto, type Aspetto, type Conta, type Corredo, type Figura, type Paragrafo, type Tabella, type Voce } from './disposizione';
import type { Impostazioni } from './impostazioni';
import type { Pezzo } from './markdown';
import { linguaPaese, TESTA_XML, xml } from './xml';

/** Nome degli stili (quelli di LibreOffice li mostra tradotti) e gruppo in cui stanno. */
const STILI_ODT: Record<NomeStile, [nome: string, gruppo: string]> = {
  testo: ['Standard', 'text'],
  corpo: ['Text body', 'text'],
  corpoRientro: ['First line indent', 'text'],
  inizioCapitolo: ['Inizio capitolo', 'text'],
  titolo1: ['Heading 1', 'text'],
  titolo2: ['Heading 2', 'text'],
  titolo3: ['Heading 3', 'text'],
  sottotitoloCapitolo: ['Sottotitolo del capitolo', 'text'],
  titoloFinale: ['Titolo senza numero', 'text'],
  titoloApertura: ['Contents Heading', 'index'],
  titolo: ['Title', 'chapter'],
  sottotitolo: ['Subtitle', 'chapter'],
  autore: ['Autore', 'chapter'],
  data: ['Data', 'chapter'],
  riassunto: ['Riassunto', 'text'],
  indice1: ['Contents 1', 'index'],
  indice2: ['Contents 2', 'index'],
  citazione: ['Quotations', 'html'],
  puntato: ['List 1', 'list'],
  numerato: ['Numbering 1', 'list'],
  continua: ['List 1 Cont.', 'list'],
  codice: ['Preformatted Text', 'html'],
  stacco: ['Stacco', 'text'],
  figura: ['Figura', 'text'],
  didascalia: ['Caption', 'extra'],
  cella: ['Table Contents', 'extra'],
  cellaTestata: ['Table Heading', 'extra'],
  cellaNumero: ['Numero in tabella', 'extra'],
  bibliografia: ['Bibliography 1', 'index'],
  nota: ['Endnote', 'extra'],
  testatina: ['Header', 'extra'],
  piede: ['Footer', 'extra'],
};
const SEGUENTE: Partial<Record<NomeStile, NomeStile>> = { titolo1: 'corpo', titolo2: 'corpo', titolo3: 'corpo', titoloFinale: 'corpo', inizioCapitolo: 'corpoRientro', corpo: 'corpoRientro', sottotitoloCapitolo: 'corpo', titolo: 'sottotitolo', figura: 'didascalia', didascalia: 'corpo', citazione: 'corpo' };

/** I nomi nell'XML non hanno spazi. */
const codice = (nome: string) => nome.replace(/[^A-Za-z0-9.-]/g, (c) => `_${c.charCodeAt(0).toString(16)}_`);
const S = (n: NomeStile) => codice(STILI_ODT[n][0]);

const SPAZI =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:ooo="http://openoffice.org/2004/office" xmlns:ooow="http://openoffice.org/2004/writer" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0" office:version="1.3"';

const num = (x: number) => String(Math.round(x * 1000) / 1000);
const mm = (x: number) => num(x) + 'mm';
const pt = (x: number) => num(x) + 'pt';
const filo = (f: Filetto) => `${pt(f.pt)} solid ${f.colore}`;

export function inOdt(c: DocumentoComposto, imp: Impostazioni, stile: StileEsportazione, corredo: Corredo): Uint8Array {
  const d = stileDocumento(stile.id);
  const conta: Conta = { elenchi: 0 };
  const file: Zippable = {};
  const altri: { nome: string; tipo: string }[] = [];
  const larghezzaTesto = d.pagina.larghezza - d.pagina.sinistra - d.pagina.destra;

  // --- Stili automatici: solo per le eccezioni (uno spazio diverso, una pagina nuova)
  const automatici = new Map<string, { nome: string; xml: string }>();
  const automatico = (famiglia: string, sigla: string, resto: string, attributi = ''): string => {
    const chiave = famiglia + attributi + resto;
    const gia = automatici.get(chiave);
    if (gia) return gia.nome;
    const nome = sigla + (automatici.size + 1);
    automatici.set(chiave, { nome, xml: `<style:style style:name="${nome}" style:family="${famiglia}"${attributi}>${resto}</style:style>` });
    return nome;
  };
  interface Extra {
    nuovaPagina?: boolean;
    /** Da qui cambia il tipo di pagina. */
    pagina?: string;
    prima?: number;
    dopo?: number;
    conSeguente?: boolean;
    sinistra?: number;
    primaRiga?: number;
    destra?: number;
    allinea?: string;
  }
  const stileParagrafo = (n: NomeStile | string, x: Extra): string => {
    const suo = (n in STILI_ODT ? n : 'titolo3') as NomeStile;
    const base = n in STILI_ODT ? S(suo) : n;
    // LibreOffice tiene insieme gli spazi sopra e sotto (e i rientri): chi ne cambia uno deve
    // ridire anche gli altri, altrimenti diventano zero.
    if (x.prima !== undefined || x.dopo !== undefined) x = { ...x, prima: x.prima ?? valore(d, suo, 'prima') ?? 0, dopo: x.dopo ?? valore(d, suo, 'dopo') ?? 0 };
    if (x.sinistra !== undefined || x.destra !== undefined || x.primaRiga !== undefined)
      x = { ...x, sinistra: x.sinistra ?? valore(d, suo, 'sinistra') ?? 0, destra: x.destra ?? valore(d, suo, 'destra') ?? 0, primaRiga: x.primaRiga ?? valore(d, suo, 'primaRiga') ?? 0 };
    const a =
      (x.prima === undefined ? '' : ` fo:margin-top="${pt(x.prima)}"`) +
      (x.dopo === undefined ? '' : ` fo:margin-bottom="${pt(x.dopo)}"`) +
      (x.sinistra === undefined ? '' : ` fo:margin-left="${mm(x.sinistra)}"`) +
      (x.destra === undefined ? '' : ` fo:margin-right="${mm(x.destra)}"`) +
      (x.primaRiga === undefined ? '' : ` fo:text-indent="${mm(x.primaRiga)}"`) +
      (x.conSeguente ? ' fo:keep-with-next="always"' : '') +
      (x.allinea ? ` fo:text-align="${x.allinea}"` : '') +
      (x.nuovaPagina === undefined || x.pagina ? '' : ` fo:break-before="${x.nuovaPagina ? 'page' : 'auto'}"`);
    if (!a && !x.pagina) return base;
    return automatico('paragraph', 'P', a || x.pagina ? `<style:paragraph-properties${a}${x.pagina ? ' style:page-number="auto"' : ''}/>` : '', ` style:parent-style-name="${base}"${x.pagina ? ` style:master-page-name="${x.pagina}"` : ''}`);
  };

  // --- Testo
  const usate = ancoreUsate([...c.corpo, ...c.note.flat(), ...c.riassunto]);
  const titoli = new Set(c.indice.map((v) => v.id));
  const nomeSegnalibro = (id: string) => (titoli.has(id) ? '_Toc_' : '_Ref_') + id;
  const segnalibro = (id: string | undefined) => (id && (usate.has(id) || (titoli.has(id) && imp.indice)) ? `<text:bookmark text:name="${xml(nomeSegnalibro(id))}"/>` : '');
  /** Gli spazi ripetuti e le tabulazioni hanno un segno loro. */
  const scritto = (t: string) =>
    xml(t)
      .replace(/\t/g, '<text:tab/>')
      .replace(/ {2,}/g, (s) => ` <text:s text:c="${s.length - 1}"/>`);
  const nomeAspetto = (f: Aspetto): string => {
    const dentro = `${f.grassetto ? ' fo:font-weight="bold"' : ''}${f.corsivo ? ' fo:font-style="italic"' : ''}${f.barrato ? ' style:text-line-through-style="solid" style:text-line-through-type="single"' : ''}`;
    const base = f.codice ? 'Source_20_Text' : f.fonte ? codice('Fonte della citazione') : '';
    if (!dentro) return base;
    return automatico('text', 'T', `<style:text-properties${dentro}/>`, base ? ` style:parent-style-name="${base}"` : '');
  };
  const nellaCornice = (nome: string, contenuto: string) => (nome ? `<text:span text:style-name="${nome}">${contenuto}</text:span>` : contenuto);
  let disegni = 0;
  const disegno = (src: string, alt: string): string | null => {
    const im = corredo.immagini.get(src);
    if (!im) return null;
    const nome = `Pictures/immagine${[...corredo.immagini.keys()].indexOf(src) + 1}.${im.tipo}`;
    if (!file[nome]) {
      file[nome] = [im.dati, { level: 0 }];
      altri.push({ nome, tipo: 'image/' + im.tipo });
    }
    const naturale = { l: (im.larghezza / 96) * 25.4, a: (im.altezza / 96) * 25.4 };
    const scala = Math.min(1, larghezzaTesto / naturale.l, 120 / naturale.a);
    const n = ++disegni;
    return `<draw:frame draw:style-name="Graphics" draw:name="Immagine ${n}" text:anchor-type="as-char" svg:width="${mm(naturale.l * scala)}" svg:height="${mm(naturale.a * scala)}" draw:z-index="${n}"><draw:image xlink:href="${nome}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${alt ? `<svg:desc>${xml(alt)}</svg:desc>` : ''}</draw:frame>`;
  };
  // Una nota è una sola: gli altri richiami (e quelli del riassunto) sono riferimenti incrociati.
  const noteScritte = new Set<number>();
  let soloRimandi = false;
  const nota = (n: number): string => {
    if (soloRimandi || noteScritte.has(n)) return `<text:span text:style-name="Endnote_20_anchor"><text:note-ref text:note-class="endnote" text:reference-format="text" text:ref-name="nota${n}">${n}</text:note-ref></text:span>`;
    noteScritte.add(n);
    const voci = disponiCon(c.note[n - 1] ?? [], 'nota', d, conta);
    const [uno, ...resto] = voci;
    const inizio: Paragrafo = uno?.v === 'paragrafo' && uno.stile === 'nota' ? uno : { v: 'paragrafo', stile: 'nota', pezzi: [] };
    const seguenti = (inizio === uno ? resto : voci).map((v) => (v.v === 'paragrafo' && v.stile === 'nota' ? { ...v, primaRiga: 0 } : v));
    return `<text:note text:id="nota${n}" text:note-class="endnote"><text:note-citation>${n}</text:note-citation><text:note-body>${paragrafo(inizio)}${sequenza(seguenti)}</text:note-body></text:note>`;
  };
  const scriviPezzi = (pezzi: readonly Pezzo[]): string => {
    let out = '';
    for (const a of atomi(pezzi)) {
      if (a.a === 'acapo') out += '<text:line-break/>';
      else if (a.a === 'nota') out += nota(a.numero);
      else if (a.a === 'immagine') out += disegno(a.src, a.alt) ?? scritto(`[Immagine: ${a.src}]`);
      else {
        const t = nellaCornice(nomeAspetto(a.aspetto), scritto(a.testo));
        const meta = !a.link ? '' : a.link.startsWith('#') ? '#' + nomeSegnalibro(a.link.slice(1)) : /^(https?|mailto|ftp):/i.test(a.link) ? a.link : '';
        out += meta ? `<text:a xlink:type="simple" xlink:href="${xml(meta)}" text:style-name="Internet_20_link" text:visited-style-name="Visited_20_Internet_20_Link">${t}</text:a>` : t;
      }
    }
    return out;
  };

  // --- Paragrafi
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
  function paragrafo(p: Paragrafo, x: Extra = {}, davanti = ''): string {
    const e: Extra = { ...x, prima: x.prima ?? p.prima, dopo: x.dopo ?? p.dopo, conSeguente: p.conSeguente, sinistra: p.sinistra, primaRiga: p.primaRiga, nuovaPagina: x.nuovaPagina ?? p.nuovaPagina };
    const dentro = segnalibro(p.ancora) + davanti;
    if (!p.titolo && p.stile !== 'titoloFinale') return `<text:p text:style-name="${stileParagrafo(p.stile, e)}">${dentro}${scriviPezzi(p.pezzi)}</text:p>`;
    const livello = p.titolo?.livello ?? 1;
    let numero = '';
    let senza = false;
    if (p.titolo && imp.numeri && livello <= 2 && numeroAutomatico(livello) !== p.titolo.numero) {
      // Un ## prima del primo #: il numero di Branch si scrive a mano.
      senza = true;
      if (p.titolo.numero) numero = scritto(p.titolo.numero + '  ');
    }
    const nome = livello > 3 ? `Heading_20_${livello}` : p.stile;
    return `<text:h text:style-name="${stileParagrafo(nome, e)}" text:outline-level="${livello}"${senza ? ' text:is-list-header="true"' : ''}>${dentro}${numero}${scriviPezzi(p.pezzi)}</text:h>`;
  }
  let figure = 0;
  const figura = (f: Figura, x: Extra = {}): string => {
    const im = disegno(f.src, f.alt) ?? scritto(`[Immagine: ${f.src}]`);
    const scritta = f.didascalia.length > 0;
    const didascalia = f.numero || scritta;
    const corpo = `<text:p text:style-name="${stileParagrafo('figura', { ...x, dopo: didascalia ? undefined : valore(d, 'didascalia', 'dopo') })}">${segnalibro(f.ancora)}${im}</text:p>`;
    if (!didascalia) return corpo;
    const k = figure++;
    const numero = f.numero ? nellaCornice(nomeAspetto(d.sillabazione ? { corsivo: true } : { grassetto: true }), `Figura <text:sequence text:ref-name="refFigura${k}" text:name="Figura" text:formula="ooow:Figura+1" style:num-format="1">${f.numero}</text:sequence>.`) + (scritta ? ' ' : '') : '';
    return corpo + `<text:p text:style-name="${stileParagrafo('didascalia', { dopo: x.dopo })}">${numero}${scriviPezzi(f.didascalia)}</text:p>`;
  };
  let tabelle = 0;
  const tabella = (t: Tabella, x: Extra = {}): string => {
    const g = d.tabella;
    const larga = larghezzaTesto - g.sinistra;
    const nome = `Tabella${++tabelle}`;
    const unita = t.righe.length <= 15;
    const stileT = automatico(
      'table',
      'Tb',
      `<style:table-properties style:width="${mm(larga)}" fo:margin-left="${mm(g.sinistra)}" fo:margin-top="${pt(g.prima)}" fo:margin-bottom="${pt(g.dopo)}" table:align="left" style:may-break-between-rows="${!unita}" table:border-model="collapsing"${x.nuovaPagina ? ' fo:break-before="page"' : ''}/>`,
      x.pagina ? ` style:master-page-name="${x.pagina}"` : '',
    );
    const colonne = t.colonne.map((k) => `<table:table-column table:style-name="${automatico('table-column', 'Co', `<style:table-column-properties style:column-width="${mm(larga * k.larghezza)}"/>`)}"/>`).join('');
    const righe = (t.testa ? 1 : 0) + t.righe.length;
    const cella = (testo: Pezzo[] | undefined, k: number, r: number, testata: boolean) => {
      const col = t.colonne[k];
      const destra = col.numerica && !col.allinea;
      const sopra = r === 0 ? g.sopra : undefined;
      const sotto = testata ? g.testata : r === righe - 1 ? (g.sotto ?? g.righe) : g.righe;
      const v = g.cella;
      const stileC = automatico('table-cell', 'Ce', `<style:table-cell-properties fo:padding-top="${pt(v.verticale)}" fo:padding-bottom="${pt(v.verticale)}" fo:padding-left="${mm(v.sinistra)}" fo:padding-right="${mm(v.destra)}" fo:border-left="none" fo:border-right="none" fo:border-top="${sopra ? filo(sopra) : 'none'}" fo:border-bottom="${sotto ? filo(sotto) : 'none'}"/>`);
      const stileP = testata
        ? stileParagrafo('cellaTestata', destra ? { allinea: 'end', destra: d.stili.cellaNumero.destra } : col.allinea ? { allinea: ALLINEA[col.allinea] } : {})
        : destra
          ? S('cellaNumero')
          : stileParagrafo('cella', col.allinea ? { allinea: ALLINEA[col.allinea] } : {});
      return `<table:table-cell table:style-name="${stileC}" office:value-type="string"><text:p text:style-name="${stileP}">${r === 0 && k === 0 ? segnalibro(t.ancora) : ''}${scriviPezzi(testo ?? [])}</text:p></table:table-cell>`;
    };
    const stileR = automatico('table-row', 'Ri', '<style:table-row-properties fo:keep-together="always"/>');
    const riga = (r: Pezzo[][], n: number, testata: boolean) => `<table:table-row table:style-name="${stileR}">${t.colonne.map((_, k) => cella(r[k], k, n, testata)).join('')}</table:table-row>`;
    const testa = t.testa ? `<table:table-header-rows>${riga(t.testa, 0, true)}</table:table-header-rows>` : '';
    return `<table:table table:name="${nome}" table:style-name="${stileT}">${colonne}${testa}${t.righe.map((r, k) => riga(r, k + (t.testa ? 1 : 0), false)).join('')}</table:table>`;
  };
  /** Le voci di uno stesso elenco stanno insieme in <text:list>; il livello si fa annidando. */
  function sequenza(voci: readonly Voce[], primaVoce: Extra = {}): string {
    let out = '';
    const aperti = new Set<number>();
    voci.forEach((v, k) => {
      const x = k === 0 ? primaVoce : {};
      if (v.v === 'tabella') out += tabella(v, x);
      else if (v.v === 'figura') out += figura(v, x);
      else if (!v.elenco) out += paragrafo(v, x);
      else {
        const e = v.elenco;
        // Ogni voce è una lista a sé che «continua» quella di prima: così capoversi, tabelle e
        // altri elenchi possono stare in mezzo senza rompere i numeri.
        const primo = !aperti.has(e.elenco);
        aperti.add(e.elenco);
        const nome = e.ordinato ? 'Numbering_20_1' : 'List_20_1';
        const segue = primo ? ` xml:id="elenco${e.elenco}"` : ` text:continue-list="elenco${e.elenco}"`;
        const inizio = primo && e.ordinato ? ` text:start-value="${e.inizio}"` : '';
        out += `<text:list text:style-name="${nome}"${segue}>${'<text:list-item><text:list>'.repeat(e.livello)}<text:list-item${inizio}>${paragrafo(v, x)}</text:list-item>${'</text:list></text:list-item>'.repeat(e.livello)}</text:list>`;
      }
    });
    return out;
  }

  // --- Apertura
  const semplice = (n: NomeStile, dentro: string, x: Extra = {}) => `<text:p text:style-name="${stileParagrafo(n, x)}">${dentro}</text:p>`;
  const righeTesto = (l: readonly string[]) => l.map(scritto).join('<text:line-break/>');
  const riassunto = (): string => {
    soloRimandi = true;
    const r = sequenza(disponiCon(c.riassunto, 'riassunto', d, conta));
    soloRimandi = false;
    return r;
  };
  /** Un riquadro fermo in fondo alla pagina del titolo. */
  const inFondo = (dentro: string, sinistra: number | null) =>
    `<draw:frame draw:style-name="${automatico('graphic', 'Fr', `<style:graphic-properties fo:margin-left="0mm" fo:margin-right="0mm" fo:margin-top="0mm" fo:margin-bottom="0mm" style:wrap="run-through" style:number-wrapped-paragraphs="no-limit" style:vertical-pos="bottom" style:vertical-rel="page-content" style:horizontal-pos="${sinistra === null ? 'center' : 'from-left'}" style:horizontal-rel="${sinistra === null ? 'page-content' : 'page'}" fo:padding="0mm" fo:border="none" draw:fill="none"/>`, ' style:parent-style-name="Frame"')}" draw:name="Firma" text:anchor-type="paragraph"${sinistra === null ? '' : ` svg:x="${mm(sinistra)}"`} svg:width="${mm(larghezzaTesto)}" draw:z-index="0"><draw:text-box fo:min-height="5mm">${dentro}</draw:text-box></draw:frame>`;
  let apertura = '';
  /** Il tipo di pagina da cui si comincia, finché non è stato messo. */
  let inizioPagina: string | undefined = stile.apertura === 'testata' || d.bordi === 'titoloENumeroSotto' ? 'First_20_Page' : 'Standard';
  const prendiPagina = (): string | undefined => {
    const p = inizioPagina;
    inizioPagina = undefined;
    return p;
  };
  if (imp.frontespizio) {
    if (stile.apertura === 'testata') {
      apertura += semplice('titolo', scritto(c.titolo), { pagina: prendiPagina() });
      if (c.riassunto.length) apertura += riassunto();
      else if (c.sottotitolo) apertura += semplice('sottotitolo', scritto(c.sottotitolo));
      if (c.autori.length || c.data) {
        const leggera = automatico('text', 'T', '<style:text-properties fo:font-weight="normal" fo:color="#5c616a"/>');
        apertura += semplice('autore', scritto(firma(c.autori)) + (c.data ? nellaCornice(leggera, scritto((c.autori.length ? '   ' : '') + c.data)) : ''));
      }
    } else if (d.copertina) {
      const k = d.copertina;
      const m = mm(k.margine);
      const blocco = automatico('table', 'Tb', `<style:table-properties style:width="${mm(d.pagina.larghezza)}" fo:margin-left="0mm" table:align="left" table:border-model="collapsing"/>`, ' style:master-page-name="Frontespizio"');
      const colonna = automatico('table-column', 'Co', `<style:table-column-properties style:column-width="${mm(d.pagina.larghezza)}"/>`);
      const riga = automatico('table-row', 'Ri', `<style:table-row-properties style:min-row-height="${mm(k.altezza)}"/>`);
      const cella = automatico('table-cell', 'Ce', `<style:table-cell-properties fo:background-color="${k.colore}" fo:padding="${m}" fo:border="none"/>`);
      apertura += `<table:table table:name="Copertina" table:style-name="${blocco}"><table:table-column table:style-name="${colonna}"/><table:table-row table:style-name="${riga}"><table:table-cell table:style-name="${cella}" office:value-type="string">${semplice('titolo', scritto(c.titolo))}${c.sottotitolo ? semplice('sottotitolo', scritto(c.sottotitolo)) : ''}</table:table-cell></table:table-row></table:table>`;
      const sotto = (c.autori.length ? semplice('autore', righeTesto(c.autori)) : '') + (c.data ? semplice('data', scritto(c.data)) : '');
      apertura += semplice('testo', sotto ? inFondo(sotto, d.pagina.sinistra) : '');
    } else {
      if (c.autori.length) apertura += semplice('autore', righeTesto(c.autori), { pagina: 'Frontespizio' });
      const data = c.data ? inFondo(semplice('data', scritto(c.data)), null) : '';
      apertura += semplice('titolo', data + scritto(c.titolo), c.autori.length ? {} : { pagina: 'Frontespizio' });
      if (c.sottotitolo) apertura += semplice('sottotitolo', scritto(c.sottotitolo));
    }
  }
  let preliminari = '';
  const titoloApertura = (testo: string): string => {
    const primo = !preliminari && stile.apertura !== 'testata';
    const pagina = prendiPagina();
    return `<text:p text:style-name="${stileParagrafo('titoloApertura', { pagina, prima: primo ? 0 : undefined, nuovaPagina: primo && !pagina && d.stili.titoloApertura.nuovaPagina ? false : undefined })}">${scritto(testo)}</text:p>`;
  };
  if (imp.frontespizio && stile.nomeRiassunto && c.riassunto.length) preliminari += titoloApertura(stile.nomeRiassunto) + riassunto();
  if (imp.indice && c.indice.length) {
    const numeri = imp.numeri;
    const voce = (l: 1 | 2): string => {
      const s: NomeStile = l === 1 ? 'indice1' : 'indice2';
      const sinistra = d.stili[s].tabulazioni?.find((t) => t.tipo === 'left')?.mm ?? 0;
      const puntini = d.stili[s].tabulazioni?.some((t) => t.puntini);
      return `<text:table-of-content-entry-template text:outline-level="${l}" text:style-name="${S(s)}"><text:index-entry-link-start text:style-name="Index_20_Link"/>${numeri ? `<text:index-entry-chapter/><text:index-entry-tab-stop style:type="left" style:position="${mm(sinistra - (d.stili[s].sinistra ?? 0))}" style:leader-char=" "/>` : ''}<text:index-entry-text/><text:index-entry-tab-stop style:type="right" style:leader-char="${puntini ? '.' : ' '}"/><text:index-entry-page-number/><text:index-entry-link-end/></text:table-of-content-entry-template>`;
    };
    const voci = c.indice.map((v) => {
      const meta = xml(nomeSegnalibro(v.id));
      const n = corredo.pagine.get(v.id);
      // Il numero di pagina è un riferimento al titolo: LibreOffice lo calcola da sé all'apertura.
      return `<text:p text:style-name="${S(v.livello === 1 ? 'indice1' : 'indice2')}"><text:a xlink:type="simple" xlink:href="#${meta}" text:style-name="Index_20_Link" text:visited-style-name="Index_20_Link">${numeri ? scritto(v.numero) + '<text:tab/>' : ''}${scritto(v.testo)}<text:tab/><text:bookmark-ref text:reference-format="page" text:ref-name="${meta}">${n ?? ''}</text:bookmark-ref></text:a></text:p>`;
    });
    const sezione = automatico('section', 'Se', '<style:section-properties style:editable="false"><style:columns fo:column-count="1" fo:column-gap="0mm"/></style:section-properties>');
    preliminari += `<text:table-of-content text:style-name="${sezione}" text:protected="false" text:name="Indice"><text:table-of-content-source text:outline-level="2" text:use-outline-level="true"><text:index-title-template text:style-name="${S('titoloApertura')}">Indice</text:index-title-template>${voce(1)}${voce(2)}</text:table-of-content-source><text:index-body><text:index-title text:style-name="${sezione}" text:name="Indice_Titolo">${titoloApertura('Indice')}</text:index-title>${voci.join('')}</text:index-body></text:table-of-content>`;
  }

  // --- Testo, bibliografia e note: una sezione, in fondo alla quale si raccolgono le note
  const corpo = disponi(c.corpo, d, conta);
  const v0 = corpo[0];
  const primo: Extra = { pagina: prendiPagina() };
  if (!primo.pagina && preliminari && stile.apertura !== 'testata') primo.nuovaPagina = true;
  const inCima = !(stile.apertura === 'testata' && (apertura || preliminari));
  if (inCima && v0?.v === 'paragrafo' && v0.titolo && !d.stili.titolo1.nuovaPagina) primo.prima = 0;
  let testo = sequenza(corpo, primo);
  const titoloFinale = (t: string, id: string, nuovaPagina: boolean) => paragrafo({ v: 'paragrafo', stile: 'titoloFinale', pezzi: [{ t: 'testo', testo: t }], ancora: id }, nuovaPagina ? { nuovaPagina, prima: 0 } : {});
  if (c.bibliografia.length) testo += titoloFinale('Bibliografia', 'bibliografia', d.finaleSuPaginaNuova) + c.bibliografia.map((p) => paragrafo({ v: 'paragrafo', stile: 'bibliografia', pezzi: p })).join('');
  if (c.note.length) {
    testo += titoloFinale('Note', 'note', d.finaleSuPaginaNuova && !c.bibliografia.length);
    const sezione = automatico('section', 'Se', '<style:section-properties style:editable="false"><style:columns fo:column-count="1" fo:column-gap="0mm"/><text:notes-configuration text:note-class="endnote"/></style:section-properties>');
    testo = `<text:section text:style-name="${sezione}" text:name="Testo">${testo}</text:section>`;
  }

  const caratteri = caratteriOdt(d, corredo, file, altri);
  const metti = (nome: string, dentro: string) => (file[nome] = strToU8(TESTA_XML.replace(' standalone="yes"', '') + dentro));
  metti(
    'content.xml',
    `<office:document-content ${SPAZI}><office:scripts/>${caratteri}<office:automatic-styles>${[...automatici.values()].map((a) => a.xml).join('')}</office:automatic-styles><office:body><office:text text:use-soft-page-breaks="true"><text:sequence-decls><text:sequence-decl text:display-outline-level="0" text:name="Figura"/></text:sequence-decls>${apertura}${preliminari}${testo}</office:text></office:body></office:document-content>`,
  );
  metti('styles.xml', stiliOdt(d, c, imp, caratteri, senzaPrimi));
  const adesso = new Date().toISOString().slice(0, 19);
  const { lingua, paese } = linguaPaese(c.lingua);
  metti(
    'meta.xml',
    `<office:document-meta ${SPAZI}><office:meta><meta:generator>Branch</meta:generator><dc:title>${xml(c.titolo)}</dc:title>${c.sottotitolo ? `<dc:subject>${xml(c.sottotitolo)}</dc:subject>` : ''}${c.autori.length ? `<meta:initial-creator>${xml(c.autori.join('; '))}</meta:initial-creator><dc:creator>${xml(c.autori.join('; '))}</dc:creator>` : ''}<dc:language>${lingua}${paese && '-' + paese}</dc:language><meta:creation-date>${adesso}</meta:creation-date><dc:date>${adesso}</dc:date></office:meta></office:document-meta>`,
  );
  const scelta = (nome: string, v: boolean) => `<config:config-item config:name="${nome}" config:type="boolean">${v}</config:config-item>`;
  metti(
    'settings.xml',
    `<office:document-settings ${SPAZI}><office:settings><config:config-item-set config:name="ooo:configuration-settings">${[
      // Fra due paragrafi vale lo spazio più grande, non la somma (come nel PDF e in Word).
      scelta('AddParaTableSpacing', false),
      scelta('AddParaTableSpacingAtStart', true),
      scelta('PropLineSpacingShrinksFirstLine', true),
      // Una riga finita con «a capo» non si allarga fino al margine.
      scelta('DoNotJustifyLinesWithManualBreak', true),
      scelta('TabsRelativeToIndent', false),
      // Le altre dicono «calcola come un documento nuovo»: se mancano, LibreOffice pensa a un file
      // di vent'anni fa e misura righe, bordi e numeri in un altro modo.
      ...['UseFormerLineSpacing', 'UseFormerObjectPositioning', 'UseFormerTextWrapping', 'UseOldNumbering', 'IgnoreFirstLineIndentInNumbering', 'DoNotResetParaAttrsForNumFont', 'OutlineLevelYieldsNumbering', 'DoNotCaptureDrawObjsOnPage', 'NoGapAfterNoteNumber'].map((n) => scelta(n, false)),
      ...['AddExternalLeading', 'AddParaSpacingToTableCells', 'AddParaLineSpacingToTableCells', 'InvertBorderSpacing', 'CollapseEmptyCellPara', 'TabOverflow', 'UnbreakableNumberings', 'ClippedPictures', 'TableRowKeep', 'AlignTabStopPosition', 'TabAtLeftIndentForParagraphsInList', 'JustifyLinesWithShrinking', 'ConsiderTextWrapOnObjPos'].map((n) => scelta(n, true)),
      scelta('EmbedFonts', true),
      scelta('EmbedOnlyUsedFonts', false),
      scelta('EmbedLatinScriptFonts', true),
    ].join('')}</config:config-item-set></office:settings></office:document-settings>`,
  );
  const tipo = 'application/vnd.oasis.opendocument.text';
  metti(
    'META-INF/manifest.xml',
    `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${tipo}"/>${['content.xml', 'styles.xml', 'meta.xml', 'settings.xml'].map((n) => `<manifest:file-entry manifest:full-path="${n}" manifest:media-type="text/xml"/>`).join('')}${altri.map((a) => `<manifest:file-entry manifest:full-path="${a.nome}" manifest:media-type="${a.tipo}"/>`).join('')}</manifest:manifest>`,
  );
  // Il tipo va per primo e non compresso: così il sistema riconosce il file.
  return zipSync({ mimetype: [strToU8(tipo), { level: 0 }], ...file }, { level: 6 });
}

const ALLINEA = { left: 'start', right: 'end', center: 'center' } as const;

// ---------------------------------------------------------------------------
// Caratteri, stili e pagine

function caratteriOdt(d: StileDocumento, corredo: Corredo, file: Zippable, altri: { nome: string; tipo: string }[]): string {
  const usati = new Set<string>([...Object.values(d.stili).map((s) => s.famiglia ?? ''), ...(d.fonteSotto ? [d.fonteSotto.famiglia] : [])].filter(Boolean));
  const facce = [...usati].map((f) => {
    const dentro = corredo.caratteri
      .filter((x) => x.famiglia === f)
      .map((x) => {
        const nome = `Fonts/${f.replace(/ /g, '')}-${x.grassetto ? 'Bold' : ''}${x.corsivo ? 'Italic' : ''}${x.grassetto || x.corsivo ? '' : 'Regular'}.ttf`;
        file[nome] = daWoff(x.woff);
        altri.push({ nome, tipo: 'application/x-font-ttf' });
        return `<svg:font-face-uri loext:font-style="${x.corsivo ? 'italic' : 'normal'}" loext:font-weight="${x.grassetto ? 'bold' : 'normal'}" xlink:href="${nome}" xlink:type="simple"><svg:font-face-format svg:string="truetype"/></svg:font-face-uri>`;
      })
      .join('');
    const [generica, passo] = f === 'EB Garamond' ? ['roman', 'variable'] : f === 'Martian Mono' ? ['modern', 'fixed'] : ['swiss', 'variable'];
    return `<style:font-face style:name="${f}" svg:font-family="'${f}'" style:font-family-generic="${generica}" style:font-pitch="${passo}">${dentro ? `<svg:font-face-src>${dentro}</svg:font-face-src>` : ''}</style:font-face>`;
  });
  return `<office:font-face-decls>${facce.join('')}</office:font-face-decls>`;
}

function stiliOdt(d: StileDocumento, c: DocumentoComposto, imp: Impostazioni, caratteri: string, senzaPrimi: boolean): string {
  const { lingua, paese } = linguaPaese(c.lingua);
  const inutili = new Set<NomeStile>([...(d.rientri ? [] : (['corpoRientro'] as const)), ...(d.stili.titolo1.nuovaPagina ? [] : (['inizioCapitolo', 'sottotitoloCapitolo'] as const))]);
  const carattere = (f: string) => ` style:font-name="${f}" fo:font-family="'${f}'" style:font-name-asian="${f}" style:font-name-complex="${f}"`;
  const senzaSillabe: NomeStile[] = ['titolo1', 'titolo2', 'titolo3', 'sottotitoloCapitolo', 'titoloFinale', 'titoloApertura', 'titolo', 'sottotitolo', 'autore', 'codice', 'cella', 'indice1', 'indice2', 'didascalia'];

  const paragrafo = (n: NomeStile): string => {
    const s = d.stili[n];
    const riga = s.corpo !== undefined || s.interlinea !== undefined || s.famiglia !== undefined;
    const conNumero = imp.numeri && (n === 'titolo1' || n === 'titolo2');
    const tabulazioni = s.tabulazioni?.filter((t) => imp.numeri || t.tipo !== 'left' || (n !== 'indice1' && n !== 'indice2'));
    return (
      '<style:paragraph-properties' +
      (s.prima === undefined && s.dopo === undefined ? '' : ` fo:margin-top="${pt(valore(d, n, 'prima') ?? 0)}" fo:margin-bottom="${pt(valore(d, n, 'dopo') ?? 0)}"`) +
      // I titoli numerati prendono il rientro dalla numerazione.
      ((s.sinistra === undefined && s.destra === undefined && s.primaRiga === undefined) || (conNumero && d.numeri.primo !== 'spazio') ? '' : ` fo:margin-left="${mm(valore(d, n, 'sinistra') ?? 0)}" fo:margin-right="${mm(valore(d, n, 'destra') ?? 0)}" fo:text-indent="${mm(valore(d, n, 'primaRiga') ?? 0)}" style:auto-text-indent="false"`) +
      (riga ? ` fo:line-height="${Math.round(proporzione(d, n) * 100)}%"` : '') +
      (s.allinea ? ` fo:text-align="${s.allinea === 'both' ? 'justify' : ALLINEA[s.allinea]}"` : '') +
      (s.conSeguente ? ' fo:keep-with-next="always" fo:keep-together="always"' : '') +
      (s.nuovaPagina ? ' fo:break-before="page"' : '') +
      (s.compatto ? ' style:contextual-spacing="true"' : '') +
      (s.sopra ? ` fo:border-top="${filo(s.sopra)}" fo:border-left="none" fo:border-right="none" fo:border-bottom="none" fo:padding-top="${pt(s.sopra.spazio)}" fo:padding-left="0mm" fo:padding-right="0mm" fo:padding-bottom="0mm" style:join-border="false"` : '') +
      (s.accanto ? ` fo:border-left="${filo(s.accanto)}" fo:border-right="none" fo:border-top="none" fo:border-bottom="none" fo:padding-left="${pt(s.accanto.spazio)}"` : '') +
      (tabulazioni?.length
        ? `><style:tab-stops>${tabulazioni.map((t) => `<style:tab-stop style:position="${mm(t.mm)}"${t.tipo === 'left' ? '' : ` style:type="${t.tipo}"`}${t.puntini ? ' style:leader-style="dotted" style:leader-text="."' : ''}/>`).join('')}</style:tab-stops></style:paragraph-properties>`
        : '/>')
    );
  };
  const testo = (n: NomeStile): string => {
    const s = d.stili[n];
    const a =
      (s.famiglia ? carattere(s.famiglia) : '') +
      (s.corpo ? ` fo:font-size="${pt(s.corpo)}" style:font-size-asian="${pt(s.corpo)}" style:font-size-complex="${pt(s.corpo)}"` : '') +
      (s.grassetto === undefined ? '' : ` fo:font-weight="${s.grassetto ? 'bold' : 'normal'}"`) +
      (s.corsivo === undefined ? '' : ` fo:font-style="${s.corsivo ? 'italic' : 'normal'}"`) +
      (s.colore ? ` fo:color="${s.colore}"` : '') +
      (s.spaziatura ? ` fo:letter-spacing="${pt(s.spaziatura * (valore(d, n, 'corpo') ?? 12))}"` : '') +
      (d.sillabazione && senzaSillabe.includes(n) ? ' fo:hyphenate="false"' : '');
    return a && `<style:text-properties${a}/>`;
  };
  const stili = (Object.keys(STILI_ODT) as NomeStile[])
    .filter((n) => !inutili.has(n))
    .map((n) => {
      const [nome, gruppo] = STILI_ODT[n];
      const da = BASE_DI[n];
      const seguente = SEGUENTE[n] && (inutili.has(SEGUENTE[n]!) ? 'corpo' : SEGUENTE[n]!);
      const livello = n === 'titolo1' || n === 'titoloFinale' ? 1 : n === 'titolo2' || n === 'sottotitoloCapitolo' ? 2 : n === 'titolo3' ? 3 : null;
      const lista = n === 'titoloFinale' ? ' style:list-style-name=""' : '';
      return `<style:style style:name="${codice(nome)}"${/ /.test(nome) ? ` style:display-name="${nome}"` : ''} style:family="paragraph"${da ? ` style:parent-style-name="${S(da)}"` : ''}${seguente ? ` style:next-style-name="${S(seguente)}"` : ''}${livello ? ` style:default-outline-level="${livello}"` : ''}${lista} style:class="${gruppo}">${n === 'testo' ? '' : paragrafo(n) + testo(n)}</style:style>`;
    });
  for (const k of [4, 5, 6]) stili.push(`<style:style style:name="Heading_20_${k}" style:display-name="Heading ${k}" style:family="paragraph" style:parent-style-name="Heading_20_3" style:next-style-name="Text_20_body" style:default-outline-level="${k}" style:class="text"/>`);

  const base = d.stili.testo;
  const predefinito = `<style:default-style style:family="paragraph"><style:paragraph-properties fo:orphans="2" fo:widows="2" fo:line-height="${Math.round(proporzione(d, 'testo') * 100)}%" style:tab-stop-distance="12.5mm" style:writing-mode="page"/><style:text-properties style:use-window-font-color="true"${carattere(base.famiglia ?? 'EB Garamond')} fo:font-size="${pt(base.corpo ?? 12)}" style:font-size-asian="${pt(base.corpo ?? 12)}" style:font-size-complex="${pt(base.corpo ?? 12)}" fo:language="${lingua}" fo:country="${paese || 'none'}" style:letter-kerning="true" fo:hyphenate="${d.sillabazione}" fo:hyphenation-remain-char-count="2" fo:hyphenation-push-char-count="2"/></style:default-style><style:default-style style:family="table"><style:table-properties table:border-model="collapsing"/></style:default-style><style:default-style style:family="table-row"><style:table-row-properties fo:keep-together="auto"/></style:default-style>`;
  const diTesto = (nome: string, p: string) => `<style:style style:name="${codice(nome)}"${/ /.test(nome) ? ` style:display-name="${nome}"` : ''} style:family="text">${p ? `<style:text-properties${p}/>` : ''}</style:style>`;
  const f = d.fonteSotto;
  const accento = d.numeri.colore;
  const testoStili = [
    diTesto('Endnote anchor', ' style:text-position="super 64%"'),
    diTesto('Endnote Symbol', ''),
    diTesto('Internet link', ''),
    diTesto('Visited Internet Link', ''),
    diTesto('Index Link', ''),
    diTesto('Source Text', `${carattere('Martian Mono')} fo:font-size="${pt(Math.round((base.corpo ?? 12) * 0.78 * 2) / 2)}"`),
    diTesto('Bullet Symbols', d.elenco.colore ? ` fo:color="${d.elenco.colore}"` : ''),
    diTesto('Numbering Symbols', d.elenco.colore ? ` fo:color="${d.elenco.colore}" fo:font-weight="bold"` : ''),
    diTesto('Numero del titolo 1', accento ? ` fo:color="${accento}"` : ''),
    // Il numero del secondo livello è sempre tondo e leggero, anche quando il titolo non lo è.
    diTesto('Numero del titolo 2', ' fo:font-weight="normal" fo:font-style="normal"'),
    f ? diTesto('Fonte della citazione', `${carattere(f.famiglia)} fo:font-size="${pt(f.corpo)}" fo:color="${f.colore}" fo:font-weight="normal" fo:font-style="normal"`) : '',
  ].join('');

  // Numerazione dei titoli
  const livelloTitolo = (k: 1 | 2): string => {
    const largo = k === 1 ? d.numeri.primo : d.numeri.secondo;
    const posto = largo === 'spazio' ? '<style:list-level-label-alignment text:label-followed-by="space"/>' : `<style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${mm(d.numeri.fuori ? 0 : largo)}" fo:text-indent="${mm(-largo)}" fo:margin-left="${mm(d.numeri.fuori ? 0 : largo)}"/>`;
    const livelli = k === 2 && !senzaPrimi ? ' text:display-levels="2"' : '';
    return `<text:outline-level-style text:level="${k}" text:style-name="Numero_20_del_20_titolo_20_${k}" style:num-format="1"${livelli}><style:list-level-properties text:list-level-position-and-space-mode="label-alignment">${posto}</style:list-level-properties></text:outline-level-style>`;
  };
  const vuoto = (k: number) => `<text:outline-level-style text:level="${k}" style:num-format=""><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="nothing"/></style:list-level-properties></text:outline-level-style>`;
  const capitoli = `<text:outline-style style:name="Outline">${Array.from({ length: 10 }, (_, k) => (imp.numeri && k < 2 ? livelloTitolo((k + 1) as 1 | 2) : vuoto(k + 1))).join('')}</text:outline-style>`;
  const posto = (k: number) => `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${mm(inizioTesto(d, k))}" fo:text-indent="${mm(-d.elenco.passo)}" fo:margin-left="${mm(inizioTesto(d, k))}"/></style:list-level-properties>`;
  const livelli = Array.from({ length: 10 }, (_, k) => k);
  const punto = d.elenco.segno;
  const elenchi =
    `<text:list-style style:name="List_20_1" style:display-name="List 1">${livelli.map((k) => `<text:list-level-style-bullet text:level="${k + 1}" text:style-name="Bullet_20_Symbols" text:bullet-char="${punto}">${posto(k)}<style:text-properties fo:font-family="${punto === '▪' ? 'OpenSymbol' : `'${base.famiglia}'`}"/></text:list-level-style-bullet>`).join('')}</text:list-style>` +
    `<text:list-style style:name="Numbering_20_1" style:display-name="Numbering 1">${livelli.map((k) => `<text:list-level-style-number text:level="${k + 1}" text:style-name="Numbering_20_Symbols" style:num-suffix="." style:num-format="1">${posto(k)}</text:list-level-style-number>`).join('')}</text:list-style>`;
  const note = `<text:notes-configuration text:note-class="footnote" style:num-format="1" text:start-value="0" text:footnotes-position="page" text:start-numbering-at="document"/><text:notes-configuration text:note-class="endnote" text:default-style-name="${S('nota')}" text:citation-style-name="Endnote_20_Symbol" text:citation-body-style-name="Endnote_20_anchor" text:master-page-name="Endnote" style:num-format="1" text:start-value="0"/>`;
  const cornici = '<style:style style:name="Frame" style:family="graphic"><style:graphic-properties text:anchor-type="paragraph" svg:x="0mm" svg:y="0mm" fo:padding="0mm" fo:border="none"/></style:style><style:style style:name="Graphics" style:family="graphic"><style:graphic-properties text:anchor-type="as-char" svg:y="0mm" style:vertical-pos="top" style:vertical-rel="baseline" fo:border="none" fo:padding="0mm"/></style:style>';

  // --- Pagine
  const p = d.pagina;
  const testatina = d.bordi === 'titoloSopraNumeroADestra';
  const impaginazione = (nome: string, m: { alto: number; destra: number; basso: number; sinistra: number }, conBordi: boolean) => {
    const sopra = conBordi && testatina;
    const altoRiga = (n: NomeStile) => (valore(d, n, 'interlinea') ?? 12) * 0.3528;
    const inTesta = m.alto - d.testatina;
    const inFondo = m.basso - d.piede;
    return `<style:page-layout style:name="${nome}"><style:page-layout-properties fo:page-width="${mm(p.larghezza)}" fo:page-height="${mm(p.altezza)}" style:print-orientation="portrait" fo:margin-top="${mm(sopra ? d.testatina : m.alto)}" fo:margin-right="${mm(m.destra)}" fo:margin-bottom="${mm(conBordi ? d.piede : m.basso)}" fo:margin-left="${mm(m.sinistra)}" style:writing-mode="lr-tb"><style:footnote-sep style:width="0mm" style:line-style="none" style:adjustment="left" style:rel-width="0%" style:color="#000000" style:distance-before-sep="0mm" style:distance-after-sep="${mm((d.stili.titoloFinale.dopo ?? 0) * 0.3528)}"/></style:page-layout-properties><style:header-style>${sopra ? `<style:header-footer-properties fo:min-height="${mm(inTesta)}" fo:margin-bottom="${mm(inTesta - altoRiga('testatina'))}"/>` : ''}</style:header-style><style:footer-style>${conBordi ? `<style:header-footer-properties fo:min-height="${mm(inFondo)}" fo:margin-top="${mm(inFondo - altoRiga('piede'))}"/>` : ''}</style:footer-style></style:page-layout>`;
  };
  const numero = '<text:page-number text:select-page="current">1</text:page-number>';
  const conTitolo = d.bordi === 'titoloENumeroSotto';
  const piede = (titolo: boolean) => `<style:footer><text:p text:style-name="${S('piede')}">${conTitolo ? (titolo ? `<text:span text:style-name="MT1">${xml(c.titolo)}</text:span>` : '') + '<text:tab/>' : ''}${numero}</text:p></style:footer>`;
  const testa = testatina ? `<style:header><text:p text:style-name="${S('testatina')}">${xml(c.titolo)}</text:p></style:header>` : '';
  const senzaMargini = d.copertina ? { alto: 0, destra: 0, basso: d.copertina.margine, sinistra: 0 } : p;
  return `<office:document-styles ${SPAZI}>${caratteri}<office:styles>${predefinito}${stili.join('')}${testoStili}${cornici}${capitoli}${elenchi}${note}</office:styles><office:automatic-styles>${impaginazione('Mpm1', p, true)}${impaginazione('Mpm2', senzaMargini, false)}<style:style style:name="MT1" style:family="text"><style:text-properties fo:font-style="italic"/></style:style></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Mpm1">${testa}${piede(true)}</style:master-page><style:master-page style:name="First_20_Page" style:display-name="First Page" style:page-layout-name="Mpm1" style:next-style-name="Standard">${testa}${piede(false)}</style:master-page><style:master-page style:name="Frontespizio" style:page-layout-name="Mpm2" style:next-style-name="Standard"/><style:master-page style:name="Endnote" style:page-layout-name="Mpm1">${testa}${piede(true)}</style:master-page></office:master-styles></office:document-styles>`;
}
