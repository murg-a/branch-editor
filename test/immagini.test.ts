import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { Nucleo } from '../src/nucleo/comandi';
import type { Riga } from '../src/nucleo/modello';
import { conDidascalia, conPercorsi, immaginiDelDocumento, leggiMarkdown, partiImmagine, percorsoImmagine, scriviImmagine, scriviMarkdown, testoVisibile } from '../src/motori/traduttore-md';
import { nomePulito } from '../src/servizi/immagini';
import * as pacchetto from '../src/servizi/pacchetto';
import { confronta } from '../src/servizi/cronologia';
import { componi, mdInHtml, paginaDaEsportare, predefinite } from '../src/servizi/esportazione';
import { versoJpeg } from '../src/servizi/esportazione/foto';

const doc = (md: string) => leggiMarkdown(md).documento;
const tipi = (md: string) => doc(md).corpo.map((e) => (e.tipo === 'riga' ? e.centro?.tipo : 'titolo'));

describe('Immagini nel markdown', () => {
  it('divide la didascalia dal resto, che torna identico', () => {
    for (const [md, didascalia, src] of [
      ['![Il molo](immagini/molo.jpg)', 'Il molo', 'immagini/molo.jpg'],
      ['![](a.png)', '', 'a.png'],
      ['![Foto [di lato] *bella*](<con spazi (1).jpg> "Titolo")', 'Foto [di lato] *bella*', 'con spazi (1).jpg'],
      ['![Il molo[^n-ab12] [@rossi2020, p. 3]](molo.jpg)', 'Il molo[^n-ab12] [@rossi2020, p. 3]', 'molo.jpg'],
      ['![a \\] b](x(1).png)', 'a \\] b', 'x(1).png'],
    ] as const) {
      const p = partiImmagine(md)!;
      expect([p.didascalia, p.src]).toEqual([didascalia, src]);
      expect(conDidascalia(p, p.didascalia)).toBe(md);
      expect(tipi(md + '\n')).toEqual(['immagine']);
      expect(scriviMarkdown(doc(md + '\n'))).toBe(md + '\n');
    }
    for (const md of ['testo ![a](b)', '![a](b) testo', '![a]', '![a](', '[a](b)', '![a]()']) expect(partiImmagine(md)).toBeNull();
  });
  it('una didascalia qualsiasi non rompe l’immagine', () => {
    const p = partiImmagine('![](molo.jpg)')!;
    for (const d of ['foto [1', 'foto 1]', ']([', 'finisce con \\', '[^n-a1] e ]', 'a [b] c', 'due\nrighe', '**grassetto**']) {
      const md = conDidascalia(p, d);
      expect(partiImmagine(md)?.src, d).toBe('molo.jpg');
      expect(tipi(md + '\n'), d).toEqual(['immagine']);
    }
    expect(conDidascalia(p, '[^n-a1] e ]')).toBe('![[^n-a1] e \\]](molo.jpg)');
  });
  it('i percorsi: solo quelli accanto al documento', () => {
    expect(percorsoImmagine('./immagini/../foto/Il%20molo.jpg')).toBe('foto/Il molo.jpg');
    expect(percorsoImmagine('../foto/a.jpg')).toBe('../foto/a.jpg');
    expect(percorsoImmagine('100%.png')).toBe('100%.png');
    for (const s of ['https://example.org/a.png', 'data:image/png;base64,AA', '/etc/a.png', 'C:\\a.png', '#a', '..']) expect(percorsoImmagine(s)).toBeNull();
    expect(scriviImmagine('foto/Il molo.jpg', 'Il molo')).toBe('![Il molo](<foto/Il molo.jpg>)');
    expect(nomePulito('Città sul mare (1910).JPG')).toBe('citta-sul-mare-1910');
    expect(nomePulito('image.png')).toBe('immagine');
  });
  it('elenco delle immagini usate, e percorsi cambiati', () => {
    const d = doc('![A](a.png)\n\nFrase con ![b](./b.png) dentro.\n\n```\n![c](c.png)\n```\n\n![D](https://example.org/d.png)\n\n![A di nuovo](a.png)\n');
    expect(immaginiDelDocumento(d)).toEqual(['a.png', 'b.png']);
    const n = conPercorsi(d, new Map([['a.png', 'a 2.png']]));
    expect(scriviMarkdown(n)).toBe('![A](<a 2.png>)\n\nFrase con ![b](./b.png) dentro.\n\n```\n![c](c.png)\n```\n\n![D](https://example.org/d.png)\n\n![A di nuovo](<a 2.png>)\n');
    expect(n.corpo[1]).toBe(d.corpo[1]);
  });
  it('quello che si legge (e si cerca) è la didascalia', () => {
    const v = testoVisibile('![Il *molo*](a.png)', 'immagine');
    expect(v.testo).toBe('Il molo');
    expect('![Il *molo*](a.png)'.slice(v.mappa[3], v.mappa[6] + 1)).toBe('molo');
  });
});

