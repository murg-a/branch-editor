// Servizi · Archivio (solo disco locale, per la prova tecnica)
// Apre e salva testo. Non legge il markdown: lo passa a chi lo chiede.
// Se il browser permette il salvataggio diretto (File System Access: Chrome, Edge, Brave con
// l'opzione accesa) scrive sul file vero; altrimenti ripiega su "scarica una copia".

export interface Posto {
  nome: string;
  maniglia?: any; // FileSystemFileHandle
}

export type Modo = 'diretto' | 'scaricato';

// Le finestre "Apri" e "Salva" partono da Documenti (poi ricordano l'ultima cartella usata):
// il browser rifiuta le cartelle "di sistema", come la cartella Home stessa o quelle dei programmi.
const TIPI = [{ description: 'Documento Branch (markdown)', accept: { 'text/markdown': ['.md'] } }];
const TIPI_APRI = [{ description: 'Documenti e pacchetti di Branch', accept: { 'text/markdown': ['.md', '.markdown'], 'application/zip': ['.zip'] } }];

function incorniciata(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function salvataggioDirettoDisponibile(): boolean {
  // Dentro una pagina incorniciata (es. un'anteprima) il browser blocca la scelta dei file.
  if (incorniciata()) return false;
  return typeof (window as any).showSaveFilePicker === 'function' && typeof (window as any).showOpenFilePicker === 'function';
}

/** Perché il salvataggio diretto non c'è, in parole semplici. */
export function spiegaModo(): string {
  if (salvataggioDirettoDisponibile()) return 'Salvataggio diretto sul file: attivo.';
  if (incorniciata()) return 'Questa pagina è dentro una cornice: il browser non permette il salvataggio diretto. Scarica il file branch-prova.html e aprilo in Brave.';
  const brave = !!(navigator as any).brave;
  if (brave) return 'Brave: salvataggio diretto spento. Si salva scaricando una copia. Per accenderlo: brave://flags/#file-system-access-api → Enabled.';
  return 'Questo browser non permette il salvataggio diretto: si salva scaricando una copia.';
}

/** Un file aperto: un documento, o un pacchetto .zip (documento e immagini) da aprire con chi lo sa leggere. */
export type Aperto = { testo: string; posto: Posto } | { pacchetto: Uint8Array; nome: string };

const ePacchetto = (f: File) => /\.zip$/i.test(f.name) || f.type === 'application/zip';

async function leggiFile(f: File, maniglia?: any): Promise<Aperto> {
  if (ePacchetto(f)) return { pacchetto: new Uint8Array(await f.arrayBuffer()), nome: f.name };
  // Il permesso di scrivere si chiede subito (serve un gesto della persona): poi il
  // salvataggio automatico può riscrivere il file senza domande.
  if (maniglia) await permesso(maniglia, true);
  return { testo: await f.text(), posto: { nome: f.name, maniglia } };
}

/** Un file lasciato cadere sulla pagina; null se non è un documento né un pacchetto. */
export async function apriTrascinato(x: DataTransferItem): Promise<Aperto | null> {
  // La maniglia va chiesta subito, prima di ogni attesa: dopo, il browser dimentica che cosa è caduto.
  const conManiglia = salvataggioDirettoDisponibile() ? (x as any).getAsFileSystemHandle?.() : null;
  const f = x.getAsFile();
  if (!f || !(ePacchetto(f) || /\.(md|markdown|txt)$/i.test(f.name))) return null;
  const h = await Promise.resolve(conManiglia).catch(() => null);
  return leggiFile(f, h?.kind === 'file' ? h : undefined);
}

export async function apri(): Promise<Aperto | null> {
  if (salvataggioDirettoDisponibile()) {
    try {
      const [h] = await (window as any).showOpenFilePicker({ types: TIPI_APRI, excludeAcceptAllOption: false, startIn: 'documents', id: 'branch' });
      const f: File = await h.getFile();
      return await leggiFile(f, h);
    } catch (e: any) {
      if (e?.name === 'AbortError') return null;
      // Bloccato (es. dentro una pagina incorniciata): si passa al metodo classico.
    }
  }
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.txt,.zip,text/markdown,text/plain,application/zip';
    input.onchange = async () => {
      const f = input.files?.[0];
      ok(f ? await leggiFile(f) : null);
    };
    input.click();
  });
}

