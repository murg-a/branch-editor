// Servizi · Esportazione — il documento da esportare
// Unico posto dove si decide cosa esce, uguale per PDF, Word e ODT: solo il tronco (i centri
// delle righe e i titoli), mai le alternative né i paragrafi In attesa. Le note diventano note
// di chiusura numerate nell'ordine del testo; le citazioni si compongono (autore anno); in fondo
// la bibliografia, poi le note.

import type { Documento } from '../../nucleo/modello';
import { livelloTitolo } from '../../nucleo/modello';
import { numeraStruttura, testoTitolo } from '../../nucleo/calcoli';
import { leggiNote, partiImmagine, statoNote } from '../../motori/traduttore-md';
import { citazioneComposta, leggiFonti, ordinaBibliografia, trovaCitazioni, voceBibliografia, type Fonte } from '../../motori/bibliografia';
import { leggiBlocchi, leggiRiga, sicuro, testoPezzi, type Blocco, type Pezzo, type Segni } from './markdown';
import { leggiDati, type Impostazioni } from './impostazioni';

export interface VoceIndice {
  /** L'ancora del titolo. */
  id: string;
  livello: number;
  testo: string;
  numero: string;
}

export interface DocumentoComposto {
  titolo: string;
  sottotitolo: string;
  autori: string[];
  data: string;
  lingua: string;
  riassunto: Blocco[];
  corpo: Blocco[];
  /** Ogni fonte è un capoverso. */
  bibliografia: Pezzo[][];
  /** Nell'ordine dei numeri (1, 2, 3…). */
  note: Blocco[][];
  /** Capitoli e paragrafi (# e ##), poi Bibliografia e Note. */
  indice: VoceIndice[];
  avvisi: string[];
  conteggi: { paragrafi: number; note: number; fonti: number; figure: number };
}

