"""
Fireside bellows on their back. fest: bottom board, nozzle block, nozzle. deckel (body, origin on the hinge): top board with
the target. balg: leather, modelled for the full bellows, folded by the view. Numbers as in src/sim/parts/blasebalg.ts.
"""
from b_kit import *  # noqa: F403

R, CX, FRONT, TIP = 0.08, -0.02, 0.1, 0.04
FULL, THICK, AXIS, NOZZLE = 0.1, 0.012, 0.05, 0.15
FLOOR = 0.0165                                   # top of the bottom board
LOW = FULL - THICK                               # underside of the top board = height of the hinge
FOLDS = 4


def pear(off=0.0, n=44, corner=0.010, stop=None):
    """Outline (x, z) of the boards, moved outwards by off: arc, tangents, round corners at the hinge."""
    r, tip, front = R + off, TIP + off, FRONT + off
    a = math.atan2(tip, front - CX) + math.acos(r / math.hypot(front - CX, tip))
    arc = [(CX + r * math.cos(t), r * math.sin(t)) for t in np.linspace(a, 2 * math.pi - a, n)]
    pts = fillet([(front, -tip, corner), (front, tip, corner)] + arc, 5, True)
    # closed, evenly spaced along the straight sides, so that the leather can be bent there
    out = []
    for p, q in zip(pts, pts[1:] + pts[:1]):
        k = max(1, round(math.dist(p, q) / 0.0085))
        out += [(p[0] + (q[0] - p[0]) * i / k, p[1] + (q[1] - p[1]) * i / k) for i in range(k)]
    if stop is not None:
        out = [(min(x, stop), z) for x, z in out]
    return out


def around(profile, n=44, corner=0.010, stop=None, density=1.0, wobble=None):
    """Closed band along the outline; profile = [(offset outwards, height)] from bottom to top."""
    # The number of points must not depend on the offset: take the outline once and push it along its normals.
    base = np.array(pear(0, n, corner))
    nxt, prv = np.roll(base, -1, 0), np.roll(base, 1, 0)
    t = nxt - prv
    t /= np.linalg.norm(t, axis=1)[:, None]
    nor = np.stack([t[:, 1], -t[:, 0]], 1)
    s = np.r_[0, np.cumsum(np.linalg.norm(nxt - base, axis=1))][:-1]
    rings = []
    for off, y in profile:
        o = np.full(len(base), off)
        if wobble:
            o = o + np.array([wobble(q, y) for q in s])
        p = base + nor * o[:, None]
        if stop is not None:
            p[:, 0] = np.minimum(p[:, 0], stop)
        rings.append([(x, y, z) for x, z in p[::-1]])
    return sweep(rings, [(0, len(base) - 1, 0, density)], caps=False)


def nails(p, y, off, node=None, step=0.0135, skip=None):
    pts = np.array(pear(off) + pear(off)[:1])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    n = round(s[-1] / step)
    for i in range(n):
        q = (i + 0.5) / n * s[-1]
        x, z = np.interp(q, s, pts[:, 0]), np.interp(q, s, pts[:, 1])
        x2, z2 = np.interp(q + 1e-4, s, pts[:, 0]), np.interp(q + 1e-4, s, pts[:, 1])
        d = np.array([z2 - z, 0, -(x2 - x)])
        d /= np.linalg.norm(d)
        if (np.array([x - 0.0, 0, z]) @ d) < 0:
            d = -d
        if skip and skip(x, z):
            continue
        p.add(rivet((x, y, z), tuple(d), 0.0021, 0.0011, 9), brass(), node)


