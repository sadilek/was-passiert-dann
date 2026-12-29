"""
Weight on a gallows and pendulum hammer. The ropes are made by the views (src/render/rope.ts); wheels are nodes that turn
with them. haengegewicht: gewicht (body), rolle1, rolle2. pendelhammer: hammer, platte (bodies), klinke (latch).
"""
from b_kit import *  # noqa: F403


def sheave(p, at, r, w, node, mat=None):
    """Grooved wheel with four round openings; the rope axis runs at radius r."""
    g = 0.0040
    prof = [(0, -w / 2), (r + g * 0.75, -w / 2, 0.0005), (r + g * 0.75, -w / 2 + 0.0009, 0.0003), (r - g * 0.72, -w * 0.13, 0.0018), (r - g * 0.72, w * 0.13, 0.0018),
            (r + g * 0.75, w / 2 - 0.0009, 0.0003), (r + g * 0.75, w / 2, 0.0005), (0, w / 2)]
    o = lathe(prof, (0, 0, 0), (0, 0, 1), 48, 3)
    if r > 0.014:
        for i in range(5):
            a = 2 * math.pi * i / 5
            o = cut(o, cyl(r * 0.20, w * 3, (r * 0.50 * math.cos(a), r * 0.50 * math.sin(a), -w * 1.5), (0, 0, 1), 0, 18), keep_uv=True)
    p.add(place(o, at), mat or brass(), node)
    for s in (-1, 1):
        p.add(lathe([(0, 0), (r * 0.30, 0), (r * 0.30, 0.0010, 0.0003), (r * 0.18, 0.0016, 0.0003), (0, 0.0016)], (at[0], at[1], at[2] + s * w / 2), (0, 0, s), 20, 2), steel(), node)
        dot = 2 * math.pi * 0.12
        p.add(rivet((at[0] + r * 0.80 * math.cos(dot), at[1] + r * 0.80 * math.sin(dot), at[2] + s * w * 0.36), (0, 0, s), 0.0011, 0.0009, 8), steel(), node)
    p.pivot(node, at)


def eyelet(p, at, r=0.0042, wire=0.0012, mat=None):
    """Upright screw eye standing at `at` (height of the ring's centre = at[1] + r)."""
    x, y, z = at
    p.add(ring(r, wire, (x, y + r + wire, z), (0, 0, 1), 24, 8), mat or steel())
    p.add(lathe([(0, 0), (r * 0.95, 0), (r * 0.95, 0.0011, 0.0004), (0, 0.0016)], (x, y, z), seg=18, fil=2), mat or steel())


