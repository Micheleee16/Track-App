# Track-App: istruzioni per Claude

Repository **pubblico**: il guscio delle app (PWA) delle dashboard di Tracker, su GitHub Pages (<https://micheleee16.github.io/Track-App/>). I dati, le dashboard e le regole dell'utente stanno nel repository privato `Micheleee16/Track` (leggi il suo `CLAUDE.md`).

## Regola d'oro: nessun dato qui
Mai CSV, pezzi di dashboard, nomi, importi, note, token o altro che venga dai dati dell'utente. Il sito contiene solo codice e icone: anche se qualcuno lo trova, non se ne fa niente (scelta dell'utente). `strumenti/costruisci.py` controlla e si ferma; il workflow `controlla.yml` ripete il controllo a ogni push.

## Come si lavora
- Si lavora e si fa push **solo su `main`**, senza pull request se non richieste. Messaggi di commit in italiano con prefisso `App:`.
- Si modificano a mano solo `comune/avvio.js`, `comune/avvio.css`, `comune/sw.js`, `app.json` e `strumenti/`. Le cartelle delle app, `index.html` e `comune/lg.css` si generano: `python3 strumenti/costruisci.py tutti` dalla radice, con `Track` clonato accanto (`../Track`).
- Prima del commit: `python3 strumenti/costruisci.py tutti`, poi `node strumenti/prova.js <app>` (almeno `gymtrack` e `cinetrack`, che ha le immagini private). Se cambi `comune/sw.js` o il modo in cui le pagine caricano i file, prova anche il passaggio da una versione vecchia: `PRIMA=<cartella con la versione di prima> node strumenti/prova.js gymtrack` (la cartella si ottiene con `git archive HEAD | tar -x -C <cartella>` prima del commit).
- **Ogni app finisce nella schermata con le icone di tutte le app** (regola dell'utente del 22/12/2026): la pagina principale (`index.html`) le elenca da sola da `app.json`, con Track (il cruscotto, `in_testa`) per prima; `costruisci.py` si ferma se un'app di Track non ha la sua voce.
- Un'app nuova: una voce in `app.json` (la chiave è la cartella del progetto in `Track`; colori uguali a `dashboard.css` del progetto), poi ricostruisci. Aggiungi la riga anche alla tabella del `README.md`.
- Il kit grafico delle dashboard si cambia in `Track/kit/`, non qui: `comune/lg.css` ne è solo la copia per la schermata d'accesso.

## Cose da sapere
- I telefoni con l'app già installata hanno in memoria la versione vecchia: `comune/sw.js` serve ancora i vecchi percorsi (`<app>/avvio.js`, `avvio.css`, `lg.css`, usati fino al 19/12/2026) con i file comuni. Non toglierlo finché non si è certi che nessun telefono abbia più quella versione.
- Il «tira per aggiornare» (stile Instagram), i dati nuovi mostrati da soli se la pagina non è in uso, altrimenti il riquadro «Ci sono dati nuovi» (al centro, pagina sfocata e ferma, «Aggiorna dati» o X; voluto dall'utente il 21/12/2026), il cambio di versione senza ricaricare e la copia offline sono in `comune/avvio.js`; i commenti in testa a ogni file spiegano come funzionano.
- Tono diretto, in italiano.
