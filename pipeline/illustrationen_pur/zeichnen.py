"""
Draws the illustrations of the edition `pur`.

    pipeline/.venv/bin/python pipeline/illustrationen_pur/zeichnen.py level-01 level-05   # some, preview to .shots/illu-pur/
    pipeline/.venv/bin/python pipeline/illustrationen_pur/zeichnen.py --alle --raus       # all, plus WebP and index.json
    … --klein                                                                              # half size, quick look
"""
import argparse
import json
import os
import pathlib
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import aquarell as aq  # noqa: E402
import linien  # noqa: E402
import szenen  # noqa: E402

ZIEL = ROOT / "public" / "illustrationen" / "pur"
BREITE = {"level": 1200, "raum-": 1800, "titel": 2080, "abspa": 2080}  # others 1200
SHOTS = ROOT / ".shots" / "illu-pur"
TMP = ROOT / "pipeline" / "work" / "illu-pur"



def raus(id, D):
    """WebP with alpha, at most twice the size at which the interface shows it."""
    ZIEL.mkdir(parents=True, exist_ok=True)
    w = min(BREITE.get(id[:5], 1200), D.shape[1])
    h = round(D.shape[0] * w / D.shape[1])
    t = np.exp(-D)
    t = np.stack([np.asarray(Image.fromarray(t[..., i].astype(np.float32), "F").resize((w, h), Image.LANCZOS)) for i in range(3)], -1)
    Image.fromarray(aq.to_rgba(-np.log(np.clip(t, 1e-3, 1)))).save(TMP / f"{id}.webp", quality=82, alpha_quality=85, method=6)
    os.replace(TMP / f"{id}.webp", ZIEL / f"{id}.webp")  # in one step: other runs read the folder


def verzeichnis():
    """index.json from whatever is there, in the order of the scenes."""
    ix = {}
    for id, (_, alt) in szenen.SZENEN.items():
        f = ZIEL / f"{id}.webp"
        if f.exists():
            w, h = Image.open(f).size
            ix[id] = {"datei": f.name, "breite": w, "hoehe": h, "alt": alt}
    t = TMP / f"index-{os.getpid()}.json"
    t.write_text(json.dumps(dict(sorted(ix.items())), ensure_ascii=False, indent=2) + "\n")
    os.replace(t, ZIEL / "index.json")
    return ix


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--alle", action="store_true")
    ap.add_argument("--raus", action="store_true")
    ap.add_argument("--klein", action="store_true")
    a = ap.parse_args()
    SHOTS.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    if a.klein:
        linien.KLEIN = 0.5
    for id in (szenen.SZENEN if a.alle else a.ids):
        t0 = time.time()
        fn, alt = szenen.SZENEN[id]
        b = fn()
        D = b.run()
        Image.fromarray(aq.to_rgba(D)).save(TMP / f"{id}.png")
        Image.fromarray(aq.over(D)).save(SHOTS / f"{id}.png")
        if a.raus:
            raus(id, D)
            verzeichnis()
        print(f"{id}: {time.time() - t0:.1f} s", flush=True)
