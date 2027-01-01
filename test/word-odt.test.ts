// Fase 2 · pezzo 5: i file Word e ODT. Si aprono gli archivi e si guarda l'XML che c'è dentro.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { leggiMarkdown } from '../src/motori/traduttore-md';
import { componi, inOdt, inWord, predefinite, stileDa, type CarattereDocumento, type Corredo, type Impostazioni } from '../src/servizi/esportazione';

const nm = 'node_modules/@fontsource/';
const carattere = (famiglia: string, file: string, grassetto = false, corsivo = false): CarattereDocumento => ({ famiglia, grassetto, corsivo, woff: new Uint8Array(readFileSync(nm + file)) });
const CARATTERI = [
  carattere('EB Garamond', 'eb-garamond/files/eb-garamond-latin-400-normal.woff'),
  carattere('EB Garamond', 'eb-garamond/files/eb-garamond-latin-400-italic.woff', false, true),
  carattere('Schibsted Grotesk', 'schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff', true),
  carattere('Martian Mono', 'martian-mono/files/martian-mono-latin-400-normal.woff'),
];
const STILI = ['accademico', 'rapporto', 'articolo', 'narrativa'];
const ESEMPIO = readFileSync('test/esempi/01-esempio-specifica.md', 'utf8');

function crea(md: string, stile: string, cambi: Partial<Impostazioni> = {}, corredo: Partial<Corredo> = {}) {
  const imp = { ...predefinite(stile), ...cambi };
  const c = componi(leggiMarkdown(md).documento, imp, 'prova.md');
  const tutto: Corredo = { caratteri: CARATTERI, immagini: new Map(), pagine: new Map(), ...corredo };
  const apri = (b: Uint8Array) => {
    const f = unzipSync(b);
    return { nomi: Object.keys(f), file: f, testo: (n: string) => strFromU8(f[n]) };
  };
  return { word: apri(inWord(c, imp, stileDa(stile), tutto)), odt: apri(inOdt(c, imp, stileDa(stile), tutto)) };
}

