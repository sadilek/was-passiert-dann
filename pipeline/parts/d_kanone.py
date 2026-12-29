"""Toy cannon on a naval carriage. Nodes: `rohr` (horizontal, origin in the trunnions, turned by the view), `kugel`,
`lunte_0/15/30/45` (one fuse per barrel angle). Run: pipeline/.venv/bin/python pipeline/parts/d_kanone.py [--preview]"""
import math
import sys

import bpy  # first: brings mathutils along
import bmesh
from mathutils import Matrix, Vector, noise

import d_lib as L
from d_lib import V, Mat, Part, at_z, box, catmull, coords, cord, cyl, join, lathe, lettering, plane_image, rivet, round_poly, screw, slab, wood

p = Part("kanone", px=1024)
PX, PZ = -0.02, 0.09                      # trunnion axis
X_AXIS = Matrix.Rotation(math.pi / 2, 4, "Y")

# ---------------------------------------------------------------- barrel, along +X from its trunnions
motto, asp = lettering(p.dir / "ruhe.png", "RUHE BITTE", size=220, tracking=26)
crest, asp2 = lettering(p.dir / "az.png", "A. Zwirbel", face="la-belle-aurore", size=220, stroke=4)


def engraving(m):
    """Lettering along the top of the barrel, fine double lines around it. x forward, readable from the player's side."""
    x, y, z = coords(m, (PX, 0, PZ))
    a = m.math("ARCTAN2", y, z)                      # 0 on top, negative towards the player (Blender -Y)
    s = m.mul(a, 0.037)
    ln = 0.058
    u = m.math("DIVIDE", m.sub(x, 0.026), ln)
    v = m.add(m.math("DIVIDE", m.add(s, 0.027), ln / asp), 0.5)
    t = plane_image(m, motto, u, v)
    ln2 = 0.030
    u2 = m.math("DIVIDE", m.sub(x, -0.0495), ln2)
    v2 = m.add(m.math("DIVIDE", m.add(s, 0.027), ln2 / asp2), 0.5)
    t = m.max(t, plane_image(m, crest, u2, v2))
    for c in (0.0175, 0.0945):
        for d in (-0.0008, 0.0008):
            t = m.max(t, m.step(m.math("ABSOLUTE", m.sub(x, c + d)), 0.0002, 0.0004, 1.0, 0.0))
    # laurel of small strokes between the double lines
    k = m.math("ABSOLUTE", m.math("SINE", m.add(m.mul(a, 22), m.mul(m.sub(x, 0.0995), 900))))
    band = m.step(m.math("ABSOLUTE", m.sub(x, 0.0995)), 0.0026, 0.0030, 1.0, 0.0)
    return m.max(t, m.mul(band, m.step(k, 0.80, 0.92)))


br = L.brass("messing", polish=0.55, engrave=(0.0007, engraving), dark=1.0)
prof = [(0, -0.0905), (0.0052, -0.0900), (0.0088, -0.0870), (0.0098, -0.0832), (0.0084, -0.0790), (0.0058, -0.0762), (0.0056, -0.0748, 0.001),
        (0.0120, -0.0728), (0.0250, -0.0690, 0.004), (0.0330, -0.0650, 0.003), (0.0345, -0.0640, 0.0006), (0.0400, -0.0640, 0.0014), (0.0400, -0.0580, 0.0014),
        (0.0376, -0.0580, 0.0006), (0.0372, -0.0560, 0.0006), (0.0386, -0.0550, 0.0006), (0.0386, -0.0526, 0.0006), (0.0370, -0.0516, 0.0006),
        (0.0366, 0.0080, 0.0006), (0.0384, 0.0092, 0.0007), (0.0384, 0.0132, 0.0007), (0.0360, 0.0144, 0.0007),
        (0.0347, 0.1050, 0.0012), (0.0362, 0.1062, 0.0006), (0.0362, 0.1090, 0.0006), (0.0348, 0.1100, 0.0008), (0.0352, 0.1180, 0.003), (0.0394, 0.1290, 0.004),
        (0.0400, 0.1330, 0.0012), (0.0400, 0.1372, 0.0014), (0.0372, 0.1398, 0.0016), (0.0322, 0.1400, 0.0009), (0.0311, 0.1380, 0.0006),
        (0.0311, 0.1200), (0.0311, 0.0960), (0.0311, 0.0720), (0, 0.0720)]
