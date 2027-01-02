// Vista Testo
// Un solo editor Tiptap per tutto il documento, guidato dal nucleo:
// - la battitura diventa il comando ScriviTesto (una riga alla volta);
// - Invio, ⌫ a inizio riga, ‹ ›, + diventano comandi del nucleo;
// - quando il nucleo cambia per altri motivi (annulla, mappa, scorrimento) la vista
//   ridisegna solo le righe cambiate.
// La vista non tiene una sua copia del documento né un suo annulla.

import { useEffect, useRef, type MutableRefObject } from 'react';
import { Editor, Extension } from '@tiptap/core';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Code from '@tiptap/extension-code';
import Strike from '@tiptap/extension-strike';
import { TextSelection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Avviso, Lato, Nucleo } from '../../nucleo/comandi';
import type { Elemento, Id, Paragrafo, Riga } from '../../nucleo/modello';
import { convertiBlocco, leggiBlocco, leggiMarkdown, scriviBlocco, type Destinazione, type Forma } from '../../motori/traduttore-md';
import { Collegamento, DA_NUCLEO, DocumentoBranch, SegnoMd, SoloComandi, Titolo, creaRiga, type Anteprima, type AzioniRiga } from './schema';
import { leggiInLinea, nodiInLinea, scriviInLinea } from './inline';
import { NumeriStruttura, PIEGA, RigaAttuale, SegniBlocchi, creaPiegatura } from './decorazioni';
import { BarraFormato, MenuContestuale } from './barra-formato';
import { RICERCA, Ricerca, type Cerca } from './ricerca';
import { creaRichiami } from './note';
import { ridisegnaFigure, scegliFile } from './figura';
import { FONTI_CAMBIATE, creaCitazioni } from './citazioni';
import { leggiFonti, trovaCitazioni, type Fonte } from '../../motori/bibliografia';
import { conDidascalia, leggiNote, nuovaEtichetta, partiImmagine, percorsoImmagine, scriviImmagine, scriviNote, testoVisibile } from '../../motori/traduttore-md';
import * as immagini from '../../servizi/immagini';
import { trovaInTesto, type Risultato } from '../../servizi/ricerca';
import './testo.css';

const TIPI_SEMPLICI = new Set(['testo', 'immagine']);
const TRASFORMABILI = new Set(['tabella', 'elenco', 'citazione', 'immagine']);

/** Il barrato si attiva con Ctrl+Maiusc+X: Ctrl+Maiusc+S è "Salva con nome". */
const Barrato = Strike.extend({
  addKeyboardShortcuts() {
    return { 'Mod-Shift-x': () => this.editor.commands.toggleStrike() };
  },
});

/** Inizio di riga che, seguito da uno spazio, cambia il tipo del paragrafo (come nel markdown). */
const SCORCIATOIE_BLOCCO: Record<string, Destinazione> = { '```': 'codice', '-': 'elenco', '*': 'elenco', '+': 'elenco', '1.': 'elenco-numerato', '1)': 'elenco-numerato', '>': 'citazione', '#': 1, '##': 2, '###': 3 };

/** Le azioni sul punto dove si scrive che si possono chiedere da fuori (elenco dei comandi, Ctrl+K). */
export type AzioneTesto =
  | 'grassetto' | 'corsivo' | 'barrato' | 'codice-in-linea' | 'link'
  | 'paragrafo' | 'titolo-1' | 'titolo-2' | 'titolo-3' | 'elenco' | 'elenco-numerato' | 'citazione' | 'codice'
  | 'alternativa' | 'guarda-sinistra' | 'guarda-destra' | 'manda-sinistra' | 'manda-destra'
  | 'annulla' | 'ripeti' | 'chiudi-sezioni' | 'apri-sezioni' | 'nota' | 'immagine';

/** Ciò che il guscio può chiedere alla vista Testo. */
export interface ManigliaTesto {
  /** Porta il cursore all'inizio di un titolo o di una riga, aprendo le sezioni che lo nascondono. */
  vai(id: Id): void;
  /** Le sezioni chiuse sono cambiate da fuori (dall'Indice): ridisegna. */
  ridisegnaPieghe(): void;
  azione(a: AzioneTesto): void;
  /** Ricerca aperta (o chiusa, con null): evidenzia i punti trovati. */
  cerca(c: Cerca | null): void;
  /** Porta in vista un risultato della ricerca (apre l'alternativa, se è lì). */
  mostra(r: Risultato): void;
  /** Porta il cursore subito dopo il richiamo di una nota. */
  vaiAlRichiamo(etichetta: string): boolean;
  /** Immagini lasciate cadere sulla pagina: dove, in altezza (o dove si scrive, senza y). */
  lasciaImmagini(file: File[], y?: number): void;
  /** Cita una fonte dove si scrive (accanto a una citazione c'è già: la si allunga). */
  cita(codice: string): boolean;
}

export interface PropsVistaTesto {
  nucleo: Nucleo;
  avvisa: (messaggio: string) => void;
  misura?: (ms: number) => void;
  /** Titoli chiusi: stato della vista, condiviso con l'Indice. */
  piegati: Set<Id>;
  /** Avvisa che i titoli chiusi sono cambiati da qui. */
  pieghe?: () => void;
  /** Il titolo del capitolo dove sta il cursore (null = prima di ogni titolo). */
  titoloQui?: (id: Id | null) => void;
  maniglia?: MutableRefObject<ManigliaTesto | null>;
  /** Apri una nota nel pannello Note (nuova = appena creata, il cursore va lì). */
  apriNota?: (etichetta: string, nuova: boolean) => void;
  /** Apri una fonte nel pannello Fonti. */
  apriFonte?: (codice: string) => void;
  /** Indica la cartella del documento, dove stanno le immagini che mancano (assente = qui non si può). */
  scegliCartella?: () => void;
}

export function VistaTesto({ nucleo, avvisa, misura, piegati, pieghe, titoloQui, maniglia, apriNota, apriFonte, scegliCartella }: PropsVistaTesto) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef({ avvisa, misura, pieghe, titoloQui, apriNota, apriFonte, scegliCartella });
  cb.current = { avvisa, misura, pieghe, titoloQui, apriNota, apriFonte, scegliCartella };
  useEffect(() => {
    const c = new ControlloreTesto(ref.current!, nucleo, (m) => cb.current.avvisa(m), (ms) => cb.current.misura?.(ms), piegati, () => cb.current.pieghe?.(), (id) => cb.current.titoloQui?.(id), (e, n) => cb.current.apriNota?.(e, n), (k) => cb.current.apriFonte?.(k), () => cb.current.scegliCartella ?? null);
    (window as any).__branchEditor = c.editor;
    if (maniglia) maniglia.current = c;
    return () => {
      if (maniglia?.current === c) maniglia.current = null;
      c.distruggi();
    };
  }, [nucleo, piegati]);
  return <div className="foglio" ref={ref} />;
}

class ControlloreTesto implements ManigliaTesto {
  editor: Editor;
  /** Anteprima affiancata: stato della vista, non del documento (non si salva, non si annulla). */
  private anteprime = new Map<Id, Lato>();
  /** Quale alternativa mostrare accanto, quando non è la più vicina al centro (dalla ricerca). */
  private scelte = new Map<Id, Id>();
  private cercaOra: Cerca | null = null;
  /** Le fonti del documento, per comporre le citazioni nel foglio. */
  private fonti: Map<string, Fonte>;
  private smettiFonti: () => void = () => {};
  private smettiImmagini: () => void = () => {};
  private smetti: () => void;
  private inizioBattuta = 0;
  private barra: BarraFormato;
  private ultimoTitolo: Id | null | undefined = undefined;
  private menu: MenuContestuale;

