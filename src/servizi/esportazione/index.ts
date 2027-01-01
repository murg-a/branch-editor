// Servizi · Esportazione: il documento da esportare (solo il tronco) come pagina da stampare.
export { paginaDaEsportare, type PaginaEsportata } from './pagina';
export { leggiImpostazioni, scriviImpostazioni, leggiDati, scriviDato, PREDEFINITE, predefinite, type Impostazioni, type DatiDocumento } from './impostazioni';
export { mdInHtml, esc } from './html';
export { STILI, stileDa, type StileEsportazione } from '../../motori/temi/esportazione';
