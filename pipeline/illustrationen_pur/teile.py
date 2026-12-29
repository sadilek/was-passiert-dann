"""
The parts of the game as drawing models: same measures as docs/PARTS.md, same look as public/models/parts, reduced to the edges a
draughtswoman would put down. Origin = centre of the footprint, +X = forward, Z up.
"""
import math

import numpy as np

from geo import (A, Curve, Mesh, align, along, arc, ball, box, cap, capsule, cyl, extrude, flat, grid, join, lathe, move, norm, on, paint, rings, rot, runs, sheet, smin,
                 spline, surface, sweep, tube)

RNG = np.random.default_rng(1930)


# ---------------------------------------------------------------- small helpers

def line(pts, n=None, kind="fein", w=1.0, closed=False):
    pts = A(pts)
    if n is not None:
        n = np.broadcast_to(norm(n), pts.shape).copy()
    return Curve(pts, n1=n, closed=closed, kind=kind, w=w)


def spot(center, n, r, r2=None, up=None):
    """Inked disc lying on a surface."""
    R = align(n) if up is None else align(n, up)
    a = np.linspace(0, 2 * np.pi, 17)
    p = np.stack([r * np.cos(a), (r2 or r) * np.sin(a), 0 * a], 1) @ R.T + A(center)
    return Curve(p, n1=np.tile(norm(n), (17, 1)), closed=True, kind="fleck")


def circle(center, n, r, k=48, kind="fein", w=1.0, a0=0, a1=360, off=0.0003):
    n = norm(n)
    R = align(n)
    a = np.radians(np.linspace(a0, a1, k + 1))
    p = np.stack([r * np.cos(a), r * np.sin(a), 0 * a], 1) @ R.T + A(center) + n * off
    return line(p, n, kind, w, closed=abs(a1 - a0) >= 360)


def grain(origin, du, dv, n, count=5, rng=None, kind="textur", w=0.8, knot=True):
    """Wood grain on a rectangular face: origin corner, du along the grain, dv across."""
    rng = rng or RNG
    o, du, dv = A(origin), A(du), A(dv)
    out = []
    kx, ky = rng.uniform(0.2, 0.8), rng.uniform(0.25, 0.75)
    for i in range(count):
        v0 = (i + rng.uniform(0.25, 0.75)) / count
        a, b = sorted(rng.uniform(0, 1, 2))
        if b - a < 0.3:
            a, b = max(0, a - 0.2), min(1, b + 0.2)
        t = np.linspace(max(a, 0.01), min(b, 0.99), 14)
        d = (v0 - ky)
        bulge = (0.10 * np.sign(d) * np.exp(-((t - kx) / 0.13) ** 2) * np.exp(-abs(d) * 5)) if knot else 0
        v = np.clip(v0 + bulge + 0.018 * np.sin(t * 7 + rng.uniform(0, 6)), 0.02, 0.98)
        out.append(line(o + du * t[:, None] + dv * v[:, None] + norm(n) * 0.0004, n, kind, w))
    return out


