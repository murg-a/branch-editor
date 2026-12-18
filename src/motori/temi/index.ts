// Motori · Temi e caratteri
// I colori dei tre temi, i tre caratteri (EB Garamond, Schibsted Grotesk, Martian Mono) e le
// misure "svizzere" (spazi, raggi, tipi di testo dell'interfaccia). Nessuna logica: solo valori
// e il modo di trasformarli in variabili CSS. Chi disegna (viste e guscio) usa le variabili.

export type NomeTema = 'chiaro' | 'seppia' | 'scuro';

export interface Tema {
  /** Il foglio (e i pannelli). */
  foglio: string;
  /** La scrivania attorno al foglio. */
  scrivania: string;
  inchiostro: string;
  tenue: string;
  filetto: string;
  /** Un solo colore d'accento, con un solo significato: righe con alternative. */
  accento: string;
}

export const TEMI: Record<NomeTema, Tema> = {
  chiaro: { foglio: '#F6F7F8', scrivania: '#E8EAED', inchiostro: '#1B1D20', tenue: '#5C616A', filetto: '#D5D8DD', accento: '#B3332B' },
  seppia: { foglio: '#EEE2C6', scrivania: '#E2D3B0', inchiostro: '#2A2317', tenue: '#5F5139', filetto: '#CDB98E', accento: '#2E5A3C' },
  scuro: { foglio: '#1E1F21', scrivania: '#151617', inchiostro: '#E3E1DA', tenue: '#9A968D', filetto: '#34363A', accento: '#CDB25A' },
};

export const NOMI_TEMI: Record<NomeTema, string> = { chiaro: 'Chiaro', seppia: 'Seppia', scuro: 'Scuro' };

export const CARATTERI = {
  serif: "'EB Garamond', 'Garamond', serif",
  sans: "'Schibsted Grotesk', system-ui, sans-serif",
  mono: "'Martian Mono', ui-monospace, monospace",
} as const;

/** Spazi (multipli di 4/8) e raggi: 0 per ciò che è ancorato, 4 controlli, 8 ciò che galleggia. */
export const SPAZI = [4, 8, 12, 16, 24, 32, 48, 64] as const;
export const RAGGI = { ancorato: 0, controllo: 4, galleggiante: 8 } as const;

/** Larghezza fissa del foglio; la colonna di testo cambia solo i margini laterali. */
export const LARGHEZZA_FOGLIO = 780;

export type Faccia = 'serif' | 'sans';
export type Interlinea = 'compatta' | 'normale' | 'ampia';
export type Colonna = 'stretta' | 'media' | 'larga';

export const INTERLINEA: Record<Interlinea, { riga: number; paragrafo: number }> = {
  compatta: { riga: 1.4, paragrafo: 0.55 },
  normale: { riga: 1.55, paragrafo: 0.7 },
  ampia: { riga: 1.75, paragrafo: 0.9 },
};

export const COLONNA: Record<Colonna, number> = { stretta: 500, media: 580, larga: 620 };

export const DIMENSIONE_MIN = 10;
export const DIMENSIONE_MAX = 20;

/**
 * Dimensione del testo in px a partire dai punti scelti. EB Garamond ha l'occhio piccolo: si
 * disegna più grande (×1,1); il sans un po' più piccolo (×0,9), così cambiando carattere il
 * testo resta della stessa misura a vista.
 */
export function pxTesto(pt: number, faccia: Faccia): number {
  return Math.round(((pt * 4) / 3) * FATTORE_FACCIA[faccia] * 10) / 10;
}
const FATTORE_FACCIA: Record<Faccia, number> = { serif: 1.1, sans: 0.9 };

/**
 * Interlinea e spazio tra paragrafi come multipli della dimensione disegnata. La distanza tra le
 * righe è quella del serif (com'era); il sans, disegnato più piccolo, ha un multiplo più grande:
 * così le righe restano alla stessa distanza e il testo non si stringe cambiando faccia.
 */
export function righeTesto(a: Pick<Aspetto, 'interlinea' | 'faccia'>): { riga: number; paragrafo: number } {
  const il = INTERLINEA[a.interlinea];
  const f = FATTORE_FACCIA[a.faccia] / FATTORE_FACCIA.serif;
  return { riga: Math.round((il.riga / f) * 1000) / 1000, paragrafo: Math.round((il.paragrafo / f) * 1000) / 1000 };
}

export interface Aspetto {
  tema: NomeTema;
  faccia: Faccia;
  pt: number;
  interlinea: Interlinea;
  colonna: Colonna;
  foglio: boolean;
  /** Zoom del foglio in Testo, in percento: ingrandisce insieme foglio e testo. */
  zoom: number;
}

export const ZOOM_FOGLIO_MIN = 80;
export const ZOOM_FOGLIO_MAX = 150;

export const ASPETTO_PREDEFINITO: Aspetto = { tema: 'chiaro', faccia: 'serif', pt: 12, interlinea: 'normale', colonna: 'media', foglio: true, zoom: 100 };

/** Tutte le variabili CSS che servono a disegnare con un certo aspetto. */
export function variabiliCSS(a: Aspetto): Record<string, string> {
  const t = TEMI[a.tema];
  const il = righeTesto(a);
  const z = a.zoom / 100;
  return {
    '--foglio': t.foglio,
    '--scrivania': a.foglio ? t.scrivania : t.foglio,
    '--bordo-foglio': a.foglio ? t.filetto : 'transparent',
    '--inchiostro': t.inchiostro,
    '--tenue': t.tenue,
    '--filetto': t.filetto,
    '--accento': t.accento,
    '--carattere-corpo': a.faccia === 'serif' ? CARATTERI.serif : CARATTERI.sans,
    '--carattere-ui': CARATTERI.sans,
    '--carattere-mono': CARATTERI.mono,
    '--testo': Math.round(pxTesto(a.pt, a.faccia) * z * 10) / 10 + 'px',
    '--interlinea': String(il.riga),
    '--spazio-paragrafo': il.paragrafo + 'em',
    // Il monospazio (tabelle, codice) ha la stessa misura con serif e con sans.
    '--mono-em': Math.round((0.72 * FATTORE_FACCIA.serif) / FATTORE_FACCIA[a.faccia] * 1000) / 1000 + 'em',
    '--larghezza-foglio': Math.round(LARGHEZZA_FOGLIO * z) + 'px',
    '--margine-foglio': Math.round(((LARGHEZZA_FOGLIO - COLONNA[a.colonna]) / 2) * z) + 'px',
    '--schema-colori': a.tema === 'scuro' ? 'dark' : 'light',
  };
}
