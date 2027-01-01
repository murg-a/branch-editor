// Motori · Temi — stili di esportazione
// I quattro stili decisi con Andre il 1 gennaio 2027 (thread «Progettare i quattro stili di
// esportazione»; valori in fase-2/stili-esportazione/valori.md). Il CSS è quello dei campioni
// PDF approvati, scritto per la pagina che prepara servizi/esportazione:
//   header.front (.au autore, .ti titolo, .st sottotitolo, .da data, .ab sommario)
//   section.ab (riassunto) · nav (indice) · main (testo, poi section.bib e section.note)
//   h1/h2 con span.num · cite (citazione) · a.n (richiamo di nota) · figure.fig / figure.tab
// Attenzione: l'impaginatore (Paged.js) non capisce :is() e :where(); selettori per esteso.
// E non porta nelle pagine il padding di body: i rientri vanno sui blocchi (main, nav…).

export type IdStile = 'accademico' | 'rapporto' | 'articolo' | 'narrativa';

export interface StileEsportazione {
  id: IdStile;
  nome: string;
  descrizione: string;
  /** Come si apre il documento. */
  apertura: 'frontespizio' | 'copertina' | 'testata' | 'semplice';
  /** Titolo del riassunto fuori dall'apertura (null: il riassunto sta nell'apertura). */
  nomeRiassunto: string | null;
  /** Le scelte che lo stile propone quando lo si sceglie. */
  predefinite: { frontespizio: boolean; indice: boolean; numeri: boolean };
  /** Il CSS; {{TITOLO}} diventa il titolo del documento (per testatine e piedi). */
  css: string;
}

/** L'unico colore degli stili (Rapporto): copertina, numeri dei capitoli, punti degli elenchi. */
export const ROSSO = '#b3332b';

// Comune a tutti (base.css dei campioni, più quello che i campioni non mostrano: elenchi
// numerati, codice, linee, immagini mancanti, sfondi anche in stampa).
const BASE = `*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{hyphens:auto;font-kerning:normal;color:#1b1d20;font-variant-ligatures:common-ligatures}
p{orphans:2;widows:2}h1,h2,h3,h4,h5,h6{break-after:avoid;hyphens:none;font-weight:inherit}
figure,blockquote{break-inside:avoid}cite{font-style:normal}a{color:inherit;text-decoration:none}
a.n{font-size:.68em;vertical-align:baseline;position:relative;top:-.42em;line-height:0}
table{border-collapse:collapse;width:100%}th{text-align:left}.d{text-align:right;font-variant-numeric:tabular-nums lining-nums}td,th{hyphens:none}
nav p{display:flex;align-items:baseline}nav p i{flex:1}nav p b{font-weight:inherit;font-variant-numeric:tabular-nums lining-nums}
nav p b a::after{content:target-counter(attr(href), page)}
li{break-inside:avoid}
/* Paged.js giustifica l'ultima riga di un elemento spezzato fra due pagine; se lo spezzato è un
   contenitore (main, section…) la regola passava a tutto quello che c'è dentro e allargava
   le ultime righe, i titoli e il codice. Vale solo per il capoverso spezzato. */
html body [data-align-last-split-element]{text-align-last:auto}
html body p[data-align-last-split-element='justify'],html body li[data-align-last-split-element='justify']{text-align-last:justify}
ol{margin:9pt 0 9pt 6mm;padding-left:5mm}ol li{padding-left:1mm}ol li::before{content:none!important}
pre{font:8pt/12pt 'Martian Mono',monospace;white-space:pre-wrap;margin:9pt 0;padding-left:4mm;border-left:.6pt solid #b9bcc2;break-inside:avoid;text-align:left;hyphens:none}
code{font-family:'Martian Mono',monospace;font-size:.78em}pre code{font-size:1em}
hr{border:0;margin:12pt 0;text-align:center}hr::after{content:'* * *'}
figure img{display:block;max-width:100%;max-height:120mm;margin:0 auto}
.manca-immagine{display:block;padding:14mm 4mm;border:.6pt dashed #999;font:8pt 'Schibsted Grotesk';color:#5c616a;text-align:center}
`;

