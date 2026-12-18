// Prova 4: velocità con un documento di 200 pagine e 600 schede.
// Si lancia con: npm run build && node scripts/misura-prestazioni.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(pathToFileURL(resolve('dist/index.html')).href + '#prove');
await page.waitForSelector('.editor-branch');

const stat = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { battute: s.length, media: +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(1), mediana: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), massimo: +s[s.length - 1].toFixed(1) };
};

let t0 = Date.now();
await page.evaluate(() => window.__branchProva.documento200());
await page.waitForFunction(() => document.querySelectorAll('.riga').length > 400);
const caricamento = Date.now() - t0;
const info = await page.evaluate(() => {
  const d = window.__branchNucleo.leggi();
  const righe = d.corpo.filter((e) => e.tipo === 'riga');
  const parole = righe.reduce((n, r) => n + r.centro.testo.split(/\s+/).length, 0);
  const schede = righe.reduce((n, r) => n + 1 + r.sinistra.length + r.destra.length, 0);
  return { righe: righe.length, parole, pagine: Math.round(parole / 300), schede };
});
console.log('Documento:', info, `caricato in ${caricamento} ms`);

async function scriviIn(indiceRiga, testo) {
  const id = await page.evaluate((i) => window.__branchNucleo.leggi().corpo.filter((e) => e.tipo === 'riga')[i].id, indiceRiga);
  const sel = `.riga[data-id="${id}"] .centro`;
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.click(sel);
  await page.keyboard.press('End');
  await page.evaluate(() => (window.__branchLatenze = []));
  await page.keyboard.type(testo, { delay: 35 });
  await page.waitForTimeout(100);
  return page.evaluate(() => window.__branchLatenze);
}

const frase = ' una frase scritta a mano per misurare quanto è fluida la battitura nel testo lungo';
const inizio = stat(await scriviIn(2, frase));
const mezzo = stat(await scriviIn(225, frase));
const fine = stat(await scriviIn(449, frase));
console.log('Battitura (ms dal tasto al disegno) – inizio:', inizio);
console.log('Battitura – metà documento:', mezzo);
console.log('Battitura – fine documento:', fine);

// Invio (struttura) e annulla a metà documento
const tempi = await page.evaluate(async () => {
  const misura = async (fn) => {
    const t = performance.now();
    fn();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    return +(performance.now() - t).toFixed(1);
  };
  const n = window.__branchNucleo;
  const r = n.leggi().corpo.filter((e) => e.tipo === 'riga')[225];
  const invio = await misura(() => n.esegui({ nome: 'NuovaRiga', dopo: r.id }, 'prova'));
  const annulla = await misura(() => n.annulla('prova'));
  const scorri = await misura(() => n.esegui({ nome: 'AggiungiAlternativa', riga: r.id, lato: 'destra' }, 'prova'));
  return { invio, annulla, scorri };
});
console.log('Comandi strutturali a metà documento (ms fino al disegno):', tempi);

// Mappa
t0 = Date.now();
await page.click('nav.viste button:nth-child(2)');
await page.waitForSelector('.mappa .tronco');
const aperturaMappa = Date.now() - t0;
await page.mouse.move(500, 450);
const scorri = async (passi, dx, dy) => {
  await page.evaluate(() => (window.__branchFps = null));
  for (let i = 0; i < passi; i++) {
    await page.mouse.wheel(dx, dy);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(1100);
  return page.evaluate(() => window.__branchFps);
};
const giu = await scorri(120, 0, 80);
const lato = await scorri(60, 60, 0);
// Rimpicciolisci al minimo (40%, il livello più piccolo): tutte le schede visibili insieme, caso peggiore.
await page.evaluate(() => (window.__branchFps = null));
for (let i = 0; i < 6 && (await page.isEnabled('button[aria-label="Riduci"]')); i++) await page.click('button[aria-label="Riduci"]');
await page.waitForTimeout(300);
const visibili = await page.locator('.mappa .tronco, .mappa .ramo').count();
const lontano = await scorri(120, 0, 80);
console.log('Mappa aperta in', aperturaMappa, 'ms');
console.log('Mappa – scorrimento verticale:', giu);
console.log('Mappa – scorrimento laterale:', lato);
console.log(`Mappa – zoom minimo (${visibili} schede a schermo):`, lontano);
await browser.close();
