// Vista Mappa · misure per ogni livello di zoom (dalla tavola "Mappa svizzera" dei prototipi).
// bw/bh: scheda di un ramo · Tw: colonna del tronco · bm: margine della fascia attorno al tronco
// gl/gr: spazio tra fascia e primo ramo · gb: spazio tra rami · m: margine a sinistra
// gap: spazio tra righe · hh: altezza di un titolo · parole: parole del tronco mostrate.

// Il livello più piccolo (25, la "forma" a barrette) è stato tolto il 18 dicembre: non si capiva.
export type Zoom = 50 | 75 | 100 | 125 | 150;
export const ZOOM: Zoom[] = [50, 75, 100, 125, 150];
/** "Vedi tutto" (⤢, Ctrl+0): il livello più piccolo. */
export const ZOOM_MIN: Zoom = 50;

export interface Geometria {
  bm: number; bw: number; bh: number; Tw: number; gl: number; gr: number; gb: number; m: number;
  gap: number; hh: number; segnoY: number; segnoFs: number; secY: number; bpad: string; tpad: string;
  tfs: number; vuotoH: number; parole: number; hfs: number; raggio: number;
}

export const GEOMETRIA: Record<Zoom, Geometria> = {
  150: { bm: 86, bw: 264, bh: 116, Tw: 528, gl: 112, gr: 112, gb: 28, m: 24, gap: 28, hh: 66, segnoY: 3, segnoFs: 24, secY: 7, bpad: '14px 20px', tpad: '0 10px', tfs: 22, vuotoH: 66, parole: 9999, hfs: 18, raggio: 8 },
  125: { bm: 72, bw: 220, bh: 96, Tw: 440, gl: 96, gr: 96, gb: 24, m: 24, gap: 24, hh: 56, segnoY: 2, segnoFs: 20, secY: 6, bpad: '12px 16px', tpad: '0 8px', tfs: 18, vuotoH: 56, parole: 9999, hfs: 15, raggio: 8 },
  100: { bm: 60, bw: 170, bh: 64, Tw: 320, gl: 84, gr: 84, gb: 18, m: 20, gap: 22, hh: 46, segnoY: 2, segnoFs: 18, secY: 5, bpad: '9px 12px', tpad: '0 8px', tfs: 16, vuotoH: 44, parole: 35, hfs: 13, raggio: 8 },
  75: { bm: 46, bw: 150, bh: 34, Tw: 270, gl: 72, gr: 72, gb: 14, m: 20, gap: 14, hh: 40, segnoY: 1, segnoFs: 16, secY: 3, bpad: '0 11px', tpad: '0 8px', tfs: 14, vuotoH: 32, parole: 14, hfs: 12.5, raggio: 8 },
  50: { bm: 40, bw: 118, bh: 26, Tw: 230, gl: 70, gr: 70, gb: 12, m: 20, gap: 8, hh: 34, segnoY: 4, segnoFs: 15, secY: 7, bpad: '0 9px', tpad: '3px 8px', tfs: 14, vuotoH: 26, parole: 6, hfs: 11.5, raggio: 8 },
};

/** Percentuale mostrata nella barra: il livello più grande (testo intero) è il 100%. */
export const etichettaZoom = (z: Zoom) => Math.round(z * 0.8);

/** Di quanto si sposta la mappa con ◂ ▸: una scheda di ramo. */
export const passoLaterale = (z: Zoom) => GEOMETRIA[z].bw + GEOMETRIA[z].gb;

export function zoomVicino(z: Zoom, verso: 1 | -1): Zoom {
  const i = ZOOM.indexOf(z) + verso;
  return ZOOM[Math.max(0, Math.min(ZOOM.length - 1, i))];
}

export interface StatoMappa {
  zoom: Zoom;
  /** Spostamento laterale in px: positivo = si vedono più rami a sinistra. */
  panX: number;
  attesa: boolean;
  struttura: boolean;
  /** Fin dove si può scorrere di lato (lo calcola la mappa; la barra lo usa per ◂ ▸). */
  limiti?: { min: number; max: number };
}

export const STATO_MAPPA_INIZIALE: StatoMappa = { zoom: 125, panX: 0, attesa: true, struttura: true };
