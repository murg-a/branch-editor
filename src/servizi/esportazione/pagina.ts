// Servizi · Esportazione — la pagina HTML da stampare in PDF
// Il documento composto (composto.ts) scritto in HTML con il CSS dello stile: l'anteprima lo
// divide in pagine e il browser le stampa in PDF. La forma della pagina è quella dei campioni
// degli stili (vedi motori/temi/esportazione).

import type { Documento } from '../../nucleo/modello';
import { cssStile, stileDa } from '../../motori/temi/esportazione';
import { componi, firma } from './composto';
import { blocchiInHtml, esc, pezziInHtml } from './html';
import type { Impostazioni } from './impostazioni';
import type { Blocco, Pezzo } from './markdown';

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

/** I blocchi con gli indirizzi delle immagini tradotti; quelle che non ci sono finiscono in mancano. */
function conIndirizzi(blocchi: readonly Blocco[], indirizzo: Indirizzo, mancano: Set<string>): Blocco[] {
  const trova = (src: string): string => {
    const u = indirizzo(src);
    if (u === null) mancano.add(src);
    return u ?? src;
  };
  const pezzi = (l: readonly Pezzo[]): Pezzo[] => l.map((p) => (p.t === 'immagine' ? { ...p, src: trova(p.src) } : 'figli' in p ? { ...p, figli: pezzi(p.figli) } : p));
  return blocchi.map((b): Blocco => {
    switch (b.b) {
      case 'paragrafo':
      case 'titolo':
        return { ...b, pezzi: pezzi(b.pezzi) };
      case 'citazione':
        return { ...b, blocchi: conIndirizzi(b.blocchi, indirizzo, mancano) };
      case 'elenco':
        return { ...b, voci: b.voci.map((v) => conIndirizzi(v, indirizzo, mancano)) };
      case 'tabella':
        return { ...b, testa: b.testa && b.testa.map(pezzi), righe: b.righe.map((r) => r.map(pezzi)) };
      case 'figura':
        return { ...b, src: trova(b.src), didascalia: pezzi(b.didascalia) };
      default:
        return b;
    }
  });
}

/** L'indirizzo con cui mostrare un'immagine; null se non si trova. */
export type Indirizzo = (src: string) => string | null;

export function paginaDaEsportare(d: Documento, imp: Impostazioni, nomeFile?: string, indirizzo?: Indirizzo): PaginaEsportata {
  const stile = stileDa(imp.stile);
  const c = componi(d, imp, nomeFile);
  if (indirizzo) {
    const mancano = new Set<string>();
    c.corpo = conIndirizzi(c.corpo, indirizzo, mancano);
    c.note = c.note.map((n) => conIndirizzi(n, indirizzo, mancano));
    c.riassunto = conIndirizzi(c.riassunto, indirizzo, mancano);
    if (mancano.size) c.avvisi.push(`${mancano.size === 1 ? 'Un’immagine non si trova' : mancano.size + ' immagini non si trovano'}: ${[...mancano].slice(0, 3).join(', ')}${mancano.size > 3 ? '…' : ''}.`);
  }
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
