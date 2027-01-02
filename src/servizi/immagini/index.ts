// Servizi · Immagini del documento aperto
// Tiene le immagini che il testo nomina ("immagini/molo.jpg") e dà alle viste un indirizzo per
// mostrarle. Le cerca nella cartella del documento (se si può leggere: lì vince sempre il file
// vero) e nel deposito del browser. Quelle nuove vanno nel deposito, e poi accanto al file quando
// il documento si salva. Chi sa dov'è la cartella (il guscio) la presta con collega().

import { percorsoImmagine } from '../../motori/traduttore-md';
import * as deposito from './deposito';

export { copia, pulisci } from './deposito';

/** La cartella dove sta il documento: i percorsi sono come nel testo. */
export interface CartellaDocumento {
  leggi(percorso: string): Promise<Blob | null>;
  scrivi(percorso: string, dati: Blob): Promise<boolean>;
}

export type StatoImmagine =
  | { come: 'carico' }
  | { come: 'pronta'; url: string }
  /** Non c'è né nella cartella né nel browser. */
  | { come: 'manca'; percorso: string };

const CARICO: StatoImmagine = { come: 'carico' };

let documento = '';
let cartella: CartellaDocumento | null = null;
let stati = new Map<string, StatoImmagine>();
/** Per chi non ha IndexedDB, e per non rileggere ogni volta: quello che c'è in memoria. */
let memoria = new Map<string, deposito.Deposta>();
/** In memoria ma non ancora nel deposito (documento appena aperto e mai toccato, come l'esempio). */
let daFissare = new Set<string>();
/** Cresce a ogni documento aperto: una lettura lenta del documento di prima non conta più. */
let giro = 0;
const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((f) => f());

export function ascolta(f: () => void): () => void {
  ascoltatori.add(f);
  return () => ascoltatori.delete(f);
}

function lascia(vecchi: Map<string, StatoImmagine>) {
  const url = [...vecchi.values()].flatMap((s) => (s.come === 'pronta' ? [s.url] : []));
  // Le viste di prima possono disegnarsi ancora una volta.
  if (url.length) setTimeout(() => url.forEach((u) => URL.revokeObjectURL(u)), 2000);
}

/** Si apre un altro documento (la chiave è quella della sua copia nel browser). */
export function apri(chiave: string): void {
  giro++;
  lascia(stati);
  documento = chiave;
  cartella = null;
  stati = new Map();
  memoria = new Map();
  daFissare = new Set();
  avvisa();
}

/** La cartella del documento (null = non si sa, o non si può leggere): le immagini si rileggono. */
export function collega(c: CartellaDocumento | null): void {
  if (c === cartella) return;
  cartella = c;
  if (!c) return;
  const prima = stati;
  const g = giro;
  // Si rileggono una per una, senza far sparire quelle che si vedono già.
  for (const percorso of prima.keys()) {
    if (percorsoImmagine(percorso) === null) continue;
    void leggiDa(percorso).then((b) => {
      if (g !== giro || !b || !b.dallaCartella) return;
      metti(percorso, b.blob);
      avvisa();
    });
  }
}

export const conCartella = (): boolean => cartella !== null;

function metti(percorso: string, blob: Blob) {
  const s = stati.get(percorso);
  if (s) lascia(new Map([[percorso, s]]));
  stati.set(percorso, { come: 'pronta', url: URL.createObjectURL(blob) });
}

async function deposta(percorso: string): Promise<deposito.Deposta | null> {
  return memoria.get(percorso) ?? (await deposito.prendi(documento, percorso));
}

async function deponi(percorso: string, blob: Blob, scritta: boolean): Promise<boolean> {
  const x = { documento, percorso, blob, scritta, quando: Date.now() };
  memoria.set(percorso, x);
  return deposito.metti(x);
}

