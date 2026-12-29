"""
Werkstatt: Adele Zwirbel's workshop on a clear morning. Run from the repository root:

  pipeline/.venv/bin/python pipeline/envs/werkstatt.py preview --cam default,links,rechts
  tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/werkstatt.py bake --quality final
"""
import math
import pathlib
import sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import werkstatt_bilder
from lib import env
from lib.env_mat import Layers, plain, tex

X0, X1, Z0, Z1, Y0, Y1 = -3.2, 3.2, -1.9, 3.1, -0.9, 1.95
WIN_BACK = (-2.35, 0.12, -0.85, 1.68)          # x0, y0, x1, y1 in the back wall
WIN_LEFT = (-1.15, 0.12, 0.45, 1.68)           # z0, y0, z1, y1 in the left wall
DEPTH = 0.26                                   # wall thickness at the windows


# ---------------------------------------------------------------- materials

def wall_material(name, w, h, brick=(), grime=1.0, seed=0.0):
    """Old lime plaster, patched and stained, broken away to the bricks at a few places. brick = [(u, v, radius)]."""
    L = Layers(name)
    u, v = L.xy()
    plaster = L.scan("plastered_wall_03", size=3.2, tint=(1.0, 0.90, 0.74), val=1.25, offset=(seed, seed * 0.7))
    rough = L.scan("rough_plaster_brick_04", size=2.0, tint=(1.0, 0.9, 0.76), val=1.35, offset=(seed * 2, 0.3))
    bricks = L.scan("red_brick_03", size=1.0, tint=(1.0, 0.82, 0.68), val=1.15)
    n1 = L.noise(0.55, 6, 0.6, offset=(seed, 1.3))
    lay = L.blend(plaster, rough, L.mul(L.ramp(n1, 0.52, 0.62), 0.75))
    broken = 0.0
    if brick:
        disc = L.spots([(a, b, r * 0.55, r * 0.75) for a, b, r in brick])
        broken = L.ramp(L.add(disc, L.mul(L.sub(L.noise(0.22, 8, 0.62, offset=(seed, 0)), 0.5), 1.5)), 0.56, 0.60)
        rim = L.ramp(L.add(disc, L.mul(L.sub(L.noise(0.22, 8, 0.62, offset=(seed, 0)), 0.5), 1.5)), 0.42, 0.57)
        lay = L.tint(lay, (0.80, 0.74, 0.66), rim, rough=0.95)
        lay = L.blend(lay, bricks, broken)
    # grime: rising damp from the floor, soot under the ceiling, vertical runs, corners
    run = L.noise(0.35, 5, 0.6, stretch=(0.35, 3.0), offset=(seed, 0))
    low = L.mul(L.ramp(v, 0.95, 0.0), L.add(0.35, run))
    high = L.mul(L.ramp(v, h - 0.7, h), 0.7)
    side = L.mul(L.max(L.ramp(u, 0.35, 0.0), L.ramp(u, w - 0.35, w)), 0.6)
    g = L.mul(L.max(L.max(low, high), side), grime)
    lay = L.tint(lay, (0.50, 0.42, 0.33), L.math("MINIMUM", g, 0.9))
    lay = L.tint(lay, (0.80, 0.70, 0.56), L.mul(L.ramp(run, 0.5, 0.72), 0.55 * grime))
    lay = L.tint(lay, (0.86, 0.80, 0.72), L.ramp(L.noise(1.3, 3, 0.5, offset=(3, seed)), 0.4, 0.7))
    return L.out(lay, bump=broken if brick else None, bump_height=-0.012)


def floor_material(w, h):
    """Wide old boards, worn pale where Adele walks, dark along the walls, sawdust drifting around the bench."""
    L = Layers("boden")
    u, v = L.xy()
    lay, gap, bump = L.boards("oak_wood_planks", 0.172, length=2.4, tone=0.55, sat=0.72, val=0.62, tint=(1.0, 0.86, 0.72), rough=(0.6, 0.38), gap=0.004)
    old = L.scan("fine_grained_wood", size=0.8, rot=90, val=1.7, sat=0.9, rough=(0.8, 0.2))
    lay = L.blend(lay, old, L.mul(L.ramp(L.noise(0.5, 7, 0.68, stretch=(2.5, 1)), 0.40, 0.62), 0.75))
    path = L.mul(L.ramp(L.noise(1.1, 3, 0.5, offset=(2, 5)), 0.35, 0.62), 0.55)
    lay["color"] = L.mix(lay["color"], (1.45, 1.36, 1.2), path, "MULTIPLY")
    edge = L.math("MINIMUM", L.math("MINIMUM", u, L.sub(w, u)), L.math("MINIMUM", v, L.sub(h, v)))
    lay = L.tint(lay, (0.45, 0.39, 0.33), L.ramp(edge, 0.7, 0.0))
    lay = L.tint(lay, (0.30, 0.24, 0.19), L.mul(L.ramp(L.noise(0.33, 4, 0.5, offset=(9, 1)), 0.64, 0.74), 0.7), rough=0.35)   # oil
    # table centre in floor coordinates: u = 3.2, v = 3.1
    dust = L.spots([(3.2, 3.1, 1.2, 0.9), (4.1, 2.05, 0.35, 0.45), (2.7, 4.1, 0.3, 0.4), (4.6, 4.3, 0.5, 0.6)])
    grain = L.noise(0.007, 5, 0.75)
    m = L.mul(L.ramp(L.add(L.mul(dust, 0.55), L.mul(L.noise(0.34, 8, 0.6, offset=(4, 4)), 0.8)), 0.62, 1.15), L.ramp(grain, 0.25, 0.75))
    lay["color"] = L.mix(lay["color"], (0.50, 0.36, 0.22), L.mul(m, 0.70))
    lay["rough"] = L.max(lay["rough"], m)
    return L.out(lay, bump=bump, bump_height=0.004)


def ceiling_material(w, h):
    L = Layers("decke")
    lay, gap, bump = L.boards("rough_wood", 0.21, length=2.6, size=0.9, grain="v", along="u", tone=0.45, sat=0.7, val=0.85, tint=(1, 0.86, 0.7), gap=0.004)
    lay = L.tint(lay, (0.5, 0.42, 0.34), L.ramp(L.noise(0.9, 5), 0.45, 0.7))
    return L.out(lay, bump=bump, bump_height=0.004)