  constructor(
    el: HTMLElement,
    private nucleo: Nucleo,
    private avvisa: (m: string) => void,
    private misura: (ms: number) => void,
    /** Titoli chiusi (stato della vista, condiviso con l'Indice). */
    private piegati: Set<Id>,
    private pieghe: () => void,
    private titoloQui: (id: Id | null) => void,
    private apriNota: (etichetta: string, nuova: boolean) => void,
    private apriFonte: (codice: string) => void,
    private scegliCartella: () => (() => void) | null,
  ) {
    this.fonti = new Map(leggiFonti(nucleo.leggi().intestazione).map((f) => [f.id, f]));
    const azioni: AzioniRiga = {
      freccia: (riga, lato) => this.freccia(riga, lato),
      aggiungi: (riga, lato) => {
        const e = this.esegui({ nome: 'AggiungiAlternativa', riga, lato }, 'testo-margine');
        if (e) {
          this.anteprime.set(riga, lato);
          this.aggiornaAttributi(new Set([riga]));
          requestAnimationFrame(() => (this.editor.view.dom.querySelector(`.riga[data-id="${riga}"] .anteprima:not([hidden]) textarea`) as HTMLTextAreaElement | null)?.focus());
        }
      },
      chiudiAnteprima: (riga) => {
        this.anteprime.delete(riga);
        this.aggiornaAttributi(new Set([riga]));
        this.editor.commands.focus();
      },
      portaAlCentro: (riga, paragrafo) => {
        this.anteprime.delete(riga);
        this.esegui({ nome: 'PortaAlCentro', riga, paragrafo }, 'testo-margine');
      },
      elimina: (riga, paragrafo) => {
        this.nucleo.chiudiPasso();
        if (this.esegui({ nome: 'EliminaParagrafo', riga, paragrafo }, 'testo-margine')) {
          this.anteprime.delete(riga);
          this.aggiornaAttributi(new Set([riga]));
          this.editor.commands.focus();
        }
      },
      scriviAlternativa: (riga, paragrafo, testo) => {
        const p = this.paragrafo(riga, paragrafo);
        const figura = p?.tipo === 'immagine' ? partiImmagine(p.testo) : null;
        this.esegui({ nome: 'ScriviTesto', riga, paragrafo, testo: figura ? conDidascalia(figura, testo) : testo.replace(/\n{2,}/g, '\n') }, 'testo-anteprima');
      },
      immagine: (riga, paragrafo, file) => void this.mettiImmagine(riga, paragrafo, file),
      togliImmagine: (riga) => this.togliImmagine(riga),
      trovaImmagine: (src) => void this.trovaImmagine(src),
      cartella: () => this.scegliCartella(),
      scriviDidascalia: (riga) => {
        this.vaiA(riga, false);
        this.editor.view.focus();
      },
      elenco: (riga) => {
        const r = this.nucleo.leggi().corpo.find((e) => e.id === riga) as Riga;
        const voce = (p: Paragrafo, centro: boolean) => ({ id: p.id, centro, estratto: (p.tipo === 'immagine' ? 'Immagine: ' + testoVisibile(p.testo, p.tipo).testo : p.testo).replace(/\s+/g, ' ').slice(0, 90) || '(vuoto)' });
        return [...r.sinistra.map((p) => voce(p, false)), ...(r.centro ? [voce(r.centro, true)] : [{ id: '', centro: true, estratto: '(centro vuoto)' }]), ...r.destra.map((p) => voce(p, false))];
      },
    };

    const tasti = Extension.create({
      name: 'tastiBranch',
      priority: 1000,
      addKeyboardShortcuts: () => ({
        Enter: () => this.invio(),
        // Una didascalia è una riga sola: Maiusc+Invio fa come Invio.
        'Shift-Enter': () => (this.rigaCorrente()?.node.attrs.figura ? this.invio() : this.editor.commands.insertContent({ type: 'text', text: '\n' })),
        'Mod-Enter': () => this.invio(true),
        Backspace: () => this.cancellaIndietro(),
        Delete: () => this.cancellaAvanti(),
        'Mod-z': () => (this.nucleo.annulla('testo-annulla'), true),
        'Mod-Shift-z': () => (this.nucleo.ripeti('testo-annulla'), true),
        'Mod-y': () => (this.nucleo.ripeti('testo-annulla'), true),
        'Alt-ArrowLeft': () => this.frecciaQui('sinistra'),
        'Alt-ArrowRight': () => this.frecciaQui('destra'),
        'Alt-Shift-ArrowLeft': () => this.mandaDiLatoQui('sinistra'),
        'Alt-Shift-ArrowRight': () => this.mandaDiLatoQui('destra'),
        'Mod-Alt-0': () => this.cambiaTipoQui('testo'),
        'Mod-Alt-1': () => this.cambiaTipoQui(1),
        'Mod-Alt-2': () => this.cambiaTipoQui(2),
        'Mod-Alt-3': () => this.cambiaTipoQui(3),
        'Mod-Alt-c': () => this.cambiaTipoQui('codice'),
        ArrowDown: () => this.giuInFondo(),
        ArrowUp: () => this.suInCima(),
        Tab: () => this.rientro(1),
        'Shift-Tab': () => this.rientro(-1),
        'Mod-Shift-7': () => this.cambiaTipoQui('elenco-numerato'),
        'Mod-Shift-8': () => this.cambiaTipoQui('elenco'),
        'Mod-Shift-9': () => this.cambiaTipoQui('citazione'),
        'Mod-Alt-f': () => (this.inserisciNota(), true),
        'Mod-Alt-i': () => (void this.inserisciImmagini(), true),
        Escape: () => {
          const id = this.rigaCorrente()?.node.attrs.id;
          if (id && this.anteprime.has(id)) {
            this.anteprime.delete(id);
            this.aggiornaAttributi(new Set([id]));
          }
          return true;
        },
      }),
    });

    this.editor = new Editor({
      element: el,
      extensions: [
        DocumentoBranch,
        Text,
        Bold,
        Italic,
        Barrato,
        Code,
        Collegamento,
        SegnoMd,
        Titolo,
        creaRiga(azioni),
        SoloComandi,
        SegniBlocchi,
        NumeriStruttura,
        RigaAttuale,
        creaPiegatura(this.piegati, (id) => this.piega(id)),
        Ricerca,
        creaRichiami((e) => this.apriNota(e, true)).extend({ priority: 1001 }),
        creaCitazioni(() => this.fonti, (k) => this.apriFonte(k)).extend({ priority: 1001 }),
        tasti,
      ],
      content: this.jsonDocumento(),
      editorProps: {
        attributes: { spellcheck: 'true', class: 'editor-branch' },
        handlePaste: (view, e) => {
          const t = e.clipboardData?.getData('text/plain');
          if (t == null) return false;
          // Un'immagine copiata (una schermata, una foto). Se c'è anche del testo, come da Word, vince il testo.
          const file = t ? [] : [...(e.clipboardData?.files ?? [])].filter(immagini.eImmagine);
          if (file.length) {
            void this.inserisciImmagini(file);
            return true;
          }
          return this.incolla(t.replace(/\r/g, ''));
        },
        handleDrop: (_view, e) => {
          const tutti = [...(e.dataTransfer?.files ?? [])];
          const file = tutti.filter(immagini.eImmagine);
          if (!file.length) return false;
          e.preventDefault();
          this.lasciaImmagini(file, e.clientY);
          return true;
        },
        handleTextInput: (_view, _from, _to, testo) => {
          // Scrivere sopra una selezione che attraversa più paragrafi: prima si cancella il tratto.
          if (this.cancellaSelezioneLunga()) {
            this.editor.view.dispatch(this.editor.state.tr.insertText(testo));
            return true;
          }
          return testo === ' ' ? this.scorciatoiaBlocco() : false;
        },
        handleDOMEvents: {
          cut: (view, e) => {
            const { from, to, $from, $to } = view.state.selection;
            if ($from.depth >= 1 && $to.depth >= 1 && $from.index(0) === $to.index(0)) return false;
            e.preventDefault();
            e.clipboardData?.setData('text/plain', view.state.doc.textBetween(from, to, '\n\n'));
            this.cancellaSelezioneLunga();
            return true;
          },
        },
        handleClick: (_view, _pos, e) => {
          // Ctrl+clic (⌘+clic) su un link lo apre in un'altra scheda.
          const a = (e.target as HTMLElement).closest?.('a.collegamento') as HTMLElement | null;
          if (a && (e.ctrlKey || e.metaKey) && a.dataset.href) {
            window.open(a.dataset.href, '_blank', 'noopener');
            return true;
          }
          return false;
        },
      },
    });
    this.barra = new BarraFormato(this.editor, el, {
      tipo: (v) => this.cambiaTipoQui(v),
      tipoAttuale: () => this.tipoQui(),
      avvisa: (m) => this.avvisa(m),
    });
    this.menu = new MenuContestuale(this.editor, el, {
      tipo: (v) => this.cambiaTipoQui(v),
      tipoAttuale: () => this.tipoQui(),
      avvisa: (m) => this.avvisa(m),
      link: () => this.barra.apriLink(),
      alternativa: () => {
        const r = this.rigaCorrente();
        if (r?.node.type.name === 'riga') azioni.aggiungi(r.node.attrs.id, 'destra');
      },
      nota: () => this.inserisciNota(),
      immagine: () => void this.inserisciImmagini(),
      figura: () => {
        const r = this.rigaCorrente();
        return r?.node.attrs.figura ? { cambia: () => azioni.immagine(r.node.attrs.id, null), togli: () => this.togliImmagine(r.node.attrs.id) } : null;
      },
    });

    this.editor.view.dom.addEventListener('keydown', () => (this.inizioBattuta = performance.now()), true);
    this.editor.view.dom.addEventListener('mousedown', () => this.nucleo.chiudiPasso(), true);
    this.editor.on('transaction', ({ transaction }) => {
      if (!transaction.docChanged || transaction.getMeta(DA_NUCLEO)) return;
      this.daEditorANucleo(transaction.before, transaction.doc);
    });
    this.smetti = this.nucleo.ascolta((a) => this.daNucleoAEditor(a));
    this.smettiImmagini = immagini.ascolta(() => this.editor.isDestroyed || ridisegnaFigure(this.editor.view.dom));
    // Fonti cambiate (aggiunte, corrette, tolte): le citazioni nel foglio si ricompongono.
    this.smettiFonti = this.nucleo.ascolta((a) => {
      if (a.dopo.intestazione === a.prima.intestazione || this.editor.isDestroyed) return;
      this.fonti = new Map(leggiFonti(a.dopo.intestazione).map((f) => [f.id, f]));
      this.editor.view.dispatch(this.editor.state.tr.setMeta(FONTI_CAMBIATE, true).setMeta(DA_NUCLEO, true));
    });
    this.editor.on('selectionUpdate', () => this.segnalaTitolo());
    this.editor.on('transaction', ({ transaction }) => transaction.docChanged && this.segnalaTitolo());
    // Si può scrivere subito, senza cliccare: cursore all'inizio del documento.
    requestAnimationFrame(() => this.editor.isDestroyed || this.editor.commands.focus('start', { scrollIntoView: false }));
  }

