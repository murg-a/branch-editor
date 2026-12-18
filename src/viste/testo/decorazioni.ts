// Vista Testo · segni disegnati sopra il testo, che non fanno parte del testo:
// - i pallini e i numeri delle voci degli elenchi (nel file sono "- " e "1. ");
// - i numeri di riga e le linee di rientro nei blocchi di codice;
// - il triangolo per richiudere un titolo, e le righe nascoste sotto un titolo chiuso.
// Nessuno di questi segni cambia il documento: chiudere un titolo è uno stato della vista.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export const PIEGA = new PluginKey('piegatura');

// ---------------------------------------------------------------- elenchi

/** Codice: numero di riga nel margine e linee verticali per ogni livello di rientro (2 spazi). */
function segniCodice(n: PMNode, off: number, out: Decoration[]) {
  const testo = n.textContent;
  let k = 1;
  let i = 0;
  for (;;) {
    const numero = String(k);
    out.push(
      Decoration.widget(off + 1 + i, () => {
        const s = document.createElement('span');
        s.className = 'numero-riga';
        s.textContent = numero;
        s.contentEditable = 'false';
        s.setAttribute('aria-hidden', 'true');
        return s;
      }, { side: -1, key: `n${numero}`, ignoreSelection: true }),
    );
    const j = testo.indexOf('\n', i);
    const fine = j < 0 ? testo.length : j;
    let spazi = 0;
    while (i + spazi < fine && testo[i + spazi] === ' ') spazi++;
    if (spazi >= 2) out.push(Decoration.inline(off + 1 + i, off + 1 + i + spazi - (spazi % 2), { class: 'rientro' }));
    if (j < 0) break;
    i = j + 1;
    k++;
  }
}

function segniElenchi(doc: PMNode): Decoration[] {
  const out: Decoration[] = [];
  doc.forEach((n, off) => segniNodo(n, off, out));
  return out;
}

/** Elementi del corpo cambiati da una transazione che non cambia il loro numero (es. battitura). */
function cambiati(prima: PMNode, dopo: PMNode): number[] | null {
  if (prima.childCount !== dopo.childCount) return null;
  const out: number[] = [];
  for (let i = 0; i < dopo.childCount; i++) if (prima.child(i) !== dopo.child(i)) out.push(i);
  return out;
}

function posizioni(doc: PMNode): number[] {
  const p: number[] = [];
  doc.forEach((_n, off) => p.push(off));
  return p;
}

function segniNodo(n: PMNode, off: number, out: Decoration[]) {
  const b = n.attrs.blocco as { tipo: string; numerato?: boolean; inizio?: number; delim?: string; intro?: boolean } | null;
  if (n.type.name === 'riga' && b?.tipo === 'codice') return segniCodice(n, off, out);
  if (n.type.name !== 'riga' || b?.tipo !== 'elenco') return;
  const testo = n.textContent;
  let k = 0;
  let i = 0;
  // La frase introduttiva (prima riga) non ha il pallino.
  if (b.intro) {
    const j = testo.indexOf('\n');
    if (j < 0) return;
    i = j + 1;
  }
  for (;;) {
    const etichetta = b.numerato ? `${(b.inizio ?? 1) + k}${b.delim ?? '.'}` : '•';
    out.push(
      Decoration.widget(off + 1 + i, () => {
        const s = document.createElement('span');
        s.className = 'segno-voce';
        s.textContent = etichetta;
        s.contentEditable = 'false';
        return s;
      }, { side: -1, key: `v${etichetta}`, ignoreSelection: true }),
    );
    const j = testo.indexOf('\n', i);
    if (j < 0) break;
    i = j + 1;
    k++;
  }
}