def table_material():
    """Bench top: seven thick beech boards, oiled and scrubbed for decades. Calm on purpose, the game happens here."""
    L = Layers("platte")
    u, v = L.xy()
    lay, gap, bump = L.boards("oak_wood_planks", 0.2, size=1.25, res="4k", tone=0.20, sat=0.80, val=0.66,
                              tint=(1.0, 0.92, 0.76), rough=(0.7, 0.26), gap=0.0016, depth=0.004, seed=2.0)
    old = L.scan("fine_grained_wood", size=0.9, rot=90, res="4k", val=3.0, sat=0.75, tint=(1, 0.95, 0.88))
    lay = L.blend(lay, old, L.mul(L.ramp(L.noise(0.45, 7, 0.68, stretch=(2.4, 1), offset=(1.7, 0.4)), 0.46, 0.68), 0.42))
    # dirt collects in the pores, along the gaps and the edges of the bench
    pores = L.noise(0.012, 5, 0.7, stretch=(9, 1))
    lay = L.tint(lay, (0.62, 0.52, 0.42), L.mul(L.ramp(pores, 0.52, 0.68), 0.6))
    edge = L.math("MINIMUM", L.math("MINIMUM", u, L.sub(2.6, u)), L.math("MINIMUM", v, L.sub(1.4, v)))
    lay = L.tint(lay, (0.60, 0.50, 0.40), L.mul(L.ramp(L.add(edge, L.mul(L.noise(0.2, 5), 0.12)), 0.20, 0.03), 0.8))
    # scratches: thin, long, in all directions, slightly paler than the wood
    for k, (r, st) in enumerate(((17, 60), (-34, 45), (78, 50))):
        n = L._n("ShaderNodeTexNoise")
        L.link(L.map((9.0, 9.0 / st * 1.0), (k * 3.1, k), r), n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 14, 2
        s = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(n.outputs[0], 0.5)), 0.006, 0.0), L.ramp(L.noise(0.3, 4, offset=(k * 5, 2)), 0.52, 0.66))
        lay["color"] = L.mix(lay["color"], (0.62, 0.48, 0.33), L.mul(s, 0.22))
    # tea rings, ink, oil and one burn mark, all near the rim
    def ring(cu, cv, r, w=0.004):
        d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
        L.link(L.P, d.inputs[0])
        d.inputs[1].default_value = (cu, cv, 0)
        return L.mul(L.ramp(L.math("ABSOLUTE", L.sub(d.outputs["Value"], r)), w, w * 0.2), L.ramp(L.noise(0.06, 3, offset=(cu, cv)), 0.35, 0.6))
    rings = L.max(L.max(ring(0.24, 0.27, 0.041), ring(0.29, 0.31, 0.041)), ring(2.33, 1.16, 0.036))
    lay = L.tint(lay, (0.45, 0.34, 0.24), L.mul(rings, 0.65))
    wob = L.mul(L.sub(L.noise(0.05, 5, 0.6), 0.5), 0.06)
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (2.42, 0.22, 0)
    lay = L.tint(lay, (0.12, 0.16, 0.30), L.mul(L.ramp(L.add(d.outputs["Value"], wob), 0.045, 0.030), 0.75))            # ink
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (0.35, 1.24, 0)
    lay = L.tint(lay, (0.35, 0.27, 0.20), L.mul(L.ramp(L.add(d.outputs["Value"], L.mul(wob, 2)), 0.10, 0.03), 0.55), rough=0.32)
    return L.out(lay, bump=bump, bump_height=0.0025)


# ------------------------------------------------------------- architecture

def window(r, name, at, w, h, yaw, cols, rows, frame):
    """
    Two-winged window with glazing bars in a deep reveal. at = lower left corner on the inner wall face (seen from inside),
    yaw = direction it faces (0 = +Z).
    """
    from mathutils import Vector
    m = env.rot(yaw)
    o = Vector(at)
    zg = -DEPTH + 0.06                                     # plane of the sashes

    def b(n, lo, hi, mat, grain, bevel=0.003, lm="arch", **k):
        c = (Vector(lo) + Vector(hi)) / 2
        s = (Vector(hi) - Vector(lo)) / 2
        p = o + m @ c
        return r.box(f"{name}_{n}", p - s, p + s, mat, grain, bevel, lm, yaw=yaw, **k)
    # reveal (plastered), outer sill, inner sill board with a nose
    pl = tex("plastered_wall_03", size=3.2, tint=(1.0, 0.90, 0.74), gamma=0.85, name="putz_laibung", px=512)
    b("laibung_l", (-0.03, -0.03, -DEPTH), (0, h + 0.03, -0.001), pl, "y", 0.001)
    b("laibung_r", (w, -0.03, -DEPTH), (w + 0.03, h + 0.03, -0.001), pl, "y", 0.001)
    b("laibung_o", (0, h, -DEPTH), (w, h + 0.03, -0.001), pl, "x", 0.001)
    b("laibung_u", (0, -0.03, -DEPTH), (w, 0, -0.001), pl, "x", 0.001)
    b("brett", (-0.07, -0.005, -DEPTH + 0.09), (w + 0.07, 0.03, 0.075), frame, "x", 0.006, wobble=0.0008)
    f = 0.055
    b("rahmen_l", (0, 0, zg - 0.035), (f, h, zg + 0.025), frame, "y")
    b("rahmen_r", (w - f, 0, zg - 0.035), (w, h, zg + 0.025), frame, "y")
    b("rahmen_o", (f, h - f, zg - 0.035), (w - f, h, zg + 0.025), frame, "x")
    b("rahmen_u", (f, 0, zg - 0.035), (w - f, f + 0.01, zg + 0.025), frame, "x")
    half = (w - 2 * f) / 2
    s = 0.045
    for k in range(2):
        x0 = f + k * half
        x1 = x0 + half
        y0, y1 = f + 0.01, h - f
        b(f"fl{k}_l", (x0, y0, zg - 0.02), (x0 + s, y1, zg + 0.035), frame, "y")
        b(f"fl{k}_r", (x1 - s, y0, zg - 0.02), (x1, y1, zg + 0.035), frame, "y")
        b(f"fl{k}_o", (x0 + s, y1 - s, zg - 0.02), (x1 - s, y1, zg + 0.033), frame, "x")
        b(f"fl{k}_u", (x0 + s, y0, zg - 0.02), (x1 - s, y0 + s * 1.3, zg + 0.033), frame, "x")
        iw, ih = half - 2 * s, y1 - y0 - 2.3 * s
        for i in range(1, cols):
            x = x0 + s + iw * i / cols
            b(f"fl{k}_v{i}", (x - 0.011, y0 + 1.3 * s, zg - 0.012), (x + 0.011, y1 - s, zg + 0.024), frame, "y", 0.004)
        for j in range(1, rows):
            y = y0 + 1.3 * s + ih * j / rows
            b(f"fl{k}_h{j}", (x0 + s, y - 0.011, zg - 0.012), (x1 - s, y + 0.011, zg + 0.022), frame, "x", 0.004)
    brass = plain("messing_blank", (0.72, 0.50, 0.22), 0.32, 1.0)
    xm = f + half
    hy = h * 0.46
    b("griff_a", (xm - 0.014, hy - 0.05, zg + 0.035), (xm + 0.014, hy + 0.05, zg + 0.041), brass, "y", 0.002, "props")
    b("griff_b", (xm - 0.009, hy - 0.10, zg + 0.055), (xm + 0.009, hy + 0.012, zg + 0.068), brass, "y", 0.005, "props")
    b("griff_c", (xm - 0.008, hy - 0.008, zg + 0.038), (xm + 0.008, hy + 0.008, zg + 0.06), brass, "y", 0.003, "props")
    g = b("glas", (f, f, zg - 0.002), (w - f, h - f, zg + 0.002), plain("fensterglas", (0.02, 0.03, 0.03), 0.05, alpha=0.10), "x", 0)
    r.glass(g)
    mid = o + m @ Vector((w / 2, h / 2, -DEPTH - 0.05))
    r.portal(mid, m @ Vector((0, 0, 1)), w, h)
    return mid


def dark_oak():
    return tex("oak_wood_planks", size=1.2, tint=(0.34, 0.265, 0.20), sat=0.9, contrast=1.7, rough=(0.65, 0.30), name="eiche_dunkel", px=1024)


