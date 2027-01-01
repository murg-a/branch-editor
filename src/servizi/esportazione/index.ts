// Servizi · Esportazione: il documento da esportare (solo il tronco) come pagina da stampare
// in PDF o come file Word e ODT.
export { paginaDaEsportare, type PaginaEsportata } from './pagina';
export { leggiImpostazioni, scriviImpostazioni, leggiDati, scriviDato, PREDEFINITE, predefinite, type Formato, type Impostazioni, type DatiDocumento } from './impostazioni';
export { mdInHtml, esc } from './html';
export type { Segni } from './markdown';
export { componi, type DocumentoComposto } from './composto';
export { inWord } from './word';
export { inOdt } from './odt';
export type { Corredo, Immagine } from './disposizione';
export type { CarattereDocumento } from './caratteri';
export { creaFile, FORMATI } from './file';
export { STILI, stileDa, type StileEsportazione } from '../../motori/temi/esportazione';