def haengegewicht():
    p = Part("haengegewicht", px=1536)
    H, top = 0.70, 0.67
    wood = walnut()
    p.add(moulding((0.118, 0.0195, 0.098), (0, 0.0008, 0), 0.0045, 0.006), wood)
    feet(p, [(-0.045, -0.035), (-0.045, 0.035), (0.045, -0.035), (0.045, 0.035)], 0.007, 0.0016)
    # tongue with the eyelet
    p.add(plate(rrect(0.054, 0.0185, 0.0055, 5, -0.0845, 0), 0.0034, (0, 0.0022, 0), "xz", 0.0009), brass())
    p.add(plate(rrect(0.012, 0.0185, 0.002, 4, -0.0535, 0), 0.0026, (0, 0.0215, 0), "xz", 0.0006), brass())
    p.add(box((0.0026, 0.021, 0.0185), (-0.0602, 0.0118, 0), 0.0007), brass())
    p.add(screw((-0.0725, 0.0039, 0), r=0.0028), steel())
    p.add(screw((-0.0530, 0.0228, 0), r=0.0022), steel())
    eyelet(p, (-0.1, 0.0039, 0))
    # post: chamfered square with a turned waist
    hw = 0.0135
    ch = 0.0032
    prof = [(0.0195, 1.0), (0.055, 1.0), (0.060, 0.90), (0.064, 0.90), (0.070, 1.0), (0.560, 1.0), (0.566, 0.90), (0.570, 0.90), (0.576, 1.0), (top + 0.0005, 1.0)]
    rings = []
    for y, k in prof:
        a, c = hw * k, ch * k
        rings.append([(a, y, a - c), (a - c, y, a), (-a + c, y, a), (-a, y, a - c), (-a, y, -a + c), (-a + c, y, -a), (a - c, y, -a), (a, y, -a + c)])
    o = sweep(rings, [(0, 1, 0, 1.0), (2, 3, 0, 1.0), (4, 5, 0, 1.0), (6, 7, 0, 1.0)])
    p.add(o, wood, None, 25)
    # brass shoe
    for y0, y1, w in ((0.0195, 0.0245, 0.0205), (0.0245, 0.047, 0.0155)):
        p.add(place(plate(rrect(w * 2, w * 2, 0.003, 4), y1 - y0, (0, (y0 + y1) / 2, 0), "xz", 0.0009), (0, 0, 0)), brass())
    for sx, sz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        p.add(screw((sx * 0.0155, 0.036, sz * 0.0155), (sx, 0, sz), 0.0026), steel())
    # beam: two cheeks with the wheels between them
    x0, x1 = -0.1135, 0.1635
    outline = fillet([(x0, 0.671, 0.006), (x0 + 0.016, 0.6705, 0.002), (x1 - 0.016, 0.6705, 0.002), (x1, 0.671, 0.006), (x1, 0.688, 0.010), (x1 - 0.012, 0.6995, 0.006), (x0 + 0.012, 0.6995, 0.006), (x0, 0.688, 0.010)], 5, True)
    for z in (-0.0112, 0.0112):
        p.add(plate(outline, 0.0062, (0, 0, z), "xy", 0.0010, grain=0), wood)
    p.add(box((0.026, 0.0275, 0.0165), (0.0, 0.6835, 0), 0.0006), wood)
    for x in (-0.0885, 0.1385):
        sheave(p, (x, 0.6785, 0), 0.0115, 0.0132, "rolle1" if x < 0 else "rolle2")
        for s in (-1, 1):
            p.add(lathe([(0, 0), (0.0068, 0), (0.0068, 0.0011, 0.0004), (0.004, 0.0018, 0.0005), (0, 0.0018)], (x, 0.6785, s * 0.0143), (0, 0, s), 24), brass())
            p.add(screw((x, 0.6785, s * 0.0158), (0, 0, s), 0.0026), steel())
    for x in (-0.0075, 0.0075):
        for s in (-1, 1):
            p.add(screw((x, 0.6835, s * 0.0143), (0, 0, s), 0.0024), brass())
    # scrolled iron brackets under the beam
    for sg, reach in ((1, 0.070), (-1, 0.052)):
        t = np.linspace(0, 1, 26)
        pts = [(sg * (0.0145 + reach * u ** 1.9), 0.592 + 0.0775 * u ** 0.62, 0) for u in t]
        p.add(tube(pts, 1.0, shape=[(0.0016, 0.0052), (0.0021, 0.0046), (0.0021, -0.0046), (0.0016, -0.0052), (-0.0016, -0.0052), (-0.0021, -0.0046), (-0.0021, 0.0046), (-0.0016, 0.0052)]), blued())
        c = np.array((sg * (0.0145 + reach * 0.42), 0.652, 0))
        cu = [(c[0] + 0.0092 * (1 - 0.70 * u) * math.cos(sg * (0.4 + 9.5 * u) + (0 if sg > 0 else math.pi)), c[1] + 0.0092 * (1 - 0.70 * u) * math.sin(0.4 + 9.5 * u), 0) for u in np.linspace(0, 1, 44)]
        p.add(tube(cu, 1.0, shape=[(0.0010, 0.0042), (0.0013, 0.0036), (0.0013, -0.0036), (0.0010, -0.0042), (-0.0010, -0.0042), (-0.0013, -0.0036), (-0.0013, 0.0036), (-0.0010, 0.0042)]), blued())
        p.add(screw((sg * 0.0165, 0.598, 0), (sg, 0, 0), 0.0024), steel())
    number(p, 6, (0, 0.0118, 0.0488), w=0.030, h=0.0085)
    # the weight: node origin at its base
    b = np.array((0.15, 0.50, 0))
    n = "gewicht"
    at = lambda x, y, z=0.0: (b[0] + x, b[1] + y, b[2] + z)
    p.add(lathe([(0, 0.0014), (0.026, 0.0014, 0.0006), (0.0275, 0, 0.0005), (0.0375, 0, 0.0022), (0.0400, 0.0040, 0.0022), (0.0400, 0.0125, 0.0008), (0.0386, 0.0135, 0.0006), (0.0386, 0.0605, 0.0006),
                 (0.0400, 0.0615, 0.0008), (0.0400, 0.0690, 0.0028), (0.0340, 0.0760, 0.0040), (0.0165, 0.0785, 0.0050), (0.0125, 0.0835, 0.0025), (0, 0.0850)], tuple(b), seg=64, density=1.2), cast_iron(), n, 32)
    p.add(ring(0.0088, 0.0024, at(0, 0.0920), (0, 0, 1), 32, 10), cast_iron(), n)
    letters = cast_iron("guss_schrift", color=(0.30, 0.225, 0.12), rough=0.36, rust=0.15)
    for turn in (0, 180):
        t = wrap(text("2 kg", 0.034, (0, 0.0365, 0), "xy", 0.0030, 0.0003, weight=0.0003, density=1.2), 0.0386)
        p.add(place(t, tuple(b), ("y", turn)), letters, n, 30)
    for turn in (90, 270):
        t = wrap(text("A·Z", 0.026, (0, 0.0365, 0), "xy", 0.0026, 0.0003, density=1.2), 0.0386)
        p.add(place(t, tuple(b), ("y", turn)), letters, n, 30)
    p.pivot(n, tuple(b))
    p.finish()


