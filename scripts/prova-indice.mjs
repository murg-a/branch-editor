// Pezzi 5 e 6: Indice, vista Struttura §, concentrazione, elenco dei comandi (Ctrl+K), rifiniture.
// Si lancia con: npm run build && node scripts/prova-indice.mjs [cartella-foto]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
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
const pausa = (ms = 120) => page.waitForTimeout(ms);

const lungo = (n) => Array.from({ length: n }, (_, i) => `Paragrafo ${i + 1} del capitolo, con abbastanza parole da occupare una riga intera del foglio e un poco di più.`).join('\n\n');
const md = `---
title: Prova dell'indice
---

Premessa, prima di ogni titolo.

# Origini

${lungo(6)}

## Le prime fonti

${lungo(4)}

## Un **dubbio**

Testo con *corsivo*, **grassetto** e un [link](https://esempio.it).

# Sviluppo

${lungo(8)}

# Conclusione

Ultimo paragrafo.
`;
await page.evaluate((t) => window.__branchProva.carica(t), md);
await pausa(300);
const titoli = () => page.evaluate(() => window.__branchNucleo.leggi().corpo.filter((e) => e.tipo === 'titolo').map((e) => e.testo));

// 1. Indice
await page.keyboard.press('Control+Backslash');
await pausa();
const voci = await page.$$eval('.lista-indice .voce-indice', (b) => b.map((x) => x.textContent));
verifica('Ctrl+\\ apre l’Indice con tutti i titoli', voci.length === 5, voci.join(' | '));
const foglioPrima = await page.$eval('.foglio', (f) => f.getBoundingClientRect().left);
verifica('l’Indice non sposta il foglio', Math.abs(foglioPrima - (await page.$eval('.foglio', (f) => f.getBoundingClientRect().left))) < 1);
await page.click('.voce-indice:has-text("Sviluppo")');
await pausa(200);
await page.click('.voce-indice:has-text("Conclusione")');
await pausa(200);
const qui = await page.$eval('.editor-branch > .qui', (e) => e.textContent);
verifica('clic su un titolo: il cursore va lì', qui.includes('Conclusione'), qui);
await page.click('.voce-indice:has-text("Sviluppo")');
await pausa(200);
const visibile = await page.$eval('.editor-branch > .qui', (e) => {
  const r = e.getBoundingClientRect();
  return r.top >= 40 && r.top < 300;
});
verifica('e il titolo è in alto sullo schermo', visibile);
verifica('l’Indice segna il capitolo dove si scrive', (await page.textContent('.voce-indice.attuale')).includes('Sviluppo'));
await foto('01-indice');

// 2. Richiudere dall'Indice = richiudere nel Testo
await page.click('[data-voce] .piega-indice[aria-expanded]');
await pausa();
const nascosti = await page.$$eval('.editor-branch > .piegato', (e) => e.length);
verifica('il triangolo dell’Indice richiude la sezione anche nel Testo', nascosti > 5, String(nascosti));
verifica('e nell’Indice spariscono i sottotitoli', (await page.$$('.lista-indice .voce-indice')).length === 3);
await page.click('[data-voce] .piega-indice[aria-expanded]');
await pausa();

