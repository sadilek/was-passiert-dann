"""
Room builder: builds a world from a script, previews it through the game camera, bakes and exports it.
See docs/ENV-HOWTO.md. All coordinates are GAME coordinates (metres, x right, y up, z towards the default camera), yaw in
degrees around +Y (+X turns towards -Z). Conversion to Blender (z up) happens only in here.
"""
import argparse
import json
import logging
import math
import pathlib
import random
import sys
import time

import bpy  # must come before bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from . import blend, env_mat, polyhaven

ROOT = blend.ROOT
WORK = ROOT / "pipeline" / "work" / "envs"
SHOTS = ROOT / ".shots" / "raeume"
AX = {"x": 0, "y": 1, "z": 2}
# game -> blender: (x, y, z) -> (x, -z, y)
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
B2G = G2B.inverted()


def B(p) -> Vector:
    return Vector((p[0], -p[2], p[1]))


def G(p) -> Vector:
    return Vector((p[0], p[2], -p[1]))


def rot(yaw=0.0, pitch=0.0, roll=0.0) -> Matrix:
    """Game-space rotation: first roll about X, then pitch about Z, then yaw about Y (degrees)."""
    r = math.radians
    return (Matrix.Rotation(r(yaw), 4, "Y") @ Matrix.Rotation(r(pitch), 4, "Z") @ Matrix.Rotation(r(roll), 4, "X"))


def log(*a):
    print(f"[env {time.strftime('%H:%M:%S')}]", *a, flush=True)


