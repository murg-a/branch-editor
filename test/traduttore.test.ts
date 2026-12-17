import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { leggiMarkdown, scriviMarkdown } from '../src/motori/traduttore-md';

const cartella = (c: string) => join(__dirname, c);
const file = (c: string) => readdirSync(cartella(c)).filter((f) => f.endsWith('.md')).sort();

/** Le parole di un testo, senza i segni di Branch: servono a dire "nessun testo perso". */
function parole(t: string): string[] {
  return t
    .replace(/<!--\s*(ramo|centro|titolo|attesa|note-nascoste)\b[^\n]*/g, ' ')
    .replace(/--&gt;/g, '-->')
    .split(/\s+/)
    .filter((w) => w && w !== '-->')
    .sort();
}

describe('andata e ritorno identica (file sani)', () => {
  for (const f of file('esempi')) {
    it(f, () => {
      const testo = readFileSync(join(cartella('esempi'), f), 'utf8');
      const { documento, riparazioni } = leggiMarkdown(testo);
      expect(scriviMarkdown(documento)).toBe(testo);
      // Le note spostate in fondo sono l'unica riparazione ammessa su un file sano.
      expect(riparazioni).toEqual([]);
    });
  }
});

describe('file rotti: riparati senza perdere testo', () => {
  for (const f of file('rotti')) {
    it(f, () => {
      const testo = readFileSync(join(cartella('rotti'), f), 'utf8');
      const { documento, riparazioni } = leggiMarkdown(testo);
      expect(riparazioni.length).toBeGreaterThan(0);
      const uscita = scriviMarkdown(documento);
      // Ogni parola del file di partenza c'è ancora.
      const prima = parole(testo);
      const dopo = parole(uscita);
      const mancanti = [...prima];
      for (const w of dopo) {
        const k = mancanti.indexOf(w);
        if (k >= 0) mancanti.splice(k, 1);
      }
      expect(mancanti).toEqual([]);
      // Dopo la riparazione il file è stabile: rileggerlo e riscriverlo non cambia nulla.
      const seconda = leggiMarkdown(uscita);
      expect(scriviMarkdown(seconda.documento)).toBe(uscita);
      expect(seconda.riparazioni).toEqual([]);
    });
  }
});

describe('struttura letta', () => {
  it('esempio della specifica', () => {
    const t = readFileSync(join(cartella('esempi'), '01-esempio-specifica.md'), 'utf8');
    const { documento: d } = leggiMarkdown(t);
    const righe = d.corpo.filter((e) => e.tipo === 'riga') as any[];
    const r = righe.find((x) => x.centro?.id === 'p7');
    expect(r.sinistra.map((p: any) => p.id)).toEqual(['p8']);
    expect(r.sinistra[0].titoloScheda).toBe('Versione breve');
    expect(r.destra.map((p: any) => p.id)).toEqual(['p9']);
    const g = righe.find((x) => x.centro?.id === 'p12');
    expect(g.centro.grafico).toBe('barre');
    expect(g.centro.tipo).toBe('tabella');
    expect(g.destra[0].id).toBe('p14');
    expect(righe.some((x) => x.centro === null)).toBe(true);
    expect(d.attesa.map((p) => p.id)).toEqual(['p30']);
    expect(d.note.length).toBe(1);
    expect(d.noteNascoste).not.toBeNull();
  });
  it('freccia nel ramo', () => {
    const t = readFileSync(join(cartella('esempi'), '10-escape.md'), 'utf8');
    const { documento: d } = leggiMarkdown(t);
    const r = d.corpo.find((e) => e.tipo === 'riga' && e.destra.length) as any;
    expect(r.destra[0].testo).toContain('freccia --> scritta');
  });
});
