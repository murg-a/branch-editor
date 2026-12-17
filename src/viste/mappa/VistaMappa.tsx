// Vista Mappa (versione di prova: la grafica definitiva arriva con il pezzo 4 della fase 1)
// Ogni riga è una fila orizzontale di schede; il tronco è una colonna dritta al centro.
// Clic su una scheda: editor a comparsa. Doppio clic su un'alternativa: va al centro.
// Anche qui si cambia il documento solo con i comandi del nucleo.

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Controls, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './mappa.css';
import type { Nucleo } from '../../nucleo/comandi';
import type { Documento, Elemento, Paragrafo } from '../../nucleo/modello';

const LARGHEZZA = 240;
const PASSO_X = 264;
const ALTEZZA_RIGA = 104;
const ALTEZZA_TITOLO = 64;

interface DatiScheda extends Record<string, unknown> {
  testo: string;
  centro: boolean;
  vuoto?: boolean;
  titolo?: boolean;
  riga: string;
  paragrafo?: string;
}

function estratto(p: Paragrafo): string {
  if (p.titoloScheda) return p.titoloScheda;
  const t = p.testo.replace(/\s+/g, ' ').trim();
  const m = t.match(/^.{1,160}?[.!?](\s|$)/);
  return (m ? m[0] : t.slice(0, 160)) || '(vuoto)';
}

const Scheda = memo(function Scheda({ data }: NodeProps<Node<DatiScheda>>) {
  const cls = ['scheda', data.centro ? 'tronco' : 'ramo', data.vuoto ? 'vuota' : '', data.titolo ? 'titolo-mappa' : ''].join(' ');
  return <div className={cls}>{data.testo}</div>;
});
const tipiNodo = { scheda: Scheda };

