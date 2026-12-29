"""Physically informed instruments for the offline renderer.

Struck/plucked instruments expose note(midi, dur, vel, r) → stereo; bowed/blown ones expose line(events, r) → stereo,
where a phrase is synthesised in one go so that slurs, portamento and vibrato run through. Levels are arbitrary: the
mixer in score.py sets every track to a target loudness.
"""
from __future__ import annotations

import functools

import numpy as np

from dsp import (SR, band_curve, bp, bumps, cents, circ_filter, convolve, db, eq, fade, hp, hz, lp, norm, pad, pulse,
                 resonate, rng, secs, shaped_noise, slow_noise, stereo, sweep, tline)

TAU = 2 * np.pi


def ring_partials(specs, n, r, width=0.3, attack=0.0008) -> np.ndarray:
    """Decaying partials (freq, amp, t60). Every partial reaches the two microphones with its own level and phase, which
    is what makes a close-miked instrument sound wide and wooden instead of like a sine bank."""
    out = np.zeros((n, 2))
    t = np.arange(n) / SR
    for f, a, d in specs:
        if f > 19500 or f < 20 or abs(a) < 1e-6:
            continue
        m = min(n, int(1.3 * d * SR) + 64)
        e = a * np.exp(-6.908 / d * t[:m])
        arg = TAU * f * t[:m] + r.uniform(-0.6, 0.6)
        dphi = r.normal(0, 1.7 * width * min(1.0, f / 420))
        out[:m, 0] += e * (1 + width * r.uniform(-1, 1)) * np.sin(arg)
        out[:m, 1] += e * (1 + width * r.uniform(-1, 1)) * np.sin(arg + dphi)
    k = max(1, secs(attack))
    out[:k] *= (0.5 - 0.5 * np.cos(np.pi * np.arange(k) / k))[:, None]
    return out


def release(x: np.ndarray, at: float, time: float) -> np.ndarray:
    """Damper: exponential decay to -60 dB within `time` after `at` seconds."""
    i = secs(at)
    n = min(len(x), i + int(time * 1.1 * SR))
    x = x[:n].copy()
    if n > i:
        x[i:] *= np.exp(-6.9 * np.arange(n - i) / (time * SR))[:, None]
        k = min(n - i, 240)
        x[-k:] *= np.linspace(1, 0, k)[:, None]
    return x


@functools.lru_cache(None)
def body_ir(seed: str, lo: float, hi: float, count: int, t60: float, tilt: float = -3.0) -> np.ndarray:
    """Wooden body: many inharmonic modes, density growing with frequency. Stereo, unit energy."""
    r = rng("body", seed)
    fs = np.sort(lo * (hi / lo) ** (r.random(count) ** 0.75))
    n = secs(t60 * 1.3)
    ir = np.zeros((n, 2))
    t = np.arange(n) / SR
    for f in fs:
        d = t60 * (lo / f) ** 0.35 * r.uniform(0.6, 1.2)
        a = 10 ** (tilt * np.log2(f / lo) / 20)
        g, ph, w = r.normal(), r.uniform(0, TAU), min(1.0, f / 900)
        for c in (0, 1):
            ir[:, c] += a * (g + 0.55 * w * r.normal()) * np.exp(-6.908 * t / d) * np.sin(TAU * f * t + ph + 0.9 * w * r.normal())
    ir /= np.sqrt(np.sum(ir ** 2) / 2)
    return fade(ir, 0.0003, t60 * 0.2)


def with_body(x: np.ndarray, ir: np.ndarray, wet: float) -> np.ndarray:
    return x + wet * convolve(x, ir)[: len(x)]


def thump(r, dur, lo, hi, t60, ms=3.0, count=12) -> np.ndarray:
    fs = np.geomspace(lo, hi, count) * r.uniform(0.94, 1.06, count)
    return resonate(pulse(ms), fs, r.uniform(0.3, 1, count) * (lo / fs) ** 0.5, t60 * r.uniform(0.6, 1.2, count) * (lo / fs) ** 0.3, dur)


# ================================================================== keyboards and bars

class FeltPiano:
    """Upright piano with the felt strip down: soft hammers, audible action, woody resonance."""
    body = ("felt", 90, 2600, 90, 0.35, -2.5)
    wet = 0.55

    def __init__(self, bright: float = 1.0, felt: bool = True):
        self.bright, self.felt = bright, felt

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(0.012 * (m - 60) * abs(m - 60) * 0.35)
        B = 2.4e-4 * np.exp(max(0, m - 48) * 0.045) * (1 + max(0, 40 - m) * 0.03)
        T = min(dur + 0.6, 9.0)
        n = secs(T)
        fc = (820 + 3900 * vel ** 1.5 + 1.3 * f0) * self.bright
        slow = 11.0 * (110 / f0) ** 0.55
        strings = 1 if m < 40 else 2 if m < 52 else 3
        det = [0.0] if strings == 1 else ([-0.35, 0.4] if strings == 2 else [-0.55, 0.0, 0.6])
        specs = []
        for k in range(1, 46):
            f = k * f0 * np.sqrt(1 + B * k * k)
            if f > 13000:
                break
            a = abs(np.sin(np.pi * k * 0.118)) * k ** -0.55 * np.exp(-((f / fc) ** 1.15)) * r.uniform(0.75, 1.25)
            if a < 2e-5:
                continue
            d = slow / (1 + (f / 1500) ** 0.9) * r.uniform(0.8, 1.2)
            for i, c in enumerate(det):
                df = f * cents(c * r.uniform(0.7, 1.3))
                # In-phase strings lose energy fast, the slightly mistuned remainder rings on: the two-stage decay.
                specs.append((df, a * 0.7 / strings, d * 0.28))
                specs.append((df * cents(r.uniform(-0.3, 0.3)), a * 0.34 / strings, d))
        y = ring_partials(specs, n, r, 0.32, 0.0022 if self.felt else 0.0008)
        y *= 0.35 + 0.65 * vel
        # Hammer and key-bed noise.
        kn = thump(r, 0.14, 95, 900, 0.09, 4.5)
        nz = bp(r.standard_normal(secs(0.06)), 700, 7500, 1) * np.exp(-np.arange(secs(0.06)) / (0.006 * SR))
        lvl = np.max(np.abs(y)) * (0.09 if self.felt else 0.05) * (1 + max(0, m - 60) * 0.025)
        y[:len(kn)] += stereo(norm(kn) * lvl, (m - 62) / 70)[: len(y)]
        y[:len(nz)] += stereo(norm(nz) * lvl * 0.7, (m - 62) / 70)
        if m < 90:
            y = release(y, dur, 0.16 + 0.35 * max(0, (55 - m) / 30))
        return stereo(y, np.clip((m - 62) / 95, -0.35, 0.35))


