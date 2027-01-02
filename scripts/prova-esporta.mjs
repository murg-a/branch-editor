// Fase 2 · pezzi 4 e 5: esportazione in PDF, Word e ODT (finestra, anteprima a pagine, stampa,
// file scaricati, scelte nel documento).
// Si lancia con: npm run build && node scripts/prova-esporta.mjs [cartella-foto]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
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
const file = () => page.evaluate(() => window.__branchFile());
const impaginato = async (timeout = 60000) => {
  await pausa(400);
  await page.waitForFunction(() => { const t = document.querySelector('.conteggio-pagine')?.textContent ?? ''; return t && !t.includes('Impagino'); }, null, { timeout });
};
const riquadro = () => page.frame({ url: /srcdoc/ });
const testiPagine = () => riquadro().evaluate(() => [...document.querySelectorAll('.pagedjs_page')].map((p) => p.querySelector('.pagedjs_page_content')?.innerText.replace(/\s+/g, ' ').trim() ?? ''));
const numeroPagine = async () => Number((await page.textContent('.conteggio-pagine')).match(/(\d+) pagin/)?.[1] ?? -1);
/** La pagina dell'anteprima, da aprire altrove: le immagini (blob:, leggibili solo qui) vanno scritte dentro. */
const impaginabile = () =>
  page.$eval('.riquadro-anteprima', async (i) => {
    let h = i.srcdoc;
    for (const b of new Set(h.match(/blob:[^"']+/g) ?? [])) {
      const dati = await (await fetch(b)).blob();
      const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(dati); });
      h = h.replaceAll(b, url);
    }
    return h;
  });

// 1. Documento d'esempio; Ctrl+Maiusc+E apre la finestra.
await page.evaluate(() => window.__branchProva.esempio());
await pausa(300);
await page.keyboard.press('Control+Shift+E');
await page.waitForSelector('.finestra-esporta');
verifica('Ctrl+Maiusc+E apre la finestra Esporta', true);
await impaginato();
let testi = await testiPagine();
verifica('l’anteprima è divisa in pagine', testi.length >= 3 && (await numeroPagine()) === testi.length, `${testi.length} pagine`);
verifica('le scelte salvate nel file valgono (stile Accademico, frontespizio e indice)', testi[0].startsWith('Andre Il porto di Genova 2026-12-17') && testi[1].startsWith('Abstract Breve storia del porto... Indice'), testi.slice(0, 2).join(' / '));
const tuttoIlTesto = testi.join(' ');
verifica('escono solo i centri: niente alternative né In attesa', tuttoIlTesto.includes('Il porto nasce come approdo riparato') && !tuttoIlTesto.includes('Il porto nasce nel Medioevo.') && !tuttoIlTesto.includes('Materiale tenuto da parte') && !tuttoIlTesto.includes('trascinato in attesa'));
verifica('citazione composta e nota numerata', tuttoIlTesto.includes('come racconta (Rossi 2020, p. 12)') && tuttoIlTesto.includes('e basta.1'));
const figure = await riquadro().evaluate(() => [...document.querySelectorAll('figure.fig')].map((f) => ({ larga: f.querySelector('img')?.naturalWidth ?? 0, testo: f.textContent.replace(/\s+/g, ' ').trim() })).filter((f) => f.testo));
verifica('l’immagine accanto al file si vede, con la sua didascalia', figure.length === 1 && figure[0].larga > 100 && figure[0].testo === 'Il molo vecchio nel 1910', JSON.stringify(figure));
const inFondo = testi.slice(2).join(' ');
verifica('bibliografia prima delle note, in fondo', inFondo.indexOf('Bibliografia Rossi, Maria. 2020. Porti del Mediterraneo.') > 0 && inFondo.endsWith('Note 1Testo della nota, con citazione (Rossi 2020).'), inFondo.slice(-160));
const numeriIndice = await riquadro().evaluate(() => [...document.querySelectorAll('nav p b a')].map((a) => getComputedStyle(a, '::after').content));
verifica('l’indice ha i numeri di pagina', numeriIndice.length === 3 && numeriIndice.every((c) => /\d/.test(c)), numeriIndice.join(' '));
const numeroInBasso = await riquadro().evaluate(() => [...document.querySelectorAll('.pagedjs_page')].map((p) => { const m = p.querySelector('.pagedjs_margin-bottom-center > .pagedjs_margin-content'); return !!m && getComputedStyle(m, '::after').content.includes('counter'); }));
verifica('numero di pagina in basso, non sul frontespizio', !numeroInBasso[0] && numeroInBasso.slice(1).every(Boolean), JSON.stringify(numeroInBasso));
verifica('quattro stili, scelto quello del file', (await page.$$eval('.stile input', (l) => l.filter((x) => !x.disabled).length)) === 4 && (await page.isChecked('.stile:has-text("Accademico") input')));
await foto('1-finestra');

// 2. Cambiare le scelte rifà l'anteprima.
await page.uncheck('.spunta-esporta:has-text("Apertura") input');
await page.uncheck('.spunta-esporta:has-text("Indice") input');
await page.check('.spunta-esporta:has-text("Numeri dei capitoli") input');
await page.check('.spunta-esporta:has-text("Numeri delle figure") input');
await impaginato();
testi = await testiPagine();
verifica('senza frontespizio e indice: si parte dal capitolo, numerato', /^1\s*Origini/.test(testi[0]), testi[0].slice(0, 30));
verifica('figure numerate', testi.join(' ').includes('Figura 1. Il molo vecchio nel 1910'));
await page.selectOption('.gruppo-esporta select', 'nessuna');
await impaginato();
verifica('«Nessuna bibliografia»', !(await testiPagine()).some((t) => t.startsWith('Bibliografia')));
await page.selectOption('.gruppo-esporta select', 'citate');
await impaginato();

// 3. Dati del documento: nel file, con Ctrl+Z.
const titolo = page.getByRole('textbox', { name: 'Titolo', exact: true });
await titolo.fill('Il porto di Genova, 1900–1950');
await titolo.press('Tab');
await pausa(200);
verifica('il titolo cambia nell’intestazione del file', (await file()).startsWith('---\ntitle: "Il porto di Genova, 1900–1950"\n') || (await file()).startsWith('---\ntitle: Il porto di Genova, 1900–1950\n'), (await file()).split('\n')[1]);
await page.evaluate(() => window.__branchNucleo.annulla());
await pausa(200);
verifica('Ctrl+Z lo rimette com’era (e il campo segue)', (await file()).startsWith('---\ntitle: "Il porto di Genova"\n') && (await titolo.inputValue()) === 'Il porto di Genova');

// 4. Salva in PDF: stampa il riquadro e salva le scelte nel file.
await impaginato();
await page.evaluate(() => { window.__stampe = []; window.__branchStampa = (w) => window.__stampe.push(w.document.querySelectorAll('.pagedjs_page').length); });
await page.click('.salva-pdf');
await pausa(300);
const stampe = await page.evaluate(() => window.__stampe);
verifica('«Salva in PDF» apre la stampa delle pagine dell’anteprima', stampe.length === 1 && stampe[0] === (await numeroPagine()), JSON.stringify(stampe));
let f = await file();
verifica('le scelte sono nel file', f.includes('  esportazione: { stile: accademico, frontespizio: false, indice: false, figure: true, note: chiusura, csl: chicago-author-date, formato: pdf, numeri: true, bibliografia: citate }'), f.split('\n').find((r) => r.includes('esportazione')));
verifica('e il resto dell’intestazione è com’era', f.includes('  slide: { sezioni: capitoli, tema: carta, carattere: serif, formato: 16:9 }') && f.includes('references:\n  - id: rossi2020'));

// 5. La stampa vera (PDF di Chromium) ha le stesse pagine dell'anteprima.
const html = await impaginabile();
const n = await numeroPagine();
const p2 = await browser.newPage();
await p2.setContent(html);
await p2.waitForFunction(() => document.querySelector('.pagedjs_pages') && document.fonts.status === 'loaded', null, { timeout: 30000 });
await p2.waitForTimeout(800);
const pdf = await p2.pdf({ preferCSSPageSize: true });
const pagPdf = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
verifica('il PDF ha le stesse pagine dell’anteprima, in A4', pagPdf === n && pagPdf > 0, `PDF ${pagPdf}, anteprima ${n}`);
const a4 = pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/);
verifica('formato A4 (595 × 842 pt)', !!a4 && Math.abs(Number(a4[1]) - 595.3) < 2 && Math.abs(Number(a4[2]) - 841.9) < 2, a4 ? `${a4[1]} × ${a4[2]}` : '');
await p2.close();

