/* GymTrack: i calcoli della pagina, in JavaScript, per l'app (PWA) che legge i CSV da GitHub.
   È la traduzione fedele di render.prepara() e delle funzioni di gymtrack.py che usa: dati i testi dei CSV
   (allenamenti, scheda, corse, storico di MacroTrack) e la data di oggi, produce lo stesso JSON #dati che
   render.py scrive nella pagina di claude.ai. test_pwa.py confronta i due risultati sui CSV veri: se si cambia
   un calcolo in gymtrack.py o render.py va cambiato anche qui.
   Nessun dato dentro: solo regole e costanti del profilo (obiettivo settimanale, target di proteine, cardio). */
(function (global) {
  'use strict';

  var GIORNI = { A: 'Full Body 1', B: 'Full Body 2', C: 'Full Body 3', T: 'Tapis roulant' };
  var SUCCESSIVO = { A: 'B', B: 'C', C: 'A' };
  var GRUPPI = ['Petto', 'Schiena', 'Gambe', 'Spalle', 'Braccia', 'Addome'];
  var COLONNE = ['data', 'giorno', 'esercizio', 'kg', 'serie', 'ripetizioni', 'minuti',
    'km', 'velocita_kmh', 'passo_min_km', 'kcal', 'elevazione_m', 'note'];
  var COLONNE_CORSE = ['data', 'km', 'secondi', 'fc', 'sforzo', 'tipo', 'note'];
  var OBIETTIVO_SETTIMANA = 4, PROTEINE_TARGET = 145, POST_PESI_MIN = 15, DEDICATO_MIN = 60;

  /* ------------------------------------------------------------ come Python */
  function haChiave(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  /* round(x, d) di Python: arrotondamento al pari sui casi esattamente a metà */
  /* Python arrotonda il valore binario esatto (84.45 è in realtà 84.4500000000000028… e va a 84.5), al pari solo sulle
     metà esatte: si lavora sulle cifre decimali esatte del numero (toFixed(100) le dà tutte). */
  function pyRound(x, d) {
    if (x === null || x === undefined) { return null; }
    d = d || 0;
    var s = Math.abs(x).toFixed(100).split('.'), tieni = s[1].slice(0, d), resto = s[1].slice(d);
    var r = Number(s[0] + tieni), su;
    if (resto.charAt(0) > '5') { su = true; } else if (resto.charAt(0) < '5') { su = false; } else { su = /[1-9]/.test(resto.slice(1)) || r % 2 === 1; }
    if (su) { r += 1; }
    var v = r / Math.pow(10, d);
    return x < 0 ? -v : v;
  }
  function _r(x, d) { return x === null || x === undefined ? null : pyRound(x, d === undefined ? 2 : d); }
  /* "%.<d>f" % x di Python: stesso arrotondamento di round(), segno meno anche sullo zero */
  function fisso(x, d) {
    var v = pyRound(x, d), t = Math.abs(v).toFixed(d);
    return x < 0 || Object.is(x, -0) ? '-' + t : t;
  }
  function formato(n, decimali) {
    if (n === null || n === undefined) { return '–'; }
    var t = fisso(n, decimali === undefined ? 2 : decimali);
    if (t.indexOf('.') >= 0) { t = t.replace(/0+$/, '').replace(/\.$/, ''); }
    return t.replace('.', ',');
  }
  function numero(testo) {
    var t = String(testo).trim().replace(/,/g, '.');
    if (t === '') { return null; }
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) { throw new Error('numero non valido: ' + testo); }
    return parseFloat(t);
  }
  function intero(x) { return Math.trunc(x); }
  function somma(a) { return a.reduce(function (s, v) { return s + v; }, 0); }
  function chiave(nome) { return nome.trim().toLowerCase(); }

  /* ------------------------------------------------------------ date (stringhe AAAA-MM-GG) */
  function dt(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { throw new Error('data non valida: ' + s); }
    var p = s.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    if (d.getUTCMonth() !== +p[1] - 1) { throw new Error('data non valida: ' + s); }
    return d;
  }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function piu(s, giorni) { var d = dt(s); d.setUTCDate(d.getUTCDate() + giorni); return iso(d); }
  function lunedi(s) { return piu(s, -((dt(s).getUTCDay() + 6) % 7)); }
  function settimanaIso(s) {
    var d = dt(s), g = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - g + 3);               /* il giovedì della stessa settimana */
    var primo = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((d - primo) / 864e5 - 3 + ((primo.getUTCDay() + 6) % 7)) / 7);
  }

  /* ------------------------------------------------------------ CSV (come csv.DictReader) */
  function leggiCsv(testo) {
    var righe = [], riga = [], campo = '', i = 0, tra = false, n = testo.length;
    if (testo.charCodeAt(0) === 0xfeff) { i = 1; }
    for (; i < n; i++) {
      var c = testo[i];
      if (tra) {
        if (c === '"') { if (testo[i + 1] === '"') { campo += '"'; i++; } else { tra = false; } } else { campo += c; }
      } else if (c === '"') { tra = true; }
      else if (c === ',') { riga.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && testo[i + 1] === '\n') { i++; }
        riga.push(campo); righe.push(riga); riga = []; campo = '';
      } else { campo += c; }
    }
    if (campo !== '' || riga.length) { riga.push(campo); righe.push(riga); }
    righe = righe.filter(function (r) { return !(r.length === 1 && r[0] === ''); });
    if (!righe.length) { return []; }
    var testa = righe[0];
    return righe.slice(1).map(function (r) {
      var o = {};
      testa.forEach(function (k, j) { o[k] = j < r.length ? r[j] : null; });
      return o;
    });
  }
  function campo(r, c) { return (r[c] || '').trim(); }

  function caricaRighe(testo) {
    if (testo === null || testo === undefined) { return []; }
    return leggiCsv(testo).map(function (r) {
      var riga = {};
      COLONNE.forEach(function (c) { riga[c] = campo(r, c); });
      dt(riga.data);
      if (!haChiave(GIORNI, riga.giorno)) { throw new Error('giorno non valido: ' + riga.giorno); }
      return riga;
    });
  }
  function caricaScheda(testo) {
    if (testo === null || testo === undefined) { return {}; }
    var righe = leggiCsv(testo).map(function (r, i) { return { r: r, i: i }; });
    righe.sort(function (a, b) {
      if (a.r.giorno !== b.r.giorno) { return a.r.giorno < b.r.giorno ? -1 : 1; }
      return (parseInt(a.r.ordine, 10) - parseInt(b.r.ordine, 10)) || (a.i - b.i);
    });
    var out = {};
    righe.forEach(function (x) {
      var r = x.r;
      if (!haChiave(GIORNI, r.giorno)) { throw new Error('giorno non valido nella scheda: ' + r.giorno); }
      (out[r.giorno] = out[r.giorno] || []).push({
        esercizio: r.esercizio.trim(), serie: parseInt(r.serie, 10), rip_min: parseInt(r.rip_min, 10),
        rip_max: parseInt(r.rip_max, 10), gruppo: (r.gruppo || '').trim() || 'Altro' });
    });
    return out;
  }
  function caricaCorse(testo) {
    if (testo === null || testo === undefined) { return []; }
    var out = leggiCsv(testo).map(function (r, i) {
      var c = { _i: i };
      COLONNE_CORSE.forEach(function (k) { c[k] = campo(r, k); });
      dt(c.data);
      c.km = numero(c.km); c.secondi = numero(c.secondi); c.fc = numero(c.fc); c.sforzo = numero(c.sforzo);
      c.passo = c.km && c.secondi ? c.secondi / 60 / c.km : null;
      return c;
    });
    return out.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : a._i - b._i; });
  }
  function caricaMacro(testo) {
    if (testo === null || testo === undefined) { return []; }
    var out = [];
    leggiCsv(testo).forEach(function (r) {
      try {
        var d = (r.data || '').trim();
        dt(d);
        out.push({ data: d, peso: numero(r.peso || ''), proteine: numero(r.proteine || '') });
      } catch (e) { /* riga scartata, come in Python */ }
    });
    return out;
  }

  /* ------------------------------------------------------------ sessioni e statistiche */
  function sessioni(righe) {
    var out = {};
    righe.forEach(function (r) {
      var s = out[r.data] || (out[r.data] = { data: r.data, giorno: r.giorno, note: '', forza: [], cardio: [] });
      s.giorno = r.giorno;
      if (r.note && !s.note) { s.note = r.note; }
      if (r.minuti) {
        s.cardio.push({ nome: r.esercizio, minuti: numero(r.minuti), km: numero(r.km), velocita: numero(r.velocita_kmh),
          passo: numero(r.passo_min_km), kcal: numero(r.kcal), elevazione: numero(r.elevazione_m) });
      } else {
        var kg = numero(r.kg), serie = numero(r.serie), rip = numero(r.ripetizioni);
        var e = s.forza.filter(function (x) { return chiave(x.nome) === chiave(r.esercizio); })[0];
        if (!e) { s.forza.push({ nome: r.esercizio, righe: [[kg, serie, rip]] }); } else { e.righe.push([kg, serie, rip]); }
      }
    });
    var ordinate = {};
    Object.keys(out).sort().forEach(function (d) { ordinate[d] = out[d]; });
    return ordinate;
  }
  function serieLista(e) {
    var out = [];
    e.righe.forEach(function (x) { for (var i = 0; i < intero(x[1] || 1); i++) { out.push([x[0], x[2]]); } });
    return out;
  }
  function e1rm(kg, rip) { return !kg || !rip ? null : kg * (1 + rip / 30.0); }
  function serieMigliore(e) {
    var best = null;
    serieLista(e).forEach(function (x) {
      if (x[0] && x[1]) { var v = e1rm(x[0], x[1]); if (!best || v > best[2]) { best = [x[0], x[1], v]; } }
    });
    return best;
  }
  function volume(e) { return somma(serieLista(e).filter(function (x) { return x[0] && x[1]; }).map(function (x) { return x[0] * x[1]; })); }
  function gruppiDaScheda(scheda) {
    var out = {};
    Object.keys(scheda).forEach(function (g) { scheda[g].forEach(function (e) { out[chiave(e.esercizio)] = e.gruppo; }); });
    return out;
  }
  function gruppoDi(gruppi, k) { return haChiave(gruppi, k) ? gruppi[k] : 'Altro'; }
  function storie(sess, gruppi) {
    gruppi = gruppi || {};
    var out = {};
    Object.keys(sess).forEach(function (data) {
      var s = sess[data];
      s.forza.forEach(function (e) {
        var k = chiave(e.nome);
        var m = haChiave(out, k) ? out[k] : (out[k] = { nome: e.nome, gruppo: gruppoDi(gruppi, k), punti: [] });
        m.nome = e.nome;
        var best = serieMigliore(e);
        var prima = m.punti.filter(function (p) { return p.migliore; }).map(function (p) { return p.migliore[2]; });
        m.punti.push({ data: data, giorno: s.giorno, migliore: best, volume: volume(e),
          record: !!(best && prima.length && best[2] > Math.max.apply(null, prima) + 1e-9) });
      });
    });
    return out;
  }
  function settimaneStat(sess, oggi, gruppi, n) {
    var date = Object.keys(sess);
    if (!date.length) { return []; }
    var st = storie(sess, gruppi), record = {};
    Object.keys(st).forEach(function (k) { st[k].punti.forEach(function (p) { if (p.record) { record[p.data + '|' + k] = true; } }); });
    var prima = lunedi(date[0]), ultima = lunedi(oggi), limite = piu(ultima, -7 * (n - 1));
    var inizio = prima > limite ? prima : limite, out = [];
    while (inizio <= ultima) {
      var fine = piu(inizio, 7), pg = {};
      GRUPPI.forEach(function (g) { pg[g] = 0; });
      var w = { inizio: inizio, sessioni: 0, pesi: 0, cardio_sessioni: 0, serie: 0, volume: 0, record: 0, per_gruppo: pg,
        cardio_min: 0, giorni: {}, senza_kg: 0 };
      date.forEach(function (d) {
        if (!(inizio <= d && d < fine)) { return; }
        var s = sess[d];
        w.sessioni += 1;
        w.giorni[d] = s.giorno;
        if (s.giorno === 'T') { w.cardio_sessioni += 1; } else if (s.forza.length) { w.pesi += 1; }
        s.forza.forEach(function (e) {
          var sl = serieLista(e), k = chiave(e.nome), g = gruppoDi(gruppi, k);
          w.serie += sl.length;
          w.volume += volume(e);
          w.senza_kg += sl.filter(function (x) { return !x[0]; }).length;
          pg[g] = (haChiave(pg, g) ? pg[g] : 0) + sl.length;
          if (record[d + '|' + k]) { w.record += 1; }
        });
        w.cardio_min += somma(s.cardio.map(function (c) { return c.minuti || 0; }));
      });
      out.push(w);
      inizio = fine;
    }
    return out;
  }
  function prossimoGiorno(sess) {
    var date = Object.keys(sess).sort().reverse();
    for (var i = 0; i < date.length; i++) { var g = sess[date[i]].giorno; if (haChiave(SUCCESSIVO, g)) { return SUCCESSIVO[g]; } }
    return 'A';
  }
  function cardioPrima(sess) {
    var date = Object.keys(sess).sort().reverse();
    for (var i = 0; i < date.length; i++) {
      var g = sess[date[i]].giorno;
      if (g === 'T') { return false; }
      if (haChiave(SUCCESSIVO, g)) { return g === 'B'; }
    }
    return false;
  }
  function seriePreviste(scheda) {
    var out = {};
    GRUPPI.forEach(function (g) { out[g] = 0; });
    Object.keys(scheda).forEach(function (k) { scheda[k].forEach(function (e) { out[e.gruppo] = (haChiave(out, e.gruppo) ? out[e.gruppo] : 0) + e.serie; }); });
    return out;
  }
  function suggerimento(serie, ripMin, ripMax) {
    if (!serie.length) { return 'Prima volta: parti con un carico leggero.'; }
    var carichi = serie.map(function (x) { return x[0]; }).filter(function (k) { return k; });
    var kg = carichi.length ? Math.max.apply(null, carichi) : null;
    var rip = serie.map(function (x) { return x[1]; }).filter(function (r) { return r; });
    if (kg === null || !rip.length) { return 'Prova a fare una ripetizione in più.'; }
    var minimo = Math.min.apply(null, rip);
    if (minimo >= ripMax) { return 'Tutte ad almeno ' + ripMax + ' rip: sali di 2–5 kg (prova ' + formato(kg + 2) + '–' + formato(kg + 5) + ' kg).'; }
    if (minimo < ripMin) { return 'Alcune sotto ' + ripMin + ': tieni ' + formato(kg) + ' kg finché le porti a ' + ripMin + '.'; }
    return 'Tieni ' + formato(kg) + ' kg: prova una rip in più per serie, fino a ' + ripMax + '.';
  }
  function ultima(sess, k) {
    var trovata = null;
    Object.keys(sess).forEach(function (d) {
      sess[d].forza.forEach(function (e) { if (chiave(e.nome) === k) { trovata = { d: d, g: sess[d].giorno, e: e }; } });
    });
    return trovata ? { d: trovata.d, g: trovata.g, s: serieLista(trovata.e) } : null;
  }

  /* ------------------------------------------------------------ MacroTrack (solo lettura) */
  function indiceForza(sess, finoA) {
    var st = storie(sess), rapporti = [];
    Object.keys(st).forEach(function (k) {
      var v = st[k].punti.filter(function (p) { return p.migliore && p.data <= finoA; }).map(function (p) { return p.migliore[2]; });
      if (v.length) { rapporti.push(v[v.length - 1] / v[0]); }
    });
    return rapporti.length ? (somma(rapporti) / rapporti.length - 1) * 100 : null;
  }
  function confrontoMacro(sess, macro, oggi, n) {
    var dateSess = Object.keys(sess);
    if (!macro.length && !dateSess.length) { return []; }
    var tutte = macro.map(function (m) { return m.data; }).concat(dateSess).sort();
    var inizio = lunedi(tutte[0]), ultimaW = lunedi(oggi), out = [];
    while (inizio <= ultimaW) {
      var fine = piu(inizio, 7);
      var giorni = macro.filter(function (m) { return inizio <= m.data && m.data < fine; });
      var pesi = giorni.map(function (m) { return m.peso; }).filter(function (x) { return x; });
      var prot = giorni.map(function (m) { return m.proteine; }).filter(function (x) { return x; });
      var fino = piu(fine, -1) < oggi ? piu(fine, -1) : oggi;
      var haForza = dateSess.some(function (d) { return d <= fino; });
      out.push({ inizio: inizio, forza: haForza ? indiceForza(sess, fino) : null,
        peso: pesi.length ? somma(pesi) / pesi.length : null, pesate: pesi.length,
        proteine: prot.length ? somma(prot) / prot.length : null, giorni: giorni.length });
      inizio = fine;
    }
    out = out.filter(function (w) { return w.peso !== null || w.proteine !== null; });
    return out.slice(-(n || 6));
  }
  function verdettoMacro(righe) {
    var conPeso = righe.filter(function (w) { return w.peso !== null; });
    if (conPeso.length < 2) {
      return 'Per il confronto serve il peso medio di almeno due settimane: oggi ce n\'è ' + conPeso.length + '. ' +
        'Pesati al mattino, a digiuno, 3–4 volte a settimana.';
    }
    var a = conPeso[conPeso.length - 2], b = conPeso[conPeso.length - 1];
    var dp = b.peso - a.peso, df = (b.forza || 0) - (a.forza || 0);
    var pesoTxt = 'peso ' + (dp > 0 ? '+' : dp < 0 ? '−' : '±') + formato(Math.abs(dp), 1) + ' kg';
    if (df >= 0 && dp >= -0.4 && dp <= -0.25) { return 'Andamento ideale: ' + pesoTxt + ' in una settimana e forza che tiene. Il muscolo si conserva.'; }
    if (df < 0 && dp < -0.4) { return 'Forza in calo e ' + pesoTxt + ': troppo veloce. Calorie troppo basse o recupero scarso.'; }
    if (df >= 0 && dp < -0.4) { return 'Forza che tiene, ma ' + pesoTxt + ': più veloce del previsto (−0,25/−0,4 kg). Tienilo d\'occhio.'; }
    if (dp > -0.25 && df >= 0) { return 'Forza che tiene, ' + pesoTxt + ': il peso scende poco o niente.'; }
    return 'Forza in calo (' + formato(df, 1) + ' punti) con ' + pesoTxt + ': controlla proteine e recupero.';
  }

  /* ------------------------------------------------------------ corse */
  function passoTxt(passo) {
    if (passo === null || passo === undefined) { return '–'; }
    var t = intero(pyRound(passo * 60, 0)), m = Math.floor(t / 60), s = t % 60;
    return m + '\'' + (s < 10 ? '0' : '') + s + '"';
  }
  function durataTxt(secondi) {
    var t = intero(pyRound(secondi, 0)), s = t % 60, m = Math.floor(t / 60), h = Math.floor(m / 60);
    m = m % 60;
    function due(x) { return (x < 10 ? '0' : '') + x; }
    return h ? h + ':' + due(m) + ':' + due(s) : m + ':' + due(s);
  }
  function statCorse(corse) {
    if (!corse.length) { return null; }
    var lunghe = corse.filter(function (c) { return c.passo && c.km >= 3; }), migliore = null;
    lunghe.forEach(function (c) { if (!migliore || c.passo < migliore.passo) { migliore = c; } });
    return { n: corse.length, km: somma(corse.map(function (c) { return c.km || 0; })),
      secondi: somma(corse.map(function (c) { return c.secondi || 0; })), migliore: migliore,
      continue: corse.filter(function (c) { return c.tipo === 'continua'; }).length };
  }

  /* ------------------------------------------------------------ il JSON della pagina (render.prepara) */
  function prepara(testi, oggi) {
    var righe = caricaRighe(testi.allenamenti), scheda = caricaScheda(testi.scheda);
    var corse = caricaCorse(testi.corse), macro = caricaMacro(testi.macro);
    var sess = sessioni(righe), gruppi = gruppiDaScheda(scheda), st = storie(sess, gruppi), record = {};
    Object.keys(st).forEach(function (k) { st[k].punti.forEach(function (p) { if (p.record) { record[p.data + '|' + k] = true; } }); });

    var lista = Object.keys(sess).map(function (d) {
      var s = sess[d];
      return { d: d, g: s.giorno, note: s.note, f: s.forza.map(function (e) {
        var k = chiave(e.nome), b = serieMigliore(e);
        return { n: e.nome, gr: gruppoDi(gruppi, k), s: serieLista(e), b: b ? [b[0], b[1], pyRound(b[2], 2)] : null,
          v: pyRound(volume(e), 0), r: !!record[d + '|' + k] };
      }), c: s.cardio.map(function (c) {
        return { n: c.nome, min: _r(c.minuti, 1), km: _r(c.km), vel: _r(c.velocita), passo: _r(c.passo), kcal: _r(c.kcal, 1), elev: _r(c.elevazione, 1) };
      }) };
    });

    var esercizi = Object.keys(st).map(function (k) {
      var m = st[k];
      return { k: k, n: m.nome, gr: m.gruppo, p: m.punti.map(function (p) {
        return [p.data, p.giorno].concat(p.migliore ? [p.migliore[0], p.migliore[1], pyRound(p.migliore[2], 2)] : [null, null, null]).concat([p.record]);
      }) };
    });

    var settimane = settimaneStat(sess, oggi, gruppi, 520).map(function (w) {
      var post = [], ded = [];
      Object.keys(w.giorni).sort().forEach(function (d) {
        var s = sess[d], minuti = somma(s.cardio.map(function (c) { return c.minuti || 0; }));
        if (s.giorno === 'T') { ded.push([d, pyRound(minuti, 0)]); } else if (s.forza.length) { post.push([d, s.giorno, pyRound(minuti, 0)]); }
      });
      return { lun: w.inizio, num: settimanaIso(w.inizio), ses: w.sessioni, pesi: w.pesi, tapis: w.cardio_sessioni, serie: w.serie,
        vol: pyRound(w.volume, 0), skg: w.senza_kg, rec: w.record, pg: w.per_gruppo, cmin: pyRound(w.cardio_min, 0),
        giorni: w.giorni, post: post, ded: ded };
    });

    var sch = {};
    Object.keys(scheda).forEach(function (g) {
      sch[g] = scheda[g].map(function (e) {
        var ult = ultima(sess, chiave(e.esercizio));
        return { n: e.esercizio, gr: e.gruppo, serie: e.serie, rmin: e.rip_min, rmax: e.rip_max, last: ult,
          sugg: suggerimento(ult ? ult.s : [], e.rip_min, e.rip_max) };
      });
    });

    var righeMacro = confrontoMacro(sess, macro, oggi), verdetto = righeMacro.length ? verdettoMacro(righeMacro) : '';
    var ultimaM = righeMacro[righeMacro.length - 1];
    if (ultimaM && ultimaM.proteine !== null && ultimaM.proteine < PROTEINE_TARGET * 0.9) {
      verdetto += ' Proteine sotto il target (' + formato(ultimaM.proteine, 0) + ' g su ' + PROTEINE_TARGET + '): per conservare il muscolo vanno alzate.';
    }

    var sc = statCorse(corse);
    return {
      oggi: oggi, obiettivo: OBIETTIVO_SETTIMANA, post_min: POST_PESI_MIN, ded_min: DEDICATO_MIN,
      giorni: GIORNI, gruppi: GRUPPI, previste: Object.keys(scheda).length ? seriePreviste(scheda) : {},
      prossimo: prossimoGiorno(sess), cardio_prima: cardioPrima(sess),
      sessioni: lista, esercizi: esercizi, settimane: settimane, scheda: sch,
      macro: { righe: righeMacro.map(function (w) {
        return { lun: w.inizio, forza: _r(w.forza, 1), peso: _r(w.peso, 2), pesate: w.pesate, prot: _r(w.proteine, 0), giorni: w.giorni };
      }), verdetto: verdetto, target: PROTEINE_TARGET },
      corse: { lista: corse.map(function (c) {
        return { d: c.data, km: c.km, sec: c.secondi, fc: c.fc, tipo: c.tipo, note: c.note, passo: _r(c.passo, 4),
          pt: passoTxt(c.passo), dur: c.secondi ? durataTxt(c.secondi) : null };
      }), stat: !sc ? null : { n: sc.n, km: pyRound(sc.km, 2), dur: durataTxt(sc.secondi), continue: sc.continue,
        migliore: !sc.migliore ? null : { d: sc.migliore.data, km: sc.migliore.km, pt: passoTxt(sc.migliore.passo) } } }
    };
  }

  var API = { prepara: prepara, leggiCsv: leggiCsv, pyRound: pyRound, formato: formato };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; } else { global.GymCalcolo = API; }
})(typeof window !== 'undefined' ? window : this);
