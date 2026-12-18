// Vista Testo · conversione tra markdown in linea e contenuto di Tiptap.
// Si riconoscono grassetto, corsivo, barrato, codice e link; note, citazioni, immagini e
// rimandi restano visibili come markdown (segno "md", in grigio) e tornano nel file identici.

import type { Node as PMNode, Schema } from '@tiptap/pm/model';

export interface Segmento {
  testo: string;
  segni: string[]; // 'link' | 'bold' | 'italic' | 'strike' | 'code' | 'md'
  /** Indirizzo del link, se il segmento è dentro un link. */
  href?: string;
}

const LINK = /^\[([^\]\n]*)\]\(([^)\n]*)\)/;

const LETTERALE = /^(\[\^[^\]\s]+\]|\[@[^\]]+\]|!?\[[^\]\n]*\]\([^)\n]*\)|<https?:[^>\s]+>|https?:\/\/[^\s)]+|\[\[[^\]\n]+\]\])/;
const PUNTEGGIATURA = /[\\`*_{}[\]()#+\-.!~|>]/;
const ALNUM = /[\p{L}\p{N}]/u;

export function leggiInLinea(s: string, segni: string[] = [], href?: string): Segmento[] {
  const out: Segmento[] = [];
  let buf = '';
  const seg = (testo: string, sg: string[]): Segmento => (href === undefined ? { testo, segni: sg } : { testo, segni: sg, href });
  const svuota = () => {
    if (buf) out.push(seg(buf, segni));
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
        out.push(seg(s.slice(i + 1, j), [...segni, 'code']));
        i = j + 1;
        continue;
      }
    }
    if (c === '[' && !segni.includes('link') && s[i + 1] !== '^' && s[i + 1] !== '@' && s[i + 1] !== '[') {
      const m = s.slice(i).match(LINK);
      if (m && m[1] !== '') {
        svuota();
        out.push(...leggiInLinea(m[1], [...segni, 'link'], m[2]));
        i += m[0].length;
        continue;
      }
    }
    if (c === '[' || c === '<' || c === 'h' || c === '!') {
      const m = s.slice(i).match(LETTERALE);
      if (m && (c !== 'h' || i === 0 || !ALNUM.test(s[i - 1]))) {
        svuota();
        out.push(seg(m[0], [...segni, 'md']));
        i += m[0].length;
        continue;
      }
    }
    if (c === '*' && s[i + 1] === '*' && !segni.includes('bold')) {
      const j = s.indexOf('**', i + 2);
      if (j > i + 2) {
        svuota();
        out.push(...leggiInLinea(s.slice(i + 2, j), [...segni, 'bold'], href));
        i = j + 2;
        continue;
      }
    }
    if (c === '~' && s[i + 1] === '~' && !segni.includes('strike')) {
      const j = s.indexOf('~~', i + 2);
      if (j > i + 2) {
        svuota();
        out.push(...leggiInLinea(s.slice(i + 2, j), [...segni, 'strike'], href));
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
        out.push(...leggiInLinea(s.slice(i + 1, j), [...segni, 'italic'], href));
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

const APRI: Record<string, string> = { link: '[', bold: '**', italic: '*', strike: '~~', code: '`' };
const ORDINE = ['link', 'bold', 'italic', 'strike', 'code', 'md'];
const SEP_HREF = '\u0000';

function sfuggi(t: string, inLink: boolean, tilde: boolean): string {
  let r = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '*' || c === '`' || c === '\\') r += '\\' + c;
    else if (c === '_' && (i === 0 || !ALNUM.test(t[i - 1]))) r += '\\_';
    else if (tilde && c === '~' && (t[i + 1] === '~' || t[i - 1] === '~')) r += '\\~';
    else if (inLink && (c === ']' || c === '[')) r += '\\' + c;
    else r += c;
  }
  return r;
}

/** Da contenuto in linea di Tiptap a markdown. */
export function scriviInLinea(nodi: Iterable<PMNode>): string {
  const lista = [...nodi];
  // "~~" scritto a mano si lascia com'è, a meno che riletto non diventi un barrato.
  const semplice = scrivi(lista, false);
  if (!semplice.includes('~~')) return semplice;
  const chiave = (x: { testo: string; segni: string[]; href?: string }[]) => JSON.stringify(x.map((y) => [y.testo, [...y.segni].sort(), y.href ?? '']));
  const attesi = lista.filter((n) => n.isText).map((n) => ({ testo: n.text ?? '', segni: n.marks.map((m) => m.type.name), href: n.marks.find((m) => m.type.name === 'link')?.attrs.href }));
  return chiave(unisci(leggiInLinea(semplice))) === chiave(unisci(attesi)) ? semplice : scrivi(lista, true);
}

function unisci(x: { testo: string; segni: string[]; href?: string }[]) {
  const out: { testo: string; segni: string[]; href?: string }[] = [];
  for (const y of x) {
    const u = out[out.length - 1];
    if (u && JSON.stringify([...u.segni].sort()) === JSON.stringify([...y.segni].sort()) && u.href === y.href) u.testo += y.testo;
    else out.push({ ...y, href: y.segni.includes('link') ? y.href : undefined });
  }
  return out;
}

function scrivi(nodi: PMNode[], tilde: boolean): string {
  let out = '';
  // Un link si riconosce anche dal suo indirizzo: "link\0https://…".
  const aperti: string[] = [];
  const chiudiFino = (k: number) => {
    while (aperti.length > k) {
      const m = aperti.pop()!;
      if (m.startsWith('link' + SEP_HREF)) out += '](' + m.slice(5) + ')';
      else if (APRI[m]) out += APRI[m];
    }
  };
  for (const n of nodi) {
    if (!n.isText) continue;
    const segni = n.marks
      .slice()
      .sort((a, b) => ORDINE.indexOf(a.type.name) - ORDINE.indexOf(b.type.name))
      .map((m) => (m.type.name === 'link' ? 'link' + SEP_HREF + (m.attrs.href ?? '') : m.type.name));
    let k = 0;
    while (k < aperti.length && segni.includes(aperti[k])) k++;
    chiudiFino(k);
    for (const s of segni) {
      if (!aperti.includes(s)) {
        aperti.push(s);
        out += s.startsWith('link' + SEP_HREF) ? '[' : APRI[s] ?? '';
      }
    }
    const t = n.text ?? '';
    out += segni.includes('code') || segni.includes('md') ? t : sfuggi(t, segni.some((x) => x.startsWith('link' + SEP_HREF)), tilde);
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
      s.segni.map((x) => schema.marks[x].create(x === 'link' ? { href: s.href } : undefined)),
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
      if (s.segni.includes('strike')) h = `<s>${h}</s>`;
      if (s.segni.includes('italic')) h = `<em>${h}</em>`;
      if (s.segni.includes('bold')) h = `<strong>${h}</strong>`;
      if (s.segni.includes('link')) h = `<a class="collegamento">${h}</a>`;
      return h;
    })
    .join('');
}
