"""
Küche: Adele Zwirbel's kitchen, officially "Labor 2". Cool, soft north light from a wide window on the right, blue-white
tiles, copper, an iron range that is still warm – and stirring gear no. 11, which has been stirring since she left.

    pipeline/.venv/bin/python pipeline/envs/kueche.py preview --cam default,links,rechts --size 960x540 --samples 48
    pipeline/.venv/bin/python pipeline/envs/kueche.py check
    tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/kueche.py bake --quality draft
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bausteine as bs
import kueche_bilder as kb
import numpy as np
from lib import env
from lib.env_mat import Layers, plain, tex
from mathutils import Vector

BILDER = None
X0, X1, Y0, Y1 = -3.2, 3.2, -0.9, 2.05
Z0, Z1 = -2.0, 3.1
WIN = (-1.72, 0.38, 0.17, 1.80)                  # window in the right wall: z0, z1, y0, y1
DOOR = (1.02, 1.92, 1.22)                        # garden door in the right wall: z0, z1, height of the top
RANGE = (-0.72, 0.62)                            # x of the iron range
TOP = -0.02                                      # worktop height
TILE = 0.13
SUN = (-1.0, -0.40, 0.20)


# ---------------------------------------------------------------- materials

def tiles(name, stem, nu, nv, w, h, u0=0.0, wall=(0.86, 0.85, 0.80)):
    """Wall: hand-painted tiles up to nv rows, limewash above. Origin of the tile picture = lower left corner of the wall."""
    L = Layers(name)
    u, v = L.xy()
    plaster = L.scan("beige_wall_001", size=1.8, sat=0.4, val=1.36, tint=(1.0, 0.98, 0.91), rough=(0.6, 0.4))
    plaster = L.tint(plaster, (0.80, 0.77, 0.70), L.mul(L.ramp(L.noise(0.9, 5, 0.6, offset=(2, 5)), 0.48, 0.76), 0.6))
    tw, th = nu * TILE, nv * TILE
    col, a = bs.picture(L, BILDER / f"{stem}_farbe.png", -u0, 0, tw, th)
    hgt, _ = bs.picture(L, BILDER / f"{stem}_hoehe.png", -u0, 0, tw, th, data=True)
    on = L.mul(L.ramp(v, th + 0.0005, th - 0.0005), L.mul(L.math("LESS_THAN", u, tw + u0), L.math("GREATER_THAN", u, u0)))
    gloss = L.add(0.13, L.mul(L.inv(L.ramp(hgt, 0.25, 0.55)), 0.65))
    gloss = L.add(gloss, L.mul(L.noise(0.25, 5, 0.6), 0.10))
    lay = dict(plaster)
    lay["color"] = L.mix(plaster["color"], col, on)
    lay["rough"] = L.add(L.mul(plaster["rough"], L.inv(on)), L.mul(gloss, on))
    if plaster["normal"] is not None:
        lay["normal"] = L.mix(plaster["normal"], (0.5, 0.5, 1.0), on)
    # grease and years: a breath of yellow around the range, darker at the floor
    lay = L.tint(lay, (0.90, 0.85, 0.74), L.mul(L.ramp(L.noise(0.6, 5, 0.6, offset=(8, 1)), 0.50, 0.78), 0.55))
    lay = L.tint(lay, (0.74, 0.70, 0.64), L.ramp(v, 0.22, 0.0))
    return L.out(lay, bump=L.mul(hgt, on), bump_height=0.0030)


def floor_material(w, h):
    """Cement tiles, cream and slate blue on the diagonal, worn matt where people walk between range, table and sink."""
    L = Layers("boden")
    u, v = L.xy()
    s = 0.24
    a, b = L.math("DIVIDE", L.add(u, v), s * math.sqrt(2)), L.math("DIVIDE", L.sub(u, v), s * math.sqrt(2))
    fa, fb = L.math("FRACT", a), L.math("FRACT", b)
    ia, ib = L.math("FLOOR", a), L.math("FLOOR", b)
    odd = L.math("ABSOLUTE", L.math("MODULO", L.add(ia, ib), 2.0))
    edge = L.math("MINIMUM", L.math("MINIMUM", fa, L.inv(fa)), L.math("MINIMUM", fb, L.inv(fb)))
    edge = L.mul(edge, s)
    tid = L.add(L.mul(ia, 17.0), L.mul(ib, 131.0))
    tone = L.hash(tid, 3.0)
    stone = L.scan("concrete_floor_worn_001", size=1.7, sat=0.35, val=1.9, rough=(0.55, 0.12))
    cream = L.mix(stone["color"], (1.0, 0.93, 0.78), 1.0, "MULTIPLY")
    blue = L.mix(stone["color"], (0.25, 0.32, 0.37), 1.0, "MULTIPLY")
    lay = dict(stone)
    lay["color"] = L.mix(cream, blue, odd)
    lay["color"] = L.mix(lay["color"], (0.72, 0.70, 0.68), L.mul(tone, 0.55), "MULTIPLY")
    lay = L.tint(lay, (0.78, 0.74, 0.68), L.mul(L.ramp(L.noise(0.35, 6, 0.65), 0.46, 0.74), 0.7))
    lay["color"] = L.mix(lay["color"], (0.20, 0.185, 0.165), L.ramp(edge, 0.0028, 0.0014))
    rim = bs.edge_distance(L, w, h)
    lay = L.tint(lay, (0.62, 0.57, 0.50), L.mul(L.ramp(L.add(rim, L.mul(L.noise(0.3, 5), 0.2)), 0.42, 0.08), 0.8))
    lay["rough"] = L.add(L.mul(lay["rough"], 0.85), L.mul(L.ramp(L.noise(0.8, 5, 0.6, offset=(4, 4)), 0.40, 0.70), 0.22))
    lay["rough"] = L.max(lay["rough"], L.mul(L.ramp(edge, 0.0030, 0.0014), 0.9))
    bump = L.ramp(edge, 0.0008, 0.0040)
    return L.out(lay, bump=bump, bump_height=0.0018)


def marble_material(w=2.6, h=1.4, f=0.095):
    """Pastry table: a honed slab of grey-white marble with soft veins, let flush into a scrubbed oak frame."""
    L = Layers("platte")
    u, v = L.xy()
    warp = L.noise(0.55, 6, 0.62, offset=(3, 1), distortion=0.6)

    def veins(size, width, off, stretch=(2.2, 1.0), rot=0.0):
        n = L.noise(size, 7, 0.60, stretch=stretch, offset=off, distortion=1.1)
        d = L.math("ABSOLUTE", L.sub(L.add(n, L.mul(L.sub(warp, 0.5), 0.35)), 0.5))
        return L.ramp(d, width, 0.0)
    cloud = L.ramp(L.noise(0.42, 7, 0.60, stretch=(1.8, 1.0), offset=(6, 2), distortion=0.8), 0.34, 0.72)
    big = L.mul(veins(0.85, 0.020, (1, 4)), L.ramp(L.noise(0.6, 3, 0.5, offset=(9, 9)), 0.40, 0.62))
    fine = L.mul(veins(0.32, 0.012, (5, 7), (1.6, 1.0)), L.ramp(L.noise(0.45, 3, 0.5, offset=(2, 8)), 0.48, 0.66))
    halo = L.mul(veins(0.85, 0.075, (1, 4)), L.ramp(L.noise(0.6, 3, 0.5, offset=(9, 9)), 0.38, 0.66))
    col = L.mix((0.545, 0.530, 0.500), (0.425, 0.425, 0.418), cloud)
    col = L.mix(col, (0.330, 0.337, 0.342), L.mul(halo, 0.65))
    col = L.mix(col, (0.150, 0.157, 0.168), L.mul(big, 0.65))
    col = L.mix(col, (0.220, 0.220, 0.220), L.mul(fine, 0.5))
    # life of a pastry slab: knife lines, a ring of red wine, one hot pan
    speck = L.ramp(L.noise(0.010, 3, 0.6), 0.66, 0.74)
    col = L.mix(col, (0.50, 0.47, 0.42), L.mul(speck, 0.35))
    grain = L.add(L.mul(L.noise(0.0045, 3, 0.7, offset=(3, 3)), 0.6), L.mul(L.noise(0.05, 6, 0.75, offset=(8, 1)), 0.4))    # crystals
    col = L.mix(col, L.mix((0.80, 0.80, 0.81), (1.08, 1.08, 1.07), L.ramp(grain, 0.36, 0.62)), 0.75, "MULTIPLY")
    rough = L.add(0.38, L.mul(L.noise(0.22, 6, 0.65, offset=(3, 3)), 0.20))
    rough = L.add(rough, L.mul(L.ramp(L.noise(0.5, 5, 0.6, offset=(1, 9)), 0.52, 0.72), 0.12))
    stone = {"color": col, "rough": rough, "normal": None, "height": None, "ao": None}
    stone = bs.scratches(L, stone, (0.46, 0.45, 0.43), 0.20)
    stone = L.tint(stone, (0.86, 0.72, 0.70), L.mul(bs.ring(L, 0.52, 1.06, 0.036, 0.003), 0.55))
    stone = L.tint(stone, (0.80, 0.74, 0.64), L.mul(L.ramp(L.math("ABSOLUTE", L.sub(bs.dist(L, 2.12, 0.98), 0.085)), 0.014, 0.0), 0.28))
    kw = dict(size=0.95, res="4k", grain="v", sat=0.70, val=1.02, tint=(1.0, 0.90, 0.74), rough=(0.7, 0.26), gap=0.0001, depth=0.0002)
    fu, _, _ = L.boards("white_oak_veneer", f, along="u", tone=0.10, seed=4.0, **kw)
    fv, _, _ = L.boards("white_oak_veneer", f, along="v", tone=0.10, seed=9.0, **kw)
    rx, ry = L.math("MINIMUM", u, L.sub(w, u)), L.math("MINIMUM", v, L.sub(h, v))
    wood = L.blend(fu, fv, L.math("LESS_THAN", rx, f))            # the short sides run through, the long ones sit between
    wood = L.tint(wood, (0.80, 0.72, 0.62), L.mul(L.ramp(L.noise(0.16, 6, 0.65), 0.46, 0.72), 0.7))
    inside = L.mul(L.math("GREATER_THAN", rx, f), L.math("GREATER_THAN", ry, f))
    flat = (0.5, 0.5, 1.0)
    stone["normal"] = stone["normal"] or L.mix(flat, flat, 0.0)
    lay = L.blend(wood, {**stone, "height": wood["height"], "ao": wood["ao"]}, inside)
    d = L.math("MINIMUM", L.sub(rx, f), L.sub(ry, f))
    joint = L.ramp(L.math("ABSOLUTE", d), 0.0022, 0.0010)
    mitre = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(rx, f)), 0.0012, 0.0005), L.math("LESS_THAN", ry, f))
    joint = L.max(joint, mitre)
    lay["color"] = L.mix(lay["color"], (0.085, 0.070, 0.055), L.mul(joint, 0.85))
    lay["rough"] = L.max(lay["rough"], L.mul(joint, 0.9))
    lay = L.tint(lay, (0.80, 0.77, 0.72), L.mul(L.ramp(d, 0.018, 0.0), L.mul(inside, 0.5)))
    return L.out(lay, bump=L.inv(joint), bump_height=0.0010)


def mats():
    oak = tex("white_oak_veneer", size=0.9, res="2k", tint=(0.98, 0.84, 0.66), sat=0.75, rough=(0.8, 0.2), name="eiche_hell", px=1024)
    old = tex("rough_wood", size=1.0, tint=(1.35, 1.08, 0.80), sat=0.8, name="balken_k", px=1024)
    old["grain"] = oak["grain"] = "v"
    top = tex("wood_table_worn", size=0.9, res="2k", tint=(1.55, 1.38, 1.15), sat=0.8, rough=(0.8, 0.12), name="arbeitsplatte", px=1024)
    top["grain"] = "v"
    blue = tex("oak_veneer_03", size=0.9, tint=(0.50, 0.68, 0.74), sat=0.55, contrast=1.7, rough=(0.55, 0.2), name="lack_blau", px=512)
    white = tex("oak_veneer_03", size=0.9, tint=(1.16, 1.18, 1.15), sat=0.30, contrast=1.3, rough=(0.55, 0.2), name="lack_weiss", px=512)
    brass = plain("messing", (0.78, 0.56, 0.25), 0.24, 1.0)
    copper = tex("rust_coarse_01", size=0.6, tint=(2.1, 1.02, 0.62), sat=0.5, contrast=0.4, metal=1.0, rough=(0.35, 0.10), name="kupfer", px=512)
    iron = tex("rusty_metal_02", size=0.9, tint=(0.17, 0.17, 0.18), sat=0.2, contrast=0.7, rough=(0.45, 0.18), metal=0.6, name="gusseisen", px=512)
    stone = tex("concrete_floor_worn_001", size=1.0, tint=(1.9, 1.80, 1.62), sat=0.4, rough=(0.7, 0.2), name="sandstein", px=512)
    plaster = tex("beige_wall_001", size=1.8, sat=0.25, gamma=0.8, tint=(1.22, 1.20, 1.15), name="kalkputz", px=1024)
    return {"oak": oak, "old": old, "top": top, "blue": blue, "white": white, "brass": brass, "copper": copper, "iron": iron, "stone": stone, "plaster": plaster,
            "enamel": plain("emaille", (0.72, 0.69, 0.60), 0.16), "tin": plain("zinn", (0.62, 0.61, 0.58), 0.28, 0.95), "china": plain("porzellan", (0.76, 0.75, 0.71), 0.14),
            "china_blue": plain("porzellan_blau", (0.10, 0.19, 0.42), 0.16), "terra": plain("terrakotta", (0.45, 0.19, 0.095), 0.88), "nail": plain("nagel", (0.18, 0.17, 0.16), 0.5, 0.9),
            "cork": plain("kork", (0.42, 0.27, 0.14), 0.92), "black": plain("schwarz", (0.03, 0.03, 0.032), 0.42), "cord": plain("schnur", (0.46, 0.37, 0.24), 0.95),
            "green": plain("emaille_gruen", (0.10, 0.22, 0.16), 0.2)}


# ------------------------------------------------------------- architecture

def shell(r, M):
    w, d, h = X1 - X0, Z1 - Z0, Y1 - Y0
    r.unique("boden", (X0, Y0, Z1), (1, 0, 0), (0, 0, -1), w, d, floor_material(w, d), px=4096, dens=1.1)
    r.unique("wand_h", (X0, Y0, Z0), (1, 0, 0), (0, 1, 0), w, h, tiles("w_h", "fliesen_h", 50, 14, w, h), px=4096, dens=1.2)
    # right wall runs from the back corner (u = 0) to the front corner
    hole = [(WIN[0] - Z0, WIN[2] - Y0, WIN[1] - Z0, WIN[3] - Y0), (DOOR[0] - Z0, 0.0, DOOR[1] - Z0, DOOR[2] - Y0)]
    r.unique("wand_r", (X1, Y0, Z0), (0, 0, 1), (0, 1, 0), d, h, tiles("w_r", "fliesen_s", 24, 14, d, h), holes=hole, px=4096, dens=1.2)
    r.unique("wand_l", (X0, Y0, Z1), (0, 0, -1), (0, 1, 0), d, h, limewash("w_l", 2.0), px=2048, dens=1.0)
    r.unique("wand_v", (X1, Y0, Z1), (-1, 0, 0), (0, 1, 0), w, h, limewash("w_v", 7.0), px=2048, dens=0.5)
    ceil = tex("rough_wood", size=1.4, tint=(2.5, 2.35, 2.1), sat=0.25, contrast=0.55, name="decke", px=512)
    ceil["grain"] = "v"
    for k in range(20):
        x = X0 + 0.32 * k
        r.box(f"decke{k}", (x + 0.002, Y1, Z0 - 0.01), (x + 0.318, Y1 + 0.03, Z1 + 0.01), ceil, "z", 0.004)
    for k, z in enumerate((-1.30, -0.35, 0.60, 1.55, 2.50)):
        r.box(f"balken{k}", (X0 - 0.02, Y1 - 0.17, z - 0.075), (X1 + 0.02, Y1 - 0.001, z + 0.075), M["old"], "x", 0.012, wobble=0.004)
    # light-tight skin with openings
    o = 0.26
    dark = plain("huelle", (0.4, 0.4, 0.4), 0.9)
    e = 0.05
    for n, lo, hi in (("h", (X0 - o, Y0 - .1, Z0 - e - 0.05), (X1 + o, Y1 + .2, Z0 - e)), ("v", (X0 - o, Y0 - .1, Z1 + e), (X1 + o, Y1 + .2, Z1 + e + 0.05)),
                      ("l", (X0 - e - 0.05, Y0 - .1, Z0 - .1), (X0 - e, Y1 + .2, Z1 + .1)), ("o", (X0 - o, Y1 + 0.06, Z0 - .1), (X1 + o, Y1 + 0.10, Z1 + .1)), ("u", (X0 - o, Y0 - 0.1, Z0 - .1), (X1 + o, Y0 - 0.05, Z1 + .1))):
        bs.shell_box(r, f"huelle_{n}", lo, hi, dark)
    bs.slab(r, "huelle_r", (X1 + 0.035, Y0 - 0.1, Z0 - 0.1), (0, 0, 1), (0, 1, 0), d + 0.2, h + 0.3, dark, holes=[(a + 0.1, max(0.0, b) + (0.1 if b > 0 else 0.0), c + 0.1, e_ + 0.1) for a, b, c, e_ in hole], t=0.03)
    # skirting left and front, picture rail left
    r.box("sockel_l", (X0 - 0.002, Y0, Z0), (X0 + 0.018, Y0 + 0.14, Z1), M["blue"], "z", 0.003)
    # tile border: narrow blue moulding on top of the tiles
    t = Y0 + 14 * TILE
    r.box("leiste_h", (X0, t - 0.001, Z0 - 0.002), (X1, t + 0.022, Z0 + 0.012), M["china_blue"], "x", 0.004)
    r.box("leiste_r1", (X1 - 0.012, t - 0.001, WIN[1]), (X1 + 0.002, t + 0.022, DOOR[0] - 0.09), M["china_blue"], "z", 0.004)
    r.box("leiste_r2", (X1 - 0.012, t - 0.0005, Z0), (X1 + 0.002, t + 0.0215, WIN[0]), M["china_blue"], "z", 0.004)
    r.box("leiste_r3", (X1 - 0.012, Y0, Z0 + 24 * TILE - 0.001), (X1, DOOR[2] - DOOR[2] + t + 0.022, Z0 + 24 * TILE + 0.016), M["china_blue"], "y", 0.004) if Z0 + 24 * TILE < DOOR[0] - 0.05 else None


def limewash(name, seed):
    L = Layers(name)
    u, v = L.xy()
    a = L.scan("beige_wall_001", size=1.8, sat=0.45, val=1.36, tint=(1.0, 0.975, 0.89), rough=(0.6, 0.4), offset=(seed, 0.3))
    a = L.tint(a, (0.84, 0.80, 0.72), L.mul(L.ramp(L.noise(0.8, 6, 0.6, offset=(seed, 1)), 0.46, 0.76), 0.65))
    # painted dado in dusty blue, scuffed along the edge
    b = L.tint(a, (0.50, 0.67, 0.72), 1.0)
    line = L.add(v, L.mul(L.sub(L.noise(0.10, 3), 0.5), 0.004))
    a = L.blend(a, b, L.ramp(line, 0.982, 0.980))
    a = L.tint(a, (0.20, 0.27, 0.32), L.ramp(L.math("ABSOLUTE", L.sub(line, 0.990)), 0.0065, 0.0055))
    scuff = L.mul(L.ramp(L.noise(0.05, 6, 0.7, offset=(seed, 9)), 0.60, 0.68), L.ramp(L.noise(0.6, 3, 0.5, offset=(seed, 4)), 0.50, 0.65))
    a["color"] = L.mix(a["color"], (0.62, 0.60, 0.55), L.mul(scuff, L.mul(L.ramp(v, 1.0, 0.8), 0.7)))
    a = L.tint(a, (0.72, 0.68, 0.62), L.ramp(v, 0.30, 0.0))
    return L.out(a)


def openings(r, M):
    z0, z1, y0, y1 = WIN
    bs.window(r, "fenster", (X1, y0, z0), z1 - z0, y1 - y0, -90, 2, 3, M["white"], depth=0.24, reveal=M["plaster"], wings=3, brass=M["brass"], sill_depth=0.09)
    # garden door: planks below, six panes above
    z0, z1, h = DOOR
    b = M["blue"]
    for k in range(6):
        w = (z1 - z0 - 0.02) / 6
        r.box(f"tuer_b{k}", (X1 + 0.030, Y0 + 0.01, z0 + 0.01 + w * k), (X1 + 0.062, 0.10, z0 + 0.008 + w * (k + 1)), b, "y", 0.004)
    for n, lo, hi, g in (("u", (Y0 + 0.012, z0 + 0.13), (Y0 + 0.22, z1 - 0.13), "z"), ("m", (-0.02, z0 + 0.13), (0.12, z1 - 0.13), "z"), ("o", (h - 0.13, z0 + 0.13), (h - 0.01, z1 - 0.13), "z"),
                         ("l", (Y0 + 0.012, z0 + 0.01), (h - 0.01, z0 + 0.13), "y"), ("r", (Y0 + 0.012, z1 - 0.13), (h - 0.01, z1 - 0.01), "y")):
        r.box(f"tuer_{n}", (X1 + 0.008, lo[0], lo[1]), (X1 + 0.034, hi[0], hi[1]), b, g, 0.004)
    for i in range(1, 2):
        z = z0 + 0.13 + (z1 - z0 - 0.26) * i / 2
        r.box(f"tuer_v{i}", (X1 + 0.012, 0.12, z - 0.012), (X1 + 0.040, h - 0.13, z + 0.012), b, "y", 0.004)
    for j in range(1, 3):
        y = 0.12 + (h - 0.25) * j / 3
        r.box(f"tuer_h{j}", (X1 + 0.0135, y - 0.012, z0 + 0.13), (X1 + 0.0385, y + 0.012, z1 - 0.13), b, "z", 0.004)
    r.glass(r.box("tuer_glas", (X1 + 0.024, 0.12, z0 + 0.12), (X1 + 0.028, h - 0.12, z1 - 0.12), plain("fensterglas", (0.75, 0.80, 0.78), 0.08, alpha=0.10), "x", 0))
    r.portal((X1 + 0.10, 0.6, (z0 + z1) / 2), (-1, 0, 0), z1 - z0 - 0.24, h - 0.24)
    for n, lo, hi, g in (("zl", (Y0, z0 - 0.09), (h + 0.09, z0), "y"), ("zr", (Y0, z1), (h + 0.09, z1 + 0.09), "y"), ("zo", (h, z0), (h + 0.09, z1), "z")):
        r.box(f"tuer_{n}", (X1 - 0.016, lo[0], lo[1]), (X1 + 0.02, hi[0], hi[1]), M["white"], g, 0.004)
    for n, lo, hi in (("l", (X1 - 0.001, Y0, z0 - 0.012), (X1 + 0.20, h, z0 + 0.006)), ("r", (X1 - 0.001, Y0, z1 - 0.006), (X1 + 0.20, h, z1 + 0.012)), ("o", (X1 - 0.001, h - 0.006, z0), (X1 + 0.20, h + 0.012, z1))):
        r.box(f"tuer_laib{n}", lo, hi, M["white"], "y", 0.001)
    r.box("tuer_schwelle", (X1 - 0.03, Y0 - 0.02, z0), (X1 + 0.22, Y0 + 0.016, z1), M["stone"], "z", 0.004)
    r.lathe("tuer_knauf", [(0.020, 0), (0.020, 0.004), (0.008, 0.010), (0.008, 0.030), (0.024, 0.042), (0.026, 0.052), (0.018, 0.064), (0, 0.067)], M["brass"], (X1 + 0.008, 0.02, z0 + 0.075), pitch=90, n=24)
    r.box("tuer_schild", (X1 + 0.004, -0.07, z0 + 0.052), (X1 + 0.008, 0.06, z0 + 0.098), M["brass"], "y", 0.001, "props")


# ------------------------------------------------------------------- table

def table(r, M):
    r.unique("platte", (-1.3, 0, 0.7), (1, 0, 0), (0, 0, -1), 2.6, 1.4, marble_material(), lm="tisch", px=4096)
    oak, white = M["oak"], M["white"]
    for sz in (-1, 1):
        r.box(f"rahmen{sz}", (-1.2045, -0.045, sz * 0.6525 - 0.047), (1.2045, -0.0006, sz * 0.6525 + 0.047), oak, "x", 0.005, "tisch")
    for sx in (-1, 1):
        r.box(f"rahmen_q{sx}", (sx * 1.2525 - 0.047, -0.045, -0.6995), (sx * 1.2525 + 0.047, -0.0006, 0.6995), oak, "z", 0.005, "tisch")
    r.box("bett", (-1.206, -0.044, -0.606), (1.206, -0.004, 0.606), white, "x", 0, "tisch")
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 1.12, sz * 0.54
            r.box(f"bein_o{sx}{sz}", (x - 0.055, -0.27, z - 0.055), (x + 0.055, -0.046, z + 0.055), white, "y", 0.006, "tisch")
            prof = [(0.030, -0.9), (0.033, -0.885), (0.040, -0.80), (0.052, -0.42), (0.050, -0.36), (0.040, -0.345), (0.040, -0.335), (0.054, -0.320), (0.056, -0.300), (0.050, -0.285), (0.050, -0.269)]
            r.lathe(f"bein{sx}{sz}", [(0, -0.9)] + prof, white, (x, 0, z), n=28, lm="tisch")
        r.box(f"zarge_q{sx}", (sx * 1.12 - 0.012, -0.22, -0.486), (sx * 1.12 + 0.012, -0.046, 0.486), white, "z", 0.004, "tisch")
    for sz in (-1, 1):
        r.box(f"zarge{sz}", (-1.066, -0.22, sz * 0.54 - 0.012), (1.066, -0.046, sz * 0.54 + 0.012), white, "x", 0.004, "tisch")
    for i, x in enumerate((-0.62, 0.0, 0.62)):
        out = (0.002, 0.034, 0.002)[i]
        r.box(f"schub{i}", (x - 0.25, -0.200, 0.548), (x + 0.25, -0.068, 0.562 + out), white, "x", 0.004, "tisch")
        r.lathe(f"schubknopf{i}", [(0.008, 0), (0.008, 0.010), (0.017, 0.016), (0.018, 0.024), (0.010, 0.031), (0, 0.032)], M["brass"], (x, -0.134, 0.562 + out), roll=90, n=20, lm="tisch")
    # rolling pin rack and brass meat grinder clamp are missing on purpose: the table belongs to the player
    # oak boards, not white paint: a white shelf outshines the table top above it
    for k in range(5):
        z0 = -0.49 + k * 0.196
        # fixed texture offsets from the second board on: every extra draw from r.rng would bend all beams built later
        r.box(f"boden_t{k}", (-1.07, -0.735, z0 + 0.001), (1.07, -0.71, z0 + 0.195), oak, "x", 0.003, "tisch", uv=(0.37 * k, 0.21 * k) if k else None)


# ----------------------------------------------------------------- crockery

def pan(r, name, x, y, z, rad, depth, handle, M, inside=False, metal="copper", tilt=0.0):
    """Copper pan hanging from a hook at (x, y, z), axis towards the room."""
    t = 0.0022
    cy = y - handle - rad
    back = depth if inside else 0.0
    outer = [(0, 0), (rad * 0.86, 0), (rad * 0.93, 0.004), (rad * 0.965, 0.014), (rad, depth), (rad + 0.003, depth + 0.001), (rad + 0.001, depth + 0.003), (rad - t, depth + 0.001)]
    inner = [(rad - t, depth), (rad * 0.965 - t, 0.016), (rad * 0.92, 0.0065), (0, 0.0045)]
    turn = 90 if inside else -90
    zc = z - 0.004 if inside else z + depth - 0.004
    m = Vector((x, cy, zc))
    piv = Vector((x, y, z))
    def at(p):                                                    # swings around the hook
        a = math.radians(tilt)
        d = Vector(p) - piv
        return piv + Vector((d.x * math.cos(a) - d.y * math.sin(a), d.x * math.sin(a) + d.y * math.cos(a), d.z))
    r.lathe(f"{name}_a", outer, M[metal], at(m), roll=turn, n=40)["hangs"] = 1
    r.lathe(f"{name}_i", inner, M["tin"], at(m), roll=turn, n=40)["hangs"] = 1
    # iron handle: riveted strap that bends away from the rim
    zr = zc + (depth - 0.006 if inside else -(depth - 0.006))
    pts = [at((x, cy + rad - 0.004, zr)), at((x, cy + rad + 0.03, zr + (0.004 if inside else -0.002))), at((x, y - 0.035, z)), at((x, y - 0.012, z))]
    r.tube(f"{name}_g", pts, lambda q: 0.0085 - 0.0025 * math.sin(q * math.pi), M["iron"], n=8)["hangs"] = 1
    ringpts = [at((x + 0.011 * math.sin(a), y - 0.001 + 0.011 * math.cos(a), z)) for a in [k / 12 * 2 * math.pi for k in range(13)]]
    r.tube(f"{name}_o", ringpts, 0.0032, M["iron"], n=6, smooth_path=False)["hangs"] = 1


def curved_label(r, name, path, at, rad, w, yaw=0.0, seg=6):
    """Paper label glued around a jar. at = centre of the label on the jar's axis height."""
    from PIL import Image
    iw, ih = Image.open(path).size
    h = w * ih / iw
    mat = plain(f"bild_{pathlib.Path(path).stem}", (1, 1, 1), 0.85, image_path=path)
    vs, fs, uv = [], [], []
    for i in range(seg + 1):
        a = (i / seg - 0.5) * w / rad
        for y in (-h / 2, h / 2):
            vs.append((rad * math.sin(a), y, rad * math.cos(a)))
    for i in range(seg):
        fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        uv += [(i / seg, 0), ((i + 1) / seg, 0), ((i + 1) / seg, 1), (i / seg, 1)]
    o = r.mesh(name, vs, fs, mat, uv, "props", True, at, yaw, sharp=180)
    o["hangs"] = 1
    return o


