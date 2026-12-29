"""
Ball tracks: schiene, rampe_*, kurve_*, looping, rohr, trichter and the kit for their posts (stuetze). Walnut troughs with brass end shoes; numbers mirror src/sim/parts/bahn.ts.

The underside tapers to almost nothing at both ends (fish belly). That way neighbouring parts, whose running lines meet with a
2 mm step, also line up below, and a low end lies flat on the table.
"""
import math

from a_kit import *  # noqa: F403

ENTRY, EXIT, PLANK = 0.001, 0.001, 0.012
SHOE = 0.011            # length of the brass shoes
GAP = 0.0008            # visible width stays this much inside the collider: parallel lanes never touch
smooth = lambda t: (lambda x: x * x * (3 - 2 * x))(min(1.0, max(0.0, t)))


def soft_min(a, b, k=0.0015):
    h = max(0.0, k - abs(a - b)) / k
    return min(a, b) - h * h * k / 4


class Profile:
    """Cross-section relative to the running line: groove, lips, outside. Heights as in bahn.ts."""

    def __init__(self, half, r, left, right, steps=10):
        self.half, self.r, self.left, self.right, self.steps = half, r, left, right, steps

    def ring(self, under, skin=0.0, sink=0.0, dip=0.0):
        """
        [(offset to the right, height)]. under = height of the underside; skin puffs the outside up, sink lowers the groove.
        self.marks = ring indices of the lip centres and the lower corners.
        """
        g, n = [], self.steps
        for side, (ang, lip, rim) in ((-1, self.left), (1, self.right)):
            pts = [(side * (self.r + sink) * math.sin(ang * i / n), self.r - dip - (self.r + sink) * math.cos(ang * i / n)) for i in range(n + 1)]
            top = lip + skin - 0.0002
            inner = (side * (self.half - rim + min(sink, rim * 0.3)), top, 0.0013)
            outer = (side * (self.half - GAP + skin), top, 0.0013 + skin)
            centre = (side * (self.half - rim / 2), top)
            foot = (side * (self.half - GAP + skin), under - skin, 0.0075 if lip < 0.03 else 0.009)
            g.append((pts, inner, outer, centre, foot))
        (pl, il, ol, cl, fl), (pr, ir, or_, cr, fr) = g
        a = fillet([cl, il, *pl[::-1], *pr[1:], ir, cr], 3)
        b = fillet([cr, or_, fr, (0.012, under - skin)], 5)[1:]
        c = fillet([(0.012, under - skin), (-0.012, under - skin), fl, ol, cl], 5)[1:-1]
        self.marks = (0, len(a) - 1, len(a) + len(b) - 1, len(a) + len(b))
        return a + b + c