/** Ogni etichetta aperta si chiude, nell'ordine giusto, e gli attributi non si ripetono. */
function benFormato(x: string): string | null {
  const aperte: string[] = [];
  for (const m of x.matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<\?[^>]*\?>|<|&(?!(amp|lt|gt|quot);)/g)) {
    if (m[0].startsWith('<?')) continue;
    if (!m[2]) return `segno fuori posto: ${x.slice(m.index, m.index + 60)}`;
    const nomi = [...m[3].matchAll(/([\w:.-]+)="/g)].map((a) => a[1]);
    if (new Set(nomi).size !== nomi.length) return `attributo ripetuto: ${m[0].slice(0, 120)}`;
    if (m[1]) {
      if (aperte.pop() !== m[2]) return `chiude </${m[2]}> fuori posto`;
    } else if (!m[4]) aperte.push(m[2]);
  }
  return aperte.length ? `mai chiuse: ${aperte.join(' ')}` : null;
}
/** Il testo che si legge, un paragrafo per riga. */
const paragrafiWord = (x: string) => [...x.matchAll(/<w:p>(.*?)<\/w:p>/g)].map((m) => ({ stile: m[1].match(/<w:pStyle w:val="(\w+)"/)?.[1], testo: [...m[1].matchAll(/<w:t [^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join('') }));

const RICCO = `---
title: "Il porto & la <città>"
author: [Ada Bianchi, Ugo Neri]
abstract: Con *corsivo*.
---

# Origini

Primo, con **grassetto**, \`codice\` e una nota.[^n-a]

Secondo capoverso.[^n-a] Vedi la [figura](#p20) e il [sito](https://example.org/a?b=1&c=2).

- uno
  - dentro
- due

Dopo.

4. quattro
5. cinque

> Testo citato. [@rossi, p. 3]

| Anno | Porto |
|---|---|
| 1900 | Genova |

## Moli

Fine.

[^n-a]: Testo della nota.

    Secondo capoverso della nota.
`;

describe('Word e ODT: tutti gli stili', () => {
  for (const stile of STILI)
    it(`${stile}: archivi completi, XML ben formato, solo il tronco`, () => {
      for (const md of [ESEMPIO, RICCO]) {
        const { word, odt } = crea(md, stile);
        expect(word.nomi[0]).toBe('[Content_Types].xml');
        expect(odt.nomi[0]).toBe('mimetype');
        expect(odt.testo('mimetype')).toBe('application/vnd.oasis.opendocument.text');
        for (const a of [word, odt]) {
          expect(a.nomi.filter((n) => n.endsWith('/'))).toEqual([]);
          for (const n of a.nomi.filter((x) => /\.(xml|rels)$/.test(x))) expect(benFormato(a.testo(n)), n).toBeNull();
        }
      }
      const { word, odt } = crea(ESEMPIO, stile);
      for (const x of [word.testo('word/document.xml') + word.testo('word/endnotes.xml'), odt.testo('content.xml')]) {
        expect(x).toContain('Il porto nasce come approdo riparato');
        expect(x).toContain('(Rossi 2020, p. 12)');
        for (const fuori of ['Il porto nasce nel Medioevo.', 'Citazione da parafrasare', 'Materiale tenuto da parte', 'trascinato in attesa', 'Nota di un paragrafo che sta in un']) expect(x).not.toContain(fuori);
        expect(x.indexOf('Porti del Mediterraneo')).toBeGreaterThan(0);
      }
    });
  it('l’aspetto sta negli stili: nel testo nessun carattere, corpo o interlinea', () => {
    for (const stile of STILI) {
      const { word, odt } = crea(RICCO, stile, { indice: true });
      const w = word.testo('word/document.xml');
      expect(w).not.toMatch(/<w:(rFonts|sz) /);
      expect(w).not.toContain('w:line=');
      expect(odt.testo('content.xml').replace(/<office:font-face-decls>.*<\/office:font-face-decls>/, '')).not.toMatch(/fo:font-size|fo:font-family|fo:line-height/);
      // Ogni stile usato esiste.
      const definiti = new Set([...word.testo('word/styles.xml').matchAll(/w:styleId="(\w+)"/g)].map((m) => m[1]));
      for (const m of (w + word.testo('word/endnotes.xml')).matchAll(/<w:(?:pStyle|rStyle|tblStyle) w:val="(\w+)"/g)) expect(definiti.has(m[1]), m[1]).toBe(true);
      const c = odt.testo('content.xml');
      const odtDefiniti = new Set([...(c + odt.testo('styles.xml')).matchAll(/style:name="([^"]+)"/g)].map((m) => m[1]));
      for (const m of c.matchAll(/(?:text|table|draw):style-name="([^"]+)"|style:parent-style-name="([^"]+)"/g)) expect(odtDefiniti.has(m[1] ?? m[2]), m[1] ?? m[2]).toBe(true);
    }
  });
});

describe('Word', () => {
  const { word } = crea(RICCO, 'accademico', {}, { pagine: new Map([['c1', 3], ['c2', 4], ['note', 5]]) });
  const doc = word.testo('word/document.xml');
  const p = paragrafiWord(doc);
  it('ogni paragrafo ha il suo stile', () => {
    const di = (t: string) => p.find((x) => x.testo.startsWith(t))?.stile;
    expect(p.filter((x) => x.testo === 'Origini').map((x) => x.stile)).toEqual(['Heading1']);
    expect(di('Primo, con')).toBe('BodyText');
    expect(di('Secondo capoverso.')).toBe('BodyTextFirstIndent');
    expect(di('uno')).toBe('ListBullet');
    expect(di('dentro')).toBe('ListBullet');
    expect(di('quattro')).toBe('ListNumber');
    expect(di('Testo citato.')).toBe('Quote');
    expect(di('1900')).toBe('NumeroInTabella');
    expect(p.at(-1)).toEqual({ stile: 'TitoloSenzaNumero', testo: 'Note' + '\u00a0'.repeat(2) });
  });
  it('titoli numerati da Word, elenchi che partono dal loro numero', () => {
    const n = word.testo('word/numbering.xml');
    expect(n).toContain('<w:pStyle w:val="Heading2"/><w:lvlText w:val="%1.%2"/>');
    expect(n).toContain('<w:startOverride w:val="4"/>');
    expect(doc).toContain('<w:ilvl w:val="1"/><w:numId w:val="2"/>');
    expect(word.testo('word/styles.xml')).toMatch(/w:styleId="Heading1">.*?<w:numId w:val="1"\/>/);
    // Un ## prima del primo #: Word scriverebbe 0.1, quindi il numero di Branch è scritto a mano.
    const strano = crea('## Prima\n\nTesto.\n\n# Uno\n\nTesto.\n', 'accademico').word.testo('word/document.xml');
    expect(strano).toMatch(/<w:numId w:val="0"\/><\/w:numPr>.*?>1  <\/w:t>.*?>Prima</);
    const solo = crea('## Prima\n\nTesto.\n\n## Dopo\n\nTesto.\n', 'accademico').word;
    expect(solo.testo('word/numbering.xml')).toContain('<w:lvlText w:val="%2"/>');
    expect(solo.testo('word/document.xml')).not.toContain('<w:numId w:val="0"/>');
  });
  it('indice vero, con i numeri di pagina dell’anteprima', () => {
    expect(doc).toContain('TOC \\o "1-2" \\h \\z \\u');
    expect(doc).toMatch(/<w:hyperlink w:anchor="_Toc_c1" w:history="1">.*?PAGEREF _Toc_c1 \\h.*?<w:t xml:space="preserve">3<\/w:t>/);
    expect(doc).toContain('w:name="_Toc_c1"');
    expect(doc).toContain('w:name="_Toc_note"');
  });
  it('note di chiusura vere; il secondo richiamo è un rimando', () => {
    expect(doc.match(/<w:endnoteReference /g)).toHaveLength(1);
    expect(doc).toContain('NOTEREF _Nota_1 \\h');
    const note = word.testo('word/endnotes.xml');
    expect(note).toMatch(/<w:endnote w:id="1">.*Testo della nota\..*Secondo capoverso della nota\./);
    expect(word.testo('word/settings.xml')).toContain('<w:pos w:val="docEnd"/>');
  });
  it('collegamenti: fuori in una nuova relazione, dentro con un segnalibro', () => {
    expect(word.testo('word/_rels/document.xml.rels')).toContain('Target="https://example.org/a?b=1&amp;c=2" TargetMode="External"');
    expect(doc).toContain('<w:hyperlink w:anchor="_Ref_p20">');
  });
  it('caratteri dentro il file, leggibili con la loro chiave', () => {
    const t = word.testo('word/fontTable.xml');
    const chiave = t.match(/<w:font w:name="EB Garamond">.*?<w:embedRegular r:id="(\w+)" w:fontKey="\{([\w-]+)\}"/)!;
    const meta = word.testo('word/_rels/fontTable.xml.rels').match(new RegExp(`Id="${chiave[1]}"[^>]*Target="([^"]+)"`))![1];
    const dati = word.file['word/' + meta].slice();
    const cifre = chiave[2].replace(/-/g, '');
    for (let k = 0; k < 32; k++) dati[k] ^= parseInt(cifre.slice(30 - (k % 16) * 2, 32 - (k % 16) * 2), 16);
    expect([...dati.slice(0, 4)]).toEqual([0, 1, 0, 0]);
    expect(t).toContain('<w:altName w:val="Garamond"/>');
  });
  it('il rosso del Rapporto è un colore del tema, in un posto solo', () => {
    const r = crea(RICCO, 'rapporto').word;
    expect(r.testo('word/theme/theme1.xml')).toContain('<a:accent1><a:srgbClr val="B3332B"/></a:accent1>');
    expect(r.testo('word/document.xml')).toContain('w:fill="B3332B" w:themeFill="accent1"');
    for (const n of ['word/document.xml', 'word/styles.xml', 'word/numbering.xml']) for (const m of r.testo(n).matchAll(/<[^>]*B3332B[^>]*>/g)) expect(m[0]).toContain('accent1');
  });
  it('Narrativa: lo spazio sopra un capitolo è un paragrafo con il suo stile', () => {
    const md = '# Uno\n\nA.\n\n# Due\n\nB.\n';
    const con = (cambi: Partial<Impostazioni>) => crea(md, 'narrativa', cambi).word.testo('word/document.xml');
    const capitolo = (salto: boolean) => `<w:pStyle w:val="SpazioCapitolo"/>${salto ? '' : '<w:pageBreakBefore w:val="0"/>'}</w:pPr></w:p><w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore w:val="0"/>`;
    // Il primo capitolo è già in cima a una pagina: solo il secondo ne apre un'altra.
    const nudo = con({ frontespizio: false, indice: false });
    expect(nudo.split(capitolo(false))).toHaveLength(2);
    expect(nudo.split(capitolo(true))).toHaveLength(2);
    expect(con({ frontespizio: false, indice: true }).split(capitolo(true))).toHaveLength(3);
    expect(crea(md, 'accademico').word.testo('word/styles.xml')).not.toContain('SpazioCapitolo');
  });
  it('immagini: dentro il file se ci sono, altrimenti il nome', () => {
    const md = 'Testo.\n\n![Il molo](https://example.org/molo.png)\n';
    const im = { dati: new Uint8Array([137, 80, 78, 71]), tipo: 'png' as const, larghezza: 1920, altezza: 960 };
    const { word: w, odt } = crea(md, 'accademico', {}, { immagini: new Map([['https://example.org/molo.png', im]]) });
    expect(w.nomi).toContain('word/media/immagine1.png');
    // Larga quanto il testo (150 mm), con le sue proporzioni.
    expect(w.testo('word/document.xml')).toContain('<wp:extent cx="5400000" cy="2700000"/>');
    expect(w.testo('word/document.xml')).toMatch(/SEQ Figura.*Il molo/);
    expect(odt.nomi).toContain('Pictures/immagine1.png');
    expect(odt.testo('content.xml')).toContain('svg:width="150mm" svg:height="75mm"');
    const senza = crea(md, 'accademico');
    expect(senza.word.testo('word/document.xml')).toContain('[Immagine: https://example.org/molo.png]');
    expect(senza.odt.testo('content.xml')).toContain('[Immagine: https://example.org/molo.png]');
  });
});

describe('ODT', () => {
  const { odt } = crea(RICCO, 'accademico');
  const c = odt.testo('content.xml');
  it('stili di LibreOffice, titoli con il loro livello, note raccolte in fondo', () => {
    expect(c).toMatch(/<text:h text:style-name="P\d+" text:outline-level="1">.*?Origini<\/text:h>/);
    expect(c).toMatch(/<text:h text:style-name="Heading_20_2" text:outline-level="2">.*?Moli<\/text:h>/);
    // Introduce un elenco: resta con lui, e per il resto è il suo stile.
    const intro = c.match(/<text:p text:style-name="(P\d+)">Secondo capoverso\./)![1];
    expect(c).toContain(`style:name="${intro}" style:family="paragraph" style:parent-style-name="First_20_line_20_indent"><style:paragraph-properties fo:keep-with-next="always"/>`);
    expect(c).toMatch(/<text:p text:style-name="Quotations">Testo citato\./);
    expect(c.match(/<text:note /g)).toHaveLength(1);
    expect(c).toContain('text:ref-name="nota1">1</text:note-ref>');
    expect(c).toMatch(/<text:section [^>]*text:name="Testo">.*Note<\/text:h><\/text:section><\/office:text>/);
  });
  it('l’indice calcola da sé i numeri di pagina', () => {
    expect(c).toContain('<text:bookmark-ref text:reference-format="page" text:ref-name="_Toc_c1">');
    expect(c).toContain('text:name="_Toc_c1"/>');
  });
  it('elenchi: continuano e partono dal loro numero', () => {
    expect(c).toMatch(/<text:list text:style-name="Numbering_20_1" xml:id="(elenco\d+)"><text:list-item text:start-value="4">.*?<text:list text:style-name="Numbering_20_1" text:continue-list="\1">/);
  });
  it('Narrativa: capitolo su pagina nuova, sottotitolo, primo capoverso senza rientro', () => {
    const n = crea('# Uno\n\n## Sotto\n\nA.\n\nB.\n\n# Due\n\nC.\n', 'narrativa').odt.testo('content.xml');
    expect(n).toMatch(/<text:h text:style-name="Sottotitolo_20_del_20_capitolo" text:outline-level="2">.*?Sotto/);
    expect(n).toContain('<text:p text:style-name="First_20_line_20_indent">B.</text:p>');
    expect(n).toContain('<text:p text:style-name="Inizio_20_capitolo">C.</text:p>');
  });
});
