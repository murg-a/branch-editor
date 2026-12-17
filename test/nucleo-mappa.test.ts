// Comandi usati dalla vista Mappa: riordinare una riga, spostare paragrafi, In attesa, titolo-scheda.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Nucleo, type Comando } from '../src/nucleo/comandi';
import type { Riga } from '../src/nucleo/modello';
import { leggiMarkdown, scriviMarkdown } from '../src/motori/traduttore-md';

const esempio = () => leggiMarkdown(readFileSync(join(__dirname, 'esempi', '09-rami-multipli.md'), 'utf8')).documento;
const righe = (n: Nucleo) => n.leggi().corpo.filter((e) => e.tipo === 'riga') as Riga[];
const rigaCon = (n: Nucleo, id: string) => righe(n).find((r) => [...r.sinistra, ...(r.centro ? [r.centro] : []), ...r.destra].some((p) => p.id === id))!;
const fila = (r: Riga) => [...r.sinistra.map((p) => p.id), `[${r.centro?.id ?? ''}]`, ...r.destra.map((p) => p.id)].join(' ');
const ultima = (n: Nucleo) => righe(n).at(-1)!;

function fattoAnnullato(nome: string, comando: (n: Nucleo) => Comando) {
  it(`${nome}: fatto e annullato torna identico, e il file si rilegge uguale`, () => {
    const n = new Nucleo(esempio());
    const prima = n.leggi();
    const e = n.esegui(comando(n));
    expect(e).toMatchObject({ ok: true });
    const dopo = n.leggi();
    expect(dopo).not.toBe(prima);
    n.annulla();
    expect(n.leggi()).toBe(prima);
    n.ripeti();
    expect(n.leggi()).toBe(dopo);
    const md = scriviMarkdown(dopo);
    expect(scriviMarkdown(leggiMarkdown(md).documento)).toBe(md);
  });
}

describe('comandi della mappa', () => {
  fattoAnnullato('RiordinaRiga', (n) => ({ nome: 'RiordinaRiga', riga: rigaCon(n, 'a5').id, paragrafo: 'a5', verso: 'destra' }));
  fattoAnnullato('SpostaParagrafo in un’altra riga', (n) => ({ nome: 'SpostaParagrafo', paragrafo: 'a6', verso: { riga: ultima(n).id, lato: 'destra' } }));
  fattoAnnullato('SpostaParagrafo in una riga nuova', (n) => ({ nome: 'SpostaParagrafo', paragrafo: 'a1', verso: { dopo: null } }));
  fattoAnnullato('MettiInAttesa', () => ({ nome: 'MettiInAttesa', paragrafo: 'a4' }));
  fattoAnnullato('ImpostaTitoloScheda', () => ({ nome: 'ImpostaTitoloScheda', paragrafo: 'a5', titolo: 'Versione breve' }));

  it('RiordinaRiga: il posto del centro resta fermo, i paragrafi ci passano attraverso', () => {
    const n = new Nucleo(esempio());
    n.esegui({ nome: 'RiordinaRiga', riga: rigaCon(n, 'a4').id, paragrafo: 'a4', verso: 'sinistra' });
    expect(fila(rigaCon(n, 'a4'))).toBe('a1 a2 [a4] a3 a5 a6');
    n.esegui({ nome: 'RiordinaRiga', riga: rigaCon(n, 'a1').id, paragrafo: 'a1', verso: 'destra' });
    expect(fila(rigaCon(n, 'a1'))).toBe('a2 a1 [a4] a3 a5 a6');
    expect(n.esegui({ nome: 'RiordinaRiga', riga: rigaCon(n, 'a6').id, paragrafo: 'a6', verso: 'destra' }).ok).toBe(false);
  });

  it('RiordinaRiga: il centro spinto oltre il bordo lascia il centro vuoto', () => {
    const n = new Nucleo(esempio());
    const r = ultima(n);
    n.esegui({ nome: 'RiordinaRiga', riga: r.id, paragrafo: r.centro!.id, verso: 'destra' });
    const dopo = righe(n).find((x) => x.id === r.id)!;
    expect(dopo.centro).toBeNull();
    expect(dopo.destra.map((p) => p.id)).toEqual([r.centro!.id]);
  });

  it('SpostaParagrafo: il centro portato via lascia il posto vuoto; la riga vuota sparisce', () => {
    const n = new Nucleo(esempio());
    const sotto = ultima(n);
    n.esegui({ nome: 'SpostaParagrafo', paragrafo: 'a3', verso: { riga: sotto.id, lato: 'sinistra' } });
    expect(fila(rigaCon(n, 'a1'))).toBe('a1 a2 [] a4 a5 a6');
    expect(fila(rigaCon(n, 'a3'))).toBe(`a3 [${sotto.centro!.id}]`);
    const prima = righe(n).length;
    n.esegui({ nome: 'SpostaParagrafo', paragrafo: sotto.centro!.id, verso: { riga: rigaCon(n, 'a1').id, lato: 'centro' } });
    expect(fila(rigaCon(n, 'a1'))).toBe(`a1 a2 [${sotto.centro!.id}] a4 a5 a6`);
    expect(fila(rigaCon(n, 'a3'))).toBe('a3 []');
    expect(righe(n).length).toBe(prima);
  });

  it('SpostaParagrafo: una riga nuova dopo un elemento, anche quando la riga d’origine sparisce', () => {
    const n = new Nucleo(esempio());
    const sotto = ultima(n);
    const titolo = n.leggi().corpo[0].id;
    n.esegui({ nome: 'SpostaParagrafo', paragrafo: sotto.centro!.id, verso: { dopo: titolo } });
    const c = n.leggi().corpo;
    expect(c.length).toBe(3);
    expect((c[1] as Riga).centro!.id).toBe(sotto.centro!.id);
  });

  it('In attesa e ritorno', () => {
    const n = new Nucleo(esempio());
    n.esegui({ nome: 'MettiInAttesa', paragrafo: 'a5' });
    expect(n.leggi().attesa.map((p) => p.id)).toEqual(['a5']);
    expect(fila(rigaCon(n, 'a3'))).toBe('a1 a2 [a3] a4 a6');
    n.esegui({ nome: 'ScriviInAttesa', paragrafo: 'a5', testo: 'Cambiato in attesa.' });
    n.esegui({ nome: 'SpostaParagrafo', paragrafo: 'a5', verso: { riga: rigaCon(n, 'a3').id, lato: 'sinistra' } });
    expect(n.leggi().attesa).toEqual([]);
    expect(fila(rigaCon(n, 'a3'))).toBe('a1 a2 a5 [a3] a4 a6');
    expect(rigaCon(n, 'a5').sinistra.at(-1)!.testo).toBe('Cambiato in attesa.');
  });

  it('il titolo-scheda vuoto si toglie', () => {
    const n = new Nucleo(esempio());
    n.esegui({ nome: 'ImpostaTitoloScheda', paragrafo: 'a3', titolo: 'Centro' });
    expect(rigaCon(n, 'a3').centro!.titoloScheda).toBe('Centro');
    n.esegui({ nome: 'ImpostaTitoloScheda', paragrafo: 'a3', titolo: '  ' });
    expect('titoloScheda' in rigaCon(n, 'a3').centro!).toBe(false);
  });
});
