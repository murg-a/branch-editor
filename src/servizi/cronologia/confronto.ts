// Servizi · Cronologia — una versione passata a confronto con il documento di adesso
// Accoppia i paragrafi delle due versioni (i codici nel file ci sono solo dove servono, quindi si
// guarda soprattutto il testo), segna nel testo le parole tolte e quelle aggiunte e dice quali
// paragrafi di allora non ci sono più da nessuna parte: sono quelli che si possono recuperare.
// Non cambia il documento: prepara i comandi, li esegue chi li ha chiesti.

import type { Comando } from '../../nucleo/comandi';
import { haAlternative, paragrafiRiga, type Documento, type Elemento, type Id, type Paragrafo } from '../../nucleo/modello';
import { leggiNote, partiImmagine, richiami, scriviNote, statoNote, testoVisibile, type Nota } from '../../motori/traduttore-md';
import { citazioneComposta, codiciCitati, leggiFonti, scriviFonti, trovaCitazioni, type Fonte } from '../../motori/bibliografia';
import { comuni } from './differenze';

/** Un tratto di testo: com'era e com'è, o solo di allora (tolto), o solo di adesso (aggiunto). */
export interface Tratto {
  come: 'uguale' | 'tolto' | 'aggiunto';
  testo: string;
  /** Com'è scritto: b grassetto, i corsivo, s barrato, c codice, l link. */
  segni: string;
  /** Il numero di una nota, o il segno di una voce d'elenco. */
  tipo?: 'nota' | 'segno';
}

/** Un'immagine: la stessa, quella di allora o quella di adesso. */
export interface Figura {
  come: Tratto['come'];
  src: string;
}

/** Un paragrafo di allora (alternativa o In attesa) buttato via, o cambiato dopo. */
export interface Persa {
  paragrafo: Paragrafo;
  cambiata: boolean;
  tratti: Tratto[];
  figure: Figura[];
}

export interface VoceConfronto {
  /** uguale, cambiato, tolto (c'era e non c'è più) o nuovo (non c'era). */
  stato: 'uguale' | 'cambiato' | 'tolto' | 'nuovo';
  vecchio: Elemento | null;
  nuovo: Elemento | null;
  /** Le immagini (se allora o adesso il paragrafo è un'immagine): i tratti sono la didascalia. */
  figure: Figura[];
  tratti: Tratto[];
  /** Stesso testo, in un altro punto del documento: allora qui (tolto) o adesso qui (nuovo). */
  spostato: boolean;
  /** Il testo di allora non c'è più da nessuna parte: si può recuperare. */
  perso: boolean;
  /** Il testo di allora adesso è fra le alternative della riga, o In attesa. */
  altrove: 'alternativa' | 'attesa' | null;
  /** Alternative di allora il cui testo non c'è più da nessuna parte. */
  alternativePerse: Persa[];
  /** Quante alternative ci sono adesso che allora non c'erano. */
  alternativeNuove: number;
  /** Dove rimettere un paragrafo tolto: dopo questo elemento di adesso (null = all'inizio). */
  dopo: Id | null;
}

export interface Confronto {
  voci: VoceConfronto[];
  attesaPersa: Persa[];
  /** Solo le note cambiate, tolte o nuove. */
  note: { etichetta: string; numero: number | null; stato: 'cambiato' | 'tolto' | 'nuovo'; tratti: Tratto[] }[];
  /** È cambiata l'intestazione (titolo, fonti, scelte di esportazione). */
  intestazione: boolean;
  modifiche: number;
}

export const testoDi = (e: Elemento): string => (e.tipo === 'titolo' ? e.testo : (e.centro?.testo ?? ''));
const tipoDi = (e: Elemento): string => (e.tipo === 'titolo' ? 'titolo' : (e.centro?.tipo ?? 'testo'));
const chiave = (e: Elemento): string => (testoDi(e).trim() === '' ? '' : (e.tipo === 'titolo' ? 't ' : 'p ') + testoDi(e).trim());

