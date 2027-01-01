// Motori · Traduttore .md — scrittura
// Da documento a testo .md. Una riga senza alternative né trasformazioni è markdown puro:
// i commenti di Branch compaiono solo dove servono.

import type { Documento, Paragrafo, Riga, Titolo } from '../../nucleo/modello';
import { sistemaNote } from './note';

const SEP = '\n\n';

export function scriviMarkdown(documento: Documento): string {
  // Le note del testo principale in fondo, quelle delle alternative nel commento nascosto.
  const d = sistemaNote(documento);
  // gruppo: 0 intestazione, 1 corpo, 2 in attesa, 3 note, 4 note nascoste
  const pezzi: { testo: string; spazio?: string; gruppo: number; titolo?: boolean }[] = [];
  if (d.intestazione) pezzi.push({ testo: d.intestazione.testo, spazio: d.intestazione.spazioDopo, gruppo: 0 });
  for (const e of d.corpo) {
    const t = e.tipo === 'titolo' ? scriviTitolo(e) : scriviRiga(e);
    if (t !== '') pezzi.push({ testo: t, spazio: e.spazioDopo, gruppo: 1, titolo: e.tipo === 'titolo' });
  }
  for (const p of d.attesa) pezzi.push({ testo: commento('attesa', attrParagrafo(p), p.testo), spazio: p.spazioDopo, gruppo: 2 });
  for (const n of d.note) pezzi.push({ testo: n.testo, spazio: n.spazioDopo, gruppo: 3 });
  if (d.noteNascoste) pezzi.push({ testo: d.noteNascoste.testo, spazio: d.noteNascoste.spazioDopo, gruppo: 4 });

  let out = d.spazioIniziale ?? '';
  pezzi.forEach((p, i) => {
    const succ = pezzi[i + 1];
    let spazio = p.spazio ?? (succ ? SEP : '\n');
    // Tra due parti diverse del file (testo, in attesa, note) ci vuole sempre una riga vuota.
    if (succ && (spazio === '' || (p.gruppo > 0 && succ.gruppo !== p.gruppo && !spazio.includes(SEP)))) spazio = SEP;
    // Due blocchi del testo separati da un solo a capo si leggerebbero come un paragrafo unico
    // (succede quando si aggiunge una riga dopo l'ultima del file). Dopo un titolo basta un a capo.
    if (succ && p.gruppo === 1 && succ.gruppo === 1 && !p.titolo && !succ.titolo && !spazio.includes(SEP)) spazio = SEP;
    out += p.testo + spazio;
  });
  return out;
}

function scriviTitolo(t: Titolo): string {
  const attr: string[] = [];
  if (t.idNelFile) attr.push(`id=${t.id}`);
  if (t.sezione) attr.push(`sezione=${t.sezione}`);
  if (attr.length === 0) return t.testo;
  return `<!-- titolo ${attr.join(' ')} -->\n${t.testo}`;
}

function serveSegno(p: Paragrafo): boolean {
  return !!(p.idNelFile || p.grafico || p.slide || p.titoloScheda !== undefined || p.tecnico);
}

function scriviRiga(r: Riga): string {
  const alternative = r.sinistra.length > 0 || r.destra.length > 0;
  if (!alternative) {
    // Riga che contiene solo un centro vuoto: si conserva il suo posto.
    if (!r.centro) return '<!-- centro vuoto -->';
    if (!serveSegno(r.centro)) return r.centro.testo;
  }
  const parti: string[] = [];
  for (const p of r.sinistra) parti.push(commento('ramo', attrParagrafo(p, 'sinistra'), p.testo));
  if (r.centro && r.centro.testo.trim() !== '') parti.push(`<!-- centro ${attrParagrafo(r.centro).join(' ')} -->\n${r.centro.testo}`);
  else parti.push('<!-- centro vuoto -->');
  for (const p of r.destra) parti.push(commento('ramo', attrParagrafo(p, 'destra'), p.testo));
  return parti.join(SEP);
}

function attrParagrafo(p: Paragrafo, lato?: 'sinistra' | 'destra'): string[] {
  const a = [`id=${p.id}`];
  if (lato) a.push(`lato=${lato}`);
  if (p.grafico) a.push(`grafico=${p.grafico}`);
  if (p.slide) a.push(`slide=${p.slide}`);
  if (p.titoloScheda !== undefined) a.push(`titolo="${p.titoloScheda.replace(/"/g, '”')}"`);
  if (p.tecnico) a.push('tecnico');
  return a;
}

function commento(chiave: string, attr: string[], testo: string): string {
  // "-->" dentro il testo chiuderebbe il commento a metà: si scrive "--&gt;".
  return `<!-- ${chiave} ${attr.join(' ')}\n${testo.replace(/-->/g, '--&gt;')}\n-->`;
}
