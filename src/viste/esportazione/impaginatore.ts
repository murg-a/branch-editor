// L'impaginatore: Paged.js (MIT), che divide la pagina in pagine secondo le regole @page del CSS.
// Il file del pacchetto non è fra quelli che il pacchetto espone: per questo il percorso è
// scritto per intero.
import codice from '../../../node_modules/pagedjs/dist/paged.polyfill.min.js?raw';

// Correzione di un errore di Paged.js 0.5.0: quando il testo prima del punto di taglio è un
// altro pezzo di testo (non un elemento), cercava il suo data-ref e si fermava con
// «Cannot read properties of undefined (reading 'ref')». Così passa alla ricerca per testo.
const PRIMA = 'if(e.previousSibling){let n=t.querySelector(`[data-ref=\'${e.previousSibling.dataset.ref}\']`)';
const DOPO = 'if(e.previousSibling&&e.previousSibling.dataset&&e.previousSibling.dataset.ref){let n=t.querySelector(`[data-ref=\'${e.previousSibling.dataset.ref}\']`)';

// Stesso errore quando, per non staccare un titolo dal testo che segue, risale a un pezzo di
// testo: «reading 'splitFrom'».
const PRIMA2 = 'let e=$(c,a,!0);!e||e.dataset.splitFrom?u=!1:(m=c,c=e)';
const DOPO2 = 'let e=$(c,a,!0);!e||!e.dataset||e.dataset.splitFrom?u=!1:(m=c,c=e)';

let pronto: string | null = null;

/**
 * Il codice corretto, fatto la prima volta che serve (farlo subito lascerebbe nel file unico
 * tre copie di Paged.js: il minificatore calcola le sostituzioni in anticipo).
 */
export function impaginatore(): string {
  if (pronto === null) pronto = correggi(codice);
  return pronto;
}

// Il codice passa per un solo punto (qui): se comparisse più volte, il minificatore lo
// ricopierebbe per intero a ogni uso.
function correggi(c: string): string {
  const parti = c.split(PRIMA);
  const fuori = parti.join(DOPO).split(PRIMA2);
  if (parti.length !== 2 || fuori.length !== 2) console.warn('Impaginatore: le correzioni di Paged.js non si applicano (versione cambiata?)');
  return fuori.join(DOPO2);
}