def shell(r):
    w, d, h = X1 - X0, Z1 - Z0, Y1 - Y0
    a, b_ = WIN_BACK, WIN_LEFT
    r.unique("boden", (X0, Y0, Z1), (1, 0, 0), (0, 0, -1), w, d, floor_material(w, d), px=4096, dens=1.2)
    r.unique("wand_hinten", (X0, Y0, Z0), (1, 0, 0), (0, 1, 0), w, h,
             wall_material("w_h", w, h, [(2.75, 1.95, 0.30), (5.9, 1.55, 0.5), (0.25, 2.2, 0.35), (3.9, 2.55, 0.35)], seed=1.0),
             holes=[(a[0] - X0, a[1] - Y0, a[2] - X0, a[3] - Y0)], px=4096, dens=1.3)
    r.unique("wand_links", (X0, Y0, Z1), (0, 0, -1), (0, 1, 0), d, h,
             wall_material("w_l", d, h, [(1.2, 2.1, 0.45), (4.75, 1.6, 0.35)], seed=4.0),
             holes=[(Z1 - b_[2], b_[1] - Y0, Z1 - b_[0], b_[3] - Y0)], px=3072, dens=1.1)
    r.unique("wand_rechts", (X1, Y0, Z0), (0, 0, 1), (0, 1, 0), d, h,
             wall_material("w_r", d, h, [(0.9, 2.2, 0.4), (3.6, 1.5, 0.55)], seed=7.0), px=3072, dens=1.0)
    r.unique("wand_vorn", (X1, Y0, Z1), (-1, 0, 0), (0, 1, 0), w, h,
             wall_material("w_v", w, h, [(4.9, 1.9, 0.5)], seed=11.0), px=2048, dens=0.7)
    r.unique("decke", (X0, Y1, Z0), (1, 0, 0), (0, 0, 1), w, d, ceiling_material(w, d), px=2048, dens=0.7)
    # outer shell: keeps sun and sky out at the corners, never seen
    dark = plain("aussen", (0.25, 0.22, 0.2), 0.9)
    e, t = 0.012, 0.35
    for n, lo, hi in (
        ("u", (X0 - t, Y0 - t, Z0 - t), (X1 + t, Y0 - e, Z1 + t)), ("o", (X0 - t, Y1 + e, Z0 - t), (X1 + t, Y1 + t, Z1 + t)),
        ("r", (X1 + e, Y0, Z0 - t), (X1 + t, Y1, Z1 + t)), ("v", (X0 - t, Y0, Z1 + e), (X1 + t, Y1, Z1 + t)),
        ("h1", (X0 - t, Y0, Z0 - DEPTH), (a[0] - 0.03, Y1, Z0 - e)), ("h2", (a[2] + 0.03, Y0, Z0 - DEPTH), (X1 + t, Y1, Z0 - e)),
        ("h3", (a[0] - 0.03, Y0, Z0 - DEPTH), (a[2] + 0.03, a[1] - 0.03, Z0 - e)), ("h4", (a[0] - 0.03, a[3] + 0.03, Z0 - DEPTH), (a[2] + 0.03, Y1, Z0 - e)),
        ("l1", (X0 - DEPTH, Y0, Z0 - t), (X0 - e, Y1, b_[0] - 0.03)), ("l2", (X0 - DEPTH, Y0, b_[2] + 0.03), (X0 - e, Y1, Z1 + t)),
        ("l3", (X0 - DEPTH, Y0, b_[0] - 0.03), (X0 - e, b_[1] - 0.03, b_[2] + 0.03)), ("l4", (X0 - DEPTH, b_[3] + 0.03, b_[0] - 0.03), (X0 - e, Y1, b_[2] + 0.03)),
    ):
        o = r.box(f"huelle_{n}", lo, hi, dark, "x", 0, None)
        o["nobake"] = 1
        o["cast"] = 1
    paint = tex("oak_veneer_03", size=0.8, tint=(0.92, 0.90, 0.80), sat=0.35, contrast=1.6, rough=(0.7, 0.18), name="fensterlack", px=512)
    paint["grain"] = "v"
    window(r, "fenster_h", (a[0], a[1], Z0), a[2] - a[0], a[3] - a[1], 0, 2, 4, paint)
    window(r, "fenster_l", (X0, b_[1], b_[2]), b_[2] - b_[0], b_[3] - b_[1], 90, 2, 4, paint)
    # skirting, beams
    sk = dark_oak()
    r.box("leiste_h", (X0, Y0, Z0), (X1, Y0 + 0.12, Z0 + 0.018), sk, "x", 0.005)
    r.box("leiste_l", (X0, Y0, Z0 + 0.018), (X0 + 0.018, Y0 + 0.12, Z1), sk, "z", 0.005)
    r.box("leiste_r", (X1 - 0.018, Y0, Z0 + 0.018), (X1, Y0 + 0.12, Z1), sk, "z", 0.005)
    beam = tex("rough_wood", size=1.1, tint=(0.62, 0.48, 0.36), sat=0.8, name="balken", px=1024)
    beam["grain"] = "v"
    for i, x in enumerate((-2.55, -1.35, -0.1, 1.15, 2.4)):
        r.box(f"balken_{i}", (x - 0.085, Y1 - 0.21, Z0 - 0.02), (x + 0.085, Y1 + 0.02, Z1 + 0.02), beam, "z", 0.012, wobble=0.004)
    r.box("unterzug", (X0 - 0.02, Y1 - 0.40, -0.62), (X1 + 0.02, Y1 - 0.20, -0.42), beam, "x", 0.014, wobble=0.004)


def table(r):
    """The heavy bench. Top 2.6 × 1.4 × 0.06 m, its upper side is the unique surface 'platte'."""
    top = r.unique("platte", (-1.3, 0, 0.7), (1, 0, 0), (0, 0, -1), 2.6, 1.4, table_material(), lm="tisch", px=4096)
    side = tex("oak_wood_planks", size=1.25, tint=(0.60, 0.53, 0.44), sat=0.75, contrast=1.3, rough=(0.7, 0.26), name="bank_holz", px=1024)
    old = dark_oak()
    iron = tex("rusty_metal_02", size=0.8, tint=(0.25, 0.24, 0.24), sat=0.3, rough=(0.7, 0.2), metal=0.8, name="eisen", px=512)
    # the board bodies sit a hair below the unique surface; rounded front edge
    for k in range(7):
        z1 = 0.7 - 0.2 * k
        r.box(f"bohle_{k}", (-1.3, -0.06, z1 - 0.1995), (1.3, -0.0006, z1 - 0.0005), side, "x", 0.004, "tisch")
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 1.08, sz * 0.5
            r.box(f"bein_{sx}{sz}", (x - 0.065, -0.9, z - 0.065), (x + 0.065, -0.061, z + 0.065), old, "y", 0.008, "tisch", wobble=0.0015)
        r.box(f"quer_{sx}", (sx * 1.08 - 0.045, -0.74, -0.434), (sx * 1.08 + 0.045, -0.62, 0.434), old, "z", 0.006, "tisch")
        r.box(f"zargeq_{sx}", (sx * 1.08 - 0.03, -0.21, -0.434), (sx * 1.08 + 0.03, -0.061, 0.434), old, "z", 0.005, "tisch")
    for sz in (-1, 1):
        r.box(f"zarge_{sz}", (-1.014, -0.21, sz * 0.5 - 0.02), (1.014, -0.061, sz * 0.5 + 0.02), old, "x", 0.005, "tisch")
    # shelf under the table
    for k in range(5):
        z = -0.4 + 0.2 * k
        r.box(f"boden_u{k}", (-1.034, -0.62, z - 0.094), (1.034, -0.592, z + 0.094), old, "x", 0.004, "tisch", wobble=0.001)
    # carriage bolts on the legs
    for sx in (-1, 1):
        for sz in (-1, 1):
            for y in (-0.135, -0.68):
                r.lathe(f"bolzen{sx}{sz}{y}", [(0, 0.009), (0.006, 0.0085), (0.013, 0.004), (0.015, 0)][::-1], iron,
                        (sx * 1.08, y, sz * 0.565), roll=90 * sz, n=16, lm="tisch")
    # two drawers in the front apron
    brass = plain("messing_alt", (0.50, 0.36, 0.17), 0.45, 1.0)
    for x in (-0.5, 0.5):
        r.box(f"lade{x}", (x - 0.24, -0.198, 0.519), (x + 0.24, -0.074, 0.534), side, "x", 0.004, "tisch")
        cup = [(0.0, 0.0), (0.030, 0.0), (0.034, 0.004), (0.033, 0.012), (0.026, 0.021), (0.014, 0.026), (0, 0.027)]
        r.lathe(f"griff{x}", cup, brass, (x, -0.132, 0.534), roll=90, n=24, lm="tisch")
    # end vice at the left: the jaw stays below the top
    r.box("zange_backe", (-1.372, -0.175, 0.12), (-1.306, -0.004, 0.52), old, "z", 0.008, "tisch")
    r.lathe("zange_spindel", [(0, -0.02), (0.016, -0.018), (0.016, 0.052), (0.030, 0.056), (0.034, 0.066), (0.034, 0.086), (0.028, 0.094), (0, 0.096)], iron,
            (-1.372, -0.095, 0.32), pitch=90, n=20, lm="tisch")
    r.tube("zange_hebel", [(-1.448, -0.095 + 0.13, 0.32 + 0.0), (-1.448, -0.095 - 0.13, 0.32)], 0.007, iron, "tisch", smooth_path=False).location.z -= 0.06
    for y in (-0.024, -0.284):
        r.lathe(f"zange_kugel{y}", [(0, -0.011), (0.009, -0.008), (0.012, 0), (0.009, 0.008), (0, 0.011)], iron, (-1.448, y, 0.32), n=14, lm="tisch")
    return top