  distruggi() {
    this.smetti();
    this.smettiFonti();
    this.smettiImmagini();
    this.barra.distruggi();
    this.menu.distruggi();
    this.editor.destroy();
  }

  // ---------------------------------------------------------------- titoli richiudibili

  private piega(id: Id) {
    if (this.piegati.has(id)) this.piegati.delete(id);
    else this.piegati.add(id);
    this.ridisegnaPieghe();
    this.pieghe();
  }

  ridisegnaPieghe() {
    if (this.editor.isDestroyed) return;
    this.editor.view.dispatch(this.editor.state.tr.setMeta(PIEGA, true).setMeta(DA_NUCLEO, true));
  }

  /** Dice al guscio in quale capitolo sta il cursore (per l'Indice), solo quando cambia. */
  private segnalaTitolo() {
    const $p = this.editor.state.selection.$head;
    if ($p.depth < 1) return;
    const doc = this.editor.state.doc;
    let id: Id | null = null;
    for (let i = $p.index(0); i >= 0; i--) {
      const n = doc.child(i);
      if (n.type.name === 'titolo') {
        id = n.attrs.id;
        break;
      }
    }
    if (id === this.ultimoTitolo) return;
    this.ultimoTitolo = id;
    this.titoloQui(id);
  }

  // ---------------------------------------------------------------- da fuori (Indice, Ctrl+K)

