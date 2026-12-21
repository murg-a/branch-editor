// Motori · Traduttore .md — note
// Nel file una nota è "[^etichetta]: testo" (le righe che continuano sono rientrate di 4 spazi);
// nel testo il richiamo è "[^etichetta]". Le note richiamate dal testo principale stanno in fondo
// al file; quelle richiamate solo da alternative (o da nessuno) stanno nel commento
// <!-- note-nascoste -->, così il file resta pulito se lo apre un altro programma.
// I numeri non sono nel file: si contano ogni volta, nell'ordine del testo principale.

import type { Blocco, Documento, Id } from '../../nucleo/modello';

export interface Nota {
  etichetta: string;
  /** Il testo della nota, in markdown, senza "[^etichetta]: " e senza rientri. */
  testo: string;
  /** Sta nel commento delle note nascoste. */
  nascosta: boolean;
}

const DEF = /^\[\^([^\]\s]+)\]:[ \t]?/;
const RICHIAMO = /\[\^([^\]\s]+)\](?!:)/g;

/** Le etichette richiamate in un testo, nell'ordine (anche ripetute). */
export function richiami(md: string): string[] {
  const out: string[] = [];
  for (const m of md.matchAll(RICHIAMO)) out.push(m[1]);
  return out;
}

function leggiDefinizione(t: string): { etichetta: string; testo: string } | null {
  const m = t.match(DEF);
  if (!m) return null;
  const righe = t.slice(m[0].length).split('\n');
  const testo = righe.map((r, i) => (i === 0 ? r : r.replace(/^( {1,4}|\t)/, ''))).join('\n');
  return { etichetta: m[1], testo: testo.replace(/\s+$/, '') };
}

export function scriviDefinizione(etichetta: string, testo: string): string {
  const righe = testo.replace(/\s+$/, '').split('\n');
  return `[^${etichetta}]: ` + righe.map((r, i) => (i === 0 || r === '' ? r : '    ' + r)).join('\n');
}

function corpoNascoste(b: Blocco): string[] {
  const t = b.testo;
  const inizio = t.indexOf('\n');
  const fine = t.lastIndexOf('-->');
  if (inizio < 0 || fine < inizio) return [];
  const corpo = t.slice(inizio + 1, fine).replace(/--&gt;/g, '-->');
  const defs: string[] = [];
  for (const r of corpo.split('\n')) {
    if (DEF.test(r)) defs.push(r);
    else if (defs.length) defs[defs.length - 1] += '\n' + r;
  }
  return defs.map((d) => d.replace(/\s+$/, ''));
}

/** Tutte le note del documento: prima quelle in fondo al file, poi quelle nascoste. */
export function leggiNote(d: Documento): Nota[] {
  const out: Nota[] = [];
  for (const b of d.note) {
    const n = leggiDefinizione(b.testo);
    if (n) out.push({ ...n, nascosta: false });
  }
  if (d.noteNascoste) {
    for (const t of corpoNascoste(d.noteNascoste)) {
      const n = leggiDefinizione(t);
      if (n) out.push({ ...n, nascosta: true });
    }
  }
  return out;
}

/**
 * Le note del documento come devono essere scritte. Ciò che non cambia resta identico
 * (stessi oggetti, stessi spazi), così un file aperto e salvato non cambia.
 */
