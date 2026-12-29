"""Checks the encoded files as the game plays them.

    python pipeline/audio/check_loops.py [pur|plus]

Music: puts the segments together with the cross-fade of src/audio/reel.ts and compares them with the uncut wave form, if there
is one (pipeline/work/audio/wav): `Rest` is the error in dB within 50 ms around the cuts against the error elsewhere, so 0
means that a cut is no worse than the codec itself. Seam = largest sample step at a cut relative to the loud steps around it.
Sounds: seam at the loop point. Up to about 1 is inaudible.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

from analyse import seam
from dsp import OUT, SR, WORK, as_browser, loudness, read_audio, secs, to_db, true_peak_db

ED = sys.argv[1] if len(sys.argv) > 1 else "pur"
DIR = OUT.parent / ED
K = json.loads((DIR / "klang.json").read_text())
FADE = 0.02
tmp = Path(tempfile.mkdtemp()) / "x.webm"


def decode(data: bytes) -> np.ndarray:
    tmp.write_bytes(data)
    return as_browser(read_audio(tmp))


def reel(m: dict, stem: dict) -> np.ndarray:
    data = (DIR / stem["f"]).read_bytes()
    n, h, front = m["cuts"][-1], secs(FADE / 2), secs(m["margin"])
    out = np.zeros((n, 2))
    k = len(m["cuts"]) - 1
    for i in range(k):
        a, b = m["cuts"][i], m["cuts"][i + 1]
        x = decode(data[stem["s"][i]:stem["s"][i + 1]])
        w = np.ones(b - a + 2 * h)
        ramp = np.linspace(0, 1, 2 * h, endpoint=False)
        w[:2 * h] = ramp
        w[-2 * h:] = 1 - ramp
        if not m["loop"]:
            w[:] = 1
        y = x[front - h:front - h + len(w)]
        y = np.concatenate([y, np.zeros((len(w) - len(y), 2))]) * w[:, None]
        idx = np.arange(a - h, b + h)
        ok = np.ones(len(idx), bool) if m["loop"] else (idx >= 0) & (idx < n)
        np.add.at(out, idx[ok] % n, y[ok])
    return out


worst = (0, "")
for name, m in K["music"].items():
    if "cuts" not in m:
        print(f"{name}: altes Format, neu bauen")
        continue
    mix, parts = 0, []
    for stem, f in m["stems"].items():
        y = reel(m, f)
        mix = mix + y
        seams = [seam(np.roll(y, -c, axis=0)) for c in m["cuts"][:-1]] if m["loop"] else [0]
        worst = max(worst, (max(seams), f"{name}-{stem}"))
        rest = ""
        src = WORK / "wav" / f"{name}-{stem}.wav"
        if ED == "pur" and m["loop"] and src.exists():
            x = read_audio(src)
            e = ((x - y) ** 2).mean(axis=1)
            near = np.zeros(len(e), bool)
            for c in m["cuts"][:-1]:
                near[np.arange(c - secs(0.025), c + secs(0.025)) % len(e)] = True
            rest = f" Rest {10 * np.log10((e[near].mean() + 1e-15) / (e[~near].mean() + 1e-15)):+.1f}"
        parts.append(f"{stem} {loudness(y):.1f}/{max(seams):.2f}{rest}")
    print(f"{name:22s} {m['length']:7.2f} s {len(m['cuts']) - 1:3d} Abschnitte {loudness(mix):6.1f} LUFS {true_peak_db(mix):5.1f} dBTP  [{'; '.join(parts)}]", flush=True)
print("Musik: schlechteste Naht", worst)
bad = []
for name, s in K["sounds"].items():
    if "loop" not in s:
        continue
    data = (DIR / s["f"]).read_bytes()
    for off, n, sec, _ in s["v"]:
        x = decode(data[off:off + n])
        bad.append((round(seam(x[round(s["loop"] * SR):round((s["loop"] + sec) * SR)]), 2), name))
bad.sort(reverse=True)
print("Schleifen: schlechteste Nähte", bad[:8])
