"""Sounds of the parts that came with the second volume (docs/BAND2.md). Registers itself in sfx.SOUNDS.

The game keeps them in memory only while one of their parts is on the table (src/audio/stock.ts)."""
from __future__ import annotations

import numpy as np
from scipy import signal

import instruments as ins
from dsp import SR, add, band_curve, bp, bumps, circ_filter, eq, fade, hp, hz, lp, norm, pad, rng, secs, shaped_noise, slow_noise, sweep
from sfx import SOUNDS, TAU, blend, bubble, burst, crackle, loop_mix, modes, punch, seq, sound, spring, squeak, whoosh


def etappe(nr: int, name: str, variants: int = 1, **kw):
    """Like sfx.sound. Every stage of the second volume has a pack of its own, so that a delivery only transfers what is new;
    `nr` = PartDef.etappe of the part."""
    return sound(name, variants, group=f"etappe-{nr:02d}", **kw)


def swept(x, f0, f1, q, blocks=0.004) -> np.ndarray:
    """Band of noise whose centre moves from f0 to f1 (arrays or numbers, one value per block)."""
    n, h = len(x), secs(blocks)
    k = n // h + 1
    cen = f0 * (f1 / f0) ** np.linspace(0, 1, k) if np.isscalar(f0) else f0
    out = np.zeros(n)
    z = np.zeros((1, 2))
    for i in range(k):
        a, b = i * h, min(n, (i + 1) * h)
        if a >= b:
            break
        c = min(cen[i], 0.4 * SR)
        s = signal.butter(1, [c / q, min(c * q, 0.45 * SR)], "bandpass", fs=SR, output="sos")
        out[a:b], z = signal.sosfilt(s, x[a:b], zi=z)
    return out


# ================================================================== weiche

@etappe(1, "weiche", 4)
def _(r, i):
    """The tongue of the switch flips over: a hinge pin, then hard wood with a brass edge against the rail. Dry, no ring."""
    q = r.uniform(0.96, 1.04)
    pin = modes(r, 1390 * q, [1, 1.61, 2.53, 3.9], [1, .7, .45, .2], [.022, .016, .011, .007], 0.18, 0.08)
    wood = modes(r, 338 * q, [1, 1.58, 2.37, 3.45, 5.1, 7.4], [1, .95, .7, .5, .3, .16], [.055, .045, .036, .026, .018, .012], 0.42, 0.16)
    edge = modes(r, 2240 * q, [1, 1.47, 2.31, 3.2], [1, .7, .4, .2], [.030, .022, .015, .010], 0.10, 0.09)
    d = r.uniform(0.030, 0.038)
    slide = burst(r, d, 900, 4200, 0.05, 0.012) * np.linspace(0.3, 1, secs(d))
    # It bounces once, hardly audible, but without it the blow sounds like a sample.
    b = d + r.uniform(0.019, 0.026)
    return norm(seq(0.24, (0, pin, 0.34), (0.002, slide, 0.10), (d, wood, 1.0), (d, edge, 0.38), (d, burst(r, 0.006, 2500, 9000, 0.004), 0.16), (b, wood, 0.17), (b, edge, 0.10)))


# ================================================================== blasebalg

