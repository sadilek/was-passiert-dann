"""
Long-spouted watering can in a tipping fork. Nodes: platte, kanne (bodies); klinke (the latch that holds the can, turned by
the plate) and wasser (the level inside, which stays horizontal while the can tips) are moved by the view.
Run: pipeline/.venv/bin/python pipeline/parts/d_giesskanne.py [--nur-bild|--ohne-bild]     (ENTWURF=1: shapes only)
"""
from b_kit import *  # noqa: F403

# Same numbers as in src/sim/parts/giesskanne.ts: pivot, and the rose as seen from there with the can at rest.
PX, PY = -0.01, 0.17
TIP = (0.2 * math.cos(math.radians(35)), 0.2 * math.sin(math.radians(35)))
R, LOW, HIGH = 0.0405, -0.050, 0.045
# latch: pivot in the part
KX, KY = -0.0790, 0.0920


def garland():
    """Daisies on a winding stem all around the can, painted by hand between two cream lines."""
    w, h, n = 4096, 896, 7
    cw = w * 3 / n

    def leaf(d, x, y, ang, length, wid, fill=255):
        a = math.radians(ang)
        rim = [(t, wid * math.sin(math.pi * t ** 0.8) ** 0.8) for t in np.linspace(0, 1, 13)]
        d.polygon([(x + length * t * math.cos(a) - q * math.sin(a), y + length * t * math.sin(a) + q * math.cos(a)) for t, q in rim + [(t, -q) for t, q in rim[::-1]]], fill=fill)

    def white(d, im):
        W, H = im.size
        wave = lambda x: H * 0.5 + H * 0.17 * math.sin(2 * math.pi * x / cw)
        d.line([(x, wave(x)) for x in range(0, W + 12, 12)], fill=235, width=20, joint="curve")
        for i in range(n):
            x0 = (i + 0.5) * cw
            for k in range(6):
                x = x0 + (k - 2.5) * cw / 6.6
                if 1 <= k <= 4:
                    leaf(d, x, wave(x), (-62 if k % 2 else 58) + 10 * (k - 2.5), 260, 62)
        for i in range(n + 1):
            x, y = i * cw, H * 0.5
            d.ellipse([x - 285, y - 285, x + 285, y + 285], fill=0)
            for k in range(12):
                leaf(d, x + 60 * math.cos(math.radians(30 * k)), y + 60 * math.sin(math.radians(30 * k)), 30 * k + 4 * (k % 3), 225, 56)

    def yellow(d, im):
        W, H = im.size
        for i in range(n + 1):
            d.ellipse([i * cw - 88, H * 0.5 - 88, i * cw + 88, H * 0.5 + 88], fill=255)
    f, g = stamp("kranz", w, h, white), stamp("kranz_gelb", w, h, yellow)

    def picture(s, base):
        x, y, z = s.xyz(s.P)                      # Blender axes: z up, -y towards the player
        x = s.sub(x, PX)
        on = s.band(s.sub(s.math("SQRT", s.add(s.mul(x, x), s.mul(y, y))), R + 0.0004), 0.0010, 0.0003)
        t = s.add(s.mul(s.math("ARCTAN2", x, s.mul(y, -1.0)), 0.5 / math.pi), 0.5 / n)
        v = s.add(s.mul(s.sub(z, PY - 0.0020), 1 / 0.0540), 0.5)
        inside = s.mul(s.band(s.sub(v, 0.5), 0.49, 0.005), on)
        k = s.mul(s.image(f, s.vec(t, v), True), inside)
        for q in (0.0300, -0.0340):
            k = s.max(k, s.mul(on, s.band(s.sub(z, PY + q), 0.0007, 0.0003)))
        worn = s.ramp(s.noise(0.0026, 5, 0.7, seed=31), 0.74, 0.60)
        col = s.mix(base, tuple(min(1.0, x_ * 1.1) for x_ in CREAM), s.mul(k, worn))
        return s.mix(col, (0.66, 0.34, 0.035), s.mul(s.mul(s.image(g, s.vec(t, v), True), inside), worn))
    return picture


