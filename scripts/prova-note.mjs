// Fase 2 · pezzo 2: note (pannello a destra, richiami come numeretti, rinumerazione).
// Si lancia con: npm run build && node scripts/prova-note.mjs [cartella-foto]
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
const pausa = (ms = 150) => page.waitForTimeout(ms);
const file = () => page.evaluate(() => window.__branchFile());
const numeretti = () => page.$$eval('.editor-branch .richiamo', (e) => e.map((x) => x.dataset.n));

const md = `# Saggio

Il primo paragrafo cita una fonte[^n-a] e poi un'altra[^n-b].

<!-- centro id=pc -->
Il secondo paragrafo ha una nota[^n-c].

<!-- ramo id=pd lato=destra
Una versione diversa con la sua nota[^n-d].
-->

Il terzo paragrafo non ha note.

[^n-a]: Prima nota.

[^n-b]: Seconda nota.

[^n-c]: Terza nota.

<!-- note-nascoste
[^n-d]: Nota dell'alternativa.
-->
`;
await page.evaluate((t) => window.__branchProva.carica(t), md);
await pausa(300);

// 1. Richiami come numeretti.
verifica('i richiami si vedono come numeri 1 2 3', JSON.stringify(await numeretti()) === '["1","2","3"]', JSON.stringify(await numeretti()));
const largo = await page.evaluate(() => document.querySelector('.editor-branch .richiamo').getBoundingClientRect().width);
verifica('il richiamo occupa poco spazio (non si vede [^n-a])', largo < 14, String(largo));

// 2. Pannello Note.
await page.keyboard.press('Control+Alt+n');
await pausa(300);
verifica('Ctrl+Alt+N apre il pannello Note', await page.isVisible('.pannello-destro'));
const elenco = await page.$$eval('.pannello-destro .nota', (l) => l.map((x) => x.querySelector('.numero-nota').textContent + ':' + x.querySelector('textarea').value));
verifica('note del testo numerate, poi quella dell’alternativa senza numero', JSON.stringify(elenco) === JSON.stringify(['1:Prima nota.', '2:Seconda nota.', '3:Terza nota.', '–:Nota dell\'alternativa.']), JSON.stringify(elenco));
verifica('la nota dell’alternativa dice dove sta', /In un’alternativa: Una versione diversa/.test(await page.textContent('.nota-alternativa .dove-nota')));
const sovrapposto = await page.evaluate(() => document.querySelector('.foglio').getBoundingClientRect().right > document.querySelector('.pannello-destro').getBoundingClientRect().left + 1);
verifica('il pannello non copre il foglio', !sovrapposto);
await foto('1-pannello');

// 3. Scrivere una nota nel pannello cambia il file; Ctrl+Z torna indietro.
await page.click('.pannello-destro .nota:nth-child(2) textarea');
await page.keyboard.press('End');
await page.keyboard.type(' Con aggiunta');
await pausa(300);
verifica('scritto nel pannello → nel file', (await file()).includes('[^n-b]: Seconda nota. Con aggiunta'));

