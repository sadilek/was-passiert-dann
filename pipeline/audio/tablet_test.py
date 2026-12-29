"""What is left of every sound and layer on the speakers of a tablet (nothing below about 180 Hz)?

    python pipeline/audio/tablet_test.py

Prints everything that loses more than 3 LU there, and how much deeper than 150 Hz its energy lies.
"""
import json

import numpy as np
from scipy import signal

from dsp import OUT, SR, WORK, loudness, momentary_max, read_audio

HP = signal.butter(4, 180, "highpass", fs=SR, output="sos")
K = json.loads((OUT / "klang.json").read_text())


def low_share(x):
    m = x.mean(axis=1) if x.ndim == 2 else x
    s = np.abs(np.fft.rfft(m)) ** 2
    return s[np.fft.rfftfreq(len(m), 1 / SR) < 150].sum() / (s.sum() + 1e-20)


rows = []
for n, s in K["sounds"].items():
    if n.startswith("hall_"):
        continue
    d = []
    for i in range(len(s["v"])):
        x = np.load(WORK / "sfx" / f"{n}-{i}.npy").astype(float)
        x = np.concatenate([x, np.zeros((SR // 4,) + x.shape[1:])])
        d.append((momentary_max(x, 0.2) - momentary_max(signal.sosfilt(HP, x, axis=0), 0.2), low_share(x)))
    a, b = np.mean(d, axis=0)
    rows.append((a, b, n))
rows.sort(reverse=True)
print("Klänge mit mehr als 3 LU Verlust:")
for a, b, n in rows:
    if a > 3:
        print(f"  {n:24s} -{a:4.1f} LU   {b * 100:3.0f} % unter 150 Hz")
print("Musik:")
for n, m in K["music"].items():
    for k in m["stems"]:
        x = read_audio(WORK / "wav" / f"{n}-{k}.wav")
        print(f"  {n + '-' + k:24s} -{loudness(x) - loudness(signal.sosfilt(HP, x, axis=0)):4.1f} LU   {low_share(x) * 100:3.0f} % unter 150 Hz")