def furniture(r):
    """Big pieces. Returns what the props need to know."""
    wood = dark_oak()
    r.ph("WoodenTable_03", (-1.60, Y0, Z0 + 0.31), yaw=0, name="kommode")
    shelf = r.ph("wooden_bookshelf_worn", (2.46, Y0, Z0 + 0.32), yaw=0, name="regal_h")
    rack = r.ph("steel_frame_shelves_03", (X1 - 0.38, Y0, 0.42), yaw=-90, name="regal_r")
    r.ph("old_military_compressor", (2.30, Y0, 2.74), yaw=-86)
    r.ph("vintage_grandfather_clock_01", (X0 + 0.24, Y0, 2.55), yaw=90)
    r.ph("wine_barrel_01", (-2.76, Y0, 1.62), yaw=30)
    r.ph("wooden_stool_01", (1.62, Y0, 1.12), yaw=20)
    # wall bench under the tool wall
    r.box("wb_platte", (-0.74, -0.075, Z0 + 0.02), (1.66, -0.02, Z0 + 0.62), wood, "x", 0.006, wobble=0.002)
    for x in (-0.64, 0.46, 1.56):
        r.box(f"wb_bein{x}", (x - 0.045, Y0, Z0 + 0.50), (x + 0.045, -0.076, Z0 + 0.59), wood, "y", 0.006)
        r.box(f"wb_beinh{x}", (x - 0.045, Y0, Z0 + 0.03), (x + 0.045, -0.076, Z0 + 0.12), wood, "y", 0.006)
        r.box(f"wb_quer{x}", (x - 0.03, -0.70, Z0 + 0.12), (x + 0.03, -0.622, Z0 + 0.50), wood, "z", 0.005)
    r.box("wb_zarge", (-0.595, -0.17, Z0 + 0.545), (1.515, -0.076, Z0 + 0.57), wood, "x", 0.004)
    for k in range(3):
        r.box(f"wb_fach{k}", (-0.70, -0.62, Z0 + 0.05 + k * 0.178), (1.62, -0.595, Z0 + 0.222 + k * 0.178), wood, "x", 0.004, wobble=0.001)
    # desk under the left window
    r.ph("wooden_table_02", (X0 + 0.42, Y0, -0.42), yaw=90, name="schreibtisch")
    r.ph("painted_wooden_chair_01", (-2.12, Y0, -0.16), yaw=-64, name="stuhl")
    return shelf, rack