@etappe(2, "balg_stoss", 3)
def _(r, i):
    """Bellows pressed shut: the leather folds, the air leaves through the brass nozzle, "pfff", and the boards meet."""
    n = secs(0.75)
    t = np.arange(n) / SR
    nz = r.standard_normal(n)
    # Pressure: up within 25 ms, holds while the boards travel, then runs empty.
    p = np.clip(t / 0.025, 0, 1) ** 1.4 * np.where(t < 0.13, 1, np.exp(-(t - 0.13) / 0.085))
    # The jet: its hiss sinks as the pressure falls, the nozzle and the bag colour it.
    c = 700 + 2300 * p[:: secs(0.004)] ** 0.7
    c = np.append(c, c[-1])
    jet = norm(swept(nz, c, None, 2.4)) * p ** 1.3
    jet = eq(jet, ("peak", 640, 2.2, 7), ("peak", 1750, 2.5, 5), ("lp", 8500))
    puff = norm(bp(r.standard_normal(n), 170, 620, 1)) * p ** 1.8 * (1 + 0.35 * slow_noise(n, r, 45, False)).clip(0.1)
    # The lip of the valve lets go at the start: that is the p of "pfff".
    lip = burst(r, 0.03, 260, 1500, 0.02)
    y = seq(0.75, (0, norm(jet), 0.85), (0, norm(puff), 0.62), (0, lip, 0.5))
    fold = np.zeros(n)
    for _ in range(9):
        add(fold, burst(r, 0.022, r.uniform(300, 700), r.uniform(1500, 3200), 0.014), int(r.uniform(0, 0.10) * SR), r.uniform(0.15, 0.6))
    add(y, fold, 0, 0.42)
    add(y, squeak(r, 0.11, 340, 250, 0.9, ((620, 3, 8), (1500, 4, 7))), secs(0.012), 0.10)
    boards = modes(r, 212 * r.uniform(0.95, 1.05), [1, 1.6, 2.5, 3.9], [1, .7, .4, .2], [.07, .055, .04, .025], 1.3, 0.2)
    add(y, boards, secs(0.128), 0.42)
    return norm(np.tanh(1.3 * norm(y)))


@etappe(2, "balg_atem", 1, loop=True)
def _(r, i):
    """Bellows drawing breath: air through the flap, leather unfolding in small jerks."""
    n = secs(2.4)
    air = shaped_noise(n, r, bumps(band_curve(320, 3200, 1.2, -4), [(560, 2.5, 7), (1240, 3, 6), (2300, 3, 3)])) * (1 + 0.3 * slow_noise(n, r, 7)).clip(0.1)
    fold = lambda q: burst(q, 0.03, q.uniform(280, 600), q.uniform(1300, 2800), 0.018, 0.002)
    return norm(norm(air) + 0.9 * loop_mix(n, r, [(fold, 14, (0.1, 0.5))]))


# ================================================================== giesskanne

@etappe(3, "kanne_kipp", 2)
def _(r, i):
    """The watering can tips: the belly of thin tin gives a dull knock, then the water runs forward inside and swashes back."""
    q = r.uniform(0.97, 1.03)
    tin = modes(r, 178 * q, [1, 1.52, 2.31, 3.4, 4.7, 6.3], [1, .8, .5, .28, .14, .06], [.17, .13, .10, .07, .05, .035], 0.9, 0.25)
    y = seq(0.95, (0, lp(SOUNDS["klack"]["fn"](r, i), 2600), 0.34), (0.006, tin, 0.62))
    n = secs(0.8)
    t = np.arange(n) / SR
    # Forward, a pause, a smaller one back: the weight of the water, not single bubbles.
    move = np.exp(-((t - 0.17) / 0.075) ** 2) + 0.45 * np.exp(-((t - 0.46) / 0.095) ** 2)
    swash = norm(bp(r.standard_normal(n), 170, 1150, 1)) * move * (1 + 0.35 * slow_noise(n, r, 22, False)).clip(0.3)
    for _ in range(34):
        at = r.normal(0.18, 0.055) if r.random() < 0.7 else r.normal(0.47, 0.07)
        add(swash, bubble(r, r.uniform(230, 820), 0.08, r.uniform(0.1, 0.5)), int(np.clip(at, 0.02, 0.68) * SR), r.uniform(0.06, 0.34))
    # The can around it.
    swash = eq(swash, ("peak", 270, 3, 6), ("peak", 415, 4, 4), ("peak", 830, 4, 3), ("high", 2500, -6))
    add(y, norm(swash), secs(0.05), 0.72)
    return fade(norm(y), 0, 0.12)


def drop(r, f, splash=0.5) -> np.ndarray:
    """A drop into a thin puddle on wood: mostly splash, a short dull bubble, a crown of droplets that fall back."""
    y = np.zeros(secs(0.22))
    add(y, burst(r, 0.022, 900, 5200, 0.012, 0.001), 0, splash)
    add(y, modes(r, r.uniform(210, 260), [1, 1.8, 2.9], [1, .5, .2], [.03, .02, .012], 0.8, 0.2), 0, 0.30)
    # Two that disturb each other: one alone rings like a button in a menu.
    for q, g in ((1, 0.32), (r.uniform(1.23, 1.41), 0.24)):
        add(y, bubble(r, f * q, 0.04, r.uniform(0, 0.1)), secs(r.uniform(0.004, 0.013)), g)
    for _ in range(r.integers(4, 8)):
        add(y, burst(r, 0.007, r.uniform(1500, 3000), r.uniform(5000, 8500), 0.004, 0.0006), secs(r.uniform(0.022, 0.12)), r.uniform(0.04, 0.17))
    return y


