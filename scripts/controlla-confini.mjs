// Controllo dei confini tra moduli (specifica: "ogni modulo usa solo gli strati sotto di sé,
// mai quelli sopra e mai un vicino dello stesso strato").
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const STRATI = { nucleo: 1, motori: 2, servizi: 3, viste: 4, guscio: 5 };
// Eccezioni dichiarate: dentro il nucleo i Comandi usano il Modello.
const PERMESSI = new Set(['nucleo/comandi -> nucleo/modello', 'nucleo/calcoli -> nucleo/modello']);
const radice = resolve('src');
const errori = [];

function modulo(file) {
  const r = relative(radice, file).split(/[\\/]/);
  if (!(r[0] in STRATI)) return null;
  return { strato: r[0], nome: r[0] === 'guscio' ? 'guscio' : `${r[0]}/${r[1]}` };
}

function visita(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) visita(p);
    else if (/\.(ts|tsx)$/.test(f)) controlla(p);
  }
}

function controlla(file) {
  const da = modulo(file);
  if (!da) return;
  const testo = readFileSync(file, 'utf8');
  for (const m of testo.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const a = modulo(resolve(dirname(file), m[1]));
    if (!a || a.nome === da.nome) continue;
    const coppia = `${da.nome} -> ${a.nome}`;
    if (PERMESSI.has(coppia)) continue;
    if (STRATI[a.strato] > STRATI[da.strato]) errori.push(`${relative('.', file)}: ${coppia} (strato sopra)`);
    else if (STRATI[a.strato] === STRATI[da.strato]) errori.push(`${relative('.', file)}: ${coppia} (vicino dello stesso strato)`);
  }
}

visita(radice);
if (errori.length) {
  console.error('Confini violati:\n' + errori.join('\n'));
  process.exit(1);
}
console.log('Confini tra moduli: ok');
