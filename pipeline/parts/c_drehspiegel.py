"""
Drehspiegel: a mirror on a clockwork drum, after the heliostats of the 19th century. Red all round means: knock here.
The cream turntable with the arrows and the mirror (node `spiegel`) turn, the drum with the four marks stands still.
"""
from c_kit import *

R, H = 0.1, 0.075
Y0, Y1, W = 0.084, 0.166, 0.075
INK, ROT, PAPIER = (34, 26, 22), (150, 38, 30), (238, 228, 204)


def face():
    """Seen from above, +X to the right. Arrows against the clock, one on each side of the mirror."""
    n = 1024 * 3
    im, d = canvas(1024, PAPIER)
    c, m = n / 2, n / 0.166                                         # pixels per metre
    at = lambda a, r: (c + math.cos(math.radians(a)) * r * m, c - math.sin(math.radians(a)) * r * m)
    for r in (0.0812, 0.0728):
        d.ellipse([c - r * m, c - r * m, c + r * m, c + r * m], outline=INK, width=int(0.0005 * m))
    for k in range(72):
        big, mid = k % 18 == 0, k % 9 == 0
        d.line([at(5 * k, 0.0812), at(5 * k, 0.0728 if big else 0.0750 if mid else 0.0775)], fill=ROT if big else INK, width=int((0.0016 if big else 0.0009 if mid else 0.0005) * m))
    for base in (0, 180):
        r, w, a0, a1, a2 = 0.0555, 0.0052, -62, 34, 64
        band = [at(base + a, r + w) for a in np.linspace(a0, a1, 40)]
        head = [at(base + a1, r + 0.0125), at(base + a2, r - 0.0005), at(base + a1, r - 0.0125)]
        d.polygon(band + head + [at(base + a, r - w) for a in np.linspace(a1, a0, 40)], fill=ROT)
        q = [at(base + a0 - 5, r + s * w) for s in (-1, 1)] + [at(base + a0 - 9, r + s * w) for s in (1, -1)]
        d.polygon(q, fill=ROT)
    return save_print(im, "drehteller")


