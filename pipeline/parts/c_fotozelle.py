"""
Fotozelle: selenium cell in a bakelite housing. Window towards −X; the meter on the side shows how much light arrives.
Enamel medallions on both flanks and on the roof tell from every side which case switches: bright with a sun, or dark with a moon.
"""
from c_kit import *

Y = 0.095


def meter():
    n = 600 * 3
    im, d = canvas(600, (236, 225, 200))
    c, ink = n / 2, (34, 26, 22)
    cy = n * 0.70
    at = lambda deg, r: (c + math.cos(math.radians(deg)) * r * n, cy - math.sin(math.radians(deg)) * r * n)
    for k in range(60):                                             # wedge from dark to bright
        a0, a1 = 140 - k * 100 / 60, 140 - (k + 1) * 100 / 60
        t = k / 59
        col = tuple(int(x * (1 - t) + y * t) for x, y in zip((40, 34, 40), (214, 150, 40)))
        r0, r1 = 0.44, 0.45 + 0.055 * t
        d.polygon([at(a0, r0), at(a0, r1), at(a1, r1), at(a1, r0)], fill=col)
    for k in range(11):
        a = 140 - k * 10
        d.line([at(a, 0.42), at(a, 0.35 if k % 5 == 0 else 0.385)], fill=ink, width=int(n * (0.010 if k % 5 == 0 else 0.005)))
    d.text((c, n * 0.80), "LICHT", font=font(n * 0.105), fill=ink, anchor="mm")
    return save_print(im, "lichtmesser")


def medal(moon):
    """Two signs that differ in brightness, colour and shape: from across the table only the first is left."""
    n = 512 * 3
    im, d = canvas(512, (20, 30, 74) if moon else (226, 202, 140))
    c = n / 2
    at = lambda deg, r, o=(0, 0): (c + o[0] * n + math.cos(math.radians(deg)) * r * n, c + o[1] * n - math.sin(math.radians(deg)) * r * n)
    disc = lambda r, col, o=(0, 0): d.ellipse([c + (o[0] - r) * n, c + (o[1] - r) * n, c + (o[0] + r) * n, c + (o[1] + r) * n], fill=col)
    if moon:
        disc(0.385, (255, 238, 178), (-0.005, 0))
        disc(0.315, (20, 30, 74), (0.135, -0.06))
        for r, o in ((0.105, (0.105, -0.115)), (0.070, (0.235, 0.075))):      # no five-pointed star: that would be a flag
            d.polygon([at(45 * k, r if k % 2 == 0 else r * 0.34, o) for k in range(8)], fill=(255, 238, 178))
    else:
        for grow, col in ((0.034, (48, 18, 4)), (0, (214, 142, 0))):
            for k in range(8):
                a = 45 * k
                d.polygon([at(a - 18.5, 0.255 - grow), at(a, 0.452 + grow * 1.6), at(a + 18.5, 0.255 - grow)] if not grow else
                          [at(a - 23, 0.250), at(a, 0.452 + grow * 1.6), at(a + 23, 0.250)], fill=col)
        disc(0.246, (48, 18, 4))
        disc(0.208, (214, 142, 0))
    return save_print(im, "mond" if moon else "sonne")


def medallion(p, at, direction, u, v, R=0.0225):
    """Bezel on the housing, and the two enamel discs of which the view keeps one."""
    p.add(lathe([(R - 0.0032, 0.0006), (R - 0.0002, -0.0012), (R, 0.0010, 0.0006), (R - 0.0012, 0.0021, 0.0007), (R - 0.0024, 0.0017, 0.0004), (R - 0.0032, 0.0006)], at, direction, 64, 3), brass_bright(), sharp=35)
    base = Vector(at) + Vector(direction) * 0.0001
    for node, moon in (("symbol_licht", False), ("symbol_schatten", True)):
        o = cyl(R - 0.0022, 0.0011, tuple(base), direction, 0.0002, 56)
        p.add(print_uv(o, at, u, v, 2 * R - 0.0044, 2 * R - 0.0044), printed("emaille_mond" if moon else "emaille_sonne", medal(moon), 0.2, 0.3), node, 1.7)
        p.pivot(node, (0.0010, 0.1095, 0))


@cached
def selenium():
    s = Sh("selen")
    n = s.noise(0.02, 3, seed=3)
    col = s.mix((0.030, 0.018, 0.060), (0.012, 0.050, 0.070), s.ramp(n, 0.35, 0.65))
    grain = s.noise(0.0008, 2)
    return s.out(col, s.add(0.22, s.mul(grain, 0.12)), 0.75, s.bump(grain, 0.00002))


