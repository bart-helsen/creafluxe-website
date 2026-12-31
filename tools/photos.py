"""Make the web versions of the photos: smaller WebP copies next to each JPG.

    python tools/photos.py

Needs Pillow (pip install pillow). Run it after adding or replacing a photo in assets/img/ or
assets/img/realisaties/, then run tools/build.py. For foto.jpg it writes foto-480.webp,
foto-720.webp, ... up to the size of the photo itself. tools/build.py finds these copies and lets
the browser pick the one that fits the screen; the JPG stays as the original.
"""
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
WIDTHS = (320, 480, 720, 960, 1200)
QUALITY = 84   # the difference with the JPG can't be seen; lower gives visible blur in fine engraving

for folder in ("assets/img", "assets/img/realisaties"):
    for photo in sorted((ROOT / folder).glob("*.jpg")):
        image = Image.open(photo).convert("RGB")
        sizes = []
        for width in sorted({w for w in WIDTHS if w < image.width} | {image.width}):
            copy = image if width == image.width else image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
            out = photo.with_name(f"{photo.stem}-{width}.webp")
            copy.save(out, "WEBP", quality=QUALITY, method=6)
            sizes.append(f"{width}: {out.stat().st_size // 1024} kB")
        print(photo.name, f"({photo.stat().st_size // 1024} kB) ->", ", ".join(sizes))
