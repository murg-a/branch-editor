// Servizi · Esportazione — dai blocchi all'HTML della pagina da stampare.

import { leggiBlocchi, type Blocco, type Pezzo, type Segni } from './markdown';

/** Indirizzi che la pagina sa mostrare; quelli accanto al file li traduce prima pagina.ts, se ci sono. */
const SI_VEDE = /^(https?:|data:image\/|blob:)/i;

export function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Il markdown di un blocco in HTML. */
export function mdInHtml(md: string, segni: Segni): string {
  return blocchiInHtml(leggiBlocchi(md, segni));
}

export function pezziInHtml(pezzi: readonly Pezzo[]): string {
  return pezzi.map(pezzo).join('');
}

function pezzo(p: Pezzo): string {
  switch (p.t) {
    case 'testo':
      return esc(p.testo);
    case 'corsivo':
      return `<em>${pezziInHtml(p.figli)}</em>`;
    case 'grassetto':
      return `<strong>${pezziInHtml(p.figli)}</strong>`;
    case 'barrato':
      return `<del>${pezziInHtml(p.figli)}</del>`;
    case 'codice':
      return `<code>${esc(p.testo)}</code>`;
    case 'acapo':
      return '<br>';
    case 'link':
      return `<a href="${esc(p.indirizzo)}">${pezziInHtml(p.figli)}</a>`;
    case 'nota':
      return `<a class="n" href="#nota-${p.numero}" id="richiamo-${p.numero}">${p.numero}</a>`;
    case 'citazione':
      return `<cite${p.mancante ? ' class="mancante"' : ''}>${esc(p.testo)}</cite>`;
    case 'immagine':
      return SI_VEDE.test(p.src) ? `<img src="${esc(p.src)}" alt="${esc(p.alt)}">` : `[Immagine: ${esc(p.src)}]`;
  }
}

export function blocchiInHtml(blocchi: readonly Blocco[]): string {
  return blocchi.map(blocco).join('');
}

function blocco(n: Blocco): string {
  const id = n.ancora ? ` id="${esc(n.ancora)}"` : '';
  switch (n.b) {
    case 'paragrafo':
      return `<p${id}>${pezziInHtml(n.pezzi)}</p>`;
    case 'titolo':
      return `<h${n.livello}${id}>${n.numero ? `<span class="num">${esc(n.numero)}</span>` : ''}${pezziInHtml(n.pezzi)}</h${n.livello}>`;
    case 'citazione':
      return `<blockquote${id}>${blocchiInHtml(n.blocchi)}</blockquote>`;
    case 'elenco': {
      const tag = n.ordinato ? 'ol' : 'ul';
      const inizio = n.ordinato && n.inizio !== 1 ? ` start="${n.inizio}"` : '';
      const voce = (v: Blocco[]) => v.map((c) => (c.b === 'paragrafo' && !n.largo ? pezziInHtml(c.pezzi) : blocco(c))).join('');
      return `<${tag}${id}${inizio}>${n.voci.map((v) => `<li>${voce(v)}</li>`).join('')}</${tag}>`;
    }
    case 'codice':
      return `<pre${id}><code>${esc(n.testo)}</code></pre>`;
    case 'linea':
      return `<hr${id}>`;
    case 'tabella': {
      const cella = (tag: string, c: Pezzo[] | undefined, k: number) => {
        const { allinea, numerica } = n.colonne[k] ?? { allinea: null, numerica: false };
        return `<${tag}${numerica && !allinea ? ' class="d"' : ''}${allinea ? ` style="text-align:${allinea}"` : ''}>${c ? pezziInHtml(c) : ''}</${tag}>`;
      };
      const riga = (tag: string, r: Pezzo[][]) => `<tr>${r.map((c, k) => cella(tag, c, k)).join('')}</tr>`;
      return `<figure${id} class="tab"><table>${n.testa ? `<thead>${riga('th', n.testa)}</thead>` : ''}<tbody>${n.righe.map((r) => riga('td', r)).join('')}</tbody></table></figure>`;
    }
    case 'figura': {
      const scritta = pezziInHtml(n.didascalia);
      const testa = n.numero ? `<b>Figura ${n.numero}.</b>${scritta ? ' ' : ''}` : '';
      const img = SI_VEDE.test(n.src) ? `<img src="${esc(n.src)}" alt="${esc(n.alt)}">` : `<span class="manca-immagine">Immagine: ${esc(n.src)}</span>`;
      return `<figure${id} class="fig">${img}${testa || scritta ? `<figcaption>${testa}${scritta}</figcaption>` : ''}</figure>`;
    }
  }
}
