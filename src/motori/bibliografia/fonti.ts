// Motori · Bibliografia — le fonti nel file
// Le fonti stanno nell'intestazione del file .md, sotto "references:", nel formato che usa Pandoc
// (CSL in YAML): così l'esportazione e altri programmi le capiscono. Si cambia solo quella parte:
// il resto dell'intestazione (titolo, commenti, spazi) resta com'era.

import { Document, isMap, isSeq, parseDocument, YAMLMap, YAMLSeq } from 'yaml';
import type { Blocco } from '../../nucleo/modello';

export interface Persona {
  family?: string;
  given?: string;
  literal?: string;
}

/** Una fonte, con i nomi dei campi di CSL. */
export interface Fonte {
  id: string;
  type: string;
  author?: Persona[];
  editor?: Persona[];
  title?: string;
  'container-title'?: string;
  publisher?: string;
  'publisher-place'?: string;
  issued?: { 'date-parts'?: (number | string)[][]; literal?: string };
  volume?: string;
  issue?: string;
  page?: string;
  edition?: string;
  DOI?: string;
  URL?: string;
  ISBN?: string;
  accessed?: { 'date-parts'?: (number | string)[][] };
  note?: string;
  [altro: string]: unknown;
}

/** I tipi che si scelgono nel modulo (gli altri di CSL restano come sono). */
export const TIPI: { valore: string; nome: string }[] = [
  { valore: 'book', nome: 'Libro' },
  { valore: 'article-journal', nome: 'Articolo di rivista' },
  { valore: 'chapter', nome: 'Capitolo di un libro' },
  { valore: 'article-newspaper', nome: 'Articolo di giornale' },
  { valore: 'webpage', nome: 'Pagina web' },
  { valore: 'thesis', nome: 'Tesi' },
  { valore: 'report', nome: 'Rapporto' },
  { valore: 'document', nome: 'Altro' },
];

function documento(intestazione: Blocco | null): { doc: Document; apertura: string; chiusura: string } | null {
  if (!intestazione) return null;
  const m = intestazione.testo.match(/^(---[ \t]*\r?\n)([\s\S]*?)(\r?\n(?:---|\.\.\.)[ \t]*)$/) ?? intestazione.testo.match(/^(---[ \t]*\r?\n)()((?:---|\.\.\.)[ \t]*)$/);
  if (!m) return null;
  const doc = parseDocument(m[2], { keepSourceTokens: false });
  if (doc.errors.length) return null;
  return { doc, apertura: m[1], chiusura: m[3] };
}

/** Le fonti scritte nell'intestazione (nessuna se non c'è l'intestazione o references). */
export function leggiFonti(intestazione: Blocco | null): Fonte[] {
  const d = documento(intestazione);
  if (!d) return [];
  const v = d.doc.get('references');
  if (!isSeq(v)) return [];
  const out: Fonte[] = [];
  for (const x of (v as YAMLSeq).items) {
    if (!isMap(x)) continue;
    const f = (x as YAMLMap).toJSON() as Fonte;
    if (f && typeof f.id === 'string' && f.id) out.push({ ...f, type: typeof f.type === 'string' ? f.type : 'document' });
    else if (f && (typeof f.id === 'number')) out.push({ ...f, id: String(f.id), type: typeof f.type === 'string' ? f.type : 'document' });
  }
  return out;
}

/** L'intestazione con queste fonti (null se non resta niente da scrivere). */
export function scriviFonti(intestazione: Blocco | null, fonti: readonly Fonte[]): Blocco | null {
  const d = documento(intestazione);
  if (intestazione && !d) throw new Error('l’intestazione del file non si riesce a leggere: correggila a mano (vista Struttura)');
  const doc = d?.doc ?? new Document({});
  if (doc.contents === null) doc.contents = doc.createNode({}) as YAMLMap;
  if (fonti.length === 0) doc.delete('references');
  else doc.set('references', nodoFonti(doc, fonti));
  const corpo = isMap(doc.contents) && (doc.contents as YAMLMap).items.length === 0 ? '' : doc.toString({ lineWidth: 0, flowCollectionPadding: true }).replace(/\n$/, '');
  // Non resta niente nell'intestazione: la si toglie (il file torna markdown puro).
  if (!corpo) return null;
  const apertura = d?.apertura ?? '---\n';
  const chiusura = d?.chiusura ?? '\n---';
  return { testo: apertura + corpo + chiusura, ...(intestazione?.spazioDopo !== undefined ? { spazioDopo: intestazione.spazioDopo } : {}) };
}

/** Le fonti come nell'esempio della specifica: una voce per fonte, nomi e date in una riga. */
function nodoFonti(doc: Document, fonti: readonly Fonte[]) {
  const seq = doc.createNode(fonti.map(pulisci)) as YAMLSeq;
  for (const voce of seq.items) {
    if (!isMap(voce)) continue;
    for (const coppia of (voce as YAMLMap).items) {
      const val = coppia.value;
      if (isSeq(val) || isMap(val)) (val as YAMLSeq | YAMLMap).flow = true;
    }
  }
  return seq;
}

/** Toglie i campi vuoti; id e tipo vanno per primi. */
function pulisci(f: Fonte): Record<string, unknown> {
  const out: Record<string, unknown> = { id: f.id, type: f.type || 'document' };
  for (const [k, v] of Object.entries(f)) {
    if (k === 'id' || k === 'type') continue;
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

/** Un codice nuovo per una fonte: cognome del primo autore + anno (rossi2020, rossi2020b…). */
export function nuovoCodice(f: Partial<Fonte>, usati: Iterable<string>): string {
  const u = new Set(usati);
  const a = f.author?.[0] ?? f.editor?.[0];
  const nome = (a?.family ?? a?.literal ?? f.title ?? 'fonte').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'fonte';
  const base = nome + (annoDi(f) ?? '');
  if (!u.has(base)) return base;
  for (const l of 'bcdefghijklmnopqrstuvwxyz') if (!u.has(base + l)) return base + l;
  let k = 2;
  while (u.has(base + '-' + k)) k++;
  return base + '-' + k;
}

export function annoDi(f: Partial<Fonte>): string | null {
  const p = f.issued?.['date-parts']?.[0]?.[0];
  if (p !== undefined && p !== null && String(p) !== '') return String(p);
  const l = f.issued?.literal?.match(/\d{4}/);
  return l ? l[0] : null;
}
