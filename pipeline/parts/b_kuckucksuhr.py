"""
Black Forest clock that stands on the table, its door at the ground. kuckuck (body): bird on its sledge. Moved by the
view: tuer1/tuer2 (the wings of the door, at −Z and +Z), zeiger (hand, shows XII), zapfen1/zapfen2 (pine cone weights, at
the top of their chains), feder (spring behind the sledge, modelled fully drawn out). Numbers as in
src/sim/parts/kuckucksuhr.ts and src/render/views/kuckucksuhr.ts.
"""
from b_kit import *  # noqa: F403

BASE, SIDE, WALL = 0.012, 0.095, 0.068           # top of the plinth, half width of plinth and roof, outside of the side walls
BACK, FRONT = -0.066, 0.060                      # outside of the back wall and of the front board
EAVE, TOP, REACH = 0.1905, 0.2895, 0.0945        # outer face of the roof at its edge and at the ridge
SLOPE = math.degrees(math.atan2(TOP - EAVE, REACH))
RUN = math.hypot(TOP - EAVE, REACH)
DW, D0, D1 = 0.0336, 0.0128, 0.0872              # door: half width, sill, top
CY, CR = 0.1385, 0.0365                          # dial
WZ, HIGH = 0.0832, 0.1500                        # weights: distance from the middle, height of their middle when wound up
SPRING, SY = (-0.0560, 0.1470), 0.0200           # rear end of the spring, front end when the bird is out; its axis


# ------------------------------------------------------------------------------------------------------- materials


def leafy(name="laub"):
    """Limewood, carved and stained green by hand; the knife edges are rubbed back to the wood."""
    s = Sh(name)
    e = s.ramp(s.add(s.edge(0.0016), s.mul(s.sub(s.noise(0.003, 4), 0.5), 0.7)), 0.36, 0.80)
    c = s.ramp(s.add(s.cavity(0.004), s.mul(s.sub(s.noise(0.005, 3), 0.5), 0.4)), 0.25, 0.85)
    green = s.mix((0.050, 0.060, 0.018), (0.150, 0.125, 0.034), s.ramp(s.noise(0.012, 4, seed=3), 0.35, 0.7))
    col = s.mix(green, (0.40, 0.25, 0.11), s.mul(e, 0.75))
    col = s.mix(col, (0.010, 0.014, 0.006), s.mul(c, 0.8))
    return s.out(col, s.lerp(0.42, 0.75, c), 0.0, s.bump(s.noise(0.0011, 2, stretch=(1, 1, 4)), 0.00012))


def plumage(name="gefieder"):
    """Painted wood: slate blue above, cream with dark bars below, as on the real bird."""
    s = Sh(name)
    x, _, z = s.xyz(s.P)                          # Blender axes: z is up
    # belly below a line that rises towards the throat
    line = s.sub(z, s.add(0.0385, s.mul(x, 0.42)))
    line = s.add(line, s.mul(s.sub(s.noise(0.004, 3), 0.5), 0.0035))
    belly = s.ramp(line, 0.0006, -0.0006)
    blue = s.mix((0.050, 0.105, 0.150), (0.090, 0.165, 0.215), s.ramp(s.noise(0.010, 4, seed=2), 0.35, 0.7))
    wave = s.add(z, s.add(s.mul(x, -0.35), s.mul(s.sub(s.noise(0.006, 2, seed=5), 0.5), 0.0022)))
    bars = s.mul(s.ramp(s.math("SINE", s.mul(wave, 2 * math.pi / 0.0043)), 0.35, 0.75), s.ramp(s.noise(0.0016, 2, stretch=(1, 1, 1), seed=4), 0.30, 0.52))
    cream_ = s.mix((0.68, 0.56, 0.38), (0.055, 0.050, 0.050), s.mul(bars, 0.85))
    col = s.mix(blue, cream_, belly)
    e = s.ramp(s.add(s.edge(0.0022), s.mul(s.sub(s.noise(0.006, 4, seed=7), 0.5), 0.9)), 0.60, 0.70)
    col = s.mix(col, (0.36, 0.22, 0.10), s.mul(e, 0.9))
    c = s.ramp(s.cavity(0.004), 0.3, 0.9)
    col = s.mix(col, (0.012, 0.012, 0.012), s.mul(c, 0.7))
    return s.out(col, s.lerp(s.add(0.26, s.mul(s.noise(0.01, 3), 0.14)), 0.7, s.max(e, c)), 0.0, s.bump(s.noise(0.0009, 2, stretch=(4, 1, 1)), 0.00005))


# ------------------------------------------------------------------------------------------------------ components


