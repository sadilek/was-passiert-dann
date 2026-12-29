"""
Hörrohr: a brass ear trumpet on a contact box. It opens towards −X, where the chain comes from. The trumpet (node
`trichter`) pricks up and trembles, the needle (`nadel`) shows the noise. One of the enamel signs `weite_1..3` is shown:
the more waves, the farther it hears.
"""
from c_kit import *

CX, CY, BALL = 0.028, 0.0840, 0.1085           # sound box and the ball joint above it
AX = Vector((-0.70, 0.714, 0)).normalized()
NECK, LEN = Vector((0.0205, 0.1300, 0)), 0.0780


def dial():
    n = 640 * 3
    im, d = canvas(640, (240, 231, 208))
    ink, red_ = (34, 26, 22), (164, 40, 30)
    c, cy = n / 2, n * 0.66
    at = lambda deg, r: (c + math.cos(math.radians(deg)) * r * n, cy - math.sin(math.radians(deg)) * r * n)
    a = lambda t: 148 - 116 * t                                     # 0 silence … 1 noise
    ts = np.linspace(0, 1, 60)
    d.line([at(a(t), 0.385) for t in ts], fill=ink, width=int(n * 0.010), joint="curve")
    hot = [t for t in np.linspace(0.62, 1, 30)]
    d.polygon([at(a(t), 0.385) for t in hot] + [at(a(t), 0.445) for t in hot[::-1]], fill=red_)
    for k in range(11):
        big = k % 5 == 0
        d.line([at(a(k / 10), 0.385), at(a(k / 10), 0.445 if big else 0.42)], fill=ink, width=int(n * (0.018 if big else 0.011)))
    f = font(n * 0.092)
    d.text((n * 0.250, n * 0.765), "RUHE", font=f, fill=ink, anchor="mm")
    d.text((n * 0.752, n * 0.765), "KRACH", font=f, fill=red_, anchor="mm")
    return save_print(im, "krachmesser")


def sign(p, waves, node):
    """Enamel sign with an ear and the waves it catches."""
    x, y, z = 0.0225, 0.0320, 0.0402
    p.add(plate(rrect(0.0450, 0.0350, 0.006, 6), 0.0014, (x, y, z), "xy", 0.0005), petrol(chips=0, dirt=0.25), node, 1.5)
    p.add(tube([(x + a, y + b, z + 0.0014) for a, b in rrect(0.0420, 0.0320, 0.0046, 6)], 0.00045, 5, closed=True), cream(chips=0), node, 0.8)
    h, ex = 0.0232, x + 0.0095
    outer = [(-0.30, 0.16), (-0.27, 0.38), (-0.10, 0.52), (0.10, 0.53), (0.29, 0.41), (0.36, 0.15), (0.26, -0.12), (0.12, -0.27), (0.05, -0.43), (-0.08, -0.55), (-0.24, -0.53), (-0.32, -0.42)]
    inner = [(-0.11, 0.13), (-0.07, 0.29), (0.05, 0.33), (0.15, 0.23), (0.14, 0.07), (0.05, -0.03), (-0.03, -0.12)]
    for pts, r in ((outer, 0.00115), (inner, 0.00095)):
        q = spline([(ex + a * h, y + b * h, z + 0.0016) for a, b in pts], 40)
        p.add(tube(q, r, 8), cream(chips=0), node, 1.2)
    for k in range(waves):
        r = 0.0125 + 0.0050 * k
        q = [(ex + 0.0005 - r * math.cos(t), y + 0.0010 + r * math.sin(t), z + 0.0015) for t in np.radians(np.linspace(-38, 38, 16))]
        p.add(tube(q, 0.00085, 8), mustard(chips=0), node, 1.2)


