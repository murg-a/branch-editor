// Servizi · Immagini — il deposito nel browser (IndexedDB)
// Ogni immagine messa in un documento sta qui, come la copia del testo: così non si perde anche
// se il documento non è ancora un file, o se il browser non permette di scrivere nella cartella.
// scritta = la stessa immagine è già nel file accanto al documento.

export interface Deposta {
  documento: string;
  /** Com'è scritto nel testo: "immagini/molo.jpg". */
  percorso: string;
  blob: Blob;
  scritta: boolean;
  quando: number;
}

let aperto: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  aperto ??= new Promise((ok) => {
    try {
      const r = indexedDB.open('branch-immagini', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('immagini', { keyPath: ['documento', 'percorso'] }).createIndex('documento', 'documento');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null); // browser senza spazio locale: le immagini vivono finché la pagina è aperta
    }
  });
  return aperto;
}

/** Un'operazione intera o niente; null se il browser non ha potuto. */
async function transazione<T>(modo: IDBTransactionMode, fa: (m: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((ok) => {
    try {
      const t = d.transaction('immagini', modo);
      const r = fa(t.objectStore('immagini'));
      t.oncomplete = () => ok(r ? r.result : null);
      t.onerror = t.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

export const metti = async (x: Deposta): Promise<boolean> => (await transazione('readwrite', (m) => m.put(x))) !== null;

export const prendi = async (documento: string, percorso: string): Promise<Deposta | null> => ((await transazione('readonly', (m) => m.get([documento, percorso]))) as Deposta | undefined) ?? null;

export const elenco = async (documento: string): Promise<Deposta[]> => ((await transazione('readonly', (m) => m.index('documento').getAll(documento))) as Deposta[] | null) ?? [];

/** Le immagini di un documento, anche per un'altra sua copia nel browser. */
export async function copia(da: string, a: string): Promise<void> {
  const tutte = await elenco(da);
  await transazione('readwrite', (m) => tutte.forEach((x) => void m.put({ ...x, documento: a })));
}

/**
 * Toglie le immagini dei documenti che non sono più fra le copie del browser (vivi). Quelle non
 * ancora scritte accanto al file restano, se il documento si può ancora riaprire (conosciuti).
 */
export async function pulisci(vivi: readonly string[], conosciuti: readonly string[]): Promise<void> {
  const si = new Set(vivi);
  const forse = new Set(conosciuti);
  const ieri = Date.now() - 24 * 60 * 60 * 1000;
  await transazione('readwrite', (m) => {
    const r = m.openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (!c) return;
      const x = c.value as Deposta;
      if (!si.has(x.documento) && x.quando < ieri && (x.scritta || !forse.has(x.documento))) c.delete();
      c.continue();
    };
  });
}
