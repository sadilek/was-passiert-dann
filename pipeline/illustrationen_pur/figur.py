"""Adele: hands with joints, gloves, the travelling coat. Smooth bodies from distance functions, creases and nails as drawn lines."""
import math

import numpy as np

from geo import (A, Curve, align, arc, ball, box, capsule, cyl, extrude, flat, frames, grid, join, lathe, move, norm, on, rot, sheet, smin, spline, surface, sweep, tube)
from teile import circle, line, rope, screw, spot

# x of the knuckle, length of the metacarpal, three phalanges, radius
FINGER = {"zeige": (-0.0250, 0.083, (0.045, 0.027, 0.022), 0.0084), "mittel": (-0.0065, 0.086, (0.050, 0.032, 0.023), 0.0086),
          "ring": (0.0120, 0.081, (0.046, 0.029, 0.023), 0.0081), "klein": (0.0282, 0.073, (0.036, 0.022, 0.020), 0.0071)}


def _kette(p0, dirs, lens):
    p = [A(p0)]
    for d, l in zip(dirs, lens):
        p.append(p[-1] + norm(d) * l)
    return A(p)


def _glied_kurven(m, P, U, rad, nagel=True, falten=True, rng=None, alt=1.0):
    """Nail and wrinkles on a finger: P joints (4, 3), U dorsal directions per phalanx."""
    rng = rng or np.random.default_rng(1)
    C = []
    for j in (1, 2):  # joints between the phalanges
        d = norm(P[j + 1] - P[j - 1])
        u = norm(U[j - 1] + U[j])
        s = np.cross(d, u)
        for k in np.linspace(-1, 1, 3 if j == 1 else 2):
            t = np.linspace(-0.62, 0.62, 9) * (1 - 0.18 * abs(k))
            q = P[j] + d * (k * 0.0032 + 0.0012 * k * np.cos(t * 2))[:, None] + (s * np.sin(t)[:, None] + u * np.cos(t)[:, None]) * rad
            q, n = on(m, q)
            C.append(line(q, None, "fein", 0.75 * alt))
            C[-1].n1 = n
    if nagel:
        d, u = norm(P[3] - P[2]), U[2]
        s = np.cross(d, u)
        c = P[2] + (P[3] - P[2]) * 0.60
        a = np.linspace(-2.35, 2.35, 26)
        q = c + d * (np.cos(a) * 0.0068)[:, None] + s * (np.sin(a) * rad * 0.66)[:, None] + u * rad
        q, n = on(m, q)
        C.append(line(q, None, "fein", 1.05))
        C[-1].n1 = n
        a = np.linspace(-0.8, 0.8, 9)
        q = c + d * (0.0068 + 0.0014 * np.cos(a))[:, None] + s * (np.sin(a) * rad * 0.80)[:, None] + u * rad * 0.8
        q, n = on(m, q)
        C.append(line(q, None, "fein", 0.8))
        C[-1].n1 = n
    return C


