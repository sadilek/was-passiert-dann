"""
Dachboden: the attic above Adele Zwirbel's workshop, late afternoon. The roof is one with the room: knee walls, sloping
rafters, tiles seen from below. The sun comes low through the dormer and two skylights on the far side of the table.
Run from the repository root:

  pipeline/.venv/bin/python pipeline/envs/dachboden.py preview --cam default,links,rechts
  tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/dachboden.py bake --quality final
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bausteine as bs
import dachboden_bilder
from lib import env
from lib.env_mat import Layers, plain, tex
from mathutils import Vector

X0, X1, Y0 = -3.5, 3.5, -0.9
ZB, ZF, KY = -2.35, 4.25, 0.15                  # knee walls at the back and front, their height
ZR, YR = (ZB + ZF) / 2, KY + (ZF - ZB) / 2      # ridge, 45° on both sides
R2 = math.sqrt(2)
SLOPE = (ZF - ZB) / 2 * R2
RAFTERS = [-3.06 + 0.68 * k for k in range(10)]
DORMER = (1.07, 2.33, 1.45)                     # x0, x1, height of its ceiling
SKYLIGHTS = [(-0.29, 0.29, 0.98, 1.68), (0.39, 0.97, 0.98, 1.68)]     # x0, x1, s0, s1 (s = metres up the back slope)
SLITS = [(-1.62, 1.30, 0.13, 0.022), (-1.23, 1.95, 0.024, 0.10), (-2.70, 1.10, 0.16, 0.02), (0.60, 2.35, 0.09, 0.022), (-0.62, 2.62, 0.022, 0.09)]
FRONT_LIGHTS = [(-1.60, -1.06, 1.3, 2.1), (1.10, 1.64, 1.3, 2.1)]
C45 = 1 / R2


def back(x, s, d=0.0):
    """Point under the back slope: s metres up from the knee wall, d metres below the tiles."""
    return (x, KY + s * C45 - d * C45, ZB + s * C45 + d * C45)


def slope_box(r, name, x, s, d, mat, grain, side=1, bevel=0.006, lm="arch", **k):
    """Box in roof coordinates: x, s, d = (from, to). side = 1 back slope, −1 front slope."""
    c = back(sum(x) / 2, sum(s) / 2, sum(d) / 2)
    if side < 0:
        c = (c[0], c[1], ZF - (c[2] - ZB))
    h = Vector(((x[1] - x[0]) / 2, (d[1] - d[0]) / 2, (s[1] - s[0]) / 2))
    c = Vector(c)
    return r.box(name, c - h, c + h, mat, {"x": "x", "s": "z", "d": "y"}[grain], bevel, lm, roll=-45 * side, **k)


# ---------------------------------------------------------------- materials

def floor_material(w, h):
    """Wide pine boards under years of dust. The dust tells who has been here."""
    L = Layers("boden")
    lay, gap, bump = L.boards("rough_wood", 0.235, length=3.1, size=1.25, grain="v", tone=0.55, sat=1.0, val=1.30, tint=(1.0, 0.82, 0.62), rough=(0.7, 0.25), gap=0.006, depth=0.008)
    worn = L.scan("raw_wooden_floor_01", size=2.0, sat=0.85, val=0.85, tint=(1.0, 0.86, 0.68))
    lay = L.blend(lay, worn, L.mul(L.ramp(L.noise(0.7, 7, 0.65), 0.46, 0.64), 0.55))
    edge = bs.edge_distance(L, w, h)
    lay = L.tint(lay, (0.50, 0.43, 0.36), L.ramp(edge, 0.9, 0.0))
    lay = L.tint(lay, (0.40, 0.32, 0.25), L.mul(L.ramp(L.noise(0.4, 5, 0.6, offset=(3, 8)), 0.60, 0.74), 0.6))
    trace, _ = bs.picture(L, BILDER / "staub.png", 0, 0, w, h, data=True)
    fluff = L.add(L.mul(L.noise(0.5, 6, 0.6, offset=(1, 2)), 0.75), L.mul(L.noise(0.018, 4, 0.7), 0.25))
    dust = L.mul(L.ramp(L.add(fluff, L.mul(L.ramp(edge, 1.4, 0.0), 0.22)), 0.36, 0.72), 0.74)
    dust = L.mul(dust, L.inv(L.mul(trace, 0.90)))
    dust = L.mul(dust, L.inv(L.mul(gap, 0.8)))
    lay["color"] = L.mix(lay["color"], (0.40, 0.335, 0.265), dust)
    lay["rough"] = L.max(lay["rough"], L.mul(dust, 1.0))
    return L.out(lay, bump=bump, bump_height=0.005)


def tiles_material(name, w, h, seed=0.0):
    """Clay tiles from below: no weather, no moss, dust and soot instead, light mortar smeared along the joints."""
    L = Layers(name)
    u, v = L.xy()
    clay = L.scan("clay_roof_tiles_03", size=2.6, sat=0.72, val=0.95, tint=(1.0, 0.80, 0.66), offset=(seed, 0.0))
    lay = L.tint(clay, (0.55, 0.46, 0.40), L.ramp(L.noise(0.8, 6, 0.6, offset=(seed, 1)), 0.38, 0.68))
    row = L.math("FRACT", L.math("DIVIDE", v, 0.325))
    mortar = L.mul(L.ramp(row, 0.10, 0.0), L.ramp(L.noise(0.11, 6, 0.7, offset=(seed, 5)), 0.44, 0.60))
    lay["color"] = L.mix(lay["color"], (0.40, 0.36, 0.31), L.mul(mortar, 0.8))
    lay = L.tint(lay, (0.45, 0.40, 0.36), L.ramp(v, h - 1.4, h))
    lay["rough"] = L.max(lay["rough"], 0.85)
    return L.out(lay)


def brick_material(name, w, h):
    """Gable: bare bricks with the remains of an old whitewash, soot around the chimney."""
    L = Layers(name)
    u, v = L.xy()
    brick = L.scan("red_brick_03", size=1.0, sat=0.92, val=1.35, tint=(1.0, 0.84, 0.70))
    white = L.scan("rough_plaster_brick_04", size=2.0, tint=(1.0, 0.92, 0.80), val=1.6, sat=0.8)
    n = L.noise(0.85, 7, 0.66, offset=(4, 2))
    lay = L.blend(brick, white, L.mul(L.ramp(L.add(n, L.mul(L.ramp(v, 0.2, 2.2), 0.05)), 0.535, 0.60), 0.85))
    lay = L.blend(lay, brick, L.mul(L.ramp(L.noise(0.05, 5, 0.7), 0.48, 0.60), 0.55))
    lay = L.tint(lay, (0.46, 0.38, 0.31), L.mul(L.max(L.ramp(v, 0.9, 0.0), L.ramp(L.noise(0.5, 5, 0.6, stretch=(0.4, 2.5)), 0.52, 0.75)), 0.65))
    return L.out(lay)


def board_wall(name, w, h):
    """Opposite gable: upright boards, silver-brown, with light grey stripes where shelves used to be."""
    L = Layers(name)
    lay, gap, bump = L.boards("rough_wood", 0.19, along="v", size=1.15, grain="v", tone=0.60, sat=1.0, val=1.45, tint=(1.0, 0.80, 0.60), gap=0.007, depth=0.007, seed=5.0)
    lay = L.tint(lay, (0.48, 0.40, 0.33), L.ramp(L.noise(0.9, 5, 0.6, stretch=(0.5, 2.0)), 0.42, 0.72))
    u, v = L.xy()
    lay = L.tint(lay, (0.55, 0.47, 0.40), L.ramp(v, 0.7, 0.0))
    return L.out(lay, bump=bump, bump_height=0.006)


def knee_material(name, w, h, seed=0.0):
    L = Layers(name)
    u, v = L.xy()
    plaster = L.scan("rough_plaster_brick_04", size=2.0, tint=(1.0, 0.87, 0.70), val=1.55, offset=(seed, 0.4))
    brick = L.scan("red_brick_03", size=1.0, sat=0.9, val=1.25, tint=(1.0, 0.82, 0.68))
    lay = L.blend(plaster, brick, L.ramp(L.noise(0.6, 8, 0.62, offset=(seed, 3)), 0.57, 0.61))
    lay = L.tint(lay, (0.46, 0.39, 0.32), L.mul(L.add(L.ramp(v, 0.8, 0.0), L.ramp(L.noise(0.4, 5), 0.5, 0.75)), 0.6))
    return L.out(lay)


def table_material():
    """
    Refectory table, later a sewing table: broad oak planks with bread-board ends, greyed and waxed, a brass tape measure let
    into the front edge. Cooler and calmer than walnut and brass, so that the parts stand out.
    """
    L = Layers("platte")
    u, v = L.xy()
    kw = dict(size=0.95, res="4k", grain="v", sat=0.82, val=0.74, tint=(1.0, 0.86, 0.66), rough=(0.7, 0.26), gap=0.0018, depth=0.005)
    lay, gap, bump = L.boards("white_oak_veneer", 0.28, along="u", tone=0.26, seed=3.0, **kw)
    end, gap2, bump2 = L.boards("white_oak_veneer", 0.141, along="v", tone=0.10, seed=11.0, **{**kw, "gap": 0.0001, "depth": 0.0002})
    rim = L.math("MINIMUM", u, L.sub(2.6, u))
    is_end = L.math("LESS_THAN", rim, 0.14)
    lay = L.blend(lay, end, is_end)
    joint = L.ramp(L.math("ABSOLUTE", L.sub(rim, 0.14)), 0.0030, 0.0012)
    lay["color"] = L.mix(lay["color"], (0.03, 0.02, 0.014), joint)
    bump = L.add(L.mul(bump, L.inv(is_end)), L.mul(1.0, is_end))
    bump = L.mul(bump, L.ramp(L.math("ABSOLUTE", L.sub(rim, 0.14)), 0.0, 0.004))
    # pegs through the bread-board ends
    peg = 0.0
    for k in range(5):
        for x in (0.07, 2.53):
            peg = L.max(peg, L.ramp(bs.dist(L, x, 0.14 + 0.28 * k), 0.0095, 0.0085))
    lay = L.tint(lay, (0.62, 0.52, 0.42), peg)
    # wax and dirt in the pores, darker rim, pale working area in the middle
    lay = L.tint(lay, (0.58, 0.48, 0.38), L.mul(L.ramp(L.noise(0.012, 5, 0.7, stretch=(9, 1)), 0.50, 0.68), 0.7))
    edge = bs.edge_distance(L, 2.6, 1.4)
    lay = L.tint(lay, (0.52, 0.43, 0.35), L.mul(L.ramp(L.add(edge, L.mul(L.noise(0.2, 5), 0.16)), 0.26, 0.05), 0.85))
    lay = L.tint(lay, (0.74, 0.66, 0.58), L.mul(L.ramp(L.noise(0.45, 6, 0.65, stretch=(2.0, 1), offset=(7, 1)), 0.48, 0.70), 0.75))
    lay["color"] = L.mix(lay["color"], (1.16, 1.13, 1.08), L.mul(L.ramp(L.noise(0.7, 4, 0.55, offset=(1, 4)), 0.42, 0.66), 0.8), "MULTIPLY")
    lay = bs.scratches(L, lay, (0.46, 0.38, 0.29), 0.32)
    lay = L.tint(lay, (0.40, 0.32, 0.25), L.mul(L.max(bs.ring(L, 0.36, 1.18, 0.043), bs.ring(L, 2.24, 0.24, 0.038)), 0.6))
    # tracing wheel: dotted curves of patterns copied through the paper
    for cu, cv, rad, w0 in ((0.9, -0.2, 0.62, 0.0), (1.9, 1.75, 0.70, 0.0), (0.2, 0.7, 0.45, 0.0)):
        d = bs.dist(L, cu, cv)
        ang = L.math("ARCTAN2", L.sub(v, cv), L.sub(u, cu))
        dots = L.ramp(L.math("ABSOLUTE", L.sub(L.math("FRACT", L.mul(ang, rad / 0.006)), 0.5)), 0.22, 0.12)
        lay = L.tint(lay, (0.35, 0.28, 0.22), L.mul(L.mul(L.ramp(L.math("ABSOLUTE", L.sub(d, rad)), 0.0016, 0.0006), dots), 0.55))
    col, a = bs.picture(L, BILDER / "massband.png", 0.06, 0.018, 2.48, 0.032)
    lay["color"] = L.mix(lay["color"], col, L.mul(a, 0.92))
    lay["rough"] = L.add(L.mul(lay["rough"], L.inv(a)), L.mul(0.34, a))
    return L.out(lay, bump=bump, bump_height=0.0028)


# ------------------------------------------------------------- architecture

def mats():
    beam = tex("rough_wood", size=1.0, tint=(1.45, 1.05, 0.70), sat=1.0, gamma=1.0, name="balken", px=1024)
    beam["grain"] = "v"
    lath = tex("raw_wooden_floor_01", size=1.6, tint=(1.0, 0.76, 0.54), sat=0.85, name="latten", px=512)
    oak = tex("wood_table_worn", size=0.8, res="2k", tint=(1.05, 0.86, 0.70), sat=0.7, name="eiche_dunkel", px=1024)
    oak["grain"] = "v"
    clad = tex("rough_wood", size=1.1, tint=(1.6, 1.25, 0.90), sat=1.0, name="schalung", px=512)
    clad["grain"] = "v"
    brass = tex("rust_coarse_01", size=0.5, tint=(1.45, 1.10, 0.52), sat=0.35, contrast=0.5, metal=1.0, rough=(0.45, 0.14), name="messing", px=512)
    iron = tex("rusty_metal_02", size=0.8, tint=(0.25, 0.24, 0.24), sat=0.3, rough=(0.7, 0.2), metal=0.8, name="eisen", px=512)
    return {"beam": beam, "lath": lath, "oak": oak, "clad": clad, "brass": brass, "iron": iron, "nail": plain("nagel", (0.18, 0.17, 0.16), 0.5, 0.9)}


def shell(r, M):
    w, d = X1 - X0, ZF - ZB
    r.unique("boden", (X0, Y0, ZF), (1, 0, 0), (0, 0, -1), w, d, floor_material(w, d), px=4096, dens=1.2)
    kh = KY - Y0
    r.unique("drempel_h", (X0, Y0, ZB), (1, 0, 0), (0, 1, 0), w, kh, knee_material("d_h", w, kh, 1.0), px=4096, dens=1.2)
    r.unique("drempel_v", (X1, Y0, ZF), (-1, 0, 0), (0, 1, 0), w, kh, knee_material("d_v", w, kh, 6.0), px=2048, dens=0.6)
    # roof planes, with openings for the dormer, the skylights and a few slipped tiles
    s_d = (DORMER[2] - KY) * R2
    holes = [(DORMER[0] - X0, 0.0, DORMER[1] - X0, s_d)] + [(a - X0, c, b - X0, e) for a, b, c, e in SKYLIGHTS]
    holes += [(x - X0, s, x - X0 + a, s + b) for x, s, a, b in SLITS]
    n = (0, C45, C45)
    r.unique("dach_h", (X0, KY, ZB), (1, 0, 0), n, w, SLOPE, tiles_material("z_h", w, SLOPE, 0.0), holes=holes, px=4096, dens=0.9)
    fholes = [(X1 - b, c, X1 - a, e) for a, b, c, e in FRONT_LIGHTS]
    r.unique("dach_v", (X1, KY, ZF), (-1, 0, 0), (0, C45, -C45), w, SLOPE, tiles_material("z_v", w, SLOPE, 0.37), holes=fholes, px=2048, dens=0.6)
    top = YR - Y0
    poly = [(0, 0), (d, 0), (d, kh), (d / 2, top), (0, kh)]
    bs.unique_poly(r, "giebel_l", (X0, Y0, ZF), (0, 0, -1), (0, 1, 0), poly, d, top, brick_material("g_l", d, top), px=4096, dens=1.1)
    bs.unique_poly(r, "giebel_r", (X1, Y0, ZB), (0, 0, 1), (0, 1, 0), poly, d, top, board_wall("g_r", d, top), px=4096, dens=1.0)
    # light-tight shell, never seen
    dark = plain("aussen", (0.25, 0.22, 0.2), 0.9)
    bs.slab(r, "huelle_dach_h", (X0 - 0.05, KY - 0.035, ZB - 0.035), (1, 0, 0), n, w + 0.1, SLOPE + 0.1, dark,
            [(a + 0.05, b + 0.05 if b else 0, c + 0.05, e + 0.05) for a, b, c, e in holes], lift=0.012)
    bs.slab(r, "huelle_dach_v", (X1 + 0.05, KY - 0.035, ZF + 0.035), (-1, 0, 0), (0, C45, -C45), w + 0.1, SLOPE + 0.1, dark,
            [(a + 0.05, b + 0.05, c + 0.05, e + 0.05) for a, b, c, e in fholes], lift=0.012)
    t = 0.3
    for q, lo, hi in (("u", (X0 - t, Y0 - t, ZB - t), (X1 + t, Y0 - 0.012, ZF + t)), ("l", (X0 - t, Y0 - 0.1, ZB - 0.02), (X0 - 0.012, YR + 0.2, ZF + 0.02)),
                      ("r", (X1 + 0.012, Y0 - 0.1, ZB - 0.02), (X1 + t, YR + 0.2, ZF + 0.02)), ("v", (X0 - t, Y0, ZF + 0.012), (X1 + t, KY + 0.02, ZF + t)),
                      ("h", (X0 - t, Y0, ZB - t), (X1 + t, KY - 0.012, ZB - 0.012))):
        if q in "lr":                                          # gables: only below the roof, or they would shade it
            x0, x1 = lo[0], hi[0]
            pts = [(ZF + 0.02, Y0 - 0.1), (ZB - 0.02, Y0 - 0.1), (ZB - 0.02, KY), (ZR, YR), (ZF + 0.02, KY)]
            vs = [(x, y, z) for x in (x0, x1) for z, y in pts]
            o = r.mesh(f"huelle_{q}", vs, [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)], dark, None, None)
            o["nobake"], o["cast"] = 1, 1
        else:
            bs.shell_box(r, f"huelle_{q}", lo, hi, dark)
    carpentry(r, M, s_d)
    dormer(r, M, s_d)
    skylights(r, M)


def carpentry(r, M, s_d):
    """Rafters, battens, purlins, posts with braces, collar beams."""
    beam, lath = M["beam"], M["lath"]
    dep = (0.030, 0.165)
    for i, x in enumerate(RAFTERS):
        cut = DORMER[0] < x < DORMER[1]
        if cut:
            slope_box(r, f"sparren_h{i}", (x - 0.05, x + 0.05), (s_d + 0.15, SLOPE + 0.08), dep, beam, "s", wobble=0.003)
        else:
            slope_box(r, f"sparren_h{i}", (x - 0.05, x + 0.05), (-0.02, SLOPE + 0.08), dep, beam, "s", wobble=0.003)
        slope_box(r, f"sparren_v{i}", (x - 0.05, x + 0.05), (-0.02, SLOPE + 0.08), dep, beam, "s", -1, wobble=0.003)
    slope_box(r, "wechsel", (RAFTERS[6] + 0.05, RAFTERS[8] - 0.05), (s_d + 0.01, s_d + 0.13), dep, beam, "x")
    # battens carry the tiles, one per row
    k = 0
    while 0.325 * k + 0.05 < SLOPE:
        s = 0.325 * k + 0.02
        spans = [(X0, X1)]
        for a, b, c, e in [(DORMER[0] - 0.05, DORMER[1] + 0.05, -1, s_d)] + [(a - 0.03, b + 0.03, c - 0.03, e + 0.03) for a, b, c, e in SKYLIGHTS]:
            if c < s + 0.045 and s < e:
                spans = [q for p, z in spans for q in ((p, min(z, a)), (max(p, b), z)) if q[1] - q[0] > 0.02]
        for j, (p, z) in enumerate(spans):
            slope_box(r, f"latte_h{k}{j}", (p, z), (s, s + 0.045), (0.003, 0.030), lath, "x", bevel=0.002)
        spans = [(X0, X1)]
        for a, b, c, e in FRONT_LIGHTS:
            if c - 0.03 < s + 0.045 and s < e + 0.03:
                spans = [q for p, z in spans for q in ((p, min(z, a - 0.03)), (max(p, b + 0.03), z)) if q[1] - q[0] > 0.02]
        for j, (p, z) in enumerate(spans):
            slope_box(r, f"latte_v{k}{j}", (p, z), (s, s + 0.045), (0.003, 0.030), lath, "x", -1, bevel=0.002)
        k += 1
    # wall plates, purlins, ridge, collars
    r.box("schwelle_h", (X0, KY - 0.006, ZB - 0.02), (DORMER[0] - 0.022, KY + 0.10, ZB + 0.12), beam, "x", 0.01, wobble=0.002)
    r.box("schwelle_h2", (DORMER[1] + 0.022, KY - 0.006, ZB - 0.02), (X1, KY + 0.10, ZB + 0.12), beam, "x", 0.01, wobble=0.002)
    r.box("schwelle_v", (X0, KY - 0.005, ZF - 0.12), (X1, KY + 0.10, ZF + 0.02), beam, "x", 0.01, wobble=0.002)
    zp = -0.36
    yp = KY + (zp - ZB) - 0.165 * R2                             # underside of the rafters
    for side, z in ((1, zp), (-1, ZF + ZB - zp)):
        r.box(f"pfette{side}", (X0, yp - 0.17, z - 0.075), (X1, yp + 0.05, z + 0.075), beam, "x", 0.012, wobble=0.004)
        for x in (-2.97, 2.97):
            r.box(f"stiel{side}{x}", (x - 0.075, Y0, z - 0.075), (x + 0.075, yp - 0.17, z + 0.075), beam, "y", 0.012, wobble=0.004)
            s = 1 if x < 0 else -1
            c = Vector((x + s * 0.38, yp - 0.17 - 0.38, z))
            h = Vector((0.56, 0.05, 0.045))
            r.box(f"kopfband{side}{x}", c - h, c + h, beam, "x", 0.008, pitch=45 * s)
    r.box("first", (X0, YR - 0.36, ZR - 0.05), (X1, YR - 0.18, ZR + 0.05), beam, "x", 0.01)
    yk = 2.12
    z = yk - KY + ZB
    for i, x in enumerate(RAFTERS):
        if i % 2 == 0:
            r.box(f"kehlbalken{i}", (x + 0.052, yk, z), (x + 0.112, yk + 0.16, ZF + ZB - z), beam, "z", 0.008, wobble=0.003)


def dormer(r, M, s_d):
    """Gaube over the back knee wall: the brightest spot of the room, a ship sails in it."""
    x0, x1, y1 = DORMER
    clad, beam = M["clad"], M["beam"]
    zt = ZB + (y1 - KY)
    n = 8
    for side, x in ((1, x0), (-1, x1)):                        # boarded cheeks: horizontal boards cut along the slope
        for k in range(n):
            ya, yb = KY + (y1 - KY) * k / n, KY + (y1 - KY) * (k + 1) / n - 0.0025
            za, zb_ = ZB + ya - KY + 0.10, ZB + yb - KY + 0.10
            q = [(ZB, ya), (za, ya), (zb_, yb), (ZB, yb)]
            t = 0.02
            vs = [(x + dx * -side, y, z) for dx in (0, t) for z, y in q]
            fs = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            if side > 0:
                fs = [f[::-1] for f in fs]
            size, o = clad["size"], (0.31 * k, 0.17 * k)
            uvs = [((vs[i][1] / size + o[0]), vs[i][2] / size + o[1]) for f in fs for i in f]
            r.mesh(f"wange{side}{k}", vs, fs, clad, uvs)
        o = r.mesh(f"huelle_wange{side}", [(x - side * 0.024, y, z) for z, y in ((ZB - 0.25, KY - 0.02), (ZB, KY - 0.02), (zt + 0.04, y1 + 0.03), (ZB - 0.25, y1 + 0.03))],
                   [(0, 1, 2, 3)], plain("aussen", (0.25, 0.22, 0.2), 0.9), None, None)
        o["nobake"], o["cast"] = 1, 1
    for k in range(6):
        a = x0 + (x1 - x0) * k / 6
        r.box(f"gaubendecke{k}", (a + 0.001, y1, ZB - 0.02), (a + (x1 - x0) / 6 - 0.001, y1 + 0.02, zt + 0.10), clad, "z", 0.002)
    bs.shell_box(r, "huelle_gaube", (x0 - 0.05, y1 + 0.021, ZB - 0.25), (x1 + 0.05, y1 + 0.05, zt + 0.02), plain("aussen", (0.25, 0.22, 0.2), 0.9))
    for x in (x0, x1):
        r.box(f"gaubenpfosten{x}", (x - 0.05, KY, ZB - 0.01), (x + 0.05, y1, ZB + 0.09), beam, "y", 0.008)
    r.box("gaubensturz", (x0 + 0.05, y1 - 0.09, ZB - 0.01), (x1 - 0.05, y1 - 0.001, ZB + 0.08), beam, "x", 0.008)
    paint = tex("oak_veneer_03", size=0.8, tint=(0.66, 0.66, 0.52), sat=0.5, contrast=1.9, rough=(0.7, 0.2), name="fensterlack_d", px=512)
    paint["grain"] = "v"
    reveal = tex("rough_plaster_brick_04", size=2.0, tint=(1.0, 0.87, 0.70), name="putz_gaube", px=512)
    bs.window(r, "gaubenfenster", (x0 + 0.05, KY, ZB), x1 - x0 - 0.1, y1 - KY - 0.09, 0, 2, 3, paint, depth=0.20, reveal=reveal, brass=M["brass"], sill_depth=0.10, bar=0.012)


def skylights(r, M):
    """Cast-iron roof lights, dusty panes. The ones in the front slope are behind the camera and give the cool fill."""
    iron, lath = M["iron"], M["lath"]
    pane = plain("dachglas", (0.72, 0.76, 0.70), 0.25, alpha=0.16)
    for side, lst in ((1, SKYLIGHTS), (-1, FRONT_LIGHTS)):
        for i, (a, b, c, e) in enumerate(lst):
            n = f"luke{side}{i}"
            for q, x, s in (("l", (a - 0.028, a), (c - 0.028, e + 0.028)), ("r", (b, b + 0.028), (c - 0.028, e + 0.028)), ("u", (a, b), (c - 0.028, c)), ("o", (a, b), (e, e + 0.028))):
                slope_box(r, f"{n}{q}", x, s, (-0.10, 0.034) if q in "lr" else (-0.099, 0.0325), lath if q in "lr" else lath, "s" if q in "lr" else "x", side, bevel=0.003)
                r.scene.objects[f"{n}{q}"]["dens"] = 0.7
            f = 0.022
            for q, x, s in (("L", (a + 0.001, a + f), (c + 0.001, e - 0.001)), ("R", (b - f, b - 0.001), (c + 0.001, e - 0.001)), ("U", (a + f, b - f), (c + 0.001, c + f)), ("O", (a + f, b - f), (e - f, e - 0.001)), ("M", ((a + b) / 2 - 0.009, (a + b) / 2 + 0.009), (c + f, e - f))):
                slope_box(r, f"{n}{q}", x, s, (-0.075, -0.045), iron, "s" if q in "LRM" else "x", side, bevel=0.003)
            if (side, i) != (1, 1):
                g = slope_box(r, f"{n}g", (a + f, b - f), (c + f, e - f), (-0.062, -0.058), pane, "x", side, bevel=0)
                r.glass(g)
            else:                                               # left pane of the second light is missing, a rag never made it up there
                g = slope_box(r, f"{n}g", ((a + b) / 2, b - f), (c + f, e - f), (-0.062, -0.058), pane, "x", side, bevel=0)
                r.glass(g)
            # stay bar with holes
            p = lambda s, d, x=(a + b) / 2: tuple(back(x, s, d)) if side > 0 else (x, back(x, s, d)[1], ZF - (back(x, s, d)[2] - ZB))
            r.tube(f"{n}s", [p(c + 0.03, -0.045), p(c + 0.04, 0.06), p(c + 0.10, 0.12)], 0.005, iron)
            q = back((a + b) / 2, (c + e) / 2, -0.14)
            nrm = (0, -C45, C45 * side)
            r.portal(q if side > 0 else (q[0], q[1], ZF - (q[2] - ZB)), nrm, b - a, e - c)
    x0, x1, y1 = DORMER


def table(r, M):
    """Refectory table: turned legs, H stretcher, deep apron. Top 2.6 × 1.4 × 0.06 m."""
    r.unique("platte", (-1.3, 0, 0.7), (1, 0, 0), (0, 0, -1), 2.6, 1.4, table_material(), lm="tisch", px=4096)
    side = tex("white_oak_veneer", size=0.9, res="2k", tint=(0.62, 0.50, 0.37), sat=0.62, rough=(0.8, 0.2), name="tisch_kante", px=1024)
    side["grain"] = "v"
    oak = M["oak"]
    for k in range(5):
        z1 = 0.7 - 0.28 * k
        r.box(f"bohle{k}", (-1.159, -0.06, z1 - 0.2795), (1.159, -0.0006, z1 - 0.0005), side, "x", 0.004, "tisch")
    for sx in (-1, 1):
        r.box(f"hirn{sx}", (sx * 1.161, -0.06, -0.6995), (sx * 1.2995, -0.0006, 0.6995), side, "z", 0.004, "tisch")
    prof = [(0.058, -0.72), (0.060, -0.70), (0.050, -0.685), (0.046, -0.672), (0.062, -0.655), (0.066, -0.62), (0.060, -0.56), (0.048, -0.50), (0.040, -0.44), (0.037, -0.40), (0.044, -0.385), (0.052, -0.375), (0.052, -0.362),
            (0.042, -0.350), (0.036, -0.340), (0.046, -0.315), (0.062, -0.285), (0.065, -0.262), (0.058, -0.245)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 1.10, sz * 0.52
            r.box(f"bein_o{sx}{sz}", (x - 0.062, -0.245, z - 0.062), (x + 0.062, -0.061, z + 0.062), oak, "y", 0.006, "tisch")
            r.lathe(f"bein{sx}{sz}", prof, oak, (x, 0, z), n=28, lm="tisch")
            r.box(f"bein_u{sx}{sz}", (x - 0.062, -0.84, z - 0.062), (x + 0.062, -0.72, z + 0.062), oak, "y", 0.006, "tisch")
            r.lathe(f"fuss{sx}{sz}", [(0, -0.9), (0.040, -0.9), (0.052, -0.885), (0.055, -0.868), (0.046, -0.845), (0.040, -0.839)], oak, (x, 0, z), n=24, lm="tisch")
        r.box(f"steg_q{sx}", (sx * 1.10 - 0.035, -0.815, -0.458), (sx * 1.10 + 0.035, -0.735, 0.458), oak, "z", 0.006, "tisch")
        r.box(f"zarge_q{sx}", (sx * 1.10 - 0.015, -0.205, -0.458), (sx * 1.10 + 0.015, -0.061, 0.458), oak, "z", 0.004, "tisch")
    r.box("steg", (-1.065, -0.81, -0.04), (1.065, -0.74, 0.04), oak, "x", 0.006, "tisch")
    for sz in (-1, 1):
        r.box(f"zarge{sz}", (-1.038, -0.205, sz * 0.52 - 0.015), (1.038, -0.061, sz * 0.52 + 0.015), oak, "x", 0.004, "tisch")
    # two drawers for bobbins; one of them will not close, tape hangs out
    for i, x in enumerate((-0.45, 0.45)):
        out = 0.028 if i else 0.003
        r.box(f"schub{i}", (x - 0.24, -0.186, 0.525), (x + 0.24, -0.080, 0.538 + out), oak, "x", 0.004, "tisch")
        for dx in (-0.12, 0.12):
            r.lathe(f"knopf{i}{dx}", [(0.007, 0), (0.007, 0.010), (0.014, 0.016), (0.015, 0.023), (0.009, 0.029), (0, 0.030)], M["brass"], (x + dx, -0.133, 0.538 + out), roll=90, n=18, lm="tisch")


# -------------------------------------------------------------------- props

def linen(name="laken", tint=(1.75, 1.35, 0.92)):
    return tex("rough_linen", size=0.27, tint=tint, sat=0.12, rough=(1, 0.1), name=name, px=512)


def machine_no8(r, M):
    """Something under a sheet, on cart wheels. Wheels, a crank and a brass horn show. The label says to let it sleep."""
    x, z = -1.52, -1.62
    wood, brass, iron = M["oak"], M["brass"], M["iron"]
    r.box("nr8_wagen", (x - 0.52, -0.66, z - 0.27), (x + 0.52, -0.60, z + 0.27), wood, "x", 0.006, "props")
    for dx in (-0.36, 0.36):
        r.tube(f"nr8_achse{dx}", [(x + dx, -0.72, z - 0.36), (x + dx, -0.72, z + 0.36)], 0.016, iron, smooth_path=False)
        for dz in (-0.33, 0.33):
            r.gear(f"nr8_rad{dx}{dz}", 0.17, 28, iron if dx < 0 else brass, (x + dx, -0.72, z + dz), thick=0.022, spokes=6, phase=0.3)
        r.box(f"nr8_bock{dx}", (x + dx - 0.03, -0.735, z - 0.25), (x + dx + 0.03, -0.66, z + 0.25), wood, "z", 0.004, "props")
    body = [((x - 0.44, -0.60, z - 0.23), (x + 0.44, -0.24, z + 0.23)), ((x - 0.34, -0.24, z - 0.17), (x + 0.12, 0.06, z + 0.16)),
            ((x - 0.20, 0.06, z - 0.05), (x - 0.10, 0.22, z + 0.05)), ((x + 0.18, -0.24, z - 0.08), (x + 0.34, -0.06, z + 0.10))]
    for i, (lo, hi) in enumerate(body):
        r.box(f"nr8_koerper{i}", lo, hi, wood, "x", 0.006, "props")
    # crank and horn stick out of the sheet
    r.tube("nr8_kurbel", [(x + 0.36, -0.44, z + 0.20), (x + 0.36, -0.44, z + 0.36), (x + 0.36, -0.33, z + 0.375), (x + 0.36, -0.33, z + 0.46)], 0.011, iron, smooth_path=False)
    r.lathe("nr8_griff", [(0, 0), (0.016, 0.003), (0.021, 0.03), (0.016, 0.075), (0, 0.08)], wood, (x + 0.36, -0.33, z + 0.44), roll=90, n=18)
    bs.drape(r, "nr8_laken", (x - 0.02, 0.32, z + 0.01), 1.85, 1.52, linen(), boxes=body, floor=-0.9, seg=54, frames=90, yaw=6, stiff=0.35, seed=4)
    bs.tag(r, "nr8_schild", r.pics / "e_nr8.jpg", (x + 0.06, -0.36, z + 0.415), 0.15, yaw=4, tilt=-5)


def trunks(r, M):
    """Middle of the back wall: Adele's spare luggage, and the globe that nobody switched off."""
    z = -1.95
    c = r.ph("wooden_military_crate", (-0.18, Y0, z), yaw=3)
    t = c["box"][4]
    t = r.support([-0.6, -0.45, -0.34, -0.2, -0.05, 0.1, 0.2], [z] * 7, t + 0.05)
    k = r.ph("vintage_suitcase", (-0.34, t, z + 0.01), pick=[4, 5, 6, 7], turn=(0, 0, -90), yaw=4, name="koffer_liegend")
    t2 = k["box"][4]
    k2 = r.ph("vintage_suitcase", (0.215, t, z + 0.02), pick=[4, 5, 6, 7], turn=(0, 0, -90), yaw=94, scale=0.62, name="koffer_klein")
    walnut = tex("walnut_veneer", size=0.8, tint=(1.0, 0.9, 0.8), rough=(0.7, 0.1), name="nussbaum", px=512)
    g = bs.globe(r, "leuchtglobus", (-0.34, t2 + 0.001, z + 0.02), 0.135, r.pics / "globus.jpg", walnut, M["brass"], turn=205, glow=2.3, yaw=-14)
    r.lamp("Leuchtglobus", g, (1.0, 0.74, 0.44), 1.25, radius=0.135)
    r.tube("globus_kabel", [(-0.40, t2 + 0.02, z - 0.09), (-0.46, t2 + 0.004, z - 0.17), (-0.62, t2 + 0.004, z - 0.24), (-0.76, -0.30, z - 0.30), (-0.80, -0.70, z - 0.33), (-0.80, -0.75, ZB + 0.02)],
           0.004, plain("kabel", (0.05, 0.035, 0.03), 0.6))
    r.lathe("steckdose", [(0.038, 0), (0.038, 0.012), (0.030, 0.022), (0, 0.022)], plain("bakelit", (0.05, 0.03, 0.022), 0.35), (-0.80, -0.755, ZB + 0.001), roll=90, n=24)["hangs"] = 1
    bs.book_stack(r, "buecher_kiste", (0.215, k2["box"][4], z + 0.02), [(0.22, 0.155, 0.032, (0.20, 0.05, 0.04)), (0.20, 0.14, 0.026, (0.05, 0.10, 0.09)), (0.17, 0.12, 0.020, (0.30, 0.20, 0.07))], yaw=100)
    s1 = r.ph("vintage_suitcase", (0.86, Y0, z + 0.145), pick=[0, 1, 2, 3], yaw=-7, name="koffer_bunt")
    r.ph("vintage_suitcase", (0.82, Y0, z - 0.17), pick=[4, 5, 6, 7], yaw=2, scale=0.96, name="koffer_hinten")
    bs.tag(r, "koffer_schild", r.pics / "e_koffer.jpg", (1.01, s1["box"][4] - 0.115, z + 0.255), 0.13, yaw=-7, tilt=8, string=(0.94, s1["box"][4] - 0.028, z + 0.235))
    r.ph("Ukulele_01", (0.36, Y0, z + 0.36), yaw=-9, roll=-19, name="ukulele")["hangs"] = 1