def leaf(L, W, lobes=3, curl=0.18, dome=0.16):
    """Carved leaf: midrib along +X from the origin, faces +Y. Lobed edge, grooved rib, falling tip."""
    ks = (-1, -0.58, -0.15, 0, 0.15, 0.58, 1)
    rings = []
    n = 6 * lobes + 1
    for i in range(n):
        t = i / (n - 1)
        w = W * (math.sin(math.pi * min(1, 0.05 + 0.93 * t ** 1.15)) ** 0.60) * (0.66 + 0.42 * abs(math.sin(math.pi * (lobes * t + 0.12))) ** 0.7) + 0.0002
        x, drop = L * t, -curl * L * t * t
        vein = math.cos(2 * math.pi * (lobes * t + 0.15))
        top = [(x + 0.10 * L * abs(k) * (1 - t), drop + dome * w * (1 - k * k) - (0.00075 * math.sin(math.pi * t) if k == 0 else 0) + (0.00035 * vein if abs(k) == 0.58 else 0), k * w) for k in ks]
        rings.append(top + [(x, drop - 0.0012, 0.75 * w), (x, drop - 0.0012, -0.75 * w)])
    return sweep(rings, [(0, 8, 0, 1.0)])


def bead(r, at, seg=8, stretch=(1, 1, 1)):
    n = max(3, seg // 2)
    return place(lathe([(r * math.sin(math.pi * i / n), -r * math.cos(math.pi * i / n)) for i in range(n + 1)], seg=seg, fil=0), at, scale=stretch)


def spray(p, at, angle, L, W, mat, tilt=8.0, **k):
    """Leaf on the front (faces +X) that points to `angle`: 0 = up, clockwise as you look at it."""
    o = leaf(L, W, **k)
    o.data.transform(Matrix.Rotation(math.radians(tilt), 4, "Z"))
    a = math.radians(angle)
    d, n = Vector((0, math.cos(a), -math.sin(a))), Vector((1, 0, 0))
    m = Matrix((d, n, d.cross(n))).transposed().to_4x4()
    m.translation = Vector(at)
    o.data.transform(m)
    p.add(o, mat, None, 40)


def acorn(p, at, angle, r=0.0042):
    """Points to `angle` like `spray`."""
    a = math.radians(angle)
    d = (0.25, math.cos(a), -math.sin(a))
    nut_ = lathe([(0, 0), (r * 0.90, 0.0002), (r * 0.98, r * 0.9, r * 0.5), (r * 0.62, r * 1.9, r * 0.5), (r * 0.16, r * 2.25), (0, r * 2.45)], at, d, 14, 2)
    p.add(nut_, beech("eichel", (0.80, 0.46, 0.17), size=0.08, gloss=0.28), None, 60)
    cup = lathe([(0, -r * 0.75), (r * 0.7, -r * 0.62, r * 0.3), (r * 1.16, 0, r * 0.3), (r * 1.05, r * 0.28, r * 0.1), (r * 0.9, r * 0.24)], at, d, 14, 2)
    p.add(cup, walnut(), None, 60)


def heart(size, cx, cy, n=22):
    pts = []
    for t in np.linspace(0, 2 * math.pi, n, endpoint=False):
        pts.append((cx + size * 16 * math.sin(t) ** 3 / 32, cy + size * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2) / 32))
    return pts[::-1]


def cone(p, at, node):
    """Cast-iron pine cone, the scales in spirals; `at` = its middle, 48 mm long."""
    H, R, rows, around_ = 0.048, 0.0108, 9, 8
    ny, na = rows * 4, around_ * 3
    rings = []
    for i in range(ny + 1):
        t = i / ny
        body = R * (math.sin(math.pi * min(1, 0.10 + 0.88 * t ** 0.85)) ** 0.62) * (0.80 + 0.20 * t)
        ring_ = []
        for j in range(na):
            a = 2 * math.pi * j / na
            u, v = rows * t, around_ * a / (2 * math.pi)
            # two sets of spirals give a diamond pattern; every scale rises towards its lower lip
            row = math.floor(u)
            f = u - row
            side = abs(((v + 0.5 * (row % 2)) % 1) - 0.5) * 2
            lip = max(0.0, 1 - side ** 2 * 0.9) * (1 - f) ** 1.4
            r = body * (0.84 + 0.30 * lip * min(1, 4 * t + 0.3) * min(1, 5 * (1 - t)))
            ring_.append((r * math.cos(a), -H / 2 + H * t, r * math.sin(a)))
        rings.append(ring_)
    p.add(place(sweep(rings, [(0, na - 1, 0, 0.8)]), at), cast_iron("zapfenguss", (0.060, 0.034, 0.018), 0.40, rust=0.25), node, 40)
    x, y, z = at
    p.add(ring(0.0034, 0.0006, (x, y + H / 2 + 0.0024, z), (1, 0, 0), 16, 6), brass(), node)
    p.add(lathe([(0, 0), (0.0030, 0), (0.0022, 0.0016, 0.0004), (0, 0.0018)], (x, y + H / 2 - 0.0008, z), seg=14), brass(), node)


