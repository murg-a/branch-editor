// Motori · Temi — gli stili di esportazione per Word e ODT
// Gli stessi quattro stili del PDF (temi/esportazione.ts), ma come stili con nome: chi apre il
// file in Word o LibreOffice cambia «Titolo 1» o «Corpo del testo» una volta e cambia ovunque.
// Qui ci sono solo misure; come si scrivono lo sanno servizi/esportazione/word.ts e odt.ts.
//
// Misure verticali e corpi in punti, orizzontali in millimetri, prese dal CSS così come sono: fra
// due paragrafi Word usa il più grande dei due spazi (sotto il primo, sopra il secondo), come il
// CSS, e nell'ODT lo si chiede nelle impostazioni del file.

import { ROSSO, type IdStile } from './esportazione';

export type Famiglia = 'EB Garamond' | 'Schibsted Grotesk' | 'Martian Mono';

/** Altezza naturale della riga rispetto al corpo (dai file dei caratteri). */
export const ALTEZZA: Record<Famiglia, number> = { 'EB Garamond': 1.305, 'Schibsted Grotesk': 1.234, 'Martian Mono': 1.2 };

export interface Filetto {
  pt: number;
  colore: string;
  /** Spazio fra il filetto e il testo, in punti. */
  spazio: number;
}

export interface StileParagrafo {
  famiglia?: Famiglia;
  corpo?: number;
  /** In punti come nel CSS; nel file diventa una proporzione, così cambiando il corpo segue. */
  interlinea?: number;
  grassetto?: boolean;
  corsivo?: boolean;
  colore?: string;
  /** In parti del corpo (-.022 = lettere più strette). */
  spaziatura?: number;
  prima?: number;
  dopo?: number;
  sinistra?: number;
  destra?: number;
  /** Rientro della prima riga rispetto al resto; negativo = sporgente. */
  primaRiga?: number;
  allinea?: 'left' | 'right' | 'center' | 'both';
  /** Non si stacca dal paragrafo che segue. */
  conSeguente?: boolean;
  /** Niente spazio fra paragrafi con lo stesso stile. */
  compatto?: boolean;
  nuovaPagina?: boolean;
  sopra?: Filetto;
  accanto?: Filetto;
  tabulazioni?: { mm: number; tipo: 'left' | 'right' | 'center'; puntini?: boolean }[];
}

/** Gli stili con nome che ogni documento esportato contiene. */
export type NomeStile =
  | 'testo' | 'corpo' | 'corpoRientro' | 'inizioCapitolo'
  | 'titolo1' | 'titolo2' | 'titolo3' | 'sottotitoloCapitolo' | 'titoloFinale' | 'titoloApertura'
  | 'titolo' | 'sottotitolo' | 'autore' | 'data' | 'riassunto'
  | 'indice1' | 'indice2'
  | 'citazione' | 'puntato' | 'numerato' | 'continua' | 'codice' | 'stacco'
  | 'figura' | 'didascalia' | 'cella' | 'cellaTestata' | 'cellaNumero'
  | 'bibliografia' | 'nota' | 'testatina' | 'piede';

export interface StileDocumento {
  pagina: { larghezza: number; altezza: number; alto: number; destra: number; basso: number; sinistra: number };
  /** Distanza dal bordo del foglio. */
  testatina: number;
  piede: number;
  /** Cosa c'è in testa e in fondo alle pagine. */
  bordi: 'numeroAlCentro' | 'titoloSopraNumeroADestra' | 'titoloENumeroSotto';
  /** Le righe si dividono in sillabe (testo giustificato). */
  sillabazione: boolean;
  /** Il primo paragrafo di una serie non rientra, i seguenti sì. */
  rientri: boolean;
  /** Lo spazio dopo un elenco (se le voci hanno il loro). */
  dopoElenco: number | null;
  elenco: { rientro: number; passo: number; segno: '–' | '•' | '▪'; colore?: string };
  /** Il posto dei numeri dei titoli: millimetri prima del testo, o uno spazio. */
  numeri: { primo: number | 'spazio'; secondo: number | 'spazio'; fuori: boolean; colore?: string };
  /** La citazione della fonte va a capo, sotto il testo citato. */
  fonteSotto: { famiglia: Famiglia; corpo: number; colore: string } | null;
  tabella: { sinistra: number; prima: number; dopo: number; sopra?: Filetto; sotto?: Filetto; testata: Filetto; righe?: Filetto; cella: { verticale: number; sinistra: number; destra: number } };
  copertina: { altezza: number; margine: number; colore: string } | null;
  /** «Bibliografia» e «Note» cominciano su una pagina nuova (la prima delle due). */
  finaleSuPaginaNuova: boolean;
  stili: Record<NomeStile, StileParagrafo>;
}

