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
await page.hover(`.riga[data-id="${r7.id}"]`);
await page.click(`.riga[data-id="${r7.id}"] .azioni-riga button.piu`);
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

// 9. Scrittura completa (pezzo 3)
await page.evaluate(() => window.__branchProva.carica('# Capitolo\n\nPrimo paragrafo da formattare.\n\nSecondo.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'));
await page.waitForTimeout(200);
const centri = () => page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => (e.tipo === 'titolo' ? e.testo : e.centro ? `${e.centro.tipo}:${e.centro.testo}` : '∅')));
// Seleziono "Primo" con il doppio clic: compare la barra di formattazione.
await page.click('.riga .centro >> text=Primo');
await page.keyboard.press('Home');
await page.keyboard.press('Shift+Control+ArrowRight');
await page.waitForTimeout(100);
verifica('selezionando del testo compare la barra di formattazione', await page.isVisible('.barra-formato'));
await foto('9-barra-formato');
await page.click('.barra-formato .pulsante-formato.bold');
let c = await centri();
verifica('G mette il grassetto (nel file **…**)', c[1].includes('**Primo**'), c[1]);
await page.keyboard.press('Control+i');
c = await centri();
verifica('Ctrl+I mette il corsivo', c[1].includes('***Primo***') || c[1].includes('**_Primo_**') || c[1].includes('***Primo***'), c[1]);
await page.click('.barra-formato .pulsante-formato.link');
await page.fill('.campo-link input', 'esempio.it');
await page.keyboard.press('Enter');
c = await centri();
verifica('il link si mette dalla barra e nel file è [testo](https://…)', /\[.*Primo.*\]\(https:\/\/esempio\.it\)/.test(c[1]), c[1]);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
c = await centri();
verifica('↶ toglie link, corsivo e grassetto uno alla volta', c[1] === 'testo:Primo paragrafo da formattare.', c[1]);
// Markdown digitato: "- " fa un elenco, Invio una voce nuova, Invio su voce vuota esce.
await page.click('.riga .centro >> text=Secondo.');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('- uno');
await page.keyboard.press('Enter');
await page.keyboard.type('due **forte**');
await page.keyboard.press('Enter');
await page.keyboard.press('Enter');
await page.keyboard.type('Dopo l’elenco.');
c = await centri();
const kEl = c.findIndex((x) => x.startsWith('testo:Secondo.'));
verifica('"- " dopo un paragrafo fa i punti di quel paragrafo; Invio fa una voce nuova', kEl > 0 && c[kEl] === 'testo:Secondo.\n- uno\n- due **forte**', c[kEl]);
verifica('Invio su una voce vuota esce dall’elenco', c[kEl + 1] === 'testo:Dopo l’elenco.', c[kEl + 1]);
verifica('le voci si vedono con il pallino, senza "- "', (await page.locator('.riga.blocco-elenco .segno-voce').count()) === 2 && !(await page.textContent('.riga.blocco-elenco .centro')).includes('- '));
await foto('9-elenco');
// "## " fa un titolo; Ctrl+Maiusc+7 rende l'elenco numerato.
await page.keyboard.press('Enter');
await page.keyboard.type('## Sezione nuova');
c = await centri();
verifica('"## " all’inizio fa un titolo di 2° livello', c.includes('## Sezione nuova'), c.join(' | '));
await page.click('.riga.blocco-elenco .centro');
await page.keyboard.press('Control+Shift+7');
c = await centri();
verifica('Ctrl+Maiusc+7 rende numerati i punti (la frase resta)', c.some((x) => x === 'testo:Secondo.\n1. uno\n2. due **forte**'), c.join(' | '));
// Titolo richiudibile.
await page.hover('h1.titolo');
await page.click('h1.titolo .piega');
const nascoste = await page.locator('.piegato').count();
verifica('il triangolo richiude la sezione (le righe restano nel documento)', nascoste >= 4 && (await centri()).length === c.length, String(nascoste));
await foto('9-titolo-chiuso');
await page.click('h1.titolo .piega');
verifica('e la riapre', (await page.locator('.piegato').count()) === 0);
// Incollare più paragrafi: un solo ↶.
await page.click('.riga .centro >> text=Primo paragrafo');
await page.keyboard.press('End');
const quante = (await centri()).length;
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.setData('text/plain', ' incollato.\n\n# Titolo incollato\n\nUltimo incollato.');
  document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
});
c = await centri();
verifica('incollare più paragrafi crea righe e titoli', c.length === quante + 2 && c.includes('# Titolo incollato') && c.some((x) => x === 'testo:Primo paragrafo da formattare. incollato.'), c.join(' | '));
await page.keyboard.press('Control+z');
verifica('un solo ↶ toglie tutto l’incollato', (await centri()).length === quante);
// Blocco di codice: "```" e Invio, poi si scrive in monospazio; Invio due volte in fondo esce.
await page.click('.riga .centro >> text=Dopo l’elenco.');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('```');
await page.keyboard.press('Enter');
await page.keyboard.type('let a = 1;');
await page.keyboard.press('Enter');
await page.keyboard.type('b(a)');
await page.keyboard.press('Enter');
await page.keyboard.press('Enter');
await page.keyboard.type('c()');
await page.keyboard.press('Control+Enter');
await page.keyboard.type('Testo dopo il codice.');
c = await centri();
const kCod = c.findIndex((x) => x.startsWith('codice:'));
verifica('"```" e Invio fanno un blocco di codice; Invio va sempre a capo, Ctrl+Invio esce', kCod > 0 && c[kCod] === 'codice:```\nlet a = 1;\nb(a)\n\nc()\n```' && c[kCod + 1] === 'testo:Testo dopo il codice.', JSON.stringify(c[kCod]));
const font = await page.evaluate(() => getComputedStyle(document.querySelector('.riga[data-tipo="codice"] .centro')).fontFamily);
verifica('il codice è in Martian Mono, senza ``` a schermo', font.includes('Martian') && !(await page.textContent('.riga[data-tipo="codice"] .centro')).includes('```'), font);
verifica('il codice ha i numeri di riga nel margine', (await page.locator('.riga[data-tipo="codice"] .numero-riga').allTextContents()).join() === '1,2,3,4');
await page.click('.riga[data-tipo="codice"] .centro');
// Seleziona tutte e due le righe del codice.
await page.evaluate(() => {
  const e = window.__branchEditor;
  e.state.doc.forEach((n, off) => n.attrs.blocco?.tipo === 'codice' && e.commands.setTextSelection({ from: off + 2, to: off + n.nodeSize - 2 }));
});
await page.keyboard.press('Tab');
c = await centri();
verifica('Tab rientra le righe selezionate di 2 spazi', c.includes('codice:```\n  let a = 1;\n  b(a)\n  \n  c()\n```'), JSON.stringify(c.find((x) => x.startsWith('codice'))));
verifica('si vedono le linee di rientro', (await page.locator('.riga[data-tipo="codice"] .rientro').count()) === 4);
await foto('9-codice-rientro');
await page.keyboard.press('Shift+Tab');
c = await centri();
verifica('Maiusc+Tab toglie il rientro', c.includes('codice:```\nlet a = 1;\nb(a)\n\nc()\n```'));
await page.click('.riga .centro >> text=Testo dopo il codice.');
await page.keyboard.press('Home');
await page.keyboard.press('Shift+End');
await page.click('.barra-formato .tipo-codice');
c = await centri();
verifica('il pulsante Codice della barra trasforma il paragrafo', c.includes('codice:```\nTesto dopo il codice.\n```'), c.join(' | '));
await foto('9-codice');