def trumpet(p):
    N = "trichter"
    q = Vector((0, 1, 0)).rotation_difference(AX).to_matrix().to_4x4()
    m = Matrix.Translation(NECK) @ q
    r = lambda t: 0.0068 + 0.0125 * t + 0.0262 * t ** 3.6
    ts = np.r_[np.linspace(0, 0.6, 9), np.linspace(0.66, 1, 12)]
    # outside: polished brass with three turned beads; inside: dull gold that darkens towards the throat
    out = [(r(t), LEN * t) for t in ts]
    o = lathe(out, seg=88, fil=0, smooth_uv=True)
    o.data.transform(m)
    p.add(o, brass_bright(), N, 1.0, 70)
    gold = metal("gold_innen", (0.86, 0.58, 0.20), 0.24, edge=1.1, tarnish=0.35, dark=(0.10, 0.045, 0.012), dull=0.18, grime=1.2)
    o = lathe([(r(t) - 0.0010, LEN * t) for t in ts[::-1]], seg=88, fil=0, smooth_uv=True)
    o.data.transform(m)
    p.add(o, gold, N, 1.0, 70)
    o = lathe([(0, LEN * 0.10), (r(0.10), LEN * 0.10)], seg=32, fil=0)
    o.data.transform(m)
    p.add(o, black(chips=0), N, 0.4)
    o = ring(r(1) - 0.0004, 0.0017, (0, LEN, 0), seg=88, sides=10)
    o.data.transform(m)
    p.add(o, brass_bright(), N, 0.9, 80)
    for t, w in ((0.05, 0.0016), (0.36, 0.0012), (0.42, 0.0012)):
        o = ring(r(t) + 0.0002, w, (0, LEN * t, 0), seg=48, sides=8)
        o.data.transform(m)
        p.add(o, brass(), N, 0.8, 80)
    # a leather sleeve to hold it by
    o = lathe([(r(0.09), LEN * 0.09), (r(0.09) + 0.0012, LEN * 0.10, 0.0004), (r(0.31) + 0.0012, LEN * 0.31, 0.0004), (r(0.31), LEN * 0.32)], seg=48, fil=2)
    o.data.transform(m)
    p.add(o, petrol(chips=0.5), N, 1.0, 40)
    # neck from the ball into the throat
    path = spline([(CX, BALL, 0), (CX - 0.0002, BALL + 0.0085, 0), (CX - 0.0024, BALL + 0.0160, 0), tuple(NECK), tuple(NECK + AX * 0.006)], 26)
    p.add(tube(path, np.linspace(0.0050, 0.0066, len(path)), 24), brass_bright(), N, 0.9, 80)
    p.add(lathe([(0, -0.0082), (0.0040, -0.0075, 0.002), (0.0078, -0.0030, 0.004), (0.0080, 0.0020, 0.004), (0.0052, 0.0068, 0.001), (0.0052, 0.0084)], (CX, BALL, 0), seg=40, fil=5), nickel(), N, 0.9, 60)
    p.pivot(N, (CX, BALL, 0))