describe('Immagini e comandi', () => {
  it('un testo e un’immagine non si uniscono; una riga vuota sì', () => {
    const n = new Nucleo(doc('Sopra.\n\n![M](m.png)\n\nSotto.\n'));
    const id = (k: number) => n.leggi().corpo[k].id;
    expect(n.esegui({ nome: 'UnisciRighe', riga: id(1) }).ok).toBe(false);
    expect(n.esegui({ nome: 'UnisciRighe', riga: id(2) }).ok).toBe(false);
    n.esegui({ nome: 'ScriviTesto', riga: id(0), testo: '' });
    expect(n.esegui({ nome: 'UnisciRighe', riga: id(1) }).ok).toBe(true);
    expect((n.leggi().corpo[0] as Riga).centro).toMatchObject({ tipo: 'immagine', testo: '![M](m.png)' });
  });
  it('una riga nuova in cima, e un’immagine al posto di un paragrafo', () => {
    const n = new Nucleo(doc('Uno.\n'));
    const e = n.esegui({ nome: 'NuovaRiga', dopo: null, testo: '![](a.png)', tipo: 'immagine' });
    expect(e.ok && e.creato).toBe(n.leggi().corpo[0].id);
    n.esegui({ nome: 'ScriviTesto', riga: n.leggi().corpo[0].id, testo: '', tipo: 'testo' });
    expect((n.leggi().corpo[0] as Riga).centro).toMatchObject({ tipo: 'testo', testo: '' });
  });
});

describe('Pacchetto .zip', () => {
  const immagini = (t: string) => immaginiDelDocumento(doc(t));
  it('andata e ritorno', () => {
    const md = '# Il molo\n\n![Foto](immagini/molo.jpg)\n\n![Manca](immagini/altra.jpg)\n';
    const r = pacchetto.apri(pacchetto.crea('Il molo.md', md, [{ percorso: 'immagini/molo.jpg', dati: new Uint8Array([1, 2, 3]) }]), immagini);
    expect(r.nome).toBe('Il molo.md');
    expect(r.testo).toBe(md);
    expect(r.immagini).toEqual([{ percorso: 'immagini/molo.jpg', dati: new Uint8Array([1, 2, 3]) }]);
  });
  it('zip fatti altrove: il .md più in alto, senza i file di servizio', () => {
    const z = zipSync({ '__MACOSX/._a.md': strToU8('x'), 'Cartella/sotto/b.md': strToU8('B'), 'Cartella/a.md': strToU8('\ufeff![F](../foto/f.png)'), 'foto/f.png': strToU8('F'), 'foto/inutile.png': strToU8('Z') });
    const r = pacchetto.apri(z, immagini);
    expect([r.nome, r.testo, r.immagini.map((x) => x.percorso)]).toEqual(['a.md', '![F](../foto/f.png)', ['../foto/f.png']]);
  });
  it('dice perché non si apre', () => {
    expect(() => pacchetto.apri(new Uint8Array([1, 2, 3]), immagini)).toThrow(/rovinato/);
    expect(() => pacchetto.apri(zipSync({ 'a.txt': strToU8('x') }), immagini)).toThrow(/nessun documento/);
  });
});

