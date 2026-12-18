/* Kit comune delle app (PWA): service worker. NON si modifica dentro un progetto (copia canonica in template/pwa/).
   costruisci.py sostituisce VERSIONE e FILE. Tiene in cache solo il guscio della pagina (HTML, CSS, JS, icone) e i font:
   mai le risposte di GitHub, che portano i dati (la copia dei dati la gestisce avvio.js sul dispositivo).
   Strategia: risposta subito dalla cache e aggiornamento in sottofondo; la versione nuova vale dalla prossima apertura. */
'use strict';
var VERSIONE = "9a09191acfdc";
var FILE = ["./", "index.html", "app.css", "avvio.js", "manifest.webmanifest", "icona.svg", "apple-touch-icon.png", "icona-192.png", "icona-512.png", "calcolo.js", "lg.js", "dashboard.js", "pwa.js"];
var CACHE = 'trackapp-' + VERSIONE;

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILE); }).then(function () { return self.skipWaiting(); }));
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
self.addEventListener('fetch', function (ev) {
  var rq = ev.request, url = new URL(rq.url);
  if (rq.method !== 'GET') { return; }
  var font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  var nostro = url.origin === self.location.origin && rq.url.indexOf(self.registration.scope) === 0;
  if (!font && !nostro) { return; }           /* api.github.com e tutto il resto: rete diretta, niente cache */
  var chiave = rq.mode === 'navigate' ? new Request(self.registration.scope + 'index.html') : rq;
  ev.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(chiave, { ignoreSearch: rq.mode === 'navigate' }).then(function (inCache) {
      var rete = fetch(rq).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) { c.put(chiave, r.clone()); }
        return r;
      }).catch(function () { return inCache; });
      if (inCache) { ev.waitUntil(rete); return inCache; }
      return rete;
    });
  }));
});
