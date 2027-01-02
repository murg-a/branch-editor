// Finestra Esporta: a sinistra le scelte (formato, stile, dati del documento, frontespizio,
// indice, numeri, bibliografia), a destra l'anteprima a pagine. L'anteprima è la stessa pagina
// che si stampa: Paged.js la divide in pagine dentro un riquadro, e "Salva in PDF" stampa
// proprio quelle pagine (nella finestra di stampa del browser: «Salva come PDF»).
// Le scelte si salvano nel file (intestazione, branch: esportazione) quando si esporta.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Nucleo } from '../../nucleo/comandi';
import type { Documento } from '../../nucleo/modello';
import { CSS_CARATTERI } from '../../motori/temi/caratteri';
import { scegliDoveEsportare, scriviEsportato } from '../../servizi/archivio';
import { creaFile, FORMATI, STILI, predefinite, leggiDati, leggiImpostazioni, paginaDaEsportare, scriviDato, scriviImpostazioni, type DatiDocumento, type Formato, type Impostazioni } from '../../servizi/esportazione';
import { immaginiDelDocumento } from '../../motori/traduttore-md';
import * as immagini from '../../servizi/immagini';
import { impaginatore } from './impaginatore';
import './esportazione.css';

export interface PropsEsporta {
  nucleo: Nucleo;
  nomeFile?: string;
  avvisa: (m: string) => void;
  chiudi: () => void;
  /** "Esporta di nuovo": appena impaginato, apre subito la stampa. */
  subito?: boolean;
}

const SCHERMO = `
@media screen {
  html { background: var(--scrivania, #e4e5e7); }
  body { margin: 0; }
  .pagedjs_pages { display: flex; flex-direction: column; align-items: center; gap: 20px; padding: 24px 0 48px; zoom: var(--zoom, 1); }
  .pagedjs_page { background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 2px 6px rgba(0,0,0,.08); }
}
@media print { html, body { background: #fff; } }
`;