// 4. Clic sul numeretto apre la nota con il cursore dentro.
// Clic sul numeretto disegnato (il punto dove si vede il numero).
const punto = await page.evaluate(() => {
  const el = document.querySelectorAll('.editor-branch .richiamo')[2];
  const r = el.getBoundingClientRect();
  for (let y = r.top - 14; y <= r.top + 2; y++) if (document.elementFromPoint(r.left + r.width / 2, y)?.closest('.richiamo') === el) return { x: r.left + r.width / 2, y };
  return null;
});
verifica('il numeretto si può cliccare', !!punto);
if (punto) await page.mouse.click(punto.x, punto.y);
await pausa(300);
verifica('clic sul numeretto 3 → cursore nella nota 3', await page.evaluate(() => document.activeElement?.closest('.nota')?.querySelector('.numero-nota')?.textContent === '3'));
// Esc torna al testo, subito dopo il richiamo.
await page.keyboard.press('Escape');
await pausa(200);
verifica('Esc nella nota torna al testo', await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')));

// 5. Ctrl+Alt+F inserisce una nota: richiamo + nota vuota, cursore nella nota; un solo Ctrl+Z.
await page.evaluate(() => {
  const ed = window.__branchEditor;
  let p = -1;
  ed.state.doc.forEach((n, off) => { if (p < 0 && n.textContent.startsWith('Il terzo')) p = off + 1 + 'Il terzo paragrafo'.length; });
  ed.commands.setTextSelection(p);
  ed.commands.focus();
});
await page.keyboard.press('Control+Alt+f');
await pausa(300);
verifica('nuova nota: numeretto 4 nel terzo paragrafo', JSON.stringify(await numeretti()) === '["1","2","3","4"]');
verifica('il cursore è nella nota nuova', await page.evaluate(() => document.activeElement?.closest('.nota')?.querySelector('.numero-nota')?.textContent === '4'));
await page.keyboard.type('Nota scritta adesso.');
await pausa(300);
let f = await file();
const etichetta = f.match(/Il terzo paragrafo\[\^(n-[a-z0-9]{4})\]/)?.[1];
verifica('nel file: richiamo nel testo e nota in fondo', !!etichetta && f.includes(`[^${etichetta}]: Nota scritta adesso.`), f.slice(-200));
await foto('2-nuova');
// Ctrl+Z nel testo: prima la nota scritta, poi richiamo e nota insieme.
await page.click('.editor-branch .riga >> nth=0');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await pausa(300);
f = await file();
verifica('Ctrl+Z toglie richiamo e nota in un passo', !f.includes('Il terzo paragrafo[^') && !/\[\^n-[a-z0-9]{4}\]: \n?/.test(f.replace(/\[\^n-[abcd]\]/g, '')), f.slice(-160));
await page.keyboard.press('Control+y');
await page.keyboard.press('Control+y');
await pausa(300);

// 6. Spostare un paragrafo: i numeri si rifanno.
await page.evaluate(() => {
  const n = window.__branchNucleo;
  const c = n.leggi().corpo;
  const primo = c[1];
  n.esegui({ nome: 'SpostaParagrafo', paragrafo: primo.centro.id, verso: { dopo: c[c.length - 1].id } }, 'prova');
});
await pausa(400);
const primi = await page.$$eval('.pannello-destro .nota-testo textarea', (l) => l.map((x) => x.value));
verifica('spostato il primo paragrafo in fondo: «Terza nota» diventa la 1', primi[0] === 'Terza nota.', JSON.stringify(primi));
verifica('nel foglio i numeretti restano 1 2 3 4 in ordine', JSON.stringify(await numeretti()) === '["1","2","3","4"]');
await page.keyboard.press('Control+z');
await pausa(300);

// 7. L'alternativa portata al centro: la sua nota prende un numero, l'altra va fra le grigie.
await page.evaluate(() => {
  const n = window.__branchNucleo;
  const r = n.leggi().corpo.find((e) => e.tipo === 'riga' && e.destra.length);
  n.esegui({ nome: 'ScorriRiga', riga: r.id, lato: 'destra' }, 'prova');
});
await pausa(400);
const dopo = await page.$$eval('.pannello-destro .nota', (l) => l.map((x) => x.querySelector('.numero-nota').textContent + ':' + x.querySelector('textarea').value.slice(0, 12)));
verifica('alternativa al centro: la sua nota ha il numero 3', dopo[2].startsWith('3:Nota dell'), JSON.stringify(dopo));
verifica('la nota del vecchio centro diventa grigia', dopo.some((x) => x.startsWith('–:Terza nota')), JSON.stringify(dopo));
f = await file();
verifica('nel file la nota del vecchio centro è nascosta', /<!-- note-nascoste\n\[\^n-c\]: Terza nota\./.test(f));
await page.keyboard.press('Control+z');
await pausa(300);

// 8. Cancellare il richiamo: la nota resta "senza richiamo" e si può eliminare.
await page.evaluate(() => {
  const ed = window.__branchEditor;
  let p = -1;
  ed.state.doc.forEach((n, off) => { if (p < 0 && n.textContent.includes('[^n-a]')) p = off + 1 + n.textContent.indexOf('[^n-a]') + 6; });
  ed.commands.setTextSelection(p);
  ed.commands.focus();
});
await page.keyboard.press('Backspace');
await pausa(300);
verifica('⌫ dopo il numeretto lo cancella intero', !(await file()).includes('fonte[^n-a]') && (await file()).includes('fonte e poi'));
verifica('la nota resta, «senza richiamo»', (await page.$$eval('.pannello-destro .nota-orfana textarea', (l) => l.map((x) => x.value))).join() === 'Prima nota.');
await page.click('.pannello-destro .nota-orfana .elimina-nota');
await pausa(300);
verifica('«Elimina» la toglie dal file', !(await file()).includes('Prima nota.'));
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await pausa(300);
verifica('Ctrl+Z rimette nota e richiamo', (await file()).includes('fonte[^n-a]') && (await file()).includes('[^n-a]: Prima nota.'));

// 9. Frecce: il richiamo si salta in un colpo.
await page.evaluate(() => {
  const ed = window.__branchEditor;
  let p = -1;
  ed.state.doc.forEach((n, off) => { if (p < 0 && n.textContent.includes('[^n-a]')) p = off + 1 + n.textContent.indexOf('[^n-a]'); });
  ed.commands.setTextSelection(p);
  ed.commands.focus();
});
const prima = await page.evaluate(() => window.__branchEditor.state.selection.from);
await page.keyboard.press('ArrowRight');
const dopoFreccia = await page.evaluate(() => window.__branchEditor.state.selection.from);
verifica('→ salta il richiamo in un colpo', dopoFreccia - prima === 6, String(dopoFreccia - prima));

// 10. Struttura: il richiamo si vede com'è scritto.
await page.keyboard.press('Control+Alt+s');
await pausa(200);
const largoS = await page.evaluate(() => document.querySelector('.editor-branch .richiamo').getBoundingClientRect().width);
verifica('nella vista Struttura si vede [^n-a]', largoS > 30, String(largoS));
await page.keyboard.press('Control+Alt+s');

// 11. Ricerca con «Tutto» trova anche nelle note e apre il pannello lì.
await page.keyboard.press('Control+Alt+n');
await pausa(200);
await page.keyboard.press('Control+f');
await page.keyboard.type('Seconda');
await page.click('.segmento.ambito:has-text("Tutto")');
await pausa(300);
verifica('la ricerca trova nella nota', (await page.textContent('.ricerca-elenco')).includes('Nota'));
await page.click('.ricerca-elenco button:has-text("Seconda")');
await pausa(300);
verifica('e apre il pannello Note', await page.isVisible('.pannello-destro'));
await foto('3-ricerca');
await page.keyboard.press('Escape');

// 12. Il file salvato e riaperto non cambia.
f = await file();
await page.evaluate((t) => window.__branchProva.carica(t), f);
await pausa(300);
verifica('salva e riapri: file identico', (await file()) === f);

// 13. Mappa: il pannello Note resta e funziona.
await page.keyboard.press('Control+2');
await pausa(400);
verifica('nella Mappa il pannello Note resta aperto', await page.isVisible('.pannello-destro'));
await foto('4-mappa');

verifica('nessun errore nella pagina', errori.length === 0, errori.join(' | '));
await browser.close();
console.log(tutto ? '\nTutte le prove delle note sono passate.' : '\nALCUNE PROVE NON SONO PASSATE.');
process.exit(tutto ? 0 : 1);
