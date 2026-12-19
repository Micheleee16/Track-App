/* Kit comune delle app (PWA) di Tracker: avvio della pagina pubblicata su GitHub Pages (repository Track-App).
   NON si modifica dentro un progetto: copia canonica in template/pwa/, copiata da `python3 template/pwa/costruisci.py`.

   Il sito pubblico contiene solo il guscio, nessun dato. All'apertura:
   1. se il dispositivo non ha il token, mostra la schermata d'accesso (il token si incolla una volta e resta qui);
   2. scarica dal repository privato, con l'API di GitHub (Authorization: Bearer <token>), la dashboard già generata
      (<progetto>/dashboard.html, la stessa di claude.ai) e la mostra così com'è; le immagini del progetto (es. le
      locandine) le scarica il service worker con lo stesso token; gli script propri dell'app (APP.extra, es. pwa.js
      di GymTrack) si caricano dopo.
   L'ultima copia resta sul dispositivo (Cache Storage) per aprire l'app subito e anche offline: con la rete si
   riscarica e, se qualcosa è cambiato, compare «Ci sono dati nuovi · Aggiorna». Lo stesso controllo riparte quando
   si torna all'app dopo più di un minuto. Tirando giù la pagina dall'alto (o con «Aggiorna ora» in fondo) si
   riscarica subito: se è cambiato qualcosa la pagina si ricarica con i dati nuovi. «Scollega questo dispositivo»,
   in fondo alla pagina, cancella token, copia e immagini.
   Questo stesso file viene caricato una seconda volta dentro la dashboard scritta nel documento: allora (c'è
   #trackapp-stato) aggiunge manifest e icone, il piè di pagina, il controllo dei dati nuovi e il «tira per aggiornare». */
