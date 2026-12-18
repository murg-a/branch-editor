// Vista Testo · ricerca
// Evidenzia nel foglio le parole trovate (tutte tenui, quella di adesso più forte). Sono solo
// segni disegnati sopra il testo: non cambiano il documento. Mentre si scrive si ricalcolano
// solo i paragrafi toccati.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { trovaInTesto, type Opzioni } from '../../servizi/ricerca';

export interface Cerca {
  testo: string;
  opzioni: Pick<Opzioni, 'maiuscole' | 'paroleIntere'>;
  /** Il risultato di adesso: riga o titolo, e quante volte è già stato trovato prima lì dentro. */
  attuale: { id: string; numero: number } | null;
}

interface Stato extends Cerca {
  decorazioni: DecorationSet;
}

export const RICERCA = new PluginKey<Stato>('ricerca');

const VUOTA: Cerca = { testo: '', opzioni: { maiuscole: false, paroleIntere: false }, attuale: null };

function segniNodo(c: Cerca, n: PMNode, off: number, out: Decoration[]) {
  if (n.type.name !== 'riga' && n.type.name !== 'titolo') return;
  const id = n.attrs.id;
  const qui = c.attuale && c.attuale.id === id ? c.attuale.numero : -1;
  trovaInTesto(n.textContent, c.testo, c.opzioni).forEach(([a, b], k) => {
    const attuale = k === qui;
    out.push(Decoration.inline(off + 1 + a, off + 1 + b, { class: attuale ? 'trovato attuale' : 'trovato' }));
  });
}

function tutti(c: Cerca, doc: PMNode): DecorationSet {
  if (!c.testo) return DecorationSet.empty;
  const out: Decoration[] = [];
  doc.forEach((n, off) => segniNodo(c, n, off, out));
  return DecorationSet.create(doc, out);
}

function aggiorna(v: Stato, tr: Transaction, stato: EditorState): Stato {
  const prima = tr.before;
  const dopo = stato.doc;
  if (prima.childCount !== dopo.childCount) return { ...v, decorazioni: tutti(v, dopo) };
  let d = v.decorazioni.map(tr.mapping, dopo);
  dopo.forEach((n, off, i) => {
    if (n === prima.child(i)) return;
    const nuovi: Decoration[] = [];
    segniNodo(v, n, off, nuovi);
    d = d.remove(d.find(off, off + n.nodeSize)).add(dopo, nuovi);
  });
  return { ...v, decorazioni: d };
}

export const Ricerca = Extension.create({
  name: 'ricercaBranch',
  addProseMirrorPlugins() {
    return [
      new Plugin<Stato>({
        key: RICERCA,
        state: {
          init: () => ({ ...VUOTA, decorazioni: DecorationSet.empty }),
          apply(tr, v, _vecchio, stato) {
            const m = tr.getMeta(RICERCA) as Partial<Cerca> | undefined;
            if (m) {
              const n = { ...v, ...m };
              return { ...n, decorazioni: tutti(n, stato.doc) };
            }
            if (!tr.docChanged || !v.testo) return v;
            return aggiorna(v, tr, stato);
          },
        },
        props: {
          decorations: (stato) => RICERCA.getState(stato)?.decorazioni,
        },
      }),
    ];
  },
});