def pendelhammer():
    p = Part("pendelhammer", px=1536)
    wood, ir = walnut(), blued()
    ax, zp = 0.55, -0.11
    # runner along x, cross foot at the back, tongue with the eyelet
    p.add(place(moulding((0.518, 0.0150, 0.0385), (0, 0.0006, 0), 0.0035, 0.005), (-0.22, 0, zp)), wood)
    p.add(place(moulding((0.027, 0.0150, 0.1690), (0, 0.0004, 0), 0.0030, 0.004), (-0.46, 0, -0.045)), wood)
    feet(p, [(-0.46, 0.028), (-0.46, -0.115), (0.02, zp), (-0.22, zp)], 0.006, 0.0012)
    p.add(plate(rrect(0.066, 0.0185, 0.0055, 5, -0.4225, 0), 0.0030, (0, 0.0020, 0), "xz", 0.0008), brass())
    p.add(screw((-0.4390, 0.0036, 0), r=0.0024), steel())
    for x in (-0.462, 0.0):
        p.add(screw((x, 0.0160, zp), r=0.0040), brass())
    # latch: cheeks on the cross foot, hook over the ring of the thread
    for z in (-0.0062, 0.0062):
        p.add(plate(fillet([(-0.4700, 0.0150), (-0.4500, 0.0150), (-0.4500, 0.026, 0.002), (-0.4440, 0.034, 0.005), (-0.4530, 0.041, 0.005), (-0.4700, 0.034, 0.004)], 4, True), 0.0022, (0, 0, z), "xy", 0.0006), brass())
    p.add(cyl(0.0021, 0.018, (-0.4530, 0.0335, -0.009), (0, 0, 1), 0.0004, 14), steel())
    hook = plate(fillet([(-0.4590, 0.0290, 0.002), (-0.4470, 0.0290, 0.002), (-0.4100, 0.0150, 0.004), (-0.3985, 0.0150, 0.003), (-0.3965, 0.0110, 0.0015), (-0.3930, 0.0112, 0.0015), (-0.3945, 0.0190, 0.004), (-0.4090, 0.0205, 0.005),
                         (-0.4460, 0.0385, 0.004), (-0.4590, 0.0700, 0.004), (-0.4650, 0.0690, 0.003)], 4, True), 0.0044, (0, 0, 0), "xy", 0.0010)
    p.add(hook, ir, "klinke")
    p.pivot("klinke", (-0.4530, 0.0335, 0))
    eyelet(p, (-0.4, 0.0030, 0), 0.0036, 0.0011)
    # post with iron brace
    a, c = 0.0185, 0.0038
    rings = []
    for y, k in [(0.0145, 1.0), (0.060, 1.0), (0.067, 0.86), (0.073, 0.86), (0.080, 1.0), (0.500, 1.0), (0.507, 0.86), (0.513, 0.86), (0.520, 1.0), (0.5740, 1.0), (0.5795, 0.80)]:
        q, e = a * k, c * k
        rings.append([(q, y, zp + q - e), (q - e, y, zp + q), (-q + e, y, zp + q), (-q, y, zp + q - e), (-q, y, zp - q + e), (-q + e, y, zp - q), (q - e, y, zp - q), (q, y, zp - q + e)])
    p.add(sweep(rings, [(0, 1, 0, 1.0), (2, 3, 0, 1.0), (4, 5, 0, 1.0), (6, 7, 0, 1.0)]), wood, None, 25)
    flat = [(0.0018, 0.0065), (0.0024, 0.0058), (0.0024, -0.0058), (0.0018, -0.0065), (-0.0018, -0.0065), (-0.0024, -0.0058), (-0.0024, 0.0058), (-0.0018, 0.0065)]
    brace = spline([(-0.0205, 0.270, zp), (-0.060, 0.205, zp), (-0.150, 0.075, zp), (-0.196, 0.0285, zp), (-0.216, 0.0190, zp), (-0.236, 0.0178, zp), (-0.254, 0.0178, zp)], 7)
    p.add(tube(brace, 1.0, shape=flat), ir)
    p.add(screw((-0.0215, 0.262, zp), (-1, 0.5, 0), 0.0032), brass())
    p.add(screw((-0.243, 0.0204, zp), (0, 1, 0), 0.0032), brass())
    # bearing block on the post, axle over the table
    p.add(lathe([(0, 0), (0.0175, 0), (0.0175, 0.0030, 0.0008), (0.0120, 0.0045, 0.0010), (0.0100, 0.030, 0.0010), (0.0112, 0.0335, 0.0008), (0.0112, 0.0450, 0.0010), (0, 0.0450)], (0, ax, zp + 0.0180), (0, 0, 1), 40), brass())
    for i in range(4):
        q = math.radians(45 + 90 * i)
        p.add(screw((0.0145 * math.cos(q), ax + 0.0145 * math.sin(q), zp + 0.0212), (0, 0, 1), 0.0018), steel())
    p.add(cyl(0.0048, 0.105, (0, ax, zp + 0.030), (0, 0, 1), 0.0008, 24), steel())
    p.add(plate(rrect(0.046, 0.046, 0.006, 5, 0, ax), 0.0024, (0, 0, zp + 0.0190), "xy", 0.0007), ir)
    number(p, 14, (-0.22, 0.0086, zp + 0.0190), w=0.030, h=0.0080)
    # ---- hammer, modelled hanging straight down from the axle, then turned into its held position
    n = "hammer"
    M = matrix((0, ax, 0), ("z", -60))
    put = lambda o, m, **k: p.add(place(o, M), m, n, **k)
    ash = beech("esche", tint=(0.78, 0.60, 0.40), wear=1.0)
    put(lathe([(0, -0.0115), (0.0125, -0.0115, 0.001), (0.0125, -0.0085, 0.0008), (0.0105, -0.0075, 0.0008), (0.0105, 0.0075, 0.0008), (0.0125, 0.0085, 0.0008), (0.0125, 0.0115, 0.001), (0, 0.0115)], (0, 0, 0), (0, 0, 1), 32), brass())
    for o in nut((0, 0, 0.0115), (0, 0, 1), 0.0070, 0.0040):
        put(o, steel(), sharp=25)
    put(lathe([(0, -0.036), (0.0088, -0.036, 0.001), (0.0088, -0.013, 0.001), (0.0098, -0.0105, 0.001), (0, -0.0085)], seg=24), brass())
    put(lathe([(0.0, -0.450), (0.0076, -0.450), (0.0078, -0.400, 0.02), (0.0066, -0.330, 0.03), (0.0060, -0.230, 0.03), (0.0070, -0.120, 0.03), (0.0082, -0.052, 0.01), (0.0078, -0.034), (0.0, -0.034)], seg=20, grain="axis"), ash)
    # head: forged steel body, polished striking face in front, brass collars, octagonal waist
    head = [(0, -0.0500), (0.0400, -0.0500, 0.0020), (0.0445, -0.0465, 0.0025), (0.0445, -0.0310, 0.0010), (0.0410, -0.0285, 0.0012), (0.0400, 0.0000, 0.02), (0.0410, 0.0285, 0.0012), (0.0445, 0.0310, 0.0010),
            (0.0445, 0.0440, 0.0015), (0.0425, 0.0490, 0.0030), (0, 0.0500)]
    put(lathe(head, (0, -0.5, 0), (1, 0, 0), 64, density=1.1), metal("schmiedestahl", (0.20, 0.195, 0.19), 0.34, edge=2.6, tarnish=0.5, dark=(0.02, 0.013, 0.009), hue=(0.8, 0.62, 0.5), hammer=(0.012, 0.0003)))
    put(lathe([(0, 0.0494), (0.0405, 0.0494), (0.0405, 0.0498, 0.0002), (0.0385, 0.0503, 0.0002), (0, 0.0506)], (0, -0.5, 0), (1, 0, 0), 48), steel(brushed=0.00002))
    for x in (-0.0285, 0.0285):
        put(ring(0.0422, 0.0019, (x, -0.5, 0), (1, 0, 0), 64, 8), brass())
    put(lathe([(0, -0.462), (0.0150, -0.462), (0.0130, -0.4555, 0.0015), (0.0098, -0.4480, 0.0020), (0.0092, -0.4300, 0.0010), (0, -0.4300)], seg=28), brass())
    # around the waist, readable from the side
    t = wrap(place(text("1,5 kg", 0.0165, (0, 0, 0), "xy", 0.0016, 0.0002, weight=0.0003), rot=("z", 90)), 0.0401)
    put(place(t, (0, -0.5, 0), ("z", -90)), brass_bright(), sharp=30)
    p.pivot(n, (0, ax, 0))
    strike_plate(p, -0.5, 0.020)
    p.finish()


if __name__ == "__main__":
    main({"haengegewicht": haengegewicht, "pendelhammer": pendelhammer},
         {"haengegewicht": show("haengegewicht", ((25, 78), (-40, 66))), "pendelhammer": show("pendelhammer", ((25, 78), (-40, 66)))})
