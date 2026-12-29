"""
Shot 1: Adele's house on its hill, one window after the other goes dark. Cycles, 24 pictures/s. Night for the film `pur`,
dawn for the film `mix` (--zeit morgen, sky in aussen_morgen.py).

  tools/gpu.sh pipeline/.venv/bin/python pipeline/film/aussen.py --stufe roh --bilder 0,40,83     single pictures
  pipeline/film/aussen.sh fein                                                                    all of them, in portions
  → pipeline/work/film/<stufe>/e1/0000.png …, at dawn e1_morgen/0000.png …

The sky is the one that stands over the observatory in the game (pipeline/envs/sternwarte_himmel.py). Blender axes: Z up,
house at the origin, the camera looks towards +Y. Sources (Poly Haven, CC0): grass_medium_01, fir_sapling_medium,
island_tree_02, shrub_04, clay_roof_tiles_03, worn_plaster_wall, large_sandstone_blocks_01, dark_wooden_planks, leafy_grass.
"""
import math
import pathlib
import random
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "envs"))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import blend  # noqa: E402
from lib.env_mat import plain, tex  # noqa: E402

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

import sternwarte_himmel as himmel  # noqa: E402
from aussen_zeiten import AUS  # noqa: E402
from requisiten import box, mesh, model  # noqa: E402

WORK = blend.ROOT / "pipeline" / "work" / "film"
C = bpy.context
FPS, DAUER = 24, 3.5
rnd = random.Random(11)



def huegel(x, y):
    """Height of the ground. Level where the house stands, falling away to all sides, a hollow in front of the camera."""
    r = math.hypot(x * 0.92, (y - 1.0) * 1.05)
    h = -8.5 * (1 - math.exp(-(max(0.0, r - 6.5) / 17.0) ** 1.7))
    h += 0.35 * noise.noise(Vector((x * 0.11, y * 0.11, 3.1))) * min(1, max(0, r - 6) / 6)
    h += 0.10 * noise.noise(Vector((x * 0.45, y * 0.45, 7.7))) * min(1, max(0, r - 5) / 3)
    return h


def weg(y):
    """Middle of the path at depth y."""
    return -0.75 - 1.6 * math.sin((y + 4.2) * 0.16) - 0.10 * (y + 4.2)


# -------------------------------------------------------------------------------------------------------------- house

class Fenster:
    """All panes that glow, sorted by the light they belong to."""
    glas: dict = {}


