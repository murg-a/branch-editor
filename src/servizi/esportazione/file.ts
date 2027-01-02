// Servizi · Esportazione — crea il file Word o ODT
// Mette insieme il documento composto, i caratteri dell'app e le immagini del testo. È l'unica
// parte dell'esportazione che legge qualcosa da fuori: le immagini di rete le scarica, quelle accanto
// al documento le chiede a chi le tiene (accanto).

import type { Documento } from '../../nucleo/modello';
import { CARATTERI_DOCUMENTO } from '../../motori/temi/caratteri';
import { stileDa } from '../../motori/temi/esportazione';
import { componi } from './composto';
import type { Corredo, Immagine } from './disposizione';
import type { Formato, Impostazioni } from './impostazioni';
import type { Blocco, Pezzo } from './markdown';
import { inOdt } from './odt';
import { inWord } from './word';
import { preparaFoto } from './foto';

export const FORMATI: Record<Formato, { nome: string; estensione: string; mime: string; descrizione: string }> = {
  pdf: { nome: 'PDF', estensione: 'pdf', mime: 'application/pdf', descrizione: 'Documento PDF' },
  docx: { nome: 'Word', estensione: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', descrizione: 'Documento Word' },
  odt: { nome: 'ODT', estensione: 'odt', mime: 'application/vnd.oasis.opendocument.text', descrizione: 'Documento OpenDocument' },
};

/** I dati di un'immagine che sta accanto al documento ("immagini/foto.jpg"); null se non c'è. */
export type LeggiAccanto = (src: string) => Promise<Blob | null>;

export async function creaFile(formato: 'docx' | 'odt', d: Documento, imp: Impostazioni, nomeFile: string | undefined, pagine: ReadonlyMap<string, number>, accanto: LeggiAccanto = async () => null): Promise<{ dati: Uint8Array; immaginiMancanti: string[] }> {
  const c = componi(d, imp, nomeFile);
  const indirizzi = [...new Set(immagini([...c.corpo, ...c.note.flat(), ...c.riassunto]))];
  const [caratteri, lette] = await Promise.all([
    Promise.all(CARATTERI_DOCUMENTO.map(async ({ url, ...x }) => ({ ...x, woff: new Uint8Array(await (await fetch(url)).arrayBuffer()) }))),
    Promise.all(indirizzi.map(async (src) => [src, await leggiImmagine(src, accanto)] as const)),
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
async function leggiImmagine(src: string, accanto: LeggiAccanto): Promise<Immagine | null> {
  try {
    if (!/^(https?:|data:image\/|blob:)/i.test(src)) {
      const b = await accanto(src);
      return b && (await preparaFoto(b));
    }
    const r = await fetch(src, { signal: AbortSignal.timeout(15000) });
    return r.ok ? await preparaFoto(await r.blob()) : null;
  } catch {
    return null;
  }
}
