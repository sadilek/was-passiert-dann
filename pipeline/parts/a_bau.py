"""Blocks and furniture: klotz, podest_10 … podest_40, bande, korb."""
import math

from a_kit import *  # noqa: F403
from PIL import ImageDraw, ImageFont

FONTS = ROOT / "src" / "ui" / "fonts"
FEDERO = str(FONTS / "federo.woff2")


def klotz():
    """Printed letter block: pressed fields, raised letters, corners worn round by small hands."""
    p = Part("klotz", px=1536)
    H, D, F = 0.05, 0.0009, 0.0385
    body = box((0.1, 0.1, 0.1), (0, 0.05, 0), 0.0032, 4, grain=0)
    faces = [("z", 1, "A", "rot"), ("z", -1, "Z", "petrol"), ("x", 1, "D", "senf"), ("x", -1, "W", "rot"), ("y", 1, "*", "petrol"), ("y", -1, "E", "senf")]
    col = {"rot": red, "petrol": petrol, "senf": mustard}

    def to(axis, sg, lift):
        r = {"z": [] if sg > 0 else [("y", 180)], "x": [("y", 90 * sg)], "y": [("x", -90 * sg)]}[axis]
        n = {"x": (sg, 0, 0), "y": (0, sg, 0), "z": (0, 0, sg)}[axis]
        return matrix((n[0] * (H + lift), H + n[1] * (H + lift), n[2] * (H + lift)), r)
    tools = [place(plate(rrect(2 * F, 2 * F, 0.006), 0.004, plane="xy", bevel=0), to(a, s, 0.002 - D)) for a, s, _, _ in faces]
    body = cut(body, *tools, bevel=0.0004, seg=2)
    wood = beech("buche", wear=1.0)
    coats = [col[c](base="wood", chips=0.85, rough=0.36, edge_d=0.0012) for c in col]
    # the floor of each field is painted
    for f in body.data.polygons:
        f.material_index = 0
        for a, s, _, c in faces:
            i = "xyz".index(a)
            if abs(f.center[i] - (H if a == "y" else 0) - s * (H - D)) < 2e-5 and abs(f.normal[i]) > 0.99:
                f.material_index = 1 + list(col).index(c)
    for c in coats:
        body.data.materials.append(c)
    p.add(body, [wood, *coats])
    for a, s, ch, c in faces:
        # raised frame and letter keep the bare wood
        p.add(place(plate(rrect(0.067, 0.067, 0.004), D, plane="xy", bevel=0.0003, holes=[rrect(0.0625, 0.0625, 0.0025)[::-1]], res=1), to(a, s, -D / 2)), wood)
        if ch == "*":
            teeth = 12
            g = []
            for i in range(teeth):
                for q, r in ((-0.30, 0.0205), (-0.20, 0.0255), (0.20, 0.0255), (0.30, 0.0205)):
                    w = 2 * math.pi * (i + q) / teeth
                    g.append((r * math.cos(w), r * math.sin(w)))
            o = plate(g, D, plane="xy", bevel=0.0003, holes=[circle(0.0135, 40)[::-1]], res=1)
            p.add(place(o, to(a, s, -D / 2)), wood)
            p.add(place(plate(star(0.0115, 0.45), D, plane="xy", bevel=0.0003, res=1), to(a, s, -D / 2)), wood)
        else:
            o = text(ch, 0.066, plane="xy", thick=D, bevel=0.0, font=FEDERO, weight=0.0006, res=6)
            bb = np.array([v.co for v in o.data.vertices])
            c0 = (bb.min(0) + bb.max(0)) / 2
            k = 0.044 / max(np.ptp(bb[:, 1]), np.ptp(bb[:, 0]))
            o = project_uv(place(place(o, (-c0[0], -c0[1], 0)), scale=(k, k, 1)))
            p.add(place(o, to(a, s, -D / 2)), wood)
    p.finish()


