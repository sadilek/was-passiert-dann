"""Matchbox with a half-open drawer; one long match (node `zuendholz`) sticks out at +X. The label is drawn here.
Run: pipeline/.venv/bin/python pipeline/parts/d_streichholz.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along
import bmesh
from mathutils import Matrix, noise
from PIL import Image, ImageDraw, ImageFilter

import d_lib as L
from d_lib import V, Mat, Part, at_z, box, brass, catmull, duplicate, font, join, lathe, screw

p = Part("streichholz", px=1024)
rnd = random.Random(5)
X0, X1 = -0.0575, 0.046            # sleeve
HW, H = 0.030, 0.040               # half width, height

# ---------------------------------------------------------------- label artwork, printed in four slightly misaligned colours
S = 3
W_, H_ = 1034 * S, 600 * S
CREAM, INK, RED, GREEN, GOLD = (236, 220, 184), (28, 24, 24), (164, 44, 32), (34, 92, 92), (226, 160, 46)


def spline(points, n=24):
    return [(q.x, q.y) for q in catmull([V((x, y, 0)) for x, y in points], n)]


def ribbon(dr, points, width, fill):
    """Body of varying thickness along a curve; width(t) in pixels."""
    pts = spline(points)
    for i, (x, y) in enumerate(pts):
        r = width(i / (len(pts) - 1))
        dr.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def label():
    im = Image.new("RGB", (W_, H_), CREAM)
    dr = ImageDraw.Draw(im)
    s = S
    dr.rectangle((14 * s, 14 * s, W_ - 14 * s, H_ - 14 * s), fill=RED)
    dr.rectangle((26 * s, 26 * s, W_ - 26 * s, H_ - 26 * s), fill=CREAM)
    dr.rectangle((33 * s, 33 * s, W_ - 33 * s, H_ - 33 * s), fill=GREEN)
    # rays behind the animal
    cx, cy = W_ / 2, 300 * s
    clip = Image.new("L", (W_, H_), 0)
    ImageDraw.Draw(clip).rectangle((33 * s, 33 * s, W_ - 33 * s, H_ - 33 * s), fill=255)
    rays = Image.new("L", (W_, H_), 0)
    rd = ImageDraw.Draw(rays)
    for i in range(28):
        a, b = 2 * math.pi * i / 28, 2 * math.pi * (i + 0.5) / 28
        rd.polygon([(cx, cy), (cx + 900 * s * math.cos(a), cy + 900 * s * math.sin(a)), (cx + 900 * s * math.cos(b), cy + 900 * s * math.sin(b))], fill=70)
    rays = Image.composite(rays, Image.new("L", (W_, H_), 0), clip)
    im.paste(Image.new("RGB", (W_, H_), GOLD), (0, 0), rays)
    dr = ImageDraw.Draw(im)
    dr.ellipse((cx - 205 * s, cy - 172 * s, cx + 205 * s, cy + 172 * s), fill=RED)
    dr.ellipse((cx - 196 * s, cy - 163 * s, cx + 196 * s, cy + 163 * s), fill=GOLD)
    dr.ellipse((cx - 188 * s, cy - 155 * s, cx + 188 * s, cy + 155 * s), outline=INK, width=3 * s)
    # match, standing upright
    dr.polygon([(cx - 9 * s, cy + 150 * s), (cx + 9 * s, cy + 150 * s), (cx + 8 * s, cy - 52 * s), (cx - 8 * s, cy - 52 * s)], fill=CREAM, outline=INK)
    for w, col, top in ((44, RED, -168), (28, (232, 120, 34), -138), (14, (250, 226, 150), -112)):
        fl = spline([(cx, cy + top * s), (cx + w * 0.55 * s, cy + (top * 0.42 - 44) * s), (cx + w * s, cy - 62 * s), (cx + w * 0.55 * s, cy - 34 * s), (cx, cy - 28 * s),
                     (cx - w * 0.6 * s, cy - 36 * s), (cx - w * 0.9 * s, cy - 66 * s), (cx - w * 0.3 * s, cy + (top * 0.42 - 50) * s), (cx, cy + top * s)])
        dr.polygon(fl, fill=col, outline=INK if w == 44 else None)
    dr.ellipse((cx - 13 * s, cy - 62 * s, cx + 13 * s, cy - 28 * s), fill=INK)
    # salamander winding around it
    body = [(cx - 168 * s, cy + 92 * s), (cx - 120 * s, cy + 128 * s), (cx - 50 * s, cy + 104 * s), (cx + 14 * s, cy + 58 * s), (cx + 62 * s, cy + 48 * s),
            (cx + 92 * s, cy + 14 * s), (cx + 66 * s, cy - 26 * s), (cx + 106 * s, cy - 74 * s)]
    wid = lambda t: s * (3 + 23 * math.sin(math.pi * min(1, max(0, t * 0.86 + 0.02))) ** 0.9 if t < 0.88 else 3 + 23 * 0.72)
    for (x, y), (kx, ky), (fx, fy) in (((14, 66), (30, 110), (58, 118)), ((-12, 60), (-42, 40), (-62, 62)), ((86, 6), (128, 26), (146, 6)), ((74, -10), (34, -14), (28, -44))):
        q = spline([(cx + x * s, cy + y * s), (cx + kx * s, cy + ky * s), (cx + fx * s, cy + fy * s)], 12)
        for i, (qx, qy) in enumerate(q):
            r = (10 - 3 * i / len(q)) * s
            dr.ellipse((qx - r, qy - r, qx + r, qy + r), fill=INK)
        ex, ey = q[-1]
        for k in (-0.9, -0.3, 0.3, 0.9):
            a = math.atan2(fy - ky, fx - kx) + k
            dr.line((ex, ey, ex + 15 * s * math.cos(a), ey + 15 * s * math.sin(a)), fill=INK, width=5 * s)
    ribbon(dr, body, wid, INK)
    hx, hy = cx + 112 * s, cy - 86 * s
    dr.ellipse((hx - 25 * s, hy - 25 * s, hx + 23 * s, hy + 21 * s), fill=INK)
    for ex in (-15, 10):
        dr.ellipse((hx + (ex - 6) * s, hy - 15 * s, hx + (ex + 6) * s, hy - 3 * s), fill=CREAM)
        dr.ellipse((hx + (ex - 1) * s, hy - 13 * s, hx + (ex + 5) * s, hy - 6 * s), fill=INK)
    pts = spline(body)
    r2 = random.Random(3)
    for t in (0.14, 0.24, 0.33, 0.41, 0.50, 0.58, 0.67, 0.75, 0.84):
        x, y = pts[int(t * (len(pts) - 1))]
        r = wid(t) * 0.42
        ox, oy = r2.uniform(-0.6, 0.6) * r, r2.uniform(-0.6, 0.6) * r
        dr.ellipse((x + ox - r, y + oy - r * 0.8, x + ox + r, y + oy + r * 0.8), fill=(244, 190, 50))
    # lettering
    def text(t, y, size, fill, face="federo", shadow=None, cxx=cx, tracking=0):
        f = font(face, size * s)
        w = sum(dr.textlength(c, font=f) + tracking * s for c in t) - tracking * s
        x = cxx - w / 2
        for c in t:
            if shadow:
                dr.text((x + 4 * s, y * s + 4 * s), c, font=f, fill=shadow)
            dr.text((x, y * s), c, font=f, fill=fill)
            x += dr.textlength(c, font=f) + tracking * s
    dr.rectangle((33 * s, 44 * s, W_ - 33 * s, 122 * s), fill=RED)
    dr.rectangle((33 * s, 49 * s, W_ - 33 * s, 117 * s), outline=GOLD, width=2 * s)
    text("ZWIRBELS STURMHÖLZER", 49, 62, CREAM, shadow=INK, tracking=5)
    text("MARKE", 235, 40, GOLD, cxx=W_ * 0.155, tracking=4)
    text("Feuer-", 280, 56, CREAM, cxx=W_ * 0.155, shadow=INK)
    text("salamander", 338, 42, CREAM, cxx=W_ * 0.155, shadow=INK)
    text("60", 235, 92, CREAM, cxx=W_ * 0.848, shadow=INK)
    text("HÖLZER", 338, 38, GOLD, cxx=W_ * 0.848, tracking=4)
    dr.rectangle((33 * s, 490 * s, W_ - 33 * s, 556 * s), fill=CREAM)
    dr.line((33 * s, 494 * s, W_ - 33 * s, 494 * s), fill=RED, width=3 * s)
    text("Brennen bei jedem Wetter. Auch wenn sie nicht sollen.", 499, 44, INK, face="alegreya-sans-700")
    im = im.resize((W_ // S, H_ // S), Image.LANCZOS)
    # misregistration of the red plate and paper wear
    r, g, b = im.split()
    r.paste(r.transform(r.size, Image.AFFINE, (1, 0, 0.9, 0, 1, -0.6)).crop((3, 3, r.width - 3, r.height - 3)), (3, 3))
    im = Image.merge("RGB", (r, g, b))
    f = p.dir / "etikett.png"
    im.save(f)
    return f


# ---------------------------------------------------------------- materials
def paper_wear(m, col, tint=(0.52, 0.42, 0.29), amount=1.0):
    """Rubbed edges down to the grey board, handling marks, a few creases."""
    e = m.edge(0.0005, 0.30, 0.55, 0.45, 260)
    col = m.mix(m.mul(m.step(m.noise(55, 6), 0.35, 0.8), 0.35 * amount), col, m.mix(1.0, col, (0.72, 0.58, 0.40), "MULTIPLY"))
    col = m.mix(m.mul(m.step(m.noise(330, 7, 0.7), 0.60, 0.70), 0.35 * amount), col, tint)
    col = m.mix(m.mul(m.cavity(0.004), 0.55), col, m.mix(1.0, col, (0.35, 0.26, 0.18), "MULTIPLY"))
    return m.mix(m.mul(e, 0.9), col, tint), e


def card(name, color, amount=1.0):
    m = Mat(name)
    col, e = paper_wear(m, m.mix(m.noise(800, 3), color, tuple(c * 0.8 for c in color)), amount=amount)
    return m.set(col, m.add(0.72, m.mul(m.noise(60, 4), 0.2)), 0.0, m.bump(m.add(m.noise(900, 4), m.mul(m.noise(70, 3), 1.6)), 0.00016))


art = label()
lab = Mat("etikett")
o = lab.node("ShaderNodeSeparateXYZ")
lab.put(o.inputs[0], lab.coord())
uv = lab.node("ShaderNodeCombineXYZ")
# readable from the game's +Z side (Blender -Y): text runs along +X, its top edge points to +Y
lab.put(uv.inputs[0], lab.math("DIVIDE", lab.sub(o.outputs[0], X0), X1 - X0))
lab.put(uv.inputs[1], lab.add(lab.math("DIVIDE", o.outputs[1], 2 * HW), 0.5))
col, e = paper_wear(lab, lab.image(art, uv.outputs[0], extension="EXTEND"), amount=0.8)
scuff = lab.step(lab.noise(520, 4, 0.7, stretch=(0.08, 1, 1), dist=0.3), 0.66, 0.72)
col = lab.mix(lab.mul(scuff, 0.5), col, (0.66, 0.56, 0.42))
lab.set(col, lab.add(0.42, lab.mul(lab.noise(60, 5), 0.3)), 0.0,
        lab.bump(lab.add(lab.mul(lab.noise(700, 3), 0.4), lab.add(lab.noise(60, 3), lab.mul(scuff, -0.3))), 0.00022))

side = Mat("reibflaeche")            # red phosphorus with strike marks
grain = side.noise(1500, 3, 0.7)
dots = side.step(side.voronoi(760), 0.30, 0.42, 1.0, 0.0)
c = side.mix(dots, (0.085, 0.030, 0.022), (0.16, 0.048, 0.032))
marks = side.step(side.noise(240, 5, 0.6, stretch=(0.06, 1, 1)), 0.60, 0.68)
o = side.node("ShaderNodeSeparateXYZ")
side.put(o.inputs[0], side.coord())
mid = side.step(side.math("ABSOLUTE", side.sub(o.outputs[2], 0.020)), 0.004, 0.013, 1.0, 0.0)
c = side.mix(side.mul(side.mul(marks, mid), 0.75), c, (0.42, 0.33, 0.25))
c, e = paper_wear(side, c, amount=0.7)
side.set(c, 0.88, 0.0, side.bump(side.add(dots, side.mul(grain, 0.8)), 0.00025))
board = card("pappe", (0.36, 0.27, 0.17))
blue = card("tuete", (0.045, 0.115, 0.135))
wood = L.wood("espe", "X", asset="white_maple_veneer", res="1k", tone=(1.0, 0.86, 0.66), size=0.35, gloss=0.62)

# ---------------------------------------------------------------- sleeve: four slightly bulged walls
def wall(name, mat, a, b, up, w, inner=0.0009, bulge=0.0007, nx=22, nw=10):
    """Sheet from X0 to X1 between the cross-section points a and b (y, z), thickness towards the inside."""
    bm = bmesh.new()
    a, b, up = V((0, *a)), V((0, *b)), V((0, *up))
    outer, back = [], []
    for i in range(nx + 1):
        x = X0 + (X1 - X0) * i / nx
        ro, rb = [], []
        for j in range(nw + 1):
            t = j / nw
            q = a.lerp(b, t)
            k = math.sin(math.pi * t) * (0.55 + 0.45 * math.sin(math.pi * i / nx))
            k = bulge * k + 0.00025 * noise.noise(V((x * 70, t * 3, w)))
            ro.append(bm.verts.new(V((x, 0, 0)) + q + up * k))
            rb.append(bm.verts.new(V((x, 0, 0)) + q + up * (k - inner)))
        outer.append(ro)
        back.append(rb)
    for g in (outer, back):
        for r0, r1 in zip(g, g[1:]):
            for j in range(nw):
                bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
    for r in (0, nx):
        for j in range(nw):
            bm.faces.new((outer[r][j], outer[r][j + 1], back[r][j + 1], back[r][j]))
    for j in (0, nw):
        for r in range(nx):
            bm.faces.new((outer[r][j], outer[r + 1][j], back[r + 1][j], back[r][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return L.obj(name, bm, mat, angle=50)


E = 0.0009
top = wall("oben", lab.m, (-HW + E, H), (HW - E, H), (0, 1), 1.0, bulge=0.0005)
top["dichte"] = 1.75
s1 = wall("seite1", side.m, (-HW, E), (-HW, H - E), (-1, 0), 2.0)
s2 = wall("seite2", side.m, (HW, E), (HW, H - E), (1, 0), 3.0)
bot = wall("unten", board, (-HW + E, 0.0002), (HW - E, 0.0002), (0, -1), 4.0, bulge=0.0)
bot["dichte"] = 0.3
# rolled paper corners
corner = []
for y, z, mat in ((-HW + E, H - E, lab.m), (HW - E, H - E, lab.m), (-HW + E, E, board), (HW - E, E, board)):
    bm = bmesh.new()
    rows = []
    sy, sz = (1 if y > 0 else -1), (1 if z > 0.02 else -1)
    for i in range(2):
        rows.append([bm.verts.new((X0 if i == 0 else X1, y + sy * E * math.cos(t), z + sz * E * math.sin(t))) for t in [math.pi / 2 * k / 5 for k in range(6)]])
    for k in range(5):
        bm.faces.new((rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    c = L.obj("ecke", bm, mat, angle=180)
    # outward orientation
    ctr = V((0, 0, 0.02))
    f = c.data.polygons[0]
    if f.normal.dot(f.center - ctr) < 0:
        c.data.flip_normals()
    corner.append(c)

# ---------------------------------------------------------------- drawer, 14 mm open
DX0, DX1, DW, DH, T = -0.0555, 0.0595, 0.0284, 0.0345, 0.0009
tray = [box("boden", (DX1 - DX0, 2 * DW, T), board, 0.0002, 1, at=((DX0 + DX1) / 2, 0, 0.0020)),
        box("w1", (DX1 - DX0, T, DH), blue, 0.0003, 2, at=((DX0 + DX1) / 2, -DW + T / 2, 0.0016 + DH / 2)),
        box("w2", (DX1 - DX0, T, DH), blue, 0.0003, 2, at=((DX0 + DX1) / 2, DW - T / 2, 0.0016 + DH / 2)),
        box("w4", (T, 2 * DW - 2 * T, DH), blue, 0.0003, 2, at=(DX0 + T / 2, 0, 0.0016 + DH / 2))]
front = box("w3", (T * 1.3, 2 * DW, DH), blue, 0.0003, 2, at=(DX1 - T * 0.65, 0, 0.0016 + DH / 2))
L.boolean(front, box("kerbe", (0.01, 0.0064, 0.03), None, 0, at=(DX1, 0, 0.0177 + 0.015)))
L.shade(front, 35)
tray.append(front)

# ---------------------------------------------------------------- the matches
head = Mat("zuendkopf")
hn = head.noise(1100, 5, 0.7)
head.set(head.mix(hn, (0.22, 0.020, 0.014), (0.42, 0.045, 0.028)), head.add(0.55, head.mul(hn, 0.25)), 0.0, head.bump(head.add(hn, head.mul(head.noise(420, 3), 1.2)), 0.0006))


def match(name, length, w, hr, hl, detail=20):
    """Square stick along +X ending with its head centre at the origin."""
    st = box("stab", (length, w, w), wood, w * 0.07, 2, at=(-length / 2 - hl * 0.35, 0, 0))
    k = lathe("kopf", [(0, hl), (hr * 0.45, hl * 0.90), (hr * 0.82, hl * 0.55), (hr, hl * 0.05), (hr * 0.94, -hl * 0.45), (hr * 0.72, -hl * 0.95), (w * 0.52, -hl * 1.25), (w * 0.42, -hl * 1.27)],
              head.m, segs=detail, angle=180, warp=lambda r, z, a: (r * (1 + 0.05 * noise.noise(V((math.cos(a), math.sin(a), z * 300)) * 1.7)), z))
    k.data.transform(Matrix.Rotation(math.pi / 2, 4, "Y"))
    return join(name, [st, k])


proto = match("hoelzer", 0.050, 0.0021, 0.00185, 0.0028, 10)
rows = []
for z, count in ((0.0222, 21), (0.0247, 20), (0.0271, 21)):
    for i in range(count):
        y = (i - (count - 1) / 2) * 0.00262 + rnd.uniform(-0.0002, 0.0002)
        if abs(y) < 0.0045 or (z > 0.027 and rnd.random() < 0.35):      # the big match lies in the middle
            continue
        rows.append(Matrix.Translation((0.0545 + rnd.uniform(-0.0022, 0.0012), y, z + rnd.uniform(-0.0003, 0.0003)))
                    @ Matrix.Rotation(rnd.uniform(-0.035, 0.035), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.6, 0.6), 4, "X"))
stock = L.scatter("hoelzer", proto, rows)
stock["dichte"] = 0.5
liner = box("fuellung", (0.108, 0.0560, 0.0140), board, 0, at=(-0.001, 0, 0.0088))
liner["dichte"] = 0.25
big = match("zuendholz", 0.078, 0.0046, 0.0043, 0.0062, 28)
big.data.transform(Matrix.Translation((0.1, 0, 0.020)))
big["dichte"] = 1.5

# ---------------------------------------------------------------- strike plate at the back: cream enamel with a dark red ring
def ring(m):
    o = m.node("ShaderNodeSeparateXYZ")
    m.put(o.inputs[0], m.coord())
    y, z = o.outputs[1], m.sub(o.outputs[2], 0.020)
    r = m.math("SQRT", m.add(m.mul(y, y), m.mul(z, z)))
    w = m.math("ABSOLUTE", m.sub(r, 0.0105))
    return m.max(m.step(w, 0.0019, 0.0021, 1.0, 0.0), m.step(r, 0.0024, 0.0026, 1.0, 0.0)), L.RED


plate = box("platte", (0.0016, 0.0520, 0.0340), L.lacquer("emaille", L.CREAM, art=ring, chips=0.9), 0.0005, 3, at=(X0 - 0.0010, 0, 0.0200))
plate["dichte"] = 1.3
me = brass("messing", polish=0.35)
sc = screw("schraube", 0.0019, me, slot=0.35)
sc = L.scatter("schrauben", sc, [at_z((X0 - 0.0018, y, 0.020 + z), (-1, 0, 0), rnd.uniform(0, 3)) for y in (-0.0225, 0.0225) for z in (-0.0135, 0.0135)])

p.finish(nodes=("zuendholz",))
