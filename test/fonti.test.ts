// Fase 2 · pezzo 3: fonti e bibliografia.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Nucleo } from '../src/nucleo/comandi';
import { conteggiTronco } from '../src/nucleo/calcoli';
import { leggiMarkdown, scriviMarkdown } from '../src/motori/traduttore-md';
import { citazioneComposta, daCslJson, leggiBibtex, leggiDoi, leggiFonti, nuovoCodice, ordinaBibliografia, scriviFonti, trovaCitazioni, voceBibliografia, type Fonte } from '../src/motori/bibliografia';

const ESEMPIO = readFileSync('test/esempi/01-esempio-specifica.md', 'utf8');
const doc = (md: string) => leggiMarkdown(md).documento;
const rossi: Fonte = { id: 'rossi2020', type: 'book', author: [{ family: 'Rossi', given: 'Maria' }], title: 'Porti del Mediterraneo', issued: { 'date-parts': [[2020]] }, publisher: 'Il Mulino', 'publisher-place': 'Bologna' };
const art: Fonte = { id: 'bianchi2019', type: 'article-journal', author: [{ family: 'Bianchi', given: 'Luca' }, { family: 'Verdi', given: 'Anna' }], title: 'Navi e merci', 'container-title': 'Rivista storica', volume: '12', issue: '3', page: '45–67', issued: { 'date-parts': [[2019]] }, DOI: '10.1000/xyz' };

describe('fonti nell’intestazione', () => {
  it('legge le references dell’esempio della specifica', () => {
    const f = leggiFonti(doc(ESEMPIO).intestazione);
    expect(f.map((x) => x.id)).toEqual(['rossi2020']);
    expect(f[0].author).toEqual([{ family: 'Rossi', given: 'Maria' }]);
  });
  it('aggiungere una fonte non tocca il resto dell’intestazione', () => {
    const d = doc(ESEMPIO);
    const b = scriviFonti(d.intestazione, [...leggiFonti(d.intestazione), art])!;
    const prima = d.intestazione!.testo.split('references:')[0];
    expect(b.testo.startsWith(prima)).toBe(true);
    expect(leggiFonti(b).map((x) => x.id)).toEqual(['rossi2020', 'bianchi2019']);
    expect(leggiFonti(b)[1]).toEqual(art);
  });
  it('un documento senza intestazione ne riceve una; togliendo l’ultima fonte sparisce', () => {
    const n = new Nucleo(doc('Testo [@rossi2020].\n'));
    n.esegui({ nome: 'ScriviIntestazione', intestazione: scriviFonti(null, [rossi]) });
    const md = scriviMarkdown(n.leggi());
    expect(md.startsWith('---\nreferences:\n  - id: rossi2020\n')).toBe(true);
    expect(leggiFonti(doc(md).intestazione)[0]).toEqual(rossi);
    n.esegui({ nome: 'ScriviIntestazione', intestazione: scriviFonti(n.leggi().intestazione, []) });
    expect(scriviMarkdown(n.leggi())).toBe('Testo [@rossi2020].\n');
    n.annulla();
    n.annulla();
    expect(scriviMarkdown(n.leggi())).toBe('Testo [@rossi2020].\n');
  });
  it('codici nuovi: cognome + anno, senza doppioni', () => {
    expect(nuovoCodice(rossi, [])).toBe('rossi2020');
    expect(nuovoCodice(rossi, ['rossi2020'])).toBe('rossi2020b');
    expect(nuovoCodice({ author: [{ family: 'De Lùca' }], issued: { 'date-parts': [[1999]] } }, [])).toBe('deluca1999');
  });
});