const G: Famiglia = 'EB Garamond';
const S: Famiglia = 'Schibsted Grotesk';
const M: Famiglia = 'Martian Mono';
const GRIGIO = '#5c616a';
const mm = (x: number) => Math.round(x * 28.3465) / 10;
const filetto = (pt: number, colore = '#1b1d20', spazio = 0): Filetto => ({ pt, colore, spazio });

const CODICE: StileParagrafo = { famiglia: M, corpo: 8, interlinea: 12, sinistra: 4, primaRiga: 0, allinea: 'left', accanto: filetto(0.6, '#b9bcc2', 8) };

const ACCADEMICO: StileDocumento = {
  pagina: { larghezza: 210, altezza: 297, alto: 28, destra: 30, basso: 30, sinistra: 30 },
  testatina: 12.5,
  piede: 12.6,
  bordi: 'numeroAlCentro',
  sillabazione: true,
  rientri: true,
  dopoElenco: null,
  elenco: { rientro: 6, passo: 5, segno: '–' },
  numeri: { primo: 9, secondo: 11, fuori: false },
  fonteSotto: null,
  tabella: { sinistra: 0, prima: 20, dopo: 20, sopra: filetto(0.9), sotto: filetto(0.9), testata: filetto(0.45), cella: { verticale: 3, sinistra: 2, destra: 2 } },
  copertina: null,
  finaleSuPaginaNuova: false,
  stili: {
    testo: { famiglia: G, corpo: 12, interlinea: 18 },
    corpo: { allinea: 'both' },
    corpoRientro: { primaRiga: 6 },
    inizioCapitolo: {},
    titolo1: { corpo: 17, interlinea: 22, prima: 30, dopo: 10, allinea: 'left', conSeguente: true },
    titolo2: { corpo: 13.5, interlinea: 18, corsivo: true, prima: 20, dopo: 6, allinea: 'left', conSeguente: true },
    titolo3: { corpo: 12, interlinea: 18, corsivo: true, prima: 14, dopo: 2, allinea: 'left', conSeguente: true },
    sottotitoloCapitolo: {},
    titoloFinale: { corpo: 15, interlinea: 20, prima: 32, dopo: 9, allinea: 'left', conSeguente: true },
    titoloApertura: { corpo: 15, interlinea: 20, prima: 36, dopo: 9, allinea: 'left', conSeguente: true },
    titolo: { corpo: 28, interlinea: 34, prima: mm(62), allinea: 'center' },
    sottotitolo: { corpo: 16, interlinea: 22, corsivo: true, prima: mm(4), allinea: 'center' },
    autore: { corpo: 14, interlinea: 18, prima: mm(8), allinea: 'center' },
    data: { allinea: 'center' },
    riassunto: { corpo: 11, interlinea: 16, allinea: 'both' },
    indice1: { interlinea: 20, tabulazioni: [{ mm: 9, tipo: 'left' }, { mm: 150, tipo: 'right', puntini: true }] },
    indice2: { interlinea: 20, sinistra: 9, tabulazioni: [{ mm: 20, tipo: 'left' }, { mm: 150, tipo: 'right', puntini: true }] },
    citazione: { corpo: 11, interlinea: 16, prima: 12, dopo: 12, sinistra: 9, destra: 9, allinea: 'both', compatto: true },
    puntato: { prima: 9, dopo: 9, allinea: 'both', compatto: true },
    numerato: { prima: 9, dopo: 9, allinea: 'both', compatto: true },
    continua: { allinea: 'both' },
    codice: { ...CODICE, prima: 9, dopo: 9 },
    stacco: { prima: 12, dopo: 12, allinea: 'center' },
    figura: { prima: 20, allinea: 'center', conSeguente: true },
    didascalia: { corpo: 10.5, interlinea: 14, prima: 8, dopo: 20, allinea: 'center' },
    cella: { corpo: 10.5, interlinea: 14, allinea: 'left' },
    cellaTestata: { corsivo: true, conSeguente: true },
    cellaNumero: { allinea: 'right', destra: 5 },
    bibliografia: { corpo: 10.5, interlinea: 14.5, dopo: 5, sinistra: 8, primaRiga: -8, allinea: 'left' },
    nota: { corpo: 10.5, interlinea: 14.5, dopo: 5, sinistra: 8, primaRiga: -8, allinea: 'left', tabulazioni: [{ mm: 8, tipo: 'left' }] },
    testatina: {},
    piede: { corpo: 10.5, interlinea: 13.7, allinea: 'center' },
  },
};

