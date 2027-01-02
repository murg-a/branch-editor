// Nucleo · Comandi (+ Annulla e ripeti, tenuti qui per la prova tecnica)
// Il documento cambia solo attraverso questi comandi. Ogni comando controlla che la richiesta
// sia valida, fa la modifica e conserva lo stato precedente: per questo l'annulla funziona
// allo stesso modo da qualunque vista. Un comando rifiutato non lascia tracce.

import {
  type Blocco,
  type Documento,
  type ParagrafoInAttesa,
  type Elemento,
  type Id,
  type Paragrafo,
  type Riga,
  type Titolo,
  type TipoBlocco,
  haAlternative,
  livelloTitolo,
  nuovoId,
} from '../modello';

export type Lato = 'sinistra' | 'destra';

export type Comando =
  | { nome: 'ScriviTesto'; riga: Id; paragrafo?: Id; testo: string; /** se cambia, es. ci si mette un'immagine */ tipo?: TipoBlocco }
  | { nome: 'ScriviTitolo'; titolo: Id; testo: string }
  | { nome: 'NuovaRiga'; /** null = in cima al documento */ dopo: Id | null; testo?: string; tipo?: TipoBlocco }
  | { nome: 'DividiParagrafo'; riga: Id; prima: string; dopo: string }
  | { nome: 'UnisciRighe'; riga: Id }
  | { nome: 'EliminaParagrafo'; riga: Id; paragrafo: Id }
  | { nome: 'AggiungiAlternativa'; riga: Id; lato: Lato }
  | { nome: 'MandaDiLato'; riga: Id; lato: Lato }
  | { nome: 'ScorriRiga'; riga: Id; lato: Lato }
  | { nome: 'PortaAlCentro'; riga: Id; paragrafo: Id }
  /** Sposta un paragrafo di un posto nella sua riga; il posto del centro resta fermo. */
  | { nome: 'RiordinaRiga'; riga: Id; paragrafo: Id; verso: Lato }
  /** Porta un paragrafo (da una riga o da In attesa) in un'altra riga o in un punto nuovo del tronco. */
  | { nome: 'SpostaParagrafo'; paragrafo: Id; verso: Destinazione }
  | { nome: 'MettiInAttesa'; paragrafo: Id }
  | { nome: 'ScriviInAttesa'; paragrafo: Id; testo: string }
  | { nome: 'ImpostaTitoloScheda'; paragrafo: Id; titolo: string }
  | { nome: 'CambiaTipo'; elemento: Id; in: TipoBlocco | 'titolo'; testo: string }
  | { nome: 'Incolla'; riga: Id; prima: string; dopo: string; elementi: Elemento[] }
  | { nome: 'CancellaTratto'; primo: Id; ultimo: Id; prima: string; dopo: string; /** il tipo di ciò che resta nel primo, se cambia */ tipo?: TipoBlocco }
  /** Sposta un titolo con tutto il suo capitolo prima di un altro titolo (null = in fondo). Solo dall'Indice. */
  | { nome: 'SpostaCapitolo'; titolo: Id; prima: Id | null }
  | { nome: 'SostituisciDocumento'; documento: Documento }
  /** Molti testi cambiati insieme (Sostituisci tutto della ricerca): un solo passo di annulla. */
  | { nome: 'SostituisciTesti'; cambi: readonly { elemento: Id; paragrafo?: Id; dove: 'centro' | 'titolo' | 'alternativa' | 'attesa'; testo: string }[]; note?: NoteDelFile }
  /** Le note in fondo al file e quelle nascoste, preparate da chi sa leggere il markdown. */
  | { nome: 'AggiornaNote'; note: NoteDelFile; /** per unire le battute nella stessa nota */ etichetta?: string }
  /** L'intestazione del file (titolo, fonti…), preparata da chi sa leggere lo YAML. */
  | { nome: 'ScriviIntestazione'; intestazione: Blocco | null }
  /** Un paragrafo di una versione passata torna come alternativa nella sua riga (o In attesa, se riga è null). */
  | { nome: 'RecuperaComeRamo'; paragrafo: Paragrafo; riga: Id | null }
  /** Una riga o un titolo di una versione passata tornano al loro posto nel tronco (null = all'inizio). */
  | { nome: 'RimettiElemento'; elemento: Elemento; dopo: Id | null }
  /** Tutto il documento torna com'era in una versione passata. Si può annullare. */
  | { nome: 'RipristinaVersione'; documento: Documento };