def spice_jar(r, name, at, rad, h, label, M, yaw=0.0, lid="cork"):
    x, y, z = at
    r.lathe(name, [(0, 0), (rad * 0.93, 0), (rad, 0.004), (rad, h * 0.74), (rad * 0.94, h * 0.80), (rad * 0.72, h * 0.86), (rad * 0.72, h * 0.90), (rad * 0.78, h * 0.915), (rad * 0.78, h * 0.93), (0, h * 0.93)], M["china"], at, n=28)
    if lid == "cork":
        r.lathe(f"{name}_d", [(rad * 0.58, h * 0.925), (rad * 0.64, h * 1.02), (rad * 0.60, h * 1.03), (0, h * 1.03)], M["cork"], at, n=18)
    else:
        r.lathe(f"{name}_d", [(rad * 0.80, h * 0.93), (rad * 0.82, h * 0.95), (rad * 0.60, h * 1.00), (rad * 0.18, h * 1.02), (rad * 0.16, h * 1.04), (rad * 0.24, h * 1.08), (0, h * 1.12)], M["china_blue"], at, n=22)
    curved_label(r, f"{name}_l", label, (x, y + h * 0.40, z), rad + 0.0006, rad * 1.75, yaw)


def glass_jar(r, name, at, rad, h, fill, color, label, M, yaw=0.0, rough=0.9):
    """Storage jar: glass over a solid filling, wooden lid."""
    x, y, z = at
    top = 0.006 + (h * 0.84 - 0.01) * fill
    r.lathe(f"{name}_f", [(0, 0.005), (rad - 0.006, 0.005), (rad - 0.004, 0.010), (rad - 0.004, top - 0.004), (rad * 0.55, top + 0.004), (0, top + 0.007)], plain(f"inhalt_{name}", color, rough), at, n=28)
    g = r.lathe(f"{name}_g", [(0, 0), (rad - 0.004, 0), (rad, 0.005), (rad, h * 0.84), (rad * 0.90, h * 0.90), (rad * 0.88, h * 0.94)], plain("vorratsglas", (0.50, 0.60, 0.58), 0.05, alpha=0.06), at, n=28)
    r.glass(g)
    r.lathe(f"{name}_d", [(rad * 0.84, h * 0.925), (rad * 0.96, h * 0.935), (rad * 0.96, h * 0.985), (rad * 0.90, h), (0, h)], M["oak"], at, n=28)
    curved_label(r, f"{name}_l", label, (x, y + h * 0.42, z), rad + 0.0010, rad * 1.45, yaw)


