# Branch – prova tecnica (fase 0)

Questa non è ancora l'app: è l'esperimento che verifica le quattro scelte tecniche che, se
sbagliate, costringerebbero a rifare il nucleo (vedi la *Specifica tecnica modulare*, capitolo
"Cosa verifica la fase 0"). Nessuna veste grafica: lo stile è volutamente provvisorio.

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
  nucleo/comandi        i comandi (per ora 11 dei 37) + annulla/ripeti illimitato
  motori/traduttore-md  .md → documento → .md, con le riparazioni
  servizi/archivio      apri/salva su disco (salvataggio diretto o download)
  viste/testo           un solo editor Tiptap per tutto il documento
  viste/mappa           React Flow: righe come file di schede, tronco dritto
  guscio                barra in basso, passaggio Testo/Mappa
test/
  esempi/  rotti/       i 20 file .md di prova
scripts/                prove automatiche in Chromium e controllo dei confini
```

## Provarla

`npm install && npm run build` crea `dist/index.html`: un solo file che si apre con un doppio
clic, senza server. In Brave il salvataggio diretto richiede `brave://flags/#file-system-access-api`
→ *Enabled*; senza, "Salva" scarica una copia.

### Comandi da tastiera nella vista Testo

- Invio: riga nuova (a metà paragrafo lo divide). Maiusc+Invio: a capo nello stesso paragrafo.
- ⌫ a inizio riga: unisce alla riga sopra (bloccato se la riga ha alternative).
- Alt+← / Alt+→: come i bottoni ‹ › (1ª volta anteprima, 2ª volta al centro).
- Alt+Maiusc+← / →: manda il centro di lato.
- Ctrl+Z / Ctrl+Maiusc+Z: annulla / ripeti (dal nucleo, valgono anche per la mappa).