def label(name, words):
    """Handwritten paper label, foxed at the rims."""
    f = WORK / f"zettel_{name}.png"
    WORK.mkdir(parents=True, exist_ok=True)
    w, h = 960, 360
    rng = np.random.default_rng(sum(map(ord, words)))
    im = Image.new("RGB", (w, h), (232, 217, 184))
    a = np.asarray(im, np.float32)
    from scipy.ndimage import gaussian_filter
    n = gaussian_filter(rng.normal(size=(h, w)), 40)
    y, x = np.mgrid[0:h, 0:w]
    rim = np.exp(-np.minimum(np.minimum(x, w - x), np.minimum(y, h - y)) / 46)
    a = a * (1 - np.clip(rim * 0.42 + n / n.std() * 0.035, 0, 0.6)[..., None] * np.array([0.7, 1.0, 1.5]))
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    d.rectangle([26, 26, w - 26, h - 26], outline=(142, 42, 34), width=7)
    d.rectangle([42, 42, w - 42, h - 42], outline=(142, 42, 34), width=2)
    size = 230
    while (font := ImageFont.truetype(str(FONTS / "la-belle-aurore.woff2"), size)).getlength(words) > w - 150:
        size -= 6
    ink = Image.new("L", (w, h), 0)
    ImageDraw.Draw(ink).text((w / 2, h / 2 + 12), words, font=font, fill=250, anchor="mm", stroke_width=5)
    im.paste((38, 30, 52), (0, 0), ink)
    im.save(f)
    s = Sh(f"zettel_{name}")
    u, v, _ = s.xyz(s.uv("L"))
    c = s.image(f, s.vec(s.add(s.math("DIVIDE", u, 0.036), 0.5), s.add(s.math("DIVIDE", v, 0.0135), 0.5)), extension="EXTEND")
    return s.out(s.shade(c, 0.85), 0.78, 0.0, s.bump(s.noise(0.002, 3), 0.00003))


WORDS = {10: ["Murmeln"], 20: ["Federn", "Schrauben"], 30: ["Zahnräder", "Knöpfe", "Bindfaden"], 40: ["Lupen", "Krimskrams", "Wichtig!", "Dies & Das"]}


