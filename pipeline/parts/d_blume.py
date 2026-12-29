"""
Flower in a hand-painted Lisbon pot. The pot is static, the soil (`erde`) and the sun sign (`sonne`) are nodes of their own.
Everything that grows lies next to the pot as a flat template (`schnur_…`, length along +X, upper side up); the view bends copies of
them into stem, leaves, bud and blossom (src/render/views/blume.ts). `falter` and `haut_fluegel` are the visitor at the end.
Run: pipeline/.venv/bin/python pipeline/parts/d_blume.py [--preview]
"""
import math
import random

import bpy  # first: brings mathutils along

import numpy as np
from mathutils import Matrix, noise
from PIL import Image, ImageDraw, ImageFilter

import d_lib as L
from d_lib import V, Mat, Part, at_z, box, brass, catmull, join, lathe, tube

import bmesh

p = Part("blume", px=1024)
rnd = random.Random(11)

# Templates that the view bends are called schnur_…: neither the tablet files nor the level of detail thin out such meshes.
# A straight stem would otherwise lose all its joints.
# Where the templates lie, Blender axes. The view reads it from the extras (`ursprung`).
AT = {"schnur_blatt": (0.30, 0.0, 0.02), "schnur_laub": (0.30, 0.05, 0.02), "schnur_kelch": (0.30, 0.09, 0.02), "schnur_stiel": (0.30, 0.12, 0.02),
      "haut_mitte": (0.30, 0.15, 0.02), "haut_fluegel": (0.40, 0.0, 0.02), "falter": (0.40, 0.05, 0.02)}


def template(o, name):
    o.name = o.data.name = name
    o.location = AT[name]
    o["ursprung"] = [AT[name][0], AT[name][2], -AT[name][1]]      # game axes
    return o


def local(m, name):
    """Object coordinates of a template, as separate sockets."""
    n = m.node("ShaderNodeSeparateXYZ")
    m.put(n.inputs[0], m.mapping(m.coord(), loc=tuple(-c for c in AT[name])))
    return n.outputs


# ---------------------------------------------------------------- azulejo painting around the pot
Z0, Z1 = 0.0040, 0.0708
W, H = 4096, 1096
CELLS = 8


