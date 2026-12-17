import { useEffect, type RefObject } from 'react';

/** Chiude un menu o una finestrella con un clic fuori o con Esc. */
export function usaFuori(ref: RefObject<HTMLElement | null>, aperto: boolean, chiudi: () => void) {
  useEffect(() => {
    if (!aperto) return;
    const giu = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) chiudi();
    };
    const tasto = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        chiudi();
      }
    };
    document.addEventListener('mousedown', giu, true);
    document.addEventListener('keydown', tasto, true);
    return () => {
      document.removeEventListener('mousedown', giu, true);
      document.removeEventListener('keydown', tasto, true);
    };
  }, [ref, aperto, chiudi]);
}
