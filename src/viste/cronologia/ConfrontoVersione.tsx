// Una versione passata al posto del foglio (sola lettura), a confronto con il testo di adesso.
// Come in una bozza corretta: barrato quello che c'era e non c'è più, sottolineato quello che è
// stato aggiunto dopo. Da qui si recupera un paragrafo solo o si ripristina tutta la versione.
// I comandi li prepara il servizio Cronologia; ognuno è un passo solo di Ctrl+Z.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Comando, Nucleo } from '../../nucleo/comandi';
import { livelloTitolo, type Documento } from '../../nucleo/modello';
import { leggiMarkdown } from '../../motori/traduttore-md';
import { confronta, modificata, recuperaComeRamo, rimettiAlSuoPosto, testo as leggiTesto, type Figura, type Tratto, type Versione, type VoceConfronto } from '../../servizi/cronologia';
import { ascolta, stato as statoImmagine } from '../../servizi/immagini';
import { MOTIVI, qualeVersione } from './date';
import './cronologia.css';

export interface PropsConfronto {
  nucleo: Nucleo;
  versione: Versione;
  avvisa: (m: string) => void;
  chiudi: () => void;
  /** Riapre l'elenco delle versioni (su schermi stretti l'elenco copre il confronto). */
  elenco: () => void;
  ripristina: (documento: Documento) => void;
}

