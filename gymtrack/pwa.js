/* GymTrack nell'app (PWA su GitHub Pages): ritocchi che valgono solo fuori da claude.ai, caricati dopo dashboard.js.
   Fuori da claude.ai non c'è né il database della pagina né i commenti: «Registra allenamento» apre il menu Condividi
   del telefono con il messaggio pronto (da lì si sceglie l'app di Claude), oppure, dove non c'è, lo copia negli appunti
   da incollare nella chat. I dati li scrive sempre Claude nel CSV, come prima. */
(function () {
  'use strict';
  if (typeof claude !== 'undefined') { return; }
  var $ = function (s) { return document.querySelector(s); };
  function stato(testo, errore) {
    var p = $('#reg-s');
    if (p) { p.textContent = testo; p.classList.toggle('err', !!errore); }
  }
  function copia(testo) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(testo).then(function () { stato('Copiato: incollalo nella chat con Claude.'); },
        function () { stato('Copia non riuscita: usa «Copia il messaggio» qui sotto.', true); });
    }
    stato('Usa «Copia il messaggio» qui sotto e incollalo nella chat con Claude.', true);
    return Promise.resolve();
  }
  window.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('#reg-b') : null;
    if (!b) { return; }
    e.stopImmediatePropagation();
    var tx = $('#msg-t'), testo = tx ? tx.value : '';
    if (!testo) { return; }
    if (navigator.share) {
      navigator.share({ text: testo }).then(function () { stato('Inviato: Claude lo registra nel CSV e lo vedi qui alla prossima apertura.'); },
        function (err) { if (!err || err.name !== 'AbortError') { copia(testo); } });
    } else { copia(testo); }
  }, true);
  /* il testo della scheda «Messaggio per Claude» parla del database di claude.ai: qui si spiega il giro giusto */
  var frase = document.querySelector('#msg .frase');
  if (frase) { frase.textContent = '«Registra allenamento» apre Condividi con il messaggio pronto: scegli Claude. Oppure copialo e incollalo nella chat.'; }
  var pie = document.querySelector('.pie');
  if (pie) {
    Array.prototype.forEach.call(pie.childNodes, function (n) {
      if (n.nodeType === 3 && n.textContent.indexOf('Pagina di sola lettura') === 0) {
        n.textContent = 'App di sola lettura: i dati arrivano da allenamenti.csv, corse.csv e scheda.csv nel repository privato. ' +
          'Gli allenamenti si registrano scrivendoli a Claude (anche con «Registra allenamento», che prepara il messaggio).';
      }
    });
  }
})();
