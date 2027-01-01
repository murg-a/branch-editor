// Servizi · Esportazione — i caratteri dentro i file Word e ODT
// Word e LibreOffice leggono solo caratteri TrueType: il file .woff dell'app è lo stesso
// carattere compresso, e qui si riapre. Così chi riceve il documento vede EB Garamond e
// Schibsted Grotesk anche se non li ha (le due licenze, OFL, lo permettono).

import { unzlibSync } from 'fflate';

export interface CarattereDocumento {
  famiglia: string;
  grassetto: boolean;
  corsivo: boolean;
  /** Il file .woff. */
  woff: Uint8Array;
}

/** Da WOFF (versione 1) a TrueType. */
export function daWoff(w: Uint8Array): Uint8Array {
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength);
  if (v.getUint32(0) !== 0x774f4646) throw new Error('Non è un file WOFF.');
  const n = v.getUint16(12);
  const tavole = Array.from({ length: n }, (_, k) => {
    const o = 44 + k * 20;
    return { nome: v.getUint32(o), da: v.getUint32(o + 4), compressa: v.getUint32(o + 8), lunga: v.getUint32(o + 12), somma: v.getUint32(o + 16) };
  });
  const pari = (x: number) => (x + 3) & ~3;
  const out = new Uint8Array(12 + n * 16 + tavole.reduce((s, t) => s + pari(t.lunga), 0));
  const o = new DataView(out.buffer);
  const potenza = Math.floor(Math.log2(n));
  o.setUint32(0, v.getUint32(4));
  o.setUint16(4, n);
  o.setUint16(6, 2 ** potenza * 16);
  o.setUint16(8, potenza);
  o.setUint16(10, n * 16 - 2 ** potenza * 16);
  // I dati stanno nell'ordine del file di partenza, l'elenco in ordine di nome.
  let qui = 12 + n * 16;
  const posto = new Map<number, number>();
  for (const t of [...tavole].sort((a, b) => a.da - b.da)) {
    const dati = w.subarray(t.da, t.da + t.compressa);
    out.set(t.compressa < t.lunga ? unzlibSync(dati) : dati, qui);
    posto.set(t.nome, qui);
    qui += pari(t.lunga);
  }
  tavole.forEach((t, k) => {
    const e = 12 + k * 16;
    o.setUint32(e, t.nome);
    o.setUint32(e + 4, t.somma);
    o.setUint32(e + 8, posto.get(t.nome)!);
    o.setUint32(e + 12, t.lunga);
  });
  return out;
}
