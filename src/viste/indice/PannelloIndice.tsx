// Pannello Indice (a sinistra): i titoli del documento in ordine.
// - clic su un titolo: ci si va (nel Testo il cursore va lì, nella Mappa la mappa scorre);
// - triangolo: richiude la sezione (anche nel Testo: è lo stesso stato);
// - trascinare un titolo sposta tutto il suo capitolo (comando SpostaCapitolo, un solo ↶);
//   da tastiera: Alt+↑ / Alt+↓ sul titolo scelto.
// Il pannello si apre sopra la scrivania e non sposta il foglio.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import type { Nucleo } from '../../nucleo/comandi';
import type { Documento, Id } from '../../nucleo/modello';
import { indiceCapitoli, type VoceIndice } from '../../nucleo/calcoli';
import './indice.css';

export interface PropsIndice {
  nucleo: Nucleo;
  avvisa: (m: string) => void;
  /** Titoli chiusi (condivisi con la vista Testo) e un numero che cambia quando cambiano. */
  piegati: Set<Id>;
  giroPieghe: number;
  piega: (id: Id) => void;
  vai: (id: Id) => void;
  /** Il capitolo dove si sta scrivendo. */
  attuale: Id | null;
  /** Mostra i numeri 1. / 1.1 (quando la vista ha § acceso). */
  numeri: boolean;
  chiudi: () => void;
}

type Segno = { id: Id; dove: 'prima' | 'dopo' };
const TIPO_DATI = 'application/x-branch-capitolo';

