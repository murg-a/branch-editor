// Vista Mappa
// Il documento visto dall'alto: il tronco è una colonna dritta su una fascia color foglio, e ogni
// riga stende i suoi rami in fila, a sinistra e a destra, senza linee: solo un ‹ o › d'accento
// tra la fascia e il primo ramo. I titoli sono doppi filetti che attraversano la mappa.
// Clic seleziona, doppio clic apre l'editor a comparsa, trascinare sposta un paragrafo.
// Come il Testo, cambia il documento solo con i comandi del nucleo.

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import type { Comando, Destinazione, Lato, Nucleo } from '../../nucleo/comandi';
import { livelloTitolo, type Documento, type Elemento, type Id, type Paragrafo, type Riga, type Titolo } from '../../nucleo/modello';
import { numeraStruttura, testoLeggibile } from '../../nucleo/calcoli';
import { GEOMETRIA, ZOOM_MIN, passoLaterale, zoomVicino, type Geometria, type StatoMappa, type Zoom } from './geometria';
import { conDidascalia, partiImmagine } from '../../motori/traduttore-md';
import { Miniatura, usaImmagine } from './Miniatura';
import './mappa.css';

export interface PropsVistaMappa {
  nucleo: Nucleo;
  avvisa: (m: string) => void;
  stato: StatoMappa;
  cambia: (s: Partial<StatoMappa>) => void;
  /** Ricerca aperta: i paragrafi e i titoli trovati (gli altri si attenuano) e quello di adesso. */
  cerca?: { trovati: ReadonlySet<Id>; attuale: Id | null } | null;
}

const TIPO_DATI = 'application/x-branch-paragrafo';

// ---------------------------------------------------------------- testi brevi

function leggibile(md: string): string {
  return testoLeggibile(md).replace(/\s+/g, ' ').trim();
}
function primaFrase(t: string): string {
  const m = t.match(/^[\s\S]*?[.!?»](?=\s|$)/);
  return m ? m[0] : t;
}
function taglia(t: string, n: number): string {
  const p = t.split(/\s+/);
  return p.length > n ? p.slice(0, n).join(' ').replace(/[,;:.]$/, '') + '…' : t;
}
function descriviBlocco(p: Paragrafo): string | null {
  if (p.tipo === 'tabella') {
    const n = p.testo.split('\n').filter((r) => r.trim().startsWith('|')).length;
    return `Tabella · ${Math.max(0, n - 2)} righe`;
  }
  if (p.tipo === 'codice') return 'Codice';
  if (p.tipo === 'immagine') return 'Immagine: ' + (leggibile(p.testo) || 'senza didascalia');
  return null;
}

