// Guscio · Cerca e sostituisci (Ctrl+F, Ctrl+H)
// Un riquadro in alto a destra: parola da cercare, ambito (testo principale / con le alternative /
// tutto), elenco dei risultati, sostituzione. Il riquadro non cambia il documento da solo:
// le sostituzioni passano dal nucleo (Ctrl+Z le annulla, "Tutti" in un passo solo).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Nucleo } from '../nucleo/comandi';
import type { Id } from '../nucleo/modello';
import { indiceCapitoli } from '../nucleo/calcoli';
import { cerca, preparaSostituzioni, type Ambito, type Opzioni, type Risultato } from '../servizi/ricerca';

export interface StatoRicerca {
  testo: string;
  opzioni: Opzioni;
  sostituisci: boolean;
}

const AMBITI: { valore: Ambito; nome: string; spiega: string }[] = [
  { valore: 'tronco', nome: 'Testo', spiega: 'Solo il testo principale: i paragrafi al centro e i titoli' },
  { valore: 'riga', nome: 'Con alternative', spiega: 'Anche le alternative accanto ai paragrafi' },
  { valore: 'tutto', nome: 'Tutto', spiega: 'Anche i paragrafi In attesa e le note' },
];

const MASSIMO_ELENCO = 300;

export interface PropsRicerca {
  nucleo: Nucleo;
  stato: StatoRicerca;
  cambia: (s: Partial<StatoRicerca>) => void;
  /** Testo o opzioni nuove: la vista evidenzia tutti i punti trovati. */
  evidenzia: (testo: string, opzioni: Opzioni) => void;
  /** Il risultato di adesso è cambiato: la vista lo porta in vista. */
  mostra: (r: Risultato) => void;
  /** I risultati sono cambiati (la mappa attenua il resto). */
  risultati: (r: Risultato[], attuale: Risultato | null) => void;
  chiudi: () => void;
  avvisa: (m: string) => void;
  /** Cambia quando si chiede di nuovo Ctrl+F: il campo torna in primo piano. */
  richiamo: number;
}

