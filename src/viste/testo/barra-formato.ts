// Vista Testo · la barra di formattazione che compare sopra il testo selezionato.
// Segni (grassetto, corsivo, barrato, codice, link) e tipo del blocco (paragrafo, titoli,
// elenchi, citazione). È l'unico posto con dei pulsanti di formattazione: niente barra fissa.

import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import type { Destinazione } from '../../motori/traduttore-md';

interface AzioniBarra {
  tipo(v: Destinazione): void;
  tipoAttuale(): Destinazione | 'altro' | null;
  avvisa(m: string): void;
}

type Segno = 'bold' | 'italic' | 'strike' | 'code';

const SEGNI: [Segno, string, string][] = [
  ['bold', 'G', 'Grassetto · Ctrl+B'],
  ['italic', 'C', 'Corsivo · Ctrl+I'],
  ['strike', 'ab', 'Barrato · Ctrl+Maiusc+X'],
  ['code', '{ }', 'Monospazio nella frase: parole scritte come codice · Ctrl+E'],
];

const TIPI: [Destinazione, string, string][] = [
  ['testo', '¶', 'Paragrafo · Ctrl+Alt+0'],
  [1, 'T1', 'Titolo 1 · Ctrl+Alt+1'],
  [2, 'T2', 'Titolo 2 · Ctrl+Alt+2'],
  [3, 'T3', 'Titolo 3 · Ctrl+Alt+3'],
  ['elenco', '•', 'Elenco puntato · Ctrl+Maiusc+8'],
  ['elenco-numerato', '1.', 'Elenco numerato · Ctrl+Maiusc+7'],
  ['citazione', '“', 'Citazione · Ctrl+Maiusc+9'],
  ['codice', 'Blocco codice', 'Tutto il paragrafo diventa un blocco di codice, con i numeri di riga · Ctrl+Alt+C'],
];

const ICONA_LINK =
  '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6.5 9.5l3-3"/><path d="M7 4.5l1.2-1.2a2.6 2.6 0 013.7 3.7L10.7 8.2"/><path d="M9 11.5l-1.2 1.2a2.6 2.6 0 01-3.7-3.7L5.3 7.8"/></svg>';

export class BarraFormato {
  private el: HTMLElement;
  private pulsanti = new Map<string, HTMLButtonElement>();
  private campo: HTMLInputElement;
  private modoLink = false;
  private trascina = false;
  private smetti: () => void;

