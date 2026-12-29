"""Draws Adele's plans, sketches and notes for the workshop into pipeline/work/envs/werkstatt/bilder/ (edition 'pur')."""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from PIL import ImageFont

from lib.env_draw import Sheet

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "pipeline" / "work" / "envs" / "werkstatt" / "bilder"
ADELE = str(ROOT / "src" / "ui" / "fonts" / "la-belle-aurore.woff2")     # the fonts of the game, SIL OFL (docs/CREDITS.md)
TITEL = str(ROOT / "src" / "ui" / "fonts" / "federo.woff2")
TAU = 2 * math.pi


class Plan(Sheet):
    """A Sheet in the handwriting of the game, plus the vocabulary of a draughtswoman."""

    font = ADELE

    def __init__(self, w, h, width_px, **k):
        px = width_px / w
        super().__init__(w, h, px, fine=px / 2.2, **k)

    def say(self, x, y, s, size=11, a=235, lead=1.12, fit=None, **k):
        """Handwriting, line by line; shrinks until it is not wider than `fit`."""
        if fit:
            f = ImageFont.truetype(ADELE, 200)
            size = min(size, fit / max(f.getlength(t) / 200 for t in s.split("\n")))
        for i, t in enumerate(s.split("\n")):
            self.text(x, y + i * size * lead, t, size, a, bold=0.012 * size, **k)

    def circle(self, x, y, r, width=0.7, a=230, start=0, end=360):
        n = max(10, int((14 + 3 * r) * abs(end - start) / 360))
        self.path([(x + r * math.cos(math.radians(start + (end - start) * i / n)), y + r * math.sin(math.radians(start + (end - start) * i / n)))
                   for i in range(n + 1)], width, a)

    def frame(self, o=7):
        self.line([(o, o), (self.w - o, o), (self.w - o, self.h - o), (o, self.h - o)], 0.8, 220, close=True, straight=True)

    def title(self, no, name, note, w=108, h=31):
        x, y, r = self.w - 10 - w, self.h - 10 - h, self.w - 10
        self.fill([(x, y), (r, y), (r, y + h), (x, y + h)])
        self.line([(x, y), (r, y), (r, y + h), (x, y + h)], 0.7, 230, close=True, straight=True)
        self.line([(x, y + h * 0.52), (r, y + h * 0.52)], 0.4, 200, straight=True)
        self.line([(r - w * 0.29, y), (r - w * 0.29, y + h * 0.52)], 0.4, 200, straight=True)
        self.text(x + 4, y + h * 0.26, name, h * 0.38, font=TITEL, anchor="lm")
        self.text(r - w * 0.145, y + h * 0.26, no, h * 0.33, font=TITEL, anchor="mm")
        self.say(x + 4, y + h * 0.58, note, h * 0.32, 220, fit=w - 8)

    def path(self, pts, width=0.7, a=230, close=False):
        """Smooth drawn line through many points (no redrawing of every little piece)."""
        q = [*pts, pts[0]] if close else pts
        self.d.line([(x * self.s, y * self.s) for x, y in q], fill=a, width=max(1, round(width * self.s)), joint="curve")

    def arrow(self, p, q, width=0.45, a=200, size=4):
        self.line([p, q], width, a)
        w = math.atan2(q[1] - p[1], q[0] - p[0])
        for o in (0.36, -0.36):
            self.line([q, (q[0] - size * math.cos(w + o), q[1] - size * math.sin(w + o))], width, a, straight=True)

    def turn(self, x, y, r, a0, a1, width=0.55, a=210):
        """Direction of rotation: arc with an arrow head at a1 (degrees, clockwise on paper)."""
        self.circle(x, y, r, width, a, min(a0, a1), max(a0, a1))
        w = math.radians(a1)
        e = (x + r * math.cos(w), y + r * math.sin(w))
        g = w + math.copysign(math.pi / 2, a1 - a0)
        for o in (0.45, -0.45):
            self.line([e, (e[0] - 4.5 * math.cos(g + o), e[1] - 4.5 * math.sin(g + o))], width, a, straight=True)

    def leader(self, p, q, s, size=11):
        """Dot on the thing, thin line, words."""
        self.fill(disc(*p, 0.9, 12), 220)
        self.line([p, q], 0.35, 190)
        self.say(q[0] + 2, q[1] - size * 0.62, s, size)

    def cog(self, x, y, teeth, m, phase=0.0, spokes=5, width=0.75, key=True):
        """Toothed wheel with module m; a tooth points towards `phase` (radians)."""
        r = teeth * m / 2
        pts, p = [], TAU / teeth
        for i in range(teeth):
            c = phase + i * p
            for rr, o in ((r - 1.2 * m, -0.29), (r - 0.5 * m, -0.265), (r, -0.235), (r + 0.55 * m, -0.18), (r + m, -0.115),
                          (r + m, 0.115), (r + 0.55 * m, 0.18), (r, 0.235), (r - 0.5 * m, 0.265), (r - 1.2 * m, 0.29)):
                pts.append((x + rr * math.cos(c + o * p), y + rr * math.sin(c + o * p)))
        self.fill(pts)
        self.path(pts, width, 235, close=True)
        self.dash_circle(x, y, r, 0.25, 130)
        rim, hub = r - 3.1 * m, max(r * 0.21, 4.2)
        self.circle(x, y, rim, width * 0.8, 210)
        self.hatch(ring(x, y, r - 1.25 * m, rim, 0.55, 1.35), 45, 1.5, 0.22, 90)
        self.circle(x, y, hub, width, 230)
        self.circle(x, y, hub * 0.46, width * 0.9, 230)
        if key:
            b = hub * 0.46
            self.line([(x - b * 0.4, y - b * 0.9), (x - b * 0.4, y - b * 1.45), (x + b * 0.4, y - b * 1.45), (x + b * 0.4, y - b * 0.9)], 0.45, 220, straight=True)
        for i in range(spokes):
            w = phase + TAU * (i + 0.5) / spokes
            for sg in (-1, 1):
                a0, a1 = w + sg * 0.34, w + sg * 0.085
                self.path([(x + rr * math.cos(a0 + (a1 - a0) * t), y + rr * math.sin(a0 + (a1 - a0) * t))
                           for t, rr in ((k / 8, hub + (rim - hub) * k / 8) for k in range(9))], width * 0.7, 205)
        for i in range(spokes if r > 30 else 0):
            w = phase + TAU * i / spokes
            self.circle(x + (rim + hub) / 2 * math.cos(w), y + (rim + hub) / 2 * math.sin(w), (rim - hub) * 0.14, width * 0.6, 190)
        self.dash((x - r - 2.6 * m, y), (x + r + 2.6 * m, y), 0.25, 130, 7, 2)
        self.dash((x, y - r - 2.6 * m), (x, y + r + 2.6 * m), 0.25, 130, 7, 2)

    def dash_circle(self, x, y, r, width, a, n=None):
        n = n or max(16, int(r * 1.1))
        for i in range(n):
            self.circle(x, y, r, width, a, 360 * i / n, 360 * (i + 0.6) / n)

    def inside(self, cx, cy, r, pts, width=0.8, a=235):
        """Polyline clipped to a round detail view."""
        run = []
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            n = max(1, int(math.dist((x0, y0), (x1, y1)) / 0.4))
            for i in range(n + 1):
                p = (x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)
                if math.dist(p, (cx, cy)) < r:
                    run.append(p)
                else:
                    if len(run) > 1:
                        self.path(run, width, a)
                    run = []
        if len(run) > 1:
            self.path(run, width, a)

    def solid(self, poly, z0, z1, at, dep=(0.42, 0.30), width=0.8, a=235, smooth=False, dark=1.5, grain=None, shade=120):
        """
        Box or disc in oblique view: outline `poly` (x right, y up) from depth z0 to z1. Hides what was drawn before, so draw
        the far things first. The faces turned right are hatched.
        """
        P = lambda p, z: (at[0] + p[0] + dep[0] * z, at[1] - p[1] - dep[1] * z)
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, [*poly[1:], poly[0]]))
        if area < 0:
            poly = poly[::-1]
        n = len(poly)
        vis = []
        for i in range(n):
            p, q = poly[i], poly[(i + 1) % n]
            nx, ny = q[1] - p[1], p[0] - q[0]
            ln = math.hypot(nx, ny) or 1
            vis.append(((nx * dep[0] + ny * dep[1]) / ln > 0.02, nx / ln, ny / ln))
        for i in range(n):
            if vis[i][0]:
                p, q = poly[i], poly[(i + 1) % n]
                quad = [P(p, z0), P(q, z0), P(q, z1), P(p, z1)]
                self.fill(quad)
                if not smooth:
                    if vis[i][1] > 0.35:
                        self.hatch(quad, 62, dark, 0.28, shade)
                    self.line(quad, width * 0.85, a, close=True)
        if smooth:
            on = [i for i in range(n) if vis[i][0]]
            k = next(i for i in on if (i - 1) % n not in on)
            arc = [poly[(k + j) % n] for j in range(len(on) + 1)]
            band = [P(p, z0) for p in arc] + [P(p, z1) for p in arc[::-1]]
            self.hatch(band, 62, dark, 0.28, shade)
            self.path([P(p, z1) for p in arc], width * 0.85, a)
            for p in (arc[0], arc[-1]):
                self.path([P(p, z0), P(p, z1)], width * 0.85, a)
        front = [P(p, z0) for p in poly]
        self.fill(front)
        if smooth:
            self.path(front, width, a, close=True)
        else:
            self.line(front, width, a, close=True)
        if grain:                                                  # wood grain along the longest edge
            (p, q) = max(((poly[i], poly[(i + 1) % n]) for i in range(n)), key=lambda e: math.dist(*e))
            ang = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
            self.hatch(front, ang + 0.6, grain, 0.2, 75)
        return front