async function leggiDa(percorso: string): Promise<{ blob: Blob; dallaCartella: boolean } | null> {
  const k = documento;
  const c = cartella;
  const d = await deposta(percorso);
  const f = c && (!d || d.scritta) ? await c.leggi(percorso) : null;
  if (f) {
    // Una copia nel browser: la si vede anche quando la cartella chiede di nuovo il permesso.
    const blob = new Blob([await f.arrayBuffer()], { type: f.type || tipoDa(percorso) });
    if (k === documento && (!d || d.blob.size !== blob.size || !(await uguali(d.blob, blob)))) await deponi(percorso, blob, true);
    return { blob, dallaCartella: true };
  }
  return d && { blob: d.blob, dallaCartella: false };
}

/** Lo stato di un'immagine per chi la disegna; la prima volta comincia a leggerla. */
export function stato(src: string): StatoImmagine {
  const s = stati.get(src);
  if (s) return s;
  const percorso = percorsoImmagine(src);
  if (percorso === null) {
    const altro: StatoImmagine = /^(https?:|data:image\/|blob:)/i.test(src) ? { come: 'pronta', url: src } : { come: 'manca', percorso: src };
    stati.set(src, altro);
    return altro;
  }
  // "./immagini/a.jpg" e "immagini/a.jpg" sono la stessa immagine.
  if (percorso !== src) return stato(percorso);
  stati.set(src, CARICO);
  const g = giro;
  void leggiDa(percorso).then((b) => {
    // Se intanto si è collegata la cartella, l'immagine può essere già arrivata da lì.
    if (g !== giro || stati.get(percorso) !== CARICO) return;
    if (b) metti(percorso, b.blob);
    else stati.set(percorso, { come: 'manca', percorso });
    avvisa();
  });
  return CARICO;
}

/** I dati di un'immagine accanto al documento (per esportare); null se non c'è. */
export async function leggi(src: string): Promise<Blob | null> {
  const p = percorsoImmagine(src);
  return p === null ? null : ((await leggiDa(p))?.blob ?? null);
}

/** Aspetta che le immagini indicate siano pronte (o che si sappia che mancano). */
export function pronte(percorsi: readonly string[]): Promise<void> {
  return new Promise((ok) => {
    const finite = () => percorsi.every((p) => stato(p).come !== 'carico');
    if (finite()) return ok();
    const smetti = ascolta(() => {
      if (!finite()) return;
      smetti();
      ok();
    });
  });
}

// ---------------------------------------------------------------------------
// Immagini nuove

const ESTENSIONI: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp' };
const TIPI: Record<string, string> = { ...Object.fromEntries(Object.entries(ESTENSIONI).map(([t, e]) => [e, t])), jpeg: 'image/jpeg' };
const tipoDa = (nome: string) => TIPI[nome.split('.').pop()!.toLowerCase()] ?? '';

/** È un file che si può provare a mettere nel testo come immagine? */
export const eImmagine = (f: { type: string; name?: string }) => f.type.startsWith('image/') || (!f.type && !!tipoDa(f.name ?? ''));

/** "Molo vecchio (1910).JPG" → "molo-vecchio-1910": un nome che va bene ovunque. */
export function nomePulito(nome: string): string {
  const base = nome
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return !base || base === 'image' ? 'immagine' : base;
}

async function uguali(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const [x, y] = [new Uint8Array(await a.arrayBuffer()), new Uint8Array(await b.arrayBuffer())];
  return x.every((v, k) => v === y[k]);
}

async function siVede(blob: Blob): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    return im.naturalWidth > 0;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Mette un file fra le immagini del documento e restituisce il percorso da scrivere nel testo
 * ("immagini/molo.jpg"). La stessa immagine già presente si riusa; un'altra con lo stesso nome
 * ne prende uno nuovo. Lancia un errore, in parole semplici, se non si può.
 */
export async function aggiungi(file: Blob, nome = ''): Promise<string> {
  const g = giro;
  const tipo = file.type in ESTENSIONI ? file.type : tipoDa(nome);
  const blob = file.type === tipo ? file : new Blob([file], { type: tipo });
  if (!tipo || !(await siVede(blob))) throw new Error(`«${nome || 'immagine'}»: il browser non sa mostrare questo formato. Prova con JPG o PNG.`);
  const base = 'immagini/' + nomePulito(nome);
  for (let k = 1; ; k++) {
    const percorso = `${base}${k > 1 ? '-' + k : ''}.${ESTENSIONI[tipo]}`;
    const gia = await leggiDa(percorso);
    if (g !== giro) throw new Error('nel frattempo si è aperto un altro documento');
    if (gia && !(await uguali(gia.blob, blob))) continue;
    if (!gia) {
      if (!(await deponi(percorso, blob, false))) avvisoSpazio?.();
      metti(percorso, blob);
      avvisa();
    }
    return percorso;
  }
}

