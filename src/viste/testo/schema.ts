// Vista Testo · i nodi di Tiptap.
// Il documento dell'editor è una pila di "titolo" e "riga". Una riga mostra solo il suo centro
// (modificabile); accanto ha i margini con ‹ › e, se aperta, l'anteprima di un'alternativa.
// L'editor non ha un suo annulla: Ctrl+Z va al nucleo.

import { Extension, Mark, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView, NodeView } from '@tiptap/pm/view';

export const DA_NUCLEO = 'daNucleo';

export interface Anteprima {
  lato: 'sinistra' | 'destra';
  id: string;
  testo: string;
  grezzo: boolean;
  posizione: number; // 1 = la più vicina al centro
  totale: number;
}

/** Azioni che i margini delle righe chiedono alla vista (che le trasforma in comandi). */
export interface AzioniRiga {
  freccia(riga: string, lato: 'sinistra' | 'destra'): void;
  aggiungi(riga: string, lato: 'sinistra' | 'destra'): void;
  chiudiAnteprima(riga: string): void;
  portaAlCentro(riga: string, paragrafo: string): void;
  scriviAlternativa(riga: string, paragrafo: string, testo: string): void;
  elenco(riga: string): { id: string; estratto: string; centro: boolean }[];
}

export const DocumentoBranch = Node.create({
  name: 'doc',
  topNode: true,
  content: '(titolo | riga)+',
});

export const Titolo = Node.create({
  name: 'titolo',
  content: 'text*',
  marks: 'bold italic code md',
  defining: true,
  addAttributes() {
    return { id: { default: null }, livello: { default: 1 } };
  },
  renderHTML({ node }) {
    return [`h${Math.min(3, node.attrs.livello)}`, { 'data-id': node.attrs.id, class: 'titolo' }, 0];
  },
});

export const SegnoMd = Mark.create({
  name: 'md',
  inclusive: false,
  renderHTML() {
    return ['span', { class: 'md' }, 0];
  },
});

export function creaRiga(azioni: AzioniRiga) {
  return Node.create({
    name: 'riga',
    content: 'text*',
    marks: 'bold italic code md',
    code: false,
    whitespace: 'pre',
    addAttributes() {
      return {
        id: { default: null },
        grezzo: { default: false },
        nSx: { default: 0 },
        nDx: { default: 0 },
        vuoto: { default: false },
        anteprima: { default: null },
      };
    },
    renderHTML() {
      return ['div', { class: 'riga' }, 0];
    },
    addNodeView() {
      return ({ node }) => new VistaRiga(node, azioni);
    },
  });
}