class Track:
    """Sweeps profiles along at(u) -> (point, side, up), u = 0…1, `length` metres long."""

    def __init__(self, at, profile, length, stations, ends=(0.0024, 0.0008), floor=True, plank=PLANK, taper=0.055, dip=(0.0012, 0.0)):
        self.at, self.profile, self.length, self.stations, self.ends = at, profile, length, stations, ends
        self.floor, self.plank, self.taper, self.dip = floor, plank, taper, dip

    def under(self, u):
        d0, d1 = u * self.length, (1 - u) * self.length
        t = self.ends[0] + (self.plank - self.ends[0]) * smooth(d0 / self.taper)
        t = soft_min(t, self.ends[1] + (self.plank - self.ends[1]) * smooth(d1 / self.taper))
        return -min(soft_min(t, self.at(u)[0][1] - 0.0003, 0.002), self.at(u)[0][1] - 0.0003) if self.floor else -t

    def flat(self, u):
        prof = self.profile(u)
        r = prof.ring(self.under(u))
        self.marks = prof.marks
        return r

    def ring(self, u, skin=0.0, sink=0.0):
        p, side, up = (np.array(x, float) for x in self.at(u))
        d0, d1 = u * self.length, (1 - u) * self.length
        dip = self.dip[0] * max(0, 1 - d0 / 0.006) ** 2 + self.dip[1] * max(0, 1 - d1 / 0.006) ** 2
        under = self.under(u)
        if self.floor:
            skin_y = min(skin, max(0.0, p[1] + under - 0.0001))
            under += skin - skin_y
        prof = self.profile(u)
        r = prof.ring(under, skin, sink, dip)
        self.marks = prof.marks
        return [p + side * o + up * h for o, h in r]

    def slid(self, us):
        """For tracks that are cut off somewhere, see a_weiche.py."""
        return None

    def along(self, us):
        """For tracks with a slanting end, see a_bruecke.py."""
        return None

    def charts(self, bottom=0.35):
        a, b, c, d = self.marks
        k = len(self.ring(0.5))
        return [(a, b - 1, 0, 1.0), (b, c - 1, 1, 0.85), (c, d - 1, 2, bottom), (d, k - 1, 1, 0.85)]

    def build(self, p, top, edge, below, shoes=(True, True), node=None, bottom=0.35):
        L = self.length
        us = [0.0012 / L] + [i / self.stations for i in range(1, self.stations)] + [1 - 0.0012 / L]
        extra = [0.003 / L, 0.006 / L, 1 - 0.006 / L, 1 - 0.003 / L] + [x / L for x in np.linspace(0.012, self.taper, 8)] + [1 - x / L for x in np.linspace(0.012, self.taper, 8)]
        us = sorted(set(round(u, 6) for u in us + (extra if self.stations > 1 or self.taper else [])))
        us = [u for i, u in enumerate(us) if i in (0, len(us) - 1) or u - us[i - 1] > 0.0009 / L]
        rings = [self.ring(u) for u in us]
        # layer L: offset from the middle of the groove, or height above the running line on the outside
        lv = [[o if self.marks[0] <= j <= self.marks[1] else h for j, (o, h) in enumerate(self.flat(u))] for u in us]
        body = sweep(rings, self.charts(bottom), cap_density=0.1, cap_slot=2, lv=lv, split=0.6, slid=self.slid(us), along=self.along(us))
        p.add(body, [top, edge, below], node, sharp=40)
        for i, on in enumerate(shoes):
            if on:
                self.shoe(p, i, node)
        for m in (0, 1):
            self.strip(p, us, m, node)

    def shoe(self, p, end, node):
        L = self.length
        U = lambda d: (1 - d / L) if end else d / L
        e, s = 0.0005, 0.0007
        st = [(0.0, 0.0, 0.0003), (0.0005, e, 0.0), (0.0013, e, 0.0), (0.0013, e, s), (SHOE * 0.5, e, s), (SHOE - 0.0005, e, s), (SHOE, 0.0001, s)]
        rings = [self.ring(min(1, max(0, U(d))), k, q) for d, k, q in st]
        k = len(rings[0])
        a, b, c, d = self.marks
        p.add(sweep(rings, [(0, b - 1, 0, 1.0), (b, k - 1, 0, 1.0)], cap_density=1.0), brass(), node, sharp=30)
        # one screw per side
        pt, side, up = (np.array(x, float) for x in self.at(U(SHOE * 0.52)))
        prof = self.profile(U(SHOE * 0.52))
        h = (0.022 if prof.r < 0.06 else 0.0155) * 0.42
        for sg in (-1, 1):
            n = side * sg
            p.add(screw(pt + n * (prof.half - GAP + e - 0.0001) + up * h, n, r=0.0019, h=0.00055), brass_bright(), node)

    def strip(self, p, us, which, node):
        """Brass line let into the top of a lip; hides the seam of the texture too."""
        L = self.length
        us = [u for u in us if SHOE / L * 0.9 < u < 1 - SHOE / L * 0.9]
        us = [SHOE / L * 0.9, *us, 1 - SHOE / L * 0.9]
        rings = []
        for u in us:
            q = np.array(self.ring(u))
            pt, side, up = (np.array(x, float) for x in self.at(u))
            c = q[self.marks[which]]
            prof = self.profile(u)
            w = min(0.0010, (prof.right if which else prof.left)[2] * 0.2)
            rings.append([c + side * o + up * h for o, h in ((-w, -0.0008), (-w, 0.00010), (-w * 0.6, 0.00022), (w * 0.6, 0.00022), (w, 0.00010), (w, -0.0008))])
        p.add(sweep(rings, [(0, 4, 0, 1.0)], cap_density=0.5, split=0.6), brass_bright(), node, sharp=50)


def veins(top):
    """Two maple pinstripes along the outside, `top` below the lip; they run on from part to part."""
    def f(s, u, v):
        return s.max(s.band(s.sub(v, top - 0.0062), 0.00075, 0.0001), s.band(s.sub(v, top - 0.0087), 0.00035, 0.0001))
    return f


