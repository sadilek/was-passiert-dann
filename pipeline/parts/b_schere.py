"""
Tailor's scissors on a stand. Nodes: platte, klinge1, klinge2 (bodies); schieber (slide on the rail) and lenker1/lenker2
(links from the slide to the handles) are moved by the view, which also makes the spring between slide and post.
"""
from b_kit import *  # noqa: F403
import bmesh  # noqa: E402  (only there after bpy)

Y = 0.1
JOINT = (-0.054, -0.0108)     # x, |z| of the pins in the handles, closed scissors
LINK = 0.036
RAIL = 0.0868


def japan(): return enamel("lack_schwarz", (0.013, 0.0125, 0.013), 0.17, chips=1.3, under=(0.33, 0.32, 0.31))


def thin(o, y0=0.0):
    """Blades get thinner towards the tip, down to a third."""
    k = lambda x: 1 - 0.66 * max(0.0, x - 0.014) / 0.1355
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0.014, 0, 0), plane_no=(1, 0, 0))
    for v in bm.verts:
        v.co.y = y0 + (v.co.y - y0) * k(v.co.x)
    bm.to_mesh(o.data)
    bm.free()
    return o


def blade(side):
    """side -1: lower blade, lies on +Z, its handle on -Z; the upper one is the same turned over. Closed, around the pivot."""
    t = 0.0036
    out = [(0.1495, 0.0006), (0.146, 0.0026), (0.120, 0.0072), (0.080, 0.0106), (0.035, 0.0124), (0.012, 0.0126), (-0.006, 0.0112), (-0.020, 0.0050), (-0.030, -0.0020),
           (-0.030, -0.0125), (-0.018, -0.0110), (0.0, -0.0085), (0.012, -0.0046), (0.020, -0.0024), (0.1492, -0.0010)]
    o = plate(fillet([(x, -z, 0.004 if 1 < i < 13 else 0.0005) for i, (x, z) in enumerate(out)], 5, True), t, (0, -0.0020, 0), "xz", 0.0006, density=1.3)
    # ground bevel along the cutting edge
    m = matrix((0.085, -0.0020 - t * 0.5, -0.0016), ("x", -24))
    o = thin(cut(o, place(box((0.150, 0.004, 0.010), (0, -0.0020, -0.0036), 0), m), keep_uv=False, grain=0, density=1.3))
    return o if side < 0 else place(o, rot=("x", 180))


def bow(side):
    """Shank and finger ring of one handle; the ring of the left one is bigger, like on real shears."""
    s = -side
    z0 = -0.0075 * s
    y = side * 0.0020
    flat = [(0.50, 0.0), (0.42, 0.42), (0.15, 0.56), (-0.15, 0.56), (-0.42, 0.42), (-0.50, 0.0), (-0.42, -0.42), (-0.15, -0.56), (0.15, -0.56), (0.42, -0.42)]
    shank = spline([(-0.020, y, z0), (-0.034, y * 0.6, z0 * 1.05), (-0.047, 0, z0 * 1.25), (-0.058, 0, z0 * 1.5)], 6)
    parts = [tube(shank, np.linspace(0.0135, 0.0098, len(shank)), shape=[(a * 0.62, b * 1.05) for a, b in flat])]
    a, b = (0.0290, 0.0150) if side < 0 else (0.0250, 0.0140)
    cx, cz = -0.0560 - a, z0 * 1.5 - 0.0062 * s
    pts = [(cx + a * math.cos(t), 0, cz + b * math.sin(t) * (1 + 0.12 * math.cos(t)) * -s) for t in np.linspace(0, 2 * math.pi, 41)[:-1]]
    rr = [0.0034 + 0.0009 * (0.5 - 0.5 * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 41)[:-1]]
    parts.append(tube(pts, rr, 12, closed=True))
    return parts


