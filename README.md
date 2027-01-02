# Branch

Editor di testo in prosa con righe di paragrafi alternativi (tronco e rami), vista Mappa e,
più avanti, grafici e slide. Le regole del progetto sono nella *Specifica tecnica modulare*.

## Fase 1, a pezzi

| Pezzo | Cosa porta | Stato |
|---|---|---|
| 1. Veste grafica e guscio | Caratteri (EB Garamond, Schibsted Grotesk, Martian Mono), tre temi, foglio, testata con menu del documento, barra in basso, Conteggi, Aa Aspetto | fatto |
| 2. Vista Mappa (anticipata) | Tronco sulla fascia del foglio, rami in fila con ‹ › d'accento, zoom 40–120% (100% = testo intero), editor a comparsa, trascinamento, colonna In attesa | fatto |
| 3. Scrittura completa | Barra di formattazione sulla selezione (grassetto, corsivo, barrato, codice, link), titoli, elenchi e citazioni senza segni, markdown digitato, incolla più paragrafi, titoli richiudibili, + fuori dal foglio, ◇ trasformabile, zoom del foglio | fatto |
| 4. File e sicurezza | Salvataggio automatico, copia nel browser, recenti, avviso alla chiusura | fatto |
| 5. Indice e comandi | Pannello Indice (vai, richiudi, trascina un capitolo intero), Struttura § (numeri e segni del markdown), concentrazione, elenco dei comandi Ctrl+K | fatto |
| 6. Rifinitura | Menu del clic destro dentro lo schermo, sfumatura in fondo nel colore del foglio, telefono (‹ › sotto il paragrafo, barra della Mappa che ci sta), monospazio della Struttura | fatto |

## Fase 2, a pezzi

| Pezzo | Cosa porta | Stato |
|---|---|---|
| 1. Cerca e sostituisci | Ctrl+F / Ctrl+H; ambiti Testo / Con alternative / Tutto (anche In attesa); maiuscole, parole intere; risultato in un'alternativa = anteprima accanto, centro invariato; Mappa attenua le schede non trovate; «Tutti» in un solo Ctrl+Z (`npm run prova:ricerca`) | fatto |
| 2. Note | Pannello destro (Fonti · Note), Ctrl+Alt+F inserisce una nota, richiami come numeretti, numeri rifatti nell'ordine del testo principale, note delle alternative grigie e nascoste nel file, note senza richiamo da eliminare, ricerca nelle note (`npm run prova:note`) | fatto |
| 3. Fonti e bibliografia | Scheda Fonti (Ctrl+Alt+B), fonti a mano / con il DOI / da un file .bib salvate nell'intestazione del .md, clic per citare, citazioni composte nel foglio (Rossi 2020, p. 12), ×n citazioni, anteprima della bibliografia, citazioni senza fonte segnalate (`npm run prova:fonti`) | fatto |
| 4. Esporta in PDF | Finestra Esporta (Ctrl+Maiusc+E): i quattro stili Accademico, Rapporto, Articolo, Narrativa; dati del documento; apertura, indice con i numeri di pagina, numeri di capitoli e figure; bibliografia citate/tutte/nessuna; anteprima a pagine (Paged.js) che è anche quello che si stampa in PDF; scelte salvate nel file, «Esporta di nuovo» (`npm run prova:esporta`) | fatto |
| 5. Esporta in Word e ODT | Stessa finestra e stessi quattro stili; file da modificare con stili veri (Titolo 1, Corpo del testo, Citazione…), indice, note di chiusura, numeri dei capitoli e didascalie veri, caratteri dentro il file | fatto |
| 6. Cronologia | Pannello Cronologia (Ctrl+Alt+H): una versione a ogni salvataggio, ogni 10 minuti circa e a inizio lavoro; nomi con ★; confronto con il testo di adesso, parola per parola; recupera un paragrafo come alternativa o al suo posto; ripristina tutto. Nel browser, non nel file (`npm run prova:cronologia`) | fatto |
| 7. Libreria e immagini | Immagini come paragrafi (Ctrl+Alt+I, incolla, trascina), con didascalia e alternative, in Testo, Mappa, Cronologia e nei file esportati; file veri in `immagini/` accanto al .md. Scheda Libreria (Ctrl+Maiusc+\\): i documenti di una cartella, con sottocartelle, cerca, nuovo. Pacchetto .zip: documento e immagini in un file solo (`npm run prova:immagini`) | in prova |
| 8. Importa da Word e ODT | | da decidere |

