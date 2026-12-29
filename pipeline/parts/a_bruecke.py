"""
Drawbridge (klappbruecke) after the small ones of Amsterdam: a fixed trough, a leaf on a hinge, two masts, and on each a balance
beam with a counterweight and a chain. Numbers mirror src/sim/parts/klappbruecke.ts.

Modelled lowered. The view turns `blatt` around the hinge and `waage` around the axle by the same angle and carries `kette`
along: the chains stay upright, because beam and leaf form a parallelogram.
"""
import math

from a_kit import *  # noqa: F403
from a_bahn import ENTRY, EXIT, GAP, PLANK, RAIL, SIDE, UP, Track, arrows, veins

L, H = 0.3, 0.05
HINGE, TIP = -0.06, 0.147
AXLE, MAST_Z, ARM, TAIL, BEAM_Z, WEIGHT_Z = 0.215, 0.063, 0.09, 0.055, 0.0557, 0.0495
CHAIN_Z = 0.0517
GEAR = (-0.117, 0.033, -0.0575)
line = lambda x: H - ENTRY - (H - ENTRY - EXIT) * (x / L + 0.5)
HINGE_Y = line(HINGE)


def kanal(): return raw("kanal", (0.86, 0.86, 0.86), 0.32, coat=0.6)
def kanal_glas(): return raw("kanal_glas", (0.8, 0.8, 0.8), 0.06, coat=1.0)


class Leaf(Track):
    """Its walls start later than its floor, by their height: raised, they stand on the walls of the fixed piece."""

    def back(self, u, q):
        return max(0.0, q[1] - self.at(u)[0][1]) * max(0.0, 1 - u * self.length / 0.03)

    def ring(self, u, skin=0.0, sink=0.0):
        return [q + np.array([self.back(u, q), 0, 0]) for q in super().ring(u, skin, sink)]

    def along(self, us):
        return [[u * self.length + self.back(u, q) for q in super(Leaf, self).ring(u)] for u in us]


def link(r, half, wide, at, turn):
    """Stadium-shaped chain link, upright."""
    pts = []
    for sg in (1, -1):
        for a in np.linspace(0, math.pi, 4):
            pts.append((sg * wide * math.cos(a), sg * (half - wide + wide * math.sin(a)), 0))
    return place(tube(pts, r, 4, closed=True, up=(0, 0, 1)), at, ("y", turn))


