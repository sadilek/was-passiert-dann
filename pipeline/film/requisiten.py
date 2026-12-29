"""
Props that only appear in the film `pur`: suitcase, gloves, open diary, note, door leaf, a figure in a long coat.
  tools/cpu.sh pipeline/.venv/bin/python pipeline/film/requisiten.py [name …]   → pipeline/work/film/requisiten/<name>.glb
  … --bild <name>                                                              → .shots/film/requisit-<name>.png (Cycles)
Sources: Poly Haven (CC0) vintage_suitcase, garden_gloves_01, rough_pine_door, rough_linen; the rest is modelled here.
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib import blend, polyhaven  # noqa: E402
from lib.env_mat import plain, tex  # noqa: E402

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

OUT = blend.ROOT / "pipeline" / "work" / "film" / "requisiten"
C = bpy.context


def model(asset: str, res: str = "2k") -> list:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(polyhaven.model(asset, res)))
    return [o for o in bpy.data.objects if o not in before]


def mesh(name: str, verts, faces, mat=None, uvs=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(v) for v in verts], [], faces)
    if uvs is not None:
        lay = me.uv_layers.new(name="UVMap")
        for loop in me.loops:
            lay.data[loop.index].uv = uvs[loop.vertex_index]
    o = bpy.data.objects.new(name, me)
    C.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    return o


def grid(nu: int, nv: int, f):
    """Surface f(u, v) → point; returns verts, faces, uvs."""
    v = [f(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    uv = [(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    q = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    return v, q, uv


def box(name, lo, hi, mat, bevel=0.0015, uvscale=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    s = [hi[i] - lo[i] for i in range(3)]
    c = [(hi[i] + lo[i]) / 2 for i in range(3)]
    for v in bm.verts:
        v.co = Vector((v.co[i] * s[i] + c[i] for i in range(3)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES")
    uv = bm.loops.layers.uv.new("UVMap")
    k = 1 / (uvscale or 1)
    for f in bm.faces:
        a = max(range(3), key=lambda i: abs(f.normal[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][a]
        for lo_ in f.loops:
            lo_[uv].uv = (lo_.vert.co[i] * k, lo_.vert.co[j] * k)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    C.scene.collection.objects.link(o)
    me.materials.append(mat)
    return o


# ------------------------------------------------------------------------------------------------------------- props

def koffer():
    """
    Suitcase lying flat, 0.52 × 0.41 × 0.18: hinge along X at y = 0, opening at +Y (three: away from the camera, turn it).
    Nodes: boden (standing on z = 0), deckel (origin in the hinge line, turn it about X).
    """
    alle = model("vintage_suitcase")
    obs = {o.name.split("vintage_suitcase_01_")[-1]: o for o in alle if "01_" in o.name}
    for o in alle:
        if o not in obs.values():
            bpy.data.objects.remove(o)
    C.view_layer.update()
    for o in obs.values():
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix()
        o.parent = None
    k = 0.75
    unten = max(v.co.y for v in obs["bottom"].data.vertices) * k
    lage = Matrix.Scale(k, 4) @ Matrix(((1, 0, 0, -0.458), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))

    def fuege(name, was, dz):
        bpy.ops.object.select_all(action="DESELECT")
        for n in was:
            obs[n].select_set(True)
        C.view_layer.objects.active = obs[was[0]]
        bpy.ops.object.join()
        o = C.object
        o.name = o.data.name = name
        o.data.transform(lage)
        o.location = (0, 0, dz)
        return o

    return fuege("boden", ["bottom", "handle"], unten), fuege("deckel", ["top", "clasp"], unten)


def waesche():
    """What lies in the suitcase: a folded blanket, a shirt, a jumper; soft boxes with uneven tops. Blender axes as koffer()."""
    import random
    from mathutils import noise
    stoffe = [tex("rough_linen", size=0.30, tint=(0.62, 0.55, 0.44), name="hemd", px=1024), tex("rough_linen", size=0.22, tint=(0.20, 0.055, 0.04), sat=0.4, name="pullover", px=1024),
              tex("rough_linen", size=0.30, tint=(0.07, 0.11, 0.15), sat=0.4, name="decke", px=1024)]
    rnd = random.Random(4)
    for i, (x0, x1, y0, y1, z0, z1, lagen) in enumerate(((-0.232, 0.012, 0.03, 0.375, 0.02, 0.118, 5), (0.012, 0.232, 0.03, 0.205, 0.02, 0.112, 4), (0.012, 0.232, 0.205, 0.375, 0.02, 0.100, 4))):
        dz = (z1 - z0) / lagen
        for k in range(lagen):
            q = [rnd.uniform(0, 0.007) for _ in range(4)]
            o = box(f"stoff{i}{k}", (x0 + q[0], y0 + q[1], z0 + k * dz), (x1 - q[2], y1 - q[3], z0 + (k + 1.12) * dz), stoffe[i], dz * 0.48, 0.30)
            sub = o.modifiers.new("s", "SUBSURF")
            sub.levels = sub.render_levels = 4
            C.view_layer.objects.active = o
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.ops.object.convert(target="MESH")
            for v in o.data.vertices:
                h = (k + 1) / lagen
                # one common sag for the whole pile, and a fold line across the top
                v.co.z += h * 0.010 * noise.noise(Vector((v.co.x, v.co.y, 0)) * 9 + Vector((i * 9, 0, 0))) + 0.0025 * noise.noise(v.co * 38)
                if k == lagen - 1:
                    v.co.z -= 0.004 * math.exp(-((v.co.x - (x0 + x1) / 2) / 0.006) ** 2)
            bpy.ops.object.shade_smooth()


def handschuhe():
    """Green nylon becomes undyed leather brown; the printed label disappears."""
    import numpy as np
    for o in model("garden_gloves_01"):
        o.name = "handschuhe"
    for img in bpy.data.images:
        if "diff" not in img.name:
            continue
        w, h = img.size
        a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
        lin = a[..., :3] ** 2.2
        lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        gruen = np.clip((lin[..., 1] - lin[..., 0]) / (lum + 0.02) * 1.6, 0, 1)
        hell = np.clip((lum - 0.22) * 8, 0, 1) * (1 - gruen)          # the label
        stoff = np.stack([lum * 1.75, lum * 1.05, lum * 0.52], -1)
        kappe = np.stack([lum * 1.25 + 0.012, lum * 0.95 + 0.007, lum * 0.70 + 0.004], -1)
        m = np.maximum(gruen, hell)[..., None]
        lum2 = np.where(hell > 0.1, 0.13 + lum * 0.1, lum)
        stoff = np.where(hell[..., None] > 0.1, np.stack([lum2 * 1.75, lum2 * 1.05, lum2 * 0.52], -1), stoff)
        lin = kappe * (1 - m) + stoff * m
        a[..., :3] = np.clip(lin, 0, 1) ** (1 / 2.2)
        img.pixels[:] = a.ravel()
        img.update()
        img.pack()


def buch():
    """Open diary, 0.30 × 0.21; pages carry their own 0…1 UVs and are painted by the film (materials seiteL, seiteR)."""
    leder = tex("rough_linen", size=0.35, tint=(0.36, 0.13, 0.08), sat=0.5, gamma=1.1, rough=(0.55, 0.1), name="einband", px=1024)
    schnitt = plain("schnitt", (0.78, 0.70, 0.54), 0.85)
    papier = [plain(f"seite{s}", (0.86, 0.79, 0.64), 0.8) for s in "LR"]
    w, h, t = 0.150, 0.210, 0.013

    def hoch(u, side):
        """Height of the page block over the distance from the spine: steep out of the fold, then falling slowly."""
        dick = t * (1.0 if side > 0 else 0.72)
        return dick * (1 - math.exp(-u * 9)) * (1.12 - 0.30 * u) + 0.0025 * math.sin(u * math.pi) * (1 if side < 0 else 0.6)

    for side, name, mat in ((-1, "seiteL", papier[0]), (1, "seiteR", papier[1])):
        n, m = 40, 24
        wave = lambda u, v: 0.0008 * math.sin(v * 5.1 + side) * u * u  # noqa: E731
        v, f, uv = grid(n, m, lambda u, q: (side * u * w, (q - 0.5) * h, 0.004 + hoch(u, side) + wave(u, q)))
        if side < 0:
            f = [tuple(reversed(x)) for x in f]
            uv = [(1 - a, b) for a, b in uv]
        mesh(name, v, f, mat, uv)
        # edges of the block, slightly stepped like loose pages
        rand = []
        for i in range(n + 1):
            rand.append((side * i / n * w, i / n))
        for sgn in (-1, 1):
            vs, fs = [], []
            for x, u in rand:
                vs += [(x, sgn * h / 2, 0.003), (x, sgn * h / 2, 0.004 + hoch(u, side) + wave(u, 0.5 + sgn / 2))]
            fs = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
            if sgn * side > 0:
                fs = [tuple(reversed(x)) for x in fs]
            mesh(f"schnitt{side}{sgn}", vs, fs, schnitt, [(p[0] * 8, p[2] * 60) for p in vs], smooth=False)
        vs, fs = [], []
        for j in range(m + 1):
            y = (j / m - 0.5) * h
            vs += [(side * w, y, 0.003), (side * w, y, 0.004 + hoch(1, side) + wave(1, j / m))]
        fs = [(2 * j, 2 * j + 2, 2 * j + 3, 2 * j + 1) for j in range(m)]
        if side < 0:
            fs = [tuple(reversed(x)) for x in fs]
        mesh(f"vorn{side}", vs, fs, schnitt, [(p[1] * 8, p[2] * 60) for p in vs], smooth=False)
        box(f"deckel{side}", (min(0, side * (w + 0.006)), -h / 2 - 0.005, 0.0), (max(0, side * (w + 0.006)), h / 2 + 0.005, 0.0035), leder, 0.0012, 0.35)
    # ribbon out of the fold
    band = plain("band", (0.42, 0.05, 0.04), 0.7)
    pts = [(0.002 + 0.006 * math.sin(k * 0.5), -0.09 - 0.012 * k, max(0.0012, 0.006 - 0.0011 * k * k * 0.35)) for k in range(6)]
    v, f = [], []
    for x, y, z in pts:
        v += [(x - 0.004, y, z), (x + 0.004, y, z)]
    f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(pts) - 1)]
    b = mesh("band", v, f, band)
    b.modifiers.new("dick", "SOLIDIFY").thickness = 0.0006
    # pencil across the lower right corner
    gelb, holz, grau, messing = plain("lack", (0.62, 0.33, 0.03), 0.35), plain("bleistiftholz", (0.72, 0.52, 0.32), 0.7), plain("mine", (0.05, 0.05, 0.055), 0.4), plain("zwinge", (0.75, 0.6, 0.3), 0.3, 1.0)
    st = bpy.data.objects.new("stift", None)
    C.scene.collection.objects.link(st)
    for nm, x0, x1, r0, r1, mt in (("s1", 0, 0.12, 0.0036, 0.0036, gelb), ("s2", 0.12, 0.134, 0.0036, 0.0011, holz), ("s3", 0.134, 0.138, 0.0011, 0.0002, grau), ("s4", -0.010, 0, 0.0037, 0.0037, messing)):
        k = 6 if nm == "s1" else 18
        v = [(x, r * math.cos(a), r * math.sin(a)) for x, r in ((x0, r0), (x1, r1)) for a in (2 * math.pi * i / k for i in range(k))]
        f = [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [tuple(range(k - 1, -1, -1)), tuple(range(k, 2 * k))]
        o = mesh(nm, v, [tuple(reversed(x)) for x in f], mt, smooth=False)
        o.parent = st
    st.location = (0.035, -0.072, 0.0205)
    st.rotation_euler = (0, 0.035, 0.42)


def tuer():
    """Door leaf 0.95 × 2.08 m, Blender axes: hinge = origin, leaf towards -X, room side -Y (three: +Z looks out)."""
    holz = tex("rough_pine_door", size=2.0, name="tuerholz", px=2048)
    messing = plain("messing_alt", (0.50, 0.36, 0.17), 0.35, 1.0)
    box("blatt", (-0.95, -0.02, 0.0), (0, 0.02, 2.075), holz, 0.004, 2.0)
    prof = [(0.0, 0), (0.026, 0.002), (0.026, 0.006), (0.010, 0.010), (0.010, 0.035), (0.027, 0.045), (0.030, 0.058), (0.022, 0.070), (0, 0.073)]
    for sgn in (-1, 1):
        n = 28
        v = [(-0.86 + r * math.cos(2 * math.pi * i / n), sgn * (0.02 + a), 1.0 + r * math.sin(2 * math.pi * i / n)) for r, a in prof for i in range(n)]
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(prof) - 1) for i in range(n)]
        if sgn > 0:
            f = [tuple(reversed(x)) for x in f]
        mesh(f"knauf{sgn}", v, f, messing)


def figur(arme=True):
    """A person in a long travelling coat, hair in a bun held by two pencils, seen only as shadow and silhouette. 1.70 m."""
    mantel = plain("mantel", (0.030, 0.024, 0.022), 0.85)
    haar = plain("haar", (0.16, 0.14, 0.125), 0.6)
    haut = plain("haut", (0.42, 0.26, 0.19), 0.6)
    teile = []

    def ellipsoid(c, r, rot=None):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=c)
        o = C.object
        o.scale = r
        if rot:
            o.rotation_euler = rot
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return o

    def lathe(rings, n=72, folds=0.0):
        """rings: (z, half width x, half depth y, offset y)"""
        v = []
        for z, a, b, oy in rings:
            k = max(0.0, (0.95 - z) / 0.75)
            for i in range(n):
                w = 2 * math.pi * i / n
                q = 1 + folds * k * (math.sin(w * 7 + 0.6) * 0.6 + math.sin(w * 11 + 2.0) * 0.4)
                v.append((a * math.cos(w) * q, b * math.sin(w) * q + oy, z))
        m = len(rings)
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(m - 1) for i in range(n)]
        f += [tuple(range(n - 1, -1, -1)), tuple(range((m - 1) * n, m * n))]
        return mesh("lathe", v, f)

    def glied(a, b, ra, rb):
        a, b = Vector(a), Vector(b)
        d = b - a
        v, n, m = [], 20, 10
        q = d.to_track_quat("Z", "Y")
        for k in range(m + 1):
            t = k / m
            r = ra + (rb - ra) * t
            for i in range(n):
                w = 2 * math.pi * i / n
                v.append(a + q @ Vector((r * math.cos(w), r * math.sin(w), d.length * t)))
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(m) for i in range(n)]
        f += [tuple(range(n - 1, -1, -1)), tuple(range(m * n, (m + 1) * n))]
        teile.append(mesh("glied", v, f))
        teile.append(ellipsoid(a, (ra, ra, ra)))
        teile.append(ellipsoid(b, (rb, rb, rb)))

    # coat: hem at the calves, belted waist, soft shoulders, upright collar (front = -Y)
    rings = [(0.36, 0.265, 0.235, 0.02), (0.45, 0.250, 0.22, 0.015), (0.60, 0.222, 0.19, 0.01), (0.80, 0.192, 0.158, 0.0), (0.95, 0.170, 0.138, 0.0), (1.03, 0.148, 0.118, 0.0),
             (1.07, 0.146, 0.116, 0.0), (1.15, 0.162, 0.124, 0.0), (1.27, 0.182, 0.124, 0.0), (1.36, 0.186, 0.108, 0.005), (1.405, 0.150, 0.088, 0.01), (1.435, 0.098, 0.074, 0.01), (1.47, 0.070, 0.070, 0.008), (1.50, 0.076, 0.076, 0.012)]
    teile.append(lathe(rings, folds=0.05))
    # arms: one swings forward, the other carries the suitcase
    if arme:
        glied((-0.180, 0.005, 1.345), (-0.238, -0.045, 1.08), 0.058, 0.047)
        glied((-0.238, -0.045, 1.08), (-0.232, -0.150, 0.86), 0.047, 0.036)
        glied((0.180, 0.005, 1.345), (0.245, 0.015, 1.07), 0.058, 0.046)
        glied((0.245, 0.015, 1.07), (0.262, 0.005, 0.80), 0.046, 0.034)
    else:
        glied((-0.165, 0.005, 1.35), (0.165, 0.005, 1.35), 0.052, 0.052)
    C.view_layer.objects.active = teile[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in teile:
        o.select_set(True)
    bpy.ops.object.join()
    k = C.object
    k.name = "mantel"
    r = k.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", 0.009
    s = k.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, 9
    bpy.ops.object.convert(target="MESH")
    k = C.object
    k.data.materials.clear()
    k.data.materials.append(mantel)
    bpy.ops.object.shade_smooth()

    def stueck(name, obs, mat, voxel=None):
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
        C.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        o = C.object
        o.name = name
        if voxel:
            r_ = o.modifiers.new("r", "REMESH")
            r_.mode, r_.voxel_size = "VOXEL", voxel
            s_ = o.modifiers.new("s", "SMOOTH")
            s_.factor, s_.iterations = 0.5, 4
            bpy.ops.object.convert(target="MESH")
            o = C.object
        o.data.materials.clear()
        o.data.materials.append(mat)
        bpy.ops.object.shade_smooth()
        return o

    # head, neck, hair, bun with two pencils
    teile.clear()
    glied((0, 0.008, 1.46), (0, -0.004, 1.55), 0.052, 0.049)
    stueck("kopf", [*teile, ellipsoid((0, -0.018, 1.600), (0.069, 0.086, 0.100)), ellipsoid((0, -0.040, 1.555), (0.046, 0.055, 0.045)), ellipsoid((0, -0.104, 1.598), (0.010, 0.014, 0.018))], haut, 0.006)
    stueck("haar", [ellipsoid((0, 0.004, 1.622), (0.080, 0.092, 0.092)), ellipsoid((0, 0.052, 1.580), (0.055, 0.050, 0.055)), ellipsoid((0, 0.072, 1.700), (0.050, 0.047, 0.043)), ellipsoid((0.018, 0.085, 1.712), (0.034, 0.032, 0.030))], haar, 0.006)
    teile.clear()
    for a, b in (((-0.085, 0.060, 1.735), (0.075, 0.085, 1.675)), ((0.080, 0.050, 1.745), (-0.070, 0.095, 1.670))):
        glied(a, b, 0.0040, 0.0040)
    stueck("stifte", list(teile), plain("stifte", (0.55, 0.30, 0.04), 0.5))
    # legs in dark stockings, laced boots; origin at the hip so that they can walk
    for s_, nm in ((-1, "beinL"), (1, "beinR")):
        teile.clear()
        glied((s_ * 0.085, 0.01, 0.75), (s_ * 0.080, 0.015, 0.42), 0.072, 0.052)
        glied((s_ * 0.080, 0.015, 0.42), (s_ * 0.078, 0.02, 0.09), 0.050, 0.038)
        o = stueck(nm, [*teile, ellipsoid((s_ * 0.078, -0.035, 0.036), (0.042, 0.115, 0.038)), ellipsoid((s_ * 0.078, 0.02, 0.06), (0.042, 0.050, 0.060))], mantel, 0.008)
        o.data.transform(Matrix.Translation((0, 0, -0.75)))
        o.location = (0, 0, 0.75)
    if not arme:
        return
    # the suitcase hangs from the hand, its broad side towards the leg
    boden, deckel = koffer()
    bpy.ops.object.select_all(action="DESELECT")
    boden.select_set(True)
    deckel.select_set(True)
    C.view_layer.objects.active = boden
    bpy.ops.object.join()
    o = C.object
    o.name = "gepaeck"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # flat (handle at y = 0.42, middle of the thickness z = 0.09) → handle up at the hand, long side in walking direction
    o.data.transform(Matrix.Translation((0.262, 0.0, 0.79)) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation((0, -0.42, -0.09)))


def schatten():
    """
    The same person for the shadow on the table: without suitcase, with arms that move. Nodes per side (R = her right, -X):
    oberarm (0.28 long, origin in the shoulder), unterarm (0.26, elbow), hand (wrist). All of them point down.
    """
    figur(arme=False)
    mat = plain("mantel_arm", (0.030, 0.024, 0.022), 0.85)

    def kette(name, punkte):
        """Round pieces strung on lines: [(from, to, radius from, radius to)]."""
        bm = bmesh.new()
        for a, b, ra, rb in punkte:
            a, b = Vector(a), Vector(b)
            for k in range(13):
                t = k / 12
                m = Matrix.Translation(a.lerp(b, t))
                bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=ra + (rb - ra) * t, matrix=m)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        o = bpy.data.objects.new(name, me)
        C.scene.collection.objects.link(o)
        me.materials.append(mat)
        r = o.modifiers.new("r", "REMESH")
        r.mode, r.voxel_size = "VOXEL", 0.0028 if name.startswith("hand") else 0.006
        s = o.modifiers.new("s", "SMOOTH")
        s.factor, s.iterations = 0.5, 3
        return o

    for x, n in ((-1, "R"), (1, "L")):
        kette(f"oberarm{n}", [((0, 0, 0), (0, 0, -0.28), 0.057, 0.046)]).location = (x * 0.180, 0.005, 1.345)
        kette(f"unterarm{n}", [((0, 0, 0), (0, 0, -0.21), 0.046, 0.043), ((0, 0, -0.20), (0, 0, -0.26), 0.026, 0.024)]).location = (x * 0.180, 0.005, 1.065)
        # thumb towards the body
        finger = [((f, 0, -0.085), (f * 1.35, -0.012, -0.085 - l), 0.0095, 0.0075) for f, l in ((-0.027, 0.066), (-0.009, 0.080), (0.009, 0.076), (0.026, 0.058))]
        kette(f"hand{n}", [((-0.016, 0, 0), (-0.024, 0, -0.080), 0.018, 0.013), ((0.016, 0, 0), (0.022, 0, -0.080), 0.018, 0.013), ((0, 0, 0), (0, 0, -0.080), 0.020, 0.014),
                           ((-x * 0.022, 0, -0.022), (-x * 0.062, -0.012, -0.090), 0.013, 0.009), *finger]).location = (x * 0.180, 0.005, 0.805)


PROPS = {"koffer": koffer, "waesche": waesche, "handschuhe": handschuhe, "buch": buch, "tuer": tuer, "figur": figur, "schatten": schatten}


def export(name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), export_format="GLB", export_yup=True, export_apply=True, export_tangents=True, export_image_format="JPEG", export_image_quality=92)
    print("→", OUT / f"{name}.glb", round((OUT / f"{name}.glb").stat().st_size / 1e6, 1), "MB")


def bild(name: str) -> None:
    """Quick look with Cycles on the CPU."""
    pts = [o.matrix_world @ Vector(c) for o in C.scene.objects if o.type == "MESH" for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    m, r = (lo + hi) / 2, (hi - lo).length / 2
    s = C.scene
    s.render.engine = "CYCLES"
    s.cycles.samples, s.cycles.use_denoising = 48, True
    s.render.resolution_x, s.render.resolution_y = 1280, 480
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.55, 0.62, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("sonne", bpy.data.lights.new("sonne", "SUN"))
    sun.data.energy, sun.data.angle = 3, 0.03
    sun.rotation_euler = (0.9, 0.2, 0.7)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.lens = 50
    files = []
    for i, a in enumerate((-1.2, 0.5)):
        d = Vector((math.sin(a), -math.cos(a), 0.55)).normalized()
        cam.location = m + d * r * 3.3
        cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        s.render.resolution_x = 640
        s.render.filepath = str(blend.ROOT / ".shots" / "film" / f"requisit-{name}-{i}.png")
        bpy.ops.render.render(write_still=True)
        files.append(s.render.filepath)
    print(files)


if __name__ == "__main__":
    args = [x for x in sys.argv[1:] if not x.startswith("--")]
    for n in args or list(PROPS):
        blend.reset()
        from lib import env_mat
        env_mat.reset()
        PROPS[n]()
        C.view_layer.update()
        export(n)
        if "--bild" in sys.argv:
            bild(n)