def dormer_props(r, M):
    x = (DORMER[0] + DORMER[1]) / 2
    r.ph("treasure_chest", (x + 0.02, Y0, -1.93), yaw=-4)
    sill = KY + 0.0285
    s = 0.0165
    r.ph("dutch_ship_medium", (x - 0.10, sill + 0.022, ZB + 0.005), yaw=3, scale=s, name="schiffsmodell", tris=26000, px=2)
    for dx in (-0.09, 0.08):
        r.box(f"schiffsbock{dx}", (x - 0.10 + dx - 0.006, sill, ZB - 0.035), (x - 0.10 + dx + 0.006, sill + 0.03, ZB + 0.045), M["oak"], "z", 0.002, "props")
    r.ph("brass_candleholders", (x + 0.36, sill, ZB + 0.01), pick=[0], yaw=0, scale=0.72, name="kerze_gaube")
    r.ph("seadogs_compass", (x + 0.24, sill, ZB + 0.045), yaw=30, scale=0.9)
    r.ph("binoculars", (x - 0.42, sill, ZB + 0.02), yaw=65, pick=[0, 1, 2], scale=0.95)


def right_corner(r, M):
    """Right of the dormer: pictures that lost their wall, a shield, rolled plans. In front of them an armchair in its nightgown."""
    f = r.ph("fancy_picture_frame_01", (2.86, Y0, ZB + 0.19), roll=-14, yaw=0, scale=1.35, name="bild_gross")
    f2 = r.ph("fancy_picture_frame_02", (2.62, Y0, ZB + 0.40), roll=-15, yaw=4, scale=0.86, name="bild_haus")
    r.ph("kite_shield", (3.24, Y0, ZB + 0.24), roll=-13, yaw=-8, scale=0.72)
    for o in (f, f2):
        o["hangs"] = 1
    arm = r.ph("ArmChair_01", (2.78, Y0, -1.12), yaw=-52, scale=0.94, tris=4000)
    bs.drape(r, "sessel_laken", (2.74, 0.42, -1.08), 1.95, 1.85, linen("laken2", (1.62, 1.22, 0.80)), objects=[arm], seg=54, frames=90, yaw=-52, stiff=0.4, seed=13)
    r.ph("cardboard_box_01", (3.275, Y0, -0.43), yaw=-86, scale=0.78, name="karton_r")


