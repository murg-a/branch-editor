// Servizi · Cronologia — differenze fra due sequenze
// Serve due volte: per accoppiare i paragrafi di due versioni e, dentro un paragrafo cambiato,
// per trovare le parole tolte e aggiunte.

/** Oltre questo numero di confronti si passa per i punti fermi (chiavi uniche nelle due parti). */
const TROPPI = 4_000_000;

/** La più lunga sequenza comune: coppie di posizioni [in a, in b], in ordine. */
export function comuni(a: readonly string[], b: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  tratto(a, b, 0, a.length, 0, b.length, out);
  return out;
}

function tratto(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number, out: [number, number][]) {
  while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]);
  const coda: [number, number][] = [];
  while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) coda.push([--a1, --b1]);
  const n = a1 - a0;
  const m = b1 - b0;
  if (n && m) {
    if (n * m <= TROPPI) tabella(a, b, a0, n, b0, m, out);
    else {
      let da = a0;
      let db = b0;
      for (const [i, j] of puntiFermi(a, b, a0, a1, b0, b1)) {
        // Fra due punti fermi si cerca ancora; senza punti fermi ci si accontenta.
        if ((i - da) * (j - db) <= TROPPI) tratto(a, b, da, i, db, j, out);
        out.push([i, j]);
        da = i + 1;
        db = j + 1;
      }
      if ((a1 - da) * (b1 - db) <= TROPPI) tratto(a, b, da, a1, db, b1, out);
    }
  }
  for (let k = coda.length - 1; k >= 0; k--) out.push(coda[k]);
}

function tabella(a: readonly string[], b: readonly string[], a0: number, n: number, b0: number, m: number, out: [number, number][]) {
  const largo = m + 1;
  const t = new Uint16Array((n + 1) * largo);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) t[i * largo + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * largo + j + 1] + 1 : Math.max(t[(i + 1) * largo + j], t[i * largo + j + 1]);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]);
    else if (t[(i + 1) * largo + j] >= t[i * largo + j + 1]) i++;
    else j++;
  }
}

/** Le chiavi che compaiono una volta sola da entrambe le parti, nell'ordine più lungo possibile. */
function puntiFermi(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const uniche = (x: readonly string[], da: number, al: number) => {
    const m = new Map<string, number>();
    for (let k = da; k < al; k++) m.set(x[k], m.has(x[k]) ? -1 : k);
    return m;
  };
  const inB = uniche(b, b0, b1);
  const coppie: [number, number][] = [];
  for (const [k, i] of uniche(a, a0, a1)) {
    const j = inB.get(k) ?? -1;
    if (i >= 0 && j >= 0) coppie.push([i, j]);
  }
  coppie.sort((x, y) => x[0] - y[0]);
  // Sottosequenza crescente più lunga nelle posizioni di b.
  const pile: number[] = [];
  const sotto: number[] = new Array(coppie.length).fill(-1);
  coppie.forEach(([, j], k) => {
    let lo = 0;
    let hi = pile.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (coppie[pile[mid]][1] < j) lo = mid + 1;
      else hi = mid;
    }
    sotto[k] = lo ? pile[lo - 1] : -1;
    pile[lo] = k;
  });
  const out: [number, number][] = [];
  for (let k = pile.length ? pile[pile.length - 1] : -1; k >= 0; k = sotto[k]) out.push(coppie[k]);
  return out.reverse();
}
