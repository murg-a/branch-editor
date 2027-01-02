// Fase 2 · pezzo 7: immagini (foglio, Mappa, Cronologia, esportazione), cartelle, Libreria, pacchetto.
// Si lancia con: npm run build && node scripts/prova-immagini.mjs [cartella-foto]
// La cartella del computer è finta: sta nello spazio privato del browser (OPFS), che si comporta
// come una cartella vera. Per averla serve un indirizzo http, quindi la pagina si apre da un
// piccolo server locale.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { unzipSync, strFromU8 } from 'fflate';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const html = readFileSync('dist/index.html');
const server = createServer((_q, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html));
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/`;
const cartellaFoto = process.argv[2];
const browser = await chromium.launch();
const errori = [];
let tutto = true;
const verifica = (nome, ok, d = '') => {
  tutto &&= !!ok;
  console.log(`${ok ? 'SÌ' : 'NO'}  ${nome}${d !== '' ? '  — ' + d : ''}`);
};

/** Un PNG di un colore solo. */
function png(l, a, [r, g, b]) {
  const pezzo = (tipo, dati) => {
    const t = Buffer.concat([Buffer.from(tipo), dati]);
    const out = Buffer.alloc(t.length + 8);
    out.writeUInt32BE(dati.length);
    t.copy(out, 4);
    out.writeUInt32BE(crc32(t), t.length + 4);
    return out;
  };
  const testa = Buffer.alloc(13);
  testa.writeUInt32BE(l, 0);
  testa.writeUInt32BE(a, 4);
  testa.set([8, 2, 0, 0, 0], 8);
  const righe = Buffer.concat(Array.from({ length: a }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: l }, () => [r, g, b]).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pezzo('IHDR', testa), pezzo('IDAT', deflateSync(righe)), pezzo('IEND', Buffer.alloc(0))]);
}
const rossa = png(400, 240, [176, 48, 40]);
const blu = png(300, 300, [40, 80, 150]);
const verde = png(240, 360, [60, 120, 80]);
const file = (name, buffer, mimeType = 'image/png') => ({ name, buffer, mimeType });

const contesto = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
await contesto.addInitScript(() => {
  // Le finestre del sistema, finte: la cartella e il file da usare si scelgono nella prova.
  const radice = () => navigator.storage.getDirectory();
  const cartella = async (p) => {
    let m = await radice();
    for (const x of p.split('/').filter(Boolean)) m = await m.getDirectoryHandle(x, { create: true });
    return m;
  };
  window.__cartella = cartella;
  window.__scelte = { cartella: 'Scritti', file: 'Scritti/prova.md' };
  window.__chieste = [];
  window.showDirectoryPicker = async (o) => (window.__chieste.push(o.id), cartella(window.__scelte.cartella));
  const filePer = async (o, crea) => {
    const p = window.__scelte.file.split('/');
    return (await cartella(p.slice(0, -1).join('/'))).getFileHandle(p.at(-1), { create: crea });
  };
  window.showSaveFilePicker = (o) => (window.__scelte.scarica ? Promise.reject(new Error('no')) : filePer(o, true));
  window.showOpenFilePicker = async (o) => [await filePer(o, false)];
  // Il permesso, come dopo aver chiuso e riaperto il browser.
  const vero = FileSystemDirectoryHandle.prototype;
  if (localStorage.getItem('permesso') === 'chiuso') {
    window.__richieste = 0;
    let ok = false;
    FileSystemHandle.prototype.queryPermission = async () => (ok ? 'granted' : 'prompt');
    FileSystemHandle.prototype.requestPermission = async () => ((ok = true), window.__richieste++, 'granted');
  }
  window.__leggi = async (p) => {
    const q = p.split('/');
    try {
      const f = await (await (await cartella(q.slice(0, -1).join('/'))).getFileHandle(q.at(-1))).getFile();
      return /\.md$/.test(p) ? await f.text() : f.size;
    } catch {
      return null;
    }
  };
  window.__scrivi = async (p, dati) => {
    const q = p.split('/');
    const w = await (await (await cartella(q.slice(0, -1).join('/'))).getFileHandle(q.at(-1), { create: true })).createWritable();
    await w.write(typeof dati === 'string' ? dati : new Uint8Array(dati));
    await w.close();
  };
});
const nuovaPagina = async (coda = '#prove') => {
  const p = await contesto.newPage();
  p.on('pageerror', (e) => errori.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto(url + coda);
  await p.waitForSelector('.editor-branch');
  return p;
};
let page = await nuovaPagina();
const foto = async (nome) => cartellaFoto && page.screenshot({ path: `${cartellaFoto}/${nome}.png` });
const pausa = (ms = 200) => page.waitForTimeout(ms);
const testo = () => page.evaluate(() => window.__branchFile());
const carica = async (t) => { await page.evaluate((x) => window.__branchProva.carica(x), t); await pausa(250); };
const avviso = () => page.$$eval('.avviso', (l) => l.map((x) => x.textContent).join(' | '));
const scegliendo = async (fa, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), fa()]); await fc.setFiles(file); await pausa(300); };
/** Le immagini che si vedono davvero dentro un elemento. */
const viste = (dove = '.editor-branch .corpo-riga .figura') => page.$$eval(dove + ' img', (l) => l.map((i) => (i.complete ? `${i.naturalWidth}x${i.naturalHeight}` : 'no')));
const suFile = async (bersaglio, evento, lista, altro = {}) =>
  page.evaluate(
    async ([b, ev, l, x]) => {
      const d = new DataTransfer();
      for (const f of l) d.items.add(new File([new Uint8Array(f.dati)], f.name, { type: f.mimeType }));
      if (x.testo) d.setData('text/plain', x.testo);
      const el = document.querySelector(b);
      const r = el.getBoundingClientRect();
      const y = x.y === 'sotto' ? r.bottom - 3 : x.y === 'sopra' ? r.top + 3 : r.top + r.height / 2;
      el.dispatchEvent(ev === 'paste' ? new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }) : new DragEvent(ev, { dataTransfer: d, bubbles: true, cancelable: true, clientX: r.left + 30, clientY: y }));
    },
    [bersaglio, evento, lista.map((f) => ({ name: f.name, mimeType: f.mimeType, dati: [...f.buffer] })), altro],
  );

// 1. Nel foglio.
await pausa(300);
verifica('l’esempio mostra la sua immagine, con la didascalia sotto', (await viste()).join() === '840x525' && (await page.textContent('.riga.con-figura .centro')) === 'Il molo vecchio nel 1910');
await carica('# Torri\n\nPrima.\n\nDopo.\n');
await page.click('.riga >> nth=0');
await scegliendo(() => page.keyboard.press('Control+Alt+i'), file('Torre Rossa (1).png', rossa));
verifica('Ctrl+Alt+I: l’immagine va sotto il paragrafo, come paragrafo suo', (await testo()) === '# Torri\n\nPrima.\n\n![](immagini/torre-rossa-1.png)\n\nDopo.\n' && (await viste()).join() === '400x240', await testo());
await page.keyboard.type('La *torre* [rossa_');
verifica('il cursore è già nella didascalia; i segni scritti non la rompono', (await testo()).includes('![La *torre* \\[rossa_](immagini/torre-rossa-1.png)'), await testo());
await foto('01-foglio');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
verifica('Ctrl+Z toglie la didascalia, poi l’immagine in un passo solo', (await testo()) === '# Torri\n\nPrima.\n\nDopo.\n', await testo());
await page.keyboard.press('Control+y');
await pausa();
verifica('Ctrl+Y la rimette, e si vede', (await viste()).length === 1);

await carica('Uno.\n\nDue.\n');
await page.click('.riga >> nth=0');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await suFile('.editor-branch', 'paste', [file('image.png', blu)]);
await pausa(300);
verifica('un’immagine incollata riempie il paragrafo vuoto', (await testo()) === 'Uno.\n\n![](immagini/immagine.png)\n\nDue.\n', await testo());
await suFile('.editor-branch', 'paste', [file('image.png', blu)], { testo: 'solo testo' });
await pausa();
verifica('se negli appunti c’è anche del testo (Word), vince il testo', (await testo()).includes('![solo testo](immagini/immagine.png)'), await testo());
await suFile('.riga >> nth=0'.split(' >>')[0], 'drop', [file('image.png', verde), file('image.png', blu)], { y: 'sopra' });
await pausa(400);
verifica('due immagini trascinate: una nuova prende un altro nome, quella che c’è già si riusa', (await testo()).startsWith('![](immagini/immagine-2.png)\n\n![](immagini/immagine.png)\n\nUno.'), await testo());
await suFile('.riga', 'drop', [file('nota.png', Buffer.from('non è un’immagine'))]);
await pausa(300);
verifica('un file che non è un’immagine: lo si dice, il testo non cambia', (await avviso()).includes('non sa mostrare') && !(await testo()).includes('nota.png'));

// 2. Tastiera attorno alle immagini.
await carica('![Foto](https://example.invalid/a.png)\n\nSotto.\n');
await page.click('.riga.con-figura .centro');
await page.keyboard.press('ArrowUp');
await page.keyboard.type('In cima.');
verifica('↑ dalla prima immagine: un paragrafo sopra', (await testo()).startsWith('In cima.\n\n![Foto]'), await testo());
await page.click('.riga.con-figura .centro');
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
await page.keyboard.press('Enter');
await page.keyboard.type('Prima.');
verifica('⌫ all’inizio di una didascalia scritta non fa danni; Invio apre una riga sopra', (await testo()).startsWith('In cima.\n\nPrima.\n\n![Foto]'), await testo());
await page.click('.riga:last-child .centro');
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
await page.keyboard.type('!');
verifica('⌫ dal testo sotto porta in fondo alla didascalia, senza unire', (await testo()).includes('![Foto!](https://example.invalid/a.png)\n\nSotto.'), await testo());
await page.keyboard.press('Enter');
await page.keyboard.type('In mezzo.');
verifica('Invio in fondo alla didascalia: un paragrafo sotto', (await testo()).includes('a.png)\n\nIn mezzo.\n\nSotto.'));
await page.click('.riga.con-figura .centro');
await page.keyboard.press('End');
for (let k = 0; k < 6; k++) await page.keyboard.press('Backspace');
verifica('⌫ nella didascalia vuota toglie l’immagine', !(await testo()).includes('!['), await testo());
await carica('Testo.\n');
await page.click('.riga');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('![A mano](immagini/torre.png)');
await page.keyboard.press('Enter');
await page.keyboard.type('Sotto.');
await pausa();
verifica('![…](…) scritto a mano e Invio: diventa un’immagine (qui manca il file)', (await page.$$('.riga.con-figura')).length === 1 && (await page.textContent('.figura-manca')).includes('immagini/torre.png') && (await testo()).endsWith('![A mano](immagini/torre.png)\n\nSotto.\n'), await testo());
await foto('02-manca');
await scegliendo(() => page.click('.figura-rimedi button:has-text("Scegli il file")'), file('altro nome.png', rossa));
verifica('«Scegli il file…» la ritrova senza cambiare il testo', (await viste()).join() === '400x240' && (await testo()).includes('(immagini/torre.png)'));
await page.click('.editor-branch');
await page.keyboard.press('Control+a');
await page.keyboard.press('Backspace');
verifica('Ctrl+A ⌫ cancella anche le immagini', (await testo()).trim() === '', await testo());

// 3. Cambia, togli, alternative.
await carica('![Torre](immagini/x.png)\n\nFine.\n');
await page.hover('.riga.con-figura');
await page.click('.riga.con-figura .centro', { button: 'right' });
verifica('clic destro su un’immagine: Cambia e Togli', (await page.$$('.menu-contestuale .voce:has-text("Cambia immagine"), .menu-contestuale .voce:has-text("Togli immagine")')).length === 2);
await scegliendo(() => page.click('.menu-contestuale .voce:has-text("Cambia immagine")'), file('blu.png', blu));
verifica('Cambia: un’altra immagine, stessa didascalia', (await testo()).startsWith('![Torre](immagini/blu.png)') && (await viste()).join() === '300x300');
await page.click('.riga.con-figura .centro');
await page.hover('.riga.con-figura .centro');
await page.click('.riga.con-figura .azioni-riga .piu');
await pausa();
await scegliendo(() => page.click('.anteprima:not([hidden]) .metti-immagine'), file('verde.png', verde));
await page.fill('.anteprima:not([hidden]) textarea', 'Un’altra [torre');
await pausa();
verifica('un’alternativa può essere un’immagine, con la sua didascalia', (await testo()).includes('![Un’altra \\[torre](immagini/verde.png)') && (await viste('.anteprima:not([hidden])')).join() === '240x360', await testo());
await foto('03-alternativa');
await page.keyboard.press('Escape');
await page.click('.riga.con-figura .freccia.dx');
await page.click('.riga.con-figura .freccia.dx');
await pausa();
verifica('› due volte: l’altra immagine va al centro', (await viste()).join() === '240x360');
await page.hover('.riga.con-figura .figura img');
await page.click('.figura-azioni button:has-text("Togli")');
verifica('Togli: resta la didascalia come testo, le alternative non si toccano', (await page.textContent('.riga .centro')) === 'Un’altra [torre' && (await testo()).includes('immagini/blu.png'));
// Ricerca nelle didascalie.
await carica('![Il faro](immagini/blu.png)\n\nUn faro.\n');
await page.keyboard.press('Control+h');
await page.keyboard.type('faro');
await pausa();
verifica('la ricerca trova le parole nella didascalia', (await page.$$('.editor-branch .trovato')).length === 2);
await page.fill('.ricerca input >> nth=1', 'faro ]');
await page.click('.ricerca button:has-text("Tutti")');
await pausa(300);
verifica('sostituire non rompe l’immagine', (await page.$$('.riga.con-figura')).length === 1 && (await page.textContent('.riga.con-figura .centro')) === 'Il faro ]', await testo());
await page.keyboard.press('Escape');

// 4. Accanto al file: si salva, si indica la cartella, le immagini vanno lì.
await carica('# Porto\n\nTesto.\n');
await page.click('.riga');
await scegliendo(() => page.keyboard.press('Control+Alt+i'), file('molo.png', rossa));
await page.evaluate(() => (window.__scelte.file = 'Scritti/Porto/porto.md'));
await page.keyboard.press('Control+s');
await page.waitForSelector('.avviso.con-azioni');
verifica('dopo Ctrl+S: la domanda su dove mettere le immagini', (await avviso()).includes('porto.md') && (await avviso()).includes('ancora solo nel browser'));
await foto('04-domanda');
await page.evaluate(() => (window.__scelte.cartella = 'Altrove'));
await page.click('.avviso .primaria');
await pausa(300);
verifica('cartella sbagliata: lo si dice, e la domanda resta', (await avviso()).includes('non è nella cartella «Altrove»') && (await page.$('.avviso.con-azioni')));
await page.evaluate(() => (window.__scelte.cartella = 'Scritti/Porto'));
await page.click('.avviso .primaria');
await pausa(400);
verifica('cartella giusta: l’immagine è accanto al file', (await page.evaluate(() => window.__leggi('Scritti/Porto/immagini/molo.png'))) === rossa.length && !(await page.$('.avviso.con-azioni')));
await page.click('.riga:last-child');
await scegliendo(() => page.keyboard.press('Control+Alt+i'), file('barca.png', blu));
await pausa(2200);
verifica('le seguenti ci vanno da sole, con il salvataggio automatico', (await page.evaluate(() => window.__leggi('Scritti/Porto/immagini/barca.png'))) === blu.length && (await page.evaluate(() => window.__leggi('Scritti/Porto/porto.md'))).includes('(immagini/barca.png)'));
// Un file con lo stesso nome, mai visto da Branch, non si sovrascrive.
await page.evaluate((d) => window.__scrivi('Scritti/Porto/immagini/vela.png', d), [...verde]);
await scegliendo(() => page.keyboard.press('Control+Alt+i'), file('vela.png', rossa));
await pausa(2200);
verifica('un file che c’è già non si tocca: la nuova prende un altro nome', (await page.evaluate(() => window.__leggi('Scritti/Porto/immagini/vela.png'))) === verde.length && (await page.evaluate(() => window.__leggi('Scritti/Porto/immagini/vela-2.png'))) === rossa.length && (await page.evaluate(() => window.__leggi('Scritti/Porto/porto.md'))).includes('(immagini/vela-2.png)'), await testo());
// Salva con nome altrove: le immagini seguono.
await page.evaluate(() => (window.__scelte.file = 'Scritti/Copia/porto.md', window.__scelte.cartella = 'Scritti'));
await page.keyboard.press('Control+Shift+s');
await page.waitForSelector('.avviso.con-azioni');
await page.click('.avviso .primaria');
await pausa(500);
verifica('Salva con nome in un’altra cartella: le immagini vanno anche lì', (await page.evaluate(() => window.__leggi('Scritti/Copia/immagini/molo.png'))) === rossa.length && (await page.evaluate(() => window.__leggi('Scritti/Copia/immagini/barca.png'))) === blu.length);

// 5. Libreria.
await page.evaluate(async () => {
  await window.__scrivi('Scritti/Racconti/Il faro.md', '# Il faro\n\n![Luce](../luce.png)\n');
  await window.__scrivi('Scritti/Racconti/Capitolo 10.md', 'Dieci.\n');
  await window.__scrivi('Scritti/Racconti/Capitolo 2.md', 'Due.\n');
  await window.__scrivi('Scritti/Appunti.md', 'Appunti.\n');
  await window.__scrivi('Scritti/foto.txt', 'no');
});
await page.evaluate((d) => window.__scrivi('Scritti/luce.png', d), [...verde]);
await page.keyboard.press('Control+Shift+Backslash');
await page.waitForSelector('.pannello-libreria');
verifica('Ctrl+Maiusc+\\ apre la Libreria, con l’invito a scegliere la cartella', (await page.textContent('.pannello-libreria')).includes('Scegli la cartella…'));
await page.click('.bottone-libreria');
await page.waitForSelector('[data-voce-libreria="Appunti.md"]');
const voci = () => page.$$eval('.elenco-libreria > div[role="group"] [data-voce-libreria]', (l) => l.map((x) => x.dataset.voceLibreria));
verifica('cartelle e documenti in ordine (2 prima di 10), solo i .md', (await voci()).join() === 'Copia,Copia/porto.md,Porto,Porto/porto.md,Racconti,Racconti/Capitolo 2.md,Racconti/Capitolo 10.md,Racconti/Il faro.md,Appunti.md', (await voci()).join());
verifica('il documento aperto è segnato', (await page.getAttribute('.voce-libreria.attuale', 'data-voce-libreria')) === 'Copia/porto.md');
await foto('05-libreria');
await page.click('[data-voce-libreria="Racconti/Il faro.md"]');
await pausa(500);
verifica('un clic lo apre, con la sua immagine (anche fuori dalla sottocartella), senza altre domande', (await page.textContent('.nome-documento')) === 'Il faro' && (await viste()).join() === '240x360' && (await page.getAttribute('.voce-libreria.attuale', 'data-voce-libreria')) === 'Racconti/Il faro.md', (await viste()).join());
await page.click('[data-voce-libreria="Racconti"]');
verifica('una cartella si richiude', !(await voci()).some((x) => x.startsWith('Racconti/')));
await page.click('[data-voce-libreria="Racconti"]');
await page.fill('.filtro-libreria', 'capitolo 1');
verifica('la ricerca filtra i nomi', (await page.$$eval('.elenco-libreria > .voce-libreria', (l) => l.map((x) => x.dataset.voceLibreria))).join() === 'Racconti/Capitolo 10.md');
await page.fill('.filtro-libreria', '');
await page.hover('[data-voce-libreria="Racconti"]');
await page.click('.riga-cartella:has([data-voce-libreria="Racconti"]) .aggiungi-qui');
await page.keyboard.type('Scena: uno?');
await page.keyboard.press('Enter');
await pausa(500);
verifica('+ crea un documento nella sottocartella e lo apre vuoto', (await page.getAttribute('.voce-libreria.attuale', 'data-voce-libreria')) === 'Racconti/Scena uno.md' && (await testo()).trim() === '');
await page.click('.editor-branch');
await page.keyboard.type('Ciao.');
await scegliendo(() => page.keyboard.press('Control+Alt+i'), file('scena.png', blu));
await page.click('[data-voce-libreria="Appunti.md"]');
await pausa(600);
verifica('cambiando documento subito, il testo e le immagini di prima sono già salvati', (await page.evaluate(() => window.__leggi('Scritti/Racconti/Scena uno.md'))) === 'Ciao.\n\n![](immagini/scena.png)\n' && (await page.evaluate(() => window.__leggi('Scritti/Racconti/immagini/scena.png'))) === blu.length && (await testo()) === 'Appunti.\n', String(await page.evaluate(() => window.__leggi('Scritti/Racconti/Scena uno.md'))));
await page.click('.piede-libreria button:has-text("Nuovo")');
await page.keyboard.type('Appunti');
await page.keyboard.press('Enter');
await pausa(300);
verifica('un nome che c’è già si rifiuta', (await avviso()).includes('c’è già'));
await page.keyboard.press('Escape');
await page.click('.pannello-sinistro [role="tab"]:has-text("Indice")');
verifica('le schede Indice e Libreria si alternano', !!(await page.$('.pannello-indice')) && !(await page.$('.libreria')));
await page.click('[data-voce-libreria]').catch(() => {});

// 6. Il browser si riapre: la cartella chiede di nuovo il permesso.
await page.evaluate(() => window.__branchProva.riprendi && localStorage.setItem('permesso', 'chiuso'));
await page.click('.pannello-sinistro [role="tab"]:has-text("Libreria")');
await page.click('[data-voce-libreria="Porto/porto.md"]');
await pausa(600);
await page.close();
page = await nuovaPagina('#prove#riprendi');
await pausa(700);
verifica('riaprendo, il documento torna con le sue immagini (dalla copia del browser)', (await viste()).join() === '400x240,300x300,400x240' && (await page.evaluate(() => window.__richieste)) === 0, (await viste()).join());
await page.keyboard.press('Control+Shift+Backslash');
await page.waitForSelector('.bottone-libreria');
verifica('la Libreria propone «Riapri», senza scegliere di nuovo', (await page.textContent('.bottone-libreria')).includes('Scritti') && (await page.$$('.recenti-libreria .voce-libreria')).length > 1);
await foto('06-riapri');
await page.click('.bottone-libreria');
await page.waitForSelector('[data-voce-libreria="Appunti.md"]');
verifica('un clic e i documenti tornano', (await page.evaluate(() => window.__chieste.length)) === 0);
await page.evaluate(() => localStorage.removeItem('permesso'));

// 7. Pacchetto.
await page.evaluate(() => (window.__scelte.scarica = true));
await page.click('.titolo-documento');
const [giu] = await Promise.all([page.waitForEvent('download'), page.click('.menu-documento .voce:has-text("Esporta pacchetto")')]);
const zip = readFileSync(await giu.path());
const dentro = unzipSync(new Uint8Array(zip));
verifica('Esporta pacchetto: il documento e le sue immagini in una cartella', giu.suggestedFilename() === 'porto.zip' && Object.keys(dentro).sort().join() === 'porto/immagini/barca.png,porto/immagini/molo.png,porto/immagini/vela-2.png,porto/porto.md' && strFromU8(dentro['porto/porto.md']) === (await testo()), Object.keys(dentro).join());
await carica('Altro.\n');
await suFile('.scorrimento', 'drop', [file('porto.zip', zip, 'application/zip')]);
await pausa(700);
verifica('lo stesso pacchetto, trascinato sulla pagina, si riapre intero', (await viste()).join() === '400x240,300x300,400x240' && (await avviso()).includes('con le sue 3 immagini'), await avviso());
await suFile('.scorrimento', 'drop', [file('rotto.zip', Buffer.from('ciao'), 'application/zip')]);
await pausa(300);
verifica('un .zip rovinato: lo si dice, il documento resta', (await avviso()).includes('rovinato') && (await viste()).length === 3);

// 8. Mappa.
await page.click('.chiudi-pannello');
await page.keyboard.press('Control+2');
await pausa(500);
verifica('nella Mappa le immagini si vedono in piccolo', (await viste('.tronco')).length === 3);
await suFile('.mappa-area', 'drop', [file('nuova.png', verde)]);
await pausa(400);
verifica('un’immagine lasciata sulla Mappa va In attesa', (await viste('.colonna-attesa')).join() === '240x360' && (await testo()).includes('![](immagini/nuova.png)'));
await page.dblclick('.colonna-attesa .ramo');
await page.fill('.comparsa textarea', 'Didascalia nuova');
await pausa();
verifica('nell’editor a comparsa si scrive la didascalia', (await testo()).includes('![Didascalia nuova](immagini/nuova.png)') && (await viste('.comparsa')).length === 1);
await foto('07-mappa');
await page.keyboard.press('Escape');
await page.click('.pulsante[aria-label="Riduci"]').catch(() => page.keyboard.press('Control+-'));
await pausa();
await foto('08-mappa-piccola');

// 9. Esporta.
await page.keyboard.press('Control+1');
await page.click('.riga.con-figura .centro');
await page.keyboard.type('Il molo');
await page.keyboard.press('Control+Shift+e');
await page.waitForFunction(() => document.querySelector('.finestra-esporta iframe')?.contentDocument?.querySelectorAll('.pagedjs_page figure img').length === 3, null, { timeout: 15000 });
await pausa(800);
const stampate = await page.evaluate(() => [...document.querySelector('.finestra-esporta iframe').contentDocument.querySelectorAll('figure')].filter((f) => f.textContent.trim()).map((f) => `${f.querySelector('img')?.naturalWidth} ${f.textContent}`));
verifica('nell’anteprima del PDF ci sono le immagini e «Figura 1. Il molo»', stampate.length === 3 && stampate[0].startsWith('400 ') && stampate[0].includes('Figura 1.') && stampate[0].includes('Il molo'), stampate.join(' | '));
await foto('09-esporta');
for (const [formato, prefisso, estensione] of [['Word', 'word/media/', 'docx'], ['ODT', 'Pictures/', 'odt']]) {
  await page.click(`.finestra-esporta :is(button, label):has-text("${formato}")`);
  await pausa(300);
  const [f] = await Promise.all([page.waitForEvent('download'), page.click('.finestra-esporta button:has-text("Salva")')]);
  const x = unzipSync(new Uint8Array(readFileSync(await f.path())));
  const nomi = Object.keys(x).filter((n) => n.startsWith(prefisso));
  verifica(`in ${formato} le immagini sono dentro il file`, f.suggestedFilename().endsWith(estensione) && nomi.length === 3 && nomi.some((n) => x[n].length === rossa.length), nomi.join());
  if (cartellaFoto) await f.saveAs(`${cartellaFoto}/porto.${estensione}`);
}
await page.keyboard.press('Escape');

// 10. Cronologia.
await carica('# Foto\n\n![Torre](immagini/torre-vecchia.png)\n\nFine.\n');
await scegliendo(() => page.click('.figura-rimedi button:has-text("Scegli il file")'), file('a.png', rossa));
await page.click('.riga.con-figura .centro', { button: 'right' });
await scegliendo(() => page.click('.menu-contestuale .voce:has-text("Cambia immagine")'), file('blu.png', blu));
await pausa(400);
await page.keyboard.press('Control+Alt+h');
await page.click('.voce-versione[data-versione]');
await pausa(500);
verifica('la Cronologia mostra l’immagine di allora accanto a quella di adesso', (await viste('.figure-confronto .tolto')).join() === '400x240' && (await viste('.figure-confronto .aggiunto')).join() === '300x300', (await viste('.figure-confronto')).join());
await foto('10-cronologia');
await page.keyboard.press('Escape');

// 11. Un browser che non apre cartelle (Firefox, telefono).
{
  const c = await browser.newContext({ viewport: { width: 390, height: 800 }, acceptDownloads: true });
  await c.addInitScript(() => { delete window.showDirectoryPicker; delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  page = await c.newPage();
  page.on('pageerror', (e) => errori.push(e.message));
  await page.goto(url + '#prove');
  await page.waitForSelector('.editor-branch');
  await pausa(300);
  await page.locator('.riga.con-figura').scrollIntoViewIfNeeded();
  await foto('11-telefono');
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  await pausa(300);
  verifica('dove si scarica soltanto: un avviso manda al pacchetto .zip', (await avviso()).includes('Esporta pacchetto'));
  await page.keyboard.press('Control+Shift+Backslash');
  await pausa(300);
  verifica('e la Libreria spiega che cosa serve', (await page.textContent('.pannello-libreria')).includes('serve Chrome o Edge'));
  await foto('12-telefono-libreria');
  await c.close();
}

verifica('nessun errore nella pagina', errori.filter((e) => !/example\.invalid|ERR_NAME_NOT_RESOLVED|ERR_TUNNEL|ERR_FAILED|net::/.test(e)).length === 0, errori.slice(0, 3).join(' | '));
console.log(tutto ? '\nTutto bene.' : '\nQualcosa non va.');
await browser.close();
server.close();
process.exit(tutto ? 0 : 1);
