// Fase 2 · pezzo 6: cronologia (versioni da sole, pannello, confronto, recupero, ripristino).
// Si lancia con: npm run build && node scripts/prova-cronologia.mjs [cartella-foto]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = pathToFileURL(resolve('dist/index.html')).href;
const cartellaFoto = process.argv[2];
const browser = await chromium.launch();
const contesto = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
const page = await contesto.newPage();
const errori = [];
page.on('pageerror', (e) => errori.push(e.message));
page.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
// Il salvataggio diretto aprirebbe una finestra del sistema: si prova quello scaricato.
await contesto.addInitScript(() => { delete window.showSaveFilePicker; });
await page.goto(url + '#prove');
await page.waitForSelector('.editor-branch');
let tutto = true;
const verifica = (nome, ok, d = '') => {
  tutto &&= !!ok;
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${d ? '  — ' + d : ''}`);
};
const foto = async (nome) => cartellaFoto && page.screenshot({ path: `${cartellaFoto}/${nome}.png` });
const pausa = (ms = 200) => page.waitForTimeout(ms);
const file = () => page.evaluate(() => window.__branchFile());
const versioni = () => page.evaluate(() => window.__branchCronologia.elenco(window.__branchCronologia.chiave()));
const carica = async (t) => { await page.evaluate((x) => window.__branchProva.carica(x), t); await pausa(300); };
const scriviInFondo = async (t) => { await page.click('.editor-branch'); await page.keyboard.press('Control+End'); await page.keyboard.type(t); };
const avviso = () => page.$$eval('.avviso', (l) => l.at(-1)?.textContent ?? '');

// 1. Le versioni si fanno da sole.
await carica('# Uno\n\nTesto di partenza.\n');
verifica('aprire un documento non fa versioni', (await versioni()).length === 0);
await scriviInFondo(' Ancora.');
await pausa(400);
let v = await versioni();
verifica('la prima modifica conserva com’era prima', v.length === 1 && v[0].motivo === 'apertura' && (await page.evaluate((id) => window.__branchCronologia.testo(id), v[0].id)) === '# Uno\n\nTesto di partenza.\n');
await pausa(900);
verifica('continuando a scrivere non se ne fa un’altra subito', (await versioni()).length === 1);
await page.evaluate(() => window.__branchCronologia.ogni(1000));
await pausa(300);
await scriviInFondo(' E poi.');
await pausa(1300);
v = await versioni();
verifica('passato il tempo, una versione automatica', v.length >= 2 && v.some((x) => x.motivo === 'automatica'), v.map((x) => x.motivo).join());
await page.evaluate(() => window.__branchCronologia.ogni(600000));
const quante = v.length;
await scriviInFondo(' Fine.');
await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
await pausa(400);
v = await versioni();
verifica('Ctrl+S ne conserva una', v.length === quante + 1 && v[0].motivo === 'salvata', v.map((x) => x.motivo).join());
await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
await pausa(400);
verifica('salvare di nuovo senza cambiare niente non la doppia', (await versioni()).length === quante + 1);

// 2. Il pannello.
await page.click('.titolo-documento');
await page.click('.menu-documento .voce:has-text("Cronologia delle versioni")');
await page.waitForSelector('.voce-versione[data-versione]');
verifica('dal menu si apre il pannello Cronologia, al posto di Fonti e Note', (await page.textContent('.pannello-destro .schede-pannello')).trim() === 'Cronologia');
verifica('tante voci quante versioni, sotto «Oggi»', (await page.$$('.voce-versione[data-versione]')).length === quante + 1 && (await page.textContent('.giorno-versioni')) === 'Oggi');
await page.click('.dai-nome');
await page.keyboard.type('Prima stesura');
await page.keyboard.press('Enter');
await pausa(400);
v = await versioni();
verifica('dare un nome ad adesso: la stella va all’ultima versione (il testo è lo stesso)', v.length === quante + 1 && v[0].nome === 'Prima stesura' && (await page.textContent('.nome-versione')) === 'Prima stesura');
await page.click('.riga-versione.con-nome .stella-versione');
await page.keyboard.type('Consegnata');
await page.keyboard.press('Enter');
await pausa(400);
verifica('il nome si cambia', (await versioni())[0].nome === 'Consegnata');
await page.click('.riga-versione.con-nome .stella-versione');
await page.click('.campo-nome button:has-text("Togli")');
await pausa(400);
verifica('e si toglie', (await versioni())[0].nome === undefined && (await page.$('.nome-versione')) === null);
await page.keyboard.press('Control+Alt+h');
await pausa();
verifica('Ctrl+Alt+H chiude il pannello', (await page.$('.pannello-destro')) === null);

// 3. Una versione di ieri a confronto con adesso.
const ieri = `---
title: Il porto
references:
  - id: rossi2020
    type: book
    title: Porti
    author: [{ family: Rossi, given: Maria }]
    issued: { date-parts: [[2020]] }
---

# Origini

Il porto nasce nel *Medioevo* come approdo riparato, con pochi moli in legno.[^n-a]

<!-- centro id=pc -->
La città cresce alle sue spalle, lungo la riva [@rossi2020, p. 12].

<!-- ramo id=pd lato=destra
I mercanti arrivano per primi.
-->

Questo paragrafo parlava della peste[^n-b] e poi è stato tolto.

## Le gru

- gru a mano
- gru a vapore

[^n-a]: La torre è del 1290.

[^n-b]: La peste del 1348.
`;
const oggi = ieri.replace('pochi moli in legno', 'due moli in pietra').replace(/<!-- ramo[^]*?-->\n\n/, '').replace(/Questo paragrafo[^\n]*\n\n/, '').replace('- gru a vapore', '- gru a vapore\n- gru elettriche').replace('del 1290', 'del 1310').replace(/\n\[\^n-b\][^\n]*\n/, '');
await carica(oggi);
await page.evaluate(async (t) => {
  const c = window.__branchCronologia;
  const g = 86400000;
  const r = (testo, fa, motivo, nome) => c.registra({ documento: c.chiave(), testo, parole: 10, motivo, nome, quando: Date.now() - fa });
  await r(t + '\nVecchissima uno.\n', 20 * g, 'salvata');
  await r(t + '\nVecchissima due.\n', 20 * g - 1000, 'salvata');
  await r(t + '\nCon nome.\n', 20 * g - 500, 'salvata', 'Tenuta');
  await r(t, g, 'salvata');
}, ieri);
v = await versioni();
verifica('oltre la settimana ne resta una al giorno, più quelle con un nome', v.length === 3 && v.filter((x) => x.nome).length === 1, v.map((x) => x.nome ?? x.motivo).join());
await page.keyboard.press('Control+Alt+h');
await pausa();
await page.click('.voce-versione[data-versione]');
await page.waitForSelector('.voce-confronto');
const giorni = await page.$$eval('.giorno-versioni', (l) => l.map((x) => x.textContent));
verifica('divise per giorno', giorni[0] === 'Ieri' && giorni.length === 2, giorni.join(' / '));
const tolti = await page.$$eval('.confronto del', (l) => l.map((x) => x.textContent));
const aggiunti = await page.$$eval('.confronto ins', (l) => l.map((x) => x.textContent));
verifica('barrato quello di allora, sottolineato quello di adesso', tolti.includes('pochi') && aggiunti.includes('due') && aggiunti.some((t) => t.includes('gru elettriche')) && tolti.join('').includes('I mercanti arrivano per primi.'), `${tolti.join('|').slice(0, 120)} · ${aggiunti.join('|').slice(0, 80)}`);
verifica('conta le differenze (4 nel testo, 2 nelle note)', (await page.textContent('.conta-differenze')) === '1 di 6', await page.textContent('.conta-differenze'));
verifica('il foglio sotto non si può toccare', await page.$eval('.scorrimento', (e) => e.inert));
await foto('1-differenze');
await page.click('[aria-label="Differenza seguente"]');
await pausa(500);
verifica('↓ va alla differenza dopo', (await page.textContent('.conta-differenze')) === '2 di 6' && (await page.$eval('.voce-confronto[data-qui]', (e) => e.textContent)).includes('La città cresce'));
await page.click('.segmento:has-text("Com’era")');
const comEra = await page.$eval('.foglio-confronto', (e) => e.innerText.replace(/\s+/g, ' ').trim());
verifica('«Com’era»: solo il testo di allora', comEra.includes('con pochi moli in legno.1') && comEra.includes('(Rossi 2020, p. 12)') && comEra.includes('parlava della peste2 e poi') && !comEra.includes('elettriche') && !comEra.includes('Recupera') && !comEra.includes('mercanti'), comEra.slice(0, 200));
await foto('2-com-era');
await page.click('.segmento:has-text("Differenze")');

// 4. Recuperare.
await page.click('.voce-confronto.cambiato >> nth=0 >> button:has-text("Recupera come alternativa")');
await pausa(300);
let f = await file();
verifica('un paragrafo torna come alternativa', /due moli in pietra\.\[\^n-a\]\n\n<!-- ramo id=\S+ lato=destra\nIl porto nasce nel \*Medioevo\* come approdo riparato, con pochi moli in legno/.test(f), await avviso());
verifica('e nel confronto lo si dice', (await page.textContent('.voce-confronto.cambiato')).includes('Il testo di allora è fra le alternative.'));
await page.click('.persa-confronto button:has-text("Recupera come alternativa")');
await pausa(300);
verifica('anche un’alternativa buttata via', (await file()).includes('I mercanti arrivano per primi.'));
await page.click('button:has-text("Rimetti al suo posto")');
await pausa(300);
f = await file();
verifica('un paragrafo tolto torna al suo posto, con la sua nota', f.indexOf('Questo paragrafo parlava') > f.indexOf('La città cresce') && f.indexOf('Questo paragrafo parlava') < f.indexOf('## Le gru') && f.includes('[^n-b]: La peste del 1348.'));
for (let k = 0; k < 3; k++) await page.keyboard.press('Control+z');
await pausa(300);
verifica('ognuno è un passo solo di Ctrl+Z', (await file()) === oggi);
await page.click('button:has-text("Metti In attesa")');
await pausa(300);
verifica('oppure va In attesa', /<!-- attesa id=\S+\nQuesto paragrafo parlava/.test(await file()));
await page.keyboard.press('Control+z');
await pausa(200);

// 5. Ripristinare tutta la versione.
const primaDelRipristino = (await versioni()).length;
await page.click('.ripristina-versione');
await pausa(500);
v = await versioni();
verifica('ripristina: il documento è quello di allora', (await file()) === ieri && (await page.$('.confronto')) === null, await avviso());
// (Uguale a com'era prima di recuperare, quindi basta la versione che c'è già.)
verifica('com’era prima è nella Cronologia', v.length >= primaDelRipristino && (await page.evaluate((id) => window.__branchCronologia.testo(id), v[0].id)) === oggi);
verifica('il foglio mostra il testo ripristinato', (await page.textContent('.editor-branch')).includes('pochi moli in legno'));
await page.click('.editor-branch');
await page.keyboard.press('Control+z');
await pausa(300);
verifica('Ctrl+Z torna a prima del ripristino', (await file()) === oggi && (await page.textContent('.editor-branch')).includes('due moli in pietra'));
await scriviInFondo(' Si scrive ancora.');
await pausa(200);
verifica('e si continua a scrivere', (await file()).includes('Si scrive ancora.'));

// 6. Uscire dal confronto.
await page.click('.voce-versione[data-versione] >> nth=1');
await page.waitForSelector('.confronto');
await page.keyboard.press('ArrowDown');
await pausa(300);
verifica('frecce su e giù: un’altra versione', await page.$eval('.voce-versione[data-versione] >> nth=2', (e) => e.getAttribute('aria-current') === 'true'));
await page.keyboard.press('Escape');
await pausa();
verifica('Esc torna al testo di adesso, il pannello resta', (await page.$('.confronto')) === null && (await page.$('.lista-versioni')) !== null);
await page.keyboard.type('Zac');
await pausa();
verifica('e si può scrivere subito', (await file()).includes('Zac'));
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+2');
await pausa(300);
await page.click('.voce-versione[data-versione]');
verifica('funziona anche dalla Mappa', await page.waitForSelector('.confronto').then(() => true));
await page.keyboard.press('Control+1');
await pausa(300);
verifica('cambiare vista chiude il confronto', (await page.$('.confronto')) === null);

// 7. Le versioni ci sono ancora dopo aver chiuso e riaperto.
await pausa(900);
const prima = (await versioni()).map((x) => x.id).join();
await page.goto('about:blank');
await page.goto(url + '#prove-riprendi');
await page.waitForSelector('.editor-branch');
await pausa(600);
verifica('riaprendo Branch la cronologia è quella di prima', prima.length > 0 && (await versioni()).map((x) => x.id).join() === prima);

// 7b. Le versioni di un documento che non si può più riaprire si tolgono; le altre restano.
const resti = await page.evaluate(async () => {
  const c = window.__branchCronologia;
  const fa = Date.now() - 3 * 86400000;
  await c.registra({ documento: 'perso', testo: 'Uno.', parole: 1, motivo: 'salvata', quando: fa });
  await c.registra({ documento: 'perso', testo: 'Due.', parole: 1, motivo: 'nome', nome: 'Tenuta', quando: fa + 1 });
  await c.registra({ documento: 'vivo', testo: 'Uno.', parole: 1, motivo: 'salvata', quando: fa });
  await c.registra({ documento: 'su-file', testo: 'Uno.', parole: 1, motivo: 'salvata', quando: fa, file: { nome: 'tesi.md' } });
  await c.pulisci(['vivo']);
  return [(await c.elenco('perso')).map((v) => v.nome ?? '-').join('+'), (await c.elenco('vivo')).length, (await c.elenco('su-file')).length, await c.cercaPerFile('tesi.md'), (await c.elenco(c.chiave())).length > 0];
});
verifica('pulizia: via solo quelle senza nome di documenti che non si aprono più; un file ritrova le sue', resti.join() === 'Tenuta,1,1,su-file,true', resti.join());

// 8. Documento lungo: confronto veloce, e scrivere non rallenta.
await page.evaluate(() => window.__branchProva.documento200());
await pausa(600);
await page.evaluate(async () => {
  const c = window.__branchCronologia;
  let k = 0;
  const testo = window.__branchFile().replace(/porto/g, (x) => (k++ % 25 ? x : 'vecchio molo'));
  await c.registra({ documento: c.chiave(), testo, parole: 1, motivo: 'salvata', quando: Date.now() - 1000 });
  c.aggiorna();
});
if (!(await page.$('.lista-versioni'))) await page.keyboard.press('Control+Alt+h');
await page.waitForSelector('.voce-versione[data-versione]');
await pausa(300);
const ms = await page.evaluate(async () => {
  const t = performance.now();
  document.querySelector('.voce-versione[data-versione]').click();
  while (!document.querySelector('.voce-confronto')) await new Promise(requestAnimationFrame);
  return performance.now() - t;
});
verifica('200 pagine: il confronto si apre in meno di due secondi', ms < 2000, `${Math.round(ms)} ms, ${await page.textContent('.conta-differenze')}`);
await foto('3-lungo');
await page.keyboard.press('Escape');
await page.click('.editor-branch p, .editor-branch .centro');
await page.evaluate(() => { window.__branchLatenze = []; });
await page.keyboard.type('scrivere resta svelto anche con la cronologia aperta', { delay: 30 });
const lat = (await page.evaluate(() => window.__branchLatenze)).sort((a, b) => a - b);
verifica('scrivere con il pannello aperto: mediana sotto 50 ms', lat.length > 20 && lat[lat.length >> 1] < 50, `${Math.round(lat[lat.length >> 1])} ms (la peggiore ${Math.round(lat.at(-1))})`);

// 9. Telefono.
await page.setViewportSize({ width: 390, height: 800 });
await carica(oggi);
await page.evaluate((t) => window.__branchCronologia.registra({ documento: window.__branchCronologia.chiave(), testo: t, parole: 10, motivo: 'salvata', quando: Date.now() - 86400000 }).then(() => window.__branchCronologia.aggiorna()), ieri);
await pausa(300);
await page.click('.voce-versione[data-versione]');
await page.waitForSelector('.voce-confronto');
const largo = await page.evaluate(() => ({ pannello: !!document.querySelector('.pannello-destro'), fuori: document.querySelector('.scorri-confronto').scrollWidth > innerWidth, barra: document.querySelector('.ripristina-versione').getBoundingClientRect().right <= innerWidth }));
verifica('sul telefono il confronto prende tutto lo schermo', !largo.pannello && !largo.fuori && largo.barra, JSON.stringify(largo));
await foto('4-telefono');
await page.click('.torna-elenco');
verifica('e «Versioni» riapre l’elenco', (await page.$('.lista-versioni')) !== null);

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove della cronologia sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
