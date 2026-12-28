"""Build the Creafluxe pages.

Every page in src/pages/ holds only its own content. This script wraps it in the shared
head, header and footer and writes the finished .html file in the website root.

    python tools/build.py

No packages needed (plain Python 3). Run it after changing anything in src/.
The .html files in the root are generated: change src/pages/<name>.html instead.

A page starts with a small block of settings:

    <!--
    title: Atelier · Creafluxe
    description: One or two sentences for search engines.
    nav: atelier                 (which menu item is the current one; optional)
    scripts: assets/js/a.js, assets/js/b.js   (extra scripts; optional)
    head: <script ...></script>  (extra line for <head>; optional)
    -->

Inside a page, {{> name}} inserts src/partials/name (with or without extension).

The realisations live in assets/data/realisaties.json ("show": false hides one). Inside a
page, {{realisaties}} inserts all cards, {{realisaties-home}} the ones with "home": true and
{{realisaties-keuze}} the choices for the request form.
"""
import html as htmllib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
VERSION = "19"   # raise when CSS or JS changes, so browsers fetch the new files

# Company details in the footer (required on a Belgian business site). An empty value is left out.
COMPANY = {
    "name": "Bart Helsen",
    "address": "",                        # street and number, postcode and town
    "phone": "+32 494 26 25 78",
    "number": "BE 1032.413.758",          # enterprise and VAT number
}

NAV = [
    ("realisaties", "realisaties.html", "Realisaties"),
    ("samenstellen", "samenstellen.html", "Zelf samenstellen"),
    # The webshop is built but not linked anywhere yet; see "Webshop terug aanzetten" in README.md.
    # ("webshop", "webshop.html", "Webshop"),
    ("materialen", "materialen.html", "Materialen"),
    ("ontwerpgids", "ontwerpgids.html", "Ontwerpgids"),
]

HEAD = """<!doctype html>
<!-- Gegenereerd uit src/pages/{source}. Pas dat bestand aan en draai: python tools/build.py -->
<html lang="nl-BE">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{description}">
  <meta name="theme-color" content="#ffffff">
  <link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="assets/fonts/Manrope-Variable.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/css/style.css?v={v}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:type" content="website">
  <script>document.documentElement.classList.add("js");</script>
{head}  <script defer src="assets/js/main.js?v={v}"></script>
{scripts}</head>
<body>
  <a class="skip" href="#main">Naar de inhoud</a>

  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="./" aria-label="Creafluxe, naar de startpagina">
        <img src="assets/img/logo.svg" alt="Creafluxe" width="212" height="94">
      </a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
        <span class="nav-toggle-bar" aria-hidden="true"></span>
        <span class="sr-only">Menu</span>
      </button>
      <nav id="site-nav" class="site-nav" aria-label="Hoofdmenu">
{nav}        <a class="btn btn-small" href="atelier.html#aanvraag">Vraag een offerte</a>
      </nav>
    </div>
  </header>

"""

FOOT = """
  <footer class="site-footer">
    <div class="container footer-inner">
      <img src="assets/img/logo-wit.svg" alt="Creafluxe" width="180" height="80" loading="lazy">
      <div class="footer-cols">
        <div>
          <p class="footer-label">Maken</p>
          <p><a href="atelier.html">Atelier</a><br><a href="realisaties.html">Realisaties</a><br><a href="samenstellen.html">Zelf samenstellen</a><br><a href="doos.html">Doos</a><br><a href="organizer-wand.html">Organizer-wand</a><br><a href="ladeverdeler.html">Ladeverdeler</a></p>
        </div>
        <div>
          <p class="footer-label">Weten</p>
          <p><a href="materialen.html">Materialen</a><br><a href="ontwerpgids.html">Ontwerpgids</a><br><a href="privacy.html">Privacy</a></p>
        </div>
        <div>
          <p class="footer-label">Contact</p>
          <p>{phone}<a href="mailto:contact@creafluxe.be">contact@creafluxe.be</a><br><a href="https://www.instagram.com/creafluxe/" rel="noopener">Instagram</a><br><a href="https://www.facebook.com/profile.php?id=61586495937170" rel="noopener">Facebook</a></p>
        </div>
      </div>
      <p class="footer-small">© <span id="year">2026</span> Creafluxe · {company}</p>
    </div>
  </footer>
</body>
</html>
"""