class VistaRiga implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private sx: HTMLElement;
  private dx: HTMLElement;
  private antSx: HTMLElement;
  private antDx: HTMLElement;
  private node: PMNode;
  private firma = '';

  constructor(node: PMNode, private azioni: AzioniRiga) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = 'riga';
    this.sx = margine('sx');
    this.dx = margine('dx');
    const corpo = document.createElement('div');
    corpo.className = 'corpo-riga';
    this.antSx = document.createElement('div');
    this.antSx.className = 'anteprima';
    this.antSx.contentEditable = 'false';
    this.antDx = this.antSx.cloneNode() as HTMLElement;
    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'centro';
    corpo.append(this.antSx, this.contentDOM, this.antDx);
    this.dom.append(this.sx, corpo, this.dx);
    this.disegna();
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.disegna();
    return true;
  }

  private disegna() {
    const a = this.node.attrs;
    const ant = a.anteprima as Anteprima | null;
    this.dom.dataset.id = a.id;
    this.dom.classList.toggle('grezzo', !!a.grezzo);
    this.dom.classList.toggle('con-anteprima', !!ant);
    this.contentDOM.classList.toggle('vuoto', !!a.vuoto && this.node.content.size === 0);
    this.contentDOM.dataset.segnaposto = a.vuoto ? 'centro vuoto: scrivi qui o scorri ‹ ›' : '';

    const firma = JSON.stringify([a.id, a.nSx, a.nDx, ant && { ...ant, testo: undefined }]);
    if (firma !== this.firma) {
      this.firma = firma;
      const tot = a.nSx + a.nDx;
      this.sx.replaceChildren(
        ...(tot > 3 ? [bottone('≡', 'Scegli quale alternativa vedere', () => this.menu())] : []),
        bottone('+', 'Nuova alternativa a sinistra', () => this.azioni.aggiungi(a.id, 'sinistra'), 'piu'),
        ...(a.nSx > 0 ? [bottone(`‹ ${a.nSx}`, 'Alternative a sinistra: 1° clic anteprima, 2° clic al centro', () => this.azioni.freccia(a.id, 'sinistra'), ant?.lato === 'sinistra' ? 'attivo' : '')] : []),
      );
      this.dx.replaceChildren(
        ...(a.nDx > 0 ? [bottone(`${a.nDx} ›`, 'Alternative a destra: 1° clic anteprima, 2° clic al centro', () => this.azioni.freccia(a.id, 'destra'), ant?.lato === 'destra' ? 'attivo' : '')] : []),
        bottone('+', 'Nuova alternativa a destra', () => this.azioni.aggiungi(a.id, 'destra'), 'piu'),
      );
    }
    this.disegnaAnteprima(this.antSx, ant?.lato === 'sinistra' ? ant : null);
    this.disegnaAnteprima(this.antDx, ant?.lato === 'destra' ? ant : null);
  }

  private disegnaAnteprima(el: HTMLElement, ant: Anteprima | null) {
    if (!ant) {
      if (el.childNodes.length) el.replaceChildren();
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const area = el.querySelector('textarea');
    if (area && area.dataset.id === ant.id) {
      // Non toccare l'area mentre ci si scrive: il cursore non deve saltare.
      if (document.activeElement !== area && area.value !== ant.testo) area.value = ant.testo;
      (el.querySelector('.intestazione-anteprima span') as HTMLElement).textContent = etichetta(ant);
      cresci(area);
      return;
    }
    const testa = document.createElement('div');
    testa.className = 'intestazione-anteprima';
    const s = document.createElement('span');
    s.textContent = etichetta(ant);
    testa.append(
      s,
      bottone('al centro', 'Porta questa alternativa al centro', () => this.azioni.portaAlCentro(this.node.attrs.id, ant.id)),
      bottone('×', 'Chiudi anteprima (Esc)', () => this.azioni.chiudiAnteprima(this.node.attrs.id)),
    );
    const t = document.createElement('textarea');
    t.dataset.id = ant.id;
    t.value = ant.testo;
    t.placeholder = 'Scrivi l’alternativa…';
    t.spellcheck = true;
    t.addEventListener('input', () => {
      cresci(t);
      this.azioni.scriviAlternativa(this.node.attrs.id, ant.id, t.value);
    });
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.azioni.chiudiAnteprima(this.node.attrs.id);
    });
    el.replaceChildren(testa, t);
    requestAnimationFrame(() => cresci(t));
  }

  private menu() {
    const voci = this.azioni.elenco(this.node.attrs.id);
    const m = document.createElement('div');
    m.className = 'menu-alternative';
    for (const v of voci) {
      const b = document.createElement('button');
      b.textContent = (v.centro ? '● ' : '○ ') + v.estratto;
      b.onmousedown = (e) => {
        e.preventDefault();
        m.remove();
        if (!v.centro) this.azioni.portaAlCentro(this.node.attrs.id, v.id);
      };
      m.append(b);
    }
    this.sx.append(m);
    const via = (e: MouseEvent) => {
      if (!m.contains(e.target as globalThis.Node)) {
        m.remove();
        document.removeEventListener('mousedown', via);
      }
    };
    setTimeout(() => document.addEventListener('mousedown', via));
  }

  stopEvent(e: Event) {
    const t = e.target as HTMLElement;
    return !this.contentDOM.contains(t);
  }

  ignoreMutation(m: { target: globalThis.Node; type: string }) {
    if ((m.type as string) === 'selection') return false;
    return !this.contentDOM.contains(m.target);
  }
}

function etichetta(a: Anteprima) {
  return `alternativa ${a.posizione} di ${a.totale} · ${a.lato}`;
}

function cresci(t: HTMLTextAreaElement) {
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}

function margine(lato: string) {
  const d = document.createElement('div');
  d.className = `margine ${lato}`;
  d.contentEditable = 'false';
  return d;
}

function bottone(testo: string, titolo: string, fn: () => void, classe = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = testo;
  b.title = titolo;
  if (classe) b.className = classe;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    fn();
  });
  return b;
}

/**
 * Blocca le modifiche "strutturali" fatte direttamente da Tiptap (unire o dividere righe):
 * quelle passano solo dai comandi del nucleo. Le modifiche che arrivano dal nucleo passano.
 */
export const SoloComandi = Extension.create({
  name: 'soloComandi',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('soloComandi'),
        filterTransaction(tr) {
          if (!tr.docChanged || tr.getMeta(DA_NUCLEO)) return true;
          const a = tr.before;
          const b = tr.doc;
          if (a.childCount !== b.childCount) return false;
          for (let i = 0; i < b.childCount; i++) {
            const x = a.child(i);
            const y = b.child(i);
            if (x !== y && (x.type !== y.type || x.attrs.id !== y.attrs.id)) return false;
          }
          return true;
        },
      }),
    ];
  },
});

export type { EditorView };
