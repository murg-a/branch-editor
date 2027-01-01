// Guscio · la barra in basso: a sinistra le viste, al centro i conteggi, a destra Aa (Aspetto).
// Niente filetto sopra: il testo sfuma prima di arrivarci.

import { useCallback, useRef, useState } from 'react';
import { DIMENSIONE_MAX, DIMENSIONE_MIN, NOMI_TEMI, TEMI, ZOOM_FOGLIO_MAX, ZOOM_FOGLIO_MIN, type Aspetto, type Colonna, type Faccia, type Interlinea, type NomeTema } from '../motori/temi';
import type { Conteggi } from '../nucleo/calcoli';
import { IconaAttesa, IconaColonna, IconaIndice, IconaNote, IconaInterlinea, IconaMappa, IconaSlide, IconaTesto, IconaTronco, IconaTutto } from './icone';
import { ZOOM, ZOOM_MIN, etichettaZoom, passoLaterale, zoomVicino, type StatoMappa } from '../viste/mappa/geometria';
import type { TipoConteggio } from './preferenze';
import { usaFuori } from './usaFuori';

export type Vista = 'testo' | 'mappa';

const numero = (n: number) => n.toLocaleString('it-IT');

const ETICHETTE_CONTEGGIO: Record<TipoConteggio, [lungo: string, breve: (n: number) => string]> = {
  parole: ['Parole', (n) => `${numero(n)} ${n === 1 ? 'parola' : 'parole'}`],
  caratteri: ['Caratteri, spazi inclusi', (n) => `${numero(n)} caratteri`],
  caratteriSenzaSpazi: ['Caratteri, spazi esclusi', (n) => `${numero(n)} caratteri (senza spazi)`],
};

interface Props {
  vista: Vista;
  cambiaVista: (v: Vista) => void;
  conteggi: Conteggi;
  conteggio: TipoConteggio;
  cambiaConteggio: (c: TipoConteggio) => void;
  aspetto: Aspetto;
  cambiaAspetto: (a: Partial<Aspetto>) => void;
  mappa: StatoMappa;
  cambiaMappa: (s: Partial<StatoMappa>) => void;
  /** Pannello Indice aperto. */
  indice: boolean;
  cambiaIndice: () => void;
  /** Pannello Note aperto. */
  note: boolean;
  cambiaNote: () => void;
  /** Vista Struttura del Testo e monospazio. */
  struttura: boolean;
  cambiaStruttura: () => void;
  mono: boolean;
  cambiaMono: () => void;
}