  vai(id: Id) {
    if (this.editor.isDestroyed) return;
    if (!this.apriSezioniPer(id)) return;
    const doc = this.editor.state.doc;
    doc.forEach((n, off) => {
      if (n.attrs.id !== id) return;
      this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(doc, off + 1)).setMeta(DA_NUCLEO, true));
    });
    this.editor.view.focus();
    const el = this.editor.view.dom.querySelector(`:scope > [data-id="${id}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: 'start' });
  }

  // ---------------------------------------------------------------- note

  /** Mette un richiamo dove si scrive e crea la nota vuota: un solo passo di annulla. */
  inserisciNota() {
    if (this.editor.isDestroyed) return;
    const r = this.rigaCorrente();
    if (!r) return this.avvisa('metti il cursore nel punto del testo dove va la nota');
    if (r.node.attrs.grezzo) return this.avvisa('le tabelle e il codice non possono avere note');
    const d = this.nucleo.leggi();
    const etichetta = nuovaEtichetta(d);
    const { state, view } = this.editor;
    const dove = state.selection.to;
    let ok = false;
    this.nucleo.raggruppa(() => {
      const segno = `[^${etichetta}]`;
      const tr = state.tr.insert(dove, state.schema.text(segno, [state.schema.marks.md.create()]));
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, dove + segno.length)));
      const dopo = this.nucleo.leggi();
      if (dopo === d) return;
      const note = scriviNote(dopo, [...leggiNote(dopo), { etichetta, testo: '', nascosta: false }]);
      ok = this.nucleo.esegui({ nome: 'AggiornaNote', note }, 'testo-nota').ok;
    }, 'InserisciNota');
    if (!ok) return;
    // Il cursore resta subito dopo il richiamo, nel testo; si scrive la nota nel pannello.
    this.vaiAlRichiamo(etichetta);
    this.apriNota(etichetta, true);
  }

  // ---------------------------------------------------------------- immagini

  /** Un paragrafo di una riga, com'è adesso nel nucleo; null = quello al centro. */
  private paragrafo(riga: Id, paragrafo: Id | null): Paragrafo | null {
    const r = this.nucleo.leggi().corpo.find((e) => e.id === riga);
    if (r?.tipo !== 'riga') return null;
    return paragrafo === null ? r.centro : ([...r.sinistra, ...(r.centro ? [r.centro] : []), ...r.destra].find((p) => p.id === paragrafo) ?? null);
  }

  /** Mette i file fra le immagini del documento; quelli che non si possono usare si dicono. */
  private async raccogli(file: File[]): Promise<string[]> {
    const out: string[] = [];
    for (const f of file) {
      try {
        out.push(await immagini.aggiungi(f, f.name));
      } catch (e: any) {
        this.avvisa(e?.message ?? String(e));
      }
    }
    return out;
  }

  /**
   * Immagini nuove dopo un elemento (null = in cima), o dove si scrive: ognuna è un paragrafo suo.
   * Un paragrafo vuoto diventa l'immagine. Un solo passo di annulla.
   */
  async inserisciImmagini(file?: File[], dopo?: Id | null) {
    const qui = dopo === undefined ? (this.rigaCorrente()?.node.attrs.id ?? null) : dopo;
    const percorsi = await this.raccogli(file ?? (await scegliFile(true)));
    if (!percorsi.length || this.editor.isDestroyed) return;
    const corpo = this.nucleo.leggi().corpo;
    // Mentre si sceglieva il file la riga può essere sparita: allora in fondo.
    const k = qui === null ? -1 : corpo.findIndex((e) => e.id === qui);
    let ultima: Id | null = qui === null ? null : (corpo[k]?.id ?? corpo[corpo.length - 1]?.id ?? null);
    this.nucleo.raggruppa(() => {
      percorsi.forEach((p, n) => {
        const testo = scriviImmagine(p);
        const r = n === 0 ? corpo.find((e) => e.id === ultima) : undefined;
        // Lasciata cadere sotto un paragrafo vuoto, o inserita stando in un paragrafo vuoto: lo riempie.
        if (r?.tipo === 'riga' && !r.centro?.testo) this.esegui({ nome: 'ScriviTesto', riga: r.id, testo, tipo: 'immagine' }, 'testo-immagine');
        else ultima = this.esegui({ nome: 'NuovaRiga', dopo: ultima, testo, tipo: 'immagine' }, 'testo-immagine')?.creato ?? ultima;
      });
    }, 'InserisciImmagine');
    this.vaiA(ultima ?? undefined, false);
    this.editor.view.focus();
  }

  lasciaImmagini(file: File[], y?: number) {
    if (y === undefined) return void this.inserisciImmagini(file);
    // Sopra o sotto il paragrafo dove si lascia cadere, secondo la metà più vicina.
    const figli = [...this.editor.view.dom.children].filter((x) => (x as HTMLElement).dataset.id && (x as HTMLElement).offsetParent) as HTMLElement[];
    const sotto = figli.findIndex((x) => {
      const q = x.getBoundingClientRect();
      return y < (q.top + q.bottom) / 2;
    });
    const dopo = sotto < 0 ? figli[figli.length - 1] : figli[sotto - 1];
    void this.inserisciImmagini(file, dopo?.dataset.id ?? null);
  }

  /** Mette un'immagine in un paragrafo che c'è già (al centro o accanto); la didascalia resta. */
  private async mettiImmagine(riga: Id, paragrafo: Id | null, file?: File[]) {
    const [percorso] = await this.raccogli((file ?? (await scegliFile(false))).slice(0, 1));
    const p = this.paragrafo(riga, paragrafo);
    if (!percorso || !p || this.editor.isDestroyed) return;
    const prima = p.tipo === 'immagine' ? partiImmagine(p.testo) : null;
    this.nucleo.chiudiPasso();
    this.esegui({ nome: 'ScriviTesto', riga, paragrafo: paragrafo ?? undefined, testo: scriviImmagine(percorso, prima?.didascalia ?? ''), tipo: 'immagine' }, 'testo-immagine');
    this.nucleo.chiudiPasso();
  }

  /** L'immagine al centro sparisce; se c'era una didascalia resta come paragrafo. */
  private togliImmagine(riga: Id) {
    const p = this.paragrafo(riga, null);
    const figura = p?.tipo === 'immagine' ? partiImmagine(p.testo) : null;
    if (!figura) return;
    this.nucleo.chiudiPasso();
    this.esegui({ nome: 'ScriviTesto', riga, testo: figura.didascalia, tipo: 'testo' }, 'testo-immagine');
    this.nucleo.chiudiPasso();
    this.vaiA(riga);
    this.editor.view.focus();
  }

  /** Il file di un'immagine che non si trova: il testo non cambia, torna solo il disegno. */
  private async trovaImmagine(src: string) {
    const [f] = await scegliFile(false);
    const percorso = percorsoImmagine(src);
    if (f && percorso && !(await immagini.rimetti(percorso, f))) this.avvisa(`«${f.name}»: il browser non sa mostrare questo formato. Prova con JPG o PNG.`);
  }

  vaiAlRichiamo(etichetta: string): boolean {
    if (this.editor.isDestroyed) return false;
    const doc = this.editor.state.doc;
    const segno = `[^${etichetta}]`;
    let p = -1;
    let id: Id | null = null;
    doc.forEach((n, off) => {
      if (p >= 0) return;
      const k = n.textContent.indexOf(segno);
      if (k >= 0) {
        p = off + 1 + k + segno.length;
        id = n.attrs.id;
      }
    });
    if (p < 0 || !id) return false;
    this.apriSezioniPer(id);
    this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(this.editor.state.doc, p)).setMeta(DA_NUCLEO, true));
    requestAnimationFrame(() => {
      const el = this.editor.view.dom.querySelector(`.richiamo[data-etichetta="${CSS.escape(etichetta)}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'nearest' });
    });
    return true;
  }

  // ---------------------------------------------------------------- citazioni

  cita(codice: string): boolean {
    if (this.editor.isDestroyed) return false;
    const { state, view } = this.editor;
    const { $from, to } = state.selection;
    if ($from.depth < 1) return false;
    if ($from.parent.attrs.grezzo) {
      this.avvisa('le tabelle e il codice non possono avere citazioni');
      return false;
    }
    const k = $from.parentOffset;
    const testo = $from.parent.textContent;
    // Subito dopo (o dentro) una citazione: si aggiunge a quella, "[@a; @b]".
    const vicina = trovaCitazioni(testo).find((c) => c.fine === k || (c.inizio < k && k < c.fine));
    const md = state.schema.marks.md.create();
    let tr;
    if (vicina) {
      if (vicina.voci.some((v) => v.codice === codice)) {
        view.focus();
        return true;
      }
      const dove = $from.start() + vicina.fine - 1;
      tr = state.tr.insert(dove, state.schema.text(`; @${codice}`, [md]));
      tr.setSelection(TextSelection.create(tr.doc, $from.start() + vicina.fine + codice.length + 3));
    } else {
      // Dopo una parola ci va uno spazio prima della parentesi.
      const prima = testo[k - 1];
      const segno = (prima && /[\p{L}\p{N}]/u.test(prima) ? ' ' : '') + `[@${codice}]`;
      tr = state.tr.insert(to, state.schema.text(segno, [md]));
      tr.setSelection(TextSelection.create(tr.doc, to + segno.length));
    }
    this.nucleo.chiudiPasso();
    view.dispatch(tr);
    view.focus();
    return true;
  }

  // ---------------------------------------------------------------- ricerca

  cerca(c: Cerca | null) {
    if (this.editor.isDestroyed) return;
    const prima = this.cercaOra;
    // La stessa ricerca chiesta di nuovo (es. il foglio rinasce) tiene il risultato di adesso.
    if (c && !c.attuale && prima && prima.testo === c.testo && JSON.stringify(prima.opzioni) === JSON.stringify(c.opzioni)) c = { ...c, attuale: prima.attuale };
    if (c && prima && JSON.stringify([prima.testo, prima.opzioni, prima.attuale]) === JSON.stringify([c.testo, c.opzioni, c.attuale])) return;
    this.cercaOra = c && c.testo ? c : null;
    this.editor.view.dispatch(this.editor.state.tr.setMeta(RICERCA, c ?? { testo: '', attuale: null }).setMeta(DA_NUCLEO, true));
    // Le alternative aperte accanto mostrano anche loro i punti trovati.
    const righe = new Set<Id>([...this.anteprime.keys()]);
    if (!c && prima) this.scelte.clear();
    if (righe.size) this.aggiornaAttributi(righe);
  }

  mostra(r: Risultato) {
    if (this.editor.isDestroyed || r.dove === 'attesa') return;
    this.apriSezioniPer(r.elemento);
    const view = this.editor.view;
    if (r.dove === 'alternativa' && r.paragrafo && r.lato) {
      this.cercaOra = this.cercaOra && { ...this.cercaOra, attuale: { id: r.paragrafo, numero: r.numero } };
      this.anteprime.set(r.elemento, r.lato);
      this.scelte.set(r.elemento, r.paragrafo);
      this.aggiornaAttributi(new Set([r.elemento]));
      view.dispatch(view.state.tr.setMeta(RICERCA, { attuale: { id: r.paragrafo, numero: r.numero } }).setMeta(DA_NUCLEO, true));
      requestAnimationFrame(() => {
        const m = view.dom.querySelector(`.riga[data-id="${r.elemento}"] .segni-anteprima mark.attuale`) as HTMLElement | null;
        const el = m ?? (view.dom.querySelector(`.riga[data-id="${r.elemento}"]`) as HTMLElement | null);
        el?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    // Nel foglio: il punto trovato diventa la selezione (Esc nella ricerca torna qui a scrivere).
    const righeAperte = [...this.anteprime.keys()];
    const prima = this.cercaOra?.attuale;
    this.cercaOra = this.cercaOra && { ...this.cercaOra, attuale: { id: r.elemento, numero: r.numero } };
    if (prima && righeAperte.length) this.aggiornaAttributi(new Set(righeAperte));
    const doc = view.state.doc;
    let da = -1;
    let a = -1;
    doc.forEach((n, off) => {
      if (n.attrs.id !== r.elemento) return;
      const punti = this.cercaOra ? trovaInTesto(n.textContent, this.cercaOra.testo, this.cercaOra.opzioni) : [];
      const p = punti[r.numero] ?? punti[0];
      da = off + 1 + (p ? p[0] : 0);
      a = off + 1 + (p ? p[1] : 0);
    });
    if (da < 0) return;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, da, a)).setMeta(RICERCA, { attuale: { id: r.elemento, numero: r.numero } }).setMeta(DA_NUCLEO, true));
    requestAnimationFrame(() => {
      const m = view.dom.querySelector('.trovato.attuale') as HTMLElement | null;
      m?.scrollIntoView({ block: 'center' });
    });
  }

  /** Apre le sezioni chiuse che nascondono un elemento; false se l'elemento non c'è. */
  private apriSezioniPer(id: Id): boolean {
    // Le sezioni chiuse che nascondono il punto si aprono.
    const corpo = this.nucleo.leggi().corpo;
    const k = corpo.findIndex((e) => e.id === id);
    if (k < 0) return false;
    let aperte = false;
    let livello = corpo[k].tipo === 'titolo' ? livelloDi(corpo[k]) : 99;
    for (let i = k - 1; i >= 0 && livello > 1; i--) {
      const e = corpo[i];
      if (e.tipo !== 'titolo') continue;
      const l = livelloDi(e);
      if (l < livello) {
        if (this.piegati.delete(e.id)) aperte = true;
        livello = l;
      }
    }
    if (aperte) {
      this.ridisegnaPieghe();
      this.pieghe();
    }
    return true;
  }

  azione(a: AzioneTesto) {
    if (this.editor.isDestroyed) return;
    const c = () => this.editor.chain().focus();
    switch (a) {
      case 'grassetto': return void c().toggleBold().run();
      case 'corsivo': return void c().toggleItalic().run();
      case 'barrato': return void c().toggleStrike().run();
      case 'codice-in-linea': return void c().toggleCode().run();
      case 'link': return this.barra.apriLink();
      case 'paragrafo': return void this.cambiaTipoQui('testo');
      case 'titolo-1': return void this.cambiaTipoQui(1);
      case 'titolo-2': return void this.cambiaTipoQui(2);
      case 'titolo-3': return void this.cambiaTipoQui(3);
      case 'elenco': return void this.cambiaTipoQui('elenco');
      case 'elenco-numerato': return void this.cambiaTipoQui('elenco-numerato');
      case 'citazione': return void this.cambiaTipoQui('citazione');
      case 'codice': return void this.cambiaTipoQui('codice');
      case 'alternativa': {
        const r = this.rigaCorrente();
        if (r?.node.type.name !== 'riga') return this.avvisa('metti il cursore in un paragrafo (i titoli non hanno alternative)');
        const riga = r.node.attrs.id;
        if (this.esegui({ nome: 'AggiungiAlternativa', riga, lato: 'destra' }, 'testo-margine')) {
          this.anteprime.set(riga, 'destra');
          this.aggiornaAttributi(new Set([riga]));
          requestAnimationFrame(() => (this.editor.view.dom.querySelector(`.riga[data-id="${riga}"] .anteprima:not([hidden]) textarea`) as HTMLTextAreaElement | null)?.focus());
        }
        return;
      }
      case 'guarda-sinistra': return void (this.editor.commands.focus(), this.frecciaQui('sinistra'));
      case 'guarda-destra': return void (this.editor.commands.focus(), this.frecciaQui('destra'));
      case 'manda-sinistra': return void (this.editor.commands.focus(), this.mandaDiLatoQui('sinistra'));
      case 'manda-destra': return void (this.editor.commands.focus(), this.mandaDiLatoQui('destra'));
      case 'nota': return void this.inserisciNota();
      case 'immagine': return void this.inserisciImmagini();
      case 'annulla': return void (this.editor.commands.focus(), this.nucleo.annulla('testo-annulla'));
      case 'ripeti': return void (this.editor.commands.focus(), this.nucleo.ripeti('testo-annulla'));
      case 'chiudi-sezioni':
      case 'apri-sezioni': {
        if (a === 'apri-sezioni') this.piegati.clear();
        else for (const e of this.nucleo.leggi().corpo) if (e.tipo === 'titolo') this.piegati.add(e.id);
        // Il cursore non resta dentro una sezione chiusa: va sul suo titolo.
        this.ridisegnaPieghe();
        this.pieghe();
        if (a === 'chiudi-sezioni' && this.ultimoTitolo) this.vaiSenzaAprire(this.ultimoTitolo);
        else this.editor.commands.focus();
        return;
      }
    }
  }

  private vaiSenzaAprire(id: Id) {
    const doc = this.editor.state.doc;
    let primo: Id | null = null;
    // Il titolo più alto che contiene il punto (gli altri sono nascosti).
    const corpo = this.nucleo.leggi().corpo;
    const k = corpo.findIndex((e) => e.id === id);
    let liv = 99;
    for (let i = k; i >= 0; i--) {
      const e = corpo[i];
      if (e.tipo === 'titolo' && livelloDi(e) < liv) {
        liv = livelloDi(e);
        primo = e.id;
      }
    }
    doc.forEach((n, off) => {
      if (n.attrs.id === primo) this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(doc, off + 1)).scrollIntoView().setMeta(DA_NUCLEO, true));
    });
    this.editor.view.focus();
  }

  // ---------------------------------------------------------------- editor → nucleo

  private daEditorANucleo(prima: PMNode, dopo: PMNode) {
    for (let i = 0; i < dopo.childCount; i++) {
      const n = dopo.child(i);
      if (n === prima.child(i)) continue;
      if (n.type.name === 'titolo') {
        this.esegui({ nome: 'ScriviTitolo', titolo: n.attrs.id, testo: '#'.repeat(n.attrs.livello) + ' ' + scriviInLinea(iter(n)) }, 'testo');
      } else {
        this.esegui({ nome: 'ScriviTesto', riga: n.attrs.id, testo: this.mdRiga(n) }, 'testo');
      }
    }
    if (this.inizioBattuta) {
      const t0 = this.inizioBattuta;
      this.inizioBattuta = 0;
      // Tempo dal tasto al disegno: misurato al fotogramma successivo.
      requestAnimationFrame(() => setTimeout(() => this.misura(performance.now() - t0), 0));
    }
  }

  private mdFigura = (n: PMNode, didascalia: string): string => conDidascalia(n.attrs.figura, didascalia);

  private haAlternative(id: Id): boolean {
    const r = this.nucleo.leggi().corpo.find((e) => e.id === id);
    return r?.tipo === 'riga' && r.sinistra.length + r.destra.length > 0;
  }

  private mdRiga(n: PMNode): string {
    return this.mdTratto(n, 0, n.content.size);
  }

  /** Il markdown di un tratto del contenuto di una riga (da/a: posizioni dentro la riga). */
  private mdTratto(n: PMNode, da: number, a: number): string {
    if (n.attrs.figura) return this.mdFigura(n, scriviInLinea(iter(n.content.cut(da, a))));
    let forma = n.attrs.blocco as Forma | null;
    if (forma?.tipo === 'elenco' && forma.intro && da > 0) forma = { ...forma, intro: false };
    if (forma?.tipo === 'codice') return scriviBlocco(forma, n.textContent.slice(da, a).split('\n'));
    if (n.attrs.grezzo) return n.textContent.slice(da, a);
    if (!forma) return scriviInLinea(iter(n.content.cut(da, a)));
    // Elenco o citazione: ogni riga è una voce, i segni si rimettono qui.
    const testo = n.textContent;
    const voci: string[] = [];
    let i = da;
    for (;;) {
      const j = testo.indexOf('\n', i);
      const fine = j < 0 || j >= a ? a : j;
      voci.push(scriviInLinea(iter(n.content.cut(i, fine))));
      if (fine === a) break;
      i = fine + 1;
    }
    return scriviBlocco(forma, voci);
  }

  private esegui(c: Parameters<Nucleo['esegui']>[0], origine: string) {
    const e = this.nucleo.esegui(c, origine);
    if (!e.ok) {
      this.avvisa(e.motivo);
      return null;
    }
    return e;
  }

  // ---------------------------------------------------------------- nucleo → editor

  private daNucleoAEditor(a: Avviso) {
    if (a.origine === 'testo' && !a.struttura) {
      // Il testo c'è già nell'editor: aggiorna solo i segni nei margini (es. "centro vuoto").
      this.aggiornaAttributi(a.cambiati);
      return;
    }
    const corpo = this.nucleo.leggi().corpo;
    const view = this.editor.view;
    const doc = view.state.doc;
    const tr = view.state.tr;
    tr.setMeta(DA_NUCLEO, true).setMeta('addToHistory', false);

    const pos: number[] = [];
    doc.forEach((_n, off) => pos.push(off));
    pos.push(doc.content.size);

    if (a.struttura) {
      let x = 0;
      while (x < doc.childCount && x < corpo.length && doc.child(x).attrs.id === corpo[x].id && !a.cambiati.has(corpo[x].id)) x++;
      let y = 0;
      while (
        y < doc.childCount - x &&
        y < corpo.length - x &&
        doc.child(doc.childCount - 1 - y).attrs.id === corpo[corpo.length - 1 - y].id &&
        !a.cambiati.has(corpo[corpo.length - 1 - y].id)
      )
        y++;
      const nodi = corpo.slice(x, corpo.length - y).map((e) => this.nodo(e));
      tr.replaceWith(pos[x], pos[doc.childCount - y], nodi);
    } else {
      const indice = new Map<string, number>();
      doc.forEach((n, _o, i) => indice.set(n.attrs.id, i));
      // Dall'ultima alla prima, così le posizioni restano valide.
      const lista = [...a.cambiati].map((id) => indice.get(id)!).filter((i) => i !== undefined).sort((p, q) => q - p);
      for (const i of lista) {
        const el = corpo[i];
        const vecchio = doc.child(i);
        const nuovo = this.nodo(el);
        if (vecchio.content.eq(nuovo.content)) tr.setNodeMarkup(pos[i], undefined, nuovo.attrs);
        else tr.replaceWith(pos[i], pos[i + 1], nuovo);
      }
    }

    // Dopo annulla/ripeti metti il cursore dove è cambiato il testo.
    if (a.tipo !== 'comando' && a.cambiati.size >= 1) {
      const id = [...a.cambiati][0];
      let dove = -1;
      tr.doc.forEach((n, off) => {
        if (n.attrs.id === id) {
          const vecchio = trovaNodo(doc, id);
          const k = vecchio ? primaDifferenza(vecchio.textContent, n.textContent) : n.content.size;
          dove = off + 1 + Math.min(k, n.content.size);
        }
      });
      if (dove >= 0) tr.setSelection(TextSelection.create(tr.doc, dove)).scrollIntoView();
    }
    view.dispatch(tr);
  }

  /** Aggiorna gli attributi delle righe (margini, anteprima) senza toccare il testo. */
  private aggiornaAttributi(ids: Set<string>) {
    const view = this.editor.view;
    const tr = view.state.tr.setMeta(DA_NUCLEO, true).setMeta('addToHistory', false);
    const corpo = this.nucleo.leggi().corpo;
    const mappa = new Map(corpo.map((e) => [e.id, e]));
    let cambiato = false;
    view.state.doc.forEach((n, off) => {
      if (!ids.has(n.attrs.id) || n.type.name !== 'riga') return;
      const el = mappa.get(n.attrs.id);
      if (!el || el.tipo !== 'riga') return;
      const attrs = this.attributiRiga(el);
      if (JSON.stringify(attrs) !== JSON.stringify(n.attrs)) {
        tr.setNodeMarkup(off, undefined, attrs);
        cambiato = true;
      }
    });
    // Chiuso un *corsivo* scritto a mano, quello che segue torna normale: cambiare gli attributi
    // non deve farlo dimenticare.
    if (cambiato) view.dispatch(tr.setStoredMarks(view.state.storedMarks));
  }

  // ---------------------------------------------------------------- costruzione nodi

  private jsonDocumento() {
    return { type: 'doc', content: this.nucleo.leggi().corpo.map((e) => this.nodoJSON(e)) };
  }

  private nodoJSON(e: Elemento): any {
    return this.nodo(e, true);
  }

  private nodo(e: Elemento, json = false): any {
    const schema = this.editor?.schema;
    if (e.tipo === 'titolo') {
      const { livello, testo } = leggiTitolo(e.testo);
      if (json) return { type: 'titolo', attrs: { id: e.id, livello }, content: segmentiJSON(testo) };
      return schema.nodes.titolo.create({ id: e.id, livello }, nodiInLinea(schema, testo, false));
    }
    const attrs = this.attributiRiga(e);
    // Di un'immagine si scrive la didascalia (su una riga sola).
    const testo = attrs.figura ? partiImmagine(e.centro!.testo)!.didascalia.replace(/\s*\n\s*/g, ' ') : (e.centro?.testo ?? '');
    // Elenchi e citazioni semplici: le voci senza segni, una per riga.
    const voci = attrs.blocco ? leggiBlocco(testo)!.voci : null;
    if (voci && attrs.grezzo) {
      const t = voci.join('\n');
      if (json) return { type: 'riga', attrs, content: t ? [{ type: 'text', text: t }] : [] };
      return schema.nodes.riga.create(attrs, t ? [schema.text(t)] : []);
    }
    if (json) {
      if (voci) return { type: 'riga', attrs, content: voci.flatMap((v, k) => [...(k ? [{ type: 'text', text: '\n' }] : []), ...segmentiJSON(v)]) };
      return { type: 'riga', attrs, content: attrs.grezzo ? (testo ? [{ type: 'text', text: testo }] : []) : segmentiJSON(testo) };
    }
    if (voci) return schema.nodes.riga.create(attrs, voci.flatMap((v, k) => [...(k ? [schema.text('\n')] : []), ...nodiInLinea(schema, v, false)]));
    return schema.nodes.riga.create(attrs, nodiInLinea(schema, testo, attrs.grezzo));
  }

  private attributiRiga(r: Riga) {
    let lato = this.anteprime.get(r.id) ?? null;
    if (lato === 'sinistra' && r.sinistra.length === 0) lato = null;
    if (lato === 'destra' && r.destra.length === 0) lato = null;
    if (!lato) this.anteprime.delete(r.id);
    let anteprima: Anteprima | null = null;
    if (lato) {
      const lista = lato === 'sinistra' ? r.sinistra : r.destra;
      const scelta = this.scelte.get(r.id);
      let k = scelta ? lista.findIndex((x) => x.id === scelta) : -1;
      if (k < 0) k = lato === 'sinistra' ? lista.length - 1 : 0;
      const p = lista[k];
      const figura = p.tipo === 'immagine' ? partiImmagine(p.testo) : null;
      anteprima = { lato, id: p.id, testo: figura?.didascalia ?? p.testo, figura: figura?.src ?? null, grezzo: !TIPI_SEMPLICI.has(p.tipo), posizione: lato === 'sinistra' ? k + 1 : r.sinistra.length + 2 + k, totale: r.sinistra.length + r.destra.length + 1 };
      const c = this.cercaOra;
      if (c) {
        // I punti trovati si cercano nel testo come si legge e si segnano nel markdown dell'area.
        const v = testoVisibile(p.testo, p.tipo);
        const da = figura?.da ?? 0;
        anteprima.segni = trovaInTesto(v.testo, c.testo, c.opzioni).map(([x, y]) => [v.mappa[x] - da, v.mappa[y - 1] + 1 - da]);
        if (c.attuale?.id === p.id) anteprima.attuale = c.attuale.numero;
      }
    }
    const c = r.centro;
    const figura = c?.tipo === 'immagine' ? partiImmagine(c.testo) : null;
    let blocco = c && (c.tipo === 'elenco' || c.tipo === 'citazione' || c.tipo === 'codice') ? (leggiBlocco(c.testo)?.forma ?? null) : null;
    // Paragrafo con un elenco attaccato sotto ("frase:\n- uno\n- due").
    if (c && c.tipo === 'testo' && c.testo.includes('\n')) {
      const f = leggiBlocco(c.testo)?.forma;
      if (f?.tipo === 'elenco' && f.intro) blocco = f;
    }
    return {
      id: r.id,
      grezzo: !!c && !TIPI_SEMPLICI.has(c.tipo) && (!blocco || blocco.tipo === 'codice'),
      blocco,
      // Frase + punti (tipo "testo" con un elenco attaccato) è trasformabile come un elenco.
      trasforma: c && TRASFORMABILI.has(c.tipo) ? c.tipo : blocco?.tipo === 'elenco' ? 'elenco' : null,
      trasformato: !!(c && (c.grafico || c.slide)),
      nSx: r.sinistra.length,
      nDx: r.destra.length,
      vuoto: !r.centro,
      tipo: r.centro?.tipo ?? 'testo',
      // Documento nuovo: una sola riga vuota, con l'invito a scrivere.
      unico: this.nucleo.leggi().corpo.length === 1,
      pos: r.sinistra.length + 1,
      tot: r.sinistra.length + r.destra.length + 1,
      anteprima,
      figura: figura && { src: figura.src, prima: figura.prima, dopo: figura.dopo },
    };
  }

  // ---------------------------------------------------------------- gesti

  private rigaCorrente() {
    const { $from } = this.editor.state.selection;
    if ($from.depth < 1) return null;
    return { node: $from.node(1), indice: $from.index(0), offset: $from.parentOffset, $from };
  }

  private freccia(riga: Id, lato: Lato) {
    this.nucleo.chiudiPasso();
    const aperta = this.anteprime.get(riga);
    if (aperta && aperta !== lato) {
      // Confronto aperto, freccia verso il paragrafo al centro: si tiene quello e si chiude.
      this.anteprime.delete(riga);
      this.aggiornaAttributi(new Set([riga]));
      return;
    }
    if (aperta === lato) {
      // Secondo clic: l'alternativa diventa tronco (quella mostrata, anche se scelta dalla ricerca).
      this.anteprime.delete(riga);
      const scelta = this.scelte.get(riga);
      this.scelte.delete(riga);
      if (scelta) this.esegui({ nome: 'PortaAlCentro', riga, paragrafo: scelta }, 'testo-margine');
      else this.esegui({ nome: 'ScorriRiga', riga, lato }, 'testo-margine');
    } else {
      // Primo clic: anteprima affiancata (stato della vista, non un comando).
      this.scelte.delete(riga);
      this.anteprime.set(riga, lato);
      this.aggiornaAttributi(new Set([riga]));
    }
  }

  private frecciaQui(lato: Lato) {
    const r = this.rigaCorrente();
    if (r?.node.type.name === 'riga') this.freccia(r.node.attrs.id, lato);
    return true;
  }

  private mandaDiLatoQui(lato: Lato) {
    const r = this.rigaCorrente();
    if (r?.node.type.name === 'riga') this.esegui({ nome: 'MandaDiLato', riga: r.node.attrs.id, lato }, 'testo-margine');
    return true;
  }

  private vaiA(id: Id | undefined, inizio = true) {
    if (!id) return;
    const doc = this.editor.state.doc;
    doc.forEach((n, off) => {
      if (n.attrs.id === id) {
        const p = inizio ? off + 1 : off + 1 + n.content.size;
        this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(doc, p)).scrollIntoView().setMeta(DA_NUCLEO, true));
      }
    });
  }

  private invio(forza = false): boolean {
    this.nucleo.chiudiPasso();
    if (!this.editor.state.selection.empty && !this.cancellaSelezioneLunga()) this.editor.commands.deleteSelection();
    const r = this.rigaCorrente();
    if (!r) return true;
    const n = r.node;
    if (n.type.name === 'titolo') {
      const e = this.esegui({ nome: 'NuovaRiga', dopo: n.attrs.id }, 'testo-struttura');
      this.vaiA(e?.creato);
      return true;
    }
    const id = n.attrs.id;
    if (n.attrs.figura) {
      // All'inizio della didascalia: un paragrafo sopra l'immagine. Altrimenti sotto, con quello che segue.
      if (r.offset === 0 && n.content.size > 0) this.sopra(r.indice);
      else if (r.offset >= n.content.size) this.vaiA(this.esegui({ nome: 'NuovaRiga', dopo: id }, 'testo-struttura')?.creato);
      else this.vaiA(this.esegui({ nome: 'DividiParagrafo', riga: id, prima: this.mdTratto(n, 0, r.offset), dopo: scriviInLinea(iter(n.content.cut(r.offset))) }, 'testo-struttura')?.creato);
      return true;
    }
    // "![didascalia](indirizzo)" scritto a mano, e Invio: diventa un'immagine.
    if (!n.attrs.grezzo && !n.attrs.blocco && r.offset === n.content.size && partiImmagine(n.textContent)) {
      this.nucleo.raggruppa(() => {
        this.esegui({ nome: 'ScriviTesto', riga: id, testo: n.textContent, tipo: 'immagine' }, 'testo-struttura');
        this.vaiA(this.esegui({ nome: 'NuovaRiga', dopo: id }, 'testo-struttura')?.creato);
      });
      return true;
    }
    // "```" e Invio: comincia un blocco di codice.
    if (!n.attrs.grezzo && !n.attrs.blocco && /^```[^`]*$/.test(n.textContent) && r.offset === n.content.size) {
      this.cambiaTipo(id, 'codice', '');
      return true;
    }
    if (n.attrs.blocco) {
      if (forza) {
        // Ctrl+Invio in un elenco: un paragrafo nuovo dopo l'elenco.
        this.vaiA(this.esegui({ nome: 'NuovaRiga', dopo: id }, 'testo-struttura')?.creato);
        return true;
      }
      // Nel codice le righe vuote servono: Invio va sempre a capo (si esce con Ctrl+Invio o ↓ in fondo).
      if ((n.attrs.blocco as Forma).tipo === 'codice') return this.editor.commands.insertContent({ type: 'text', text: '\n' });
      const t = n.textContent;
      const inizio = t.lastIndexOf('\n', r.offset - 1) + 1;
      const a = t.indexOf('\n', r.offset);
      const vuota = inizio === (a < 0 ? t.length : a);
      if (vuota && a < 0) {
        // Invio su una voce vuota in fondo: si esce dall'elenco (o dalla citazione).
        if (inizio === 0) this.cambiaTipo(id, 'testo');
        else this.vaiA(this.esegui({ nome: 'DividiParagrafo', riga: id, prima: this.mdTratto(n, 0, inizio - 1), dopo: '' }, 'testo-struttura')?.creato);
        return true;
      }
      return this.editor.commands.insertContent({ type: 'text', text: '\n' });
    }
    if (n.attrs.grezzo && !forza) {
      // Tabelle, codice, elenchi complessi: Invio va a capo dentro il blocco (Ctrl+Invio per una riga nuova).
      return this.editor.commands.insertContent({ type: 'text', text: '\n' });
    }
    if (r.offset >= n.content.size) {
      const e = this.esegui({ nome: 'NuovaRiga', dopo: id }, 'testo-struttura');
      this.vaiA(e?.creato);
    } else {
      const prima = this.mdTratto(n, 0, r.offset);
      const dopo = this.mdTratto(n, r.offset, n.content.size);
      const e = this.esegui({ nome: 'DividiParagrafo', riga: id, prima, dopo }, 'testo-struttura');
      this.vaiA(e?.creato);
    }
    return true;
  }

  /** Un paragrafo vuoto sopra l'elemento numero k. */
  private sopra(k: number) {
    const doc = this.editor.state.doc;
    this.vaiA(this.esegui({ nome: 'NuovaRiga', dopo: k > 0 ? doc.child(k - 1).attrs.id : null }, 'testo-struttura')?.creato);
  }

  /** ↑ nella didascalia di un'immagine che apre il documento: un paragrafo nuovo sopra. */
  private suInCima(): boolean {
    const r = this.rigaCorrente();
    if (!r?.node.attrs.figura || r.indice > 0 || !this.editor.state.selection.empty || !this.editor.view.endOfTextblock('up')) return false;
    this.nucleo.chiudiPasso();
    this.sopra(0);
    return true;
  }

  private cancellaIndietro(): boolean {
    const sel = this.editor.state.selection;
    if (!sel.empty) return this.cancellaSelezioneLunga();
    const r = this.rigaCorrente();
    if (!r || r.offset > 0) return false;
    // ⌫ all'inizio di un titolo, di un elenco o di una citazione: torna paragrafo normale.
    if (r.node.type.name === 'titolo' || (r.node.attrs.blocco && !r.node.attrs.blocco.intro)) {
      this.cambiaTipo(r.node.attrs.id, 'testo');
      return true;
    }
    if (r.node.attrs.figura) {
      // ⌫ nella didascalia vuota toglie l'immagine; se c'è del testo non succede niente (c'è «Togli»).
      if (r.node.content.size === 0) this.togliImmagine(r.node.attrs.id);
      return true;
    }
    if (r.indice === 0) return true;
    const doc = this.editor.state.doc;
    const sopra = doc.child(r.indice - 1);
    if (sopra.type.name !== 'riga') return true;
    if (sopra.attrs.figura && r.node.content.size > 0) {
      // Un testo non si unisce a un'immagine: il cursore va alla fine della didascalia.
      this.vaiA(sopra.attrs.id, false);
      return true;
    }
    this.nucleo.chiudiPasso();
    const lunghezza = sopra.content.size;
    const e = this.esegui({ nome: 'UnisciRighe', riga: r.node.attrs.id }, 'testo-struttura');
    if (e) {
      let inizio = 0;
      this.editor.state.doc.forEach((n, off) => n.attrs.id === sopra.attrs.id && (inizio = off));
      this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(this.editor.state.doc, inizio + 1 + lunghezza)).setMeta(DA_NUCLEO, true));
    }
    return true;
  }

  // ---------------------------------------------------------------- tipo dei blocchi

  /** Il tipo del blocco dove sta il cursore, per la barra di formattazione. */
  private tipoQui(): Destinazione | 'altro' | null {
    const r = this.rigaCorrente();
    if (!r) return null;
    const n = r.node;
    if (n.type.name === 'titolo') return Math.min(3, n.attrs.livello) as 1 | 2 | 3;
    const b = n.attrs.blocco as Forma | null;
    if (b?.tipo === 'elenco' && b.intro) return b.numerato ? 'elenco-numerato' : 'elenco';
    if (b) return b.tipo === 'codice' ? 'codice' : b.tipo === 'citazione' ? 'citazione' : b.numerato ? 'elenco-numerato' : 'elenco';
    if (n.attrs.grezzo || n.attrs.figura) return 'altro';
    return 'testo';
  }

  private cambiaTipoQui(verso: Destinazione): boolean {
    const r = this.rigaCorrente();
    if (!r) return true;
    // Lo stesso tipo una seconda volta toglie il tipo (es. elenco → paragrafo).
    this.cambiaTipo(r.node.attrs.id, this.tipoQui() === verso && verso !== 'testo' ? 'testo' : verso);
    return true;
  }

  /** Cambia il tipo di un elemento; `base` = il testo da usare al posto di quello attuale. */
  private cambiaTipo(id: Id, verso: Destinazione, base?: string): boolean {
    const doc = this.editor.state.doc;
    const n = trovaNodo(doc, id);
    if (!n) return false;
    let md: string;
    if (base !== undefined) md = base;
    else if (n.type.name === 'titolo') md = scriviInLinea(iter(n));
    else {
      if (n.attrs.figura) {
        this.avvisa('un’immagine non cambia tipo: per scrivere, premi Invio nella didascalia');
        return false;
      }
      if (n.attrs.grezzo && !n.attrs.blocco) {
        this.avvisa('questo blocco (tabella, codice o elenco su più livelli) non cambia tipo da qui');
        return false;
      }
      md = this.mdRiga(n);
    }
    const attuale = n.attrs.blocco as Forma | null;
    let testo = convertiBlocco(md, verso);
    let tipoIntro = false;
    if (attuale?.tipo === 'elenco' && attuale.intro && (verso === 'elenco' || verso === 'elenco-numerato')) {
      // Frase + punti: cambia solo lo stile dei punti, la frase resta.
      const forma: Forma = verso === 'elenco' ? { tipo: 'elenco', numerato: false, segno: '-', intro: true } : { tipo: 'elenco', numerato: true, inizio: 1, delim: '.', intro: true };
      testo = scriviBlocco(forma, leggiBlocco(md)!.voci);
      tipoIntro = true;
    }
    if (verso === 'elenco' || verso === 'elenco-numerato') testo = this.staccaDaiVicini(id, testo, verso);
    this.nucleo.chiudiPasso();
    const tipo = tipoIntro ? 'testo' : typeof verso === 'number' ? 'titolo' : verso === 'elenco-numerato' ? 'elenco' : verso;
    const e = this.esegui({ nome: 'CambiaTipo', elemento: id, in: tipo, testo }, 'testo-struttura');
    if (!e) return false;
    this.vaiA(id);
    return true;
  }

  /**
   * Due elenchi uno sotto l'altro con lo stesso segno, nel file, diventerebbero un elenco solo:
   * se il vicino usa "-" questo usa "*" (e ")" invece di "." per i numeri).
   */
  private staccaDaiVicini(id: Id, testo: string, verso: Destinazione): string {
    const corpo = this.nucleo.leggi().corpo;
    const i = corpo.findIndex((e) => e.id === id);
    const vicini = [corpo[i - 1], corpo[i + 1]].map((e) => (e?.tipo === 'riga' && e.centro?.tipo === 'elenco' ? leggiBlocco(e.centro.testo)?.forma : null));
    if (verso === 'elenco' && vicini.some((f) => f?.tipo === 'elenco' && !f.numerato && f.segno === '-')) return testo.replace(/^- /gm, '* ');
    if (verso === 'elenco-numerato' && vicini.some((f) => f?.tipo === 'elenco' && f.numerato && f.delim === '.')) return testo.replace(/^(\d+)\. /gm, '$1) ');
    return testo;
  }

  /** "- ", "1. ", "> ", "# " all'inizio di un paragrafo: diventa elenco, citazione o titolo. */
  private scorciatoiaBlocco(): boolean {
    if (!this.editor.state.selection.empty) return false;
    const r = this.rigaCorrente();
    if (!r || r.node.type.name !== 'riga' || r.node.attrs.grezzo || r.node.attrs.blocco || r.node.attrs.figura) return false;
    const verso = SCORCIATOIE_BLOCCO[r.node.textContent.slice(0, r.offset)];
    if (!verso) return false;
    if ((verso === 'elenco' || verso === 'elenco-numerato') && this.attaccaAlParagrafoSopra(r, verso)) return true;
    return this.cambiaTipo(r.node.attrs.id, verso, scriviInLinea(iter(r.node.content.cut(r.offset))));
  }

  /** ↓ alla fine di un blocco di codice che è l'ultimo del documento: un paragrafo nuovo sotto. */
  private giuInFondo(): boolean {
    const r = this.rigaCorrente();
    if (!r || (r.node.attrs.blocco as Forma | null)?.tipo !== 'codice' || !this.editor.state.selection.empty) return false;
    if (r.offset < r.node.content.size || r.indice < this.editor.state.doc.childCount - 1) return false;
    this.nucleo.chiudiPasso();
    this.vaiA(this.esegui({ nome: 'NuovaRiga', dopo: r.node.attrs.id }, 'testo-struttura')?.creato);
    return true;
  }

  /** Tab e Maiusc+Tab nei blocchi di codice: rientro di 2 spazi (della riga o delle righe selezionate). */
  private rientro(verso: 1 | -1): boolean {
    const r = this.rigaCorrente();
    const forma = r?.node.attrs.blocco as Forma | null;
    if (!r || forma?.tipo !== 'codice') return false;
    const { state } = this.editor;
    const sel = state.selection;
    if (sel.$to.index(0) !== r.indice) return true;
    if (verso === 1 && sel.empty) {
      this.editor.view.dispatch(state.tr.insertText('  '));
      return true;
    }
    const inizioNodo = sel.$from.start();
    const testo = r.node.textContent;
    const da = sel.$from.parentOffset;
    const a = sel.$to.parentOffset;
    const inizi: number[] = [];
    let i = testo.lastIndexOf('\n', da - 1) + 1;
    for (;;) {
      inizi.push(i);
      const j = testo.indexOf('\n', i);
      if (j < 0 || j >= a) break;
      i = j + 1;
    }
    let tr = state.tr;
    for (const k of inizi.reverse()) {
      if (verso === 1) tr = tr.insertText('  ', inizioNodo + k);
      else {
        const togli = testo.startsWith('  ', k) ? 2 : testo[k] === ' ' ? 1 : 0;
        if (togli) tr = tr.delete(inizioNodo + k, inizioNodo + k + togli);
      }
    }
    if (tr.docChanged) this.editor.view.dispatch(tr);
    return true;
  }

  /**
   * Cancella una selezione che va da un paragrafo a un altro (anche Ctrl+A): un solo comando del
   * nucleo, quindi un solo ↶. Restituisce false se la selezione sta dentro un solo paragrafo.
   */
  private cancellaSelezioneLunga(): boolean {
    const { state } = this.editor;
    const sel = state.selection;
    if (sel.empty) return false;
    const doc = state.doc;
    const $a = doc.resolve(sel.from).depth === 0 ? doc.resolve(Math.min(sel.from + 1, doc.content.size)) : sel.$from;
    const $b = doc.resolve(sel.to).depth === 0 ? doc.resolve(Math.max(sel.to - 1, 0)) : sel.$to;
    const i = $a.index(0);
    const j = $b.index(0);
    if (i === j && sel.$from.depth >= 1) return false;
    const primo = doc.child(i);
    const ultimo = doc.child(j);
    const daQui = $a.parentOffset;
    const resto = () => scriviInLinea(iter(ultimo.content.cut($b.parentOffset)));
    let prima: string;
    let tipo: 'testo' | undefined;
    let dopo = ultimo.type.name === 'titolo' || ultimo.attrs.figura ? resto() : this.mdTratto(ultimo, $b.parentOffset, ultimo.content.size);
    if (primo.attrs.figura && i !== j) {
      // Dall'inizio della didascalia: va via anche l'immagine. Da metà: il resto continua la didascalia.
      tipo = daQui === 0 ? 'testo' : undefined;
      prima = daQui === 0 ? '' : this.mdFigura(primo, scriviInLinea(iter(primo.content.cut(0, daQui))) + (this.haAlternative(ultimo.attrs.id) ? '' : dopo));
      if (daQui > 0 && !this.haAlternative(ultimo.attrs.id)) dopo = '';
    } else if (primo.type.name === 'titolo') prima = daQui === 0 ? '' : '#'.repeat(primo.attrs.livello) + ' ' + scriviInLinea(iter(primo.content.cut(0, daQui)));
    else prima = this.mdTratto(primo, 0, daQui);
    this.nucleo.chiudiPasso();
    if (i === j) {
      // Tutto il documento è un solo paragrafo (Ctrl+A): basta svuotarlo.
      this.editor.view.dispatch(state.tr.delete($a.pos, $b.pos));
      return true;
    }
    const e = this.esegui({ nome: 'CancellaTratto', primo: primo.attrs.id, ultimo: ultimo.attrs.id, prima, dopo, tipo }, 'testo-struttura');
    if (!e) return true;
    // Il cursore torna dove cominciava la selezione.
    const nuovo = this.editor.state.doc;
    nuovo.forEach((n, off) => {
      if (n.attrs.id === primo.attrs.id) {
        const p = off + 1 + Math.min(daQui, n.content.size);
        this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(nuovo, p)).scrollIntoView().setMeta(DA_NUCLEO, true));
      }
    });
    return true;
  }

  /**
   * "- " all'inizio di una riga che segue un paragrafo: il punto si attacca a quel paragrafo
   * (frase + punti = una riga sola, e una slide "titolo e punti"), invece di fare una riga nuova.
   */
  private attaccaAlParagrafoSopra(r: NonNullable<ReturnType<ControlloreTesto['rigaCorrente']>>, verso: Destinazione): boolean {
    if (r.indice === 0) return false;
    const corpo = this.nucleo.leggi().corpo;
    const qui = corpo.find((e) => e.id === r.node.attrs.id);
    const sopra = this.editor.state.doc.child(r.indice - 1);
    if (!qui || qui.tipo !== 'riga' || qui.sinistra.length || qui.destra.length) return false;
    if (sopra.type.name !== 'riga' || sopra.attrs.grezzo || sopra.attrs.vuoto || sopra.attrs.figura) return false;
    const formaSopra = sopra.attrs.blocco as Forma | null;
    if (formaSopra && formaSopra.tipo !== 'elenco') return false;
    const mdSopra = this.mdRiga(sopra);
    if (!formaSopra && (mdSopra.includes('\n') || mdSopra.trim() === '')) return false;
    // Il segno del punto nuovo: quello dell'elenco che c'è già, altrimenti "- " o "1. ".
    const forma: Forma = formaSopra ?? (verso === 'elenco' ? { tipo: 'elenco', numerato: false, segno: '-', intro: true } : { tipo: 'elenco', numerato: true, inizio: 1, delim: '.', intro: true });
    const voci = formaSopra ? leggiBlocco(mdSopra)!.voci : [mdSopra];
    const prima = scriviBlocco(forma, [...voci, '']);
    const resto = r.node.content.size - r.offset;
    this.nucleo.chiudiPasso();
    const e = this.esegui({ nome: 'CancellaTratto', primo: sopra.attrs.id, ultimo: r.node.attrs.id, prima, dopo: scriviInLinea(iter(r.node.content.cut(r.offset))) }, 'testo-struttura');
    if (!e) return false;
    const doc = this.editor.state.doc;
    doc.forEach((n, off) => {
      if (n.attrs.id === sopra.attrs.id) this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(doc, off + 1 + n.content.size - resto)).setMeta(DA_NUCLEO, true));
    });
    return true;
  }

  // ---------------------------------------------------------------- incollare

  private incolla(t: string): boolean {
    const view = this.editor.view;
    this.cancellaSelezioneLunga();
    const r0 = this.rigaCorrente();
    const piuParagrafi = /\n[ \t]*\n/.test(t.trim());
    if (r0?.node.attrs.figura) {
      // Nella didascalia si incolla su una riga sola.
      view.dispatch(view.state.tr.insertText(t.trim().replace(/\s*\n\s*/g, ' ')));
      return true;
    }
    if (!piuParagrafi || !r0 || r0.node.type.name !== 'riga' || r0.node.attrs.grezzo) {
      // Un solo paragrafo (o dentro un titolo, una tabella, un elenco): si incolla come testo.
      view.dispatch(view.state.tr.insertText(r0?.node.attrs.grezzo ? t : t.replace(/\n{2,}/g, '\n')));
      return true;
    }
    if (!view.state.selection.empty && !this.cancellaSelezioneLunga()) this.editor.commands.deleteSelection();
    const r = this.rigaCorrente()!;
    const n = r.node;
    const pulito = t.replace(/^\n+|\s+$/g, '');
    // Gli spazi all'inizio (es. " seguito") restano attaccati al testo prima del cursore.
    const spazi = pulito.match(/^[ \t]*/)![0];
    const elementi = leggiMarkdown(pulito.slice(spazi.length) + '\n').documento.corpo as Elemento[];
    this.nucleo.chiudiPasso();
    const e = this.esegui({ nome: 'Incolla', riga: n.attrs.id, prima: this.mdTratto(n, 0, r.offset) + spazi, dopo: this.mdTratto(n, r.offset, n.content.size), elementi }, 'testo-struttura');
    if (e) this.vaiA(e.creato, false);
    return true;
  }

  private cancellaAvanti(): boolean {
    const sel = this.editor.state.selection;
    if (!sel.empty) return this.cancellaSelezioneLunga();
    const r = this.rigaCorrente();
    if (!r || r.offset < r.node.content.size) return false;
    const doc = this.editor.state.doc;
    if (r.indice + 1 >= doc.childCount) return true;
    const sotto = doc.child(r.indice + 1);
    if (sotto.type.name !== 'riga' || r.node.type.name !== 'riga') return true;
    // Un testo e un'immagine non si uniscono.
    if ((r.node.attrs.figura && sotto.content.size > 0) || (sotto.attrs.figura && (r.node.attrs.figura || r.node.content.size > 0))) return true;
    this.nucleo.chiudiPasso();
    const pos = sel.from;
    const e = this.esegui({ nome: 'UnisciRighe', riga: sotto.attrs.id }, 'testo-struttura');
    if (e) this.editor.view.dispatch(this.editor.state.tr.setSelection(TextSelection.create(this.editor.state.doc, pos)).setMeta(DA_NUCLEO, true));
    return true;
  }
}