def chain(p, x, z, y0, y1):
    step = 0.0068
    n = int((y1 - y0) / step)
    for i in range(n):
        y = y1 - step * (i + 0.5)
        pts = []
        for k in range(5):
            a = 2 * math.pi * (k + 0.5) / 5
            u, v = 0.00155 * math.cos(a), 0.0042 * math.sin(a)
            pts.append((x + (u if i % 2 else 0), y + v, z + (0 if i % 2 else u)))
        p.add(tube(pts, 0.00052, 3, closed=True, density=0.5), brass(), None, 60)
    p.add(ring(0.0042, 0.0007, (x, y1 - step * n - 0.0042, z), (1, 0, 0), 18, 6), brass())


# ------------------------------------------------------------------------------------------------------------ parts


def shingle(w, h, q, thick=0.0020, chamfer=0.0004):
    """Upper side, chamfer and lower edges only: the rest lies under the neighbours."""
    f = lambda i: fillet([(-w / 2 + i, 0), (-w / 2 + i, h - i, q), (w / 2 - i, h - i, q), (w / 2 - i, 0)], 1)
    a, b = f(chamfer), f(0)
    n = len(a)
    verts = [(x, 0, z) for x, z in a] + [(x, -chamfer, z) for x, z in b] + [(x, -thick, z) for x, z in b]
    faces = [list(range(n))] + [[r * n + i, (r + 1) * n + i, (r + 1) * n + i + 1, r * n + i + 1] for r in (0, 1) for i in range(n - 1)]
    m = [(0, 0)] * sum(map(len, faces))
    o = build(verts, faces, m, m)
    if o.data.polygons[0].normal.y < 0:
        o.data.flip_normals()
    return project_uv(o, 2)


def roof(p, wood):
    rnd = np.random.default_rng(12)
    tip = Matrix.Translation((0, TOP, 0))
    old = oak("schindel", (0.50, 0.43, 0.36), size=0.30, contrast=2.0, wear=1.3)
    for s in (1, -1):
        m = Matrix.Rotation(math.radians(0 if s > 0 else 180), 4, "Y")
        m = tip @ m @ Matrix.Rotation(math.radians(SLOPE), 4, "X")
        p.add(place(box((0.1380, 0.0046, RUN + 0.003), (0, -0.0052, RUN / 2 - 0.0015), 0.0008, 1, 0), m), wood)
        rows, h = 7, 0.0300
        step = (RUN - h * 0.98) / (rows - 1)
        for r in range(rows):                    # from the ridge down
            cuts = np.linspace(-0.0695, 0.0695, 11)
            if r % 2:
                cuts = np.r_[cuts[0], (cuts[:-1] + cuts[1:]) / 2, cuts[-1]]
            for a, b in zip(cuts[:-1], cuts[1:]):
                w = b - a - 0.0006
                q = min(0.0042, w * 0.46)
                o = shingle(w, h, q)
                t = Matrix.Translation(((a + b) / 2, 0.0004 + rnd.uniform(0, 0.0004), r * step + rnd.uniform(-0.0006, 0.0006)))
                t = t @ Matrix.Rotation(math.radians(-6.3 + rnd.uniform(-0.8, 0.8)), 4, "X") @ Matrix.Rotation(math.radians(rnd.uniform(-1.4, 1.4)), 4, "Y") @ Matrix.Translation((0, -0.0012, 0))
                p.add(place(o, m @ t), old)
        # rafters under the eaves
        for x in np.linspace(-0.052, 0.045, 5):
            p.add(place(box((0.0055, 0.0060, 0.0400), (x, -0.0104, RUN - 0.0230), 0.0007, 1, 2), m), wood)
        # carved board along the front edge
        z = lambda d: -s * d * REACH / RUN       # drawn in the plane zy, where the first axis is −z
        y = lambda d: TOP - d * (TOP - EAVE) / RUN
        nz, ny = -s * (TOP - EAVE) / RUN, REACH / RUN
        up = [(z(d) + nz * 0.0008, y(d) + ny * 0.0008) for d in (0, RUN)]
        low = []
        for d in np.linspace(RUN, 0.004, 57):
            k = 0.0088 + 0.0040 * abs(math.sin(math.pi * d / (RUN / 7)))
            low.append((z(d) - nz * k, y(d) - ny * k))
        p.add(plate(up + low, 0.0042, (0.0678, 0, 0), "zy", 0.0006, res=1, grain=2), wood)
    p.add(cyl(0.0043, 0.1400, (-0.0700, TOP + 0.0010, 0), (1, 0, 0), 0.0010, 16), wood)