def plate(r, name, at, rad, M, yaw=0.0, roll=0.0, rim="china_blue"):
    prof = [(0, 0.004), (rad * 0.55, 0.002), (rad * 0.58, 0), (rad * 0.62, 0.003), (rad * 0.70, 0.008), (rad * 0.97, 0.018), (rad, 0.020), (rad * 0.985, 0.0215)]
    r.lathe(name, prof, M["china"], at, yaw=yaw, roll=roll, n=40)
    r.lathe(f"{name}_r", [(rad * 0.985, 0.0215), (rad * 0.90, 0.0185), (rad * 0.84, 0.0165)], M[rim], at, yaw=yaw, roll=roll, n=40)
    r.lathe(f"{name}_i", [(rad * 0.84, 0.0165), (rad * 0.68, 0.0105), (rad * 0.60, 0.0065), (0, 0.0065)], M["china"], at, yaw=yaw, roll=roll, n=40)


def leaves(r, name, stems, mat, stem_mat, size, per, seed=1, droop=0.3, narrow=0.45, lm="props"):
    """Stems given as point lists, with folded leaves along them."""
    rng = random.Random(seed)
    vs, fs, uv = [], [], []
    for s, pts in enumerate(stems):
        r.tube(f"{name}_s{s}", pts, lambda t: 0.0016 - 0.0008 * t, stem_mat, n=4, lm=lm)["hangs"] = 1
        p = [Vector(q) for q in pts]
        for k in range(per):
            t = (0.22 + 0.80 * (k + rng.random() * 0.6) / per) * (len(p) - 1)
            i = min(int(t), len(p) - 2)
            c = p[i].lerp(p[i + 1], min(1.0, t - i))
            ax = (p[i + 1] - p[i]).normalized()
            side = ax.orthogonal().normalized()
            a = k * 2.4 + rng.uniform(-0.5, 0.5)
            side = side * math.cos(a) + ax.cross(side) * math.sin(a)
            d = (side + ax * rng.uniform(0.1, 0.7) + Vector((0, -droop * rng.random(), 0))).normalized()
            n = d.cross(ax).normalized()
            up = n.cross(d).normalized()
            l = size * rng.uniform(0.65, 1.15)
            w = l * narrow * 0.5
            b = len(vs)
            vs += [c, c + d * l * 0.45 + n * w + up * l * 0.05, c + d * l * 0.50, c + d * l * 0.45 - n * w + up * l * 0.05, c + d * l - up * l * 0.06]
            for f in ((0, 1, 2), (0, 2, 3), (1, 4, 2), (2, 4, 3)):
                fs.append(tuple(b + q for q in f))
                uv += [(0.5, 0.5)] * 3
    o = r.mesh(name, vs, fs, mat, uv, lm, True, sharp=80)
    o["hangs"] = 1
    return o


def herb(r, name, at, rad, kind, M, seed=1):
    """Clay pot with saucer and a living herb."""
    x, y, z = at
    h = rad * 1.75
    r.lathe(f"{name}_u", [(0, 0), (rad * 0.95, 0), (rad * 1.10, 0.012), (rad * 1.06, 0.014), (rad * 0.92, 0.004), (0, 0.004)], M["terra"], at, n=28)
    y += 0.0045
    r.lathe(f"{name}_t", [(0, 0), (rad * 0.70, 0), (rad * 0.90, h * 0.74), (rad, h * 0.75), (rad * 1.02, h), (rad * 0.92, h), (rad * 0.88, h * 0.88)], M["terra"], (x, y, z), n=28)
    r.lathe(f"{name}_e", [(0, h * 0.90), (rad * 0.6, h * 0.91), (rad * 0.895, h * 0.88)], plain("blumenerde", (0.045, 0.030, 0.020), 0.98), (x, y, z), n=20)
    rng = random.Random(seed)
    spec = {"basilikum": (13, 0.16, 0.036, 10, 0.62, (0.085, 0.23, 0.045)), "schnittlauch": (46, 0.24, 0, 0, 0, (0.10, 0.26, 0.07)), "rosmarin": (12, 0.25, 0.020, 34, 0.16, (0.12, 0.19, 0.11)), "petersilie": (18, 0.17, 0.026, 11, 0.85, (0.10, 0.28, 0.05)),
            "salbei": (10, 0.18, 0.045, 9, 0.42, (0.24, 0.32, 0.22))}[kind]
    n, height, size, per, narrow, col = spec
    leaf = plain(f"blatt_{kind}", col, 0.6)
    stems = []
    for k in range(n):
        a, q = rng.uniform(0, 6.28), rad * 0.62 * math.sqrt(rng.random())
        lean = rng.uniform(0.15, 0.55) * height
        b = Vector((x + q * math.cos(a), y + h * 0.9, z + q * math.sin(a)))
        hh = height * rng.uniform(0.65, 1.1)
        stems.append([b, b + Vector((lean * 0.3 * math.cos(a), hh * 0.55, lean * 0.3 * math.sin(a))), b + Vector((lean * math.cos(a), hh, lean * math.sin(a)))])
    if kind == "schnittlauch":
        for s, p in enumerate(stems):
            r.tube(f"{name}_h{s}", p, lambda t: 0.0018 - 0.0013 * t, leaf, n=4)["hangs"] = 1
    else:
        leaves(r, f"{name}_b", stems, leaf, plain("stiel_gruen", (0.12, 0.17, 0.06), 0.8), size, per, seed, narrow=narrow)


