"""
Seesaw and trampoline. wippe: brett (body). trampolin: rahmen (hoop, tilted by the view around its middle), haut (skin,
dented by the view), balg (bellows, modelled for 0°, bent by the view); the springs are made by the view.
"""
from b_kit import *  # noqa: F403


def wippe():
    p = Part("wippe", px=1536)
    wood, br = walnut(), brass()
    p.add(moulding((0.598, 0.0118, 0.099), (0, 0.0004, 0), 0.0036, 0.010), wood)
    feet(p, [(-0.27, -0.035), (-0.27, 0.035), (0.27, -0.035), (0.27, 0.035)], 0.007, 0.0012)
    # trestle: two turned balusters, a sill and a head with open bearings
    p.add(plate(rrect(0.044, 0.098, 0.008, 6), 0.0050, (0, 0.0142, 0), "xz", 0.0014, grain=1), wood)
    for z in (-0.034, 0.034):
        p.add(lathe([(0, 0.0160), (0.0125, 0.0160), (0.0135, 0.0200, 0.002), (0.0110, 0.0235, 0.002), (0.0070, 0.0270, 0.003), (0.0078, 0.0330, 0.003), (0.0128, 0.0430, 0.008), (0.0100, 0.0530, 0.006), (0.0066, 0.0590, 0.003), (0.0105, 0.0625, 0.0015), (0.0105, 0.0655, 0.0015), (0, 0.0655)],
                    (0, 0, z), seg=36, grain="axis"), wood)
        p.add(ring(0.0072, 0.0011, (0, 0.0275, z), (0, 1, 0), 36, 8), br)
        # bearing block, open at the top
        o = plate(fillet([(-0.0145, 0.0650, 0.001), (0.0145, 0.0650, 0.001), (0.0130, 0.0800, 0.005), (0.0085, 0.0865, 0.002), (0.0052, 0.0865, 0.001), (0.0052, 0.0800, 0.0045), (-0.0052, 0.0800, 0.0045), (-0.0052, 0.0865, 0.001), (-0.0085, 0.0865, 0.002), (-0.0130, 0.0800, 0.005)], 5, True), 0.0180, (0, 0, z), "xy", 0.0011)
        p.add(o, br)
        for s in (-1, 1):
            p.add(screw((s * 0.0100, 0.0725, z + math.copysign(0.0090, z)), (0, 0, math.copysign(1, z)), 0.0019), steel())
    p.add(plate(rrect(0.012, 0.078, 0.003, 4), 0.0040, (0, 0.0635, 0), "xz", 0.0010, grain=1), wood)
    # buffers under both ends
    for x in (-0.268, 0.268):
        for z in (-0.030, 0.030):
            h = 0.1 - 0.268 * 0.2 - 0.0125
            p.add(lathe([(0, 0.0115), (0.0095, 0.0115), (0.0095, 0.0140, 0.0008), (0.0060, 0.0155, 0.0012), (0.0060, h - 0.0065, 0.001), (0.0085, h - 0.0055, 0.0008), (0.0085, h - 0.0030, 0.0006), (0, h - 0.0030)], (x, 0, z), seg=28), br)
            p.add(cyl(0.0080, 0.0030, (x, h - 0.0032, z), bevel=0.0010, seg=24), felt("filz_rot", (0.19, 0.016, 0.014)))
    number(p, 11, (0.0, 0.0066, 0.0485), w=0.030, h=0.0072)
    # ---- board: laminated beech with walnut edges; modelled level, then tilted into its rest position
    n = "brett"
    tilt = math.degrees(math.asin(0.2))
    M = matrix((0, 0.1, 0), ("z", -tilt))
    put = lambda o, m, **k: p.add(place(o, M), m, n, **k)
    light = beech("buche_brett", tint=(0.84, 0.64, 0.42), wear=1.2)
    put(plate(rrect(0.594, 0.084, 0.004, 4), 0.0116, (0, -0.0060, 0), "xz", 0.0012), light)
    for z in (-0.0510, 0.0510):
        put(plate(rrect(0.594, 0.0176, 0.004, 4, 0, z), 0.0116, (0, -0.0060, 0), "xz", 0.0014), wood)
    for s in (-1, 1):
        put(plate(rrect(0.0120, 0.1200, 0.0035, 5, s * 0.2940, 0), 0.0124, (0, -0.0060, 0), "xz", 0.0012), br)
        for z in (-0.045, 0.045):
            put(screw((s * 0.2940, 0.0002, z), r=0.0024, h=0.0006), steel())
    # axle in two brass straps below the board
    for z in (-0.034, 0.034):
        put(plate(rrect(0.062, 0.0135, 0.004, 5, 0, z), 0.0018, (0, -0.0126, 0), "xz", 0.0005), br)
        put(lathe([(0, -0.0068), (0.0062, -0.0068, 0.0006), (0.0062, 0.0068, 0.0006), (0, 0.0068)], (0, -0.0165, z), (0, 0, 1), 28), br)
        for x in (-0.022, 0.022):
            put(rivet((x, 0.0, z), (0, 1, 0), 0.0026, 0.0006), br)
            put(rivet((x, -0.0134, z), (0, -1, 0), 0.0026, 0.0012), br)
    put(cyl(0.0040, 0.112, (0, -0.0165, -0.056), (0, 0, 1), 0.0010, 24), steel())
    for s in (-1, 1):
        put(lathe([(0, 0), (0.0064, 0), (0.0064, 0.0022, 0.0006), (0.0045, 0.0034, 0.0008), (0, 0.0036)], (0, -0.0165, s * 0.0545), (0, 0, s), 24), br)
    # where something has to land, and where the load lies
    it = Part.__new__(Part)
    it.add = lambda o, m, node=None, sharp=35.0: p.add(place(o, M), m, node, sharp) if not isinstance(o, (list, tuple)) else [it.add(x, m, node, sharp) for x in o]
    target(it, (-0.247, 0.0004, 0), 0.0400, n)
    tray(it, (0.25, 0.0004, 0), 0.0450, 0.0096, 0.0050, n, floor=0.0002, r=0.016, mat=br)
    p.pivot(n, (0, 0.1, 0))
    p.finish()


