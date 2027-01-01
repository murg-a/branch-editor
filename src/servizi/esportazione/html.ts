// Servizi · Esportazione — dal markdown di un paragrafo all'HTML della pagina da stampare.
// Richiami di nota e citazioni si tolgono prima di leggere il markdown (al loro posto resta un
// segnaposto) e si rimettono già composti: così il lettore del markdown non li confonde con
// link o note di altro tipo. L'HTML scritto a mano nel file non passa: si esporta solo testo.

import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfm } from 'micromark-extension-gfm';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import type { Nodes, PhrasingContent, RootContent } from 'mdast';

export function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Come si scrivono i pezzi speciali: una nota (dal numero) e una citazione (dal testo). */
export interface Segni {
  nota(etichetta: string): string;
  citazione(md: string): string;
  /** Immagine: src e testo alternativo, già controllati. */
  figura?(src: string, alt: string, titolo: string | null): string;
}

const INIZIO = '\uE000';
const FINE = '\uE001';
const SPECIALE = /\[\^([^\]\s]+)\](?!:)|\[([^[\]\n]*@[^[\]\n]*)\](?!\(|:)/g;

/** Il markdown di un blocco in HTML. */
export function mdInHtml(md: string, segni: Segni, inLinea = false): string {
  const speciali: string[] = [];
  const grezzi: string[] = [];
  const pulito = md.replace(SPECIALE, (tutto, nota: string | undefined, cit: string | undefined) => {
    if (cit !== undefined && cit.startsWith('^')) return tutto;
    speciali.push(nota !== undefined ? segni.nota(nota) : segni.citazione(tutto));
    grezzi.push(tutto);
    return INIZIO + (speciali.length - 1) + FINE;
  });
  const albero = fromMarkdown(pulito, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const ctx: Ctx = { speciali, grezzi, segni };
  const figli = albero.children;
  // In linea (titoli, voci): il paragrafo unico non si avvolge in <p>.
  if (inLinea && figli.length === 1 && figli[0].type === 'paragraph') return frase(figli[0].children, ctx);
  if (inLinea && figli.length === 1 && figli[0].type === 'heading') return frase(figli[0].children, ctx);
  return figli.map((n) => blocco(n, ctx)).join('');
}

interface Ctx {
  speciali: string[];
  grezzi: string[];
  segni: Segni;
}

function testo(t: string, ctx: Ctx): string {
  if (!t.includes(INIZIO)) return esc(t);
  let out = '';
  for (const pezzo of t.split(INIZIO)) {
    const k = pezzo.indexOf(FINE);
    if (k < 0) out += esc(pezzo);
    else out += (ctx.speciali[Number(pezzo.slice(0, k))] ?? '') + esc(pezzo.slice(k + 1));
  }
  return out;
}

/** Dentro il codice i segnaposto tornano il testo scritto. */
function grezzo(t: string, ctx: Ctx): string {
  return esc(t.replace(new RegExp(INIZIO + '(\\d+)' + FINE, 'g'), (_, n) => ctx.grezzi[Number(n)] ?? ''));
}

function sicuro(url: string): string | null {
  const u = url.trim();
  if (/^(javascript|vbscript|data:text)/i.test(u)) return null;
  return u;
}

function frase(nodi: PhrasingContent[], ctx: Ctx): string {
  return nodi.map((n) => inLinea(n, ctx)).join('');
}

function inLinea(n: PhrasingContent, ctx: Ctx): string {
  switch (n.type) {
    case 'text':
      return testo(n.value, ctx);
    case 'emphasis':
      return `<em>${frase(n.children, ctx)}</em>`;
    case 'strong':
      return `<strong>${frase(n.children, ctx)}</strong>`;
    case 'delete':
      return `<del>${frase(n.children, ctx)}</del>`;
    case 'inlineCode':
      return `<code>${grezzo(n.value, ctx)}</code>`;
    case 'break':
      return '<br>';
    case 'link': {
      const h = sicuro(n.url);
      // Un riferimento a un paragrafo (#p20) resta un link interno; gli altri indirizzi si scrivono.
      return h ? `<a href="${esc(h)}">${frase(n.children, ctx)}</a>` : frase(n.children, ctx);
    }
    case 'image': {
      const s = sicuro(n.url);
      return s ? `<img src="${esc(s)}" alt="${esc(n.alt ?? '')}">` : '';
    }
    case 'html':
      return /^<br\s*\/?>$/i.test(n.value) ? '<br>' : '';
    case 'footnoteReference':
      return '';
    case 'linkReference':
    case 'imageReference':
      // Senza definizione il lettore non li crea: qui non dovrebbero arrivare.
      return 'children' in n ? frase(n.children as PhrasingContent[], ctx) : '';
    default:
      return 'children' in n ? frase((n as { children: PhrasingContent[] }).children, ctx) : 'value' in n ? testo(String((n as { value: string }).value), ctx) : '';
  }
}

function blocco(n: RootContent | Nodes, ctx: Ctx): string {
  switch (n.type) {
    case 'paragraph': {
      // Un'immagine da sola in un paragrafo è una figura, con la didascalia.
      const f = n.children.filter((c) => !(c.type === 'text' && !c.value.trim()));
      if (f.length === 1 && f[0].type === 'image') {
        const s = sicuro(f[0].url);
        if (s && ctx.segni.figura) return ctx.segni.figura(s, f[0].alt ?? '', f[0].title ?? null);
      }
      return `<p>${frase(n.children, ctx)}</p>`;
    }
    case 'heading':
      return `<h${n.depth}>${frase(n.children, ctx)}</h${n.depth}>`;
    case 'blockquote':
      return `<blockquote>${n.children.map((c) => blocco(c, ctx)).join('')}</blockquote>`;
    case 'list': {
      const tag = n.ordered ? 'ol' : 'ul';
      const inizio = n.ordered && n.start != null && n.start !== 1 ? ` start="${n.start}"` : '';
      return `<${tag}${inizio}>${n.children.map((li) => `<li>${li.children.map((c) => (c.type === 'paragraph' && !n.spread ? frase(c.children, ctx) : blocco(c, ctx))).join('')}</li>`).join('')}</${tag}>`;
    }
    case 'code':
      return `<pre><code>${grezzo(n.value, ctx)}</code></pre>`;
    case 'thematicBreak':
      return '<hr>';
    case 'table': {
      const all = n.align ?? [];
      // Colonne di soli numeri: allineate a destra, cifre della stessa larghezza (classe "d").
      const numeriche = all.map((_, k) => n.children.slice(1).length > 0 && n.children.slice(1).every((r) => /^[\s\d.,%€$+\-–−]*$/.test(testoCella(r.children[k])) && testoCella(r.children[k]).trim() !== ''));
      const cella = (tag: string, c: { children: PhrasingContent[] } | undefined, k: number) => {
        const cls = numeriche[k] && !all[k] ? ' class="d"' : '';
        return `<${tag}${cls}${all[k] ? ` style="text-align:${all[k]}"` : ''}>${c ? frase(c.children, ctx) : ''}</${tag}>`;
      };
      const [testa, ...righe] = n.children;
      return `<figure class="tab"><table>${testa ? `<thead><tr>${testa.children.map((c, k) => cella('th', c, k)).join('')}</tr></thead>` : ''}<tbody>${righe.map((r) => `<tr>${r.children.map((c, k) => cella('td', c, k)).join('')}</tr>`).join('')}</tbody></table></figure>`;
    }
    case 'html':
    case 'definition':
    case 'footnoteDefinition':
    case 'yaml':
      return '';
    default:
      return 'children' in n ? (n.children as RootContent[]).map((c) => blocco(c, ctx)).join('') : '';
  }
}

function testoCella(c: { children: PhrasingContent[] } | undefined): string {
  if (!c) return '';
  return c.children.map((x) => ('value' in x ? String(x.value) : 'children' in x ? testoCella(x as { children: PhrasingContent[] }) : '')).join('');
}