// ◇ sulla tabella, + fuori dal foglio.
const rigaTab = page.locator('.riga[data-tipo="tabella"]');
await rigaTab.hover();
verifica('la tabella ha il ◇ (si potrà trasformare)', await rigaTab.locator('.azioni-riga .trasforma').isVisible());
await rigaTab.locator('.azioni-riga .trasforma').click();
verifica('il ◇ dice che cosa si potrà fare e quando', (await page.textContent('.menu-trasforma')).includes('fase 3'));
await foto('9-trasforma');
await page.keyboard.press('Escape');
const bordo = await page.evaluate(() => document.querySelector('.foglio').getBoundingClientRect().right);
const piu = await page.evaluate(() => [...document.querySelectorAll('.azioni-riga .piu')].map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.left); }));
verifica('il + sta fuori dal bordo destro del foglio, allineato per tutte le righe', piu.every((x) => x > bordo && x === piu[0]), `${Math.round(bordo)} ${piu.join(',')}`);
// Zoom del foglio.
const largo = await page.evaluate(() => document.querySelector('.foglio').getBoundingClientRect().width);
await page.click('button[aria-label^="Aspetto"]');
await page.click('button[aria-label="Ingrandisci il foglio"]');
await page.click('button[aria-label="Ingrandisci il foglio"]');
const largo2 = await page.evaluate(() => document.querySelector('.foglio').getBoundingClientRect().width);
verifica('lo zoom del foglio lo allarga (120%)', Math.abs(largo2 / largo - 1.2) < 0.02, `${largo} → ${largo2}`);
await page.click('button[aria-label="Rimpicciolisci il foglio"]');
await page.click('button[aria-label="Rimpicciolisci il foglio"]');
await page.keyboard.press('Escape');

