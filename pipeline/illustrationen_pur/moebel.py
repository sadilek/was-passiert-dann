"""Furniture, tools and architecture of the five rooms. Same conventions as teile.py: metres, Z up, origin = centre of the footprint."""
import math

import numpy as np

import teile as t
import teile2 as t2
from geo import (A, Curve, align, along, arc, ball, box, cyl, extrude, flat, lathe, move, norm, on, rings, rot, sheet, smin, spline, surface, sweep, tube)


def stehend(sec, d, at=(0, 0, 0), holes=(), mat="buche", **k):
    """Flat shape given in x/z, thickness d along Y, its back at y = at[1]."""
    return move(extrude(sec, d, holes=holes, mat=mat, **k), at, rot(90, 0, 0))


def rechteck(x0, z0, x1, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


# ---------------------------------------------------------------- architecture

def wand(x0, x1, y, h, z=0.0, loecher=(), d=0.16, mat="putz", **k):
    """Wall whose front is at y, facing −Y. Openings (x0, z0, x1, z1)."""
    return stehend(rechteck(x0, z, x1, h), d, (0, y + d, 0), [rechteck(*l) for l in loecher], mat, **{"hatch": 0.55, **k})


def fenster(x0, z0, x1, z1, y, nx=3, nz=4, mat="buche", bank=0.10, d=0.05):
    """Window frame with glazing bars set into the wall opening, plus sill."""
    w = 0.045
    g = stehend(rechteck(x0, z0, x1, z1), d, (0, y + 0.10, 0), [rechteck(x0 + w, z0 + w, x1 - w, z1 - w)], mat, w=0.9)
    for i in range(1, nx):
        x = x0 + (x1 - x0) * i / nx
        g.append(box(0.022, 0.03, z1 - z0 - 2 * w, (x, y + 0.08, z0 + w), mat, w=0.75))
    for i in range(1, nz):
        z = z0 + (z1 - z0) * i / nz
        g.append(box(x1 - x0 - 2 * w, 0.026, 0.022, ((x0 + x1) / 2, y + 0.078, z - 0.011), mat, w=0.75))
    if bank:
        g.append(box(x1 - x0 + 0.14, bank + 0.05, 0.035, ((x0 + x1) / 2, y - bank / 2 + 0.025, z0 - 0.035), mat))
    return g


def dielen(x0, x1, y0, y1, z=0.0, b=0.16, laengs=True, mat="boden", seed=2, **k):
    """Floor of boards; the joints wander off here and there."""
    rng = np.random.default_rng(seed)
    m = box(x1 - x0, y1 - y0, 0.02, ((x0 + x1) / 2, (y0 + y1) / 2, z - 0.02), mat, **{"hatch": 0.8, **k})
    lo, hi, a, e = (x0, x1, y0, y1) if laengs else (y0, y1, x0, x1)
    pt = (lambda s, r: (s, r, z + 0.001)) if laengs else (lambda s, r: (r, s, z + 0.001))
    for i in range(1, int((hi - lo) / b)):
        s = lo + i * b
        c = np.sort(rng.uniform(a, e, 2))
        for p, q in ((a, c[0]), (c[0] + 0.12, c[1]), (c[1] + 0.05, e)):
            if q - p > 0.15:
                m.curves.append(t.line(np.array([pt(s, r) for r in np.linspace(p, q, 16)]), (0, 0, 1), "fein", 0.7))
        for r in rng.uniform(a, e, 1):
            m.curves.append(t.line([pt(s, r), pt(s + b, r)], (0, 0, 1), "fein", 0.7))
    m.H = np.tile(norm(A([1, 0.15, 0])), (len(m.V), 1))
    return m


# ---------------------------------------------------------------- workshop

def werktisch(L=2.3, T=0.86, d=0.065, bein=0.835, mat="nussbaum"):
    """Table top at z = 0, legs downwards."""
    rng = np.random.default_rng(1)
    g = []
    n = 5
    for i in range(n):
        b = T / n
        g.append(t.board(L + rng.uniform(-0.012, 0.012), b - 0.003, d, (0, -T / 2 + b * (i + 0.5), -d), mat, 3, rng, side=i == 0))
    for x in (-1, 1):
        for y in (-1, 1):
            g.append(box(0.10, 0.10, bein, (x * (L / 2 - 0.14), y * (T / 2 - 0.10), -d - bein), mat))
        g.append(box(0.06, T - 0.3, 0.08, (x * (L / 2 - 0.14), 0, -d - bein + 0.14), mat))
    g.append(box(L - 0.38, 0.03, 0.13, (0, -T / 2 + 0.075, -d - 0.13), mat))
    # drawer with a knob
    g.append(box(0.42, 0.012, 0.095, (0.30, -T / 2 + 0.055, -d - 0.115), mat))
    g += move(lathe([(0, 0), [(0.010, 0), (0.008, 0.010), (0.016, 0.018), (0.014, 0.026), (0, 0.030)]], 24, "messing"), (0.30, -T / 2 + 0.049, -d - 0.068), align((0, -1, 0)))
    return g


def schraubstock():
    """Joiner's vice at a table edge: jaws at y ≤ 0, top flush with z = 0."""
    g = [t.board(0.30, 0.045, 0.16, (0, -0.085, -0.155), "buche", 3), box(0.30, 0.03, 0.15, (0, -0.012, -0.150), "buche")]
    g.append(tube([(0, -0.19, -0.075), (0, 0.0, -0.075)], 0.013, 16, mat="eisen"))
    g += move(lathe([(0, 0), (0.024, 0), [(0.024, 0.0), (0.026, 0.014), (0.022, 0.030)], (0, 0.032)], 28, "eisen"), (0, -0.175, -0.075), align((0, -1, 0)))
    g.append(tube([(-0.105, -0.192, -0.135), (0.085, -0.192, -0.030)], 0.0065, 12, mat="eisen"))
    for p in ((-0.105, -0.192, -0.135), (0.085, -0.192, -0.030)):
        g.append(ball(0.012, p, "eisen"))
    for x in (-0.10, 0.10):
        g.append(tube([(x, -0.16, -0.12), (x, 0, -0.12)], 0.009, 12, mat="eisen"))
    return g


def hobel():
    """Wooden smoothing plane: block, wedge, iron, horn; with two curls of shavings."""
    sec = [(-0.12, 0.0), (0.12, 0.0), (0.12, 0.058), (0.030, 0.062), (0.005, 0.030), (-0.022, 0.062), (-0.12, 0.058)]
    g = move(stehend(sec, 0.062, (0, 0.031, 0), mat="buche"))
    for p in g:
        p.curves += t.grain((-0.12, -0.031, 0), (0.24, 0, 0), (0, 0, 0.055), (0, -1, 0), 5)
    g += move(box(0.0045, 0.046, 0.115, (0, 0, 0), "stahl"), (-0.004, 0, 0.030), rot(0, -38, 0))
    g += move(box(0.012, 0.044, 0.085, (0, 0, 0), "buche"), (0.006, 0, 0.034), rot(0, -36, 0))
    horn = spline([(0.082, 0, 0.056), (0.080, 0, 0.085), (0.092, 0, 0.112), (0.112, 0, 0.122)], 8)
    g.append(tube(horn, 1.0, 20, mat="buche", radii=np.interp(np.linspace(0, 1, len(horn)), [0, 0.3, 0.8, 1], [0.018, 0.013, 0.015, 0.010])))
    return g


def span(r=0.022, w=0.030, turns=1.6, at=(0, 0, 0), yaw=0):
    """Curled shaving."""
    def f(u, v):
        a = u * turns * 2 * np.pi - np.pi / 2
        k = r * (1.0 - 0.45 * u)
        return k * np.cos(a) + 0.012 * u, (v - 0.5) * w + u * w * 0.55, r + k * np.sin(a)
    return move(sheet(f, 60, 6, "papier_", w=0.8), at, rot(0, 0, yaw))


def leimtopf():
    """Glue pot in its water bath, brush standing in it."""
    g = [lathe([(0, 0), (0.062, 0), [(0.062, 0.0), (0.066, 0.045), (0.060, 0.085)], (0.066, 0.090), (0.055, 0.090), (0.055, 0.080), (0, 0.080)], 60, "eisen"),
         lathe([(0.050, 0.080), [(0.050, 0.080), (0.047, 0.105)], (0.054, 0.110), (0.046, 0.110), (0.044, 0.092), (0, 0.092)], 60, "kupfer")]
    a = np.radians(np.linspace(-6, 186, 40))
    g.append(tube(np.stack([0.066 * np.cos(a), 0 * a, 0.075 + 0.115 * np.sin(a)], 1), 0.0028, 10, mat="eisen", w=0.8))
    d = norm(A([0.42, -0.12, 1.0]))
    p = A([-0.012, 0.0, 0.095])
    g.append(tube([p, p + d * 0.05], 0.011, 14, mat="messing"))
    g.append(tube(spline([p + d * 0.05, p + d * 0.12, p + d * 0.20], 6), 1.0, 14, mat="buche", radii=np.linspace(0.010, 0.006, 13)))
    # one drip down the side
    q = np.linspace(0, 1, 10)
    g[1].curves.append(t.line(np.stack([0.02 + 0.004 * q, -0.0505 + 0 * q, 0.108 - 0.030 * q], 1), (0, -1, 0)))
    return g


def teetasse(s=1.0, dampf=False):
    g = [lathe([(0, 0.004), (0.030, 0.0), [(0.030, 0.0), (0.055, 0.004), (0.074, 0.014)], (0.073, 0.016), [(0.073, 0.016), (0.050, 0.007), (0.030, 0.005)], (0, 0.005)], 72, "creme"),
         lathe([(0, 0.006), (0.022, 0.006), (0.021, 0.012), [(0.021, 0.012), (0.036, 0.024), (0.044, 0.046), (0.048, 0.070)], (0.0462, 0.071), [(0.0462, 0.071), (0.042, 0.052)], (0, 0.052)], 72, "creme")]
    g[1].curves += [t.circle((0, 0, 0.0615), (0, 0, 1), 0.0474, 80, w=1.0, off=0)]
    g.append(cyl(0.0425, 0.0015, (0, 0, 0.055), "tee"))
    h = spline([(0.043, 0, 0.060), (0.062, 0, 0.062), (0.070, 0, 0.046), (0.058, 0, 0.028), (0.038, 0, 0.025)], 8)
    g.append(tube(h, 0.0038, 12, mat="creme"))
    return move(g, s=s)


def tasse_dampf(b, at, s=1.0, seed=0):
    """Three wisps of steam in pencil."""
    rng = np.random.default_rng(seed)
    for x in (-0.018, 0.0, 0.020):
        z = np.linspace(0, 1, 24)
        p = np.stack([x + 0.010 * np.sin(z * 6 + rng.uniform(0, 6)) * (0.3 + z), 0 * z, 0.085 + z * rng.uniform(0.07, 0.11)], 1) * s + A(at)
        b.before.append(lambda b, p=p: b.pen.graphite(b.P(p), 2.0, 0.6))


def werkzeugwand(at, y):
    """Saw, hammer, pliers, square, spanner, brace and a rack of chisels, hung on nails."""
    x0, z0 = at
    g = []
    w = lambda sec, x, z, mat, r=0, d=0.012, holes=(), **k: g.extend(move(extrude(sec, d, holes=holes, mat=mat, **k), (x0 + x, y, z0 + z), rot(90, 0, 0) @ rot(0, 0, r)))
    # saw
    n = 34
    zahn = [(0.0 + 0.40 * i / n, 0.0 - 0.006 * (i % 2)) for i in range(n + 1)]
    w(zahn + [(0.40, 0.045), (0.0, 0.115)], 0.02, 0.36, "stahl", -4, 0.004)
    w([spline([(0.03, 0.12), (-0.01, 0.135), (-0.08, 0.125), (-0.115, 0.06), (-0.10, 0.0), (-0.05, -0.02), (0.02, 0.0)], 6).tolist()], 0.02, 0.36, "buche", -4, 0.022,
      holes=[[spline([(-0.03, 0.085), (-0.075, 0.075), (-0.075, 0.035), (-0.03, 0.03)], 5, closed=True).tolist()]])
    # hammer
    w([(-0.011, 0.0), (0.011, 0.0), (0.009, 0.24), (-0.009, 0.24)], 0.62, 0.20, "buche", 3, 0.018)
    w([(-0.065, 0.236), (-0.060, 0.262), (0.028, 0.266), (0.030, 0.272), (0.052, 0.272), (0.052, 0.230), (0.030, 0.230), (0.028, 0.236)], 0.62, 0.20, "eisen", 3, 0.026)
    # square
    w([(0, 0), (0.17, 0), (0.17, 0.028), (0.028, 0.028), (0.028, 0.24), (0, 0.24)], 0.75, 0.21, "messing", 0, 0.006)
    # pliers
    for s in (-1, 1):
        w([spline([(0.0, 0.125), (s * 0.017, 0.115), (s * 0.020, 0.085), (s * 0.030, 0.045), (s * 0.026, 0.0)], 6).tolist(), spline([(s * 0.016, 0.0), (s * 0.018, 0.045), (s * 0.006, 0.09), (-s * 0.010, 0.12)], 6).tolist(),
           spline([(-s * 0.012, 0.135), (-s * 0.014, 0.160), (-s * 0.002, 0.185)], 5).tolist()], 0.06, 0.10, "eisen", 0, 0.010 + 0.002 * s)
    # spanner
    w([spline([(-0.010, 0.0), (-0.008, 0.14), (-0.024, 0.165), (-0.026, 0.195), (-0.012, 0.212)], 5).tolist(), (-0.010, 0.180), (0.010, 0.180), spline([(0.012, 0.212), (0.026, 0.195), (0.024, 0.165), (0.008, 0.14), (0.010, 0.0)], 5).tolist()], 0.18, 0.06, "stahl", 6, 0.009)
    # brace
    p = [(0.36, 0.30), (0.36, 0.24), (0.41, 0.225), (0.41, 0.155), (0.36, 0.14), (0.36, 0.06)]
    g.append(tube(spline([(x0 + a, y - 0.03, z0 + b) for a, b in p], 5), 0.0055, 12, mat="eisen", w=0.9))
    g.append(cyl(0.015, 0.05, (x0 + 0.41, y - 0.03, z0 + 0.165), "buche", w=0.9))
    g.append(lathe([(0, 0), (0.012, 0), [(0.012, 0.0), (0.030, 0.012), (0.026, 0.024), (0, 0.030)]], 30, "buche"))
    g[-1:] = move(g[-1], (x0 + 0.36, y - 0.03, z0 + 0.295))
    # rack with chisels
    g.append(box(0.36, 0.045, 0.022, (x0 + 0.66, y - 0.0225, z0 + 0.02), "buche"))
    for i in range(6):
        x = x0 + 0.52 + i * 0.056
        L = 0.075 + 0.006 * i
        g.append(lathe([(0, 0), (0.006, 0), [(0.007, 0.0), (0.011, 0.03), (0.009, 0.055), (0.011, 0.075)], (0, 0.080)], 20, "buche" if i % 2 else "rot"))
        g[-1:] = move(g[-1], (x, y - 0.024, z0 + 0.042))
        g.append(box(0.006 + 0.002 * i, 0.003, L, (x, y - 0.024, z0 + 0.020 - L), "stahl", w=0.8))
    # nails
    for a, b in ((0.02, 0.47), (0.36, 0.33)):
        g.append(cyl(0.0035, 0.016, (x0 + a, y, z0 + b), "eisen", (0, -1, 0), 12, w=0.6))
    return g


# ---------------------------------------------------------------- attic

def balken(p, q, b=0.13, h=0.16, up=(0, 0, 1), mat="nussbaum", seed=0, **k):
    """Hewn beam from p to q with some grain on its visible sides."""
    rng = np.random.default_rng(seed)
    p, q = A(p), A(q)
    m = sweep([(-b / 2, -h / 2), (b / 2, -h / 2), (b / 2, h / 2), (-b / 2, h / 2)], [p, q], up=up, mat=mat, step=0.12, **k)
    d = norm(q - p)
    s = norm(np.cross(A(up), d))
    u = np.cross(d, s)
    for n, c, w in ((s, b / 2, u * h), (-s, b / 2, u * h), (u, h / 2, s * b), (-u, h / 2, s * b)):
        m.curves += t.grain(p + n * c - w / 2, q - p, w, n, 3, rng, w=0.9)
    # hatching slanted across the beam
    m.H = norm(d * 0.55 + np.cross(m.N, d) * 0.83)
    return m


def standuhr(H=1.85, mat="nussbaum", zeit=(302, 48)):
    """Longcase clock, facing −Y; the dial has ticks only."""
    k = H / 1.85
    g = [box(0.44, 0.26, 0.07, (0, 0, 0), mat), box(0.40, 0.24, 0.36, (0, 0, 0.07), mat), box(0.44, 0.26, 0.035, (0, 0, 0.43), mat), box(0.30, 0.19, 0.76, (0, 0, 0.465), mat),
         box(0.44, 0.26, 0.04, (0, 0, 1.225), mat), box(0.40, 0.24, 0.40, (0, 0, 1.265), mat)]
    g += stehend([(-0.23, 0), (0.23, 0), (0.23, 0.03), spline([(0.23, 0.03), (0.12, 0.06), (0.05, 0.15), (0, 0.165), (-0.05, 0.15), (-0.12, 0.06), (-0.23, 0.03)], 7).tolist()], 0.25, (0, 0.125, 1.665), mat=mat)
    g.append(ball(0.022, (0, -0.02, 1.85), "messing"))
    # door with a pane, pendulum behind
    y = -0.0955
    g[3].curves += [t.line([(a, y, b) for a, b in rechteck(-0.115, 0.51, 0.115, 1.18)], (0, -1, 0), w=1.0, closed=True), t.line([(a, y, b) for a, b in rechteck(-0.075, 0.56, 0.075, 1.13)], (0, -1, 0), w=0.8, closed=True)]
    g += [cyl(0.045, 0.004, (0.022, y, 0.68), "messing", (0, -1, 0), 36), box(0.007, 0.004, 0.40, (0.010, y - 0.002, 0.72), "messing", w=0.7)]
    g[1].curves.append(t.line([(a, -0.1205, b) for a, b in rechteck(-0.15, 0.12, 0.15, 0.38)], (0, -1, 0), w=0.8, closed=True))
    # dial
    yy = -0.121
    d = lathe([(0, 0), (0.152, 0), (0.152, 0.012), (0.142, 0.012), (0.140, 0.004), (0, 0.004)], 72, "creme")
    for i in range(12):
        a = math.radians(30 * i)
        d.curves.append(t.line([(0.108 * math.cos(a), 0.108 * math.sin(a), 0.0045), (0.130 * math.cos(a), 0.130 * math.sin(a), 0.0045)], (0, 0, 1), w=1.3 if i % 3 == 0 else 0.8))
    d.curves += [t.circle((0, 0, 0.0042), (0, 0, 1), 0.100, w=0.7), t.spot((0, 0, 0.0046), (0, 0, 1), 0.008)]
    for a, L, w in ((zeit[0], 0.062, 0.006), (zeit[1], 0.095, 0.004)):
        a = math.radians(90 - a)
        c, s = math.cos(a), math.sin(a)
        d.curves.append(Curve(A([(-s * w - c * 0.012, c * w - s * 0.012, 0.005), (c * L, s * L, 0.005), (s * w - c * 0.012, -c * w - s * 0.012, 0.005)]), n1=np.tile([0, 0, 1.0], (3, 1)), closed=True, kind="fleck"))
    g += move(d, (0, yy, 1.465), rot(90, 0, 0))
    return move(g, s=k)


def globus(r=0.17):
    """Terrestrial globe in a brass meridian, turned foot."""
    ax = norm(A([0.39, 0, 0.92]))
    z = 0.13 + r + 0.05
    m = ball(r, (0, 0, 0), "petrol", ax)
    rng = np.random.default_rng(12)
    R = align(ax)
    P = lambda lon, lat: np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], -1) @ R.T * (r + 0.0006)
    for lat in (-0.42, 0.0, 0.42, 0.85):
        a = np.linspace(0, 2 * np.pi, 90)
        q = P(a, np.full(90, lat))
        m.curves.append(Curve(q, n1=norm(q), kind="fein", w=0.55, closed=True))
    for lon in np.arange(0, 2 * np.pi, np.pi / 6):
        a = np.linspace(-1.35, 1.35, 40)
        q = P(np.full(40, lon), a)
        m.curves.append(Curve(q, n1=norm(q), kind="fein", w=0.5))
    # invented continents
    for lon, lat, s in ((-1.75, 0.42, 0.42), (-1.45, -0.32, 0.33), (-0.6, 0.5, 0.36), (-0.55, -0.18, 0.40), (-2.7, 0.3, 0.3), (0.5, 0.2, 0.45), (2.2, 0.0, 0.5)):
        a = np.linspace(0, 2 * np.pi, 70)
        k = s * (1 + sum(rng.normal() * 0.17 / (j ** 0.6) * np.cos(j * a + rng.uniform(0, 6)) for j in range(2, 9)))
        q = P(lon + k * np.cos(a) / math.cos(lat), lat + 0.85 * k * np.sin(a))
        m.curves.append(Curve(q, n1=norm(q), kind="fein", w=1.15, closed=True))
    g = move(m, (0, 0, z))
    a = np.linspace(-np.pi / 2 - 0.12, np.pi / 2 + 0.12, 50)
    s = norm(np.cross(ax, [0, 1, 0]))
    ring = A([0, 0, z]) + (r + 0.018) * (np.sin(a)[:, None] * ax - np.cos(a)[:, None] * -s)
    g.append(sweep([(-0.009, -0.004), (0.009, -0.004), (0.009, 0.004), (-0.009, 0.004)], ring, up=(0, 1, 0), mat="messing"))
    for e in (1, -1):
        g.append(tube([ax * e * r + [0, 0, z], ax * e * (r + 0.030) + [0, 0, z]], 0.005, 10, mat="messing"))
    g.append(lathe([(0, 0), (0.10, 0), (0.10, 0.012), [(0.10, 0.012), (0.075, 0.026), (0.030, 0.034), (0.018, 0.055), (0.028, 0.075), (0.016, 0.095), (0.020, 0.13)], (0, 0.135)], 60, "nussbaum"))
    return g