def tool_wall(r):
    """Boards on the wall above the bench, tools on nails, one empty nail with an outline: that tool travels with Adele."""
    board = tex("weathered_brown_planks", size=1.8, sat=0.75, tint=(1.05, 0.95, 0.82), name="werkzeugbrett", px=1024)
    iron = plain("nagel", (0.18, 0.17, 0.16), 0.5, 0.9)
    x0, x1, y0, y1 = -0.66, 1.58, 0.17, 1.14
    n = 6
    h = (y1 - y0) / n
    for k in range(n):
        dx = r.rng.uniform(-0.012, 0.012)
        r.box(f"wzb_{k}", (x0 + dx, y0 + k * h + 0.0015, Z0 + 0.012), (x1 + dx, y0 + (k + 1) * h - 0.0015, Z0 + 0.034), board, "x", 0.002, wobble=0.0008)
    zf = Z0 + 0.0365

    def nail(x, y, out=0.03):
        r.lathe(f"nagel{x:.2f}{y:.2f}", [(0.0016, 0), (0.0016, out), (0.0045, out), (0.004, out + 0.0015), (0, out + 0.0018)], iron, (x, y, zf - 0.004), roll=84, n=8)

    def hang(asset, x, y, turn=(0, 0, 0), tilt=0.0, nails=((0, 0),), scale=1.0, **k):
        """y = top of the tool; tilt turns it in the wall plane."""
        o = r.ph(asset, (x, y, zf + 0.001), pitch=tilt, turn=turn, align=("c", "max", "min"), scale=scale, **k)
        o["hangs"] = 1
        for dx, dy in nails or ():
            nail(x + dx, y + dy, max(0.03, o["box"][5] - zf + 0.006))
        return o
    hang("handsaw_wood", -0.36, 1.06, turn=(90, 0, 0), tilt=3, nails=((-0.19, -0.05),))
    hang("rusted_hacksaw", -0.36, 0.83, tilt=-2, nails=((0.05, -0.02),))
    hang("vintage_hand_drill", -0.05, 0.70, turn=(0, 0, 0), nails=((0.028, -0.075),), scale=1.0)
    hang("cross_pein_hammer", 0.16, 1.08, nails=((-0.022, -0.036), (0.022, -0.036)))
    hang("wooden_hammer_01", 0.33, 1.07, nails=((-0.022, -0.045), (0.02, -0.045)))
    hang("pipe_wrench", 0.50, 1.08, nails=((0.0, -0.10),))
    hang("adjustable_wrench", 0.63, 1.07, nails=((-0.01, -0.09),))
    for i, sc in enumerate((1.0, 0.86, 0.74, 0.63, 0.54)):
        hang("combination_wrench", 0.76 + 0.058 * i, 1.08, turn=(0, 0, 90), scale=sc, nails=((0, -0.018 * sc),))
    hang("bolt_cutters_01", 1.18, 1.10, nails=((-0.03, -0.20), (0.03, -0.20)))
    hang("crowbar_01", 1.33, 1.06, turn=(90, 0, 0), nails=((0.0, -0.05),))
    hang("hatchet", 1.46, 1.02, turn=(90, 0, 0), nails=((-0.02, -0.105), (0.03, -0.105)))
    # rail with screwdrivers
    r.box("schiene_schr", (0.18, 0.555, zf), (0.72, 0.575, zf + 0.045), board, "x", 0.002)
    for i in range(7):
        hang("flathead_screwdriver" if i % 3 else "screwdriver", 0.22 + 0.073 * i, 0.665 + 0.012 * (i % 2), turn=(0, 180, 0), nails=(), scale=(1, 0.86, 0.7)[i % 3]).location.y -= 0.008
    hang("tongue_groove_pliers", 0.86, 0.66, turn=(0, 0, 90), nails=((0, -0.06),))
    hang("magnifying_glass_01", 1.02, 0.66, nails=((0, -0.012),))
    # the empty place: outline of a spanner, painted on the board
    paint = plain("umrissfarbe", (0.72, 0.68, 0.58), 0.8)
    pts = []
    for t in range(41):
        a = t / 40 * 2 * math.pi
        pts.append((1.30 + 0.036 * math.cos(a), 0.52 + 0.036 * math.sin(a), zf - 0.0006))
    r.tube("umriss_a", pts, 0.0022, paint, n=5, smooth_path=False, caps=False)
    r.tube("umriss_b", [(1.285, 0.488, zf - 0.0006), (1.288, 0.33, zf - 0.0006), (1.30, 0.318, zf - 0.0006), (1.312, 0.33, zf - 0.0006), (1.315, 0.488, zf - 0.0006)], 0.0022, paint, n=5, caps=False)
    nail(1.30, 0.535)
    r.image_plane("p_zettel", r.pics / "zettel.jpg", (1.44, 0.40, zf + 0.002), 0.148, tilt=-3, curl=0.004)
    r.image_plane("p_getriebe", r.pics / "getriebe.jpg", (0.42, 0.33, zf + 0.002), 0.33, tilt=1.2, curl=0.006, bild="getriebe")
    r.image_plane("p_liste", r.pics / "liste.jpg", (0.72, 0.36, zf + 0.002), 0.105, tilt=-2, curl=0.005)
    # shelf above
    wood = dark_oak()
    r.box("bord", (-0.72, 1.24, Z0 + 0.004), (1.64, 1.268, Z0 + 0.27), wood, "x", 0.004, wobble=0.0015)
    for x in (-0.5, 0.46, 1.42):
        r.tube(f"winkel{x}", [(x, 1.04, Z0 + 0.012), (x, 1.237, Z0 + 0.012), (x, 1.237, Z0 + 0.24)], 0.007, iron, smooth_path=False)
        r.tube(f"strebe{x}", [(x, 1.06, Z0 + 0.014), (x, 1.12, Z0 + 0.06), (x, 1.20, Z0 + 0.16), (x, 1.235, Z0 + 0.22)], 0.005, iron)
    r.row(["CheeseBox_01", "oil_tin", "can_rusted", "brass_pot_02", "wicker_basket_01", "vintage_oil_lamp", "book_encyclopedia_set_01", "mantel_clock_01", "oil_tin", "metal_toolbox"],
          -0.68, 1.60, 1.268, Z0 + 0.135, tris=5000)


def jar(r, x, y, z, rad=0.035, h=0.09, fill=0.6, color=(0.45, 0.43, 0.40), metal=0.8, lid=True):
    """Preserving jar with screws, nails or marbles in it."""
    g = plain("glas_klar", (0.45, 0.50, 0.48), 0.05, alpha=0.20)
    r.lathe(f"glas{x:.2f}{z:.2f}", [(0, 0.002), (rad * 0.94, 0.002), (rad, 0.01), (rad, h * 0.78), (rad * 0.80, h * 0.9), (rad * 0.80, h)], g, (x, y, z), n=20)
    if fill:
        top = h * 0.78 * fill
        prof = [(0, 0.004), (rad * 0.92, 0.004), (rad * 0.95, 0.012), (rad * 0.95, top - 0.004), (rad * 0.6, top + 0.004), (0, top + 0.001)]
        m = tex("rust_coarse_01", size=0.12, tint=color, sat=0.4, metal=metal, rough=(0.6, 0.1), normal=2.0, name=f"schrauben{color[0]:.2f}", px=256)
        r.lathe(f"inhalt{x:.2f}{z:.2f}", prof, m, (x, y, z), n=14)
    if lid:
        r.lathe(f"deckel{x:.2f}{z:.2f}", [(rad * 0.84, h - 0.012), (rad * 0.86, h - 0.010), (rad * 0.86, h + 0.003), (rad * 0.8, h + 0.005), (0, h + 0.005)],
                plain("messing_alt", (0.50, 0.36, 0.17), 0.45, 1.0), (x, y, z), n=20)


def machine(r, x, y, z):
    """Adele's half-finished machine: brass gears between two boards, crank, spring, bell."""
    brass = tex("rust_coarse_01", size=0.5, tint=(1.45, 1.10, 0.52), sat=0.35, contrast=0.5, metal=1.0, rough=(0.45, 0.12), name="messing", px=512)
    steel = plain("stahl_blank", (0.52, 0.52, 0.52), 0.35, 1.0)
    wood = tex("walnut_veneer", size=0.8, tint=(1.0, 0.9, 0.8), rough=(0.7, 0.1), name="nussbaum", px=512)
    r.box("m_sockel", (x - 0.23, y, z - 0.09), (x + 0.23, y + 0.028, z + 0.09), wood, "x", 0.006, "props")
    for dz in (-0.045, 0.045):
        r.box(f"m_platte{dz}", (x - 0.17, y + 0.028, z + dz - 0.005), (x - 0.145, y + 0.25, z + dz + 0.005), wood, "y", 0.003, "props")
        r.box(f"m_platteb{dz}", (x + 0.135, y + 0.028, z + dz - 0.005), (x + 0.16, y + 0.25, z + dz + 0.005), wood, "y", 0.003, "props")
        r.box(f"m_quer{dz}", (x - 0.17, y + 0.128, z + dz - 0.0045), (x + 0.16, y + 0.150, z + dz + 0.0045), wood, "x", 0.003, "props")
    mod = 0.080 / 28
    g = [(-0.055, 0.139, 28, 0.0, 0.0), (-0.055 + 42 * mod, 0.139, 14, 0.5, 0.0), (-0.055 + 42 * mod - 16 * mod * 0.6, 0.139 + 28 * mod * 0.93, 18, 0.2, 0.0)]
    for i, (gx, gy, t, ph, dz) in enumerate(g):
        r.gear(f"m_rad{i}", mod * t, t, brass, (x + gx, y + gy, z + dz), phase=ph, spokes=5 if t > 15 else 4)
        r.lathe(f"m_achse{i}", [(0, -0.062), (0.004, -0.060), (0.004, 0.060), (0, 0.062)], steel, (x + gx, y + gy, z), roll=90, n=10)
    r.tube("m_kurbel", [(x - 0.055, y + 0.139, z + 0.058), (x - 0.055, y + 0.139, z + 0.072), (x - 0.095, y + 0.18, z + 0.074), (x - 0.095, y + 0.18, z + 0.10)], 0.004, steel, smooth_path=False)
    r.lathe("m_griff", [(0, 0), (0.008, 0.001), (0.011, 0.015), (0.008, 0.034), (0, 0.036)], wood, (x - 0.095, y + 0.18, z + 0.090), roll=90, n=14)
    coil = [(x + 0.19 + 0.012 * math.cos(k * 0.7), y + 0.03 + k * 0.0013, z + 0.012 * math.sin(k * 0.7)) for k in range(80)]
    r.tube("m_feder", coil, 0.0013, steel, n=6, smooth_path=False)
    bell = [(0.0, 0.052), (0.010, 0.051), (0.018, 0.044), (0.022, 0.028), (0.026, 0.012), (0.034, 0.0), (0.032, 0.0), (0.024, 0.011), (0.0, 0.040)]
    r.lathe("m_glocke", bell[::-1], brass, (x + 0.19, y + 0.137, z), n=24)


