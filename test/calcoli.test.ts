import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { leggiMarkdown } from '../src/motori/traduttore-md';
import { conteggiTronco, testoLeggibile, titoloDocumento } from '../src/nucleo/calcoli';
import { documentoVuoto } from '../src/nucleo/modello';

describe('Calcoli', () => {
  it('conta solo il tronco: le alternative e l’attesa non contano', () => {
    const md = '# Titolo\n\n<!-- ramo id=p1 lato=sinistra\nquesto non conta\n-->\n\n<!-- centro id=p2 -->\nUna **frase** di prova.\n\n<!-- attesa id=p3\nneanche questo\n-->\n';
    const c = conteggiTronco(leggiMarkdown(md).documento);
    expect(c.parole).toBe(5); // Titolo + Una frase di prova
    expect(c.caratteri).toBe('Titolo'.length + 1 + 'Una frase di prova.'.length);
    expect(c.caratteriSenzaSpazi).toBe('Titolo'.length + 'Unafrasediprova.'.length);
  });

  it('toglie i segni del markdown', () => {
    expect(testoLeggibile('Vedi [la figura](#p20) e *questo*.[^n-a1]')).toBe('Vedi la figura e questo.');
    expect(testoLeggibile('- uno\n- due')).toBe('uno\ndue');
  });

  it('l’apostrofo non spezza la parola', () => {
    const d = leggiMarkdown("L'acqua dell’isola.\n").documento;
    expect(conteggiTronco(d).parole).toBe(2);
  });

  it('documento vuoto: zero', () => {
    expect(conteggiTronco(documentoVuoto())).toEqual({ parole: 0, caratteri: 0, caratteriSenzaSpazi: 0 });
  });

  it('legge il titolo dall’intestazione', () => {
    const d = leggiMarkdown(readFileSync('test/esempi/01-esempio-specifica.md', 'utf8')).documento;
    expect(titoloDocumento(d)).toBe('Il porto di Genova');
    expect(titoloDocumento(documentoVuoto())).toBeNull();
  });
});
