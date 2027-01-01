// Vista Testo · richiami delle note
// Nel testo un richiamo è "[^etichetta]"; nel foglio si vede come un numeretto in alto (1, 2, 3…),
// contato nell'ordine del testo principale. Le frecce lo saltano in un colpo, ⌫ e Canc lo
// cancellano intero (la nota resta nel pannello, "senza richiamo", finché non la si elimina).
// Nella vista Struttura si vede com'è scritto.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export const NOTE = new PluginKey<DecorationSet>('richiami');
const RICHIAMO = /\[\^([^\]\s]+)\](?!:)/g;

/** I richiami di un testo: [inizio, fine, etichetta]. */
export function richiamiIn(t: string): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (const m of t.matchAll(RICHIAMO)) out.push([m.index!, m.index! + m[0].length, m[1]]);
  return out;
}

function disegna(doc: PMNode): DecorationSet {
  const numeri = new Map<string, number>();
  const out: Decoration[] = [];
  doc.forEach((n, off) => {
    const t = n.textContent;
    if (!t.includes('[^')) return;
    for (const [a, b, e] of richiamiIn(t)) {
      if (!numeri.has(e)) numeri.set(e, numeri.size + 1);
      out.push(Decoration.inline(off + 1 + a, off + 1 + b, { class: 'richiamo', 'data-n': String(numeri.get(e)), 'data-etichetta': e, title: 'Nota ' + numeri.get(e) + ' · clic per scriverla' }));
    }
  });
  return DecorationSet.create(doc, out);
}

/** Cambia qualcosa per i richiami? Solo se un paragrafo toccato ne aveva o ne ha. */
function tocca(tr: Transaction): boolean {
  const a = tr.before;
  const b = tr.doc;
  if (a.childCount !== b.childCount) return true;
  for (let i = 0; i < b.childCount; i++) {
    const x = a.child(i);
    const y = b.child(i);
    if (x !== y && (x.textContent.includes('[^') || y.textContent.includes('[^'))) return true;
  }
  return false;
}

/** Il richiamo che tocca la posizione del cursore dal lato indicato (-1 prima, +1 dopo). */
function richiamoAccanto(state: EditorState, lato: -1 | 1): { da: number; a: number } | null {
  const { $head, empty } = state.selection;
  if (!empty || $head.depth < 1) return null;
  const n = $head.parent;
  const inizio = $head.start();
  const k = $head.parentOffset;
  for (const [a, b] of richiamiIn(n.textContent)) {
    if (lato < 0 ? b === k || (a < k && k < b) : a === k || (a < k && k < b)) return { da: inizio + a, a: inizio + b };
  }
  return null;
}

export function creaRichiami(apri: (etichetta: string) => void) {
  return Extension.create({
    name: 'richiamiNote',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key: NOTE,
          state: {
            init: (_c, s) => disegna(s.doc),
            apply: (tr, v) => (!tr.docChanged ? v : tocca(tr) ? disegna(tr.doc) : v.map(tr.mapping, tr.doc)),
          },
          props: {
            decorations: (s) => NOTE.getState(s),
            handleKeyDown(view: EditorView, e: KeyboardEvent) {
              if (e.ctrlKey || e.metaKey || e.altKey) return false;
              if (document.querySelector('.app.struttura')) return false;
              const s = view.state;
              const salta = (lato: -1 | 1) => {
                const r = richiamoAccanto(s, lato);
                if (!r) return false;
                const p = e.shiftKey ? null : lato < 0 ? r.da : r.a;
                if (p === null) return false;
                view.dispatch(s.tr.setSelection(TextSelection.create(s.doc, p)));
                return true;
              };
              if (e.key === 'ArrowLeft') return salta(-1);
              if (e.key === 'ArrowRight') return salta(1);
              if (e.key === 'Backspace' || e.key === 'Delete') {
                const r = richiamoAccanto(s, e.key === 'Backspace' ? -1 : 1);
                if (!r) return false;
                view.dispatch(s.tr.delete(r.da, r.a));
                return true;
              }
              return false;
            },
            handleClick(_view, _pos, e) {
              const el = (e.target as HTMLElement).closest?.('.richiamo') as HTMLElement | null;
              if (!el?.dataset.etichetta || document.querySelector('.app.struttura')) return false;
              apri(el.dataset.etichetta);
              return true;
            },
          },
        }),
      ];
    },
  });
}
