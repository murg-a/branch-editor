// Motori · Traduttore .md — lettura
// Da testo .md a documento di Branch. Non apre file: riceve testo e restituisce il documento
// più l'elenco delle riparazioni fatte. Il testo di ogni paragrafo è preso dal file così com'è,
// carattere per carattere: è questo che rende identica l'andata e ritorno.

import { fromMarkdown } from 'mdast-util-from-markdown';
import { frontmatter } from 'micromark-extension-frontmatter';
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter';
import { gfm } from 'micromark-extension-gfm';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import {
  type Blocco,
  type Documento,
  type Elemento,
  type Paragrafo,
  type ParagrafoInAttesa,
  type Riga,
  type TipoBlocco,
  nuovoId,
} from '../../nucleo/modello';

export interface Riparazione {
  /** Riga del file (da 1) dove si trovava il problema. */
  riga: number;
  messaggio: string;
}

export interface Lettura {
  documento: Documento;
  riparazioni: Riparazione[];
}

/** Un blocco del file: un nodo markdown di primo livello con il suo testo esatto. */
interface Pezzo {
  tipo: string; // tipo del nodo mdast, oppure 'rotto'
  sorgente: string;
  inizio: number;
  fine: number;
  spazioDopo: string;
  nodo?: any;
}

const NOTI = new Set(['id', 'lato', 'titolo', 'grafico', 'slide', 'tecnico', 'vuoto', 'sezione']);
const MARCATORE = /^<!--\s*(ramo|centro|titolo|attesa|note-nascoste)\b/;