def arrows(at, size=0.0085, gap=0.013, width=0.0017):
    """Two flush maple chevrons that point along the track; at = arc length of the first tip."""
    def f(s, u, v):
        k = 0.0
        for i in range(2):
            d = s.add(s.sub(u, at + i * gap), s.mul(s.abs(v), 0.85))
            k = s.max(k, s.min(s.band(d, width, 0.00016), s.ramp(s.abs(v), size + 0.00016, size - 0.00016)))
        return k
    return f


RAIL = lambda: Profile(0.05, 0.052, (math.asin(0.04 / 0.052), 0.022, 0.006), (math.asin(0.04 / 0.052), 0.022, 0.006))
RAMP = lambda: Profile(0.06, 0.095, (math.asin(0.048 / 0.095), 0.0155, 0.008), (math.asin(0.048 / 0.095), 0.0155, 0.008))
UP, SIDE = (0, 1, 0), (0, 0, 1)


def schiene():
    l, h = 0.3, 0.05
    y = lambda u: h - ENTRY - (h - ENTRY - EXIT) * u
    p = Part("schiene", px=1024)
    prof = RAIL()
    t = Track(lambda u: (((u - 0.5) * l, y(u), 0), SIDE, UP), lambda u: prof, l, 1)
    t.build(p, walnut("lauf", inlay=arrows(0.042), track=True), walnut("wange", inlay=veins(0.022)), walnut("unten"))
    p.finish()


def rampe(size):
    l, h = {"klein": (0.3, 0.1), "gross": (0.5, 0.25)}[size]
    y0, y1, m = h - ENTRY, EXIT, -l / 6

    def y(u):
        a, b = u * u, u * u * u
        return y0 * (2 * b - 3 * a + 1) + m * (b - 2 * a + u) + y1 * (3 * a - 2 * b) + m * (b - a)
    p = Part(f"rampe_{size}", px=1024 if size == "klein" else 2048)
    prof = RAMP()
    t = Track(lambda u: (((u - 0.5) * l, y(u), 0), SIDE, UP), lambda u: prof, l, 20 if size == "klein" else 30)
    t.build(p, walnut("lauf", inlay=arrows(0.05), track=True), walnut("wange", inlay=veins(0.0155)), walnut("unten"))
    p.finish()


def kurve(richtung):
    R, h = 0.15, 0.05
    k = 1 if richtung == "links" else -1
    flank, outer, wall = math.asin(0.04 / 0.052), math.radians(68), 0.05

    def at(u):
        a = u * math.pi / 2
        t = np.array([math.cos(a), 0, -k * math.sin(a)])
        return (-R + R * math.sin(a), h - ENTRY - (h - ENTRY - EXIT) * u, -k * R * (1 - math.cos(a))), np.cross(t, UP), UP

    def prof(u):
        w = smooth(min(u / 0.2, (1 - u) / 0.14))     # the collider drops a little faster at the exit
        out = (flank + (outer - flank) * w, 0.022 + (wall - 0.022) * w, 0.006 - 0.0035 * w)
        flat = (flank, 0.022, 0.006)
        return Profile(0.05, 0.052, *((flat, out) if k > 0 else (out, flat)))
    p = Part(f"kurve_{richtung}", px=1024)
    t = Track(at, prof, R * math.pi / 2, 34, taper=0.045)
    t.build(p, walnut("lauf", inlay=arrows(0.036), track=True), walnut("wange", inlay=veins(0.022)), walnut("unten"))
    p.finish()