def cactus(r, name, at, M):
    """The only plant that does not need water, only conversation."""
    x, y, z = at
    rad = 0.052
    r.lathe(f"{name}_t", [(0, 0), (0.040, 0), (0.052, 0.066), (0.060, 0.067), (0.061, 0.088), (0.053, 0.088), (0.050, 0.078), (0, 0.080)], M["terra"], at, n=26)
    vs, fs = [], []
    n, m, h = 44, 16, 0.135
    for j in range(m + 1):
        t = j / m
        e = math.sin(min(1.0, t * 1.02) * math.pi * 0.94 + 0.14) ** 0.55
        for i in range(n):
            a = i / n * 2 * math.pi
            q = rad * 0.86 * e * (1 + 0.13 * abs(math.cos(a * 5.5)) ** 0.7) if t < 1 else 0.001
            vs.append((x + q * math.cos(a), y + 0.074 + h * t, z + q * math.sin(a)))
    for j in range(m):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            fs.append((a, a + n, b + n, b))
    r.mesh(f"{name}_k", vs, fs, plain("kaktus", (0.085, 0.17, 0.075), 0.6), None, "props", True, sharp=180)["hangs"] = 1
    rng = random.Random(3)
    sp, sf = [], []
    for k in range(11):
        a = k / 11 * 2 * math.pi + 0.0
        for j in range(8):
            t = 0.12 + j * 0.105
            e = math.sin(t * math.pi * 0.94 + 0.14) ** 0.55
            c = Vector((x + rad * 0.965 * e * math.cos(a), y + 0.074 + h * t, z + rad * 0.965 * e * math.sin(a)))
            for q in range(4):
                d = Vector((math.cos(a + rng.uniform(-0.8, 0.8)), rng.uniform(-0.6, 0.7), math.sin(a + rng.uniform(-0.8, 0.8)))).normalized() * 0.011
                s = d.orthogonal().normalized() * 0.0005
                b = len(sp)
                sp += [c - s, c + s, c + d]
                sf.append((b, b + 1, b + 2))
    r.mesh(f"{name}_s", sp, sf, plain("stachel", (0.62, 0.56, 0.42), 0.8), None, "props", False)["hangs"] = 1


def bundle(r, name, at, length, kind, M, seed=1, yaw=0.0):
    """Drying bunch hanging upside down from (x, y, z)."""
    x, y, z = at
    rng = random.Random(seed)
    r.tube(f"{name}_f", [(x, y, z), (x, y - 0.075, z)], 0.0018, M["cord"], n=5, smooth_path=False)["hangs"] = 1
    r.lathe(f"{name}_w", [(0.010, -0.012), (0.016, -0.006), (0.016, 0.008), (0.010, 0.014)], M["cord"], (x, y - 0.085, z), n=14)["hangs"] = 1
    col, size, per, narrow, n, spread = {"lavendel": ((0.22, 0.17, 0.33), 0.012, 26, 0.6, 26, 0.24), "thymian": ((0.20, 0.23, 0.13), 0.012, 26, 0.5, 24, 0.32), "lorbeer": ((0.17, 0.21, 0.09), 0.055, 10, 0.40, 12, 0.35),
                                         "salbei": ((0.30, 0.33, 0.25), 0.050, 10, 0.40, 14, 0.36), "oregano": ((0.24, 0.22, 0.12), 0.020, 20, 0.7, 20, 0.34), "stroh": ((0.55, 0.40, 0.16), 0.016, 12, 0.35, 34, 0.22)}[kind]
    stems = []
    for k in range(n):
        a, q = rng.uniform(0, 6.28), spread * length * math.sqrt(rng.random())
        l = length * rng.uniform(0.78, 1.05)
        top = Vector((x + 0.006 * math.cos(a), y - 0.055 - 0.02 * rng.random(), z + 0.006 * math.sin(a)))
        stems.append([top, Vector((x + q * 0.35 * math.cos(a), y - 0.09 - l * 0.45, z + q * 0.35 * math.sin(a))), Vector((x + q * math.cos(a), y - 0.09 - l, z + q * math.sin(a)))])
    leaves(r, f"{name}_b", stems, plain(f"kraut_{kind}", col, 0.9), plain("stiel_trocken", (0.27, 0.22, 0.11), 0.9), size, per, seed, droop=0.1, narrow=narrow)


def braid(r, name, at, n, M, seed=2):
    """Garlic plait."""
    x, y, z = at
    rng = random.Random(seed)
    straw = plain("zopf", (0.50, 0.41, 0.24), 0.95)
    r.tube(f"{name}_z", [(x, y, z), (x + 0.004, y - 0.10, z + 0.003), (x - 0.004, y - 0.10 - n * 0.022, z)], 0.011, straw, n=7)["hangs"] = 1
    bulb = [(0, 0), (0.010, 0.001), (0.024, 0.010), (0.029, 0.022), (0.024, 0.036), (0.010, 0.046), (0.005, 0.060), (0, 0.062)]
    mat = plain("knoblauch", (0.70, 0.64, 0.55), 0.6)
    for k in range(n):
        s = rng.uniform(0.85, 1.12)
        a = (k % 3 - 1) * 1.05 + rng.uniform(-0.2, 0.2)
        r.lathe(f"{name}_{k}", [(q * s, h * s) for q, h in bulb], mat, (x + 0.030 * math.sin(a), y - 0.13 - 0.024 * k, z + 0.030 * math.cos(a)), yaw=math.degrees(a), roll=62, n=14)["hangs"] = 1


def cabinet(r, name, x0, x1, z0, z1, doors, M, front="z", mat="blue", drawers=False):
    """Base cabinet with panelled doors. front 'z' looks to +Z, 'x' looks to −X."""
    m = M[mat]
    y0, y1 = Y0 + 0.09, TOP - 0.04
    P = (lambda a, y, d: (a, y, z1 + d)) if front == "z" else (lambda a, y, d: (x0 - d, y, a))
    a0, a1 = (x0, x1) if front == "z" else (z0, z1)
    def b(n, a, y, d, mm, g, bev=0.003, **k):
        g = {"a": "x" if front == "z" else "z", "y": "y"}[g]
        return r.box(f"{name}_{n}", P(a[0], y[0], d[0]), P(a[1], y[1], d[1]), mm, g, bev, "props", **k)
    r.box(f"{name}_k", (x0, y0, z0), (x1, y1, z1), m, "x" if front == "z" else "z", 0.002, "props")
    if front == "z":
        r.box(f"{name}_so", (x0, Y0, z0), (x1, y0, z1 - 0.05), M["black"], "x", 0.001, "props")
    else:
        r.box(f"{name}_so", (x0 + 0.05, Y0, z0), (x1, y0, z1), M["black"], "z", 0.001, "props")
    w = (a1 - a0) / doors
    for k in range(doors):
        s, e = a0 + w * k + 0.008, a0 + w * (k + 1) - 0.008
        low, high = y0 + 0.012, y1 - 0.150
        b(f"s{k}", (s, e), (y1 - 0.138, y1 - 0.012), (0.0, 0.018), m, "a", 0.004)
        r.lathe(f"{name}_sk{k}", [(0.007, 0), (0.007, 0.010), (0.015, 0.016), (0.016, 0.023), (0.009, 0.029), (0, 0.030)], M["brass"], P((s + e) / 2, y1 - 0.075, 0.018), roll=90 if front == "z" else 0, pitch=0 if front == "z" else 90, n=18)
        f = 0.055
        b(f"tl{k}", (s, s + f), (low, high), (0.0, 0.020), m, "y")
        b(f"tr{k}", (e - f, e), (low, high), (0.0, 0.020), m, "y")
        b(f"to{k}", (s + f, e - f), (high - f, high), (0.0, 0.020), m, "a")
        b(f"tu{k}", (s + f, e - f), (low, low + f), (0.0, 0.020), m, "a")
        b(f"tf{k}", (s + f + 0.012, e - f - 0.012), (low + f + 0.012, high - f - 0.012), (0.0, 0.012), m, "y", 0.006)
        kx = e - 0.028 if k % 2 == 0 else s + 0.028
        r.lathe(f"{name}_tk{k}", [(0.006, 0), (0.006, 0.010), (0.013, 0.015), (0.014, 0.021), (0.008, 0.027), (0, 0.028)], M["brass"], P(kx, (low + high) / 2 + 0.10, 0.020), roll=90 if front == "z" else 0, pitch=0 if front == "z" else 90, n=18)


# --------------------------------------------------------------- iron range

def stove(r, M):
    """Cast-iron range with cream enamel doors, brass rail, flue, and a low fire that somebody ought to see to."""
    x0, x1 = RANGE
    zb, zf = Z0 + 0.03, Z0 + 0.70
    yb, yt = -0.80, TOP - 0.055
    iron, cream, brass = M["iron"], M["enamel"], M["brass"]
    r.box("herd_k", (x0, yb, zb), (x1, yt, zf), iron, "x", 0.008, "props")
    r.box("herd_sockel", (x0 + 0.03, Y0 + 0.05, zb + 0.02), (x1 - 0.03, yb + 0.002, zf - 0.05), iron, "x", 0.004, "props")
    r.box("herd_platte", (x0 - 0.025, yt, zb - 0.01), (x1 + 0.025, yt + 0.030, zf + 0.030), iron, "x", 0.008, "props")
    for sx in (x0 + 0.07, x1 - 0.07):
        for z in (zb + 0.07, zf - 0.09):
            r.lathe(f"herd_fuss{sx:.2f}{z:.2f}", [(0, 0), (0.035, 0), (0.038, 0.01), (0.022, 0.03), (0.030, 0.055), (0.030, 0.06)], iron, (sx, Y0, z), n=20)
    y = yt + 0.030
    # rings on the plate
    for k, (x, z, s) in enumerate(((x0 + 0.24, zf - 0.17, 1.0), (x0 + 0.24, zb + 0.20, 0.85), (x0 + 0.70, zf - 0.19, 1.15), (x0 + 0.72, zb + 0.19, 0.8), (x1 - 0.20, zf - 0.18, 0.8))):
        for q, rad in enumerate((0.036, 0.070, 0.104)):
            rr = rad * s
            r.lathe(f"herd_ring{k}{q}", [(rr - 0.030 * s if q else 0, 0.0012), (rr - 0.004, 0.0022), (rr - 0.001, 0.0014), (rr, 0)], iron, (x, y, z), n=36)
    # front: fire door, ash door, oven, warming door
    f = zf
    def door(n, a, b, lo, hi, mat, d=0.018):
        r.box(f"herd_{n}r", (a - 0.012, lo - 0.012, f), (b + 0.012, hi + 0.012, f + 0.008), iron, "x", 0.003, "props")
        r.box(f"herd_{n}", (a, lo, f + 0.008), (b, hi, f + 0.008 + d), mat, "x", 0.008, "props")
    door("feuer", x0 + 0.05, x0 + 0.33, -0.36, -0.14, iron)
    door("asche", x0 + 0.05, x0 + 0.33, -0.70, -0.42, cream)
    door("ofen", x0 + 0.40, x1 - 0.32, -0.66, -0.17, cream)
    door("warm1", x1 - 0.26, x1 - 0.05, -0.38, -0.17, cream)
    door("warm2", x1 - 0.26, x1 - 0.05, -0.68, -0.45, cream)
    glow = plain("glut", (0.02, 0.008, 0.004), 0.9, emission=(1.0, 0.28, 0.05), strength=9.0)
    for k in range(5):
        xs = x0 + 0.105 + 0.042 * k
        r.box(f"herd_schlitz{k}", (xs, -0.315, f + 0.0262), (xs + 0.014, -0.190, f + 0.0270), glow, "y", 0, "props")
    for n, x, yk in (("f", x0 + 0.305, -0.25), ("a", x0 + 0.305, -0.56), ("o", x1 - 0.35, -0.415), ("w", x1 - 0.235, -0.275), ("v", x1 - 0.235, -0.565)):
        r.tube(f"herd_griff_{n}", [(x, yk - 0.035, f + 0.024), (x, yk - 0.035, f + 0.050), (x, yk + 0.035, f + 0.050), (x, yk + 0.035, f + 0.024)], 0.0065, brass, smooth_path=False)
    # oven thermometer: always "gleich"
    r.lathe("herd_therm", [(0.044, 0), (0.044, 0.008), (0.038, 0.012), (0.036, 0.009)], brass, ((x0 + 0.40 + x1 - 0.32) / 2, -0.30, f + 0.026), roll=90, n=32)
    bs.disc(r, "herd_therm_b", ((x0 + 0.40 + x1 - 0.32) / 2, -0.30, f + 0.0345), 0.037, plain("bild_s_heiss", (1, 1, 1), 0.4, image_path=r.pics / "s_heiss.jpg"))["hangs"] = 1
    # brass rail with towels
    zr = zf + 0.075
    r.tube("herd_stange", [(x0 + 0.02, yt - 0.030, zr), (x1 - 0.02, yt - 0.030, zr)], 0.011, brass, smooth_path=False, n=14)
    for x in (x0 + 0.02, (x0 + x1) / 2 + 0.06, x1 - 0.02):
        r.tube(f"herd_halter{x:.2f}", [(x, yt - 0.030, zf - 0.002), (x, yt - 0.030, zr)], 0.008, brass, smooth_path=False)
        r.lathe(f"herd_kugel{x:.2f}", [(0, -0.017), (0.012, -0.012), (0.017, 0), (0.012, 0.012), (0, 0.017)], brass, (x, yt - 0.030, zr), n=18)
    check = cloth(r, "karo_rot", 0.19)
    bs.towel(r, "tuch_herd", ((x0 + 0.62), yt - 0.030, zr), 0.34, 0.36, 0.26, check, rad=0.0135, seed=4)["hangs"] = 1
    # flue
    xf, zfl = x1 - 0.20, zb + 0.14
    r.lathe("rohr", [(0.078, 0), (0.078, 0.012), (0.060, 0.020), (0.060, 0.62), (0.066, 0.622), (0.066, 0.650), (0.060, 0.652), (0.060, 1.35)], iron, (xf, y, zfl), n=30)
    r.tube("rohr_klappe", [(xf + 0.055, y + 0.36, zfl), (xf + 0.105, y + 0.36, zfl)], 0.005, brass, smooth_path=False)
    r.lathe("rohr_knopf", [(0, -0.014), (0.012, -0.008), (0.014, 0), (0.012, 0.008), (0, 0.014)], brass, (xf + 0.110, y + 0.36, zfl), pitch=90, n=16)
    return y


