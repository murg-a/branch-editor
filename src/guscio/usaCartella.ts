// Guscio · la cartella del documento aperto
// Mette d'accordo chi conosce le cartelle e chi tiene le immagini: un file aperto da solo non dice
// dove sta, quindi si guarda se è dentro una cartella già scelta (la Libreria, o quella indicata
// una volta). Quando la cartella c'è, le immagini si leggono da lì e, a ogni salvataggio, quelle
// nuove si scrivono accanto al file.

import { useRef, useState, type MutableRefObject } from 'react';
import type { Nucleo } from '../nucleo/comandi';
import { conPercorsi, immaginiDelDocumento } from '../motori/traduttore-md';
import type { Posto } from '../servizi/archivio';
import * as cartelle from '../servizi/cartelle';
import * as immagini from '../servizi/immagini';

interface Serve {
  nucleo: Nucleo;
  posto: MutableRefObject<Posto | null>;
  avvisa: (m: string) => void;
  /** Riscrive subito il file (dopo che un'immagine ha dovuto cambiare nome). */
  riscrivi: () => Promise<void>;
}

/** Dopo un salvataggio restano immagini solo nel browser: si chiede dove metterle. */
export interface Domanda {
  nome: string;
  quante: number;
}

export function usaCartella({ nucleo, posto, avvisa, riscrivi }: Serve) {
  const dove = useRef<cartelle.DoveSta | null>(null);
  const [domanda, setDomanda] = useState<Domanda | null>(null);
  const nonOra = useRef(false);
  const usate = () => immaginiDelDocumento(nucleo.leggi());

  const collega = (d: cartelle.DoveSta) =>
    immagini.collega({ leggi: (x) => cartelle.leggi(d, x), scrivi: (x, dati) => cartelle.scrivi(d, x, dati) });

  /** Cerca la cartella del file aperto adesso e, se si può leggere, la collega. */
  const cerca = async (chiedi: boolean): Promise<boolean> => {
    const p = posto.current;
    if (!p?.maniglia) return false;
    const d = await cartelle.trova(p.maniglia);
    if (posto.current !== p) return false;
    dove.current = d;
    if (!d || !(await cartelle.permesso(d.cartella, chiedi)) || posto.current !== p) return false;
    collega(d);
    return true;
  };

  /** Si è aperto un documento (le immagini ripartono da zero in immagini.apri). */
  const aperto = () => {
    dove.current = null;
    nonOra.current = false;
    setDomanda(null);
    void cerca(false);
  };

  /** Prima di salvare con Ctrl+S: se la cartella è nota ma chiusa, il permesso sulla cartella vale anche per il file. */
  const prepara = async () => {
    if (dove.current && !immagini.conCartella() && (await cartelle.permesso(dove.current.cartella, true))) collega(dove.current);
  };

  const scrivi = async (aMano: boolean): Promise<void> => {
    const p = posto.current;
    const nuove = await immagini.daScrivere(usate(), aMano);
    if (!nuove.length) return;
    const { fallite, cambiate } = await immagini.scriviNellaCartella(nuove);
    if (fallite) avvisa(fallite === 1 ? 'Un’immagine non si è potuta scrivere accanto al file: resta nella copia del browser.' : `${fallite} immagini non si sono potute scrivere accanto al file: restano nella copia del browser.`);
    if (cambiate.size && posto.current === p) {
      // Nella cartella c'era già un altro file con lo stesso nome: il testo segue il nome nuovo.
      nucleo.esegui({ nome: 'RipristinaVersione', documento: conPercorsi(nucleo.leggi(), cambiate) }, 'immagini');
      await riscrivi();
    }
  };

  /** Dopo un salvataggio sul file: le immagini nuove vanno accanto. A mano = si può anche chiedere dove. */
  const dopoSalva = async (aMano: boolean) => {
    const p = posto.current;
    if (!p?.maniglia) return;
    if (!immagini.conCartella() && !(await cerca(false))) {
      if (!aMano || nonOra.current || !cartelle.disponibile()) return;
      const quante = (await immagini.daScrivere(usate())).length;
      if (quante && posto.current === p) setDomanda({ nome: p.nome, quante });
      return;
    }
    setDomanda(null);
    await scrivi(aMano);
  };

  /** Dopo «Salva con nome»: il file può stare in un'altra cartella, e le immagini lo seguono. */
  const spostato = async () => {
    await immagini.raccogli(usate());
    dove.current = null;
    immagini.collega(null);
  };

  /** La persona indica la cartella del documento (dopo un clic). */
  const scegli = async (): Promise<void> => {
    const p = posto.current;
    if (!p?.maniglia) return;
    // La cartella è già nota: basta riaprirla.
    if (dove.current && (await cartelle.permesso(dove.current.cartella, true))) collega(dove.current);
    else {
      let c: cartelle.Cartella | null;
      try {
        c = await cartelle.scegli(false, p.maniglia);
      } catch {
        return avvisa('Il browser non permette di aprire questa cartella: prova con una sottocartella di Documenti.');
      }
      if (!c || posto.current !== p) return;
      const d = await cartelle.trova(p.maniglia);
      if (!d || d.cartella.id !== c.id && !(await cartelle.permesso(d.cartella, false))) return avvisa(`«${p.nome}» non è nella cartella «${c.nome}»: scegli quella dove sta il file.`);
      dove.current = d;
      collega(d);
    }
    setDomanda(null);
    await scrivi(true);
  };

  return {
    domanda,
    nonOra: () => {
      nonOra.current = true;
      setDomanda(null);
    },
    aperto,
    prepara,
    dopoSalva,
    spostato,
    scegli,
    /** La Libreria ha ottenuto il permesso, o ha cambiato cartella: il documento aperto può essere lì. */
    riprova: () => void (immagini.conCartella() || cerca(false)),
  };
}
