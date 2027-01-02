// Vista Testo · i nodi di Tiptap.
// Il documento dell'editor è una pila di "titolo" e "riga". Una riga mostra solo il suo centro
// (modificabile); accanto ha i margini con ‹ › e, se aperta, l'anteprima di un'alternativa.
// L'editor non ha un suo annulla: Ctrl+Z va al nucleo.

import { Extension, Mark, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView, NodeView } from '@tiptap/pm/view';
import { creaFigura, disegnaFigura } from './figura';
import { eImmagine } from '../../servizi/immagini';

export const DA_NUCLEO = 'daNucleo';

export interface Anteprima {
  lato: 'sinistra' | 'destra';
  id: string;
  testo: string;
  grezzo: boolean;
  /** L'indirizzo dell'immagine, se l'alternativa è un'immagine: allora testo è la didascalia. */
  figura: string | null;
  /** Posto nella riga, contando da sinistra (il centro vuoto conta come un posto). */
  posizione: number;
  totale: number;
  /** Ricerca aperta: i punti trovati nel testo dell'alternativa (posizioni nel markdown). */
  segni?: [number, number][];
  /** Quale dei segni è il risultato di adesso. */
  attuale?: number;
}

/** Azioni che i margini delle righe chiedono alla vista (che le trasforma in comandi). */
export interface AzioniRiga {
  freccia(riga: string, lato: 'sinistra' | 'destra'): void;
  aggiungi(riga: string, lato: 'sinistra' | 'destra'): void;
  chiudiAnteprima(riga: string): void;
  portaAlCentro(riga: string, paragrafo: string): void;
  /** Cancella l'alternativa aperta (si riprende con Ctrl+Z). */
  elimina(riga: string, paragrafo: string): void;
  scriviAlternativa(riga: string, paragrafo: string, testo: string): void;
  elenco(riga: string): { id: string; estratto: string; centro: boolean }[];
  /** Mette (o cambia) un'immagine in un paragrafo della riga: null = quello al centro. I file, se ci sono già. */
  immagine(riga: string, paragrafo: string | null, file?: File[]): void;
  /** Toglie l'immagine al centro: resta la sua didascalia come testo, se c'è. */
  togliImmagine(riga: string): void;
  /** Indica il file di un'immagine che non si trova. */
  trovaImmagine(src: string): void;
  /** Indica la cartella del documento (null = qui non si può). */
  cartella(): (() => void) | null;
  /** Il cursore nella didascalia. */
  scriviDidascalia(riga: string): void;
}

export const DocumentoBranch = Node.create({
  name: 'doc',
  topNode: true,
  content: '(titolo | riga)+',
});

export const Titolo = Node.create({
  name: 'titolo',
  content: 'text*',
  marks: 'link bold italic strike code md',
  defining: true,
  addAttributes() {
    return { id: { default: null }, livello: { default: 1 } };
  },
  renderHTML({ node }) {
    return [`h${Math.min(3, node.attrs.livello)}`, { 'data-id': node.attrs.id, class: 'titolo' }, 0];
  },
});

