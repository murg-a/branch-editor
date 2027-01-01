// Scheda Fonti del pannello destro: le fonti del documento (nell'intestazione del file).
// - clic su una fonte: la cita dove si scrive, "[@rossi2020]" (nel foglio "(Rossi 2020)");
// - ×n: quante volte è citata nel testo principale;
// - aggiungere: a mano, con il DOI, da un file .bib; modificare e togliere;
// - in fondo, l'anteprima della bibliografia (solo le fonti citate), come verrà in esportazione.
// Ogni modifica è il comando ScriviIntestazione: Ctrl+Z vale anche qui.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Nucleo } from '../../nucleo/comandi';
import type { Documento } from '../../nucleo/modello';
import {
  TIPI,
  annoDi,
  autoriBrevi,
  codiciCitati,
  daCslJson,
  leggiBibtex,
  leggiDoi,
  leggiFonti,
  nuovoCodice,
  ordinaBibliografia,
  scriviFonti,
  voceBibliografia,
  type Fonte,
  type Persona,
} from '../../motori/bibliografia';
import './fonti.css';

export interface PropsFonti {
  nucleo: Nucleo;
  avvisa: (m: string) => void;
  /** Cita una fonte dove si scrive; false se il cursore non è nel testo. */
  cita: (codice: string) => boolean;
  /** La fonte da mettere in primo piano (clic su una citazione nel foglio). */
  apri: { codice: string; giro: number } | null;
  /** Chiede i dati di un DOI (CSL JSON). */
  cercaDoi: (doi: string) => Promise<Record<string, unknown>>;
  /** Fa scegliere un file .bib e ne dà il testo (null se la persona rinuncia). */
  scegliBib: () => Promise<string | null>;
}

type Modo = { tipo: 'elenco' } | { tipo: 'modulo'; fonte: Fonte; nuova: boolean } | { tipo: 'doi' };