def painting():
    """Cobalt (0…1 = strength of the wash) and yellow, unrolled. One cell = one tile."""
    blue, gold = Image.new("L", (W, H), 0), Image.new("L", (W, H), 0)
    db, dg = ImageDraw.Draw(blue), ImageDraw.Draw(gold)
    cw = W // CELLS
    row = lambda z: H * (Z1 - z) / (Z1 - Z0)
    wob = random.Random(3)

    def poly(d, pts, fill, line=0, width=5):
        d.polygon(pts, fill=fill)
        if line:
            d.line([*pts, pts[0], pts[1]], fill=line, width=width, joint="curve")

    def leaf(cx, cy, ang, length, wid, fill, line=0, width=5, vein=True, d=db):
        a = math.radians(ang + wob.uniform(-2, 2))
        c, s = math.cos(a), math.sin(a)
        rim = [(t, wid * math.sin(math.pi * t ** 0.8) ** 0.8) for t in np.linspace(0, 1, 15)]
        pts = [(cx + length * t * c - q * s, cy + length * t * s + q * c) for t, q in rim + [(t, -q) for t, q in rim[::-1]]]
        poly(d, pts, fill, line, width)
        if vein:
            d.line([(cx + length * 0.15 * c, cy + length * 0.15 * s), (cx + length * 0.8 * c, cy + length * 0.8 * s)], fill=line or fill, width=max(2, width - 1))

    def curl(cx, cy, r, start, turns, width, fill):
        n = 60
        for i in range(n):
            t = i / (n - 1)
            a = math.radians(start) + turns * 2 * math.pi * t
            q = r * (1 - 0.82 * t)
            x, y, w = cx + q * math.cos(a), cy + q * math.sin(a), width * (0.45 + 0.55 * math.sin(math.pi * min(1, 0.15 + t)))
            db.ellipse([x - w, y - w, x + w, y + w], fill=fill)

    # rim: a blue band with white leaves, framed in yellow
    top, low = row(0.0688), row(0.0590)
    db.rectangle([0, top, W, low], fill=205)
    for i in range(CELLS * 4):
        x = (i + 0.5) * W / (CELLS * 4)
        for s in (-1, 1):
            leaf(x - 10, (top + low) / 2, s * 32, 62, 15, 26, vein=False)
        db.ellipse([x + 40, (top + low) / 2 - 8, x + 56, (top + low) / 2 + 8], fill=26)
    for z in (0.0560, 0.0112):
        dg.rectangle([0, row(z) - 9, W, row(z) + 9], fill=230)
        for k in (-17, 17):
            db.rectangle([0, row(z) + k - 3, W, row(z) + k + 3], fill=235)
    db.rectangle([0, row(0.0092), W, row(0.0052)], fill=190)

    cy = row(0.0337)
    for i in range(CELLS):
        cx = (i + 0.5) * cw
        # corner ornament on the seam between two tiles
        for ex in (cx - cw / 2, cx + cw / 2):
            if ex <= 0 or ex > W - 10:
                shift = (W,) if ex <= 0 else (-W,)
            else:
                shift = ()
            for sx in (0, *shift):
                x = ex + sx
                for s in (-1, 1):
                    leaf(x, cy, s * 90, 255, 40, 120, 250, 6)
                    for k in (-1, 1):
                        curl(x + k * 62, cy + s * 178, 52, 90 if k > 0 else 90, 0.95 * k * s, 9, 225)
                        leaf(x, cy, s * 90 + k * 46, 120, 24, 215, 0, 4, vein=False)
                dg.ellipse([x - 27, cy - 27, x + 27, cy + 27], fill=235)
                db.ellipse([x - 33, cy - 33, x + 33, cy + 33], outline=250, width=7)
                db.ellipse([x - 8, cy - 8, x + 8, cy + 8], fill=250)
        # rosette
        db.ellipse([cx - 172, cy - 172, cx + 172, cy + 172], outline=150, width=9)
        for k in range(8):
            leaf(cx, cy, 45 * k + 22.5, 150, 26, 225, 0, 4, vein=False)
        for k in range(8):
            leaf(cx, cy, 45 * k, 196 if k % 2 == 0 else 166, 40, 95, 250, 6)
        for k in range(16):
            a = math.radians(22.5 * k + 11.25)
            x, y = cx + 196 * math.cos(a), cy + 196 * math.sin(a)
            db.ellipse([x - 8, y - 8, x + 8, y + 8], fill=235)
        db.ellipse([cx - 50, cy - 50, cx + 50, cy + 50], fill=0, outline=250, width=8)
        dg.ellipse([cx - 41, cy - 41, cx + 41, cy + 41], fill=245)
        for k in range(6):
            a = math.radians(60 * k)
            x, y = cx + 22 * math.cos(a), cy + 22 * math.sin(a)
            db.ellipse([x - 6, y - 6, x + 6, y + 6], fill=235)
    files = []
    for n, im in (("blau", blue), ("gelb", gold)):
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(1.8)), np.float32) / 255
        f = p.dir / f"{n}.png"
        Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f)
        files.append(f)
    return files


