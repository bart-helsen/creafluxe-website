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
    sitemap: no                  (keep the page out of sitemap.xml; optional, noindex pages stay out anyway)
    image: assets/img/delen/x.jpg   (picture for a shared link, 1200 x 630; optional, see SHARE_IMAGE)
    absolute: yes                (links start with "/": for the 404 page, shown at any address; optional)
    -->

Inside a page, {{> name}} inserts src/partials/name (with or without extension).
{{foto: file.jpg | alt text | sizes | class}} inserts a photo with its smaller web versions
(tools/photos.py); "sizes" tells the browser how wide the photo is shown, "class" is optional.

The realisations live in assets/data/realisaties.json ("show": false hides one). Inside a
page, {{realisaties}} inserts all cards, {{realisaties-home}} the ones with "home": true and
{{realisaties-keuze}} the choices for the request form.
"""
import html as htmllib
import json
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
VERSION = "25"   # raise when CSS or JS changes, so browsers fetch the new files

SITE = "https://creafluxe.be/"   # the live address, for sitemap.xml and the details for Google

# Picture shown when somebody shares a link (WhatsApp, Facebook, LinkedIn): 1200 x 630 JPG.
SHARE_IMAGE = "assets/img/delen/creafluxe.jpg"

# Company details in the footer (required on a Belgian business site), in the contact block on the
# home page and in the details for Google. An empty value is left out of the footer.
COMPANY = {
    "name": "Bart Helsen",
    "street": "Langestraat 13 bus 1/1",
    "postcode": "2235",
    "city": "Houtvenne",
    "phone": "+32 494 26 25 78",
    "mail": "contact@creafluxe.be",
    "instagram": "https://www.instagram.com/creafluxe/",
    "facebook": "https://www.facebook.com/profile.php?id=61586495937170",
    "number": "BE 1032.413.758",          # enterprise and VAT number
}

NAV = [
    ("realisaties", "realisaties.html", "Realisaties"),
    ("samenstellen", "samenstellen.html", "Zelf samenstellen"),
    # The webshop is built but not linked anywhere yet; see "Webshop terug aanzetten" in README.md.
    # ("webshop", "webshop.html", "Webshop"),
    ("materialen", "materialen.html", "Materialen"),
    ("ontwerpgids", "ontwerpgids.html", "Ontwerpgids"),
    ("contact", "./#contact", "Contact"),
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
  <link rel="icon" href="favicon.ico" sizes="32x32">
  <link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">
  <link rel="preload" href="assets/fonts/Manrope-Variable.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/css/style.css?v={v}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:type" content="website">
{share}  <script>document.documentElement.classList.add("js");</script>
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
          <p><a href="materialen.html">Materialen</a><br><a href="ontwerpgids.html">Ontwerpgids</a><br><a href="atelier.html#vragen">Veelgestelde vragen</a><br><a href="voorwaarden.html">Verkoopsvoorwaarden</a><br><a href="voorwaarden.html#garantie">Wettelijke garantie</a><br><a href="privacy.html">Privacy</a></p>
        </div>
        <div>
          <p class="footer-label">Contact</p>
          <p>{phone}<a href="mailto:{mail}">{mail}</a><br><a href="{instagram}" rel="noopener">Instagram</a><br><a href="{facebook}" rel="noopener">Facebook</a></p>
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


def address():
    return f'{COMPANY["street"]}, {COMPANY["postcode"]} {COMPANY["city"]}'


def phone_link():
    return COMPANY["phone"].replace(" ", "")


def footer():
    phone = COMPANY["phone"]
    line = " · ".join(v for v in (COMPANY["name"], address(), COMPANY["number"]) if v)
    link = f'<a href="tel:{phone_link()}">{phone}</a><br>' if phone else ""
    text = FOOT.replace("{phone}", link).replace("{company}", line)
    for key in ("mail", "instagram", "facebook"):
        text = text.replace("{" + key + "}", COMPANY[key])
    return text


def fill_contact(text):
    for mark, value in (("telefoon-link", phone_link()), ("telefoon", COMPANY["phone"]),
                        ("mail", COMPANY["mail"]), ("adres", address().replace(COMPANY["postcode"] + " ", COMPANY["postcode"] + "\u00a0"))):  # postcode and town stay on one line
        text = text.replace("{{" + mark + "}}", htmllib.escape(value))
    return text


def business_details(description):
    """The business in a form Google reads (schema.org, JSON-LD). Visitors don't see it."""
    data = {
        "@context": "https://schema.org",
        "@type": "LocalBusiness",
        "@id": SITE + "#bedrijf",
        "name": "Creafluxe",
        "url": SITE,
        "description": description,
        "logo": SITE + "assets/img/logo.svg",
        "image": SITE + "assets/img/in-de-laser.jpg",
        "telephone": phone_link(),
        "email": COMPANY["mail"],
        "vatID": re.sub(r"[ .]", "", COMPANY["number"]),
        "address": {
            "@type": "PostalAddress",
            "streetAddress": COMPANY["street"],
            "postalCode": COMPANY["postcode"],
            "addressLocality": COMPANY["city"],
            "addressCountry": "BE",
        },
        "sameAs": [COMPANY["instagram"], COMPANY["facebook"]],
    }
    text = json.dumps(data, ensure_ascii=False, indent=2).replace("</", "<\\/")
    return f'  <script type="application/ld+json">\n{text}\n  </script>\n'