export function Barra(p: Props) {
  const [aperto, setAperto] = useState<'conteggi' | 'aspetto' | null>(null);
  const refConteggi = useRef<HTMLDivElement>(null);
  const refAspetto = useRef<HTMLDivElement>(null);
  const chiudi = useCallback(() => setAperto(null), []);
  usaFuori(refConteggi, aperto === 'conteggi', chiudi);
  usaFuori(refAspetto, aperto === 'aspetto', chiudi);
  const alterna = (q: 'conteggi' | 'aspetto') => setAperto((a) => (a === q ? null : q));

  return (
    <footer className="barra">
      <div className="barra-sinistra">
        <button className="pulsante consiglio" data-consiglio="Indice · Ctrl+\" aria-label="Indice" aria-pressed={p.indice} onClick={p.cambiaIndice}>
          <IconaIndice />
        </button>
        <span className="divisore stretto" aria-hidden="true" />
        <nav aria-label="Viste" className="viste">
          <button className="pulsante consiglio" data-consiglio="Testo · Ctrl+1" aria-pressed={p.vista === 'testo'} onClick={() => p.cambiaVista('testo')}>
            <IconaTesto />
            <span className={p.vista === 'testo' ? 'nome-vista' : 'solo-lettori'}>Testo</span>
          </button>
          <button className="pulsante consiglio" data-consiglio="Mappa · Ctrl+2" aria-pressed={p.vista === 'mappa'} onClick={() => p.cambiaVista('mappa')}>
            <IconaMappa />
            <span className={p.vista === 'mappa' ? 'nome-vista' : 'solo-lettori'}>Mappa</span>
          </button>
          <button className="pulsante consiglio" data-consiglio="Slide · arriva con la fase 4" aria-label="Slide" disabled>
            <IconaSlide />
          </button>
        </nav>
      </div>

      {p.vista === 'mappa' ? (
        <StrumentiMappa m={p.mappa} cambia={p.cambiaMappa} />
      ) : (
      <div className="barra-centro ancora-menu" ref={refConteggi}>
        <button className="pulsante conteggio consiglio" data-consiglio="Conteggi del testo principale" aria-expanded={aperto === 'conteggi'} onClick={() => alterna('conteggi')}>
          {ETICHETTE_CONTEGGIO[p.conteggio][1](p.conteggi[p.conteggio])}
        </button>
        {aperto === 'conteggi' && (
          <div className="galleggiante finestrella conteggi" role="dialog" aria-label="Conteggi">
            {(Object.keys(ETICHETTE_CONTEGGIO) as TipoConteggio[]).map((k) => (
              <button key={k} className="voce-conteggio" aria-pressed={p.conteggio === k} onClick={() => p.cambiaConteggio(k)}>
                <span className="pallino" aria-hidden="true" />
                <span>{ETICHETTE_CONTEGGIO[k][0]}</span>
                <span className="valore">{numero(p.conteggi[k])}</span>
              </button>
            ))}
            <p className="nota-conteggi">Contano solo i paragrafi al centro e i titoli: le alternative no.</p>
          </div>
        )}
      </div>
      )}

      <div className="barra-destra ancora-menu" ref={refAspetto}>
        {p.vista === 'mappa' ? (
          <button className="pulsante consiglio paragrafo-segno" data-consiglio="Numeri dei paragrafi (§) · Ctrl+Alt+S" aria-label="Numeri dei paragrafi" aria-pressed={p.mappa.struttura} onClick={() => p.cambiaMappa({ struttura: !p.mappa.struttura })}>
            §
          </button>
        ) : (
          <button className="pulsante consiglio paragrafo-segno" data-consiglio="Struttura: numeri § e segni del markdown · Ctrl+Alt+S" aria-label="Vista Struttura" aria-pressed={p.struttura} onClick={p.cambiaStruttura}>
            §
          </button>
        )}
        <button className="pulsante consiglio aa" data-consiglio="Aspetto" aria-label="Aspetto" aria-expanded={aperto === 'aspetto'} onClick={() => alterna('aspetto')}>
          Aa
        </button>
        {p.vista === 'mappa' && (
          <>
            <span className="divisore" aria-hidden="true" />
            <button className="pulsante consiglio" data-consiglio="Colonna In attesa" aria-label="Colonna In attesa" aria-pressed={p.mappa.attesa} onClick={() => p.cambiaMappa({ attesa: !p.mappa.attesa })}>
              <IconaAttesa />
            </button>
          </>
        )}
        <span className="divisore stretto" aria-hidden="true" />
        <button className="pulsante consiglio consiglio-sinistra" data-consiglio="Fonti e note · Ctrl+Alt+B, Ctrl+Alt+N" aria-label="Fonti e note" aria-pressed={p.note} onClick={p.cambiaNote}>
          <IconaNote />
        </button>
        {aperto === 'aspetto' && <FinestraAspetto aspetto={p.aspetto} cambia={p.cambiaAspetto} mono={p.mono} cambiaMono={p.cambiaMono} />}
      </div>
    </footer>
  );
}

function StrumentiMappa({ m, cambia }: { m: StatoMappa; cambia: (s: Partial<StatoMappa>) => void }) {
  const passo = passoLaterale(m.zoom);
  const lim = m.limiti ?? { min: -Infinity, max: Infinity };
  const scorri = (dx: number) => cambia({ panX: Math.max(lim.min, Math.min(lim.max, m.panX + dx)) });
  return (
    <div className="barra-centro strumenti-mappa">
      <button className="pulsante consiglio" data-consiglio="Riduci · Ctrl+−" aria-label="Riduci" disabled={m.zoom === ZOOM_MIN} onClick={() => cambia({ zoom: zoomVicino(m.zoom, -1), panX: 0 })}>
        <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <path d="M1 6h10" />
        </svg>
      </button>
      <span className="valore-zoom" aria-live="polite">
        {etichettaZoom(m.zoom)}%
      </span>
      <button className="pulsante consiglio" data-consiglio="Ingrandisci · Ctrl++" aria-label="Ingrandisci" disabled={m.zoom === ZOOM[ZOOM.length - 1]} onClick={() => cambia({ zoom: zoomVicino(m.zoom, 1), panX: 0 })}>
        <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <path d="M1 6h10M6 1v10" />
        </svg>
      </button>
      <span className="divisore" aria-hidden="true" />
      <button className="pulsante consiglio" data-consiglio="Scorri a sinistra · ←" aria-label="Scorri la mappa a sinistra" disabled={m.panX >= lim.max} onClick={() => scorri(passo)}>
        <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M7 1L2 6l5 5" />
        </svg>
      </button>
      <button className="pulsante consiglio" data-consiglio="Torna al tronco · Home" aria-label="Torna al tronco" onClick={() => cambia({ panX: 0 })}>
        <IconaTronco />
      </button>
      <button className="pulsante consiglio" data-consiglio="Scorri a destra · →" aria-label="Scorri la mappa a destra" disabled={m.panX <= lim.min} onClick={() => scorri(-passo)}>
        <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 1l5 5-5 5" />
        </svg>
      </button>
      <span className="divisore" aria-hidden="true" />
      <button className="pulsante consiglio" data-consiglio="Vedi tutto · Ctrl+0" aria-label="Vedi tutto" onClick={() => cambia({ zoom: ZOOM_MIN, panX: 0 })}>
        <IconaTutto />
      </button>
    </div>
  );
}

