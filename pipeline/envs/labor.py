"""
Labor: Adele Zwirbel's vaulted cellar laboratory at night, petrol against amber. Run from the repository root:

  pipeline/.venv/bin/python pipeline/envs/labor.py preview --cam default,links,rechts
  tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/labor.py bake --quality final
"""
import bisect
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # must come before mathutils
from mathutils import Matrix, Vector

import labor_bilder
from lib import env
from lib.env_mat import Layers, plain, tex
from raeume3_kit import Kit, Local, cached

X0, X1, Z0, Z1, Y0 = -3.2, 3.2, -2.0, 3.2, -0.9
YS, RISE = 0.45, 1.50                                  # springing line and rise of the barrel vault (axis along z)
WIN = (-2.52, 0.30, -1.42, 1.02)                       # cellar window in the back wall: x0, y0, x1, y1
LAMP = (-0.12, 1.58, -0.20)                            # bulb of the lamp over the table
PICTURE_LAMPS = ((-0.62, 1.405, 0.36), (0.28, 1.292, 0.24))   # x, y, length
AMBER, TEAL, TEAL2 = (1.0, 0.52, 0.16), (0.10, 0.85, 0.75), (0.035, 0.30, 0.26)


def vault_y(x):
    return YS + RISE * math.sqrt(max(0.0, 1 - (x / X1) ** 2))


def _arc(n=400):
    s, tab = 0.0, [0.0]
    p = (X1, YS)
    for i in range(1, n + 1):
        a = math.pi * i / n
        q = (X1 * math.cos(a), YS + RISE * math.sin(a))
        s += math.dist(p, q)
        tab.append(s)
        p = q
    return tab


ARC = _arc()


def vault_point(s, inset=0.0):
    """Point of the vault at arc length s, from the right springing over the crown to the left one, and the way into the room."""
    i = min(len(ARC) - 2, max(0, bisect.bisect(ARC, s) - 1))
    a = math.pi * (i + (s - ARC[i]) / (ARC[i + 1] - ARC[i])) / (len(ARC) - 1)
    n = Vector((-math.cos(a) / X1, -math.sin(a) / RISE, 0)).normalized()
    return Vector((X1 * math.cos(a), YS + RISE * math.sin(a), 0)) + n * inset, n


# ---------------------------------------------------------------- materials

def wall_material(name, w, h, brick=(), dado=1.20, seed=0.0, grime=1.0):
    """Limewash on old brick, petrol gloss paint up to shoulder height, both flaking. v = 0 is the floor."""
    L = Layers(name)
    u, v = L.xy()
    lime = L.scan("plastered_wall_03", size=2.6, tint=(0.80, 0.84, 0.80), val=0.95, offset=(seed, seed * 0.7))
    rough = L.scan("rough_plaster_brick_04", size=2.0, tint=(0.80, 0.80, 0.76), val=1.0, offset=(seed * 2, 0.3))
    bricks = L.scan("brick_wall_001", size=1.5, val=1.25, tint=(1.0, 0.86, 0.76))
    n1 = L.noise(0.55, 6, 0.6, offset=(seed, 1.3))
    lay = L.blend(lime, rough, L.mul(L.ramp(n1, 0.50, 0.62), 0.8))
    # gloss paint: own colour, the plaster below still shows in the normals
    paint = L.scan("painted_plaster_wall", size=1.8, sat=0.2, tint=(0.055, 0.215, 0.215), rough=(0.55, 0.10), offset=(seed, 0.2))
    cloud = L.noise(0.8, 5, 0.55, offset=(seed * 3, 4))
    paint = L.tint(paint, (0.62, 0.70, 0.72), L.ramp(cloud, 0.45, 0.70))
    line = L.add(dado, L.mul(L.sub(L.noise(0.7, 3), 0.5), 0.012))
    below = L.math("LESS_THAN", v, line)
    chip = L.noise(0.11, 9, 0.66, offset=(seed, 7))
    wear = L.add(chip, L.mul(L.ramp(v, 0.45, 0.0), 0.07))
    chipped = L.ramp(wear, 0.60, 0.615)
    f = L.mul(below, L.inv(chipped))
    stripe = L.mul(L.math("LESS_THAN", L.math("ABSOLUTE", L.sub(v, L.add(line, 0.018))), 0.009), L.inv(L.ramp(chip, 0.56, 0.58)))
    lay = L.blend(lay, paint, f)
    lay["color"] = L.mix(lay["color"], (0.42, 0.22, 0.07), stripe)
    bump = f
    if brick:
        disc = L.spots([(a, b, r * 0.55, r * 0.75) for a, b, r in brick])
        k = L.add(disc, L.mul(L.sub(L.noise(0.20, 8, 0.62, offset=(seed, 0)), 0.5), 1.5))
        broken, rim = L.ramp(k, 0.56, 0.60), L.ramp(k, 0.42, 0.57)
        lay = L.tint(lay, (0.70, 0.66, 0.60), rim, rough=0.95)
        lay = L.blend(lay, bricks, broken)
        bump = L.sub(L.mul(f, 0.15), broken)
    # rising damp, soot, drips
    lay = L.tint(lay, (0.34, 0.33, 0.30), L.mul(L.ramp(L.add(v, L.mul(L.noise(0.35, 6), 0.7)), 0.75, 0.25), 0.85 * grime))
    drip = L.noise(0.07, 5, 0.6, stretch=(1, 14), offset=(seed, 2))
    lay = L.tint(lay, (0.50, 0.46, 0.40), L.mul(L.ramp(drip, 0.56, 0.70), 0.55 * grime))
    lay = L.tint(lay, (0.55, 0.50, 0.45), L.mul(L.ramp(L.noise(1.1, 5, 0.6, offset=(seed, 9)), 0.45, 0.72), 0.8 * grime))
    return L.out(lay, bump=bump, bump_height=0.004 if not brick else 0.010)


def vault_material(w, h):
    L = Layers("gewoelbe")
    u, v = L.xy()
    b1 = L.scan("brick_wall_001", size=1.5, val=1.05, tint=(1.0, 0.84, 0.74))
    lime = L.scan("whitewashed_brick", size=1.7, val=0.80, tint=(0.86, 0.90, 0.86))
    n = L.noise(0.9, 7, 0.62)
    lay = L.blend(b1, lime, L.mul(L.ramp(n, 0.50, 0.60), 0.85))
    lay = L.tint(lay, (0.45, 0.42, 0.38), L.mul(L.ramp(L.noise(1.6, 5, 0.6, offset=(3, 3)), 0.40, 0.70), 0.9))
    edge = L.math("MINIMUM", v, L.sub(h, v))
    lay = L.tint(lay, (0.5, 0.5, 0.48), L.ramp(L.add(edge, L.mul(L.noise(0.4, 5), 0.6)), 0.9, 0.3))
    # soot above the lamp
    lay = L.tint(lay, (0.30, 0.27, 0.25), L.mul(L.spots([(1.8, h * 0.5, 0.45, 0.45)]), 0.7))
    return L.out(lay)


def floor_material(w, h):
    """Big worn slabs, joints full of a hundred years, wet by the sink, scorched where the coil stands."""
    L = Layers("boden")
    u, v = L.xy()
    lay = L.scan("large_floor_tiles_02", size=2.4, res="4k", val=0.80, sat=0.55, tint=(0.96, 0.98, 0.96), rough=(0.75, 0.05))
    lay = L.tint(lay, (0.55, 0.50, 0.44), L.mul(L.ramp(L.noise(0.7, 7, 0.65), 0.42, 0.68), 0.9))
    lay["color"] = L.mix(lay["color"], (1.35, 1.30, 1.20), L.mul(L.ramp(L.noise(1.3, 3, offset=(2, 5)), 0.42, 0.62), 0.5), "MULTIPLY")
    edge = L.math("MINIMUM", L.math("MINIMUM", u, L.sub(w, u)), L.math("MINIMUM", v, L.sub(h, v)))
    lay = L.tint(lay, (0.40, 0.38, 0.36), L.ramp(L.add(edge, L.mul(L.noise(0.4, 5), 0.3)), 0.75, 0.15))
    # spilled experiments: u = x + 3.2, v = 3.2 − z
    wob = L.mul(L.sub(L.noise(0.16, 6, 0.62), 0.5), 0.30)
    for cu, cv, r, c, ro in ((1.25, 4.30, 0.42, (0.42, 0.42, 0.42), 0.06), (0.95, 2.55, 0.20, (0.18, 0.42, 0.36), 0.25),
                             (4.55, 0.85, 0.26, (0.55, 0.34, 0.14), 0.35), (5.75, 4.4, 0.42, (0.20, 0.18, 0.17), 0.8)):
        d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
        L.link(L.P, d.inputs[0])
        d.inputs[1].default_value = (cu, cv, 0)
        lay = L.tint(lay, c, L.mul(L.ramp(L.add(d.outputs["Value"], wob), r + 0.03, r - 0.05), 0.9), rough=ro)
    # chalk marks: keep-out circle around the coil
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (5.82, 4.45, 0)
    ring = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(d.outputs["Value"], 0.78)), 0.016, 0.008), L.ramp(L.noise(0.09, 6, 0.7), 0.36, 0.52))
    lay["color"] = L.mix(lay["color"], (0.72, 0.62, 0.30), L.mul(ring, 0.75))
    return L.out(lay)


def table_material():
    """Black slate, oiled, wiped and burnt. Calm on purpose, but never uniform: smears decide how it mirrors the lamp."""
    L = Layers("platte")
    u, v = L.xy()
    lay = L.scan("scuffed_cement", size=1.3, res="4k", sat=0.0, val=0.17, tint=(0.56, 0.68, 0.74), rough=(0.31, 0.10), normal=0.30)
    big = L.noise(0.6, 6, 0.6, stretch=(2.5, 1))
    lay = L.tint(lay, (0.62, 0.64, 0.66), L.ramp(big, 0.42, 0.66))
    # veins of the slate
    vein = L.math("ABSOLUTE", L.sub(L.noise(0.9, 5, 0.55, stretch=(3, 1), offset=(4, 1), distortion=0.6), 0.5))
    lay["color"] = L.mix(lay["color"], (0.16, 0.18, 0.18), L.mul(L.ramp(vein, 0.010, 0.0), L.mul(L.ramp(L.noise(0.4, 4, offset=(6, 6)), 0.52, 0.72), 0.12)))
    # wiping: broad clouds of different gloss, no visible strokes
    wipe = L.ramp(L.noise(0.45, 4, 0.55, stretch=(3.5, 1), offset=(9, 2), distortion=0.8), 0.40, 0.66)
    lay["rough"] = L.add(lay["rough"], L.mul(wipe, 0.11))
    # few, long, thin scratches
    for k, (r, st) in enumerate(((17, 90), (-34, 70), (78, 80))):
        n = L._n("ShaderNodeTexNoise")
        L.link(L.map((3.0, 3.0 / st), (k * 3.1, k), r), n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 14, 1
        s = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(n.outputs[0], 0.5)), 0.0022, 0.0), L.ramp(L.noise(0.35, 3, offset=(k * 5, 2)), 0.60, 0.74))
        lay["color"] = L.mix(lay["color"], (0.15, 0.165, 0.165), L.mul(s, 0.30))
        lay["rough"] = L.add(lay["rough"], L.mul(s, 0.10))
    # rings of flasks, one acid spot, one burn, chalk dust, all near the rim

    def dist(cu, cv):
        d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
        L.link(L.P, d.inputs[0])
        d.inputs[1].default_value = (cu, cv, 0)
        return d.outputs["Value"]

    def ring(cu, cv, r, w=0.004):
        return L.mul(L.ramp(L.math("ABSOLUTE", L.sub(dist(cu, cv), r)), w, w * 0.2), L.ramp(L.noise(0.06, 3, offset=(cu, cv)), 0.35, 0.6))
    rings = L.max(L.max(ring(0.27, 0.25, 0.048), ring(0.34, 0.31, 0.048)), L.max(ring(2.30, 1.18, 0.036), ring(2.36, 0.18, 0.055)))
    lay["color"] = L.mix(lay["color"], (0.15, 0.16, 0.15), L.mul(rings, 0.16))
    wob = L.mul(L.sub(L.noise(0.05, 6, 0.62), 0.5), 0.08)
    lay["color"] = L.mix(lay["color"], (0.14, 0.12, 0.07), L.mul(L.ramp(L.add(dist(0.30, 1.20), wob), 0.055, 0.030), 0.18))      # acid
    lay["rough"] = L.add(lay["rough"], L.mul(L.ramp(L.add(dist(0.30, 1.20), wob), 0.055, 0.040), 0.4))
    chalk = L.mul(L.ramp(L.add(dist(2.43, 0.62), L.mul(wob, 2.5)), 0.13, 0.02), L.ramp(L.noise(0.02, 5, 0.7), 0.42, 0.62))
    lay["color"] = L.mix(lay["color"], (0.42, 0.45, 0.43), L.mul(chalk, 0.16))
    # inlaid scale along the front: every 5 cm a short brass pin line, every 50 cm a long one
    mu = L.math("ABSOLUTE", L.sub(L.math("FRACT", L.add(L.math("DIVIDE", u, 0.05), 0.5)), 0.5))
    m50 = L.math("ABSOLUTE", L.sub(L.math("FRACT", L.add(L.math("DIVIDE", L.sub(u, 0.30), 0.5), 0.5)), 0.5))
    tick = L.max(L.mul(L.math("LESS_THAN", mu, 0.013), L.math("LESS_THAN", v, 0.045)), L.mul(L.math("LESS_THAN", m50, 0.0018), L.math("LESS_THAN", v, 0.070)))
    tick = L.mul(tick, L.math("GREATER_THAN", v, 0.030))
    lay["color"] = L.mix(lay["color"], (0.50, 0.33, 0.13), L.mul(tick, 0.9))
    return L.out(lay)