def hood(r, M):
    """Plastered chimney hood on an oak lintel, with the pan rail below."""
    x0, x1 = RANGE[0] - 0.24, RANGE[1] + 0.24
    y0, y1, zf, zt = 0.98, Y1, Z0 + 0.80, Z0 + 0.42
    r.box("sturz", (x0 - 0.04, y0, Z0), (x1 + 0.04, y0 + 0.15, zf), M["old"], "x", 0.014, wobble=0.004)
    s = M["plaster"]["size"]
    b0, b1 = y0 + 0.15, y1 - 0.0
    vs = [(x0, b0, zf - 0.02), (x1, b0, zf - 0.02), (x1 - 0.14, b1, zt), (x0 + 0.14, b1, zt), (x0, b0, Z0), (x1, b0, Z0), (x1 - 0.14, b1, Z0), (x0 + 0.14, b1, Z0)]
    fs = [(0, 1, 2, 3), (1, 5, 6, 2), (4, 0, 3, 7)]
    uv = []
    for f in fs:
        for i in f:
            v = vs[i]
            uv.append(((v[0] if f[0] == 0 else v[2]) / s, v[1] / s))
    r.mesh("rauchfang", vs, fs, M["plaster"], uv, "arch", False)
    for x in (x0 + 0.03, x1 - 0.03):                              # corbels
        r.box(f"konsole{x:.2f}", (x - 0.06, y0 - 0.20, Z0 - 0.004), (x + 0.06, y0 + 0.004, Z0 + 0.10), M["old"], "y", 0.010)
        r.box(f"konsole2{x:.2f}", (x - 0.055, y0 - 0.09, Z0), (x + 0.055, y0, Z0 + 0.46), M["old"], "z", 0.010)
    # rail and pans
    yr, zr = 0.76, Z0 + 0.60
    r.tube("pfannenstange", [(x0 + 0.06, yr, zr), (x1 - 0.06, yr, zr)], 0.010, M["iron"], smooth_path=False, n=12)
    for x in (x0 + 0.10, (x0 + x1) / 2, x1 - 0.10):
        r.tube(f"stangenhalter{x:.2f}", [(x, yr, zr), (x, y0 + 0.01, zr)], 0.006, M["iron"], smooth_path=False)
    def hook(x):
        r.tube(f"haken{x:.2f}", [(x, yr - 0.052, zr + 0.004), (x, yr - 0.060, zr + 0.014), (x, yr - 0.044, zr + 0.022), (x, yr - 0.010, zr + 0.017), (x, yr + 0.013, zr + 0.004), (x, yr + 0.010, zr - 0.012), (x, yr - 0.008, zr - 0.015)], 0.0033, M["iron"], n=6)["hangs"] = 1
        return (x, yr - 0.050, zr + 0.012)
    specs = [(-0.78, 0.075, 0.050, 0.13, True), (-0.575, 0.092, 0.060, 0.15, False), (-0.335, 0.112, 0.055, 0.17, True), (-0.075, 0.125, 0.065, 0.17, False), (0.165, 0.095, 0.050, 0.15, True)]
    for k, (x, rad, dep, hd, ins) in enumerate(specs):
        pan(r, f"pfanne{k}", *hook(x), rad, dep, hd, M, inside=ins, tilt=(1.5, -2, 1, -1, 2.5)[k])
    # ladle, skimmer, and the hook that is empty because she took the good one along
    for k, (x, rad) in enumerate(((0.625, 0.044), (0.735, 0.036))):
        h = hook(x)
        r.tube(f"kelle{k}", [(h[0], h[1] - 0.002, h[2]), (x, h[1] - 0.02, h[2]), (x, h[1] - 0.30, h[2] + 0.002), (x, h[1] - 0.335, h[2] + 0.022)], 0.0045, M["tin"], n=6)["hangs"] = 1
        r.lathe(f"kelle{k}s", [(0, 0), (rad * 0.6, 0.006), (rad * 0.92, 0.022), (rad, 0.034), (rad * 0.95, 0.034), (rad * 0.86, 0.022), (rad * 0.55, 0.009), (0, 0.004)], M["tin"], (x, h[1] - 0.366, h[2] + 0.022 + rad * 0.6), roll=20, n=24)["hangs"] = 1
    hook(0.40)
    # little lamp under the lintel: it has been on since the departure
    xl, zl = (x0 + x1) / 2, Z0 + 0.36
    r.lathe("dunst_f", [(0.018, -0.052), (0.020, -0.030), (0.034, -0.012), (0.036, 0.0)], M["brass"], (xl, y0, zl), n=24)["hangs"] = 1
    r.lathe("dunst_b", [(0, -0.118), (0.018, -0.112), (0.028, -0.094), (0.026, -0.074), (0.016, -0.054), (0, -0.052)], plain("birne", (0.02, 0.016, 0.01), 0.3, emission=(1.0, 0.72, 0.40), strength=22.0), (xl, y0, zl), n=24)["hangs"] = 1


def stirring_gear(r, M, y):
    """No. 11: clock spring, bevel gears, wooden spoon. It stirs. In the pot: something that was soup in spring."""
    x, z = RANGE[0] + 0.70, Z0 + 0.51
    brass, iron, oak = M["brass"], M["iron"], M["oak"]
    green = M["green"]
    rad, h = 0.135, 0.165
    r.lathe("topf", [(0, 0), (rad * 0.95, 0), (rad, 0.008), (rad, h), (rad + 0.007, h + 0.002), (rad + 0.007, h + 0.007), (rad - 0.004, h + 0.007), (rad - 0.004, h * 0.72), (0, h * 0.70)], green, (x, y + 0.003, z), n=44)
    r.lathe("topf_rand", [(rad + 0.0075, h + 0.001), (rad + 0.0085, h + 0.0045), (rad + 0.0065, h + 0.0085), (rad - 0.0045, h + 0.0080)], M["black"], (x, y + 0.003, z), n=44)
    r.lathe("suppe", [(0, h * 0.745), (rad * 0.5, h * 0.75), (rad - 0.004, h * 0.735)], plain("suppe", (0.33, 0.13, 0.030), 0.30), (x, y + 0.003, z), n=36)
    for s in (-1, 1):
        r.tube(f"topf_griff{s}", [(x + s * rad, y + h * 0.72, z - 0.035), (x + s * (rad + 0.030), y + h * 0.78, z - 0.028), (x + s * (rad + 0.030), y + h * 0.78, z + 0.028), (x + s * rad, y + h * 0.72, z + 0.035)], 0.006, M["black"], n=8)
    # stand: iron foot beside the pot, arm above it
    sx = x + 0.235
    r.box("rw_fuss", (sx - 0.050, y + 0.003, z - 0.075), (sx + 0.050, y + 0.018, z + 0.075), iron, "z", 0.004, "props")
    r.tube("rw_saeule", [(sx, y + 0.015, z), (sx, y + 0.40, z)], 0.011, brass, smooth_path=False, n=14)
    ya = y + 0.37
    r.tube("rw_arm", [(sx, ya, z), (x - 0.03, ya, z)], 0.009, brass, smooth_path=False, n=12)
    r.lathe("rw_muffe", [(0.018, -0.022), (0.021, -0.018), (0.021, 0.018), (0.018, 0.022), (0, 0.022)], iron, (sx, ya, z), n=20)
    r.lathe("rw_muffe2", [(0.016, -0.028), (0.018, -0.024), (0.018, 0.024), (0.016, 0.028), (0, 0.028)], iron, (x, ya, z), n=20)
    # spring drum with key
    r.lathe("rw_trommel", [(0, 0), (0.052, 0), (0.055, 0.004), (0.055, 0.044), (0.052, 0.048), (0, 0.048)], brass, (sx - 0.105, ya + 0.075, z - 0.024), roll=90, n=36)
    r.gear("rw_rad1", 0.062, 36, brass, (sx - 0.105, ya + 0.075, z + 0.032), thick=0.005, yaw=0)
    r.gear("rw_rad2", 0.030, 18, iron, (sx - 0.105 - 0.092, ya + 0.075, z + 0.032), thick=0.006, phase=0.1)
    r.box("rw_blech", (x - 0.010, ya + 0.008, z - 0.030), (sx - 0.02, ya + 0.140, z - 0.026), brass, "x", 0.002, "props")
    r.gear("rw_krone", 0.034, 20, brass, (x, ya + 0.045, z + 0.004), thick=0.006, roll=90)
    r.tube("rw_schluessel", [(sx - 0.105, ya + 0.075, z + 0.036), (sx - 0.105, ya + 0.075, z + 0.066)], 0.004, iron, smooth_path=False)
    for s in (-1, 1):
        r.lathe(f"rw_fluegel{s}", [(0, -0.003), (0.014, -0.0025), (0.016, 0), (0.014, 0.0025), (0, 0.003)], iron, (sx - 0.105 + s * 0.015, ya + 0.075, z + 0.070), roll=90, n=18)
    # shaft and spoon
    r.tube("rw_welle", [(x, ya + 0.046, z), (x, y + 0.235, z)], 0.0055, iron, smooth_path=False)
    r.lathe("rw_klemme", [(0.0, -0.016), (0.013, -0.016), (0.013, 0.016), (0, 0.016)], brass, (x, y + 0.235, z), n=16)
    r.tube("rw_loeffel", [(x, y + 0.245, z), (x + 0.018, y + 0.17, z + 0.012), (x + 0.055, y + 0.085, z + 0.035)], lambda t: 0.007 + 0.002 * t, oak, n=8)
    bs.tag(r, "rw_zettel", r.pics / "z_ruehren.jpg", (sx + 0.010, y + 0.215, z + 0.018), 0.115, yaw=6, tilt=-3, string=(sx, y + 0.30, z + 0.013))


