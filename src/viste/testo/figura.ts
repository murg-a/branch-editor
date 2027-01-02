// Vista Testo · la figura: il disegno di un'immagine nel foglio (e nell'alternativa aperta accanto).
// Il disegno non fa parte del testo che si scrive: nel testo c'è la didascalia. Se il file non si
// trova lo si dice al suo posto, con il modo per rimediare.

import { stato } from '../../servizi/immagini';

export interface AzioniFigura {
  /** Clic sull'immagine: si va a scrivere la didascalia. */
  scrivi?(): void;
  cambia?(): void;
  togli?(): void;
  /** Indica il file che manca. */
  trova(): void;
  /** Indica la cartella del documento; null se questo browser (o questo documento) non può. */
  cartella(): (() => void) | null;
}

const AZIONI = new WeakMap<HTMLElement, AzioniFigura>();

export function creaFigura(azioni: AzioniFigura): HTMLElement {
  const el = document.createElement('div');
  el.className = 'figura';
  el.contentEditable = 'false';
  AZIONI.set(el, azioni);
  return el;
}

/** Disegna (o ridisegna, se qualcosa è cambiato) l'immagine con questo indirizzo; null = nessuna. */
export function disegnaFigura(el: HTMLElement, src: string | null): void {
  el.hidden = src === null;
  if (src === null) {
    if (el.childNodes.length) el.replaceChildren();
    delete el.dataset.src;
    delete el.dataset.firma;
    return;
  }
  const az = AZIONI.get(el)!;
  const s = stato(src);
  const cartella = s.come === 'manca' ? az.cartella() : null;
  const firma = s.come === 'pronta' ? 'p' + s.url : s.come + (cartella ? 'c' : '');
  if (el.dataset.src === src && el.dataset.firma === firma) return;
  el.dataset.src = src;
  el.dataset.firma = firma;
  el.classList.toggle('manca', s.come === 'manca');
  if (s.come === 'carico') return void el.replaceChildren();
  if (s.come === 'manca') {
    const t = document.createElement('p');
    t.className = 'figura-manca';
    t.textContent = `Immagine non trovata: ${s.percorso}`;
    const b = document.createElement('div');
    b.className = 'figura-rimedi';
    b.append(pulsante('Scegli il file…', 'Indica dove sta questa immagine', () => az.trova()));
    if (cartella) b.append(pulsante('Scegli la cartella del documento…', 'Le immagini stanno in una cartella accanto al documento: indicandola si trovano tutte', cartella));
    if (az.togli) b.append(pulsante('Togli', 'Toglie l’immagine dal testo', () => az.togli!()));
    el.replaceChildren(t, b);
    return;
  }
  const im = document.createElement('img');
  im.src = s.url;
  im.alt = '';
  im.draggable = false;
  // Un indirizzo di rete che non risponde: si dice, invece di lasciare un buco.
  im.onerror = () => {
    const t = document.createElement('p');
    t.className = 'figura-manca';
    t.textContent = `Immagine non raggiungibile: ${src}`;
    el.classList.add('manca');
    im.replaceWith(t);
  };
  if (az.scrivi) im.onclick = () => az.scrivi!();
  const figli: HTMLElement[] = [im];
  if (az.cambia && az.togli) {
    const b = document.createElement('div');
    b.className = 'figura-azioni';
    b.append(pulsante('Cambia…', 'Metti un’altra immagine al posto di questa', () => az.cambia!()), pulsante('Togli', 'Toglie l’immagine dal testo (Ctrl+Z per riaverla)', () => az.togli!()));
    figli.push(b);
  }
  el.replaceChildren(...figli);
}

/** Qualche immagine è arrivata, o manca: si ridisegnano quelle del foglio. */
export function ridisegnaFigure(dentro: HTMLElement): void {
  for (const el of dentro.querySelectorAll<HTMLElement>('.figura[data-src]')) disegnaFigura(el, el.dataset.src!);
}

/** La persona sceglie uno o più file immagine dal computer. */
export function scegliFile(piu: boolean): Promise<File[]> {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.multiple = piu;
    i.onchange = () => ok([...(i.files ?? [])]);
    i.oncancel = () => ok([]);
    i.click();
  });
}

function pulsante(testo: string, titolo: string, fa: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = testo;
  b.title = titolo;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    fa();
  });
  return b;
}
