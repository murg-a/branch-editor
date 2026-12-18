// Guscio: mette insieme nucleo, servizi e viste. Testata con il menu del documento, foglio al
// centro, barra in basso con viste, conteggi e Aspetto. Non contiene regole del documento.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Nucleo } from '../nucleo/comandi';
import { documentoVuoto } from '../nucleo/modello';
import { conteggiTronco, titoloDocumento } from '../nucleo/calcoli';
import { leggiMarkdown, scriviMarkdown } from '../motori/traduttore-md';
import { variabiliCSS, type Aspetto } from '../motori/temi';
import * as archivio from '../servizi/archivio';
import * as riserva from '../servizi/riserva';
import { VistaTesto } from '../viste/testo/VistaTesto';
import { VistaMappa } from '../viste/mappa/VistaMappa';
import { STATO_MAPPA_INIZIALE, type StatoMappa } from '../viste/mappa/geometria';
import { documentoDiProva } from './documento-prova';
import { Testata, type TitoloMenu, type VoceMenu } from './Testata';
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
  // Copia nel browser e salvataggio automatico: lavorano a battitura ferma, con i valori di adesso.
  const chiave = useRef(riserva.nuovaChiave());
  const postoRef = useRef<archivio.Posto | null>(null);
  postoRef.current = posto;
  const prefRef = useRef(pref);
  prefRef.current = pref;
  const giro = useRef(0); // cresce a ogni modifica: un salvataggio vecchio non segna "Salvato"
  const attesaCopia = useRef(0);
  const attesaFile = useRef(0);
  const avvisatoFile = useRef(false);
  const toccato = useRef(false); // la persona ha già aperto o scritto qualcosa: niente ripresa
  const [recenti, setRecenti] = useState<riserva.Copia[]>([]);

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
          toccato.current = true;
          giro.current++;
          setStato((s) => (s === 'nuovo' ? s : 'modificato'));
          pianifica();
        }
      }),
    [nucleo],
  );

  const misura = useCallback((ms: number) => {
    if (PROVE) (window as any).__branchLatenze = [...((window as any).__branchLatenze ?? []), ms];
  }, []);

  const aggiornaRecenti = () => riserva.elenco().then(setRecenti);

  /** Scrive subito la copia nel browser del documento aperto. */
  const scriviCopia = (salvata: boolean) => {
    clearTimeout(attesaCopia.current);
    const d = nucleo.leggi();
    const p = postoRef.current;
    return riserva
      .scrivi({ chiave: chiave.current, nome: p?.nome ?? nomeFile(titoloDocumento(d)), testo: scriviMarkdown(d), quando: Date.now(), salvata, maniglia: p?.maniglia })
      .then(aggiornaRecenti);
  };

  /** Dopo una modifica: copia nel browser fra poco, e (se acceso) salvataggio sul file. */
  function pianifica() {
    clearTimeout(attesaCopia.current);
    attesaCopia.current = window.setTimeout(() => scriviCopia(false), 800);
    clearTimeout(attesaFile.current);
    if (prefRef.current.autosalva && postoRef.current?.maniglia) attesaFile.current = window.setTimeout(autosalva, 1500);
  }

  async function autosalva() {
    const g = giro.current;
    const p = postoRef.current;
    if (!modificato.current || !p?.maniglia) return;
    const ok = await archivio.scriviSulFile(p, scriviMarkdown(nucleo.leggi()));
    if (!ok) {
      if (!avvisatoFile.current) avvisa('Il salvataggio automatico non può scrivere sul file: premi Ctrl+S. Intanto le modifiche sono al sicuro nella copia del browser.');
      avvisatoFile.current = true;
      return;
    }
    avvisatoFile.current = false;
    if (g !== giro.current || postoRef.current !== p) return; // nel frattempo si è scritto ancora
    modificato.current = false;
    setStato('salvato');
    scriviCopia(true);
  }

  const sostituisci = (documento: ReturnType<typeof documentoVuoto>, p: archivio.Posto | null, s: Stato, k = riserva.nuovaChiave()) => {
    clearTimeout(attesaCopia.current);
    clearTimeout(attesaFile.current);
    nucleo.esegui({ nome: 'SostituisciDocumento', documento }, 'apri');
    chiave.current = k;
    postoRef.current = p;
    setPosto(p);
    setStato(s);
    modificato.current = s === 'modificato';
    avvisatoFile.current = false;
    toccato.current = true;
    setVersione((v) => v + 1);
  };

  // Le modifiche sono già nella copia del browser: prima di cambiare documento la si scrive
  // subito e si chiede solo se il file vero resterebbe indietro.
  const puoiLasciare = () => {
    if (modificato.current) scriviCopia(false);
    return !modificato.current || window.confirm('Il file non ha le ultime modifiche (restano nella copia del browser, fra i Recenti). Vuoi aprire un altro documento?');
  };

  const carica = (testo: string, p: archivio.Posto | null, s: Stato = p ? 'salvato' : 'nuovo', k?: string) => {
    const { documento, riparazioni } = leggiMarkdown(testo);
    sostituisci(documento, p, s, k);
    for (const r of riparazioni) avvisa(`Riparato (riga ${r.riga}): ${r.messaggio}`);
  };

  /** Un file aperto ritrova la sua copia nel browser (stesso file): così i Recenti non si doppiano. */
  const caricaFile = async (testo: string, p: archivio.Posto) => {
    const c = await riserva.cercaPerFile(p.nome, p.maniglia);
    if (c && !c.salvata && c.testo !== testo) {
      // La copia ha modifiche che il file non ha: la si lascia nei Recenti, non si sovrascrive.
      carica(testo, p);
      avvisa(`Nel browser c’è una copia di «${c.nome}» con modifiche non salvate: la trovi nei Recenti.`);
    } else carica(testo, p, 'salvato', c?.chiave);
    scriviCopia(true);
  };

  const nuovo = () => puoiLasciare() && sostituisci(documentoVuoto(), null, 'nuovo');
  const apriEsempio = () => puoiLasciare() && carica(esempio, null);
  const apri = async () => {
    if (!puoiLasciare()) return;
    const r = await archivio.apri();
    if (r) caricaFile(r.testo, r.posto);
  };
  const apriRecente = async (c: riserva.Copia) => {
    if (!puoiLasciare()) return;
    const dalFile = c.maniglia ? await archivio.rileggi(c.maniglia) : null;
    const p: archivio.Posto | null = c.maniglia && dalFile !== null ? { nome: c.nome, maniglia: c.maniglia } : c.maniglia || c.salvata ? { nome: c.nome } : null;
    if (c.salvata && dalFile !== null) carica(dalFile, p, 'salvato', c.chiave);
    else {
      carica(c.testo, p, c.salvata ? 'salvato' : p ? 'modificato' : 'nuovo', c.chiave);
      if (!c.salvata) {
        modificato.current = true;
        avvisa(`Ripreso «${c.nome}» con le modifiche non salvate.`);
        pianifica();
      } else if (c.maniglia) avvisa(`Il file «${c.nome}» non si può rileggere: aperta la copia del browser.`);
    }
  };
  const salva = async (conNome: boolean) => {
    clearTimeout(attesaFile.current);
    const g = giro.current;
    const testo = scriviMarkdown(nucleo.leggi());
    const p0 = postoRef.current;
    const suggerito = p0?.nome ?? nomeFile(titoloDocumento(nucleo.leggi()));
    const r = conNome || !p0 ? await archivio.salvaConNome(testo, suggerito) : await archivio.salva(p0, testo);
    if (!r) return;
    postoRef.current = r.posto;
    setPosto(r.posto);
    avvisatoFile.current = false;
    if (g === giro.current) {
      modificato.current = false;
      setStato(r.modo === 'diretto' ? 'salvato' : 'scaricato');
    }
    scriviCopia(g === giro.current);
    if (r.modo === 'scaricato') avvisa(archivio.spiegaModo());
  };

  // All'avvio si riprende l'ultimo documento dalla copia del browser (se c'è).
  useEffect(() => {
    riserva.elenco().then((tutte) => {
      setRecenti(tutte);
      const c = tutte[0];
      if (!c || toccato.current || (PROVE && !location.hash.includes('riprendi'))) return;
      const p: archivio.Posto | null = c.maniglia || c.salvata ? { nome: c.nome, maniglia: c.maniglia } : null;
      carica(c.testo, p, c.salvata ? 'salvato' : p ? 'modificato' : 'nuovo', c.chiave);
      if (!c.salvata) avvisa(`Ripreso «${c.nome}» dalla copia nel browser, con le modifiche non salvate.`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chiudere la scheda: la copia si scrive subito; se il file resta indietro, il browser avvisa.
  useEffect(() => {
    const prima = (e: BeforeUnloadEvent) => {
      if (!modificato.current) return;
      scriviCopia(false);
      e.preventDefault();
      e.returnValue = '';
    };
    const nascosta = () => {
      if (document.visibilityState === 'hidden' && modificato.current) scriviCopia(false);
    };
    window.addEventListener('beforeunload', prima);
    document.addEventListener('visibilitychange', nascosta);
    return () => {
      window.removeEventListener('beforeunload', prima);
      document.removeEventListener('visibilitychange', nascosta);
    };
  });

  // Le prove automatiche caricano documenti senza passare dal menu.
  if (PROVE) (window as any).__branchProva = { documento200: () => sostituisci(documentoDiProva(), null, 'nuovo'), esempio: () => carica(esempio, null), carica: (t: string) => carica(t, null), riprendi: () => riserva.elenco().then((t) => t[0] && apriRecente(t[0])) };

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
  const diretto = archivio.salvataggioDirettoDisponibile();
  const spiegaStato = {
    nuovo: 'Non è ancora un file: Ctrl+S per salvarlo. Intanto una copia è al sicuro nel browser.',
    salvato: posto?.maniglia && pref.autosalva ? 'Salvato sul file; le prossime modifiche si salvano da sole.' : 'Salvato sul file.',
    scaricato: 'Salvato come copia scaricata. ' + archivio.spiegaModo(),
    modificato: 'Le modifiche sono nella copia del browser ma non ancora nel file: Ctrl+S per salvarle.',
  }[stato];

  const altri = recenti.filter((c) => c.chiave !== chiave.current).slice(0, 5);
  const vociRecenti: (VoceMenu | TitoloMenu)[] = altri.length
    ? [
        { gruppo: 'Recenti' },
        ...altri.map((c) => ({
          etichetta: c.nome.replace(/\.(md|markdown|txt)$/i, ''),
          nota: (c.maniglia ? 'file' : 'copia nel browser') + (c.salvata ? '' : ' · modifiche non salvate'),
          azione: () => apriRecente(c),
        })),
      ]
    : [];

  const voci: (VoceMenu | TitoloMenu | '-')[] = [
    { etichetta: 'Nuovo', azione: nuovo },
    { etichetta: 'Apri…', scorciatoia: 'Ctrl+O', azione: apri },
    { etichetta: 'Salva', scorciatoia: 'Ctrl+S', azione: () => salva(false) },
    { etichetta: 'Salva con nome…', scorciatoia: 'Ctrl+Maiusc+S', azione: () => salva(true) },
    {
      etichetta: 'Salvataggio automatico',
      spuntata: pref.autosalva,
      nota: diretto ? undefined : 'non in questo browser',
      azione: () => {
        prefRef.current = { ...prefRef.current, autosalva: !pref.autosalva };
        setPref((p) => ({ ...p, autosalva: !p.autosalva }));
        if (!pref.autosalva && modificato.current) pianifica();
      },
    },
    ...(vociRecenti.length ? (['-', ...vociRecenti] as (VoceMenu | TitoloMenu | '-')[]) : []),
    '-',
    { etichetta: 'Esporta…', arriva: 'fase 2' },
    { etichetta: 'Cronologia delle versioni', arriva: 'fase 2' },
    '-',
    { etichetta: 'Apri il documento d’esempio', azione: apriEsempio },
  ];

  const cambiaAspetto = useCallback((a: Partial<Aspetto>) => setPref((p) => ({ ...p, aspetto: { ...p.aspetto, ...a } })), []);

  return (
    <div className={`app vista-${vista}${scrivendo ? ' scrivendo' : ''}`}>
      <Testata titolo={titolo} stato={parolaStato} spiegaStato={spiegaStato} voci={voci} />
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