export function leggiMarkdown(testo: string): Lettura {
  const riparazioni: Riparazione[] = [];
  const numeroRiga = (pos: number) => testo.slice(0, pos).split('\n').length;
  const pezzi = dividi(testo, 0, riparazioni, numeroRiga);

  const usati = new Set<string>();
  // Prima passata: raccogli i codici già scritti nel file, per non generarne di uguali.
  for (const p of pezzi) {
    const m = p.sorgente.match(/^<!--[^\n]*?\bid=("[^"]*"|\S+)/);
    if (m) usati.add(m[1].replace(/"/g, ''));
  }
  const nid = (pre: string) => nuovoId(pre, usati);

  let intestazione: Blocco | null = null;
  const corpo: Elemento[] = [];
  const attesa: ParagrafoInAttesa[] = [];
  const note: Blocco[] = [];
  let noteNascoste: Blocco | null = null;

  let sinistraInAttesa: { p: Paragrafo; pos: number }[] = [];
  let aperta: { riga: Riga; spazioDopo: string } | null = null; // riga che può ancora ricevere rami a destra
  let titoloAttr: { attr: Record<string, string>; pos: number } | null = null;

  const chiudi = () => {
    if (aperta) {
      corpo.push({ ...aperta.riga, spazioDopo: aperta.spazioDopo });
      aperta = null;
    }
  };
  const rigaDaRamiOrfani = (spazioDopo: string) => {
    if (sinistraInAttesa.length === 0) return;
    riparazioni.push({ riga: numeroRiga(sinistraInAttesa[0].pos), messaggio: 'Alternativa senza il suo centro: diventa una riga con il centro vuoto.' });
    corpo.push({ tipo: 'riga', id: nid('r'), sinistra: sinistraInAttesa.map((x) => x.p), centro: null, destra: [], spazioDopo });
    sinistraInAttesa = [];
  };
  const inAttesaGrezzo = (pz: Pezzo, messaggio: string) => {
    riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio });
    attesa.push({ id: nid('p'), tipo: 'testo', testo: pz.sorgente, spazioDopo: pz.spazioDopo });
  };

  for (let k = 0; k < pezzi.length; k++) {
    const pz = pezzi[k];

    if (pz.tipo === 'yaml' && k === 0) {
      intestazione = { testo: pz.sorgente, spazioDopo: pz.spazioDopo };
      continue;
    }
    if (pz.tipo === 'rotto') {
      chiudi();
      rigaDaRamiOrfani('\n\n');
      inAttesaGrezzo(pz, 'Commento di Branch non chiuso: il testo va in “In attesa” così com’è.');
      continue;
    }
    if (pz.tipo === 'footnoteDefinition') {
      if (k < pezzi.length - 1 && pezzi.slice(k + 1).some((x) => x.tipo !== 'footnoteDefinition' && !(x.tipo === 'html' && /^<!--\s*note-nascoste/.test(x.sorgente)))) {
        riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: 'Nota scritta in mezzo al testo: viene spostata in fondo.' });
      }
      note.push({ testo: pz.sorgente, spazioDopo: pz.spazioDopo });
      continue;
    }

    const m = pz.tipo === 'html' ? pz.sorgente.match(MARCATORE) : null;
    if (m) {
      const chiave = m[1];
      const { attr, corpoTesto, valido } = leggiCommento(pz.sorgente, chiave);
      const sconosciuti = Object.keys(attr).filter((x) => !NOTI.has(x));
      if (valido && sconosciuti.length) {
        riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: `Attributi non riconosciuti ignorati: ${sconosciuti.join(', ')}.` });
      }
      if (!valido) {
        chiudi();
        rigaDaRamiOrfani('\n\n');
        inAttesaGrezzo(pz, `Commento “${chiave}” non leggibile: il testo va in “In attesa” così com’è.`);
        continue;
      }
      if (chiave === 'ramo') {
        const p = paragrafoDaAttr(attr, corpoTesto, tipoDaTesto(corpoTesto), nid);
        if (attr.lato === 'sinistra') {
          chiudi();
          sinistraInAttesa.push({ p, pos: pz.inizio });
        } else if (attr.lato === 'destra') {
          if (aperta) {
            aperta.riga = { ...aperta.riga, destra: [...aperta.riga.destra, p] };
            aperta.spazioDopo = pz.spazioDopo;
          } else {
            rigaDaRamiOrfani('\n\n');
            riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: 'Alternativa a destra senza il suo centro: diventa una riga con il centro vuoto.' });
            aperta = { riga: { tipo: 'riga', id: nid('r'), sinistra: [], centro: null, destra: [p] }, spazioDopo: pz.spazioDopo };
          }
        } else {
          chiudi();
          rigaDaRamiOrfani('\n\n');
          inAttesaGrezzo(pz, 'Alternativa senza lato (sinistra/destra): va in “In attesa”.');
        }
        continue;
      }
      if (chiave === 'centro') {
        chiudi();
        const sinistra = sinistraInAttesa.map((x) => x.p);
        sinistraInAttesa = [];
        const succ = pezzi[k + 1];
        if ('vuoto' in attr) {
          aperta = { riga: { tipo: 'riga', id: nid('r'), sinistra, centro: null, destra: [] }, spazioDopo: pz.spazioDopo };
          continue;
        }
        if (!succ || !eContenuto(succ)) {
          riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: 'Segno di centro senza paragrafo sotto: il centro resta vuoto.' });
          aperta = { riga: { tipo: 'riga', id: nid('r'), sinistra, centro: null, destra: [] }, spazioDopo: pz.spazioDopo };
          continue;
        }
        if (pz.spazioDopo !== '\n') {
          // Il paragrafo deve stare subito sotto il segno; altrimenti lo riscriviamo così.
          riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: 'Spazio tra il segno di centro e il suo paragrafo sistemato.' });
        }
        k++;
        const centro = paragrafoDaAttr(attr, succ.sorgente, tipoDa(succ), nid);
        aperta = { riga: { tipo: 'riga', id: nid('r'), sinistra, centro, destra: [] }, spazioDopo: succ.spazioDopo };
        continue;
      }
      if (chiave === 'titolo') {
        chiudi();
        rigaDaRamiOrfani('\n\n');
        const succ = pezzi[k + 1];
        if (!succ || succ.tipo !== 'heading') {
          riparazioni.push({ riga: numeroRiga(pz.inizio), messaggio: 'Segno di titolo senza titolo sotto: ignorato.' });
          continue;
        }
        titoloAttr = { attr, pos: pz.inizio };
        continue;
      }
      if (chiave === 'attesa') {
        chiudi();
        rigaDaRamiOrfani('\n\n');
        const p = paragrafoDaAttr(attr, corpoTesto, tipoDaTesto(corpoTesto), nid);
        attesa.push({ ...p, spazioDopo: pz.spazioDopo });
        continue;
      }
      if (chiave === 'note-nascoste') {
        noteNascoste = { testo: pz.sorgente, spazioDopo: pz.spazioDopo };
        continue;
      }
    }

    // Contenuto normale
    if (pz.tipo === 'heading') {
      chiudi();
      rigaDaRamiOrfani('\n\n');
      const a = titoloAttr?.attr ?? {};
      corpo.push({
        tipo: 'titolo',
        id: a.id ?? nid('h'),
        testo: pz.sorgente,
        ...(a.id ? { idNelFile: true } : {}),
        ...(a.sezione === 'si' || a.sezione === 'no' ? { sezione: a.sezione } : {}),
        spazioDopo: pz.spazioDopo,
      });
      titoloAttr = null;
      continue;
    }

    chiudi();
    rigaDaRamiOrfani('\n\n');
    corpo.push({
      tipo: 'riga',
      id: nid('r'),
      sinistra: [],
      centro: { id: nid('p'), tipo: tipoDa(pz), testo: pz.sorgente },
      destra: [],
      spazioDopo: pz.spazioDopo,
    });
  }
  chiudi();
  rigaDaRamiOrfani('\n');

  if (corpo.length === 0) corpo.push({ tipo: 'riga', id: nid('r'), sinistra: [], centro: { id: nid('p'), tipo: 'testo', testo: '' }, destra: [] });

  const primo = pezzi.length ? pezzi[0].inizio : testo.length;
  const spazioIniziale = testo.slice(0, primo);
  return {
    documento: { ...(spazioIniziale ? { spazioIniziale } : {}), intestazione, corpo, attesa, note, noteNascoste },
    riparazioni,
  };
}

