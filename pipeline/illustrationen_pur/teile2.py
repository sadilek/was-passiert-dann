"""Families C and D and the household: current, light, fire, air, breakfast."""
import math

import numpy as np

from geo import (A, Curve, Mesh, align, along, arc, ball, box, cap, capsule, cyl, extrude, flat, grid, join, lathe, move, norm, on, paint, rings, rot, runs, sheet, smin,
                 spline, surface, sweep, tube)
from teile import board, circle, domino, grain, line, rope, schraube_quer, screw, spot, schluessel_fluegel


# ---------------------------------------------------------------- C: current and light

def ventilator(dreh=20, H=0.17, R=0.105):
    """Table fan blowing towards +X. Wires are single pen lines."""
    fuss = lathe([(0, 0), (0.070, 0), arc(0.066, 0.006, 0.006, -45, 80, 6), [(0.066, 0.012), (0.050, 0.020), (0.026, 0.026), (0.014, 0.038)], (0.0125, 0.045), (0.0125, H - 0.03), (0, H - 0.03)], 72, "petrol")
    fuss.curves += [circle((0, 0, 0.0125), (0, 0, 1), 0.0645, 60, off=0)]
    motor = move(lathe([(0, -0.052), [(0, -0.052), (0.016, -0.050), (0.026, -0.042), (0.030, -0.028)], (0.030, 0.0), (0.024, 0.004), (0, 0.004)], 60, "petrol"), (0, 0, H), align((1, 0, 0)))
    for a in range(0, 360, 30):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        motor[0].curves.append(line([(x, 0.0302 * c, H + 0.0302 * s) for x in np.linspace(-0.024, -0.008, 4)], (0, c, s)))
    g = [fuss, *motor]
    x0 = 0.026
    nabe = move(lathe([(0, 0), (0.015, 0), (0.015, 0.012), [(0.015, 0.012), (0.011, 0.020), (0, 0.022)]], 40, "messing", w=0.9), (x0 - 0.008, 0, H), align((1, 0, 0)))
    g += nabe
    for k in range(4):
        a0 = math.radians(dreh + 90 * k)
        def f(u, v):
            r = 0.012 + (R * 0.86 - 0.012) * u
            half = 0.10 + 0.52 * np.sin(np.clip(u * 1.05, 0, 1) * np.pi * 0.62) ** 1.1 * np.where(u > 0.86, np.sqrt(np.clip(1 - ((u - 0.86) / 0.14) ** 2, 0, 1)), 1)
            w = a0 + (v - 0.5) * 2 * half
            x = x0 + (v - 0.5) * 0.036 * (0.4 + 0.6 * u)
            return x, r * np.cos(w), H + r * np.sin(w)
        g.append(sheet(f, 26, 14, "messing", w=0.95))
    # cage
    rng = np.random.default_rng(2)
    wires = []
    def ring(x, r, w):
        a = np.linspace(0, 2 * np.pi, 80)
        wires.append(line(np.stack([np.full(80, x), r * np.cos(a), H + r * np.sin(a)], 1), w=w, closed=True))
    xf, xb = x0 + 0.030, x0 - 0.022
    g += [tube(np.stack([np.full(64, x0 + 0.004), R * np.cos(a := np.linspace(0, 2 * np.pi, 65)[:-1]), H + R * np.sin(a)], 1), 0.0028, 10, closed=True, mat="chrom", w=0.8)]
    ring(xf, R * 0.28, 1.0), ring(xf - 0.003, R * 0.62, 0.9), ring(xb, R * 0.55, 0.7)
    n = 22
    for i in range(n):
        a = 2 * np.pi * i / n
        q = np.linspace(0, 1, 14)
        r = R * (0.10 + 0.90 * q)
        for s, xx, w, on_ in ((1, xf, 1.0, True), (-1, xb, 0.7, i % 2 == 0)):
            if not on_:
                continue
            x = x0 + 0.004 + (xx - x0 - 0.004) * np.sqrt(1 - q ** 2.6)
            tw = a + (0.30 * (1 - q) if s > 0 else 0)
            wires.append(line(np.stack([x, r * np.cos(tw), H + r * np.sin(tw)], 1), w=w))
    schild = move(lathe([(0, 0), (R * 0.115, 0), (R * 0.115, 0.002), [(R * 0.115, 0.002), (R * 0.07, 0.005), (0, 0.006)]], 36, "rot", w=0.9), (xf, 0, H), align((1, 0, 0)))
    schild[0].curves += wires
    return g + schild


def kabel(pts, r=0.0042, mat="rot", every=0.012):
    """Cloth-covered cable lying on the table, through (x, y) points."""
    p = A([(q[0], q[1], r if len(q) < 3 else q[2]) for q in pts])
    P = spline(p, 16)
    m = rope(P, r, mat, every=every, w=0.85)
    m._r = r
    return m


def ziel(at, n, r=0.03, up=None):
    """Enamel sign of a trigger: one dark red ring; returned as a thin ring mesh."""
    m = lathe([(r * 0.62, 0), (r, 0), (r, 0.0006), (r * 0.62, 0.0006), (r * 0.62, 0)], 48, "rot", w=0.6)
    return move(m, at, align(n))


def schalter(winkel=20):
    """Knife switch: enamel push plate (towards −X), copper blades, jaws. +X = pushing direction."""
    g = [board(0.150, 0.092, 0.012, (0, 0, 0), "nussbaum", 5)]
    dose = box(0.052, 0.074, 0.030, (0.042, 0, 0.012), "dunkel")
    g.append(dose)
    for y in (-0.017, 0.017):
        g += [box(0.022, 0.0028, 0.018, (0.040, y + k * 0.0042, 0.042), "kupfer", w=0.8) for k in (-1, 1)]
    g += [cyl(0.004, 0.078, (-0.022, -0.039, 0.024), "messing", (0, 1, 0), 20, w=0.8)] + [box(0.012, 0.006, 0.022, (-0.022, y, 0.012), "messing", w=0.8) for y in (-0.036, 0.036)]
    # tilting plate
    sec = [arc(0.034, 0.008, 0.006, -90, 0, 5), arc(0.034, 0.092, 0.006, 0, 90, 5), arc(-0.034, 0.092, 0.006, 90, 180, 5), arc(-0.034, 0.008, 0.006, 180, 270, 5)]
    pl = extrude(sec, 0.005, mat="creme")           # x/y → becomes y/z
    pl = move(pl, (0.0025, 0, 0), A([[0, 0, -1], [1, 0, 0], [0, 1, 0]]))
    p = [*pl, *ziel((-0.0032, 0, 0.055), (-1, 0, 0), 0.026), spot((-0.0031, 0, 0.055), (-1, 0, 0), 0.007)]
    pl[0].curves.append(p.pop())
    p += [cyl(0.0085, 0.084, (0.0, -0.042, 0.108), "nussbaum", (0, 1, 0), 28, w=0.9), ball(0.0085, (0, -0.043, 0.108), "messing", w=0.7), ball(0.0085, (0, 0.043, 0.108), "messing", w=0.7)]
    for y in (-0.017, 0.017):
        bl = extrude([(0.004, 0.0), (0.016, 0.0), (0.022, 0.050), (0.040, 0.058), (0.040, 0.070), (0.004, 0.078)], 0.003, mat="kupfer", w=0.9)
        p += move(bl, (0, y + 0.0015, 0), rot(90, 0, 0))
    g += move(p, (-0.022, 0, 0.024), rot(0, -winkel, 0))
    return g