const ACCADEMICO = `@page{size:A4;margin:28mm 30mm 30mm 30mm;@bottom-center{content:counter(page);font:10.5pt 'EB Garamond'}}
@page front{@bottom-center{content:none}}
body{font:12pt/18pt 'EB Garamond';text-align:justify}
.front{page:front;height:238mm;display:flex;flex-direction:column;align-items:center;text-align:center;hyphens:none}
.front .au{font-size:14pt;margin-top:8mm}.front .ti{font-size:28pt;line-height:34pt;margin-top:62mm}.front .st{font-size:16pt;line-height:22pt;font-style:italic;margin-top:4mm}.front .da{margin-top:auto}
.ab p{font-size:11pt;line-height:16pt}
.x{font-size:15pt;line-height:20pt;text-align:left;margin-bottom:9pt}
nav{margin-top:36pt}nav p{line-height:20pt;text-align:left}nav .num{width:9mm}nav .t2{padding-left:9mm}nav .t2 .num{width:11mm}nav p i{border-bottom:1px dotted #888;margin:0 2mm}
main{break-before:page}
main h1:not(.x){font-size:17pt;line-height:22pt;margin:30pt 0 10pt;text-align:left}main h1:first-child{margin-top:0!important}
main h2{font-size:13.5pt;line-height:18pt;font-style:italic;margin:20pt 0 6pt;text-align:left}
main h3,main h4,main h5,main h6{font-size:12pt;line-height:18pt;font-style:italic;margin:14pt 0 2pt;text-align:left}
h1 .num{margin-right:5mm}h2 .num{margin-right:4mm;font-style:normal}
main>p+p{text-indent:6mm}
ul{margin:9pt 0 9pt 6mm;list-style:none}ul li{position:relative;padding-left:5mm}ul li::before{content:'–';position:absolute;left:0}
blockquote{margin:12pt 9mm;font-size:11pt;line-height:16pt}
figure{margin:20pt 0}figcaption{font-size:10.5pt;line-height:14pt;text-align:left}figcaption b{font-weight:400;font-style:italic}
.tab figcaption{margin-bottom:6pt}.fig figcaption{text-align:center;margin-top:8pt}
table{font-size:10.5pt;line-height:14pt;border-top:.9pt solid;border-bottom:.9pt solid}th{font-weight:400;font-style:italic;border-bottom:.45pt solid}td,th{padding:3pt 2mm}td:first-child,th:first-child{padding-left:0}.d{padding-right:7mm}
.bib,.note{font-size:10.5pt;line-height:14.5pt;margin-top:32pt;text-align:left}.bib p{padding-left:8mm;text-indent:-8mm;margin-bottom:5pt}.note p{padding-left:8mm;margin-bottom:5pt;text-indent:-8mm}.note b{font-weight:400;display:inline-block;width:8mm;text-indent:0}.note p:not([id]){text-indent:0}
`;

const RAPPORTO = `@page{size:A4;margin:28mm 25mm 26mm 25mm;@top-left{content:'{{TITOLO}}';font:8pt 'Schibsted Grotesk';color:#5c616a;white-space:nowrap;vertical-align:top;padding-top:13mm}@bottom-right{content:counter(page);font:600 8.5pt 'Schibsted Grotesk'}}
@page front{margin:0;@top-left{content:none}@bottom-right{content:none}}
body{font:9.8pt/15pt 'Schibsted Grotesk';text-align:left;hyphens:manual}
main,nav,.ab{padding-left:37mm}
.front{page:front;height:296mm;padding:25mm;position:relative;background:linear-gradient(${ROSSO} 0 132mm,#fff 0)}
.front .ti{font-weight:700;font-size:46pt;line-height:47pt;letter-spacing:-.022em;width:150mm;color:#fff}.front .st{font-size:18pt;line-height:24pt;margin-top:8mm;color:#fff}.front .da{position:absolute;bottom:25mm;left:62mm;font-size:11pt;line-height:16pt}
.x{font-weight:600;font-size:18pt;line-height:22pt;margin-bottom:10pt;letter-spacing:-.01em}
.ab p{font-size:13pt;line-height:20pt}.ab{margin-bottom:16mm}
nav p{line-height:22pt;border-top:.4pt solid #c9ccd1}nav .t1{font-weight:600}nav .num{width:12mm}nav .t2 .num{width:12mm}
main{break-before:page}main p{margin-bottom:8pt}
main h1:not(.x){font-weight:700;font-size:20pt;line-height:24pt;letter-spacing:-.012em;margin:34pt 0 10pt;position:relative;border-top:1.2pt solid;padding-top:7pt;margin-left:-37mm;padding-left:37mm}main h1:first-child{margin-top:0!important}
main h2{font-weight:600;font-size:12pt;line-height:16pt;margin:18pt 0 5pt;position:relative}
main h3,main h4,main h5,main h6{font-weight:600;font-size:9.8pt;line-height:15pt;margin:12pt 0 2pt}
h1 .num{position:absolute;left:0;color:${ROSSO}}h2 .num{position:absolute;left:-37mm;font-weight:400}
ul{list-style:none;margin:0 0 9pt}ul li{padding-left:5mm;position:relative;margin-bottom:4pt}ul li::before{content:'';position:absolute;left:0;top:6pt;width:4.5pt;height:4.5pt;background:${ROSSO}}
ol{margin:0 0 9pt 5mm;padding-left:0}ol li{margin-bottom:4pt}ol li::marker{color:${ROSSO};font-weight:600}
blockquote{margin:16pt 0 16pt;font-size:13pt;line-height:19.5pt;font-weight:500}blockquote cite{display:block;font-size:8.8pt;font-weight:400;color:#5c616a;margin-top:3pt}
figure{margin:18pt 0}figcaption{font-size:8.5pt;line-height:12pt;color:#41454c}figcaption b{font-weight:600;color:#1b1d20}
.tab{margin-left:-37mm}.tab figcaption{margin-bottom:5pt}.fig figcaption{margin-top:7pt}
table{font-size:9pt;line-height:13pt}th{font-weight:600;border-bottom:1.2pt solid}td{border-bottom:.4pt solid #c9ccd1}td,th{padding:4.5pt 3mm 4.5pt 0}.d{padding-right:12mm}
.bib,.note{font-size:8.6pt;line-height:12.5pt;margin-top:30pt}.bib .x,.note .x{font-size:14pt;margin-bottom:8pt}.bib p,.note p{margin-bottom:5pt}.note p{position:relative}.note b{position:absolute;left:-9mm;font-weight:600}
`;