export function PannelloIndice(p: PropsIndice) {
  const [doc, setDoc] = useState<Documento>(() => p.nucleo.leggi());
  const [preso, setPreso] = useState<Id | null>(null);
  const [segno, setSegno] = useState<Segno | null>(null);
  const daFocalizzare = useRef<Id | null>(null);
  const lista = useRef<HTMLOListElement>(null);

  // Si ridisegna solo quando cambiano i titoli o l'ordine, non a ogni tasto.
  useEffect(() => {
    setDoc(p.nucleo.leggi());
    return p.nucleo.ascolta((a) => {
      if (a.struttura || a.origine === 'apri') return setDoc(a.dopo);
      for (const id of a.cambiati) {
        const e = a.dopo.corpo.find((x) => x.id === id) ?? a.prima.corpo.find((x) => x.id === id);
        if (e?.tipo === 'titolo' || a.prima.corpo.find((x) => x.id === id)?.tipo === 'titolo') return setDoc(a.dopo);
      }
    });
  }, [p.nucleo]);

  const voci = useMemo(() => indiceCapitoli(doc.corpo), [doc.corpo]);

  // Le voci visibili: quelle dentro una sezione chiusa si nascondono.
  const visibili = useMemo(() => {
    const out: VoceIndice[] = [];
    let chiusoLivello = 0;
    for (const v of voci) {
      if (chiusoLivello && v.livello > chiusoLivello) continue;
      chiusoLivello = 0;
      out.push(v);
      if (p.piegati.has(v.id)) chiusoLivello = v.livello;
    }
    return out;
  }, [voci, p.piegati, p.giroPieghe]);

  useEffect(() => {
    const id = daFocalizzare.current;
    if (!id) return;
    daFocalizzare.current = null;
    (lista.current?.querySelector(`[data-voce="${id}"] .voce-indice`) as HTMLElement | null)?.focus();
  });

  /** Gli id del capitolo che comincia con la voce k (lei compresa). */
  const capitolo = (k: number) => {
    const ids = new Set<Id>([voci[k].id]);
    for (let j = k + 1; j < voci.length && voci[j].livello > voci[k].livello; j++) ids.add(voci[j].id);
    return ids;
  };

  const sposta = (titolo: Id, prima: Id | null) => {
    const e = p.nucleo.esegui({ nome: 'SpostaCapitolo', titolo, prima }, 'indice');
    if (!e.ok) p.avvisa(e.motivo);
    else daFocalizzare.current = titolo;
  };

  // ------------------------------------------------------------ trascinamento

  const bersaglio = (s: Segno): Id | null | undefined => {
    // undefined = posto non valido (dentro il capitolo stesso o dove già sta).
    if (!preso) return undefined;
    const k = voci.findIndex((v) => v.id === preso);
    const dentro = capitolo(k);
    let prima: Id | null;
    if (s.dove === 'prima') prima = s.id;
    else {
      const i = visibili.findIndex((v) => v.id === s.id);
      prima = visibili[i + 1]?.id ?? null;
    }
    if (prima !== null && dentro.has(prima)) return undefined;
    // Subito dopo il capitolo stesso = dov'è già.
    const dopoCapitolo = voci.slice(k + 1).find((v) => !dentro.has(v.id))?.id ?? null;
    if (prima === dopoCapitolo) return undefined;
    return prima;
  };

  const sopra = (v: VoceIndice) => (e: DragEvent<HTMLLIElement>) => {
    if (!preso) return;
    const box = e.currentTarget.getBoundingClientRect();
    const s: Segno = { id: v.id, dove: e.clientY - box.top < box.height / 2 ? 'prima' : 'dopo' };
    if (bersaglio(s) === undefined) {
      e.dataTransfer.dropEffect = 'none';
      if (segno) setSegno(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!segno || segno.id !== s.id || segno.dove !== s.dove) setSegno(s);
  };

  const lascia = (e: DragEvent) => {
    e.preventDefault();
    const s = segno;
    const id = preso;
    const prima = s ? bersaglio(s) : undefined;
    setPreso(null);
    setSegno(null);
    if (id && prima !== undefined) sposta(id, prima);
  };

  // ------------------------------------------------------------ tastiera

  const tasto = (v: VoceIndice, k: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = visibili.findIndex((x) => x.id === v.id);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      if (e.key === 'ArrowUp') {
        // Prima del titolo precedente dello stesso livello (o più alto).
        for (let j = k - 1; j >= 0; j--) if (voci[j].livello <= v.livello) return sposta(v.id, voci[j].id);
        return;
      }
      // Dopo il capitolo seguente.
      const dentro = capitolo(k);
      const n = voci.findIndex((x, j) => j > k && !dentro.has(x.id));
      if (n < 0 || voci[n].livello < v.livello) return;
      const dopo = voci.findIndex((x, j) => j > n && x.livello <= voci[n].livello);
      return sposta(v.id, dopo < 0 ? null : voci[dopo].id);
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const altro = visibili[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (altro) (lista.current?.querySelector(`[data-voce="${altro.id}"] .voce-indice`) as HTMLElement | null)?.focus();
    } else if ((e.key === 'ArrowLeft' && !p.piegati.has(v.id) && v.figli) || (e.key === 'ArrowRight' && p.piegati.has(v.id))) {
      e.preventDefault();
      p.piega(v.id);
    } else if (e.key === 'Escape') p.chiudi();
  };

  return (
    <aside className="pannello pannello-indice" aria-label="Indice" onDragOver={(e) => preso && e.preventDefault()} onDrop={lascia}>
      <div className="schede-pannello" role="tablist">
        <button className="scheda-pannello" role="tab" aria-selected="true">
          Indice
        </button>
        <button className="scheda-pannello consiglio consiglio-giu" role="tab" aria-selected="false" disabled data-consiglio="Libreria · arriva con la fase 2">
          Libreria
        </button>
        <button className="chiudi-pannello consiglio consiglio-giu" aria-label="Chiudi l’indice" data-consiglio="Chiudi · Ctrl+\" onClick={p.chiudi}>
          <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M1 1l8 8M9 1l-8 8" />
          </svg>
        </button>
      </div>
      {voci.length === 0 ? (
        <p className="indice-vuoto">
          Ancora nessun titolo. Per farne uno scrivi <kbd>#</kbd> e uno spazio all’inizio di un paragrafo (o Ctrl+Alt+1).
        </p>
      ) : (
        <ol className="lista-indice" ref={lista}>
          {visibili.map((v) => {
            const k = voci.indexOf(v);
            const chiuso = p.piegati.has(v.id);
            return (
              <li
                key={v.id}
                data-voce={v.id}
                className={'riga-indice' + (preso === v.id ? ' preso' : '') + (segno?.id === v.id ? ' segno-' + segno.dove : '')}
                style={{ paddingLeft: 8 + (Math.min(v.livello, 4) - 1) * 16 }}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(TIPO_DATI, v.id);
                  e.dataTransfer.setData('text/plain', v.testo);
                  e.dataTransfer.effectAllowed = 'move';
                  setPreso(v.id);
                }}
                onDragEnd={() => {
                  setPreso(null);
                  setSegno(null);
                }}
                onDragOver={sopra(v)}
              >
                {v.figli ? (
                  <button className={'piega-indice' + (chiuso ? ' chiuso' : '')} aria-label={chiuso ? 'Mostra i sottotitoli' : 'Richiudi la sezione'} aria-expanded={!chiuso} tabIndex={-1} onClick={() => p.piega(v.id)}>
                    <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                      <path d="M2 3l3 4 3-4z" />
                    </svg>
                  </button>
                ) : (
                  <span className="piega-indice" aria-hidden="true" />
                )}
                <button
                  className={'voce-indice livello-' + Math.min(v.livello, 4) + (p.attuale === v.id ? ' attuale' : '')}
                  aria-current={p.attuale === v.id ? 'location' : undefined}
                  title={v.paragrafi === 1 ? '1 paragrafo' : `${v.paragrafi} paragrafi`}
                  onClick={() => p.vai(v.id)}
                  onKeyDown={tasto(v, k)}
                >
                  {p.numeri && <span className="numero-indice">{v.numero}</span>}
                  <span className="testo-indice">{v.testo || 'Titolo vuoto'}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {voci.length > 1 && <p className="aiuto-indice">Trascina un titolo per spostare tutto il capitolo · Alt+↑ ↓</p>}
    </aside>
  );
}
