"""
Two baskets on one rope. Nodes: korb1, korb2 (bodies, origin on the floor of the basket), rolle1, rolle2 (wheels), ring1,
ring2 (rings above the baskets, moved by the view). Rope and cords are made by the view.
"""
from b_kit import *  # noqa: F403
from b_seilteile import sheave

WHEEL = (0.222, 0.785, 0.028)      # |x|, y of the axles, radius at which the rope runs
HX, HZ = 0.092, 0.085
RING = 0.172                       # height of the ring above the floor of the basket


@cached
def wicker(name="weide"):
    """Woven willow: stakes with weavers going over and under them. u runs along the weavers, v up the stakes (layer L)."""
    s = Sh(name)
    u, v, _ = s.xyz(s.uv("M"))
    stake, rod = 0.0105, 0.0032
    a, b = s.math("DIVIDE", u, stake), s.math("DIVIDE", v, rod)
    row = s.math("FLOOR", b)
    odd = s.math("PINGPONG", row, 1.0)
    # weavers bulge where they pass in front of a stake; every other row is shifted by one stake
    wave = s.math("SINE", s.mul(s.add(a, odd), math.pi))
    t = s.sub(s.math("FRACT", b), 0.5)
    barrel = s.math("SQRT", s.max(s.sub(1.0, s.mul(s.mul(t, t), 3.9)), 0.0))
    h = s.add(s.mul(barrel, 0.55), s.mul(s.mul(wave, barrel), 0.45))
    st = s.abs(s.sub(s.math("FRACT", s.add(a, 0.5)), 0.5))
    stakes = s.mul(s.ramp(st, 0.17, 0.05), 0.42)
    h = s.max(h, stakes)
    tone = s.noise(0.004, 2, coord=s.vec(s.mul(u, 0.25), s.mul(row, 0.02), 0), seed=3)
    col = s.mix((0.34, 0.185, 0.075), (0.60, 0.385, 0.185), s.ramp(tone, 0.3, 0.7))
    fibre = s.noise(0.0007, 2, coord=s.uv("M"), stretch=(18, 1, 1), seed=4)
    col = s.shade(col, s.add(0.80, s.mul(fibre, 0.4)))
    col = s.mix((0.045, 0.022, 0.010), col, s.ramp(h, -0.02, 0.42))
    c = s.ramp(s.cavity(0.012), 0.25, 0.9)
    col = s.mix(col, (0.05, 0.026, 0.012), s.mul(c, 0.55))
    return s.out(col, s.add(0.46, s.mul(fibre, 0.18)), 0.0, s.bump(h, 0.0019, s.bump(fibre, 0.00006)))