blue, gold = painting()
pot = Mat("fayence")
o = pot.node("ShaderNodeSeparateXYZ")
pot.put(o.inputs[0], pot.coord())
x, y, z = o.outputs
uv = pot.node("ShaderNodeCombineXYZ")
rag = pot.mul(pot.sub(pot.noise(420, 4, 0.6), 0.5), 0.0022)                       # a brush is not a ruler
pot.put(uv.inputs[0], pot.add(pot.add(pot.math("DIVIDE", pot.math("ARCTAN2", x, pot.mul(y, -1.0)), 2 * math.pi), 0.5 + 0.5 / CELLS), rag))
pot.put(uv.inputs[1], pot.add(pot.math("DIVIDE", pot.sub(z, Z0), Z1 - Z0), pot.mul(rag, 2.0)))
r2 = pot.math("SQRT", pot.add(pot.mul(x, x), pot.mul(y, y)))
outside = pot.step(pot.sub(r2, pot.add(0.0285, pot.mul(pot.sub(z, Z0), 0.17))), -0.0020, -0.0010)
wash = pot.mul(pot.image(blue, uv.outputs[0], data=True), outside)
sun = pot.mul(pot.image(gold, uv.outputs[0], data=True), outside)
pool = pot.noise(150, 5, 0.6)
wash = pot.math("MULTIPLY", wash, pot.add(0.72, pot.mul(pool, 0.55)), clamp=True)
cloud, fine = pot.noise(34, 5, 0.6), pot.noise(600, 5, 0.65)
glaze = pot.mix(cloud, (0.60, 0.585, 0.53), (0.80, 0.79, 0.745))
col = pot.mix(pot.step(wash, 0.02, 0.55), glaze, (0.105, 0.235, 0.53))
col = pot.mix(pot.step(wash, 0.45, 1.0), col, (0.010, 0.032, 0.165))
col = pot.mix(pot.mul(sun, pot.add(0.65, pot.mul(pool, 0.6))), col, (0.74, 0.40, 0.045))
crack = pot.mul(pot.step(pot.voronoi(150, "DISTANCE_TO_EDGE"), 0.012, 0.0), pot.step(pot.noise(28, 3), 0.42, 0.62))
col = pot.mix(pot.mul(crack, 0.45), col, (0.20, 0.15, 0.10))
col = pot.mix(pot.mul(pot.cavity(0.006), 0.6), col, (0.10, 0.075, 0.05))
chip = pot.step(pot.add(pot.mul(pot.edge(0.0020, 0.0, 1.0, 0.0), 0.62), pot.add(pot.mul(pot.noise(120, 8, 0.68), 0.5), pot.mul(fine, 0.12))), 0.66, 0.685)
col = pot.mix(chip, col, pot.mix(fine, (0.30, 0.105, 0.045), (0.50, 0.21, 0.10)))
rough = pot.lerp(chip, pot.add(0.13, pot.mul(pot.noise(40, 5, dist=1.4), 0.17)), 0.85)
n = pot.bump(pot.add(pot.mul(pot.noise(26, 2), 0.8), pot.mul(pot.noise(260, 3), 0.10)), 0.0006)
pot.set(col, rough, 0.0, pot.bump(pot.inv(chip), 0.00045, normal=n))
hand = lambda r, z, a: (r * (1 + 0.007 * math.sin(a * 2 + z * 50) + 0.003 * math.sin(a * 5 + 1)), z + 0.0005 * math.sin(a * 3) * z / 0.07)
lathe("topf", [(0, 0.0052), (0.0285, 0.0052), (0.0292, 0.0040, 0.0006), (0.0310, 0.0044, 0.0010), (0.0385, 0.0500, 0.03), (0.0398, 0.0552, 0.003), (0.0440, 0.0570, 0.0016),
               (0.0450, 0.0680, 0.0026), (0.0432, 0.0708, 0.0016), (0.0402, 0.0700, 0.0016), (0.0386, 0.0540)], pot.m, segs=80, warp=hand)
dish = Mat("untersatz")
cl, f2 = dish.noise(48, 7, 0.62), dish.noise(420, 6, 0.65)
c2 = dish.mix(cl, (0.30, 0.098, 0.040), (0.47, 0.19, 0.088))
c2 = dish.mix(dish.mul(dish.step(dish.noise(70, 9, 0.7, dist=0.8), 0.5, 0.72), 0.55), c2, (0.62, 0.55, 0.46))
c2 = dish.mix(dish.mul(dish.cavity(0.005), 0.7), c2, (0.07, 0.03, 0.016))
dish.set(c2, dish.add(0.72, dish.mul(cl, 0.2)), 0.0, dish.bump(f2, 0.0003))
lathe("untersatz", [(0, 0.0), (0.0335, 0.0, 0.0012), (0.0425, 0.0090, 0.003), (0.0432, 0.0112, 0.0010), (0.0410, 0.0114, 0.0008), (0.0345, 0.0050, 0.002), (0.0290, 0.0040)], dish.m, segs=64, warp=hand)