def podest(cm):
    """Small parts cabinet: frame and panel, one drawer per 10 cm. Stays inside 0.3 × 0.2 × height."""
    p = Part(f"podest_{cm}", px=2048, floor=True)
    h = cm / 100
    X, Z, T, B = 0.15, 0.10, 0.013, 0.013          # half sizes, top board, plinth
    frame, panel_, front = walnut("rahmen", dirt=0.5), walnut("fuellung", tint=(0.42, 0.30, 0.21), contrast=1.6, dirt=0.5), walnut("front", tint=(0.39, 0.28, 0.195), contrast=1.7)
    # top: solid board with a moulded edge and a maple string
    ed = [(0, -T), (-0.0040, -T), (-0.0026, -T + 0.0030), (-0.0026, -T + 0.0042), (-0.0004, -T + 0.0062), (0.0, -T + 0.0082), (0.0, -0.0014), (-0.0005, -0.0004), (-0.0016, 0.0)]
    rings = []
    for k, (o, y) in enumerate(ed[1:]):
        rings.append([(sx * (X - 0.0004 + o - 0.003 * c), h - 0.0001 + y, sz * (Z - 0.0004 + o - 0.003 * d)) for sx, sz, c, d in
                      ((1, 1, 0, 1), (1, 1, 0.29, 0.29), (1, 1, 1, 0), (-1, 1, 1, 0), (-1, 1, 0.29, 0.29), (-1, 1, 0, 1), (-1, -1, 0, 1), (-1, -1, 0.29, 0.29), (-1, -1, 1, 0), (1, -1, 1, 0), (1, -1, 0.29, 0.29), (1, -1, 0, 1))])
    top = sweep(rings, [(0, 11, 0, 1.0)], caps=True)
    # the side grain has to run around the board, the faces along x: use planar charts instead
    def string(s, u, v):
        a = s.max(s.band(s.sub(s.abs(u), X - 0.016), 0.0009, 0.00015), 0.0)
        b = s.band(s.sub(s.abs(v), Z - 0.016), 0.0009, 0.00015)
        k = s.max(s.mul(a, s.ramp(s.abs(v), Z - 0.0150, Z - 0.0152)), s.mul(b, s.ramp(s.abs(u), X - 0.0150, X - 0.0152)))
        return s.mul(k, s.ramp(s.dot(s.N, (0, 0, 1)), 0.90, 0.95))         # on the top only, not where the charts of the edge repeat it
    p.add(project_uv(top, 0), walnut("platte", inlay=string), sharp=28)
    # plinth and carcass
    p.add(box((2 * X - 0.010, B, 2 * Z - 0.010), (0, B / 2 + 0.0002, 0), 0.0012, grain=0), walnut("sockel", tint=(0.17, 0.13, 0.105)))
    y0, y1 = B - 0.0005, h - T + 0.0005
    H = y1 - y0
    xo, zo, post = X - 0.0035, Z - 0.0035, 0.015
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.add(box((post, H, post), (sx * (xo - post / 2), (y0 + y1) / 2, sz * (zo - post / 2)), 0.0013, grain=1), frame)
    rail = 0.012
    n = cm // 10
    levels = [y0 + rail / 2, y1 - rail / 2] + ([y0 + H / 2] if cm >= 30 else [])

    def wall(w, m):
        """Rails and fielded panels between two posts; m maps the wall plane (x, y, outwards z) into the cabinet."""
        for y in levels:
            p.add(place(box((w + 0.002, rail, 0.010), (0, y, -0.0058), 0.0011, grain=0), m), frame)
        ys = sorted(levels)
        for a, b in zip(ys, ys[1:]):
            c, hh = (a + b) / 2, b - a - rail
            bev = min(0.011, hh * 0.22)
            r = []
            for ins, z in ((-0.002, -0.0058), (0.0, -0.0058), (bev, -0.0032), (bev + 0.0006, -0.0026), (bev + 0.0014, -0.0024)):
                q = [(sx * (w / 2 - ins), c + sy * (hh / 2 - ins), z) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
                r.append(q)
            o = sweep(r, [(0, 3, 0, 1.0)], caps=True, cap_density=1.0)
            # only the front cap is visible; fresh planar charts keep the grain straight
            p.add(place(project_uv(o, 0 if w > hh else 1), m), panel_, sharp=12)
    ww, wd = 2 * (xo - post), 2 * (zo - post)
    wall(ww, matrix((0, 0, -zo), ("y", 180)))
    wall(wd, matrix((xo, 0, 0), ("y", 90)))
    wall(wd, matrix((-xo, 0, 0), ("y", -90)))
    # drawers
    bar = 0.0065
    pitch = (H - bar) / n
    p.add(box((ww + 0.002, H - 0.002, 0.004), (0, (y0 + y1) / 2, zo - 0.0135), 0, density=0.05), paint("dunkel", (0.006, 0.004, 0.003), 0.9))
    for i in range(n + 1):
        y = y0 + bar / 2 + i * pitch
        p.add(box((ww + 0.002, bar, 0.011), (0, y, zo - 0.0063), 0.0009, grain=0), frame)
    for i in range(n):
        y = y0 + bar + i * pitch + (pitch - bar) / 2
        dh, dw = pitch - bar - 0.0012, ww - 0.0012
        gap = 0.0004 * (i % 2)
        z = zo - 0.0042 - gap
        p.add(box((dw, dh, 0.008), (0, y, z - 0.004), 0.0011, grain=0), front)
        # cock bead
        bead = [(sx * (dw / 2 - 0.0012), y + sy * (dh / 2 - 0.0012), z) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        for a, b in zip(bead, bead[1:] + bead[:1]):
            p.add(tube([a, b], 0.0011, 8, density=0.7), frame, sharp=60)
        lx = -0.052
        # label in a brass holder
        p.add(plate(rrect(0.036, 0.0135, 0.0005), 0.0003, (lx, y, z + 0.0004), "xy", 0, density=2.8), label(f"{cm}_{i}", WORDS[cm][n - 1 - i]))
        p.add(plate(rrect(0.043, 0.0205, 0.003), 0.0011, (lx, y, z + 0.0006), "xy", 0.0004, holes=[rrect(0.0335, 0.0115, 0.001)[::-1]]), brass(), sharp=35)
        for sx in (-1, 1):
            p.add(screw((lx + sx * 0.0192, y, z + 0.0011), (0, 0, 1), r=0.0012, h=0.0004), brass_bright())
        # cup pull
        kx, r = 0.050, 0.0165
        p.add(plate(rrect(0.040, 0.0175, 0.0035), 0.0010, (kx, y, z + 0.0005), "xy", 0.0004), brass(), sharp=35)
        cup = []
        for a in np.linspace(0, math.pi, 19):
            row = []
            for b in np.linspace(0, math.pi / 2, 8):
                row.append((kx + r * math.cos(a) * (0.35 + 0.65 * math.cos(b)), y - 0.0055 + 0.0125 * math.sin(a) * (0.30 + 0.70 * math.cos(b)), z + 0.0008 + 0.0064 * math.sin(b)))
            inner = [(kx + (q[0] - kx) * 0.93, y - 0.0055 + (q[1] - y + 0.0055) * 0.92, q[2] - 0.0008) for q in row[::-1]]
            cup.append(row + inner)
        p.add(sweep(cup, [(0, 14, 0, 1.0), (15, 15, 0, 0.2)]), brass(), sharp=50)
        # keyhole
        p.add(plate(circle(0.0042, 24), 0.0009, (0, y, z + 0.0004), "xy", 0.0003, holes=[circle(0.0012, 12, 0, 0.0008)[::-1]]), brass_bright())
        p.add(plate(rrect(0.0026, 0.0052, 0.0010), 0.0003, (0, y, z + 0.0007), "xy", 0), paint("dunkel", (0.006, 0.004, 0.003), 0.9))
    p.finish()


def bande():
    """Cushion board: felt over a thin core, walnut rails, brass-shod posts. The felt faces lie on the collider (±3 mm)."""
    p = Part("bande", px=1024)
    wood = walnut("nussbaum")
    fl = felt("filz", (0.012, 0.085, 0.082), nap=0.00016)
    prof = [(0.0031, 0.014), (0.0033, 0.030), (0.0034, 0.055), (0.0033, 0.080), (0.0031, 0.0915)]
    ring_ = prof + [(-x, y) for x, y in prof[::-1]]
    p.add(sweep([[(x, y, z) for x, y in ring_] for z in np.linspace(-0.1215, 0.1215, 3)], [(0, 4, 0, 1.0), (5, 9, 0, 1.0)], cap_density=0.1), fl, sharp=60)

    def diamonds(s, u, v):
        k = 0.0
        for z in (-0.08, -0.04, 0.0, 0.04, 0.08):
            k = s.max(k, s.ramp(s.add(s.mul(s.abs(s.sub(u, z)), 0.55), s.abs(v)), 0.0028, 0.0026))
        return k
    # top rail, rounded like a cue butt; bottom rail
    for y0, y1, w, mat, r in ((0.0905, 0.0996, 0.0047, walnut("holm", inlay=diamonds), 0.0022), (0.0085, 0.0165, 0.0044, wood, 0.0018)):
        c = rrect(2 * w, y1 - y0, r, 4, 0, (y0 + y1) / 2)
        k = len(c)
        o = sweep([[(x, y, z) for x, y in c] for z in (-0.1215, 0.1215)], [(0, k - 1, 0, 1.0)], cap_density=0.1)
        p.add(project_uv(o, 2), mat, sharp=60)
    for sx in (-1, 1):
        for i in range(12):
            z = -0.1100 + 0.02 * i
            for y in (0.0205, 0.0865):
                p.add(rivet((sx * 0.0033, y, z), (sx, 0, 0), r=0.0021, h=0.0011, seg=10), brass_bright(), sharp=60)
    for sg in (-1, 1):
        z = 0.135 * sg
        # square post with stopped chamfers
        post = box((0.0292, 0.0890, 0.0292), (0, 0.0463, z), 0.0026, 2, grain=1)
        p.add(post, wood)
        for y, hh, w in ((0.0050, 0.0098, 0.0303), (0.0892, 0.0078, 0.0303)):
            p.add(box((w, hh, w), (0, y, z), 0.0012, 2, grain=0), brass(), sharp=35)
        p.add(lathe([(0, 0.0928), (0.0108, 0.0928), (0.0108, 0.0942, 0.0006), (0.0092, 0.0948, 0.0005), (0.0088, 0.0962), (0.0078, 0.0979), (0.0060, 0.0990), (0.0032, 0.0996), (0, 0.0998)], (0, 0, z), seg=40), brass_bright(), sharp=40)
        for d in ((1, 0, 0), (-1, 0, 0), (0, 0, sg)):
            p.add(screw((d[0] * 0.01505, 0.0050, z + d[2] * 0.01505), d, r=0.0020, h=0.0007), brass_bright())
        for a, b in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            p.add(cyl(0.004, 0.0006, (a * 0.009, 0, z + b * 0.009), bevel=0, seg=14, density=0.3), felt("filz_fuss", (0.03, 0.03, 0.028)))
    p.finish()


def korb():
    """
    Willow basket with a linen pad; two dyed bands. The plate on +Z carries up to three medallions (nodes stern1 … stern3),
    cream in front and red with a brass star behind: the view turns one for every ball that has come to stay.
    """
    p = Part("korb", px=1536, floor=True)
    R, H = 0.1140, 0.150
    N, r = 26, 0.0026                # uprights, weaver radius

    @cached
    def willow(name, color, dye=0.0):
        s = Sh(name)
        L = s.uv("M")
        fib = s.noise(0.0009, 4, 0.6, L, (22, 1, 1), seed=1)
        knots = s.ramp(s.noise(0.012, 3, 0.6, L, (1.5, 1, 1), seed=2), 0.60, 0.74)
        tone = s.noise(0.10, 3, 0.5, L, (1, 0.06, 1), seed=3)
        col = s.mix(tuple(x * 0.62 for x in color), tuple(min(1, x * 1.22) for x in color), tone)
        col = s.shade(col, s.add(0.70, s.mul(fib, 0.6)))
        col = s.shade(col, (0.45, 0.34, 0.24) if not dye else 0.6, s.mul(knots, 0.65))
        c = s.ramp(s.cavity(0.0055), 0.30, 0.95)
        col = s.shade(col, (0.30, 0.20, 0.12), s.mul(c, 0.75))
        e = s.ramp(s.add(s.edge(0.0016), s.mul(s.sub(s.noise(0.006, 4), 0.5), 0.6)), 0.5, 0.95)
        col = s.mix(col, (0.62, 0.44, 0.24), s.mul(e, 0.35 + dye * 0.3))
        rr = s.add(0.48, s.add(s.mul(s.sub(fib, 0.5), 0.2), s.mul(c, 0.25)))
        return s.out(col, rr, 0.0, s.bump(s.add(fib, s.mul(knots, 0.5)), 0.00016))
    natural = willow("weide", (0.50, 0.315, 0.145))
    dark = willow("weide_dunkel", (0.27, 0.145, 0.062))
    dyed = willow("weide_rot", (0.33, 0.040, 0.026), 1.0)
    barrel = lambda y: R + 0.0010 * math.sin(math.pi * y / H)
    # uprights
    for i in range(N):
        a = 2 * math.pi * i / N
        pts = [(barrel(y) * math.cos(a), y, barrel(y) * math.sin(a)) for y in (0.006, 0.05, 0.10, 0.1445)]
        p.add(tube(pts, 0.0019, 6, caps=False, density=0.5), dark, sharp=80)
    # weavers
    rows = 24
    y0, y1 = 0.0150, 0.1365
    for k in range(rows):
        y = y0 + (y1 - y0) * k / (rows - 1)
        ph = math.pi * (k % 2)
        pts = []
        M_ = N * 3
        jit = _wobble(k)
        for j in range(M_):
            a = 2 * math.pi * j / M_
            rad = barrel(y) + 0.0024 * math.cos(N / 2 * a + ph)
            pts.append((rad * math.cos(a), y + jit(a), rad * math.sin(a)))
        shape = [(1.0 * math.cos(t), 0.92 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 6, endpoint=False)]
        p.add(tube(pts, r, closed=True, shape=shape, density=0.8), dyed if k in (4, 5, 18, 19) else natural, sharp=80)
    # twisted rims
    for y, rr, rc, turns, mat in ((0.1432, 0.0036, 0.1146, 30, natural), (0.0075, 0.0034, 0.1140, 30, dark)):
        for q in range(3):
            pts = []
            for j in range(180):
                a = 2 * math.pi * j / 180
                b = turns * a + 2 * math.pi * q / 3
                pts.append(((rc + 0.0026 * math.cos(b)) * math.cos(a), y + 0.0030 * math.sin(b), (rc + 0.0026 * math.cos(b)) * math.sin(a)))
            p.add(tube(pts, rr * 0.80, 6, closed=True, density=0.7), mat, sharp=80)

    # linen pad with piping, creased towards the middle button
    @cached
    def linen():
        s = Sh("leinen")
        x, y, z = s.xyz(s.P)
        w = lambda v: s.math("SINE", s.mul(v, 2 * math.pi / 0.0011))
        weave = s.max(w(x), w(y))
        big = s.noise(0.05, 5, 0.6)
        stripe = s.max(s.band(s.sub(s.abs(x), 0.030), 0.0045, 0.0005), s.band(s.sub(s.abs(y), 0.030), 0.0045, 0.0005))
        col = s.mix((0.58, 0.49, 0.35), (0.44, 0.355, 0.235), big)
        col = s.mix(col, (0.30, 0.045, 0.032), s.mul(stripe, 0.75))
        col = s.shade(col, s.add(0.80, s.mul(weave, 0.18)))
        col = s.shade(col, (0.35, 0.27, 0.2), s.mul(s.ramp(s.cavity(0.02), 0.35, 0.95), 0.6))
        return s.out(col, 0.88, 0.0, s.bump(weave, 0.00018, s.bump(s.noise(0.028, 4), 0.0016)))
    p.add(lathe([(0, 0.0095), (0.004, 0.0098), (0.018, 0.0122, 0.01), (0.06, 0.0126, 0.02), (0.100, 0.0118, 0.006), (0.1075, 0.0085, 0.003), (0.1085, 0.0040), (0, 0.0040)], seg=64, fil=5), linen(), sharp=70)
    p.add(cyl(0.0045, 0.0022, (0, 0.0092, 0), bevel=0.0008, seg=20), dyed)
    # sign
    zf = 0.1215
    W, S = 0.080, 0.040
    yc = 0.0800
    p.add(plate(rrect(W, S, 0.006), 0.0018, (0, yc, zf), "xy", 0.0006, holes=[circle(0.0016, 12, sx * (W / 2 - 0.0055), S / 2 - 0.0055)[::-1] for sx in (-1, 1)]), brass(), sharp=35)
    p.add(plate(rrect(W - 0.004, S - 0.004, 0.0045), 0.0006, (0, yc, zf + 0.0011), "xy", 0.0002, holes=[rrect(W - 0.0055, S - 0.0055, 0.0038)[::-1]]), brass_bright(), sharp=35)
    p.add(text("ZIEL", 0.0125, (0, yc + 0.0112, zf + 0.0011), "xy", 0.0007, font=FEDERO, spacing=1.25, weight=0.00016), enamel("schrift", (0.018, 0.012, 0.010), chips=0, rough=0.3), sharp=35)
    for sx in (-1, 1):
        x = sx * (W / 2 - 0.0055)
        loop_ = [(x + 0.0004 * math.sin(3 * t), yc + S / 2 - 0.0022 + 0.0046 * math.cos(t), zf - 0.0012 + 0.0042 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 22, endpoint=False)]
        p.add(tube(loop_, 0.0007, 6, closed=True), steel(), sharp=80)
    ym = yc - 0.0062
    for i in range(3):
        node, x, y = f"stern{i + 1}", 0.2 + i * 0.06, 0.03           # apart for the bake; the view places them
        p.pivot(node, (x, y, 0))
        p.add(cyl(0.0100, 0.0016, (x, y, -0.0008), (0, 0, 1), 0.0004, 40), brass(), node, sharp=35)
        p.add(plate(circle(0.0088, 40), 0.0004, (x, y, 0.0009), "xy", 0.0001), cream(chips=0.6), node, sharp=35)
        p.add(plate(star(0.0068, 0.42), 0.0003, (x, y, 0.0011), "xy", 0.0001, holes=[star(0.0052, 0.40)[::-1]]), red(chips=0), node, sharp=35)
        p.add(plate(circle(0.0088, 40), 0.0004, (x, y, -0.0009), "xy", 0.0001), red(chips=0.4), node, sharp=35)
        p.add(plate(star(0.0074, 0.44), 0.0009, (x, y, -0.0013), "xy", 0.0003), brass_bright(), node, sharp=35)
        p.add(cyl(0.0008, 0.0216, (x, y - 0.0108, 0), (0, 1, 0), 0, 10), steel(), node)
    # dark window behind the medallions
    p.add(plate(rrect(0.066, 0.0215, 0.004), 0.0003, (0, ym, zf + 0.0009), "xy", 0), paint("schacht", (0.035, 0.018, 0.010), 0.7))
    p.finish()


def _wobble(k):
    rng = np.random.default_rng(100 + k)
    a, b, c = rng.uniform(0, 6.28, 3)
    return lambda t: 0.00045 * math.sin(2 * t + a) + 0.0003 * math.sin(5 * t + b)


PARTS = {"klotz": klotz, **{f"podest_{c}": (lambda c=c: podest(c)) for c in (10, 20, 30, 40)}, "bande": bande, "korb": korb}
VIEWS = {"korb": ((25, 58), (0, 80)), "bande": ((55, 66), (100, 78))}
if __name__ == "__main__":
    main(PARTS, {k: (lambda k=k: studio([(k, (0, 0, 0), 0)], k, views=VIEWS.get(k, ((28, 62), (-140, 66))))) for k in PARTS})