  constructor(
    private editor: Editor,
    private contenitore: HTMLElement,
    private azioni: AzioniBarra,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'barra-formato galleggiante';
    this.el.setAttribute('role', 'toolbar');
    this.el.setAttribute('aria-label', 'Formattazione');
    this.el.hidden = true;

    const gruppo = (cls: string) => {
      const g = document.createElement('div');
      g.className = 'gruppo ' + cls;
      this.el.append(g);
      return g;
    };
    const segni = gruppo('segni');
    for (const [s, testo, titolo] of SEGNI) segni.append(this.pulsante(s, testo, titolo, () => this.segno(s)));
    const link = this.pulsante('link', '', 'Link', () => this.apriLink());
    link.innerHTML = ICONA_LINK;
    segni.append(link);
    const tipi = gruppo('tipi');
    for (const [v, testo, titolo] of TIPI) tipi.append(this.pulsante('tipo-' + v, testo, titolo, () => this.azioni.tipo(v)));

    // Il campo per l'indirizzo del link prende il posto dei pulsanti.
    const g = gruppo('campo-link');
    this.campo = document.createElement('input');
    this.campo.type = 'url';
    this.campo.placeholder = 'Incolla l’indirizzo e premi Invio';
    this.campo.setAttribute('aria-label', 'Indirizzo del link');
    this.campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.applicaLink(this.campo.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.chiudiLink();
      }
    });
    this.campo.addEventListener('blur', () => setTimeout(() => this.modoLink && !this.el.contains(document.activeElement) && this.chiudiLink(false)));
    const togli = this.pulsante('togli-link', 'Togli', 'Togli il link', () => this.applicaLink(''));
    g.append(this.campo, togli);

    contenitore.append(this.el);
    // Mentre si trascina il mouse per selezionare la barra non compare: arriva al rilascio.
    const giu = (e: MouseEvent) => {
      if (e.button !== 0 || this.el.contains(e.target as Node)) return;
      this.trascina = true;
      this.el.hidden = true;
    };
    const su = () => {
      if (!this.trascina) return;
      this.trascina = false;
      requestAnimationFrame(() => this.aggiorna());
    };
    editor.view.dom.addEventListener('mousedown', giu);
    window.addEventListener('mouseup', su);
    const aggiorna = () => this.aggiorna();
    editor.on('selectionUpdate', aggiorna);
    editor.on('transaction', aggiorna);
    editor.on('focus', aggiorna);
    editor.on('blur', aggiorna);
    const scorri = () => this.aggiorna();
    window.addEventListener('resize', scorri);
    this.smetti = () => {
      editor.off('selectionUpdate', aggiorna);
      editor.off('transaction', aggiorna);
      editor.off('focus', aggiorna);
      editor.off('blur', aggiorna);
      window.removeEventListener('resize', scorri);
      editor.view.dom.removeEventListener('mousedown', giu);
      window.removeEventListener('mouseup', su);
    };
  }

  distruggi() {
    this.smetti();
    this.el.remove();
  }

  private pulsante(chiave: string, testo: string, titolo: string, fn: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pulsante-formato ' + chiave;
    b.textContent = testo;
    b.title = titolo;
    b.setAttribute('aria-label', titolo.split(' · ')[0]);
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      e.preventDefault();
      fn();
    });
    this.pulsanti.set(chiave, b);
    return b;
  }

  private inBloccoGrezzo(): boolean {
    const $f = this.editor.state.selection.$from;
    return $f.depth >= 1 && !!$f.node(1).attrs.grezzo;
  }

  private segno(s: Segno) {
    if (this.inBloccoGrezzo()) return this.azioni.avvisa('in tabelle e codice il testo resta senza formattazione');
    const c = this.editor.chain().focus();
    ({ bold: () => c.toggleBold(), italic: () => c.toggleItalic(), strike: () => c.toggleStrike(), code: () => c.toggleCode() })[s]().run();
  }

  apriLink() {
    if (this.inBloccoGrezzo()) return this.azioni.avvisa('in tabelle e codice il testo resta senza formattazione');
    this.modoLink = true;
    this.campo.value = this.editor.getAttributes('link').href ?? '';
    this.el.classList.add('modo-link');
    this.campo.focus();
    this.campo.select();
  }

  private chiudiLink(rifocalizza = true) {
    this.modoLink = false;
    this.el.classList.remove('modo-link');
    if (rifocalizza) this.editor.commands.focus();
    this.aggiorna();
  }

  private applicaLink(valore: string) {
    const v = valore.trim();
    const { from, to } = this.editor.state.selection;
    const tipo = this.editor.schema.marks.link;
    let tr = this.editor.state.tr.removeMark(from, to, tipo);
    if (v) {
      // "esempio.it" diventa "https://esempio.it"; indirizzi email e rimandi interni (#…) restano.
      const href = /^[a-z][a-z0-9+.-]*:|^#|^\//i.test(v) ? v : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'mailto:' + v : 'https://' + v;
      tr = tr.addMark(from, to, tipo.create({ href }));
    }
    this.editor.view.dispatch(tr);
    this.chiudiLink();
  }

  private aggiorna() {
    const { state, view } = this.editor;
    const sel = state.selection;
    const attiva = this.modoLink || (!this.trascina && this.editor.isFocused && !sel.empty && sel.$from.depth >= 1);
    if (!attiva) {
      this.el.hidden = true;
      return;
    }
    // Stato dei pulsanti.
    for (const [s] of SEGNI) this.pulsanti.get(s)!.setAttribute('aria-pressed', String(this.editor.isActive(s)));
    this.pulsanti.get('link')!.setAttribute('aria-pressed', String(this.editor.isActive('link')));
    this.pulsanti.get('togli-link')!.hidden = !this.editor.isActive('link');
    const stessoBlocco = sel.$from.index(0) === sel.$to.index(0);
    const attuale = stessoBlocco ? this.azioni.tipoAttuale() : null;
    for (const [v] of TIPI) {
      const b = this.pulsanti.get('tipo-' + v)!;
      b.setAttribute('aria-pressed', String(attuale === v));
      b.disabled = !stessoBlocco || attuale === 'altro';
    }
    this.el.hidden = false;

    // Posizione: sopra la selezione, centrata; sotto se in alto non c'è posto.
    const a = view.coordsAtPos(sel.from);
    const b = view.coordsAtPos(sel.to);
    const box = this.contenitore.getBoundingClientRect();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const centro = a.top === b.top ? (a.left + b.left) / 2 : a.left + 40;
    let left = centro - box.left - w / 2;
    left = Math.max(8, Math.min(box.width - w - 8, left));
    let top = a.top - box.top - h - 8;
    if (a.top - h - 8 < 56) top = b.bottom - box.top + 8;
    this.el.style.left = left + 'px';
    this.el.style.top = top + 'px';
  }
}

