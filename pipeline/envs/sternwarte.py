"""
Sternwarte: the observatory on top of the house, blue hour turning into night. Moon through the open slit, oil lamps, a great
brass telescope, and Adele's own sky. Run from the repository root:

  pipeline/.venv/bin/python pipeline/envs/sternwarte.py preview --cam default,links,rechts
  tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/sternwarte.py bake --quality final

Directions around the room are given as az: degrees to the right of "straight behind the table" (−z).
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # must come before mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw

import sternwarte_bilder as bilder
import sternwarte_himmel as himmel
from lib import env, env_mat
from lib.env_mat import Layers, plain, tex
from raeume3_kit import Kit, Local, cached, spine_images

CZ, R, Y0 = 0.30, 3.60, -0.90                          # axis of the drum, radius of the dome, floor
RW = 3.55                                              # inner face of the wainscot
Y1, SK, CY = 0.30, 0.45, 0.75                          # lower edge of the dome, height of its upright skirt, centre of the sphere
SL, ZF = 1.40, 0.90                                    # the slit: |x| < SL from the back over the zenith down to z = ZF
WARM, OIL = (1.0, 0.56, 0.22), (1.0, 0.50, 0.17)
GAIN = 1.3                                             # brightness of the night, for the light and for the picture


def pol(az, rad, y=0.0):
    a = math.radians(az)
    return Vector((rad * math.sin(a), y, CZ - rad * math.cos(a)))


def dome_point(az, v, rad=R):
    """Point of the dome at az, v metres up from its lower edge (upright skirt first, then the sphere)."""
    if v <= SK:
        return pol(az, rad, Y1 + v)
    e = (v - SK) / R
    return pol(az, rad * math.cos(e), CY + rad * math.sin(e))


def open_sky(p):
    return abs(p.x) < SL and p.z < ZF


def picture_layer(L, path, w, h):
    n = L._n("ShaderNodeTexImage", extension="EXTEND")
    n.image = env_mat.image(path, True)
    L.link(L.map((1 / w, 1 / h)), n.inputs[0])
    return n.outputs[0]


# ---------------------------------------------------------------- materials

def dome_material(name, mask, w, h, seed):
    """Tapered boards, painted as a night sky a long time ago: midnight blue, gold leaf, and what forty winters left of both."""
    L = Layers(name)
    lay, gap, bump = L.boards("oak_wood_planks", 0.236, along="v", size=1.3, tone=0.35, val=0.55, sat=0.75, tint=(0.95, 0.85, 0.72), rough=(0.7, 0.28), gap=0.004, depth=0.006, seed=seed)
    u, v = L.xy()
    cloud = L.noise(1.6, 6, 0.6, offset=(seed, 2))
    blue = L.scan("distressed_painted_planks", size=1.6, sat=0.0, val=1.0, tint=(0.030, 0.062, 0.165), rough=(0.5, 0.36), normal=0.4, rot=90, offset=(seed, 0))
    blue = L.tint(blue, (0.45, 0.55, 0.75), L.ramp(cloud, 0.42, 0.66))
    blue = L.tint(blue, (1.35, 1.7, 1.9), L.ramp(v, 1.7, 0.2))                          # lighter towards the horizon, like the real one
    chip = L.noise(0.13, 9, 0.68, stretch=(1, 3.0), offset=(seed, 7))
    keep = L.inv(L.ramp(L.add(chip, L.mul(L.ramp(L.noise(1.1, 4, offset=(seed, 5)), 0.55, 0.75), 0.10)), 0.63, 0.655))
    lay = L.blend(lay, blue, L.mul(keep, L.inv(gap)))
    gold = picture_layer(L, mask, w, h)
    leaf = L.mul(L.ramp(gold, 0.25, 0.6), L.mul(keep, L.ramp(L.noise(0.030, 6, 0.7, offset=(seed, 3)), 0.68, 0.58)))
    lay["color"] = L.mix(lay["color"], (0.80, 0.52, 0.17), L.mul(leaf, 0.92))
    lay["rough"] = L.add(L.mul(lay["rough"], L.inv(leaf)), L.mul(leaf, 0.42))
    run = L.noise(0.10, 5, 0.6, stretch=(1, 16), offset=(seed, 1))
    lay = L.tint(lay, (0.50, 0.46, 0.42), L.mul(L.ramp(run, 0.55, 0.72), 0.7))
    lay = L.tint(lay, (0.35, 0.32, 0.30), L.mul(L.ramp(L.add(v, L.mul(L.noise(0.3, 5), 0.25)), 0.30, 0.10), 0.8))
    return L.out(lay, bump=bump, bump_height=0.005)


def floor_material(w, h):
    L = Layers("dielen")
    u, v = L.xy()
    lay, gap, bump = L.boards("oak_wood_planks", 0.165, length=2.3, size=1.3, res="4k", tone=0.38, val=0.40, sat=0.70, tint=(1.0, 0.80, 0.62), rough=(0.7, 0.16), gap=0.003, depth=0.005, seed=4.0)
    lay = L.tint(lay, (0.55, 0.48, 0.42), L.mul(L.ramp(L.noise(0.8, 7, 0.65), 0.45, 0.70), 0.8))
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (w / 2, h / 2, 0)
    rad = d.outputs["Value"]
    lay = L.tint(lay, (0.40, 0.36, 0.33), L.ramp(L.add(rad, L.mul(L.noise(0.4, 5), 0.5)), 3.4, 3.8))
    path = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(rad, 2.45)), 0.45, 0.05), L.ramp(L.noise(0.7, 4, offset=(3, 9)), 0.40, 0.62))
    lay["color"] = L.mix(lay["color"], (1.5, 1.42, 1.32), L.mul(path, 0.6), "MULTIPLY")                # walked bare all around the table
    # brass band let into the boards, with degrees nobody turned the dome to
    ring = L.math("LESS_THAN", L.math("ABSOLUTE", L.sub(rad, 2.86)), 0.011)
    lay["color"] = L.mix(lay["color"], (0.42, 0.27, 0.10), L.mul(ring, 0.95))
    lay["rough"] = L.add(L.mul(lay["rough"], L.inv(ring)), L.mul(ring, 0.35))
    return L.out(lay, bump=bump, bump_height=0.003)


def carpet_material(f, w):
    L = Layers("teppich")
    weave = L.scan("hessian_230", size=0.30, sat=0.0, val=1.0, normal=1.0, rough=(0.2, 0.78))
    n = L._n("ShaderNodeTexImage", extension="EXTEND")
    n.image = env_mat.image(f, False)
    L.link(L.map((1 / w, 1 / w)), n.inputs[0])
    lay = dict(weave)
    lay["color"] = L.mix(n.outputs[0], weave["color"], 0.45, "MULTIPLY")
    lay["color"] = L.mix(lay["color"], (1.7, 1.7, 1.7), 1.0, "MULTIPLY")
    return L.out(lay)


def table_material():
    """Chart table: wide walnut boards, a dark band with a brass line around them. The middle stays quiet for the game."""
    L = Layers("platte")
    u, v = L.xy()
    lay, gap, bump = L.boards("black_walnut_veneer_02", 0.293, size=1.3, res="4k", tone=0.22, val=0.56, sat=1.08, tint=(1.0, 0.82, 0.66), rough=(0.50, 0.05), gap=0.0010, depth=0.002, seed=6.0)
    lay = L.tint(lay, (0.62, 0.56, 0.50), L.mul(L.ramp(L.noise(0.5, 6, 0.6, stretch=(2.4, 1)), 0.44, 0.70), 0.55))
    edge = L.math("MINIMUM", L.math("MINIMUM", u, L.sub(2.6, u)), L.math("MINIMUM", v, L.sub(1.4, v)))
    band = L.scan("walnut_veneer", size=0.9, val=0.26, tint=(0.80, 0.66, 0.55), rough=(0.6, 0.12))
    lay = L.blend(lay, band, L.math("LESS_THAN", edge, 0.085))
    lines = L.max(L.math("LESS_THAN", L.math("ABSOLUTE", L.sub(edge, 0.085)), 0.0022), L.math("LESS_THAN", L.math("ABSOLUTE", L.sub(edge, 0.074)), 0.0009))
    im = Image.new("L", (1300, 700), 0)                                                 # brass stars in the corners and the middles of the band
    d = ImageDraw.Draw(im)
    for x, y in ((21, 21), (1279, 21), (21, 679), (1279, 679), (650, 21), (650, 679), (21, 350), (1279, 350)):
        bilder.star(d, x, y, 14, 255, 1, 8, 0.34)
    f = bilder.OUT / "intarsien.png"
    im.resize((2600, 1400), Image.LANCZOS).save(f)
    brass = L.max(lines, L.ramp(picture_layer(L, f, 2.6, 1.4), 0.4, 0.6))
    lay["color"] = L.mix(lay["color"], (0.62, 0.42, 0.17), L.mul(brass, 0.92))
    lay["rough"] = L.add(L.mul(lay["rough"], L.inv(brass)), L.mul(brass, 0.30))
    # polish, worn dull where the elbows were; few scratches; one ring from a tea cup (she knows)
    lay["rough"] = L.add(lay["rough"], L.mul(L.ramp(L.noise(0.5, 4, 0.55, stretch=(3, 1), offset=(9, 2)), 0.42, 0.66), 0.12))
    for k, (r, st) in enumerate(((12, 90), (-38, 70))):
        n = L._n("ShaderNodeTexNoise")
        L.link(L.map((3.0, 3.0 / st), (k * 3.1, k), r), n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 14, 1
        s = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(n.outputs[0], 0.5)), 0.0025, 0.0), L.ramp(L.noise(0.35, 3, offset=(k * 5, 2)), 0.58, 0.72))
        lay["color"] = L.mix(lay["color"], (0.46, 0.34, 0.22), L.mul(s, 0.25))
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (2.30, 0.24, 0)
    tea = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(d.outputs["Value"], 0.040)), 0.004, 0.001), L.ramp(L.noise(0.06, 3), 0.35, 0.6))
    lay = L.tint(lay, (0.50, 0.38, 0.28), L.mul(tea, 0.6))
    return L.out(lay, bump=bump, bump_height=0.0012)


# ------------------------------------------------------------- architecture

def around(r, name, prof, rad, y, mat, a0=0.0, a1=360.0, n=96, lm="arch", **k):
    """Profile [(height, inwards)] swept around the axis of the room at radius rad."""
    kit = r.kit
    full = abs(a1 - a0) >= 360
    m = n if full else max(3, int(n * (a1 - a0) / 360))
    az = [a0 + (a1 - a0) * i / m for i in range(m if full else m + 1)]
    return kit.sweep(name, [pol(a, rad, y) for a in az], [Vector((-math.sin(math.radians(a)), 0, math.cos(math.radians(a)))) for a in az],
                     prof, mat, full, lm, **k)


def shell(r, kit):
    m = kit.metals()
    iron, br, wood = m["eisen"], m["messing"], m["nussbaum"]
    w = 2 * R
    r.unique("dielen", (-R, Y0, CZ + R), (1, 0, 0), (0, 0, -1), w, w, floor_material(w, w), px=4096, dens=1.0)
    # wainscot: painted boards behind walnut frames
    paint = tex("blue_painted_planks", size=1.6, sat=0.75, tint=(0.42, 0.50, 0.66), gamma=1.0, name="taefer", px=1024)
    vs, fs, uv, n = [], [], [], 120
    for i in range(n + 1):
        a = 360 * i / n
        vs += [pol(a, RW, Y0), pol(a, RW, 0.12)]
    for i in range(n):
        fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        s0, s1 = math.radians(360 * i / n) * RW / 1.6, math.radians(360 * (i + 1) / n) * RW / 1.6
        q = [(s0, 0), (s1, 0), (s1, 1.02 / 1.6), (s0, 1.02 / 1.6)]
        uv += [(b, a) for a, b in q] if paint.get("grain", "u") == "u" else q
    r.mesh("taefer", vs, fs, paint, uv, "arch", True, sharp=180, dens=0.8)
    for i in range(30):
        a = 12 * i + 6
        c = pol(a, RW - 0.010)
        r.box("stiel", (c.x - 0.035, Y0 + 0.13, c.z - 0.011), (c.x + 0.035, 0.05, c.z + 0.011), wood, "y", 0.004, yaw=-a)
    around(r, "sockel", [(-0.065, -0.01), (0.065, -0.01), (0.065, 0.030), (0.045, 0.038), (-0.065, 0.038)], RW, Y0 + 0.066, wood)
    around(r, "riegel", [(-0.035, -0.01), (0.035, -0.01), (0.035, 0.020), (-0.035, 0.020)], RW, -0.27, wood)
    around(r, "holm", [(-0.055, -0.03), (0.050, -0.03), (0.050, 0.055), (0.030, 0.070), (-0.030, 0.045), (-0.055, 0.040)], RW, 0.075, wood)
    # the ring the dome runs on: rail, rack, rollers
    around(r, "schiene", [(-0.012, -0.04), (0.035, -0.04), (0.035, 0.030), (0.020, 0.030), (0.010, 0.012), (-0.012, 0.012)], RW, 0.137, iron, n=144)
    teeth(r, kit, br)
    ring = [(-0.040, -0.03), (0.045, -0.03), (0.045, 0.045), (0.020, 0.052), (-0.040, 0.050)]
    around(r, "drehkranz", ring, R - 0.02, Y1, iron, n=144)
    for i in range(15):
        a = 24 * i + 12
        p = pol(a, RW - 0.012, 0.208)
        o = r.lathe("laufrolle", [(0, -0.020), (0.034, -0.020), (0.036, -0.010), (0.029, -0.006), (0.029, 0.006), (0.036, 0.010), (0.034, 0.020), (0.010, 0.022), (0.010, 0.032), (0, 0.032)], br, n=20)
        o.data.transform(env.G2B @ Matrix.Translation(p) @ env.rot(-a) @ env.rot(0, 0, 90) @ env.B2G)
        q = pol(a, RW - 0.045)
        r.box("rollenbock", (q.x - 0.014, 0.176, q.z - 0.004), (q.x + 0.014, 0.262, q.z + 0.004), iron, "y", 0.002, "props", yaw=-a)
    # the dome in two halves, open between them
    L = math.pi * R
    H = SK + math.pi * R / 2
    for name, a0, seed in (("rechts", 0.0, 5), ("links", 180.0, 9)):
        mask = cached(r.work / f"kuppel_{name}.pkl", bilder.__file__, lambda name=name, seed=seed: str(bilder.dome(seed, f"kuppel_{name}", R, SK)[0]))
        o = kit.curved(f"kuppel_{name}", lambda u, v, a0=a0: dome_point(a0 + math.degrees(u / R), v), L, H, 64, 34, dome_material(f"kuppel_{name}", mask, L, H, float(seed)), px=4096, dens=0.75)
        s = 1 if name == "rechts" else -1
        kit.cut(o, ((s * SL, 0, 0), (-s, 0, 0)), ((0, 0, ZF), (0, 0, -1)))
    # ribs
    rib = kit.rect(0.055, 0.050, 0.006, base=-0.004)
    for i in range(24):
        a = 15 * i + 7.5
        pts = []
        for k in range(61):
            p = dome_point(a, H * k / 60)
            if open_sky(p) or k == 60:
                break
            pts.append(p)
        if len(pts) < 4:
            continue
        ups = [(Vector((0, min(q.y, CY), CZ)) - q).normalized() for q in pts]
        kit.sweep("rippe", pts, ups, rib, wood)
    for v, prof in ((SK + 0.02, kit.rect(0.070, 0.030, 0.005)), (SK + 1.75, kit.rect(0.055, 0.026, 0.005))):
        run = []
        for k in range(241):
            p = dome_point(1.5 * k + 90, v)
            if open_sky(p):
                if len(run) > 3:
                    purlin(kit, run, prof, wood)
                run = []
            else:
                run.append(p)
        if len(run) > 3:
            purlin(kit, run, prof, wood)
    # iron girders along the slit, riveted
    rho = math.sqrt(R * R - SL * SL)
    end = math.degrees(math.acos((CZ - ZF) / rho))
    for s in (-1, 1):
        pts = [Vector((s * SL, Y1 - 0.03 + (CY - Y1 + 0.03) * i / 3, CZ - rho)) for i in range(3)]
        pts += [Vector((s * SL, CY + rho * math.sin(math.radians(end * i / 40)), CZ - rho * math.cos(math.radians(end * i / 40)))) for i in range(41)]
        ups = [(Vector((s * SL, min(q.y, CY), CZ)) - q).normalized() for q in pts]
        kit.sweep(f"traeger{s}", pts, ups, [(-0.050, -0.10), (0.050, -0.10), (0.050, 0.075), (0.036, 0.075), (0.036, 0.005), (-0.036, 0.005), (-0.036, 0.075), (-0.050, 0.075)], iron)
        for i in range(3, 43, 2):
            for t in (-0.043, 0.043):
                rivet(kit, pts[i] + ups[i] * 0.075 + Vector((t, 0, 0)), ups[i], iron)
    rc = math.sqrt(R * R - (ZF - CZ) ** 2)
    b = math.degrees(math.asin(SL / rc))
    pts = [Vector((rc * math.sin(math.radians(-b + 2 * b * i / 16)), CY + rc * math.cos(math.radians(-b + 2 * b * i / 16)), ZF)) for i in range(17)]
    kit.sweep("traeger_vorn", pts, [(Vector((0, CY, ZF)) - q).normalized() for q in pts], kit.rect(0.10, 0.17, 0.004, base=-0.10), iron)
    # outer skin: only there to stop the moon
    dark = plain("aussen", (0.03, 0.035, 0.04), 0.9)
    vs, fs, nu, nv = [], [], 72, 24
    for j in range(nv + 1):
        for i in range(nu + 1):
            vs.append(dome_point(360 * i / nu, -0.1 + (H + 0.1) * j / nv, R + 0.10))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            fs.append((a, a + nu + 1, a + nu + 2, a + 1))
    o = r.mesh("huelle", vs, fs, dark, [(0.5, 0.5)] * (4 * len(fs)), None, True, sharp=180)
    kit.cut(o, ((SL, 0, 0), (-1, 0, 0)), ((-SL, 0, 0), (1, 0, 0)), ((0, 0, ZF), (0, 0, -1)))
    o["nobake"], o["cast"] = 1, 1
    vs, fs = [], []
    for i in range(nu + 1):
        vs += [pol(360 * i / nu, R + 0.10, Y0 - 0.1), pol(360 * i / nu, R + 0.10, Y1 - 0.05)]
    for i in range(nu):
        fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    o = r.mesh("huelle_wand", vs, fs, dark, [(0.5, 0.5)] * (4 * len(fs)), None, True, sharp=180)
    o["nobake"], o["cast"] = 1, 1


def purlin(kit, run, prof, mat):
    kit.sweep("pfette", run, [(Vector((0, min(q.y, CY), CZ)) - q).normalized() for q in run], prof, mat)


def rivet(kit, p, up, mat):
    o = kit.r.lathe("niet", [(0.0085, 0), (0.0075, 0.0035), (0.004, 0.0060), (0, 0.0066)], mat, n=8)
    o.data.transform(env.G2B @ Matrix.Translation(p) @ align(up) @ env.B2G)


def align(axis, side=None):
    """Rotation that turns +Y into `axis` (and +X as close as possible to `side`)."""
    y = Vector(axis).normalized()
    x = Vector(side) if side else y.orthogonal()
    x = (x - y * x.dot(y)).normalized()
    z = x.cross(y)
    return Matrix(((x.x, y.x, z.x, 0), (x.y, y.y, z.y, 0), (x.z, y.z, z.z, 0), (0, 0, 0, 1)))


def teeth(r, kit, mat):
    """Rack on the inside of the rail: 200 brass teeth in one mesh."""
    vs, fs, uv = [], [], []
    n = 200
    for i in range(n):
        a = 360 * i / n
        k = len(vs)
        for rad, w in ((RW - 0.008, 0.62), (RW - 0.034, 0.34)):
            for y in (0.098, 0.128):
                for s in (-1, 1):
                    vs.append(pol(a + s * w * 0.9, rad, y))
        # 0,1 back low · 2,3 back high · 4,5 front low · 6,7 front high
        for f in ((4, 5, 7, 6), (6, 7, 3, 2), (0, 1, 5, 4), (5, 1, 3, 7), (0, 4, 6, 2)):
            fs.append(tuple(k + q for q in f))
            o = i * 0.137
            uv += [(o, 0.0), (o + 0.06, 0.0), (o + 0.06, 0.06), (o, 0.06)]
    r.mesh("zahnkranz", vs, fs, mat, uv, "arch", dens=0.6)


def terrace(r, kit):
    """The narrow gallery outside, seen through the slit against the valley."""
    st = tex("large_sandstone_blocks_01", size=2.0, sat=0.3, tint=(0.55, 0.55, 0.52), name="sandstein", px=512)
    iron = kit.metals()["eisen"]
    vs, fs, uv, n, y = [], [], [], 24, -0.30
    for i in range(n + 1):
        a = -52 + 104 * i / n
        vs += [pol(a, R + 0.12, y), pol(a, R + 1.15, y), pol(a, R + 1.15, y - 0.25)]
    for i in range(n):
        for k in (0, 1):
            fs.append((3 * i + k, 3 * i + 3 + k, 3 * i + 4 + k, 3 * i + 1 + k))
            uv += [(vs[j].x / 2, (vs[j].z + vs[j].y) / 2) for j in fs[-1]]
    r.mesh("altan", vs, fs, st, uv, "arch", dens=0.5)
    rr = R + 1.02
    az = [-50 + 4 * i for i in range(26)]
    for h, t in ((0.86, 0.016), (0.74, 0.008), (0.10, 0.010)):
        kit.sweep("gelaender", [pol(a, rr, y + h) for a in az], (0, 1, 0), kit.disc(t, 8), iron)
    for i, a in enumerate(az):
        kit.rod("stab", pol(a, rr, y), pol(a, rr, y + (0.86 if i % 5 else 0.93)), 0.013 if i % 5 == 0 else 0.0065, iron, 8, "arch")
        if i % 5 == 0:
            kit.ball("knauf", pol(a, rr, y + 0.95), 0.030, kit.metals()["messing"], "arch", 14, 8)
        elif i % 5 in (1, 3):
            kit.ring("stabring", pol(a, rr, y + 0.42), 0.055, 0.005, iron, (math.sin(math.radians(a)), 0, -math.cos(math.radians(a))), 18, 5, "arch")
    # a geranium that looks after itself
    r.ph("potted_plant_04", pol(-21, rr - 0.17, y), yaw=40, scale=1.25, lm="arch", name="geranie")


def table(r, kit):
    """Chart table with turned legs, 2.6 × 1.4 m."""
    wood, br = kit.metals()["nussbaum"], kit.metals()["messing"]
    r.unique("platte", (-1.3, 0, 0.7), (1, 0, 0), (0, 0, -1), 2.6, 1.4, table_material(), lm="tisch", px=4096)
    r.box("plattenkoerper", (-1.3, -0.045, -0.7), (1.3, -0.0006, 0.7), wood, "x", 0.004, "tisch")
    r.box("plattenleiste", (-1.285, -0.060, -0.685), (1.285, -0.0455, 0.685), wood, "x", 0.004, "tisch")
    for s in (-1, 1):
        r.box(f"zarge_l{s}", (-1.16, -0.185, s * 0.565 - 0.014), (1.16, -0.0605, s * 0.565 + 0.014), wood, "x", 0.003, "tisch")
        r.box(f"zarge_q{s}", (s * 1.165 - 0.014, -0.185, -0.55), (s * 1.165 + 0.014, -0.0605, 0.55), wood, "z", 0.003, "tisch")
    leg = [(0.036, 0.0), (0.044, 0.012), (0.048, 0.040), (0.036, 0.070), (0.028, 0.085), (0.040, 0.100), (0.040, 0.115), (0.030, 0.128), (0.034, 0.20), (0.050, 0.36), (0.058, 0.46), (0.050, 0.535), (0.034, 0.565), (0.046, 0.580), (0.046, 0.600), (0.034, 0.615), (0.034, 0.640)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 1.13, sz * 0.53
            r.lathe(f"bein{sx}{sz}", leg, wood, (x, Y0 + 0.012, z), n=28, lm="tisch")
            r.box(f"beinkopf{sx}{sz}", (x - 0.052, -0.250, z - 0.052), (x + 0.052, -0.0605, z + 0.052), wood, "y", 0.005, "tisch")
            r.box(f"beinklotz{sx}{sz}", (x - 0.042, Y0 + 0.13, z - 0.042), (x + 0.042, Y0 + 0.215, z + 0.042), wood, "y", 0.004, "tisch")
            r.lathe("beinschuh", [(0.040, 0), (0.044, 0.004), (0.044, 0.030), (0.040, 0.034)], br, (x, Y0 + 0.0065, z), n=24, lm="tisch")
        r.box(f"fusssteg{sx}", (sx * 1.13 - 0.022, Y0 + 0.145, -0.489), (sx * 1.13 + 0.022, Y0 + 0.200, 0.489), wood, "z", 0.004, "tisch")
    for k in range(4):
        z = -0.30 + 0.20 * k
        r.box(f"ablage{k}", (-1.108, Y0 + 0.158, z - 0.095), (1.108, Y0 + 0.180, z + 0.095), wood, "x", 0.004, "tisch", wobble=0.001)
    # drawer with a brass pull in the front rail
    r.box("schublade", (-0.30, -0.176, 0.578), (0.30, -0.070, 0.588), wood, "x", 0.003, "tisch")
    for x in (-0.16, 0.16):
        r.lathe("knopf", [(0.005, 0), (0.006, 0.010), (0.014, 0.016), (0.015, 0.022), (0.009, 0.028), (0, 0.029)], br, (x, -0.123, 0.588), roll=90, n=16, lm="tisch")


def under_table(r, kit, pic):
    """Shelf under the table: rolled charts, spare lenses, books, the box with attempts 1 to 4."""
    y = Y0 + 0.1805
    wood, br = kit.metals()["nussbaum"], kit.metals()["messing"]
    r.ph("treasure_chest", (0.62, y, -0.02), yaw=4, scale=0.72)
    top = kit.stack(kit.spines, -0.02, y, 0.0, yaw=8, n=4)
    r.ph("binoculars", (-0.02, top, 0.0), yaw=70, name="fernglas")
    kit.stack(kit.spines, -0.86, y, 0.04, yaw=94, n=3)
    # basket of rolled charts
    for i, (dx, dz, l) in enumerate(((0, 0, 0.62), (0.075, 0.01, 0.70), (0.035, 0.012, 0.66), (0.15, 0.0, 0.58), (0.11, 0.02, 0.64))):
        roll(r, kit, (-0.55 + dx, y + (0.032 if i in (0, 1, 3) else 0.089), -0.05 + dz), l, 0.030, (0.06 * (i - 2), 0, 1), i)


def roll(r, kit, c, length, rad, axis, i=0):
    """Rolled chart, both ends show the spiral."""
    a = Vector(axis).normalized()
    c = Vector(c)
    pap = plain(f"rolle{i % 3}", ((0.46, 0.39, 0.27), (0.40, 0.36, 0.28), (0.08, 0.13, 0.24))[i % 3], 0.85)
    prof = [(rad * 0.55, 0.012), (rad * 0.60, 0.0), (rad * 0.97, 0.0), (rad, 0.003), (rad, length - 0.003), (rad * 0.97, length), (rad * 0.60, length), (rad * 0.55, length - 0.012), (0, length - 0.012)]
    o = r.lathe("rolle", [(0, 0.012), *prof], pap, n=20)
    o.data.transform(env.G2B @ Matrix.Translation(c - a * length / 2) @ align(a) @ env.B2G)
    b = r.lathe("rollenband", [(rad + 0.0008, 0), (rad + 0.0016, 0.001), (rad + 0.0016, 0.012), (rad + 0.0008, 0.013)], plain("band_rot", (0.30, 0.03, 0.02), 0.7), n=20)
    b.data.transform(env.G2B @ Matrix.Translation(c + a * length * 0.05) @ align(a) @ env.B2G)


# ---------------------------------------------------------------- furniture

def telescope(r, kit, pic):
    """The big refractor on its iron pier, aimed through the slit."""
    m = kit.metals()
    br, iron, cu = m["messing"], m["eisen"], m["kupfer"]
    shine = tex("rust_coarse_01", size=0.6, tint=(5.8, 4.6, 1.75), sat=0.22, contrast=0.35, metal=0.72, rough=(0.30, 0.14), name="messing_blank", px=512)
    black = plain("bakelit", (0.020, 0.014, 0.011), 0.32)
    c, a = Vector((1.28, 0.72, -1.88)), Vector((-0.25, 0.55, -0.80)).normalized()
    side = a.cross(Vector((0, 1, 0))).normalized()                       # horizontal trunnion axis
    T = Matrix.Translation(c) @ align(a, side)
    up = Vector((0, 0, 1)) if (T.to_3x3() @ Vector((0, 0, 1))).y > 0 else Vector((0, 0, -1))

    def part(o, m2=Matrix.Identity(4)):
        o.data.transform(env.G2B @ T @ m2 @ env.B2G)
        return o
    part(r.lathe("rohr", [(0.130, -0.82), (0.135, -0.80), (0.135, 1.00), (0.130, 1.02)], shine, n=56))
    part(r.lathe("rohr_konus", [(0.060, -1.06), (0.066, -1.05), (0.075, -1.02), (0.131, -0.83), (0.137, -0.82)], br, n=48))
    part(r.lathe("taukappe", [(0.140, 1.00), (0.164, 1.01), (0.166, 1.03), (0.166, 1.10), (0.158, 1.115), (0.156, 1.13), (0.156, 1.40), (0.163, 1.405), (0.163, 1.425), (0.150, 1.425), (0.148, 1.12)], shine, n=56))
    part(r.lathe("objektiv", [(0.148, 1.125), (0.10, 1.138), (0.05, 1.144), (0, 1.146)], plain("linse", (0.02, 0.035, 0.06), 0.03), n=40))
    for y in (-0.80, -0.36, 0.30, 0.74, 0.985):
        part(r.lathe("schelle", [(0.135, y - 0.022), (0.1435, y - 0.020), (0.1445, y - 0.010), (0.1445, y + 0.010), (0.1435, y + 0.020), (0.135, y + 0.022)], br, n=48))
    part(r.lathe("okularauszug", [(0.050, -1.24), (0.052, -1.235), (0.052, -1.055), (0.060, -1.05)], shine, n=32))
    part(r.lathe("okularrohr", [(0.030, -1.36), (0.032, -1.355), (0.032, -1.235), (0.047, -1.232), (0.050, -1.225)], br, n=28))
    part(r.lathe("okular", [(0, -1.408), (0.016, -1.410), (0.018, -1.416), (0.036, -1.418), (0.038, -1.405), (0.030, -1.375), (0.030, -1.355)], black, n=28))
    # focusing wheel across the drawtube
    f = Matrix.Translation((0, -1.13, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
    part(r.lathe("fokusachse", [(0, -0.105), (0.007, -0.105), (0.007, 0.105), (0, 0.105)], br, n=10), f)
    for s in (-1, 1):
        q = f @ Matrix.Translation((0, s * 0.098, 0))
        part(r.lathe("fokusrad", [(0.008, -0.009), (0.030, -0.009), (0.034, -0.005), (0.034, 0.005), (0.030, 0.009), (0.008, 0.009)], br, n=28), q)
    # finder
    fs = Matrix.Translation((0.0, 0, 0)) @ Matrix.Translation(up * 0.205)
    part(r.lathe("sucher", [(0.012, -0.98), (0.020, -0.975), (0.020, -0.90), (0.030, -0.86), (0.030, -0.24), (0.037, -0.235), (0.037, -0.14), (0.033, -0.14), (0.031, -0.20), (0, -0.20)], shine, n=28), fs)
    for y in (-0.76, -0.36):
        part(r.box("sucherbock", (-0.012, y - 0.012, 0.12), (0.012, y + 0.012, 0.180), br, "z", 0.002, "props"), Matrix.Identity(4) if up.z > 0 else Matrix.Rotation(math.pi, 4, "Y"))
        part(r.lathe("sucherring", [(0.0305, y - 0.012), (0.038, y - 0.012), (0.038, y + 0.012), (0.0305, y + 0.012)], br, n=24), fs)
    # sliding counterweight, nameplate
    part(r.lathe("gegengewicht", [(0.1385, -0.64), (0.172, -0.636), (0.178, -0.62), (0.178, -0.55), (0.172, -0.534), (0.1385, -0.53)], iron, n=48))
    # trunnions, setting circles, fork, pier
    q = Matrix.Rotation(math.pi / 2, 4, "Z")
    for s in (-1, 1):
        part(r.lathe("zapfen", [(0.150, 0.0), (0.075, 0.01), (0.060, 0.03), (0.034, 0.035), (0.034, 0.115), (0, 0.115)], br, n=32), Matrix.Rotation(-s * math.pi / 2, 4, "Z") @ Matrix.Translation((0, 0.128, 0)))
    g = r.gear("hoehenrad", 0.205, 72, br, thick=0.007, spokes=6, hub=0.20)
    g.data.transform(env.G2B @ Matrix.Translation(c + side * 0.268) @ gear_turn(side) @ env.B2G)
    kit.ring("teilkreis", c - side * 0.262, 0.185, 0.0, br, side, 64, profile=[(-0.004, -0.018), (0.004, -0.018), (0.004, 0.018), (-0.004, 0.018)])
    for k in range(4):
        d = (align(side) @ Matrix.Rotation(k * math.pi / 2, 4, "Y")).to_3x3() @ Vector((1, 0, 0))
        kit.rod("teilkreis_speiche", c - side * 0.262 + d * 0.03, c - side * 0.262 + d * 0.172, 0.006, br, 8)
    base = Vector((c.x, 0.26, c.z))
    for s in (-1, 1):
        o = side * s
        pts = [base + o * 0.05 + Vector((0, 0.02, 0)), base + o * 0.15 + Vector((0, 0.03, 0)), base + o * 0.212 + Vector((0, 0.10, 0)), base + o * 0.222 + Vector((0, 0.24, 0)), c + o * 0.222 + Vector((0, 0.035, 0))]
        kit.sweep(f"gabel{s}", smooth(pts), a.cross(side), [(-0.022, -0.045), (0.022, -0.045), (0.022, 0.045), (-0.022, 0.045)], iron, lm="props")
        cap = r.lathe("gabelauge", [(0, -0.030), (0.058, -0.030), (0.064, -0.022), (0.064, 0.022), (0.058, 0.030), (0, 0.030)], iron, n=28)
        cap.data.transform(env.G2B @ Matrix.Translation(c + o * 0.222) @ align(side) @ env.B2G)
    r.lathe("pfeiler", [(0.300, 0), (0.310, 0.010), (0.310, 0.040), (0.270, 0.060), (0.170, 0.100), (0.130, 0.160), (0.112, 0.40), (0.100, 0.90), (0.104, 1.02), (0.135, 1.05), (0.140, 1.075), (0.120, 1.09), (0.120, 1.12), (0.150, 1.135), (0.150, 1.175), (0, 1.185)], iron, (c.x, Y0, c.z), n=48)
    kit.ring("pfeilerring", (c.x, Y0 + 1.105, c.z), 0.122, 0.010, br, n=48, k=8)
    r.gear("drehkranz_fernrohr", 0.185, 90, br, (c.x, Y0 + 1.150, c.z), 0.012, pitch=0, roll=-90, spokes=6)
    for i in range(8):
        w = math.pi * i / 4 + 0.2
        r.lathe("ankerbolzen", [(0.016, 0), (0.016, 0.012), (0.009, 0.014), (0.009, 0.026), (0, 0.028)], br, (c.x + 0.285 * math.cos(w), Y0 + 0.040, c.z + 0.285 * math.sin(w)), n=6)
    # slow-motion rod with handwheel towards the observer
    p0, p1 = Vector((c.x - 0.02, 0.215, c.z + 0.15)), Vector((c.x + 0.10, -0.02, c.z + 0.72))
    kit.rod("feintrieb", p0, p1, 0.008, br, 10)
    d = (p1 - p0).normalized()
    kit.ring("handrad", p1, 0.070, 0.008, br, d, 36, 8)
    for k in range(3):
        e = (align(d) @ Matrix.Rotation(k * 2.0944, 4, "Y")).to_3x3() @ Vector((1, 0, 0))
        kit.rod("handrad_speiche", p1, p1 + e * 0.068, 0.0045, br, 6)
    kit.ball("handradnabe", p1, 0.015, br, nu=14, nv=8)
    # plate and tag
    face = -a.cross(side) if a.cross(side).y < 0 else a.cross(side)
    plate_m = T @ Matrix.Rotation(0, 4, "Y")
    o = kit.picture("fernrohr", pic["fernrohr"], (0, 0, 0), 0.15, curl=0)
    # lies on the tube, readable from the table side
    zz = Vector((-0.55, 0.35, 0.60))
    zz = (zz - a * zz.dot(a)).normalized()
    xx = (-a if (-a).x > 0 else a)
    yy = zz.cross(xx)
    M = Matrix(((xx.x, yy.x, zz.x, 0), (xx.y, yy.y, zz.y, 0), (xx.z, yy.z, zz.z, 0), (0, 0, 0, 1)))
    o.data.transform(env.G2B @ Matrix.Translation(c - a * 0.12 + zz * 0.1395) @ M @ env.B2G)
    e = c - a * 1.30
    r.tube("anhaengerschnur", [e + Vector((0, -0.032, 0)), e + Vector((0.004, -0.07, 0.004)), e + Vector((0.0, -0.105, 0.0))], 0.0012, plain("schnur", (0.42, 0.33, 0.20), 0.9), n=5)
    kit.picture("anhaenger", pic["anhaenger"], e + Vector((0, -0.135, 0.002)), 0.085, yaw=-28, tilt=4, curl=0.002)
    r.ph("folding_wooden_stool", (2.02, Y0, -0.72), yaw=35, name="beobachterhocker")
    lampion(r, kit, "Lantern_01", (1.72, Y0, -1.42), -30, 1.8, "Laterne am Fernrohr", scale=1.15, dynamic=True)
    return c, a


def gear_turn(axis):
    """r.gear lies in the plane whose normal is +Z at zero rotation; turn that normal into `axis`."""
    return align(axis) @ env.rot(0, 0, -90)


def smooth(p, k=5):
    p = [Vector(q) for q in p]
    e, out = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]], []
    for i in range(1, len(e) - 2):
        for t in (j / k for j in range(k)):
            a, b, c, d = e[i - 1:i + 3]
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, p[-1]]


def orrery(r, kit, pic):
    """Clockwork solar system around an oil-lamp sun. Pluto is in the drawer."""
    m = kit.metals()
    br, cu = m["messing"], m["kupfer"]
    x, z = -1.80, -1.52
    r.ph("round_wooden_table_02", (x, Y0, z), yaw=20, name="orrery_tisch")
    t = r.support([x], [z], 0.4)
    r.lathe("orrery_fuss", [(0, 0), (0.185, 0), (0.192, 0.006), (0.192, 0.018), (0.170, 0.028), (0.155, 0.030), (0.150, 0.040), (0, 0.040)], m["nussbaum"], (x, t, z), n=48)
    for h, rad, n, a, b in ((0.050, 0.120, 60, 0, 0), (0.066, 0.075, 40, 0, 0), (0.050, 0.045, 22, 0.166, 0.02), (0.066, 0.034, 16, -0.07, 0.085), (0.082, 0.055, 28, 0, 0)):
        r.gear("orrery_rad", rad, n, br if rad != 0.075 else cu, (x + a, t + h, z + b), 0.007, roll=-90, spokes=5 if rad > 0.05 else 3)
    for a, b in ((0.166, 0.02), (-0.07, 0.085)):
        kit.rod("orrery_achse", (x + a, t + 0.030, z + b), (x + a, t + 0.080, z + b), 0.005, br, 8)
    r.lathe("orrery_saeule", [(0.022, 0.040), (0.022, 0.10), (0.016, 0.105), (0.016, 0.235), (0.024, 0.245), (0.030, 0.262), (0.018, 0.275), (0, 0.275)], br, (x, t, z), n=24)
    Y = t + 0.325                                                            # height of the sun and all planets
    kit.lit(kit.ball("sonne", (x, Y, z), 0.056, kit.glow.mat, None), (0.62, 0.22, 0.035))
    for k in range(12):                                                      # rays of thin brass around the sun
        w = math.pi * k / 6
        d = Vector((math.cos(w), 0, math.sin(w)))
        if k % 3:
            kit.rod("strahl", Vector((x, Y, z)) + d * 0.058, Vector((x, Y, z)) + d * (0.082 if k % 2 else 0.074), 0.0022, br, 6)
    col = lambda n, c, ro=0.35: plain(n, c, ro)
    planets = ((0.105, 40, 0.011, col("merkur", (0.28, 0.22, 0.17))), (0.145, 200, 0.017, col("venus", (0.62, 0.42, 0.18))), (0.195, 318, 0.018, col("erde", (0.03, 0.14, 0.30))), (0.240, 100, 0.014, col("mars", (0.42, 0.10, 0.04))),
               (0.300, 250, 0.040, None), (0.355, 25, 0.033, col("saturn", (0.55, 0.40, 0.20))), (0.400, 155, 0.024, col("uranus", (0.18, 0.40, 0.42))), (0.440, 285, 0.023, col("neptun", (0.04, 0.09, 0.34))), (0.475, 70, 0.0, None))
    for i, (rad, a, s, mat) in enumerate(planets):
        w = math.radians(a)
        d = Vector((math.cos(w), 0, math.sin(w)))
        h = t + 0.115 + 0.013 * i
        p = Vector((x, h, z))
        r.lathe("orrery_nabe", [(0.0165, -0.005), (0.024, -0.004), (0.024, 0.004), (0.0165, 0.005)], br if i % 2 else cu, (x, h, z), n=20)
        kit.rod("orrery_arm", p + d * 0.018, p + d * rad, 0.0030, br, 8)
        q = Vector((x, Y, z)) + d * rad
        if s:
            kit.rod("orrery_stift", p + d * rad, q - Vector((0, s * 0.95, 0)), 0.0026, br, 8)
            kit.ball("orrery_mutter", p + d * rad, 0.006, br, nu=10, nv=6)
        if i == 4:
            im = Image.new("RGB", (128, 64))
            dr = ImageDraw.Draw(im)
            for y in range(64):
                v = 0.5 + 0.5 * math.sin(y * 0.55 + 1.2 * math.sin(y * 0.21))
                dr.line([(0, y), (128, y)], fill=(int(150 + 60 * v), int(104 + 62 * v), int(66 + 60 * v)))
            dr.ellipse([78, 38, 96, 47], fill=(168, 62, 34))
            rect = kit.paper.add("jupiter", im)
            kit.to_sheet(kit.ball("planet", q, s, kit.paper.mat, nu=28, nv=14, roll=6), kit.paper, rect)
            for k, w2 in enumerate((0.4, 2.2, 3.9)):
                kit.ball("mond_j", q + Vector((math.cos(w2) * 0.062, 0.004 * k, math.sin(w2) * 0.062)), 0.0055, col("merkur", (0.28, 0.22, 0.17)), nu=10, nv=6)
                kit.rod("mond_j_draht", q, q + Vector((math.cos(w2) * 0.060, 0.004 * k, math.sin(w2) * 0.060)), 0.0010, br, 5)
        elif s:
            kit.ball("planet", q, s, mat, nu=22, nv=12)
        if i == 5:
            kit.ring("saturnring", q, 0.052, 0, br, (0.25, 1, 0.1), 40, profile=[(-0.0010, -0.012), (0.0010, -0.012), (0.0010, 0.012), (-0.0010, 0.012)])
        if i == 2:
            kit.rod("mondarm", q - Vector((0, 0.022, 0)), q + Vector((0.034, 0.0, 0.012)), 0.0011, br, 5)
            kit.ball("erdmond", q + Vector((0.034, 0.004, 0.012)), 0.0055, col("mond_klein", (0.60, 0.58, 0.52)), nu=10, nv=6)
        if s == 0:                                                           # empty arm with a note
            kit.ball("orrery_mutter", p + d * rad, 0.006, br, nu=10, nv=6)
            r.tube("plutofaden", [p + d * (rad - 0.004), p + d * (rad - 0.004) + Vector((0, -0.05, 0))], 0.0008, plain("schnur", (0.42, 0.33, 0.20), 0.9), n=4, smooth_path=False)
            kit.picture("karte8", pic["karte8"], p + d * (rad - 0.004) + Vector((0, -0.064, 0.001)), 0.062, yaw=35, tilt=3, curl=0.001, seg=2)
    kit.picture("orrery", pic["orrery"], (x + 0.118, t + 0.0215, z + 0.152), 0.13, yaw=38, roll=-12, curl=0, seg=1)
    r.lamp("Orrery", (x, Y, z), WARM, 1.7, radius=0.056)
    return t


def lampion(r, kit, asset, at, yaw, cd, name, scale=1.0, dynamic=False, light=None):
    """Lit oil lamp, lantern or candelabrum: the scanned model without its glass, our own glass and flames, a light."""
    hang = name == "Laterne links"
    pick = {"brass_candleholders": ["brass_candleholder_02"]}.get(asset, [0])
    o = r.ph(asset, at, yaw=yaw, scale=scale, name=name, pick=pick)
    if hang:
        o["hangs"] = 1
    if asset == "brass_candleholders":                          # one flame per candle, on the highest points of the model
        me = o.data
        a = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", a)
        W = np.array(o.matrix_world)
        a = a.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]
        tops = []
        for i in np.argsort(-a[:, 2]):
            q = env.G(a[i])
            if q.y < env.G(a[np.argmax(a[:, 2])]).y - 0.07 * scale:
                break
            if all((q - t).xz.length > 0.03 * scale for t in tops):
                tops.append(q)
        ps = [q + Vector((0, 0.002, 0)) for q in tops]
    else:
        ps = [r.point(o, {"vintage_oil_lamp": "flame", "Lantern_01": "glass"}[asset])]
        if asset == "vintage_oil_lamp":                         # chimney
            y0, h = ps[0].y - 0.050 * scale, 0.36 * scale
            prof = [(0.024, 0), (0.026, 0.03), (0.030, 0.07), (0.026, 0.12), (0.021, 0.18), (0.021, 1.0)]
            kit._glass("zylinder", [(q * scale, h * t) for q, t in prof], (ps[0].x, y0, ps[0].z), n=24)
        else:
            kit._glass("laternenglas", [(0.026 * scale, -0.034 * scale), (0.036 * scale, 0.0), (0.028 * scale, 0.034 * scale)], ps[0], n=24)
            ps[0] = ps[0] - Vector((0, 0.012, 0))
    for p in ps:
        f = [(0.0, -0.016), (0.0060, -0.010), (0.0085, 0.0), (0.0066, 0.014), (0.0028, 0.029), (0, 0.036)]
        kit.lit(r.lathe("flamme", f, kit.glow.mat, p, n=12, lm=None), (0.80, 0.30, 0.055))
        kit.lit(r.lathe("flammenkern", [(0.0, -0.009), (0.0042, -0.004), (0.0052, 0.003), (0.0030, 0.014), (0, 0.021)], kit.glow.mat, p + Vector((0, 0, 0.0045)), n=10, lm=None), (1.0, 0.72, 0.34))
    c = sum(ps, Vector((0, 0, 0))) / len(ps)
    r.lamp(name, tuple(light or c + Vector((0, 0.03, 0))), OIL, cd, radius=0.03, flicker=0.25 if dynamic else 0, dynamic=dynamic)
    return c


def cabinet(r, kit, pic):
    """Low chart cabinet under the slit: everything Adele knows about the sky, sorted by direction."""
    m = kit.metals()
    wood, br = m["nussbaum"], m["messing"]
    x0, x1, zb, zf, top = -1.02, 0.74, -3.03, -2.52, -0.13
    r.box("ks_korpus", (x0, Y0 + 0.07, zb), (x1, top - 0.030, zf), wood, "x", 0.003)
    r.box("ks_sockel", (x0 + 0.03, Y0, zb + 0.02), (x1 - 0.03, Y0 + 0.07, zf - 0.03), wood, "x", 0.003)
    r.box("ks_platte", (x0 - 0.025, top - 0.030, zb), (x1 + 0.025, top, zf + 0.028), wood, "x", 0.006)
    n = 6
    h = (top - 0.030 - Y0 - 0.07) / n
    xm = (x0 + x1) / 2
    names = (0, 1, 2, 3, 4, 5, 7, 6)
    k = 0
    for i in range(n):
        for j, (a, b) in enumerate(((x0 + 0.02, xm - 0.008), (xm + 0.008, x1 - 0.02))):
            y0 = Y0 + 0.07 + h * (n - 1 - i) + 0.004
            open_ = 0.07 if (i, j) == (3, 1) else 0.0
            r.box("ks_lade", (a, y0, zf - 0.010), (b, y0 + h - 0.008, zf + 0.012 + open_), wood, "x", 0.003)
            for s in (0.22, 0.78):
                x = a + (b - a) * s
                r.lathe("ks_griff", [(0.024, 0), (0.024, 0.003), (0.020, 0.012), (0.011, 0.017), (0, 0.018)], br, (x, y0 + h * 0.46, zf + 0.012 + open_), roll=90, n=18)
            xc = (a + b) / 2
            r.box("ks_schildrahmen", (xc - 0.056, y0 + h * 0.46 - 0.024, zf + 0.0121 + open_), (xc + 0.056, y0 + h * 0.46 + 0.024, zf + 0.0145 + open_), br, "x", 0.001, "props")
            if (i, j) != (5, 0):
                key = f"karte{names[k % 8]}"
                kit.picture(key, pic[key] if key not in kit.paper.rects else None, (xc, y0 + h * 0.46, zf + 0.0152 + open_), 0.100, tilt=r.rng.uniform(-1.5, 1.5), curl=0, seg=1)
                k += 1
    # celestial globe in its stand
    gx, gz, gr = -0.66, -2.76, 0.165
    r.lathe("globus_fuss", [(0, 0), (0.115, 0), (0.120, 0.006), (0.115, 0.016), (0.060, 0.026), (0.026, 0.040), (0.020, 0.060), (0.028, 0.075), (0.020, 0.090), (0.020, 0.110), (0, 0.110)], wood, (gx, top, gz), n=36)
    gc = Vector((gx, top + 0.112 + gr + 0.016, gz))
    ax = Vector((0.40, 0.92, 0.10)).normalized()
    g = kit.ball("himmelsglobus", (0, 0, 0), gr, kit.paper.mat, nu=48, nv=24)
    kit.to_sheet(g, kit.paper, kit.paper.add("globus", pic["globus"]))
    g.data.transform(env.G2B @ Matrix.Translation(gc) @ align(ax) @ Matrix.Rotation(2.2, 4, "Y") @ env.B2G)
    kit.ring("meridian", gc, gr + 0.012, 0, br, ax.cross(Vector((0, 0, 1))).cross(ax).cross(ax), 72, profile=[(-0.005, -0.004), (0.005, -0.004), (0.005, 0.005), (-0.005, 0.005)])
    for s in (-1, 1):
        kit.rod("globusachse", gc + ax * s * gr, gc + ax * s * (gr + 0.028), 0.004, br, 8)
    kit.ring("horizontring", gc, gr + 0.030, 0, wood, (0, 1, 0), 64, profile=[(-0.006, -0.012), (0.006, -0.012), (0.006, 0.016), (-0.006, 0.016)])
    for w in (45, 135, 225, 315):
        c, s = math.cos(math.radians(w)), math.sin(math.radians(w))
        r.tube("globusbuegel", [(gx + 0.020 * c, top + 0.085, gz + 0.020 * s), (gx + 0.12 * c, top + 0.120, gz + 0.12 * s), (gx + 0.185 * c, gc.y - 0.08, gz + 0.185 * s), (gx + (gr + 0.030) * c, gc.y - 0.006, gz + (gr + 0.030) * s)], 0.0065, wood, n=8)
    # lamp, logbook with pencil and tea, books, compass
    lampion(r, kit, "vintage_oil_lamp", (-0.18, top, -2.82), 15, 1.7, "Öllampe", scale=0.62, dynamic=True)
    book_open(r, kit, pic["logbuch"], (0.13, top, -2.70), 0.40, 7)
    kit.rod("bleistift", (0.37, top + 0.0045, -2.64), (0.40, top + 0.0045, -2.80), 0.0038, plain("bleistift", (0.50, 0.26, 0.05), 0.4), 6)
    r.ph("tea_set_01", (0.50, top, -2.62), yaw=24, pick=["saucer_circular_03"], name="untertasse")
    r.ph("tea_set_01", (0.50, top + 0.0085, -2.62), yaw=130, pick=["cup_small_01"], name="tasse")
    y = kit.stack(kit.spines, 0.56, top, -2.88, yaw=6, n=4)
    r.ph("seadogs_compass", (0.55, y, -2.87), yaw=160, name="kompass")
    kit.books(kit.spines, -0.46, -0.27, top, 0.02, 0.17, 0, (0, 0, -2.86), 0)
    # the cat's place on the rail: the real one is out, this one is made of concrete
    r.ph("concrete_cat_statue", (0.92, Y1 + 0.040, CZ - math.sqrt((R - 0.04) ** 2 - 0.92 ** 2)), yaw=205, scale=0.95, name="kater")


def book_open(r, kit, img, at, w, yaw):
    """Open book lying at `at` (surface height), w = width of the spread."""
    rect = kit.paper.add("logbuch", img)
    h = w * (rect[3] - rect[1]) / (rect[2] - rect[0])
    n, vs, fs, uv = 20, [], [], []
    f = lambda t: 0.006 + 0.020 * min(1, abs(t) / 0.10) ** 0.5 * (1 - 0.55 * abs(t))
    for i in range(n + 1):
        t = i / n * 2 - 1
        for s in (-1, 1):
            vs.append((t * w / 2, f(t), -s * h / 2))
    for i in range(n):
        fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        uv += [(i / n, 0), ((i + 1) / n, 0), ((i + 1) / n, 1), (i / n, 1)]
    kit.to_sheet(r.mesh("logbuch", vs, fs, kit.paper.mat, uv, "props", True, at, yaw, sharp=180), kit.paper, rect)
    # block of pages and cover below
    M = Matrix.Translation(Vector(at)) @ env.rot(yaw)
    pages = plain("buchblock", (0.50, 0.42, 0.28), 0.9)
    vs, fs = [], []
    for i in range(n + 1):
        t = i / n * 2 - 1
        vs += [M @ Vector((t * w / 2, 0.003, h / 2)), M @ Vector((t * w / 2, f(t) - 0.0002, h / 2))]
    for i in range(n):
        fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    r.mesh("buchschnitt", vs, fs, pages, [(0.5, 0.5)] * (4 * n), "props")
    vs = [M @ Vector(q) for s in (-1, 1) for q in ((s * w / 2, 0.003, h / 2 * -s), (s * w / 2, 0.003, h / 2 * s), (s * w / 2, f(1) - 0.0002, h / 2 * s), (s * w / 2, f(1) - 0.0002, h / 2 * -s))]
    r.mesh("buchschnitt", vs, [(3, 2, 1, 0), (7, 6, 5, 4)], pages, [(0.5, 0.5)] * 8, "props")
    c = Vector(at)
    r.box("einband", (c.x - w / 2 - 0.006, c.y + 0.0002, c.z - h / 2 - 0.006), (c.x + w / 2 + 0.006, c.y + 0.0032, c.z + h / 2 + 0.006), plain("einband", (0.05, 0.015, 0.012), 0.6), "x", 0.001, "props", yaw=yaw)


def bookcase(r, kit, az, w, h, d, boards, fill, back=3.455):
    """Own bookcase standing against the round wall. fill(L, k, y0, y1): what stands on board k."""
    wood = kit.metals()["nussbaum"]
    c = pol(az, back, Y0)
    L = Local(r, c, -az)
    L.box("regal_rueck", (-w / 2, 0.02, 0.0), (w / 2, h - 0.02, 0.012), wood, "y", 0.001)
    for s in (-1, 1):
        L.box("regal_wange", (s * w / 2 - 0.013, 0.0, 0.0), (s * w / 2 + 0.013, h, d), wood, "y", 0.004)
    L.box("regal_kranz", (-w / 2 - 0.035, h, -0.0), (w / 2 + 0.035, h + 0.035, d + 0.030), wood, "x", 0.010)
    L.box("regal_sockel", (-w / 2 + 0.013, 0.001, 0.02), (w / 2 - 0.013, 0.075, d - 0.02), wood, "x", 0.003)
    ys = [0.075, *boards, h]
    for k, y in enumerate(ys[:-1]):
        L.box("regalbrett", (-w / 2 + 0.013, y, 0.012), (w / 2 - 0.013, y + 0.020, d - 0.006), wood, "x", 0.003)
    for k in range(len(ys) - 1):
        fill(L, k, ys[k] + 0.0203, ys[k + 1])
    return L


def library(r, kit, pic):
    """Two bookcases on the left, a lantern in between, the big star chart."""
    br = kit.metals()["messing"]
    sp = kit.spines

    def put(L, asset, x, y, z, yaw=0, **k):
        return r.ph(asset, L.p(x, y, z), yaw=L.yaw + yaw, **k)

    def books(L, x0, x1, y, lean=0.12, hh=(0.19, 0.27)):
        kit.books(sp, x0, x1, y, 0.0, 0.20, L.yaw, L.p(0, 0, 0.255) - Vector((0, L.o.y, 0)) + Vector((0, L.o.y, 0)), lean, hh)

    def one(L, k, y0, y1):
        W = 0.60
        if k == 0:
            books(L, -W, 0.16, y0)
            put(L, "wicker_basket_01", 0.40, y0, 0.165, 2, scale=0.80)
        elif k == 1:
            books(L, -W, -0.22, y0)
            put(L, "mantel_clock_01", 0.02, y0, 0.17, 6)
            books(L, 0.26, W, y0, 0)
        elif k == 2:
            books(L, -W, 0.05, y0, 0.2)
            put(L, "marble_bust_01", 0.24, y0, 0.16, -14, scale=0.52)
            books(L, 0.36, W, y0, 0)
        elif k == 3:
            books(L, -0.30, W, y0, 0.15)
            put(L, "magnifying_glass_01", -0.45, y0, 0.18, 30, turn=(0, 0, -90), name="lupe")
        else:
            books(L, -W, 0.40, y0, 0.2)
    L1 = bookcase(r, kit, -58, 1.26, 1.98, 0.30, (0.42, 0.78, 1.14, 1.50), one)

    def two(L, k, y0, y1):
        W = 0.55
        if k == 0:
            for i in range(9):
                p = L.p(-0.48 + 0.068 * i + 0.012 * (i % 2), y0 + 0.030 + (0.053 if i % 2 else 0), 0.16)
                roll(r, kit, p, 0.24, 0.028, L.p(0, 0, 1) - L.p(0, 0, 0), i)
            put(L, "wine_bottles_01", 0.42, y0, 0.16, 0, pick=["bordeaux"], name="flasche")
            put(L, "wine_bottles_01", 0.33, y0, 0.13, 0, pick=["burgundy"], name="flasche2")
        elif k == 1:
            books(L, -W, W, y0, 0.1)
        elif k == 2:
            books(L, -0.18, W, y0, 0.15)
            kit.stack(sp, *L.p(-0.36, y0, 0.15), yaw=L.yaw + 4, n=3)
        elif k == 3:
            books(L, -W, 0.10, y0, 0.2)
            for i, (key, x, tl) in enumerate((("foto2", 0.24, -6), ("foto1", 0.40, 5))):
                kit.picture(key, pic[key], L.p(x, y0 + 0.076, 0.19 - 0.03 * i), 0.150, yaw=L.yaw, tilt=0, roll=-14, curl=0.002, seg=3)
        else:
            books(L, -0.10, W, y0, 0.2)
            put(L, "brass_candleholders", -0.36, y0, 0.16, 20, pick=["brass_candleholder_01"], scale=0.8, name="kerzenhalter")
    L2 = bookcase(r, kit, -84, 1.16, 1.98, 0.30, (0.42, 0.78, 1.14, 1.50), two)
    # on top: globe box, suitcase, the note about the dome
    r.ph("vintage_suitcase", L2.p(-0.05, 2.0155, 0.15), yaw=L2.yaw + 3, pick=[0, 1, 2, 3], scale=0.62, turn=(0, -90, 0), name="koffer_oben")
    kit.stack(sp, *L1.p(-0.30, 2.0155, 0.15), yaw=L1.yaw - 8, n=4)
    r.ph("fishermans_hat", L1.p(0.32, 2.0075, 0.16), yaw=L1.yaw, name="hut")
    # lantern on a wall bracket between the cases, lights the left end of the table
    p = pol(-71, 3.12, 0.62)
    q = pol(-71, 3.50, 0.70)
    r.tube("laternenarm", [q, pol(-71, 3.30, 0.78), pol(-71, 3.12, 0.745)], 0.009, kit.metals()["eisen"], n=8)
    kit.ring("laternenhaken", pol(-71, 3.12, 0.728), 0.014, 0.0035, kit.metals()["eisen"], (1, 0, 0), 16, 6)
    o = lampion(r, kit, "Lantern_01", (p.x, 0.415, p.z), 20, 3.2, "Laterne links", scale=1.05, dynamic=True, light=tuple(pol(-71, 2.98, 0.55)))
    return L1, L2


def reading_corner(r, kit, pic):
    """Armchair with a view, blanket, side table, sleeping bag of a scientist."""
    a = pol(-112, 2.98, Y0)
    r.ph("ArmChair_01", a, yaw=118, name="sessel")
    b = pol(-128, 2.86, Y0)
    r.ph("side_table_tall_01", b, yaw=10, name="beistelltisch")
    t = Y0 + 0.76
    y = kit.stack(kit.spines, b.x, t, b.z, yaw=70, n=2)
    r.ph("round_spectacles", (b.x + 0.03, y - 0.003, b.z + 0.05), yaw=50, name="brille")
    r.lamp("Leselicht", (-2.72, 0.42, 1.55), OIL, 1.7, radius=0.05, dynamic=False)
    r.ph("throw_pillows_01", a + Vector((-0.10, 0.47, 0.06)), yaw=118, roll=-14, scale=0.72, pick=["pillow02"], name="kissen")
    # big star chart on the wall of the dome, hung from the rail
    s = pol(-101.5, R - 0.075, 0.70)
    kit.picture("sternkarte", pic["sternkarte"], s + Vector((0.0, -0.02, 0)), 0.62, yaw=101.5, curl=0.012, bild="sternkarte")
    for dy in (0.42, -0.45):
        c = s + Vector((0.006, -0.02 + dy, 0))
        d = Vector((math.cos(math.radians(101.5)), 0, -math.sin(math.radians(101.5))))
        kit.rod("kartenstab", c - d * 0.335, c + d * 0.335, 0.011, kit.metals()["nussbaum"], 10)
    r.ph("treasure_chest", pol(150, 2.98, Y0), yaw=-150, scale=0.9, name="truhe")


SHELF = (("metal_toolbox", "metal_jug", "brass_pot_02"), ("wicker_basket_02", "cardboard_box_01", "metal_jug", "can_rusted"), (0.05, "brass_pot_01", "brass_vase_02", "oil_tin"),
         ("vintage_radio_transceiver", "brass_vase_03", "horse_statue_01", "brass_goblets", "can_rusted"), (-0.15, "alarm_clock_01", "medical_box", "brass_vase_04"), ("wicker_basket_01", "cardboard_box_01"))


def right_side(r, kit, pic):
    """Clock, launch desk with the red button, plans."""
    m = kit.metals()
    br, wood, iron = m["messing"], m["nussbaum"], m["eisen"]
    clock = r.ph("vintage_grandfather_clock_01", pol(58, 3.27, Y0), yaw=-58, name="standuhr")
    clock.data = clock.data.copy()                                                # its pane has no texture and comes out black
    pane = [i for i, m in enumerate(clock.data.materials) if m.name.endswith(".1")]
    bm = bmesh.new()
    bm.from_mesh(clock.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in pane], context="FACES")
    bm.to_mesh(clock.data)
    bm.free()
    # moon calendar, photographs on the panels behind the telescope
    kit.picture("kalender", pic["kalender"], pol(30, RW - 0.012, -0.50) + Vector((0, 0.02, 0)), 0.33, yaw=-30, tilt=1, curl=0.004)
    kit.picture("mondkarte", pic["mondkarte"], pol(-31, RW - 0.030, -0.33), 0.52, yaw=31, tilt=-0.6, curl=0.006, bild="mondkarte")
    # launch desk
    c = pol(90, 3.40, Y0)
    L = Local(r, c, -90)
    W, D, H = 1.16, 0.54, 0.86
    for s in (-1, 1):
        L.box("pult_wange", (s * W / 2 - 0.018, 0, 0.0), (s * W / 2 + 0.018, H + 0.16, D * 0.45), wood, "y", 0.005)
        L.box("pult_wange2", (s * W / 2 - 0.018, 0, D * 0.45), (s * W / 2 + 0.018, H - 0.02, D), wood, "y", 0.005)
    L.box("pult_platte", (-W / 2 - 0.02, H - 0.02, 0.10), (W / 2 + 0.02, H + 0.008, D + 0.02), wood, "x", 0.006)
    L.box("pult_blende", (-W / 2 + 0.018, H - 0.16, D - 0.05), (W / 2 - 0.018, H - 0.021, D - 0.03), wood, "x", 0.003)
    L.box("pult_rueck", (-W / 2 + 0.018, 0.10, 0.03), (W / 2 - 0.018, H + 0.40, 0.05), wood, "x", 0.003)
    L.box("pult_fach", (-W / 2 + 0.018, 0.26, 0.05), (W / 2 - 0.018, 0.282, D - 0.06), wood, "x", 0.003)
    panel = plain("pulttafel", (0.020, 0.040, 0.045), 0.35)
    L.box("pult_tafel", (-W / 2 + 0.018, H + 0.008, 0.050), (W / 2 - 0.018, H + 0.40, 0.085), panel, "x", 0.004)
    L.box("pult_leiste", (-W / 2 - 0.01, H + 0.40, 0.028), (W / 2 + 0.01, H + 0.425, 0.100), wood, "x", 0.004)
    pf = 0.0852
    D_ = kit.dial_image
    for i, (x, y, rad, img) in enumerate(((-0.42, 0.275, 0.080, D_(256, 0, 12, 2, 4, "h", 0.86, title="ABEND")), (-0.22, 0.275, 0.080, D_(256, -20, 20, 10, 5, "°C", 0.40, title="DRAUSSEN")),
                                          (0.00, 0.255, 0.100, D_(300, 0, 10, 1, 4, "Mut", 0.93, red=(0.8, 1.0), title="ADELE")), (0.24, 0.285, 0.060, D_(200, 0, 60, 10, 5, "min", 0.25)))):
        kit.dial(f"pult{i}", img, L.p(x, H + y, pf), rad, L.yaw, br, 0.024)
    for i, (rgb, off) in enumerate((((0.1, 0.9, 0.3), False), ((0.1, 0.9, 0.3), False), ((1.0, 0.55, 0.1), False), ((1.0, 0.1, 0.05), True), ((1.0, 0.1, 0.05), True))):
        kit.jewel(L.p(-0.47 + 0.075 * i, H + 0.125, pf), rgb, 0.011, L.yaw, off)
    # knife switch
    L.box("schalterplatte", (0.36, H + 0.12, pf), (0.50, H + 0.35, pf + 0.012), plain("schiefer_glatt", (0.05, 0.055, 0.06), 0.4), "y", 0.003)
    for x in (0.395, 0.465):
        L.box("schalterfuss", (x - 0.010, H + 0.145, pf + 0.012), (x + 0.010, H + 0.170, pf + 0.034), br, "y", 0.002)
        L.box("schalterklemme", (x - 0.010, H + 0.275, pf + 0.012), (x + 0.010, H + 0.300, pf + 0.030), br, "y", 0.002)
        L.tube("schaltermesser", [(x, H + 0.158, pf + 0.026), (x, H + 0.250, pf + 0.115)], 0.0055, br, n=8, smooth_path=False)
    L.tube("schalterquer", [(0.395, H + 0.250, pf + 0.115), (0.465, H + 0.250, pf + 0.115)], 0.006, br, n=8, smooth_path=False)
    L.tube("schaltergriff", [(0.43, H + 0.250, pf + 0.115), (0.43, H + 0.275, pf + 0.140), (0.43, H + 0.300, pf + 0.165)], 0.011, plain("bakelit", (0.020, 0.014, 0.011), 0.32), n=12, smooth_path=False)
    # the button, under glass
    bx, bz = 0.02, 0.36
    L.lathe("knopfsockel", [(0, 0), (0.088, 0), (0.092, 0.005), (0.092, 0.020), (0.076, 0.030), (0.052, 0.032), (0.052, 0.036), (0, 0.036)], br, (bx, H + 0.0082, bz), n=40)
    L.lathe("roter_knopf", [(0.044, 0.030), (0.045, 0.052), (0.040, 0.062), (0.022, 0.067), (0, 0.068)], plain("knopf_rot", (0.52, 0.012, 0.008), 0.22), (bx, H + 0.0082, bz), n=36)
    r.glass(L.lathe("knopfglas", [(0.070, 0.031), (0.070, 0.075), (0.060, 0.105), (0.036, 0.126), (0, 0.134)], kit.clear, (bx, H + 0.0082, bz), n=36, lm=None))
    L.lathe("knopfglas_knauf", [(0, 0.132), (0.006, 0.134), (0.011, 0.142), (0.009, 0.150), (0, 0.153)], br, (bx, H + 0.0082, bz), n=16)
    kit.picture("startpult", pic["startpult"], L.p(bx + 0.0, H - 0.090, D - 0.0290), 0.26, yaw=L.yaw, curl=0, seg=1)
    kit.picture("liste", pic["liste"], L.p(-0.27, H + 0.0092, 0.36), 0.20, yaw=L.yaw + 14, roll=-90, curl=0.004)
    kit.picture("post", pic["post"], L.p(0.36, H + 0.0092, 0.40), 0.15, yaw=L.yaw - 18, roll=-90, curl=0.004)
    # below: cable to nowhere, books, a wooden crate
    kit.stack(kit.spines, *L.p(-0.30, 0.2825, 0.26), yaw=L.yaw, n=4)
    r.ph("wooden_crate_01", L.p(0.18, 0.0, 0.27), yaw=L.yaw + 4, scale=0.5, name="kiste_pult")
    lampion(r, kit, "brass_candleholders", L.p(-0.46, H + 0.008, 0.20), L.yaw + 25, 2.2, "Pultleuchter", scale=0.80, dynamic=True)
    # rocket plan pinned to the boards above
    s = pol(90, R - 0.070, 0.79)
    kit.picture("rakete", pic["rakete"], s, 0.46, yaw=-90, tilt=1.2, curl=0.014, bild="raketenplan")
    kit.picture("foto3", pic["foto3"], pol(104, R - 0.055, 0.70), 0.17, yaw=-104, tilt=-5, curl=0.004, seg=3)
    kit.picture("foto0", pic["foto0"], pol(76, R - 0.055, 0.66), 0.17, yaw=-76, tilt=4, curl=0.004, seg=3)
    # right front: shelf with odds and ends, ladder
    sh = r.ph("wooden_bookshelf_worn", pol(121, 3.12, Y0), yaw=-121, name="regal_alt", scale=0.95)
    L3 = Local(r, pol(121, 3.12, Y0), -121)
    ys = r.levels(sh)
    ax = np.array((L3.p(1, 0, 0) - L3.p(0, 0, 0)))                                # direction along the boards
    for k, (y, items) in enumerate(zip(ys, SHELF)):
        room = (ys[k + 1] if k + 1 < len(ys) else y + 0.40) - y - 0.03
        x = -0.54
        if isinstance(items[0], float):                                      # books first, up to that x
            kit.books(kit.spines, x, items[0], y + 0.0035, 0.0, 0.19, L3.yaw, L3.p(0, -L3.o.y, 0.10), 0.2, (0.19, min(0.27, room)))
            x, items = items[0] + 0.02, items[1:]
        for it in items:
            o = r.ph(it, (0, 0, 0), yaw=L3.yaw + r.rng.uniform(-6, 6), name="regal_" + it, scale=0.74 if it == "cardboard_box_01" else 1.0)
            v = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", v)
            M = np.array(env.B2G @ o.matrix_world)
            t = (v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) @ ax
            w = float(t.max() - t.min())
            bb = o["box"]
            if bb[4] - bb[1] > room or x + w > 0.56:
                bpy.data.objects.remove(o)
                continue
            p = L3.p(x - float(t.min()), 0, 0.0)
            o.matrix_world = Matrix.Translation(env.B((p.x, y + 0.0005, p.z))) @ o.matrix_world
            o["box"] = [bb[0] + p.x, bb[1] + y, bb[2] + p.z, bb[3] + p.x, bb[4] + y, bb[5] + p.z]
            x += w + 0.025


def front(r, kit, pic):
    """Behind the player: day bed, hatch to the stairs. Seen in mirrors and at the edge of the side views."""
    m = kit.metals()
    r.ph("vintage_day_bed", (0.0, Y0, 3.10), yaw=180, name="liege")
    wood, iron = tex("rough_pine_door", size=2.0, tint=(0.55, 0.48, 0.42), name="tuerholz", px=1024), m["eisen"]
    x, z = -1.28, 2.30
    r.box("luke", (x - 0.40, Y0 + 0.001, z - 0.42), (x + 0.40, Y0 + 0.028, z + 0.42), wood, "z", 0.004)
    for s in (-1, 1):
        r.box("lukenband", (x - 0.37, Y0 + 0.028, z + s * 0.27 - 0.022), (x + 0.37, Y0 + 0.034, z + s * 0.27 + 0.022), iron, "x", 0.002)
    kit.ring("lukenring", (x + 0.24, Y0 + 0.040, z), 0.050, 0.007, iron, (0.12, 1, 0), 28, 8)
    kit.picture("fund", pic["fund"], (x - 0.05, Y0 + 0.0295, z + 0.02), 0.13, yaw=24, roll=-90, curl=0.003, seg=3)


def winch(r, kit):
    """Crank that turns the dome (see note), on the wainscot right of the clock."""
    m = kit.metals()
    br, iron = m["messing"], m["eisen"]
    az = 73.5
    L = Local(r, pol(az, RW - 0.02, 0), -az)
    L.box("winde_platte", (-0.10, -0.42, 0.0), (0.10, -0.02, 0.022), iron, "y", 0.006)
    g = r.gear("winde_rad", 0.085, 34, br, thick=0.012, spokes=5)
    g.data.transform(env.G2B @ L.m @ Matrix.Translation((0, -0.12, 0.045)) @ env.B2G)
    g = r.gear("winde_ritzel", 0.032, 13, br, thick=0.012, spokes=3)
    g.data.transform(env.G2B @ L.m @ Matrix.Translation((0, -0.243, 0.045)) @ env.B2G)
    L.tube("winde_achse", [(0, -0.243, 0.02), (0, -0.243, 0.10)], 0.010, iron, n=10, smooth_path=False)
    L.tube("winde_achse2", [(0, -0.12, 0.02), (0, -0.12, 0.062)], 0.012, iron, n=10, smooth_path=False)
    L.tube("kurbel", [(0, -0.243, 0.092), (0.10, -0.32, 0.092)], 0.008, iron, n=8, smooth_path=False)
    L.tube("kurbelgriff", [(0.10, -0.32, 0.088), (0.10, -0.32, 0.175)], 0.013, m["nussbaum"], n=12, smooth_path=False)


# ------------------------------------------------------------------ the sky

def sky(r, kit, pic):
    r.credits.setdefault(himmel.HDRI, "HDRI")
    d = r.work / "himmel"
    d.mkdir(exist_ok=True)
    # light: equirect picture of the same function
    f = himmel.equirect(d / "licht.exr", 1024, GAIN)
    nt = r.scene.world.node_tree
    img = nt.nodes.new("ShaderNodeTexEnvironment")
    img.image = bpy.data.images.load(str(f), check_existing=False)
    nt.links.new(img.outputs[0], nt.nodes["Background"].inputs[0])
    nt.nodes["Background"].inputs[1].default_value = 1.0
    r._sky = {"file": f, "strength": 1.0, "rotation": 0.0, "tint": (1, 1, 1)}
    # lower picture: valley, horizon, sky up to 36°
    peak = 1.0
    A0, A1, E0, E1 = -63.0, 63.0, -30.0, 36.0
    W, H = 4096, 2144
    az, el = np.meshgrid(np.linspace(A0, A1, W), np.linspace(E1, E0, H))
    sig = f"{pathlib.Path(himmel.__file__).stat().st_mtime} {GAIN} {peak} {W}x{H}"
    tag = d / "sig.txt"
    if not (tag.exists() and tag.read_text() == sig):
        himmel.panel(az, el, peak, d / "unten.png", True, GAIN)
        al, ph = np.meshgrid(np.radians(np.linspace(-52, 52, 3072)), np.radians(np.linspace(135, 34, 3072)))
        q = np.stack([np.sin(al), np.cos(al) * np.sin(ph), -np.cos(al) * np.cos(ph)], -1)
        himmel.panel(np.degrees(np.arctan2(q[..., 0], -q[..., 2])), np.degrees(np.arcsin(np.clip(q[..., 1], -1, 1))), peak, d / "oben.png", False, GAIN, 2)
        tag.write_text(sig)
    eye = Vector((0, 0.6, 0.4))

    def panel(name, f, fn, nu, nv, px):
        vs = [eye + fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
        fs, uv = [], []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                fs.append((a, a + 1, a + nu + 2, a + nu + 1))
                uv += [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
        mat = plain(name, (0, 0, 0), 1.0)
        nt = mat.node_tree
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(f), check_existing=False)
        b = nt.nodes["Principled BSDF"]
        nt.links.new(t.outputs[0], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = peak
        b.inputs["Specular IOR Level"].default_value = 0.0
        mat["px"], mat["keep"] = px, 1
        o = r.mesh(name, vs, fs, mat, uv, None, True, sharp=180)
        outside(o)

    def outside(o):
        o.visible_diffuse = o.visible_shadow = o.visible_transmission = o.visible_volume_scatter = False
        o["nobake"], o["cast"], o["backdrop"] = 1, 0, 1

    def low(u, v):
        return Vector(himmel.dirs(A0 + (A1 - A0) * u, E0 + (E1 - E0) * v)) * 30.0

    def high(u, v):
        a, p = math.radians(-52 + 104 * u), math.radians(34 + 101 * v)
        return Vector((math.sin(a), math.cos(a) * math.sin(p), -math.cos(a) * math.cos(p))) * 30.6
    panel("himmel_unten", d / "unten.png", low, 28, 14, 4096)
    panel("himmel_oben", d / "oben.png", high, 22, 22, 3072)
    # stars as points of light, sorted into a few colours of the glowing sheet
    sa, se, sr, sc = himmel.stars()
    levels = [kit.glow.color(tuple(c)) for c in ((0.10, 0.11, 0.14), (0.24, 0.27, 0.36), (0.55, 0.60, 0.75), (0.30, 0.20, 0.12), (0.85, 0.62, 0.40), (0.95, 0.97, 1.0))]
    vs, fs, uv = [], [], []
    for a, e, rad, c in zip(sa, se, sr, sc):
        q = Vector(himmel.dirs(a, e))
        if q.z > 0.75 or (abs(a) > 60 and e < 36):
            continue
        lum = float(np.mean(c))
        warm = c[0] > c[2] * 1.05
        k = (3 if lum < 0.55 else 4) if warm else (0 if lum < 0.42 else 1 if lum < 0.55 else 2 if lum < 0.8 else 5)
        R_ = 29.6
        x = q.cross(Vector((0, 1, 0))).normalized()
        y = x.cross(q)
        s = R_ * math.radians(rad)
        i0 = len(vs)
        vs += [eye + q * R_ + (x * math.cos(w) + y * math.sin(w)) * s for w in (0, math.pi / 2, math.pi, 1.5 * math.pi)]
        fs.append((i0 + 3, i0 + 2, i0 + 1, i0))
        l = levels[k]
        uv += [((l[0] + l[2]) / 2, (l[1] + l[3]) / 2)] * 4
    o = r.mesh("sterne", vs, fs, kit.glow.mat, uv, None)
    outside(o)
    # the moon
    q = Vector(himmel.dirs(*himmel.MOON))
    x = q.cross(Vector((0, 1, 0))).normalized()
    y = x.cross(q)
    s = 29.3 * math.radians(1.25)
    c = eye + q * 29.3
    rect = kit.glow.add("mond", pic["mond"])
    n = 40
    vs = [c] + [c + (x * math.cos(2 * math.pi * i / n) + y * math.sin(2 * math.pi * i / n)) * s for i in range(n)]
    fs = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    um, vm, uh, vh = (rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2, (rect[2] - rect[0]) / 2 * 0.985, (rect[3] - rect[1]) / 2 * 0.985
    at = lambda i: (um + uh * math.cos(2 * math.pi * i / n), vm + vh * math.sin(2 * math.pi * i / n))
    uv = [z for i in range(n) for z in ((um, vm), at((i + 1) % n), at(i))]
    outside(r.mesh("mond", vs, fs, kit.glow.mat, uv, None))


def build_lights(r, kit):
    d = -Vector(himmel.dirs(*himmel.MOON))
    r.sun(d, (0.60, 0.77, 1.0), 2.6, angular_radius=0.9)
    # cold sky through the slit helps Cycles, warm reserve in the front so that the shadows never go black
    r.portal((0, 1.75, CZ - R - 0.02), (0, 0, 1), 2 * SL, 3.0)
    r.portal((0, CY + R + 0.02, -1.0), (0, -1, 0), 2 * SL, 3.8)
    r.area("Glut", (0.0, 2.9, 2.0), (0, -1, -0.35), 2.6, 1.4, (1.0, 0.62, 0.34), 16)
    r.area("Kuppelglut", (0.0, 0.9, 1.7), (0, 1, -0.25), 3.6, 1.6, (1.0, 0.60, 0.30), 36)          # what all the lamps together throw up into the dome
    r.lamp("Laterne vorn", (-2.35, 0.35, 2.45), OIL, 1.5, radius=0.05, dynamic=False)
    r.lamp("Rohrlicht", (0.35, 1.55, -0.95), WARM, 0.75, radius=0.12, dynamic=False)
    r.lamp("Regallicht", (2.05, 0.75, 1.45), OIL, 1.4, radius=0.08, dynamic=False)
    r.lamp("Laterne rechts vorn", (2.45, 0.30, 2.30), OIL, 1.5, radius=0.05, dynamic=False)


def build(r):
    r.lightmaps = {"arch": {"size": 2048}, "tisch": {"size": 1024}, "props": {"size": 2048}}
    r.cfg.update({
        "exposure": 1.15,
        "parallaxBox": {"min": [-R, Y0, CZ - R], "max": [R, CY + R, CZ + R]},
        "godrays": {"density": 0.45, "color": [0.62, 0.78, 1.0]},
        "dust": {"count": 450, "min": [-1.8, -0.2, -2.2], "max": [1.8, 2.4, 1.3], "color": [0.72, 0.84, 1.0]},
        "grade": {"temperature": -0.03, "contrast": 1.05, "saturation": 1.08, "lift": [0.0, 0.002, 0.006], "vignette": 0.28},
        "cameraBounds": {"min": [-2.35, 0.05, -0.9], "max": [2.35, 1.95, 2.75]},
        "defaultCamera": {"target": [0, 0.32, 0], "azimuth": 7, "polar": 75, "distance": 2.65},
    })
    kit = r.kit = Kit(r)
    pic = cached(r.work / "bilder.pkl", bilder.__file__, bilder.make)
    kit.spines = spine_images(kit, ("Sterne|und wie man sie wegräumt", "Der Mond|Rückseite: siehe Bd. II", "Kometen|für Kurzentschlossene", "Planeten|Ein Ratgeber", "Milchstraße|Straßenkarte", "Das Nichts|gebunden", "Finsternisse|leicht gemacht", "Raketen|ohne Rückkehr",
                                    "Dunkle Materie|(verlegt)", "Fernrohr|und Nahrohr", "Nächte|1-365", "Zeit", "Wolken|Ein Ärgernis", "Schwerkraft|und andere Launen"), seed=8)
    shell(r, kit)
    terrace(r, kit)
    c = kit_carpet(r)
    table(r, kit)
    under_table(r, kit, pic)
    telescope(r, kit, pic)
    orrery(r, kit, pic)
    cabinet(r, kit, pic)
    library(r, kit, pic)
    reading_corner(r, kit, pic)
    right_side(r, kit, pic)
    winch(r, kit)
    front(r, kit, pic)
    sky(r, kit, pic)
    build_lights(r, kit)
    kit.finish()


def kit_carpet(r, rad=1.78, y=Y0 + 0.006, z=0.05):
    """Round carpet as its own baked surface, with a bound edge."""
    f = cached(r.work / "teppich.pkl", bilder.__file__, lambda: str(bilder.carpet()))
    n, vs, fs, met = 96, [Vector((0, y, z))], [], []
    for i in range(n):
        w = 2 * math.pi * i / n
        vs.append(Vector((rad * math.cos(w), y, z - rad * math.sin(w))))
    q = [(v.x + rad, z + rad - v.z) for v in vs]
    for i in range(n):
        j = 1 + (i + 1) % n
        fs.append((0, 1 + i, j))
        met += [q[0], q[1 + i], q[j]]
    o = r.mesh("teppich", vs, fs, carpet_material(f, 2 * rad), [(a / (2 * rad), b / (2 * rad)) for a, b in met], "arch", dens=1.0)
    m = o.data.uv_layers.new(name="Metres")
    m.data.foreach_set("uv", np.asarray(met, np.float32).ravel())
    r.uniques["teppich"] = {"obj": o, "px": (3072, 3072), "origin": Vector((-rad, y, z + rad)), "u": Vector((1, 0, 0)), "v": Vector((0, 0, -1)), "w": 2 * rad, "h": 2 * rad}
    r.kit.ring("teppichrand", (0, Y0 + 0.004, z), rad, 0, tex("hessian_230", size=0.25, tint=(0.75, 0.52, 0.30), name="korb", px=512, normal=1.6), n=96, lm="arch", profile=[(-0.004, -0.012), (0.004, -0.012), (0.0045, 0.0), (0.002, 0.007), (-0.004, 0.008)])
    return o


if __name__ == "__main__":
    env.main(build, "sternwarte")