def body_lack(): return tin("lack_kanne", tuple(x * 0.92 for x in PETROL), garland(), rough=0.17, chips=0.9, under=(0.30, 0.28, 0.25), edge_d=0.0006)


def giesskanne():
    p = Part("giesskanne", px=1024, floor=True)
    c = lambda *q: (PX + q[0], PY + q[1], q[2] if len(q) > 2 else 0.0)
    lack, br = body_lack(), brass()

    # ------------------------------------------------------------------ stand
    p.add(moulding((0.138, 0.0118, 0.110), (-0.035, 0.0004, 0), 0.0035, 0.007), walnut())
    feet(p, [(-0.088, -0.040), (-0.088, 0.040), (0.018, -0.040), (0.018, 0.040)], 0.006, 0.0012)
    iron_ = cast_iron()
    for s in (-1, 1):
        cheek = fillet([(PX - 0.030, 0.0115), (PX + 0.030, 0.0115), (PX + 0.030, 0.0170, 0.003), (PX + 0.0100, 0.0420, 0.030), (PX + 0.0062, 0.1000, 0.050),
                        (PX + 0.0075, PY - 0.0120, 0.012), (PX + 0.0122, PY - 0.0040, 0.006), (PX + 0.0122, PY + 0.0120, 0.0118), (PX - 0.0122, PY + 0.0120, 0.0118), (PX - 0.0122, PY - 0.0040, 0.006),
                        (PX - 0.0075, PY - 0.0120, 0.012), (PX - 0.0062, 0.1000, 0.050), (PX - 0.0100, 0.0420, 0.030), (PX - 0.030, 0.0170, 0.003)], 5, True)
        p.add(plate(cheek, 0.0066, (0, 0, s * 0.0545), "xy", 0.0011, grain=1), iron_)
        p.add(lathe([(0, 0), (0.0088, 0), (0.0088, 0.0022, 0.0008), (0.0056, 0.0034, 0.0012), (0.0044, 0.0048, 0.0010), (0, 0.0050)], (PX, PY, s * 0.0574), (0, 0, s), 32, 3), br)
        for x in (-0.0215, 0.0215):
            p.add(screw((PX + x, 0.0190, s * 0.0578), (0, 0, s), 0.0020), steel())
    p.add(cyl(0.0032, 0.104, (PX, 0.040, -0.052), (0, 0, 1), 0.0004, 18), br)
    for s in (-1, 1):
        p.add(lathe([(0, 0), (0.0060, 0), (0.0060, 0.0026, 0.0008), (0.0040, 0.0046, 0.0010), (0, 0.0046)], (PX, 0.040, s * 0.0512), (0, 0, -s), 24, 2), br)
    number(p, 23, (-0.066, 0.0066, 0.0540), w=0.026, h=0.0070)

    # stand of the latch: two cheeks with the guide of the plate's rod between them
    for s in (-1, 1):
        st = fillet([(KX - 0.0200, 0.0115), (KX + 0.0110, 0.0115), (KX + 0.0110, 0.0165, 0.002), (KX + 0.0058, 0.0290, 0.016), (KX + 0.0050, KY + 0.0050, 0.0049), (KX - 0.0050, KY + 0.0050, 0.0049),
                     (KX - 0.0130, 0.0750, 0.010), (KX - 0.0200, 0.0730, 0.003)], 5, True)
        p.add(plate(st, 0.0030, (0, 0, s * 0.0085), "xy", 0.0007, grain=1), iron_)
        p.add(lathe([(0, 0), (0.0034, 0), (0.0034, 0.0012, 0.0004), (0, 0.0017)], (KX, KY, s * 0.0100), (0, 0, s), 16, 2), br)
    p.add(cyl(0.0014, 0.017, (KX, KY, -0.0085), (0, 0, 1), 0.0002, 10), steel())
    p.add(cyl(0.0064, 0.0145, (KX - 0.0135, 0.067, -0.00725), (0, 0, 1), 0.0006, 24), br)

    # ------------------------------------------------------------------ latch
    hook = fillet([(KX - 0.0038, KY - 0.0290, 0.0036), (KX + 0.0038, KY - 0.0290, 0.0036), (KX + 0.0046, KY, 0.010), (KX + 0.0034, KY + 0.0270, 0.010), (KX + 0.0034, KY + 0.0305, 0.001),
                   (KX + 0.0185, KY + 0.0305, 0.001), (KX + 0.0165, KY + 0.0360, 0.004), (KX - 0.0010, KY + 0.0395, 0.006), (KX - 0.0040, KY + 0.0320, 0.010), (KX - 0.0046, KY, 0.010)], 5, True)
    p.add(plate(hook, 0.0062, (0, 0, 0), "xy", 0.0010, grain=1), brass_bright(), "klinke")
    p.pivot("klinke", (KX, KY, 0))

    # ------------------------------------------------------------------ can, around its pivot
    n = "kanne"
    p.pivot(n, (PX, PY, 0))
    p.add(lathe([(0, LOW + 0.0015), (0.0350, LOW + 0.0015), (0.0360, LOW, 0.0004), (R - 0.0008, LOW, 0.0008), (R - 0.0004, LOW + 0.008), (R + 0.0008, HIGH), (R - 0.0004, HIGH + 0.0004), (R - 0.0018, LOW + 0.004, 0.002), (0, LOW + 0.004)],
                c(0, 0), seg=72, fil=3, density=1.25), lack, n)
    for h, r in ((LOW + 0.0065, 0.0013), (HIGH - 0.0010, 0.0016)):
        p.add(ring(R + 0.0006 + 0.0004 * (h > 0), r, c(0, h), seg=72, sides=10), br, n)
    # half cover with a rolled edge towards the opening
    dome = [(0, 0.0620), (0.012, 0.0610, 0.01), (0.028, 0.0555, 0.02), (R - 0.0004, HIGH), (R - 0.0020, HIGH), (0.0272, 0.0538, 0.02), (0.012, 0.0594, 0.01), (0, 0.0604)]
    o = place(lathe(dome, seg=72, fil=4, density=1.2), c(0, 0))
    p.add(cut(o, box((0.10, 0.05, 0.10), c(-0.050 + 0.006, 0.055), 0), keep_uv=True), lack, n, 50)
    arc_ = []
    for t in np.linspace(-1, 1, 33):
        z = t * math.sqrt((R - 0.0006) ** 2 - 0.006 ** 2)
        r = math.hypot(z, 0.006)
        y = np.interp(r, [0, 0.012, 0.028, R], [0.0618, 0.0606, 0.0552, HIGH + 0.0002])
        arc_.append(c(0.006, float(y), z))
    p.add(tube(arc_, 0.0013, 8), br, n)

    # spout: from low down in the body up to the rose, which looks slightly down once the can has tipped
    d = np.array([math.cos(math.radians(6)), math.sin(math.radians(6))])
    neck = np.array(TIP) - d * 0.0165
    path = spline([c(0.030, -0.036), c(0.0440, -0.0240), c(0.0640, 0.0040), c(0.0880, 0.0420), c(0.1130, 0.0790), c(0.1310, 0.1020), c(*(neck - d * 0.006)), c(*neck)], 7)
    q = np.linspace(0, 1, len(path))
    p.add(tube(path, 0.0108 - 0.0056 * q ** 0.75, 20, density=1.2), lack, n)
    t0 = np.array(path[7]) - np.array(path[4])
    p.add(ring(0.0111, 0.0013, tuple(path[6]), tuple(t0 / np.linalg.norm(t0)), 36, 8), br, n)
    D = (d[0], d[1], 0)
    p.add(lathe([(0, -0.0190), (0.0066, -0.0190), (0.0066, -0.0150, 0.0006), (0.0060, -0.0135), (0.0085, -0.0080, 0.006), (0.0158, -0.0030, 0.002), (0.0172, -0.0022, 0.0006), (0.0172, 0.0002, 0.0006), (0.0156, 0.0004), (0.0080, 0.0016, 0.01), (0, 0.0020)],
                c(*TIP), D, 40, 3, density=1.3), brass_bright(), n)
    dark = engraved()
    for k, r, h in ((1, 0, 0.0021), (6, 0.0048, 0.0020), (12, 0.0096, 0.0015), (18, 0.0138, 0.0009)):
        for i in range(k):
            a = 2 * math.pi * (i + 0.5 * (k == 12)) / k
            side = np.array([-D[1], D[0], 0]) * math.cos(a) * r + np.array([0, 0, 1]) * math.sin(a) * r
            at = np.array(c(*TIP)) + side + np.array(D) * h
            p.add(lathe([(0.0009, 0), (0, 0.00015)], tuple(at), D, 7, 0), dark, n, 80)
    # strut between cover and spout
    a, b = c(0.0330, 0.0500), c(0.1010, 0.0615)
    p.add(tube([a, tuple((np.array(a) + b) / 2 + [0, 0.0012, 0]), b], 0.0019, 10), br, n)
    p.add(ring(0.0072, 0.0014, c(0.1010, 0.0610), (0.56, 0.83, 0), 28, 8), br, n)
    p.add(rivet(a, (0.3, 1, 0), 0.0040, 0.0022, 14), br, n)

    # hoop handle: a flat brass strap with a turned walnut grip
    hp = spline([c(0.0180, 0.0585), c(0.0080, 0.0690), c(-0.0180, 0.0735), c(-0.0480, 0.0690), c(-0.0720, 0.0510), c(-0.0830, 0.0220), c(-0.0780, -0.0070), c(-0.0610, -0.0250), c(-0.0385, -0.0290)], 7)
    flat = [(0.45 * math.cos(t), math.sin(t)) for t in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
    p.add(tube(hp, 0.0046, shape=flat), br, n)
    g = np.array(hp[14:34])
    w = np.linspace(0, 1, len(g))
    p.add(tube(g, 0.0044 + 0.0026 * np.sin(math.pi * np.clip(w, 0.0, 1)) ** 0.45, 16), walnut("nussbaum_griff", tint=(0.36, 0.27, 0.20)), n)
    for i, s in ((14, 1), (33, -1)):
        t = np.array(hp[i + 1]) - np.array(hp[i - 1])
        p.add(lathe([(0, -0.0012), (0.0060, -0.0012, 0.0004), (0.0060, 0.0012, 0.0004), (0, 0.0012)], tuple(hp[i]), tuple(t / np.linalg.norm(t)), 24, 2), br, n)
    p.add(rivet(c(0.0180, 0.0590), (0.15, 1, 0), 0.0058, 0.0030, 16), br, n)
    p.add(rivet(c(-R + 0.0004, -0.0290), (-1, 0, 0), 0.0062, 0.0034, 16), br, n)

    # trunnions and the tongue under the latch
    for s in (-1, 1):
        p.add(lathe([(0, -0.003), (0.0105, -0.003), (0.0105, 0.0022, 0.0008), (0.0056, 0.0044, 0.0016), (0.0040, 0.0060, 0.0006), (0.0040, 0.0150, 0.0004), (0, 0.0150)], c(0, 0, s * (R - 0.0006)), (0, 0, s), 28, 3), br, n)
    p.add(plate(rrect(0.024, 0.012, 0.003, 4, PX - R - 0.0070, 0), 0.0024, (0, PY - 0.0486, 0), "xz", 0.0006), steel(), n)

    p.add(cyl(R - 0.0021, 0.0006, c(0, 0.0180), bevel=0, seg=48), raw("wasser", (0.010, 0.030, 0.034), 0.04), "wasser")
    p.pivot("wasser", c(0, 0.0180))
    strike_plate(p, -0.15, 0.047)
    p.finish()


if __name__ == "__main__":
    main({"giesskanne": giesskanne}, {"giesskanne": show("giesskanne", ((25, 60), (-50, 60)))})
