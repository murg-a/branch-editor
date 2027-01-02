// Fase 2 · pezzo 6: cronologia (confronto fra versioni, recupero, sfoltitura).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Nucleo, type Comando } from '../src/nucleo/comandi';
import type { Documento, Riga } from '../src/nucleo/modello';
import { leggiMarkdown, leggiNote, scriviMarkdown } from '../src/motori/traduttore-md';
import { leggiFonti } from '../src/motori/bibliografia';
import { confronta, daSfoltire, modificata, recuperaComeRamo, rimettiAlSuoPosto, type Tratto, type VoceConfronto } from '../src/servizi/cronologia';
import { comuni } from '../src/servizi/cronologia/differenze';
import { documentoDiProva } from '../src/guscio/documento-prova';

const doc = (md: string) => leggiMarkdown(md).documento;
/** [-tolto-]{+aggiunto+} */
const segnato = (t: Tratto[]) => t.map((x) => (x.come === 'tolto' ? `[-${x.testo}-]` : x.come === 'aggiunto' ? `{+${x.testo}+}` : x.testo)).join('');
const inBreve = (v: VoceConfronto) => `${v.stato}${v.spostato ? ' spostato' : ''}${v.altrove ? ' ' + v.altrove : ''}: ${segnato(v.tratti)}`;
const fra = (a: string, b: string) => confronta(doc(a), doc(b));
const esegui = (d: Documento, comandi: Comando[]) => {
  const n = new Nucleo(d);
  n.raggruppa(() => comandi.forEach((c) => expect(n.esegui(c).ok).toBe(true)));
  return n;
};

