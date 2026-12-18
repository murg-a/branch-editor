// Pezzo 5: spostare un capitolo intero dall'Indice, numeri della vista Struttura, indice.
import { describe, expect, it } from 'vitest';
import { Nucleo } from '../src/nucleo/comandi';
import { leggiMarkdown, scriviMarkdown } from '../src/motori/traduttore-md';
import { indiceCapitoli, numeraStruttura } from '../src/nucleo/calcoli';

const md = `---
title: Prova
---

Premessa prima di ogni titolo.

# Uno

Primo paragrafo.

<!-- centro id=pa -->
Secondo paragrafo.

<!-- ramo id=pb lato=destra
Alternativa del secondo.
-->

## Uno punto uno

Dentro il primo.

# Due

Paragrafo del due.

# Tre

Ultimo paragrafo, senza a capo finale.`;

const titoli = (n: Nucleo) => n.leggi().corpo.filter((e) => e.tipo === 'titolo').map((e) => (e as { testo: string }).testo);
const idTitolo = (n: Nucleo, testo: string) => n.leggi().corpo.find((e) => e.tipo === 'titolo' && e.testo === testo)!.id;

describe('SpostaCapitolo', () => {
  it('sposta il titolo con tutto il capitolo (sottotitoli e alternative compresi), un solo annulla', () => {
    const n = new Nucleo(leggiMarkdown(md).documento);
    const prima = n.leggi();
    const e = n.esegui({ nome: 'SpostaCapitolo', titolo: idTitolo(n, '# Uno'), prima: null });
    expect(e.ok).toBe(true);
    expect(titoli(n)).toEqual(['# Due', '# Tre', '# Uno', '## Uno punto uno']);
    const out = scriviMarkdown(n.leggi());
    expect(out).toContain('Alternativa del secondo.');
    // Il file si rilegge uguale e i paragrafi del vecchio ultimo capitolo non si incollano al titolo.
    expect(scriviMarkdown(leggiMarkdown(out).documento)).toBe(out);
    expect(leggiMarkdown(out).documento.corpo.length).toBe(prima.corpo.length);
    expect(out).toMatch(/senza a capo finale\.\n\n# Uno/);
    n.annulla();
    expect(n.leggi()).toBe(prima);
  });

  it('sposta un capitolo prima di un altro titolo', () => {
    const n = new Nucleo(leggiMarkdown(md).documento);
    n.esegui({ nome: 'SpostaCapitolo', titolo: idTitolo(n, '# Tre'), prima: idTitolo(n, '# Uno') });
    expect(titoli(n)).toEqual(['# Tre', '# Uno', '## Uno punto uno', '# Due']);
    // La premessa resta in cima.
    expect(n.leggi().corpo[0].tipo).toBe('riga');
  });

  it('un sottocapitolo va in un altro capitolo; dentro sé stesso no', () => {
    const n = new Nucleo(leggiMarkdown(md).documento);
    n.esegui({ nome: 'SpostaCapitolo', titolo: idTitolo(n, '## Uno punto uno'), prima: idTitolo(n, '# Tre') });
    expect(titoli(n)).toEqual(['# Uno', '# Due', '## Uno punto uno', '# Tre']);
    const prima = n.leggi();
    const e = n.esegui({ nome: 'SpostaCapitolo', titolo: idTitolo(n, '# Due'), prima: idTitolo(n, '## Uno punto uno') });
    expect(e.ok).toBe(false);
    expect(n.leggi()).toBe(prima);
    // Lasciato dov'è: nessun cambiamento e nessun passo d'annulla.
    expect(n.esegui({ nome: 'SpostaCapitolo', titolo: idTitolo(n, '# Due'), prima: idTitolo(n, '# Tre') }).ok).toBe(true);
    expect(n.leggi()).toBe(prima);
  });
});

describe('numeri e indice', () => {
  it('titoli 1. / 1.1, paragrafi § solo per i centri pieni, indice con figli', () => {
    const d = leggiMarkdown(md).documento;
    const num = numeraStruttura(d.corpo);
    const t = d.corpo.filter((e) => e.tipo === 'titolo').map((e) => num.titoli.get(e.id));
    expect(t).toEqual(['1.', '1.1', '2.', '3.']);
    expect(num.paragrafi.size).toBe(6);
    const ind = indiceCapitoli(d.corpo);
    expect(ind.map((v) => [v.testo, v.livello, v.figli, v.paragrafi])).toEqual([
      ['Uno', 1, true, 2],
      ['Uno punto uno', 2, false, 1],
      ['Due', 1, false, 1],
      ['Tre', 1, false, 1],
    ]);
  });
});
