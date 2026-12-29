"""
Paternoster: an open lift shaft of petrol enamel and brass, after the office lifts of the twenties. Balls step in at −X
and leave at +X. Node `kabine` is one of five cabins (the view makes copies), `rad` and `ritzel` lie open in the roof.
Measures as in src/sim/parts/paternoster.ts.
"""
from c_kit import *

H, X, Z0, Z1 = 0.65, 0.05, -0.15, 0.05
P = 0.0475                                      # centre of the corner posts
LIFT, CAB = 0.5, 0.090
RAD, RITZEL = (0.006, 0.6440, -0.021), (-0.0085, 0.6440, -0.0865)
INK = (30, 24, 20)


def lettering(name, txt, w, h, size, ink=(20, 62, 66), ground=(236, 225, 200), spacing=1.0, arrows=False):
    n = int(w * 26000)
    im, d = canvas(n // 3, ground)
    im = im.resize((n, int(n * h / w)))
    from PIL import ImageDraw
    d = ImageDraw.Draw(im)
    m = n / w
    b = 0.0012 * m
    d.rounded_rectangle([b, b, n - b, im.size[1] - b], radius=0.0022 * m, outline=ink, width=int(0.0006 * m))
    f = font(size * m)
    total = sum(d.textlength(c, font=f) for c in txt) * spacing
    x = n / 2 - total / 2
    for c in txt:
        k = d.textlength(c, font=f) * spacing
        d.text((x + k / 2, im.size[1] / 2), c, font=f, fill=ink, anchor="mm")
        x += k
    if arrows:
        for s in (-1, 1):
            cx, cy, r = n / 2 + s * (w / 2 - 0.0085) * m, im.size[1] / 2, 0.0042 * m
            d.polygon([(cx, cy - r), (cx + r, cy + r * 0.2), (cx + r * 0.36, cy + r * 0.2), (cx + r * 0.36, cy + r), (cx - r * 0.36, cy + r), (cx - r * 0.36, cy + r * 0.2), (cx - r, cy + r * 0.2)], fill=(158, 44, 34))
    return save_print(im, name)


def way(name, w, d_):
    """Floor with arrows towards +X, dark edge."""
    n = int(w * 24000)
    im, d = canvas(n // 3, (232, 221, 196))
    im = im.resize((n, int(n * d_ / w)))
    from PIL import ImageDraw
    d = ImageDraw.Draw(im)
    m, hy = n / w, im.size[1]
    for k in range(int(w / 0.0185)):
        x, cy, a, t = (0.012 + 0.0185 * k) * m, hy / 2, 0.0115 * m, 0.0050 * m
        d.polygon([(x - a * 0.45, cy - a), (x - a * 0.45 + t, cy - a), (x + a * 0.55 + t, cy), (x - a * 0.45 + t, cy + a), (x - a * 0.45, cy + a), (x + a * 0.55, cy)], fill=(24, 74, 78))
    return save_print(im, name)


def tiles():
    n = 640
    im, d = canvas(n, (226, 214, 190))
    n = im.size[0]
    k = 8
    for i in range(k):
        for j in range(k):
            if (i + j) % 2:
                d.rectangle([i * n / k, j * n / k, (i + 1) * n / k - 1, (j + 1) * n / k - 1], fill=(34, 40, 42))
    return save_print(im, "fliesen")


def lattice(p, frame, w, y0, y1, pitch, mat, r=0.0008):
    """Diamond lattice of round wire; frame(u, y) → point, u in 0…w."""
    lines = []
    h = y1 - y0
    k0 = -int(math.ceil(h / pitch))
    for i in range(k0, int(math.ceil(w / pitch)) + 1):
        for s in (1, -1):
            a = i * pitch if s > 0 else i * pitch + h
            # u = a + s * (y - y0), clipped to 0…w
            ys = sorted((y0 + (0 - a) / s, y0 + (w - a) / s))
            lo, hi = max(y0, ys[0]), min(y1, ys[1])
            if hi - lo > 0.004:
                lines.append((frame(a + s * (lo - y0), lo, s), frame(a + s * (hi - y0), hi, s)))
    for a, b in lines:
        p.add(tube([a, b], r, 6, caps=False), mat, None, 0.45, 80)


def scroll(cx, cy, r, a0, turns, n=26, shrink=0.24):
    return [(cx + r * (1 - (1 - shrink) * t) * math.cos(a0 + turns * 2 * math.pi * t), cy + r * (1 - (1 - shrink) * t) * math.sin(a0 + turns * 2 * math.pi * t)) for t in np.linspace(0, 1, n)]


def cabin(p):
    N, y = "kabine", 0.003
    w, d, h = 0.0415, 0.0405, CAB
    at = lambda q: place(q, (0, y, 0))
    mah = wood(size=0.24)
    p.add(at(box((2 * w, 0.0026, 2 * d), (0, -0.0013, 0), 0.0006)), brass_bright(), N, 0.9)
    o = plate(rrect(2 * w - 0.003, 2 * d - 0.003, 0.0008, 1), 0.0004, (0, 0.0, 0), "xz", 0.0001)
    p.add(at(print_uv(o, (0, 0, 0), (1, 0, 0), (0, 0, -1), 2 * w - 0.003, 2 * d - 0.003)), printed("fliesen", tiles(), 0.22), N, 1.0)
    # back wall: wainscot, brass rail, cream enamel above
    p.add(at(box((2 * w, 0.0400, 0.0026), (0, 0.0200, -d + 0.0013), 0.0004)), mah, N, 1.0)
    for x in (-0.0275, 0, 0.0275):
        p.add(at(plate(rrect(0.0230, 0.0290, 0.0015, 3, x, 0.0205), 0.0018, (0, 0, -d + 0.0026), "xy", 0.0008)), wood("walnut_veneer", 0.24, (0.92, 0.70, 0.52), name="fuellung"), N, 1.0)
    p.add(at(box((2 * w, 0.0480, 0.0022), (0, 0.0640, -d + 0.0011), 0.0002)), cream(chips=0), N, 0.9)
    p.add(at(tube([(-w + 0.001, 0.0410, -d + 0.0034), (w - 0.001, 0.0410, -d + 0.0034)], 0.0013, 8)), brass_bright(), N, 0.8, 80)
    # roof with a curved front edge, corner posts
    p.add(at(loft([at_y(rrect(2 * a, 2 * b, r, 4), q) for q, a, b, r in ((h - 0.0056, w - 0.0008, d - 0.0008, 0.002), (h - 0.0050, w, d, 0.0025), (h - 0.0028, w, d, 0.0025), (h - 0.0010, w - 0.0030, d - 0.0030, 0.003), (h, w - 0.0100, d - 0.0100, 0.004))])), petrol(chips=0.7), N, 1.0, 40)
    p.add(at(tube(at_y(rrect(2 * w - 0.0008, 2 * d - 0.0008, 0.0025, 4), h - 0.0056), 0.0009, 6, closed=True)), brass_bright(), N, 0.7, 80)
    for x in (-1, 1):
        p.add(at(cyl(0.0012, h - 0.0050, (x * (w - 0.0014), 0, d - 0.0014), bevel=0, seg=10)), brass_bright(), N, 0.8)
        # little brackets under the roof
        q = [(x * (w - 0.0018 - 0.0150 * math.sin(t)), h - 0.0056 - 0.0150 * (1 - math.sin(t)) ** 1.0 * 1.0, d - 0.0014) for t in np.linspace(0, math.pi / 2, 9)]
        p.add(at(tube(q, 0.0007, 6)), brass_bright(), N, 0.6, 80)
        # hangers that grip the rope
        p.add(at(box((0.0022, 0.0130, 0.0060), (x * (w + 0.0008), h - 0.0080, -d + 0.0010), 0.0005)), steel(), N, 0.8)
    p.pivot(N, (0, y, 0))


def shaft(p):
    post, rail = petrol(chips=0.8), brass_bright()
    wire = brass()
    # floor and skirting: open at the entry
    p.add(plate(rrect(0.0990, 0.1990, 0.001, 1, 0, 0.05), 0.0012, (0, 0.0006, 0), "xz", 0.0002), rubber(), None, 0.4)
    # corner posts and the ones between the two runs
    for x in (-P, P):
        for z in (0.0475, -0.1475):
            p.add(box((0.0050, H - 0.0140, 0.0050), (x, (H - 0.0140) / 2 + 0.001, z), 0.0008, 2, grain=1), post, None, 0.9)
            for y, h in ((0.0070, 0.0120), (0.5975, 0.0050)):
                p.add(box((0.0062, h, 0.0062), (x * 0.9958, y, z + (-0.0002 if z > 0 else 0.0002)), 0.0008), rail, None, 0.8)
        p.add(box((0.0036, H - 0.0140, 0.0040), (x * 1.01, (H - 0.0140) / 2 + 0.001, -0.0500), 0.0006, 2, grain=1), post, None, 0.8)
    # rings: floor, entry, storeys, exit, cornice
    levels = [0.0070, 0.1080, 0.2055, 0.3030, 0.4005, 0.4960, 0.5975]
    for y in levels:
        front = y not in (0.4960,)
        b = 0.0048 if y > 0.01 else 0.0110
        for z in (0.0482, -0.1482):
            p.add(box((0.0900, b, 0.0030), (0, y, z), 0.0006, 2, grain=0), rail if y > 0.01 else post, None, 0.8)
        for x in (-P, P):
            sx = math.copysign(0.0482, x)
            open_ = (x < 0 and y < 0.01) or (x > 0 and abs(y - 0.4960) < 1e-6)
            z0, z1 = (-0.1450, -0.0510) if open_ else (-0.1450, 0.0450)
            p.add(box((0.0030, b, z1 - z0), (sx, y, (z0 + z1) / 2), 0.0006, 2, grain=2), rail if y > 0.01 else post, None, 0.8)
    # lattice: back and sides; the front stays open for a clear view
    for a, b in zip(levels, levels[1:]):
        y0, y1 = a + (0.0024 if a > 0.01 else 0.0055), b - 0.0024
        off = lambda s: 0.0005 * s
        lattice(p, lambda u, y, s: (-0.0450 + u, y, -0.1482 + off(s)), 0.0900, y0, y1, 0.0225, wire)
        for sx in (-0.0482, 0.0482):
            lattice(p, lambda u, y, s, sx=sx: (sx + off(s), y, -0.1450 + u), 0.0930, y0, y1, 0.0232, wire)
            if (sx < 0 and a < 0.01) or (sx > 0 and b > 0.59):
                continue
            # where the balls ride only one cross per storey, so that nothing hides them
            for s in (-1, 1):
                p.add(tube([(sx + off(s), y0, -0.0015 + s * 0.0465), (sx + off(s), y1, -0.0015 - s * 0.0465)], 0.0010, 6, caps=False), wire, None, 0.5, 80)
            p.add(lathe([(0, -0.0012), (0.0062, -0.0012, 0.0004), (0.0062, 0.0012, 0.0004), (0, 0.0012)], (sx, (y0 + y1) / 2, -0.0015), (1, 0, 0), 24, 2), rail, None, 0.7)
        # front: a pair of scrolls in the upper corners of each storey
        for s in (-1, 1):
            q = [(s * 0.0450, y1 - 0.0300), (s * 0.0440, y1 - 0.0170), (s * 0.0370, y1 - 0.0065), (s * 0.0230, y1 - 0.0016), (s * 0.0110, y1 - 0.0010)]
            p.add(tube([(u, v, 0.0482) for u, v in spline(q, 22)], 0.0011, 7), wire, None, 0.6, 80)
            c = scroll(s * 0.0362, y1 - 0.0092 + 0.0010, 0.0062, math.radians(90 if s < 0 else 90), -s * 1.35)
            p.add(tube([(u, v, 0.0482) for u, v in c], np.linspace(0.0010, 0.0006, len(c)), 6), wire, None, 0.5, 80)
            p.add(rivet((c[-1][0], c[-1][1], 0.0482), (0, 0, 1), 0.0016, 0.0010), rail, None, 0.8)
    # ropes and rope pulleys on both sides, behind the balls
    for s in (-1, 1):
        x = s * 0.0437
        path = []
        for cy, cz, a0 in ((0.5700, -0.0615, 0), (0.5700, -0.1215, 90), (0.1130, -0.1215, 180), (0.1130, -0.0615, 270)):
            path += [(x, cy + 0.0200 * math.sin(t), cz + 0.0200 * math.cos(t)) for t in np.radians(np.linspace(a0, a0 + 90, 7))]
            p.add(lathe([(0.0032, -0.0008), (0.0186, -0.0008), (0.0204, -0.0012, 0.0002), (0.0204, -0.0009), (0.0194, 0.0000), (0.0204, 0.0009), (0.0204, 0.0012, 0.0002), (0.0186, 0.0008), (0.0032, 0.0008)], (x, cy, cz), (1, 0, 0), 40, 2), rail, None, 0.7, 35)
            p.add(cyl(0.0034, 0.0050, (x - s * 0.0010, cy, cz), (s, 0, 0), 0.0005, 16), steel(), None, 0.7)
        for cz in (-0.0615, -0.1215):
            for cy in (0.1130, 0.5700):
                p.add(box((0.0024, 0.0070, 0.0700), (s * 0.0484, cy, -0.0980), 0.0006, 2, grain=2), post, None, 0.6) if cz < -0.1 else None
        p.add(tube(path, 0.0007, 5, closed=True), steel(), None, 0.4, 80)


def crown(p):
    """Header with the name, and the roof with the gear in it."""
    post, rail = petrol(chips=0.7), brass_bright()
    o = lambda a, b, r, cz=-0.05: rrect(2 * a, 2 * b, r, 4, 0, cz)     # `plate` counts z the other way round
    prof = ((0.6005, 0.0470, 0.0970, 0.002), (0.6020, 0.0488, 0.0988, 0.002), (0.6340, 0.0488, 0.0988, 0.002), (0.6355, 0.0500, 0.1000, 0.003), (0.6400, 0.0500, 0.1000, 0.003))
    outer = [at_y(o(a, b, r), y) for y, a, b, r in prof]
    inner = [at_y(o(0.0450, 0.0950, 0.002), y) for y in (0.6400, 0.6005)]
    p.add(loft(outer + inner + outer[:1], caps=False), post, None, 1.0, 32)
    p.add(tube(at_y(o(0.0494, 0.0994, 0.003), 0.6015), 0.0010, 6, closed=True), rail, None, 0.7, 80)
    # brass rim and the sunken floor under the gears
    p.add(loft([at_y(o(a, b, r), y) for y, a, b, r in ((0.6400, 0.0500, 0.1000, 0.003), (0.6480, 0.0500, 0.1000, 0.003), (0.6500, 0.0485, 0.0985, 0.003), (0.6500, 0.0465, 0.0965, 0.003), (0.6488, 0.0455, 0.0955, 0.003), (0.6405, 0.0452, 0.0952, 0.003))], caps=False), rail, None, 1.0, 32)
    p.add(plate(o(0.0460, 0.0960, 0.002, 0.05), 0.0030, (0, 0.6390, 0), "xz", 0.0002), black(chips=0), None, 0.7)
    for x in (-0.0405, 0.0405):
        for z in (0.0405, -0.1405):
            p.add(screw((x, 0.6405, z), r=0.0026, h=0.0010), steel(), None, 0.8)
    # bridge that holds the axles
    # gears
    for node, at, r, teeth, spokes in (("rad", RAD, 0.0430, 44, 5), ("ritzel", RITZEL, 0.0240, 24, 4)):
        rim = r - 0.0062
        holes = []
        for k in range(spokes):
            a0, a1 = 2 * math.pi * k / spokes + 0.13, 2 * math.pi * (k + 1) / spokes - 0.13
            ri = 0.32 * r
            holes.append(fillet([(rim * math.cos(t), rim * math.sin(t), 0) for t in np.linspace(a0, a1, 9)] + [(ri * math.cos(t), ri * math.sin(t), 0) for t in np.linspace(a1 - 0.12, a0 + 0.12, 5)], 1, True))
        g = plate(gear(r, teeth, 0.0030), 0.0030, (0, 0, 0), "xz", 0.0004, holes)
        p.add(place(g, at, ("y", 0 if node == "rad" else 7.5)), rail if node == "rad" else nickel(), node, 1.0, 35)
        hub = lathe([(0, 0), (0.0090, 0, 0.0004), (0.0084, 0.0022, 0.0008), (0.0040, 0.0026), (0.0036, 0.0040, 0.0006), (0, 0.0044)], (at[0], at[1] + 0.0012, at[2]), seg=30)
        p.add(hub, steel(), node, 0.8)
        p.pivot(node, at)
    p.add(lathe([(0, 0.6405), (0.0150, 0.6405), (0.0140, 0.6424, 0.0006), (0, 0.6424)], (RAD[0], 0, RAD[2]), seg=32), steel(), None, 0.6)
    # signs in front and behind, an arrow above the entry
    pic = printed("schild", lettering("paternoster", "PATERNOSTER", 0.0900, 0.0250, 0.0088, spacing=1.05), 0.2)
    for turn, z in ((0, 0.0488), (180, -0.1488)):
        q = plate(rrect(0.0900, 0.0250, 0.003, 4), 0.0012, plane="xy", bevel=0.0003)
        print_uv(q, (0, 0, 0), (1, 0, 0), (0, 1, 0), 0.0900, 0.0250)
        p.add(place(q, (0, 0.6180, z), ("y", turn)), pic, None, 1.5)
    up = printed("schild_auf", lettering("auf", "AUF", 0.0560, 0.0230, 0.0110, spacing=1.1, arrows=True), 0.2)
    q = plate(rrect(0.0560, 0.0230, 0.003, 4), 0.0012, plane="xy", bevel=0.0003)
    print_uv(q, (0, 0, 0), (1, 0, 0), (0, 1, 0), 0.0560, 0.0230)
    p.add(place(q, (-0.0488, 0.6180, 0), ("y", -90)), up, None, 1.5)
    jewel(p, (-0.0486, 0.6180, -0.0560), (-1, 0, 0), 0.0070)
    jewel(p, (0.0486, 0.6180, 0), (1, 0, 0), 0.0070)


def gates(p):
    rail = brass_bright()
    # entry: floor with arrows and two curved cheeks
    floor = [(-0.1490, 0.0580), (-0.1490, -0.0580), (-0.0500, -0.0390), (-0.0500, 0.0390)]
    o = plate([(x, -z) for x, z in floor], 0.0008, (0, 0.0004, 0), "xz", 0.0002)
    p.add(print_uv(o, (-0.0995, 0.0004, 0), (1, 0, 0), (0, 0, -1), 0.0990, 0.1160), printed("weg", way("weg", 0.0990, 0.1160), 0.35), None, 1.3)
    for s in (-1, 1):
        a = math.atan2(0.019, 0.1)
        side = fillet([(-0.0505, 0.0008), (0.0505, 0.0008), (0.0505, 0.0395, 0.002), (-0.0330, 0.0395, 0.016), (-0.0505, 0.0220, 0.012)], 7, True)
        q = plate(side, 0.0036, plane="xy", bevel=0.0008)
        p.add(place(q, (-0.1, 0, s * 0.0505), ("y", math.degrees(a) * s)), petrol(chips=1.0), None, 1.0)
        rim = [(x, y, 0) for x, y in fillet([(-0.0505, 0.0010), (-0.0505, 0.0220, 0.012), (-0.0330, 0.0395, 0.016), (0.0505, 0.0395)], 7)]
        p.add(place(tube(rim, 0.0023, 8), (-0.1, 0, s * 0.0505), ("y", math.degrees(a) * s)), rail, None, 0.8, 80)
        for x in (-0.030, 0.0, 0.030):
            r = rivet((x, 0.0100, 0.0018), (0, 0, 1), 0.0022, 0.0012)
            p.add(place(place(r, rot=("y", 0 if s > 0 else 180)), (-0.1, 0, s * 0.0505), ("y", math.degrees(a) * s)), rail, None, 0.8)
        p.add(plate(star(0.0066), 0.0012, (0, 0, 0), "xy", 0.0003) if False else place(place(plate(star(0.0070), 0.0010, (0, 0.0235, 0.0021), "xy", 0.0003), rot=("y", 0 if s > 0 else 180)), (-0.1, 0, s * 0.0505), ("y", math.degrees(a) * s)), rail, None, 1.2)
    # exit: a tray that falls by 2 mm
    fall = lambda x, y, z: (x, y - 0.0344 * (x - 0.0420), z)
    tray = box((0.0580, 0.0060, 0.0930), (0.0710, LIFT - 0.0040, 0), 0.0008, 2)
    p.add(warp(tray, fall), rail, None, 0.8)
    o = plate([(0.0435, 0.0430), (0.0985, 0.0430), (0.0985, -0.0430), (0.0435, -0.0430)][::-1], 0.0006, (0, LIFT - 0.0008, 0), "xz", 0.0001)
    print_uv(o, (0.0710, LIFT, 0), (1, 0, 0), (0, 0, -1), 0.0550, 0.0860)
    p.add(warp(o, fall), printed("weg_aus", way("weg_aus", 0.0550, 0.0860), 0.35), None, 1.3)
    for s in (-1, 1):
        side = fillet([(0.0505, LIFT - 0.0100), (0.0985, LIFT - 0.0100, 0.003), (0.0995, LIFT + 0.0150, 0.010), (0.0800, LIFT + 0.0345, 0.016), (0.0505, LIFT + 0.0345)], 7, True)
        p.add(plate(side, 0.0036, (0, 0, s * 0.0470), "xy", 0.0008), petrol(chips=1.0), None, 1.0)
        rim = [(x, y, s * 0.0470) for x, y in fillet([(0.0985, LIFT - 0.0080), (0.0995, LIFT + 0.0150, 0.010), (0.0800, LIFT + 0.0345, 0.016), (0.0505, LIFT + 0.0345)], 7)]
        p.add(tube(rim, 0.0023, 8), rail, None, 0.8, 80)
        p.add(place(place(plate(star(0.0070), 0.0010, (0, 0, 0.0021), "xy", 0.0003), rot=("y", 0 if s > 0 else 180)), (0.0735, LIFT + 0.0120, s * 0.0470)), rail, None, 1.2)
        # bracket below
        q = spline([(0.0505, LIFT - 0.0290), (0.0610, LIFT - 0.0270), (0.0780, LIFT - 0.0200), (0.0940, LIFT - 0.0110)], 14)
        p.add(tube([(x, y, s * 0.0430) for x, y in q], 0.0018, 8), rail, None, 0.7, 80)
    socket(p, (0.0300, 0.0110, -0.1480), (0, 0, -1), 0.0050)


def build():
    p = Part("paternoster", 2048, 1024)
    p.cull = True
    p.apart = ("kabine",)
    shaft(p)
    crown(p)
    gates(p)
    cabin(p)
    p.finish()


def pose(o):
    k = o["kabine"]
    base = k.matrix_world.copy()
    for y, z in ((0.10, 0), (0.33, 0), (0.44, -0.1), (0.21, -0.1), (0.0, -0.05)):
        c = k.copy()
        bpy.context.scene.collection.objects.link(c)
        c.matrix_world = Matrix.Translation((0, -z, y)) @ base        # Blender: Z up, −Y towards the camera
    k.hide_render = True


if __name__ == "__main__":
    main(build, "paternoster", views=((-35, 66), (145, 62)), glow=1.5, pose=pose)
