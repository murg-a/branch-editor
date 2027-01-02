// Pannello Libreria (a sinistra): i documenti .md di una cartella scelta dalla persona, con le sue
// sottocartelle. I file restano normali file del computer: qui si vedono, si aprono, se ne creano.
// Il browser può chiedere di nuovo il permesso quando si riapre: allora basta un clic su «Riapri».

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import * as cartelle from '../../servizi/cartelle';
import './libreria.css';

export interface PropsLibreria {
  /** Il file aperto adesso (per segnarlo nell'elenco). */
  aperto: { nome: string; maniglia?: any } | null;
  apri: (d: cartelle.Documento) => void;
  /** Un documento appena creato: si apre vuoto. */
  creato: (maniglia: any) => void;
  /** La cartella si può leggere, o è cambiata: il documento aperto può essere lì dentro. */
  pronta: () => void;
  recenti: { chiave: string; nome: string; nota: string; apri: () => void }[];
  /** Cambia quando si salva o si apre qualcosa: l'elenco si rilegge. */
  giro: number;
  avvisa: (m: string) => void;
  chiudi: () => void;
}

interface Nodo {
  nome: string;
  /** "Romanzo/Scene" — vuoto per la cartella di partenza. */
  percorso: string;
  cartelle: Nodo[];
  documenti: cartelle.Documento[];
}

const ordine = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
const senzaEstensione = (n: string) => n.replace(/\.(md|markdown)$/i, '');
const piano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function albero(lista: readonly cartelle.Documento[]): Nodo {
  const radice: Nodo = { nome: '', percorso: '', cartelle: [], documenti: [] };
  const nodi = new Map([['', radice]]);
  for (const d of lista) {
    let qui = radice;
    d.dove.forEach((nome, k) => {
      const percorso = d.dove.slice(0, k + 1).join('/');
      let n = nodi.get(percorso);
      if (!n) {
        n = { nome, percorso, cartelle: [], documenti: [] };
        nodi.set(percorso, n);
        qui.cartelle.push(n);
      }
      qui = n;
    });
    qui.documenti.push(d);
  }
  for (const n of nodi.values()) {
    n.cartelle.sort((a, b) => ordine.compare(a.nome, b.nome));
    n.documenti.sort((a, b) => ordine.compare(a.nome, b.nome));
  }
  return radice;
}

/** Le cartelle chiuse restano chiuse finché la pagina è aperta, anche se si chiude il pannello. */
const chiuse = new Set<string>();