# ------------------------------------------------------------- architecture

def shell(r, kit):
    w, d, h = X1 - X0, Z1 - Z0, YS + RISE - Y0
    a = WIN
    r.unique("boden", (X0, Y0, Z1), (1, 0, 0), (0, 0, -1), w, d, floor_material(w, d), px=4096, dens=1.2)
    r.unique("wand_hinten", (X0, Y0, Z0), (1, 0, 0), (0, 1, 0), w, h,
             wall_material("w_h", w, h, [(0.35, 1.5, 0.4), (2.55, 1.9, 0.5), (4.1, 2.3, 0.55), (5.9, 1.2, 0.45)], seed=1.0),
             holes=[(a[0] - X0, a[1] - Y0, a[2] - X0, a[3] - Y0)], px=4096, dens=1.3)
    r.unique("wand_links", (X0, Y0, Z1), (0, 0, -1), (0, 1, 0), d, YS - Y0, wall_material("w_l", d, YS - Y0, [(0.9, 1.0, 0.4), (4.9, 0.8, 0.45)], seed=4.0), px=2560, dens=1.0)
    r.unique("wand_rechts", (X1, Y0, Z0), (0, 0, 1), (0, 1, 0), d, YS - Y0, wall_material("w_r", d, YS - Y0, [(0.5, 1.0, 0.45), (4.2, 0.9, 0.5)], seed=7.0), px=2560, dens=1.0)
    r.unique("wand_vorn", (X1, Y0, Z1), (-1, 0, 0), (0, 1, 0), w, h, wall_material("w_v", w, h, [(1.2, 1.4, 0.5), (5.2, 1.7, 0.5)], seed=11.0), px=2048, dens=0.6)
    s = ARC[-1]
    kit.curved("gewoelbe", lambda u, v: vault_point(v)[0] + Vector((0, 0, Z0 + u)), d, s, 10, 48, vault_material(d, s), px=3072, dens=0.7)
    # transverse arches on pilasters
    bm = tex("brick_wall_001", size=1.5, tint=(0.95, 0.80, 0.70), gamma=0.95, name="ziegel", px=1024)
    n = 40
    for i, z in enumerate((Z0 + 0.16, -0.28, 1.46, Z1 - 0.16)):
        pts, ups = [], []
        for k in range(n + 1):
            p, nn = vault_point(s * k / n)
            pts.append((p.x, p.y, z))
            ups.append(nn)
        kit.sweep(f"gurt{i}", pts, ups, kit.rect(0.30, 0.13, 0.012, base=-0.05), bm)
        for sx in (-1, 1):
            r.box(f"pfeiler{i}{sx}", (sx * X1, Y0, z - 0.148), (sx * (X1 - 0.13), YS + 0.01, z + 0.148), bm, "z", 0.012)
            r.box(f"kaempfer{i}{sx}", (sx * X1, YS - 0.05, z - 0.18), (sx * (X1 - 0.17), YS + 0.03, z + 0.18), tex("large_sandstone_blocks_01", size=2.0, sat=0.3, tint=(0.55, 0.55, 0.52), name="sandstein", px=512), "z", 0.012)
    dark = plain("aussen", (0.05, 0.05, 0.05), 0.9)
    for nme, lo, hi in (("u", (X0 - 0.4, Y0 - 0.4, Z0 - 0.4), (X1 + 0.4, Y0 - 0.01, Z1 + 0.4)), ("v", (X0 - 0.4, Y0, Z1 + 0.01), (X1 + 0.4, 2.4, Z1 + 0.4)),
                        ("l", (X0 - 0.4, Y0, Z0 - 0.4), (X0 - 0.01, 2.4, Z1 + 0.4)), ("r", (X1 + 0.01, Y0, Z0 - 0.4), (X1 + 0.4, 2.4, Z1 + 0.4)), ("o", (X0 - 0.4, 2.2, Z0 - 0.4), (X1 + 0.4, 2.5, Z1 + 0.4)),
                        ("h1", (X0 - 0.4, Y0, Z0 - 0.34), (a[0] - 0.03, 2.4, Z0 - 0.01)), ("h2", (a[2] + 0.03, Y0, Z0 - 0.34), (X1 + 0.4, 2.4, Z0 - 0.01)),
                        ("h3", (a[0] - 0.03, Y0, Z0 - 0.34), (a[2] + 0.03, a[1] - 0.03, Z0 - 0.01)), ("h4", (a[0] - 0.03, a[3] + 0.03, Z0 - 0.34), (a[2] + 0.03, 2.4, Z0 - 0.01))):
        o = r.box(f"huelle_{nme}", lo, hi, dark, "x", 0, None)
        o["nobake"], o["cast"] = 1, 0


def window(r, kit):
    """Cellar window at ground level: iron sash, bars, a well with grass, and somebody looking in."""
    x0, y0, x1, y1 = WIN
    z = Z0
    lime = tex("plastered_wall_03", size=2.6, tint=(0.80, 0.84, 0.80), gamma=0.9, name="kalk_laibung", px=512)
    iron = kit.metals()["eisen"]
    zr = z - 0.003                                                    # reveal ends just behind the wall plane
    for n, lo, hi, g in (("l", (x0 - 0.03, y0 - 0.03, z - 0.33), (x0, y1 + 0.03, zr), "y"), ("r", (x1, y0 - 0.03, z - 0.33), (x1 + 0.03, y1 + 0.03, zr), "y"),
                         ("o", (x0, y1, z - 0.33), (x1, y1 + 0.03, zr), "x"), ("u", (x0, y0 - 0.03, z - 0.33), (x1, y0, zr), "x")):
        r.box(f"laibung_{n}", lo, hi, lime, g, 0.001)
    r.box("sims", (x0 - 0.06, y0 - 0.03, z - 0.22), (x1 + 0.06, y0 + 0.006, z + 0.06), tex("large_sandstone_blocks_01", size=2.0, sat=0.3, tint=(0.55, 0.55, 0.52), name="sandstein", px=512), "x", 0.008, wobble=0.002)
    zf = z - 0.235
    for n, lo, hi, g in (("l", (x0, y0, zf - 0.018), (x0 + 0.035, y1 - 0.002, zf + 0.018), "y"), ("r", (x1 - 0.035, y0, zf - 0.018), (x1, y1 - 0.002, zf + 0.018), "y"),
                         ("o", (x0, y1 - 0.035, zf - 0.02), (x1, y1, zf + 0.02), "x"), ("u", (x0, y0 + 0.006, zf - 0.02), (x1, y0 + 0.045, zf + 0.02), "x")):
        r.box(f"rahmen_{n}", lo, hi, iron, g, 0.004)
    for i in range(1, 4):
        x = x0 + (x1 - x0) * i / 4
        r.box(f"sprosse{i}", (x - 0.009, y0, zf - 0.012), (x + 0.009, y1 - 0.01, zf + 0.012), iron, "y", 0.003)
    ym = y0 + (y1 - y0) * 0.56
    r.box("sprosse_q", (x0, ym - 0.009, zf - 0.011), (x1, ym + 0.009, zf + 0.011), iron, "x", 0.003)
    r.glass(r.box("scheiben", (x0 + 0.03, y0 + 0.03, zf - 0.002), (x1 - 0.03, y1 - 0.03, zf + 0.002), plain("kellerglas", (0.55, 0.72, 0.72), 0.10, alpha=0.12), "x", 0))
    # outside: lawn at eye level
    grass = tex("leafy_grass", size=1.2, tint=(0.60, 0.80, 0.75), sat=0.6, name="rasen", px=1024)
    r.box("wiese", (x0 - 1.6, y0 - 0.25, z - 3.4), (x1 + 1.6, y0 - 0.035, z - 0.34), grass, "x", 0.0, "props", wobble=0.02)["dens"] = 0.3
    blade = plain("halm", (0.035, 0.075, 0.035), 0.8)
    vs, fs = [], []
    for i in range(420):
        x, q = r.rng.uniform(x0 - 0.35, x1 + 0.35), z - 0.36 - abs(r.rng.gauss(0, 0.40))
        h, w, dx, dz = r.rng.uniform(0.04, 0.15), 0.0035, r.rng.uniform(-0.05, 0.05), r.rng.uniform(-0.03, 0.03)
        b = y0 - 0.04
        k = len(vs)
        vs += [(x - w, b, q), (x + w, b, q), (x + dx * 0.4 + w * 0.7, b + h * 0.6, q + dz * 0.5), (x + dx * 0.4 - w * 0.7, b + h * 0.6, q + dz * 0.5), (x + dx, b + h, q + dz)]
        fs += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
    r.mesh("halme", vs, fs, blade, [(0.5, 0.5)] * sum(len(f) for f in fs), "props", dens=0.3)
    r.ph("garden_gnome", (-2.16, y0 - 0.035, z - 0.56), yaw=24, tris=9000, name="zwerg")
    r.portal(((x0 + x1) / 2, (y0 + y1) / 2, z - 0.36), (0, 0, 1), x1 - x0, y1 - y0)
    night_view(r, (x0 + x1) / 2 - 0.9, 1.6, z - 3.6)


def night_view(r, cx, cy, z, w=7.0, h=4.4, px=1536):
    """What the window shows: the sky of the Sternwarte (same night, same hill), black treetops, one house still awake."""
    import numpy as np
    from PIL import Image
    from scipy.ndimage import gaussian_filter

    import sternwarte_himmel as himmel
    ph = round(px * h / w)
    X, Y = np.meshgrid(cx + (np.arange(px) + 0.5) / px * w - w / 2, cy + h / 2 - (np.arange(ph) + 0.5) / ph * h)
    d = np.stack([X - 0.2, Y - 0.55, np.full_like(X, z - 1.6)], -1)
    az, el = np.degrees(np.arctan2(d[..., 0], -d[..., 2])), np.degrees(np.arctan2(d[..., 1], np.hypot(d[..., 0], d[..., 2])))
    c = himmel.color(az + 22, el * 1.5 + 6, detail=False) * 1.35
    rng = np.random.default_rng(4)
    top = np.full(px, 0.62)                                          # tree line in metres above the table on that plane
    x = X[0]
    for _ in range(16):
        q, a, b = rng.uniform(cx - w / 2, cx + w / 2), rng.uniform(0.18, 0.55), rng.uniform(0.15, 0.75)
        top = np.maximum(top, 0.55 + b * np.sqrt(np.maximum(0, 1 - ((x - q) / a) ** 2)))
    rag = gaussian_filter(rng.standard_normal((ph, px)), 5) * 0.55 + gaussian_filter(rng.standard_normal((ph, px)), 2) * 0.14
    trees = np.clip((top - Y + rag) / 0.015 + 0.5, 0, 1)[..., None]
    c = c * (1 - trees) + np.array([0.0035, 0.0075, 0.0095]) * trees
    for q, y in ((-2.62, 0.83), (-2.55, 0.83)):                      # the neighbour cannot sleep either
        c += np.array([1.2, 0.55, 0.16]) * np.clip(1.5 - np.maximum(np.abs(X - q) / 0.018, np.abs(Y - y) / 0.026), 0, 1)[..., None]
    c = np.stack([gaussian_filter(c[..., k], 1.2) for k in range(3)], -1)
    f = r.work / "nacht.png"
    Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)).save(f)
    o = r.image_plane("nacht", f, (cx, cy, z), w, lm=None, seg=1, height=h, emission=1.0)
    o.visible_diffuse = o.visible_shadow = o.visible_transmission = o.visible_volume_scatter = False
    o["nobake"], o["cast"], o["backdrop"] = 1, 0, 1