class Room:
    """
    One world. Every object belongs to a lightmap group `lm` (a key of `lightmaps`), or None (lit by the panorama only),
    or 'floor:<unique surface>' style proxies, see `lm` in docs/ENV-HOWTO.md.
    """

    def __init__(self, world: str, seed: int = 1):
        blend.reset()
        env_mat.reset()
        self.world = world
        self.work = WORK / world
        self.out = blend.PUBLIC / "envs" / world
        self.work.mkdir(parents=True, exist_ok=True)
        self.rng = random.Random(seed)
        self.scene = bpy.context.scene
        self.col = self.scene.collection
        self.lib: dict = {}
        self.uniques: dict = {}
        self.sun_obj = None
        self.cfg: dict = {
            "format": "exr", "exposure": 1.0, "lights": [], "panorama": "pano.hdr", "panoramaPosition": [0, 0.35, 0],
        }
        self.lightmaps: dict = {}
        self.credits: dict = {}
        self.atlases = 2
        self.atlas_px = 4096
        w = bpy.data.worlds.new("World")
        w.use_nodes = True
        self.scene.world = w

    # ---------------------------------------------------------------- geometry

    def _obj(self, name, me, lm, **props):
        o = bpy.data.objects.new(name, me)
        self.col.objects.link(o)
        o["lm"] = lm or ""
        for k, v in props.items():
            o[k] = v
        return o

    def mesh(self, name, verts, faces, mat, uvs=None, lm="arch", smooth=False, at=(0, 0, 0), yaw=0, pitch=0, roll=0, sharp=40, **props):
        """Raw mesh from game-space vertices. uvs: one (u, v) per face corner, in texture repetitions."""
        me = bpy.data.meshes.new(name)
        m = Matrix.Translation(Vector(at)) @ rot(yaw, pitch, roll)
        me.from_pydata([B(m @ Vector(v)) for v in verts], [], faces)
        uv = me.uv_layers.new(name="UVMap")
        if uvs is not None:
            uv.data.foreach_set("uv", np.asarray(uvs, np.float32).ravel())
        me.materials.append(mat)
        if smooth:
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
            me.set_sharp_from_angle(angle=math.radians(sharp))
        me.validate()
        return self._obj(name, me, lm, **props)

    def box(self, name, lo, hi, mat, grain="x", bevel=0.003, lm="arch", yaw=0, pitch=0, roll=0, pivot=None, uv=None, segments=2,
            wobble=0.0, tint=None):
        """
        Bevelled board/beam between two corners. `grain` = axis along which the wood runs. UVs are metre-true with a random
        offset per board, so no two boards show the same grain. `wobble` (metres) makes old boards slightly uneven.
        Rotation is around `pivot` (default: centre).
        """
        lo, hi = Vector(map(min, lo, hi)), Vector(map(max, lo, hi))
        c, s = (lo + hi) / 2, hi - lo
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * s.x, v.co.y * s.y, v.co.z * s.z))
        g = AX[grain]
        if wobble:
            n = max(2, int(s[g] / 0.25))
            edges = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[g]) > 1e-6]
            bmesh.ops.subdivide_edges(bm, edges=edges, cuts=n, use_grid_fill=True)
            ph = [self.rng.uniform(0, 6.28) for _ in range(4)]
            for v in bm.verts:
                t = v.co[g]
                for i, a in enumerate(x for x in range(3) if x != g):
                    v.co[a] += wobble * (math.sin(t * 2.1 + ph[i]) + 0.4 * math.sin(t * 7.3 + ph[i + 2]))
        b = min(bevel, min(s) * 0.3)
        if b > 0:
            es = [e for e in bm.edges if e.calc_face_angle(0) > 0.6]
            bmesh.ops.bevel(bm, geom=es, offset=b, segments=segments, profile=0.6, affect="EDGES", clamp_overlap=True)
        size = mat.get("size", 1.0)
        off = uv or (self.rng.random(), self.rng.random())
        lay = bm.loops.layers.uv.new("UVMap")
        gu = mat.get("grain", "u") == "u"
        bm.normal_update()
        for f in bm.faces:
            n = max(range(3), key=lambda i: abs(f.normal[i]))
            ax = [i for i in range(3) if i != n]
            a, d = (g, next(i for i in ax if i != g)) if n != g else ax
            for lp in f.loops:
                u, v = lp.vert.co[a] / size + off[0], (lp.vert.co[d] + (0.37 * n)) / size + off[1]
                lp[lay].uv = (u, v) if gu else (v, u)
        piv = Vector(pivot) if pivot else c
        m = Matrix.Translation(piv) @ rot(yaw, pitch, roll) @ Matrix.Translation(c - piv)
        me = bpy.data.meshes.new(name)
        for f in bm.faces:
            f.smooth = True
        bm.transform(G2B @ m)
        bm.to_mesh(me)
        bm.free()
        me.set_sharp_from_angle(angle=math.radians(50))
        me.materials.append(mat)
        return self._obj(name, me, lm)

    def lathe(self, name, profile, mat, at=(0, 0, 0), yaw=0, pitch=0, roll=0, n=32, lm="props", **props):
        """Turned object: profile = [(radius, y), …] from bottom to top."""
        size = mat.get("size", 1.0)
        vs, fs, uvs = [], [], []
        run = [0.0]
        for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
            run.append(run[-1] + math.hypot(r1 - r0, y1 - y0))
        rmax = max(r for r, _ in profile)
        for i in range(n):
            a = 2 * math.pi * i / n
            vs += [(r * math.cos(a), y, r * math.sin(a)) for r, y in profile]
        k = len(profile)
        for i in range(n):
            j = (i + 1) % n
            for q in range(k - 1):
                idx = (i * k + q, i * k + q + 1, j * k + q + 1, j * k + q)
                us = (i / n, i / n, (i + 1) / n, (i + 1) / n)
                rs = (run[q], run[q + 1], run[q + 1], run[q])
                keep = [x for x in range(4) if not (profile[(q, q + 1, q + 1, q)[x]][0] < 1e-6 and x >= 2)]
                fs.append([idx[x] for x in keep])
                uvs += [(us[x] * max(1, round(2 * math.pi * rmax / size)), rs[x] / size) for x in keep]
        o = self.mesh(name, vs, fs, mat, uvs, lm, True, at, yaw, pitch, roll, **props)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.to_mesh(o.data)
        bm.free()
        return o

    def tube(self, name, points, radius, mat, lm="props", n=8, smooth_path=True, caps=True, **props):
        """Pipe, cable, rope or wire along game-space points (Catmull-Rom smoothed)."""
        p = [Vector(q) for q in points]
        if smooth_path and len(p) > 2:
            q, e = [], [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
            for i in range(1, len(e) - 2):
                for t in (0, 0.25, 0.5, 0.75):
                    a, b, c, d = e[i - 1:i + 3]
                    q.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
            p = [*q, p[-1]]
        size = mat.get("size", 1.0)
        vs, fs, uvs = [], [], []
        up, run = None, 0.0
        for i, c in enumerate(p):
            t = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
            up = (up - t * up.dot(t)).normalized() if up else t.orthogonal().normalized()
            s = t.cross(up)
            r = radius(i / (len(p) - 1)) if callable(radius) else radius
            vs += [c + (up * math.cos(6.28318 * k / n) + s * math.sin(6.28318 * k / n)) * r for k in range(n)]
            if i:
                step = (c - p[i - 1]).length
                for k in range(n):
                    j = (k + 1) % n
                    fs.append((n * i + k, n * i + j, n * (i - 1) + j, n * (i - 1) + k))
                    u0, u1 = k / n, (k + 1) / n
                    uvs += [((run + step) / size, u0), ((run + step) / size, u1), (run / size, u1), (run / size, u0)]
                run += step
        if caps:
            for ring, order in ((0, range(n)), (len(p) - 1, range(n - 1, -1, -1))):
                fs.append([ring * n + k for k in order])
                uvs += [(0.5 + 0.01 * math.cos(k), 0.5 + 0.01 * math.sin(k)) for k in range(n)]
        o = self.mesh(name, vs, fs, mat, uvs, lm, True, sharp=60, **props)
        o.data.flip_normals() if self._inside_out(o.data) else None
        return o

    @staticmethod
    def _inside_out(me) -> bool:
        v = 0.0
        for f in me.polygons:
            a = me.vertices[f.vertices[0]].co
            for i in range(1, len(f.vertices) - 1):
                v += a.dot(me.vertices[f.vertices[i]].co.cross(me.vertices[f.vertices[i + 1]].co))
        return v < 0

    def unique(self, name, origin, u, v, w, h, mat, holes=(), px=2048, lm="arch", dens=1.0, cell=None):
        """
        Flat surface with its own baked textures (wall, floor, table top): origin = corner, u/v = in-plane axes (game space),
        w × h metres, holes = [(u0, v0, u1, v1)]. Faces u × v. `mat` may be a Layers material, it is baked to `px` along the
        longer side. Texture coordinates: 'Metres' for the layers, 'UVMap' (0…1) for the result.
        """
        o, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
        us = sorted({0, w, *(x for q in holes for x in (q[0], q[2]))})
        vs = sorted({0, h, *(x for q in holes for x in (q[1], q[3]))})
        verts, faces, m, uv = [], [], [], []
        idx = {}

        def vert(a, b):
            if (a, b) not in idx:
                idx[(a, b)] = len(verts)
                verts.append(o + u * a + v * b)
            return idx[(a, b)]
        for a0, a1 in zip(us, us[1:]):
            for b0, b1 in zip(vs, vs[1:]):
                cx, cy = (a0 + a1) / 2, (b0 + b1) / 2
                if any(q[0] < cx < q[2] and q[1] < cy < q[3] for q in holes):
                    continue
                c = [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
                faces.append([vert(*p) for p in c])
                m += c
                uv += [(p[0] / w, p[1] / h) for p in c]
        ob = self.mesh(name, verts, faces, mat, uv, lm, dens=dens)
        met = ob.data.uv_layers.new(name="Metres")
        met.data.foreach_set("uv", np.asarray(m, np.float32).ravel())
        s = px / max(w, h)
        self.uniques[name] = {"obj": ob, "px": (round(w * s / 4) * 4, round(h * s / 4) * 4), "origin": o, "u": u, "v": v, "w": w, "h": h}
        return ob

    def gear(self, name, r, teeth, mat, at=(0, 0, 0), thick=0.008, yaw=0, pitch=0, roll=0, spokes=5, hub=0.22, phase=0.0, lm="props"):
        """Gear wheel with spokes, axis along +Z at yaw 0. r = pitch radius; meshing gears share r / teeth."""
        add = 0.9 * r / teeth * 2
        out = []
        for i in range(teeth):
            for k, rr in ((0.0, r - add * 1.15), (0.20, r - add * 1.1), (0.33, r + add * 0.9), (0.57, r + add * 0.9), (0.70, r - add * 1.1)):
                w = 2 * math.pi * (i + k + phase) / teeth
                out.append((rr, w))
        n = len(out)
        rim, h, bore = r - add * 1.15 - r * 0.13, r * hub, r * 0.07
        parts = []

        def ring(a, b, t):                                     # a, b: lists of (radius, angle), extruded ±t
            m = len(a)
            vs = [(q[0] * math.cos(q[1]), q[0] * math.sin(q[1]), z) for z in (t, -t) for q in (*a, *b)]
            fs = []
            for i in range(m):
                j = (i + 1) % m
                fs += [(i, j, m + j, m + i), (2 * m + j, 2 * m + i, 3 * m + i, 3 * m + j), (i, 2 * m + i, 2 * m + j, j), (m + j, 3 * m + j, 3 * m + i, m + i)]
            return vs, [f[::-1] for f in fs]
        t = thick / 2
        parts.append(ring(out, [(rim, w) for _, w in out], t))
        cs = [2 * math.pi * i / 32 for i in range(32)]
        parts.append(ring([(h, w) for w in cs], [(bore, w) for w in cs], t * 1.8))
        for i in range(spokes):
            w = 2 * math.pi * (i + 0.5) / spokes
            c, s = math.cos(w), math.sin(w)
            b0, b1 = r * 0.075, r * 0.05
            q = [(h * 0.97, -b0), (rim * 1.01, -b1), (rim * 1.01, b1), (h * 0.97, b0)]
            vs = [(x * c - y * s, x * s + y * c, z) for z in (t * 0.7, -t * 0.7) for x, y in q]
            parts.append((vs, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3)]))
        vs, fs = [], []
        for v, f in parts:
            fs += [tuple(i + len(vs) for i in q) for q in f]
            vs += v
        size = mat.get("size", 1.0)
        uvs = [(vs[i][0] / size, vs[i][1] / size + vs[i][2] * 3) for f in fs for i in f]
        return self.mesh(name, vs, fs, mat, uvs, lm, True, at, yaw, pitch, roll, sharp=30)

    def levels(self, o, x=None, z=None, min_gap=0.05) -> list[float]:
        """Heights of the shelf boards of a placed model above (x, z) (default: centre), bottom to top."""
        b = o["box"]
        x, z = (b[0] + b[3]) / 2 if x is None else x, (b[2] + b[5]) / 2 if z is None else z
        a = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", a)
        m = o.matrix_world
        tree = BVHTree.FromPolygons([m @ Vector(v) for v in a.reshape(-1, 3)], [tuple(f.vertices) for f in o.data.polygons])
        out, y = [], b[4] + 0.1
        while True:
            hit, n, _, _ = tree.ray_cast(B((x, y, z)), Vector((0, 0, -1)))
            if hit is None:
                break
            if n.z > 0.7 and (not out or out[-1] - hit.z > min_gap):
                out.append(hit.z)
            y = hit.z - 0.002
        return out[::-1]

    def image_plane(self, name, path, center, width, normal_yaw=0.0, pitch=0.0, roll=0.0, rough=0.85, lm="props", curl=0.0, seg=8,
                    height=None, emission=0.0, tilt=0.0, bild=None):
        """
        Paper, poster, plan: image in true aspect ratio, facing +Z at yaw 0. `curl` (m) lifts the corners off the wall.
        bild = id of a picture that the game may swap (docs/VARIANTEN.md): own mesh and texture, extras.bild in the GLB.
        """
        from PIL import Image
        iw, ih = Image.open(path).size
        h = height or width * ih / iw
        mat = env_mat.plain(f"bild_{pathlib.Path(path).stem}" + (f"_{bild}" if bild else ""), (1, 1, 1) if not emission else (0, 0, 0), rough, image_path=path)
        if emission:
            nt = mat.node_tree
            b = nt.nodes["Principled BSDF"]
            t = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
            for lk in list(nt.links):
                if lk.to_socket.name == "Base Color":
                    nt.links.remove(lk)
            nt.links.new(t.outputs[0], b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = emission
        if bild:
            mat["bild"] = bild
            mat["px"] = 2048
        vs, fs, uvs = [], [], []
        for j in range(seg + 1):
            for i in range(seg + 1):
                x, y = i / seg * 2 - 1, j / seg * 2 - 1
                z = curl * (abs(x * y) ** 2.2 * 1.2 + 0.35 * abs(y) ** 3 + 0.10 * math.sin(3 * x + 2 * y))
                vs.append((x * width / 2, y * h / 2, z))
        for j in range(seg):
            for i in range(seg):
                a = j * (seg + 1) + i
                fs.append((a, a + 1, a + seg + 2, a + seg + 1))
                uvs += [(i / seg, j / seg), ((i + 1) / seg, j / seg), ((i + 1) / seg, (j + 1) / seg), (i / seg, (j + 1) / seg)]
        # local space: x right, y up, z normal; `tilt` turns it in its own plane, `roll` tips it (−90 = lying face up)
        m = Matrix.Rotation(math.radians(tilt), 4, "Z")
        return self.mesh(name, [m @ Vector(v) for v in vs], fs, mat, uvs, lm, True, center, normal_yaw, pitch, roll, sharp=180)

    # ------------------------------------------------------------------ props

    def _load(self, asset, res):
        key = (asset, res)
        if key in self.lib:
            return self.lib[key]
        path = polyhaven.model(asset, res)
        before = set(bpy.data.objects)
        mats = set(bpy.data.materials)
        logging.disable(logging.WARNING)
        bpy.ops.import_scene.gltf(filepath=str(path))
        logging.disable(logging.NOTSET)
        new = [o for o in bpy.data.objects if o not in before]
        helper = {o for c in bpy.data.collections if "not_exported" in c.name for o in c.objects}    # bone shapes
        bpy.context.view_layer.update()
        parts = []
        for o in sorted((o for o in new if o.type == "MESH" and o not in helper), key=lambda o: o.name):
            me = o.data.copy()
            me.transform(B2G @ o.matrix_world)      # library meshes live in game space
            if o.matrix_world.determinant() < 0:
                me.flip_normals()
            parts.append((o.name, me))
        for o in new:
            bpy.data.objects.remove(o)
        for i, m in enumerate([m for m in bpy.data.materials if m not in mats]):
            self._fix_glass(m)
            m.name = f"{asset}.{i}"
            m["asset"] = asset
        self.lib[key] = parts
        self.credits.setdefault(asset, "Modell")
        return parts

    @staticmethod
    def _fix_glass(m):
        """Transmission would cost a full extra pass in three.js; thin alpha glass looks the same for props."""
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.use_nodes else None
        if not b:
            return
        t = b.inputs["Transmission Weight"]
        if t.is_linked and "glass" not in m.name.lower():        # mixed material with a mask: treat as solid
            for lk in list(t.links):
                m.node_tree.links.remove(lk)
            t.default_value = 0
        if t.default_value > 0.3 or t.is_linked:
            for lk in list(t.links):
                m.node_tree.links.remove(lk)
            t.default_value = 0
            a = b.inputs["Alpha"]
            for lk in list(a.links):
                m.node_tree.links.remove(lk)
            a.default_value = 0.18
            m.surface_render_method = "BLENDED"

    @staticmethod
    def _bbox(me):
        a = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", a)
        a = a.reshape(-1, 3)
        return a.min(0), a.max(0)

    def _model(self, asset, res, pick, tris, turn):
        key = (asset, res, str(pick), tris, turn)
        if key in self.lib:
            return self.lib[key]
        parts = self._load(asset, res)
        if pick is not None:
            want = [pick] if isinstance(pick, (str, int)) else list(pick)
            parts = [p for i, p in enumerate(parts) if any((w == i) if isinstance(w, int) else (w in p[0]) for w in want)]
            assert parts, f"{asset}: pick={pick} matches nothing, have {[p[0] for p in self._load(asset, res)]}"
        obs = []
        for n, me in parts:
            o = bpy.data.objects.new(n, me.copy())
            self.col.objects.link(o)
            obs.append(o)
        if len(obs) > 1:
            with bpy.context.temp_override(active_object=obs[0], selected_editable_objects=obs, selected_objects=obs, object=obs[0]):
                bpy.ops.object.join()
        o = obs[0]
        me = o.data
        if turn != (0, 0, 0):
            me.transform(rot(*turn))
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        if len(me.uv_layers):
            me.uv_layers[0].name = "UVMap"
        else:
            me.uv_layers.new(name="UVMap")
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        nt = sum(len(f.vertices) - 2 for f in me.polygons)
        if tris and nt > tris * 1.15:
            mod = o.modifiers.new("d", "DECIMATE")
            mod.ratio = tris / nt
            mod.use_collapse_triangulate = True
            dg = bpy.context.evaluated_depsgraph_get()
            me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            nt = len(me2.polygons)
            me = me2
        lo, hi = self._bbox(me)
        off = [float(-(lo[0] + hi[0]) / 2), float(-lo[1]), float(-(lo[2] + hi[2]) / 2)]
        me.transform(Matrix.Translation(off))
        me["off"] = off
        me["tris"] = nt
        bpy.data.objects.remove(o)
        self.lib[key] = me
        return me

    def ph(self, asset, at=(0, 0, 0), yaw=0.0, pitch=0.0, roll=0.0, scale=1.0, align=("c", "min", "c"), pick=None, tris=None,
           res="1k", lm="props", drop=False, turn=(0, 0, 0), name=None, dens=1.0, px=1.0,
           stand=None):
        """
        Places a Poly Haven model. `at` is the point where the aligned side of its (rotated) bounding box goes:
        align = per axis 'min' | 'c' | 'max' | 'o' (own origin). Default: centred, standing on at.y.
        drop=True: at.y is only the height to look down from; the prop lands on whatever is below its footprint.
        pick = object index(es) or name part(s) inside the asset (list them: env.py parts <asset>).
        stand = name part of the object that stands on at.y, if something else hangs lower (vice handle, cable).
        turn = (yaw, pitch, roll) applied to the model itself first (e.g. lay a tool flat).
        tris = triangle budget (default from size and distance to the table). dens / px = lightmap / texture density factor.
        """
        d = max(0.5, math.hypot(max(0, abs(at[0]) - 1.3), max(0, abs(at[2]) - 0.7), at[1] * 0.5))
        me0 = self._model(asset, res, pick, None, tuple(turn))
        if tris is None:
            lo, hi = self._bbox(me0)
            dim = float(max(hi - lo)) * scale
            tris = int(min(24000, max(700, 16000 * dim ** 0.7 / d ** 0.9)))
        me = self._model(asset, res, pick, tris, tuple(turn)) if me0["tris"] > tris * 1.15 else me0
        r = rot(yaw, pitch, roll) @ Matrix.Scale(scale, 4)
        a = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", a)
        a = a.reshape(-1, 3) @ np.array(r.to_3x3(), np.float32).T
        lo, hi = a.min(0), a.max(0)
        t = [at[i] - {"min": lo[i], "max": hi[i], "c": (lo[i] + hi[i]) / 2, "o": 0}[align[i]] for i in range(3)]
        if stand:
            low = min(self._bbox(m)[0][1] for n, m in self._load(asset, res) if stand in n)
            t[1] = at[1] - (low + me["off"][1]) * scale
        o = self._obj(name or asset, me, lm, asset=asset, dens=dens, px=px)
        if drop:
            low = a[a[:, 1] < lo[1] + 0.02]
            t[1] = self.support(low[:, 0] + t[0], low[:, 2] + t[2], at[1], o) - lo[1]
        o.matrix_world = G2B @ Matrix.Translation(t) @ r
        o["box"] = [float(x) for x in (*(lo + t), *(hi + t))]
        return o

    def paint(self, o, mat, test):
        """
        Gives some faces of a placed prop another material: test(centres, normals) gets two N×3 arrays in room coordinates
        and returns a mask. Example: white enamel inside a chrome lamp shade, which would only mirror the dark room in game.
        """
        me = o.data = o.data.copy()
        n = len(me.polygons)
        c, k = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
        me.polygons.foreach_get("center", c)
        me.polygons.foreach_get("normal", k)
        m = np.array(B2G @ o.matrix_world)
        c = c.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        k = k.reshape(-1, 3) @ m[:3, :3].T
        hit = np.asarray(test(c, k / np.linalg.norm(k, axis=1, keepdims=True).clip(1e-9)))
        mi = np.empty(n, np.int32)
        me.polygons.foreach_get("material_index", mi)
        me.materials.append(mat)
        mi[hit] = len(me.materials) - 1
        me.polygons.foreach_set("material_index", mi)
        me.update()
        return int(hit.sum())

    def point(self, o, part, res="1k"):
        """World position of the centre of one object inside a placed asset, e.g. the bulb of a lamp."""
        me = next(m for n, m in self._load(o["asset"], res) if part in n)
        lo, hi = self._bbox(me)
        return G(o.matrix_world @ (Vector([(a + b) / 2 for a, b in zip(lo, hi)]) + Vector(o.data["off"])))

    def support(self, xs, zs, y, ignore=None) -> float:
        """Highest surface below y under the given points."""
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        if ignore:
            ignore.hide_viewport = True
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
        best = -1e9
        idx = np.linspace(0, len(xs) - 1, min(len(xs), 60)).astype(int)
        for i in idx:
            hit, loc, *_ = self.scene.ray_cast(dg, B((xs[i], y, zs[i])), Vector((0, 0, -1)), distance=6)
            if hit:
                best = max(best, loc.z)
        if ignore:
            ignore.hide_viewport = False
        assert best > -1e8, f"nothing below ({xs[0]:.2f}, {y}, {zs[0]:.2f})"
        return best

    def row(self, items, x0, x1, y, z, along="x", gap=(0.005, 0.03), jitter=6, front=None, height=9.0, rounds=1,
            **kw):
        """
        Lines props up on a shelf board from x0 to x1 (or z0…z1 with along='z') until it is full. items = asset names or
        (asset, {kwargs}) tuples, gone through `rounds` times; what does not fit any more (width, or `height` below the next
        board) is skipped. front = yaw that turns the models' front to the room.
        """
        out, p, i = [], x0, 0
        while i < len(items) * rounds:
            it = items[i % len(items)]
            asset, k = (it, {}) if isinstance(it, str) else it
            i += 1
            k = {**kw, **k}
            yaw = k.pop("yaw", front or 0) + self.rng.uniform(-jitter, jitter)
            o = self.ph(asset, (0, y, 0), yaw=yaw, **k)
            b = o["box"]
            a = 0 if along == "x" else 2
            w = b[a + 3] - b[a]
            if p + w > x1 + 1e-3 or b[4] - y > height:
                bpy.data.objects.remove(o)
                continue
            c = p + w / 2
            t = (c, 0, z) if along == "x" else (z, 0, c)
            o.matrix_world = Matrix.Translation(B(t)) @ o.matrix_world
            o["box"] = [b[0] + t[0], b[1], b[2] + t[2], b[3] + t[0], b[4], b[5] + t[2]]
            out.append(o)
            p += w + self.rng.uniform(*gap)
        return out

    # ----------------------------------------------------------------- lights

    def sun(self, direction, color=(1, 1, 1), strength=4.0, angular_radius=0.5):
        """The real-time key light. `direction` = where the light travels to. Its direct part is left out of the lightmaps."""
        d = Vector(direction).normalized()
        l = bpy.data.lights.new("Sonne", "SUN")
        l.energy, l.color, l.angle = strength, color, math.radians(angular_radius * 2)
        o = bpy.data.objects.new("Sonne", l)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = B(d).to_track_quat("-Z", "Y")
        self.col.objects.link(o)
        self.sun_obj = o
        self.cfg["keyLight"] = {"type": "directional", "direction": [round(x, 4) for x in d], "color": list(color),
                                "intensity": strength, "angularRadius": angular_radius}
        return o

    def spot_key(self, position, target, color=(1, 1, 1), candela=30.0, angle=90.0, blend_=0.35, radius=0.035):
        """Spot lamp as key light (Labor). angle = full cone angle in degrees, candela as in three.js, radius = size of the bulb."""
        p, d = Vector(position), (Vector(target) - Vector(position)).normalized()
        l = bpy.data.lights.new("Hauptlampe", "SPOT")
        l.energy, l.color = candela * 4 * math.pi, color
        l.spot_size, l.spot_blend, l.shadow_soft_size = math.radians(angle), blend_, radius
        o = bpy.data.objects.new("Hauptlampe", l)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = B(d).to_track_quat("-Z", "Y")
        o.location = B(p)
        self.col.objects.link(o)
        self.sun_obj = o
        self.cfg["keyLight"] = {"type": "spot", "direction": [round(x, 4) for x in d], "color": list(color), "intensity": candela,
                                "radius": radius, "position": [round(x, 4) for x in p], "angle": angle}
        return o

    def lamp(self, name, position, color, candela, radius=0.04, flicker=0.0, dynamic=True):
        """Small lamp, baked into the lightmap. dynamic=True also lists it in env.json so that it lights moving parts."""
        l = bpy.data.lights.new(name, "POINT")
        l.energy, l.color, l.shadow_soft_size = candela * 4 * math.pi, color, radius
        o = bpy.data.objects.new(name, l)
        o.location = B(position)
        self.col.objects.link(o)
        o["dynamic"] = int(dynamic)
        if dynamic:
            self.cfg["lights"].append({"name": name, "position": [round(x, 3) for x in position], "color": list(color),
                                       "intensity": candela, "flicker": flicker})
        return o

    def area(self, name, center, direction, w, h, color, strength, dynamic=False):
        """Soft invisible fill (watts). Use sparingly, only in the lightmap."""
        l = bpy.data.lights.new(name, "AREA")
        l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", w, h, strength, color
        o = bpy.data.objects.new(name, l)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = B(Vector(direction)).to_track_quat("-Z", "Y")
        o.location = B(center)
        o.visible_camera = o.visible_glossy = False
        self.col.objects.link(o)
        return o

    def portal(self, center, direction, w, h):
        """Tells Cycles where sky light enters (one per window, just outside the glass). Cuts noise a lot."""
        o = self.area("Portal", center, direction, w, h, (1, 1, 1), 1)
        o.data.cycles.is_portal = True
        return o

    def sky(self, hdri, strength=1.0, rotation=0.0, clamp=12.0, res="4k", tint=(1, 1, 1)):
        """HDRI as sky light. The sun disc is clamped away, because the key light replaces it."""
        self.credits.setdefault(hdri, "HDRI")
        src = polyhaven.hdri(hdri, res)
        dst = self.work / f"{hdri}_{res}_{clamp:g}.exr"
        if not dst.exists():
            a, h = read_hdr(src)
            write_exr(dst, np.minimum(a, clamp))
        nt = self.scene.world.node_tree
        bg = nt.nodes["Background"]
        img = nt.nodes.new("ShaderNodeTexEnvironment")
        img.image = bpy.data.images.load(str(dst))
        mp = nt.nodes.new("ShaderNodeMapping")
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp.inputs["Rotation"].default_value = (0, 0, math.radians(rotation))
        mx = nt.nodes.new("ShaderNodeMix")
        mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
        mx.inputs[0].default_value = 1
        mx.inputs[7].default_value = (*tint, 1)
        nt.links.new(tc.outputs["Generated"], mp.inputs[0])
        nt.links.new(mp.outputs[0], img.inputs[0])
        nt.links.new(img.outputs[0], mx.inputs[6])
        nt.links.new(mx.outputs[2], bg.inputs[0])
        bg.inputs[1].default_value = strength
        self._sky = {"file": dst, "strength": strength, "rotation": rotation, "tint": tint}

    def backdrop(self, name, center, yaw, w, h, eye=(0, 0.4, 0.8), px=1024, gain=1.0, blur=1.5, peak=4.0):
        """
        What is seen through a window: the sky HDRI projected onto a glowing plane outside (facing yaw, 0 = +Z).
        It is visible to camera and reflections only and does not block the sky light.
        """
        from PIL import Image
        from scipy.ndimage import gaussian_filter, map_coordinates
        a, _ = read_hdr(self._sky["file"])
        H, W = a.shape[:2]
        ph = round(px * h / w)
        x = (np.arange(px) + 0.5) / px * w - w / 2
        y = h / 2 - (np.arange(ph) + 0.5) / ph * h
        X, Y = np.meshgrid(x, y)
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        d = np.stack([center[0] + X * c - eye[0], center[1] + Y - eye[1], center[2] - X * s - eye[2]], -1)
        d /= np.linalg.norm(d, axis=-1, keepdims=True)
        # Blender's equirect mapping: direction (bx, by, bz) = (x, -z, y), rotated by the mapping node
        r = math.radians(self._sky["rotation"])
        bx, by, bz = d[..., 0], -d[..., 2], d[..., 1]
        rx, ry = bx * math.cos(r) - by * math.sin(r), bx * math.sin(r) + by * math.cos(r)
        u = 0.5 - np.arctan2(ry, rx) / (2 * math.pi) + 0.0
        u = (u - 0.0) % 1.0
        vv = 0.5 - np.arcsin(bz) / math.pi
        img = np.stack([map_coordinates(a[..., k], [vv * H - 0.5, u * W - 0.5], order=1, mode="wrap") for k in range(3)], -1)
        img = np.stack([gaussian_filter(img[..., k], blur) for k in range(3)], -1) * np.array(self._sky["tint"]) * self._sky["strength"] * gain
        img = img / (1 + img / peak) * 1.0
        f = self.work / f"{name}.jpg"
        Image.fromarray((np.clip(img / peak, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)).save(f, quality=93)
        o = self.image_plane(name, f, center, w, normal_yaw=yaw, lm=None, seg=1, height=h, emission=peak)
        o.visible_diffuse = o.visible_shadow = o.visible_transmission = o.visible_volume_scatter = False
        o["nobake"] = 1
        o["cast"] = 0
        o["backdrop"] = 1
        return o

    def glass(self, o):
        """Marks an object as see-through: no shadow, no lightmap."""
        o["lm"], o["cast"], o["nobake"] = "", 0, 1
        o.visible_shadow = o.visible_diffuse = False
        return o

    # ---------------------------------------------------------------- preview

    def camera(self, target, azimuth, polar, distance, fov=40.0):
        a, p = math.radians(azimuth), math.radians(polar)
        t = Vector(target)
        pos = t + distance * Vector((math.sin(p) * math.sin(a), math.cos(p), math.sin(p) * math.cos(a)))
        b = self.cfg.get("cameraBounds")
        if b:
            pos = Vector(min(max(pos[i], b["min"][i]), b["max"][i]) for i in range(3))
        cam = bpy.data.objects.get("Cam") or bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
        if cam.name not in self.scene.objects:
            self.col.objects.link(cam)
        cam.data.type = "PERSP"
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle = math.radians(fov)
        cam.data.clip_start = 0.01
        cam.rotation_mode = "QUATERNION"
        cam.rotation_quaternion = B(t - pos).to_track_quat("-Z", "Y")
        cam.location = B(pos)
        self.scene.camera = cam
        return cam

    CAMS = {
        "links": (( 0, 0.1, 0), -80, 75, 2.6), "rechts": ((0, 0.1, 0), 80, 75, 2.6),
        "oben": ((0, 0, 0), 10, 25, 2.2), "flach": ((0, 0.1, 0), 5, 85, 2.4), "nah": ((0.2, 0.05, 0.1), 25, 65, 0.7),
        "flachlinks": ((-0.4, 0.15, 0), -50, 84, 1.6), "flachrechts": ((0.5, 0.15, 0), 50, 84, 1.6), "weit": ((0, 0.1, 0), -30, 68, 3.2),
    }

    def render(self, out, cam="default", size=(1280, 720), samples=96, view=True):
        s = self.scene
        blend.use_gpu(samples)
        s.cycles.use_adaptive_sampling = True
        s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.glossy_bounces = 10, 6, 4
        s.cycles.sample_clamp_indirect = 8
        s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
        if isinstance(cam, str):
            d = self.cfg["defaultCamera"]
            cam = (d["target"], d["azimuth"], d["polar"], d["distance"]) if cam == "default" else self.CAMS[cam]
        self.camera(*cam)
        s.render.resolution_x, s.render.resolution_y = size
        s.render.resolution_percentage = 100
        s.view_settings.view_transform = "AgX"
        s.view_settings.look = "AgX - Base Contrast"
        s.view_settings.exposure = math.log2(self.cfg.get("exposure", 1.0))
        s.render.image_settings.file_format = "JPEG" if str(out).endswith("jpg") else "PNG"
        s.render.image_settings.quality = 92
        s.render.filepath = str(out)
        s.render.film_transparent = False
        t = time.time()
        bpy.ops.render.render(write_still=True)
        log(f"{out} in {time.time() - t:.1f} s")

    # ------------------------------------------------------------------- QA

    def check(self, min_gap=0.006, min_depth=0.004):
        """Reports floating props and props that stick into each other or into the architecture."""
        bpy.context.view_layer.update()
        obs = [o for o in self.scene.objects if o.type == "MESH" and not o.get("nobake")]
        dg = bpy.context.evaluated_depsgraph_get()
        data = {}
        for o in obs:
            a = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", a)
            a = a.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3(), np.float32).T + np.array(o.matrix_world.translation, np.float32)
            data[o.name] = (a, a.min(0), a.max(0))
        trees = {}

        def tree(o):
            if o.name not in trees:
                a = data[o.name][0]
                trees[o.name] = BVHTree.FromPolygons([Vector(v) for v in a], [tuple(f.vertices) for f in o.data.polygons])
            return trees[o.name]
        bad = 0
        for i, o in enumerate(obs):
            if not o.get("asset"):
                continue
            a, lo, hi = data[o.name]
            for q in obs:
                if q is o or (q.get("asset") and q.name < o.name):
                    continue
                _, l2, h2 = data[q.name]
                dep = np.minimum(hi, h2) - np.maximum(lo, l2)
                if (dep < min_depth).any():
                    continue
                # vertices of o that lie inside q by more than min_depth (ray parity is unreliable on open meshes: use overlap)
                n = len(tree(o).overlap(tree(q)))
                if n > 3:
                    d = min(dep) * 1000
                    log(f"  durchdringt: {o.name} ↔ {q.name}  {n} Dreieckspaare, Überlappung ≤ {d:.0f} mm")
                    bad += 1
            low = a[a[:, 2] < lo[2] + 0.004]
            gap, touching = 9.0, False
            for v in low[np.linspace(0, len(low) - 1, min(len(low), 40)).astype(int)]:
                p = Vector(v) + Vector((0, 0, 0.003))
                for _ in range(4):
                    hit, loc, _n, _i, ob, _m = self.scene.ray_cast(dg, p, Vector((0, 0, -1)), distance=3)
                    if hit and ob.name == o.name:
                        p = loc - Vector((0, 0, 0.0005))
                        continue
                    break
                if hit:
                    gap = min(gap, float(v[2] - loc.z))
            if gap > min_gap and not o.get("hangs"):
                side = any(len(tree(o).overlap(tree(q))) for q in obs if q is not o and
                           not (np.minimum(hi + 0.01, data[q.name][2]) < np.maximum(lo - 0.01, data[q.name][1])).any())
                if not side:
                    log(f"  schwebt: {o.name} {gap * 1000:.0f} mm über dem Untergrund bei {[round(x, 2) for x in G((lo + hi) / 2)]}")
                    bad += 1
        bad += self._coplanar(obs)
        log(f"Prüfung: {bad} Auffälligkeiten")

    def _coplanar(self, obs, eps=0.0004, min_area=2e-4):
        """Own architecture: faces of two objects in the same plane that look the same way flicker in game (z-fighting)."""
        planes = {}
        for o in obs:
            if o.get("asset"):
                continue
            m = np.array(B2G @ o.matrix_world)
            v = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", v)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            for f in o.data.polygons:
                p = v[list(f.vertices)]
                ext = p.max(0) - p.min(0)
                ax = int(ext.argmin())
                a, b = [i for i in range(3) if i != ax]
                if ext[ax] > 1e-4 or ext[a] * ext[b] < min_area:
                    continue
                q = m[:3, :3] @ np.array(f.normal)
                planes.setdefault((ax, q[ax] > 0), []).append((float(p[:, ax].mean()), p[:, a].min(), p[:, a].max(), p[:, b].min(), p[:, b].max(), o.name))
        found = {}
        for (ax, _), fs in planes.items():
            fs.sort(key=lambda x: x[0])
            d = np.array([f[:5] for f in fs])
            for i in range(len(fs)):
                j = i + 1
                while j < len(fs) and d[j, 0] - d[i, 0] < eps:
                    w = min(d[i, 2], d[j, 2]) - max(d[i, 1], d[j, 1])
                    h = min(d[i, 4], d[j, 4]) - max(d[i, 3], d[j, 3])
                    if fs[i][5] != fs[j][5] and w > 0.001 and h > 0.001 and w * h > min_area:
                        k = tuple(sorted((fs[i][5], fs[j][5])))
                        found[k] = found.get(k, 0) + w * h
                    j += 1
        for (a, b), s in sorted(found.items(), key=lambda x: -x[1]):
            log(f"  flimmert: {a} ↔ {b}  gleiche Ebene auf {s * 1e4:.0f} cm²")
        return len(found)

    def stats(self):
        t = sum(len(o.data.loop_triangles) if o.data.calc_loop_triangles() is None else 0 for o in self.scene.objects if o.type == "MESH")
        n = sum(1 for o in self.scene.objects if o.type == "MESH")
        log(f"{n} Objekte, {t / 1000:.0f} k Dreiecke, {len(self.credits)} Poly-Haven-Assets")
        return t


# ---------------------------------------------------------------------- HDR files

def read_hdr(path):
    """Any HDR image Blender can read → (H×W×3 float array with row 0 on top, height)."""
    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name = "Linear Rec.709"
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1, :, :3].copy(), h