const ARTICOLO = `@page{size:A4;margin:26mm 34mm 28mm 34mm;@bottom-left{content:'{{TITOLO}}';font:italic 10pt 'EB Garamond';white-space:nowrap;padding-left:12mm}@bottom-right{content:counter(page);font:10pt 'EB Garamond';padding-right:12mm}}
@page:first{margin-top:34mm;@bottom-left{content:none}}
body{font:11.5pt/16pt 'EB Garamond';text-align:left;hyphens:manual}
.front,main,nav{padding:0 12mm}
.front{margin-bottom:26pt}
.front .ti{font-weight:500;font-size:40pt;line-height:42pt;letter-spacing:-.015em;margin-right:-10mm}.front .ab{font-size:15pt;line-height:21pt;margin-top:14pt;color:#41454c}
.front .au{font:600 9.5pt/14pt 'Schibsted Grotesk';margin-top:16pt;padding-top:8pt;border-top:.6pt solid}.front .au span{font-weight:400;color:#5c616a;margin-left:3mm}
.x{font:700 14pt/18pt 'Schibsted Grotesk';margin-bottom:8pt}
nav{margin-bottom:20pt}nav p{line-height:18pt;font-size:10pt}nav .num{width:9mm}nav .t2{padding-left:9mm}nav p i{border-bottom:1px dotted #888;margin:0 2mm}
main p{margin-bottom:9pt}
main h1{font:700 14pt/18pt 'Schibsted Grotesk';letter-spacing:-.005em;margin:24pt 0 6pt}main h1:first-child{margin-top:0}
main h2{font:600 10.5pt/15pt 'Schibsted Grotesk';margin:16pt 0 3pt}
main h3,main h4,main h5,main h6{font:600 9.5pt/14pt 'Schibsted Grotesk';margin:12pt 0 2pt}
h1 .num,h2 .num{margin-right:3mm}
ul{list-style:none;margin:0 0 10pt}ul li{padding-left:5mm;position:relative;margin-bottom:3pt}ul li::before{content:'•';position:absolute;left:0}
ol{margin:0 0 10pt 5mm;padding-left:0}ol li{margin-bottom:3pt}
blockquote{margin:18pt -12mm 18pt;font-size:19pt;line-height:25pt;font-style:italic}blockquote cite{display:block;font:400 8.8pt/14pt 'Schibsted Grotesk';color:#5c616a;margin-top:6pt}
figure{margin:20pt 0}figcaption{font:400 8.5pt/12pt 'Schibsted Grotesk';color:#41454c}figcaption b{font-weight:600;color:#1b1d20}
.tab figcaption{margin-bottom:6pt}.fig figcaption{margin-top:8pt}
table{font:400 8.8pt/13pt 'Schibsted Grotesk'}th{font-weight:600}tr{border-bottom:.4pt solid #b9bcc2}td,th{padding:4pt 2mm 4pt 0}.d{padding-right:7mm}
.bib,.note{font-size:10.5pt;line-height:14.5pt;margin-top:26pt}.bib p,.note p{margin-bottom:4pt}.bib p{padding-left:5mm;text-indent:-5mm}.note p{position:relative;padding-left:5mm}.note b{position:absolute;left:0;font-weight:400}.bib .x,.note .x{font-size:10.5pt!important}
`;

