// Guscio · pannello sinistro: due schede, Indice (i titoli del documento) e Libreria (i documenti
// di una cartella). Ancorato al bordo, come quello destro; si apre sopra la scrivania.

import type { ReactNode } from 'react';

export type SchedaSinistra = 'indice' | 'libreria';

export function PannelloSinistro({ scheda, cambia, chiudi, children }: { scheda: SchedaSinistra; cambia: (s: SchedaSinistra) => void; chiudi: () => void; children: ReactNode }) {
  return (
    <aside className={`pannello pannello-sinistro pannello-${scheda}`} aria-label={scheda === 'indice' ? 'Indice' : 'Libreria'}>
      <div className="schede-pannello" role="tablist">
        <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected={scheda === 'indice'} data-consiglio="Indice · Ctrl+\" onClick={() => cambia('indice')}>
          Indice
        </button>
        <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected={scheda === 'libreria'} data-consiglio="Libreria · Ctrl+Maiusc+\" onClick={() => cambia('libreria')}>
          Libreria
        </button>
        <button className="chiudi-pannello consiglio consiglio-giu" aria-label="Chiudi il pannello" data-consiglio="Chiudi" onClick={chiudi}>
          <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M1 1l8 8M9 1l-8 8" />
          </svg>
        </button>
      </div>
      {children}
    </aside>
  );
}