const RAPPORTO: StileDocumento = {
  pagina: { larghezza: 210, altezza: 297, alto: 28, destra: 25, basso: 26, sinistra: 62 },
  testatina: 13,
  piede: 11,
  bordi: 'titoloSopraNumeroADestra',
  sillabazione: false,
  rientri: false,
  dopoElenco: 9,
  elenco: { rientro: 0, passo: 5, segno: '▪', colore: ROSSO },
  numeri: { primo: 37, secondo: 37, fuori: true, colore: ROSSO },
  fonteSotto: { famiglia: S, corpo: 8.8, colore: GRIGIO },
  tabella: { sinistra: -37, prima: 18, dopo: 18, testata: filetto(1.2), righe: filetto(0.4, '#c9ccd1'), cella: { verticale: 4.5, sinistra: 0, destra: 3 } },
  copertina: { altezza: 132, margine: 25, colore: ROSSO },
  finaleSuPaginaNuova: false,
  stili: {
    testo: { famiglia: S, corpo: 9.8, interlinea: 15 },
    corpo: { dopo: 8, allinea: 'left' },
    corpoRientro: {},
    inizioCapitolo: {},
    titolo1: { corpo: 20, interlinea: 24, grassetto: true, spaziatura: -0.012, prima: 34, dopo: 10, allinea: 'left', conSeguente: true, sopra: filetto(1.2, '#1b1d20', 7) },
    titolo2: { corpo: 12, interlinea: 16, grassetto: true, prima: 18, dopo: 5, allinea: 'left', conSeguente: true },
    titolo3: { corpo: 9.8, interlinea: 15, grassetto: true, prima: 12, dopo: 2, allinea: 'left', conSeguente: true },
    sottotitoloCapitolo: {},
    titoloFinale: { corpo: 14, interlinea: 22, grassetto: true, spaziatura: -0.01, prima: 30, dopo: 8, allinea: 'left', conSeguente: true },
    titoloApertura: { corpo: 18, interlinea: 22, grassetto: true, spaziatura: -0.01, prima: mm(16), dopo: 10, allinea: 'left', conSeguente: true },
    titolo: { corpo: 46, interlinea: 47, grassetto: true, spaziatura: -0.022, colore: '#ffffff', destra: 10, allinea: 'left' },
    sottotitolo: { corpo: 18, interlinea: 24, colore: '#ffffff', prima: mm(8), allinea: 'left' },
    autore: { corpo: 11, interlinea: 16, allinea: 'left' },
    data: { corpo: 11, interlinea: 16, allinea: 'left' },
    riassunto: { corpo: 13, interlinea: 20, allinea: 'left' },
    indice1: { interlinea: 17.6, grassetto: true, sopra: filetto(0.4, '#c9ccd1', 4), tabulazioni: [{ mm: 12, tipo: 'left' }, { mm: 123, tipo: 'right' }] },
    indice2: { interlinea: 17.6, sopra: filetto(0.4, '#c9ccd1', 4), tabulazioni: [{ mm: 12, tipo: 'left' }, { mm: 123, tipo: 'right' }] },
    citazione: { corpo: 13, interlinea: 19.5, prima: 16, dopo: 16, allinea: 'left', compatto: true },
    puntato: { dopo: 4, allinea: 'left' },
    numerato: { dopo: 4, allinea: 'left' },
    continua: { dopo: 4, allinea: 'left' },
    codice: { ...CODICE, prima: 9, dopo: 9 },
    stacco: { prima: 12, dopo: 12, allinea: 'center' },
    figura: { prima: 18, allinea: 'center', conSeguente: true },
    didascalia: { corpo: 8.5, interlinea: 12, colore: '#41454c', prima: 7, dopo: 18, allinea: 'left' },
    cella: { corpo: 9, interlinea: 13, allinea: 'left' },
    cellaTestata: { grassetto: true, conSeguente: true },
    cellaNumero: { allinea: 'right', destra: 9 },
    bibliografia: { corpo: 8.6, interlinea: 12.5, dopo: 5, allinea: 'left' },
    nota: { corpo: 8.6, interlinea: 12.5, dopo: 5, primaRiga: -9, allinea: 'left', tabulazioni: [{ mm: 0, tipo: 'left' }] },
    testatina: { corpo: 8, interlinea: 9.9, colore: GRIGIO, sinistra: -37, allinea: 'left' },
    piede: { corpo: 8.5, interlinea: 10.5, grassetto: true, allinea: 'right' },
  },
};

