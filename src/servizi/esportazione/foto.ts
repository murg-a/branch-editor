// Servizi · Esportazione — le immagini per Word e ODT
// Word e LibreOffice non guardano il verso segnato dalle macchine fotografiche dentro il JPEG (il
// browser sì): una foto presa in verticale uscirebbe coricata. E una foto da telefono è molto più
// grande di quanto serva su un foglio. In questi due casi la si ridisegna; altrimenti resta com'è.

import type { Immagine } from './disposizione';

/** Oltre questi pixel di larghezza, sulla pagina non si vede differenza (circa 360 per pollice). */
const LARGA = 2400;

/** Il verso di una foto JPEG (1 = dritta), com'è scritto nei dati Exif. */
export function versoJpeg(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const segno = b[i + 1];
    const lungo = v.getUint16(i + 2);
    if (segno === 0xda || lungo < 2) return 1;
    const fine = i + 2 + lungo;
    // "Exif\0\0", poi un TIFF: ordine dei byte, 42, dove comincia la prima tabella.
    if (segno === 0xe1 && fine <= b.length && lungo >= 16 && v.getUint32(i + 4) === 0x45786966) {
      const t = i + 10;
      const le = v.getUint16(t) === 0x4949;
      const tabella = t + v.getUint32(t + 4, le);
      if (tabella + 2 > fine) return 1;
      const n = v.getUint16(tabella, le);
      for (let k = 0; k < n; k++) {
        const voce = tabella + 2 + k * 12;
        if (voce + 12 > fine) return 1;
        if (v.getUint16(voce, le) === 0x0112) {
          const x = v.getUint16(voce + 8, le);
          return x >= 1 && x <= 8 ? x : 1;
        }
      }
      return 1;
    }
    i = fine;
  }
  return 1;
}

/** null se l'immagine non si può disegnare: nel documento resta il suo nome. */
export async function preparaFoto(blob: Blob): Promise<Immagine | null> {
  const dati = new Uint8Array(await blob.arrayBuffer());
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const [larghezza, altezza] = [im.naturalWidth, im.naturalHeight];
    if (!larghezza || !altezza) return null;
    const tipo = blob.type.match(/^image\/(png|jpeg|gif)$/)?.[1] as Immagine['tipo'] | undefined;
    const grande = larghezza > LARGA && tipo !== 'gif';
    if (tipo && !grande && (tipo !== 'jpeg' || versoJpeg(dati) === 1)) return { dati, tipo, larghezza, altezza };
    // Gli altri formati (webp, svg…) diventano PNG, che Word e LibreOffice leggono di sicuro.
    const scala = grande ? LARGA / larghezza : 1;
    const tela = document.createElement('canvas');
    tela.width = Math.round(larghezza * scala);
    tela.height = Math.round(altezza * scala);
    tela.getContext('2d')!.drawImage(im, 0, 0, tela.width, tela.height);
    const nuovo = tipo === 'jpeg' ? 'jpeg' : 'png';
    const pronto = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/' + nuovo, 0.92));
    return pronto && { dati: new Uint8Array(await pronto.arrayBuffer()), tipo: nuovo, larghezza, altezza };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