// 5b. Gli altri stili: ciascuno impagina; scegliere uno stile rimette le sue scelte.
const pdfDi = async () => {
  const h = await impaginabile();
  const q = await browser.newPage();
  await q.setContent(h);
  await q.waitForFunction(() => document.querySelector('.pagedjs_pages') && document.fonts.status === 'loaded', null, { timeout: 30000 });
  await q.waitForTimeout(800);
  const b = (await q.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  await q.close();
  const m = b.match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/);
  return { pagine: (b.match(/\/Type\s*\/Page[^s]/g) ?? []).length, larghezza: Math.round(Number(m?.[1])), altezza: Math.round(Number(m?.[2])) };
};
for (const [nome, prova] of [
  ['Rapporto', (t) => t[0].startsWith('Il porto di Genova Andre 2026-12-17') && t[1].startsWith('In sintesi')],
  ['Articolo', (t) => t[0].startsWith('Il porto di Genova Breve storia del porto... Andre 2026-12-17 Origini')],
  ['Narrativa', (t) => t[0].startsWith('Andre Il porto di Genova') && t[1].startsWith('Origini')],
]) {
  await page.click(`.stile:has-text("${nome}") input`);
  await impaginato();
  const t = await testiPagine();
  const pdf = await pdfDi();
  const a5 = nome === 'Narrativa';
  verifica(`stile ${nome}: apertura giusta, PDF ${a5 ? 'A5' : 'A4'} con le stesse pagine`, prova(t) && pdf.pagine === t.length && pdf.larghezza === (a5 ? 420 : 595), `${t.slice(0, 2).join(' / ').slice(0, 120)} · ${JSON.stringify(pdf)}`);
  await foto('stile-' + nome.toLowerCase());
}
await page.click('.stile:has-text("Rapporto") input');
await impaginato();
verifica('Rapporto: copertina rossa, numeri dei capitoli rossi', await riquadro().evaluate(() => getComputedStyle(document.querySelector('.front')).backgroundImage.includes('179, 51, 43') && getComputedStyle(document.querySelector('main h1 .num')).color === 'rgb(179, 51, 43)'));
await page.click('.stile:has-text("Accademico") input');
await page.uncheck('.spunta-esporta:has-text("Apertura") input');
await page.uncheck('.spunta-esporta:has-text("Indice") input');
await impaginato();
await page.evaluate(() => window.__stampe = []);
await page.click('.salva-pdf');
await impaginato();
await pausa(300);
verifica('«Salva in PDF» mentre impagina: stampa appena pronto', (await page.evaluate(() => window.__stampe.length)) === 1);

