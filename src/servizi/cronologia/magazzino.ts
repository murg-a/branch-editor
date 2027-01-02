// Servizi · Cronologia — le versioni passate dei documenti, nel browser (IndexedDB)
// Ogni versione è il testo del file .md com'era, compresso. Le schede (quando, parole, nome)
// stanno a parte dai testi, così l'elenco si apre subito anche con centinaia di versioni.
// Non va nel file e non esce dal computer. Non legge il markdown: conserva testo.

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { daSfoltire, GIORNO } from './sfoltitura';

/** Perché è stata fatta: da sola, all'inizio di una seduta, con Ctrl+S, prima di un ripristino, a mano (★). */
export type Motivo = 'automatica' | 'apertura' | 'salvata' | 'ripristino' | 'nome';

export interface Versione {
  id: string;
  /** Il documento a cui appartiene (la stessa chiave della copia nel browser). */
  documento: string;
  quando: number;
  motivo: Motivo;
  /** Le versioni con un nome (★) si tengono per sempre. */
  nome?: string;
  parole: number;
  /** Impronta del testo: due versioni uguali di fila non si doppiano. */
  impronta: string;
}

interface Documento {
  chiave: string;
  nome: string;
  maniglia?: any;
  quando: number;
}

export interface DaRegistrare {
  documento: string;
  testo: string;
  parole: number;
  motivo: Motivo;
  nome?: string;
  quando?: number;
  /** Il file, per ritrovare la cronologia quando lo si riapre. */
  file?: { nome: string; maniglia?: any };
}