def partial(match):
    name = match.group(1).strip()
    for path in (SRC / "partials" / name, *sorted((SRC / "partials").glob(name + ".*"))):
        if path.is_file():
            return path.read_text(encoding="utf-8").rstrip("\n")
    sys.exit(f"partial not found: {name}")


def footer():
    phone = COMPANY["phone"]
    line = " · ".join(v for v in (COMPANY["name"], COMPANY["address"], COMPANY["number"]) if v)
    link = f'<a href="tel:{phone.replace(" ", "")}">{phone}</a><br>' if phone else ""
    return FOOT.replace("{phone}", link).replace("{company}", line)


def realisations():
    data = json.loads((ROOT / "assets" / "data" / "realisaties.json").read_text(encoding="utf-8"))
    return [r for r in data["realisaties"] if r.get("show")]


def euro(value):
    return f"{value:.2f}".replace(".", ",").replace(",00", "")


def realisation_card(r, heading, full):
    e = lambda key: htmllib.escape(r[key], quote=True)
    ask = f'atelier.html?zoals={r["id"]}#aanvraag'
    out = [
        '          <li class="work-card">',
        f'            <figure class="work-media"><img src="{e("image")}" alt="{e("alt")}" width="960" height="720" loading="lazy"></figure>',
        f'            <p class="tag">{e("tag")}</p>',
        f'            <{heading}>{e("name")}</{heading}>',
        f'            <p>{e("text")}</p>',
    ]
    if full:
        out.append(f'            <p class="work-spec">{e("material")}</p>')
        if r.get("price"):
            out.append(f'            <p class="work-price">Vanaf € {euro(r["price"])} per stuk</p>')
    out.append(f'            <p class="work-actions"><a class="link-arrow" href="{ask}" aria-label="Zoiets voor mij: {e("name")}">Zoiets voor mij</a>')
    if full and r.get("link"):
        out[-1] += f'<a href="{r["link"]["href"]}">{htmllib.escape(r["link"]["label"])}</a>'
    out[-1] += "</p>"
    out.append("          </li>")
    return "\n".join(out)


def realisation_choice(r):
    e = lambda key: htmllib.escape(r[key], quote=True)
    return (f'                <label class="choice pick"><input type="radio" name="example" value="{r["id"]}">'
            f'<span><img src="{e("image")}" alt="" width="960" height="720" loading="lazy"><strong>{e("name")}</strong></span></label>')


def fill_realisations(text):
    items = realisations()
    blocks = {
        "{{realisaties}}": lambda: "\n".join(realisation_card(r, "h2", True) for r in items),
        "{{realisaties-home}}": lambda: "\n".join(realisation_card(r, "h3", False) for r in items if r.get("home")),
        "{{realisaties-keuze}}": lambda: "\n".join(realisation_choice(r) for r in items),
    }
    for mark, make in blocks.items():
        if mark in text:
            text = text.replace(mark, make())
    return text


def build(page):
    text = page.read_text(encoding="utf-8")
    m = re.match(r"\s*<!--(.*?)-->\s*", text, re.S)
    if not m:
        sys.exit(f"{page.name}: settings block missing")
    meta = {}
    for line in m.group(1).strip().splitlines():
        key, _, value = line.partition(":")
        meta[key.strip()] = value.strip()
    body = re.sub(r"\{\{>\s*([^}]+)\}\}", partial, text[m.end():])
    body = fill_realisations(body)

    nav = "".join(
        '        <a href="{0}"{2}>{1}</a>\n'.format(href, label, ' aria-current="page"' if meta.get("nav") == key else "")
        for key, href, label in NAV
    )
    scripts = "".join(
        '  <script defer src="{0}?v={1}"></script>\n'.format(s.strip(), VERSION)
        for s in meta.get("scripts", "").split(",") if s.strip()
    )
    head = ("  " + meta["head"] + "\n") if meta.get("head") else ""
    html = HEAD.format(source=page.name, title=meta["title"], description=meta["description"],
                       v=VERSION, nav=nav, scripts=scripts, head=head) + body.rstrip("\n") + "\n" + footer()
    (ROOT / page.name).write_text(html, encoding="utf-8", newline="\n")
    print("built", page.name)


if __name__ == "__main__":
    for p in sorted((SRC / "pages").glob("*.html")):
        build(p)
