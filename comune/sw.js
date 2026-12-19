/* Service worker comune a tutte le app di Track-App.
   Ogni app ha un suo sw.js piccolo, generato da strumenti/costruisci.py, che mette in self.TRACKAPP la propria
   configurazione (progetto, versione, file del guscio, repository dei dati, risorse) e poi carica questo file.

   Tiene in cache solo il guscio della pagina (HTML, CSS, JS, icone) e i font, mai le risposte di GitHub con i dati
   (la copia dei dati la gestisce avvio.js, nella cache «trackdati»).
   Guscio: ogni versione dell'app ha la sua cache («trackapp-<progetto>-<versione>»), riempita all'installazione con i
   file presi da GitHub Pages saltando la cache HTTP del telefono (Pages la tiene 10 minuti); poi la pagina si serve da
   lì, senza mescolare file di versioni diverse. I file comuni (../comune/) stanno fuori dalla cartella dell'app ma
   passano da qui lo stesso, perché le richieste di una pagina controllata arrivano tutte a questo service worker.
   Il service worker nuovo si attiva subito (skipWaiting, clients.claim): avvio.js se ne accorge (controllerchange) e
   passa la pagina alla versione nuova senza ricaricare. Font: risposta dalla cache e aggiornamento in sottofondo.
   Immagini private del progetto (risorse, es. «locandine/»): una richiesta a <cartella dell'app>/locandine/x.jpg si
   serve scaricando <progetto>/locandine/x.jpg dal repository privato con il token del dispositivo (copia in
   «trackdati-segreti») e resta in «trackdati-risorse-<progetto>», che «Scollega» cancella.
   Fino al 19/12/2026 ogni app aveva la sua copia di avvio.js, avvio.css e lg.css: una pagina aperta con la versione
   vecchia li chiede ancora lì, e qui si servono quelli comuni (VECCHI). */
'use strict';
var C = self.TRACKAPP;
var CACHE = 'trackapp-' + C.progetto + '-' + C.versione;
var APP = { progetto: C.progetto, repo: C.repo, ramo: C.ramo, risorse: C.risorse || [] };
var FILE = C.file.map(function (f) { return new URL(f, self.location).href; });
var VECCHI = { 'avvio.js': '../comune/avvio.js', 'avvio.css': '../comune/avvio.css', 'lg.css': '../comune/lg.css' };
var URL_TOKEN = self.location.origin + '/__trackapp_token__';
var TIPI = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif' };

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILE.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (nomi) {
    var mio = self.registration.scope;
    return Promise.all(nomi.filter(function (n) { return n.indexOf('trackapp-') === 0 && n !== CACHE; }).map(function (n) {
      /* le cache vecchie di questa app: «trackapp-<progetto>-…», o (fino al 19/12/2026) «trackapp-<versione>» con i
         file dentro la cartella dell'app; quelle delle altre app non si toccano */
      if (n.indexOf('trackapp-' + C.progetto + '-') === 0) { return caches.delete(n); }
      if (/^trackapp-[0-9a-f]{12}$/.test(n)) {
        return caches.open(n).then(function (c) { return c.keys(); }).then(function (rq) {
          return rq.length && rq[0].url.indexOf(mio) === 0 ? caches.delete(n) : null;
        });
      }
      return null;
    }));
  }).then(function () { return self.clients.claim(); }));
});

function risorsa(rq, rel) {
  var nome = 'trackdati-risorse-' + APP.progetto;
  return caches.open(nome).then(function (c) {
    return c.match(rq.url).then(function (inCache) {
      if (inCache) { return inCache; }
      return caches.open('trackdati-segreti').then(function (s) { return s.match(URL_TOKEN); }).then(function (t) {
        return t ? t.text() : null;
      }).then(function (token) {
        if (!token) { return new Response('', { status: 404 }); }
        var url = 'https://api.github.com/repos/' + APP.repo + '/contents/' + (APP.progetto + '/' + rel).split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(APP.ramo);
        return fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw' } }).then(function (r) {
          if (!r.ok) { return new Response('', { status: r.status }); }
          return r.blob().then(function (b) {
            var est = rel.split('.').pop().toLowerCase();
            var risposta = new Response(b, { headers: { 'Content-Type': TIPI[est] || 'application/octet-stream' } });
            c.put(rq.url, risposta.clone());
            return risposta;
          });
        }, function () { return new Response('', { status: 504 }); });
      });
    });
  });
}

self.addEventListener('fetch', function (ev) {
  var rq = ev.request, url = new URL(rq.url);
  if (rq.method !== 'GET') { return; }
  var scope = self.registration.scope;
  var nostro = url.origin === self.location.origin && rq.url.indexOf(scope) === 0;
  if (nostro && APP.risorse && APP.risorse.length) {
    var rel = decodeURIComponent(url.pathname.slice(new URL(scope).pathname.length));
    if (rel.indexOf('..') < 0 && APP.risorse.some(function (p) { return rel.indexOf(p) === 0; })) {
      ev.respondWith(risorsa(rq, rel));
      return;
    }
  }
  var font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  var pulito = url.origin + url.pathname;
  var vecchio = nostro && VECCHI[pulito.slice(scope.length)];
  var comune = url.origin === self.location.origin && FILE.indexOf(pulito) >= 0;
  if (!font && !nostro && !comune) { return; }  /* api.github.com e tutto il resto: rete diretta, niente cache */
  var chiave = rq.mode === 'navigate' ? new Request(scope + 'index.html')
    : vecchio ? new Request(new URL(vecchio, self.location).href) : comune && url.search ? new Request(pulito) : rq;
  ev.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(chiave, { ignoreSearch: rq.mode === 'navigate' }).then(function (inCache) {
      /* il guscio in cache è quello di questa versione: non si aggiorna in sottofondo (lo fa la versione nuova) */
      if (inCache && !font) { return inCache; }
      var rete = fetch(vecchio ? chiave : rq).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) { c.put(chiave, r.clone()); }
        return r;
      }).catch(function () { return inCache; });
      if (inCache) { ev.waitUntil(rete); return inCache; }
      return rete;
    });
  }));
});