// ---------------------------------------------------------------------------

function dividi(testo: string, base: number, riparazioni: Riparazione[], numeroRiga: (p: number) => number): Pezzo[] {
  const albero = fromMarkdown(testo, {
    extensions: [frontmatter(['yaml']), gfm()],
    mdastExtensions: [frontmatterFromMarkdown(['yaml']), gfmFromMarkdown()],
  });
  const pezzi: Pezzo[] = [];
  const figli = albero.children as any[];
  // Testo prima del primo blocco (righe vuote iniziali): lo teniamo come spazio del "nulla".
  for (let i = 0; i < figli.length; i++) {
    const n = figli[i];
    const inizio = n.position.start.offset as number;
    const fine = n.position.end.offset as number;
    const sorgente = testo.slice(inizio, fine);

    // Commento mai chiuso: in markdown si mangerebbe tutto il resto del file.
    if (n.type === 'html' && sorgente.startsWith('<!--') && !sorgente.includes('-->')) {
      const vuota = testo.indexOf('\n\n', inizio);
      const stop = vuota < 0 ? testo.length : vuota;
      let dopo = stop;
      while (dopo < testo.length && /\s/.test(testo[dopo])) dopo++;
      pezzi.push({ tipo: 'rotto', sorgente: testo.slice(inizio, stop), inizio: base + inizio, fine: base + stop, spazioDopo: testo.slice(stop, dopo) });
      if (dopo < testo.length) pezzi.push(...dividi(testo.slice(dopo), base + dopo, riparazioni, numeroRiga));
      return pezzi;
    }

    const prossimo = i + 1 < figli.length ? (figli[i + 1].position.start.offset as number) : testo.length;
    const ultimo = pezzi[pezzi.length - 1];
    // Un elenco che segue un paragrafo andando solo a capo (senza riga vuota) fa parte di quel
    // paragrafo: "frase introduttiva + punti" è un paragrafo solo (una riga, una slide).
    if (n.type === 'list' && ultimo?.tipo === 'paragraph' && ultimo.spazioDopo === '\n' && ultimo.fine === base + inizio - 1) {
      ultimo.sorgente = testo.slice(ultimo.inizio - base, fine);
      ultimo.fine = base + fine;
      ultimo.spazioDopo = testo.slice(fine, prossimo);
      ultimo.nodo = undefined;
      continue;
    }
    pezzi.push({ tipo: n.type, sorgente, inizio: base + inizio, fine: base + fine, spazioDopo: testo.slice(fine, prossimo), nodo: n });
  }
  return pezzi;
}

