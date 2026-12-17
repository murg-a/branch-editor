// Vista Testo
// Un solo editor Tiptap per tutto il documento, guidato dal nucleo:
// - la battitura diventa il comando ScriviTesto (una riga alla volta);
// - Invio, ⌫ a inizio riga, ‹ ›, + diventano comandi del nucleo;
// - quando il nucleo cambia per altri motivi (annulla, mappa, scorrimento) la vista
//   ridisegna solo le righe cambiate.
// La vista non tiene una sua copia del documento né un suo annulla.

import { useEffect, useRef } from 'react';
import { Editor, Extension } from '@tiptap/core';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Code from '@tiptap/extension-code';
import { TextSelection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Avviso, Lato, Nucleo } from '../../nucleo/comandi';
import type { Elemento, Id, Riga } from '../../nucleo/modello';
import { DA_NUCLEO, DocumentoBranch, SegnoMd, SoloComandi, Titolo, creaRiga, type Anteprima, type AzioniRiga } from './schema';
import { leggiInLinea, nodiInLinea, scriviInLinea } from './inline';
import './testo.css';

const TIPI_SEMPLICI = new Set(['testo', 'immagine']);

export interface PropsVistaTesto {
  nucleo: Nucleo;
  avvisa: (messaggio: string) => void;
  misura?: (ms: number) => void;
}

export function VistaTesto({ nucleo, avvisa, misura }: PropsVistaTesto) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef({ avvisa, misura });
  cb.current = { avvisa, misura };
  useEffect(() => {
    const c = new ControlloreTesto(ref.current!, nucleo, (m) => cb.current.avvisa(m), (ms) => cb.current.misura?.(ms));
    (window as any).__branchEditor = c.editor;
    return () => c.distruggi();
  }, [nucleo]);
  return <div className="foglio" ref={ref} />;
}

class ControlloreTesto {
  editor: Editor;
  /** Anteprima affiancata: stato della vista, non del documento (non si salva, non si annulla). */
  private anteprime = new Map<Id, Lato>();
  private smetti: () => void;
  private inizioBattuta = 0;

  constructor(
    el: HTMLElement,
    private nucleo: Nucleo,
    private avvisa: (m: string) => void,
    private misura: (ms: number) => void,
  ) {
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
      scriviAlternativa: (riga, paragrafo, testo) => {
        this.esegui({ nome: 'ScriviTesto', riga, paragrafo, testo: testo.replace(/\n{2,}/g, '\n') }, 'testo-anteprima');
      },
      elenco: (riga) => {
        const r = this.nucleo.leggi().corpo.find((e) => e.id === riga) as Riga;
        const voce = (p: { id: string; testo: string }, centro: boolean) => ({ id: p.id, centro, estratto: p.testo.replace(/\s+/g, ' ').slice(0, 90) || '(vuoto)' });
        return [...r.sinistra.map((p) => voce(p, false)), ...(r.centro ? [voce(r.centro, true)] : [{ id: '', centro: true, estratto: '(centro vuoto)' }]), ...r.destra.map((p) => voce(p, false))];
      },
    };

