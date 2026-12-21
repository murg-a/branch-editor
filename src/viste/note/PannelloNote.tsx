// Pannello Note (a destra, scheda accanto a Fonti): le note si scrivono qui, accanto al testo.
// - in alto le note del testo principale, numerate nell'ordine in cui sono richiamate: se sposti
//   un paragrafo i numeri si rifanno da soli;
// - poi quelle richiamate solo da alternative (grigie, senza numero: non vanno nell'esportazione);
// - infine quelle rimaste senza richiamo (si possono eliminare).
// Ogni modifica è un comando del nucleo (AggiornaNote): Ctrl+Z vale anche qui.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Nucleo } from '../../nucleo/comandi';
import type { Documento } from '../../nucleo/modello';
import { leggiNote, scriviNote, statoNote, testoVisibile, type Nota } from '../../motori/traduttore-md';
import './note.css';

export interface PropsNote {
  nucleo: Nucleo;
  avvisa: (m: string) => void;
  /** La nota da mettere in primo piano (scrivi = con il cursore dentro), e un numero che cambia a ogni richiesta. */
  apri: { etichetta: string; scrivi: boolean; giro: number } | null;
  /** Porta il cursore del testo dopo il richiamo; false se il richiamo non è nel testo principale. */
  vaiAlRichiamo: (etichetta: string) => boolean;
  chiudi: () => void;
}

type Gruppo = 'testo' | 'alternativa' | 'orfana';