def left_corner(r, M):
    """Boxes with honest labels, toys on the red shelf, the rocking chair."""
    a = r.ph("wooden_crate_01", (-2.62, Y0, -1.98), yaw=-3, name="kiste_a")
    bs.stick(r, "l_ding", r.pics / "e_ding.jpg", a, -3, 0.20, dx=-0.18, dy=0.02, tilt=1.5)
    top = lambda o, x, z, d=0.10: r.support([x + i * d for i in (-1, 0, 1) for _ in range(3)], [z + j * d for _ in range(3) for j in (-1, 0, 1)], o["box"][4] + 0.05)
    b = r.ph("cardboard_box_01", (-2.50, top(a, -2.50, -1.98), -1.98), yaw=88, scale=0.86, name="karton_b")
    bs.stick(r, "l_leer", r.pics / "e_leer.jpg", b, 88, 0.13, dx=0.02, dy=0.03, tilt=-3, face="left")
    c = r.ph("wooden_crate_01", (-2.98, Y0, -1.42), yaw=62, name="kiste_c", scale=0.9)
    bs.stick(r, "l_zweck", r.pics / "e_zweck.jpg", c, 62, 0.20, dx=0.16, dy=0.03, tilt=-1)
    d = r.ph("cardboard_box_01", (-2.99, top(c, -2.99, -1.43), -1.43), yaw=-24, scale=0.74, name="karton_d")
    bs.stick(r, "l_kabel", r.pics / "e_kabel.jpg", d, -24, 0.13, dx=0.02, dy=-0.05, tilt=2)
    chair = r.ph("Rockingchair_01", (-2.28, Y0, -0.62), yaw=58, name="schaukelstuhl", px=1.6)
    r.ph("throw_pillows_01", (-2.33, -0.49, -0.58), pick=[0], yaw=60, roll=-14, scale=0.72, name="kissen")
    r.ph("vintage_oil_lamp", (-3.05, Y0, -0.62), yaw=20, pick=[0, 2], scale=0.9)