def looping():
    R, half, shift = 0.15, 0.2, 0.1
    flank = math.asin(0.042 / 0.052)
    prof = Profile(0.05, 0.052, (flank, 0.026, 0.004), (flank, 0.026, 0.004), steps=12)
    round_ = 2 * math.pi * R
    length = 2 * half + round_

    def at(u):
        s = u * length
        if s <= half:
            return (s - half, EXIT, 0), SIDE, UP
        if s >= half + round_:
            return (s - half - round_, EXIT, shift), SIDE, UP
        a = (s - half) / R
        return (R * math.sin(a), EXIT + R * (1 - math.cos(a)), shift * smooth(a / (2 * math.pi))), SIDE, (-math.sin(a), math.cos(a), 0)
    p = Part("looping", px=2048)
    t = Track(at, lambda u: prof, length, 104, ends=(0.0007, 0.0007), plank=0.0045, taper=0.05, dip=(0.0004, 0.0))
    t.build(p, walnut("lauf", inlay=arrows(0.05), track=True), walnut("wange", inlay=veins(0.026)), walnut("unten"), bottom=0.8)
    # brass hoops where the strip was bent and clamped
    U = lambda a: (half + a * R) / length
    for a in (0.5 * math.pi, math.pi, 1.5 * math.pi):
        rings = [t.ring(U(a + d / R), k, 0.0007) for d, k in ((-0.005, 0.0001), (-0.0045, 0.0005), (0.0045, 0.0005), (0.005, 0.0001))]
        k = len(rings[0])
        p.add(sweep(rings, [(0, k - 1, 0, 1.0)], cap_density=0.2), brass(), sharp=30)
        for sg in (-1, 1):
            pt, side, up = (np.array(x, float) for x in at(U(a)))
            p.add(screw(pt + side * sg * (0.05 - GAP + 0.0004) + up * 0.009, side * sg, r=0.0019, h=0.00055), brass_bright())
    # clamps at 3 and 9 o'clock take the posts that the view puts in (LOOPING_POSTS in the view)
    for sg, a in ((1, 0.5 * math.pi), (-1, 1.5 * math.pi)):
        pt = np.array(at(U(a))[0], float)
        x0 = sg * (R + 0.0052)
        clamp(p, (x0, pt[1], pt[2]), (sg, 0, 0), 0.0105)
    p.finish()


def clamp(p, at, out, reach, height=0.022, bore=0.004):
    """Bracket on a wall: plate with two screws, arm, vertical sleeve for a post whose axis stands `reach` away from the wall."""
    at, out = np.array(at, float), np.array(out, float)
    yaw = math.degrees(math.atan2(-out[2], out[0]))
    m = matrix(at, ("y", yaw))
    pc = lambda o, mat: p.add(place(o, m), mat)
    pc(plate(rrect(0.020, 0.034, 0.004), 0.0022, (0.0011, 0, 0), "zy", 0.0005, density=0.7), brass())
    for y in (-0.0125, 0.0125):
        pc(screw((0.0022, y, 0), (1, 0, 0), r=0.0024, h=0.0009), brass_bright())
    pc(box((reach, 0.012, 0.007), (reach / 2, 0, 0), 0.0012), brass())
    b, r, h = bore, bore + 0.0032, height / 2
    pc(lathe([(b, -h), (r - 0.0008, -h), (r, -h + 0.0012, 0.0006), (r, h - 0.0012, 0.0006), (r - 0.0008, h), (b, h)] + [(b, -h)], (reach, 0, 0), seg=28, fil=2), brass())
    # thumb screw
    pc(cyl(0.0014, 0.007, (reach, 0, r - 0.001), (0, 0, 1), 0.0002, 12), steel())
    pc(knurl(0.0042, 0.0045, (reach, 0, r + 0.005), (0, 0, 1)), brass_bright())


def knurl(r, h, at, direction, n=18):
    return aim(sweep([[(rr * math.cos(t), y, -rr * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 2 * n, endpoint=False)
                       for rr in [(r if round(t / math.pi * n) % 2 else r * 0.88) - ins]]
                      for y, ins in ((0, 0.0006), (0.0006, 0), (h - 0.0006, 0), (h, 0.0006))], [(0, 2 * n - 1, 0, 1.0)]), at, direction)