def table(r, kit):
    """Slate top in a brass rim on cast-iron trestles, 2.6 × 1.4 m over all."""
    m = kit.metals()
    e = 0.016
    r.unique("platte", (-1.3 + e, 0, 0.7 - e), (1, 0, 0), (0, 0, -1), 2.6 - 2 * e, 1.4 - 2 * e, table_material(), lm="tisch", px=4096)
    slate = tex("scuffed_cement", size=1.3, sat=0.0, tint=(0.20, 0.225, 0.23), rough=(0.4, 0.25), name="schiefer", px=512)
    r.box("plattenkoerper", (-1.3 + 0.004, -0.05, -0.7 + 0.004), (1.3 - 0.004, -0.0008, 0.7 - 0.004), slate, "x", 0.0, "tisch")
    br = m["messing"]
    for n, lo, hi, g in (("v", (-1.3, -0.042, 0.7 - e), (1.3, 0.0, 0.7), "x"), ("h", (-1.3, -0.042, -0.7), (1.3, 0.0, -0.7 + e), "x"),
                         ("l", (-1.3, -0.042, -0.7 + e), (-1.3 + e, 0.0, 0.7 - e), "z"), ("r", (1.3 - e, -0.042, -0.7 + e), (1.3, 0.0, 0.7 - e), "z")):
        r.box(f"rand_{n}", lo, hi, br, g, 0.003, "tisch")
    wood = m["nussbaum"]
    for sz in (-1, 1):
        r.box(f"zarge_l{sz}", (-1.22, -0.17, sz * 0.60 - 0.018), (1.22, -0.0505, sz * 0.60 + 0.018), wood, "x", 0.004, "tisch")
    for sx in (-1, 1):
        r.box(f"zarge_q{sx}", (sx * 1.22 - 0.018, -0.17, -0.58), (sx * 1.22 + 0.018, -0.0505, 0.58), wood, "z", 0.004, "tisch")
    # screws in the rim
    for i in range(7):
        for sz in (-1, 1):
            r.lathe("schraube", [(0.0075, 0), (0.0070, 0.0022), (0.004, 0.0034), (0, 0.0037)], br, (-1.2 + 0.4 * i, -0.021, sz * 0.7), roll=90 * sz, n=12, lm="tisch")
    iron = m["eisen"]
    for sx in (-1, 1):                                              # trestles: two splayed legs, ring and cross bar
        x = sx * 0.98
        for sz in (-1, 1):
            pts = [(x, -0.17, sz * 0.46), (x, -0.40, sz * 0.40), (x, -0.62, sz * 0.40), (x, -0.80, sz * 0.52), (x, -0.885, sz * 0.62)]
            kit.sweep(f"bein{sx}{sz}", _smooth(pts), (sx, 0, 0), [(-0.030, -0.018), (0.030, -0.018), (0.022, 0.018), (-0.022, 0.018)], iron, lm="tisch")
            r.box(f"fuss{sx}{sz}", (x - 0.045, Y0, sz * 0.62 - 0.06), (x + 0.045, Y0 + 0.022, sz * 0.62 + 0.06), iron, "z", 0.006, "tisch")
        r.box(f"holm{sx}", (x - 0.03, -0.205, -0.56), (x + 0.03, -0.1705, 0.56), iron, "z", 0.006, "tisch")
        r.box(f"steg{sx}", (x - 0.016, -0.655, -0.41), (x + 0.016, -0.612, 0.41), iron, "z", 0.005, "tisch")
        kit.ring(f"ring{sx}", (x, -0.40, 0), 0.155, 0.014, iron, (1, 0, 0), 32, 8, "tisch")
        for s1, s2 in ((1, 0), (-1, 0)):
            r.box(f"speiche{sx}{s1}", (x - 0.012, -0.412, s1 * 0.165), (x + 0.012, -0.388, s1 * 0.392), iron, "z", 0.004, "tisch")
    r.tube("spannstange", [(-0.98, -0.40, 0), (0.98, -0.40, 0)], 0.011, iron, "tisch", smooth_path=False)
    for k in range(4):
        z = -0.33 + 0.22 * k
        r.box(f"ablage{k}", (-1.10, -0.611, z - 0.104), (1.10, -0.585, z + 0.104), wood, "x", 0.004, "tisch", wobble=0.001)


def _smooth(p, k=4):
    p = [Vector(q) for q in p]
    e, out = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]], []
    for i in range(1, len(e) - 2):
        for t in (j / k for j in range(k)):
            a, b, c, d = e[i - 1:i + 3]
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, p[-1]]


def pendant(r, kit):
    """The lamp over the table: petrol enamel outside, white inside, on a cloth cable with a counterweight."""
    x, y, z = LAMP
    m = kit.metals()
    en = plain("email_petrol", (0.012, 0.075, 0.080), 0.18)
    wh = plain("email_weiss", (0.80, 0.78, 0.70), 0.35)
    R = 0.235
    prof = [(R, 0.004), (R + 0.004, 0.0), (R + 0.006, 0.004), (R, 0.012), (R * 0.93, 0.040), (R * 0.72, 0.085), (R * 0.42, 0.120), (0.052, 0.138), (0.048, 0.165)]
    r.lathe("schirm", prof, en, (x, y, z), n=56)
    r.lathe("schirm_innen", [(0.046, 0.150), (0.050, 0.132), (R * 0.41, 0.114), (R * 0.71, 0.079), (R * 0.92, 0.036), (R - 0.003, 0.006)], wh, (x, y, z), n=56)
    r.lathe("hals", [(0.050, 0.160), (0.054, 0.165), (0.054, 0.185), (0.030, 0.200), (0.026, 0.235), (0.014, 0.245), (0, 0.245)], m["messing"], (x, y, z), n=32)
    b = [(0.012, 0.12), (0.020, 0.105), (0.036, 0.070), (0.040, 0.050), (0.034, 0.028), (0.018, 0.014), (0, 0.010)]
    kit.lit(r.lathe("birne", b, kit.glow.mat, (x, y, z), n=20, lm=None), (1.0, 0.72, 0.38))
    top = vault_y(x)
    cord = plain("textilkabel", (0.10, 0.045, 0.025), 0.9)
    r.tube("kabel_lampe", [(x, y + 0.24, z), (x + 0.004, y + 0.29, z), (x, top + 0.02, z)], 0.0045, cord)
    r.lathe("baldachin", [(0.055, 0.03), (0.055, 0.0), (0.040, -0.012), (0.010, -0.030), (0, -0.030)][::-1], m["messing"], (x, top + 0.0, z), n=28)


# ------------------------------------------------------------------ back wall

def bench(r, kit, pic):
    """Laboratory bench along the back wall with drawers, reagent shelf and the great still."""
    m = kit.metals()
    wood, br = m["nussbaum"], m["messing"]
    x0, x1, zb, zf, t = -1.28, 0.84, Z0 + 0.012, Z0 + 0.60, -0.02
    tile = tex("long_white_tiles", size=1.0, sat=0.3, tint=(0.42, 0.50, 0.48), rough=(0.7, 0.10), name="kacheln", px=1024)
    r.box("lb_platte", (x0, t - 0.035, zb), (x1, t, zf + 0.03), tile, "x", 0.004)
    r.box("lb_kante", (x0 - 0.012, t - 0.050, zf + 0.030), (x1 + 0.012, t + 0.004, zf + 0.048), wood, "x", 0.005)
    r.box("lb_kante_l", (x0 - 0.018, t - 0.050, zb), (x0, t + 0.004, zf + 0.030), wood, "z", 0.005)
    r.box("lb_kante_r", (x1, t - 0.050, zb), (x1 + 0.018, t + 0.004, zf + 0.030), wood, "z", 0.005)
    r.box("lb_korpus", (x0 + 0.02, Y0 + 0.07, zb), (x1 - 0.02, t - 0.036, zf - 0.016), wood, "x", 0.003)
    r.box("lb_sockel", (x0 + 0.05, Y0, zb), (x1 - 0.05, Y0 + 0.07, zf - 0.06), plain("sockel_dunkel", (0.02, 0.017, 0.015), 0.7), "x", 0.002)
    r.box("spritzschutz", (x0, t, Z0 + 0.003), (x1, t + 0.13, Z0 + 0.016), tile, "x", 0.002)
    n = 5
    w = (x1 - x0 - 0.04) / n
    for i in range(n):
        a = x0 + 0.02 + i * w
        for j, (lo, hi) in enumerate(((-0.215, -0.062), (-0.375, -0.222), (Y0 + 0.08, -0.382))):
            open_ = 0.055 if (i, j) == (3, 0) else 0.0
            r.box(f"lade{i}{j}", (a + 0.004, lo, zf - 0.016), (a + w - 0.004, hi, zf + 0.004 + open_), wood, "x" if j < 2 else "y", 0.004)
            r.box(f"fuellung{i}{j}", (a + 0.035, lo + 0.03, zf + 0.0045 + open_), (a + w - 0.035, hi - 0.03, zf + 0.0075 + open_), wood, "x" if j < 2 else "y", 0.002)
            if open_:
                r.box("lade_kasten", (a + 0.012, lo + 0.012, zf - 0.02), (a + w - 0.012, hi - 0.03, zf - 0.015 + open_), wood, "z", 0.001)
            y = (lo + hi) / 2 if j < 2 else hi - 0.10
            kx = a + w / 2 if j < 2 else a + (0.06 if i % 2 else w - 0.06)
            r.lathe("knopf", [(0.004, 0), (0.005, 0.010), (0.012, 0.016), (0.013, 0.022), (0.008, 0.027), (0, 0.028)], br, (kx, y, zf + (0.007 if j < 2 else 0.0045) + open_), roll=90, n=14)
    # reagent shelves: glass boards on brass posts, light strip behind the bottles
    for i, y in enumerate((0.275, 0.515)):
        r.glass(r.box(f"glasbord{i}", (x0 + 0.02, y - 0.010, Z0 + 0.03), (x1 - 0.02, y, Z0 + 0.19), kit.edge, "x", 0.0))
        r.tube(f"reling{i}", [(x0 + 0.03, y + 0.035, Z0 + 0.186), (x1 - 0.03, y + 0.035, Z0 + 0.186)], 0.003, br, smooth_path=False)
        for x in (x0 + 0.03, (x0 + x1) / 2, x1 - 0.03):
            r.box(f"traeger{i}{x:.1f}", (x - 0.008, y - 0.024, Z0 + 0.004), (x + 0.008, y - 0.0105, Z0 + 0.19), br, "z", 0.003, "props")
            r.tube(f"stab{i}{x:.1f}", [(x, y - 0.012, Z0 + 0.186), (x, y + 0.045, Z0 + 0.186)], 0.004, br, smooth_path=False)
    for x in (x0 + 0.03, (x0 + x1) / 2, x1 - 0.03):
        r.box(f"schiene{x:.1f}", (x - 0.011, 0.15, Z0 + 0.003), (x + 0.011, 0.60, Z0 + 0.012), br, "y", 0.002, "props")
    # glowing tubes under the boards
    for i, (y, c) in enumerate(((0.252, AMBER), (0.492, TEAL))):
        kit.lit(r.tube(f"leuchtstab{i}", [(x0 + 0.10, y, Z0 + 0.045), (x1 - 0.10, y, Z0 + 0.045)], 0.0055, kit.glow.mat, None, smooth_path=False), tuple(v * 0.42 for v in c))
        for x in (x0 + 0.085, x1 - 0.085):
            r.lathe("endkappe", [(0, -0.018), (0.009, -0.016), (0.009, 0.016), (0, 0.018)], br, (x, y, Z0 + 0.045), pitch=90, n=12)
    liqs = ("teal", "bernstein", "gruen", "rot", None, None, "teal", None, "honig")
    k = 0
    for i, y in enumerate((0.275, 0.515)):
        x = x0 + 0.075
        while x < x1 - 0.06:
            rad = r.rng.choice((0.024, 0.028, 0.028, 0.033, 0.038))
            h = rad * r.rng.uniform(3.3, 4.6)
            if i == 0:
                h = min(h, 0.150)
            braun = r.rng.random() < 0.42
            if not (r.rng.random() < 0.10):
                kit.bottle((x + rad, y, Z0 + 0.115 + r.rng.uniform(-0.012, 0.012)), rad, h, "braun" if braun else "klar", None if braun else liqs[k % len(liqs)], r.rng.uniform(0.25, 0.58),
                           (f"etikett{k % 16}", pic[f"etikett{k % 16}"]) if r.rng.random() < 0.85 else None, r.rng.uniform(-16, 16), "kork" if r.rng.random() < 0.3 else "glas")
                k += 1
            x += 2 * rad + r.rng.uniform(0.008, 0.03)
    return t, zf


