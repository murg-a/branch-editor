// Pezzo 3: cambiare tipo ai blocchi, incollare più paragrafi, segni degli elenchi.
import { describe, expect, it } from 'vitest';
import { Nucleo } from '../src/nucleo/comandi';
import type { Riga, Titolo } from '../src/nucleo/modello';
import { convertiBlocco, leggiBlocco, leggiMarkdown, scriviBlocco, scriviMarkdown } from '../src/motori/traduttore-md';

const doc = (md: string) => leggiMarkdown(md).documento;
const md = (n: Nucleo) => scriviMarkdown(n.leggi());

describe('segni dei blocchi', () => {
  it('elenchi e citazioni semplici: andata e ritorno identici', () => {
    for (const t of ['- uno\n- due', '* a\n* b', '1. a\n2. b\n3. c', '3) x\n4) y', '> citata\n>\n> ancora', '```js\nlet a = 1;\n\nb()\n```', '~~~\nx\n~~~', 'Frase introduttiva:\n- uno\n- due', 'Passi:\n1. a\n2. b']) {
      const b = leggiBlocco(t)!;
      expect(b).not.toBeNull();
      expect(scriviBlocco(b.forma, b.voci)).toBe(t);
    }
  });
  it('blocchi non semplici restano com’erano', () => {
    for (const t of ['- uno\n  - annidato', '- a\ncontinua', '1. a\n1. b', '> > dentro', '- a\n* b']) expect(leggiBlocco(t)).toBeNull();
  });
  it('conversioni', () => {
    expect(convertiBlocco('uno\ndue', 'elenco')).toBe('- uno\n- due');
    expect(convertiBlocco('- uno\n- due', 'elenco-numerato')).toBe('1. uno\n2. due');
    expect(convertiBlocco('1. uno\n2. due', 'citazione')).toBe('> uno\n> due');
    expect(convertiBlocco('> uno', 'testo')).toBe('uno');
    expect(convertiBlocco('riga uno\nriga due', 'codice')).toBe('```\nriga uno\nriga due\n```');
    expect(convertiBlocco('```\nx = 1\n```', 'testo')).toBe('x = 1');
    expect(convertiBlocco('Un titolo', 2)).toBe('## Un titolo');
    expect(convertiBlocco('## Un titolo', 'testo')).toBe('Un titolo');
  });
});

describe('frase con elenco', () => {
  it('un paragrafo seguito da un elenco senza riga vuota è una riga sola, e si riscrive identico', () => {
    const t = 'Prima.\n\nI punti sono:\n- uno\n- due\n\nDopo.\n';
    const d = doc(t);
    expect(d.corpo.length).toBe(3);
    expect((d.corpo[1] as Riga).centro!.testo).toBe('I punti sono:\n- uno\n- due');
    expect(scriviMarkdown(d)).toBe(t);
  });
  it('con una riga vuota in mezzo restano due righe', () => {
    expect(doc('I punti sono:\n\n- uno\n- due\n').corpo.length).toBe(2);
  });
});

describe('CambiaTipo', () => {
  it('da paragrafo a titolo e ritorno, un passo ciascuno', () => {
    const n = new Nucleo(doc('Primo.\n\nSecondo.\n'));
    const r = n.leggi().corpo[1] as Riga;
    const prima = n.leggi();
    expect(n.esegui({ nome: 'CambiaTipo', elemento: r.id, in: 'titolo', testo: '## Secondo.' })).toMatchObject({ ok: true });
    expect((n.leggi().corpo[1] as Titolo).tipo).toBe('titolo');
    expect(md(n)).toBe('Primo.\n\n## Secondo.\n');
    expect(scriviMarkdown(doc(md(n)))).toBe(md(n));
    n.esegui({ nome: 'CambiaTipo', elemento: r.id, in: 'elenco', testo: '- Secondo.' });
    expect(md(n)).toBe('Primo.\n\n- Secondo.\n');
    n.annulla();
    n.annulla();
    expect(n.leggi()).toBe(prima);
  });
  it('una riga con alternative non diventa titolo', () => {
    const n = new Nucleo(doc('<!-- centro id=c1 -->\nCentro.\n\n<!-- ramo id=a1 lato=destra\nAlt.\n-->\n'));
    const r = n.leggi().corpo[0] as Riga;
    const e = n.esegui({ nome: 'CambiaTipo', elemento: r.id, in: 'titolo', testo: '# Centro.' });
    expect(e.ok).toBe(false);
  });
});