barrel = lathe("lauf", prof, br, segs=96, fill=3, angle=32)
barrel.data.transform(X_AXIS)
soot = Mat("seele")
x, y, z = coords(soot, (PX, 0, PZ))
soot.set(soot.mix(soot.step(x, 0.110, 0.139), (0.004, 0.004, 0.004), (0.045, 0.034, 0.022)), 0.7, 0.6)
barrel.data.materials.append(soot.m)
for f in barrel.data.polygons:
    if f.center.x > 0.0715 and math.hypot(f.center.y, f.center.z) < 0.0312:
        f.material_index = 1
trun = lathe("zapfen", [(0, -0.0565), (0.0082, -0.0565, 0.0012), (0.0082, 0.0565, 0.0012), (0, 0.0565)], br, segs=36)
trun.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
# vent: a small raised pan with the touch hole
VENT = V((-0.0475, 0, 0.0372))
pan = lathe("pfanne", [(0.0016, 0.0002), (0.0020, 0.0022, 0.0004), (0.0040, 0.0030, 0.0006), (0.0048, 0.0026, 0.0006), (0.0054, 0)], br, segs=28)
pan.data.transform(Matrix.Translation(VENT))
# two dolphins (lifting handles)
hd = []
for s in (-1, 1):
    pts = catmull([V((-0.006, s * 0.0140, 0.0330)), V((-0.004, s * 0.0148, 0.0420)), V((0.005, s * 0.0150, 0.0462)), V((0.018, s * 0.0148, 0.0452)), V((0.024, s * 0.0142, 0.0395)), V((0.0245, s * 0.0138, 0.0325))], 6)
    hd.append(L.tube("griff", pts, lambda t: 0.0021 + 0.0009 * math.sin(math.pi * t), br, sides=12))
rohr = join("rohr", [barrel, trun, pan, *hd])
rohr.location = (PX, 0, PZ)

# ---------------------------------------------------------------- carriage: two stepped cheeks
TONE = (0.72, 0.64, 0.56)              # stained dark, like the furniture of the workshop
oak = wood("nussbaum", "X", tone=TONE, asset="walnut_veneer", size=0.42, gloss=0.46)
oak_y = wood("nussbaum_quer", "Y", tone=TONE, asset="walnut_veneer", size=0.42, gloss=0.5)
ir = L.iron("eisen", wear=1.1)
ironwood = []
side = [(0.050, 0.0105), (0.050, 0.0520), (0.0390, 0.0800), (PX + 0.0135, 0.0800), (PX + 0.0135, 0.0905), (PX - 0.0135, 0.0905), (PX - 0.0135, 0.0800),
        (-0.0560, 0.0800), (-0.0580, 0.0620), (-0.0790, 0.0600), (-0.0810, 0.0440), (-0.1010, 0.0420), (-0.1130, 0.0330), (-0.1130, 0.0105),
        (-0.0800, 0.0105), (-0.0640, 0.0190), (0.0030, 0.0190), (0.0190, 0.0105)]
rad = [0.003, 0.006, 0.006, 0.001, 0.001, 0.001, 0.001, 0.005, 0.005, 0.005, 0.005, 0.005, 0.004, 0.003, 0.006, 0.010, 0.010, 0.006]
for s in (-1, 1):
    y0, y1 = sorted((s * 0.0425, s * 0.0540))
    c = slab("wange", round_poly(side, rad), y0, y1, oak, 0.0013, 2)
    slot = cyl("lager", 0.0086, 0.03, None, at=(PX, s * 0.048 - 0.015, PZ), axis=(0, 1, 0), segs=36, fil=0)
    L.boolean(c, slot)
    ironwood.append(L.shade(c, 35))