const ARTICOLO: StileDocumento = {
  pagina: { larghezza: 210, altezza: 297, alto: 26, destra: 46, basso: 28, sinistra: 46 },
  testatina: 12.5,
  piede: 11.7,
  bordi: 'titoloENumeroSotto',
  sillabazione: false,
  rientri: false,
  dopoElenco: 10,
  elenco: { rientro: 0, passo: 5, segno: '•' },
  numeri: { primo: 7, secondo: 9, fuori: false },
  fonteSotto: { famiglia: S, corpo: 8.8, colore: GRIGIO },
  tabella: { sinistra: 0, prima: 20, dopo: 20, testata: filetto(0.4, '#b9bcc2'), righe: filetto(0.4, '#b9bcc2'), cella: { verticale: 4, sinistra: 0, destra: 2 } },
  copertina: null,
  finaleSuPaginaNuova: false,
  stili: {
    testo: { famiglia: G, corpo: 11.5, interlinea: 16 },
    corpo: { dopo: 9, allinea: 'left' },
    corpoRientro: {},
    inizioCapitolo: {},
    titolo1: { famiglia: S, corpo: 14, interlinea: 18, grassetto: true, spaziatura: -0.005, prima: 24, dopo: 6, allinea: 'left', conSeguente: true },
    titolo2: { famiglia: S, corpo: 10.5, interlinea: 15, grassetto: true, prima: 16, dopo: 3, allinea: 'left', conSeguente: true },
    titolo3: { famiglia: S, corpo: 9.5, interlinea: 14, grassetto: true, prima: 12, dopo: 2, allinea: 'left', conSeguente: true },
    sottotitoloCapitolo: {},
    titoloFinale: { famiglia: S, corpo: 10.5, interlinea: 18, grassetto: true, prima: 26, dopo: 8, allinea: 'left', conSeguente: true },
    titoloApertura: { famiglia: S, corpo: 14, interlinea: 18, grassetto: true, prima: 0, dopo: 8, allinea: 'left', conSeguente: true },
    titolo: { corpo: 40, interlinea: 42, spaziatura: -0.015, prima: mm(8), destra: -10, allinea: 'left' },
    sottotitolo: { corpo: 15, interlinea: 21, colore: '#41454c', prima: 14, allinea: 'left' },
    autore: { famiglia: S, corpo: 9.5, interlinea: 14, grassetto: true, prima: 16, dopo: 26, allinea: 'left', sopra: filetto(0.6, '#1b1d20', 8) },
    data: {},
    riassunto: { corpo: 15, interlinea: 21, colore: '#41454c', prima: 14, allinea: 'left', compatto: true },
    indice1: { corpo: 10, interlinea: 18, tabulazioni: [{ mm: 9, tipo: 'left' }, { mm: 118, tipo: 'right', puntini: true }] },
    indice2: { corpo: 10, interlinea: 18, sinistra: 9, tabulazioni: [{ mm: 18, tipo: 'left' }, { mm: 118, tipo: 'right', puntini: true }] },
    citazione: { corpo: 19, interlinea: 25, corsivo: true, prima: 18, dopo: 18, sinistra: -12, destra: -12, allinea: 'left', compatto: true },
    puntato: { dopo: 3, allinea: 'left' },
    numerato: { dopo: 3, allinea: 'left' },
    continua: { dopo: 3, allinea: 'left' },
    codice: { ...CODICE, prima: 9, dopo: 9 },
    stacco: { prima: 12, dopo: 12, allinea: 'center' },
    figura: { prima: 20, allinea: 'center', conSeguente: true },
    didascalia: { famiglia: S, corpo: 8.5, interlinea: 12, colore: '#41454c', prima: 8, dopo: 20, allinea: 'left' },
    cella: { famiglia: S, corpo: 8.8, interlinea: 13, allinea: 'left' },
    cellaTestata: { grassetto: true, conSeguente: true },
    cellaNumero: { allinea: 'right', destra: 5 },
    bibliografia: { corpo: 10.5, interlinea: 14.5, dopo: 4, sinistra: 5, primaRiga: -5, allinea: 'left' },
    nota: { corpo: 10.5, interlinea: 14.5, dopo: 4, sinistra: 5, primaRiga: -5, allinea: 'left', tabulazioni: [{ mm: 5, tipo: 'left' }] },
    testatina: {},
    piede: { corpo: 10, interlinea: 13, allinea: 'left', tabulazioni: [{ mm: 118, tipo: 'right' }] },
  },
};