def disc(x, y, r, n=36):
    return [(x + r * math.cos(TAU * i / n), y + r * math.sin(TAU * i / n)) for i in range(n)]


def ring(x, y, r1, r0, a0, a1, n=24):
    w = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    return [(x + r1 * math.cos(t), y + r1 * math.sin(t)) for t in w] + [(x + r0 * math.cos(t), y + r0 * math.sin(t)) for t in w[::-1]]


def bar(p, q, w):
    """Outline of a beam from p to q (width w)."""
    dx, dy = q[0] - p[0], q[1] - p[1]
    n = math.hypot(dx, dy)
    ox, oy = -dy / n * w / 2, dx / n * w / 2
    return [(p[0] + ox, p[1] + oy), (p[0] - ox, p[1] - oy), (q[0] - ox, q[1] - oy), (q[0] + ox, q[1] + oy)]


def rocket():
    s = Plan(300, 420, 1200, paper=(38, 66, 96), seed=3)
    s.frame()
    cx, top, hh = 126, 34, 262
    prof = lambda t: 34 * (1 - (1 - t / 0.45) ** 1.9) if t < 0.45 else 34 * (1 - 0.45 * ((t - 0.45) / 0.55) ** 2)
    y = lambda t: top + hh * t
    # fins first, the hull hides their roots
    for sg in (-1, 1):
        f = [(cx + sg * 22, y(0.70)), (cx + sg * 40, y(0.80)), (cx + sg * 66, y(1.01)), (cx + sg * 68, y(1.145)), (cx + sg * 54, y(1.075)), (cx + sg * 18, y(0.985))]
        s.line(f, 0.95, 235, close=True)
        g = [(cx + sg * 36, y(0.815)), (cx + sg * 61, y(1.015)), (cx + sg * 62.5, y(1.105)), (cx + sg * 53, y(1.055)), (cx + sg * 30, y(0.975))]
        s.line(g, 0.35, 170, close=True)
        if sg > 0:
            s.hatch(g, 58, 2.0, 0.25, 110)
        for k in range(6):
            t = k / 5
            s.circle(cx + sg * (33.5 + 25 * t), y(0.80 + 0.205 * t), 0.55, 0.45)
    s.fill([(cx - 19, y(0.9)), (cx + 19, y(0.9)), (cx + 19, y(1.08)), (cx - 19, y(1.08))])
    hull = [(cx + prof(k / 60), y(k / 60)) for k in range(61)]
    left = [(2 * cx - a, b) for a, b in hull]
    s.fill(hull + left[::-1])
    s.path(hull, 1.05)
    s.path(left, 1.05)
    # cut hull: hatched skin between outer and inner line
    inner = [(cx + prof(t) - 4, y(t)) for t in (0.13 + 0.80 * k / 50 for k in range(51))]
    outer = [(cx + prof(t), y(t)) for t in (0.13 + 0.80 * k / 50 for k in range(51))]
    for m in (lambda p: p, lambda p: (2 * cx - p[0], p[1])):
        s.path([m(p) for p in inner], 0.5, 200)
        s.hatch([m(p) for p in outer] + [m(p) for p in inner[::-1]], 45, 1.7, 0.25, 150)
    for t in (0.13, 0.445, 0.70, 0.93):                     # bulkheads
        for o in (0, 2.4):
            s.line([(cx - prof(t) + 1, y(t) + o), (cx + prof(t) - 1, y(t) + o)], 0.55, 215, straight=True)
    for t in (0.445, 0.70, 0.93):                     # rivets above the bulkheads
        n = 9
        for k in range(1, n):
            x = cx + prof(t) * math.sin(-math.pi / 2 + math.pi * k / n)
            s.circle(x, y(t) - 3.2, 0.7, 0.45, 200)
    # nose: a kitchen funnel
    s.line([(cx - prof(0.075), y(0.075)), (cx + prof(0.075), y(0.075))], 0.5, 200)
    s.hatch([(cx + 1, y(0.012)), (cx + prof(0.075) - 0.8, y(0.074)), (cx + 1, y(0.074))], 70, 1.3, 0.25, 130)
    # porthole with bolts and a glint
    py = y(0.30)
    for r, w in ((14.5, 0.9), (10.5, 0.7), (9.3, 0.35)):
        s.circle(cx, py, r, w)
    for k in range(10):
        s.circle(cx + 12.5 * math.cos(k * TAU / 10), py + 12.5 * math.sin(k * TAU / 10), 0.8, 0.5)
    s.hatch(ring(cx, py, 8.4, 0.1, 2.5, 4.0), 45, 1.6, 0.25, 130)
    for k in (0, 1):
        s.line([(cx + 1 + 2.6 * k, py + 6 - k), (cx + 6 + 1.4 * k, py - 1 + 2.4 * k)], 0.4, 170)
    # powder chamber: grains, warning, plug
    a, b, c, d = cx - 25, cx + 25, y(0.475), y(0.665)
    s.line([(a, c), (b, c), (b, d), (a, d)], 0.7, 225, close=True)
    for _ in range(420):
        x, v = s.rng.uniform(a + 1.5, b - 1.5), d - 1.5 - (d - c - 8) * s.rng.random() ** 0.8
        s.circle(x, v, 0.32, 0.3, s.rng.randint(120, 220))
    s.path([(a + 1 + (b - a - 2) * k / 20, c + 8 + 1.2 * math.sin(k * 1.3)) for k in range(21)], 0.4, 200)
    # movement from the kitchen clock
    s.cog(cx - 4, y(0.815), 16, 1.35, 0.1, 4, 0.5)
    s.cog(cx + 12.6, y(0.815) - 7.4, 10, 1.35, 0.42 + math.pi / 10, 3, 0.45)
    spiral = [(cx - 9 + (1 + k * 0.105) * math.cos(k * 0.35), y(0.90) + (1 + k * 0.105) * 0.8 * math.sin(k * 0.35)) for k in range(70)]
    s.path(spiral, 0.4, 200)
    # nozzle, fuse
    noz = [(cx - 13, y(1.0)), (cx + 13, y(1.0)), (cx + 20, y(1.075)), (cx - 20, y(1.075))]
    s.fill(noz)
    s.line(noz, 0.9, 235, close=True)
    s.hatch([(cx + 3, y(1.0)), (cx + 13, y(1.0)), (cx + 20, y(1.075)), (cx + 6, y(1.075))], 60, 1.6, 0.28, 140)
    fuse = lambda t: (cx - 3 + 9 * math.sin(4.4 * t) * t, y(1.075) + 52 * t)
    s.curve(fuse, width=1.0, a=225)
    for k in range(5):
        x, v = fuse(0.14 + 0.18 * k)
        s.fill(disc(x, v, 1.5, 12), 225)
    ex, ev = fuse(1.0)
    for k in range(7):
        w = 0.25 + k * 0.45
        s.line([(ex + 3 * math.cos(w), ev + 3 * math.sin(w)), (ex + (7 + 3 * (k % 2)) * math.cos(w), ev + (7 + 3 * (k % 2)) * math.sin(w))], 0.5, 220)
    s.dash((cx, 16), (cx, y(1.07)), 0.3, 150, 9, 3)
    s.dim((cx - 68, y(1.145)), (cx - 68, y(0)), "1,20 m", -28, 11)
    s.leader((cx + 5, y(0.05)), (196, 42), "Spitze: Trichter\n(fehlt in der Küche)", 10.5)
    s.leader((cx + 13, py - 2), (196, 100), "Bullauge (wozu?)", 11)
    s.leader((cx + 24, y(0.58)), (196, 178), "Pulver, trocken!", 11)
    s.leader((cx + 21, y(0.80)), (196, 226), "Unruh aus der\nKüchenuhr", 11)
    s.leader((cx + 56, y(1.0)), (204, 280), "Flossen: Blech\nvom Badeofen", 11)
    # detail: knotted fuse
    dx, dy, r = 216, 353, 22
    s.circle(dx, dy, r, 0.7)
    rope = lambda t, o: (dx - 26 + 52 * t, dy + 5 * math.sin(5 * t + 0.4) + o)
    for o in (-3, 3):
        s.inside(dx, dy, r - 0.4, [rope(k / 60, o) for k in range(61)], 0.7)
    for k in range(-1, 20):
        t = k / 19
        s.inside(dx, dy, r - 0.4, [rope(t, 3), (rope(t, 0)[0] + 2.6, rope(t, 0)[1] - 0.3), rope(t + 0.075, -3)], 0.4, 190)
    for t in (0.27, 0.70):
        x, v = rope(t, 0)
        s.fill(disc(x, v, 6.2))
        s.circle(x, v, 6.2, 0.8)
        for q in (-0.7, 0.2, 1.1):
            s.curve(lambda u, q=q: (x + 5.6 * math.cos(q + 2.2 * u) * (0.4 + 0.6 * u), v + 5.6 * math.sin(q + 2.2 * u) * (0.4 + 0.6 * u)), width=0.45, a=200)
    s.line([(dx - r * 0.99, dy + 2), (cx + 6, y(1.075) + 30)], 0.35, 170)
    s.say(241, 341, "1 Knoten\n= 1 Sekunde", 10, fit=47)
    s.say(18, 372, "Kuppel vorher öffnen!", 15)
    s.line([(18, 391), (124, 389)], 0.7)
    s.title("Nr. 20", "Rakete", "A. Zwirbel, M 1 : 4")
    return s.save(OUT / "rakete.jpg", folds=(1, 3), age=1.1)