def boxhandschuh():
    """Glove pointing along +X, wrist at the origin."""
    def sdf(p):
        f = np.linalg.norm((p - [0.155, 0, 0.004]) / [1.12, 0.86, 1.0], axis=-1) - 0.082
        b = t.capsule(p, (0.02, 0, 0), (0.12, 0, 0), 0.052, 0.074)
        d = t.capsule(p, (0.075, -0.040, 0.058), (0.165, -0.052, 0.080), 0.026, 0.030)
        return smin(smin(f, b, 0.03), d, 0.008) * 0.86
    m = rings(surface(sdf, (-0.05, -0.12, -0.12), (0.28, 0.12, 0.14), 0.007, "rot"), (1, 0, 0.05))
    m = m[0] if isinstance(m, list) else m
    g = [m, lathe([(0, 0), (0.050, 0), [(0.050, 0), (0.056, 0.03), (0.051, 0.06)], (0, 0.06)], 48, "creme")]
    g[1:] = move(g[1], (-0.035, 0, 0), align((1, 0, 0)))
    # seam round the fist, laces
    a = np.linspace(-1.2, 1.9, 30)
    q, n = on(m, np.stack([0.155 + 0.09 * np.cos(a), np.full(30, -0.030), 0.085 * np.sin(a)], 1))
    m.curves.append(Curve(q, n1=n, kind="fein", w=0.8))
    for i in range(3):
        x = 0.035 + i * 0.016
        q, n = on(m, np.stack([np.linspace(x, x + 0.012, 6), np.full(6, -0.06), np.linspace(-0.018, 0.018, 6)], 1))
        m.curves.append(Curve(q, n1=n, kind="fein", w=1.0))
    return g