def windows(p, frame):
    pane = enamel("scheibe", (0.30, 0.165, 0.035), rough=0.08, chips=0)
    shut = enamel("lack_rot_holz", RED, rough=0.24, chips=0.45, base="wood")
    leaves = leafy()
    for s in (-1, 1):
        pl, turn = "xy", None if s > 0 else ("y", 180)
        z = s * WALL
        for x in (-0.0345, 0.0330):
            y = 0.1350
            f = lambda o: place(o, (x, y, z), turn)
            p.add(f(plate(rrect(0.0200, 0.0270, 0.0008, 1), 0.0026, (0, 0, 0.0009), pl, 0.0005, holes=[rrect(0.0150, 0.0220, 0.0004, 1)], res=0)), frame)
            p.add(f(plate(rrect(0.0160, 0.0230, 0.0004, 1), 0.0010, (0, 0, 0.0002), pl, 0.0002, res=0)), pane)
            for q in ((0.0014, 0.0230, 0), (0.0160, 0.0014, 0.0030)):
                p.add(f(box((q[0], q[1], 0.0016), (0, q[2], 0.0012), 0.0003, 1)), frame)
            for k in (-1, 1):
                p.add(f(plate(rrect(0.0078, 0.0262, 0.0006, 2, k * 0.0143, 0), 0.0020, (0, 0, 0.0012), pl, 0.0004, res=0, grain=1)), shut, None)
                p.add(f(plate(heart(0.0046, k * 0.0143, 0.0045, 14), 0.0005, (0, 0, 0.0022), pl, 0.0001, res=0)), frame)
            # flower box
            p.add(f(box((0.0230, 0.0058, 0.0064), (0, -0.0166, 0.0030), 0.0006, 1, 0)), walnut())
            rnd = np.random.default_rng(int(1000 + x * 1000 + s))
            for i in range(6):
                u = -0.0095 + 0.0038 * i
                p.add(f(bead(0.0026, (u, -0.0128 + rnd.uniform(-0.0006, 0.0006), 0.0032 + rnd.uniform(-0.0008, 0.0010)), 7)), leaves, None, 80)
            for i in range(5):
                p.add(f(bead(0.0017, (-0.0086 + 0.0043 * i, -0.0108 + rnd.uniform(-0.0006, 0.0008), 0.0046 + rnd.uniform(-0.0006, 0.0012)), 7)), red(chips=0), None, 80)


def firewood(p):
    """A split log here, a round one there, stacked under the windows."""
    bark, cutface = oak("rinde", (0.34, 0.25, 0.19), size=0.12, contrast=2.4, wear=0.6), beech("hirnholz", (0.92, 0.70, 0.46), size=0.1)
    rnd = np.random.default_rng(3)
    for s in (-1, 1):
        for x0 in (-0.0345, 0.0330):
            for row in range(4):
                n = 5 - (row % 2)
                for i in range(n):
                    r = 0.0031 + rnd.uniform(-0.0004, 0.0002)
                    at = (x0 + (i - (n - 1) / 2) * 0.0063 + rnd.uniform(-0.0003, 0.0003), BASE + 0.0032 + row * 0.0053, s * (WALL - 0.0010))
                    L = 0.0112 + rnd.uniform(-0.0014, 0.0012)
                    if rnd.random() < 0.45:
                        k = rnd.uniform(0, 6.3)
                        o = [(r * 1.12 * math.cos(k + a), r * 1.12 * math.sin(k + a)) for a in (0, 0.9, 1.8, 2.8, 4.6)]
                    else:
                        o = [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 8)[:-1]]
                    q = plate(o, L, (at[0], at[1], at[2] + s * L / 2), "xy", 0, grain=2)
                    p.add(q, bark)
                    p.add(place(plate([(0.86 * a, 0.86 * b) for a, b in o], 0.0003, (0, 0, 0), "xy", 0), (at[0], at[1], at[2] + s * (L + 0.0001)), None), cutface)


