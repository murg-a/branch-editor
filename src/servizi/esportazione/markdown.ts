// Servizi · Esportazione — dal markdown di un paragrafo ai blocchi da esportare
// I blocchi non sanno niente di HTML, Word o ODT: li scrivono html.ts, word.ts e odt.ts, così
// i tre formati hanno sempre lo stesso contenuto.
// Richiami di nota e citazioni si tolgono prima di leggere il markdown (al loro posto resta un
// segnaposto) e si rimettono già composti: così il lettore del markdown non li confonde con
// link o note di altro tipo. L'HTML scritto a mano nel file non passa: si esporta solo testo.

import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfm } from 'micromark-extension-gfm';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import type { Nodes, PhrasingContent, RootContent } from 'mdast';

/** Un pezzo di testo dentro un capoverso. */
export type Pezzo =
  /** esatto: spazi e a capo restano come sono (codice). */
  | { t: 'testo'; testo: string; esatto?: boolean }
  | { t: 'corsivo' | 'grassetto' | 'barrato'; figli: Pezzo[] }
  | { t: 'codice'; testo: string }
  | { t: 'acapo' }
  | { t: 'link'; indirizzo: string; figli: Pezzo[] }
  | { t: 'nota'; numero: number }
  /** sotto: la fonte sta sulla riga sotto il testo citato. */
  | { t: 'citazione'; testo: string; mancante: boolean; sotto?: boolean }
  | { t: 'immagine'; src: string; alt: string };

export type Allineamento = 'left' | 'right' | 'center';

export type Blocco =
  | { b: 'paragrafo'; pezzi: Pezzo[]; ancora?: string }
  /** numero vuoto = senza numero. */
  | { b: 'titolo'; livello: number; numero: string; pezzi: Pezzo[]; ancora?: string }
  | { b: 'citazione'; blocchi: Blocco[]; ancora?: string }
  /** largo: fra le voci c'è una riga vuota, quindi ogni voce è fatta di capoversi. */
  | { b: 'elenco'; ordinato: boolean; inizio: number; largo: boolean; voci: Blocco[][]; ancora?: string }
  | { b: 'codice'; testo: string; ancora?: string }
  | { b: 'linea'; ancora?: string }
  /** numerica: colonna di soli numeri, da allineare a destra. */
  | { b: 'tabella'; colonne: { allinea: Allineamento | null; numerica: boolean }[]; testa: Pezzo[][] | null; righe: Pezzo[][][]; ancora?: string }
  /** numero 0 = figura senza «Figura n.». */
  | { b: 'figura'; src: string; alt: string; didascalia: Pezzo[]; numero: number; ancora?: string };

/** Come si scrivono i pezzi speciali: una nota (dal codice), una citazione e una figura. */
export interface Segni {
  nota(etichetta: string): Pezzo | null;
  citazione(md: string): Pezzo;
  /** Immagine da sola nel suo paragrafo: indirizzo e testi, già controllati. */
  figura?(src: string, didascalia: Pezzo[], titolo: string | null): Blocco;
}

