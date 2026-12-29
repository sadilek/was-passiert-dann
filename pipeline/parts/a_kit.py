"""
Modelling kit of family A (tracks, balls, blocks): shapes with metre-true UVs, layered materials, atlas bake, export, studio.

Shapes are modelled in game coordinates (metres, Y up, +X forward, +Z towards the camera). Every mesh has three UV layers:
    A  charts for the texture atlas, in metres (scaled by the wanted density), packed in finish()
    M  material space: metres along the grain (u) and across it (v), with a random offset per piece
    L  the same without offset, v = 0 in the middle of the chart: for inlays, seams and running marks

    p = Part("schiene", px=1024)
    p.add(sweep(rings, charts), walnut())
    p.add(lathe([...]), brass(), node="kugel")     # node = sim body, or a node that the view moves
    p.finish()
"""
import math
import pathlib
import subprocess
import sys
import time

import bpy  # first: brings bmesh and mathutils along
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import distance_transform_edt

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib import blend, polyhaven  # noqa: E402

ROOT = blend.ROOT
WORK = ROOT / "pipeline" / "work" / "teile-a"
SHOTS = ROOT / ".shots" / "teile-a"
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
_rng = np.random.default_rng(7)
_island = [0]


def seed(n: int) -> None:
    global _rng
    _rng = np.random.default_rng(n)


# ---------------------------------------------------------------------------------------------------------- shapes


def _far() -> np.ndarray:
    """Offset that keeps the charts of different islands apart until they are packed."""
    _island[0] += 1
    return np.array([(_island[0] % 40) * 4.0, (_island[0] // 40) * 4.0 + 10])


def build(verts, faces, a, m, l=None, slots=None, weld=0.0) -> bpy.types.Object:
    """a, m, l: one (u, v) per face corner in face order."""
    me = bpy.data.meshes.new("m")
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    for n, d in (("A", a), ("M", m), ("L", m if l is None else l)):
        me.uv_layers.new(name=n).data.foreach_set("uv", np.asarray(d, np.float32).ravel())
    if slots is not None:
        for _ in range(max(slots) + 1):
            me.materials.append(None)
        me.polygons.foreach_set("material_index", np.asarray(slots, np.int32))
    bm = bmesh.new()
    bm.from_mesh(me)
    if weld:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("o", me)
    bpy.context.scene.collection.objects.link(o)
    return o


def sweep(rings, charts, loop=False, caps=True, cap_density=1.0, cap_slot=0, lv=None, split=0.0, slid=None, along=None):
    """
    Solid between cross-sections. rings: (stations, points, 3), each ring a closed polygon. charts: (first edge, last edge,
    material slot, density): ranges of ring edges that become one island each; edge j joins point j and j+1 (may wrap).
    split = longest island in metres; longer sweeps are cut, or they would dictate the texel density.
    lv: optional (stations, points) values for the v of layer L, e.g. the height above the running line.
    slid: optional (stations, points) fractional index at which a point really lies on the outline, where rings were cut off.
    along: optional (stations, points) way along the path in metres, where rings are not flat.
    """
    R = np.asarray(rings, float)
    S, K, _ = R.shape
    verts = R.reshape(-1, 3)
    faces, a, m, l, slots = [], [], [], [], []
    off = _rng.random(2) * 0.6
    per = np.r_[0, np.cumsum(np.linalg.norm(np.roll(R, -1, 1) - R, axis=2).mean(0))]
    total = per[-1]
    for e0, e1, slot, dens in charts:
        P = R[:, [j % K for j in range(e0, e1 + 2)]]
        Q = np.concatenate([P, P[:1]]) if loop else P
        u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=2).mean(1))]
        v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]
        # v of a point, and the same for the values of layer L
        across = (lambda s, q: v[q - e0]) if slid is None else (lambda s, q: float(np.interp(slid[s][q % K] + (K if q >= K else 0) - e0, np.arange(len(v)), v)))
        way = (lambda s, q: u[s]) if along is None else (lambda s, q: along[s % S][q % K])
        far, start = _far(), 0.0
        base = per[e0 % K] + (total if e0 >= K else 0)
        for i in range(S if loop else S - 1):
            if split and u[i] - start > split and u[-1] - u[i] > split * 0.3:
                far, start = _far(), u[i]
            for k in range(e1 - e0 + 1):
                j, j2, i2 = (e0 + k) % K, (e0 + k + 1) % K, (i + 1) % S
                faces.append([i * K + j, i * K + j2, i2 * K + j2, i2 * K + j])
                g, g2 = e0 + k, e0 + k + 1
                uv = [(way(i, g), across(i, g)), (way(i, g2), across(i, g2)), (way(i + 1, g2), across(i2, g2)), (way(i + 1, g), across(i2, g))]
                a += [((x - start) * dens + far[0], y * dens + far[1]) for x, y in uv]
                m += [(x + off[0], y + base + off[1]) for x, y in uv]
                l += [(x, y - v[-1] / 2) for x, y in uv] if lv is None else [(x, lv[s][q]) for (x, _), (s, q) in zip(uv, ((i, j), (i, j2), (i2, j2), (i2, j)))]
                slots.append(slot)
    if caps and not loop:
        for i, rev in ((0, True), (S - 1, False)):
            r = R[i]
            c = r.mean(0)
            n = sum(np.cross(r[j] - c, r[(j + 1) % K] - c) for j in range(K))
            n /= np.linalg.norm(n)
            x = np.cross(n, [0, 1, 0])
            x = np.array([1.0, 0, 0]) if np.linalg.norm(x) < 1e-3 else x / np.linalg.norm(x)
            y = np.cross(x, n)
            uv = np.stack([(r - c) @ x, (r - c) @ y], 1)
            idx = list(range(K))
            if rev:
                idx = idx[::-1]
            faces.append([i * K + j for j in idx])
            far = _far()
            a += [tuple(uv[j] * cap_density + far) for j in idx]
            m += [tuple(uv[j] + off) for j in idx]
            l += [tuple(uv[j]) for j in idx]
            slots.append(cap_slot)
    return build(verts, faces, a, m, l, slots)


def frames(path, closed=False, up=(0, 1, 0)):
    """Rotation-minimising frames: tangent, normal, side per path point."""
    P = np.asarray(path, float)
    n = len(P)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    u = np.asarray(up, float) - T[0] * (np.asarray(up, float) @ T[0])
    if np.linalg.norm(u) < 1e-3:
        u = np.cross(T[0], [1, 0, 0]) if abs(T[0][0]) < 0.9 else np.cross(T[0], [0, 0, 1])
    U = [u / np.linalg.norm(u)]
    for i in range(1, n):
        q = Vector(T[i - 1]).rotation_difference(Vector(T[i]))
        v = np.array(q @ Vector(U[-1]))
        v -= T[i] * (v @ T[i])
        U.append(v / np.linalg.norm(v))
    U = np.array(U)
    if closed:
        q = np.array(Vector(T[-1]).rotation_difference(Vector(T[0])) @ Vector(U[-1]))
        w = np.cross(T[0], U[0])
        res = math.atan2(q @ w, q @ U[0])
        for i in range(n):
            U[i] = np.array(Matrix.Rotation(-res * i / n, 3, Vector(T[i])) @ Vector(U[i]))
    return P, T, U, np.cross(T, U)


