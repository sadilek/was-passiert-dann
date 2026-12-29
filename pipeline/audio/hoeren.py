"""Listens to a take with instruments: tempo and its steadiness, key, sections, levels, artefacts, possible voices.

    python pipeline/audio/hoeren.py cache/lyria/werkstatt-1.mp3 [bpm]
"""
import re
import sys
from pathlib import Path

import numpy as np
from scipy import signal

from dsp import SR, WORK, loudness, read_audio, spectrogram_png, true_peak_db

HOP = 240  # 5 ms
NOTES = "C Db D Eb E F Gb G Ab A Bb B".split()
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def stft(x, n=2048, hop=HOP):
    m = x.mean(axis=1) if x.ndim == 2 else x
    _, _, S = signal.stft(m, SR, nperseg=n, noverlap=n - hop, boundary="zeros", padded=True)
    return np.abs(S)


def onsets(x):
    """Onset strength at 200 Hz: spectral flux of the compressed magnitude in 29 bands."""
    S = stft(x)
    f = np.fft.rfftfreq(2048, 1 / SR)
    edges = np.geomspace(60, 14000, 30)
    B = np.array([S[(f >= a) & (f < max(b, a + 24))].sum(axis=0) for a, b in zip(edges, edges[1:])])
    L = np.log1p(200 * B / (B.max() + 1e-9))
    d = np.maximum(0, L[:, 2:] - L[:, :-2]).sum(axis=0)
    d = np.concatenate([[0], d, [0]])
    return d - signal.medfilt(d, 41)


def beat_fit(o, bpm, t0=0.0, t1=None, span=0.02):
    """Best tempo near `bpm` and phase of a perfectly regular grid: (bpm, phase in s, contrast 0…1)."""
    fs = SR / HOP
    a, b = int(t0 * fs), int((t1 or len(o) / fs) * fs)
    seg = np.maximum(o[a:b], 0)
    t = np.arange(len(seg)) / fs
    best = (0, bpm, 0)
    for v in np.linspace(bpm * (1 - span), bpm * (1 + span), 401):
        z1 = (seg * np.exp(-2j * np.pi * t * v / 60)).sum()
        z = z1 + 0.5 * (seg * np.exp(-2j * np.pi * t * v / 30)).sum()
        if abs(z) > best[0]:
            best = (abs(z), v, (-np.angle(z1) / (2 * np.pi) * 60 / v) % (60 / v))
    return best[1], (t0 + best[2]), best[0] / (seg.sum() + 1e-9)


def tempo(o, lo=60, hi=200):
    fs = SR / HOP
    x = o - o.mean()
    ac = signal.fftconvolve(x, x[::-1])[len(x) - 1:]
    out = []
    for v in np.arange(lo, hi, 0.25):
        lag = 60 / v * fs
        s = sum(ac[int(round(lag * k))] / k ** 0.3 for k in (1, 2, 3, 4, 6, 8) if lag * k < len(ac))
        out.append((s / ac[0], v))
    out.sort(reverse=True)
    picks = []
    for s, v in out:
        if all(abs(v / p[1] - 1) > 0.03 for p in picks):
            picks.append((round(float(s), 2), float(v)))
        if len(picks) == 4:
            break
    return picks


def chroma(x, hop=SR // 4):
    """12 pitch classes, four frames per second."""
    n = 16384
    S = stft(x, n, hop)
    f = np.fft.rfftfreq(n, 1 / SR)
    ok = (f > 60) & (f < 2200)
    pc = np.round(12 * np.log2(f[ok] / 440) + 69).astype(int) % 12
    W = np.sqrt(S[ok])
    C = np.array([W[pc == k].mean(axis=0) for k in range(12)])
    C -= C.min(axis=0)
    return C / (np.linalg.norm(C, axis=0) + 1e-9)


def key(C):
    v = C.mean(axis=1)
    r = []
    for k in range(12):
        for name, prof in (("dur", MAJOR), ("moll", MINOR)):
            r.append((round(float(np.corrcoef(np.roll(prof, k), v)[0, 1]), 2), f"{NOTES[k]}-{name}"))
    return sorted(r, reverse=True)[:3]


if __name__ == "__main__":
    for a in [a for a in sys.argv[1:] if "." in a and not a.replace(".", "").isdigit()]:
        f = Path(a)
        x = read_audio(f)
        o = onsets(x)
        meta = f.with_suffix(".txt")
        note = meta.read_text() if meta.exists() else ""
        m = re.search(r"exactly ([\d.]+) BPM", note)
        bpm = float(m[1]) if m else tempo(o)[0][1]
        n = len(x) / SR
        print(f"== {f.name}: {n:.2f} s  {loudness(x):.1f} LUFS  {true_peak_db(x):.1f} dBTP  L/R {np.corrcoef(x[:, 0], x[:, 1])[0, 1]:.2f}  Anfang {np.argmax(np.abs(x).max(axis=1) > 0.003) / SR:.3f} s")
        v, ph, c = beat_fit(o, bpm)
        beat = 60 / v
        seg = []
        for t in np.arange(0, n - 15, n / 8):
            _, pp, cc = beat_fit(o, v, t, min(n, t + n / 8), 0.0001)
            seg.append(f"{((pp - ph + beat / 2) % beat - beat / 2) * 1000:+.0f}/{cc:.2f}")
        print(f"   Raster {v:.3f} bpm (Soll {bpm:g}), Phase {ph * 1000:.0f} ms, Kontrast {c:.2f}; Abweichung ms/Kontrast je Achtel:", " ".join(seg), "| Kandidaten", tempo(o)[:3])
        C = chroma(x)
        h = C.shape[1] // 2
        print("   Tonart", key(C), "Hälften:", key(C[:, :h])[0][1], key(C[:, h:])[0][1])
        st = [round(loudness(x[int(t * SR):int((t + n / 16) * SR)]), 1) for t in np.arange(0, n - 1, n / 16)][:16]
        print("   Lautheit", st)
        print("   Teile", re.findall(r"## .*", note), re.findall(r"> (is_instrumental.*|duration.*|bpm.*)", note))
        spectrogram_png(x, WORK / "png" / f"lyria-{f.stem}.png")