def blasebalg():
    p = Part("blasebalg", px=1536)
    wood, br = walnut(), brass()
    red_leather = leather("leder_rot", (0.215, 0.020, 0.014), rough=0.40, dark=(0.040, 0.006, 0.004), wear=1.1, creases=0.22)
    # ---- bottom board on felt feet
    p.add(plate(pear(), FLOOR - 0.0035, (0, (FLOOR + 0.0035) / 2, 0), "xz", 0.0024, grain=0), wood)
    feet(p, [(-0.072, 0.0), (-0.012, -0.060), (-0.012, 0.060), (0.080, -0.026), (0.080, 0.026)], 0.0075, 0.0040)
    p.add(around([(0.0002, 0.0095), (0.0013, 0.0099), (0.0015, 0.0128), (0.0012, 0.0168), (-0.0012, 0.0186), (-0.0080, 0.0190)]), red_leather, None, 60)
    nails(p, 0.0132, 0.0014)
    # ---- block that carries the nozzle and the hinge
    x0, x1, top = 0.0752, 0.0998, 0.0795
    p.add(box((x1 - x0, top - FLOOR + 0.002, 0.072), ((x0 + x1) / 2, (top + FLOOR - 0.002) / 2, 0), 0.0022, 3, 1), wood)
    p.add(lathe([(0, 0), (0.0205, 0), (0.0205, 0.0016, 0.0006), (0.0190, 0.0026, 0.0008), (0.0140, 0.0030, 0.0010), (0, 0.0030)], (x1 - 0.0002, AXIS, 0), (1, 0, 0), 48), br)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p.add(screw((x1 + 0.0021, AXIS + 0.0166 * math.sin(a), 0.0166 * math.cos(a)), (1, 0, 0), 0.0019), steel())
    L = NOZZLE - x1 - 0.0004
    bore = [(0.0062, L), (0.0058, L - 0.012), (0, L - 0.013)]
    p.add(lathe([(0, 0), (0.0128, 0), (0.0128, 0.0050, 0.0020), (0.0112, 0.0075, 0.0015), (0.0122, 0.0100, 0.0012), (0.0122, 0.0118, 0.0012), (0.0104, 0.0140, 0.0015), (0.0080, L - 0.0100, 0.010), (0.0080, L - 0.0052, 0.0015), (0.0102, L - 0.0036, 0.0013), (0.0102, L - 0.0008, 0.0011), (0.0084, L, 0.0007), bore[0]], (x1, AXIS, 0), (1, 0, 0), 36, 3), br)
    p.add(lathe([bore[0], bore[1], bore[2]], (x1, AXIS, 0), (1, 0, 0), 28), engraved())
    number(p, 22, ((x0 + x1) / 2 + 0.0012, 0.0300, 0.0360), w=0.0165, h=0.0066)
    # leather roll that closes the slit under the hinge, and the hinge itself
    p.add(tube([(0.0880, 0.0838, z) for z in np.linspace(-0.0350, 0.0350, 9)], 0.0066, 14), red_leather, None, 60)
    n = 7
    w = 0.064 / n
    hx, hy = FRONT + 0.0006, LOW
    for i in range(n):
        z = -0.032 + w * (i + 0.5)
        node = "deckel" if i % 2 else None
        p.add(cyl(0.0032, w - 0.0004, (hx, hy, z), (0, 0, 1), 0.0005, 18), br, node)
    for s in (-1, 1):
        p.add(rivet((hx, hy, s * 0.0318), (0, 0, s), 0.0021, 0.0011, 10), steel())
    p.add(plate(rrect(0.0130, 0.064, 0.0015, 3, 0, 0), 0.0014, (x1 + 0.0006, hy - 0.0072, 0), "zy", 0.0004, rot=("x", 90)), br)
    for z in (-0.026, -0.0088, 0.0088, 0.026):
        p.add(screw((x1 + 0.0012, hy - 0.0090, z), (1, 0, 0), 0.0017), steel())
    # ---- leather
    prof, steps = [], 6
    for i in range(FOLDS * steps + 1):
        t = i / (FOLDS * steps)
        # stiffened folds: nearly straight flanks, a soft ridge, a sharp valley
        saw = 1 - abs(2 * ((FOLDS * t) % 1) - 1)
        k = 0.72 * saw + 0.28 * math.sin(math.pi / 2 * saw)
        prof.append((-0.0135 + 0.0125 * (k - 0.10 * max(0, saw - 0.72) / 0.28), FLOOR + (LOW - FLOOR) * t))
    rnd = np.random.default_rng(5)
    waves = [(rnd.uniform(60, 420), rnd.uniform(0, 6.3), rnd.uniform(-40, 40), rnd.uniform(0.25, 1)) for _ in range(9)]

    def crumple(s, y):
        k = abs(math.sin(math.pi * FOLDS * (y - FLOOR) / (LOW - FLOOR)))
        return 0.00030 * k * sum(a * math.sin(f * s + q + g * y) for f, q, g, a in waves)
    p.add(around(prof, 40, stop=0.0790, density=1.0, wobble=crumple), red_leather, "balg", 75)
    p.pivot("balg", (0, 0, 0))
    # ---- top board
    d = "deckel"
    p.add(plate(pear(), THICK, (0, FULL - THICK / 2, 0), "xz", 0.0024, grain=0), wood, d)
    p.add(around([(-0.0080, LOW - 0.0022), (-0.0012, LOW - 0.0018), (0.0012, LOW - 0.0002), (0.0015, LOW + 0.0034), (0.0013, LOW + 0.0064), (0.0002, LOW + 0.0068)]), red_leather, d, 60)
    nails(p, LOW + 0.0034, 0.0014, d, skip=lambda x, z: x > 0.092)
    inlay = [(x, FULL - 0.00005, z) for x, z in pear(-0.0095, 40, 0.006)]
    p.add(tube(inlay, 0.0008, 6, closed=True), br, d)
    target(p, (CX, FULL + 0.0002, 0), 0.0440, d)
    for x, z in ((0.080, 0.022), (0.080, -0.022), (0.056, 0.0)):
        p.add(screw((x, FULL - 0.0002, z), r=0.0026, h=0.0007), br, d)
    p.pivot(d, (FRONT, LOW, 0))
    p.finish()


if __name__ == "__main__":
    main({"blasebalg": blasebalg}, {"blasebalg": show("blasebalg", ((38, 60), (-140, 64)))})
