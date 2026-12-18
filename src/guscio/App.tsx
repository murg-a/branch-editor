// Guscio: mette insieme nucleo, servizi e viste. Testata con il menu del documento, foglio al
// centro, barra in basso con viste, conteggi e Aspetto. Non contiene regole del documento.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Nucleo } from '../nucleo/comandi';
import { documentoVuoto } from '../nucleo/modello';
import { conteggiTronco, titoloDocumento } from '../nucleo/calcoli';
import { leggiMarkdown, scriviMarkdown } from '../motori/traduttore-md';
import { variabiliCSS, type Aspetto } from '../motori/temi';
import * as archivio from '../servizi/archivio';
import { VistaTesto } from '../viste/testo/VistaTesto';
import { VistaMappa } from '../viste/mappa/VistaMappa';
import { STATO_MAPPA_INIZIALE, type StatoMappa } from '../viste/mappa/geometria';
import { documentoDiProva } from './documento-prova';
import { Testata, type VoceMenu } from './Testata';
import { Barra, type Vista } from './Barra';
import { leggiPreferenze, salvaPreferenze, type Preferenze } from './preferenze';
import esempio from '../../test/esempi/01-esempio-specifica.md?raw';

/** Con #prove nell'indirizzo si accendono le misure usate dalle prove automatiche. */
const PROVE = typeof location !== 'undefined' && location.hash.includes('prove');

type Stato = 'nuovo' | 'salvato' | 'scaricato' | 'modificato';