def bench_props(r):
    top, z = -0.0195, Z0
    r.ph("drill_press_01", (1.30, top, z + 0.365), yaw=-10, scale=0.9)
    r.ph("bench_vice_01", (-0.52, top, z + 0.49), yaw=6, stand="frame")
    machine(r, 0.33, top, z + 0.40)
    r.ph("metal_toolbox", (0.86, top, z + 0.22), yaw=-6)
    o = r.ph("industrial_pipe_lamp", (-0.24, top, z + 0.20), yaw=24, px=1.5)
    warm = (1.0, 0.66, 0.34)
    enamel = plain("emaille", (0.80, 0.77, 0.70), rough=0.35, game_color=(0.07, 0.057, 0.039))
    bulb = np.array(r.point(o, "bulb"))
    r.lamp("Werkbanklampe", bulb.tolist(), warm, 2.2, radius=0.03)

    def inside(c, n, p=bulb, r0=0.034, r1=0.125, below=0.06):
        d = p - c
        l = np.linalg.norm(d, axis=1)
        return (l > r0) & (l < r1) & (c[:, 1] > p[1] - below) & ((d * n).sum(1) > 0.2 * l)
    print("Schirm:", r.paint(o, enamel, inside))
    h = r.ph("hanging_industrial_lamp", (0.62, Y1 - 0.02, z + 0.52), align=("c", "max", "c"), scale=0.62, yaw=30)
    h["hangs"] = 1
    r.lamp("Haengelampe", (0.62, h["box"][1] + 0.10, z + 0.52), warm, 7.0, radius=0.05)
    r.ph("hand_plane_no4", (-0.12, top, z + 0.47), yaw=28)
    r.ph("small_oil_can_01", (0.80, top, z + 0.50), yaw=150)
    r.ph("measuring_tape_01", (0.03, top, z + 0.53), yaw=-35)
    r.ph("brass_blowtorch", (1.04, top, z + 0.48), yaw=30)
    r.ph("pliers", (0.66, top, z + 0.53), turn=(0, 0, -90), yaw=60)
    for i, (x, dz, rad, h, f, c, m) in enumerate(((-0.02, 0.10, 0.036, 0.10, 0.7, (0.55, 0.54, 0.52), 0.9), (0.065, 0.115, 0.032, 0.085, 0.5, (0.75, 0.52, 0.25), 0.9),
                                                  (0.145, 0.09, 0.036, 0.11, 0.35, (0.42, 0.40, 0.40), 0.9), (0.23, 0.12, 0.030, 0.08, 0.8, (0.50, 0.30, 0.22), 0.3))):
        jar(r, x, top, z + dz, rad, h, f, c, m)
    # under the bench
    y = -0.5945
    r.ph("wooden_crate_01", (-0.18, y, z + 0.29), yaw=3)
    r.ph("metal_jerrycan_green", (0.62, y, z + 0.30), yaw=12)
    r.ph("wicker_basket_01", (1.02, y, z + 0.31), yaw=-7)
    r.ph("wooden_bucket_01", (1.34, y, z + 0.30), yaw=40, scale=0.75)


def window_props(r):
    # chest of drawers and sill at the back window
    t = r.support([-1.6], [Z0 + 0.3], 0.2)
    r.ph("vintage_microscope", (-2.08, t, Z0 + 0.30), yaw=28)
    r.ph("seadogs_compass", (-1.86, t, Z0 + 0.42), yaw=-20)
    r.ph("wicker_basket_02", (-1.12, t, Z0 + 0.27), yaw=-12, scale=0.9)
    r.ph("binder_notebook", (-1.60, t, Z0 + 0.38), yaw=9, pick=[1])
    r.ph("round_spectacles", (-1.58, t + 0.026, Z0 + 0.38), yaw=30)
    s = WIN_BACK[1] + 0.0305
    r.ph("potted_plant_04", (-2.16, s, Z0 - 0.03), yaw=20)
    r.ph("Lantern_01", (-1.80, s, Z0 - 0.02), yaw=35)
    r.ph("brass_vase_03", (-1.06, s, Z0 - 0.02), yaw=0)
    for x, h, c in ((-1.44, 0.17, (0.10, 0.22, 0.10)), (-1.36, 0.12, (0.30, 0.15, 0.05)), (-1.29, 0.145, (0.55, 0.62, 0.60))):
        g = plain(f"flasche{c[0]:.2f}", c, 0.06, alpha=0.55)
        r.lathe(f"flasche{x}", [(0, 0.004), (0.026, 0.0), (0.029, 0.006), (0.029, h * 0.55), (0.011, h * 0.74), (0.0105, h * 0.94), (0.0135, h * 0.95), (0.0135, h), (0.009, h)], g, (x, s, Z0 - 0.03), n=20)
    # desk at the left window: Adele's correspondence
    x, z = X0 + 0.42, -0.42
    d = r.support([x], [z], 0.2)
    r.image_plane("p_plan_tisch", r.pics / "murmelwerk.jpg", (x + 0.05, d + 0.0012, z - 0.02), 0.46, normal_yaw=84, roll=-90, curl=0.004, bild="murmelwerk")
    r.ph("mantel_clock_01", (x - 0.24, d, z - 0.32), yaw=78)
    r.ph("book_encyclopedia_set_01", (x - 0.20, d, z + 0.36), yaw=88, pick=[0, 1, 2, 3, 4, 5])
    r.ph("magnifying_glass_01", (x + 0.12, d + 0.002, z - 0.16), turn=(0, 0, -90), yaw=50)
    r.ph("Camera_01", (x + 0.16, d, z + 0.41), yaw=70)
    s = WIN_LEFT[1] + 0.0305
    r.ph("potted_plant_04", (X0 - 0.03, s, -0.95), yaw=120, scale=1.1)
    r.ph("brass_vase_02", (X0 - 0.02, s, 0.27), yaw=60, scale=0.8)
    r.ph("concrete_cat_statue", (X0 - 0.03, s, -0.10), yaw=100, scale=0.8)
    # postcards from Adele's travels and the big plans on the left wall
    k = 0
    for row in range(3):
        for col in range(3):
            o = r.ph("postcard_set_01", (X0 + 0.003, 0.36 + 0.145 * row + r.rng.uniform(-0.012, 0.012), 0.70 + 0.20 * col + r.rng.uniform(-0.015, 0.015)), pick=[(k * 7 + 2) % 20],
                     yaw=90, roll=0, pitch=0, align=("min", "c", "c"), name=f"karte{k}")
            o["hangs"] = 1
            k += 1
    r.image_plane("p_rakete", r.pics / "rakete.jpg", (X0 + 0.004, 0.62, 1.72), 0.52, normal_yaw=90, tilt=-0.8, curl=0.010, bild="rakete")
    r.image_plane("p_katapult", r.pics / "katapult.jpg", (X0 + 0.004, 0.98, 1.02), 0.21, normal_yaw=90, tilt=1.8, curl=0.006, bild="katapult")


