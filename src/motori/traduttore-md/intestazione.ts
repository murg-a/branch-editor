// Motori · Traduttore .md — intestazione
// L'intestazione del file (YAML tra due righe "---", come in Pandoc) tiene i dati del documento
// (title, author, date, abstract, lang) e le impostazioni di Branch (branch: esportazione…).
// Qui la si legge come oggetto e la si cambia toccando solo le chiavi indicate: il resto
// (commenti, virgolette, ordine) resta com'era scritto.

import { Document, isMap, parseDocument, YAMLMap } from 'yaml';
import type { Blocco } from '../../nucleo/modello';

function apri(intestazione: Blocco | null): { doc: Document; apertura: string; chiusura: string } | null {
  if (!intestazione) return null;
  const m = intestazione.testo.match(/^(---[ \t]*\r?\n)([\s\S]*?)(\r?\n(?:---|\.\.\.)[ \t]*)$/) ?? intestazione.testo.match(/^(---[ \t]*\r?\n)()((?:---|\.\.\.)[ \t]*)$/);
  if (!m) return null;
  const doc = parseDocument(m[2]);
  if (doc.errors.length) return null;
  return { doc, apertura: m[1], chiusura: m[3] };
}

/** L'intestazione come oggetto ({} se non c'è o non si legge). */
export function leggiIntestazione(intestazione: Blocco | null): Record<string, unknown> {
  const d = apri(intestazione);
  if (!d) return {};
  const v = d.doc.toJSON();
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/**
 * L'intestazione con questi cambi. Un percorso è una lista di chiavi (['branch', 'esportazione']);
 * undefined, '' e null tolgono la chiave. Le mappe nuove dentro una chiave si scrivono in una riga.
 * Restituisce null se l'intestazione resta vuota; lancia un errore se non si riesce a leggere.
 */
export function cambiaIntestazione(intestazione: Blocco | null, cambi: { percorso: string[]; valore: unknown }[]): Blocco | null {
  const d = apri(intestazione);
  if (intestazione && !d) throw new Error('l’intestazione del file non si riesce a leggere: correggila a mano (vista Struttura)');
  const doc = d?.doc ?? new Document({});
  if (doc.contents === null || !isMap(doc.contents)) doc.contents = doc.createNode({}) as YAMLMap;
  for (const { percorso, valore } of cambi) {
    const vuoto = valore === undefined || valore === null || valore === '';
    if (vuoto) {
      if (doc.hasIn(percorso)) doc.deleteIn(percorso);
      // Una mappa rimasta vuota (es. branch: {}) non serve più.
      for (let k = percorso.length - 1; k > 0; k--) {
        const su = doc.getIn(percorso.slice(0, k));
        if (isMap(su) && su.items.length === 0) doc.deleteIn(percorso.slice(0, k));
        else break;
      }
      continue;
    }
    const nodo = doc.createNode(valore);
    if (isMap(nodo) && percorso.length > 1) nodo.flow = true;
    // Le chiavi intermedie mancanti diventano mappe normali (su più righe).
    for (let k = 1; k < percorso.length; k++) {
      const su = doc.getIn(percorso.slice(0, k));
      if (!isMap(su)) doc.setIn(percorso.slice(0, k), doc.createNode({}));
    }
    doc.setIn(percorso, nodo);
  }
  const corpo = isMap(doc.contents) && (doc.contents as YAMLMap).items.length === 0 ? '' : doc.toString({ lineWidth: 0, flowCollectionPadding: true }).replace(/\n$/, '');
  if (!corpo) return null;
  return { testo: (d?.apertura ?? '---\n') + corpo + (d?.chiusura ?? '\n---'), ...(intestazione?.spazioDopo !== undefined ? { spazioDopo: intestazione.spazioDopo } : {}) };
}
