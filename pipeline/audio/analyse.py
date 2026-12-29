"""Measures rendered or encoded files: python pipeline/audio/analyse.py file … (loudness, peak, octave balance, stereo, seam)."""
import sys
from pathlib import Path

import numpy as np
from scipy import signal

from dsp import SR, loudness, read_audio, to_db, true_peak_db

CENTERS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]


def octaves(x):
    f, p = signal.welch(x.mean(axis=1) if x.ndim == 2 else x, SR, nperseg=16384)
    v = np.array([p[(f >= c / 2 ** .5) & (f < c * 2 ** .5)].sum() for c in CENTERS])
    d = 10 * np.log10(v + 1e-20)
    return d - d[5]


def seam(x, n=2048):
    """Largest sample step at the loop point relative to the typical step around it (1 ≈ inaudible)."""
    y = np.concatenate([x[-n:], x[:n]])
    d = np.abs(np.diff(y, axis=0)).max(axis=1) if y.ndim == 2 else np.abs(np.diff(y))
    return float(d[n - 2:n + 1].max() / (np.percentile(d, 99.5) + 1e-9))


if __name__ == "__main__":
    print(f"{'Datei':34s} {'s':>6s} {'LUFS':>6s} {'dBTP':>6s} {'L/R':>5s} {'Naht':>5s}  " + " ".join(f"{c:>5d}" for c in CENTERS))
    for a in sys.argv[1:]:
        x = read_audio(Path(a))
        c = np.corrcoef(x[:, 0], x[:, 1])[0, 1] if x.std() > 0 else 1
        print(f"{Path(a).name:34s} {len(x) / SR:6.1f} {loudness(x):6.1f} {true_peak_db(x):6.1f} {c:5.2f} {seam(x):5.2f}  " + " ".join(f"{v:5.0f}" for v in octaves(x)))