// 6. Esc chiude; nel menu «Esporta di nuovo».
await page.keyboard.press('Escape');
await pausa(200);
verifica('Esc chiude la finestra', !(await page.isVisible('.finestra-esporta')));
await page.click('.titolo-documento');
verifica('nel menu del documento: «Esporta di nuovo in PDF»', await page.isVisible('.menu-documento .voce:has-text("Esporta di nuovo")'));
await page.click('.menu-documento .voce:has-text("Esporta di nuovo")');
await page.waitForSelector('.finestra-esporta');
await impaginato();
await pausa(300);
{ const st = await page.evaluate(() => window.__stampe); const t0 = (await testiPagine())[0]; verifica('«Esporta di nuovo» stampa da solo, con le stesse scelte', st.length === 2 && /^1\s*Origini/.test(t0), JSON.stringify(st) + ' ' + t0.slice(0, 40)); }
await page.keyboard.press('Escape');

// 6b. Word e ODT: il file si scarica, con dentro lo stile scelto e il solo tronco.
await page.evaluate(() => { delete window.showSaveFilePicker; });
await page.keyboard.press('Control+Shift+E');
await page.click('.stile:has-text("Rapporto") input');
const scarica = async (azione) => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), azione()]);
  return { nome: d.suggestedFilename(), dentro: unzipSync(new Uint8Array(readFileSync(await d.path()))) };
};
for (const [formato, estensione, parte] of [['Word', 'docx', 'word/document.xml'], ['ODT', 'odt', 'content.xml']]) {
  await page.click(`.formato:has-text("${formato}") input`);
  const { nome, dentro } = await scarica(() => page.click('.salva-pdf'));
  const x = strFromU8(dentro[parte]);
  const caratteri = Object.keys(dentro).filter((k) => /\.(odttf|ttf)$/.test(k)).length;
  verifica(`«Salva in ${formato}» scarica il file`, nome.endsWith('.' + estensione) && x.includes('Il porto nasce come approdo riparato') && !x.includes('Materiale tenuto da parte') && caratteri > 0, `${nome}, ${caratteri} caratteri dentro`);
  await pausa(300);
  verifica(`${formato}: lo dice nella finestra e lo scrive nel documento`, (await page.textContent('.finestra-esporta')).includes('Scaricato: ' + nome) && (await file()).includes(`formato: ${estensione},`));
  if (formato === 'Word') {
    await impaginato();
    const vere = await riquadro().evaluate(() => [...document.querySelectorAll('main h1[id^="c"], main h2[id^="c"]')].map((h) => h.closest('.pagedjs_page').dataset.pageNumber));
    const scritte = [...x.matchAll(/PAGEREF _Toc_c\d+ .*?<w:t [^>]*>(\d+)<\/w:t>/g)].map((m) => m[1]);
    verifica('Word: l’indice ha i numeri di pagina dell’anteprima', vere.length > 0 && vere.join() === scritte.join(), `${scritte.join()} · ${vere.join()}`);
  }
  await foto('formato-' + estensione);
}
await page.keyboard.press('Escape');
await page.click('.titolo-documento');
const ancora = await scarica(() => page.click('.menu-documento .voce:has-text("Esporta di nuovo in ODT")'));
verifica('nel menu: «Esporta di nuovo in ODT» scarica da solo', ancora.nome.endsWith('.odt'), ancora.nome);
await page.keyboard.press('Escape');