describe('citazioni', () => {
  it('trova le citazioni come Pandoc, non i link né le note', () => {
    const t = 'Vedi [@rossi2020, p. 12] e [vedi @rossi2020; -@bianchi2019]. Un [link](http://x) e una nota[^n-a] e una mail a@b.it.';
    const c = trovaCitazioni(t);
    expect(c.length).toBe(2);
    expect(c[0].voci[0]).toEqual({ codice: 'rossi2020', prima: '', dopo: ', p. 12', senzaAutore: false });
    expect(c[1].voci.map((v) => [v.prima, v.codice, v.senzaAutore])).toEqual([['vedi', 'rossi2020', false], ['', 'bianchi2019', true]]);
  });
  it('composte come nel foglio', () => {
    const f = new Map([[rossi.id, rossi], [art.id, art]]);
    const [a, b] = trovaCitazioni('[@rossi2020, p. 12] [@bianchi2019; @manca]');
    expect(citazioneComposta(a, f).testo).toBe('(Rossi 2020, p. 12)');
    expect(citazioneComposta(b, f)).toEqual({ testo: '(Bianchi e Verdi 2019; ?manca)', mancanti: ['manca'] });
  });
  it('le citazioni non contano come parole', () => {
    expect(conteggiTronco(doc('Due parole [@rossi2020, p. 3].\n')).parole).toBe(2);
  });
});

describe('bibliografia', () => {
  it('voci in ordine di autore, con il titolo in corsivo', () => {
    expect(ordinaBibliografia([rossi, art]).map((f) => f.id)).toEqual(['bianchi2019', 'rossi2020']);
    const v = voceBibliografia(rossi);
    expect(v.map((x) => x.testo).join('')).toBe('Rossi, Maria. 2020. Porti del Mediterraneo. Bologna: Il Mulino.');
    expect(v.find((x) => x.corsivo)?.testo).toBe('Porti del Mediterraneo.');
    expect(voceBibliografia(art).map((x) => x.testo).join('')).toBe('Bianchi, Luca e Anna Verdi. 2019. «Navi e merci». Rivista storica 12 (3): 45–67. https://doi.org/10.1000/xyz');
  });
});

describe('importare', () => {
  it('BibTeX: tipi, autori, accenti, graffe, @string', () => {
    const bib = `@string{ms = "Mondadori"}
% un commento
@Book{eco1980,
  author    = {Eco, Umberto},
  title     = {Il nome della {R}osa},
  publisher = ms,
  address   = {Milano},
  year      = 1980
}
@article{  smith2001,
  author = {John Smith and M{\\"u}ller, Hans and {World Health Organization}},
  title = "Cities \\& ports",
  journal = {Urban Studies}, volume = {38}, number = 4, pages = {123--145},
  year = {2001}, month = mar, doi = {https://doi.org/10.1080/0042}
}`;
    const [a, b] = leggiBibtex(bib);
    expect(a).toEqual({ id: 'eco1980', type: 'book', author: [{ family: 'Eco', given: 'Umberto' }], title: 'Il nome della Rosa', publisher: 'Mondadori', 'publisher-place': 'Milano', issued: { 'date-parts': [[1980]] } });
    expect(b.type).toBe('article-journal');
    expect(b.author).toEqual([{ family: 'Smith', given: 'John' }, { family: 'Müller', given: 'Hans' }, { literal: 'World Health Organization' }]);
    expect([b.title, b['container-title'], b.page, b.issue, b.DOI]).toEqual(['Cities & ports', 'Urban Studies', '123–145', '4', '10.1080/0042']);
    expect(b.issued).toEqual({ 'date-parts': [[2001, 3]] });
  });
  it('CSL JSON di un DOI e DOI scritti in vari modi', () => {
    const j = { type: 'article-journal', title: ['Un titolo <i>vero</i>'], 'container-title': 'Rivista', author: [{ family: 'Neri', given: 'Pia', sequence: 'first' }], 'published-print': { 'date-parts': [[2021, 5]] }, DOI: '10.1/ab', publisher: 'X', 'reference-count': 30 };
    expect(daCslJson(j, 'neri2021')).toEqual({ id: 'neri2021', type: 'article-journal', title: 'Un titolo vero', 'container-title': 'Rivista', author: [{ family: 'Neri', given: 'Pia' }], issued: { 'date-parts': [[2021, 5]] }, DOI: '10.1/ab', publisher: 'X' });
    expect(leggiDoi('https://doi.org/10.1038/nature12373.')).toBe('10.1038/nature12373');
    expect(leggiDoi('doi:10.1000/182')).toBe('10.1000/182');
    expect(leggiDoi('nessuno')).toBeNull();
  });
});
