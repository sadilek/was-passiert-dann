"""Room tone: a seamless stereo bed per world (no recognisable events, so that it never sounds looped) and single events
which the game scatters at random. Also the reverbs for the effects. Registers itself in sfx.SOUNDS."""
from __future__ import annotations

import numpy as np

from dsp import SR, add, band_curve, bp, bumps, circ_convolve, circ_filter, damped, db, eq, fade, hp, lp, make_room, norm, pad, pulse, resonate, rng, secs, shaped_noise, slow_noise, stereo, sweep
from sfx import SOUNDS, TAU, bell, bubble, burst, crackle, hum, loop_mix, modes, seq, sound, spring, squeak, whoosh
from songs import ROOMS

BED = 40.0


def bed(name):
    def deco(fn):
        # Nothing below 45 Hz: it would only eat headroom.
        return sound(f"bett_{name}", 1, loop=True, kbps=56, group="raum")(lambda r, i: circ_filter(fn(r, i), lambda f: 1 / (1 + (45 / f) ** 6)))
    return deco


def wide(n, r, curve, corr=0.35):
    a = shaped_noise(n, r, curve, 2)
    c = shaped_noise(n, r, curve)
    return a * np.sqrt(1 - corr) + c[:, None] * np.sqrt(corr)


def swell(n, r, rate, depth):
    return np.exp(depth * slow_noise(n, r, rate))


def far(y, seed, size=(40, 30, 14), rt=None, wet=0.8, cut=5000):
    """Pushes a sound outdoors or into the next room."""
    ir = make_room("fern/" + seed, rt or {125: 0.9, 1000: 1.1, 4000: 0.7, 8000: 0.3}, size, (6.0, 0.0), 12, er_db=-3, tail_db=-4, bright=cut)
    n = len(y) + secs(1.2)
    x = pad(lp(y, cut, 1), n)
    out = np.column_stack([x, x]) * (1 - wet * 0.6)
    from scipy.signal import oaconvolve
    for c in (0, 1):
        out[:, c] += wet * oaconvolve(x, ir[:, c])[:n]
    return norm(fade(out, 0, 0.3))


# ================================================================== beds

@bed("werkstatt")
def _(r, i):
    """Still room in the morning; leaves move behind the window."""
    n = secs(BED)
    leaves = wide(n, r, bumps(band_curve(700, 6500, 1.0, -3), [(2600, 1.2, 4)])) * (swell(n, r, 0.25, 0.55) * (1 + 0.25 * slow_noise(n, r, 6)))[:, None]
    tone = wide(n, r, band_curve(45, 420, 1.0, -7), 0.6)
    return leaves * 0.55 + tone * 0.6


@bed("dachboden")
def _(r, i):
    """Wind leans on the roof: broadband rush plus the moan of gaps between the tiles."""
    n = secs(BED)
    gust = swell(n, r, 0.16, 0.7)
    air = wide(n, r, band_curve(90, 1500, 1.0, -4)) * gust[:, None]
    moan = np.zeros((n, 2))
    t = np.arange(n) / SR
    for f, p in ((236, -0.5), (318, 0.4), (471, 0.1)):
        g = np.clip(slow_noise(n, r, 0.3) * 0.6 + 0.5 * np.log(gust), 0, 2)
        ph = sweep(f * (1 + 0.05 * slow_noise(n, r, 0.35)))
        # Narrow noise around a drifting pitch instead of a tone.
        nz = slow_noise(n, r, 14) * np.sin(ph) + slow_noise(n, r, 14) * np.cos(ph)
        moan += stereo(nz * g * (236 / f), p)
    rain = wide(n, r, band_curve(2200, 9000, 1.0, -2), 0.1) * swell(n, r, 0.1, 0.25)[:, None]
    # The moan drifts in phase, so the loop point needs a cross-fade of its own.
    y = air + 0.30 * moan + 0.10 * rain
    return crossloop(y, 1.5, r)