def still(r, kit, t, pic):
    """Tea by distillation: burner → flask → coil → flask → cup. Everything stands on the bench at height t."""
    m = kit.metals()
    br, cu, iron = m["messing"], m["kupfer"], m["eisen"]
    z = Z0 + 0.40
    chrome = plain("chrom", (0.55, 0.55, 0.54), 0.25, 1.0)
    # burner, tripod, gauze, boiling flask
    x = -1.02
    r.lathe("brenner", [(0, 0), (0.042, 0), (0.044, 0.006), (0.030, 0.014), (0.012, 0.020), (0.010, 0.030), (0.014, 0.034), (0.014, 0.046), (0.009, 0.050), (0.009, 0.120), (0.011, 0.122), (0.011, 0.130), (0.0085, 0.130)], br, (x, t, z), n=24)
    kit.lit(r.lathe("flamme", [(0.007, 0.131), (0.0105, 0.142), (0.009, 0.162), (0.004, 0.185), (0, 0.196)], kit.glow.mat, (x, t, z), n=12, lm=None), (0.08, 0.30, 0.95))
    kit.lit(r.lathe("flamme_kern", [(0.0045, 0.131), (0.005, 0.142), (0.003, 0.155), (0, 0.164)], kit.glow.mat, (x, t, z), n=10, lm=None), (0.35, 0.85, 1.0))
    kit.ring("dreibein_ring", (x, t + 0.205, z), 0.062, 0.0045, iron, n=28, k=6)
    for a in (30, 150, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        kit.rod("dreibein", (x + 0.062 * c, t + 0.205, z + 0.062 * s), (x + 0.082 * c, t, z + 0.082 * s), 0.004, iron, 8)
    r.box("drahtnetz", (x - 0.062, t + 0.2095, z - 0.062), (x + 0.062, t + 0.2115, z + 0.062), tex("rusty_metal_grid", size=0.35, metal=0.8, name="netz", px=256), "x", 0.0, "props")
    top = kit.round_flask((x, t + 0.2115 + 0.074, z), 0.074, 0.085, 0.015, 0.52, "bernstein")
    kit.cork((x, top - 0.008, z), 0.0145)
    # stand with clamp
    r.box("stativ_fuss", (x - 0.06, t, z - 0.20), (x + 0.10, t + 0.016, z - 0.11), iron, "x", 0.004, "props")
    kit.rod("stativ", (x + 0.0, t + 0.016, z - 0.155), (x + 0.0, t + 0.56, z - 0.155), 0.0055, chrome)
    kit.rod("klemme", (x, t + 0.405, z - 0.165), (x, t + 0.405, z - 0.022), 0.0045, chrome, 8)
    kit.ring("klemmring", (x, t + 0.405, z), 0.0185, 0.0035, chrome, n=20, k=6)
    r.lathe("muffe", [(0, -0.014), (0.013, -0.013), (0.013, 0.013), (0, 0.014)], br, (x, t + 0.405, z - 0.155), roll=90, n=10)
    # vapour pipe to the condenser
    cx = -0.66
    r.glass(r.tube("dampfrohr", [(x, top - 0.02, z), (x, top + 0.05, z), (x + 0.05, top + 0.10, z), (cx - 0.05, top + 0.10, z), (cx, top + 0.055, z), (cx, top - 0.03, z)], 0.0055, kit.edge, None, n=10))
    # condenser: water jacket with a copper coil inside, on its own stand
    cy0, cy1 = t + 0.16, top + 0.0
    r.box("stativ2_fuss", (cx - 0.075, t, z - 0.17), (cx + 0.075, t + 0.018, z + 0.03), iron, "x", 0.004, "props")
    kit.rod("stativ2", (cx - 0.055, t + 0.018, z - 0.10), (cx - 0.055, cy1 + 0.09, z - 0.10), 0.006, chrome)
    for y in (cy0 + 0.05, cy1 - 0.05):
        kit.rod("klemme2", (cx - 0.055, y, z - 0.11), (cx - 0.025, y, z - 0.035), 0.0045, chrome, 8)
        kit.ring("klemmring2", (cx, y, z), 0.0435, 0.004, chrome, n=28, k=6)
    R = 0.040
    kit._glass("kuehlmantel", [(0.010, cy0 - t - 0.012), (R * 0.8, cy0 - t - 0.004), (R, cy0 - t + 0.010), (R, cy1 - t - 0.012), (R * 0.75, cy1 - t), (0.010, cy1 - t + 0.006)], (cx, t, z), n=28)
    kit.helix("kuehlschlange", (cx, cy0 + 0.012, z), 0.026, 0.0125, (cy1 - cy0 - 0.03) / 0.0125, 0.0035, cu, z and 18, 6)
    r.glass(r.tube("wasser_zu", [(cx + R, cy0 + 0.03, z), (cx + 0.09, cy0 + 0.03, z), (cx + 0.14, cy0 - 0.04, z - 0.05), (cx + 0.16, t + 0.02, z - 0.16), (cx + 0.22, t + 0.007, z - 0.25)], 0.006, plain("schlauch", (0.30, 0.10, 0.05), 0.6, alpha=0.9), None))
    kit._glass("tropfrohr", [(0.0055, -0.055), (0.0055, 0.0)], (cx, cy0 - 0.010, z), kit.edge, n=10)
    kit.erlenmeyer((cx, t + 0.018, z), 0.045, 0.088, 0.62, "teal")
    # siphon to the second round flask and from there to the cup
    fx = -0.36
    fz = z + 0.02
    kit.ring("korkring", (fx, t + 0.012, fz), 0.036, 0.012, plain("kork", (0.42, 0.26, 0.14), 0.9), n=28, k=8)
    ftop = kit.round_flask((fx, t + 0.012 + 0.084, fz), 0.080, 0.075, 0.016, 0.60, "teal")
    r.glass(r.tube("heber", [(cx + 0.004, t + 0.05, z), (cx + 0.006, t + 0.14, z + 0.006), (cx + 0.06, t + 0.205, z + 0.03), (fx - 0.06, ftop + 0.045, fz + 0.012), (fx, ftop + 0.030, fz), (fx, ftop - 0.10, fz)], 0.0042, kit.edge, None, n=8))
    r.ph("tea_set_01", (fx + 0.185, t, z + 0.075), yaw=24, pick=["saucer_circular_03"], name="untertasse")
    r.ph("tea_set_01", (fx + 0.185, t + 0.0085, z + 0.075), yaw=-35, pick=["cup_small_01"], name="tasse")
    r.glass(r.tube("auslauf", [(fx + 0.004, t + 0.11, fz), (fx + 0.012, ftop + 0.03, fz + 0.006), (fx + 0.06, ftop + 0.055, fz + 0.03), (fx + 0.15, ftop + 0.01, z + 0.07), (fx + 0.183, t + 0.12, z + 0.073), (fx + 0.185, t + 0.085, z + 0.075)], 0.0042, kit.edge, None, n=8))
    # rack, beakers, funnel, small things
    kit.tube_rack(-0.02, t, z - 0.06, [("teal", 0.62), ("teal", 0.45), ("gruen", 0.55), ("honig", 0.38), ("bernstein", 0.6), None, ("rot", 0.3)], 6)
    kit.beaker((0.17, t, z + 0.10), 0.034, 0.085, 0.45, "bernstein")
    kit.erlenmeyer((-0.80, t, z + 0.15), 0.038, 0.105, 0.35, "gruen", True)
    kit.erlenmeyer((-1.17, t, z + 0.13), 0.050, 0.14, 0.30, "honig")
    kit.beaker((-0.50, t, z + 0.15), 0.026, 0.062, 0.5, "rot")
    r.lathe("pillenglas", [(0, 0), (0.017, 0), (0.017, 0.030), (0.012, 0.036), (0, 0.036)], plain("bakelit", (0.020, 0.014, 0.011), 0.32), (0.10, t, z + 0.16), n=16)
    kit.picture("tee", pic["tee"], (-0.235, t + 0.0012, z + 0.185), 0.105, yaw=-12, roll=-90, curl=0.003)
    return z


def electronics(r, kit, t, pic):
    """Right half of the bench: oscilloscope, valve amplifier, induction coil, meter."""
    m = kit.metals()
    br, cu = m["messing"], m["kupfer"]
    z = Z0 + 0.32
    o = r.ph("vintage_spacecraft_instrument", (0.60, t, z), yaw=-8, tris=9000, px=1.5, name="oszilloskop")
    b = o["box"]
    M = Matrix.Translation(((b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2)) @ env.rot(-8)
    # tube face over the scan's blind screen (screen centre measured on the model: −6,6 cm, 13,4 cm, front 9,0 cm)
    kit.oszi = M
    vs, fs, uv = [M @ Vector((-0.0655, 0.1345, 0.0885))], [], []
    n = 36
    for i in range(n):
        w = 2 * math.pi * i / n
        vs.append(M @ Vector((-0.0655 + 0.071 * math.cos(w), 0.1345 + 0.071 * math.sin(w), 0.0850)))
    for i in range(n):
        j = (i + 1) % n
        fs.append((0, 1 + i, 1 + j))
        uv += [(0.5, 0.5)] + [(0.5 + 0.5 * math.cos(2 * math.pi * q / n), 0.5 + 0.5 * math.sin(2 * math.pi * q / n)) for q in (i, j)]
    kit.glowing(r.mesh("bildroehre", vs, fs, kit.glow.mat, uv, None, True), kit.glow.add("crt", labor_bilder.crt(420)))
    # valve amplifier on a brass chassis
    L = Local(r, (0.30, t, z + 0.16), 10)
    L.box("chassis", (-0.085, 0.004, -0.05), (0.085, 0.050, 0.05), br, "x", 0.004)
    for sx in (-1, 1):
        for sz in (-1, 1):
            L.lathe("fuesschen", [(0, 0), (0.007, 0), (0.007, 0.004), (0, 0.004)], plain("gummi", (0.02, 0.02, 0.02), 0.8), (sx * 0.07, 0, sz * 0.035), n=10)
    for i, (x, zz, h) in enumerate(((-0.058, 0.012, 0.085), (-0.012, 0.012, 0.085), (0.036, -0.012, 0.105))):
        kit.valve(L.p(x, 0.050, zz), h, 0.0165)
    L.box("trafo", (-0.075, 0.050, -0.042), (-0.030, 0.092, -0.014), m["eisen"], "x", 0.003)
    for i in range(3):
        L.lathe("drehknopf", [(0.010, 0), (0.0105, 0.010), (0.009, 0.013), (0, 0.013)], plain("bakelit", (0.020, 0.014, 0.011), 0.32), (-0.05 + 0.05 * i, 0.027, 0.05), roll=90, n=16)
    # induction coil lying on two walnut blocks, behind the amplifier
    c = Vector((0.27, t, z - 0.07))
    for s in (-1, 1):
        r.box(f"wange{s}", (c.x + s * 0.082 - 0.008, t + 0.02, c.z - 0.045), (c.x + s * 0.082 + 0.008, t + 0.115, c.z + 0.045), m["nussbaum"], "y", 0.003, "props")
        kit.rod("funkenstab", (c.x + s * 0.045, t + 0.112, c.z), (c.x + s * 0.045, t + 0.165, c.z), 0.0022, br, 8)
        kit.ball("funkenkugel", (c.x + s * 0.045, t + 0.170, c.z), 0.0085, br, nu=16, nv=10)
        kit.rod("funkenarm", (c.x + s * 0.045, t + 0.170, c.z), (c.x + s * 0.012, t + 0.170, c.z), 0.0016, br, 6)
    r.box("grundbrett", (c.x - 0.115, t, c.z - 0.06), (c.x + 0.115, t + 0.02, c.z + 0.06), m["nussbaum"], "x", 0.004, "props")
    kit.helix("spule", (c.x - 0.072, t + 0.068, c.z), 0.034, 0.0042, 34, 0.0021, cu, 20, 5, axis="x")
    r.lathe("spulenkern", [(0, -0.074), (0.032, -0.074), (0.032, 0.074), (0, 0.074)], plain("bakelit", (0.020, 0.014, 0.011), 0.32), (c.x, t + 0.068, c.z), pitch=90, n=20)
    r.ph("retro_multimeter", (0.76, t, z + 0.215), yaw=-26, scale=0.85, name="messgeraet")


def switchboard(r, kit, pic):
    """Slate switchboard right of the bench: dials, knife switches, honest labels."""
    m = kit.metals()
    br, cu, iron = m["messing"], m["kupfer"], m["eisen"]
    slate = tex("scuffed_cement", size=1.3, sat=0.0, tint=(0.20, 0.225, 0.23), rough=(0.4, 0.25), name="schiefer", px=512)
    w, z = 1.16, Z0 + 0.16
    L = Local(r, (1.56, 0, z), 0)
    L.box("st_tafel_o", (-w / 2, 0.135, -0.03), (w / 2, 1.00, 0), slate, "x", 0.005)
    L.box("st_tafel_u", (-w / 2, Y0 + 0.16, -0.03), (w / 2, 0.128, 0), slate, "x", 0.005)
    for s in (-1, 1):
        L.box(f"st_pfosten{s}", (s * (w / 2 + 0.018) - 0.018, Y0, -0.045), (s * (w / 2 + 0.018) + 0.018, 1.06, 0.012), iron, "y", 0.004)
        for y in (0.93, 0.20, 0.06, -0.62):
            L.lathe("st_bolzen", [(0.013, 0), (0.012, 0.007), (0.006, 0.011), (0, 0.012)], br, (s * (w / 2 - 0.035), y, 0), roll=90, n=12)
        r.box(f"st_anker{s}", (1.56 + s * (w / 2 + 0.018) - 0.012, 0.86, Z0), (1.56 + s * (w / 2 + 0.018) + 0.012, 0.90, z - 0.045), iron, "z", 0.003, "props")
    L.box("st_kopf", (-w / 2 - 0.05, 1.06, -0.055), (w / 2 + 0.05, 1.095, 0.025), iron, "x", 0.005)
    D = kit.dial_image
    big = (("volt", D(300, 0, 500, 100, 5, "V", 0.62, (0.8, 1.0), title="SPANNUNG")), ("ampere", D(300, 0, 60, 10, 5, "A", 0.36, (0.75, 1.0), title="STROM")),
           ("uebermut", D(300, 0, 10, 1, 4, "Ü", 0.93, (0.55, 1.0), title="ÜBERMUT")))
    for i, (k, im) in enumerate(big):
        kit.dial(k, im, L.p(-0.365 + 0.365 * i, 0.815, 0), 0.118, 0, depth=0.045)
    small = (("temp", D(200, 0, 100, 20, 4, "°C", 0.3, title="KELLER", face=TEAL2)), ("kaffee", D(200, 0, 100, 25, 5, "%", 0.12, (0, 0.2), title="KAFFEE")),
             ("zeit", D(200, 0, 12, 3, 3, "h", 0.86, title="WACH SEIT", face=TEAL2)), ("laerm", D(200, 0, 90, 30, 6, "dB", 0.55, (0.66, 1.0), title="NACHBAR")))
    for i, (k, im) in enumerate(small):
        kit.dial(k, im, L.p(-0.42 + 0.28 * i, 0.565, 0), 0.068, 0, depth=0.032)
    cols = [AMBER, AMBER, TEAL, (1.0, 0.08, 0.03), AMBER, TEAL, AMBER, (1.0, 0.08, 0.03), TEAL]
    for i, c in enumerate(cols):
        kit.jewel(L.p(-0.44 + 0.11 * i, 0.440, 0), c, 0.011, off=i in (2, 6))
    # knife switches with enamel labels
    red = plain("griff_rot", (0.28, 0.02, 0.012), 0.35)
    black = plain("bakelit", (0.020, 0.014, 0.011), 0.32)
    for i in range(6):
        x, up = -0.44 + 0.176 * i, i != 4
        L.box("ms_sockel", (x - 0.045, 0.215, 0.0005), (x + 0.045, 0.400, 0.014), plain("porzellan", (0.62, 0.60, 0.54), 0.25), "y", 0.004)
        for q in (-0.020, 0.020):
            L.box("ms_klemme", (x + q - 0.006, 0.235, 0.014), (x + q + 0.006, 0.262, 0.036), cu, "y", 0.002)
            L.box("ms_klemme2", (x + q - 0.006, 0.350, 0.014), (x + q + 0.006, 0.374, 0.036), cu, "y", 0.002)
            a, b = L.p(x + q, 0.250, 0.028), L.p(x + q, 0.250 + (0.135 if up else 0.080), 0.030 if up else 0.128)
            kit.sweep("ms_messer", [a, b], (0, 0.1, 1) if up else (0, 1, 0.6), kit.rect(0.004, 0.014, base=-0.007), cu, lm="props")
        a = L.p(x, 0.250 + (0.135 if up else 0.080), 0.030 if up else 0.128)
        kit.rod("ms_quer", a + Vector((-0.026, 0, 0)), a + Vector((0.026, 0, 0)), 0.005, black, 8)
        d = (Vector((0, 0.135, 0.002)) if up else Vector((0, 0.080, 0.100))).normalized()
        L.r.tube("ms_griff", [a, a + d * 0.012, a + d * 0.055], lambda q: 0.0055 + 0.0055 * math.sin(math.pi * min(1, q * 0.9 + 0.1)), red if i == 2 else black, n=12, smooth_path=True)
        key = f"schild{i}" if i < 4 else "schild5" if i == 5 else "schild4"
        kit.picture(key, pic[key], L.p(x, 0.180, 0.0025), 0.155 if i in (1, 2) else 0.128, curl=0, seg=1)
    # lower panel: rheostat, sockets, plugs with cloth cables
    c = L.p(0.33, -0.12, 0)
    for i in range(26):
        a = math.radians(-125 + 250 * i / 25)
        L.lathe("kontakt", [(0.008, 0), (0.008, 0.005), (0.006, 0.007), (0, 0.007)], cu, (0.33 + 0.125 * math.sin(a), -0.12 + 0.125 * math.cos(a), 0), roll=90, n=10)
    L.lathe("nabe", [(0.030, 0), (0.030, 0.012), (0.018, 0.022), (0, 0.022)], black, (0.33, -0.12, 0), roll=90, n=24)
    a = math.radians(-60)
    kit.sweep("schleifer", [c + Vector((0, 0, 0.016)), c + Vector((0.125 * math.sin(a), 0.125 * math.cos(a), 0.012))], (0, 0, 1), kit.rect(0.014, 0.004), br, lm="props")
    kit.rod("schleifergriff", c + Vector((0.07 * math.sin(a), 0.07 * math.cos(a), 0.018)), c + Vector((0.07 * math.sin(a), 0.07 * math.cos(a), 0.055)), 0.009, black, 14)
    kit.picture("schild6", pic["schild6"], L.p(0.33, -0.30, 0.0025), 0.20, curl=0, seg=1)
    plugs = []
    for j in range(3):
        for i in range(6):
            x, y = -0.47 + 0.095 * i, 0.03 - 0.095 * j
            L.lathe("buchse", [(0.013, 0), (0.013, 0.006), (0.009, 0.008), (0.006, 0.008), (0.006, 0.001), (0, 0.001)], br, (x, y, 0), roll=90, n=14)
            plugs.append((x, y))
    cab = [plain("kabel_petrol", (0.02, 0.13, 0.13), 0.8), plain("kabel_ocker", (0.45, 0.20, 0.035), 0.8), plain("textilkabel", (0.10, 0.045, 0.025), 0.9), plain("kabel_rot", (0.30, 0.035, 0.02), 0.8)]
    for n, (i, j) in enumerate(((0, 9), (2, 13), (4, 16), (7, 11), (6, 15), (1, 5))):
        (xa, ya), (xb, yb) = plugs[i], plugs[j]
        s = 0.05 + 0.02 * n
        for x, y in ((xa, ya), (xb, yb)):
            L.lathe("stecker", [(0.0055, 0.004), (0.008, 0.012), (0.008, 0.034), (0.004, 0.042), (0, 0.042)], black, (x, y, 0), roll=90, n=10)
        L.tube("steckkabel", [(xa, ya, 0.040), (xa, ya - 0.02, 0.058), ((xa + xb) / 2, min(ya, yb) - s, 0.070 + 0.006 * n), (xb, yb - 0.02, 0.058), (xb, yb, 0.040)], 0.0036, cab[n % 4], n=6)
    kit.jewel(L.p(-0.47, -0.32, 0), (1.0, 0.08, 0.03), 0.013)
    kit.jewel(L.p(-0.40, -0.32, 0), TEAL, 0.013)
    kit.picture("schild7", pic["schild7"], L.p(-0.20, -0.33, 0.0025), 0.17, curl=0, seg=1)
    for i in range(8):                                                # fuses
        x = -0.40 + 0.115 * i
        L.lathe("sicherung", [(0.026, 0), (0.026, 0.020), (0.018, 0.026), (0.018, 0.040), (0.014, 0.046), (0, 0.046)], plain("porzellan", (0.62, 0.60, 0.54), 0.25), (x, -0.47, 0), roll=90, n=18)
    # cable bundle from the top into the vault, clamps at the wall
    for i in range(7):
        x = 1.25 + 0.022 * i
        r.tube(f"strang{i}", [(x, 1.095, z - 0.02), (x, 1.20, z - 0.03), (x - 0.02 * i + 0.03, 1.40 + 0.01 * i, z - 0.05 + 0.006 * (i % 3)), (x + 0.15, vault_y(1.4) + 0.05, z - 0.02)], 0.0085, cab[i % 4] if i % 3 == 0 else plain("bleikabel", (0.10, 0.11, 0.115), 0.55, 0.4), n=7)


# ------------------------------------------------------------- right and left side

def coil(r, kit, pic):
    """The lightning coil in the back right corner. Hums in F sharp."""
    m = kit.metals()
    cu, br, wood = m["kupfer"], m["messing"], m["nussbaum"]
    x, z = 2.62, -1.25
    b, yt = 0.31, Y0 + 0.46
    r.box("bs_kasten", (x - b, Y0 + 0.05, z - b), (x + b, yt, z + b), wood, "x", 0.008, "props")
    r.box("bs_deckel", (x - b - 0.02, yt, z - b - 0.02), (x + b + 0.02, yt + 0.03, z + b + 0.02), wood, "x", 0.008, "props")
    for sx in (-1, 1):
        for sz in (-1, 1):
            r.lathe("bs_fuss", [(0, 0), (0.022, 0), (0.030, 0.02), (0.028, 0.05), (0, 0.05)], br, (x + sx * (b - 0.05), Y0, z + sz * (b - 0.05)), n=16)
    for i in range(4):                                                # louvres in the front
        r.box(f"bs_schlitz{i}", (x - 0.17, Y0 + 0.13 + 0.05 * i, z + b), (x + 0.17, Y0 + 0.155 + 0.05 * i, z + b + 0.012), br, "x", 0.003, "props")
        r.box(f"bs_schlitz_s{i}", (x - b - 0.012, Y0 + 0.13 + 0.05 * i, z - 0.17), (x - b, Y0 + 0.155 + 0.05 * i, z + 0.17), br, "z", 0.003, "props")
    y = yt + 0.03
    for k in range(4):
        a = math.radians(45 + 90 * k)
        d = Vector((math.cos(a), 0, math.sin(a)))
        c = Vector((x, y + 0.022, z))
        kit.sweep(f"bs_steg{k}", [c + d * 0.13, c + d * 0.31], (0, 1, 0), kit.rect(0.03, 0.044, 0.004, base=-0.022), wood, lm="props")
    pts = []
    for i in range(7 * 32 + 1):
        a = 2 * math.pi * i / 32
        q = 0.165 + 0.019 * i / 32
        pts.append((x + q * math.cos(a), y + 0.051, z + q * math.sin(a)))
    r.tube("bs_primaer", pts, 0.0068, cu, n=8, smooth_path=False)
    h = 0.98
    r.lathe("bs_sockel", [(0.125, 0), (0.125, 0.02), (0.108, 0.03), (0.108, 0.05), (0, 0.05)], plain("bakelit", (0.020, 0.014, 0.011), 0.32), (x, y, z), n=32)
    core = tex("rust_coarse_01", size=0.45, tint=(1.25, 0.55, 0.32), sat=0.4, contrast=0.5, metal=0.6, rough=(0.5, 0.2), name="lackdraht", px=256)
    r.lathe("bs_kern", [(0.0935, 0.05), (0.0935, h)], core, (x, y, z), n=40)
    kit.helix("bs_wicklung", (x, y + 0.055, z), 0.096, 0.0088, (h - 0.06) / 0.0088, 0.0042, cu, 26, 5)
    r.lathe("bs_kappe", [(0.108, h), (0.108, h + 0.02), (0.03, h + 0.03), (0.022, h + 0.075), (0, h + 0.075)], br, (x, y, z), n=32)
    alu = plain("aluminium", (0.62, 0.63, 0.63), 0.22, 1.0)
    kit.ring("bs_torus", (x, y + h + 0.115, z), 0.195, 0.062, alu, n=56, k=18)
    r.lathe("bs_teller", [(0, -0.012), (0.14, -0.010), (0.14, 0.010), (0, 0.012)], alu, (x, y + h + 0.115, z), n=36)
    kit.rod("bs_spitze", (x - 0.25, y + h + 0.125, z + 0.03), (x - 0.36, y + h + 0.155, z + 0.05), 0.003, br, 8)
    kit.ball("bs_kugel", (x - 0.363, y + h + 0.156, z + 0.0505), 0.011, br, nu=16, nv=10)
    kit.picture("schild7b", pic["schild7"], (x - b - 0.0025, Y0 + 0.40, z), 0.20, yaw=-90, curl=0, seg=1)
    kit.picture("schild7c", pic["schild7"], (x, Y0 + 0.40, z + b + 0.0025), 0.20, curl=0, seg=1)


def calculator(r, kit, pic):
    """Zwirbel Rechner II: valves, lamps, keys, and a paper tape that went on all night. Right wall, faces −x."""
    m = kit.metals()
    br, wood, iron = m["messing"], m["nussbaum"], m["eisen"]
    pet = tex("blue_metal_plate", size=1.6, sat=0.5, tint=(0.32, 0.62, 0.55), rough=(0.6, 0.18), metal=0.0, name="hammerschlag", px=1024)
    black = plain("bakelit", (0.020, 0.014, 0.011), 0.32)
    L = Local(r, (2.60, 0, 0.32), -90)                                # x along the front (towards +z), z into the room
    w = 1.72
    a = w / 2
    L.box("re_sockel", (-a + 0.03, Y0, -0.42), (a - 0.03, Y0 + 0.08, -0.04), black, "x", 0.003)
    L.box("re_unten", (-a, Y0 + 0.08, -0.44), (a, -0.20, 0.0), pet, "x", 0.008)
    L.box("re_rueck", (-a + 0.032, -0.20, -0.437), (a - 0.032, 0.60, -0.40), pet, "x", 0.003)
    for s in (-1, 1):
        L.box(f"re_wange{s}", (s * a - (0.03 if s > 0 else 0), -0.20, -0.44), (s * a + (0.03 if s < 0 else 0), 0.60, 0.0), pet, "y", 0.006)
        L.box(f"re_leiste{s}", (s * (a - 0.015) - 0.015, -0.20, 0.0), (s * (a - 0.015) + 0.015, 0.60, 0.012), br, "y", 0.003)
    L.box("re_deckel", (-a - 0.015, 0.60, -0.45), (a + 0.015, 0.63, 0.02), wood, "x", 0.006)
    L.box("re_oben", (-a + 0.03, 0.335, -0.06), (a - 0.03, 0.60, -0.015), pet, "x", 0.003)
    kit.picture("typ", pic["typ"], L.p(0, 0.565, -0.012), 0.27, yaw=-90, curl=0, seg=1)
    for s in (-1, 1):
        rect = kit.glow.add(f"lampenfeld{s}", cached(r.work / f"lampenfeld{s}.pkl", labor_bilder.__file__, lambda s=s: labor_bilder.lampfield(14, 5, (448, 160), 5 + s)))
        c = L.p(s * 0.42, 0.440, -0.0140)
        o = r.mesh("lampenfeld", [c + env.rot(-90) @ Vector((x, y, 0)) for x, y in ((-0.28, -0.08), (0.28, -0.08), (0.28, 0.08), (-0.28, 0.08))], [(0, 1, 2, 3)], kit.glow.mat, [(0, 0), (1, 0), (1, 1), (0, 1)], None)
        kit.glowing(o, rect)
        for n, lo, hi in (("o", (-0.295, 0.08, 0), (0.295, 0.094, 0.012)), ("u", (-0.295, -0.094, 0), (0.295, -0.08, 0.012)), ("l", (-0.295, -0.08, 0), (-0.28, 0.08, 0.012)), ("r", (0.28, -0.08, 0), (0.295, 0.08, 0.012))):
            L.box(f"lf_{n}{s}", (s * 0.42 + lo[0], 0.440 + lo[1], -0.0145 + lo[2]), (s * 0.42 + hi[0], 0.440 + hi[1], -0.0145 + hi[2]), br, "x", 0.002)
    kit.dial("rechner1", kit.dial_image(220, 0, 1, 0.5, 5, "", 0.53, title="JA / NEIN"), L.p(0, 0.445, -0.015), 0.075, -90, depth=0.03)
    # valve bay
    L.box("re_boden", (-a + 0.03, -0.20, -0.40), (a - 0.03, -0.185, 0.0), iron, "x", 0.003)
    L.box("re_stufe", (-a + 0.03, -0.185, -0.40), (a - 0.03, -0.09, -0.20), iron, "x", 0.004)
    L.box("re_blende", (-a + 0.03, 0.305, -0.10), (a - 0.03, 0.335, 0.0), br, "x", 0.004)
    for row, (y, z, off) in enumerate(((-0.185, -0.085, 0.0), (-0.090, -0.27, 0.06))):
        for i in range(13):
            if (row, i) in ((0, 4), (1, 9)):
                continue                                              # two sockets are empty: the calculator is in two minds
            q = L.p(-0.74 + 0.1225 * i + off * 0.5, y, z)
            kit.valve(q, 0.150 if (i + row) % 4 else 0.185, 0.0255, 1.0 if (i * 7 + row) % 5 else 0.25)
    for i in range(13):
        x = -0.74 + 0.1225 * i
        L.tube("anodendraht", [(x, -0.02, -0.085), (x + 0.02, 0.10, -0.12), (x + 0.03, 0.24, -0.16), (x + 0.03, 0.31, -0.16)], 0.0018, kit_wire(i), n=5)
    # keyboard desk
    L.box("re_pult", (-0.40, -0.235, 0.0), (0.40, -0.205, 0.26), wood, "x", 0.006)
    kit.sweep("re_tastblech", [L.p(-0.36, -0.205, 0.13), L.p(0.10, -0.205, 0.13)], (0, 1, 0), [(-0.10, 0), (0.10, 0), (0.10, 0.075), (-0.10, 0.025)], pet, lm="props", sharp=20)
    for j in range(4):
        for i in range(10):
            x, k = -0.335 + 0.043 * i + 0.012 * (j % 2), 0.205 - 0.046 * j
            y = -0.205 + 0.025 + (0.23 - k) / 0.20 * 0.05
            L.lathe("taste", [(0.003, -0.004), (0.003, 0.012), (0.0135, 0.014), (0.0145, 0.018), (0.012, 0.021), (0, 0.0205)], plain("taste_creme", (0.55, 0.50, 0.38), 0.4) if (i + 3 * j) % 11 else plain("griff_rot", (0.28, 0.02, 0.012), 0.35), (x, y, k), n=12)
    # tape printer with the night's output
    L.box("re_drucker", (0.16, -0.205, 0.05), (0.36, -0.105, 0.21), black, "x", 0.012)
    L.lathe("re_rolle", [(0, -0.030), (0.045, -0.030), (0.045, 0.030), (0, 0.030)], plain("papierrolle", (0.72, 0.68, 0.56), 0.9), (0.26, -0.062, 0.12), pitch=90, n=28)
    rect = kit.paper.add("streifen", pic["streifen"])
    path = [(0.26, -0.120, 0.212), (0.26, -0.150, 0.262), (0.26, -0.24, 0.285), (0.255, -0.45, 0.290), (0.25, -0.70, 0.30), (0.245, -0.86, 0.33), (0.24, -0.893, 0.40), (0.22, -0.880, 0.50), (0.20, -0.892, 0.60),
            (0.15, -0.86, 0.68), (0.12, -0.80, 0.64), (0.12, -0.80, 0.56), (0.10, -0.87, 0.52), (0.06, -0.889, 0.60), (0.0, -0.891, 0.72), (-0.08, -0.889, 0.80)]
    P = _smooth([L.p(*q) for q in path], 6)
    vs, fs, uv, run = [], [], [], [0.0]
    for p, q in zip(P, P[1:]):
        run.append(run[-1] + (q - p).length)
    side = env.rot(-90) @ Vector((1, 0, 0))
    for i, p in enumerate(P):
        t = i / (len(P) - 1)
        s = (side + Vector((0.5 * t * t, 0, 0))).normalized() * 0.029
        vs += [p - s, p + s]
    for i in range(len(P) - 1):
        fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        v0, v1 = 1 - run[i] / run[-1], 1 - run[i + 1] / run[-1]
        uv += [(0, v0), (1, v0), (1, v1), (0, v1)]
    o = kit.to_sheet(r.mesh("papierstreifen", vs, fs, kit.paper.mat, uv, "props", True, sharp=180), kit.paper, rect)
    # lower cabinet: louvre doors, patch field, feet cables
    for i in range(3):
        cx = -0.57 + 0.57 * i
        L.box(f"re_tuer{i}", (cx - 0.265, Y0 + 0.12, 0.0), (cx + 0.265, -0.26, 0.012), pet, "x", 0.004)
        for k in range(7):
            L.box("re_lamelle", (cx - 0.20, Y0 + 0.18 + 0.055 * k, 0.012), (cx + 0.20, Y0 + 0.198 + 0.055 * k, 0.022), pet, "x", 0.004)
        L.lathe("re_griff", [(0.004, 0), (0.005, 0.012), (0.013, 0.018), (0.013, 0.024), (0, 0.028)], br, (cx + 0.235, -0.45, 0.012), roll=90, n=14)
    kit.picture("zettel", pic["zettel"], L.p(-0.60, -0.33, 0.0145), 0.135, yaw=-90, tilt=2.5, curl=0.004)
    # on top: dust, bell jar, duck
    y = 0.63
    r.ph("wicker_basket_01", L.p(-0.62, y, -0.20), yaw=-80)
    kit.stack(kit.spines, *L.p(-0.22, y, -0.22), yaw=8, n=4)
    r.ph("vintage_flashlight", L.p(0.16, y, -0.12), yaw=-60)
    return L


def kit_wire(i):
    return [plain("kabel_petrol", (0.02, 0.13, 0.13), 0.8), plain("kabel_ocker", (0.45, 0.20, 0.035), 0.8), plain("kabel_rot", (0.30, 0.035, 0.02), 0.8)][i % 3]


def board(r, kit):
    """School blackboard on a wheeled frame along the left wall."""
    m = kit.metals()
    wood, br = m["nussbaum"], m["messing"]
    L = Local(r, (-2.90, 0, -0.12), 90)                              # x towards −z, z into the room
    w, y0, y1 = 2.10, -0.18, 0.92
    f = cached(r.work / "tafel.pkl", labor_bilder.__file__, lambda: str(labor_bilder.blackboard()))
    mat = plain("tafel", (1, 1, 1), 0.75, image_path=f)
    mat["px"] = 2048
    c = L.p(0, (y0 + y1) / 2, 0.0)
    o = r.image_plane("tafelflaeche", f, c, w, normal_yaw=90, lm="props", seg=1, height=y1 - y0, rough=0.7)
    o["dens"] = 1.6
    o.data.materials[0]["px"] = 2048
    L.box("ta_ruecken", (-w / 2 - 0.01, y0 - 0.01, -0.028), (w / 2 + 0.01, y1 + 0.01, -0.001), wood, "x", 0.002)
    for n, lo, hi, g in (("o", (-w / 2 - 0.045, y1, -0.03), (w / 2 + 0.045, y1 + 0.045, 0.014), "x"), ("u", (-w / 2 - 0.045, y0 - 0.045, -0.03), (w / 2 + 0.045, y0, 0.014), "x"),
                         ("l", (-w / 2 - 0.045, y0, -0.03), (-w / 2, y1, 0.014), "y"), ("r", (w / 2, y0, -0.03), (w / 2 + 0.045, y1, 0.014), "y")):
        L.box(f"ta_rahmen{n}", lo, hi, wood, g, 0.004)
    L.box("ta_ablage", (-w / 2 + 0.05, y0 - 0.060, 0.014), (w / 2 - 0.05, y0 - 0.045, 0.075), wood, "x", 0.004)
    L.box("ta_lippe", (-w / 2 + 0.05, y0 - 0.045, 0.068), (w / 2 - 0.05, y0 - 0.034, 0.075), wood, "x", 0.002)
    for s in (-1, 1):
        x = s * (w / 2 + 0.085)
        L.box(f"ta_pfosten{s}", (x - 0.03, Y0 + 0.13, -0.035), (x + 0.03, 0.55, 0.025), wood, "y", 0.006)
        L.box(f"ta_fuss{s}", (x - 0.035, Y0 + 0.055, -0.22), (x + 0.035, Y0 + 0.13, 0.42), wood, "z", 0.012)
        L.lathe(f"ta_achse{s}", [(0, -0.045), (0.022, -0.043), (0.022, 0.043), (0, 0.045)], br, (x, 0.36, -0.005), pitch=90, n=20)
        for z in (-0.17, 0.37):
            L.lathe("ta_rad", [(0, -0.012), (0.026, -0.012), (0.0275, 0), (0.026, 0.012), (0, 0.012)], m["eisen"], (x, Y0 + 0.0275, z), pitch=90, n=20)
    L.box("ta_strebe", (-w / 2 - 0.055, Y0 + 0.16, -0.025), (w / 2 + 0.055, Y0 + 0.23, 0.015), wood, "x", 0.006)
    # chalk, sponge
    for i, (x, l, col) in enumerate(((-0.72, 0.07, (0.80, 0.80, 0.76)), (-0.60, 0.045, (0.80, 0.80, 0.76)), (-0.52, 0.03, (0.75, 0.52, 0.20)), (0.30, 0.06, (0.80, 0.80, 0.76)))):
        a = L.p(x, y0 - 0.0405, 0.040 + 0.006 * (i % 2))
        kit.rod("kreide", a, a + env.rot(90 + 8 * i - 12) @ Vector((l, 0, 0)), 0.0048, plain(f"kreide{i // 2 if i < 3 else 0}", col, 0.95), 8)
    L.box("schwamm", (0.62, y0 - 0.0445, 0.022), (0.76, y0 - 0.005, 0.064), plain("schwamm", (0.52, 0.38, 0.16), 1.0), "x", 0.012)


def sink(r, kit, pic):
    """Stone sink under the cellar window, with what has been waiting to be washed since the spring."""
    m = kit.metals()
    br, iron = m["messing"], m["eisen"]
    st = tex("large_sandstone_blocks_01", size=2.0, sat=0.3, tint=(0.55, 0.55, 0.52), name="sandstein", px=512)
    brick = tex("brick_wall_001", size=1.5, tint=(0.95, 0.80, 0.70), gamma=0.95, name="ziegel", px=1024)
    x0, x1, z0, z1, t = -2.56, -1.40, Z0 + 0.004, Z0 + 0.54, -0.03
    for a, b in ((x0 + 0.04, x0 + 0.24), (x1 - 0.24, x1 - 0.04)):
        r.box("becken_pfeiler", (a, Y0, z0), (b, t - 0.24, z1 - 0.06), brick, "x", 0.008)
    r.box("becken_boden", (x0, t - 0.24, z0), (x1, t - 0.18, z1), st, "x", 0.012)
    for lo, hi, g in (((x0, t - 0.181, z0), (x0 + 0.07, t, z1), "z"), ((x1 - 0.07, t - 0.181, z0), (x1, t, z1), "z"), ((x0 + 0.069, t - 0.181, z1 - 0.07), (x1 - 0.069, t, z1), "x"), ((x0 + 0.069, t - 0.181, z0), (x1 - 0.069, t, z0 + 0.05), "x")):
        r.box("becken_rand", lo, hi, st, g, 0.012)
    r.box("wasser", (x0 + 0.069, t - 0.10, z0 + 0.049), (x1 - 0.069, t - 0.095, z1 - 0.069), plain("spuelwasser", (0.03, 0.05, 0.045), 0.04), "x", 0.0, "props")
    # tap
    x = -2.02
    r.lathe("hahn_rosette", [(0.030, 0), (0.028, 0.008), (0.014, 0.012), (0, 0.012)], br, (x, 0.155, Z0), roll=90, n=20)
    r.tube("hahn", [(x, 0.155, Z0 + 0.005), (x, 0.155, Z0 + 0.10), (x, 0.165, Z0 + 0.16), (x, 0.150, Z0 + 0.205), (x, 0.105, Z0 + 0.212)], 0.011, br, n=12)
    r.lathe("hahn_ventil", [(0.013, 0), (0.015, 0.012), (0.011, 0.026), (0.006, 0.032), (0.006, 0.050), (0, 0.050)], br, (x, 0.160, Z0 + 0.07), n=16)
    kit.rod("hahn_kreuz", (x - 0.034, 0.208, Z0 + 0.07), (x + 0.034, 0.208, Z0 + 0.07), 0.0055, br, 8)
    kit.rod("hahn_kreuz2", (x, 0.208, Z0 + 0.036), (x, 0.208, Z0 + 0.104), 0.0055, br, 8)
    r.tube("zuleitung", [(x, 0.155, Z0 + 0.02), (x - 0.10, 0.155, Z0 + 0.022), (x - 0.62, 0.150, Z0 + 0.022), (x - 0.66, 0.10, Z0 + 0.022), (x - 0.66, Y0, Z0 + 0.022)], 0.010, m["kupfer"], n=8)
    # drying board with flasks upside down
    wood = m["nussbaum"]
    r.box("abtropfbrett", (-1.80, t + 0.0005, z0 + 0.02), (-1.42, t + 0.020, z1 - 0.01), wood, "x", 0.004, "props")
    for i, (x, dz, h, rad) in enumerate(((-1.70, 0.20, 0.13, 0.045), (-1.575, 0.16, 0.17, 0.055), (-1.60, 0.34, 0.11, 0.036), (-1.49, 0.36, 0.09, 0.034))):
        nr = rad * 0.36
        kit._glass("tropfkolben", [(nr * 1.18, 0), (nr, 0.002), (nr, h * 0.28), (rad * 0.98, h - 0.014), (rad, h - 0.006), (rad * 0.93, h), (0, h - 0.002)], (x, t + 0.0205, Z0 + dz))
        kit.rim((x, t + 0.0215, Z0 + dz), nr * 1.16)
    for i in range(4):
        kit.rod("trockenstab", (-1.78 + 0.02 * i, t + 0.02, Z0 + 0.45), (-1.78 + 0.02 * i, t + 0.13, Z0 + 0.42), 0.003, wood, 6)
    r.ph("wooden_bucket_02", (-1.98, Y0, Z0 + 0.36), yaw=30, scale=0.8)
    # window sill: specimen 7 in its jar, specimen 3 under glass
    y, z = WIN[1] + 0.0065, Z0 - 0.045
    g = [(0, 0.004), (0.062, 0.0), (0.068, 0.008), (0.068, 0.150), (0.056, 0.165), (0.056, 0.176)]
    kit._glass("glas_ente", g, (-1.62, y, z), n=32)
    r.lathe("glas_ente_deckel", [(0.060, 0.174), (0.062, 0.176), (0.062, 0.190), (0.050, 0.195), (0.012, 0.198), (0.010, 0.212), (0, 0.214)], br, (-1.62, y, z), n=28)
    kit.liquid([(0, 0.006), (0.060, 0.006), (0.0655, 0.012), (0.0655, 0.062), (0, 0.0615)], (-1.62, y, z), "teal", 28)
    r.ph("rubber_duck_toy", (-1.62, y + 0.044, z), yaw=28, scale=0.38, name="ente")
    kit.label("ente", pic["ente"], (-1.62, y, z), 0.068, 0.105, 0.075, 10)
    kit.picture("vorfall", pic["vorfall"], (-2.80, 0.46, Z0 + 0.004), 0.30, tilt=-1.5, curl=0.002, seg=2)


def corner_left(r, kit):
    """Gas bottle and glass balloons left of the sink."""
    m = kit.metals()
    br = m["messing"]
    green = tex("green_metal_rust", size=1.0, sat=0.7, tint=(0.35, 0.55, 0.50), rough=(0.7, 0.2), name="flaschenlack", px=512)
    x, z = -2.86, Z0 + 0.22
    r.lathe("gasflasche", [(0.0, 0), (0.105, 0), (0.114, 0.012), (0.114, 1.02), (0.100, 1.10), (0.060, 1.155), (0.034, 1.17), (0.034, 1.20), (0, 1.20)], green, (x, Y0, z), n=36)
    r.lathe("gasventil", [(0.024, 1.20), (0.026, 1.23), (0.014, 1.245), (0.014, 1.275), (0.030, 1.28), (0.030, 1.30), (0, 1.30)], br, (x, Y0, z), n=20)
    kit.rod("gasabgang", (x, Y0 + 1.225, z), (x + 0.075, Y0 + 1.225, z + 0.02), 0.012, br, 12)
    kit.dial("gas1", kit.dial_image(140, 0, 200, 50, 5, "bar", 0.22, dark=True), (x + 0.085, Y0 + 1.245, z + 0.035), 0.034, 12, depth=0.022)
    kit.ring("gaskette", (x, Y0 + 0.80, z), 0.120, 0.005, m["eisen"], n=40, k=6)
    r.tube("gasschlauch", [(x + 0.075, Y0 + 1.225, z + 0.02), (x + 0.13, Y0 + 1.18, z + 0.05), (x + 0.16, Y0 + 0.60, z + 0.09), (x + 0.12, Y0 + 0.10, z + 0.16), (x + 0.24, Y0 + 0.012, z + 0.30), (x + 0.75, Y0 + 0.011, z + 0.50), (x + 1.35, Y0 + 0.011, z + 0.46),
                            (x + 1.55, Y0 + 0.02, z + 0.30), (x + 1.545, Y0 + 0.40, z + 0.20), (x + 1.55, t_bench() + 0.03, z + 0.12), (x + 1.70, t_bench() + 0.010, z + 0.15), (-1.035, t_bench() + 0.012, z + 0.18)], 0.0085, plain("gummischlauch", (0.16, 0.05, 0.025), 0.65), n=8)


def t_bench():
    return -0.02


def balloon(r, kit, x, z, rad, h, liq, fill):
    """Glass balloon in a wicker basket."""
    kit.carboy((x, Y0 + 0.012, z), rad, h, fill, liq)
    wick = tex("hessian_230", size=0.25, tint=(0.75, 0.52, 0.30), name="korb", px=512, normal=1.6)
    b = h * 0.42
    r.lathe("korb", [(0, 0), (rad * 1.02, 0), (rad * 1.10, 0.015), (rad * 1.13, b * 0.5), (rad * 1.10, b), (rad * 1.05, b), (rad * 1.05, b - 0.02)], wick, (x, Y0, z), n=40)
    for y in (0.02, b * 0.5, b):
        kit.ring("korbreif", (x, Y0 + y, z), rad * (1.12 if y != b * 0.5 else 1.14), 0.009, wick, n=40, k=6)
    kit.cork((x, Y0 + 0.012 + h * 0.985, z), rad * 0.19, 0.05)


def under_table(r, kit):
    """Accumulator jars, transformer and a crate on the shelf below the table."""
    m = kit.metals()
    br, cu, iron = m["messing"], m["kupfer"], m["eisen"]
    y = -0.5845
    lead = plain("bleiplatte", (0.07, 0.075, 0.08), 0.6, 0.5)
    for j in range(2):
        for i in range(5):
            x, z = -0.86 + 0.145 * i, -0.13 + 0.26 * j
            r.glass(r.box("akku", (x - 0.062, y, z - 0.10), (x + 0.062, y + 0.235, z + 0.10), kit.clear, "x", 0.008))
            for k in range(6):
                r.box("platte_pb", (x - 0.046 + 0.0165 * k, y + 0.02, z - 0.085), (x - 0.038 + 0.0165 * k, y + 0.205, z + 0.085), lead, "y", 0.0, "props")
            kit.rod("pol", (x - 0.02, y + 0.20, z), (x - 0.02, y + 0.262, z), 0.007, lead, 8)
            kit.rod("pol2", (x + 0.02, y + 0.20, z), (x + 0.02, y + 0.262, z), 0.007, lead, 8)
            if i < 4:
                r.box("polschiene", (x + 0.012, y + 0.252, z - 0.008), (x + 0.133, y + 0.258, z + 0.008), cu, "x", 0.001, "props")
    # transformer
    x, z = 0.20, 0.0
    r.box("trafo_kern", (x - 0.13, y, z - 0.075), (x + 0.13, y + 0.25, z + 0.075), iron, "x", 0.004, "props")
    for s in (-1, 1):
        r.lathe("trafo_spule", [(0, 0.045), (0.060, 0.045), (0.060, 0.050), (0.100, 0.052), (0.104, 0.12), (0.100, 0.196), (0.060, 0.200), (0.060, 0.205), (0, 0.205)],
                tex("rust_coarse_01", size=0.45, tint=(1.25, 0.55, 0.32), sat=0.4, contrast=0.5, metal=0.6, rough=(0.5, 0.2), name="lackdraht", px=256), (x + s * 0.066, y, z), n=28)
    for s in (-1, 0, 1):
        r.lathe("isolator", [(0.022, 0.25), (0.024, 0.262), (0.014, 0.270), (0.022, 0.280), (0.013, 0.290), (0.018, 0.300), (0.008, 0.310), (0.006, 0.325), (0, 0.325)], plain("porzellan", (0.62, 0.60, 0.54), 0.25), (x + s * 0.08, y, z), n=18)
    r.ph("wooden_crate_02", (0.665, y, 0.155), yaw=91, scale=0.47)
    kit.stack(kit.spines, 0.62, y, -0.17, yaw=20, n=3)


def wall_things(r, kit, pic):
    """Pictures and conduits on the back wall above the shelves, lamps on the piers, cables on the floor."""
    m = kit.metals()
    br, cu, iron = m["messing"], m["kupfer"], m["eisen"]
    kit.picture("perioden", pic["perioden"], (-0.62, 1.03, Z0 + 0.006), 0.96, tilt=0.4, curl=0.008, bild="lehrtafel")
    for s, y in ((-1, 1.36), (-1, 0.70)):
        r.box(f"kartenstab{y}", (-1.12, y - 0.012, Z0 + 0.003), (-0.12, y + 0.012, Z0 + 0.024), m["nussbaum"], "x", 0.005, "props")
    kit.picture("spule", pic["spule"], (0.28, 0.98, Z0 + 0.006), 0.50, tilt=-1.0, curl=0.008, bild="schaltplan")
    for x, y, w in PICTURE_LAMPS:                                    # brass picture lamps, brought down from the drawing room
        r.lathe("bl_rosette", [(0.026, 0.001), (0.026, 0.005), (0.020, 0.010), (0.008, 0.013), (0, 0.013)], br, (x, y, Z0), roll=90, n=24)
        r.tube("bl_arm", [(x, y, Z0 + 0.012), (x, y + 0.012, Z0 + 0.06), (x, y + 0.026, Z0 + 0.12), (x, y + 0.014, Z0 + 0.155)], 0.0045, br, n=10)
        half = [(0.021 * math.cos(math.radians(a)), 0.021 * math.sin(math.radians(a))) for a in range(-15, 196, 15)]
        kit.sweep("bl_schirm", [(x - w / 2, y, Z0 + 0.155), (x + w / 2, y, Z0 + 0.155)], (0, 1, 0), half + [(q[0] * 0.90, q[1] * 0.90) for q in half[::-1]], br, lm="props")
        kit.lit(r.tube("bl_roehre", [(x - w / 2 + 0.012, y - 0.001, Z0 + 0.155), (x + w / 2 - 0.012, y - 0.001, Z0 + 0.155)], 0.0095, kit.glow.mat, None, 12, smooth_path=False), (0.62, 0.42, 0.22))
    for i, (y, rad, mat) in enumerate(((1.46, 0.016, cu), (1.50, 0.011, iron), (1.535, 0.011, iron))):
        q = [(-2.3 + 0.03 * i, y, Z0 + 0.03), (1.9, y, Z0 + 0.03)]
        r.tube(f"leitung{i}", q, rad, mat, n=10, smooth_path=False)
        for k in range(8):
            r.box("schelle", (-2.1 + 0.52 * k, y - rad - 0.006, Z0 + 0.003), (-2.085 + 0.52 * k, y + rad + 0.006, Z0 + 0.03 + rad + 0.003), iron, "y", 0.002, "props")
    for sx, z in ((-1, 1.46), (1, 1.46)):
        o = r.ph("industrial_wall_lamp", (sx * (X1 - 0.13), 0.16, z), yaw=-90 * sx, align=("max" if sx > 0 else "min", "c", "c"), name="wandlampe")
        o["hangs"] = 1
        r.lamp("Wandlampe", (sx * (X1 - 0.34), 0.16, z), (1.0, 0.62, 0.30), 1.15, radius=0.06, dynamic=False)
        r.tube("wandlampe_rohr", [(sx * (X1 - 0.125), 0.36, z), (sx * (X1 - 0.125), YS - 0.05, z)], 0.009, iron, n=8, smooth_path=False)
    # power cables from the switchboard to the coil and to the accumulators
    black = plain("gummi", (0.02, 0.02, 0.02), 0.8)
    f = Y0 + 0.011
    for i in range(3):
        d = 0.028 * i
        r.tube(f"bodenkabel{i}", [(1.95 + d, Y0 + 0.17, Z0 + 0.13), (1.95 + d, Y0 + 0.05, Z0 + 0.15), (1.98 + d, f, Z0 + 0.24), (2.02, f, Z0 + 0.42 + d), (2.16, f, Z0 + 0.60 + 1.3 * d), (2.30, Y0 + 0.02, Z0 + 0.70 + 1.2 * d), (2.34, Y0 + 0.08, Z0 + 0.72 + d)], 0.010, black, n=8)
    r.tube("bodenkabel_t", [(1.30, Y0 + 0.17, Z0 + 0.13), (1.30, Y0 + 0.04, Z0 + 0.16), (1.26, f, Z0 + 0.36), (1.22, f, -0.90), (1.10, f, -0.35), (0.90, f, -0.10), (0.62, Y0 + 0.012, 0.06), (0.52, Y0 + 0.10, 0.10), (0.44, -0.62, 0.36), (0.36, -0.50, 0.30), (0.28, -0.300, 0.10), (0.28, -0.262, 0.0)], 0.010, black, n=8)
    r.box("gummimatte", (0.98, Y0 + 0.0005, Z0 + 0.32), (1.86, Y0 + 0.008, Z0 + 0.96), tex("rubber_tiles", size=1.0, tint=(0.35, 0.36, 0.38), name="gummimatte", px=512), "x", 0.002, "props")


def right_front(r, kit, pic):
    """Rack with crates and spare glass at the right wall, near the stairs."""
    rack = r.ph("worn_metal_rack", (X1 - 0.46, Y0, 2.36), yaw=-90, scale=0.92, name="gestell")
    lists = [["wooden_crate_01", "metal_jug"], ["cardboard_box_01", "oil_tin", "can_rusted"], ["medical_box", "old_gas_mask"], ["wicker_basket_02", "metal_toolbox"]]
    b = rack["box"]
    for y, f in zip(r.levels(rack), lists):
        r.row([q if q != "old_gas_mask" else "vintage_electric_kettle" for q in f], b[2] + 0.06, b[5] - 0.06, y + 0.0005, X1 - 0.46, along="z", front=-90, gap=(0.02, 0.06), height=0.42)
    r.ph("metal_stool_01", (1.72, Y0, 0.62), yaw=30, name="hocker")
    r.ph("small_lpg_tank", (1.45, Y0, 2.92), yaw=20)
    r.ph("korean_fire_extinguisher_01", (2.10, Y0, 2.96), yaw=170, name="loescher")
    kit.picture("loescher", pic["loescher"], (2.10, Y0 + 0.30, 2.84), 0.085, yaw=175, tilt=6, curl=0.003)


def left_front(r, kit, pic):
    """Desk with lamp and paper war in the front left corner, glass balloons beside it."""
    x, z = -2.72, 1.98
    d = r.ph("wooden_table_02", (x, Y0, z), yaw=90, name="schreibtisch")
    t = r.support([x], [z], 0.3)
    lamp = r.ph("industrial_pipe_lamp", (x - 0.14, t, z + 0.36), yaw=120, px=1.4, name="tischlampe")
    r.ph("binder_notebook", (x + 0.05, t, z - 0.05), yaw=80, pick=[0], name="notizbuch")
    r.ph("round_spectacles", (x + 0.10, t + 0.013, z - 0.02), yaw=50, name="brille")
    y = kit.stack(kit.spines, x - 0.12, t, z - 0.34, yaw=95, n=4)
    r.ph("croissant", (x + 0.13, t + 0.010, z + 0.27), yaw=30, name="probe3")
    kit._glass("glasglocke", [(0.098, 0.004), (0.094, 0.0), (0.090, 0.07), (0.072, 0.115), (0.036, 0.142), (0, 0.150)], (x + 0.13, t + 0.010, z + 0.27), n=36)
    r.lathe("glocke_teller", [(0, 0), (0.105, 0), (0.110, 0.005), (0.106, 0.010), (0, 0.010)], kit.metals()["nussbaum"], (x + 0.13, t, z + 0.27), n=36)
    kit.ball("glocke_knauf", (x + 0.13, t + 0.168, z + 0.27), 0.010, kit.metals()["messing"], nu=14, nv=8)
    kit.picture("croissant", pic["croissant"], (x + 0.255, t + 0.0012, z + 0.27), 0.09, yaw=78, roll=-90, curl=0.003)
    r.ph("stationery_supplies", (x - 0.10, t, z + 0.14), pick=["pencilcup"], name="becher_stifte")
    r.ph("metal_stool_02", (-2.02, Y0, 1.98), yaw=10, name="hocker2")
    balloon(r, kit, -2.86, 2.83, 0.20, 0.54, "bernstein", 0.42)
    balloon(r, kit, -2.42, 2.88, 0.17, 0.47, "teal", 0.55)
    r.lamp("Schreibtisch", tuple(r.point(lamp, "bulb") + Vector((0.02, -0.03, 0))), (1.0, 0.62, 0.28), 1.2, radius=0.03, dynamic=False)


def entrance(r, kit):
    """Plank door in the front wall, light under it. Seen in reflections and at the edge of the side cameras."""
    m = kit.metals()
    wood = tex("rough_pine_door", size=2.0, tint=(0.55, 0.48, 0.42), name="tuerholz", px=1024)
    st = tex("large_sandstone_blocks_01", size=2.0, sat=0.3, tint=(0.55, 0.55, 0.52), name="sandstein", px=512)
    x0, x1, y1, z = -0.55, 0.50, 1.12, Z1
    r.box("tuer", (x0, Y0 + 0.012, z - 0.05), (x1, y1, z - 0.004), wood, "y", 0.004, uv=(0.02, 0.03))
    for n, lo, hi, g in (("l", (x0 - 0.16, Y0, z - 0.09), (x0, y1 + 0.16, z - 0.002), "y"), ("r", (x1, Y0, z - 0.09), (x1 + 0.16, y1 + 0.16, z - 0.002), "y"), ("o", (x0, y1, z - 0.09), (x1, y1 + 0.16, z - 0.002), "x")):
        r.box(f"gewaende{n}", lo, hi, st, g, 0.010)
    for y in (-0.55, 0.12, 0.80):
        r.box(f"band{y}", (x0 + 0.02, y - 0.03, z - 0.060), (x1 - 0.20, y + 0.03, z - 0.049), m["eisen"], "x", 0.004)
    kit.ring("tuerring", (x1 - 0.12, 0.08, z - 0.070), 0.048, 0.007, m["eisen"], (0, 0, 1), 28, 8)
    kit.lit(r.box("tuerlicht", (x0 + 0.01, Y0 + 0.001, z - 0.03), (x1 - 0.01, Y0 + 0.011, z - 0.02), kit.glow.mat, "x", 0, None), (0.8, 0.40, 0.14))


def build_lights(r, kit):
    x, y, z = LAMP
    r.sky("kloppenheim_02", strength=0.22, rotation=195, clamp=8, tint=(0.40, 0.68, 1.0))
    r.spot_key((x, y, z), (0.04, 0, 0.02), color=(1.0, 0.76, 0.46), candela=23.0, angle=120, radius=0.045)
    # the moon, only in the lightmap: through the cellar window onto the floor in front of the blackboard
    l = bpy.data.lights.new("Mond", "SUN")
    l.energy, l.color, l.angle = 2.6, (0.50, 0.74, 1.0), math.radians(0.8)
    o = bpy.data.objects.new("Mond", l)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = env.B(Vector((-0.17, -0.52, 0.82))).to_track_quat("-Z", "Y")
    r.col.objects.link(o)
    r.area("Bernsteinstab", (-0.22, 0.245, Z0 + 0.075), (0, -0.4, 1), 1.9, 0.03, AMBER, 3.0)
    r.area("Petrolstab", (-0.22, 0.485, Z0 + 0.075), (0, -0.5, 1), 1.9, 0.03, TEAL, 3.0)
    r.lamp("Schalttafel", (1.56, 0.66, Z0 + 0.42), AMBER, 0.80, radius=0.12)
    r.lamp("Rechner", (2.42, 0.02, 0.32), (1.0, 0.42, 0.10), 1.3, radius=0.15, flicker=0.35)
    r.lamp("Kolben", (-0.52, 0.14, Z0 + 0.62), TEAL, 0.45, radius=0.08)
    r.lamp("Brenner", (-1.02, 0.16, Z0 + 0.55), (0.25, 0.55, 1.0), 0.10, radius=0.02, flicker=0.6, dynamic=False)
    r.lamp("Spule", (1.95, 0.55, -0.95), (1.0, 0.66, 0.36), 0.55, radius=0.10, dynamic=False)
    r.lamp("Torus", (2.32, 1.02, -0.92), (0.45, 0.55, 1.0), 0.40, radius=0.08, dynamic=False)
    for i, (px, py, w) in enumerate(PICTURE_LAMPS):
        r.area(f"Bildlicht{i}", (px, py - 0.016, Z0 + 0.150), (0, -1, -0.42), w - 0.03, 0.02, (1.0, 0.76, 0.48), 5.5 * w)
    r.area("Tafellicht", (-2.45, 1.10, -0.12), (-0.55, -1, 0), 0.10, 1.6, (1.0, 0.78, 0.50), 14)
    # faint cold reflection of everything that hums, keeps the shadows readable
    r.area("Dunkelheit", (0.0, 1.75, 1.6), (0, -1, -0.2), 3.0, 2.2, (0.38, 0.80, 0.85), 26)


def build(r):
    r.lightmaps = {"arch": {"size": 2048}, "tisch": {"size": 1024}, "props": {"size": 2048}}
    r.cfg.update({
        "exposure": 1.3,
        "parallaxBox": {"min": [X0, Y0, Z0], "max": [X1, YS + RISE, Z1]},
        "godrays": {"density": 0.12, "color": [0.88, 0.94, 1.0]},
        "dust": {"count": 350, "min": [-1.8, -0.2, -1.3], "max": [1.8, 1.5, 1.3], "color": [1.0, 0.82, 0.55]},
        "grade": {"temperature": -0.02, "contrast": 1.06, "saturation": 1.08, "lift": [0.0, 0.003, 0.005], "vignette": 0.32},
        "cameraBounds": {"min": [-2.35, 0.05, -0.9], "max": [2.25, 1.45, 2.8]},
        "defaultCamera": {"target": [0, 0.1, 0], "azimuth": 10, "polar": 64, "distance": 2.35},
    })
    kit = Kit(r)
    pic = cached(r.work / "bilder.pkl", labor_bilder.__file__, labor_bilder.make)
    kit.gradient("teal", (0.000, 0.014, 0.014), (0.002, 0.085, 0.075), (0.02, 0.24, 0.21))
    kit.gradient("bernstein", (0.022, 0.0025, 0.0), (0.110, 0.024, 0.001), (0.30, 0.10, 0.012))
    kit.gradient("gruen", (0.002, 0.012, 0.000), (0.012, 0.050, 0.002), (0.05, 0.14, 0.015))
    kit.gradient("rot", (0.012, 0.0, 0.0), (0.055, 0.001, 0.001), (0.15, 0.012, 0.008))
    kit.gradient("honig", (0.018, 0.005, 0.0), (0.055, 0.020, 0.001), (0.15, 0.07, 0.012))
    make_spines(kit)
    shell(r, kit)
    window(r, kit)
    table(r, kit)
    pendant(r, kit)
    t, _ = bench(r, kit, pic)
    still(r, kit, t, pic)
    electronics(r, kit, t, pic)
    switchboard(r, kit, pic)
    coil(r, kit, pic)
    calculator(r, kit, pic)
    board(r, kit)
    sink(r, kit, pic)
    corner_left(r, kit)
    under_table(r, kit)
    wall_things(r, kit, pic)
    right_front(r, kit, pic)
    left_front(r, kit, pic)
    entrance(r, kit)
    build_lights(r, kit)
    kit.finish()


def make_spines(kit):
    from raeume3_kit import spine_images
    kit.spines = spine_images(kit, ("Spannung|für Eilige", "Was knallt|und warum", "Glas|richtig fallen lassen", "Der Kurzschluss|Ein Lesebuch", "Ströme|Band II", "Wellen", "Magnetismus|in der Küche", "Optik", "Säuren|und Kleidung",
                                    "Handbuch|der Handbücher", "Fehler|Bd. 1-9", "Licht", "Tee|als Lösung", "Röhren|von A bis Zisch"))


if __name__ == "__main__":
    env.main(build, "labor")
