/* Kit comune delle app (PWA): service worker. NON si modifica dentro un progetto (copia canonica in template/pwa/).
   costruisci.py sostituisce VERSIONE, FILE e APP. Tiene in cache solo il guscio della pagina (HTML, CSS, JS, icone) e
   i font, mai le risposte di GitHub con i dati (la copia dei dati la gestisce avvio.js, in «trackdati»).
   Strategia per il guscio: ogni versione ha la sua cache, riempita all'installazione con i file presi da GitHub
   saltando la cache HTTP del telefono (GitHub Pages la tiene 10 minuti); poi la pagina si serve da lì, senza
   mescolare file di versioni diverse. Il service worker nuovo si attiva subito (skipWaiting, clients.claim):
   avvio.js se ne accorge (controllerchange) e passa la pagina alla versione nuova senza ricaricare. I font:
   risposta dalla cache e aggiornamento in sottofondo.
   Immagini private del progetto (APP.risorse, es. «locandine/»): una richiesta a <cartella dell'app>/locandine/x.jpg
   si serve scaricando <progetto>/locandine/x.jpg dal repository privato con il token del dispositivo (copia in
   «trackdati-segreti») e resta in «trackdati-risorse-<progetto>», che «Scollega» cancella. */
'use strict';
var VERSIONE = "8a566a092efb";
var FILE = ["./", "index.html", "lg.css", "avvio.css", "avvio.js", "manifest.webmanifest", "icona.svg", "apple-touch-icon.png", "icona-192.png", "icona-512.png"];
var APP = {"progetto": "cinetrack", "repo": "Micheleee16/Track", "ramo": "main", "risorse": ["locandine/"]};
var CACHE = 'trackapp-' + VERSIONE;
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
      /* ogni app ha la sua cartella: si cancellano solo le cache vecchie di questa (stesso prefisso di scope) */
      return caches.open(n).then(function (c) { return c.keys(); }).then(function (rq) {
        return rq.length && rq[0].url.indexOf(mio) === 0 ? caches.delete(n) : null;
      });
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
  if (!font && !nostro) { return; }           /* api.github.com e tutto il resto: rete diretta, niente cache */
  var chiave = rq.mode === 'navigate' ? new Request(scope + 'index.html') : rq;
  ev.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(chiave, { ignoreSearch: rq.mode === 'navigate' }).then(function (inCache) {
      /* il guscio in cache è quello di questa versione: non si aggiorna in sottofondo (lo fa la versione nuova) */
      if (inCache && !font) { return inCache; }
      var rete = fetch(rq).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) { c.put(chiave, r.clone()); }
        return r;
      }).catch(function () { return inCache; });
      if (inCache) { ev.waitUntil(rete); return inCache; }
      return rete;
    });
  }));
});