soil = Mat("erde")
c1 = soil.noise(260, 8, 0.7)
crumbs = soil.step(soil.voronoi(420), 0.1, 0.55, 1.0, 0.0)
soil.set(soil.mix(c1, (0.060, 0.036, 0.021), (0.215, 0.140, 0.085)), 0.95, 0.0, soil.bump(soil.add(c1, soil.mul(crumbs, 0.5)), 0.0022))
lathe("erde", [(0, 0.0648), (0.006, 0.0645), (0.015, 0.0628), (0.026, 0.0618), (0.0396, 0.0606)], soil.m, segs=40, fill=2,
      warp=lambda r, z, a: (r, z + 0.0022 * noise.noise(V((r * math.cos(a), r * math.sin(a), 0)) * 150)), angle=180)

# ---------------------------------------------------------------- sheets: petal, leaf, sepal
def sheet(name, length, half, outline, rows, cols, mat, fold=0.0, ruffle=0.0, tip=0.0):
    """Flat grid along +X; outline = [(share of length, share of half width)]; fold lifts the edges, ruffle waves them.
    tip = share of the width at which the last row begins to run around the tip: it is round then, not cut off."""
    ts, ws = zip(*outline)
    wide = int(np.argmax(ws))
    station = lambda w: float(np.interp(-w, [-q for q in ws[wide:]], ts[wide:]))      # on the way to the tip
    last = station(tip) if tip else 1.0
    bm = bmesh.new()
    grid = []
    for i in range(rows + 1):
        te = last * (1 - (1 - i / rows) ** 1.25)            # denser towards the tip, where the outline bends most
        w = half * float(np.interp(te, ts, ws))
        row = []
        for k in np.linspace(-1, 1, cols + 1):
            t = te + (i / rows) ** 2 * (station(abs(k) * tip) - last if tip else 0.0)
            row.append(bm.verts.new((length * t, w * k, fold * abs(k) ** 1.5 * w + ruffle * abs(k) ** 3 * math.sin(t * 11 + 2.2 * (k > 0)) * math.sin(math.pi * t))))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for j in range(cols):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    return template(L.obj(name, bm, mat.m, angle=180), name)


PETAL = 0.050
petal = Mat("bluete")
x, y, z = local(petal, "schnur_blatt")
t = petal.math("DIVIDE", x, PETAL)
side = petal.math("DIVIDE", petal.math("ABSOLUTE", y), 0.0112)
streak = petal.noise(1, 5, 0.6, vec=petal.mapping(petal.coord(), scale=(22, 520, 1)))
patch = petal.noise(90, 4, 0.55)
u = petal.add(t, petal.add(petal.mul(petal.sub(streak, 0.5), 0.34), petal.mul(petal.sub(patch, 0.5), 0.12)))
c = petal.mix(petal.step(u, 0.08, 0.42), (0.86, 0.36, 0.030), (0.78, 0.082, 0.040))
c = petal.mix(petal.step(u, 0.42, 1.0), c, (0.71, 0.090, 0.120))
c = petal.mix(petal.mul(petal.step(petal.add(petal.mul(side, 0.55), petal.mul(u, 0.60)), 0.80, 1.12), 0.80), c, (0.85, 0.29, 0.27))
c = petal.mix(petal.mul(petal.step(streak, 0.54, 0.70), 0.45), c, (0.48, 0.022, 0.040))
ridges = petal.noise(1, 2, 0.5, vec=petal.mapping(petal.coord(), scale=(8, 420, 1)))
petal.set(c, petal.add(0.46, petal.mul(patch, 0.16)), 0.0, petal.bump(ridges, 0.0009))
sheet("schnur_blatt", PETAL, 0.0112, [(0, 0.24), (0.12, 0.34), (0.28, 0.56), (0.45, 0.80), (0.60, 0.97), (0.70, 1.0), (0.80, 0.93), (0.89, 0.72), (0.95, 0.46), (0.985, 0.24), (1, 0.0)], 10, 4, petal, fold=0.06, ruffle=0.0006, tip=0.66)


