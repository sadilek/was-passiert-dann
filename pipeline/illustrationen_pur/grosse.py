"""Title and closing picture (16:9) on yellowed paper that fades out towards the edges, so that it can be laid on the interface's own paper."""
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

import aquarell as aq
import figur as f
import moebel as mo
import teile as t
import teile2 as t2
from bild import Bild
from geo import *
from linien import Camera
from szenen import szene

FORMAT = (2080, 1170)


def vergilbt(b, tassen=(), staerke=0.62):
    """Old paper: tea-coloured cloud, foxing, rings left by a cup. Density goes to zero at the picture's edge."""
    def f(b):
        H, W = b.B.obj.shape
        u = b.u
        rng = np.random.default_rng(b.seed + 3)
        y, x = np.mgrid[0:H, 0:W].astype(np.float32)
        e = np.minimum(np.minimum(x, W - x), np.minimum(y, H - y)) / u
        e = e + 26 * aq.noise((H, W), 170 * u, rng, 3, 0.55)
        m = np.clip((e - 26) / 120, 0, 1)
        m = m * m * (3 - 2 * m)
        D = aq.aged_paper(W, H, b.seed + 5, u) * (m * staerke)[..., None]
        for cx, cy, r in tassen:
            D = D + aq.stain_ring(b.paper, cx * W, cy * H, r * u, seed=int(cx * 100))
        return D
    b.farbflaechen.append(f)


# ---------------------------------------------------------------- title

def wippe(L=0.52, h=0.10, neigung=11):
    g = [stehend_dreieck(h)]
    R = rot(0, neigung, 0)
    br = t.board(L, 0.11, 0.014, (0, 0, 0), "buche", 4)
    g += move(br, (0, 0, h), R)
    g.append(cyl(0.007, 0.15, (0, 0.075, h - 0.004), "messing", (0, -1, 0), 20))
    return g


def stehend_dreieck(h):
    return mo.stehend([(-0.06, 0), (0.06, 0), (0.012, h), (-0.012, h)], 0.10, (0, 0.05, 0), mat="nussbaum")[0]