export const SegniBlocchi = Extension.create({
  name: 'segniBlocchi',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('segniBlocchi'),
        state: {
          init: (_, s: EditorState) => DecorationSet.create(s.doc, segniElenchi(s.doc)),
          apply: (tr, vecchio, _p, s) => {
            if (!tr.docChanged) return vecchio;
            // Battitura: si ridisegnano solo i segni delle righe cambiate (il documento può essere lungo).
            const k = cambiati(tr.before, s.doc);
            if (!k || k.length > 20) return DecorationSet.create(s.doc, segniElenchi(s.doc));
            let set = vecchio.map(tr.mapping, s.doc);
            const pos = posizioni(s.doc);
            for (const i of k) {
              const n = s.doc.child(i);
              set = set.remove(set.find(pos[i], pos[i] + n.nodeSize));
              const nuovi: Decoration[] = [];
              segniNodo(n, pos[i], nuovi);
              set = set.add(s.doc, nuovi);
            }
            return set;
          },
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------- titoli richiudibili

/** Crea l'estensione; `piegati` è l'insieme dei titoli chiusi, tenuto dalla vista. */
export function creaPiegatura(piegati: Set<string>, cambia: (id: string) => void) {
  const calcola = (doc: PMNode): DecorationSet => {
    const out: Decoration[] = [];
    let chiusoLivello = 0; // 0 = niente da nascondere
    let contaDa: { pos: number; n: number } | null = null;
    const chiudiConta = () => {
      if (!contaDa) return;
      const { pos, n } = contaDa;
      out.push(
        Decoration.widget(pos, () => {
          const s = document.createElement('span');
          s.className = 'conta-piegati';
          s.contentEditable = 'false';
          s.textContent = n === 1 ? '1 paragrafo' : `${n} paragrafi`;
          return s;
        }, { side: 1, key: `c${n}`, ignoreSelection: true }),
      );
      contaDa = null;
    };
    doc.forEach((n, off) => {
      if (n.type.name === 'titolo') {
        const livello = n.attrs.livello as number;
        if (chiusoLivello && livello <= chiusoLivello) {
          chiusoLivello = 0;
          chiudiConta();
        }
        if (chiusoLivello) {
          out.push(Decoration.node(off, off + n.nodeSize, { class: 'piegato' }));
          if (contaDa) contaDa.n++;
          return;
        }
        const id = n.attrs.id as string;
        const chiuso = piegati.has(id);
        out.push(
          Decoration.widget(off + 1, () => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'piega' + (chiuso ? ' chiuso' : '');
            b.contentEditable = 'false';
            b.title = chiuso ? 'Mostra la sezione' : 'Richiudi la sezione';
            b.setAttribute('aria-label', b.title);
            b.setAttribute('aria-expanded', String(!chiuso));
            b.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3l3 4 3-4z"/></svg>';
            b.addEventListener('mousedown', (e) => e.preventDefault());
            b.addEventListener('click', (e) => {
              e.preventDefault();
              cambia(id);
            });
            return b;
          }, { side: -1, key: `p${id}${chiuso}`, ignoreSelection: true }),
        );
        if (chiuso) {
          out.push(Decoration.node(off, off + n.nodeSize, { class: 'titolo-chiuso' }));
          chiusoLivello = livello;
          contaDa = { pos: off + n.nodeSize - 1, n: 0 };
        }
        return;
      }
      if (chiusoLivello) {
        out.push(Decoration.node(off, off + n.nodeSize, { class: 'piegato' }));
        if (contaDa) contaDa.n++;
      }
    });
    chiudiConta();
    return DecorationSet.create(doc, out);
  };
  return Extension.create({
    name: 'piegatura',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: PIEGA,
          state: {
            init: (_, s: EditorState) => calcola(s.doc),
            apply: (tr, vecchio, _p, s) => {
              if (tr.getMeta(PIEGA)) return calcola(s.doc);
              if (!tr.docChanged) return vecchio;
              // Se cambia solo il testo di paragrafi (non titoli né l'ordine), basta spostare i segni.
              const k = cambiati(tr.before, s.doc);
              if (k && k.every((i) => s.doc.child(i).type.name !== 'titolo' && tr.before.child(i).type.name !== 'titolo')) return vecchio.map(tr.mapping, s.doc);
              return calcola(s.doc);
            },
          },
          props: {
            decorations(state) {
              return this.getState(state);
            },
          },
        }),
      ];
    },
  });
}