def board(dx, dy, dz, at=(0, 0, 0), mat="buche", count=5, rng=None, side=True, **k):
    """Plank along X with grain on top and front."""
    m = box(dx, dy, dz, at, mat, **k)
    x, y, z = at
    m.curves += grain((x - dx / 2, y - dy / 2, z + dz), (dx, 0, 0), (0, dy, 0), (0, 0, 1), count, rng)
    if side:
        m.curves += grain((x - dx / 2, y - dy / 2, z), (dx, 0, 0), (0, 0, dz), (0, -1, 0), max(1, count // 2), rng, knot=False)
    return m


def screw(at, n, r=0.004, slot=30):
    n = norm(n)
    m = move(lathe([(r, 0), [(r * math.cos(t), r * 0.5 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 5)]], 20, "messing", w=0.6), at, align(n))
    R = align(n)
    d = R @ A([math.cos(math.radians(slot)), math.sin(math.radians(slot)), 0])
    p = A(at) + n * r * 0.52
    m[0].curves.append(line([p - d * r * 0.75, p + d * r * 0.75], n))
    return m


def rope(path, r=0.0022, mat="stoff", twist=True, every=0.012, w=0.7):
    """Thin cord with a hint of its twist."""
    path = A(path)
    m = tube(path, r, 8, mat=mat, w=w)
    if twist:
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        for s in np.arange(every, L[-1] - every, every):
            f = lambda q: A([np.interp(q, L, path[:, i]) for i in range(3)])
            m.curves.append(line([f(s - r * 1.3), f(s + r * 1.3)], kind="faser", w=0.7))
    return m


# ---------------------------------------------------------------- family A

def kugel(r=0.035, at=(0, 0, 0), mat="stahl"):
    return ball(r, (at[0], at[1], at[2] + r), mat)


def bowlingkugel(at=(0, 0, 0), look=(0.35, -0.75, 0.6), r=0.09):
    c = A(at) + [0, 0, r]
    m = ball(r, c, "petrol", axis=(0.4, -0.3, 0.86))
    R = align(look)
    for x, y, q in ((-0.013, 0.012, 0.0095), (0.013, 0.012, 0.0095), (0.0, -0.022, 0.0115)):
        n = norm(R @ A([x, y, math.sqrt(r * r - x * x - y * y)]))
        m.curves += [spot(c + n * r, n, q * 0.8), circle(c + n * r, n, q * 1.12)]
    return m


def murmel(at=(0, 0, 0), r=0.03, turn=20):
    """Glass: outline, the twisted ribbon inside, a window as a highlight."""
    c = A(at) + [0, 0, r]
    m = ball(r, c, "glas")
    t = np.linspace(-0.82, 0.82, 26)
    R = rot(25, 35, turn)
    out = [m]
    for ph, k in ((0, 1.0), (2.1, 0.8), (4.2, 0.9)):
        a = ph + t * 3.0
        q = 0.62 * r * np.sqrt(1 - t ** 2) * k
        P = np.stack([q * np.cos(a), q * np.sin(a), t * r], 1) @ R.T + c
        P2 = np.stack([q * np.cos(a + 0.62), q * np.sin(a + 0.62), t * r], 1) @ R.T + c
        m.curves += [Curve(P, kind="glasfein", w=0.9), Curve(P2, kind="glasfein", w=0.9)]
        s = grid(np.stack([P, P2], 1), np.tile(norm(A([0, -1, 0.4])), (len(t), 2, 1)), np.tile(A([0, 0, 1.0]), (len(t), 2, 1)), mat="band", sheet=True, outline=False, hatch=0)
        out.append(s)
    return out


def rinne_schnitt(b=0.05, tief=0.016, wand=0.022, h=0.03):
    """Cross-section of a track: rounded groove between two low walls. Local height 0 = bed of the groove at the exit."""
    r = 0.036
    g = [(r * math.sin(t) * 1.0, r - r * math.cos(t)) for t in np.linspace(math.radians(62), math.radians(-62), 13)]
    top = g[0][1]
    return [(-b, -0.012), (b, -0.012), (b, top + 0.004), (g[0][0] + 0.004, top + 0.004), g, (g[-1][0] - 0.004, top + 0.004), (-b, top + 0.004)]


def schiene(L=0.3, fall=0.05, mat="nussbaum", stelzen=None, schuhe=True, rng=None):
    """Walnut trough from (−L/2, 0, fall) down to (L/2, 0, 0). stelzen: height of the exit above the ground."""
    rng = rng or RNG
    p = A([[-L / 2, 0, fall], [L / 2, 0, 0]])
    m = sweep(rinne_schnitt(), p, mat=mat)
    d = p[1] - p[0]
    for y in (-0.05,):
        m.curves += grain((-L / 2, y, fall - 0.010), d, (0, 0, 0.024), (0, -1, 0), 3, rng, knot=False)
    out = [m]
    if schuhe:
        for s in (0.03, 0.97):
            q = p[0] + d * s
            sec = [(-0.053, -0.015), (0.053, -0.015), (0.053, 0.026), (0.049, 0.026), (0.049, -0.011), (-0.049, -0.011), (-0.049, 0.026), (-0.053, 0.026)]
            u = norm(d) * 0.007
            out.append(sweep(sec, [q - u, q + u], mat="messing", w=0.8))
    if stelzen is not None:
        for s in (0.1, 0.9):
            q = p[0] + d * s
            out += stelze((q[0], q[1], -stelzen), q[2] + stelzen - 0.014)
    return out


def stelze(fuss, h, b=0.034):
    """Black iron stilt pair with a cross brace on a flat foot."""
    x, y, z = fuss
    out = []
    for s in (-1, 1):
        out.append(tube([(x, y + s * b * 0.8, z + h), (x, y + s * (b + 0.012), z + 0.006)], 0.0042, 10, mat="eisen", w=0.8))
        out.append(cyl(0.013, 0.006, (x, y + s * (b + 0.012), z), "eisen", w=0.7))
    out.append(tube([(x, y - b * 0.8, z + h), (x, y + b * 0.8, z + h)], 0.0042, 10, mat="eisen", w=0.8))
    n = max(1, int(h / 0.22))
    for i in range(n):
        z0, z1 = z + 0.03 + (h - 0.05) * i / n, z + 0.03 + (h - 0.05) * (i + 1) / n
        out.append(tube([(x, y - b, z0), (x, y + b * 0.92, z1)], 0.0024, 8, mat="eisen", w=0.6))
    return out


def rampe(gross=True, mat="buche"):
    L, H = (0.5, 0.25) if gross else (0.3, 0.1)
    x = np.linspace(-L / 2, L / 2, 24)
    s = (x + L / 2) / L
    z = H * (1 - (3 * s ** 2 - 2 * s ** 3) * 0.55 - s * 0.45)
    sec = [(-0.06, -0.012), (0.06, -0.012), (0.06, 0.012), (0.052, 0.012), (0.052, 0), (-0.052, 0), (-0.052, 0.012), (-0.06, 0.012)]
    m = sweep(sec, np.stack([x, 0 * x, z], 1), mat=mat)
    return [m]


def klotz(at=(0, 0, 0), s=0.1, mat="buche", rng=None):
    rng = rng or RNG
    m = box(s, s, s, at, mat)
    x, y, z = at
    h = s / 2
    m.curves += grain((x - h, y - h, z), (s, 0, 0), (0, 0, s), (0, -1, 0), 5, rng)
    m.curves += grain((x - h, y - h, z + s), (s, 0, 0), (0, s, 0), (0, 0, 1), 4, rng)
    # end grain: a few arcs
    for r in np.linspace(0.25, 1.05, 5):
        a = np.linspace(0.15, 1.45, 14)
        p = np.stack([np.full(14, x + h + 0.0004), y - h + s * np.clip(r * np.cos(a), 0.01, 0.98), z + s * np.clip(r * np.sin(a), 0.01, 0.98)], 1)
        m.curves.append(line(p, (1, 0, 0), "textur", 0.8))
        q = p.copy()
        q[:, 0] = x - h - 0.0004
        m.curves.append(line(q, (-1, 0, 0), "textur", 0.8))
    return m


def bande(L=0.3):
    """Spring steel band between two posts, across the track (along Y)."""
    out = []
    for s in (-1, 1):
        y = s * (L / 2 - 0.015)
        out += [box(0.03, 0.03, 0.1, (0, y, 0), "nussbaum"), cyl(0.011, 0.006, (0, y, 0.1), "messing", w=0.8), ball(0.007, (0, y, 0.11), "messing", w=0.7)]
        out += [screw((-0.0155, y, 0.035), (-1, 0, 0), 0.0045, 20), screw((-0.0155, y, 0.07), (-1, 0, 0), 0.0045, 70)]
        out += [screw((0.0155, y, 0.035), (1, 0, 0), 0.0045, 20), screw((0.0155, y, 0.07), (1, 0, 0), 0.0045, 70)]
    band = box(0.006, L - 0.06, 0.055, (0, 0, 0.028), "stahl")
    band.hatch = 0.75
    out.append(band)
    return out


def korb(r=0.12, h=0.15, seed=3):
    """Wicker basket: weave as short bowed strokes, thinned out in the light."""
    rng = np.random.default_rng(seed)
    r0 = r * 0.80
    R = lambda z: r0 + (r - r0) * np.sin(np.clip(z / h, 0, 1) * np.pi / 2) ** 0.8
    zs = np.linspace(0, h * 0.96, 10)
    wall = lathe([(0, 0), [(float(R(z)), float(z)) for z in zs]], 72, "korb")
    inner = lathe([[(float(R(z)) - 0.007, float(z)) for z in zs[::-1][:-1]], (r0 - 0.008, 0.008), (0, 0.008)], 72, "korb")
    a = np.linspace(0, 2 * np.pi, 145)
    out = [wall, inner]
    for ph in (0, np.pi):
        p = np.stack([(r - 0.002 + 0.0035 * np.cos(a * 17 + ph)) * np.cos(a), (r - 0.002 + 0.0035 * np.cos(a * 17 + ph)) * np.sin(a), h - 0.005 + 0.0035 * np.sin(a * 17 + ph)], 1)
        out.append(tube(p[:-1], 0.0046, 8, closed=True, mat="korb", w=0.75))
    rows, stakes = max(3, round(h / 0.0136)), 2 * round(r / 0.008)
    for j in range(rows):
        z0 = h * 0.9 * (j + 0.5) / rows + 0.004
        for i in range(stakes):
            if (i + j) % 2:
                continue
            t = np.linspace(-0.92, 0.92, 9)
            an = 2 * np.pi * (i + 0.5 * t * 1.9) / stakes
            for s in (-1, 1):
                z = z0 + s * h * 0.9 / rows * 0.42 * np.sqrt(1 - t ** 2 * 0.96)
                rr = R(z) + 0.0012
                p = np.stack([rr * np.cos(an), rr * np.sin(an), z], 1)
                wall.curves.append(Curve(p, n1=norm(np.stack([np.cos(an), np.sin(an), 0 * an], 1)), kind="textur", w=0.95))
                if s > 0:
                    rr = R(z) - 0.0085
                    p = np.stack([rr * np.cos(an), rr * np.sin(an), z], 1)
                    inner.curves.append(Curve(p, n1=-norm(np.stack([np.cos(an), np.sin(an), 0 * an], 1)), kind="textur", w=0.8))
    return out


# ---------------------------------------------------------------- family B

PIPS = {0: [], 1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 4: [(-1, 1), (1, 1), (-1, -1), (1, -1)], 5: [(-1, 1), (1, 1), (-1, -1), (1, -1), (0, 0)],
        6: [(-1, 1), (1, 1), (-1, 0), (1, 0), (-1, -1), (1, -1)]}


def domino(a=3, b=4, H=0.12, W=0.06, D=0.018, both=True):
    m = box(D, W, H, mat="elfenbein")
    along(m, (0, 0.3, 1))
    for s in ((-1, 1) if both else (-1,)):
        x = s * (D / 2 + 0.0002)
        m.curves.append(line([(x, -W * 0.38, H / 2), (x, W * 0.38, H / 2)], (s, 0, 0), w=1.3))
        for v, cz in ((a, H * 0.75), (b, H * 0.25)):
            for py, pz in PIPS[v]:
                m.curves.append(spot((x, py * W * 0.24, cz + pz * H * 0.135), (s, 0, 0), W * 0.075))
    return m


def kippen(g, deg, D=0.018):
    """Tilts a stone forward about its front bottom edge."""
    return move(move(g, (-D / 2, 0, 0)), (D / 2, 0, 0), rot(0, deg, 0))


def reihe(pts, tilt=None, seed=5, skip=()):
    """Stones along a polyline of (x, y), spacing by arc length; tilt: index → degrees."""
    rng = np.random.default_rng(seed)
    p = A(pts)
    out = []
    for i in range(len(p)):
        if i in skip:
            continue
        d = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
        yaw = math.degrees(math.atan2(d[1], d[0])) + rng.normal() * 1.3
        s = domino(int(rng.integers(0, 7)), int(rng.integers(1, 7)))
        t = (tilt or {}).get(i, 0)
        if t:
            s = kippen(s, t)
        out += move(s, (p[i, 0], p[i, 1], 0), rot(0, 0, yaw))
    return out


def weg(pts, abstand):
    """Points at equal distance along a spline."""
    q = spline(pts, 40)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    t = np.arange(0, s[-1] + 1e-6, abstand)
    return np.stack([np.interp(t, s, q[:, i]) for i in range(q.shape[1])], 1)


def glocke():
    """Desk bell on a walnut foot."""
    foot = lathe([(0, 0), (0.058, 0), arc(0.052, 0.010, 0.008, -30, 80, 7), (0.040, 0.020), (0.0, 0.020)], 72, "nussbaum")
    stem = cyl(0.012, 0.012, (0, 0, 0.020), "messing", w=0.8)
    prof = [(0.050, 0.030), (0.053, 0.0315), arc(0.0515, 0.034, 0.0018, -30, 70, 4),
            spline([(0.0465, 0.040), (0.0425, 0.052), (0.036, 0.066), (0.024, 0.077), (0.010, 0.0825), (0.0, 0.0835)], 6).tolist()]
    dome = lathe(prof, 84, "messing", crease=30)
    dome.curves += [circle((0, 0, 0.0445), (0, 0, 1), 0.0447, w=0.9, off=0)]
    knob = [cyl(0.0055, 0.006, (0, 0, 0.082), "messing", w=0.7), ball(0.0085, (0, 0, 0.095), "messing", w=0.8)]
    return [foot, stem, dome, *knob]


def schraube_quer(at, r=0.006):
    return screw(at, (0, -1, 0), r)


# ---------------------------------------------------------------- balance, cup, small things

def kette(p, q, durchhang=0.0, n=16, r=0.0026, mat="messing"):
    """Link chain between two points."""
    p, q = A(p), A(q)
    t = np.linspace(0, 1, n + 1)
    P = p + (q - p) * t[:, None] - np.outer(4 * t * (1 - t) * durchhang, [0, 0, 1])
    out = []
    for i in range(n):
        a, b = P[i], P[i + 1]
        d, m = norm(b - a), (a + b) / 2
        L = np.linalg.norm(b - a) * 0.66
        th = np.linspace(0, 2 * np.pi, 13)[:-1]
        side = norm(np.cross(d, [0.3, 1, 0.1] if i % 2 else [1, 0.2, 0.1]))
        out.append(tube(m + np.outer(np.cos(th) * L, d) + np.outer(np.sin(th) * r * 1.7, side), r * 0.42, 6, closed=True, mat=mat, w=0.6))
    return out


def balkenwaage(winkel=13, H=0.44, arm=0.27, schale=0.105, L=0.255):
    """Two-pan balance on a turned column. winkel > 0: the left pan sinks. → parts, centres of the pan bottoms."""
    foot = lathe([(0, 0), (0.088, 0), arc(0.082, 0.009, 0.009, -45, 90, 7), (0.070, 0.018), [(0.070, 0.018), (0.055, 0.021), (0.036, 0.030), (0.022, 0.045)], (0.016, 0.052)], 84, "nussbaum")
    col = lathe([(0.016, 0.05), (0.019, 0.055), (0.019, 0.062), (0.011, 0.068), [(0.011, 0.068), (0.0125, 0.16), (0.0095, H - 0.08)], (0.015, H - 0.074), (0.015, H - 0.064), (0.009, H - 0.058),
                 (0.0085, H - 0.012), (0, H - 0.012)], 48, "messing")
    out = [foot, col, extrude([(-0.012, -0.004), (0.012, -0.004), (0.012, 0.004), (-0.012, 0.004)], 0.042, (0, 0, H - 0.03), mat="messing")]
    out += [cyl(0.0075, 0.030, (0, -0.015, H), "stahl", (0, 1, 0), w=0.8), *screw((0, -0.0155, H), (0, -1, 0), 0.006, 40)]
    # beam: tapered, with a diamond-shaped window on either side
    a = arm
    shape = [spline([(-a, -0.004), (-a * 0.5, -0.013), (0, -0.017), (a * 0.5, -0.013), (a, -0.004)], 8).tolist(), (a + 0.006, 0.0), spline([(a, 0.004), (a * 0.5, 0.014), (0, 0.024), (-a * 0.5, 0.014), (-a, 0.004)], 8).tolist(), (-a - 0.006, 0)]
    holes = [[(s * a * 0.20, -0.0045), (s * a * 0.24 + s * 0.02, -0.007), (s * a * 0.72, 0.0), (s * a * 0.24 + s * 0.02, 0.010), (s * a * 0.20, 0.0075)][::s] for s in (1, -1)]
    beam = move(extrude(shape, 0.008, (0, 0, -0.004), holes, "messing"), (0, 0, 0), rot(90, 0, 0))
    zeiger = [tube([(0, -0.010, 0.0), (0, -0.010, -0.10)], 0.0018, 8, mat="eisen", w=0.7)]
    beam = move([beam, zeiger], (0, 0, 0), rot(0, -winkel, 0))
    out += move(beam, (0, 0, H))
    R = rot(0, -winkel, 0)
    # scale for the pointer
    out.append(tube(np.stack([0.10 * np.sin(np.linspace(-0.35, 0.35, 16)), np.full(16, -0.010), H - 0.105 * np.cos(np.linspace(-0.35, 0.35, 16))], 1), 0.0016, 6, mat="messing", w=0.6))
    for a_ in np.linspace(-0.33, 0.33, 7):
        out[-1].curves.append(line([(0.105 * math.sin(a_), -0.0125, H - 0.110 * math.cos(a_)), (0.116 * math.sin(a_), -0.0125, H - 0.121 * math.cos(a_))]))
    pans = []
    for s in (-1, 1):
        e = R @ A([s * arm, 0, 0]) + A([0, 0, H])
        out.append(cyl(0.004, 0.02, e + [0, -0.01, 0], "stahl", (0, 1, 0), 20, w=0.7))
        hook = e - A([0, 0, 0.018])
        th = np.linspace(-0.4, 5.0, 16)
        out.append(tube(np.stack([hook[0] + 0.007 * np.sin(th), np.full(16, hook[1]), hook[2] + 0.010 + 0.007 * np.cos(th)], 1), 0.0014, 6, mat="messing", w=0.6))
        c = hook - A([0, 0, L])
        dish = lathe([[(schale * math.sin(t), 0.030 - 0.030 * math.cos(t)) for t in np.linspace(0, math.pi / 2, 12)], (schale + 0.004, 0.030), (schale + 0.004, 0.033), (schale - 0.002, 0.033),
                      [((schale - 0.003) * math.sin(t), 0.032 - 0.0285 * math.cos(t)) for t in np.linspace(math.pi / 2, 0, 12)]], 84, "messing")
        out += move(dish, c)
        for k in (86, 206, 326):
            p = c + A([schale * math.cos(math.radians(k)), schale * math.sin(math.radians(k)), 0.033])
            out += kette(p, hook + A([0, 0, 0.002]), 0, 21)
        pans.append(c + A([0, 0, 0.0035]))
    return out, pans


# ---------------------------------------------------------------- bench tools and small furniture of the vignettes

def sektor(r0, r1, a0=0, a1=180, n=40):
    """Ring sector outline, counter-clockwise."""
    return [arc(0, 0, r1, a0, a1, n), arc(0, 0, r0, a1, a0, n)]


def winkelmesser(r=0.075):
    """Brass half-circle protractor, lying in x/y with the base along X. Bare ticks."""
    sec = [(-r, -0.010), (r, -0.010), arc(0, 0, r, 0, 180, 48)]
    hole = [arc(0, 0.004, r * 0.52, 0, 180, 30)]
    m = extrude(sec, 0.0018, holes=[hole], mat="messing")
    z = 0.0021
    for a in range(0, 181, 5):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        k = 0.80 if a % 30 == 0 else 0.86 if a % 10 == 0 else 0.92
        if a % 10 and a % 5 == 0:
            k = 0.93
        for zz, n in ((z, 1), (-0.0003, -1)):
            m.curves.append(line([(r * k * c, r * k * s, zz), (r * 0.985 * c, r * 0.985 * s, zz)], (0, 0, n), w=0.75))
    for zz, n in ((z, 1), (-0.0003, -1)):
        m.curves.append(line([(-r * 0.05, -0.003, zz), (r * 0.05, -0.003, zz)], (0, 0, n)))
        m.curves.append(line([(0, -0.008, zz), (0, 0.002, zz)], (0, 0, n)))
        m.curves.append(circle((0, 0, zz), (0, 0, n), r * 0.76, 40, a0=0, a1=180, w=0.7))
    return [m]


def rolle(r=0.017, b=0.010, mat="messing"):
    """Grooved pulley wheel, axis along Y, centre at the origin, in a small fork."""
    w = lathe([(0.004, -b / 2), (r, -b / 2), [(r, -b / 2), (r * 0.80, -b * 0.12), (r * 0.80, b * 0.12), (r, b / 2)], (0.004, b / 2)], 40, mat, w=0.8)
    w.curves += [circle((0, 0, b / 2), (0, 0, 1), r * 0.55, 30), circle((0, 0, -b / 2), (0, 0, -1), r * 0.55, 30)]
    ax = cyl(0.003, b + 0.010, (0, 0, -b / 2 - 0.005), "stahl", seg=16, w=0.6)
    return move([w, ax], (0, 0, 0), rot(90, 0, 0))


def gewicht(r=0.04, h=0.075):
    """Cast-iron weight with a ring; bottom at the origin."""
    m = lathe([(0, 0), (r * 0.94, 0), (r, 0.004), (r, h * 0.80), arc(r * 0.72, h * 0.80, r * 0.28, 0, 88, 7), (r * 0.30, h * 0.94), (r * 0.26, h), (r * 0.16, h * 1.05), (0, h * 1.05)], 72, "eisen")
    m.curves += [circle((0, 0, h * 0.16), (0, 0, 1), r, 72, w=0.9, off=0), circle((0, 0, h * 0.68), (0, 0, 1), r, 72, w=0.9, off=0)]
    a = np.linspace(0, 2 * np.pi, 25)[:-1]
    ring = tube(np.stack([0.011 * np.cos(a), 0 * a, h * 1.05 + 0.010 + 0.011 * np.sin(a)], 1), 0.0024, 10, closed=True, mat="eisen", w=0.8)
    return [m, ring]


def schleife(at, s=1.0, r=0.0016):
    """Little bow: two loops, two ends."""
    f = lambda p: spline(A(p) * s + A(at), 8)
    g = [tube(f([(0, 0, 0), (-0.014, -0.004, 0.010), (-0.030, -0.006, 0.010), (-0.033, -0.005, -0.001), (-0.018, -0.004, -0.004), (0, 0, 0)]), r, 8, mat="stoff", w=0.8),
         tube(f([(0, 0, 0), (0.015, -0.004, 0.011), (0.031, -0.006, 0.008), (0.032, -0.005, -0.004), (0.016, -0.004, -0.005), (0, 0, 0)]), r, 8, mat="stoff", w=0.8),
         tube(f([(0, 0, 0), (-0.006, -0.004, -0.014), (-0.014, -0.005, -0.026), (-0.013, -0.005, -0.040)]), r, 8, mat="stoff", w=0.8),
         tube(f([(0, 0, 0), (0.007, -0.004, -0.013), (0.010, -0.005, -0.028), (0.018, -0.005, -0.036)]), r, 8, mat="stoff", w=0.8),
         ball(r * 2.6 * s ** 0.3, at, "stoff", w=0.8)]
    return g


def galgen(H=0.50, L=0.24):
    """Slim gallows with two pulleys; the thread leaves the arm at x = L. → parts, thread points up to the weight."""
    g = [box(0.19, 0.15, 0.022, (0, 0, 0), "nussbaum"), board(0.03, 0.03, H - 0.022, (0, 0, 0.022), "nussbaum", 0, side=False)]
    g[0].curves += grain((-0.095, -0.075, 0.022), (0.19, 0, 0), (0, 0.15, 0), (0, 0, 1), 6)
    g += [box(L + 0.055, 0.026, 0.026, (L / 2 + 0.002, 0, H), "nussbaum")]
    g[-1].curves += grain((-0.02, -0.013, H), (L, 0, 0), (0, 0, 0.026), (0, -1, 0), 2, knot=False)
    # brace
    s = extrude([(0.015, H - 0.135), (0.135, H), (0.108, H), (0.015, H - 0.105)], 0.018, mat="nussbaum")
    g += move(s, (0, 0.009, 0), rot(90, 0, 0))
    g += [screw((x, -0.0135, H + 0.013), (0, -1, 0), 0.004, a) for x, a in ((-0.004, 30), (0.008, 100))]
    for x in (0.0, L + 0.012):
        g += move(rolle(), (x, 0, H + 0.045))
        for y in (-0.0075, 0.0075):
            g.append(box(0.010, 0.0022, 0.040, (x, y, H + 0.024), "messing", w=0.7))
    r = 0.0145
    top = H + 0.045 + r
    a = np.linspace(180, 90, 7)
    b = np.linspace(90, 0, 7)
    faden = [(-r, -0.0, 0.16)] + [(r * math.cos(math.radians(k)), 0, H + 0.045 + r * math.sin(math.radians(k))) for k in a]
    faden += [(L + 0.012 + r * math.cos(math.radians(k)), 0, H + 0.045 + r * math.sin(math.radians(k))) for k in b]
    # cleat on the post
    g += [cyl(0.004, 0.014, (-0.015, 0, 0.16), "messing", (-1, 0, 0), 16, w=0.7), tube([(-0.029, 0, 0.142), (-0.029, 0, 0.178)], 0.0035, 10, mat="messing", w=0.8)]
    faden[0] = (-0.024, 0, 0.17)
    return g, faden, L + 0.012 + r


def walnuss(r=0.02):
    """Shell with a seam and wrinkles; bottom at the origin."""
    th, ph = np.meshgrid(np.linspace(0, np.pi, 40), np.linspace(0, 2 * np.pi, 80), indexing="ij")
    rng = np.random.default_rng(4)
    bump = sum(rng.uniform(0.3, 1) * np.sin(ph * k + rng.uniform(0, 6) + 2 * np.sin(th * l)) * np.sin(th) ** 2 for k, l in ((5, 2), (8, 3), (11, 2), (7, 5))) * 0.016
    seam = 0.06 * np.exp(-((np.abs(np.sin(ph - 0.35)) * np.sin(th)) / 0.09) ** 2)
    R = r * (1 + bump + seam)
    P = np.stack([R * np.sin(th) * np.cos(ph) * 0.96, R * np.sin(th) * np.sin(ph) * 0.92, r * 1.16 - R * np.cos(th) * 1.16], -1)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = norm(np.cross(du, dv))
    c = P - A([0, 0, r * 1.16])
    N = np.where((N * c).sum(-1, keepdims=True) < 0, -N, N)
    N[[0, -1]] = norm(c[[0, -1]])
    N[:, 0] = N[:, -1] = norm(N[:, 0] + N[:, -1])
    m = grid(P, N, dv, mat="brot")
    m.H = np.where(np.linalg.norm(m.H, axis=1, keepdims=True) < 1e-9, [1, 0, 0], m.H)
    for k in range(34):
        p0, t0 = rng.uniform(0, 2 * np.pi), rng.uniform(0.35, 2.7)
        t = np.linspace(t0, min(t0 + rng.uniform(0.25, 0.7), 2.95), 12)
        p = p0 + 0.22 * np.sin(t * rng.uniform(4, 7) + rng.uniform(0, 6))
        rr = r * 1.012
        q = np.stack([rr * np.sin(t) * np.cos(p) * 0.96, rr * np.sin(t) * np.sin(p) * 0.92, r * 1.16 - rr * np.cos(t) * 1.16], 1)
        m.curves.append(line(q, None, "fein" if k % 3 else "textur", 0.85))
        m.curves[-1].n1 = norm(q - A([0, 0, r * 1.16]))
    for s in (0, np.pi):
        t = np.linspace(0.15, 2.95, 40)
        rr = r * 1.066
        q = np.stack([rr * np.sin(t) * math.cos(0.35 + s) * 0.96, rr * np.sin(t) * math.sin(0.35 + s) * 0.92, r * 1.16 - rr * np.cos(t) * 1.16], 1)
        m.curves.append(line(q, None, "fein", 1.2))
        m.curves[-1].n1 = norm(q - A([0, 0, r * 1.16]))
    return [m]


def eierbecher(h=0.055, r=0.024):
    m = lathe([(0, 0), (r * 0.92, 0), (r * 0.92, 0.003), spline([(r * 0.92, 0.003), (r * 0.45, 0.009), (r * 0.27, h * 0.36), (r * 0.42, h * 0.46), (r * 0.86, h * 0.62), (r, h)], 7).tolist(), (r * 0.91, h),
               spline([(r * 0.91, h), (r * 0.76, h * 0.66), (r * 0.3, h * 0.52), (0, h * 0.50)], 6).tolist()], 64, "creme")
    m.curves += [circle((0, 0, h * 0.90), (0, 0, 1), r * 0.985, 60, w=1.0, off=0)]
    return [m]


def kiste(w=0.27, d=0.25, h=0.56, boards=7):
    """Tall crate of nailed boards."""
    rng = np.random.default_rng(8)
    g = []
    s = 0.028
    for x in (-1, 1):
        for y in (-1, 1):
            g.append(box(s, s, h, (x * (w / 2 - s / 2 - 0.013), y * (d / 2 - s / 2 - 0.013), 0), "buche", w=0.8))
    g.append(box(w - 0.05, d - 0.05, h - 0.03, (0, 0, 0.01), "dunkel", outline=False, w=0.5))
    bh = h / boards
    for i in range(boards):
        z = i * bh + 0.004
        hh = bh - rng.uniform(0.006, 0.011)
        dx, dy = rng.uniform(-0.004, 0.004, 2)
        a = box(w, 0.013, hh, (dx, -d / 2 + 0.0065, z), "buche")
        a.curves += grain((dx - w / 2, -d / 2, z), (w, 0, 0), (0, 0, hh), (0, -1, 0), 3, rng)
        b = box(0.013, d - 0.026, hh, (w / 2 - 0.0065, dy, z), "buche")
        b.curves += grain((w / 2, dy - d / 2 + 0.013, z), (0, d - 0.026, 0), (0, 0, hh), (1, 0, 0), 3, rng)
        c = box(0.013, d - 0.026, hh, (-w / 2 + 0.0065, -dy, z), "buche")
        c.curves += grain((-w / 2, -dy - d / 2 + 0.013, z), (0, d - 0.026, 0), (0, 0, hh), (-1, 0, 0), 3, rng)
        for k in (-1, 1):
            for zz in (0.3, 0.7):
                q = z + hh * zz + rng.normal() * 0.002
                a.curves.append(spot((dx + k * (w / 2 - 0.022) + rng.normal() * 0.002, -d / 2 - 0.0003, q), (0, -1, 0), 0.0022))
                b.curves.append(spot((w / 2 + 0.0003, k * (d / 2 - 0.036), q), (1, 0, 0), 0.0022))
                c.curves.append(spot((-w / 2 - 0.0003, k * (d / 2 - 0.036), q), (-1, 0, 0), 0.0022))
        g += [a, b, c]
    return g


def zonenkugel(r, zonen, axis=(0.3, -0.2, 1), at=(0, 0, 0)):
    """Ball with coloured zones: [(mat, from°, to°)], polar angle from the bottom."""
    out = []
    for mat, a, b in zonen:
        t = np.radians(np.linspace(a, b, max(5, int((b - a) / 5))))
        out.append(lathe([[(r * math.sin(x), -r * math.cos(x)) for x in t]], 72, mat))
        out[-1].curves = [c for c in out[-1].curves if np.linalg.norm(c.pts[0][:2]) > r * 0.05]
        for c in out[-1].curves:
            c.kind, c.w = "fein", 1.2
            c.n1, c.n2 = norm(c.pts), None
    return move(out, (at[0], at[1], at[2] + r), align(axis))


def gummiball(at=(0, 0, 0), r=0.05, axis=(0.35, -0.3, 1)):
    return zonenkugel(r, [("rot", 0, 76), ("creme", 76, 104), ("rot", 104, 180)], axis, at)


def trampolin(neigung=15, r=0.12, dent=0.0, h=0.10):
    """Round frame on three legs, canvas held by springs, tilted about Y towards +X. dent: depth under a ball at the centre."""
    a = np.linspace(0, 2 * np.pi, 73)[:-1]
    ring = tube(np.stack([r * np.cos(a), r * np.sin(a), 0 * a], 1), 0.0062, 14, closed=True, mat="petrol")
    q = r * 0.74
    z = lambda x: -dent * np.exp(-(x / (0.42 * q)) ** 2)
    xs = np.linspace(0, q, 24)
    tuch = lathe([[(float(x), float(z(x)) - 0.002) for x in xs], (q, 0.001), [(float(x), float(z(x))) for x in xs[::-1]]], 84, "stoff")
    tuch.curves += [circle((0, 0, 0.0014), (0, 0, 1), q * 0.93, 72, w=0.8)]
    fed = []
    n = 26
    for i in range(n):
        w = 2 * np.pi * (i + 0.5) / n
        d, s = A([math.cos(w), math.sin(w), 0]), A([-math.sin(w), math.cos(w), 0])
        k = np.linspace(0, 1, 15)
        zz = np.where((k > 0.12) & (k < 0.88), np.where(np.arange(15) % 2 == 0, 1, -1), 0) * 0.0038
        fed.append(line(d * (q + (r - 0.005 - q) * k)[:, None] + s * zz[:, None], w=0.8))
    tuch.curves += fed
    top = move([ring, tuch], (0, 0, h), rot(0, neigung, 0))
    legs = []
    R = rot(0, neigung, 0)
    for k in (100, 220, 340):
        d = A([math.cos(math.radians(k)), math.sin(math.radians(k)), 0])
        p = R @ (d * r) + A([0, 0, h])
        f = A([d[0] * r * 1.12, d[1] * r * 1.12, 0.005])
        legs += [tube([p, f], 0.0052, 12, mat="eisen", w=0.9), cyl(0.012, 0.006, (f[0], f[1], 0), "eisen", w=0.8)]
    return legs + top


def korb_klein(r=0.098, h=0.046):
    return move(korb(r, h, 6), (0, 0, 0))


def flaschenzug(s=1.0, H=0.62, arm=0.24):
    """Post with beam, two pulleys, one rope, two baskets. s = 1: right basket down. → parts, basket floors (left, right)."""
    g = [lathe([(0, 0), (0.095, 0), arc(0.090, 0.008, 0.008, -45, 90, 7), (0.075, 0.016), [(0.075, 0.016), (0.045, 0.020), (0.026, 0.032)], (0.026, 0.040), (0, 0.040)], 84, "eisen"),
         box(0.032, 0.032, H - 0.03, (0, 0, 0.03), "nussbaum")]
    g[1].curves += grain((-0.016, -0.016, 0.04), (0, 0, H - 0.06), (0.032, 0, 0), (0, -1, 0), 3)
    bm = box(2 * arm + 0.05, 0.030, 0.034, (0, 0, H), "nussbaum")
    bm.curves += grain((-arm, -0.015, H), (2 * arm, 0, 0), (0, 0, 0.034), (0, -1, 0), 3)
    g.append(bm)
    for k in (-1, 1):
        st = extrude([(k * 0.016, H - 0.095), (k * 0.105, H), (k * 0.080, H), (k * 0.016, H - 0.068)][::k], 0.016, mat="nussbaum")
        g += move(st, (0, 0.008, 0), rot(90, 0, 0))
    r = 0.026
    zR = H + 0.034 + 0.040
    for k in (-1, 1):
        x = k * (arm - r * 0.0)
        g += move(rolle(0.030, 0.012), (x, 0, zR))
        g += [box(0.012, 0.0025, 0.062, (x, y, H + 0.024), "messing", w=0.7) for y in (-0.0095, 0.0095)]
    floors = []
    drop = {-1: 0.30 - 0.20 * s, 1: 0.30 + 0.20 * s}
    ends = {}
    for k in (-1, 1):
        x = k * (arm + 0.024)
        z = zR - drop[k] - 0.02
        ends[k] = (x, 0, z)
        ring = np.linspace(0, 2 * np.pi, 15)[:-1]
        g.append(tube(np.stack([x + 0.007 * np.cos(ring), 0 * ring, z + 0.007 * np.sin(ring)], 1), 0.0016, 8, closed=True, mat="messing", w=0.7))
        kb = 0.15
        fl = z - kb - 0.055
        g += move(korb_klein(), (x, 0, fl))
        for w in (20, 140, 260):
            c, q = math.cos(math.radians(w)), math.sin(math.radians(w))
            g.append(rope([(x, 0, z - 0.006), (x + 0.096 * c, 0.096 * q, fl + 0.044)], 0.0016, twist=False, w=0.7))
        floors.append((x, 0, fl + 0.008))
    seil = [ends[-1]] + [(-arm + 0.024 * math.cos(math.radians(a)), 0, zR + 0.0245 * math.sin(math.radians(a))) for a in np.linspace(180, 90, 8)]
    seil[0] = (ends[-1][0], 0, ends[-1][2] + 0.007)
    seil += [(arm + 0.024 * math.cos(math.radians(a)), 0, zR + 0.0245 * math.sin(math.radians(a))) for a in np.linspace(90, 0, 8)] + [(ends[1][0], 0, ends[1][2] + 0.007)]
    P = np.concatenate([np.linspace(seil[i], seil[i + 1], 12, endpoint=False) for i in range(len(seil) - 1)] + [A(seil[-1:])])
    g.append(rope(P, 0.0022, every=0.011))
    return g, floors


def schluessel_fluegel(s=1.0, mat="messing"):
    """Butterfly key of a clockwork, shaft along +X, starting at the origin."""
    g = [tube([(0, 0, 0), (0.018 * s, 0, 0)], 0.0024 * s, 10, mat=mat, w=0.7)]
    for k in (-1, 1):
        sec = [spline([(0.0, 0.0), (0.004, 0.009), (0.002, 0.018), (-0.006, 0.020), (-0.012, 0.012), (-0.008, 0.002)], 6, True).tolist()[:-1]]
        w = move(extrude(sec, 0.0018, mat=mat, w=0.8), (0, 0, -0.0009), s=(s, s, s))
        g += move(w, (0.022 * s, 0, 0), rot(90, 0, 0) @ np.diag([1, k, 1]) if k > 0 else rot(-90, 0, 0))
    return g


def auto():
    """Tin wind-up car, 0.16 long, +X = forward."""
    b = 0.052
    sec = [(-0.074, 0.016), (0.074, 0.016), (0.077, 0.030), spline([(0.077, 0.030), (0.074, 0.043), (0.060, 0.047), (0.030, 0.049), (0.022, 0.051)], 5).tolist(),
           spline([(0.022, 0.051), (0.010, 0.073), (0.000, 0.079), (-0.026, 0.080), (-0.044, 0.074), (-0.058, 0.055), (-0.073, 0.040)], 6).tolist(), (-0.077, 0.028)]
    body = move(extrude(sec, b, mat="rot"), (0, b / 2, 0), rot(90, 0, 0))
    m = body[0]
    for y, n in ((-b / 2 - 0.0003, -1), (b / 2 + 0.0003, 1)):
        for w in ([(0.012, 0.052), (0.003, 0.070), (-0.012, 0.073), (-0.012, 0.052)], [(-0.017, 0.052), (-0.017, 0.073), (-0.034, 0.071), (-0.046, 0.054)]):
            q = np.concatenate([np.linspace(w[i], w[(i + 1) % 4], 6) for i in range(4)])
            m.curves.append(line(np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1), (0, n, 0), w=1.2, closed=True))
        m.curves.append(line([(-0.0145, y, 0.052), (-0.0145, y, 0.022)], (0, n, 0)))
        m.curves.append(line([(0.017, y, 0.048), (0.017, y, 0.022)], (0, n, 0)))
        for k in range(5):
            x = 0.030 + k * 0.007
            m.curves.append(line([(x, y, 0.041), (x, y, 0.030)], (0, n, 0), w=0.9))
        m.curves.append(line([(-0.010, y, 0.046), (-0.003, y, 0.046)], (0, n, 0), w=1.5))
    g = [m]
    for x in (-0.048, 0.050):
        for k in (-1, 1):
            y = k * (b / 2 + 0.003)
            rad = lathe([(0, 0), (0.0165, 0), (0.0165, 0.010), (0.011, 0.0112), (0.011, 0.010), (0.005, 0.010), (0.004, 0.0125), (0, 0.0125)], 40, "gummi")
            rad.mat = "dunkel"
            g += move(rad, (x, y, 0.0165), align((0, k, 0)))
            f = spline([(x - 0.026, 0.018), (x - 0.020, 0.032), (x - 0.004, 0.0385), (x + 0.012, 0.034), (x + 0.024, 0.020)], 8)
            y0, y1 = sorted((k * (b / 2 - 0.002), k * (b / 2 + 0.015)))
            P = np.stack([np.stack([f[:, 0], np.full(len(f), yy), f[:, 1]], 1) for yy in (y0, y1)], 1)
            tn = np.gradient(f, axis=0)
            Nn = np.repeat(norm(np.stack([-tn[:, 1], 0 * tn[:, 0], tn[:, 0]], 1))[:, None], 2, 1)
            g.append(grid(P, Nn, np.tile(A([0, 1.0, 0]), (len(f), 2, 1)), [Curve(P[:, 0]), Curve(P[:, 1]), Curve(P[0]), Curve(P[-1])], "rot", sheet=True))
    for k in (-1, 1):
        lampe = lathe([(0, 0), [(0.003, 0), (0.0068, 0.005), (0.0072, 0.009)], (0.006, 0.0105), (0, 0.0115)], 24, "messing", w=0.8)
        g += move(lampe, (0.066, k * 0.021, 0.047), align((1, 0, 0.05)))
    grill = [line([(0.0775, y, 0.021), (0.0775, y, 0.037)], (1, 0, 0), w=0.8) for y in np.linspace(-0.014, 0.014, 7)]
    m.curves += grill
    g.append(box(0.005, b + 0.022, 0.005, (0.081, 0, 0.014), "chrom", w=0.7))
    g += move(schluessel_fluegel(0.95), (-0.030, -b / 2, 0.038), rot(0, 0, -90))
    return g