def build():
    p = Part("hoerrohr", 1536, 1024)
    p.cull = True
    signs = ("weite_1", "weite_2", "weite_3")
    p.apart = signs + ("nadel",)
    w = wood(size=0.30)
    # ---- contact box
    p.add(loft([at_y(rrect(2 * a, 2 * b, r, 5), y) for y, a, b, r in ((0.0026, 0.0485, 0.0385, 0.004), (0.0036, 0.0500, 0.0400, 0.005), (0.0080, 0.0500, 0.0400, 0.005), (0.0100, 0.0485, 0.0385, 0.004), (0.0112, 0.0482, 0.0382, 0.004))], caps=False), brass(), sharp=35)
    p.add(loft([at_y(rrect(0.0962, 0.0762, 0.004, 4), y) for y in (0.0100, 0.0540)], caps=False), w, None, 1.0)
    p.add(loft([at_y(rrect(2 * a, 2 * b, r, 5), y) for y, a, b, r in ((0.0530, 0.0482, 0.0382, 0.004), (0.0540, 0.0495, 0.0395, 0.005), (0.0580, 0.0500, 0.0400, 0.005), (0.0594, 0.0490, 0.0390, 0.005), (0.0600, 0.0465, 0.0365, 0.004))]), w, None, 1.0, 32)
    p.add(tube(at_y(rrect(0.0966, 0.0766, 0.004, 4), 0.0536), 0.0007, 6, closed=True), brass_bright(), None, 0.7)
    feet(p, [(x, z) for x in (-0.040, 0.040) for z in (-0.030, 0.030)], 0.006, 0.0030)
    # ---- meter at the front, left
    G = (-0.0255, 0.0320, 0.0382)
    p.add(lathe([(0.0180, 0.0012), (0.0205, -0.0010), (0.0205, 0.0026, 0.0010), (0.0192, 0.0040, 0.0010), (0.0180, 0.0034, 0.0005), (0.0180, 0.0012)], G, (0, 0, 1), 60, 3), brass_bright(), sharp=35)
    o = cyl(0.0182, 0.0010, (G[0], G[1], G[2] + 0.0002), (0, 0, 1), 0, 48)
    p.add(print_uv(o, G, (1, 0, 0), (0, 1, 0), 0.0366, 0.0366), printed("messer", dial(), 0.35), None, 2.0)
    N = "nadel"
    pv = (G[0], G[1] - 0.16 * 0.0366, G[2] + 0.0022)
    needle = plate([(-0.0008, -0.0042), (0.0008, -0.0042), (0.00028, 0.0150), (-0.00028, 0.0150)], 0.0004, plane="xy", bevel=0.0001)
    p.add(place(needle, pv, ("z", 58)), blued(), N, 2.0)            # at rest it points to silence
    p.add(cyl(0.0022, 0.0012, (pv[0], pv[1], pv[2] - 0.0005), (0, 0, 1), 0.0003, 20), brass_bright(), N, 1.4)
    p.pivot(N, pv)
    for k, n in enumerate(signs):
        sign(p, k + 1, n)
        p.pivot(n, (0.0225, 0.0320, 0.0402))
    # ---- lamp on the lid, plate at the back, cable
    jewel(p, (-0.0300, 0.0602, 0.0150), (0, 1, 0), 0.0068)
    p.add(plate(rrect(0.0600, 0.0150, 0.003), 0.0010, (0, 0.0340, -0.0384), "xy", 0.0003), brass_bright(), None, 1.3)
    t = place(text("RUHE BITTE", 0.0078, (0, 0, 0), "xy", 0.0002, spacing=1.08), (0, 0.0340, -0.0390), ("y", 180))
    p.add(t, paint("gravur", (0.02, 0.012, 0.008)), None, 1.3)
    for x in (-0.0265, 0.0265):
        p.add(screw((x, 0.0340, -0.0389), (0, 0, -1), 0.0017, 0.0007), steel())
    socket(p, (0.0480, 0.0200, 0), (1, 0, 0), 0.0050)
    # ---- sound box with its membrane, like the reproducer of a gramophone
    p.add(lathe([(0.0155, 0.0600), (0.0155, 0.0618, 0.0006), (0.0090, 0.0640, 0.002), (0.0072, 0.0670, 0.002), (0.0072, 0.0700)], (CX, 0, 0), seg=44), brass(), sharp=30)
    for s in (-1, 1):
        prof = [(0, 0), (0.0195, 0, 0), (0.0195, 0.0062, 0.0010), (0.0180, 0.0085, 0.0015), (0.0142, 0.0085, 0.0008), (0.0130, 0.0062, 0.0004)]
        p.add(lathe(prof, (CX, CY, 0), (0, 0, s), 60, 4), nickel(), None, 1.0, 40)
        p.add(cyl(0.0136, 0.0008, (CX, CY, s * 0.0058), (0, 0, s), 0, 44), raw("membran", (0.72, 0.62, 0.44), 0.42), None, 0.8)
        for r in (0.0110, 0.0085, 0.0060):
            p.add(ring(r, 0.0004, (CX, CY, s * 0.0066), (0, 0, 1), 44, 6), raw("membran", (0.72, 0.62, 0.44), 0.42), None, 0.6, 80)
        p.add(lathe([(0, 0), (0.0036, 0, 0.0004), (0.0030, 0.0014, 0.0005), (0, 0.0020)], (CX, CY, s * 0.0064), (0, 0, s), 20, 3), brass_bright())
        for k in range(6):
            a = math.radians(60 * k + 30)
            p.add(screw((CX + 0.0162 * math.cos(a), CY + 0.0162 * math.sin(a), s * 0.0083), (0, 0, s), 0.0013, 0.0006), steel(), None, 0.8)
    p.add(tube([(CX + 0.0200 * math.cos(t), CY + 0.0200 * math.sin(t), 0) for t in np.linspace(0, 2 * math.pi, 60, endpoint=False)], 0.0011, 8, closed=True), brass(), None, 0.6)
    p.add(lathe([(0.0074, CY + 0.0180), (0.0074, BALL - 0.0062, 0.0008), (0.0092, BALL - 0.0058, 0.0006), (0.0092, BALL - 0.0030, 0.0006), (0.0076, BALL - 0.0028)], (CX, 0, 0), seg=36), brass(), sharp=30)
    trumpet(p)
    p.finish()


def pose(o):
    o["weite_1"].hide_render = o["weite_3"].hide_render = True


if __name__ == "__main__":
    main(build, "hoerrohr", views=((-32, 64), (150, 62)), glow=1.5, pose=pose)
