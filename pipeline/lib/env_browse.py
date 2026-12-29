"""
Contact sheets of Poly Haven thumbnails, to choose assets by eye instead of by name.

  pipeline/.venv/bin/python pipeline/lib/env_browse.py m out.jpg bench_vice_01 drill_press_01 …     models
  pipeline/.venv/bin/python pipeline/lib/env_browse.py t out.jpg wood_table old_wood_floor …        textures
  pipeline/.venv/bin/python pipeline/lib/env_browse.py h out.jpg autumn_field …                      HDRIs
"""
import concurrent.futures as cf
import io
import math
import pathlib
import sys
import urllib.request

from PIL import Image, ImageDraw

CACHE = pathlib.Path(__file__).resolve().parents[1] / "cache" / "thumbs"


def thumb(asset: str) -> Image.Image:
    f = CACHE / f"{asset}.png"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://cdn.polyhaven.com/asset_img/thumbs/{asset}.png?width=256&height=256"
        req = urllib.request.Request(url, headers={"User-Agent": "asset-fetcher"})
        f.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return Image.open(io.BytesIO(f.read_bytes())).convert("RGBA")


def sheet(assets: list[str], out: str, cols: int = 10, size: int = 180) -> None:
    rows = math.ceil(len(assets) / cols)
    img = Image.new("RGB", (cols * size, rows * (size + 14)), (70, 70, 70))
    d = ImageDraw.Draw(img)
    with cf.ThreadPoolExecutor(16) as ex:
        for i, t in enumerate(ex.map(thumb, assets)):
            t.thumbnail((size, size))
            x, y = i % cols * size, i // cols * (size + 14)
            img.paste(t, (x, y), t)
            d.text((x + 2, y + size), assets[i][:30], fill=(255, 255, 255))
    img.save(out, quality=88)


if __name__ == "__main__":
    sheet(sys.argv[3:], sys.argv[2])