def clocks(r, M):
    """Chimney and left gable: the clock collection. All of them run, none is right."""
    white = tex("whitewashed_brick", size=2.0, tint=(1.05, 0.92, 0.76), name="kamin", px=1024)
    cx = X0 + 0.44
    r.box("kamin", (X0 - 0.02, Y0, 0.16), (cx, 2.62, 0.80), white, "y", 0.012)
    r.box("kamin_fuss", (X0 - 0.03, Y0, 0.13), (cx + 0.03, Y0 + 0.16, 0.83), white, "z", 0.012)
    iron = M["iron"]
    r.box("russtuer", (cx + 0.001, -0.52, 0.34), (cx + 0.014, -0.26, 0.62), iron, "y", 0.003)
    r.box("russtuer2", (cx + 0.014, -0.50, 0.36), (cx + 0.024, -0.28, 0.60), iron, "y", 0.004)
    r.lathe("russknopf", [(0.006, 0), (0.006, 0.018), (0.013, 0.024), (0.010, 0.036), (0, 0.038)], M["brass"], (cx + 0.024, -0.39, 0.57), pitch=-90, n=16)
    face = lambda n, h, m, s=0, **k: bs.dial(r.pics / f"zb_{n}.jpg", h, m, s, **k)
    black, oak, brass = plain("uhr_schwarz", (0.035, 0.035, 0.038), 0.4), M["oak"], M["brass"]
    walnut = tex("walnut_veneer", size=0.8, tint=(1.0, 0.9, 0.8), rough=(0.7, 0.1), name="nussbaum", px=512)
    bs.wall_clock(r, "uhr_a", (cx, 0.70, 0.48), 0.205, face("a", 4, 52, 1, name="BAHNHOF ZWIRBEL", second=17), black, yaw=90, thick=0.075)
    bs.wall_clock(r, "uhr_b", (cx, 0.25, 0.37), 0.105, face("b", 11, 8, 0), walnut, yaw=90, tilt=-3)
    bs.wall_clock(r, "uhr_c", (cx, 0.27, 0.64), 0.085, face("c", 2, 27, 2), brass, yaw=90, tilt=5)
    bs.wall_clock(r, "uhr_d", (cx, 1.12, 0.36), 0.115, face("d", 7, 33, 0), oak, yaw=90)
    bs.wall_clock(r, "uhr_e", (cx, 1.10, 0.66), 0.075, face("e", 9, 14, 3), brass, yaw=90)
    bs.wall_clock(r, "uhr_f", (X0, 0.26, 2.50), 0.13, face("f", 12, 41, 0), walnut, yaw=90, tilt=2)
    bs.wall_clock(r, "uhr_g", (X0, 0.30, -1.15), 0.09, face("g", 5, 5, 3), brass, yaw=90)
    bs.wall_clock(r, "uhr_h", (X0, 0.28, -0.72), 0.075, face("h", 8, 56, 2), oak, yaw=90, tilt=-8)
    t = r.ph("vintage_telephone_wall_clock", (X0 + 0.002, 0.72, 1.16), yaw=90, align=("min", "c", "c"), scale=0.95, name="telefonuhr")
    t["hangs"] = 1
    r.image_plane("uhr_zettel", r.pics / "e_uhr.jpg", (cx + 0.002, -0.06, 0.48), 0.20, normal_yaw=90, tilt=-1.5, curl=0.004)["hangs"] = 1
    g = r.ph("vintage_grandfather_clock_01", (X0 + 0.235, Y0, 1.72), yaw=90, scale=0.95)
    for m in g.data.materials:                                    # its pane arrives as opaque black
        if m and m.name.endswith(".1"):
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            for k in ("Base Color", "Alpha", "Roughness", "Metallic"):
                for lk in list(b.inputs[k].links):
                    m.node_tree.links.remove(lk)
            b.inputs["Base Color"].default_value, b.inputs["Alpha"].default_value = (0.7, 0.75, 0.72, 1), 0.08
            b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = 0.06, 0.0
            m.surface_render_method = "BLENDED"
    # the one wing
    wing(r, M, (X0 + 0.05, 1.42, 1.95))
    r.image_plane("p_fluegel", r.pics / "fluegel.jpg", (X0 + 0.005, 0.66, -0.93), 0.52, normal_yaw=90, tilt=1.0, curl=0.008, bild="fluegel")["hangs"] = 1
    r.image_plane("l_paar", r.pics / "e_paar.jpg", (X0 + 0.006, 0.52, 2.62), 0.16, normal_yaw=90, tilt=-3, curl=0.004)["hangs"] = 1


