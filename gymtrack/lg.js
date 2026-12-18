/* Kit comune delle dashboard: comportamenti condivisi (versione 2 «Sistema», 10/12/2026).
   NON si modifica dentro un progetto: copia canonica in template/lg/lg.js, ricopiata identica da `python3 template/lg/applica.py`.
   Tutto è opzionale e non salva dati: solo il tema scelto (localStorage in try/catch).
   LG.init({chiave})      tema chiaro/scuro (#tema), barra che diventa vetro allo scroll (#bar, #sentinella)
   LG.titolo(titolo, occhiello)  titolo grande (#lt-h, #lt-k) e titolo piccolo della barra (#bar-t)
   LG.segmenti(el,voci,attivo,cb)  controllo segmentato con pulsante che scorre (voci: [[valore, etichetta], ...])
   LG.segDOM(radice)      per i segmentati già nell'HTML: aggiunge il pulsante di vetro e lo posiziona
   LG.lenteSu(voce, ferma)  posiziona la lente della barra delle schede su una voce (schede che sono link)
   LG.posSeg(el) / LG.posSegAll()  riposiziona il pulsante dei segmentati
   LG.dock({schede:[...], attiva, prefissoTab:'t-', prefissoPan:'p-', cambia:function(scheda){}})
                          barra delle schede con lente: aria, tastiera (frecce), pannelli, titolo grande dalla scheda (o da titoli:{scheda:testo});
                          restituisce {vai(scheda, focus), lente(ferma), attiva()} */