@etappe(3, "wasser_guss", 1, loop=True, kbps=56)
def _(r, i):
    """Water from a rose onto the table: a shower of fine streams, a patter of small drops. Nothing gurgles, the puddle is thin."""
    n = secs(3.0)
    hiss = shaped_noise(n, r, bumps(band_curve(1100, 8200, 1.0, -3), [(2900, 1.2, 3)])) * (1 + 0.13 * slow_noise(n, r, 5) + 0.12 * slow_noise(n, r, 30)).clip(0.4)
    fine = lambda q: bubble(q, q.uniform(1500, 4600), 0.018, q.uniform(0.02, 0.2))
    wood = lambda q: burst(q, 0.014, q.uniform(350, 600), q.uniform(1300, 2400), 0.009, 0.001)
    pat = lambda q: burst(q, 0.007, q.uniform(1200, 2600), q.uniform(5000, 9000), 0.004, 0.0006)
    w = loop_mix(n, r, [(fine, 190, (0.04, 0.24)), (wood, 60, (0.05, 0.28)), (pat, 430, (0.05, 0.36))])
    return norm(norm(w) + 0.62 * norm(hiss))


@etappe(3, "wasser_tropfen", 5)
def _(r, i):
    """Last drops from the spout into the puddle, no two alike, some of them double."""
    y = np.zeros(secs(0.34))
    add(y, drop(r, [620, 840, 700, 980, 560][i] * r.uniform(0.95, 1.05), [0.5, 0.6, 0.42, 0.55, 0.7][i]), 0)
    if i % 2:
        add(y, drop(r, r.uniform(900, 1300), 0.5), secs(r.uniform(0.07, 0.11)), 0.36)
    return fade(norm(lp(y, 7000)), 0, 0.05)


@etappe(3, "wasser_zisch", 3)
def _(r, i):
    """Water on a flame: the steam swells up quickly, but without a bang, and thins out, the wick spits a last time."""
    n = secs(1.3)
    t = np.arange(n) / SR
    env = np.sin(0.5 * np.pi * np.clip(t / 0.055, 0, 1)) ** 2 * (0.62 * np.exp(-t / 0.15) + 0.38 * np.exp(-t / 0.38))
    c = 3300 * np.exp(-np.arange(0, 1.31, 0.004) / 0.7) + 1200
    steam = lp(norm(swept(r.standard_normal(n), c, None, 2.0)), 7000, 2) + 0.25 * norm(bp(r.standard_normal(n), 420, 1700, 1)) * np.exp(-t / 0.16)
    steam = norm(steam) * env * (1 + 0.3 * slow_noise(n, r, 34, False)).clip(0.2)
    spit = norm(crackle(n, r, 110, 1500, 6500, 0.005)) * np.exp(-t / 0.26) * np.clip(t / 0.05, 0, 1)
    y = seq(1.35, (0, norm(steam), 1.0), (0, spit, 0.24), (0, lp(drop(r, 700, 0.4), 4000), 0.22))
    for _ in range(5):
        add(y, bubble(r, r.uniform(450, 1100), 0.06, 0.4), int(r.uniform(0.03, 0.26) * SR), r.uniform(0.05, 0.16))
    return fade(punch(y, 1.3), 0, 0.2)


# ================================================================== blume