export function PannelloLibreria(p: PropsLibreria) {
  const [cartella, setCartella] = useState<cartelle.Cartella | null | undefined>(undefined);
  const [aperta, setAperta] = useState(false); // si può leggere?
  const [lista, setLista] = useState<cartelle.Documento[] | null>(null);
  const [troppi, setTroppi] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [nuovoIn, setNuovoIn] = useState<string | null>(null); // percorso della cartella dove si crea
  const [segnato, setSegnato] = useState<string | null>(null);
  const [, ridisegna] = useState(0);
  const corpo = useRef<HTMLDivElement>(null);
  const vivo = useRef(true);
  const props = useRef(p);
  props.current = p;
  const puo = cartelle.disponibile();

  const leggi = useCallback(async (c: cartelle.Cartella) => {
    try {
      const r = await cartelle.documenti(c);
      if (!vivo.current) return;
      setLista(r.documenti);
      setTroppi(r.troppi);
    } catch {
      if (!vivo.current) return;
      setLista([]);
      props.current.avvisa(`La cartella «${c.nome}» non si trova più: forse è stata spostata. Scegline un’altra.`);
    }
  }, []);

  const carica = useCallback(async () => {
    const c = puo ? await cartelle.libreria() : null;
    if (!vivo.current) return;
    setCartella(c);
    const ok = !!c && (await cartelle.permesso(c, false));
    if (!vivo.current) return;
    setAperta(ok);
    if (ok) await leggi(c);
  }, [leggi, puo]);

  useEffect(() => {
    vivo.current = true;
    void carica();
    // Si torna qui da un altro programma: i file possono essere cambiati.
    window.addEventListener('focus', carica);
    return () => {
      vivo.current = false;
      window.removeEventListener('focus', carica);
    };
  }, [carica, p.giro]);

  // Quale documento dell'elenco è quello aperto.
  useEffect(() => {
    let via = false;
    const m = p.aperto?.maniglia;
    if (!m || !lista) return setSegnato(null);
    void (async () => {
      for (const d of lista) {
        if (d.nome !== p.aperto!.nome) continue;
        if (await d.maniglia.isSameEntry(m).catch(() => false)) return void (via || setSegnato([...d.dove, d.nome].join('/')));
      }
      if (!via) setSegnato(null);
    })();
    return () => {
      via = true;
    };
  }, [lista, p.aperto]);

  const scegli = async () => {
    try {
      const c = await cartelle.scegli(true, cartella && aperta ? cartella.maniglia : undefined);
      if (!c) return;
      setLista(null);
      setFiltro('');
      setCartella(c);
      setAperta(true);
      await leggi(c);
      p.pronta();
    } catch {
      p.avvisa('Il browser non permette di usare questa cartella (per sicurezza rifiuta la Home e quelle di sistema): scegli una cartella dentro Documenti.');
    }
  };
  const riapri = async () => {
    if (!cartella || !(await cartelle.permesso(cartella, true))) return;
    setAperta(true);
    await leggi(cartella);
    p.pronta();
  };

  const crea = async (dove: string, nome: string) => {
    if (!cartella) return;
    try {
      const m = await cartelle.creaDocumento(cartella, dove ? dove.split('/') : [], nome);
      setNuovoIn(null);
      await leggi(cartella);
      p.creato(m);
    } catch (e: any) {
      p.avvisa(`Il documento non si è potuto creare: ${e?.name === 'Error' ? e.message : 'la cartella non si lascia scrivere'}.`);
    }
  };

  const radice = useMemo(() => albero(lista ?? []), [lista]);
  const trovati = useMemo(() => {
    const parole = piano(filtro).split(/\s+/).filter(Boolean);
    if (!parole.length || !lista) return null;
    return lista.filter((d) => parole.every((w) => piano([...d.dove, senzaEstensione(d.nome)].join('/')).includes(w))).sort((a, b) => ordine.compare(a.nome, b.nome));
  }, [filtro, lista]);

  // ↑ ↓ fra le voci, ← → per chiudere e aprire una cartella, Esc per uscire.
  const tasti = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (nuovoIn !== null) return setNuovoIn(null);
      if (filtro) return setFiltro('');
      return p.chiudi();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const voci = [...(corpo.current?.querySelectorAll<HTMLElement>('[data-voce-libreria]') ?? [])];
    const k = voci.indexOf(document.activeElement as HTMLElement);
    const altra = voci[k < 0 ? 0 : k + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!altra) return;
    e.preventDefault();
    altra.focus();
  };
  const alterna = (percorso: string) => {
    if (!chiuse.delete(percorso)) chiuse.add(percorso);
    ridisegna((n) => n + 1);
  };

  const voceDocumento = (d: cartelle.Documento, livello: number, conPercorso = false) => {
    const k = [...d.dove, d.nome].join('/');
    const qui = segnato === k;
    return (
      <button key={k} data-voce-libreria={k} className={'voce-libreria' + (qui ? ' attuale' : '')} aria-current={qui || undefined} style={{ paddingLeft: 24 + livello * 16 }} title={k} onClick={() => !qui && p.apri(d)}>
        <span className="nome-libreria">{senzaEstensione(d.nome)}</span>
        {conPercorso && d.dove.length > 0 && <span className="dove-libreria">{d.dove.join(' › ')}</span>}
      </button>
    );
  };

  const ramo = (n: Nodo, livello: number) => (
    <div key={n.percorso} role="group">
      {n.cartelle.map((c) => {
        const chiusa = chiuse.has(c.percorso);
        return (
          <div key={c.percorso}>
            <div className="riga-cartella">
              <button
                data-voce-libreria={c.percorso}
                className="voce-libreria cartella"
                aria-expanded={!chiusa}
                style={{ paddingLeft: 8 + livello * 16 }}
                onClick={() => alterna(c.percorso)}
                onKeyDown={(e) => ((e.key === 'ArrowLeft' && !chiusa) || (e.key === 'ArrowRight' && chiusa)) && (e.preventDefault(), alterna(c.percorso))}
              >
                <svg className={chiusa ? 'chiuso' : ''} width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 3l3 4 3-4z" />
                </svg>
                <span className="nome-libreria">{c.nome}</span>
              </button>
              <button className="aggiungi-qui consiglio consiglio-giu" aria-label={`Nuovo documento in ${c.nome}`} data-consiglio="Nuovo documento qui" onClick={() => (chiuse.delete(c.percorso), setNuovoIn(c.percorso))}>
                +
              </button>
            </div>
            {!chiusa && ramo(c, livello + 1)}
          </div>
        );
      })}
      {nuovoIn === n.percorso && <NomeNuovo livello={livello} crea={(nome) => crea(n.percorso, nome)} lascia={() => setNuovoIn(null)} />}
      {n.documenti.map((d) => voceDocumento(d, livello))}
    </div>
  );

  const recenti = p.recenti.length > 0 && (
    <section className="recenti-libreria" aria-label="Recenti">
      <h2>Recenti</h2>
      {p.recenti.map((r) => (
        <button key={r.chiave} data-voce-libreria={'recente:' + r.chiave} className="voce-libreria" style={{ paddingLeft: 24 }} onClick={r.apri}>
          <span className="nome-libreria">{r.nome}</span>
          <span className="dove-libreria">{r.nota}</span>
        </button>
      ))}
    </section>
  );

  return (
    <div className="libreria" ref={corpo} onKeyDown={tasti}>
      {cartella && aperta ? (
        <>
          <input className="filtro-libreria" type="text" value={filtro} placeholder="Cerca un documento" aria-label="Cerca un documento" spellCheck={false} onChange={(e) => setFiltro(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && trovati?.length && p.apri(trovati[0])} />
          <div className="elenco-libreria">
            <div className="nome-cartella" title={cartella.nome}>
              {cartella.nome}
            </div>
            {lista === null ? null : trovati ? (
              trovati.length ? trovati.map((d) => voceDocumento(d, 0, true)) : <p className="nota-libreria">Nessun documento con questo nome.</p>
            ) : (
              <>
                {ramo(radice, 0)}
                {!lista.length && nuovoIn === null && <p className="nota-libreria">In questa cartella non ci sono ancora documenti (.md).</p>}
                {troppi && <p className="nota-libreria">Ci sono moltissimi documenti: qui se ne vedono 2000.</p>}
              </>
            )}
            {recenti}
          </div>
          <div className="piede-libreria">
            <button onClick={() => (setFiltro(''), setNuovoIn(''))}>+ Nuovo</button>
            <button onClick={scegli}>Cambia cartella…</button>
          </div>
        </>
      ) : (
        <div className="elenco-libreria">
          {cartella ? (
            <div className="invito-libreria">
              <p>Il browser chiede ogni tanto di confermare che Branch può usare la tua cartella.</p>
              <button className="bottone-libreria" onClick={riapri}>
                Riapri «{cartella.nome}»
              </button>
              <button className="secondo-libreria" onClick={scegli}>
                Cambia cartella…
              </button>
            </div>
          ) : cartella === null ? (
            <div className="invito-libreria">
              {puo ? (
                <>
                  <p>Scegli la cartella dove tieni i tuoi documenti: li vedrai qui, con le sottocartelle. Restano normali file del tuo computer.</p>
                  <button className="bottone-libreria" onClick={scegli}>
                    Scegli la cartella…
                  </button>
                </>
              ) : (
                <p>Questo browser non permette di aprire una cartella intera: serve Chrome o Edge su un computer. Qui restano i documenti recenti.</p>
              )}
            </div>
          ) : null}
          {recenti}
        </div>
      )}
    </div>
  );
}

/** Il nome del documento nuovo, scritto dove comparirà: Invio lo crea, Esc lascia stare. */
function NomeNuovo({ livello, crea, lascia }: { livello: number; crea: (nome: string) => void; lascia: () => void }) {
  const [nome, setNome] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <input
      ref={ref}
      className="nome-nuovo"
      style={{ marginLeft: 24 + livello * 16 }}
      value={nome}
      placeholder="Nome del documento"
      aria-label="Nome del documento nuovo"
      spellCheck={false}
      onChange={(e) => setNome(e.target.value)}
      onBlur={() => !nome.trim() && lascia()}
      onKeyDown={(e) => e.key === 'Enter' && nome.trim() && crea(nome.trim())}
    />
  );
}