def rohr():
    ri, mouth, wall = 0.0415, 0.0472, 0.0028
    cy, rb, inlet, top, exit_ = ri + EXIT, 0.095, 0.2, 0.25, 0.1
    C = np.array([rb, cy + rb, 0])
    p = Part("rohr", px=1024)
    # axis from the inlet down and round the bend, by arc length
    drop = inlet - ENTRY - C[1]
    total = drop + rb * math.pi / 2 + exit_ - rb

    def axis(s):
        if s < drop:
            return np.array([0, inlet - ENTRY - s, 0]), np.array([1.0, 0, 0])
        a = min((s - drop) / rb, math.pi / 2)
        x = max(0.0, s - drop - rb * math.pi / 2)
        return C + rb * np.array([-math.cos(a), -math.sin(a), 0]) + np.array([x, 0, 0]), np.array([math.cos(a), math.sin(a), 0])

    def inner(s):
        k = 0.034
        return mouth + (0.0445 - mouth) * s / k if s < k else 0.0445 + (ri - 0.0445) * min(1, (s - k) / (drop - k)) if s < drop else ri

    def bead(s, s0, w, h):
        x = abs(s - s0) / w
        return h * math.sqrt(1 - x * x) if x < 1 else 0.0

    def outer(s):
        """Drawn tube with a soldered sleeve at the inlet and a stiffening ring at the mouth."""
        r = inner(s) + (0.0024 if s > 0.038 else 0.0028)
        r = max(r, 0.0487 if s < 0.0385 else 0)
        r += bead(s, 0.004, 0.0026, 0.0011) + bead(s, 0.0385, 0.0030, 0.0010)
        if s > total - 0.016:
            r = max(r, ri + 0.0031) + bead(s, total - 0.0032, 0.0030, 0.0016) + bead(s, total - 0.0155, 0.0018, 0.0010)
        return r
    ss = sorted({round(x, 5) for x in [*np.linspace(0.05, total - 0.02, 20), *np.linspace(0, 0.0075, 9), 0.02, *np.linspace(0.0345, 0.0425, 9), 0.0384, 0.0386, *np.linspace(total - 0.018, total, 17)]})
    inn = [(s, inner(s) + (0.0008 if s == ss[0] else 0.0004 if s == ss[-1] else 0)) for s in ss]
    out = [(s, outer(s) - (0.0006 if s in (ss[0], ss[-1]) else 0)) for s in reversed(ss)]
    seg = 56
    rings = []
    for j in range(seg):
        th = 2 * math.pi * j / seg
        rings.append([axis(s)[0] + r * (axis(s)[1] * math.cos(th) + np.array([0, 0, 1.0]) * math.sin(th)) for s, r in inn + out])
    n = len(inn)
    tubeo = sweep(rings, [(0, n - 2, 1, 0.55), (n - 1, n - 1, 0, 1.0), (n, 2 * n - 2, 0, 1.0), (2 * n - 1, 2 * n - 1, 0, 1.0)], loop=True)
    # portholes along the bend, both sides, so that the ball can be seen passing
    holes, bezels = [], []
    ro = ri + 0.0024
    for deg_ in (26, 52, 78):
        a = math.radians(deg_)
        c = C + rb * np.array([-math.cos(a), -math.sin(a), 0])
        holes.append(cyl(0.0098, 0.12, (c[0], c[1], -0.06), (0, 0, 1), 0, 40))
        for sg in (1, -1):
            ring_ = []
            for f in np.linspace(0, 2 * math.pi, 40, endpoint=False):
                q = c[:2] + 0.0102 * np.array([math.cos(f), math.sin(f)])
                d = np.linalg.norm(q - C[:2]) - rb if q[0] < rb else abs(q[1] - cy)
                ring_.append((q[0], q[1], sg * (math.sqrt(ro * ro - d * d) - 0.0004)))
            bezels.append(tube(ring_, 0.0016, 8, closed=True, up=(0, 0, 1)))
    tubeo = cut(tubeo, *holes, keep_uv=True, solver="MANIFOLD")
    p.add(tubeo, [brass(), metal("innen", (0.55, 0.36, 0.14), 0.34, tarnish=0.8)], sharp=38)
    p.add(bezels, brass_bright(), sharp=60)
    # hood: bent sheet with a wired rim, riveted to the sleeve
    ang = 100
    y0, r0, r1 = inlet - ENTRY - 0.0022, 0.0466, 0.0482
    prof = [(r0, y0), (r0, top - 0.0036), (r0 - 0.0001, top - 0.0020)]     # the sleeve narrows below y0
    prof += [(0.0481 + 0.0019 * math.cos(a), top - 0.0019 + 0.0019 * math.sin(a)) for a in np.linspace(math.radians(180), math.radians(-60), 9)]
    prof += [(r1, top - 0.0042), (r1, y0)]
    rings = []
    for i, d in enumerate(np.linspace(-ang, ang, 45)):
        a = math.radians(d)
        rings.append([(r * math.cos(a), y, r * math.sin(a)) for r, y in prof])
    p.add(sweep(rings, [(0, len(prof) - 1, 0, 1.0)]), brass(), sharp=35)
    for d in (-84, -42, 0, 42, 84):
        a = math.radians(d)
        v = (math.cos(a), 0, math.sin(a))
        p.add(rivet((0.0487 * v[0], 0.1905, 0.0487 * v[2]), v, r=0.0021, h=0.0010), brass_bright())
    # pipe clamp with two sleeves for the posts (ROHR_POSTS in the view)
    yc = C[1] + 0.006
    band = [(0.0452, -0.006), (0.0466, -0.006), (0.0470, -0.0054), (0.0470, 0.0054), (0.0466, 0.006), (0.0452, 0.006)]
    rings = [[((r - 0.0004) * math.cos(t), yc + y, (r - 0.0004) * math.sin(t)) for r, y in band] for t in np.linspace(0, 2 * math.pi, 56, endpoint=False)]
    p.add(sweep(rings, [(0, 4, 0, 1.0), (5, 5, 0, 0.1)], loop=True), brass(), sharp=35)
    for sg in (1, -1):
        clamp(p, (0, yc, sg * 0.0463), (0, 0, sg), 0.0125, height=0.016)
    p.finish()