@etappe(3, "blume_blatt", 1, loop=True)
def _(r, i):
    """Leaves unrolling: a soft, even brushing like silk over silk that comes in slow waves; now and then the stem gives a little."""
    n = secs(2.4)
    # Three brushes that never pause together, so that there is no hole.
    silk = sum(norm(shaped_noise(n, r, band_curve(lo, hi, 0.9, -5))) * (0.75 + 0.3 * slow_noise(n, r, rate)).clip(0.35)
               for lo, hi, rate in ((420, 1700, 1.6), (800, 2900, 2.4), (1500, 4300, 3.3)))
    leaf = lambda q: burst(q, 0.22, q.uniform(500, 1000), q.uniform(2000, 3600), 0.09, 0.05)
    stem = lambda q: modes(q, q.uniform(290, 480), [1, 1.7, 2.6], [1, .4, .15], [.03, .022, .014], 0.9, 0.05)
    return norm(norm(silk) * 0.6 + loop_mix(n, r, [(leaf, 9, (0.15, 0.45)), (stem, 3, (0.03, 0.09))]))


def ahh(n, r, midi, swell_s, fall_s) -> np.ndarray:
    """A small choir breathing "ah": several soft voices per note through the formants of an open vowel."""
    t = np.arange(n) / SR
    env = np.sin(0.5 * np.pi * np.clip(t / swell_s, 0, 1)) ** 1.6 * np.exp(-np.maximum(0, t - swell_s) / fall_s)
    out = np.zeros(n)
    for m, g in midi:
        for _ in range(3):
            f = hz(m) * 2 ** (r.normal(0, 5) / 1200) * (1 + 0.0045 * np.sin(TAU * r.uniform(4.6, 5.6) * t + r.uniform(0, TAU)) * np.clip(t / 0.7, 0, 1) + 0.0016 * slow_noise(n, r, 3, False))
            ph = sweep(f, r.uniform(0, TAU))
            for k in range(1, int(5200 / hz(m)) + 1):
                q = k * hz(m)
                vowel = sum(a * np.exp(-((q - c) / w) ** 2) for c, w, a in ((840, 190, 1.0), (1240, 210, 0.65), (2850, 380, 0.14), (3700, 420, 0.06))) + 0.10 / k
                out += g * vowel * k ** -0.35 * np.sin(k * ph)
    breath = norm(bp(r.standard_normal(n), 900, 4200, 1)) * 0.05
    return norm((norm(out) + breath) * env)


@etappe(3, "blume_auf", 1, kbps=80)
def _(r, i):
    """The flower opens: petal by petal a run of tiny bells climbs through a wide chord, underneath it an "ahh" swells and
    lets go, a last high bell stays like the drop on a petal. In G with the sixth and the ninth, the key of the kitchen."""
    dur = 3.4
    n = secs(dur)
    y = np.zeros(n)
    glass, soft = ins.Bars("glocken", hard=0.32), ins.Bars("celesta", hard=0.35)
    # Not quite even: petals do not count.
    run = [(0.00, 67, .42), (0.10, 71, .46), (0.19, 74, .50), (0.27, 76, .54), (0.345, 79, .60), (0.42, 81, .62), (0.50, 83, .68), (0.60, 86, .74), (0.74, 91, .82)]
    for at, m, v in run:
        a = soft.note(m, 1.4, v, r).mean(axis=1)
        b = glass.note(m + 12, 1.4, v * 0.8, r).mean(axis=1)
        add(y, a, secs(at), 0.62)
        add(y, b, secs(at + r.uniform(0.002, 0.008)), 0.24 if m < 90 else 0.13)
    for at, m, v in ((1.12, 98, .42), (1.52, 95, .30), (1.98, 98, .22)):
        add(y, glass.note(m, 1.2, v, r).mean(axis=1), secs(at), 0.26)
    voices = ahh(n, r, ((67, .8), (71, .8), (74, .9), (79, .7), (81, .35)), 0.80, 0.85)
    petals = np.zeros(n)
    for _ in range(26):
        at = 0.75 * r.beta(1.4, 1.6)
        add(petals, burst(r, 0.07, r.uniform(1300, 2400), r.uniform(5000, 8500), 0.05, 0.012), int(at * SR), r.uniform(0.15, 0.6))
    y = norm(y) + 0.50 * voices + 0.10 * norm(petals)
    return norm(fade(np.tanh(1.1 * norm(y)), 0, 0.7))


# ================================================================== kuckucksuhr