# ------------------------------------------------------------------- places

def back_right(r, M):
    """Worktop between range and corner, spice shelf above: sixteen jars, one shelf wrong."""
    x0, x1 = RANGE[1] + 0.06, X1 - 0.58
    zf = Z0 + 0.60
    cabinet(r, "us_r", x0, x1, Z0, zf, 4, M)
    r.box("ap_r", (x0 - 0.012, TOP - 0.04, Z0 + 0.002), (X1 - 0.002, TOP, zf + 0.032), M["top"], "x", 0.006, "props")
    # spice shelf
    a, b = 0.98, 2.42
    for k, y in enumerate((0.36, 0.605)):
        r.box(f"gw_brett{k}", (a, y - 0.018, Z0 + 0.001), (b, y, Z0 + 0.115), M["oak"], "x", 0.003, "props")
        r.tube(f"gw_reling{k}", [(a + 0.01, y + 0.028, Z0 + 0.108), (b - 0.01, y + 0.028, Z0 + 0.108)], 0.0035, M["brass"], smooth_path=False)
    for x in (a, b):
        r.box(f"gw_seite{x}", (x - 0.009 if x == a else x - 0.009, 0.32, Z0 + 0.001), (x + 0.009, 0.80, Z0 + 0.125), M["oak"], "y", 0.005, "props")
    r.box("gw_kopf", (a - 0.03, 0.80, Z0 + 0.001), (b + 0.03, 0.822, Z0 + 0.145), M["oak"], "x", 0.004, "props")
    rng = random.Random(5)
    names = [s[0] for s in kb.SPICES]
    for k, n in enumerate(names):
        row, col = divmod(k, 8)
        y = (0.605, 0.36)[row]
        x = a + 0.105 + (b - a - 0.21) * col / 7 + rng.uniform(-0.010, 0.010)
        rad = rng.uniform(0.037, 0.044)
        if n == "Vanille":
            continue                                              # empty space with a ring of dust: she likes vanilla
        spice_jar(r, f"gewuerz{k}", (x, y, Z0 + 0.058), rad, rng.uniform(0.118, 0.142), r.pics / f"g_{kb.slug(n)}.jpg", M, yaw=rng.uniform(-9, 9), lid="cork" if row else "china")
    # top of the shelf
    for k, (x, rad) in enumerate(((1.12, 0.055), (1.28, 0.062))):
        plate(r, f"teller_gw{k}", (x + 0.06 * k, 0.824 + (0.095 + 0.01 * k) * 0.985, Z0 + 0.030 + 0.02 * k), 0.095 + 0.01 * k, M, roll=80)
    r.ph("antique_ceramic_vase_01", (2.22, 0.823, Z0 + 0.075), yaw=20, scale=0.42)
    r.ph("brass_goblets", (1.86, 0.823, Z0 + 0.075), pick=[0], yaw=0, scale=0.8)
    # on the worktop
    t = TOP
    r.ph("wooden_cutting_board", (1.05, t, Z0 + 0.37), yaw=78, name="schneidebrett")
    lem = r.support([1.02], [Z0 + 0.36], t + 0.1)
    r.ph("lemon", (0.99, lem, Z0 + 0.30), yaw=40, scale=0.92)
    r.ph("food_lime_01", (1.07, lem, Z0 + 0.40), yaw=10)
    r.ph("jug_01", (1.36, t, Z0 + 0.20), yaw=-35, scale=0.68)
    r.ph("ceramic_pot", (1.80, t, Z0 + 0.24), yaw=12, scale=0.36, name="steinguttopf")
    r.ph("tea_set_01", (2.10, t, Z0 + 0.24), pick=[8, 9], yaw=35, scale=0.95, name="teekanne")
    r.ph("tea_set_01", (2.40, t, Z0 + 0.38), pick=[4], yaw=-20, scale=0.95, name="untertasse")
    r.ph("tea_set_01", (2.40, t + 0.010, Z0 + 0.38), pick=[0], yaw=-60, scale=0.95, name="tasse")
    cookie_jar(r, (0.80, t, Z0 + 0.150), M)
    r.image_plane("rezept", r.pics / "rezept.jpg", (1.55, t + 0.115, Z0 + 0.46), 0.155, normal_yaw=-14, roll=-22, curl=0.004)["hangs"] = 1
    r.box("rezept_halter", (1.46, t, Z0 + 0.41), (1.64, t + 0.012, Z0 + 0.47), M["oak"], "x", 0.003, "props", yaw=-14)


def cookie_jar(r, at, M):
    x, y, z = at
    prof = [(0, 0), (0.070, 0), (0.078, 0.006), (0.094, 0.050), (0.096, 0.105), (0.084, 0.150), (0.070, 0.166), (0.070, 0.174), (0.076, 0.178), (0, 0.178)]
    r.lathe("keksdose", prof, M["china"], at, n=40)
    r.lathe("keksdose_ring", [(0.0945, 0.060), (0.0968, 0.064), (0.0972, 0.076), (0.0966, 0.080)], M["china_blue"], at, n=40)
    r.lathe("keksdose_d", [(0.079, 0.178), (0.080, 0.183), (0.066, 0.196), (0.030, 0.206), (0.012, 0.209), (0.010, 0.216), (0.018, 0.226), (0.016, 0.238), (0, 0.243)], M["china"], at, n=36)
    curved_label(r, "keksdose_l", r.pics / "z_keks.jpg", (x, y + 0.112, z), 0.0975, 0.115, 8)


def sink(r, M):
    """Stone sink below the window, brass tap, plate rack, washing-up that has been waiting since the departure."""
    z0, z1 = Z0 + 0.60 + 0.06, 0.02
    xf = X1 - 0.60
    st, w = M["stone"], 0.052
    y1, y0 = TOP + 0.005, TOP - 0.235
    r.box("spuele_v", (xf, y0, z0), (xf + w, y1, z1), st, "z", 0.010, "props")
    r.box("spuele_h", (X1 - 0.075, y0, z0), (X1 - 0.002, y1, z1), st, "z", 0.010, "props")
    r.box("spuele_l", (xf + w - 0.004, y0, z0), (X1 - 0.07, y1, z0 + w), st, "x", 0.010, "props")
    r.box("spuele_r", (xf + w - 0.004, y0, z1 - w), (X1 - 0.07, y1, z1), st, "x", 0.010, "props")
    r.box("spuele_m", (xf + w - 0.004, y0 + 0.06, (z0 + z1) / 2 - 0.02), (X1 - 0.07, y1 - 0.03, (z0 + z1) / 2 + 0.02), st, "x", 0.010, "props")
    r.box("spuele_b", (xf + 0.01, y0 - 0.02, z0 + 0.01), (X1 - 0.004, y0 + 0.045, z1 - 0.01), st, "z", 0.010, "props")
    for z in (z0 + 0.07, z1 - 0.07):                                # brick piers
        r.box(f"spuele_p{z:.2f}", (xf + 0.05, Y0, z - 0.06), (X1 - 0.002, y0 - 0.019, z + 0.06), M["plaster"], "y", 0.006, "props")
    # gingham curtain between the piers
    c = cloth(r, "karo_blau", 0.24)
    curtain(r, "spuelvorhang", (xf + 0.075, y0 - 0.055, z0 + 0.135), (0, 0, 1), z1 - z0 - 0.27, 0.545, c, 13, 0.016)
    r.tube("vorhangstange", [(xf + 0.075, y0 - 0.050, z0 + 0.12), (xf + 0.075, y0 - 0.050, z1 - 0.12)], 0.006, M["brass"], smooth_path=False)
    # tap from the wall
    zt = (z0 + z1) / 2 - 0.28
    yt = 0.125
    for s in (-0.075, 0.075):
        r.lathe(f"hahn_ros{s}", [(0.026, 0), (0.026, 0.004), (0.014, 0.012), (0.012, 0.050)], M["brass"], (X1 - 0.001, yt, zt + s), pitch=90, n=24)
        r.lathe(f"hahn_kr{s}", [(0, 0), (0.012, 0), (0.014, 0.004), (0.014, 0.018), (0.008, 0.024), (0.006, 0.040), (0, 0.040)], M["brass"], (X1 - 0.050, yt + 0.010, zt + s), n=18)
        for a in (0, 90):
            q = Vector((math.cos(math.radians(a + 20)), 0, math.sin(math.radians(a + 20)))) * 0.028
            p = Vector((X1 - 0.050, yt + 0.046, zt + s))
            r.tube(f"hahn_kreuz{s}{a}", [p - q, p + q], 0.0045, M["brass"], smooth_path=False)
    r.tube("hahn_quer", [(X1 - 0.050, yt, zt - 0.090), (X1 - 0.050, yt, zt + 0.090)], 0.013, M["brass"], smooth_path=False, n=14)
    r.tube("hahn_bogen", [(X1 - 0.050, yt, zt), (X1 - 0.075, yt + 0.10, zt), (X1 - 0.16, yt + 0.155, zt), (X1 - 0.25, yt + 0.10, zt), (X1 - 0.262, yt + 0.035, zt)], 0.0095, M["brass"], n=14)
    r.lathe("tropfen", [(0, 0), (0.0032, 0.003), (0.0036, 0.006), (0.0015, 0.012), (0, 0.016)], plain("wasser", (0.55, 0.62, 0.65), 0.03, 0.4), (X1 - 0.262, yt + 0.014, zt), n=12)["hangs"] = 1
    # wooden draining board towards the garden door, with a plate rack
    b0, b1 = z1, z1 + 0.62
    r.box("abtropf", (xf, TOP - 0.035, b0 + 0.002), (X1 - 0.002, TOP, b1), M["top"], "z", 0.006, "props")
    cabinet(r, "us_f", xf + 0.03, X1 + 0.004, b0 + 0.004, b1 - 0.01, 1, M, front="x")
    for k in range(7):
        x = xf + 0.09 + 0.062 * k
        r.box(f"rille{k}", (x, TOP + 0.0001, b0 + 0.03), (x + 0.010, TOP + 0.0014, b1 - 0.06), M["oak"], "z", 0.0005, "props")
    # plate rack: two rails with pegs
    zc = b0 + 0.30
    for x in (X1 - 0.33, X1 - 0.15):
        r.box(f"halter{x:.2f}", (x - 0.010, TOP + 0.0014, zc - 0.22), (x + 0.010, TOP + 0.020, zc + 0.22), M["oak"], "z", 0.003, "props")
        for k in range(10):
            z = zc - 0.20 + 0.044 * k
            r.tube(f"halter_s{x:.2f}{k}", [(x, TOP + 0.018, z), (x, TOP + 0.115, z)], 0.0045, M["oak"], smooth_path=False, n=6)
    for k in range(6):
        rad = 0.118 if k < 4 else 0.092
        z = zc - 0.20 + 0.044 * k + 0.013
        plate(r, f"teller_ab{k}", (X1 - 0.24, TOP + 0.012 + rad, z), rad, M, roll=84 + (k % 3))
    # sink contents
    r.ph("pot_enamel_01", (X1 - 0.36, y0 + 0.045, z1 - 0.26), yaw=100, roll=8, scale=0.82, name="kasserolle")
    r.ph("wooden_bucket_01", (xf - 0.24, Y0, z1 + 0.33), yaw=30, scale=0.56)


def cloth(r, name, size):
    m = plain(name, (1, 1, 1), 0.95, image_path=r.pics / f"{name}.jpg")
    m["size"], m["px"] = size, 512
    return m


def curtain(r, name, at, along, w, h, mat, folds, amp, lm="props"):
    """Gathered cloth hanging from a rod: origin = upper start, along = direction of the rod."""
    a = Vector(along)
    n = Vector((0, 1, 0)).cross(a)
    size = mat["size"]
    nx, ny = folds * 8, 10
    vs, fs, uv = [], [], []
    for j in range(ny + 1):
        t = j / ny
        for i in range(nx + 1):
            s = i / nx
            ph = s * folds * 2 * math.pi
            d = amp * (0.55 + 0.45 * t) * (math.sin(ph) + 0.25 * math.sin(ph * 0.37 + 1.3 + t))
            vs.append(Vector(at) + a * (w * s + amp * 0.35 * math.sin(2 * ph) * t) + n * d + Vector((0, -h * t - 0.004 * math.sin(s * 9) * t, 0)))
    for j in range(ny):
        for i in range(nx):
            q = j * (nx + 1) + i
            fs.append((q, q + nx + 1, q + nx + 2, q + 1))
            uv += [(x * w * 1.6 / nx / size, -y * h / ny / size) for x, y in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))]
    o = r.mesh(name, vs, fs, mat, uv, lm, True, sharp=180)
    o["hangs"] = 1
    bs.unfolded(o)
    return o


