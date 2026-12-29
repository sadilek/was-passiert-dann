"""
Paints the motifs (paid, cached): python pipeline/illustrationen/zeichnen.py [ids …] [--takes 0,1,2] [--sheet out.jpg] [--cols 2]

Without ids: everything that motive.py asks for, with the chosen take. `--takes` paints alternatives to choose from; the chosen one
is then written into motive.py as `take=`. Reference pictures: the style anchor, reference sheets and photographs of the real 3D
parts (teilfotos.ts).
"""
import argparse
import concurrent.futures as cf
import math

from PIL import Image, ImageDraw

import motive as m
from malen import CACHE, malen

MODEL = "meta/muse-image-2"
PHOTO = (" The other reference pictures show the real objects that appear in this drawing: keep their construction, proportions and details, but redraw them entirely in the pen technique of the first picture, "
         "in the arrangement described here. ")
TEILE = CACHE / "teile"


def anker():
    return malen("anker", m.ANKER, model=MODEL, est=0.02, **m.ANKER_ARGS)


def blatt(name):
    was, ar, photos = m.SHEETS[name]
    return malen(name, m.STYLE + m.ANCHOR + (PHOTO if photos else "") + "Subject: " + was + " " + m.PURE + m.SILENT, refs=[anker()] + [TEILE / f"{p}.png" for p in photos], model=MODEL, est=0.02, aspect_ratio=ar, resolution="2K", take=m.SHEET_TAKES.get(name, 0))


def refs(names):
    return [anker()] + [blatt(n) if n in m.SHEETS else TEILE / f"{n}.png" for n in names]


GROUPS = {"level": (m.LEVEL, m.FULL + m.PURE, "4:3", "1.5K"), "raum": (m.RAUM, m.ROOM, "2:1", "2.5K"), "bild": (m.BILD, m.SCENE, "16:9", "2.5K"), "adele": (m.ADELE, m.FULL + m.PURE, "1:1", "1.5K"),
          "etappe": (m.ETAPPE, m.STAGE, "2:1", "2.5K"), "brief": (m.BRIEF, m.FULL + m.PURE, "1:1", "1.5K"), "einband": (m.EINBAND, m.COVER_END, "3:4", "1.5K"),
          "plan": (m.PLAENE, m.SMALL + m.FULL + m.PURE, "4:3", "1.5K")}
ALL = {v["id"]: (v, *g[1:]) for g in GROUPS.values() for v in g[0]}


def bild(id, take=None):
    v, frame, ar, res = ALL[id]
    r = [x for x in refs(v["refs"])]
    if id.startswith("einband"):
        return malen(id, m.ANCHOR + m.COVER + "Subject: " + v["was"] + " " + frame + m.SILENT, refs=r, model=MODEL, est=0.02, take=v["take"] if take is None else take, aspect_ratio=ar, resolution=res)
    prompt = m.STYLE + m.ANCHOR + (PHOTO if len(r) > 1 else "") + "Subject: " + v["was"] + " " + frame + m.SILENT
    return malen(id, prompt, refs=r, model=MODEL, est=0.02, take=v["take"] if take is None else take, aspect_ratio=ar, resolution=res)


def wand(id, take=None):
    """Drawing for a picture on the wall; paper and lettering are added in wand.py."""
    t = m.WAND_TAKES.get(id, 0) if take is None else take
    if id in m.THINGS:
        was = ("a sheet with exactly twenty small separate objects in a strict regular grid of five columns and four rows, one object centred in each cell, all about the same size, none touching another, wide equal gaps, no grid lines. Row by row from left to right: "
               + "; ".join(m.THINGS[id]) + ".")
        return malen(id, m.STYLE + m.ANCHOR + "Subject: " + was + " " + m.PURE + m.SILENT, refs=[anker()], model=MODEL, est=0.02, take=t, aspect_ratio="5:4", resolution="2.5K")
    v = next(v for v in m.WAND if v["id"] == id)
    r = refs(v["refs"])
    head, end = (m.PLAN, m.PLAN_END) if v["plan"] else (m.STYLE + m.ANCHOR, " " + m.FULL + m.PURE + m.SILENT)
    if v["plan"] and len(r) > 1:
        head += "The second reference picture shows the real object: keep its outer shape. "
    return malen("wand-" + id, head + (PHOTO if len(r) > 1 and not v["plan"] else "") + "Subject: " + v["was"] + end, refs=r, model=MODEL, est=0.02, take=t, aspect_ratio=v["ar"], resolution="2.5K")


WALL = [v["id"] for v in m.WAND] + list(m.THINGS)


def sheet(items, out, cols, w=1000):
    ims = [(t, Image.open(p).convert("RGB")) for t, p in items]
    hs = max(round(i.height * w / i.width) for _, i in ims)
    c = Image.new("RGB", (cols * w, math.ceil(len(ims) / cols) * hs), "white")
    d = ImageDraw.Draw(c)
    for k, (t, i) in enumerate(ims):
        x, y = k % cols * w, k // cols * hs
        c.paste(i.resize((w, round(i.height * w / i.width)), Image.LANCZOS), (x, y))
        d.text((x + 8, y + 8), t, fill="red")
    c.save(out, quality=90)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("ids", nargs="*")
    a.add_argument("--takes")
    a.add_argument("--sheet")
    a.add_argument("--cols", type=int, default=2)
    a = a.parse_args()
    ids = a.ids or list(ALL) + [f"wand-{i}" for i in WALL]
    jobs = [(i, int(t)) for i in ids for t in a.takes.split(",")] if a.takes else [(i, None) for i in ids]
    anker()

    def run(j):
        try:
            return j, blatt(j[0]) if j[0] in m.SHEETS else wand(j[0][5:], j[1]) if j[0].startswith("wand-") else bild(*j)
        except Exception as e:
            print(j, e)
            return j, None

    with cf.ThreadPoolExecutor(6) as ex:
        done = [(f"{i}/{t}", p) for (i, t), p in ex.map(run, jobs) if p]
    if a.sheet:
        sheet(done, a.sheet, a.cols)