def green(name, length, half, dark, light, veins):
    m = Mat("gruen_" + name)
    x, y, z = local(m, name)
    a = m.math("ABSOLUTE", y)
    rib = m.step(a, 0.0002, 0.0007, 1.0, 0.0)
    # side veins run forward from the midrib
    w = m.math("PINGPONG", m.add(m.mul(m.sub(x, m.mul(a, 0.85)), veins), m.mul(m.noise(160, 3), 0.25)), 0.5)
    vein = m.mul(m.step(w, 0.0, 0.10, 1.0, 0.0), m.step(a, half * 0.95, half * 0.3))
    cloud, small = m.noise(70, 6, 0.6), m.noise(500, 4, 0.6)
    c = m.mix(m.add(m.mul(cloud, 0.7), m.mul(small, 0.3)), dark, light)
    c = m.mix(m.mul(m.max(rib, m.mul(vein, 0.55)), 0.6), c, tuple(min(1, q * 1.7 + 0.02) for q in light))
    h = m.sub(m.mul(m.noise(230, 3), 0.35), m.max(m.mul(rib, 1.0), m.mul(vein, 0.7)))
    m.set(c, m.add(0.42, m.mul(cloud, 0.2)), 0.0, m.bump(h, 0.0006))
    return m


leaf = green("schnur_laub", 0.058, 0.0125, (0.040, 0.135, 0.030), (0.120, 0.300, 0.062), 150)
sheet("schnur_laub", 0.058, 0.0125, [(0, 0.10), (0.10, 0.11), (0.18, 0.30), (0.30, 0.72), (0.42, 0.96), (0.52, 1.0), (0.66, 0.86), (0.80, 0.58), (0.92, 0.26), (1, 0.03)], 9, 4, leaf, fold=0.22, ruffle=0.0010)
sepal = green("schnur_kelch", 0.024, 0.0066, (0.055, 0.150, 0.034), (0.140, 0.300, 0.070), 260)
sheet("schnur_kelch", 0.024, 0.0066, [(0, 0.52), (0.2, 0.85), (0.4, 1.0), (0.6, 0.90), (0.8, 0.58), (0.93, 0.24), (1, 0.04)], 6, 2, sepal, fold=0.10)

stem = Mat("stiel")
x, y, z = local(stem, "schnur_stiel")
fib = stem.noise(1, 4, 0.6, vec=stem.mapping(stem.coord(), scale=(30, 700, 700)))
c = stem.mix(fib, (0.060, 0.160, 0.036), (0.150, 0.310, 0.072))
c = stem.mix(stem.step(x, 0.030, 0.0), c, (0.135, 0.075, 0.045))
stem.set(c, 0.5, 0.0, stem.bump(fib, 0.0004))
template(tube("schnur_stiel", [V((0.150 * i / 16, 0, 0)) for i in range(17)], lambda t: 0.0030 - 0.0009 * t + 0.0010 * max(0, t - 0.93) / 0.07, stem.m, sides=8), "schnur_stiel")

# golden middle: a cushion of stamens
heart = Mat("staub")
x, y, z = local(heart, "haut_mitte")
h = heart.step(z, 0.0030, 0.0076)
c = heart.mix(h, (0.24, 0.085, 0.015), (0.93, 0.50, 0.045))
heart.set(heart.mix(heart.mul(heart.step(heart.noise(900, 3), 0.5, 0.7), 0.5), c, (0.98, 0.70, 0.18)), 0.72, 0.0)
bits = [lathe("k", [(0, 0.0038), (0.004, 0.0034), (0.0068, 0.0020), (0.0078, 0.0)], heart.m, segs=18, angle=180)]
for i in range(74):
    a, r = 2.39996 * i, 0.0074 * math.sqrt((i + 0.5) / 74)
    d = V((math.cos(a) * r * 60, math.sin(a) * r * 60, 1)).normalized()
    b = V((math.cos(a) * r, math.sin(a) * r, 0.0036 * (1 - (r / 0.0078) ** 2) - 0.0002))
    q = lathe("s", [(0, 0.0041), (0.00062, 0.0037), (0.00058, 0.0028), (0.00030, 0.0022), (0.00030, 0.0)], heart.m, segs=5, angle=180)
    q.data.transform(at_z(b, d, a) @ Matrix.Diagonal((1, 1, rnd.uniform(0.8, 1.15), 1)))
    bits.append(q)
