// Guscio: mette insieme nucleo, servizi e viste. Testata con il menu del documento, foglio al
// centro, barra in basso con viste, conteggi e Aspetto. Non contiene regole del documento.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Nucleo } from '../nucleo/comandi';
import { documentoVuoto, haAlternative, type Documento, type Id } from '../nucleo/modello';
import { conteggiTronco, indiceCapitoli, titoloDocumento } from '../nucleo/calcoli';
import { conPercorsi, immaginiDelDocumento, leggiMarkdown, scriviImmagine, scriviMarkdown, statoNote, testoVisibile } from '../motori/traduttore-md';
import { NOMI_TEMI, TEMI, variabiliCSS, type Aspetto, type NomeTema } from '../motori/temi';
import * as archivio from '../servizi/archivio';
import * as riserva from '../servizi/riserva';
import * as cronologia from '../servizi/cronologia';
import * as cartelle from '../servizi/cartelle';
import * as immagini from '../servizi/immagini';
import * as pacchetto from '../servizi/pacchetto';
import { VistaTesto, type AzioneTesto, type ManigliaTesto } from '../viste/testo/VistaTesto';
import { VistaMappa } from '../viste/mappa/VistaMappa';
import { PannelloIndice } from '../viste/indice/PannelloIndice';
import { PannelloLibreria } from '../viste/libreria/PannelloLibreria';
import { PannelloNote } from '../viste/note/PannelloNote';
import { PannelloCronologia } from '../viste/cronologia/PannelloCronologia';
import { ConfrontoVersione } from '../viste/cronologia/ConfrontoVersione';
import { qualeVersione } from '../viste/cronologia/date';
import { SchedaFonti } from '../viste/fonti/SchedaFonti';
import { FinestraEsporta } from '../viste/esportazione/FinestraEsporta';
import { FORMATI, leggiImpostazioni } from '../servizi/esportazione';
import { PannelloDestro, type SchedaDestra } from './PannelloDestro';
import { PannelloSinistro, type SchedaSinistra } from './PannelloSinistro';
import { usaCartella } from './usaCartella';
import * as servizioFonti from '../servizi/fonti';
import { STATO_MAPPA_INIZIALE, ZOOM, zoomVicino, type StatoMappa } from '../viste/mappa/geometria';
import { ElencoComandi, type VoceComando } from './ElencoComandi';
import { Ricerca, type StatoRicerca } from './Ricerca';
import { OPZIONI_INIZIALI, type Risultato } from '../servizi/ricerca';
import { documentoDiProva } from './documento-prova';
import { Testata, type TitoloMenu, type VoceMenu } from './Testata';
import { Barra, type Vista } from './Barra';
import { leggiPreferenze, salvaPreferenze, type Preferenze } from './preferenze';
import esempio from '../../test/esempi/01-esempio-specifica.md?raw';
import molo from '../../test/esempi/immagini/molo-1910.jpg?inline';

/** Con #prove nell'indirizzo si accendono le misure usate dalle prove automatiche. */
const PROVE = typeof location !== 'undefined' && location.hash.includes('prove');

