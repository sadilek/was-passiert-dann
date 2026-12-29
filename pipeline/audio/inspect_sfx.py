"""Table and contact sheet of the rendered effects: python pipeline/audio/inspect_sfx.py out.png name-0 name-1 …"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from analyse import seam
from dsp import SR, WORK, momentary_max, spectrogram_png, to_db


def stats(y):
    m = y.mean(axis=1) if y.ndim == 2 else y
    sp = np.abs(np.fft.rfft(m)) ** 2
    f = np.fft.rfftfreq(len(m), 1 / SR)
    c = np.cumsum(sp) / sp.sum()
    e = np.cumsum(m ** 2) / np.sum(m ** 2)
    q = [f[np.searchsorted(c, x)] for x in (0.1, 0.5, 0.9)]
    return len(m) / SR, momentary_max(y, 0.2), to_db(np.max(np.abs(y)) / np.sqrt(np.mean(m ** 2))), q, np.searchsorted(e, 0.9) / SR


if __name__ == "__main__":
    out, names = Path(sys.argv[1]), sys.argv[2:]
    cols = 5
    W, H = 380, 210
    sheet = Image.new("RGB", (cols * W, (len(names) + cols - 1) // cols * H))
    print(f"{'Klang':22s} {'s':>5s} {'LUFS':>6s} {'Crest':>5s} {'f10':>6s} {'f50':>6s} {'f90':>6s} {'E90 s':>6s} {'Naht':>5s}")
    for i, n in enumerate(names):
        y = np.load(WORK / "sfx" / f"{n}.npy").astype(float)
        d, l, cr, q, e90 = stats(y)
        print(f"{n:22s} {d:5.2f} {l:6.1f} {cr:5.1f} {q[0]:6.0f} {q[1]:6.0f} {q[2]:6.0f} {e90:6.3f} {seam(y):5.2f}")
        t = WORK / "png" / "tmp.png"
        spectrogram_png(y, t, H - 14, W - 6, floor=-90)
        im = Image.open(t)
        sheet.paste(im, ((i % cols) * W, i // cols * H + 14))
        ImageDraw.Draw(sheet).text(((i % cols) * W + 2, i // cols * H + 1), f"{n}  {d:.2f}s", fill=(255, 255, 255))
    sheet.save(out)
