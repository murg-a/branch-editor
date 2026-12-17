// Guscio · la testata: "Branch · titolo ▾" apre il menu del documento; accanto, lo stato del
// salvataggio in una parola.

import { useCallback, useRef, useState } from 'react';
import { usaFuori } from './usaFuori';

export interface VoceMenu {
  etichetta: string;
  scorciatoia?: string;
  azione?: () => void;
  /** Voce visibile ma non ancora attiva: dice quando arriva. */
  arriva?: string;
}

export function Testata({ titolo, stato, voci }: { titolo: string; stato: string; voci: (VoceMenu | '-')[] }) {
  const [aperto, setAperto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const chiudi = useCallback(() => setAperto(false), []);
  usaFuori(ref, aperto, chiudi);
  return (
    <header className="testata">
      <div className="ancora-menu" ref={ref}>
        <button className="pulsante titolo-documento" aria-haspopup="menu" aria-expanded={aperto} onClick={() => setAperto(!aperto)}>
          <span className="marchio">Branch</span>
          <span className="tenue">·</span>
          <span className="nome-documento">{titolo}</span>
          <span className="tenue freccina" aria-hidden="true">
            ▾
          </span>
        </button>
        {aperto && (
          <div className="menu galleggiante menu-documento" role="menu">
            {voci.map((v, i) =>
              v === '-' ? (
                <div key={i} className="separatore" />
              ) : (
                <button
                  key={i}
                  role="menuitem"
                  className="voce"
                  disabled={!v.azione}
                  title={v.arriva}
                  onClick={() => {
                    setAperto(false);
                    v.azione?.();
                  }}
                >
                  <span>{v.etichetta}</span>
                  <span className="scorciatoia">{v.arriva ?? v.scorciatoia}</span>
                </button>
              ),
            )}
          </div>
        )}
      </div>
      <span className="stato-salvataggio">{stato}</span>
    </header>
  );
}