export function Ricerca({ nucleo, stato, cambia, evidenzia, mostra, risultati: avvisaRisultati, chiudi, avvisa, richiamo }: PropsRicerca) {
  const campo = useRef<HTMLInputElement>(null);
  const campoCon = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLOListElement>(null);
  const [con, setCon] = useState('');
  const [giro, setGiro] = useState(0); // cresce quando il documento cambia
  const [attuale, setAttuale] = useState(0);
  const [elenco, setElenco] = useState(true);

  // Il documento cambia (si scrive, si annulla): i risultati si rifanno a battitura ferma.
  useEffect(() => {
    let t = 0;
    const smetti = nucleo.ascolta(() => {
      clearTimeout(t);
      t = window.setTimeout(() => setGiro((g) => g + 1), 200);
    });
    return () => {
      clearTimeout(t);
      smetti();
    };
  }, [nucleo]);

  useEffect(() => {
    campo.current?.focus();
    campo.current?.select();
  }, [richiamo]);
  useEffect(() => {
    // Senza niente da cercare si comincia dal campo di sopra.
    if (stato.sostituisci && stato.testo) campoCon.current?.focus();
  }, [stato.sostituisci]);

  const doc = nucleo.leggi();
  const trovati = useMemo(() => cerca(doc, stato.testo, stato.opzioni), [doc, stato.testo, stato.opzioni, giro]); // eslint-disable-line react-hooks/exhaustive-deps
  const capitoli = useMemo(() => {
    const m = new Map<Id, string>();
    for (const c of indiceCapitoli(doc.corpo)) m.set(c.id, (c.numero ? c.numero + ' ' : '') + (c.testo || 'Titolo vuoto'));
    return m;
  }, [doc.corpo]);

  const k = trovati.length ? Math.min(attuale, trovati.length - 1) : -1;
  const ora = k >= 0 ? trovati[k] : null;

  // Testo o opzioni nuove: si riparte dal primo risultato e lo si mostra.
  useEffect(() => {
    setAttuale(0);
    evidenzia(stato.testo, stato.opzioni);
    const primo = cerca(nucleo.leggi(), stato.testo, stato.opzioni)[0];
    if (primo) mostra(primo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stato.testo, stato.opzioni]);

  useEffect(() => avvisaRisultati(trovati, ora), [trovati, ora]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    (lista.current?.querySelector('[aria-current="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  }, [k, elenco]);

  const vai = (n: number) => {
    if (!trovati.length) return;
    const i = (n + trovati.length) % trovati.length;
    setAttuale(i);
    mostra(trovati[i]);
  };

  const sostituisciUno = () => {
    if (!ora) return;
    const { cambi, note, saltati } = preparaSostituzioni(nucleo.leggi(), [ora], con);
    if (saltati) return avvisa('Questo punto è a cavallo di una formattazione (per esempio metà parola in grassetto): correggilo a mano.');
    const e = nucleo.esegui({ nome: 'SostituisciTesti', cambi, note }, 'ricerca');
    if (!e.ok) return avvisa(e.motivo);
    // Il risultato sostituito sparisce: quello che era il seguente prende il suo posto.
    const nuovi = cerca(nucleo.leggi(), stato.testo, stato.opzioni);
    setGiro((g) => g + 1);
    if (nuovi.length) {
      const i = Math.min(k, nuovi.length - 1);
      setAttuale(i);
      mostra(nuovi[i]);
    }
  };

  const sostituisciTutti = () => {
    if (!trovati.length) return;
    const { cambi, note, fatti, saltati } = preparaSostituzioni(nucleo.leggi(), trovati, con);
    if (!fatti) return avvisa('Nessuna sostituzione: i punti trovati sono a cavallo di una formattazione.');
    const e = nucleo.esegui({ nome: 'SostituisciTesti', cambi, note }, 'ricerca');
    if (!e.ok) return avvisa(e.motivo);
    setGiro((g) => g + 1);
    const dove = { tronco: 'nel testo principale', riga: 'nel testo e nelle alternative', tutto: 'in tutto il documento' }[stato.opzioni.ambito];
    avvisa(`Sostituito ${fatti === 1 ? 'una volta' : fatti + ' volte'} ${dove}.` + (saltati ? ` ${saltati} lasciat${saltati === 1 ? 'o' : 'i'} com’erano (a cavallo di una formattazione).` : '') + ' Ctrl+Z per tornare indietro.');
  };

  const tasto = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.currentTarget === campo.current) {
      e.preventDefault();
      return vai(k + (e.shiftKey ? -1 : 1));
    }
    if (e.key === 'Enter' && e.currentTarget === campoCon.current) {
      e.preventDefault();
      return e.ctrlKey || e.metaKey ? sostituisciTutti() : sostituisciUno();
    }
    if (e.key === 'ArrowDown' && e.altKey) return e.preventDefault(), vai(k + 1);
    if (e.key === 'ArrowUp' && e.altKey) return e.preventDefault(), vai(k - 1);
  };

  const opz = (o: Partial<Opzioni>) => cambia({ opzioni: { ...stato.opzioni, ...o } });
  const contatore = !stato.testo ? '' : trovati.length ? `${k + 1} di ${trovati.length}` : 'nessuno';

  // Quanti risultati restano fuori dall'ambito scelto: aiuta a capire perché non si trova.
  const fuori = useMemo(() => {
    if (!stato.testo || stato.opzioni.ambito === 'tutto') return 0;
    return cerca(doc, stato.testo, { ...stato.opzioni, ambito: 'tutto' }).length - trovati.length;
  }, [doc, stato.testo, stato.opzioni, trovati.length]);

  return (
    <div
      className="ricerca galleggiante"
      role="search"
      aria-label="Cerca nel documento"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        chiudi();
      }}
    >
      <div className="ricerca-riga">
        <input
          ref={campo}
          className="ricerca-campo"
          type="search"
          placeholder="Cerca…"
          value={stato.testo}
          spellCheck={false}
          onChange={(e) => cambia({ testo: e.target.value })}
          onKeyDown={tasto}
          aria-label="Testo da cercare"
        />
        <span className={'ricerca-contatore' + (stato.testo && !trovati.length ? ' nessuno' : '')} aria-live="polite">
          {contatore}
        </span>
        <button className="pulsante" onClick={() => vai(k - 1)} disabled={trovati.length < 2} title="Precedente (Maiusc+Invio)" aria-label="Risultato precedente">
          ↑
        </button>
        <button className="pulsante" onClick={() => vai(k + 1)} disabled={trovati.length < 2} title="Seguente (Invio)" aria-label="Risultato seguente">
          ↓
        </button>
        <button className="pulsante" onClick={chiudi} title="Chiudi (Esc)" aria-label="Chiudi la ricerca">
          ×
        </button>
      </div>

      <div className="ricerca-riga opzioni">
        <div className="segmenti" role="radiogroup" aria-label="Dove cercare">
          {AMBITI.map((a) => (
            <button key={a.valore} className="segmento ambito" role="radio" aria-checked={stato.opzioni.ambito === a.valore} aria-pressed={stato.opzioni.ambito === a.valore} title={a.spiega} onClick={() => opz({ ambito: a.valore })}>
              {a.nome}
            </button>
          ))}
        </div>
        <button className="pulsante opzione" aria-pressed={stato.opzioni.maiuscole} title="Distingui maiuscole e minuscole" onClick={() => opz({ maiuscole: !stato.opzioni.maiuscole })}>
          Aa
        </button>
        <button className="pulsante opzione parola" aria-pressed={stato.opzioni.paroleIntere} title="Solo parole intere" onClick={() => opz({ paroleIntere: !stato.opzioni.paroleIntere })}>
          ab
        </button>
        <button className="pulsante opzione" aria-expanded={stato.sostituisci} title="Sostituisci (Ctrl+H)" onClick={() => cambia({ sostituisci: !stato.sostituisci })}>
          Sostituisci
        </button>
      </div>

      {stato.sostituisci && (
        <div className="ricerca-riga">
          <input ref={campoCon} className="ricerca-campo" type="text" placeholder="Sostituisci con…" value={con} spellCheck={false} onChange={(e) => setCon(e.target.value)} onKeyDown={tasto} aria-label="Testo che prende il posto" />
          <button className="pulsante bordato" onClick={sostituisciUno} disabled={!ora} title="Sostituisci questo e vai al seguente (Invio)">
            Questo
          </button>
          <button className="pulsante bordato" onClick={sostituisciTutti} disabled={!trovati.length} title="Sostituisci tutti quelli trovati qui sotto (Ctrl+Invio); Ctrl+Z annulla">
            Tutti
          </button>
        </div>
      )}

      {stato.testo && fuori > 0 && (
        <p className="ricerca-nota tenue">
          Altri {fuori} {stato.opzioni.ambito === 'tronco' ? 'nelle alternative, In attesa o nelle note' : 'In attesa o nelle note'}:{' '}
          <button className="collegamento-nota" onClick={() => opz({ ambito: 'tutto' })}>
            cerca in tutto
          </button>
        </p>
      )}

      {trovati.length > 0 && (
        <>
          <button className="ricerca-intestazione etichetta" aria-expanded={elenco} onClick={() => setElenco(!elenco)}>
            <span className="freccina">{elenco ? '▾' : '▸'}</span> Risultati
          </button>
          {elenco && (
            <ol className="ricerca-elenco" ref={lista}>
              {trovati.slice(0, MASSIMO_ELENCO).map((r, i) => (
                <li key={i}>
                  <button aria-current={i === k} onClick={() => vai(i)}>
                    <span className="dove">{descrivi(r, capitoli)}</span>
                    <span className="estratto">
                      {r.prima}
                      <mark>{r.trovato}</mark>
                      {r.dopo}
                    </span>
                  </button>
                </li>
              ))}
              {trovati.length > MASSIMO_ELENCO && <li className="tenue altri">e altri {trovati.length - MASSIMO_ELENCO}: usa ↓ per arrivarci</li>}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

function descrivi(r: Risultato, capitoli: Map<Id, string>): string {
  if (r.dove === 'attesa') return 'In attesa · nella Mappa';
  if (r.dove === 'nota') return 'Nota';
  if (r.dove === 'titolo') return 'Titolo';
  const cap = r.capitolo ? capitoli.get(r.capitolo) ?? '' : 'Inizio';
  return r.dove === 'alternativa' ? cap + ' · alternativa' : cap;
}