def braid(p, path, r, node, closed=False):
    """Border of two rods laid around each other."""
    pts = np.array(spline(path, 6, closed))
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    n = max(12, int(d[-1] / 0.0042))
    s = np.linspace(0, d[-1], n)
    q = np.stack([np.interp(s, d, pts[:, k]) for k in range(3)], 1)
    t = np.gradient(q, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    up = np.array([0, 1.0, 0])
    a = np.cross(t, up)
    bad = np.linalg.norm(a, axis=1) < 0.2
    a[bad] = np.cross(t[bad], [1.0, 0, 0])
    a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(t, a)
    rod = beech("rute", tint=(0.66, 0.50, 0.28), wear=0.5)
    for k in (0, 1):
        w = 2 * math.pi * s / 0.017 + math.pi * k
        p.add(tube([tuple(x) for x in q + r * 0.62 * (np.cos(w)[:, None] * a + np.sin(w)[:, None] * b)], r * 0.72, 5), rod, node, 60)


def basket(p, side, at):
    """side -1: the one that starts at the top, low rim all around; +1: open towards +X. The high wall faces the post."""
    n = "korb1" if side < 0 else "korb2"
    x0, y0, _ = at
    w = wicker()
    A = lambda x, y, z: (x0 + x, y0 + y, z)
    t = 0.0046
    floor = plate(rrect(2 * HX - 0.004, 2 * HZ, 0.010, 5, x0, 0), 0.0070, (0, y0 - 0.0037, 0), "xz", 0.0022)
    p.add(floor, w, n, 50)
    inner = -side * (HX - t / 2)
    # high wall
    wall = fillet([(-HZ + 0.002, -0.002), (HZ - 0.002, -0.002), (HZ - 0.002, 0.1, 0.022), (-HZ + 0.002, 0.1, 0.022)], 7, True)
    p.add(place(plate(wall, t, (0, 0, 0), "zy", 0.0016, grain=2), A(inner, 0, 0)), w, n, 50)
    # sides sweep down from the high wall to the low rim
    top = [(-side * (HX - 0.004), 0.094), (-side * (HX - 0.016), 0.084), (-side * (HX - 0.036), 0.052), (-side * (HX - 0.062), 0.0335), (0.0, 0.0300), (side * (HX - 0.006), 0.0300)]
    curve = list(spline([(x, y, 0) for x, y in top], 5))
    for z in (-1, 1):
        out = [(-side * (HX - 0.004), -0.002)] + [(q[0], q[1]) for q in curve] + [(side * (HX - 0.006), -0.002)]
        out = out if side > 0 else out[::-1]
        p.add(place(plate(out, t, (0, 0, 0), "xy", 0.0014, grain=0), A(0, 0, z * (HZ - t / 2))), w, n, 50)
        braid(p, [A(q[0], q[1] + 0.0006, z * (HZ - t / 2)) for q in curve[::3] + [curve[-1]]], 0.0031, n)
    if side < 0:
        o = plate(fillet([(-HZ + 0.004, -0.002), (HZ - 0.004, -0.002), (HZ - 0.004, 0.030), (-HZ + 0.004, 0.030)], 2, True), t, (0, 0, 0), "zy", 0.0014, grain=2)
        p.add(place(o, A(side * (HX - t / 2), 0, 0)), w, n, 50)
        braid(p, [A(side * (HX - t / 2), 0.0306, z) for z in (-HZ + 0.004, -0.03, 0.03, HZ - 0.004)], 0.0031, n)
    else:
        # smooth sill where the load rolls out
        p.add(place(box((0.0050, 0.0074, 2 * HZ - 0.004), (0, 0, 0), 0.0018), A(HX - 0.0045, -0.0037, 0)), walnut(), n)
    hw = [(-HZ + 0.003, 0.0), (-HZ + 0.003, 0.080), (-HZ + 0.010, 0.0945), (-HZ + 0.026, 0.1), (0, 0.1), (HZ - 0.026, 0.1), (HZ - 0.010, 0.0945), (HZ - 0.003, 0.080), (HZ - 0.003, 0.0)]
    braid(p, [A(inner, y, z) for z, y in hw], 0.0032, n)
    # leather straps with a ring at every corner for the cords
    for x, y in ((inner, 0.082), (side * (HX - 0.010), 0.023)):
        for z in (-1, 1):
            p.add(place(plate(rrect(0.0110, 0.0200, 0.003, 2), 0.0016, (0, 0, 0), "xy", 0.0005), A(x if abs(x) < HX - 0.006 else x + side * 0.004, y, z * (HZ + 0.0004))), leather("leder_braun", (0.17, 0.070, 0.028), dark=(0.03, 0.012, 0.006)), n)
            p.add(rivet(A(x if abs(x) < HX - 0.006 else x + side * 0.004, y - 0.0050, z * (HZ + 0.0012)), (0, 0, z), 0.0018, 0.0008), brass(), n)
            p.add(ring(0.0036, 0.0009, A(x if abs(x) < HX - 0.006 else x + side * 0.004, y + 0.0095, z * (HZ + 0.0014)), (0, 0, 1), 14, 5), brass(), n)
    p.pivot(n, at)


def flaschenzug():
    p = Part("flaschenzug", px=1536)
    wood, br = walnut(), brass()
    # foot, post, beam
    p.add(moulding((0.118, 0.0195, 0.168), (0, 0.0006, 0), 0.0045, 0.008), wood)
    feet(p, [(-0.045, -0.065), (-0.045, 0.065), (0.045, -0.065), (0.045, 0.065)], 0.008, 0.0014)
    rings = []
    for y, k in [(0.0195, 1.0), (0.075, 1.0), (0.082, 0.84), (0.088, 0.84), (0.095, 1.0), (0.690, 1.0), (0.697, 0.84), (0.703, 0.84), (0.710, 1.0), (0.7610, 1.0)]:
        a, c = 0.0190 * k, 0.0042 * k
        rings.append([(a, y, a - c), (a - c, y, a), (-a + c, y, a), (-a, y, a - c), (-a, y, -a + c), (-a + c, y, -a), (a - c, y, -a), (a, y, -a + c)])
    p.add(sweep(rings, [(0, 1, 0, 1.0), (2, 3, 0, 1.0), (4, 5, 0, 1.0), (6, 7, 0, 1.0)], split=0.25), wood, None, 25)
    p.add(plate(rrect(0.056, 0.056, 0.006, 5), 0.0050, (0, 0.0220, 0), "xz", 0.0012), br)
    p.add(plate(rrect(0.044, 0.044, 0.005, 5), 0.0220, (0, 0.0350, 0), "xz", 0.0012), br)
    for sx, sz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        p.add(screw((sx * 0.0220, 0.0360, sz * 0.0220), (sx, 0, sz), 0.0030), steel())
    hw = 0.2885
    arch = fillet([(-hw, 0.7625, 0.010), (-0.060, 0.7605, 0.03), (0.060, 0.7605, 0.03), (hw, 0.7625, 0.010), (hw, 0.7800, 0.014), (0.262, 0.7985, 0.010), (-0.262, 0.7985, 0.010), (-hw, 0.7800, 0.014)], 6, True)
    for z in (-0.0147, 0.0147):
        p.add(plate(arch, 0.0105, (0, 0, z), "xy", 0.0016, grain=0), wood)
    for x in (0.0, -0.110, 0.110):
        p.add(box((0.036 if x == 0 else 0.020, 0.030, 0.0190), (x, 0.7800, 0), 0.0006), wood)
        for s in (-1, 1):
            p.add(screw((x, 0.7800, s * 0.0199), (0, 0, s), 0.0032), br)
    for i, x in ((1, -WHEEL[0]), (2, WHEEL[0])):
        sheave(p, (x, WHEEL[1], 0), WHEEL[2], 0.0145, f"rolle{i}")
        for s in (-1, 1):
            p.add(plate(rrect(0.030, 0.030, 0.006, 3, x, WHEEL[1] - 0.004), 0.0016, (0, 0, s * 0.0204), "xy", 0.0005), br)
            for o in nut((x, WHEEL[1], s * 0.0210), (0, 0, s), 0.0052, 0.0030):
                p.add(o, steel(), None, 25)
            for dx in (-0.0105, 0.0105):
                p.add(rivet((x + dx, WHEEL[1] - 0.0145, s * 0.0212), (0, 0, s), 0.0015, 0.0006), steel())
    # iron braces under the beam
    flat = [(0.0018, 0.0070), (0.0024, 0.0062), (0.0024, -0.0062), (0.0018, -0.0070), (-0.0018, -0.0070), (-0.0024, -0.0062), (-0.0024, 0.0062), (-0.0018, 0.0070)]
    for sg in (-1, 1):
        pts = [(sg * (0.0205 + 0.105 * t ** 2.0), 0.640 + 0.1195 * t ** 0.62, 0) for t in np.linspace(0, 1, 18)]
        p.add(tube(pts, 1.0, shape=flat), blued())
        c = (sg * 0.054, 0.716)
        cu = [(c[0] + sg * 0.0145 * (1 - 0.72 * t) * math.cos(0.4 + 10 * t), c[1] + 0.0145 * (1 - 0.72 * t) * math.sin(0.4 + 10 * t), 0) for t in np.linspace(0, 1, 32)]
        p.add(tube(cu, 1.0, shape=[(a * 0.62, b * 0.8) for a, b in flat]), blued())
        p.add(screw((sg * 0.0215, 0.652, 0), (sg, 0, 0), 0.0030), br)
    # gate at the far side: slatted frame on a runner
    gx = 0.346
    p.add(moulding((0.290, 0.0105, 0.0260), (0.200, 0.0003, 0), 0.0025, 0.004), wood)
    p.add(moulding((0.020, 0.0125, 0.1690), (gx, 0.0002, 0), 0.0025, 0.004), wood)
    feet(p, [(gx, -0.070), (gx, 0.070)], 0.006, 0.0010)
    for z in (-0.0775, 0.0775):
        p.add(plate(rrect(0.0148, 0.388, 0.003, 4, -z, 0.206), 0.0080, (gx, 0, 0), "zy", 0.0014, grain=1), wood)
    for y in (0.0190, 0.3930):
        p.add(plate(rrect(0.1410, 0.0140, 0.001, 2, 0, y), 0.0076, (gx, 0, 0), "zy", 0.0010, grain=2), wood)
    for i in range(6):
        z = -0.0585 + i * 0.0234
        p.add(plate(rrect(0.0120, 0.362, 0.002, 2, z, 0.206), 0.0046, (gx, 0, 0), "zy", 0.0011, grain=1), beech("buche_latte"))
        for y in (0.0190, 0.3930):
            p.add(rivet((gx - 0.0037, y, z), (-1, 0, 0), 0.0016, 0.0007), br)
            p.add(rivet((gx + 0.0037, y, z), (1, 0, 0), 0.0016, 0.0007), br)
    for z in (-1, 1):
        p.add(plate(rrect(0.0165, 0.0165, 0.003, 4, z * 0.0772, 0.3925), 0.0094, (gx, 0, 0), "zy", 0.0006), br)
    p.add(plate(rrect(0.130, 0.0185, 0.003, 4, 0, 0.3930), 0.0092, (gx, 0, 0), "zy", 0.0010), cream(chips=1.4))
    p.add(place(text("AUSGANG", 0.0125, (0, 0, 0), "zy", 0.0002, spacing=1.15, density=1.4), (gx + 0.0047, 0.3930, 0)), red(chips=0.4))
    number(p, 8, (0, 0.0112, 0.0838), w=0.032, h=0.0085)
    # rings above the baskets
    for i, (x, y) in ((1, (-0.25, 0.4)), (2, (0.25, 0.05))):
        p.add(ring(0.0105, 0.0022, (x, y + RING, 0), (0, 0, 1), 28, 8), br, f"ring{i}")
        p.pivot(f"ring{i}", (x, y + RING, 0))
    basket(p, -1, (-0.25, 0.4, 0))
    basket(p, 1, (0.25, 0.05, 0))
    p.finish()


if __name__ == "__main__":
    main({"flaschenzug": flaschenzug}, {"flaschenzug": show("flaschenzug", ((25, 72), (-35, 60)))})
