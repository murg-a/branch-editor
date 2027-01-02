// Servizi · Esportazione — il documento composto come sequenza di paragrafi con uno stile
// Word e ODT non hanno blocchi dentro altri blocchi: hanno paragrafi, ciascuno con il suo stile.
// Qui si sceglie lo stile di ogni paragrafo (quale rientra, quale apre un capitolo, quale sta in
// un elenco) una volta sola, e word.ts e odt.ts lo scrivono ciascuno nella sua lingua.

import type { NomeStile, StileDocumento } from '../../motori/temi/stili-documento';
import type { CarattereDocumento } from './caratteri';
import { testoPezzi, type Allineamento, type Blocco, type Pezzo } from './markdown';

export interface Paragrafo {
  v: 'paragrafo';
  stile: NomeStile;
  pezzi: Pezzo[];
  ancora?: string;
  /** Livello del titolo (1–6) e il suo numero, se c'è. */
  titolo?: { livello: number; numero: string };
  /** elenco: lo stesso numero per le voci dello stesso elenco; primo = comincia qui. */
  elenco?: { elenco: number; livello: number; ordinato: boolean; inizio: number };
  /** Millimetri dal margine, quando non è quello dello stile (dentro un elenco). */
  sinistra?: number;
  /** Rientro della prima riga, quando non è quello dello stile. */
  primaRiga?: number;
  conSeguente?: boolean;
  /** Spazi diversi da quelli dello stile, in punti. */
  prima?: number;
  dopo?: number;
  nuovaPagina?: boolean;
}

export interface Tabella {
  v: 'tabella';
  colonne: { allinea: Allineamento | null; numerica: boolean; larghezza: number }[];
  testa: Pezzo[][] | null;
  righe: Pezzo[][][];
  ancora?: string;
}

export interface Figura {
  v: 'figura';
  src: string;
  alt: string;
  didascalia: Pezzo[];
  numero: number;
  ancora?: string;
}

export type Voce = Paragrafo | Tabella | Figura;

/** Quanti elenchi ci sono già (ogni elenco ha un suo numero in tutto il documento). */
export interface Conta {
  elenchi: number;
}

/** Un'immagine già letta (le scarica chi chiama: qui non si va in rete). */
export interface Immagine {
  dati: Uint8Array;
  tipo: 'png' | 'jpeg' | 'gif';
  /** In pixel. */
  larghezza: number;
  altezza: number;
}

/** Quello che serve a Word e ODT oltre al testo. */
export interface Corredo {
  caratteri: CarattereDocumento[];
  immagini: ReadonlyMap<string, Immagine>;
  /** Numeri di pagina dei titoli, dall'anteprima: l'indice nasce già con quelli. */
  pagine: ReadonlyMap<string, number>;
}

/** Il corpo del documento. */
export function disponi(corpo: readonly Blocco[], d: StileDocumento, stato: Conta): Voce[] {
  const out: Voce[] = [];
  let prima: Blocco | null = null;
  const narrativa = d.stili.titolo1.nuovaPagina === true;
  corpo.forEach((b, k) => {
    const dopo = corpo[k + 1];
    const inizio = out.length;
    if (b.b === 'titolo') {
      // Narrativa: un ## subito dopo il # è il sottotitolo del capitolo.
      const sotto = narrativa && b.livello === 2 && prima?.b === 'titolo' && prima.livello === 1;
      out.push({ v: 'paragrafo', stile: sotto ? 'sottotitoloCapitolo' : stileTitolo(b.livello), pezzi: b.pezzi, titolo: { livello: b.livello, numero: b.numero } });
    } else if (b.b === 'paragrafo') {
      const stile = d.rientri && prima?.b === 'paragrafo' ? 'corpoRientro' : narrativa && prima?.b === 'titolo' && prima.livello === 1 ? 'inizioCapitolo' : 'corpo';
      // Chi introduce un elenco o una citazione non se ne stacca.
      out.push({ v: 'paragrafo', stile, pezzi: b.pezzi, conSeguente: dopo?.b === 'elenco' || dopo?.b === 'citazione' || undefined });
    } else out.push(...blocco(b, d, stato, 0));
    if (b.ancora && out[inizio]) out[inizio].ancora = b.ancora;
    prima = b;
  });
  return out;
}

