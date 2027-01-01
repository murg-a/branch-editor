// Pannello Cronologia (al posto di Fonti e Note): le versioni passate del documento.
// - clic su una versione: al posto del foglio si vede com'era, con le differenze segnate;
// - la stella dà un nome a una versione: quelle con un nome si tengono per sempre;
// - «Adesso» torna al testo.
// Le versioni stanno nel browser, non nel file.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { disponibile, elenco, nomina, type Versione } from '../../servizi/cronologia';
import { giorno, MOTIVI, ora } from './date';
import './cronologia.css';

export interface PropsCronologia {
  /** Chiave del documento, e un numero che cresce quando c'è una versione in più. */
  documento: string;
  giro: number;
  parole: number;
  aperta: string | null;
  /** Apre una versione a confronto (null = torna ad adesso). */
  apri: (v: Versione | null) => void;
  /** Dà un nome a com'è il documento adesso. */
  conservaConNome: (nome: string) => Promise<void>;
}

const numero = (n: number) => n.toLocaleString('it-IT');

export function PannelloCronologia(p: PropsCronologia) {
  const [versioni, setVersioni] = useState<Versione[] | null>(null);
  const [puo, setPuo] = useState(true);
  /** La versione a cui si sta dando un nome ('adesso' = quella di adesso). */
  const [scrivo, setScrivo] = useState<string | null>(null);
  const [rileggi, setRileggi] = useState(0);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    elenco(p.documento).then((v) => vivo && setVersioni(v));
    disponibile().then((d) => vivo && setPuo(d));
    return () => {
      vivo = false;
    };
  }, [p.documento, p.giro, rileggi]);

  const daiNome = async (quale: string, nome: string) => {
    setScrivo(null);
    const n = nome.trim();
    if (quale === 'adesso') {
      if (n) await p.conservaConNome(n);
    } else await nomina(quale, n || null);
    setRileggi((r) => r + 1);
  };

  // Frecce su e giù: si passa da una versione all'altra.
  const tasti = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || (e.target as HTMLElement).tagName === 'INPUT') return;
    const tutte = [...(lista.current?.querySelectorAll<HTMLButtonElement>('.voce-versione') ?? [])];
    const k = tutte.indexOf(document.activeElement as HTMLButtonElement);
    const q = tutte[k < 0 ? 0 : k + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!q) return;
    e.preventDefault();
    q.focus();
    q.click();
  };

  let giornoPrima = '';
  return (
    <>
      <div className="lista-versioni" ref={lista} onKeyDown={tasti}>
        <div className="riga-versione">
          <button className="voce-versione" aria-current={p.aperta === null} onClick={() => p.apri(null)}>
            <span className="quando-versione">Adesso</span>
            <span className="parole-versione">{numero(p.parole)} parole</span>
          </button>
        </div>
        {scrivo === 'adesso' ? (
          <CampoNome nome="" fatto={(n) => daiNome('adesso', n)} lascia={() => setScrivo(null)} />
        ) : (
          <button className="dai-nome" disabled={!puo} onClick={() => setScrivo('adesso')}>
            <span aria-hidden="true">☆</span> Dai un nome alla versione di adesso
          </button>
        )}
        {versioni?.map((v, k) => {
          const g = giorno(v.quando);
          const nuovo = g !== giornoPrima;
          giornoPrima = g;
          const prima = versioni[k + 1];
          const in_piu = prima ? v.parole - prima.parole : 0;
          return (
            <div key={v.id}>
              {nuovo && <h3 className="giorno-versioni">{g}</h3>}
              {scrivo === v.id ? (
                <CampoNome nome={v.nome ?? ''} fatto={(n) => daiNome(v.id, n)} lascia={() => setScrivo(null)} />
              ) : (
                <div className={'riga-versione' + (v.nome ? ' con-nome' : '')}>
                  <button className="voce-versione" data-versione={v.id} aria-current={p.aperta === v.id} onClick={() => p.apri(v)}>
                    {v.nome && <span className="nome-versione">{v.nome}</span>}
                    <span className="quando-versione">{ora(v.quando)}</span>
                    <span className="motivo-versione">{MOTIVI[v.motivo]}</span>
                    <span className="parole-versione" title={`${numero(v.parole)} parole`}>
                      {in_piu ? (in_piu > 0 ? '+' : '−') + numero(Math.abs(in_piu)) : ''}
                    </span>
                  </button>
                  <button
                    className="stella-versione consiglio consiglio-giu consiglio-sinistra"
                    aria-label={v.nome ? `Cambia o togli il nome di «${v.nome}»` : `Dai un nome alla versione delle ${ora(v.quando)}`}
                    data-consiglio={v.nome ? 'Cambia o togli il nome' : 'Dai un nome: si tiene per sempre'}
                    onClick={() => setScrivo(v.id)}
                  >
                    {v.nome ? '★' : '☆'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {!puo && <p className="indice-vuoto">Questo browser non lascia conservare le versioni (succede nelle finestre in incognito).</p>}
        {puo && versioni?.length === 0 && <p className="indice-vuoto">Ancora nessuna versione passata. Branch ne conserva una quando salvi e una ogni dieci minuti circa mentre scrivi.</p>}
      </div>
      <p className="aiuto-indice">Le versioni restano in questo browser, non nel file: tutte per una settimana, poi una al giorno. Quelle con ★ per sempre.</p>
    </>
  );
}

function CampoNome({ nome, fatto, lascia }: { nome: string; fatto: (n: string) => void; lascia: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  return (
    <form
      className="campo-nome"
      onSubmit={(e) => {
        e.preventDefault();
        fatto(ref.current!.value);
      }}
    >
      <input
        ref={ref}
        autoFocus
        defaultValue={nome}
        maxLength={80}
        aria-label="Nome della versione"
        placeholder="Per esempio: prima stesura"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          lascia();
        }}
      />
      <button type="submit">{nome ? 'Cambia' : 'Salva'}</button>
      {nome && (
        <button type="button" onClick={() => fatto('')}>
          Togli
        </button>
      )}
      <button type="button" onClick={lascia}>
        Annulla
      </button>
    </form>
  );
}