describe('Immagini nella Cronologia', () => {
  it('sostituita, tolta, aggiunta, anche senza didascalia', () => {
    const figure = (a: string, b: string) => confronta(doc(a), doc(b)).voci.flatMap((v) => v.figure.map((f) => `${v.stato} ${f.come} ${f.src}`));
    expect(figure('Testo.\n\n![](a.png)\n', 'Testo.\n\n![](b.png)\n')).toEqual(['cambiato tolto a.png', 'cambiato aggiunto b.png']);
    expect(figure('Testo.\n\n![](a.png)\n', 'Testo.\n')).toEqual(['tolto tolto a.png']);
    expect(figure('Testo.\n', 'Testo.\n\n![](a.png)\n')).toEqual(['nuovo aggiunto a.png']);
    expect(figure('![Una](a.png)\n', '![Una sola](a.png)\n')).toEqual(['cambiato uguale a.png']);
    expect(figure('![](a.png)\n', '![](a.png)\n')).toEqual(['uguale uguale a.png']);
  });
});

describe('Immagini esportate', () => {
  const imp = predefinite('accademico');
  it('la didascalia tiene formattazione, note e citazioni', () => {
    const d = doc('---\nreferences:\n  - id: rossi2020\n    type: book\n    title: Un libro\n    author: [{family: Rossi, given: Mario}]\n    issued: {date-parts: [[2020]]}\n---\n\n![Il *molo*[^n-a1] [@rossi2020]](m.png)\n\n[^n-a1]: Una nota.\n');
    const c = componi(d, imp);
    const f = c.corpo[0];
    expect(f.b === 'figura' && f.didascalia.map((p) => p.t)).toEqual(['testo', 'corsivo', 'nota', 'testo', 'citazione']);
    expect(f.b === 'figura' && f.alt).toBe('Il molo (Rossi 2020)');
    expect(c.conteggi.fonti).toBe(1);
  });
  it('nella pagina: l’indirizzo giusto, o il nome e un avviso', () => {
    const d = doc('![A](a.png)\n\nFrase ![b](b.png).\n');
    const p = paginaDaEsportare(d, imp, undefined, (s) => (s === 'a.png' ? 'blob:x' : null));
    expect(p.corpo).toContain('<img src="blob:x" alt="A">');
    expect(p.corpo).toContain('[Immagine: b.png]');
    expect(p.avvisi.join()).toMatch(/Un’immagine non si trova: b\.png/);
    expect(mdInHtml('a', { nota: () => null, citazione: () => ({ t: 'testo', testo: '' }) })).toBe('<p>a</p>');
  });
  it('il verso delle foto', () => {
    const jpeg = (le: boolean, verso: number) => {
      const t = new DataView(new ArrayBuffer(26));
      t.setUint16(0, le ? 0x4949 : 0x4d4d);
      t.setUint16(2, 42, le);
      t.setUint32(4, 8, le);
      t.setUint16(8, 1, le);
      t.setUint16(10, 0x0112, le);
      t.setUint16(12, 3, le);
      t.setUint32(14, 1, le);
      t.setUint16(18, verso, le);
      return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, ...new Uint8Array(t.buffer), 0xff, 0xda, 0, 2]);
    };
    expect(versoJpeg(jpeg(true, 6))).toBe(6);
    expect(versoJpeg(jpeg(false, 3))).toBe(3);
    expect(versoJpeg(jpeg(false, 1))).toBe(1);
    expect(versoJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xda]))).toBe(1);
    expect(versoJpeg(new Uint8Array([137, 80, 78, 71]))).toBe(1);
  });
});