template(join("haut_mitte", bits), "haut_mitte")

# ---------------------------------------------------------------- the visitor
S = 1024
wing_len, wing_h = 0.0235, 0.0320
fore = [(0.0004, 0.0010), (0.0050, 0.0088), (0.0110, 0.0142), (0.0180, 0.0170), (0.0222, 0.0166), (0.0226, 0.0140), (0.0200, 0.0098), (0.0176, 0.0056), (0.0150, 0.0014), (0.0070, -0.0010)]
hind = [(0.0004, -0.0004), (0.0080, -0.0006), (0.0145, -0.0010), (0.0166, -0.0046), (0.0158, -0.0088), (0.0126, -0.0122), (0.0086, -0.0138), (0.0050, -0.0126), (0.0026, -0.0080)]
curve = lambda pts: [(q.x, q.y) for q in catmull([V((a, b, 0)) for a, b in [*pts, pts[0]]], 5)][:-1]


def wing_picture():
    """Morpho blue with dark margins and white dots; x = away from the body, y = forward."""
    im = Image.new("RGB", (S, S), (10, 14, 30))
    d = ImageDraw.Draw(im)
    k = S / 0.034
    px = lambda a, b: (a * k + 60, S / 2 - (b - 0.0016) * k)
    for pts, c0 in ((hind, (0.0050, -0.0050)), (fore, (0.0080, 0.0060))):
        out = curve(pts)
        for i in range(26):
            t = 0.90 - 0.72 * i / 25
            f = (i / 25) ** 0.8
            d.polygon([px(c0[0] + (a - c0[0]) * t, c0[1] + (b - c0[1]) * t) for a, b in out], fill=(int(18 + 72 * f), int(78 + 112 * f), int(190 + 58 * f)))
        for a, b in out[::3]:
            d.line([px(0.0010, 0.0004), px(c0[0] + (a - c0[0]) * 0.93, c0[1] + (b - c0[1]) * 0.93)], fill=(8, 22, 62), width=5)
        for i, (a, b) in enumerate(out[2::4]):
            if a < 0.0120 or (pts is fore and b < 0.0050) or (pts is hind and b > -0.0030):
                continue
            q = px(c0[0] + (a - c0[0]) * 0.93, c0[1] + (b - c0[1]) * 0.93)
            r = 8 + 3 * (i % 2)
            d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=(236, 240, 246))
    f = p.dir / "fluegel.png"
    im.filter(ImageFilter.GaussianBlur(2.2)).save(f)
    return f, k


pic, k = wing_picture()
wing = Mat("fluegel")
x, y, z = local(wing, "haut_fluegel")
uv = wing.node("ShaderNodeCombineXYZ")
wing.put(uv.inputs[0], wing.math("DIVIDE", wing.add(wing.mul(x, k), 60), S))
wing.put(uv.inputs[1], wing.add(wing.math("DIVIDE", wing.mul(wing.sub(y, 0.0016), k), S), 0.5))
wing.set(wing.image(pic, uv.outputs[0], extension="EXTEND"), 0.34, 0.0, wing.bump(wing.noise(1, 3, 0.6, vec=wing.mapping(wing.coord(), scale=(200, 900, 1))), 0.0003))
bm = bmesh.new()
for pts in (fore, hind):
    f = bm.faces.new([bm.verts.new((a, b, 0.0003 if pts is fore else 0.0)) for a, b in curve(pts)])
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
bmesh.ops.triangulate(bm, faces=bm.faces)
template(L.obj("haut_fluegel", bm, wing.m, angle=180), "haut_fluegel")

