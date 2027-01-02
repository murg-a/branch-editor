// Vista Cronologia — date e motivi come si leggono nell'elenco.
import type { Motivo, Versione } from '../../servizi/cronologia';

export const ora = (t: number) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

/** "Oggi", "Ieri", "mercoledì 30 dicembre" (con l'anno se sono passati mesi). */
export function giorno(t: number, adesso = Date.now()): string {
  const d = new Date(t);
  const mezzanotte = new Date(adesso).setHours(0, 0, 0, 0);
  const passati = Math.round((mezzanotte - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
  if (passati === 0) return 'Oggi';
  if (passati === 1) return 'Ieri';
  return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', ...(passati < 180 ? {} : { year: 'numeric' }) });
}

export const MOTIVI: Record<Motivo, string> = {
  automatica: 'automatica',
  apertura: 'a inizio lavoro',
  salvata: 'salvata',
  ripristino: 'prima del ripristino',
  nome: '',
};

/** "«Prima stesura»" oppure "di ieri, 18:40". */
export function qualeVersione(v: Versione): string {
  if (v.nome) return `«${v.nome}»`;
  const g = giorno(v.quando);
  return `di ${g === 'Oggi' || g === 'Ieri' ? g.toLowerCase() : g}, ${ora(v.quando)}`;
}