def pipe(r, f, dur) -> np.ndarray:
    """Small stopped wooden pipe blown by a paper bellows: odd harmonics, a breathy start, the pitch settles from below."""
    n = secs(dur + 0.05)
    t = np.arange(n) / SR
    p = np.clip(t / 0.028, 0, 1) ** 1.3 * np.clip((dur - t) / 0.045 + 1, 0, 1) ** 1.5
    g = f * (1 - 0.035 * np.exp(-t / 0.016) - 0.022 * np.clip((t - dur + 0.03) / 0.05, 0, 1)) * (1 + 0.0025 * slow_noise(n, r, 11, False))
    ph = sweep(g)
    tone = sum(a * np.sin(k * ph + c) * p ** e for k, a, c, e in ((1, 1, 0, 1), (2, .055, 1, 1.4), (3, .20, .4, 1.6), (5, .045, 2, 2.2)))
    nz = r.standard_normal(n)
    chiff = norm(bp(nz, 1.8 * f, 5.5 * f, 1)) * (np.exp(-t / 0.018) * 0.42 + 0.030) * p
    air = norm(bp(nz, f * 0.93, f * 1.07, 1)) * 0.05 * p
    return tone + chiff + air


@etappe(8, "kuckuck_ruf", 2, kbps=64)
def _(r, i):
    """Cuckoo: a falling third from two wooden pipes, the little bellows click, the case answers."""
    y = np.zeros(secs(0.86))
    # B and G, the third of the kitchen's key.
    add(y, pipe(r, hz(83) * r.uniform(0.997, 1.003), 0.17), secs(0.02), 1.0)
    add(y, pipe(r, hz(79) * r.uniform(0.997, 1.003), 0.27), secs(0.285), 0.95)
    for at in (0.0, 0.265):
        add(y, modes(r, 720, [1, 1.7, 2.9], [1, .5, .3], [.022, .016, .011], 0.35, 0.07), secs(at), 0.10)
        add(y, burst(r, 0.05, 300, 1300, 0.04, 0.008), secs(at + 0.005), 0.06)
    case = np.zeros(secs(0.12))
    for f, a, d in ((410, .5, .05), (690, 1, .045), (1130, .8, .035), (1690, .45, .025)):
        tt = np.arange(len(case)) / SR
        case += a * np.sin(TAU * f * tt + r.uniform(0, TAU)) * np.exp(-6.908 * tt / d)
    wet = signal.oaconvolve(y, case / np.sqrt(np.sum(case ** 2)))[: len(y)]
    return norm(fade(y + 0.16 * wet, 0, 0.06))


@etappe(8, "kuckuck_tuer", 2)
def _(r, i):
    """The little door flies open and the bird on its wire runs to the stop."""
    q = r.uniform(0.96, 1.04)
    door = modes(r, 830 * q, [1, 1.63, 2.6, 4.1], [1, .7, .4, .2], [.035, .027, .019, .012], 0.3, 0.12)
    stop = modes(r, 520 * q, [1, 1.7, 2.7, 4.2], [1, .7, .45, .2], [.05, .04, .028, .018], 0.35, 0.15)
    return norm(seq(0.3, (0, door, 0.9), (0.006, squeak(r, 0.07, 1250, 1600, 0.4), 0.08), (0.052, stop, 0.8), (0.054, spring(r, 0.2, 520, 5, 0.12), 0.16)))


@etappe(8, "kuckuck_auf", 1)
def _(r, i):
    """Wound up: the chain with its fir cone runs over the wheel, tooth by tooth."""
    y = np.zeros(secs(1.0))
    t, k = 0.0, 0
    while t < 0.72:
        a = modes(r, (1650 if k % 2 else 1900) * r.uniform(0.98, 1.02), [1, 1.58, 2.45, 3.7], [1, .7, .5, .25], [.022, .016, .011, .007], 0.14, 0.06)
        add(y, a, int(t * SR), 0.45 + 0.35 * r.random())
        for _ in range(2):
            add(y, modes(r, r.uniform(3200, 5600), [1, 1.5, 2.2], [1, .6, .4], [.03, .02, .014], 0.08, 0.05), int((t + r.uniform(0.004, 0.03)) * SR), r.uniform(0.04, 0.16))
        t += 0.052 * r.uniform(0.93, 1.07)
        k += 1
    add(y, modes(r, 390, [1, 1.7, 2.8], [1, .6, .3], [.06, .045, .03], 0.6, 0.2), secs(0.76), 0.8)
    return norm(y)


