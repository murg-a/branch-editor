// Servizi · Ricerca
// Cerca una parola o una frase nel documento, in quello che si legge (non nei segni del markdown).
// Tre ambiti: solo il testo principale (centri e titoli), tutta la riga (anche le alternative),
// tutto (anche i paragrafi In attesa). Prepara anche le sostituzioni: il nucleo le esegue in un
// solo passo, che Ctrl+Z annulla tutto insieme. Non cambia nulla da solo.

import type { Documento, Id, Paragrafo } from '../../nucleo/modello';
import { conDidascalia, leggiNote, partiImmagine, scriviNote, testoVisibile, type Visibile } from '../../motori/traduttore-md';
import type { NoteDelFile } from '../../nucleo/comandi';

export type Ambito = 'tronco' | 'riga' | 'tutto';

export interface Opzioni {
  ambito: Ambito;
  /** Distingue maiuscole e minuscole. */
  maiuscole: boolean;
  /** Solo parole intere ("re" non trova "regola"). */
  paroleIntere: boolean;
}

export const OPZIONI_INIZIALI: Opzioni = { ambito: 'tronco', maiuscole: false, paroleIntere: false };

export type Dove = 'centro' | 'titolo' | 'alternativa' | 'attesa' | 'nota';

export interface Risultato {
  dove: Dove;
  /** La riga o il titolo; per In attesa, il paragrafo; per una nota, la sua etichetta. */
  elemento: Id;
  /** Il paragrafo (per centro, alternativa e In attesa). */
  paragrafo?: Id;
  lato?: 'sinistra' | 'destra';
  /** Quante volte è già stato trovato prima, nello stesso paragrafo (0 = la prima). */
  numero: number;
  /** Posizione nel testo visibile. */
  inizio: number;
  fine: number;
  /** Posizione nel markdown del paragrafo. */
  mdInizio: number;
  mdFine: number;
  /** Un pezzo di testo attorno, per l'elenco dei risultati. */
  prima: string;
  trovato: string;
  dopo: string;
  /** Titolo del capitolo in cui si trova (null = prima di ogni titolo). */
  capitolo: Id | null;
  /** Paragrafo scritto così com'è (codice, tabella). */
  grezzo: boolean;
}

const LETTERA = /[\p{L}\p{N}_]/u;

/** Le posizioni [inizio, fine) di cerca dentro testo. */
export function trovaInTesto(testo: string, cerca: string, o: Pick<Opzioni, 'maiuscole' | 'paroleIntere'>): [number, number][] {
  if (!cerca) return [];
  const t = o.maiuscole ? testo : minuscolo(testo);
  const c = o.maiuscole ? cerca : minuscolo(cerca);
  const out: [number, number][] = [];
  // I richiami delle note ([^n-ab12]) nel foglio sono numeretti: dentro non si cerca.
  // Lo stesso per le citazioni [@rossi2020], che nel foglio si vedono composte.
  const richiami = testo.includes('[^') || testo.includes('@') ? [...testo.matchAll(/\[\^[^\]\s]+\](?!:)|\[[^[\]\n]*@[^[\]\n]*\](?!\()/g)].map((m) => [m.index!, m.index! + m[0].length]) : [];
  let i = 0;
  for (;;) {
    const k = t.indexOf(c, i);
    if (k < 0) break;
    const f = k + c.length;
    if (richiami.some(([a, b]) => k < b && f > a)) {
      i = k + 1;
      continue;
    }
    if (!o.paroleIntere || ((k === 0 || !LETTERA.test(t[k - 1])) && (f >= t.length || !LETTERA.test(t[f])))) {
      out.push([k, f]);
      i = f;
    } else i = k + 1;
  }
  return out;
}

/** Minuscolo lettera per lettera, senza cambiare la lunghezza del testo. */
function minuscolo(s: string): string {
  const l = s.toLowerCase();
  if (l.length === s.length) return l;
  let r = '';
  for (const ch of s) {
    const x = ch.toLowerCase();
    r += x.length === ch.length ? x : ch;
  }
  return r;
}

/** Tutti i risultati, nell'ordine del documento (per ogni riga: da sinistra a destra). */
export function cerca(d: Documento, testo: string, o: Opzioni): Risultato[] {
  const out: Risultato[] = [];
  if (!testo) return out;
  let capitolo: Id | null = null;
  const aggiungi = (v: Visibile, base: Omit<Risultato, 'numero' | 'inizio' | 'fine' | 'mdInizio' | 'mdFine' | 'prima' | 'trovato' | 'dopo' | 'capitolo' | 'grezzo'>) => {
    trovaInTesto(v.testo, testo, o).forEach(([s, e], numero) => {
      out.push({
        ...base,
        numero,
        inizio: s,
        fine: e,
        mdInizio: v.mappa[s],
        mdFine: v.mappa[e - 1] + 1,
        prima: estratto(v.testo.slice(Math.max(0, s - 40), s), true),
        trovato: v.testo.slice(s, e),
        dopo: estratto(v.testo.slice(e, e + 60), false),
        capitolo,
        grezzo: !!v.grezzo,
      });
    });
  };
  const paragrafo = (p: Paragrafo) => testoVisibile(p.testo, p.tipo);
  for (const el of d.corpo) {
    if (el.tipo === 'titolo') {
      capitolo = el.id;
      aggiungi(testoVisibile(el.testo, 'titolo'), { dove: 'titolo', elemento: el.id });
      continue;
    }
    if (o.ambito !== 'tronco') for (const p of el.sinistra) aggiungi(paragrafo(p), { dove: 'alternativa', elemento: el.id, paragrafo: p.id, lato: 'sinistra' });
    if (el.centro) aggiungi(paragrafo(el.centro), { dove: 'centro', elemento: el.id, paragrafo: el.centro.id });
    if (o.ambito !== 'tronco') for (const p of el.destra) aggiungi(paragrafo(p), { dove: 'alternativa', elemento: el.id, paragrafo: p.id, lato: 'destra' });
  }
  if (o.ambito === 'tutto') {
    capitolo = null;
    for (const p of d.attesa) aggiungi(paragrafo(p), { dove: 'attesa', elemento: p.id, paragrafo: p.id });
    for (const n of leggiNote(d)) aggiungi(testoVisibile(n.testo, 'testo'), { dove: 'nota', elemento: n.etichetta });
  }
  return out;
}

