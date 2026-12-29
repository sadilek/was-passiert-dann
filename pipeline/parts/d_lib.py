"""
Workbench for the fire/air parts: shapes, procedural materials, one baked texture atlas per part, export, studio preview.

Flow of a part script:  p = Part("kerze") → build objects with materials from this file → p.finish()
finish() unwraps everything that is not marked `keep_uv` with xatlas, bakes the Cycles materials into BaseColor/Normal/ORM
and writes public/models/parts/<name>.glb. `--preview` renders the finished GLB from two angles into .shots/teile-d/.

Blender is Z up, +X forward. glTF (and the game) then sees x = X, y = Z, z = -Y.
"""
import math
import pathlib
import subprocess
import sys
import time

import bpy  # must come first: it brings bmesh and mathutils along
import bmesh
import numpy as np
import xatlas
from mathutils import Matrix, Quaternion, Vector
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib import blend, polyhaven  # noqa: E402

ROOT = blend.ROOT
WORK = ROOT / "pipeline" / "work" / "teile-d"
SHOTS = ROOT / ".shots" / "teile-d"
V = Vector


def srgb(h: str) -> tuple:
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


RED, PETROL, CREAM, MUSTARD = srgb("#8E2A22"), srgb("#1F5A5E"), srgb("#E9DDC4"), srgb("#C9962E")


# ------------------------------------------------------------------------------------------------ geometry

def obj(name: str, bm: bmesh.types.BMesh, mat=None, smooth=True, angle=40) -> bpy.types.Object:
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    if smooth:
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle):
                e.smooth = False
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    return o


def fillet(profile, segs=4):
    """profile: list of (r, z[, fillet radius]). Rounds the marked corners with arcs."""
    out = []
    n = len(profile)
    for i, p in enumerate(profile):
        rad = p[2] if len(p) > 2 else 0
        if rad <= 0 or i in (0, n - 1):
            out.append((p[0], p[1]))
            continue
        a, b, c = V(profile[i - 1][:2]), V(p[:2]), V(profile[i + 1][:2])
        d1, d2 = (a - b).normalized(), (c - b).normalized()
        ang = d1.angle(d2)
        if ang > math.pi - 0.02:
            out.append((p[0], p[1]))
            continue
        t = min(rad / math.tan(ang / 2), (a - b).length * 0.49, (c - b).length * 0.49)
        r = t * math.tan(ang / 2)
        ctr = b + (d1 + d2).normalized() * (r / math.sin(ang / 2))
        s, e = b + d1 * t - ctr, b + d2 * t - ctr
        full = s.angle_signed(e, 0)
        for k in range(segs + 1):
            w = -full * k / segs
            q = V((s.x * math.cos(w) - s.y * math.sin(w), s.x * math.sin(w) + s.y * math.cos(w)))
            out.append(tuple(ctr + q))
    return out


def lathe(name, profile, mat=None, segs=64, fill=4, angle=40, warp=None, arc=1.0):
    """Turns a (r, z[, fillet]) profile around Z. warp(r, z, phi) -> (r, z) allows out-of-round shapes."""
    pts = fillet(profile, fill)
    bm = bmesh.new()
    rings = []
    n = segs if arc >= 1 else segs + 1
    for r, z in pts:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        ring = []
        for i in range(n):
            a = 2 * math.pi * arc * i / segs
            rr, zz = warp(r, z, a) if warp else (r, z)
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), zz)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        m = max(len(a), len(b))
        for i in range(m if arc >= 1 else m - 1):
            j = (i + 1) % m
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = list(dict.fromkeys(q))
            if len(q) > 2:
                bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, mat, angle=angle)


def box(name, size, mat=None, bevel=0.001, segs=2, at=(0, 0, 0), rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=V(size), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, profile=0.5, affect="EDGES")
    o = obj(name, bm, mat, angle=30)
    place(o, at, rot)
    return o


def place(o, at=(0, 0, 0), rot=None):
    m = Matrix.Translation(V(at))
    if rot is not None:
        m = m @ (rot.to_matrix().to_4x4() if hasattr(rot, "to_matrix") else rot)
    o.data.transform(m)
    return o


def rot_to(d, up=(0, 0, 1)) -> Quaternion:
    """Rotation that turns +Z into direction d."""
    return V(up).rotation_difference(V(d))


def catmull(points, n=8):
    """Smooth curve through the points, n samples per span."""
    p = [V(q) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return out


def resample(pts, step):
    d = np.cumsum([0] + [(b - a).length for a, b in zip(pts, pts[1:])])
    n = max(2, round(d[-1] / step) + 1)
    s = np.linspace(0, d[-1], n)
    a = np.array([tuple(p) for p in pts])
    return [V(q) for q in np.stack([np.interp(s, d, a[:, k]) for k in range(3)], 1)], float(d[-1])


def tube(name, pts, r, mat=None, sides=10, caps=True, uv=None, frac=(0.0, 1.0), up=(0, 0, 1)):
    """
    Sweeps a circle along pts. r: radius or function of the share 0…1. uv: (u0, u1, metres per v repeat) for tileable
    textures. UV layer `Bogen` always holds the arc share, scaled into `frac` (used by the burning shader).
    """
    n = len(pts)
    d = np.cumsum([0] + [(b - a).length for a, b in zip(pts, pts[1:])])
    bm = bmesh.new()
    lay = bm.loops.layers.uv.new("UVMap")
    arc = bm.loops.layers.uv.new("Bogen")
    t0 = (pts[1] - pts[0]).normalized()
    nrm = V(up) - t0 * V(up).dot(t0)
    if nrm.length < 1e-3:
        nrm = V((1, 0, 0)) - t0 * t0.x
    nrm.normalize()
    rings, prev = [], t0
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        nrm = (prev.rotation_difference(t) @ nrm).normalized()
        prev = t
        bi = t.cross(nrm)
        rr = r(d[i] / d[-1]) if callable(r) else r
        # the texture seam (k = 0) faces down
        rings.append([bm.verts.new(p - (nrm * math.cos(2 * math.pi * k / sides) + bi * math.sin(2 * math.pi * k / sides)) * rr)
                      for k in range(sides)])
    u0, u1, rep = uv or (0, 1, d[-1])
    f0, f1 = frac
    for i in range(n - 1):
        for k in range(sides):
            j = (k + 1) % sides
            f = bm.faces.new((rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]))
            for lp, (ii, kk) in zip(f.loops, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k))):
                lp[lay].uv = (u0 + (u1 - u0) * kk / sides, d[ii] / rep)
                lp[arc].uv = (f0 + (f1 - f0) * d[ii] / d[-1], 0.5)
    if caps:
        for ring, s in ((rings[0], f0), (rings[-1][::-1], f1)):
            f = bm.faces.new(ring)
            for lp in f.loops:
                lp[lay].uv = ((u0 + u1) / 2, 0)
                lp[arc].uv = (s, 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, mat, angle=50)