export function ConfrontoVersione(p: PropsConfronto) {
  const [allora, setAllora] = useState<Documento | null>(null);
  const [adesso, setAdesso] = useState(() => p.nucleo.leggi());
  const [comEra, setComEra] = useState(false);
  const [qui, setQui] = useState(-1);
  const foglio = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    setQui(-1);
    leggiTesto(p.versione.id).then((t) => {
      if (!vivo) return;
      if (t === null) {
        p.avvisa('Questa versione non si può più leggere.');
        return p.chiudi();
      }
      setAllora(leggiMarkdown(t).documento);
    });
    return () => {
      vivo = false;
    };
  }, [p.versione.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => p.nucleo.ascolta((a) => setAdesso(a.dopo)), [p.nucleo]);

  const c = useMemo(() => allora && confronta(allora, adesso), [allora, adesso]);

  const punti = () => [...(foglio.current?.querySelectorAll<HTMLElement>('[data-modifica]') ?? [])];
  const vai = (k: number, dolce = true) => {
    const tutti = punti();
    if (!tutti.length) return;
    const q = (k + tutti.length) % tutti.length;
    setQui(q);
    tutti[q].scrollIntoView({ block: 'center', behavior: dolce && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  };
  // Appena aperta si va alla prima differenza, se non è già in vista; cambiando versione si riparte da capo.
  useLayoutEffect(() => {
    if (!allora || !foglio.current) return;
    foglio.current.scrollTop = 0;
    const prima = punti()[0];
    if (!prima || comEra) return;
    if (prima.getBoundingClientRect().bottom > foglio.current.getBoundingClientRect().bottom) vai(0, false);
    else setQui(0);
  }, [allora]); // eslint-disable-line react-hooks/exhaustive-deps

  const fa = (comandi: Comando[], detto: string) => {
    let motivo = '';
    p.nucleo.raggruppa(() => {
      for (const k of comandi) {
        const e = p.nucleo.esegui(k, 'cronologia');
        if (!e.ok) {
          motivo = e.motivo;
          break;
        }
      }
    }, 'Recupera');
    p.avvisa(motivo ? `Non recuperato: ${motivo}.` : detto + ' Ctrl+Z per tornare indietro.');
  };

  const azioni = (v: VoceConfronto): ReactNode => {
    if (!allora) return null;
    const e = v.vecchio;
    if (v.spostato) return <span className="detto-confronto">{v.stato === 'tolto' ? 'Spostato: adesso sta in un altro punto.' : 'Spostato qui da un altro punto.'}</span>;
    if (!e) return null;
    if (v.altrove) return <span className="detto-confronto">{v.altrove === 'attesa' ? 'Il testo di allora è In attesa.' : v.stato === 'cambiato' ? 'Il testo di allora è fra le alternative.' : 'Adesso è un’alternativa di un’altra riga.'}</span>;
    if (!v.perso) return v.stato === 'tolto' && v.tratti.length ? <span className="detto-confronto">Lo stesso testo c’è ancora, in un altro punto.</span> : null;
    if (e.tipo === 'titolo') {
      if (v.nuovo) return <button onClick={() => fa([{ nome: 'ScriviTitolo', titolo: v.nuovo!.id, testo: e.testo }], 'Rimesso il titolo di allora.')}>Rimetti il titolo di allora</button>;
      return <button onClick={() => fa(rimettiAlSuoPosto(v, allora, adesso), 'Titolo rimesso al suo posto.')}>Rimetti al suo posto</button>;
    }
    if (!e.centro) return null;
    if (v.nuovo) return <button onClick={() => fa(recuperaComeRamo(e.centro!, v.nuovo!.id, allora, adesso), 'Recuperato: è un’alternativa di questo paragrafo.')}>Recupera come alternativa</button>;
    return (
      <>
        <button onClick={() => fa(rimettiAlSuoPosto(v, allora, adesso), 'Paragrafo rimesso al suo posto.')}>Rimetti al suo posto</button>
        <button onClick={() => fa(recuperaComeRamo(e.centro!, null, allora, adesso), 'Recuperato: è nella Mappa, In attesa.')}>Metti In attesa</button>
      </>
    );
  };

  let n = -1;
  const contrassegno = (si: boolean) => (si ? { 'data-modifica': ++n, ...(n === qui ? { 'data-qui': '' } : {}) } : {});

  return (
    <section className={'confronto' + (comEra ? ' com-era' : '')} aria-label={`Versione ${qualeVersione(p.versione)}`}>
      <div className="barra-confronto">
        <button className="pulsante torna-elenco" onClick={p.elenco}>
          ‹ Versioni
        </button>
        <span className="quale-versione">
          Versione {qualeVersione(p.versione)}
          {!p.versione.nome && MOTIVI[p.versione.motivo] && <span className="tenue"> · {MOTIVI[p.versione.motivo]}</span>}
        </span>
        {c && !comEra && (
          <span className="salti-confronto">
            <button className="pulsante" aria-label="Differenza precedente" disabled={!c.modifiche} onClick={() => vai(qui - 1)}>
              ↑
            </button>
            <span className="conta-differenze" role="status">
              {c.modifiche ? `${Math.max(qui, 0) + 1} di ${c.modifiche}` : c.intestazione ? 'testo uguale' : 'uguale ad adesso'}
            </span>
            <button className="pulsante" aria-label="Differenza seguente" disabled={!c.modifiche} onClick={() => vai(qui + 1)}>
              ↓
            </button>
          </span>
        )}
        <span className="segmenti" role="group" aria-label="Che cosa si vede">
          <button className="segmento" aria-pressed={!comEra} onClick={() => setComEra(false)}>
            Differenze
          </button>
          <button className="segmento" aria-pressed={comEra} onClick={() => setComEra(true)}>
            Com’era
          </button>
        </span>
        <button className="ripristina-versione" disabled={!allora || (!c?.modifiche && !c?.intestazione)} onClick={() => allora && p.ripristina(allora)}>
          Ripristina<span className="per-esteso"> questa versione</span>
        </button>
        <button className="pulsante torna-testo consiglio consiglio-giu consiglio-sinistra" aria-label="Torna al testo di adesso" data-consiglio="Torna ad adesso · Esc" onClick={p.chiudi}>
          <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M1 1l8 8M9 1l-8 8" />
          </svg>
        </button>
      </div>
      <div className="scorri-confronto" ref={foglio} tabIndex={-1}>
        <div className="foglio foglio-confronto">
          {c && !comEra && (c.modifiche > 0 || c.intestazione) && (
            <p className="legenda-confronto">
              <del>barrato</del> c’era e adesso non c’è · <ins>sottolineato</ins> aggiunto dopo
              {c.intestazione && <> · sono cambiati anche i dati del documento o le fonti</>}
            </p>
          )}
          {c?.voci.map((v, k) => (
            <div key={k} className={`voce-confronto ${v.stato}${v.spostato ? ' spostato' : ''}`} {...contrassegno(modificata(v))}>
              <Testo voce={v} />
              <p className="azioni-confronto">
                {azioni(v)}
                {v.alternativeNuove > 0 && <span className="detto-confronto">{v.alternativeNuove === 1 ? 'Un’alternativa aggiunta dopo.' : `${v.alternativeNuove} alternative aggiunte dopo.`}</span>}
              </p>
              {v.stato !== 'tolto' &&
                v.alternativePerse.map((x) => (
                  <Persa key={x.paragrafo.id} che={x.cambiata ? 'Un’alternativa, cambiata dopo' : 'Un’alternativa di allora'} tratti={x.tratti} figure={x.figure}>
                    <button onClick={() => allora && fa(recuperaComeRamo(x.paragrafo, v.nuovo?.tipo === 'riga' ? v.nuovo.id : null, allora, adesso), 'Recuperata: è di nuovo un’alternativa di questo paragrafo.')}>Recupera come alternativa</button>
                  </Persa>
                ))}
            </div>
          ))}
          {!!c?.attesaPersa.length && (
            <div className="coda-confronto">
              <h3>In attesa, allora</h3>
              {c.attesaPersa.map((x) => (
                <div key={x.paragrafo.id} className="voce-confronto tolto" {...contrassegno(true)}>
                  <Persa tratti={x.tratti} figure={x.figure}>
                    <button onClick={() => allora && fa(recuperaComeRamo(x.paragrafo, null, allora, adesso), 'Recuperato: è nella Mappa, In attesa.')}>Rimetti In attesa</button>
                  </Persa>
                </div>
              ))}
            </div>
          )}
          {!!c?.note.length && (
            <div className="coda-confronto">
              <h3>Note</h3>
              {c.note.map((x) => (
                <div key={x.etichetta} className={`voce-confronto nota-confronto ${x.stato}`} {...contrassegno(true)}>
                  <span className="numero-confronto">{x.numero ?? '–'}</span>
                  <p className="testo-confronto">
                    <Tratti tratti={x.tratti} />
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Persa({ che, tratti, figure, children }: { che?: string; tratti: Tratto[]; figure: Figura[]; children: ReactNode }) {
  return (
    <div className="persa-confronto">
      {che && <span className="detto-confronto">{che}</span>}
      <Figure figure={figure} />
      <p className="testo-confronto">
        <Tratti tratti={tratti} />
      </p>
      <p className="azioni-confronto">{children}</p>
    </div>
  );
}

function Testo({ voce }: { voce: VoceConfronto }) {
  const e = voce.nuovo ?? voce.vecchio!;
  if (voce.figure.length)
    return (
      <>
        <Figure figure={voce.figure} />
        {voce.tratti.length > 0 && (
          <p className="testo-confronto didascalia-confronto">
            <Tratti tratti={voce.tratti} />
          </p>
        )}
      </>
    );
  if (!voce.tratti.length) return <p className="testo-confronto vuoto">Centro vuoto</p>;
  const dentro = <Tratti tratti={voce.tratti} />;
  if (e.tipo === 'titolo') {
    const l = Math.min(3, livelloTitolo(e));
    return l === 1 ? <h1>{dentro}</h1> : l === 2 ? <h2>{dentro}</h2> : <h3>{dentro}</h3>;
  }
  const tipo = (voce.nuovo?.tipo === 'riga' && voce.nuovo.centro?.tipo) || (voce.vecchio?.tipo === 'riga' && voce.vecchio.centro?.tipo) || 'testo';
  return <p className={`testo-confronto tipo-${tipo}`}>{dentro}</p>;
}

/** Le immagini di un paragrafo: quella tolta, quella aggiunta, o la stessa. */
function Figure({ figure }: { figure: Figura[] }) {
  return figure.length ? (
    <div className="figure-confronto">
      {figure.map((f) => (
        <FiguraConfronto key={f.come + f.src} figura={f} />
      ))}
    </div>
  ) : null;
}

function FiguraConfronto({ figura }: { figura: Figura }) {
  const s = useSyncExternalStore(ascolta, useCallback(() => statoImmagine(figura.src), [figura.src]));
  return (
    <figure className={figura.come}>
      {s.come === 'pronta' ? <img src={s.url} alt="" /> : s.come === 'manca' ? <span className="manca-figura">Immagine non trovata: {s.percorso}</span> : null}
      {figura.come !== 'uguale' && <figcaption className="detto-confronto">{figura.come === 'tolto' ? 'Immagine di allora, adesso non c’è' : 'Immagine aggiunta dopo'}</figcaption>}
    </figure>
  );
}

function Tratti({ tratti }: { tratti: Tratto[] }) {
  return tratti.map((t, k) => {
    let x: ReactNode = t.tipo === 'nota' ? <sup>{t.testo}</sup> : t.tipo === 'segno' ? <span className="segno-confronto">{t.testo}</span> : t.testo;
    if (t.segni.includes('c')) x = <code>{x}</code>;
    if (t.segni.includes('s')) x = <s>{x}</s>;
    if (t.segni.includes('i')) x = <em>{x}</em>;
    if (t.segni.includes('b')) x = <strong>{x}</strong>;
    return t.come === 'tolto' ? <del key={k}>{x}</del> : t.come === 'aggiunto' ? <ins key={k}>{x}</ins> : <span key={k}>{x}</span>;
  });
}