// 9b. Frase + punti: i punti si attaccano al paragrafo sopra (una riga sola).
await page.evaluate(() => window.__branchProva.carica('Prima riga.\n'));
await page.waitForTimeout(200);
await page.click('.riga .centro');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('I vantaggi sono:');
await page.keyboard.press('Enter');
await page.keyboard.type('- costo basso');
await page.keyboard.press('Enter');
await page.keyboard.type('meno rischi');
await page.keyboard.press('Enter');
await page.keyboard.press('Enter');
await page.keyboard.type('Paragrafo dopo.');
let fr = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => e.centro?.testo));
verifica('"- " dopo una frase attacca i punti al paragrafo: frase + punti = una riga', fr.length === 3 && fr[1] === 'I vantaggi sono:\n- costo basso\n- meno rischi' && fr[2] === 'Paragrafo dopo.', JSON.stringify(fr));
verifica('la frase non ha il pallino, i punti sì', (await page.locator('.riga.con-intro .segno-voce').count()) === 2);
await foto('9b-frase-e-punti');

// 9c. Clic destro: menu con formattazione e tipo, anche senza selezione.
await page.click('.riga .centro >> text=Paragrafo dopo.', { button: 'right' });
verifica('il clic destro apre il menu di formattazione', await page.isVisible('.menu-contestuale'));
await foto('9c-menu-destro');
await page.click('.menu-contestuale .voce:has-text("Grassetto")');
await page.keyboard.type('forte');
fr = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => e.centro?.testo));
verifica('Grassetto dal menu senza selezione: si scrive in grassetto', fr.some((t) => t?.includes('**forte**')), JSON.stringify(fr));
await page.click('.riga .centro >> text=Prima riga.', { button: 'right' });
await page.click('.menu-contestuale .voce:has-text("Titolo 2")');
fr = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => (e.tipo === 'titolo' ? e.testo : e.centro?.testo)));
verifica('Titolo 2 dal menu cambia il paragrafo', fr[0] === '## Prima riga.', fr[0]);

// 10. Ctrl+A e ⌫: sparisce il tronco, le alternative restano al loro posto con il centro vuoto.
await page.evaluate(() => window.__branchProva.carica('# Titolo\n\nUno.\n\n<!-- centro id=c1 -->\nDue.\n\n<!-- ramo id=a1 lato=destra\nAlternativa.\n-->\n\nTre.\n'));
await page.waitForTimeout(200);
await page.click('.riga .centro >> text=Uno.');
await page.keyboard.press('Control+a');
await page.keyboard.press('Backspace');
let dopoCanc = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => (e.tipo === 'titolo' ? 'T' : `${e.centro ? e.centro.testo : '∅'}|${e.destra.map((p) => p.testo).join()}`)));
verifica('Ctrl+A e ⌫ cancellano il tronco e lasciano i rami con il centro vuoto', !dopoCanc.join().includes('Uno.') && !dopoCanc.join().includes('Tre.') && dopoCanc.includes('∅|Alternativa.'), dopoCanc.join(' / '));
await page.keyboard.type('Nuovo inizio');
dopoCanc = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => (e.tipo === 'titolo' ? 'T' : e.centro?.testo ?? '∅')));
verifica('dopo si può scrivere subito', dopoCanc[0] === 'Nuovo inizio', dopoCanc.join(' / '));
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
dopoCanc = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
verifica('↶ riporta tutto', dopoCanc === 4, String(dopoCanc));
// Selezione da metà di un paragrafo a metà di un altro, poi si scrive sopra.
await page.click('.riga .centro >> text=Uno.');
await page.keyboard.press('End');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('Shift+ArrowDown');
await page.keyboard.type('X');
dopoCanc = await page.evaluate(() => window.__branchNucleo.leggi().corpo.map((e) => (e.tipo === 'titolo' ? 'T' : e.centro?.testo ?? '∅')));
verifica('scrivere sopra una selezione su due paragrafi li unisce', dopoCanc.some((t) => t.startsWith('UnoX')), dopoCanc.join(' / '));

// 8. Salvataggio: il .md scritto si rilegge uguale
const giro = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
console.log(JSON.stringify({ righe: giro }));
await browser.close();
process.exit(risultati.every((r) => r.ok) ? 0 : 1);
