// Fase 2 · pezzo 4: il documento da esportare e le impostazioni nel file.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { leggiMarkdown, scriviMarkdown, cambiaIntestazione, leggiIntestazione } from '../src/motori/traduttore-md';
import { leggiDati, leggiImpostazioni, mdInHtml, paginaDaEsportare, predefinite, PREDEFINITE, scriviDato, scriviImpostazioni, type Segni } from '../src/servizi/esportazione';

const ESEMPIO = readFileSync('test/esempi/01-esempio-specifica.md', 'utf8');
const doc = (md: string) => leggiMarkdown(md).documento;
const segniFinti: Segni = { nota: (e) => ({ t: 'testo', testo: `[N:${e}]` }), citazione: (m) => ({ t: 'testo', testo: `[C:${m}]` }) };

describe('markdown in HTML', () => {
  it('formattazione, elenchi, tabelle, codice', () => {
    expect(mdInHtml('Un *corsivo* e **grassetto** e ~~via~~ e `x < y`.', segniFinti)).toBe('<p>Un <em>corsivo</em> e <strong>grassetto</strong> e <del>via</del> e <code>x &lt; y</code>.</p>');
    expect(mdInHtml('- uno\n- due', segniFinti)).toBe('<ul><li>uno</li><li>due</li></ul>');
    expect(mdInHtml('3. tre\n4. quattro', segniFinti)).toBe('<ol start="3"><li>tre</li><li>quattro</li></ol>');
    expect(mdInHtml('| a | b |\n|---|--:|\n| 1 | 2 |', segniFinti)).toBe('<figure class="tab"><table><thead><tr><th class="d">a</th><th style="text-align:right">b</th></tr></thead><tbody><tr><td class="d">1</td><td style="text-align:right">2</td></tr></tbody></table></figure>');
    expect(mdInHtml('```\n[@a] <b>\n```', segniFinti)).toBe('<pre><code>[@a] &lt;b&gt;</code></pre>');
  });
  it('note e citazioni passano dai segni; l’HTML scritto a mano no', () => {
    expect(mdInHtml('Testo[^n-a] e [@rossi2020, p. 3].', segniFinti)).toBe('<p>Testo[N:n-a] e [C:[@rossi2020, p. 3]].</p>');
    expect(mdInHtml('Ciao <script>alert(1)</script> fine', segniFinti)).toBe('<p>Ciao alert(1) fine</p>');
    expect(mdInHtml('[x](javascript:alert(1))', segniFinti)).toBe('<p>x</p>');
  });
});

