"""Sound effects, all synthesised: modal impacts for every pair of materials, rolling and sliding loops, machines, fire.

python pipeline/audio/sfx.py [prefix …] renders the matching sounds to pipeline/work/audio/sfx/<name>.npy.
Each sound registers itself with @sound(name, variants); loops return a periodic signal and are declared with loop=True.
"""
from __future__ import annotations

import sys

import numpy as np

import instruments as ins
from dsp import (SR, WORK, momentary_max, add, band_curve, bp, bumps, cents, circ_convolve, circ_filter, damped, db, eq, fade, hp, hz, interp_env, lp, norm, pad,
                 pulse, read_audio, resonate, rng, saturate, secs, shaped_noise, slow_noise, stereo, sweep, tline)

TAU = 2 * np.pi
SOUNDS: dict[str, dict] = {}


def sound(name: str, variants: int = 1, loop: bool = False, kbps: int = 48, group: str = "sfx"):
    def deco(fn):
        SOUNDS[name] = {"fn": fn, "variants": variants, "loop": loop, "kbps": kbps, "group": group}
        return fn
    return deco


# ================================================================== building blocks

def seq(dur: float, *items) -> np.ndarray:
    """Places (time, signal[, gain]) items on a silent canvas."""
    out = np.zeros(secs(dur))
    for it in items:
        add(out, it[1], int(it[0] * SR), it[2] if len(it) > 2 else 1.0)
    return out


def blend(*items) -> np.ndarray:
    """Sum of (gain, signal) pairs of different length."""
    out = np.zeros(max(len(y) for _, y in items))
    for g, y in items:
        out[: len(y)] += g * y
    return out


def env_exp(n: int, t60: float, attack: float = 0.0005) -> np.ndarray:
    t = np.arange(n) / SR
    return np.exp(-6.908 * t / t60) * np.minimum(1, t / attack)


def burst(r, dur, lo, hi, t60, attack=0.0005, order=2) -> np.ndarray:
    n = secs(dur)
    return norm(bp(r.standard_normal(n), lo, hi, order) * env_exp(n, t60, attack))


def modes(r, base, ratios, amps, t60s, ms, dur, jitter=0.012, amp_jitter=0.3) -> np.ndarray:
    """Struck body; every variant is hit at a slightly different spot."""
    k = len(ratios)
    f = base * np.array(ratios) * (1 + jitter * r.uniform(-1, 1, k))
    # Alternating signs: neighbouring modes of a struck body start against each other, so the onset is a knock, no spike.
    a = np.array(amps) * (1 + amp_jitter * r.uniform(-1, 1, k)) * np.where(np.arange(k) % 2, -1, 1) * np.where(r.random(k) < 0.25, -1, 1)
    y = resonate(pulse(ms), f, a, t60s, dur + 0.01)
    return punch(hp(y, 0.6 * f.min())[: secs(dur)], 1.6)


def punch(y, drive: float) -> np.ndarray:
    """Soft clipping of the first milliseconds, as a microphone preamp does it: less spike, more body."""
    return norm(np.tanh(drive * norm(y)))


def whoosh(r, dur, f0, f1, width=0.6, peak=0.55) -> np.ndarray:
    """Something swinging through the air: a moving band of noise."""
    n = secs(dur)
    x = np.arange(n) / n
    out = np.zeros(n)
    nz = r.standard_normal(n)
    e = np.where(x < peak, (x / peak) ** 2.2, ((1 - x) / (1 - peak)) ** 1.5)
    cen = f0 * (f1 / f0) ** e
    # Three overlapping bands weighted by their distance to the moving centre.
    for c in np.geomspace(min(f0, f1) * 0.7, max(f0, f1) * 1.5, 9):
        w = np.exp(-((np.log2(cen / c)) / width) ** 2)
        out += bp(nz, c / 1.25, c * 1.25, 1) * w
    return norm(out * e)