def toaster():
    """Chrome body along X, bakelite cheeks; slots along X. Two slices half out."""
    def form(b, h, z0, r):
        return [(-b, z0), (b, z0), (b, h - r), *[arc(b - r, h - r, r, 0, 90, 7)], *[arc(-b + r, h - r, r, 90, 180, 7)]]
    L, b, h = 0.21, 0.062, 0.145
    g = [sweep(form(b, h, 0.012, 0.028), [(-L / 2, 0, 0), (L / 2, 0, 0)], mat="chrom", hatch="ring")]
    m = g[0]
    along(m, (1, 0, 0))
    for k in (-1, 1):
        x0 = k * L / 2
        ends = sorted((x0, x0 + k * 0.020))
        g.append(sweep(form(b + 0.004, h + 0.004, 0.0, 0.030), [(ends[0], 0, 0), (ends[1], 0, 0)], mat="nussbaum", hatch="ring"))
        g[-1].mat = "bakelit"
    # louvres, dial, slots
    for i in range(6):
        z = 0.112 - i * 0.0075
        m.curves.append(line([(-0.080 + i * 0.006, -b - 0.0003, z), (0.080 - i * 0.004, -b - 0.0003, z)], (0, -1, 0), w=1.2))
    g += move(lathe([(0, 0), (0.0145, 0), (0.0145, 0.003), (0.008, 0.003), (0.007, 0.012), (0, 0.012)], 36, "bakelit", w=0.9), (0.068, -b, 0.045), align((0, -1, 0)))
    for a in range(-120, 121, 30):
        d = A([math.sin(math.radians(a)), 0, math.cos(math.radians(a))])
        m.curves.append(line([A([0.068, -b - 0.0003, 0.045]) + d * 0.018, A([0.068, -b - 0.0003, 0.045]) + d * 0.022], (0, -1, 0)))
    m.curves.append(line([(-0.085, -b - 0.0003, 0.030), (0.040, -b - 0.0003, 0.030)], (0, -1, 0)))
    m.curves.append(line([(-0.085, -b - 0.0003, 0.027), (0.040, -b - 0.0003, 0.027)], (0, -1, 0)))
    slots = []
    for y in (-0.024, 0.024):
        s = box(0.150, 0.020, 0.0012, (0, y, h - 0.0005), "dunkel", w=0.8)
        g.append(s)
    # lever on the cheek
    g += [box(0.008, 0.016, 0.010, (L / 2 + 0.024, 0, 0.095), "messing", w=0.8)]
    m2 = g[2]
    m2.curves.append(line([(L / 2 + 0.0203, 0, 0.040), (L / 2 + 0.0203, 0, 0.115)], (1, 0, 0), w=2.2))
    # bread
    w_, hh = 0.060, 0.115
    sec = [arc(-w_ + 0.010, 0.010, 0.010, 180, 270, 5), arc(w_ - 0.010, 0.010, 0.010, 270, 360, 5), (w_ - 0.004, hh * 0.52), arc(w_ - 0.014, hh - 0.024, 0.021, -35, 75, 9),
           spline([(w_ - 0.022, hh + 0.0005), (0, hh + 0.004), (-w_ + 0.022, hh + 0.0005)], 6).tolist(), arc(-w_ + 0.014, hh - 0.024, 0.021, 105, 215, 9), (-w_ + 0.004, hh * 0.52)]
    rng = np.random.default_rng(12)
    for y, lift in ((-0.024, 0.082), (0.024, 0.074)):
        s = extrude(sec, 0.013, mat="brot")
        inner = A([p for e in sec for p in (e if isinstance(e, list) else [e])])
        c = inner.mean(0)
        inner = c + (inner - c) * 0.88
        s.curves.append(line(np.concatenate([inner, inner[:1]]) @ A([[1, 0, 0], [0, 1, 0]]) + A([0, 0, 0.0133]), (0, 0, 1), "textur", 0.9))
        for _ in range(46):
            p = A([rng.uniform(-w_ * 0.8, w_ * 0.8), rng.uniform(hh * 0.35, hh * 0.92), 0.0133])
            s.curves.append(line([p, p + [rng.uniform(0.001, 0.003), rng.uniform(-0.002, 0.002), 0]], (0, 0, 1), "textur", 0.9))
        g += move(s, (0, y + 0.0065, lift), rot(90, 0, 0))
    return g, h, hh


def teller(r=0.075):
    m = lathe([(0, 0), (r * 0.55, 0), (r * 0.58, 0.003), [(r * 0.58, 0.003), (r * 0.78, 0.006), (r, 0.013)], (r, 0.0145), [(r, 0.0145), (r * 0.80, 0.0085), (r * 0.62, 0.0065), (r * 0.56, 0.0040), (0, 0.0035)]], 96, "creme")
    m.curves += [circle((0, 0, 0.0128), (0, 0, 1), r * 0.93, 90, w=0.8, off=0), circle((0, 0, 0.0062), (0, 0, 1), r * 0.62, 90, off=0)]
    return m


def messer(L=0.15):
    klinge = [(0, -0.006), spline([(0, -0.006), (L * 0.30, -0.0075), (L * 0.48, -0.0072), (L * 0.56, -0.002), (L * 0.565, 0.004)], 6).tolist(), (0, 0.004)]
    griff = [spline([(-L * 0.44, 0.001), (-L * 0.435, 0.0062), (-L * 0.2, 0.0055), (0, 0.0045)], 6).tolist(), (0, -0.0062), spline([(0, -0.0062), (-L * 0.2, -0.0065), (-L * 0.435, -0.0072), (-L * 0.44, 0.001)], 6).tolist()]
    return [extrude(klinge, 0.0014, (0, 0, 0.002), mat="chrom", w=0.9), extrude(griff, 0.0055, mat="nussbaum", w=0.9), screw((-L * 0.12, -0.001, 0.0055), (0, 0, 1), 0.0015), screw((-L * 0.32, -0.001, 0.0055), (0, 0, 1), 0.0015)]


def serviette(s=0.095):
    """Napkin folded twice: stacked triangles of soft cloth."""
    g = []
    for i, k in enumerate((1.0, 0.95)):
        def f(u, v):
            x = (u - 0.5) * s * k * (1 - v)
            y = v * s * 0.55 * k
            z = 0.0015 + i * 0.0035 + 0.0022 * np.sin(u * 5 + i) * (1 - v) + 0.003 * v * (1 - v) * 2
            return x, y, z
        g.append(sheet(f, 20, 16, "stoff"))
        g[-1].curves = g[-1].curves[:3]
    return g


def elektromagnet(H=0.50, L=0.20, k=1.0):
    """Slim iron gallows with a copper-wound coil (k = its size). → parts, centre of the pole face."""
    g = [board(0.17, 0.13, 0.018, (0, 0, 0), "nussbaum", 4), box(0.06, 0.06, 0.010, (0, 0, 0.018), "eisen", w=0.9), box(0.020, 0.020, H - 0.028, (0, 0, 0.028), "petrol")]
    g += [box(L + 0.03, 0.022, 0.026, (L / 2 - 0.002, 0, H), "petrol")]
    st = extrude([(0.010, H - 0.065), (0.080, H), (0.010, H)], 0.004, mat="messing", w=0.9)
    g += move(st, (0, 0.002, 0), rot(90, 0, 0))
    g += [screw((x, -0.0113, H + 0.013), (0, -1, 0), 0.004, 50) for x in (0.0, 0.014, L - 0.006, L + 0.008)]
    zt = H - 0.026
    r, h = 0.036 * k, 0.056 * k
    g += [cyl(0.007, 0.03, (L, 0, zt), "messing", seg=20, w=0.8)]
    coil = lathe([(0, 0), (r * 0.62, 0), (r * 0.62, 0.010 * k), (r * 1.06, 0.010 * k), (r * 1.06, 0.015 * k), (r * 0.94, 0.015 * k), (r * 0.94, 0.015 * k + h), (r * 1.06, 0.015 * k + h), (r * 1.06, 0.020 * k + h), (0, 0.020 * k + h)], 72, "eisen")
    wick = lathe([(r * 0.945, 0.0152 * k), (r * 0.985, 0.0152 * k), (r * 0.985, 0.0148 * k + h), (r * 0.945, 0.0148 * k + h)], 72, "kupfer", outline=True, hatch=0.4)
    for z in np.linspace(0.019 * k, 0.011 * k + h, 13):
        wick.curves.append(circle((0, 0, z), (0, 0, 1), r * 0.987, 60, w=0.9, off=0))
    zc = zt - (0.020 * k + h)
    g += move([coil, wick], (L, 0, zc))
    p = spline([(L + 0.012, -0.030 * k, zt - 0.012), (L + 0.010, -0.034 * k, zt + 0.012), (L * 0.72, -0.024, zt + 0.004), (L * 0.42, -0.018, H - 0.004), (0.05, -0.016, H - 0.050), (0.018, -0.014, H - 0.12), (0.013, -0.013, H * 0.45), (0.013, -0.016, 0.055), (0.030, -0.040, 0.0215), (0.075, -0.060, 0.0215), (0.110, -0.085, 0.004), (0.150, -0.105, 0.004)], 10)
    m = rope(p, 0.0034, "rot", every=0.010, w=0.75)
    m._r = 0.0034
    g.append(m)
    return g, A([L, 0, zc])