(function (global) {
  'use strict';
  var RM = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, attr, testo) {
    var e = document.createElement(tag);
    for (var k in attr) if (Object.prototype.hasOwnProperty.call(attr, k)) e.setAttribute(k, attr[k]);
    if (testo != null) e.textContent = testo;
    return e;
  }
  if (!RM) document.documentElement.classList.add('anim');

  function posSeg(el) {
    var t = el.querySelector('.thumb'), p = el.querySelector('button[aria-pressed="true"]');
    if (!t || !p || !p.offsetWidth) return;
    el.style.setProperty('--x', p.offsetLeft + 'px'); el.style.setProperty('--w', p.offsetWidth + 'px');
    if (!el._ok) { el._ok = true; el.classList.add('still'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('still'); }); }); }
  }
  function posSegAll() { var l = document.querySelectorAll('.seg'); for (var i = 0; i < l.length; i++) posSeg(l[i]); }
  function segmenti(el, voci, attivo, cb) {
    var chiave = voci.map(function (v) { return v[0]; }).join('|');
    el._cb = cb;
    if (el._k !== chiave) {
      el._k = chiave; while (el.firstChild) el.removeChild(el.firstChild); el._ok = false;
      el.appendChild(h('i', { 'class': 'thumb', 'aria-hidden': 'true' }));
      voci.forEach(function (v) {
        var b = h('button', { type: 'button', 'data-v': v[0] }, v[1]);
        b.addEventListener('click', function () { el._cb(v[0]); });
        el.appendChild(b);
      });
    }
    var bs = el.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) bs[i].setAttribute('aria-pressed', bs[i].getAttribute('data-v') === attivo);
    posSeg(el);
  }

  /* segmentati già scritti nell'HTML (ad ogni nuovo disegno): aggiunge il pulsante di vetro e lo posiziona */
  function segDOM(radice) {
    var l = (radice || document).querySelectorAll('.seg'), i, el;
    for (i = 0; i < l.length; i++) {
      el = l[i];
      if (!el.querySelector('.thumb')) { el.insertBefore(h('i', { 'class': 'thumb', 'aria-hidden': 'true' }), el.firstChild); el._ok = false; }
      posSeg(el);
    }
  }

  /* posiziona la lente della barra delle schede sulla voce attiva (anche per schede che sono link) */
  function lenteSu(att, ferma) {
    var l = att && att.parentNode && att.parentNode.querySelector('.lens'); if (!l || !att.offsetWidth) return;
    if (ferma) l.classList.add('still');
    l.style.setProperty('--x', att.offsetLeft + 'px'); l.style.setProperty('--w', att.offsetWidth + 'px');
    if (ferma) requestAnimationFrame(function () { requestAnimationFrame(function () { l.classList.remove('still'); }); });
  }

  function titolo(t, k) {
    var h = $('lt-h'), b = $('bar-t'), o = $('lt-k');
    if (h && t != null) { h.textContent = t; if (!RM) { h.parentNode.style.animation = 'none'; void h.offsetWidth; h.parentNode.style.animation = ''; } }
    if (b && t != null) b.textContent = t;
    if (o && k != null) o.textContent = k;
  }

  var docks = [];
  function dock(o) {
    var schede = o.schede, tp = o.prefissoTab || 't-', pp = o.prefissoPan || 'p-', corrente = o.attiva || schede[0];
    function lente(ferma) { lenteSu($(tp + corrente), ferma); }
    function vai(t, focus) {
      if (schede.indexOf(t) < 0) return;
      corrente = t;
      schede.forEach(function (k) {
        var p = $(pp + k); if (p) p.hidden = k !== t;
        var b = $(tp + k); b.setAttribute('aria-selected', k === t); b.tabIndex = k === t ? 0 : -1;
      });
      lente(false);
      var nb = $(tp + t), sp = nb && nb.querySelector('span');
      titolo(o.titoli && o.titoli[t] != null ? o.titoli[t] : (sp ? sp.textContent : null), o.occhielli ? o.occhielli[t] : null);
      if (focus) $(tp + t).focus();
      if (o.cambia) o.cambia(t);
    }
    schede.forEach(function (k, i) {
      var b = $(tp + k);
      b.addEventListener('click', function () { vai(k); });
      b.addEventListener('keydown', function (ev) {
        var d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (d) { ev.preventDefault(); vai(schede[(i + d + schede.length) % schede.length], true); }
      });
      b.setAttribute('aria-selected', k === corrente); b.tabIndex = k === corrente ? 0 : -1;
      var p = $(pp + k); if (p) p.hidden = k !== corrente;
    });
    var api = { vai: vai, lente: lente, attiva: function () { return corrente; } };
    docks.push(api);
    lente(true);
    var b0 = $(tp + corrente), s0 = b0 && b0.querySelector('span');
    titolo(o.titoli && o.titoli[corrente] != null ? o.titoli[corrente] : (s0 ? s0.textContent : null), o.occhielli ? o.occhielli[corrente] : null);
    return api;
  }

  function init(o) {
    var chiave = (o && o.chiave) || 'tracker', r = document.documentElement;
    try { var tm = localStorage.getItem(chiave + '-tema'); if (tm === 'dark' || tm === 'light') r.setAttribute('data-theme', tm); } catch (e) { /* ok */ }
    var bt = $('tema');
    if (bt) bt.addEventListener('click', function () {
      var att = r.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      var nuovo = att === 'dark' ? 'light' : 'dark'; r.setAttribute('data-theme', nuovo);
      try { localStorage.setItem(chiave + '-tema', nuovo); } catch (e) { /* ok */ }
    });
    var bar = $('bar'), sen = $('sentinella');
    if (bar && sen && 'IntersectionObserver' in global) new IntersectionObserver(function (en) { bar.classList.toggle('scrolled', !en[0].isIntersecting); }).observe(sen);
    var tr = null;
    function riposiziona() { posSegAll(); docks.forEach(function (d) { d.lente(true); }); }
    addEventListener('resize', function () { clearTimeout(tr); tr = setTimeout(riposiziona, 80); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(riposiziona);
  }

  global.LG = { init: init, titolo: titolo, lenteSu: lenteSu, segmenti: segmenti, segDOM: segDOM, posSeg: posSeg, posSegAll: posSegAll, dock: dock, rm: RM };
})(window);