def trampolin():
    p = Part("trampolin", px=1536)
    wood, br = walnut(), brass()
    H, hoop = 0.1, 0.1160
    # base with two posts that carry the hoop
    p.add(lathe([(0, 0.0012), (0.1120, 0.0012), (0.1135, 0.0050, 0.0015), (0.1115, 0.0095, 0.0015), (0.1080, 0.0110, 0.0015), (0.1060, 0.0170, 0.0025), (0, 0.0170)], seg=96, grain="around"), wood)
    feet(p, [(0.09 * math.cos(a), 0.09 * math.sin(a)) for a in (0.785, 2.356, 3.927, 5.498)], 0.008, 0.0022)
    p.add(lathe([(0.0945, 0.0165), (0.1035, 0.0165), (0.1035, 0.0190, 0.0006), (0.1005, 0.0205, 0.0008), (0.0945, 0.0205, 0.0004)], seg=96), br)
    # skirt: a bellows, modelled between two circles; the view bends it for the tilted versions
    y0, y1, folds = 0.0200, 0.0885, 6
    prof = []
    for i in range(folds * 2 + 1):
        t = i / (folds * 2)
        prof.append(((0.0985 if i % 2 == 0 else 0.1080), y0 + (y1 - y0) * t, 0.0022))
    inner = [(r - 0.0020, y, f) for r, y, f in prof[::-1]]
    cloth = leather("leder_petrol", (0.016, 0.082, 0.088), rough=0.44, dark=(0.004, 0.018, 0.020), wear=0.8)
    p.add(lathe(prof + inner + [prof[0][:2]], seg=64, fil=2), cloth, "balg", 60)
    p.pivot("balg", (0, 0, 0))
    # posts outside of the bellows with bearings for the hoop
    for s in (-1, 1):
        z = s * 0.1165
        p.add(plate(fillet([(-0.0230, 0.0040, 0.002), (0.0230, 0.0040, 0.002), (0.0200, 0.0180, 0.006), (0.0085, 0.0400, 0.020), (0.0070, 0.0700, 0.010), (0.0105, 0.0860, 0.008), (0.0080, 0.0985, 0.008), (-0.0080, 0.0985, 0.008), (-0.0105, 0.0860, 0.008), (-0.0070, 0.0700, 0.010), (-0.0085, 0.0400, 0.020), (-0.0200, 0.0180, 0.006)], 6, True), 0.0062, (0, 0, z), "xy", 0.0012), cast_iron())
        for x in (-0.0145, 0.0145):
            p.add(screw((x, 0.0105, z + s * 0.0031), (0, 0, s), 0.0024), br)
        p.add(lathe([(0, 0), (0.0090, 0), (0.0100, 0.0012, 0.0005), (0.0100, 0.0050, 0.0008), (0.0070, 0.0062, 0.0008), (0, 0.0062)], (0, 0.0890, z + s * 0.0028), (0, 0, s), 12, 2), br, None, 25)
    number(p, 17, (0, 0.0545, 0.1198), w=0.0125, h=0.0062)
    # ---- hoop: lies level here, its axis is the middle of the skin
    n = "rahmen"
    prof = [(hoop - 0.0052, H - 0.0118), (hoop + 0.0030, H - 0.0118, 0.002), (hoop + 0.0040, H - 0.0060, 0.002), (hoop + 0.0030, H - 0.0004, 0.0022), (hoop - 0.0044, H - 0.0004, 0.0018), (hoop - 0.0058, H - 0.0040, 0.0012), (hoop - 0.0052, H - 0.0118, 0.001)]
    p.add(lathe(prof, seg=96, fil=3), wood, n)
    p.add(ring(hoop + 0.0034, 0.0016, (0, H - 0.0089, 0), (0, 1, 0), 96, 8), br, n)
    N = 20
    for i in range(N):
        a = 2 * math.pi * (i + 0.5) / N
        c, q = math.cos(a), math.sin(a)
        p.add(screw((hoop * c, H - 0.0005, hoop * q), r=0.0021, h=0.0006), br, n)
        # eye for the spring on the inside of the hoop
        p.add(rivet(((hoop - 0.0050) * c, H - 0.0030, (hoop - 0.0050) * q), (-c, 0, -q), 0.0016, 0.0022, 8), steel(), n)
    p.pivot(n, (0, H, 0))
    # ---- skin: sailcloth, hemmed with leather, a grommet for every spring
    R = 0.0920
    n = "haut"
    sail = canvas("segeltuch", (0.66, 0.56, 0.40), 0.0013, marks=rings_on_skin)
    rr = [0.0, 0.006, 0.013, 0.020, 0.027, 0.034, 0.041, 0.048, 0.055, 0.062, 0.069, 0.076, 0.0815]
    p.add(disc(rr, H + 0.0003, 72), sail, n, 60)
    p.add(disc(rr, H - 0.0012, 72, down=True), sail, n, 60)
    hem = lathe([(0.0790, H - 0.0016), (0.0800, H - 0.0022, 0.0005), (R - 0.001, H - 0.0022, 0.0006), (R, H - 0.0008, 0.0008), (R - 0.001, H + 0.0008, 0.0006), (0.0800, H + 0.0012, 0.0005), (0.0790, H + 0.0004, 0.0003)], seg=72, fil=2)
    p.add(hem, leather("leder_braun", (0.20, 0.082, 0.032), dark=(0.035, 0.014, 0.007)), n)
    for i in range(N):
        a = 2 * math.pi * (i + 0.5) / N
        c, q = math.cos(a), math.sin(a)
        p.add(ring(0.0022, 0.0007, (0.0880 * c, H + 0.0008, 0.0880 * q), (0, 1, 0), 16, 6), br, n)
        p.add(cyl(0.0019, 0.0002, (0.0880 * c, H + 0.0007, 0.0880 * q), bevel=0, seg=12), engraved(), n)
    # stitches along the hem
    for i in range(56):
        a = 2 * math.pi * i / 56
        p.add(tube([(0.0815 * math.cos(t), H + 0.00125, 0.0815 * math.sin(t)) for t in (a, a + 0.055)], 0.00045, 4), cream(chips=0), n)
    p.pivot(n, (0, H, 0))
    p.finish()