def adele_ruecken(z=0.0):
    """Adele from behind to below the waist: blouse with rolled sleeves, apron straps crossed on the back, bun with pencil and screwdriver. Floor at z."""
    g = []
    rng = np.random.default_rng(12)
    ph = rng.uniform(0, 6.28, 6)

    def falten(a, s):  # blouse bags over the waistband
        k = np.exp(-((s - 0.12) / 0.10) ** 2)
        return 1 + k * (0.030 * np.sin(9 * a + ph[0]) + 0.022 * np.sin(14 * a + ph[1])) + 0.010 * np.sin(6 * a + ph[2] + s * 5)
    zz = (1.000, 1.030, 1.080, 1.17, 1.28, 1.375, 1.425, 1.450)
    m, P = f.loft(zz, (0.150, 0.172, 0.176, 0.180, 0.195, 0.180, 0.112, 0.060), (0.112, 0.132, 0.130, 0.122, 0.116, 0.096, 0.074, 0.056), 0.0, (0, 0, 0, 0, 0, 0, 0.004, 0.008), falten, mat="stoff", exp=2.35)
    g.append(m)
    # gathers above the waistband, yoke seam
    for _ in range(26):
        a = rng.uniform(-2.7, -0.45)
        h = rng.uniform(0.05, 0.16)
        q = np.linspace(0, 1, 10)
        aa = a + q * rng.normal() * 0.10
        m.curves.append(f.auf(m, np.stack([0.18 * np.cos(aa), 0.13 * np.sin(aa), 1.018 + h * q], 1), rng.uniform(0.7, 1.0)))
    a = np.linspace(-2.75, -0.39, 50)
    m.curves.append(f.auf(m, np.stack([0.19 * np.cos(a), 0.12 * np.sin(a), 1.315 + 0.012 * np.cos(a * 2)], 1), 0.8))
    # skirt
    fr = lambda a, s: 1 + np.clip(1 - s * 1.0, 0, 1) * (0.045 * np.sin(7 * a + ph[3]) + 0.035 * np.sin(11 * a + ph[4])) + 0.012 * np.sin(17 * a) * s
    r, _ = f.loft((0.50, 0.70, 0.86, 0.96, 1.005), (0.275, 0.248, 0.215, 0.172, 0.153), (0.225, 0.205, 0.180, 0.135, 0.116), 0.0, (-0.015, -0.015, -0.012, -0.004, 0), fr, mat="mantel", exp=2.2)
    g.append(r)
    # apron: waistband, crossed straps, bow with two tails
    a = np.linspace(-np.pi, np.pi, 91)
    bund = lambda u, v: ((0.158 + 0.003 * np.sin(v * np.pi)) * np.cos(u * 2 * np.pi), (0.121 + 0.003 * np.sin(v * np.pi)) * np.sin(u * 2 * np.pi), 0.985 + 0.034 * v)
    g.append(sheet(bund, 100, 5, "petrol", w=0.9))
    def gurt(p, b=0.021, mat="petrol"):
        p = spline(p, 14)
        q, n = on(m, p, 0.004)
        d = norm(np.gradient(q, axis=0))
        s = np.cross(n, d)
        V = np.stack([q - s * b, q, q + s * b], 1)
        return grid(V, np.repeat(n[:, None], 3, 1), np.repeat(d[:, None], 3, 1), [Curve(V[:, 0]), Curve(V[:, 2])], mat, sheet=True, w=0.9)
    g.append(gurt([(0.092, -0.06, 1.425), (0.075, -0.115, 1.33), (0.0, -0.13, 1.20), (-0.075, -0.13, 1.08), (-0.105, -0.12, 1.012)]))
    g.append(gurt([(-0.092, -0.06, 1.425), (-0.075, -0.115, 1.33), (0.0, -0.134, 1.20), (0.075, -0.134, 1.08), (0.105, -0.12, 1.012)]))
    c = A([0.0, -0.140, 1.000])
    for s in (-1, 1):
        q = spline([c, c + [s * 0.055, -0.016, 0.040], c + [s * 0.098, -0.014, 0.022], c + [s * 0.088, -0.010, -0.018], c + [s * 0.040, -0.012, -0.010], c], 8)
        g.append(sweep([(-0.0012, -0.014), (0.0012, -0.014), (0.0012, 0.014), (-0.0012, 0.014)], q, up=(0, -1, 0.15), mat="petrol", w=0.9))
        e = spline([c, c + [s * 0.024, -0.022, -0.070], c + [s * 0.034, -0.030, -0.160], c + [s * 0.055, -0.040, -0.250]], 8)
        w = np.array([0.012, 0.0, 0.004])
        V = np.stack([e - w, e, e + w], 1)
        g.append(grid(V, np.tile([0, -1.0, 0.1], (*V.shape[:2], 1)), np.tile([0, 0, 1.0], (*V.shape[:2], 1)), [Curve(V[:, 0]), Curve(V[:, 2]), Curve(V[-1])], "petrol", sheet=True, w=0.9))
    g.append(ball(0.014, c + [0, -0.010, 0], "petrol", w=0.9))
    # collar and neck, head turned a little to the left, hair, bun
    k = lathe([[(0.058, 1.440), (0.066, 1.462), (0.060, 1.480)], (0.052, 1.480)], 60, "stoff")
    k.V[:, 1] += 0.010
    for q in k.curves:
        q.pts[:, 1] += 0.010
    g.append(k)
    g.append(tube([(0, 0.014, 1.45), (0, 0.022, 1.54)], 0.050, 30, mat="haut"))
    c = A([-0.004, 0.040, 1.610])
    kopf = surface(lambda p: smin(np.linalg.norm((p - c) / [0.94, 1.14, 1.20], axis=-1) - 0.084, np.linalg.norm((p - c - [0, -0.026, -0.060]) / [1.1, 0.9, 0.9], axis=-1) - 0.050, 0.03) * 0.92, c - 0.14, c + 0.14, 0.006, "haar")
    bc = A([-0.004, -0.050, 1.655])
    for i in range(30):  # hair combed up into the bun
        w = rng.uniform(0, 2 * np.pi)
        p0 = c + A([0.085 * math.cos(w), -0.045, 0.105 * math.sin(w)])
        u = np.linspace(0, 0.86, 16)[:, None]
        q = p0 * (1 - u) + bc * u + A([0, -0.05, 0]) * np.sin(u * np.pi) + A([0.010 * math.sin(w * 3), 0, 0]) * np.sin(u * 3)
        kopf.curves.append(f.auf(kopf, q, rng.uniform(0.7, 1.05)))
    g.append(kopf)
    for s in (-1, 1):  # ears
        g.append(surface(lambda p, s=s: (np.linalg.norm((p - (c + [s * 0.081, 0.018, -0.020])) / [0.45, 0.8, 1.35], axis=-1) - 0.0225) * 0.5, c + [s * 0.081 - 0.03, -0.02, -0.06], c + [s * 0.081 + 0.03, 0.06, 0.025], 0.0035, "haut"))
    g += f.dutt(bc, 0.050, 5)
    d = norm(A([0.80, 0.0, 0.60]))
    g += f.bleistift(bc + A([0, -0.018, 0.004]) - d * 0.110, d, 0.245, 0.0058)
    d = norm(A([0.82, 0.0, -0.57]))
    g += move(f.schraubendreher((0, 0, 0), d, 0.20), bc + A([0, -0.026, 0.004]) - d * 0.150, s=1.12)
    # loose strands at the neck
    for x, d in ((-0.030, -0.012), (0.026, 0.010), (0.040, 0.016)):
        u = np.linspace(0, 1, 12)
        kopf.curves.append(Curve(np.stack([x + d * u ** 2, -0.030 - 0.012 * np.sin(u * 3), 1.535 - 0.055 * u], 1), kind="fein", w=0.8))
    return move(g, (0, 0, z))