function FinestraAspetto({ aspetto: a, cambia, mono, cambiaMono }: { aspetto: Aspetto; cambia: (a: Partial<Aspetto>) => void; mono: boolean; cambiaMono: () => void }) {
  const interlinee: [Interlinea, string, string][] = [
    ['compatta', 'Interlinea compatta', 'M1 2h14M1 5.5h14M1 9h14M1 12.5h9'],
    ['normale', 'Interlinea normale', 'M1 1.5h14M1 6.5h14M1 11.5h14'],
    ['ampia', 'Interlinea ampia', 'M1 1h14M1 7h14M1 13h14'],
  ];
  const colonne: [Colonna, string, string][] = [
    ['stretta', 'Colonna stretta', 'M6 7h6'],
    ['media', 'Colonna media', 'M4.5 7h9'],
    ['larga', 'Colonna larga', 'M3 7h12'],
  ];
  return (
    <div className="galleggiante finestrella aspetto" role="dialog" aria-label="Aspetto">
      <section>
        <span className="etichetta">Tema</span>
        <div className="tessere-tema">
          {(Object.keys(TEMI) as NomeTema[]).map((k) => (
            <button key={k} className="tessera-tema" aria-pressed={a.tema === k} onClick={() => cambia({ tema: k })}>
              <span className="campione" style={{ background: TEMI[k].foglio, color: TEMI[k].inchiostro }}>
                <span className="campione-aa">Aa</span>
                <span className="campione-accento" style={{ background: TEMI[k].accento }} />
              </span>
              <span className="nome-tema">{NOMI_TEMI[k]}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <span className="etichetta">Testo</span>
        <div className="riga-scelta">
          <span>Carattere</span>
          <div className="segmenti">
            {(['serif', 'sans'] as Faccia[]).map((f) => (
              <button key={f} className={'segmento largo faccia-' + f} aria-pressed={a.faccia === f} onClick={() => cambia({ faccia: f })}>
                {f === 'serif' ? 'Serif' : 'Sans'}
              </button>
            ))}
          </div>
        </div>
        <div className="riga-scelta">
          <span>Dimensione</span>
          <div className="segmenti">
            <button className="segmento" aria-label="Riduci il testo" disabled={a.pt <= DIMENSIONE_MIN} onClick={() => cambia({ pt: a.pt - 1 })}>
              −
            </button>
            <span className="segmento valore-pt" aria-live="polite">
              {a.pt}
            </span>
            <button className="segmento" aria-label="Ingrandisci il testo" disabled={a.pt >= DIMENSIONE_MAX} onClick={() => cambia({ pt: a.pt + 1 })}>
              +
            </button>
          </div>
        </div>
        <div className="riga-scelta">
          <span>Interlinea</span>
          <div className="segmenti">
            {interlinee.map(([k, nome, d]) => (
              <button key={k} className="segmento" aria-label={nome} title={nome} aria-pressed={a.interlinea === k} onClick={() => cambia({ interlinea: k })}>
                <IconaInterlinea d={d} />
              </button>
            ))}
          </div>
        </div>
        <div className="riga-scelta">
          <span id="etichetta-mono">Monospazio in Struttura §</span>
          <button className="interruttore" role="switch" aria-checked={mono} aria-labelledby="etichetta-mono" onClick={cambiaMono}>
            <span className="manopola" />
          </button>
        </div>
      </section>
      <section>
        <span className="etichetta">Pagina</span>
        <div className="riga-scelta">
          <span>Zoom del foglio</span>
          <div className="segmenti">
            <button className="segmento" aria-label="Rimpicciolisci il foglio" disabled={a.zoom <= ZOOM_FOGLIO_MIN} onClick={() => cambia({ zoom: a.zoom - 10 })}>
              −
            </button>
            <span className="segmento valore-zoom-foglio" aria-live="polite">
              {a.zoom}%
            </span>
            <button className="segmento" aria-label="Ingrandisci il foglio" disabled={a.zoom >= ZOOM_FOGLIO_MAX} onClick={() => cambia({ zoom: a.zoom + 10 })}>
              +
            </button>
          </div>
        </div>
        <div className="riga-scelta">
          <span>Colonna di testo</span>
          <div className="segmenti">
            {colonne.map(([k, nome, d]) => (
              <button key={k} className="segmento" aria-label={nome} title={nome} aria-pressed={a.colonna === k} onClick={() => cambia({ colonna: k })}>
                <IconaColonna d={d} />
              </button>
            ))}
          </div>
        </div>
        <div className="riga-scelta">
          <span id="etichetta-foglio">Foglio</span>
          <button className="interruttore" role="switch" aria-checked={a.foglio} aria-labelledby="etichetta-foglio" onClick={() => cambia({ foglio: !a.foglio })}>
            <span className="manopola" />
          </button>
        </div>
      </section>
    </div>
  );
}
