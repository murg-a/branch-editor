// Prova 3: salvataggio. Si lancia con: npm run build && node scripts/prova-salvataggio.mjs
// A) browser SENZA salvataggio diretto (come Brave con l'opzione spenta): deve scaricare una copia.
// B) browser CON salvataggio diretto: deve scrivere sul file scelto (qui il file è simulato,
//    perché la finestra "Salva" del sistema non si può aprire in automatico).
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = pathToFileURL(resolve('dist/index.html')).href + '#prove';
const esempio = readFileSync('test/esempi/01-esempio-specifica.md', 'utf8');
const browser = await chromium.launch();
let tutto = true;
const verifica = (nome, ok, d = '') => {
  tutto &&= ok;
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${d ? '  — ' + d : ''}`);
};

// A) senza API
{
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    delete window.showSaveFilePicker;
    delete window.showOpenFilePicker;
  });
  const errori = [];
  page.on('pageerror', (e) => errori.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.editor-branch');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const testo = readFileSync(await dl.path(), 'utf8');
  verifica('Salva scarica una copia .md', dl.suggestedFilename().endsWith('.md'), dl.suggestedFilename());
  verifica('la copia scaricata è identica al file di partenza', testo === esempio);
  await page.waitForTimeout(100);
  verifica('senza salvataggio diretto un avviso spiega che si scarica una copia', (await page.textContent('.avvisi')).includes('scaricando una copia'));
  verifica('la testata dice “Copia scaricata”', (await page.textContent('.testata')).includes('Copia scaricata'));
  verifica('nessun errore', errori.length === 0, errori.join(' | '));
  // Riaprire con il metodo classico
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await fc.setFiles(resolve('test/rotti/15-ramo-senza-centro.md'));
  await page.waitForTimeout(200);
  verifica('Apri (metodo classico) legge il file e segnala le riparazioni', (await page.textContent('.avvisi')).includes('Riparato'));
  await ctx.close();
}

// B) con API (file simulato in memoria)
{
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.__scritto = [];
    const maniglia = {
      name: 'prova.md',
      getFile: async () => new File([window.__contenuto ?? ''], 'prova.md'),
      createWritable: async () => {
        let buf = '';
        return { write: async (t) => (buf += t), close: async () => window.__scritto.push(buf) };
      },
    };
    window.showSaveFilePicker = async () => maniglia;
    window.showOpenFilePicker = async () => [maniglia];
  });
  await page.goto(url);
  await page.waitForSelector('.editor-branch');
  verifica('prima di salvare la testata dice “Non salvato”', (await page.textContent('.testata')).includes('Non salvato'));
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(100);
  // Modifica e salva di nuovo con Ctrl+S: deve riscrivere lo stesso file senza chiedere.
  await page.click('.riga .centro');
  await page.keyboard.press('End');
  await page.keyboard.type(' Modifica.');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(100);
  const scritti = await page.evaluate(() => window.__scritto);
  verifica('Salva scrive direttamente sul file', scritti.length >= 2 && scritti[0] === esempio);
  verifica('Ctrl+S riscrive lo stesso file con la modifica', scritti[1]?.includes('Modifica.'));
  verifica('la testata dice “Salvato”', (await page.textContent('.testata')).includes('Salvato'));
  await page.keyboard.type(' Ancora.');
  verifica('subito dopo una modifica la testata dice “Modifiche non salvate”', (await page.textContent('.testata')).includes('Modifiche non salvate'));
  await page.waitForTimeout(1900);
  const auto = await page.evaluate(() => window.__scritto);
  verifica('salvataggio automatico: a battitura ferma il file si riscrive da solo', auto.length === 3 && auto[2].includes('Ancora.'));
  verifica('dopo il salvataggio automatico la testata torna a “Salvato”', (await page.textContent('.testata')).includes('Salvato') && !(await page.textContent('.testata')).includes('Modifiche'));
  // Spento dal menu, il file non si riscrive più da solo.
  await page.click('.titolo-documento');
  await page.click('.menu-documento button:has-text("Salvataggio automatico")');
  await page.keyboard.press('Escape');
  await page.click('.riga .centro');
  await page.keyboard.press('End');
  await page.keyboard.type(' Spento.');
  await page.waitForTimeout(1900);
  verifica('con il salvataggio automatico spento il file non si riscrive', (await page.evaluate(() => window.__scritto.length)) === 3 && (await page.textContent('.testata')).includes('Modifiche non salvate'));
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(100);
  // Documento grande: andata e ritorno
  await page.evaluate(() => window.__branchProva.documento200());
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(300);
  const grande = await page.evaluate(() => window.__scritto.at(-1));
  await page.evaluate((t) => (window.__contenuto = t), grande);
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(500);
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(300);
  const riscritto = await page.evaluate(() => window.__scritto.at(-1));
  verifica('200 pagine: salva, riapri, risalva = file identico', grande.length > 300000 && riscritto === grande, `${Math.round(grande.length / 1024)} KB`);
}
// C) copia nel browser: ripresa dopo la chiusura, Recenti, avviso alla chiusura
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    delete window.showSaveFilePicker;
    delete window.showOpenFilePicker;
  });
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForSelector('.editor-branch');
  await page.click('.riga .centro');
  await page.keyboard.press('End');
  await page.keyboard.type(' Scritto prima di chiudere.');
  await page.waitForTimeout(1200);
  await page.goto(url.replace('#prove', '#prove-riprendi'));
  await page.reload();
  await page.waitForSelector('.editor-branch');
  await page.waitForTimeout(500);
  verifica('riaprendo la pagina riprende il documento dalla copia nel browser', (await page.textContent('.editor-branch')).includes('Scritto prima di chiudere.'));
  // Nuovo documento: il precedente compare nei Recenti e si riapre da lì.
  await page.click('.titolo-documento');
  await page.click('.menu-documento button:has-text("Nuovo")');
  await page.click('.riga .centro');
  await page.keyboard.type('Secondo documento.');
  await page.waitForTimeout(1200);
  await page.click('.titolo-documento');
  const voci = await page.textContent('.menu-documento');
  verifica('il menu mostra i Recenti con il documento di prima', voci.includes('Recenti') && voci.includes('copia nel browser'));
  await page.click('.menu-documento .gruppo-menu ~ button >> nth=0');
  await page.waitForTimeout(300);
  verifica('dai Recenti si riapre il documento di prima', (await page.textContent('.editor-branch')).includes('Scritto prima di chiudere.'));
  await page.click('.titolo-documento');
  await page.click('.menu-documento .gruppo-menu ~ button >> nth=0');
  await page.waitForTimeout(300);
  verifica('e anche il secondo è lì', (await page.textContent('.editor-branch')).includes('Secondo documento.'));
  // Con un file aperto (copia scaricata) e modifiche non salvate, chiudere fa chiedere conferma.
  await page.keyboard.press('Control+s').catch(() => {});
  await page.waitForTimeout(200);
  await page.click('.riga .centro');
  await page.keyboard.type(' Altro.');
  let chiesto = false;
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => {
    chiesto ||= d.type() === 'beforeunload';
    d.accept();
  });
  await page.close({ runBeforeUnload: true });
  await new Promise((r) => setTimeout(r, 500));
  verifica('chiudendo con modifiche non salvate nel file il browser chiede conferma', chiesto);
  await ctx.close();
}

await browser.close();
process.exit(tutto ? 0 : 1);