class MusicBox:
    """Steel comb plucked by pins, screwed to a small wooden case."""
    body = ("spieldose", 420, 5200, 70, 0.12, -1.5)
    wet = 0.5

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(r.normal(0, 2.0))
        T = 3.2 * (523 / f0) ** 0.45
        specs = [(f0, 1.0, T), (f0 * cents(1.4), 0.35, T * 0.8), (2.0 * f0, 0.16, T * 0.5), (3.01 * f0, 0.12, T * 0.35),
                 (5.42 * f0 * r.uniform(0.995, 1.005), 0.30 * vel, 0.42), (6.27 * f0 * r.uniform(0.99, 1.01), 0.42 * vel, 0.34),
                 (11.7 * f0, 0.14 * vel, 0.14), (17.55 * f0, 0.16 * vel, 0.09)]
        n = secs(min(T * 1.15, 4.5))
        y = ring_partials(specs, n, r, 0.28, 0.0006) * (0.5 + 0.5 * vel)
        # The pin first touches the still ringing tooth (tiny buzz), then lets go (click).
        c = secs(0.012)
        zip_ = bp(r.standard_normal(c), 3000, 9000) * np.linspace(0, 1, c) ** 2 * 0.018
        click = resonate(pulse(0.12), [2100, 3400, 5300, 8100], [0.3, 0.4, 0.3, 0.2], [0.02, 0.015, 0.01, 0.008], 0.05) * 0.35
        out = np.zeros((n + c, 2))
        out[c:] = y
        out[:c] += zip_[:, None]
        out[c:c + len(click)] += click[:, None] * vel
        return out

    lead = 0.012


class Bars:
    """Tuned bars over resonators: vibraphone, marimba, xylophone, celesta, glockenspiel."""
    KINDS = {
        #            ratio, amp, t60 at C4
        "vibraphon": ([1, 3.98, 9.9, 17.6], [1, 0.16, 0.05, 0.012], [6.5, 1.9, 0.7, 0.3], 1.3, 0.05),
        "marimba": ([1, 3.93, 9.35, 16.6, 25], [1, 0.22, 0.09, 0.05, 0.03], [1.25, 0.32, 0.12, 0.06, 0.04], 1.0, 0.10),
        "xylophon": ([1, 3.0, 6.1, 10.2, 14.8], [1, 0.42, 0.24, 0.13, 0.06], [0.75, 0.28, 0.14, 0.08, 0.05], 0.7, 0.2),
        "celesta": ([1, 2.0, 2.74, 5.3, 8.6], [1, 0.05, 0.16, 0.09, 0.03], [2.9, 1.0, 0.7, 0.3, 0.16], 1.2, 0.05),
        "glocken": ([1, 2.756, 5.404, 8.933, 13.34], [1, 0.34, 0.22, 0.12, 0.05], [5.2, 2.4, 1.1, 0.55, 0.3], 0.5, 0.03),
        "spielzeug": ([1, 2.02, 3.08, 5.2, 7.6, 11.1], [1, 0.32, 0.36, 0.24, 0.14, 0.09], [1.5, 0.8, 0.6, 0.28, 0.16, 0.09], 0.4, 0.22),
    }

    def __init__(self, kind, motor=0.0, hard=0.5):
        self.kind, self.motor, self.hard = kind, motor, hard
        self.ratios, self.amps, self.t60, self.ms, self.knock = self.KINDS[kind]
        if kind in ("marimba", "xylophon", "spielzeug"):
            self.body, self.wet = (kind, 180, 3000, 40, 0.09, -2.0), 0.25

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(r.normal(0, 1.5))
        k = (262 / f0) ** (0.75 if self.kind != "vibraphon" else 0.5)
        T = np.array(self.t60) * k
        n = secs(min(T[0] * 1.15, 7.0 if self.kind == "vibraphon" else 5.0))
        # Harder strokes shorten the contact and excite the upper modes.
        fc = (1400 + 7000 * self.hard) * (0.45 + 0.9 * vel)
        specs = []
        for i, (q, a, d) in enumerate(zip(self.ratios, self.amps, T)):
            f = f0 * q * (1 if i == 0 else r.uniform(0.993, 1.007))
            g = a / np.sqrt(1 + (f / fc) ** 2) * (1 if i == 0 else r.uniform(0.6, 1.3))
            specs.append((f, g, d))
            if i == 0 and self.kind in ("vibraphon", "celesta", "glocken"):
                specs.append((f * cents(1.1), g * 0.18, d * 0.9))
        y = ring_partials(specs, n, r, 0.16, 0.0025 if self.kind == "vibraphon" else 0.0007) * (0.3 + 0.7 * vel)
        if self.motor > 0:
            t = np.arange(n) / SR
            ph = r.uniform(0, TAU)
            for c in (0, 1):
                y[:, c] *= 1 - 0.30 * (0.5 - 0.5 * np.cos(TAU * self.motor * t + ph + c * 0.9))
        kn = thump(r, 0.08, 260, 5200, 0.03, max(0.25, self.ms * 0.8), 12)
        y[:len(kn)] += (norm(kn) * self.knock * vel * (0.6 + 0.8 * self.hard))[:, None]
        if self.kind == "vibraphon":
            y = release(y, max(dur, 0.12), 0.38)
        return stereo(y, np.clip((m - 72) / 60, -0.4, 0.4))


