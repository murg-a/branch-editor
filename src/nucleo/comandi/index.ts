// Nucleo · Comandi (+ Annulla e ripeti, tenuti qui per la prova tecnica)
// Il documento cambia solo attraverso questi comandi. Ogni comando controlla che la richiesta
// sia valida, fa la modifica e conserva lo stato precedente: per questo l'annulla funziona
// allo stesso modo da qualunque vista. Un comando rifiutato non lascia tracce.

import {
  type Documento,
  type Elemento,
  type Id,
  type Paragrafo,
  type Riga,
  type Titolo,
  haAlternative,
  nuovoId,
} from '../modello';

export type Lato = 'sinistra' | 'destra';

export type Comando =
  | { nome: 'ScriviTesto'; riga: Id; paragrafo?: Id; testo: string }
  | { nome: 'ScriviTitolo'; titolo: Id; testo: string }
  | { nome: 'NuovaRiga'; dopo: Id; testo?: string }
  | { nome: 'DividiParagrafo'; riga: Id; prima: string; dopo: string }
  | { nome: 'UnisciRighe'; riga: Id }
  | { nome: 'EliminaParagrafo'; riga: Id; paragrafo: Id }
  | { nome: 'AggiungiAlternativa'; riga: Id; lato: Lato }
  | { nome: 'MandaDiLato'; riga: Id; lato: Lato }
  | { nome: 'ScorriRiga'; riga: Id; lato: Lato }
  | { nome: 'PortaAlCentro'; riga: Id; paragrafo: Id }
  | { nome: 'SostituisciDocumento'; documento: Documento };

export type Esito =
  | { ok: true; /** codice dell'elemento o paragrafo creato, se c'è */ creato?: Id }
  | { ok: false; motivo: string };

export interface Avviso {
  /** Elementi del corpo cambiati (per codice). */
  cambiati: Set<Id>;
  /** È cambiato l'elenco o l'ordine degli elementi del corpo. */
  struttura: boolean;
  /** Chi ha chiesto la modifica: serve alle viste per non ridisegnare ciò che hanno già. */
  origine: string;
  tipo: 'comando' | 'annulla' | 'ripeti';
  prima: Documento;
  dopo: Documento;
}

type Ascoltatore = (a: Avviso) => void;

interface Passo {
  prima: Documento;
  dopo: Documento;
  nome: string;
  /** Battute ravvicinate sullo stesso paragrafo diventano un solo passo. */
  chiave?: string;
  tempo: number;
}

const UNIONE_MS = 1200;

class Rifiuto extends Error {}
const rifiuta = (motivo: string): never => {
  throw new Rifiuto(motivo);
};

export class Nucleo {
  private doc: Documento;
  private passato: Passo[] = [];
  private futuro: Passo[] = [];
  private ascoltatori = new Set<Ascoltatore>();
  private usati = new Set<string>();

  constructor(documento: Documento) {
    this.doc = documento;
    this.registraCodici(documento);
  }

  leggi(): Documento {
    return this.doc;
  }

  puoAnnullare() {
    return this.passato.length > 0;
  }
  puoRipetere() {
    return this.futuro.length > 0;
  }

  ascolta(fn: Ascoltatore): () => void {
    this.ascoltatori.add(fn);
    return () => this.ascoltatori.delete(fn);
  }