def tube(path, r, sides=10, closed=False, caps=True, shape=None, up=(0, 1, 0), density=1.0):
    """Sweeps a circle (or `shape` = [(normal, side)] in units of r) along a path; r = number or one per point."""
    P, T, U, V = frames(path, closed, up)
    R = np.broadcast_to(np.asarray(r, float), (len(P),))
    c = np.array(shape or [(math.cos(t), math.sin(t)) for t in np.linspace(0, 2 * math.pi, sides, endpoint=False)])
    rings = P[:, None] + R[:, None, None] * (c[None, :, :1] * U[:, None] + c[None, :, 1:] * V[:, None])
    return sweep(rings, [(0, len(c) - 1, 0, density)], loop=closed, caps=caps, cap_density=density)


def fillet(pts, seg=4, closed=False):
    """Polyline [(x, y[, radius])] with rounded corners."""
    out = []
    n = len(pts)
    for i, p in enumerate(pts):
        r = p[2] if len(p) > 2 else 0
        if not r or (not closed and i in (0, n - 1)):
            out.append((p[0], p[1]))
            continue
        a, b, c = np.array(pts[i - 1][:2], float), np.array(p[:2], float), np.array(pts[(i + 1) % n][:2], float)
        d1, d2 = a - b, c - b
        l1, l2 = np.linalg.norm(d1), np.linalg.norm(d2)
        d1, d2 = d1 / l1, d2 / l2
        ang = math.acos(np.clip(d1 @ d2, -1, 1))
        if abs(math.pi - ang) < 1e-3:
            out.append(tuple(b))
            continue
        t = min(r / math.tan(ang / 2), l1 * 0.49, l2 * 0.49)
        rr = t * math.tan(ang / 2)
        mid = (d1 + d2) / np.linalg.norm(d1 + d2)
        cen = b + mid * (rr / math.sin(ang / 2))
        p1, p2 = b + d1 * t - cen, b + d2 * t - cen
        a1, a2 = math.atan2(p1[1], p1[0]), math.atan2(p2[1], p2[0])
        da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
        out += [(cen[0] + rr * math.cos(a1 + da * k / seg), cen[1] + rr * math.sin(a1 + da * k / seg)) for k in range(seg + 1)]
    return out


def lathe(profile, at=(0, 0, 0), direction=(0, 1, 0), seg=48, fil=4, grain="around", density=1.0, tilt=None):
    """
    Turned solid about +Y; profile = [(radius, height[, fillet])] along the outside, from axis to axis for a closed body.
    tilt(r, h, angle) -> (r, h) allows out-of-round shapes. grain "axis" = turned from a stick of wood.
    """
    pr = np.array(fillet(profile, fil))
    pr = pr[np.r_[True, np.linalg.norm(np.diff(pr, axis=0), axis=1) > 1e-6]]
    n = len(pr)
    th = np.arange(seg) * 2 * math.pi / seg
    verts = []
    for r, h in pr:
        for t in th:
            rr, hh = tilt(r, h, t) if tilt else (r, h)
            verts.append((rr * math.cos(t), hh, -rr * math.sin(t)))
    d = np.diff(pr, axis=0)
    ln = np.r_[0, np.cumsum(np.linalg.norm(d, axis=1))]
    flat = np.abs(d[:, 0]) > np.abs(d[:, 1]) * 1.6
    run = np.r_[0, np.cumsum(flat[1:] != flat[:-1])]
    rmean = {q: max(pr[:-1][run == q, 0].mean(), pr[1:][run == q, 0].mean(), 1e-4) for q in set(run)}
    fars = {q: _far() for q in set(run)}
    faces, a, m, l = [], [], [], []
    off = _rng.random(2)
    for j in range(n - 1):
        for i in range(seg):
            t0, t1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
            c = [(j, i, t0), (j, (i + 1) % seg, t1), (j + 1, (i + 1) % seg, t1), (j + 1, i, t0)]
            if pr[j, 0] < 1e-6:
                c = [c[0], c[2], c[3]]
            elif pr[j + 1, 0] < 1e-6:
                c = c[:3]
            faces.append([q * seg + w for q, w, _ in c])
            for q, _, t in c:
                r = pr[q, 0]
                uv = np.array((r * math.cos(t), r * math.sin(t)) if flat[j] else (t * rmean[run[j]], ln[q]))
                a.append(tuple(uv * density + fars[run[j]]))
                l.append((t * max(r, 1e-4), ln[q]))
                m.append((ln[q] + off[0], t * pr[:, 0].max() + off[1]) if grain == "axis" else (t * max(r, 1e-4) + off[0], ln[q] + off[1]))
    return aim(build(verts, faces, a, m, l, weld=1e-7), at, direction)


def ball(r, n=24, density=1.0):
    """Sphere of six even charts (no poles). M = metres from the chart centre."""
    faces, a, m, verts = [], [], [], []
    s = np.tan(np.linspace(-math.pi / 4, math.pi / 4, n + 1))
    for ax in range(3):
        for sg in (1, -1):
            far = _far()
            k = len(verts)
            for i in range(n + 1):
                for j in range(n + 1):
                    p = np.zeros(3)
                    p[ax], p[(ax + 1) % 3], p[(ax + 2) % 3] = sg, s[i] * sg, s[j]
                    verts.append(p / np.linalg.norm(p) * r)
            q = np.linspace(-1, 1, n + 1) * r * math.pi / 4
            for i in range(n):
                for j in range(n):
                    c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                    faces.append([k + x * (n + 1) + y for x, y in c])
                    uv = [np.array((q[x] * sg, q[y])) for x, y in c]
                    a += [tuple(w * density + far) for w in uv]
                    m += [tuple(w) for w in uv]
    return build(verts, faces, a, m, weld=1e-6)


def project_uv(o, grain=0, density=1.0):
    """Planar charts along the dominant axis of every face; grain = axis the wood fibres follow."""
    me = o.data
    nl, nf = len(me.loops), len(me.polygons)
    co, vi = np.empty(len(me.vertices) * 3), np.empty(nl, np.int64)
    nor, tot = np.empty(nf * 3), np.empty(nf, np.int64)
    me.vertices.foreach_get("co", co)
    me.loops.foreach_get("vertex_index", vi)
    me.polygons.foreach_get("normal", nor)
    me.polygons.foreach_get("loop_total", tot)
    nor = nor.reshape(-1, 3)
    ax = np.abs(nor).argmax(1)
    sg = np.take_along_axis(nor, ax[:, None], 1)[:, 0] > 0
    f = np.repeat(np.arange(nf), tot)
    p = co.reshape(-1, 3)[vi]
    uv, far = np.zeros((nl, 2)), np.zeros((nl, 2))
    for k in range(3):
        rest = [i for i in range(3) if i != k]
        i, j = (grain, [x for x in rest if x != grain][0]) if grain in rest else rest
        for side in (False, True):
            s = (ax[f] == k) & (sg[f] == side)
            uv[s, 0], uv[s, 1] = p[s, i], p[s, j]
            far[s] = _far()
    off = _rng.random(2) * 0.6
    for n, d in (("A", uv * density + far), ("M", uv + off), ("L", uv)):
        lay = me.uv_layers.get(n) or me.uv_layers.new(name=n)
        lay.data.foreach_set("uv", d.astype(np.float32).ravel())
    return o