# ================================================================== plucked strings

def plucked(f0, r, vel, *, pos, fc, t1, tn, B=6e-5, n_max=48, glide=6.0, glide_t=0.045, dur=3.0, width=0.3, roll=0.35, pol=1.2):
    """Plucked string with two polarisations, pitch settling after the pluck and frequency-dependent damping."""
    n = secs(dur)
    t = np.arange(n) / SR
    f = f0 * cents(glide * vel * np.exp(-t / glide_t))
    base = TAU * np.cumsum(f) / SR
    out = np.zeros((n, 2))
    for k in range(1, n_max + 1):
        q = k * np.sqrt(1 + B * k * k)
        fk = q * f0
        if fk > min(15000, fc * 7):
            break
        a = abs(np.sin(np.pi * k * pos)) * k ** -roll * np.exp(-((fk / fc) ** 0.95)) * r.uniform(0.75, 1.25)
        d = t1 / (1 + tn * (k - 1)) / (1 + (fk / 4500) ** 1.5)
        for p, (g, dd, cc) in enumerate(((0.72, 0.55, 0.0), (0.34, 1.25, pol))):
            dt = d * dd * r.uniform(0.85, 1.15)
            m = min(n, int(1.25 * dt * SR) + 64)
            e = a * g * np.exp(-6.908 / dt * t[:m])
            arg = base[:m] * q * cents(cc * r.uniform(0.6, 1.4)) + r.uniform(-0.3, 0.3)
            out[:m, 0] += e * (1 + width * r.uniform(-1, 1)) * np.sin(arg)
            out[:m, 1] += e * (1 + width * r.uniform(-1, 1)) * np.sin(arg + r.normal(0, width))
    k = secs(0.0015)
    out[:k] *= np.linspace(0, 1, k)[:, None]
    return out


class PizzBass:
    """Double bass, plucked with the flesh of the finger."""
    body = ("kontrabass", 62, 1500, 46, 0.22, -2.5)
    wet = 0.7

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(r.normal(0, 3))
        T = min(max(dur, 0.25) + 0.5, 4.5)
        y = plucked(f0, r, vel, pos=0.19 + r.uniform(-0.02, 0.02), fc=520 + 1300 * vel, t1=4.2 * (55 / f0) ** 0.35, tn=0.34,
                    B=9e-5, n_max=34, glide=16, glide_t=0.05, dur=T, width=0.12, roll=0.15, pol=0.9)
        # Second and third partial bloom shortly after the pluck ("mwah").
        t = np.arange(len(y)) / SR
        y *= (1 + 0.35 * np.exp(-((t - 0.09) / 0.06) ** 2))[:, None]
        fing = bp(r.standard_normal(secs(0.06)), 250, 5000, 1) * np.exp(-np.arange(secs(0.06)) / (0.009 * SR))
        kn = thump(r, 0.12, 70, 420, 0.09, 5, 8)
        pk = np.max(np.abs(y))
        y[:len(fing)] += (norm(fing) * pk * 0.16 * vel)[:, None]
        y[:len(kn)] += (norm(kn) * pk * 0.14)[:, None]
        return release(y * (0.4 + 0.6 * vel), dur, 0.14)


class PizzSection:
    """A small string section playing pizzicato: every player is a little early, late, sharp or flat."""
    wet = 0.55

    def __init__(self, players=4, spread=0.55, center=0.0):
        self.players, self.spread, self.center = players, spread, center
        self.body = ("geigen", 210, 4200, 60, 0.10, -1.5)

    def note(self, m, dur, vel, r):
        out = np.zeros((secs(1.5), 2))
        for i in range(self.players):
            f0 = hz(m) * cents(r.normal(0, 5))
            big = m < 55
            t1 = (1.5 if big else 0.95) * (196 / f0) ** 0.42 * r.uniform(0.85, 1.15)
            v = np.clip(vel * r.uniform(0.85, 1.12), 0, 1)
            y = plucked(f0, r, v, pos=r.uniform(0.13, 0.2), fc=1300 + 3300 * v + 0.8 * f0, t1=t1, tn=0.22, B=4e-5, n_max=26,
                        glide=9, glide_t=0.03, dur=min(1.4, t1 * 1.3), width=0.15, roll=0.45)
            k = secs(0.025)
            y[:k] += (bp(r.standard_normal(k), 700, 4500) * np.exp(-np.arange(k) / (0.004 * SR)) * 0.022 * v)[:, None]
            at = int(abs(r.normal(0, 0.007)) * SR)
            p = self.center + self.spread * ((i + 0.5) / self.players * 2 - 1)
            y = stereo(y, np.clip(p, -0.95, 0.95))
            m2 = min(len(y), len(out) - at)
            out[at:at + m2] += y[:m2]
        return out / self.players * (0.35 + 0.65 * vel)


class Harp:
    body = ("harfe", 110, 2600, 50, 0.3, -3)
    wet = 0.4

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(r.normal(0, 2))
        t1 = 5.0 * (131 / f0) ** 0.5
        y = plucked(f0, r, vel, pos=0.38 + r.uniform(-0.03, 0.03), fc=1000 + 2800 * vel + 0.9 * f0, t1=t1, tn=0.16, B=3e-5,
                    n_max=30, glide=4, dur=min(4.5, max(1.0, t1 * 1.15)), width=0.3, roll=0.6)
        return stereo(y * (0.35 + 0.65 * vel), np.clip((m - 64) / 50, -0.5, 0.5))


class NylonGuitar:
    body = ("gitarre", 98, 3200, 60, 0.2, -2.2)
    wet = 0.7

    def __init__(self, muted=0.0):
        self.muted = muted

    def note(self, m, dur, vel, r):
        f0 = hz(m) * cents(r.normal(0, 3))
        t1 = 3.4 * (165 / f0) ** 0.45 * (1 - 0.85 * self.muted)
        y = plucked(f0, r, vel, pos=0.21 + r.uniform(-0.03, 0.03), fc=1100 + 3600 * vel + 0.6 * f0, t1=t1, tn=0.24, B=5e-5,
                    n_max=36, glide=7, dur=min(3.5, max(0.35, t1 * 1.2)), width=0.25, roll=0.4)
        k = secs(0.03)
        y[:k] += (bp(r.standard_normal(k), 900, 5000) * np.exp(-np.arange(k) / (0.005 * SR)) * 0.03 * vel)[:, None]
        return release(y * (0.35 + 0.65 * vel), dur, 0.12)