# transoms and axle trees
ironwood.append(box("quer_v", (0.013, 0.0860, 0.036), oak_y, 0.0012, 2, at=(0.0350, 0, 0.0330)))
ironwood.append(box("achse_v", (0.018, 0.0860, 0.014), oak_y, 0.0014, 2, at=(0.0300, 0, 0.0180)))
ironwood.append(box("achse_h", (0.018, 0.0860, 0.014), oak_y, 0.0014, 2, at=(-0.0990, 0, 0.0180)))

# ---------------------------------------------------------------- wheels with iron tyres inside the carriage width
metal = []
wheel_wood = wood("radholz", "X", tone=TONE, asset="walnut_veneer", size=0.3, gloss=0.5)
for wx in (0.0300, -0.0990):
    for s in (-1, 1):
        # the wheels sit outside the cheeks, flush with the footprint
        w = lathe("rad", [(0, 0), (0.0150, 0, 0.0010), (0.0150, 0.0075, 0.0010), (0.0128, 0.0078, 0.0006), (0.0120, 0.0066, 0.0006), (0.0064, 0.0066, 0.0006), (0.0056, 0.0086, 0.0008), (0, 0.0088)], wheel_wood, segs=44)
        t = lathe("reif", [(0.0148, 0.0006), (0.0168, 0.0006, 0.0005), (0.0168, 0.0069, 0.0005), (0.0148, 0.0069)], ir, segs=44)
        pin = lathe("nabe", [(0, 0.0112), (0.0022, 0.0110, 0.0008), (0.0032, 0.0098, 0.0006), (0.0034, 0.0080)], ir, segs=20)
        m = Matrix.Translation((wx, s * 0.0545, 0.0168)) @ Matrix.Rotation(-s * math.pi / 2, 4, "X") @ Matrix.Rotation(wx * 40 + s, 4, "Z")
        for q in (w, t, pin):
            q.data.transform(m)
        ironwood.append(w)
        metal += [t, pin]

# ---------------------------------------------------------------- iron: cap squares, straps, bolts
for s in (-1, 1):
    y = s * 0.04825
    arc = [V((PX + 0.0098 * math.cos(a), 0, PZ + 0.0008 + 0.0098 * math.sin(a))) for a in [math.pi * i / 16 for i in range(17)]]
    pts = [V((PX + 0.0225, 0, 0.0912 - 0.0104)), V((PX + 0.0142, 0, 0.0912 - 0.0104)), V((PX + 0.0136, 0, 0.0914)), *arc, V((PX - 0.0136, 0, 0.0914)), V((PX - 0.0142, 0, 0.0912 - 0.0104)), V((PX - 0.0225, 0, 0.0912 - 0.0104))]
    # flat strap: polyline with thickness, extruded across
    outer = []
    for i, q in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        n = V((d.z, 0, -d.x))
        outer.append(q + n * (0.0016 if n.z > -0.2 else -0.0016))
    poly = [(q.x, q.z) for q in pts] + [(q.x, q.z) for q in outer[::-1]]
    metal.append(slab("pfannendeckel", poly, y - 0.0048, y + 0.0048, ir, 0.0004, 1))
    for dx in (0.0190, -0.0190):
        b = lathe("bolzen", [(0, 0.0026), (0.0012, 0.0024), (0.0024, 0.0010, 0.0006), (0.0026, 0)], ir, segs=16)
        b.data.transform(at_z((PX + dx, y, 0.0820)))
        metal.append(b)
    # vertical strap and round-head bolts on the outside
    yo = s * 0.0540
    metal.append(box("band", (0.0072, 0.0012, 0.0560), ir, 0.0004, 1, at=(0.0410, yo + s * 0.0004, 0.0390)))
    metal.append(box("band2", (0.0072, 0.0012, 0.0420), ir, 0.0004, 1, at=(-0.0700, yo + s * 0.0004, 0.0400)))
    for bx, bz, r in ((0.0410, 0.0610, 0.0021), (0.0410, 0.0390, 0.0021), (-0.0700, 0.0555, 0.0021), (-0.0700, 0.0370, 0.0021), (PX, 0.0580, 0.0030), (PX - 0.022, 0.0420, 0.0026), (PX + 0.024, 0.0420, 0.0026)):
        b = rivet("kopf", r, ir, segs=16)
        b.data.transform(at_z((bx, yo + s * (0.0009 if r < 0.0025 else 0), bz), (0, s, 0)))
        metal.append(b)
    # ring for the breeching rope
    ring = [V((-0.0905 + 0.0050 * math.cos(a), yo + s * 0.0024, 0.0350 + 0.0050 * math.sin(a))) for a in [2 * math.pi * i / 28 for i in range(29)]]
    metal.append(L.tube("ring", ring, 0.0009, ir, sides=8, caps=False))
    eye = lathe("oese", [(0, 0.0040), (0.0014, 0.0036, 0.0005), (0.0016, 0)], ir, segs=14)
    eye.data.transform(at_z((-0.0905, yo - s * 0.0002, 0.0398), (0, s, 0)))
    metal.append(eye)
