"""
Shows models exactly as Room.ph() places them at yaw 0: seen from the room side (+Z), slightly from above, with the object
names inside each asset (for `pick`), their sizes (x × y × z in cm) and triangle counts.

  pipeline/.venv/bin/python pipeline/lib/env_parts.py out.jpg bench_vice_01 vintage_suitcase …      add --split for one
                                                                                                      cell per object
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import bpy
from PIL import Image, ImageDraw

from lib import env

if __name__ == "__main__":
    out, *names = sys.argv[1:]
    split = "--split" in names
    names = [n for n in names if n != "--split"]
    r = env.Room("_teile")
    r.cfg["defaultCamera"] = {}
    w = r.scene.world.node_tree.nodes["Background"]
    w.inputs[0].default_value, w.inputs[1].default_value = (0.8, 0.85, 1, 1), 0.7
    r.sun((-0.5, -0.8, -0.6), strength=3, angular_radius=5)
    cells = []
    for n in names:
        parts = r._load(n, "1k")
        print(f"{n}:")
        for i, (pn, me) in enumerate(parts):
            lo, hi = r._bbox(me)
            print(f"   [{i}] {pn}  " + "×".join(f"{(b - a) * 100:.1f}" for a, b in zip(lo, hi)) + f"  {len(me.polygons)} Flächen")
        cells += [(n, i, pn) for i, (pn, _) in enumerate(parts)] if split else [(n, None, n)]
    cols = min(6, max(1, math.ceil(math.sqrt(len(cells) * 1.4))))
    S = 260
    sheet = Image.new("RGB", (cols * S, math.ceil(len(cells) / cols) * (S + 14)), (60, 60, 60))
    d = ImageDraw.Draw(sheet)
    for k, (n, pick, label) in enumerate(cells):
        o = r.ph(n, pick=pick, tris=10 ** 9)
        b = o["box"]
        rad = 0.5 * math.dist(b[:3], b[3:])
        c = [(b[i] + b[i + 3]) / 2 for i in range(3)]
        f = env.WORK / "_teile" / "cell.jpg"
        r.render(f, (c, 0, 78, rad / math.sin(math.radians(17))), (S, S), 24)
        x, y = k % cols * S, k // cols * (S + 14)
        sheet.paste(Image.open(f), (x, y))
        d.text((x + 3, y + S), (f"[{pick}] " if pick is not None else "") + label[:40], fill=(255, 255, 255))
        bpy.data.objects.remove(o)
    sheet.save(out, quality=90)