// 3. Trascinare un capitolo intero
const corpoPrima = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
await page.locator('.riga-indice:has-text("Conclusione")').dragTo(page.locator('.riga-indice:has-text("Origini")'), { targetPosition: { x: 40, y: 3 } });
await pausa(200);
let ordine = await titoli();
verifica('trascinare “Conclusione” sopra “Origini” sposta tutto il capitolo', ordine[0] === '# Conclusione' && ordine[1] === '# Origini', ordine.join(' | '));
verifica('nessun paragrafo perso', (await page.evaluate(() => window.__branchNucleo.leggi().corpo.length)) === corpoPrima);
const testoCap = await page.evaluate(() => {
  const c = window.__branchNucleo.leggi().corpo;
  const i = c.findIndex((e) => e.testo === '# Conclusione');
  return c[i + 1].centro?.testo;
});
verifica('il paragrafo del capitolo l’ha seguito', testoCap === 'Ultimo paragrafo.', testoCap);
await page.keyboard.press('Control+z');
await pausa(200);
ordine = await titoli();
verifica('Ctrl+Z lo riporta al suo posto in un passo', ordine[0] === '# Origini' && ordine.at(-1) === '# Conclusione', ordine.join(' | '));
await page.focus('.voce-indice:has-text("Le prime fonti")');
await page.keyboard.press('Alt+ArrowDown');
await pausa(200);
ordine = await titoli();
verifica('Alt+↓ sull’Indice sposta il sottocapitolo dopo il successivo', ordine[1] === '## Un **dubbio**' && ordine[2] === '## Le prime fonti', ordine.join(' | '));
await page.keyboard.press('Alt+ArrowUp');
await pausa(200);
ordine = await titoli();
verifica('Alt+↑ lo riporta su', ordine[1] === '## Le prime fonti', ordine.join(' | '));
await page.keyboard.press('Control+Backslash');
await pausa();
verifica('Ctrl+\\ richiude l’Indice', !(await page.$('.pannello-indice')));

// 4. Struttura §
await page.click('.editor-branch > .riga:has-text("corsivo") .centro');
await page.keyboard.press('Control+Alt+s');
await pausa();
verifica('Ctrl+Alt+S accende la Struttura', await page.$eval('.app', (a) => a.classList.contains('struttura')));
const numeri = await page.evaluate(() => {
  const r = document.querySelector('.editor-branch > .riga[data-num]');
  const t = document.querySelector('.editor-branch > h1.titolo');
  return { para: getComputedStyle(r, '::before').content, titolo: getComputedStyle(t, '::after').content, md: getComputedStyle(t, '::before').content };
});
verifica('numeri § sui paragrafi e 1. sui titoli', numeri.para.includes('§') && numeri.titolo.includes('1.'), JSON.stringify(numeri));
verifica('i segni del markdown si vedono (# e **)', numeri.md.includes('#') && (await page.evaluate(() => getComputedStyle(document.querySelector('.editor-branch strong'), '::before').content)).includes('**'));
await page.keyboard.press('End');
await page.keyboard.type(' Ancora.');
await pausa(300);
const md2 = await page.evaluate(() => window.__branchNucleo.leggi().corpo.find((e) => e.tipo === 'riga' && e.centro?.testo.includes('corsivo')).centro.testo);
verifica('con la Struttura il testo salvato non cambia (i segni sono solo a schermo)', md2 === 'Testo con *corsivo*, **grassetto** e un [link](https://esempio.it). Ancora.', md2);
await foto('02-struttura');
await page.keyboard.press('Control+Alt+s');
await pausa();

// 5. Concentrazione
await page.keyboard.press('Control+Shift+F');
await pausa(400);
verifica('Ctrl+Maiusc+F accende la concentrazione', await page.$eval('.app', (a) => a.classList.contains('concentrazione')));
const opacita = await page.evaluate(() => [getComputedStyle(document.querySelector('.editor-branch > .qui')).opacity, getComputedStyle(document.querySelector('.editor-branch > :not(.qui)')).opacity]);
verifica('il paragrafo dove scrivi resta pieno, gli altri sbiadiscono', opacita[0] === '1' && Number(opacita[1]) < 0.5, opacita.join(' / '));
verifica('testata e barra spariscono', (await page.$eval('.testata', (t) => getComputedStyle(t).visibility)) === 'hidden' && (await page.$eval('.barra', (b) => getComputedStyle(b).opacity)) === '0');
await page.keyboard.type(' Di più.');
await foto('03-concentrazione');
await page.keyboard.press('Escape');
await pausa();
verifica('Esc esce dalla concentrazione', !(await page.$eval('.app', (a) => a.classList.contains('concentrazione'))));