export function App() {
  const nucleo = useMemo(() => new Nucleo(leggiMarkdown(esempio).documento), []);
  const [vista, setVista] = useState<Vista>('testo');
  const [avvisi, setAvvisi] = useState<{ id: number; testo: string }[]>([]);
  const [posto, setPosto] = useState<archivio.Posto | null>(null);
  const [stato, setStato] = useState<Stato>('nuovo');
  const [doc, setDoc] = useState(() => nucleo.leggi());
  const [versione, setVersione] = useState(0); // cambia quando si apre un altro documento
  const [pref, setPref] = useState<Preferenze>(leggiPreferenze);
  const [statoMappa, setStatoMappa] = useState<StatoMappa>(STATO_MAPPA_INIZIALE);
  const scrivendo = usaScrittura(vista === 'testo');
  const cambiaMappa = useCallback((s: Partial<StatoMappa>) => setStatoMappa((m) => ({ ...m, ...s })), []);
  const conteggi = useMemo(() => conteggiTronco(doc), [doc.corpo]);
  const modificato = useRef(false);

  if (PROVE) (window as any).__branchNucleo = nucleo;

  // L'aspetto diventa variabili CSS sulla pagina intera (anche menu e finestrelle le usano).
  useLayoutEffect(() => {
    const radice = document.documentElement;
    for (const [k, v] of Object.entries(variabiliCSS(pref.aspetto))) radice.style.setProperty(k, v);
    radice.style.colorScheme = pref.aspetto.tema === 'scuro' ? 'dark' : 'light';
    radice.dataset.tema = pref.aspetto.tema;
    salvaPreferenze(pref);
  }, [pref]);

  const avvisa = useCallback((testo: string) => {
    const id = Math.random();
    setAvvisi((a) => [...a.slice(-2), { id, testo }]);
    setTimeout(() => setAvvisi((a) => a.filter((x) => x.id !== id)), 6000);
  }, []);

  // Conteggi e titolo si aggiornano a battitura ferma (dopo 250 ms), non a ogni tasto.
  const attesaDoc = useRef(0);
  useEffect(
    () =>
      nucleo.ascolta((a) => {
        clearTimeout(attesaDoc.current);
        if (a.origine === 'apri') setDoc(a.dopo);
        else attesaDoc.current = window.setTimeout(() => setDoc(nucleo.leggi()), 250);
        if (a.origine === 'apri') return;
        if (a.dopo.corpo !== a.prima.corpo || a.dopo.intestazione !== a.prima.intestazione || a.dopo.attesa !== a.prima.attesa) {
          modificato.current = true;
          setStato((s) => (s === 'nuovo' ? s : 'modificato'));
        }
      }),
    [nucleo],
  );

  const misura = useCallback((ms: number) => {
    if (PROVE) (window as any).__branchLatenze = [...((window as any).__branchLatenze ?? []), ms];
  }, []);

  const sostituisci = (documento: ReturnType<typeof documentoVuoto>, p: archivio.Posto | null, s: Stato) => {
    nucleo.esegui({ nome: 'SostituisciDocumento', documento }, 'apri');
    setPosto(p);
    setStato(s);
    modificato.current = false;
    setVersione((v) => v + 1);
  };

  const puoiLasciare = () => !modificato.current || window.confirm('Il documento ha modifiche non salvate. Vuoi lasciarlo lo stesso?');

  const carica = (testo: string, p: archivio.Posto | null) => {
    const { documento, riparazioni } = leggiMarkdown(testo);
    sostituisci(documento, p, p ? 'salvato' : 'nuovo');
    for (const r of riparazioni) avvisa(`Riparato (riga ${r.riga}): ${r.messaggio}`);
  };

  const nuovo = () => puoiLasciare() && sostituisci(documentoVuoto(), null, 'nuovo');
  const apriEsempio = () => puoiLasciare() && carica(esempio, null);
  const apri = async () => {
    if (!puoiLasciare()) return;
    const r = await archivio.apri();
    if (r) carica(r.testo, r.posto);
  };
  const salva = async (conNome: boolean) => {
    const testo = scriviMarkdown(nucleo.leggi());
    const suggerito = posto?.nome ?? nomeFile(titoloDocumento(nucleo.leggi()));
    const r = conNome || !posto ? await archivio.salvaConNome(testo, suggerito) : await archivio.salva(posto, testo);
    if (!r) return;
    setPosto(r.posto);
    modificato.current = false;
    setStato(r.modo === 'diretto' ? 'salvato' : 'scaricato');
    if (r.modo === 'scaricato') avvisa(archivio.spiegaModo());
  };

  // Le prove automatiche caricano documenti senza passare dal menu.
  if (PROVE) (window as any).__branchProva = { documento200: () => sostituisci(documentoDiProva(), null, 'nuovo'), esempio: () => carica(esempio, null), carica: (t: string) => carica(t, null) };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.key.toLowerCase();
      if (t === 's') {
        e.preventDefault();
        salva(e.shiftKey);
      } else if (t === 'o') {
        e.preventDefault();
        apri();
      } else if (e.key === '1' || e.key === '2') {
        e.preventDefault();
        setVista(e.key === '1' ? 'testo' : 'mappa');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const titolo = titoloDocumento(doc) ?? (posto ? posto.nome.replace(/\.(md|markdown|txt)$/i, '') : 'Senza titolo');
  const parolaStato = { nuovo: 'Non salvato', salvato: 'Salvato', scaricato: 'Copia scaricata', modificato: 'Modifiche non salvate' }[stato];

  const voci: (VoceMenu | '-')[] = [
    { etichetta: 'Nuovo', azione: nuovo },
    { etichetta: 'Apri…', scorciatoia: 'Ctrl+O', azione: apri },
    { etichetta: 'Salva', scorciatoia: 'Ctrl+S', azione: () => salva(false) },
    { etichetta: 'Salva con nome…', scorciatoia: 'Ctrl+Maiusc+S', azione: () => salva(true) },
    '-',
    { etichetta: 'Esporta…', arriva: 'fase 2' },
    { etichetta: 'Cronologia delle versioni', arriva: 'fase 2' },
    '-',
    { etichetta: 'Apri il documento d’esempio', azione: apriEsempio },
  ];

  const cambiaAspetto = useCallback((a: Partial<Aspetto>) => setPref((p) => ({ ...p, aspetto: { ...p.aspetto, ...a } })), []);

  return (
    <div className={`app vista-${vista}${scrivendo ? ' scrivendo' : ''}`}>
      <Testata titolo={titolo} stato={parolaStato} voci={voci} />
      <main className="area">
        <div className="scorrimento">
          {vista === 'testo' ? <VistaTesto key={versione} nucleo={nucleo} avvisa={avvisa} misura={misura} /> : <VistaMappa key={versione} nucleo={nucleo} avvisa={avvisa} stato={statoMappa} cambia={cambiaMappa} />}
        </div>
        <div className="sfumatura" aria-hidden="true" />
        {PROVE && vista === 'mappa' && <MisuraFps />}
      </main>
      <div className="avvisi" role="status">
        {avvisi.map((a) => (
          <div key={a.id} className="avviso">
            {a.testo}
          </div>
        ))}
      </div>
      <Barra
        vista={vista}
        cambiaVista={setVista}
        conteggi={conteggi}
        conteggio={pref.conteggio}
        cambiaConteggio={(c) => setPref((p) => ({ ...p, conteggio: c }))}
        aspetto={pref.aspetto}
        cambiaAspetto={cambiaAspetto}
        mappa={statoMappa}
        cambiaMappa={cambiaMappa}
      />
    </div>
  );
}

/** Mentre si scrive nel Testo la barra in basso si nasconde e lascia il posto al testo;
 *  torna appena si muove il mouse, si tocca lo schermo o si preme Esc. */
function usaScrittura(attiva: boolean): boolean {
  const [scrivendo, setScrivendo] = useState(false);
  useEffect(() => {
    if (!attiva) {
      setScrivendo(false);
      return;
    }
    let x = -1;
    let y = -1;
    const tasto = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setScrivendo(false);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('.ProseMirror') && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) setScrivendo(true);
    };
    const mouse = (e: MouseEvent) => {
      if (x >= 0 && Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > 6) setScrivendo(false);
      x = e.clientX;
      y = e.clientY;
    };
    const tocco = () => setScrivendo(false);
    window.addEventListener('keydown', tasto, true);
    window.addEventListener('mousemove', mouse);
    window.addEventListener('pointerdown', tocco);
    return () => {
      window.removeEventListener('keydown', tasto, true);
      window.removeEventListener('mousemove', mouse);
      window.removeEventListener('pointerdown', tocco);
    };
  }, [attiva]);
  return scrivendo;
}

function nomeFile(titolo: string | null): string {
  const base = (titolo ?? 'senza-titolo').replace(/[\\/:*?"<>|]+/g, '').trim() || 'senza-titolo';
  return base + '.md';
}

/** Solo per le prove automatiche: fotogrammi al secondo mentre la mappa scorre. */
function MisuraFps() {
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
  return null;
}