def sill(r, M):
    """Window sill: herbs, and a cactus with a visitor's chair."""
    y = WIN[2] + 0.0285
    x = X1 + 0.02
    herb(r, "k_basil", (x, y, -1.42), 0.062, "basilikum", M, 1)
    herb(r, "k_schnitt", (x + 0.01, y, -1.17), 0.055, "schnittlauch", M, 2)
    herb(r, "k_petersilie", (x, y, -0.93), 0.060, "petersilie", M, 3)
    herb(r, "k_rosmarin", (x + 0.02, y, 0.10), 0.066, "rosmarin", M, 4)
    cactus(r, "k_kaktus", (x, y, -0.18), M)
    r.ph("painted_wooden_chair_02", (x - 0.01, y, -0.36), yaw=0, scale=0.115, name="stuhl_kaktus", tris=900)
    bs.tag(r, "z_giessen", r.pics / "z_giessen.jpg", (X1 - 0.004 - 0.075, y + 0.045, -0.62), 0.11, yaw=-90, tilt=2, roll=-12)
    r.box("z_klotz", (X1 - 0.066, y, -0.66), (X1 - 0.040, y + 0.03, -0.58), M["oak"], "z", 0.002, "props")


def window_curtains(r, M):
    c = cloth(r, "karo_blau", 0.24)
    x, y = X1 - 0.055, WIN[3] + 0.045
    r.tube("gardinenstange", [(x, y, WIN[0] - 0.22), (x, y, WIN[1] + 0.22)], 0.009, M["brass"], smooth_path=False, n=12)
    for z in (WIN[0] - 0.22, WIN[1] + 0.22):
        r.lathe(f"gardinenknopf{z:.2f}", [(0, -0.018), (0.014, -0.010), (0.018, 0), (0.014, 0.010), (0, 0.018)], M["brass"], (x, y, z), n=16)["hangs"] = 1
    for z in (WIN[0] - 0.14, WIN[1] + 0.14):
        r.tube(f"gardinenhalter{z:.2f}", [(x, y, z), (X1, y, z)], 0.006, M["brass"], smooth_path=False)
    for k, z in enumerate((WIN[0] - 0.19, WIN[1] - 0.05)):
        curtain(r, f"gardine{k}", (x, y + 0.006, z), (0, 0, 1), 0.24, 1.56 if k else 1.30, c, 5, 0.022)


def cup(r, name, at, rad, M, yaw=0.0, mat="china", band="china_blue"):
    x, y, z = at
    h = rad * 1.7
    r.lathe(name, [(0, 0), (rad * 0.62, 0), (rad * 0.66, 0.003), (rad * 0.80, h * 0.25), (rad * 0.98, h * 0.75), (rad, h), (rad * 0.94, h), (rad * 0.88, h * 0.70), (rad * 0.60, h * 0.12), (0, h * 0.10)], M[mat], at, n=26)
    r.lathe(f"{name}_b", [(rad * 1.001 + 0.0004, h * 0.86), (rad * 1.004 + 0.0006, h * 0.98)], M[band], at, n=26)
    m = env.rot(yaw)
    pts = [Vector(at) + m @ Vector(q) for q in ((rad * 0.94, h * 0.80, 0), (rad * 1.50, h * 0.82, 0), (rad * 1.45, h * 0.35, 0), (rad * 0.86, h * 0.26, 0))]
    r.tube(f"{name}_g", pts, rad * 0.085, M[mat], n=7)


def crockery(r, M, lv):
    """Blue dresser: everything put away, nothing in its place."""
    zb = Z0 + 0.085
    y = lv[2]
    for k, (x, rad) in enumerate(((-2.86, 0.104), (-2.62, 0.110), (-2.385, 0.098))):
        plate(r, f"bf_t{k}", (x, y + 0.003 + rad * 0.985, zb), rad, M, roll=79, rim=("green", "china_blue", "china_blue")[k])
    y = lv[1]
    for k in range(7):
        plate(r, f"bf_s{k}", (-2.86 + 0.002 * (k % 3), y + 0.0005 + 0.0092 * k, zb + 0.075), 0.092, M, yaw=31 * k)
    for k, (x, a) in enumerate(((-2.64, 40), (-2.51, -30), (-2.375, 55))):
        cup(r, f"bf_c{k}", (x, y, zb + 0.07 + 0.012 * (k % 2)), 0.040, M, a, mat="green" if k == 1 else "china", band="black" if k == 1 else "china_blue")
    y = lv[0]
    r.ph("strawberry_chocolate_cake", (-2.46, y, zb + 0.17), yaw=30, scale=0.82)
    plate(r, "bf_g", (-2.80, y + 0.003 + 0.145 * 0.985, zb - 0.005), 0.145, M, roll=80)
    r.ph("jug_01", (-2.80, y, zb + 0.15), yaw=-120, scale=0.62, name="kaennchen")
    if len(lv) > 3:
        r.ph("brass_goblets", (-2.80, lv[3], zb + 0.07), pick=[1], yaw=0, scale=0.75, name="pokal")


def back_left(r, M):
    """Blue dresser and a worktop with bread."""
    x0, x1 = -2.02, RANGE[0] - 0.06
    zf = Z0 + 0.60
    cabinet(r, "us_l", x0, x1, Z0, zf, 3, M)
    r.box("ap_l", (x0 - 0.02, TOP - 0.04, Z0 + 0.002), (x1 + 0.012, TOP, zf + 0.032), M["top"], "x", 0.006, "props")
    c = r.ph("painted_wooden_cabinet_02", (-2.62, Y0, Z0 + 0.38), yaw=0, name="buffet", tris=16000)
    crockery(r, M, [q for q in r.levels(c, x=-2.55, z=Z0 + 0.20) if q > 0.1])
    t = TOP
    # bread, dough bowl under a cloth, flour
    r.ph("wooden_cutting_board", (-1.02, t, Z0 + 0.36), yaw=4, name="brotbrett", scale=1.05)
    b = r.support([-1.02], [Z0 + 0.36], t + 0.1)
    loaf(r, "brot", (-1.05, b, Z0 + 0.35), 0.13, 12)
    r.ph("wooden_bowl_01", (-1.52, t, Z0 + 0.34), yaw=0, name="teigschuessel")
    r.ph("brass_pot_01", (-1.84, t, Z0 + 0.20), yaw=30, scale=0.72)
    r.ph("metal_jug", (-1.30, t, Z0 + 0.15), yaw=60, scale=0.85)
    # plate rail above
    y = 0.42
    r.box("tellerbord", (-1.98, y - 0.018, Z0 + 0.001), (-1.06, y, Z0 + 0.10), M["oak"], "x", 0.003, "props")
    r.box("tellerbord_l", (-1.98, y, Z0 + 0.088), (-1.06, y + 0.014, Z0 + 0.10), M["oak"], "x", 0.002, "props")
    for x in (-1.90, -1.14):
        r.box(f"tellerbord_k{x}", (x - 0.012, y - 0.11, Z0 + 0.001), (x + 0.012, y - 0.018, Z0 + 0.085), M["oak"], "y", 0.006, "props")
    for k, (x, rad) in enumerate(((-1.83, 0.120), (-1.585, 0.112), (-1.345, 0.122), (-1.155, 0.068))):
        plate(r, f"teller_b{k}", (x, y + 0.004 + rad * 0.985, Z0 + 0.030 + 0.012 * (k % 2)), rad, M, roll=80, rim=("china_blue", "green", "china_blue", "china_blue")[k])


def loaf(r, name, at, rad, yaw=0.0):
    """Round country loaf, cut: crust with flour, crumb."""
    x, y, z = at
    rng = np.random.default_rng(4)
    n, m = 48, 14
    L = Layers(f"{name}_m") if False else None
    crust, crumb = plain("kruste", (0.32, 0.145, 0.052), 0.8), plain("krume", (0.62, 0.47, 0.28), 0.95)
    vs, fs = [], []
    for j in range(m + 1):
        t = j / m
        e = math.sqrt(max(0.0, 1 - t ** 2.4))
        for i in range(n):
            a = i / n * 2 * math.pi
            slash = 0.055 * math.exp(-((math.sin(a * 2 + 0.4)) / 0.16) ** 2) * math.sin(math.pi * min(1, t * 1.05))
            q = rad * (e * (0.95 + 0.05 * math.sin(3 * a + 1)) if j else 0.90) * (1 - slash)
            vs.append((x + q * math.cos(a), y + 0.002 + 0.092 * t * (1 - slash * 1.5), z + q * math.sin(a)))
    for j in range(m):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            fs.append((a, a + n, b + n, b))
    r.mesh(name, vs, fs, crust, None, "props", True, sharp=180)["hangs"] = 1
    # two slices in front
    for k in range(2):
        prof = [(math.cos(q) * 0.100, max(0.0, math.sin(q) ** 0.8) * 0.078) for q in [i / 18 * math.pi for i in range(19)]]
        v2, f2 = [], []
        for d in (0, 0.013):
            v2 += [(p, h + 0.001, d) for p, h in prof]
        c = len(prof)
        f2 = [tuple(range(c - 1, -1, -1)), tuple(range(c, 2 * c))]
        o = r.mesh(f"{name}_s{k}", v2, f2, crumb, None, "props", False, (x + 0.11 + 0.012 * k, y + 0.018 * k + 0.001, z + 0.145), yaw=20 + 14 * k, roll=-88 + 6 * k)
        o["hangs"] = 1
        q2 = [(i, i + 1, c + i + 1, c + i) for i in range(c - 1)] + [(c - 1, 0, c, 2 * c - 1)]
        o = r.mesh(f"{name}_r{k}", v2, q2, crust, None, "props", True, (x + 0.11 + 0.012 * k, y + 0.018 * k + 0.001, z + 0.145), yaw=20 + 14 * k, roll=-88 + 6 * k, sharp=50)
        o["hangs"] = 1


