// Nucleo · Calcoli
// Numeri che si ricavano dal documento e non si salvano mai: si ricalcolano ogni volta.
// I conteggi del solo tronco, il titolo del documento, i numeri § e l'indice dei capitoli.

import { livelloTitolo, type Documento, type Elemento, type Id, type Titolo } from '../modello';

export interface Conteggi {
  parole: number;
  caratteri: number;
  caratteriSenzaSpazi: number;
}

/** Toglie i segni del markdown e lascia il testo che si legge. */
export function testoLeggibile(md: string): string {
  return md
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/\[\^[^\]\s]+\]/g, '') // richiami di nota
    .replace(/\[[^[\]\n]*@[^[\]\n]*\](?!\()/g, '') // citazioni [@rossi2020, p. 3]
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1') // link e immagini: resta il testo
    .replace(/^\s{0,3}(?:[-*+]|\d+[.)])[ \t]+/gm, '') // segni degli elenchi
    .replace(/^\s{0,3}>[ \t]?/gm, '') // citazioni
    .replace(/^\|?[\s:|-]+\|[\s:|-]*$/gm, '') // riga di separazione delle tabelle
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\\(.)/g, '$1');
}

/** Conteggi del solo tronco: titoli e paragrafi al centro. Rami e attesa non contano. */
export function conteggiTronco(d: Documento): Conteggi {
  let parole = 0;
  let caratteri = 0;
  let senza = 0;
  let primo = true;
  for (const e of d.corpo) {
    const md = e.tipo === 'titolo' ? e.testo : e.centro?.testo;
    if (!md) continue;
    const t = testoLeggibile(md).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    parole += t.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
    // Tra un paragrafo e l'altro conta un a capo, come fanno gli altri programmi di scrittura.
    caratteri += t.length + (primo ? 0 : 1);
    senza += t.replace(/\s/g, '').length;
    primo = false;
  }
  return { parole, caratteri, caratteriSenzaSpazi: senza };
}

/** Il titolo scritto nell'intestazione del file (title: ...), se c'è. */
export function titoloDocumento(d: Documento): string | null {
  const t = d.intestazione?.testo;
  if (!t) return null;
  const m = t.match(/^title:[ \t]*(.+?)[ \t]*$/m);
  if (!m) return null;
  let v = m[1];
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v.trim() || null;
}

// ---------------------------------------------------------------------------
// Numeri della vista Struttura (e della Mappa): titoli 1. / 1.1 / 1.1.1, paragrafi § 1, 2, 3...

export interface Numeri {
  titoli: Map<Id, string>;
  /** Solo le righe con il centro pieno: i centri vuoti non hanno numero. */
  paragrafi: Map<Id, number>;
}

export function numeraStruttura(corpo: readonly Elemento[]): Numeri {
  const titoli = new Map<Id, string>();
  const paragrafi = new Map<Id, number>();
  const contatori = [0, 0, 0, 0, 0, 0];
  let s = 0;
  for (const e of corpo) {
    if (e.tipo === 'titolo') {
      const liv = Math.max(1, Math.min(6, livelloTitolo(e)));
      contatori[liv - 1]++;
      for (let k = liv; k < 6; k++) contatori[k] = 0;
      const parti = contatori.slice(0, liv);
      // Livelli saltati (es. ## senza #) non lasciano "0." in testa.
      while (parti.length > 1 && parti[0] === 0) parti.shift();
      titoli.set(e.id, parti.length === 1 ? `${parti[0]}.` : parti.join('.'));
    } else if (e.centro) paragrafi.set(e.id, ++s);
  }
  return { titoli, paragrafi };
}

/** Il testo di un titolo senza "#" e senza segni del markdown. */
export function testoTitolo(t: Titolo): string {
  return testoLeggibile(
    t.testo
      .replace(/^#{1,6}[ \t]*/, '')
      .replace(/[ \t]*#*[ \t]*$/, '')
      .split('\n')
      .filter((r) => !/^[=-]+\s*$/.test(r))
      .join(' '),
  ).trim();
}

export interface VoceIndice {
  id: Id;
  livello: number;
  testo: string;
  numero: string;
  /** Paragrafi del tronco fino al titolo successivo (di qualunque livello). */
  paragrafi: number;
  /** Ha titoli più piccoli sotto di sé. */
  figli: boolean;
}

/** L'indice: i titoli in ordine, con livello e numero. */
export function indiceCapitoli(corpo: readonly Elemento[]): VoceIndice[] {
  const { titoli } = numeraStruttura(corpo);
  const out: VoceIndice[] = [];
  for (const e of corpo) {
    if (e.tipo === 'titolo') {
      const livello = livelloTitolo(e);
      out.push({ id: e.id, livello, testo: testoTitolo(e), numero: titoli.get(e.id) ?? '', paragrafi: 0, figli: false });
      // Il titolo precedente ha figli se questo è più piccolo.
      for (let k = out.length - 2; k >= 0; k--) {
        if (out[k].livello < livello) {
          out[k].figli = true;
          break;
        }
        if (out[k].livello === livello) break;
      }
    } else if (e.centro && out.length) out[out.length - 1].paragrafi++;
  }
  return out;
}