def marble():
    s = Plan(420, 297, 1700, paper=(44, 74, 104), seed=5)
    s.frame()
    g = 222
    far = (0.42, 0.30)
    s.line([(18, g), (402, g)], 0.9)
    s.hatch([(18, g + 0.5), (402, g + 0.5), (402, g + 6), (18, g + 6)], 50, 3.2, 0.25, 120)
    # lattice tower, far side first
    for z, a in ((26, 120), (0, 235)):
        ox, oy = far[0] * z, -far[1] * z
        for x in (30, 66):
            s.line([(x + ox, g + oy), (x + ox, 66 + oy)], 0.9 if z == 0 else 0.5, a)
            s.line([(x + 3 + ox, g + oy), (x + 3 + ox, 66 + oy)], 0.6 if z == 0 else 0.35, a)
        for k in range(5):
            t, b = 66 + 31.2 * k, 66 + 31.2 * (k + 1)
            s.line([(33 + ox, t + oy), (66 + ox, t + oy)], 0.6, a)
            s.line([(33 + ox, (t if k % 2 else b) + oy), (66 + ox, (b if k % 2 else t) + oy)], 0.45, int(a * 0.8))
            if z == 0:
                for x in (31.5, 67.5):
                    s.circle(x, t, 0.8, 0.5)
    s.solid([(22, 158), (78, 158), (78, 161.5), (22, 161.5)], 0, 26, (0, g), width=0.85)
    # channel from the tower to the funnel on two trestles
    p, q = (36, g - 60.0), (176, g - 104.0)
    up = lambda x: 168.5 - 0.315 * (x - 36)
    for x in (112, 158):
        for z in (15, 5):
            s.solid(bar((x - 7, 0), (x, up(x) - 4), 3), z, z + 2.5, (0, g), width=0.6)
            s.solid(bar((x + 7, 0), (x, up(x) - 4), 3), z, z + 2.5, (0, g), width=0.6)
        s.line([(x - 4.4, g - up(x) * 0.42), (x + 4.4, g - up(x) * 0.42)], 0.6)
    s.solid([(36, up(36) - 4), (36, up(36)), (176, up(176)), (176, up(176) - 4)], 0, 20, (0, g), grain=1.5)
    s.solid([(36, up(36) - 4), (36, up(36) + 7), (176, up(176) + 7), (176, up(176) - 4)], 18, 20, (0, g), width=0.6, a=190)
    # the marble on its way
    ball = lambda x, v, a=235, r=7: (s.fill(disc(x, v, r)), s.circle(x, v, r, 0.9 if a > 200 else 0.5, a), s.hatch(ring(x, v, r - 0.4, 0.1, 0.1, 1.9), 45, 1.4, 0.25, int(a * 0.6)), s.circle(x, v, r * 0.62, 0.4, int(a * 0.8), 195, 255))
    for x, a in ((54, 235), (88, 120), (120, 120), (150, 120)):
        ball(x + 4, g - up(x) - 9.5, a)
    s.solid([(36, up(36) - 4), (36, up(36) + 3), (176, up(176) + 3), (176, up(176) - 4)], -1.5, 0, (0, g), grain=1.4)
    # funnel on its stand, and where the marble really goes
    s.solid(bar((214, 0), (214, 106), 3.4), 8, 11, (0, g), width=0.7)
    s.solid([(204, 0), (224, 0), (224, 3), (204, 3)], 2, 18, (0, g), width=0.7)
    s.solid(bar((198, 92), (216, 92), 2.6), 8, 10.5, (0, g), width=0.6)
    fx, ft = 196, g - 118
    cone = [(fx - 17, ft), (fx + 17, ft), (fx + 4.5, ft + 27), (fx + 4.5, ft + 44), (fx - 4.5, ft + 44), (fx - 4.5, ft + 27)]
    s.fill(cone)
    s.line(cone[1:] + cone[:1], 0.95)
    s.hatch([(fx + 5, ft + 2), (fx + 15.5, ft + 2), (fx + 4, ft + 27), (fx + 4, ft + 43), (fx + 1, ft + 43), (fx + 1, ft + 27)], 75, 1.5, 0.28, 140)
    el = [(fx + 17 * math.cos(t), ft + 4.2 * math.sin(t)) for t in (TAU * k / 48 for k in range(48))]
    s.fill(el)
    s.path(el, 0.9, close=True)
    s.path([(fx + 14.6 * math.cos(t), ft + 0.5 + 3.0 * math.sin(t)) for t in (TAU * k / 48 for k in range(48))], 0.4, 190, close=True)
    miss = lambda t: (183 + 56 * t, 107 - 24 * t + 134 * t * t)
    for k in range(13):
        s.path([miss((k + j / 5 * 0.62) / 13) for j in range(6)], 0.6, 225)
    x, v = miss(1.0)
    ball(x, g - 7, 170)
    for k in range(5):
        w = math.pi * (1.12 + 0.19 * k)
        s.line([(x + 10 * math.cos(w), g - 6 + 10 * math.sin(w)), (x + 14 * math.cos(w), g - 6 + 14 * math.sin(w))], 0.5, 200)
    # seesaw below the funnel
    s.solid([(168, 0), (184, 0), (178.5, 20), (173.5, 20)], 4, 16, (0, g), width=0.8)
    s.solid(bar((132, 14), (206, 30), 3.4), 2, 18, (0, g), grain=1.3)
    s.circle(178.5, g - 23.5, 1.7, 0.7)
    s.solid([(133, 17), (148, 20.2), (146.5, 30), (131.2, 27)], 5, 15, (0, g), width=0.8)
    s.say(136.5, g - 29, "1 kg", 5.5, 220)
    # dominoes, back to front
    for k in reversed(range(8)):
        x, lean = 268 + 11.5 * k, max(0.0, 0.62 - 0.155 * k)
        c, n = math.cos(lean), math.sin(lean)
        rot = lambda u, w: (x + u * c + w * n, max(0, -u * n + w * c) if u == 0 else w * c - u * n + 3.4 * n)
        s.solid([(x, 0) if not lean else rot(0, 0), rot(3.4, 0), rot(3.4, 26), rot(0, 26)], 0, 12, (0, g), width=0.7)
    # bell
    s.solid([(362, 0), (394, 0), (394, 3.5), (362, 3.5)], 0, 16, (0, g), width=0.8)
    s.solid(bar((391, 3.5), (391, 78), 3.6), 6, 10, (0, g), width=0.8)
    s.solid(bar((370, 76), (393, 76), 3.6), 6, 10, (0, g), width=0.8)
    bx, bt = 375, g - 74
    prof = [(0, 0), (4, 0.4), (6.5, 3), (7.6, 9), (9.2, 16), (12.8, 21.5), (13, 23.5)]
    body = [(bx + u, bt + v) for u, v in prof] + [(bx - u, bt + v) for u, v in prof[::-1]]
    s.circle(bx, bt + 25.5, 2.6, 0.8)
    s.fill(body)
    s.path(body, 0.95, close=True)
    s.hatch([(bx + u, bt + v) for u, v in prof[1:]] + [(bx + u * 0.42, bt + v) for u, v in prof[:0:-1]], 78, 1.4, 0.28, 150)
    s.path([(bx - 9.4, bt + 17.5), (bx, bt + 19), (bx + 9.4, bt + 17.5)], 0.4, 190)
    for k in range(3):
        for sg in (-1, 1):
            s.circle(bx, bt + 16, 20 + 5 * k, 0.45, 200 - 40 * k, *((-25, 20) if sg > 0 else (160, 205)))
    # detail: section of the channel
    dx, dy, r = 332, 62, 34
    s.circle(dx, dy, r, 0.7)
    U = [(-19, -13), (-13, -13), (-13, 11), (13, 11), (13, -13), (19, -13), (19, 17), (-19, 17)]
    U = [(dx + a, dy + 4 + b) for a, b in U]
    s.line(U, 0.9, 235, close=True)
    s.hatch(U, 45, 2.2, 0.3, 160)
    s.fill(disc(dx, dy + 4 - 1.6, 12.4))
    s.circle(dx, dy + 2.4, 12.4, 0.9)
    s.hatch(ring(dx, dy + 2.4, 12, 0.1, 0.2, 1.7), 45, 1.8, 0.28, 130)
    s.dash((dx, dy - 24), (dx, dy + 26), 0.3, 150, 6, 2)
    s.dim((dx - 12.4, dy - 10), (dx + 12.4, dy - 10), "16", -8, 7)
    s.say(dx + r + 3, dy - 14, "Rinne,\nSchnitt\n2 : 1", 10, fit=27)
    s.circle(140, g - up(140), 9, 0.4, 180)
    s.line([(148.5, g - up(140) - 3), (dx - r, dy + 3)], 0.35, 160)
    s.dim((30, g), (30, 66), "0,40", -13, 9)
    s.dim((268, g), (352, g), "8 Steine à 6 cm", 16, 10)
    s.say(198, 26, "Fällt immer daneben.\nTrichter größer!", 12, fit=94)
    s.arrow((216, 56), (212, 92), 0.5, 200)
    s.say(272, 170, "tock tock tock ...", 11.5, 215)
    s.say(352, 120, "Pling!", 16)
    s.say(20, 240, "Versuch 1: zu schnell", 12, 225)
    s.say(20, 254, "Versuch 2: zu leise", 12, 225)
    s.say(20, 268, "Versuch 3: zu weit rechts", 12, 235)
    s.title("Nr. 3", "Murmelwerk", "A. Zwirbel, 3. Versuch", 126, 36)
    return s.save(OUT / "murmelwerk.jpg", folds=(2, 1), age=1.0)