let aperto: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  aperto ??= new Promise((ok) => {
    try {
      const r = indexedDB.open('branch-cronologia', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('versioni', { keyPath: 'id' }).createIndex('documento', 'documento');
        r.result.createObjectStore('testi');
        r.result.createObjectStore('documenti', { keyPath: 'chiave' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null); // browser senza spazio locale: si lavora lo stesso, senza cronologia
    }
  });
  return aperto;
}

/** Un'operazione intera o niente: se qualcosa va male il magazzino resta com'era. */
async function transazione<T>(modo: IDBTransactionMode, fa: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((ok) => {
    try {
      const t = d.transaction(['versioni', 'testi', 'documenti'], modo);
      const r = fa(t);
      t.oncomplete = () => ok(r ? r.result : null);
      t.onerror = t.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

/** Il browser permette di conservare le versioni? */
export const disponibile = () => db().then((d) => !!d);

/** Le versioni di un documento, dalla più recente. */
export async function elenco(documento: string): Promise<Versione[]> {
  const v = (await transazione('readonly', (t) => t.objectStore('versioni').index('documento').getAll(documento))) as Versione[] | null;
  return (v ?? []).sort((a, b) => b.quando - a.quando || (a.id < b.id ? 1 : -1));
}

export async function testo(id: string): Promise<string | null> {
  const b = (await transazione('readonly', (t) => t.objectStore('testi').get(id))) as Uint8Array | null | undefined;
  return b ? strFromU8(inflateSync(b)) : null;
}

// Una registrazione alla volta: due quasi insieme (salva e automatica) vedrebbero entrambe
// la stessa ultima versione e la doppierebbero.
let coda: Promise<unknown> = Promise.resolve();
function inCoda<T>(fa: () => Promise<T>): Promise<T> {
  const r = coda.then(fa, fa);
  coda = r.catch(() => undefined);
  return r;
}

let ultimoNumero = 0;

/**
 * Conserva una versione. Se il testo è uguale a quello dell'ultima non ne fa un'altra
 * (se c'è un nome, lo dà a quella; se ne ha già uno, ne fa un'altra). Poi sfoltisce. Restituisce la versione, o null se il
 * browser non l'ha potuta scrivere.
 */
export function registra(x: DaRegistrare): Promise<Versione | null> {
  return inCoda(async () => {
    const tutte = await elenco(x.documento);
    const ultima = tutte[0];
    const impronta = improntaDi(x.testo);
    if (ultima && ultima.impronta === impronta && !(x.nome && ultima.nome)) {
      if (!x.nome) return ultima;
      const v: Versione = { ...ultima, nome: x.nome };
      return (await transazione('readwrite', (t) => t.objectStore('versioni').put(v))) === null ? null : v;
    }
    const quando = x.quando ?? Date.now();
    const v: Versione = { id: `${x.documento}-${quando.toString(36)}-${(ultimoNumero++).toString(36)}${Math.random().toString(36).slice(2, 6)}`, documento: x.documento, quando, motivo: x.motivo, parole: x.parole, impronta, ...(x.nome ? { nome: x.nome } : {}) };
    const dati = deflateSync(strToU8(x.testo), { level: 6 });
    const via = daSfoltire([...tutte, v], Date.now());
    const scritta = await transazione('readwrite', (t) => {
      const versioni = t.objectStore('versioni');
      const testi = t.objectStore('testi');
      testi.put(dati, v.id);
      for (const id of via) {
        versioni.delete(id);
        testi.delete(id);
      }
      if (x.file) t.objectStore('documenti').put({ chiave: x.documento, nome: x.file.nome, maniglia: x.file.maniglia, quando } satisfies Documento);
      return versioni.put(v);
    });
    return scritta === null ? null : v;
  });
}

/** Dà, cambia o toglie (null) il nome di una versione. */
export function nomina(id: string, nome: string | null): Promise<void> {
  return inCoda(async () => {
    const v = (await transazione('readonly', (t) => t.objectStore('versioni').get(id))) as Versione | null | undefined;
    if (!v) return;
    const { nome: _n, ...senza } = v;
    await transazione('readwrite', (t) => t.objectStore('versioni').put(nome ? { ...senza, nome } : senza));
  });
}

/** La cronologia di un file riaperto, quando la sua copia fra i Recenti non c'è più. */
export async function cercaPerFile(nome: string, maniglia?: any): Promise<string | null> {
  const tutti = ((await transazione('readonly', (t) => t.objectStore('documenti').getAll())) ?? []) as Documento[];
  for (const c of tutti.sort((a, b) => b.quando - a.quando)) {
    if (maniglia && c.maniglia) {
      try {
        if (await maniglia.isSameEntry(c.maniglia)) return c.chiave;
      } catch {
        // maniglia non confrontabile: si passa oltre
      }
    } else if (!maniglia && !c.maniglia && c.nome === nome) return c.chiave;
  }
  return null;
}

/** I documenti salvati su un file: riaprendolo si ritrovano, anche se non sono più fra le copie del browser. */
export const conFile = async (): Promise<string[]> => ((await transazione('readonly', (t) => t.objectStore('documenti').getAllKeys())) ?? []) as string[];

/**
 * Toglie le versioni di documenti che non si possono più riaprire: mai salvati su un file e non
 * più fra le copie del browser (vive). Quelle con ★ e quelle di oggi non si toccano: la copia può arrivare fra poco.
 */
export function pulisci(vive: readonly string[]): Promise<void> {
  return inCoda(async () => {
    const tutte = ((await transazione('readonly', (t) => t.objectStore('versioni').getAll())) ?? []) as Versione[];
    const tenute = new Set([...vive, ...(await conFile()), ...tutte.filter((v) => v.quando > Date.now() - GIORNO).map((v) => v.documento)]);
    const via = tutte.filter((v) => !v.nome && !tenute.has(v.documento));
    if (!via.length) return;
    await transazione('readwrite', (t) => {
      for (const v of via) {
        t.objectStore('versioni').delete(v.id);
        t.objectStore('testi').delete(v.id);
      }
    });
  });
}

/** Impronta breve di un testo (cyrb53, più la lunghezza): basta a dire se è cambiato. */
export function improntaDi(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + '.' + s.length.toString(36);
}