def dial(p):
    bone_ = enamel("elfenbein", (0.80, 0.70, 0.52), rough=0.3, chips=0)
    dark = ebony()
    p.add(lathe([(0, 0), (CR, 0), (CR, 0.0016, 0.0006), (CR - 0.0040, 0.0030, 0.0010), (CR - 0.0058, 0.0022, 0.0006), (0.0176, 0.0022), (0.0164, 0.0028, 0.0004), (0, 0.0028)], (FRONT - 0.0002, CY, 0), (1, 0, 0), 52, 3), dark)
    p.add(ring(CR - 0.0038, 0.0007, (FRONT + 0.0027, CY, 0), (1, 0, 0), 52, 6), brass())
    p.add(ring(0.0172, 0.0005, (FRONT + 0.0026, CY, 0), (1, 0, 0), 40, 6), brass())
    for k, r in enumerate(("XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI")):
        o = text(r, 0.0092, (0, 0.0243, 0), "zy", 0.0013, 0.0, res=1, weight=0.00012, spacing=0.80)
        p.add(place(o, (FRONT + 0.0024, CY, 0), ("x", -30 * k)), red(chips=0) if k == 0 else bone_)
    hand = lambda n, w: fillet([(-0.0009, 0.0000), (-0.0008, 0.36 * n), (-w, 0.52 * n, 0.002), (-0.0009, 0.70 * n, 0.002), (-0.0017, 0.80 * n, 0.001), (0, n), (0.0017, 0.80 * n, 0.001), (0.0009, 0.70 * n, 0.002), (w, 0.52 * n, 0.002), (0.0008, 0.36 * n), (0.0009, 0)], 4, True)
    hole = lambda n, w: [[(0.42 * w * math.cos(a), 0.53 * n + 0.085 * n * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]]
    p.add(plate(hand(0.0140, 0.0034), 0.0008, (FRONT + 0.0039, CY, 0), "zy", 0.0002, hole(0.0140, 0.0034), res=1), bone_)
    z = "zeiger"
    p.add(plate(hand(0.0205, 0.0034), 0.0009, (FRONT + 0.0052, CY, 0), "zy", 0.0002, hole(0.0205, 0.0034), res=1), bone_, z)
    p.add(plate(circle(0.0026, 16, 0, -0.0046) , 0.0009, (FRONT + 0.0052, CY, 0), "zy", 0.0002, res=1), bone_, z)
    p.add(box((0.0009, 0.0060, 0.0014), (FRONT + 0.0052, CY - 0.0022, 0), 0.0002, 1), bone_, z)
    p.add(lathe([(0, -0.0030), (0.0024, -0.0030), (0.0026, 0.0006, 0.0004), (0.0014, 0.0014, 0.0004), (0, 0.0016)], (FRONT + 0.0056, CY, 0), (1, 0, 0), 18), brass_bright(), z)
    p.pivot(z, (FRONT + 0.0052, CY, 0))


def doors(p):
    lack = enamel("lack_rot_tuer", RED, rough=0.24, chips=0.1, base="wood")
    white = enamel("elfenbein", (0.80, 0.70, 0.52), rough=0.3, chips=0)
    for i, s in enumerate((-1, 1)):              # s = side in z; the first axis of the drawing is −z
        n = f"tuer{i + 1}"
        k = -s
        out = fillet([(k * 0.0002, D0 + 0.0002), (k * (DW - 0.0003), D0 + 0.0002), (k * (DW - 0.0003), D1 - 0.0003, 0.0120), (k * 0.0002, D1 - 0.0003)], 5, True)
        x = FRONT - 0.0016
        p.add(plate(out if k > 0 else out[::-1], 0.0030, (x, 0, 0), "zy", 0, grain=1), lack, n)
        # panel and heart
        q = fillet([(k * 0.0050, D0 + 0.0060), (k * 0.0285, D0 + 0.0060), (k * 0.0285, 0.0420), (k * 0.0050, 0.0420)], 1, True)
        p.add(plate(q if k > 0 else q[::-1], 0.0012, (x + 0.0016, 0, 0), "zy", 0.0005, res=0, grain=1), enamel("lack_rot_feld", RED, rough=0.24, chips=0), n)
        p.add(plate(heart(0.0165, k * 0.0165, 0.0600, 26), 0.0010, (x + 0.0016, 0, 0), "zy", 0.0003, res=1), white, n)
        p.add(bead(0.0016, (x + 0.0028, 0.0470, s * 0.0040), 10), brass_bright(), n, 80)
        for y in (0.0240, 0.0700):
            p.add(cyl(0.0014, 0.0080, (FRONT + 0.0004, y - 0.0040, s * (DW + 0.0002)), (0, 1, 0), 0.0003, 10), brass(), n)
        p.pivot(n, (FRONT + 0.0004, 0.05, s * (DW + 0.0002)))


def bird(p):
    n = "kuckuck"
    coat = plumage()
    skin = melt([egg((0.0070, 0.0425, 0), (0.0275, 0.0195, 0.0200), 2.1, rot=("z", 27)), egg((0.0225, 0.0545, 0), (0.0130, 0.0150, 0.0135), 2.0, rot=("z", -10)),
                 egg((0.0300, 0.0640, 0), (0.0150, 0.0140, 0.0138), 2.0), egg((-0.0235, 0.0285, 0), (0.0185, 0.0036, 0.0105), 2.4, rot=("z", 24))], 0.0012, 8, 2200, 1.3)
    p.add(skin, coat, n, 80)
    dark = enamel("fluegel", (0.034, 0.072, 0.105), rough=0.26, chips=0.35, base="wood")
    for s in (-1, 1):
        # wing: three layers of feathers, slightly lifted
        for i, (x, y, z, a, b, r) in enumerate(((0.0020, 0.0455, 0.0205, 0.0205, 0.0098, 24), (-0.0040, 0.0410, 0.0216, 0.0190, 0.0072, 28), (-0.0095, 0.0365, 0.0224, 0.0165, 0.0050, 33))):
            o = egg((0, 0, 0), (a, b, 0.0026), 2.3, 6)
            m = Matrix.Translation((x, y, s * z)) @ Matrix.Rotation(math.radians(r), 4, "Z") @ Matrix.Rotation(math.radians(s * 9), 4, "Y") @ Matrix.Rotation(math.radians(s * -8), 4, "X")
            p.add(project_uv(place(o, m)), dark, n, 60)
        p.add(aim(lathe([(0, -0.001), (0.0036, -0.001), (0.0036, 0.0004, 0.0003), (0, 0.0009)], seg=16), (0.0362, 0.0668, s * 0.0117), (0.42, 0.18, s)), enamel("elfenbein", (0.80, 0.70, 0.52), rough=0.3, chips=0), n)
        p.add(aim(bead(0.0023, (0, 0.0010, 0), 14), (0.0362, 0.0668, s * 0.0117), (0.42, 0.18, s)), enamel("auge", (0.006, 0.005, 0.005), rough=0.05, chips=0, dirt=0), n, 80)
    # open beak
    horn = enamel("schnabel", (0.72, 0.30, 0.030), rough=0.22, chips=0.4, base="wood")
    p.add(place(aim(lathe([(0, -0.003), (0.0052, -0.003), (0.0046, 0.0020, 0.002), (0.0022, 0.0098, 0.004), (0, 0.0142)], seg=14), (0, 0, 0), (1, 0.12, 0)), (0.0428, 0.0660, 0), scale=(1, 0.72, 1)), horn, n, 50)
    p.add(place(aim(lathe([(0, -0.003), (0.0046, -0.003), (0.0040, 0.0020, 0.002), (0.0018, 0.0078, 0.004), (0, 0.0112)], seg=14), (0, 0, 0), (1, -0.55, 0)), (0.0420, 0.0610, 0), scale=(1, 0.66, 1)), horn, n, 50)
    p.add(project_uv(egg((0.0440, 0.0632, 0), (0.0048, 0.0028, 0.0036), n=4)), enamel("rachen", (0.30, 0.012, 0.010), rough=0.3, chips=0), n, 80)
    # sledge with two legs
    p.add(box((0.0420, 0.0080, 0.0240), (0.0080, SY, 0), 0.0016, 2, 0), walnut(), n)
    for s in (-1, 1):
        p.add(tube([(0.0090, SY + 0.0030, s * 0.0062), (0.0085, 0.0270, s * 0.0066), (0.0070, 0.0330, s * 0.0070)], 0.0013, 8), brass(), n)
        p.add(lathe([(0, 0), (0.0030, 0), (0.0030, 0.0008, 0.0003), (0.0016, 0.0016, 0.0004), (0, 0.0016)], (0.0090, SY + 0.0040, s * 0.0062), seg=12), brass(), n)
    p.add(lathe([(0, 0), (0.0078, 0), (0.0078, 0.0014, 0.0004), (0.0040, 0.0030, 0.0008), (0, 0.0030)], (-0.0128, SY, 0), (-1, 0, 0), 20), brass(), n)
    p.pivot(n, (0, 0.048, 0))
    # spring over a drawn-out tube
    f = "feder"
    x0, x1 = SPRING
    p.add(helix(0.0058, 12, x1 - x0, 0.00100, (x0, SY, 0), (1, 0, 0), 10, 4, density=0.6), steel(), f, 60)
    p.add(cyl(0.0026, x1 - x0, (x0, SY, 0), (1, 0, 0), 0.0002, 12, density=0.6), brass(), f)
    p.pivot(f, (x0, SY, 0))


def cull(p):
    """Faces nobody can see: per node, because the doors open and the bird leaves the house."""
    for node in {i[2] for i in p.items}:
        p._cull([o for o, mats, n, _ in p.items if n == node and all(m.get("bake") for m in mats)])
    p.items = [i for i in p.items if len(i[0].data.polygons)]


def kuckucksuhr():
    p = Part("kuckucksuhr", px=2048)
    wood, pale = walnut(), beech("ahorn", (0.80, 0.62, 0.42))
    # ---- plinth
    p.add(moulding((0.1398, BASE - 0.0015, 2 * SIDE - 0.0004), (0, 0.0015, 0), 0.0030, 0.003), wood)
    feet(p, [(x, z) for x in (-0.056, 0.056) for z in (-0.080, 0.080)], 0.007, 0.0020)
    # ---- walls of upright planks, corner posts
    y1 = 0.2060
    hi, my = y1 - BASE, (y1 + BASE) / 2
    for s in (-1, 1):
        cuts = np.linspace(BACK + 0.004, FRONT - 0.005, 7)
        for a, b in zip(cuts[:-1], cuts[1:]):
            p.add(box((b - a - 0.0003, hi, 0.0070), ((a + b) / 2, my, s * (WALL - 0.0040)), 0.0009, 1, 1), wood)
        for x in (BACK + 0.0035, FRONT - 0.0040):
            p.add(box((0.0090, hi - 0.004, 0.0090), (x, my - 0.002, s * (WALL - 0.0035)), 0.0016, 2, 1), wood)
        p.add(box((0.1260, 0.0050, 0.0040), ((BACK + FRONT) / 2, BASE + 0.0025, s * (WALL + 0.0006)), 0.0010, 1, 0), wood)
        p.add(box((0.1180, 0.0040, 0.0030), ((BACK + FRONT) / 2, 0.1020, s * (WALL + 0.0004)), 0.0010, 1, 0), wood)
    gable = lambda w: [(-w, BASE), (w, BASE), (w, 0.2095), (0, 0.2095 + w * (TOP - EAVE) / REACH), (-w, 0.2095)]
    p.add(plate(gable(WALL - 0.002), 0.0060, (BACK + 0.0036, 0, 0), "zy", 0, grain=1), wood)
    hole = fillet([(-DW, D0), (DW, D0), (DW, D1, 0.0120), (-DW, D1, 0.0120)], 6, True)
    p.add(plate(gable(WALL - 0.002), 0.0060, (FRONT - 0.0030, 0, 0), "zy", 0, holes=[hole], grain=1), wood)
    # ---- frame of the door, sill, cornice under the dial
    o1 = fillet([(-DW - 0.0055, BASE), (DW + 0.0055, BASE), (DW + 0.0055, D1 + 0.0055, 0.0170), (-DW - 0.0055, D1 + 0.0055, 0.0170)], 7, True)
    o2 = fillet([(-DW - 0.0007, BASE + 0.0002), (DW + 0.0007, BASE + 0.0002), (DW + 0.0007, D1 + 0.0007, 0.0125), (-DW - 0.0007, D1 + 0.0007, 0.0125)], 7, True)
    p.add(plate(o1, 0.0040, (FRONT + 0.0016, 0, 0), "zy", 0.0012, holes=[o2], res=2, grain=1), pale)
    p.add(box((0.0070, 0.0038, 0.1220), (FRONT + 0.0020, 0.0972, 0), 0.0012, 2, 2), pale)
    # ---- back: hatch, number, cable
    p.add(plate(rrect(0.0700, 0.0900, 0.0030, 3, 0, 0.1050), 0.0030, (BACK - 0.0006, 0, 0), "zy", 0.0008, res=1, grain=1), wood)
    for y in (0.0750, 0.1350):
        p.add(cyl(0.0016, 0.0120, (BACK - 0.0018, y - 0.0060, 0.0356), (0, 1, 0), 0.0003, 10), brass())
    p.add(lathe([(0, 0), (0.0034, 0), (0.0024, 0.0016, 0.0005), (0.0034, 0.0040, 0.0010), (0, 0.0048)], (BACK - 0.0020, 0.1050, -0.0290), (-1, 0, 0), 16), brass_bright())
    number(p, 12, (BACK - 0.0020, 0.1350, 0), "-zy", w=0.0220, h=0.0072)
    p.add(lathe([(0, 0), (0.0050, 0), (0.0050, 0.0022, 0.0005), (0.0038, 0.0024), (0, 0.0024)], (BACK - 0.0012, 0.0230, 0), (-1, 0, 0), 6, 2), brass(), None, 20)
    p.add(lathe([(0, 0), (0.0033, 0), (0.0033, 0.0036, 0.0010), (0.0020, 0.0044), (0, 0.0044)], (BACK - 0.0032, 0.0230, 0), (-1, 0, 0), 14), raw("kanal", (0.86, 0.86, 0.86), 0.32, coat=0.6))
    # ---- pilot lamp next to the door
    at, r = (FRONT, 0.0245, 0.0520), 0.0040
    p.add(lathe([(0, -0.002), (r * 1.55, -0.002), (r * 1.55, r * 0.35, r * 0.18), (r * 1.2, r * 0.62, r * 0.15), (r * 1.02, r * 0.5)], at, (1, 0, 0), 24), brass())
    p.add(lathe([(r * 1.04, r * 0.3), (r, r * 0.62), (r * 0.62, r * 1.02), (0, r * 1.12)], at, (1, 0, 0), 10, 0), raw("kanal_glas", (0.8, 0.8, 0.8), 0.06, coat=1.0), None, 10)
    p.add(lathe([(0, -0.002), (r * 1.55, -0.002), (r * 1.55, r * 0.35, r * 0.18), (r * 0.9, r * 0.9, r * 0.3), (0, r * 1.1)], (FRONT, 0.0245, -0.0520), (1, 0, 0), 24), brass())
    # ---- round window in the gable
    y = 0.2130
    p.add(lathe([(0, 0), (0.0088, 0), (0.0088, 0.0004), (0, 0.0004)], (FRONT, y, 0), (1, 0, 0), 24), enamel("scheibe", (0.30, 0.165, 0.035), rough=0.08, chips=0))
    p.add(lathe([(0.0080, 0), (0.0118, 0), (0.0118, 0.0020, 0.0008), (0.0095, 0.0030, 0.0008), (0.0080, 0.0020)], (FRONT - 0.0002, y, 0), (1, 0, 0), 32, 2), pale)
    p.add(box((0.0014, 0.0170, 0.0014), (FRONT + 0.0010, y, 0), 0.0003, 1), pale)
    p.add(box((0.0014, 0.0014, 0.0170), (FRONT + 0.0010, y, 0), 0.0003, 1), pale)
    firewood(p)
    roof(p, wood)
    windows(p, pale)
    dial(p)
    doors(p)
    bird(p)
    # ---- carved foliage: crest, along the gable, beside the door
    g = leafy()
    for a, L, W, t in ((0, 0.0330, 0.0082, 4), (-52, 0.0320, 0.0080, 9), (52, 0.0320, 0.0080, 9), (-112, 0.0270, 0.0068, 14), (112, 0.0270, 0.0068, 14)):
        spray(p, (0.0695, 0.2590, 0), a, L, W, g, tilt=t)
    for a in (180, 142, 218):
        acorn(p, (0.0735, 0.2570 - 0.0012 * (a == 180), 0.0032 * ((a > 180) - (a < 180))), a)
    for s in (-1, 1):
        d = s * -(180 - (90 - SLOPE))            # down along the edge of the roof
        for k, L in ((0.44, 0.0290), (0.70, 0.0280)):
            at = (0.0700, TOP - 0.010 - k * (TOP - EAVE), s * k * REACH)
            spray(p, at, d + s * 24, L, 0.0070, g, tilt=10)
            spray(p, at, d - s * 26, L * 0.92, 0.0066, g, tilt=10)
        # vine beside the door
        stem = [(FRONT + 0.0010, y, s * (0.0530 + 0.0022 * math.sin(y * 150))) for y in np.linspace(0.0400, 0.0930, 14)]
        p.add(tube(stem, 0.0011, 6), g, None, 60)
        for i, y in enumerate((0.0460, 0.0590, 0.0720, 0.0850)):
            q = 1 if i % 2 else -1
            spray(p, (FRONT + 0.0014, y, s * 0.0530), q * 62, 0.0150, 0.0050, g, tilt=12)
        chain(p, 0, s * WZ, 0.0220, 0.1890)
        cone(p, (0, HIGH, s * WZ), f"zapfen{1 if s < 0 else 2}")
        p.pivot(f"zapfen{1 if s < 0 else 2}", (0, HIGH, s * WZ))
    cull(p)
    p.finish()


def out(sc):
    """For the preview: bird outside, doors open, weights half way down."""
    bpy.context.view_layer.update()
    for o in sc.objects:
        n = o.name.split(".")[0]
        if n == "kuckuck":
            o.matrix_world = Matrix.Translation((0.159, 0, 0)) @ o.matrix_world
        if n.startswith("tuer"):
            s = -1 if n.endswith("1") else 1
            c = Matrix.Translation(TO_BLENDER @ Vector((FRONT + 0.0004, 0.05, s * (DW + 0.0002))))
            o.matrix_world = c @ Matrix.Rotation(math.radians(-s * 118), 4, "Z") @ c.inverted() @ o.matrix_world
        if n.startswith("zapfen"):
            o.matrix_world = Matrix.Translation((0, 0, -0.055)) @ o.matrix_world


if __name__ == "__main__":
    main({"kuckucksuhr": kuckucksuhr}, {"kuckucksuhr": show("kuckucksuhr", ((62, 74), (22, 70), (-140, 66)), extra=out)})