def sitemap(names):
    urls = "".join(f'  <url><loc>{SITE}{"" if n == "index.html" else n}</loc></url>\n' for n in names)
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n',
        encoding="utf-8", newline="\n")
    print("built sitemap.xml")


# How wide a photo is shown: on the realisations page (3 columns) and on the home page (4 columns).
CARD_SIZES = "(max-width: 520px) calc(100vw - 40px), (max-width: 1000px) calc(50vw - 32px), 357px"
CARD_SIZES_HOME = "(max-width: 520px) calc(100vw - 40px), (max-width: 1000px) calc(50vw - 32px), 262px"


def realisations():
    data = json.loads((ROOT / "assets" / "data" / "realisaties.json").read_text(encoding="utf-8"))
    return [r for r in data["realisaties"] if r.get("show")]


def jpg_size(path):
    """Width and height from the header of a JPG (no packages needed)."""
    data = path.read_bytes()
    i = 2
    while i < len(data):
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[i + 5:i + 9])
            return width, height
        i += 2 + length
    sys.exit(f"no size found in {path}")


def photo(src, alt, sizes, cls="", first=False):
    """An <img> with the web versions from tools/photos.py; the browser picks the smallest that is sharp enough.
    first=True: the photo is in view when the page opens, so it must not wait."""
    path = ROOT / src
    width, height = jpg_size(path)
    copies = sorted((int(p.stem.rsplit("-", 1)[1]), p.name) for p in path.parent.glob(f"{path.stem}-*.webp")
                    if p.stem[len(path.stem) + 1:].isdigit())
    if not copies:
        print(f"  no web versions of {src}: run python tools/photos.py")
    folder = src.rsplit("/", 1)[0]
    srcset = ", ".join(f"{folder}/{name} {w}w" for w, name in copies)
    out = f'<img src="{src}"'
    if cls:
        out = f'<img class="{cls}" src="{src}"'
    if srcset:
        out += f' srcset="{srcset}" sizes="{sizes}"'
    out += f' alt="{htmllib.escape(alt, quote=True)}" width="{width}" height="{height}"'
    return out + (' fetchpriority="high">' if first else ' loading="lazy">')


def fill_photos(text):
    def one(match):
        parts = [p.strip() for p in match.group(1).split("|")]
        return photo(*parts)
    return re.sub(r"\{\{foto:([^}]+)\}\}", one, text)


def euro(value):
    return f"{value:.2f}".replace(".", ",").replace(",00", "")


