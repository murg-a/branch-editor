// Fase 2 · pezzo 2: note.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Nucleo } from '../src/nucleo/comandi';
import type { Riga } from '../src/nucleo/modello';
import { leggiMarkdown, leggiNote, scriviMarkdown, scriviNote, statoNote } from '../src/motori/traduttore-md';
import { cerca, preparaSostituzioni, OPZIONI_INIZIALI } from '../src/servizi/ricerca';

const MD = readFileSync('test/esempi/12-note.md', 'utf8');
const doc = (md: string) => leggiMarkdown(md).documento;

describe('leggere e scrivere le note', () => {
  it('legge note in fondo e nascoste, senza rientri', () => {
    const n = leggiNote(doc(MD));
    expect(n.map((x) => [x.etichetta, x.nascosta])).toEqual([['n-a', false], ['n-b', false], ['n-c', false], ['n-d', true]]);
    expect(n[1].testo).toBe('Nota lunga\ncon un secondo paragrafo rientrato.');
  });
  it('riscrivere le stesse note non cambia il file', () => {
    const d = doc(MD);
    const r = scriviNote(d, leggiNote(d));
    expect(r.note.every((b, i) => b === d.note[i])).toBe(true);
    expect(r.noteNascoste).toBe(d.noteNascoste);
  });
  it('numeri nell’ordine del testo principale; le note delle alternative senza numero', () => {
    const s = statoNote(doc(MD));
    expect([...s.numeri]).toEqual([['n-a', 1], ['n-b', 2], ['n-c', 3]]);
    expect(s.dove.get('n-d')?.centro).toBe(false);
  });
  it('l’alternativa portata al centro: la sua nota esce dal commento, quella del vecchio centro ci entra', () => {
    const n = new Nucleo(doc(MD));
    const r = n.leggi().corpo.find((e) => e.tipo === 'riga' && e.destra.length) as Riga;
    n.esegui({ nome: 'ScorriRiga', riga: r.id, lato: 'destra' });
    const out = scriviMarkdown(n.leggi());
    expect(out).toContain('[^n-d]: Nota di un\'alternativa.');
    expect(out).toMatch(/<!-- note-nascoste\n\[\^n-c\]: Nota del centro\.\n-->/);
    expect(out.indexOf('[^n-d]: ')).toBeLessThan(out.indexOf('<!-- note-nascoste'));
    expect([...statoNote(n.leggi()).numeri.keys()]).toEqual(['n-a', 'n-b', 'n-d']);
    // E riletto, il file dice le stesse cose.
    expect(leggiNote(doc(out)).map((x) => x.etichetta).sort()).toEqual(['n-a', 'n-b', 'n-c', 'n-d']);
  });
  it('spostare un paragrafo rinumera le note', () => {
    const n = new Nucleo(doc('Primo[^x].\n\nSecondo[^y].\n\n[^x]: Ics.\n\n[^y]: Ipsilon.\n'));
    const [a, b] = n.leggi().corpo;
    n.esegui({ nome: 'SpostaParagrafo', paragrafo: (a as Riga).centro!.id, verso: { dopo: b.id } });
    expect([...statoNote(n.leggi()).numeri]).toEqual([['y', 1], ['x', 2]]);
  });
  it('una nota con più righe e caratteri speciali torna uguale', () => {
    const d = doc('Testo[^z].\n');
    const testo = 'Riga uno\n\nSecondo paragrafo con --> dentro';
    const r = scriviNote(d, [{ etichetta: 'z', testo, nascosta: false }, { etichetta: 'h', testo: 'Nascosta --> sì', nascosta: true }]);
    const out = scriviMarkdown({ ...d, ...r });
    const riletta = leggiNote(doc(out));
    expect(riletta.find((x) => x.etichetta === 'z')?.testo).toBe(testo);
    expect(riletta.find((x) => x.etichetta === 'h')?.testo).toBe('Nascosta --> sì');
  });
});

describe('comandi', () => {
  it('AggiornaNote e raggruppa: un passo solo', () => {
    const n = new Nucleo(doc('Testo.\n'));
    const r = n.leggi().corpo[0] as Riga;
    n.raggruppa(() => {
      n.esegui({ nome: 'ScriviTesto', riga: r.id, testo: 'Testo[^q].' });
      n.esegui({ nome: 'AggiornaNote', note: scriviNote(n.leggi(), [{ etichetta: 'q', testo: 'Nuova.', nascosta: false }]) });
    });
    expect(scriviMarkdown(n.leggi())).toBe('Testo[^q].\n\n[^q]: Nuova.\n');
    n.annulla();
    expect(scriviMarkdown(n.leggi())).toBe('Testo.\n');
  });
  it('battute nella stessa nota diventano un passo', () => {
    const n = new Nucleo(doc('A[^q].\n\n[^q]: x\n'));
    for (const t of ['xy', 'xyz']) n.esegui({ nome: 'AggiornaNote', note: scriviNote(n.leggi(), [{ etichetta: 'q', testo: t, nascosta: false }]), etichetta: 'q' });
    n.annulla();
    expect(leggiNote(n.leggi())[0].testo).toBe('x');
  });
});

describe('ricerca nelle note', () => {
  it('con «Tutto» cerca e sostituisce anche nelle note; i richiami non contano', () => {
    const n = new Nucleo(doc(MD));
    const tutto = { ...OPZIONI_INIZIALI, ambito: 'tutto' as const };
    expect(cerca(n.leggi(), 'n-a', tutto).length).toBe(0);
    const r = cerca(n.leggi(), 'nota', tutto);
    expect(r.filter((x) => x.dove === 'nota').map((x) => x.elemento)).toEqual(['n-a', 'n-b', 'n-c', 'n-d']);
    const p = preparaSostituzioni(n.leggi(), r.filter((x) => x.dove === 'nota'), 'Glossa');
    n.esegui({ nome: 'SostituisciTesti', cambi: p.cambi, note: p.note });
    expect(leggiNote(n.leggi()).map((x) => x.testo)).toEqual(['Glossa semplice.', 'Glossa lunga\ncon un secondo paragrafo rientrato.', 'Glossa del centro.', "Glossa di un'alternativa."]);
  });
});
