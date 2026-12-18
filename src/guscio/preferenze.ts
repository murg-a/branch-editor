// Guscio · preferenze dell'interfaccia (aspetto, conteggio mostrato).
// Non fanno parte del documento: restano in questo browser.

import { ASPETTO_PREDEFINITO, DIMENSIONE_MAX, DIMENSIONE_MIN, TEMI, ZOOM_FOGLIO_MAX, ZOOM_FOGLIO_MIN, type Aspetto } from '../motori/temi';

export type TipoConteggio = 'parole' | 'caratteri' | 'caratteriSenzaSpazi';

export interface Preferenze {
  aspetto: Aspetto;
  conteggio: TipoConteggio;
  /** Salvataggio automatico sul file (quando il browser permette di scrivere sul file). */
  autosalva: boolean;
  /** Vista Struttura nel Testo (§ nella barra) e, dentro, il monospazio. */
  struttura: boolean;
  mono: boolean;
}

const CHIAVE = 'branch.preferenze.1';

export function leggiPreferenze(): Preferenze {
  const base: Preferenze = { aspetto: ASPETTO_PREDEFINITO, conteggio: 'parole', autosalva: true, struttura: false, mono: false };
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE) ?? 'null');
    if (!p) return base;
    const a = { ...ASPETTO_PREDEFINITO, ...p.aspetto };
    if (!(a.tema in TEMI)) a.tema = ASPETTO_PREDEFINITO.tema;
    a.zoom = Math.min(ZOOM_FOGLIO_MAX, Math.max(ZOOM_FOGLIO_MIN, Math.round((Number(a.zoom) || 100) / 10) * 10));
    a.pt = Math.min(DIMENSIONE_MAX, Math.max(DIMENSIONE_MIN, Number(a.pt) || ASPETTO_PREDEFINITO.pt));
    return { aspetto: a, conteggio: ['parole', 'caratteri', 'caratteriSenzaSpazi'].includes(p.conteggio) ? p.conteggio : 'parole', autosalva: p.autosalva !== false, struttura: p.struttura === true, mono: p.mono === true };
  } catch {
    return base;
  }
}

export function salvaPreferenze(p: Preferenze) {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(p));
  } catch {
    // Spazio del browser non disponibile: le preferenze valgono solo per questa sessione.
  }
}