def schere():
    p = Part("schere", px=1024)
    wood = walnut()
    p.add(moulding((0.100, 0.0118, 0.070), (-0.070, 0.0004, 0), 0.0035, 0.006), wood)
    feet(p, [(-0.108, -0.024), (-0.108, 0.024), (-0.032, -0.024), (-0.032, 0.024)], 0.006, 0.0012)
    # turned column with a bracket that carries the pivot
    p.add(lathe([(0, 0.0115), (0.0190, 0.0115), (0.0190, 0.0150, 0.001), (0.0150, 0.0175, 0.002), (0.0095, 0.0230, 0.006), (0.0080, 0.0400, 0.02), (0.0095, 0.0545, 0.004), (0.0125, 0.0570, 0.002), (0.0125, 0.0610, 0.002),
                 (0.0088, 0.0640, 0.002), (0.0088, 0.0760, 0.001), (0.0115, 0.0775, 0.0012), (0.0115, 0.0935, 0.0014), (0, 0.0935)], (-0.03, 0, 0), seg=40), brass())
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.5
        p.add(screw((-0.03 + 0.0160 * math.cos(a), 0.0150, 0.0160 * math.sin(a)), r=0.0020), steel())
    p.add(plate(fillet([(-0.040, -0.0095, 0.006), (-0.010, -0.0085, 0.01), (0.0085, -0.0085, 0.0084), (0.0085, 0.0085, 0.0084), (-0.010, 0.0085, 0.01), (-0.040, 0.0095, 0.006)], 6, True), 0.0034, (0, 0.0934, 0), "xz", 0.0009), blued())
    # pivot screw through both blades: it belongs to the stand
    p.add(cyl(0.0042, 0.012, (0, 0.0935, 0), bevel=0.0004, seg=24), steel())
    p.add(lathe([(0, 0.1040), (0.0080, 0.1040), (0.0080, 0.1052, 0.0005), (0.0062, 0.1064, 0.0012), (0, 0.1066)], seg=36), brass_bright())
    p.add(box((0.0125, 0.0010, 0.0016), (0, 0.1066, 0), 0, rot=("y", 35)), engraved())
    # rear stand: guides the rod of the plate below and holds the end of the rail above
    st = fillet([(-0.0105, 0.0115), (0.0105, 0.0115), (0.0105, 0.018, 0.002), (0.0065, 0.026, 0.006), (0.0065, 0.056, 0.004), (0.0095, 0.062, 0.004), (0.0095, 0.0905, 0.0080), (-0.0095, 0.0905, 0.0080), (-0.0095, 0.062, 0.004), (-0.0065, 0.056, 0.004), (-0.0065, 0.026, 0.006), (-0.0105, 0.018, 0.002)], 5, True)
    p.add(plate(st, 0.0085, (-0.1125, 0, 0), "zy", 0.0010), cast_iron())
    for y, r in ((0.067, 0.0060), (RAIL, 0.0052)):
        for sx in (-1, 1):
            p.add(lathe([(0, 0), (r, 0), (r, 0.0014, 0.0004), (r * 0.75, 0.0022, 0.0005), (0, 0.0022)], (-0.1125 + sx * 0.0042, y, 0), (sx, 0, 0), 24, 2), brass())
    p.add(cyl(0.0022, 0.080, (-0.1165, RAIL, 0), (1, 0, 0), 0.0004, 16), steel())
    number(p, 9, (-0.070, 0.0066, 0.0340), w=0.026, h=0.0070)
    # slide with its two links, in the position "cocked"
    xs = slide(16.0)
    p.add(lathe([(0, -0.0062), (0.0050, -0.0062, 0.0004), (0.0050, -0.0040, 0.0004), (0.0040, -0.0034), (0.0040, 0.0034), (0.0050, 0.0040, 0.0004), (0.0050, 0.0062, 0.0004), (0, 0.0062)], (xs, RAIL, 0), (1, 0, 0), 28), brass(), "schieber")
    p.add(cyl(0.0019, 0.0090, (xs, RAIL + 0.002, 0), (0, 1, 0), 0.0004, 14), steel(), "schieber")
    p.pivot("schieber", (xs, RAIL, 0))
    for i, y in ((1, 0.0020), (2, 0.0040)):
        o = plate(fillet([(-0.0042, -0.0030, 0.0029), (LINK + 0.0038, -0.0030, 0.0029), (LINK + 0.0038, 0.0030, 0.0029), (-0.0042, 0.0030, 0.0029)], 6, True), 0.0016, (0, y - 0.0005, 0), "xz", 0.0004)
        p.add(place(o, (xs, RAIL + 0.0025, 0)), blued(), f"lenker{i}")
        p.pivot(f"lenker{i}", (xs, RAIL + 0.0025, 0))
    # the shears themselves, closed around the pivot; then turned open
    ground = steel(brushed=0.000025)
    for side, n in ((-1, "klinge1"), (1, "klinge2")):
        M = matrix((0, Y, 0), ("y", side * 16))
        p.add(place(blade(side), M), ground, n, 30)
        for o in bow(side):
            p.add(place(o, M), japan(), n, 50)
        # pin for the link hangs below the handle
        z = JOINT[1] * -side
        p.add(place(cyl(0.0019, 0.0125, (JOINT[0], -0.0095, z), (0, 1, 0), 0.0004, 14), M), brass(), n)
        p.add(place(lathe([(0, 0), (0.0036, 0), (0.0036, 0.0010, 0.0003), (0, 0.0014)], (JOINT[0], 0.0050, z), seg=16, fil=2), M), brass(), n)
        p.pivot(n, (0, Y, 0))
    t = text("A. ZWIRBEL", 0.0062, (0.052, Y + 0.0039, 0), "xz", 0.00012, res=2, density=1.6)
    p.add(place(thin(t, Y), matrix((0, Y, 0), ("y", 16)) @ matrix((0, -Y, -0.0045))), engraved(), "klinge2")
    strike_plate(p, -0.15, 0.024)
    p.finish()


def slide(deg_):
    """x of the slide for an opening angle of each blade."""
    a = math.radians(deg_)
    hx = JOINT[0] * math.cos(a) - JOINT[1] * math.sin(a)
    hz = -JOINT[0] * math.sin(a) - JOINT[1] * math.cos(a)
    return hx - math.sqrt(LINK ** 2 - hz ** 2)


if __name__ == "__main__":
    main({"schere": schere}, {"schere": show("schere", ((25, 50), (-50, 70)))})