def lichtmaterial(name: str, farbe, staerke: float):
    """Lit room behind a pane: brighter towards a lamp, darker below, a hint of curtains. Fades out like a filament."""
    m = bpy.data.materials.new(f"licht_{name}")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    uv = n.new("ShaderNodeUVMap")
    uv.uv_map = "UVMap"
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(uv.outputs[0], sep.inputs[0])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (0.10, 0.035, 0.010, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.95, (*farbe, 1)
    e = ramp.color_ramp.elements.new(0.5)
    e.color = (farbe[0] * 0.55, farbe[1] * 0.42, farbe[2] * 0.30, 1)
    nz = n.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 3.0
    l.new(uv.outputs[0], nz.inputs["Vector"])
    add = n.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    l.new(nz.outputs[0], add.inputs[0])
    add.inputs[1].default_value = 0.55
    add.inputs[2].default_value = -0.27
    a2 = n.new("ShaderNodeMath")
    l.new(sep.outputs[1], a2.inputs[0])
    l.new(add.outputs[0], a2.inputs[1])
    l.new(a2.outputs[0], ramp.inputs[0])
    em = n.new("ShaderNodeEmission")

    def rechne(op, a, b=0.0, c=0.0):
        k = n.new("ShaderNodeMath")
        k.operation = op
        for i, w in enumerate((a, b, c)):
            if hasattr(w, "links"):
                l.new(w, k.inputs[i])
            else:
                k.inputs[i].default_value = w
        return k.outputs[0]

    seite = rechne("ABSOLUTE", rechne("SUBTRACT", sep.outputs[0], 0.5))
    rand = rechne("ADD", 0.27, rechne("MULTIPLY", rechne("ABSOLUTE", rechne("SUBTRACT", sep.outputs[1], 0.38)), 0.22))
    vorhang = rechne("MULTIPLY_ADD", rechne("SUBTRACT", seite, rand), 14.0, 0.0)
    vorhang.node.use_clamp = True
    falte = rechne("MULTIPLY_ADD", rechne("SINE", rechne("MULTIPLY", sep.outputs[0], 95.0)), 0.11, 0.27)
    kraft = rechne("ADD", rechne("MULTIPLY", vorhang, falte), rechne("SUBTRACT", 1.0, vorhang))
    misch = n.new("ShaderNodeVectorMath")
    misch.operation = "SCALE"
    l.new(ramp.outputs[0], misch.inputs[0])
    l.new(kraft, misch.inputs["Scale"])
    l.new(misch.outputs[0], em.inputs[0])
    gl = n.new("ShaderNodeBsdfGlossy")
    gl.inputs["Roughness"].default_value = 0.05
    gl.inputs["Color"].default_value = (0.9, 0.95, 1.0, 1)
    fr = n.new("ShaderNodeFresnel")
    mix = n.new("ShaderNodeMixShader")
    out = n.new("ShaderNodeOutputMaterial")
    l.new(fr.outputs[0], mix.inputs[0])
    l.new(em.outputs[0], mix.inputs[1])
    l.new(gl.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs[0])
    verlauf(em.inputs["Strength"], AUS[name], staerke)
    return m


def verlauf(sock, t_aus: float, wert: float):
    """Keys: on, then off within a tenth of a second with a short afterglow."""
    f = t_aus * FPS
    for bild, k in ((0, 1.0), (f - 0.6, 1.0), (f + 0.9, 0.16), (f + 4.0, 0.012), (f + 9, 0.0)):
        sock.default_value = wert * k
        sock.keyframe_insert("default_value", frame=bild)


def lampe(name: str, ort, ziel, watt: float, groesse=(0.8, 0.8), farbe=(1.0, 0.62, 0.28)):
    """Light that falls out of a window onto the grass."""
    d = bpy.data.lights.new(f"schein_{name}", "AREA")
    d.shape, d.size, d.size_y, d.color = "RECTANGLE", *groesse, farbe
    o = bpy.data.objects.new(d.name, d)
    C.scene.collection.objects.link(o)
    o.visible_camera = o.visible_glossy = False
    o.location = ort
    o.rotation_euler = (Vector(ort) - Vector(ziel)).to_track_quat("Z", "Y").to_euler()
    f = AUS.get(name, 99) * FPS
    for bild, k in ((0, 1.0), (f - 0.6, 1.0), (f + 0.9, 0.16), (f + 4.0, 0.012), (f + 9, 0.0)):
        d.energy = watt * k
        d.keyframe_insert("energy", frame=bild)
    return o


def fenster(name, licht, x, z, w, h, y, holz, teil=(2, 3), laden=None, bogen=False):
    """Window in a wall facing the camera (−Y). x, z = middle of the sill."""
    y0 = y - 0.02
    g = mesh(f"scheibe_{name}", [(x - w / 2, y0 + 0.10, z), (x + w / 2, y0 + 0.10, z), (x + w / 2, y0 + 0.10, z + h), (x - w / 2, y0 + 0.10, z + h)], [(0, 1, 2, 3)], licht,
             [(0, 0), (1, 0), (1, 1), (0, 1)], smooth=False)
    t = 0.075
    for i, (lo, hi) in enumerate((((x - w / 2 - t, z - t), (x - w / 2, z + h + t)), ((x + w / 2, z - t), (x + w / 2 + t, z + h + t)), ((x - w / 2, z + h), (x + w / 2, z + h + t)), ((x - w / 2 - 0.12, z - 0.10), (x + w / 2 + 0.12, z - 0.02)))):
        dy = 0.12 if i == 3 else 0.05
        box(f"rahmen_{name}{i}", (lo[0], y0 - dy, lo[1]), (hi[0], y0 + 0.12, hi[1]), holz, 0.008, 1.0)
    for i in range(1, teil[0]):
        cx = x - w / 2 + w * i / teil[0]
        box(f"sprosse_{name}v{i}", (cx - 0.022, y0 + 0.04, z), (cx + 0.022, y0 + 0.09, z + h), holz, 0.004, 1.0)
    for i in range(1, teil[1]):
        cz = z + h * i / teil[1]
        box(f"sprosse_{name}h{i}", (x - w / 2, y0 + 0.045, cz - 0.018), (x + w / 2, y0 + 0.085, cz + 0.018), holz, 0.004, 1.0)
    if laden:
        for s in (-1, 1):
            lw = w / 2 + 0.02
            x0 = x + s * (w / 2 + 0.10 + lw / 2)
            box(f"laden_{name}{s}", (x0 - lw / 2, y - 0.075, z - 0.04), (x0 + lw / 2, y - 0.035, z + h + 0.04), laden, 0.006, 1.0)
            for k in range(9):
                cz = z + 0.06 + (h - 0.1) * k / 8
                o = box(f"lamelle_{name}{s}{k}", (-lw / 2 + 0.05, -0.012, -0.03), (lw / 2 - 0.05, 0.012, 0.03), laden, 0.003, 1.0)
                o.location, o.rotation_euler = (x0, y - 0.085, cz), (0.6, 0, 0)
    return g


def ziegel(name, ecke, ux, uz, breite, laenge, mat, durchhang=0.05, seite=1):
    """
    Roof of real clay tiles. ecke = lower left corner, ux = along the eaves, uz = up the slope (unit vectors).
    One mesh, each tile a curved plate, slightly askew; now and then one has slipped.
    """
    ux, uz = Vector(ux), Vector(uz)
    nn = ux.cross(uz).normalized() * seite
    tb, tl = 0.21, 0.30
    v, f, uv = [], [], []
    cols, rows = int(breite / tb), int(laenge / tl) + 1
    for r in range(rows):
        for c in range(cols):
            dx, dz, dr = rnd.gauss(0, 0.004), rnd.gauss(0, 0.007), rnd.gauss(0, 0.012)
            if rnd.random() < 0.012:
                dz -= rnd.uniform(0.03, 0.09)
                dr += rnd.uniform(-0.10, 0.10)
            cx, cz = (c + 0.5) * breite / cols + dx, r * tl + dz
            sag = -durchhang * math.sin(math.pi * min(1, cz / laenge)) * (0.6 + 0.4 * math.sin(cx * 0.7 + 1))
            b = len(v)
            n = 6
            q0 = rnd.random(), rnd.random()
            for j in range(2):
                for i in range(n + 1):
                    u = i / n - 0.5
                    h = 0.045 * math.sin((u + 0.5) * 2 * math.pi) * 0.55 + 0.016 * (1 - j) + 0.012
                    lx, lz = u * tb * 1.10, j * tl * 1.18 - 0.02
                    lx, lz = lx * math.cos(dr) - lz * math.sin(dr), lx * math.sin(dr) + lz * math.cos(dr)
                    p = Vector(ecke) + ux * (cx + lx) + uz * (cz + lz) + nn * (h + sag)
                    v.append(p)
                    uv.append(((q0[0] + u * 0.10), (q0[1] + j * 0.14)))
            for i in range(n):
                f.append((b + i, b + i + 1, b + n + 2 + i, b + n + 1 + i))
    o = mesh(name, v, f, mat, uv)
    s = o.modifiers.new("dick", "SOLIDIFY")
    s.thickness = 0.016
    return o


def wand(name, pts, y0, y1, mat, scale=2.0):
    """Prism: polygon (x, z) between y0 and y1."""
    n = len(pts)
    v = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    lay = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        a = max(range(3), key=lambda i: abs(p.normal[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][a]
        for k in p.loop_indices:
            co = me.vertices[me.loops[k].vertex_index].co
            lay.data[k].uv = (co[i] / scale, co[j] / scale)
    o = bpy.data.objects.new(name, me)
    C.scene.collection.objects.link(o)
    me.materials.append(mat)
    return o


def drehkoerper(name, prof, mat, n=64, ort=(0, 0, 0), az=(0, 360), smooth=True, scale=1.0):
    """Lathe around Z; prof = [(r, z)], only between the azimuths az (degrees)."""
    a0, a1 = map(math.radians, az)
    zu = az[1] - az[0] >= 360
    m = n if zu else n + 1
    v = [(ort[0] + r * math.cos(a0 + (a1 - a0) * i / n), ort[1] + r * math.sin(a0 + (a1 - a0) * i / n), ort[2] + z) for r, z in prof for i in range(m)]
    uv = [((a1 - a0) * i / n * 1.8 / scale, z / scale) for r, z in prof for i in range(m)]
    f = [(k * m + i, k * m + (i + 1) % m, (k + 1) * m + (i + 1) % m, (k + 1) * m + i) for k in range(len(prof) - 1) for i in range(n)]
    return mesh(name, v, f, mat, uv, smooth)


def lochwand(name, x0, x1, z0, z1, y, dicke, loecher, mat, scale=2.4):
    """Wall facing the camera with real openings [(x lo, x hi, z lo, z hi)], reveals included."""
    xs = sorted({x0, x1, *(a for h in loecher for a in h[:2])})
    zs = sorted({z0, z1, *(a for h in loecher for a in h[2:])})
    v, f, uv = [], [], []

    def quad(pts, st):
        b = len(v)
        v.extend(pts)
        uv.extend(st)
        f.append((b, b + 1, b + 2, b + 3))

    for a, b in zip(xs, xs[1:]):
        for c, d in zip(zs, zs[1:]):
            if any(h[0] <= a and b <= h[1] and h[2] <= c and d <= h[3] for h in loecher):
                continue
            quad([(a, y, c), (b, y, c), (b, y, d), (a, y, d)], [(a / scale, c / scale), (b / scale, c / scale), (b / scale, d / scale), (a / scale, d / scale)])
    y2 = y + dicke
    for a, b, c, d in loecher:
        for p, q in (((a, c), (a, d)), ((b, d), (b, c)), ((a, d), (b, d)), ((b, c), (a, c))):
            L = math.hypot(q[0] - p[0], q[1] - p[1])
            quad([(p[0], y, p[1]), (q[0], y, q[1]), (q[0], y2, q[1]), (p[0], y2, p[1])], [(0, 0), (L / scale, 0), (L / scale, dicke / scale), (0, dicke / scale)])
    return mesh(name, v, f, mat, uv, smooth=False)


def haus():
    putz = tex("worn_plaster_wall", size=2.4, tint=(0.80, 0.74, 0.62), name="putz", px=2048)
    stein = tex("large_sandstone_blocks_01", size=1.7, tint=(0.62, 0.60, 0.58), name="sockel", px=2048)
    holz = tex("dark_wooden_planks", size=1.6, tint=(0.55, 0.42, 0.34), name="balken", px=1024)
    weiss = plain("fensterholz", (0.42, 0.38, 0.31), 0.6)
    blau = plain("laden", (0.045, 0.105, 0.115), 0.55)
    ton = tex("clay_roof_tiles_03", size=1.0, tint=(0.62, 0.42, 0.34), name="ton", px=1024)
    kupfer = tex("green_metal_rust", size=1.6, tint=(0.40, 0.62, 0.56), sat=0.7, name="kupfer", px=1024)
    messing = plain("messing", (0.62, 0.42, 0.17), 0.32, 1.0)
    eisen = plain("eisen", (0.030, 0.030, 0.032), 0.5, 0.6)
    warm = (1.0, 0.43, 0.11)
    mats = {k: lichtmaterial(k, w, s) for k, w, s in (("dach", warm, 1.05), ("oben_l", (1.0, 0.48, 0.14), 1.2), ("oben_r", warm, 0.9), ("anbau", (1.0, 0.50, 0.16), 1.25),
                                                        ("werkstatt", (1.0, 0.46, 0.13), 1.6), ("erker", (1.0, 0.46, 0.13), 1.4))}

    # main house 8.2 × 6.4, eaves 4.6, ridge 9.0 along X; gables left and right
    X0, X1, Y0, Y1, T, F = -4.1, 4.1, -3.2, 3.2, 4.6, 9.0
    lochwand("wand_v", X0, X1, -0.5, T - 0.22, Y0, 0.3, [(x - 0.46, x + 0.46, 3.02, 4.20) for x in (-2.72, 0.0, 2.72)], putz)
    box("wand_h", (X0, Y1 - 0.3, -0.5), (X1, Y1, T - 0.22), putz, 0.02, 2.4)
    for x in (X0, X1 - 0.3):
        gv = [(Y0, -0.5), (Y1, -0.5), (Y1, T - 0.25), (0, F - 0.35), (Y0, T - 0.25)]
        o = wand(f"giebel{x}", gv, 0, 0.3, putz, 2.4)
        o.matrix_world = Matrix(((0, 1, 0, x), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
        for p in o.data.polygons:
            p.flip()
    box("sockel", (X0 - 0.10, Y0 - 0.10, -1.2), (X1 + 0.10, Y1 + 0.10, 0.55), stein, 0.05, 1.7)
    # timber: corner posts, belt, braces
    for x in (X0 - 0.02, -1.45, 1.35, X1 - 0.18):
        box(f"pfosten{x}", (x, Y0 - 0.05, 0.5), (x + 0.2, Y0 + 0.06, T - 0.25), holz, 0.012, 1.6)
    for z in (2.62, T - 0.42):
        box(f"riegel{z}", (X0 - 0.03, Y0 - 0.06, z), (X1 + 0.03, Y0 + 0.06, z + 0.18), holz, 0.012, 1.6)
    for x0, x1 in ((X0 + 0.2, X0 + 0.95), (X1 - 0.2, X1 - 0.95)):
        d = Vector((x1 - x0, 0, 1.70))
        o = box(f"strebe{x0}", (0, -0.05, -0.08), (d.length, 0.05, 0.08), holz, 0.01, 1.6)
        o.location, o.rotation_euler = (x0, Y0 - 0.005, 2.78), (0, -math.atan2(d.z, d.x), 0)

    # roof: overhang 0.45 at the eaves, 0.4 at the gables
    hang = math.atan2(F - T, Y1)
    up = Vector((0, math.cos(hang), math.sin(hang)))
    lg = (F - T) / math.sin(hang) + 0.55
    for s in (-1, 1):
        e = Vector((X0 - 0.4, s * (Y1 + 0.0), T)) - Vector((0, -s * up.y, up.z)) * 0.5
        ziegel(f"dach{s}", e, (1, 0, 0), (0, -s * up.y, up.z), X1 - X0 + 0.8, lg, ton, 0.07, -s if s > 0 else 1)
        nn = Vector((0, s * math.sin(hang), math.cos(hang)))
        p = [e - nn * 0.13, e + Vector((X1 - X0 + 0.8, 0, 0)) - nn * 0.13]
        q = [a + Vector((0, -s * up.y, up.z)) * lg for a in p]
        mesh(f"schalung{s}", [p[0], p[1], q[1], q[0]], [(0, 1, 2, 3)], holz, [(0, 0), (5, 0), (5, 3), (0, 3)], smooth=False)
        for x in (X0 - 0.42, X1 + 0.36):
            o = box(f"ortgang{s}{x}", (0, 0, -0.10), (0.06, lg, 0.14), holz, 0.008, 1.6)
            o.location = (x, e.y, e.z)
            o.rotation_euler = (hang, 0, 0) if s < 0 else (hang, 0, math.pi)
            if s > 0:
                o.location.x += 0.06
        # gutter
        rinne = [(0.075 * math.cos(a), 0.075 * math.sin(a)) for a in np.linspace(math.pi, 2 * math.pi, 9)]
        v = [(x, e.y + s * 0.02 + a, e.z - 0.02 + b) for x in (X0 - 0.4, X1 + 0.4) for a, b in rinne]
        o = mesh(f"rinne{s}", v, [(i, i + 1, 10 + i, 9 + i) for i in range(8)], eisen)
        o.modifiers.new("d", "SOLIDIFY").thickness = 0.008
    for i in range(42):
        x = X0 - 0.35 + i * (X1 - X0 + 0.7) / 41
        o = drehkoerper(f"first{i}", [(0.115, 0), (0.125, 0.10), (0.13, 0.235)], ton, 12, az=(0, 180))
        o.rotation_euler = (0, math.pi / 2, 0)
        o.rotation_euler = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_euler()
        o.location = (x, 0, F + 0.02 + rnd.gauss(0, 0.004) - 0.05 * math.sin(math.pi * i / 41))
    box("fallrohr", (X1 + 0.06, Y0 - 0.10, -0.3), (X1 + 0.14, Y0 - 0.02, T - 0.15), eisen, 0.03, 1)

    # windows of the front
    fenster("oben_l", mats["oben_l"], -2.72, 3.02, 0.92, 1.18, Y0, weiss, (2, 3), blau)
    fenster("oben_r", mats["oben_r"], 2.72, 3.02, 0.92, 1.18, Y0, weiss, (2, 3), blau)
    fenster("oben_m", mats["oben_l"], 0.0, 3.02, 0.92, 1.18, Y0, weiss, (2, 3), blau)
    # bay with the workshop: five sides, own little roof
    bx, bw, bd = 2.35, 2.5, 0.85
    ek = [(bx - bw / 2, Y0 + 0.1), (bx - bw / 2 + 0.55, Y0 - bd), (bx + bw / 2 - 0.55, Y0 - bd), (bx + bw / 2, Y0 + 0.1)]
    for i in range(3):
        a, b = Vector((*ek[i], 0)), Vector((*ek[i + 1], 0))
        d = b - a
        g = bpy.data.objects.new(f"erker{i}", None)
        C.scene.collection.objects.link(g)
        g.location, g.rotation_euler = a, (0, 0, math.atan2(d.y, d.x))
        L = d.length
        vor = set(bpy.data.objects)
        box("e_sockel", (-0.04, -0.03, -0.6), (L + 0.04, 0.22, 0.80), stein, 0.02, 1.7)
        fenster(f"erker{i}", mats["erker" if i != 1 else "werkstatt"], L / 2, 0.92, L - 0.22, 1.30, 0.03, weiss, (2 if i != 1 else 3, 3))
        box("e_kopf", (-0.05, -0.05, 2.30), (L + 0.05, 0.22, 2.52), holz, 0.01, 1.6)
        for o in set(bpy.data.objects) - vor:
            o.parent = g
    sp = Vector((bx, Y0 + 0.05, 3.02))
    for i in range(3):
        a, b = Vector((ek[i][0], ek[i][1], 2.50)), Vector((ek[i + 1][0], ek[i + 1][1], 2.50))
        aus = Vector((((a + b) / 2 - sp).x, ((a + b) / 2 - sp).y, 0)).normalized() * 0.14
        mesh(f"erkerdach{i}", [a + aus, b + aus, sp + Vector((0.45, 0, 0)), sp - Vector((0.45, 0, 0))], [(0, 1, 2, 3)], kupfer, [(0, 0), (1, 0), (0.8, 0.6), (0.2, 0.6)], smooth=False)
    # door with steps, canopy and lantern
    tx = -0.75
    tuer = tex("rough_pine_door", size=2.0, name="tuerholz", px=1024)
    box("tuer", (tx - 0.52, Y0 - 0.03, 0.30), (tx + 0.52, Y0 + 0.05, 2.36), tuer, 0.01, 2.0)
    for lo, hi in (((tx - 0.68, 0.30), (tx - 0.52, 2.52)), ((tx + 0.52, 0.30), (tx + 0.68, 2.52)), ((tx - 0.68, 2.36), (tx + 0.68, 2.54))):
        box("zarge", (lo[0], Y0 - 0.09, lo[1]), (hi[0], Y0 + 0.05, hi[1]), holz, 0.012, 1.6)
    for i in range(3):
        box(f"stufe{i}", (tx - 0.85 - 0.12 * i, Y0 - 0.50 - 0.34 * i, -0.6), (tx + 0.85 + 0.12 * i, Y0, 0.28 - 0.17 * i), stein, 0.03, 1.7)
    ziegel("vordach", (tx - 1.0, Y0 - 0.85, 2.62), (1, 0, 0), Vector((0, 0.86, 0.50)).normalized(), 2.0, 0.95, ton, 0.0)
    for s in (-1, 1):
        o = box(f"kopfband{s}", (-0.04, 0, -0.04), (0.04, 0.95, 0.04), holz, 0.006, 1.6)
        o.location, o.rotation_euler = (tx + s * 0.82, Y0 - 0.72, 2.62), (-0.78, 0, 0)
    lx, ly, lz = tx + 0.98, Y0 - 0.20, 2.0
    drehkoerper("laterne", [(0.0, 0.30), (0.10, 0.22), (0.085, 0.20), (0.07, 0.0), (0.075, -0.02), (0.0, -0.03)], eisen, 6, (lx, ly, lz), smooth=False)
    birne = bpy.data.materials.new("birne")
    birne.use_nodes = True
    b = birne.node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = (1.0, 0.52, 0.17, 1)
    b.inputs["Emission Strength"].default_value = 38
    drehkoerper("laternenlicht", [(0.0, 0.19), (0.078, 0.19), (0.072, 0.01), (0.0, 0.01)], birne, 6, (lx, ly, lz), smooth=False)
    box("laternenarm", (lx - 0.02, ly, lz + 0.30), (lx + 0.02, Y0, lz + 0.34), eisen, 0.004, 1)
    p = bpy.data.lights.new("laterne", "POINT")
    p.energy, p.color, p.shadow_soft_size = 26, (1.0, 0.56, 0.22), 0.09
    o = bpy.data.objects.new("laterne", p)
    C.scene.collection.objects.link(o)
    o.location = (lx, ly - 0.16, lz + 0.08)

    # dormer in the roof
    dx, dw, dz = -2.35, 1.25, 5.45
    dy = Y0 + (dz - T) / math.tan(hang) - 0.10
    wand("gaube", [(dx - dw / 2, dz - 0.2), (dx + dw / 2, dz - 0.2), (dx + dw / 2, dz + 1.05), (dx, dz + 1.75), (dx - dw / 2, dz + 1.05)], dy, dy + 2.6, putz)
    fenster("dach", mats["dach"], dx, dz + 0.12, 0.66, 0.86, dy - 0.10, weiss, (2, 2))
    gh = math.atan2(0.70, dw / 2)
    for s in (-1, 1):
        ziegel(f"gaubendach{s}", (dx + s * (dw / 2 + 0.16), dy - 0.18 if s > 0 else dy + 2.5, dz + 1.05 - 0.16 * math.tan(gh)), (0, 1 if s > 0 else -1, 0),
               (-s * math.cos(gh), 0, math.sin(gh)), 2.68, 0.98, ton, 0.0, 1)

    # annexe on the left: the kitchen, lower, with a big chimney
    A0, A1, AY0, AY1, AT, AF = -7.4, -4.1, -2.3, 2.6, 2.7, 4.6
    lochwand("anbau_v", A0, A1 + 0.1, -0.9, AT, AY0, 0.3, [(-5.75 - 0.65, -5.75 + 0.65, 0.95, 2.10)], putz)
    box("anbau", (A0, AY0 + 0.3, -0.9), (A1 + 0.1, AY1, AT), putz, 0.02, 2.4)
    box("anbau_sockel", (A0 - 0.08, AY0 - 0.08, -1.6), (A1 + 0.1, AY1 + 0.08, 0.35), stein, 0.05, 1.7)
    fenster("anbau", mats["anbau"], -5.75, 0.95, 1.30, 1.15, AY0, weiss, (3, 2), blau)
    ah = math.atan2(AF - AT, AY1 - AY0)
    ziegel("anbaudach", (A0 - 0.3, AY0 - 0.40, AT - 0.40 * math.tan(ah)), (1, 0, 0), (0, math.cos(ah), math.sin(ah)), A1 - A0 + 0.35, 5.6, ton, 0.05)
    o = wand("anbaugiebel", [(AY0, AT - 0.1), (AY1, AT - 0.1), (AY1, AF - 0.15)], 0, 0.25, putz)
    o.matrix_world = Matrix(((0, 1, 0, A0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
    for sx, sy, w, z0, z1 in ((-6.7, 1.3, 0.62, 3.0, 6.2), (3.1, 1.0, 0.58, 6.5, 10.1)):
        box(f"schornstein{sx}", (sx - w / 2, sy - w / 2, z0), (sx + w / 2, sy + w / 2, z1), stein, 0.02, 1.2)
        box(f"kranz{sx}", (sx - w / 2 - 0.07, sy - w / 2 - 0.07, z1 - 0.28), (sx + w / 2 + 0.07, sy + w / 2 + 0.07, z1 - 0.12), stein, 0.02, 1.2)
        for s in (-1, 1):
            drehkoerper(f"topf{sx}{s}", [(0.10, 0), (0.085, 0.30), (0.10, 0.32), (0.10, 0.36)], ton, 20, (sx + s * 0.13, sy, z1))

    # observatory: a drum of boards that grows out of the ridge, and the copper dome with its slit
    KX, KY, KR, KZ = 0.95, 0.15, 2.05, 9.55
    drehkoerper("tambour", [(KR - 0.12, 6.0), (KR - 0.12, KZ - 0.12)], holz, 48, (KX, KY, 0), smooth=False, scale=1.6)
    drehkoerper("tambourkranz", [(KR - 0.12, KZ - 0.42), (KR + 0.02, KZ - 0.36), (KR + 0.16, KZ - 0.10), (KR + 0.20, KZ - 0.02), (KR - 0.05, KZ + 0.02)], kupfer, 96, (KX, KY, 0))
    drehkoerper("tambourfuss", [(KR + 0.12, 7.86), (KR - 0.02, 8.06), (KR - 0.12, 8.10)], kupfer, 96, (KX, KY, 0))
    for i in range(16):
        a = 2 * math.pi * i / 16
        o = box(f"lisene{i}", (-0.05, -0.04, 7.9), (0.05, 0.04, KZ - 0.36), holz, 0.008, 1.6)
        o.location, o.rotation_euler = (KX + (KR - 0.10) * math.cos(a), KY + (KR - 0.10) * math.sin(a), 0), (0, 0, a + math.pi / 2)
    # slit towards the camera, turned a little to the left; open from the skirt to past the zenith
    schlitz, halb = math.radians(-112), 0.40
    nu, nv = 96, 40
    v, f = [], []
    R = KR + 0.10
    for j in range(nv + 1):
        el = math.pi / 2 * j / nv
        for i in range(nu):
            a = 2 * math.pi * i / nu
            v.append((R * math.cos(el) * math.cos(a), R * math.cos(el) * math.sin(a), R * math.sin(el) * 1.04))
    d = Vector((math.cos(schlitz), math.sin(schlitz), 0))
    q = Vector((-d.y, d.x, 0))
    for j in range(nv):
        for i in range(nu):
            k = (j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i)
            m = sum((Vector(v[x]) for x in k), Vector()) / 4
            if abs(m.dot(q)) < halb and m.dot(d) > -0.55:
                continue
            f.append(k)
    o = mesh("kuppel", v, f, kupfer, [(math.atan2(p[1], p[0]) * 1.4, p[2] / 1.6) for p in v])
    o.location = (KX, KY, KZ)
    s = o.modifiers.new("d", "SOLIDIFY")
    s.thickness, s.offset = 0.05, -1
    dunkel = plain("kuppel_innen", (0.10, 0.055, 0.030), 0.8)
    o.data.materials.append(dunkel)
    s.material_offset = 1
    for i in range(24):  # ribs
        a = 2 * math.pi * (i + 0.5) / 24
        r = Vector((math.cos(a), math.sin(a), 0))
        pts = []
        for j in range(25):
            el = math.pi / 2 * j / 24 * 0.985
            p = r * (R * math.cos(el)) + Vector((0, 0, R * math.sin(el) * 1.04))
            if abs(p.dot(q)) < halb + 0.03 and p.dot(d) > -0.55:
                continue
            pts.append(p * 1.006)
        if len(pts) > 2:
            rohr(f"rippe{i}", pts, 0.020, kupfer, (KX, KY, KZ))
    for s_ in (-1, 1):  # edges of the slit with the two shutters drawn aside
        pts = []
        for j in range(33):
            el = math.pi / 2 * j / 24 * 0.95
            c = math.sqrt(max(0, R * R - halb * halb))
            pts.append(d * (c * math.cos(el)) + q * (s_ * halb) + Vector((0, 0, c * math.sin(el) * 1.04)))
        rohr(f"schlitzkante{s_}", [p * 1.015 for p in pts if p.dot(d) > -0.6], 0.045, kupfer, (KX, KY, KZ))
    # glow inside, and the telescope
    p = bpy.data.lights.new("kuppellicht", "POINT")
    p.color, p.shadow_soft_size = (1.0, 0.52, 0.18), 0.25
    o = bpy.data.objects.new("kuppellicht", p)
    C.scene.collection.objects.link(o)
    o.location = (KX + 0.5, KY + 0.4, KZ + 0.35)
    fr = AUS["kuppel"] * FPS
    for bild, k in ((0, 1.0), (fr - 0.6, 1.0), (fr + 0.9, 0.16), (fr + 4.0, 0.012), (fr + 9, 0.0)):
        p.energy = 210 * k
        p.keyframe_insert("energy", frame=bild)
    rohr_dir = (d * math.cos(0.72) + Vector((0, 0, math.sin(0.72)))).normalized()
    t = drehkoerper("fernrohr", [(0.0, -1.2), (0.13, -1.2), (0.13, -0.2), (0.19, -0.18), (0.19, 0.9), (0.235, 0.92), (0.235, 1.9), (0.27, 1.91), (0.27, 2.02), (0.22, 2.03), (0.21, 1.9), (0.0, 1.88)], messing, 48)
    t.location = Vector((KX, KY, KZ + 0.45)) + d * 0.05
    t.rotation_euler = rohr_dir.to_track_quat("Z", "Y").to_euler()
    drehkoerper("knopf", [(0.0, 0.62), (0.02, 0.55), (0.02, 0.20), (0.09, 0.14), (0.11, 0.06), (0.05, 0.0)], messing, 24, (KX - 0.05, KY + 0.78, KZ + R * 0.95))

    # a gangway with a railing around the drum, a wind wheel on the ridge, and a marble run down the gable: hers, no doubt
    fahne = bpy.data.objects.new("windrad", None)
    C.scene.collection.objects.link(fahne)
    fahne.location = (-3.35, -0.25, F + 2.05)
    rohr("windradmast", [Vector((-3.35, 0, F - 0.2)), Vector((-3.35, 0, F + 2.05))], 0.028, eisen)
    for i in range(8):
        o = mesh(f"fluegel{i}", [(0.05, 0, -0.02), (0.62, 0.05, -0.12), (0.62, -0.05, 0.12), (0.05, 0, 0.05)], [(0, 1, 2, 3)], kupfer, [(0, 0), (1, 0), (1, 1), (0, 1)], smooth=False)
        o.modifiers.new("d", "SOLIDIFY").thickness = 0.008
        o.rotation_euler, o.parent = (0, i * math.pi / 4, 0), fahne
    for bild in (0, 200):
        fahne.rotation_euler = (0, -bild / FPS * 2.1, 0)
        fahne.keyframe_insert("rotation_euler", frame=bild)
    for fc in kurven(fahne):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
    bahn = [Vector((X1 + 0.35 + 0.35 * math.sin(a * 1.0), -0.4 + 1.9 * math.cos(a), 6.2 - 0.42 * a)) for a in np.linspace(0, 12.5, 150)]
    for s_ in (-1, 1):
        rohr(f"murmelbahn{s_}", [p + Vector((0.05 * s_, 0.05 * s_, 0)) for p in bahn], 0.014, messing)
    for i in range(5, 150, 16):
        rohr(f"stuetze{i}", [bahn[i], Vector((X1, bahn[i].y, bahn[i].z - 0.25))], 0.014, eisen)

    # light on the grass
    lampe("werkstatt", (bx, Y0 - bd - 0.12, 1.55), (bx, Y0 - 6, -0.6), 620, (1.3, 1.1))
    lampe("anbau", (-5.75, AY0 - 0.12, 1.5), (-5.9, AY0 - 5, -0.8), 360, (1.1, 1.0))
    lampe("oben_l", (-2.72, Y0 - 0.14, 3.6), (-3.2, Y0 - 7, -0.8), 230, (0.8, 1.0))
    lampe("oben_r", (2.72, Y0 - 0.14, 3.6), (3.2, Y0 - 7, -0.8), 190, (0.8, 1.0))
    lampe("dach", (dx, dy - 0.14, dz + 0.5), (dx, dy - 6, 0), 16, (0.6, 0.8))


def kurven(o):
    """F-curves of an object; since Blender 5 they live in layers, strips and channel bags."""
    a = o.animation_data.action
    if hasattr(a, "fcurves"):
        return list(a.fcurves)
    return [fc for la in a.layers for st in la.strips for cb in st.channelbags for fc in cb.fcurves]


def rohr(name, pts, r, mat, ort=(0, 0, 0)):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", r, 3
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for a, b in zip(sp.points, pts):
        a.co = (*b, 1)
    o = bpy.data.objects.new(name, cu)
    C.scene.collection.objects.link(o)
    o.location = ort
    cu.materials.append(mat)
    return o


# ------------------------------------------------------------------------------------------------------------- garden

def boden():
    erde = tex("leafy_grass", size=2.2, tint=(0.085, 0.135, 0.055), name="wiese", px=2048)
    n = 260
    L = 62.0
    xs = np.sign(np.linspace(-1, 1, n)) * np.abs(np.linspace(-1, 1, n)) ** 1.5 * L
    v = [(x, y, huegel(x, y)) for y in xs for x in xs]
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
    o = mesh("wiese", v, f, erde, [(p[0] / 2.2, p[1] / 2.2) for p in v])
    dichte = o.vertex_groups.new(name="gras")
    kurz = o.vertex_groups.new(name="kurz")
    for i, p in enumerate(v):
        x, y = p[0], p[1]
        d = 1.0
        if -7.9 < x < 4.9 and -4.4 < y < 3.8:
            d = 0.0
        w = abs(x - weg(y))
        if y < -3.6 and w < 0.95:
            d *= max(0.0, (w - 0.45) / 0.5)
        if y > 9 or y < -25.5 or not (-0.62 * (y + 27.5) - 6.5 < x < 0.70 * (y + 27.5) - 1.0):      # never in the picture
            d = 0
        k = 1.0 if not (y > -9 and abs(x) < 9) else 0.72
        dichte.add([i], d, "REPLACE")
        kurz.add([i], k, "REPLACE")
    return o


def streue(boden_ob, quellen, anzahl_m2, groesse, saat, wind, name):
    """Geometry nodes: instances of `quellen` on the ground, swaying in the wind."""
    col = bpy.data.collections.new(f"quelle_{name}")
    for q in quellen:
        for c in list(q.users_collection):
            c.objects.unlink(q)
        col.objects.link(q)
        q.location = (0, 0, 0)
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n, l = ng.nodes, ng.links
    gi, go = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    dist = n.new("GeometryNodeDistributePointsOnFaces")
    att = n.new("GeometryNodeInputNamedAttribute")
    att.data_type = "FLOAT"
    att.inputs["Name"].default_value = "gras"
    mul = n.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = anzahl_m2
    l.new(att.outputs["Attribute"], mul.inputs[0])
    l.new(gi.outputs[0], dist.inputs["Mesh"])
    l.new(mul.outputs[0], dist.inputs["Density"])
    dist.inputs["Seed"].default_value = saat
    ci = n.new("GeometryNodeCollectionInfo")
    ci.inputs["Collection"].default_value = col
    ci.inputs["Separate Children"].default_value = True
    ci.inputs["Reset Children"].default_value = True
    inst = n.new("GeometryNodeInstanceOnPoints")
    inst.inputs["Pick Instance"].default_value = True
    l.new(dist.outputs["Points"], inst.inputs["Points"])
    l.new(ci.outputs[0], inst.inputs["Instance"])
    # turn about Z at random, lean with the wind
    zz = n.new("FunctionNodeRandomValue")
    zz.data_type = "FLOAT"
    zz.inputs["Min"].default_value, zz.inputs["Max"].default_value = 0, 6.283
    zeit = n.new("GeometryNodeInputSceneTime")
    pos = n.new("GeometryNodeInputPosition")
    noise_ = n.new("ShaderNodeTexNoise")
    noise_.noise_dimensions = "4D"
    noise_.inputs["Scale"].default_value = 0.30
    noise_.inputs["Detail"].default_value = 3
    w = n.new("ShaderNodeMath")
    w.operation = "MULTIPLY"
    w.inputs[1].default_value = 0.75
    l.new(zeit.outputs["Seconds"], w.inputs[0])
    l.new(w.outputs[0], noise_.inputs["W"])
    l.new(pos.outputs[0], noise_.inputs["Vector"])
    lean = n.new("ShaderNodeMath")
    lean.operation = "MULTIPLY_ADD"
    lean.inputs[1].default_value = wind
    lean.inputs[2].default_value = -wind * 0.32
    l.new(noise_.outputs[0], lean.inputs[0])
    e1 = n.new("ShaderNodeCombineXYZ")
    l.new(zz.outputs["Value"], e1.inputs["Z"])
    e2 = n.new("ShaderNodeCombineXYZ")
    l.new(lean.outputs[0], e2.inputs["Y"])
    r1, r2 = n.new("FunctionNodeEulerToRotation"), n.new("FunctionNodeEulerToRotation")
    l.new(e1.outputs[0], r1.inputs[0])
    l.new(e2.outputs[0], r2.inputs[0])
    rot = n.new("FunctionNodeRotateRotation")
    l.new(r1.outputs[0], rot.inputs[0])
    l.new(r2.outputs[0], rot.inputs[1])
    l.new(rot.outputs[0], inst.inputs["Rotation"])
    gr = n.new("FunctionNodeRandomValue")
    gr.data_type = "FLOAT"
    gr.inputs["Min"].default_value, gr.inputs["Max"].default_value = groesse
    gr.inputs["Seed"].default_value = saat + 5
    ak = n.new("GeometryNodeInputNamedAttribute")
    ak.data_type = "FLOAT"
    ak.inputs["Name"].default_value = "kurz"
    sm = n.new("ShaderNodeMath")
    sm.operation = "MULTIPLY"
    l.new(gr.outputs["Value"], sm.inputs[0])
    l.new(ak.outputs["Attribute"], sm.inputs[1])
    l.new(sm.outputs[0], inst.inputs["Scale"])
    join = n.new("GeometryNodeJoinGeometry")
    l.new(gi.outputs[0], join.inputs[0])
    l.new(inst.outputs[0], join.inputs[0])
    l.new(join.outputs[0], go.inputs[0])
    boden_ob.modifiers.new(name, "NODES").node_group = ng


def baum(quelle, x, y, h, yaw=0.0, neigung=0.0):
    hoch = max((quelle.matrix_basis @ Vector(c)).z for c in quelle.bound_box)
    o = bpy.data.objects.new(quelle.name + "_i", quelle.data)
    C.scene.collection.objects.link(o)
    s = h / max(0.1, hoch)
    o.matrix_world = Matrix.Translation((x, y, huegel(x, y) - 0.15)) @ Matrix.Rotation(neigung, 4, "Y") @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Scale(s, 4) @ quelle.matrix_basis
    return o


def garten(schnell: bool):
    wiese = boden()

    def lade(asset, res="1k"):
        obs = [o for o in model(asset, res) if o.type == "MESH"]
        C.view_layer.update()
        for o in obs:
            m = o.matrix_world.copy()
            o.parent = None
            o.data.transform(m)
            c = sum((Vector(q) for q in o.bound_box), Vector()) / 8
            o.data.transform(Matrix.Translation((-c.x, -c.y, 0)))
            o.matrix_world = Matrix()
        return obs

    gras = [o for o in lade("grass_medium_01") if "tiny" not in o.name]
    streue(wiese, gras, 34.0 if schnell else 48.0, (1.3, 2.8), 3, 0.55, "gras")
    holz = tex("dark_wooden_planks", size=1.6, tint=(0.55, 0.42, 0.34), name="balken", px=1024)
    stein = tex("large_sandstone_blocks_01", size=1.7, tint=(0.62, 0.60, 0.58), name="sockel", px=2048)
    lager = bpy.data.collections.new("lager")
    tannen = lade("fir_sapling_medium")
    olive = lade("island_tree_02")
    busch = lade("shrub_04")
    for o in [*tannen, *olive, *busch]:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        lager.objects.link(o)
    # one old, windblown tree beside the house, firs behind and at the sides
    for o in olive:
        baum(o, 9.6, 0.5, 7.4, 2.2)
    tz = random.Random(5)
    for x, y, h in ((-10.6, 3.2, 8.5), (-12.6, 1.2, 6.8), (-13.9, 5.5, 9.6), (-9.0, 7.6, 7.4), (13.4, 6.5, 8.6), (15.2, 3.4, 6.7), (-17.6, 0.5, 7.4), (18.5, 6.8, 8.8), (-20.5, 5.0, 9.0), (12.0, 10.5, 7.8), (22.0, 2.0, 6.4)):
        baum(tz.choice(tannen), x, y, h, tz.uniform(0, 6.28), tz.uniform(-0.03, 0.05))
    for x, y, h in ((-8.2, -2.4, 1.1), (-7.9, -3.3, 0.8), (4.9, -3.6, 1.2), (5.5, -2.6, 1.5), (0.55, -3.9, 0.7), (-3.3, -3.9, 0.9), (-2.4, -4.0, 0.7), (6.3, -4.4, 0.9)):
        baum(tz.choice(busch), x, y, h, tz.uniform(0, 6.28))
    # stepping stones
    y = -4.6
    while y > -30:
        x = weg(y) + rnd.uniform(-0.1, 0.1)
        r = rnd.uniform(0.24, 0.36)
        n = 9
        v = [(x + r * (1 + rnd.uniform(-0.16, 0.16)) * math.cos(2 * math.pi * i / n), y + r * 0.8 * (1 + rnd.uniform(-0.16, 0.16)) * math.sin(2 * math.pi * i / n)) for i in range(n)]
        z = huegel(x, y)
        vs = [(a, b, z - 0.1) for a, b in v] + [(a, b, z + 0.055) for a, b in v]
        o = mesh("platte", vs, [tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], stein, [(a / 1.7, b / 1.7) for a, b, _ in vs], smooth=False)
        o.modifiers.new("b", "BEVEL").width = 0.02
        y -= rnd.uniform(0.72, 0.92)
    # crooked fence with an open gate where the path comes in
    zy = -14.0
    for i in range(-46, 47):
        x = i * 0.36
        if abs(x - weg(zy)) < 0.85:
            continue
        yy = zy + 0.5 * math.sin(x * 0.18) + 0.004 * x * x
        h = rnd.uniform(0.92, 1.10)
        o = box("latte", (-0.045, -0.012, -0.25), (0.045, 0.012, h), holz, 0.006, 1.6)
        o.location, o.rotation_euler = (x + rnd.gauss(0, 0.012), yy, huegel(x, yy)), (rnd.gauss(0, 0.03), rnd.gauss(0, 0.035), rnd.gauss(0, 0.05))
        if i % 6 == 0:
            o = box("zaunpfahl", (-0.06, 0.02, -0.3), (0.06, 0.14, 1.12), holz, 0.012, 1.6)
            o.location, o.rotation_euler = (x, yy, huegel(x, yy)), (rnd.gauss(0, 0.02), rnd.gauss(0, 0.03), 0)
    for h in (0.28, 0.78):
        for a, b in ((-16.5, weg(zy) - 0.85), (weg(zy) + 0.85, 16.5)):
            pts = []
            for k in range(41):
                x = a + (b - a) * k / 40
                yy = zy + 0.5 * math.sin(x * 0.18) + 0.004 * x * x
                pts.append(Vector((x, yy + 0.03, huegel(x, yy) + h)))
            rohr("zaunriegel", pts, 0.028, holz)


# --------------------------------------------------------------------------------------------------------- sky, camera

def himmel_welt(schnell: bool):
    """Whole sky with stars, Milky Way, hills and the lights of the valley as an equirectangular picture."""
    w = 4096 if schnell else 12288
    pfad = WORK / f"himmel_film_{w}.exr"
    if not pfad.exists():
        pfad.parent.mkdir(parents=True, exist_ok=True)
        a = np.zeros((w // 2, w, 3), np.float32)
        az = (np.arange(w) + 0.5) / w * 360 - 90
        el = 90 - (np.arange(w // 2) + 0.5) / (w // 2) * 180
        for y0 in range(0, w // 2, 256):
            A, E = np.meshgrid(az, el[y0:y0 + 256])
            a[y0:y0 + 256] = himmel.color(A, E)
        from scipy.ndimage import gaussian_filter
        # the brightest photographed stars get a sharp core again, otherwise only their glow remains
        from scipy.ndimage import maximum_filter
        lum = a[: w // 4].mean(-1)
        hell = lum - gaussian_filter(lum, w / 360 * 1.0, mode="wrap")
        r_, c_ = np.nonzero((hell == maximum_filter(hell, int(w / 360 * 3), mode="wrap")) & (hell > np.quantile(hell[::7, ::7], 0.999)))
        reihe = np.argsort(-hell[r_, c_])
        reihe = [i for i in reihe if 6 < el[r_[i]] < 40 and himmel.dirs(az[c_[i]], el[r_[i]]) @ himmel.dirs(*himmel.MOON) < 0.98][:70]
        kerne = [(az[c_[i]], el[r_[i]], 0.075 * (1 + k) ** -0.22, np.array([2.6, 2.9, 3.4]) * (1 + k) ** -0.35) for k, i in enumerate(reihe)]
        ohne = a                                                             # without its stars, or they would leave a glow
        for _ in range(4):
            weit = np.stack([gaussian_filter(ohne[::4, ::4, c], w / 1440 * 1.6, mode="wrap") for c in range(3)], -1).repeat(4, 0).repeat(4, 1)
            ohne = np.minimum(ohne, weit * 1.12)
        glatt = np.stack([gaussian_filter(ohne[..., c], w / 360 * 0.45, mode="wrap") for c in range(3)], -1)
        a = np.minimum(a, glatt) + np.minimum(np.maximum(a - glatt, 0) * 0.26, glatt * 1.1)
        px = 360 / w
        dorf = [(p, q, max(s, px * 0.8), c * 2.2) for p, q, s, c in himmel.village()]
        # fewer small stars than in the game: there they are seen through a window, here they would be snow
        for i, (p, q, s, c) in enumerate(zip(*himmel.stars())):
            if float(np.max(c)) < 0.9 and i % 5 < 3:
                continue
            dorf.append((p, q, max(s * 0.55, px * 0.62), c * 1.9))
        for p, q, s, c in dorf + kerne:
            col, row = (p + 90) / px - 0.5, (90 - q) / px - 0.5
            k = int(s / px * 4) + 2
            st = 1 / max(0.15, math.cos(math.radians(q)))
            yy, xx = np.mgrid[int(row) - k:int(row) + k + 1, int(col - k * st):int(col + k * st) + 1]
            d = np.hypot((yy - row), (xx - col) / st) * px / s
            ok = (yy >= 0) & (yy < w // 2)
            np.add.at(a, (yy[ok], xx[ok] % w), (np.exp(-d[ok] ** 2 * 1.4)[:, None] * c).astype(np.float32))
        himmel.env.write_exr(pfad, a)
    wo = bpy.data.worlds.new("himmel")
    C.scene.world = wo
    wo.use_nodes = True
    n, l = wo.node_tree.nodes, wo.node_tree.links
    im = n.new("ShaderNodeTexEnvironment")
    im.image = bpy.data.images.load(str(pfad))
    im.image.colorspace_settings.name = "Non-Color"
    bg = n["Background"]
    l.new(im.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    # the scene gets a little more light from it than the eye sees
    lp, mx = n.new("ShaderNodeLightPath"), n.new("ShaderNodeMath")
    mx.operation = "MULTIPLY_ADD"
    mx.inputs[1].default_value, mx.inputs[2].default_value = -0.9, 1.9
    l.new(lp.outputs["Is Camera Ray"], mx.inputs[0])
    l.new(mx.outputs[0], bg.inputs[1])
    d = bpy.data.lights.new("mond", "SUN")
    d.energy, d.color, d.angle = 0.80, (0.62, 0.76, 1.0), math.radians(0.6)
    o = bpy.data.objects.new("mond", d)
    C.scene.collection.objects.link(o)
    a, e = math.radians(-128), math.radians(33)                         # over the shoulder of the camera, grazing the front
    o.rotation_euler = Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e))).to_track_quat("Z", "Y").to_euler()


def himmel_morgen(schnell: bool):
    """Dawn: two pictures of the sky, one fades into the other while the shot lasts, and the first warm light from behind."""
    import aussen_morgen
    frueh, spaet = aussen_morgen.dateien(WORK, 4096 if schnell else 8192)
    n_bilder = FPS * DAUER
    wo = bpy.data.worlds.new("himmel")
    C.scene.world = wo
    wo.use_nodes = True
    n, l = wo.node_tree.nodes, wo.node_tree.links
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    for k, pfad in ((6, frueh), (7, spaet)):
        im = n.new("ShaderNodeTexEnvironment")
        im.image = bpy.data.images.load(str(pfad))
        im.image.colorspace_settings.name = "Non-Color"
        l.new(im.outputs[0], mix.inputs[k])
    for bild, k in ((0, 0.0), (n_bilder, 1.0)):
        mix.inputs[0].default_value = k
        mix.inputs[0].keyframe_insert("default_value", frame=bild)
    bg = n["Background"]
    l.new(mix.outputs[2], bg.inputs[0])
    # the house gets a little more light from it than the eye sees
    lp, mx = n.new("ShaderNodeLightPath"), n.new("ShaderNodeMath")
    mx.operation = "MULTIPLY_ADD"
    for bild, k in ((0, 1.4), (n_bilder, 2.1)):
        mx.inputs[1].default_value, mx.inputs[2].default_value = 1 - k, k
        for i in (1, 2):
            mx.inputs[i].keyframe_insert("default_value", frame=bild)
    l.new(lp.outputs["Is Camera Ray"], mx.inputs[0])
    l.new(mx.outputs[0], bg.inputs[1])
    # the bright strip of sky where the sun is going to rise: soft light along the edges of roof, dome and trees
    d = bpy.data.lights.new("morgenrot", "SUN")
    d.color, d.angle = (1.0, 0.60, 0.34), math.radians(28)
    for bild, k in ((0, 0.35), (n_bilder, 1.0)):
        d.energy = 0.9 * k
        d.keyframe_insert("energy", frame=bild)
    o = bpy.data.objects.new("morgenrot", d)
    C.scene.collection.objects.link(o)
    a, e = math.radians(aussen_morgen.GLUT - 38), math.radians(11)
    o.rotation_euler = Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e))).to_track_quat("Z", "Y").to_euler()


def zug(staerke=9.0):
    """The night train, far down in the valley: a string of lit windows that crosses the picture."""
    m = bpy.data.materials.new("zug")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Emission Color"].default_value = (1.0, 0.62, 0.26, 1)
    b.inputs["Emission Strength"].default_value = staerke
    g = bpy.data.objects.new("zug", None)
    C.scene.collection.objects.link(g)
    D = 900.0
    for wagen in range(7):
        for k in range(9):
            x = -(wagen * 24.0 + k * 2.3)
            o = mesh("zugfenster", [(x, 0, 0), (x + 1.5, 0, 0), (x + 1.5, 0, 1.5), (x, 0, 1.5)], [(0, 1, 2, 3)], m, smooth=False)
            o.parent = g
    for bild, az in ((0, -19.0), (FPS * DAUER, -12.5)):
        a = math.radians(az)
        g.location = (D * math.sin(a), D * math.cos(a), -D * math.tan(math.radians(3.3)))
        g.rotation_euler = (0, 0, -a)
        g.keyframe_insert("location", frame=bild)
        g.keyframe_insert("rotation_euler", frame=bild)
    for fc in kurven(g):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"


def kamera():
    d = bpy.data.cameras.new("kamera")
    o = bpy.data.objects.new("kamera", d)
    C.scene.collection.objects.link(o)
    C.scene.camera = o
    d.sensor_width, d.lens = 36, 33
    d.dof.use_dof = True
    d.dof.aperture_fstop = 1.4
    n = int(FPS * DAUER)
    for bild in range(0, n + 3):
        t = bild / n
        p = Vector((-4.6 + 1.5 * t, -26.5 + 4.2 * t, 0))
        p.z = 0.35 + 1.55 * t
        ziel = Vector((-1.6 + 0.9 * t, 0, 5.45 + 0.35 * t))
        o.location = p
        o.rotation_euler = (p - ziel).to_track_quat("Z", "Y").to_euler()
        d.dof.focus_distance = (p - Vector((0, -3, 3))).length
        for w in ("location", "rotation_euler"):
            o.keyframe_insert(w, frame=bild)
        d.dof.keyframe_insert("focus_distance", frame=bild)


STUFEN = {"roh": (640, 360, 40), "mittel": (960, 540, 96), "fein": (1920, 1080, 110)}


def main():
    arg = dict(zip(sys.argv[1::2], sys.argv[2::2]))
    stufe, morgen = arg.get("--stufe", "roh"), arg.get("--zeit") == "morgen"
    b, h, spp = STUFEN[stufe]
    alle = range(int(FPS * DAUER))
    bilder = [int(x) for x in arg["--bilder"].split(",")] if "--bilder" in arg else list(alle)
    aus = WORK / stufe / ("e1_morgen" if morgen else "e1")
    aus.mkdir(parents=True, exist_ok=True)
    if "--bilder" not in arg:
        bilder = [i for i in bilder if not (aus / f"{i:04d}.png").exists()][:int(arg.get("--hoechstens", 999))]
        if not bilder:
            return
    schnell = stufe == "roh"
    blend.reset()
    if "--himmel" in arg:                                                    # only the sky picture, which needs no GPU
        (himmel_morgen if morgen else himmel_welt)(schnell)
        return
    C.scene.render.fps = FPS
    haus()
    garten(schnell)
    (himmel_morgen if morgen else himmel_welt)(schnell)
    zug(3.2 if morgen else 9.0)
    kamera()
    s = C.scene
    blend.use_gpu(int(arg.get("--proben", spp)))
    if "--cpu" in arg:                                                       # small tests while the GPU belongs to others
        s.cycles.device = "CPU"
        s.render.threads_mode, s.render.threads = "FIXED", int(arg["--cpu"])
    s.render.resolution_x, s.render.resolution_y = b, h
    s.render.resolution_percentage = int(arg.get("--prozent", 100))
    s.render.use_motion_blur = False                                         # slow push-in: nothing moves more than two pixels
    s.cycles.use_adaptive_sampling, s.cycles.adaptive_threshold = True, 0.025
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    s.cycles.max_bounces, s.cycles.transparent_max_bounces, s.cycles.volume_bounces = 4, 10, 0
    s.cycles.sample_clamp_indirect = 4
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = float(arg.get("--licht", 1.1))
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode, s.render.image_settings.color_depth = "RGB", "16"
    for i in bilder:
        t0 = time.time()
        s.frame_set(i)
        s.render.filepath = str(aus / f"{i:04d}.png")
        bpy.ops.render.render(write_still=True)
        print("BILD", i, f"{time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()
