// Fase 2 · pezzo 1: cerca e sostituisci (Ctrl+F, Ctrl+H) nel Testo e nella Mappa.
// Si lancia con: npm run build && node scripts/prova-ricerca.mjs [cartella-foto]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = pathToFileURL(resolve('dist/index.html')).href + '#prove';
const cartellaFoto = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errori = [];
page.on('pageerror', (e) => errori.push(e.message));
page.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
await page.goto(url);
await page.waitForSelector('.editor-branch');
let tutto = true;
const verifica = (nome, ok, d = '') => {
  tutto &&= ok;
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${d ? '  — ' + d : ''}`);
};
const foto = async (nome) => cartellaFoto && page.screenshot({ path: `${cartellaFoto}/${nome}.png` });
const pausa = (ms = 150) => page.waitForTimeout(ms);
const testoFile = () => page.evaluate(() => window.__branchNucleo.leggi());

// 0. Il testo in cui si cerca è proprio quello che si vede nel foglio (per tutti i file d'esempio).
let diversi = [];
for (const f of readdirSync('test/esempi').filter((x) => x.endsWith('.md'))) {
  await page.evaluate((t) => window.__branchProva.carica(t), readFileSync(`test/esempi/${f}`, 'utf8'));
  await pausa(100);
  const d = await page.evaluate(() => {
    const ed = window.__branchEditor;
    const out = [];
    ed.state.doc.forEach((n) => out.push({ id: n.attrs.id, testo: n.textContent }));
    return out;
  });
  const visti = await page.evaluate(() => window.__branchVisibile());
  for (const x of d) if (visti[x.id] !== undefined && visti[x.id] !== x.testo) diversi.push(`${f}: «${x.testo.slice(0, 40)}» ≠ «${visti[x.id].slice(0, 40)}»`);
}
verifica('la ricerca legge il testo come lo mostra il foglio (14 file d’esempio)', diversi.length === 0, diversi.slice(0, 3).join(' | '));

const md = `# Il mare

Il mare d'inverno è *grigio* e il mare non finisce.

<!-- ramo id=pa lato=sinistra
Un mare calmo, quasi un lago.
-->

<!-- centro id=pc -->
Il porto guarda lontano.

<!-- ramo id=pb lato=destra
Vento forte.
-->

<!-- ramo id=pd lato=destra
Onde alte sul mare in tempesta.
-->

# Altro

Un paragrafo senza la parola.

Ancora il mare, alla fine.

<!-- attesa id=pz
Appunto sul mare da riprendere.
-->
`;
await page.evaluate((t) => window.__branchProva.carica(t), md);
await pausa(300);

// 1. Ctrl+F apre la ricerca; si scrive e il foglio evidenzia.
await page.click('.editor-branch');
await page.keyboard.press('Control+f');
await pausa();
verifica('Ctrl+F apre il riquadro e mette il cursore nel campo', await page.evaluate(() => document.activeElement?.classList.contains('ricerca-campo')));
await page.keyboard.type('mare');
await pausa(300);
const contatore = await page.textContent('.ricerca-contatore');
verifica('contatore «1 di 4» (solo testo principale: titolo + 3 nel testo)', contatore === '1 di 4', contatore);
const segni = await page.$$eval('.editor-branch .trovato', (e) => e.length);
verifica('nel foglio i 4 punti sono evidenziati', segni === 4, String(segni));
verifica('il primo è quello di adesso', (await page.$$eval('.editor-branch .trovato.attuale', (e) => e.map((x) => x.textContent))).join() === 'mare');
const nota = await page.textContent('.ricerca-nota').catch(() => '');
verifica('avvisa che ce ne sono altri nelle alternative o In attesa', /Altri 3/.test(nota), nota);
await foto('1-cerca');

// 2. Invio va al seguente; Maiusc+Invio torna indietro.
await page.keyboard.press('Enter');
await page.keyboard.press('Enter');
await pausa();
verifica('Invio va avanti (3 di 4)', (await page.textContent('.ricerca-contatore')) === '3 di 4');
await page.keyboard.press('Shift+Enter');
await pausa();
verifica('Maiusc+Invio torna indietro (2 di 4)', (await page.textContent('.ricerca-contatore')) === '2 di 4');
const sel = await page.evaluate(() => { const s = window.__branchEditor.state.selection; return window.__branchEditor.state.doc.textBetween(s.from, s.to); });
verifica('il punto trovato è anche selezionato nel foglio', sel.toLowerCase() === 'mare', sel);

// 3. Con le alternative: il risultato in un'alternativa la apre accanto, senza cambiare il centro.
await page.click('.segmento.ambito:has-text("Con alternative")');
await pausa(300);
verifica('con le alternative: 6 risultati', (await page.textContent('.ricerca-contatore')) === '1 di 6');
const centroPrima = (await testoFile()).corpo[2].centro.testo;
await page.click('.ricerca-elenco button:has-text("Onde alte")');
await pausa(300);
const ant = await page.$$eval('.anteprima:not([hidden])', (a) => a.map((x) => x.querySelector('textarea').value));
verifica('l’alternativa di destra lontana (2ª) si apre accanto', ant.length === 1 && ant[0].startsWith('Onde alte'), JSON.stringify(ant));
verifica('il segno è nell’alternativa', (await page.$$eval('.segni-anteprima mark.attuale', (m) => m.map((x) => x.textContent))).join() === 'mare');
verifica('il centro non cambia', (await testoFile()).corpo[2].centro.testo === centroPrima);
await foto('2-alternativa');
// Risultato precedente: nell'alternativa di sinistra.
await page.click('.ricerca-elenco button:has-text("Un mare calmo")');
await pausa(300);
const ant2 = await page.$$eval('.anteprima:not([hidden]) textarea', (a) => a.map((x) => x.value));
verifica('poi quella di sinistra', ant2[0]?.startsWith('Un mare calmo'), JSON.stringify(ant2));

// 4. Sostituisci: uno, poi tutti; Ctrl+Z annulla tutto in un colpo.
await page.click('.segmento.ambito:has-text("Testo")');
await pausa(200);
await page.keyboard.press('Control+h');
await pausa();
verifica('Ctrl+H apre la sostituzione', await page.isVisible('input[aria-label="Testo che prende il posto"]'));
await page.fill('input[aria-label="Testo che prende il posto"]', 'lago');
await page.click('button:has-text("Questo")');
await pausa(400);
let d = await testoFile();
verifica('«Questo» sostituisce solo il primo (il titolo)', d.corpo[0].testo === '# Il lago' && d.corpo[1].centro.testo.includes('Il mare'), d.corpo[0].testo);
verifica('e passa al seguente (1 di 3)', (await page.textContent('.ricerca-contatore')) === '1 di 3');
await page.click('button:has-text("Tutti")');
await pausa(400);
d = await testoFile();
const testi = JSON.stringify(d);
verifica('«Tutti» sostituisce il resto del testo principale', d.corpo[1].centro.testo === "Il lago d'inverno è *grigio* e il lago non finisce." && d.corpo[5].centro.testo.includes('il lago'));
verifica('ma non tocca alternative e In attesa', testi.includes('Un mare calmo') && testi.includes('Appunto sul mare'));
verifica('il contatore dice «nessuno»', (await page.textContent('.ricerca-contatore')) === 'nessuno');
await page.keyboard.press('Escape');
await pausa();
verifica('Esc chiude e torna al foglio', !(await page.isVisible('.ricerca')) && (await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror'))));
verifica('chiusa la ricerca, i segni spariscono', (await page.$$eval('.editor-branch .trovato', (e) => e.length)) === 0);
await page.keyboard.press('Control+z');
await pausa(300);
d = await testoFile();
verifica('un Ctrl+Z annulla «Tutti» in un colpo', d.corpo[1].centro.testo.includes('Il mare') && d.corpo[5].centro.testo.includes('il mare') && d.corpo[0].testo === '# Il lago');

// 5. Una parola selezionata diventa la parola da cercare.
await page.evaluate(() => {
  const ed = window.__branchEditor;
  let p = -1;
  ed.state.doc.forEach((n, off) => { if (p < 0 && n.textContent.includes('porto')) p = off + 1 + n.textContent.indexOf('porto'); });
  ed.commands.setTextSelection({ from: p, to: p + 5 });
  ed.commands.focus();
});
await page.keyboard.press('Control+f');
await pausa(300);
verifica('la parola selezionata va nel campo', (await page.inputValue('.ricerca-campo')) === 'porto');

// 6. Mappa: le schede che non c'entrano si attenuano; In attesa compare con «Tutto».
await page.fill('.ricerca-campo', 'mare');
await page.click('.segmento.ambito:has-text("Tutto")');
await pausa(300);
await page.keyboard.press('Control+2');
await page.waitForSelector('.mappa-scorrimento');
await pausa(400);
const mappa = await page.evaluate(() => ({
  attenuati: document.querySelectorAll('.mappa .attenuato').length,
  trovati: [...document.querySelectorAll('.mappa .trovato')].map((x) => x.getAttribute('data-pid')),
}));
verifica('nella Mappa i paragrafi trovati restano accesi, gli altri attenuati', mappa.attenuati >= 3 && mappa.trovati.includes('pa') && mappa.trovati.includes('pd') && mappa.trovati.includes('pz') && !mappa.trovati.includes('pb'), JSON.stringify(mappa));
await page.click('.ricerca-elenco li:last-child button');
await pausa(400);
verifica('il risultato In attesa diventa la scheda scelta', await page.evaluate(() => document.querySelector('[data-pid="pz"]')?.classList.contains('scelto')));
await foto('3-mappa');
await page.click('.ricerca-elenco button:has-text("Onde alte")');
await pausa(500);
const vis = await page.evaluate(() => {
  const r = document.querySelector('[data-pid="pd"]').getBoundingClientRect();
  const a = document.querySelector('.mappa-area').getBoundingClientRect();
  return r.left >= a.left - 1 && r.right <= a.right + 1;
});
verifica('un’alternativa lontana trovata si porta in vista nella Mappa', vis);
await page.keyboard.press('Escape');
await pausa();
verifica('chiusa la ricerca, la Mappa torna normale', (await page.$$eval('.mappa .attenuato', (e) => e.length)) === 0);

// 7. Telefono: il riquadro sta nello schermo.
await page.setViewportSize({ width: 390, height: 800 });
await page.keyboard.press('Control+1');
await pausa(300);
await page.keyboard.press('Control+f');
await pausa(300);
const box = await page.evaluate(() => { const r = document.querySelector('.ricerca').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
verifica('sul telefono il riquadro entra nello schermo', box);
await foto('4-telefono');

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove della ricerca sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
