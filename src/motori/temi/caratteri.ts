// Motori · Temi e caratteri: i file dei caratteri.
// Sono dentro l'app (nessun collegamento a Google Fonts): Branch funziona anche senza rete e
// il file unico che si apre con un doppio clic li porta con sé. Solo l'alfabeto latino.

import garamond400 from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2';
import garamond400i from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff2';
import garamond500 from '@fontsource/eb-garamond/files/eb-garamond-latin-500-normal.woff2';
import garamond600 from '@fontsource/eb-garamond/files/eb-garamond-latin-600-normal.woff2';
import garamond600i from '@fontsource/eb-garamond/files/eb-garamond-latin-600-italic.woff2';
import grotesk400 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-400-normal.woff2';
import grotesk400i from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-400-italic.woff2';
import grotesk500 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-500-normal.woff2';
import grotesk600 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff2';
import grotesk700 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff2';
import martian400 from '@fontsource/martian-mono/files/martian-mono-latin-400-normal.woff2';

const FILE: [famiglia: string, peso: string, stile: string, url: string][] = [
  ['EB Garamond', '400', 'normal', garamond400],
  ['EB Garamond', '400', 'italic', garamond400i],
  ['EB Garamond', '500', 'normal', garamond500],
  ['EB Garamond', '600 700', 'normal', garamond600],
  ['EB Garamond', '500 700', 'italic', garamond600i],
  ['Schibsted Grotesk', '400', 'normal', grotesk400],
  ['Schibsted Grotesk', '400 700', 'italic', grotesk400i],
  ['Schibsted Grotesk', '500', 'normal', grotesk500],
  ['Schibsted Grotesk', '600', 'normal', grotesk600],
  ['Schibsted Grotesk', '700', 'normal', grotesk700],
  ['Martian Mono', '400', 'normal', martian400],
];

/** Il CSS con le @font-face, da mettere una volta nella pagina. */
export const CSS_CARATTERI = FILE.map(
  ([f, peso, stile, url]) => `@font-face{font-family:'${f}';font-weight:${peso};font-style:${stile};font-display:block;src:url(${url}) format('woff2')}`,
).join('\n');