def spring(r, dur, f0, count=14, t60=0.35, stretch=1.0, chirp=0.10) -> np.ndarray:
    """Coil spring let go: dispersive flexural modes, high frequencies arrive first and fall."""
    n = secs(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k in range(1, count + 1):
        f = f0 * k ** (1.35 * stretch) * r.uniform(0.98, 1.02)
        if f > 9000:
            break
        g = f * (1 + chirp * np.exp(-t / 0.05))
        y += k ** -0.7 * np.sin(sweep(g, r.uniform(0, TAU))) * np.exp(-6.908 * t / (t60 * r.uniform(0.7, 1.2) / k ** 0.35))
    return norm(y * np.minimum(1, t / 0.0008))


def squeak(r, dur, f0, f1, rough=0.5, formants=((900, 3, 8), (2100, 4, 10))) -> np.ndarray:
    """Dry stick-slip friction (hinge, pulley, rope): irregular saw-tooth pulses through a resonant body."""
    n = secs(dur)
    x = np.arange(n) / n
    f = f0 * (f1 / f0) ** x * (1 + 0.05 * rough * slow_noise(n, r, 14, False) + 0.02 * rough * slow_noise(n, r, 70, False))
    ph = np.cumsum(f) / SR
    saw = 2 * (ph % 1) - 1
    y = saw * (1 + 0.6 * rough * slow_noise(n, r, 30, False)) + 0.15 * r.standard_normal(n)
    y = circ_filter(pad(y, n + 4000), bumps(band_curve(250, 6500, 1.5), list(formants)))[:n]
    return norm(y * np.sin(np.pi * x ** 0.6) ** 0.8)


def crackle(n, r, rate, lo=1500, hi=9000, t60=0.004, heavy=1.6) -> np.ndarray:
    """Random sparks with a heavy-tailed size distribution (periodic)."""
    exc = np.zeros(n)
    k = r.poisson(rate * n / SR)
    at = r.integers(0, n, k)
    np.add.at(exc, at, r.choice([-1, 1], k) * r.pareto(heavy, k).clip(0, 12))
    ir = np.zeros(secs(0.03))
    for f in np.geomspace(lo, hi, 9):
        ir += np.sin(TAU * f * np.arange(len(ir)) / SR + r.uniform(0, TAU)) * env_exp(len(ir), t60 * r.uniform(0.6, 1.8), 0.00005)
    return circ_convolve(exc, ir)


def boom(r, dur, f0, f1, drop=0.05, t60=0.7, noise_t60=0.35, noise_lp=1400, crack=0.6, drive=2.0) -> np.ndarray:
    """Explosion: pressure wave, falling low tone, noise that darkens while it decays."""
    n = secs(dur)
    t = np.arange(n) / SR
    low = np.sin(sweep(f1 + (f0 - f1) * np.exp(-t / drop))) * np.exp(-6.908 * t / t60)
    nz = r.standard_normal(n)
    dark = np.zeros(n)
    for c, d in ((noise_lp * 4, 0.35), (noise_lp * 2, 0.6), (noise_lp, 1.0), (noise_lp / 3, 1.5)):
        dark += norm(lp(nz, c)) * np.exp(-6.908 * t / (noise_t60 * d))
    w = secs(0.0012)
    front = np.zeros(n)
    front[:w] = np.linspace(1, -0.6, w)
    front[w:3 * w] = np.linspace(-0.6, 0, 2 * w)
    # The mid range carries the bang on small speakers, the low tone only adds weight.
    mid = norm(bp(nz, 180, 1100, 1)) * np.exp(-6.908 * t / (noise_t60 * 0.8))
    y = 0.62 * low + 0.6 * dark + 0.9 * mid + crack * 2.2 * front + crack * 1.0 * norm(bp(nz, 1800, 9000, 1)) * np.exp(-6.908 * t / 0.07)
    return norm(np.tanh(y * drive))


def bubble(r, f, dur=0.1, rise=0.9) -> np.ndarray:
    """A single air bubble (van den Doel): decaying sine whose pitch rises as it nears the surface."""
    n = secs(dur)
    t = np.arange(n) / SR
    d = 0.13 / f * 500 + 0.0072 * (f / 500)
    return np.sin(sweep(f * (1 + rise * t / dur))) * np.exp(-t / (d * 0.09)) * np.minimum(1, t / 0.0006)


def loop_mix(n, r, items) -> np.ndarray:
    """Periodic canvas: items = (function(r) → signal, mean number per second, gain range)."""
    out = np.zeros(n)
    for fn, rate, (g0, g1) in items:
        for _ in range(int(round(rate * n / SR))):
            add(out, fn(r), int(r.integers(0, n)), r.uniform(g0, g1), wrap=True)
    return out


def mains(n, r, lo=220, hi=1500, top=24, wob=0.03) -> np.ndarray:
    """Magnetostriction hum of an iron core: harmonics of 100 Hz weighted by what small sheet metal radiates."""
    fa = []
    for k in range(1, top + 1):
        f = 100.0 * k
        fa.append((f, 1 / (1 + (lo / f) ** 2) / (1 + (f / hi) ** 2) * r.uniform(0.35, 1.0)))
    return norm(hum(n, fa, r, wob))


def hum(n, freqs_amps, r, wob=0.02) -> np.ndarray:
    """Mains hum, periodic over n: frequencies are snapped to whole cycles."""
    t = np.arange(n) / SR
    T = n / SR
    y = np.zeros(n)
    for f, a in freqs_amps:
        k = max(1, round(f * T))
        y += a * np.sin(TAU * k / T * t + r.uniform(0, TAU))
    return y * (1 + wob * slow_noise(n, r, 1.5))


# ================================================================== impacts by material

# material: (contact ms, mode range Hz, count, t60 at 1 kHz, t60 slope, level, tilt dB/oct, noise level)
MAT = {
    "holz": (0.42, 125, 5600, 24, 0.050, 0.60, 1.0, -1.7, 0.12),
    "metall": (0.14, 620, 11000, 18, 0.26, 0.42, 0.9, -0.8, 0.04),
    "stahl": (0.075, 1350, 15000, 15, 0.22, 0.35, 0.75, -0.5, 0.04),
    "glas": (0.085, 2100, 15000, 12, 0.15, 0.35, 0.7, -0.6, 0.04),
    "gummi": (4.2, 85, 900, 8, 0.030, 0.5, 0.9, -5.0, 0.06),
    "stein": (0.16, 520, 7500, 16, 0.030, 0.35, 0.95, -1.8, 0.16),
    "stoff": (6.5, 60, 600, 7, 0.022, 0.5, 0.6, -5.0, 0.35),
    "papier": (1.6, 240, 4200, 14, 0.012, 0.3, 0.45, -1.5, 0.6),
    "plastik": (0.22, 560, 8200, 14, 0.026, 0.45, 0.85, -1.4, 0.10),
    "eis": (0.20, 1100, 12000, 14, 0.036, 0.35, 0.8, -1.0, 0.25),
}
MATS = sorted(MAT)


def body_modes(mat: str, seed, size=1.0):
    _, lo, hi, count, t1k, slope, _, tilt, _ = MAT[mat]
    r = rng("modes", mat, seed)
    f = np.sort(lo * (hi / lo) ** ((np.arange(count) + r.uniform(0.1, 0.9, count)) / count)) / size
    a = 10 ** (tilt * np.log2(f / f[0]) / 20) * r.uniform(0.35, 1.0, count)
    if mat == "holz":
        # A table top radiates poorly below its critical frequency.
        a = a / (1 + (230 / f) ** 2)
    d = t1k * (1000 / f) ** slope * r.uniform(0.75, 1.3, count)
    return f, a, d


def impact(a: str, b: str, hard: bool, i: int, size=1.0) -> np.ndarray:
    r = rng("impact", a, b, hard, i)
    ca, cb = MAT[a][0], MAT[b][0]
    tc = np.hypot(ca, cb) * (1.0 if hard else 1.7)
    dur = 0.16 + 0.55 * max(MAT[a][4], MAT[b][4])
    dur = min(1.0, dur * (1.35 if "metall" in (a, b) or "stahl" in (a, b) else 1.15))
    soft = max(ca, cb) > 1
    out = np.zeros(secs(dur))
    for m, other in ((a, b), (b, a)):
        f, am, d = body_modes(m, 0, size)
        am = am * r.uniform(0.35, 1.2, len(am)) * r.choice([-1, 1], len(am))
        if soft and m not in ("gummi", "stoff"):
            d = d * 0.7
        y = hp(resonate(pulse(tc), f * r.uniform(0.985, 1.015), am, d, dur), 0.6 * f.min())
        # Loudness of the partner depends on how well it is damped by the other one.
        g = MAT[m][6] * (0.5 if m in ("stahl", "glas", "stein", "plastik", "eis") and other == "holz" else 1.0)
        out += g * y / (np.sqrt(np.sum(y ** 2)) + 1e-9)
    # Micro-slip and surface grain during the contact.
    nl = MAT[a][8] + MAT[b][8]
    k = secs(min(0.03, 0.004 + tc / 1000 * 3))
    cut = min(16000, 2.2 / (tc / 1000))
    nz = lp(r.standard_normal(k), max(500, cut), 1) * np.exp(-np.arange(k) / (k / 4.5))
    out[:k] += nz / (np.sqrt(np.sum(nz ** 2)) + 1e-9) * nl * (1.2 if hard else 0.8)
    if hard and not soft and r.random() < 0.6:
        # Hard things chatter: a second, tiny contact.
        at = secs(r.uniform(0.012, 0.028))
        out[at:] += out[:-at].copy() * r.uniform(0.06, 0.14)
    return fade(punch(out, 2.2), 0, 0.02)


def _register_impacts():
    for i, a in enumerate(MATS):
        for b in MATS[i:]:
            for lvl in ("l", "s"):
                sound(f"{a}_{b}_{lvl}", 3)(lambda r, i, a=a, b=b, h=lvl == "s": impact(a, b, h, i))


_register_impacts()


@sound("domino_klick", 8)
def _(r, i):
    """Bakelite on bakelite: short, bony, each stone with its own pitch."""
    base = 1480 * 2 ** (r.uniform(-1.8, 1.8) / 12)
    y = modes(r, base, [1, 1.83, 2.61, 3.9, 5.3, 7.1], [1, .8, .55, .4, .22, .12], [.052, .040, .03, .021, .014, .01], 0.14, 0.12)
    low = modes(r, 390, [1, 1.7], [1, .5], [.03, .02], 0.5, 0.10)
    return norm(blend((1, y), (0.32, low), (0.12, burst(r, 0.006, 2500, 11000, 0.005))))


@sound("domino_fall", 6)
def _(r, i):
    """The stone claps flat onto the table top."""
    y = modes(r, 880 * r.uniform(0.94, 1.06), [1, 1.72, 2.8, 4.2, 6.0], [1, .7, .5, .25, .15], [.04, .03, .02, .014, .01], 0.3, 0.2)
    t = modes(r, 128, [1, 1.62, 2.31, 3.4, 5.1, 7.7], [1, .8, .6, .45, .25, .12], [.12, .1, .08, .06, .04, .03], 0.9, 0.2)
    return punch(blend((0.8, y), (0.75, t), (0.14, burst(r, 0.012, 1200, 6000, 0.012))), 1.5)


@sound("wumm", 4)
def _(r, i):
    """Weight arriving on the table: the top booms, the drawer rattles."""
    y = modes(r, 62, [1, 1.45, 2.05, 2.9, 4.1, 5.8, 8.3], [1, .9, .7, .45, .3, .16, .1], [.34, .28, .22, .17, .12, .08, .06], 3.2, 0.5)
    rat = np.zeros(secs(0.5))
    for _ in range(5):
        c = modes(r, 640 * r.uniform(0.8, 1.3), [1, 1.9, 3.1], [1, .6, .3], [.03, .02, .015], 0.4, 0.08)
        add(rat, c, int(r.uniform(0.02, 0.16) * SR), r.uniform(0.02, 0.08))
    mid = modes(r, 210, [1, 1.55, 2.4, 3.7], [1, .8, .5, .3], [.12, .09, .06, .04], 1.6, 0.4)
    return norm(np.tanh(1.8 * norm(blend((1, y), (0.5, mid), (1, rat)))))


@sound("riese_fall", 3)
def _(r, i):
    """A walnut slab hits the table."""
    y = modes(r, 84, [1, 1.52, 2.2, 3.05, 4.4, 6.3, 9.1, 13], [1, .9, .8, .6, .45, .3, .2, .12], [.3, .24, .19, .15, .11, .08, .06, .04], 1.3, 0.5)
    slap = burst(r, 0.09, 300, 4200, 0.07)
    return punch(blend((1, y), (0.45, slap)), 1.8)


# ================================================================== rolling and sliding

def rolling(r, dur, surf, ball, grain, lo, hi, tilt, ball_gain, rev=3.4):
    """Rolling at about 0.8 m/s: surface asperities hammer both bodies; the pattern repeats with every revolution."""
    n = secs(dur)
    revs = max(1, round(rev * dur))
    x = np.arange(n) / n
    # Fractal surface height, periodic; its derivative drives the contact force.
    force = shaped_noise(n, r, band_curve(lo, hi, 1.2, tilt))
    ticks = np.zeros(n)
    k = r.poisson(grain * dur)
    at = r.integers(0, n, k)
    np.add.at(ticks, at, r.pareto(2.2, k).clip(0, 6))
    ticks = circ_convolve(ticks, pulse(0.25))
    ticks /= np.sqrt(np.mean(ticks ** 2)) + 1e-9
    wob = 1 + 0.22 * np.sin(TAU * revs * x + 1) + 0.12 * np.sin(TAU * 2 * revs * x) + 0.10 * slow_noise(n, r, 5)
    exc = (0.6 * force + 0.55 * ticks) * wob
    out = np.zeros(n)
    for (f, a, d), g in ((surf, 1.0), (ball, ball_gain)):
        ir = resonate(pulse(0.12), f, a, d, 0.35)
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        y = circ_convolve(exc, ir)
        out += g * y / (np.sqrt(np.mean(y ** 2)) + 1e-9)
    out += 0.12 * force * wob
    return punch(circ_filter(out, lambda q: 1 / (1 + (lo * 0.45 / q) ** 4)), 1.4)


def _roll(name, surf_mat, surf_size, ball, ball_size, **kw):
    @sound(name, 1, loop=True, kbps=56)
    def f(r, i):
        return rolling(r, 3.2, body_modes(surf_mat, "bahn", surf_size), body_modes(ball, "kugel", ball_size), **kw)


_roll("roll_glas_holz", "holz", 0.62, "glas", 1.2, grain=320, lo=420, hi=9000, tilt=-1.0, ball_gain=0.45, rev=4.2)
_roll("roll_stahl_holz", "holz", 0.85, "stahl", 1.0, grain=200, lo=240, hi=6500, tilt=-1.6, ball_gain=0.22, rev=3.6)
_roll("roll_gummi_holz", "holz", 1.0, "gummi", 0.7, grain=90, lo=170, hi=2200, tilt=-2.5, ball_gain=0.45, rev=2.5)
_roll("roll_schwer_holz", "holz", 1.35, "plastik", 1.4, grain=90, lo=85, hi=2200, tilt=-3.0, ball_gain=0.08, rev=1.4)
_roll("roll_glas_metall", "metall", 0.8, "glas", 1.2, grain=280, lo=600, hi=11000, tilt=-1.0, ball_gain=0.35, rev=4.2)
_roll("roll_stahl_metall", "metall", 1.1, "stahl", 1.0, grain=220, lo=350, hi=8500, tilt=-1.8, ball_gain=0.25, rev=3.6)
_roll("roll_gummi_metall", "metall", 1.3, "gummi", 0.7, grain=80, lo=200, hi=2600, tilt=-3.0, ball_gain=0.8, rev=2.5)
_roll("roll_schwer_metall", "metall", 1.9, "plastik", 1.4, grain=80, lo=110, hi=3000, tilt=-3.0, ball_gain=0.1, rev=1.4)


@sound("rutsch_holz", 1, loop=True)
def _(r, i):
    n = secs(2.5)
    y = shaped_noise(n, r, bumps(band_curve(220, 3600, 1.2, -3), [(420, 3, 8), (980, 3, 6), (1750, 4, 4)]))
    return norm(y * (1 + 0.45 * slow_noise(n, r, 22)).clip(0.05) + 0.25 * crackle(n, r, 160, 700, 3500, 0.008))


@sound("rutsch_hart", 1, loop=True)
def _(r, i):
    n = secs(2.5)
    y = shaped_noise(n, r, bumps(band_curve(900, 8500, 1.2, -1.5), [(1700, 5, 8), (3300, 6, 9), (5600, 6, 6)]))
    return norm(y * (1 + 0.4 * slow_noise(n, r, 30)).clip(0.05) + 0.2 * crackle(n, r, 220, 2500, 9000, 0.004))


# ================================================================== track parts

@sound("korb_fang", 3)
def _(r, i):
    """Wicker basket: a soft thud and creaking willow."""
    y = seq(0.7, (0, modes(r, 118, [1, 1.6, 2.4, 3.7], [1, .7, .4, .2], [.12, .09, .07, .05], 3.5, 0.3)))
    for _ in range(16):
        c = modes(r, 900 * r.uniform(0.6, 2.4), [1, 1.7, 2.9], [1, .6, .4], [.02, .014, .01], 0.35, 0.06)
        add(y, c, int(abs(r.normal(0.03, 0.06)) * SR), r.uniform(0.04, 0.22))
    add(y, squeak(r, 0.18, 300, 240, 1.0), secs(0.09), 0.10)
    return norm(y)


# ================================================================== mechanics

@sound("klack", 4)
def _(r, i):
    """Small steel latch letting go: two quick contacts and a wooden body."""
    a = modes(r, 1720 * r.uniform(0.9, 1.1), [1, 1.58, 2.41, 3.7, 5.6], [.8, 1, .7, .4, .2], [.05, .04, .03, .02, .012], 0.12, 0.2)
    b = modes(r, 310, [1, 1.8, 3.1], [1, .7, .4], [.07, .05, .03], 0.7, 0.2)
    d = r.uniform(0.009, 0.016)
    return norm(seq(0.25, (0, a, 0.5), (d, a, 1.0), (d, b, 0.55)))


@sound("feder", 3)
def _(r, i):
    """A strong spring unloading in a wooden box."""
    s = spring(r, 0.55, 74 * r.uniform(0.95, 1.05), 16, 0.42)
    t = modes(r, 165, [1, 1.7, 2.6, 4.2], [1, .8, .5, .3], [.12, .09, .07, .05], 1.0, 0.4)
    w = whoosh(r, 0.13, 300, 1500)
    return norm(seq(0.6, (0, t, 0.6), (0.002, s, 0.65), (0, w, 0.25)))


@sound("faustschlag", 3)
def _(r, i):
    """Leather glove arriving: slap plus stuffing."""
    y = seq(0.35, (0, burst(r, 0.12, 500, 3800, 0.05), 0.55), (0, modes(r, 88, [1, 1.55, 2.3], [1, .6, .3], [.13, .1, .07], 5.0, 0.3), 1.0),
            (0.004, burst(r, 0.2, 180, 900, 0.09), 0.5))
    return norm(np.tanh(1.4 * y))


@sound("katapult_wurf", 3)
def _(r, i):
    """Rope tension, arm through the air, arm against the cross-beam."""
    s = spring(r, 0.4, 48, 10, 0.25)
    stop = modes(r, 142 * r.uniform(0.95, 1.05), [1, 1.55, 2.3, 3.4, 5.2, 7.9], [1, .9, .7, .5, .3, .15], [.16, .13, .1, .08, .05, .03], 0.9, 0.4)
    return norm(seq(0.75, (0, s, 0.3), (0, whoosh(r, 0.15, 220, 1300), 0.4), (0.105, stop, 1.0), (0.108, squeak(r, 0.22, 210, 160, 0.8), 0.10)))


@sound("wippe_wurf", 3)
def _(r, i):
    board = modes(r, 156 * r.uniform(0.95, 1.05), [1, 1.62, 2.55, 3.8, 5.7], [1, .8, .5, .35, .2], [.2, .16, .12, .08, .05], 1.0, 0.45)
    return norm(seq(0.5, (0, board, 1), (0, whoosh(r, 0.2, 260, 900), 0.22), (0.02, squeak(r, 0.12, 420, 520, 0.8), 0.08)))


@sound("knarz", 4)
def _(r, i):
    """Wooden joint under load."""
    f = r.uniform(130, 230)
    return squeak(r, r.uniform(0.25, 0.5), f, f * r.uniform(0.75, 1.3), 1.0, ((480, 4, 10), (1150, 4, 8), (2300, 4, 6)))


@sound("federn", 4)
def _(r, i):
    """Trampoline: taut membrane with a ring of small springs, pitch settles after the hit."""
    n = secs(0.9)
    t = np.arange(n) / SR
    f = 132 * r.uniform(0.96, 1.04)
    y = np.zeros(n)
    for q, a, d in ((1, 1, .5), (1.59, .7, .36), (2.14, .5, .28), (2.65, .35, .2), (3.16, .2, .15), (3.6, .12, .1)):
        y += a * np.sin(sweep(f * q * (1 + 0.28 * np.exp(-t / 0.05)), r.uniform(0, 1))) * np.exp(-6.908 * t / d)
    ring = np.zeros(n)
    for _ in range(9):
        c = damped(r.uniform(900, 3600, 3), [1, .6, .4], r.uniform(0.15, 0.4, 3), 0.5, r)
        add(ring, c, int(r.uniform(0, 0.05) * SR), r.uniform(0.3, 1))
    return norm(blend((1, norm(y * np.minimum(1, t / 0.003))), (0.14, norm(ring)), (0.25, burst(r, 0.05, 250, 2200, 0.04))))


@sound("bande", 3)
def _(r, i):
    """Ball off a sprung cushion: wood with a short rubbery give."""
    return norm(seq(0.35, (0, modes(r, 240 * r.uniform(0.94, 1.06), [1, 1.7, 2.7, 4.3], [1, .7, .5, .2], [.09, .07, .05, .03], 1.1, 0.3), 1),
                    (0.001, spring(r, 0.3, 190, 6, 0.16), 0.22)))


@sound("seil_schnitt", 3)
def _(r, i):
    """String snaps: fibres tear, the free end whips."""
    y = seq(0.3, (0, burst(r, 0.02, 1800, 9000, 0.012), 1), (0.004, whoosh(r, 0.09, 1200, 4200), 0.35), (0, modes(r, 420, [1, 2, 3.1], [1, .5, .3], [.06, .04, .03], 0.8, 0.2), 0.35))
    for _ in range(5):
        add(y, burst(r, 0.006, 2500, 11000, 0.004), int(r.uniform(0, 0.03) * SR), r.uniform(0.2, 0.6))
    return norm(y)


@sound("schere", 3)
def _(r, i):
    """Blades slide on each other, then close."""
    n = secs(0.13)
    x = np.arange(n) / n
    sl = np.zeros(n)
    nz = r.standard_normal(n)
    for f, q in ((2600, .5), (4300, .8), (6900, 1), (9800, .6)):
        sl += q * bp(nz, f * 0.93, f * 1.07, 1)
    sl = norm(sl * x ** 0.7 * (1 + 0.5 * np.sin(sweep(np.full(n, 95.0))))) * 0.5
    c = modes(r, 1980 * r.uniform(0.97, 1.03), [1, 1.52, 2.36, 3.3, 4.6, 6.1], [.7, 1, .8, .6, .4, .2], [.22, .18, .14, .1, .07, .05], 0.08, 0.4)
    return norm(seq(0.5, (0, sl, 0.8), (0.125, c, 1.0), (0.127, modes(r, 520, [1, 2.1], [1, .5], [.05, .03], 0.5, 0.2), 0.4)))


@sound("rolle", 1, loop=True)
def _(r, i):
    """Pulley wheel: wooden bearing rumble with a small recurring squeak and rope over the groove."""
    n = secs(2.0)
    y = 0.6 * shaped_noise(n, r, bumps(band_curve(150, 2600, 1.2, -3), [(520, 4, 8), (1300, 5, 6)])) * (1 + 0.5 * np.sin(TAU * 6 * np.arange(n) / n) ** 3)
    for k in range(6):
        add(y, squeak(r, 0.14, 690 * r.uniform(0.97, 1.03), 820, 0.5), int((k + 0.1 + r.uniform(-0.02, 0.02)) / 6 * n), 0.9 * r.uniform(0.5, 1), wrap=True)
        for j in range(3):
            add(y, modes(r, 700, [1, 1.9, 3.2], [1, .6, .3], [.02, .015, .01], 0.4, 0.06), int((k + j / 3) / 6 * n), 0.7, wrap=True)
    return norm(y)


@sound("auto_lauf", 1, loop=True)
def _(r, i):
    """Clockwork car: escapement chatter, gear whine, tin body."""
    n = secs(2.0)
    y = np.zeros(n)
    teeth = 56
    for k in range(teeth):
        c = modes(r, (2300 if k % 2 else 1950) * r.uniform(0.98, 1.02), [1, 1.63, 2.5, 3.8], [1, .7, .5, .25], [.016, .012, .009, .006], 0.12, 0.05)
        add(y, c, int(k / teeth * n + r.normal(0, 14)), r.uniform(0.7, 1), wrap=True)
    whine = hum(n, [(310, .5), (620, 1), (930, .4), (1240, .5), (1860, .25)], r, 0.12)
    tin = shaped_noise(n, r, bumps(band_curve(280, 5000, 1.2, -4), [(640, 6, 14), (1180, 7, 12), (2050, 8, 8)]))
    return norm(y + 0.10 * whine * (1 + 0.3 * np.sin(TAU * 14 * np.arange(n) / n)) + 0.16 * tin)


@sound("auto_aus", 1)
def _(r, i):
    """Clockwork running down: ever slower ticks, one last click."""
    y = np.zeros(secs(1.5))
    t, d = 0.0, 0.036
    while t < 1.25:
        c = modes(r, 2050 * r.uniform(0.97, 1.03), [1, 1.63, 2.5, 3.8], [1, .7, .5, .25], [.02, .014, .01, .007], 0.14, 0.06)
        add(y, c, int(t * SR), 0.9 - 0.4 * t)
        t += d
        d *= 1.13
    return norm(y)


@sound("auto_start", 1)
def _(r, i):
    return norm(seq(0.4, (0, SOUNDS["klack"]["fn"](r, 0), 0.8), (0.03, spring(r, 0.25, 420, 8, 0.12), 0.35), (0.04, burst(r, 0.2, 700, 3000, 0.15, 0.03), 0.15)))


# ================================================================== bells

def bell(r, f, ratios, amps, t60s, split=0.0009, dur=4.0, ms=0.16) -> np.ndarray:
    """Every mode of a real bell is a slightly mistuned pair: that is the slow warble."""
    fs, am, ds = [], [], []
    for q, a, d in zip(ratios, amps, t60s):
        a *= r.uniform(0.8, 1.2)
        s = split * r.uniform(0.6, 1.4)
        w = r.uniform(0.35, 0.65)
        fs += [f * q * (1 - s), f * q * (1 + s)]
        am += [a * w, a * (1 - w)]
        ds += [d, d * r.uniform(0.85, 1.1)]
    am = [a if (i // 2) % 2 else -a for i, a in enumerate(am)]
    y = resonate(pulse(ms), fs, am, ds, dur)
    strike = burst(r, 0.01, 3500, 14000, 0.006)
    y = norm(y)
    y[:len(strike)] += 0.10 * strike
    return fade(norm(y), 0, 0.3)


@sound("glocke", 4, kbps=72)
def _(r, i):
    """Brass counter bell."""
    y = bell(r, 1760, [1, 2.03, 2.71, 3.42, 4.98, 6.12, 7.62, 9.3], [.6, .16, 1, .24, .95, .24, .6, .32], [4.2, 1.6, 3.0, 1.3, 1.9, .9, 1.1, .6], 0.0009, 4.2)
    foot = modes(r, 290, [1, 1.8, 3], [1, .6, .4], [.06, .045, .03], 0.6, 0.2)
    y[:len(foot)] += 0.10 * foot
    return norm(y)


@sound("wecker_klingel", 1, loop=True, kbps=64)
def _(r, i):
    """Twin-bell alarm clock: the hammer races between two bells, the feet drum on the wood."""
    n = secs(1.6)
    y = np.zeros(n)
    hits = 36
    for k in range(hits):
        f = 1975 if k % 2 else 2217
        c = bell(r, f, [1, 2.05, 2.66, 3.5, 4.8, 7.2], [.7, .3, 1, .3, .7, .35], [.7, .3, .5, .25, .3, .16], 0.0012, 0.8, 0.10)
        add(y, c, int(k / hits * n + r.normal(0, 30)), r.uniform(0.75, 1), wrap=True)
        add(y, modes(r, 240, [1, 1.9, 3.3], [1, .7, .4], [.03, .02, .015], 0.6, 0.08), int((k + 0.1) / hits * n), 0.35, wrap=True)
    return norm(np.tanh(1.2 * norm(y)))


@sound("wecker_tick", 1, loop=True)
def _(r, i):
    """Cheap, loud alarm clock movement: four beats a second, tick and tock differ."""
    n = secs(2.0)
    y = np.zeros(n)
    for k in range(8):
        f = 3050 if k % 2 == 0 else 2480
        c = modes(r, f, [1, 1.47, 2.2, 3.4], [1, .8, .5, .3], [.018, .014, .01, .007], 0.09, 0.08, 0.004, 0.08)
        d = modes(r, 640 if k % 2 == 0 else 560, [1, 1.8, 2.9], [1, .6, .4], [.035, .025, .02], 0.4, 0.08, 0.004, 0.08)
        at = int(k / 8 * n)
        add(y, c, at, 0.8, wrap=True)
        add(y, d, at + 60, 0.6, wrap=True)
        add(y, c, at + secs(0.018), 0.28, wrap=True)
    return norm(y)


# ================================================================== electricity

@sound("schalter", 3)
def _(r, i):
    """Big porcelain toggle switch: spring over centre, copper into the contacts."""
    a = modes(r, 1240 * r.uniform(0.96, 1.04), [1, 1.71, 2.65, 4.1, 6.2], [1, .8, .6, .35, .2], [.045, .035, .025, .018, .01], 0.16, 0.2)
    b = modes(r, 285, [1, 1.65, 2.7], [1, .8, .4], [.08, .06, .04], 0.8, 0.25)
    return norm(seq(0.35, (0, spring(r, 0.1, 340, 5, 0.06), 0.18), (0.022, a, 1), (0.022, b, 0.7), (0.031, a, 0.3)))


@sound("platte", 3)
def _(r, i):
    """Pressure plate: short travel, muffled contact."""
    return norm(seq(0.25, (0, modes(r, 210, [1, 1.7, 2.8], [1, .6, .3], [.06, .045, .03], 1.4, 0.2), 1), (0.012, modes(r, 2150, [1, 1.6, 2.7], [1, .6, .3], [.02, .015, .01], 0.14, 0.1), 0.35)))


@sound("relais", 4)
def _(r, i):
    a = modes(r, 2750 * r.uniform(0.94, 1.06), [1, 1.55, 2.4, 3.7], [1, .8, .5, .3], [.022, .017, .012, .008], 0.09, 0.1)
    b = modes(r, 620, [1, 1.9], [1, .5], [.03, .02], 0.4, 0.1)
    return norm(seq(0.12, (0, a, 0.8), (0, b, 0.5), (0.0045, a, 0.4), (0.0075, a, 0.18)))


@sound("strom_an", 2)
def _(r, i):
    """Cable takes the load: relay, a spark, a short hum that settles."""
    n = secs(0.8)
    t = np.arange(n) / SR
    h = np.tanh(2.5 * np.sin(TAU * 100 * t) + 0.8 * np.sin(TAU * 200 * t + 1)) * np.exp(-t / 0.16)
    h = eq(h, ("hp", 90), ("peak", 700, 1.0, 6), ("lp", 3200))
    sp = crackle(secs(0.09), r, 260, 2500, 11000, 0.003) * np.linspace(1, 0, secs(0.09)) ** 2
    return norm(seq(0.8, (0, SOUNDS["relais"]["fn"](r, 0), 0.8), (0.004, norm(h), 0.20), (0.003, norm(sp), 0.35)))


@sound("strom_aus", 2)
def _(r, i):
    return norm(seq(0.25, (0, SOUNDS["relais"]["fn"](r, 1), 1), (0, modes(r, 180, [1, 1.6], [1, .5], [.07, .05], 1.2, 0.2), 0.4)))


@sound("ventilator", 1, loop=True, kbps=56)
def _(r, i):
    """Table fan at full speed: blades chop the air, the motor hums, the cage sings a little."""
    n = secs(3.0)
    x = np.arange(n) / n
    air = shaped_noise(n, r, bumps(band_curve(110, 3800, 1.0, -4.5), [(420, 1.5, 5), (1100, 2, 3)]))
    chop = 1 + 0.42 * np.sin(TAU * round(66 * 3) * x) + 0.16 * np.sin(TAU * round(22 * 3) * x + 1)
    m = 3 * mains(n, r, 160, 700) + hum(n, [(66, .5), (132, .8), (198, .5)], r, 0.03)
    cage = shaped_noise(n, r, lambda f: np.exp(-((f - 1480) / 14) ** 2) + 0.7 * np.exp(-((f - 2230) / 18) ** 2))
    return norm(air * chop + 0.20 * m + 0.035 * cage)


@sound("magnet_an", 2)
def _(r, i):
    """Coil under current: the iron core jumps against its stop."""
    c = modes(r, 410 * r.uniform(0.97, 1.03), [1, 1.6, 2.7, 4.3, 6.6], [1, .8, .6, .4, .2], [.16, .12, .09, .06, .04], 0.35, 0.4)
    return norm(seq(0.5, (0, c, 1), (0, modes(r, 96, [1, 1.7], [1, .5], [.12, .09], 2.5, 0.3), 0.7)))


@sound("magnet_aus", 2)
def _(r, i):
    c = modes(r, 520 * r.uniform(0.97, 1.03), [1, 1.6, 2.7, 4.3], [1, .7, .5, .3], [.09, .07, .05, .03], 0.4, 0.25)
    return norm(seq(0.35, (0, c, 0.7), (0, burst(r, 0.12, 80, 500, 0.12), 0.3)))


@sound("magnet_brumm", 1, loop=True)
def _(r, i):
    n = secs(2.0)
    t = np.arange(n) / SR
    y = mains(n, r, 200, 1100)
    buzz = shaped_noise(n, r, band_curve(900, 5000, 1.5)) * np.maximum(0, np.sin(TAU * 100 * t)) ** 6
    return norm(y + 0.06 * buzz)


@sound("band_lauf", 1, loop=True, kbps=56)
def _(r, i):
    """Conveyor: worm gear, canvas over rollers, the seam of the belt passes."""
    n = secs(3.0)
    x = np.arange(n) / n
    g = hum(n, [(148, 1), (296, .7), (444, .5), (592, .3), (50, .5), (1184, .10)], r, 0.10) * (1 + 0.15 * np.sin(TAU * 12 * x))
    c = shaped_noise(n, r, bumps(band_curve(160, 2600, 1.2, -4), [(340, 3, 6), (820, 3, 5)])) * (1 + 0.35 * np.sin(TAU * 18 * x) ** 2)
    y = 0.45 * g + 0.5 * c
    for k in range(18):
        add(y, modes(r, 330 * r.uniform(0.95, 1.05), [1, 1.7, 2.9, 4.4], [1, .7, .4, .2], [.04, .03, .02, .012], 0.6, 0.1), int(k / 18 * n), r.uniform(0.5, 0.9), wrap=True)
    for k in range(2):
        add(y, modes(r, 820, [1, 1.6, 2.7], [1, .6, .3], [.03, .02, .015], 0.3, 0.1), int((k + 0.35) / 2 * n), 1.3, wrap=True)
    return norm(y)


@sound("toaster_druck", 1)
def _(r, i):
    """Lever down: slide, spring under tension, catch."""
    k = SOUNDS["klack"]["fn"](r, 0)
    return norm(seq(0.55, (0, burst(r, 0.16, 500, 3500, 0.3, 0.05), 0.25), (0, spring(r, 0.3, 260, 7, 0.2), 0.18), (0.15, k, 1), (0.15, modes(r, 470, [1, 1.62, 2.5, 3.9], [1, .8, .5, .3], [.12, .1, .07, .05], 0.4, 0.3), 0.5)))


@sound("toaster_heiz", 1, loop=True)
def _(r, i):
    """Glowing wires: faint hum, thermal ticks of the sheet metal."""
    n = secs(4.0)
    y = 0.12 * mains(n, r, 260, 1200) + 0.05 * shaped_noise(n, r, band_curve(1800, 7000, 1.2, -3))
    tick = lambda q: modes(q, q.uniform(1600, 3900), [1, 1.6, 2.6], [1, .6, .3], [.03, .02, .012], 0.12, 0.08)
    return norm(y + loop_mix(n, r, [(tick, 5, (0.1, 0.6))]))


@sound("toaster_pop", 2)
def _(r, i):
    """Catch, two hard springs, rattling tin and a small bell."""
    s = spring(r, 0.6, 118, 14, 0.4)
    tin = modes(r, 560, [1, 1.48, 2.05, 2.9, 4.1, 5.7, 7.9], [1, .9, .8, .6, .5, .3, .2], [.18, .16, .13, .1, .08, .05, .03], 0.3, 0.5)
    y = seq(1.6, (0, SOUNDS["klack"]["fn"](r, 1), 0.9), (0.006, s, 0.55), (0.055, tin, 0.95), (0.085, tin, 0.35), (0.13, tin, 0.14))
    add(y, bell(r, 2637, [1, 2.7, 5.0], [1, .4, .2], [1.3, .7, .3], 0.001, 1.4), secs(0.06), 0.16)
    return norm(y)


@sound("lampe_an", 1)
def _(r, i):
    """Filament jumps to white heat: a tink of glass, a breath of hum."""
    n = secs(1.4)
    t = np.arange(n) / SR
    h = mains(n, r, 260, 1300, wob=0) * np.minimum(1, t / 0.12) * np.exp(-t / 0.35)
    g = bell(r, 3520, [1, 1.62, 2.7, 4.1], [1, .5, .35, .2], [.7, .5, .35, .2], 0.0012, 1.2, 0.1)
    return norm(seq(1.4, (0, SOUNDS["relais"]["fn"](r, 2), 0.4), (0.02, g, 0.5), (0.01, norm(h), 0.22)))


@sound("lampe_summ", 1, loop=True)
def _(r, i):
    n = secs(2.0)
    return norm(mains(n, r, 260, 1300) + 0.02 * shaped_noise(n, r, band_curve(3000, 9000, 1.2)))


@sound("laser_an", 1)
def _(r, i):
    """Capacitor bank fires the tube: thump, rising shimmer."""
    n = secs(0.8)
    x = np.arange(n) / n
    t = np.arange(n) / SR
    sh = np.zeros(n)
    nz = r.standard_normal(n)
    for f in (1650, 2480, 3710, 5570):
        sh += bp(nz, f * 0.985, f * 1.015, 1) * np.clip(t / (0.05 + f / 25000), 0, 1) * np.exp(-t / 0.22)
    return norm(seq(0.8, (0, SOUNDS["relais"]["fn"](r, 3), 0.7), (0, modes(r, 92, [1, 1.6, 2.4], [1, .6, .3], [.16, .12, .08], 2.0, 0.4), 0.8), (0.004, norm(sh), 0.38)))


@sound("laser_summ", 1, loop=True, kbps=56)
def _(r, i):
    """Tube and power supply: a dense, soft hum with a glassy shimmer on top."""
    n = secs(4.0)
    base = mains(n, r, 180, 700) + 0.4 * hum(n, [(75, .5), (150, 1), (225, .6), (375, .4)], r, 0.05)
    sh = np.zeros(n)
    for f in (1650, 2480, 3710, 5570):
        q = shaped_noise(n, r, lambda x, f=f: np.exp(-((x - f) / (f * 0.0035)) ** 2))
        sh += q * (f / 1650) ** -0.8 * (1 + 0.3 * slow_noise(n, r, 1.2)).clip(0)
    return norm(norm(base) + 0.17 * norm(sh) * 3 + 0.06 * shaped_noise(n, r, band_curve(500, 6000, 1, -3)))


@sound("brutzeln", 1, loop=True)
def _(r, i):
    """Something is being burnt through."""
    n = secs(2.0)
    return norm(crackle(n, r, 420, 1800, 10000, 0.0035) + 0.35 * shaped_noise(n, r, band_curve(2500, 9000, 1.3)) * (1 + 0.6 * slow_noise(n, r, 18)).clip(0))


@sound("roboter_wach", 1, kbps=64)
def _(r, i):
    """Tin robot wakes up: key and clockwork, servo of the neck, then three syllables through a sheet-metal mouth."""
    dur = 2.7
    y = np.zeros(secs(dur))
    for k in range(9):
        add(y, modes(r, 1500 * (1 + 0.03 * k), [1, 1.6, 2.5, 3.9], [1, .7, .5, .3], [.03, .022, .015, .01], 0.14, 0.08), int((0.02 + k * 0.052) * SR), 0.45)
    n = secs(0.42)
    x = np.arange(n) / n
    f = 210 * (1 + 0.9 * np.sin(np.pi * x) ** 0.7)
    servo = np.tanh(3 * np.sin(sweep(f))) * np.sin(np.pi * x) ** 0.5
    servo = bp(servo + 0.2 * r.standard_normal(n), 500, 3800, 1) * (1 + 0.4 * np.sin(sweep(np.full(n, 46.0))))
    add(y, norm(servo), int(0.42 * SR), 0.30)
    # Voice: buzzing reed through moving formants, the tin body on top.
    def syl(d, p0, p1, fa, fb):
        n = secs(d)
        x = np.arange(n) / n
        f = p0 * (p1 / p0) ** (x ** 0.8) * (1 + 0.012 * np.sin(TAU * 7 * x * d))
        src = np.maximum(0, np.sin(sweep(f))) ** 5 - 0.3
        out = np.zeros(n)
        m = 1 - (0.5 + 0.5 * np.cos(np.pi * x))
        for (a, b, g) in zip(fa, fb, (1, .8, .35)):
            lo = bp(src, a * 0.86, a * 1.16, 1)
            hi = bp(src, b * 0.86, b * 1.16, 1)
            out += g * (norm(lo) * (1 - m) + norm(hi) * m)
        return norm(out * np.minimum(1, x / 0.08) * np.minimum(1, (1 - x) / 0.2))
    v = np.zeros(secs(dur))
    add(v, syl(0.17, 196, 220, (320, 800, 2300), (420, 1000, 2400)), int(1.05 * SR), 0.7)
    add(v, syl(0.17, 247, 262, (420, 1000, 2400), (640, 1500, 2500)), int(1.27 * SR), 0.8)
    add(v, syl(0.50, 330, 392, (640, 1300, 2500), (300, 2200, 3000)), int(1.49 * SR), 1.0)
    ir = resonate(pulse(0.2), np.array([430, 760, 1190, 1730, 2540, 3650]), [.7, 1, .9, .7, .5, .3], [.06, .05, .045, .035, .025, .02], 0.12)
    tin = np.convolve(v, ir / np.sqrt(np.sum(ir ** 2)))[: len(v)]
    y += 0.55 * norm(eq(np.tanh(1.8 * norm(0.5 * v + tin)), ("hp", 260), ("lp", 5200)))
    add(y, SOUNDS["klack"]["fn"](r, 2), int(2.12 * SR), 0.35)
    return norm(y)


@sound("roboter_lauf", 1, loop=True)
def _(r, i):
    """The robot's clockwork idles: tick, whirr, a joint now and then."""
    n = secs(3.0)
    y = 0.12 * shaped_noise(n, r, bumps(band_curve(400, 4000, 1.2, -4), [(760, 6, 12), (1190, 7, 10)]))
    for k in range(18):
        add(y, modes(r, 1900 if k % 2 else 1620, [1, 1.6, 2.6], [1, .6, .4], [.02, .015, .01], 0.13, 0.06, 0.006, 0.1), int(k / 18 * n), 0.55 if k % 6 else 0.9, wrap=True)
    add(y, squeak(r, 0.2, 520, 610, 0.5), int(0.8 * SR), 0.18, wrap=True)
    return norm(y)


@sound("grammophon_start", 1)
def _(r, i):
    """Brake off, needle into the groove."""
    y = seq(1.0, (0, SOUNDS["klack"]["fn"](r, 3), 0.5), (0.25, modes(r, 140, [1, 1.8, 3.1], [1, .6, .4], [.08, .06, .04], 1.6, 0.25), 0.7), (0.25, burst(r, 0.05, 700, 4200, 0.03), 0.6))
    n = secs(0.7)
    add(y, (crackle(n, r, 60, 900, 4200, 0.004) * 0.12 + 0.02 * bp(r.standard_normal(n), 700, 4000)) * np.minimum(1, np.arange(n) / 6000), int(0.28 * SR), 1.0)
    return norm(fade(y, 0, 0.2))


@sound("grammophon_musik", 1, loop=True, kbps=56)
def _(r, i):
    """Shellac record through a brass horn: the dance band was rendered by music.py."""
    x = read_audio(WORK / "wav" / "grammophon.wav", 1)
    n = len(x)
    turns = round(n / SR * 78 / 60)
    t = np.arange(n) / n
    # Off-centre pressing: wow once per turn.
    wow = 0.0009 * SR * (np.sin(TAU * turns * t) + 0.4 * np.sin(TAU * 2 * turns * t + 1))
    pos = (np.arange(n) + wow) % n
    i0 = pos.astype(int)
    fr = pos - i0
    x = x[i0] * (1 - fr) + x[(i0 + 1) % n] * fr
    x = x / np.sqrt(np.mean(x ** 2)) * 0.16
    x = np.tanh(2.2 * x) / 1.6
    horn = bumps(band_curve(290, 3400, 2.4), [(480, 4, 5), (820, 4, 6), (1350, 4, 5), (2150, 4, 6)])
    y = circ_filter(x, horn)
    y = y / np.sqrt(np.mean(y ** 2)) * 0.2
    scr = np.zeros(n)
    one = crackle(n // turns, r, 40, 1200, 6000, 0.003)
    for k in range(turns):
        add(scr, one, int(k * n / turns), r.uniform(0.7, 1), wrap=True)
    nz = 0.010 * shaped_noise(n, r, band_curve(900, 5500, 1.0)) * (1 + 0.3 * np.sin(TAU * turns * t))
    return norm(y + 0.012 * scr / (np.std(scr) + 1e-9) + 0.008 * crackle(n, r, 25, 900, 5000, 0.004) + nz)


# ================================================================== fire and air

@sound("ballon_platz", 4)
def _(r, i):
    """Pressure step, then the rubber whips back."""
    n = secs(0.5)
    t = np.arange(n) / SR
    w = secs(r.uniform(0.0011, 0.0016))
    y = np.zeros(n)
    y[:w] = np.linspace(1, -0.8, w)
    y[w:3 * w] = np.linspace(-0.8, 0, 2 * w)
    y = y * 1.4 + 1.0 * norm(bp(r.standard_normal(n), 500, 9000, 1)) * np.exp(-t / 0.008) + 0.7 * norm(bp(r.standard_normal(n), 300, 2600, 1)) * np.exp(-t / 0.024)
    y += 0.35 * np.sin(sweep(170 + 260 * np.exp(-t / 0.012))) * np.exp(-t / 0.022)
    for _ in range(3):
        add(y, burst(r, 0.012, 1500, 8000, 0.01), int(r.uniform(0.01, 0.06) * SR), r.uniform(0.1, 0.3))
    return norm(np.tanh(1.8 * y))


@sound("anzuenden", 3)
def _(r, i):
    """A flame catches: small whoof."""
    n = secs(0.6)
    x = np.arange(n) / n
    y = lp(r.standard_normal(n), 900, 1) * np.minimum(1, x / 0.12) * (1 - x) ** 2.5
    return norm(norm(y) + 0.25 * norm(bp(r.standard_normal(n), 1500, 6000, 1)) * np.exp(-x * 14) + 0.10 * norm(crackle(n, r, 60) * (1 - x) ** 2))


@sound("streichholz", 3)
def _(r, i):
    """Match over the striking surface, then the head flares up."""
    a = secs(0.16)
    x = np.arange(a) / a
    scratch = bp(r.standard_normal(a), 1700, 9500, 1) * (0.4 + 0.6 * np.abs(slow_noise(a, r, 160, False))) * np.sin(np.pi * x ** 0.7) ** 0.7
    n = secs(1.3)
    t = np.arange(n) / SR
    fl = norm(bp(r.standard_normal(n), 900, 9000, 1)) * np.minimum(1, t / 0.035) * (0.75 * np.exp(-t / 0.10) + 0.25 * np.exp(-t / 0.4))
    fl += 0.8 * norm(lp(r.standard_normal(n), 380, 1)) * np.minimum(1, t / 0.06) * np.exp(-t / 0.22)
    fl += 0.25 * norm(crackle(n, r, 130, 2000, 10000, 0.003)) * np.exp(-t / 0.3)
    return norm(seq(1.5, (0, norm(scratch), 0.8), (0.12, norm(fl), 1.0)))


@sound("ausblasen", 2)
def _(r, i):
    n = secs(0.45)
    x = np.arange(n) / n
    return norm(norm(bp(r.standard_normal(n), 250, 1900, 1)) * np.sin(np.pi * x ** 0.4) ** 2 + 0.12 * norm(crackle(n, r, 90, 3000, 9000, 0.002)) * (x > 0.3) * (1 - x))


@sound("flamme", 1, loop=True)
def _(r, i):
    """Small open flame: fluttering low air, rare crackle."""
    n = secs(5.0)
    fl = shaped_noise(n, r, band_curve(110, 750, 1.2, -4)) * (1 + 0.7 * slow_noise(n, r, 9)).clip(0)
    hi = shaped_noise(n, r, band_curve(1200, 5200, 1.2, -4)) * (0.5 + 0.5 * slow_noise(n, r, 6)).clip(0)
    return punch(circ_filter(fl, lambda q: 1 / (1 + (90 / q) ** 4)) + 0.30 * hi + 0.05 * crackle(n, r, 5, 1500, 7000, 0.004), 1.5)


@sound("lunte", 1, loop=True, kbps=56)
def _(r, i):
    """Burning fuse: dense hissing sparks that spit irregularly."""
    n = secs(3.0)
    gate = (0.75 + 0.45 * slow_noise(n, r, 11) + 0.25 * slow_noise(n, r, 40)).clip(0.05)
    hiss = shaped_noise(n, r, bumps(band_curve(1900, 10500, 1.4, -1), [(3400, 1.5, 4)])) * gate
    return punch(norm(hiss) + 0.8 * norm(crackle(n, r, 260, 2200, 11000, 0.0025) * gate), 2.5)


@sound("lunte_an", 2)
def _(r, i):
    n = secs(0.5)
    x = np.arange(n) / n
    return norm(norm(bp(r.standard_normal(n), 1600, 10000, 1)) * np.minimum(1, x / 0.05) * np.exp(-x * 5) + 0.6 * norm(crackle(n, r, 300, 2200, 11000, 0.003)) * np.exp(-x * 3.5))


@sound("eis_schmelz", 1, loop=True)
def _(r, i):
    """Ice under a flame: drips, tiny cracks, a trickle."""
    n = secs(4.0)
    drop = lambda q: bubble(q, q.uniform(700, 1900), 0.07, 1.4)
    crack = lambda q: modes(q, q.uniform(2600, 5200), [1, 1.6, 2.4], [1, .7, .4], [.014, .01, .007], 0.08, 0.05)
    hiss = shaped_noise(n, r, band_curve(2500, 8500, 1.2)) * (0.6 + 0.4 * slow_noise(n, r, 5)).clip(0)
    return norm(loop_mix(n, r, [(drop, 9, (0.15, 0.8)), (crack, 6, (0.08, 0.5))]) + 0.05 * hiss)


@sound("eis_knack", 3)
def _(r, i):
    y = np.zeros(secs(0.5))
    for k in range(6):
        c = modes(r, r.uniform(1500, 4200), [1, 1.5, 2.3, 3.6], [1, .8, .5, .3], [.03, .022, .016, .01], 0.09, 0.1)
        add(y, c, int(abs(r.normal(0, 0.05)) * SR), r.uniform(0.2, 1))
    add(y, modes(r, 240, [1, 1.7], [1, .5], [.05, .04], 0.8, 0.2), 0, 0.3)
    return norm(y)


@sound("eis_weg", 2)
def _(r, i):
    """The last piece slumps into its puddle."""
    n = secs(0.7)
    t = np.arange(n) / SR
    y = 0.6 * norm(bp(r.standard_normal(n), 350, 3200, 1)) * np.minimum(1, t / 0.01) * np.exp(-t / 0.05)
    for _ in range(16):
        add(y, bubble(r, r.uniform(350, 1700), 0.09, 1.1), int(abs(r.normal(0.03, 0.10)) * SR), r.uniform(0.15, 0.8))
    return norm(y)


@sound("kanone", 3, kbps=72)
def _(r, i):
    """Cast-iron table cannon: hard front, chest, the barrel rings for a moment."""
    y = boom(r, 1.7, 175, 44, 0.035, 0.75, 0.42, 1500, 0.8, 2.6)
    ring = modes(r, 610, [1, 1.62, 2.7, 4.1], [1, .7, .4, .2], [.35, .28, .2, .12], 0.3, 0.8)
    y[:len(ring)] += 0.10 * ring
    add(y, SOUNDS["wumm"]["fn"](r, 0), secs(0.06), 0.35)
    return norm(np.tanh(1.2 * y))


@sound("knallfrosch", 3, kbps=72)
def _(r, i):
    """Firecracker: dry, bright bang, paper shreds and two late sparks."""
    y = boom(r, 1.0, 300, 80, 0.012, 0.22, 0.20, 3200, 1.0, 3.0)
    for _ in range(9):
        add(y, burst(r, 0.02, 1500, 9000, 0.012), int(r.uniform(0.05, 0.55) * SR), r.uniform(0.02, 0.10))
    return norm(y)


@sound("rakete_start", 1, kbps=96)
def _(r, i):
    """Ignition, roar, lift-off through the dome. Stereo, 7.5 s."""
    dur = 7.5
    n = secs(dur)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    rise = np.clip(t / 0.5, 0, 1) ** 0.7
    dist = 1 / (1 + (np.maximum(0, t - 1.2) / 1.5) ** 2.2)
    for c in (0, 1):
        q = rng("rakete", c)
        nz = q.standard_normal(n)
        low = norm(lp(nz, 95)) * 1.2
        mid = norm(bp(nz, 90, 900, 1))
        high = norm(bp(q.standard_normal(n), 900, 7500, 1))
        flick = (1 + 0.45 * slow_noise(n, q, 26, False) + 0.25 * slow_noise(n, q, 90, False)).clip(0.05)
        # Climbing away: highs go first.
        out[:, c] = (0.7 * low * dist ** 0.6 + 1.3 * mid * flick * dist + 0.75 * high * flick * dist ** 1.8) * rise
        out[:, c] += 0.35 * norm(crackle(n, q, 220, 500, 5000, 0.006)) * dist ** 1.5 * rise
    ig = boom(rng("rakete", "zuendung"), 1.2, 140, 38, 0.05, 0.6, 0.4, 1200, 0.5, 2.0)
    out[:len(ig)] += ig[:, None] * 0.8
    whistle = sweep(1180 * (1 - 0.35 * np.clip((t - 1.0) / 5, 0, 1)))
    out += (0.035 * np.sin(whistle) * np.clip((t - 0.6) / 1.0, 0, 1) * dist * (1 + 0.5 * slow_noise(n, r, 12, False)))[:, None]
    return norm(fade(np.tanh(1.5 * norm(out)), 0.002, 1.5))


# ================================================================== interface: paper, brass, wood

def paper(r, dur, lo=900, hi=8000, dens=900) -> np.ndarray:
    n = secs(dur)
    x = np.arange(n) / n
    y = crackle(n, r, dens, lo, hi, 0.0025, 1.9) + 0.5 * shaped_noise(n, r, band_curve(lo, hi, 1.2, -2))
    return norm(y) * np.sin(np.pi * x ** 0.8) ** 1.3


@sound("ui_hover", 3)
def _(r, i):
    return norm(blend((1, modes(r, 1500 * r.uniform(0.96, 1.04), [1, 1.8, 2.9], [1, .4, .2], [.014, .01, .007], 0.9, 0.05)), (0.3, paper(r, 0.03))))


@sound("ui_klick", 3)
def _(r, i):
    """Pen tip on the desk."""
    return norm(seq(0.12, (0, modes(r, 760 * r.uniform(0.96, 1.04), [1, 1.7, 2.8, 4.4], [1, .7, .4, .2], [.028, .02, .014, .01], 0.35, 0.1), 1), (0.001, burst(r, 0.01, 2000, 8000, 0.006), 0.2)))


@sound("ui_greifen", 3)
def _(r, i):
    """Lifted off felt."""
    return norm(seq(0.22, (0, burst(r, 0.12, 350, 2600, 0.09, 0.02), 0.6), (0.035, modes(r, 540 * r.uniform(0.95, 1.05), [1, 1.6, 2.6], [1, .6, .3], [.03, .022, .015], 0.6, 0.1), 0.7)))


@sound("ui_einrasten", 4)
def _(r, i):
    """Set down on the table: wood on wood, small and definite."""
    return norm(seq(0.25, (0, modes(r, 205 * r.uniform(0.96, 1.04), [1, 1.66, 2.5, 3.9, 6.1], [1, .8, .6, .35, .2], [.08, .06, .045, .03, .02], 0.8, 0.2), 1), (0.011, modes(r, 930, [1, 1.7, 2.8], [1, .5, .3], [.02, .015, .01], 0.3, 0.08), 0.3)))


@sound("ui_raster", 4)
def _(r, i):
    """Moved by one grid cell: a notch."""
    return modes(r, 1120 * r.uniform(0.96, 1.04), [1, 1.72, 2.7], [1, .5, .3], [.018, .013, .009], 0.28, 0.05)


@sound("ui_drehen", 4)
def _(r, i):
    """Two teeth of a brass ratchet."""
    a = modes(r, 2050 * r.uniform(0.97, 1.03), [1, 1.55, 2.4, 3.6], [1, .8, .5, .3], [.028, .02, .014, .01], 0.13, 0.08)
    return norm(seq(0.16, (0, a, 0.6), (0.034, a, 1), (0.034, modes(r, 430, [1, 1.8], [1, .5], [.03, .02], 0.6, 0.1), 0.35)))


@sound("ui_ungueltig", 2)
def _(r, i):
    """Two dull knocks: no."""
    a = modes(r, 158, [1, 1.55, 2.4, 3.6], [1, .7, .35, .15], [.075, .055, .04, .03], 2.0, 0.2)
    b = modes(r, 141, [1, 1.55, 2.4, 3.6], [1, .7, .35, .15], [.085, .06, .04, .03], 2.0, 0.2)
    return norm(seq(0.36, (0, a, 0.9), (0.115, b, 1)))


@sound("ui_loeschen", 3)
def _(r, i):
    """Back into the parts box."""
    y = np.zeros(secs(0.45))
    for k in range(6):
        c = modes(r, r.uniform(320, 1500), [1, 1.7, 2.7, 4.1], [1, .6, .4, .2], [.04, .03, .02, .014], 0.4, 0.1)
        add(y, c, int((0.03 + 0.24 * r.random() ** 1.6) * SR), r.uniform(0.2, 0.8))
    add(y, modes(r, 182, [1, 1.7, 2.8], [1, .6, .3], [.09, .07, .05], 1.2, 0.25), secs(0.04), 0.9)
    return norm(y)


@sound("ui_start", 2, kbps=64)
def _(r, i):
    """A brass lever is thrown, a spring lets go and the wheels begin to turn."""
    lever = modes(r, 640, [1, 1.52, 2.3, 3.4, 5.2, 7.6], [1, .9, .7, .5, .3, .2], [.16, .13, .1, .07, .05, .03], 0.25, 0.4)
    body = modes(r, 104, [1, 1.6, 2.5, 3.9], [1, .8, .5, .3], [.16, .12, .09, .06], 1.6, 0.4)
    y = seq(1.3, (0, burst(r, 0.1, 600, 3800, 0.3, 0.05), 0.16), (0.085, lever, 0.7), (0.085, body, 0.9), (0.09, spring(r, 0.5, 150, 10, 0.3), 0.22))
    t, d = 0.17, 0.115
    while t < 1.0:
        add(y, modes(r, 1750 * r.uniform(0.97, 1.03), [1, 1.6, 2.5, 3.8], [1, .7, .5, .3], [.024, .018, .012, .008], 0.13, 0.06), int(t * SR), 0.34 * (1 - 0.6 * t))
        t += d
        d = max(0.036, d * 0.86)
    return norm(fade(y, 0, 0.25))


@sound("ui_zurueck", 2)
def _(r, i):
    """Winding back: a ratchet that slows, everything on its place."""
    y = np.zeros(secs(0.75))
    t, d = 0.0, 0.026
    while t < 0.46:
        add(y, modes(r, 1500 * (1 + 0.5 * t) * r.uniform(0.98, 1.02), [1, 1.6, 2.6, 4], [1, .7, .4, .2], [.02, .015, .01, .007], 0.15, 0.05), int(t * SR), 0.45 + 0.4 * t)
        t += d
        d *= 1.06
    add(y, modes(r, 215, [1, 1.7, 2.6, 4.1], [1, .8, .5, .3], [.08, .06, .045, .03], 0.8, 0.2), int(0.5 * SR), 1.0)
    return norm(y)


@sound("ui_stern", 3, kbps=72)
def _(r, i):
    """Star stamped into the diary: stamp plus a glockenspiel note (fifth, octave, tenth via variants)."""
    m = [84, 88, 91][i]
    g = ins.Bars("glocken", hard=0.45).note(m, 1.5, 0.7, r).mean(axis=1)
    c = ins.Bars("celesta", hard=0.4).note(m - 12, 1.5, 0.6, r).mean(axis=1)
    c = ins.with_body(np.column_stack([c, c]), ins.body_ir(*ins.MusicBox.body), 0.5).mean(axis=1)
    st = modes(r, 128, [1, 1.7, 2.7], [1, .6, .3], [.09, .07, .05], 1.8, 0.2)
    return norm(seq(2.2, (0, st, 0.55), (0.012, norm(g), 0.6), (0.012, norm(c), 0.45)))


@sound("ui_seite", 3)
def _(r, i):
    """Turning a page of heavy paper."""
    n = secs(0.5)
    x = np.arange(n) / n
    sw = whoosh(r, 0.5, 700, 2600, 0.7, 0.6)
    return norm(0.7 * sw + 0.5 * paper(r, 0.5, 1200, 7500, 500) * (0.3 + x) + 0.4 * pad(np.concatenate([np.zeros(secs(0.36)), burst(r, 0.1, 250, 2200, 0.05)]), n))


# Adele's steel nib on heavy paper; src/audio/speech.ts writes one of these per word. Lengths as in STROKES there.

def nib(r, dur: float) -> np.ndarray:
    """Quick handwriting: down strokes press, up strokes glide, the paper answers with its grain and the desk with a little wood."""
    n = secs(dur + 0.06)
    speed, press = np.zeros(n), np.zeros(n)
    ticks = np.zeros(n)
    t, down = 0.004, True
    while t < dur - 0.025:
        d = min(dur - t, r.uniform(0.040, 0.066) if down else r.uniform(0.032, 0.056))
        a, k = int(t * SR), secs(d)
        x = np.arange(k) / k
        speed[a:a + k] = np.sin(np.pi * x ** r.uniform(0.75, 1.1)) ** 1.1 * (r.uniform(0.6, 0.85) if down else r.uniform(0.8, 1.0))
        press[a:a + k] = (1.0 if down else 0.45) * r.uniform(0.75, 1.0)
        if down:
            ticks[a] += r.uniform(0.3, 1.0)
        # Now and then the nib leaves the paper between two letters.
        t += d + (r.uniform(0.012, 0.028) if not down and r.random() < 0.35 else 0)
        down = not down
    press = lp(press, 160, 1).clip(0)
    # Fibres: tiny catches of uneven strength, the more the faster the nib moves.
    grain = np.where(r.random(n) < 0.16 * speed, r.standard_normal(n) * r.pareto(3.0, n).clip(0, 6), 0)
    hiss = r.standard_normal(n) * 0.5
    src = np.tanh(0.9 * (grain + hiss)) * speed ** 1.2 * press
    lo, mid, hi = bp(src, 700, 1900, 1), bp(src, 1900, 4600, 1), bp(src, 4600, 10500, 1)
    y = 1.3 * lo * (1.25 - speed) + 1.0 * mid + 0.34 * hi * speed
    # The nib's own ring and the sheet on the desk.
    y = eq(y, ("peak", 2650 * r.uniform(0.93, 1.07), 3.5, 5.0), ("peak", 5200 * r.uniform(0.95, 1.05), 4, 3.0), ("peak", 1150, 2, 2.0))
    desk = lp(hp(np.convolve(ticks, damped([210, 340, 520], [1, .6, .35], [0.045, 0.035, 0.025], 0.06))[:n], 120), 900)
    return fade(punch(y, 1.8) + 0.07 * norm(desk) * (np.abs(ticks).max() > 0), 0.001, 0.02)


for _k, _d in enumerate((0.12, 0.2, 0.32, 0.5)):
    @sound(f"feder_{_k + 1}", 8, kbps=56)
    def _(r, i, d=_d):
        return nib(r, d * r.uniform(1.0, 1.12))


@sound("feder_punkt", 5)
def _(r, i):
    """Full stop: the nib taps the paper, a word of silence follows."""
    tap = blend((1, burst(r, 0.03, 900, 5200, 0.012)), (0.5, damped([230, 390, 610], [1, .6, .3], [0.05, 0.035, 0.02], 0.07, r)), (0.35, burst(r, 0.02, 4000, 9000, 0.006)))
    return norm(pad(tap, secs(0.09)))


@sound("ui_tipp", 2, kbps=64)
def _(r, i):
    """Pencil scribbles in the margin, then one soft music-box tooth."""
    y = np.zeros(secs(1.7))
    for k in range(5):
        n = secs(0.07)
        s = bp(r.standard_normal(n), 1300, 5200, 1) * (0.5 + 0.5 * np.abs(slow_noise(n, r, 120, False))) * np.sin(np.pi * np.arange(n) / n)
        add(y, norm(s), int((0.01 + 0.075 * k) * SR), r.uniform(0.18, 0.34))
    box = ins.MusicBox()
    # Two teeth, a third apart, with the wooden case underneath.
    for at, note, g in ((0.42, 81, 0.42), (0.50, 85 if i == 0 else 84, 0.5)):
        m = ins.with_body(box.note(note, 1, 0.95, r), ins.body_ir(*box.body), 0.6).mean(axis=1)
        add(y, norm(m), secs(at), g)
    return norm(fade(y, 0, 0.3))


# ================================================================== rendering

#: Most a sound may lose on the speakers of a tablet or laptop, in LU.
SMALL_LOSS = 3.0


def small_loss(y: np.ndarray) -> float:
    z = np.concatenate([y, np.zeros((SR // 4,) + y.shape[1:])])
    return momentary_max(z, 0.2) - momentary_max(hp(hp(z, 180), 180), 0.2)


def speak_up(y: np.ndarray) -> np.ndarray:
    """Thuds that live below 150 Hz get overtones: the ear adds the missing fundamental by itself, on large speakers it hardly changes."""
    if small_loss(y) <= SMALL_LOSS:
        return y
    low = lp(hp(y, 40), 170)
    u = low / (np.abs(low).max() + 1e-9)
    # Steep towards the bottom, otherwise the fundamental would grow along with its overtones.
    over = lp(hp(hp(np.tanh(3.5 * u) + 0.6 * np.abs(u) ** 1.5, 210), 210), 900)
    over *= np.abs(low).max() / (np.abs(over).max() + 1e-9)
    # Whatever the sound itself has in this range helps as well, and sounds more natural than anything computed.
    own = lp(hp(hp(y, 210), 210), 2500)
    best = y
    for g in np.geomspace(0.06, 1.2, 26):
        best = y + g * over + min(1.0, 1.5 * g) * own
        if small_loss(best) <= SMALL_LOSS:
            break
    return best


def render(name: str, i: int = 0) -> np.ndarray:
    s = SOUNDS[name]
    y = s["fn"](rng(name, i), i)
    y = np.asarray(y, float)
    if not s["loop"]:
        # Remove DC and rumble that would only cost headroom.
        y = hp(np.concatenate([np.zeros((64,) + y.shape[1:]), y]), 28)[64:]
        # Trim inaudible tails.
        m = np.abs(y).max(axis=1) if y.ndim == 2 else np.abs(y)
        k = np.nonzero(m > db(-66) * m.max())[0]
        y = fade(y[: min(len(y), k[-1] + 200)], 0, 0.012)
        if s["group"] != "hall":
            y = speak_up(y)
    else:
        y = y - y.mean(axis=0)
    return norm(y, 0.89)


def _job(a):
    import ambience, band2  # noqa: F401, E401  register their sounds in the worker
    name, i = a
    y = render(name, i)
    f = WORK / "sfx" / f"{name}-{i}.npy"
    f.parent.mkdir(parents=True, exist_ok=True)
    np.save(f, y.astype(np.float32))
    return name, i, len(y)


def main():
    from score import make_pool
    import ambience, band2  # noqa: F401, E401  register their sounds
    want = sys.argv[1:]
    jobs = [(n, i) for n, s in SOUNDS.items() for i in range(s["variants"]) if not want or any(n.startswith(w) for w in want)]
    with make_pool() as p:
        for n, i, k in p.map(_job, jobs, chunksize=4):
            if want:
                print(f"{n}-{i}: {k / SR:.2f} s")
    print(f"{len(jobs)} Klänge gerendert")


if __name__ == "__main__":
    import sfx  # the registry must be the one that ambience.py fills
    sfx.main()