def teeloeffel():
    """Spoon along −Z: handle end at the origin."""
    p = spline([(0, 0, 0), (0, 0.002, -0.04), (0, 0.0, -0.075), (0, -0.003, -0.090)], 10)
    sc = np.interp(np.linspace(0, 1, len(p)), [0, 0.12, 0.6, 1], [1.0, 1.05, 0.45, 0.42])
    griff = sweep([(-0.0055, -0.0009), (0.0055, -0.0009), (0.0055, 0.0009), (-0.0055, 0.0009)], p, up=(0, 1, 0), mat="chrom", scale=sc, w=0.9)
    b = lathe([[(math.sin(t), -math.cos(t)) for t in np.linspace(0, math.pi / 2, 10)], (0.93, 0.0), [(0.93 * math.sin(t), -0.88 * math.cos(t)) for t in np.linspace(math.pi / 2, 0, 10)]], 48, "chrom")
    b = move(b, (0, -0.002, -0.108), rot(90, 0, 0), s=1.0)
    b = [m for m in b]
    for m in b:
        q = m.V - A([0, -0.002, -0.108])
        m.V = A([0, -0.002, -0.108]) + q * [0.0115, 0.0065, 0.0185]
        m.N = norm(m.N / [0.0115, 0.0065, 0.0185])
        for c in m.curves:
            c.pts = A([0, -0.002, -0.108]) + (c.pts - A([0, -0.002, -0.108])) * [0.0115, 0.0065, 0.0185]
            c.n1, c.n2 = None if c.n1 is None else norm(c.n1 / [0.0115, 0.0065, 0.0185]), None if c.n2 is None else norm(c.n2 / [0.0115, 0.0065, 0.0185])
    return [griff, *b]


def tuerschluessel(L=0.07):
    """Old door key hanging down: ring at −Z, bit at the top (origin)."""
    a = np.linspace(0, 2 * np.pi, 25)[:-1]
    g = [tube([(0, 0, 0), (0, 0, -L)], 0.0024, 12, mat="eisen", w=0.8), cyl(0.0042, 0.004, (0, 0, -L), "eisen", seg=20, w=0.7),
         tube(np.stack([0.0105 * np.cos(a), 0 * a, -L - 0.011 + 0.0125 * np.sin(a)], 1), 0.0022, 10, closed=True, mat="eisen", w=0.8)]
    bart = extrude([(0.002, -0.022), (0.017, -0.022), (0.017, -0.016), (0.012, -0.016), (0.012, -0.012), (0.017, -0.012), (0.017, -0.005), (0.002, -0.005)], 0.003, mat="eisen", w=0.8)
    return g + move(bart, (0, 0.0015, 0), rot(90, 0, 0))


def brille(r=0.021):
    """Round spectacles, folded open, lying in x/z, looking towards −Y."""
    a = np.linspace(0, 2 * np.pi, 41)[:-1]
    g = []
    for k in (-1, 1):
        g.append(tube(np.stack([k * 0.030 + r * np.cos(a), 0 * a, r * np.sin(a)], 1), 0.0015, 8, closed=True, mat="messing", w=0.85))
        g.append(tube(spline([(k * (0.030 + r), 0, 0.003), (k * (0.034 + r), 0.004, 0.003), (k * (0.032 + r), 0.045, 0.002), (k * (0.030 + r), 0.080, -0.004), (k * (0.030 + r), 0.092, -0.018)], 8), 0.0012, 8, mat="messing", w=0.8))
    g.append(tube(spline([(-0.0095, 0, 0.004), (-0.004, -0.002, 0.009), (0.004, -0.002, 0.009), (0.0095, 0, 0.004)], 6), 0.0014, 8, mat="messing", w=0.85))
    return g


def laser():
    """Ribbed housing in two cradles, brass snout, beam along +X at height 0.10."""
    z = 0.10
    prof = [(0, -0.115), (0.030, -0.115), (0.034, -0.111), (0.034, -0.095)]
    x = -0.092
    for i in range(7):
        prof += [(0.034, x), (0.040, x + 0.001), (0.040, x + 0.007), (0.034, x + 0.008)]
        x += 0.0145
    prof += [(0.034, 0.030), (0.037, 0.030), (0.037, 0.062), (0.030, 0.066), (0, 0.066)]
    k = move(lathe(prof, 72, "eisen", crease=15), (0, 0, z), align((1, 0, 0)))
    s = move(lathe([(0, 0.066), (0.022, 0.066), (0.022, 0.074), (0.015, 0.078), (0.012, 0.108), (0.0145, 0.109), (0.0145, 0.116), (0.006, 0.116), (0.006, 0.112), (0, 0.112)], 60, "messing"), (0, 0, z), align((1, 0, 0)))
    g = [*k, *s]
    c = A([0.046, -0.0372 * math.cos(math.radians(28)), z + 0.0372 * math.sin(math.radians(28))])
    n = norm(c - A([0.046, 0, z]))
    g += move(lathe([(0, 0), (0.0125, 0), (0.0125, 0.004), (0.0095, 0.004), (0.0095, 0.0015), (0, 0.0015)], 40, "messing", w=0.9), c - n * 0.001, align(n))
    g[-1].curves.append(spot(c + n * 0.0022, n, 0.0075))
    g.append(board(0.24, 0.10, 0.016, (-0.02, 0, 0.020), "nussbaum", 5))
    for xx in (-0.115, 0.075):
        g += [box(0.014, 0.09, 0.020, (xx, 0, 0), "nussbaum", w=0.9)]
    for xx in (-0.106, 0.040):
        y = np.linspace(-0.030, 0.030, 15)
        top = z - np.sqrt(np.clip((0.0375 if xx > 0 else 0.0345) ** 2 - y ** 2, 0, 1))
        sec = [(-0.036, 0.036), (0.036, 0.036), (0.032, float(top[-1]) + 0.004), [(float(q), float(w)) for q, w in zip(y[::-1], top[::-1])], (-0.032, float(top[0]) + 0.004)]
        g.append(sweep(sec, [(xx - 0.006, 0, 0), (xx + 0.006, 0, 0)], mat="messing", w=0.9))
    return g


def spiegel(h=0.15, w=0.10):
    """Bevelled mirror on a walnut board, looking towards −X, on a round foot. Mirror centre at 0.10."""
    g = [lathe([(0, 0), (0.042, 0), (0.042, 0.007), arc(0.036, 0.007, 0.006, 0, 90, 5), (0.010, 0.013), (0.009, 0.028), (0, 0.028)], 64, "messing")]
    z0 = 0.028
    b = box(0.014, w + 0.024, h + 0.024, (0.010, 0, z0), "nussbaum")
    b.curves += grain((0.0172, -w / 2 - 0.012, z0), (0, 0, h), (0, w + 0.02, 0), (1, 0, 0), 5)
    g.append(b)
    a, c = w / 2, h / 2
    zc = z0 + 0.012 + c
    bev = 0.008
    x1, x2 = 0.002, -0.002
    P0, P1 = [(x1, -a, zc - c), (x1, a, zc - c), (x1, a, zc + c), (x1, -a, zc + c)], [(x2, -a + bev, zc - c + bev), (x2, a - bev, zc - c + bev), (x2, a - bev, zc + c - bev), (x2, -a + bev, zc + c - bev)]
    ms = [cap(P1, (-1, 0, 0), (0, 0.6, 1), "spiegel")]
    C = [Curve([P1[i], P1[(i + 1) % 4]], n1=np.tile(A([[-1.0, 0, 0]]), (2, 1)), kind="fein", w=1.0) for i in range(4)]
    for i in range(4):
        j = (i + 1) % 4
        q = A([P0[i], P0[j], P1[j], P1[i]])
        n = norm(np.cross(q[1] - q[0], q[3] - q[0]))
        n = -n if n[0] > 0 else n
        ms.append(cap(q, n, q[1] - q[0], "spiegel"))
        C.append(Curve([P0[i], P0[j]], w=1.0, kind="kante", n1=np.tile(n, (2, 1)), n2=np.tile(A([-1.0, 0, 0]), (2, 1))))
        C.append(Curve([P0[i], P1[i]], n1=np.tile(n, (2, 1)), kind="fein"))
    m = join(ms, "spiegel")
    m.curves = C
    # reflections: a few slanted strokes
    for y, l in ((-0.020, 0.045), (-0.010, 0.075), (0.012, 0.05)):
        m.curves.append(line([(-0.0024, y - l * 0.35, zc - l * 0.55), (-0.0024, y + l * 0.35, zc + l * 0.55)], (-1, 0, 0), w=1.1))
    g.append(m)
    for y in (-1, 1):
        for z in (-1, 1):
            g += [box(0.012, 0.012, 0.012, (-0.001, y * (a - 0.002), zc + z * (c - 0.002) - 0.006), "messing", w=0.8)]
    return g


