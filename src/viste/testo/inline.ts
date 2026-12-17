// Vista Testo · conversione tra markdown in linea e contenuto di Tiptap.
// Per la prova tecnica si riconoscono solo grassetto, corsivo e codice; link, note,
// citazioni e rimandi restano visibili come markdown (segno "md", in grigio) e
// tornano nel file identici.

import type { Node as PMNode, Schema } from '@tiptap/pm/model';

export interface Segmento {
  testo: string;
  segni: string[]; // 'bold' | 'italic' | 'code' | 'md'
}

const LETTERALE = /^(\[\^[^\]\s]+\]|\[@[^\]]+\]|!?\[[^\]\n]*\]\([^)\n]*\)|<https?:[^>\s]+>|https?:\/\/[^\s)]+|\[\[[^\]\n]+\]\])/;
const PUNTEGGIATURA = /[\\`*_{}[\]()#+\-.!~|>]/;
const ALNUM = /[\p{L}\p{N}]/u;

export function leggiInLinea(s: string, segni: string[] = []): Segmento[] {
  const out: Segmento[] = [];
  let buf = '';
  const svuota = () => {
    if (buf) out.push({ testo: buf, segni });
    buf = '';
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && PUNTEGGIATURA.test(s[i + 1])) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (c === '`') {
      const j = s.indexOf('`', i + 1);
      if (j > i + 1) {
        svuota();
        out.push({ testo: s.slice(i + 1, j), segni: [...segni, 'code'] });
        i = j + 1;
        continue;
      }
    }
    if (c === '[' || c === '<' || c === 'h' || c === '!') {
      const m = s.slice(i).match(LETTERALE);
      if (m && (c !== 'h' || i === 0 || !ALNUM.test(s[i - 1]))) {
        svuota();
        out.push({ testo: m[0], segni: [...segni, 'md'] });
        i += m[0].length;
        continue;
      }
    }
    if (c === '*' && s[i + 1] === '*' && !segni.includes('bold')) {
      const j = s.indexOf('**', i + 2);
      if (j > i + 2) {
        svuota();
        out.push(...leggiInLinea(s.slice(i + 2, j), [...segni, 'bold']));
        i = j + 2;
        continue;
      }
    }
    if ((c === '*' || (c === '_' && (i === 0 || !ALNUM.test(s[i - 1])))) && !segni.includes('italic')) {
      let j = i + 1;
      while (j < s.length) {
        j = s.indexOf(c, j);
        if (j < 0) break;
        if (c === '*' && s[j + 1] === '*' && s[j - 1] !== '*') {
          j += 2;
          continue;
        }
        if (c === '_' && j + 1 < s.length && ALNUM.test(s[j + 1])) {
          j++;
          continue;
        }
        break;
      }
      if (j > i + 1) {
        svuota();
        out.push(...leggiInLinea(s.slice(i + 1, j), [...segni, 'italic']));
        i = j + 1;
        continue;
      }
    }
    buf += c;
    i++;
  }
  svuota();
  return out;
}

const APRI: Record<string, string> = { bold: '**', italic: '*', code: '`' };
const ORDINE = ['bold', 'italic', 'code', 'md'];

function sfuggi(t: string): string {
  let r = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '*' || c === '`' || c === '\\') r += '\\' + c;
    else if (c === '_' && (i === 0 || !ALNUM.test(t[i - 1]))) r += '\\_';
    else r += c;
  }
  return r;
}

/** Da contenuto in linea di Tiptap a markdown. */
export function scriviInLinea(nodi: Iterable<PMNode>): string {
  let out = '';
  const aperti: string[] = [];
  const chiudiFino = (k: number) => {
    while (aperti.length > k) {
      const m = aperti.pop()!;
      if (APRI[m]) out += APRI[m];
    }
  };
  for (const n of nodi) {
    if (!n.isText) continue;
    const segni = n.marks.map((m) => m.type.name).sort((a, b) => ORDINE.indexOf(a) - ORDINE.indexOf(b));
    let k = 0;
    while (k < aperti.length && segni.includes(aperti[k])) k++;
    chiudiFino(k);
    for (const s of segni) {
      if (!aperti.includes(s)) {
        aperti.push(s);
        if (APRI[s]) out += APRI[s];
      }
    }
    const t = n.text ?? '';
    out += segni.includes('code') || segni.includes('md') ? t : sfuggi(t);
  }
  chiudiFino(0);
  return out;
}

export function nodiInLinea(schema: Schema, md: string, grezzo: boolean): PMNode[] {
  if (md === '') return [];
  if (grezzo) return [schema.text(md)];
  return leggiInLinea(md).map((s) =>
    schema.text(
      s.testo,
      s.segni.map((x) => schema.marks[x].create()),
    ),
  );
}

/** HTML per l'anteprima (sola lettura). */
export function htmlInLinea(md: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return leggiInLinea(md)
    .map((s) => {
      let h = esc(s.testo);
      if (s.segni.includes('code')) h = `<code>${h}</code>`;
      if (s.segni.includes('md')) h = `<span class="md">${h}</span>`;
      if (s.segni.includes('italic')) h = `<em>${h}</em>`;
      if (s.segni.includes('bold')) h = `<strong>${h}</strong>`;
      return h;
    })
    .join('');
}
