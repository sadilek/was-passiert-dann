"""The five rooms (2:1, cut out, running out towards all sides, quiet at the top left, nothing important in the fold)."""
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

import aquarell as aq
import figur as f
import moebel as mo
import teile as t
import teile2 as t2
import tuch
from bild import Bild
from geo import *
from linien import Camera
from szenen import szene

FORMAT = (2000, 1000)


def insel(links=0.0, ecke=1.0, rx=0.487, ry=0.487, n=3.4):
    """Region of the drawing: a rounded island with the top left corner left free for a heading."""
    def b(x, y):
        d = 1 - (np.abs((x - 0.5) / rx) ** n + np.abs((y - 0.5) / ry) ** n)
        frei = ecke * 1.5 * np.exp(-((x - 0.10 - links) / 0.20) ** 2 - ((y - 0.02) / 0.24) ** 2)
        return np.minimum(d, 1) - frei
    return b


def raum(id, cam, g, seed, **k):
    k = {**dict(rahmen=None, ground=False, pen=0.86, bereich=insel(), rauh=0.11, restate=0.2, kontur=3.4, kante=2.2, fein=1.5, maxlen=130, licht=0.72), **k}
    return Bild(id, cam, g, seed=seed, **k)


@szene("raum-werkstatt", "Adeles Werktisch mit Schraubstock, Hobel und Leimtopf vor Sprossenfenster und Werkzeugwand. In der Dominoreihe steht eine Teetasse.")
def werkstatt():
    rng = np.random.default_rng(7)
    g = mo.werktisch(2.5, 0.92)
    g += move(mo.schraubstock(), (-0.80, -0.46, 0))
    g += move(mo.hobel(), (-0.50, -0.20, 0), rot(0, 0, 14))
    g += [m for p, y, r in (((-0.30, -0.10, 0), 40, 0.020), ((-0.62, -0.33, 0), 160, 0.016), ((-0.33, -0.34, 0), -30, 0.013)) for m in mo.span(r, 0.026, 1.7, p, y)]
    g += move(mo.leimtopf(), (-0.88, 0.08, 0), rot(0, 0, -20), s=1.15)
    # half-finished marble run: two rails stand, the third lies on the table with its stilts beside it
    for i in range(2):
        g += move(t.schiene(0.40, 0.055, rng=rng), (0.26 + 0.40 * i, 0.27, 0.36 - 0.060 * i))
    for x, z in ((0.09, 0.405), (0.45, 0.352), (0.83, 0.297)):
        g += t.stelze((x, 0.27, 0), z - 0.012)
    g += t.murmel((0.125, 0.27, 0.402), turn=60)
    g += move(t.schiene(0.40, 0.0, rng=rng), (-0.10, 0.17, 0.018), rot(0, 0, -24))
    g += move(t.korb(), (1.06, 0.24, 0), s=0.85)
    # domino row with a cup of tea in it
    w = t.weg([(-0.22, -0.02), (0.10, -0.12), (0.42, -0.20), (0.75, -0.18), (1.08, -0.07)], 0.066)
    k = len(w) * 56 // 100
    g += t.reihe(w, skip=(k - 1, k, k + 1))
    tasse = A([*w[k], 0])
    g += move(mo.teetasse(1.35), tasse, rot(0, 0, -25))
    # pencil and folding rule
    g += f.bleistift((-0.10, -0.33, 0.004), (1, 0.32, 0), 0.17)
    # wall, window, tools
    Y = 0.62
    g += mo.wand(-3.2, 3.2, Y, 2.4, -0.95, [(-0.66, 0.26, 0.10, 1.40)], name="luft", hatch=0.40)
    g += mo.fenster(-0.66, 0.26, 0.10, 1.40, Y, 3, 4)
    g += mo.werkzeugwand((0.34, 0.47), Y)
    g += move(mo.leimtopf()[0:1], (-0.52, Y - 0.05, 0.26), s=0.62)
    g += f.bleistift((-0.515, Y - 0.05, 0.31), (0.25, -0.1, 1), 0.13) + f.schraubendreher((-0.525, Y - 0.05, 0.30), (-0.3, 0.05, 1), 0.15)
    g.append(mo.dielen(-3, 3, -2.2, Y, -0.90, 0.17, laengs=False, name="luft"))
    b = raum("raum-werkstatt", Camera((0.06, 0, 0.275), -13, 14, 3.80, 43, FORMAT), g, 61, sun=(-0.75, -0.25, 0.62), farbe={"papier_": ("ocker", 0.35)})
    for x0, x1 in ((-0.62, -0.42), (-0.38, -0.18), (-0.14, 0.06)):  # morning light through the panes, in pencil only
        for x in (x0,):
            b.hilf((x, Y, 1.34), (x + 0.62, -0.10, 0.0), a=0.30, width=1.6)
    mo.tasse_dampf(b, tasse, 1.35, 3)
    b.achse((0.06, 0.27, 0.418), (1.06, 0.27, 0.262), a=0.55)
    return b