describe('differenze fra due sequenze', () => {
  it('trova la sequenza comune, anche lunghissima', () => {
    expect(comuni([...'abcde'], [...'xbdey'])).toEqual([[1, 1], [3, 2], [4, 3]]);
    expect(comuni([], ['a'])).toEqual([]);
    const a = Array.from({ length: 6000 }, (_, k) => 'r' + k);
    const b = a.flatMap((x, k) => (k % 50 === 7 ? ['n' + k] : k % 70 === 3 ? [x, 'i' + k] : [x]));
    const t0 = performance.now();
    const c = comuni(a, b);
    expect(c).toHaveLength(6000 - 120);
    expect(c.every(([i, j]) => a[i] === b[j])).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('confronto', () => {
  it('una versione uguale non ha modifiche (tutti gli esempi)', () => {
    for (const f of readdirSync('test/esempi').filter((x) => x.endsWith('.md'))) {
      const t = readFileSync('test/esempi/' + f, 'utf8');
      const c = fra(t, t);
      expect(c.modifiche, f).toBe(0);
      expect(c.voci.every((v) => v.stato === 'uguale'), f).toBe(true);
    }
  });
  it('parole cambiate dentro un paragrafo, paragrafi tolti e nuovi', () => {
    const c = fra('# Uno\n\nIl porto nasce nel Medioevo come approdo.\n\nVia questo.\n\nFine.\n', '# Uno\n\nIl porto nasce nel Duecento come piccolo approdo.\n\nFine.\n\nIn coda.\n');
    expect(c.voci.map(inBreve)).toEqual([
      'uguale: Uno',
      'cambiato: Il porto nasce nel [-Medioevo-]{+Duecento+} come {+piccolo +}approdo.',
      'tolto: [-Via questo.-]',
      'uguale: Fine.',
      'nuovo: {+In coda.+}',
    ]);
    expect(c.modifiche).toBe(3);
    expect(c.voci.map((v) => v.perso)).toEqual([false, true, true, false, false]);
  });
  it('un paragrafo riscritto da capo si legge intero, prima com’era e poi com’è', () => {
    const c = fra('Le gru alte del molo nuovo lavorano.\n', 'Nel Novecento le navi cambiano forma e arrivano i container.\n');
    expect(c.voci.map((v) => v.stato)).toEqual(['tolto', 'nuovo']);
    const d = fra('A b c d e f.\n\n<!-- centro id=px -->\nLe gru alte del molo nuovo lavorano.\n', 'A b c d e f.\n\n<!-- centro id=px -->\nNel Novecento arrivano i container.\n');
    expect(inBreve(d.voci[1])).toBe('cambiato: [-Le gru alte del molo nuovo lavorano.-]{+\nNel Novecento arrivano i container.+}');
  });
  it('un cambio di solo aspetto (corsivo) si vede', () => {
    const v = fra('Il porto vecchio è bello.\n', 'Il porto *vecchio* è bello.\n').voci[0];
    expect(segnato(v.tratti)).toBe('Il porto [-vecchio-]{+vecchio+} è bello.');
    expect(v.tratti.find((t) => t.come === 'aggiunto')!.segni).toBe('i');
  });
  it('un capitolo spostato è spostato, non perso', () => {
    const c = fra('# A\n\nPrimo testo.\n\n# B\n\nSecondo testo.\n\nTerzo testo.\n', '# B\n\nSecondo testo.\n\nTerzo testo.\n\n# A\n\nPrimo testo.\n');
    expect(c.voci.map(inBreve)).toEqual(['tolto spostato: [-A-]', 'tolto spostato: [-Primo testo.-]', 'uguale: B', 'uguale: Secondo testo.', 'uguale: Terzo testo.', 'nuovo spostato: {+A+}', 'nuovo spostato: {+Primo testo.+}']);
    expect(c.voci.some((v) => v.perso)).toBe(false);
    expect(c.modifiche).toBe(2);
  });
  it('alternative: quella di allora è ancora nella riga, quelle sparite si vedono, quelle nuove si contano', () => {
    const a = '<!-- centro id=pa -->\nVersione lunga del paragrafo.\n\n<!-- ramo id=pb lato=destra\nVersione breve.\n-->\n\n<!-- ramo id=pc lato=destra\nTerza, buttata via.\n-->\n';
    const n = new Nucleo(doc(a));
    const r = n.leggi().corpo[0] as Riga;
    n.esegui({ nome: 'ScorriRiga', riga: r.id, lato: 'destra' });
    n.esegui({ nome: 'EliminaParagrafo', riga: r.id, paragrafo: 'pc' });
    const nuova = n.esegui({ nome: 'AggiungiAlternativa', riga: r.id, lato: 'sinistra' });
    n.esegui({ nome: 'ScriviTesto', riga: r.id, paragrafo: nuova.ok ? nuova.creato : '', testo: 'Una in più.' });
    const c = confronta(doc(a), n.leggi());
    expect(c.voci).toHaveLength(1);
    expect(c.voci[0]).toMatchObject({ stato: 'cambiato', perso: false, altrove: 'alternativa', alternativeNuove: 1 });
    expect(c.voci[0].alternativePerse.map((x) => x.paragrafo.testo)).toEqual(['Terza, buttata via.']);
  });
  it('un’alternativa cambiata dopo si vede come cambiata, non come una tolta e una nuova', () => {
    const a = '<!-- centro id=pa -->\nCentro.\n\n<!-- ramo id=pb lato=destra\nVersione breve del testo.\n-->\n';
    const c = fra(a, a.replace('breve', 'lunga'));
    expect(c.voci[0]).toMatchObject({ stato: 'uguale', alternativeNuove: 0 });
    expect(c.voci[0].alternativePerse.map((x) => [x.cambiata, segnato(x.tratti)])).toEqual([[true, 'Versione [-breve-]{+lunga+} del testo.']]);
  });
  it('note, citazioni, elenchi, in attesa, intestazione', () => {
    const a = '---\ntitle: T\nreferences:\n  - id: rossi\n    type: book\n    title: Porti\n    author: [{ family: Rossi }]\n    issued: { date-parts: [[2020]] }\n---\n\nTesto[^n-a] di [@rossi, p. 3].\n\n- uno\n- due\n\n<!-- attesa id=pw\nDa parte.\n-->\n\n[^n-a]: Nota di allora.\n';
    const b = a.replace('title: T\n', 'title: U\n').replace('- due', '- due e mezzo').replace('Nota di allora', 'Nota di adesso').replace(/<!-- attesa[^]*?-->\n\n/, '');
    const c = fra(a, b);
    expect(c.voci.map(inBreve)).toEqual(['uguale: Testo1 di (Rossi 2020, p. 3).', 'cambiato: • uno\n• due{+ e mezzo+}']);
    expect(c.note.map((n) => [n.numero, n.stato, segnato(n.tratti)])).toEqual([[1, 'cambiato', 'Nota di [-allora-]{+adesso+}.']]);
    expect(c.attesaPersa.map((x) => x.paragrafo.testo)).toEqual(['Da parte.']);
    expect(c.intestazione).toBe(true);
    expect(c.modifiche).toBe(3);
  });
  it('rinumerare un elenco non segna le voci rimaste', () => {
    expect(segnato(fra('1. uno\n2. due\n3. tre\n', '1. uno\n2. nuova\n3. due\n4. tre\n').voci[0].tratti)).toBe('1. uno\n{+2. +}{+nuova\n+}3. due\n4. tre');
  });
  it('200 pagine con 60 modifiche sparse: meno di un secondo', () => {
    const a = documentoDiProva();
    const corpo = a.corpo.flatMap((e, k) => (k % 23 === 5 ? [] : k % 11 === 3 && e.tipo === 'riga' && e.centro ? [{ ...e, id: 'x' + k, centro: { ...e.centro, id: 'y' + k, testo: e.centro.testo.replace('porto', 'molo grande') } }] : [e]));
    const t0 = performance.now();
    const c = confronta(a, { ...a, corpo });
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(c.modifiche).toBeGreaterThan(30);
    expect(c.voci.filter(modificata).every((v) => v.stato !== 'nuovo')).toBe(true);
  });
});

describe('recuperare', () => {
  it('come alternativa: accanto al centro, con la nota e la fonte che mancano, in un solo passo', () => {
    const fonte = '---\nreferences:\n  - id: rossi\n    type: book\n    title: Porti\n---\n\n';
    const a = doc(fonte + '# Uno\n\nIl porto nasce nel Medioevo[^n-a] come dice [@rossi].\n\n[^n-a]: Prova.\n');
    const b = doc('# Uno\n\nIl porto nasce nel Duecento.\n');
    const v = confronta(a, b).voci[1];
    expect(v.stato).toBe('cambiato');
    const n = esegui(b, recuperaComeRamo((v.vecchio as Riga).centro!, v.nuovo!.id, a, b));
    const r = n.leggi().corpo[1] as Riga;
    expect(r.centro!.testo).toBe('Il porto nasce nel Duecento.');
    expect(r.destra.map((p) => p.testo)).toEqual(['Il porto nasce nel Medioevo[^n-a] come dice [@rossi].']);
    expect(leggiNote(n.leggi()).map((x) => x.testo)).toEqual(['Prova.']);
    expect(leggiFonti(n.leggi().intestazione).map((f) => f.id)).toEqual(['rossi']);
    expect(confronta(a, n.leggi()).voci[1]).toMatchObject({ perso: false, altrove: 'alternativa' });
    n.annulla();
    expect(n.leggi()).toBe(b);
  });
  it('al suo posto: il paragrafo torna fra gli stessi vicini, con le alternative sparite', () => {
    const a = doc('# Uno\n\nPrimo.\n\n<!-- centro id=pa -->\nSecondo.\n\n<!-- ramo id=pb lato=destra\nSecondo bis.\n-->\n\nTerzo.\n');
    const b = doc('# Uno\n\nPrimo.\n\nTerzo.\n');
    const v = confronta(a, b).voci[2];
    expect(v).toMatchObject({ stato: 'tolto', perso: true });
    const n = esegui(b, rimettiAlSuoPosto(v, a, b));
    expect(n.leggi().corpo.map((e) => (e.tipo === 'titolo' ? e.testo : e.centro!.testo))).toEqual(['# Uno', 'Primo.', 'Secondo.', 'Terzo.']);
    expect((n.leggi().corpo[2] as Riga).destra.map((p) => p.testo)).toEqual(['Secondo bis.']);
    expect(confronta(a, n.leggi()).modifiche).toBe(0);
    const inCima = confronta(doc('Zero.\n\nPrimo.\n'), doc('Primo.\n')).voci[0];
    expect(inCima.dopo).toBeNull();
  });
  it('in attesa, quando la riga non c’è più', () => {
    const a = doc('Uno.\n\nDue.\n');
    const b = doc('Uno.\n');
    const n = esegui(b, recuperaComeRamo((a.corpo[1] as Riga).centro!, null, a, b));
    expect(n.leggi().attesa.map((p) => p.testo)).toEqual(['Due.']);
  });
  it('tutta la versione: un passo solo, e Ctrl+Z torna a prima', () => {
    const md = readFileSync('test/esempi/01-esempio-specifica.md', 'utf8');
    const b = doc('# Altro\n\nTesto.\n');
    const n = new Nucleo(b);
    n.esegui({ nome: 'RipristinaVersione', documento: doc(md) });
    expect(scriviMarkdown(n.leggi())).toBe(md);
    expect(n.annulla()).toBe(true);
    expect(n.leggi()).toBe(b);
  });
});

describe('sfoltire', () => {
  it('tutte per una settimana, poi l’ultima di ogni giorno; quelle con nome sempre', () => {
    const ora = new Date(2027, 0, 20, 12).getTime();
    const v = (id: string, giorno: number, h: number, nome?: string) => ({ id, quando: new Date(2027, 0, giorno, h).getTime(), nome });
    const lista = [v('a', 19, 9), v('b', 19, 10), v('c', 14, 9), v('d', 5, 9), v('e', 5, 18), v('f', 5, 12, 'Prima stesura'), v('g', 4, 8)];
    expect(daSfoltire(lista, ora)).toEqual(['d']);
  });
});
