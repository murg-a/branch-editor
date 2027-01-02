// Servizi · Cartelle del computer
// Serve alla Libreria (la cartella con i documenti) e alle immagini (la cartella accanto al file).
// Un file aperto da solo non dice al browser dove sta: la persona sceglie la cartella una volta e
// il suo riferimento resta qui (IndexedDB). Dopo aver chiuso il browser il permesso può servire
// di nuovo: lo si chiede solo dopo un clic.

export interface Cartella {
  id: string;
  nome: string;
  maniglia: any; // FileSystemDirectoryHandle
  /** La cartella della Libreria (una sola); le altre sono cartelle di singoli documenti. */
  libreria: boolean;
  quando: number;
}

/** Un documento dentro la cartella della Libreria. */
export interface Documento {
  nome: string;
  /** Le sottocartelle, dalla più esterna. */
  dove: string[];
  maniglia: any; // FileSystemFileHandle
}

/** Dove sta un documento: la cartella conosciuta e le sottocartelle fino a lui. */
export interface DoveSta {
  cartella: Cartella;
  dove: string[];
}

function incorniciata(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Il browser lascia scegliere una cartella? (Chrome ed Edge sul computer sì, Firefox e Safari no.) */
export const disponibile = (): boolean => !incorniciata() && typeof (window as any).showDirectoryPicker === 'function';

let aperto: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  aperto ??= new Promise((ok) => {
    try {
      const r = indexedDB.open('branch-cartelle', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cartelle', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
  return aperto;
}

async function transazione<T>(modo: IDBTransactionMode, fa: (m: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((ok) => {
    try {
      const t = d.transaction('cartelle', modo);
      const r = fa(t.objectStore('cartelle'));
      t.oncomplete = () => ok(r ? r.result : null);
      t.onerror = t.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

// Le cartelle conosciute in memoria: se il browser non le conserva valgono finché la pagina è aperta.
let conosciute: Promise<Cartella[]> | null = null;
const tutte = (): Promise<Cartella[]> => (conosciute ??= transazione('readonly', (m) => m.getAll()).then((x) => (x as Cartella[] | null) ?? []));
const MASSIMO = 30;

async function ricorda(c: Cartella): Promise<void> {
  const prima = await tutte();
  const nuove = [c, ...prima.filter((x) => x.id !== c.id).map((x) => (c.libreria && x.libreria ? { ...x, libreria: false } : x))].sort((a, b) => Number(b.libreria) - Number(a.libreria) || b.quando - a.quando);
  conosciute = Promise.resolve(nuove.slice(0, MASSIMO));
  await transazione('readwrite', (m) => {
    m.clear();
    for (const x of nuove.slice(0, MASSIMO)) m.put(x);
  });
}

export const libreria = async (): Promise<Cartella | null> => (await tutte()).find((c) => c.libreria) ?? null;

/** La persona sceglie una cartella (serve un clic). null = ha annullato. */
export async function scegli(perLaLibreria: boolean, daQui?: any): Promise<Cartella | null> {
  let m: any;
  try {
    m = await (window as any).showDirectoryPicker({ mode: 'readwrite', startIn: daQui ?? 'documents', id: perLaLibreria ? 'branch-libreria' : 'branch-cartella' });
  } catch (e: any) {
    if (e?.name === 'AbortError') return null;
    throw e;
  }
  for (const c of await tutte()) {
    if (!(await stessa(c.maniglia, m))) continue;
    const x = { ...c, maniglia: m, libreria: c.libreria || perLaLibreria, quando: Date.now() };
    await ricorda(x);
    return x;
  }
  const c: Cartella = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nome: m.name, maniglia: m, libreria: perLaLibreria, quando: Date.now() };
  await ricorda(c);
  return c;
}

async function stessa(a: any, b: any): Promise<boolean> {
  try {
    return await a.isSameEntry(b);
  } catch {
    return false;
  }
}

/** Si può leggere e scrivere qui? Con chiedi il browser lo domanda (solo dopo un clic o un tasto). */
export async function permesso(c: Cartella, chiedi: boolean): Promise<boolean> {
  const m = c.maniglia;
  try {
    if (!m.queryPermission) return true;
    if ((await m.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
    return chiedi && (await m.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

/** In quale cartella conosciuta sta un file; null se non si sa (si sceglie la più vicina al file). */
export async function trova(file: any): Promise<DoveSta | null> {
  let meglio: DoveSta | null = null;
  for (const cartella of await tutte()) {
    try {
      const p: string[] | null = await cartella.maniglia.resolve(file);
      if (p && (!meglio || p.length - 1 < meglio.dove.length)) meglio = { cartella, dove: p.slice(0, -1) };
    } catch {
      // cartella spostata, o file che non viene dal disco: non è qui
    }
  }
  return meglio;
}

// ---------------------------------------------------------------------------
// Dentro la cartella

/** Percorso scritto nel testo → pezzi a partire dalla cartella conosciuta; null se ne esce. */
function risolvi(d: DoveSta, percorso: string): string[] | null {
  const out = [...d.dove];
  for (const x of percorso.split('/')) {
    if (x !== '..') out.push(x);
    else if (!out.pop()) return null;
  }
  return out.length ? out : null;
}

async function entra(radice: any, dove: readonly string[], crea: boolean): Promise<any> {
  let m = radice;
  for (const x of dove) m = await m.getDirectoryHandle(x, { create: crea });
  return m;
}

/** Un file accanto al documento; null se non c'è (o non si può leggere). */
export async function leggi(d: DoveSta, percorso: string): Promise<File | null> {
  const p = risolvi(d, percorso);
  if (!p) return null;
  try {
    return await (await (await entra(d.cartella.maniglia, p.slice(0, -1), false)).getFileHandle(p[p.length - 1])).getFile();
  } catch {
    return null;
  }
}

/** Scrive un file accanto al documento, creando le sottocartelle che mancano. */
export async function scrivi(d: DoveSta, percorso: string, dati: Blob): Promise<boolean> {
  const p = risolvi(d, percorso);
  if (!p) return false;
  try {
    const f = await (await entra(d.cartella.maniglia, p.slice(0, -1), true)).getFileHandle(p[p.length - 1], { create: true });
    const w = await f.createWritable();
    await w.write(dati);
    await w.close();
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// I documenti della Libreria

const MASSIMI_DOCUMENTI = 2000;
const PROFONDITA = 8;

/** Tutti i documenti .md della cartella e delle sue sottocartelle (quelle nascoste no). */
export async function documenti(c: Cartella): Promise<{ documenti: Documento[]; troppi: boolean }> {
  const out: Documento[] = [];
  let troppi = false;
  const visita = async (m: any, dove: string[]): Promise<void> => {
    const sotto: [string, any][] = [];
    for await (const [nome, h] of m.entries()) {
      if (nome.startsWith('.') || nome === 'node_modules') continue;
      if (h.kind === 'directory') sotto.push([nome, h]);
      else if (/\.(md|markdown)$/i.test(nome)) {
        if (out.length >= MASSIMI_DOCUMENTI) return void (troppi = true);
        out.push({ nome, dove, maniglia: h });
      }
    }
    if (dove.length >= PROFONDITA) return;
    for (const [nome, h] of sotto) {
      if (troppi) return;
      try {
        await visita(h, [...dove, nome]);
      } catch {
        // una sottocartella che non si può leggere non ferma le altre
      }
    }
  };
  await visita(c.maniglia, []);
  return { documenti: out, troppi };
}

/** Un documento nuovo, vuoto. Lancia un errore se c'è già un file con quel nome. */
export async function creaDocumento(c: Cartella, dove: readonly string[], nome: string): Promise<any> {
  const pulito = nome.replace(/\.(md|markdown)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').replace(/\s+/g, ' ');
  if (!pulito) throw new Error('scrivi un nome per il documento');
  const m = await entra(c.maniglia, dove, false);
  const file = pulito + '.md';
  const gia = await m.getFileHandle(file).then(
    () => true,
    () => false,
  );
  if (gia) throw new Error(`«${file}» c’è già in questa cartella`);
  return m.getFileHandle(file, { create: true });
}