function estratto(t: string, primaParte: boolean): string {
  const s = t.replace(/\s+/g, ' ');
  if (primaParte) {
    if (t.length < 40) return s.trimStart();
    const k = s.indexOf(' ');
    return '…' + (k >= 0 && k < 15 ? s.slice(k + 1) : s);
  }
  if (t.length < 60) return s.trimEnd();
  const k = s.lastIndexOf(' ');
  return (k > 40 ? s.slice(0, k) : s) + '…';
}

/** Un cambio di testo da mandare al nucleo (comando SostituisciTesti). */
export interface Cambio {
  /** Riga, titolo o (per In attesa) paragrafo. */
  elemento: Id;
  paragrafo?: Id;
  dove: Exclude<Dove, 'nota'>;
  testo: string;
}

/**
 * Prepara la sostituzione dei risultati scelti. Un risultato che attraversa un segno del markdown
 * (es. metà parola in grassetto) si salta, per non rompere la formattazione: lo si conta in saltati.
 */
export function preparaSostituzioni(d: Documento, risultati: readonly Risultato[], con: string): { cambi: Cambio[]; note?: NoteDelFile; fatti: number; saltati: number } {
  const perParagrafo = new Map<string, Risultato[]>();
  for (const r of risultati) {
    const k = r.dove + ':' + r.elemento + ':' + (r.paragrafo ?? '');
    const l = perParagrafo.get(k);
    if (l) l.push(r);
    else perParagrafo.set(k, [r]);
  }
  const cambi: Cambio[] = [];
  const noteNuove = new Map<string, string>();
  let fatti = 0;
  let saltati = 0;
  for (const lista of perParagrafo.values()) {
    const r0 = lista[0];
    const md = testoDi(d, r0);
    if (md === null) {
      saltati += lista.length;
      continue;
    }
    let nuovo = md;
    // Dalla fine all'inizio: le posizioni di prima restano giuste.
    for (const r of [...lista].sort((a, b) => b.mdInizio - a.mdInizio)) {
      const pezzo = md.slice(r.mdInizio, r.mdFine);
      if (pezzo !== r.trovato && (r.grezzo || !puroTesto(pezzo, r.trovato))) {
        saltati++;
        continue;
      }
      nuovo = nuovo.slice(0, r.mdInizio) + sfuggi(con, r) + nuovo.slice(r.mdFine);
      fatti++;
    }
    // In una didascalia una quadra da sola romperebbe l'immagine.
    const figura = r0.dove === 'nota' || r0.dove === 'titolo' ? null : partiImmagine(md);
    if (figura) nuovo = conDidascalia(figura, nuovo.slice(figura.da, nuovo.length - figura.dopo.length));
    if (nuovo !== md && r0.dove === 'nota') noteNuove.set(r0.elemento, nuovo);
    else if (nuovo !== md && r0.dove !== 'nota') cambi.push({ elemento: r0.elemento, paragrafo: r0.dove === 'titolo' ? undefined : r0.paragrafo, dove: r0.dove, testo: nuovo });
  }
  if (!noteNuove.size) return { cambi, fatti, saltati };
  const note = scriviNote(d, leggiNote(d).map((n) => (noteNuove.has(n.etichetta) ? { ...n, testo: noteNuove.get(n.etichetta)! } : n)));
  return { cambi, note, fatti, saltati };
}

/** Il pezzo di markdown dice la stessa cosa del testo trovato, solo con "\" davanti a qualche segno. */
function puroTesto(md: string, visto: string): boolean {
  return md.replace(/\\(.)/g, '$1') === visto && !/[*_~`]/.test(md.replace(/\\./g, ''));
}

/** Il testo di sostituzione non deve diventare formattazione per sbaglio. */
function sfuggi(t: string, r: Risultato): string {
  if (r.grezzo) return t;
  return t.replace(/([\\`*~])/g, '\\$1').replace(/(^|[^\p{L}\p{N}])_/gu, '$1\\_');
}

function testoDi(d: Documento, r: Risultato): string | null {
  if (r.dove === 'nota') return leggiNote(d).find((n) => n.etichetta === r.elemento)?.testo ?? null;
  if (r.dove === 'attesa') return d.attesa.find((p) => p.id === r.paragrafo)?.testo ?? null;
  const el = d.corpo.find((e) => e.id === r.elemento);
  if (!el) return null;
  if (el.tipo === 'titolo') return r.dove === 'titolo' ? el.testo : null;
  const p = [...el.sinistra, ...(el.centro ? [el.centro] : []), ...el.destra].find((x) => x.id === r.paragrafo);
  return p?.testo ?? null;
}
