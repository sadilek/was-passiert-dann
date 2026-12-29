"""Ribbed cactus in a terracotta pot. Run: pipeline/.venv/bin/python pipeline/parts/d_kaktus.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along

import numpy as np
from mathutils import Matrix, noise
from PIL import Image, ImageDraw, ImageFilter

import d_lib as L
from d_lib import V, Mat, Part, at_z, catmull, fillet, font, join, lathe, scatter, tube, vc_material, vertex_colors

import bmesh

p = Part("kaktus", px=1024)
rnd = random.Random(4)
N = 13

# ---------------------------------------------------------------- body
base = [(0.0, 0.1735), (0.006, 0.1738), (0.013, 0.1722), (0.021, 0.1675), (0.0285, 0.1585), (0.0338, 0.1450), (0.0362, 0.1280),
        (0.0368, 0.1100), (0.0360, 0.0930), (0.0335, 0.0780), (0.0295, 0.0660), (0.0250, 0.0570), (0.0215, 0.0500)]
curve = catmull([(r, 0, z) for r, z in base], 5)
prof = [(max(q.x, 0.0), q.z) for q in curve]


def groove(phi):
    return abs(math.sin(N * phi / 2))


def lean(z):
    """The plant grew slightly towards the light."""
    t = max(0.0, (z - 0.05) / 0.12)
    return 0.0035 * t * t


def rib(r, z, phi):
    g = groove(phi)
    wob = 1 + 0.025 * noise.noise(V((math.cos(phi) * 3, math.sin(phi) * 3, z * 40)))
    # soft bulges below every areole
    bump = 0.0006 * math.sin(2 * math.pi * z / 0.0095) * g ** 3
    return (r * wob * (1 - 0.30 * (1 - g ** 0.62)) + bump * min(1, r / 0.02), z)


skin = Mat("haut")
o = skin.node("ShaderNodeSeparateXYZ")
skin.put(o.inputs[0], skin.coord())
x, y, z = o.outputs
phi = skin.math("ARCTAN2", y, x)
g = skin.math("ABSOLUTE", skin.math("SINE", skin.mul(phi, N / 2)))
big, mid = skin.noise(35, 6), skin.noise(170, 6, 0.6)
col = skin.mix(skin.step(skin.add(g, skin.mul(skin.sub(mid, 0.5), 0.3)), 0.25, 1.0), (0.020, 0.062, 0.024), (0.085, 0.175, 0.052))
col = skin.mix(skin.step(z, 0.135, 0.175), col, (0.135, 0.245, 0.066))
col = skin.mix(skin.mul(skin.step(big, 0.45, 0.7), 0.35), col, (0.05, 0.13, 0.055))
dots = skin.step(skin.voronoi(1100), 0.16, 0.28, 0.55, 0.0)
col = skin.mix(skin.mul(dots, 0.8), col, (0.24, 0.32, 0.17))
cork = skin.mul(skin.step(skin.add(z, skin.mul(skin.sub(big, 0.5), 0.055)), 0.062, 0.079, 1.0, 0.0), 0.9)
scar = skin.step(skin.noise(75, 7, 0.65, dist=0.6), 0.68, 0.72)
cork = skin.max(cork, skin.mul(scar, 0.8))
col = skin.mix(cork, col, skin.mix(mid, (0.15, 0.085, 0.040), (0.30, 0.205, 0.12)))
wax = skin.lerp(cork, skin.add(0.40, skin.mul(mid, 0.22)), 0.85)
n = skin.bump(skin.add(skin.mul(mid, 0.6), skin.mul(skin.noise(700, 3), 0.25)), 0.0004)
skin.set(col, wax, 0.0, skin.bump(cork, 0.0002, normal=n))
body = lathe("kaktus", prof, skin.m, segs=N * 8, warp=rib, angle=180)
for v in body.data.vertices:
    v.co.x += lean(v.co.z)

# ---------------------------------------------------------------- areoles and spines along every ridge
spine_mat = vc_material("farbe", 0.5, double=True)
seat, dirs = [], []
arc = np.array([(q.x, q.z) for q in curve])
d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(arc, axis=0), axis=1))])
bm = bmesh.new()
cols = {}


def spine(base_p, direction, length, r, young):
    q = V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.12
    direction = (direction + q).normalized()
    side = direction.orthogonal().normalized()
    up = direction.cross(side)
    bend = base_p + direction * length * 0.55 + V((0, 0, -0.03 * length))
    tip = base_p + direction * length + V((0, 0, 0.06 * length))
    root = V((0.62, 0.45, 0.24)) if young else V((0.50, 0.40, 0.27))
    end = V((0.20, 0.050, 0.018)) if young else V((0.13, 0.075, 0.045))
    rings = []
    for c, rr, k in ((base_p, r, 0.0), (bend, r * 0.72, 0.45)):
        ring = [bm.verts.new(c + (side * math.cos(a) + up * math.sin(a)) * rr) for a in (0, 2.094, 4.189)]
        for v in ring:
            cols[v] = root.lerp(end, k)
        rings.append(ring)
    t = bm.verts.new(tip)
    cols[t] = end
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        bm.faces.new((rings[1][i], rings[1][j], t))


for k in range(N):
    ph = (2 * k + 1) * math.pi / N
    s = 0.0085 + (k % 2) * 0.0042
    while s < d[-1] - 0.028:
        r, z0 = float(np.interp(s, d, arc[:, 0])), float(np.interp(s, d, arc[:, 1]))
        e = 0.0006
        t = V((float(np.interp(s + e, d, arc[:, 0])) - r, float(np.interp(s + e, d, arc[:, 1])) - z0))
        nr = V((-t.y, t.x)).normalized()          # outward in the (r, z) plane
        rr, _ = rib(r, z0, ph)
        out = V((math.cos(ph), math.sin(ph), 0))
        normal = (out * nr.x + V((0, 0, nr.y))).normalized()
        c = out * rr + V((lean(z0), 0, z0))
        seat.append(at_z(c + normal * 0.0001, normal, rnd.uniform(0, 6)) @ Matrix.Diagonal((1, 1.25, 0.75, 1)))
        young = s < 0.03
        across = V((-math.sin(ph), math.cos(ph), 0))
        along = normal.cross(across)
        size = 0.75 + 0.35 * rnd.random()
        for i in range(7):
            a = 2 * math.pi * (i + 0.5) / 7
            spine(c, (across * math.cos(a) + along * math.sin(a)) * 1.0 + normal * 0.42, 0.0058 * size, 0.00021, young)
        for i in range(1 if young else 2):
            spine(c, normal + along * (0.45 - 0.9 * i), (0.0072 if young else 0.0095) * size, 0.00031, young)
        s += 0.0078 + rnd.uniform(-0.0006, 0.0006)
me = bpy.data.meshes.new("stacheln")
order = list(bm.verts)
tint = [cols[v] for v in order]
bm.normal_update()
for f in bm.faces:
    f.smooth = True
bm.to_mesh(me)
bm.free()
spines = bpy.data.objects.new("stacheln", me)
bpy.context.scene.collection.objects.link(spines)
me.materials.append(spine_mat)
vertex_colors(spines, lambda co, i: tint[i])

wool = lathe("wolle", [(0, 0.0011), (0.0008, 0.0009), (0.0013, 0.0003), (0.0013, -0.0004)], spine_mat, segs=7, angle=180)
wool = scatter("wolle", wool, seat)
vertex_colors(wool, lambda co, i: (0.52 + 0.1 * noise.noise(co * 900),) * 2 + (0.36,))

# ---------------------------------------------------------------- one flower
petal_mat = spine_mat
petals = []
flower = V((lean(0.172) + 0.0085, 0.004, 0.1715))
tilt = Matrix.Rotation(math.radians(24), 4, V((-0.42, 0.9, 0)))
for layer, (count, length, open_, lift) in enumerate(((11, 0.0165, 1.18, 0.0), (10, 0.0145, 0.88, 0.0008), (8, 0.0115, 0.55, 0.0014))):
    for i in range(count):
        bm = bmesh.new()
        grid = []
        a = 2 * math.pi * (i + 0.5 * layer) / count + rnd.uniform(-0.1, 0.1)
        op = open_ + rnd.uniform(-0.12, 0.12)
        ln = length * rnd.uniform(0.9, 1.08)
        for u in range(8):
            t = u / 7
            wdt = 0.0031 * math.sin(math.pi * min(1, t * 0.86 + 0.09)) ** 0.75
            # the petal opens outwards along its length
            ang = op * (0.35 + 0.75 * t)
            c = V((math.sin(ang) * ln * t, 0, math.cos(ang) * ln * t + lift))
            grid.append([bm.verts.new(c + V((-0.25 * abs(w) * wdt * math.cos(ang), w * wdt, 0.45 * w * w * wdt * math.sin(ang)))) for w in (-1, -0.5, 0, 0.5, 1)])
        for r0, r1 in zip(grid, grid[1:]):
            for j in range(4):
                bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        q = L.obj("blatt", bm, petal_mat, angle=180)
        q.data.transform(Matrix.Rotation(a, 4, "Z"))
        petals.append(q)
fl = join("bluete", petals)
vertex_colors(fl, lambda co, i: tuple(V((0.82, 0.62, 0.66)).lerp(V((0.70, 0.045, 0.17)), min(1, max(0, (V((co.x, co.y, 0)).length - 0.002) / 0.009)))))
st = []
for i in range(26):
    a, r = rnd.uniform(0, 6.28), 0.0026 * math.sqrt(rnd.random())
    top = V((math.cos(a) * r * 1.5, math.sin(a) * r * 1.5, 0.0078 + rnd.uniform(-0.001, 0.0012)))
    st.append(tube("s", [V((math.cos(a) * r * 0.5, math.sin(a) * r * 0.5, 0.001)), top * 0.6, top], 0.00016, petal_mat, sides=4))
    st.append(lathe("k", [(0, 0.0005), (0.0005, 0), (0, -0.0005)], petal_mat, segs=5, angle=180))
    st[-1].data.transform(Matrix.Translation(top))
stam = join("staub", st)
vertex_colors(stam, lambda co, i: (0.80, 0.52, 0.06) if co.z > 0.006 else (0.62, 0.66, 0.30))
fl = join("bluete", [fl, stam])
fl.data.transform(Matrix.Translation(flower) @ tilt)

# ---------------------------------------------------------------- pot with a chalk inscription
W, H = 2048, 512
im = Image.new("L", (W, H), 0)
dr = ImageDraw.Draw(im)
f = font("la-belle-aurore", 250)
tw = dr.textlength("Nicht umarmen!", font=f)
dr.text(((W - tw) / 2, 95), "Nicht umarmen!", fill=255, font=f, stroke_width=5)
im = im.filter(ImageFilter.GaussianBlur(1.2))
chalk = p.dir / "kreide.png"
im.save(chalk)

pot = Mat("terrakotta")
o = pot.node("ShaderNodeSeparateXYZ")
pot.put(o.inputs[0], pot.coord())
x, y, z = o.outputs
turn = pot.noise(1, 3, 0.6, vec=pot.mapping(pot.coord(), scale=(12, 12, 900)))
cl, fine = pot.noise(48, 7, 0.62), pot.noise(420, 6, 0.65)
col = pot.mix(cl, (0.30, 0.098, 0.040), (0.47, 0.19, 0.088))
col = pot.mix(pot.mul(pot.step(fine, 0.6, 0.72), 0.45), col, (0.17, 0.055, 0.025))
# lime bloom creeps up from the foot and sits below the rim
lime = pot.add(pot.step(z, 0.002, 0.030, 0.55, 0.0), pot.mul(pot.step(pot.math("ABSOLUTE", pot.sub(z, 0.043)), 0.0, 0.009, 0.5, 0.0), 1.0))
lime = pot.step(pot.add(lime, pot.mul(pot.sub(pot.noise(70, 9, 0.7, dist=0.8), 0.5), 1.3)), 0.38, 0.85, 0.0, 0.75)
col = pot.mix(lime, col, (0.62, 0.55, 0.46))
moss = pot.mul(pot.step(pot.noise(90, 6), 0.55, 0.7), pot.step(z, 0.004, 0.016, 0.5, 0.0))
col = pot.mix(moss, col, (0.10, 0.12, 0.045))
col = pot.mix(pot.mul(pot.cavity(0.006), 0.6), col, (0.09, 0.035, 0.018))
# the writing faces the player when the part stands unrotated: the game's +Z is Blender's -Y
ang = pot.math("ARCTAN2", x, pot.mul(y, -1.0))
uv = pot.node("ShaderNodeCombineXYZ")
span = 0.062 / 0.0445
pot.put(uv.inputs[0], pot.add(pot.math("DIVIDE", ang, span), 0.5))
pot.put(uv.inputs[1], pot.math("DIVIDE", pot.sub(z, 0.0445), 0.0168))
ink = pot.image(chalk, uv.outputs[0], data=True, extension="CLIP")
ink = pot.mul(pot.mul(ink, pot.step(pot.math("SQRT", pot.add(pot.mul(x, x), pot.mul(y, y))), 0.0432, 0.0436)), pot.step(pot.noise(600, 5, 0.75), 0.36, 0.52))
col = pot.mix(pot.mul(ink, 0.92), col, (0.80, 0.77, 0.70))
n = pot.bump(pot.add(pot.mul(turn, 0.8), pot.add(pot.mul(fine, 0.35), pot.mul(lime, 0.3))), 0.0005)
pot.set(col, pot.add(0.74, pot.mul(cl, 0.2)), 0.0, n)
wob = lambda r, z, a: (r * (1 + 0.006 * math.sin(a * 2 + z * 60) + 0.003 * math.sin(a * 5 + 1)), z + 0.0004 * math.sin(a * 3))
topf = lathe("topf", [(0, 0.0), (0.0315, 0.0, 0.002), (0.0390, 0.0455, 0.001), (0.0440, 0.0462, 0.0012), (0.0450, 0.0625, 0.0022), (0.0402, 0.0632, 0.0018),
                      (0.0388, 0.0500)], pot.m, segs=72, warp=wob)

# ---------------------------------------------------------------- soil and gravel
soil = Mat("erde")
c1 = soil.noise(260, 8, 0.7)
soil.set(soil.mix(c1, (0.018, 0.011, 0.007), (0.085, 0.055, 0.034)), 0.95, 0.0, soil.bump(c1, 0.002))
erde = lathe("erde", [(0, 0.0565), (0.012, 0.0565), (0.022, 0.0562), (0.031, 0.0555), (0.0398, 0.0545)], soil.m, segs=48,
             warp=lambda r, z, a: (r, z + 0.0018 * noise.noise(V((r * math.cos(a), r * math.sin(a), 0)) * 170)), angle=180)
stone_mat = spine_mat
stones = []
tones = [(0.42, 0.37, 0.30), (0.30, 0.27, 0.24), (0.55, 0.51, 0.45), (0.33, 0.21, 0.13), (0.20, 0.19, 0.18)]
for i in range(110):
    a, r = rnd.uniform(0, 6.283), rnd.uniform(0.0235, 0.0375)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2 if i % 3 == 0 else 1, radius=rnd.uniform(0.0011, 0.0026))
    off = V((rnd.random() * 50, 0, 0))
    for v in bm.verts:
        v.co *= 1 + 0.28 * noise.noise(v.co.normalized() * 1.3 + off)
        v.co.z *= 0.68
    q = L.obj("stein", bm, stone_mat, angle=180)
    tone, k = rnd.choice(tones), rnd.uniform(0.75, 1.2)
    vertex_colors(q, lambda co, i: tuple(c * k * (1 + 0.25 * noise.noise(co * 1500 + off)) for c in tone))
    q.data.transform(Matrix.Translation((r * math.cos(a), r * math.sin(a), 0.0565 + rnd.uniform(-0.0002, 0.0012))) @ Matrix.Rotation(rnd.uniform(0, 6), 4, "Z"))
    stones.append(q)
join("kies", stones)

p.finish(weights={"erde": 0.5, "kaktus": 1.0, "topf": 1.0}, nodes=())