export async function salva(posto: Posto | null, testo: string, daQui?: any): Promise<{ posto: Posto; modo: Modo } | null> {
  if (posto?.maniglia) {
    try {
      await permesso(posto.maniglia, true); // dopo una riapertura il browser chiede di nuovo
      const w = await posto.maniglia.createWritable();
      await w.write(testo);
      await w.close();
      return { posto, modo: 'diretto' };
    } catch (e: any) {
      if (e?.name === 'AbortError') return null;
    }
  }
  return salvaConNome(testo, posto?.nome ?? 'senza-titolo.md', daQui);
}

/** daQui: la cartella da cui parte la finestra (quella della Libreria), se c'è. */
export async function salvaConNome(testo: string, nome: string, daQui?: any): Promise<{ posto: Posto; modo: Modo } | null> {
  if (salvataggioDirettoDisponibile()) {
    try {
      const h = await (window as any).showSaveFilePicker({ suggestedName: nome, types: TIPI, startIn: daQui ?? 'documents', id: 'branch' });
      const w = await h.createWritable();
      await w.write(testo);
      await w.close();
      return { posto: { nome: h.name, maniglia: h }, modo: 'diretto' };
    } catch (e: any) {
      if (e?.name === 'AbortError') return null;
    }
  }
  scarica(testo, nome);
  return { posto: { nome }, modo: 'scaricato' };
}

/** Il permesso di scrivere sul file. Con `chiedi` lo domanda (solo dopo un gesto della persona). */
export async function permesso(maniglia: any, chiedi: boolean): Promise<boolean> {
  try {
    if (!maniglia?.queryPermission) return !!maniglia;
    if ((await maniglia.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
    return chiedi && (await maniglia.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

/**
 * Riscrive il file senza aprire finestre: per il salvataggio automatico. Restituisce false se non
 * si può (niente salvataggio diretto, permesso negato): allora resta la copia nel browser.
 */
export async function scriviSulFile(posto: Posto | null, testo: string): Promise<boolean> {
  if (!posto?.maniglia || !(await permesso(posto.maniglia, false))) return false;
  try {
    const w = await posto.maniglia.createWritable();
    await w.write(testo);
    await w.close();
    return true;
  } catch {
    return false;
  }
}

/** Rilegge un file già aperto prima (dai recenti, dalla Libreria). */
export async function rileggi(maniglia: any): Promise<string | null> {
  try {
    if (!(await permesso(maniglia, true))) return null;
    return await (await maniglia.getFile()).text();
  } catch {
    return null;
  }
}

/** Un documento esportato (Word, ODT): non è il file di Branch, e non ne prende il posto. */
export interface TipoEsportato {
  descrizione: string;
  mime: string;
  estensione: string;
}

/**
 * Chiede dove mettere un file esportato, prima di crearlo: il browser apre la finestra «Salva»
 * solo subito dopo un clic, e preparare un testo lungo può chiedere qualche secondo.
 * null = la persona ha annullato; 'scarica' = il browser non lascia scegliere.
 */
export async function scegliDoveEsportare(nome: string, tipo: TipoEsportato): Promise<any | 'scarica' | null> {
  if (!salvataggioDirettoDisponibile()) return 'scarica';
  try {
    return await (window as any).showSaveFilePicker({ suggestedName: nome, types: [{ description: tipo.descrizione, accept: { [tipo.mime]: ['.' + tipo.estensione] } }], startIn: 'documents', id: 'branch-esporta' });
  } catch (e: any) {
    return e?.name === 'AbortError' ? null : 'scarica';
  }
}

/** Scrive il file esportato dove si è scelto. Restituisce il nome con cui è stato salvato. */
export async function scriviEsportato(dove: any | 'scarica', nome: string, tipo: TipoEsportato, dati: Uint8Array): Promise<{ nome: string; modo: Modo }> {
  if (dove !== 'scarica') {
    const w = await dove.createWritable();
    await w.write(dati);
    await w.close();
    return { nome: dove.name ?? nome, modo: 'diretto' };
  }
  scaricaBlob(new Blob([dati as BlobPart], { type: tipo.mime }), nome);
  return { nome, modo: 'scaricato' };
}

function scarica(testo: string, nome: string) {
  scaricaBlob(new Blob([testo], { type: 'text/markdown;charset=utf-8' }), nome.endsWith('.md') ? nome : nome + '.md');
}

function scaricaBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