def wing(r, M, at):
    """Bat wing of ash spars and linen, 1.7 m, hung flat on the left gable (spreads along +Z)."""
    wood = tex("oak_veneer_01", size=0.8, tint=(0.62, 0.46, 0.30), sat=0.9, name="esche", px=512)
    cloth = linen("fluegeltuch", (1.5, 1.05, 0.62))
    A = Vector(at)
    P = lambda a, b, c=0.0: A + Vector((c, b, a))
    knee = (0.42, 0.26)
    tips = [(1.62, -0.02), (1.40, -0.62), (1.02, -0.88), (0.58, -0.96), (0.12, -0.80)]
    r.tube("fl_arm", [P(-0.10, -0.20, 0.01), P(0.10, 0.02, 0.012), P(*knee, 0.012)], 0.013, wood, smooth_path=False)
    for i, (a, b) in enumerate(tips):
        mid = ((knee[0] + a) / 2 + 0.02, (knee[1] + b) / 2 + 0.05)
        r.tube(f"fl_finger{i}", [P(*knee, 0.012), P(*mid, 0.016), P(a, b, 0.010)], lambda t: 0.009 - 0.005 * t, wood)
    r.lathe("fl_gelenk", [(0, -0.02), (0.026, -0.018), (0.026, 0.018), (0, 0.02)], M["brass"], P(*knee, 0.012), pitch=90, n=20)
    ribs = [(-0.10, -0.20)] + tips[::-1]
    vs, fs, uv = [], [], []
    n, m = 8, 10
    for (a0, b0), (a1, b1) in zip(ribs, ribs[1:]):
        base = len(vs)
        for j in range(m + 1):
            for i in range(n + 1):
                t, u = i / n, j / m
                ea, eb = a0 + (a1 - a0) * t, b0 + (b1 - b0) * t
                sag = 0.16 * math.sin(math.pi * t) * u
                a, b = knee[0] + (ea - knee[0]) * u * (1 - sag), knee[1] + (eb - knee[1]) * u * (1 - sag)
                vs.append(P(a, b, 0.004 + 0.020 * math.sin(math.pi * t) * math.sin(math.pi * min(1, u * 1.1))))
        for j in range(m):
            for i in range(n):
                k = base + j * (n + 1) + i
                f = (k, k + 1, k + n + 2, k + n + 1)
                fs.append(f)
                uv += [((vs[q].z) / cloth["size"], vs[q].y / cloth["size"]) for q in f]
    r.mesh("fl_tuch", vs, fs, cloth, uv, "props", True, sharp=60)["hangs"] = 1
    for q in ((0.42, 0.29), (-0.08, -0.17)):
        r.tube(f"fl_nagel{q[0]}", [P(q[0], q[1], -0.05), P(q[0], q[1], 0.045)], 0.004, M["nail"], smooth_path=False)