(function () {
  'use strict';
  var STATO = document.getElementById('trackapp-stato');
  var APP = STATO ? JSON.parse(STATO.textContent).app : JSON.parse(document.getElementById('app').textContent);
  var CHIAVE_TOKEN = 'trackapp:token';
  var VECCHIA_COPIA = 'trackapp:' + APP.progetto + ':copia';      /* copia in localStorage, se manca Cache Storage */
  var DATI = 'trackdati', SEGRETI = 'trackdati-segreti', RISORSE = 'trackdati-risorse-' + APP.progetto;
  var CARTELLA = location.origin + location.pathname.replace(/[^/]*$/, '');
  var URL_COPIA = CARTELLA + '__copia__', URL_TOKEN = location.origin + '/__trackapp_token__';
  var APPENA = 'trackapp:' + APP.progetto + ':appena';           /* sessionStorage: ricarica dopo un download */
  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  function leggi(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function scrivi(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function togli(k) { try { localStorage.removeItem(k); } catch (e) { /* niente */ } }
  function el(id) { return document.getElementById(id); }
  function due(n) { return (n < 10 ? '0' : '') + n; }
  function quando(ms) {
    var d = new Date(ms), ora = due(d.getHours()) + ':' + due(d.getMinutes());
    var giorno = d.toDateString() === new Date().toDateString() ? 'oggi' : d.getDate() + ' ' + MESI[d.getMonth()];
    return giorno + ' alle ' + ora;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var CACHE = typeof caches !== 'undefined';

  /* ------------------------------------------------------------ copia dei dati sul dispositivo */
  function leggiCopia() {
    var vecchia = null;
    try { vecchia = JSON.parse(leggi(VECCHIA_COPIA) || 'null'); } catch (e) { vecchia = null; }
    if (!CACHE) { return Promise.resolve(vecchia); }
    return caches.open(DATI).then(function (c) { return c.match(URL_COPIA); })
      .then(function (r) { return r ? r.json() : vecchia; }).catch(function () { return vecchia; });
  }
  function salvaCopia(copia) {
    if (!CACHE) { scrivi(VECCHIA_COPIA, JSON.stringify(copia)); return Promise.resolve(); }
    return caches.open(DATI).then(function (c) {
      return c.put(URL_COPIA, new Response(JSON.stringify(copia), { headers: { 'Content-Type': 'application/json' } }));
    }).then(function () { togli(VECCHIA_COPIA); }).catch(function () { scrivi(VECCHIA_COPIA, JSON.stringify(copia)); });
  }
  function salvaToken(token) {
    scrivi(CHIAVE_TOKEN, token);
    if (!CACHE) { return Promise.resolve(); }
    /* una copia per il service worker, che scarica le immagini del progetto (non legge localStorage) */
    return caches.open(SEGRETI).then(function (c) { return c.put(URL_TOKEN, new Response(token)); }).catch(function () { /* senza immagini */ });
  }
  function scollega() {
    togli(CHIAVE_TOKEN); togli(VECCHIA_COPIA);
    if (!CACHE) { return Promise.resolve(); }
    return Promise.all([
      caches.open(DATI).then(function (c) { return c.delete(URL_COPIA); }),
      caches.open(SEGRETI).then(function (c) { return c.delete(URL_TOKEN); }),
      caches.delete(RISORSE)
    ]).catch(function () { /* niente */ });
  }

  /* ------------------------------------------------------------ GitHub */
  function Errore(tipo, testo) { this.tipo = tipo; this.message = testo; }
  function chiedi(percorso, token, facoltativo) {
    var url = 'https://api.github.com/repos/' + APP.repo + '/contents/' + percorso.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(APP.ramo);
    return fetch(url, { cache: 'no-store', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw' } })
      .then(function (r) {
        if (r.status === 401) { throw new Errore('token', 'Il token non è valido o è scaduto: creane uno nuovo e incollalo qui.'); }
        if (r.status === 404) {
          if (facoltativo) { return null; }
          throw new Errore('accesso', 'Il token non vede il repository ' + APP.repo + ' (o manca ' + percorso + '). Crealo con accesso a quel repository.');
        }
        if (r.status === 403 || r.status === 429) { throw new Errore('limite', 'GitHub ha rifiutato la richiesta (limite o permessi). Riprova tra qualche minuto.'); }
        if (!r.ok) { throw new Errore('rete', 'GitHub ha risposto ' + r.status + '. Riprova più tardi.'); }
        return r.text();
      }, function () { throw new Errore('rete', 'Nessuna connessione con GitHub.'); });
  }
  function scarica(token) {
    return chiedi(APP.pagina, token, false).then(function (t) { return { pagina: t }; });
  }
  function uguali(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  /* ------------------------------------------------------------ service worker (offline, installazione, immagini) */
  var sw = null;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    sw = navigator.serviceWorker.register('sw.js').catch(function () { return null; });
  }
  /* le immagini private passano dal service worker: alla primissima apertura si aspetta che prenda la pagina */
  function serviceWorkerPronto() {
    if (!sw || !APP.risorse || !APP.risorse.length || navigator.serviceWorker.controller) { return Promise.resolve(); }
    return new Promise(function (fatto) {
      var t = setTimeout(fatto, 4000);
      navigator.serviceWorker.addEventListener('controllerchange', function () { clearTimeout(t); fatto(); });
    });
  }

  /* ------------------------------------------------------------ piè di pagina e avviso «dati nuovi» */
  var pronta = false, statoPie = null;
  function pie(ms, offline) {
    statoPie = { ms: ms, offline: offline };
    if (!pronta) { return; }
    var testo = (offline ? 'Offline: dati scaricati ' : 'Dati scaricati da GitHub ') + quando(ms) + '.';
    var g = el('app-quando');
    if (!g) {
      var p = document.querySelector('.pie') || document.querySelector('footer');
      if (!p) {
        p = document.createElement('footer'); p.className = 'pie app-pie';
        (document.querySelector('main') || document.body).appendChild(p);
      }
      if (p.childNodes.length) { p.appendChild(document.createElement('br')); }
      g = document.createElement('span'); g.id = 'app-quando'; p.appendChild(g);
    }
    g.textContent = testo;
    if (el('scollega')) { return; }
    var r = document.createElement('button');
    r.type = 'button'; r.id = 'app-aggiorna'; r.className = 'app-esci';
    r.textContent = 'Aggiorna ora';
    r.addEventListener('click', function () { aggiorna(); });
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'scollega'; b.className = 'app-esci';
    b.textContent = 'Scollega questo dispositivo';
    b.addEventListener('click', function () {
      if (!window.confirm('Cancellare da questo dispositivo il token e la copia dei dati? I dati su GitHub restano intatti.')) { return; }
      scollega().then(function () { location.reload(); });
    });
    g.parentNode.appendChild(document.createElement('br'));
    g.parentNode.appendChild(r);
    g.parentNode.appendChild(b);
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
  /* ricarica con la copia appena scaricata: all'avvio non serve riscaricarla */
  function ricarica() {
    try { sessionStorage.setItem(APPENA, '1'); } catch (e) { /* niente */ }
    location.reload();
  }
  function tokenScaduto() {
    avviso('Il token non è più valido.', { testo: 'Cambia token', fai: function () { scollega().then(function () { location.reload(); }); } });
  }
  /* con la copia già a schermo: riscarica e avvisa se è cambiato qualcosa */
  var novita = false, ultimoControllo = Date.now();
  function controllaNovita(token, copia) {
    ultimoControllo = Date.now();
    scarica(token).then(function (testi) {
      var nuova = { quando: Date.now(), testi: testi };
      var salvata = salvaCopia(nuova);
      if (uguali(testi, copia.testi)) { pie(nuova.quando, false); return; }
      novita = true;
      salvata.then(function () { avviso('Ci sono dati nuovi.', { testo: 'Aggiorna', fai: ricarica }); });
    }, function (e) {
      if (e && e.tipo === 'token') { tokenScaduto(); }
      /* senza rete resta la copia: lo dice il piè di pagina */
    });
  }

  /* ------------------------------------------------------------ tira per aggiornare */
  var ICONE = {
    giu: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    gira: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>',
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    no: '<path d="M12 7v6M12 17h.01"/>'
  };
  var tira = null, occupato = false;
  function indicatore() {
    if (tira) { return tira; }
    tira = document.createElement('div');
    tira.id = 'app-tira'; tira.className = 'app-tira mat'; tira.setAttribute('role', 'status');
    tira.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg><span></span>';
    document.body.appendChild(tira);
    return tira;
  }
  function mostraTira(icona, testo, y, stato) {
    var t = indicatore();
    t.querySelector('svg').innerHTML = ICONE[icona];
    t.querySelector('span').textContent = testo;
    t.className = 'app-tira mat' + (stato ? ' ' + stato : '');
    t.style.transform = 'translate(-50%,' + y + 'px)';
    t.style.opacity = y > -40 ? '1' : String(Math.max(0, (y + 70) / 30));
  }
  function nascondiTira(dopo) {
    setTimeout(function () {
      if (!tira) { return; }
      tira.className = 'app-tira mat va';
      tira.style.transform = ''; tira.style.opacity = '';
    }, dopo || 0);
  }
  function fine(icona, testo) {
    mostraTira(icona, testo, 0, 'va');
    occupato = false;
    nascondiTira(1400);
  }
  /* riscarica subito: se è cambiato qualcosa la copia nuova si salva e la pagina si ricarica */
  function aggiorna() {
    if (occupato) { return; }
    var token = leggi(CHIAVE_TOKEN);
    if (!token) { location.reload(); return; }
    occupato = true; ultimoControllo = Date.now();
    mostraTira('gira', 'Aggiorno…', 0, 'va carica');
    Promise.all([scarica(token), leggiCopia()]).then(function (r) {
      var nuova = { quando: Date.now(), testi: r[0] };
      return salvaCopia(nuova).then(function () {
        if (!novita && r[1] && uguali(r[0], r[1].testi)) { pie(nuova.quando, false); fine('ok', 'Già aggiornata'); return; }
        mostraTira('ok', 'Dati nuovi', 0, 'va');
        ricarica();
      });
    }, function (e) {
      var tipo = e && e.tipo;
      if (tipo === 'token') { tokenScaduto(); } else if (novita) { el('app-avviso').hidden = false; }
      fine('no', tipo === 'rete' ? 'Nessuna connessione' : tipo === 'token' ? 'Token non valido' : 'GitHub non risponde, riprova');
    });
  }
  function modaleAperta() {
    var m = document.querySelectorAll('[aria-modal="true"]');
    for (var i = 0; i < m.length; i++) {
      if (m[i].getAttribute('aria-hidden') === 'true' || m[i].hidden || !m[i].getClientRects().length) { continue; }
      var cs = getComputedStyle(m[i]);
      if (cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0) { return true; }
    }
    return false;
  }
  function inCima() { return (window.scrollY || (document.scrollingElement || document.documentElement).scrollTop) <= 0; }
  function puoTirare(bersaglio) {
    if (occupato || !inCima() || modaleAperta()) { return false; }
    for (var n = bersaglio; n && n.nodeType === 1; n = n.parentNode) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable) { return false; }
      if (n.scrollTop > 0) { return false; }               /* un riquadro interno già scorso */
    }
    return true;
  }
  var SOGLIA = 64, inizio = null, tirando = false, pronto = false, avvisoNascosto = false;
  function tiraPerAggiornare() {
    document.addEventListener('touchstart', function (ev) {
      inizio = null; tirando = false; pronto = false;
      if (ev.touches.length !== 1 || !puoTirare(ev.target)) { return; }
      inizio = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
    }, { passive: true });
    document.addEventListener('touchmove', function (ev) {
      if (!inizio) { return; }
      var dx = ev.touches[0].clientX - inizio.x, dy = ev.touches[0].clientY - inizio.y;
      if (!tirando) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) { return; }
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || !inCima()) { inizio = null; return; }
        tirando = true;
        var a = el('app-avviso');                         /* l'avviso lascia il posto all'indicatore */
        avvisoNascosto = !!a && !a.hidden;
        if (avvisoNascosto) { a.hidden = true; }
      }
      if (ev.cancelable) { ev.preventDefault(); }           /* niente rimbalzo: si muove solo l'indicatore */
      var d = Math.min(Math.max(dy, 0) * 0.5, 110);
      pronto = d >= SOGLIA;
      mostraTira('giu', pronto ? 'Lascia per aggiornare' : 'Tira per aggiornare', d - 70, pronto ? 'pronto' : '');
    }, { passive: false });
    function lascia() {
      if (!tirando) { inizio = null; return; }
      inizio = null; tirando = false;
      if (pronto) { pronto = false; aggiorna(); return; }
      nascondiTira(0);
      if (avvisoNascosto) { el('app-avviso').hidden = false; }
    }
    document.addEventListener('touchend', lascia, { passive: true });
    document.addEventListener('touchcancel', lascia, { passive: true });
    /* tornando all'app dopo più di un minuto: stesso controllo dell'apertura */
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || occupato || novita || Date.now() - ultimoControllo < 60000) { return; }
      var token = leggi(CHIAVE_TOKEN);
      if (!token) { return; }
      leggiCopia().then(function (copia) { if (copia) { controllaNovita(token, copia); } });
    });
  }

  /* ------------------------------------------------------------ dentro la dashboard già scritta */
  if (STATO) {
    var st = JSON.parse(STATO.textContent);
    var testa = document.head || document.getElementsByTagName('head')[0];
    APP.testa.forEach(function (t) {
      var n = document.createElement(t[0]);
      Object.keys(t[1]).forEach(function (k) { n.setAttribute(k, t[1][k]); });
      testa.appendChild(n);
    });
    pronta = true;
    pie(st.quando, st.verifica);
    tiraPerAggiornare();
    if (st.verifica) {
      leggiCopia().then(function (copia) { if (copia) { controllaNovita(leggi(CHIAVE_TOKEN), copia); } });
    }
    return;
  }

  /* ------------------------------------------------------------ disegnare la pagina */
  function disegna(copia, offline) { scriviPagina(copia, offline); }
  function scriviPagina(copia, verifica) {
    var html = copia.testi.pagina || '';
    var i = html.toLowerCase().lastIndexOf('</body>');
    if (i < 0) { i = html.length; }
    var stato = JSON.stringify({ app: APP, quando: copia.quando, verifica: !!verifica }).replace(/</g, '\\u003c');
    var aggiunta = '<link rel="stylesheet" href="avvio.css"><script type="application/json" id="trackapp-stato">' + stato +
      '</script><script src="avvio.js"></script>' +
      (APP.extra || []).map(function (f) { return '<script src="' + esc(f) + '"></script>'; }).join('');
    html = html.slice(0, i) + aggiunta + html.slice(i);
    serviceWorkerPronto().then(function () {
      document.open();
      document.write(html);
      document.close();
    });
  }

  /* ------------------------------------------------------------ schermata d'accesso */
  function marchio() {
    if (APP.icona) { return '<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + APP.icona + '</svg></span>'; }
    var m = document.querySelector('.mark');
    return m ? m.outerHTML : '';
  }
  function mostraAccesso(errore) {
    document.documentElement.classList.add('bloccata');
    var g = el('accesso');
    if (!g) {
      g = document.createElement('section');
      g.id = 'accesso'; g.className = 'accesso';
      g.setAttribute('aria-labelledby', 'acc-h');
      g.innerHTML =
        '<div class="acc card gl">' +
        '<div class="acc-m">' + marchio() + '</div>' +
        '<h1 id="acc-h">' + esc(APP.nome) + '</h1>' +
        '<p class="acc-s">I dati stanno nel tuo repository privato su GitHub. Questa app li legge con un <b>token</b>: incollalo una volta, resta su questo dispositivo.</p>' +
        '<form id="acc-f" novalidate><label for="acc-t">Token di GitHub</label>' +
        '<input id="acc-t" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required>' +
        '<p class="acc-e" id="acc-e" role="alert"></p>' +
        '<button type="submit" class="acc-b" id="acc-b">Entra</button></form>' +
        '<details class="acc-d"><summary>Come creo il token</summary><ol>' +
        '<li>Su GitHub: Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>' +
        '<li>Repository access: <b>Only select repositories</b> → <b>' + esc(APP.repo.split('/')[1]) + '</b>.</li>' +
        '<li>Permissions → Repository permissions → <b>Contents: Read-only</b>. Nient\'altro.</li>' +
        '<li>Scadenza: fino a un anno. Copia il token e incollalo qui. Lo stesso token va bene per tutte le app.</li></ol>' +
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
      return Promise.all([salvaToken(token), salvaCopia(copia)]).then(function () { disegna(copia, false); });
    }, function (e) { mostraAccesso(e && e.message ? e.message : 'Qualcosa non ha funzionato. Riprova.'); });
  }

  /* ------------------------------------------------------------ avvio */
  function avvia() {
    var token = leggi(CHIAVE_TOKEN);
    if (!token) { mostraAccesso(''); return; }
    salvaToken(token);                       /* rinfresca la copia per il service worker */
    leggiCopia().then(function (copia) {
      if (copia && copia.testi && copia.testi.pagina) {
        /* subito l'ultima copia; il controllo su GitHub parte da sé, salvo se è appena stata scaricata
           (ricarica dopo «Aggiorna» o dopo il tira per aggiornare) */
        var appena = null;
        try { appena = sessionStorage.getItem(APPENA); sessionStorage.removeItem(APPENA); } catch (e) { appena = null; }
        disegna(copia, !appena);
        return;
      }
      document.documentElement.classList.add('bloccata', 'attesa');
      scarica(token).then(function (testi) {
        var nuova = { quando: Date.now(), testi: testi };
        return salvaCopia(nuova).then(function () {
          document.documentElement.classList.remove('attesa');
          disegna(nuova, false);
        });
      }, function (e) {
        document.documentElement.classList.remove('attesa');
        if (e && e.tipo === 'token') { scollega(); }
        mostraAccesso(e && e.message ? e.message : 'Qualcosa non ha funzionato. Riprova.');
        if (e && e.tipo !== 'token') { el('acc-t').value = token; }
      });
    });
  }
  window.TrackApp = { app: APP };
  avvia();
})();