def scherenarm(L=1.0, n=5, h=0.13):
    """Lazy tongs along +X in the x/z plane, centred on z = 0."""
    g = []
    s = L / n
    for i in range(n):
        for e in (1, -1):
            p, q = A([i * s, 0.006 * e, -h / 2 * e]), A([(i + 1) * s, 0.006 * e, h / 2 * e])
            d = norm(q - p) * 0.010
            g.append(sweep([(-0.0035, -0.010), (0.0035, -0.010), (0.0035, 0.010), (-0.0035, 0.010)], [p - d, q + d], up=(0.01, 0, 1), mat="eisen", w=0.85))
        for x, z in ((i * s, h / 2), (i * s, -h / 2), ((i + 0.5) * s, 0)):
            g.append(cyl(0.007, 0.006, (x, -0.010, z), "messing", (0, -1, 0), 14, w=0.7))
    return g


def leiter_ende(b=0.42, h=0.75, tief=0.5, sprossen=0.27):
    """Top of a ladder that sticks out of a hatch; leaning back (+Y)."""
    k = 0.24
    g = []
    for s in (-1, 1):
        g.append(balken((s * b / 2, -tief * k, -tief), (s * b / 2, h * k, h), 0.036, 0.066, up=(0, 1, 0), mat="buche", seed=3 + s))
    z = -tief + 0.10
    while z < h - 0.05:
        g.append(tube([(-b / 2 - 0.02, z * k, z), (b / 2 + 0.02, z * k, z)], 0.015, 14, mat="buche"))
        z += sprossen
    return g