@bed("kueche")
def _(r, i):
    """Old refrigerator, and a kettle that keeps just below boiling."""
    n = secs(BED)
    fr = hum(n, [(50, 1), (100, .8), (150, .3), (200, .35), (300, .12), (350, .08)], r, 0.10)
    fr = fr + 0.5 * shaped_noise(n, r, bumps(band_curve(80, 900, 1.0, -5), [(210, 4, 6)]))
    ket = np.zeros(n)
    for _ in range(int(BED * 42)):
        add(ket, bubble(r, r.uniform(260, 1100), 0.05, 0.5), int(r.integers(0, n)), r.uniform(0.05, 0.5) ** 1.5, wrap=True)
    ket = ket * swell(n, r, 0.4, 0.4)
    hiss = shaped_noise(n, r, bumps(band_curve(1800, 8000, 1.1, -2), [(3300, 3, 5)])) * swell(n, r, 0.6, 0.35)
    tone = wide(n, r, band_curve(60, 2500, 0.8, -6), 0.4)
    return stereo(fr / np.std(fr), -0.45) * 0.55 + stereo(ket / np.std(ket) * 0.35 + 0.14 * hiss, 0.4) + 0.30 * tone


@bed("labor")
def _(r, i):
    """Transformers, ventilation shaft, glassware bubbling over small flames."""
    n = secs(BED)
    a = hum(n, [(50, .7), (100, 1), (150, .3), (200, .45), (300, .25), (400, .12), (600, .05)], r, 0.06)
    b = hum(n, [(100.4, 1), (200.8, .5), (301.2, .3)], r, 0.06)
    vent = wide(n, r, bumps(band_curve(60, 900, 1.0, -5), [(145, 3, 5), (390, 3, 4)])) * swell(n, r, 0.12, 0.12)[:, None]
    bub = np.zeros((n, 2))
    for f0, pan, rate in ((520, -0.7, 9), (840, 0.65, 13), (1500, 0.15, 6)):
        y = np.zeros(n)
        k = 0
        while k < n:
            for _ in range(int(r.integers(2, 6))):
                add(y, bubble(r, f0 * r.uniform(0.8, 1.35), 0.08, 1.0), k + int(r.integers(0, secs(0.14))), r.uniform(0.2, 1), wrap=True)
            k += int(r.exponential(1 / rate * 3.5) * SR) + secs(0.05)
        bub += stereo(y / (np.std(y) + 1e-9), pan)
    spark = 0.03 * shaped_noise(n, r, band_curve(4000, 11000, 1.2), 2) * np.clip(slow_noise(n, r, 3), 0, 3)[:, None]
    return stereo(a / np.std(a), -0.35) * 0.42 + stereo(b / np.std(b), 0.45) * 0.26 + 0.55 * vent + 0.16 * bub + spark


@bed("sternwarte")
def _(r, i):
    """Night air through the open dome, a meadow of crickets far below."""
    n = secs(BED)
    air = wide(n, r, band_curve(70, 700, 1.0, -5), 0.3) * swell(n, r, 0.12, 0.4)[:, None]
    out = 0.6 * air
    t = np.arange(n) / SR
    for k in range(13):
        f = r.uniform(3900, 5200)
        rate = round(r.uniform(1.6, 2.6) * BED) / BED
        ph = (t * rate + r.random()) % 1
        # Three to four syllables per chirp.
        syl = r.integers(3, 5)
        p = ph * rate ** -1 * 34
        e = np.where(p < syl, np.sin(np.pi * (p % 1)) ** 2, 0)
        fc = round(f * BED) / BED
        out += stereo(e * np.sin(TAU * fc * t) * swell(n, r, 0.08, 0.5), r.uniform(-0.95, 0.95)) * r.uniform(0.05, 0.19)
    trill = np.zeros(n)
    for f in (6150, 6420):
        fc = round(f * BED) / BED
        trill += np.sin(TAU * fc * t) * (0.5 + 0.5 * np.sin(TAU * round(47 * BED) / BED * t)) * swell(n, r, 0.1, 0.4)
    return out + stereo(trill, 0.6) * 0.045 + 0.10 * wide(n, r, band_curve(900, 6000, 0.8, -4))


def crossloop(y, sec, r):
    """Folds the start over the end with constant power (for material that is noise-like but not periodic)."""
    m = secs(sec)
    head, tail = y[:m].copy(), y[-m:].copy()
    x = np.linspace(0, np.pi / 2, m)[:, None]
    z = y[:-m].copy()
    z[:m] = head * np.sin(x) + tail * np.cos(x)
    return z


# ================================================================== single events

def ev(name, variants, kbps=48):
    return sound(name, variants, kbps=kbps, group="raum")


