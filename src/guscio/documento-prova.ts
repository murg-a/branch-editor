// Documento finto per la prova di velocità: circa 200 pagine e 600 schede in mappa.
import { type Documento, type Elemento, type Paragrafo, nuovoId } from '../nucleo/modello';

const PAROLE = (
  'il porto nasce come approdo riparato e cresce con i commerci del medioevo quando le navi ' +
  'arrivavano cariche di sale grano stoffe e spezie mentre la città si allargava verso il mare ' +
  'con nuovi moli magazzini e banchine che cambiavano la forma della costa e la vita di chi ci lavorava'
).split(' ');

function frase(r: () => number, n: number): string {
  const w: string[] = [];
  for (let i = 0; i < n; i++) w.push(PAROLE[Math.floor(r() * PAROLE.length)]);
  w[0] = w[0][0].toUpperCase() + w[0].slice(1);
  if (w.length > 6) w[3] = `**${w[3]}**`;
  return w.join(' ') + '.';
}

function paragrafo(r: () => number, parole: number, usati: Set<string>): Paragrafo {
  const frasi: string[] = [];
  let n = 0;
  while (n < parole) {
    const k = 12 + Math.floor(r() * 14);
    frasi.push(frase(r, k));
    n += k;
  }
  return { id: nuovoId('p', usati), tipo: 'testo', testo: frasi.join(' ') };
}

export function documentoDiProva(righe = 450, alternative = 150): Documento {
  let seme = 42;
  const r = () => ((seme = (seme * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const usati = new Set<string>();
  const corpo: Elemento[] = [];
  let altRestanti = alternative;
  for (let i = 0; i < righe; i++) {
    if (i % 25 === 0) corpo.push({ tipo: 'titolo', id: nuovoId('h', usati), testo: `${i % 100 === 0 ? '#' : '##'} Capitolo ${Math.floor(i / 25) + 1}` });
    const centro = paragrafo(r, 110 + Math.floor(r() * 40), usati);
    const sinistra: Paragrafo[] = [];
    const destra: Paragrafo[] = [];
    // Un'alternativa ogni tre righe, a volte più d'una.
    if (altRestanti > 0 && i % 3 === 0) {
      const quante = Math.min(altRestanti, i % 15 === 0 ? 3 : 1);
      for (let k = 0; k < quante; k++) (k % 2 ? sinistra : destra).push(paragrafo(r, 40, usati));
      altRestanti -= quante;
    }
    corpo.push({ tipo: 'riga', id: nuovoId('r', usati), sinistra, centro, destra });
  }
  return { intestazione: { testo: '---\ntitle: "Documento di prova (200 pagine)"\nlang: it\n---' }, corpo, attesa: [], note: [], noteNascoste: null };
}
