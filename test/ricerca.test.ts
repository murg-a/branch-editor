// Fase 2 · pezzo 1: cerca e sostituisci.
import { describe, expect, it } from 'vitest';
import { Nucleo } from '../src/nucleo/comandi';
import type { Riga } from '../src/nucleo/modello';
import { leggiMarkdown, scriviMarkdown, testoVisibile } from '../src/motori/traduttore-md';
import { cerca, preparaSostituzioni, trovaInTesto, OPZIONI_INIZIALI } from '../src/servizi/ricerca';

const doc = (md: string) => leggiMarkdown(md).documento;
const tronco = { ...OPZIONI_INIZIALI, ambito: 'tronco' as const };

const MD = `# Il **mare**

Il mare d'inverno è *grigio*.

<!-- ramo id=pa lato=sinistra
Un mare calmo, quasi un lago.
-->

<!-- centro id=pc -->
Il porto guarda il mare.

<!-- ramo id=pb lato=destra
Mare mosso, **mare** forte.
-->

- primo mare
- secondo

\`\`\`
mare = 1
\`\`\`

<!-- attesa id=pz
Appunto sul mare da riprendere.
-->
`;

describe('testo visibile', () => {
  it('toglie i segni in linea e tiene la mappa verso il markdown', () => {
    const md = 'Un **grande** *mare* e [un link](http://x.it) \\*vero\\*.';
    const v = testoVisibile(md, 'testo');
    expect(v.testo).toBe('Un grande mare e un link *vero*.');
    const k = v.testo.indexOf('mare');
    expect(md.slice(v.mappa[k], v.mappa[k + 3] + 1)).toBe('mare');
    expect(v.mappa.length).toBe(v.testo.length + 1);
  });
  it('elenchi senza segni, codice senza recinti, titoli senza #', () => {
    expect(testoVisibile('- uno\n- **due**', 'elenco').testo).toBe('uno\ndue');
    expect(testoVisibile('```js\nlet a\n```', 'codice').testo).toBe('let a');
    expect(testoVisibile('## Un *titolo*', 'titolo').testo).toBe('Un titolo');
    expect(testoVisibile('| a | b |', 'tabella').testo).toBe('| a | b |');
    expect(testoVisibile('Frase:\n- uno', 'testo').testo).toBe('Frase:\nuno');
  });
  it('note e citazioni restano scritte com’è', () => {
    expect(testoVisibile('Vero[^n-1] e [@rossi2020].', 'testo').testo).toBe('Vero[^n-1] e [@rossi2020].');
  });
});

describe('cerca', () => {
  it('maiuscole, parole intere', () => {
    expect(trovaInTesto('Mare e mareggiata', 'mare', { maiuscole: false, paroleIntere: false })).toEqual([[0, 4], [7, 11]]);
    expect(trovaInTesto('Mare e mareggiata', 'mare', { maiuscole: true, paroleIntere: false })).toEqual([[7, 11]]);
    expect(trovaInTesto('Mare e mareggiata', 'mare', { maiuscole: false, paroleIntere: true })).toEqual([[0, 4]]);
  });
  it('i tre ambiti', () => {
    const d = doc(MD);
    const t = cerca(d, 'mare', tronco);
    expect(t.map((r) => r.dove)).toEqual(['titolo', 'centro', 'centro', 'centro', 'centro']);
    const r = cerca(d, 'mare', { ...tronco, ambito: 'riga' });
    expect(r.filter((x) => x.dove === 'alternativa').length).toBe(3);
    // Nella riga: prima le alternative di sinistra, poi il centro, poi quelle di destra.
    expect(r.slice(2, 6).map((x) => x.dove + (x.lato ?? ''))).toEqual(['alternativasinistra', 'centro', 'alternativadestra', 'alternativadestra']);
    const tutto = cerca(d, 'mare', { ...tronco, ambito: 'tutto' });
    expect(tutto.at(-1)!.dove).toBe('attesa');
    expect(tutto.length).toBe(r.length + 1);
  });
  it('estratto e capitolo', () => {
    const d = doc(MD);
    const primo = cerca(d, 'grigio', tronco)[0];
    expect(primo!.trovato).toBe('grigio');
    expect(primo!.prima).toBe('Il mare d\'inverno è ');
    expect(primo!.capitolo).toBe(d.corpo[0].id);
  });
});

describe('sostituisci', () => {
  it('tutti in un passo solo, senza rompere la formattazione', () => {
    const n = new Nucleo(doc(MD));
    const risultati = cerca(n.leggi(), 'mare', { ...tronco, ambito: 'tutto' });
    const { cambi, fatti } = preparaSostituzioni(n.leggi(), risultati, 'lago');
    expect(fatti).toBe(risultati.length);
    expect(n.esegui({ nome: 'SostituisciTesti', cambi }).ok).toBe(true);
    const out = scriviMarkdown(n.leggi());
    expect(out.toLowerCase()).not.toContain('mare');
    expect(out).toContain('# Il **lago**');
    expect(out).toContain('*grigio*');
    expect(out).toContain('lago mosso, **lago** forte');
    expect(out).toContain('lago = 1');
    expect(out).toContain('Appunto sul lago');
    // Un solo Ctrl+Z riporta tutto com'era.
    n.annulla();
    expect(scriviMarkdown(n.leggi())).toBe(MD);
  });
  it('uno solo, nell’alternativa giusta', () => {
    const n = new Nucleo(doc(MD));
    const r = cerca(n.leggi(), 'mare', { ...tronco, ambito: 'riga' }).find((x) => x.dove === 'alternativa' && x.lato === 'destra' && x.numero === 1)!;
    const { cambi } = preparaSostituzioni(n.leggi(), [r], 'vento');
    n.esegui({ nome: 'SostituisciTesti', cambi });
    const riga = n.leggi().corpo.find((e) => e.tipo === 'riga' && e.destra.length) as Riga;
    expect(riga.destra[0].testo).toBe('Mare mosso, **vento** forte.');
  });
  it('salta ciò che è a cavallo di una formattazione e protegge i segni nuovi', () => {
    const n = new Nucleo(doc('Un **gran** mare.\n'));
    const r = cerca(n.leggi(), 'gran mare', tronco);
    expect(r.length).toBe(1);
    expect(preparaSostituzioni(n.leggi(), r, 'x').saltati).toBe(1);
    const r2 = cerca(n.leggi(), 'mare', tronco);
    const { cambi } = preparaSostituzioni(n.leggi(), r2, '*lago*');
    n.esegui({ nome: 'SostituisciTesti', cambi });
    expect(scriviMarkdown(n.leggi())).toBe('Un **gran** \\*lago\\*.\n');
  });
});