def left_wall(r, M):
    """Sideboard with cake, blackboard, storage jars, the plan of the egg machine."""
    X = X0
    # storage shelf: two boards on iron brackets
    zs0, zs1 = -1.05, 0.62
    for k, y in enumerate((0.62, 0.98)):
        r.box(f"vb{k}", (X + 0.001, y - 0.026, zs0), (X + 0.235, y, zs1), M["oak"], "z", 0.004, "props")
        for z in (zs0 + 0.18, zs1 - 0.18):
            r.tube(f"vb_k{k}{z:.2f}", [(X + 0.008, y - 0.21, z), (X + 0.012, y - 0.036, z), (X + 0.20, y - 0.034, z)], 0.007, M["iron"], smooth_path=False)
            r.tube(f"vb_s{k}{z:.2f}", [(X + 0.008, y - 0.19, z), (X + 0.08, y - 0.14, z), (X + 0.17, y - 0.038, z)], 0.005, M["iron"])
    cols = {"Mehl": (0.80, 0.76, 0.68), "Zucker": (0.82, 0.81, 0.78), "Grieß": (0.74, 0.62, 0.36), "Linsen": (0.26, 0.17, 0.09), "Erbsen": (0.30, 0.40, 0.12), "Reis": (0.78, 0.73, 0.62), "Knöpfe": (0.42, 0.14, 0.12), "Kaffee": (0.07, 0.035, 0.018), "Nudeln": (0.74, 0.54, 0.22), "Bohnen": (0.62, 0.56, 0.46)}
    rng = random.Random(8)
    for k, (n, _) in enumerate(kb.STORES):
        row, col = divmod(k, 5)
        rad = rng.uniform(0.068, 0.084)
        z = zs1 - 0.13 - (zs1 - zs0 - 0.26) * col / 4 + rng.uniform(-0.015, 0.015)
        glass_jar(r, f"vorrat{k}", (X + 0.122, (0.98, 0.62)[row], z), rad, rng.uniform(0.215, 0.265), rng.uniform(0.45, 0.92), cols[n], r.pics / f"g_{kb.slug(n)}.jpg", M, yaw=90 + rng.uniform(-10, 10))
    # sideboard
    s = r.ph("painted_wooden_cabinet", (X + 0.33, Y0, -0.62), yaw=90, name="anrichte", tris=9000)
    t = s["box"][4]
    r.ph("carved_wooden_plate", (X + 0.33, t, -0.88), yaw=20, name="kuchenplatte")
    kp = r.support([X + 0.33], [-0.88], t + 0.15)
    r.ph("carrot_cake", (X + 0.33, kp, -0.88), yaw=20, scale=0.92)
    r.ph("alarm_clock_01", (X + 0.24, t, -0.34), yaw=80)
    r.ph("vintage_electric_kettle", (X + 0.28, t, -0.56), yaw=70, scale=0.8) if t < 0.35 else None
    # table with fruit
    q = r.ph("WoodenTable_01", (X + 0.36, Y0, 0.86), yaw=90, scale=0.92, name="obsttisch")
    t2 = q["box"][4]
    bowl = r.ph("wooden_bowl_01", (X + 0.36, t2, 0.52), yaw=0, scale=1.12, name="obstschale")
    fy = t2 + 0.030
    r.ph("bananas", (X + 0.37, fy + 0.036, 0.50), pick=[2], yaw=200, scale=0.95)
    for k, (a, dx, dz, dy) in enumerate((("food_apple_01", -0.070, 0.055, 0), ("food_apple_01", 0.050, 0.085, 0.002), ("food_pomegranate_01", 0.080, -0.045, 0.0), ("food_pears_asian_01", -0.060, -0.075, 0.0))):
        r.ph(a, (X + 0.36 + dx, fy + dy, 0.52 + dz), yaw=70 * k, roll=(8, -14, 10, 5)[k], scale=0.95, name=f"obst{k}")["hangs"] = 1
    r.ph("wicker_basket_02", (X + 0.34, t2, 1.36), yaw=80, scale=0.9, name="brotkorb")
    bt = r.support([X + 0.34], [1.36], t2 + 0.25)
    for k, (dx, dz, a) in enumerate(((-0.05, 0.05, 20), (0.05, -0.02, 130), (-0.02, -0.07, 75))):
        r.ph("croissant", (X + 0.34 + dx, bt + 0.004 + 0.022 * k, 1.36 + dz), yaw=a, scale=0.85, name=f"hoernchen{k}")["hangs"] = 1
    r.ph("wine_bottles_01", (X + 0.20, t2, 0.96), pick=[0], yaw=0, name="flasche")
    r.ph("jug_01", (X + 0.30, t2, 1.08), yaw=130, scale=0.8, name="krug_l")
    # blackboard: what there is to eat
    b = r.image_plane("tafel", r.pics / "tafel.jpg", (X + 0.024, 0.64, 1.22), 0.62, normal_yaw=90, tilt=-0.8, rough=0.7, bild="tafel")
    b["hangs"], b["px"] = 1, 1.5
    from PIL import Image
    iw, ih = Image.open(r.pics / "tafel.jpg").size
    frame(r, "tafel_r", (X, 0.64, 1.22), 0.62, 0.62 * ih / iw, 0.040, M["oak"], 90, -0.8)
    e = r.image_plane("eieruhr", r.pics / "eieruhr.jpg", (X + 0.006, 0.66, 1.98), 0.52, normal_yaw=90, tilt=1.2, curl=0.010, bild="eieruhr")
    e["hangs"] = 1
    # apron, wall clock
    bs.wall_clock(r, "kuechenuhr", (X - 0.002, 1.30, 1.22), 0.130, bs.dial(r.pics / "zb_kueche.jpg", 10, 8, 1, name="gleich gibt's Essen"), M["enamel"], yaw=90, thick=0.05)
    r.ph("ceramic_pot", (X + 0.30, Y0, 2.02), yaw=70, scale=0.70, name="gurkentopf")
    r.ph("bar_chair_round_01", (X + 0.98, Y0, 1.02), yaw=30, name="hocker")


def frame(r, name, at, w, h, b, mat, yaw, tilt=0.0, t=0.030):
    """Four mitred laths around a picture of w × h whose centre is `at` on the wall."""
    m, A = env.rot(yaw), Vector(at)
    tl = math.radians(tilt)
    for k, (cx, cy, ww, hh) in enumerate(((0, h / 2 + b / 2, w + 2 * b, b), (0, -h / 2 - b / 2, w + 2 * b, b), (w / 2 + b / 2, 0, b, h), (-w / 2 - b / 2, 0, b, h))):
        px, py = cx * math.cos(tl) - cy * math.sin(tl), cx * math.sin(tl) + cy * math.cos(tl)
        c = A + m @ Vector((px, py, t / 2 + 0.002))
        s = Vector((ww / 2, hh / 2, t / 2))
        # boxes are axis-aligned before `yaw`; the small tilt is applied through `roll`/`pitch` of the wall's own axis
        o = r.box(f"{name}{k}", c - s, c + s, mat, "x" if ww > hh else "y", 0.004, "props", yaw=yaw, **({"roll": 0} if not tilt else {}))
        o["hangs"] = 1


def right_front(r, M):
    """Around the garden door: enamel sign, calendar, broom, wellies' corner."""
    X = X1
    s = r.image_plane("schild_labor", r.pics / "s_kueche.jpg", (X - 0.012, 1.42, (DOOR[0] + DOOR[1]) / 2), 0.46, normal_yaw=-90, rough=0.18, seg=6)
    s["hangs"] = 1
    k = r.image_plane("kalender", r.pics / "kalender.jpg", (X - 0.006, 0.62, 2.34), 0.30, normal_yaw=-90, tilt=1.0, curl=0.006, bild="kalender")
    k["hangs"] = 1
    r.ph("wooden_broom", (X - 0.16, Y0, 2.22), yaw=-90, roll=0, pitch=0, name="besen")
    r.ph("painted_wooden_chair_02", (X - 0.42, Y0, 2.70), yaw=-110, name="stuhl")
    r.ph("wicker_basket_01", (X - 0.42, r.support([X - 0.42], [2.70], -0.2), 2.70), yaw=-20, scale=0.85, name="stuhlkorb")


def under_table(r, M):
    y = -0.7095                                                    # shelf below the table
    a = r.ph("wooden_crate_02", (-0.62, y, 0.02), yaw=90, scale=0.52, name="kiste_u")
    r.ph("pot_enamel_01", (0.14, y, 0.02), yaw=50, name="topf_u1")
    r.ph("brass_pot_02", (0.46, y, -0.10), yaw=0, name="topf_u2")
    for i in range(6):
        plate(r, f"teller_u{i}", (-0.17, y + 0.0095 * i, 0.12), 0.125 - (0.02 if i == 5 else 0), M, yaw=40 * i)
    k = r.ph("wicker_basket_01", (0.84, y, 0.10), yaw=8, name="korb_u")
    rng = random.Random(6)
    for i in range(9):
        q = ("sweet_potato", "yellow_onion", "yellow_onion")[i % 3]
        r.ph(q, (0.84 + (i % 3 - 1) * 0.095 + rng.uniform(-0.01, 0.01), y + 0.022 + 0.004 * (i % 2), 0.10 + (i // 3 - 1) * 0.070), yaw=rng.uniform(0, 360), scale=0.95, name=f"gemuese{i}", tris=700)["hangs"] = 1


def hanging(r, M):
    """Drying rod between two beams at the back left and right, and over the worktops."""
    y, z = 1.40, Z0 + 0.95
    for n, a, b in (("l", -2.35, -1.10), ("r", 1.00, 2.75)):
        r.tube(f"trocken_{n}", [(a, y, z), (b, y, z)], 0.011, M["oak"], smooth_path=False, n=10)
        for x in (a + 0.12, b - 0.12):
            r.tube(f"trocken_s{n}{x:.2f}", [(x, y, z), (x, Y1 - 0.02, z)], 0.003, M["cord"], smooth_path=False, n=5)
    for k, (x, kind, l) in enumerate(((-2.12, "lavendel", 0.30), (-1.92, "thymian", 0.26), (-1.70, "salbei", 0.30), (-1.46, "stroh", 0.34), (-1.26, "oregano", 0.27), (1.20, "lorbeer", 0.34), (1.44, "lavendel", 0.32), (1.68, "oregano", 0.28), (2.14, "salbei", 0.31), (2.36, "thymian", 0.27), (2.56, "lavendel", 0.29))):
        bundle(r, f"kraeuter{k}", (x, y + 0.010, z), l, kind, M, seed=20 + k)
    braid(r, "knobi", (1.92, y + 0.010, z), 11, M)
    # enamel lamp over the range side of the table – outside every camera path
    r.tube("lampe_kabel", [(-2.05, Y1 - 0.001, 0.05), (-2.05, 1.62, 0.05)], 0.004, M["black"], smooth_path=False)
    r.lathe("lampe_schirm", [(0.022, 0.16), (0.026, 0.12), (0.045, 0.105), (0.150, 0.030), (0.172, 0.004), (0.174, 0.0), (0.170, 0.001), (0.146, 0.026), (0.040, 0.098)], M["green"], (-2.05, 1.50, 0.05), n=44)
    r.lathe("lampe_birne", [(0, 0), (0.018, 0.004), (0.029, 0.022), (0.028, 0.040), (0.014, 0.066), (0.012, 0.085)], plain("birne", (0.02, 0.016, 0.01), 0.3, emission=(1.0, 0.72, 0.40), strength=22.0), (-2.05, 1.50, 0.05), n=24)["hangs"] = 1


# -------------------------------------------------------------------- light

def light(r):
    r.sky("cloudy_vondelpark", strength=5.0, rotation=40, clamp=8, tint=(0.90, 0.97, 1.08))
    r.sun(SUN, color=(0.93, 0.97, 1.0), strength=6.0, angular_radius=2.6)
    r.backdrop("garten", (X1 + 2.7, 1.2, -0.4), -90, 9.0, 4.4, gain=0.42)
    # stands for the glazed part of the garden wall behind the camera
    r.area("Nordfenster", (1.9, Y1 - 0.25, 2.2), (-0.5, -1, -0.6), 1.6, 1.4, (0.92, 0.97, 1.0), 85)
    r.lamp("Dunstlampe", ((RANGE[0] + RANGE[1]) / 2, 0.845, Z0 + 0.36), (1.0, 0.70, 0.40), 2.2, radius=0.075)
    r.lamp("Anrichtelampe", (-2.05, 1.475, 0.05), (1.0, 0.74, 0.46), 3.0, radius=0.04)
    r.lamp("Herdfeuer", (RANGE[0] + 0.19, -0.25, Z0 + 0.86), (1.0, 0.36, 0.10), 0.35, radius=0.05, flicker=0.35)


def build(r):
    global BILDER
    BILDER = r.pics = pathlib.Path(kb.make())
    r.lightmaps = {"arch": {"size": 2048}, "tisch": {"size": 1024}, "props": {"size": 2048}, "rand": {"size": 2048}}
    r.cfg.update({
        "exposure": 1.3,
        "parallaxBox": {"min": [X0, Y0, Z0], "max": [X1, Y1, Z1]},
        "godrays": {"density": 0.25, "color": [0.88, 0.95, 1.0]},
        "dust": {"count": 160, "min": [-2.2, -0.4, -1.4], "max": [2.6, 1.5, 1.4], "color": [0.95, 0.97, 1.0]},
        "grade": {"temperature": -0.04, "contrast": 1.03, "saturation": 1.06, "lift": [0.0, 0.001, 0.003], "vignette": 0.20},
        "cameraBounds": {"min": [-2.35, 0.05, -0.9], "max": [2.35, 1.6, 2.6]},
        "defaultCamera": {"target": [0, 0.1, 0], "azimuth": -18, "polar": 65, "distance": 2.35},
    })
    M = mats()
    shell(r, M)
    openings(r, M)
    table(r, M)
    y = stove(r, M)
    hood(r, M)
    stirring_gear(r, M, y)
    back_right(r, M)
    sink(r, M)
    sill(r, M)
    window_curtains(r, M)
    back_left(r, M)
    left_wall(r, M)
    right_front(r, M)
    under_table(r, M)
    hanging(r, M)
    light(r)
    bs.finish(r)
    for o in r.scene.objects:                                      # second lightmap: side walls and everything behind the camera
        if o.type == "MESH" and o.get("lm") == "props" and o.data.vertices:
            b = o.get("box")
            if b is None:
                c = [o.matrix_world @ Vector(q) for q in o.bound_box]
                gx, gz = [q.x for q in c], [-q.y for q in c]
                b = (min(gx), 0, min(gz), max(gx), 0, max(gz))
            if b[5] > 0.95 or b[0] > 2.35 or b[3] < -2.05:
                o["lm"] = "rand"


if __name__ == "__main__":
    env.main(build, "kueche")