// 6. Elenco dei comandi
await page.keyboard.press('Control+k');
await pausa();
verifica('Ctrl+K apre l’elenco dei comandi', !!(await page.$('.elenco-comandi')));
await page.keyboard.type('grass');
await pausa();
verifica('cercando “grass” il primo è Grassetto, con la scorciatoia', /^Grassetto.*Ctrl\+B$/.test(await page.textContent('.voce-comando[aria-selected="true"]')), await page.textContent('.voce-comando[aria-selected="true"]'));
await foto('04-comandi');
await page.fill('.cerca-comandi', 'titolo 2');
await page.keyboard.press('Enter');
await pausa(300);
verifica('Invio esegue: il paragrafo diventa Titolo 2', (await titoli()).some((t) => t.startsWith('## Testo con')), (await titoli()).join(' | '));
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+k');
await page.keyboard.type('svilu');
await page.keyboard.press('Enter');
await pausa(300);
verifica('scrivendo il nome di un capitolo ci si va', (await page.$eval('.editor-branch > .qui', (e) => e.textContent)).includes('Sviluppo'));
await page.keyboard.press('Control+k');
await page.keyboard.type('vista slide');
await page.keyboard.press('Enter');
await pausa();
verifica('un comando non ancora pronto dice quando arriva', (await page.textContent('.avvisi')).includes('fase 4'));
await page.keyboard.press('Escape');
await pausa();
verifica('Esc chiude l’elenco', !(await page.$('.elenco-comandi')));

// 7. Mappa: l'Indice con il velo
await page.keyboard.press('Control+2');
await page.waitForSelector('.mappa-scorrimento');
await page.keyboard.press('Control+Backslash');
await pausa();
const sinistraMappa = await page.$eval('.mappa-area', (m) => m.getBoundingClientRect().left);
verifica('nella Mappa l’Indice non copre il tronco: la mappa si sposta a destra', !!(await page.$('.pannello-indice')) && sinistraMappa >= 240, String(sinistraMappa));
await page.click('.voce-indice:has-text("Sviluppo")');
await pausa(300);
const y = await page.evaluate(() => [...document.querySelectorAll('.mappa-scorrimento .riga-titolo')].find((t) => t.textContent.includes('Sviluppo')).getBoundingClientRect().top);
verifica('clic su un titolo: la mappa scorre fin lì', y < 300, String(Math.round(y)));
await foto('05-mappa-indice');
await page.locator('.riga-indice:has-text("Sviluppo")').dragTo(page.locator('.riga-indice:has-text("Origini")'), { targetPosition: { x: 40, y: 3 } });
await pausa(300);
verifica('anche nella Mappa si trascina un capitolo intero', (await titoli())[0] === '# Sviluppo', (await titoli()).join(' | '));

await page.keyboard.press('Control+Backslash');

// 8. Rifinitura (pezzo 6)
await page.keyboard.press('Control+1');
await page.waitForSelector('.editor-branch');
await page.evaluate((t) => window.__branchProva.carica(t), 'Primo paragrafo da selezionare con il mouse.\n\nSecondo paragrafo.\n');
await pausa(300);
const box = await page.$eval('.editor-branch > .riga .centro', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + 10 }; });
await page.mouse.move(box.x + 2, box.y);
await page.mouse.down();
await page.mouse.move(box.x + 120, box.y, { steps: 5 });
await pausa();
const durante = await page.$eval('.barra-formato', (b) => b.hidden).catch(() => true);
await page.mouse.up();
await pausa(150);
const dopo = await page.$eval('.barra-formato', (b) => b.hidden).catch(() => true);
verifica('la barra di formattazione compare solo quando si rilascia il mouse', durante === true && dopo === false, `durante: ${durante ? 'nascosta' : 'visibile'}, dopo: ${dopo ? 'nascosta' : 'visibile'}`);
await page.keyboard.press('End');
await page.hover('.editor-branch > .riga:nth-child(1) .centro');
await page.click('.editor-branch > .riga:nth-child(1) .azioni-riga .piu');
await pausa(200);
await page.keyboard.type('Un’alternativa da cancellare.');
await pausa(200);
let righe1 = await page.evaluate(() => window.__branchNucleo.leggi().corpo[0]);
verifica('il + crea l’alternativa', righe1.destra.length === 1);
await page.click('.anteprima:not([hidden]) .elimina');
await pausa(200);
righe1 = await page.evaluate(() => window.__branchNucleo.leggi().corpo[0]);
verifica('“Elimina” nell’anteprima cancella l’alternativa e resta un solo paragrafo', righe1.destra.length === 0 && righe1.sinistra.length === 0 && righe1.centro.testo.startsWith('Primo'));
await page.keyboard.press('Control+z');
await pausa(200);
verifica('Ctrl+Z la riporta', (await page.evaluate(() => window.__branchNucleo.leggi().corpo[0].destra.length)) === 1);
await page.click('.editor-branch > .riga:nth-child(2) .centro');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('- uno');
await page.keyboard.press('Enter');
await page.keyboard.type('due');
await pausa(300);
const conElenco = await page.evaluate(() => { const r = [...document.querySelectorAll('.editor-branch > .riga')].find((x) => x.textContent.includes('uno')); return !!r?.querySelector('.azioni-riga .trasforma'); });
verifica('un elenco puntato (anche attaccato a una frase) ha il ◇', conElenco);