def build():
    p = Part("fotozelle", 1536, 1024)
    # foot
    p.add(loft([at_y(rrect(a, b, r, 6), y) for y, a, b, r in ((0.0022, 0.0580, 0.1180, 0.006), (0.0032, 0.0600, 0.1200, 0.007), (0.0090, 0.0600, 0.1200, 0.007), (0.0115, 0.0560, 0.1160, 0.006))]), brass(), sharp=35)
    feet(p, [(x, z) for x in (-0.020, 0.020) for z in (-0.050, 0.050)], 0.006, 0.0028)
    # housing, tapered shoulders like a radio of the thirties
    p.add(loft([at_y(rrect(a, b, r, 7, cx), y) for y, a, b, r, cx in ((0.0110, 0.0530, 0.1130, 0.007, 0.0010), (0.0160, 0.0530, 0.1130, 0.007, 0.0010), (0.0185, 0.0505, 0.1105, 0.007, 0.0015), (0.0440, 0.0505, 0.1105, 0.007, 0.0015), (0.0465, 0.0530, 0.1145, 0.0055, 0.0010),
                                                                     (0.1395, 0.0530, 0.1145, 0.0055, 0.0010), (0.1445, 0.0518, 0.1132, 0.0065, 0.0010), (0.1474, 0.0490, 0.1100, 0.008, 0.0010), (0.1484, 0.0450, 0.1050, 0.009, 0.0010))]), bakelite(), sharp=38)
    for z in (-0.0430, -0.0350, 0.0350, 0.0430):                    # vents on the shoulder
        p.add(box((0.0280, 0.0014, 0.0030), (0.0010, 0.1481, z), 0.0006, 2), blued())
    # window
    q, w = 0.0350, 0.0550
    p.add(place(plate(rrect(2 * w + 0.0040, 2 * q + 0.0040, 0.006, 6), 0.0042, plane="zy", bevel=0.0012, holes=[rrect(2 * w - 0.0060, 2 * q - 0.0060, 0.0035, 6)], res=3), (-0.0278, Y, 0)), brass_bright(), sharp=40)
    p.add(place(plate(rrect(2 * w - 0.0040, 2 * q - 0.0040, 0.0035, 5), 0.0010, plane="zy", bevel=0.0001), (-0.0264, Y, 0)), selenium())
    for k in range(-7, 8):                                          # comb electrodes, interleaved
        s = 1 if k % 2 else -1
        p.add(box((0.0004, 0.0007, 0.0930), (-0.0270, Y + k * 0.0040, s * 0.0030), 0), brass_bright(), None, 0.8)
    for s in (-1, 1):
        p.add(box((0.0005, 0.0600, 0.0014), (-0.0270, Y, s * 0.0490), 0), brass_bright(), None, 0.8)
    for a in (-1, 1):
        for b in (-1, 1):
            p.add(screw((-0.0298, Y + a * 0.0338, b * 0.0538), (-1, 0, 0), 0.0021, 0.0008), steel())
    # sun or moon, to be seen from every side
    medallion(p, (0.0010, 0.1095, 0.0571), (0, 0, 1), (1, 0, 0), (0, 1, 0))
    medallion(p, (0.0010, 0.1095, -0.0571), (0, 0, -1), (-1, 0, 0), (0, 1, 0))
    medallion(p, (0.0010, 0.1483, 0), (0, 1, 0), (1, 0, 0), (0, 0, -1), 0.0218)
    # meter below the medallion on the front (+Z), and the pilot lamp
    G, m = (0.0010, 0.0655, 0.0570), 0.72
    p.add(lathe([(0.0170 * m, 0.0012), (0.0205 * m, -0.0010), (0.0205 * m, 0.0020, 0.0007), (0.0186 * m, 0.0030, 0.0007), (0.0172 * m, 0.0026, 0.0004), (0.0170 * m, 0.0012)], G, (0, 0, 1), 56, 3), brass_bright(), sharp=35)
    o = cyl(0.0174 * m, 0.0010, (G[0], G[1], G[2] + 0.0002), (0, 0, 1), 0, 44)
    p.add(print_uv(o, G, (1, 0, 0), (0, 1, 0), 0.0350 * m, 0.0350 * m), printed("messer", meter(), 0.35), None, 2.0)
    N = "nadel"
    pv = (G[0], G[1] - 0.0070 * m, G[2] + 0.0018)
    p.add(plate([(-0.0006, -0.0024), (0.0006, -0.0024), (0.00022, 0.0160 * m), (-0.00022, 0.0160 * m)], 0.0004, pv, "xy", 0.0001), red(chips=0), N, 2.0)
    p.add(cyl(0.0015, 0.0009, (pv[0], pv[1], pv[2] - 0.0003), (0, 0, 1), 0.0003, 18), blued(), N)
    p.pivot(N, pv)
    jewel(p, (0.0015, 0.0310, 0.0565), (0, 0, 1), 0.0056)
    # back: louvres, plate, connection
    for k in range(6):
        p.add(box((0.0014, 0.0026, 0.0800), (0.0274, 0.0850 + k * 0.0080, 0), 0.0006, 2), bakelite())
    p.add(plate(rrect(0.0360, 0.0110, 0.002), 0.0010, (0.0276, 0.0620, 0), "zy", 0.0003), brass(), None, 1.3)
    p.add(text("SELEN · 6 V", 0.0052, (0.0282, 0.0620, 0), "zy", 0.0002), paint("gravur", (0.02, 0.012, 0.008)), None, 1.3)
    socket(p, (0.0262, 0.0300, 0), (1, 0, 0), 0.0050)
    p.apart = ("symbol_licht", "symbol_schatten", N)
    p.finish()


if __name__ == "__main__":
    hide = lambda node: lambda o: setattr(o[node], "hide_render", True)
    main(build, "fotozelle", views=((-42, 68), (18, 48)), glow=2, pose=hide("symbol_schatten"))
    if "build" not in sys.argv:
        preview("fotozelle", views=((-42, 68), (18, 48)), glow=2, pose=hide("symbol_licht"), tag="_mond")