describe('documento da esportare', () => {
  const d = doc(ESEMPIO);
  const p = paginaDaEsportare(d, PREDEFINITE);
  it('solo il tronco: niente alternative né In attesa', () => {
    expect(p.corpo).toContain('Il porto nasce come approdo riparato');
    expect(p.corpo).not.toContain('Il porto nasce nel Medioevo.');
    expect(p.corpo).not.toContain('Citazione da parafrasare');
    expect(p.corpo).not.toContain('Materiale tenuto da parte');
    expect(p.corpo).not.toContain('trascinato in attesa');
    expect(p.corpo).not.toContain('Nota di un paragrafo che sta in un');
  });
  it('citazioni composte, note numerate, bibliografia prima delle note', () => {
    expect(p.corpo).toContain('<cite>(Rossi 2020, p. 12)</cite>');
    expect(p.corpo).toContain('<a class="n" href="#nota-1" id="richiamo-1">1</a>');
    expect(p.corpo).toContain('<div style="break-inside:avoid"><h1 class="x" id="note">Note</h1><p id="nota-1"><b>1</b>Testo della nota, con citazione <cite>(Rossi 2020)</cite>.</p>');
    expect(p.corpo.indexOf('class="bib"')).toBeLessThan(p.corpo.indexOf('class="note"'));
    expect(p.corpo).toMatch(/<\/section><section class="note">.*<\/section><\/main>$/);
    expect(p.corpo).toContain('<p>Rossi, Maria. 2020. <i>Porti del Mediterraneo.</i></p>');
    expect(p.conteggi).toMatchObject({ note: 1, fonti: 1, figure: 1 });
  });
  it('apertura, riassunto, indice, numeri dei titoli, figure numerate (Accademico)', () => {
    const q = paginaDaEsportare(d, PREDEFINITE);
    expect(q.corpo).toContain('<header class="front"><div class="au">Andre</div><div class="ti">Il porto di Genova</div><div class="da">2026-12-17</div></header><section class="ab"><h1 class="x">Abstract</h1><p>Breve storia del porto...</p></section>');
    expect(q.corpo).toContain('<h1 id="c1"><span class="num">1</span>Origini</h1>');
    expect(q.corpo).toMatch(/<nav><h1 class="x">Indice<\/h1><p class="t1"><span class="num">1<\/span><span>Origini<\/span><i><\/i><b><a href="#c1"><\/a><\/b><\/p>.*href="#bibliografia".*href="#note"/);
    expect(q.corpo).toContain('<figure id="p20" class="fig">');
    expect(q.corpo).toContain('<figcaption><b>Figura 1.</b> Il molo vecchio nel 1910</figcaption>');
    expect(q.css).toContain("size:A4;margin:28mm 30mm 30mm 30mm");
  });
  it('gli altri stili: copertina, testata, A5; il titolo nelle testatine', () => {
    const r = paginaDaEsportare(d, predefinite('rapporto'));
    expect(r.corpo).toContain('<header class="front"><div class="ti">Il porto di Genova</div><div class="da">Andre<br>2026-12-17</div></header><section class="ab"><h1 class="x">In sintesi</h1>');
    expect(r.css).toContain("@top-left{content:'Il porto di Genova'");
    expect(r.css).toContain('#b3332b');
    const a = paginaDaEsportare(d, predefinite('articolo'));
    expect(a.corpo).toContain('<header class="front"><div class="ti">Il porto di Genova</div><div class="ab">Breve storia del porto...</div><div class="au">Andre <span>2026-12-17</span></div></header><main>');
    expect(a.corpo).not.toContain('<nav>');
    expect(a.corpo).toContain('<h1 id="c1">Origini</h1>');
    expect(a.css).toContain('body > main { break-before: auto !important; }');
    const due = doc('---\ntitle: T\nauthor: [Andre Murgia, Elisa Carboni]\n---\n\nTesto.\n');
    expect(paginaDaEsportare(due, PREDEFINITE).corpo).toContain('<div class="au">Andre Murgia<br>Elisa Carboni</div>');
    expect(paginaDaEsportare(due, predefinite('rapporto')).corpo).toContain('<div class="da">Andre Murgia<br>Elisa Carboni</div>');
    expect(paginaDaEsportare(due, predefinite('articolo')).corpo).toContain('<div class="au">Andre Murgia e Elisa Carboni</div>');
    const n = paginaDaEsportare(d, predefinite('narrativa'));
    expect(n.css).toContain('size:A5');
    expect(paginaDaEsportare(d, { ...predefinite('rapporto'), frontespizio: false, indice: false }).css).toContain('break-before: auto !important');
    expect(paginaDaEsportare(doc("---\ntitle: \"L'isola\"\n---\n\nTesto.\n"), predefinite('articolo')).css).toContain("content:'L\\'isola'");
  });
  it('bibliografia: tutte o nessuna; le citazioni mancanti si segnalano', () => {
    expect(paginaDaEsportare(d, { ...PREDEFINITE, bibliografia: 'nessuna' }).corpo).not.toContain('Bibliografia');
    const r = paginaDaEsportare(doc('Testo [@manca].\n'), PREDEFINITE);
    expect(r.corpo).toContain('(?manca)');
    expect(r.avvisi[0]).toContain('@manca');
  });
});

describe('impostazioni e dati nel file', () => {
  it('legge quelle dell’esempio e le riscrive senza toccare il resto', () => {
    const d = doc(ESEMPIO);
    const i = leggiImpostazioni(d.intestazione);
    expect(i).toMatchObject({ stile: 'accademico', frontespizio: true, indice: true, numeri: true, figure: false, salvate: true });
    const nuova = scriviImpostazioni(d.intestazione, { ...i, stile: 'rapporto', numeri: false })!;
    expect(nuova.testo).toContain('  esportazione: { stile: rapporto, frontespizio: true, indice: true, figure: false, note: chiusura, csl: chicago-author-date, formato: pdf, numeri: false, bibliografia: citate }');
    expect(nuova.testo).toContain('  slide: { sezioni: capitoli, tema: carta, carattere: serif, formato: 16:9 }');
    expect(nuova.testo.startsWith('---\ntitle: "Il porto di Genova"\nauthor: "Andre"\n')).toBe(true);
    const md = scriviMarkdown({ ...d, intestazione: nuova });
    expect(md.slice(md.indexOf('\n---\n'))).toBe(ESEMPIO.slice(ESEMPIO.indexOf('\n---\n')));
  });
  it('senza intestazione: la crea con branch.formato', () => {
    const b = scriviImpostazioni(null, PREDEFINITE)!;
    expect(leggiIntestazione(b)).toEqual({ branch: { formato: 1, esportazione: { formato: 'pdf', stile: 'accademico', frontespizio: true, indice: true, numeri: true, figure: true, bibliografia: 'citate' } } });
  });
  it('dati del documento: scrivere, togliere, più autori', () => {
    let b = scriviDato(null, 'titolo', 'Il porto');
    b = scriviDato(b, 'autore', 'Andre; Maria Rossi');
    expect(leggiDati(b)).toMatchObject({ titolo: 'Il porto', autore: 'Andre; Maria Rossi' });
    expect(b!.testo).toBe('---\ntitle: Il porto\nauthor:\n  - Andre\n  - Maria Rossi\n---');
    b = scriviDato(b, 'autore', '');
    b = scriviDato(b, 'titolo', ' ');
    expect(b).toBeNull();
    expect(cambiaIntestazione(null, [{ percorso: ['a', 'b'], valore: '' }])).toBeNull();
  });
});