def realisation_card(r, heading, full, first=False):
    e = lambda key: htmllib.escape(r[key], quote=True)
    ask = f'atelier.html?zoals={r["id"]}#aanvraag'
    out = [
        '          <li class="work-card">',
        f'            <figure class="work-media">{photo(r["image"], r["alt"], CARD_SIZES if full else CARD_SIZES_HOME, first=first)}</figure>',
        f'            <p class="tag">{e("tag")}</p>',
        f'            <{heading}>{e("name")}</{heading}>',
        f'            <p>{e("text")}</p>',
    ]
    if full:
        out.append(f'            <p class="work-spec">{e("material")}</p>')
        if r.get("price"):
            out.append(f'            <p class="work-price">Vanaf € {euro(r["price"])} per stuk <small>incl. btw</small></p>')
        elif r.get("priceText"):
            out.append(f'            <p class="work-price">{e("priceText")} <small>incl. btw</small></p>')
    out.append(f'            <p class="work-actions"><a class="link-arrow" href="{ask}" aria-label="Zoiets voor mij: {e("name")}">Zoiets voor mij</a>')
    if full and r.get("link"):
        out[-1] += f'<a href="{r["link"]["href"]}">{htmllib.escape(r["link"]["label"])}</a>'
    out[-1] += "</p>"
    out.append("          </li>")
    return "\n".join(out)


def realisation_choice(r):
    e = lambda key: htmllib.escape(r[key], quote=True)
    return (f'                <label class="choice pick"><input type="radio" name="example" value="{r["id"]}">'
            f'<span>{photo(r["image"], "", "150px")}<strong>{e("name")}</strong></span></label>')


def fill_realisations(text):
    items = realisations()
    blocks = {
        "{{realisaties}}": lambda: "\n".join(realisation_card(r, "h2", True, first=i == 0) for i, r in enumerate(items)),
        "{{realisaties-home}}": lambda: "\n".join(realisation_card(r, "h3", False) for r in items if r.get("home")),
        "{{realisaties-keuze}}": lambda: "\n".join(realisation_choice(r) for r in items),
    }
    for mark, make in blocks.items():
        if mark in text:
            text = text.replace(mark, make())
    return text


def share_tags(name, meta):
    """The fixed address of the page (canonical) and the picture for a shared link."""
    if "noindex" in meta.get("head", ""):
        return ""
    address = SITE + ("" if name == "index.html" else name)
    image = meta.get("image", SHARE_IMAGE)
    if jpg_size(ROOT / image) != (1200, 630):
        sys.exit(f"{image}: a share image must be 1200 x 630")
    return (f'  <meta property="og:url" content="{address}">\n'
            f'  <meta property="og:image" content="{SITE}{image}">\n'
            '  <meta property="og:image:width" content="1200">\n'
            '  <meta property="og:image:height" content="630">\n'
            '  <meta property="og:site_name" content="Creafluxe">\n'
            '  <meta property="og:locale" content="nl_BE">\n'
            '  <meta name="twitter:card" content="summary_large_image">\n'
            f'  <link rel="canonical" href="{address}">\n')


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
    body = fill_photos(fill_contact(fill_realisations(body)))

    nav = "".join(
        '        <a href="{0}"{2}>{1}</a>\n'.format(href, label, ' aria-current="page"' if meta.get("nav") == key else "")
        for key, href, label in NAV
    )
    scripts = "".join(
        '  <script defer src="{0}?v={1}"></script>\n'.format(s.strip(), VERSION)
        for s in meta.get("scripts", "").split(",") if s.strip()
    )
    head = ("  " + meta["head"] + "\n") if meta.get("head") else ""
    if page.name == "index.html":
        head += business_details(meta["description"])
    html = HEAD.format(source=page.name, title=meta["title"], description=meta["description"], share=share_tags(page.name, meta),
                       v=VERSION, nav=nav, scripts=scripts, head=head) + body.rstrip("\n") + "\n" + footer()
    if meta.get("absolute") == "yes":
        html = re.sub(r'(href|src)="(?:\./)?(?=assets/|favicon\.ico|#contact|"|[a-z0-9-]+\.html)', r'\1="/', html)
    (ROOT / page.name).write_text(html, encoding="utf-8", newline="\n")
    print("built", page.name)
    return meta.get("sitemap") != "no" and "noindex" not in meta.get("head", "")


if __name__ == "__main__":
    sitemap([p.name for p in sorted((SRC / "pages").glob("*.html")) if build(p)])