join("lafette", ironwood + metal)

# ---------------------------------------------------------------- the ball
ball = Mat("kugelstahl")
pit = ball.step(ball.noise(330, 6, 0.7), 0.62, 0.74)
ball.set(ball.mix(pit, ball.mix(ball.noise(60, 5), (0.055, 0.056, 0.060), (0.12, 0.118, 0.115)), (0.05, 0.026, 0.016)), ball.add(0.27, ball.mul(ball.max(pit, ball.mul(ball.noise(80, 6), 0.5)), 0.4)), 0.95,
         ball.bump(ball.add(ball.mul(ball.inv(pit), 0.5), ball.noise(70, 4)), 0.00035))
k = lathe("kugel", [(0.03 * math.sin(math.pi * i / 28), -0.03 * math.cos(math.pi * i / 28)) for i in range(29)], ball.m, segs=48, angle=180)
k.location = (PX + 0.105, 0, PZ)

# ---------------------------------------------------------------- one fuse per barrel angle, from the ground at -0.15 into the vent
names = ["rohr", "kugel"]
for deg in (0, 15, 30, 45):
    w = math.radians(deg)
    turn = Matrix.Translation((PX, 0, PZ)) @ Matrix.Rotation(-w, 4, "Y")
    hole = turn @ (VENT + V((0, 0, 0.0005)))
    above = turn @ (VENT + V((-0.002, 0.0006, 0.0125)))
    back = turn @ (VENT + V((-0.0170, 0.0075, 0.0150)))
    mid = V((-0.1235, 0.0200, max(0.047, back.z * 0.55)))
    pts = [V((-0.1500, 0, 0.0037)), V((-0.1420, 0.0004, 0.0037)), V((-0.1330, 0.0040, 0.0038)), V((-0.1240, 0.0115, 0.0085)), V((-0.1215, 0.0175, 0.0270)), mid, back, above, hole]
    c = cord(f"lunte_{deg}", catmull(pts, 14), 0.0028, step=0.0035, wrap=(0.012, 0.0), sides=8)
    names.append(c.name)


def pose():
    for o in bpy.context.scene.objects:
        if o.name.startswith("lunte_") and o.name != "lunte_30":
            o.hide_render = True
        if o.name == "rohr":
            o.rotation_mode = "XYZ"
            o.rotation_euler = (0, -math.radians(30), 0)
        if o.name == "kugel":
            o.location = V((PX, 0, PZ)) + V((math.cos(math.radians(30)), 0, math.sin(math.radians(30)))) * 0.105


p.finish(weights={"lafette": 0.9, "kugel": 0.55, "rohr": 1.15}, nodes=names, pose=pose, samples=24)