const NARRATIVA = `@page{size:A5;margin:18mm 17mm 22mm 19mm;@bottom-center{content:counter(page);font:10pt 'EB Garamond';padding-bottom:4mm}}
@page front{@bottom-center{content:none}}
body{font:11pt/14.5pt 'EB Garamond';text-align:justify}
.front{page:front;height:169mm;text-align:center;hyphens:none;display:flex;flex-direction:column}
.front .au{font-size:13pt}.front .ti{font-size:27pt;line-height:31pt;margin-top:38mm}.front .st{font-size:14pt;font-style:italic;margin-top:5mm}.front .da{margin-top:auto;font-size:10pt}
.x{font-size:14pt;line-height:18pt;text-align:center;margin-bottom:9pt}
.ab{break-before:page}.ab p{font-style:italic}
nav{break-before:page}nav p{line-height:18pt;text-align:left}nav .num{width:8mm}nav .t2{padding-left:8mm}nav p i{border-bottom:1px dotted #888;margin:0 2mm}
main h1{break-before:page;text-align:center;font-size:20pt;line-height:24pt;padding-top:25mm}
main h2{text-align:center;font-style:italic;font-size:12pt;line-height:16pt;text-wrap:balance;margin:9mm 8mm 4mm}
main h1 + h2{margin:4mm 8mm 13mm}
main h3,main h4,main h5,main h6{font-style:italic;font-size:11pt;line-height:14.5pt;margin:6mm 0 2mm;text-align:left}
h1 .num,h2 .num{margin-right:3mm}
main h1 + p{margin-top:14mm}main p + p{text-indent:5mm}
.front + main h1:first-child{break-before:page}
main h1:first-child{break-before:auto}
ul{margin:6pt 0 6pt 5mm;list-style:none}ul li{position:relative;padding-left:5mm}ul li::before{content:'–';position:absolute;left:0}
blockquote{margin:9pt 5mm;font-size:10.5pt;line-height:14pt}
figure{margin:14pt 0}figcaption{font-size:9.5pt;line-height:13pt;text-align:center;margin-top:6pt}figcaption b{font-weight:400;font-style:italic}
table{font-size:9.5pt;line-height:13pt;border-top:.9pt solid;border-bottom:.9pt solid}th{font-weight:400;font-style:italic;border-bottom:.45pt solid}td,th{padding:3pt 2mm}td:first-child,th:first-child{padding-left:0}.d{padding-right:5mm}
.tab figcaption{margin-bottom:5pt;text-align:left}
.bib,.note{font-size:10.5pt;line-height:14.5pt;text-align:left;break-before:page}.bib + .note{break-before:auto;margin-top:24pt}
main .bib h1.x,main .note h1.x{break-before:auto;padding-top:0;font-size:14pt;line-height:18pt;margin-bottom:12pt}.bib p{padding-left:8mm;text-indent:-8mm;margin-bottom:5pt}.note p{padding-left:8mm;margin-bottom:5pt;text-indent:-8mm}.note b{font-weight:400;display:inline-block;width:8mm;text-indent:0}.note p:not([id]){text-indent:0}
`;

export const STILI: StileEsportazione[] = [
  {
    id: 'accademico',
    nome: 'Accademico',
    descrizione: 'A4, Garamond 12 giustificato, capitoli numerati, frontespizio e indice. Per tesi e saggi.',
    apertura: 'frontespizio',
    nomeRiassunto: 'Abstract',
    predefinite: { frontespizio: true, indice: true, numeri: true },
    css: ACCADEMICO,
  },
  {
    id: 'rapporto',
    nome: 'Rapporto',
    descrizione: 'A4, Schibsted a bandiera, copertina rossa, numeri dei capitoli nel margine. Per rapporti e relazioni.',
    apertura: 'copertina',
    nomeRiassunto: 'In sintesi',
    predefinite: { frontespizio: true, indice: true, numeri: true },
    css: RAPPORTO,
  },
  {
    id: 'articolo',
    nome: 'Articolo',
    descrizione: 'A4, Garamond 11,5 a bandiera, titolo grande in cima alla prima pagina, citazioni in evidenza.',
    apertura: 'testata',
    nomeRiassunto: null,
    predefinite: { frontespizio: true, indice: false, numeri: false },
    css: ARTICOLO,
  },
  {
    id: 'narrativa',
    nome: 'Narrativa',
    descrizione: 'A5, Garamond 11 giustificato, ogni capitolo su una pagina nuova. Per racconti e romanzi.',
    apertura: 'semplice',
    nomeRiassunto: null,
    predefinite: { frontespizio: true, indice: false, numeri: false },
    css: NARRATIVA,
  },
];

export function stileDa(id: string | undefined): StileEsportazione {
  return STILI.find((s) => s.id === id) ?? STILI[0];
}

/** Il titolo dentro una stringa CSS ('…'). */
function stringaCss(t: string): string {
  return t.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\n\r]/g, ' ');
}

/** Il CSS di stampa completo di uno stile, per il documento con questo titolo. */
export function cssStile(s: StileEsportazione, titolo: string): string {
  return BASE + s.css.replace(/\{\{TITOLO\}\}/g, stringaCss(titolo));
}
