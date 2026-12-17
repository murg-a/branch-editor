// Nucleo · Calcoli
// Numeri che si ricavano dal documento e non si salvano mai: si ricalcolano ogni volta.
// Per ora: i conteggi del solo tronco e il titolo del documento.

import type { Documento } from '../modello';

export interface Conteggi {
  parole: number;
  caratteri: number;
  caratteriSenzaSpazi: number;
}

/** Toglie i segni del markdown e lascia il testo che si legge. */
export function testoLeggibile(md: string): string {
  return md
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/\[\^[^\]\s]+\]/g, '') // richiami di nota
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1') // link e immagini: resta il testo
    .replace(/^\s{0,3}(?:[-*+]|\d+[.)])[ \t]+/gm, '') // segni degli elenchi
    .replace(/^\s{0,3}>[ \t]?/gm, '') // citazioni
    .replace(/^\|?[\s:|-]+\|[\s:|-]*$/gm, '') // riga di separazione delle tabelle
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\\(.)/g, '$1');
}

/** Conteggi del solo tronco: titoli e paragrafi al centro. Rami e attesa non contano. */
export function conteggiTronco(d: Documento): Conteggi {
  let parole = 0;
  let caratteri = 0;
  let senza = 0;
  let primo = true;
  for (const e of d.corpo) {
    const md = e.tipo === 'titolo' ? e.testo : e.centro?.testo;
    if (!md) continue;
    const t = testoLeggibile(md).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    parole += t.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
    // Tra un paragrafo e l'altro conta un a capo, come fanno gli altri programmi di scrittura.
    caratteri += t.length + (primo ? 0 : 1);
    senza += t.replace(/\s/g, '').length;
    primo = false;
  }
  return { parole, caratteri, caratteriSenzaSpazi: senza };
}

/** Il titolo scritto nell'intestazione del file (title: ...), se c'è. */
export function titoloDocumento(d: Documento): string | null {
  const t = d.intestazione?.testo;
  if (!t) return null;
  const m = t.match(/^title:[ \t]*(.+?)[ \t]*$/m);
  if (!m) return null;
  let v = m[1];
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v.trim() || null;
}