export interface NoteDelFile {
  note: readonly Blocco[];
  noteNascoste: Blocco | null;
}

/**
 * Dove va un paragrafo spostato:
 * - in una riga, accanto al centro sul lato indicato (o al centro, se è vuoto e lato è 'centro');
 * - in una riga nuova del tronco, dopo l'elemento indicato (null = all'inizio).
 */
export type Destinazione = { riga: Id; lato: Lato | 'centro' } | { dopo: Id | null };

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
      const chiave =
        c.nome === 'ScriviTesto' ? `t:${c.riga}:${c.paragrafo ?? 'c'}` : c.nome === 'ScriviTitolo' ? `h:${c.titolo}` : c.nome === 'ScriviInAttesa' ? `a:${c.paragrafo}` : c.nome === 'ImpostaTitoloScheda' ? `s:${c.paragrafo}` : c.nome === 'AggiornaNote' && c.etichetta ? `n:${c.etichetta}` : undefined;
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

  /**
   * Più comandi come un gesto solo: quello che fa fa() diventa un unico passo di annulla
   * (es. il richiamo nel testo e la nota nuova).
   */
  raggruppa(fa: () => void, nome = 'Gruppo') {
    this.chiudiPasso();
    const n = this.passato.length;
    fa();
    const nuovi = this.passato.splice(n);
    if (nuovi.length === 0) return;
    this.passato.push({ prima: nuovi[0].prima, dopo: nuovi[nuovi.length - 1].dopo, nome, tempo: Date.now() });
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

  /** Copia di un elemento venuto da fuori (es. testo incollato) con codici nuovi e non ancora usati. */
  private conCodiciNuovi(e: Elemento): Elemento {
    const p = (x: Paragrafo): Paragrafo => ({ ...x, id: nuovoId('p', this.usati), idNelFile: undefined });
    if (e.tipo === 'titolo') return { ...e, id: nuovoId('t', this.usati), idNelFile: undefined, spazioDopo: undefined };
    return { ...e, id: nuovoId('r', this.usati), sinistra: e.sinistra.map(p), centro: e.centro && p(e.centro), destra: e.destra.map(p), spazioDopo: undefined };
  }

  private nuovoParagrafo(testo = ''): Paragrafo {
    return { id: nuovoId('p', this.usati), tipo: 'testo', testo };
  }

  private applica(d: Documento, c: Comando): [Documento, Id | undefined] {
    switch (c.nome) {
      case 'SostituisciDocumento':
        return [c.documento, undefined];

      case 'ScriviIntestazione': {
        if (c.intestazione === d.intestazione || (c.intestazione && d.intestazione && c.intestazione.testo === d.intestazione.testo)) return [d, undefined];
        return [{ ...d, intestazione: c.intestazione }, undefined];
      }

      case 'RipristinaVersione':
        this.registraCodici(c.documento);
        return [c.documento, undefined];

      case 'RecuperaComeRamo': {
        if (!c.paragrafo.testo.trim()) rifiuta('un paragrafo vuoto non si recupera');
        const { spazioDopo: _s, idNelFile: _n, ...vecchio } = c.paragrafo as ParagrafoInAttesa;
        const p: Paragrafo = { ...vecchio, id: nuovoId('p', this.usati) };
        if (c.riga === null) return [{ ...d, attesa: [...d.attesa, p] }, p.id];
        const [r, i] = riga(d, c.riga);
        return [conRiga(d, i, { ...r, destra: [p, ...r.destra] }), p.id];
      }

      case 'RimettiElemento': {
        const nuovo = this.conCodiciNuovi(c.elemento);
        return [inserisci(d, c.dopo === null ? 0 : indice(d, c.dopo) + 1, nuovo), nuovo.id];
      }

      case 'AggiornaNote': {
        if (c.note.note === d.note && c.note.noteNascoste === d.noteNascoste) return [d, undefined];
        return [{ ...d, note: c.note.note, noteNascoste: c.note.noteNascoste }, undefined];
      }

      case 'SostituisciTesti': {
        if (c.cambi.length === 0 && !c.note) rifiuta('niente da sostituire');
        let nuovo = d;
        for (const x of c.cambi) {
          const passo: Comando =
            x.dove === 'titolo'
              ? { nome: 'ScriviTitolo', titolo: x.elemento, testo: x.testo }
              : x.dove === 'attesa'
                ? { nome: 'ScriviInAttesa', paragrafo: x.paragrafo ?? x.elemento, testo: x.testo }
                : { nome: 'ScriviTesto', riga: x.elemento, paragrafo: x.paragrafo, testo: x.testo };
          nuovo = this.applica(nuovo, passo)[0];
        }
        if (c.note) nuovo = { ...nuovo, note: c.note.note, noteNascoste: c.note.noteNascoste };
        return [nuovo, undefined];
      }

      case 'CambiaTipo': {
        // Il testo con i nuovi segni (es. "- " degli elenchi, "# " dei titoli) lo prepara la vista:
        // il nucleo non interpreta il markdown, cambia solo il tipo e il testo insieme.
        const i = indice(d, c.elemento);
        const e = d.corpo[i];
        if (c.in === 'titolo') {
          if (e.tipo === 'titolo') return e.testo === c.testo ? [d, undefined] : [conElemento(d, i, { ...e, testo: c.testo }), undefined];
          if (haAlternative(e)) rifiuta('questa riga ha alternative: un titolo non può averne');
          if (!e.centro) rifiuta('il centro è vuoto');
          return [conElemento(d, i, { tipo: 'titolo', id: e.id, testo: c.testo, spazioDopo: e.spazioDopo }), undefined];
        }
        if (e.tipo === 'titolo') {
          const r: Riga = { tipo: 'riga', id: e.id, sinistra: [], centro: { ...this.nuovoParagrafo(c.testo), tipo: c.in }, destra: [], spazioDopo: e.spazioDopo };
          return [conElemento(d, i, r), undefined];
        }
        if (!e.centro) rifiuta('il centro è vuoto');
        const centro = e.centro!;
        if (centro.tipo === c.in && centro.testo === c.testo) return [d, undefined];
        return [conRiga(d, i, { ...e, centro: { ...centro, tipo: c.in, testo: c.testo } }), undefined];
      }

      case 'CancellaTratto': {
        // Cancella il testo del tronco da un punto del primo elemento a un punto dell'ultimo.
        // In mezzo: le righe senza alternative spariscono, quelle con alternative restano con il
        // centro vuoto (i rami non si toccano), i titoli spariscono. "prima" e "dopo" sono il
        // testo che resta nel primo e nell'ultimo elemento.
        const i = indice(d, c.primo);
        const j = indice(d, c.ultimo);
        if (j <= i) rifiuta('il tratto va da un elemento a uno successivo');
        const primo = d.corpo[i];
        const ultimo = d.corpo[j];
        const unisci = ultimo.tipo === 'titolo' || !haAlternative(ultimo);
        const testoPrimo = c.prima + (unisci ? c.dopo : '');
        const lista: Elemento[] = [];
        if (primo.tipo === 'titolo') {
          // Cancellato dall'inizio del titolo: al suo posto resta un paragrafo.
          lista.push(c.prima === '' ? { tipo: 'riga', id: primo.id, sinistra: [], centro: this.nuovoParagrafo(testoPrimo), destra: [] } : { ...primo, testo: testoPrimo });
        } else if (primo.centro) {
          lista.push(testoPrimo === '' && haAlternative(primo) ? { ...primo, centro: null } : { ...primo, centro: { ...primo.centro, tipo: c.tipo ?? primo.centro.tipo, testo: testoPrimo } });
        } else lista.push(testoPrimo ? { ...primo, centro: { ...this.nuovoParagrafo(testoPrimo), tipo: c.tipo ?? 'testo' } } : primo);
        for (const e of d.corpo.slice(i + 1, j)) if (e.tipo === 'riga' && haAlternative(e)) lista.push(e.centro ? { ...e, centro: null } : e);
        if (!unisci && ultimo.tipo === 'riga') lista.push(c.dopo ? { ...ultimo, centro: ultimo.centro ? { ...ultimo.centro, tipo: ultimo.centro.tipo === 'immagine' ? 'testo' : ultimo.centro.tipo, testo: c.dopo } : this.nuovoParagrafo(c.dopo) } : { ...ultimo, centro: null });
        else lista[lista.length - 1] = { ...lista[lista.length - 1], spazioDopo: ultimo.spazioDopo } as Elemento;
        const corpo = d.corpo.slice();
        corpo.splice(i, j - i + 1, ...lista);
        return [{ ...d, corpo }, primo.id];
      }

      case 'Incolla': {
        // Il testo prima del cursore resta nella riga (con le sue alternative) e si unisce al primo
        // paragrafo incollato; il testo dopo il cursore si unisce all'ultimo. Un solo passo.
        const [r, i] = riga(d, c.riga);
        if (c.elementi.length === 0) rifiuta('niente da incollare');
        const nuovi = c.elementi.map((e) => this.conCodiciNuovi(e));
        const primo = nuovi[0];
        const corpo = d.corpo.slice();
        const lista: Elemento[] = [];
        let k = 0;
        if (primo.tipo === 'riga' && primo.centro && !haAlternative(primo)) {
          const centro = r.centro ? { ...r.centro, tipo: c.prima ? r.centro.tipo : primo.centro.tipo, testo: c.prima + primo.centro.testo } : { ...primo.centro, testo: c.prima + primo.centro.testo };
          lista.push({ ...r, centro, spazioDopo: undefined });
          k = 1;
        } else if (c.prima || haAlternative(r)) {
          lista.push({ ...r, centro: r.centro ? { ...r.centro, testo: c.prima } : c.prima ? this.nuovoParagrafo(c.prima) : null, spazioDopo: undefined });
        }
        lista.push(...nuovi.slice(k));
        if (c.dopo) {
          const ultimo = lista[lista.length - 1];
          if (lista.length > 1 && ultimo.tipo === 'riga' && ultimo.centro && !haAlternative(ultimo)) lista[lista.length - 1] = { ...ultimo, centro: { ...ultimo.centro, testo: ultimo.centro.testo + c.dopo } };
          else lista.push({ tipo: 'riga', id: nuovoId('r', this.usati), sinistra: [], centro: this.nuovoParagrafo(c.dopo), destra: [] });
        }
        const fine = lista[lista.length - 1];
        lista[lista.length - 1] = { ...fine, spazioDopo: r.spazioDopo } as Elemento;
        corpo.splice(i, 1, ...lista);
        staccaPrecedente(corpo, i);
        return [{ ...d, corpo }, lista[lista.length - 1].id];
      }

      case 'ScriviTesto': {
        const [r, i] = riga(d, c.riga);
        if (c.paragrafo === undefined || (r.centro && c.paragrafo === r.centro.id) || (!r.centro && c.paragrafo === undefined)) {
          // centro
          if (!r.centro) {
            if (c.testo === '') return [d, undefined];
            const p = { ...this.nuovoParagrafo(c.testo), tipo: c.tipo ?? 'testo' };
            return [conRiga(d, i, { ...r, centro: p }), p.id];
          }
          const tipo = c.tipo ?? r.centro.tipo;
          if (r.centro.testo === c.testo && r.centro.tipo === tipo) return [d, undefined];
          // Cancellato tutto il centro di una riga con alternative: il centro resta vuoto.
          if (c.testo === '' && haAlternative(r)) return [conRiga(d, i, { ...r, centro: null }), undefined];
          return [conRiga(d, i, { ...r, centro: { ...r.centro, tipo, testo: c.testo } }), undefined];
        }
        const nuova = sostituisciParagrafo(r, c.paragrafo, (p) => (p.testo === c.testo && p.tipo === (c.tipo ?? p.tipo) ? p : { ...p, tipo: c.tipo ?? p.tipo, testo: c.testo }));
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
        const i = c.dopo === null ? -1 : indice(d, c.dopo);
        const nuova: Riga = { tipo: 'riga', id: nuovoId('r', this.usati), sinistra: [], centro: { ...this.nuovoParagrafo(c.testo ?? ''), tipo: c.tipo ?? 'testo' }, destra: [] };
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
        if (testoSotto && (s.centro?.tipo === 'immagine' || (r.centro?.tipo === 'immagine' && s.centro?.testo))) rifiuta('un’immagine sta da sola nel suo paragrafo');
        // Sopra non c'è niente di scritto: resta il paragrafo di sotto, con il suo tipo.
        const centro = s.centro?.testo ? { ...s.centro, testo: s.centro.testo + testoSotto } : { ...(s.centro ?? this.nuovoParagrafo('')), tipo: r.centro?.tipo ?? 'testo', testo: testoSotto };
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

      case 'RiordinaRiga': {
        const [r, i] = riga(d, c.riga);
        const c0 = r.sinistra.length;
        const fila: (Paragrafo | null)[] = [...r.sinistra, r.centro, ...r.destra];
        const k = fila.findIndex((p) => p?.id === c.paragrafo);
        if (k < 0) rifiuta('paragrafo non trovato nella riga');
        const j = k + (c.verso === 'sinistra' ? -1 : 1);
        if (j < 0 || j >= fila.length) {
          // Il centro spinto oltre il bordo lascia il suo posto vuoto (come "manda di lato").
          if (k !== c0) rifiuta(c.verso === 'sinistra' ? 'è già il primo della riga' : 'è già l’ultimo della riga');
          return this.applica(d, { nome: 'MandaDiLato', riga: c.riga, lato: c.verso });
        }
        [fila[k], fila[j]] = [fila[j], fila[k]];
        return [conRiga(d, i, rigaDaFila(r, fila, c0)), undefined];
      }

      case 'ImpostaTitoloScheda': {
        const t = c.titolo.trim();
        const cambia = (p: Paragrafo): Paragrafo => {
          if ((p.titoloScheda ?? '') === t) return p;
          const { titoloScheda: _via, ...resto } = p;
          return t ? { ...resto, titoloScheda: t } : resto;
        };
        const ka = d.attesa.findIndex((p) => p.id === c.paragrafo);
        if (ka >= 0) {
          const q = cambia(d.attesa[ka]);
          if (q === d.attesa[ka]) return [d, undefined];
          const attesa = d.attesa.slice();
          attesa[ka] = q;
          return [{ ...d, attesa }, undefined];
        }
        const [r, i] = rigaDelParagrafo(d, c.paragrafo);
        const nuova = r.centro?.id === c.paragrafo ? (cambia(r.centro) === r.centro ? r : { ...r, centro: cambia(r.centro) }) : sostituisciParagrafo(r, c.paragrafo, cambia);
        return [nuova === r ? d : conRiga(d, i, nuova), undefined];
      }

      case 'ScriviInAttesa': {
        const k = d.attesa.findIndex((p) => p.id === c.paragrafo);
        if (k < 0) rifiuta('paragrafo non trovato in attesa');
        if (d.attesa[k].testo === c.testo) return [d, undefined];
        const attesa = d.attesa.slice();
        attesa[k] = { ...attesa[k], testo: c.testo };
        return [{ ...d, attesa }, undefined];
      }

      case 'MettiInAttesa': {
        const [senza, p] = togli(d, c.paragrafo);
        if (!p.testo.trim()) rifiuta('un paragrafo vuoto non va in attesa');
        if (d.attesa.some((x) => x.id === p.id)) return [d, undefined];
        const { spazioDopo: _s, ...pulito } = p as ParagrafoInAttesa;
        return [{ ...senza, attesa: [...senza.attesa, pulito] }, undefined];
      }

      case 'SpostaCapitolo': {
        // Il capitolo: il titolo e tutto ciò che segue, fino al titolo successivo dello stesso
        // livello o più alto. Si sposta in blocco, con le alternative: nessun testo cambia.
        const i = indice(d, c.titolo);
        const t = d.corpo[i];
        if (t.tipo !== 'titolo') rifiuta('si spostano solo i capitoli, partendo dal loro titolo');
        const fine = fineCapitolo(d.corpo, i);
        let k = d.corpo.length;
        if (c.prima !== null) {
          k = indice(d, c.prima);
          if (d.corpo[k].tipo !== 'titolo') rifiuta('un capitolo va prima di un altro titolo o in fondo');
        }
        if (k >= i && k <= fine) {
          if (k === i || k === fine) return [d, undefined]; // già lì
          rifiuta('un capitolo non può andare dentro sé stesso');
        }
        const blocco = d.corpo.slice(i, fine);
        const resto = [...d.corpo.slice(0, i), ...d.corpo.slice(fine)];
        const pos = k > i ? k - blocco.length : k;
        // Gli a capo singoli (fine del file) non devono restare in mezzo al documento.
        const stacca = (e: Elemento) => (e.spazioDopo !== undefined && !e.spazioDopo.includes('\n\n') ? ({ ...e, spazioDopo: undefined } as Elemento) : e);
        const corpo = [...resto.slice(0, pos), ...blocco.slice(0, -1), stacca(blocco[blocco.length - 1]), ...resto.slice(pos)];
        if (pos > 0) corpo[pos - 1] = stacca(corpo[pos - 1]);
        if (i > 0 && i - 1 < resto.length && pos !== i) {
          const prima = resto[i - 1];
          const j = corpo.indexOf(prima);
          if (j >= 0 && j < corpo.length - 1) corpo[j] = stacca(prima);
        }
        return [{ ...d, corpo }, undefined];
      }

      case 'SpostaParagrafo': {
        const v = c.verso;
        // Lasciato dove già sta: nessun cambiamento.
        if ('riga' in v) {
          const dest = d.corpo.find((e) => e.id === v.riga);
          if (!dest || dest.tipo !== 'riga') rifiuta('riga di destinazione non trovata');
          const rd = dest as Riga;
          if (v.lato === 'centro' && rd.centro?.id === c.paragrafo) return [d, undefined];
          if (v.lato === 'sinistra' && rd.sinistra[rd.sinistra.length - 1]?.id === c.paragrafo) return [d, undefined];
          if (v.lato === 'destra' && rd.destra[0]?.id === c.paragrafo) return [d, undefined];
        }
        const [senza, p0] = togli(d, c.paragrafo);
        const { spazioDopo: _s, ...p } = p0 as ParagrafoInAttesa;
        if ('riga' in v) {
          const k = senza.corpo.findIndex((e) => e.id === v.riga);
          if (k < 0) {
            // La riga di destinazione era fatta solo di questo paragrafo: resta com'era.
            return [d, undefined];
          }
          const r = senza.corpo[k] as Riga;
          let nuova: Riga;
          if (v.lato === 'centro') {
            if (r.centro) rifiuta('il centro di questa riga è già occupato');
            nuova = { ...r, centro: p };
          } else nuova = v.lato === 'sinistra' ? { ...r, sinistra: [...r.sinistra, p] } : { ...r, destra: [p, ...r.destra] };
          return [conRiga(senza, k, nuova), p.id];
        }
        // Riga nuova nel tronco.
        let pos = 0;
        if (v.dopo !== null) {
          const k = d.corpo.findIndex((e) => e.id === v.dopo);
          if (k < 0) rifiuta('punto di destinazione non trovato');
          pos = k + 1;
          // Se la riga d'origine (prima del punto) è sparita, il punto sale di uno.
          const tolta = d.corpo.findIndex((e, n) => n < pos && !senza.corpo.some((x) => x.id === e.id));
          if (tolta >= 0) pos--;
        }
        const nuova: Riga = { tipo: 'riga', id: nuovoId('r', this.usati), sinistra: [], centro: p, destra: [] };
        return [inserisci(senza, pos, nuova), nuova.id];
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

/** Dove finisce il capitolo che comincia con il titolo in posizione i (indice escluso). */
export function fineCapitolo(corpo: readonly Elemento[], i: number): number {
  const l = livelloTitolo(corpo[i] as Titolo);
  let j = i + 1;
  while (j < corpo.length) {
    const e = corpo[j];
    if (e.tipo === 'titolo' && livelloTitolo(e) <= l) break;
    j++;
  }
  return j;
}

function riga(d: Documento, id: Id): [Riga, number] {
  const i = indice(d, id);
  const e = d.corpo[i];
  if (e.tipo !== 'riga') rifiuta('non è una riga');
  return [e as Riga, i];
}

/** Ricostruisce una riga da una fila di posti, con il centro al posto c0. Toglie i posti vuoti fuori dal centro. */
function rigaDaFila(r: Riga, fila: (Paragrafo | null)[], c0: number): Riga {
  const sinistra = fila.slice(0, c0).filter((p): p is Paragrafo => !!p);
  const destra = fila.slice(c0 + 1).filter((p): p is Paragrafo => !!p);
  return { ...r, sinistra, centro: fila[c0], destra };
}

function rigaDelParagrafo(d: Documento, id: Id): [Riga, number] {
  const i = d.corpo.findIndex((e) => e.tipo === 'riga' && (e.centro?.id === id || e.sinistra.some((p) => p.id === id) || e.destra.some((p) => p.id === id)));
  if (i < 0) rifiuta('paragrafo non trovato');
  return [d.corpo[i] as Riga, i];
}

/**
 * Toglie un paragrafo da dove sta (una riga o In attesa) e lo restituisce. Se era il centro,
 * il centro resta vuoto; se la riga resta senza nulla, la riga sparisce.
 */
function togli(d: Documento, id: Id): [Documento, Paragrafo] {
  const ka = d.attesa.findIndex((p) => p.id === id);
  if (ka >= 0) return [{ ...d, attesa: d.attesa.filter((_, n) => n !== ka) }, d.attesa[ka]];
  const [r, i] = rigaDelParagrafo(d, id);
  let p: Paragrafo;
  let nuova: Riga;
  if (r.centro?.id === id) {
    p = r.centro;
    nuova = { ...r, centro: null };
  } else {
    p = [...r.sinistra, ...r.destra].find((x) => x.id === id)!;
    nuova = { ...r, sinistra: r.sinistra.filter((x) => x.id !== id), destra: r.destra.filter((x) => x.id !== id) };
  }
  if (!nuova.centro && !haAlternative(nuova)) {
    const corpo = d.corpo.slice();
    corpo.splice(i, 1);
    if (!corpo.some((e) => e.tipo === 'riga')) corpo.push({ tipo: 'riga', id: id + '-r', sinistra: [], centro: { id: id + '-v', tipo: 'testo', testo: '' }, destra: [] });
    return [{ ...d, corpo }, p];
  }
  return [conRiga(d, i, nuova), p];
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
  staccaPrecedente(corpo, i);
  return { ...d, corpo };
}

/** L'elemento prima di uno inserito non deve restarci attaccato con un solo a capo (es. era l'ultimo del file). */
function staccaPrecedente(corpo: Elemento[], i: number) {
  const p = corpo[i - 1];
  if (p && p.spazioDopo !== undefined && !p.spazioDopo.includes('\n\n')) corpo[i - 1] = { ...p, spazioDopo: undefined } as Elemento;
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
