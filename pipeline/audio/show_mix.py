"""Measures test mixes and draws them: python pipeline/audio/show_mix.py name …  (files from mix.ts)

Prints loudness, peak, the loudest 3 s, clicks (isolated sample jumps that no neighbour explains) and writes
pipeline/work/audio/mix/<name>.png: waveform envelope above the spectrogram.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import signal

from dsp import SR, WORK, loudness, read_audio, spectrogram_png, to_db, true_peak_db


def short_term(x, sec=3.0, hop=0.5):
    n, h = int(sec * SR), int(hop * SR)
    return [loudness(x[i:i + n]) for i in range(0, max(1, len(x) - n + 1), h)]


def clicks(x, k=14):
    """Jumps in the second difference that stand k times above the surrounding 5 ms on BOTH sides: real onsets only pass one side."""
    out = []
    for c in range(x.shape[1]):
        d = np.abs(np.diff(x[:, c], 2))
        w = 240
        cs = np.concatenate([[0], np.cumsum(d)])
        i = np.arange(w + 4, len(d) - w - 4)
        left = (cs[i - 3] - cs[i - 3 - w]) / w
        right = (cs[i + 4 + w] - cs[i + 4]) / w
        hit = i[(d[i] > 0.004) & (d[i] > k * (left + 1e-6)) & (d[i] > k * (right + 1e-6))]
        out += [round(h / SR, 3) for h in hit]
    return sorted({float(o) for o in out})


if __name__ == "__main__":
    for name in sys.argv[1:]:
        f = WORK / "mix" / f"{name}.wav"
        x = read_audio(f)
        st = short_term(x)
        print(f"{name:22s} {len(x) / SR:5.1f} s  {loudness(x):6.1f} LUFS  lauteste 3 s {max(st):6.1f}  Spitze {true_peak_db(x):5.1f} dBTP  "
              f"DC {to_db(np.abs(x.mean(axis=0)).max()):5.0f} dB  Knackser {clicks(x)[:12]}")
        png = WORK / "mix" / f"{name}.png"
        spectrogram_png(x, png)
        spec = Image.open(png).convert("RGB")
        w, h = spec.size
        im = Image.new("RGB", (w, h + 160), (12, 12, 16))
        im.paste(spec, (0, 160))
        dr = ImageDraw.Draw(im)
        m = np.abs(x).max(axis=1)
        step = max(1, len(m) // w)
        for i in range(w):
            s = m[i * step:(i + 1) * step]
            if len(s):
                p, r = s.max(), np.sqrt((s ** 2).mean())
                dr.line([(i, 80 - 78 * p), (i, 80 + 78 * p)], fill=(90, 120, 170))
                dr.line([(i, 80 - 78 * r), (i, 80 + 78 * r)], fill=(180, 210, 250))
        im.save(png)