  esegui(c: Comando, origine = 'sconosciuta'): Esito {
    const prima = this.doc;
    let creato: Id | undefined;
    let dopo: Documento;
    try {
      [dopo, creato] = this.applica(prima, c);
    } catch (e) {
      if (e instanceof Rifiuto) return { ok: false, motivo: e.message };
      throw e;
    }
    if (dopo === prima) return { ok: true, creato };

    if (c.nome === 'SostituisciDocumento') {
      // Aprire un altro documento azzera l'annulla.
      this.passato = [];
      this.futuro = [];
      this.registraCodici(dopo);
    } else {
      const chiave = c.nome === 'ScriviTesto' ? `t:${c.riga}:${c.paragrafo ?? 'c'}` : c.nome === 'ScriviTitolo' ? `h:${c.titolo}` : undefined;
      const ultimo = this.passato[this.passato.length - 1];
      const ora = Date.now();
      if (chiave && ultimo && ultimo.chiave === chiave && ora - ultimo.tempo < UNIONE_MS) {
        ultimo.dopo = dopo;
        ultimo.tempo = ora;
      } else {
        this.passato.push({ prima, dopo, nome: c.nome, chiave, tempo: ora });
      }
      this.futuro = [];
    }
    this.doc = dopo;
    this.avvisa(prima, dopo, origine, 'comando');
    return { ok: true, creato };
  }

  /** Interrompe l'unione delle battute (es. dopo un clic altrove). */
  chiudiPasso() {
    const ultimo = this.passato[this.passato.length - 1];
    if (ultimo) ultimo.chiave = undefined;
  }

  annulla(origine = 'annulla'): boolean {
    const p = this.passato.pop();
    if (!p) return false;
    this.futuro.push(p);
    const prima = this.doc;
    this.doc = p.prima;
    this.avvisa(prima, this.doc, origine, 'annulla');
    return true;
  }

  ripeti(origine = 'ripeti'): boolean {
    const p = this.futuro.pop();
    if (!p) return false;
    p.chiave = undefined;
    this.passato.push(p);
    const prima = this.doc;
    this.doc = p.dopo;
    this.avvisa(prima, this.doc, origine, 'ripeti');
    return true;
  }

  // -------------------------------------------------------------------------

  private avvisa(prima: Documento, dopo: Documento, origine: string, tipo: Avviso['tipo']) {
    const { cambiati, struttura } = differenze(prima, dopo);
    const a: Avviso = { cambiati, struttura, origine, tipo, prima, dopo };
    for (const fn of this.ascoltatori) fn(a);
  }

  private registraCodici(d: Documento) {
    for (const e of d.corpo) {
      this.usati.add(e.id);
      if (e.tipo === 'riga') for (const p of [...e.sinistra, ...(e.centro ? [e.centro] : []), ...e.destra]) this.usati.add(p.id);
    }
    for (const p of d.attesa) this.usati.add(p.id);
  }

  private nuovoParagrafo(testo = ''): Paragrafo {
    return { id: nuovoId('p', this.usati), tipo: 'testo', testo };
  }