def right_gable(r, M):
    """World map with the route, chest of drawers with heads, wardrobe, screen."""
    X = X1
    m = r.image_plane("weltkarte", r.pics / "weltkarte.jpg", (X - 0.012, 0.80, 0.31), 1.16, normal_yaw=-90, tilt=-0.4, curl=0.006, seg=16, bild="weltkarte")
    m["hangs"], m["px"] = 1, 1.5
    for y in (0.80 + 0.340, 0.80 - 0.340):
        r.tube(f"kartenstab{y}", [(X - 0.022, y, -0.29), (X - 0.022, y, 0.91)], 0.014, M["oak"], smooth_path=False)
    r.tube("kartenschnur", [(X - 0.022, 1.14, -0.17), (X - 0.016, 1.33, 0.31), (X - 0.022, 1.14, 0.79)], 0.003, plain("schnur", (0.42, 0.33, 0.22), 0.9), smooth_path=False)
    c = r.ph("GothicCommode_01", (X - 0.275, Y0, 0.38), yaw=-90, scale=0.86, name="kommode")
    t = c["box"][4]
    r.ph("mantel_clock_01", (X - 0.22, t, 0.46), yaw=-88)
    r.ph("horse_head", (X - 0.24, t, 0.08), yaw=-70, scale=0.72)
    r.ph("hanging_picture_frame_03", (X - 0.12, t, 0.81), yaw=-100, roll=-9, scale=0.62, name="oval")
    r.ph("brass_candleholders", (X - 0.33, t, 0.70), pick=[1], yaw=-80, scale=0.7)
    walnut = tex("walnut_veneer", size=0.8, tint=(1.0, 0.9, 0.8), rough=(0.7, 0.1), name="nussbaum", px=512)
    # silhouettes of the family in turned frames
    for i, (n, y, z, w) in enumerate((("tante", 0.62, -0.72, 0.21), ("katze", 0.90, -0.98 + 0.44, 0.17), ("kanne", 0.33, -0.60, 0.17))):
        h = w * 4 / 3
        r.image_plane(f"riss_{n}", r.pics / f"{n}.jpg", (X - 0.010, y, z), w, normal_yaw=-90, tilt=(1.5, -2.5, 3)[i], seg=1)["hangs"] = 1
        tl = math.radians((1.5, -2.5, 3)[i])
        for a, b, ww, hh in ((0, h / 2, w + 0.036, 0.018), (0, -h / 2, w + 0.036, 0.018), (w / 2, 0, 0.018, h), (-w / 2, 0, 0.018, h)):
            dz, dy = a * math.cos(tl) - b * math.sin(tl), a * math.sin(tl) + b * math.cos(tl)
            q = r.box(f"rahmen_{n}{a:.2f}{b:.2f}", (X - 0.024, y + dy - hh / 2, z + dz - ww / 2), (X - 0.002, y + dy + hh / 2, z + dz + ww / 2), M["oak"], "z" if ww > hh else "y", 0.004, "props", roll=-math.degrees(tl))
            q["hangs"] = 1
    r.ph("GothicCabinet_01", (X - 0.415, Y0, 1.55), yaw=-90, scale=0.71, name="schrank")
    hat = r.support([X - 0.35] * 5, [1.2, 1.4, 1.6, 1.8, 2.0], 1.9)
    r.ph("vintage_suitcase", (X - 0.40, hat, 1.36), pick=[4, 5, 6, 7], turn=(0, 0, -90), yaw=4, name="koffer_schrank")
    r.ph("cardboard_box_01", (X - 0.38, hat, 1.82), yaw=-82, scale=0.95, name="karton_schrank")
    # stool with chess problem (white: one move from mate, for eleven years)
    st = r.ph("round_wooden_table_01", (2.50, Y0, -0.22), yaw=20, scale=0.42, name="schachtisch")
    r.ph("chess_set", (2.50, st["box"][4], -0.22), yaw=-62, scale=0.80, tris=60000)