export function SchedaFonti(p: PropsFonti) {
  const [doc, setDoc] = useState<Documento>(() => p.nucleo.leggi());
  const [modo, setModo] = useState<Modo>({ tipo: 'elenco' });
  const [filtro, setFiltro] = useState('');
  const [menu, setMenu] = useState(false);
  const [bibliografia, setBibliografia] = useState(true);
  const lista = useRef<HTMLOListElement>(null);

  useEffect(() => {
    setDoc(p.nucleo.leggi());
    let t = 0;
    const smetti = p.nucleo.ascolta((a) => {
      clearTimeout(t);
      if (a.dopo.intestazione !== a.prima.intestazione || a.origine === 'apri') return setDoc(a.dopo);
      t = window.setTimeout(() => setDoc(p.nucleo.leggi()), 250);
    });
    return () => {
      clearTimeout(t);
      smetti();
    };
  }, [p.nucleo]);

  const fonti = useMemo(() => leggiFonti(doc.intestazione), [doc.intestazione]);
  const conteggi = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of doc.corpo) {
      const t = e.tipo === 'titolo' ? e.testo : e.centro?.testo ?? '';
      for (const c of codiciCitati(t)) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [doc.corpo]);
  const mancanti = useMemo(() => [...conteggi.keys()].filter((c) => !fonti.some((f) => f.id === c)), [conteggi, fonti]);

  const ordinate = useMemo(() => ordinaBibliografia(fonti), [fonti]);
  const visibili = useMemo(() => {
    const q = filtro.trim().toLocaleLowerCase('it');
    if (!q) return ordinate;
    return ordinate.filter((f) => JSON.stringify(f).toLocaleLowerCase('it').includes(q));
  }, [ordinate, filtro]);
  const citate = useMemo(() => ordinate.filter((f) => conteggi.has(f.id)), [ordinate, conteggi]);

  // Clic su una citazione nel foglio: la fonte in vista, con un lampo.
  useEffect(() => {
    if (!p.apri) return;
    setModo({ tipo: 'elenco' });
    setFiltro('');
    requestAnimationFrame(() => {
      const li = lista.current?.querySelector(`[data-codice="${CSS.escape(p.apri!.codice)}"]`) as HTMLElement | null;
      if (!li) return p.avvisa(`La fonte «${p.apri!.codice}» non è fra le Fonti: aggiungila con lo stesso codice.`);
      li.scrollIntoView({ block: 'nearest' });
      li.classList.remove('lampo');
      void li.offsetWidth;
      li.classList.add('lampo');
    });
  }, [p.apri?.giro]); // eslint-disable-line react-hooks/exhaustive-deps

  const salvaFonti = (nuove: Fonte[]) => {
    try {
      const intestazione = scriviFonti(p.nucleo.leggi().intestazione, nuove);
      const e = p.nucleo.esegui({ nome: 'ScriviIntestazione', intestazione }, 'fonti');
      if (!e.ok) p.avvisa(e.motivo);
      return e.ok;
    } catch (err) {
      p.avvisa((err as Error).message);
      return false;
    }
  };

  const salva = (f: Fonte, vecchioCodice: string | null) => {
    const attuali = leggiFonti(p.nucleo.leggi().intestazione);
    if (attuali.some((x) => x.id === f.id && x.id !== vecchioCodice)) return p.avvisa(`C’è già una fonte con il codice «${f.id}».`);
    const nuove = vecchioCodice ? attuali.map((x) => (x.id === vecchioCodice ? f : x)) : [...attuali, f];
    if (salvaFonti(nuove)) setModo({ tipo: 'elenco' });
  };

  const togli = (f: Fonte) => {
    const n = conteggi.get(f.id) ?? 0;
    if (n && !window.confirm(`«${autoriBrevi(f)} ${annoDi(f) ?? ''}» è citata ${n === 1 ? 'una volta' : n + ' volte'} nel testo: le citazioni resteranno, segnate come fonte mancante. Togliere la fonte?`)) return;
    if (salvaFonti(leggiFonti(p.nucleo.leggi().intestazione).filter((x) => x.id !== f.id))) setModo({ tipo: 'elenco' });
  };

  const daBib = async () => {
    setMenu(false);
    const t = await p.scegliBib();
    if (t === null) return;
    const lette = leggiBibtex(t);
    if (!lette.length) return p.avvisa('Nel file non ho trovato voci BibTeX (@book{…}, @article{…}).');
    const attuali = leggiFonti(p.nucleo.leggi().intestazione);
    const codici = new Set(attuali.map((f) => f.id));
    const nuove = lette.filter((f) => !codici.has(f.id));
    if (!nuove.length) return p.avvisa('Tutte le fonti del file ci sono già.');
    if (salvaFonti([...attuali, ...nuove])) p.avvisa(`Aggiunte ${nuove.length === 1 ? 'una fonte' : nuove.length + ' fonti'}` + (lette.length > nuove.length ? ` (${lette.length - nuove.length} c’erano già, con lo stesso codice).` : '.'));
  };

  const cita = (f: Fonte) => {
    if (!p.cita(f.id)) p.avvisa('Metti prima il cursore nel testo, nel punto dove va la citazione.');
  };

  if (modo.tipo === 'modulo')
    return <ModuloFonte fonte={modo.fonte} nuova={modo.nuova} codici={fonti.map((f) => f.id)} citata={conteggi.get(modo.fonte.id) ?? 0} salva={salva} togli={togli} annulla={() => setModo({ tipo: 'elenco' })} />;
  if (modo.tipo === 'doi')
    return (
      <ModuloDoi
        cerca={async (doi) => {
          const j = await p.cercaDoi(doi);
          const f = daCslJson(j, '');
          f.id = nuovoCodice(f, fonti.map((x) => x.id));
          if (!f.DOI) f.DOI = doi;
          setModo({ tipo: 'modulo', fonte: f, nuova: true });
        }}
        annulla={() => setModo({ tipo: 'elenco' })}
      />
    );

  return (
    <>
      <div className="testa-fonti">
        <input className="filtro-fonti" type="search" placeholder="Cerca fra le fonti…" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Cerca fra le fonti" />
        <div className="ancora-menu">
          <button className="pulsante bordato aggiungi-fonte" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            + Aggiungi
          </button>
          {menu && (
            <div className="menu-fonti galleggiante" role="menu">
              <button role="menuitem" onClick={() => (setMenu(false), setModo({ tipo: 'modulo', fonte: { id: '', type: 'book' }, nuova: true }))}>
                A mano…
              </button>
              <button role="menuitem" onClick={() => (setMenu(false), setModo({ tipo: 'doi' }))}>
                Con il DOI…
              </button>
              <button role="menuitem" onClick={daBib}>
                Da un file .bib…
              </button>
            </div>
          )}
        </div>
      </div>

      {fonti.length === 0 ? (
        <p className="indice-vuoto">
          Ancora nessuna fonte. Aggiungile con <b>+ Aggiungi</b>: a mano, con il DOI di un articolo o da un file .bib (Zotero, JabRef…). Poi un clic su una fonte la cita nel punto dove scrivi.
        </p>
      ) : (
        <ol className="lista-fonti" ref={lista}>
          {visibili.map((f) => (
            <li key={f.id} data-codice={f.id} className="fonte">
              <button className="corpo-fonte" onClick={() => cita(f)} title="Clic: cita nel punto dove scrivi">
                <span className="breve-fonte">
                  {autoriBrevi(f)} {annoDi(f) ?? 's.d.'}
                </span>
                <span className={'volte-fonte' + (conteggi.get(f.id) ? '' : ' zero')} title="Quante volte è citata nel testo principale">
                  ×{conteggi.get(f.id) ?? 0}
                </span>
                <span className="titolo-fonte">{f.title ?? f.id}</span>
              </button>
              <button className="modifica-fonte" onClick={() => setModo({ tipo: 'modulo', fonte: f, nuova: false })} aria-label={'Modifica ' + autoriBrevi(f)}>
                Modifica
              </button>
            </li>
          ))}
          {visibili.length === 0 && <li className="indice-vuoto">Nessuna fonte con «{filtro}».</li>}
        </ol>
      )}

      {mancanti.length > 0 && (
        <p className="fonti-mancanti">
          Citate ma non fra le Fonti: {mancanti.map((c) => '@' + c).join(', ')}.{' '}
          <button className="collegamento-nota" onClick={() => setModo({ tipo: 'modulo', fonte: { id: mancanti[0], type: 'book' }, nuova: true })}>
            Aggiungi @{mancanti[0]}
          </button>
        </p>
      )}

      {citate.length > 0 && (
        <section className="anteprima-bibliografia">
          <button className="gruppo-note intestazione-bibliografia" aria-expanded={bibliografia} onClick={() => setBibliografia(!bibliografia)}>
            <span>
              {bibliografia ? '▾' : '▸'} Bibliografia · anteprima
            </span>
            <span className="tenue">{citate.length}</span>
          </button>
          {bibliografia && (
            <ol className="voci-bibliografia">
              {citate.map((f) => (
                <li key={f.id}>
                  {voceBibliografia(f).map((x, i) => (x.corsivo ? <i key={i}>{x.testo}</i> : <span key={i}>{x.testo}</span>))}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      <p className="aiuto-indice">Clic su una fonte: la cita dove scrivi · nel file: [@codice] · in esportazione la bibliografia si fa da sola, con le sole fonti citate</p>
    </>
  );
}

// ---------------------------------------------------------------------------- modulo

const righePersone = (a?: Persona[]) => (a ?? []).map((x) => (x.literal ? x.literal : [x.family, x.given].filter(Boolean).join(', '))).join('\n');
const daRighe = (t: string): Persona[] =>
  t
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      if (!r.includes(',')) {
        const parti = r.split(/\s+/);
        return parti.length === 1 ? { family: r } : { family: parti[parti.length - 1], given: parti.slice(0, -1).join(' ') };
      }
      const [family, ...resto] = r.split(',');
      const given = resto.join(',').trim();
      return given ? { family: family.trim(), given } : { family: family.trim() };
    });

const CONTENITORE: Record<string, string> = {
  'article-journal': 'Rivista',
  chapter: 'Libro che contiene il capitolo',
  'article-newspaper': 'Giornale',
  webpage: 'Sito',
  'paper-conference': 'Atti del convegno',
};

function ModuloFonte({ fonte, nuova, codici, citata, salva, togli, annulla }: { fonte: Fonte; nuova: boolean; codici: string[]; citata: number; salva: (f: Fonte, vecchio: string | null) => void; togli: (f: Fonte) => void; annulla: () => void }) {
  const [f, setF] = useState<Fonte>(fonte);
  const [autori, setAutori] = useState(righePersone(fonte.author));
  const [curatori, setCuratori] = useState(righePersone(fonte.editor));
  const [anno, setAnno] = useState(annoDi(fonte) ?? '');
  const [codiceToccato, setCodiceToccato] = useState(!nuova || !!fonte.id);
  const primo = useRef<HTMLInputElement>(null);
  useEffect(() => primo.current?.focus(), []);

  const completa = (): Fonte => {
    const out: Fonte = { ...f, author: daRighe(autori), editor: daRighe(curatori) };
    const a = anno.trim();
    if (/^\d{1,4}$/.test(a)) out.issued = { 'date-parts': [[Number(a)]] };
    else if (a) out.issued = { literal: a };
    else delete out.issued;
    return out;
  };
  const altri = codici.filter((c) => c !== fonte.id || nuova);
  const codice = codiceToccato ? f.id : nuovoCodice(completa(), altri);
  const campo = (k: keyof Fonte, nome: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <label className="campo-fonte">
      <span>{nome}</span>
      <input type="text" value={(f[k] as string) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
    </label>
  );
  const valido = /^[\p{L}\p{N}_][\p{L}\p{N}_:.#$%&\-+?<>~/]*$/u.test(codice);

  return (
    <form
      className="modulo-fonte"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valido) return;
        salva({ ...completa(), id: codice }, nuova ? null : fonte.id);
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), annulla())}
    >
      <h3 className="gruppo-note titolo-modulo">{nuova ? 'Nuova fonte' : 'Modifica la fonte'}</h3>
      <label className="campo-fonte">
        <span>Tipo</span>
        <select value={TIPI.some((t) => t.valore === f.type) ? f.type : 'document'} onChange={(e) => setF({ ...f, type: e.target.value })}>
          {TIPI.map((t) => (
            <option key={t.valore} value={t.valore}>
              {t.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="campo-fonte">
        <span>Autori · uno per riga, «Cognome, Nome»</span>
        <textarea rows={Math.max(2, autori.split('\n').length)} value={autori} onChange={(e) => setAutori(e.target.value)} placeholder="Rossi, Maria" />
      </label>
      <label className="campo-fonte">
        <span>Titolo</span>
        <input ref={primo} type="text" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </label>
      <label className="campo-fonte corto">
        <span>Anno</span>
        <input type="text" inputMode="numeric" value={anno} onChange={(e) => setAnno(e.target.value)} />
      </label>
      {CONTENITORE[f.type] && campo('container-title', CONTENITORE[f.type])}
      {(f.type === 'article-journal' || f.type === 'article-newspaper') && (
        <div className="campi-affiancati">
          {campo('volume', 'Volume')}
          {campo('issue', 'Numero')}
          {campo('page', 'Pagine')}
        </div>
      )}
      {f.type === 'chapter' && (
        <>
          <label className="campo-fonte">
            <span>Curatori del libro · uno per riga</span>
            <textarea rows={Math.max(1, curatori.split('\n').length)} value={curatori} onChange={(e) => setCuratori(e.target.value)} />
          </label>
          {campo('page', 'Pagine')}
        </>
      )}
      {f.type !== 'webpage' && f.type !== 'article-journal' && f.type !== 'article-newspaper' && (
        <div className="campi-affiancati">
          {campo('publisher', f.type === 'thesis' ? 'Università' : 'Editore')}
          {campo('publisher-place', 'Luogo')}
        </div>
      )}
      {campo('DOI', 'DOI')}
      {campo('URL', 'Indirizzo web')}
      <label className="campo-fonte">
        <span>Codice per citarla · nel testo: [@{codice || 'codice'}]</span>
        <input type="text" value={codice} disabled={!nuova && citata > 0} title={!nuova && citata > 0 ? 'È già citata nel testo: il codice non si cambia' : undefined} onChange={(e) => (setCodiceToccato(true), setF({ ...f, id: e.target.value.trim() }))} aria-invalid={!valido} />
      </label>
      {!valido && <p className="fonti-mancanti">Il codice può avere lettere, numeri e . - _ : senza spazi.</p>}
      <div className="piede-modulo">
        <button type="submit" className="pulsante bordato principale" disabled={!valido}>
          {nuova ? 'Aggiungi' : 'Salva'}
        </button>
        <button type="button" className="pulsante" onClick={annulla}>
          Annulla
        </button>
        {!nuova && (
          <button type="button" className="pulsante togli-fonte" onClick={() => togli(fonte)}>
            Togli la fonte
          </button>
        )}
      </div>
    </form>
  );
}

function ModuloDoi({ cerca, annulla }: { cerca: (doi: string) => Promise<void>; annulla: () => void }) {
  const [testo, setTesto] = useState('');
  const [stato, setStato] = useState<'pronto' | 'cerco' | string>('pronto');
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => campo.current?.focus(), []);
  const doi = leggiDoi(testo);
  return (
    <form
      className="modulo-fonte"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!doi) return;
        setStato('cerco');
        try {
          await cerca(doi);
        } catch (err) {
          setStato((err as Error).message || 'Non è stato possibile leggere il DOI.');
        }
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), annulla())}
    >
      <h3 className="gruppo-note titolo-modulo">Aggiungi con il DOI</h3>
      <label className="campo-fonte">
        <span>DOI o indirizzo doi.org</span>
        <input ref={campo} type="text" value={testo} onChange={(e) => (setTesto(e.target.value), setStato('pronto'))} placeholder="10.1234/abcd.5678" />
      </label>
      <p className="tenue nota-doi">I dati arrivano da doi.org (serve la connessione). Poi li controlli prima di aggiungere la fonte.</p>
      {stato !== 'pronto' && stato !== 'cerco' && <p className="fonti-mancanti">{stato}</p>}
      <div className="piede-modulo">
        <button type="submit" className="pulsante bordato principale" disabled={!doi || stato === 'cerco'}>
          {stato === 'cerco' ? 'Cerco…' : 'Cerca'}
        </button>
        <button type="button" className="pulsante" onClick={annulla}>
          Annulla
        </button>
      </div>
    </form>
  );
}