const srcDi = (p: { tipo: string; testo: string } | null | undefined): string | null => (p?.tipo === 'immagine' ? (partiImmagine(p.testo)?.src ?? null) : null);
function figure(allora: string | null, adesso: string | null): Figura[] {
  if (allora !== null && allora === adesso) return [{ come: 'uguale', src: allora }];
  return [...(allora !== null ? [{ come: 'tolto' as const, src: allora }] : []), ...(adesso !== null ? [{ come: 'aggiunto' as const, src: adesso }] : [])];
}

// ---------------------------------------------------------------------------
// Dal markdown alle parole

interface Parola {
  testo: string;
  segni: string;
  tipo?: 'nota' | 'segno';
  /** Due parole sono la stessa se hanno la stessa chiave. */
  chiave: string;
}

interface Contesto {
  numeri: Map<string, number>;
  fonti: Map<string, Fonte>;
}
const contesto = (d: Documento): Contesto => ({ numeri: statoNote(d).numeri, fonti: new Map(leggiFonti(d.intestazione).map((f) => [f.id, f])) });

const PAROLA = /\[\^([^\]\s]+)\]|[\p{L}\p{N}]+['’]?|\n|[^\S\n]+|[^\p{L}\p{N}\s]/gu;
const SEGNO = /^\s*(?:([-*+])|(\d+[.)]))\s/;

/** Il testo come si legge, diviso in parole, spazi e segni; note e citazioni sono un pezzo solo. */
function parole(md: string, tipo: string, c: Contesto): Parola[] {
  const v = testoVisibile(md, tipo);
  const out: Parola[] = [];
  const righeMd = tipo === 'elenco' || tipo === 'testo' ? md.split('\n') : [];
  const elenco = !v.grezzo && righeMd.some((r) => SEGNO.test(r)) && v.testo.split('\n').length === righeMd.length && tipo === 'elenco';
  let riga = 0;
  const segno = () => {
    const m = elenco ? righeMd[riga].match(SEGNO) : null;
    if (m) out.push({ testo: (m[2] ?? '•') + ' ', segni: '', tipo: 'segno', chiave: '\u0001' });
  };
  segno();
  const citazioni = new Map((v.grezzo ? [] : trovaCitazioni(v.testo)).map((x) => [x.inizio, x]));
  let salta = 0;
  for (const m of v.testo.matchAll(PAROLA)) {
    const da = m.index!;
    if (da < salta) continue;
    const segni = v.segni?.[da] ?? '';
    const cit = citazioni.get(da);
    if (cit) {
      salta = cit.fine;
      out.push({ testo: citazioneComposta(cit, c.fonti).testo, segni, chiave: v.testo.slice(da, cit.fine) + '\u0000' + segni });
    } else if (m[1] !== undefined && !v.grezzo) out.push({ testo: String(c.numeri.get(m[1]) ?? '–'), segni, tipo: 'nota', chiave: m[0] });
    else {
      // Un cambio di aspetto dentro la parola (mezza in corsivo) la divide.
      let inizio = da;
      const fine = da + m[0].length;
      for (let k = da + 1; k <= fine; k++) {
        if (k < fine && (v.segni?.[k] ?? '') === (v.segni?.[inizio] ?? '')) continue;
        const s = v.segni?.[inizio] ?? '';
        const t = v.testo.slice(inizio, k);
        out.push({ testo: t, segni: s, chiave: t + '\u0000' + (t.trim() ? s : '') });
        inizio = k;
      }
      if (m[0] === '\n') {
        riga++;
        segno();
      }
    }
  }
  return out;
}

const eParola = (p: Parola) => p.tipo === 'nota' || /[\p{L}\p{N}]/u.test(p.testo);

function unisci(come: Tratto['come'], lista: readonly Parola[], out: Tratto[]) {
  for (const p of lista) {
    const u = out[out.length - 1];
    if (u && u.come === come && u.segni === p.segni && !u.tipo && !p.tipo) u.testo += p.testo;
    else out.push({ come, testo: p.testo, segni: p.segni, ...(p.tipo ? { tipo: p.tipo } : {}) });
  }
}

