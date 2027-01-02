// Motori · Traduttore .md — testo visibile
// Il testo di un paragrafo come lo si legge (senza **, *, ~~, `, segni degli elenchi, recinti del
// codice) e, per ogni lettera, il punto del markdown da cui viene. Serve alla ricerca: si cerca
// in quello che si vede e si sostituisce nel file al posto giusto.
// Le regole sono le stesse con cui la vista Testo mostra il paragrafo: note [^…], citazioni [@…],
// immagini in mezzo a una frase e indirizzi restano scritti com'è (si vedono anche nel foglio).

import { leggiBlocco } from './blocchi';
import { partiImmagine } from './immagine';

export interface Visibile {
  testo: string;
  /** mappa[k] = posizione nel markdown della lettera k; mappa[testo.length] = fine. */
  mappa: number[];
  /** Scritto così com'è (codice, tabelle): niente segni da proteggere quando si sostituisce. */
  grezzo?: boolean;
  /** Per ogni lettera, com'è scritta: b grassetto, i corsivo, s barrato, c codice, l link (es. "bi"). */
  segni?: string[];
}


const LINK = /^\[([^\]\n]*)\]\(([^)\n]*)\)/;
const LETTERALE = /^(\[\^[^\]\s]+\]|\[@[^\]]+\]|!?\[[^\]\n]*\]\([^)\n]*\)|<https?:[^>\s]+>|https?:\/\/[^\s)]+|\[\[[^\]\n]+\]\])/;
const PUNTEGGIATURA = /[\\`*_{}[\]()#+\-.!~|>]/;
const ALNUM = /[\p{L}\p{N}]/u;

/** Tipi di paragrafo che la vista mostra così come sono scritti. */
const GREZZI = new Set(['tabella', 'html', 'altro']);

/** Il testo visibile di un paragrafo (o di un titolo, con tipo 'titolo'). */
export function testoVisibile(md: string, tipo: string): Visibile {
  if (tipo === 'titolo') {
    const m = md.match(/^(#{1,6}[ \t]*)(.*?)[ \t]*#*[ \t]*$/);
    if (m) return inLinea(md, m[1].length, m[1].length + m[2].length);
    // Titolo sottolineato (=== o ---): le righe sopra la sottolineatura, unite da uno spazio.
    const out: Visibile = { testo: '', mappa: [], segni: [] };
    const righe = md.split('\n');
    let pos = 0;
    righe.slice(0, -1).forEach((r, k) => {
      if (k > 0) {
        out.testo += ' ';
        out.mappa.push(pos - 1);
        out.segni!.push('');
      }
      const v = inLinea(md, pos, pos + r.length);
      out.testo += v.testo;
      out.mappa.push(...v.mappa.slice(0, -1));
      out.segni!.push(...v.segni!);
      pos += r.length + 1;
    });
    out.mappa.push(Math.max(0, pos - 1));
    return out;
  }
  if (GREZZI.has(tipo)) return identico(md);
  const b = leggiBlocco(md);
  if (tipo === 'codice') {
    if (!b || b.forma.tipo !== 'codice') return identico(md);
    // Dentro i recinti: le righe come sono.
    const inizio = md.indexOf('\n') + 1;
    const fine = md.lastIndexOf('\n');
    return identico(md.slice(inizio, fine), inizio);
  }
  if ((tipo === 'elenco' || tipo === 'citazione') && !b) return identico(md);
  if (b && b.forma.tipo !== 'codice' && (tipo !== 'testo' || (b.forma.tipo === 'elenco' && b.forma.intro))) {
    // Voci senza segni, una per riga.
    const out: Visibile = { testo: '', mappa: [], segni: [] };
    let pos = 0;
    const righe = md.split('\n');
    righe.forEach((r, k) => {
      const voce = b.voci[k] ?? r;
      const da = pos + r.length - voce.length;
      const v = inLinea(md, da, pos + r.length);
      if (k > 0) {
        out.testo += '\n';
        out.mappa.push(pos - 1);
        out.segni!.push('');
      }
      out.testo += v.testo;
      out.mappa.push(...v.mappa.slice(0, -1));
      out.segni!.push(...v.segni!);
      pos += r.length + 1;
    });
    out.mappa.push(md.length);
    return out;
  }
  if (tipo !== 'testo' && tipo !== 'immagine' && tipo !== 'elenco' && tipo !== 'citazione') return identico(md);
  // Un'immagine si vede come figura: di scritto c'è la didascalia.
  const im = tipo === 'immagine' ? partiImmagine(md) : null;
  return im ? inLinea(md, im.da, im.a) : inLinea(md, 0, md.length);
}

function identico(t: string, base = 0): Visibile {
  const mappa = new Array<number>(t.length + 1);
  for (let k = 0; k <= t.length; k++) mappa[k] = base + k;
  return { testo: t, mappa, grezzo: true };
}

/** Markdown in linea fra le posizioni da e a: le stesse regole della vista Testo. */
function inLinea(s: string, da: number, a: number): Visibile {
  const out: Visibile = { testo: '', mappa: [], segni: [] };
  leggi(s, da, a, new Set(), out);
  out.mappa.push(a);
  return out;
}

const LETTERA: Record<string, string> = { bold: 'b', italic: 'i', strike: 's', link: 'l' };

function metti(out: Visibile, s: string, da: number, a: number, segni: Set<string>, codice = false) {
  let come = codice ? 'c' : '';
  for (const x of segni) come += LETTERA[x];
  for (let k = da; k < a; k++) {
    out.testo += s[k];
    out.mappa.push(k);
    out.segni!.push(come);
  }
}

function leggi(s: string, da: number, a: number, segni: Set<string>, out: Visibile) {
  let i = da;
  const con = (x: string) => new Set([...segni, x]);
  while (i < a) {
    const c = s[i];
    if (c === '\\' && i + 1 < a && PUNTEGGIATURA.test(s[i + 1])) {
      metti(out, s, i + 1, i + 2, segni);
      i += 2;
      continue;
    }
    if (c === '`') {
      const j = s.indexOf('`', i + 1);
      if (j > i + 1 && j < a) {
        metti(out, s, i + 1, j, segni, true);
        i = j + 1;
        continue;
      }
    }
    if (c === '[' && !segni.has('link') && s[i + 1] !== '^' && s[i + 1] !== '@' && s[i + 1] !== '[') {
      const m = s.slice(i, a).match(LINK);
      if (m && m[1] !== '') {
        leggi(s, i + 1, i + 1 + m[1].length, con('link'), out);
        i += m[0].length;
        continue;
      }
    }
    if (c === '[' || c === '<' || c === 'h' || c === '!') {
      const m = s.slice(i, a).match(LETTERALE);
      if (m && (c !== 'h' || i === 0 || !ALNUM.test(s[i - 1]))) {
        metti(out, s, i, i + m[0].length, segni);
        i += m[0].length;
        continue;
      }
    }
    if (c === '*' && s[i + 1] === '*' && !segni.has('bold')) {
      const j = s.indexOf('**', i + 2);
      if (j > i + 2 && j + 2 <= a) {
        leggi(s, i + 2, j, con('bold'), out);
        i = j + 2;
        continue;
      }
    }
    if (c === '~' && s[i + 1] === '~' && !segni.has('strike')) {
      const j = s.indexOf('~~', i + 2);
      if (j > i + 2 && j + 2 <= a) {
        leggi(s, i + 2, j, con('strike'), out);
        i = j + 2;
        continue;
      }
    }
    if ((c === '*' || (c === '_' && (i === 0 || !ALNUM.test(s[i - 1])))) && !segni.has('italic')) {
      let j = i + 1;
      while (j < a) {
        j = s.indexOf(c, j);
        if (j < 0 || j >= a) {
          j = -1;
          break;
        }
        if (c === '*' && s[j + 1] === '*' && s[j - 1] !== '*') {
          j += 2;
          continue;
        }
        if (c === '_' && j + 1 < a && ALNUM.test(s[j + 1])) {
          j++;
          continue;
        }
        break;
      }
      if (j > i + 1) {
        leggi(s, i + 1, j, con('italic'), out);
        i = j + 1;
        continue;
      }
    }
    metti(out, s, i, i + 1, segni);
    i++;
  }
}