def arm(schulter, ellbogen, hand_p, zd, zu, beuge, daumen, rechts, griff=None, spreiz=None, lokal=None, seed=3):
    """Upper arm in a rolled sleeve, bare forearm and hand. hand_p: where the local point `lokal(tips)` ends up; zd, zu: finger direction and back of the hand."""
    h, tp = f.hand(beuge, spreiz or {}, daumen, rechts=rechts, arm=0.01, seed=seed, griff=griff)
    q = lokal(tp)
    _, R, o = f.fassen([], tp, q, (0, 1, 0), (0, 0, 1), hand_p, zd, zu)
    d = norm(A(ellbogen) - o)
    L = np.linalg.norm(A(ellbogen) - o)
    al = R.T @ d
    if not rechts:
        al = al * [-1, 1, 1]
    h, tp = f.hand(beuge, spreiz or {}, daumen, rechts=rechts, arm=L * 0.93, arm_dir=al, seed=seed, griff=griff)
    h, R, o = f.fassen(h, tp, lokal(tp), (0, 1, 0), (0, 0, 1), hand_p, zd, zu)
    g = list(h)
    S, E = A(schulter), A(ellbogen)
    pp = spline([S, S * 0.5 + E * 0.5 + [0, 0, -0.008], E, E - d * 0.055], 14)
    rr = np.interp(np.linspace(0, 1, len(pp)), [0, 0.35, 0.68, 1], [0.066, 0.062, 0.053, 0.045])
    s_ = np.linspace(0, 1, len(pp))
    rr = rr * (1 + 0.035 * np.sin(s_ * 34 + seed) * np.exp(-((s_ - 0.62) / 0.2) ** 2))
    m = tube(pp, 1.0, 44, mat="stoff", radii=rr)
    rng = np.random.default_rng(seed + 9)
    for _ in range(12):
        i = int(np.clip(rng.normal(0.62, 0.16), 0.1, 0.95) * (len(pp) - 1))
        t0 = norm(pp[min(i + 1, len(pp) - 1)] - pp[i - 1])
        s1 = norm(np.cross(t0, [0, 1, 0.2]))
        a0, a1 = rng.uniform(-1.2, 0.1), rng.uniform(0.1, 1.2)
        w = np.linspace(a0, a1, 14)
        n = np.cross(s1, t0)
        n = n * np.sign(n @ A([0.0, -1.0, 0.25]))
        e = pp[i] + (s1 * np.sin(w)[:, None] + n * np.cos(w)[:, None]) * rr[i] + np.outer(0.030 * (w - a0) * rng.choice([-1, 1]), t0)
        m.curves.append(f.auf(m, e, 0.9))
    g.append(m)
    ax = -d
    R2 = align(ax)
    for k in range(3):
        a = np.linspace(0, 2 * np.pi, 73)[:-1]
        r = 0.046 * (1.03 + 0.02 * k) * (1 + 0.03 * np.sin(2 * a + k))
        z = -0.006 * k + 0.0025 * np.sin(3 * a + k)
        g.append(tube(np.stack([r * np.cos(a), r * np.sin(a), z], 1) @ R2.T + E - d * (0.052 - 0.011 * k), 0.0085, 12, closed=True, mat="stoff"))
    return g


@szene("titel", "Adele von hinten an ihrem Werktisch, Bleistift und Schraubendreher im Haarknoten. Vor ihr steht eine Maschine aus Kugelbahn, Wippe, Dominosteinen und Glocke, sie setzt gerade den letzten Stein.")
def titel():
    rng = np.random.default_rng(21)
    g = mo.werktisch(2.9, 1.10)
    # marble run at the back, falling from right to left
    Y = 0.30
    for i in range(3):
        g += move(t.schiene(0.42, 0.055, rng=rng), (0.92 - 0.42 * i, Y, 0.40 - 0.060 * i), rot(0, 0, 180))
    for x, z in ((1.11, 0.452), (0.71, 0.394), (0.29, 0.334), (-0.10, 0.277)):
        g += t.stelze((x, Y, 0), z - 0.012)
    g += t.murmel((1.04, Y, 0.445), turn=40)
    # a ramp takes over, then the seesaw
    g += move(t.rampe(False), (-0.30, Y, 0.110), rot(0, 0, 180), s=(0.9, 0.9, 1.35))
    g += [t.klotz((-0.24, Y, 0), 0.11, rng=rng)]
    g += move(wippe(), (-0.70, Y - 0.02, 0), rot(0, 0, 180))
    g += [t.kugel(0.032, (-0.91, Y - 0.02, 0.066))]
    # domino row from the seesaw round to the front and to the bell
    w = t.weg([(-0.86, 0.08), (-0.72, -0.08), (-0.50, -0.18), (-0.25, -0.23), (-0.02, -0.31), (0.12, -0.41)], 0.064)
    luecke = len(w) * 58 // 100
    g += t.reihe(w, skip=(luecke,))
    e = w[-1] + norm(w[-1] - w[-2]) * 0.105
    g += move(t.glocke(), (*e, 0), s=1.35)
    # the last stone, in her fingers
    st = A([*w[luecke], 0.0])
    d = norm(A([*(w[luecke + 1] - w[luecke - 1]), 0]))
    yaw = math.degrees(math.atan2(d[1], d[0]))
    g += move(t.domino(4, 2), st + [0, 0, 0.022], rot(0, 0, yaw + 6))
    F = 0.62  # she stands here
    Yf = -0.80
    fig = adele_ruecken(-0.90)
    g += move(fig, (F, Yf, 0), rot(0, 0, 14))
    Rf = rot(0, 0, 14)
    S = lambda x, y, z: A([F, Yf, 0]) + Rf @ A([x, y, z - 0.90])
    beuge = dict(zeige=(34, 26, 12), mittel=(38, 30, 14), ring=(46, 36, 18), klein=(54, 40, 22))
    griffp = st + [0, 0, 0.022 + 0.108]
    zug = norm(A([-0.62, 0.40, -0.42]))
    g += arm(S(-0.150, 0.0, 1.352), (0.16, -0.62, 0.315), griffp, zug, norm(A([-0.20, -0.42, 0.88])), beuge, ((-30, -44), (-10, -36), (0, -26)), False, griff=0.018, spreiz=dict(zeige=3),
             lokal=lambda tp: tp["zeige"] - tp["zeige_u"] * 0.010, seed=5)
    g += arm(S(0.150, 0.0, 1.352), (1.02, -0.72, 0.200), A([0.98, -0.40, 0.012]), norm(A([-0.15, 1, -0.10])), norm(A([0.0, 0.1, 1])), dict(zeige=(14, 18, 10), mittel=(16, 20, 12), ring=(20, 24, 14), klein=(24, 26, 16)), ((-44, -16), (-30, -8), (-20, -4)), True,
             lokal=lambda tp: tp["mittel"], seed=6)
    b = Bild("titel", Camera((-0.16, 0, 0.235), 5, 15, 3.55, 48, FORMAT), g, seed=81, rahmen=None, ground=False, pen=0.92, rauh=0.10, sun=(-0.72, -0.34, 0.66), restate=0.24,
             farbe={"haar": ("grau", 0.8), "haut": ("haut", 0.55), "stoff": ("papier", 0.35), "petrol": ("petrol", 0.8), "mantel": ("nussbaum", 0.75)},
             bereich=lambda x, y: 1 - (np.abs((x - 0.5) / 0.482) ** 4 + np.abs((y - 0.5) / 0.47) ** 5))
    b.achse((-0.95, Y, 0.215), (1.12, Y, 0.505), a=0.5)
    b.hilf((-0.62, Y, 0.62), (1.12, Y, 0.62), a=0.35)
    vergilbt(b, ((0.115, 0.80, 88),))
    return b


