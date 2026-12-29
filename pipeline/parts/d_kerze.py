"""Candle in a brass dish with a fuse cord wound around it. Nodes: `docht` (wick), `schnur` (cord, arc share 0 = foot).
Run: pipeline/.venv/bin/python pipeline/parts/d_kerze.py [--preview]"""
import math
import random

import bpy  # first: brings mathutils along

from mathutils import Matrix, noise

import d_lib as L
from d_lib import V, Mat, Part, brass, catmull, cord, join, lathe, tube, vc_material, vertex_colors

p = Part("kerze", px=1024)
rnd = random.Random(11)
# The wick stands on the axis at BEAM, the height of every laser beam (src/sim/parts/laser.ts); the wax ends below it.
R, TOP, SEG = 0.0182, 0.0860, 168
BEAM, SHOULDER = 0.0950, 0.75 * TOP

# ---------------------------------------------------------------- wax
# (angle, end height, width, thickness): few, narrow and at uneven distances, or the round candle looks like a prism
drips = [(0.45, 0.034, 0.088, 0.0015), (0.78, 0.059, 0.064, 0.0010), (2.35, 0.049, 0.080, 0.0013), (3.75, 0.027, 0.092, 0.0016), (5.35, 0.064, 0.068, 0.0011)]


def rim(a):
    return TOP + 0.0010 * math.sin(a + 2.2) + 0.0006 * math.sin(a * 2 + 0.8) + 0.0003 * math.sin(a * 5 + 2.0) - 0.0015 * math.exp(-((a - 0.45) / 0.30) ** 2)


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def wax(r, z, a):
    """Side wall: cylinder + running drips with a drop at their end + slight dents."""
    out = r
    if r > 0.0150 and z > 0.004:
        k = 0.0
        for ang, end, w, h in drips:
            da = (a - ang - 0.12 * math.sin(z * 90 + ang) * 0.35 + math.pi) % (2 * math.pi) - math.pi
            if z < end - 0.004:
                continue
            body = math.exp(-(da / w) ** 2)
            drop = 1 + 0.75 * math.exp(-((z - end - 0.0015) / 0.0042) ** 2)
            k = max(k, h * body * smooth((z - end + 0.004) / 0.0045) * drop * (0.85 + 0.15 * math.sin(z * 160 + ang * 3)))
        k *= 1 - 0.75 * smooth((z - TOP + 0.013) / 0.011)     # they leave a rim that stays round
        out = r + k + 0.00022 * noise.noise(V((math.cos(a) * 1.6, math.sin(a) * 1.6, z * 45)))
        z = z * (rim(a) / TOP) if z > SHOULDER else z * (1 + (rim(a) / TOP - 1) * (z / SHOULDER) ** 4)
    elif z > SHOULDER:
        # inner rim and melt pool
        z = z + (rim(a) - TOP) * min(1, max(0, (r - 0.006) / 0.009))
    return out, z


m = Mat("wachs", "wachs")
sx = m.node("ShaderNodeSeparateXYZ")
m.put(sx.inputs[0], m.coord())
z = sx.outputs[2]
cl = m.noise(45, 6)
col = m.mix(cl, (0.68, 0.53, 0.32), (0.80, 0.68, 0.46))
col = m.mix(m.mul(m.step(z, 0.0, 0.025, 0.5, 0.0), cl), col, (0.45, 0.32, 0.18))
col = m.mix(m.mul(m.cavity(0.003), 0.6), col, (0.40, 0.26, 0.13))
soot = m.mul(m.step(z, TOP - 0.010, TOP - 0.004), m.step(m.noise(160, 6), 0.5, 0.75, 0.0, 0.35))
col = m.mix(soot, col, (0.10, 0.07, 0.05))
m.set(col, m.add(0.30, m.mul(m.noise(70, 5), 0.22)), 0.0, m.bump(m.add(m.noise(90, 5), m.mul(m.noise(700, 3), 0.12)), 0.00035))
# Side and top are two shells. In one piece, the tablet's coarser mesh gets tall triangles with one corner on the rim, whose
# normal points up: white spikes down the side. They are baked edge to edge, and `overlap` closes the joint afterwards:
# baked with the overlap, its shadow would draw a dark line around the candle.
ROWS, JOINT = 58, TOP - 0.0026
side = lathe("wachs", [(R + 0.0003 * (1 - i / ROWS), 0.0062 + (JOINT - 0.0062) * i / ROWS) for i in range(ROWS + 1)], m.m, segs=SEG, warp=wax, angle=180)
prof = [(R + 0.00002, JOINT), (R + 0.00002, TOP - 0.0014), (R - 0.0002, TOP - 0.0007), (R - 0.0006, TOP), (R - 0.0012, TOP + 0.0003), (R - 0.0020, TOP + 0.0001),
        (0.0150, TOP - 0.0014), (0.0135, TOP - 0.0036), (0.0110, TOP - 0.0052), (0.0075, TOP - 0.0058), (0.0040, TOP - 0.0060), (0.0020, TOP - 0.0054), (0, TOP - 0.0050)]
top = lathe("rand", prof, m.m, segs=SEG, warp=wax, angle=180)
hem = top.data.attributes.new("saum", "FLOAT", "POINT")
for i in range(SEG):
    hem.data[i].value = 1.0
wax_o = join("wachs", [side, top])


