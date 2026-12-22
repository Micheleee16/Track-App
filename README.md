# Track-App

Le app (PWA) delle dashboard di Tracker, pubblicate con GitHub Pages: <https://micheleee16.github.io/Track-App/>.

Questo repository è **pubblico** e contiene **solo il guscio** delle app: HTML, stile, script e icone. **Nessun dato.** I dati e le dashboard stanno nel repository privato `Micheleee16/Track`. All'apertura ogni app chiede un token di GitHub (fine-grained, solo lettura, solo `Track`), scarica da lì la dashboard già generata (`<progetto>/dashboard.html`) e la mostra; l'ultima copia resta sul dispositivo, così l'app si apre subito e anche offline.

## Le app

| App | Indirizzo |
|---|---|
| MacroTrack | <https://micheleee16.github.io/Track-App/macrotrack/> |
| CarTrack | <https://micheleee16.github.io/Track-App/cartrack/> |
| GymTrack | <https://micheleee16.github.io/Track-App/gymtrack/> |
| Entrate e Uscite | <https://micheleee16.github.io/Track-App/budgettrack/> |
| PayTrack | <https://micheleee16.github.io/Track-App/paytrack/> |
| Matrimonio | <https://micheleee16.github.io/Track-App/weddingtrack/> |
| Patrimonio | <https://micheleee16.github.io/Track-App/patrimoniotrack/> |
| Casa | <https://micheleee16.github.io/Track-App/casatrack/> |
| Film e Serie | <https://micheleee16.github.io/Track-App/cinetrack/> |
| Ricorrenze | <https://micheleee16.github.io/Track-App/ricorrenzetrack/> |
| Track (il cruscotto di tutte le app) | <https://micheleee16.github.io/Track-App/cruscottotrack/> |

Sull'iPhone: apri l'indirizzo in Safari → Condividi → «Aggiungi alla schermata Home». Lo stesso token va bene per tutte le app.

## Struttura

```
Track-App/
├── comune/                 i file comuni a tutte le app (una sola copia)
│   ├── avvio.js            schermata d'accesso, download della dashboard, copia offline, tira per aggiornare
│   ├── avvio.css           stile della schermata d'accesso e del tira per aggiornare
│   ├── sw.js               service worker: guscio in cache, versioni nuove subito, immagini private
│   └── lg.css              copia del kit grafico delle dashboard (Track/kit/lg.css), generata
├── <app>/                  una cartella per app, GENERATA da strumenti/costruisci.py
│   ├── index.html          la schermata d'accesso (nessun dato)
│   ├── sw.js               configurazione e versione dell'app, poi carica ../comune/sw.js
│   ├── manifest.webmanifest
│   └── icone               icona.svg, icona-192.png, icona-512.png, icona-maskable-512.png, apple-touch-icon.png (icone.txt: impronta)
├── index.html              l'elenco delle app, GENERATO
├── app.json                nome, colori, icona di ogni app (si modifica a mano)
├── strumenti/
│   ├── costruisci.py       costruisce le cartelle delle app e l'indice
│   └── prova.js            prova automatica in Chromium (con una dashboard finta)
├── CLAUDE.md               istruzioni per Claude
└── .github/workflows/controlla.yml   a ogni push: le cartelle generate sono aggiornate e senza dati
```

Si modificano a mano solo `comune/avvio.js`, `comune/avvio.css`, `comune/sw.js`, `app.json` e gli strumenti. Tutto il resto si genera.

## Cambiare qualcosa

1. Modifica `comune/…` o `app.json`.
2. Ricostruisci, dalla radice di questo repository (con il repository `Track` accanto, in `../Track`, per aggiornare `comune/lg.css` e per il controllo completo dei dati):
   ```bash
   python3 strumenti/costruisci.py tutti
   ```
   Ogni app riceve una versione nuova (l'impronta dei suoi file, comuni compresi) nel suo `sw.js`.
3. Prova (serve Node con Playwright):
   ```bash
   node strumenti/prova.js gymtrack
   ```
4. Commit e push su `main`. GitHub Pages pubblica in un minuto circa; i telefoni passano alla versione nuova al prossimo «tira per aggiornare» o quando si torna nell'app.

## Come funziona, in breve

- **Accesso**: il token si incolla una volta e resta sul dispositivo (localStorage, più una copia per il service worker). «Scollega questo dispositivo», in fondo alla pagina, cancella token, copia e immagini.
- **Dati**: l'app chiede `<progetto>/dashboard.html` all'API di GitHub e la scrive nel documento; poi aggiunge in fondo il suo piè di pagina e il «tira per aggiornare».
- **Aggiornare**: tirando giù la pagina dall'alto (come in Instagram) si riscarica la dashboard; se è cambiata, la pagina si aggiorna sul posto. All'apertura, ogni volta che si torna nell'app (o, sul computer, nella finestra) e ogni 5 minuti a pagina aperta il controllo parte da solo. Se ci sono dati nuovi e la pagina non la si sta usando, si aggiorna da sola, restando nella scheda in cui si era. Se invece la si sta usando (scesa a metà, un foglio aperto, un dito sullo schermo), compare al centro il riquadro «Ci sono dati nuovi», con la pagina dietro sfocata e ferma, «Aggiorna dati» e una X per chiuderlo senza aggiornare (voluto dall'utente il 21/12/2026). Tirando giù la pagina il riquadro non compare: si aggiorna direttamente. In fondo alla pagina c'è anche «Aggiorna ora».
- **Versioni nuove dell'app**: il service worker nuovo si installa e si attiva subito; la pagina passa alla versione nuova senza ricaricare (subito se è appena aperta, altrimenti al prossimo tiro o ritorno nell'app).
- **Immagini private** (le locandine di Film e Serie): il service worker le scarica dal repository privato con il token e le tiene in cache.
- **Nessun dato qui**: `costruisci.py` si ferma se trova un CSV o, con `../Track` accanto, un pezzo delle ultime righe dei dati nei file del sito.
