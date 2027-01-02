// Motori · Traduttore .md — immagini
// Un'immagine è un paragrafo fatto solo di "![didascalia](immagini/foto.jpg)". Qui la si divide nei
// suoi pezzi (la didascalia si scrive nel foglio, il resto torna nel file identico) e si riconosce
// quali immagini stanno in un file accanto al documento.

import { paragrafiRiga, type Documento, type Paragrafo } from '../../nucleo/modello';

export interface PartiImmagine {
  /** Il markdown della didascalia, e dove sta nel testo. */
  didascalia: string;
  da: number;
  a: number;
  /** L'indirizzo com'è scritto (senza < >). */
  src: string;
  titolo: string | null;
  /** Quello che nel file sta prima e dopo la didascalia: "![" e "](immagini/foto.jpg)". */
  prima: string;
  dopo: string;
}

const CODA = /^\]\([ \t]*(?:<([^<>\n]*)>|((?:[^\s()\\]|\\.|\((?:[^\s()\\]|\\.)*\))*))(?:[ \t\n]+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'))?[ \t]*\)/;

/** Dove si chiude la parentesi quadra aperta in k-1 (contando quelle dentro), o -1. */
function chiusura(md: string, k: number): number {
  let aperte = 1;
  for (let i = k; i < md.length; i++) {
    const c = md[i];
    if (c === '\\') i++;
    else if (c === '[') aperte++;
    else if (c === ']' && --aperte === 0) return i;
  }
  return -1;
}

/** I pezzi di un paragrafo che è solo un'immagine; null se c'è anche altro. */
export function partiImmagine(md: string): PartiImmagine | null {
  const da = md.length - md.trimStart().length + 2;
  if (!md.startsWith('![', da - 2)) return null;
  const a = chiusura(md, da);
  if (a < 0) return null;
  const m = md.slice(a).match(CODA);
  if (!m || md.slice(a + m[0].length).trim() !== '') return null;
  const src = (m[1] ?? m[2]).replace(/\\([()<>\\])/g, '$1');
  if (!src) return null;
  return { didascalia: md.slice(da, a), da, a, src, titolo: m[3] ?? m[4] ?? null, prima: md.slice(0, da), dopo: md.slice(a) };
}

/** Rimette la didascalia al suo posto. Le quadre scompagnate si proteggono: romperebbero l'immagine. */
export function conDidascalia(p: Pick<PartiImmagine, 'prima' | 'dopo'>, didascalia: string): string {
  const una = didascalia.replace(/\s*\n\s*/g, ' ');
  const md = p.prima + una + p.dopo;
  if (partiImmagine(md)?.didascalia === una) return md;
  return p.prima + proteggi(una) + p.dopo;
}

/** Mette "\" davanti alle quadre che non hanno la loro compagna (le altre servono: note, citazioni). */
function proteggi(t: string): string {
  const aperte: number[] = [];
  const sole = new Set<number>();
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\') i++;
    else if (t[i] === '[') aperte.push(i);
    else if (t[i] === ']' && aperte.pop() === undefined) sole.add(i);
  }
  aperte.forEach((i) => sole.add(i));
  let out = '';
  for (let i = 0; i < t.length; i++) out += sole.has(i) ? '\\' + t[i] : t[i];
  // Una "\" da sola in fondo proteggerebbe la quadra che chiude la didascalia.
  return out.replace(/\\+$/, (x) => (x.length % 2 ? x.slice(1) : x));
}

/** Il markdown di un'immagine nuova. */
export function scriviImmagine(percorso: string, didascalia = ''): string {
  const src = /[\s()<>\\]/.test(percorso) ? `<${percorso.replace(/[<>\n]/g, '')}>` : percorso;
  return conDidascalia({ prima: '![', dopo: `](${src})` }, didascalia);
}

/**
 * Il percorso di un'immagine che sta in un file accanto al documento ("immagini/foto.jpg"),
 * senza ./ e con gli spazi veri; null per gli indirizzi di rete e per i percorsi assoluti.
 */
export function percorsoImmagine(src: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || /^[/\\#?]/.test(src)) return null;
  let p = src.replace(/[?#].*$/, '');
  try {
    p = decodeURIComponent(p);
  } catch {
    // un % che non è un codice: il nome è scritto così
  }
  const out: string[] = [];
  for (const x of p.replace(/\\/g, '/').split('/')) {
    if (!x || x === '.') continue;
    if (x === '..' && out.length && out[out.length - 1] !== '..') out.pop();
    else out.push(x);
  }
  return out.length && out[out.length - 1] !== '..' ? out.join('/') : null;
}

const IMMAGINE = /!\[(?:[^[\]\\]|\\.|\[[^\]\n]*\])*\]\([ \t]*(?:<([^<>\n]*)>|((?:[^\s()\\]|\\.|\([^\s()]*\))+))/g;

/** Le immagini accanto al file usate in un testo (anche dentro una frase). */
function percorsiIn(md: string): string[] {
  if (!md.includes('![')) return [];
  const out: string[] = [];
  for (const m of md.matchAll(IMMAGINE)) {
    const p = percorsoImmagine((m[1] ?? m[2]).replace(/\\([()<>\\])/g, '$1'));
    if (p) out.push(p);
  }
  return out;
}

/** Le immagini accanto al file usate nel documento: testo, alternative, In attesa e note. */
export function immaginiDelDocumento(d: Documento): string[] {
  const out = new Set<string>();
  const guarda = (md: string) => percorsiIn(md).forEach((p) => out.add(p));
  for (const e of d.corpo) if (e.tipo === 'riga') for (const p of paragrafiRiga(e)) if (p.tipo !== 'codice') guarda(p.testo);
  for (const p of d.attesa) if (p.tipo !== 'codice') guarda(p.testo);
  for (const n of d.note) guarda(n.testo);
  if (d.noteNascoste) guarda(d.noteNascoste.testo);
  return [...out];
}

/** Lo stesso testo, con i percorsi delle immagini cambiati (percorso di prima → nuovo). */
function cambiaPercorsi(md: string, nuovi: ReadonlyMap<string, string>): string {
  if (!md.includes('![')) return md;
  return md.replace(IMMAGINE, (tutto, conSegni: string | undefined, nudo: string | undefined) => {
    const p = percorsoImmagine((conSegni ?? nudo ?? '').replace(/\\([()<>\\])/g, '$1'));
    const n = p === null ? undefined : nuovi.get(p);
    if (n === undefined) return tutto;
    const coda = conSegni !== undefined ? `<${conSegni}>` : nudo!;
    return tutto.slice(0, tutto.length - coda.length) + (/[\s()<>\\]/.test(n) ? `<${n}>` : n);
  });
}

/** Il documento con i percorsi delle immagini cambiati; ciò che non cambia resta lo stesso oggetto. */
export function conPercorsi(d: Documento, nuovi: ReadonlyMap<string, string>): Documento {
  const p = <T extends Paragrafo>(x: T): T => {
    const testo = x.tipo === 'codice' ? x.testo : cambiaPercorsi(x.testo, nuovi);
    return testo === x.testo ? x : { ...x, testo };
  };
  const lista = <T extends Paragrafo>(l: readonly T[]): T[] => {
    const n = l.map(p);
    return n.every((x, i) => x === l[i]) ? (l as T[]) : n;
  };
  const corpo = d.corpo.map((e) => {
    if (e.tipo !== 'riga') return e;
    const [sinistra, centro, destra] = [lista(e.sinistra), e.centro && p(e.centro), lista(e.destra)];
    return sinistra === e.sinistra && centro === e.centro && destra === e.destra ? e : { ...e, sinistra, centro, destra };
  });
  return { ...d, corpo, attesa: lista(d.attesa) };
}