def gears():
    s = Plan(297, 210, 1700, paper=(40, 70, 100), seed=9)
    s.frame()
    m = 3.3
    # centres on the pitch circles, phases so that a tooth meets a gap
    def mesh(x, y, z1, ph, z2, ang):
        d = m * (z1 + z2) / 2
        k = round((ang - ph) / (TAU / z1))
        off = ang - ph - k * TAU / z1                     # how far wheel 1's next tooth is from the line of centres
        return x + d * math.cos(ang), y + d * math.sin(ang), ang + math.pi + math.pi / z2 + off * z1 / z2
    x1, y1, p1 = 82, 110, 0.05
    x2, y2, p2 = mesh(x1, y1, 28, p1, 14, math.radians(-20))
    x3, y3, p3 = mesh(x2, y2, 14, p2, 20, math.radians(50))
    x4, y4, p4 = mesh(x1, y1, 28, p1, 10, math.radians(118))
    s.cog(x4, y4, 10, m, p4, 3, 0.7)
    # crank on the smallest wheel
    kx, ky = x4 - 25, y4 + 5
    arm = [(p[0], p[1]) for p in bar((x4, y4), (kx, ky), 5.5)]
    s.fill(arm)
    s.line(arm, 0.8, 235, close=True)
    s.fill(disc(x4, y4, 4.6)); s.circle(x4, y4, 4.6, 0.8); s.circle(x4, y4, 2.0, 0.6)
    s.fill(disc(kx, ky, 5.2)); s.circle(kx, ky, 5.2, 0.9); s.circle(kx, ky, 3.4, 0.4, 180)
    s.turn(x4, y4, 25.5, 158, 118)
    s.cog(x1, y1, 28, m, p1, 5, 0.8)
    s.cog(x3, y3, 20, m, p3, 5, 0.8)
    s.cog(x2, y2, 14, m, p2, 4, 0.8)
    s.turn(x1, y1, 24, 205, 262)
    s.turn(x2, y2, 11.5, -10, -80)
    s.turn(x3, y3, 16, 200, 262)
    # detail X: two teeth and what sits between them
    mx, my = x1 + 14 * m * math.cos(math.radians(-20)), y1 + 14 * m * math.sin(math.radians(-20))
    s.circle(mx, my, 7.5, 0.5, 210)
    dx, dy, r = 246, 58, 36
    s.circle(dx, dy, r, 0.8)
    def rack(sign, shift):
        pts, P = [], 27.0
        for i in range(-3, 4):
            c = dy + shift + i * P
            for u, v in ((-15.5, -8.2), (-13.5, -7.3), (0, -6.0), (9.5, -4.0), (11.5, -2.8), (11.5, 2.8), (9.5, 4.0), (0, 6.0), (-13.5, 7.3), (-15.5, 8.2)):
                pts.append((dx + sign * (u - 2.6), c + v))
        return pts
    for sign, shift in ((1, 0.0), (-1, 13.5)):
        t = rack(sign, shift)
        s.inside(dx, dy, r - 0.4, t, 0.9)
        # cut faces hatched, cropped to the circle by keeping to its chord
        yy = [dy - 33 + 1.0 * k for k in range(67)]
        for k, v in enumerate(yy[::2]):
            half = math.sqrt(max(0, (r - 1) ** 2 - (v - dy) ** 2))
            edge = dx - sign * 18.6
            a, b = sorted((edge - sign * 0.8, dx - sign * half))
            if half > 19:
                s.inside(dx, dy, r - 1, [(a, v + 1.5), (min(b, a + 17), v - 1.5)] if sign > 0 else [(max(a, b - 17), v + 1.5), (b, v - 1.5)], 0.25, 130)
    crumb = [(dx - 2.5, dy + 6.0), (dx + 0.5, dy + 4.6), (dx + 3.4, dy + 6.1), (dx + 3.9, dy + 8.6), (dx + 1.2, dy + 10.2), (dx - 2.2, dy + 9.3)]
    s.fill(crumb, 210)
    s.line([(mx + 7, my - 3), (dx - r * 0.93, dy + r * 0.36)], 0.35, 170)
    s.arrow((dx + 6, dy + 45), (dx + 2.5, dy + 11.5), 0.5, 215)
    s.say(dx - 28, dy + 44, "Krümel (Zwieback)", 11, fit=66)
    s.say(dx - 35, dy - 45 + 1, "X", 12)
    s.dim((x1 - 14 * m, y1), (x1 + 14 * m, y1), "z = 28", -64, 10)
    s.say(18, 14, "28 : 14 = 2. Stimmt.", 12, fit=88)
    s.say(122, 14, "Läuft rückwärts.\nWarum?", 12, fit=76)
    s.arrow((149, 38), (x2 - 1, y2 - 30), 0.5, 210)
    s.say(97, 167, "Stückliste:\n4 Räder, 1 Kurbel,\n1 Geduld (fehlt)", 9.5, 225, fit=78)
    s.title("Nr. 7", "Getriebe", "Messing 4 mm, entgraten", 104, 32)
    return s.save(OUT / "getriebe.jpg", folds=(1, 1), age=1.0)