@etappe(8, "kuckuck_tick", 1, loop=True)
def _(r, i):
    """Small wooden movement: two beats a second, tick higher than tock, the pendulum rod answers."""
    n = secs(2.0)
    y = np.zeros(n)
    for k in range(4):
        hi = k % 2 == 0
        c = modes(r, 1860 if hi else 1490, [1, 1.52, 2.36, 3.5], [1, .8, .45, .25], [.024, .018, .012, .008], 0.13, 0.08, 0.004, 0.06)
        w = modes(r, 610 if hi else 520, [1, 1.74, 2.8], [1, .7, .4], [.045, .034, .024], 0.4, 0.1, 0.004, 0.06)
        add(y, c, int(k / 4 * n), 0.75, wrap=True)
        add(y, w, int(k / 4 * n) + 50, 0.75, wrap=True)
        add(y, c, int(k / 4 * n) + secs(0.024), 0.2, wrap=True)
    return norm(y)


# ================================================================== klappbruecke

@etappe(7, "bruecke_lauf", 1, loop=True, kbps=56)
def _(r, i):
    """Drawbridge on its way: chain links over an iron pulley, a heavy wooden hinge that groans."""
    n = secs(2.4)
    y = np.zeros(n)
    links = 34
    for k in range(links):
        at = int(k / links * n + r.normal(0, 90))
        for f, g in ((1180, .8), (2350, .6), (3900, .35)):
            add(y, modes(r, f * r.uniform(0.94, 1.06), [1, 1.51, 2.37], [1, .7, .4], [.045, .034, .024], 0.14, 0.09), at + int(r.uniform(0, 0.012) * SR), g * r.uniform(0.35, 0.8), wrap=True)
        add(y, modes(r, 310, [1, 1.8, 2.9], [1, .6, .3], [.04, .03, .02], 0.7, 0.09), at, 0.35, wrap=True)
    for k in range(5):
        f = r.uniform(125, 190)
        add(y, squeak(r, r.uniform(0.3, 0.44), f, f * r.uniform(0.8, 1.25), 1.0, ((430, 4, 10), (980, 4, 9), (2050, 4, 6))), int((k + r.uniform(0, 0.4)) / 5 * n), r.uniform(0.5, 0.9), wrap=True)
    return norm(y + 0.12 * shaped_noise(n, r, band_curve(200, 1800, 1.2, -4)))


@etappe(7, "bruecke_zu", 3)
def _(r, i):
    """The deck settles on its bearing: a dull, broad blow, the chain falls slack."""
    y = modes(r, 118 * r.uniform(0.96, 1.04), [1, 1.48, 2.15, 3.1, 4.4, 6.3], [1, .95, .8, .55, .35, .2], [.19, .16, .13, .10, .07, .045], 1.3, 0.55)
    for _ in range(11):
        add(y, modes(r, r.uniform(1500, 4100), [1, 1.5, 2.3], [1, .6, .3], [.05, .036, .024], 0.12, 0.1), int((0.02 + 0.22 * r.random() ** 1.5) * SR), r.uniform(0.04, 0.17))
    return punch(y, 1.4)


@etappe(7, "bruecke_auf", 2)
def _(r, i):
    """Upper stop: the deck leans against its frame."""
    y = modes(r, 176 * r.uniform(0.96, 1.04), [1, 1.55, 2.3, 3.5, 5.2], [1, .85, .6, .35, .2], [.11, .09, .07, .05, .03], 1.0, 0.35)
    for _ in range(6):
        add(y, modes(r, r.uniform(1700, 4300), [1, 1.5, 2.3], [1, .6, .3], [.04, .03, .02], 0.12, 0.08), int((0.01 + 0.12 * r.random()) * SR), r.uniform(0.04, 0.14))
    return norm(y)


# ================================================================== drehspiegel, hoerrohr, paternoster, relais