def build():
    p = Part("drehspiegel", 1536, 1024)
    p.cull = True
    S = "spiegel"
    p.apart = (S,)
    # ---- drum
    p.add(lathe([(0.060, 0.0024), (0.0965, 0.0024, 0.001), (0.0995, 0.0050, 0.002), (0.0995, 0.0120, 0.002), (0.0962, 0.0165, 0.003), (0.0962, 0.0200)], seg=112, fil=4), wood(), sharp=40)
    feet(p, [(0.086 * math.cos(a), 0.086 * math.sin(a)) for a in np.radians([45, 135, 225, 315])], 0.007, 0.0028)
    p.add(lathe([(0.0940, 0.0185), (0.0982, 0.0185, 0.0006), (0.0982, 0.0215, 0.0006), (0.0950, 0.0215)], seg=112, fil=2), brass_bright(), None, 0.8)
    p.add(lathe([(0.0950, 0.0218), (0.0988, 0.0218, 0.002), (0.1003, 0.0260, 0.004), (0.1003, 0.0505, 0.004), (0.0988, 0.0548, 0.002), (0.0950, 0.0548)], seg=112, fil=4), red(chips=1.2, edge_d=0.003), sharp=50)
    p.add(lathe([(0.0940, 0.0551), (0.0982, 0.0551, 0.0006), (0.0982, 0.0576, 0.0006), (0.0950, 0.0576)], seg=112, fil=2), brass_bright(), None, 0.8)
    p.add(lathe([(0.0962, 0.0570), (0.0962, 0.0690)], seg=112, fil=0), petrol(chips=0))
    # bezel with the four marks at which the mirror comes to rest
    p.add(lathe([(0.0962, 0.0680), (0.0992, 0.0684, 0.001), (0.1000, 0.0712, 0.002), (0.0985, 0.0752, 0.002), (0.0862, 0.0762, 0.0008), (0.0842, 0.0748, 0.0005), (0.0842, 0.0725), (0.060, 0.0725)], seg=112, fil=4), brass_bright(), None, 1.2, sharp=45)
    ink = paint("gravur", (0.02, 0.012, 0.008))
    for k in range(48):
        big, mid = k % 12 == 0, k % 6 == 0
        ln = 0.0085 if mid else 0.0045
        o = box((ln, 0.0003, 0.0005), (0.0865 + ln / 2, 0.0760, 0), 0, rot=("z", -4.6))
        if not big:
            p.add(place(o, rot=("y", 7.5 * k)), ink, None, 0.8)
        else:
            m = plate([(-0.0052, 0), (0.0040, 0.0040), (0.0040, -0.0040)], 0.0010, (0.0918, 0.0762, 0), "xz", 0.0003)
            p.add(place(m, rot=("y", 7.5 * k)), red(chips=0), None, 1.4)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        jewel(p, (0.0958 * math.cos(a), 0.0632, 0.0958 * math.sin(a)), (math.cos(a), 0, math.sin(a)), 0.0042)
    for k in range(4):
        for s in (-1, 1):
            a = math.radians(90 * k + s * 24)
            p.add(rivet((0.0962 * math.cos(a), 0.0632, 0.0962 * math.sin(a)), (math.cos(a), 0, math.sin(a)), 0.0020, 0.0010), brass_bright(), None, 0.8)
    # maker's plate, bent round the drum, at the front and at the back
    r0, r1 = 0.0958, 0.0970
    bent = lambda x, y, z: ((x - r1) + math.sqrt(max(0, r1 ** 2 - z ** 2)), y, z)
    arc = np.radians(np.linspace(-16.5, 16.5, 23))
    for turn in (0, 180):
        q = loft([[(r * math.cos(a), y, r * math.sin(a)) for r, y in ((r0, 0.0588), (r1 - 0.0002, 0.0588), (r1, 0.0591), (r1, 0.0673), (r1 - 0.0002, 0.0676), (r0, 0.0676))] for a in arc])
        p.add(place(q, rot=("y", turn)), brass_bright(), None, 1.5, 30)
        t = text("HELIOSTAT · PARIS", 0.0052, (r1, 0.0632, 0), "zy", 0.0003)
        p.add(place(warp(t, bent), rot=("y", turn)), ink, None, 1.6)
    socket(p, (-0.0982, 0.0092, 0), (-1, 0, 0), 0.0050)
    # ---- turntable
    p.add(lathe([(0, 0.0730), (0.0832, 0.0730), (0.0832, 0.0762, 0.0005), (0, 0.0762)], seg=96, fil=2), brass_bright(), S, 0.7)
    o = lathe([(0, 0.0763), (0.0822, 0.0763), (0.0822, 0.0768, 0.0002), (0, 0.0768)], seg=96, fil=1)
    p.add(print_uv(o, (0, 0, 0), (1, 0, 0), (0, 0, -1), 0.166, 0.166), printed("drehteller", face(), 0.3), S, 1.5)
    # ---- mirror
    top = fillet([(-0.0790, 0.0815, 0.002), (0.0790, 0.0815, 0.002), (0.0790, 0.1655, 0.005), (0.0460, 0.1692, 0.05), (0, 0.1705, 0.10), (-0.0460, 0.1692, 0.05), (-0.0790, 0.1655, 0.005)], 6, True)
    cy = (Y0 + Y1) / 2
    # A thin front with a hole, so that the big face behind the glass is dropped instead of filling the atlas.
    p.add(plate(top, 0.0070, (-0.0105, 0, 0), "zy", 0.0020, grain=2, res=4), wood(), S)
    p.add(plate(top, 0.0012, (-0.0066, 0, 0), "zy", 0.0004, holes=[rrect(2 * W - 0.0040, Y1 - Y0 - 0.0040, 0.003, 4, 0, cy)], grain=2, res=4), wood(), S)
    p.add(plate(rrect(2 * W + 0.0030, Y1 - Y0 + 0.0030, 0.003, 4, 0, cy), 0.0014, (-0.0055, 0, 0), "zy", 0.0004), brass(), S, 0.5)
    sp = raw("spiegel", (0.94, 0.95, 0.955), 0.015, metallic=1.0)
    f, d = 0.0052, 0.0010
    inner = [(0, cy + b, a) for a, b in rrect(2 * (W - f), Y1 - Y0 - 2 * f, 0.0004, 1)]
    outer = [(-d, cy + b, a) for a, b in rrect(2 * W, Y1 - Y0, 0.0012, 1)]
    back = [(-d - 0.0032, cy + b, a) for a, b in rrect(2 * W, Y1 - Y0, 0.0012, 1)]
    p.add(loft([back, outer, inner]), sp, S, sharp=3)
    for a, b, rot in ((-0.046, Y1, 0), (0.046, Y1, 0), (-0.046, Y0, 180), (0.046, Y0, 180), (-W, cy + 0.008, 90), (W, cy + 0.008, -90)):
        c = fillet([(-0.0050, 0.0028, 0.001), (-0.0050, -0.0020, 0.002), (-0.0028, -0.0052, 0.002), (0.0028, -0.0052, 0.002), (0.0050, -0.0020, 0.002), (0.0050, 0.0028, 0.001)], 4, True)
        q = place(plate(c, 0.0014, (0.0006, 0, 0), "zy", 0.0005), rot=("x", rot))
        p.add(place(q, (0, b, a)), brass_bright(), S, 1.2)
        q = place(box((0.0070, 0.0014, 0.0100), (-0.0028, 0.0023, 0), 0.0004), rot=("x", rot))
        p.add(place(q, (0, b, a)), brass_bright(), S)
    # clamp, braces and the knob at the back
    p.add(box((0.0220, 0.0075, 0.0600), (-0.0110, 0.0802, 0), 0.0016, 3), brass(), S)
    for z in (-0.022, 0.022):
        p.add(screw((-0.0060, 0.0840, z), (0, 1, 0), 0.0030), steel(), S)
        p.add(screw((0.0000, 0.0800, z), (1, 0, 0), 0.0026), steel(), S)
    for z in (-0.044, 0.044):
        br = plate(fillet([(-0.0135, 0.0765, 0.001), (-0.0360, 0.0765, 0.002), (-0.0180, 0.1150, 0.016), (-0.0150, 0.1400, 0.002), (-0.0135, 0.1400, 0.001)][::-1], 6, True), 0.0036, (0, 0, z), "xy", 0.0009)
        p.add(br, brass(), S)
        p.add(rivet((-0.0140, 0.1470, z), (-1, 0, 0), 0.0034, 0.0016), brass(), S)
    p.add(lathe([(0, 0), (0.0130, 0), (0.0130, 0.0014, 0.0005), (0.0045, 0.0022), (0.0045, 0.0060, 0.001), (0.0088, 0.0074, 0.001), (0.0088, 0.0120, 0.0014), (0, 0.0124)], (-0.0138, 0.1270, 0), (-1, 0, 0), 32), brass_bright(), S)
    p.finish()


def pose(o):
    o["spiegel"].rotation_mode = "XYZ"
    o["spiegel"].rotation_euler.z = math.radians(-30)


if __name__ == "__main__":
    main(build, "drehspiegel", views=((40, 62), (-50, 60)), glow=1.5, pose=pose)