  private applica(d: Documento, c: Comando): [Documento, Id | undefined] {
    switch (c.nome) {
      case 'SostituisciDocumento':
        return [c.documento, undefined];

      case 'ScriviTesto': {
        const [r, i] = riga(d, c.riga);
        if (c.paragrafo === undefined || (r.centro && c.paragrafo === r.centro.id) || (!r.centro && c.paragrafo === undefined)) {
          // centro
          if (!r.centro) {
            if (c.testo === '') return [d, undefined];
            const p = this.nuovoParagrafo(c.testo);
            return [conRiga(d, i, { ...r, centro: p }), p.id];
          }
          if (r.centro.testo === c.testo) return [d, undefined];
          // Cancellato tutto il centro di una riga con alternative: il centro resta vuoto.
          if (c.testo === '' && haAlternative(r)) return [conRiga(d, i, { ...r, centro: null }), undefined];
          return [conRiga(d, i, { ...r, centro: { ...r.centro, testo: c.testo } }), undefined];
        }
        const nuova = sostituisciParagrafo(r, c.paragrafo, (p) => (p.testo === c.testo ? p : { ...p, testo: c.testo }));
        return [nuova === r ? d : conRiga(d, i, nuova), undefined];
      }

      case 'ScriviTitolo': {
        const i = indice(d, c.titolo);
        const t = d.corpo[i];
        if (t.tipo !== 'titolo') rifiuta('non è un titolo');
        if ((t as Titolo).testo === c.testo) return [d, undefined];
        return [conElemento(d, i, { ...(t as Titolo), testo: c.testo }), undefined];
      }

      case 'NuovaRiga': {
        const i = indice(d, c.dopo);
        const nuova: Riga = { tipo: 'riga', id: nuovoId('r', this.usati), sinistra: [], centro: this.nuovoParagrafo(c.testo ?? ''), destra: [] };
        return [inserisci(d, i + 1, nuova), nuova.id];
      }

      case 'DividiParagrafo': {
        const [r, i] = riga(d, c.riga);
        const centro = r.centro ? { ...r.centro, testo: c.prima } : this.nuovoParagrafo(c.prima);
        // Le alternative restano con la prima metà.
        const prima: Riga = { ...r, centro, spazioDopo: undefined };
        const seconda: Riga = { tipo: 'riga', id: nuovoId('r', this.usati), sinistra: [], centro: this.nuovoParagrafo(c.dopo), destra: [], spazioDopo: r.spazioDopo };
        return [inserisci(conRiga(d, i, prima), i + 1, seconda), seconda.id];
      }

      case 'UnisciRighe': {
        const [r, i] = riga(d, c.riga);
        if (i === 0) rifiuta('è la prima riga');
        const sopra = d.corpo[i - 1];
        if (sopra.tipo !== 'riga') rifiuta('sopra c’è un titolo');
        if (haAlternative(r)) rifiuta('questa riga ha alternative: spostale o mettile in attesa prima di unire');
        const s = sopra as Riga;
        const testoSotto = r.centro?.testo ?? '';
        const centro = s.centro ? { ...s.centro, testo: s.centro.testo + testoSotto } : this.nuovoParagrafo(testoSotto);
        const corpo = d.corpo.slice();
        corpo.splice(i - 1, 2, { ...s, centro, spazioDopo: r.spazioDopo });
        return [{ ...d, corpo }, s.id];
      }

      case 'EliminaParagrafo': {
        const [r, i] = riga(d, c.riga);
        if (r.centro?.id === c.paragrafo) {
          if (!haAlternative(r)) rifiuta('per togliere la riga usa EliminaRiga');
          return [conRiga(d, i, { ...r, centro: null }), undefined];
        }
        const nuova = { ...r, sinistra: r.sinistra.filter((p) => p.id !== c.paragrafo), destra: r.destra.filter((p) => p.id !== c.paragrafo) };
        if (nuova.sinistra.length === r.sinistra.length && nuova.destra.length === r.destra.length) rifiuta('paragrafo non trovato');
        if (!nuova.centro && !haAlternative(nuova)) {
          const corpo = d.corpo.slice();
          corpo.splice(i, 1);
          if (corpo.length === 0) rifiuta('il documento deve avere almeno una riga');
          return [{ ...d, corpo }, undefined];
        }
        return [conRiga(d, i, nuova), undefined];
      }

      case 'AggiungiAlternativa': {
        const [r, i] = riga(d, c.riga);
        const p = this.nuovoParagrafo('');
        // L'alternativa nuova si mette subito accanto al centro.
        const nuova = c.lato === 'sinistra' ? { ...r, sinistra: [...r.sinistra, p] } : { ...r, destra: [p, ...r.destra] };
        return [conRiga(d, i, nuova), p.id];
      }

      case 'MandaDiLato': {
        const [r, i] = riga(d, c.riga);
        if (!r.centro) rifiuta('il centro è già vuoto');
        const ce = r.centro as Paragrafo;
        const nuova = c.lato === 'sinistra' ? { ...r, sinistra: [...r.sinistra, ce], centro: null } : { ...r, destra: [ce, ...r.destra], centro: null };
        return [conRiga(d, i, nuova), undefined];
      }

      case 'ScorriRiga': {
        const [r, i] = riga(d, c.riga);
        // La riga è una fila: [sinistra...] CENTRO [destra...]. Scorrere sposta la finestra.
        if (c.lato === 'destra') {
          if (r.destra.length === 0) rifiuta('non ci sono alternative a destra');
          const [nuovo, ...resto] = r.destra;
          return [conRiga(d, i, { ...r, sinistra: r.centro ? [...r.sinistra, r.centro] : r.sinistra, centro: nuovo, destra: resto }), nuovo.id];
        } else {
          if (r.sinistra.length === 0) rifiuta('non ci sono alternative a sinistra');
          const nuovo = r.sinistra[r.sinistra.length - 1];
          return [conRiga(d, i, { ...r, sinistra: r.sinistra.slice(0, -1), centro: nuovo, destra: r.centro ? [r.centro, ...r.destra] : r.destra }), nuovo.id];
        }
      }

      case 'PortaAlCentro': {
        const [r, i] = riga(d, c.riga);
        if (r.centro?.id === c.paragrafo) return [d, undefined];
        const fila = [...r.sinistra, ...(r.centro ? [r.centro] : []), ...r.destra];
        const k = fila.findIndex((p) => p.id === c.paragrafo);
        if (k < 0) rifiuta('paragrafo non trovato nella riga');
        return [conRiga(d, i, { ...r, sinistra: fila.slice(0, k), centro: fila[k], destra: fila.slice(k + 1) }), c.paragrafo];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Aiuti

function indice(d: Documento, id: Id): number {
  const i = d.corpo.findIndex((e) => e.id === id);
  if (i < 0) rifiuta('elemento non trovato');
  return i;
}

function riga(d: Documento, id: Id): [Riga, number] {
  const i = indice(d, id);
  const e = d.corpo[i];
  if (e.tipo !== 'riga') rifiuta('non è una riga');
  return [e as Riga, i];
}

function conElemento(d: Documento, i: number, e: Elemento): Documento {
  const corpo = d.corpo.slice();
  corpo[i] = e;
  return { ...d, corpo };
}
const conRiga = conElemento;

function inserisci(d: Documento, i: number, e: Elemento): Documento {
  const corpo = d.corpo.slice();
  corpo.splice(i, 0, e);
  return { ...d, corpo };
}

function sostituisciParagrafo(r: Riga, id: Id, f: (p: Paragrafo) => Paragrafo): Riga {
  const map = (ps: readonly Paragrafo[]) => {
    let cambiato = false;
    const nuovi = ps.map((p) => {
      if (p.id !== id) return p;
      const q = f(p);
      if (q !== p) cambiato = true;
      return q;
    });
    return cambiato ? nuovi : ps;
  };
  const sinistra = map(r.sinistra);
  const destra = map(r.destra);
  if (sinistra === r.sinistra && destra === r.destra) {
    if (!r.sinistra.some((p) => p.id === id) && !r.destra.some((p) => p.id === id)) rifiuta('paragrafo non trovato nella riga');
    return r;
  }
  return { ...r, sinistra, destra };
}

/** Confronta due versioni del documento: quali elementi sono cambiati e se è cambiato l'ordine. */
export function differenze(a: Documento, b: Documento): { cambiati: Set<Id>; struttura: boolean } {
  const cambiati = new Set<Id>();
  let struttura = a.corpo.length !== b.corpo.length;
  const n = Math.min(a.corpo.length, b.corpo.length);
  for (let i = 0; i < n; i++) {
    const x = a.corpo[i];
    const y = b.corpo[i];
    if (x === y) continue;
    if (x.id !== y.id) struttura = true;
    cambiati.add(y.id);
  }
  if (struttura) {
    const vecchi = new Map(a.corpo.map((e) => [e.id, e]));
    for (const e of b.corpo) if (vecchi.get(e.id) !== e) cambiati.add(e.id);
  }
  return { cambiati, struttura };
}
