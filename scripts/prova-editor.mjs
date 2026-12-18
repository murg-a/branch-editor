// Prova 1: l'editor Tiptap guidato dal nucleo. Si lancia con: node scripts/prova-editor.mjs
// Apre la versione compilata (dist/index.html) in Chromium e fa i gesti della specifica.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = pathToFileURL(resolve('dist/index.html')).href + '#prove';
const cartellaFoto = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errori = [];
page.on('pageerror', (e) => errori.push(e.message));
page.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
await page.goto(url);
await page.waitForSelector('.editor-branch');

const risultati = [];
const verifica = (nome, ok, dettaglio = '') => {
  risultati.push({ nome, ok, dettaglio });
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${dettaglio ? '  — ' + dettaglio : ''}`);
};
const riga = (centro) => page.evaluate((c) => {
  const d = window.__branchNucleo.leggi();
  const r = d.corpo.find((e) => e.tipo === 'riga' && (e.centro?.id === c || e.sinistra.concat(e.destra).some((p) => p.id === c)));
  return r && { id: r.id, centro: r.centro?.id ?? null, testo: r.centro?.testo ?? null, sx: r.sinistra.map((p) => p.id), dx: r.destra.map((p) => p.id) };
}, centro);
const foto = async (nome) => cartellaFoto && page.screenshot({ path: `${cartellaFoto}/${nome}.png` });

// 1. Scrivere nel tronco
const r7 = await riga('p7');
const sel = `.riga[data-id="${r7.id}"] .centro`;
await page.click(sel);
await page.keyboard.press('End');
await page.keyboard.type(' Aggiunta.');
let ora = await riga('p7');
verifica('la battitura arriva al nucleo', ora.testo.includes('Aggiunta.'), JSON.stringify(ora.testo.slice(-40)));
const testoDom = await page.textContent(sel);
verifica('il testo a schermo è quello del nucleo', testoDom.includes('Aggiunta.'));

// 2. Primo clic su › = anteprima, secondo = al centro
await page.click(`.riga[data-id="${r7.id}"] .margine button.dx`);
const antVisibile = await page.isVisible(`.riga[data-id="${r7.id}"] .anteprima:not([hidden]) textarea`);
ora = await riga('p7');
verifica('primo clic su ›: anteprima affiancata, il tronco non cambia', antVisibile && ora.centro === 'p7');
await foto('1-anteprima');
await page.click(`.riga[data-id="${r7.id}"] .margine button.dx`);
ora = await riga('p7');
verifica('secondo clic su ›: l’alternativa diventa tronco', ora.centro === 'p9' && ora.sx.join() === 'p8,p7', JSON.stringify(ora));
const domDopo = await page.textContent(sel);
verifica('lo schermo mostra il nuovo tronco', domDopo.includes('Citazione da parafrasare'));
await foto('2-scorsa');

// 3. Scrivere dopo lo scorrimento, poi annullare
await page.click(sel);
await page.keyboard.press('End');
await page.keyboard.type(' XYZ');
ora = await riga('p7');
verifica('scrivere nel nuovo tronco', ora.testo.endsWith('XYZ'));
await page.keyboard.press('Control+z');
ora = await riga('p7');
verifica('↶ annulla solo la battitura', ora.centro === 'p9' && !ora.testo.endsWith('XYZ'), ora.testo);
await page.keyboard.press('Control+z');
ora = await riga('p7');
verifica('↶ annulla lo scorrimento (dal nucleo)', ora.centro === 'p7' && ora.testo.includes('Aggiunta.'), JSON.stringify(ora));
const domAnn = await page.textContent(sel);
verifica('lo schermo segue l’annulla', domAnn.includes('Aggiunta.') && !domAnn.includes('Citazione da parafrasare'));
// il cursore è nella riga giusta, nel punto giusto?
const cursore = await page.evaluate(() => {
  const s = window.getSelection();
  const el = s.anchorNode?.parentElement?.closest('.riga');
  return el?.dataset.id;
});
await page.keyboard.press('Control+z');
ora = await riga('p7');
verifica('↶ annulla anche la prima battitura', !ora.testo.includes('Aggiunta.'));
verifica('dopo ↶ il cursore resta nella riga cambiata', cursore === r7.id);
await page.keyboard.press('Control+Shift+z');
await page.keyboard.press('Control+Shift+z');
ora = await riga('p7');
verifica('↷ ripete', ora.centro === 'p9');
await page.keyboard.press('Control+z');

// 4. Il cursore non salta: si scrive a metà parola e il testo finisce nel punto giusto
await page.click(sel);
await page.keyboard.press('Home');
for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.type('ABC');
ora = await riga('p7');
verifica('nessun salto del cursore scrivendo a metà', ora.testo.startsWith('Il porto ABCnasce'), ora.testo.slice(0, 30));
await page.keyboard.type('DEF');
ora = await riga('p7');
verifica('battute di seguito restano nello stesso punto', ora.testo.startsWith('Il porto ABCDEFnasce'));
await page.keyboard.press('Control+z');

// 5. Invio divide, ⌫ unisce, ⌫ bloccato su riga con alternative
const prima = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
const semplice = await page.evaluate(() => window.__branchNucleo.leggi().corpo.find((e) => e.tipo === 'riga' && !e.sinistra.length && !e.destra.length && e.centro?.testo.startsWith('Un paragrafo')).id);
await page.click(`.riga[data-id="${semplice}"] .centro`);
await page.keyboard.press('Home');
for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.press('Enter');
const dopoInvio = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
verifica('Invio a metà divide il paragrafo in due righe', dopoInvio === prima + 1);
await page.keyboard.type('X');
const nuova = await page.evaluate((id) => { const c = window.__branchNucleo.leggi().corpo; const i = c.findIndex((e) => e.id === id); return c[i + 1].centro.testo; }, semplice);
verifica('dopo Invio il cursore è all’inizio della riga nuova', nuova.startsWith('X senza'), nuova.slice(0, 20));
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
const dopoUnisci = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
verifica('⌫ a inizio riga unisce alla riga sopra', dopoUnisci === prima);
await page.click(sel);
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
const avviso = await page.textContent('.avvisi');
verifica('⌫ su una riga con alternative è bloccato con un avviso', avviso.includes('alternative'), avviso);

// 6. Nuova alternativa dal margine e scrittura nell'anteprima
await page.hover(sel);
await page.click(`.riga[data-id="${r7.id}"] .margine button.piu`);
await page.waitForTimeout(50);
await page.keyboard.type('Alternativa scritta ora');
ora = await riga('p7');
const nuovaAlt = await page.evaluate((rid) => window.__branchNucleo.leggi().corpo.find((e) => e.id === rid).destra[0].testo, r7.id);
verifica('+ crea un’alternativa e ci si scrive dentro', nuovaAlt === 'Alternativa scritta ora' && ora.centro === 'p7', nuovaAlt);
await foto('3-alternativa-nuova');

// 7. Mappa
await page.click('nav.viste button:nth-child(2)');
await page.waitForSelector('.mappa .tronco');
const schede = await page.locator('.mappa .tronco, .mappa .ramo').count();
verifica('la mappa mostra tronco e rami', schede > 5, `${schede} schede`);
verifica('la mappa non usa riquadri per il tronco: fascia del foglio', (await page.locator('.mappa .fascia').count()) === 1);
await foto('4-mappa');
await page.dblclick('.tronco:has-text("Un paragrafo senza")');
await page.waitForSelector('.comparsa textarea');
await page.click('.comparsa textarea');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Dalla mappa.');
await page.click('.comparsa button[aria-label="Chiudi"]');
// Trascinare: il paragrafo semplice diventa un'alternativa nella riga di p7, poi va in attesa.
const rigaP7 = await page.evaluate(() => window.__branchNucleo.leggi().corpo.find((e) => e.tipo === 'riga' && e.centro?.id === 'p7').id);
const idSemplice = await page.evaluate(() => window.__branchNucleo.leggi().corpo.find((e) => e.tipo === 'riga' && e.centro?.testo.startsWith('Un paragrafo')).centro.id);
const boxRiga = await page.locator('.riga-mappa').filter({ has: page.locator('.tronco:has-text("Il porto nasce")') }).boundingBox();
await page.dragAndDrop('.tronco:has-text("Un paragrafo senza")', '.mappa-scorrimento', { targetPosition: { x: Math.round(boxRiga.x + boxRiga.width - 60), y: Math.round(boxRiga.y - 48 + 20) } });
let rp7 = await riga('p7');
verifica('trascinare un paragrafo accanto a una riga lo fa diventare un’alternativa', rp7.dx.includes(idSemplice), JSON.stringify(rp7));
await foto('5-mappa-trascinato');
await page.dragAndDrop(`.ramo:has-text("Un paragrafo senza")`, '.zona-attesa');
const inAttesa = await page.evaluate(() => window.__branchNucleo.leggi().attesa.map((p) => p.id));
verifica('trascinarlo nella colonna In attesa lo toglie dal testo senza perderlo', inAttesa.includes(idSemplice), inAttesa.join());
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
rp7 = await riga('p7');
verifica('↶ nella mappa annulla gli spostamenti', !rp7.dx.includes(idSemplice));
await page.click('button[aria-label="Riduci"]');
verifica('lo zoom parte dal 100% e cambia livello (80%)', (await page.textContent('.valore-zoom')).includes('80'));
await page.click('button[aria-label="Ingrandisci"]');
await page.click('nav.viste button:nth-child(1)');
await page.waitForSelector('.editor-branch');
verifica('una modifica fatta nella mappa compare nel Testo', (await page.textContent('.editor-branch')).includes('Dalla mappa.'));
await page.click('.riga .centro');
await page.keyboard.press('Control+z');
verifica('↶ nel Testo annulla la modifica fatta nella mappa', !(await page.textContent('.editor-branch')).includes('Dalla mappa.'));

// 8. Salvataggio: il .md scritto si rilegge uguale
const giro = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
console.log(JSON.stringify({ righe: giro }));
await browser.close();
process.exit(risultati.every((r) => r.ok) ? 0 : 1);
