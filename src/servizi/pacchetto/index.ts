// Servizi · Pacchetto (.zip)
// Il documento con le sue immagini in un file solo, per spedirlo o per portarlo via da un browser
// che non scrive nelle cartelle. Dentro c'è una cartella con il .md e, accanto, le immagini ai
// loro posti: aperta con un programma qualsiasi è già un documento completo.

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

export interface ImmagineDelPacchetto {
  percorso: string;
  dati: Uint8Array;
}

/** "Il molo.md" → "Il molo": il nome della cartella dentro il pacchetto. */
export const nomeBase = (nome: string): string =>
  nome
    .replace(/\.(md|markdown|txt|zip)$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '') || 'documento';

export function crea(nome: string, testo: string, immagini: readonly ImmagineDelPacchetto[]): Uint8Array {
  const n = nomeBase(nome);
  const dentro: Zippable = { [`${n}/${n}.md`]: [strToU8(testo), { level: 6 }] };
  // Le immagini sono già compresse: comprimerle di nuovo farebbe solo perdere tempo.
  for (const im of immagini) dentro[`${n}/${im.percorso}`] = [im.dati, { level: 0 }];
  return zipSync(dentro);
}

/** Quanto può occupare un pacchetto aperto: oltre, è quasi certamente un file fatto male. */
const MASSIMO = 800 * 1024 * 1024;
const pulito = (p: string) => p.replace(/\\/g, '/').replace(/^(\.\/)+/, '');

/**
 * Apre un pacchetto: il documento è il .md più in alto. Si prendono solo le immagini che il
 * documento usa (chieste con immaginiDi). Lancia un errore, in parole semplici, se non si può.
 */
export function apri(dati: Uint8Array, immaginiDi: (testo: string) => string[]): { nome: string; testo: string; immagini: ImmagineDelPacchetto[] } {
  const nomi: string[] = [];
  let peso = 0;
  try {
    unzipSync(dati, {
      filter: (f) => {
        const p = pulito(f.name);
        if (!p.endsWith('/') && !/(^|\/)(__MACOSX\/|\.)/.test(p)) {
          nomi.push(f.name);
          peso += f.originalSize;
        }
        return false;
      },
    });
  } catch {
    throw new Error('Questo file .zip non si può aprire: è rovinato o incompleto.');
  }
  if (peso > MASSIMO) throw new Error('Questo pacchetto è troppo grande per essere aperto qui.');
  const livelli = (n: string) => pulito(n).split('/').length;
  const documento = nomi.filter((n) => /\.(md|markdown)$/i.test(n)).sort((a, b) => livelli(a) - livelli(b) || a.localeCompare(b))[0];
  if (!documento) throw new Error('In questo .zip non c’è nessun documento (.md).');
  try {
    const testo = strFromU8(unzipSync(dati, { filter: (f) => f.name === documento })[documento]).replace(/^\ufeff/, '');
    const cartella = pulito(documento).split('/').slice(0, -1);
    const volute = new Map<string, string>();
    const perPercorso = new Map(nomi.map((n) => [pulito(n), n]));
    for (const p of immaginiDi(testo)) {
      const dove = [...cartella];
      for (const x of p.split('/')) x === '..' ? dove.pop() : dove.push(x);
      const n = perPercorso.get(dove.join('/'));
      if (n) volute.set(p, n);
    }
    const scelti = new Set(volute.values());
    const file = unzipSync(dati, { filter: (f) => scelti.has(f.name) });
    return { nome: pulito(documento).split('/').pop()!, testo, immagini: [...volute].map(([percorso, n]) => ({ percorso, dati: file[n] })) };
  } catch {
    throw new Error('Questo file .zip non si può aprire: è rovinato o incompleto.');
  }
}