const NARRATIVA: StileDocumento = {
  pagina: { larghezza: 148, altezza: 210, alto: 18, destra: 17, basso: 22, sinistra: 19 },
  testatina: 9,
  piede: 10.7,
  bordi: 'numeroAlCentro',
  sillabazione: true,
  rientri: true,
  dopoElenco: null,
  elenco: { rientro: 5, passo: 5, segno: '–' },
  numeri: { primo: 'spazio', secondo: 'spazio', fuori: false },
  fonteSotto: null,
  tabella: { sinistra: 0, prima: 14, dopo: 14, sopra: filetto(0.9), sotto: filetto(0.9), testata: filetto(0.45), cella: { verticale: 3, sinistra: 2, destra: 2 } },
  copertina: null,
  finaleSuPaginaNuova: true,
  stili: {
    testo: { famiglia: G, corpo: 11, interlinea: 14.5 },
    corpo: { allinea: 'both' },
    corpoRientro: { primaRiga: 5 },
    inizioCapitolo: { prima: mm(14) },
    titolo1: { corpo: 20, interlinea: 24, prima: mm(25), dopo: mm(4), allinea: 'center', conSeguente: true, nuovaPagina: true },
    titolo2: { corpo: 12, interlinea: 16, corsivo: true, prima: mm(9), dopo: mm(4), sinistra: 8, destra: 8, allinea: 'center', conSeguente: true },
    titolo3: { corpo: 11, interlinea: 14.5, corsivo: true, prima: mm(6), dopo: mm(2), allinea: 'left', conSeguente: true },
    sottotitoloCapitolo: { prima: 0, dopo: mm(13) },
    titoloFinale: { corpo: 14, interlinea: 18, prima: 24, dopo: 12, allinea: 'center', conSeguente: true },
    titoloApertura: { corpo: 14, interlinea: 18, dopo: 9, allinea: 'center', conSeguente: true, nuovaPagina: true },
    titolo: { corpo: 27, interlinea: 31, prima: mm(38), allinea: 'center' },
    sottotitolo: { corpo: 14, interlinea: 17, corsivo: true, prima: mm(5), allinea: 'center' },
    autore: { corpo: 13, interlinea: 17, allinea: 'center' },
    data: { corpo: 10, allinea: 'center' },
    riassunto: { corsivo: true, allinea: 'both' },
    indice1: { interlinea: 18, tabulazioni: [{ mm: 8, tipo: 'left' }, { mm: 112, tipo: 'right', puntini: true }] },
    indice2: { interlinea: 18, sinistra: 8, tabulazioni: [{ mm: 17, tipo: 'left' }, { mm: 112, tipo: 'right', puntini: true }] },
    citazione: { corpo: 10.5, interlinea: 14, prima: 9, dopo: 9, sinistra: 5, destra: 5, allinea: 'both', compatto: true },
    puntato: { prima: 6, dopo: 6, allinea: 'both', compatto: true },
    numerato: { prima: 6, dopo: 6, allinea: 'both', compatto: true },
    continua: { allinea: 'both' },
    codice: { ...CODICE, corpo: 7.5, interlinea: 11, prima: 9, dopo: 9 },
    stacco: { prima: 12, dopo: 12, allinea: 'center' },
    figura: { prima: 14, allinea: 'center', conSeguente: true },
    didascalia: { corpo: 9.5, interlinea: 13, prima: 6, dopo: 14, allinea: 'center' },
    cella: { corpo: 9.5, interlinea: 13, allinea: 'left' },
    cellaTestata: { corsivo: true, conSeguente: true },
    cellaNumero: { allinea: 'right', destra: 3 },
    bibliografia: { corpo: 10.5, interlinea: 14.5, dopo: 5, sinistra: 8, primaRiga: -8, allinea: 'left' },
    nota: { corpo: 10.5, interlinea: 14.5, dopo: 5, sinistra: 8, primaRiga: -8, allinea: 'left', tabulazioni: [{ mm: 8, tipo: 'left' }] },
    testatina: {},
    piede: { corpo: 10, interlinea: 13, allinea: 'center' },
  },
};