def roboter(kopf=14, lider=True):
    """Tin robot, a hand high, looking towards −Y; asleep: lids down, head bowed."""
    g = []
    r3 = lambda w, h, r: [arc(w - r, h - r, r, 0, 90, 5), arc(-w + r, h - r, r, 90, 180, 5), arc(-w + r, -h + r, r, 180, 270, 5), arc(w - r, -h + r, r, 270, 360, 5)]
    for k in (-1, 1):
        g += [box(0.030, 0.046, 0.014, (k * 0.021, -0.005, 0), "rot"), cyl(0.0085, 0.030, (k * 0.021, 0, 0.014), "chrom", seg=24, w=0.8)]
        for z in (0.021, 0.028, 0.035):
            g[-1].curves.append(circle((k * 0.021, 0, z), (0, 0, 1), 0.0086, 24, off=0))
    brust = move(extrude(r3(0.040, 0.034, 0.007), 0.050, mat="petrol"), (0, 0.025, 0.078), rot(90, 0, 0))
    g += brust
    y = -0.0253
    b = brust[0]
    g += move(lathe([(0, 0), (0.0165, 0), (0.0165, 0.003), (0.0135, 0.003), (0.0135, 0.0015), (0, 0.0015)], 48, "messing", w=0.9), (0, y, 0.086), align((0, -1, 0)))
    for a in range(-120, 121, 30):
        d = A([math.sin(math.radians(a)), 0, math.cos(math.radians(a))])
        g[-1].curves.append(line([A([0, y - 0.0018, 0.086]) + d * 0.0095, A([0, y - 0.0018, 0.086]) + d * 0.0125], (0, -1, 0)))
    d = A([math.sin(math.radians(-118)), 0, math.cos(math.radians(-118))])
    g[-1].curves.append(line([A([0, y - 0.0019, 0.086]) - d * 0.003, A([0, y - 0.0019, 0.086]) + d * 0.011], (0, -1, 0), w=1.6))
    for x in (-0.034, 0.034):
        for z in (0.050, 0.106):
            g.append(screw((x, -0.025, z), (0, -1, 0), 0.0025, 40))
    for x in np.linspace(-0.016, 0.016, 6):
        b.curves.append(line([(x, y, 0.054), (x, y, 0.062)], (0, -1, 0), w=1.2))
    g += [cyl(0.011, 0.012, (0, 0, 0.112), "chrom", seg=28, w=0.8)]
    # arms hang
    for k in (-1, 1):
        g += [cyl(0.0095, 0.008, (k * 0.040, 0, 0.098), "messing", (k, 0, 0), 24, w=0.8)]
        P = spline([(k * 0.049, 0, 0.098), (k * 0.056, -0.002, 0.086), (k * 0.056, -0.006, 0.062), (k * 0.055, -0.010, 0.050)], 8)
        g.append(tube(P, 0.0062, 14, mat="chrom", w=0.8))
        for i in range(3, len(P) - 2, 3):
            tt = norm(P[i + 1] - P[i - 1])
            g[-1].curves.append(circle(P[i], tt, 0.0063, 20, off=0))
        for s in (-1, 1):
            q = spline([(0, 0, 0.004), (s * 0.008, 0, 0.0), (s * 0.0095, 0, -0.010), (s * 0.0035, 0, -0.016)], 6)
            g.append(sweep([(-0.003, -0.0012), (0.003, -0.0012), (0.003, 0.0012), (-0.003, 0.0012)], q + A([k * 0.055, -0.011, 0.047]), up=(0, 1, 0), mat="rot", w=0.8))
    # head
    h = []
    h += move(extrude(r3(0.030, 0.023, 0.006), 0.042, mat="petrol"), (0, 0.021, 0.024), rot(90, 0, 0))
    hy = -0.0213
    for k in (-1, 1):
        c = A([k * 0.0125, hy, 0.030])
        h += move(lathe([(0, 0), (0.0095, 0), (0.0095, 0.002), (0.0080, 0.0035), (0, 0.0035)], 36, "creme", w=0.9), c, align((0, -1, 0)))
        if lider:  # half-dome lids, shut
            th = np.linspace(0, np.pi, 20)
            def f(u, v):
                a, e = u * np.pi, v * np.pi / 2
                return c[0] + 0.0098 * np.cos(a) * np.cos(e * 0.98), c[1] - 0.003 - 0.0065 * np.sin(e) * 1.0, c[2] - 0.0025 + 0.0125 * np.sin(a) * np.cos(e * 0.98)
            h.append(sheet(f, 24, 10, "messing", w=0.9))
            h[-1].curves = [Curve(np.stack([c[0] + 0.0098 * np.cos(np.linspace(0, np.pi, 16)), np.full(16, c[1] - 0.0045) - 0.004 * np.sin(np.linspace(0, np.pi, 16)), np.full(16, c[2] - 0.0025)], 1), w=1.2)]
        else:
            h[-1].curves.append(spot(c + A([0, -0.0037, -0.001]), (0, -1, 0), 0.0036))
    for i in range(5):
        h[0].curves.append(line([(-0.012 + i * 0.006, hy, 0.0075), (-0.012 + i * 0.006, hy, 0.0125)], (0, -1, 0)))
    h[0].curves.append(line([(-0.015, hy, 0.0135), (0.015, hy, 0.0135), (0.015, hy, 0.0065), (-0.015, hy, 0.0065), (-0.015, hy, 0.0135)], (0, -1, 0)))
    for k in (-1, 1):
        h += [cyl(0.007, 0.005, (k * 0.030, 0, 0.024), "messing", (k, 0, 0), 24, w=0.8)]
    h += [cyl(0.004, 0.006, (0, 0, 0.047), "messing", seg=16, w=0.8), tube([(0, 0, 0.053), (0, 0, 0.074)], 0.0012, 8, mat="chrom", w=0.7), ball(0.0040, (0, 0, 0.077), "rot", w=0.8)]
    g += move(h, (0, 0, 0.122), rot(kopf, 0, 5))
    g += move(schluessel_fluegel(1.5), (0.0, 0.025, 0.082), rot(0, 0, 90))
    return g


# ---------------------------------------------------------------- D: fire and air

def ballon(r=0.12, at=(0, 0, 0)):
    """at = knot. Pear-shaped, with neck and lip."""
    t = np.linspace(0, np.pi, 44)
    prof = [(float(r * math.sin(x) * (1 - 0.055 * (1 + math.cos(x)) ** 1.5 * 0.5)), float(r * 1.13 - r * 1.10 * math.cos(x) + 0.004)) for x in t]
    prof[0] = (0.0045, 0.010)
    m = lathe([(0.0, 0.0), (0.0075, 0.0), (0.0040, 0.006), prof[2:-1] and [(0.0042, 0.007), (0.010, 0.0135), *prof[6:-1], (0, prof[-1][1])]], 84, "ballon")
    m.curves = [c for c in m.curves][:3]
    rings(m, (0.35, -0.3, 0.88))
    return move(m, at)


