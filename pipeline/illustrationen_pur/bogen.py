"""
Contact sheets.

    bogen.py out.jpg columns width id id …    # previews from .shots/illu-pur/
    bogen.py --fertig                         # the delivered WebP files, multiplied onto the interface's paper → kontaktbogen.jpg
"""
import json
import pathlib
import sys

from PIL import Image, ImageChops

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHOTS = ROOT / ".shots" / "illu-pur"
PUR = ROOT / "public" / "illustrationen" / "pur"
PAPIER = (230, 234, 224)


def bogen(ims, out, cols=3, w=800, pad=10, bg=(120, 124, 120)):
    ims = [i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in ims]
    rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
    H = sum(max(i.height for i in r) + pad for r in rows) + pad
    s = Image.new("RGB", (cols * (w + pad) + pad, H), bg)
    y = pad
    for r in rows:
        for k, i in enumerate(r):
            s.paste(i, (pad + k * (w + pad), y))
        y += max(i.height for i in r) + pad
    s.save(out, quality=88)
    return s


def auf_papier(f):
    im = Image.open(f).convert("RGBA")
    weiss = Image.new("RGBA", im.size, (255, 255, 255, 255))
    return ImageChops.multiply(Image.alpha_composite(weiss, im).convert("RGB"), Image.new("RGB", im.size, PAPIER))


if __name__ == "__main__":
    if sys.argv[1] == "--fertig":
        ix = json.loads((PUR / "index.json").read_text())
        teil = lambda ids, cols, w: bogen([auf_papier(PUR / ix[i]["datei"]) for i in ids], SHOTS / "_teil.png", cols, w)
        gross = [teil(["titel", "abspann"], 2, 1010), teil([i for i in ix if i.startswith("raum-")][:3], 3, 670), teil([i for i in ix if i.startswith("raum-")][3:], 3, 670), teil(["haende", "handschuhe", "ruecken"], 3, 670), teil([i for i in ix if i.startswith("level-")], 4, 500)]
        W = max(g.width for g in gross)
        s = Image.new("RGB", (W, sum(g.height for g in gross)), (120, 124, 120))
        y = 0
        for g in gross:
            s.paste(g, (0, y))
            y += g.height
        s.save(SHOTS / "kontaktbogen.jpg", quality=88)
        (SHOTS / "_teil.png").unlink()
    else:
        out, cols, w, *ids = sys.argv[1:]
        bogen([Image.open(SHOTS / f"{i}.png").convert("RGB") for i in ids], SHOTS / out, int(cols), int(w))