/** Le parole tolte e aggiunte. Se resta troppo poco in comune: tutto il vecchio, poi tutto il nuovo. */
function confrontaParole(a: Parola[], b: Parola[]): Tratto[] {
  const coppie = comuni(
    a.map((p) => p.chiave),
    b.map((p) => p.chiave),
  );
  const insieme = a.filter(eParola).length + b.filter(eParola).length;
  const inComune = coppie.filter(([i]) => eParola(a[i])).length;
  const out: Tratto[] = [];
  if (insieme && (2 * inComune) / insieme < 0.3) {
    unisci('tolto', a, out);
    unisci('aggiunto', a.length && b.length ? [{ testo: '\n', segni: '', chiave: '' }, ...b] : b, out);
    return out;
  }
  // Uno spazio o una virgola uguali fra due parole cambiate non si contano: si leggerebbe a singhiozzo.
  const tenute: [number, number][] = [];
  for (let k = 0; k < coppie.length; ) {
    let f = k;
    while (f + 1 < coppie.length && coppie[f + 1][0] === coppie[f][0] + 1 && coppie[f + 1][1] === coppie[f][1] + 1) f++;
    const gruppo = coppie.slice(k, f + 1);
    const inMezzo = coppie[k][0] > 0 && coppie[k][1] > 0 && coppie[f][0] < a.length - 1 && coppie[f][1] < b.length - 1;
    if (!inMezzo || gruppo.some(([i]) => eParola(a[i]) || a[i].tipo === 'segno' || a[i].testo === '\n')) tenute.push(...gruppo);
    k = f + 1;
  }
  accosta(tenute, a, b, 0);
  accosta(tenute, b, a, 1);
  let i = 0;
  let j = 0;
  for (const [x, y] of [...tenute, [a.length, b.length]]) {
    unisci('tolto', a.slice(i, x), out);
    unisci('aggiunto', b.slice(j, y), out);
    if (x < a.length) unisci('uguale', [b[y]], out);
    i = x + 1;
    j = y + 1;
  }
  return out;
}

/**
 * Dove comincia un'aggiunta è a volte una scelta: «come{ piccolo} approdo» o «come {piccolo }approdo».
 * Meglio dalla parola; e negli elenchi meglio la voce intera, con il suo segno.
 * (lato 0: aggiunte in b; lato 1: la stessa cosa a parti scambiate, per le parole tolte.)
 */
function accosta(tenute: [number, number][], a: readonly Parola[], b: readonly Parola[], lato: 0 | 1) {
  const altro = lato ? 0 : 1;
  const sposta = (k: number, y: number) => (tenute[k] = lato ? [y, tenute[k][1]] : [tenute[k][0], y]);
  for (let k = 1; k < tenute.length; k++) {
    const [x0, y0] = [tenute[k - 1][lato], tenute[k - 1][altro]];
    const [x1, y1] = [tenute[k][lato], tenute[k][altro]];
    if (x1 !== x0 + 1 || y1 === y0 + 1) continue;
    if (a[x0].tipo === 'segno' && b[y1 - 1].tipo === 'segno') sposta(k - 1, y1 - 1);
    else if (b[y0 + 1].chiave === a[x1].chiave && /^[^\S\n]+$/.test(a[x1].testo)) sposta(k, y0 + 1);
  }
}

const tuttoCome = (come: Tratto['come'], md: string, tipo: string, c: Contesto): Tratto[] => {
  const out: Tratto[] = [];
  unisci(come, parole(md, tipo, c), out);
  return out;
};

// ---------------------------------------------------------------------------
// Accoppiare i paragrafi

/** Quanto si somigliano due testi (0–1): parole in comune. */
function somiglianza(a: Map<string, number>, b: Map<string, number>): number {
  let inComune = 0;
  let tutte = 0;
  for (const [p, n] of a) {
    tutte += n;
    inComune += Math.min(n, b.get(p) ?? 0);
  }
  for (const n of b.values()) tutte += n;
  return tutte ? (2 * inComune) / tutte : 0;
}
function conta(t: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) m.set(p, (m.get(p) ?? 0) + 1);
  return m;
}

