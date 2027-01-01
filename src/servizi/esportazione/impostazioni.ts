// Servizi · Esportazione — impostazioni e dati del documento
// Le scelte dell'esportazione stanno nel file, nell'intestazione, sotto branch: esportazione
// (così "Esporta di nuovo" rifà lo stesso PDF anche su un altro computer). I dati del
// documento (titolo, autore, data, riassunto, lingua) sono le chiavi che usa anche Pandoc.

import type { Blocco } from '../../nucleo/modello';
import { cambiaIntestazione, leggiIntestazione } from '../../motori/traduttore-md';
import { stileDa } from '../../motori/temi/esportazione';

/** I formati di un documento esportato. */
export type Formato = 'pdf' | 'docx' | 'odt';

export interface Impostazioni {
  formato: Formato;
  stile: string;
  /** Pagina iniziale con titolo, autore, data e riassunto. */
  frontespizio: boolean;
  /** Indice dei capitoli con i numeri di pagina. */
  indice: boolean;
  /** Numeri 1, 1.1, 1.1.1 davanti ai titoli. */
  numeri: boolean;
  /** "Figura 1." davanti alle didascalie delle immagini. */
  figure: boolean;
  /** Quali fonti nella bibliografia. */
  bibliografia: 'citate' | 'tutte' | 'nessuna';
}

/** Le scelte proposte da uno stile (quando lo si sceglie, o se il file non ne ha). */
export function predefinite(stile: string): Impostazioni {
  const s = stileDa(stile);
  return { formato: 'pdf', stile: s.id, ...s.predefinite, figure: true, bibliografia: 'citate' };
}

export const PREDEFINITE: Impostazioni = predefinite('accademico');

export interface DatiDocumento {
  titolo: string;
  sottotitolo: string;
  autore: string;
  data: string;
  riassunto: string;
  lingua: string;
}

const si = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

export function leggiImpostazioni(intestazione: Blocco | null): Impostazioni & { salvate: boolean } {
  const y = leggiIntestazione(intestazione);
  const b = y.branch as Record<string, unknown> | undefined;
  const e = (b && typeof b === 'object' ? b.esportazione : undefined) as Record<string, unknown> | undefined;
  if (!e || typeof e !== 'object') return { ...PREDEFINITE, salvate: false };
  const bib = e.bibliografia;
  // Uno stile che Branch non conosce diventa il primo (Accademico); le scelte mancanti sono
  // quelle proposte dallo stile.
  const base = predefinite(typeof e.stile === 'string' ? e.stile : PREDEFINITE.stile);
  return {
    formato: e.formato === 'docx' || e.formato === 'odt' ? e.formato : 'pdf',
    stile: base.stile,
    frontespizio: si(e.frontespizio, base.frontespizio),
    indice: si(e.indice, base.indice),
    numeri: si(e.numeri, base.numeri),
    figure: si(e.figure, base.figure),
    bibliografia: bib === 'tutte' || bib === 'nessuna' ? bib : 'citate',
    salvate: true,
  };
}

/** L'intestazione con queste impostazioni (le chiavi che Branch non conosce restano). */
export function scriviImpostazioni(intestazione: Blocco | null, imp: Impostazioni): Blocco | null {
  const y = leggiIntestazione(intestazione);
  const b = y.branch as Record<string, unknown> | undefined;
  const prima = (b && typeof b === 'object' && b.esportazione && typeof b.esportazione === 'object' ? b.esportazione : {}) as Record<string, unknown>;
  const valore = { ...prima, formato: imp.formato, stile: imp.stile, frontespizio: imp.frontespizio, indice: imp.indice, numeri: imp.numeri, figure: imp.figure, bibliografia: imp.bibliografia };
  const cambi: { percorso: string[]; valore: unknown }[] = [{ percorso: ['branch', 'esportazione'], valore }];
  if (!b || typeof b !== 'object' || b.formato === undefined) cambi.unshift({ percorso: ['branch', 'formato'], valore: 1 });
  return cambiaIntestazione(intestazione, cambi);
}

function comeTesto(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map(comeTesto).filter(Boolean).join('; ');
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.name === 'string') return o.name;
    if (typeof o.literal === 'string') return o.literal;
    return [o.given, o.family].filter((x) => typeof x === 'string').join(' ');
  }
  return String(v).trim();
}

export function leggiDati(intestazione: Blocco | null): DatiDocumento {
  const y = leggiIntestazione(intestazione);
  return { titolo: comeTesto(y.title), sottotitolo: comeTesto(y.subtitle), autore: comeTesto(y.author), data: comeTesto(y.date), riassunto: comeTesto(y.abstract), lingua: comeTesto(y.lang) };
}

const CHIAVI: Record<keyof DatiDocumento, string> = { titolo: 'title', sottotitolo: 'subtitle', autore: 'author', data: 'date', riassunto: 'abstract', lingua: 'lang' };

/** L'intestazione con un dato cambiato (vuoto = tolto). Più autori: separati da ";". */
export function scriviDato(intestazione: Blocco | null, campo: keyof DatiDocumento, valore: string): Blocco | null {
  const v = valore.trim();
  let scritto: unknown = v;
  if (campo === 'autore' && v.includes(';')) scritto = v.split(';').map((x) => x.trim()).filter(Boolean);
  return cambiaIntestazione(intestazione, [{ percorso: [CHIAVI[campo]], valore: scritto }]);
}
