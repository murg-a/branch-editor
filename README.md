# Branch

Editor di testo in prosa con righe di paragrafi alternativi (tronco e rami), vista Mappa e,
più avanti, grafici e slide. Le regole del progetto sono nella *Specifica tecnica modulare*.

## Fase 1, a pezzi

| Pezzo | Cosa porta | Stato |
|---|---|---|
| 1. Veste grafica e guscio | Caratteri (EB Garamond, Schibsted Grotesk, Martian Mono), tre temi, foglio, testata con menu del documento, barra in basso, Conteggi, Aa Aspetto | fatto |
| 2. Vista Mappa (anticipata) | Tronco sulla fascia del foglio, rami in fila con ‹ › d'accento, zoom 20–120% (100% = testo intero), editor a comparsa, trascinamento, colonna In attesa | fatto |
| 3. Scrittura completa | Barra di formattazione sulla selezione (grassetto, corsivo, barrato, codice, link), titoli, elenchi e citazioni senza segni, markdown digitato, incolla più paragrafi, titoli richiudibili, + fuori dal foglio, ◇ trasformabile, zoom del foglio | fatto |
| 4. File e sicurezza | Salvataggio automatico, copia nel browser, recenti, avviso alla chiusura | fatto |
| 5. Indice e comandi | Pannello Indice (vai, richiudi, trascina un capitolo intero), Struttura § (numeri e segni del markdown), concentrazione, elenco dei comandi Ctrl+K | fatto |
| 6. Rifinitura | Menu del clic destro dentro lo schermo, sfumatura in fondo nel colore del foglio, telefono (‹ › sotto il paragrafo, barra della Mappa che ci sta), monospazio della Struttura | fatto |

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
  nucleo/comandi        i comandi (per ora 21, con SpostaCapitolo) + annulla/ripeti illimitato
  nucleo/calcoli        conteggi del solo tronco, titolo del documento, numeri §, indice
  motori/traduttore-md  .md → documento → .md, con le riparazioni
  motori/temi           colori dei tre temi, caratteri, misure svizzere
  servizi/archivio      apri/salva su disco (salvataggio diretto o download)
  viste/testo           un solo editor Tiptap per tutto il documento
  viste/mappa           tronco su una fascia dritta, righe come file di rami, In attesa
  viste/indice          pannello Indice: vai, richiudi, sposta capitoli interi
  guscio                testata, barra in basso, Aspetto, passaggio Testo/Mappa, Ctrl+K, concentrazione
test/
  esempi/  rotti/       i 20 file .md di prova
scripts/                prove automatiche in Chromium e controllo dei confini
```

## Provarla

`npm install && npm run build` crea `dist/index.html`: un solo file che si apre con un doppio
clic, senza server (i caratteri sono dentro il file). Il salvataggio diretto sul file funziona in
Chrome ed Edge; dove manca, "Salva" scarica una copia. Le prove automatiche aprono la pagina con
`#prove` nell'indirizzo, che accende le misure.

### Comandi da tastiera nella vista Testo

- Invio: riga nuova (a metà paragrafo lo divide). Maiusc+Invio: a capo nello stesso paragrafo.
- ⌫ a inizio riga: unisce alla riga sopra (bloccato se la riga ha alternative).
- Alt+← / Alt+→: come i bottoni ‹ › (1ª volta anteprima, 2ª volta al centro).
- Alt+Maiusc+← / →: manda il centro di lato.
- Ctrl+K: elenco di tutti i comandi, da cercare scrivendo (anche i capitoli, per andarci).
- Ctrl+\\: pannello Indice. Sull'Indice: trascina un titolo per spostare il capitolo intero,
  oppure Alt+↑ / Alt+↓; ← → richiudono e riaprono.
- Ctrl+Alt+S: vista Struttura (numeri § e 1.1, segni del markdown visibili; monospazio in Aa).
- Ctrl+Maiusc+F: concentrazione (resta solo il paragrafo dove scrivi); Esc per uscire.
- Ctrl+Z / Ctrl+Maiusc+Z: annulla / ripeti (dal nucleo, valgono anche per la mappa).
- Ctrl+S salva, Ctrl+Maiusc+S salva con nome, Ctrl+O apre. Ctrl+1 Testo, Ctrl+2 Mappa.