function testoTitolo(t: Titolo): string {
  return leggibile(t.testo.replace(/^#{1,6}[ \t]*/, '').replace(/[ \t]*#*[ \t]*$/, '').split('\n').filter((r) => !/^[=-]+\s*$/.test(r)).join(' '));
}

function contiene(e: Elemento, id: Id): boolean {
  return e.tipo === 'riga' && (e.centro?.id === id || e.sinistra.some((p) => p.id === id) || e.destra.some((p) => p.id === id));
}

// ---------------------------------------------------------------- bersaglio del trascinamento

type Bersaglio = { elemento: Id; dove: 'sinistra' | 'destra' | 'centro' | 'prima' | 'dopo' | 'fondo' } | { attesa: true };

// ---------------------------------------------------------------- vista

export function VistaMappa({ nucleo, avvisa, stato, cambia, cerca }: PropsVistaMappa) {
  const [doc, setDoc] = useState<Documento>(() => nucleo.leggi());
  const [scelto, setScelto] = useState<Id | null>(null);
  const [aperto, setAperto] = useState<Id | null>(null);
  const [trascinato, setTrascinato] = useState<Id | null>(null);
  const [bersaglio, setBersaglio] = useState<Bersaglio | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const [larghezza, setLarghezza] = useState(1000);

  useEffect(() => {
    setDoc(nucleo.leggi());
    return nucleo.ascolta(() => setDoc(nucleo.leggi()));
  }, [nucleo]);

  // Su un telefono la colonna In attesa parte chiusa (coprirebbe la mappa).
  useEffect(() => {
    if (window.innerWidth < 640 && stato.attesa) cambia({ attesa: false });
  }, []); // solo all'apertura della mappa

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const o = new ResizeObserver(() => setLarghezza(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const esegui = useCallback(
    (c: Comando) => {
      const e = nucleo.esegui(c, 'mappa');
      if (!e.ok) avvisa(e.motivo);
      return e.ok;
    },
    [nucleo, avvisa],
  );

  const z = stato.zoom;
  // Schermo stretto (telefono): il tronco parte da sinistra e si restringe per entrare; i rami
  // di sinistra si raggiungono scorrendo di lato.
  const stretto = larghezza < 640;
  const G = useMemo(() => {
    const g = GEOMETRIA[z];
    return stretto ? { ...g, Tw: Math.max(120, Math.min(g.Tw, larghezza - 2 * g.bm - 2 * g.m)) } : g;
  }, [z, stretto, larghezza]);
  const TL = (stretto ? G.m + G.bm : G.m + G.bw + G.gl) + stato.panX;
  const numeri = useMemo(() => numeraStruttura(doc.corpo), [doc.corpo]);
  const ultimoId = doc.corpo[doc.corpo.length - 1]?.id ?? null;

  // Quanto si può scorrere di lato: fin dove arrivano i rami.
  const limiti = useMemo(() => {
    let sx = 0;
    let dx = 0;
    for (const e of doc.corpo) if (e.tipo === 'riga') (sx = Math.max(sx, e.sinistra.length)), (dx = Math.max(dx, e.destra.length));
    return { sx, dx };
  }, [doc.corpo]);
  const limitaPan = useCallback(
    (p: number) => {
      const passo = passoLaterale(z);
      const max = Math.max(0, (limiti.sx - (stretto ? 0 : 1)) * passo + (stretto ? G.gl - G.bm : 0));
      const visibiliDx = Math.max(0, larghezza - (TL - stato.panX + G.Tw + G.gr));
      const min = -Math.max(0, limiti.dx * passo - visibiliDx);
      return Math.round(Math.max(min, Math.min(max, p)));
    },
    [z, limiti, larghezza, TL, stato.panX, G, stretto],
  );

  // La barra deve sapere fin dove si scorre: così ◂ ▸ si fermano ai bordi (senza scatti) e si spengono.
  const minPan = limitaPan(-1e9);
  const maxPan = limitaPan(1e9);
  useEffect(() => {
    if (stato.limiti?.min !== minPan || stato.limiti?.max !== maxPan) cambia({ limiti: { min: minPan, max: maxPan } });
  }, [minPan, maxPan, stato.limiti, cambia]);
  // Se i limiti cambiano (zoom, rami tolti) la mappa si riporta dentro.
  useEffect(() => {
    const giusto = limitaPan(stato.panX);
    if (giusto !== stato.panX) cambia({ panX: giusto });
  }, [stato.panX, limitaPan, cambia]);

  // Ricerca: il paragrafo trovato di adesso diventa la scheda scelta e si porta in vista.
  const trovati = cerca?.trovati ?? null;
  const attuale = cerca?.attuale ?? null;
  useEffect(() => {
    if (!attuale) return;
    setScelto(attuale);
    if (doc.attesa.some((p) => p.id === attuale) && !stato.attesa) cambia({ attesa: true });
    requestAnimationFrame(() => {
      const el = area.current?.parentElement?.querySelector(`[data-pid="${attuale}"]`) as HTMLElement | null;
      const a = area.current;
      if (!el || !a) return;
      if (el.closest('.colonna-attesa')) return el.scrollIntoView({ block: 'nearest' });
      // In alto e in basso si scorre la mappa; di lato si sposta la mappa (panX), non con la barra.
      const sc = a.querySelector('.mappa-scorrimento') as HTMLElement;
      const r = el.getBoundingClientRect();
      const ra = a.getBoundingClientRect();
      if (r.top < ra.top + 40 || r.bottom > ra.bottom - 40) sc.scrollTop += r.top + r.height / 2 - (ra.top + ra.height / 2);
      // Il tronco e i titoli: solo se sono del tutto fuori si torna al tronco (come ⌂).
      if (!el.classList.contains('ramo')) {
        if (r.right < ra.left || r.left > ra.right) cambia({ panX: 0 });
        return;
      }
      const margine = 40;
      let dx = 0;
      if (r.left < ra.left + margine) dx = ra.left + margine - r.left;
      else if (r.right > ra.right - margine) dx = ra.right - margine - r.right;
      if (dx) cambia({ panX: limitaPan(stato.panX + dx) });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attuale]);

  // Tastiera: zoom, scorrimento laterale, annulla.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const scrive = t.closest('input, textarea, [contenteditable="true"]');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === '+' || e.key === '=')) return e.preventDefault(), cambia({ zoom: zoomVicino(z, 1), panX: 0 });
      if (mod && e.key === '-') return e.preventDefault(), cambia({ zoom: zoomVicino(z, -1), panX: 0 });
      if (mod && e.key === '0') return e.preventDefault(), cambia({ zoom: ZOOM_MIN, panX: 0 });
      if (scrive) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? nucleo.ripeti('mappa') : nucleo.annulla('mappa');
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        nucleo.ripeti('mappa');
      } else if (!mod && e.key === 'ArrowLeft') cambia({ panX: limitaPan(stato.panX + passoLaterale(z)) });
      else if (!mod && e.key === 'ArrowRight') cambia({ panX: limitaPan(stato.panX - passoLaterale(z)) });
      else if (!mod && e.key === 'Home') cambia({ panX: 0 });
      else if (e.key === 'Enter' && scelto) setAperto(scelto);
      else if (e.key === 'Escape') setScelto(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [z, stato.panX, cambia, limitaPan, nucleo, scelto]);

  // Rotella: in orizzontale (o con Maiusc) scorre di lato; con Ctrl cambia zoom.
  const ultimoZoom = useRef(0);
  const rotella = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const ora = performance.now();
      if (ora - ultimoZoom.current > 250 && Math.abs(e.deltaY) > 2) {
        ultimoZoom.current = ora;
        cambia({ zoom: zoomVicino(z, e.deltaY < 0 ? 1 : -1), panX: 0 });
      }
      return;
    }
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (Math.abs(dx) > 0.5) cambia({ panX: limitaPan(stato.panX - dx) });
  };

  // ---------------------------------------------------------- trascinamento

  const inizia = (id: Id) => (e: DragEvent) => {
    e.dataTransfer.setData(TIPO_DATI, id);
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
    setTrascinato(id);
    setAperto(null);
  };
  const fine = () => {
    setTrascinato(null);
    setBersaglio(null);
  };
  // Un solo gestore stabile per tutte le righe (così le righe non si ridisegnano a ogni passo).
  const rif = useRef({ trascinato, bersaglio, TL, G });
  rif.current = { trascinato, bersaglio, TL, G };
  const sopra = useCallback((el: Elemento, e: DragEvent<HTMLDivElement>) => {
    const { trascinato, bersaglio, TL, G } = rif.current;
    if (!trascinato) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    let dove: 'sinistra' | 'destra' | 'centro' | 'prima' | 'dopo';
    if (el.tipo === 'titolo') dove = y < box.height / 2 ? 'prima' : 'dopo';
    else if (x < TL - G.bm) dove = 'sinistra';
    else if (x > TL + G.Tw + G.bm) dove = 'destra';
    else if (!el.centro && y > box.height * 0.2 && y < box.height * 0.8) dove = 'centro';
    else dove = y < box.height / 2 ? 'prima' : 'dopo';
    if (!bersaglio || !('elemento' in bersaglio) || bersaglio.elemento !== el.id || bersaglio.dove !== dove) setBersaglio({ elemento: el.id, dove });
  }, []);
  const lascia = (e: DragEvent) => {
    e.preventDefault();
    const id = trascinato ?? e.dataTransfer.getData(TIPO_DATI);
    const b = bersaglio;
    fine();
    if (!id || !b) return;
    if ('attesa' in b) {
      if (!doc.attesa.some((p) => p.id === id)) esegui({ nome: 'MettiInAttesa', paragrafo: id });
      return;
    }
    let verso: Destinazione;
    if (b.dove === 'prima' || b.dove === 'dopo' || b.dove === 'fondo') {
      const i = doc.corpo.findIndex((x) => x.id === b.elemento);
      verso = { dopo: b.dove !== 'prima' ? b.elemento : i > 0 ? doc.corpo[i - 1].id : null };
    } else verso = { riga: b.elemento, lato: b.dove };
    if (esegui({ nome: 'SpostaParagrafo', paragrafo: id, verso })) setScelto(id);
  };

  // ---------------------------------------------------------- disegno

  const stile = {
    '--g-gap': G.gap + 'px',
    '--g-tfs': G.tfs + 'px',
    '--g-rfs': Math.round(G.tfs * 0.8 * 10) / 10 + 'px',
    '--g-bpad': G.bpad,
    '--g-tpad': G.tpad,
    '--g-raggio': G.raggio + 'px',
  } as CSSProperties;

  const azioni = useMemo(() => ({ scegli: setScelto, apri: setAperto, inizia, fine }), []); // inizia e fine usano solo funzioni stabili

  return (
    <div className={`mappa zoom-${z}${trascinato ? ' trascina' : ''}${trovati ? ' cercando' : ''}`} style={stile}>
      <div className="mappa-area" ref={area} onWheel={rotella}>
        <div className="mappa-scorrimento" onClick={(e) => e.target === e.currentTarget && setScelto(null)}>
          <div className="mappa-contenuto" onDragOver={(e) => trascinato && e.preventDefault()} onDrop={lascia}>
            <div className="fascia" aria-hidden="true" style={{ left: TL - G.bm, width: G.Tw + 2 * G.bm }} />
            {doc.corpo.map((el) =>
              el.tipo === 'titolo' ? (
                <RigaTitolo
                  key={el.id}
                  t={el}
                  G={G}
                  TL={TL}
                  numero={stato.struttura ? numeri.titoli.get(el.id) : undefined}
                  segno={bersaglio && 'elemento' in bersaglio && bersaglio.elemento === el.id ? bersaglio.dove : null}
                  sopra={sopra}
                  trovato={trovati ? trovati.has(el.id) : null}
                />
              ) : (
                <RigaMappa
                  key={el.id}
                  r={el}
                  G={G}
                  z={z}
                  TL={TL}
                  numero={stato.struttura && z >= 75 ? numeri.paragrafi.get(el.id) : undefined}
                  scelto={scelto && contiene(el, scelto) ? scelto : null}
                  trascinato={trascinato && contiene(el, trascinato) ? trascinato : null}
                  segno={bersaglio && 'elemento' in bersaglio && bersaglio.elemento === el.id ? bersaglio.dove : null}
                  sopra={sopra}
                  azioni={azioni}
                  trovati={trovati && rigaTrovata(el, trovati) ? trovati : trovati ? NESSUNO : null}
                />
              ),
            )}
            {/* Sotto l'ultima riga: lasciare qui mette il paragrafo in fondo al testo. */}
            <div
              className={'fondo-tronco' + (trascinato ? ' attivo' : '') + (bersaglio && 'elemento' in bersaglio && bersaglio.elemento === ultimoId && bersaglio.dove === 'fondo' ? ' bersaglio' : '')}
              onDragOver={(e) => {
                if (!trascinato || !ultimoId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (!bersaglio || !('elemento' in bersaglio) || bersaglio.dove !== 'fondo') setBersaglio({ elemento: ultimoId, dove: 'fondo' });
              }}
            >
              {trascinato && (
                <div className="fondo-segno" style={{ marginLeft: TL - 8, width: G.Tw + 16 }}>
                  In fondo al testo
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="sfuma sfuma-sx" aria-hidden="true" />
        <div className="sfuma sfuma-dx" aria-hidden="true" />
        <div className="sfuma sfuma-giu" aria-hidden="true" />
        <p className="aiuto-mappa">Clic per selezionare · doppio clic per modificare · trascina un paragrafo per spostarlo</p>
        {aperto && <EditorComparsa nucleo={nucleo} doc={doc} id={aperto} chiudi={() => setAperto(null)} esegui={esegui} larghezza={larghezza} />}
      </div>
      {stato.attesa && (
        <aside
          className={'colonna-attesa' + (bersaglio && 'attesa' in bersaglio ? ' bersaglio' : '')}
          aria-label="In attesa"
          onDragOver={(e) => {
            if (!trascinato || doc.attesa.some((p) => p.id === trascinato)) return;
            e.preventDefault();
            if (!bersaglio || !('attesa' in bersaglio)) setBersaglio({ attesa: true });
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setBersaglio(null)}
          onDrop={lascia}
        >
          <div className="testa-attesa">
            <span className="etichetta scheda-attiva">In attesa</span>
            <span className="tenue numero-attesa">{doc.attesa.length}</span>
          </div>
          {doc.attesa.map((p) => (
            <button
              key={p.id}
              className={'ramo in-attesa' + (scelto === p.id ? ' scelto' : '') + (trascinato === p.id ? ' preso' : '') + classeTrovato(trovati, p.id)}
              data-pid={p.id}
              draggable
              onDragStart={inizia(p.id)}
              onDragEnd={fine}
              onClick={() => setScelto(p.id)}
              onDoubleClick={() => setAperto(p.id)}
            >
              <TestoInAttesa p={p} />
            </button>
          ))}
          <div className="zona-attesa">Trascina qui un paragrafo per toglierlo dal testo senza perderlo</div>
        </aside>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- righe

/** Dentro una scheda In attesa: l'immagine (se è un'immagine) e le parole. */
function TestoInAttesa({ p }: { p: Paragrafo }) {
  const url = usaImmagine(p);
  const testo = taglia(leggibile(p.testo), 30);
  return (
    <>
      {url && <Miniatura url={url} />}
      {p.titoloScheda && <span className="titolo-scheda">{p.titoloScheda}</span>}
      {(testo || !url) && <span className="testo-ramo">{p.tipo === 'immagine' && !url ? descriviBlocco(p) : testo || '(vuoto)'}</span>}
    </>
  );
}

/** Dentro una scheda accanto al tronco: il titolo della scheda e le parole, quante ne stanno a questo zoom. */
function TestoRamo({ p, z }: { p: Paragrafo; z: Zoom }) {
  const url = usaImmagine(z >= 100 ? p : null);
  const testo = leggibile(p.testo);
  if (z === 50) return <span className="testo-mini">{p.titoloScheda || (p.tipo === 'immagine' ? descriviBlocco(p) : taglia(testo, 3))}</span>;
  const parole = url ? testo : (descriviBlocco(p) ?? (primaFrase(testo) || '(vuoto)'));
  const scritte = (
    <>
      {p.titoloScheda && <span className="titolo-scheda">{p.titoloScheda}</span>}
      {parole && !(z === 75 && p.titoloScheda) && <span className={'testo-ramo ' + (z === 75 ? 'righe-1' : z >= 125 && !url ? 'righe-6' : p.titoloScheda ? 'righe-2' : 'righe-3')}>{parole}</span>}
    </>
  );
  if (!url) return scritte;
  return (
    <span className="ramo-figura">
      <Miniatura url={url} />
      {(parole || p.titoloScheda) && <span className="scritte-figura">{scritte}</span>}
    </span>
  );
}

const NESSUNO: ReadonlySet<Id> = new Set();

function rigaTrovata(r: Riga, t: ReadonlySet<Id>): boolean {
  return (!!r.centro && t.has(r.centro.id)) || r.sinistra.some((p) => t.has(p.id)) || r.destra.some((p) => t.has(p.id));
}

function classeTrovato(t: ReadonlySet<Id> | null, id: Id): string {
  return t ? (t.has(id) ? ' trovato' : ' attenuato') : '';
}

const RigaTitolo = memo(function RigaTitolo({ t, G, TL, numero, segno, sopra, trovato }: { t: Titolo; G: Geometria; TL: number; numero?: string; segno: string | null; sopra: (el: Elemento, e: DragEvent<HTMLDivElement>) => void; trovato: boolean | null }) {
  return (
    <div className={'riga-titolo' + (segno ? ' segno-' + segno : '') + (trovato === null ? '' : trovato ? ' trovato' : ' attenuato')} data-id={t.id} data-pid={t.id} role="heading" aria-level={Math.min(6, livelloTitolo(t))} style={{ height: G.hh }} onDragOver={(e) => sopra(t, e)}>
      <div className="doppio-filetto" style={{ top: Math.round(G.hh / 2) }} aria-hidden="true" />
      <span className="etichetta-titolo" style={{ left: TL - 4, top: Math.round(G.hh / 2), fontSize: G.hfs }}>
        {numero ? numero + ' ' : ''}
        {testoTitolo(t)}
      </span>
      <span className="linea-inserimento" style={{ left: TL - G.bm, width: G.Tw + 2 * G.bm }} aria-hidden="true" />
    </div>
  );
});

interface Azioni {
  scegli: (id: Id) => void;
  apri: (id: Id) => void;
  inizia: (id: Id) => (e: DragEvent) => void;
  fine: () => void;
}

const RigaMappa = memo(function RigaMappa({
  r,
  G,
  z,
  TL,
  numero,
  scelto,
  trascinato,
  segno,
  sopra,
  azioni,
  trovati,
}: {
  r: Riga;
  G: Geometria;
  z: Zoom;
  TL: number;
  numero?: number;
  scelto: Id | null;
  trascinato: Id | null;
  segno: string | null;
  sopra: (el: Elemento, e: DragEvent<HTMLDivElement>) => void;
  azioni: Azioni;
  /** Ricerca aperta: i paragrafi trovati (NESSUNO se la riga non ne ha), null se non si cerca. */
  trovati: ReadonlySet<Id> | null;
}) {
  const n = r.sinistra.length + r.destra.length + 1;
  const completo = z >= 100;
  const rami: { p: Paragrafo; off: number }[] = [...r.sinistra.map((p, i) => ({ p, off: i - r.sinistra.length })), ...r.destra.map((p, i) => ({ p, off: i + 1 }))];
  const tr = r.centro;
  const url = usaImmagine(completo ? tr : null);

  const scheda = (p: Paragrafo, off: number) => {
    let left: number;
    let segnoLeft: number;
    let segnoW: number;
    if (off < 0) {
      left = TL - G.gl - G.bw - (-off - 1) * (G.bw + G.gb);
      segnoLeft = left + G.bw;
      segnoW = off === -1 ? G.gl - G.bm : G.gb;
    } else {
      left = TL + G.Tw + G.gr + (off - 1) * (G.bw + G.gb);
      segnoLeft = off === 1 ? TL + G.Tw + G.bm : left - G.gb;
      segnoW = off === 1 ? G.gr - G.bm : G.gb;
    }
    const testo = leggibile(p.testo);
    return [
      Math.abs(off) === 1 ? (
        <span key={p.id + '-s'} className="segno-ramo" aria-hidden="true" style={{ left: segnoLeft, width: Math.max(0, segnoW), top: G.segnoY, fontSize: G.segnoFs }}>
          {off === -1 ? '‹' : '›'}
        </span>
      ) : null,
      <button
        key={p.id}
        className={'ramo' + (scelto === p.id ? ' scelto' : '') + (trascinato === p.id ? ' preso' : '') + (p.tipo === 'tabella' || p.tipo === 'codice' ? ' tecnico' : '') + classeTrovato(trovati, p.id)}
        data-pid={p.id}
        style={{ left, width: G.bw, minHeight: G.bh }}
        draggable
        onDragStart={azioni.inizia(p.id)}
        onDragEnd={azioni.fine}
        onClick={() => azioni.scegli(p.id)}
        onDoubleClick={() => azioni.apri(p.id)}
        aria-label={'Paragrafo di lato: ' + (p.titoloScheda || primaFrase(testo) || 'vuoto')}
        aria-pressed={scelto === p.id}
      >
        <TestoRamo p={p} z={z} />
      </button>,
    ];
  };

  let tronco: React.ReactNode;
  const tLeft = TL - 8;
  const tW = G.Tw + 16;
  if (!tr) {
    tronco = (
      <div className="tronco-vuoto" style={{ marginLeft: tLeft, width: tW, height: G.vuotoH }}>
        vuoto: qui manca ancora il paragrafo
      </div>
    );
  } else {
    const testo = leggibile(tr.testo);
    const blocco = descriviBlocco(tr);
    const mostra = z >= 75 ? taglia(testo, G.parole) : tr.titoloScheda || taglia(testo, 6);
    tronco = (
      <button
        className={'tronco' + (scelto === tr.id ? ' scelto' : '') + (trascinato === tr.id ? ' preso' : '') + (url ? ' con-figura' : blocco ? ' tecnico' : '') + classeTrovato(trovati, tr.id)}
        data-pid={tr.id}
        style={{ marginLeft: tLeft, width: tW }}
        draggable
        onDragStart={azioni.inizia(tr.id)}
        onDragEnd={azioni.fine}
        onClick={() => azioni.scegli(tr.id)}
        onDoubleClick={() => azioni.apri(tr.id)}
        aria-label={'Tronco: ' + (tr.titoloScheda || primaFrase(testo))}
        aria-pressed={scelto === tr.id}
      >
        {z >= 75 && tr.titoloScheda && <span className="titolo-scheda">{tr.titoloScheda}</span>}
        {url && <Miniatura url={url} />}
        {(!url || mostra) && <span className={'testo-tronco' + (z === 50 ? ' righe-1' : z >= 125 ? ' righe-6' : '')}>{!url && blocco && (z >= 75 || tr.tipo === 'immagine') ? blocco : mostra || '(vuoto)'}</span>}
      </button>
    );
  }

  return (
    <div data-id={r.id} className={'riga-mappa' + (segno ? ' segno-' + segno : '')} style={{ minHeight: n > 1 ? (completo ? G.bh + 14 : G.bh) : 0 }} onDragOver={(e) => sopra(r, e)}>
      {rami.flatMap(({ p, off }) => scheda(p, off))}
      {numero !== undefined && (
        <span className="numero-paragrafo" aria-hidden="true" style={{ left: TL - G.bm + 4, top: G.secY }}>
          §{numero}
        </span>
      )}
      {tronco}
      <span className="linea-inserimento" style={{ left: TL - G.bm, width: G.Tw + 2 * G.bm }} aria-hidden="true" />
      <span className="zona-lato sx" style={{ width: Math.max(0, TL - G.bm) }} aria-hidden="true" />
      <span className="zona-lato dx" style={{ left: TL + G.Tw + G.bm }} aria-hidden="true" />
    </div>
  );
});

// ---------------------------------------------------------------- editor a comparsa

function EditorComparsa({ nucleo, doc, id, chiudi, esegui, larghezza }: { nucleo: Nucleo; doc: Documento; id: Id; chiudi: () => void; esegui: (c: Comando) => boolean; larghezza: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), chiudi());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [chiudi]);

  // Dove sta il paragrafo: in una riga (con il capitolo sopra), è un titolo, o è in attesa.
  let titolo: Titolo | null = null;
  let capitolo = '';
  let riga: Riga | null = null;
  let p: Paragrafo | null = null;
  for (const e of doc.corpo) {
    if (e.tipo === 'titolo') {
      if (e.id === id) titolo = e;
      capitolo = testoTitolo(e);
      continue;
    }
    const q = [...e.sinistra, ...(e.centro ? [e.centro] : []), ...e.destra].find((x) => x.id === id);
    if (q) {
      riga = e;
      p = q;
      break;
    }
  }
  const inAttesa = !p && !titolo ? doc.attesa.find((x) => x.id === id) ?? null : null;
  if (inAttesa) p = inAttesa;
  const figura = p?.tipo === 'immagine' ? partiImmagine(p.testo) : null;
  const url = usaImmagine(p);
  if (!p && !titolo) return null;

  const fila: (Paragrafo | null)[] = riga ? [...riga.sinistra, riga.centro, ...riga.destra] : [];
  const posCentro = riga ? riga.sinistra.length : -1;
  const alCentro = !!riga && riga.centro?.id === id;
  const dove = titolo ? 'Titolo' : inAttesa ? 'In attesa' : capitolo ? 'Paragrafo · ' + capitolo : 'Paragrafo';

  const scrivi = (scritto: string) => {
    // Di un'immagine si scrive la didascalia; il resto del paragrafo non cambia.
    const testo = figura ? conDidascalia(figura, scritto) : scritto;
    if (titolo) {
      const liv = titolo.testo.match(/^#{1,6}/)?.[0] ?? '#';
      esegui({ nome: 'ScriviTitolo', titolo: titolo.id, testo: liv + ' ' + testo.replace(/\n+/g, ' ') });
    } else if (inAttesa) esegui({ nome: 'ScriviInAttesa', paragrafo: id, testo: testo.replace(/\n{2,}/g, '\n') });
    else if (riga) esegui({ nome: 'ScriviTesto', riga: riga.id, paragrafo: alCentro ? undefined : id, testo: testo.replace(/\n{2,}/g, '\n') });
  };
  const sposta = (verso: Lato) => riga && esegui({ nome: 'RiordinaRiga', riga: riga.id, paragrafo: id, verso });

  const valore = titolo ? titolo.testo.replace(/^#{1,6}[ \t]*/, '') : (figura?.didascalia ?? p!.testo);
  const left = Math.max(16, Math.round((larghezza - 500) / 2));

  return (
    <div className="comparsa galleggiante" role="dialog" aria-label="Modifica paragrafo" ref={ref} style={{ left }}>
      <div className="comparsa-testa">
        <span className="etichetta">{dove}</span>
        <button className="pulsante" onClick={chiudi} aria-label="Chiudi">
          <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M1 1l10 10M11 1L1 11" />
          </svg>
        </button>
      </div>
      <div className="comparsa-corpo">
        {!titolo && (
          <label className="campo-titolo">
            <span className="tenue">Titolo nella mappa</span>
            <input
              value={p!.titoloScheda ?? ''}
              placeholder="facoltativo, non esce nel testo"
              onChange={(e) => esegui({ nome: 'ImpostaTitoloScheda', paragrafo: id, titolo: e.target.value })}
            />
          </label>
        )}
        {figura && (url ? <Miniatura url={url} /> : <p className="tenue figura-assente">Immagine non trovata: {figura.src}</p>)}
        <textarea
          aria-label={figura ? 'Didascalia' : 'Testo del paragrafo'}
          placeholder={figura ? 'Didascalia (facoltativa)' : undefined}
          autoFocus
          rows={titolo || figura ? 2 : 7}
          className={p && (p.tipo === 'tabella' || p.tipo === 'codice') ? 'tecnico' : ''}
          value={valore}
          onChange={(e) => scrivi(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              e.shiftKey ? nucleo.ripeti('mappa') : nucleo.annulla('mappa');
            }
          }}
        />
        {riga && (
          <div className="posizione-riga">
            <div className="posti">
              <span className="tenue">Posizione nella riga</span>
              <button className="pulsante" onClick={() => sposta('sinistra')} aria-label="Sposta a sinistra nella riga">
                <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="M7 1L2 6l5 5" />
                </svg>
              </button>
              <span className="quadretti" aria-label={`Posto ${fila.findIndex((x) => x?.id === id) + 1} di ${fila.length}`}>
                {fila.map((x, k) => (
                  <span key={k} className={'posto' + (k === posCentro ? ' finestra' : '')}>
                    <span className={'quadretto' + (x?.id === id ? ' questo' : '') + (!x ? ' vuoto' : '')} />
                  </span>
                ))}
              </span>
              <button className="pulsante" onClick={() => sposta('destra')} aria-label="Sposta a destra nella riga">
                <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="M1 1l5 5-5 5" />
                </svg>
              </button>
            </div>
            <button className="pulsante bordato" disabled={alCentro} onClick={() => esegui({ nome: 'PortaAlCentro', riga: riga.id, paragrafo: id })}>
              Porta nel tronco
            </button>
          </div>
        )}
        {inAttesa && <p className="nota-attesa tenue">In attesa: non è nel testo. Trascinalo in una riga della mappa per rimetterlo.</p>}
        <p className="piede-comparsa tenue">Esc chiude · le modifiche sono già nel documento</p>
      </div>
    </div>
  );
}
