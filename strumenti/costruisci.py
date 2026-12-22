#!/usr/bin/env python3
"""Costruisce le app (PWA) di Track-App per GitHub Pages (solo libreria standard).

Uso, dalla radice di Track-App:
  python3 strumenti/costruisci.py tutti          (oppure i nomi delle app: gymtrack cinetrack …)

Legge app.json (nome, colori, icona di ogni app) e scrive, per ogni app, la sua cartella <app>/: index.html (la
schermata d'accesso, senza dati), manifest.webmanifest, un sw.js piccolo (configurazione e versione, poi carica
../comune/sw.js) e le icone; infine l'indice index.html con l'elenco delle app.
I file comuni (comune/avvio.js, avvio.css, sw.js) si scrivono a mano e valgono per tutte le app. comune/lg.css invece
è una copia del kit grafico delle dashboard (Track/kit/lg.css): si aggiorna da sé quando il repository Track è
accanto a questo (../Track); altrimenti resta quella che c'è.

L'app scarica con il token del dispositivo la dashboard già generata (<app>/dashboard.html del repository privato) e
la mostra. Regola d'oro: nessun dato nel sito. Lo script si ferma se un CSV finisce tra i file da pubblicare e, quando
../Track c'è, se un pezzo delle ultime righe di un CSV compare nei file generati.
Le icone si disegnano con Playwright (Node) solo quando l'icona cambia; senza Node restano quelle che ci sono.
"""
import argparse
import csv
import hashlib
import html
import json
import shutil
import subprocess
import sys
from pathlib import Path

SITO = Path(__file__).resolve().parents[1]         # la radice di Track-App
COMUNE = SITO / "comune"
TRACK = SITO.parent / "Track"                      # il repository dei dati, se c'è accanto (serve solo ai controlli)
REPO_DATI = "Micheleee16/Track"
RAMO = "main"
ICONE = {"icona-192.png": (192, False), "icona-512.png": (512, False), "icona-maskable-512.png": (512, True),
         "apple-touch-icon.png": (180, True)}
TESTA_BASE = (":root{color-scheme:light dark;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);"
              "padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}"
              "body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif}img{max-width:100%}"
              "[hidden]:not([hidden=until-found i]){display:none!important}")
FONT = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"


def svg_icona(colore, tracciato, maskable, simbolo="#fff"):
    """Fondo pieno nel colore del progetto e il simbolo (bianco, o scuro sui colori chiari); per le maschere (Android,
    iOS) il simbolo sta nella zona sicura."""
    scala = 0.5 if maskable else 0.56
    raggio = 0 if maskable else 112
    pos = 256 - 256 * scala
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="%d" fill="%s"/>'
            '<g transform="translate(%.1f %.1f) scale(%.4f)" color="%s" fill="none" stroke="currentColor" stroke-width="2.2" '
            'stroke-linecap="round" stroke-linejoin="round">%s</g></svg>') % (raggio, colore, pos, pos, 512 * scala / 24, simbolo, tracciato)


DISEGNA = r"""
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const lavori = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const l of lavori) {
    await p.setViewportSize({ width: l.px, height: l.px });
    await p.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:' + l.px + 'px;height:' + l.px + 'px}</style>' + l.svg);
    await p.screenshot({ path: l.out, omitBackground: true });
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
"""


def disegna_icone(cfg, dest):
    simbolo = cfg.get("simbolo", "#fff")
    impronta = hashlib.sha256(json.dumps([cfg["colore"], cfg["icona"], simbolo, sorted(ICONE.items())]).encode()).hexdigest()[:16]
    segno = dest / "icone.txt"
    if segno.exists() and segno.read_text().strip() == impronta and all((dest / n).exists() for n in ICONE):
        return
    node = shutil.which("node")
    if not node:
        if all((dest / n).exists() for n in ICONE):
            print("AVVISO: Node.js manca, tengo le icone che ci sono")
            return
        sys.exit("servono Node.js e Playwright per disegnare le icone")
    lavori = [{"px": px, "out": str(dest / nome), "svg": svg_icona(cfg["colore"], cfg["icona"], mask, simbolo)} for nome, (px, mask) in ICONE.items()]
    tmp = dest / ".icone.json"
    tmp.write_text(json.dumps(lavori))
    try:
        subprocess.run([node, "-e", DISEGNA, str(tmp)], check=True)
    finally:
        tmp.unlink()
    segno.write_text(impronta + "\n")
    (dest / "icona.svg").write_text(svg_icona(cfg["colore"], cfg["icona"], False, simbolo))