// ---------------------------------------------------------------- aiuti

function iter(n: PMNode | { forEach: PMNode['forEach'] }): PMNode[] {
  const out: PMNode[] = [];
  n.forEach((c) => out.push(c));
  return out;
}

function trovaNodo(doc: PMNode, id: string): PMNode | null {
  let t: PMNode | null = null;
  doc.forEach((n) => n.attrs.id === id && (t = n));
  return t;
}

function primaDifferenza(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  // Se il testo nuovo è più lungo, metti il cursore alla fine del pezzo tornato.
  return b.length > a.length ? i + (b.length - a.length) : i;
}

function livelloDi(e: Elemento): number {
  return e.tipo === 'titolo' ? leggiTitolo(e.testo).livello : 99;
}

export function leggiTitolo(md: string): { livello: number; testo: string } {
  const atx = md.match(/^(#{1,6})[ \t]*(.*?)[ \t]*#*[ \t]*$/);
  if (atx) return { livello: atx[1].length, testo: atx[2] };
  const righe = md.split('\n');
  const livello = righe[righe.length - 1].trim().startsWith('=') ? 1 : 2;
  return { livello, testo: righe.slice(0, -1).join(' ') };
}

function segmentiJSON(md: string) {
  if (!md) return [];
  return leggiInLinea(md).map((s) => ({ type: 'text', text: s.testo, marks: s.segni.map((x) => (x === 'link' ? { type: x, attrs: { href: s.href } } : { type: x })) }));
}