def messinggewicht():
    m = lathe([(0, 0), (0.026, 0), arc(0.0235, 0.004, 0.0035, -30, 70, 5), (0.022, 0.0085), [(0.022, 0.0085), (0.014, 0.012), (0.006, 0.016)], (0.004, 0.020), (0, 0.020)], 56, "messing")
    a = np.linspace(0, 2 * np.pi, 21)[:-1]
    return [m, tube(np.stack([0.0062 * np.cos(a), 0 * a, 0.0265 + 0.0062 * np.sin(a)], 1), 0.0014, 8, closed=True, mat="messing", w=0.8)]


def kaktus(R=0.055, H=0.17, rippen=15, seed=4):
    """Barrel cactus in a terracotta pot, 0.28 high in total."""
    rng = np.random.default_rng(seed)
    z0 = 0.085
    pot = lathe([(0, 0), (0.044, 0), (0.056, 0.064), (0.063, 0.064), (0.0655, 0.090), (0.059, 0.090), (0.057, 0.078), (0, 0.078)], 84, "ton")
    pot.curves += [circle((0, 0, 0.0245), (0, 0, 1), 0.0486, 60, off=0, a0=200, a1=300)]
    th = np.linspace(0.0, 1, 40)
    prof_r = lambda s: R * np.sqrt(np.clip(1 - np.abs((s - 0.46) / 0.56) ** 2.6, 0, 1))
    ph = np.linspace(0, 2 * np.pi, rippen * 14 + 1)
    s, p = np.meshgrid(th, ph, indexing="ij")
    rib = 1 - 0.17 * (1 - np.abs(np.cos(p * rippen / 2)) ** 0.8)
    rr = prof_r(s) * rib
    P = np.stack([rr * np.cos(p), rr * np.sin(p), z0 - 0.010 + H * s], -1)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = norm(np.cross(dv, du))
    c = np.stack([np.cos(p), np.sin(p), (s - 0.46) * 2], -1)
    N = np.where((N * c).sum(-1, keepdims=True) < 0, -N, N)
    N[-1] = (0, 0, 1)
    k = grid(P, N, np.where(np.linalg.norm(du, axis=-1, keepdims=True) > 0, du, [0, 0, 1]), mat="gruen")
    st = []
    for i in range(rippen):
        a = 2 * np.pi * i / rippen
        q = np.linspace(0.04, 0.985, 30)
        r = prof_r(q) * 1.002
        n = norm(np.stack([np.cos(a) + 0 * q, np.sin(a) + 0 * q, (q - 0.46) * 1.6 * (q > 0.5)], 1))
        k.curves.append(line(np.stack([r * np.cos(a), r * np.sin(a), z0 - 0.010 + H * q], 1), None, w=0.95))
        k.curves[-1].n1 = n
        for j, qq in enumerate(np.arange(0.12, 0.99, 0.085)):
            qq += 0.02 * (i % 2)
            rr_ = float(prof_r(np.array(qq)))
            o = A([rr_ * math.cos(a), rr_ * math.sin(a), z0 - 0.010 + H * qq])
            nn = norm(A([math.cos(a), math.sin(a), (qq - 0.46) * 1.8]))
            tt = A([-math.sin(a), math.cos(a), 0])
            uu = np.cross(nn, tt)
            for w_, l in ((90, 0.012), (30, 0.010), (150, 0.010), (270, 0.009)):
                e = nn * 0.55 + (tt * math.cos(math.radians(w_)) + uu * math.sin(math.radians(w_))) * 0.8
                l *= rng.uniform(0.8, 1.25)
                c_ = Curve([o + nn * 0.0006, o + e * l * 0.5, o + e * l], kind="fein", w=0.75)
                st.append(c_)
    k.curves += st
    top = z0 - 0.010 + H
    fl = []
    for j, (nb, L, el) in enumerate(((9, 0.024, 20), (7, 0.017, 48))):
        for i in range(nb):
            a = 360 / nb * i + j * 20 + rng.normal() * 4
            f = lambda u, v: (L * u, (v - 0.5) * L * 0.42 * np.sin(np.pi * np.clip(u * 0.94 + 0.04, 0, 1)) ** 0.7, L * 0.25 * u ** 2)
            fl += move(sheet(f, 12, 7, "bluete", w=0.8), (0, 0, top - 0.001), rot(0, -el, a))
    fl.append(ball(0.0042, (0, 0, top + 0.004), "messing", w=0.8))
    erde = [Curve([(x := rng.uniform(-0.05, 0.05), y := rng.uniform(-0.05, 0.05), 0.0785), (x + 0.003, y + 0.001, 0.0785)], n1=np.tile(A([0, 0, 1.0]), (2, 1)), kind="fein", w=0.8) for _ in range(60)]
    pot.curves += [e for e in erde if np.hypot(*e.pts[0][:2]) < 0.053]
    return [pot, k, *fl]


def zollstock(L, glieder=6, h=0.016, at=(0, 0, 0)):
    """Folding rule laid out along X, standing on its narrow edge a little zigzag."""
    g, l = [], L / glieder
    for i in range(glieder):
        x = (i + 0.5) * l
        y = 0.0022 * (1 if i % 2 else -1)
        m = box(l + 0.012, 0.0035, h, (x, y, 0), "buche", w=0.85)
        n = 10
        for j in range(n + 1):
            xx = x - l / 2 + l * j / n
            m.curves.append(line([(xx, y - 0.0019, h), (xx, y - 0.0019, h * (0.42 if j % 5 == 0 else 0.66))], (0, -1, 0), w=0.8))
        g.append(m)
        if i:
            g.append(cyl(0.0042, 0.002, (x - l / 2, y - 0.0018, h / 2), "messing", (0, -1, 0), 20, w=0.7))
    return move(g, at)


def streichholzschachtel(offen=0.022, hoelzer=1):
    """Matchbox 0.056 × 0.036 × 0.017, drawer pulled towards +X, one match sticking out. Blank label."""
    L, B, H, d = 0.056, 0.036, 0.017, 0.0008
    sec = [(-B / 2, 0), (B / 2, 0), (B / 2, H), (-B / 2, H)]
    huelle = sweep(sec, [(-L / 2, 0, 0), (L / 2, 0, 0)], mat="karton", caps=False)
    huelle.mat = "petrol"
    huelle.sheet = False
    inner = sweep([(B / 2 - d, d), (-B / 2 + d, d), (-B / 2 + d, H - d), (B / 2 - d, H - d)], [(-L / 2, 0, 0), (L / 2, 0, 0)], mat="dunkel", caps=False)
    huelle.curves += [line([(-L / 2 + 0.005, y, H + 0.0003), (L / 2 - 0.005, y, H + 0.0003)], (0, 0, 1)) for y in (-B / 2 + 0.004, B / 2 - 0.004)]
    huelle.curves += [line([(x, -B / 2 + 0.004, H + 0.0003), (x, B / 2 - 0.004, H + 0.0003)], (0, 0, 1)) for x in (-L / 2 + 0.005, L / 2 - 0.005)]
    huelle.curves += [circle((0, 0, H), (0, 0, 1), 0.0088, 36)] + [line([(0.011 * math.cos(a), 0.011 * math.sin(a), H + 0.0003), (0.0145 * math.cos(a), 0.0145 * math.sin(a), H + 0.0003)], (0, 0, 1), w=0.8) for a in np.linspace(0, 2 * np.pi, 13)[:-1]]
    f = spline([(-0.0035, -0.004), (0.0, 0.006), (0.004, -0.002), (0.0, -0.006), (-0.0035, -0.004)], 6)
    huelle.curves.append(line(np.concatenate([f, np.full((len(f), 1), H + 0.0003)], 1), (0, 0, 1), closed=True))
    for s in (-1, 1):
        for i in range(26):
            x = -L / 2 + 0.003 + i * (L - 0.006) / 25
            huelle.curves.append(line([(x, s * (B / 2 + 0.0002), 0.003), (x + 0.0012, s * (B / 2 + 0.0002), H - 0.003)], (0, s, 0), "textur", 0.7))
    x1 = L / 2 + offen
    b2, h2 = B / 2 - 0.0015, H - 0.002
    g = [huelle, inner, box(L - 0.002, 2 * b2, 0.0012, (offen, 0, 0.0010), "creme", w=0.7), box(0.0012, 2 * b2, h2 - 0.001, (x1 - 0.0016, 0, 0.0012), "creme", w=0.8)]
    g += [box(offen + 0.004, 0.0012, h2 - 0.001, (L / 2 + offen / 2 - 0.002, s * (b2 - 0.0006), 0.0012), "creme", w=0.8) for s in (-1, 1)]
    rng = np.random.default_rng(9)
    for i in range(7):
        g += streichholz((L / 2 - 0.022 + offen, -0.012 + 0.004 * i, 0.0045 + 0.003 * (i % 2)), rng.normal() * 1.5, 0, 0.040)
    if hoelzer:
        g += streichholz((L / 2 + offen - 0.012, 0.004, h2 - 0.002), 6, 6, 0.046)
    return g