# ================================================================== sustained instruments

def _ctrl(events, total, port, r, vib, drift=4.0):
    """Control curves at 1 kHz for a phrase: pitch (midi), level, brightness."""
    n = int(total * 1000) + 1
    pitch = np.zeros(n)
    level = np.zeros(n)
    since = np.zeros(n)
    hold = np.zeros(n)
    for i, (t0, d, m, v) in enumerate(events):
        a = int(t0 * 1000)
        b = int(events[i + 1][0] * 1000) if i + 1 < len(events) else n
        pitch[a:b] = m
        x = np.arange(b - a) / 1000
        level[a:b] = v * (0.88 + 0.16 * np.sin(np.pi * np.clip(x / max(d, 0.05), 0, 1)))
        since[a:b] = x
        hold[a:b] = d
    def smooth(c, ms):
        w = max(3, int(ms))
        k = np.hanning(w + 2)[1:-1]
        return np.convolve(np.pad(c, (w, w), "edge"), k / k.sum(), "same")[w:-w]
    pitch = smooth(pitch, port * 1000)
    # Slurred notes: a slight dip where the finger moves.
    dip = np.ones(n)
    for t0, *_ in events[1:]:
        a = int(t0 * 1000)
        dip[max(0, a - 12):a + 14] *= 0.72
    level = smooth(level, 45) * smooth(dip, 16)
    t = np.arange(n) / 1000
    rate, depth, delay = vib
    wob = np.interp(t, np.linspace(0, t[-1] + 1e-6, max(4, int(total * 1.5))), r.normal(0, 1, max(4, int(total * 1.5))))
    ph = TAU * np.cumsum(rate * (1 + 0.05 * wob)) / 1000
    on = smooth(np.clip((since - delay) / 0.5, 0, 1) * (hold > delay * 1.4), 120)
    vibr = np.sin(ph) * on * (1 + 0.15 * wob)
    slow = np.interp(t, np.linspace(0, t[-1] + 1e-6, max(4, int(total * 3))), r.normal(0, 1, max(4, int(total * 3))))
    jit = smooth(r.normal(0, 1, n), 60) * 4
    pitch = pitch + (depth * vibr + drift * 0.5 * slow + drift * 0.35 * jit) / 100
    return t, pitch, level, vibr, jit


class Wind:
    """Clarinet, flute, bassoon, singing saw, whistle: harmonics through a fixed formant, breath noise, slurred phrases."""
    KINDS = {
        # harmonic levels (dB), brightness slope per harmonic, attack, release, portamento, vibrato(rate, cents, delay), breath dB
        "klarinette": ([0, -33, -6, -30, -11, -25, -17, -26, -23, -30, -29, -34, -33, -38, -38, -42], 0.38, 0.045, 0.07, 0.022, (4.8, 5, 0.45), -41),
        "floete": ([0, -8, -15, -25, -31, -38, -44, -50], 0.55, 0.06, 0.08, 0.03, (5.1, 13, 0.25), -37),
        "fagott": ([-6, -1, 0, -4, -8, -13, -17, -19, -21, -25, -28, -31, -34, -37, -40, -43], 0.30, 0.04, 0.06, 0.02, (4.9, 7, 0.4), -44),
        "saege": ([0, -27, -39, -48], 0.4, 0.22, 0.5, 0.14, (5.4, 34, 0.12), -47),
        "theremin": ([0, -13, -20, -28, -35, -42, -48], 0.5, 0.12, 0.25, 0.10, (5.7, 26, 0.2), -60),
        "pfeife": ([0, -24, -34, -46], 0.4, 0.05, 0.08, 0.05, (5.3, 16, 0.25), -38),
        "horn": ([-2, 0, -3, -7, -12, -17, -22, -27, -32, -37, -42], 0.62, 0.08, 0.14, 0.035, (4.6, 3, 0.8), -50),
        "cello": ([-1, 0, -4, -6, -8, -9, -13, -14, -16, -17, -18, -21, -22, -23, -25, -27, -28, -30, -32, -33, -35, -37, -38, -40], 0.22, 0.09, 0.16, 0.05, (5.3, 15, 0.2), -36),
        "geige": ([0, -3, -4, -8, -8, -12, -12, -15, -17, -18, -20, -22, -24, -25, -27, -29, -31, -33, -35, -37], 0.24, 0.08, 0.14, 0.045, (5.6, 17, 0.18), -36),
    }
    FORMANT = {
        "klarinette": bumps(lambda f: 1 / (1 + (f / 5200) ** 2), [(1450, 1.2, 3), (3000, 1.6, 4)]),
        "fagott": bumps(lambda f: 1 / (1 + (f / 2600) ** 2), [(480, 1.6, 9), (1150, 2.0, 6)]),
        "horn": bumps(lambda f: 1 / (1 + (f / 1600) ** 2), [(340, 1.2, 5)]),
        "cello": bumps(lambda f: 1 / (1 + (f / 3600) ** 2) / np.sqrt(1 + (70 / f) ** 4), [(102, 5, 6), (175, 5, 6), (225, 6, 4), (430, 3, 4), (950, 2, 3), (2100, 1.5, 4)]),
        "geige": bumps(lambda f: 1 / (1 + (f / 5200) ** 2) / np.sqrt(1 + (190 / f) ** 4), [(275, 6, 5), (460, 6, 6), (560, 6, 5), (850, 4, 2), (1300, 2, -4), (2600, 1.5, 6)]),
    }
    monophonic = True

    def __init__(self, kind, dark=0.0):
        self.kind, self.dark = kind, dark
        self.h, self.slope, self.att, self.rel, self.port, self.vib, self.breath = self.KINDS[kind]

    def line(self, events, r):
        """events: [(t0, dur, midi, vel)] of one slurred phrase, t0 relative to the phrase start."""
        end = events[-1][0] + events[-1][1]
        total = end + self.rel * 1.6
        t, pitch, level, vibr, jit = _ctrl(events, total, self.port, r, self.vib)
        env = np.clip(t / self.att, 0, 1) ** 1.3 * np.where(t > end - self.rel * 0.4, np.exp(-6.0 * np.maximum(0, t - end + self.rel * 0.4) / (self.rel * 1.6)), 1)
        n = secs(total)
        x = np.arange(n) / SR
        up = lambda c: np.interp(x, t, c)
        f0c = 440 * 2 ** ((pitch - 69) / 12)
        lev = level * env * (1 + 0.035 * jit)
        if self.kind in ("floete", "pfeife", "geige", "cello"):
            lev = lev * (1 + 0.10 * vibr)
        br = np.clip(lev, 0.02, 1.2)
        ph = TAU * np.cumsum(up(f0c)) / SR
        form = self.FORMANT.get(self.kind, lambda f: np.ones_like(f))
        out = np.zeros((n, 2))
        for k, g in enumerate(self.h, 1):
            fk = f0c * k
            if fk.min() > 17000:
                break
            a = db(g) * br ** (1 + (self.slope + self.dark * 0.12) * min(k - 1, 9) * 0.5) * form(fk) * (fk < 17000)
            s = np.sin(ph * k + r.uniform(0, TAU)) * up(a)
            w = 0.10 * min(1, k / 4)
            out[:, 0] += s * (1 + w * r.uniform(-1, 1))
            out[:, 1] += s * (1 + w * r.uniform(-1, 1))
        nz = r.standard_normal(n)
        cen = float(np.mean(f0c))
        if self.kind in ("cello", "geige"):
            b = bp(nz, 1200, 7000) * (0.6 + 0.4 * np.cos(ph))
        elif self.kind in ("floete", "pfeife"):
            b = bp(nz, cen * 0.8, min(9000, cen * 5)) * (0.7 + 0.3 * np.cos(ph))
        else:
            b = bp(nz, 1500, 8000)
        chiff = 1 + 2.0 * np.exp(-t / 0.05) * (self.kind in ("floete", "pfeife"))
        out += (b * up(np.sqrt(br * env) * lev * chiff) * db(self.breath) * 3)[:, None]
        if self.kind in ("klarinette", "fagott", "floete"):
            for t0, *_ in events:
                k = secs(0.02)
                i = int(t0 * SR)
                if i + k < n:
                    tap = bp(r.standard_normal(k), 900, 5200) * np.exp(-np.arange(k) / (0.0035 * SR))
                    out[i:i + k] += (norm(tap) * 0.016 * r.uniform(0.4, 1.2))[:, None]
        return fade(out, 0.001, 0.02)


