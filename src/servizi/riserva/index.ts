// Servizi · Riserva: la copia di ogni documento nel browser (IndexedDB), sempre accesa.
// Serve a non perdere niente se il browser si chiude, se il file non si può salvare (copia
// scaricata) o se si dimentica di salvare; tiene anche l'elenco dei documenti recenti, con il
// riferimento al file vero quando il browser lo permette (salvataggio diretto).
// Non legge il markdown: conserva testo.

export interface Copia {
  /** Codice del documento in questo browser (non è nel file). */
  chiave: string;
  nome: string;
  testo: string;
  /** Quando è stata scritta la copia (ms). */
  quando: number;
  /** La copia è uguale al file salvato (nessuna modifica in sospeso). */
  salvata: boolean;
  /** Riferimento al file (FileSystemFileHandle), se aperto o salvato con il salvataggio diretto. */
  maniglia?: any;
}

const DB = 'branch';
const MAGAZZINO = 'documenti';
const MASSIMO = 12;

let aperto: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  if (!aperto) {
    aperto = new Promise((ok) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(MAGAZZINO, { keyPath: 'chiave' });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(null);
      } catch {
        ok(null); // browser senza spazio locale: si lavora lo stesso, senza copia
      }
    });
  }
  return aperto;
}

function richiesta<T>(fa: (m: IDBObjectStore) => IDBRequest<T>, modo: IDBTransactionMode = 'readonly'): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise((ok) => {
        if (!d) return ok(null);
        try {
          const r = fa(d.transaction(MAGAZZINO, modo).objectStore(MAGAZZINO));
          r.onsuccess = () => ok(r.result);
          r.onerror = () => ok(null);
        } catch {
          ok(null);
        }
      }),
  );
}

export function nuovaChiave(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export async function scrivi(c: Copia): Promise<void> {
  await richiesta((m) => m.put(c), 'readwrite');
  await sfoltisci();
}

export async function leggi(chiave: string): Promise<Copia | null> {
  return (await richiesta((m) => m.get(chiave))) ?? null;
}

/** Le copie, dalla più recente. */
export async function elenco(): Promise<Copia[]> {
  const tutte = ((await richiesta((m) => m.getAll())) ?? []) as Copia[];
  return tutte.sort((a, b) => b.quando - a.quando);
}

/** Tiene solo le copie più recenti. */
async function sfoltisci() {
  const tutte = await elenco();
  for (const c of tutte.slice(MASSIMO)) await richiesta((m) => m.delete(c.chiave), 'readwrite');
}

/** La copia già esistente per lo stesso file (stessa maniglia, o stesso nome se non c'è maniglia). */
export async function cercaPerFile(nome: string, maniglia?: any): Promise<Copia | null> {
  for (const c of await elenco()) {
    if (maniglia && c.maniglia) {
      try {
        if (await maniglia.isSameEntry(c.maniglia)) return c;
      } catch {
        // maniglia non confrontabile: si passa oltre
      }
    } else if (!maniglia && !c.maniglia && c.nome === nome) return c;
  }
  return null;
}