// ---------------------------------------------------------------------------
// Il menu del clic destro: le stesse azioni della barra, anche senza selezione, con le
// scorciatoie scritte accanto (così si imparano). Maiusc+clic destro apre il menu del browser
// (serve per le correzioni dell'ortografia).

interface AzioniMenu extends AzioniBarra {
  link(): void;
  alternativa(): void;
  nota(): void;
  immagine(): void;
  /** Il cursore è nella didascalia di un'immagine: che cosa si può fare; altrimenti null. */
  figura(): { cambia(): void; togli(): void } | null;
}

type Voce = { etichetta: string; tasti?: string; fa: () => void; attiva?: boolean; spenta?: boolean } | '-';

export class MenuContestuale {
  private el: HTMLElement | null = null;
  private via = (e: Event) => {
    if (e instanceof KeyboardEvent ? e.key === 'Escape' : !this.el?.contains(e.target as Node)) this.chiudi();
  };

  constructor(
    private editor: Editor,
    private contenitore: HTMLElement,
    private azioni: AzioniMenu,
  ) {
    editor.view.dom.addEventListener('contextmenu', this.apri);
  }

  distruggi() {
    this.editor.view.dom.removeEventListener('contextmenu', this.apri);
    this.chiudi();
  }

  private apri = (e: MouseEvent) => {
    if (e.shiftKey) return; // menu del browser
    e.preventDefault();
    this.chiudi();
    const ed = this.editor;
    this.cursoreQui(e);
    const sel = ed.state.selection;
    const grezzo = sel.$from.depth >= 1 && !!sel.$from.node(1).attrs.grezzo;
    const tipo = sel.$from.index(0) === sel.$to.index(0) ? this.azioni.tipoAttuale() : null;
    const segno = (nome: Segno, etichetta: string, tasti: string): Voce => ({
      etichetta,
      tasti,
      attiva: ed.isActive(nome),
      spenta: grezzo,
      fa: () => {
        const c = ed.chain().focus();
        ({ bold: () => c.toggleBold(), italic: () => c.toggleItalic(), strike: () => c.toggleStrike(), code: () => c.toggleCode() })[nome]().run();
      },
    });
    const blocco = (v: Destinazione, etichetta: string, tasti: string): Voce => ({ etichetta, tasti, attiva: tipo === v, spenta: !tipo || (tipo === 'altro'), fa: () => this.azioni.tipo(v) });
    const esegui = (cmd: string) => () => {
      ed.commands.focus();
      if (!document.execCommand(cmd)) this.azioni.avvisa(`usa ${cmd === 'paste' ? 'Ctrl+V' : cmd === 'copy' ? 'Ctrl+C' : 'Ctrl+X'}`);
    };
    const figura = this.azioni.figura();
    const voci: Voce[] = [
      { etichetta: 'Taglia', tasti: 'Ctrl+X', spenta: sel.empty, fa: esegui('cut') },
      { etichetta: 'Copia', tasti: 'Ctrl+C', spenta: sel.empty, fa: esegui('copy') },
      {
        etichetta: 'Incolla',
        tasti: 'Ctrl+V',
        fa: () => {
          ed.commands.focus();
          navigator.clipboard?.readText?.().then(
            (t) => ed.view.someProp('handlePaste', (f) => f(ed.view, new ClipboardEvent('paste', { clipboardData: datiDa(t) }), ed.state.doc.slice(0, 0))),
            () => this.azioni.avvisa('il browser non permette di incollare dal menu: usa Ctrl+V'),
          );
        },
      },
      '-',
      segno('bold', 'Grassetto', 'Ctrl+B'),
      segno('italic', 'Corsivo', 'Ctrl+I'),
      segno('strike', 'Barrato', 'Ctrl+Maiusc+X'),
      segno('code', 'Monospazio nella frase', 'Ctrl+E'),
      { etichetta: 'Link…', spenta: sel.empty || grezzo, attiva: ed.isActive('link'), fa: () => this.azioni.link() },
      '-',
      blocco('testo', 'Paragrafo', 'Ctrl+Alt+0'),
      blocco(1, 'Titolo 1', 'Ctrl+Alt+1'),
      blocco(2, 'Titolo 2', 'Ctrl+Alt+2'),
      blocco(3, 'Titolo 3', 'Ctrl+Alt+3'),
      blocco('elenco', 'Elenco puntato', 'Ctrl+Maiusc+8'),
      blocco('elenco-numerato', 'Elenco numerato', 'Ctrl+Maiusc+7'),
      blocco('citazione', 'Citazione', 'Ctrl+Maiusc+9'),
      blocco('codice', 'Blocco di codice', 'Ctrl+Alt+C'),
      '-',
      { etichetta: 'Nota', tasti: 'Ctrl+Alt+F', spenta: grezzo, fa: () => this.azioni.nota() },
      ...(figura
        ? [
            { etichetta: 'Cambia immagine…', fa: () => figura.cambia() },
            { etichetta: 'Togli immagine', fa: () => figura.togli() },
          ]
        : [{ etichetta: 'Immagine…', tasti: 'Ctrl+Alt+I', fa: () => this.azioni.immagine() }]),
      { etichetta: 'Nuova alternativa accanto', tasti: '+', fa: () => this.azioni.alternativa() },
    ];

    const m = document.createElement('div');
    m.className = 'menu-contestuale galleggiante';
    m.setAttribute('role', 'menu');
    for (const v of voci) {
      if (v === '-') {
        const s = document.createElement('div');
        s.className = 'separatore';
        m.append(s);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'voce' + (v.attiva ? ' attiva' : '');
      b.setAttribute('role', 'menuitem');
      b.disabled = !!v.spenta;
      b.innerHTML = '<span class="segno-attivo"></span><span class="nome"></span><span class="tasti"></span>';
      (b.children[0] as HTMLElement).textContent = v.attiva ? '✓' : '';
      (b.children[1] as HTMLElement).textContent = v.etichetta;
      (b.children[2] as HTMLElement).textContent = v.tasti ?? '';
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.chiudi();
        v.fa();
      });
      m.append(b);
    }
    const nota = document.createElement('div');
    nota.className = 'nota-menu';
    nota.textContent = 'Maiusc+clic destro: menu del browser (correzioni)';
    m.append(nota);
    this.contenitore.append(m);
    // Posizione: dove si è cliccato, dentro la finestra.
    // Il limite in basso è l'area di lavoro (sopra la barra), non la finestra intera; se il menu
    // non ci sta neanche spostato in su, si accorcia e scorre.
    const box = this.contenitore.getBoundingClientRect();
    const area = (this.contenitore.closest('.scorrimento') as HTMLElement | null)?.getBoundingClientRect();
    const alto = Math.max(8, area?.top ?? 0) + 8;
    const basso = Math.min(window.innerHeight, area?.bottom ?? window.innerHeight) - 8;
    m.style.maxHeight = basso - alto + 'px';
    const x = Math.min(e.clientX, window.innerWidth - m.offsetWidth - 8);
    const y = Math.max(alto, Math.min(e.clientY, basso - m.offsetHeight));
    m.style.left = x - box.left + 'px';
    m.style.top = y - box.top + 'px';
    this.el = m;
    setTimeout(() => {
      document.addEventListener('mousedown', this.via, true);
      document.addEventListener('keydown', this.via, true);
    });
  };

  /**
   * Il menu vale per il punto cliccato. Il browser sposta il cursore, ma l'editor lo viene a sapere
   * dopo: qui lo si porta subito. Una selezione su cui si clicca resta com'è.
   */
  private cursoreQui(e: MouseEvent) {
    const { view, state } = this.editor;
    const figura = (e.target as Element).closest?.('.figura');
    const didascalia = figura?.closest('.riga')?.querySelector('.centro');
    const pos = didascalia ? view.posAtDOM(didascalia, didascalia.childNodes.length) : view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos;
    if (pos === undefined || pos < 0) return;
    const { from, to } = state.selection;
    if (pos >= from && pos <= to) return;
    view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(Math.min(pos, state.doc.content.size)))));
  }

  private chiudi() {
    this.el?.remove();
    this.el = null;
    document.removeEventListener('mousedown', this.via, true);
    document.removeEventListener('keydown', this.via, true);
  }
}

function datiDa(t: string): DataTransfer {
  const d = new DataTransfer();
  d.setData('text/plain', t);
  return d;
}
