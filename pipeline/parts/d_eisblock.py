"""Block of ice with a daisy frozen into it. Nodes: `eis` (refracting shader in src/render/views/eisblock.ts) and `bluete`
(origin on the ground under its middle; it is left in the puddle). No textures.
Run: pipeline/.venv/bin/python pipeline/parts/d_eisblock.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along

import bmesh
from mathutils import Matrix, noise

import d_lib as L
from d_lib import Mat, Part, V, catmull, join, obj, tube, vc_material, vertex_colors

p = Part("eisblock")
rnd = random.Random(11)
H = 0.05

# ---------------------------------------------------------------- ice: a cube, its edges rounded unevenly by the first melting
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=2 * H)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=37, use_grid_fill=True)
for v in bm.verts:
    q = v.co.copy()
    n1 = noise.noise(q * 26 + V((3, 1, 7)))
    n2 = noise.noise(q * 70)
    r = 0.0085 + 0.0045 * n1
    # grid lines closer together at the rounded edges
    c = V([math.copysign(min(abs(x), H - r), x) for x in q])
    d = q - c
    if d.length > 1e-9:
        q = c + d.normalized() * r * (1.0 if d.length > r * 0.999 else 1.0)
    out = V([x / H for x in q])
    dent = 0.0011 * max(0.0, 0.5 + 0.5 * n1) + 0.00035 * n2
    side = V((out.x, out.y, 0))
    if side.length > 1e-6:
        q -= side.normalized() * dent * min(1, side.length)
    if q.z > 0:
        q.z -= dent * 0.5 * max(0.0, out.z) ** 4
    v.co = q + V((0, 0, H))
    v.co.z = max(0.0, min(2 * H, v.co.z))
eis = Mat("eis")
eis.m["ready"] = True
eis.set((0.93, 0.975, 1.0), 0.05, 0.0, Transmission_Weight=1.0, IOR=1.31)
ice = obj("eis", bm, eis.m, angle=180)

# ---------------------------------------------------------------- daisy
farbe = vc_material("farbe", 0.62, double=True)


def petal(length, width, lift, curl, twist, tint):
    """Strip of 7 × 5 points along +X, hollow across, tip notched."""
    b = bmesh.new()
    rows = []
    for i in range(8):
        t = i / 7
        w = width * (0.34 + 0.66 * math.sin(math.pi * min(1, t * 0.86 + 0.10)) ** 0.75) * (1 - 0.38 * max(0, t - 0.86) / 0.14)
        row = []
        for j in range(5):
            s = j / 2 - 1
            notch = 0.05 * length * (abs(s) < 0.1) * (t == 1)
            y = s * w / 2
            z = lift * t + curl * t * t + 0.10 * w * (s * s) + 0.05 * w * math.cos(s * 9)
            a = twist * t
            row.append(b.verts.new((length * t - notch - 0.06 * length * s * s * t, y * math.cos(a) - z * math.sin(a) * 0.3, z + y * math.sin(a))))
        rows.append(row)
    for i in range(7):
        for j in range(4):
            b.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    o = obj("blatt", b, farbe, angle=180)

    def col(co, k):
        t = min(1, co.x / length)
        base = V((0.83, 0.82, 0.77)).lerp(V((0.60, 0.62, 0.42)), max(0, 1 - t * 4) ** 2)
        base = base.lerp(V((0.72, 0.26, 0.34)), tint * max(0.0, (t - 0.72) / 0.28) ** 1.5)
        return tuple(base * (0.93 + 0.07 * math.cos(co.y / width * 26)))
    return vertex_colors(o, col)


head = []
for ring, (cnt, ln, lift) in enumerate([(17, 0.0148, 0.0012), (15, 0.0134, 0.0034)]):
    for i in range(cnt):
        a = 2 * math.pi * (i + 0.5 * ring) / cnt + rnd.uniform(-0.07, 0.07)
        o = petal(ln * rnd.uniform(0.92, 1.05), 0.0037 * rnd.uniform(0.88, 1.08), lift * rnd.uniform(0.5, 1.4), rnd.uniform(-0.0026, 0.0012), rnd.uniform(-0.25, 0.25), rnd.uniform(0.2, 0.75))
        o.data.transform(Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.0034, 0, 0.0004 * ring)))
        head.append(o)
# yellow middle: a dome of little florets in the golden angle
b = bmesh.new()
for i in range(150):
    t = (i + 0.5) / 150
    r, a = 0.0052 * math.sqrt(t), i * 2.399963
    z = 0.0011 + 0.0024 * math.sqrt(max(0, 1 - t * 0.92))
    bmesh.ops.create_icosphere(b, subdivisions=1, radius=0.00052, matrix=Matrix.Translation((r * math.cos(a), r * math.sin(a), z)) @ Matrix.Diagonal((1, 1, 1.5, 1)))
dome = vertex_colors(obj("mitte", b, farbe, angle=180), lambda co, k: tuple(V((0.78, 0.44, 0.03)).lerp(V((0.60, 0.50, 0.06)), max(0, 1 - math.hypot(co.x, co.y) / 0.003))))
head.append(dome)
b = bmesh.new()
bmesh.ops.create_uvsphere(b, u_segments=20, v_segments=8, radius=0.0046, matrix=Matrix.Translation((0, 0, 0.0002)) @ Matrix.Diagonal((1, 1, 0.55, 1)))
head.append(vertex_colors(obj("kelch", b, farbe, angle=180), lambda co, k: (0.13, 0.24, 0.05)))
h = join("kopf", head)
top = V((0.004, -0.004, 0.066))
h.data.transform(Matrix.Translation(top) @ Matrix.Rotation(math.radians(52), 4, V((0.62, 0.78, 0))))
back = (Matrix.Rotation(math.radians(52), 3, V((0.62, 0.78, 0))) @ V((0, 0, -1)))
stem_pts = catmull([top + back * 0.001, top + back * 0.010 + V((0, 0, -0.001)), V((-0.012, 0.010, 0.042)), V((-0.010, 0.010, 0.028)), V((-0.003, 0.006, 0.016))], 7)
stem = tube("stiel", stem_pts, 0.00085, farbe, sides=8)
vertex_colors(stem, lambda co, k: tuple(V((0.16, 0.27, 0.06)).lerp(V((0.27, 0.20, 0.07)), max(0, 1 - (co.z - 0.016) / 0.006) if co.z < 0.022 else 0)))
flower = join("bluete", [h, stem])
for l in [l.name for l in flower.data.uv_layers]:
    flower.data.uv_layers.remove(flower.data.uv_layers[l])

p.finish()
