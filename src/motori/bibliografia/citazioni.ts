// Motori · Bibliografia — citazioni nel testo e il loro aspetto
// Nel testo una citazione si scrive come in Pandoc: [@rossi2020], [@rossi2020, p. 12],
// [@rossi2020; @bianchi2019], [-@rossi2020] (senza il nome). Nel foglio si vede già composta,
// per esempio "(Rossi 2020, p. 12)". La bibliografia composta qui è un'anteprima semplice
// (autore-anno); l'esportazione userà gli stili CSL veri.

import type { Fonte, Persona } from './fonti';
import { annoDi } from './fonti';

export interface Voce {
  codice: string;
  /** Testo dopo il codice, es. ", p. 12". */
  dopo: string;
  /** Testo prima del codice, es. "vedi". */
  prima: string;
  senzaAutore: boolean;
}

export interface Citazione {
  inizio: number;
  fine: number;
  voci: Voce[];
}

const CHIAVE = /(-?)@([\p{L}\p{N}_][\p{L}\p{N}_:.#$%&\-+?<>~/]*[\p{L}\p{N}_])|(-?)@([\p{L}\p{N}_])/u;
const PARENTESI = /\[([^[\]\n]*@[^[\]\n]*)\](?!\(|:)/g;

/** Le citazioni tra parentesi quadre in un testo. */
export function trovaCitazioni(t: string): Citazione[] {
  if (!t.includes('@')) return [];
  const out: Citazione[] = [];
  for (const m of t.matchAll(PARENTESI)) {
    if (m[1].startsWith('^')) continue;
    const voci: Voce[] = [];
    let valida = true;
    for (const pezzo of m[1].split(';')) {
      const k = pezzo.match(CHIAVE);
      if (!k) {
        valida = false;
        break;
      }
      const codice = k[2] ?? k[4];
      voci.push({ codice, prima: pezzo.slice(0, k.index).trim(), dopo: pezzo.slice(k.index! + k[0].length).replace(/\s+$/, ''), senzaAutore: (k[1] ?? k[3]) === '-' });
    }
    if (valida && voci.length) out.push({ inizio: m.index!, fine: m.index! + m[0].length, voci });
  }
  return out;
}

/** I codici citati in un testo, nell'ordine (anche ripetuti). */
export function codiciCitati(t: string): string[] {
  return trovaCitazioni(t).flatMap((c) => c.voci.map((v) => v.codice));
}

function cognome(p: Persona): string {
  return p.family ?? p.literal ?? p.given ?? '';
}

/** "Rossi", "Rossi e Bianchi", "Rossi et al." */
export function autoriBrevi(f: Fonte): string {
  const a = f.author?.length ? f.author : f.editor ?? [];
  if (!a.length) return f.title ? (f.title.length > 30 ? f.title.slice(0, 30).replace(/\s\S*$/, '') + '…' : f.title) : f.id;
  if (a.length === 1) return cognome(a[0]);
  if (a.length === 2) return `${cognome(a[0])} e ${cognome(a[1])}`;
  return `${cognome(a[0])} et al.`;
}

/** La citazione come si vede nel foglio: "(Rossi 2020, p. 12; Bianchi 2019)". */
export function citazioneComposta(c: Citazione, fonti: ReadonlyMap<string, Fonte>): { testo: string; mancanti: string[] } {
  const mancanti: string[] = [];
  const parti = c.voci.map((v) => {
    const f = fonti.get(v.codice);
    if (!f) {
      mancanti.push(v.codice);
      return [v.prima, '?' + v.codice].filter(Boolean).join(' ') + v.dopo;
    }
    const anno = annoDi(f) ?? 's.d.';
    const chi = v.senzaAutore ? anno : `${autoriBrevi(f)} ${anno}`;
    return [v.prima, chi].filter(Boolean).join(' ') + v.dopo;
  });
  return { testo: '(' + parti.join('; ') + ')', mancanti };
}

function nomeCompleto(p: Persona, primo: boolean): string {
  if (p.literal) return p.literal;
  if (!p.given) return p.family ?? '';
  if (!p.family) return p.given;
  return primo ? `${p.family}, ${p.given}` : `${p.given} ${p.family}`;
}

function elencoNomi(a: Persona[]): string {
  const n = a.map((p, i) => nomeCompleto(p, i === 0));
  if (n.length <= 1) return n.join('');
  return n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1];
}

/** Un pezzo di voce bibliografica: testo, in corsivo o no. */
export interface Pezzo {
  testo: string;
  corsivo?: boolean;
}

/** La voce della bibliografia (anteprima, stile autore-anno). */
export function voceBibliografia(f: Fonte): Pezzo[] {
  const p: Pezzo[] = [];
  const punto = (t: string) => (/[.?!]$/.test(t) ? t : t + '.');
  const autori = f.author?.length ? elencoNomi(f.author) : f.editor?.length ? elencoNomi(f.editor) + (f.editor.length > 1 ? ', a cura di' : ', a cura di') : '';
  if (autori) p.push({ testo: punto(autori) + ' ' });
  p.push({ testo: (annoDi(f) ?? 's.d.') + '. ' });
  const contenuto = f['container-title'];
  const articolo = /article|chapter|paper|entry/.test(f.type) || (!!contenuto && f.type !== 'book');
  if (f.title) {
    if (articolo) p.push({ testo: '«' + f.title.replace(/[.]$/, '') + '». ' });
    else p.push({ testo: punto(f.title), corsivo: true }, { testo: ' ' });
  }
  if (contenuto) {
    if (f.type === 'chapter') p.push({ testo: 'In ' });
    p.push({ testo: contenuto, corsivo: true });
    let resto = '';
    if (f.volume) resto += ' ' + f.volume;
    if (f.issue) resto += ` (${f.issue})`;
    if (f.page) resto += (f.volume || f.issue ? ': ' : ', ') + f.page;
    p.push({ testo: resto + '. ' });
  }
  const luogo = [f['publisher-place'], f.publisher].filter(Boolean).join(': ');
  if (luogo) p.push({ testo: punto(luogo) + ' ' });
  if (f.DOI) p.push({ testo: 'https://doi.org/' + f.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//, '') });
  else if (f.URL) p.push({ testo: f.URL });
  const ultimo = p[p.length - 1];
  ultimo.testo = ultimo.testo.replace(/\s+$/, '');
  return p;
}

/** Ordine della bibliografia: cognome del primo autore, poi anno, poi titolo. */
export function ordinaBibliografia(fonti: Fonte[]): Fonte[] {
  const chiave = (f: Fonte) => {
    const a = f.author?.[0] ?? f.editor?.[0];
    return [(a ? a.family ?? a.literal ?? '' : f.title ?? '').toLocaleLowerCase('it'), annoDi(f) ?? '', (f.title ?? '').toLocaleLowerCase('it')];
  };
  return [...fonti].sort((x, y) => {
    const a = chiave(x);
    const b = chiave(y);
    for (let i = 0; i < 3; i++) {
      const c = a[i].localeCompare(b[i], 'it');
      if (c) return c;
    }
    return 0;
  });
}