def tone_line(r, dur, pts, harm=((1, 1.0), (2, 0.10), (3, 0.03)), am=None):
    """Whistled bird syllable along (time, Hz, level) points."""
    n = secs(dur)
    x = np.arange(n) / SR
    f = np.exp(np.interp(x, [p[0] for p in pts], [np.log(p[1]) for p in pts]))
    a = np.interp(x, [p[0] for p in pts], [p[2] for p in pts])
    k = np.hanning(secs(0.006) + 2)
    a = np.convolve(a, k / k.sum(), "same")
    ph = sweep(f)
    y = sum(g * np.sin(h * ph) for h, g in harm) * a
    return y if am is None else y * (1 - am[1] * (0.5 + 0.5 * np.sin(TAU * am[0] * x)))


@ev("vogel_amsel", 5)
def _(r, i):
    """Blackbird: fluted, slow phrases, each ending in a high twitter."""
    y = np.zeros(secs(2.6))
    t = 0.02
    base = r.uniform(1750, 2300)
    for _ in range(int(r.integers(4, 7))):
        d = r.uniform(0.10, 0.24)
        a, b, c = base * 2 ** (r.uniform(-5, 7, 3) / 12)
        add(y, tone_line(r, d, [(0, a, 0), (0.02, a, .8), (d * 0.5, b, 1), (d - 0.02, c, .7), (d, c, 0)]), int(t * SR), r.uniform(0.6, 1))
        t += d + r.uniform(0.02, 0.08)
    for _ in range(int(r.integers(4, 9))):
        d = r.uniform(0.02, 0.05)
        f = r.uniform(4200, 7200)
        add(y, tone_line(r, d, [(0, f, 0), (0.005, f * 1.1, 1), (d, f * r.uniform(0.7, 1.3), 0)]), int(t * SR), r.uniform(0.12, 0.35))
        t += d + r.uniform(0.005, 0.03)
    return far(y, f"amsel{i}")


@ev("vogel_meise", 3)
def _(r, i):
    """Great tit: tea-cher, tea-cher."""
    y = np.zeros(secs(2.2))
    hi, lo = r.uniform(5300, 6000), r.uniform(3700, 4200)
    for k in range(int(r.integers(4, 7))):
        t = 0.02 + k * 0.31
        add(y, tone_line(r, 0.10, [(0, hi, 0), (0.012, hi, 1), (0.085, hi * 0.985, .8), (0.10, hi * 0.97, 0)]), int(t * SR), 0.9)
        add(y, tone_line(r, 0.13, [(0, lo, 0), (0.015, lo, 1), (0.11, lo * 0.98, .8), (0.13, lo * 0.96, 0)]), int((t + 0.125) * SR), 1)
    return far(y, f"meise{i}")


@ev("vogel_spatz", 4)
def _(r, i):
    """House sparrows quarrelling in the gutter."""
    y = np.zeros(secs(1.8))
    t = 0.02
    while t < 1.4:
        d = r.uniform(0.07, 0.13)
        f = r.uniform(2900, 3900)
        am = (r.uniform(95, 180), 0.5)
        add(y, tone_line(r, d, [(0, f * 0.8, 0), (d * 0.3, f * 1.25, 1), (d * 0.7, f, .9), (d, f * 0.7, 0)], ((1, 1), (2, .45), (3, .22), (4, .1)), am), int(t * SR), r.uniform(0.4, 1))
        t += d + r.uniform(0.05, 0.3)
    return far(y, f"spatz{i}")


@ev("vogel_taube", 2)
def _(r, i):
    """Wood pigeon: hoo-HOO-hoo, hoo-hoo."""
    y = np.zeros(secs(3.0))
    t = 0.05
    for d, f, g in ((.22, 470, .6), (.52, 520, 1), (.44, 480, .85), (.20, 455, .6), (.36, 465, .7)):
        f *= 1 + 0.03 * i
        n = secs(d)
        s = tone_line(r, d, [(0, f * 0.94, 0), (0.05, f, 1), (d * 0.7, f * 0.985, .9), (d, f * 0.95, 0)], ((1, 1), (2, .16), (3, .05)))
        s += 0.10 * bp(r.standard_normal(n), 380, 800, 1) * np.sin(np.pi * np.arange(n) / n)
        add(y, s, int(t * SR), g)
        t += d + 0.07
    return far(y, f"taube{i}", cut=2500)


@ev("holz_knack", 4)
def _(r, i):
    """Timber settling somewhere in the walls."""
    y = np.zeros(secs(0.6))
    for k in range(int(r.integers(1, 4))):
        add(y, modes(r, r.uniform(240, 520), [1, 1.6, 2.6, 4.0, 6.1], [1, .8, .6, .4, .2], [.09, .07, .05, .035, .02], 0.3, 0.25), int((0.01 + abs(r.normal(0, 0.09))) * SR), r.uniform(0.3, 1))
    return far(y, f"knack{i}", (9, 7, 3), {125: 0.7, 1000: 0.6, 8000: 0.3}, 0.7, 4200)