def streichholz(at, yaw=0, pitch=0, L=0.045, verbrannt=False):
    """Match along +X from `at`; head at the far end. Burnt ones are bent and black at the tip."""
    b = 0.0021
    if verbrannt:
        P = spline([(0, 0, b / 2), (L * 0.6, 0, b / 2), (L * 0.84, 0.0004, b * 0.9), (L, 0.002, b * 2.6)], 6)
    else:
        P = A([(0, 0, b / 2), (L, 0, b / 2)])
    st = sweep([(-b / 2, -b / 2), (b / 2, -b / 2), (b / 2, b / 2), (-b / 2, b / 2)], P, mat="buche", w=0.75, step=0.006)
    k = ball(1.0, (0, 0, 0), "dunkel" if verbrannt else "rot", seg=24, w=0.8)
    k = move(k, P[-1], s=(b * 1.35, b * 0.95, b * 0.95) if not verbrannt else (b * 0.9, b * 0.8, b * 0.8))
    g = [st, *k]
    if verbrannt:
        n = len(P)
        st = sweep([(-b / 2, -b / 2), (b / 2, -b / 2), (b / 2, b / 2), (-b / 2, b / 2)], P[:int(n * 0.55)], mat="buche", w=0.75)
        g[0] = st
        st2 = sweep([(-b / 2.4, -b / 2.4), (b / 2.4, -b / 2.4), (b / 2.4, b / 2.4), (-b / 2.4, b / 2.4)], P[int(n * 0.55) - 1:], mat="dunkel", w=0.8)
        g.append(st2)
    return move(g, at, rot(0, -pitch, yaw))


def kerze(H=0.12, r=0.021, schnur=True):
    """Candle on a brass saucer, wax runs, cord wound around it. Wick tip at (0, 0, H + 0.030)."""
    rng = np.random.default_rng(5)
    teller_ = lathe([(0, 0), (0.040, 0), [(0.040, 0), (0.052, 0.004), (0.056, 0.010)], (0.057, 0.0115), (0.0545, 0.0115), [(0.0545, 0.0115), (0.050, 0.0065), (0.040, 0.0035)], (0.026, 0.0035), (0.026, 0.017), (0.0225, 0.017), (0, 0.017)], 84, "messing")
    z0 = 0.017
    h, p = np.meshgrid(np.linspace(0, 1, 40), np.linspace(0, 2 * np.pi, 121), indexing="ij")
    top = lambda p: H * (1 + 0.035 * np.sin(p * 2 + 1) + 0.020 * np.sin(p * 5))
    R = r * (1 + 0.012 * np.sin(p * 3))
    for a, z1, w, d in ((3.9, 0.45, 0.22, 0.16), (4.9, 0.62, 0.17, 0.13), (5.6, 0.30, 0.20, 0.17), (0.6, 0.55, 0.2, 0.13), (2.3, 0.4, 0.2, 0.15)):
        dd = np.angle(np.exp(1j * (p - a)))
        run = np.exp(-(dd / w) ** 2) / (1 + np.exp(-(h - z1) / 0.018))
        blob = np.exp(-(dd / (w * 1.1)) ** 2 - ((h - z1 - 0.02) / 0.05) ** 2) * 0.6
        R = R + r * d * (run + blob)
    P = np.stack([R * np.cos(p), R * np.sin(p), z0 + top(p) * h], -1)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = norm(np.cross(dv, du))
    N[:, 0] = N[:, -1] = norm(N[:, 0] + N[:, -1])
    wall = grid(P, N, dv, mat="wachs")
    rim = P[-1]
    wall.curves.append(Curve(rim, closed=True))
    q = np.linspace(1, 0, 10)[:, None]
    ang = np.linspace(0, 2 * np.pi, 121)
    Pt = np.stack([np.stack([rim[:, 0] * k, rim[:, 1] * k, z0 + H * 0.93 + (rim[:, 2] - z0 - H * 0.93) * k ** 3], 1) for k in np.linspace(1, 0.001, 10)], 0)
    Nt = norm(np.cross(np.gradient(Pt, axis=1), np.gradient(Pt, axis=0)))
    Nt = np.where(Nt[..., 2:] < 0, -Nt, Nt)
    mulde = grid(Pt, Nt, np.gradient(Pt, axis=1) + 1e-9, mat="wachs", outline=False)
    docht = tube(spline([(0, 0, z0 + H * 0.92), (0.001, 0, z0 + H + 0.004), (0.006, 0, z0 + H + 0.013)], 6), 0.0013, 8, mat="dunkel", w=0.8)
    g = [teller_, wall, mulde, docht]
    if schnur:
        a = np.linspace(0, 1, 110)
        w = 2 * np.pi * 2.6 * a + 4.2
        rr = r * 1.22 + 0.0022
        S = np.stack([rr * np.cos(w), rr * np.sin(w), z0 + H * (0.80 - 0.74 * a) + 0.004], 1)
        out = spline([S[-1], S[-1] + [0.010, -0.006, -0.004], (0.046, -0.022, 0.016), (0.066, -0.040, 0.0035), (0.094, -0.040, 0.0028), (0.115, -0.056, 0.0028)], 10)
        s = rope(np.concatenate([S, out[1:]]), 0.0026, "stoff", every=0.0085, w=0.75)
        s._r = 0.0026
        g.append(s)
    return g, A([0.006, 0, z0 + H + 0.013])


def kanone(winkel=28):
    """Brass cannon on a four-wheeled ship's carriage, muzzle +X. → parts, muzzle point, direction, touch hole."""
    zz, xt = 0.082, -0.005
    prof = [(0, -0.088), (0.0075, -0.087), (0.0085, -0.081), (0.0045, -0.077), [(0.0045, -0.077), (0.018, -0.074), (0.030, -0.068)], (0.0335, -0.066), (0.0335, -0.060), (0.031, -0.059), (0.0305, -0.030), (0.0325, -0.029), (0.0325, -0.024), (0.0300, -0.023),
            (0.0272, 0.045), (0.0290, 0.046), (0.0290, 0.050), (0.0265, 0.051), (0.0245, 0.094), [(0.0245, 0.094), (0.0270, 0.103), (0.0320, 0.110)], (0.0320, 0.118), (0.0225, 0.119), (0.0215, 0.060), (0, 0.060)]
    rohr = lathe(prof, 84, "messing", crease=16)
    d = A([math.cos(math.radians(winkel)), 0, math.sin(math.radians(winkel))])
    T = lambda g: move(g, (xt, 0, zz), align(d, (0, 1, 0)))
    g = T(rohr)
    for x in (-0.012, 0.006):  # handles
        pass
    a = np.linspace(0, np.pi, 14)
    side = np.cross(d, [0, 1, 0])
    up = -side if side[2] < 0 else side
    for y in (-0.010, 0.010):
        c = A([xt, y, zz]) + d * 0.004
        g.append(tube(c + np.outer(np.cos(a) * 0.014, d) + np.outer(0.027 + np.sin(a) * 0.013, up), 0.0024, 10, mat="messing", w=0.8))
    g.append(cyl(0.0085, 0.092, (xt, -0.046, zz), "messing", (0, 1, 0), 28, w=0.9))
    sec = [(-0.105, 0.016), (0.078, 0.016), (0.082, 0.030), (0.062, 0.078), (0.020, 0.080), (0.016, 0.072), (-0.022, 0.070), (-0.026, 0.060), (-0.052, 0.058), (-0.056, 0.046), (-0.080, 0.044), (-0.084, 0.032), (-0.105, 0.030)]
    for y in (-0.034, 0.044):
        s = extrude(sec, 0.010, mat="creme")
        g += move(s, (0, y, 0), rot(90, 0, 0))
    for x, w in ((-0.075, 0.076), (0.055, 0.076)):
        g.append(cyl(0.005, 0.108, (x, -0.054, 0.018), "eisen", (0, 1, 0), 18, w=0.8))
        for k in (-1, 1):
            r = lathe([(0, 0), (0.018, 0), (0.018, 0.010), (0.0135, 0.010), (0.0135, 0.0085), (0.006, 0.0085), (0.0055, 0.013), (0, 0.013)], 44, "nussbaum", w=0.95)
            g += move(r, (x, k * 0.0455, 0.018), align((0, k, 0)))
    g += [box(0.024, 0.066, 0.012, (x, 0.0, 0.020), "creme", w=0.8) for x in (-0.045, 0.045)]
    for x, z in ((-0.066, 0.036), (0.030, 0.050), (-0.010, 0.040)):
        g.append(schraube_quer((x, -0.0445, z), 0.0036))
    # iron strap over the trunnion
    b = [(-0.004 + 0.0135 * math.cos(q), zz + 0.0135 * math.sin(q)) for q in np.linspace(0, np.pi, 12)]
    g.append(tube([(x + xt + 0.004, -0.0445, z) for x, z in b], 0.0022, 8, mat="eisen", w=0.8))
    m = A([xt, 0, zz]) + d * 0.118
    loch = A([xt, 0, zz]) - d * 0.050 + up * 0.0315
    return g, m, d, up, loch


