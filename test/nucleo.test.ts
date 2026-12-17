import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Nucleo, type Comando } from '../src/nucleo/comandi';
import type { Riga } from '../src/nucleo/modello';
import { leggiMarkdown, scriviMarkdown } from '../src/motori/traduttore-md';

const esempio = () => leggiMarkdown(readFileSync(join(__dirname, 'esempi', '09-rami-multipli.md'), 'utf8')).documento;
const rigaCon = (n: Nucleo, centro: string) => n.leggi().corpo.find((e) => e.tipo === 'riga' && e.centro?.id === centro) as Riga;

function provaFattoAnnullato(nome: string, comando: (n: Nucleo) => Comando) {
  it(`${nome}: fatto e annullato, il documento torna identico; ripetuto torna uguale`, () => {
    const n = new Nucleo(esempio());
    const prima = n.leggi();
    const esito = n.esegui(comando(n));
    expect(esito.ok).toBe(true);
    const dopo = n.leggi();
    expect(dopo).not.toBe(prima);
    n.annulla();
    expect(n.leggi()).toBe(prima);
    n.ripeti();
    expect(n.leggi()).toBe(dopo);
    // E il file scritto dopo il comando si rilegge uguale.
    const md = scriviMarkdown(dopo);
    expect(scriviMarkdown(leggiMarkdown(md).documento)).toBe(md);
  });
}

describe('comandi', () => {
  provaFattoAnnullato('ScriviTesto', (n) => ({ nome: 'ScriviTesto', riga: rigaCon(n, 'a3').id, testo: 'Nuovo centro.' }));
  provaFattoAnnullato('ScriviTesto su alternativa', (n) => ({ nome: 'ScriviTesto', riga: rigaCon(n, 'a3').id, paragrafo: 'a5', testo: 'Cambiata.' }));
  provaFattoAnnullato('NuovaRiga', (n) => ({ nome: 'NuovaRiga', dopo: rigaCon(n, 'a3').id, testo: 'Riga nuova' }));
  provaFattoAnnullato('DividiParagrafo', (n) => ({ nome: 'DividiParagrafo', riga: rigaCon(n, 'a3').id, prima: 'Il ', dopo: 'centro.' }));
  provaFattoAnnullato('AggiungiAlternativa', (n) => ({ nome: 'AggiungiAlternativa', riga: rigaCon(n, 'a3').id, lato: 'destra' }));
  provaFattoAnnullato('MandaDiLato', (n) => ({ nome: 'MandaDiLato', riga: rigaCon(n, 'a3').id, lato: 'sinistra' }));
  provaFattoAnnullato('ScorriRiga', (n) => ({ nome: 'ScorriRiga', riga: rigaCon(n, 'a3').id, lato: 'destra' }));
  provaFattoAnnullato('PortaAlCentro', (n) => ({ nome: 'PortaAlCentro', riga: rigaCon(n, 'a3').id, paragrafo: 'a1' }));
  provaFattoAnnullato('EliminaParagrafo', (n) => ({ nome: 'EliminaParagrafo', riga: rigaCon(n, 'a3').id, paragrafo: 'a6' }));

  it('ScorriRiga: la riga è una fila che scorre', () => {
    const n = new Nucleo(esempio());
    const id = rigaCon(n, 'a3').id;
    n.esegui({ nome: 'ScorriRiga', riga: id, lato: 'destra' });
    let r = n.leggi().corpo.find((e) => e.id === id) as Riga;
    expect(r.sinistra.map((p) => p.id)).toEqual(['a1', 'a2', 'a3']);
    expect(r.centro?.id).toBe('a4');
    expect(r.destra.map((p) => p.id)).toEqual(['a5', 'a6']);
    n.esegui({ nome: 'ScorriRiga', riga: id, lato: 'sinistra' });
    n.esegui({ nome: 'ScorriRiga', riga: id, lato: 'sinistra' });
    r = n.leggi().corpo.find((e) => e.id === id) as Riga;
    expect(r.centro?.id).toBe('a2');
    expect(r.destra.map((p) => p.id)).toEqual(['a3', 'a4', 'a5', 'a6']);
  });

  it('un comando rifiutato non lascia tracce', () => {
    const n = new Nucleo(esempio());
    const prima = n.leggi();
    const ultima = prima.corpo[prima.corpo.length - 1] as Riga;
    const e = n.esegui({ nome: 'ScorriRiga', riga: ultima.id, lato: 'destra' });
    expect(e.ok).toBe(false);
    expect(n.leggi()).toBe(prima);
    expect(n.puoAnnullare()).toBe(false);
  });

  it('UnisciRighe è bloccato se la riga ha alternative', () => {
    const n = new Nucleo(esempio());
    const e = n.esegui({ nome: 'UnisciRighe', riga: rigaCon(n, 'a3').id });
    expect(e.ok).toBe(false);
  });

  it('battute ravvicinate = un solo passo di annulla; uno scorrimento in mezzo le separa', () => {
    const n = new Nucleo(esempio());
    const prima = n.leggi();
    const id = rigaCon(n, 'a3').id;
    for (const t of ['I', 'Il', 'Il c', 'Il ce']) n.esegui({ nome: 'ScriviTesto', riga: id, testo: t });
    n.esegui({ nome: 'ScorriRiga', riga: id, lato: 'destra' });
    n.annulla(); // annulla lo scorrimento
    expect((n.leggi().corpo.find((e) => e.id === id) as Riga).centro?.testo).toBe('Il ce');
    n.annulla(); // annulla tutta la parola
    expect(n.leggi()).toBe(prima);
  });

  it('cancellare tutto il centro di una riga con alternative lascia il centro vuoto', () => {
    const n = new Nucleo(esempio());
    const id = rigaCon(n, 'a3').id;
    n.esegui({ nome: 'ScriviTesto', riga: id, testo: '' });
    const r = n.leggi().corpo.find((e) => e.id === id) as Riga;
    expect(r.centro).toBeNull();
    expect(r.destra.length).toBe(3);
  });
});
