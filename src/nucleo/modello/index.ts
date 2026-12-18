// Nucleo · Modello
// Descrive com'è fatto un documento di Branch. Non sa nulla di schermo, file o markdown:
// il testo di un paragrafo è tenuto così com'è (markdown grezzo) e nessuno qui lo interpreta.
// Tutti gli oggetti sono immutabili: una modifica crea oggetti nuovi e riusa quelli invariati.

export type Id = string;

export type TipoBlocco =
  | 'testo'
  | 'elenco'
  | 'citazione'
  | 'tabella'
  | 'codice'
  | 'immagine'
  | 'html'
  | 'altro';

export interface Paragrafo {
  readonly id: Id;
  readonly tipo: TipoBlocco;
  /** Il contenuto in markdown, esattamente come scritto. */
  readonly testo: string;
  /** Titolo-scheda per la mappa (facoltativo). */
  readonly titoloScheda?: string;
  readonly grafico?: string;
  readonly slide?: string;
  readonly tecnico?: boolean;
  /** Il codice era già scritto nel file: va riscritto anche se non serve. */
  readonly idNelFile?: boolean;
}

export interface Titolo {
  readonly tipo: 'titolo';
  readonly id: Id;
  /** La riga del titolo in markdown, es. "# Origini". */
  readonly testo: string;
  readonly sezione?: 'si' | 'no';
  readonly idNelFile?: boolean;
  /** Spazio bianco che segue nel file (serve solo al traduttore). */
  readonly spazioDopo?: string;
}

export interface Riga {
  readonly tipo: 'riga';
  readonly id: Id;
  readonly sinistra: readonly Paragrafo[];
  readonly centro: Paragrafo | null;
  readonly destra: readonly Paragrafo[];
  readonly spazioDopo?: string;
}

export type Elemento = Titolo | Riga;

export interface Blocco {
  /** Testo grezzo (nota, intestazione, ecc.) */
  readonly testo: string;
  readonly spazioDopo?: string;
}

export interface ParagrafoInAttesa extends Paragrafo {
  readonly spazioDopo?: string;
}

export interface Documento {
  /** Righe vuote all'inizio del file, se c'erano (serve solo al traduttore). */
  readonly spazioIniziale?: string;
  /** Intestazione YAML grezza, comprese le righe "---". */
  readonly intestazione: Blocco | null;
  readonly corpo: readonly Elemento[];
  readonly attesa: readonly ParagrafoInAttesa[];
  /** Testo delle note [^n-xxx]: ..., ognuna com'è scritta. */
  readonly note: readonly Blocco[];
  /** Commento <!-- note-nascoste ... --> grezzo. */
  readonly noteNascoste: Blocco | null;
}

// ---------------------------------------------------------------------------
// Codici

const ALFABETO = 'abcdefghijkmnopqrstuvwxyz23456789';

export function nuovoId(prefisso = 'p', usati?: Set<string>): Id {
  for (;;) {
    let s = prefisso;
    for (let i = 0; i < 4; i++) s += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
    if (!usati || !usati.has(s)) {
      usati?.add(s);
      return s;
    }
  }
}

export function documentoVuoto(): Documento {
  return {
    intestazione: null,
    corpo: [{ tipo: 'riga', id: nuovoId('r'), sinistra: [], centro: { id: nuovoId(), tipo: 'testo', testo: '' }, destra: [] }],
    attesa: [],
    note: [],
    noteNascoste: null,
  };
}

// ---------------------------------------------------------------------------
// Letture comode

export function haAlternative(r: Riga): boolean {
  return r.sinistra.length > 0 || r.destra.length > 0;
}

/** Tutti i paragrafi della riga nell'ordine da sinistra a destra. */
export function paragrafiRiga(r: Riga): Paragrafo[] {
  return [...r.sinistra, ...(r.centro ? [r.centro] : []), ...r.destra];
}

export function trovaElemento(d: Documento, id: Id): { el: Elemento; indice: number } | null {
  const i = d.corpo.findIndex((e) => e.id === id);
  return i < 0 ? null : { el: d.corpo[i], indice: i };
}

/** Livello di un titolo (1 = "#"): conta solo i segni iniziali, non legge il resto. */
export function livelloTitolo(t: Titolo): number {
  const m = t.testo.match(/^(#{1,6})/);
  if (m) return m[1].length;
  return t.testo.trim().endsWith('=') ? 1 : 2;
}

/** Conteggio parole del solo tronco (centri e titoli). */
export function contaParoleTronco(d: Documento): number {
  let n = 0;
  for (const e of d.corpo) {
    const t = e.tipo === 'titolo' ? e.testo : e.centro?.testo ?? '';
    const m = t.match(/[\p{L}\p{N}]+/gu);
    if (m) n += m.length;
  }
  return n;
}