export function scriviNote(d: Documento, note: readonly Nota[]): { note: Blocco[]; noteNascoste: Blocco | null } {
  const vecchie = new Map<string, Blocco>();
  for (const b of d.note) {
    const n = leggiDefinizione(b.testo);
    if (n) vecchie.set(n.etichetta + '\u0000' + n.testo, b);
  }
  const visibili: Blocco[] = [];
  for (const n of note) {
    if (n.nascosta) continue;
    const b = vecchie.get(n.etichetta + '\u0000' + n.testo);
    visibili.push(b ? b : { testo: scriviDefinizione(n.etichetta, n.testo) });
  }
  // Le righe non riconosciute come note (rare) restano dove erano.
  const altre = d.note.filter((b) => !leggiDefinizione(b.testo));
  const nascoste = note.filter((n) => n.nascosta);
  const primaNascoste = leggiNote({ ...d, note: [] });
  let noteNascoste: Blocco | null;
  if (primaNascoste.length === nascoste.length && primaNascoste.every((n, i) => n.etichetta === nascoste[i].etichetta && n.testo === nascoste[i].testo)) noteNascoste = d.noteNascoste;
  else if (!nascoste.length) noteNascoste = null;
  else {
    const corpo = nascoste.map((n) => scriviDefinizione(n.etichetta, n.testo)).join('\n\n').replace(/-->/g, '--&gt;');
    noteNascoste = { testo: `<!-- note-nascoste\n${corpo}\n-->`, ...(d.noteNascoste?.spazioDopo !== undefined ? { spazioDopo: d.noteNascoste.spazioDopo } : {}) };
  }
  return { note: [...visibili, ...altre], noteNascoste };
}

/** Dove sono richiamate le note: numero (testo principale) o solo alternative / In attesa. */
export interface StatoNote {
  /** Numero della nota, nell'ordine del testo principale (centri e titoli). */
  numeri: Map<string, number>;
  /** Il primo posto dove la nota è richiamata: riga (o titolo, o paragrafo In attesa) e paragrafo. */
  dove: Map<string, { elemento: Id; paragrafo?: Id; centro: boolean }>;
}

export function statoNote(d: Documento): StatoNote {
  const numeri = new Map<string, number>();
  const dove: StatoNote['dove'] = new Map();
  const segna = (testo: string, elemento: Id, paragrafo: Id | undefined, centro: boolean) => {
    for (const e of richiami(testo)) {
      if (centro && !numeri.has(e)) numeri.set(e, numeri.size + 1);
      const prima = dove.get(e);
      if (!prima || (centro && !prima.centro)) dove.set(e, { elemento, paragrafo, centro });
    }
  };
  for (const el of d.corpo) {
    if (el.tipo === 'titolo') segna(el.testo, el.id, undefined, true);
    else if (el.centro) segna(el.centro.testo, el.id, el.centro.id, true);
  }
  for (const el of d.corpo) {
    if (el.tipo !== 'riga') continue;
    for (const p of [...el.sinistra, ...el.destra]) segna(p.testo, el.id, p.id, false);
  }
  for (const p of d.attesa) segna(p.testo, p.id, p.id, false);
  return { numeri, dove };
}

/** Le note sistemate per il file: quelle del testo principale in fondo, le altre nascoste. */
export function sistemaNote(d: Documento): Documento {
  if (!d.note.length && !d.noteNascoste) return d;
  const { numeri } = statoNote(d);
  const note = leggiNote(d);
  if (note.every((n) => n.nascosta === !numeri.has(n.etichetta))) return d;
  const giuste = note.map((n) => ({ ...n, nascosta: !numeri.has(n.etichetta) }));
  // Le note visibili nell'ordine in cui erano; quelle che diventano visibili vanno in coda.
  const ordinate = [...giuste.filter((n, i) => !n.nascosta && !note[i].nascosta), ...giuste.filter((n, i) => !n.nascosta && note[i].nascosta), ...giuste.filter((n) => n.nascosta)];
  return { ...d, ...scriviNote(d, ordinate) };
}

/** Un'etichetta nuova, che nel documento non c'è ancora. */
export function nuovaEtichetta(d: Documento): string {
  const usate = new Set(leggiNote(d).map((n) => n.etichetta));
  const lettere = 'abcdefghijkmnopqrstuvwxyz23456789';
  for (;;) {
    let s = 'n-';
    for (let i = 0; i < 4; i++) s += lettere[Math.floor(Math.random() * lettere.length)];
    if (!usate.has(s)) return s;
  }
}
