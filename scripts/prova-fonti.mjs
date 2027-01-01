// Fase 2 · pezzo 3: fonti e bibliografia (scheda Fonti, citazioni composte nel foglio, DOI, .bib).
// Si lancia con: npm run build && node scripts/prova-fonti.mjs [cartella-foto]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = pathToFileURL(resolve('dist/index.html')).href + '#prove';
const cartellaFoto = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errori = [];
page.on('pageerror', (e) => errori.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/doi\.org|Failed to load resource/.test(m.text()) && errori.push(m.text()));
// doi.org finto: niente rete nelle prove.
await page.route('https://doi.org/**', (r) =>
  r.request().url().includes('10.9999/manca')
    ? r.fulfill({ status: 404, body: 'no' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ type: 'article-journal', title: 'Porti e commerci nel Seicento', 'container-title': 'Quaderni storici', author: [{ family: 'Neri', given: 'Pia' }], issued: { 'date-parts': [[2021]] }, volume: '56', page: '1-30', DOI: '10.1234/qs.2021' }) }),
);
await page.route('https://api.crossref.org/**', (r) => r.fulfill({ status: 404, body: 'no' }));
await page.goto(url);
await page.waitForSelector('.editor-branch');
let tutto = true;
const verifica = (nome, ok, d = '') => {
  tutto &&= ok;
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${d ? '  — ' + d : ''}`);
};
const foto = async (nome) => cartellaFoto && page.screenshot({ path: `${cartellaFoto}/${nome}.png` });
const pausa = (ms = 150) => page.waitForTimeout(ms);
const file = () => page.evaluate(() => window.__branchFile());
const composte = () => page.$$eval('.editor-branch .citazione', (e) => e.map((x) => x.dataset.testo));
const cursoreDopo = (testo) =>
  page.evaluate((t) => {
    const ed = window.__branchEditor;
    let p = -1;
    ed.state.doc.forEach((n, off) => {
      if (p < 0 && n.textContent.includes(t)) p = off + 1 + n.textContent.indexOf(t) + t.length;
    });
    ed.commands.setTextSelection(p);
    ed.commands.focus();
  }, testo);

const md = `---
title: "Porti"
references:
  - id: rossi2020
    type: book
    author: [ { family: Rossi, given: Maria } ]
    title: "Porti del Mediterraneo"
    issued: { date-parts: [ [2020] ] }
    publisher: Il Mulino
    publisher-place: Bologna
---

# Introduzione

Come scrive Rossi [@rossi2020, p. 12], il porto cresce.

Un secondo paragrafo senza citazioni.

Una citazione sbagliata [@nessuno2000].
`;
await page.evaluate((t) => window.__branchProva.carica(t), md);
await pausa(300);

// 1. Citazioni composte nel foglio.
verifica('la citazione si vede composta: (Rossi 2020, p. 12)', (await composte())[0] === '(Rossi 2020, p. 12)', JSON.stringify(await composte()));
verifica('una fonte che manca è segnata', await page.evaluate(() => document.querySelectorAll('.editor-branch .citazione.mancante').length === 1));
const larghezza = await page.evaluate(() => document.querySelector('.editor-branch .citazione').getBoundingClientRect().width);
verifica('nel foglio non si vede [@rossi2020, p. 12] ma il testo composto', larghezza > 40 && larghezza < 160, String(larghezza));

// 2. Scheda Fonti.
await page.keyboard.press('Control+Alt+b');
await pausa(300);
verifica('Ctrl+Alt+B apre la scheda Fonti', (await page.textContent('.pannello-destro .scheda-pannello[aria-selected="true"]')) === 'Fonti');
verifica('la fonte con ×1', (await page.textContent('.fonte .breve-fonte')).trim() === 'Rossi 2020' && (await page.textContent('.fonte .volte-fonte')) === '×1');
verifica('anteprima della bibliografia', (await page.textContent('.voci-bibliografia')).includes('Rossi, Maria. 2020. Porti del Mediterraneo. Bologna: Il Mulino.'));
verifica('segnala la citazione senza fonte', (await page.textContent('.fonti-mancanti')).includes('@nessuno2000'));
await foto('1-fonti');

// 3. Clic su una fonte: cita dove si scrive.
await cursoreDopo('Un secondo paragrafo');
await page.click('.fonte .corpo-fonte');
await pausa(300);
let f = await file();
verifica('clic sulla fonte: [@rossi2020] dove c’era il cursore', f.includes('Un secondo paragrafo [@rossi2020] senza'), f.split('\n').find((r) => r.startsWith('Un secondo')));
verifica('e il conteggio sale a ×2', (await page.textContent('.fonte .volte-fonte')) === '×2');

// 4. Aggiungere a mano.
await page.click('.aggiungi-fonte');
await page.click('.menu-fonti button:has-text("A mano")');
await page.selectOption('.modulo-fonte select', 'article-journal');
await page.fill('.modulo-fonte textarea', 'Bianchi, Luca\nVerdi, Anna');
await page.fill('.modulo-fonte label:has-text("Titolo") input', 'Navi e merci');
await page.fill('.modulo-fonte label:has-text("Anno") input', '2019');
await page.fill('.modulo-fonte label:has-text("Rivista") input', 'Rivista storica');
verifica('il codice si propone da solo (bianchi2019)', (await page.inputValue('.modulo-fonte label:has-text("Codice") input')) === 'bianchi2019');
await foto('2-modulo');
await page.click('.modulo-fonte button:has-text("Aggiungi")');
await pausa(300);
f = await file();
verifica('la fonte nuova è nell’intestazione del file', f.includes('  - id: bianchi2019\n    type: article-journal\n') && f.includes('    author: [ { family: Bianchi, given: Luca }, { family: Verdi, given: Anna } ]'), f.slice(0, 500));
verifica('e il resto dell’intestazione è com’era', f.startsWith('---\ntitle: "Porti"\nreferences:\n'));
// Accanto a una citazione: la si allunga.
await cursoreDopo('[@rossi2020, p. 12]');
await page.click('.fonte[data-codice="bianchi2019"] .corpo-fonte');
await pausa(300);
verifica('cliccata accanto a una citazione: [@rossi2020, p. 12; @bianchi2019]', (await file()).includes('[@rossi2020, p. 12; @bianchi2019]'));
verifica('nel foglio: (Rossi 2020, p. 12; Bianchi e Verdi 2019)', (await composte())[0] === '(Rossi 2020, p. 12; Bianchi e Verdi 2019)', JSON.stringify(await composte()));

// 5. Con il DOI (doi.org finto).
await page.click('.aggiungi-fonte');
await page.click('.menu-fonti button:has-text("DOI")');
await page.fill('.modulo-fonte input', 'https://doi.org/10.9999/manca');
await page.click('.modulo-fonte button:has-text("Cerca")');
await pausa(400);
verifica('DOI inesistente: lo dice', (await page.textContent('.modulo-fonte')).includes('non esiste'));
await page.fill('.modulo-fonte input', 'https://doi.org/10.1234/qs.2021');
await page.click('.modulo-fonte button:has-text("Cerca")');
await pausa(400);
verifica('DOI trovato: il modulo è già compilato', (await page.inputValue('.modulo-fonte label:has-text("Titolo") input')) === 'Porti e commerci nel Seicento' && (await page.inputValue('.modulo-fonte label:has-text("Codice") input')) === 'neri2021');
await page.click('.modulo-fonte button:has-text("Aggiungi")');
await pausa(300);
verifica('e si aggiunge', (await file()).includes('id: neri2021'));

// 6. Da un file .bib.
const cartella = mkdtempSync(resolve(tmpdir(), 'bib-'));
const bib = resolve(cartella, 'fonti.bib');
writeFileSync(bib, '@book{eco1980, author={Eco, Umberto}, title={Il nome della rosa}, publisher={Bompiani}, address={Milano}, year=1980}\n@book{rossi2020, author={Rossi, Maria}, title={Doppione}, year=2020}\n');
await page.click('.aggiungi-fonte');
const [scelta] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu-fonti button:has-text(".bib")')]);
await scelta.setFiles(bib);
await pausa(500);
const avviso = await page.textContent('.avvisi');
verifica('dal .bib: una fonte nuova, il doppione si salta', avviso.includes('Aggiunte una fonte (1 c’erano già'), avviso);
const elenco = await page.$$eval('.fonte .breve-fonte', (l) => l.map((x) => x.textContent.trim()));
verifica('elenco in ordine di autore', JSON.stringify(elenco) === JSON.stringify(['Bianchi e Verdi 2019', 'Eco 1980', 'Neri 2021', 'Rossi 2020']), JSON.stringify(elenco));
await foto('3-elenco');

// 7. Clic su una citazione nel foglio: la fonte nel pannello.
await page.click('.pannello-destro .scheda-pannello:has-text("Note")');
await pausa(200);
const punto = await page.evaluate(() => {
  const el = document.querySelector('.editor-branch .citazione');
  const r = el.getBoundingClientRect();
  for (let y = r.top - 16; y <= r.top + 4; y++) if (document.elementFromPoint(r.left + 20, y)?.closest('.citazione') === el) return { x: r.left + 20, y };
  return null;
});
if (punto) await page.mouse.click(punto.x, punto.y);
await pausa(400);
verifica('clic sulla citazione → scheda Fonti su quella fonte', (await page.textContent('.pannello-destro .scheda-pannello[aria-selected="true"]')) === 'Fonti' && (await page.evaluate(() => document.querySelector('.fonte.lampo')?.dataset.codice)) === 'rossi2020');

// 8. Modificare e togliere; Ctrl+Z.
await page.hover('.fonte[data-codice="eco1980"]');
await page.click('.fonte[data-codice="eco1980"] .modifica-fonte');
await page.fill('.modulo-fonte label:has-text("Titolo") input', 'Il nome della rosa (nuova edizione)');
await page.click('.modulo-fonte button:has-text("Salva")');
await pausa(300);
verifica('modificata', (await file()).includes('title: Il nome della rosa (nuova edizione)'));
await page.hover('.fonte[data-codice="eco1980"]');
await page.click('.fonte[data-codice="eco1980"] .modifica-fonte');
await page.click('.modulo-fonte button:has-text("Togli")');
await pausa(300);
verifica('tolta (non era citata: senza domande)', !(await file()).includes('eco1980'));
await page.click('.editor-branch .riga >> nth=0');
await page.keyboard.press('Control+z');
await pausa(300);
verifica('Ctrl+Z la rimette', (await file()).includes('eco1980'));

// 9. Frecce e ⌫ sulla citazione.
await cursoreDopo('Come scrive Rossi ');
const a0 = await page.evaluate(() => window.__branchEditor.state.selection.from);
await page.keyboard.press('ArrowRight');
const a1 = await page.evaluate(() => window.__branchEditor.state.selection.from);
verifica('→ salta la citazione in un colpo', a1 - a0 === '[@rossi2020, p. 12; @bianchi2019]'.length, String(a1 - a0));
await page.keyboard.press('Backspace');
await pausa(300);
verifica('⌫ la cancella intera', (await file()).includes('Come scrive Rossi , il porto'));
await page.keyboard.press('Control+z');
await pausa(300);

// 10. Struttura: la citazione com'è scritta.
await page.keyboard.press('Control+Alt+s');
await pausa(200);
const larghezzaS = await page.evaluate(() => document.querySelector('.editor-branch .citazione').getBoundingClientRect().width);
verifica('nella vista Struttura si vede [@rossi2020, …]', larghezzaS > 150, String(larghezzaS));
await page.keyboard.press('Control+Alt+s');

// 11. Salva e riapri: identico; le parole non contano le citazioni.
f = await file();
await page.evaluate((t) => window.__branchProva.carica(t), f);
await pausa(300);
verifica('salva e riapri: file identico', (await file()) === f);
verifica('le citazioni non contano come parole', (await page.textContent('.conteggio')).trim() === '15 parole', await page.textContent('.conteggio'));

// 12. Telefono.
await page.setViewportSize({ width: 390, height: 800 });
await pausa(300);
const dentro = await page.evaluate(() => { const r = document.querySelector('.pannello-destro')?.getBoundingClientRect(); return !!r && r.left >= 0 && r.right <= innerWidth + 1; });
verifica('sul telefono il pannello sta nello schermo', dentro);
await foto('4-telefono');

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove delle fonti sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
