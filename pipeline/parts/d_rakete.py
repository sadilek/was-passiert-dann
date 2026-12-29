"""Tin rocket of the 1930s on its launch pad. Nodes: `rakete` (origin at its foot), `arm_oben`/`arm_unten` (hold-down arms,
hinged on the mast, opened by the view), `lunte` (fuse, arc share 0 = its red end at x = -0.10).
Run: tools/gpu.sh pipeline/.venv/bin/python pipeline/parts/d_rakete.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along
import bmesh
from mathutils import Matrix, noise
from PIL import Image, ImageDraw

import d_lib as L
from d_lib import V, Mat, Part, at_z, box, brass, catmull, coords, cord, cyl, join, lathe, lettering, plane_image, rivet, round_poly, scatter, screw, slab, tube

p = Part("rakete", px=2048)
rnd = random.Random(3)
TAU = 2 * math.pi

# ---------------------------------------------------------------- hull: spindle built from sheet-metal courses
shape = [(0.0290, 0.0450), (0.0335, 0.0700), (0.0378, 0.1080), (0.0402, 0.1520), (0.0412, 0.2050), (0.0409, 0.2580), (0.0390, 0.3080), (0.0352, 0.3550), (0.0296, 0.3970), (0.0226, 0.4330),
         (0.0152, 0.4600), (0.0092, 0.4760)]
hull = [(q.x, q.z) for q in catmull([V((r, 0, z)) for r, z in shape], 5)]


def radius(z):
    for (r0, z0), (r1, z1) in zip(hull, hull[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return hull[-1][0] if z > hull[-1][1] else hull[0][0]


def slope(z):
    """Outward normal in the (r, z) plane."""
    d = V((radius(z + 0.002) - radius(z - 0.002), 0.004)).normalized()
    return V((d.y, -d.x))


SEAMS = (0.0830, 0.1450, 0.2950, 0.3720)            # overlaps of the courses
prof = [(0.0262, 0.0440), (0.0290, 0.0440)]
for r, z in hull[1:]:
    prof.append((r, z))
# each course slips over the one below it: a small step at the seam
stepped = []
for r, z in prof:
    k = sum(1 for s in SEAMS if z > s)
    stepped.append((r - 0.00045 * k, z))
out = [stepped[0]]
for (r0, z0), (r1, z1) in zip(stepped, stepped[1:]):
    for s in SEAMS:
        if z0 <= s < z1:
            t = (s - z0) / (z1 - z0)
            rs = r0 + (r1 + 0.00045 - r0) * t
            out += [(rs, s - 0.0004), (rs - 0.0001, s), (rs - 0.00045, s + 0.0001)]
    out.append((r1, z1))
stepped = out
dents = [(rnd.uniform(0, TAU), rnd.uniform(0.09, 0.38), rnd.uniform(0.010, 0.022), rnd.uniform(0.0003, 0.0009)) for _ in range(9)]


def sheet(r, z, a):
    """Hand-beaten sheet: barely visible waves between the rivets and a few dents."""
    r2 = r + 0.00016 * math.sin(a * 9 + z * 40) * math.sin(z * 130) + 0.00022 * noise.noise(V((math.cos(a) * 2.2, math.sin(a) * 2.2, z * 32)))
    for da, dz, w, h in dents:
        d = math.hypot(((a - da + math.pi) % TAU - math.pi) * r, z - dz) / w
        if d < 1:
            r2 -= h * (1 - d * d) ** 2
    return r2, z


num, _ = lettering(p.dir / "nummer.png", "1", size=420)
name, asp = lettering(p.dir / "name.png", "Fräulein Unverzagt", face="la-belle-aurore", size=260, stroke=5)


def star_image():
    S = 1024
    im = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(im)
    d.polygon([(S / 2 + S * 0.47 * (1 if i % 2 == 0 else 0.42) * math.sin(math.pi * i / 5), S / 2 - S * 0.47 * (1 if i % 2 == 0 else 0.42) * math.cos(math.pi * i / 5)) for i in range(10)], fill=255)
    im = im.resize((512, 512), Image.LANCZOS)
    im.save(p.dir / "stern.png")
    return p.dir / "stern.png"


STAR = star_image()
FRONT = -math.pi / 2                       # Blender -Y looks at the player
PORT_Z, BADGE_Z = 0.3320, 0.1080


def livery(m):
    """Colour zones: red foot, cream belly with petrol band, red shoulder; pinstripes; name along the belly."""
    x, y, z = coords(m)
    ang = m.math("ARCTAN2", x, m.mul(y, -1.0))          # 0 = towards the player
    red, petrol, mustard = L.RED, L.PETROL, L.MUSTARD
    # zone borders waver by a hair because the paint was masked by hand
    zz = m.add(z, m.mul(m.sub(m.noise(30, 2), 0.5), 0.0006))
    col = m.mix(m.step(zz, 0.1448, 0.1452), red, L.CREAM)
    col = m.mix(m.step(zz, 0.2948, 0.2952), col, red)
    band = m.mul(m.step(zz, 0.1518, 0.1521), m.step(zz, 0.1638, 0.1641, 1.0, 0.0))
    col = m.mix(band, col, petrol)
    for c in (0.1492, 0.1668, 0.2905):
        col = m.mix(m.step(m.math("ABSOLUTE", m.sub(zz, c)), 0.0005, 0.0007, 1.0, 0.0), col, red if c < 0.28 else petrol)
    col = m.mix(m.step(m.math("ABSOLUTE", m.sub(zz, 0.2995)), 0.0006, 0.0008, 1.0, 0.0), col, mustard)
    col = m.mix(m.step(m.math("ABSOLUTE", m.sub(zz, 0.1405)), 0.0006, 0.0008, 1.0, 0.0), col, mustard)
    # name, climbing up the belly on both sides
    s = m.mul(ang, 0.0408)
    ln = 0.1020
    for off in (0.0, math.pi):
        a2 = s if off == 0.0 else m.mul(m.math("ARCTAN2", m.mul(x, -1.0), y), 0.0408)
        u = m.math("DIVIDE", m.sub(z, 0.1775), ln)
        v = m.add(m.math("DIVIDE", m.mul(a2, -1.0), ln / asp), 0.5)
        col = m.mix(m.mul(plane_image(m, name, u, v), m.step(m.math("ABSOLUTE", a2), 0.03, 0.031, 1.0, 0.0)), col, red)
    # rings of small stars on the petrol band
    k = 14
    fr = m.math("FRACT", m.add(m.mul(ang, k / TAU), 0.5))
    u = m.add(m.math("DIVIDE", m.mul(m.sub(fr, 0.5), TAU * 0.0405 / k), 0.0074), 0.5)
    v = m.add(m.math("DIVIDE", m.sub(z, 0.15795), 0.0074), 0.5)
    col = m.mix(plane_image(m, STAR, u, v), col, L.CREAM)
    # heat has browned the paint around the tail
    burn = m.step(m.add(z, m.mul(m.sub(m.noise(70, 6), 0.5), 0.03)), 0.046, 0.072, 0.75, 0.0)
    return 1.0, m.mix(burn, col, (0.030, 0.014, 0.010))


paint = L.lacquer("rumpflack", L.CREAM, art=livery, chips=0.75, rust=0.35)
body = lathe("rumpf", stepped, paint, segs=92, fill=2, angle=24, warp=sheet)
body["dichte"] = 1.15

# ---------------------------------------------------------------- rivets along seams and along one vertical joint
me = brass("messing", polish=0.45)
tin = L.lacquer("nietlack", L.CREAM, art=livery, chips=1.6, rust=0.3)
rv = []


def on_hull(a, z, lift=0.0):
    r = radius(z) - 0.00045 * sum(1 for s in SEAMS if z > s) + lift
    n = slope(z)
    return V((r * math.cos(a), r * math.sin(a), z)), V((n.x * math.cos(a), n.x * math.sin(a), n.y))


for s in SEAMS:
    count = 36
    for i in range(count):
        q, n = on_hull(TAU * (i + 0.5) / count, s - 0.0034, 0.00005)
        rv.append(at_z(q, n))
for k, (z0, z1) in enumerate(((0.052, 0.078), (0.088, 0.136), (0.1475, 0.286), (0.300, 0.363), (0.377, 0.455))):
    a = math.pi * 0.5 + 0.55 + k * 2.4            # joints of neighbouring courses never line up
    c = max(3, round((z1 - z0) / 0.0085))
    for i in range(c + 1):
        for da in (-0.0022, 0.0022):
            z = z0 + (z1 - z0) * i / c
            q, n = on_hull(a + da / max(radius(z), 0.01), z, 0.0)
            rv.append(at_z(q, n))
rivets = scatter("nieten", rivet("niet", 0.00125, tin, 7), rv)
rivets["dichte"] = 0.8

# ---------------------------------------------------------------- nose: brass ferrule with a ball
nose = lathe("spitze", [(0.0102, 0.4742, 0.0004), (0.0112, 0.4752, 0.0006), (0.0112, 0.4782, 0.0006), (0.0088, 0.4792, 0.0006), (0.0062, 0.4850), (0.0040, 0.4896), (0.0030, 0.4910, 0.0004), (0.0040, 0.4918, 0.0004),
                        (0.0046, 0.4935), (0.0048, 0.4957), (0.0040, 0.4982), (0.0022, 0.4997), (0, 0.5002)], me, segs=48)

# ---------------------------------------------------------------- porthole
def ring_at(z, a, prof_, mat, segs=48, sink=0.0):
    o = lathe("ring", prof_, mat, segs=segs)
    q, n = on_hull(a, z, -sink)
    o.data.transform(at_z(q, n))
    return o


glass = Mat("bullauge", "lack")
gx, gy, gz = coords(glass)
shine = glass.noise(60, 3)
glass.set(glass.mix(shine, (0.010, 0.030, 0.036), (0.018, 0.060, 0.066)), 0.06, 0.0)
parts = [body, rivets, nose]
for a in (FRONT, FRONT + math.pi):
    parts.append(ring_at(PORT_Z, a, [(0.0098, 0.0005), (0.0104, 0.0040, 0.0008), (0.0126, 0.0046, 0.0010), (0.0150, 0.0036, 0.0008), (0.0158, 0.0010, 0.0008), (0.0162, -0.0030)], me, 56, 0.0012))
    parts.append(ring_at(PORT_Z, a, [(0.0104, 0.0012), (0.0080, 0.0026), (0.0045, 0.0036), (0, 0.0040)], glass.m, 40, 0.0012))
    q, n = on_hull(a, PORT_Z, -0.0012)
    base = at_z(q, n)
    for i in range(8):
        b = rivet("kopf", 0.0011, me, segs=7)
        b.data.transform(base @ Matrix.Translation((0.0141 * math.cos(TAU * (i + 0.5) / 8), 0.0141 * math.sin(TAU * (i + 0.5) / 8), 0.0037)))
        parts.append(b)


# ---------------------------------------------------------------- goal badge: brass shield with a star
def star_relief(m):
    x, y, z = coords(m)
    u = m.add(m.math("DIVIDE", x, 0.0175), 0.5)
    v = m.add(m.math("DIVIDE", m.sub(z, BADGE_Z), 0.0175), 0.5)
    t = plane_image(m, STAR, u, v)
    r = m.math("SQRT", m.add(m.mul(x, x), m.math("POWER", m.sub(z, BADGE_Z), 2.0)))
    return m.max(m.inv(m.max(t, m.step(r, 0.0100, 0.0103))), 0.0)


badge_mat = brass("schild", polish=0.8, engrave=(0.0009, star_relief), dark=0.7)
bdg = lathe("schild", [(0, 0.0014), (0.0118, 0.0014, 0.0004), (0.0124, 0.0004, 0.0004), (0.0124, -0.0010)], badge_mat, segs=56)
bdg["dichte"] = 1.7
# bend the disc around the hull
q, n = on_hull(FRONT, BADGE_Z, 0.0006)
for v in bdg.data.vertices:
    v.co.z -= v.co.x ** 2 / (2 * 0.0378)
fr = Matrix((V((1, 0, 0)), n.cross(V((1, 0, 0))), n)).transposed().to_4x4()
bdg.data.transform(Matrix.Translation(q) @ fr)
parts.append(bdg)
for i in range(4):
    a = TAU * (i + 0.5) / 4
    b = rivet("kopf", 0.0009, me, segs=6)
    x, y = 0.0112 * math.cos(a), 0.0112 * math.sin(a)
    b.data.transform(Matrix.Translation(q) @ fr @ Matrix.Translation((x, y, 0.0012 - x * x / 0.0756)))
    parts.append(b)

# ---------------------------------------------------------------- four swept fins with rolled rims
def fin_paint(m):
    x, y, z = coords(m)
    r = m.math("SQRT", m.add(m.mul(x, x), m.mul(y, y)))
    edge = m.step(m.sub(r, m.mul(z, -0.10)), 0.0590, 0.0594)
    burn = m.step(m.add(z, m.mul(m.sub(m.noise(70, 6), 0.5), 0.03)), 0.012, 0.045, 0.55, 0.0)
    return 1.0, m.mix(burn, m.mix(edge, L.RED, L.CREAM), (0.030, 0.014, 0.010))


fin_mat = L.lacquer("flossenlack", L.RED, art=fin_paint, chips=1.1, rust=0.5)
outline = [(0.0385, 0.1370), (0.0440, 0.1300), (0.0530, 0.1080), (0.0605, 0.0790), (0.0645, 0.0480), (0.0650, 0.0240), (0.0640, 0.0125), (0.0600, 0.0118), (0.0560, 0.0190), (0.0490, 0.0330), (0.0400, 0.0450), (0.0295, 0.0520)]
curve = [(q.x, q.z) for q in catmull([V((x, 0, z)) for x, z in outline], 5)]
inner = [(radius(z) - 0.0012, z) for z in (0.0560, 0.0700, 0.0850, 0.1000, 0.1150, 0.1300)]
fins = []
for i in range(4):
    turn = Matrix.Rotation(math.pi / 2 * i, 4, "Z")
    blade = slab("blatt", curve + inner, -0.0007, 0.0007, fin_mat, 0)
    rim = tube("wulst", [V((x, 0, z)) for x, z in curve], lambda t: 0.0017, fin_mat, sides=10)
    foot = lathe("fuss", [(0, 0.0100), (0.0030, 0.0100, 0.0008), (0.0034, 0.0125, 0.0008), (0.0022, 0.0150, 0.0010), (0.0020, 0.0190)], me, segs=20)
    foot.data.transform(Matrix.Translation((0.0618, 0, 0)))
    fl = []
    # riveted flange on both sides of the root
    for s in (-1, 1):
        pts = [V((radius(z) + 0.0012, s * 0.0008, z)) for z in [0.056 + 0.070 * k / 10 for k in range(11)]]
        bm = bmesh.new()
        rows = []
        for q in pts:
            rr = radius(q.z)
            rows.append([bm.verts.new((rr + 0.0046, s * 0.0008, q.z)), bm.verts.new((rr + 0.0016, s * 0.0010, q.z)), bm.verts.new((rr + 0.0006, s * 0.0022, q.z)), bm.verts.new((rr + 0.0001, s * 0.0062, q.z)), bm.verts.new((rr - 0.0010, s * 0.0064, q.z))])
        for a, b in zip(rows, rows[1:]):
            for k in range(4):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = L.obj("lasche", bm, fin_mat, angle=60)
        f = o.data.polygons[len(o.data.polygons) // 2]
        if f.normal.dot(V((1, s, 0))) < 0:
            o.data.flip_normals()
        fl.append(o)
        for z in (0.060, 0.076, 0.092, 0.108, 0.122):
            b = rivet("kopf", 0.0011, fin_mat, segs=6)
            rr = radius(z) + 0.0002
            b.data.transform(at_z((rr, s * 0.0042, z), (1, s * 0.05, 0)))
            fl.append(b)
    # two pressed beads stiffen the blade
    for s in (-1, 1):
        for (x0, z0), (x1, z1) in (((0.0455, 0.1050), (0.0590, 0.0520)), ((0.0420, 0.0900), (0.0560, 0.0400))):
            fl.append(tube("sicke", [V((x0, s * 0.0006, z0)).lerp(V((x1, s * 0.0006, z1)), k / 6) for k in range(7)], lambda t: 0.0011 * math.sin(math.pi * (0.08 + 0.84 * t)) ** 0.4, fin_mat, sides=8))
    f = join("flosse", [blade, rim, foot, *fl])
    f.data.transform(turn)
    fins.append(f)

# ---------------------------------------------------------------- nozzle
cu = brass("duese", polish=0.25)
noz = lathe("duese", [(0.0265, 0.0460), (0.0180, 0.0450, 0.001), (0.0115, 0.0400, 0.002), (0.0108, 0.0360, 0.002), (0.0140, 0.0270, 0.004), (0.0186, 0.0170), (0.0194, 0.0162, 0.0005), (0.0192, 0.0153, 0.0005), (0.0180, 0.0156, 0.0004),
                      (0.0130, 0.0265, 0.004), (0.0095, 0.0360, 0.002), (0, 0.0380)], cu, segs=56)
collar = lathe("kragen", [(0.0292, 0.0425, 0.0004), (0.0304, 0.0430, 0.0008), (0.0304, 0.0475, 0.0008), (0.0290, 0.0480)], me, segs=72)
rocket = join("rakete", [*parts, *fins, noz, collar])

# ---------------------------------------------------------------- launch pad: cast iron with a chequered tread and a flame deflector
ir = L.iron("guss", wear=1.0)


def tread(m):
    x, y, z = coords(m)
    a, b = m.add(x, y), m.sub(x, y)
    k = m.max(m.math("ABSOLUTE", m.math("SINE", m.mul(a, 620))), m.math("ABSOLUTE", m.math("SINE", m.mul(b, 620))))
    return k


pad_mat = Mat("platte")
x, y, z = coords(pad_mat)
rr = pad_mat.math("SQRT", pad_mat.add(pad_mat.mul(x, x), pad_mat.mul(y, y)))
rib = pad_mat.mul(pad_mat.step(tread(pad_mat), 0.90, 0.97), pad_mat.mul(pad_mat.step(z, 0.0098, 0.0099), pad_mat.mul(pad_mat.step(rr, 0.0295, 0.0300), pad_mat.step(rr, 0.0595, 0.0600, 1.0, 0.0))))
sootm = pad_mat.step(pad_mat.add(rr, pad_mat.mul(pad_mat.sub(pad_mat.noise(60, 7, 0.65), 0.5), 0.05)), 0.014, 0.052, 1.0, 0.0)
worn = pad_mat.max(pad_mat.edge(0.0016, 0.3, 0.6, 0.4), pad_mat.mul(rib, pad_mat.step(pad_mat.noise(45, 5), 0.42, 0.62, 0.15, 0.95)))
c = pad_mat.mix(pad_mat.mul(pad_mat.cavity(0.006), 0.5), (0.016, 0.016, 0.017), (0.06, 0.045, 0.03))
c = pad_mat.mix(worn, c, (0.30, 0.285, 0.265))
c = pad_mat.mix(pad_mat.mul(sootm, 0.85), c, (0.008, 0.007, 0.006))
# warning ring in worn cream paint
wr = pad_mat.mul(pad_mat.step(pad_mat.math("ABSOLUTE", pad_mat.sub(rr, 0.0637)), 0.0016, 0.0018, 1.0, 0.0), pad_mat.mul(pad_mat.step(z, 0.0098, 0.0099), pad_mat.step(pad_mat.noise(260, 7, 0.7), 0.40, 0.50)))
c = pad_mat.mix(pad_mat.mul(wr, 0.9), c, L.CREAM)
pad_mat.set(c, pad_mat.lerp(worn, pad_mat.add(0.45, pad_mat.mul(pad_mat.noise(90, 6), 0.3)), 0.36), pad_mat.mul(pad_mat.mul(worn, pad_mat.inv(wr)), pad_mat.inv(pad_mat.mul(sootm, 0.8))),
            pad_mat.bump(pad_mat.add(pad_mat.mul(rib, 2.2), pad_mat.mul(pad_mat.noise(450, 4), 0.4)), 0.00035))
pad = lathe("platte", [(0, 0.0072), (0.0225, 0.0072, 0.0006), (0.0245, 0.0092, 0.0006), (0.0285, 0.0092, 0.0006), (0.0290, 0.0100, 0.0004), (0.0670, 0.0100, 0.0012), (0.0700, 0.0082, 0.0010), (0.0700, 0.0010, 0.0008), (0.0680, 0.0, 0.0006), (0, 0.0)][::-1], pad_mat.m, segs=112)
fix = [pad]
for i in range(8):
    a = TAU * (i + 0.5) / 8
    b = screw("schraube", 0.0026, me, slot=0.35)
    b.data.transform(at_z((0.0562 * math.cos(a), 0.0562 * math.sin(a), 0.0099), spin=rnd.uniform(0, 3)))
    fix.append(b)
# deflector cone below the nozzle
fix.append(lathe("kegel", [(0, 0.0125), (0.0020, 0.0121, 0.001), (0.0100, 0.0082, 0.002), (0.0160, 0.0070)], pad_mat.m, segs=48))
# four clips that hold the feet of the fins
for i in range(4):
    t = Matrix.Rotation(math.pi / 2 * i, 4, "Z")
    for s in (-1, 1):
        q = box("klammer", (0.0080, 0.0016, 0.0085), me, 0.0005, 2, at=(0.0618, s * 0.0052, 0.0138))
        q.data.transform(t)
        fix.append(q)

# ---------------------------------------------------------------- mast: a small lattice tower behind the rocket
MA = math.radians(45)
MX, MY = 0.0585 * math.cos(MA), 0.0585 * math.sin(MA)
TOP = 0.3560
mast_paint = L.iron("mastlack", paint=(0.21, 0.022, 0.014), wear=0.9, cast=0.5)
w0, w1 = 0.0068, 0.0042


def leg(i, z):
    k = (z - 0.01) / (TOP - 0.01)
    w = w0 + (w1 - w0) * k
    a = MA + math.pi / 4 + math.pi / 2 * i
    return V((MX + w * math.sqrt(2) * math.cos(a), MY + w * math.sqrt(2) * math.sin(a), z))


mast = []
for i in range(4):
    # angle irons, drawn as thin square bars
    mast.append(tube("stiel", [leg(i, 0.0100).lerp(leg(i, TOP), k / 2) for k in range(3)], 0.00125, mast_paint, sides=6))
levels = [0.0100 + (TOP - 0.0100) * (k / 14) ** 0.94 for k in range(15)]
for z0, z1 in zip(levels, levels[1:]):
    for i in range(4):
        j = (i + 1) % 4
        mast.append(tube("sprosse", [leg(i, z1), leg(j, z1)], 0.0008, mast_paint, sides=6))
        mast.append(tube("strebe", [leg(i, z0), leg(j, z1)], 0.00062, mast_paint, sides=5))
        mast.append(tube("strebe", [leg(j, z0), leg(i, z1)], 0.00062, mast_paint, sides=5))
mast.append(box("sockel", (0.0230, 0.0230, 0.0026), ir, 0.0007, 2, at=(MX, MY, 0.0112), rot=Matrix.Rotation(MA, 4, "Z")))
# lamp on the top: brass cap with a red glass, lit by the view during the countdown
cap = [(0.0072, TOP), (0.0072, TOP + 0.0020, 0.0006), (0.0048, TOP + 0.0030, 0.0006), (0.0048, TOP + 0.0046, 0.0005), (0.0010, TOP + 0.0046)]
q = lathe("lampensockel", [(0, TOP - 0.001), (0.0072, TOP - 0.001, 0.0006)] + cap[1:], me, segs=32)
q.data.transform(Matrix.Translation((MX, MY, 0)))
mast.append(q)
lens_mat = Mat("lampenglas")
lens_mat.set((0.42, 0.015, 0.010), 0.08, 0.0)
lens_mat.m["ready"] = True
lens = lathe("lampe", [(0.0040, TOP + 0.0044), (0.0043, TOP + 0.0075), (0.0040, TOP + 0.0105), (0.0028, TOP + 0.0130), (0.0012, TOP + 0.0141), (0, TOP + 0.0143)], lens_mat.m, segs=28)
lens.data.transform(Matrix.Translation((MX, MY, 0)))
fix += mast

# ---------------------------------------------------------------- two arms: hinged on the mast (origin = hinge), padded clamp around the hull
arms = []
for nm, z in (("arm_oben", 0.2700), ("arm_unten", 0.1750)):
    hinge = V((MX - 0.0072 * math.cos(MA), MY - 0.0072 * math.sin(MA), z))
    R = radius(z)
    ps = []
    # the clamp is a third of a ring, lined with felt
    cr = []
    a0 = MA
    for k in range(17):
        a = a0 + math.radians(62) * (k / 8 - 1)
        cr.append(V((math.cos(a), math.sin(a), 0)))
    clamp = []
    for nm2, r0, r1, h, mat in (("buegel", R + 0.0022, R + 0.0034, 0.0044, me), ("filz", R + 0.0004, R + 0.0022, 0.0038, None)):
        if mat is None:
            felt = Mat("filz")
            fn = felt.noise(900, 5, 0.7)
            felt.set(felt.mix(fn, (0.020, 0.055, 0.050), (0.060, 0.125, 0.110)), 0.95, 0.0, felt.bump(fn, 0.0005))
            mat = felt.m
        bm = bmesh.new()
        rows = [[bm.verts.new(d * r + V((0, 0, z + dz))) for r, dz in ((r0, -h), (r1, -h), (r1, h), (r0, h))] for d in cr]
        for a, b in zip(rows, rows[1:]):
            for k in range(4):
                bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = L.obj(nm2, bm, mat, angle=30)
        clamp.append(L.bevel(o, 0.0004, 2, 40))
    root = V((math.cos(MA), math.sin(MA), 0)) * (R + 0.0032) + V((0, 0, z))
    ps += clamp
    if (hinge - root).length > 0.003:
        ps.append(tube("arm", [root, hinge], 0.0021, me, sides=12))
    ps.append(cyl("scharnier", 0.0030, 0.0120, me, at=hinge - V((0, 0, 0.0060)), segs=24))
    ps.append(cyl("bolzen", 0.0013, 0.0150, ir, at=hinge - V((0, 0, 0.0075)), segs=14))
    a = join(nm, ps, keep_origin=hinge)
    arms.append(a)

# ---------------------------------------------------------------- fuse: over the edge of the pad and up into the nozzle
pts = [V((-0.1000, 0, 0.0037)), V((-0.0920, -0.0008, 0.0037)), V((-0.0830, -0.0050, 0.0040)), V((-0.0745, -0.0120, 0.0085)), V((-0.0660, -0.0170, 0.0139)), V((-0.0520, -0.0195, 0.0140)), V((-0.0370, -0.0165, 0.0136)),
       V((-0.0235, -0.0100, 0.0128)), V((-0.0120, -0.0050, 0.0150)), V((-0.0060, -0.0025, 0.0230)), V((-0.0040, -0.0010, 0.0340))]
c = cord("lunte", catmull(pts, 12), 0.0030, step=0.0032, wrap=(0.012, 0.0), sides=10)

p.finish(weights={"rakete": 1.0}, nodes=("rakete", "arm_oben", "arm_unten", "lunte", "lampe"), samples=24, simplify=0.0001)
