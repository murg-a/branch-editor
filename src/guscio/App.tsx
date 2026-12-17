// Guscio (versione di prova): barra in basso, passaggio tra Testo e Mappa, apri/salva.
// Nessuna veste grafica: questa è solo una prova tecnica.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Nucleo } from '../nucleo/comandi';
import { contaParoleTronco } from '../nucleo/modello';
import { leggiMarkdown, scriviMarkdown } from '../motori/traduttore-md';
import * as archivio from '../servizi/archivio';
import { VistaTesto } from '../viste/testo/VistaTesto';
import { VistaMappa } from '../viste/mappa/VistaMappa';
import { documentoDiProva } from './documento-prova';
import esempio from '../../test/esempi/01-esempio-specifica.md?raw';

type Vista = 'testo' | 'mappa';

export function App() {
  const nucleo = useMemo(() => new Nucleo(leggiMarkdown(esempio).documento), []);
  const [vista, setVista] = useState<Vista>('testo');
  const [avvisi, setAvvisi] = useState<{ id: number; testo: string }[]>([]);
  const [posto, setPosto] = useState<archivio.Posto | null>(null);
  const [stato, setStato] = useState('non salvato');
  const [parole, setParole] = useState(() => contaParoleTronco(nucleo.leggi()));
  const [latenza, setLatenza] = useState<number | null>(null);
  const [versione, setVersione] = useState(0); // cambia quando si apre un altro documento
  const latenze = useRef<number[]>([]);
  (window as any).__branchNucleo = nucleo;

  const avvisa = useCallback((testo: string) => {
    const id = Math.random();
    setAvvisi((a) => [...a.slice(-3), { id, testo }]);
    setTimeout(() => setAvvisi((a) => a.filter((x) => x.id !== id)), 6000);
  }, []);

  useEffect(
    () =>
      nucleo.ascolta((a) => {
        if (a.dopo.corpo !== a.prima.corpo) {
          setParole(contaParoleTronco(a.dopo));
          setStato((s) => (s === 'non salvato' ? s : 'modificato'));
        }
      }),
    [nucleo],
  );

  const misura = useCallback((ms: number) => {
    const l = latenze.current;
    l.push(ms);
    if (l.length > 30) l.shift();
    (window as any).__branchLatenze = [...((window as any).__branchLatenze ?? []), ms];
    setLatenza(l.reduce((a, b) => a + b, 0) / l.length);
  }, []);

  const carica = (testo: string, nome: string | null, p: archivio.Posto | null) => {
    const { documento, riparazioni } = leggiMarkdown(testo);
    nucleo.esegui({ nome: 'SostituisciDocumento', documento }, 'apri');
    setPosto(p);
    setStato(nome ? 'aperto' : 'non salvato');
    setVersione((v) => v + 1);
    for (const r of riparazioni) avvisa(`Riparato (riga ${r.riga}): ${r.messaggio}`);
  };

  const apri = async () => {
    const r = await archivio.apri();
    if (r) carica(r.testo, r.posto.nome, r.posto);
  };
  const salva = async (conNome: boolean) => {
    const testo = scriviMarkdown(nucleo.leggi());
    const r = conNome ? await archivio.salvaConNome(testo, posto?.nome ?? 'senza-titolo.md') : await archivio.salva(posto, testo);
    if (!r) return;
    setPosto(r.posto);
    setStato(r.modo === 'diretto' ? `salvato in ${r.posto.nome}` : `scaricato ${r.posto.nome}`);
    if (r.modo === 'scaricato') avvisa(archivio.spiegaModo());
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        salva(e.shiftKey);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        apri();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <div className="app">
      <main className={`vista-${vista}`}>
        {vista === 'testo' ? <VistaTesto key={versione} nucleo={nucleo} avvisa={avvisa} misura={misura} /> : <VistaMappa key={versione} nucleo={nucleo} avvisa={avvisa} />}
      </main>
      <div className="avvisi">
        {avvisi.map((a) => (
          <div key={a.id} className="avviso">
            {a.testo}
          </div>
        ))}
      </div>
      <footer className="barra">
        <span className="gruppo">
          <button className={vista === 'testo' ? 'attivo' : ''} onClick={() => setVista('testo')}>
            Testo
          </button>
          <button className={vista === 'mappa' ? 'attivo' : ''} onClick={() => setVista('mappa')}>
            Mappa
          </button>
        </span>
        <span className="gruppo">
          <button onClick={apri} title="Ctrl+O">Apri</button>
          <button onClick={() => salva(false)} title="Ctrl+S">Salva</button>
          <button onClick={() => salva(true)} title="Ctrl+Maiusc+S">Salva come…</button>
        </span>
        <span className="gruppo">
          <button onClick={() => nucleo.annulla('barra')} title="Ctrl+Z">↶</button>
          <button onClick={() => nucleo.ripeti('barra')} title="Ctrl+Maiusc+Z">↷</button>
        </span>
        <span className="gruppo">
          <button onClick={() => carica(esempio, null, null)}>Esempio</button>
          <button
            onClick={() => {
              nucleo.esegui({ nome: 'SostituisciDocumento', documento: documentoDiProva() }, 'apri');
              setPosto(null);
              setVersione((v) => v + 1);
            }}
          >
            Documento di 200 pagine
          </button>
        </span>
        <span className="info">{parole.toLocaleString('it-IT')} parole</span>
        <span className="info">{stato}</span>
        <span className="info" title="Tempo medio tra il tasto premuto e il testo a schermo (ultime 30 battute)">
          battitura: {latenza == null ? '—' : `${latenza.toFixed(1)} ms`}
        </span>
        {vista === 'mappa' && <Fps />}
        <span className={'info ' + (archivio.salvataggioDirettoDisponibile() ? 'ok' : 'no')} title={archivio.spiegaModo()}>
          {archivio.salvataggioDirettoDisponibile() ? 'salvataggio diretto: sì' : 'salvataggio diretto: no'}
        </span>
      </footer>
    </div>
  );
}

function Fps() {
  const [v, setV] = useState('—');
  useEffect(() => {
    let id = 0;
    let n = 0;
    let peggiore = 0;
    let ultimo = performance.now();
    let inizio = ultimo;
    const giro = (t: number) => {
      n++;
      peggiore = Math.max(peggiore, t - ultimo);
      ultimo = t;
      if (t - inizio >= 1000) {
        setV(`${Math.round((n * 1000) / (t - inizio))} fps · peggiore ${Math.round(peggiore)} ms`);
        (window as any).__branchFps = { fps: (n * 1000) / (t - inizio), peggiore };
        n = 0;
        peggiore = 0;
        inizio = t;
      }
      id = requestAnimationFrame(giro);
    };
    id = requestAnimationFrame(giro);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <span className="info" title="Fotogrammi al secondo mentre la mappa scorre">
      mappa: {v}
    </span>
  );
}