function paginaIframe(corpo: string, css: string, titolo: string, lingua: string, scrivania: string): string {
  const e = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html><html lang="${e(lingua)}"><head><meta charset="utf-8"><title>${e(titolo)}</title>
<style data-pagedjs-ignore>${CSS_CARATTERI}</style>
<style>${css}</style>
<style media="screen">:root{--scrivania:${scrivania}}${SCHERMO}</style>
<script>window.addEventListener('error',function(e){parent.postMessage({branchErrore:String(e.message||e)},'*')});window.addEventListener('unhandledrejection',function(e){parent.postMessage({branchErrore:String(e.reason&&e.reason.message||e.reason)},'*')});window.PagedConfig={auto:true,after:function(r){parent.postMessage({branchImpaginato:true,pagine:r&&r.total||document.querySelectorAll('.pagedjs_page').length},'*')}};</script>
<script>${impaginatore().replace(/<\/script/gi, '<\\/script')}</script>
</head><body>${corpo}</body></html>`;
}

const CAMPI: { campo: keyof DatiDocumento; nome: string; lungo?: boolean; aiuto?: string }[] = [
  { campo: 'titolo', nome: 'Titolo' },
  { campo: 'sottotitolo', nome: 'Sottotitolo' },
  { campo: 'autore', nome: 'Autore', aiuto: 'più autori: separali con «;»' },
  { campo: 'data', nome: 'Data' },
  { campo: 'riassunto', nome: 'Riassunto', lungo: true },
];

export function FinestraEsporta(p: PropsEsporta) {
  const [doc, setDoc] = useState<Documento>(() => p.nucleo.leggi());
  const salvate = useMemo(() => leggiImpostazioni(doc.intestazione), [doc.intestazione]);
  const [imp, setImp] = useState<Impostazioni>(() => {
    const { salvate: _s, ...i } = leggiImpostazioni(p.nucleo.leggi().intestazione);
    return i;
  });
  const dati = useMemo(() => leggiDati(doc.intestazione), [doc.intestazione]);
  const [bozza, setBozza] = useState<DatiDocumento>(dati);
  const [pagine, setPagine] = useState<number | null>(null);
  const [inCorso, setInCorso] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  // Le pagine entrano in larghezza (sul telefono più piccole); A4 = 794 px al 100%.
  const [zoom, setZoom] = useState(() => Math.max(0.3, Math.min(0.8, Math.floor(((window.innerWidth > 760 ? window.innerWidth - 336 : window.innerWidth) - 48) / 794 * 10) / 10)));
  const riquadro = useRef<HTMLIFrameElement>(null);
  const stampaDopo = useRef(!!p.subito && imp.formato === 'pdf');
  /** Sto preparando un file Word o ODT; e com'è andata l'ultima volta. */
  const [preparo, setPreparo] = useState(false);
  const [salvato, setSalvato] = useState<string | null>(null);
  const chiudi = useRef<HTMLButtonElement>(null);

  useEffect(() => p.nucleo.ascolta((a) => setDoc(a.dopo)), [p.nucleo]);
  useEffect(() => setBozza(dati), [dati]);
  useEffect(() => chiudi.current?.focus(), []);

  // Le immagini accanto al documento: si impagina quando sono arrivate tutte (o si sa che mancano).
  const [pronte, setPronte] = useState(0);
  useEffect(() => {
    let vivo = true;
    const guarda = () => immagini.pronte(immaginiDelDocumento(p.nucleo.leggi())).then(() => vivo && setPronte((n) => n + 1));
    void guarda();
    const smetti = immagini.ascolta(guarda);
    return () => {
      vivo = false;
      smetti();
    };
  }, [p.nucleo]);
  const pagina = useMemo(
    () =>
      paginaDaEsportare(doc, imp, p.nomeFile, (src) => {
        const s = immagini.stato(src);
        return s.come === 'pronta' ? s.url : null;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, imp, p.nomeFile, pronte],
  );

  // Si rifà l'anteprima poco dopo l'ultima scelta (impaginare un testo lungo chiede tempo).
  const ultima = useRef('');
  const impaginando = useRef(false);
  // Chi aspetta che le pagine siano pronte (l'indice di Word vuole i loro numeri).
  const attese = useRef<(() => void)[]>([]);
  const pagineAPosto = () => attese.current.splice(0).forEach((f) => f());
  useEffect(() => {
    if (!pronte) return;
    const scrivania = getComputedStyle(document.documentElement).getPropertyValue('--scrivania').trim() || '#e4e5e7';
    const html = paginaIframe(pagina.corpo, pagina.css, pagina.titolo, pagina.lingua, scrivania);
    // Salvare le scelte nel file cambia il documento ma non le pagine: niente da rifare.
    if (html === ultima.current) return setInCorso(impaginando.current);
    setInCorso(true);
    const t = window.setTimeout(() => {
      if (!riquadro.current) return;
      ultima.current = html;
      impaginando.current = true;
      setErrore(null);
      riquadro.current.srcdoc = html;
    }, 250);
    return () => clearTimeout(t);
  }, [pagina, !pronte]);

  // Mentre impagina: quante pagine sono pronte.
  useEffect(() => {
    if (!inCorso) return;
    const t = window.setInterval(() => {
      const n = riquadro.current?.contentDocument?.querySelectorAll('.pagedjs_page').length;
      if (n) setPagine(n);
    }, 300);
    return () => clearInterval(t);
  }, [inCorso]);

  useEffect(() => {
    const m = (e: MessageEvent) => {
      if (e.source !== riquadro.current?.contentWindow) return;
      impaginando.current = false;
      if (e.data?.branchErrore) {
        setErrore(e.data.branchErrore);
        setInCorso(false);
        stampaDopo.current = false;
        pagineAPosto();
        return;
      }
      if (!e.data?.branchImpaginato) return;
      setErrore(null);
      setPagine(e.data.pagine);
      setInCorso(false);
      // Esc chiude anche quando si è cliccato dentro le pagine.
      riquadro.current?.contentWindow?.addEventListener('keydown', (k) => {
        if (k.key === 'Escape') p.chiudi();
      });
      riquadro.current?.contentDocument?.documentElement.style.setProperty('--zoom', String(zoom));
      pagineAPosto();
      if (stampaDopo.current) {
        stampaDopo.current = false;
        stampa(true);
      }
    };
    window.addEventListener('message', m);
    return () => window.removeEventListener('message', m);
  });

  useEffect(() => {
    riquadro.current?.contentDocument?.documentElement.style.setProperty('--zoom', String(zoom));
  }, [zoom]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        p.chiudi();
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [p]);

  const scrivi = (campo: keyof DatiDocumento) => {
    if ((bozza[campo] ?? '').trim() === (dati[campo] ?? '').trim()) return;
    try {
      const e = p.nucleo.esegui({ nome: 'ScriviIntestazione', intestazione: scriviDato(p.nucleo.leggi().intestazione, campo, bozza[campo]) }, 'esportazione');
      if (!e.ok) p.avvisa(e.motivo);
    } catch (err) {
      p.avvisa((err as Error).message);
    }
  };

  const cambia = (x: Partial<Impostazioni>) => setImp((i) => ({ ...i, ...x }));

  /** Le scelte nel file, se sono cambiate: «Esporta di nuovo» le ritrova. */
  const ricordaScelte = () => {
    const { salvate: _s, ...prima } = salvate;
    if (salvate.salvate && (Object.keys(imp) as (keyof Impostazioni)[]).every((k) => imp[k] === prima[k])) return;
    try {
      p.nucleo.esegui({ nome: 'ScriviIntestazione', intestazione: scriviImpostazioni(p.nucleo.leggi().intestazione, imp) }, 'esportazione');
    } catch (err) {
      p.avvisa((err as Error).message);
    }
  };

  /** Word e ODT: prima si chiede dove, poi si prepara il file. */
  async function salvaFile() {
    if (imp.formato === 'pdf' || preparo) return;
    const f = FORMATI[imp.formato];
    const nome = (p.nomeFile ?? pagina.titolo).replace(/\.(md|markdown|txt)$/i, '').replace(/[\\/:*?"<>|]/g, '-') + '.' + f.estensione;
    setSalvato(null);
    setPreparo(true);
    try {
      const dove = await scegliDoveEsportare(nome, f);
      if (!dove) return;
      // L'indice nasce con i numeri di pagina dell'anteprima: si aspetta che sia pronta.
      if (imp.indice && (impaginando.current || inCorso)) await new Promise<void>((ok) => attese.current.push(ok));
      const { dati: byte, immaginiMancanti } = await creaFile(imp.formato, p.nucleo.leggi(), imp, p.nomeFile, pagineDeiTitoli(), immagini.leggi);
      const r = await scriviEsportato(dove, nome, f, byte);
      ricordaScelte();
      setSalvato(
        `${r.modo === 'diretto' ? 'Salvato' : 'Scaricato'}: ${r.nome}` +
          (immaginiMancanti.length ? ` · ${immaginiMancanti.length === 1 ? 'un’immagine non è' : immaginiMancanti.length + ' immagini non sono'} nel file: al loro posto c’è il nome.` : ''),
      );
    } catch (err) {
      p.avvisa(`Il file non è stato salvato: ${(err as Error).message}`);
    } finally {
      setPreparo(false);
    }
  }

  /** In quale pagina dell'anteprima sta ogni titolo. */
  function pagineDeiTitoli(): Map<string, number> {
    const m = new Map<string, number>();
    const d = riquadro.current?.contentDocument;
    d?.querySelectorAll('main h1[id], main h2[id]').forEach((h) => {
      const n = Number(h.closest<HTMLElement>('.pagedjs_page')?.dataset.pageNumber);
      if (n) m.set(h.id, n);
    });
    return m;
  }

  // «Esporta di nuovo» in Word o ODT.
  useEffect(() => {
    if (p.subito && imp.formato !== 'pdf') void salvaFile();
  }, []);

  /** pronta: le pagine sono appena state fatte (lo stato inCorso qui può essere vecchio). */
  function stampa(pronta = false) {
    if (!pronta && (inCorso || impaginando.current)) {
      stampaDopo.current = true;
      return;
    }
    ricordaScelte();
    const w = riquadro.current?.contentWindow;
    if (!w) return;
    // Nel riquadro niente zoom durante la stampa.
    w.document.documentElement.style.setProperty('--zoom', '1');
    w.focus();
    // Le prove automatiche contano le stampe invece di aprire la finestra di stampa.
    const prova = (window as unknown as { __branchStampa?: (w: Window) => void }).__branchStampa;
    if (prova) prova(w);
    else w.print();
    w.document.documentElement.style.setProperty('--zoom', String(zoom));
  }

  const stile = STILI.find((s) => s.id === imp.stile) ?? STILI[0];
  const { conteggi } = pagina;

  return (
    <div className="finestra-esporta" role="dialog" aria-modal="true" aria-label="Esporta">
      <aside className="scelte-esporta">
        <header className="testa-esporta">
          <h2>Esporta</h2>
          <button ref={chiudi} className="pulsante chiudi-esporta" onClick={p.chiudi} aria-label="Chiudi" data-suggerimento="Chiudi · Esc">
            ×
          </button>
        </header>
        <div className="schede-esporta" role="tablist">
          <button role="tab" aria-selected="true" className="scheda-pannello">
            Documento
          </button>
          <button role="tab" aria-selected="false" className="scheda-pannello" disabled title="Arriva con la fase 4 (slide)">
            Presentazione
          </button>
        </div>

        <div className="corpo-scelte">
          <fieldset className="gruppo-esporta">
            <legend className="etichetta">Formato</legend>
            <div className="formati">
              {(Object.keys(FORMATI) as Formato[]).map((f) => (
                <label key={f} className={'formato' + (f === imp.formato ? ' scelto' : '')}>
                  <input
                    type="radio"
                    name="formato"
                    checked={f === imp.formato}
                    onChange={() => {
                      cambia({ formato: f });
                      setSalvato(null);
                    }}
                  />{' '}
                  {FORMATI[f].nome}
                </label>
              ))}
            </div>
            {imp.formato !== 'pdf' && (
              <p className="aiuto-esporta">
                Per chi deve ancora lavorarci: il testo usa stili con nome (Titolo 1, Corpo del testo, Citazione…), se ne cambi uno cambia dappertutto.
                {imp.formato === 'odt' ? ' È il formato di LibreOffice.' : ''}
              </p>
            )}
          </fieldset>

          <fieldset className="gruppo-esporta">
            <legend className="etichetta">Stile</legend>
            <div className="stili">
              {STILI.map((s) => (
                <label key={s.id} className={'stile' + (s.id === imp.stile ? ' scelto' : '')}>
                  {/* Scegliere uno stile rimette le sue scelte (apertura, indice, numeri). */}
                  <input type="radio" name="stile" checked={s.id === imp.stile} onChange={() => setImp((i) => ({ ...predefinite(s.id), formato: i.formato, figure: i.figure, bibliografia: i.bibliografia }))} />
                  <span className="nome-stile">{s.nome}</span>
                </label>
              ))}
            </div>
            <p className="aiuto-esporta">{stile.descrizione}</p>
          </fieldset>

          <fieldset className="gruppo-esporta">
            <legend className="etichetta">Dati del documento</legend>
            {CAMPI.map((c) => (
              <label key={c.campo} className="campo-esporta">
                <span>
                  {c.nome}
                  {c.aiuto && <span className="tenue"> · {c.aiuto}</span>}
                </span>
                {c.lungo ? (
                  <textarea rows={3} value={bozza[c.campo]} onChange={(e) => setBozza({ ...bozza, [c.campo]: e.target.value })} onBlur={() => scrivi(c.campo)} />
                ) : (
                  <input
                    value={bozza[c.campo]}
                    onChange={(e) => setBozza({ ...bozza, [c.campo]: e.target.value })}
                    onBlur={() => scrivi(c.campo)}
                    onKeyDown={(e) => e.key === 'Enter' && scrivi(c.campo)}
                  />
                )}
              </label>
            ))}
          </fieldset>

          <fieldset className="gruppo-esporta">
            <legend className="etichetta">Pagine e numeri</legend>
            <label className="spunta-esporta">
              <input type="checkbox" checked={imp.frontespizio} onChange={(e) => cambia({ frontespizio: e.target.checked })} /> Apertura (titolo, autore, data, riassunto)
            </label>
            <label className="spunta-esporta">
              <input type="checkbox" checked={imp.indice} onChange={(e) => cambia({ indice: e.target.checked })} /> Indice con i numeri di pagina
            </label>
            <label className="spunta-esporta">
              <input type="checkbox" checked={imp.numeri} onChange={(e) => cambia({ numeri: e.target.checked })} /> Numeri dei capitoli (1, 1.1, 1.1.1)
            </label>
            <label className="spunta-esporta">
              <input type="checkbox" checked={imp.figure} onChange={(e) => cambia({ figure: e.target.checked })} /> Numeri delle figure
            </label>
          </fieldset>

          <fieldset className="gruppo-esporta">
            <legend className="etichetta">Bibliografia</legend>
            <select value={imp.bibliografia} onChange={(e) => cambia({ bibliografia: e.target.value as Impostazioni['bibliografia'] })}>
              <option value="citate">Solo le fonti citate</option>
              <option value="tutte">Tutte le fonti</option>
              <option value="nessuna">Nessuna bibliografia</option>
            </select>
            <p className="aiuto-esporta">
              Le note vanno in fondo, dopo la bibliografia. Escono solo i paragrafi al centro delle righe: le alternative e In attesa restano fuori.
            </p>
          </fieldset>

          {pagina.avvisi.length > 0 && (
            <ul className="avvisi-esporta">
              {pagina.avvisi.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
        </div>

        <footer className="piede-esporta">
          {imp.formato === 'pdf' ? (
            <button className="principale salva-pdf" onClick={() => stampa()}>
              {stampaDopo.current && inCorso ? 'Impagino, poi salvo…' : 'Salva in PDF…'}
            </button>
          ) : (
            <button className="principale salva-pdf" onClick={() => void salvaFile()} disabled={preparo}>
              {preparo ? 'Preparo il file…' : `Salva in ${FORMATI[imp.formato].nome}…`}
            </button>
          )}
          <p className="aiuto-esporta" role="status">
            {imp.formato === 'pdf'
              ? 'Nella finestra di stampa scegli «Salva come PDF» come destinazione.'
              : (salvato ?? `L’anteprima è quella del PDF: in ${imp.formato === 'docx' ? 'Word' : 'LibreOffice'} le pagine possono dividersi in un punto un po’ diverso.`)}
          </p>
        </footer>
      </aside>

      <section className="anteprima-esporta" aria-label="Anteprima">
        <iframe ref={riquadro} title="Anteprima delle pagine" className="riquadro-anteprima" />
        <div className="barra-anteprima">
          <span className="conteggio-pagine">
            {errore ? `L’impaginazione si è fermata: ${errore}` : inCorso ? `Impagino… ${pagine ? pagine + ' pagine' : ''}` : `${pagine ?? 0} ${pagine === 1 ? 'pagina' : 'pagine'}`}
            <span className="tenue">
              {' '}
              · {conteggi.paragrafi} paragrafi · {conteggi.note} note · {conteggi.fonti} fonti
            </span>
          </span>
          <span className="zoom-anteprima">
            <button className="pulsante" onClick={() => setZoom((z) => Math.max(0.3, Math.round((z - 0.1) * 10) / 10))} aria-label="Più piccolo">
              −
            </button>
            <span className="valore-zoom">{Math.round(zoom * 100)}%</span>
            <button className="pulsante" onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.1) * 10) / 10))} aria-label="Più grande">
              +
            </button>
          </span>
        </div>
      </section>
    </div>
  );
}
