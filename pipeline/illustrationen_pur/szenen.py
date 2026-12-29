"""The motifs (pipeline/illustrationen/motive.md), one function per id."""
import math

import numpy as np
from PIL import Image, ImageDraw

import aquarell as aq
import teile as t
import teile2 as t2
from bild import Bild
from geo import *
from linien import Camera

SZENEN = {}


def szene(id, alt):
    def f(fn):
        SZENEN[id] = (fn, alt)
        return fn
    return f


@szene("level-01", "Eine Reihe Dominosteine mit einer Lücke in der Mitte, dahinter eine kleine Messingglocke.")
def level01():
    w = t.weg([(-0.34, -0.24), (-0.22, -0.12), (-0.05, -0.01), (0.15, 0.06), (0.36, 0.08)], 0.064)
    n = len(w)
    gap = (5, 6, 7)
    g = t.reihe(w[:n - 1], tilt={4: 11}, skip=gap)
    end = w[n - 2]
    g += move(t.glocke(), (end[0] + 0.125, end[1] + 0.01, 0), s=1.35)
    b = Bild("level-01", Camera((0.02, -0.03, 0.045), -33, 33, 1.30, 62), g, seed=11, rahmen=(0.05, 0.05, 0.95, 0.95))
    for i in gap:
        d = norm(w[i + 1] - w[i - 1])
        s = A([-d[1], d[0]])
        c = [(*(w[i] + d * a * 0.009 + s * e * 0.03), 0.0) for a, e in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
        for p, q in zip(c, c[1:]):
            b.hilf(p, q, over=9, a=0.75)
    b.achse((*(w[4] - 0.0), 0), (*w[10], 0))
    return b


@szene("level-05", "Eine Balkenwaage: Links drückt die Bowlingkugel die Schale bis auf den Boden, rechts oben schwebt eine Murmel.")
def level05():
    a, w, L = 0.30, 24, 0.33
    H = L + 0.018 + a * math.sin(math.radians(w)) + 0.002  # the lower pan just touches the ground
    g, (links, rechts) = t.balkenwaage(w, H, a, 0.128, L)
    g += [t.bowlingkugel(links)] + t.murmel(rechts)
    b = Bild("level-05", Camera((0, 0, 0.22), -9, 11, 1.7, 62), g, seed=5)
    b.achse((0, 0, H + 0.10), (0, 0, -0.03))
    b.hilf((-a - 0.05, 0, H), (a + 0.09, 0, H))
    b.kurve(lambda s: (a * math.cos(math.radians(-w - 6 + s * (2 * w + 12))), 0, H + a * math.sin(math.radians(-w - 6 + s * (2 * w + 12)))))
    return b


@szene("level-02", "Eine Kugelbahn endet hoch in der Luft. Die Murmel zögert an der Kante, der Korb steht unten daneben.")
def level02():
    g = []
    for i in range(2):
        g += move(t.schiene(stelzen=None), (-0.38 + 0.3 * i, 0.10, 0.44 - 0.05 * i))
    g += [m for x, z in ((-0.49, 0.478), (-0.23, 0.436), (0.03, 0.392)) for m in t.stelze((x, 0.10, 0), z - 0.014)]
    # the marble at the very edge
    g += t.murmel((0.048, 0.10, 0.393), turn=50)
    g += move(t.korb(), (0.33, -0.14, 0))
    b = Bild("level-02", Camera((-0.1, 0, 0.3), 24, 24, 1.7, 50), g, seed=22, rahmen=(0.05, 0.05, 0.95, 0.95))
    b.achse((0.07, 0.10, 0.52), (0.07, 0.10, -0.02))
    b.hilf((0.33, -0.14, 0.24), (0.33, -0.14, -0.03))
    b.mass((0.07, 0.10, 0.0), (0.33, -0.14, 0.0), 0)
    return b


@szene("level-03", "Eine Mauer aus Holzklötzen verdeckt die Glocke. Davor liegt eine Stahlkugel, daneben ein Winkelmesser an einer Bande.")
def level03():
    rng = np.random.default_rng(3)
    g = []
    s = 0.10
    for j, n in ((0, 5), (1, 3)):
        for i in range(n):
            x = -0.45 + (i + 0.5 * j) * (s + 0.003)
            g += move(t.klotz(rng=rng), (x, 0.10 + rng.normal() * 0.003, j * (s + 0.0005)), rot(0, 0, rng.normal() * 1.5 + 90 * rng.integers(0, 2)))
    g += move(t.glocke(), (-0.055, 0.255, 0), s=1.9)
    g += [t.kugel(0.04, (-0.18, -0.20, 0))]
    g += move(t.bande(), (0.36, -0.04, 0), rot(0, 0, 58))
    d = rot(0, 0, 58)
    # protractor leaning against the steel band
    wm = move(t.winkelmesser(0.085), (0, 0, 0), rot(90, 0, 90))
    wm = move(wm, (0, 0, 0.010), rot(0, 17, 0))
    g += move(wm, A([0.36, -0.04, 0]) + d @ A([-0.040, 0.0, 0]), d)
    b = Bild("level-03", Camera((0, 0, 0.1), -6, 27, 1.9, 62), g, seed=33, rahmen=(0.05, 0.05, 0.95, 0.95))
    q = A([0.36, -0.04, 0]) + d @ A([-0.02, 0, 0])
    n = d @ A([-1, 0, 0])
    b.achse(q, q + n * 0.36)
    b.hilf((-0.14, -0.195, 0.0), q)
    return b


@szene("level-04", "Eine einzige Kugel liegt auf einem Holzklotz. Links wartet eine Glocke, rechts ein Korb.")
def level04():
    g = move(t.klotz(s=0.1), (0, 0, 0), rot(0, 0, 0)) + [t.kugel(0.035, (0, 0, 0.1))]
    g += move(t.glocke(), (-0.36, 0, 0), s=1.7)
    g += move(t.korb(), (0.36, 0, 0))
    b = Bild("level-04", Camera((0, 0, 0.08), 0, 17, 1.9, 70), g, seed=44, rahmen=(0.05, 0.05, 0.95, 0.95))
    b.achse((0, 0, 0.27), (0, 0, -0.05))
    b.achse((-0.36, 0, 0.23), (-0.36, 0, -0.05))
    b.achse((0.36, 0, 0.23), (0.36, 0, -0.05))
    b.mass((-0.36, -0.20, 0), (0, -0.20, 0))
    b.mass((0, -0.20, 0), (0.36, -0.20, 0))
    return b


@szene("level-06", "Ein Eisengewicht hängt an einem dünnen Faden genau über einer Walnuss im Eierbecher.")
def level06():
    g, faden, x = t.galgen(0.50, 0.25)
    z = 0.33
    g += move(t.gewicht(), (x, 0, z))
    faden = faden + [(x, 0, z + 0.099)]
    P = np.concatenate([np.linspace(faden[i], faden[i + 1], 6, endpoint=False) for i in range(len(faden) - 1)] + [A(faden[-1:])])
    g.append(tube(P, 0.0014, 8, mat="stoff", w=0.75))
    g += t.schleife((-0.030, -0.004, 0.165), 1.15)
    g += move(move(t.eierbecher(), (0, 0, 0)) + move(t.walnuss(0.0195), (0, 0, 0.030)), (x, 0, 0), s=1.45)
    b = Bild("level-06", Camera((0.12, 0, 0.28), 14, 13, 1.9, 70), g, seed=66, rahmen=(0.05, 0.04, 0.95, 0.96), farbe={"eisen": ("petrol", 0.7)})
    b.achse((x, 0, 0.32), (x, 0, -0.03))
    b.mass((x + 0.085, 0, 0.110), (x + 0.085, 0, z), 0)
    return b


@szene("level-07", "Ein kleiner Gummiball liegt auf einem Trampolin vor einer hohen Kiste. Dahinter steht der Korb.")
def level07():
    g = move(t.kiste(0.25, 0.23, 0.50), (0.12, 0.06, 0), rot(0, 0, 4))
    g += move(t.trampolin(15, dent=0.012), (-0.21, -0.08, 0))
    g += t.gummiball((-0.205, -0.08, 0.085), axis=(0.5, -0.35, 1))
    g += move(t.korb(), (0.37, 0.20, 0))
    b = Bild("level-07", Camera((0.05, 0, 0.22), -14, 16, 2.0, 70), g, seed=77, rahmen=(0.05, 0.05, 0.95, 0.95))
    # the wish: a pencilled parabola that ends well below the crate's top
    p0, z0 = A([-0.205, -0.08]), 0.20
    b.kurve(lambda s: (*(p0 + (A([-0.02, 0.0]) - p0) * s), z0 + 0.62 * s * (1 - s) * 1.0), a=0.7)
    b.hilf((-0.03, -0.09, 0.5), (0.30, -0.06, 0.5))
    return b


@szene("level-08", "Ein Flaschenzug mit zwei Körben. Unten sitzt ein Blechauto, oben liegt eine einzelne Kugel und ist zu leicht.")
def level08():
    g, (l, r) = t.flaschenzug()
    g += [t.kugel(0.035, (l[0] - 0.005, l[1] - 0.025, l[2]))]
    g += move(t.auto(), (r[0] - 0.004, -0.005, r[2] + 0.028), rot(0, -7, -14), s=1.05)
    b = Bild("level-08", Camera((0, 0, 0.35), -18, 17, 2.3, 70), g, seed=88, rahmen=(0.05, 0.03, 0.95, 0.97))
    b.achse((0, 0, 0.80), (0, 0, -0.04))
    return b


def blatt(at, yaw, biegung, groesse=0.13, roll=0, pitch=0, seed=0):
    """Loose sheet in the wind with a small sketch on it."""
    rng = np.random.default_rng(seed)
    L, B = groesse * 1.35, groesse
    f = lambda u, v: ((u - 0.5) * L, (v - 0.5) * B, biegung * np.sin((u * 1.15 + 0.1) * np.pi) * 0.05 + 0.012 * np.sin(v * 4 + u * 3))
    m = sheet(f, 24, 18, "papier")
    pt = lambda u, v: np.stack([q for q in f(A(u), A(v))], -1)
    a = np.linspace(0, 2 * np.pi, 30)
    seg = lambda u0, v0, u1, v1, n=12: pt(np.linspace(u0, u1, n), np.linspace(v0, v1, n))
    for k in (1, -1):  # an inclined plane with a ball, a few hatches underneath
        o = [0, 0, 0.0008 * k]
        q = [seg(0.18, 0.30, 0.82, 0.30), seg(0.18, 0.30, 0.18, 0.66), seg(0.18, 0.66, 0.80, 0.30), pt(0.36 + 0.052 * np.cos(a), 0.655 + 0.07 * np.sin(a))]
        q += [seg(0.22 + i * 0.07, 0.27, 0.19 + i * 0.07, 0.19, 5) for i in range(8)]
        m.curves += [Curve(c + o, kind="fein", w=0.8) for c in q]
    return move(m, at, rot(roll, pitch, yaw))


def strohhut(R=0.115):
    r, h = 0.058, 0.055
    m = lathe([[(r * 1.02, 0.0), (R * 0.8, -0.002), (R, 0.006)], (R, 0.0085), [(R * 0.8, 0.001), (r * 1.04, 0.003)], (r, h * 0.75), arc(r - 0.012, h - 0.012, 0.012, 0, 90, 6), (0, h)], 84, "stroh")
    band = lathe([(r * 1.045, 0.004), (r * 1.035, 0.020), (r * 1.0, 0.020)], 84, "rot", outline=True)
    for rr, z in ((0.92, 0.0052), (0.80, 0.0028), (0.68, 0.0022)):
        m.curves.append(t.circle((0, 0, z), (0, 0, 1), R * rr, 72, "fein", 0.7))
    for q in (0.75, 0.5, 0.25):
        m.curves.append(t.circle((0, 0, h), (0, 0, 1), (r - 0.012) * q, 48, "fein", 0.7))
    for z in (0.027, 0.034):
        m.curves.append(t.circle((0, 0, z), (0, 0, 1), r * 1.01, 60, "fein", 0.7, off=0))
    unten = lathe([[(R, 0.006), (R * 0.8, -0.002), (r * 1.02, 0.0)], (r * 0.97, h * 0.7), (0, h * 0.94)], 84, "stroh")
    unten.N = -unten.N
    return [m, band, unten]


@szene("level-09", "Ein Ventilator bläst Papier und einen Strohhut davon. Eine Stahlkugel bleibt ungerührt liegen. Ein rotes Kabel führt zum Schalter.")
def level09():
    g = move(t2.ventilator(25), (-0.42, 0.10, 0), rot(0, 0, -47), s=1.55)
    g += [t.kugel(0.036, (-0.06, -0.02, 0))]
    g += blatt((0.02, 0.10, 0.25), 20, 0.7, 0.13, 50, -12, 1) + blatt((0.25, 0.16, 0.36), -25, -0.6, 0.12, 62, 24, 2) + blatt((0.46, 0.06, 0.17), 35, 0.8, 0.12, 35, -28, 3)
    g += move(strohhut(), (0.30, -0.02, 0.17), rot(48, 26, 10))
    g += move(t2.schalter(20), (0.24, -0.27, 0), rot(0, 0, 52), s=1.25)
    g.append(t2.kabel([(-0.40, 0.02), (-0.36, -0.08), (-0.26, -0.13), (-0.20, -0.23), (-0.07, -0.25), (0.02, -0.15), (0.13, -0.13), (0.26, -0.14), (0.33, -0.19), (0.29, -0.225)], 0.0052))
    b = Bild("level-09", Camera((0, 0, 0.12), 0, 23, 2.1, 70), g, seed=99, rahmen=(0.04, 0.05, 0.96, 0.95))
    rng = np.random.default_rng(9)
    for i in range(9):  # wind: long quick strokes
        y, z = rng.uniform(-0.02, 0.16), rng.uniform(0.10, 0.42)
        x0 = rng.uniform(-0.24, 0.16)
        s = np.linspace(0, 1, 12)
        L = rng.uniform(0.12, 0.26)
        b.before.append(lambda b, P=np.stack([x0 + L * s, y + 0 * s, z + 0.007 * np.sin(s * 3.2 + i) + 0.010 * s ** 3 * (1 if i % 2 else -1)], 1): b.pen.gesture(b.P(P), 1.5, b.pen.fine, 0.6, wob=0.8, start=0.2, end=0.05, taper=80))
    return b


@szene("level-10", "Ein Toaster mit zwei Scheiben Brot, darauf liegt eine Stahlkugel. Davor ist für das Frühstück gedeckt.")
def level10():
    g, h, hh = t2.toaster()
    g += [t.kugel(0.028, (0.010, 0.0, 0.1865))]
    g = move(g, (-0.03, 0.10, 0), rot(0, 0, 10))
    tisch = [t2.teller(0.078)]
    g += move(tisch, (0.045, -0.115, 0))
    g += move(t2.messer(0.16), (0.150, -0.115, 0), rot(0, 0, 84))
    g += move(t.eierbecher(0.055, 0.0245), (-0.095, -0.085, 0))
    g += move(t2.serviette(0.10), (-0.145, -0.150, 0), rot(0, 0, -12))
    b = Bild("level-10", Camera((0, 0, 0.08), -12, 24, 1.35, 70), g, seed=101, rahmen=(0.07, 0.05, 0.93, 0.95))
    return b


@szene("level-11", "Ein Elektromagnet hält eine Stahlkugel, einen Löffel, einen Schlüssel und eine Brille fest. Darunter wartet der leere Korb.")
def level11():
    g, pol = t2.elektromagnet(0.50, 0.21, 1.45)
    r = 0.045
    c = pol - [0, 0, r]
    g += [ball(r, c, "stahl")]
    g += move(t2.teeloeffel(), pol + [-0.040, -0.020, 0.010], rot(0, 16, -14), s=1.35)
    g += move(t2.tuerschluessel(), pol + [0.040, -0.012, 0.010], rot(0, -17, 20), s=1.45)
    g += move(t2.brille(), c + [0.006, -0.040, -0.040], rot(16, -12, 6), s=1.25)
    g += move(t.korb(0.105, 0.105), pol * [1, 1, 0] + [0.01, 0, 0])
    b = Bild("level-11", Camera((0.1, 0, 0.32), -10, 7, 1.9, 70), g, seed=111, rahmen=(0.05, 0.03, 0.95, 0.97))
    b.achse(c - [0, 0, 0.09], (c[0], 0, 0.08))
    return b


@szene("level-12", "Ein roter Ballon und ein Kaktus halten Abstand, ein Zollstock misst ihn nach. Oben auf einem Regal stehen Dominosteine.")
def level12():
    g = move(t2.ballon(0.115), (-0.30, 0, 0.36))
    faden = tube(spline([(-0.30, 0, 0.033), (-0.303, 0, 0.13), (-0.297, 0, 0.25), (-0.30, 0, 0.362)], 10), 0.0009, 6, mat="stoff", w=0.7)
    g += [faden] + move(t2.messinggewicht(), (-0.30, 0, 0), s=1.15)
    g += move(t2.kaktus(), (0.32, 0, 0), s=1.15)
    g += t2.zollstock(0.52, 6, at=(-0.262, -0.045, 0))
    # shelf, upper right
    y0, z0 = 0.16, 0.52
    g += [t.board(0.44, 0.10, 0.016, (0.30, y0, z0), "nussbaum", 4)]
    for x in (0.13, 0.47):
        k = extrude([(0, 0), [(0, 0), (0.030, -0.012), (0.055, -0.040), (0.070, -0.085)], (0.084, -0.085), (0.084, 0)], 0.012, mat="nussbaum", w=0.9)
        g += move(k, (x - 0.006, y0 - 0.04, z0), A([[0, 0, 1], [1, 0, 0], [0, 1, 0]]))
    g += move(t.reihe([(0.125 + i * 0.052, y0) for i in range(7)], tilt={0: 0}, seed=12), (0, 0, z0 + 0.016), s=1.0)
    b = Bild("level-12", Camera((0, 0, 0.3), -17, 13, 2.3, 70), g, seed=122, rahmen=(0.05, 0.03, 0.95, 0.97))
    b.hilf((-0.30, -0.045, 0.10), (-0.30, -0.045, -0.03))
    b.hilf((0.26, -0.045, 0.10), (0.26, -0.045, -0.03))
    return b


@szene("level-13", "Ein roter Lichtstrahl trifft einen Spiegel und biegt ab. Dahinter schläft ein Blechroboter.")
def level13():
    z = 0.10
    g = move(t2.laser(), (-0.34, 0.02, 0))
    g += move(t2.spiegel(), (0.20, 0.02, 0), rot(0, 0, 45))   # turns the ray towards the viewer
    g += move(t2.roboter(16), (-0.03, 0.30, 0), rot(0, 0, -14), s=1.55)
    b = Bild("level-13", Camera((0, 0, 0.08), -8, 31, 2.0, 70), g, seed=133, rahmen=(0.05, 0.05, 0.95, 0.80))
    a = (-0.34 + 0.112, 0.02, z)
    m = (0.20 - 0.002 * 0.7, 0.02, z)
    b.strahl(a, m, (m[0], -0.40, z), aus=0.45)
    b.hilf((-0.16, 0.02, 0), (0.20, 0.02, 0))
    b.hilf((0.20, 0.02, 0), (0.20, -0.40, 0))
    b.kurve(lambda s: (0.20 - 0.07 * math.cos(s * math.pi / 2), 0.02 - 0.07 * math.sin(s * math.pi / 2), 0))
    return b


@szene("level-14", "Eine Murmel lehnt in ihrer Bahn an einem Eiswürfel. Ein Tropfen fällt in eine Schüssel.")
def level14():
    g = move(t.schiene(0.52, 0.115), (0, 0, 0.15))
    f = lambda x: 0.15 + 0.115 * (0.26 - x) / 0.52
    ang = math.degrees(math.atan2(0.115, 0.52))
    g += [m for x in (-0.20, 0.16) for m in t.stelze((x, 0, 0), f(x) - 0.014)]
    xm = -0.030
    g += t.murmel((xm, 0, f(xm) + 0.001), 0.034, 35)
    # block of ice, edges already soft
    k = 0.032
    sd = lambda p: (lambda q: np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - 0.008)(np.abs(p) - A([k - 0.008, k - 0.004, k - 0.006]))
    eis = surface(sd, (-0.045,) * 3, (0.045,) * 3, 0.0026, "glas")
    eis.name = "eis"
    eis.pigment = ("blau", 0.75)
    c = A([xm + 0.034 + k + 0.001, 0, 0])
    c[2] = f(c[0]) + k + 0.004
    e = k * 0.86
    kanten = [((-e, -k, e), (e, -k, e)), ((e, -k, e), (e, -k, -e)), ((-e, -k, e), (-e, -k, -e)), ((-e, -e, k), (-e, e, k)), ((e, -e, k), (e, e, k)), ((-e, e, k), (e, e, k)), ((-e, -e, k), (e, -e, k)), ((k, -e, e), (k, -e, -e))]
    eis.curves = [Curve([p, q], kind="glasfein", w=1.1) for p, q in kanten]
    eis.curves += [Curve(spline(p, 5), kind="glasfein", w=0.7) for p in (((-0.6 * k, -k, 0.5 * k), (-0.2 * k, -k, 0.1 * k), (-0.35 * k, -k, -0.4 * k)), ((0.1 * k, -k, 0.6 * k), (0.3 * k, -k, 0.2 * k)), ((0.4 * k, -k, -0.1 * k), (0.6 * k, -k, -0.5 * k)))]
    g += move(eis, c, rot(0, ang, 0))
    # drop and bowl
    xt = c[0] + 0.012
    tr = lambda s: lathe([[(float(0.0062 * s * math.sin(a) * (1 - 0.45 * a / math.pi)), float(s * (-0.0062 * math.cos(a) + (0.010 * max(0, a / math.pi - 0.5) ** 2 * 4)))) for a in np.linspace(0, math.pi, 16)]], 30, "glas")
    d = tr(1.25)
    d.pigment = ("blau", 1.0)
    g += move(d, (xt, -0.057, 0.092))
    R, h = 0.082, 0.040
    schuessel = lathe([(0, 0), (R * 0.55, 0), (R * 0.55, 0.004), [(R * 0.55, 0.004), (R * 0.80, 0.014), (R * 0.94, h)], (R * 1.02, h), (R * 1.02, h + 0.003), (R * 0.92, h + 0.003), [(R * 0.92, h + 0.003), (R * 0.76, 0.016), (R * 0.5, 0.007), (0, 0.006)]], 96, "creme")
    wasser = cyl(R * 0.585, 0.0005, (0, 0, 0.0095), "eis")
    for q in (0.12, 0.24):
        wasser.curves.append(t.circle((0.01, -0.01, 0.0101), (0, 0, 1), R * q, 40, "fein", 0.8))
    g += move([schuessel, wasser], (xt - 0.004, -0.057, 0))
    b = Bild("level-14", Camera((0, 0, 0.13), 13, 19, 1.8, 70), g, seed=144, rahmen=(0.04, 0.06, 0.96, 0.94), farbe={"eis": ("blau", 0.8)})
    b.hilf((xt, -0.057, f(xt) - 0.02), (xt, -0.057, 0.01))
    for dx in (-0.004, 0.004):
        b.tusche([(xt + dx, -0.057, 0.112), (xt + dx, -0.057, 0.124)], 1.4, 0.7)
    return b


@szene("level-15", "Eine kleine Messingkanone mit sehr kurzer Lunte. Die Streichholzschachtel liegt in respektvollem Abstand.")
def level15():
    g, m, d, up, loch = t2.kanone(28)
    p = spline([loch, loch + up * 0.010 - d * 0.002, loch + up * 0.019 - d * 0.010, loch + up * 0.021 - d * 0.019], 6)
    s = t.rope(p, 0.0030, "stoff", every=0.0075, w=0.8)
    s._r = 0.0030
    g.append(s)
    # gunner's quadrant: one leg in the bore, the plumb line reads the elevation on the arc
    r = 0.078
    q = extrude([(0, 0), (r, 0), arc(0, 0, r, 0, 90, 24)], 0.004, holes=[[(r * 0.14, r * 0.14), (r * 0.62, r * 0.14), arc(0, 0, r * 0.68, 12, 78, 14), (r * 0.14, r * 0.62)]], mat="buche")
    for a in range(0, 91, 5):
        c, z = math.cos(math.radians(a)), math.sin(math.radians(a))
        k = 0.82 if a % 15 == 0 else 0.90
        q.curves.append(t.line([(r * k * c, r * k * z, 0.0042), (r * 0.985 * c, r * 0.985 * z, 0.0042)], (0, 0, 1), w=0.8))
        q.curves.append(t.line([(r * k * c, r * k * z, -0.0002), (r * 0.985 * c, r * 0.985 * z, -0.0002)], (0, 0, -1), w=0.8))
    ex, ez = d, -up
    R = np.stack([ex, ez, np.cross(ex, ez)], 1)
    o = m + d * 0.010 - up * 0.004
    g += move(q, o + A([0, -0.006, 0]), R)
    L = np.stack([ex, np.cross(up, ex), up], 1)
    g += move(box(0.150, 0.007, 0.007, (0, 0, 0), "buche", w=0.9), o + ex * 0.004 - up * 0.0035, L)
    lot = o + A([0, -0.012 if np.cross(ex, ez)[1] > 0 else -0.012, 0])
    g.append(tube([lot, lot - A([0, 0, 0.088])], 0.0009, 6, mat="stoff", w=0.8))
    g += move(lathe([(0, -0.016), [(0, -0.016), (0.0045, -0.004), (0.0055, 0.002)], (0.0030, 0.006), (0, 0.007)], 24, "messing", w=0.9), lot - A([0, 0, 0.094]), s=1.2)
    g += move(t2.streichholzschachtel(), (-0.225, 0.235, 0), rot(0, 0, 20), s=1.3)
    b = Bild("level-15", Camera((0, 0, 0.09), 9, 22, 1.5, 70), g, seed=155, rahmen=(0.05, 0.06, 0.93, 0.94))
    b.mass((-0.185, 0.20, 0), (-0.075, 0.07, 0))
    ax = A([-0.005, 0, 0.082])
    b.achse(ax - d * 0.14, ax + d * 0.24)
    return b


@szene("level-16", "Ein Ventilator bläst gegen eine Kerze, ihre Flamme liegt waagerecht. Davor liegen drei abgebrannte Streichhölzer.")
def level16():
    g = move(t2.ventilator(25), (-0.27, 0.03, 0), rot(0, 0, -42), s=1.35)
    k, docht = t2.kerze(0.125, schnur=False)
    q = 1.75
    o = A([0.13, 0.0, 0])
    g += move(k, o, s=q)
    for (x, y, a) in ((-0.105, -0.125, 8), (-0.060, -0.165, -21), (0.030, -0.150, 34)):
        g += move(t2.streichholz((0, 0, 0), 0, 0, 0.045, True), (x, y, 0), rot(0, 0, a), s=2.0)
    b = Bild("level-16", Camera((0, 0, 0.12), -4, 17, 1.6, 70), g, seed=166, rahmen=(0.05, 0.06, 0.80, 0.94))
    w = o + docht * q
    P = lambda pts: w + A([(x * 1.25, 0, z * 1.35) for x, z in pts])
    aus = np.concatenate([spline([(-0.006, -0.002), (0.000, 0.013), (0.022, 0.021), (0.048, 0.015), (0.070, 0.011), (0.092, 0.020)], 10), spline([(0.092, 0.020), (0.080, 0.006), (0.062, 0.001), (0.072, -0.008)], 8), spline([(0.072, -0.008), (0.050, -0.005), (0.028, -0.009), (0.008, -0.010), (-0.006, -0.002)], 8)])
    inn = spline([(0.001, 0.000), (0.012, 0.010), (0.028, 0.010), (0.044, 0.005), (0.028, 0.000), (0.012, -0.004)], 8, True)
    b.tusche(P(aus), 2.6, 0.95, "ink", start=0.4, end=0.3)
    b.tusche(P(inn), 1.5, 0.8, "fine", start=0.4, end=0.3)
    def flamme(b):
        H, W = b.B.obj.shape
        im = Image.new("L", (W, H), 0)
        ImageDraw.Draw(im).polygon([tuple(p) for p in b.P(P(aus))], fill=255)
        im2 = Image.new("L", (W, H), 0)
        ImageDraw.Draw(im2).polygon([tuple(p) for p in b.P(P(inn))], fill=255)
        a, i = np.asarray(im) / 255.0, np.asarray(im2) / 255.0
        return aq.wash(np.clip(a - i, 0, 1), b.paper, aq.FARBE["ocker"], 1.5, wobble=1.5) + aq.wash(a * (np.mgrid[0:H, 0:W][1] > b.P(P([(0.045, 0)]))[0, 0]), b.paper, aq.FARBE["rot"], 0.4, wobble=2)
    b.farbflaechen.append(flamme)
    for k, (dz, L) in enumerate(((0.024, 0.085), (0.031, 0.06))):
        s = np.linspace(0, 1, 26)
        b.tusche(P(np.stack([0.100 + L * s, dz + 0.012 * s + 0.005 * s * np.sin(s * 9 + k)], 1)), 1.4, 0.65, start=0.3, end=0.05, taper=90)
    rng = np.random.default_rng(16)
    for i in range(7):
        s = np.linspace(0, 1, 12)
        x0, z = rng.uniform(-0.13, 0.0), rng.uniform(0.13, 0.36)
        q = np.stack([x0 + rng.uniform(0.09, 0.17) * s, -0.02 + 0 * s, z + 0.004 * np.sin(s * 3.2 + i) + 0.006 * s ** 3 * (1 if i % 2 else -1)], 1)
        b.before.append(lambda b, q=q: b.pen.gesture(b.P(q), 1.5, b.pen.fine, 0.6, wob=0.8, start=0.2, end=0.05, taper=80))
    return b


@szene("level-17", "Ein Ballon zieht an seinem Faden nach oben, unten hält ihn ein Messinggewicht. Hoch darüber wartet eine Auslöserplatte.")
def level17():
    z = 0.22
    g = move(t2.ballon(0.130), (0, 0, z))
    g += [tube([(0, 0, 0.034), (0, 0, z + 0.004)], 0.0009, 6, mat="stoff", w=0.8)]
    g += move(t2.messinggewicht(), (0, 0, 0), s=1.3)
    R, top = 0.95, 0.80
    rp = t2.rippe(R, 64, 120)
    g += move(rp, (0, 0.0, top - R))
    # planks of the dome behind the rib, only hinted at
    for k in (1, 2):
        th = np.radians(np.linspace(66 - k, 118 + k, 40))
        rr = R + 0.034
        rp.curves += [Curve(np.stack([rr * np.cos(th), np.full(40, 0.07 * k), rr * np.sin(th)], 1), kind="fein", w=0.9)]
    g[-1].curves += [Curve(c.pts + A([0, 0, top - R]), kind="fein", w=0.9) for c in rp.curves[-2:]]
    g += move(t2.ausloeser(0.050), (0, 0, top - 0.020 - 0.078 * 1.7), s=1.7)
    b = Bild("level-17", Camera((0, 0, 0.4), -16, -7, 2.4, 70), g, seed=177, rahmen=(0.08, 0.03, 0.92, 0.97))
    b.achse((0, 0, top + 0.09), (0, 0, -0.03))
    b.mass((0.20, 0, 0.519), (0.20, 0, top - 0.153))
    b.hilf((0.02, 0, 0.519), (0.215, 0, 0.519))
    b.hilf((0.05, 0, top - 0.153), (0.215, 0, top - 0.153))
    return b


@szene("level-18", "Eine Stahlkugel mit abgewetztem Gepäckanhänger liegt am Fuß einer kleinen Trittleiter.")
def level18():
    g = move(t2.trittleiter(), (0, 0.05, 0), rot(0, 0, 24))
    r = 0.040
    k = A([0.115, -0.150, 0])
    g += [ball(r, k + [0, 0, r], "stahl")]
    # string once around the ball, then to the tag
    a = np.linspace(0, 2 * np.pi, 49)[:-1]
    R = rot(62, 14, 0)
    g.append(t.rope(np.concatenate([(np.stack([np.cos(a), np.sin(a), 0 * a], 1) * (r + 0.0012)) @ R.T + k + [0, 0, r]] * 1), 0.0016, twist=False, w=0.8))
    kn = k + A([-0.024, -0.034, r + 0.004])
    tag = A([-0.052, -0.190, 0.001])
    g += [ball(0.0034, kn, "stoff", w=0.8)]
    g.append(t.rope(spline([kn, kn + [-0.016, -0.014, -0.012], (tag[0] + 0.030, tag[1] + 0.012, 0.004), (tag[0] - 0.0095 + 0.010, tag[1], 0.003)], 10), 0.0015, twist=False, w=0.8))
    g += move(t2.anhaenger(), tag, rot(0, 0, 188), s=1.25)
    b = Bild("level-18", Camera((0, 0, 0.12), -4, 20, 1.6, 70), g, seed=188, rahmen=(0.08, 0.04, 0.92, 0.96))
    return b


@szene("level-19", "Zwei Dominoreihen, eine kurz, eine mit Umweg, treffen sich an derselben Glocke. Davor liegt eine Taschenuhr.")
def level19():
    g = move(t.glocke(), (0, 0.10, 0), s=1.5)
    d = 0.058
    links = [(-0.135 - i * d, 0.10) for i in range(6)][::-1]
    g += t.reihe(links, seed=3)
    w = t.weg([(0.135, 0.10), (0.24, 0.115), (0.34, 0.20), (0.47, 0.20), (0.53, 0.08), (0.44, -0.02), (0.30, -0.035), (0.21, -0.12), (0.27, -0.225), (0.42, -0.24), (0.56, -0.20)], d)
    g += t.reihe(w[::-1], seed=8)
    u = move(t2.taschenuhr(), (-0.16, -0.21, 0), rot(0, 0, -28), s=2.5)
    g += u
    o = A([-0.16, -0.21]) + (rot(0, 0, -28) @ A([0, 0.032 * 1.02 + 0.026, 0]))[:2] * 2.5
    g += t2.uhrkette([tuple(o), (o[0] + 0.03, o[1] + 0.05), (o[0] - 0.02, o[1] + 0.085), (o[0] - 0.09, o[1] + 0.06), (o[0] - 0.17, o[1] + 0.075), (o[0] - 0.24, o[1] + 0.03)], 0.015)
    b = Bild("level-19", Camera((0, 0, 0.03), -4, 38, 2.0, 70), g, seed=199, rahmen=(0.04, 0.06, 0.96, 0.94))
    return b


@szene("level-20", "Unter einem Bettlaken steht etwas Schlankes mit vier roten Flossen. Eine Zündschnur führt zu einer Streichholzschachtel.")
def level20():
    import tuch
    z = 0.013
    P = tuch.rakete()
    g = move(t2.rakete(), (0, 0, z)) + [t2.startplatte()]
    g.append(tuch.stoff(P, hatch=0.9))
    g.append(t2.zuendschnur([(0.03, -0.03, 0.020), (0.075, -0.085, 0.016), (0.115, -0.13, 0.004), (0.19, -0.20), (0.13, -0.29), (0.0, -0.27), (-0.10, -0.32), (-0.05, -0.41), (0.07, -0.42), (0.145, -0.445)], 0.0042))
    g += move(t2.streichholzschachtel(), (0.245, -0.40, 0), rot(0, 0, -28), s=1.35)
    b = Bild("level-20", Camera((0, 0, 0.2), -10, 21, 2.0, 70), g, seed=200, rahmen=(0.06, 0.03, 0.94, 0.97))
    b.achse((0, 0, 0.60), (0, 0, 0.53))
    return b


@szene("haende", "Zwei ältere Hände mit hochgekrempelten Ärmeln stellen mit einer Pinzette einen Dominostein in die Reihe.")
def haende():
    import figur as f
    k = 0.56  # stones of an ordinary game
    g = []
    d = 0.036
    for i in (-4, -3, -2, -1, 1, 2, 3):
        rng = np.random.default_rng(40 + i)
        g += move(t.domino(int(rng.integers(0, 7)), int(rng.integers(1, 7))), (i * d, 0, 0), rot(0, 0, rng.normal() * 1.5), s=k)
    # the stone in the tweezers, still a little askew
    g += move(t.domino(5, 3), (0.002, 0.0, 0.010), rot(0, 5, 3), s=k)
    top = A([0.003, 0.0, 0.010 + 0.12 * k])
    # tweezers grip the thickness of the stone from above
    achse = norm(A([0.16, -0.50, 0.85]))
    spitze = top - A([0, 0, 0.012])
    pz = f.pinzette(0.125, 0.0125)
    Rz = align(achse, up=(0.0, -1.0, 0.0))
    if abs((Rz @ A([1, 0, 0]))[0]) < 0.7:
        Rz = align(achse, up=(1.0, 0.0, 0.0))
    g += move(pz, spitze, Rz)
    beuge = dict(zeige=(42, 40, 18), mittel=(52, 46, 24), ring=(62, 58, 34), klein=(66, 60, 36))
    lokal_arm = None
    h, tp = f.hand(beuge, dict(zeige=3), ((-34, -48), (-8, -46), (4, -36)), griff=0.004, arm=0.01, seed=5)
    pinch = tp["zeige"] - tp["zeige_dir"] * 0.004 - tp["zeige_u"] * 0.0085
    netz = A([-0.030, 0.062, 0.010])
    ld = norm(netz - pinch)
    _, R, _ = f.fassen([], tp, pinch, ld, (0.25, -0.1, 1), (0, 0, 0), achse, (0.45, 0.35, 0.8))
    arm_w = norm(A([0.10, -1.0, -0.10]))
    h, tp = f.hand(beuge, dict(zeige=3), ((-34, -48), (-8, -46), (4, -36)), griff=0.004, arm=0.13, arm_dir=R.T @ arm_w, seed=5)
    h, R, o = f.fassen(h, tp, pinch, ld, (0.25, -0.1, 1), spitze + achse * 0.052, achse, (0.45, 0.35, 0.8))
    g += h + f.aermel(o + arm_w * 0.105, arm_w, 0.15, (0.036, 0.046), 3)
    # the other hand steadies the neighbour
    beuge = dict(zeige=(16, 22, 12), mittel=(58, 66, 36), ring=(66, 72, 40), klein=(68, 70, 40))
    dau = ((-30, -26), (6, -30), (20, -26))
    h, tp = f.hand(beuge, {}, dau, rechts=False, arm=0.01, seed=6)
    zd, zu = norm(A([0.10, 0.80, -0.55])), A([-0.10, 0.5, 0.8])
    q = tp["zeige"] - tp["zeige_u"] * 0.0062
    ziel = A([-d, -0.004, 0.12 * k + 0.0012])
    _, R, _ = f.fassen([], tp, q, tp["zeige_dir"], tp["zeige_u"], (0, 0, 0), zd, zu)
    arm_w = norm(A([-0.12, -1.0, -0.04]))
    al = (R.T @ arm_w) * [-1, 1, 1]
    h, tp = f.hand(beuge, {}, dau, rechts=False, arm=0.13, arm_dir=al, seed=6)
    h, R, o = f.fassen(h, tp, q, tp["zeige_dir"], tp["zeige_u"], ziel, zd, zu)
    g += h + f.aermel(o + arm_w * 0.105, arm_w, 0.15, (0.036, 0.046), 4)
    b = Bild("haende", Camera((0, -0.1, 0.05), -34, 38, 1.1, 70, size=(1400, 1400)), g, seed=7, rahmen=(0.05, 0.05, 1.42, 1.42), farbe={"haut": ("haut", 0.55), "stoff": None}, licht=0.72,
             bereich=lambda x, y: 0.93 - np.hypot((x - 0.05) * 0.93, (y - 0.06) * 0.98) * 0.78, rauh=0.012)
    def zart(b):  # skin: only real shade is hatched, no blotches between the tendons
        haut = np.array([m.mat == "haut" for m in b.meshes] + [False, False])[b.B.obj]
        b.dark = np.where(haut, np.clip((b.dark - 0.30) * 1.15, 0, 1), b.dark)
    b.before.append(zart)
    return b


@szene("handschuhe", "Abgewetzte Lederhandschuhe liegen übereinander auf einer gefalteten Zeichnung, daneben eine Schutzbrille.")
def handschuhe():
    import figur as f
    rng = np.random.default_rng(6)
    g = []
    # the drawing, folded in four, with a gear and an inclined plane on it
    W_, H_ = 0.36, 0.27
    for i in range(3):
        k = 1 - 0.018 * i
        def blatt_(u, v, i=i, k=k):
            x, y = (u - 0.5) * W_ * k, (v - 0.5) * H_ * k
            z = 0.0012 + 0.0022 * i + 0.0035 * np.exp(-((u - 0.5) / 0.03) ** 2) + 0.010 * np.clip(u - 0.86, 0, 1) ** 1.5 * 14 * np.clip(v - 0.6, 0, 1) + 0.0010 * np.sin(u * 9 + v * 4)
            return x + 0.004 * i, y - 0.003 * i, z
        s = sheet(blatt_, 60, 46, "papier_")
        g.append(s)
    pt = lambda u, v: np.stack(blatt_(A(u), A(v)), -1) + [0, 0, 0.0006]
    zug = lambda q, w=0.8: s.curves.append(Curve(pt(A(q)[:, 0], A(q)[:, 1]), kind="fein", w=w))
    a = np.linspace(0, 2 * np.pi, 60)
    asp = W_ / H_
    for cx, cy, r, zz in ((0.80, 0.23, 0.075, 16), (0.905, 0.385, 0.045, 10)):
        rr = r * (1 + 0.075 * np.sign(np.sin(np.linspace(0, 2 * np.pi, 200) * zz)))
        aa = np.linspace(0, 2 * np.pi, 200)
        zug(np.stack([cx + rr * np.cos(aa), cy + rr * asp * np.sin(aa)], 1))
        zug(np.stack([cx + r * 0.30 * np.cos(a), cy + r * 0.30 * asp * np.sin(a)], 1))
        zug([(cx - r * 1.35, cy), (cx + r * 1.35, cy)], 0.6)
        zug([(cx, cy - r * 1.35 * asp), (cx, cy + r * 1.35 * asp)], 0.6)
    zug(np.stack([np.linspace(0.5, 0.5, 20), np.linspace(0.02, 0.98, 20)], 1), 0.9)
    zug(np.stack([np.linspace(0.03, 0.97, 30), np.full(30, 0.955)], 1), 0.6)
    zug(np.stack([np.linspace(0.03, 0.97, 30), np.full(30, 0.045)], 1), 0.6)
    g = move(g, (0.03, -0.01, 0), rot(0, 0, -9))
    g += move(f.handschuh(None, 2, rechts=False), (-0.045, -0.065, 0.007), rot(0, 0, 38), s=1.0)
    g += move(f.handschuh("mittel", 3), (0.055, -0.085, 0.034), rot(-3, 0, 14), s=1.0)
    g += move(f.schutzbrille(), (0.205, -0.115, 0.004), rot(0, 0, 24), s=1.05)
    return Bild("handschuhe", Camera((0, 0, 0), -10, 64, 1.2, 70, size=(1400, 1400)), g, seed=17, rahmen=(0.05, 0.05, 0.95, 0.95), farbe={"papier_": ("papier", 0.8), "spiegel": ("petrol", 0.5), "stoff": ("grau", 0.5)}, licht=0.72)


@szene("ruecken", "Adele von hinten in Reisemantel und Hut, in der einen Hand den Koffer, unter dem Arm eine gerollte Zeichnung.")
def ruecken():
    import figur as f
    g = []
    rng = np.random.default_rng(3)
    ph = rng.uniform(0, 6.28, 6)
    # hem swings out, folds deepen towards it; a kick pleat in the middle of the back
    def falten(a, s):
        d = np.angle(np.exp(1j * (a + np.pi / 2)))
        t_ = np.clip(1 - s * 1.25, 0, 1) ** 1.3  # 1 at the hem
        w = 0.050 * np.sin(5 * a + ph[0]) + 0.042 * np.sin(8 * a + ph[1]) + 0.022 * np.sin(13 * a + ph[2])
        taille = np.exp(-((s - 0.62) / 0.05) ** 2)
        return 1 + t_ * w * 1.35 - 0.055 * t_ * np.exp(-(d / 0.05) ** 2) + 0.012 * taille * np.sin(17 * a + ph[3])
    z = (0.40, 0.62, 0.84, 1.00, 1.14, 1.28, 1.385, 1.435, 1.455)
    m, P = f.loft(z, (0.262, 0.236, 0.205, 0.168, 0.182, 0.203, 0.192, 0.115, 0.066), (0.205, 0.180, 0.155, 0.122, 0.125, 0.122, 0.100, 0.078, 0.060), 0.0, (0.02, 0.012, 0.0, 0.0, 0.0, 0.0, 0.0, 0.006, 0.010), falten, exp=2.35)
    m.curves += [Curve(P[0], closed=True, w=1.1), Curve(P[2], kind="fein", w=0.7)]
    g.append(m)
    # back seam and pleat
    zz = np.linspace(1.42, 0.93, 40)
    m.curves.append(f.auf(m, np.stack([0 * zz, np.full(40, -0.30), zz], 1), 0.8))
    for x in (-0.012, 0.014):
        zz = np.linspace(0.90, 0.405, 40)
        m.curves.append(f.auf(m, np.stack([x * np.linspace(0.4, 1.6, 40), np.full(40, -0.30), zz], 1), 1.0))
    # half belt with two buttons
    for zb in (1.030, 1.068):
        aa = np.linspace(-2.45, -0.70, 50)
        m.curves.append(f.auf(m, np.stack([0.17 * np.cos(aa), 0.125 * np.sin(aa), np.full(50, zb)], 1), 1.2))
    for x in (-0.055, 0.055):
        q, n = on(m, [(x, -0.13, 1.049)])
        g += move(lathe([(0, 0), (0.0125, 0), [(0.0125, 0.0), (0.0115, 0.004), (0, 0.0045)]], 24, "messing", w=0.9), q[0], align(n[0]))
    # collar, turned down
    a = np.linspace(0, 2 * np.pi, 90)
    kr = lambda u, v: ((0.064 + 0.052 * u ** 1.2) * np.cos(v * 2 * np.pi) * (1 + 0.10 * u * np.abs(np.cos(v * 2 * np.pi)) ** 4), 0.010 + (0.058 + 0.040 * u) * np.sin(v * 2 * np.pi), 1.492 - 0.078 * u ** 1.5 - 0.012 * u * np.sin(v * 2 * np.pi) ** 4)
    k = sheet(kr, 14, 100, "mantel", borders=False)
    k.sheet = False
    o = k.V - A([0, 0.01, 1.40])
    k.N = np.where(((k.N * o).sum(1) < 0)[:, None], -k.N, k.N)
    k.curves = [Curve(np.stack(kr(np.ones(100), np.linspace(0, 1, 100)), 1), closed=True, w=1.1), Curve(np.stack(kr(np.zeros(100), np.linspace(0, 1, 100)), 1), closed=True)]
    k.curves.append(Curve(np.stack(kr(np.full(100, 0.88), np.linspace(0, 1, 100)), 1), kind="fein", w=0.7))
    g.append(k)
    # sleeves
    def aermel(pts, radien, seed):
        r2 = np.random.default_rng(seed)
        pp = spline(pts, 16)
        rr = np.interp(np.linspace(0, 1, len(pp)), np.linspace(0, 1, len(radien)), radien)
        s_ = np.linspace(0, 1, len(pp))
        rr = rr * (1 + 0.030 * np.sin(s_ * 40 + r2.uniform(0, 6)) * np.exp(-((s_ - 0.48) / 0.16) ** 2) + 0.012 * np.sin(s_ * 23))
        q = tube(pp, 1.0, 40, mat="mantel", radii=rr)
        # creases in the bend of the arm
        neig = r2.choice([-1, 1])
        for _ in range(6):
            c = r2.normal(0.48, 0.10)
            i = int(np.clip(c, 0.08, 0.9) * (len(pp) - 1))
            t0 = norm(pp[min(i + 1, len(pp) - 1)] - pp[i - 1])
            s1 = norm(np.cross(t0, [0, 1, 0.1]))
            a0, a1 = r2.uniform(-1.1, 0.0), r2.uniform(0.2, 1.1)
            w = np.linspace(a0, a1, 14)
            e = pp[i] + (s1 * np.sin(w)[:, None] + A([0, -1.0, 0]) * np.cos(w)[:, None]) * rr[i] + np.outer(0.02 * (w - a0) * neig, t0)
            q.curves.append(f.auf(q, e, 0.9))
        i = int(0.93 * (len(pp) - 1))
        t0 = norm(pp[i + 1] - pp[i - 1])
        w = np.linspace(0, 2 * np.pi, 60)
        s1 = norm(np.cross(t0, [0, 1, 0.1]))
        s2 = np.cross(t0, s1)
        q.curves.append(f.auf(q, pp[i] + (s1 * np.cos(w)[:, None] + s2 * np.sin(w)[:, None]) * rr[i], 1.0))
        return q
    g.append(aermel([(-0.150, 0.0, 1.352), (-0.218, -0.004, 1.250), (-0.262, -0.018, 1.080), (-0.285, 0.010, 0.930), (-0.290, 0.030, 0.840)], (0.066, 0.064, 0.055, 0.052, 0.050), 1))
    g.append(aermel([(0.150, 0.0, 1.352), (0.218, -0.012, 1.245), (0.262, -0.055, 1.110), (0.232, 0.060, 1.045), (0.160, 0.150, 1.055)], (0.066, 0.064, 0.058, 0.052, 0.050), 2))
    # suitcase in the left hand
    kf = f.koffer()
    kg = A([-0.300, 0.040, 0.425])
    g += move(kf, kg, rot(0, 0, 9))
    hz = 0.425 + 0.31 + 0.031
    h, tp = f.hand(dict(zeige=(70, 82, 45), mittel=(72, 84, 45), ring=(74, 84, 45), klein=(76, 82, 45)), daumen=((-28, -52), (24, -52), (52, -30)), rechts=False, arm=0.045, nagel=False, seed=8)
    griff = (tp["mittel"] + tp["ring"]) / 2 * 0.5 + A([0.0, 0.088, -0.012]) * 0.5
    h, R, o = f.fassen(h, tp, griff, (0, 1, 0), (0, 0, 1), (-0.300, 0.040, hz), (0.03, -0.02, -1), (-1.0, -0.12, 0))
    g += h
    g.append(t2.zuendschnur([(-0.372, -0.120, 0.425 + 0.248), (-0.392, -0.135, 0.640), (-0.398, -0.150, 0.560), (-0.385, -0.165, 0.500), (-0.402, -0.180, 0.450), (-0.425, -0.185, 0.430), (-0.440, -0.180, 0.445)], 0.0052, 0.014))
    # roll of drawings under the right arm
    p0, p1 = A([0.232, -0.33, 1.150]), A([0.205, 0.40, 1.205])
    rl = tube([p0, p1], 0.036, 44, mat="papier_")
    d = norm(p1 - p0)
    w = np.linspace(0, 6 * np.pi, 120)
    s1 = norm(np.cross(d, [0, 0, 1]))
    s2 = np.cross(s1, d)
    rr = 0.036 * (1 - 0.72 * w / w[-1])
    rl.curves.append(Curve(p0 - d * 0.0008 + (s1 * np.cos(w)[:, None] + s2 * np.sin(w)[:, None]) * rr[:, None], kind="fein", w=1.0))
    g.append(rl)
    band = np.linspace(0, 2 * np.pi, 41)[:-1]
    g.append(tube(p0 + d * 0.10 + (s1 * np.cos(band)[:, None] + s2 * np.sin(band)[:, None]) * 0.0372, 0.0022, 8, closed=True, mat="rot", w=0.8))
    # neck, hair, bun, hat
    g.append(tube([(0, 0.012, 1.44), (0, 0.016, 1.53)], 0.050, 30, mat="haut"))
    c = A([0, 0.030, 1.590])
    haar = surface(lambda p: smin((np.linalg.norm((p - c) / [0.96, 1.12, 1.18], axis=-1) - 0.082), np.linalg.norm((p - c - [0, -0.030, -0.062]) / [1.1, 0.9, 0.9], axis=-1) - 0.050, 0.03) * 0.92, c - 0.13, c + 0.13, 0.006, "haar")
    for i in range(18):
        x0 = rng.uniform(-0.075, 0.075)
        u = np.linspace(0, 1, 16)
        haar.curves.append(f.auf(haar, np.stack([x0 * (1 - u * 0.75), np.full(16, -0.09), 1.630 - 0.105 * u - 0.012 * np.sin(u * 3) * abs(x0) * 12], 1), rng.uniform(0.7, 1.0)))
    g.append(haar)
    bc = A([0.0, -0.064, 1.560])
    g += f.dutt(bc, 0.040, 3)
    g += f.bleistift(bc + A([0.082, 0.004, 0.030]), (-1, 0.02, -0.34), 0.165)
    g += f.schraubendreher(bc + A([-0.088, -0.004, 0.040]), (1, 0.0, -0.42), 0.175)
    g += move(f.hut(0.172, 0.110), (0.0, 0.028, 1.640), rot(9, -5, 0))
    # legs, mid-stride
    for x, y, zf, kipp, yaw in ((-0.075, 0.12, 0.0, 0, 4), (0.080, -0.10, 0.035, 20, -4)):
        st = move(f.stiefel(), (0, -0.0, 0))
        R = rot(0, 0, yaw) @ rot(-kipp, 0, 0)
        g += move(st, (x, y, zf + (0.030 if kipp else 0)), R)
        kn = A([x, y, 0]) + R @ A([0, -0.004, 0.150]) + [0, 0, zf + (0.030 if kipp else 0)]
        g.append(tube(spline([kn, (x * 0.98, y * 0.75 - 0.012, 0.30), (x * 0.95, y * 0.35, 0.52)], 8), 1.0, 30, mat="stoff", radii=np.linspace(0.037, 0.052, 17)))
    b = Bild("ruecken", Camera((0, 0, 0.85), 14, 8, 6.0, 80, size=(1400, 1400)), g, seed=27, rahmen=(0.04, 0.03, 0.96, 0.95), farbe={"haar": ("grau", 0.8), "stoff": ("grau", 0.6), "papier_": ("papier", 0.7), "haut": ("haut", 0.55), "ocker_": ("ocker", 1.2), "leder": ("tee", 0.85)}, licht=0.78,
             sun=(-0.65, -0.42, 0.72), kontur=3.4, kante=2.2, fein=1.5)
    return b


import raeume  # noqa: E402,F401  registers the rooms
import grosse  # noqa: E402,F401  registers title and closing picture