# ---------------------------------------------------------------- kitchen

def herd():
    """Enamel range, 1.1 wide, front at y = −0.31, on four curved feet; fire on the left, oven on the right."""
    W, D_, y = 1.10, 0.62, -0.31
    g = [box(W, D_, 0.62, (0, 0, 0.16), "creme"), box(W + 0.05, D_ + 0.04, 0.04, (0, 0, 0.78), "eisen")]
    for x in (-1, 1):
        for yy in (-1, 1):
            f = spline([(0, 0, 0.17), (x * 0.02, 0, 0.10), (-x * 0.012, 0, 0.05), (x * 0.022, 0, 0.0)], 6)
            g.append(tube(f + A([x * (W / 2 - 0.05), yy * (D_ / 2 - 0.05), 0]), 1.0, 14, mat="eisen", radii=np.linspace(0.030, 0.014, len(f))))
    def tuer(x0, z0, x1, z1, griff):
        out = [box(x1 - x0, 0.022, z1 - z0, ((x0 + x1) / 2, y - 0.011, z0), "creme")]
        out[0].curves.append(t.line([(a, y - 0.0225, b) for a, b in rechteck(x0 + 0.022, z0 + 0.022, x1 - 0.022, z1 - 0.022)], (0, -1, 0), w=0.8, closed=True))
        if griff:
            c = ((x0 + x1) / 2, z1 - 0.05)
            out.append(tube([(c[0] - 0.08, y - 0.055, c[1]), (c[0] + 0.08, y - 0.055, c[1])], 0.008, 12, mat="messing"))
            for s in (-1, 1):
                out.append(tube([(c[0] + s * 0.065, y - 0.02, c[1]), (c[0] + s * 0.065, y - 0.055, c[1])], 0.005, 10, mat="messing", w=0.8))
        return out
    g += tuer(-0.02, 0.24, 0.50, 0.70, True) + tuer(-0.50, 0.50, -0.08, 0.70, True) + tuer(-0.50, 0.24, -0.08, 0.45, False)
    # air slots in the ash door
    for i in range(6):
        x = -0.40 + i * 0.045
        g[-1].curves.append(Curve(A([(x, y - 0.023, 0.31), (x + 0.012, y - 0.023, 0.31), (x + 0.012, y - 0.023, 0.38), (x, y - 0.023, 0.38)]), n1=np.tile([0, -1.0, 0], (4, 1)), closed=True, kind="fleck"))
    # oven thermometer
    g.append(cyl(0.036, 0.012, (0.24, y - 0.022, 0.55), "messing", (0, -1, 0), 36))
    g[-1].curves += [t.circle((0.24, y - 0.0345, 0.55), (0, -1, 0), 0.028, w=0.7), t.line([(0.24, y - 0.035, 0.55), (0.258, y - 0.035, 0.568)], (0, -1, 0), w=1.2)]
    # brass rail all along the front
    g.append(tube([(-W / 2 - 0.01, y - 0.075, 0.765), (W / 2 + 0.01, y - 0.075, 0.765)], 0.0095, 14, mat="messing"))
    for x in (-W / 2 + 0.04, W / 2 - 0.04):
        g.append(tube([(x, y, 0.765), (x, y - 0.075, 0.765)], 0.007, 10, mat="messing", w=0.8))
    # rings of the hotplates
    for x in (-0.28, 0.24):
        for r in (0.13, 0.09, 0.05):
            g[1].curves.append(t.circle((x, -0.02, 0.8203), (0, 0, 1), r, 64, w=0.8))
    # stove pipe
    p = [(0.36, 0.18, 0.80), (0.36, 0.18, 1.75), (0.36, 0.20, 1.86), (0.36, 0.30, 1.92), (0.36, 0.60, 1.92)]
    g.append(tube(np.concatenate([[p[0]], spline(p[1:4], 6), [p[4]]]), 0.062, 40, mat="eisen", w=0.9))
    for z in (0.83, 1.30, 1.70):
        g.append(cyl(0.067, 0.022, (0.36, 0.18, z), "eisen", w=0.8))
    return g


def kessel(mat="kupfer"):
    g = [lathe([(0, 0), (0.095, 0), [(0.095, 0.0), (0.112, 0.045), (0.100, 0.10), (0.060, 0.138)], (0.056, 0.140), [(0.056, 0.140), (0.030, 0.150), (0, 0.153)]], 72, mat), ball(0.012, (0, 0, 0.163), "bakelit")]
    s = spline([(0.095, 0, 0.055), (0.140, 0, 0.075), (0.158, 0, 0.125), (0.178, 0, 0.140)], 7)
    g.append(tube(s, 1.0, 20, mat=mat, radii=np.linspace(0.026, 0.011, len(s))))
    a = np.radians(np.linspace(10, 170, 30))
    g.append(tube(np.stack([0.085 * np.cos(a), 0 * a, 0.115 + 0.125 * np.sin(a)], 1), 0.0055, 12, mat="messing"))
    return g


def pfanne(r=0.11, L=0.24, tief=0.045, mat="kupfer"):
    """Pan hanging on its handle at the origin, bottom towards the viewer (−Y)."""
    z = -L - r
    g = move(lathe([(0, 0), (r * 0.86, 0), [(r * 0.86, 0), (r * 0.97, tief * 0.4), (r, tief)], (r * 0.95, tief), (r * 0.8, 0.004), (0, 0.004)], 72, mat), (0, -tief - 0.012, z), rot(-90, 0, 0))
    g += stehend([(-0.010, -L - 0.01), (0.010, -L - 0.01), (0.007, -0.05), [(0.012, -0.02), (0.009, 0.004), (0, 0.012), (-0.009, 0.004), (-0.012, -0.02)], (-0.007, -0.05)], 0.005, (0, -0.012, 0), mat="eisen")
    g[-1].curves.append(t.spot((0, -0.0175, -0.004), (0, -1, 0), 0.0045))
    return g


