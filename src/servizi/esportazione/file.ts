// Servizi · Esportazione — crea il file Word o ODT
// Mette insieme il documento composto, i caratteri dell'app e le immagini del testo. È l'unica
// parte dell'esportazione che legge qualcosa da fuori (le immagini con un indirizzo di rete).

import type { Documento } from '../../nucleo/modello';
import { CARATTERI_DOCUMENTO } from '../../motori/temi/caratteri';
import { stileDa } from '../../motori/temi/esportazione';
import { componi } from './composto';
import type { Corredo, Immagine } from './disposizione';
import type { Formato, Impostazioni } from './impostazioni';
import type { Blocco, Pezzo } from './markdown';
import { inOdt } from './odt';
import { inWord } from './word';

export const FORMATI: Record<Formato, { nome: string; estensione: string; mime: string; descrizione: string }> = {
  pdf: { nome: 'PDF', estensione: 'pdf', mime: 'application/pdf', descrizione: 'Documento PDF' },
  docx: { nome: 'Word', estensione: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', descrizione: 'Documento Word' },
  odt: { nome: 'ODT', estensione: 'odt', mime: 'application/vnd.oasis.opendocument.text', descrizione: 'Documento OpenDocument' },
};

export async function creaFile(formato: 'docx' | 'odt', d: Documento, imp: Impostazioni, nomeFile: string | undefined, pagine: ReadonlyMap<string, number>): Promise<{ dati: Uint8Array; immaginiMancanti: string[] }> {
  const c = componi(d, imp, nomeFile);
  const indirizzi = [...new Set(immagini([...c.corpo, ...c.note.flat(), ...c.riassunto]))];
  const [caratteri, lette] = await Promise.all([
    Promise.all(CARATTERI_DOCUMENTO.map(async ({ url, ...x }) => ({ ...x, woff: new Uint8Array(await (await fetch(url)).arrayBuffer()) }))),
    Promise.all(indirizzi.map(async (src) => [src, await leggiImmagine(src)] as const)),
  ]);
  const corredo: Corredo = { caratteri, pagine, immagini: new Map(lette.filter((x): x is [string, Immagine] => x[1] !== null)) };
  const scrivi = formato === 'docx' ? inWord : inOdt;
  return { dati: scrivi(c, imp, stileDa(imp.stile), corredo), immaginiMancanti: lette.filter((x) => !x[1]).map((x) => x[0]) };
}

/** Gli indirizzi delle immagini, in ordine. */
function immagini(blocchi: readonly Blocco[]): string[] {
  const dentro = (pezzi: readonly Pezzo[]): string[] => pezzi.flatMap((p) => (p.t === 'immagine' ? [p.src] : 'figli' in p ? dentro(p.figli) : []));
  return blocchi.flatMap((b): string[] => {
    if (b.b === 'figura') return [b.src];
    if ('pezzi' in b) return dentro(b.pezzi);
    if (b.b === 'citazione') return immagini(b.blocchi);
    if (b.b === 'elenco') return b.voci.flatMap(immagini);
    if (b.b === 'tabella') return [b.testa ?? [], ...b.righe].flatMap((r) => r.flatMap(dentro));
    return [];
  });
}

/** null se l'immagine non si può leggere: nel documento resta il suo nome. */
async function leggiImmagine(src: string): Promise<Immagine | null> {
  // Le immagini accanto al file (immagini/foto.jpg) arrivano con la Libreria (pezzo 7).
  if (!/^(https?:|data:image\/|blob:)/i.test(src)) return null;
  try {
    const r = await fetch(src, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const blob = await r.blob();
    const figura = await disegnabile(blob);
    const { larghezza, altezza } = figura;
    if (!larghezza || !altezza) return null;
    const tipo = blob.type.match(/^image\/(png|jpeg|gif)$/)?.[1] as Immagine['tipo'] | undefined;
    if (tipo) return { dati: new Uint8Array(await blob.arrayBuffer()), tipo, larghezza, altezza };
    // Gli altri formati (webp, svg…) diventano PNG, che Word e LibreOffice leggono di sicuro.
    const tela = document.createElement('canvas');
    tela.width = larghezza;
    tela.height = altezza;
    tela.getContext('2d')!.drawImage(figura.immagine, 0, 0, larghezza, altezza);
    const png = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/png'));
    return png && { dati: new Uint8Array(await png.arrayBuffer()), tipo: 'png', larghezza, altezza };
  } catch {
    return null;
  }
}

async function disegnabile(blob: Blob): Promise<{ immagine: HTMLImageElement; larghezza: number; altezza: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const immagine = new Image();
    immagine.src = url;
    await immagine.decode();
    return { immagine, larghezza: immagine.naturalWidth, altezza: immagine.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}