/** Link: l'indirizzo non si vede nel testo; Ctrl+clic (⌘+clic) lo apre. */
export const Collegamento = Mark.create({
  name: 'link',
  inclusive: false,
  addAttributes() {
    return { href: { default: '' } };
  },
  renderHTML({ mark }) {
    return ['a', { class: 'collegamento', 'data-href': mark.attrs.href, title: `${mark.attrs.href} · Ctrl+clic per aprire` }, 0];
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
    marks: 'link bold italic strike code md',
    code: false,
    whitespace: 'pre',
    addAttributes() {
      return {
        id: { default: null },
        grezzo: { default: false },
        nSx: { default: 0 },
        nDx: { default: 0 },
        vuoto: { default: false },
        tipo: { default: 'testo' },
        unico: { default: false },
        pos: { default: 1 },
        tot: { default: 1 },
        anteprima: { default: null },
        /** Elenco o citazione semplice, mostrati senza segni: la forma per rimetterli. */
        blocco: { default: null },
        /** Il paragrafo si può trasformare in grafico o slide: 'tabella' | 'elenco' | 'citazione' | 'immagine'. */
        trasforma: { default: null },
        trasformato: { default: false },
        /** Un'immagine: { src, prima, dopo }. Il testo della riga è la didascalia, prima e dopo il resto del markdown. */
        figura: { default: null },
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
  private margine: HTMLElement;
  private bandierina: HTMLElement;
  private antSx: HTMLElement;
  private antDx: HTMLElement;
  private azioniRiga: HTMLElement;
  private figura: HTMLElement;
  private node: PMNode;
  private firma = '';

  constructor(node: PMNode, private azioni: AzioniRiga) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = 'riga';
    this.bandierina = document.createElement('span');
    this.bandierina.className = 'bandierina';
    this.bandierina.contentEditable = 'false';
    this.bandierina.setAttribute('aria-hidden', 'true');
    this.bandierina.innerHTML = '<svg width="11" height="13" viewBox="0 0 11 13"><path d="M0 0h6l5 6.5L6 13H0z"/></svg>';
    this.margine = margine('dx');
    const corpo = document.createElement('div');
    corpo.className = 'corpo-riga';
    this.antSx = document.createElement('div');
    this.antSx.className = 'anteprima sx';
    this.antSx.contentEditable = 'false';
    this.antDx = document.createElement('div');
    this.antDx.className = 'anteprima dx';
    this.antDx.contentEditable = 'false';
    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'centro';
    const riga = () => this.node.attrs.id as string;
    this.figura = creaFigura({
      scrivi: () => azioni.scriviDidascalia(riga()),
      cambia: () => azioni.immagine(riga(), null),
      togli: () => azioni.togliImmagine(riga()),
      trova: () => azioni.trovaImmagine(this.node.attrs.figura.src),
      cartella: () => azioni.cartella(),
    });
    corpo.append(this.figura, this.contentDOM);
    // + e ◇ stanno fuori dal bordo destro del foglio, a metà altezza del paragrafo.
    this.azioniRiga = document.createElement('div');
    this.azioniRiga.className = 'azioni-riga';
    this.azioniRiga.contentEditable = 'false';
    this.dom.append(this.bandierina, this.margine, corpo, this.antSx, this.antDx, this.azioniRiga);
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
    const conAlternative = a.nSx + a.nDx > 0;
    this.dom.dataset.id = a.id;
    this.dom.dataset.tipo = a.tipo;
    this.dom.classList.toggle('grezzo', !!a.grezzo);
    this.dom.classList.toggle('con-alternative', conAlternative);
    this.dom.classList.toggle('con-anteprima', !!ant);
    const blocco = a.blocco as { tipo: string; numerato?: boolean; intro?: boolean } | null;
    this.dom.classList.toggle('con-intro', !!blocco?.intro);
    this.dom.classList.toggle('blocco-elenco', blocco?.tipo === 'elenco');
    this.dom.classList.toggle('numerato', !!blocco?.numerato);
    this.dom.classList.toggle('blocco-citazione', blocco?.tipo === 'citazione');
    const figura = a.figura as { src: string; prima: string; dopo: string } | null;
    this.dom.classList.toggle('con-figura', !!figura);
    disegnaFigura(this.figura, figura?.src ?? null);
    // La vista Struttura mostra attorno alla didascalia il resto del markdown (solo CSS).
    if (figura) Object.assign(this.contentDOM.dataset, { prima: figura.prima, dopo: figura.dopo });
    const vuoto = this.node.content.size === 0;
    const unico = !!a.unico;
    this.contentDOM.classList.toggle('vuoto', vuoto && (!!a.vuoto || unico || !!figura));
    this.contentDOM.dataset.segnaposto = figura ? 'Didascalia (facoltativa)' : unico ? 'Comincia a scrivere…' : a.vuoto ? 'Centro vuoto: scrivi qui, oppure scorri ‹ ›' : '';

    const firma = JSON.stringify([a.id, a.nSx, a.nDx, a.pos, a.tot, a.trasforma, a.trasformato, ant && { ...ant, testo: undefined }]);
    if (firma !== this.firma) {
      this.firma = firma;
      const voci: HTMLElement[] = [];
      if (conAlternative) {
        // Con il confronto aperto le due frecce scelgono quale dei due paragrafi tenere al centro:
        // quella verso l'alternativa la porta al centro, l'altra tiene il paragrafo di adesso.
        const titoloSx = ant?.lato === 'sinistra' ? 'Tieni l’alternativa di sinistra: va al centro (Alt+←)' : ant?.lato === 'destra' ? 'Tieni il paragrafo di sinistra (quello al centro) e chiudi il confronto (Alt+←)' : 'Alternativa a sinistra (Alt+←): 1° clic la mostra accanto, 2° clic la porta al centro';
        const sx = bottone('‹', titoloSx, () => this.azioni.freccia(a.id, 'sinistra'), 'freccia sx' + (ant?.lato === 'sinistra' ? ' attivo' : ''));
        sx.disabled = a.nSx === 0 && ant?.lato !== 'destra';
        const pos = document.createElement('span');
        pos.className = 'posizione';
        pos.textContent = `${a.pos}/${a.tot}`;
        pos.title = `Paragrafo ${a.pos} di ${a.tot} in questa riga`;
        const titoloDx = ant?.lato === 'destra' ? 'Tieni l’alternativa di destra: va al centro (Alt+→)' : ant?.lato === 'sinistra' ? 'Tieni il paragrafo di destra (quello al centro) e chiudi il confronto (Alt+→)' : 'Alternativa a destra (Alt+→): 1° clic la mostra accanto, 2° clic la porta al centro';
        const dx = bottone('›', titoloDx, () => this.azioni.freccia(a.id, 'destra'), 'freccia dx' + (ant?.lato === 'destra' ? ' attivo' : ''));
        dx.disabled = a.nDx === 0 && ant?.lato !== 'sinistra';
        voci.push(sx, pos, dx);
        if (a.tot > 3) voci.push(bottone('≡', 'Scegli quale paragrafo della riga mettere al centro', () => this.menu(), 'scegli'));
      }
      // Il + nel margine serve solo quando fuori dal foglio non c'è posto (finestra stretta, telefono).
      voci.push(bottone('+', 'Nuova alternativa accanto a questo paragrafo', () => this.azioni.aggiungi(a.id, 'destra'), 'piu'));
      this.margine.replaceChildren(...voci);
      const fuori: HTMLElement[] = [];
      if (a.trasforma) fuori.push(bottone(a.trasformato ? '◆' : '◇', a.trasformato ? 'Trasformato: vedi grafico o slide' : 'Si può trasformare in grafico o slide', () => this.trasforma(), 'trasforma'));
      fuori.push(bottone('+', 'Nuova alternativa accanto a questo paragrafo', () => this.azioni.aggiungi(a.id, 'destra'), 'piu'));
      this.azioniRiga.replaceChildren(...fuori);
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
      this.disegnaFiguraAlternativa(el, ant);
      (el.querySelector('.intestazione-anteprima .etichetta') as HTMLElement).textContent = etichetta(ant);
      cresci(area);
      disegnaSegni(el.querySelector('.segni-anteprima') as HTMLElement, area, ant);
      return;
    }
    const testa = document.createElement('div');
    testa.className = 'intestazione-anteprima';
    const s = document.createElement('span');
    s.className = 'etichetta';
    s.textContent = etichetta(ant);
    testa.append(s);
    const piede = document.createElement('div');
    piede.className = 'piede-anteprima';
    piede.append(
      bottone('Porta al centro', 'Questa alternativa diventa il paragrafo principale (come il 2° clic sulla freccia)', () => this.azioni.portaAlCentro(this.node.attrs.id, ant.id), 'al-centro'),
      bottone('Chiudi', 'Chiudi l’anteprima (Esc)', () => this.azioni.chiudiAnteprima(this.node.attrs.id), 'chiudi'),
      bottone('Immagine…', 'Metti un’immagine in questa alternativa', () => this.azioni.immagine(this.node.attrs.id, ant.id), 'metti-immagine'),
      bottone('Elimina', 'Cancella questa alternativa: nella riga resta il paragrafo al centro (Ctrl+Z per riaverla)', () => this.azioni.elimina(this.node.attrs.id, ant.id), 'elimina'),
    );
    const t = document.createElement('textarea');
    t.dataset.id = ant.id;
    t.value = ant.testo;
    t.placeholder = ant.figura !== null ? 'Didascalia (facoltativa)' : 'Scrivi l’alternativa…';
    t.spellcheck = true;
    t.rows = 1;
    if (ant.grezzo) t.classList.add('grezzo');
    t.addEventListener('input', () => {
      cresci(t);
      this.azioni.scriviAlternativa(this.node.attrs.id, ant.id, t.value);
    });
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.azioni.chiudiAnteprima(this.node.attrs.id);
    });
    // Un'immagine incollata qui diventa l'alternativa (se è ancora vuota, o se è già un'immagine).
    t.addEventListener('paste', (e) => {
      const file = [...(e.clipboardData?.files ?? [])].filter(eImmagine);
      if (!file.length || e.clipboardData?.getData('text/plain')) return;
      e.preventDefault();
      if (!t.value || t.classList.contains('didascalia')) this.azioni.immagine(this.node.attrs.id, ant.id, file);
    });
    // Sotto l'area, una copia trasparente del testo con i punti trovati dalla ricerca evidenziati.
    const campo = document.createElement('div');
    campo.className = 'campo-anteprima';
    const segni = document.createElement('div');
    segni.className = 'segni-anteprima' + (ant.grezzo ? ' grezzo' : '');
    segni.setAttribute('aria-hidden', 'true');
    t.addEventListener('scroll', () => (segni.scrollLeft = t.scrollLeft));
    campo.append(segni, t);
    const figura = creaFigura({
      trova: () => this.azioni.trovaImmagine(figura.dataset.src!),
      cartella: () => this.azioni.cartella(),
    });
    el.replaceChildren(testa, figura, campo, piede);
    this.disegnaFiguraAlternativa(el, ant);
    disegnaSegni(segni, t, ant);
    requestAnimationFrame(() => cresci(t));
  }

  private disegnaFiguraAlternativa(el: HTMLElement, ant: Anteprima) {
    disegnaFigura(el.querySelector('.figura') as HTMLElement, ant.figura);
    const t = el.querySelector('textarea') as HTMLTextAreaElement;
    t.classList.toggle('didascalia', ant.figura !== null);
    t.placeholder = ant.figura !== null ? 'Didascalia (facoltativa)' : 'Scrivi l’alternativa…';
    // "Immagine…" serve solo dove può andare: un'alternativa ancora vuota, o un'altra immagine.
    const b = el.querySelector('.metti-immagine') as HTMLElement;
    b.hidden = ant.figura === null && ant.testo !== '';
    b.textContent = ant.figura === null ? 'Immagine…' : 'Cambia…';
    b.title = ant.figura === null ? 'Metti un’immagine in questa alternativa' : 'Cambia l’immagine di questa alternativa';
  }

  /** Il ◇: per ora dice che cosa si potrà fare di questo paragrafo e quando arriva. */
  private trasforma() {
    if (this.azioniRiga.querySelector('.menu-trasforma')) return;
    const voci = TRASFORMAZIONI[this.node.attrs.trasforma as string] ?? [];
    const m = document.createElement('div');
    m.className = 'menu-trasforma galleggiante';
    m.setAttribute('role', 'dialog');
    const t = document.createElement('div');
    t.className = 'titolo-menu';
    t.textContent = 'Trasforma';
    m.append(t);
    for (const [cosa, modelli, fase] of voci) {
      const r = document.createElement('div');
      r.className = 'voce-trasforma';
      r.innerHTML = '<span class="cosa"></span><span class="modelli"></span><span class="fase"></span>';
      (r.children[0] as HTMLElement).textContent = cosa;
      (r.children[1] as HTMLElement).textContent = modelli;
      (r.children[2] as HTMLElement).textContent = fase;
      m.append(r);
    }
    const nota = document.createElement('p');
    nota.className = 'nota-trasforma';
    nota.textContent = 'Il grafico o la slide resteranno legati a questo paragrafo e si aggiorneranno da soli.';
    m.append(nota);
    this.azioniRiga.append(m);
    const via = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !m.contains(e.target as globalThis.Node)) chiudi();
    };
    const chiudi = () => {
      m.remove();
      document.removeEventListener('mousedown', via, true);
      document.removeEventListener('keydown', via, true);
    };
    setTimeout(() => {
      document.addEventListener('mousedown', via, true);
      document.addEventListener('keydown', via, true);
    });
  }

  private menu() {
    if (this.margine.querySelector('.menu-alternative')) return;
    const voci = this.azioni.elenco(this.node.attrs.id);
    const m = document.createElement('div');
    m.className = 'menu-alternative galleggiante';
    m.setAttribute('role', 'menu');
    voci.forEach((v, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.className = v.centro ? 'al-centro' : '';
      const n = document.createElement('span');
      n.className = 'numero';
      n.textContent = String(i + 1);
      const t = document.createElement('span');
      t.className = 'estratto';
      t.textContent = v.estratto;
      b.append(n, t);
      b.onmousedown = (e) => {
        e.preventDefault();
        chiudi();
        if (!v.centro && v.id) this.azioni.portaAlCentro(this.node.attrs.id, v.id);
      };
      m.append(b);
    });
    this.margine.append(m);
    const via = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !m.contains(e.target as globalThis.Node)) chiudi();
    };
    const chiudi = () => {
      m.remove();
      document.removeEventListener('mousedown', via);
      document.removeEventListener('keydown', via);
    };
    setTimeout(() => {
      document.addEventListener('mousedown', via);
      document.addEventListener('keydown', via);
    });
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

