"""Wecker: twin-bell alarm clock. The dial counts seconds from 0 to 9, the hand shows how many are left."""
from c_kit import *

C = (0, 0.08, 0)
INK, ROT, PAPIER = (34, 26, 22), (142, 42, 34), (236, 225, 200)


def dial():
    n = 900 * 3
    im, d = canvas(900, PAPIER)
    c = n / 2
    f = font(n * 0.125)

    def at(sec, r):
        a = 2 * math.pi * sec / 10
        return c + math.sin(a) * r * c, c - math.cos(a) * r * c
    d.ellipse([c * 0.02, c * 0.02, n - c * 0.02, n - c * 0.02], fill=PAPIER)
    # red sector for the last second
    d.pieslice([c * 0.06, c * 0.06, n - c * 0.06, n - c * 0.06], -90, -54, fill=ROT)
    d.ellipse([c * 0.115, c * 0.115, n - c * 0.115, n - c * 0.115], fill=PAPIER)
    for r in (0.945, 0.885):
        d.ellipse([c - r * c, c - r * c, c + r * c, c + r * c], outline=INK, width=int(n * 0.0025))
    for k in range(50):
        big = k % 5 == 0
        w = n * (0.0085 if big else 0.0035)
        d.line([at(k / 5, 0.945), at(k / 5, 0.80 if big else 0.885)], fill=INK, width=int(w))
    for k in range(10):
        x, y = at(k, 0.645)
        d.text((x, y), str(k), font=f, fill=ROT if k == 0 else INK, anchor="mm")
    d.text((c, c * 0.715), "MORGENROT", font=font(n * 0.036), fill=INK, anchor="mm")
    d.text((c, c * 1.30), "Sekunden", font=font(n * 0.038), fill=ROT, anchor="mm")
    return save_print(im, "zifferblatt")


def bell(x):
    s = 1 if x > 0 else -1
    R, H = 0.0244, 0.0205
    t = np.linspace(0, math.pi / 2, 10)
    prof = [((R - 0.0014) * math.cos(a), (H - 0.0014) * math.sin(a)) for a in t[::-1]] + [(R + 0.0008, -0.0006), (R + 0.0010, 0.0010)] + [(R * math.cos(a), H * math.sin(a)) for a in t[1:]]
    prof[0], prof[-1] = (0, H - 0.0014), (0, H)
    at = (x, 0.1475, 0)
    d = (s * 0.36, 1, 0)
    up = Vector(d).normalized()
    top = Vector(at) + up * (H - 0.0004)
    return [(lathe(prof, at, d, 56, 0), brass_bright(), 60),
            (cyl(0.0024, 0.026, tuple(Vector(at) - up * 0.013), d, 0.0004, 16), steel(), 35),
            (lathe([(0, 0), (0.0054, 0), (0.0054, 0.0022, 0.0006), (0.0030, 0.0030), (0.0030, 0.0040, 0.0004), (0, 0.0056)], tuple(top), d, 20), brass(), 25)]


