/* Avvio comune a tutte le app di Track-App (una sola copia, in comune/; ogni app lo carica da ../comune/avvio.js).

   Il sito pubblico contiene solo il guscio, nessun dato. All'apertura:
   1. se il dispositivo non ha il token, mostra la schermata d'accesso (il token si incolla una volta e resta qui);
   2. scarica dal repository privato, con l'API di GitHub (Authorization: Bearer <token>), la dashboard già generata
      (<progetto>/dashboard.html, generata dallo script del progetto) e la mostra così com'è; le immagini del progetto
      (es. le locandine) le scarica il service worker con lo stesso token.
   L'ultima copia resta sul dispositivo (Cache Storage) per aprire l'app subito e anche offline: con la rete si
   riscarica e, se qualcosa è cambiato, la pagina passa da sola ai dati nuovi se non la si sta usando,
   altrimenti compare al centro il riquadro «Ci sono dati nuovi» (pagina sfocata dietro, «Aggiorna dati» o X).
   Lo stesso controllo riparte ogni volta che si torna all'app e, a pagina aperta, ogni 5 minuti. Tirando giù la pagina dall'alto (o con «Aggiorna ora» in fondo) si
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
  /* la pagina si può riscrivere sul posto (dati nuovi, versione nuova dell'app): lo script che c'era prima resta in
     memoria con i suoi timer e le sue promesse, che da quel momento non devono più toccare la pagina */
  var mioGen = window.__trackappGen;
  function viva() { return window.__trackappGen === mioGen; }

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
    r.addEventListener('click', function () { aggiorna('avviso'); });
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
  function ricarica(modo) {
    try { sessionStorage.setItem(APPENA, modo || 'quieto'); } catch (e) { /* niente */ }
    location.reload();
  }
  function tokenScaduto() {
    avviso('Il token non è più valido.', { testo: 'Cambia token', fai: function () { scollega().then(function () { location.reload(); }); } });
  }
  /* con la copia già a schermo: riscarica e avvisa se è cambiato qualcosa */
  /* novita: la pagina a schermo è più vecchia della copia salvata (dati nuovi non ancora mostrati) */
  var novita = false, ultimoControllo = Date.now();
  function controllaNovita(token, copia) {
    ultimoControllo = Date.now();
    scarica(token).then(function (testi) {
      if (!viva()) { return; }
      var nuova = { quando: Date.now(), testi: testi };
      var salvata = salvaCopia(nuova);
      if (uguali(testi, copia.testi) && !novita) { pie(nuova.quando, false); return; }
      novita = true;
      salvata.then(function () {
        if (!viva() || occupato) { return; }
        if (daSola()) { occupato = true; cambia(nuova, false, false); } else { avvisoNovita(); }
      });
    }, function (e) {
      if (viva() && e && e.tipo === 'token') { tokenScaduto(); }
      /* senza rete resta la copia: lo dice il piè di pagina */
    });
  }

  /* ------------------------------------------------------------ tira per aggiornare */
  /* Come Instagram (e le app di iPhone): la pagina (barra con il titolo e contenuto) scende seguendo il dito con
     l'elastico di iOS; il dock e i fogli (position: fixed) restano fermi. Nello spazio che si apre, sullo sfondo, c'è
     solo la rotellina: le stanghette compaiono una a una tirando; superata la soglia, anche col dito giù, gira e
     l'app riscarica. Lasciando, la pagina si ferma aperta quanto basta per la rotellina; appena GitHub risponde
     torna su con una molla e la rotellina si rimpicciolisce. Con dati nuovi la pagina nuova prende il posto della
     vecchia mentre la rotellina gira (niente lampo, niente animazioni d'ingresso), poi torna su: vedi riscrivi(). */
  var SOGLIA = 88, APERTA = 70, ELASTICO = 0.55, CURVA = 'cubic-bezier(.25,.9,.3,1)';
  var inAttesa = null, tira = null, occupato = false, mossi = [], y = 0, fotogramma = 0, tirando = false, scattato = false;
  var lento = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  function rotella() {
    var s = '';
    for (var i = 0; i < 8; i++) {
      s += '<line x1="14" y1="3.6" x2="14" y2="8.6" transform="rotate(' + (i * 45) + ' 14 14)" style="--i:' + i + '"/>';
    }
    return '<svg class="app-rot" viewBox="0 0 28 28" aria-hidden="true">' + s + '</svg>';
  }
  function stratoHtml(classi, v) {
    return '<div id="app-tira" class="app-tira' + (classi ? ' ' + classi : '') + '" style="height:calc(env(safe-area-inset-top, 0px) + ' + v +
      'px)"><span class="app-tira-g">' + rotella() + '</span><span class="app-tira-s"></span><span class="app-sr" aria-live="polite"></span></div>';
  }
  function strato() {
    if (tira) { return tira; }
    tira = el('app-tira');
    if (!tira) {
      var d = document.createElement('div');
      d.innerHTML = stratoHtml('', 0);
      tira = d.firstChild;
      document.body.appendChild(tira);
    }
    return tira;
  }
  function annuncia(t) { strato().querySelector('.app-sr').textContent = t; }
  /* sotto la rotellina, piccola: quando sono stati scaricati i dati a schermo (voluta dall'utente il 19/12/2026) */
  function ora() {
    var s = strato().querySelector('.app-tira-s');
    if (s) { s.textContent = statoPie ? 'Aggiornata ' + quando(statoPie.ms) : ''; }
  }
  /* cosa scende: tutto ciò che scorre con la pagina (barra e contenuto), non ciò che è fisso */
  function daMuovere() {
    var r = [];
    for (var n = document.body.firstElementChild; n; n = n.nextElementSibling) {
      if (/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(n.tagName) || n.id === 'app-tira' || n.id === 'app-avviso') { continue; }
      if (getComputedStyle(n).position === 'fixed') { continue; }
      r.push(n);
    }
    return r;
  }
  /* la rotellina segue la pagina: compare tirando, le stanghette si riempiono fino alla soglia */
  function rotellaA(v) {
    var st = strato();
    if (st.classList.contains('gira')) { return; }
    st.style.setProperty('--vis', Math.max(0, Math.min(1, (v - 6) / 34)).toFixed(3));
    st.style.setProperty('--vt', Math.max(0, Math.min(1, (v - 40) / 26)).toFixed(3));
    st.style.setProperty('--k', Math.max(0, Math.min(8, (v - 14) / (SOGLIA - 14) * 8)).toFixed(2));
  }
  /* sposta la pagina a quota v; con durata > 0 ci arriva con una molla */
  function sposta(v, durata) {
    y = v;
    if (!mossi.length) { mossi = daMuovere(); }
    var anima = durata && !(lento && lento.matches);
    var tr = anima ? 'transform ' + durata + 'ms ' + CURVA : 'none';
    mossi.forEach(function (n) {
      n.style.transition = tr;
      n.style.transform = v ? 'translate3d(0,' + v.toFixed(2) + 'px,0)' : '';
      n.style.willChange = v ? 'transform' : '';
    });
    var st = strato();
    st.style.transition = anima ? 'height ' + durata + 'ms ' + CURVA : 'none';
    st.style.height = 'calc(env(safe-area-inset-top, 0px) + ' + Math.max(v, 0).toFixed(2) + 'px)';
    if (!v) {
      setTimeout(function () {
        if (y) { return; }
        mossi.forEach(function (n) { n.style.transition = ''; n.style.willChange = ''; });
        mossi = [];
      }, anima ? durata + 40 : 0);
    }
  }
  function gira() {
    var st = strato();
    st.classList.remove('chiude');
    st.classList.add('gira');
    st.style.setProperty('--vis', '1');
    st.style.setProperty('--vt', '1');
    ora();
    annuncia('Aggiornamento in corso');
  }
  /* fine: la rotellina si rimpicciolisce mentre la pagina torna su (se il dito è ancora giù, la pagina lo segue) */
  function chiudi() {
    occupato = false;
    var st = strato();
    st.classList.add('chiude');
    ora();                                                /* l'ora nuova si legge mentre la pagina risale */
    annuncia('Aggiornato');
    if (!tirando) { sposta(0, 400); ripulisci(420); }
  }
  /* a pagina chiusa la rotellina torna vuota, pronta per il prossimo tiro */
  function ripulisci(dopo) {
    setTimeout(function () {
      if (occupato || tirando || y) { return; }
      strato().classList.remove('gira', 'chiude');
      rotellaA(0);
    }, dopo);
  }
  /* riscarica. ui: «pagina» (tirando giù) o «avviso» (pulsante «Aggiorna ora», con l'avviso in alto) */
  function aggiorna(ui) {
    if (occupato) { return; }
    var token = leggi(CHIAVE_TOKEN);
    if (!token) { location.reload(); return; }
    occupato = true; ultimoControllo = Date.now();
    var inPagina = ui === 'pagina';
    if (inPagina) { gira(); } else { avviso('Aggiorno…'); }
    var inizio = Date.now();
    function poi(f) { setTimeout(f, Math.max(0, 450 - (Date.now() - inizio))); }   /* la rotellina gira almeno un attimo */
    Promise.all([scarica(token), leggiCopia()]).then(function (r) {
      var nuova = { quando: Date.now(), testi: r[0] };
      return salvaCopia(nuova).then(function () {
        var uguale = !novita && r[1] && uguali(r[0], r[1].testi);
        poi(function () {
          if (!viva()) { return; }
          if (uguale && !kitNuovo) {
            pie(nuova.quando, false);
            if (inPagina) { chiudi(); } else { occupato = false; var a = el('app-avviso'); if (a) { a.hidden = true; } }
            return;
          }
          /* col dito ancora giù si aspetta che lo alzi: la pagina nuova parte aperta e sale */
          /* dati nuovi, o versione nuova dell'app in attesa: la pagina passa alla nuova */
          if (inPagina && tirando) { inAttesa = function () { cambia(nuova, true, false); }; return; }
          cambia(nuova, inPagina, false);
        });
      });
    }, function (e) {
      var tipo = e && e.tipo;
      poi(function () {
        if (!viva()) { return; }
        if (inPagina) { chiudi(); } else { occupato = false; }
        avviso(tipo === 'rete' ? 'Nessuna connessione.' : tipo === 'token' ? 'Il token non è più valido.' : 'GitHub non risponde, riprova.');
        setTimeout(function () {
          var a = el('app-avviso'); if (a && !novita) { a.hidden = true; }
          if (tipo === 'token') { tokenScaduto(); } else if (novita) { avvisoNovita(); }
        }, 2400);
      });
    });
  }
  /* dati nuovi: la pagina nuova prende il posto della vecchia nello stesso documento, in un colpo solo (nessun
     fotogramma vuoto, nessuna ricarica): parte senza animazioni d'ingresso e, se veniva da un tiro, aperta con la
     rotellina che gira, poi sale. Se la pagina nuova non partisse, dopo qualche secondo si ricarica come riserva.
     Nota: le immagini «lazy» vanno create con loading prima di src, altrimenti Chrome a una seconda scrittura del
     documento le scarica tutte subito (era il caso delle locandine di CineTrack, corretto il 19/12/2026). */
  function riscrivi(copia, aperta, app, verifica) {
    var gen = (window.__trackappGen || 0) + 1;
    window.__trackappGen = gen;
    /* riserva: nessuna pagina (questa o una più recente) è partita */
    setTimeout(function () { if ((window.__trackappPronta || 0) < gen) { ricarica(aperta ? 'tira' : 'quieto'); } }, 6000);
    scriviPagina(copia, !!verifica, { quieto: true, aperta: aperta, app: app });
  }
  /* come riscrivi, ma se è arrivata una versione nuova dell'app prende anche la sua configurazione (index.html nuovo) */
  function cambia(copia, aperta, verifica) {
    (kitNuovo ? appNuova() : Promise.resolve(null)).then(function (app) {
      if (!viva()) { return; }
      kitNuovo = false;
      riscrivi(copia, aperta, app, verifica);
    });
  }

  /* ------------------------------------------------------------ versione nuova dell'app (Track-App) */
  /* Il service worker nuovo si attiva da solo appena il telefono lo scarica (a ogni apertura, al ritorno nell'app e
     qui sotto). Allora la pagina passa alla versione nuova sul posto, come con i dati nuovi: subito, se l'app è
     appena stata aperta e non è ancora stata toccata; altrimenti al prossimo «tira per aggiornare» o al ritorno
     nell'app, così non cambia mai sotto le dita. */
  var kitNuovo = false, toccata = false, mostrata = Date.now(), ultimaRicerca = 0;
  function cercaVersione() {
    if (!sw || Date.now() - ultimaRicerca < 20000) { return; }
    ultimaRicerca = Date.now();
    navigator.serviceWorker.getRegistration().then(function (r) { if (r) { return r.update(); } }).catch(function () { /* offline */ });
  }
  function appNuova() {
    return fetch('index.html').then(function (r) { return r.text(); }).then(function (t) {
      var m = t.match(/<script type="application\/json" id="app">([\s\S]*?)<\/script>/);
      return m ? JSON.parse(m[1]) : null;
    }).catch(function () { return null; });
  }
  function passaAllaVersioneNuova() {
    if (!viva() || occupato) { return; }
    occupato = true;
    leggiCopia().then(function (copia) {
      if (!viva()) { return; }
      if (copia && copia.testi && copia.testi.pagina) { cambia(copia, false, true); } else { ricarica(); }
    });
  }
  function seguiVersioni() {
    if (!sw || !navigator.serviceWorker.controller) { return; }    /* prima installazione: niente da cambiare */
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!viva()) { return; }
      kitNuovo = true;
      if (!toccata && Date.now() - mostrata < 6000) { passaAllaVersioneNuova(); }
    });
    ['touchstart', 'pointerdown', 'keydown', 'wheel'].forEach(function (t) {
      document.addEventListener(t, function () { toccata = true; }, { passive: true, capture: true });
    });
    cercaVersione();
  }
  /* Dati nuovi trovati da soli (all'apertura o tornando nell'app): un riquadro al centro dello schermo, con la pagina
     dietro sfocata e ferma finché non si sceglie (voluto dall'utente il 21/12/2026). «Aggiorna dati» mostra subito i
     dati nuovi (sono già scaricati); la X, o Esc, chiude e lascia la pagina com'è: i dati nuovi restano pronti per il
     prossimo «tira per aggiornare» o «Aggiorna ora». Tirando giù la pagina il riquadro non compare: lì si è già
     chiesto di aggiornare e la pagina nuova arriva direttamente. */
  var IC_AGG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.34 5.66" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M20 4.5V11h-6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var IC_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var fermati = [], primaDelBanner = null;
  /* I dati nuovi si mostrano da soli (voluto dall'utente il 21/12/2026) se la pagina non la si sta usando: non è
     stata toccata da quando è stata aperta o da quando si è tornati nell'app (o da più di un minuto), è in cima,
     non ha fogli aperti né un campo in cui si scrive, nessun dito è sullo schermo. Altrimenti il riquadro qui sotto,
     così la pagina non cambia sotto le dita. La scheda in cui si era resta quella (scriviPagina). */
  var mosso = 0, daQuando = Date.now(), dita = 0;
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) {
    document.addEventListener(t, function () { mosso = Date.now(); }, { passive: true, capture: true });
  });
  document.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse') { mosso = Date.now(); } }, { passive: true, capture: true });
  document.addEventListener('touchstart', function (ev) { dita = ev.touches.length; }, { passive: true, capture: true });
  document.addEventListener('touchend', function (ev) { dita = ev.touches.length; }, { passive: true, capture: true });
  document.addEventListener('touchcancel', function () { dita = 0; }, { passive: true, capture: true });
  function daSola() {
    if (occupato || tirando || dita || el('app-novita') || !inCima() || modaleAperta()) { return false; }
    var f = document.activeElement;
    if (f && (/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) || f.isContentEditable)) { return false; }
    return mosso < daQuando || Date.now() - mosso > 60000;
  }
  function avvisoNovita() {
    if (!viva() || occupato || el('app-novita')) { return; }  /* un aggiornamento in corso li mostra già da sé */
    var a = el('app-avviso'); if (a) { a.hidden = true; }
    var tocco = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    var d = document.createElement('div');
    d.id = 'app-novita'; d.className = 'app-novita';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-labelledby', 'app-novita-t'); d.setAttribute('aria-describedby', 'app-novita-s');
    d.innerHTML = '<div class="app-novita-c" tabindex="-1">' +
      '<button type="button" class="app-novita-x" aria-label="Chiudi senza aggiornare">' + IC_X + '</button>' +
      '<span class="app-novita-i">' + IC_AGG + '</span>' +
      '<h2 id="app-novita-t">Ci sono dati nuovi</h2>' +
      '<p id="app-novita-s">' + (statoPie ? 'Quella che vedi è la pagina scaricata ' + esc(quando(statoPie.ms)) + '.' : 'Su GitHub c\'è una versione più recente di questa pagina.') + '</p>' +
      '<button type="button" class="app-novita-b">Aggiorna dati</button>' +
      '<p class="app-novita-n">Se chiudi, la aggiorni quando vuoi ' + (tocco ? 'tirando giù la pagina.' : 'con «Aggiorna ora» in fondo alla pagina.') + '</p>' +
      '</div>';
    /* dietro non si tocca niente: né col dito, né con la tastiera, né con lo scorrimento */
    fermati = [];
    for (var n = document.body.firstElementChild; n; n = n.nextElementSibling) {
      if (/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(n.tagName) || n.inert) { continue; }
      n.inert = true; n.setAttribute('aria-hidden', 'true'); fermati.push(n);
    }
    primaDelBanner = document.activeElement;
    document.documentElement.classList.add('app-ferma');
    document.body.appendChild(d);
    var agg = d.querySelector('.app-novita-b'), x = d.querySelector('.app-novita-x');
    agg.addEventListener('click', function () {
      agg.disabled = true; agg.textContent = 'Aggiorno…'; x.disabled = true;
      leggiCopia().then(function (c) { if (c && c.testi && c.testi.pagina) { riscrivi(c, false); } else { ricarica(); } });
    });
    x.addEventListener('click', chiudiNovita);
    d.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); if (!x.disabled) { chiudiNovita(); } return; }
      if (ev.key !== 'Tab') { return; }
      var primo = x, ultimo = agg, f = document.activeElement;   /* il fuoco gira solo dentro il riquadro */
      if (ev.shiftKey && (f === primo || f === scheda)) { ev.preventDefault(); ultimo.focus(); }
      else if (!ev.shiftKey && f === ultimo) { ev.preventDefault(); primo.focus(); }
    });
    /* il fuoco va sul riquadro (niente anello sul pulsante col dito); da tastiera Tab porta a X e «Aggiorna dati» */
    var scheda = d.firstChild;
    scheda.focus({ preventScroll: true });
  }
  function chiudiNovita() {
    var d = el('app-novita');
    if (!d) { return; }
    fermati.forEach(function (n) { n.inert = false; n.removeAttribute('aria-hidden'); });
    fermati = [];
    document.documentElement.classList.remove('app-ferma');
    d.parentNode.removeChild(d);
    if (primaDelBanner && primaDelBanner.focus && document.contains(primaDelBanner)) { primaDelBanner.focus({ preventScroll: true }); }
    primaDelBanner = null;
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
    if (!inCima() || modaleAperta()) { return false; }
    for (var n = bersaglio; n && n.nodeType === 1; n = n.parentNode) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable) { return false; }
      if (n.scrollTop > 0) { return false; }               /* un riquadro interno già scorso */
    }
    return true;
  }
  /* l'elastico di iOS: più si tira, meno la pagina segue il dito */
  function elastico(d) {
    var h = window.innerHeight || 800;
    return (1 - 1 / (d * ELASTICO / h + 1)) * h;
  }
  var inizio = null, base = 0, avvisoNascosto = false, ultimoDy = 0;
  function tiraPerAggiornare() {
    document.addEventListener('touchstart', function (ev) {
      inizio = null; tirando = false;
      if (ev.touches.length !== 1 || !puoTirare(ev.target)) { return; }
      inizio = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
      /* con la pagina già aperta (aggiornamento in corso) si riprende da lì */
      base = y > 0 ? y : 0;
    }, { passive: true });
    document.addEventListener('touchmove', function (ev) {
      if (!inizio) { return; }
      if (ev.touches.length !== 1) { lascia(); return; }
      var dx = ev.touches[0].clientX - inizio.x, dy = ev.touches[0].clientY - inizio.y;
      if (!tirando) {
        if (!base && (dy <= 0 || Math.abs(dx) > dy)) {
          if (Math.abs(dx) > 6 || dy < -6) { inizio = null; }  /* scorre in giù o di lato: non è un tiro */
          return;
        }
        if (!base && dy < 3) { if (ev.cancelable) { ev.preventDefault(); } return; }
        if (!inCima()) { inizio = null; return; }
        tirando = true; scattato = occupato;
        var a = el('app-avviso');                         /* l'avviso lascia il posto alla pagina che scende */
        avvisoNascosto = !!a && !a.hidden && !occupato;
        if (avvisoNascosto) { a.hidden = true; }
        mossi = daMuovere();
        ora();
      }
      if (ev.cancelable) { ev.preventDefault(); }           /* niente rimbalzo di sistema: scende la pagina */
      ultimoDy = dy;
      if (fotogramma) { return; }
      fotogramma = requestAnimationFrame(function () {
        fotogramma = 0;
        if (!tirando) { return; }
        /* da pagina aperta l'elastico riparte dalla quota in cui era */
        var v = base ? Math.max(0, base + (ultimoDy > 0 ? elastico(ultimoDy) : ultimoDy)) : elastico(Math.max(ultimoDy, 0));
        sposta(v, 0);
        rotellaA(v);
        if (!scattato && v >= SOGLIA) { scattato = true; aggiorna('pagina'); }   /* parte già col dito giù */
      });
    }, { passive: false });
    function lascia() {
      if (!tirando) { inizio = null; return; }
      inizio = null; tirando = false;
      if (fotogramma) { cancelAnimationFrame(fotogramma); fotogramma = 0; }
      if (inAttesa) { var f = inAttesa; inAttesa = null; sposta(APERTA, 320); setTimeout(f, 330); return; }
      if (occupato) { sposta(APERTA, 320); return; }       /* resta aperta quanto basta per la rotellina */
      sposta(0, 400); ripulisci(420);
      if (avvisoNascosto) { setTimeout(function () { var a = el('app-avviso'); if (a) { a.hidden = false; } }, 300); }
    }
    document.addEventListener('touchend', lascia, { passive: true });
    document.addEventListener('touchcancel', lascia, { passive: true });
    /* tornando all'app (o, sul computer, alla finestra): stesso controllo dell'apertura, ogni volta; con la pagina
       aperta e a schermo, di nuovo ogni 5 minuti */
    function ricontrolla(ritorno) {
      if (document.visibilityState !== 'visible' || occupato) { return; }
      if (ritorno) { daQuando = Date.now(); }
      if (kitNuovo && inCima() && !modaleAperta()) { passaAllaVersioneNuova(); return; }
      cercaVersione();
      if (Date.now() - ultimoControllo < 4000) { return; }
      var token = leggi(CHIAVE_TOKEN);
      if (!token) { return; }
      leggiCopia().then(function (copia) { if (copia && viva()) { controllaNovita(token, copia); } });
    }
    document.addEventListener('visibilitychange', function () { ricontrolla(true); });
    window.addEventListener('focus', function () { ricontrolla(true); });
    setInterval(function () { if (viva()) { ricontrolla(false); } }, 5 * 60000);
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
    window.__trackappPronta = window.__trackappGen;
    pie(st.quando, st.verifica);
    tiraPerAggiornare();
    seguiVersioni();
    if (st.aperta) {
      /* riscritta durante un tiro: la pagina nuova parte dove era la vecchia, con la rotellina che gira, poi sale */
      occupato = true;
      sposta(APERTA, 0);
      gira();
      var fermo = el('trackapp-fermo');
      if (fermo) { fermo.parentNode.removeChild(fermo); }
      setTimeout(chiudi, 140);
    }
    if (st.scheda) {
      /* dati nuovi mostrati sul posto: si resta nella scheda in cui si era */
      var sch = el(st.scheda);
      if (sch && sch.getAttribute('aria-selected') !== 'true') { sch.click(); }
    }
    if (st.quieto) {
      /* niente animazioni d'ingresso (sono già «finite»); poi tornano quelle normali */
      setTimeout(function () { var q = el('trackapp-quieto'); if (q) { q.parentNode.removeChild(q); } }, 2500);
    }
    if (st.verifica) {
      leggiCopia().then(function (copia) { if (copia) { controllaNovita(leggi(CHIAVE_TOKEN), copia); } });
    }
    return;
  }

  /* ------------------------------------------------------------ disegnare la pagina */
  function disegna(copia, offline, opz) { scriviPagina(copia, offline, opz); }
  function scriviPagina(copia, verifica, opz) {
    opz = opz || {};
    var html = copia.testi.pagina || '';
    var A = opz.app || APP;
    var C = A.comune || '';   /* dove stanno i file comuni (../comune/); vuoto per una configurazione di prima del 19/12/2026 */
    var sel = document.querySelector('.dock[role="tablist"] [aria-selected="true"][id]');   /* la scheda a schermo */
    var stato = JSON.stringify({ app: A, quando: copia.quando, verifica: !!verifica, quieto: !!opz.quieto, aperta: !!opz.aperta,
      scheda: sel ? sel.id : null }).replace(/</g, '\\u003c');
    /* il foglio di stile dell'app in fondo alla testa: c'è già al primo disegno */
    var h = html.toLowerCase().lastIndexOf('</head>');
    if (h >= 0) { html = html.slice(0, h) + '<link rel="stylesheet" href="' + esc(C) + 'avvio.css">' + html.slice(h); }
    var i = html.toLowerCase().lastIndexOf('</body>');
    if (i < 0) { i = html.length; }
    var aggiunta = (h < 0 ? '<link rel="stylesheet" href="' + esc(C) + 'avvio.css">' : '') +
      (opz.quieto ? '<style id="trackapp-quieto">body *:not(.app-rot){animation-delay:-30s!important}</style>' : '') +
      (opz.aperta ? '<style id="trackapp-fermo">#bar,#main{transform:translate3d(0,' + APERTA + 'px,0)}</style>' + stratoHtml('gira', APERTA) : '') +
      '<script type="application/json" id="trackapp-stato">' + stato + '</script><script src="' + esc(C) + 'avvio.js"></script>';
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
        disegna(copia, !appena, { quieto: !!appena, aperta: appena === 'tira' });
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
