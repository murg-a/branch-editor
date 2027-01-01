// Vista Testo · citazioni
// Nel testo una citazione è "[@rossi2020, p. 12]"; nel foglio si vede composta, "(Rossi 2020, p. 12)",
// con i dati delle fonti. Come i richiami delle note: le frecce la saltano, ⌫ e Canc la cancellano
// intera, il clic apre la fonte nel pannello. Nella vista Struttura si vede com'è scritta.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { citazioneComposta, trovaCitazioni, type Fonte } from '../../motori/bibliografia';

export const CITAZIONI = new PluginKey<DecorationSet>('citazioni');
/** Meta della transazione: le fonti sono cambiate, si ridisegna. */
export const FONTI_CAMBIATE = 'fontiCambiate';

function disegna(doc: PMNode, fonti: ReadonlyMap<string, Fonte>): DecorationSet {
  const out: Decoration[] = [];
  doc.forEach((n, off) => {
    const t = n.textContent;
    if (!t.includes('@') || n.attrs.grezzo) return;
    for (const c of trovaCitazioni(t)) {
      const { testo, mancanti } = citazioneComposta(c, fonti);
      out.push(
        Decoration.inline(off + 1 + c.inizio, off + 1 + c.fine, {
          class: 'citazione' + (mancanti.length ? ' mancante' : ''),
          'data-testo': testo,
          'data-codice': c.voci[0].codice,
          title: mancanti.length ? 'Fonte non trovata fra le Fonti: ' + mancanti.join(', ') : 'Clic per vedere la fonte',
        }),
      );
    }
  });
  return DecorationSet.create(doc, out);
}

function tocca(tr: Transaction): boolean {
  const a = tr.before;
  const b = tr.doc;
  if (a.childCount !== b.childCount) return true;
  for (let i = 0; i < b.childCount; i++) {
    const x = a.child(i);
    const y = b.child(i);
    if (x !== y && (x.textContent.includes('@') || y.textContent.includes('@'))) return true;
  }
  return false;
}

function accanto(state: EditorState, lato: -1 | 1): { da: number; a: number } | null {
  const { $head, empty } = state.selection;
  if (!empty || $head.depth < 1 || $head.parent.attrs.grezzo) return null;
  const k = $head.parentOffset;
  for (const c of trovaCitazioni($head.parent.textContent)) {
    const a = c.inizio;
    const b = c.fine;
    if (lato < 0 ? b === k || (a < k && k < b) : a === k || (a < k && k < b)) return { da: $head.start() + a, a: $head.start() + b };
  }
  return null;
}

export function creaCitazioni(fonti: () => ReadonlyMap<string, Fonte>, apri: (codice: string) => void) {
  return Extension.create({
    name: 'citazioniBranch',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key: CITAZIONI,
          state: {
            init: (_c, s) => disegna(s.doc, fonti()),
            apply: (tr, v) => (tr.getMeta(FONTI_CAMBIATE) || (tr.docChanged && tocca(tr)) ? disegna(tr.doc, fonti()) : tr.docChanged ? v.map(tr.mapping, tr.doc) : v),
          },
          props: {
            decorations: (s) => CITAZIONI.getState(s),
            handleKeyDown(view: EditorView, e: KeyboardEvent) {
              if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
              if (document.querySelector('.app.struttura')) return false;
              const s = view.state;
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                const r = accanto(s, e.key === 'ArrowLeft' ? -1 : 1);
                if (!r) return false;
                view.dispatch(s.tr.setSelection(TextSelection.create(s.doc, e.key === 'ArrowLeft' ? r.da : r.a)));
                return true;
              }
              if (e.key === 'Backspace' || e.key === 'Delete') {
                const r = accanto(s, e.key === 'Backspace' ? -1 : 1);
                if (!r) return false;
                view.dispatch(s.tr.delete(r.da, r.a));
                return true;
              }
              return false;
            },
            handleClick(_v, _p, e) {
              const el = (e.target as HTMLElement).closest?.('.citazione') as HTMLElement | null;
              if (!el?.dataset.codice || document.querySelector('.app.struttura')) return false;
              apri(el.dataset.codice);
              return true;
            },
          },
        }),
      ];
    },
  });
}