## Fase 0 (prova tecnica, conclusa)

## Le quattro prove

| Prova | Come si verifica | Esito |
|---|---|---|
| 1. Tiptap guidato dal nucleo, con righe orizzontali | `npm run build && npm run prova:editor` (23 controlli in Chromium) | sì |
| 2. Il formato .md regge | `npm test` (20 file: 14 sani con andata e ritorno identica, 6 rotti riparati senza perdere testo) + test dei comandi | sì |
| 3. Salvare su Brave | `npm run prova:salvataggio` (ripiego su download; salvataggio diretto simulato) + prova a mano in Brave | sì in automatico, da confermare a mano in Brave |
| 4. Velocità (200 pagine, 600 schede) | `npm run prova:velocita` | sì |

## Come è fatto il codice

Una cartella per modulo, con i nomi della specifica. Ogni modulo usa solo gli strati sotto di sé
(`npm run confini` lo controlla).

```
src/
  nucleo/modello        documento = pila di titoli e righe; riga = sinistra[] + centro + destra[]
  nucleo/comandi        i comandi (per ora 24, con AggiornaNote e ScriviIntestazione) + annulla/ripeti illimitato e raggruppato
  nucleo/calcoli        conteggi del solo tronco, titolo del documento, numeri §, indice
  motori/traduttore-md  .md → documento → .md, con le riparazioni; testo visibile (senza segni);
                        note: leggere, scrivere, numerare, nascondere quelle delle alternative;
                        intestazione: leggere e cambiare singole chiavi (title, branch: esportazione…)
                        immagini: didascalia e percorso di un paragrafo-immagine
  motori/bibliografia   fonti nell'intestazione (CSL), citazioni Pandoc composte, voci di
                        bibliografia, lettura di .bib e dei dati di un DOI
  motori/temi           colori dei tre temi, caratteri, misure svizzere; i quattro stili di esportazione
                        (CSS per il PDF, stili-documento.ts per Word e ODT)
  servizi/archivio      apri/salva su disco (salvataggio diretto o download)
  servizi/immagini      le immagini del documento aperto: dalla cartella, o dal deposito nel browser
                        (IndexedDB) finché non c'è un file; quelle nuove si scrivono accanto al .md
                        senza mai coprire un file che c'è già
  servizi/cartelle      cartelle del computer scelte dalla persona: permesso, elenco dei documenti,
                        dove sta il file aperto
  servizi/pacchetto     documento e immagini in un .zip, e ritorno
  servizi/ricerca       cerca nel testo, con le alternative o in tutto; prepara le sostituzioni
  servizi/cronologia    versioni passate nel browser (IndexedDB), sfoltitura, confronto fra due
                        versioni, comandi per recuperare un paragrafo
  servizi/fonti         chiede a doi.org i dati di un DOI; sceglie un file .bib
  servizi/esportazione  il documento da esportare (solo il tronco), composto una volta sola
                        (composto.ts) e poi scritto come pagina da stampare (pagina.ts), .docx
                        (word.ts) o .odt (odt.ts); scelte e dati nell'intestazione
  viste/testo           un solo editor Tiptap per tutto il documento
  viste/mappa           tronco su una fascia dritta, righe come file di rami, In attesa
  viste/indice          pannello Indice: vai, richiudi, sposta capitoli interi
  viste/libreria        scheda Libreria: cartelle e documenti, cerca, nuovo, recenti
  viste/cronologia      pannello Cronologia e, al posto del foglio, la versione a confronto
  viste/note            pannello Note: note numerate, delle alternative, senza richiamo
  viste/esportazione    finestra Esporta: scelte a sinistra, anteprima a pagine a destra, stampa in PDF,
                        file Word e ODT
  viste/fonti           scheda Fonti: elenco, aggiungi (a mano, DOI, .bib), modifica, anteprima bibliografia
  guscio                testata, barra in basso, Aspetto, passaggio Testo/Mappa, Ctrl+K, concentrazione,
                        riquadro Cerca e sostituisci (Ctrl+F, Ctrl+H)
test/
  esempi/  rotti/       i 20 file .md di prova
scripts/                prove automatiche in Chromium e controllo dei confini
```