fur = Mat("pelz")
fur.set(fur.mix(fur.noise(700, 3), (0.012, 0.012, 0.018), (0.085, 0.075, 0.075)), 0.85, 0.0, fur.bump(fur.noise(900, 3), 0.0004))
body = [tube("leib", [V((0, y_, 0.0006 - 6 * y_ * y_)) for y_ in np.linspace(-0.0105, 0.0070, 12)], lambda t: 0.0003 + 0.00135 * math.sin(math.pi * min(1, 0.06 + 0.93 * t)) ** 0.6 * (0.75 + 0.35 * (t > 0.55)), fur.m, sides=7)]
for s in (-1, 1):
    body.append(tube("fuehler", catmull([(s * 0.0004, 0.0064, 0.0010), (s * 0.0022, 0.0100, 0.0030), (s * 0.0044, 0.0132, 0.0038)], 3), lambda t: 0.00013 + 0.00022 * (t > 0.88), fur.m, sides=4))
template(join("falter", body), "falter")

# ---------------------------------------------------------------- sign for the kind that wants light
mes, dark = brass(polish=0.8), Mat("gravur")
dark.set((0.05, 0.025, 0.010), 0.6)
rays = []
for i in range(16):
    a, long_ = 2 * math.pi * i / 16, i % 2 == 0
    bm = bmesh.new()
    r0, r1, w = 0.0064, 0.0125 if long_ else 0.0106, 0.0013
    pts = [(r0, -w), (r0, w), (r1, 0.0)]
    lo = [bm.verts.new((a_, b_, -0.0005)) for a_, b_ in pts]
    hi = [bm.verts.new((a_ * (0.98 if a_ > 0.01 else 1), b_ * 0.4, 0.0007)) for a_, b_ in pts]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for j in range(3):
        bm.faces.new((lo[j], lo[(j + 1) % 3], hi[(j + 1) % 3], hi[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    q = L.obj("strahl", bm, mes, angle=30)
    q.data.transform(Matrix.Rotation(a, 4, "Z"))
    rays.append(q)
rays.append(lathe("scheibe", [(0, -0.0008), (0.0068, -0.0008, 0.0003), (0.0070, 0.0006, 0.0005), (0.0060, 0.0013, 0.0006), (0.0036, 0.0022, 0.003), (0, 0.0025)], mes, segs=30, fill=3))
for s in (-1, 1):
    e = lathe("auge", [(0, 0.0006), (0.00062, 0.0003), (0.0007, 0)], dark.m, segs=8, angle=180)
    e.data.transform(Matrix.Translation((s * 0.0022, 0.0012, 0.0020)))
    rays.append(e)
rays.append(tube("mund", catmull([(-0.0026, -0.0010, 0.0019), (-0.0014, -0.0024, 0.0019), (0.0014, -0.0024, 0.0019), (0.0026, -0.0010, 0.0019)], 5), 0.00030, dark.m, sides=5))
sonne = join("sonne", rays)
tilt = Matrix.Rotation(math.radians(66), 4, "X")
sonne.data.transform(Matrix.Translation((-0.0255, -0.0150, 0.0985)) @ tilt)
rod = tube("stab", [V((-0.0255, -0.0138 + 0.002 * (1 - t), 0.055 + 0.0415 * t)) for t in np.linspace(0, 1, 5)], 0.0010, mes, sides=8)
join("sonne", [sonne, rod])


def pose():
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH" and o.matrix_world.translation.x > 0.2 or o.name.startswith("haut"):
            bpy.data.objects.remove(o)


p.finish(weights={"topf": 1.0, "untersatz": 0.7, "erde": 0.55, "schnur_blatt": 2.1, "schnur_laub": 1.5, "schnur_kelch": 1.5, "schnur_stiel": 0.8, "haut_mitte": 1.3, "haut_fluegel": 2.4, "falter": 1.2, "sonne": 1.6},
         nodes=("erde", "sonne", *AT), pose=pose)