def under_table(r, M):
    y = Y0
    rug = r.image_plane("teppich", r.pics / "teppich.jpg", (0.02, y + 0.006, 0.12), 3.35, normal_yaw=1.5, roll=-90, rough=0.95, lm="props", seg=24)
    rug["dens"], rug["px"] = 1.6, 1.0
    rug.data.materials[0]["eigen"], rug.data.materials[0]["px"] = 1, 1500
    for v in rug.data.vertices:                                  # edges curl, one fold near the front corner
        x, yy = v.co.x, v.co.y
        v.co.z = env.G2B.to_3x3()[2][1] * (y + 0.005) + 0.004 * math.sin(x * 3.1) * math.sin(yy * 4.3) ** 2
    t = r.ph("wicker_basket_01", (0.55, y + 0.010, 0.27), yaw=14, scale=1.0, name="wollkorb")
    cols = {"wolle_rot": (0.36, 0.03, 0.025), "wolle_ocker": (0.50, 0.27, 0.06), "wolle_gruen": (0.08, 0.16, 0.10), "wolle_grau": (0.30, 0.27, 0.24)}
    for i, (n, c) in enumerate(cols.items()):
        dx, dz = ((-0.10, 0.03), (0.02, -0.05), (0.10, 0.05), (0.0, 0.07))[i]
        bs.yarn(r, n, (0.55 + dx, y + 0.035 + 0.012 * i, 0.27 + dz), 0.052 - 0.004 * i, plain(n, c, 0.95), seed=i)
    red = plain("wolle_rot", cols["wolle_rot"], 0.95)
    bs.yarn(r, "roter_faden", (0.98, y + 0.010, 0.92), 0.048, red, seed=9)
    pts = [(0.98, y + 0.013, 0.90), (0.80, y + 0.0125, 1.05), (0.45, y + 0.0125, 0.94), (0.10, y + 0.0125, 1.08), (-0.32, y + 0.0125, 0.92), (-0.80, y + 0.0125, 1.02), (-1.42, y + 0.0125, 0.62),
           (-1.86, y + 0.004, 0.30), (-1.95, y + 0.004, -0.30), (-1.55, y + 0.004, -0.92), (-1.30, y + 0.004, -1.28)]
    r.tube("faden", pts, 0.0022, red, n=5)
    tr = r.ph("wooden_crate_01", (-0.50, y + 0.010, 0.30), yaw=8, scale=0.92, name="kiste_tisch")
    bs.stick(r, "l_xmas", r.pics / "e_xmas.jpg", tr, 8, 0.17, dx=0.14, dy=0.02, tilt=2)
    bs.book_stack(r, "buecher_tisch", (-0.60, tr["box"][4], 0.30), [(0.26, 0.19, 0.036, (0.09, 0.05, 0.03)), (0.24, 0.17, 0.028, (0.24, 0.06, 0.05)), (0.22, 0.16, 0.040, (0.06, 0.08, 0.12)), (0.17, 0.12, 0.018, (0.40, 0.30, 0.14))], yaw=12, seed=5)
    r.ph("football", (-1.42, y + 0.013, 0.98), pick=[0], yaw=30)
    # trap with a note
    r.ph("mousetrap", (1.86, y + 0.001, -0.58), yaw=120, scale=1.6)
    r.image_plane("l_maus", r.pics / "e_maus.jpg", (1.99, y + 0.002, -0.40), 0.13, normal_yaw=-20, roll=-90, curl=0.004)