## Provarla

`npm install && npm run build` crea `dist/index.html`: un solo file che si apre con un doppio
clic, senza server (i caratteri sono dentro il file). Il salvataggio diretto sul file funziona in
Chrome ed Edge; dove manca, "Salva" scarica una copia. Le prove automatiche aprono la pagina con
`#prove` nell'indirizzo, che accende le misure.

Sul web: a ogni modifica di `main`, `.github/workflows/pubblica-pages.yml` costruisce l'app e
pubblica `dist` su GitHub Pages (in Settings > Pages la voce Source deve essere "GitHub Actions").

### Comandi da tastiera nella vista Testo

- Invio: riga nuova (a metà paragrafo lo divide). Maiusc+Invio: a capo nello stesso paragrafo.
- ⌫ a inizio riga: unisce alla riga sopra (bloccato se la riga ha alternative).
- Alt+← / Alt+→: come i bottoni ‹ › (1ª volta anteprima, 2ª volta al centro).
- Alt+Maiusc+← / →: manda il centro di lato.
- Ctrl+K: elenco di tutti i comandi, da cercare scrivendo (anche i capitoli, per andarci).
- Ctrl+F: cerca (Invio / Maiusc+Invio o F3 / Maiusc+F3 per andare avanti e indietro, Esc chiude).
  Ctrl+H: cerca e sostituisci (Invio sostituisce quello di adesso, Ctrl+Invio tutti).
- Ctrl+Alt+F: nota nel punto dove scrivi (si scrive nel pannello Note). Ctrl+Alt+N: pannello Note.
  Clic sul numeretto: apre la nota; Esc nella nota torna al testo; ⌫ dopo il numeretto lo cancella.
- Ctrl+Alt+I: immagine sotto il paragrafo dove scrivi. Si può anche incollare o trascinare sul
  foglio; il testo sotto è la didascalia. Invio in fondo alla didascalia: un paragrafo sotto;
  ⌫ nella didascalia vuota toglie l'immagine.
- Ctrl+Alt+H: Cronologia delle versioni.
- Ctrl+Maiusc+E: Esporta (PDF, Word, ODT). Per il PDF, nella finestra di stampa scegliere «Salva come PDF».
- Ctrl+Alt+B: scheda Fonti. Clic su una fonte: la cita dove scrivi (accanto a una citazione la
  allunga: [@a; @b]). Nel foglio la citazione si vede composta, (Rossi 2020, p. 12); clic su di
  essa apre la fonte. Nel file resta [@codice, p. 12].
- Ctrl+Maiusc+\\: scheda Libreria.
- Ctrl+\\: pannello Indice. Sull'Indice: trascina un titolo per spostare il capitolo intero,
  oppure Alt+↑ / Alt+↓; ← → richiudono e riaprono.
- Ctrl+Alt+S: vista Struttura (numeri § e 1.1, segni del markdown visibili; monospazio in Aa).
- Ctrl+Maiusc+F: concentrazione (resta solo il paragrafo dove scrivi); Esc per uscire.
- Ctrl+Z / Ctrl+Maiusc+Z: annulla / ripeti (dal nucleo, valgono anche per la mappa).
- Ctrl+S salva, Ctrl+Maiusc+S salva con nome, Ctrl+O apre. Ctrl+1 Testo, Ctrl+2 Mappa.