def blep_saw(f: np.ndarray, ph0: float) -> np.ndarray:
    dt = f / SR
    p = (np.cumsum(dt) + ph0) % 1.0
    y = 2 * p - 1
    a = p < dt
    x = p[a] / dt[a]
    y[a] -= x + x - x * x - 1
    b = p > 1 - dt
    x = (p[b] - 1) / dt[b]
    y[b] -= x * x + x + x + 1
    return y


class StringSection:
    """Bowed section, optionally muted or tremolo: independent players with their own vibrato and intonation."""

    def __init__(self, players=7, mute=0.6, tremolo=0.0, attack=0.25, rel=0.45, spread=0.8):
        self.players, self.mute, self.tremolo, self.attack, self.rel, self.spread = players, mute, tremolo, attack, rel, spread

    def note(self, m, dur, vel, r):
        n = secs(dur + self.rel * 1.3)
        t = np.arange(n) / SR
        out = np.zeros((n, 2))
        f0 = hz(m)
        for i in range(self.players):
            late = abs(r.normal(0, 0.02))
            vr = r.uniform(4.9, 6.3)
            wob = np.interp(t, np.arange(0, dur + 3, 0.35), r.normal(0, 1, len(np.arange(0, dur + 3, 0.35))))
            c = r.normal(0, 5) + 3.5 * wob + r.uniform(7, 15) * np.sin(TAU * vr * t + r.uniform(0, TAU)) * np.clip((t - 0.15) / 0.4, 0, 1)
            y = blep_saw(f0 * cents(c), r.random())
            a = np.clip((t - late) / (self.attack * r.uniform(0.8, 1.3)), 0, 1)
            a = a * a * (3 - 2 * a)
            if self.tremolo:
                rate = self.tremolo * r.uniform(0.93, 1.07)
                stroke = np.abs(np.sin(np.pi * (rate * t + r.random()))) ** 0.7
                a = a * (0.35 + 0.65 * stroke)
            a = a * (1 + 0.08 * wob) * np.where(t > dur, np.exp(-5 * (t - dur) / self.rel), 1)
            p = self.spread * ((i + 0.5) / self.players * 2 - 1)
            out += stereo(y * a, p)
        nz = bp(r.standard_normal((n, 2)), 1500, 6000, 1) * np.where(t > dur, np.exp(-5 * (t - dur) / self.rel), np.clip(t / self.attack, 0, 1))[:, None]
        out = out / self.players + nz * 0.03
        cut = (5200 - 3700 * self.mute) * (0.55 + 0.6 * vel)
        curve = bumps(lambda f: 1 / (1 + (f / cut) ** 2.2) / np.sqrt(1 + (max(60, f0 * 0.5) / f) ** 4), [(275, 5, 3), (460, 5, 4), (560, 5, 3), (2500, 1.5, 4 * (1 - self.mute))])
        out = circ_filter(np.concatenate([out, np.zeros((2048, 2))]), curve)[:n]
        return fade(out * (0.3 + 0.7 * vel), 0.004, 0.05)


