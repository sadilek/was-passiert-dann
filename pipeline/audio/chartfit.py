"""How well does a take follow our own chart? Compares its harmony bar by bar with the chords of songs.py."""
import sys

import numpy as np

from dsp import SR, read_audio
from hoeren import chroma
from songs import SONGS


def bar_chroma(x, t0, bar, n):
    C = chroma(x, SR // 10)
    out = []
    for i in range(n):
        a, b = t0 + i * bar, t0 + (i + 1) * bar
        out.append(C[:, max(0, int(a * 10)):max(1, int(b * 10))].mean(axis=1) if b > 0 else np.zeros(12))
    return np.array(out)


def template(song):
    T = np.zeros((song.bars, 12))
    for c in song.chords:
        i = int(c.beat // song.meter)
        for p in c.pcs:
            T[i, p % 12] += c.dur
        T[i, c.root % 12] += 0.6 * c.dur
        T[i, c.bass % 12] += 0.4 * c.dur
    return T / np.linalg.norm(T, axis=1, keepdims=True)


def fit(x, song, t0, bar):
    """Mean correlation of bars with the chart for shifts of whole bars; the peak should be at 0 and stand out."""
    B = bar_chroma(x, t0, bar, song.bars)
    B = B - B.mean(axis=1, keepdims=True)
    T = template(song)
    T = T - T.mean(axis=1, keepdims=True)
    B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-9
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    return [round(float((B * np.roll(T, k, axis=0)).sum(axis=1).mean()), 2) for k in range(-4, 5)], np.round((B * T).sum(axis=1), 1)


if __name__ == "__main__":
    f, name, starts = sys.argv[1], sys.argv[2], [float(a) for a in sys.argv[3:]]
    x = read_audio(f)
    song = SONGS[name]()
    bar = song.beats * 60 / song.bpm / song.bars
    for t0 in starts:
        s, per = fit(x, song, t0, bar)
        print(f"ab {t0}: Verschiebung -4…+4 Takte {s}\n   je Takt {per}")
