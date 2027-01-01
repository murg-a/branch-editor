// Guscio · pannello destro: due schede, Fonti e Note; la Cronologia, quando si apre, prende il
// loro posto. Ancorato (come l'Indice a sinistra);
// su schermi larghi il foglio si sposta e gli lascia il posto.

import type { ReactNode } from 'react';

export type SchedaDestra = 'fonti' | 'note' | 'cronologia';

export function PannelloDestro({ scheda, cambia, chiudi, children }: { scheda: SchedaDestra; cambia: (s: SchedaDestra) => void; chiudi: () => void; children: ReactNode }) {
  return (
    <aside className="pannello pannello-destro" aria-label={{ note: 'Note', fonti: 'Fonti', cronologia: 'Cronologia' }[scheda]}>
      <div className="schede-pannello" role="tablist">
        {scheda === 'cronologia' ? (
          <span className="scheda-pannello" role="tab" aria-selected="true">
            Cronologia
          </span>
        ) : (
          <>
            <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected={scheda === 'fonti'} data-consiglio="Fonti e bibliografia · Ctrl+Alt+B" onClick={() => cambia('fonti')}>
              Fonti
            </button>
            <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected={scheda === 'note'} data-consiglio="Note · Ctrl+Alt+N" onClick={() => cambia('note')}>
              Note
            </button>
          </>
        )}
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