def trichter():
    p = Part("trichter", px=2048)
    seg = 96
    inner = [(0.1455, 0.1965), (0.1440, 0.170, 0.016), (0.0500, 0.062, 0.022), (0.0430, 0.0480, 0.02), (0.0405, 0.034, 0.01), (0.0402, 0.0005)]
    t = 0.0016
    pr = fillet(inner, 8)
    d = np.gradient(np.array(pr), axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    out = [(q[0] - v[1] * t, q[1] + v[0] * t) for q, v in zip(pr, d)]
    rim = [(0.1472 + 0.0024 * math.cos(a), 0.1974 + 0.0024 * math.sin(a)) for a in np.linspace(math.radians(-80), math.radians(190), 10)]
    ring_ = pr + out[::-1] + rim
    n, k = len(pr), len(ring_)
    rings = [[(r * math.cos(a), y, r * math.sin(a)) for r, y in ring_] for a in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    cu = copper(hammer=(0.0085, 0.00042), dents=0.00006)
    # cone inside, cone outside, rim; around = u
    p.add(sweep(rings, [(0, n - 2, 0, 1.0), (n - 1, 2 * n - 2, 0, 0.75), (2 * n - 1, k - 1, 0, 1.0)], loop=True), cu, sharp=50)
    # brass spout ring and a waist band with rivets
    p.add(lathe([(0.0404, 0.0), (0.0436, 0.0, 0.0006), (0.0440, 0.004, 0.001), (0.0425, 0.0062), (0.0418, 0.0072), (0.0404, 0.0072), (0.0404, 0.0)], seg=72, fil=3), brass(), sharp=40)
    y = 0.054
    p.add(lathe([(0.0440, y - 0.007), (0.0468, y - 0.007, 0.0006), (0.0492, y + 0.0055, 0.0008), (0.0480, y + 0.0062), (0.0440, y + 0.0062), (0.0440, y - 0.007)], seg=72, fil=2), brass(), sharp=40)
    for i in range(12):
        a = 2 * math.pi * (i + 0.5) / 12
        v = np.array([math.cos(a), -0.19, math.sin(a)])
        p.add(rivet((0.0478 * v[0], y - 0.001, 0.0478 * v[2]), v / np.linalg.norm(v), r=0.0018, h=0.0009), brass_bright())
    # lap seam up the cone, closed with rivets
    a0 = math.radians(200)
    e, f = np.array([math.cos(a0), 0, math.sin(a0)]), np.array([-math.sin(a0), 0, math.cos(a0)])
    pts = [np.array(out[i]) for i in range(n) if out[i][1] > 0.064]
    arc = np.r_[0, np.cumsum([np.linalg.norm(b - a) for a, b in zip(pts, pts[1:])])]
    dense = [np.array([np.interp(x * arc[-1], arc, [q[c] for q in pts]) for c in (0, 1)]) for x in np.linspace(0.03, 1, 26)]
    rr = []
    for i, q in enumerate(dense):
        g = dense[min(i + 1, 25)] - dense[max(i - 1, 0)]
        nn = np.array([-g[1], g[0]]) / np.linalg.norm(g)
        nn = nn if nn[1] < 0 else -nn
        row = []
        for w, h in ((-0.006, -0.0006), (-0.006, 0.0005), (-0.0054, 0.0009), (0.0054, 0.0009), (0.006, 0.0005), (0.006, -0.0006)):
            z = q + nn * h
            row.append(e * z[0] + f * w + np.array([0, z[1], 0]))
        rr.append(row)
    p.add(sweep(rr, [(0, 4, 0, 1.0), (5, 5, 0, 0.1)]), cu, sharp=40)
    for i in range(1, 25, 2):
        g = dense[i + 1] - dense[i - 1]
        nn = np.array([-g[1], g[0]]) / np.linalg.norm(g)
        nn = nn if nn[1] < 0 else -nn
        z = dense[i] + nn * 0.0009
        p.add(rivet(e * z[0] + np.array([0, z[1], 0]), e * nn[0] + np.array([0, nn[1], 0]), r=0.0020, h=0.0011), copper(), sharp=50)
    # lugs for the posts on the diagonals (TRICHTER_POSTS in the view)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        v = np.array([math.cos(a), 0, math.sin(a)])
        yaw = -math.degrees(a)
        c = v * 0.130
        slope = math.degrees(math.atan2(0.108, 0.094))
        foot = matrix((c[0], 0.1500, c[2]), [("y", yaw), ("z", slope)])
        p.add(place(plate(rrect(0.030, 0.018, 0.004), 0.0018, (0, 0.0002, 0), "xz", 0.0004), foot), brass(), sharp=35)
        for x in (-0.0105, 0.0105):
            p.add(place(rivet((x, -0.0007, 0), (0, -1, 0), r=0.0019, h=0.0010), foot), brass_bright(), sharp=50)
        p.add(lathe([(0, 0.120), (0.0064, 0.120, 0.0008), (0.0072, 0.128, 0.001), (0.0072, 0.1420), (0, 0.1485)], (c[0], 0, c[2]), seg=28, fil=2), brass(), sharp=40)
    p.finish()


def stuetze():
    """
    Kit for the posts that the view assembles: `fuss` (stands on y = 0), `schaft` and `huelse` (from y = 0 to 0.2, stretched to
    length), `muffe` (origin = top of the sleeve), `knauf`, `ausleger` (outrigger arm), `kopf` (origin = joint centre; the plate top lies 0.011 above it and is
    tilted with the track) and `spule` (low spacer, height 0.02, stretched).
    """
    p = Part("stuetze", px=1024)
    iron = enamel("guss", (0.013, 0.013, 0.015), rough=0.36, chips=0.75, under=(0.11, 0.10, 0.095), edge_d=0.0018)
    X = lambda i: (i * 0.1, 0, 0)          # apart from each other, so that they do not darken each other in the bake
    p.add(lathe([(0, 0.0014), (0.0205, 0.0014), (0.0220, 0.0022, 0.0006), (0.0220, 0.0046, 0.0012), (0.0195, 0.0062, 0.001), (0.0125, 0.0080, 0.004), (0.0085, 0.0125, 0.002), (0.0085, 0.0150, 0.0006), (0.0045, 0.0150), (0.0045, 0.0140), (0, 0.0140)], seg=44, fil=3), iron, "fuss", sharp=40)
    p.add(lathe([(0, 0), (0.0202, 0), (0.0205, 0.0015), (0, 0.0015)], seg=36, fil=0, density=0.4), felt(color=(0.012, 0.035, 0.030)), "fuss")
    p.add(lathe([(0.004, 0.0142), (0.0078, 0.0142, 0.0004), (0.0078, 0.0178, 0.0006), (0.0062, 0.0186), (0.004, 0.0186)], seg=6, fil=2), brass(), "fuss", sharp=25)
    p.add(lathe([(0, 0), (0.0040, 0), (0.0040, 0.2), (0, 0.2)], X(1), seg=20, fil=0), steel(brushed=0.000012), "schaft")
    p.add(lathe([(0, 0), (0.0054, 0), (0.0054, 0.2), (0, 0.2)], X(2), seg=24, fil=0), blued(), "huelse")
    p.add(lathe([(0.0038, 0.0066), (0.0062, 0.0062, 0.0008), (0.0076, 0.0035, 0.0008), (0.0076, -0.0065, 0.0008), (0.0066, -0.0085, 0.0006), (0.0050, -0.0090)], X(3), seg=28, fil=3), brass(), "muffe", sharp=40)
    p.add(cyl(0.0016, 0.007, (0.3, -0.0015, 0.0066), (0, 0, 1), 0.0002, 12), steel(), "muffe")
    p.add(knurl(0.0048, 0.0050, (0.3, -0.0015, 0.0128), (0, 0, 1)), brass_bright(), "muffe", sharp=30)
    k = X(4)
    p.add(plate(rrect(0.036, 0.024, 0.005), 0.0026, (k[0], 0.0097, 0), "xz", 0.0006), brass(), "kopf", sharp=35)
    for x in (-0.0135, 0.0135):
        p.add(rivet((k[0] + x, 0.0085, 0), (0, -1, 0), r=0.0022, h=0.0010), brass_bright(), "kopf", sharp=50)
    p.add(lathe([(0, -0.0060), (0.0035, -0.0052), (0.0056, -0.0025), (0.0062, 0.0), (0.0056, 0.0028), (0.0036, 0.0052), (0.0042, 0.0085), (0, 0.0085)], k, seg=24, fil=0), steel(), "kopf", sharp=60)
    p.add(lathe([(0, -0.0130), (0.0052, -0.0130, 0.0006), (0.0068, -0.0085, 0.001), (0.0074, -0.0030, 0.0006), (0.0068, -0.0012, 0.0004), (0.0056, -0.0016)], X(5), seg=24, fil=2), brass(), "pfanne", sharp=40)
    p.add(lathe([(0, 0), (0.0150, 0, 0.0010), (0.0155, 0.0025, 0.0010), (0.0085, 0.0060, 0.003), (0.0070, 0.0100, 0.003), (0.0085, 0.0140, 0.003), (0.0150, 0.0175, 0.0010), (0.0145, 0.0200, 0.0010), (0, 0.0200)], X(6), seg=32, fil=3), brass(), "spule", sharp=45)
    p.add(lathe([(0, -0.0005), (0.0046, -0.0005), (0.0052, 0.0006, 0.0006), (0.0042, 0.0020, 0.0006), (0.0034, 0.0032, 0.001), (0.0056, 0.0070, 0.003), (0.0040, 0.0112, 0.002), (0, 0.0124)], X(7), seg=24, fil=4), brass_bright(), "knauf", sharp=45)
    # outrigger: the plate sits 0.085 towards -Z from the post
    k = X(8)
    p.add(plate(rrect(0.036, 0.030, 0.005), 0.0026, (k[0], 0.0097, -0.080), "xz", 0.0006), brass(), "ausleger", sharp=35)
    for x in (-0.012, 0.012):
        p.add(rivet((k[0] + x, 0.0085, -0.080), (0, -1, 0), r=0.0022, h=0.0010), brass_bright(), "ausleger", sharp=50)
    p.add(box((0.012, 0.0052, 0.092), (k[0], 0.0060, -0.044), 0.0012), blued(), "ausleger", sharp=35)
    p.add(lathe([(0.0039, -0.0060), (0.0070, -0.0060, 0.0008), (0.0082, -0.0020, 0.001), (0.0082, 0.0100, 0.001), (0.0070, 0.0115, 0.0006), (0.0039, 0.0115), (0.0039, -0.0060)], k, seg=28, fil=2), brass(), "ausleger", sharp=40)
    for i, nme in enumerate(["fuss", "schaft", "huelse", "muffe", "kopf", "pfanne", "spule", "knauf", "ausleger"]):
        p.pivot(nme, X(i))
    p.finish()


PARTS = {
    "schiene": schiene, "rampe_klein": lambda: rampe("klein"), "rampe_gross": lambda: rampe("gross"),
    "kurve_links": lambda: kurve("links"), "kurve_rechts": lambda: kurve("rechts"),
    "looping": looping, "rohr": rohr, "trichter": trichter, "stuetze": stuetze,
}
VIEWS = {"rohr": ((-35, 58), (140, 72)), "trichter": ((30, 48), (-150, 84)), "stuetze": ((10, 70), (25, 82))}
if __name__ == "__main__":
    main(PARTS, {k: (lambda k=k: studio([(k, (0, 0, 0), 0)], k, views=VIEWS.get(k, ((30, 62), (-40, 70))))) for k in PARTS})