def kraeuter(L=0.30, seed=1, n=26, mat="gruen"):
    """Bunch of herbs hanging head down from the origin."""
    rng = np.random.default_rng(seed)
    g = [tube([(0, 0, 0), (0, 0, -0.07)], 0.0018, 8, mat="stoff", w=0.6)]
    def sdf(p):
        z = p[..., 2]
        s = np.clip((-0.10 - z) / (L - 0.10), 0, 1)
        r = 0.014 + 0.052 * np.sin(s * 2.6) ** 1.3
        th = np.arctan2(p[..., 1], p[..., 0])
        w = 0.010 * np.sin(5 * th + z * 60) * np.sin(z * 75 + 2 * th) * (s > 0.02)
        return np.maximum(np.hypot(p[..., 0], p[..., 1]) - r - w, np.maximum(z + 0.10, -L - z)) * 0.6
    m = surface(sdf, (-0.09, -0.09, -L - 0.02), (0.09, 0.09, -0.08), 0.007, mat)
    m.outline = False
    # leaves: short pointed strokes all over the bunch
    for i in range(n * 5):
        s = rng.uniform(0.02, 1.0)
        th = rng.uniform(np.pi, 2 * np.pi)
        r = 0.014 + 0.052 * np.sin(s * 2.6) ** 1.3 + rng.uniform(0.0, 0.010)
        p = A([r * math.cos(th), r * math.sin(th), -0.10 - s * (L - 0.10)])
        d = norm(A([math.cos(th) * 0.55, math.sin(th) * 0.4, -1.0]) + rng.normal(size=3) * 0.18)
        q = norm(np.cross(d, [0, 1, 0.0])) * rng.uniform(0.003, 0.0055)
        l = rng.uniform(0.018, 0.030)
        b = spline([p, p + d * l * 0.45 + q, p + d * l], 4)
        c = spline([p + d * l, p + d * l * 0.45 - q, p], 4)
        m.curves.append(t.line(np.concatenate([b, c[1:]]), (0, -1, 0), w=0.75))
    g.append(m)
    for i in range(7):  # stalks above the string
        a = rng.uniform(-0.2, 0.2)
        g.append(tube([(0.003 * i - 0.010, -0.004, -0.115), (0.003 * i - 0.010 + a * 0.05, -0.004, -0.115 + rng.uniform(0.035, 0.055))], 0.0014, 6, mat="gruen", w=0.6))
    g.append(cyl(0.0145, 0.012, (0, 0, -0.108), "stoff", w=0.8))
    return g


def hocker(h=0.46, r=0.165, mat="buche"):
    g = [lathe([(0, h - 0.03), (r - 0.008, h - 0.03), [(r - 0.008, h - 0.03), (r, h - 0.02), (r, h - 0.008), (r - 0.008, h)], (0, h)], 72, mat)]
    for i in range(4):
        a = math.radians(45 + 90 * i)
        c, s = math.cos(a), math.sin(a)
        p = spline([(c * r * 0.62, s * r * 0.62, h - 0.03), (c * r * 0.82, s * r * 0.82, h * 0.5), (c * r * 1.08, s * r * 1.08, 0.0)], 6)
        g.append(tube(p, 1.0, 16, mat=mat, radii=np.interp(np.linspace(0, 1, len(p)), [0, 0.5, 1], [0.017, 0.019, 0.013])))
    for z, k in ((0.17, 0.955),):
        q = [(math.cos(math.radians(45 + 90 * i)) * r * k, math.sin(math.radians(45 + 90 * i)) * r * k, z) for i in range(4)]
        for a, b in zip(q, q[1:] + q[:1]):
            g.append(tube([a, b], 0.009, 12, mat=mat, w=0.85))
    g[0].curves += t.grain((-r * 0.7, -r * 0.6, h), (r * 1.4, 0, 0), (0, r * 1.2, 0), (0, 0, 1), 5)
    return g


def geschirrschrank(W=0.95, H=1.95):
    """Dresser: cupboard below, open shelves with plates above. Front at y = −0.25."""
    m = "buche"
    g = [box(W, 0.50, 0.86, (0, 0, 0), m), box(W + 0.05, 0.54, 0.035, (0, 0, 0.86), m), box(W, 0.02, H - 0.9, (0, 0.24, 0.895), m)]
    for x in (-1, 1):
        g.append(box(0.03, 0.28, H - 0.9, (x * (W / 2 - 0.015), 0.10, 0.895), m))
    for z in (1.22, 1.54):
        g.append(box(W - 0.06, 0.24, 0.025, (0, 0.12, z), m))
    g.append(box(W + 0.07, 0.34, 0.05, (0, 0.08, H), m))
    for s in (-1, 1):
        g.append(box(W / 2 - 0.05, 0.016, 0.52, (s * W / 4, -0.258, 0.08), m))
        g[-1].curves.append(t.line([(s * W / 4 + a, -0.2665, b) for a, b in rechteck(-W / 4 + 0.075, 0.14, W / 4 - 0.075, 0.54)], (0, -1, 0), w=0.8, closed=True))
        g.append(box(W / 2 - 0.05, 0.016, 0.17, (s * W / 4, -0.258, 0.64), m))
        g += move(lathe([(0, 0), [(0.007, 0), (0.014, 0.014), (0.010, 0.022), (0, 0.024)]], 20, "messing"), (s * W / 4, -0.266, 0.725), align((0, -1, 0)))
        g += move(lathe([(0, 0), [(0.007, 0), (0.014, 0.014), (0.010, 0.022), (0, 0.024)]], 20, "messing"), (s * 0.06, -0.266, 0.40), align((0, -1, 0)))
    for z, r in ((1.245, 0.105), (1.565, 0.115)):
        for x in np.arange(-W / 2 + 0.14, W / 2 - 0.10, r * 2.05):
            g += move(t2.teller(r), (x, 0.170, z + r * 0.985), rot(76, 0, 0))
    g += move(teetasse(1.1), (-0.22, -0.04, 0.895)) + move(teetasse(1.1), (0.05, -0.02, 0.895), rot(0, 0, 40))
    return g


# ---------------------------------------------------------------- laboratory

def kolben(art="erlen", h=0.20, pigment=("petrol", 0.9), fuell=0.45):
    """Flask of glass with a coloured filling; `glas` meshes are drawn as see-through."""
    if art == "erlen":
        prof = [(0, 0), (0.055, 0), [(0.055, 0), (0.060, 0.008), (0.018, 0.13), (0.016, 0.19)], (0.021, 0.20)]
        f = lambda z: np.interp(z, [0, 0.008, 0.13, 0.19], [0.055, 0.058, 0.017, 0.015])
        H = 0.20
    elif art == "rund":
        prof = [(0, 0), [(0.065 * math.sin(a), 0.065 - 0.065 * math.cos(a)) for a in np.linspace(0, 2.86, 26)] + [(0.017, 0.15), (0.016, 0.22)], (0.021, 0.225)]
        f = lambda z: np.sqrt(np.maximum(0.064 ** 2 - (z - 0.065) ** 2, 1e-6))
        H = 0.225
    else:  # cylinder
        prof = [(0, 0), (0.040, 0), (0.040, 0.006), (0.021, 0.010), (0.021, 0.24), (0.025, 0.245)]
        f = lambda z: np.full_like(z, 0.0205)
        H = 0.245
    m = lathe(prof, 60, "glas", w=0.9)
    m.name = "hohl"
    g = [m]
    z0 = 0.012 if art == "mess" else 0.002
    z = np.linspace(z0, H * fuell, 12)
    r = np.maximum(f(z), 0.004)
    l = lathe([(0, z0), [(float(a), float(b)) for a, b in zip(r, z)], (0, float(z[-1]))], 60, "fluessig", w=0.8)
    g.append(l)
    return move(g, s=h / H)


