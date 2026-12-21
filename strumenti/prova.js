// Prova automatica delle app di Track-App, in Chromium con Playwright. Nessun dato vero: l'API di GitHub è finta e
// risponde con una dashboard di prova scritta qui sotto.
//
// Uso, dalla radice di Track-App:   node strumenti/prova.js [app]      (di default: gymtrack)
// Con PRIMA=<cartella> prova anche il passaggio da una versione vecchia del sito a quella di adesso, come su un
// telefono che ha l'app già installata, ad esempio:
//   git worktree add /tmp/vecchia HEAD~1 && PRIMA=/tmp/vecchia node strumenti/prova.js
//
// Controlla: schermata d'accesso, token, dashboard mostrata, file comuni presi da comune/, niente errori; il «tira per
// aggiornare» (dati nuovi mostrati sul posto); l'apertura offline con la copia sul dispositivo; i dati nuovi mostrati
// da soli (all'apertura e al ritorno, nella stessa scheda) o, a pagina in uso, il riquadro (X, Esc, Aggiorna); con
// PRIMA, che la pagina aperta con la versione vecchia passi da sola a quella nuova.
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ADESSO = path.resolve(__dirname, '..');
const PRIMA = process.env.PRIMA ? path.resolve(process.env.PRIMA) : null;
const APP = process.argv[2] || 'gymtrack';
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