def rakete(spitze=True, H=0.50):
    """Tin rocket, 0.5 high without its plate, z = 0 at the bottom of the fins."""
    R = 0.043
    rr = lambda s: R * np.where(s < 0.45, 0.80 + 0.20 * np.sin(np.clip(s / 0.45, 0, 1) * np.pi / 2), np.sqrt(np.clip(1 - (np.clip(s - 0.45, 0, 1) / 0.56) ** 2.1, 0, 1)))
    z = lambda s: 0.030 + s * (H - 0.030 - 0.030)
    g = []
    def zone(a, b, mat):
        q = np.linspace(a, b, 14)
        m = lathe([[(float(rr(x)), float(z(x))) for x in q]], 84, mat)
        for c in m.curves:
            c.kind, c.w = "fein", 1.1
        return m
    for a, b, mat in ((0.0, 0.18, "rot"), (0.18, 0.225, "petrol"), (0.225, 0.52, "creme"), (0.52, 0.985, "rot")):
        g.append(zone(a, b, mat))
    g.append(lathe([(0, 0.010), (0.020, 0.010), [(0.020, 0.010), (0.017, 0.020), (0.026, 0.031)], (float(rr(0.0)), 0.031)], 60, "messing", w=0.9))
    for s, n in ((0.20, 44), (0.515, 44), (0.735, 30)):
        for i in range(n):
            a = 2 * np.pi * i / n
            d = A([math.cos(a), math.sin(a), 0])
            g[3 if s > 0.5 else 0].curves.append(spot(d * (float(rr(np.array(s))) + 0.0003) + [0, 0, z(s) + (0.006 if s < 0.5 else 0.004)], d, 0.0010))
    if spitze:
        g += [lathe([(float(rr(np.array(0.955))) + 0.001, float(z(0.955))), (float(rr(np.array(0.955))) + 0.001, float(z(0.965))), [(0.008, float(z(0.97))), (0.0045, float(z(1.0))), (0.004, H - 0.010)], (0, H - 0.010)], 40, "messing"), ball(0.0062, (0, 0, H - 0.005), "messing", w=0.9)]
    c = 0.60
    n = norm(A([0, -1, 0.10]))
    o = A([0, -float(rr(np.array(c))), z(c)])
    g += move(lathe([(0.0125, -0.004), (0.0175, -0.004), (0.0175, 0.002), (0.0150, 0.004), (0.0125, 0.002), (0.0125, -0.004)], 48, "messing", w=0.9), o, align(n))
    g += [cyl(0.0125, 0.003, o - n * 0.003, "dunkel", n, 40, w=0.6)]
    fl = [(0.034, 0.030), (0.036, 0.110), spline([(0.038, 0.125), (0.060, 0.090), (0.078, 0.045), (0.086, 0.0)], 8).tolist(), (0.074, 0.0), spline([(0.074, 0.0), (0.064, 0.022), (0.050, 0.030), (0.034, 0.030)], 6).tolist()]
    for a in (45, 135, 225, 315):
        f = extrude(fl, 0.0045, mat="rot")
        g += move(move(f, (0, 0.00225, 0), rot(90, 0, 0)), (0, 0, 0), rot(0, 0, a))
    return g


def startplatte(r=0.115):
    m = lathe([(0, 0), (r, 0), arc(r - 0.004, 0.010, 0.004, 0, 90, 4), (r * 0.94, 0.014), (r * 0.94, 0.012), (0, 0.012)], 96, "eisen")
    for i in range(16):
        a = 2 * np.pi * i / 16
        m.curves.append(spot((r * 0.86 * math.cos(a), r * 0.86 * math.sin(a), 0.0123), (0, 0, 1), 0.0026))
    m.curves += [circle((0, 0, 0.0121), (0, 0, 1), r * 0.76, 80)]
    return m


def zuendschnur(pts, r=0.0036, every=0.010):
    p = A([(q[0], q[1], q[2] if len(q) > 2 else r) for q in pts])
    m = rope(spline(p, 16), r, "stoff", every=every, w=0.85)
    m._r = r
    return m


# ---------------------------------------------------------------- odds and ends

def trittleiter(H=0.30, stufen=5):
    """Household steps, opened. Front towards −Y."""
    g = []
    b0, b1 = 0.085, 0.066
    d0, d1 = -0.085, 0.0
    f = lambda s, k: A([k * (b0 + (b1 - b0) * s), d0 + (d1 - d0) * s, H * s])
    quer = lambda p, q, w, t, mat="buche": sweep([(-t / 2, -w / 2), (t / 2, -w / 2), (t / 2, w / 2), (-t / 2, w / 2)], [p, q], up=(0, 1, 0.3), mat=mat)
    for k in (-1, 1):
        g.append(quer(f(0, k), f(1.0, k), 0.030, 0.009))
        p, q = A([k * (b0 + 0.004), 0.105, 0]), A([k * (b1 + 0.002), 0.010, H * 0.955])
        g.append(quer(p, q, 0.020, 0.009))
    for i in range(stufen):
        s = (i + 1) / (stufen + 0.35)
        if i == stufen - 1:
            s = 0.985
        c = (f(s, -1) + f(s, 1)) / 2
        w = 2 * (b0 + (b1 - b0) * s)
        T = 0.054 if i < stufen - 1 else 0.085
        g.append(board(w - 0.006 if i < stufen - 1 else w + 0.022, T, 0.009, (0, c[1] + (0.004 if i < stufen - 1 else 0.012), c[2] - 0.004), "buche", 3, side=False))
        if i < stufen - 1:
            for k in (-1, 1):
                g.append(screw(f(s, k) + A([k * 0.0048, 0.004, 0]), (k, 0, 0), 0.003, 30 * i))
    for zz in (0.28, 0.62):
        p, q = A([-(b0 + 0.004), 0.105, 0]), A([-(b1 + 0.002), 0.010, H * 0.955])
        a = p + (q - p) * zz
        g.append(quer(a, a * [-1, 1, 1], 0.016, 0.006))
    for k in (-1, 1):
        a, b = f(0.42, k), A([k * (b0 + 0.004), 0.105, 0]) + (A([k * (b1 + 0.002), 0.010, H * 0.955]) - A([k * (b0 + 0.004), 0.105, 0])) * 0.42
        t_ = np.linspace(0, 1, 12)
        g.append(rope(a + (b - a) * t_[:, None] - np.outer(0.022 * t_ * (1 - t_) * 4 * 0.4, [0, 0, 1]), 0.0015, twist=False, w=0.7))
        g.append(cyl(0.007, 0.004, (k * (b1 + 0.005), 0.004, H * 0.945), "messing", (k, 0, 0), 20, w=0.8))
    return g