/** I blocchi di una nota o del riassunto: il primo stile vale per tutti i capoversi. */
export function disponiCon(blocchi: readonly Blocco[], stile: NomeStile, d: StileDocumento, stato: Conta): Voce[] {
  return blocchi.flatMap((b): Voce[] => (b.b === 'paragrafo' ? [{ v: 'paragrafo', stile, pezzi: b.pezzi }] : blocco(b, d, stato, 0)));
}

function stileTitolo(livello: number): NomeStile {
  return livello === 1 ? 'titolo1' : livello === 2 ? 'titolo2' : 'titolo3';
}

function blocco(b: Blocco, d: StileDocumento, stato: Conta, livello: number): Voce[] {
  switch (b.b) {
    case 'paragrafo':
      return [{ v: 'paragrafo', stile: livello ? 'continua' : 'corpo', pezzi: b.pezzi, sinistra: livello ? inizioTesto(d, livello - 1) : undefined }];
    case 'titolo':
      return [{ v: 'paragrafo', stile: stileTitolo(b.livello), pezzi: b.pezzi, titolo: { livello: b.livello, numero: b.numero } }];
    case 'citazione':
      return b.blocchi.flatMap((c, k): Voce[] =>
        c.b === 'paragrafo' ? [{ v: 'paragrafo', stile: 'citazione', pezzi: d.fonteSotto && k === b.blocchi.length - 1 ? fonteSotto(c.pezzi) : c.pezzi }] : blocco(c, d, stato, livello),
      );
    case 'elenco':
      return elenco(b, d, stato, livello);
    case 'codice':
      return [{ v: 'paragrafo', stile: 'codice', pezzi: righeCodice(b.testo), sinistra: livello ? inizioTesto(d, livello - 1) + 4 : undefined }];
    case 'linea':
      return [{ v: 'paragrafo', stile: 'stacco', pezzi: [{ t: 'testo', testo: '* * *' }] }];
    case 'figura':
      return [{ v: 'figura', src: b.src, alt: b.alt, didascalia: b.didascalia, numero: b.numero }];
    case 'tabella': {
      const larghezze = misuraColonne(b);
      return [{ v: 'tabella', colonne: b.colonne.map((c, k) => ({ ...c, larghezza: larghezze[k] })), testa: b.testa, righe: b.righe }];
    }
  }
}

/** Dove comincia il testo di una voce d'elenco, in millimetri. */
export function inizioTesto(d: StileDocumento, livello: number): number {
  return d.elenco.rientro + d.elenco.passo * (livello + 1);
}

function elenco(b: Extract<Blocco, { b: 'elenco' }>, d: StileDocumento, stato: Conta, livello: number): Voce[] {
  const quale = ++stato.elenchi;
  const out: Voce[] = [];
  for (const voce of b.voci) {
    const [primo, ...altri] = voce;
    const pezzi = primo?.b === 'paragrafo' ? primo.pezzi : [];
    out.push({ v: 'paragrafo', stile: b.ordinato ? 'numerato' : 'puntato', pezzi, elenco: { elenco: quale, livello: Math.min(livello, 8), ordinato: b.ordinato, inizio: b.inizio } });
    for (const c of primo?.b === 'paragrafo' ? altri : voce) out.push(...blocco(c, d, stato, livello + 1));
  }
  // Dove le voci hanno un loro spazio, l'ultima ne lascia un po' di più prima del testo.
  const ultimo = out[out.length - 1];
  if (!livello && d.dopoElenco !== null && ultimo?.v === 'paragrafo') ultimo.dopo = d.dopoElenco;
  return out;
}

/** «Testo citato. (Rossi 2020, p. 44)»: la fonte passa sulla riga sotto. */
function fonteSotto(pezzi: Pezzo[]): Pezzo[] {
  const fine = [...pezzi];
  const c = fine.pop();
  if (c?.t !== 'citazione' || !fine.length) return pezzi;
  const u = fine[fine.length - 1];
  if (u.t === 'testo') fine[fine.length - 1] = { ...u, testo: u.testo.trimEnd() };
  return [...fine, { t: 'acapo' }, { ...c, sotto: true }];
}

function righeCodice(t: string): Pezzo[] {
  return t.split('\n').flatMap((r, k): Pezzo[] => [...(k ? [{ t: 'acapo' } as Pezzo] : []), ...(r ? [{ t: 'testo', testo: r, esatto: true } as Pezzo] : [])]);
}