describe('CancellaTratto', () => {
  it('Ctrl+A e ⌫: sparisce il tronco, le righe con alternative restano con il centro vuoto', () => {
    const n = new Nucleo(doc('# Titolo\n\nUno.\n\n<!-- centro id=c1 -->\nDue.\n\n<!-- ramo id=a1 lato=destra\nAlternativa.\n-->\n\nTre.\n'));
    const corpo = n.leggi().corpo;
    const prima = n.leggi();
    const e = n.esegui({ nome: 'CancellaTratto', primo: corpo[0].id, ultimo: corpo[3].id, prima: '', dopo: '' });
    expect(e.ok).toBe(true);
    const r = n.leggi().corpo.filter((x) => x.tipo === 'riga') as Riga[];
    expect(r.some((x) => x.destra.some((p) => p.testo === 'Alternativa.') && !x.centro)).toBe(true);
    expect(md(n)).not.toContain('Uno.');
    expect(md(n)).not.toContain('Tre.');
    expect(md(n)).toContain('Alternativa.');
    expect(scriviMarkdown(doc(md(n)))).toBe(md(n));
    n.annulla();
    expect(n.leggi()).toBe(prima);
  });
  it('da metà di un paragrafo a metà di un altro: i due pezzi si uniscono', () => {
    const n = new Nucleo(doc('Inizio uno.\n\nMezzo.\n\nDue fine.\n'));
    const corpo = n.leggi().corpo;
    n.esegui({ nome: 'CancellaTratto', primo: corpo[0].id, ultimo: corpo[2].id, prima: 'Inizio ', dopo: 'fine.' });
    expect(md(n)).toBe('Inizio fine.\n');
  });
});

describe('Incolla', () => {
  it('più paragrafi nel mezzo di una riga: un passo, testo prima e dopo al loro posto', () => {
    const n = new Nucleo(doc('Inizio fine.\n'));
    const r = n.leggi().corpo[0] as Riga;
    const prima = n.leggi();
    const incollati = doc('AAA\n\n# Titolo\n\nBBB\n').corpo as any;
    const e = n.esegui({ nome: 'Incolla', riga: r.id, prima: 'Inizio ', dopo: 'fine.', elementi: incollati });
    expect(e.ok).toBe(true);
    expect(md(n)).toBe('Inizio AAA\n\n# Titolo\n\nBBBfine.\n');
    expect((n.leggi().corpo[0] as Riga).id).toBe(r.id);
    n.annulla();
    expect(n.leggi()).toBe(prima);
  });
  it('in una riga vuota: la riga lascia il posto ai paragrafi incollati', () => {
    const n = new Nucleo(doc('Sopra.\n'));
    const vuota = n.esegui({ nome: 'NuovaRiga', dopo: n.leggi().corpo[0].id });
    n.esegui({ nome: 'Incolla', riga: vuota.ok ? vuota.creato! : '', prima: '', dopo: '', elementi: doc('# T\n\nUno.\n').corpo as any });
    expect(md(n)).toBe('Sopra.\n\n# T\n\nUno.\n');
  });
});

// Markdown in linea: leggere e riscrivere un paragrafo non deve cambiarlo.
import { Schema } from '@tiptap/pm/model';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nodiInLinea, scriviInLinea } from '../src/viste/testo/inline';

const schema = new Schema({
  nodes: { doc: { content: 'text*' }, text: {} },
  marks: { link: { attrs: { href: { default: '' } }, inclusive: false }, bold: {}, italic: {}, strike: {}, code: {}, md: {} },
});
const giro = (t: string) => scriviInLinea(nodiInLinea(schema, t, false));

describe('markdown in linea', () => {
  it('grassetto, corsivo, barrato, codice, link', () => {
    for (const t of ['a **b** c', 'a *b* c', 'a ~~b~~ c', 'a `b` c', 'vedi [il sito](https://x.it) ora', '[**forte** e *c*](u "t")', 'nota[^n-1] e [@rossi2020, p. 3]', '![img](a.png)', 'a\\*b', '[sic] e ]x[', 'due~~ e ~tilde']) {
      expect(giro(t)).toBe(t);
    }
  });
  it('i link si leggono come link con il loro indirizzo', () => {
    const n = nodiInLinea(schema, 'vai [qui](https://a.b)', false);
    expect(n[1].marks[0].type.name).toBe('link');
    expect(n[1].marks[0].attrs.href).toBe('https://a.b');
  });
  it('i paragrafi dei file d’esempio restano identici', () => {
    const cartella = join(__dirname, 'esempi');
    let cambiati: string[] = [];
    for (const f of readdirSync(cartella).filter((x) => x.endsWith('.md'))) {
      for (const e of leggiMarkdown(readFileSync(join(cartella, f), 'utf8')).documento.corpo) {
        if (e.tipo !== 'riga' || !e.centro || e.centro.tipo !== 'testo') continue;
        if (giro(e.centro.testo) !== e.centro.testo) cambiati.push(f + ': ' + e.centro.testo.slice(0, 60));
      }
    }
    expect(cambiati).toEqual([]);
  });
});