export function PannelloNote(p: PropsNote) {
  const [doc, setDoc] = useState<Documento>(() => p.nucleo.leggi());
  const lista = useRef<HTMLOListElement>(null);

  // A battitura ferma (i numeri cambiano solo quando cambiano i richiami o l'ordine).
  useEffect(() => {
    setDoc(p.nucleo.leggi());
    let t = 0;
    const smetti = p.nucleo.ascolta((a) => {
      clearTimeout(t);
      if (a.origine === 'apri' || a.origine === 'note' || a.origine === 'testo-nota') return setDoc(a.dopo);
      t = window.setTimeout(() => setDoc(p.nucleo.leggi()), 150);
    });
    return () => {
      clearTimeout(t);
      smetti();
    };
  }, [p.nucleo]);

  const { note, stato } = useMemo(() => ({ note: leggiNote(doc), stato: statoNote(doc) }), [doc]);
  const gruppi = useMemo(() => {
    const g: Record<Gruppo, Nota[]> = { testo: [], alternativa: [], orfana: [] };
    for (const n of note) g[stato.numeri.has(n.etichetta) ? 'testo' : stato.dove.has(n.etichetta) ? 'alternativa' : 'orfana'].push(n);
    g.testo.sort((a, b) => stato.numeri.get(a.etichetta)! - stato.numeri.get(b.etichetta)!);
    return g;
  }, [note, stato]);

  // La nota chiesta (clic sul numeretto o nota nuova): in vista e, se nuova, con il cursore dentro.
  useEffect(() => {
    if (!p.apri) return;
    requestAnimationFrame(() => {
      const li = lista.current?.querySelector(`[data-etichetta="${CSS.escape(p.apri!.etichetta)}"]`) as HTMLElement | null;
      if (!li) return;
      li.scrollIntoView({ block: 'nearest' });
      li.classList.remove('lampo');
      void li.offsetWidth;
      li.classList.add('lampo');
      const t = li.querySelector('textarea');
      if (t && p.apri!.scrivi) {
        t.focus();
        t.setSelectionRange(t.value.length, t.value.length);
      }
    });
  }, [p.apri?.giro]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiaNote = (nuove: Nota[], etichetta?: string) => {
    const d = p.nucleo.leggi();
    const e = p.nucleo.esegui({ nome: 'AggiornaNote', note: scriviNote(d, nuove), etichetta }, 'note');
    if (!e.ok) p.avvisa(e.motivo);
  };
  const scrivi = (etichetta: string, testo: string) => cambiaNote(leggiNote(p.nucleo.leggi()).map((n) => (n.etichetta === etichetta ? { ...n, testo } : n)), etichetta);
  const elimina = (etichette: Set<string>) => {
    p.nucleo.chiudiPasso();
    cambiaNote(leggiNote(p.nucleo.leggi()).filter((n) => !etichette.has(n.etichetta)));
  };

  const dove = (etichetta: string) => {
    const w = stato.dove.get(etichetta);
    if (!w) return '';
    const el = doc.corpo.find((e) => e.id === w.elemento);
    let testo = '';
    if (el?.tipo === 'riga') testo = [...el.sinistra, ...(el.centro ? [el.centro] : []), ...el.destra].find((x) => x.id === w.paragrafo)?.testo ?? '';
    else if (!el) testo = doc.attesa.find((x) => x.id === w.elemento)?.testo ?? '';
    const v = testoVisibile(testo.replace(/\[\^[^\]\s]+\]/g, ''), 'testo').testo.replace(/\s+/g, ' ').trim();
    return (el ? 'In un’alternativa: ' : 'In attesa: ') + (v.length > 48 ? v.slice(0, 48).replace(/\s\S*$/, '') + '…' : v);
  };

  const voce = (n: Nota, g: Gruppo) => (
    <li key={n.etichetta} data-etichetta={n.etichetta} className={'nota nota-' + g}>
      {g === 'testo' ? (
        <button className="numero-nota" title="Vai al richiamo nel testo" onClick={() => p.vaiAlRichiamo(n.etichetta)}>
          {stato.numeri.get(n.etichetta)}
        </button>
      ) : (
        <span className="numero-nota" aria-hidden="true">
          –
        </span>
      )}
      <div className="corpo-nota">
        <CampoNota
          testo={n.testo}
          scrivi={(t) => scrivi(n.etichetta, t)}
          esci={() => p.vaiAlRichiamo(n.etichetta)}
          etichetta={g === 'testo' ? `Nota ${stato.numeri.get(n.etichetta)}` : 'Nota'}
        />
        {g === 'alternativa' && <span className="dove-nota">{dove(n.etichetta)}</span>}
        {g === 'orfana' && (
          <button className="elimina-nota" onClick={() => elimina(new Set([n.etichetta]))}>
            Elimina
          </button>
        )}
      </div>
    </li>
  );

  return (
    <aside className="pannello pannello-note" aria-label="Note">
      <div className="schede-pannello" role="tablist">
        <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected="false" disabled data-consiglio="Fonti e bibliografia · arrivano con il prossimo pezzo">
          Fonti
        </button>
        <button className="scheda-pannello" role="tab" aria-selected="true">
          Note
        </button>
        <button className="chiudi-pannello consiglio consiglio-giu" aria-label="Chiudi le note" data-consiglio="Chiudi · Ctrl+Alt+N" onClick={p.chiudi}>
          <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M1 1l8 8M9 1l-8 8" />
          </svg>
        </button>
      </div>
      {note.length === 0 ? (
        <p className="indice-vuoto">
          Ancora nessuna nota. Per aggiungerne una metti il cursore nel punto del testo e premi <kbd>Ctrl+Alt+F</kbd> (o clic destro › Nota).
        </p>
      ) : (
        <ol className="lista-note" ref={lista}>
          {gruppi.testo.map((n) => voce(n, 'testo'))}
          {gruppi.alternativa.length > 0 && (
            <li className="gruppo-note" aria-hidden="true">
              Nelle alternative · non vanno nell’esportazione
            </li>
          )}
          {gruppi.alternativa.map((n) => voce(n, 'alternativa'))}
          {gruppi.orfana.length > 0 && (
            <li className="gruppo-note">
              <span>Senza richiamo nel testo</span>
              {gruppi.orfana.length > 1 && (
                <button className="elimina-nota" onClick={() => elimina(new Set(gruppi.orfana.map((n) => n.etichetta)))}>
                  Elimina tutte
                </button>
              )}
            </li>
          )}
          {gruppi.orfana.map((n) => voce(n, 'orfana'))}
        </ol>
      )}
      <p className="aiuto-indice">Ctrl+Alt+F aggiunge una nota dove scrivi · Esc torna al testo · in esportazione diventano note di chiusura</p>
    </aside>
  );
}

/** Il testo di una nota: si scrive qui, e il campo cresce con il testo. */
function CampoNota({ testo, scrivi, esci, etichetta }: { testo: string; scrivi: (t: string) => void; esci: () => void; etichetta: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const cresci = () => {
    const t = ref.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  };
  // Non si tocca il campo mentre ci si scrive: il cursore non deve saltare.
  useLayoutEffect(() => {
    const t = ref.current;
    if (t && document.activeElement !== t && t.value !== testo) t.value = testo;
    cresci();
  }, [testo]);
  return (
    <textarea
      ref={ref}
      defaultValue={testo}
      rows={1}
      spellCheck
      aria-label={etichetta}
      placeholder="Scrivi la nota…"
      onInput={(e) => {
        cresci();
        scrivi(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          esci();
        }
      }}
    />
  );
}