/** Parti della larghezza per ogni colonna, secondo il testo più lungo (somma 1). */
function misuraColonne(b: Extract<Blocco, { b: 'tabella' }>): number[] {
  const righe = b.testa ? [b.testa, ...b.righe] : b.righe;
  const pesi = b.colonne.map((_, k) => Math.min(40, Math.max(6, ...righe.map((r) => testoPezzi(r[k] ?? []).length))) + 3);
  const tutto = pesi.reduce((a, x) => a + x, 0) || 1;
  return pesi.map((p) => p / tutto);
}

// ---------------------------------------------------------------------------
// Pezzi di testo senza annidamenti, pronti da scrivere uno dopo l'altro

export interface Aspetto {
  corsivo?: boolean;
  grassetto?: boolean;
  barrato?: boolean;
  codice?: boolean;
  /** La fonte sotto una citazione. */
  fonte?: boolean;
}

export type Atomo =
  | { a: 'testo'; testo: string; aspetto: Aspetto; link?: string }
  | { a: 'acapo' }
  | { a: 'nota'; numero: number }
  | { a: 'immagine'; src: string; alt: string };

export function atomi(pezzi: readonly Pezzo[]): Atomo[] {
  const out: Atomo[] = [];
  // Come nell'HTML: a capo del file e spazi ripetuti valgono uno spazio.
  let spazio = true;
  const scrivi = (testo: string, aspetto: Aspetto, link?: string, esatto = false) => {
    let t = testo;
    if (!esatto) {
      t = t.replace(/[ \t\r\n]+/g, ' ');
      if (spazio && t.startsWith(' ')) t = t.slice(1);
    }
    if (!t) return;
    spazio = !esatto && t.endsWith(' ');
    out.push({ a: 'testo', testo: t, aspetto, link });
  };
  const visita = (lista: readonly Pezzo[], f: Aspetto, link?: string) => {
    for (const p of lista) {
      if (p.t === 'testo') scrivi(p.testo, f, link, p.esatto);
      else if (p.t === 'codice') scrivi(p.testo, { ...f, codice: true }, link);
      else if (p.t === 'corsivo') visita(p.figli, { ...f, corsivo: true }, link);
      else if (p.t === 'grassetto') visita(p.figli, { ...f, grassetto: true }, link);
      else if (p.t === 'barrato') visita(p.figli, { ...f, barrato: true }, link);
      else if (p.t === 'link') visita(p.figli, f, p.indirizzo);
      else if (p.t === 'citazione') scrivi(p.testo, p.sotto ? { fonte: true } : f, link);
      else if (p.t === 'acapo') {
        out.push({ a: 'acapo' });
        spazio = true;
      } else if (p.t === 'nota') {
        out.push({ a: 'nota', numero: p.numero });
        spazio = false;
      } else if (p.t === 'immagine') {
        out.push({ a: 'immagine', src: p.src, alt: p.alt });
        spazio = false;
      }
    }
  };
  visita(pezzi, {});
  // Niente spazio in fondo.
  const u = out[out.length - 1];
  if (u?.a === 'testo' && !pezzi.some((p) => p.t === 'testo' && p.esatto)) u.testo = u.testo.replace(/ $/, '');
  return out.filter((x) => x.a !== 'testo' || x.testo);
}

/** Gli indirizzi interni (#p20) usati nel testo: solo quelli diventano segnalibri. */
export function ancoreUsate(blocchi: readonly Blocco[]): Set<string> {
  const usate = new Set<string>();
  const pezzi = (l: readonly Pezzo[]): void =>
    l.forEach((p) => {
      if (p.t === 'link' && p.indirizzo.startsWith('#')) usate.add(p.indirizzo.slice(1));
      if ('figli' in p) pezzi(p.figli);
    });
  const visita = (l: readonly Blocco[]): void =>
    l.forEach((b) => {
      if ('pezzi' in b) pezzi(b.pezzi);
      else if (b.b === 'figura') pezzi(b.didascalia);
      else if (b.b === 'citazione') visita(b.blocchi);
      else if (b.b === 'elenco') b.voci.forEach(visita);
      else if (b.b === 'tabella') [b.testa ?? [], ...b.righe].forEach((r) => r.forEach(pezzi));
    });
  visita(blocchi);
  return usate;
}