def disc(radii, y, seg, down=False):
    """Flat round cloth with enough rings to be bent; u, v of layer M run along the threads."""
    verts, faces = [(0, y, 0)], []
    for r in radii[1:]:
        verts += [(r * math.cos(2 * math.pi * k / seg), y, -r * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
    for k in range(seg):
        faces.append([0, 1 + k, 1 + (k + 1) % seg])
    for i in range(len(radii) - 2):
        for k in range(seg):
            a, b = 1 + i * seg + k, 1 + i * seg + (k + 1) % seg
            faces.append([a, a + seg, b + seg, b])
    if down:
        faces = [f[::-1] for f in faces]
    uv = [(verts[j][0], -verts[j][2]) for f in faces for j in f]
    far = a_kit._far()
    return a_kit.build(np.array(verts), faces, [(u * (0.5 if down else 1.15) + far[0], v * (0.5 if down else 1.15) + far[1]) for u, v in uv], uv, uv)


def rings_on_skin(s):
    """Printed marks: a petrol ring and a small star-like cross of worn paint in the middle."""
    x, y, _ = s.xyz(s.P)
    r = s.math("SQRT", s.add(s.mul(x, x), s.mul(y, y)))
    k = s.max(s.band(s.sub(r, 0.0640), 0.0042, 0.0004), s.band(s.sub(r, 0.0555), 0.0008, 0.0003))
    k = s.max(k, s.band(s.sub(r, 0.0165), 0.0012, 0.0003))
    return k, PETROL


if __name__ == "__main__":
    main({"wippe": wippe, "trampolin": trampolin}, {"wippe": show("wippe", ((25, 60), (-40, 72))), "trampolin": show("trampolin", ((25, 50), (-30, 74)))})