def shelf_props(r, shelf, rack):
    ys = r.levels(shelf, z=Z0 + 0.36)
    x0, x1, z = 1.91, 3.02, Z0 + 0.35
    fills = [
        ["wooden_crate_01", "metal_jug", "oil_tin", "metal_jug"], ["cardboard_box_01", "wicker_basket_01", "metal_jug", "can_rusted"],
        ["vintage_spacecraft_instrument", "retro_multimeter", "oil_tin", "can_rusted", "vintage_flashlight", "lubricant_spray"],
        [("book_encyclopedia_set_01", {"pick": list(range(0, 12))}), "Camera_01", "binoculars", "CheeseBox_01", ("book_encyclopedia_set_01", {"pick": [12, 14, 16]})],
        ["brass_pot_01", ("brass_goblets", {"pick": [0]}), "alarm_clock_01", ("brass_goblets", {"pick": [1]}), "brass_vase_04", "horse_statue_01", "tea_set_01"],
        ["wicker_basket_02", "wooden_lantern_01", "CheeseBox_01", "metal_toolbox"], ["wooden_bucket_02", "cardboard_box_01"],
    ]
    for i, (y, f) in enumerate(zip(ys, fills)):
        top = ys[i + 1] - y - 0.03 if i + 1 < len(ys) else 0.6
        r.row(f, x0, x1, y + 0.0005, z, jitter=9, gap=(0.015, 0.05), height=top, rounds=2)
    # steel rack on the right: two bays with different boards (the lowest levels are its drawers)
    a_ = {"pick": ["crate_a", "lid_a", "latch_a", "loop_a"]}
    bays = {
        -0.18: (-0.76, 0.36, [["wooden_crate_01", "metal_jug", "oil_tin"], ["wicker_basket_01", "brass_blowtorch", ("vintage_radio_transceiver", {"pick": [0, 6]}), "propane_torch", "can_rusted"],
                              ["wicker_basket_01"]]),
        1.02: (0.52, 1.56, [[("old_military_crate", a_), "can_rusted", "can_rusted"], ["cardboard_box_01", "metal_jerrycan", "oil_tin"],
                            ["filmstrip_projector_8mm", "metal_toolbox", "vintage_video_camera", "oil_tin"], ["wicker_basket_02", "wooden_lantern_01", "CheeseBox_01"]]),
    }
    for zz, (a, b, lists) in bays.items():
        lv = [y for y in r.levels(rack, x=X1 - 0.38, z=zz) if y > -0.3]
        for i, (y, f) in enumerate(zip(lv, lists)):
            top = lv[i + 1] - y - 0.03 if i + 1 < len(lv) else 0.5
            r.row(f, a, b, y + 0.0005, X1 - 0.36, along="z", front=-90, gap=(0.03, 0.09), height=top)


def paper_rolls(r, x, y, z, n, spread=0.07, length=0.62):
    """Rolled plans standing in a bucket."""
    for i in range(n):
        a = r.rng.uniform(0, 6.28)
        d = spread * (0.25 + 0.75 * r.rng.random())
        rad, h = r.rng.uniform(0.014, 0.026), length * r.rng.uniform(0.75, 1.1)
        blue = r.rng.random() < 0.45
        m = plain("papier_blau", (0.040, 0.075, 0.125), 0.85) if blue else plain("papier_alt", (0.46, 0.38, 0.26), 0.85)
        prof = [(rad * 0.62, h - 0.05), (rad * 0.62, h), (rad, h), (rad, 0), (0, 0)][::-1]
        r.lathe(f"rolle{x:.1f}{i}", prof, m, (x + d * math.cos(a), y, z + d * math.sin(a)), yaw=-math.degrees(a), pitch=-r.rng.uniform(4, 11), n=16)


def shavings(r, n=900):
    """Plane shavings on the floor around both benches: flat flakes, small curls and long ribbons with a loose tail."""
    m = tex("oak_wood_planks", size=0.5, tint=(1.75, 1.50, 1.18), sat=0.80, gamma=0.85, rough=(0.8, 0.2), name="hobelspan", px=256)
    spots = [(0.9, 1.05, 0.42), (-0.6, -1.0, 0.30), (-1.55, 0.35, 0.25), (1.6, 0.2, 0.25), (0.1, -1.05, 0.40), (-0.3, 0.95, 0.40)]
    vs, fs, uvs = [], [], []
    g = r.rng
    for i in range(n):
        cx, cz, sp = spots[i % len(spots)] if i % 9 else (g.uniform(-2, 2), g.uniform(-1, 2), 0.4)
        x, z = g.gauss(cx, sp), g.gauss(cz, sp)
        if not (X0 + 0.1 < x < X1 - 0.1 and Z0 + 0.1 < z < 2.2):
            continue
        yaw = g.uniform(0, 6.28)
        c, s = math.cos(yaw), math.sin(yaw)
        if i % 5 < 3:                                   # flat flake
            a, b = g.uniform(0.002, 0.009), g.uniform(0.001, 0.0035)
            q = [(-a, 0.0010, -b), (-a * 0.7, 0.0010, b), (a, 0.0022, b * 0.8), (a * 0.8, 0.0020, -b)]
            k = len(vs)
            vs += [(x + p[0] * c + p[2] * s, Y0 + p[1], z - p[0] * s + p[2] * c) for p in q]
            fs.append((k, k + 1, k + 2, k + 3))
            uvs += [(0, 0), (0.02, 0), (0.02, 0.05), (0, 0.05)]
            continue
        big = i % 5 == 4 and i % 3
        w = g.uniform(0.005, 0.012) if big else g.uniform(0.002, 0.005)                  # half width of the ribbon
        rad = g.uniform(0.008, 0.017) if big else g.uniform(0.004, 0.008)
        tail, turns, shrink = g.uniform(0.3, 2.6) * rad, g.uniform(0.55, 1.9), g.uniform(0.55, 0.78)
        drift, flat = g.uniform(-1.3, 1.3) * w, g.uniform(0.72, 1.0)
        path = [(-tail, 0.0008 + 0.15 * rad * g.random()), (-tail * 0.5, 0.0006)] if tail > rad * 0.6 else []
        seg = max(6, int(11 * turns))
        px, py = 0.0, 0.0008
        path.append((px, py))
        for j in range(1, seg + 1):                     # rolls up from the floor, tighter and tighter
            t = j / seg * turns
            step = 6.283 * rad * shrink ** t * turns / seg
            ang = 6.283 * (t - 0.5 * turns / seg)
            px, py = px + step * math.cos(ang), max(0.0008, py + step * math.sin(ang) * flat)
            path.append((px, py))
        length = 0.0
        for j, (u, h) in enumerate(path):
            f = j / (len(path) - 1)
            ww = w * (1 - 0.55 * (f > 0.99) - 0.35 * (f == 0)) * g.uniform(0.92, 1.05)
            if j:
                length += math.dist(path[j - 1], (u, h))
            for e in (-1, 1):
                d = e * ww + drift * f * turns
                vs.append((x + u * c + d * s, Y0 + h, z - u * s + d * c))
            if j:
                k = len(vs) - 4
                fs.append((k, k + 1, k + 3, k + 2))
                l0, l1 = l_prev, length
                uvs += [(l0, 0), (l0, 2 * w), (l1, 2 * w), (l1, 0)]
            l_prev = length
    return r.mesh("spaene", vs, fs, m, uvs, "on:boden", True, sharp=180)


