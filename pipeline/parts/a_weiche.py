"""
Switch (weiche): two of the troughs from a_bahn.py that share their inlet, with a red tongue, and a dial whose arrow shows
where the next ball goes. Numbers mirror src/sim/parts/weiche.ts. The view turns both nodes: `blatt`, the tongue, stands in
the middle here (towards -X), `pfeil` points to +X.
"""
import math

from a_kit import *  # noqa: F403
from a_bahn import ENTRY, EXIT, GAP, SHOE, Profile, Track, arrows, smooth, veins

R, H, WALL = 0.15, 0.05, 0.05
LENGTH = R * math.pi / 2
FLANK, OUTER = math.asin(0.04 / 0.052), math.radians(68)
PIN, BLADE, BLADE_TOP = -0.02, 0.062, 0.0765        # ZUNGE in the simulation
DIAL_X, DIAL_R, DIAL_TOP = 0.018, 0.031, 0.085      # STELLWERK
UP = (0, 1, 0)
line = lambda a: H - ENTRY - (H - ENTRY - EXIT) * a / (math.pi / 2)


def floor(x, z):
    """Height of the running surface: the lower one of both grooves."""
    a = math.atan2(x + R, R - abs(z))
    o = math.hypot(x + R, R - abs(z)) - R
    return line(a) + 0.052 - math.sqrt(max(0.0, 0.052 ** 2 - min(abs(o), 0.0485) ** 2))


class Half(Track):
    """One lane, cut off at the plane z = 0, where the other one begins. k = 1: left."""

    def __init__(self, k):
        self.k = k

        def at(u):
            a = u * math.pi / 2
            t = np.array([math.cos(a), 0, -k * math.sin(a)])
            return (-R + R * math.sin(a), line(a), -k * R * (1 - math.cos(a))), np.cross(t, UP), UP

        def prof(u):
            w = smooth((1 - u) / 0.14)
            out = (FLANK + (OUTER - FLANK) * w, 0.022 + (WALL - 0.022) * w, 0.006 - 0.0035 * w)
            flat = (FLANK, 0.022, 0.006)
            return Profile(0.05, 0.052, *((flat, out) if k > 0 else (out, flat)), steps=11)
        super().__init__(at, prof, LENGTH, 40, taper=0.045)

    def ring(self, u, skin=0.0, sink=0.0):
        return self.clipped(u, skin, sink)[0]

    def slid(self, us):
        return [self.clipped(u)[1] for u in us]

    def flat(self, u):
        r, at = super().flat(u), self.clipped(u)[1]
        r = [*r, r[0]]
        return [tuple(np.interp(i, range(len(r)), [q[c] for q in r]) for c in (0, 1)) for i in at]

    def clipped(self, u, skin=0.0, sink=0.0):
        """
        The ring, and where on the whole outline its points lie. Everything beyond the middle collapses into the two points
        where the outline crosses it, above and below.
        """
        r = super().ring(u, skin, sink)
        n, lip = len(r), self.marks[1]
        far = [q[2] * self.k > 1e-9 for q in r]
        if not any(far):
            return r, list(range(n))

        def cross(idx):
            for i, j in zip(idx, idx[1:]):
                if far[i % n] != far[j % n]:
                    a, b = r[i % n], r[j % n]
                    f = a[2] / (a[2] - b[2])
                    q = a + (b - a) * f
                    q[2] = 0
                    return q, i + f
            return None
        top, low = cross(range(0, lip + 1)), cross(range(lip, n + 1))
        # Right behind the frog only the corner of the wall reaches the middle.
        if top is None or low is None:
            return [np.array([q[0], q[1], 0]) if f else q for q, f in zip(r, far)], list(range(n))
        out = [(top if i <= lip else low) if f else (q, i) for i, (q, f) in enumerate(zip(r, far))]
        return [q for q, _ in out], [i for _, i in out]

    def build(self, p, top, edge, below):
        keep, self.strip = self.strip, lambda *a: None
        super().build(p, top, edge, below, shoes=(False, False))
        self.strip = keep
        for end in (0, 1):
            self.shoe(p, end, None)
        inner, outer = (0, 1) if self.k > 0 else (1, 0)
        us = [i / 32 for i in range(33)]
        self.strip(p, us, inner, None)
        self.strip(p, us, outer, None)

    def shoe(self, p, end, node):
        n = len(p.items)
        super().shoe(p, end, node)
        if end == 0:        # both halves would put a screw into each side of the inlet
            o = p.items.pop(n + 2 if self.k > 0 else n + 1)[0]
            bpy.data.objects.remove(o)

    def strip(self, p, us, which, node):
        """The brass line on the outer wall begins at the frog."""
        first = 0.0 if (which == 0) == (self.k > 0) else 0.49
        L = self.length
        us = [u for u in us if max(first, SHOE / L * 0.9) < u < 1 - SHOE / L * 0.9]
        us = [max(first, SHOE / L * 0.9), *us, 1 - SHOE / L * 0.9]
        rings = []
        for u in us:
            q = np.array(self.ring(u))
            _, side, up = (np.array(x, float) for x in self.at(u))
            c = q[self.marks[which]]
            prof = self.profile(u)
            w = min(0.0010, (prof.right if which else prof.left)[2] * 0.2)
            rings.append([c + side * o + up * h for o, h in ((-w, -0.0008), (-w, 0.00010), (-w * 0.6, 0.00022), (w * 0.6, 0.00022), (w, 0.00010), (w, -0.0008))])
        p.add(sweep(rings, [(0, 4, 0, 1.0)], cap_density=0.5), brass_bright(), node, sharp=50)


