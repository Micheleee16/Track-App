/* GymTrack: disegna la pagina dal JSON #dati (preparato da render.py). Rifatta da zero l'11/12/2026 sul modello di
   MacroTrack e dell'app Fitness di Apple: settimana e giorni in una scheda, tre anelli, scheda da usare in sala,
   esercizi con la forza stimata (elenco e dettaglio), cardio con la regola dell'utente, corse, muscolo e dieta, diario
   con il calendario. Tre schede (dock): Oggi, Progressi, Diario. La settimana scelta (scheda in alto) filtra anelli,
   numeri, muscoli e cardio; la scheda in sala è sempre quella di oggi.
   Nel browser restano solo preferenze di vista e la BOZZA della scheda di oggi (localStorage, in try/catch): i dati
   veri li scrive Claude nel CSV quando riceve il messaggio «Registra allenamento». */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('dati').textContent);
  var root = document.documentElement;
  var anim = root.classList.contains('anim');
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ------------------------------------------------------------- basi */
  var GG = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
  var GL = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  function nf(v, d) {
    if (v === null || v === undefined || isNaN(v)) { return '–'; }
    d = d || 0;
    return Number(v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
  }
  function n1(v) { return v === null || v === undefined ? '–' : nf(v, Math.abs(v % 1) > 1e-9 ? 1 : 0); }
  function n2(v) { return v === null || v === undefined ? '–' : nf(v, Math.abs(v * 10 % 1) > 1e-9 ? 2 : Math.abs(v % 1) > 1e-9 ? 1 : 0); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dt(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function piu(s, n) { var d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function wd(s) { return (dt(s).getUTCDay() + 6) % 7; }
  function giorni(a, b) { return Math.round((dt(b) - dt(a)) / 864e5); }
  function lungo(s) { var d = dt(s); return GL[wd(s)] + ' ' + d.getUTCDate() + ' ' + MESI[d.getUTCMonth()]; }
  function breve(s) { var d = dt(s); return GG[wd(s)].toLowerCase() + ' ' + d.getUTCDate() + ' ' + MESI[d.getUTCMonth()].slice(0, 3); }
  function dataMese(s) { var d = dt(s); return d.getUTCDate() + ' ' + MESI[d.getUTCMonth()]; }
  function dm(s) { var d = dt(s); return d.getUTCDate() + ' ' + MESI[d.getUTCMonth()].slice(0, 3); }
  function maiusc(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function intervallo(a, b) {
    var x = dt(a), y = dt(b);
    if (x.getUTCMonth() === y.getUTCMonth()) { return x.getUTCDate() + '–' + y.getUTCDate() + ' ' + MESI[y.getUTCMonth()]; }
    return x.getUTCDate() + ' ' + MESI[x.getUTCMonth()].slice(0, 3) + ' – ' + y.getUTCDate() + ' ' + MESI[y.getUTCMonth()].slice(0, 3);
  }
  function plur(n, uno, molti) { return nf(n) + ' ' + (n === 1 ? uno : molti); }
  function quando(g) { return g === 0 ? 'oggi' : g === 1 ? 'ieri' : g + ' giorni fa'; }
  function nomeG(g) { return g === 'T' ? 'Tapis' : 'Giorno ' + g; }
  function minG(g) { return g === 'T' ? 'tapis' : 'giorno ' + g; }
  /* tacche «tonde» che coprono [lo, hi] */
  function scala(lo, hi, n) {
    if (hi - lo < 1e-9) { lo -= 5; hi += 5; }
    var grezzo = (hi - lo) / (n || 4), mag = Math.pow(10, Math.floor(Math.log10(grezzo)));
    var step = [1, 2, 2.5, 5, 10].map(function (c) { return c * mag; }).filter(function (s) { return grezzo <= s; })[0];
    var a = Math.floor(lo / step + 1e-9) * step, out = [];
    for (var v = a; v < hi + step - 1e-9; v += step) { out.push(Math.round(v * 100) / 100); }
    return out;
  }
  /* i grafici si disegnano alla larghezza reale della scheda */
  function larghezza(el, max) {
    var cs = getComputedStyle(el), w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return Math.max(260, Math.min(max || 760, Math.round(w || 600)));
  }
  var ora = new Date();
  function due(n) { return (n < 10 ? '0' : '') + n; }
  var OGGI = ora.getFullYear() + '-' + due(ora.getMonth() + 1) + '-' + due(ora.getDate());
  function largo() { return window.innerWidth >= 1000; }

  /* preferenze di vista (mai dati) */
  var CHIAVE = 'gymtrack:preferenze', pref = {};
  try { pref = JSON.parse(localStorage.getItem(CHIAVE) || '{}') || {}; } catch (e) { pref = {}; }
  function ricorda(k, v) { pref[k] = v; try { localStorage.setItem(CHIAVE, JSON.stringify(pref)); } catch (e) { /* niente */ } }

  /* indici */
  var SES = {};
  D.sessioni.forEach(function (s) { SES[s.d] = s; });
  var W = D.settimane;
  var EX = {};
  D.esercizi.forEach(function (m) { EX[m.k] = m; });
  var SCHEDE = ['oggi', 'progressi', 'diario'];
  var S = { tab: 'oggi', w: W.length - 1, ex: pref.ex || null, f: pref.f || '', q: '', dg: '', gs: D.prossimo, tutteTapis: false };
  if (D.gruppi.indexOf(S.f) < 0) { S.f = ''; }

  /* ------------------------------------------------------------ icone */
  var IC = {
    pesi: '<path d="M2 10h16M5.4 5.6v8.8M2.8 7.8v4.4M14.6 5.6v8.8M17.2 7.8v4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    cardio: '<path d="M2 11h3.5l2.2-5.6 3.8 10 2.4-4.4H18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    anelli: '<circle cx="10" cy="10" r="7.6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    muscolo: '<path d="M4.2 13.8c1.6-4.4 3.3-7.6 5.6-9.4 1.2-.9 2.6-.6 3 .6.3 1-.3 1.8-1.3 2.2L9.8 8c1.8.2 3.5 1 4.6 2.6 1.2 1.7.6 4.3-1.6 5.1-2.4.9-6.2.6-8.6-1.9Z" fill="currentColor"/>',
    costanza: '<path d="M3 17h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M5 14V9.5M8.3 14V6.5M11.7 14V8M15 14V4.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    forza: '<path d="M3 15.5 8 10l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 6h4v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    record: '<path d="m10 2 2.4 5 5.4.7-4 3.8 1 5.4L10 14.3 5.2 16.9l1-5.4-4-3.8 5.4-.7Z" fill="currentColor"/>',
    kg: '<path d="M7 6.5a3 3 0 1 1 6 0" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.2 6.5h9.6l1.8 10.5H3.4Z" fill="currentColor"/>',
    corsa: '<circle cx="12.6" cy="3.6" r="1.9" fill="currentColor"/><path d="m8.2 8.2 3-1.6 2.6 2.8 2.6.9M11.2 6.6 9.6 11l3 2.4-.9 4.4M9.6 11l-2.6 2.9-3.2-.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    tapis: '<path d="M2.5 15.5h13.8l1.2-2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.6" cy="3.4" r="1.7" fill="currentColor"/><path d="m8 7.6 2.4-1.3 2.2 2.4 2 .6M10.4 6.3l-1.2 3.5 2.4 1.9-.6 2.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    dieta: '<path d="M6.2 2v6c0 1.1.8 2 1.8 2.2V18M4.2 2v4.8M8.2 2v4.8M14.6 18V2c-2 .8-3.2 3.3-3.2 6.2v3.6h3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    diario: '<rect x="3" y="4" width="14" height="13" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 8.2h14M7 2.5v3M13 2.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    storia: '<path fill-rule="evenodd" d="M10 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm-.8 3.5v5.2l3.8 2.3.8-1.3-3-1.8V5.5Z" fill="currentColor"/>',
    msg: '<path d="M4 3.5h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z" fill="currentColor"/>',
    ok: '<path d="m4.5 10.5 3.6 3.6L15.6 6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    sx: '<path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    dx: '<path d="m7.5 4 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    giu: '<path d="m5 7.5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    lente: '<circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m13 13 4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  };
  function ic(nome, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 20 20" aria-hidden="true">' + IC[nome] + '</svg>'; }
  /* la lettera del giorno: sempre colore e lettera, mai solo colore */
  function badge(g, cls) { return '<span class="bd k-' + g + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + g + '</span>'; }
  function delta(diff, dec, unita, meglioSu) {
    if (diff === null || diff === undefined || isNaN(diff)) { return '<span class="dl">–</span>'; }
    var v = Math.round(diff * Math.pow(10, dec || 0)) / Math.pow(10, dec || 0);
    if (v === 0) { return '<span class="dl">= uguale</span>'; }
    var su = v > 0, cls = (su === (meglioSu !== false)) ? ' meglio' : ' peggio';
    return '<span class="dl' + cls + '"><i aria-hidden="true">' + (su ? '▲' : '▼') + '</i>' + (su ? '+' : '−') + nf(Math.abs(v), dec || 0) + (unita || '') + '</span>';
  }
  /* anello in stile Fitness: giro pieno = obiettivo; oltre, un secondo giro più scuro */
  function anello(pct, r, sw, cls, lato) {
    lato = lato || 2 * r + sw + 2;
    var c = lato / 2, p1 = Math.max(0, Math.min(pct, 100)), p2 = Math.max(0, Math.min(pct - 100, 100));
    var cerchio = function (classe, p) {
      return '<circle class="' + classe + '" cx="' + c + '" cy="' + c + '" r="' + r + '" stroke-width="' + sw + '" pathLength="100"' + (p !== null ? ' style="--p:' + p.toFixed(1) + '"' : '') + '/>';
    };
    return '<g class="' + (cls || '') + '" transform="rotate(-90 ' + c + ' ' + c + ')">' + cerchio('r-t', null) + (p1 > 0.4 ? cerchio('r-p', p1) : '') + (p2 > 0.4 ? cerchio('r-o', p2) : '') + '</g>';
  }
  function chip(k, r, stella) {
    var st = stella ? '<i class="stella" title="Record">★</i>' : '';
    if (k) { return '<span class="sc"><b>' + n2(k) + '</b><i>×</i><b>' + n1(r) + '</b>' + st + '</span>'; }
    return '<span class="sc nokg"><b>' + n1(r) + '</b> rip' + st + '</span>';
  }
  function chips(serie, best) {
    var segnata = false;
    return serie.map(function (x) {
      var s = !!best && !segnata && x[0] === best[0] && x[1] === best[1];
      segnata = segnata || s;
      return chip(x[0], x[1], s);
    }).join('');
  }
  function senzaKg(serie) { return !serie.some(function (x) { return x[0]; }); }

  /* ---------------------------------------------------------- tooltip */
  var tip = $('#tip');
  function posiziona(x, y) {
    var r = tip.getBoundingClientRect();
    var nx = Math.min(Math.max(8, x + 14), window.innerWidth - r.width - 8), ny = y - r.height - 14;
    if (ny < 8) { ny = y + 22; }
    tip.style.left = nx + 'px'; tip.style.top = ny + 'px';
  }
  function apriTip(el, x, y) { tip.textContent = el.getAttribute('data-tip'); tip.classList.add('v'); posiziona(x, y); }
  function chiudiTip() { tip.classList.remove('v'); }
  document.addEventListener('pointerover', function (e) { var t = e.target.closest && e.target.closest('[data-tip]'); if (t) { apriTip(t, e.clientX, e.clientY); } });
  document.addEventListener('pointermove', function (e) { if (tip.classList.contains('v')) { posiziona(e.clientX, e.clientY); } });
  document.addEventListener('pointerout', function (e) { if (e.target.closest && e.target.closest('[data-tip]')) { chiudiTip(); } });
  document.addEventListener('focusin', function (e) {
    var t = e.target.closest && e.target.closest('[data-tip]');
    if (t) { var b = t.getBoundingClientRect(); apriTip(t, b.left + b.width / 2, b.top); } else { chiudiTip(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { chiudiTip(); } });
  window.addEventListener('scroll', chiudiTip, { passive: true });

  /* numeri che contano fino al valore (solo con animazioni attive) */
  function conta(scope) {
    if (!anim) { return; }
    $$('[data-count]', scope).forEach(function (el) {
      var to = parseFloat(el.getAttribute('data-count')), d = parseInt(el.getAttribute('data-dec') || '0', 10);
      if (isNaN(to) || to === 0) { return; }
      var t0 = null, dur = 700;
      el.textContent = nf(0, d);
      function passo(ts) {
        if (t0 === null) { t0 = ts; }
        var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = nf(to * e, d);
        if (p < 1) { requestAnimationFrame(passo); } else { el.textContent = nf(to, d); }
      }
      requestAnimationFrame(passo);
    });
  }
  function scrivi(id, html) {
    var el = document.getElementById(id);
    el.hidden = false; el.innerHTML = html; conta(el);
    if (el.querySelector('.seg')) { LG.segDOM(el); }
    return el;
  }
  function testa(titolo, sotto, icona, cls, extra) {
    return '<div class="card-h"><div class="cat' + (cls ? ' ' + cls : '') + '">' + (icona ? ic(icona) : '') + '<h2>' + titolo + '</h2></div>' +
      (sotto ? '<span class="sub">' + sotto + '</span>' : '') + (extra || '') + '</div>';
  }
  function vuoto(titolo, testo) { return '<div class="vuoto"><b>' + titolo + '</b>' + (testo ? '<p>' + testo + '</p>' : '') + '</div>'; }

  /* ---------------------------------------------- settimana e giorni */
  function settimanaDi(d) {
    for (var i = 0; i < W.length; i++) { var g = giorni(W[i].lun, d); if (g >= 0 && g < 7) { return i; } }
    return -1;
  }
  function riassunto(s) {
    var p = [];
    if (s.f.length) {
      var serie = s.f.reduce(function (a, e) { return a + e.s.length; }, 0);
      p.push(plur(s.f.length, 'esercizio', 'esercizi'), plur(serie, 'serie', 'serie'));
    }
    var min = s.c.reduce(function (a, c) { return a + (c.min || 0); }, 0);
    if (min) { p.push(nf(min) + ' min di ' + (s.g === 'T' ? 'tapis' : 'cardio')); }
    return p;
  }
  function renderBarra() {
    var w = W[S.w];
    $('#settbar').innerHTML =
      '<button type="button" class="nb" data-sett="-1" aria-label="Settimana precedente"' + (S.w === 0 ? ' disabled' : '') + '><svg viewBox="0 0 20 20" aria-hidden="true">' + IC.sx + '</svg></button>' +
      '<div class="wk-t" aria-live="polite"><b>Settimana ' + w.num + '</b><small>' + intervallo(w.lun, piu(w.lun, 6)) + '</small>' +
      (S.w < W.length - 1 ? '<button type="button" class="chip sel ultima" data-ultima>Ultima</button>' : '') + '</div>' +
      '<button type="button" class="nb" data-sett="1" aria-label="Settimana successiva"' + (S.w === W.length - 1 ? ' disabled' : '') + '><svg viewBox="0 0 20 20" aria-hidden="true">' + IC.dx + '</svg></button>';
  }
  function renderStrip() {
    var w = W[S.w], h = '';
    for (var i = 0; i < 7; i++) {
      var d = piu(w.lun, i), s = SES[d], fut = d > OGGI;
      var lab = '<span class="wd-l">' + GG[i] + ' <b>' + dt(d).getUTCDate() + '</b></span>';
      if (s) {
        var et = maiusc(lungo(d)) + ', ' + D.giorni[s.g] + (s.g === 'T' ? '' : ' (giorno ' + s.g + ')') + ', ' + riassunto(s).join(', ');
        h += '<button type="button" class="wd' + (d === OGGI ? ' oggi' : '') + '" data-sessione="' + d + '" aria-label="' + esc(et + '. Apri nel diario') + '" data-tip="' + esc(et.replace(/, /g, '\n')) + '">' +
          lab + '<span class="wd-r">' + badge(s.g, 'lg') + '</span></button>';
      } else {
        h += '<span class="wd no' + (d === OGGI ? ' oggi' : '') + (fut ? ' fut' : '') + '" aria-label="' + esc(maiusc(lungo(d)) + (fut ? '' : ', nessun allenamento')) + '" role="img">' +
          lab + '<span class="wd-r">' + (d === OGGI ? '<i class="wd-o"></i>' : '<b class="wd-0">–</b>') + '</span></span>';
      }
    }
    $('#strip').innerHTML = h;
  }

  /* titolo e occhiello nella barra in alto */
  function titola() {
    if (S.tab === 'oggi') { LG.titolo('Oggi', maiusc(lungo(OGGI))); }
    else if (S.tab === 'progressi') { LG.titolo('Progressi', D.sessioni.length ? plur(D.esercizi.length, 'esercizio', 'esercizi') + ' in ' + plur(W.length, 'settimana', 'settimane') : 'GymTrack'); }
    else { LG.titolo('Diario', D.sessioni.length ? plur(D.sessioni.length, 'sessione', 'sessioni') + ' dal ' + dataMese(D.sessioni[0].d) : 'GymTrack'); }
  }

  /* ============================================================ OGGI */
  function cardioSett(w) {
    var post = w.post.filter(function (x) { return x[2] >= D.post_min; }).length;
    var ded = w.ded.some(function (x) { return x[1] >= D.ded_min; }) ? 1 : 0;
    return { post: Math.min(post, 3), ded: ded, parti: Math.min(post, 3) + ded };
  }
  function previsteTot() { var t = 0; for (var k in D.previste) { t += D.previste[k]; } return t; }

  function renderAnelli() {
    var w = W[S.w], c = cardioSett(w), prev = previsteTot() || 1, ultima = S.w === W.length - 1;
    var voci = [
      { k: 'k-mov', n: 'Allenamenti', v: w.ses, o: D.obiettivo, sotto: plur(w.pesi, 'con i pesi', 'con i pesi') + ' · ' + plur(w.tapis, 'tapis', 'tapis') },
      { k: 'k-ser', n: 'Serie di pesi', v: w.serie, o: prev, sotto: 'previste dalla scheda (un giro A, B, C)' },
      { k: 'k-car', n: 'Cardio', v: c.parti, o: 4, sotto: 'dopo i pesi ' + c.post + '/3 · giorno dedicato ' + c.ded + '/1' }
    ];
    var svg = '<svg class="rings" viewBox="0 0 168 168" role="img" aria-label="' + esc(voci.map(function (x) { return x.n + ' ' + x.v + ' su ' + x.o; }).join(', ')) + '">' +
      voci.map(function (x, i) { return anello(x.v * 100 / x.o, 72 - i * 19, 15, x.k, 168); }).join('') + '</svg>';
    var lista = voci.map(function (x) {
      return '<li class="' + x.k + '"><span class="rl-n">' + x.n + '</span><span class="rl-v"><b data-count="' + x.v + '">' + nf(x.v) + '</b><small>/' + nf(x.o) + '</small>' +
        (x.v >= x.o ? '<i class="ok" aria-label="obiettivo raggiunto">' + ic('ok') + '</i>' : '') + '</span><span class="rl-s">' + x.sotto + '</span></li>';
    }).join('');
    scrivi('anelli', testa(ultima ? 'Questa settimana' : 'Settimana ' + w.num, intervallo(w.lun, piu(w.lun, 6)), 'anelli', 'k-tint') +
      '<div class="ring-g">' + svg + '<ul class="rl">' + lista + '</ul></div>');
  }

  function ultimaSessione() {
    var l = D.sessioni;
    return l.length ? l[l.length - 1] : null;
  }
  function renderProssimo() {
    var pr = D.prossimo, voci = D.scheda[pr] || [], serie = voci.reduce(function (a, e) { return a + e.serie; }, 0);
    var u = ultimaSessione(), fatto = SES[OGGI];
    var h = testa('Prossimo allenamento', '', 'pesi', 'k-tint');
    if (D.cardio_prima) {
      h += '<div class="pr-h">' + badge('T', 'xl') + '<div><b class="pr-t">Solo cardio</b><span class="pr-s">almeno ' + D.ded_min + ' minuti di tapis, poi il giorno ' + pr + '</span></div></div>';
    } else {
      h += '<div class="pr-h">' + badge(pr, 'xl') + '<div><b class="pr-t">Giorno ' + pr + '</b><span class="pr-s">' + esc(D.giorni[pr] || '') + ' · ' + plur(voci.length, 'esercizio', 'esercizi') + ' · ' + plur(serie, 'serie', 'serie') + '</span></div></div>';
    }
    var righe = [];
    if (fatto) { righe.push(ic('ok') + '<span>Oggi hai già fatto: <b>' + esc(nomeG(fatto.g)) + '</b>, ' + esc(riassunto(fatto).join(', ')) + '.</span>'); }
    else if (u) { righe.push(ic('storia') + '<span>Ultimo allenamento <b>' + quando(giorni(u.d, OGGI)) + '</b>: ' + esc(minG(u.g)) + ', ' + breve(u.d) + '.</span>'); }
    righe.push(ic('cardio') + '<span>Dopo i pesi <b>' + D.post_min + ' minuti di cardio</b>; una volta a settimana <b>un\'ora di solo cardio</b>.</span>');
    righe.push(ic('anelli') + '<span>Rotazione: A → B → cardio → C → A.' + (D.cardio_prima ? ' Dopo il giorno B tocca al cardio.' : '') + '</span>');
    h += '<ul class="pr-l">' + righe.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ul>';
    if (!D.cardio_prima && voci.length) { h += '<button type="button" class="more" data-vai-scheda>Apri la scheda del giorno ' + pr + '</button>'; }
    scrivi('prossimo', h);
  }

  /* ---------------------------------------------- la scheda in sala
     Spunte e cifre sono una bozza nel browser; il dato vero lo salva Claude quando riceve il messaggio. */
  var commenti = null;
  try {
    if (typeof claude !== 'undefined' && claude && claude.use) {
      claude.use('comments').then(function (c) { commenti = c; }, function () { commenti = null; });
    }
  } catch (e) { commenti = null; }
  /* Cassetta della posta (database dell'artefatto, collezione «inbox»): «Registra allenamento» scrive qui subito e la
     pagina lo mostra in «Salvato, in attesa». Il CSV resta la fonte: Claude riporta la cassetta in allenamenti.csv
     (`gymtrack.py importa`) e poi segna i documenti come importati. Senza database si ricade sul commento a Claude. */
  var banca = null, inAttesa = [];
  try {
    if (typeof claude !== 'undefined' && claude && claude.use) {
      claude.use('db').then(function (d) { banca = d || null; if (banca) { seguiInbox(); } aggiornaInvio(); }, function () { banca = null; });
    }
  } catch (e) { banca = null; }
  function seguiInbox() {
    try {
      banca.collection('inbox').onSnapshot(function (snap) {
        inAttesa = snap.docs.filter(function (x) { return x.exists && x.data() && !x.data().importato && x.data().esercizi; })
          .map(function (x) { return x.data(); }).sort(function (a, b) { return a.data < b.data ? 1 : -1; });
        renderAttesa();
      }, function () { inAttesa = []; renderAttesa(); });
    } catch (e) { inAttesa = []; }
  }
  function chiaveBozza(g) { return 'gymtrack.ck3.' + OGGI + '.' + g; }
  function leggiBozza(g) { try { return JSON.parse(localStorage.getItem(chiaveBozza(g)) || 'null'); } catch (e) { return null; } }
  function salvaBozza(g, v) { try { localStorage.setItem(chiaveBozza(g), JSON.stringify(v)); } catch (e) { /* storage non disponibile */ } }
  function numero(v) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; }
  function fmt(n) { return String(n).replace('.', ','); }
  function rigaSerie(n) {
    return '<div class="srow"><span class="sn">' + n + '</span>' +
      '<input type="text" inputmode="decimal" class="in-kg" placeholder="kg" autocomplete="off" aria-label="Serie ' + n + ', carico in kg">' +
      '<input type="text" inputmode="numeric" class="in-rip" placeholder="rip" autocomplete="off" aria-label="Serie ' + n + ', ripetizioni">' +
      '<button type="button" class="ok-set" aria-pressed="false" aria-label="Conferma la serie ' + n + '">' + ic('ok') + '</button></div>';
  }
  function htmlLista(g) {
    var voci = D.scheda[g] || [], tot = 0;
    var li = voci.map(function (e, i) {
      tot += e.serie;
      var last = e.last, best = null;
      if (last) { last.s.forEach(function (x) { if (x[0] && x[1] && (!best || x[0] * (1 + x[1] / 30) > best[0] * (1 + best[1] / 30))) { best = x; } }); }
      var base = e.gr + (best ? ' · ultima ' + n2(best[0]) + ' × ' + n1(best[1]) : '');
      var ult = last
        ? '<p class="last"><span class="lbl">Ultima volta · ' + breve(last.d) + (last.g !== g ? ' (' + minG(last.g) + ')' : '') + '</span>' + chips(last.s) + (senzaKg(last.s) ? '<span class="dim">carico non annotato</span>' : '') + '</p>'
        : '<p class="last"><span class="lbl">Mai fatto finora</span></p>';
      var righe = '';
      for (var n = 1; n <= e.serie; n++) { righe += rigaSerie(n); }
      return '<li class="ex gl" data-i="' + i + '" data-ex="' + esc(e.n) + '" data-base="' + esc(base) + '">' +
        '<button type="button" class="exh" aria-expanded="false"><span class="cnt" aria-hidden="true">0/' + e.serie + '</span>' +
        '<span class="exn">' + esc(e.n) + '<small>' + esc(base) + '</small></span>' + ic('giu', 'chev') + '</button>' +
        '<div class="exw"><div class="exb">' + ult + '<p class="goal"><span class="lbl">Oggi</span>' + esc(e.sugg) + '</p>' +
        '<div class="shead" aria-hidden="true"><span></span><span>kg</span><span>rip</span><span></span></div>' + righe +
        '<div class="ckact"><button type="button" class="mini sub-set">− Serie</button><button type="button" class="mini add-set">+ Serie</button></div></div></div></li>';
    }).join('');
    return '<div class="chk" data-d="' + g + '" hidden><div class="prog"><span class="pn">0 di ' + voci.length + ' esercizi</span><span class="meter"><i></i></span></div>' +
      '<ol class="ckl">' + li + '</ol><p class="regnote"></p></div>';
  }
  function righeDi(li) { return $$('.srow', li); }
  function valida(r) {
    var kg = numero(r.querySelector('.in-kg').value), rip = parseInt(r.querySelector('.in-rip').value, 10);
    return (kg !== null && kg >= 0 && rip > 0) ? { kg: kg, rip: rip } : null;
  }
  function fatta(r) { return r.querySelector('.ok-set').getAttribute('aria-pressed') === 'true'; }
  function segna(r, on) { r.querySelector('.ok-set').setAttribute('aria-pressed', on ? 'true' : 'false'); r.classList.toggle('ok', on); }
  function rinumera(li) {
    var rr = righeDi(li);
    rr.forEach(function (r, i) {
      var n = i + 1;
      r.querySelector('.sn').textContent = n;
      r.querySelector('.in-kg').setAttribute('aria-label', 'Serie ' + n + ', carico in kg');
      r.querySelector('.in-rip').setAttribute('aria-label', 'Serie ' + n + ', ripetizioni');
      r.querySelector('.ok-set').setAttribute('aria-label', 'Conferma la serie ' + n);
    });
    li.querySelector('.sub-set').disabled = rr.length < 2;
  }
  function aggiungiRiga(li, kg, rip, ok) {
    var rr = righeDi(li), ultima = rr[rr.length - 1], r = ultima.cloneNode(true);
    ultima.parentNode.insertBefore(r, ultima.nextSibling);
    r.querySelector('.in-kg').value = kg || ''; r.querySelector('.in-rip').value = rip || '';
    segna(r, !!ok);
    rinumera(li);
    return r;
  }
  function voce(lista, li) { return D.scheda[lista.getAttribute('data-d')][+li.getAttribute('data-i')]; }
  function suggerisci(lista, li) {  /* le cifre dell'ultima volta come punto di partenza: contano solo se tocchi ✓ */
    var e = voce(lista, li), ultime = e.last ? e.last.s : [];
    righeDi(li).forEach(function (r, i) {
      var x = ultime[i] || ultime[ultime.length - 1];
      if (x && x[0] !== null && x[0] !== undefined) { r.querySelector('.in-kg').value = fmt(x[0]); r.querySelector('.in-rip').value = x[1] || ''; }
    });
  }
  function completo(li) { var rr = righeDi(li); return rr.length > 0 && rr.every(fatta); }
  function messaggio(lista) {
    var righe = [], avvisi = [];
    $$('.ex', lista).forEach(function (li) {
      var buone = [], nonConf = false;
      righeDi(li).forEach(function (r) {
        var v = valida(r);
        if (fatta(r) && v) { buone.push(fmt(v.kg) + ' kg x ' + v.rip + ' rip'); } else { nonConf = true; }
      });
      if (buone.length) { righe.push(li.getAttribute('data-ex') + ': ' + buone.join('; ')); }
      if (buone.length && nonConf) { avvisi.push(li.getAttribute('data-ex')); }
    });
    var g = lista.getAttribute('data-d');
    return { n: righe.length, avvisi: avvisi, testo: righe.length ? 'Allenamento di oggi, Giorno ' + g + ' (' + OGGI + '):\n' + righe.join('\n') : '' };
  }
  function datiInvio(lista) {
    var esercizi = [];
    $$('.ex', lista).forEach(function (li) {
      var serie = [];
      righeDi(li).forEach(function (r) { var v = valida(r); if (fatta(r) && v) { serie.push([v.kg, v.rip]); } });
      if (serie.length) { esercizi.push({ n: li.getAttribute('data-ex'), s: serie }); }
    });
    return { data: OGGI, giorno: lista.getAttribute('data-d'), esercizi: esercizi, importato: false, inviato: new Date().toISOString() };
  }
  function sommario(li) {
    var v = righeDi(li).map(valida).filter(Boolean);
    if (!v.length) { return li.getAttribute('data-base'); }
    return 'Fatto: ' + v.map(function (x) { return fmt(x.kg) + ' × ' + x.rip; }).join(' · ');
  }
  function apri(lista, li, scorri) {
    $$('.ex', lista).forEach(function (x) {
      var on = x === li;
      x.classList.toggle('open', on);
      x.querySelector('.exh').setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    if (li && scorri) {
      setTimeout(function () { try { li.scrollIntoView({ block: 'nearest', behavior: anim ? 'smooth' : 'auto' }); } catch (e) { /* vecchi browser */ } }, anim ? 200 : 0);
    }
  }
  function primoDaFare(lista) {
    var tutti = $$('.ex', lista);
    for (var i = 0; i < tutti.length; i++) { if (!completo(tutti[i])) { return tutti[i]; } }
    return null;
  }
  function listaVisibile() { return $('.chk[data-d="' + S.gs + '"]'); }
  function aggiorna(lista) {
    var fatti = 0, esercizi = $$('.ex', lista);
    esercizi.forEach(function (li) {
      var ok = completo(li), rr = righeDi(li), cnt = li.querySelector('.cnt');
      li.classList.toggle('fatto', ok);
      li.querySelector('.exn small').textContent = ok ? sommario(li) : li.getAttribute('data-base');
      if (ok) { cnt.innerHTML = ic('ok'); } else { cnt.textContent = rr.filter(fatta).length + '/' + rr.length; }
      if (ok) { fatti++; }
    });
    lista.querySelector('.pn').textContent = fatti + ' di ' + esercizi.length + ' esercizi';
    lista.querySelector('.meter i').style.setProperty('--w', (esercizi.length ? fatti * 100 / esercizi.length : 0) + '%');
    var m = messaggio(lista);
    lista.querySelector('.regnote').textContent = !m.n
      ? 'Tocca ✓ su ogni serie che hai fatto: le cifre dell\'ultima volta contano solo se le confermi.'
      : (m.avvisi.length ? 'Serie senza ✓ in: ' + m.avvisi.join(', ') + '. Restano fuori dal messaggio.' : '');
    if (lista === listaVisibile()) { aggiornaInvio(); }
  }
  function salvaLista(lista) {
    var v = $$('.ex', lista).map(function (li) {
      return righeDi(li).map(function (r) { return [r.querySelector('.in-kg').value.trim(), r.querySelector('.in-rip').value.trim(), fatta(r) ? 1 : 0]; });
    });
    salvaBozza(lista.getAttribute('data-d'), { v: v, sent: lista.getAttribute('data-sent') || '' });
  }
  /* la barra di vetro in basso e la scheda «Messaggio per Claude» seguono la lista visibile */
  var statoInvio = { testo: '', errore: false };
  function stato(testo, errore) { statoInvio = { testo: testo, errore: !!errore }; aggiornaInvio(); }
  function aggiornaInvio() {
    var lista = listaVisibile(), reg = $('#reg'), b = $('#reg-b'), p = $('#reg-s');
    if (!lista || S.tab !== 'oggi') { reg.hidden = true; return; }
    var m = messaggio(lista), gia = !!m.n && lista.getAttribute('data-sent') === m.testo;
    reg.hidden = !m.n;
    b.disabled = !m.n || gia;
    b.textContent = gia ? 'Inviato ✓' : 'Registra allenamento';
    p.textContent = statoInvio.testo || (gia ? (banca ? 'Già salvato.' : 'Già inviato a Claude.') : plur(m.n, 'esercizio pronto', 'esercizi pronti') + ' · giorno ' + lista.getAttribute('data-d'));
    p.classList.toggle('err', !!statoInvio.errore);
    var tx = $('#msg-t');
    if (tx) { tx.value = m.testo; $('#msg-c').disabled = !m.n; }
  }
  function copiaTesto() {
    var tx = $('#msg-t');
    function seleziona() { tx.focus(); tx.select(); stato('Messaggio selezionato: copialo e incollalo nella chat con Claude.'); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(tx.value).then(function () { stato('Copiato: incollalo nella chat con Claude.'); }, seleziona);
        return;
      }
    } catch (e) { /* nessun accesso agli appunti */ }
    seleziona();
  }
  function invia() {
    var lista = listaVisibile(), bottone = $('#reg-b'), m = messaggio(lista);
    if (!m.n) { return; }
    var nonDisp = 'Invio diretto non disponibile qui: copia il messaggio (scheda «Messaggio per Claude») e incollalo nella chat.';
    if (banca) {
      var dati = datiInvio(lista);
      bottone.disabled = true; stato('Salvataggio…');
      Promise.resolve().then(function () { return banca.doc('inbox/' + dati.data + '_' + dati.giorno).set(dati); }).then(function () {
        lista.setAttribute('data-sent', m.testo);
        salvaLista(lista);
        stato('Salvato ✓ Lo vedi subito qui sotto; finisce in allenamenti.csv alla prossima sincronizzazione.');
      }).catch(function (e) {
        stato(e && e.code === 'resource_exhausted' ? 'Troppi invii ravvicinati: aspetta un attimo e riprova.' : 'Salvataggio non riuscito: riprova, oppure copia il messaggio e incollalo nella chat.', true);
        bottone.disabled = false;
      });
      return;
    }
    if (!commenti) { stato(nonDisp, true); return; }
    bottone.disabled = true; stato('Invio a Claude…');
    function errore(e) {
      var c = e && e.code;
      stato(c === 'consent_required' || c === 'forbidden' ? 'Permesso non dato: copia il messaggio e incollalo nella chat con Claude.'
        : c === 'rate_limited' ? 'Troppi invii ravvicinati: aspetta un attimo e riprova.' : nonDisp, true);
      bottone.disabled = false;
    }
    Promise.resolve().then(function () { return commenti.canSendToClaude(); }).then(function (puo) {
      if (puo !== 'available') { stato(nonDisp, true); bottone.disabled = false; return null; }
      return commenti.anchorFor(bottone).then(function (ancora) {
        return commenti.sendToClaude({ anchor: ancora, text: m.testo });
      }).then(function () {
        lista.setAttribute('data-sent', m.testo);
        salvaLista(lista);
        stato('Inviato a Claude ✓ Quando lo registra lo trovi nel Diario.');
      });
    }).catch(errore);
  }
  function renderScheda() {
    var giorniS = ['A', 'B', 'C'].filter(function (g) { return D.scheda[g]; });
    var box = $('#scheda');
    if (!giorniS.length) {
      box.innerHTML = '<div class="card gl">' + vuoto('Manca la scheda', 'Chiedi a Claude di creare scheda.csv.') + '</div>';
      return;
    }
    if (giorniS.indexOf(S.gs) < 0) { S.gs = giorniS[0]; }
    box.innerHTML = '<div class="seg dpick" role="group" aria-label="Scegli la scheda">' + giorniS.map(function (g) {
      return '<button type="button" class="k-' + g + '" data-gs="' + g + '" aria-pressed="' + (g === S.gs) + '">' + badge(g, 'sm') + 'Giorno ' + g +
        (g === D.prossimo ? '<small>' + (D.cardio_prima ? 'dopo il cardio' : 'prossimo') + '</small>' : '') + '</button>';
    }).join('') + '</div>' + giorniS.map(htmlLista).join('');
    LG.segDOM(box);
    $$('.chk', box).forEach(function (lista) {
      var g = lista.getAttribute('data-d'), st = leggiBozza(g);
      $$('.ex', lista).forEach(function (li, i) {
        if (st && st.v && st.v[i] && st.v[i].length) {
          var salvate = st.v[i], rr = righeDi(li);
          for (var k = rr.length - 1; k >= salvate.length; k--) { rr[k].parentNode.removeChild(rr[k]); }
          salvate.forEach(function (x, j) {
            var r = righeDi(li)[j] || aggiungiRiga(li);
            r.querySelector('.in-kg').value = x[0] || ''; r.querySelector('.in-rip').value = x[1] || ''; segna(r, !!x[2]);
          });
        } else {
          suggerisci(lista, li);
        }
        rinumera(li);
      });
      if (st && st.sent) { lista.setAttribute('data-sent', st.sent); }
      aggiorna(lista);
      lista.addEventListener('input', function () { aggiorna(lista); salvaLista(lista); });
    });
    mostraLista(S.gs, false);
  }
  function mostraLista(g, anima) {
    S.gs = g;
    $$('#scheda .dpick button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-gs') === g); });
    var seg = $('#scheda .dpick'); if (seg) { LG.posSeg(seg); }
    $$('#scheda .chk').forEach(function (l) {
      var on = l.getAttribute('data-d') === g;
      l.hidden = !on;
      if (on) {
        if (anima && anim) { l.style.animation = 'none'; void l.offsetWidth; l.style.animation = ''; }
        if (!$('.ex.open', l)) { var p = primoDaFare(l); if (p) { apri(l, p, false); } }
      }
    });
    var voci = D.scheda[g] || [];
    $('#scheda-sub').textContent = 'giorno ' + g + ' · ' + plur(voci.length, 'esercizio', 'esercizi') + ' · ' + plur(voci.reduce(function (a, e) { return a + e.serie; }, 0), 'serie', 'serie');
    statoInvio = { testo: '', errore: false };
    renderUltima();
    renderMsg();
    aggiornaInvio();
  }
  function renderUltima() {
    var g = S.gs, prec = D.sessioni.filter(function (s) { return s.g === g && s.f.length; });
    var h = testa('Ultima volta · giorno ' + g, '', 'storia', 'k-tint');
    if (!prec.length) { scrivi('ultima', h + vuoto('Mai fatto finora', 'La prima sessione del giorno ' + g + ' comparirà qui.')); return; }
    var s = prec[prec.length - 1];
    h += '<p class="u-d">' + maiusc(lungo(s.d)) + ' · ' + quando(giorni(s.d, OGGI)) + '</p><ul class="u-l">' + s.f.map(function (e) {
      return '<li><span>' + esc(e.n) + (e.r ? ' <span class="pill">Record</span>' : '') + '</span><span class="u-c">' + chips(e.s, e.r ? e.b : null) +
        (senzaKg(e.s) ? '<span class="dim">carico non annotato</span>' : '') + '</span></li>';
    }).join('') + '</ul>';
    scrivi('ultima', h);
  }
  function renderAttesa() {
    var box = $('#attesa');
    if (!box) { return; }
    box.hidden = !inAttesa.length;
    if (!inAttesa.length) { box.innerHTML = ''; return; }
    box.innerHTML = testa('Salvato, in attesa', 'non ancora nel CSV', 'ok', 'k-tint') + inAttesa.map(function (d) {
      return '<p class="u-d">' + maiusc(lungo(d.data)) + ' · Giorno ' + esc(d.giorno) + '</p><ul class="u-l">' + d.esercizi.map(function (e) {
        return '<li><span>' + esc(e.n) + '</span><span class="u-c">' + chips(e.s) + '</span></li>';
      }).join('') + '</ul>';
    }).join('') + '<p class="frase sm">Salvato nella pagina. Entra in allenamenti.csv, nei grafici e nel Diario alla prossima sincronizzazione di Claude.</p>';
  }
  function renderMsg() {
    scrivi('msg', testa('Messaggio per Claude', '', 'msg', 'k-tint') +
      '<p class="frase sm">«Registra allenamento» salva l\'allenamento nella pagina (poi Claude lo riporta nel CSV). Se non funziona, copia il messaggio e incollalo nella chat.</p>' +
      '<textarea class="regtext" id="msg-t" readonly rows="5" aria-label="Messaggio per Claude" placeholder="Il messaggio compare quando confermi la prima serie con ✓."></textarea>' +
      '<div class="ckact"><button type="button" class="mini" id="msg-c">Copia il messaggio</button><button type="button" class="mini" id="msg-r">Azzera la scheda</button></div>');
  }

  function renderOggi() { renderAnelli(); renderProssimo(); renderAttesa(); }

  /* ======================================================== PROGRESSI */
  function renderTiles() {
    var w = W[S.w], p = S.w > 0 ? W[S.w - 1] : null;
    $('#sett-sub').textContent = p ? 'confronto con la settimana ' + p.num : 'la prima settimana con dati';
    var vol;
    if (!w.vol) { vol = 'carichi non annotati'; }
    else if (w.skg) { vol = plur(w.skg, 'serie', 'serie') + ' senza carico annotato'; }
    else if (!p || !p.vol) { vol = 'somma di kg × rip'; }
    else if (p.skg) { vol = 'la settimana prima ha carichi non annotati'; }
    else { vol = delta((w.vol / p.vol - 1) * 100, 0, '%') + ' vs sett. ' + p.num; }
    var tiles = [
      { k: 'k-mov', ic: 'pesi', n: 'Allenamenti', v: '<b data-count="' + w.ses + '">' + w.ses + '</b><small>/' + D.obiettivo + '</small>', r: (p ? delta(w.ses - p.ses, 0) + ' vs sett. ' + p.num : plur(w.pesi, 'con i pesi', 'con i pesi')) },
      { k: 'k-ser', ic: 'muscolo', n: 'Serie di pesi', v: '<b data-count="' + w.serie + '">' + w.serie + '</b><small>/' + previsteTot() + '</small>', r: p ? delta(w.serie - p.serie, 0) + ' vs sett. ' + p.num : 'previste dalla scheda' },
      { k: 'k-kg', ic: 'kg', n: 'Kg sollevati', v: w.vol ? '<b data-count="' + w.vol + '">' + nf(w.vol) + '</b><small>kg</small>' : '<b>–</b>', r: vol, tip: 'Somma di carico × ripetizioni di tutte le serie con il carico annotato.' },
      { k: 'k-rec', ic: 'record', n: 'Record', v: '<b data-count="' + w.rec + '">' + w.rec + '</b>', r: w.rec ? 'esercizi con la forza stimata più alta di sempre' : 'nessun nuovo record', tip: 'Forza stimata: il massimale stimato dalla serie migliore, kg × (1 + rip/30). Record = la più alta di sempre, dalla seconda sessione con il carico.' }
    ];
    $('#tiles').innerHTML = tiles.map(function (t, i) {
      return '<div class="ti ' + t.k + '" style="--i:' + i + '"' + (t.tip ? ' data-tip="' + esc(t.tip) + '" tabindex="0"' : '') + '><span class="ti-h">' + ic(t.ic) + '<span>' + t.n + '</span></span>' +
        '<span class="ti-v">' + t.v + '</span><span class="ti-r">' + t.r + '</span></div>';
    }).join('');
    conta($('#tiles'));
  }
  function renderMuscoli() {
    var w = W[S.w], scalaM = 1;
    D.gruppi.forEach(function (gr) { scalaM = Math.max(scalaM, D.previste[gr] || 0, w.pg[gr] || 0); });
    var righe = D.gruppi.map(function (gr) {
      var f = w.pg[gr] || 0, pv = D.previste[gr] || 0, ok = pv && f >= pv;
      return '<li data-tip="' + esc(gr + ': ' + f + ' serie fatte, ' + pv + ' previste dalla scheda') + '" tabindex="0"><span class="m-n">' + gr + '</span>' +
        '<span class="m-t"><i style="--w:' + (f * 100 / scalaM).toFixed(1) + '%"></i>' + (pv ? '<b class="m-k" style="left:' + (pv * 100 / scalaM).toFixed(1) + '%"></b>' : '') + '</span>' +
        '<span class="m-v' + (ok ? ' ok' : '') + '"><b>' + f + '</b>/' + pv + (ok ? ' <i aria-label="fatte tutte">✓</i>' : '') + '</span></li>';
    }).join('');
    scrivi('muscoli', testa('Serie per muscolo', 'barra: fatte · tacca: previste', 'muscolo', 'k-ser') + '<ul class="mus">' + righe + '</ul>');
  }
  function renderCostanza() {
    var el = $('#costanza');
    if (!el.hidden && !el.innerHTML) { el.innerHTML = '<div class="chart"></div>'; }
    var piene = W.filter(function (w) { return w.ses >= D.obiettivo; }).length;
    var media = W.reduce(function (a, w) { return a + w.ses; }, 0) / W.length;
    var h = testa('Costanza', 'allenamenti a settimana', 'costanza', 'k-mov') +
      '<div class="gs"><span class="big"><b>' + nf(media, 1) + '</b><span>a settimana</span></span><span class="sub">' + plur(piene, 'settimana piena', 'settimane piene') + ' su ' + W.length + ' · obiettivo ' + D.obiettivo + '</span></div><div class="chart" id="cost-c"></div>';
    scrivi('costanza', h);
    var box = $('#cost-c'), Wd = larghezza(box), H = 150, ml = 4, mr = 26, mt = 12, mb = 24;
    var n = W.length, slot = (Wd - ml - mr) / n, bw = Math.min(34, slot * 0.62), top = Math.max(D.obiettivo, 5);
    var y = function (v) { return mt + (H - mt - mb) * (1 - v / top); };
    var s = '<svg viewBox="0 0 ' + Wd + ' ' + H + '" role="img" aria-label="Allenamenti per settimana: ' + esc(W.map(function (w) { return 'settimana ' + w.num + ' ' + w.ses; }).join(', ')) + '">';
    for (var t = 0; t <= top; t += 1) {
      if (t % (top > 6 ? 2 : 1)) { continue; }
      s += '<line class="grid" x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text class="ax" x="' + (Wd - mr + 6) + '" y="' + (y(t) + 4) + '">' + t + '</text>';
    }
    s += '<line class="target" x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + y(D.obiettivo) + '" y2="' + y(D.obiettivo) + '"/>';
    W.forEach(function (w, i) {
      var x = ml + slot * i + (slot - bw) / 2, h0 = Math.max(0, y(0) - y(w.ses));
      var et = 'Settimana ' + w.num + ' (' + intervallo(w.lun, piu(w.lun, 6)) + ')\n' + plur(w.ses, 'allenamento', 'allenamenti') + ' su ' + D.obiettivo;
      s += '<g class="hit' + (i === S.w ? ' sel' : '') + '" tabindex="0" role="button" data-settimana="' + i + '" data-tip="' + esc(et) + '" aria-label="' + esc(et.replace('\n', ': ')) + '">' +
        '<rect class="area" x="' + (ml + slot * i + 1) + '" y="' + mt + '" width="' + (slot - 2) + '" height="' + (H - mt - mb + 4) + '" rx="8"/>' +
        (w.ses ? '<rect class="cb' + (w.ses >= D.obiettivo ? ' pieno' : '') + '" x="' + x + '" y="' + y(w.ses) + '" width="' + bw + '" height="' + h0 + '" rx="' + Math.min(6, bw / 2) + '"/>' : '<rect class="cb0" x="' + x + '" y="' + (y(0) - 3) + '" width="' + bw + '" height="3" rx="1.5"/>') +
        '<text class="ax' + (i === S.w ? ' ax-s' : '') + '" x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (n > 10 ? w.num : 'S' + w.num) + '</text></g>';
    });
    box.innerHTML = s + '</svg>';
  }

  /* esercizi: elenco (ricerca e muscoli) e dettaglio con il grafico della forza stimata */
  var ORDINE = {};
  D.gruppi.forEach(function (g, i) { ORDINE[g] = i; });
  function conCarico(m) { return m.p.filter(function (p) { return p[4]; }); }
  function confronto(m) {
    var pp = conCarico(m);
    if (!pp.length) { return '<span class="dim">carichi non annotati</span>'; }
    var u = pp[pp.length - 1], stesso = pp.slice(0, -1).filter(function (p) { return p[1] === u[1]; });
    if (stesso.length) { return delta((u[4] / stesso[stesso.length - 1][4] - 1) * 100, 0, '%') + ' <span class="dim">vs ' + minG(u[1]) + '</span>'; }
    return '<span class="dim">' + (pp.length > 1 ? 'prima volta nel ' + minG(u[1]) : 'una sola misura') + '</span>';
  }
  function spark(m) {
    var v = conCarico(m).map(function (p) { return p[4]; });
    if (v.length < 2) { return '<span class="spk none" aria-hidden="true"></span>'; }
    var Wd = 64, H = 24, pad = 3, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), rng = (hi - lo) || 1;
    var pts = v.map(function (x, i) { return [pad + (Wd - 2 * pad) * i / (v.length - 1), H - pad - (H - 2 * pad) * (hi > lo ? (x - lo) / rng : 0.5)]; });
    return '<svg class="spk" viewBox="0 0 ' + Wd + ' ' + H + '" aria-hidden="true"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
      '<circle cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="2.6"/></svg>';
  }
  function eserciziFiltrati() {
    var q = S.q.trim().toLowerCase();
    return D.esercizi.filter(function (m) { return (!S.f || m.gr === S.f) && (!q || m.n.toLowerCase().indexOf(q) >= 0); })
      .sort(function (a, b) { return ((ORDINE[a.gr] === undefined ? 99 : ORDINE[a.gr]) - (ORDINE[b.gr] === undefined ? 99 : ORDINE[b.gr])) || a.n.localeCompare(b.n); });
  }
  function renderEsercizi() {
    var el = $('#esercizi');
    if (!el.innerHTML) {
      el.innerHTML = testa('Esercizi', D.esercizi.length + ' in tutto', 'forza', 'k-tint',
        '<button type="button" class="info" data-tip="Forza stimata: il massimale stimato dalla serie migliore di ogni sessione, kg × (1 + rip/30). Sale sia se aumenti i kg sia se fai più ripetizioni. Il confronto è con l\'ultima volta che hai fatto quell\'esercizio, in qualunque giorno." aria-label="Cos\'è la forza stimata">?</button>') +
        '<label class="search">' + ic('lente') + '<input type="search" id="q" placeholder="Cerca un esercizio" autocomplete="off" aria-label="Cerca un esercizio"></label>' +
        '<div class="chips fx" role="group" aria-label="Filtra per muscolo">' + [''].concat(D.gruppi).map(function (g) {
          return '<button type="button" class="chip" data-f="' + g + '" aria-pressed="' + (g === S.f) + '">' + (g || 'Tutti') + '</button>';
        }).join('') + '</div><div class="exl" id="exl"></div>';
    }
    renderListaEx();
  }
  function renderListaEx() {
    $$('#esercizi .chip[data-f]').forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-f') === S.f); });
    var l = eserciziFiltrati(), h = '', gr = null;
    if (!l.length) { $('#exl').innerHTML = vuoto('Nessun esercizio', 'Nessun esercizio con questo nome o muscolo.'); mostraDettaglio(); return; }
    if (largo() && (!S.ex || !l.some(function (m) { return m.k === S.ex; }))) { S.ex = l[0].k; }
    l.forEach(function (m) {
      if (!S.f && m.gr !== gr) { gr = m.gr; h += '<p class="grp">' + esc(gr) + '</p>'; }
      var pp = conCarico(m), u = pp.length ? pp[pp.length - 1] : null, rec = u && u[5];
      var tot = m.p.length;
      h += '<button type="button" class="exr" data-ex="' + esc(m.k) + '" aria-expanded="' + (m.k === S.ex) + '">' +
        '<span class="exr-n"><b>' + esc(m.n) + '</b>' + (rec ? '<span class="pill">Record</span>' : '') + '<small>' + plur(tot, 'sessione', 'sessioni') + (pp.length ? ' · record ' + n1(Math.round(Math.max.apply(null, pp.map(function (p) { return p[4]; })) * 10) / 10) + ' kg' : '') + '</small></span>' +
        spark(m) + '<span class="exr-v">' + (u ? '<b>' + n2(u[2]) + '<i>×</i>' + n1(u[3]) + '</b>' : '<b class="dim">–</b>') + '<small>' + confronto(m) + '</small></span>' + ic('dx', 'chev') + '</button>';
      if (!largo() && m.k === S.ex) { h += '<div class="exd-in" id="exd-in"></div>'; }
    });
    $('#exl').innerHTML = h;
    mostraDettaglio();
  }
  function htmlDettaglio(m) {
    var pp = conCarico(m), h = '';
    if (pp.length) {
      var u = pp[pp.length - 1], max = Math.max.apply(null, pp.map(function (p) { return p[4]; })), primo = pp[0][4];
      h += '<div class="gs"><span class="fl">Forza stimata · ultima volta</span><span class="big k-tint"><b>' + nf(u[4], 1) + '</b><span>kg</span></span>' +
        '<span class="sub">' + breve(u[0]) + ' · ' + n2(u[2]) + ' kg × ' + n1(u[3]) + ' rip · record ' + nf(max, 1) + ' kg' + (pp.length > 1 ? ' · dalla prima volta ' + delta((u[4] / primo - 1) * 100, 0, '%') : '') + '</span></div>';
      h += pp.length > 1 ? '<div class="chart" id="ex-c"></div><div class="legend lg-d">' + ['A', 'B', 'C'].filter(function (g) { return pp.some(function (p) { return p[1] === g; }); }).map(function (g) { return '<span>' + badge(g, 'sm') + 'giorno ' + g + '</span>'; }).join('') + '<span><i class="sw-rec"></i>record</span></div>'
        : '<p class="nota">Il grafico compare dalla seconda sessione con il carico annotato.</p>';
    } else {
      h += '<p class="nota">Carico non annotato in nessuna sessione: il grafico compare quando ci sono i kg.</p>';
    }
    var storia = m.p.slice().reverse().map(function (p) {
      var s = SES[p[0]], e = s && s.f.filter(function (x) { return x.n.toLowerCase() === m.k; })[0];
      var serie = e ? e.s : [];
      return '<li>' + badge(p[1], 'sm') + '<span class="h-d">' + breve(p[0]) + '</span><span class="h-c">' + chips(serie, p[5] && e ? e.b : null) +
        (senzaKg(serie) ? '<span class="dim">carico non annotato</span>' : '') + '</span><span class="h-v">' + (p[4] ? nf(p[4], 1) : '–') + '</span></li>';
    }).join('');
    return h + '<p class="fl st-h">Tutte le sessioni <span class="dim">· forza stimata in kg</span></p><ul class="hist">' + storia + '</ul>';
  }
  function graficoEx(box, m) {
    var pp = conCarico(m), Wd = larghezza(box), H = 190, ml = 6, mr = 40, mt = 14, mb = 26;
    var v = pp.map(function (p) { return p[4]; }), tt = scala(Math.min.apply(null, v), Math.max.apply(null, v));
    var lo = tt[0], hi = tt[tt.length - 1], d0 = pp[0][0], span = Math.max(1, giorni(d0, pp[pp.length - 1][0]));
    var x = function (d) { return ml + 10 + (Wd - ml - mr - 20) * giorni(d0, d) / span; };
    var y = function (val) { return mt + (H - mt - mb) * (1 - (val - lo) / ((hi - lo) || 1)); };
    var s = '<svg viewBox="0 0 ' + Wd + ' ' + H + '" role="img" aria-label="' + esc('Forza stimata di ' + m.n + ': da ' + nf(v[0], 1) + ' a ' + nf(v[v.length - 1], 1) + ' kg') + '">';
    tt.forEach(function (t) { s += '<line class="grid" x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text class="ax" x="' + (Wd - mr + 6) + '" y="' + (y(t) + 4) + '">' + n1(t) + '</text>'; });
    s += '<polyline class="ln" points="' + pp.map(function (p) { return x(p[0]).toFixed(1) + ',' + y(p[4]).toFixed(1); }).join(' ') + '"/>';
    pp.forEach(function (p, i) {
      var et = maiusc(breve(p[0])) + ' · ' + minG(p[1]) + '\n' + n2(p[2]) + ' kg × ' + n1(p[3]) + ' rip\nforza stimata ' + nf(p[4], 1) + ' kg' + (p[5] ? '\nrecord' : '');
      s += '<g class="hit pt-g" tabindex="0" data-tip="' + esc(et) + '" aria-label="' + esc(et.replace(/\n/g, ', ')) + '"><circle class="area" cx="' + x(p[0]) + '" cy="' + y(p[4]) + '" r="13"/>' +
        (p[5] ? '<circle class="rec-r" cx="' + x(p[0]) + '" cy="' + y(p[4]) + '" r="9"/>' : '') +
        '<circle class="pt k-' + p[1] + (i === pp.length - 1 ? ' ult' : '') + '" cx="' + x(p[0]) + '" cy="' + y(p[4]) + '" r="' + (i === pp.length - 1 ? 6 : 5) + '"/></g>';
    });
    s += '<text class="ax" x="' + ml + '" y="' + (H - 6) + '">' + dm(pp[0][0]) + '</text><text class="ax" x="' + (Wd - mr) + '" y="' + (H - 6) + '" text-anchor="end">' + dm(pp[pp.length - 1][0]) + '</text>';
    box.innerHTML = s + '</svg>';
  }
  function mostraDettaglio() {
    var m = S.ex ? EX[S.ex] : null, card = $('#dettaglio'), inl = $('#exd-in');
    if (!m || !eserciziFiltrati().some(function (x) { return x.k === m.k; })) { card.hidden = true; card.innerHTML = ''; $('#lato-ex').hidden = true; return; }
    var corpoH = htmlDettaglio(m);
    if (largo()) {
      $('#lato-ex').hidden = false;
      scrivi('dettaglio', testa(esc(m.n), esc(m.gr), 'forza', 'k-tint') + corpoH);
      var c = $('#ex-c', card); if (c) { graficoEx(c, m); }
    } else {
      card.hidden = true; card.innerHTML = ''; $('#lato-ex').hidden = true;
      if (inl) { inl.innerHTML = corpoH; var c2 = $('#ex-c', inl); if (c2) { graficoEx(c2, m); } }
    }
    fermaLati();
  }

  /* cardio della settimana: la regola dell'utente (15 min dopo ogni pesi, più un'ora di solo cardio) */
  function renderCardio() {
    var w = W[S.w], c = cardioSett(w);
    var righe = w.post.map(function (x) {
      var ok = x[2] >= D.post_min;
      return '<li>' + badge(x[1], 'sm') + '<span class="c-d">Dopo i pesi · ' + breve(x[0]) + '</span><span class="c-v">' + (x[2] ? nf(x[2]) + ' min' : 'nessuno') + '</span>' +
        '<span class="st ' + (ok ? 'good' : 'warning') + '"><i aria-hidden="true">' + (ok ? '✓' : '▲') + '</i>' + (ok ? 'Fatto' : 'mancano ' + (D.post_min - x[2]) + ' min') + '</span></li>';
    });
    for (var k = w.post.length; k < 3; k++) {
      righe.push('<li class="todo"><span class="bd sm k-x" aria-hidden="true">·</span><span class="c-d">Dopo i pesi · ' + (k + 1) + 'º allenamento</span><span class="c-v">' + D.post_min + ' min</span><span class="st"><i aria-hidden="true">○</i>Da fare</span></li>');
    }
    if (w.ded.length) {
      w.ded.forEach(function (x) {
        var ok = x[1] >= D.ded_min;
        righe.push('<li>' + badge('T', 'sm') + '<span class="c-d">Solo cardio · ' + breve(x[0]) + '</span><span class="c-v">' + nf(x[1]) + ' min</span>' +
          '<span class="st ' + (ok ? 'good' : 'warning') + '"><i aria-hidden="true">' + (ok ? '✓' : '▲') + '</i>' + (ok ? 'Fatto' : 'mancano ' + (D.ded_min - x[1]) + ' min') + '</span></li>');
      });
    } else {
      righe.push('<li class="todo"><span class="bd sm k-x" aria-hidden="true">·</span><span class="c-d">Solo cardio, un giorno</span><span class="c-v">' + D.ded_min + ' min</span><span class="st"><i aria-hidden="true">○</i>Da fare</span></li>');
    }
    scrivi('cardio', testa('Il cardio della settimana', c.parti + ' parti su 4', 'cardio', 'k-car') +
      '<div class="gs"><span class="big k-car"><b data-count="' + w.cmin + '">' + nf(w.cmin) + '</b><span>min in tutto</span></span></div>' +
      '<ul class="cl">' + righe.join('') + '</ul><p class="nota">Regola: ' + D.post_min + ' minuti dopo ogni allenamento con i pesi e un giorno di almeno un\'ora di solo cardio. Le due parti si contano separate.</p>');
  }
  function renderTapis() {
    var l = [];
    D.sessioni.forEach(function (s) { s.c.forEach(function (c) { if (c.n === 'Tapis roulant') { l.push({ s: s, c: c }); } }); });
    if (!l.length) { scrivi('tapis', testa('Tapis roulant', '', 'tapis', 'k-car') + vuoto('Nessuna sessione al tapis', '')); return; }
    l.reverse();
    var vis = S.tutteTapis ? l : l.slice(0, 6);
    var righe = vis.map(function (x) {
      var c = x.c, watch = (x.s.note || '').toLowerCase().indexOf('dati dell\'apple watch') === 0, dati = ['<b>' + nf(c.min) + '</b> min'];
      if (c.km !== null) { dati.push('<b>' + n2(c.km) + '</b> km'); }
      if (c.elev) { dati.push('<b>' + nf(c.elev) + '</b> m' + (c.km ? ' · ' + nf(c.elev / (c.km * 1000) * 100, 1) + '%' : '')); }
      if (c.kcal !== null) { dati.push('<b>' + nf(c.kcal) + '</b> kcal'); }
      return '<li>' + badge(x.s.g, 'sm') + '<span class="t-d">' + breve(x.s.d) + '</span><span class="t-v">' + dati.join(' · ') + '</span><span class="src' + (watch ? ' w' : '') + '">' + (watch ? 'Watch' : 'Tapis') + '</span></li>';
    }).join('');
    scrivi('tapis', testa('Tapis roulant', plur(l.length, 'sessione', 'sessioni'), 'tapis', 'k-car') + '<ul class="tl">' + righe + '</ul>' +
      (l.length > 6 ? '<button type="button" class="more" data-tutte-tapis>' + (S.tutteTapis ? 'Mostra meno' : 'Mostra tutte e ' + l.length) + '</button>' : '') +
      '<p class="nota">Elevazione e pendenza media (elevazione ÷ distanza) dal tapis, quasi sempre al massimo dell\'inclinazione. Kcal e km sono solo contesto: tapis e Watch misurano in modo diverso.</p>');
  }
  function renderCorse() {
    var C = D.corse, l = C.lista, st = C.stat;
    if (!l.length) { scrivi('corse', testa('Corse', '', 'corsa', 'k-run') + vuoto('Nessuna corsa', 'Le corse si registrano scrivendole a Claude.')); return; }
    var mini = [
      ['Corse', '<b data-count="' + st.n + '">' + st.n + '</b>', plur(st.continue, 'continua', 'continue')],
      ['Km totali', '<b>' + nf(st.km, 1) + '</b>', st.dur + ' di corsa'],
      ['Ultima', '<b>' + dm(l[l.length - 1].d) + '</b>', n2(l[l.length - 1].km) + ' km · ' + esc(l[l.length - 1].pt) + '/km'],
      ['Miglior passo', '<b>' + (st.migliore ? esc(st.migliore.pt) : '–') + '</b>', st.migliore ? n2(st.migliore.km) + ' km il ' + dm(st.migliore.d) : 'serve una corsa da 3 km']
    ].map(function (x) { return '<div class="mini-s"><span class="fl">' + x[0] + '</span><span class="ms-v">' + x[1] + '</span><span class="sub">' + x[2] + '</span></div>'; }).join('');
    var tutte = l.slice().reverse().map(function (c) {
      return '<li><span class="t-d">' + breve(c.d) + ' ' + dt(c.d).getUTCFullYear() + '</span><span class="t-v"><b>' + n2(c.km) + '</b> km · <b>' + esc(c.dur || '–') + '</b> · <b>' + esc(c.pt) + '</b>/km' +
        (c.fc ? ' · <b>' + nf(c.fc) + '</b> bpm' : '') + (c.note ? ' <span class="dim">' + esc(c.note) + '</span>' : '') + '</span><span class="src' + (c.tipo === 'continua' ? '' : ' w') + '">' + esc(c.tipo) + '</span></li>';
    }).join('');
    scrivi('corse', testa('Corse', intervallo(l[0].d, l[l.length - 1].d) + ' ' + dt(l[l.length - 1].d).getUTCFullYear() + ' · ' + plur(l.length, 'corsa', 'corse'), 'corsa', 'k-run') +
      '<div class="mini-g">' + mini + '</div><div class="chart" id="corse-c"></div>' +
      '<div class="legend"><span><i class="sw-co"></i>continua</span><span><i class="sw-al"></i>alternata (corsa e camminata)</span><span class="dim">in alto il passo più veloce</span></div>' +
      '<details class="tutte"><summary>Tutte le ' + l.length + ' corse' + ic('giu', 'chev') + '</summary><ul class="tl">' + tutte + '</ul></details>');
    graficoCorse($('#corse-c'), l);
  }
  function graficoCorse(box, l) {
    var pp = l.filter(function (c) { return c.passo; }), Wd = larghezza(box, 1100), H = Wd > 760 ? 230 : 200, ml = 6, mr = 46, mt = 12, mb = 26;
    var v = pp.map(function (c) { return c.passo; }), tt = scala(Math.min.apply(null, v), Math.max.apply(null, v));
    var lo = tt[0], hi = tt[tt.length - 1], d0 = pp[0].d, span = Math.max(1, giorni(d0, pp[pp.length - 1].d));
    var x = function (d) { return ml + 8 + (Wd - ml - mr - 16) * giorni(d0, d) / span; };
    var y = function (p) { return mt + (H - mt - mb) * ((p - lo) / ((hi - lo) || 1)); };
    var passo = function (p) { var s = Math.round(p * 60); return Math.floor(s / 60) + '\'' + due(s % 60) + '"'; };
    var s = '<svg viewBox="0 0 ' + Wd + ' ' + H + '" role="img" aria-label="' + esc('Passo delle ' + pp.length + ' corse: da ' + pp[0].pt + ' a ' + pp[pp.length - 1].pt + ' al km') + '">';
    tt.forEach(function (t) { s += '<line class="grid" x1="' + ml + '" x2="' + (Wd - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text class="ax" x="' + (Wd - mr + 6) + '" y="' + (y(t) + 4) + '">' + passo(t) + '</text>'; });
    s += '<polyline class="ln run" points="' + pp.map(function (c) { return x(c.d).toFixed(1) + ',' + y(c.passo).toFixed(1); }).join(' ') + '"/>';
    pp.forEach(function (c) {
      var et = maiusc(breve(c.d)) + ' ' + dt(c.d).getUTCFullYear() + '\n' + n2(c.km) + ' km in ' + (c.dur || '–') + '\n' + c.pt + '/km · ' + c.tipo + (c.fc ? '\nbattito ' + nf(c.fc) : '') + (c.note ? '\n' + c.note : '');
      s += '<g class="hit" tabindex="0" data-tip="' + esc(et) + '" aria-label="' + esc(et.replace(/\n/g, ', ')) + '"><circle class="area" cx="' + x(c.d) + '" cy="' + y(c.passo) + '" r="11"/>' +
        '<circle class="rp ' + (c.tipo === 'continua' ? 'co' : 'al') + '" cx="' + x(c.d) + '" cy="' + y(c.passo) + '" r="4.5"/></g>';
    });
    s += '<text class="ax" x="' + ml + '" y="' + (H - 6) + '">' + dm(pp[0].d) + '</text><text class="ax" x="' + (Wd - mr) + '" y="' + (H - 6) + '" text-anchor="end">' + dm(pp[pp.length - 1].d) + '</text>';
    box.innerHTML = s + '</svg>';
  }
  function renderDieta() {
    var M = D.macro, rr = M.righe;
    if (!rr.length) { scrivi('dieta', testa('Forza, peso e proteine', '', 'dieta', 'k-tint') + vuoto('Nessun dato di MacroTrack', 'Il confronto compare quando in MacroTrack ci sono peso e proteine.')); return; }
    var lunSel = W[S.w] ? W[S.w].lun : null, maxP = Math.max(M.target, Math.max.apply(null, rr.map(function (r) { return r.prot || 0; })));
    var righe = rr.map(function (r) {
      var q = r.prot === null ? 0 : r.prot * 100 / maxP, ok = r.prot !== null && r.prot >= M.target * 0.9;
      return '<li class="' + (r.lun === lunSel ? 'sel' : '') + '"><span class="d-w"><b>' + intervallo(r.lun, piu(r.lun, 6)) + '</b><small>' + (r.giorni ? plur(r.giorni, 'giorno', 'giorni') + ' di diario' : 'nessun diario') + '</small></span>' +
        '<span class="d-f"><span class="fl">Forza</span><b>' + (r.forza === null ? '–' : (r.forza > 0 ? '+' : r.forza < 0 ? '−' : '') + nf(Math.abs(r.forza), 1) + '%') + '</b></span>' +
        '<span class="d-p"><span class="fl">Peso medio</span><b>' + (r.peso === null ? '–' : nf(r.peso, 1) + ' kg') + '</b><small>' + (r.pesate ? plur(r.pesate, 'pesata', 'pesate') : '') + '</small></span>' +
        '<span class="d-pr"><span class="fl">Proteine</span><b>' + (r.prot === null ? '–' : nf(r.prot) + ' g') + '</b><span class="d-b' + (ok ? ' ok' : '') + '"><i style="--w:' + q.toFixed(1) + '%"></i><b style="left:' + (M.target * 100 / maxP).toFixed(1) + '%"></b></span></span></li>';
    }).join('');
    scrivi('dieta', testa('Forza, peso e proteine', 'per settimana · proteine: tacca = ' + M.target + ' g', 'dieta', 'k-tint') +
      '<p class="frase">' + esc(M.verdetto) + '</p><ul class="dl-l">' + righe + '</ul>' +
      '<p class="nota">Obiettivo: forza che tiene o sale mentre il peso scende di 0,25–0,4 kg a settimana. Forza = media, su tutti gli esercizi, della forza stimata rispetto alla prima volta. Si guardano gli andamenti, non il singolo giorno.</p>');
  }
  function renderProgressi() {
    renderTiles(); renderMuscoli(); renderCostanza(); renderEsercizi(); renderCardio(); renderTapis(); renderCorse(); renderDieta();
  }

  /* ============================================================ DIARIO */
  function renderSessioni() {
    var el = $('#sessioni');
    if (!el.innerHTML) {
      el.innerHTML = testa('Sessioni', plur(D.sessioni.length, 'allenamento', 'allenamenti') + ' registrati', 'diario', 'k-tint') +
        '<div class="chips fx" role="group" aria-label="Filtra le sessioni">' + [['', 'Tutte'], ['A', 'Giorno A'], ['B', 'Giorno B'], ['C', 'Giorno C'], ['T', 'Tapis']].map(function (x) {
          return '<button type="button" class="chip" data-dg="' + x[0] + '" aria-pressed="' + (x[0] === S.dg) + '">' + x[1] + '</button>';
        }).join('') + '</div><div id="sl"></div>';
    }
    $$('#sessioni .chip[data-dg]').forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-dg') === S.dg); });
    var l = D.sessioni.slice().reverse().filter(function (s) { return !S.dg || s.g === S.dg; });
    if (!l.length) { $('#sl').innerHTML = vuoto('Nessuna sessione di questo tipo', ''); return; }
    var mese = null, h = '';
    l.forEach(function (s, i) {
      var d = dt(s.d), m = d.getUTCFullYear() + '-' + d.getUTCMonth();
      if (m !== mese) { mese = m; h += '<p class="mese">' + maiusc(MESI[d.getUTCMonth()]) + ' ' + d.getUTCFullYear() + '</p>'; }
      var vol = s.f.reduce(function (a, e) { return a + e.v; }, 0), nrec = s.f.filter(function (e) { return e.r; }).length;
      var sotto = riassunto(s); if (vol) { sotto.splice(2, 0, nf(vol) + ' kg'); }
      var righe = s.f.map(function (e) {
        return '<tr><th scope="row">' + esc(e.n) + (e.r ? ' <span class="pill">Record</span>' : '') + '</th><td>' + chips(e.s, e.r ? e.b : null) + (senzaKg(e.s) ? ' <span class="dim">carico non annotato</span>' : '') + '</td></tr>';
      }).concat(s.c.map(function (c) {
        var dati = [nf(c.min) + ' min']; if (c.km !== null) { dati.push(n2(c.km) + ' km'); } if (c.kcal !== null) { dati.push(nf(c.kcal) + ' kcal'); }
        return '<tr><th scope="row">' + esc(c.n) + '</th><td class="cv">' + dati.join(' · ') + '</td></tr>';
      })).join('');
      h += '<details class="ses" id="s-' + s.d + '" data-g="' + s.g + '"' + (i === 0 && !S.apri ? ' open' : '') + (S.apri === s.d ? ' open' : '') + '><summary>' + badge(s.g, 'lg') +
        '<span class="ses-n"><b>' + maiusc(lungo(s.d)) + '</b><small>' + esc(nomeG(s.g) + (sotto.length ? ' · ' + sotto.join(' · ') : '')) + '</small></span>' +
        (nrec ? '<span class="pill">' + plur(nrec, 'record', 'record') + '</span>' : '<span></span>') + ic('giu', 'chev') + '</summary>' +
        '<div class="ses-b"><table class="day">' + righe + '</table>' + (s.note ? '<p class="nota">' + esc(s.note) + '</p>' : '') + '</div></details>';
    });
    $('#sl').innerHTML = h;
  }
  function renderCalendario() {
    if (!D.sessioni.length) { scrivi('calendario', testa('Calendario', '', 'diario', 'k-tint') + vuoto('Nessun allenamento', '')); return; }
    var primo = D.sessioni[0].d, h = '', d0 = dt(primo), fine = dt(OGGI > D.oggi ? OGGI : D.oggi);
    var mesi = [];
    for (var y = d0.getUTCFullYear(), mm = d0.getUTCMonth(); y < fine.getUTCFullYear() || (y === fine.getUTCFullYear() && mm <= fine.getUTCMonth());) {
      mesi.push([y, mm]); mm++; if (mm > 11) { mm = 0; y++; }
    }
    mesi.reverse().forEach(function (ym) {
      var y = ym[0], mm = ym[1], p1 = y + '-' + due(mm + 1) + '-01', ng = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate(), celle = '';
      for (var k = 0; k < wd(p1); k++) { celle += '<span></span>'; }
      for (var g = 1; g <= ng; g++) {
        var d = y + '-' + due(mm + 1) + '-' + due(g), s = SES[d];
        if (s) {
          celle += '<button type="button" class="cc" data-sessione="' + d + '" data-tip="' + esc(maiusc(lungo(d)) + '\n' + nomeG(s.g) + '\n' + riassunto(s).join(', ')) + '" aria-label="' + esc(maiusc(lungo(d)) + ', ' + nomeG(s.g)) + '">' + badge(s.g) + '</button>';
        } else {
          celle += '<span class="cc' + (d === OGGI ? ' oggi' : '') + (d > OGGI ? ' fut' : '') + '"><i>' + g + '</i></span>';
        }
      }
      var n = D.sessioni.filter(function (s) { return s.d.slice(0, 7) === p1.slice(0, 7); }).length;
      h += '<div class="mese-c"><p class="fl">' + MESI[mm] + ' ' + y + ' <span class="dim">· ' + plur(n, 'allenamento', 'allenamenti') + '</span></p><div class="cal"><span class="cw">L</span><span class="cw">M</span><span class="cw">M</span><span class="cw">G</span><span class="cw">V</span><span class="cw">S</span><span class="cw">D</span>' + celle + '</div></div>';
    });
    var leg = ['A', 'B', 'C', 'T'].map(function (g) { return '<span>' + badge(g, 'sm') + esc(D.giorni[g]) + '</span>'; }).join('');
    scrivi('calendario', testa('Calendario', 'tocca un giorno per aprirlo', 'diario', 'k-tint') + '<div class="legend lg-d">' + leg + '</div>' + h);
  }
  function renderDiario() { renderSessioni(); renderCalendario(); }

  /* ======================================================== flusso */
  function fermaLati() {
    $$('.lato').forEach(function (l) {
      l.classList.toggle('ferma', largo() && l.offsetHeight > 0 && l.offsetHeight < window.innerHeight - 110);
    });
  }
  function renderSettimana() {
    if (!W.length) { return; }
    renderBarra(); renderStrip();
    if (S.tab === 'oggi') { renderAnelli(); }
    if (S.tab === 'progressi') { renderTiles(); renderMuscoli(); renderCostanza(); renderCardio(); renderDieta(); }
    fermaLati();
  }
  function scegliSettimana(i) {
    if (i < 0 || i >= W.length || i === S.w) { return; }
    S.w = i; renderSettimana();
  }
  function apriSessione(d) {
    S.apri = d; S.dg = '';
    if (S.tab !== 'diario') { dock.vai('diario'); } else { renderSessioni(); }
    var el = document.getElementById('s-' + d);
    if (el) { el.open = true; setTimeout(function () { el.scrollIntoView({ block: 'center', behavior: anim ? 'smooth' : 'auto' }); el.querySelector('summary').focus({ preventScroll: true }); }, 30); }
  }
  var fatto = {};
  function cambiaScheda(t) {
    S.tab = t;
    $('#settimana').hidden = !W.length || t === 'diario';
    if (W.length) { renderBarra(); renderStrip(); }
    if (t === 'oggi') { renderOggi(); if (!fatto.scheda) { fatto.scheda = true; renderScheda(); } else { LG.posSegAll(); } }
    if (t === 'progressi') { renderProgressi(); }
    if (t === 'diario') { renderDiario(); S.apri = null; }
    aggiornaInvio();
    titola();
    fermaLati();
    try { history.replaceState(null, '', '#' + t); } catch (e) { /* in un frame può non essere permesso */ }
    window.scrollTo(0, 0);
  }

  /* clic: un solo ascoltatore per tutta la pagina */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('button, [data-settimana], [data-sessione], summary') : null;
    if (!t) { return; }
    if (t.hasAttribute('data-sett')) { scegliSettimana(S.w + parseInt(t.getAttribute('data-sett'), 10)); }
    else if (t.hasAttribute('data-ultima')) { scegliSettimana(W.length - 1); }
    else if (t.hasAttribute('data-settimana')) { scegliSettimana(+t.getAttribute('data-settimana')); }
    else if (t.hasAttribute('data-sessione')) { apriSessione(t.getAttribute('data-sessione')); }
    else if (t.hasAttribute('data-vai-scheda')) { mostraLista(D.prossimo, true); $('#scheda').scrollIntoView({ block: 'start', behavior: anim ? 'smooth' : 'auto' }); }
    else if (t.hasAttribute('data-gs')) { mostraLista(t.getAttribute('data-gs'), true); }
    else if (t.hasAttribute('data-f')) { S.f = t.getAttribute('data-f'); ricorda('f', S.f); renderListaEx(); }
    else if (t.hasAttribute('data-dg')) { S.dg = t.getAttribute('data-dg'); renderSessioni(); }
    else if (t.hasAttribute('data-tutte-tapis')) { S.tutteTapis = !S.tutteTapis; renderTapis(); }
    else if (t.classList.contains('exr')) {
      var k = t.getAttribute('data-ex');
      S.ex = (!largo() && S.ex === k) ? null : k; ricorda('ex', S.ex);
      renderListaEx();
      var nuovo = $('#exl .exr[data-ex="' + CSS.escape(k) + '"]'); if (nuovo) { nuovo.focus({ preventScroll: true }); }
      if (!largo() && S.ex) { var r = $('#exd-in'); if (r) { setTimeout(function () { nuovo.scrollIntoView({ block: 'start', behavior: anim ? 'smooth' : 'auto' }); }, 20); } }
    }
    else if (t.id === 'reg-b') { invia(); }
    else if (t.id === 'msg-c') { copiaTesto(); }
    else if (t.id === 'msg-r') {
      var lista = listaVisibile();
      $$('.ex', lista).forEach(function (l) { righeDi(l).forEach(function (x) { segna(x, false); }); suggerisci(lista, l); });
      lista.removeAttribute('data-sent'); statoInvio = { testo: '', errore: false };
      aggiorna(lista); salvaLista(lista); apri(lista, primoDaFare(lista), true);
    }
    else if (t.closest('.chk')) { clicScheda(t); }
  });
  function clicScheda(t) {
    var lista = t.closest('.chk'), li = t.closest('.ex');
    if (!li) { return; }
    if (t.classList.contains('exh')) { apri(lista, li.classList.contains('open') ? null : li, true); }
    else if (t.classList.contains('ok-set')) {
      var r = t.closest('.srow');
      if (fatta(r)) { segna(r, false); }
      else if (valida(r)) { segna(r, true); }
      else { (r.querySelector('.in-kg').value ? r.querySelector('.in-rip') : r.querySelector('.in-kg')).focus(); return; }
      var era = li.classList.contains('fatto');
      statoInvio = { testo: '', errore: false };
      aggiorna(lista); salvaLista(lista);
      if (!era && completo(li)) { setTimeout(function () { apri(lista, primoDaFare(lista), true); }, anim ? 380 : 0); }
    } else if (t.classList.contains('add-set')) {
      var ult = righeDi(li).slice(-1)[0], v = valida(ult);
      aggiungiRiga(li, v ? fmt(v.kg) : ult.querySelector('.in-kg').value, v ? v.rip : ult.querySelector('.in-rip').value, false);
      aggiorna(lista); salvaLista(lista);
    } else if (t.classList.contains('sub-set')) {
      var rr = righeDi(li);
      if (rr.length > 1) { rr[rr.length - 1].parentNode.removeChild(rr[rr.length - 1]); rinumera(li); }
      aggiorna(lista); salvaLista(lista);
    }
  }
  document.addEventListener('input', function (e) {
    if (e.target.id === 'q') { S.q = e.target.value; renderListaEx(); }
  });
  /* tastiera: invio e spazio sui gruppi dei grafici, frecce tra i punti */
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || !t.classList) { return; }
    if ((e.key === 'Enter' || e.key === ' ') && t.hasAttribute && t.hasAttribute('data-settimana')) { e.preventDefault(); scegliSettimana(+t.getAttribute('data-settimana')); return; }
    if (t.classList.contains('hit')) {
      var punti = $$('.hit', t.parentNode), i = punti.indexOf(t);
      var d = (e.key === 'ArrowRight' || e.key === 'ArrowUp') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 0;
      if (d && punti[i + d]) { e.preventDefault(); punti[i + d].focus(); }
    }
  });
  var tr = null, larghoPrima = largo();
  window.addEventListener('resize', function () {
    clearTimeout(tr);
    tr = setTimeout(function () {
      if (S.tab === 'progressi') {
        if (largo() !== larghoPrima) { renderListaEx(); } else { mostraDettaglio(); }
        renderCostanza(); if (D.corse.lista.length) { graficoCorse($('#corse-c'), D.corse.lista); }
      }
      larghoPrima = largo();
      fermaLati();
    }, 120);
  });

  /* ---------------------------------------------------------- avvio */
  $('#generata').textContent = 'Generata ' + lungo(D.oggi) + '.';
  var dock = LG.dock({ schede: SCHEDE, attiva: 'oggi', prefissoTab: 't-', prefissoPan: 'v-', cambia: cambiaScheda });
  LG.init({ chiave: 'gymtrack' });
  if (!D.sessioni.length) {
    $('#settimana').hidden = true;
    $('#v-progressi').innerHTML = '<div class="card gl">' + vuoto('Nessun allenamento registrato', 'I progressi compaiono dalla prima sessione.') + '</div>';
    $('#v-diario').innerHTML = '<div class="card gl">' + vuoto('Nessun allenamento registrato', 'Scrivi a Claude il tuo primo allenamento.') + '</div>';
  }
  var iniziale = (location.hash || '').replace('#', '');
  if (iniziale !== 'oggi' && SCHEDE.indexOf(iniziale) >= 0 && D.sessioni.length) { dock.vai(iniziale); } else { cambiaScheda('oggi'); }
})();