@szene("raum-dachboden", "Der Dachboden: Lichtbahnen fallen durch die Luke auf Koffer, Globus und Standuhren. Aus einer Kiste ragt ein Boxhandschuh an einer Schere.")
def dachboden():
    rng = np.random.default_rng(5)
    g = []
    B_, E, F = 2.35, 0.35, 2.75  # half width, height of the eaves, ridge
    n = 5
    ys = np.linspace(0.2, 4.6, n)
    sl = norm(A([B_, 0, E]) - A([0, 0, F]))
    nr = A([-sl[2], 0, sl[0]])  # outward normal of the right slope
    luke = (0.36, 0.68, 1.42, 2.28)  # along the slope (share), along y
    P = lambda s, y, e=1: A([e * B_ * s, y, F + (E - F) * s])
    # roof boards, the right slope with an opening
    def flaeche(s0, s1, y0, y1, e):
        def q(u, v):
            s, y = s0 + (s1 - s0) * u, y0 + (y1 - y0) * v
            return e * (B_ * s + 0.09 * nr[0]), y, F + (E - F) * s + 0.09 * nr[2]
        m = sheet(q, 24, 30, "blech", hatch="u", borders=False, name="luft", outline=False)
        for s in np.arange(0.04, 1.0, 0.075):
            if s0 < s < s1:
                yy = np.linspace(y0, y1, 26)
                m.curves.append(Curve(np.stack([np.full(26, e * (B_ * s + 0.09 * nr[0])), yy, np.full(26, F + (E - F) * s + 0.09 * nr[2])], 1), kind="fein", w=0.6))
        m.hatch = 0.8
        return m
    g.append(flaeche(0, 1.05, -2.5, 4.75, -1))
    s0, s1, y0, y1 = luke
    g += [flaeche(0, s0, -2.5, 4.75, 1), flaeche(s1, 1.05, -2.5, 4.75, 1), flaeche(s0, s1, -2.5, y0, 1), flaeche(s0, s1, y1, 4.75, 1)]
    ecken = [P(s0, y0) + nr * 0.06, P(s0, y1) + nr * 0.06, P(s1, y1) + nr * 0.06, P(s1, y0) + nr * 0.06]
    for a, c in zip(ecken, ecken[1:] + ecken[:1]):
        g.append(mo.balken(a, c, 0.07, 0.12, up=nr, mat="buche", name="luft"))
    # opened shutter
    g.append(mo.balken(P(s0, (y0 + y1) / 2) + nr * 0.10, P(s0, (y0 + y1) / 2) + nr * 0.10 + norm(A([0.55, 0, 0.75])) * 0.02, 0.05, 0.05, mat="eisen", name="luft"))
    # rafters, collar beams, purlins
    for i, y in enumerate(ys):
        for e in (-1, 1):
            g.append(mo.balken(P(-0.02, y, e), P(1.06, y, e), 0.11, 0.15, up=(0, 1, 0), seed=i * 7 + e + 1, name="luft"))
        z = 1.98
        x = B_ * (F - z) / (F - E)
        g.append(mo.balken((-x, y, z), (x, y, z), 0.10, 0.16, seed=i + 40, name="luft"))
    g.append(mo.balken((0, -1.5, F - 0.10), (0, 4.75, F - 0.10), 0.12, 0.18, seed=77, name="luft"))
    for e in (-1, 1):
        g.append(mo.balken((e * 1.30, -1.5, 1.42), (e * 1.30, 4.75, 1.42), 0.13, 0.16, seed=78 + e, name="luft"))
        for y in (ys[1], ys[3]):
            g.append(mo.balken((e * 1.30, y, 0.0), (e * 1.30, y, 1.36), 0.13, 0.13, up=(0, 1, 0), seed=90 + int(y * 3) + e, name="luft"))
    # gable
    giebel = stehend_giebel(B_, E, F)
    g += giebel
    g.append(mo.dielen(-2.6, 2.6, -2.4, 4.75, 0.0, 0.21, laengs=False, name="luft"))
    # clocks in a row, each with its own opinion about the hour
    g += move(mo.standuhr(1.80, zeit=(302, 48)), (-0.95, 3.45, 0), rot(0, 0, 10))
    g += move(mo.standuhr(1.62, "buche", zeit=(75, 180)), (-0.40, 3.75, 0), rot(0, 0, 4))
    g += move(mo.standuhr(1.72, zeit=(195, 330)), (0.17, 3.85, 0), rot(0, 0, -5))
    # suitcases, globe
    g += move(f.koffer(0.62, 0.40, 0.19), (0.62, 1.95, 0), rot(0, 0, -14))
    g += move(f.koffer(0.50, 0.34, 0.16), (0.60, 1.97, 0.195), rot(0, 0, 8))
    g += move(mo.globus(0.19), (0.60, 1.93, 0.36), rot(0, 0, 30))
    # crate with the boxing glove
    k = t.kiste(0.50, 0.42, 0.52, 5)
    g += move(k, (-1.36, 1.10, 0), rot(0, 0, -10))
    R = rot(0, 0, -10) @ rot(0, -7, 0)
    p0 = A([-1.28, 1.08, 0.50])
    g += move(mo.scherenarm(0.98, 5, 0.20), p0 + [0, 0, 0.06], R)
    g += move(mo.boxhandschuh(), p0 + [0, 0, 0.06] + R @ A([1.00, 0, 0]), R, s=1.35)
    # hatch in the floor with the ladder, at the right edge
    g += move(mo.leiter_ende(0.42, 0.95), (1.42, 0.62, 0), rot(0, 0, -28))
    loch = [A([1.42, 0.62, 0.012]) + rot(0, 0, -28) @ A(q) for q in ((-0.34, -0.36, 0), (0.34, -0.36, 0), (0.34, 0.30, 0), (-0.34, 0.30, 0))]
    for a, c in zip(loch, loch[1:] + loch[:1]):
        g.append(mo.balken(a, c, 0.07, 0.03, mat="buche", name="luft"))
    q = cap(loch, (0, 0, 1), (1, 0.6, 0), "dunkel")
    q.V = q.V - [0, 0, 0.008]
    g.append(q)
    b = raum("raum-dachboden", Camera((0.05, 1.5, 1.02), 3, 3, 4.3, 36, FORMAT), g, 62, sun=(0.55, -0.55, 0.65), zref=2.6, depth_fade=0.35)
    ziel = [A([x, y, 0.0]) for x, y in ((-0.35, 1.35), (-0.35, 2.2), (0.95, 2.2), (0.95, 1.35))]
    b.lichtbahn(np.array(ecken), np.array(ziel), 0.8)
    for s in (0.25, 0.5, 0.75):
        a = ecken[0] * (1 - s) + ecken[3] * s
        c = ziel[0] * (1 - s) + ziel[3] * s
        b.hilf(a, c, a=0.32, width=1.5, over=2)
    # dust in the light
    def staub(b):
        r = np.random.default_rng(3)
        for _ in range(70):
            u, v, s = r.uniform(0, 1, 3)
            p = lambda q: (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v
            x = b.P(p(ecken) * (1 - s) + p(ziel) * s)
            b.pen.gesture([x, x + r.normal(size=2) * 1.5], 1.9, b.pen.fine, 0.6, wob=0)
    b.after.append(staub)
    return b


def stehend_giebel(B_, E, F, y=4.75):
    r = 0.24
    loch = [arc(0, 1.55 + 0.72, r, 0, 360, 40)]
    g = mo.stehend([(-B_ - 0.2, 0), (B_ + 0.2, 0), (B_ + 0.2, E - 0.2), (0, F + 0.1), (-B_ - 0.2, E - 0.2)], 0.1, (0, y + 0.1, 0), loch, "blech", name="luft", hatch=0.8)
    for x in np.arange(-2.2, 2.3, 0.22):
        z1 = F - (F - E) * abs(x) / B_
        seg = [(0, z1)] if abs(x) > r else [(0, 2.27 - math.sqrt(r * r - x * x)), (2.27 + math.sqrt(r * r - x * x), z1)]
        for a, c in seg:
            if c > a:
                g[0].curves.append(t.line(np.stack([np.full(12, x), np.full(12, y - 0.001), np.linspace(a, c, 12)], 1), (0, -1, 0), w=0.6))
    a = np.linspace(0, 2 * np.pi, 49)[:-1]
    g.append(tube(np.stack([r * np.cos(a), np.full(48, y - 0.01), 2.27 + r * np.sin(a)], 1), 0.026, 12, closed=True, mat="buche", name="luft"))
    g += [box(2 * r, 0.03, 0.026, (0, y, 2.257), "buche", name="luft"), box(0.026, 0.03, 2 * r, (0, y, 2.27 - r), "buche", name="luft")]
    return g


@szene("raum-kueche", "Die Küche mit Emailleherd, Kupferpfannen und Kräuterbündeln. Rote und blaue Kabel laufen quer hindurch, der Toaster steht allein auf einem Hocker.")
def kueche():
    rng = np.random.default_rng(9)
    g = []
    Y = 0.36
    fx = (1.62, 1.00, 2.52, 1.92)
    g += mo.wand(-4, 4, Y, 3.2, 0, [fx], name="luft")
    g += mo.fenster(*fx, Y, 3, 3, bank=0.16)
    # tiles behind the range
    wall = g[0]
    for x in np.arange(-1.45, 0.95, 0.15):
        wall.curves.append(t.line(np.stack([np.full(14, x), np.full(14, Y - 0.001), np.linspace(0.70, 1.45, 14)], 1), (0, -1, 0), w=0.55))
    for z in np.arange(0.70, 1.46, 0.15):
        for a in np.arange(-1.45, 0.80, 0.75):
            wall.curves.append(t.line(np.stack([np.linspace(a, a + 0.75, 14), np.full(14, Y - 0.001), np.full(14, z)], 1), (0, -1, 0), w=0.55 if z < 1.44 else 1.0))
    g += move(mo.herd(), (-0.42, 0.0, 0))
    g += move(mo.kessel(), (-0.70, -0.02, 0.822), rot(0, 0, 205), s=1.1)
    g += [lathe([(0, 0), (0.10, 0), [(0.10, 0), (0.108, 0.06), (0.105, 0.12)], (0.113, 0.123), (0.100, 0.125), (0.098, 0.105), (0, 0.10)], 64, "creme")]
    g[-1:] = move(g[-1], (-0.18, -0.04, 0.822))
    for s in (-1, 1):
        g.append(tube(spline([(-0.18 + s * 0.104, -0.04, 0.905), (-0.18 + s * 0.140, -0.04, 0.915), (-0.18 + s * 0.140, -0.04, 0.885), (-0.18 + s * 0.104, -0.04, 0.875)], 5), 0.005, 10, mat="eisen", w=0.8))
    # pan rail
    g.append(tube([(-1.42, Y - 0.07, 1.78), (-0.22, Y - 0.07, 1.78)], 0.011, 14, mat="messing"))
    for x, r, L in ((-1.28, 0.085, 0.17), (-1.03, 0.115, 0.21), (-0.73, 0.140, 0.24), (-0.43, 0.105, 0.19)):
        g += move(mo.pfanne(r, L), (x, Y - 0.065, 1.775), rot(0, rng.uniform(-2, 2), 0))
    # beam with herbs
    g.append(mo.balken((-3.2, -0.55, 2.36), (3.6, -0.55, 2.36), 0.15, 0.17, seed=2, name="luft"))
    for i, (x, L) in enumerate(((0.32, 0.36), (0.58, 0.42), (0.86, 0.33), (1.10, 0.40))):
        g += move(mo.kraeuter(L, 11 + i, mat="gruen" if i != 2 else "bluete"), (x, -0.63, 2.30), rot(0, 0, 50 * i))
    # dresser at the left
    g += move(mo.geschirrschrank(), (-1.90, 0.08, 0))
    # toaster, lonely on its stool
    g += move(mo.hocker(0.50, 0.19), (0.98, -0.62, 0))
    g += move(t2.toaster()[0], (0.98, -0.62, 0.50), rot(0, 0, -20), s=1.05)
    # cactus on the sill
    g += move(t2.kaktus(), (1.92, Y - 0.05, 1.0), s=1.25)
    # cables across the room, over porcelain knobs
    def zug(pts, mat, durch=0.10):
        q = []
        for a, c in zip(pts, pts[1:]):
            u = np.linspace(0, 1, 22)[:-1]
            q.append(A(a) + (A(c) - A(a)) * u[:, None] - np.outer(4 * u * (1 - u) * durch * np.linalg.norm(A(c) - A(a)), [0, 0, 1]))
        q.append(A(pts[-1])[None])
        return paint(t2.kabel(np.concatenate(q), 0.0125, mat), name="bunt")
    knopf = [(-1.30, Y - 0.04, 2.10), (0.10, Y - 0.04, 2.05), (1.38, Y - 0.04, 2.12), (2.9, Y - 0.04, 2.02)]
    for k in knopf:
        g += move(lathe([(0, 0), (0.028, 0), [(0.028, 0), (0.018, 0.018), (0.030, 0.036), (0, 0.042)]], 30, "creme"), (k[0], Y, k[2]), align((0, -1, 0)))
    r = zug([(-3.0, Y - 0.04, 2.2)] + knopf, "rot", 0.09)
    g += r if isinstance(r, list) else [r]
    r = zug([(-3.0, -0.2, 1.95), (-1.32, -0.42, 2.30), (0.10, Y - 0.05, 1.99), (1.40, Y - 0.05, 1.45), (1.40, Y - 0.05, 1.25)], "blau", 0.12)
    g += r if isinstance(r, list) else [r]
    g += move(t2.schalter(20), (1.40, Y - 0.002, 1.17), rot(90, 0, 0), s=1.0)
    # floor of stone tiles
    fl = mo.dielen(-3.5, 3.5, -2.0, Y, 0, 9, name="luft")
    fl.curves = []
    s = 0.36
    for x in np.arange(-3.5, 3.6, s):
        fl.curves.append(t.line(np.stack([np.full(20, x), np.linspace(-2.0, Y, 20), np.full(20, 0.001)], 1), (0, 0, 1), w=0.75))
    for y in np.arange(Y - s / 2, -2.0, -s):
        for a in np.arange(-3.5, 3.4, 1.4):
            fl.curves.append(t.line(np.stack([np.linspace(a, a + 1.4, 16), np.full(16, y), np.full(16, 0.001)], 1), (0, 0, 1), w=0.75))
    g.append(fl)
    b = raum("raum-kueche", Camera((0.20, 0, 1.23), 0, 4, 6.95, 45, FORMAT), g, 63, sun=(0.62, -0.42, 0.72), farbe={"blech": None})
    return b


@szene("raum-labor", "Das Labor bei Nacht: Kolben, Kupferspule und Schalttafel im Schein einer einzigen Lampe. Ein roter Strahl trifft einen Spiegel, neben der Tür steht ein Eimer Löschsand.")
def labor():
    g = []
    Y = 0.75
    g += mo.wand(-4, 4, Y, 3.0, -0.90, [], name="luft", hatch=0.95)
    g += [move(m, (-0.20, 0, 0))[0] for m in mo.labortisch(2.45, 0.86)]
    # flasks
    def dazu(q, at, yaw=0, s=1.0, mat=None):
        q = move(q, at, rot(0, 0, yaw), s)
        if mat:
            for m in q:
                if m.mat == "fluessig":
                    m.mat = mat
        g.extend(q)
    dazu(mo.kolben("erlen", 0.24, fuell=0.34), (-1.00, 0.16, 0), mat="rot")
    dazu(mo.kolben("erlen", 0.17, fuell=0.42), (-0.80, -0.02, 0))
    dazu(mo.stativ(0.52), (-0.55, 0.20, 0))
    dazu(mo.kolben("rund", 0.27, fuell=0.30), (-0.498, 0.20, 0.235), mat="messing")
    dazu(t2.kerze(0.075, 0.021, False)[0], (-0.498, 0.20, 0.014), s=0.9)
    dazu(mo.kolben("mess", 0.30, fuell=0.6), (-0.28, 0.10, 0), mat="petrol")
    # glass pipe bridging two vessels
    g.append(tube(spline([(-0.498, 0.20, 0.50), (-0.498, 0.20, 0.58), (-0.44, 0.19, 0.60), (-0.32, 0.12, 0.42), (-0.28, 0.10, 0.27)], 8), 0.0055, 10, mat="papier", w=0.8))
    dazu(mo.spule(0.10, 0.40, 15), (0.47, 0.22, 0))
    # projector and mirror; the ray runs along the front of the table
    las = move(t2.laser(), (-0.98, -0.27, 0), rot(0, 0, 0), s=1.15)
    g += las
    z = 0.10 * 1.15
    g += move(t2.spiegel(0.17, 0.12), (0.82, -0.27, 0), rot(0, 0, 45))
    # switchboard, door, bucket
    g += move(mo.schalttafel(1.05, 0.95), (0.52, Y - 0.05, 0.28))
    g += move(mo.tuer(0.86, 1.95), (2.02, Y - 0.02, -0.90))
    g += move(mo.eimer(0.15, 0.29), (1.32, Y - 0.28, -0.90))
    lampe = (-0.16, -0.05, 0.90)
    g += mo.haengelampe(lampe, 1.4)
    g.append(mo.dielen(-4, 4, -2.0, Y, -0.90, 0.2, laengs=False, name="luft"))
    b = raum("raum-labor", Camera((0.42, 0, 0.30), 4, 11, 4.9, 44, FORMAT), g, 64, sun_strength=0.0001, sky=0.016, ref=0.1, lamps=[((lampe[0], lampe[1], lampe[2] - 0.02), 3.4, 0.05)], tone=(0.66, 1.2), farbe={"dunkel": ("nacht", 0.7)}, schatten=0.35)
    b.strahl((-0.98 + 0.112 * 1.15, -0.27, z), (0.818, -0.27, z), (0.818, -0.95, z), aus=0.55)
    def dunkel(b):
        """Night: a blue wash that keeps clear of the lamp's circle."""
        H, W = b.B.obj.shape
        lum = gaussian_filter(np.clip(b.B.lum, 0, 1.2), 9 * b.u)
        wandboden = np.array([m.mat in ("putz", "boden") for m in b.meshes] + [False, False])[b.B.obj]
        m = np.clip(0.5 + (0.34 - lum) * 5, 0, 1) * wandboden
        n = np.clip(0.5 + (0.17 - lum) * 7, 0, 1) * (b.B.obj >= 0)
        return aq.wash(m, b.paper, aq.FARBE["nacht"], 0.50, wobble=6) + aq.wash(n, b.paper, aq.FARBE["nacht"], 0.45, wobble=6, edge=0.3)
    b.farbflaechen.append(dunkel)
    def schein(b):
        """The lamp's light as a warm breath around the bulb."""
        H, W = b.B.obj.shape
        c = b.P(lampe)
        y, x = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.hypot(x - c[0], (y - c[1]) * 1.05) / (W * 0.15)
        return aq.wash(np.clip(1.15 - r, 0, 1) * (b.B.keep if b.B.keep is not None else 1), b.paper, aq.FARBE["warm"], 0.45, edge=0.15, wobble=8)
    b.farbflaechen.append(schein)
    return b


STERNBILD = [(-0.95, 0.10), (-0.70, -0.70), (0.42, -0.72), (0.70, 0.08), (-0.95, 0.10), (0.70, 0.08), (1.22, 0.02), (1.20, -0.42), (0.58, -0.36)]  # a teacup, of course


@szene("raum-sternwarte", "Die Sternwarte: Das große Teleskop zeigt durch den offenen Kuppelspalt in die Sterne. Auf einem Tischchen steht etwas Schlankes unter einem Tuch.")
def sternwarte():
    R, z0 = 3.0, 1.30
    g, spalt, P = mo.kuppel(R, z0, 13, 0.95)
    r2, _ = mo.teleskop(46, 27, 2.75, 0.185)
    g += move(r2, (-0.46, 0.75, 0))
    # table with the thing under its sheet
    ti = A([1.42, 0.30, 0])
    g += move(mo.tischchen(0.34, 0.74), ti)
    T = tuch.rakete()
    s = 1.12
    g += move([tuch.stoff(T, hatch=0.9)], ti + [0, 0, 0.74], rot(0, 0, 20), s)
    g += move(t2.rakete(), ti + [0, 0, 0.74 + 0.013 * s], rot(0, 0, 20), s)
    # crank with its chain up to the dome
    k = A([2.30, 1.52, 1.02])
    g += move(mo.kurbelrad(0.23), k, rot(0, 0, -34))
    for d in (-0.05, 0.05):
        g.append(t.rope([k + [d, 0.15, 0.0], k + [d * 0.6, 0.15, 1.35]], 0.007, "messing", every=0.05))
    # spiral stair at the left, coming up through the floor
    tr = A([-1.72, 0.55, 0])
    g += move(mo.wendeltreppe(0.60, 9, 2.0, start=75, drehung=24), tr)
    a = np.radians(np.linspace(95, 330, 9))
    g += mo.gelaender([tr + [0.72 * math.cos(x), 0.72 * math.sin(x), 0] for x in a], 0.90, 13)
    # observer's steps
    g += move(t2.trittleiter(0.62, 3), (-1.02, -0.42, 0), rot(0, 0, 60), s=1.0)
    bo = mo.dielen(-3.2, 3.2, -2.4, 3.0, 0, 0.22, laengs=False, name="luft")
    g.append(bo)
    b = raum("raum-sternwarte", Camera((0.12, 0.6, 1.42), 2, -2.5, 5.0, 31, FORMAT), g, 65, sun=(0.32, 0.45, 0.85), sky=0.42, bereich=insel(ecke=0.8), farbe={"creme": ("papier", 0.5)}, zref=4.2, depth_fade=0.25)
    def himmel(b):
        """Night sky in the slit: dark wash with stars spared out."""
        H, W = b.B.obj.shape
        im = Image.new("L", (W, H), 0)
        ImageDraw.Draw(im).polygon([tuple(p) for p in b.P(spalt)], fill=255)
        m = (np.asarray(im) > 0) & (b.B.obj == -1)
        if b.B.keep is not None:
            m &= b.B.keep
        r = np.random.default_rng(8)
        ys, xs = np.nonzero(m)
        st = np.zeros((H, W), np.float32)
        y, x = np.mgrid[0:H, 0:W].astype(np.float32)
        def stern(cx, cy, rad):
            x0, x1, y0, y1 = int(cx - 18 * b.u), int(cx + 18 * b.u) + 1, int(cy - 18 * b.u), int(cy + 18 * b.u) + 1
            q = (slice(max(0, y0), y1), slice(max(0, x0), x1))
            dx, dy = np.abs(x[q] - cx), np.abs(y[q] - cy)
            d = np.hypot(dx, dy)
            k = np.maximum(np.clip(1.2 - d / rad, 0, 1), np.clip(1 - (dx * dy) / (0.35 * rad * b.u) - d / (4.2 * rad), 0, 1) if rad > 2.3 * b.u else 0)
            st[q] = np.maximum(st[q], k)
        if len(xs) == 0:
            return st[..., None] * 0
        # the constellation gets some air around it
        c = b.P(P(A([-0.022]), A([0.50])))[0]
        g_ = 40 * b.u
        for i in r.integers(0, len(xs), 105):
            size = b.u * r.choice([1.9, 2.5, 3.3], p=[0.55, 0.32, 0.13])
            if abs(xs[i] - c[0] - 0.13 * g_) > 1.45 * g_ or abs(ys[i] - c[1] - 0.32 * g_) > 0.85 * g_:
                stern(xs[i], ys[i], size)
        q = [(c[0] + a * g_, c[1] - e * g_) for a, e in STERNBILD]
        im = Image.new("L", (W * 2, H * 2), 0)
        ImageDraw.Draw(im).line([(p[0] * 2, p[1] * 2) for p in q], fill=255, width=max(1, int(3.0 * b.u)))
        st = np.maximum(st, gaussian_filter(np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255, 0.4) * 0.62)
        for p in q:
            stern(p[0], p[1], 4.4 * b.u)
        D = aq.wash(m.astype(np.float32), b.paper, aq.FARBE["nacht"], 1.0, wobble=2, flow=0.5) + aq.wash(m.astype(np.float32) * np.clip(0.75 + 0.5 * aq.noise((H, W), 160 * b.u, r, 2), 0, 1), b.paper, aq.FARBE["blau"], 0.6, edge=0.4)
        return D * (1 - np.clip(st, 0, 1))[..., None]
    b.farbflaechen.append(himmel)
    return b