# ---------------------------------------------------------------- closing picture

def dachziegel(m, ecke, dx, dz, n, nx, ny, rng):
    """Rows of plain tiles as small arcs, left out here and there."""
    dx, dz = A(dx), A(dz)
    for j in range(ny):
        for i in range(nx):
            if rng.random() < 0.22:
                continue
            o = ecke + dx * (i + 0.5 * (j % 2)) / nx + dz * (j + 1) / ny
            a = np.linspace(0, np.pi, 7)
            q = o + np.outer((1 - np.cos(a)) / 2, dx) / nx + np.outer(np.sin(a) * 0.45, dz) / ny
            m.curves.append(t.line(q + norm(n) * 0.004, n, "fein", 0.65))


def haus():
    """The inventor's house, front to −Y: workshop and kitchen below, laboratory above, attic in the gable, dome on the ridge."""
    rng = np.random.default_rng(4)
    W, T, H = 5.6, 3.6, 4.5
    F = 6.6
    fen = dict(werk=(-2.25, 0.95, -0.75, 2.25), kueche=(0.95, 1.00, 2.10, 2.20), labor=(-0.95, 3.05, 0.55, 4.05), dach=(-0.52, 5.02, 0.52, 5.86))
    links = (-2.30, 3.15, -1.55, 4.05)
    rechts = (1.35, 3.15, 2.10, 4.05)
    tuer = (-0.40, 0.18, 0.50, 2.25)
    # front with gable towards the viewer
    sec = [(-W / 2, 0), (W / 2, 0), (W / 2, H), (0, F), (-W / 2, H)]
    loecher = [mo.rechteck(*fen[k]) for k in ("werk", "kueche", "labor")] + [mo.rechteck(*links), mo.rechteck(*rechts), mo.rechteck(*tuer), arc(0, 5.35, 0.46, 0, 360, 44)]
    g = mo.stehend(sec, 0.22, (0, 0.22, 0), loecher, "putz", hatch=0.8)
    wand = g[0]
    g.append(box(T - 0.2, 0.2, H, (0, 0, 0), "putz"))
    g[-1:] = move(g[-1], (W / 2 - 0.1, T / 2 + 0.1, 0), rot(0, 0, 90))
    g.append(box(T - 0.2, 0.2, H, (0, 0, 0), "putz"))
    g[-1:] = move(g[-1], (-W / 2 + 0.1, T / 2 + 0.1, 0), rot(0, 0, 90))
    # patches of brick where the plaster has come off
    for cx, cz, n in ((-2.45, 0.55, 5), (2.42, 2.75, 4), (-0.65, 2.65, 3), (1.75, 0.45, 5), (-1.25, 4.55, 3)):
        for j in range(n):
            for i in range(3):
                x, z = cx + (i + 0.5 * (j % 2) - 1.2) * 0.19, cz + (j - n / 2) * 0.085
                if rng.random() < 0.25 or abs(x) > W / 2 - 0.2:
                    continue
                wand.curves.append(t.line([(x, -0.001, z), (x + 0.17, -0.001, z), (x + 0.17, -0.001, z + 0.065), (x, -0.001, z + 0.065)], (0, -1, 0), w=0.6, closed=True))
    # roof
    d = A([W / 2 + 0.30, 0, H - 0.24]) - A([0, 0, F])
    for s in (-1, 1):
        n = norm(A([s * (F - H), 0, W / 2]))
        p, q = A([0, 0, F + 0.07]), A([s * (W / 2 + 0.34), 0, H - 0.26 + 0.07])
        m = sweep([(-0.05, -0.0), (0.05, 0.0), (0.05, 0.10), (-0.05, 0.10)], [(0, 0, 0), (1, 0, 0)])
        V = [p + [0, -0.42, 0], q + [0, -0.42, 0], q + [0, T + 0.2, 0], p + [0, T + 0.2, 0]]
        r = extrude([(0, 0), (1, 0), (1, 1), (0, 1)], 1, mat="ziegel")
        M = np.stack([q - p, A([0, T + 0.62, 0]), n * 0.10], 1)
        r.V = r.V @ M.T + p + [0, -0.42, 0]
        r.N = norm(r.N @ np.linalg.inv(M))
        r.H = r.H @ M.T
        for c in r.curves:
            c.pts = c.pts @ M.T + p + [0, -0.42, 0]
            c.n1 = None if c.n1 is None else norm(c.n1 @ np.linalg.inv(M))
            c.n2 = None if c.n2 is None else norm(c.n2 @ np.linalg.inv(M))
        dachziegel(r, p + [0, -0.42, 0] + n * 0.10, (0, T + 0.62, 0), q - p, n, 16, 13, rng)
        g.append(r)
        # bargeboard
        g.append(sweep([(-0.03, -0.09), (0.03, -0.09), (0.03, 0.09), (-0.03, 0.09)], [p + [0, -0.44, 0.02], q + [0, -0.44, 0.02]], up=(0, 1, 0), mat="nussbaum"))
    # chimney
    g += [box(0.42, 0.42, 1.5, (1.55, 1.9, 5.0), "ziegel"), box(0.52, 0.52, 0.10, (1.55, 1.9, 6.5), "ziegel")]
    for z in np.arange(5.6, 6.5, 0.10):
        g[-2].curves.append(t.line([(1.34, 1.689, z), (1.76, 1.689, z)], (0, -1, 0), w=0.5))
    # windows with bars, sills and shutters
    for k, (x0, z0, x1, z1) in (("werk", fen["werk"]), ("kueche", fen["kueche"]), ("labor", fen["labor"]), ("l", links), ("r", rechts)):
        gross = k in ("werk", "labor")
        g += mo.fenster(x0, z0, x1, z1, -0.02, 4 if gross else 2, 3, "creme", 0.08)
        if not gross:
            for s in (-1, 1):
                b = (x1 - x0) / 2 + 0.02
                x = (x0 - b / 2 - 0.04) if s < 0 else (x1 + b / 2 + 0.04)
                l = box(b, 0.04, z1 - z0, (x, -0.02, z0), "petrol", w=0.9)
                for z in np.arange(z0 + 0.10, z1 - 0.05, 0.085):
                    l.curves.append(t.line([(x - b / 2 + 0.05, -0.0405, z), (x + b / 2 - 0.05, -0.0405, z)], (0, -1, 0), w=0.65))
                g.append(l)
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    g.append(tube(np.stack([0.46 * np.cos(a), np.full(60, 0.02), 5.35 + 0.46 * np.sin(a)], 1), 0.055, 14, closed=True, mat="creme"))
    g += [box(0.92, 0.04, 0.04, (0, 0.05, 5.33), "creme", w=0.8), box(0.04, 0.04, 0.92, (0, 0.05, 4.89), "creme", w=0.8)]
    # door, steps, lamp over the door
    g.append(box(0.90, 0.05, 2.07, (0.05, 0.12, 0.18), "petrol"))
    for z0, z1 in ((0.32, 1.05), (1.18, 2.10)):
        for x in (-0.28, 0.10):
            g[-1].curves.append(t.line([(x, 0.0945, z0), (x + 0.30, 0.0945, z0), (x + 0.30, 0.0945, z1), (x, 0.0945, z1)], (0, -1, 0), w=0.8, closed=True))
    g += [box(1.5, 0.75, 0.09, (0.05, -0.36, 0.09), "putz"), box(1.8, 1.05, 0.09, (0.05, -0.50, 0.0), "putz")]
    # dome on the ridge, open towards the rocket
    c = A([0.0, 1.55, F - 0.32])
    R = 1.02
    g.append(cyl(R + 0.05, 0.62, c, "putz", seg=80))
    g.append(cyl(R + 0.13, 0.09, c + [0, 0, 0.62], "messing", seg=80))
    z = c + [0, 0, 0.71]
    az = math.radians(38)  # direction of the slit, from −Y towards +X
    e, s = A([math.sin(az), -math.cos(az), 0]), A([math.cos(az), math.sin(az), 0])
    P = lambda u, p: (np.multiply.outer(np.sin(u), s) + (np.cos(u) * np.cos(p))[..., None] * e + (np.cos(u) * np.sin(p))[..., None] * A([0, 0, 1.0])) * R + z
    w = math.asin(0.24)
    for lo, hi in ((-np.pi / 2, -w), (w, np.pi / 2)):
        def fl(u, v, lo=lo, hi=hi):
            q = P(lo + (hi - lo) * u, v * np.pi)
            return q[..., 0], q[..., 1], q[..., 2]
        m = sheet(fl, 30, 60, "kupfer_", hatch="v", borders=False)
        for x in (-0.8, -0.55) if hi < 0 else (0.55, 0.8):
            ph = np.linspace(0, np.pi, 50)
            q = P(np.full(50, math.asin(x)), ph)
            m.curves.append(Curve(q, n1=norm(q - z), kind="fein", w=0.8))
        g.append(m)
    for x in (-w, w):
        ph = np.linspace(0, 1.75, 50)
        g.append(sweep([(-0.03, -0.035), (0.03, -0.035), (0.03, 0.035), (-0.03, 0.035)], P(np.full(50, x), ph), up=s, mat="messing", w=0.9))
    hinten = P(np.linspace(-w, w, 9)[:, None] * np.ones(20), np.linspace(1.75, np.pi, 20)[None] * np.ones((9, 1)))
    g.append(sheet(lambda u, v: tuple(np.moveaxis(P(-w + 2 * w * u, 1.75 + (np.pi - 1.75) * v), -1, 0)), 10, 24, "kupfer_", hatch="v", borders=False))
    # telescope looks out
    dt = norm(e * math.cos(math.radians(40)) + A([0, 0, math.sin(math.radians(40))]))
    tz = z + [0, 0, 0.10]
    g += [tube([tz - dt * 0.4, tz + dt * 1.42], 0.105, 36, mat="creme"), tube([tz + dt * 1.30, tz + dt * 1.52], 0.128, 36, mat="messing"), tube([tz + dt * 0.95, tz + dt * 1.00], 0.114, 36, mat="messing")]
    # cactus on the kitchen sill, balloon weight for company
    g += move(t2.kaktus(), (1.28, -0.10, 1.0), s=2.1)
    # gutter pipe, water butt
    g.append(tube([(W / 2 - 0.10, -0.06, 0.55), (W / 2 - 0.10, -0.06, H - 0.35)], 0.035, 14, mat="stahl", w=0.9))
    fass = lathe([(0, 0), (0.24, 0), [(0.24, 0), (0.29, 0.32), (0.24, 0.64)], (0.21, 0.64), (0.21, 0.56), (0, 0.56)], 48, "nussbaum")
    for zz in (0.12, 0.30, 0.50):
        rr = 0.24 + 0.05 * math.sin(zz / 0.64 * np.pi) + 0.002
        fass.curves += [t.circle((0, 0, zz + e_), (0, 0, 1), rr, 60, w=0.8, off=0) for e_ in (0, 0.035)]
        for q in fass.curves[-2:]:
            q.n1 = norm(q.pts * [1, 1, 0])
    g += move(fass, (W / 2 - 0.12, -0.32, 0))
    return g, fen, (links, rechts), (c, z, P, w)