def build():
    p = Part("wecker", 2048, 1024)
    p.apart = ("zeiger",)                                           # its shadow must not be baked into the dial
    # case
    prof = [(0, -0.0335), (0.050, -0.0335, 0.004), (0.0655, -0.0325, 0.006), (0.0692, -0.0270, 0.006), (0.0696, 0, 0.1), (0.0692, 0.0270, 0.002), (0.060, 0.0275), (0, 0.0275)]
    p.add(lathe(prof, C, (0, 0, 1), 88, 5), red(chips=1.5, edge_d=0.004), None, 0.9)
    for z, r in ((-0.0265, 0.0692), (0.0205, 0.0697)):
        p.add(ring(r, 0.0010, (0, C[1], z), (0, 0, 1), 88, 8), brass_bright(), None, 0.8)
    p.add(lathe([(0.0602, 0.0262), (0.0702, 0.0262, 0.001), (0.0706, 0.0300, 0.003), (0.0672, 0.0362, 0.003), (0.0630, 0.0366, 0.0015), (0.0606, 0.0335, 0.001), (0.0600, 0.0275)], C, (0, 0, 1), 96, 5), brass_bright(), sharp=40)
    # dial
    z = 0.0277
    d = lathe([(0, 0), (0.0606, 0), (0.0606, 0.0003), (0, 0.0003)], (0, C[1], z), (0, 0, 1), 72, 0)
    p.add(print_uv(d, (0, C[1], 0), (1, 0, 0), (0, 1, 0), 0.1212, 0.1212), printed("zifferblatt", dial(), 0.38), None, 1.7)
    # domed glass
    gl = raw("glas", (1, 1, 1), 0.02, transmission=1.0, ior=1.45)
    gl["hohl"] = 1
    R = 0.0618
    p.add(lathe([(R, 0.0338)] + [(R * math.cos(t), 0.0338 + 0.0030 * math.sin(t)) for t in np.linspace(0.12, math.pi / 2, 9)[:-1]] + [(0, 0.0368)], C, (0, 0, 1), 64, 0), gl, sharp=80)
    # legs, cross bars, lamps
    for s in (-1, 1):
        leg = lathe([(0, 0), (0.0050, 0.0002, 0.001), (0.0072, 0.0042, 0.003), (0.0060, 0.0088, 0.002), (0.0040, 0.0105, 0.001), (0.0046, 0.0150, 0.002), (0.0070, 0.0270, 0.004), (0, 0.0290)], (s * 0.0425, 0, 0), (-s * 0.16, 1, 0), 24, 4)
        p.add(leg, brass())
        for o, m, sh in bell(s * 0.0320):
            p.add(o, m, None, 1.0, sh)
    for zz in (0.0215, -0.0215):
        p.add(box((0.0640, 0.0150, 0.0030), (0, 0.0128, zz), 0.0012, 3), blued())
        for s in (-1, 1):
            p.add(box((0.0060, 0.0080, 0.0180), (s * 0.0380, 0.0140, zz * 0.52), 0.0012, 2), blued(), None, 0.6)
    ink = paint("messingfarbe", (0.75, 0.52, 0.22), 0.35)
    jewel(p, (-0.0200, 0.0128, 0.0230), (0, 0, 1), 0.0046)
    jewel(p, (0.0200, 0.0128, 0.0230), (0, 0, 1), 0.0046, glas=kanal_glas_aus())
    p.add(plate([(-0.0060, -0.0009), (0.0015, -0.0009), (0.0015, -0.0032), (0.0068, 0), (0.0015, 0.0032), (0.0015, 0.0009), (-0.0060, 0.0009)], 0.0004, (0, 0.0128, 0.0231), "xy", 0.0001), ink, None, 1.5)
    for s in (-1, 1):
        socket(p, (s * 0.0200, 0.0110, -0.0228), (0, 0, -1), 0.0040, mat=bakelite())
    # carrying ring and hammer slot
    pts = spline([(-0.0050, 0.1480, -0.0130), (-0.0130, 0.1585, -0.0130), (-0.0165, 0.1700, -0.0130), (-0.0110, 0.1810, -0.0130), (0, 0.1845, -0.0130), (0.0110, 0.1810, -0.0130), (0.0165, 0.1700, -0.0130), (0.0130, 0.1585, -0.0130), (0.0050, 0.1480, -0.0130)], 56)
    p.add(tube(pts, 0.0017, 10), brass_bright(), sharp=70)
    p.add(box((0.0200, 0.0050, 0.0080), (0, 0.1498, -0.0130), 0.0014, 3), brass())
    p.add(box((0.0200, 0.0024, 0.0080), (0, 0.1500, 0.0040), 0.0008), blued())
    # back: winding keys and lettering
    zb = -0.0335
    p.add(lathe([(0, 0), (0.0480, 0), (0.0480, 0.0010, 0.0005), (0, 0.0010)], (0, C[1], zb + 0.0002), (0, 0, -1), 64), nickel(), None, 0.8)
    for x, y in ((-0.022, 0.092), (0.022, 0.092)):
        p.add(lathe([(0, 0), (0.0060, 0), (0.0060, 0.0014, 0.0005), (0.0024, 0.0020), (0.0024, 0.0050), (0, 0.0050)], (x, y, zb - 0.0006), (0, 0, -1), 20), brass())
        wing = fillet([(0.0040, -0.0018, 0.001), (0.0040, 0.0018, 0.001), (0.0060, 0.0095, 0.004), (0.0120, 0.0100, 0.004), (0.0130, 0.0030, 0.003), (0.0095, 0, 0.002), (0.0130, -0.0030, 0.003), (0.0120, -0.0100, 0.004), (0.0060, -0.0095, 0.004)], 5, True)
        p.add(plate(wing, 0.0017, (x, y, zb), "zy", 0.0005, rot=("z", 35 if x > 0 else -20)), brass_bright())
    p.add(lathe([(0, 0), (0.0042, 0, 0.0005), (0.0042, 0.0050, 0.0010), (0, 0.0050)], (0, 0.062, zb - 0.0006), (0, 0, -1), 18), brass_bright())
    p.add(text("AUFZIEHEN", 0.0062, (0, 0.111, zb - 0.0010), "xy", 0.0002, rot=("y", 180)), paint("gravur", (0.02, 0.012, 0.008)))
    for k in range(5):
        p.add(box((0.0130 - abs(k - 2) * 0.0016, 0.0011, 0.0006), (0, 0.0440 + k * 0.0028, zb - 0.0010), 0.0002, 1), blued())

    Z = "zeiger"
    zz = 0.0302
    hand = fillet([(-0.0013, -0.0150, 0.0006), (0.0013, -0.0150, 0.0006), (0.0012, 0.0050), (0.0026, 0.0220, 0.004), (0.0012, 0.0330, 0.004), (0.0003, 0.0485), (-0.0003, 0.0485), (-0.0012, 0.0330, 0.004), (-0.0026, 0.0220, 0.004), (-0.0012, 0.0050)], 4, True)
    p.add(plate(hand, 0.0008, (0, C[1], zz), "xy", 0.0002), blued(), Z, 1.8)
    p.add(plate(circle(0.0042, 28, 0, -0.0165), 0.0008, (0, C[1], zz), "xy", 0.0002, [circle(0.0024, 20, 0, -0.0165)]), blued(), Z, 1.8)
    p.add(lathe([(0, -0.0024), (0.0046, -0.0024), (0.0046, 0.0008, 0.0005), (0.0020, 0.0016, 0.0004), (0, 0.0018)], (0, C[1], zz), (0, 0, 1), 24), brass_bright(), Z, 1.5)
    p.pivot(Z, (0, C[1], 0.03))

    K = "kloeppel"
    p.add(tube([(0, 0.1480, 0.0040), (0, 0.1580, 0.0040), (0, 0.1660, 0.0040)], 0.0011, 8), steel(), K)
    p.add(lathe([(0, -0.0066), (0.0034, -0.0066, 0.0012), (0.0046, -0.0030, 0.002), (0.0046, 0.0030, 0.002), (0.0034, 0.0066, 0.0012), (0, 0.0066)], (0, 0.1665, 0.0040), (1, 0, 0), 24), steel(), K)
    p.pivot(K, (0, 0.1480, 0.0040))
    p.finish()


def pose(o):
    o["zeiger"].rotation_mode = "XYZ"
    o["zeiger"].rotation_euler.y = math.radians(105)


if __name__ == "__main__":
    main(build, "wecker", views=((22, 74), (155, 65)), glow=1.5, pose=pose)