/** Le schede di un elemento, ricalcolate solo se l'elemento è cambiato. */
function schedeDi(e: Elemento, y: number): Node<DatiScheda>[] {
  if (e.tipo === 'titolo') {
    return [{ id: e.id, type: 'scheda', position: { x: -60, y }, data: { testo: e.testo.replace(/^#+\s*/, ''), centro: true, titolo: true, riga: e.id }, draggable: false, style: { width: LARGHEZZA + 120 } }];
  }
  const out: Node<DatiScheda>[] = [];
  const n = e.sinistra.length;
  e.sinistra.forEach((p, i) => out.push({ id: p.id, type: 'scheda', position: { x: -(n - i) * PASSO_X, y }, data: { testo: estratto(p), centro: false, riga: e.id, paragrafo: p.id }, draggable: false, style: { width: LARGHEZZA } }));
  out.push(
    e.centro
      ? { id: e.centro.id, type: 'scheda', position: { x: 0, y }, data: { testo: estratto(e.centro), centro: true, riga: e.id, paragrafo: e.centro.id }, draggable: false, style: { width: LARGHEZZA } }
      : { id: e.id + '-vuoto', type: 'scheda', position: { x: 0, y }, data: { testo: 'centro vuoto', centro: true, vuoto: true, riga: e.id }, draggable: false, style: { width: LARGHEZZA } },
  );
  e.destra.forEach((p, i) => out.push({ id: p.id, type: 'scheda', position: { x: (i + 1) * PASSO_X, y }, data: { testo: estratto(p), centro: false, riga: e.id, paragrafo: p.id }, draggable: false, style: { width: LARGHEZZA } }));
  return out;
}

export function VistaMappa({ nucleo, avvisa }: { nucleo: Nucleo; avvisa: (m: string) => void }) {
  const [doc, setDoc] = useState<Documento>(() => nucleo.leggi());
  const [aperta, setAperta] = useState<{ riga: string; paragrafo?: string } | null>(null);
  const cache = useRef(new WeakMap<Elemento, { y: number; schede: Node<DatiScheda>[] }>());

  useEffect(() => {
    setDoc(nucleo.leggi());
    return nucleo.ascolta(() => setDoc(nucleo.leggi()));
  }, [nucleo]);

  const nodi = useMemo(() => {
    const out: Node<DatiScheda>[] = [];
    let y = 0;
    for (const e of doc.corpo) {
      let c = cache.current.get(e);
      if (!c || c.y !== y) {
        c = { y, schede: schedeDi(e, y) };
        cache.current.set(e, c);
      }
      out.push(...c.schede);
      y += e.tipo === 'titolo' ? ALTEZZA_TITOLO : ALTEZZA_RIGA;
    }
    return out;
  }, [doc]);

  const conteggio = nodi.filter((n) => !n.data.titolo).length;

  return (
    <div className="mappa">
      <div className="mappa-info">{conteggio} schede · clic per modificare · doppio clic su un’alternativa per portarla al centro</div>
      <ReactFlow
        nodes={nodi}
        edges={[]}
        nodeTypes={tipiNodo}
        onlyRenderVisibleElements
        nodesDraggable={false}
        nodesConnectable={false}
        minZoom={0.25}
        maxZoom={1.25}
        defaultViewport={{ x: 600, y: 40, zoom: 0.75 }}
        panOnScroll
        onNodeClick={(_, n) => setAperta({ riga: n.data.riga, paragrafo: n.data.paragrafo })}
        onNodeDoubleClick={(_, n) => {
          if (!n.data.centro && n.data.paragrafo) {
            const e = nucleo.esegui({ nome: 'PortaAlCentro', riga: n.data.riga, paragrafo: n.data.paragrafo }, 'mappa');
            if (!e.ok) avvisa(e.motivo);
            setAperta(null);
          }
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Controls showInteractive={false} position="top-right" />
      </ReactFlow>
      {aperta && <EditorComparsa nucleo={nucleo} doc={doc} {...aperta} chiudi={() => setAperta(null)} avvisa={avvisa} />}
    </div>
  );
}

function EditorComparsa({ nucleo, doc, riga, paragrafo, chiudi, avvisa }: { nucleo: Nucleo; doc: Documento; riga: string; paragrafo?: string; chiudi: () => void; avvisa: (m: string) => void }) {
  const el = doc.corpo.find((e) => e.id === riga);
  if (!el) return null;
  const centro = el.tipo === 'riga' && el.centro?.id === paragrafo;
  const testo = el.tipo === 'titolo' ? el.testo : paragrafo ? [...el.sinistra, ...(el.centro ? [el.centro] : []), ...el.destra].find((p) => p.id === paragrafo)?.testo ?? '' : '';
  return (
    <div className="comparsa" onKeyDown={(e) => e.key === 'Escape' && chiudi()}>
      <div className="comparsa-testa">
        <span>{el.tipo === 'titolo' ? 'Titolo' : centro ? 'Tronco' : paragrafo ? 'Alternativa' : 'Centro vuoto'}</span>
        {el.tipo === 'riga' && paragrafo && !centro && (
          <button
            onClick={() => {
              const e = nucleo.esegui({ nome: 'PortaAlCentro', riga, paragrafo }, 'mappa');
              if (!e.ok) avvisa(e.motivo);
            }}
          >
            Al centro
          </button>
        )}
        <button onClick={chiudi}>×</button>
      </div>
      <textarea
        autoFocus
        value={testo}
        onChange={(e) => {
          const t = e.target.value.replace(/\n{2,}/g, '\n');
          const r =
            el.tipo === 'titolo'
              ? nucleo.esegui({ nome: 'ScriviTitolo', titolo: riga, testo: t }, 'mappa')
              : nucleo.esegui({ nome: 'ScriviTesto', riga, paragrafo: centro ? undefined : paragrafo, testo: t }, 'mappa');
          if (!r.ok) avvisa(r.motivo);
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
            e.preventDefault();
            e.shiftKey ? nucleo.ripeti('mappa') : nucleo.annulla('mappa');
          }
        }}
      />
    </div>
  );
}