const PER_STILE: Record<IdStile, StileDocumento> = { accademico: ACCADEMICO, rapporto: RAPPORTO, articolo: ARTICOLO, narrativa: NARRATIVA };

export function stileDocumento(id: IdStile): StileDocumento {
  return PER_STILE[id];
}

/** Da quale stile parte ciascuno: cambiare quello cambia anche questi. */
export const BASE_DI: Record<NomeStile, NomeStile | null> = {
  testo: null,
  corpo: 'testo',
  corpoRientro: 'corpo',
  inizioCapitolo: 'corpo',
  titolo1: 'testo',
  titolo2: 'testo',
  titolo3: 'testo',
  sottotitoloCapitolo: 'titolo2',
  titoloFinale: 'testo',
  titoloApertura: 'testo',
  titolo: 'testo',
  sottotitolo: 'testo',
  autore: 'testo',
  data: 'testo',
  riassunto: 'testo',
  indice1: 'testo',
  indice2: 'testo',
  citazione: 'testo',
  puntato: 'testo',
  numerato: 'testo',
  continua: 'testo',
  codice: 'testo',
  stacco: 'testo',
  figura: 'testo',
  didascalia: 'testo',
  cella: 'testo',
  cellaTestata: 'cella',
  cellaNumero: 'cella',
  bibliografia: 'testo',
  nota: 'testo',
  testatina: 'testo',
  piede: 'testo',
};

/** Il valore di uno stile, cercato anche negli stili da cui parte. */
export function valore<K extends keyof StileParagrafo>(d: StileDocumento, nome: NomeStile, k: K): StileParagrafo[K] {
  for (let n: NomeStile | null = nome; n; n = BASE_DI[n]) if (d.stili[n][k] !== undefined) return d.stili[n][k];
  return undefined;
}

/** L'interlinea come proporzione dell'altezza naturale del carattere (1 = singola). */
export function proporzione(d: StileDocumento, nome: NomeStile): number {
  const corpo = valore(d, nome, 'corpo') ?? 12;
  const riga = valore(d, nome, 'interlinea') ?? corpo * 1.3;
  return riga / (corpo * ALTEZZA[valore(d, nome, 'famiglia') ?? G]);
}