export function componi(d: Documento, imp: Impostazioni, nomeFile?: string): DocumentoComposto {
  const dati = leggiDati(d.intestazione);
  const fonti = leggiFonti(d.intestazione);
  const perCodice = new Map<string, Fonte>(fonti.map((f) => [f.id, f]));
  const testiNote = new Map(leggiNote(d).map((n) => [n.etichetta, n.testo]));
  const { numeri: numeriNote } = statoNote(d);
  const avvisi: string[] = [];
  const mancanti = new Set<string>();
  const noteSenzaTesto = new Set<string>();
  const citati = new Set<string>();
  let figure = 0;

  const segni: Segni = {
    nota(e) {
      const numero = numeriNote.get(e);
      if (!numero) return null;
      if (!testiNote.get(e)?.trim()) noteSenzaTesto.add(e);
      return { t: 'nota', numero };
    },
    citazione(md) {
      const c = trovaCitazioni(md)[0];
      if (!c) return { t: 'testo', testo: md };
      const r = citazioneComposta(c, perCodice);
      r.mancanti.forEach((m) => mancanti.add(m));
      c.voci.forEach((v) => citati.add(v.codice));
      return { t: 'citazione', testo: r.testo, mancante: r.mancanti.length > 0 };
    },
    figura(src, didascalia, titolo) {
      figure++;
      const scritta: Pezzo[] = didascalia.length || !titolo ? didascalia : [{ t: 'testo', testo: titolo }];
      return { b: 'figura', src, alt: testoPezzi(scritta), didascalia: scritta, numero: imp.figure ? figure : 0 };
    },
  };
  /** Un paragrafo che è un'immagine: la didascalia tiene la sua formattazione, le note e le citazioni. */
  const figuraDa = (md: string): Blocco[] => {
    const p = partiImmagine(md);
    const src = p && sicuro(p.src);
    return src ? [segni.figura!(src, p.didascalia.trim() ? leggiRiga(p.didascalia, segni) : [], p.titolo)] : leggiBlocchi(md, segni);
  };

  const { titoli: numeriTitoli } = numeraStruttura(d.corpo);
  const corpo: Blocco[] = [];
  const indice: VoceIndice[] = [];
  let paragrafi = 0;
  let k = 0;
  for (const e of d.corpo) {
    if (e.tipo === 'titolo') {
      const livello = Math.max(1, Math.min(6, livelloTitolo(e)));
      const id = 'c' + ++k;
      // Si numerano i capitoli e i paragrafi (# e ##), come nei campioni degli stili.
      const numero = imp.numeri && livello <= 2 ? (numeriTitoli.get(e.id) ?? '').replace(/\.$/, '') : '';
      const riga = e.testo.split('\n').filter((r) => !/^[=-]+\s*$/.test(r)).join(' ').replace(/^#{1,6}[ \t]*/, '').replace(/[ \t]*#*[ \t]*$/, '');
      corpo.push({ b: 'titolo', livello, numero, pezzi: leggiRiga(riga, segni), ancora: id });
      if (livello <= 2) indice.push({ id, livello, testo: testoTitolo(e), numero });
    } else if (e.centro && e.centro.testo.trim()) {
      paragrafi++;
      // Il codice del paragrafo resta come ancora: i rimandi [Figura 1](#p20) portano lì.
      const blocchi = e.centro.tipo === 'immagine' ? figuraDa(e.centro.testo) : leggiBlocchi(e.centro.testo, segni);
      if (blocchi.length) blocchi[0].ancora = e.centro.id;
      corpo.push(...blocchi);
    }
  }

  // Le note si compongono prima della bibliografia perché anche le loro citazioni la fanno crescere.
  const ordinate = [...numeriNote.entries()].sort((a, b) => a[1] - b[1]);
  const note = ordinate.map(([e]) => leggiBlocchi(testiNote.get(e) ?? '', { ...segni, figura: undefined }));

  // Bibliografia: le fonti citate (nel testo o nelle note), oppure tutte.
  const scelte = imp.bibliografia === 'nessuna' ? [] : ordinaBibliografia(imp.bibliografia === 'tutte' ? fonti : fonti.filter((f) => citati.has(f.id)));
  const bibliografia = scelte.map((f) => voceBibliografia(f).map((p): Pezzo => (p.corsivo ? { t: 'corsivo', figli: [{ t: 'testo', testo: p.testo }] } : { t: 'testo', testo: p.testo })));
  if (bibliografia.length) indice.push({ id: 'bibliografia', livello: 1, testo: 'Bibliografia', numero: '' });
  if (note.length) indice.push({ id: 'note', livello: 1, testo: 'Note', numero: '' });

  const riassunto = dati.riassunto ? leggiBlocchi(dati.riassunto, segni) : [];
  if (mancanti.size) avvisi.push(`Citate ma non fra le Fonti: ${[...mancanti].map((m) => '@' + m).join(', ')} (escono come «?codice»).`);
  if (noteSenzaTesto.size) avvisi.push(`${noteSenzaTesto.size === 1 ? 'Una nota è vuota' : noteSenzaTesto.size + ' note sono vuote'}.`);
  if (!paragrafi) avvisi.push('Il testo principale è vuoto.');

  return {
    titolo: dati.titolo || (nomeFile ?? '').replace(/\.(md|markdown|txt)$/i, '') || 'Senza titolo',
    sottotitolo: dati.sottotitolo,
    autori: dati.autore.split(';').map((a) => a.trim()).filter(Boolean),
    data: dati.data,
    lingua: dati.lingua || 'it',
    riassunto,
    corpo,
    bibliografia,
    note,
    indice,
    avvisi,
    conteggi: { paragrafi, note: note.length, fonti: bibliografia.length, figure },
  };
}

/** Più autori in una riga sola: «A, B e C». */
export function firma(autori: readonly string[]): string {
  return autori.length > 1 ? autori.slice(0, -1).join(', ') + ' e ' + autori[autori.length - 1] : autori.join('');
}