def catapult():
    """Pencil on yellowed paper: a small counterweight engine in oblique view."""
    s = Plan(210, 297, 1200, paper=(206, 190, 158), ink=(52, 45, 42), seed=21, wobble=0.55)
    s.text(16, 15, "Katapult, Versuch 11", 14.5, font=TITEL)
    s.line([(16, 34), (133, 33)], 0.7)
    O = (66, 176)
    P = lambda x, y, z: (O[0] + x + 0.42 * z, O[1] - y - 0.30 * z)
    sol = lambda poly, z0, z1, **k: s.solid(poly, z0, z1, O, **{"width": 0.75, "a": 215, "dark": 1.35, "shade": 135, **k})
    # shadow and construction lines
    s.hatch([(20, 175), (112, 175), (142, 160), (52, 160)], 4, 1.7, 0.3, 85)
    s.line([(10, 176), (176, 176)], 0.3, 80)
    s.line([P(-52, 38, 21), P(74, 122, 21)], 0.25, 70)

    def wheel(x, z0, z1):
        sol(disc(x, 10, 11.5, 40), z0, z1, smooth=True)
        c = P(x, 10, z0)
        s.circle(*c, 8.8, 0.5, 190)
        for k in range(4):
            w = k * math.pi / 4 + 0.3
            s.line([(c[0] + 8.8 * math.cos(w), c[1] + 8.8 * math.sin(w)), (c[0] - 8.8 * math.cos(w), c[1] - 8.8 * math.sin(w))], 0.5, 180)
        s.fill(disc(*c, 2.6)); s.circle(*c, 2.6, 0.7, 215); s.fill(disc(*c, 0.9, 12), 215)
    beam = lambda a, b, w, z0, z1, **k: sol(bar(a, b, w), z0, z1, grain=1.25, **k)
    wheel(-30, 46, 50); wheel(34, 46, 50)
    beam((-46, 17), (50, 17), 8, 38, 44)                           # far side
    beam((-22, 21), (-3, 76), 6, 38, 43); beam((18, 21), (-1, 76), 6, 38, 43)
    sol([(-46, 13), (-39, 13), (-39, 21), (-46, 21)], 6, 38)       # cross beams
    sol([(43, 13), (50, 13), (50, 21), (43, 21)], 6, 38)
    # rope drum between the frames
    sol(disc(33, 28, 5.5, 32), 6, 38, smooth=True)
    for k in range(7):
        z = 12 + 2.8 * k
        s.path([(P(33, 28, z)[0] + 5.7 * math.cos(w), P(33, 28, z)[1] + 5.7 * math.sin(w)) for w in (-2.2 + 2.6 * j / 14 for j in range(15))], 0.55, 200)
    # axle
    sol(disc(-2, 74, 3.0, 28), 5, 40, smooth=True)
    # counterweight: a flat iron on two ropes, hanging from the short end
    e = P(-45, 44, 21)
    iron = [(-63, 19), (-33, 19), (-27, 21), (-32, 27), (-41, 30.5), (-59, 30.5), (-63, 27)]
    for x in (-54, -41):
        s.line([e, P(x, 36, 21)], 0.7, 210)
    sol(iron, 14, 28, dark=1.1)
    s.path([P(-56, 30.5, 21), P(-56, 37, 21), P(-41, 37, 21), P(-41, 30.5, 21)], 2.6, 215)
    s.path([P(-56, 30.0, 21), P(-56, 37, 21), P(-41, 37, 21), P(-41, 30.0, 21)], 1.1, 0)
    s.line([P(-62.5, 22, 14), P(-29, 22, 14)], 0.45, 170)
    # throwing arm with a ladle for the marble
    beam((-49, 41.2), (62, 116.5), 6.2, 18, 24)
    for u in (0.30, 0.62):
        x, y = -49 + 111 * u, 41.2 + 75.3 * u
        for k in range(4):
            a, b = P(x + k * 1.5 - 2.2, y + k * 1.02 + 2.6, 18), P(x + k * 1.5 + 1.4, y + k * 1.02 - 5.0, 18)
            s.line([a, b], 0.55, 210)
    s.path([P(28, 95, 21), P(37, 31, 22)], 0.65, 205)
    c = P(68, 122, 21)
    ball = (c[0] + 1.0, c[1] - 6.5)
    s.fill(disc(*ball, 6.6)); s.circle(*ball, 6.6, 0.8, 220)
    s.hatch(ring(*ball, 6.3, 0.1, 0.0, 1.8), 45, 1.2, 0.3, 150)
    s.circle(*ball, 4.2, 0.4, 170, 200, 262)
    bowl = [(c[0] + 10.5 * math.cos(w), c[1] - 2 + 10.5 * math.sin(w) * 0.95) for w in (math.pi * k / 24 for k in range(25))]
    s.fill(bowl); s.path(bowl, 0.85, 220, close=True)
    s.hatch([p for p in bowl if p[0] > c[0]] + [(c[0] + 1, c[1] - 1.5)], 62, 1.2, 0.3, 140)
    # near side
    beam((-22, 21), (-3, 76), 6, 0, 5); beam((18, 21), (-1, 76), 6, 0, 5)
    beam((-14, 44), (10, 44), 4.5, -1.5, 0)
    a = P(-2, 74, -1)
    s.fill(disc(*a, 4.6)); s.circle(*a, 4.6, 0.8, 220); s.circle(*a, 1.9, 0.6, 200)
    beam((-46, 17), (50, 17), 8, 0, 6)
    for x in (-42, -24, 20, 46):
        s.circle(*P(x, 17, 0), 1.1, 0.5, 190)
    wheel(-30, -5, -1); wheel(34, -5, -1)
    # crank of the drum
    k0, k1 = P(33, 28, -1), P(44, 39, -1)
    s.path([k0, k1, (k1[0] + 7, k1[1])], 2.2, 220); s.path([k0, k1, (k1[0] + 7, k1[1])], 0.8, 0)
    s.fill(disc(*k0, 2.8)); s.circle(*k0, 2.8, 0.7, 215)
    # flight, and the window at the end of it
    fly = lambda t: (ball[0] + 9 + 38 * t, ball[1] - 5 - 62 * t + 124 * t * t)
    for k in range(15):
        s.path([fly((k + 0.6 * j / 5) / 15) for j in range(6)], 0.55, 200)
    x, y = fly(1.0)
    wx, wy = x - 13, y - 9
    w = [(wx, wy), (wx + 26, wy + 1), (wx + 26, wy + 33), (wx, wy + 33)]
    s.fill(w)
    s.line(w, 0.9, 215, close=True)
    s.line([(wx + 2.4, wy + 2.4), (wx + 23.6, wy + 3.2), (wx + 23.6, wy + 30.6), (wx + 2.4, wy + 30.6)], 0.45, 190, close=True)
    s.line([(wx + 13, wy + 2.6), (wx + 13, wy + 30.6)], 0.8, 200)
    s.line([(wx + 2.4, wy + 17), (wx + 23.6, wy + 17)], 0.8, 200)
    hole = []
    for k in range(14):
        a, rr = TAU * k / 14, (2.6 if k % 2 else 5.4) * s.rng.uniform(0.8, 1.2)
        hole.append((wx + 8 + rr * math.cos(a), wy + 9.5 + rr * math.sin(a)))
    s.fill(hole, 150); s.line(hole, 0.6, 220, close=True)
    for k in range(7):
        a = TAU * k / 7 + 0.2
        s.line([(wx + 8 + 5 * math.cos(a), wy + 9.5 + 5 * math.sin(a)), (wx + 8 + 6.8 * math.cos(a + 0.2), wy + 9.5 + 6.8 * math.sin(a + 0.2))], 0.35, 190)
    s.say(ball[0] + 14, ball[1] - 34, "zu weit", 12)
    s.say(158, wy + 37, "Fenster!!", 14, fit=42)
    s.line([(159, wy + 52), (198, wy + 50)], 0.6)
    # results
    t = 196
    s.text(18, t, "Gegengewicht", 10.5, font=TITEL)
    s.text(122, t, "Weite", 10.5, font=TITEL)
    s.line([(18, t + 14), (190, t + 13)], 0.6)
    s.line([(114, t - 1), (113, t + 76)], 0.4, 170)
    for i, (a, b) in enumerate((("1 Bügeleisen", "4,1 m"), ("Kater", "lehnt ab"), ("2 Bügeleisen", "Nachbar"), ("Einmachglas", "ideal"))):
        s.say(22, t + 17 + 15 * i, a, 13)
        s.say(122, t + 17 + 15 * i, b, 13)
    s.line([(117, t + 63), (152, t + 61), (153, t + 77), (116, t + 78)], 0.8, close=True)
    return s.save(OUT / "katapult.jpg", folds=(1, 1), age=1.1, stains=1)