def offcuts(r):
    """Timber leaning against walls."""
    kinds = [tex("oak_wood_planks", size=1.2, tint=(0.62, 0.50, 0.38), sat=0.8, name="leiste_hell", px=512), dark_oak(),
             tex("weathered_brown_planks", size=1.8, sat=0.75, tint=(1.05, 0.95, 0.82), name="werkzeugbrett", px=1024)]
    def lean(x, z, wall, items, along):
        p = 0.0
        for i, (w, t, h, tilt) in enumerate(items):
            m = kinds[(i * 2 + int(p * 10)) % 3]
            if wall == "r":           # leaning against the right wall
                b = h * math.sin(math.radians(tilt)) + 0.02 + t
                r.box(f"latte_r{i}{x:.1f}", (x - b - t, Y0 + 0.002, z + p), (x - b, Y0 + h, z + p + w), m, "y", 0.002, "props", pitch=-tilt, pivot=(x - b, Y0 + 0.002, z))
            else:                     # leaning against the back or front wall
                sg = 1 if wall == "h" else -1
                b = h * math.sin(math.radians(tilt)) + 0.02 + t
                r.box(f"latte_{wall}{i}{x:.1f}", (x + p, Y0 + 0.002, z + sg * b), (x + p + w, Y0 + h, z + sg * (b + t)), m, "y", 0.002, "props", roll=-tilt * sg, pivot=(x, Y0 + 0.002, z + sg * b))
            p += w + r.rng.uniform(0.004, 0.03)
    lean(X1 - 0.02, 1.62, "r", [(0.09, 0.022, 1.9, 7), (0.05, 0.03, 1.55, 9), (0.12, 0.018, 1.7, 8), (0.04, 0.04, 2.1, 6)], "z")


def floor_props(r):
    # under the big table
    y = -0.5915
    r.ph("wooden_crate_02", (-0.42, y, -0.02), yaw=88, name="kiste_tisch")
    r.ph("metal_tool_chest", (0.46, y, -0.10), yaw=-5, scale=0.75)
    r.ph("wooden_bucket_01", (0.88, y, 0.20), yaw=70, scale=0.65)
    # corner by the back window: bucket with plans, broom
    b = r.ph("wooden_bucket_01", (-2.62, Y0, Z0 + 0.34), yaw=15, scale=1.0)
    paper_rolls(r, b["box"][0] / 2 + b["box"][3] / 2, Y0 + 0.05, Z0 + 0.34, 8, 0.075, 0.78)
    r.ph("wooden_broom", (X0 + 0.022, Y0, -1.52), yaw=90, roll=-8, align=("min", "min", "c"))
    # around the room
    r.ph("old_tyre", (-2.86, Y0 + 0.002, 0.66), turn=(0, 90, 0), yaw=10)
    r.ph("metal_trash_can", (2.62, Y0, 1.92), pick=[0, 1, 2], yaw=20, scale=0.75)
    paper_rolls(r, 2.62, Y0 + 0.12, 1.92, 5, 0.10, 0.78)
    r.ph("watering_can_metal_01", (-2.52, Y0, 0.62), yaw=200)
    r.ph("garden_gloves_01", (1.62, 0.2, 1.12), yaw=40, drop=True)
    shavings(r)
    offcuts(r)


def entrance(r):
    """Front wall behind the camera: door, coat, cabinet. Seen from the side cameras and in reflections."""
    wood = tex("rough_pine_door", size=2.0, name="tuerholz", px=1024)
    dark = dark_oak()
    x0, x1, y1, z = 0.35, 1.30, 1.18, Z1
    r.box("tuer", (x0, Y0 + 0.005, z - 0.045), (x1, y1, z - 0.004), wood, "y", 0.004, uv=(0.02, 0.03))
    for n, lo, hi, g in (("l", (x0 - 0.10, Y0, z - 0.07), (x0, y1 + 0.10, z - 0.002), "y"), ("r", (x1, Y0, z - 0.07), (x1 + 0.10, y1 + 0.10, z - 0.002), "y"), ("o", (x0, y1, z - 0.07), (x1, y1 + 0.10, z - 0.002), "x")):
        r.box(f"zarge_t{n}", lo, hi, dark, g, 0.006)
    brass = plain("messing_alt", (0.50, 0.36, 0.17), 0.45, 1.0)
    r.lathe("knauf", [(0.0, 0), (0.026, 0.002), (0.026, 0.006), (0.010, 0.010), (0.010, 0.035), (0.027, 0.045), (0.030, 0.058), (0.022, 0.070), (0, 0.073)], brass, (x0 + 0.09, 0.10, z - 0.045), roll=-90, n=24)
    r.ph("vintage_cabinet_01", (-1.35, Y0, Z1 - 0.36), yaw=180)
    r.ph("rubber_boots", (0.02, Y0, Z1 - 0.17), yaw=172, pick=[2, 3])


def light(r):
    r.sky("garden_nook", strength=8.0, rotation=60, clamp=10)
    r.sun((0.77, -0.47, 0.64), color=(1.0, 0.83, 0.60), strength=7.5, angular_radius=0.4)
    a, b = WIN_BACK, WIN_LEFT
    r.backdrop("aussicht_h", ((a[0] + a[2]) / 2 - 0.6, 1.2, Z0 - 2.6), 0, 6.0, 3.6, gain=0.32)
    r.backdrop("aussicht_l", (X0 - 2.6, 1.2, (b[0] + b[2]) / 2), 90, 6.0, 3.6, gain=0.32)
    # daylight from behind the camera: stands for the roof light above the entrance, outside every camera view
    r.area("Dachfenster", (0.3, Y1 - 0.25, 1.9), (-0.05, -1, -0.45), 2.6, 1.1, (0.92, 0.96, 1.0), 80)


def build(r):
    r.lightmaps = {"arch": {"size": 2048}, "tisch": {"size": 1024}, "props": {"size": 2048}, "rand": {"size": 2048}}
    r.cfg.update({
        "exposure": 1.3,
        "parallaxBox": {"min": [X0, Y0, Z0], "max": [X1, Y1, Z1]},
        "godrays": {"density": 0.6, "color": [1.0, 0.88, 0.70]},
        "dust": {"count": 500, "min": [-2.6, -0.5, -1.7], "max": [1.8, 1.6, 1.6], "color": [1.0, 0.9, 0.72]},
        "grade": {"temperature": 0.02, "contrast": 1.03, "saturation": 0.98, "lift": [0.0, 0.0, 0.004], "vignette": 0.25},
        "cameraBounds": {"min": [-2.4, 0.05, -0.9], "max": [2.2, 1.6, 2.75]},
        "defaultCamera": {"target": [0, 0.1, 0], "azimuth": 12, "polar": 62, "distance": 2.3},
    })
    r.pics = werkstatt_bilder.make()
    shell(r)
    table(r)
    shelf, rack = furniture(r)
    tool_wall(r)
    bench_props(r)
    window_props(r)
    shelf_props(r, shelf, rack)
    floor_props(r)
    entrance(r)
    light(r)
    # two lightmaps for the props: back wall and table, and everything at the sides and behind the camera
    for o in r.scene.objects:
        if o.get("lm") == "props" and "box" in o:
            b = o["box"]
            if b[5] > 0.9 or b[0] > 2.2 or b[3] < -2.2:
                o["lm"] = "rand"


if __name__ == "__main__":
    env.main(build, "werkstatt")