def hand(beuge, spreiz=None, daumen=((-38, -28), (-22, -22), (-14, -18)), rechts=True, arm=0.17, step=0.0021, nagel=True, arm_dir=(0, -1, 0), seed=1, griff=None):
    """
    Right hand, wrist at the origin, fingers along +Y, back of the hand +Z, thumb towards −X. beuge: finger → three flexion angles;
    spreiz: finger → sideways angle; daumen: per bone (angle towards −X, angle down). arm_dir: direction of the forearm.
    griff: gap between thumb and forefinger; the thumb's angles are then solved for, starting from `daumen`.
    → group and dict of finger tips.
    """
    rng = np.random.default_rng(seed)
    spreiz = {"zeige": 5, "mittel": 1, "ring": -4, "klein": -10, **(spreiz or {})}
    g, tips = [], {}
    mcp = {}
    for f, (x, L, ph, r) in FINGER.items():
        sp = math.radians(spreiz[f])
        fwd = A([-math.sin(sp), math.cos(sp), 0])
        z = A([0, 0, 1.0])
        base = A([x, math.sqrt(L * L - x * x * 0.4), -0.002 - 9.0 * (x + 0.003) ** 2])
        mcp[f] = base
        th = np.cumsum(np.radians(beuge[f]))
        dirs = [fwd * math.cos(t) - z * math.sin(t) for t in th]
        U = [z * math.cos(t) + fwd * math.sin(t) for t in th]
        P = _kette(base, dirs, ph)
        rr = [r * 1.10, r, r * 0.90, r * 0.76]
        root = base - fwd * 0.030 - A([0, 0, 0.004])
        def sd(p, P=P, rr=rr, root=root, dirs=dirs, U=U):
            d = capsule(p, root, P[0], rr[0] * 0.95, rr[0] * 1.06)
            for i in range(3):
                d = smin(d, capsule(p, P[i], P[i + 1], rr[i] * (0.96 if i else 1.0), rr[i + 1] * (0.98 if i < 2 else 1.0)), 0.004)
            for i, k in ((1, 1.05), (2, 1.04)):  # joints of an old hand
                d = smin(d, np.linalg.norm(p - P[i] - U[i] * 0.0006, axis=-1) - rr[i] * k, 0.003)
            return d
        lo, hi = np.minimum(P.min(0), root) - 0.016, np.maximum(P.max(0), root) + 0.016
        ax = norm(P[1:] - P[:-1])
        def bones(v, P=P, ax=ax):
            i = np.argmin(np.linalg.norm(v[:, None] - (P[1:] + P[:-1])[None] / 2, axis=2), axis=1)
            return ax[i]
        m = surface(sd, lo, hi, step * 0.8, "haut", bones)
        m.curves += _glied_kurven(m, P, U, rr[2], nagel, rng=rng)
        g.append(m)
        tips[f] = P[-1]
        tips[f + "_dir"], tips[f + "_u"] = norm(dirs[2]), U[2]
    # thumb
    T0 = A([-0.020, 0.020, -0.008])
    TL = (0.045, 0.034, 0.028)
    if griff is not None:
        from scipy.optimize import least_squares
        ziel = tips["zeige"] - tips["zeige_dir"] * 0.003 - tips["zeige_u"] * (0.0066 + 0.0082 + griff)
        x0 = A(daumen).ravel()
        def res(x):
            q = T0.copy()
            for (az, el), l in zip(x.reshape(3, 2), TL):
                a, e = math.radians(az), math.radians(el)
                q = q + l * A([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
            return np.concatenate([(q - ziel) * 900, (x - x0) * 0.012])
        daumen = least_squares(res, x0).x.reshape(3, 2)
    dirs, U = [], []
    for az, el in daumen:
        a, e = math.radians(az), math.radians(el)
        d = A([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
        dirs.append(d)
        s = norm(np.cross(d, [0.75, 0.0, 0.66]))   # the thumb looks sideways
        U.append(norm(np.cross(s, d)) * (1 if np.cross(s, d)[2] > 0 else -1))
    P = _kette(T0, dirs, TL)
    rr = (0.0120, 0.0098, 0.0092, 0.0074)
    sdT = lambda p: smin(smin(capsule(p, P[0], P[1], rr[0], rr[1]), capsule(p, P[1], P[2], rr[1] * 0.98, rr[2]), 0.004), capsule(p, P[2], P[3], rr[2], rr[3]), 0.004)
    tb = surface(sdT, P.min(0) - 0.018, P.max(0) + 0.018, step * 0.9, "haut", lambda v: norm(P[1:] - P[:-1])[np.argmin(np.linalg.norm(v[:, None] - (P[1:] + P[:-1])[None] / 2, axis=2), axis=1)])
    tb.curves += _glied_kurven(tb, P, U, rr[2], nagel, rng=rng)
    g.append(tb)
    tips["daumen"] = P[-1]
    # palm, wrist, forearm
    ad = norm(A(arm_dir))
    ax_ = norm(np.cross(ad, [0, 0, 1]))
    az_ = np.cross(ax_, ad)
    def palm(p):
        d = None
        for f, (x, L, ph, r) in FINGER.items():
            b = mcp[f]
            c = capsule(p, A([x * 0.55, 0.004, -0.001]), b - A([0, 0.001, 0.003]), 0.0118, r * 1.16)
            d = c if d is None else smin(d, c, 0.013)
        d = smin(d, capsule(p, T0, P[1] - (P[1] - P[0]) * 0.12, 0.0140, 0.0125), 0.016)
        d = smin(d, capsule(p, (-0.012, 0.018, -0.010), (-0.020, 0.064, -0.010), 0.0125, 0.010), 0.014)
        d = smin(d, capsule(p, (0.017, 0.012, -0.009), (0.027, 0.056, -0.009), 0.0125, 0.010), 0.014)
        for s in (-1, 1):
            q0, q1 = ax_ * s * 0.0085 - ad * 0.006, ad * arm + ax_ * s * 0.011
            d = smin(d, capsule(p, q0, q1, 0.0148, 0.0215), 0.016)
        d = smin(d, np.linalg.norm(p - (ad * 0.010 + ax_ * 0.017 * (1 if rechts else 1) + az_ * 0.009), axis=-1) - 0.0078, 0.010)  # ulna head
        return d
    ends = A([ad * arm, [0.045, 0.10, 0.02], [-0.05, 0, -0.03]])
    pm = surface(palm, ends.min(0) - 0.036, ends.max(0) + 0.036, step, "haut", lambda v: np.where((v[:, 1:2] > -0.004), [0.25, 1, 0.0], ad))
    C = []
    for f, w in (("zeige", 0.9), ("mittel", 1.0), ("ring", 0.9), ("klein", 0.8)):  # tendons, knuckles
        b = mcp[f]
        t_ = np.linspace(0.30, 0.78, 14)
        q = A([b[0] * 0.55, 0.004, 0.012]) * (1 - t_[:, None]) + (b + [0.0015, 0, 0.012]) * t_[:, None]
        q, n = on(pm, q)
        C.append(line(q, None, "fein", 0.65 * w))
        C[-1].n1 = n
        a = np.linspace(-1.0, 1.0, 11)
        q = b + np.stack([np.sin(a) * 0.0068, -0.006 + 0.006 * np.cos(a), 0 * a + 0.012], 1)
        q, n = on(pm, q)
        C.append(line(q, None, "fein", 0.8))
        C[-1].n1 = n
    for k in range(3):  # wrist folds
        a = np.linspace(-0.7, 0.7, 10)
        q = ad * (0.004 + k * 0.0045) + ax_ * (np.sin(a) * 0.022)[:, None] + az_ * 0.02
        q, n = on(pm, q)
        C.append(line(q, None, "textur", 0.7))
        C[-1].n1 = n
    pm.curves += C
    g.insert(0, pm)
    tips.update(arm=ad, armx=ax_, armz=az_)
    if not rechts:
        g = move(g, s=(-1, 1, 1))
        tips = {k: v * [-1, 1, 1] for k, v in tips.items()}
    return g, tips


def fassen(g, tips, lp, ld, lu, wp, wd, wu):
    """Places a hand: local point lp → wp, local direction ld → wd, local lu as close as possible to wu."""
    def basis(d, u):
        d = norm(A(d))
        u = norm(A(u) - d * (A(u) @ d))
        return np.stack([d, u, np.cross(d, u)], 1)
    R = basis(wd, wu) @ basis(ld, lu).T
    t = A(wp) - R @ A(lp)
    return move(g, t, R), R, t


def aermel(p0, d, L=0.16, r=(0.040, 0.052), seed=2, mat="stoff", offen=True):
    """Rolled-up shirt sleeve around an arm: starts at p0, runs along d; thick roll at the start, folds behind it."""
    rng = np.random.default_rng(seed)
    d = norm(d)
    R = align(d)
    ph = rng.uniform(0, 6, 6)
    def f(u, v):
        a = v * 2 * np.pi
        x = u * L
        rr = r[0] + (r[1] - r[0]) * u ** 0.8
        rr = rr * (1 + 0.045 * np.sin(2 * a + ph[0] + u * 5) + 0.030 * np.sin(3 * a - u * 9 + ph[1]) * (0.3 + u) + 0.020 * np.sin(5 * a + ph[2] + u * 14))
        q = np.stack([rr * np.cos(a), rr * np.sin(a), x], -1) @ R.T + A(p0)
        return q[..., 0], q[..., 1], q[..., 2]
    m = sheet(f, 50, 90, mat, hatch="v", borders=False)
    m.sheet = False
    c = A(p0) + d * L * 0.5
    ax = m.V - A(p0)
    ax = ax - np.outer(ax @ d, d)
    m.N = np.where(((m.N * ax).sum(1) < 0)[:, None], -m.N, m.N)
    g = [m]
    for _ in range(9):  # folds running askew from the roll
        u0, v0 = rng.uniform(0.02, 0.45), rng.uniform(0, 1)
        q = np.linspace(0, 1, 16)
        u, v = u0 + q * rng.uniform(0.20, 0.42), v0 + (q + 0.5 * q * q) * rng.uniform(0.03, 0.10) * rng.choice([-1, 1])
        m.curves.append(Curve(np.stack(f(u, v), 1) + 0.0, kind="fein", w=rng.uniform(0.8, 1.15)))
    # roll of three turns
    for k in range(3):
        a = np.linspace(0, 2 * np.pi, 73)[:-1]
        rr = r[0] * (1.02 + 0.03 * k) * (1 + 0.03 * np.sin(2 * a + ph[3]) + 0.015 * np.sin(5 * a + k))
        z = -0.004 + 0.0105 * k + 0.0018 * np.sin(3 * a + ph[4] + k)
        P = np.stack([rr * np.cos(a), rr * np.sin(a), z], 1) @ R.T + A(p0)
        g.append(tube(P, 0.0072, 12, closed=True, mat=mat))
    return g


def pinzette(L=0.115, oeffnung=0.010):
    """Tweezers, tips at the origin, body along +Z."""
    g = []
    for k in (-1, 1):
        P = spline([(k * oeffnung * 0.42, 0, 0), (k * oeffnung * 0.8, 0, L * 0.25), (k * oeffnung * 0.95, 0, L * 0.55), (k * oeffnung * 0.35, 0, L * 0.88), (0.0006 * k, 0, L)], 8)
        w = np.interp(np.linspace(0, 1, len(P)), [0, 0.3, 0.75, 1], [0.35, 0.9, 1.0, 0.8])
        g.append(sweep([(-0.0042, -0.0006), (0.0042, -0.0006), (0.0042, 0.0006), (-0.0042, 0.0006)], P, up=(k, 0, 0.001), mat="chrom", scale=w, w=0.9))
    return g


# ---------------------------------------------------------------- gloves

def stiche(m, pts, n=16, laenge=0.5, w=0.9, off=0.0005):
    """Row of stitches along a polyline laid onto a body."""
    p = A(pts)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    f = lambda q: np.stack([np.interp(q, s, p[:, i]) for i in range(3)], -1)
    C = []
    for i in range(n):
        a = s[-1] * (i + 0.2) / n
        q, nn = on(m, f(np.linspace(a, a + s[-1] / n * laenge, 4)), off)
        C.append(line(q, None, "fein", w))
        C[-1].n1 = nn
    return C


def auf(m, pts, w=1.0, kind="fein", off=0.0005, n=None):
    p = A(pts)
    if n:
        p = spline(p, n)
    q, nn = on(m, p, off)
    c = line(q, None, kind, w)
    c.n1 = nn
    return c


def handschuh(flicken=None, seed=1, rechts=True, krumm=1.0):
    """Leather work glove lying on its palm: flat fingers, three darts, gauntlet cuff. Wrist at the origin, fingers +Y, thumb −X."""
    rng = np.random.default_rng(seed)
    F = {"zeige": (-0.030, 0.092, 0.080, 6), "mittel": (-0.008, 0.096, 0.090, 1), "ring": (0.015, 0.091, 0.083, -4), "klein": (0.036, 0.080, 0.064, -11)}
    q_ = 0.70  # leather lies flat
    zc = 0.0125
    flach = lambda p: (p - [0, 0, zc]) * [1, 1, 1 / q_]
    g, roots = [], {}
    for f, (x, y, L, sp) in F.items():
        a = math.radians(sp + rng.normal() * 2.5)
        d = A([-math.sin(a), math.cos(a), 0])
        s = A([d[1], -d[0], 0])
        b0 = rng.uniform(-0.004, 0.006)
        P = A([[x, y, 0], [x, y, 0] + d * L * 0.34 + s * b0 * 0.5 + [0, 0, 0.010 * krumm], [x, y, 0] + d * L * 0.70 + s * b0 + [0, 0, 0.007 * krumm], [x, y, 0] + d * L + s * b0 * 0.6 + [0, 0, -0.002]])
        r = 0.0128 if f != "klein" else 0.0112
        def sd(p, P=P, r=r, d=d):
            v = flach(p)
            k = smin(capsule(v, P[0] - d * 0.03, P[0], r * 1.02), capsule(v, P[0], P[1], r * 1.02, r), 0.006)
            k = smin(k, capsule(v, P[1], P[2], r, r * 0.97), 0.006)
            k = smin(k, capsule(v, P[2], P[3], r * 0.97, r * 0.90), 0.006)
            along_ = (p - P[0]) @ d
            return (k + 0.0007 * np.sin(along_ * 420) * np.exp(-((along_ - L * 0.36) / 0.010) ** 2) + 0.0006 * np.sin(along_ * 460) * np.exp(-((along_ - L * 0.70) / 0.008) ** 2)) * q_
        w = lambda v: v * [1, 1, q_] + [0, 0, zc]
        m = surface(sd, w(P).min(0) - 0.022 - A([0, 0.02, 0]), w(P).max(0) + 0.022, 0.0019, "leder", lambda v, d=d: np.tile(d, (len(v), 1)))
        W = w(P)
        top = A([0, 0, r * q_])
        for i, n in ((1, 3), (2, 2)):  # creases in the leather
            for k in range(n):
                u = np.linspace(-0.8, 0.8, 8) * rng.uniform(0.7, 1)
                m.curves.append(auf(m, W[i] + d * ((k - (n - 1) / 2) * 0.0045 + 0.0015 * np.cos(u * 3 + k))[:, None] + s * (np.sin(u) * r)[:, None] + top, 0.8))
        for e in (-1, 1):  # seams along the finger
            u = np.linspace(0, 1, 30)[:, None]
            c = np.where(u < 0.5, W[0] + (W[1] - W[0]) * u * 2, W[1] + (W[2] - W[1]) * (u * 2 - 1))
            m.curves.append(auf(m, c + s * e * r * 0.80 + top * 0.6, 0.65))
        u = np.linspace(-2.2, 2.2, 14)  # seam round the tip
        m.curves.append(auf(m, W[3] + d * (np.cos(u) * r * 0.55 - r * 0.1)[:, None] + s * (np.sin(u) * r * 0.72)[:, None] + top, 0.8))
        if flicken == f:
            c = W[2] * 0.62 + W[3] * 0.38 + top
            e = [c + d * a_ * 0.0135 + s * b_ * r * 0.74 for a_, b_ in ((-1, -1), (1, -0.9), (0.92, 1), (-1.06, 0.92), (-1, -1))]
            ring = np.concatenate([np.linspace(e[i], e[i + 1], 9, endpoint=False) for i in range(4)] + [A(e[-1:])])
            m.curves.append(auf(m, ring, 1.4))
            for i in range(0, len(ring) - 1, 2):
                out = norm(ring[i] - c)
                m.curves.append(auf(m, [ring[i] - out * 0.0028, ring[i], ring[i] + out * 0.0030], 1.2))
            m.fleck = True
        g.append(m)
        roots[f] = W[0]
    # thumb
    T = A([[-0.024, 0.030, -0.002], [-0.050, 0.060, 0.001], [-0.066, 0.086, 0.003], [-0.073, 0.108, 0.000]])
    def sdT(p):
        v = flach(p)
        return smin(smin(capsule(v, T[0], T[1], 0.0175, 0.0155), capsule(v, T[1], T[2], 0.0155, 0.0138), 0.006), capsule(v, T[2], T[3], 0.0138, 0.0120), 0.006) * q_
    w = lambda v: v * [1, 1, q_] + [0, 0, zc]
    tm = surface(sdT, w(T).min(0) - 0.024, w(T).max(0) + 0.024, 0.0019, "leder", lambda v: np.tile(norm(T[3] - T[0]), (len(v), 1)))
    dT = norm(T[2] - T[1])
    sT = A([dT[1], -dT[0], 0])
    for c0, n in ((T[1], 3), (T[2], 2)):
        for k in range(n):
            u = np.linspace(-0.8, 0.8, 8)
            tm.curves.append(auf(tm, w(c0) + dT * ((k - 1) * 0.005)[None] + sT * (np.sin(u) * 0.012)[:, None] + A([0, 0, 0.010]), 0.8) if False else auf(tm, w(c0) + dT * (k - 1) * 0.005 + sT * (np.sin(u) * 0.012)[:, None] + A([0, 0, 0.010]), 0.8))
    u = np.linspace(-2.2, 2.2, 14)
    tm.curves.append(auf(tm, w(T[3]) + dT * (np.cos(u) * 0.007)[:, None] + sT * (np.sin(u) * 0.0095)[:, None] + A([0, 0, 0.008]), 0.8))
    g.append(tm)
    # back
    def sdP(p):
        v = flach(p)
        d = None
        for f, (x, y, L, sp) in F.items():
            c = capsule(v, A([x * 0.72, 0.0, 0]), A([x, y - 0.002, 0]), 0.0185, 0.0150)
            d = c if d is None else smin(d, c, 0.016)
        d = smin(d, capsule(v, (-0.018, 0.020, -0.002), (-0.040, 0.052, 0.000), 0.0180, 0.0165), 0.018)
        d = smin(d, capsule(v, (-0.020, -0.012, 0), (0.020, -0.012, 0), 0.0175), 0.014)
        k = np.sin(p[..., 1] * 330 + 3.5 * np.sin(p[..., 0] * 60)) * np.exp(-((p[..., 1] - 0.004) / 0.013) ** 2) * 0.0011
        return (d + k) * q_
    pm = surface(sdP, (-0.085, -0.045, -0.012), (0.075, 0.125, 0.045), 0.0021, "leder", lambda v: np.tile(A([0.12, 1.0, 0]), (len(v), 1)))
    z = 0.035
    for x0, x1 in ((-0.019, -0.013), (0.003, 0.003), (0.025, 0.019)):  # darts
        for o in (-0.0011, 0.0011):
            pm.curves.append(auf(pm, np.stack([np.linspace(x0 + o, x1 + o * 0.3, 20), np.linspace(0.084, 0.030, 20), np.full(20, z)], 1), 0.85))
    for k in range(5):
        u = np.linspace(0, 1, 12)
        x0, x1 = sorted(rng.uniform(-0.035, 0.035, 2))
        pm.curves.append(auf(pm, np.stack([x0 + (x1 - x0) * u, -0.010 + k * 0.0065 + 0.002 * np.sin(u * 6 + k), np.full(12, z)], 1), 0.8))
    pm.curves += [auf(pm, [(-0.028, 0.030, z), (-0.036, 0.046, z), (-0.034, 0.064, z), (-0.026, 0.074, z)], 1.0, n=6)]
    g.append(pm)
    # cuff
    ph = rng.uniform(0, 6, 4)
    def cuff(u, v):
        a = v * 2 * np.pi
        rx = 0.036 + 0.026 * u ** 1.2
        rz = 0.0125 + 0.0075 * u + 0.004 * u * np.sin(a * 2 + ph[0])
        y = -0.014 - 0.085 * u + 0.004 * np.cos(a * 2 + ph[1]) * u
        return rx * np.cos(a) * (1 + 0.02 * np.sin(a * 5 + u * 7 + ph[2])), y, np.maximum(rz * np.sin(a) * (1 + 0.05 * np.sin(4 * a + u * 9)) + rz * 1.02, 0.0008)
    c = sheet(cuff, 30, 90, "leder", borders=False)
    u = np.linspace(0, 1, 120)
    rim = np.stack(cuff(np.ones(120), u), 1)
    c.curves = [Curve(rim, closed=True, w=1.1), Curve(np.stack(cuff(np.full(120, 0.90), u), 1), kind="fein", w=0.8), Curve(np.stack(cuff(np.full(120, 0.02), u), 1), kind="fein", w=1.0)]
    for i in range(44):
        a = (i + 0.2) / 44
        c.curves.append(Curve(np.stack(cuff(np.full(3, 0.945), np.linspace(a, a + 0.011, 3)), 1), kind="fein", w=0.85))
    g.append(c)
    return g if rechts else move(g, s=(-1, 1, 1))


def schutzbrille():
    """Round workshop goggles, lying on their cups, strap to the side; looking up."""
    g = []
    for k in (-1, 1):
        x = k * 0.034
        t_ = lathe([(0.031, 0.0), [(0.031, 0.0), (0.030, 0.012), (0.0275, 0.020)], (0.0275, 0.022)], 64, "leder")
        r = lathe([(0.0255, 0.020), (0.0295, 0.020), (0.0295, 0.030), (0.0270, 0.032), (0.0240, 0.032), (0.0240, 0.029), (0.0255, 0.020)], 64, "messing")
        for i in range(28):  # knurled ring
            a = 2 * np.pi * i / 28
            c, s = math.cos(a), math.sin(a)
            r.curves.append(line([(0.0296 * c, 0.0296 * s, 0.022), (0.0296 * c, 0.0296 * s, 0.028)], (c, s, 0), w=0.8))
        gl = cyl(0.0240, 0.0006, (0, 0, 0.0292), "spiegel", seg=48, w=0.6)
        gl.curves += [line([(-0.012, -0.006, 0.030), (0.002, 0.014, 0.030)], (0, 0, 1), w=1.1), line([(-0.006, -0.010, 0.030), (0.010, 0.013, 0.030)], (0, 0, 1), w=1.1)]
        g += move([t_, r, gl], (x, 0, 0), rot(0, k * 5, 0))
    g.append(tube(spline([(-0.006, 0.004, 0.022), (0, 0.005, 0.026), (0.006, 0.004, 0.022)], 6), 0.0024, 10, mat="messing", w=0.8))
    s = 0.0085
    band = spline([(0.064, 0.0, 0.010), (0.082, 0.010, 0.010), (0.092, 0.042, 0.009), (0.062, 0.072, 0.009), (0.010, 0.070, 0.009), (-0.040, 0.082, 0.009), (-0.086, 0.060, 0.009), (-0.090, 0.018, 0.010), (-0.064, 0.0, 0.010)], 14)
    P = np.stack([band + [0, 0, z] for z in (-s, s)], 1)
    P[..., 2] = np.maximum(P[..., 2], 0.0008)
    n = norm(np.gradient(band, axis=0))
    N = np.repeat(np.stack([n[:, 1], -n[:, 0], 0 * n[:, 0]], 1)[:, None], 2, 1)
    m = grid(P, N, np.repeat(n[:, None], 2, 1), [Curve(P[:, 0]), Curve(P[:, 1])], "stoff", sheet=True)
    g.append(m)
    q = band[62]
    g.append(box(0.016, 0.003, 0.021, tuple(q + [0, 0, -0.0095]), "messing", w=0.9))
    return g


# ---------------------------------------------------------------- the traveller

def loft(z, rx, ry, cx=0.0, cy=0.0, falten=None, nu=70, nv=150, mat="mantel", exp=2.3, **k):
    """Closed garment from ellipses over height; falten(a, s) → relative radius."""
    zz = np.linspace(0, 1, nu)
    f = lambda y: np.interp(zz, np.linspace(0, 1, len(z)), y) if np.ndim(y) else np.full(nu, y)
    sm = lambda y: spline(A(y)[:, None], 12)[:, 0] if np.ndim(y) else y
    z, rx, ry, cx, cy = (sm(q) for q in (z, rx, ry, cx, cy))
    Z, RX, RY, CX, CY = f(z), f(rx), f(ry), f(cx), f(cy)
    a = np.linspace(0, 2 * np.pi, nv)
    s = np.repeat(zz[:, None], nv, 1)
    aa = np.repeat(a[None], nu, 0)
    m = 1.0 if falten is None else falten(aa, s)
    c, d = np.cos(a), np.sin(a)
    e = 2 / exp
    X = CX[:, None] + RX[:, None] * m * np.sign(c) * np.abs(c) ** e
    Y = CY[:, None] + RY[:, None] * m * np.sign(d) * np.abs(d) ** e
    P = np.stack([X, Y, np.repeat(Z[:, None], nv, 1)], -1)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    dv[:, 0] = dv[:, -1] = (P[:, 1] - P[:, -2]) / 2
    N = norm(np.cross(dv, du))
    o = P - np.stack([CX, CY, Z], 1)[:, None]
    N = np.where((N * o).sum(-1, keepdims=True) < 0, -N, N)
    return grid(P, N, norm(du + 0.25 * dv), mat=mat, **k), P


def hut(r=0.165, h=0.105):
    """Felt travelling hat; opening at z = 0."""
    kopf = 0.093
    brim = lambda q: 0.012 * (q - 0.55) - 0.030 * np.clip(q - 0.35, 0, 1) ** 1.5
    q = np.linspace(0, 1, 14)
    rr = kopf + (r - kopf) * q
    m = lathe([[(float(a), float(brim(b)) - 0.0035) for a, b in zip(rr, q)], (r, float(brim(1.0)) + 0.001), [(float(a), float(brim(b)) + 0.001) for a, b in zip(rr[::-1], q[::-1])],
               [(kopf, 0.002), (kopf * 0.99, h * 0.55), (kopf * 0.88, h * 0.90), (kopf * 0.66, h * 1.0)], [(kopf * 0.66, h * 1.0), (kopf * 0.40, h * 0.95), (0, h * 0.90)]], 96, "mantel", crease=30)
    m.V[:, 0] *= 0.94
    band = lathe([(kopf * 1.012, 0.004), (kopf * 1.008, 0.030), (kopf * 0.99, 0.030)], 96, "rot")
    band.V[:, 0] *= 0.94
    for c in m.curves + band.curves:
        c.pts[:, 0] *= 0.94
    return [m, band]


def dutt(c, r=0.045, seed=3, mat="haar"):
    """Bun of grey hair around the centre c, strands as lines; pencil and screwdriver stuck through it."""
    rng = np.random.default_rng(seed)
    c = A(c)
    sd = lambda p: (np.linalg.norm((p - c) / [1.12, 0.92, 0.88], axis=-1) - r) * 0.88
    m = surface(sd, c - r * 1.4, c + r * 1.4, r / 15, mat)
    for k in range(17):
        t = np.linspace(0, 1, 26)
        a0 = rng.uniform(0, 2 * np.pi)
        rad = r * (0.18 + 0.80 * t)
        a = a0 + t * rng.uniform(2.0, 3.2)
        q = c + np.stack([rad * np.cos(a) * 1.12, -np.sqrt(np.clip(r * r - rad ** 2 * 0.96, 0, 1)) * 0.92, rad * np.sin(a) * 0.88], 1)
        m.curves.append(auf(m, q, rng.uniform(0.7, 1.05)))
    return [m]


def bleistift(p, d, L=0.15, r=0.0042):
    p, d = A(p), norm(d)
    g = [cyl(r, L * 0.82, p, "ocker_", d, 6, w=0.9)]
    g += move(lathe([(r, 0), (r * 0.25, L * 0.10), (0, L * 0.13)], 18, "buche", w=0.8), p + d * L * 0.82, align(d))
    g += [cyl(r * 1.05, L * 0.05, p - d * L * 0.05, "messing", d, 18, w=0.7), cyl(r * 0.95, L * 0.05, p - d * L * 0.10, "rot", d, 18, w=0.7)]
    return g


def schraubendreher(p, d, L=0.17):
    p, d = A(p), norm(d)
    return move([lathe([(0, 0), (0.008, 0.002), [(0.008, 0.002), (0.0125, 0.012), (0.0115, 0.034), (0.0085, 0.058)], (0.0070, 0.064), (0, 0.064)], 24, "rot", w=0.9),
                 cyl(0.0060, 0.008, (0, 0, 0.064), "messing", seg=18, w=0.8), cyl(0.0026, L - 0.072, (0, 0, 0.072), "stahl", seg=12, w=0.8)], p, align(d))


def stiefel(rechts=True, mat="dunkel"):
    """Laced ankle boot, sole on z = 0, toe +Y, seen well from behind."""
    sd = lambda p: smin(smin(smin(capsule(p, (0, 0.005, 0.045), (0, 0.075, 0.036), 0.031, 0.030), capsule(p, (0, 0.075, 0.034), (0, 0.150, 0.026), 0.030, 0.021), 0.02),
                             capsule(p, (0, 0.000, 0.055), (0, -0.004, 0.150), 0.031, 0.036), 0.03), 9.0, 0.01)
    m = surface(lambda p: np.maximum(sd(p), 0.016 - p[..., 2]), (-0.06, -0.06, 0.0), (0.06, 0.20, 0.155), 0.0045, mat)
    s = lathe([(0, 0), (0.030, 0), (0.030, 0.018), (0, 0.018)], 30, mat, w=0.9)
    m.curves += [auf(m, [(0, -0.05, 0.03), (0, -0.05, 0.08), (0, -0.05, 0.14)], 0.9, n=8)]
    so = extrude([spline([(0.030, 0.0), (0.034, 0.08), (0.028, 0.150), (0.0, 0.178), (-0.026, 0.150), (-0.032, 0.08), (-0.030, 0.0), (0, -0.034)], 6, True).tolist()[:-1]], 0.008, (0, 0, 0.012), mat=mat, w=0.9)
    return [m, *move(s, (0, -0.004, 0)), so]


def koffer(L=0.46, B=0.15, H=0.31):
    """Leather suitcase, long side along Y, bottom at z = 0, with straps, corners and a bit of fuse hanging out."""
    r = 0.022
    sec = [arc(L / 2 - r, H - r, r, 0, 90, 6), arc(-L / 2 + r, H - r, r, 90, 180, 6), arc(-L / 2 + r, r, r, 180, 270, 6), arc(L / 2 - r, r, r, 270, 360, 6)]
    k = extrude(sec, B, mat="leder")
    g = move(k, (-B / 2, 0, 0), A([[0, 0, 1], [1, 0, 0], [0, 1, 0]]))
    m = g[0]
    for x in (-B / 2 - 0.0004, B / 2 + 0.0004):
        n = (np.sign(x), 0, 0)
        for o in (0.010, 0.014):
            p = A([(e[0], e[1]) for s in sec for e in s])
            c = p.mean(0)
            q = c + (p - c) * (1 - o / np.abs(p - c).max(0).mean() * 1.0)
            m.curves.append(line(np.concatenate([np.stack([np.full(len(q), x), q[:, 0], q[:, 1]], 1), [[x, q[0, 0], q[0, 1]]]]), n, w=0.7))
    # lid line
    z = H * 0.80
    for x in (-B / 2 - 0.0004, B / 2 + 0.0004):
        m.curves.append(line([(x, -L / 2, z), (x, L / 2, z)], (np.sign(x), 0, 0), w=1.2))
    for y in (-L / 2 - 0.0004, L / 2 + 0.0004):
        m.curves.append(line([(-B / 2, y, z), (B / 2, y, z)], (0, np.sign(y), 0), w=1.2))
    for y in (-0.13, 0.13):
        for x in (-B / 2 - 0.0025, B / 2):
            g.append(box(0.0025, 0.026, H - 0.004, (x + 0.00125, y, 0.002), "nussbaum", w=0.8))
        g.append(box(B + 0.004, 0.026, 0.0025, (0, y, H - 0.0005), "nussbaum", w=0.8))
        g.append(box(0.004, 0.034, 0.024, (-B / 2 - 0.004, y, H * 0.72), "messing", w=0.8))
    h = spline([(0, -0.062, H), (0, -0.056, H + 0.022), (0, 0, H + 0.032), (0, 0.056, H + 0.022), (0, 0.062, H)], 8)
    g.append(tube(h, 0.0085, 12, mat="nussbaum"))
    return g