// 6c. Un capitolo che finisce in cima alla pagina dopo tiene il suo numero nell'indice.
const capitoli = Array.from({ length: 24 }, (_, k) => `# Capitolo ${k + 1}\n\n` + Array.from({ length: 1 + (k % 5) }, () => 'Il porto nasce come approdo riparato, con moli in pietra e magazzini bassi lungo la riva. '.repeat(3 + (k % 4)).trim()).join('\n\n')).join('\n\n');
await page.evaluate((t) => window.__branchProva.carica(t), `---\ntitle: Capitoli\nbranch:\n  esportazione: { formato: pdf, stile: accademico, indice: true }\n---\n\n${capitoli}\n`);
await pausa(300);
await page.keyboard.press('Control+Shift+E');
await impaginato();
const indice = await riquadro().evaluate(() => [...document.querySelectorAll('nav a[href^="#c"]')].map((a) => {
  const scritto = [getComputedStyle(a, '::after').counterReset, getComputedStyle(a).counterReset].join(' ').match(/target-counter-\S+ (\d+)/)?.[1] ?? '0';
  const titolo = document.getElementById(a.getAttribute('href').slice(1));
  return { scritto, vero: titolo?.closest('.pagedjs_page').dataset.pageNumber, inCima: !!titolo && !titolo.previousElementSibling };
}));
verifica('indice del PDF: nessuna «pagina 0»', indice.length === 24 && indice.every((v) => v.scritto === v.vero) && indice.some((v) => v.inCima), `${indice.filter((v) => v.inCima).length} titoli in cima alla pagina · ${indice.map((v) => v.scritto).join()}`);
await page.keyboard.press('Escape');