const INIZIO = '\uE000';
const FINE = '\uE001';
const SPECIALE = /\[\^([^\]\s]+)\](?!:)|\[([^[\]\n]*@[^[\]\n]*)\](?!\(|:)/g;

interface Ctx {
  speciali: (Pezzo | null)[];
  grezzi: string[];
  segni: Segni;
}

/** Il markdown di un paragrafo di Branch in blocchi. */
export function leggiBlocchi(md: string, segni: Segni): Blocco[] {
  const ctx: Ctx = { speciali: [], grezzi: [], segni };
  const pulito = md.replace(SPECIALE, (tutto, nota: string | undefined, cit: string | undefined) => {
    if (cit !== undefined && cit.startsWith('^')) return tutto;
    ctx.speciali.push(nota !== undefined ? segni.nota(nota) : segni.citazione(tutto));
    ctx.grezzi.push(tutto);
    return INIZIO + (ctx.speciali.length - 1) + FINE;
  });
  const albero = fromMarkdown(pulito, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  return albero.children.flatMap((n) => blocco(n, ctx));
}

/** Testo di una riga (titoli, voci): solo i pezzi del primo capoverso. */
export function leggiRiga(md: string, segni: Segni): Pezzo[] {
  const [primo] = leggiBlocchi(md, segni);
  return primo && (primo.b === 'paragrafo' || primo.b === 'titolo') ? primo.pezzi : primo ? [{ t: 'testo', testo: md }] : [];
}

/** I pezzi senza formattazione: per contare, misurare, cercare. */
export function testoPezzi(pezzi: readonly Pezzo[]): string {
  return pezzi.map((p) => ('figli' in p ? testoPezzi(p.figli) : 'testo' in p ? p.testo : p.t === 'acapo' ? ' ' : '')).join('');
}

function testo(t: string, ctx: Ctx): Pezzo[] {
  const out: Pezzo[] = [];
  const metti = (x: string) => x && out.push({ t: 'testo', testo: x });
  const [prima, ...pezzi] = t.split(INIZIO);
  metti(prima);
  for (const pezzo of pezzi) {
    const k = pezzo.indexOf(FINE);
    if (k < 0) {
      metti(pezzo);
      continue;
    }
    const s = ctx.speciali[Number(pezzo.slice(0, k))];
    if (s) out.push(s);
    metti(pezzo.slice(k + 1));
  }
  return out;
}

/** Dentro il codice i segnaposto tornano il testo scritto. */
function grezzo(t: string, ctx: Ctx): string {
  return t.replace(new RegExp(INIZIO + '(\\d+)' + FINE, 'g'), (_, n) => ctx.grezzi[Number(n)] ?? '');
}

export function sicuro(url: string): string | null {
  const u = url.trim();
  if (/^(javascript|vbscript|data:text)/i.test(u)) return null;
  return u;
}

function frase(nodi: PhrasingContent[], ctx: Ctx): Pezzo[] {
  return nodi.flatMap((n) => inLinea(n, ctx));
}

function inLinea(n: PhrasingContent, ctx: Ctx): Pezzo[] {
  switch (n.type) {
    case 'text':
      return testo(n.value, ctx);
    case 'emphasis':
      return [{ t: 'corsivo', figli: frase(n.children, ctx) }];
    case 'strong':
      return [{ t: 'grassetto', figli: frase(n.children, ctx) }];
    case 'delete':
      return [{ t: 'barrato', figli: frase(n.children, ctx) }];
    case 'inlineCode':
      return [{ t: 'codice', testo: grezzo(n.value, ctx) }];
    case 'break':
      return [{ t: 'acapo' }];
    case 'link': {
      const h = sicuro(n.url);
      // Un riferimento a un paragrafo (#p20) resta un link interno; gli altri indirizzi si scrivono.
      return h ? [{ t: 'link', indirizzo: h, figli: frase(n.children, ctx) }] : frase(n.children, ctx);
    }
    case 'image': {
      const s = sicuro(n.url);
      return s ? [{ t: 'immagine', src: s, alt: testoPezzi(testo(n.alt ?? '', ctx)) }] : [];
    }
    case 'html':
      return /^<br\s*\/?>$/i.test(n.value) ? [{ t: 'acapo' }] : [];
    case 'footnoteReference':
      return [];
    default:
      // linkReference e imageReference: senza definizione il lettore non li crea.
      return 'children' in n ? frase((n as { children: PhrasingContent[] }).children, ctx) : 'value' in n ? testo(String((n as { value: string }).value), ctx) : [];
  }
}

function blocco(n: RootContent | Nodes, ctx: Ctx): Blocco[] {
  switch (n.type) {
    case 'paragraph': {
      // Un'immagine da sola in un paragrafo è una figura, con la didascalia.
      const f = n.children.filter((c) => !(c.type === 'text' && !c.value.trim()));
      if (f.length === 1 && f[0].type === 'image') {
        const s = sicuro(f[0].url);
        if (s && ctx.segni.figura) return [ctx.segni.figura(s, testo(f[0].alt ?? '', ctx), f[0].title ?? null)];
      }
      return [{ b: 'paragrafo', pezzi: frase(n.children, ctx) }];
    }
    case 'heading':
      return [{ b: 'titolo', livello: n.depth, numero: '', pezzi: frase(n.children, ctx) }];
    case 'blockquote':
      return [{ b: 'citazione', blocchi: n.children.flatMap((c) => blocco(c, ctx)) }];
    case 'list':
      return [{ b: 'elenco', ordinato: !!n.ordered, inizio: n.start ?? 1, largo: !!n.spread, voci: n.children.map((li) => li.children.flatMap((c) => blocco(c, ctx))) }];
    case 'code':
      return [{ b: 'codice', testo: grezzo(n.value, ctx) }];
    case 'thematicBreak':
      return [{ b: 'linea' }];
    case 'table': {
      const all = n.align ?? [];
      const [testa, ...righe] = n.children;
      const scritto = (r: (typeof righe)[number], k: number) => (r.children[k] ? testoNodi(r.children[k].children) : '');
      // Colonne di soli numeri: allineate a destra, cifre della stessa larghezza.
      const colonne = all.map((a, k) => ({ allinea: a ?? null, numerica: righe.length > 0 && righe.every((r) => /^[\s\d.,%€$+\-–−]*$/.test(scritto(r, k)) && scritto(r, k).trim() !== '') }));
      return [{ b: 'tabella', colonne, testa: testa ? testa.children.map((c) => frase(c.children, ctx)) : null, righe: righe.map((r) => r.children.map((c) => frase(c.children, ctx))) }];
    }
    case 'html':
    case 'definition':
    case 'footnoteDefinition':
    case 'yaml':
      return [];
    default:
      return 'children' in n ? (n.children as RootContent[]).flatMap((c) => blocco(c, ctx)) : [];
  }
}

function testoNodi(nodi: PhrasingContent[]): string {
  return nodi.map((x) => ('value' in x ? String(x.value) : 'children' in x ? testoNodi(x.children as PhrasingContent[]) : '')).join('');
}
