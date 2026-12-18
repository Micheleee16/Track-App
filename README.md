# Track App

Le app (PWA) delle dashboard di Tracker, pubblicate con GitHub Pages.

Questo repository contiene **solo il guscio** delle pagine: HTML, stile, script e icone. **Nessun dato.** All'apertura ogni app chiede un token di GitHub (fine-grained, solo lettura), scarica i dati dal repository privato e li mostra sul dispositivo.

I file si generano da Tracker con `python3 template/pwa/costruisci.py <progetto> --out <questa cartella>`: non si modificano a mano.