def stativ(h=0.42):
    g = [box(0.16, 0.10, 0.014, (0, 0, 0), "eisen"), tube([(-0.055, 0, 0.014), (-0.055, 0, h)], 0.005, 12, mat="stahl"), tube([(-0.055, 0, h * 0.62), (0.03, 0, h * 0.62)], 0.004, 10, mat="stahl", w=0.8)]
    a = np.linspace(0, 2 * np.pi, 41)[:-1]
    g.append(tube(np.stack([0.052 + 0.024 * np.cos(a), 0.024 * np.sin(a), np.full(40, h * 0.62)], 1), 0.0035, 10, closed=True, mat="stahl", w=0.8))
    g.append(box(0.022, 0.022, 0.022, (-0.055, 0, h * 0.62 - 0.011), "messing", w=0.8))
    return g


def spule(r=0.085, h=0.42, n=17):
    """Copper coil on a wooden core between two round plates, brass ball on top."""
    g = [lathe([(0, 0), (r * 1.35, 0), (r * 1.35, 0.022), (0, 0.022)], 60, "nussbaum"), cyl(r * 0.92, h, (0, 0, 0.022), "buche"), lathe([(0, 0), (r * 1.22, 0), (r * 1.22, 0.018), (0, 0.018)], 60, "nussbaum")]
    g[2:] = move(g[2], (0, 0, h + 0.022))
    for i in range(n):
        a = np.linspace(0, 2 * np.pi, 49)[:-1]
        z = 0.034 + (h - 0.024) * (i + 0.5) / n
        g.append(tube(np.stack([r * np.cos(a), r * np.sin(a), z + 0.0 * a], 1), h / n * 0.44, 10, closed=True, mat="kupfer", w=0.75))
    g += [tube([(0, 0, h + 0.04), (0, 0, h + 0.10)], 0.007, 12, mat="messing"), ball(0.036, (0, 0, h + 0.13), "messing")]
    return g


def instrument(r=0.075, zeiger=-30):
    """Round gauge facing −Y, centre at the origin, no figures."""
    d = lathe([(0, 0), (r, 0), [(r, 0), (r * 1.02, 0.012), (r * 0.94, 0.022)], (r * 0.86, 0.022), (r * 0.85, 0.012), (0, 0.012)], 64, "messing")
    s = lathe([(0, 0.0125), (r * 0.85, 0.0125)], 64, "creme")
    for i in range(11):
        a = math.radians(210 - 24 * i)
        k = 0.58 if i % 5 == 0 else 0.66
        s.curves.append(t.line([(r * k * math.cos(a), r * k * math.sin(a), 0.013), (r * 0.76 * math.cos(a), r * 0.76 * math.sin(a), 0.013)], (0, 0, 1), w=1.0 if i % 5 == 0 else 0.7))
    a = math.radians(90 - zeiger)
    s.curves += [t.line([(-0.012 * math.cos(a), -0.012 * math.sin(a), 0.0135), (r * 0.70 * math.cos(a), r * 0.70 * math.sin(a), 0.0135)], (0, 0, 1), w=1.7), t.spot((0, 0, 0.0135), (0, 0, 1), r * 0.08)]
    return move([d, s], (0, 0, 0), rot(90, 0, 0))


def schalttafel(W=0.95, H=0.95):
    """Slate board with gauges, knife switches and a row of lamps; front at y = 0, bottom at z = 0."""
    g = [box(W, 0.035, H, (0, 0.0175, 0), "bakelit"), box(W + 0.05, 0.05, 0.035, (0, 0.012, H), "messing", w=0.9), box(W + 0.05, 0.05, 0.035, (0, 0.012, -0.035), "messing", w=0.9)]
    for x, z, r, w in ((-0.29, 0.74, 0.105, -52), (0.0, 0.74, 0.105, 35), (0.29, 0.74, 0.105, 78), (-0.35, 0.49, 0.06, 20), (-0.17, 0.49, 0.06, -15)):
        g += move(instrument(r, w), (x, 0, z))
    for i in range(3):  # knife switches
        x = 0.06 + i * 0.145
        g.append(box(0.085, 0.012, 0.20, (x, -0.006, 0.40), "creme", w=0.8))
        auf = i == 1
        for z in (0.435, 0.555):
            g.append(box(0.040, 0.022, 0.018, (x, -0.022, z), "messing", w=0.8))
        q = A([x, -0.030, 0.445])
        d = norm(A([0, -1.0, 0.55])) if auf else A([0, 0, 1.0])
        for s in (-0.014, 0.014):
            g.append(tube([q + [s, 0, 0], q + d * 0.13 + [s, 0, 0]], 0.0035, 10, mat="kupfer", w=0.8))
        g.append(tube([q + d * 0.13 - [0.022, 0, 0], q + d * 0.13 + [0.022, 0, 0]], 0.0045, 10, mat="kupfer", w=0.8))
        g.append(tube([q + d * 0.13, q + d * 0.19], 0.009, 14, mat="dunkel", w=0.9))
    for i in range(7):  # signal lamps
        g += move(lathe([(0, 0), (0.021, 0), (0.021, 0.008), [(0.015, 0.008), (0.012, 0.020), (0, 0.026)]], 30, "messing" if i % 3 else "rot"), (-0.36 + i * 0.12, 0, 0.28), align((0, -1, 0)))
    for i in range(4):  # rotary knobs
        x = -0.30 + i * 0.20
        k = lathe([(0, 0), (0.034, 0), (0.030, 0.022), (0, 0.022)], 40, "dunkel")
        g += move(k, (x, 0, 0.13), align((0, -1, 0)))
        a = math.radians((40, 95, 150, 70)[i])
        g[-1].curves.append(t.line([(x, -0.0225, 0.13), (x + 0.027 * math.cos(a), -0.0225, 0.13 + 0.027 * math.sin(a))], (0, -1, 0), w=1.4))
    return g


def eimer(r=0.13, h=0.25, sand=True):
    g = [lathe([(0, 0), (r * 0.74, 0), (r, h), (r * 1.04, h), (r * 1.04, h - 0.012), (r * 0.985, h - 0.014), (r * 0.72, 0.010), (0, 0.010)], 64, "rot")]
    g[0] = lathe([(0, 0), (r * 0.74, 0), (r, h), (r * 1.05, h + 0.004), (r * 0.97, h + 0.004), (r * 0.93, h * 0.80), (0, h * 0.80)], 64, "rot")
    for k in (0.32, 0.66):
        g[0].curves.append(t.circle((0, 0, h * k), (0, 0, 1), r * (0.74 + 0.26 * k) + 0.0006, 72, w=0.9, off=0))
        g[0].curves[-1].n1 = norm(g[0].curves[-1].pts * [1, 1, 0])
    if sand:
        a = lambda u, v: (r * 0.94 * u * np.cos(v * 2 * np.pi), r * 0.94 * u * np.sin(v * 2 * np.pi), h * 0.82 + 0.052 * (1 - u ** 1.6) + 0.004 * np.sin(9 * u + 5 * v * 2 * np.pi) * u * (1 - u) * 4)
        s = sheet(a, 20, 50, "sand", borders=False)
        rng = np.random.default_rng(2)
        for _ in range(26):
            u, v = rng.uniform(0.1, 0.95), rng.uniform(0, 1)
            p = A(a(u, v)) + [0, 0, 0.001]
            s.curves.append(t.spot(p, (0, 0, 1), 0.0016))
        g.append(s)
    w = np.radians(np.linspace(0, 180, 40))
    g.append(tube(np.stack([r * 1.03 * np.cos(w), -0.35 * r * np.sin(w), h - 0.02 + 0.35 * r * np.sin(w) * -1.4], 1) if False else np.stack([r * 1.04 * np.cos(w), -r * 1.10 * np.sin(w), h - 0.012 - 0.10 * np.sin(w)], 1), 0.0035, 10, mat="eisen", w=0.8))
    return g


