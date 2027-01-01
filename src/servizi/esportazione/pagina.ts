// Servizi · Esportazione — la pagina HTML da stampare in PDF
// Il documento composto (composto.ts) scritto in HTML con il CSS dello stile: l'anteprima lo
// divide in pagine e il browser le stampa in PDF. La forma della pagina è quella dei campioni
// degli stili (vedi motori/temi/esportazione).

import type { Documento } from '../../nucleo/modello';
import { cssStile, stileDa } from '../../motori/temi/esportazione';
import { componi, firma } from './composto';
import { blocchiInHtml, esc, pezziInHtml } from './html';
import type { Impostazioni } from './impostazioni';

export interface PaginaEsportata {
  /** Il contenuto di <body>. */
  corpo: string;
  /** Il CSS dello stile (senza i caratteri). */
  css: string;
  titolo: string;
  lingua: string;
  avvisi: string[];
  conteggi: { paragrafi: number; note: number; fonti: number; figure: number };
}

export function paginaDaEsportare(d: Documento, imp: Impostazioni, nomeFile?: string): PaginaEsportata {
  const stile = stileDa(imp.stile);
  const c = componi(d, imp, nomeFile);
  const testo = c.corpo.map((b) => blocchiInHtml([b])).join('\n');

  // Note di chiusura: il numero sta in <b> davanti al primo capoverso.
  const voci = c.note.map((blocchi, k) => {
    const html = blocchiInHtml(blocchi);
    const n = k + 1;
    return html.startsWith('<p>') ? `<p id="nota-${n}"><b>${n}</b>${html.slice(3)}` : `<p id="nota-${n}"><b>${n}</b></p>${html}`;
  });
  const note = voci.length ? `<section class="note">${insieme('<h1 class="x" id="note">Note</h1>', voci)}</section>` : '';
  const fonti = c.bibliografia.map((p) => `<p>${pezziInHtml(p).replace(/<(\/?)em>/g, '<$1i>')}</p>`);
  const bib = fonti.length ? `<section class="bib">${insieme('<h1 class="x" id="bibliografia">Bibliografia</h1>', fonti)}</section>` : '';

  // Più autori: uno per riga; nella firma dell'Articolo «A, B e C».
  const au = c.autori.map(esc).join('<br>');
  const st = esc(c.sottotitolo);
  const da = esc(c.data);
  const riassunto = blocchiInHtml(c.riassunto);
  let apertura = '';
  if (imp.frontespizio) {
    const ti = `<div class="ti">${esc(c.titolo)}</div>`;
    if (stile.apertura === 'frontespizio' || stile.apertura === 'semplice')
      apertura = `<header class="front">${au ? `<div class="au">${au}</div>` : ''}${ti}${st ? `<div class="st">${st}</div>` : ''}${da ? `<div class="da">${da}</div>` : ''}</header>`;
    else if (stile.apertura === 'copertina')
      apertura = `<header class="front">${ti}${st ? `<div class="st">${st}</div>` : ''}${au || da ? `<div class="da">${[au, da].filter(Boolean).join('<br>')}</div>` : ''}</header>`;
    else {
      // Articolo: il sommario sta sotto il titolo (il riassunto, o il sottotitolo se manca).
      const sommario = riassunto ? riassunto.replace(/<\/?p>/g, ' ').trim() : st;
      apertura = `<header class="front">${ti}${sommario ? `<div class="ab">${sommario}</div>` : ''}${au || da ? `<div class="au">${esc(firma(c.autori))}${da ? ` <span>${da}</span>` : ''}</div>` : ''}</header>`;
    }
    if (stile.nomeRiassunto && riassunto) apertura += `<section class="ab"><h1 class="x">${esc(stile.nomeRiassunto)}</h1>${riassunto}</section>`;
  }
  let sommario = '';
  if (imp.indice && c.indice.length) {
    sommario = `<nav><h1 class="x">Indice</h1>${c.indice
      .map((v) => `<p class="t${v.livello}"><span class="num">${esc(v.numero)}</span><span>${esc(v.testo)}</span><i></i><b><a href="#${v.id}"></a></b></p>`)
      .join('')}</nav>`;
  }

  const corpo = `${apertura}${sommario}<main>${testo}${bib}${note}</main>`;
  // Senza apertura né indice il testo comincia dalla prima pagina (non da una pagina nuova);
  // nell'Articolo il testo segue il titolo sulla stessa pagina.
  const subito = !(apertura || sommario) || stile.apertura === 'testata';
  const css = cssStile(stile, c.titolo) + (subito ? '\nbody > main { break-before: auto !important; }' : '');
  return { corpo, css, titolo: c.titolo, lingua: c.lingua, avvisi: c.avvisi, conteggi: c.conteggi };
}

/**
 * Il titolo di una sezione resta attaccato alla prima voce: l'impaginatore non sempre rispetta
 * break-after: avoid, un riquadro con break-inside: avoid sì.
 */
function insieme(titolo: string, voci: string[]): string {
  if (!voci.length) return titolo;
  return `<div style="break-inside:avoid">${titolo}${voci[0]}</div>${voci.slice(1).join('')}`;
}