// Confronto: con l'alternativa di destra aperta, ‹ tiene il paragrafo al centro, › tiene l'alternativa.
await page.keyboard.press('Escape');
await page.click('.editor-branch > .riga:nth-child(1) .centro');
await page.click('.editor-branch > .riga:nth-child(1) .margine .freccia.dx');
await pausa(150);
const sxAccesa = await page.$eval('.editor-branch > .riga:nth-child(1) .margine .freccia.sx', (b) => !b.disabled);
verifica('nel confronto anche ‹ è attiva (senza alternative a sinistra)', sxAccesa);
await page.click('.editor-branch > .riga:nth-child(1) .margine .freccia.sx');
await pausa(150);
let r1 = await page.evaluate(() => window.__branchNucleo.leggi().corpo[0]);
verifica('‹ tiene il paragrafo di sinistra e chiude il confronto', r1.centro.testo.startsWith('Primo') && !(await page.$('.editor-branch > .riga:nth-child(1).con-anteprima')));
await page.click('.editor-branch > .riga:nth-child(1) .margine .freccia.dx');
await pausa(150);
await page.click('.editor-branch > .riga:nth-child(1) .margine .freccia.dx');
await pausa(150);
r1 = await page.evaluate(() => window.__branchNucleo.leggi().corpo[0]);
verifica('› tiene l’alternativa di destra', r1.centro.testo.startsWith('Un’alternativa'), r1.centro.testo);

// Mappa: ◂ ▸ si fermano ai bordi e si spengono.
await page.keyboard.press('Control+2');
await page.waitForSelector('.mappa-scorrimento');
await pausa(300);
const sinistra = 'button[aria-label="Scorri la mappa a sinistra"]';
for (let i = 0; i < 6 && (await page.isEnabled(sinistra)); i++) await page.click(sinistra);
const panBordo = await page.evaluate(() => document.querySelector('.fascia').getBoundingClientRect().left);
verifica('◂ si spegne quando la mappa è al bordo', !(await page.isEnabled(sinistra)));
await pausa(300);
verifica('e la mappa non scatta', Math.abs(panBordo - (await page.evaluate(() => document.querySelector('.fascia').getBoundingClientRect().left))) < 1);

// Mappa: un'alternativa lasciata nello spazio sotto il testo va in fondo al tronco.
const nPrima = await page.evaluate(() => window.__branchNucleo.leggi().corpo.length);
await page.locator('.riga-mappa .ramo').first().dragTo(page.locator('.fondo-tronco'), { targetPosition: { x: 400, y: 30 } });
await pausa(300);
const fondo = await page.evaluate(() => { const c = window.__branchNucleo.leggi().corpo; return { n: c.length, ultimo: c.at(-1).centro?.testo ?? '' }; });
verifica('nella Mappa un’alternativa lasciata sotto il testo va in fondo al tronco', fondo.n === nPrima + 1 && fondo.ultimo.startsWith('Primo'), JSON.stringify(fondo));

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove dei pezzi 5 e 6 sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