def haengelampe(at, kabel=1.2, r=0.17):
    """Enamel shade with a bare bulb, hanging from above."""
    g = [lathe([[(r, 0.0), (r * 0.92, 0.045), (r * 0.55, 0.085), (0.045, 0.115)], (0.034, 0.120), (0.034, 0.165), (0.010, 0.175), (0.006, 0.175)], 72, "petrol"),
         lathe([[(r * 0.99, 0.0), (r * 0.90, 0.043), (r * 0.53, 0.082), (0.0, 0.112)]], 72, "creme")]
    g[1].N = -g[1].N
    g[1].curves = []
    g.append(lathe([[(0, -0.028), (0.018, -0.022), (0.029, 0.004), (0.022, 0.034), (0.013, 0.055)], (0.013, 0.08)], 40, "papier"))
    g.append(tube([(0, 0, 0.17), (0, 0, 0.17 + kabel)], 0.0035, 10, mat="eisen", w=0.8))
    return move(g, at)


def tuer(W=0.86, H=2.0):
    """Panelled door in its frame, facing −Y, front at y = 0."""
    g = [box(W, 0.04, H, (0, 0.03, 0), "buche")]
    for x0, z0, x1, z1 in ((-0.33, 0.14, -0.04, 0.80), (0.04, 0.14, 0.33, 0.80), (-0.33, 0.98, -0.04, 1.85), (0.04, 0.98, 0.33, 1.85)):
        for e in (0, 0.022):
            g[0].curves.append(t.line([(a, 0.0095, b) for a, b in rechteck(x0 + e, z0 + e, x1 - e, z1 - e)], (0, -1, 0), w=0.9 if e == 0 else 0.6, closed=True))
    for s in (-1, 1):
        g.append(box(0.09, 0.06, H + 0.09, (s * (W / 2 + 0.045), 0.0, 0), "buche"))
    g.append(box(W + 0.18, 0.06, 0.09, (0, 0, H), "buche"))
    g += move(lathe([(0, 0), (0.022, 0), (0.022, 0.006), (0.008, 0.010), (0.008, 0.035), [(0.012, 0.038), (0.026, 0.052), (0.020, 0.068), (0, 0.074)]], 30, "messing"), (-0.385, 0.01, 1.02), align((0, -1, 0)))
    return g


def labortisch(L=2.4, T=0.75, mat="buche"):
    """Top at z = 0."""
    g = [t.board(L, T, 0.05, (0, 0, -0.05), mat, 9, np.random.default_rng(4))]
    for x in np.linspace(-L / 2 + 0.3, L / 2 - 0.3, 4):
        g.append(box(0.54, 0.02, 0.16, (x, -T / 2 + 0.05, -0.225), mat))
        g += move(lathe([(0, 0), [(0.008, 0), (0.016, 0.014), (0.010, 0.024), (0, 0.026)]], 20, "messing"), (x, -T / 2 + 0.04, -0.145), align((0, -1, 0)))
    g.append(box(L - 0.06, T - 0.12, 0.2, (0, 0.02, -0.25), mat, outline=False, w=0.6))
    for x in (-L / 2 + 0.06, 0.0, L / 2 - 0.06):
        for y in (-T / 2 + 0.07, T / 2 - 0.07):
            g.append(box(0.07, 0.07, 0.65, (x, y, -0.90), mat))
    return g


# ---------------------------------------------------------------- observatory

def teleskop(alt=50, az=20, L=2.3, r=0.155):
    """Large refractor: column, axis, counterweight, brass-bound tube. az = compass direction from +Y towards +X."""
    d = A([math.sin(math.radians(az)) * math.cos(math.radians(alt)), math.cos(math.radians(az)) * math.cos(math.radians(alt)), math.sin(math.radians(alt))])
    seit = norm(np.cross(d, [0, 0, 1]))  # to the right of the view direction
    g = [lathe([(0, 0), (0.34, 0), (0.34, 0.05), [(0.34, 0.05), (0.25, 0.08), (0.17, 0.16), (0.135, 0.34), (0.12, 0.75), (0.13, 0.98)], (0.18, 1.0), (0.18, 1.05), (0, 1.05)], 72, "lack")]
    c = A([0, 0, 1.24])
    for i in range(8):
        a = 2 * np.pi * i / 8
        g.append(cyl(0.013, 0.014, (0.30 * math.cos(a), 0.30 * math.sin(a), 0.05), "messing", w=0.7, seg=6))
    # fork head and declination axis
    g.append(lathe([(0, 1.05), (0.105, 1.05), [(0.105, 1.05), (0.115, 1.14), (0.10, 1.24)], (0.10, 1.36), [(0.10, 1.36), (0.07, 1.40), (0, 1.41)]], 60, "lack"))
    o = c - seit * 0.30  # tube axis passes left of the column
    g.append(tube([c + seit * 0.62, o], 0.052, 32, mat="stahl"))
    g.append(tube([c + seit * 0.10, c + seit * 0.17], 0.085, 40, mat="messing"))
    g.append(tube([c - seit * 0.10, c - seit * 0.17], 0.095, 40, mat="messing"))
    for s0, R in ((0.44, 0.17), (0.545, 0.14)):
        g.append(tube([c + seit * s0, c + seit * (s0 + 0.085)], R, 48, mat="eisen"))
    # setting circle with ticks
    e = c - seit * 0.175
    k = lathe([(0, 0), (0.19, 0), (0.19, 0.012), (0, 0.012)], 80, "messing")
    for i in range(48):
        a = 2 * np.pi * i / 48
        rr = 0.163 if i % 4 else 0.150
        for z, n in ((-0.0004, -1), (0.0124, 1)):
            k.curves.append(t.line([(rr * math.cos(a), rr * math.sin(a), z), (0.182 * math.cos(a), 0.182 * math.sin(a), z)], (0, 0, n), w=0.6))
    g += move(k, e, align(seit))
    # the tube: profile along d, starting at the eyepiece
    v = -0.42 * L
    p = [(0, 0), (0.030, 0), (0.030, 0.03), (0.022, 0.035), (0.022, 0.12), (0.052, 0.125), (0.052, 0.26), (0.075, 0.27), (0.075, 0.33), (r * 0.80, 0.36), (r * 0.80, 0.40)]
    m = lathe(p, 60, "messing")
    g += move(m, o + d * (v - 0.40), align(d, seit))
    body = lathe([(r * 0.82, 0), (r * 0.90, 0.0), [(r * 0.90, 0.0), (r, L * 0.5)], [(r, L * 0.5), (r * 1.0, L - 0.30)]], 72, "creme")
    g += move(body, o + d * v, align(d, seit))
    g += move(lathe([(r, 0), (r * 1.17, 0.02), (r * 1.17, 0.30), (r * 1.23, 0.30), (r * 1.23, 0.34), (r * 1.08, 0.34), (r * 1.08, 0.16), (0, 0.16)], 72, "messing"), o + d * (v + L - 0.32), align(d, seit))
    for s0 in (0.02, 0.30, 0.52, 0.80):
        rr = r * (0.90 + 0.10 * min(1, s0 * 2)) + 0.004
        g += move(lathe([(rr - 0.004, 0), (rr + 0.006, 0), (rr + 0.006, 0.045), (rr - 0.004, 0.045)], 72, "messing", w=0.85), o + d * (v + s0 * (L - 0.34)), align(d, seit))
    # finder
    up = norm(np.cross(seit, d))
    f = o + d * (v + 0.05) + up * (r + 0.075)
    g += move(lathe([(0, 0), (0.014, 0), (0.014, 0.05), (0.024, 0.055), (0.026, 0.42), (0.034, 0.43), (0.034, 0.52), (0.028, 0.52), (0.028, 0.47), (0, 0.47)], 40, "messing"), f, align(d, seit))
    for s0 in (0.12, 0.36):
        g.append(tube([f + d * s0, f + d * s0 - up * 0.075], 0.008, 10, mat="messing", w=0.8))
    # focusing wheel
    h = o + d * (v - 0.20)
    for s in (1, -1):
        g.append(tube([h, h + s * seit * 0.095], 0.006, 10, mat="messing", w=0.7))
        g += move(lathe([(0, 0), (0.030, 0), (0.030, 0.012), (0, 0.012)], 30, "messing", w=0.85), h + s * seit * 0.085, align(s * seit))
    return g, dict(d=d, seit=seit, o=o, okular=o + d * (v - 0.40), vorn=o + d * (v + L))