// ---------------------------------------------------------------- numeri della vista Struttura

/**
 * Numeri dei titoli (1. / 1.1) e dei paragrafi (§) come attributi data-num delle righe: il foglio
 * li mostra nel margine solo con la vista Struttura accesa (è solo CSS, il testo non cambia).
 * Si ricalcolano quando cambia la struttura (righe nuove, titoli, centri svuotati), non a ogni tasto.
 */
function numeri(doc: PMNode): DecorationSet {
  const out: Decoration[] = [];
  const contatori = [0, 0, 0, 0, 0, 0];
  let s = 0;
  doc.forEach((n, off) => {
    if (n.type.name === 'titolo') {
      const liv = Math.max(1, Math.min(6, n.attrs.livello as number));
      contatori[liv - 1]++;
      for (let k = liv; k < 6; k++) contatori[k] = 0;
      const parti = contatori.slice(0, liv);
      while (parti.length > 1 && parti[0] === 0) parti.shift();
      out.push(Decoration.node(off, off + n.nodeSize, { 'data-num': parti.length === 1 ? `${parti[0]}.` : parti.join('.'), 'data-md': '#'.repeat(liv) }));
    } else if (n.type.name === 'riga' && !n.attrs.vuoto) {
      out.push(Decoration.node(off, off + n.nodeSize, { 'data-num': String(++s) }));
    }
  });
  return DecorationSet.create(doc, out);
}

export const NumeriStruttura = Extension.create({
  name: 'numeriStruttura',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('numeriStruttura'),
        state: {
          init: (_, s: EditorState) => numeri(s.doc),
          apply: (tr, vecchio, _p, s) => {
            if (!tr.docChanged) return vecchio;
            const k = cambiati(tr.before, s.doc);
            const uguale = (i: number) => {
              const a = tr.before.child(i);
              const b = s.doc.child(i);
              return a.type === b.type && b.type.name === 'riga' && a.attrs.vuoto === b.attrs.vuoto;
            };
            if (!k || !k.every(uguale)) return numeri(s.doc);
            // Battitura: i numeri restano. Se una riga è stata ridisegnata da capo (annulla, mappa)
            // il suo segno si perde nello spostamento: allora si ricalcola tutto.
            const set = vecchio.map(tr.mapping, s.doc);
            const pos = posizioni(s.doc);
            for (const i of k) if (!s.doc.child(i).attrs.vuoto && !set.find(pos[i], pos[i] + 1).some((d) => d.from === pos[i])) return numeri(s.doc);
            return set;
          },
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------- riga dove si scrive

/** Segna con la classe "qui" la riga (o il titolo) dove sta il cursore: serve alla concentrazione. */
export const RigaAttuale = Extension.create({
  name: 'rigaAttuale',
  addProseMirrorPlugins() {
    const calcola = (s: EditorState): { i: number; set: DecorationSet } => {
      const $p = s.selection.$head;
      if ($p.depth < 1) return { i: -1, set: DecorationSet.empty };
      const i = $p.index(0);
      const da = $p.before(1);
      return { i, set: DecorationSet.create(s.doc, [Decoration.node(da, da + $p.node(1).nodeSize, { class: 'qui' })]) };
    };
    return [
      new Plugin({
        key: new PluginKey('rigaAttuale'),
        state: {
          init: (_, s: EditorState) => calcola(s),
          apply: (tr, vecchio, _p, s) => {
            if (!tr.docChanged && !tr.selectionSet) return vecchio;
            const $p = s.selection.$head;
            if (!tr.docChanged && $p.depth >= 1 && $p.index(0) === vecchio.i) return vecchio;
            return calcola(s);
          },
        },
        props: {
          decorations(state) {
            return this.getState(state)?.set;
          },
        },
      }),
    ];
  },
});
