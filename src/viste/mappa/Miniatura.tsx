// Vista Mappa · l'immagine di un paragrafo, in piccolo. Se non si trova (o sta arrivando) non
// disegna niente e lo dice: la scheda allora mostra le parole.

import { useCallback, useSyncExternalStore } from 'react';
import { partiImmagine } from '../../motori/traduttore-md';
import type { Paragrafo } from '../../nucleo/modello';
import { ascolta, stato } from '../../servizi/immagini';

/** L'indirizzo dell'immagine di un paragrafo, pronto da mostrare; null se non è un'immagine o non c'è. */
export function usaImmagine(p: Paragrafo | null): string | null {
  const src = p?.tipo === 'immagine' ? (partiImmagine(p.testo)?.src ?? null) : null;
  const s = useSyncExternalStore(ascolta, useCallback(() => (src === null ? null : stato(src)), [src]));
  return s?.come === 'pronta' ? s.url : null;
}

export const Miniatura = ({ url }: { url: string }) => <img className="miniatura" src={url} alt="" draggable={false} loading="lazy" decoding="async" />;