def _strecken(m):
    """Index ranges in which a boolean array is true."""
    k = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(m, int), [0]])))
    return [(i, j) for i, j in zip(k[::2], k[1::2]) if j - i > 1]


def kuppel(R=3.0, z0=1.35, az=14, breite=0.62, rippen=9):
    """Dome from inside with an open slit towards azimuth az (from +Y to +X). → meshes, corner points of the slit."""
    a = math.radians(az)
    d, s = A([math.sin(a), math.cos(a), 0]), A([math.cos(a), -math.sin(a), 0])
    z = A([0, 0, 1.0])
    w = breite / 2 / R
    P = lambda u, phi: (np.multiply.outer(np.sin(u), s) + (np.cos(u) * np.cos(phi))[..., None] * d + (np.cos(u) * np.sin(phi))[..., None] * z) * R + [0, 0, z0]
    g = []
    for lo, hi in ((-np.pi / 2 + 0.02, -math.asin(w)), (math.asin(w), np.pi / 2 - 0.02)):
        def f(u, v, lo=lo, hi=hi):
            q = P(lo + (hi - lo) * u, v * np.pi)
            return q[..., 0], q[..., 1], q[..., 2]
        m = sheet(f, 40, 70, "blech", hatch="v", borders=False, name="luft", outline=False)
        g.append(m)
    # panels between the ribs: seams as thin lines
    for phi in np.linspace(0.12, np.pi - 0.12, 15):
        for lo, hi, m in ((-1.5, -math.asin(w), g[0]), (math.asin(w), 1.5, g[1])):
            m.curves.append(Curve(P(np.linspace(lo, hi, 40), np.full(40, phi)), kind="fein", w=0.65))
    # ribs parallel to the slit
    sec = [(-0.028, -0.05), (0.028, -0.05), (0.028, 0.05), (-0.028, 0.05)]
    for x in np.linspace(-0.86, 0.86, rippen):
        u = math.asin(x)
        if abs(x) < 0.16:
            continue
        ph = np.linspace(0.0, np.pi, 60)
        q = P(np.full(60, u), ph)
        q = (q - [0, 0, z0]) * 0.985 + [0, 0, z0]
        g.append(sweep(sec, q, up=s, mat="stahl", w=0.8, name="luft"))
    rand = []
    for e in (-1, 1):
        u = math.asin(w) * e
        ph = np.linspace(0.0, 1.95, 60)
        q = P(np.full(60, u), ph)
        rand.append(q)
        g.append(sweep([(-0.05, -0.07), (0.05, -0.07), (0.05, 0.07), (-0.05, 0.07)], (q - [0, 0, z0]) * 0.982 + [0, 0, z0], up=s, mat="messing", w=1.0, name="luft"))
    # wall ring below
    b = np.linspace(0, 2 * np.pi, 121)
    g.append(sweep([(-0.06, -0.07), (0.06, -0.07), (0.06, 0.07), (-0.06, 0.07)], np.stack([(R - 0.05) * np.cos(b), (R - 0.05) * np.sin(b), np.full(121, z0)], 1)[:-1], closed_path=True, mat="messing", w=1.0, name="luft"))
    def wd(u, v):
        x = u * 2 * np.pi
        return R * np.cos(x), R * np.sin(x), v * z0
    m = sheet(wd, 90, 6, "putz", borders=False, name="luft", outline=False, hatch="v")
    m.hatch = 0.6
    g.append(m)
    for m in g:  # the near half is open, or one could not look in
        c = m.V[m.T].mean(1)[:, 1]
        m.T, m.P = m.T[c > -1.5], m.P[c > -1.5]
        m.curves = [Curve(q.pts[i:j], None if q.n1 is None else q.n1[i:j], None if q.n2 is None else q.n2[i:j], False, q.kind, q.w) for q in m.curves for i, j in _strecken(q.pts[:, 1] > -1.5)]
    return g, np.concatenate([rand[0], rand[1][::-1]]), P


def kurbelrad(r=0.24):
    """Hand wheel with a crank on a wall bracket, axis −Y, centre at the origin."""
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    g = [tube(np.stack([r * np.cos(a), 0 * a, r * np.sin(a)], 1), 0.015, 16, closed=True, mat="eisen")]
    for i in range(6):
        b = 2 * np.pi * i / 6 + 0.25
        q = spline([(0, 0, 0), (r * 0.5 * math.cos(b + 0.16), 0, r * 0.5 * math.sin(b + 0.16)), (r * math.cos(b), 0, r * math.sin(b))], 7)
        g.append(tube(q, 0.010, 12, mat="eisen", w=0.85))
    g += [cyl(0.042, 0.06, (0, 0.03, 0), "messing", (0, -1, 0), 32), tube([(0, 0, 0), (0, 0.22, 0)], 0.018, 16, mat="stahl")]
    h = A([r * math.cos(0.9), 0, r * math.sin(0.9)])
    g += [tube([h, h + [0, -0.15, 0]], 1.0, 16, mat="buche", radii=[0.016, 0.022]), box(0.10, 0.05, 0.34, (0, 0.20, -0.17), "eisen")]
    return g


def wendeltreppe(r=0.62, stufen=13, h=2.4, start=0.0, drehung=20.0, gel=0.9):
    """Spiral stair that comes up through the floor: origin at the newel, floor at z = 0. Last tread level with the floor."""
    g = [cyl(0.045, h + 1.15, (0, 0, -h), "eisen"), ball(0.065, (0, 0, 1.20), "messing")]
    pts = []
    for i in range(stufen):
        a = start - drehung * i
        z = -0.185 * i
        sec = [(0.04, -0.03), [(r * math.cos(math.radians(x)), r * math.sin(math.radians(x))) for x in np.linspace(-drehung / 2 - 1, drehung / 2 + 1, 6)], (0.04, 0.03)]
        g += move(extrude(sec, 0.03, mat="eisen"), (0, 0, z - 0.03), rot(0, 0, a))
        c = A([math.cos(math.radians(a)) * (r - 0.03), math.sin(math.radians(a)) * (r - 0.03), z])
        g.append(tube([c, c + [0, 0, gel]], 0.0085, 10, mat="eisen", w=0.8))
        pts.append(c + [0, 0, gel])
    g.append(tube(spline(pts, 6), 0.021, 16, mat="messing"))
    return g


def gelaender(pts, h=0.9, n=None):
    """Railing along floor points."""
    p = spline(pts, 8)
    g = [tube(p + [0, 0, h], 0.021, 16, mat="messing"), tube(p + [0, 0, h * 0.5], 0.009, 10, mat="eisen", w=0.8)]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for s in np.linspace(0, L[-1], n or int(L[-1] / 0.17) + 1):
        q = A([np.interp(s, L, p[:, i]) for i in range(3)])
        g.append(tube([q, q + [0, 0, h]], 0.0085, 10, mat="eisen", w=0.8))
    return g


def tischchen(r=0.36, h=0.72, mat="nussbaum"):
    g = [lathe([(0, h - 0.035), (r - 0.01, h - 0.035), [(r - 0.01, h - 0.035), (r, h - 0.02), (r - 0.008, h)], (0, h)], 72, mat),
         lathe([(0.10, 0.16), [(0.045, 0.18), (0.030, 0.26), (0.050, 0.36), (0.028, 0.50), (0.034, h - 0.10), (0.09, h - 0.035)]], 48, mat)]
    for i in range(3):
        a = math.radians(-60 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        p = spline([(0.02 * c, 0.02 * s, 0.24), (0.14 * c, 0.14 * s, 0.20), (0.22 * c, 0.22 * s, 0.07), (0.31 * c, 0.31 * s, 0.018)], 7)
        g.append(tube(p, 1.0, 16, mat=mat, radii=np.linspace(0.030, 0.016, len(p))))
    return g
