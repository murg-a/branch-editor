// Servizi · Esportazione — il documento da esportare
// Unico posto dove si decide cosa esce: solo il tronco (i centri delle righe e i titoli), mai le
// alternative né i paragrafi In attesa. Le note diventano note di chiusura numerate nell'ordine
// del testo; le citazioni si compongono (autore anno); in fondo la bibliografia, poi le note.
// Il risultato è una pagina HTML con il CSS dello stile: l'anteprima la divide in pagine e il
// browser la stampa in PDF. La forma della pagina è quella dei campioni degli stili (vedi
// motori/temi/esportazione).

import type { Documento } from '../../nucleo/modello';
import { livelloTitolo } from '../../nucleo/modello';
import { numeraStruttura, testoTitolo } from '../../nucleo/calcoli';
import { leggiNote, statoNote } from '../../motori/traduttore-md';
import { citazioneComposta, leggiFonti, ordinaBibliografia, trovaCitazioni, voceBibliografia, type Fonte } from '../../motori/bibliografia';
import { cssStile, stileDa } from '../../motori/temi/esportazione';
import { esc, mdInHtml, type Segni } from './html';
import { leggiDati, type Impostazioni } from './impostazioni';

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
  const dati = leggiDati(d.intestazione);
  const fonti = leggiFonti(d.intestazione);
  const perCodice = new Map<string, Fonte>(fonti.map((f) => [f.id, f]));
  const testiNote = new Map(leggiNote(d).map((n) => [n.etichetta, n.testo]));
  const { numeri: numeriNote } = statoNote(d);
  const avvisi: string[] = [];
  const mancanti = new Set<string>();
  const noteSenzaTesto = new Set<string>();
  const citati = new Set<string>();
  let figure = 0;

  const segni: Segni = {
    nota(e) {
      const n = numeriNote.get(e);
      if (!n) return '';
      if (!testiNote.get(e)?.trim()) noteSenzaTesto.add(e);
      return `<a class="n" href="#nota-${n}" id="richiamo-${n}">${n}</a>`;
    },
    citazione(md) {
      const c = trovaCitazioni(md)[0];
      if (!c) return esc(md);
      const r = citazioneComposta(c, perCodice);
      r.mancanti.forEach((m) => mancanti.add(m));
      c.voci.forEach((v) => citati.add(v.codice));
      return `<cite${r.mancanti.length ? ' class="mancante"' : ''}>${esc(r.testo)}</cite>`;
    },
    figura(src, alt, titolo) {
      figure++;
      const didascalia = alt || titolo || '';
      const testa = imp.figure ? `<b>Figura ${figure}.</b>${didascalia ? ' ' : ''}` : '';
      // Le immagini accanto al file (immagini/foto.jpg) arrivano con la Libreria (pezzo 7):
      // per ora al loro posto c'è un riquadro con il nome.
      const img = /^(https?:|data:image\/|blob:)/i.test(src) ? `<img src="${esc(src)}" alt="${esc(alt)}">` : `<span class="manca-immagine">Immagine: ${esc(src)}</span>`;
      return `<figure class="fig">${img}${testa || didascalia ? `<figcaption>${testa}${esc(didascalia)}</figcaption>` : ''}</figure>`;
    },
  };

  const { titoli: numeriTitoli } = numeraStruttura(d.corpo);
  const parti: string[] = [];
  const indice: { id: string; livello: number; testo: string; numero: string }[] = [];
  let paragrafi = 0;
  let k = 0;
  for (const e of d.corpo) {
    if (e.tipo === 'titolo') {
      const liv = Math.max(1, Math.min(6, livelloTitolo(e)));
      const id = 'c' + ++k;
      // Si numerano i capitoli e i paragrafi (# e ##), come nei campioni.
      const numero = imp.numeri && liv <= 2 ? (numeriTitoli.get(e.id) ?? '').replace(/\.$/, '') : '';
      const riga = e.testo.split('\n').filter((r) => !/^[=-]+\s*$/.test(r)).join(' ').replace(/^#{1,6}[ \t]*/, '').replace(/[ \t]*#*[ \t]*$/, '');
      parti.push(`<h${liv} id="${id}">${numero ? `<span class="num">${esc(numero)}</span>` : ''}${mdInHtml(riga, segni, true)}</h${liv}>`);
      if (liv <= 2) indice.push({ id, livello: liv, testo: testoTitolo(e), numero });
    } else if (e.centro && e.centro.testo.trim()) {
      paragrafi++;
      // Il codice del paragrafo resta come ancora: i rimandi [Figura 1](#p20) portano lì.
      parti.push(mdInHtml(e.centro.testo, segni).replace(/^<(\w+)/, `<$1 id="${esc(e.centro.id)}"`));
    }
  }

  // Note di chiusura, nell'ordine dei numeri; il numero sta in <b> davanti al primo capoverso.
  // Si compongono prima della bibliografia perché anche le loro citazioni la fanno crescere.
  const ordinate = [...numeriNote.entries()].sort((a, b) => a[1] - b[1]);
  let note = '';
  if (ordinate.length) {
    const voci = ordinate.map(([e, n]) => {
      const html = mdInHtml(testiNote.get(e) ?? '', { ...segni, figura: undefined });
      return html.startsWith('<p>') ? `<p id="nota-${n}"><b>${n}</b>${html.slice(3)}` : `<p id="nota-${n}"><b>${n}</b></p>${html}`;
    });
    note = `<section class="note">${insieme('<h1 class="x" id="note">Note</h1>', voci)}</section>`;
  }

  // Bibliografia: le fonti citate (nel testo o nelle note), oppure tutte.
  let bib = '';
  let nFonti = 0;
  if (imp.bibliografia !== 'nessuna') {
    const scelte = ordinaBibliografia(imp.bibliografia === 'tutte' ? fonti : fonti.filter((f) => citati.has(f.id)));
    nFonti = scelte.length;
    if (scelte.length) {
      const voci = scelte.map((f) => `<p>${voceBibliografia(f).map((p) => (p.corsivo ? `<i>${esc(p.testo)}</i>` : esc(p.testo))).join('')}</p>`);
      bib = `<section class="bib">${insieme('<h1 class="x" id="bibliografia">Bibliografia</h1>', voci)}</section>`;
      indice.push({ id: 'bibliografia', livello: 1, testo: 'Bibliografia', numero: '' });
    }
  }
  if (note) indice.push({ id: 'note', livello: 1, testo: 'Note', numero: '' });

  const titolo = dati.titolo || (nomeFile ?? '').replace(/\.(md|markdown|txt)$/i, '') || 'Senza titolo';
  // Più autori (separati da «;» nel campo): uno per riga; nella firma dell'Articolo «A, B e C».
  const autori = dati.autore.split(';').map((a) => a.trim()).filter(Boolean).map(esc);
  const au = autori.join('<br>');
  const firma = autori.length > 1 ? autori.slice(0, -1).join(', ') + ' e ' + autori[autori.length - 1] : autori.join('');
  const st = dati.sottotitolo ? esc(dati.sottotitolo) : '';
  const da = dati.data ? esc(dati.data) : '';
  const riassunto = dati.riassunto ? mdInHtml(dati.riassunto, segni) : '';
  let apertura = '';
  if (imp.frontespizio) {
    const ti = `<div class="ti">${esc(titolo)}</div>`;
    if (stile.apertura === 'frontespizio' || stile.apertura === 'semplice')
      apertura = `<header class="front">${au ? `<div class="au">${au}</div>` : ''}${ti}${st ? `<div class="st">${st}</div>` : ''}${da ? `<div class="da">${da}</div>` : ''}</header>`;
    else if (stile.apertura === 'copertina')
      apertura = `<header class="front">${ti}${st ? `<div class="st">${st}</div>` : ''}${au || da ? `<div class="da">${[au, da].filter(Boolean).join('<br>')}</div>` : ''}</header>`;
    else {
      // Articolo: il sommario sta sotto il titolo (il riassunto, o il sottotitolo se manca).
      const sommario = riassunto ? riassunto.replace(/<\/?p>/g, ' ').trim() : st;
      apertura = `<header class="front">${ti}${sommario ? `<div class="ab">${sommario}</div>` : ''}${firma || da ? `<div class="au">${firma}${da ? ` <span>${da}</span>` : ''}</div>` : ''}</header>`;
    }
    if (stile.nomeRiassunto && riassunto) apertura += `<section class="ab"><h1 class="x">${esc(stile.nomeRiassunto)}</h1>${riassunto}</section>`;
  }
  let sommario = '';
  if (imp.indice && indice.length) {
    sommario = `<nav><h1 class="x">Indice</h1>${indice
      .map((v) => `<p class="t${v.livello}"><span class="num">${esc(v.numero)}</span><span>${esc(v.testo)}</span><i></i><b><a href="#${v.id}"></a></b></p>`)
      .join('')}</nav>`;
  }

  if (mancanti.size) avvisi.push(`Citate ma non fra le Fonti: ${[...mancanti].map((m) => '@' + m).join(', ')} (escono come «?codice»).`);
  if (noteSenzaTesto.size) avvisi.push(`${noteSenzaTesto.size === 1 ? 'Una nota è vuota' : noteSenzaTesto.size + ' note sono vuote'}.`);
  if (!paragrafi) avvisi.push('Il testo principale è vuoto.');

  const corpo = `${apertura}${sommario}<main>${parti.join('\n')}${bib}${note}</main>`;
  // Senza apertura né indice il testo comincia dalla prima pagina (non da una pagina nuova);
  // nell'Articolo il testo segue il titolo sulla stessa pagina.
  const subito = !(apertura || sommario) || stile.apertura === 'testata';
  const css = cssStile(stile, titolo) + (subito ? '\nbody > main { break-before: auto !important; }' : '');
  return { corpo, css, titolo, lingua: dati.lingua || 'it', avvisi, conteggi: { paragrafi, note: ordinate.length, fonti: nFonti, figure } };
}

/**
 * Il titolo di una sezione resta attaccato alla prima voce: l'impaginatore non sempre rispetta
 * break-after: avoid, un riquadro con break-inside: avoid sì.
 */
function insieme(titolo: string, voci: string[]): string {
  if (!voci.length) return titolo;
  return `<div style="break-inside:avoid">${titolo}${voci[0]}</div>${voci.slice(1).join('')}`;
}
