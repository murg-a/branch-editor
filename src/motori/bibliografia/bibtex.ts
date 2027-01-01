// Motori · Bibliografia — da BibTeX (.bib) e da CSL JSON (quello che dà un DOI) a fonti.
// Si leggono i campi più comuni; quelli che non si riconoscono si lasciano perdere.

import type { Fonte, Persona } from './fonti';

const TIPI_BIB: Record<string, string> = {
  book: 'book',
  article: 'article-journal',
  incollection: 'chapter',
  inbook: 'chapter',
  inproceedings: 'paper-conference',
  conference: 'paper-conference',
  phdthesis: 'thesis',
  mastersthesis: 'thesis',
  thesis: 'thesis',
  techreport: 'report',
  report: 'report',
  online: 'webpage',
  misc: 'document',
  unpublished: 'manuscript',
  proceedings: 'book',
  manual: 'book',
  booklet: 'book',
};

const ACCENTI: Record<string, Record<string, string>> = {
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' },
  '~': { n: 'ñ', N: 'Ñ', a: 'ã', o: 'õ' },
  c: { c: 'ç', C: 'Ç' },
};

/** Toglie i comandi più comuni di LaTeX e le graffe. */
function testoLatex(s: string): string {
  return s
    .replace(/\\([`'"^~])\{?\\?([a-zA-Z])\}?/g, (m, a, l) => ACCENTI[a]?.[l] ?? m)
    .replace(/\\c\{([cC])\}/g, (_m, l) => ACCENTI.c[l])
    .replace(/\\(?:textit|emph|textbf|textsc|mkbibquote)\{([^{}]*)\}/g, '$1')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/--/g, '–')
    .replace(/~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function persone(s: string): Persona[] {
  return s
    .split(/\s+and\s+/i)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      // {Nome di ente} tra graffe doppie: resta intero.
      if (/^\{[^{}]*\}$/.test(x)) return { literal: testoLatex(x) };
      const t = testoLatex(x);
      if (t.includes(',')) {
        const [family, ...resto] = t.split(',');
        return { family: family.trim(), given: resto.join(',').trim() || undefined };
      }
      const parti = t.split(' ');
      if (parti.length === 1) return { family: parti[0] };
      return { family: parti[parti.length - 1], given: parti.slice(0, -1).join(' ') };
    })
    .map((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v)) as Persona);
}

/** Legge il valore di un campo: {…}, "…", un numero o una @string. */
function valore(s: string, i: number, stringhe: Map<string, string>): [string, number] {
  let out = '';
  for (;;) {
    while (/\s/.test(s[i])) i++;
    if (s[i] === '{') {
      let d = 0;
      const a = i;
      for (; i < s.length; i++) {
        if (s[i] === '{') d++;
        else if (s[i] === '}' && --d === 0) break;
      }
      out += s.slice(a + 1, i);
      i++;
    } else if (s[i] === '"') {
      let d = 0;
      const a = ++i;
      for (; i < s.length; i++) {
        if (s[i] === '{') d++;
        else if (s[i] === '}') d--;
        else if (s[i] === '"' && d === 0) break;
      }
      out += s.slice(a, i);
      i++;
    } else {
      const m = s.slice(i).match(/^[^\s,#}]+/);
      const w = m ? m[0] : '';
      out += stringhe.get(w.toLowerCase()) ?? w;
      i += w.length;
    }
    while (/\s/.test(s[i])) i++;
    if (s[i] !== '#') return [out, i];
    i++;
  }
}

/** Tutte le voci di un file .bib. */
export function leggiBibtex(testo: string): Fonte[] {
  const out: Fonte[] = [];
  const stringhe = new Map<string, string>();
  const mesi = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  mesi.forEach((m, k) => stringhe.set(m, String(k + 1)));
  let i = 0;
  for (;;) {
    i = testo.indexOf('@', i);
    if (i < 0) break;
    const m = testo.slice(i).match(/^@\s*([a-zA-Z]+)\s*[{(]/);
    if (!m) {
      i++;
      continue;
    }
    const tipo = m[1].toLowerCase();
    i += m[0].length;
    if (tipo === 'comment' || tipo === 'preamble') continue;
    if (tipo === 'string') {
      const n = testo.slice(i).match(/^\s*([^\s=]+)\s*=/);
      if (n) {
        const [v, j] = valore(testo, i + n[0].length, stringhe);
        stringhe.set(n[1].toLowerCase(), v);
        i = j;
      }
      continue;
    }
    const k = testo.slice(i).match(/^\s*([^,\s]+)\s*,/);
    if (!k) continue;
    i += k[0].length;
    const campi: Record<string, string> = {};
    for (;;) {
      while (/[\s,]/.test(testo[i] ?? '')) i++;
      if (i >= testo.length || testo[i] === '}' || testo[i] === ')') {
        i++;
        break;
      }
      const c = testo.slice(i).match(/^([a-zA-Z_\-:]+)\s*=\s*/);
      if (!c) {
        i++;
        continue;
      }
      i += c[0].length;
      const [v, j] = valore(testo, i, stringhe);
      campi[c[1].toLowerCase()] = v;
      i = j;
    }
    out.push(daBibtex(k[1], tipo, campi));
  }
  return out;
}

function daBibtex(codice: string, tipo: string, c: Record<string, string>): Fonte {
  const f: Fonte = { id: codice, type: TIPI_BIB[tipo] ?? 'document' };
  if (c.author) f.author = persone(c.author);
  if (c.editor) f.editor = persone(c.editor);
  if (c.title) f.title = testoLatex(c.title);
  const contenitore = c.journal ?? c.journaltitle ?? c.booktitle;
  if (contenitore) f['container-title'] = testoLatex(contenitore);
  if (c.publisher ?? c.institution ?? c.school) f.publisher = testoLatex(c.publisher ?? c.institution ?? c.school);
  if (c.address ?? c.location) f['publisher-place'] = testoLatex(c.address ?? c.location);
  const anno = (c.year ?? c.date ?? '').match(/\d{4}/)?.[0];
  if (anno) {
    const mese = Number(c.month);
    f.issued = { 'date-parts': [mese >= 1 && mese <= 12 ? [Number(anno), mese] : [Number(anno)]] };
  }
  if (c.volume) f.volume = testoLatex(c.volume);
  if (c.number ?? c.issue) f.issue = testoLatex(c.number ?? c.issue);
  if (c.pages) f.page = testoLatex(c.pages).replace(/\s*–\s*/g, '–');
  if (c.edition) f.edition = testoLatex(c.edition);
  if (c.doi) f.DOI = c.doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  if (c.url) f.URL = c.url.trim();
  if (c.isbn) f.ISBN = c.isbn.trim();
  if (c.note) f.note = testoLatex(c.note);
  return f;
}

const CAMPI_CSL = ['type', 'author', 'editor', 'title', 'container-title', 'publisher', 'publisher-place', 'issued', 'volume', 'issue', 'page', 'edition', 'DOI', 'URL', 'ISBN', 'note'];

/** Una fonte dal CSL JSON di un DOI (Crossref, DataCite), con solo i campi che servono. */
export function daCslJson(j: Record<string, any>, codice: string): Fonte {
  const f: Fonte = { id: codice, type: typeof j.type === 'string' ? j.type : 'document' };
  for (const k of CAMPI_CSL) {
    let v = j[k];
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && (k === 'title' || k === 'container-title')) v = v[0];
    if (k === 'author' || k === 'editor') v = (v as any[]).map((p) => Object.fromEntries(Object.entries({ family: p.family, given: p.given, literal: p.literal ?? p.name }).filter(([, x]) => x)));
    if (k === 'issued') {
      const dp = v['date-parts']?.[0]?.filter((x: unknown) => x !== null);
      if (!dp?.length) continue;
      v = { 'date-parts': [dp] };
    }
    if (typeof v === 'string') v = v.replace(/<[^>]+>/g, '').trim();
    (f as any)[k] = v;
  }
  if (!f.issued) {
    const d = j['published-print'] ?? j['published-online'] ?? j.created;
    const dp = d?.['date-parts']?.[0]?.filter((x: unknown) => x !== null);
    if (dp?.length) f.issued = { 'date-parts': [dp] };
  }
  return f;
}

/** Riconosce un DOI scritto in vari modi (anche come indirizzo doi.org). */
export function leggiDoi(s: string): string | null {
  const m = s.trim().match(/(10\.\d{4,9}\/[^\s"<>]+)/);
  return m ? m[1].replace(/[.,;]+$/, '') : null;
}
