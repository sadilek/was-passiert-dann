"""Firecracker: a paper sleeve folded in zigzag and tied with twine. Node `frosch`, origin in its centre, with the fuse
`lunte` as a child. Run: pipeline/.venv/bin/python pipeline/parts/d_knallfrosch.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along
import bmesh
from mathutils import Matrix, noise
from PIL import Image, ImageDraw, ImageFilter

import d_lib as L
from d_lib import V, Mat, Part, catmull, coords, cord, font, join, plane_image, resample, tube

p = Part("knallfrosch", px=1024)
rnd = random.Random(8)
RUNS, HZ, LX, LY = 5, 0.0282, 0.0385, 0.0385     # number of folds, half height, half lengths of the footprint


# ---------------------------------------------------------------- printed label on the outer fold
def label():
    S, w, h = 3, 760, 540
    im = Image.new("RGB", (w * S, h * S), (150, 26, 20))
    dr = ImageDraw.Draw(im)
    gold, ink, cream = (228, 176, 66), (30, 20, 18), (240, 224, 186)
    s = S
    dr.rectangle((12 * s, 12 * s, (w - 12) * s, (h - 12) * s), outline=gold, width=5 * s)
    dr.rectangle((22 * s, 22 * s, (w - 22) * s, (h - 22) * s), outline=gold, width=2 * s)

    def text(t, y, size, fill, face="federo", tr=0, x0=w / 2):
        f = font(face, size * s)
        tw = sum(dr.textlength(c, font=f) + tr * s for c in t) - tr * s
        x = x0 * s - tw / 2
        for c in t:
            dr.text((x, y * s), c, font=f, fill=fill)
            x += dr.textlength(c, font=f) + tr * s
    # the twine covers the middle, so everything is set in two halves
    lx, rx = w * 0.245, w * 0.755
    text("KNALL-", 44, 72, gold, tr=4, x0=w * 0.215)
    text("FROSCH", 44, 72, gold, tr=4, x0=w * 0.785)
    text("EINMAL ZÜNDEN.", 462, 35, cream, face="alegreya-sans-700", tr=1, x0=w * 0.225)
    text("EINMAL LAUFEN.", 462, 35, cream, face="alegreya-sans-700", tr=1, x0=w * 0.775)
    r2 = random.Random(2)

    def star(cx, cy, r0):
        pts = []
        for i in range(32):
            a = math.pi * 2 * i / 32
            r = (1.0 if i % 2 == 0 else 0.66) * r0 * s * r2.uniform(0.92, 1.12)
            pts.append((cx * s + r * math.cos(a), cy * s + r * math.sin(a)))
        dr.polygon(pts, fill=gold)
        dr.polygon([(cx * s + (x - cx * s) * 0.80, cy * s + (y - cy * s) * 0.80) for x, y in pts], fill=cream)
    star(lx, 300, 158)
    star(rx, 300, 158)
    text("1", 208, 190, (164, 32, 24), x0=lx - 4)
    text("Sekunde", 352, 40, ink, face="alegreya-sans-700", x0=lx)
    cx, cy = rx * s, 300 * s
    F = 0.86                                    # size of the frog
    g = (38, 92, 62)

    def ell(x, y, rx, ry, fill, out=None, wd=0):
        dr.ellipse((cx + (x - rx) * F * s, cy + (y - ry) * F * s, cx + (x + rx) * F * s, cy + (y + ry) * F * s), fill=fill, outline=out, width=wd * s)

    def limb(points, r0, r1):
        q = catmull([V((x, y, 0)) for x, y in points], 14)
        for i, c in enumerate(q):
            r = r0 + (r1 - r0) * i / len(q)
            ell(c.x, c.y, r, r, g)
    for m in (-1, 1):
        limb([(m * 40, 40), (m * 92, 8), (m * 112, 52), (m * 74, 78), (m * 128, 90)], 24, 9)
        limb([(m * 34, 34), (m * 46, 62), (m * 40, 92)], 12, 8)
        for k in (-14, 0, 14):
            limb([(m * 126, 88), (m * 148, 88 + k)], 6, 5)
            limb([(m * 40, 90), (m * 40 + k * 1.2, 104)], 5, 5)
    ell(0, 26, 62, 56, g)
    ell(0, -22, 62, 42, g)
    ell(0, 44, 42, 38, (196, 200, 120))
    for m in (-1, 1):
        ell(m * 34, -58, 22, 22, g)
        ell(m * 34, -60, 15, 15, cream)
        ell(m * 34 - 0, -58, 7, 10, ink)
    dr.arc((cx - 44 * F * s, cy - 48 * F * s, cx + 44 * F * s, cy + 4 * F * s), 20, 160, fill=ink, width=5 * s)
    im = im.resize((w, h), Image.LANCZOS)
    f = p.dir / "etikett.png"
    im.save(f)
    return f


# ---------------------------------------------------------------- paper
def paper(name, printed=False):
    m = Mat(name)
    x, y, z = coords(m, (0, 0, 0.03))
    fib = m.noise(900, 4, 0.7)
    cl = m.noise(48, 6)
    col = m.mix(cl, (0.270, 0.018, 0.013), (0.405, 0.040, 0.024))
    # thin gold bands along the upper and lower rim
    for zz in (0.0225, -0.0225):
        col = m.mix(m.mul(m.step(m.math("ABSOLUTE", m.sub(z, zz)), 0.0011, 0.0014, 1.0, 0.0), 0.9), col, (0.72, 0.47, 0.13))
    if printed:
        im = plane_image(m, label(), m.add(m.math("DIVIDE", x, 0.0600), 0.5), m.add(m.math("DIVIDE", z, 0.0426), 0.5), data=False)
        inside = m.mul(m.step(m.math("ABSOLUTE", x), 0.0298, 0.0300, 1.0, 0.0), m.step(m.math("ABSOLUTE", z), 0.0211, 0.0213, 1.0, 0.0))
        col = m.mix(inside, col, im)
    # creases catch light and lose their colour
    v = m.math("ABSOLUTE", m.sub(m.noise(70, 5, 0.62, stretch=(1, 1, 0.45), dist=0.9), 0.5))
    crease = m.mul(m.step(v, 0.0, 0.012, 1.0, 0.0), m.step(m.noise(60, 3), 0.48, 0.70))
    e = m.edge(0.0012, 0.28, 0.55, 0.45, 260)
    bare = (0.60, 0.40, 0.27)
    col = m.mix(m.mul(crease, 0.30), col, bare)
    col = m.mix(m.mul(m.step(m.noise(300, 7, 0.7), 0.62, 0.72), 0.4), col, bare)
    col = m.mix(m.mul(m.cavity(0.007), 0.75), col, m.mix(1.0, col, (0.16, 0.09, 0.07), "MULTIPLY"))
    col = m.mix(m.mul(e, 0.7), col, bare)
    h = m.add(m.mul(fib, 0.22), m.add(m.mul(m.step(v, 0.0, 0.10), 0.7), m.mul(m.noise(120, 4), 0.8)))
    return m.set(col, m.add(0.56, m.mul(cl, 0.25)), 0.0, m.bump(h, 0.0006))


red, printed = paper("papier"), paper("papier_druck", True)
grey = Mat("pappe")
n = grey.noise(500, 5)
grey.set(grey.mix(n, (0.10, 0.07, 0.045), (0.24, 0.17, 0.11)), 0.9, 0.0, grey.bump(n, 0.0006))

# ---------------------------------------------------------------- zigzag path: pinched in the middle by the twine
T = 0.0142                                         # thickness of one run at its ends
ys = [(i - (RUNS - 1) / 2) for i in range(RUNS)]


def lane(i, x):
    pinch = math.exp(-(x / 0.0135) ** 2)
    return ys[i] * (0.0151 - 0.0034 * pinch)


path = []
for i in range(RUNS):
    d = 1 if i % 2 == 0 else -1
    r = 0.0151 / 2
    xs = [d * (-LX + r + 0.0070 + (2 * (LX - r - 0.0070)) * k / 26) for k in range(27)]
    if i == 0:
        xs = [d * -LX * 0.97] + xs
    if i == RUNS - 1:
        xs = xs + [d * LX * 0.97]
    path += [V((x, lane(i, x), 0)) for x in xs]
    if i < RUNS - 1:                               # half circle to the next run
        cx = d * (LX - r - 0.0070)
        for k in range(1, 12):
            a = -math.pi / 2 + math.pi * k / 12
            path.append(V((cx + d * (r + 0.0066) * math.cos(a), (ys[i] + 0.5) * 0.0151 + r * math.sin(a), 0)))
path, length = resample(catmull(path, 2), 0.0021)


def section(t_half, h, n_side=9, n_cap=5):
    """Flattened tube: straight flanks with rounded top and bottom; returns (across, z) going around."""
    r = min(t_half, 0.0052)
    out = []
    for k in range(n_side):
        out.append((t_half, -h + r + (2 * (h - r)) * k / (n_side - 1)))
    for k in range(1, n_cap):
        a = math.pi * k / n_cap
        out.append((t_half * math.cos(a), h - r + r * math.sin(a)))
    for k in range(n_side):
        out.append((-t_half, h - r - (2 * (h - r)) * k / (n_side - 1)))
    for k in range(1, n_cap):
        a = math.pi + math.pi * k / n_cap
        out.append((t_half * math.cos(a), -h + r + r * math.sin(a)))
    return out


bm = bmesh.new()
rings = []
for i, q in enumerate(path):
    t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
    side = V((-t.y, t.x, 0))
    pinch = math.exp(-(q.x / 0.0125) ** 2)
    bend = min(1, max(0, (abs(q.x) - 0.026) / 0.008))
    th = (T / 2) * (1 - 0.24 * pinch) * (1 - 0.10 * bend)
    end = min(i, len(path) - 1 - i)
    th *= 0.80 + 0.20 * min(1, end / 4)
    h = HZ * (1 - 0.045 * pinch + 0.010 * math.sin(i * 0.9))
    ring = []
    for j, (a, z) in enumerate(section(th, h)):
        w = 0.00055 * noise.noise(V((q.x * 90, q.y * 90 + (a > 0) * 7, z * 110))) + 0.00030 * noise.noise(V((q.x * 260, q.y * 200, z * 260)))
        ring.append(bm.verts.new(q + side * (a + (w if a > 0 else -w)) + V((0, 0, z))))
    rings.append(ring)
m = len(rings[0])
for a, b in zip(rings, rings[1:]):
    for j in range(m):
        bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
body = L.obj("papier", bm, red, angle=65)
body.data.materials.append(printed)
# the flank towards the player carries the label
for f in body.data.polygons:
    if f.center.y < -0.0285 and abs(f.normal.y) > 0.6 and abs(f.center.x) < 0.0305:
        f.material_index = 1
caps = []
for q, d in ((path[0], -1), (path[-1], 1 if RUNS % 2 else -1)):
    c = L.box("stopfen", (0.0008, T * 0.66, 2 * HZ - 0.004), grey.m, 0.0003, 1, at=(q.x - d * 0.0012, q.y, 0))
    caps.append(c)
body["dichte"] = 1.0

# ---------------------------------------------------------------- twine: three turns around the waist and a bow
tw = Mat("bindfaden")
f1 = tw.noise(700, 5, 0.7)
tw.set(tw.mix(f1, (0.30, 0.20, 0.10), (0.56, 0.42, 0.25)), 0.88, 0.0, tw.bump(f1, 0.0008))
string = []


def twisted(name, pts, r=0.00115, pitch=0.0042):
    """Two plies wound around each other."""
    pts, ln = resample(pts, 0.0011)
    out = []
    for k in (0, 1):
        q = []
        prev = V((0.3, 0.2, 1)).normalized()
        s = 0.0
        for i, c in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            nrm = (prev - t * prev.dot(t)).normalized()
            prev = nrm
            bi = t.cross(nrm)
            a = 2 * math.pi * s / pitch + k * math.pi
            q.append(c + (nrm * math.cos(a) + bi * math.sin(a)) * r * 0.55)
            if i + 1 < len(pts):
                s += (pts[i + 1] - c).length
        out.append(tube(name, q, r * 0.72, tw.m, sides=5))
    return join(name, out)


yo = abs(lane(0, 0)) + T / 2 * 0.76 + 0.0009
zo = HZ * 0.955 + 0.0009
for k in range(3):
    x = -0.0030 + 0.0029 * k
    loop = []
    n = 60
    for i in range(n + 1):
        a = 2 * math.pi * i / n + 0.6
        # superellipse around the bundle
        c, s = math.cos(a), math.sin(a)
        e = 0.32
        loop.append(V((x + 0.0029 * (i / n) + 0.0003 * math.sin(a * 3 + k), math.copysign(abs(c) ** e, c) * yo, math.copysign(abs(s) ** e, s) * zo)))
    string.append(twisted("schlag", loop))
top = V((0.0, -0.010, zo + 0.0016))
for sg in (-1, 1):
    string.append(twisted("schleife", catmull([top, top + V((sg * 0.006, -0.002, 0.0035)), top + V((sg * 0.0155, -0.0045, 0.0038)), top + V((sg * 0.0185, 0.0005, 0.0012)), top + V((sg * 0.0125, 0.0036, 0.0008)), top + V((sg * 0.002, 0.001, 0.0014))], 10)))
    string.append(twisted("ende", catmull([top, top + V((sg * 0.004, -0.0045, 0.0008)), top + V((sg * 0.0075, -0.0120, -0.0004)), top + V((sg * 0.0095, -0.0210, -0.0006))], 10)))
kn = L.lathe("knoten", [(0, 0.0022), (0.0018, 0.0015), (0.0025, 0), (0.0018, -0.0015), (0, -0.0022)], tw.m, segs=14, angle=180,
             warp=lambda r, z, a: (r * (1 + 0.15 * math.sin(3 * a)), z))
kn.data.transform(Matrix.Translation(top) @ Matrix.Rotation(1.2, 4, "Y"))
string.append(kn)
frosch = join("frosch", [body, *caps, *string])
frosch.location = (0, 0, 0.03)

# ---------------------------------------------------------------- fuse out of the last fold; arc share 0 = its free end
e = path[-1]
pts = [V((0.0365, e.y + 0.0040, 0.0435)), V((0.0345, e.y + 0.0015, 0.0460)), V((0.0290, e.y - 0.0020, 0.0440)), V((0.0225, e.y - 0.0010, 0.0370)), V((0.0190, e.y, 0.0270)), V((0.0180, e.y, 0.0180))]
c = cord("lunte", catmull(pts, 14), 0.0023, step=0.0024, wrap=(0.009, 0.0), sides=8)
c.parent = frosch
p.finish(nodes=("frosch", "lunte"), samples=24)
