// Servizi · Fonti
// I dati di un DOI, da doi.org (vale per Crossref e DataCite) in formato CSL JSON; se doi.org non
// risponde si prova Crossref direttamente. E la scelta di un file .bib dal computer.

const FORMATO = 'application/vnd.citationstyles.csl+json';

export async function cercaDoi(doi: string): Promise<Record<string, unknown>> {
  const prove = [
    () => fetch('https://doi.org/' + encodeURI(doi), { headers: { Accept: FORMATO } }),
    () => fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}/transform/${FORMATO}`),
  ];
  let ultimo = '';
  for (const prova of prove) {
    try {
      const r = await prova();
      if (r.status === 404) {
        ultimo = 'Questo DOI non esiste (controlla di averlo copiato intero).';
        continue;
      }
      if (!r.ok) {
        ultimo = `doi.org ha risposto con un errore (${r.status}).`;
        continue;
      }
      return (await r.json()) as Record<string, unknown>;
    } catch {
      ultimo = 'Non riesco a raggiungere doi.org: controlla la connessione, oppure aggiungi la fonte a mano.';
    }
  }
  throw new Error(ultimo);
}

/** Fa scegliere un file .bib e ne restituisce il testo (null se si rinuncia). */
export function scegliBib(): Promise<string | null> {
  return new Promise((risolvi) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = '.bib,.bibtex,text/x-bibtex,text/plain';
    let fatto = false;
    i.onchange = async () => {
      fatto = true;
      const f = i.files?.[0];
      risolvi(f ? await f.text() : null);
    };
    // Chiusa la finestra senza scegliere: quando la pagina torna in primo piano.
    window.addEventListener('focus', () => setTimeout(() => !fatto && risolvi(null), 500), { once: true });
    i.click();
  });
}