def note():
    s = Plan(148, 105, 760, paper=(226, 214, 184), ink=(30, 40, 82), seed=15, wobble=0.5)
    s.say(14, 10, "Bin auf Reisen.", 22)
    s.say(14, 36, "Bitte nichts anfassen.", 17)
    s.say(14, 57, "(Doch. Bitte.)", 17)
    s.say(84, 76, "Adele Z.", 18)
    s.line([(82, 98), (130, 95)], 0.7)
    return s.save(OUT / "zettel.jpg", folds=(0, 1), age=1.0)


def list_():
    s = Plan(105, 190, 560, paper=(232, 226, 206), ink=(44, 44, 52), seed=17, wobble=0.5)
    s.text(10, 9, "Besorgen", 14, font=TITEL)
    s.line([(10, 27), (68, 26)], 0.7)
    rows = ["Murmeln (viele)", "Holzleim", "Schnur 20 m", "Glühbirne E27", "Käse (Falle)", "neue Tasse", "Zündschnur", "Entschuldigung", "   an Nachbar"]
    for i, t in enumerate(rows):
        y = 34 + 16 * i
        if t[0] != " ":
            s.line([(10, y + 4), (16, y + 4), (16, y + 10), (10, y + 10)], 0.5, close=True)
        s.say(21, y, t.strip() if t[0] != " " else "  " + t.strip(), 13)
        if i in (0, 1, 3, 4):
            s.line([(9, y + 8), (13, y + 12), (20, y)], 0.9)
    return s.save(OUT / "liste.jpg", folds=(0, 2), age=0.9, stains=1)


def make():
    names = {"rakete": rocket, "murmelwerk": marble, "getriebe": gears, "katapult": catapult, "zettel": note, "liste": list_}
    src = max(pathlib.Path(__file__).stat().st_mtime, (ROOT / "pipeline" / "lib" / "env_draw.py").stat().st_mtime)
    for n, f in names.items():
        p = OUT / f"{n}.jpg"
        if not p.exists() or p.stat().st_mtime < src:
            f()
    return OUT


if __name__ == "__main__":
    print(make())