class Reeds:
    """Accordion / harmonium: two or three slightly detuned reed ranks behind a wooden grille."""

    def __init__(self, tremolo=9.0, ranks=2, dark=0.4, attack=0.035, low=False):
        self.tremolo, self.ranks, self.dark, self.attack, self.low = tremolo, ranks, dark, attack, low

    def note(self, m, dur, vel, r):
        rel = 0.07
        n = secs(dur + rel * 2)
        t = np.arange(n) / SR
        out = np.zeros((n, 2))
        spec = [(0.0, 1.0), (self.tremolo, 0.8), (-self.tremolo * 0.8, 0.6)][: self.ranks]
        if self.low:
            spec.append((-1200.0 + 1.5, 0.55))
        bel = 1 + 0.05 * np.interp(t, np.arange(0, dur + 3, 0.4), r.normal(0, 1, len(np.arange(0, dur + 3, 0.4))))
        for i, (c, g) in enumerate(spec):
            f0 = hz(m) * cents(c + r.normal(0, 0.8))
            ph0 = r.uniform(0, TAU)
            pa = 0.35 * (-1) ** i
            for k in range(1, 30):
                f = f0 * k
                if f > 11000:
                    break
                a = k ** -0.75 / (1 + (f / (3400 - 1900 * self.dark)) ** 2) * (1 + 0.5 * np.exp(-((f - 900) / 500) ** 2)) * r.uniform(0.8, 1.2)
                # Reeds speak from the fundamental upwards.
                at = self.attack * (1 + 0.05 * k)
                e = np.clip(t / at, 0, 1)
                out += stereo(g * a * np.sin(TAU * f * t + ph0 * k + r.uniform(-0.4, 0.4)) * e, pa)
        env = np.where(t > dur, np.exp(-6.9 * (t - dur) / (rel * 2)), 1) * bel * (0.35 + 0.65 * vel)
        click = secs(0.02)
        out *= env[:, None]
        out[:click] += (bp(r.standard_normal(click), 600, 3000) * np.exp(-np.arange(click) / (0.004 * SR)) * 0.06)[:, None]
        return fade(out, 0.002, 0.01)


class GlassHarmonica:
    """Wetted fingers on glass rims: slow speech, breathing level, almost pure tone with a trace of friction."""

    def note(self, m, dur, vel, r):
        rel = 1.6
        n = secs(dur + rel)
        t = np.arange(n) / SR
        f0 = hz(m) * cents(r.normal(0, 3))
        rot = r.uniform(1.6, 2.6)
        att = r.uniform(0.28, 0.45)
        e = np.clip(t / att, 0, 1) ** 1.6 * np.where(t > dur, np.exp(-6.9 * (t - dur) / rel), 1)
        out = np.zeros((n, 2))
        for k, g in ((1, 1.0), (2, 0.11), (3, 0.05), (4.1, 0.012)):
            for c in (0, 1):
                sway = 1 + 0.16 * np.sin(TAU * rot * t + r.uniform(0, TAU)) + 0.05 * np.sin(TAU * rot * 2.03 * t + r.uniform(0, TAU))
                det = cents(r.uniform(-1.6, 1.6))
                out[:, c] += g * sway * np.sin(TAU * f0 * k * det * t + r.uniform(0, TAU))
        nz = bp(r.standard_normal((n, 2)), f0 * 1.5, min(9000, f0 * 6)) * 0.009
        return fade((out + nz) * e[:, None] * (0.3 + 0.7 * vel), 0.002, 0.05)


class Brass(Wind):
    def __init__(self, dark=0.3):
        super().__init__("horn", dark)


# ================================================================== percussion

def _mono(fn):
    return staticmethod(fn)