@etappe(4, "spiegel_dreh", 3)
def _(r, i):
    """A quarter turn on a brass plate: fine ratchet, quick in the middle, a soft click where it stops."""
    y = np.zeros(secs(0.62))
    teeth = 15
    for k in range(teeth):
        # The turn lasts 0.5 s and eases in and out.
        x = 0.5 - np.sin(np.arcsin(1 - 2 * (k + 0.5) / teeth) / 3)
        c = modes(r, (2860 + 60 * (k % 3)) * r.uniform(0.985, 1.015), [1, 1.48, 2.2, 3.3], [1, .7, .45, .2], [.016, .012, .009, .006], 0.08, 0.04)
        add(y, c, int(0.5 * x * SR), r.uniform(0.3, 0.5))
    y += 0.05 * norm(bp(r.standard_normal(len(y)), 1200, 6000, 1)) * np.sin(np.pi * np.clip(np.arange(len(y)) / secs(0.5), 0, 1)) ** 1.5
    stop = modes(r, 1120, [1, 1.6, 2.6, 4], [1, .7, .5, .25], [.04, .03, .02, .013], 0.2, 0.1)
    add(y, stop, secs(0.497), 0.9)
    add(y, modes(r, 360, [1, 1.8], [1, .5], [.045, .03], 0.6, 0.1), secs(0.497), 0.5)
    return norm(y)


@etappe(5, "trichter_summ", 1, loop=True)
def _(r, i):
    """Brass horn that hears a noise: the column of air inside sings along, very softly."""
    n = secs(2.5)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k, (f, a) in enumerate(((312, 1.0), (624, .55), (948, .5), (1272, .28), (1590, .14))):
        f = round(f * n / SR) * SR / n
        y += a * np.sin(TAU * f * t + r.uniform(0, TAU)) * (1 + 0.20 * slow_noise(n, r, 5 + k))
    reed = shaped_noise(n, r, lambda q: sum(np.exp(-((q - c) / 26) ** 2) for c in (312, 624, 948, 1272)))
    return norm(norm(y) + 0.35 * norm(reed) + 0.03 * shaped_noise(n, r, band_curve(900, 4000, 1.2)))


@etappe(6, "paternoster_lauf", 1, loop=True, kbps=56)
def _(r, i):
    """Lift for balls, one cabin per second: sprocket and chain in an even beat, and once a second a cabin knocks against
    the guide at the top."""
    n = secs(4.0)
    y = np.zeros(n)
    teeth = 24
    for k in range(teeth):
        at = int(k / teeth * n + r.normal(0, 60))
        add(y, modes(r, 930 * r.uniform(0.98, 1.02), [1, 1.57, 2.4, 3.6], [1, .8, .5, .3], [.035, .027, .018, .012], 0.25, 0.1), at, r.uniform(0.45, 0.6), wrap=True)
        for link in (0.014, 0.075):
            add(y, modes(r, r.uniform(2500, 3300), [1, 1.5, 2.3], [1, .6, .3], [.03, .02, .014], 0.1, 0.08), at + secs(link), r.uniform(0.12, 0.3), wrap=True)
        if k % 6 == 0:
            add(y, modes(r, 235 * r.uniform(0.97, 1.03), [1, 1.62, 2.55, 3.9], [1, .8, .5, .3], [.08, .06, .045, .03], 1.0, 0.2), at + secs(0.03), 1.0, wrap=True)
    rumble = shaped_noise(n, r, bumps(band_curve(130, 1100, 1.2, -4), [(260, 3, 7), (520, 3, 5)])) * (1 + 0.35 * np.sin(TAU * 4 * np.arange(n) / n))
    return norm(y + 0.30 * norm(rumble))


@etappe(9, "schaltkasten", 4)
def _(r, i):
    """The brass relay box: an armature the size of a thumbnail falls onto its core. One decided clack."""
    q = r.uniform(0.96, 1.04)
    a = modes(r, 1510 * q, [1, 1.55, 2.42, 3.6, 5.3], [1, .85, .6, .35, .2], [.045, .035, .026, .018, .011], 0.13, 0.16)
    box = modes(r, 415 * q, [1, 1.62, 2.5, 3.8], [1, .7, .45, .25], [.07, .055, .04, .026], 0.45, 0.18)
    return norm(seq(0.22, (0, a, 1), (0, box, 0.75), (0.010, a, 0.22)))
