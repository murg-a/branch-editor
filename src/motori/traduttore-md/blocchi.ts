// Motori · Traduttore .md — segni dei blocchi
// Elenchi, citazioni e titoli in markdown hanno segni all'inizio delle righe ("- ", "1. ", "> ", "# ").
// Qui si riconoscono i blocchi "semplici" (che la vista Testo mostra come nel risultato finale,
// senza segni) e si rimettono i segni quando il testo cambia. Un blocco non semplice (elenchi
// annidati, righe che continuano senza segno, citazioni dentro citazioni) resta com'è scritto.

export type Forma =
  | { tipo: 'elenco'; numerato: false; segno: string; intro?: boolean }
  | { tipo: 'elenco'; numerato: true; inizio: number; delim: '.' | ')'; intro?: boolean }
  | { tipo: 'citazione' }
  | { tipo: 'codice'; recinto: string; lingua: string };

export interface Blocco {
  forma: Forma;
  /** Una voce per riga, senza segni. */
  voci: string[];
}

const PUNTO = /^([-*+]) (.*)$/;
const NUMERO = /^(\d{1,9})([.)]) (.*)$/;
const CITA = /^>(?: (.*))?$/;

/** Riconosce un elenco o una citazione semplice; null se il blocco va lasciato com'è. */
export function leggiBlocco(testo: string): Blocco | null {
  const righe = testo.split('\n');
  if (!righe.length) return null;
  // Codice tra due recinti ``` (o ~~~): si mostra solo quello che c'è dentro.
  const r = righe[0].match(/^(`{3,}|~{3,})([^`]*)$/);
  if (r) {
    if (righe.length < 2 || righe[righe.length - 1] !== r[1]) return null;
    return { forma: { tipo: 'codice', recinto: r[1], lingua: r[2] }, voci: righe.slice(1, -1) };
  }
  let m = righe[0].match(PUNTO);
  if (m) {
    const segno = m[1];
    const voci: string[] = [];
    for (const r of righe) {
      const x = r.match(PUNTO);
      if (!x || x[1] !== segno || /^\s/.test(x[2])) return null;
      voci.push(x[2]);
    }
    return { forma: { tipo: 'elenco', numerato: false, segno }, voci };
  }
  m = righe[0].match(NUMERO);
  if (m) {
    const inizio = Number(m[1]);
    const delim = m[2] as '.' | ')';
    const voci: string[] = [];
    for (let k = 0; k < righe.length; k++) {
      const x = righe[k].match(NUMERO);
      if (!x || x[2] !== delim || Number(x[1]) !== inizio + k || /^\s/.test(x[3])) return null;
      voci.push(x[3]);
    }
    return { forma: { tipo: 'elenco', numerato: true, inizio, delim }, voci };
  }
  if (righe[0].startsWith('>')) {
    const voci: string[] = [];
    for (const r of righe) {
      const x = r.match(CITA);
      if (!x || (x[1] ?? '').startsWith('>')) return null;
      voci.push(x[1] ?? '');
    }
    return { forma: { tipo: 'citazione' }, voci };
  }
  // Una frase introduttiva seguita da un elenco: un paragrafo solo; la frase è la prima "voce".
  if (righe.length >= 2 && !/^(#|>|`{3}|~{3}|\s)/.test(righe[0]) && righe[0].trim() !== '') {
    const resto = leggiBlocco(righe.slice(1).join('\n'));
    if (resto && resto.forma.tipo === 'elenco' && !resto.forma.intro) return { forma: { ...resto.forma, intro: true }, voci: [righe[0], ...resto.voci] };
  }
  return null;
}

/** Rimette i segni alle voci. */
export function scriviBlocco(forma: Forma, voci: string[]): string {
  if (forma.tipo === 'codice') return `${forma.recinto}${forma.lingua}\n${voci.join('\n')}\n${forma.recinto}`;
  if (forma.tipo === 'elenco' && forma.intro) return [voci[0], ...(voci.length > 1 ? [scriviBlocco({ ...forma, intro: false }, voci.slice(1))] : [])].join('\n');
  if (forma.tipo === 'citazione') return voci.map((v) => (v ? '> ' + v : '>')).join('\n');
  if (!forma.numerato) return voci.map((v) => forma.segno + ' ' + v).join('\n');
  return voci.map((v, k) => `${forma.inizio + k}${forma.delim} ${v}`).join('\n');
}

/** Il testo di un blocco senza segni, una voce per riga (per cambiare tipo). */
export function senzaSegni(testo: string): string[] {
  const t = testo.match(/^#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/);
  if (t && !testo.includes('\n')) return [t[1]];
  const b = leggiBlocco(testo);
  if (b) return b.voci;
  return testo.split('\n').map((r) => r.replace(/^\s{0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+/, '').replace(/^\s{0,3}>[ \t]?/, ''));
}

export type Destinazione = 'testo' | 'elenco' | 'elenco-numerato' | 'citazione' | 'codice' | 1 | 2 | 3;

/** Il testo di un blocco trasformato in un altro tipo. */
export function convertiBlocco(testo: string, verso: Destinazione): string {
  const voci = senzaSegni(testo);
  switch (verso) {
    case 'testo':
      return voci.join('\n');
    case 'elenco':
      return scriviBlocco({ tipo: 'elenco', numerato: false, segno: '-' }, voci);
    case 'elenco-numerato':
      return scriviBlocco({ tipo: 'elenco', numerato: true, inizio: 1, delim: '.' }, voci);
    case 'citazione':
      return scriviBlocco({ tipo: 'citazione' }, voci);
    case 'codice':
      return scriviBlocco({ tipo: 'codice', recinto: '```', lingua: '' }, voci);
    default:
      return '#'.repeat(verso) + ' ' + voci.join(' ').replace(/\s+/g, ' ').trim();
  }
}