const TRASFORMAZIONI: Record<string, [string, string, string][]> = {
  tabella: [
    ['Grafico', 'Barre, linee, torta, tabella curata', 'fase 3'],
    ['Slide', 'Titolo e grafico, grafico e punti', 'fase 4'],
  ],
  elenco: [['Slide', 'Titolo e punti, confronto', 'fase 4']],
  citazione: [['Slide', 'Citazione', 'fase 4']],
  immagine: [['Slide', 'Immagine con didascalia, solo immagine', 'fase 4']],
};

/** I punti trovati, disegnati sotto il testo dell'alternativa (che resta modificabile). */
function disegnaSegni(el: HTMLElement | null, area: HTMLTextAreaElement, ant: Anteprima) {
  if (!el) return;
  const segni = ant.segni ?? [];
  const firma = JSON.stringify([segni, ant.attuale, area.value === ant.testo]);
  if (el.dataset.firma === firma) return;
  el.dataset.firma = firma;
  // Mentre si scrive nell'alternativa i punti vecchi non varrebbero più: si tolgono.
  if (!segni.length || area.value !== ant.testo) return void el.replaceChildren();
  const pezzi: globalThis.Node[] = [];
  let i = 0;
  segni.forEach(([a, b], k) => {
    pezzi.push(document.createTextNode(ant.testo.slice(i, a)));
    const m = document.createElement('mark');
    m.className = 'trovato' + (k === ant.attuale ? ' attuale' : '');
    m.textContent = ant.testo.slice(a, b);
    pezzi.push(m);
    i = b;
  });
  pezzi.push(document.createTextNode(ant.testo.slice(i) + '\n'));
  el.replaceChildren(...pezzi);
}

function etichetta(a: Anteprima) {
  return `Alternativa ${a.posizione}/${a.totale}`;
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
            // Tabelle e codice restano senza formattazione: nel file non avrebbe dove andare.
            if (x !== y && y.attrs.grezzo && x.textContent === y.textContent) return false;
          }
          return true;
        },
      }),
    ];
  },
});

export type { EditorView };