    const tasti = Extension.create({
      name: 'tastiBranch',
      priority: 1000,
      addKeyboardShortcuts: () => ({
        Enter: () => this.invio(),
        'Shift-Enter': () => this.editor.commands.insertContent({ type: 'text', text: '\n' }),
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
      extensions: [DocumentoBranch, Text, Bold, Italic, Code, SegnoMd, Titolo, creaRiga(azioni), SoloComandi, tasti],
      content: this.jsonDocumento(),
      editorProps: {
        attributes: { spellcheck: 'true', class: 'editor-branch' },
        handlePaste: (view, e) => {
          // Per la prova: si incolla come testo semplice dentro il paragrafo.
          const t = e.clipboardData?.getData('text/plain');
          if (t == null) return false;
          view.dispatch(view.state.tr.insertText(t.replace(/\r/g, '').replace(/\n{2,}/g, '\n')));
          return true;
        },
      },
    });

    this.editor.view.dom.addEventListener('keydown', () => (this.inizioBattuta = performance.now()), true);
    this.editor.view.dom.addEventListener('mousedown', () => this.nucleo.chiudiPasso(), true);
    this.editor.on('transaction', ({ transaction }) => {
      if (!transaction.docChanged || transaction.getMeta(DA_NUCLEO)) return;
      this.daEditorANucleo(transaction.before, transaction.doc);
    });
    this.smetti = this.nucleo.ascolta((a) => this.daNucleoAEditor(a));
    // Si può scrivere subito, senza cliccare: cursore all'inizio del documento.
    requestAnimationFrame(() => this.editor.isDestroyed || this.editor.commands.focus('start', { scrollIntoView: false }));
  }

  distruggi() {
    this.smetti();
    this.editor.destroy();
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

  private mdRiga(n: PMNode): string {
    return n.attrs.grezzo ? n.textContent : scriviInLinea(iter(n));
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
    if (cambiato) view.dispatch(tr);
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
    const testo = e.centro?.testo ?? '';
    if (json) return { type: 'riga', attrs, content: attrs.grezzo ? (testo ? [{ type: 'text', text: testo }] : []) : segmentiJSON(testo) };
    return schema.nodes.riga.create(attrs, nodiInLinea(schema, testo, attrs.grezzo));
  }

  private attributiRiga(r: Riga) {
    let lato = this.anteprime.get(r.id) ?? null;
    if (lato === 'sinistra' && r.sinistra.length === 0) lato = null;
    if (lato === 'destra' && r.destra.length === 0) lato = null;
    if (!lato) this.anteprime.delete(r.id);
    let anteprima: Anteprima | null = null;
    if (lato) {
      const p = lato === 'sinistra' ? r.sinistra[r.sinistra.length - 1] : r.destra[0];
      anteprima = { lato, id: p.id, testo: p.testo, grezzo: !TIPI_SEMPLICI.has(p.tipo), posizione: lato === 'sinistra' ? r.sinistra.length : r.sinistra.length + 2, totale: r.sinistra.length + r.destra.length + 1 };
    }
    return {
      id: r.id,
      grezzo: !!r.centro && !TIPI_SEMPLICI.has(r.centro.tipo),
      nSx: r.sinistra.length,
      nDx: r.destra.length,
      vuoto: !r.centro,
      tipo: r.centro?.tipo ?? 'testo',
      // Documento nuovo: una sola riga vuota, con l'invito a scrivere.
      unico: this.nucleo.leggi().corpo.length === 1,
      pos: r.sinistra.length + 1,
      tot: r.sinistra.length + r.destra.length + 1,
      anteprima,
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
    if (this.anteprime.get(riga) === lato) {
      // Secondo clic: l'alternativa diventa tronco.
      this.anteprime.delete(riga);
      this.esegui({ nome: 'ScorriRiga', riga, lato }, 'testo-margine');
    } else {
      // Primo clic: anteprima affiancata (stato della vista, non un comando).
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
    if (!this.editor.state.selection.empty) this.editor.commands.deleteSelection();
    const r = this.rigaCorrente();
    if (!r) return true;
    const n = r.node;
    if (n.type.name === 'titolo') {
      const e = this.esegui({ nome: 'NuovaRiga', dopo: n.attrs.id }, 'testo-struttura');
      this.vaiA(e?.creato);
      return true;
    }
    if (n.attrs.grezzo && !forza) {
      // Elenchi, tabelle, codice: Invio va a capo dentro il blocco (Ctrl+Invio per una riga nuova).
      return this.editor.commands.insertContent({ type: 'text', text: '\n' });
    }
    const id = n.attrs.id;
    if (r.offset >= n.content.size) {
      const e = this.esegui({ nome: 'NuovaRiga', dopo: id }, 'testo-struttura');
      this.vaiA(e?.creato);
    } else {
      const prima = n.attrs.grezzo ? n.textContent.slice(0, r.offset) : scriviInLinea(iter(n.content.cut(0, r.offset)));
      const dopo = n.attrs.grezzo ? n.textContent.slice(r.offset) : scriviInLinea(iter(n.content.cut(r.offset)));
      const e = this.esegui({ nome: 'DividiParagrafo', riga: id, prima, dopo }, 'testo-struttura');
      this.vaiA(e?.creato);
    }
    return true;
  }

  private cancellaIndietro(): boolean {
    const sel = this.editor.state.selection;
    if (!sel.empty) return false;
    const r = this.rigaCorrente();
    if (!r || r.offset > 0) return false;
    if (r.indice === 0) return true;
    if (r.node.type.name === 'titolo') return true;
    const doc = this.editor.state.doc;
    const sopra = doc.child(r.indice - 1);
    if (sopra.type.name !== 'riga') return true;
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

  private cancellaAvanti(): boolean {
    const sel = this.editor.state.selection;
    if (!sel.empty) return false;
    const r = this.rigaCorrente();
    if (!r || r.offset < r.node.content.size) return false;
    const doc = this.editor.state.doc;
    if (r.indice + 1 >= doc.childCount) return true;
    const sotto = doc.child(r.indice + 1);
    if (sotto.type.name !== 'riga' || r.node.type.name !== 'riga') return true;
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

export function leggiTitolo(md: string): { livello: number; testo: string } {
  const atx = md.match(/^(#{1,6})[ \t]*(.*?)[ \t]*#*[ \t]*$/);
  if (atx) return { livello: atx[1].length, testo: atx[2] };
  const righe = md.split('\n');
  const livello = righe[righe.length - 1].trim().startsWith('=') ? 1 : 2;
  return { livello, testo: righe.slice(0, -1).join(' ') };
}

function segmentiJSON(md: string) {
  if (!md) return [];
  return leggiInLinea(md).map((s) => ({ type: 'text', text: s.testo, marks: s.segni.map((x) => ({ type: x })) }));
}