def front(r, M):
    """Behind the camera: trapdoor, bed, more boxes, a third covered shape. Seen from the side cameras and in reflections."""
    oak, iron = M["oak"], M["iron"]
    x, z = 1.55, 3.45
    for k in range(5):
        r.box(f"luke_b{k}", (x - 0.45 + 0.18 * k, Y0 + 0.002, z - 0.55), (x - 0.45 + 0.18 * k + 0.176, Y0 + 0.032, z + 0.55), M["clad"], "z", 0.004)
    for dz in (-0.38, 0.38):
        r.box(f"luke_q{dz}", (x - 0.43, Y0 + 0.032, z + dz - 0.05), (x + 0.43, Y0 + 0.056, z + dz + 0.05), M["clad"], "x", 0.004)
    r.tube("luke_ring", [(x - 0.30 + 0.05 * math.cos(a), Y0 + 0.040, z + 0.05 * math.sin(a)) for a in [k / 16 * 2 * math.pi for k in range(17)]], 0.007, iron, smooth_path=False)
    r.ph("old_bed_frame", (-1.35, Y0, 3.42), yaw=90, name="bettgestell")
    ma = plain("matratze", (0.6, 0.5, 0.4), rough=0.95, image_path=r.pics / "drell.jpg")
    ma["size"], ma["px"] = 0.24, 512
    r.box("matratze_roh", (-2.18, -0.44, 3.03), (-0.62, -0.30, 3.80), ma, "x", 0.04, "props", segments=4)
    r.ph("throw_pillows_01", (-1.95, -0.30, 3.42), pick=[1], turn=(0, 0, 0), roll=-60, yaw=90, scale=0.95, name="kissen_bett")
    b = r.ph("cardboard_box_01", (-3.12, Y0, 3.05), yaw=80, name="karton_e")
    bs.stick(r, "l_briefe", r.pics / "e_briefe.jpg", b, 80, 0.18, dy=0.04)
    r.ph("cardboard_box_01", (-3.10, b["box"][4] - 0.006, 3.04), yaw=70, scale=0.85, name="karton_f")
    r.ph("wooden_crate_02", (2.95, Y0, 3.55), yaw=88, scale=0.9)


def hanging(r, M):
    """Things on beams and rafters: lantern, rope, bulb, webs."""
    iron = M["iron"]
    zp, yu = -0.36, KY + (-0.36 - ZB) - 0.165 * R2 - 0.17         # purlin underside
    x = -2.05
    lan = r.ph("brass_diya_lantern", (x, yu - 0.02, zp + 0.02), align=("c", "max", "c"), yaw=20, scale=1.25)
    lan["hangs"] = 1
    r.tube("haken_l", [(x, yu + 0.01, zp + 0.02), (x, yu - 0.03, zp + 0.02)], 0.004, iron, smooth_path=False)
    rope = tex("hessian_380", size=0.12, tint=(0.9, 0.75, 0.55), name="seil", px=256)
    p0 = Vector((2.97 - 0.09, 0.42, -0.36))
    for k in range(7):
        rr = 0.16 + 0.010 * (k % 3)
        pts = [(p0.x - 0.008 * k, p0.y - rr * 1.25 + rr * 1.25 * math.cos(a), p0.z + rr * 0.72 * math.sin(a) + 0.004 * math.sin(k * 2.3)) for a in [2 * math.pi * i / 22 for i in range(23)]]
        r.tube(f"seil{k}", pts, 0.0085, rope, smooth_path=False)["hangs"] = 1
    r.tube("seilnagel", [(2.91, 0.425, -0.36), (2.82, 0.44, -0.36)], 0.006, iron, smooth_path=False)
    pic = bs.draw_web(r.pics / "netz1.png", 1)
    bs.web(r, "netz_a", pic, back(RAFTERS[5] - 0.05, 0.02, 0.10), (-0.42, 0, 0), Vector(back(0, 0.45)) - Vector(back(0, 0)), 0.03)
    bs.web(r, "netz_b", pic, (DORMER[0] + 0.02, DORMER[2] - 0.10, ZB + 0.02), (0.0, 0, 0.42), (0, -0.36, 0), 0.03)
    bs.web(r, "netz_c", pic, (DORMER[1] - 0.06, KY + 0.98, ZB + 0.085), (-0.40, 0, 0), (0, -0.44, 0), 0.02)
    bs.web(r, "netz_d", pic, back(RAFTERS[2] + 0.05, 0.75, 0.05), (0.46, 0, 0), Vector(back(0, -0.40)) - Vector(back(0, 0)), 0.03)
    bs.web(r, "netz_e", pic, (X1 - 0.02, KY + 0.30, ZB + 0.18), (0, 0.0, 0.62), (0, -0.55, 0), 0.04)
    bs.web(r, "netz_f", pic, (-2.90, yu - 0.02, zp + 0.02), (0.40, 0, 0), (0, -0.42, 0), 0.02)
    bs.web(r, "netz_g", pic, back(RAFTERS[8] + 0.05, 0.02, 0.14), (0.5, 0, 0), Vector(back(0, 0.5)) - Vector(back(0, 0)), 0.03)


# -------------------------------------------------------------------- light

def light(r):
    r.sky("rolling_hills", strength=8.0, rotation=150, clamp=8, tint=(1.0, 0.89, 0.74))
    r.sun((-0.318, -0.53, 0.786), color=(1.0, 0.74, 0.44), strength=11.0, angular_radius=0.35)
    # stands for the light of the front roof lights and of the stairwell, both behind the camera
    r.area("Frontluken", (0.0, 1.95, 2.35), (0.0, -1, -0.75), 3.4, 1.0, (1.0, 0.90, 0.76), 110)
    r.area("Treppenhaus", (1.55, 0.6, 3.9), (-0.55, -0.15, -1), 1.2, 1.2, (1.0, 0.80, 0.58), 85)
    x = (DORMER[0] + DORMER[1]) / 2
    r.backdrop("aussicht", (x - 0.2, 0.9, ZB - 2.6), 0, 6.5, 3.6, gain=0.35)


def build(r):
    global BILDER
    BILDER = r.pics = dachboden_bilder.make()
    r.lightmaps = {"arch": {"size": 2048}, "tisch": {"size": 1024}, "props": {"size": 2048}}
    r.cfg.update({
        "exposure": 1.45,
        "parallaxBox": {"min": [X0, Y0, ZB], "max": [X1, 2.4, ZF]},
        "godrays": {"density": 0.6, "color": [1.0, 0.80, 0.54]},
        "dust": {"count": 700, "min": [-2.4, -0.6, -1.7], "max": [2.4, 1.6, 1.4], "color": [1.0, 0.84, 0.60]},
        "grade": {"temperature": 0.14, "contrast": 1.02, "saturation": 1.04, "lift": [0.004, 0.001, 0.0], "vignette": 0.32},
        "cameraBounds": {"min": [-2.55, 0.05, -0.9], "max": [2.55, 1.55, 2.45]},
        "defaultCamera": {"target": [0, 0.1, 0], "azimuth": -12, "polar": 64, "distance": 2.35},
    })
    M = mats()
    shell(r, M)
    table(r, M)
    machine_no8(r, M)
    trunks(r, M)
    dormer_props(r, M)
    right_corner(r, M)
    left_corner(r, M)
    clocks(r, M)
    right_gable(r, M)
    under_table(r, M)
    front(r, M)
    hanging(r, M)
    light(r)
    bs.finish(r)


if __name__ == "__main__":
    env.main(build, "dachboden")