def manifest(cfg):
    return {"name": cfg["nome"], "short_name": cfg.get("breve", cfg["nome"]), "description": cfg["descrizione"], "lang": "it",
            "id": "./", "start_url": "./", "scope": "./", "display": "standalone", "orientation": "portrait",
            "background_color": cfg.get("sfondo", "#f2f2f7"), "theme_color": cfg["colore"],
            "icons": [{"src": "icona-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                      {"src": "icona-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                      {"src": "icona-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}


def controlla_niente_dati(progetto, dest):
    """Nessun CSV tra i file e, se ../Track c'è, nessun pezzo dei dati veri nei file generati (es. le note delle ultime righe)."""
    for f in list(dest.rglob("*")) + list(COMUNE.rglob("*")):
        if f.suffix.lower() == ".csv":
            sys.exit("ERRORE: %s è un CSV: nel sito pubblico non vanno dati" % f)
    if not (TRACK / progetto).is_dir():
        return
    file = list(dest.rglob("*")) + list(COMUNE.rglob("*"))
    testo = "\n".join(f.read_text(encoding="utf-8", errors="ignore") for f in file if f.suffix in (".html", ".js", ".css", ".webmanifest", ".json"))
    for p in sorted((TRACK / progetto).glob("*.csv")):
        righe = list(csv.reader(p.open(encoding="utf-8")))
        for riga in righe[-3:][1:] if len(righe) > 3 else righe[1:]:
            for campo in riga:
                campo = campo.strip()
                if len(campo) >= 12 and not campo.replace(".", "").replace("-", "").isdigit() and campo in testo:
                    sys.exit("ERRORE: un dato di %s/%s (%r) compare nel sito: non si pubblica" % (progetto, p.name, campo[:40]))


def scrivi_sw(dest, guscio, app):
    """Il sw.js dell'app: la sua configurazione e la versione, poi il service worker comune. La versione è l'impronta di
    tutti i file del guscio (comuni compresi): se uno cambia, cambia sw.js e il telefono installa la versione nuova."""
    versione = hashlib.sha256(b"".join((dest / f).read_bytes() for f in guscio[1:])).hexdigest()[:12]
    conf = {"progetto": app["progetto"], "versione": versione, "repo": app["repo"], "ramo": app["ramo"],
            "risorse": app.get("risorse", []), "file": guscio}
    (dest / "sw.js").write_text(
        "/* Service worker dell'app %s: generato da strumenti/costruisci.py, non si modifica a mano.\n"
        "   Qui solo la configurazione; il funzionamento è in ../comune/sw.js. */\n"
        "self.TRACKAPP = %s;\nimportScripts('../comune/sw.js?v=' + self.TRACKAPP.versione);\n"
        % (app["progetto"], json.dumps(conf, ensure_ascii=False)), encoding="utf-8")
    return versione


def testa_app(cfg):
    """Manifest e icone da aggiungere nella testa della dashboard scritta nel documento."""
    return [["link", {"rel": "manifest", "href": "manifest.webmanifest"}],
            ["link", {"rel": "apple-touch-icon", "href": "apple-touch-icon.png"}],
            ["link", {"rel": "icon", "href": "icona.svg", "type": "image/svg+xml"}],
            ["meta", {"name": "apple-mobile-web-app-capable", "content": "yes"}],
            ["meta", {"name": "mobile-web-app-capable", "content": "yes"}],
            ["meta", {"name": "apple-mobile-web-app-title", "content": cfg.get("breve", cfg["nome"])}],
            ["meta", {"name": "robots", "content": "noindex,nofollow"}]]


def tinte(cfg):
    def blocco(d):
        return ";".join("%s:%s" % kv for kv in d.items())
    return (":root{%s}@media (prefers-color-scheme:dark){:root:not([data-theme=\"light\"]){%s}}:root[data-theme=\"dark\"]{%s}"
            % (blocco(cfg["chiaro"]), blocco(cfg["scuro"]), blocco(cfg["scuro"])))


def costruisci(progetto, cfg, out):
    """Nel sito solo la schermata d'accesso; la dashboard arriva dal repository privato."""
    cfg = dict(cfg, colore=cfg["chiaro"]["--tint"])
    dest = out / progetto
    dest.mkdir(parents=True, exist_ok=True)
    app = {"progetto": progetto, "nome": cfg["nome"], "repo": REPO_DATI, "ramo": RAMO, "pagina": progetto + "/dashboard.html",
           "comune": "../comune/", "risorse": cfg.get("risorse", []), "icona": cfg["icona"], "testa": testa_app(cfg)}
    for vecchio in dest.iterdir():          # i file di una versione precedente dell'app (es. avvio.js copiato qui) non restano
        if vecchio.is_file() and vecchio.suffix not in (".png", ".svg") and vecchio.name != "icone.txt":
            vecchio.unlink()
    e = lambda t: html.escape(t, quote=True)
    script_testa = "<script>if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('anim')</script>"
    (dest / "index.html").write_text(
        '<!doctype html>\n<html lang="it"><head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
        '<title>%s</title>\n<meta name="description" content="%s">\n'
        '<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme: light)">\n'
        '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">\n'
        '<meta name="robots" content="noindex,nofollow">\n'
        '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n'
        '<meta name="apple-mobile-web-app-title" content="%s">\n'
        '<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icona.svg" type="image/svg+xml">\n'
        '<link rel="apple-touch-icon" href="apple-touch-icon.png">\n'
        '<link rel="stylesheet" href="%s">\n<style>%s</style>\n<link rel="stylesheet" href="../comune/lg.css">\n'
        '<link rel="stylesheet" href="../comune/avvio.css">\n<style>%s</style>\n%s\n</head><body>\n'
        '<div class="wp" aria-hidden="true"></div>\n<script type="application/json" id="app">%s</script>\n'
        '<script src="../comune/avvio.js"></script>\n</body></html>\n' % (
            e(cfg["nome"]), e(cfg["descrizione"]), e(cfg.get("breve", cfg["nome"])), FONT.replace("&", "&amp;"), TESTA_BASE,
            tinte(cfg), script_testa, json.dumps(app, ensure_ascii=False).replace("</", "<\\/")), encoding="utf-8")
    (dest / "manifest.webmanifest").write_text(json.dumps(manifest(cfg), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    disegna_icone(cfg, dest)
    guscio = ["./", "index.html", "../comune/lg.css", "../comune/avvio.css", "../comune/avvio.js", "../comune/sw.js",
              "manifest.webmanifest", "icona.svg", "apple-touch-icon.png", "icona-192.png", "icona-512.png"]
    versione = scrivi_sw(dest, guscio, app)
    controlla_niente_dati(progetto, dest)
    print("costruita %s (versione %s) in %s" % (progetto, versione, dest))


INDICE_CSS = (
    ":root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--ink:#000;--muted:#6c6c70;--line:rgba(60,60,67,.12);"
    "--sh:0 1px 2px rgba(0,0,0,.06);--sh-h:0 10px 28px rgba(0,0,0,.10);--focus:#007aff}"
    "@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--ink:#fff;--muted:#98989f;--line:rgba(84,84,88,.5);"
    "--sh:none;--sh-h:0 10px 28px rgba(0,0,0,.5);--focus:#0a84ff}}"
    "*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}"
    "body{margin:0;min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);"
    "font:17px/1.35 -apple-system,BlinkMacSystemFont,\"SF Pro Text\",\"Segoe UI\",Roboto,sans-serif;-webkit-font-smoothing:antialiased}"
    "main{max-width:520px;margin:0 auto;padding:calc(28px + env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px))"
    " calc(28px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))}"
    "header{margin:0 6px 26px}"
    "#oggi{margin:0;min-height:1.2em;font-size:.8125rem;font-weight:600;letter-spacing:.02em;text-transform:uppercase;color:var(--muted)}"
    "h1{margin:2px 0 0;font-size:2.125rem;font-weight:700;letter-spacing:-.02em;line-height:1.1}"
    "ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px 6px}"
    "a{display:flex;flex-direction:column;align-items:center;gap:8px;min-height:44px;padding:6px 2px 4px;border-radius:18px;"
    "color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent}"
    "img{display:block;flex:none;width:64px;height:64px;border-radius:22.5%;box-shadow:0 1px 4px rgba(0,0,0,.14);transition:transform .15s ease}"
    "a:active img{transform:scale(.92)}"
    ".n{max-width:100%;font-size:.75rem;font-weight:500;line-height:1.2;text-align:center;"
    "display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}"
    ".d{display:none}"
    "a:focus-visible{outline:3px solid var(--focus);outline-offset:2px}"
    "@media (min-width:760px){"
    "body{display:flex;align-items:center}"
    "main{width:100%;max-width:1240px;padding:48px 40px}"
    "header{margin:0 4px 28px}h1{font-size:2.75rem}#oggi{font-size:.875rem}"
    "ul{grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}"
    "a{align-items:flex-start;gap:0;height:100%;padding:20px 20px 22px;background:var(--card);border:1px solid var(--line);"
    "border-radius:22px;box-shadow:var(--sh);transition:transform .2s ease,box-shadow .2s ease}"
    "a:hover{transform:translateY(-3px);box-shadow:var(--sh-h)}a:active img{transform:none}"
    "img{width:56px;height:56px;margin:0 0 14px}"
    ".n{display:block;font-size:1.0625rem;font-weight:600;text-align:left}"
    ".d{display:block;margin-top:4px;font-size:.875rem;line-height:1.4;color:var(--muted)}}"
    "@media (min-width:1100px){ul{grid-template-columns:repeat(6,minmax(0,1fr))}a{padding:18px 18px 20px}}"
    "@media (min-width:760px) and (max-height:760px){main{padding-top:28px;padding-bottom:28px}header{margin-bottom:18px}h1{font-size:2.25rem}}"
    "@media (min-width:1600px){main{max-width:1500px}h1{font-size:3.25rem}#oggi{font-size:.9375rem}header{margin-bottom:34px}"
    "ul{gap:20px}a{padding:26px 24px 28px;border-radius:26px}img{width:68px;height:68px;margin-bottom:18px}"
    ".n{font-size:1.25rem}.d{font-size:.9375rem}}"
    "@media (prefers-reduced-motion:reduce){a,img{transition:none!important}a:hover{transform:none}a:active img{transform:none}}"
)


def indice(out):
    """La pagina iniziale del sito: le app costruite, con icona, nome e descrizione da app.json (nessun dato).
    Sul telefono una griglia di icone come la schermata Home; sul computer schede con la descrizione, tutte a
    schermo senza scorrere (voluto dall'utente il 21/12/2026)."""
    conf = json.loads((SITO / "app.json").read_text(encoding="utf-8"))
    app = []
    for m in out.glob("*/manifest.webmanifest"):
        d = json.loads(m.read_text(encoding="utf-8"))
        c = conf.get(m.parent.name) if isinstance(conf.get(m.parent.name), dict) else {}
        app.append((d["name"], m.parent.name, c.get("descrizione", "")))
    testa = {k for k, v in conf.items() if isinstance(v, dict) and v.get("in_testa")}
    app.sort(key=lambda a: (a[1] not in testa, a[0].casefold()))   # Track (il cruscotto) per prima, poi in ordine
    voci = "".join(
        '<li><a href="%s/"><img src="%s/icona-192.png" alt="" width="64" height="64"><span class="n">%s</span>'
        '<span class="d">%s</span></a></li>' % (cart, cart, html.escape(nome), html.escape(descr))
        for nome, cart, descr in app)
    (out / "index.html").write_text(
        '<!doctype html>\n<html lang="it"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<meta name="robots" content="noindex,nofollow">'
        '<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme: light)">'
        '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">'
        '<title>Tracker</title><style>%s</style></head><body><main><header><p id="oggi"></p><h1>Tracker</h1></header>'
        '<ul>%s</ul></main><script>try{document.getElementById("oggi").textContent=new Date().toLocaleDateString("it-IT",'
        '{weekday:"long",day:"numeric",month:"long"})}catch(e){}</script></body></html>\n' % (INDICE_CSS, voci),
        encoding="utf-8")
    (out / ".nojekyll").write_text("")


def aggiorna_lg():
    """comune/lg.css è la copia del kit grafico delle dashboard (Track/kit/lg.css), per la schermata d'accesso."""
    kit = TRACK / "kit" / "lg.css"
    if kit.exists():
        if not (COMUNE / "lg.css").exists() or (COMUNE / "lg.css").read_bytes() != kit.read_bytes():
            shutil.copyfile(kit, COMUNE / "lg.css")
            print("aggiornato comune/lg.css da Track/kit/lg.css")
    elif not (COMUNE / "lg.css").exists():
        sys.exit("manca comune/lg.css e non trovo ../Track/kit/lg.css da cui copiarlo")


def controlla_tutte(pagine):
    """Ogni app finisce nella schermata con le icone di tutte le app (regola dell'utente del 22/12/2026): se ../Track
    c'è, ogni sua cartella con una dashboard.html deve avere la sua voce in app.json."""
    if not TRACK.is_dir():
        return
    mancano = sorted(p.parent.name for p in TRACK.glob("*/dashboard.html") if p.parent.name not in pagine)
    if mancano:
        sys.exit("ERRORE: app di Track senza voce in app.json (e quindi senza icona): %s" % ", ".join(mancano))


def main(argv=None):
    p = argparse.ArgumentParser(description="Costruisce le app (PWA) di Track-App")
    p.add_argument("progetti", nargs="+", help="una o più app (come in app.json), o «tutti»")
    a = p.parse_args(argv)
    pagine = {k: v for k, v in json.loads((SITO / "app.json").read_text(encoding="utf-8")).items() if not k.startswith("_")}
    progetti = list(pagine) if a.progetti == ["tutti"] else a.progetti
    for nome in progetti:
        if nome not in pagine:
            sys.exit("app sconosciuta (manca in app.json): %s" % nome)
    controlla_tutte(pagine)
    aggiorna_lg()
    for nome in progetti:
        costruisci(nome, pagine[nome], SITO)
    indice(SITO)
    return 0


if __name__ == "__main__":
    sys.exit(main())