@ev("uhr_tick", 2)
def _(r, i):
    """Pendulum clock on the wall."""
    f = 1420 if i == 0 else 1180
    y = seq(0.3, (0, modes(r, f, [1, 1.6, 2.5, 3.9], [1, .8, .5, .3], [.035, .026, .018, .012], 0.18, 0.12), 0.8), (0.001, modes(r, 310 if i == 0 else 270, [1, 1.7, 2.9], [1, .7, .4], [.09, .06, .04], 0.8, 0.25), 0.7))
    return norm(y)


@ev("tropfen", 5)
def _(r, i):
    """A drop in the zinc gutter, or in the enamel sink."""
    f = r.uniform(650, 1350)
    y = seq(0.5, (0, bubble(r, f, 0.12, 0.9), 1.0), (r.uniform(0.02, 0.05), bubble(r, f * 1.4, 0.08, 1.0), 0.35), (0, modes(r, 1650 * r.uniform(0.8, 1.3), [1, 1.5, 2.3], [1, .6, .4], [.12, .09, .05], 0.25, 0.3), 0.22))
    return far(y, f"tropfen{i}", (5, 4, 3), {125: 0.5, 1000: 0.7, 8000: 0.4}, 0.55, 7000)


@ev("balken", 4)
def _(r, i):
    f = r.uniform(85, 150)
    return far(squeak(r, r.uniform(0.6, 1.3), f, f * r.uniform(0.7, 1.4), 1.2, ((330, 4, 10), (720, 4, 8), (1500, 5, 6))), f"balken{i}", (10, 6, 4), {125: 1.0, 1000: 0.9, 8000: 0.4}, 0.7, 3200)


@ev("fensterladen", 2)
def _(r, i):
    a = modes(r, 135, [1, 1.7, 2.6, 4.1, 6.5], [1, .8, .5, .3, .15], [.16, .12, .08, .05, .03], 1.0, 0.4)
    return far(seq(1.3, (0, a, 1), (r.uniform(0.25, 0.5), a, 0.5), (0.78, a, 0.25)), f"laden{i}", cut=2600)


@ev("kessel", 3)
def _(r, i):
    """Lid of the kettle lifts for a moment."""
    y = np.zeros(secs(0.9))
    t = 0.02
    for k in range(int(r.integers(3, 8))):
        add(y, modes(r, 1240 * r.uniform(0.97, 1.03), [1, 1.55, 2.4, 3.6, 5.1], [1, .8, .6, .4, .2], [.10, .08, .06, .04, .03], 0.2, 0.2), int(t * SR), r.uniform(0.3, 1))
        t += r.uniform(0.05, 0.12)
    n = len(y)
    y += 0.25 * norm(bp(r.standard_normal(n), 2500, 9000, 1)) * np.sin(np.pi * np.arange(n) / n) ** 2
    return far(y, f"kessel{i}", (6, 5, 3), {125: 0.7, 1000: 0.8, 8000: 0.5}, 0.45, 6500)


@ev("geschirr", 3)
def _(r, i):
    """A cup shifts on its hook."""
    f = r.uniform(1700, 2700)
    y = seq(0.8, (0, bell(r, f, [1, 1.62, 2.43, 3.7], [1, .6, .5, .2], [.35, .28, .2, .12], 0.001, 0.6, 0.2), 1), (r.uniform(0.09, 0.2), bell(r, f * 1.01, [1, 1.62, 2.43, 3.7], [1, .6, .5, .2], [.3, .25, .2, .1], 0.001, 0.5, 0.2), 0.4))
    return far(y, f"geschirr{i}", (6, 5, 3), {125: 0.7, 1000: 0.9, 8000: 0.5}, 0.5, 7500)


@ev("blubbern", 4)
def _(r, i):
    """A retort burps."""
    y = np.zeros(secs(1.0))
    f = r.uniform(240, 520)
    for k in range(int(r.integers(4, 11))):
        add(y, bubble(r, f * r.uniform(0.8, 1.7), 0.14, 0.7), int((0.01 + abs(r.normal(0, 0.24))) * SR), r.uniform(0.3, 1))
    return far(y, f"blubb{i}", (9, 7, 4), {125: 1.3, 1000: 1.5, 8000: 0.7}, 0.6, 5000)


