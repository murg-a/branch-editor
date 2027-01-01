// Servizi · Cronologia — quali versioni tenere
// Tutte quelle dell'ultima settimana; di quelle più vecchie l'ultima di ogni giorno;
// quelle con un nome (★) per sempre.

import type { Versione } from './magazzino';

export const GIORNO = 24 * 60 * 60 * 1000;
export const SETTIMANA = 7 * GIORNO;

/** I codici delle versioni da togliere. */
export function daSfoltire(versioni: readonly Pick<Versione, 'id' | 'quando' | 'nome'>[], adesso: number): string[] {
  const ultimaDelGiorno = new Map<string, { id: string; quando: number }>();
  const vecchie = versioni.filter((v) => !v.nome && v.quando < adesso - SETTIMANA);
  for (const v of vecchie) {
    const g = new Date(v.quando).toDateString();
    const u = ultimaDelGiorno.get(g);
    if (!u || v.quando > u.quando) ultimaDelGiorno.set(g, v);
  }
  return vecchie.filter((v) => ultimaDelGiorno.get(new Date(v.quando).toDateString())!.id !== v.id).map((v) => v.id);
}