def anhaenger(L=0.085, B=0.040):
    """Worn luggage tag lying in x/y, eyelet at the origin side (−X), several punched holes."""
    sec = [(0, -B * 0.28), (L * 0.14, -B / 2), (L, -B / 2 + 0.001), (L - 0.001, B / 2 - 0.0005), (L * 0.14, B / 2), (0, B * 0.28)]
    lo = [[arc(x, y, 0.0026, 0, 360, 14)[:-1]] for x, y in ((0.052, -0.008), (0.063, 0.007), (0.074, -0.004))]
    m = extrude(sec, 0.0012, holes=[[arc(0.0095, 0, 0.0030, 0, 360, 14)[:-1]], *lo], mat="karton")
    ring = lathe([(0.0030, 0), (0.0058, 0), (0.0055, 0.0008), (0.0032, 0.0008), (0.0030, 0)], 28, "messing", w=0.8)
    m.curves += [line([(L * 0.99, -B * 0.2, 0.0014), (L * 0.90, -B * 0.13, 0.0014), (L * 0.86, -B * 0.16, 0.0014)], (0, 0, 1)), line([(L * 0.30, B * 0.49, 0.0014), (L * 0.36, B * 0.30, 0.0014)], (0, 0, 1))]
    m.curves += [line([(L * 0.24, y, 0.0014), (L * 0.56, y, 0.0014)], (0, 0, 1), w=0.7) for y in (-B * 0.22, 0.0, B * 0.22)]
    return [m, *move(ring, (0.0095, 0, 0.0012))]


def taschenuhr(r=0.032):
    """Open hunter-case watch lying on its back; crown towards +Y, lid opened to −X. Bare ticks."""
    g = [lathe([[(0, 0), (r * 0.7, 0.0008), (r * 0.98, 0.005)], (r * 1.03, 0.0065), (r * 1.03, 0.0085), (r * 0.94, 0.0105), (r * 0.90, 0.0092), (0, 0.0092)], 84, "messing")]
    blatt = lathe([(0, 0.0094), (r * 0.89, 0.0094), (r * 0.89, 0.0095)], 72, "creme", w=0.7)
    z = 0.0097
    for i in range(60):
        a = np.radians(i * 6)
        c, s = math.cos(a), math.sin(a)
        if i % 5 == 0:
            blatt.curves.append(line([(r * 0.68 * c, r * 0.68 * s, z), (r * 0.82 * c, r * 0.82 * s, z)], (0, 0, 1), w=1.8))
        else:
            blatt.curves.append(line([(r * 0.78 * c, r * 0.78 * s, z), (r * 0.82 * c, r * 0.82 * s, z)], (0, 0, 1), w=0.6))
    blatt.curves.append(circle((0, -r * 0.42, z), (0, 0, 1), r * 0.17, 24, w=0.8))
    blatt.curves.append(line([(0, -r * 0.42, z), (r * 0.06, -r * 0.32, z)], (0, 0, 1)))
    for a, L, w in ((62, 0.44, 2.6), (128, 0.66, 1.9)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        blatt.curves.append(line([(-0.05 * r * c, -0.05 * r * s, z), (r * L * c, r * L * s, z)], (0, 0, 1), w=w))
    blatt.curves.append(spot((0, 0, z), (0, 0, 1), 0.0016))
    g.append(blatt)
    g += [cyl(0.0042, 0.008, (0, r * 1.02, 0.0065), "messing", (0, 1, 0), 20, w=0.8), cyl(0.0058, 0.006, (0, r * 1.02 + 0.008, 0.0065), "messing", (0, 1, 0), 24, w=0.8)]
    a = np.linspace(0, 2 * np.pi, 25)[:-1]
    b = np.stack([0.0105 * np.cos(a), r * 1.02 + 0.017 + 0.0105 * np.sin(a), 0.0065 + 0 * a], 1)
    g.append(tube(b, 0.0014, 8, closed=True, mat="messing", w=0.8))
    deckel = lathe([[(0, 0), (r * 0.7, 0.0012), (r * 0.98, 0.0052)], (r * 1.03, 0.0062), (r * 0.98, 0.0066), [(r * 0.96, 0.0060), (r * 0.7, 0.0026), (0, 0.0014)]], 84, "messing")
    deckel.curves += [circle((0, 0, 0.0030), (0, 0, 1), r * 0.72, 60, w=0.7)]
    g += move(move(deckel, (-r * 1.03, 0, 0)), (-r * 1.02, 0, 0.0085), rot(0, 62, 0))
    return g


def uhrkette(pts, link=0.0085):
    """Curb chain lying on the table."""
    p = spline(A([(x, y) for x, y in pts]), 30)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    g = []
    for i, q in enumerate(np.arange(0, s[-1] - link, link * 0.72)):
        f = lambda v: A([np.interp(v, s, p[:, 0]), np.interp(v, s, p[:, 1])])
        a, b = f(q), f(q + link)
        d = norm(b - a)
        n = A([-d[1], d[0]])
        th = np.linspace(0, 2 * np.pi, 15)[:-1]
        k = 0.30 if i % 2 else 0.42
        P = (a + b) / 2 + np.outer(np.cos(th) * link * 0.52, d) + np.outer(np.sin(th) * link * k, n)
        g.append(tube(np.concatenate([P, np.full((14, 1), 0.0020) + (0.0012 * np.sin(th) * (1 if i % 2 else -1))[:, None]], 1), 0.00085, 7, closed=True, mat="messing", w=0.65))
    return g


def ausloeser(r=0.05):
    """Round enamel push plate with one red ring on a spring plunger; plate looks towards −Z, mount above."""
    p = lathe([(0, 0), (r * 0.97, 0), (r, 0.003), (r, 0.006), (r * 0.95, 0.008), (0, 0.008)], 72, "creme")
    ringe = move(lathe([(r * 0.48, -0.0006), (r * 0.74, -0.0006), (r * 0.74, 0.0002), (r * 0.48, 0.0002), (r * 0.48, -0.0006)], 72, "rot", w=0.8), (0, 0, 0))
    p.curves.append(spot((0, 0, -0.0004), (0, 0, -1), r * 0.16))
    a = np.linspace(0, 2 * np.pi * 6, 130)
    feder = tube(np.stack([0.013 * np.cos(a), 0.013 * np.sin(a), 0.010 + 0.040 * a / a[-1]], 1), 0.0016, 8, mat="stahl", w=0.75)
    return [p, *ringe, feder, cyl(0.005, 0.060, (0, 0, 0.008), "messing", seg=20, w=0.8), lathe([(0, 0.050), (0.022, 0.050), (0.022, 0.058), (0.015, 0.060), (0.015, 0.078), (0, 0.078)], 48, "messing", w=0.9)]


def rippe(R, a0, a1, b=0.040, h=0.055, mat="petrol"):
    """Curved I-beam of a dome in the x/z plane, centre at the origin, with rivets."""
    t = np.radians(np.linspace(a0, a1, 60))
    p = np.stack([R * np.cos(t), 0 * t, R * np.sin(t)], 1)
    s = 0.005
    sec = [(-b / 2, -h / 2), (b / 2, -h / 2), (b / 2, -h / 2 + s), (s / 2, -h / 2 + s), (s / 2, h / 2 - s), (b / 2, h / 2 - s), (b / 2, h / 2), (-b / 2, h / 2), (-b / 2, h / 2 - s), (-s / 2, h / 2 - s), (-s / 2, -h / 2 + s), (-b / 2, -h / 2 + s)]
    P, T, S, U = frames_xz(p)
    parts = []
    m = sweep(sec, p, up=(0, 1, 0), mat=mat)
    n = int(np.radians(abs(a1 - a0)) * R / 0.045)
    for q in np.linspace(a0, a1, n + 2)[1:-1]:
        q = math.radians(q)
        e = A([math.cos(q), 0, math.sin(q)])
        for y in (-0.0135, 0.0135):
            m.curves.append(spot(e * (R - b / 2 - 0.0004) * 1.0 + [0, y, 0], -e, 0.0026) if False else circle(e * (R - b / 2) + [0, y, 0], -e, 0.0030, 14, off=0.0005))
    return m


def frames_xz(p):
    from geo import frames
    return frames(p, (0, 1, 0))