def write_exr(path, a, fmt="OPEN_EXR", half=True):
    """Writes H×W×3 (row 0 on top) as EXR (half, ZIP) or Radiance HDR."""
    h, w = a.shape[:2]
    img = bpy.data.images.new("tmp", w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    b = np.ones((h, w, 4), np.float32)
    b[..., :3] = a[::-1]
    img.pixels.foreach_set(b.ravel())
    s = bpy.context.scene
    st = s.render.image_settings
    st.file_format = fmt
    st.color_mode = "RGB"
    if fmt == "OPEN_EXR":
        st.color_depth = "16" if half else "32"
        st.exr_codec = "ZIP"
    img.save_render(str(path), scene=s)
    bpy.data.images.remove(img)


# --------------------------------------------------------------------------- CLI

def main(build, world: str):
    """
    Command line of every room script:
      preview [--cam default,links,…|all] [--size 1280x720] [--samples 96] [--out name] [--reuse]
      check            floating / intersecting props, triangle count
      bake [--quality draft|mid|final] [--only arch,props] [--no-export]
      export           GLB + env.json from the last bake
      pano             panorama only
    """
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["preview", "check", "bake", "export", "pano", "blend"])
    ap.add_argument("--cam", default="default")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--samples", type=int, default=96)
    ap.add_argument("--out", default="")
    ap.add_argument("--quality", default="mid")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    t = time.time()
    r = Room(world)
    build(r)
    log(f"Raum gebaut in {time.time() - t:.0f} s")
    r.stats()
    if a.cmd == "preview":
        SHOTS.mkdir(parents=True, exist_ok=True)
        cams = ["default", *r.CAMS] if a.cam == "all" else a.cam.split(",")
        for c in cams:
            spec = c
            if ":" in c:                     # tx:ty:tz:azimuth:polar:distance[:fov]
                v = [float(x) for x in c.split(":")]
                spec = (v[:3], *v[3:7])
            r.render(SHOTS / f"{a.out or world}-{c.replace(':', '_')}.jpg", spec, tuple(map(int, a.size.split("x"))), a.samples)
    elif a.cmd == "check":
        r.check()
    elif a.cmd == "blend":
        bpy.ops.wm.save_as_mainfile(filepath=str(r.work / f"{world}.blend"))
    else:
        from . import env_bake
        ok = env_bake.run(r, a.cmd, a.quality, [x for x in a.only.split(",") if x])
        if ok is False:
            log(f"FEHLER: Dateien geschrieben, aber eine Prüfung ist durchgefallen, siehe „FEHLER“ weiter oben (nach {time.time() - t:.0f} s)")
            sys.exit(1)
    log(f"fertig nach {time.time() - t:.0f} s")