def bruecke():
    p = Part("klappbruecke", px=1024)
    prof = RAIL()
    wood = lambda at: [walnut("lauf", inlay=at, track=True), walnut("wange", inlay=veins(0.022)), walnut("unten")]
    # fixed piece
    n = HINGE + L / 2
    t = Track(lambda u: ((-L / 2 + u * n, line(-L / 2 + u * n), 0), SIDE, UP), lambda u: prof, n, 1, ends=(0.0024, PLANK), taper=0.055)
    top = wood(arrows(0.036))
    t.build(p, *top)
    # leaf
    m = TIP - HINGE
    leaf = Leaf(lambda u: ((HINGE + 0.0006 + u * (m - 0.0006), line(HINGE + u * m) - 0.0005 * (1 - u), 0), SIDE, UP), lambda u: prof, m, 1, ends=(PLANK, 0.0008), taper=0.07, dip=(0.0, 0.0))
    leaf.build(p, *top, node="blatt")
    # band with an eye for the chain on either side
    U = lambda s: s / m
    rings = [leaf.ring(U(ARM + d), k, 0.0007) for d, k in ((-0.0055, 0.0001), (-0.005, 0.0006), (0.005, 0.0006), (0.0055, 0.0001))]
    p.add(sweep(rings, [(0, len(rings[0]) - 1, 0, 1.0)], cap_density=0.2), brass(), "blatt", sharp=30)
    for s in (-1, 1):
        eye = plate(fillet([(-0.0050, -0.0110, 0.002), (0.0050, -0.0110, 0.002), (0.0050, 0.0030, 0.0045), (-0.0050, 0.0030, 0.0045)], 5, True), 0.0016, (HINGE + ARM, HINGE_Y, s * 0.0505), "xy", 0.0004)
        p.add(eye, brass(), "blatt", sharp=35)
        p.add(cyl(0.0014, 0.0046, (HINGE + ARM, HINGE_Y, s * 0.0505), (0, 0, s), 0.0003, 12), steel(), "blatt")
        p.add(rivet((HINGE + ARM, HINGE_Y - 0.0078, s * 0.0513), (0, 0, s), r=0.0014, h=0.0007), brass_bright(), "blatt", sharp=50)
        # hinge strap: closes the notch where the walls of the leaf begin
        d = -math.degrees(math.atan2(line(HINGE) - line(HINGE + 0.1), 0.1))
        strap = [(0.0095 * math.cos(a), 0.0095 * math.sin(a)) for a in np.linspace(math.radians(100), math.radians(270), 14)]
        strap += [(0.030, -0.0090), (0.052, -0.0040), (0.0555, 0.0015), (0.052, 0.0070), (0.030, 0.0200), (0.0215, 0.0208), (0.012, 0.0165)]
        o = place(plate(strap, 0.0016, (0, 0, 0), "xy", 0.0004), (HINGE, HINGE_Y, s * 0.0503), ("z", d))
        p.add(o, blued(), "blatt", sharp=35)
        for x, y in ((0.024, 0.013), (0.034, 0.0055), (0.048, 0.0015)):
            q = place(rivet((x, y, s * 0.0008), (0, 0, s), r=0.0015, h=0.0008), (HINGE, HINGE_Y, s * 0.0503), ("z", d))
            p.add(q, brass_bright(), "blatt", sharp=50)
        p.add(cyl(0.0032, 0.0142, (HINGE, HINGE_Y, s * 0.0508), (0, 0, s), 0.0004, 20), steel())
        p.add(lathe([(0, 0), (0.0056, 0), (0.0056, 0.0022, 0.0005), (0.0034, 0.0036, 0.0008), (0, 0.0038)], (HINGE, HINGE_Y, s * (MAST_Z + 0.0044)), (0, 0, s), seg=6, fil=2), brass(), sharp=25)

        # mast, footplate, axle, lamp
        w, base = 0.012, 0.0130
        mast = [(-w / 2, base), (w / 2, base), (w / 2, 0.160), (w / 2 - 0.0012, 0.200), (w / 2, 0.2060), (w / 2, 0.2235), (-w / 2, 0.2235), (-w / 2, 0.2060), (-w / 2 + 0.0012, 0.200), (-w / 2, 0.160)]
        p.add(plate([(HINGE + x, y) for x, y in mast], 0.0088, (0, 0, s * MAST_Z), "xy", 0.0011), cream(chips=1.1, base="wood"), sharp=35)
        p.add(box((w + 0.0030, 0.0030, 0.0088 + 0.0014), (HINGE, 0.2245, s * (MAST_Z - 0.0002)), 0.0008), brass())
        p.add(box((w + 0.0014, 0.0050, 0.0088 + 0.0008), (HINGE, 0.1580, s * (MAST_Z - 0.0002)), 0.0006), brass())
        foot = [(-0.0985, 0.0150, 0.003), (-0.0520, 0.0110, 0.003), (-0.0520, 0.0500, 0.004), (-0.0700, 0.0560, 0.008), (-0.0985, 0.0360, 0.006)]
        p.add(plate(fillet(foot, 5, True), 0.0022, (0, 0, s * 0.0574), "xy", 0.0005), blued(), sharp=35)
        for x, y in ((-0.0915, 0.0285), (-0.0775, 0.0340)):
            p.add(cyl(0.0036, 0.0080, (x, y, s * 0.0488), (0, 0, s), 0.0004, 16), brass())
            p.add(lathe([(0, 0), (0.0034, 0), (0.0034, 0.0018, 0.0005), (0, 0.0022)], (x, y, s * 0.0585), (0, 0, s), seg=6, fil=2), brass_bright(), sharp=25)
        p.add(cyl(0.0030, 0.0140, (HINGE, AXLE, s * 0.0530), (0, 0, s), 0.0004, 18), steel())
        p.add(lathe([(0, 0), (0.0052, 0), (0.0052, 0.0014, 0.0005), (0.0030, 0.0030, 0.0008), (0, 0.0032)], (HINGE, AXLE - 0.0005, s * (MAST_Z + 0.0042)), (0, 0, s), seg=20, fil=2), brass_bright(), sharp=35)
        r, at = 0.0042, (HINGE, 0.2262, s * (MAST_Z - 0.0002))
        p.add(lathe([(0, -0.001), (r * 1.4, -0.001), (r * 1.4, r * 0.35, r * 0.18), (r * 1.15, r * 0.62, r * 0.15), (r * 1.0, r * 0.5)], at, seg=24, fil=2), brass_bright(), sharp=40)
        p.add(lathe([(r * 1.02, r * 0.3), (r * 1.0, r * 0.75), (r * 0.66, r * 1.35), (0, r * 1.5)], at, seg=10, fil=0), kanal_glas(), sharp=10)

        # balance beam
        beam = [(-TAIL - 0.004, -0.0034, 0.002), (-0.010, -0.0052, 0.01), (0.010, -0.0052, 0.01), (ARM - 0.004, -0.0028, 0.004), (ARM + 0.0050, -0.0028, 0.0028), (ARM + 0.0050, 0.0028, 0.0028), (ARM - 0.004, 0.0028, 0.004), (0.010, 0.0056, 0.01), (-0.010, 0.0056, 0.01), (-TAIL - 0.004, 0.0034, 0.002)]
        p.add(plate([(HINGE + x, AXLE + y) for x, y in fillet(beam, 4, True)], 0.0034, (0, 0, s * BEAM_Z), "xy", 0.0007), cream(chips=1.1, base="wood"), "waage", sharp=35)
        p.add(lathe([(0.0030, -0.0021), (0.0062, -0.0021, 0.0004), (0.0062, 0.0021, 0.0004), (0.0030, 0.0021), (0.0030, -0.0021)], (HINGE, AXLE, s * BEAM_Z), (0, 0, s), seg=24, fil=2), brass(), "waage", sharp=35)
        r = 0.0133
        p.add(lathe([(0, -0.0080), (r - 0.003, -0.0080), (r, -0.0062, 0.001), (r, 0.0062, 0.001), (r - 0.003, 0.0080), (0, 0.0080)], (HINGE - TAIL, AXLE, s * WEIGHT_Z), (0, 0, s), seg=40, fil=3), petrol(chips=1.2), "waage", sharp=35)
        for e in (-1, 1):
            p.add(lathe([(0, 0), (0.0052, 0), (0.0052, 0.0010, 0.0004), (0.0026, 0.0018, 0.0006), (0, 0.0019)], (HINGE - TAIL, AXLE, s * WEIGHT_Z + e * 0.0079), (0, 0, e), seg=20, fil=2), brass_bright(), "waage", sharp=35)
        p.add(cyl(0.0014, 0.0085, (HINGE + ARM, AXLE, s * 0.0492), (0, 0, s), 0.0003, 12), steel(), "waage")
        p.add(lathe([(0, 0), (0.0030, 0.0004, 0.001), (0.0034, 0.0022, 0.0012), (0.0016, 0.0040, 0.001), (0, 0.0042)], (HINGE + ARM, AXLE, s * 0.0574), (0, 0, s), seg=16, fil=3), brass_bright(), "waage", sharp=50)

        # chain: an eye at both ends, links in between
        x, y0, y1 = HINGE + ARM, HINGE_Y, AXLE
        cz = s * (CHAIN_Z + 0.0002)
        for y, e in ((y0, 1), (y1, -1)):
            p.add(lathe([(0.0014, -0.0009), (0.0030, -0.0009, 0.0003), (0.0030, 0.0009, 0.0003), (0.0014, 0.0009), (0.0014, -0.0009)], (x, y, cz), (0, 0, 1), seg=16, fil=1), steel(), "kette", sharp=40)
        half, count = 0.0056, 20
        a, b = y0 + 0.0026 + half - 0.0012, y1 - 0.0026 - half + 0.0012
        for i in range(count):
            p.add(link(0.00075, half, 0.0022, (x, a + (b - a) * i / (count - 1), cz), 90 if i % 2 == 0 else 0), blued(), "kette", sharp=100)
    # rod between the front ends, bar under the trough
    p.add(cyl(0.0017, 0.0990, (HINGE + ARM, AXLE, -0.0495), (0, 0, 1), 0.0003, 12), steel(), "waage")
    p.add(box((0.0090, 0.0050, 0.1120), (-0.0760, 0.0190, 0), 0.0010), blued())

    # gearbox with lamp and gland
    x, y, z = GEAR
    p.add(plate(fillet([(-0.017, -0.012, 0.004), (0.017, -0.012, 0.004), (0.017, 0.008, 0.006), (0.008, 0.0125, 0.006), (-0.017, 0.0125, 0.005)], 5, True), 0.0145, (x, y, z), "xy", 0.0014), petrol(chips=1.2), sharp=35)
    p.add(plate(fillet([(-0.0125, -0.0085, 0.003), (0.0125, -0.0085, 0.003), (0.0125, 0.0055, 0.004), (0.006, 0.0090, 0.004), (-0.0125, 0.0090, 0.003)], 4, True), 0.0008, (x, y, z - 0.0074), "xy", 0.0003), brass(), sharp=35)
    for dx, dy in ((-0.0100, -0.0060), (0.0100, -0.0060), (-0.0100, 0.0064)):
        p.add(screw((x + dx, y + dy, z - 0.0078), (0, 0, -1), r=0.0014, h=0.0006), brass_bright())
    r, at = 0.0044, (x - 0.0005, y - 0.0005, z - 0.0076)
    p.add(lathe([(0, 0), (r * 1.25, 0), (r * 1.25, r * 0.55, r * 0.12), (r * 0.95, r * 0.6), (0, r * 0.6)], at, (0, 0, -1), seg=6, fil=2), brass(), sharp=20)
    p.add(lathe([(0, 0), (r * 0.82, 0), (r * 0.82, r * 0.9, r * 0.25), (r * 0.5, r * 1.1), (0, r * 1.1)], (at[0], at[1], at[2] - r * 0.5), (0, 0, -1), seg=20, fil=2), kanal())

    a = math.radians(42)
    p.pivot("blatt", (HINGE, HINGE_Y, 0))
    p.pivot("waage", (HINGE, AXLE, 0))
    p.pivot("kette", (HINGE + ARM, HINGE_Y, 0))
    turn = lambda y: matrix((HINGE, y, 0), ("z", 42)) @ matrix((-HINGE, -y, 0))
    p.pose("blatt", turn(HINGE_Y))
    p.pose("waage", turn(AXLE))
    p.pose("kette", matrix((ARM * (math.cos(a) - 1), ARM * math.sin(a), 0)))
    p.finish()


if __name__ == "__main__":
    main({"klappbruecke": bruecke}, {"klappbruecke": lambda: studio([("klappbruecke", (0, 0, 0), 0)], "klappbruecke", views=((30, 62), (-140, 66)))})