def join(name, objs, keep_origin=None):
    """Joins meshes (all have identity transforms) into one object."""
    objs = [o for o in objs if o]
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    o = objs[0]
    o.name = o.data.name = name
    if keep_origin is not None:
        o.data.transform(Matrix.Translation(-V(keep_origin)))
        o.location = keep_origin
    return o


def duplicate(o, m: Matrix):
    c = o.copy()
    c.data = o.data.copy()
    c.data.transform(m)
    bpy.context.scene.collection.objects.link(c)
    return c


def scatter(name, proto, matrices):
    """Many transformed copies of one mesh as a single object; the prototype is removed."""
    bm = bmesh.new()
    for m in matrices:
        k = len(bm.verts)
        bm.from_mesh(proto.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts[k:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    for mt in proto.data.materials:
        me.materials.append(mt)
    bpy.data.objects.remove(proto)
    return o


def boolean(o, cutter, op="DIFFERENCE"):
    if not cutter.data.materials and o.data.materials:
        cutter.data.materials.append(o.data.materials[0])
    m = o.modifiers.new("b", "BOOLEAN")
    m.object, m.operation, m.solver = cutter, op, "EXACT"
    apply(o)
    bpy.data.objects.remove(cutter)
    return o


def apply(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data
    o.data = me
    bpy.data.meshes.remove(old)
    return o


def bevel(o, width, segs=2, angle=30):
    m = o.modifiers.new("f", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit, m.harden_normals = width, segs, "ANGLE", math.radians(angle), True
    m.miter_outer = "MITER_ARC"
    apply(o)
    shade(o, angle=35)
    return o


def shade(o, angle=40):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle))
    bm.to_mesh(o.data)
    bm.free()
    return o


def screw(name, r, mat, h=None, slot=0.3):
    """Slotted round-head screw, base at z = 0."""
    h = h or r * 0.55
    o = lathe(name, [(0, h), (r * 0.55, h * 0.93), (r * 0.9, h * 0.45, r * 0.2), (r, 0)], mat, segs=20, fill=3)
    cut = box("slot", (r * 3, r * 0.26, h), None, 0, at=(0, 0, h * (1.5 - slot * 1.4)))
    boolean(o, cut)
    return shade(o, 35)


def rivet(name, r, mat, segs=8):
    return lathe(name, [(0, r * 0.62), (r * 0.55, r * 0.5), (r * 0.92, r * 0.18), (r, 0)], mat, segs=segs, angle=80)


def at_z(p, normal=(0, 0, 1), spin=0.0) -> Matrix:
    """Matrix that puts something built along +Z at p, pointing along normal."""
    return Matrix.Translation(V(p)) @ rot_to(V(normal).normalized()).to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, "Z")


# ------------------------------------------------------------------------------------------------ materials

class Mat:
    """Small wrapper around a node tree; every method returns an output socket."""

    def __init__(self, name, cls="matt"):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        # `cls` names the export material: all surfaces of one class share a draw call
        self.m["cls"] = cls

    def node(self, t, **kw):
        n = self.nt.nodes.new(t)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def put(self, sock, v):
        if v is None:
            return
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        elif hasattr(sock.default_value, "__len__"):
            v = (v,) * 3 if isinstance(v, (int, float)) else tuple(v)
            sock.default_value = (*v[:3], 1) if len(sock.default_value) == 4 else v[:3]
        else:
            sock.default_value = v

    def coord(self, kind="Object"):
        return self.node("ShaderNodeTexCoord").outputs[kind]

    def mapping(self, vec=None, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0)):
        n = self.node("ShaderNodeMapping")
        self.put(n.inputs["Vector"], vec or self.coord())
        n.inputs["Scale"].default_value, n.inputs["Location"].default_value, n.inputs["Rotation"].default_value = scale, loc, rot
        return n.outputs[0]

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for s, v in zip(n.inputs, (a, b, c)):
            self.put(s, v)
        return n.outputs[0]

    def mul(self, a, b):
        return self.math("MULTIPLY", a, b)

    def add(self, a, b):
        return self.math("ADD", a, b)

    def sub(self, a, b):
        return self.math("SUBTRACT", a, b)

    def max(self, a, b):
        return self.math("MAXIMUM", a, b)

    def inv(self, a):
        return self.math("SUBTRACT", 1.0, a)

    def step(self, x, lo, hi, a=0.0, b=1.0):
        """Smooth step from a to b while x goes from lo to hi."""
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for s, v in zip(n.inputs, (x, lo, hi, a, b)):
            self.put(s, v)
        return n.outputs[0]

    def noise(self, scale, detail=6, rough=0.55, vec=None, stretch=None, dist=0.0):
        n = self.node("ShaderNodeTexNoise")
        self.put(n.inputs["Vector"], self.mapping(vec, scale=stretch) if stretch else (vec or self.coord()))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
        n.inputs["Roughness"].default_value, n.inputs["Distortion"].default_value = rough, dist
        return n.outputs[0]

    def voronoi(self, scale, feature="F1", vec=None, out="Distance"):
        n = self.node("ShaderNodeTexVoronoi", feature=feature)
        self.put(n.inputs["Vector"], vec or self.coord())
        n.inputs["Scale"].default_value = scale
        return n.outputs[out]

    def mix(self, f, a, b, mode="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.put(n.inputs[0], f)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def lerp(self, f, a, b):
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        self.put(n.inputs[0], f)
        self.put(n.inputs[2], a)
        self.put(n.inputs[3], b)
        return n.outputs[0]

    def edge(self, dist=0.0015, lo=0.25, hi=0.6, breakup=0.35, scale=220):
        """1 on worn convex edges, broken up by noise."""
        n = self.node("ShaderNodeAmbientOcclusion", inside=True, samples=16)
        n.inputs["Distance"].default_value = dist
        occ = self.inv(n.outputs["AO"])
        return self.step(self.add(occ, self.mul(self.sub(self.noise(scale, 8, 0.65), 0.5), breakup * 2)), lo, hi)

    def cavity(self, dist=0.004, lo=0.1, hi=0.65):
        """1 deep inside corners and grooves."""
        n = self.node("ShaderNodeAmbientOcclusion", samples=16)
        n.inputs["Distance"].default_value = dist
        return self.step(self.inv(n.outputs["AO"]), lo, hi)

    def image(self, path, vec=None, data=False, out="Color", extension="REPEAT", box=None):
        n = self.node("ShaderNodeTexImage", extension=extension, interpolation="Cubic")
        # the same file may be wanted as colour and as data: two images, or the later setting would win for both
        key = ("d:" if data else "c:") + str(path)[-55:]
        n.image = bpy.data.images.get(key)
        if n.image is None:
            n.image = bpy.data.images.load(str(path), check_existing=False)
            n.image.name = key
            n.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        if box is not None:
            n.projection, n.projection_blend = "BOX", box
        self.put(n.inputs["Vector"], vec or self.coord("UV"))
        return n.outputs[out]

    def bump(self, height, dist=0.0002, strength=1.0, normal=None):
        n = self.node("ShaderNodeBump")
        n.inputs["Strength"].default_value, n.inputs["Distance"].default_value = strength, dist
        self.put(n.inputs["Height"], height)
        if normal:
            self.put(n.inputs["Normal"], normal)
        return n.outputs[0]

    def set(self, color=None, rough=None, metal=None, normal=None, **kw):
        self.put(self.b.inputs["Base Color"], color)
        self.put(self.b.inputs["Roughness"], rough)
        self.put(self.b.inputs["Metallic"], metal)
        self.put(self.b.inputs["Normal"], normal)
        for k, v in kw.items():
            self.put(self.b.inputs[k.replace("_", " ")], v)
        return self.m


def brass(name="messing", polish=0.5, engrave=None, dark=1.0, cls="matt"):
    """Old brass: dark in the corners, bright on the edges, fine scratches and finger marks. polish 0…1."""
    m = Mat(name, cls)
    cloud = m.noise(60, 8, 0.6)
    spots = m.step(m.noise(420, 4, 0.7), 0.62, 0.75)
    cav = m.cavity(0.004, 0.08, 0.6)
    if engrave:
        cav = m.max(cav, engrave[1](m))
    worn = m.edge(0.0012, 0.2, 0.55, 0.25)
    tarnish = m.math("MULTIPLY", m.add(m.step(cloud, 0.32, 0.72, 0.06, 0.95 - 0.6 * polish), m.mul(cav, 1.1 * dark)), 1, clamp=True)
    col = m.mix(tarnish, (0.76, 0.535, 0.225), (0.15, 0.085, 0.034))
    col = m.mix(m.mul(spots, 0.35), col, (0.20, 0.10, 0.035))
    col = m.mix(m.mul(worn, 0.85), col, (0.93, 0.72, 0.36))
    scr = m.noise(900, 3, 0.7, stretch=(1, 1, 0.06))
    prints = m.noise(35, 5, 0.6, dist=1.2)
    r = m.add(m.lerp(polish, 0.42, 0.2), m.mul(m.sub(prints, 0.45), 0.35))
    r = m.math("ADD", m.add(r, m.mul(tarnish, 0.28)), m.mul(m.sub(scr, 0.5), 0.12), clamp=True)
    h = m.add(m.mul(scr, 0.15), m.mul(m.noise(140, 6), 0.5))
    n = m.bump(h, 0.00006)
    if engrave:
        n = m.bump(m.inv(engrave[1](m)), engrave[0], normal=n)
    return m.set(col, r, 1.0, n)


def iron(name="eisen", cls="matt", paint=(0.012, 0.012, 0.013), wear=1.0, cast=1.0):
    """Black lacquered cast iron; edges rubbed down to the metal."""
    m = Mat(name, cls)
    worn = m.mul(m.edge(0.0016, 0.3, 0.6, 0.4), wear)
    dust = m.mul(m.cavity(0.006), 0.5)
    col = m.mix(dust, paint, (0.06, 0.045, 0.03))
    col = m.mix(worn, col, (0.33, 0.31, 0.29))
    rust = m.mul(m.step(m.noise(260, 6, 0.7), 0.55, 0.7), m.step(worn, 0.05, 0.4, 0.35 * wear, 0.0))
    col = m.mix(rust, col, (0.10, 0.032, 0.012))
    r = m.lerp(worn, m.add(0.42, m.mul(m.noise(90, 6), 0.3)), 0.34)
    n = m.bump(m.add(m.mul(m.noise(500, 4, 0.6), 0.6), m.mul(m.noise(110, 3), 0.5)), 0.00022 * cast)
    return m.set(col, m.lerp(rust, r, 0.8), m.mul(worn, 0.95), m.bump(m.inv(worn), 0.00006, normal=n))


def steel(name="stahl", cls="matt", dark=0.0):
    m = Mat(name, cls)
    cav = m.cavity(0.004)
    col = m.mix(m.add(m.mul(cav, 0.7), dark), (0.52, 0.50, 0.47), (0.10, 0.085, 0.07))
    scr = m.noise(700, 4, 0.7, stretch=(1, 0.08, 1))
    return m.set(col, m.add(0.28, m.mul(scr, 0.25)), 1.0, m.bump(scr, 0.00004))


def lacquer(name, color, cls="lack", under=(0.42, 0.40, 0.37), chips=1.0, art=None, rust=0.4, seams=None):
    """
    Coach paint on sheet metal: chipped at edges and seams, bare tin and a little rust in the chips.
    art(m) -> (mask, colour) paints a second layer; seams(m) -> height adds pressed grooves.
    """
    m = Mat(name, cls)
    age = m.noise(45, 6, 0.6)
    big = m.noise(130, 9, 0.68)
    fine = m.noise(520, 6, 0.7)
    n1 = m.node("ShaderNodeAmbientOcclusion", inside=True, samples=24)
    n1.inputs["Distance"].default_value = 0.0016
    occ = m.inv(n1.outputs["AO"])
    chip = m.step(m.add(m.add(m.mul(occ, 0.62), m.mul(big, 0.5)), m.mul(fine, 0.12)), 0.70 - 0.06 * chips, 0.725 - 0.06 * chips)
    base = color
    if art:
        f, c = art(m)
        base = m.mix(f, color, c)
    base = m.mix(m.mul(m.step(age, 0.4, 0.8), 0.25), base, m.mix(1.0, base, (0.62, 0.52, 0.40), "MULTIPLY"))
    base = m.mix(m.mul(m.cavity(0.005), 0.55), base, m.mix(1.0, base, (0.22, 0.17, 0.12), "MULTIPLY"))
    ru = m.mul(m.step(m.noise(300, 5, 0.7), 0.5, 0.68), rust)
    metal = m.mix(ru, under, (0.17, 0.06, 0.02))
    col = m.mix(chip, base, metal)
    prints = m.noise(38, 5, 0.6, dist=1.5)
    r = m.add(0.24, m.mul(prints, 0.24))
    r = m.lerp(chip, r, m.lerp(ru, 0.38, 0.8))
    h = m.add(m.mul(m.inv(chip), 1.0), m.mul(m.noise(24, 2), 0.7))
    n = m.bump(h, 0.00009)
    if seams:
        n = m.bump(seams(m), 0.0006, normal=n)
    return m.set(col, r, m.mul(chip, m.inv(ru)), n)


def wood(name="nussbaum", axis="X", tone=(1, 1, 1), asset="walnut_veneer_02", size=0.5, cls="matt", gloss=0.42, res="2k"):
    """Oiled veneer scan running along the given axis, darker in corners, polished on edges."""
    m = Mat(name, cls)
    t = polyhaven.texture(asset, res, maps=("Diffuse", "nor_gl", "Rough"))
    # the scans have their grain along V, so V has to follow `axis`
    rot = {"X": (0, 0, math.pi / 2), "Y": (0, 0, 0), "Z": (math.pi / 2, 0, 0)}[axis]
    vec = m.mapping(m.coord(), scale=(1 / size,) * 3, rot=rot, loc=(0.37, 0.21, 0.13))
    col = m.image(t["Diffuse"], vec, box=0.15)
    col = m.mix(1.0, col, tone, "MULTIPLY")
    col = m.mix(m.mul(m.cavity(0.006), 0.8), col, m.mix(1.0, col, (0.20, 0.13, 0.08), "MULTIPLY"))
    col = m.mix(m.mul(m.edge(0.0018, 0.3, 0.75, 0.3), 0.35), col, m.mix(1.0, col, (1.7, 1.55, 1.35), "MULTIPLY"))
    g = m.image(t["Rough"], vec, data=True, box=0.15)
    r = m.add(gloss - 0.18, m.add(m.mul(g, 0.3), m.mul(m.noise(40, 5, dist=1.0), 0.15)))
    return m.set(col, r, 0.0, m.bump(m.image(t["Diffuse"], vec, data=True, box=0.15), 0.00016))


# ------------------------------------------------------------------------------------------------ braided cord (tileable)

CORD_REP = 0.02      # metres per texture repeat
CORD_U = (0.0, 0.5)  # left half: braid, right half: red thread wound around the ends
WRAP_U = (0.5, 1.0)


def cord_tiles():
    """Paints the tileable cord texture (height → normal). One tile is 2 cm of cord; the left half is the braid."""
    d = WORK / "schnur"
    f = {k: d / f"{k}.png" for k in ("diff", "nor", "orm")}
    if all(p.exists() and p.stat().st_mtime > pathlib.Path(__file__).stat().st_mtime for p in f.values()):
        return f
    d.mkdir(parents=True, exist_ok=True)
    N = 512
    rng = np.random.default_rng(7)
    from scipy.ndimage import gaussian_filter

    def tile_noise(sx, sy, seed):
        x = np.random.default_rng(seed).normal(size=(N, N))
        x = gaussian_filter(x, (sy, sx), mode="wrap")
        return x / x.std()

    v, u = np.meshgrid((np.arange(N) + 0.5) / N, (np.arange(N) + 0.5) / N, indexing="ij")
    # --- braid: 8 yarns each way, plain weave
    na, nv = 8, 4
    a, b = u * na + v * nv, u * na - v * nv
    pa, pb = a % 1, b % 1
    ia, ib = np.floor(a).astype(int) % na, np.floor(b).astype(int) % na
    prof = lambda p: np.sqrt(np.clip(1 - (2 * p - 1) ** 2 * 0.98, 0, 1))
    over = np.where((np.floor(a) + np.floor(b)) % 2 == 0, 1.0, -1.0)
    # each yarn arcs over the crossing one
    za = prof(pa) * 0.75 + over * 0.38 * np.sin(np.pi * pb)
    zb = prof(pb) * 0.75 - over * 0.38 * np.sin(np.pi * pa)
    top = za > zb
    h = np.maximum(za, zb)
    # fibres run along the yarn, twisted
    fib = np.where(top, np.sin((pa * 5 + pb * 1.4) * 2 * np.pi), np.sin((pb * 5 + pa * 1.4) * 2 * np.pi))
    h = h + 0.09 * fib + 0.05 * tile_noise(1.2, 1.2, 1)
    tracer = np.where(top, np.isin(ia, (0, 4)), False)
    grime = 0.5 + 0.5 * np.tanh(tile_noise(20, 20, 2))
    depth = np.clip((h - 0.35) / 0.9, 0, 1)
    cot = np.array([0.60, 0.44, 0.255])
    col = cot[None, None] * (0.80 + 0.12 * fib[..., None] + 0.10 * tile_noise(2, 2, 3)[..., None])
    red = np.array([0.33, 0.035, 0.022])[None, None] * (0.95 + 0.2 * fib[..., None])
    col = np.where(tracer[..., None], red, col) * (0.86 + 0.14 * grime[..., None])
    col = col * (0.24 + 0.76 * depth[..., None])
    # --- whipping: thread wound around, 20 turns per 2 cm
    t = (v * 20 + u * 1.0) % 1
    hw = prof(t) + 0.10 * np.sin((u * 60 + t * 3) * 2 * np.pi) * 0.6 + 0.05 * tile_noise(1.2, 1.2, 4)
    cw = np.array([0.36, 0.032, 0.02])[None, None] * (0.32 + 0.68 * prof(t)[..., None] ** 0.8) * (1 + 0.12 * tile_noise(6, 1.5, 5)[..., None])
    H = np.where(True, 0, 0).astype(float)
    # squeeze both patterns into one half each
    half = lambda x: x.reshape(N, N // 2, 2, *x.shape[2:]).mean(2)
    height = np.concatenate([half(h) * 1.0, half(hw) * 0.42], 1)
    color = np.concatenate([half(col), half(cw)], 1)
    rough = np.concatenate([half(0.80 + 0.08 * tile_noise(3, 3, 6)), half(0.55 + 0.06 * tile_noise(3, 3, 8))], 1)
    ao = np.concatenate([half(0.35 + 0.65 * depth), half(0.4 + 0.6 * prof(t))], 1)
    # real slopes: half a tile width is the circumference (22 mm), the tile height is 20 mm, relief about 0.5 mm
    relief = 0.00055
    dx = np.concatenate([np.gradient(np.pad(p, ((0, 0), (1, 1)), mode="wrap"), axis=1)[:, 1:-1] for p in (height[:, :N // 2], height[:, N // 2:])], 1)
    dy = np.gradient(np.pad(height, ((1, 1), (0, 0)), mode="wrap"), axis=0)[1:-1]
    gx, gy = dx * relief / (0.022 / (N // 2)), dy * relief / (CORD_REP / N)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    to8 = lambda x: (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)
    enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - 0.055)
    # row 0 of an image is v = 1
    Image.fromarray(to8(enc(np.clip(color, 0, 1)))[::-1]).save(f["diff"])
    Image.fromarray(to8(n * 0.5 + 0.5)[::-1]).save(f["nor"])
    Image.fromarray(to8(np.stack([ao, np.clip(rough, 0, 1), np.zeros_like(ao)], -1))[::-1]).save(f["orm"])
    return f


def cord_material():
    """Export-ready material `schnur`; the game replaces its shader with the burning one (src/render/views/schnur.ts)."""
    m = bpy.data.materials.get("schnur")
    if m:
        return m
    f = cord_tiles()
    m = pbr("schnur", f["diff"], f["nor"], f["orm"])
    m["px"] = 512
    m["ready"] = True
    return m


def cord(name, pts, r=0.0035, step=0.004, wrap=(0.012, 0.0), frac=(0.0, 1.0), sides=10):
    """
    Fuse cord along pts with red whipping of the given lengths at start and end. Arc share 0 = ignition point.
    Red ends mean "lights here" on every part of this family.
    """
    mat = cord_material()
    pts, length = resample(pts, step)
    o = [tube(name, pts, r, mat, sides, uv=(*CORD_U, CORD_REP), frac=frac)]
    cum = np.cumsum([0] + [(b - a).length for a, b in zip(pts, pts[1:])])
    f0, f1 = frac
    for w, end in ((wrap[0], 0), (wrap[1], 1)):
        if w <= 0:
            continue
        s0, s1 = (0.0, w) if end == 0 else (length - w, length)
        a = np.array([tuple(p) for p in pts])
        s = np.linspace(s0, s1, 7)
        q = [V(x) for x in np.stack([np.interp(s, cum, a[:, k]) for k in range(3)], 1)]
        bulge = lambda t: (r + 0.0007) * (1 - 0.22 * (2 * t - 1) ** 8)
        o.append(tube(name + "w", q, bulge, mat, sides, uv=(*WRAP_U, CORD_REP),
                      frac=(f0 + (f1 - f0) * s0 / length, f0 + (f1 - f0) * s1 / length)))
    return join(name, o)


# ------------------------------------------------------------------------------------------------ baking and export

def pbr(name, diff, nor, orm):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]

    def tex(p, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(str(p), check_existing=True)
        n.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        return n.outputs[0]
    nt.links.new(tex(diff, False), b.inputs["Base Color"])
    s = nt.nodes.new("ShaderNodeSeparateColor")
    o = tex(orm, True)
    nt.links.new(o, s.inputs[0])
    nt.links.new(s.outputs[1], b.inputs["Roughness"])
    nt.links.new(s.outputs[2], b.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tex(nor, True), nm.inputs["Color"])
    nt.links.new(nm.outputs[0], b.inputs["Normal"])
    # ambient occlusion: the exporter looks for this group
    g = bpy.data.node_groups.get("glTF Material Output")
    if not g:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = g
    nt.links.new(s.outputs[0], gn.inputs["Occlusion"])
    return m


# glTF properties per material class; everything shares the atlas
CLASSES = {
    "matt": {},
    "lack": {"Coat Weight": 0.6, "Coat Roughness": 0.12},
    "wachs": {"Subsurface Weight": 0.0},
    "papier": {},
}


class Part:
    def __init__(self, name, px=1024, seed=0):
        self.name, self.px, self.t = name, px, time.time()
        blend.reset()
        bpy.context.scene.render.fps = 30
        blend.use_gpu(64)
        WORK.mkdir(parents=True, exist_ok=True)
        self.dir = WORK / name
        self.dir.mkdir(exist_ok=True)

    def log(self, *a):
        print(f"[{self.name} {time.time() - self.t:5.1f}s]", *a, flush=True)

    # -- unwrap
    def unwrap(self, objs, weights):
        atlas = xatlas.Atlas()
        info = []
        for o in objs:
            tri = o.modifiers.new("t", "TRIANGULATE")
            tri.keep_custom_normals = True
            apply(o)
            me = o.data
            n = len(me.polygons)
            co = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", co)
            vi = np.empty(n * 3, np.int32)
            me.loops.foreach_get("vertex_index", vi)
            nr = np.empty(n * 9, np.float32)
            me.corner_normals.foreach_get("vector", nr)
            nr = nr.reshape(-1, 3)
            # split vertices where normals differ, so that charts respect hard edges
            key = np.concatenate([vi[:, None], np.round(nr * 50).astype(np.int32)], 1)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            inv = inv.ravel()
            w = weights.get(o.name, 1.0) * o.get("dichte", 1.0)
            pos = co.reshape(-1, 3)[vi[first]] * w * 100
            atlas.add_mesh(pos, inv.reshape(-1, 3).astype(np.uint32), nr[first])
            info.append((o, inv))
        c = xatlas.ChartOptions()
        c.max_cost, c.normal_seam_weight, c.max_iterations = 4.0, 2.0, 3
        pk = xatlas.PackOptions()
        pk.padding, pk.resolution, pk.bilinear, pk.bruteForce = 5, self.px, True, False
        atlas.generate(chart_options=c, pack_options=pk)
        for i, (o, inv) in enumerate(info):
            vmap, idx, uv = atlas[i]
            # xatlas keeps the triangle order
            me = o.data
            for l in [l.name for l in me.uv_layers if l.name != "Bogen" or not o.get("bogen")]:
                me.uv_layers[l].name = "alt_" + l
            lay = me.uv_layers.new(name="Atlas")
            k = max(atlas.width, atlas.height)
            lay.data.foreach_set("uv", (uv[idx.ravel()] * np.array([atlas.width, atlas.height]) / k).astype(np.float32).ravel())
            me.uv_layers.active = lay
        self.log(f"Atlas {atlas.width}×{atlas.height}, {atlas.chart_count} Inseln, Füllung {atlas.utilization * 100:.0f} %")

    # -- bake
    def _emit(self, mats, pick):
        """Rewires every material to emit one value; returns an undo function."""
        undo = []
        for m in mats:
            nt = m.node_tree
            out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
            b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            old = out.inputs[0].links[0].from_socket
            e = nt.nodes.new("ShaderNodeEmission")
            tmp = [e, *pick(nt, b, e)]
            nt.links.new(e.outputs[0], out.inputs[0])
            undo.append((nt, out, old, tmp))

        def restore():
            for nt, out, old, tmp in undo:
                nt.links.new(old, out.inputs[0])
                for n in tmp:
                    nt.nodes.remove(n)
        return restore

    def bake(self, objs, samples=48):
        copies = []
        for o in objs:
            c = o.copy()
            c.data = o.data.copy()
            c.data.transform(o.matrix_world)
            c.matrix_world = Matrix()
            c.parent = None
            bpy.context.scene.collection.objects.link(c)
            copies.append(c)
        # `Bogen` would become the active layer of some copies otherwise
        big = join("bake", copies)
        big.data.uv_layers.active = big.data.uv_layers["Atlas"]
        hidden = [o for o in bpy.context.scene.objects if o is not big and not o.get("schatten")]
        for o in hidden:
            o.hide_render = True
        s = bpy.context.scene
        s.cycles.use_adaptive_sampling = False
        s.cycles.use_denoising = False
        mats = {sl.material for sl in big.material_slots}
        src = self.px * 2 if self.px <= 1024 else self.px
        out = {}

        def link(nt, b, sock, e):
            i = b.inputs[sock]
            if i.is_linked:
                nt.links.new(i.links[0].from_socket, e)
            else:
                v = i.default_value
                e.default_value = tuple(v) if hasattr(v, "__len__") else (v,) * 3 + (1,) if hasattr(e.default_value, "__len__") else v

        def pick_color(nt, b, e):
            link(nt, b, "Base Color", e.inputs[0])
            return []

        def pick_orm(nt, b, e):
            c = nt.nodes.new("ShaderNodeCombineColor")
            ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
            ao.samples, ao.inputs["Distance"].default_value = 16, 0.03
            nt.links.new(ao.outputs["AO"], c.inputs[0])
            link(nt, b, "Roughness", c.inputs[1])
            link(nt, b, "Metallic", c.inputs[2])
            nt.links.new(c.outputs[0], e.inputs[0])
            return [c, ao]

        for kind, pick, n in (("diff", pick_color, samples), ("orm", pick_orm, samples), ("nor", None, 16)):
            img = bpy.data.images.new("b_" + kind, src, src, float_buffer=True)
            img.colorspace_settings.name = "Non-Color"
            tn = []
            for m in mats:
                t = m.node_tree.nodes.new("ShaderNodeTexImage")
                t.image = img
                m.node_tree.nodes.active = t
                tn.append((m, t))
            undo = self._emit(mats, pick) if pick else None
            for x in bpy.context.selected_objects:
                x.select_set(False)
            big.select_set(True)
            bpy.context.view_layer.objects.active = big
            s.cycles.samples = n
            bpy.ops.object.bake(type="EMIT" if pick else "NORMAL", uv_layer="Atlas", margin=src // 64, margin_type="EXTEND", use_clear=True)
            a = np.empty(src * src * 4, np.float32)
            img.pixels.foreach_get(a)
            a = a.reshape(src, src, 4)[::-1, :, :3]
            if undo:
                undo()
            for m, t in tn:
                m.node_tree.nodes.remove(t)
            bpy.data.images.remove(img)
            k = src // self.px
            if k > 1:
                a = a.reshape(self.px, k, self.px, k, 3).mean((1, 3))
            if kind == "nor":
                v = a * 2 - 1
                v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
                a = v * 0.5 + 0.5
            if kind == "diff":
                a = np.clip(a, 0, 1)
                a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-8) ** (1 / 2.4) - 0.055)
            out[kind] = self.dir / f"{kind}.png"
            Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out[kind])
        for o in hidden:
            o.hide_render = False
        bpy.data.objects.remove(big)
        self.log("gebacken")
        return out

    # -- all together
    def finish(self, weights=None, classes=None, samples=48, tune=None, nodes=None, pose=None, simplify=None):
        """
        Bakes and exports. Materials with m['ready'] are exported as they are. tune(name, material) adjusts classes.
        nodes: names of the meshes that must stay separate; everything else is joined into one static mesh.
        pose: called before the preview renders, to put movable nodes in place.
        simplify: drop triangles while the surface moves by less than this share of the part's size (0.0001 = 0.05 mm at 50 cm).
                  Not for polished metal: long triangles show up as streaks in its reflections.
        """
        classes = {**CLASSES, **(classes or {})}
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.get("schatten")]
        todo = [o for o in meshes if any(not m.get("ready") for m in o.data.materials)]
        if todo:
            self.unwrap(todo, weights or {})
            f = self.bake(todo, samples)
            made = {}
            for o in todo:
                for i, m in enumerate(o.data.materials):
                    if m.get("ready"):
                        continue
                    cls = m["cls"]
                    if cls not in made:
                        made[cls] = pbr(cls, f["diff"], f["nor"], f["orm"])
                        made[cls]["px"] = self.px
                        b = made[cls].node_tree.nodes["Principled BSDF"]
                        for k, v in classes.get(cls, {}).items():
                            b.inputs[k].default_value = v
                        if tune:
                            tune(cls, made[cls])
                    o.data.materials[i] = made[cls]
                # merge slots that now share a material
                merge_slots(o.data)
                for l in [l.name for l in o.data.uv_layers if l.name.startswith("alt_")]:
                    o.data.uv_layers.remove(o.data.uv_layers[l])
        if nodes is not None:
            rest = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.get("schatten") and o.name not in nodes]
            for o in rest:
                o.data.transform(o.matrix_world)
                o.matrix_world = Matrix()
                if all(m.get("ready") for m in o.data.materials) and not o.get("bogen"):
                    for l in [l.name for l in o.data.uv_layers]:
                        o.data.uv_layers.remove(o.data.uv_layers[l])
            rest.sort(key=lambda o: "Atlas" not in o.data.uv_layers)
            if rest:
                merge_slots(join(self.name + "_fest", rest).data)
        raw = self.dir / f"{self.name}.glb"
        dst = blend.PUBLIC / "models" / "parts" / f"{self.name}.glb"
        dst.parent.mkdir(parents=True, exist_ok=True)
        for o in list(bpy.context.scene.objects):
            if o.get("schatten"):
                bpy.data.objects.remove(o)
        bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_yup=True, export_apply=True, export_tangents=False, export_extras=True)
        r = subprocess.run(["node", "pipeline/parts/d_export.mjs", str(raw), str(dst), *([str(simplify)] if simplify else [])], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stderr)
        self.log(r.stdout.strip())
        if "--preview" in sys.argv:
            preview(self.name, raw, pre=pose)
        return dst


def merge_slots(me):
    names = [m.name for m in me.materials]
    uniq = list(dict.fromkeys(names))
    if len(uniq) == len(names):
        return
    idx = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", idx)
    remap = np.array([uniq.index(n) for n in names])
    mats = [bpy.data.materials[n] for n in uniq]
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", remap[idx])
    me.update()


# ------------------------------------------------------------------------------------------------ studio

VIEWS = {"vorn": (-52, 22), "hinten": (128, 34)}


def preview(name, glb, views=None, size=900, samples=96, pre=None, zoom=1.0):
    """Renders a GLB on a wooden table in studio light."""
    blend.reset()
    blend.use_gpu(samples)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    s = bpy.context.scene
    if pre:
        pre()
    pts = [o.matrix_world @ V(c) for o in s.objects if o.type == "MESH" for c in o.bound_box]
    lo = V(min(p[i] for p in pts) for i in range(3))
    hi = V(max(p[i] for p in pts) for i in range(3))
    ctr, rad = (lo + hi) / 2, (hi - lo).length / 2
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    env = w.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(polyhaven.hdri("photo_studio_loft_hall", "2k")))
    w.node_tree.links.new(env.outputs[0], w.node_tree.nodes["Background"].inputs[0])
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    sun = bpy.data.objects.new("key", bpy.data.lights.new("key", "AREA"))
    sun.data.energy, sun.data.size = 26 * rad * rad * 10, rad * 1.6
    s.collection.objects.link(sun)
    sun.location = ctr + V((-1.2, -1.6, 2.2)).normalized() * rad * 5
    sun.rotation_euler = (ctr - sun.location).to_track_quat("-Z", "Y").to_euler()
    t = polyhaven.texture("wood_table_worn", "2k")
    m = Mat("tisch")
    vec = m.mapping(m.coord(), scale=(1 / 1.2,) * 3)
    m.set(m.image(t["Diffuse"], vec), m.image(t["Rough"], vec, data=True), 0.0)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, size=3)
    obj("tisch", bm, m.m)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.lens = 70
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 11
    cam.data.clip_start = 0.01
    s.render.resolution_x = s.render.resolution_y = size
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    SHOTS.mkdir(parents=True, exist_ok=True)
    out = []
    for k, (az, el) in (views or VIEWS).items():
        a, e = math.radians(az), math.radians(el)
        d = rad / math.sin(math.radians(14.4)) / zoom
        cam.location = ctr + V((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * d
        cam.rotation_euler = (ctr - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.dof.focus_distance = d - rad * 0.4
        s.render.filepath = str(SHOTS / f"{name}_{k}.png")
        bpy.ops.render.render(write_still=True)
        out.append(s.render.filepath)
    print("Vorschau:", *out, flush=True)
    return out


# ------------------------------------------------------------------------------------------------ drawing

FONTS = ROOT / "src" / "ui" / "fonts"


def font(name, size):
    """Game fonts (OFL): federo, la-belle-aurore, alegreya-sans-400/500/700/400i."""
    from PIL import ImageFont
    return ImageFont.truetype(str(FONTS / f"{name}.woff2"), size)


def vertex_colors(o, fn, name="Farbe"):
    """Per-corner colours from fn(vertex position, vertex index) → linear rgb."""
    me = o.data
    a = me.color_attributes.new(name, "BYTE_COLOR", "CORNER")
    cache = {}
    buf = np.empty((len(me.loops), 4), np.float32)
    for i, l in enumerate(me.loops):
        k = l.vertex_index
        if k not in cache:
            cache[k] = (*fn(me.vertices[k].co, k), 1.0)
        buf[i] = cache[k]
    a.data.foreach_set("color", buf.ravel())
    return o


def vc_material(name, rough=0.6, metal=0.0, double=False, **kw):
    """Material without textures that shows the vertex colours `Farbe`; exported as it is."""
    m = Mat(name)
    n = m.node("ShaderNodeVertexColor", layer_name="Farbe")
    m.set(n.outputs[0], rough, metal, **kw)
    m.m["ready"] = True
    m.m.use_backface_culling = not double
    return m.m


# ------------------------------------------------------------------------------------------------ more shapes

def slab(name, pts, y0, y1, mat, bev=0.001, segs=2, angle=30):
    """Polygon in the XZ plane, extruded from y0 to y1, edges rounded."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in pts]
    b = [bm.verts.new((x, y1, z)) for x, z in pts]
    n = len(pts)
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[j], a[i], b[i], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = obj(name, bm, mat, angle=angle)
    return bevel(o, bev, segs, angle) if bev else o


def round_poly(pts, r, segs=5):
    """Rounds the corners of a closed 2D polygon. r: radius or list of radii."""
    n = len(pts)
    out = []
    for i in range(n):
        rad = r[i] if hasattr(r, "__len__") else r
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        if rad <= 0:
            out.append(tuple(b))
        else:
            q = fillet([(*a,), (*b, rad), (*c,)], segs)
            out += q[1:-1]
    return out


def cyl(name, r, h, mat, at=(0, 0, 0), axis=(0, 0, 1), segs=32, fil=None):
    """Cylinder from `at` along axis with rounded rims."""
    f = min(r, h) * 0.18 if fil is None else fil
    o = lathe(name, [(0, 0), (r, 0, f), (r, h, f), (0, h)], mat, segs=segs, fill=3)
    o.data.transform(at_z(at, axis))
    return o


def coords(m, origin=None):
    """x, y, z sockets of the coordinates. Baking happens in world space, so pass the object's location as origin."""
    s = m.node("ShaderNodeSeparateXYZ")
    m.put(s.inputs[0], m.mapping(m.coord(), loc=tuple(-c for c in origin)) if origin else m.coord())
    return s.outputs[0], s.outputs[1], s.outputs[2]


def plane_image(m, path, u, v, extension="CLIP", data=True):
    c = m.node("ShaderNodeCombineXYZ")
    m.put(c.inputs[0], u)
    m.put(c.inputs[1], v)
    return m.image(path, c.outputs[0], data=data, extension=extension)


def lettering(path, text, face="federo", size=200, pad=24, stroke=0, blur=0.8, tracking=0):
    """White lettering on black; returns (path, aspect ratio)."""
    from PIL import ImageDraw, ImageFilter
    f = font(face, size)
    probe = ImageDraw.Draw(Image.new("L", (8, 8)))
    w = sum(probe.textlength(c, font=f) + tracking for c in text) - tracking
    a, d = f.getmetrics()
    im = Image.new("L", (int(w) + 2 * pad, a + d + 2 * pad), 0)
    dr = ImageDraw.Draw(im)
    x = pad
    for c in text:
        dr.text((x, pad), c, fill=255, font=f, stroke_width=stroke)
        x += dr.textlength(c, font=f) + tracking
    bb = im.getbbox()
    im = im.crop((bb[0] - pad // 2, bb[1] - pad // 2, bb[2] + pad // 2, bb[3] + pad // 2)).filter(ImageFilter.GaussianBlur(blur))
    im.save(path)
    return path, im.width / im.height