def weiche():
    p = Part("weiche", px=1024)
    top, edge, below = walnut("lauf", inlay=arrows(0.150), track=True), walnut("wange", inlay=veins(0.022)), walnut("unten")
    halves = [Half(1), Half(-1)]
    for h in halves:
        h.build(p, top, edge, below)
    # brass line on the ridge between the lanes, hides the mitre
    w, rings = 0.0009, []
    for u in np.linspace(0.0014 / LENGTH, 0.446, 26):
        q = halves[0].ring(u)[halves[0].marks[1]]
        rings.append([(q[0], q[1] + h, o) for o, h in ((-w, -0.0012), (-w, 0.00004), (-w * 0.6, 0.00020), (w * 0.6, 0.00020), (w, 0.00004), (w, -0.0012))])
    p.add(sweep(rings, [(0, 4, 0, 1.0)], cap_density=0.5), brass_bright(), sharp=50)

    # tongue: a blade that follows the floor below it at every angle
    def under(d):
        return max(floor(PIN - d * math.cos(b), d * math.sin(b)) for b in np.radians(np.linspace(-25, 25, 21))) + 0.0010
    ds = [0.0, 0.004, 0.008, 0.012, 0.018, 0.025, 0.033, 0.042, 0.050, 0.056, 0.060, BLADE - 0.0006, BLADE]
    rings = []
    for d in ds:
        t = 0.0024 - 0.0012 * d / BLADE
        t = t * (0.45 if d == BLADE else 1)
        y0, y1 = min(under(d), 0.060), BLADE_TOP - (0.0006 if d == BLADE else 0)
        y1 -= 0.010 * smooth((d - 0.036) / (BLADE - 0.036)) ** 2        # falls towards the tip
        c = t * 0.55
        rings.append([(PIN - d, y, z) for y, z in ((y0, -t + c), (y0 + c, -t), (y1 - c, -t), (y1, -t + c), (y1, t - c), (y1 - c, t), (y0 + c, t), (y0, t - c))])
    p.add(sweep(rings, [(0, 2, 0, 1.0), (3, 3, 0, 1.0), (4, 6, 0, 1.0), (7, 7, 0, 0.5)]), red(chips=1.1, edge_d=0.0016), "blatt", sharp=50)
    p.add(lathe([(0, 0.0560), (0.0046, 0.0560, 0.0006), (0.0046, 0.0755, 0.0004), (0.0040, 0.0768), (0, 0.0768)], (PIN, 0, 0), seg=28, fil=2), brass(), "blatt", sharp=40)
    for d in (0.0095, 0.0165):
        t = 0.0024 - 0.0012 * d / BLADE
        for s in (-1, 1):
            p.add(rivet((PIN - d, 0.0690, s * t), (0, 0, s), r=0.0016, h=0.0008), brass_bright(), "blatt", sharp=50)

    # wooden web between the walls, carries the post
    web = []
    q = R + 0.05 - GAP - 0.0004
    a0 = math.acos(R / q)
    pc, pr = 0.012, 0.0335
    for a in np.linspace(a0, math.pi / 2, 60):
        x, z = -R + q * math.sin(a), R - q * math.cos(a)
        if math.hypot(x - pc, z) > pr:
            break
        web.append((x, z))
    b1 = math.atan2(web[-1][1], web[-1][0] - pc)
    web += [(pc + pr * math.cos(b), pr * math.sin(b)) for b in np.linspace(b1, 0, 14)[1:]]
    outline = web + [(x, -z) for x, z in reversed(web[1:-1])]
    p.add(plate(outline, 0.010, (0, 0.0275, 0), "xz", 0.0012), walnut("steg"), sharp=40)
    p.add(lathe([(0, 0.0320), (0.0135, 0.0320, 0.0006), (0.0140, 0.0342, 0.0008), (0.0090, 0.0365, 0.002), (0.0066, 0.0420, 0.004), (0.0062, 0.0600, 0.006), (0.0085, 0.0680, 0.003), (0.0130, 0.0720, 0.002), (0.0130, 0.0745), (0, 0.0745)], (DIAL_X, 0, 0), seg=36, fil=4), brass(), sharp=40)
    for i in range(3):
        a = math.radians(60 + 120 * i)
        p.add(screw((DIAL_X + 0.0112 * math.cos(a), 0.0340, 0.0112 * math.sin(a)), UP, r=0.0015, h=0.0006), brass_bright())
    # strap that holds the upper end of the pin
    strap = [(PIN + 0.0066 * math.cos(b), 0.0066 * math.sin(b)) for b in np.linspace(math.radians(90), math.radians(270), 14)]
    strap += [(DIAL_X, -0.0115), (DIAL_X, 0.0115)]
    p.add(plate(strap, 0.0018, (0, 0.0780, 0), "xz", 0.0005), blued(), sharp=40)
    p.add(screw((PIN, 0.0789, 0), UP, r=0.0030, h=0.0009), brass_bright())
    # dial
    y0 = 0.0775
    p.add(lathe([(0, y0), (0.0290, y0, 0.0008), (DIAL_R - 0.0002, y0 + 0.0016, 0.0008), (DIAL_R - 0.0002, 0.0822, 0.0008), (0.0290, 0.0822, 0.0005), (0.0286, 0.0812), (0, 0.0812)], (DIAL_X, 0, 0), seg=56, fil=2), brass(), sharp=40)
    p.add(lathe([(0, 0.0805), (0.0284, 0.0805), (0.0284, 0.0814, 0.0003), (0, 0.0814)], (DIAL_X, 0, 0), seg=56, fil=1), petrol(chips=0.5), sharp=40)
    arc = [(DIAL_X + r * math.cos(b), r * math.sin(b)) for r, bs in ((0.0262, np.linspace(-1.2, 1.2, 40)), (0.0254, np.linspace(1.2, -1.2, 40))) for b in bs]
    p.add(plate(arc, 0.0003, (0, 0.0814, 0), "xz", 0.0001), cream(chips=0.6), sharp=40)
    # arrow
    s, hd = 0.0046, 0.0140
    shape = [(-0.0215, s, 0.0016), (0.0030, s, 0.0006), (0.0030, hd, 0.0016), (0.0272, 0, 0.0014), (0.0030, -hd, 0.0016), (0.0030, -s, 0.0006), (-0.0215, -s, 0.0016), (-0.0170, 0, 0.0008)]
    shape = [(DIAL_X + x, z) for x, z in fillet(shape, 4, closed=True)]
    p.add(plate(shape, 0.0018, (0, 0.0831, 0), "xz", 0.0005), cream(chips=0.8), "pfeil", sharp=40)
    p.add(lathe([(0, 0.0815), (0.0040, 0.0815), (0.0040, 0.0845, 0.0006), (0.0030, 0.0850, 0.0005), (0, 0.0850)], (DIAL_X, 0, 0), seg=24, fil=2), brass_bright(), "pfeil", sharp=40)
    p.finish()


if __name__ == "__main__":
    main({"weiche": weiche}, {"weiche": lambda: studio([("weiche", (0, 0, 0), 0)], "weiche", views=((20, 48), (-60, 66)))})