// 7. Un documento senza intestazione e citazioni mancanti.
await page.evaluate((t) => window.__branchProva.carica(t), '# Primo\n\nTesto con [@manca] e una nota.[^n-a]\n\n[^n-a]: \n');
await pausa(300);
await page.keyboard.press('Control+Shift+E');
await impaginato();
const avvisi = await page.textContent('.avvisi-esporta');
verifica('avvisa delle citazioni senza fonte e delle note vuote', avvisi.includes('@manca') && avvisi.includes('nota è vuota'), avvisi);
await page.keyboard.press('Escape');

// 8. Documento lungo (200 pagine dell'editor): quanto ci mette.
await page.evaluate(() => window.__branchProva.documento200());
await pausa(500);
const t0 = Date.now();
await page.keyboard.press('Control+Shift+E');
await impaginato(180000);
const secondi = ((Date.now() - t0) / 1000).toFixed(1);
const lunghe = await numeroPagine();
verifica('documento lungo impaginato', lunghe > 60, `${lunghe} pagine in ${secondi} s`);
const perso = await page.evaluate(async () => {
  const d = window.__branchNucleo.leggi();
  const testo = [...document.querySelector('.riquadro-anteprima').contentDocument.querySelectorAll('.pagedjs_page_content')].map((c) => c.textContent).join(' ').replace(/\s+/g, ' ');
  const mancanti = d.corpo.filter((e) => e.tipo === 'riga' && e.centro && e.centro.testo.trim()).map((e) => e.centro.testo.replace(/[*_`#>\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24)).filter((t) => t && !testo.includes(t));
  return mancanti.length;
});
verifica('nessun paragrafo perso nell’impaginazione', perso === 0, `${perso} mancanti`);
const allargate = await riquadro().evaluate(() => [...document.querySelectorAll('.pagedjs_page_content main *')].filter((e) => getComputedStyle(e).textAlignLast === 'justify' && !e.closest('p[data-align-last-split-element="justify"], li[data-align-last-split-element="justify"]')).length);
verifica('nessuna ultima riga allargata (solo il capoverso spezzato fra due pagine)', allargate === 0, `${allargate} elementi`);
// Rapporto e Articolo sui testi lunghi facevano fermare Paged.js 0.5.0 (corretto in impaginatore.ts).
for (const nome of ['Rapporto', 'Articolo']) {
  await page.click(`.stile:has-text("${nome}") input`);
  await impaginato(180000);
  const t = await page.textContent('.conteggio-pagine');
  verifica(`documento lungo nello stile ${nome}`, !t.includes('fermata') && (await numeroPagine()) > 60, t.split('·')[0].trim());
}
await foto('2-lungo');
await page.keyboard.press('Escape');

// 9. Telefono: la finestra sta nello schermo.
await page.setViewportSize({ width: 390, height: 800 });
await page.evaluate(() => window.__branchProva.esempio());
await pausa(300);
await page.keyboard.press('Control+Shift+E');
await impaginato();
const dentro = await page.evaluate(() => { const r = document.querySelector('.salva-pdf').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; });
verifica('sul telefono il pulsante si vede', dentro);
await foto('3-telefono');

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove dell’esportazione sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