/** Mentre si scrive, una versione nella Cronologia circa ogni dieci minuti. */
const OGNI = 10 * 60 * 1000;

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
  // Pezzo 5: Indice, Struttura, concentrazione, elenco dei comandi.
  // Pannello sinistro: Indice o Libreria (pezzo 7 della fase 2), o chiuso; ricorda l'ultima scheda.
  const [sinistro, setSinistro] = useState<SchedaSinistra | null>(null);
  const indice = sinistro === 'indice';
  const ultimaSinistra = useRef<SchedaSinistra>('indice');
  if (sinistro) ultimaSinistra.current = sinistro;
  const [concentrazione, setConcentrazione] = useState(false);
  const [comandi, setComandi] = useState(false);
  /** Finestra Esporta aperta; subito = «Esporta di nuovo» (stampa appena impaginato, o salva Word e ODT). */
  const [esporta, setEsporta] = useState<{ subito: boolean } | null>(null);
  const esportaRef = useRef(esporta);
  esportaRef.current = esporta;
  const [giroLibreria, setGiroLibreria] = useState(0);
  const [attuale, setAttuale] = useState<Id | null>(null);
  const [giroPieghe, setGiroPieghe] = useState(0);
  const piegati = useMemo(() => new Set<Id>(), [versione]); // titoli chiusi, condivisi Testo ↔ Indice
  const maniglia = useRef<ManigliaTesto | null>(null);
  const pieghe = useCallback(() => setGiroPieghe((g) => g + 1), []);
  // Fase 2 · pezzo 1: Cerca e sostituisci.
  const [ricerca, setRicerca] = useState(false);
  const [statoRicerca, setStatoRicerca] = useState<StatoRicerca>({ testo: '', opzioni: OPZIONI_INIZIALI, sostituisci: false });
  const [richiamo, setRichiamo] = useState(0);
  const [trovatiMappa, setTrovatiMappa] = useState<{ trovati: ReadonlySet<Id>; attuale: Id | null } | null>(null);
  // Fase 2 · pezzo 2: pannello Note.
  // Pannello destro: scheda aperta (Fonti o Note), o chiuso; ricorda l'ultima scheda.
  const [destro, setDestro] = useState<SchedaDestra | null>(null);
  const ultimaDestra = useRef<SchedaDestra>('note');
  if (destro && destro !== 'cronologia') ultimaDestra.current = destro;
  const [fonteChiesta, setFonteChiesta] = useState<{ codice: string; giro: number } | null>(null);
  const [notaChiesta, setNotaChiesta] = useState<{ etichetta: string; scrivi: boolean; giro: number } | null>(null);
  // Fase 2 · pezzo 6: Cronologia. La versione aperta al posto del foglio, e da quando si lavora.
  const [passata, setPassata] = useState<cronologia.Versione | null>(null);
  const passataRef = useRef(passata);
  passataRef.current = passata;
  const [giroVersioni, setGiroVersioni] = useState(0);
  const seduta = useRef({ cominciata: false, ultimaVersione: 0, ultimaModifica: 0 });
  const ogni = useRef(OGNI);
  const vistaRef = useRef(vista);
  vistaRef.current = vista;

  if (PROVE) {
    (window as any).__branchNucleo = nucleo;
    (window as any).__branchFile = () => scriviMarkdown(nucleo.leggi());
    // Il testo in cui cerca la ricerca, per confrontarlo con quello che mostra il foglio.
    (window as any).__branchVisibile = () =>
      Object.fromEntries(nucleo.leggi().corpo.map((e) => [e.id, e.tipo === 'titolo' ? testoVisibile(e.testo, 'titolo').testo : e.centro ? testoVisibile(e.centro.testo, e.centro.tipo).testo : '']));
  }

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

  const accanto = usaCartella({
    nucleo,
    posto: postoRef,
    avvisa,
    riscrivi: async () => {
      if (!postoRef.current?.maniglia) return;
      if (await archivio.scriviSulFile(postoRef.current, scriviMarkdown(nucleo.leggi()))) {
        modificato.current = false;
        setStato('salvato');
      }
    },
  });
  // Le immagini del documento di partenza (l'esempio).
  useMemo(() => {
    immagini.apri(chiave.current);
    immagini.rimetti('immagini/molo-1910.jpg', daIndirizzo(molo), true);
    immagini.seMancaPosto(() => avvisa('Il browser non ha spazio per conservare questa immagine: salva il documento, o esportalo in un pacchetto, prima di chiudere.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        if (a.dopo.corpo !== a.prima.corpo || a.dopo.intestazione !== a.prima.intestazione || a.dopo.attesa !== a.prima.attesa || a.dopo.note !== a.prima.note || a.dopo.noteNascoste !== a.prima.noteNascoste) {
          modificato.current = true;
          toccato.current = true;
          giro.current++;
          primaDiCambiare(a.prima);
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
    void immagini.fissa();
    return riserva
      .scrivi({ chiave: chiave.current, nome: p?.nome ?? nomeFile(titoloDocumento(d)), testo: scriviMarkdown(d), quando: Date.now(), salvata, maniglia: p?.maniglia })
      .then(aggiornaRecenti);
  };

  /**
   * Conserva una versione nella Cronologia (se il testo è cambiato dall'ultima). Un documento
   * vuoto non ne fa. Restituisce la versione, o null se non si è potuto.
   */
  const conserva = async (motivo: cronologia.Motivo, altro: { d?: Documento; quando?: number; nome?: string } = {}) => {
    const d = altro.d ?? nucleo.leggi();
    const p = postoRef.current;
    const k = chiave.current;
    const parole = conteggiTronco(d).parole;
    if (!parole && !d.corpo.some((e) => e.tipo === 'riga' && haAlternative(e)) && !d.attesa.length) return null;
    if (!altro.d) seduta.current = { ...seduta.current, cominciata: true, ultimaVersione: Date.now() };
    const v = await cronologia.registra({ documento: k, testo: scriviMarkdown(d), parole, motivo, nome: altro.nome, quando: altro.quando ?? Date.now(), file: p ? { nome: p.nome, maniglia: p.maniglia } : undefined });
    setGiroVersioni((g) => g + 1);
    return v;
  };

  /**
   * Alla prima modifica (o alla prima dopo una lunga pausa) si conserva com'era il testo prima:
   * così ogni giorno di lavoro ha il suo punto di partenza, anche se non si era salvato.
   */
  function primaDiCambiare(prima: Documento) {
    const s = seduta.current;
    const adesso = Date.now();
    if (!s.cominciata || adesso - s.ultimaModifica > ogni.current) {
      const quando = s.cominciata ? s.ultimaModifica : adesso;
      const k = chiave.current;
      // Non durante la battuta: un attimo dopo.
      setTimeout(() => chiave.current === k && conserva(s.cominciata ? 'automatica' : 'apertura', { d: prima, quando }), 50);
      seduta.current = { cominciata: true, ultimaVersione: adesso, ultimaModifica: adesso };
    } else s.ultimaModifica = adesso;
  }

  /** Dopo una modifica: copia nel browser fra poco, e (se acceso) salvataggio sul file. */
  function pianifica() {
    clearTimeout(attesaCopia.current);
    attesaCopia.current = window.setTimeout(() => {
      scriviCopia(false);
      if (Date.now() - seduta.current.ultimaVersione >= ogni.current) conserva('automatica');
    }, 800);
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
    await accanto.dopoSalva(false);
  }

  const sostituisci = (documento: ReturnType<typeof documentoVuoto>, p: archivio.Posto | null, s: Stato, k = riserva.nuovaChiave()) => {
    clearTimeout(attesaCopia.current);
    clearTimeout(attesaFile.current);
    immagini.apri(k);
    nucleo.esegui({ nome: 'SostituisciDocumento', documento }, 'apri');
    chiave.current = k;
    postoRef.current = p;
    setPosto(p);
    setStato(s);
    modificato.current = s === 'modificato';
    avvisatoFile.current = false;
    toccato.current = true;
    seduta.current = { cominciata: false, ultimaVersione: 0, ultimaModifica: 0 };
    setPassata(null);
    setVersione((v) => v + 1);
    accanto.aperto();
  };

  // Le modifiche sono già nella copia del browser: prima di cambiare documento la si scrive
  // subito e si chiede solo se il file vero resterebbe indietro.
  const puoiLasciare = async () => {
    // Il salvataggio automatico può essere ancora in attesa: lo si fa adesso, senza domande.
    if (modificato.current && prefRef.current.autosalva && postoRef.current?.maniglia) await autosalva();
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
      // Le immagini messe nella copia possono non essere ancora accanto al file.
      await immagini.copia(c.chiave, chiave.current);
      avvisa(`Nel browser c’è una copia di «${c.nome}» con modifiche non salvate: la trovi nei Recenti.`);
    } else carica(testo, p, 'salvato', c?.chiave ?? (await cronologia.cercaPerFile(p.nome, p.maniglia)) ?? undefined);
    scriviCopia(true);
  };

  /** Un pacchetto .zip: il documento e le sue immagini, non ancora salvati da nessuna parte. */
  const caricaPacchetto = async (dati: Uint8Array, nome: string) => {
    try {
      const x = pacchetto.apri(dati, (t) => immaginiDelDocumento(leggiMarkdown(t).documento));
      carica(x.testo, { nome: x.nome }, 'nuovo');
      const g = chiave.current;
      for (const im of x.immagini) if (g === chiave.current) await immagini.rimetti(im.percorso, new Blob([im.dati as BlobPart]));
      const n = x.immagini.length;
      avvisa(`Aperto il pacchetto «${nome}»${n ? (n === 1 ? ', con la sua immagine' : `, con le sue ${n} immagini`) : ''}. Ctrl+S lo salva come documento.`);
      scriviCopia(false);
    } catch (e: any) {
      avvisa(e?.message ?? 'Questo pacchetto non si può aprire.');
    }
  };
  const caricaAperto = (r: archivio.Aperto) => ('pacchetto' in r ? caricaPacchetto(r.pacchetto, r.nome) : caricaFile(r.testo, r.posto));

  const nuovo = async () => (await puoiLasciare()) && sostituisci(documentoVuoto(), null, 'nuovo');
  const mettiEsempio = () => {
    carica(esempio, null);
    immagini.rimetti('immagini/molo-1910.jpg', daIndirizzo(molo), true);
  };
  const apriEsempio = async () => (await puoiLasciare()) && mettiEsempio();
  const apri = async () => {
    if (!(await puoiLasciare())) return;
    const r = await archivio.apri();
    if (r) await caricaAperto(r);
  };
  /** Dalla Libreria: il permesso sulla cartella vale già per il file. */
  const apriMio = async (maniglia: any) => {
    if (!(await puoiLasciare())) return;
    const testo = await archivio.rileggi(maniglia);
    if (testo === null) return avvisa(`«${maniglia.name}» non si può leggere: forse è stato spostato o cancellato.`);
    await caricaFile(testo, { nome: maniglia.name, maniglia });
  };
  const apriRecente = async (c: riserva.Copia) => {
    if (!(await puoiLasciare())) return;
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
    const d = nucleo.leggi();
    const quando = Date.now();
    const testo = scriviMarkdown(d);
    const p0 = postoRef.current;
    const suggerito = p0?.nome ?? nomeFile(titoloDocumento(nucleo.leggi()));
    // La finestra parte dalla cartella della Libreria, se c'è.
    const daQui = conNome || !p0?.maniglia ? (await cartelle.libreria())?.maniglia : undefined;
    if (!conNome) await accanto.prepara();
    const r = conNome || !p0 ? await archivio.salvaConNome(testo, suggerito, daQui) : await archivio.salva(p0, testo, daQui);
    if (!r) return;
    if (r.posto.maniglia !== p0?.maniglia) await accanto.spostato();
    postoRef.current = r.posto;
    setPosto(r.posto);
    avvisatoFile.current = false;
    if (g === giro.current) {
      modificato.current = false;
      setStato(r.modo === 'diretto' ? 'salvato' : 'scaricato');
    }
    scriviCopia(g === giro.current);
    seduta.current = { ...seduta.current, cominciata: true, ultimaVersione: quando };
    conserva('salvata', { d, quando });
    if (r.modo === 'diretto') await accanto.dopoSalva(true);
    else {
      avvisa(archivio.spiegaModo());
      if (immaginiDelDocumento(d).length) avvisa('Le immagini non sono nel file scaricato: per portarle con sé, menu › Esporta pacchetto (.zip).');
    }
    setGiroLibreria((n) => n + 1);
  };


  // ---- Cronologia
  const apriPassata = (v: cronologia.Versione | null) => {
    setPassata(v);
    if (!v) return;
    setConcentrazione(false);
    if (ricerca) chiudiRicerca();
    // Su uno schermo stretto l'elenco coprirebbe il confronto.
    if (window.innerWidth < 1000) setDestro(null);
  };
  /** Chiude il confronto (Esc, ✕): si torna al testo di adesso, pronti a scrivere. */
  const tornaAdesso = () => {
    setPassata(null);
    if (vistaRef.current === 'testo') requestAnimationFrame(() => (document.querySelector('.editor-branch') as HTMLElement | null)?.focus({ preventScroll: true }));
  };
  const ripristina = async (v: cronologia.Versione, documento: Documento) => {
    // Prima si mette al sicuro com'è adesso: il ripristino non fa perdere niente.
    const prima = await conserva('ripristino');
    nucleo.chiudiPasso();
    nucleo.esegui({ nome: 'RipristinaVersione', documento }, 'cronologia');
    tornaAdesso();
    avvisa(`Ripristinata la versione ${qualeVersione(v)}. ${prima ? 'Il testo di prima è nella Cronologia; ' : 'Per tornare al testo di prima: '}Ctrl+Z${prima ? ' lo rimette subito' : ''}.`);
  };
  const conservaConNome = async (nome: string) => {
    const v = await conserva('nome', { nome });
    avvisa(v ? `Conservata: «${nome}».` : nucleo.leggi().corpo.length ? 'Non c’è ancora testo da conservare, o il browser non lo permette.' : 'Il documento è vuoto.');
  };

  // All'avvio si riprende l'ultimo documento dalla copia del browser (se c'è).
  useEffect(() => {
    riserva.elenco().then((tutte) => {
      setRecenti(tutte);
      if (tutte.length) {
        const vivi = tutte.map((x) => x.chiave);
        cronologia.pulisci(vivi);
        cronologia.conFile().then((conosciuti) => immagini.pulisci([...vivi, chiave.current], conosciuti));
      }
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

  // La ricerca aperta si ridisegna nel foglio (anche quando il foglio rinasce: cambio vista o documento).
  useEffect(() => {
    if (vista !== 'testo') return;
    maniglia.current?.cerca(ricerca && statoRicerca.testo ? { testo: statoRicerca.testo, opzioni: statoRicerca.opzioni, attuale: null } : null);
  }, [ricerca, statoRicerca.testo, statoRicerca.opzioni, vista, versione]);

  // Le prove automatiche caricano documenti senza passare dal menu.
  if (PROVE) (window as any).__branchProva = { documento200: () => sostituisci(documentoDiProva(), null, 'nuovo'), esempio: mettiEsempio, apriFile: apriMio, caricaPacchetto, accanto, carica: (t: string) => carica(t, null), riprendi: () => riserva.elenco().then((t) => t[0] && apriRecente(t[0])) };

  if (PROVE) (window as any).__branchCronologia = { ...cronologia, chiave: () => chiave.current, ogni: (ms: number) => (ogni.current = ms), aggiorna: () => setGiroVersioni((g) => g + 1) };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const t = e.key.toLowerCase();
      // Con la finestra Esporta aperta i tasti dell'app tacciono (Esc la chiude).
      if (esportaRef.current) return;
      if (mod && e.shiftKey && !e.altKey && (t === 'e' || e.code === 'KeyE')) {
        e.preventDefault();
        return setEsporta({ subito: false });
      }
      if (e.key === 'Escape' && passataRef.current && !comandi) return tornaAdesso();
      if (e.key === 'Escape' && concentrazione && !comandi) return setConcentrazione(false);
      // Esc fuori dal foglio (per esempio dopo «Tutti», quando il pulsante si spegne) chiude la ricerca.
      if (e.key === 'Escape' && ricerca && !comandi && !(e.target as HTMLElement)?.closest?.('.ProseMirror, textarea, .galleggiante:not(.ricerca)')) return chiudiRicerca();
      if (mod && !e.altKey && !e.shiftKey && (t === 'f' || t === 'h')) {
        e.preventDefault();
        return apriRicerca(t === 'h');
      }
      if (e.key === 'F3' && ricerca) {
        e.preventDefault();
        return void (document.querySelector('.ricerca-riga button[aria-label="Risultato ' + (e.shiftKey ? 'precedente' : 'seguente') + '"]') as HTMLButtonElement | null)?.click();
      }
      if (mod && !e.altKey && !e.shiftKey && t === 'k') {
        e.preventDefault();
        return setComandi((c) => !c);
      }
      // Sulla tastiera italiana \ è il tasto in alto a sinistra, e con Maiusc scrive |.
      if (mod && !e.altKey && (e.key === '\\' || e.key === '|' || e.code === 'Backslash')) {
        e.preventDefault();
        return alternaSinistro(e.shiftKey ? 'libreria' : 'indice');
      }
      if (mod && e.altKey && !e.shiftKey && (t === 'n' || e.code === 'KeyN')) {
        e.preventDefault();
        return alternaDestro('note');
      }
      if (mod && e.altKey && !e.shiftKey && (t === 'b' || e.code === 'KeyB')) {
        e.preventDefault();
        return alternaDestro('fonti');
      }
      if (mod && e.altKey && !e.shiftKey && (t === 'h' || e.code === 'KeyH')) {
        e.preventDefault();
        return alternaDestro('cronologia');
      }
      if (mod && e.altKey && !e.shiftKey && (t === 's' || e.code === 'KeyS')) {
        e.preventDefault();
        return alternaStruttura();
      }
      if (mod && e.shiftKey && !e.altKey && (t === 'f' || e.code === 'KeyF')) {
        e.preventDefault();
        return alternaConcentrazione();
      }
      if (!mod || e.altKey) return;
      // Annulla e ripeti anche fuori dal foglio (es. dopo aver spostato un capitolo dall'Indice).
      // Nel foglio ci pensa l'editor, nella Mappa la mappa.
      const fuori = !(e.target as HTMLElement)?.closest?.('.ProseMirror, input, textarea');
      if (vista === 'testo' && fuori && (t === 'z' || t === 'y')) {
        e.preventDefault();
        return void (t === 'y' || e.shiftKey ? nucleo.ripeti('guscio') : nucleo.annulla('guscio'));
      }
      if (t === 's') {
        e.preventDefault();
        salva(e.shiftKey);
      } else if (t === 'o') {
        e.preventDefault();
        apri();
      } else if (e.key === '1' || e.key === '2') {
        e.preventDefault();
        cambiaVista(e.key === '1' ? 'testo' : 'mappa');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  /** Apre una scheda del pannello destro, o lo chiude se è già quella. Senza scheda: l'ultima. */
  function alternaDestro(scheda?: SchedaDestra) {
    setConcentrazione(false);
    // Chiudere la Cronologia, o passare a Fonti e Note, torna al testo di adesso.
    setPassata(null);
    setDestro((d) => (scheda ? (d === scheda ? null : scheda) : d && d !== 'cronologia' ? null : ultimaDestra.current));
  }
  /** Apre il pannello Fonti su una fonte (clic su una citazione nel foglio). */
  const apriFonte = useCallback((codice: string) => {
    setConcentrazione(false);
    setDestro('fonti');
    setFonteChiesta((c) => ({ codice, giro: (c?.giro ?? 0) + 1 }));
  }, []);
  /** Apre il pannello Note su una nota (scrivi: con il cursore dentro). */
  const apriNota = useCallback((etichetta: string, scrivi: boolean) => {
    setConcentrazione(false);
    setDestro('note');
    setNotaChiesta((c) => ({ etichetta, scrivi, giro: (c?.giro ?? 0) + 1 }));
  }, []);
  /** Dal pannello Note: torna al richiamo nel testo (nella Mappa: alla scheda che lo contiene). */
  const vaiAlRichiamo = (etichetta: string) => {
    if (vistaRef.current === 'testo') {
      const ok = maniglia.current?.vaiAlRichiamo(etichetta) ?? false;
      if (ok) (document.querySelector('.editor-branch') as HTMLElement | null)?.focus();
      return ok;
    }
    const w = statoNote(nucleo.leggi()).dove.get(etichetta);
    const el = w && (document.querySelector(`.mappa [data-pid="${w.paragrafo ?? w.elemento}"]`) as HTMLElement | null);
    el?.scrollIntoView({ block: 'center' });
    return !!el;
  };

  function apriRicerca(sostituisci: boolean) {
    setConcentrazione(false);
    setPassata(null);
    // Una parola selezionata nel foglio diventa la parola da cercare.
    const sel = window.getSelection()?.toString() ?? '';
    const dalFoglio = !!(document.activeElement as HTMLElement | null)?.closest?.('.ProseMirror');
    setStatoRicerca((s) => ({ ...s, testo: dalFoglio && sel && sel.length < 80 && !sel.includes('\n') ? sel : s.testo, sostituisci: sostituisci || s.sostituisci }));
    setRicerca(true);
    setRichiamo((r) => r + 1);
  }
  function chiudiRicerca() {
    setRicerca(false);
    setTrovatiMappa(null);
    maniglia.current?.cerca(null);
    if (vistaRef.current === 'testo') requestAnimationFrame(() => (document.querySelector('.editor-branch') as HTMLElement | null)?.focus());
  }
  /** Un risultato da mostrare: nel Testo, o nella Mappa se è In attesa. */
  const mostraRisultato = (r: Risultato) => {
    if (r.dove === 'attesa' && vistaRef.current === 'testo') {
      avvisa('Questo risultato è fra i paragrafi In attesa: lo mostro nella Mappa.');
      cambiaVista('mappa');
    }
    if (r.dove === 'nota') return apriNota(r.elemento, false);
    if (vistaRef.current === 'testo' && r.dove !== 'attesa') maniglia.current?.mostra(r);
  };
  const risultatiCambiati = useCallback((lista: Risultato[], ora: Risultato | null) => {
    const ids = new Set<Id>();
    for (const r of lista) ids.add(r.dove === 'titolo' ? r.elemento : r.paragrafo ?? r.elemento);
    setTrovatiMappa({ trovati: ids, attuale: ora ? (ora.dove === 'titolo' ? ora.elemento : ora.paragrafo ?? ora.elemento) : null });
  }, []);

  function cambiaVista(v: Vista) {
    if (v !== 'testo') setConcentrazione(false);
    setPassata(null);
    setVista(v);
  }
  /** Apre una scheda del pannello sinistro, o lo chiude se è già quella. Senza scheda: l'ultima. */
  function alternaSinistro(scheda?: SchedaSinistra) {
    setConcentrazione(false);
    setSinistro((s) => (scheda ? (s === scheda ? null : scheda) : s ? null : ultimaSinistra.current));
  }
  function alternaStruttura() {
    if (vista === 'mappa') cambiaMappa({ struttura: !statoMappa.struttura });
    else setPref((p) => ({ ...p, struttura: !p.struttura }));
  }
  function alternaConcentrazione() {
    if (vista !== 'testo') return avvisa('La concentrazione è per la vista Testo: Ctrl+1 per tornarci.');
    setConcentrazione((c) => {
      if (!c) {
        setSinistro(null);
        requestAnimationFrame(() => maniglia.current && (document.querySelector('.editor-branch') as HTMLElement | null)?.focus());
      }
      return !c;
    });
  }
  /** Dall'Indice (o da Ctrl+K): va a un titolo. */
  const vai = (id: Id) => {
    setPassata(null);
    if (vista === 'testo') {
      maniglia.current?.vai(id);
      // Su uno schermo stretto l'indice copre il testo: si chiude.
      if (window.innerWidth < 900) setSinistro(null);
    } else {
      const el = document.querySelector(`.mappa-scorrimento [data-id="${id}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'start' });
    }
  };
  const piega = (id: Id) => {
    if (piegati.has(id)) piegati.delete(id);
    else piegati.add(id);
    pieghe();
    maniglia.current?.ridisegnaPieghe();
  };
  const azioneTesto = (a: AzioneTesto) => () => maniglia.current?.azione(a);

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
          nota: notaRecente(c),
          azione: () => apriRecente(c),
        })),
      ]
    : [];

  /** Il documento e le sue immagini in un file solo. */
  const esportaPacchetto = async () => {
    const d = nucleo.leggi();
    const nome = pacchetto.nomeBase(postoRef.current?.nome ?? nomeFile(titoloDocumento(d)));
    const tipo = { descrizione: 'Pacchetto (documento e immagini)', mime: 'application/zip', estensione: 'zip' };
    const dove = await archivio.scegliDoveEsportare(nome + '.zip', tipo);
    if (dove === null) return;
    const usate = immaginiDelDocumento(d);
    // Un'immagine fuori dalla cartella del documento ("../foto/a.jpg") nel pacchetto sta con le altre.
    const nuovi = new Map<string, string>();
    for (const p of usate)
      if (p.startsWith('../')) {
        const n = 'immagini/' + p.split('/').pop();
        nuovi.set(p, usate.includes(n) || [...nuovi.values()].includes(n) ? n.replace(/(\.[^.]*)?$/, `-${nuovi.size + 2}$1`) : n);
      }
    const dentro: pacchetto.ImmagineDelPacchetto[] = [];
    for (const p of usate) {
      const b = await immagini.leggi(p);
      if (b) dentro.push({ percorso: nuovi.get(p) ?? p, dati: new Uint8Array(await b.arrayBuffer()) });
    }
    try {
      const r = await archivio.scriviEsportato(dove, nome + '.zip', tipo, pacchetto.crea(nome, scriviMarkdown(nuovi.size ? conPercorsi(d, nuovi) : d), dentro));
      const mancano = usate.length - dentro.length;
      avvisa(`${r.modo === 'diretto' ? 'Salvato' : 'Scaricato'} «${r.nome}»${dentro.length ? (dentro.length === 1 ? ', con 1 immagine' : `, con ${dentro.length} immagini`) : ''}.${mancano ? (mancano === 1 ? ' Un’immagine non si trova e non c’è.' : ` ${mancano} immagini non si trovano e non ci sono.`) : ''}`);
    } catch {
      avvisa('Il pacchetto non si è potuto scrivere: controlla lo spazio libero, o scegli un’altra cartella.');
    }
  };

  /** Il formato dell'ultima esportazione, se ce n'è stata una: «Esporta di nuovo in Word». */
  const esportatoIn = useMemo(() => {
    const i = leggiImpostazioni(doc.intestazione);
    return i.salvate ? FORMATI[i.formato].nome : null;
  }, [doc.intestazione]);
  const voci: (VoceMenu | TitoloMenu | '-')[] = [
    { etichetta: 'Nuovo', azione: nuovo },
    { etichetta: 'Apri…', scorciatoia: 'Ctrl+O', azione: apri },
    { etichetta: 'Libreria', scorciatoia: 'Ctrl+Maiusc+\\', azione: () => sinistro !== 'libreria' && alternaSinistro('libreria') },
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
    { etichetta: 'Esporta…', scorciatoia: 'Ctrl+Maiusc+E', azione: () => setEsporta({ subito: false }) },
    ...(esportatoIn ? [{ etichetta: `Esporta di nuovo in ${esportatoIn}`, nota: 'con le stesse scelte', azione: () => setEsporta({ subito: true }) }] : []),
    { etichetta: 'Esporta pacchetto (.zip)', nota: 'il documento con le sue immagini', azione: esportaPacchetto },
    { etichetta: 'Cronologia delle versioni', scorciatoia: 'Ctrl+Alt+H', azione: () => destro !== 'cronologia' && alternaDestro('cronologia') },
    '-',
    { etichetta: 'Apri il documento d’esempio', azione: apriEsempio },
  ];

  const cambiaAspetto = useCallback((a: Partial<Aspetto>) => setPref((p) => ({ ...p, aspetto: { ...p.aspetto, ...a } })), []);

  /** Le voci dell'elenco dei comandi: si costruiscono solo quando l'elenco è aperto. */
  const vociComandi = (): VoceComando[] => {
    const v: VoceComando[] = [];
    const add = (gruppo: string, x: Omit<VoceComando, 'gruppo' | 'id'> & { id?: string }) => v.push({ id: x.id ?? gruppo + ':' + x.nome, gruppo, ...x });
    const D = 'Documento';
    add(D, { nome: 'Nuovo documento', fa: nuovo, parole: 'crea vuoto' });
    add(D, { nome: 'Apri…', tasti: 'Ctrl+O', fa: apri, parole: 'file carica' });
    add(D, { nome: 'Salva', tasti: 'Ctrl+S', fa: () => salva(false), parole: 'file' });
    add(D, { nome: 'Salva con nome…', tasti: 'Ctrl+Maiusc+S', fa: () => salva(true), parole: 'file copia' });
    add(D, { nome: 'Salvataggio automatico', acceso: pref.autosalva, fa: () => (voci.find((x) => x !== '-' && 'etichetta' in x && x.etichetta === 'Salvataggio automatico') as VoceMenu).azione!(), parole: 'autosalva' });
    add(D, { nome: 'Esporta…', tasti: 'Ctrl+Maiusc+E', fa: () => setEsporta({ subito: false }), parole: 'pdf stampa docx odt word' });
    if (esportatoIn) add(D, { id: 'Documento:Esporta di nuovo', nome: `Esporta di nuovo in ${esportatoIn}`, fa: () => setEsporta({ subito: true }), parole: 'pdf word odt stampa ripeti' });
    add(D, { nome: 'Esporta pacchetto (.zip)', fa: esportaPacchetto, parole: 'zip immagini spedire archivio copia' });
    add(D, { nome: 'Cronologia delle versioni', tasti: 'Ctrl+Alt+H', acceso: destro === 'cronologia', fa: () => alternaDestro('cronologia'), parole: 'storia versioni passate ripristina recupera differenze' });
    add(D, { nome: 'Cerca nel documento', tasti: 'Ctrl+F', fa: () => apriRicerca(false), parole: 'trova parola' });
    add(D, { nome: 'Cerca e sostituisci', tasti: 'Ctrl+H', fa: () => apriRicerca(true), parole: 'trova cambia rimpiazza' });
    add(D, { nome: 'Apri il documento d’esempio', fa: apriEsempio });
    for (const c of altri) add(D, { id: 'recente:' + c.chiave, nome: 'Apri recente: ' + c.nome.replace(/\.(md|markdown|txt)$/i, ''), fa: () => apriRecente(c) });

    const V = 'Viste e pannelli';
    add(V, { nome: 'Vista Testo', tasti: 'Ctrl+1', acceso: vista === 'testo', fa: () => cambiaVista('testo') });
    add(V, { nome: 'Vista Mappa', tasti: 'Ctrl+2', acceso: vista === 'mappa', fa: () => cambiaVista('mappa') });
    add(V, { nome: 'Vista Slide', arriva: 'fase 4', parole: 'presentazione' });
    add(V, { nome: 'Indice', tasti: 'Ctrl+\\', acceso: indice, fa: () => alternaSinistro('indice'), parole: 'capitoli titoli pannello sommario' });
    add(V, { nome: 'Libreria (i documenti di una cartella)', tasti: 'Ctrl+Maiusc+\\', acceso: sinistro === 'libreria', fa: () => alternaSinistro('libreria'), parole: 'cartella file documenti progetti pannello' });
    add(V, { nome: 'Note (pannello a destra)', tasti: 'Ctrl+Alt+N', acceso: destro === 'note', fa: () => alternaDestro('note'), parole: 'note piè di pagina chiusura pannello' });
    add(V, { nome: 'Fonti e bibliografia (pannello a destra)', tasti: 'Ctrl+Alt+B', acceso: destro === 'fonti', fa: () => alternaDestro('fonti'), parole: 'fonti bibliografia citazioni riferimenti doi bib zotero' });
    add(V, { nome: vista === 'mappa' ? 'Numeri dei paragrafi §' : 'Struttura § (numeri e segni del markdown)', tasti: 'Ctrl+Alt+S', acceso: vista === 'mappa' ? statoMappa.struttura : pref.struttura, fa: alternaStruttura, parole: 'paragrafo numeri markdown tecnica' });
    if (vista === 'testo') {
      add(V, { nome: 'Monospazio nella Struttura', acceso: pref.mono, fa: () => setPref((p) => ({ ...p, mono: !p.mono, struttura: !p.mono ? true : p.struttura })), parole: 'mono codice carattere' });
      add(V, { nome: 'Concentrazione', tasti: 'Ctrl+Maiusc+F', acceso: concentrazione, fa: alternaConcentrazione, parole: 'focus scrivi silenzio' });
    }
    add(V, { nome: 'Elenco dei comandi', tasti: 'Ctrl+K', parole: 'aiuto scorciatoie' , fa: () => setComandi(true) });

    if (vista === 'testo') {
      const S = 'Scrittura';
      add(S, { nome: 'Annulla', tasti: 'Ctrl+Z', fa: azioneTesto('annulla') });
      add(S, { nome: 'Ripeti', tasti: 'Ctrl+Y', fa: azioneTesto('ripeti') });
      add(S, { nome: 'Grassetto', tasti: 'Ctrl+B', fa: azioneTesto('grassetto') });
      add(S, { nome: 'Corsivo', tasti: 'Ctrl+I', fa: azioneTesto('corsivo') });
      add(S, { nome: 'Barrato', tasti: 'Ctrl+Maiusc+X', fa: azioneTesto('barrato') });
      add(S, { nome: 'Monospazio nella frase (codice)', tasti: 'Ctrl+E', fa: azioneTesto('codice-in-linea') });
      add(S, { nome: 'Link…', fa: azioneTesto('link'), parole: 'collegamento indirizzo' });
      add(S, { nome: 'Nota nel punto dove scrivi', tasti: 'Ctrl+Alt+F', fa: azioneTesto('nota'), parole: 'nota piè di pagina chiusura richiamo' });
      add(S, { nome: 'Immagine…', tasti: 'Ctrl+Alt+I', fa: azioneTesto('immagine'), parole: 'foto figura inserisci disegno' });
      add(S, { nome: 'Paragrafo normale', tasti: 'Ctrl+Alt+0', fa: azioneTesto('paragrafo') });
      add(S, { nome: 'Titolo 1', tasti: 'Ctrl+Alt+1', fa: azioneTesto('titolo-1'), parole: 'capitolo' });
      add(S, { nome: 'Titolo 2', tasti: 'Ctrl+Alt+2', fa: azioneTesto('titolo-2'), parole: 'sezione' });
      add(S, { nome: 'Titolo 3', tasti: 'Ctrl+Alt+3', fa: azioneTesto('titolo-3') });
      add(S, { nome: 'Elenco puntato', tasti: 'Ctrl+Maiusc+8', fa: azioneTesto('elenco'), parole: 'lista punti' });
      add(S, { nome: 'Elenco numerato', tasti: 'Ctrl+Maiusc+7', fa: azioneTesto('elenco-numerato'), parole: 'lista' });
      add(S, { nome: 'Citazione', tasti: 'Ctrl+Maiusc+9', fa: azioneTesto('citazione') });
      add(S, { nome: 'Blocco di codice (tutto il paragrafo)', tasti: 'Ctrl+Alt+C', fa: azioneTesto('codice'), parole: 'monospazio' });
      add(S, { nome: 'Richiudi tutte le sezioni', fa: azioneTesto('chiudi-sezioni'), parole: 'piega titoli' });
      add(S, { nome: 'Riapri tutte le sezioni', fa: azioneTesto('apri-sezioni'), parole: 'apri titoli' });
      const R = 'Righe e alternative';
      add(R, { nome: 'Nuova alternativa a questo paragrafo', fa: azioneTesto('alternativa'), parole: 'ramo versione' });
      add(R, { nome: 'Guarda l’alternativa a sinistra', tasti: 'Alt+←', fa: azioneTesto('guarda-sinistra'), parole: 'scorri ramo anteprima' });
      add(R, { nome: 'Guarda l’alternativa a destra', tasti: 'Alt+→', fa: azioneTesto('guarda-destra'), parole: 'scorri ramo anteprima' });
      add(R, { nome: 'Manda il centro a sinistra', tasti: 'Alt+Maiusc+←', fa: azioneTesto('manda-sinistra'), parole: 'ramo sposta' });
      add(R, { nome: 'Manda il centro a destra', tasti: 'Alt+Maiusc+→', fa: azioneTesto('manda-destra'), parole: 'ramo sposta' });
    } else {
      const M = 'Mappa';
      add(M, { nome: 'Ingrandisci', tasti: 'Ctrl++', fa: () => cambiaMappa({ zoom: zoomVicino(statoMappa.zoom, 1), panX: 0 }), parole: 'zoom' });
      add(M, { nome: 'Riduci', tasti: 'Ctrl+−', fa: () => cambiaMappa({ zoom: zoomVicino(statoMappa.zoom, -1), panX: 0 }), parole: 'zoom' });
      add(M, { nome: 'Vedi tutto', tasti: 'Ctrl+0', fa: () => cambiaMappa({ zoom: ZOOM[0], panX: 0 }), parole: 'zoom intero' });
      add(M, { nome: 'Torna al tronco', tasti: 'Home', fa: () => cambiaMappa({ panX: 0 }) });
      add(M, { nome: 'Colonna In attesa', acceso: statoMappa.attesa, fa: () => cambiaMappa({ attesa: !statoMappa.attesa }), parole: 'pannello destra' });
      add(M, { nome: 'Annulla', tasti: 'Ctrl+Z', fa: () => nucleo.annulla('mappa') });
      add(M, { nome: 'Ripeti', tasti: 'Ctrl+Y', fa: () => nucleo.ripeti('mappa') });
    }

    const A = 'Aspetto';
    for (const t of Object.keys(TEMI) as NomeTema[]) add(A, { nome: 'Tema ' + NOMI_TEMI[t].toLowerCase(), acceso: pref.aspetto.tema === t, fa: () => cambiaAspetto({ tema: t }), parole: 'colori' });
    add(A, { nome: 'Carattere serif', acceso: pref.aspetto.faccia === 'serif', fa: () => cambiaAspetto({ faccia: 'serif' }), parole: 'font garamond' });
    add(A, { nome: 'Carattere sans', acceso: pref.aspetto.faccia === 'sans', fa: () => cambiaAspetto({ faccia: 'sans' }), parole: 'font' });
    add(A, { nome: 'Foglio', acceso: pref.aspetto.foglio, fa: () => cambiaAspetto({ foglio: !pref.aspetto.foglio }), parole: 'pagina' });

    for (const c of indiceCapitoli(nucleo.leggi().corpo)) add('Vai al capitolo', { id: 'vai:' + c.id, nome: (c.numero ? c.numero + ' ' : '') + (c.testo || 'Titolo vuoto'), fa: () => vai(c.id), parole: 'titolo vai' });
    return v;
  };

  // File trascinati sulla pagina: un documento o un pacchetto si apre; un'immagine va nel testo
  // (nella Mappa, fra i paragrafi In attesa: da lì si trascina dove serve).
  const conFile = (e: DragEvent) => e.dataTransfer.types.includes('Files') && !esporta;
  const lasciati = async (e: DragEvent) => {
    if (!conFile(e) || e.defaultPrevented) return;
    e.preventDefault();
    const voci = [...e.dataTransfer.items].filter((x) => x.kind === 'file');
    const file = [...e.dataTransfer.files];
    const foto = file.filter(immagini.eImmagine);
    if (foto.length && !passata) {
      if (vista === 'testo') return maniglia.current?.lasciaImmagini(foto, e.clientY);
      for (const f of foto) {
        try {
          const testo = scriviImmagine(await immagini.aggiungi(f, f.name));
          nucleo.esegui({ nome: 'RecuperaComeRamo', paragrafo: { id: '', tipo: 'immagine', testo }, riga: null }, 'mappa');
          cambiaMappa({ attesa: true });
        } catch (x: any) {
          avvisa(x?.message ?? String(x));
        }
      }
      return;
    }
    const aperto = voci[0] && (await archivio.apriTrascinato(voci[0]));
    if (!aperto) return avvisa('Qui si possono lasciare documenti .md, pacchetti .zip e immagini.');
    if (await puoiLasciare()) await caricaAperto(aperto);
  };

  return (
    <div onDragOver={(e) => conFile(e) && e.preventDefault()} onDrop={lasciati} className={`app vista-${vista}${scrivendo ? ' scrivendo' : ''}${pref.struttura ? ' struttura' : ''}${pref.mono ? ' mono' : ''}${concentrazione ? ' concentrazione' : ''}`}>
      <Testata titolo={titolo} stato={parolaStato} spiegaStato={spiegaStato} voci={voci} />
      <main className={'area' + (sinistro ? ' con-indice' : '') + (ricerca ? ' con-ricerca' : '') + (destro ? ' con-note' : '')}>
        <div className="scorrimento" inert={!!passata}>
          {vista === 'testo' ? <VistaTesto key={versione} nucleo={nucleo} avvisa={avvisa} misura={misura} piegati={piegati} pieghe={pieghe} titoloQui={setAttuale} maniglia={maniglia} apriNota={apriNota} apriFonte={apriFonte} scegliCartella={posto?.maniglia && cartelle.disponibile() ? accanto.scegli : undefined} /> : <VistaMappa key={versione} nucleo={nucleo} avvisa={avvisa} stato={statoMappa} cambia={cambiaMappa} cerca={ricerca && statoRicerca.testo ? trovatiMappa : null} />}
        </div>
        <div className="sfumatura" aria-hidden="true" />
        {passata && (
          <ConfrontoVersione nucleo={nucleo} versione={passata} avvisa={avvisa} chiudi={tornaAdesso} elenco={() => setDestro('cronologia')} ripristina={(d) => ripristina(passata, d)} />
        )}
        {PROVE && vista === 'mappa' && <MisuraFps />}
        {destro && (
          <PannelloDestro scheda={destro} cambia={setDestro} chiudi={() => alternaDestro(destro)}>
            {destro === 'cronologia' ? (
              <PannelloCronologia documento={chiave.current} giro={giroVersioni} parole={conteggi.parole} aperta={passata?.id ?? null} apri={apriPassata} conservaConNome={conservaConNome} />
            ) : destro === 'note' ? (
              <PannelloNote key={versione} nucleo={nucleo} avvisa={avvisa} apri={notaChiesta} vaiAlRichiamo={vaiAlRichiamo} />
            ) : (
              <SchedaFonti
                key={versione}
                nucleo={nucleo}
                avvisa={avvisa}
                apri={fonteChiesta}
                cita={(codice) => (vistaRef.current === 'testo' ? (maniglia.current?.cita(codice) ?? false) : false)}
                cercaDoi={servizioFonti.cercaDoi}
                scegliBib={servizioFonti.scegliBib}
              />
            )}
          </PannelloDestro>
        )}
        {ricerca && (
          <Ricerca
            key={versione}
            nucleo={nucleo}
            stato={statoRicerca}
            cambia={(s) => setStatoRicerca((x) => ({ ...x, ...s }))}
            evidenzia={(testo, opzioni) => vistaRef.current === 'testo' && maniglia.current?.cerca(testo ? { testo, opzioni, attuale: null } : null)}
            mostra={mostraRisultato}
            risultati={risultatiCambiati}
            chiudi={chiudiRicerca}
            avvisa={avvisa}
            richiamo={richiamo}
          />
        )}
        {sinistro && (
          <PannelloSinistro scheda={sinistro} cambia={setSinistro} chiudi={() => setSinistro(null)}>
            {sinistro === 'indice' ? (
              <PannelloIndice
                key={versione}
                nucleo={nucleo}
                avvisa={avvisa}
                piegati={piegati}
                giroPieghe={giroPieghe}
                piega={piega}
                vai={vai}
                attuale={vista === 'testo' ? attuale : null}
                numeri={vista === 'mappa' ? statoMappa.struttura : pref.struttura}
                chiudi={() => setSinistro(null)}
              />
            ) : (
              <PannelloLibreria
                aperto={posto}
                apri={(d) => apriMio(d.maniglia)}
                creato={(m) => apriMio(m)}
                pronta={accanto.riprova}
                recenti={altri.map((c) => ({ chiave: c.chiave, nome: c.nome.replace(/\.(md|markdown|txt)$/i, ''), nota: notaRecente(c), apri: () => apriRecente(c) }))}
                giro={giroLibreria}
                avvisa={avvisa}
                chiudi={() => setSinistro(null)}
              />
            )}
          </PannelloSinistro>
        )}
      </main>
      {concentrazione && (
        <button className="esci-concentrazione" onClick={() => setConcentrazione(false)}>
          Esci dalla concentrazione · Esc
        </button>
      )}
      {esporta && <FinestraEsporta nucleo={nucleo} nomeFile={posto?.nome} subito={esporta.subito} avvisa={avvisa} chiudi={() => setEsporta(null)} />}
      {comandi && <ElencoComandi voci={vociComandi()} chiudi={() => setComandi(false)} avvisa={avvisa} />}
      <div className="avvisi" role="status">
        {accanto.domanda && (
          <div className="avviso con-azioni">
            <p>
              Salvato «{accanto.domanda.nome}». {accanto.domanda.quante === 1 ? 'La sua immagine è ancora solo nel browser' : `Le sue ${accanto.domanda.quante} immagini sono ancora solo nel browser`}: indica la cartella dove hai salvato il file, e Branch {accanto.domanda.quante === 1 ? 'la' : 'le'} mette lì accanto.
            </p>
            <div className="azioni-avviso">
              <button className="primaria" onClick={accanto.scegli}>
                Scegli la cartella…
              </button>
              <button onClick={accanto.nonOra}>Non ora</button>
            </div>
          </div>
        )}
        {avvisi.map((a) => (
          <div key={a.id} className="avviso">
            {a.testo}
          </div>
        ))}
      </div>
      <Barra
        vista={vista}
        cambiaVista={cambiaVista}
        conteggi={conteggi}
        conteggio={pref.conteggio}
        cambiaConteggio={(c) => setPref((p) => ({ ...p, conteggio: c }))}
        aspetto={pref.aspetto}
        cambiaAspetto={cambiaAspetto}
        mappa={statoMappa}
        cambiaMappa={cambiaMappa}
        indice={!!sinistro}
        cambiaIndice={() => alternaSinistro()}
        note={!!destro && destro !== 'cronologia'}
        cambiaNote={() => alternaDestro()}
        struttura={pref.struttura}
        cambiaStruttura={alternaStruttura}
        mono={pref.mono}
        cambiaMono={() => setPref((p) => ({ ...p, mono: !p.mono }))}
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

const notaRecente = (c: riserva.Copia) => (c.maniglia ? 'file' : 'copia nel browser') + (c.salvata ? '' : ' · modifiche non salvate');

/** Un'immagine scritta dentro la pagina ("data:image/jpeg;base64,…") come dati. */
function daIndirizzo(u: string): Blob {
  const [testa, dati] = u.split(',');
  return new Blob([Uint8Array.from(atob(dati), (c) => c.charCodeAt(0))], { type: testa.slice(5).split(';')[0] });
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