function eContenuto(p: Pezzo): boolean {
  if (p.tipo === 'heading' || p.tipo === 'yaml' || p.tipo === 'footnoteDefinition' || p.tipo === 'rotto') return false;
  if (p.tipo === 'html' && MARCATORE.test(p.sorgente)) return false;
  return true;
}

function tipoDa(p: Pezzo): TipoBlocco {
  switch (p.tipo) {
    case 'paragraph': {
      const f = p.nodo?.children;
      if (f && f.length === 1 && f[0].type === 'image') return 'immagine';
      return 'testo';
    }
    case 'list':
      return 'elenco';
    case 'blockquote':
      return 'citazione';
    case 'table':
      return 'tabella';
    case 'code':
      return 'codice';
    case 'html':
      return 'html';
    default:
      return 'altro';
  }
}

function tipoDaTesto(t: string): TipoBlocco {
  const pz = dividi(t, 0, [], () => 0);
  return pz.length === 1 ? tipoDa(pz[0]) : 'testo';
}

/** Legge "<!-- chiave attr=... \n corpo \n-->". */
function leggiCommento(s: string, chiave: string): { attr: Record<string, string>; corpoTesto: string; valido: boolean } {
  const conCorpo = chiave === 'ramo' || chiave === 'attesa' || chiave === 'note-nascoste';
  if (!s.endsWith('-->')) return { attr: {}, corpoTesto: '', valido: false };
  if (!conCorpo) {
    const dentro = s.slice(4, -3).trim();
    if (dentro.includes('\n')) return { attr: {}, corpoTesto: '', valido: false };
    return { attr: leggiAttr(dentro.slice(chiave.length)), corpoTesto: '', valido: true };
  }
  const a = s.indexOf('\n');
  if (a < 0 || !s.endsWith('\n-->')) return { attr: {}, corpoTesto: '', valido: false };
  const testa = s.slice(4, a).trim().slice(chiave.length);
  const corpoTesto = s.slice(a + 1, -4).replace(/--&gt;/g, '-->');
  return { attr: leggiAttr(testa), corpoTesto, valido: true };
}

function leggiAttr(s: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const m of s.matchAll(/([\w-]+)(?:=("[^"]*"|[^\s"]+))?/g)) {
    r[m[1]] = m[2] === undefined ? '' : m[2].startsWith('"') ? m[2].slice(1, -1) : m[2];
  }
  return r;
}

function paragrafoDaAttr(attr: Record<string, string>, testo: string, tipo: TipoBlocco, nid: (p: string) => string): Paragrafo {
  return {
    id: attr.id ?? nid('p'),
    tipo,
    testo,
    ...(attr.id ? { idNelFile: true } : {}),
    ...(attr.titolo !== undefined ? { titoloScheda: attr.titolo } : {}),
    ...(attr.grafico ? { grafico: attr.grafico } : {}),
    ...(attr.slide ? { slide: attr.slide } : {}),
    ...('tecnico' in attr ? { tecnico: true } : {}),
  };
}