def overlap(cls, _mat):
    if cls != "wachs":
        return
    me = wax_o.data
    moved = [v for v, h in zip(me.vertices, me.attributes["saum"].data) if h.value > 0.5]
    assert len(moved) == SEG
    for v in moved:
        v.co.z -= 0.0014
    me.attributes.remove(me.attributes["saum"])


# ---------------------------------------------------------------- wick: cotton, upright where the beam meets it, charred and bent above
wm = vc_material("docht", 0.9)
w = tube("docht", catmull([V((0, 0, TOP - 0.007)), V((0.0001, 0, TOP)), V((0, 0, BEAM - 0.0030)), V((0, 0, BEAM + 0.0010)), V((0.0009, 0.0003, BEAM + 0.0042)), V((0.0030, 0.0007, BEAM + 0.0062))], 6),
         lambda t: 0.0015 * (1 + 0.09 * math.sin(t * 60)) * (1 if t < 0.85 else 1.25 - (t - 0.85) * 3), wm, sides=10)
vertex_colors(w, lambda co, i: tuple(V((0.36, 0.28, 0.17)).lerp(V((0.012, 0.010, 0.009)), min(1, max(0, (co.z - BEAM + 0.0055) / 0.004)))))

# ---------------------------------------------------------------- dish
me = brass("messing", polish=0.45)
beads = lambda r, z, a: (r, z)
dish = lathe("teller", [(0, 0.0006), (0.0300, 0.0006, 0.002), (0.0372, 0.0056, 0.002), (0.0382, 0.0078, 0.0008), (0.0390, 0.0082, 0.0006), (0.0396, 0.0072, 0.0006), (0.0378, 0.0040, 0.0018),
                        (0.0320, 0.0, 0.001), (0, 0.0)][::-1], me, segs=84)
cup = lathe("tuelle", [(0.0215, 0.0012), (0.0215, 0.0050, 0.0008), (0.0196, 0.0062, 0.0008), (0.0192, 0.0148, 0.0006), (0.0204, 0.0156, 0.0004), (0.0212, 0.0168, 0.0006), (0.0204, 0.0180, 0.0005),
                       (0.0189, 0.0178, 0.0004), (0.0186, 0.0100)], me, segs=72)
join("halter", [dish, cup])

# ---------------------------------------------------------------- cord: a ring around the dish, up the candle, over the rim and tied to the wick
pts = []
for i in range(64):              # ring on the table
    a = -math.pi / 2 + 2 * math.pi * 0.985 * i / 63
    pts.append(V((0.0432 * math.cos(a), 0.0432 * math.sin(a), 0.0037)))
a0 = -math.pi / 2 + 2 * math.pi * 0.985
climb = []
for i in range(1, 15):           # over the rim of the dish and straight on to the candle
    t = i / 14
    a = a0 + 1.05 * t
    r = 0.0432 + (0.0240 - 0.0432) * (3 * t * t - 2 * t ** 3)
    zz = 0.0037 + 0.0109 * (1 - (1 - t) ** 2) + 0.0043 * t
    climb.append(V((r * math.cos(a), r * math.sin(a), zz)))
pts += climb
z1 = climb[-1].z
turns = 2.35
for i in range(1, 121):
    t = i / 120
    a = a0 + 1.05 + 2 * math.pi * turns * t
    z = z1 + (TOP - 0.0065 - z1) * t
    r = max(wax(R, z, a + d)[0] for d in (-0.16, -0.08, 0, 0.08, 0.16)) + 0.0024   # spans the drips
    r = r + (0.0240 - r) * max(0, 1 - t * 9)
    pts.append(V((r * math.cos(a), r * math.sin(a), z)))
a = a0 + 1.05 + 2 * math.pi * turns
a -= 2 * math.pi * math.floor(a / (2 * math.pi))
over = rim((a + 0.24) % (2 * math.pi)) + 0.0021   # lies on the rim, then runs through the air to the wick, in sight from all sides
KNOT = BEAM - 0.0060
for r, z, da in ((0.0202, TOP - 0.0020, 0.08), (0.0192, over - 0.0008, 0.16), (0.0172, over, 0.24), (0.0140, over - 0.0002, 0.34), (0.0100, (over + KNOT) / 2, 0.48), (0.0062, KNOT, 0.75)):
    pts.append(V((r * math.cos(a + da), r * math.sin(a + da), z)))
for i in range(1, 15):                            # one and a half times around the wick, below the beam
    t = i / 14
    b = a + 0.75 + 0.45 + 2 * math.pi * 1.55 * t
    r = 0.0036 - 0.0012 * max(0, t - 0.85) / 0.15
    pts.append(V((r * math.cos(b), r * math.sin(b), KNOT - 0.0060 * t)))
share = [0.0]
for q0, q1 in zip(pts, pts[1:]):
    share.append(share[-1] + (q1 - q0).length)
print(f"[kerze] Ring um den Teller: {share[63] / share[-1]:.3f} der Schnur (emberTo in views/kerze.ts)")
tail = len(pts) - 20
cord("schnur", catmull(pts[:tail:2] + pts[tail:], 4), 0.0023, step=0.0024, wrap=(0.012, 0.0), sides=8)

p.finish(weights={"wachs": 1.0, "halter": 0.85}, classes={"wachs": {"Subsurface Weight": 0.6, "Subsurface Scale": 0.004}}, tune=overlap)