/** Coppie [vecchio, nuovo]: prima i testi uguali, poi, nei buchi, quelli che si somigliano. */
function accoppia(a: readonly Elemento[], b: readonly Elemento[]): [number, number][] {
  const uguali = comuni(a.map(chiave), b.map(chiave));
  const out: [number, number][] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...uguali, [a.length, b.length] as [number, number]]) {
    out.push(...buco(a, b, i, x, j, y));
    if (x < a.length) out.push([x, y]);
    i = x + 1;
    j = y + 1;
  }
  return out;
}

function buco(a: readonly Elemento[], b: readonly Elemento[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const n = a1 - a0;
  const m = b1 - b0;
  if (!n || !m) return [];
  const contaA = a.slice(a0, a1).map((e) => conta(testoDi(e)));
  const contaB = b.slice(b0, b1).map((e) => conta(testoDi(e)));
  const testi = (e: Elemento) => new Set(e.tipo === 'riga' ? paragrafiRiga(e).flatMap((p) => (p.testo.trim() ? [p.testo.trim()] : [])) : []);
  const testiA = a.slice(a0, a1).map(testi);
  const testiB = b.slice(b0, b1).map(testi);
  const punti = (i: number, j: number): number => {
    const x = a[a0 + i];
    const y = b[b0 + j];
    if (x.tipo !== y.tipo) return 0;
    if (x.tipo === 'titolo' && x.id === y.id) return 1;
    if (x.tipo === 'riga' && y.tipo === 'riga') {
      if (x.centro && x.centro.id === y.centro?.id) return 1;
      // La stessa riga con un'altra alternativa al centro.
      for (const t of testiA[i]) if (testiB[j].has(t)) return 0.95;
    }
    const s = somiglianza(contaA[i], contaB[j]);
    return s >= 0.4 ? s : 0;
  };
  // Buchi enormi (testo riscritto da cima a fondo): si confrontano solo i vicini.
  const fascia = n * m > 40_000 ? 60 : Infinity;
  const largo = m + 1;
  const t = new Float32Array((n + 1) * largo);
  const p = new Float32Array(n * m);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      const s = Math.abs(i - (j * n) / m) <= fascia ? punti(i, j) : 0;
      p[i * m + j] = s;
      t[i * largo + j] = Math.max(t[(i + 1) * largo + j], t[i * largo + j + 1], s ? s + t[(i + 1) * largo + j + 1] : 0);
    }
  const out: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const s = p[i * m + j];
    if (s && t[i * largo + j] === Math.fround(s + t[(i + 1) * largo + j + 1])) out.push([a0 + i++, b0 + j++]);
    else if (t[(i + 1) * largo + j] >= t[i * largo + j + 1]) i++;
    else j++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Il confronto

export function confronta(allora: Documento, adesso: Documento): Confronto {
  const ca = contesto(allora);
  const cb = contesto(adesso);
  const coppie = accoppia(allora.corpo, adesso.corpo);

  // Dove stanno i testi di adesso: un paragrafo che c'è ancora da qualche parte non è perso.
  const inTronco = new Set<string>();
  const inAlternative = new Set<string>();
  const inAttesa = new Set(adesso.attesa.map((p) => p.testo.trim()));
  for (const e of adesso.corpo) {
    inTronco.add(testoDi(e).trim());
    if (e.tipo === 'riga') for (const p of [...e.sinistra, ...e.destra]) inAlternative.add(p.testo.trim());
  }
  const ceAncora = (t: string) => t === '' || inTronco.has(t) || inAlternative.has(t) || inAttesa.has(t);
  const diAllora = new Set<string>();
  const codiciAllora = new Set<Id>();
  for (const p of [...allora.attesa, ...allora.corpo.flatMap((e) => (e.tipo === 'riga' ? paragrafiRiga(e) : []))]) {
    diAllora.add(p.testo.trim());
    codiciAllora.add(p.id);
  }
  // Alternative e paragrafi In attesa hanno sempre il loro codice nel file: se c'è ancora, è
  // lo stesso paragrafo cambiato dopo.
  const conCodice = new Map<Id, Paragrafo>();
  for (const p of [...adesso.attesa, ...adesso.corpo.flatMap((e) => (e.tipo === 'riga' ? [...e.sinistra, ...e.destra] : []))]) conCodice.set(p.id, p);
  const gettati = (lista: readonly Paragrafo[]): Persa[] =>
    lista
      .filter((p) => !ceAncora(p.testo.trim()))
      .map((p) => {
        const ora = conCodice.get(p.id);
        return { paragrafo: p, cambiata: !!ora, figure: figure(srcDi(p), ora ? srcDi(ora) : null), tratti: ora ? confrontaParole(parole(p.testo, p.tipo, ca), parole(ora.testo, ora.tipo, cb)) : tuttoCome('tolto', p.testo, p.tipo, ca) };
      });

  const voci: VoceConfronto[] = [];
  let dopo: Id | null = null;
  const metti = (x: Elemento | null, y: Elemento | null) => {
    const ta = x ? testoDi(x).trim() : '';
    const uguale = !!x && !!y && chiave(x) === chiave(y);
    const stato = uguale ? 'uguale' : x && y ? 'cambiato' : x ? 'tolto' : 'nuovo';
    const tratti = uguale
      ? tuttoCome('uguale', testoDi(y!), tipoDi(y!), cb)
      : x && y
        ? confrontaParole(parole(testoDi(x), tipoDi(x), ca), parole(testoDi(y), tipoDi(y), cb))
        : x
          ? tuttoCome('tolto', testoDi(x), tipoDi(x), ca)
          : tuttoCome('aggiunto', testoDi(y!), tipoDi(y!), cb);
    const perso = !!x && !uguale && !ceAncora(ta);
    voci.push({
      stato,
      vecchio: x,
      nuovo: y,
      figure: figure(x?.tipo === 'riga' ? srcDi(x.centro) : null, y?.tipo === 'riga' ? srcDi(y.centro) : null),
      tratti,
      spostato: false,
      perso,
      altrove: uguale || perso || !ta || inTronco.has(ta) ? null : inAlternative.has(ta) ? 'alternativa' : 'attesa',
      alternativePerse: x?.tipo === 'riga' ? gettati([...x.sinistra, ...x.destra]) : [],
      alternativeNuove: y?.tipo === 'riga' ? [...y.sinistra, ...y.destra].filter((p) => p.testo.trim() && !diAllora.has(p.testo.trim()) && !codiciAllora.has(p.id)).length : 0,
      dopo,
    });
    if (y) dopo = y.id;
  };
  let i = 0;
  let j = 0;
  for (const [x, y] of [...coppie, [allora.corpo.length, adesso.corpo.length]]) {
    while (i < x) metti(allora.corpo[i++], null);
    while (j < y) metti(null, adesso.corpo[j++]);
    if (x < allora.corpo.length) metti(allora.corpo[i++], adesso.corpo[j++]);
  }

  // Tolto da una parte e uguale dall'altra: è stato spostato, non riscritto.
  const nuovi = new Map<string, VoceConfronto[]>();
  for (const v of voci) if (v.stato === 'nuovo') nuovi.set(chiave(v.nuovo!), [...(nuovi.get(chiave(v.nuovo!)) ?? []), v]);
  for (const v of voci) {
    if (v.stato !== 'tolto' || !chiave(v.vecchio!)) continue;
    const altro = nuovi.get(chiave(v.vecchio!))?.shift();
    if (altro) v.spostato = altro.spostato = true;
  }

  // Righe vuote venute o sparite: non sono una modifica da mostrare.
  const conRami = (e: Elemento | null) => e?.tipo === 'riga' && haAlternative(e);
  const mostrate = voci.filter((v) => v.tratti.length || v.figure.length || v.alternativePerse.length || v.alternativeNuove || (v.stato === 'uguale' && conRami(v.nuovo)));
  const attesaPersa = gettati(allora.attesa);
  const note = confrontaNote(leggiNote(allora), leggiNote(adesso), ca, cb);
  const intestazione = (allora.intestazione?.testo.trim() ?? '') !== (adesso.intestazione?.testo.trim() ?? '');
  return { voci: mostrate, attesaPersa, note, intestazione, modifiche: mostrate.filter(modificata).length + attesaPersa.length + note.length };
}

/** Una voce da contare fra le modifiche (uno spostamento conta una volta, dove il testo è adesso). */
export function modificata(v: VoceConfronto): boolean {
  if (v.alternativePerse.length || v.alternativeNuove) return true;
  return v.stato !== 'uguale' && !(v.stato === 'tolto' && v.spostato);
}

function confrontaNote(a: Nota[], b: Nota[], ca: Contesto, cb: Contesto): Confronto['note'] {
  const out: Confronto['note'] = [];
  const nuove = new Map(b.map((n) => [n.etichetta, n]));
  const vecchie = new Set(a.map((n) => n.etichetta));
  for (const n of a) {
    const ora = nuove.get(n.etichetta);
    if (ora?.testo === n.testo || (!ora && !n.testo.trim())) continue;
    out.push({
      etichetta: n.etichetta,
      numero: ca.numeri.get(n.etichetta) ?? null,
      stato: ora ? 'cambiato' : 'tolto',
      tratti: ora ? confrontaParole(parole(n.testo, 'testo', ca), parole(ora.testo, 'testo', cb)) : tuttoCome('tolto', n.testo, 'testo', ca),
    });
  }
  for (const n of b) if (!vecchie.has(n.etichetta) && n.testo.trim()) out.push({ etichetta: n.etichetta, numero: cb.numeri.get(n.etichetta) ?? null, stato: 'nuovo', tratti: tuttoCome('aggiunto', n.testo, 'testo', cb) });
  return out;
}

// ---------------------------------------------------------------------------
// Recuperare

/** Note e fonti richiamate da un testo di allora che adesso mancano: tornano con lui. */
function compagni(testo: string, allora: Documento, adesso: Documento): Comando[] {
  const out: Comando[] = [];
  const noteOra = leggiNote(adesso);
  const serve = new Set(richiami(testo).filter((e) => !noteOra.some((n) => n.etichetta === e)));
  const note = leggiNote(allora).filter((n) => serve.has(n.etichetta));
  if (note.length) out.push({ nome: 'AggiornaNote', note: scriviNote(adesso, [...noteOra, ...note]) });
  const fontiOra = leggiFonti(adesso.intestazione);
  const cerca = new Set([testo, ...note.map((n) => n.testo)].flatMap(codiciCitati).filter((k) => !fontiOra.some((f) => f.id === k)));
  const fonti = cerca.size ? leggiFonti(allora.intestazione).filter((f) => cerca.has(f.id)) : [];
  if (fonti.length) out.push({ nome: 'ScriviIntestazione', intestazione: scriviFonti(adesso.intestazione, [...fontiOra, ...fonti]) });
  return out;
}

/** Un paragrafo di allora torna come alternativa della riga, o In attesa (riga null). */
export function recuperaComeRamo(paragrafo: Paragrafo, riga: Id | null, allora: Documento, adesso: Documento): Comando[] {
  return [{ nome: 'RecuperaComeRamo', paragrafo, riga }, ...compagni(paragrafo.testo, allora, adesso)];
}

/** Un paragrafo o un titolo tolto torna al suo posto, con le sue alternative che non ci sono più. */
export function rimettiAlSuoPosto(v: VoceConfronto, allora: Documento, adesso: Documento): Comando[] {
  const e = v.vecchio;
  if (!e) return [];
  const perse = new Set(v.alternativePerse.map((x) => x.paragrafo));
  const elemento: Elemento = e.tipo === 'titolo' ? e : { ...e, sinistra: e.sinistra.filter((p) => perse.has(p)), destra: e.destra.filter((p) => perse.has(p)) };
  const testi = [testoDi(e), ...[...perse].map((p) => p.testo)].join('\n\n');
  return [{ nome: 'RimettiElemento', elemento, dopo: v.dopo }, ...compagni(testi, allora, adesso)];
}
