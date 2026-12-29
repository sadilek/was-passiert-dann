"""Cuts the travel pieces (reisen.py) out of the paid takes (lyria.py) and adds them to `plus`. Costs nothing.

    pipeline/.venv/bin/python pipeline/audio/reise.py --lesen reise-01-a1   tempo, first downbeat and bass notes bar by bar
    pipeline/.venv/bin/python pipeline/audio/reise.py reise-01 …            cut, layer and pack; previews in pipeline/work/audio/reise/

What has been read goes into CUTS: take, first downbeat in seconds, measured tempo, number of bars that go round.
The layers for the run are made the way the rooms got theirs (plus/score_plus.py).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage, signal

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "plus")]
import score_plus as rooms  # noqa: E402
from build import pack_music, write_index  # noqa: E402
from dsp import OUT, SR, WORK, bp, eq, hp, loudness, lp, read_audio, secs, true_peak_db, write_wav  # noqa: E402
from hoeren import HOP, NOTES, onsets  # noqa: E402
from reisen import REISEN  # noqa: E402

CACHE = HERE.parent / "cache" / "lyria"
PLUS = OUT.parent / "plus"
LOOK = WORK / "reise"
#: Semitones by which a take is moved, tempo included: the cadences of the room follow, so the key has to be right.
SHIFT = {"reise-05": -1, "reise-10": -1}
#: How much softer than in the rooms the brushes of the run are, in dB.
BRUSHES = 2.0
#: What Astra asked for: seconds from and to in the cut piece (beyond its length: over the seam), dB, above which frequency.
#: "musik" is the recording, "besen" the two layers of the run. Lissabon: four dry knocks on the guitar that sounded like parts.
RIDES = {
    "reise-02": [("musik", 64, 71, -1.5, 600), ("besen", 105, 127.7, -3, 4500)],
    "reise-03": [("musik", a, a + 0.07, -11, 250) for a in (95.0, 95.352, 100.705, 101.065)],
    "reise-04": [("musik", 113, 119, -2, 150), ("musik", 78, 90, -2, 150)],
    "reise-05": [("musik", 56, 68, -2, 600)],
    # The wood blocks on two and three; -3 where a string is plucked at the same time.
    "reise-08": [("musik", 72, 76, -1.5, 600)] + [("musik", a, a + 0.07, g, 250) for a, g in
        ((13.195, -5), (13.795, -5), (15.595, -3), (16.795, -5), (17.395, -5), (19.195, -3), (20.395, -5), (20.995, -3), (22.795, -3), (24.0, -5), (24.6, -3))],
    "reise-10": [("besen", 108, 163, -3.5, 4500)],
}
KBPS = {"bau": 66, "puls": 24, "spannung": 31}

CUTS: dict[str, tuple[str, float, float, int]] = {
    "reise-01": ("reise-01-a1", 1.320, 92.944, 48),
    "reise-02": ("reise-02-a1", 0.836, 94.998, 60),
    "reise-03": ("reise-03-a1", 1.576, 84.003, 40),
    "reise-04": ("reise-04-a1", 6.072, 120.002, 76),
    "reise-05": ("reise-05-a1", 1.424, 110.001, 72),
    "reise-06": ("reise-06-a1", 0.078, 97.999, 47),
    "reise-07": ("reise-07-a2", 0.650, 100.0, 48),
    "reise-08": ("reise-08-a1", 4.026, 100.002, 60),
    "reise-09": ("reise-09-a1", 6.216, 87.975, 40),
    "reise-10": ("reise-10-a1", 0.109, 84.002, 56),
}
#: The barrel organ would not play a waltz.
METER = {"reise-07-a1": 4}
#: After the cut these begin again from the top, played the same way: its first beat is the end of the round, nothing to lay over it.
AGAIN = {"reise-07-a2"}
#: Places where a player came in late: from which second on how much is taken out.
SPLICE = {"reise-09-a1": (38.02, 0.165)}


def load(take: str) -> np.ndarray:
    x = read_audio(CACHE / f"{take}.mp3")
    if take in SPLICE:
        at, out = SPLICE[take]
        i, j, n = secs(at), secs(at + out), secs(0.04)
        w = np.linspace(0, np.pi / 2, n)[:, None]
        x = np.concatenate([x[:i], x[i:i + n] * np.cos(w) + x[j:j + n] * np.sin(w), x[j + n:]])
    return x


def bass(m: np.ndarray, t: float) -> str:
    s = m[max(0, secs(t - 0.01)):secs(t + 0.5)]
    if len(s) < SR // 4 or loudness(s) < -45:
        return "–"
    sp = np.abs(np.fft.rfft(s * np.hanning(len(s)), SR * 2))
    k = np.argmax(sp[76:400]) + 76
    return NOTES[int(round(12 * np.log2(k / 2 / 440) + 69)) % 12]


def track(x: np.ndarray, bpm: float) -> np.ndarray:
    """Follows the beat (dynamic programming, after Ellis), seconds. Finds soft attacks that a fit to the whole piece misses."""
    o = np.maximum(onsets(x), 0)
    o /= o.std()
    fs = SR / HOP
    period = 60 / bpm * fs
    best, back = o.copy(), np.full(len(o), -1)
    lo, hi = int(period * 0.7), int(period * 1.35)
    for i in range(hi, len(o)):
        k = np.arange(i - hi, i - lo)
        s = best[k] - 400 * np.log((i - k) / period) ** 2
        j = int(np.argmax(s))
        best[i], back[i] = o[i] + s[j], k[j]
    i = int(np.argmax(best[-int(2 * period):])) + len(o) - int(2 * period)
    found = []
    while i > 0:
        found.append(i / fs)
        i = back[i]
    b = np.array(found[::-1])
    # Neither the search for the first beat nor the last notes ringing out.
    return b[(b > 1) & (b < len(x) / SR - 12)]


def key(x: np.ndarray) -> str:
    """The three keys that fit best (profiles by Krumhansl) and how far the tuning is off, for the whole recording."""
    n, note = 16384, np.zeros(1200)
    m = x.mean(axis=1)
    f = np.fft.rfftfreq(n, 1 / SR)
    use = (f > 110) & (f < 2200)
    for i in range(0, len(m) - n, n):
        a = np.abs(np.fft.rfft(m[i:i + n] * np.hanning(n))) * use
        k = np.flatnonzero((a[1:-1] > a[:-2]) & (a[1:-1] > a[2:]) & (a[1:-1] > a.max() * 0.05)) + 1
        l, c, r = np.log(a[k - 1] + 1e-9), np.log(a[k]), np.log(a[k + 1] + 1e-9)
        g = (k + 0.5 * (l - r) / (l - 2 * c + r)) * SR / n
        np.add.at(note, (np.round(1200 * np.log2(g / 440) + 900).astype(int)) % 1200, a[k] ** 0.5)
    off = max(range(-50, 50), key=lambda d: note[(np.arange(12)[:, None] * 100 + d + np.arange(-8, 9)) % 1200].sum())
    chroma = note[(np.arange(12)[:, None] * 100 + off + np.arange(-40, 41)) % 1200].sum(axis=1)
    major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
    minor = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
    fit = sorted(((np.corrcoef(np.roll(q, k), chroma)[0, 1], f"{NOTES[k]}-{s}") for k in range(12) for q, s in ((major, "Dur"), (minor, "Moll"))), reverse=True)
    return f"{', '.join(f'{n} {c:.2f}' for c, n in fit[:3])}; Stimmung {off:+d} Cent"


def beats(x: np.ndarray, bpm: float) -> tuple[float, float, float]:
    """An even grid through the beats: beat in seconds, time of the first one, scatter in seconds."""
    b = track(x, bpm)
    k = np.arange(len(b))
    beat, first = np.polyfit(k, b, 1)
    return beat, first % beat, float((b - first - beat * k).std())


def straighten(x: np.ndarray, bpm: float) -> tuple[np.ndarray, float]:
    """The players breathe by a few hundredths of a second, the pulse of the run does not. Pulls the recording onto the even grid,
    so slowly that the pitch never moves by more than 14 cents. Also returns the largest shift in seconds."""
    b = track(x, bpm)
    k = np.arange(len(b))
    beat, first = np.polyfit(k, b, 1)
    off = ndimage.gaussian_filter1d(ndimage.median_filter(b - first - beat * k, 5, mode="nearest"), 3.5, mode="nearest")
    # Halfway between the tightest slopes above and below.
    far = beat * (2 ** (14 / 1200) - 1) * np.abs(k[:, None] - k)
    off = ((off + far).min(axis=1) + (off - far).max(axis=1)) / 2
    t = np.arange(len(x)) / SR
    at = (t + np.interp(t, first + beat * k, off)) * SR * 4
    fine = signal.resample_poly(x, 4, 1, axis=0)
    i = np.clip(at.astype(int), 1, len(fine) - 3)
    f = np.clip(at - i, 0, 1)[:, None]
    a, c, d, e = fine[i - 1], fine[i], fine[i + 1], fine[i + 2]
    return c + 0.5 * f * (d - a + f * (2 * a - 5 * c + 4 * d - e + f * (3 * (c - d) + e - a))), float(np.abs(off).max())


def excerpt(name: str, n: int) -> np.ndarray:
    """Like `excerpt` of the rooms, from the straightened recording: the end rings into the beginning, quiet passages come up."""
    take, at, bpm, _ = CUTS[name]
    x, shift = straighten(load(take), bpm)
    print(f"  {name}: Zeitmaß gerichtet, höchstens {shift * 1000:.0f} ms")
    slower = 2 ** (-SHIFT.get(name, 0) / 12)
    x = signal.resample_poly(x, round(185 * slower), 185, axis=0) if name in SHIFT else x
    x = x[secs(at * slower):]
    a, b = secs(0.008), secs(1.45)
    x = np.pad(x, ((0, max(0, n + b - len(x))), (0, 0)))
    y = x[:n].copy()
    y[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None]
    if take in AGAIN:
        w = np.clip((np.arange(secs(0.55)) / SR - 0.45) / 0.1, 0, 1)[:, None]
        y[:len(w)] = x[n:n + len(w)] * (1 - w) + x[:len(w)] * w
    else:
        y[:b] += x[n:n + b] * np.cos(np.linspace(0, np.pi / 2, b))[:, None] ** 3
    y = hp(np.concatenate([y[-SR:], y]), 38)[SR:]
    level = np.sqrt(np.mean(y[:len(y) // 2400 * 2400].reshape(-1, 4800) ** 2, axis=1))
    env = signal.fftconvolve(level, np.hanning(101) / 50, mode="same")
    return y * np.interp(np.arange(n), np.arange(len(env)) * 2400, (np.median(env) / np.maximum(0.001, env)).clip(0.52, 3) ** 0.48)[:, None]


def ride(name: str, what: str, y: np.ndarray) -> np.ndarray:
    for on, a, b, gain, above in RIDES.get(name, []):
        if on == what:
            edge = min(0.6, (b - a) / 8)
            at = (np.arange(len(y)) / SR - a) % (len(y) / SR)
            window = np.clip(np.minimum(at, b - a - at) / edge, 0, 1)
            high = signal.sosfiltfilt(signal.butter(2, above, "high", fs=SR, output="sos"), y, axis=0)
            y = y - (1 - 10 ** (gain / 20)) * window[:, None] * high
    return y


def bass_lag(m: np.ndarray, beat: float, phase: float) -> float:
    """Where the plucked bass strikes relative to the grid, in seconds: slow attacks above it pull the grid along. The pulse has
    to meet the bass. The filter itself accounts for about 0.01."""
    e = np.sqrt(np.convolve(bp(m, 60, 300, 2) ** 2, np.ones(240) / 240, "same"))[::48]
    level = np.log1p(200 * e / e.max())
    rise = np.concatenate([np.zeros(4), np.maximum(0, level[8:] - level[:-8]), np.zeros(4)])
    t = phase + beat * np.arange(2, int((len(m) / SR - 13) / beat))
    return max(np.arange(-0.12, 0.12, 0.004), key=lambda d: rise[((t + d) * 1000).astype(int)].mean())


def read(take: str) -> None:
    p = REISEN[take.rsplit("-", 1)[0]]
    x = load(take)
    m, meter = x.mean(axis=1), METER.get(take, p["meter"])
    beat, phase, scatter = beats(x, p["bpm"])
    n = int((len(x) / SR - phase) / beat)
    # On a first beat the bass strikes and its note is one that the next beat keeps.
    env = np.sqrt(np.convolve(lp(m, 260) ** 2, np.ones(480) / 480, "same"))[::240]
    rise = np.maximum(0, np.diff(np.log1p(300 * env), prepend=0))
    names = [bass(m, phase + i * beat) for i in range(n)]
    score = []
    for k in range(meter):
        hits = [rise[max(0, int((phase + i * beat - 0.06) * 200)):][:26].max() for i in range(k, n - 1, meter)]
        new = [names[i] != names[i - 1] and names[i] == names[i + 1] for i in range(k + meter, n - 1, meter)]
        score.append((round(float(np.mean(hits)), 2), round(float(np.mean(new)), 2), round(float(phase + k * beat), 3)))
    print(f"{take}: {60 / beat:.3f} bpm, Streuung {scatter * 1000:.0f} ms, Bass {bass_lag(m, beat, phase) * 1000:+.0f} ms; je Zählzeit (Bassanschlag, neuer Grundton, Sekunde): {score}")
    print("Tonart:", key(x))
    # In 4/4 the middle of the bar looks almost the same: read the table for both.
    first = max(range(meter), key=lambda k: score[k][0] + 2 * score[k][1])
    at = phase + first * beat
    print(f"wahrscheinlich erste Eins {at:.3f} s; so gelesen:")
    for bar in range(int((len(x) / SR - at) / (beat * meter))):
        t = at + bar * meter * beat
        s = x[secs(t):secs(t + meter * beat)]
        print(f"{bar + 1:4} {' '.join(f'{bass(m, t + k * beat):2}' for k in range(meter))} {loudness(s):6.1f}", end="\n" if bar % 4 == 3 else "  |")
    print()


def render(name: str) -> dict:
    take, at, bpm, bars = CUTS[name]
    meter = METER.get(take, REISEN[name]["meter"])
    beat = 60 / bpm * 2 ** (-SHIFT.get(name, 0) / 12)
    rooms.TAKES[name] = (take, at)
    x = ride(name, "musik", excerpt(name, secs(bars * meter * beat)))
    meta = {"beat": round(beat, 6), "bar": round(meter * beat, 6)}
    stems = rooms.layers(name, x, meta)
    # The brushes were too present over twenty minutes of quiet music (Astra).
    for k in ("puls", "spannung"):
        stems[k] = ride(name, "besen", eq(stems[k], ("high", 4500, -BRUSHES)))
    LOOK.mkdir(parents=True, exist_ok=True)
    s = secs(6)
    for k, y in {"bau": stems["bau"], "lauf": sum(stems.values())}.items():
        # The way it is heard: once round and over the seam.
        write_wav(LOOK / f"{name}-{k}.wav", np.concatenate([y, y[:2 * s]]))
        print(f"  {name}-{k}: {loudness(y):.1f} LUFS, {true_peak_db(y):.1f} dBTP, Naht {loudness(np.concatenate([y[-s:], y[:s]])):.1f} LUFS")
    return pack_music(PLUS, name, stems, True, meta, KBPS)


if __name__ == "__main__":
    if "--lesen" in sys.argv:
        read(sys.argv[2])
        sys.exit()
    # The order decides about the random numbers of the layers.
    for n in REISEN:
        rooms.TAKES.setdefault(n, ("", 0))
    for n in sys.argv[1:] or CUTS:
        entry = render(n)
        index = json.loads((PLUS / "klang.json").read_text())
        index["music"][n] = {**entry, "raum": REISEN[n]["room"]}
        write_index(PLUS, index["sounds"], index["music"], **{k: v for k, v in index.items() if k not in ("rate", "sounds", "music")})
