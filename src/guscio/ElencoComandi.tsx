// Guscio · Elenco dei comandi (Ctrl+K): tutti i comandi con la loro scorciatoia, da cercare
// scrivendo e da eseguire con Invio. Serve anche a imparare le scorciatoie.

import { useEffect, useMemo, useRef, useState } from 'react';

export interface VoceComando {
  id: string;
  gruppo: string;
  nome: string;
  tasti?: string;
  /** Altre parole con cui trovarlo (sinonimi). */
  parole?: string;
  /** Interruttore acceso (mostra la spunta). */
  acceso?: boolean;
  fa?: () => void;
  /** Non ancora pronto: "fase 2", ecc. */
  arriva?: string;
}

const semplice = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function ElencoComandi({ voci, chiudi, avvisa }: { voci: VoceComando[]; chiudi: () => void; avvisa: (m: string) => void }) {
  const [cerca, setCerca] = useState('');
  const [scelta, setScelta] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => campo.current?.focus(), []);

  const trovate = useMemo(() => {
    const q = semplice(cerca.trim());
    if (!q) return voci;
    const parole = q.split(/\s+/);
    const punti = (v: VoceComando) => {
      const nome = semplice(v.nome);
      const tutto = nome + ' ' + semplice(v.gruppo) + ' ' + semplice(v.parole ?? '') + ' ' + semplice(v.tasti ?? '');
      if (!parole.every((p) => tutto.includes(p))) return -1;
      return (nome.startsWith(q) ? 4 : 0) + (nome.split(/\s+/).some((w) => w.startsWith(parole[0])) ? 2 : 0) + (v.arriva ? -1 : 0);
    };
    return voci
      .map((v, i) => ({ v, p: punti(v), i }))
      .filter((x) => x.p >= 0)
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .map((x) => x.v);
  }, [cerca, voci]);

  useEffect(() => setScelta(0), [cerca]);
  useEffect(() => {
    (lista.current?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  }, [scelta, trovate]);

  const esegui = (v: VoceComando | undefined) => {
    if (!v) return;
    if (v.arriva || !v.fa) return avvisa(`«${v.nome}» arriva con la ${v.arriva ?? 'prossima fase'}.`);
    chiudi();
    // Prima si chiude l'elenco (il cursore torna dov'era), poi si esegue.
    requestAnimationFrame(() => v.fa!());
  };

  const tasto = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = trovate.length;
      if (n) setScelta((s) => (s + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      esegui(trovate[scelta]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      chiudi();
    }
  };

  let gruppo = '';
  const raggruppa = !cerca.trim();
  return (
    <div className="velo-comandi" onMouseDown={(e) => e.target === e.currentTarget && chiudi()}>
      <div className="galleggiante elenco-comandi" role="dialog" aria-label="Comandi" onKeyDown={tasto}>
        <input
          ref={campo}
          className="cerca-comandi"
          placeholder="Cerca un comando o un capitolo…"
          value={cerca}
          onChange={(e) => setCerca(e.target.value)}
          role="combobox"
          aria-expanded="true"
          aria-controls="lista-comandi"
          aria-activedescendant={trovate[scelta] ? 'comando-' + trovate[scelta].id : undefined}
          spellCheck={false}
          autoComplete="off"
        />
        <div className="lista-comandi" id="lista-comandi" role="listbox" ref={lista}>
          {trovate.length === 0 && <p className="nessun-comando">Nessun comando con queste parole.</p>}
          {trovate.map((v, i) => {
            const testa = raggruppa && v.gruppo !== gruppo ? (gruppo = v.gruppo) : null;
            return (
              <div key={v.id} role="presentation">
                {testa && <div className="gruppo-comandi">{testa}</div>}
                <div
                  id={'comando-' + v.id}
                  role="option"
                  aria-selected={i === scelta}
                  aria-disabled={!!v.arriva || undefined}
                  className={'voce-comando' + (v.arriva ? ' spenta' : '')}
                  onMouseMove={() => i !== scelta && setScelta(i)}
                  onClick={() => esegui(v)}
                >
                  <span className="spunta-comando" aria-hidden="true">
                    {v.acceso ? '✓' : ''}
                  </span>
                  <span className="nome-comando">{v.nome}</span>
                  {!raggruppa && <span className="gruppo-voce">{v.gruppo}</span>}
                  {v.arriva ? <span className="tasti-comando">{v.arriva}</span> : v.tasti && <kbd className="tasti-comando">{v.tasti}</kbd>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="piede-comandi">
          <span>↑ ↓ per scegliere</span>
          <span>Invio per eseguire</span>
          <span>Esc per chiudere</span>
        </div>
      </div>
    </div>
  );
}