let sito = PRIMA || ADESSO, mancanti = [];
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(sito, p);
  if (!f.startsWith(sito) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { mancanti.push(p); r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPI[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(fs.readFileSync(f));
});

let giro = 1, offline = false;
const pagina = () => '<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>' +
  '<header class="bar" id="bar"><b>Dashboard di prova</b></header>' +
  '<nav class="dock" role="tablist" style="position:fixed;bottom:0;left:0;right:0;z-index:20"><button role="tab" id="t-a" aria-selected="true">A</button>' +
  '<button role="tab" id="t-b" aria-selected="false">B</button></nav><script>document.querySelectorAll(\'[role=tab]\').forEach(function (b) {' +
  'b.addEventListener(\'click\', function () { document.querySelectorAll(\'[role=tab]\').forEach(function (c) { c.setAttribute(\'aria-selected\', c === b); }); }); });</script>' +
  '<main class="wrap" id="main">' +
  '<p id="giro" data-giro="' + giro + '">Giro ' + giro + '</p>' + '<p style="height:1400px">contenuto finto</p>' +
  '<footer class="pie">Pagina di prova.</footer></main></body></html>';

(async () => {
  await new Promise(ok => srv.listen(0, ok));
  const base = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'allow' });
  await ctx.route('https://api.github.com/**', r => offline ? r.abort('internetdisconnected')
    : r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: pagina() }));
  await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const p = await ctx.newPage();
  const errori = [];
  p.on('pageerror', e => errori.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) errori.push(m.text()); });
  const esiti = [];
  const ok = (nome, v, extra) => esiti.push((v ? 'ok  ' : 'NO  ') + nome + (v || !extra ? '' : ' (' + extra + ')'));
  const giroMostrato = () => p.evaluate(() => { const e = document.getElementById('giro'); return e ? +e.dataset.giro : 0; });
  const comuniNuovi = () => p.evaluate(() => [...document.querySelectorAll('script[src],link[rel=stylesheet]')]
    .map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => /avvio/.test(u)));

  await p.goto(base + APP + '/');
  await p.waitForSelector('#accesso:not([hidden])');
  ok('schermata d\'accesso', true);
  await p.fill('#acc-t', 'github_pat_prova');
  await p.click('#acc-b');
  await p.waitForSelector('#app-quando', { timeout: 15000 });
  ok('dashboard mostrata dopo il token', await giroMostrato() === 1);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });

  if (PRIMA) {
    // il telefono ha la versione vecchia e il sito passa a quella di adesso: il service worker nuovo si installa
    // (qui lo si chiede subito; il telefono lo fa da sé), poi l'app torna in primo piano e passa alla versione nuova
    await p.reload();                   // come un telefono che riapre l'app già installata (service worker attivo)
    await p.waitForSelector('#app-quando', { timeout: 15000 });
    sito = ADESSO; mancanti = [];
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r && r.update()));
    const installata = await p.waitForFunction(app => caches.keys().then(n => n.some(k => k.indexOf('trackapp-' + app + '-') === 0)),
      APP, { timeout: 15000 }).then(() => true, () => false);
    ok('la versione nuova si installa', installata);
    for (const stato of ['hidden', 'visible']) {
      await p.evaluate(v => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, stato);
    }
    // la pagina è riscritta con la configurazione nuova (quella che conosce ../comune/); il codice vecchio chiede
    // ancora «avvio.js» nella cartella dell'app, e il service worker nuovo gli dà quello comune
    const passata = await p.waitForFunction(() => {
      const st = document.getElementById('trackapp-stato');
      return st && JSON.parse(st.textContent).app.comune === '../comune/';
    }, null, { timeout: 20000 }).then(() => true, () => false);
    ok('dalla versione vecchia a quella nuova, da sola', passata);
    ok('la pagina resta mostrata dopo il passaggio', await giroMostrato() >= 1);
    await p.waitForSelector('#app-quando', { timeout: 10000 });
  }

  // tira per aggiornare: dati nuovi (giro 2) mostrati sul posto
  giro = 2;
  const cdp = await ctx.newCDPSession(p);
  await p.evaluate(() => window.scrollTo(0, 0));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 200 }] });
  for (let i = 1; i <= 16; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 200 + 320 * i / 16 }] });
    await p.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const aggiornata = await p.waitForFunction(() => { const e = document.getElementById('giro'); return e && e.dataset.giro === '2'; },
    null, { timeout: 10000 }).then(() => true, () => false);
  ok('tira per aggiornare: dati nuovi sul posto', aggiornata);
  await p.waitForTimeout(800);
  ok('file comuni presi da ../comune/', (await comuniNuovi()).every(u => u.indexOf('../comune/') === 0), (await comuniNuovi()).join(' '));

  // offline: si riapre con la copia sul dispositivo
  offline = true;
  await ctx.setOffline(true);
  await p.reload();
  const copia = await p.waitForFunction(() => { const e = document.getElementById('giro'); return e && e.dataset.giro === '2'; },
    null, { timeout: 10000 }).then(() => true, () => false);
  ok('offline: si apre con l\'ultima copia', copia);
  await ctx.setOffline(false);
  offline = false;

  // dati nuovi trovati da soli all'apertura: riquadro al centro, pagina dietro ferma; la X chiude senza aggiornare,
  // «Aggiorna dati» mostra i dati nuovi. Non con PRIMA: lì, appena aperta, la pagina passa alla versione nuova e
  // prende già i dati nuovi da sé (senza riquadro, ed è giusto così)
  if (!PRIMA) {
  const riquadro = () => p.waitForSelector('#app-novita', { timeout: 10000 }).then(() => true, () => false);
  const mostra = n => p.waitForFunction(n => { const e = document.getElementById('giro'); return e && e.dataset.giro === String(n) && !document.getElementById('app-novita'); },
    n, { timeout: 10000 }).then(() => true, () => false);
  const ritorno = async () => {                        // si esce dall'app e si torna (il controllo è al massimo ogni 4 s)
    await p.waitForTimeout(4200);
    await p.evaluate(() => { for (const v of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  };
  // all'apertura, pagina non toccata: i dati nuovi si mostrano da soli, senza riquadro
  giro = 3;
  await p.reload();
  ok('dati nuovi all\'apertura: si mostrano da soli', await mostra(3));
  // tornando nell'app: da soli anche lì, e si resta nella scheda in cui si era
  await p.click('#t-b');
  giro = 4;
  await ritorno();
  ok('dati nuovi tornando nell\'app: da soli, nella stessa scheda', await mostra(4) &&
    await p.evaluate(() => document.getElementById('t-b').getAttribute('aria-selected') === 'true'));
  // la pagina è in uso (scesa a metà): riquadro al centro, pagina dietro ferma
  giro = 5;
  await p.evaluate(() => window.scrollTo(0, 600));
  await ritorno();
  ok('pagina in uso: compare il riquadro', await riquadro());
  ok('pagina in uso: la pagina dietro è ferma', await p.evaluate(() => {
    const m = document.getElementById('main');
    return !!m && m.inert && document.getElementById('app-novita').contains(document.activeElement);
  }));
  await p.keyboard.press('Escape');
  ok('riquadro: Esc chiude e la pagina resta com\'era', await p.evaluate(() =>
    !document.getElementById('app-novita') && !document.getElementById('main').inert) && await giroMostrato() === 4);
  await ritorno();
  await riquadro();
  await p.click('.app-novita-x');
  ok('riquadro: la X chiude', await p.evaluate(() => !document.getElementById('app-novita')) && await giroMostrato() === 4);
  await p.evaluate(() => window.scrollTo(0, 0));
  await ritorno();
  ok('dopo la X, tornando nell\'app si mostrano da soli', await mostra(5));
  giro = 6;
  await p.evaluate(() => window.scrollTo(0, 600));
  await ritorno();
  await riquadro();
  await p.click('.app-novita-b');
  ok('riquadro: «Aggiorna dati» li mostra', await mostra(6));
  }

  const inutili = mancanti.filter(u => !/favicon/.test(u));
  ok('nessun file mancante sul sito', !inutili.length, inutili.join(' '));
  ok('nessun errore nella pagina', !errori.length, errori.slice(0, 3).join(' | '));
  console.log(APP + (PRIMA ? ' (con passaggio dalla versione vecchia)' : '') + '\n' + esiti.join('\n'));
  await b.close();
  srv.close();
  process.exit(esiti.some(e => e.indexOf('NO') === 0) ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