def box(size, at=(0, 0, 0), bevel=0.0015, seg=2, grain=None, rot=None, density=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector([v.co[i] * size[i] for i in range(3)])
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("box")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("box", me)
    bpy.context.scene.collection.objects.link(o)
    return place(project_uv(o, int(np.argmax(size)) if grain is None else grain, density), at, rot)


def matrix(at=(0, 0, 0), rot=None, scale=None) -> Matrix:
    """rot = (axis, degrees) or a list of them, applied from the last to the first."""
    m = Matrix.Translation(at)
    for r in ([] if rot is None else rot if isinstance(rot, list) else [rot]):
        m = m @ Matrix.Rotation(math.radians(r[1]), 4, Vector(r[0]) if not isinstance(r[0], str) else Vector([c == r[0] for c in "xyz"]))
    return m @ Matrix.Diagonal((*scale, 1)) if scale else m


def place(o, at=(0, 0, 0), rot=None, scale=None):
    o.data.transform(at if isinstance(at, Matrix) else matrix(at, rot, scale))
    return o


def aim(o, at, direction):
    """Turns local +Y to `direction` and moves the object to `at`."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(direction))
    o.data.transform(Matrix.Translation(at) @ q.to_matrix().to_4x4())
    return o


def copy(o, at=(0, 0, 0), rot=None, scale=None):
    c = bpy.data.objects.new("c", o.data.copy())
    bpy.context.scene.collection.objects.link(c)
    return place(c, at, rot, scale)


def cyl(r, h, at=(0, 0, 0), direction=(0, 1, 0), bevel=0.001, seg=32, **kw):
    """Cylinder whose base centre is `at`."""
    return lathe([(0, 0), (r, 0, bevel), (r, h, bevel), (0, h)], at, direction, seg, 3, **kw)


def ring(R, r, at=(0, 0, 0), direction=(0, 1, 0), seg=64, sides=12, density=1.0):
    pts = [(R * math.cos(t), 0, -R * math.sin(t)) for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    return aim(tube(pts, r, sides, closed=True, density=density), at, direction)


def spline(pts, per=8, closed=False):
    """Catmull-Rom through the points."""
    p = [np.array(q, float) for q in pts]
    m = len(p)
    g = lambda k: p[k % m] if closed else p[min(max(k, 0), m - 1)]
    out = []
    for i in range(m if closed else m - 1):
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        out += [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                for t in np.arange(per) / per]
    return np.array(out if closed else out + [p[-1]])


PLANES = {"xy": Matrix.Identity(4), "xz": Matrix.Rotation(-math.pi / 2, 4, "X"),
          "zy": Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))}


def _curve(cu, plane, at, grain, rot, density):
    tmp = bpy.data.objects.new("c", cu)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.transform(PLANES[plane])
    me.materials.clear()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("p", me)
    bpy.context.scene.collection.objects.link(o)
    return place(project_uv(o, grain, density), at, rot)


def plate(outline, thick, at=(0, 0, 0), plane="xz", bevel=0.0008, holes=(), grain=0, rot=None, res=2, density=1.0):
    """Flat plate centred on `at`. 'xz' lies on the table (a = x, b = -z), 'xy' faces +Z, 'zy' faces +X (a = -z)."""
    cu = bpy.data.curves.new("p", "CURVE")
    cu.dimensions, cu.fill_mode = "2D", "BOTH"
    bevel = min(bevel, thick * 0.49)
    cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.offset = thick / 2 - bevel, bevel, res, -bevel
    for loop in (outline, *holes):
        s = cu.splines.new("POLY")
        s.points.add(len(loop) - 1)
        for p, q in zip(s.points, loop):
            p.co = (q[0], q[1], 0, 1)
        s.use_cyclic_u = True
    return _curve(cu, plane, at, grain, rot, density)


def text(s, size, at=(0, 0, 0), plane="xy", thick=0.0004, bevel=0.0, rot=None, weight=0.0, spacing=1.0, font=None, res=3, density=1.0):
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.size, cu.align_x, cu.align_y = s, size, "CENTER", "CENTER"
    if font:
        cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.extrude, cu.offset, cu.space_character, cu.resolution_u, cu.bevel_depth = thick / 2, weight, spacing, res, bevel
    return _curve(cu, plane, at, 0, rot, density)


def circle(r, n=48, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def rrect(w, h, r, seg=6, cx=0.0, cy=0.0):
    w, h = w / 2, h / 2
    return fillet([(cx - w, cy - h, r), (cx + w, cy - h, r), (cx + w, cy + h, r), (cx - w, cy + h, r)], seg, closed=True)


def star(r, k=0.42, n=5, turn=90.0):
    return [((r if i % 2 == 0 else r * k) * math.cos(math.radians(turn) + i * math.pi / n),
             (r if i % 2 == 0 else r * k) * math.sin(math.radians(turn) + i * math.pi / n)) for i in range(2 * n)]


def join(objs):
    objs = [o for o in objs if o]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    return objs[0]


def apply(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    o.data = me
    return o


def cut(o, *tools, bevel=0.0, seg=2, keep_uv=False, grain=0, density=1.0, op="DIFFERENCE", solver="EXACT"):
    """Boolean, then an optional bevel of the sharp edges. Fresh planar charts unless keep_uv."""
    for t in tools:
        m = o.modifiers.new("b", "BOOLEAN")
        m.operation, m.object, m.solver = op, t, solver
        apply(o)
        bpy.data.objects.remove(t)
    if bevel:
        m = o.modifiers.new("v", "BEVEL")
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, seg, "ANGLE", math.radians(40)
        apply(o)
    return o if keep_uv else project_uv(o, grain, density)


_screws: dict = {}


def screw(at, direction=(0, 1, 0), r=0.002, h=0.0009, turn=None):
    """Slotted screw head with a random slot direction."""
    key = (round(r, 5), round(h, 5))
    if key not in _screws:
        o = lathe([(0, -h), (r, -h), (r, h * 0.35, h * 0.25), (r * 0.72, h, h * 0.6), (0, h * 1.05)], seg=16, fil=2)
        o = cut(o, box((r * 2.4, h * 1.2, r * 0.28), (0, h * 0.95, 0), 0))
        o.data.use_fake_user = True
        _screws[key] = o.data
        bpy.data.objects.remove(o)
    o = bpy.data.objects.new("s", _screws[key].copy())
    bpy.context.scene.collection.objects.link(o)
    lay = o.data.uv_layers["A"].data
    uv = np.empty(len(lay) * 2, np.float32)
    lay.foreach_get("uv", uv)
    lay.foreach_set("uv", (uv.reshape(-1, 2) + _far() + np.array([0, 400], np.float32)).astype(np.float32).ravel())
    place(o, rot=("y", float(_rng.uniform(0, 180)) if turn is None else turn))
    return aim(o, at, direction)


def rivet(at, direction=(0, 1, 0), r=0.002, h=0.0011, seg=12):
    return lathe([(0, -h * 0.3), (r, -h * 0.3), (r, h * 0.15), (r * 0.8, h * 0.75), (r * 0.4, h * 0.97), (0, h)], at, direction, seg=seg, fil=0)


# ------------------------------------------------------------------------------------------------------- materials

_mats: dict = {}


class Sh:
    """Small shader language. All lengths in metres; every method returns a socket or a number."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        geo = self.n("ShaderNodeNewGeometry")
        self.P, self.N = geo.outputs["Position"], geo.outputs["True Normal"]

    def n(self, kind, **props):
        x = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(x, k, v)
        return x

    def link(self, v, s):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, s)
        elif isinstance(v, (int, float)):
            s.default_value = v if s.type == "VALUE" else ((v, v, v, 1) if s.type == "RGBA" else (v, v, v))
        else:
            s.default_value = (*v[:3], 1) if s.type == "RGBA" else tuple(v[:3])

    def math(self, op, a, b=0.0, c=None, clamp=False):
        x = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.link(v, x.inputs[i])
        return x.outputs[0]

    def mul(self, a, b): return self.math("MULTIPLY", a, b)
    def add(self, a, b): return self.math("ADD", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)
    def max(self, a, b): return self.math("MAXIMUM", a, b)
    def min(self, a, b): return self.math("MINIMUM", a, b)
    def inv(self, a): return self.math("SUBTRACT", 1.0, a)
    def abs(self, a): return self.math("ABSOLUTE", a)

    def uv(self, layer="M"):
        return self.n("ShaderNodeUVMap", uv_map=layer).outputs[0]

    def xyz(self, v):
        x = self.n("ShaderNodeSeparateXYZ")
        self.link(v, x.inputs[0])
        return x.outputs[0], x.outputs[1], x.outputs[2]

    def vec(self, x, y, z=0.0):
        c = self.n("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.link(v, c.inputs[i])
        return c.outputs[0]

    def scale(self, v, s):
        x = self.n("ShaderNodeVectorMath", operation="MULTIPLY")
        self.link(v, x.inputs[0])
        x.inputs[1].default_value = s
        return x.outputs[0]

    def vadd(self, v, w):
        x = self.n("ShaderNodeVectorMath", operation="ADD")
        self.link(v, x.inputs[0])
        self.link(w, x.inputs[1])
        return x.outputs[0]

    def dot(self, v, w):
        x = self.n("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.link(v, x.inputs[0])
        self.link(w, x.inputs[1])
        return x.outputs["Value"]

    def noise(self, size, detail=4.0, rough=0.55, coord=None, stretch=(1, 1, 1), seed=0.0, distortion=0.0, out=0):
        x = self.n("ShaderNodeTexNoise", noise_dimensions="4D")
        self.link(self.scale(coord or self.P, tuple(1 / size / s for s in stretch)), x.inputs["Vector"])
        x.inputs["W"].default_value = seed
        x.inputs["Scale"].default_value, x.inputs["Detail"].default_value = 1, detail
        x.inputs["Roughness"].default_value, x.inputs["Distortion"].default_value = rough, distortion
        return x.outputs[out]

    def cells(self, size, coord=None, feature="F1", smooth=0.0, out="Distance", stretch=(1, 1, 1)):
        x = self.n("ShaderNodeTexVoronoi", voronoi_dimensions="3D", feature=feature)
        self.link(self.scale(coord or self.P, tuple(1 / size / s for s in stretch)), x.inputs["Vector"])
        x.inputs["Scale"].default_value = 1
        if feature == "SMOOTH_F1":
            x.inputs["Smoothness"].default_value = smooth
        return x.outputs[out]

    def ramp(self, v, lo, hi):
        """Smooth 0…1 while v goes from lo to hi (or 1…0 if lo > hi)."""
        x = self.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.link(v, x.inputs[0])
        x.inputs[1].default_value, x.inputs[2].default_value = min(lo, hi), max(lo, hi)
        return self.inv(x.outputs[0]) if lo > hi else x.outputs[0]

    def band(self, v, half, soft=0.0002):
        """1 where |v| < half."""
        return self.ramp(self.abs(v), half + soft, half - soft)

    def mix(self, a, b, f, mode="MIX"):
        x = self.n("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.link(f, x.inputs[0])
        self.link(a, x.inputs[6])
        self.link(b, x.inputs[7])
        return x.outputs[2]

    def shade(self, c, k, f=1.0):
        return self.mix(c, k, f, "MULTIPLY")

    def lerp(self, a, b, f):
        return self.add(a, self.mul(self.sub(b, a), f))

    def edge(self, d=0.0025):
        """0 on flat areas, towards 1 on convex edges (occlusion measured inside the body)."""
        x = self.n("ShaderNodeAmbientOcclusion", samples=16, inside=True, only_local=True)
        x.inputs["Distance"].default_value = d
        return self.inv(x.outputs["AO"])

    def cavity(self, d=0.008):
        """0 in the open, towards 1 in corners and joints."""
        x = self.n("ShaderNodeAmbientOcclusion", samples=16)
        x.inputs["Distance"].default_value = d
        return self.inv(x.outputs["AO"])

    def image(self, path, coord, data=False, extension="REPEAT"):
        x = self.n("ShaderNodeTexImage", extension=extension, interpolation="Cubic")
        x.image = bpy.data.images.load(str(path), check_existing=True)
        x.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        self.link(coord, x.inputs[0])
        return x.outputs[0]

    def bump(self, h, dist, normal=None):
        x = self.n("ShaderNodeBump")
        x.inputs["Distance"].default_value, x.inputs["Strength"].default_value = dist, 1.0
        self.link(h, x.inputs["Height"])
        if normal is not None:
            self.link(normal, x.inputs["Normal"])
        return x.outputs[0]

    def out(self, color, rough, metal=0.0, normal=None):
        self.link(color, self.b.inputs["Base Color"])
        self.link(rough, self.b.inputs["Roughness"])
        self.link(metal, self.b.inputs["Metallic"])
        if normal is not None:
            self.link(normal, self.b.inputs["Normal"])
        self.m["bake"] = True
        return self.m


def cached(fn):
    def g(*a, **k):
        key = (fn.__name__, a, tuple(sorted(k.items())))
        if key not in _mats:
            _mats[key] = fn(*a, **k)
        return _mats[key]
    return g


def srgb(h):
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


RED, PETROL, CREAM, MUSTARD = srgb("#8E2A22"), srgb("#1F5A5E"), srgb("#E9DDC4"), srgb("#C9962E")


def _wood_layers(s, asset, size, tint, contrast, coord):
    maps = polyhaven.texture(asset, "4k", maps=("Diffuse", "nor_gl", "Rough"))
    c = s.scale(coord, (1 / size, 1 / size, 1))
    g = s.n("ShaderNodeGamma")
    s.link(s.image(maps["Diffuse"], c), g.inputs[0])
    g.inputs[1].default_value = contrast
    return s.shade(g.outputs[0], tint), s.image(maps["Rough"], c, True), s.image(maps["Diffuse"], c, True)


MAPLE = (0.56, 0.38, 0.20)


@cached
def walnut(name="nussbaum", inlay=None, track=False, tint=(0.285, 0.224, 0.180), contrast=1.75, wear=1.0, dirt=1.0, size=0.55, gloss=0.40,
           asset="black_walnut_veneer_02"):
    """
    Oiled walnut. inlay(s, u, v) -> mask of flush maple (u, v = layer L); track = polished running line along v = 0.
    """
    s = Sh(name)
    M = s.uv("M")
    col, scan, grain = _wood_layers(s, asset, size, tint, contrast, M)
    big = s.noise(0.16, 3, coord=M, stretch=(2.5, 1, 1), seed=3)
    col = s.mix(col, s.shade(col, (0.58, 0.50, 0.44)), s.ramp(big, 0.42, 0.75))
    fine = s.noise(0.0009, 3, 0.6, coord=M, stretch=(14, 1, 1), seed=6)
    if inlay:
        u, v, _ = s.xyz(s.uv("L"))
        k = inlay(s, u, v)
        light = s.shade(s.mix(MAPLE, tuple(x * 0.72 for x in MAPLE), s.noise(0.01, 5, coord=M, stretch=(5, 1, 1))), s.add(0.85, s.mul(fine, 0.3)))
        rim = s.mul(s.ramp(k, 0.02, 0.5), s.ramp(k, 0.98, 0.5))
        col = s.shade(s.mix(col, light, k), 0.35, s.mul(rim, 0.8))
    e = s.ramp(s.add(s.edge(0.0022), s.mul(s.sub(s.noise(0.011, 5), 0.5), 0.75)), 0.28, 0.8)
    c = s.ramp(s.add(s.cavity(0.007), s.mul(s.sub(s.noise(0.012, 4, seed=2), 0.5), 0.4)), 0.25, 0.95)
    col = s.mix(col, s.shade(col, (2.0, 1.85, 1.65)), s.mul(e, 0.6 * wear))
    col = s.mix(col, (0.010, 0.006, 0.0035), s.mul(c, 0.72 * dirt))
    # fingerprints and an unevenly rubbed oil finish
    hands = s.ramp(s.noise(0.03, 5, 0.6, distortion=1.2, seed=5), 0.4, 0.72)
    r = s.add(s.add(gloss, s.mul(s.sub(scan, 0.5), 0.25)), s.add(s.mul(hands, 0.12), s.mul(s.sub(fine, 0.5), 0.12)))
    r = s.lerp(s.add(r, s.mul(e, 0.12 * wear)), 0.78, s.mul(c, 0.7))
    h = s.add(grain, s.mul(fine, 0.35))
    if track:
        u, v, _ = s.xyz(s.uv("L"))
        line = s.mul(s.ramp(s.abs(s.add(v, s.mul(s.sub(s.noise(0.05, 2, seed=8), 0.5), 0.006))), 0.013, 0.002),
                     s.ramp(s.noise(0.02, 5, 0.65, coord=s.uv("L"), stretch=(6, 1, 1), seed=7), 0.3, 0.6))
        col = s.shade(col, (1.45, 1.38, 1.28), s.mul(line, 0.5))
        r = s.sub(r, s.mul(line, 0.12))
        scuff = s.mul(s.ramp(s.noise(0.0012, 2, 0.5, coord=s.uv("L"), stretch=(40, 1, 1), seed=9), 0.66, 0.74), s.ramp(s.abs(v), 0.02, 0.006))
        col = s.shade(col, (0.5, 0.46, 0.44), s.mul(scuff, 0.6))
    dents = s.ramp(s.noise(0.013, 2, seed=11), 0.64, 0.78)
    nor = s.bump(s.inv(dents), 0.00012 * wear, s.bump(h, 0.00010))
    return s.out(col, s.min(s.max(r, 0.2), 0.9), 0.0, nor)


@cached
def beech(name="buche", tint=(0.86, 0.66, 0.42), size=0.4, wear=1.0, contrast=1.35, asset="cherry_veneer", gloss=0.46):
    """Waxed beech: fine flecks along the grain, darkened by hands."""
    s = Sh(name)
    M = s.uv("M")
    col, scan, grain = _wood_layers(s, asset, size, tint, contrast, M)
    fleck = s.ramp(s.noise(0.0011, 1, 0.5, coord=M, stretch=(7, 1, 1), seed=1), 0.62, 0.72)
    col = s.shade(col, (0.62, 0.47, 0.34), s.mul(fleck, 0.6))
    hands = s.ramp(s.noise(0.035, 5, 0.6, distortion=1.0, seed=5), 0.38, 0.75)
    col = s.shade(col, (0.72, 0.62, 0.50), s.mul(hands, 0.6))
    e = s.ramp(s.add(s.edge(0.003), s.mul(s.sub(s.noise(0.01, 5), 0.5), 0.7)), 0.22, 0.75)
    c = s.ramp(s.add(s.cavity(0.007), s.mul(s.sub(s.noise(0.012, 4, seed=2), 0.5), 0.4)), 0.22, 0.9)
    col = s.shade(col, (0.70, 0.58, 0.46), s.mul(e, 0.7 * wear))
    col = s.mix(col, (0.05, 0.028, 0.013), s.mul(c, 0.7))
    r = s.add(s.add(gloss, s.mul(s.sub(scan, 0.5), 0.2)), s.mul(hands, 0.1))
    dents = s.ramp(s.noise(0.012, 2, seed=11), 0.62, 0.76)
    return s.out(col, s.lerp(r, 0.75, s.mul(c, 0.6)), 0.0, s.bump(s.inv(dents), 0.00016 * wear, s.bump(s.add(grain, s.mul(fleck, -0.3)), 0.00007)))


BRASS = (0.88, 0.62, 0.26)


@cached
def metal(name, color, rough=0.2, dark=(0.045, 0.028, 0.012), edge=1.18, tarnish=0.55, brushed=0.0, edge_d=0.0016, grime=1.0, hammer=None, hue=(0.60, 0.50, 0.40),
          dents=0.00003, cav=0.004):
    """
    Bare metal: bright rubbed edges, tarnish in clouds, dark joints, smudges in the roughness. brushed = depth of machining
    marks along u; hammer = (dent size, depth) for sheet that was raised by hand.
    """
    s = Sh(name)
    e = s.ramp(s.add(s.edge(edge_d), s.mul(s.sub(s.noise(0.006, 4), 0.5), 0.4)), 0.14, 0.5)
    c = s.ramp(s.add(s.cavity(cav), s.mul(s.sub(s.noise(0.008, 4), 0.5), 0.5)), 0.28, 0.85)
    patches = s.mul(s.ramp(s.noise(0.03, 6, 0.62), 0.40, 0.72), tarnish)
    fine = s.noise(0.003, 4, 0.6, seed=3)
    col = s.mix(color, tuple(x * k for x, k in zip(color, hue)), s.mul(patches, s.add(0.55, s.mul(fine, 0.9))))
    smudge = s.ramp(s.noise(0.02, 4, 0.55, distortion=1.6, seed=9), 0.42, 0.7)
    r = s.add(s.add(rough, s.mul(patches, 0.2)), s.add(s.mul(smudge, 0.10), s.mul(s.sub(fine, 0.5), 0.10)))
    nor = s.bump(s.noise(0.009, 3, seed=4), dents)
    if hammer:
        size, depth = hammer
        d = s.cells(size, feature="SMOOTH_F1", smooth=0.35)
        dish = s.mul(d, d)
        col = s.mix(col, s.shade(col, (0.55, 0.45, 0.38)), s.mul(s.ramp(d, 0.35, 0.8), 0.5 * tarnish))
        nor = s.bump(dish, depth, nor)
    col = s.mix(col, tuple(min(1, x * edge) for x in color), e)
    col = s.mix(col, dark, s.mul(c, 0.88 * grime))
    r = s.lerp(r, 0.7, s.mul(c, 0.8 * grime))
    r = s.lerp(r, rough * 0.8, s.mul(e, 0.7))
    # hairline scratches in all directions, only visible in the highlight
    x, y, z = s.xyz(s.P)
    for i, (sx, sy) in enumerate(((30, 1), (1, 30))):
        h = s.ramp(s.noise(0.0007, 1, 0.5, s.uv("M"), (sx, sy, 1), seed=20 + i), 0.70, 0.76)
        r = s.add(r, s.mul(h, 0.08))
    if brushed:
        nor = s.bump(s.noise(0.0006, 2, 0.5, s.uv("M"), (60, 1, 1)), brushed, nor)
    return s.out(col, s.max(s.min(r, 0.95), 0.05), s.inv(s.mul(c, 0.5 * grime)), nor)


def brass(**k): return metal("messing", BRASS, 0.17, tarnish=0.42, **k)
def brass_bright(): return metal("messing_blank", (0.90, 0.65, 0.29), 0.12, edge=1.08, tarnish=0.25, dark=(0.06, 0.035, 0.012))
def copper(**k): return metal("kupfer", (0.83, 0.40, 0.25), 0.20, tarnish=0.6, dark=(0.05, 0.022, 0.014), hue=(0.55, 0.40, 0.34), **k)
def steel(**k): return metal("stahl", (0.52, 0.52, 0.53), 0.26, edge=1.3, tarnish=0.35, dark=(0.03, 0.022, 0.016), hue=(0.75, 0.7, 0.64), **k)
def blued(): return metal("brueniert", (0.095, 0.10, 0.115), 0.33, edge=3.8, tarnish=0.35, dark=(0.012, 0.010, 0.009), hue=(0.9, 0.75, 0.6))


@cached
def enamel(name, color, rough=0.16, chips=1.0, under=(0.05, 0.038, 0.032), edge_d=0.0025, dirt=1.0, base="steel"):
    """Vitreous enamel or coach paint: chipped along the edges, dirt in the joints. base "wood" chips down to pale wood."""
    s = Sh(name)
    big, fine = s.noise(0.014, 3, 0.5, seed=1), s.noise(0.0022, 3, 0.6, seed=2)
    v = s.add(s.add(s.edge(edge_d), s.mul(s.sub(big, 0.5), 1.15)), s.mul(s.sub(fine, 0.5), 0.5))
    lo = 0.72 - 0.16 * (chips - 1)
    chip = s.ramp(v, lo, lo + 0.035) if chips else 0.0
    halo = s.ramp(v, lo - 0.1, lo) if chips else 0.0
    c = s.ramp(s.add(s.cavity(0.006), s.mul(s.sub(s.noise(0.009, 4, seed=5), 0.5), 0.6)), 0.3, 0.95)
    age = s.ramp(s.noise(0.05, 4, seed=6), 0.3, 0.75)
    col = s.mix(tuple(x * 0.88 for x in color), tuple(min(1, x * 1.07) for x in color), age)
    col = s.mix(col, tuple(x * 0.62 for x in color), s.mul(halo, 0.6))
    ground = s.mix((0.42, 0.27, 0.14), (0.25, 0.14, 0.07), fine) if base == "wood" else s.mix(under, (0.16, 0.055, 0.022), s.ramp(s.noise(0.003, 3, seed=8), 0.5, 0.75))
    col = s.mix(col, ground, chip)
    col = s.mix(col, tuple(x * 0.25 + 0.006 for x in color), s.mul(c, 0.6 * dirt))
    smudge = s.ramp(s.noise(0.018, 4, 0.55, distortion=2.0, seed=9), 0.45, 0.72)
    r = s.add(s.add(rough, s.mul(smudge, 0.13)), s.mul(s.noise(0.004, 3, seed=11), 0.05))
    r = s.lerp(r, 0.62, s.max(chip, s.mul(c, 0.7 * dirt)))
    nor = s.bump(s.noise(0.0018, 1, 0.3, seed=12), 0.00003)
    if chips:
        nor = s.bump(s.inv(chip), 0.0002, nor)
    return s.out(col, r, 0.0 if base == "wood" else s.mul(chip, 0.35), nor)


def red(**k): return enamel("lack_rot", RED, **k)
def petrol(**k): return enamel("lack_petrol", PETROL, **k)
def cream(**k): return enamel("emaille_creme", CREAM, **k)
def mustard(**k): return enamel("lack_senf", MUSTARD, **k)


@cached
def felt(name="filz", color=(0.045, 0.012, 0.012), rough=0.95, nap=0.00022):
    s = Sh(name)
    f = s.noise(0.0009, 4, 0.7)
    cloud = s.ramp(s.noise(0.02, 5, 0.6, seed=3), 0.35, 0.75)
    col = s.mix(tuple(x * 0.62 for x in color), tuple(x * 1.5 + 0.004 for x in color), f)
    col = s.mix(col, tuple(x * 1.25 + 0.02 for x in color), s.mul(cloud, 0.45))
    col = s.mix(col, tuple(x * 0.3 for x in color), s.ramp(s.cavity(0.005), 0.3, 0.9))
    return s.out(col, rough, 0.0, s.bump(f, nap))


@cached
def paint(name, color, rough=0.5, wear=0.6):
    """Printed or engraved-and-filled lettering, slightly worn."""
    s = Sh(name)
    w = s.ramp(s.noise(0.0025, 4, 0.65), 0.58, 0.75)
    return s.out(s.mix(color, tuple(x * 0.6 + 0.05 for x in color), s.mul(w, wear)), rough)


@cached
def raw(name, color=(0.8, 0.8, 0.8), rough=0.4, metallic=0.0, coat=0.0, transmission=0.0, ior=1.5, thickness=0.0, attenuation=None):
    """Material that is exported as it is (no bake)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    for k, v in (("Roughness", rough), ("Metallic", metallic), ("IOR", ior), ("Coat Weight", coat), ("Coat Roughness", 0.05), ("Transmission Weight", transmission)):
        b.inputs[k].default_value = v
    if attenuation:
        vol = m.node_tree.nodes.new("ShaderNodeVolumeAbsorption")
        vol.inputs["Color"].default_value = (*attenuation[0], 1)
        vol.inputs["Density"].default_value = 1 / attenuation[1]
        out = next(x for x in m.node_tree.nodes if x.type == "OUTPUT_MATERIAL")
        m.node_tree.links.new(vol.outputs[0], out.inputs["Volume"])
    if thickness:
        g = _gltf_group()
        gn = m.node_tree.nodes.new("ShaderNodeGroup")
        gn.node_tree = g
        gn.inputs["Thickness"].default_value = thickness
    return m


def _gltf_group():
    g = bpy.data.node_groups.get("glTF Material Output")
    if not g:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        for n in ("Occlusion", "Thickness"):
            g.interface.new_socket(n, in_out="INPUT", socket_type="NodeSocketFloat")
    return g


# ------------------------------------------------------------------------------------------------- bake and export


class Part:
    def __init__(self, name, px=1024, coat=None, ao=0.035, floor=False):
        """
        coat = (weight, roughness) puts a clear coat over the whole baked material; ao = reach of the baked occlusion;
        floor = the part always stands on something, nobody sees its underside.
        """
        blend.reset()
        _mats.clear()
        _screws.clear()
        _island[0] = 0
        seed(sum(map(ord, name)))
        self.name, self.px, self.coat, self.ao, self.floor, self.t = name, px, coat, ao, floor, time.time()
        self.items, self.pivots, self.shifts, self.poses = [], {}, {}, {}
        WORK.mkdir(parents=True, exist_ok=True)

    def add(self, o, mat, node=None, sharp=35.0):
        """mat: one material or a list for the slots of the mesh. node None = static."""
        if isinstance(o, (list, tuple)):
            return [self.add(x, mat, node, sharp) for x in o]
        self.items.append((o, mat if isinstance(mat, (list, tuple)) else [mat], node, sharp))
        return o

    def pivot(self, node, at):
        """Origin of a node that the view turns or moves itself."""
        self.pivots[node] = Vector(at)

    def pose(self, node, m):
        """Pose in which a moving node is baked, e.g. half open, so that no face in a joint counts as hidden. The file has it as modelled."""
        self.poses[node] = TO_BLENDER @ m @ TO_BLENDER.inverted()

    def shift(self, node, by):
        """Node that is modelled around its own origin and stands at `by` in the part (balls)."""
        self.shifts[node] = Vector(by)

    def finish(self, samples=24):
        groups = {}
        for o, mats, node, sharp in self.items:
            me = o.data
            me.transform(self.poses.get(node, Matrix()) @ TO_BLENDER)
            idx = np.zeros(len(me.polygons), np.int32)
            if len(mats) > 1:
                me.polygons.foreach_get("material_index", idx)
            me.materials.clear()
            for m in mats:
                me.materials.append(m)
            me.polygons.foreach_set("material_index", idx)
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(sharp))
            groups.setdefault((node, tuple(m.name for m in mats)), []).append(o)
        objs = []
        for (node, names), os_ in groups.items():
            o = join(os_)
            o["node"], o.name = node or "", f"{node or 'fest'}_{names[0]}"
            objs.append(o)
        self._cull([o for o in objs if all(m.get("bake") for m in o.data.materials)])
        for o in objs:
            t = o.modifiers.new("t", "TRIANGULATE")
            t.keep_custom_normals = True
            w = o.modifiers.new("w", "WEIGHTED_NORMAL")
            w.keep_sharp, w.weight = True, 60
            apply(o)
        baked = [o for o in objs if all(m.get("bake") for m in o.data.materials)]
        self.density = 0
        for o in objs:
            o.hide_render = o not in baked              # glass must not count as an occluder
        if baked:
            self._pack(baked)
            atlas = self._bake(baked, samples)
            for o in baked:
                o.data.materials.clear()
                o.data.materials.append(atlas)
                o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
        nodes = {}
        for o in objs:
            nodes.setdefault(o["node"], []).append(o)
        for node, os_ in nodes.items():
            o = join(os_)
            o.name = o.data.name = node or "fest"
            for lay in ("M", "L"):
                o.data.uv_layers.remove(o.data.uv_layers[lay])
            o.data.uv_layers["A"].name = "UVMap"
            del o["node"]
            if node in self.poses:
                o.data.transform(self.poses[node].inverted())
            if node in self.pivots:
                o["pivot"] = list(self.pivots[node])        # quantisation moves the origins, the view needs the point itself
                at = TO_BLENDER @ self.pivots[node]
                o.data.transform(Matrix.Translation(-at))
                o.location = at
            elif node in self.shifts:
                o.location = TO_BLENDER @ self.shifts[node]
        for name in [n for n in self.pivots if n not in nodes]:
            e = bpy.data.objects.new(name, None)
            bpy.context.scene.collection.objects.link(e)
            e.location = TO_BLENDER @ self.pivots[name]
        raw_glb = WORK / f"{self.name}.glb"
        out = blend.PUBLIC / "models" / "parts" / f"{self.name}.glb"
        out.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(raw_glb), export_format="GLB", export_yup=True, export_apply=True, export_tangents=False, export_extras=True)
        r = subprocess.run(["node", str(ROOT / "pipeline/parts/d_export.mjs"), str(raw_glb), str(out)], cwd=ROOT, check=True, capture_output=True, text=True)
        print(f"[{self.name}] {r.stdout.strip()}, {self.density * self.px / 100:.0f} px/cm, Knoten {sorted(n or 'fest' for n in nodes)}, {time.time() - self.t:.0f} s", flush=True)
        return out

    def _cull(self, objs):
        """Removes faces from which no ray gets out: they cost triangles and, worse, texels."""
        verts, tris = [], []
        for o in objs:
            k = len(verts)
            verts += [v.co.copy() for v in o.data.vertices]
            o.data.calc_loop_triangles()
            tris += [tuple(k + i for i in t.vertices) for t in o.data.loop_triangles]
        if self.floor:
            k = len(verts)
            verts += [Vector(c) for c in ((-1, -1, -0.0002), (1, -1, -0.0002), (1, 1, -0.0002), (-1, 1, -0.0002))]
            tris += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
        tree = BVHTree.FromPolygons(verts, tris, all_triangles=True)
        gold = math.pi * (3 - math.sqrt(5))
        dirs = []
        for i in range(160):
            z = 1 - (2 * i + 1) / 160
            dirs.append(Vector((math.sqrt(1 - z * z) * math.cos(gold * i), math.sqrt(1 - z * z) * math.sin(gold * i), z)))

        def free(p, n):
            q = p + n * 0.00004
            return tree.ray_cast(q, n)[0] is None or any(d.dot(n) > 0.06 and tree.ray_cast(q, d)[0] is None for d in dirs)
        gone = 0
        for o in objs:
            me = o.data
            seen = np.zeros(len(me.polygons), bool)
            for t in me.loop_triangles:
                if seen[t.polygon_index]:
                    continue
                a, b, c = (me.vertices[i].co for i in t.vertices)
                n = (b - a).cross(c - a)
                if n.length < 1e-14:
                    continue
                n.normalize()
                m = (a + b + c) / 3
                pts = [m, *(m.lerp(v, 0.93) for v in (a, b, c))]
                if max((a - b).length, (b - c).length, (c - a).length) > 0.02:
                    pts += [m.lerp((u + v) / 2, 0.93) for u, v in ((a, b), (b, c), (c, a))]
                seen[t.polygon_index] = any(free(p, n) for p in pts)
            if not seen.all():
                gone += int((~seen).sum())
                bm = bmesh.new()
                bm.from_mesh(me)
                bm.faces.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~seen)[0]], context="FACES")
                bm.to_mesh(me)
                bm.free()
        print(f"[{self.name}] {gone} verdeckte Flächen entfernt, {time.time() - self.t:.0f} s", flush=True)

    def _pack(self, objs):
        def area(layer):
            n = 0.0
            for o in objs:
                uv = np.empty(len(o.data.loops) * 2, np.float32)
                o.data.uv_layers[layer].data.foreach_get("uv", uv)
                t = uv.reshape(-1, 3, 2).astype(np.float64)
                a, b = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
                n += np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum()
            return n
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["A"]
        bpy.context.view_layer.objects.active = objs[0]
        before = area("A")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, margin_method="FRACTION", margin=3.5 / self.px, shape_method="CONCAVE")
        bpy.ops.object.mode_set(mode="OBJECT")
        self.density = math.sqrt(area("A") / before)

    def _bake(self, objs, samples):
        sc = bpy.context.scene
        blend.use_gpu(samples)
        sc.cycles.use_denoising = sc.cycles.use_adaptive_sampling = False
        n = self.px * 2 if self.px <= 1024 else self.px
        # no margin: that of one object would run over the islands of the others; save() spreads the edges instead
        sc.render.bake.margin, sc.render.bake.use_clear = 0, False
        imgs = {k: bpy.data.images.new(k, n, n, float_buffer=True, alpha=True) for k in ("base", "orm", "normal")}
        for i in imgs.values():
            i.colorspace_settings.name = "Non-Color"
            i.generated_color = (0, 0, 0, 0)
        taps = []
        for m in {m for o in objs for m in o.data.materials}:
            nt = m.node_tree
            b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
            out = next(x for x in nt.nodes if x.type == "OUTPUT_MATERIAL")
            tgt, em = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeEmission")
            ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
            ao.samples, ao.inputs["Distance"].default_value = 16, self.ao
            orm = nt.nodes.new("ShaderNodeCombineColor")
            nt.links.new(ao.outputs["AO"], orm.inputs[0])
            for k, name in ((1, "Roughness"), (2, "Metallic")):
                s = b.inputs[name]
                if s.is_linked:
                    nt.links.new(s.links[0].from_socket, orm.inputs[k])
                else:
                    orm.inputs[k].default_value = s.default_value
            col = b.inputs["Base Color"]
            if col.is_linked:
                base = col.links[0].from_socket
            else:
                c = nt.nodes.new("ShaderNodeRGB")
                c.outputs[0].default_value = col.default_value
                base = c.outputs[0]
            taps.append((nt, b, out, tgt, em, orm.outputs[0], base))
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.data.uv_layers.active = o.data.uv_layers["A"]
            o.data.uv_layers["A"].active_render = True
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        for key, img in imgs.items():
            sc.cycles.samples = samples if key != "normal" else max(8, samples // 4)
            for nt, b, out, tgt, em, orm, base in taps:
                tgt.image = img
                nt.nodes.active = tgt
                if key == "normal":
                    nt.links.new(b.outputs[0], out.inputs[0])
                else:
                    nt.links.new(base if key == "base" else orm, em.inputs[0])
                    nt.links.new(em.outputs[0], out.inputs[0])
            bpy.ops.object.bake(type="NORMAL" if key == "normal" else "EMIT")

        def save(key):
            a = np.empty(n * n * 4, np.float32)
            imgs[key].pixels.foreach_get(a)
            a = a.reshape(n, n, 4)[::-1]
            # spread the edge colours over the unused area, so that no mip level mixes in black
            near = distance_transform_edt(a[..., 3] < 0.5, return_distances=False, return_indices=True)
            a = a[near[0], near[1], :3]
            if n != self.px:
                k = n // self.px
                a = a.reshape(self.px, k, self.px, k, 3).mean((1, 3))
            if key == "normal":
                v = a * 2 - 1
                a = v / np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6) * 0.5 + 0.5
            a = np.clip(a, 0, 1)
            if key == "base":
                a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)
            f = WORK / f"{self.name}_{key}.png"
            Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(f)
            i = bpy.data.images.load(str(f), check_existing=False)
            i.colorspace_settings.name = "sRGB" if key == "base" else "Non-Color"
            return i
        m = bpy.data.materials.new(f"a_{self.name}")
        m.use_nodes = m.use_backface_culling = True
        m["px"] = self.px
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]

        def tex(key):
            x = nt.nodes.new("ShaderNodeTexImage")
            x.image = save(key)
            return x.outputs[0]
        nt.links.new(tex("base"), b.inputs["Base Color"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex("orm"), sep.inputs[0])
        nt.links.new(sep.outputs[1], b.inputs["Roughness"])
        nt.links.new(sep.outputs[2], b.inputs["Metallic"])
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = _gltf_group()
        nt.links.new(sep.outputs[0], gn.inputs["Occlusion"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex("normal"), nm.inputs["Color"])
        nt.links.new(nm.outputs[0], b.inputs["Normal"])
        if self.coat:
            b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = self.coat
        return m


# --------------------------------------------------------------------------------------------------------- preview


def studio(files, out, views=((30, 62), (-40, 70)), size=900, samples=96, target=None, dist=None, lens=70, extra=None, ground=True):
    """
    Renders exported (uncompressed) GLBs in studio light. files = [(name, position, yaw)]; views = (azimuth, polar) like the
    game camera: 0 looks from +Z, polar 90 is horizontal.
    """
    blend.reset()
    sc = bpy.context.scene
    for name, at, yaw in files:
        before = set(sc.objects)
        bpy.ops.import_scene.gltf(filepath=str(WORK / f"{name}.glb"))
        m = Matrix.Translation(TO_BLENDER @ Vector(at)) @ Matrix.Rotation(math.radians(yaw), 4, "Z")
        for o in [o for o in sc.objects if o not in before and o.parent is None]:
            o.matrix_world = m @ o.matrix_world
    if extra:
        extra(sc)
    bpy.context.view_layer.update()
    objs = [o for o in sc.objects if o.type == "MESH"]
    pts = np.array([o.matrix_world @ Vector(c) for o in objs for c in o.bound_box])
    lo, hi = pts.min(0), pts.max(0)
    blend.use_gpu(samples)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    env = w.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(polyhaven.hdri("brown_photostudio_02", "2k")))
    w.node_tree.links.new(env.outputs[0], w.node_tree.nodes["Background"].inputs[0])
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
        fm = bpy.data.materials.new("boden")
        fm.use_nodes = True
        fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.17, 0.14, 1)
        fm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.5
        bpy.context.object.data.materials.append(fm)
    c = Vector((lo + hi) / 2) if target is None else TO_BLENDER @ Vector(target)
    ext = float(np.linalg.norm(hi - lo))
    d = dist or ext * lens / 36 * 1.15
    key = bpy.data.lights.new("k", "AREA")
    key.energy, key.size, key.color = 22 * ext * ext + 1.5, ext * 0.9, (1, 0.9, 0.78)
    ko = bpy.data.objects.new("k", key)
    ko.location = c + Vector((-1.1, -1.0, 1.7)) * ext * 1.6
    ko.rotation_euler = (c - ko.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(ko)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens, cam.data.clip_start = lens, 0.01
    cam.data.dof.use_dof, cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = True, d, 14
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.view_settings.view_transform, sc.view_settings.look = "AgX", "AgX - Medium High Contrast"
    SHOTS.mkdir(parents=True, exist_ok=True)
    ims = []
    for i, (az, po) in enumerate(views):
        a, q = math.radians(az), math.radians(po)
        cam.location = c + Vector((math.sin(a) * math.sin(q), -math.cos(a) * math.sin(q), math.cos(q))) * d
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        f = WORK / f"_studio{i}.png"
        sc.render.filepath = str(f)
        bpy.ops.render.render(write_still=True)
        ims.append(Image.open(f).convert("RGB"))
    s = Image.new("RGB", (size * len(ims), size))
    for i, im in enumerate(ims):
        s.paste(im, (i * size, 0))
    dst = SHOTS / f"{out}.jpg"
    s.save(dst, quality=92)
    print(f"[studio] {dst}", flush=True)


def main(parts, previews):
    """python a_x.py [name …] [--nur-bild|--ohne-bild]: builds the named parts (default: all) and renders their previews."""
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    names = args or list(parts)
    if "--nur-bild" not in sys.argv:
        for n in names:
            parts[n]()
    if "--ohne-bild" not in sys.argv:
        for n in names:
            if n in previews:
                previews[n]()