let avvisoSpazio: (() => void) | null = null;
/** Chi avvisare se il browser non ha posto: l'immagine resta solo finché la pagina è aperta. */
export const seMancaPosto = (f: () => void) => (avvisoSpazio = f);

/**
 * Mette un'immagine proprio a quel percorso: un pacchetto aperto, o un'immagine ritrovata.
 * Con provvisoria resta in memoria finché il documento non si conserva nel browser (vedi fissa).
 */
export async function rimetti(percorso: string, blob: Blob, provvisoria = false): Promise<boolean> {
  const g = giro;
  const b = blob.type ? blob : new Blob([blob], { type: tipoDa(percorso) });
  if (provvisoria) {
    memoria.set(percorso, { documento, percorso, blob: b, scritta: false, quando: Date.now() });
    daFissare.add(percorso);
  } else if (!(await siVede(b)) || g !== giro) return false;
  else if (!(await deponi(percorso, b, false))) avvisoSpazio?.();
  metti(percorso, b);
  avvisa();
  return true;
}

/** Il documento si conserva nel browser: anche le sue immagini provvisorie. */
export async function fissa(): Promise<void> {
  const lista = [...daFissare];
  daFissare.clear();
  for (const p of lista) {
    const d = memoria.get(p);
    if (d) await deposito.metti(d);
  }
}

// ---------------------------------------------------------------------------
// Accanto al file

/**
 * Fra quelle usate nel testo, le immagini che accanto al file non ci sono (stanno solo nel browser).
 * Con verifica si guarda anche se quelle già scritte ci sono ancora.
 */
export async function daScrivere(percorsi: readonly string[], verifica = false): Promise<string[]> {
  const c = verifica ? cartella : null;
  const out: string[] = [];
  for (const p of percorsi) {
    const d = await deposta(p);
    if (d && (!d.scritta || (c && !(await c.leggi(p))))) out.push(p);
  }
  return out;
}

/**
 * Scrive le immagini nella cartella del documento. Un file che c'è già non si tocca mai: se ha lo
 * stesso nome ma è un'altra immagine, la nostra prende un nome nuovo (cambiate: nome nel testo →
 * nome nuovo, da riscrivere nel testo). fallite = quante non si sono potute scrivere.
 */
export async function scriviNellaCartella(percorsi: readonly string[]): Promise<{ fallite: number; cambiate: Map<string, string> }> {
  const c = cartella;
  const cambiate = new Map<string, string>();
  if (!c) return { fallite: percorsi.length, cambiate };
  const g = giro;
  let fallite = 0;
  for (const p of percorsi) {
    const d = await deposta(p);
    if (!d) continue;
    for (let k = 1; ; k++) {
      const q = k > 1 ? p.replace(/(\.[^./]*)?$/, (e) => `-${k}${e}`) : p;
      const altro = k > 1 && (await deposta(q));
      const gia = await c.leggi(q);
      if (g !== giro || c !== cartella) return { fallite, cambiate };
      if ((gia && !(await uguali(gia, d.blob))) || (altro && !(await uguali(altro.blob, d.blob)))) continue;
      const scritta = !!gia || (await c.scrivi(q, d.blob));
      if (g !== giro) return { fallite, cambiate: new Map() };
      if (!scritta) fallite++;
      else {
        await deponi(q, d.blob, true);
        if (q !== p) cambiate.set(p, q);
      }
      break;
    }
  }
  return { fallite, cambiate };
}

/** Prima di salvare il documento altrove: le immagini di qui vanno portate anche là. */
export async function raccogli(percorsi: readonly string[]): Promise<void> {
  for (const p of percorsi) {
    const b = await leggiDa(p);
    if (b) await deponi(p, b.blob, false);
  }
}
