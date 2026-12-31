"""Make the upload package for easyhost: only what the web server needs.

    python tools/package.py                 update: never touches private/config.php on the server
    python tools/package.py --eerste-keer   first upload: adds private/config.php with the standard settings

Builds the pages first and writes creafluxe-website.zip next to this folder's parent.
"""
import pathlib
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT.parent / "creafluxe-website.zip"
FOLDERS = ("assets", "php", "private")
# The webshop stays off the live site for now (README: "Webshop terug aanzetten").
# php/producten-common.php stays: php/aanvraag.php needs it.
LEAVE_OUT = {"webshop.html", "assets/js/webshop.js", "assets/data/producten.json", "php/producten.php", "php/product-foto.php"}

subprocess.run([sys.executable, str(ROOT / "tools" / "build.py")], check=True, stdout=subprocess.DEVNULL)
files = [ROOT / ".htaccess", ROOT / ".user.ini", ROOT / "robots.txt", ROOT / "sitemap.xml", ROOT / "favicon.ico",
         *sorted(ROOT.glob("*.html"))]
for folder in FOLDERS:
    files += [p for p in sorted((ROOT / folder).rglob("*")) if p.is_file() and p.name != "config.php"]
files = [p for p in files if p.relative_to(ROOT).as_posix() not in LEAVE_OUT]

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for p in files:
        z.write(p, p.relative_to(ROOT).as_posix())
    if "--eerste-keer" in sys.argv:
        z.write(ROOT / "private" / "config.example.php", "private/config.php")
print(f"{OUT} ({len(files)} files, {OUT.stat().st_size / 1e6:.1f} MB)")
