/* Kit comune delle app (PWA) di Tracker: avvio della pagina pubblicata su GitHub Pages (repository Track-App).
   NON si modifica dentro un progetto: copia canonica in template/pwa/, copiata da `python3 template/pwa/costruisci.py`.

   Il sito pubblico contiene solo il guscio, nessun dato. All'apertura:
   1. se il dispositivo non ha il token, mostra la schermata d'accesso (il token si incolla una volta e resta qui);
   2. scarica i CSV dal repository privato con l'API di GitHub (Authorization: Bearer <token>);
   3. calcola i dati della pagina con il calcolo del progetto (es. GymCalcolo.prepara) e li scrive in #dati;
   4. carica lo script della dashboard, che disegna tutto come nella pagina di claude.ai.
   L'ultima copia scaricata resta sul dispositivo (localStorage) per aprire l'app subito e anche offline: alla
   prossima apertura con la rete si scarica di nuovo e, se qualcosa è cambiato, compare «Dati nuovi · Aggiorna».
   Il token e la copia si cancellano con «Scollega questo dispositivo», in fondo alla pagina. */
(function () {
  'use strict';
  var APP = JSON.parse(document.getElementById('app').textContent);
  var CHIAVE_TOKEN = 'trackapp:token';
  var CHIAVE_COPIA = 'trackapp:' + APP.progetto + ':copia';
  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  function leggi(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function scrivi(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function togli(k) { try { localStorage.removeItem(k); } catch (e) { /* niente */ } }
  function el(id) { return document.getElementById(id); }
  function due(n) { return (n < 10 ? '0' : '') + n; }
  function oggi() { var d = new Date(); return d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()); }
  function quando(ms) {
    var d = new Date(ms), ora = due(d.getHours()) + ':' + due(d.getMinutes());
    var giorno = d.toDateString() === new Date().toDateString() ? 'oggi' : d.getDate() + ' ' + MESI[d.getMonth()];
    return giorno + ' alle ' + ora;
  }

  /* ------------------------------------------------------------ service worker (offline e installazione) */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* senza offline */ }); });
  }

  /* ------------------------------------------------------------ GitHub */
  function Errore(tipo, testo) { this.tipo = tipo; this.message = testo; }
  function scarica(token) {
    var nomi = Object.keys(APP.file);
    return Promise.all(nomi.map(function (nome) {
      var f = APP.file[nome];
      var url = 'https://api.github.com/repos/' + APP.repo + '/contents/' + f.percorso.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(APP.ramo);
      return fetch(url, { cache: 'no-store', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw' } })
        .then(function (r) {
          if (r.status === 401) { throw new Error401(); }
          if (r.status === 404) {
            if (f.facoltativo) { return null; }
            throw new Errore('accesso', 'Il token non vede il repository ' + APP.repo + ' (o manca ' + f.percorso + '). Crealo con accesso a quel repository.');
          }
          if (r.status === 403 || r.status === 429) { throw new Errore('limite', 'GitHub ha rifiutato la richiesta (limite o permessi). Riprova tra qualche minuto.'); }
          if (!r.ok) { throw new Errore('rete', 'GitHub ha risposto ' + r.status + '. Riprova più tardi.'); }
          return r.text();
        }, function () { throw new Errore('rete', 'Nessuna connessione con GitHub.'); });
    })).then(function (testi) {
      var out = {};
      nomi.forEach(function (n, i) { out[n] = testi[i]; });
      return out;
    });
  }
  function Error401() { this.tipo = 'token'; this.message = 'Il token non è valido o è scaduto: creane uno nuovo e incollalo qui.'; }

  /* ------------------------------------------------------------ la pagina */
  var disegnata = false;
  function disegna(copia, offline) {
    var calcolo = window[APP.calcolo];
    var dati;
    try { dati = calcolo.prepara(copia.testi, oggi()); } catch (e) {
      mostraAccesso('Non riesco a leggere i dati scaricati (' + (e && e.message) + '). Avvisa Claude: un CSV potrebbe essere rovinato.');
      return;
    }
    el('dati').textContent = JSON.stringify(dati);
    document.documentElement.classList.remove('bloccata');
    var g = el('accesso'); if (g) { g.hidden = true; }
    disegnata = true;
    statoPie = { copia: copia, offline: offline };
    carica(APP.script, 0, function () { pronta = true; pie(statoPie.copia, statoPie.offline); });
  }
  function carica(lista, i, fatto) {
    if (i >= lista.length) { fatto(); return; }
    var s = document.createElement('script');
    s.src = lista[i];
    s.onload = function () { carica(lista, i + 1, fatto); };
    s.onerror = function () { mostraAccesso('Non riesco a caricare la pagina (' + lista[i] + '). Controlla la connessione e riapri l\'app.'); };
    document.body.appendChild(s);
  }
  /* il piè di pagina dice da quando sono i dati: vale l'ultima notizia, anche se arriva prima che la pagina sia pronta */
  var pronta = false, statoPie = null;
  function pie(copia, offline) {
    statoPie = { copia: copia, offline: offline };
    if (!pronta) { return; }
    var g = el('generata');
    if (g) { g.textContent = (offline ? 'Offline: dati scaricati ' : 'Dati scaricati da GitHub ') + quando(copia.quando) + '.'; }
    if (el('scollega')) { return; }
    var p = document.querySelector('.pie');
    if (!p) { return; }
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'scollega'; b.className = 'app-esci';
    b.textContent = 'Scollega questo dispositivo';
    b.addEventListener('click', function () {
      if (!window.confirm('Cancellare da questo dispositivo il token e la copia dei dati? I dati su GitHub restano intatti.')) { return; }
      togli(CHIAVE_TOKEN); togli(CHIAVE_COPIA);
      location.reload();
    });
    p.appendChild(document.createElement('br'));
    p.appendChild(b);
  }
  function avviso(testo, azione) {
    var a = el('app-avviso');
    if (!a) {
      a = document.createElement('div');
      a.id = 'app-avviso'; a.className = 'app-avviso mat'; a.setAttribute('role', 'status');
      document.body.appendChild(a);
    }
    a.innerHTML = '';
    var t = document.createElement('span'); t.textContent = testo; a.appendChild(t);
    if (azione) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = azione.testo;
      b.addEventListener('click', azione.fai); a.appendChild(b);
    }
    a.hidden = false;
  }

  /* ------------------------------------------------------------ schermata d'accesso */
  function mostraAccesso(errore) {
    document.documentElement.classList.add('bloccata');
    var g = el('accesso');
    if (!g) {
      g = document.createElement('section');
      g.id = 'accesso'; g.className = 'accesso';
      g.setAttribute('aria-labelledby', 'acc-h');
      g.innerHTML =
        '<div class="acc card gl">' +
        '<div class="acc-m">' + (document.querySelector('.mark') ? document.querySelector('.mark').outerHTML : '') + '</div>' +
        '<h1 id="acc-h">' + APP.nome + '</h1>' +
        '<p class="acc-s">I dati stanno nel tuo repository privato su GitHub. Questa app li legge con un <b>token</b>: incollalo una volta, resta su questo dispositivo.</p>' +
        '<form id="acc-f" novalidate><label for="acc-t">Token di GitHub</label>' +
        '<input id="acc-t" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required>' +
        '<p class="acc-e" id="acc-e" role="alert"></p>' +
        '<button type="submit" class="acc-b" id="acc-b">Entra</button></form>' +
        '<details class="acc-d"><summary>Come creo il token</summary><ol>' +
        '<li>Su GitHub: Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>' +
        '<li>Repository access: <b>Only select repositories</b> → <b>' + APP.repo.split('/')[1] + '</b>.</li>' +
        '<li>Permissions → Repository permissions → <b>Contents: Read-only</b>. Nient\'altro.</li>' +
        '<li>Scadenza: fino a un anno. Copia il token e incollalo qui.</li></ol>' +
        '<p>Se perdi il telefono, revocalo da GitHub: smette subito di funzionare.</p></details>' +
        '</div>';
      document.body.appendChild(g);
      el('acc-f').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var t = el('acc-t').value.trim();
        if (!t) { el('acc-e').textContent = 'Incolla il token.'; return; }
        prova(t);
      });
    }
    g.hidden = false;
    el('acc-e').textContent = errore || '';
    el('acc-b').disabled = false; el('acc-b').textContent = 'Entra';
  }
  function prova(token) {
    var b = el('acc-b');
    b.disabled = true; b.textContent = 'Controllo…';
    scarica(token).then(function (testi) {
      var copia = { quando: Date.now(), testi: testi };
      scrivi(CHIAVE_TOKEN, token);
      scrivi(CHIAVE_COPIA, JSON.stringify(copia));
      disegna(copia, false);
    }, function (e) { mostraAccesso(e && e.message ? e.message : 'Qualcosa non ha funzionato. Riprova.'); });
  }

  /* ------------------------------------------------------------ avvio */
  function uguali(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function avvia() {
    var token = leggi(CHIAVE_TOKEN), copia = null;
    try { copia = JSON.parse(leggi(CHIAVE_COPIA) || 'null'); } catch (e) { copia = null; }
    if (!token) { mostraAccesso(''); return; }
    if (copia && copia.testi) {
      /* subito l'ultima copia, poi il controllo su GitHub */
      disegna(copia, true);
      scarica(token).then(function (testi) {
        var nuova = { quando: Date.now(), testi: testi };
        scrivi(CHIAVE_COPIA, JSON.stringify(nuova));
        if (uguali(testi, copia.testi)) { pie(nuova, false); return; }
        avviso('Ci sono dati nuovi.', { testo: 'Aggiorna', fai: function () { location.reload(); } });
      }, function (e) {
        if (e && e.tipo === 'token') {
          avviso('Il token non è più valido.', { testo: 'Cambia token', fai: function () { togli(CHIAVE_TOKEN); location.reload(); } });
        }
        /* senza rete resta la copia: lo dice il piè di pagina */
      });
      return;
    }
    document.documentElement.classList.add('bloccata', 'attesa');
    scarica(token).then(function (testi) {
      var nuova = { quando: Date.now(), testi: testi };
      scrivi(CHIAVE_COPIA, JSON.stringify(nuova));
      document.documentElement.classList.remove('attesa');
      disegna(nuova, false);
    }, function (e) {
      document.documentElement.classList.remove('attesa');
      if (e && e.tipo === 'token') { togli(CHIAVE_TOKEN); }
      mostraAccesso(e && e.message ? e.message : 'Qualcosa non ha funzionato. Riprova.');
      if (e && e.tipo !== 'token') { el('acc-t').value = token; }
    });
  }
  window.TrackApp = { app: APP, disegnata: function () { return disegnata; } };
  avvia();
})();