@ev("dampfstoss", 2)
def _(r, i):
    n = secs(0.9)
    x = np.arange(n) / n
    y = bp(r.standard_normal(n), 1700, 9000, 1) * np.minimum(1, x / 0.06) * (1 - x) ** 2
    return far(norm(y), f"dampf{i}", (9, 7, 4), {125: 1.3, 1000: 1.5, 8000: 0.7}, 0.6, 7000)


@ev("lichtbogen", 3)
def _(r, i):
    """A spark climbs between two electrodes."""
    n = secs(r.uniform(0.4, 0.9))
    t = np.arange(n) / SR
    y = (np.maximum(0, np.sin(TAU * 100 * t)) ** 3 * r.standard_normal(n) + 0.4 * crackle(n, r, 500, 2000, 11000, 0.002)) * (0.6 + 0.4 * np.abs(slow_noise(n, r, 24, False)))
    y = eq(norm(y), ("hp", 700), ("peak", 3000, 1, 5)) * np.minimum(1, t / 0.01)
    return far(norm(fade(y, 0, 0.05)), f"bogen{i}", (9, 7, 4), {125: 1.3, 1000: 1.5, 8000: 0.7}, 0.5, 8000)


@ev("getriebe", 3)
def _(r, i):
    """The telescope follows the sky: a worm gear moves on by a few teeth."""
    y = np.zeros(secs(1.6))
    t = 0.02
    for k in range(int(r.integers(5, 10))):
        add(y, modes(r, 610 * r.uniform(0.97, 1.03), [1, 1.55, 2.4, 3.7, 5.5], [1, .9, .6, .4, .2], [.11, .09, .06, .04, .03], 0.4, 0.2), int(t * SR), r.uniform(0.6, 1))
        add(y, modes(r, 128, [1, 1.7], [1, .5], [.14, .1], 2.0, 0.25), int(t * SR), 0.7)
        t += 0.155 * r.uniform(0.97, 1.03)
    return far(y, f"getriebe{i}", (13, 13, 9), {125: 2.0, 1000: 2.2, 8000: 0.9}, 0.75, 4200)


@ev("eule", 3)
def _(r, i):
    """Tawny owl: a long call, a pause, a quavering answer."""
    y = np.zeros(secs(3.6))
    f = r.uniform(760, 860)
    h = ((1, 1), (2, .07), (3, .04))
    add(y, tone_line(r, 0.75, [(0, f * 0.9, 0), (0.12, f * 1.04, .9), (0.5, f, 1), (0.75, f * 0.88, 0)], h), secs(0.02), 0.8)
    add(y, tone_line(r, 0.14, [(0, f, 0), (0.05, f, .7), (0.14, f * 0.95, 0)], h), secs(1.45), 0.6)
    d = 1.5
    q = tone_line(r, d, [(0, f * 0.96, 0), (0.1, f * 1.03, .8), (0.9, f * 1.02, 1), (d, f * 0.86, 0)], h)
    n = len(q)
    x = np.arange(n) / SR
    q *= 1 - 0.55 * (0.5 + 0.5 * np.sin(TAU * 13 * x)) * np.clip(1 - x / 0.9, 0, 1)
    add(y, q, secs(1.72), 1)
    return far(y, f"eule{i}", (60, 50, 20), {125: 1.6, 1000: 1.9, 4000: 0.9, 8000: 0.4}, 0.9, 3000)


@ev("grille", 3)
def _(r, i):
    """One cricket sits closer than the others."""
    y = np.zeros(secs(2.4))
    f = r.uniform(4300, 4900)
    t = 0.02
    while t < 2.0:
        for k in range(int(r.integers(3, 5))):
            add(y, tone_line(r, 0.022, [(0, f, 0), (0.009, f, 1), (0.022, f * 0.985, 0)], ((1, 1), (2, .12))), int(t * SR), r.uniform(0.85, 1))
            t += 0.031
        t += r.uniform(0.30, 0.36)
    return far(y, f"grille{i}", wet=0.45, cut=9000)


# ================================================================== reverbs for the effects

for _w, _ro in ROOMS.items():
    if _w == "saal":
        continue

    @sound(f"hall_{_w}", 1, kbps=96, group="hall")
    def _(r, i, w=_w, ro=_ro):
        ir = make_room(f"spiel/{w}", ro["rt"], ro["size"], (1.6, 0.0), ro["pre"] * 0.6, er_db=-1.5, tail_db=-2.5, bright=ro["bright"] * 1.3)
        return ir / np.sqrt(np.sum(ir ** 2) / 2) * 0.25