def rauchfahne(pfad, r0, r1, n, seed=3):
    """Trail of smoke: balls along a path, swelling towards its old end. → mesh"""
    rng = np.random.default_rng(seed)
    p = spline(pfad, 30)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    K = []
    s = 0.0
    while s < L[-1]:
        k = s / L[-1]
        r = r0 + (r1 - r0) * k ** 0.8
        c = A([np.interp(s, L, p[:, i]) for i in range(3)])
        for _ in range(2 + int(k * 2.2)):
            K.append((c + rng.normal(size=3) * r * [0.42, 0.25, 0.34], r * rng.uniform(0.55, 0.95)))
        s += r * 0.62
    C, R = A([k[0] for k in K]), A([k[1] for k in K])
    parts = []
    for c, r in zip(C, R):
        parts.append(ball(r, c, "rauch", (0.2, -0.6, 0.7), seg=32))
    # only what sticks out of the cloud is drawn: seams between balls are hidden by depth
    for m in parts:
        m.curves = []
        m.w = 0.9
        m.hatch = 0.75
    return parts


@szene("abspann", "Nacht im Garten: Die Rakete steigt über Adeles Haus in den Sternenhimmel. Die Kuppel steht offen, in allen fünf Räumen brennt Licht, auf dem Fensterbrett steht der Kaktus.")
def abspann():
    rng = np.random.default_rng(31)
    g, fen, (links, rechts), (c, z, P, w) = haus()
    # rocket, upper right
    ro = A([6.6, 2.2, 6.55])
    d = norm(A([0.34, 0.0, 1.0]))
    s = 4.1
    g += move(t2.rakete(), ro, align(d, (0.3, -1, 0)), s)
    ende = A([4.45, 3.6, 0.35])
    g += rauchfahne([ro - d * 0.75, ro - d * 1.9, (5.45, 2.7, 3.7), (4.95, 3.2, 2.1), ende], 0.10, 0.50, 40)
    # fence in front, garden path, tree
    zaun = []
    for i, x in enumerate(np.arange(-4.6, 8.6, 0.30)):
        if -0.62 < x < 0.66:
            continue
        h = 0.78 + rng.normal() * 0.02
        zaun += move(mo.stehend([(-0.055, 0), (0.055, 0), (0.055, h - 0.07), (0, h), (-0.055, h - 0.07)], 0.025, (0, 0, 0), mat="creme", w=0.85), (x, -3.3, 0), rot(0, rng.normal() * 1.8, 0))
    for x0, x1 in ((-4.8, -0.6), (0.72, 8.7)):
        for zz in (0.22, 0.56):
            zaun.append(box(x1 - x0, 0.03, 0.07, ((x0 + x1) / 2, -3.27, zz), "creme", w=0.8))
    g += zaun
    boden = box(30, 22, 0.02, (2, 3.0, -0.02), "gras", outline=False)
    boden.curves = []
    for _ in range(260):  # tufts of grass
        x, y = rng.uniform(-5, 9), rng.uniform(-3.8, 3)
        for k in range(3):
            q = np.linspace(0, 1, 6)
            h = rng.uniform(0.05, 0.13)
            boden.curves.append(Curve(np.stack([x + (k - 1) * 0.03 + (k - 1) * 0.05 * q ** 2, np.full(6, y), h * q], 1), kind="fein", w=0.7))
    for e in (-1, 1):  # path to the door
        q = np.linspace(0, 1, 40)
        boden.curves.append(Curve(np.stack([0.05 + e * (0.50 + 0.16 * q) + 0.10 * np.sin(q * 5), -1.05 - 2.9 * q, np.full(40, 0.003)], 1), kind="fein", w=0.9))
    g.append(boden)
    # leafless apple tree at the left, a swing hangs from it
    def ast(p, d, L, r, tiefe):
        d = norm(d)
        q = p + d * L
        m = spline([p, (p + q) / 2 + rng.normal(size=3) * L * 0.06, q], 6)
        g.append(tube(m, 1.0, 12, mat="nussbaum", radii=np.linspace(r, r * 0.66, len(m)), w=0.9))
        if tiefe == 0:
            return
        for k in range(3 if tiefe > 2 else 2):
            n = norm(d + rng.normal(size=3) * [0.55, 0.30, 0.42] + [0, 0, 0.12])
            ast(q if k else p + d * L * 0.8, n, L * rng.uniform(0.62, 0.80), r * 0.62, tiefe - 1)
    ast(A([-4.25, -0.6, -0.02]), A([0.10, 0, 1]), 1.55, 0.15, 5)
    b = Bild("abspann", Camera((2.05, 0, 4.18), 9, -3, 24.6, 52, FORMAT), g, seed=91, rahmen=None, ground=False, pen=0.82, rauh=0.10, sun=(0.60, -0.50, 0.55), sun_strength=1.1, sky=0.30, tone=(0.75, 1.15),
             restate=0.18, layers=((0.38, 0, 11.0, 7.0, 1.55), (0.64, 55, 10.5, 7.0, 1.45), (0.84, -35, 9.0, 6.0, 1.4)),
             farbe={"creme": None, "kupfer_": ("gruen", 0.55), "ziegel": ("ton", 0.85), "gras": None, "putz": ("papier", 0.25), "rauch": None, "petrol": ("petrol", 0.8)},
             bereich=lambda x, y: 1 - (np.abs((x - 0.5) / 0.482) ** 4 + np.abs((y - 0.5) / 0.47) ** 5))
    oeff = [fen["werk"], fen["kueche"], fen["labor"], links, rechts]
    ausen = [A([(x0, 0.0, z0), (x1, 0.0, z0), (x1, 0.0, z1), (x0, 0.0, z1)]) for x0, z0, x1, z1 in oeff]
    a = np.linspace(0, 2 * np.pi, 40)
    ausen.append(np.stack([0.46 * np.cos(a), 0 * a, 5.35 + 0.46 * np.sin(a)], 1))
    spalt = np.concatenate([P(np.full(30, -w), np.linspace(0, 1.75, 30)), P(np.full(30, w), np.linspace(1.75, 0, 30))])
    dunkel = (3, 4)  # stairwell windows stay dark

    def poly(b, pts, weich=0):
        H, W = b.B.obj.shape
        im = Image.new("L", (W, H), 0)
        ImageDraw.Draw(im).polygon([tuple(p) for p in b.P(pts)], fill=255)
        m = np.asarray(im).astype(np.float32) / 255
        return gaussian_filter(m, weich) if weich else m

    def licht(b):
        """Panes stay free of hatching; behind them only light."""
        m = np.zeros(b.dark.shape, np.float32)
        for i, q in enumerate(ausen):
            if i not in dunkel:
                m = np.maximum(m, poly(b, q))
        m = np.maximum(m, poly(b, spalt))
        b.scheiben = (m > 0.5) & np.isin(b.B.obj, [-1] + [i for i, x in enumerate(b.meshes) if x.mat in ("kupfer_", "boden", "putz", "ziegel", "gras")])
        b.dark = np.where(b.scheiben, 0, b.dark)
        b.flamme = ro - d * 0.02
    b.before.insert(0, licht)

    def nacht(b):
        H, W = b.B.obj.shape
        u = b.u
        r = np.random.default_rng(17)
        y, x = np.mgrid[0:H, 0:W].astype(np.float32)
        keep = b.B.keep
        obj = b.B.obj
        mat = np.array([m.mat for m in b.meshes] + ["", ""])[obj]
        luft = obj == -1
        himmel = luft & keep & ~b.scheiben
        # the sky is brushed around the glow of the engine and the lit windows
        glut = np.zeros((H, W), np.float32)
        f0 = b.P(ro - d * 0.35)
        glut = np.exp(-(np.hypot(x - f0[0], y - f0[1]) / (120 * u)) ** 2)
        st = np.zeros((H, W), np.float32)

        def stern(cx, cy, rad):
            q = (slice(max(0, int(cy - 14 * u)), int(cy + 14 * u) + 1), slice(max(0, int(cx - 14 * u)), int(cx + 14 * u) + 1))
            dx, dy = np.abs(x[q] - cx), np.abs(y[q] - cy)
            e = np.hypot(dx, dy)
            k = np.clip(1.2 - e / rad, 0, 1)
            if rad > 2.3 * u:
                k = np.maximum(k, np.clip(1 - (dx * dy) / (0.35 * rad * u) - e / (4.4 * rad), 0, 1))
            st[q] = np.maximum(st[q], k)
        for _ in range(260):
            stern(r.uniform(0, W), H * 0.80 * r.uniform(0, 1) ** 1.25, u * r.choice([1.9, 2.6, 3.6], p=[0.58, 0.30, 0.12]))
        # sickle moon
        mx, my, mr = 0.52 * W, 0.17 * H, 42 * u
        mond = np.clip((mr - np.hypot(x - mx, y - my)) / u, 0, 1) * np.clip((np.hypot(x - mx - 17 * u, y - my + 9 * u) - mr * 0.92) / u, 0, 1)
        sp = np.maximum(st, mond)
        tief = np.clip(1.10 - 0.55 * y / H, 0, 1.2)
        m = himmel.astype(np.float32)
        D = aq.wash(m, b.paper, aq.FARBE["nacht"], 0.85, wobble=3, flow=0.65) * tief[..., None]
        D += aq.wash(m * np.clip(0.55 + 0.6 * aq.noise((H, W), 210 * u, r, 3) + 0.4 * (1 - y / H), 0, 1), b.paper, aq.FARBE["nacht"], 0.45, edge=0.35, wobble=8)
        D = D * (1 - np.clip(glut * 1.05, 0, 0.92))[..., None] * (1 - np.clip(sp, 0, 1))[..., None]
        # night over house, garden and smoke
        haus_ = keep & (obj >= 0) & ~b.scheiben
        hell = np.isin(mat, ["creme", "messing", "rot", "rauch"])
        D += aq.wash((haus_ & ~hell).astype(np.float32), b.paper, aq.FARBE["nacht"], 0.38, wobble=4)
        D += aq.wash((haus_ & (mat == "gras")).astype(np.float32), b.paper, aq.FARBE["nacht"], 0.50, wobble=6)
        lum = gaussian_filter(np.clip(b.B.lum, 0, 1.2), 5 * u)
        D += aq.wash(((mat == "rauch") & keep).astype(np.float32) * np.clip(0.5 + (0.62 - lum) * 5, 0, 1), b.paper, aq.FARBE["schatten"], 0.6, wobble=5)
        # light
        D += aq.wash(b.scheiben.astype(np.float32), b.paper, aq.FARBE["warm"], 1.25, wobble=1.5)
        for i, q in enumerate(ausen):
            if i in dunkel:
                D += aq.wash(poly(b, q) * (obj == -1) if (poly(b, q) * (obj == -1)).any() else poly(b, q) * np.isin(mat, ["putz", "ziegel", "gras", ""]), b.paper, aq.FARBE["nacht"], 0.7, wobble=1)
        # patches of light on the ground in front of the windows
        for (x0, z0, x1, z1), k in ((fen["werk"], 1.0), (fen["kueche"], 1.0)):
            pt = A([(x0 - 0.1, -0.7, 0.004), (x1 + 0.1, -0.7, 0.004), (x1 + 0.55, -2.5, 0.004), (x0 - 0.55, -2.5, 0.004)])
            D += aq.wash(poly(b, pt, 5 * u) * (mat == "gras"), b.paper, aq.FARBE["warm"], 0.9, wobble=7, edge=0.2)
        D += (glut * 0.55 * luft)[..., None] * aq.FARBE["warm"]
        return D
    b.farbflaechen.append(nacht)

    def feuer(b):
        """Tongue of flame under the rocket, a few drops of pigment and pen strokes."""
        seit = norm(np.cross(d, [0, 1, 0]))
        o = ro + d * 0.02
        def zunge(L, B_, k):
            q = np.linspace(0, 1, 14)
            br = B_ * np.sin(np.clip(q * 1.15 + 0.32, 0, np.pi) ** 1.0) * (1 - q) ** 0.55
            li = o - d * (L * q)[:, None] + seit * (br + 0.03 * np.sin(q * 9 + k) * q)[:, None]
            re = o - d * (L * q)[:, None] - seit * (br - 0.03 * np.sin(q * 9 + k) * q)[:, None]
            return li, re
        b.feuer = []
        for L, B_, k in ((1.05, 0.155, 0.0), (0.62, 0.085, 1.0)):
            li, re = zunge(L, B_, k)
            b.feuer.append(np.concatenate([li, re[::-1]]))
            b.pen.gesture(b.P(li), 2.2, b.pen.fine, 0.9, wob=0.5)
            b.pen.gesture(b.P(re), 2.2, b.pen.fine, 0.9, wob=0.5)
        for k in range(9):
            e = seit * rng.normal() * 0.30
            q0 = o - d * rng.uniform(0.5, 1.1) + e
            b.pen.gesture(b.P([q0, q0 - d * rng.uniform(0.10, 0.28) + e * 0.25]), 1.7, b.pen.fine, 0.75, wob=0.4)
    b.after.append(feuer)
    b.farbflaechen.append(lambda b: aq.wash(poly(b, b.feuer[0]), b.paper, aq.FARBE["ocker"], 1.1) + aq.wash(np.clip(poly(b, b.feuer[0]) - poly(b, b.feuer[1]), 0, 1), b.paper, aq.FARBE["rot"], 0.55, wobble=2))
    vergilbt(b, staerke=0.55)
    return b