class Kit:
    """Unpitched things. note(name, dur, vel, r) → stereo."""
    PAN = {"besen": 0.12, "besenschlag": 0.15, "bass": 0.0, "holzblock": -0.35, "holzblock2": 0.35, "tempel1": -0.3, "tempel2": 0.0,
           "tempel3": 0.3, "shaker": 0.4, "triangel": -0.45, "becken": 0.25, "hammer": -0.25, "saege": 0.4, "loeffel": 0.3,
           "tasse1": -0.4, "tasse2": 0.2, "tasse3": 0.45, "topf": -0.2, "tick": -0.15, "tack": 0.15, "relais": 0.35, "relais2": -0.35,
           "schnipp": 0.1, "ratsche": 0.3, "tamb": 0.35, "glas1": -0.35, "glas2": 0.4, "dampf": 0.45, "zahnrad": -0.3, "blubb": -0.1,
           "schreibmaschine": 0.3, "pauke": 0.0, "wirbel": 0.0, "klatsch": 0.0, "karton": -0.15, "hihat": 0.35, "kiste": 0.2}

    def note(self, name, dur, vel, r):
        y = getattr(self, "p_" + name)(dur, vel, r)
        if y.ndim == 1:
            y = stereo(y, self.PAN.get(name, 0.0))
        return y * (0.15 + 0.85 * vel ** 1.4)

    # --- drums and brushes
    def p_bass(self, dur, vel, r):
        t = tline(0.45)
        f = 52 + 48 * np.exp(-t / 0.018)
        y = np.sin(sweep(f)) * np.exp(-t / 0.11)
        y += 0.5 * np.sin(sweep(f * 1.62)) * np.exp(-t / 0.04)
        y[:secs(0.02)] += lp(r.standard_normal(secs(0.02)), 900) * np.linspace(1, 0, secs(0.02)) * 0.6 * vel
        return fade(y, 0.001, 0.05)

    def p_karton(self, dur, vel, r):
        """Hand on a cardboard box."""
        y = resonate(pulse(3.0), [92, 148, 205, 330, 470, 690], [1, .7, .5, .35, .25, .15], [.14, .1, .08, .05, .04, .03], 0.3)
        k = secs(0.05)
        y = norm(y)
        y[:k] += bp(r.standard_normal(k), 400, 2600) * np.exp(-np.arange(k) / (0.007 * SR)) * 0.10
        return y

    def p_kiste(self, dur, vel, r):
        """Knuckles on a wooden crate."""
        fs = np.array([210, 340, 515, 760, 1120, 1650, 2300]) * r.uniform(0.98, 1.02)
        return norm(resonate(pulse(1.1), fs, [1, .9, .7, .5, .35, .2, .1], [.11, .09, .07, .05, .035, .025, .02], 0.25))

    def p_besenschlag(self, dur, vel, r):
        n = secs(0.35)
        y = bp(r.standard_normal((n, 2)), 1000, 7000) * (np.exp(-np.arange(n) / (0.045 * SR)) + 0.12 * np.exp(-np.arange(n) / (0.12 * SR)))[:, None]
        body = resonate(pulse(1.4), [186, 278, 420], [1, .6, .3], [.09, .07, .05], 0.35)
        return y * 0.35 + stereo(norm(body) * 0.22, 0.1)

    def p_besen(self, dur, vel, r):
        """Brush swirl lasting `dur`."""
        n = secs(max(0.12, dur * 1.05))
        x = np.arange(n) / n
        y = bp(r.standard_normal((n, 2)), 1200, 6000)
        grit = 1 + 0.5 * slow_noise(n, r, 45)
        e = np.sin(np.pi * x ** 0.8) ** 1.2
        pan = np.sin(np.pi * (x - 0.5)) * 0.35
        y[:, 0] *= 1 - pan
        y[:, 1] *= 1 + pan
        return y * (e * np.clip(grit, 0.1, 3))[:, None] * 0.13

    def p_hihat(self, dur, vel, r):
        n = secs(0.10)
        y = hp(r.standard_normal((n, 2)), 6500) * np.exp(-np.arange(n) / (0.016 * SR))[:, None]
        fs = r.uniform(5500, 13000, 24)
        m = resonate(pulse(0.05), fs, np.ones(24), r.uniform(0.02, 0.07, 24), 0.10)
        return y * 0.25 + stereo(norm(m) * 0.2, 0.3)

    def p_shaker(self, dur, vel, r):
        n = secs(0.11)
        grains = np.zeros(n)
        c = r.integers(0, n, 260)
        env = np.sin(np.pi * np.clip(np.arange(n) / n, 0, 1) ** 0.65) ** 2
        grains[c] = r.normal(0, 1, 260) * env[c]
        y = resonate(grains, [4200, 5900, 7700, 9900], [.6, 1, .8, .5], [.004, .004, .003, .003], 0.13)
        return norm(y) * 0.5

    def p_becken(self, dur, vel, r):
        """Soft mallet swell on a small cymbal; dur = time to the peak."""
        T = dur + 3.0
        n = secs(T)
        t = np.arange(n) / SR
        out = np.zeros((n, 2))
        for f in np.geomspace(260, 11000, 130) * r.uniform(0.97, 1.03, 130):
            d = 3.5 * (1000 / f) ** 0.25
            e = np.where(t < dur, (t / dur) ** (1.6 + f / 3500), np.exp(-6.9 * (t - dur) / d))
            a = (f / 900) ** -0.35
            out += stereo(a * e * np.sin(TAU * f * t + r.uniform(0, TAU)), r.uniform(-0.7, 0.7))
        nz = bp(r.standard_normal((n, 2)), 3500, 13000, 1) * np.where(t < dur, (t / dur) ** 3, np.exp(-5 * (t - dur) / 1.2))[:, None]
        return norm(out) + nz * 0.12

    def p_triangel(self, dur, vel, r):
        fs = np.array([1180, 2230, 3410, 4120, 5580, 6430, 7810, 9240, 11200, 13100]) * r.uniform(0.997, 1.003, 10)
        y = ring_partials([(f, a, d) for f, a, d in zip(fs, [.12, .25, .4, .8, 1, .7, .8, .5, .4, .25], [1.6, 2, 2.6, 2.8, 2.4, 2, 1.7, 1.3, 1, .7])], secs(2.8), r, 0.4, 0.0003)
        return y * 0.3

    def p_tamb(self, dur, vel, r):
        n = secs(0.22)
        out = np.zeros(n)
        for _ in range(9):
            at = int(abs(r.normal(0, 0.014)) * SR)
            fs = r.uniform(4500, 12500, 7)
            j = resonate(pulse(0.06), fs, r.uniform(0.4, 1, 7), r.uniform(0.04, 0.12, 7), 0.2)
            m = min(len(j), n - at)
            out[at:at + m] += j[:m]
        return norm(out) * 0.6

    def p_pauke(self, dur, vel, r, m=38):
        f0 = hz(m)
        y = ring_partials([(f0, 1, 2.2), (1.504 * f0, .75, 1.7), (1.99 * f0, .45, 1.2), (2.44 * f0, .3, .9), (2.89 * f0, .18, .7), (.62 * f0, .3, .35), (3.5 * f0, .1, .4)], secs(2.4), r, 0.2, 0.004)
        k = secs(0.04)
        y[:k] += lp(r.standard_normal((k, 2)), 700) * np.linspace(1, 0, k)[:, None] ** 2 * 0.25
        return y

    # --- wood
    def _block(self, f, r, ms=0.35):
        return norm(resonate(pulse(ms), np.array([1, 1.47, 2.76, 4.1]) * f * r.uniform(0.995, 1.005), [1, .45, .25, .1], [.075, .045, .025, .015], 0.18))

    def p_holzblock(self, dur, vel, r):
        return self._block(1040, r)

    def p_holzblock2(self, dur, vel, r):
        return self._block(790, r)

    def p_tempel1(self, dur, vel, r):
        return self._block(410, r, 0.7)

    def p_tempel2(self, dur, vel, r):
        return self._block(520, r, 0.7)

    def p_tempel3(self, dur, vel, r):
        return self._block(655, r, 0.7)

    def p_hammer(self, dur, vel, r):
        """Mallet on a chisel handle: wood with a little steel behind it."""
        w = norm(resonate(pulse(0.6), np.array([310, 545, 880, 1450, 2300]) * r.uniform(0.99, 1.01), [1, .9, .7, .4, .25], [.09, .07, .05, .03, .02], 0.3))
        s = norm(resonate(pulse(0.12), [2870, 4630, 7100], [1, .6, .4], [.16, .1, .06], 0.3))
        return w + 0.12 * s

    def p_saege(self, dur, vel, r):
        """Hand-saw stroke lasting `dur`."""
        n = secs(dur)
        x = np.arange(n) / n
        teeth = np.maximum(0, np.sin(sweep(150 + 160 * np.sin(np.pi * x)))) ** 6
        y = r.standard_normal(n) * (0.25 + teeth)
        y = bp(y, 900, 5200, 1) + 0.5 * bp(y, 320, 700, 1)
        return norm(y * np.sin(np.pi * x ** 0.75) ** 1.4) * 0.35

    def p_ratsche(self, dur, vel, r):
        n = secs(dur + 0.05)
        out = np.zeros(n)
        for k in range(max(2, int(dur * 26))):
            at = int((k / 26 + r.normal(0, 0.001)) * SR)
            c = resonate(pulse(0.2), np.array([1650, 2480, 3900]) * r.uniform(0.98, 1.02), [1, .7, .4], [.02, .014, .01], 0.05)
            m = min(len(c), n - at)
            if at >= 0 and m > 0:
                out[at:at + m] += c[:m] * r.uniform(0.7, 1)
        return norm(out) * 0.5

    # --- metal, china, glass
    def p_loeffel(self, dur, vel, r):
        """A pair of spoons."""
        a = resonate(pulse(0.10), np.array([1890, 3120, 4870, 6950, 9300]) * r.uniform(0.985, 1.015), [.6, 1, .8, .5, .3], [.05, .045, .035, .025, .02], 0.15)
        return norm(a) * 0.7

    def _cup(self, f, r, d=0.5):
        return norm(resonate(pulse(0.14), np.array([1, 1.62, 2.43, 3.71, 5.2]) * f * r.uniform(0.997, 1.003), [1, .55, .5, .25, .12], np.array([1, .8, .55, .35, .2]) * d, d * 1.3))

    def p_tasse1(self, dur, vel, r):
        return self._cup(1568, r, 0.30)

    def p_tasse2(self, dur, vel, r):
        return self._cup(1976, r, 0.28)

    def p_tasse3(self, dur, vel, r):
        return self._cup(2349, r, 0.24)

    def p_topf(self, dur, vel, r):
        return norm(resonate(pulse(0.5), np.array([392, 640, 987, 1410, 2140, 3260]) * r.uniform(0.995, 1.005), [1, .8, .6, .5, .3, .2], [.4, .35, .3, .22, .16, .1], 0.6)) * 0.8

    def p_glas1(self, dur, vel, r):
        return self._cup(2637, r, 1.1)

    def p_glas2(self, dur, vel, r):
        return self._cup(3520, r, 0.9)

    # --- machines
    def _tick(self, f, r):
        y = resonate(pulse(0.10), np.array([1, 1.71, 2.9, 4.3]) * f * r.uniform(0.995, 1.005), [1, .7, .5, .3], [.022, .016, .010, .007], 0.09)
        k = resonate(pulse(0.4), np.array([420, 760]) * (f / 2100), [.5, .4], [.035, .025], 0.09)
        return norm(y + k)

    def p_tick(self, dur, vel, r):
        return self._tick(2350, r)

    def p_tack(self, dur, vel, r):
        return self._tick(1870, r)

    def p_relais(self, dur, vel, r):
        a = self._tick(3100, r)
        out = np.zeros(secs(0.12))
        out[:len(a)] += a
        k = secs(0.011)
        out[k:k + len(a)] += a[: len(out) - k] * 0.45
        return norm(out)

    def p_relais2(self, dur, vel, r):
        a = self._tick(2500, r)
        out = np.zeros(secs(0.12))
        out[:len(a)] += a
        k = secs(0.014)
        out[k:k + len(a)] += a[: len(out) - k] * 0.5
        return norm(out)

    def p_zahnrad(self, dur, vel, r):
        """A heavy gear dropping into the next tooth."""
        a = resonate(pulse(0.5), np.array([520, 890, 1370, 2240, 3650]) * r.uniform(0.99, 1.01), [1, .8, .7, .4, .25], [.12, .1, .09, .06, .04], 0.3)
        b = resonate(pulse(2.0), [118, 190], [1, .6], [.12, .08], 0.3)
        return norm(norm(a) + 0.8 * norm(b))

    def p_schreibmaschine(self, dur, vel, r):
        a = resonate(pulse(0.15), np.array([980, 1730, 2950, 4400, 6100]) * r.uniform(0.98, 1.02), [.7, 1, .8, .5, .3], [.04, .03, .025, .02, .015], 0.12)
        return norm(a) * 0.8

    def p_dampf(self, dur, vel, r):
        n = secs(max(0.06, dur))
        x = np.arange(n) / n
        return bp(r.standard_normal(n), 2600, 9000, 1) * np.minimum(1, x / 0.08) * (1 - x) ** 1.8 * 0.3

    def p_blubb(self, dur, vel, r):
        f = r.uniform(420, 900)
        t = tline(0.12)
        return np.sin(sweep(f * (1 + 2.6 * t / 0.12))) * np.exp(-t / 0.022) * np.minimum(1, t / 0.002)

    def p_schnipp(self, dur, vel, r):
        n = secs(0.12)
        y = bp(r.standard_normal(n), 1300, 3600, 2) * np.exp(-np.arange(n) / (0.010 * SR))
        return norm(y + 0.5 * resonate(pulse(0.4), [1550, 2300], [.02, .015], [.04, .03], 0.12) * 20)

    def p_klatsch(self, dur, vel, r):
        n = secs(0.2)
        out = np.zeros((n, 2))
        for i in range(5):
            at = secs(abs(r.normal(0, 0.009)))
            k = n - at
            y = bp(r.standard_normal(k), 800, 3400, 1) * np.exp(-np.arange(k) / (0.009 * SR))
            out[at:] += stereo(y, r.uniform(-0.6, 0.6))
        return norm(out)
