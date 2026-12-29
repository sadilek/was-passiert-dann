"""
Modelling kit of family C (electric parts): shapes, layered materials, atlas bake, export and studio preview.

Everything is modelled in the coordinates of the game (metres, Y up, +X forward, +Z towards the camera). `Part.finish()`
converts to Blender's Z-up space, bakes all layered materials into one atlas (base colour, normal, ORM) and exports.

    p = Part("schalter", tex=1024)
    p.add(box((0.1, 0.02, 0.07), at=(0, 0.01, 0), bevel=0.002), wood())
    p.add(lathe([...]), brass(), node="hebel")        # node = sim body or a node that the view animates
    p.finish()
"""
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))

import bpy
import bmesh  # noqa: E402 - only importable after bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

from lib import blend, polyhaven

TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
FONT = ROOT / "src" / "ui" / "fonts" / "federo.woff2"
WORK = ROOT / "pipeline" / "work" / "c"
WORK.mkdir(parents=True, exist_ok=True)
_rng = np.random.default_rng(7)

# ---------------------------------------------------------------------------------------------------------- shapes


def _obj(me: bpy.types.Mesh, name="o") -> bpy.types.Object:
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def _apply_uv(me, a, m):
    """a = atlas charts in metres, m = metres along the grain (u) and across it (v)."""
    for n, d in (("A", a), ("M", m)):
        lay = me.uv_layers.get(n) or me.uv_layers.new(name=n)
        lay.data.foreach_set("uv", np.asarray(d, np.float32).ravel())


def project_uv(o, grain=0):
    """Planar charts along the dominant axis of every face."""
    me = o.data
    co = np.empty(len(me.vertices) * 3, np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    vi = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", vi)
    nor = np.empty(len(me.polygons) * 3, np.float64)
    me.polygons.foreach_get("normal", nor)
    tot = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", tot)
    nor = nor.reshape(-1, 3)
    ax = np.abs(nor).argmax(1)
    sg = np.take_along_axis(nor, ax[:, None], 1)[:, 0] > 0
    f = np.repeat(np.arange(len(tot)), tot)
    p = co[vi]
    u, v = np.zeros(len(vi)), np.zeros(len(vi))
    off = _rng.random(2)
    for k in range(3):
        rest = [i for i in range(3) if i != k]
        a, b = (grain, [i for i in rest if i != grain][0]) if grain in rest else rest
        s = ax[f] == k
        u[s], v[s] = p[s, a], p[s, b]
    m = np.stack([u + off[0], v + off[1]], 1)
    # Opposite sides lie far apart, so they are never taken for one chart.
    a = np.stack([u + (ax[f] * 2 + sg[f]) * 50, v], 1)
    _apply_uv(me, a, m)
    return o


def box(size, at=(0, 0, 0), bevel=0.0015, seg=2, grain=None, rot=None):
    """rot = (axis, degrees) about the centre."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector([v.co[i] * size[i] for i in range(3)])
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("box")
    bm.to_mesh(me)
    bm.free()
    o = project_uv(_obj(me), int(np.argmax(size)) if grain is None else grain)
    return place(o, at, rot)


def place(o, at=(0, 0, 0), rot=None, scale=None):
    m = Matrix.Translation(at)
    for r in ([] if rot is None else rot if isinstance(rot, list) else [rot]):
        m = m @ Matrix.Rotation(math.radians(r[1]), 4, Vector(r[0]) if not isinstance(r[0], str) else Vector([c == r[0] for c in "xyz"]))
    if scale:
        m = m @ Matrix.Diagonal((*scale, 1))
    o.data.transform(m)
    return o


def aim(o, at, direction):
    """Turns local +Y to `direction` and moves the object to `at`."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(direction))
    o.data.transform(Matrix.Translation(at) @ q.to_matrix().to_4x4())
    return o


def copy(o, at=(0, 0, 0), rot=None, scale=None):
    return place(_obj(o.data.copy()), at, rot, scale)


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
        for k in range(seg + 1):
            q = a1 + da * k / seg
            out.append((cen[0] + rr * math.cos(q), cen[1] + rr * math.sin(q)))
    return out


def lathe(profile, at=(0, 0, 0), direction=(0, 1, 0), seg=48, fil=4, grain="around", arc=360.0, smooth_uv=False):
    """
    Surface of revolution about +Y. profile = [(radius, height[, fillet])] from bottom to top along the outside; a closed
    solid starts and ends at radius 0. grain "around" (turned metal) or "axis" (turned wood).
    """
    pr = np.array(fillet(profile, fil))
    keep = np.r_[True, np.linalg.norm(np.diff(pr, axis=0), axis=1) > 1e-6]
    pr = pr[keep]
    n = len(pr)
    closed = arc >= 360
    k = seg if closed else seg + 1
    th = np.arange(k) * math.radians(arc) / seg
    verts = [(r * math.cos(t), h, -r * math.sin(t)) for r, h in pr for t in th]
    d = np.diff(pr, axis=0)
    ln = np.r_[0, np.cumsum(np.linalg.norm(d, axis=1))]
    flat = np.abs(d[:, 0]) > np.abs(d[:, 1]) * (1.6 if not smooth_uv else 1e9)      # disc-like rings unwrap as discs
    run = np.r_[0, np.cumsum(flat[1:] != flat[:-1])]
    rmean = {q: max(pr[:-1][run == q, 0].mean(), pr[1:][run == q, 0].mean(), 1e-4) for q in set(run)}
    faces, a, m = [], [], []
    off = _rng.random(2)
    for j in range(n - 1):
        for i in range(seg):
            i2 = (i + 1) % k
            t0, t1 = math.radians(arc) * i / seg, math.radians(arc) * (i + 1) / seg
            c = [(j, i, t0), (j, i2, t1), (j + 1, i2, t1), (j + 1, i, t0)]
            if pr[j, 0] < 1e-6:
                c = [c[0], c[2], c[3]]
            elif pr[j + 1, 0] < 1e-6:
                c = c[:3]
            faces.append([q * k + w for q, w, _ in c])
            for q, _, t in c:
                r = pr[q, 0]
                if flat[j]:
                    a.append((r * math.cos(t) + 50 * (run[j] + 1), r * math.sin(t)))
                else:
                    a.append((t * rmean[run[j]] + 50 * (run[j] + 1), ln[q]))
                au = t * max(r, 1e-4) if not flat[j] else t * 0.02
                m.append((ln[q] + off[0], t * pr[:, 0].max() + off[1]) if grain == "axis" else (au + off[0], ln[q] + off[1]))
    me = bpy.data.meshes.new("lathe")
    # weld poles
    me.from_pydata(verts, [], faces)
    _apply_uv(me, a, m)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bm.to_mesh(me)
    bm.free()
    return aim(_obj(me), at, direction)


def cyl(r, h, at=(0, 0, 0), direction=(0, 1, 0), bevel=0.001, seg=32, **kw):
    """Cylinder whose base centre is `at`."""
    return lathe([(0, 0), (r, 0, bevel), (r, h, bevel), (0, h)], at, direction, seg, 3, **kw)


def ring(R, r, at=(0, 0, 0), direction=(0, 1, 0), seg=64, sides=12, squash=1.0):
    """Torus."""
    pts = [(R * math.cos(t), 0, -R * math.sin(t)) for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    return aim(tube(pts, r, sides, closed=True, squash=squash), at, direction)


def spline(pts, n=48, closed=False):
    """Catmull-Rom through the points."""
    p = [np.array(q, float) for q in pts]
    m = len(p)
    out = []
    segs = m if closed else m - 1
    per = max(2, n // segs)
    for i in range(segs):
        g = lambda k: p[k % m] if closed else p[min(max(k, 0), m - 1)]
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for k in range(per):
            t = k / per
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    if not closed:
        out.append(tuple(p[-1]))
    return out


def tube(path, r, sides=10, closed=False, caps=True, squash=1.0, shape=None, chart=0.16):
    """Sweep along a path. r = radius or one radius per point; shape = [(x, y)] replaces the circle."""
    P = np.array(path, float)
    n = len(P)
    R = np.broadcast_to(np.asarray(r, float), (n,))
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    u = np.cross(T[0], [0, 1, 0])
    if np.linalg.norm(u) < 1e-3:
        u = np.cross(T[0], [1, 0, 0])
    u /= np.linalg.norm(u)
    U = [u]
    for i in range(1, n):
        ax = np.cross(T[i - 1], T[i])
        s = np.linalg.norm(ax)
        v = U[-1]
        if s > 1e-9:
            v = np.array(Matrix.Rotation(math.atan2(s, T[i - 1] @ T[i]), 3, Vector(ax / s)) @ Vector(v))
        v = v - T[i] * (v @ T[i])
        U.append(v / np.linalg.norm(v))
    U = np.array(U)
    if closed:                                                      # spread the residual twist
        q = U[-1] - T[0] * (U[-1] @ T[0])
        q /= np.linalg.norm(q)
        w = np.cross(T[0], U[0])
        res = math.atan2(q @ w, q @ U[0])
        for i in range(n):
            U[i] = np.array(Matrix.Rotation(-res * i / n, 3, Vector(T[i])) @ Vector(U[i]))
    V = np.cross(T, U)
    circ = shape or [(math.cos(t), math.sin(t) * squash) for t in np.linspace(0, 2 * math.pi, sides, endpoint=False)]
    k = len(circ)
    verts = [tuple(P[i] + R[i] * (c[0] * U[i] + c[1] * V[i])) for i in range(n) for c in circ]
    ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[P, P[:1]], axis=0), axis=1))]
    per = np.r_[0, np.cumsum([math.dist(circ[i], circ[(i + 1) % k]) for i in range(k)])] * max(R.mean(), 1e-5)
    faces, a, m = [], [], []
    off = _rng.random(2)
    part, start = 0, 0.0                                             # long tubes are cut into charts that fit the atlas
    for i in range(n if closed else n - 1):
        if ln[i + 1] - start > chart:
            part, start = part + 1, ln[i]
        for j in range(k):
            i2, j2 = (i + 1) % n, (j + 1) % k
            faces.append([i * k + j, i * k + j2, i2 * k + j2, i2 * k + j])
            uv = [(ln[i], per[j]), (ln[i], per[j + 1]), (ln[i + 1], per[j + 1]), (ln[i + 1], per[j])]
            a += [(x - start, y + part * 7) for x, y in uv]
            m += [(x + off[0], y + off[1]) for x, y in uv]
    if caps and not closed:
        for i, rev in ((0, True), (n - 1, False)):
            f = [i * k + j for j in range(k)]
            c = list(circ)
            if rev:
                f, c = f[::-1], c[::-1]
            faces.append(f)
            uv = [(x * R[i] - 100 - 50 * rev, y * R[i]) for x, y in c]
            a += uv
            m += uv
    me = bpy.data.meshes.new("tube")
    me.from_pydata(verts, [], faces)
    _apply_uv(me, a, m)
    bm = bmesh.new()
    bm.from_mesh(me)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return _obj(me)


def _curve_to_obj(cu, plane, at, grain, rot):
    tmp = bpy.data.objects.new("c", cu)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    # curve lies in XY with +Z normal; plane says where that goes
    m = {"xy": Matrix.Identity(4), "xz": Matrix.Rotation(-math.pi / 2, 4, "X"),
         "zy": Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))}[plane]
    me.transform(m)
    me.materials.clear()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    return place(project_uv(_obj(me), grain), at, rot)


def plate(outline, thick, at=(0, 0, 0), plane="xz", bevel=0.0008, holes=(), grain=0, rot=None, res=2):
    """
    Flat plate from a 2D outline [(a, b)] centred on `at` in its thickness. Planes: 'xz' lies on the table (a = x, b = −z),
    'xy' faces the camera, 'zy' faces +X (a = −z).
    """
    cu = bpy.data.curves.new("p", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    bevel = min(bevel, thick * 0.49)
    cu.extrude = thick / 2 - bevel
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    cu.offset = -bevel
    for loop in (outline, *holes):
        s = cu.splines.new("POLY")
        s.points.add(len(loop) - 1)
        for p, q in zip(s.points, loop):
            p.co = (q[0], q[1], 0, 1)
        s.use_cyclic_u = True
    return _curve_to_obj(cu, plane, at, grain, rot)


def strip(path, t, width, at=(0, 0, 0), plane="xy", bevel=0.0002, rot=None):
    """Bent sheet metal: 2D centre line, thickness t, extruded by `width` across the plane."""
    P = np.array(path, float)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    N = np.stack([-T[:, 1], T[:, 0]], 1) * t / 2
    return plate([tuple(x) for x in np.r_[P + N, (P - N)[::-1]]], width, at, plane, bevel, rot=rot, res=1)


def text(s, size, at=(0, 0, 0), plane="xy", thick=0.0004, bevel=0.0, rot=None, weight=0.0, spacing=1.0):
    cu = bpy.data.curves.new("t", "FONT")
    cu.font = bpy.data.fonts.load(str(FONT), check_existing=True)
    cu.body = s
    cu.size = size
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.extrude = thick / 2
    cu.offset = weight
    cu.space_character = spacing
    cu.resolution_u = 3
    cu.bevel_depth = bevel
    return _curve_to_obj(cu, plane, at, 0, rot)


def mesh(verts, faces, grain=0):
    """Free-form mesh with planar charts. Faces are turned outwards."""
    me = bpy.data.meshes.new("m")
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return project_uv(_obj(me), grain)


def loft(loops, grain=0, caps=True):
    """Closed skin over 3D loops of equal length, from the first to the last."""
    k = len(loops[0])
    v = [p for lo in loops for p in lo]
    f = [[i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j] for i in range(len(loops) - 1) for j in range(k)]
    if caps:
        f += [list(range(k))[::-1], [(len(loops) - 1) * k + j for j in range(k)]]
    return mesh(v, f, grain)


def at_y(outline, y):
    """2D outline (a = x, b = z) as a horizontal 3D loop."""
    return [(a, y, b) for a, b in outline]


def sheet(fn, nu, nv, t):
    """Thin shell of thickness t behind the surface fn(u, v), u and v in 0…1. Charts follow the arc lengths."""
    u, v = np.linspace(0, 1, nu), np.linspace(0, 1, nv)
    P = np.array([[fn(a, b) for b in v] for a in u], float)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
    Q = P - N * t
    lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
    lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]
    verts = [tuple(p) for p in P.reshape(-1, 3)] + [tuple(p) for p in Q.reshape(-1, 3)]
    n = nu * nv
    faces, uv = [], []

    def quad(c, back):
        c = c[::-1] if back else c
        faces.append([i * nv + j + n * b for i, j, b in c])
        uv.extend((lu[i] + 50 * back, lv[j]) for i, j, b in c)
    for i in range(nu - 1):
        for j in range(nv - 1):
            quad([(i, j, 0), (i + 1, j, 0), (i + 1, j + 1, 0), (i, j + 1, 0)], False)
            quad([(i, j, 1), (i + 1, j, 1), (i + 1, j + 1, 1), (i, j + 1, 1)], True)
    rim = [(i, 0) for i in range(nu)] + [(nu - 1, j) for j in range(1, nv)] + [(i, nv - 1) for i in range(nu - 2, -1, -1)] + [(0, j) for j in range(nv - 2, 0, -1)]
    s = 0.0
    for (a, b), (c, d) in zip(rim, rim[1:] + rim[:1]):
        ln = float(np.linalg.norm(P[a, b] - P[c, d]))
        faces.append([a * nv + b, a * nv + b + n, c * nv + d + n, c * nv + d])
        uv.extend([(s, 200), (s, 200 + t), (s + ln, 200 + t), (s + ln, 200)])
        s += ln
    me = bpy.data.meshes.new("sheet")
    me.from_pydata(verts, [], faces)
    _apply_uv(me, uv, uv)
    return _obj(me)


def warp(o, fn):
    """Moves every vertex: fn(x, y, z) -> (x, y, z)."""
    for v in o.data.vertices:
        v.co = fn(*v.co)
    return o


def gear(r, teeth, depth=0.0022, bore=0.0):
    """Outline of a spur gear with trapezoid teeth."""
    out = []
    for i in range(teeth):
        a = 2 * math.pi / teeth
        for f, q in ((-0.30, r - depth), (-0.16, r), (0.16, r), (0.30, r - depth)):
            t = (i + f) * a
            out.append((q * math.cos(t), q * math.sin(t)))
    return out


def print_uv(o, centre, u, v, w, h):
    """Maps an image (0…1) of w × h metres onto the object: UV set M for `printed`."""
    me = o.data
    c, u, v = np.array(centre, float), np.array(u, float), np.array(v, float)
    co = np.array([me.vertices[lo.vertex_index].co for lo in me.loops]) - c
    me.uv_layers["M"].data.foreach_set("uv", np.stack([co @ u / w + 0.5, co @ v / h + 0.5], 1).astype(np.float32).ravel())
    return o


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
    if len(objs) == 1:
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return objs[0]


def cut(o, *tools, bevel=0.0, grain=0, seg=2):
    """Boolean difference, then an optional bevel of the sharp edges and fresh planar charts."""
    bpy.context.view_layer.objects.active = o
    for t in tools:
        m = o.modifiers.new("b", "BOOLEAN")
        m.operation, m.object, m.solver = "DIFFERENCE", t, "EXACT"
        bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(t)
    if bevel:
        m = o.modifiers.new("v", "BEVEL")
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, seg, "ANGLE", math.radians(40)
        bpy.ops.object.modifier_apply(modifier=m.name)
    return project_uv(o, grain)


_screw: dict = {}


def screw(at, direction=(0, 1, 0), r=0.0035, h=0.0014, dome=True):
    """Slotted screw head with random slot direction."""
    key = (round(r, 5), round(h, 5), dome)
    if key not in _screw or _screw[key] not in list(bpy.data.meshes):
        o = lathe([(0, -h), (r, -h), (r, h * 0.35, h * 0.25), (r * 0.72, h, h * 0.6), (0, h * 1.05 if dome else h)], seg=20, fil=3)
        o = cut(o, box((r * 2.4, h * 1.3, r * 0.3), (0, h * 0.95, 0), 0))
        _screw[key] = o.data
        _screw[key].use_fake_user = True
        bpy.data.objects.remove(o)
    o = _obj(_screw[key].copy())
    place(o, rot=("y", float(_rng.uniform(0, 180))))
    return aim(o, at, direction)


def rivet(at, direction=(0, 1, 0), r=0.002, h=0.0011):
    return lathe([(r, -h * 0.3), (r, h * 0.15), (r * 0.8, h * 0.75), (r * 0.4, h * 0.97), (0, h)], at, direction, seg=12)


# ------------------------------------------------------------------------------------------------------- materials

_mats: dict = {}


class Sh:
    """Small shader DSL. All lengths in metres."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        self.geo = self.n("ShaderNodeNewGeometry")
        self.P = self.geo.outputs["Position"]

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

    def math(self, op, a, b=0.0, clamp=False):
        x = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.link(a, x.inputs[0])
        self.link(b, x.inputs[1])
        return x.outputs[0]

    def mul(self, a, b): return self.math("MULTIPLY", a, b)
    def add(self, a, b): return self.math("ADD", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)
    def max(self, a, b): return self.math("MAXIMUM", a, b)
    def inv(self, a): return self.math("SUBTRACT", 1.0, a)

    def M(self):
        return self.n("ShaderNodeUVMap", uv_map="M").outputs[0]

    def scale(self, v, s):
        x = self.n("ShaderNodeVectorMath", operation="MULTIPLY")
        self.link(v, x.inputs[0])
        x.inputs[1].default_value = s
        return x.outputs[0]

    def noise(self, size, detail=4.0, rough=0.55, coord=None, stretch=(1, 1, 1), seed=0.0, distortion=0.0):
        x = self.n("ShaderNodeTexNoise", noise_dimensions="4D")
        self.link(self.scale(coord or self.P, tuple(1 / size / s for s in stretch)), x.inputs["Vector"])
        x.inputs["W"].default_value = seed
        x.inputs["Scale"].default_value = 1
        x.inputs["Detail"].default_value = detail
        x.inputs["Roughness"].default_value = rough
        x.inputs["Distortion"].default_value = distortion
        return x.outputs[0]

    def cells(self, size, coord=None, seed=0.0, feature="F1"):
        x = self.n("ShaderNodeTexVoronoi", voronoi_dimensions="3D", feature=feature)
        self.link(self.scale(coord or self.P, (1 / size,) * 3), x.inputs["Vector"])
        x.inputs["Scale"].default_value = 1
        # DISTANCE_TO_EDGE has no colour output
        return x.outputs["Distance"], next((o for o in x.outputs if o.name == "Color" and o.enabled), None)

    def ramp(self, v, lo, hi):
        x = self.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.link(v, x.inputs[0])
        if lo > hi:
            x.inputs[1].default_value, x.inputs[2].default_value = hi, lo
            return self.inv(x.outputs[0])
        x.inputs[1].default_value, x.inputs[2].default_value = lo, hi
        return x.outputs[0]

    def mix(self, a, b, f, mode="MIX"):
        x = self.n("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.link(f, x.inputs[0])
        self.link(a, x.inputs[6])
        self.link(b, x.inputs[7])
        return x.outputs[2]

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

    def bump(self, h, dist, normal=None):
        x = self.n("ShaderNodeBump")
        x.inputs["Distance"].default_value = dist
        x.inputs["Strength"].default_value = 1.0
        self.link(h, x.inputs["Height"])
        if normal is not None:
            self.link(normal, x.inputs["Normal"])
        return x.outputs[0]

    def out(self, color, rough, metal=0.0, normal=None, **extra):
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


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


RED, PETROL, CREAM, MUSTARD = hexc("#8E2A22"), hexc("#1F5A5E"), hexc("#E9DDC4"), hexc("#C9962E")


@cached
def metal(name, color, rough=0.25, dark=(0.05, 0.03, 0.015), edge=1.25, tarnish=0.55, brushed=0.0, dull=0.25, edge_d=0.002, grime=1.0):
    """
    Bare metal: bright worn edges, tarnish in patches and joints, smudges in the roughness. brushed = depth of the
    machining marks along the grain in metres.
    """
    s = Sh(name)
    e = s.ramp(s.add(s.edge(edge_d), s.mul(s.sub(s.noise(0.006, 3), 0.5), 0.35)), 0.12, 0.5)
    c = s.ramp(s.add(s.cavity(0.006), s.mul(s.sub(s.noise(0.01, 4), 0.5), 0.5)), 0.28, 0.8)
    patches = s.mul(s.ramp(s.noise(0.035, 5, 0.6), 0.42, 0.72), tarnish)
    fine = s.noise(0.0035, 4, 0.6, seed=3)
    smudge = s.ramp(s.noise(0.02, 3, 0.5, distortion=1.5, seed=9), 0.45, 0.7)
    tar = tuple(x * k for x, k in zip(color, (0.55, 0.45, 0.35)))
    col = s.mix(color, tar, s.mul(patches, s.add(0.6, s.mul(fine, 0.8))))
    col = s.mix(col, tuple(min(1, x * edge) for x in color), e)
    col = s.mix(col, dark, s.mul(c, 0.85 * grime))
    r = s.add(rough, s.mul(patches, dull))
    r = s.add(r, s.mul(smudge, 0.09))
    r = s.add(r, s.mul(s.sub(fine, 0.5), 0.12))
    r = s.lerp(r, 0.7, s.mul(c, 0.8 * grime))
    r = s.lerp(r, rough * 0.8, s.mul(e, 0.7))
    nor = s.bump(s.noise(0.008, 3, seed=4), 0.00004)
    if brushed:
        nor = s.bump(s.noise(0.0006, 2, 0.5, s.M(), (60, 1, 1)), brushed, nor)
    return s.out(col, s.math("MAXIMUM", r, 0.05), s.inv(s.mul(c, 0.55 * grime)), nor)


def brass(polish=1.0):
    return metal("messing", (0.80, 0.55, 0.22), 0.20 / polish, edge=1.2, tarnish=0.6, dark=(0.045, 0.028, 0.012))


def brass_bright():
    return metal("messing_blank", (0.88, 0.63, 0.27), 0.11, edge=1.1, tarnish=0.22, dark=(0.06, 0.035, 0.012), dull=0.15)


def chrome():
    return metal("chrom", (0.77, 0.78, 0.80), 0.05, edge=1.1, tarnish=0.06, dark=(0.04, 0.035, 0.03), dull=0.12, grime=0.8)


def nickel():
    return metal("nickel", (0.66, 0.63, 0.57), 0.18, edge=1.25, tarnish=0.3, dark=(0.04, 0.035, 0.03))


def steel(brushed=0.00004):
    return metal("stahl", (0.50, 0.50, 0.51), 0.30, edge=1.35, tarnish=0.35, dark=(0.03, 0.022, 0.016), brushed=brushed)


def blued():
    return metal("brueniert", (0.085, 0.09, 0.105), 0.34, edge=4.5, tarnish=0.3, dark=(0.012, 0.01, 0.009), dull=0.15)


def copper():
    return metal("kupfer", (0.80, 0.38, 0.22), 0.20, edge=1.2, tarnish=0.55, dark=(0.05, 0.022, 0.014))


def copper_wire():
    """Lacquered magnet wire."""
    return metal("kupferdraht", (0.62, 0.19, 0.075), 0.23, edge=1.35, tarnish=0.35, dark=(0.03, 0.01, 0.006))


@cached
def enamel(name, color, rough=0.14, chips=1.0, under=(0.045, 0.036, 0.032), orange=0.00003, edge_d=0.003, dirt=1.0, vary=0.12):
    """Vitreous enamel / car paint over sheet steel, chipped along the edges, grime in the joints."""
    s = Sh(name)
    e = s.edge(edge_d)
    big, fine = s.noise(0.014, 3, 0.5, seed=1), s.noise(0.0022, 3, 0.6, seed=2)
    v = s.add(s.add(e, s.mul(s.sub(big, 0.5), 1.15)), s.mul(s.sub(fine, 0.5), 0.5))
    lo = 0.65 - 0.12 * (chips - 1)
    chip = s.ramp(v, lo, lo + 0.035) if chips else 0.0
    halo = s.ramp(v, lo - 0.1, lo) if chips else 0.0
    c = s.ramp(s.add(s.cavity(0.007), s.mul(s.sub(s.noise(0.009, 4, seed=5), 0.5), 0.6)), 0.3, 0.95)
    age = s.ramp(s.noise(0.05, 4, seed=6), 0.3, 0.75)
    col = s.mix(tuple(x * (1 - vary) for x in color), tuple(min(1, x * (1 + vary * 0.6)) for x in color), age)
    col = s.mix(col, tuple(x * 0.62 for x in color), s.mul(halo, 0.6))
    col = s.mix(col, s.mix(under, (0.16, 0.055, 0.022), s.ramp(s.noise(0.003, 3, seed=8), 0.5, 0.75)), chip)
    col = s.mix(col, tuple(x * 0.25 + 0.006 for x in color), s.mul(c, 0.6 * dirt))
    smudge = s.ramp(s.noise(0.018, 4, 0.55, distortion=2.0, seed=9), 0.45, 0.72)
    r = s.add(s.add(rough, s.mul(smudge, 0.13)), s.mul(s.noise(0.004, 3, seed=11), 0.05))
    r = s.lerp(r, 0.62, s.max(chip, s.mul(c, 0.7 * dirt)))
    nor = s.bump(s.noise(0.0018, 1, 0.3, seed=12), orange)
    if chips:
        nor = s.bump(s.inv(chip), 0.00025, nor)
    return s.out(col, r, s.mul(chip, 0.35), nor)


def red(**k): return enamel("lack_rot", RED, **k)
def petrol(**k): return enamel("lack_petrol", PETROL, **k)
def cream(**k): return enamel("emaille_creme", CREAM, **k)
def mustard(**k): return enamel("lack_senf", MUSTARD, **k)
def black(**k): return enamel("lack_schwarz", (0.012, 0.012, 0.014), under=(0.10, 0.085, 0.07), **k)


@cached
def bakelite(name="bakelit", color=(0.032, 0.013, 0.008), rough=0.2):
    s = Sh(name)
    e = s.ramp(s.add(s.edge(0.002), s.mul(s.sub(s.noise(0.005, 3), 0.5), 0.5)), 0.2, 0.7)
    c = s.ramp(s.cavity(0.006), 0.3, 0.9)
    marble = s.ramp(s.noise(0.02, 5, 0.6, distortion=2.5), 0.45, 0.7)
    col = s.mix(color, tuple(x * 2.4 + 0.004 for x in color), s.mul(marble, 0.7))
    col = s.mix(col, tuple(x * 3 + 0.012 for x in color), s.mul(e, 0.6))
    col = s.mix(col, tuple(x * 0.4 for x in color), c)
    smudge = s.ramp(s.noise(0.016, 4, distortion=1.5, seed=3), 0.42, 0.7)
    r = s.lerp(s.add(s.add(rough, s.mul(smudge, 0.16)), s.mul(e, 0.15)), 0.7, c)
    return s.out(col, r, 0.0, s.bump(s.noise(0.01, 2), 0.00005))


@cached
def wood(asset="walnut_veneer", size=0.35, tint=(0.62, 0.50, 0.42), rough=(0.45, 0.14), wear=1.0, normal=0.8, name=None, sat=1.25):
    """Scanned veneer along the grain (UV set M), oiled: pale worn edges, dark joints, end grain not faked."""
    s = Sh(name or "holz")
    maps = polyhaven.texture(asset, "2k")
    # The fibres of the scan run along V, those of UV set M along U.
    sp = s.n("ShaderNodeSeparateXYZ")
    s.link(s.scale(s.M(), (1 / size, 1 / size, 1)), sp.inputs[0])
    cb = s.n("ShaderNodeCombineXYZ")
    s.link(sp.outputs[1], cb.inputs[0])
    s.link(sp.outputs[0], cb.inputs[1])
    uv = cb.outputs[0]

    def t(key, data=True):
        x = s.n("ShaderNodeTexImage")
        x.image = bpy.data.images.load(str(maps[key]), check_existing=True)
        x.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        s.link(uv, x.inputs[0])
        return x.outputs[0]
    h = s.n("ShaderNodeHueSaturation")
    h.inputs["Saturation"].default_value = sat
    s.link(t("Diffuse", False), h.inputs["Color"])
    col = s.mix(h.outputs[0], tint, 1.0, "MULTIPLY")
    e = s.ramp(s.add(s.edge(0.003), s.mul(s.sub(s.noise(0.01, 4), 0.5), 0.7)), 0.25, 0.8)
    c = s.ramp(s.add(s.cavity(0.01), s.mul(s.sub(s.noise(0.012, 4, seed=2), 0.5), 0.4)), 0.25, 0.9)
    pale = s.mix(col, (1.9, 1.75, 1.55), 1.0, "MULTIPLY")
    col = s.mix(col, pale, s.mul(e, 0.55 * wear))
    col = s.mix(col, (0.012, 0.007, 0.004), s.mul(c, 0.72))
    worn = s.ramp(s.noise(0.05, 4, seed=5), 0.4, 0.7)
    r = s.add(s.mul(t("Rough"), rough[0]), s.add(rough[1], s.mul(worn, 0.1)))
    r = s.lerp(s.add(r, s.mul(e, 0.15 * wear)), 0.75, s.mul(c, 0.7))
    nm = s.n("ShaderNodeNormalMap", uv_map="M")
    nm.inputs["Strength"].default_value = normal
    ns, nc = s.n("ShaderNodeSeparateColor"), s.n("ShaderNodeCombineColor")
    s.link(t("nor_gl"), ns.inputs[0])
    for a, b in ((0, 1), (1, 0), (2, 2)):
        s.link(ns.outputs[a], nc.inputs[b])
    s.link(nc.outputs[0], nm.inputs["Color"])
    dents = s.ramp(s.noise(0.012, 2, seed=7), 0.62, 0.78)
    return s.out(col, r, 0.0, s.bump(s.inv(dents), 0.00012 * wear, nm.outputs[0]))


@cached
def felt(name="filz", color=(0.045, 0.012, 0.012), rough=0.95):
    s = Sh(name)
    f = s.noise(0.0009, 4, 0.7)
    col = s.mix(tuple(x * 0.6 for x in color), tuple(x * 1.5 + 0.004 for x in color), f)
    col = s.mix(col, tuple(x * 0.3 for x in color), s.ramp(s.cavity(0.005), 0.3, 0.9))
    return s.out(col, rough, 0.0, s.bump(f, 0.0002))


@cached
def rubber(name="gummi", color=(0.016, 0.015, 0.015), rough=0.62):
    s = Sh(name)
    dust = s.ramp(s.noise(0.02, 5, 0.65), 0.45, 0.8)
    col = s.mix(color, tuple(x * 2.2 + 0.012 for x in color), s.mul(dust, 0.7))
    return s.out(col, s.add(rough, s.mul(dust, 0.15)), 0.0, s.bump(s.noise(0.0015, 3), 0.00004))


@cached
def porcelain(name="porzellan", color=(0.80, 0.77, 0.70)):
    s = Sh(name)
    c = s.ramp(s.cavity(0.006), 0.25, 0.9)
    crack = s.ramp(s.cells(0.006, feature="DISTANCE_TO_EDGE")[0], 0.0, 0.02)
    col = s.mix(color, tuple(x * k for x, k in zip(color, (0.6, 0.5, 0.36))), s.mul(s.inv(crack), 0.35))
    col = s.mix(col, (0.12, 0.09, 0.055), s.mul(c, 0.7))
    return s.out(col, s.lerp(0.1, 0.55, c), 0.0, s.bump(s.noise(0.01, 2), 0.00005))


@cached
def paint(name, color, rough=0.5, metallic=0.0):
    """Printed or engraved-and-filled lettering; slightly worn."""
    s = Sh(name)
    w = s.ramp(s.noise(0.0025, 4, 0.65), 0.58, 0.75)
    return s.out(s.mix(color, tuple(x * 0.6 + 0.05 for x in color), s.mul(w, 0.6)), rough, metallic, None)


@cached
def printed(name, path, rough=0.42, dirt=1.0, tint=(1, 1, 1)):
    """Image on UV set M (0…1), under a layer of age and grime. For dials and tin-toy prints."""
    s = Sh(name)
    x = s.n("ShaderNodeTexImage", extension="EXTEND")
    x.image = bpy.data.images.load(str(path), check_existing=False)
    s.link(s.M(), x.inputs[0])
    col = s.mix(x.outputs[0], tint, 1.0, "MULTIPLY")
    age = s.ramp(s.noise(0.03, 5, 0.6), 0.45, 0.8)
    col = s.mix(col, s.mix(col, (0.80, 0.66, 0.42), 1.0, "MULTIPLY"), s.mul(age, 0.6 * dirt))
    c = s.ramp(s.cavity(0.007), 0.3, 0.95)
    col = s.mix(col, (0.05, 0.034, 0.02), s.mul(c, 0.55 * dirt))
    return s.out(col, s.add(rough, s.mul(age, 0.12)), 0.0, s.bump(s.noise(0.003, 2), 0.00002))


@cached
def _use_gpu(samples):
    blend.use_gpu(samples)
    # Kernels made to measure take minutes to compile when several Blenders run; the generic ones are cached.
    bpy.context.preferences.addons["cycles"].preferences.kernel_optimization_level = "OFF"


def _is_glass(m):
    b = m.node_tree.nodes.get("Principled BSDF")
    return b is not None and b.inputs["Transmission Weight"].default_value > 0.2


def raw(name, color=(0.8, 0.8, 0.8), rough=0.4, metallic=0.0, coat=0.0, emission=None, strength=1.0, transmission=0.0, ior=1.45,
        thickness=0.0, alpha=1.0):
    """Material that is exported as it is (no bake); the view finds it by name."""
    # Compression merges materials that differ in nothing but their name, and then two circuits have one colour.
    rough += 0.001 * next((i for i, end in enumerate(("_a", "_b", "_aus"), 1) if name.startswith("kanal") and name.endswith(end)), 0)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, alpha)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    b.inputs["IOR"].default_value = ior
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.08
    if transmission:
        b.inputs["Transmission Weight"].default_value = transmission
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


@cached
def textured(name):
    """Exported as it is, with the images written by `save_maps`, on UV set A."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]

    def img(key, srgb):
        i = bpy.data.images.load(str(WORK / f"{name}_{key}.png"), check_existing=False)
        i.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        x = nt.nodes.new("ShaderNodeTexImage")
        x.image = i
        return x.outputs[0]
    nt.links.new(img("base", True), b.inputs["Base Color"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(img("orm", False), sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs["Roughness"])
    nt.links.new(sep.outputs[2], b.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(img("normal", False), nm.inputs["Color"])
    nt.links.new(nm.outputs[0], b.inputs["Normal"])
    return m


def save_maps(name, base, rough, metal, height, metre_per_px):
    """Writes base/orm/normal PNGs for `textured`. Arrays (h, w[, 3]), tileable; height in metres, row 0 = top."""
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * metre_per_px)
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * metre_per_px)
    n = np.stack([-gx, gy, np.ones_like(gx)], 2)
    n /= np.linalg.norm(n, axis=2)[..., None]
    for k, a in (("base", base), ("orm", np.stack([np.ones_like(rough), rough, metal], 2)), ("normal", n * 0.5 + 0.5)):
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(WORK / f"{name}_{k}.png")


def canvas(size, color):
    """Pillow image for prints, drawn at three times the final size."""
    from PIL import ImageDraw
    im = Image.new("RGB", (size * 3, size * 3), color)
    return im, ImageDraw.Draw(im)


def font(px):
    from PIL import ImageFont
    return ImageFont.truetype(str(FONT), int(px))


def save_print(im, name):
    f = WORK / f"druck_{name}.png"
    im.resize((im.width // 3, im.height // 3), Image.LANCZOS).save(f)
    return f


def tile_noise(shape, cells, seed):
    """Smooth periodic noise 0…1; cells = (rows, columns) of the random lattice."""
    from scipy.ndimage import map_coordinates
    g = np.random.default_rng(seed).random(cells)
    y, x = np.mgrid[0:shape[0], 0:shape[1]]
    return map_coordinates(g, [y * cells[0] / shape[0], x * cells[1] / shape[1]], order=3, mode="grid-wrap")


def kanal_stoff(): return raw("kanal_stoff", (0.86, 0.86, 0.86), 0.8)      # braided cloth; the view adds the weave from UV set A in metres
def kanal(): return raw("kanal", (0.86, 0.86, 0.86), 0.32, coat=0.6)
def kanal_glas(): return raw("kanal_glas", (0.8, 0.8, 0.8), 0.06, coat=1.0)
def kanal_aus(): return raw("kanal_aus", (0.86, 0.86, 0.86), 0.32, coat=0.6)
def kanal_glas_aus(): return raw("kanal_glas_aus", (0.8, 0.8, 0.8), 0.06, coat=1.0)


# --------------------------------------------------------------------------------------------- recurring components


def jewel(p, at, direction=(0, 1, 0), r=0.006, node=None, glas=None, bezel=None):
    """Pilot lamp: faceted glass jewel in a knurled brass bezel. Lights up in the channel colour when the channel is on."""
    p.add(lathe([(0, -0.002), (r * 1.55, -0.002), (r * 1.55, r * 0.35, r * 0.18), (r * 1.2, r * 0.62, r * 0.15), (r * 1.02, r * 0.5)], at, direction, 28),
          bezel or brass(), node)
    n = 10
    prof = [(r * 1.04, r * 0.3), (r * 1.0, r * 0.62), (r * 0.62, r * 1.02), (0, r * 1.12)]
    o = lathe(prof, at, direction, seg=n, fil=0)
    p.add(o, glas or kanal_glas(), node, sharp=10)


def feet(p, pts, r=0.006, h=0.003, node=None):
    for x, z in pts:
        p.add(cyl(r, h, (x, 0, z), bevel=0.0006, seg=20), felt(), node)


def star_plate(p, at, direction, up=(0, 1, 0), r=0.011, node=None):
    """Brass badge with a star: marks goal parts."""
    d, u = Vector(direction).normalized(), Vector(up)
    x = u.cross(d).normalized()
    u = d.cross(x)
    m = Matrix((x, u, d)).transposed().to_4x4()
    m.translation = Vector(at)
    parts = [(plate(circle(r, 40), 0.0014, plane="xy", bevel=0.0004), brass_bright()),
             (place(ring(r * 0.90, r * 0.07, direction=(0, 0, 1), seg=40, sides=6), (0, 0, 0.0007)), brass_bright()),
             (plate(circle(r * 0.86, 40), 0.0004, (0, 0, 0.0008), "xy", 0), petrol(chips=0)),
             (plate(star(r * 0.66), 0.0014, (0, 0, 0.0012), "xy", 0.0004), brass_bright())]
    for o, mat in parts:
        o.data.transform(m)
        p.add(o, mat, node)


def socket(p, at, direction, r=0.0065, node=None, mat=None):
    """Cable gland: brass nut, coloured collar. The cable of the channel starts here (see `anschluss` in the view)."""
    p.add(lathe([(0, 0), (r * 1.25, 0), (r * 1.25, r * 0.55, r * 0.12), (r * 0.95, r * 0.6), (0, r * 0.6)], at, direction, 6, 2), brass(), node, sharp=20)
    d = Vector(direction).normalized()
    p.add(lathe([(0, 0), (r * 0.82, 0), (r * 0.82, r * 0.9, r * 0.25), (r * 0.5, r * 1.1), (0, r * 1.1)], tuple(Vector(at) + d * r * 0.5), direction, 20), mat or kanal(), node)


# ------------------------------------------------------------------------------------------------- bake and export


def hide_underside(me):
    """Faces that lie on the table are never seen and would only waste texture space."""
    bm = bmesh.new()
    bm.from_mesh(me)
    dead = [f for f in bm.faces if f.normal.z < -0.98 and max(v.co.z for v in f.verts) < 0.0045]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bm.to_mesh(me)
    bm.free()


def hide_inside(objs, table=False, covers=()):
    """
    Deletes faces that no ray from outside can reach (joints, inner skins). They would waste triangles and texture space.
    table: the part stands on it, no camera ever looks from below. covers: other objects that are always in the way.
    """
    from mathutils.bvhtree import BVHTree
    verts, faces = [], []
    for o in [*objs, *covers]:
        k = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        faces += [[k + i for i in f.vertices] for f in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    lo, hi = np.min(verts, axis=0) - 0.02, np.max(verts, axis=0) + 0.02
    n = 260                                                          # even spread over the sphere, in an order that covers it early
    i = (np.arange(n) * 97) % n
    z, a = 1 - (2 * i + 1) / n, i * math.pi * (3 - math.sqrt(5))
    rays = [Vector((math.sqrt(1 - q * q) * math.cos(w), math.sqrt(1 - q * q) * math.sin(w), q)) for q, w in zip(z, a)]
    before = after = 0

    def seen(f):
        c, nor = f.calc_center_median(), f.normal
        vs = [v.co for v in f.verts]
        pts = [c] + [c.lerp(v, 0.97) for v in vs]
        if f.calc_area() > 2e-5:                                     # large faces may be covered in the middle and free at the edge
            pts += [c.lerp(v, q) for v in vs for q in (0.35, 0.7)]
            pts += [c.lerp(a.lerp(b, w), 0.985) for a, b in zip(vs, vs[1:] + vs[:1]) for w in (0.2, 0.4, 0.6, 0.8)]
        for q in pts:
            q = q + nor * 2e-5
            for d in rays:
                if table and d.z < 0:                                # lower than 2 cm no camera goes, so where is the ray by then?
                    r = max(0.0, (q.z - 0.02) / -d.z)
                    if lo[0] < q.x + d.x * r < hi[0] and lo[1] < q.y + d.y * r < hi[1]:
                        continue
                if d.dot(nor) > 0.03 and tree.ray_cast(q, d, 2.0)[0] is None:
                    return True
        return False
    for o in objs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        dead = [f for f in bm.faces if not seen(f)]
        before, after = before + len(bm.faces), after + len(bm.faces) - len(dead)
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(o.data)
        bm.free()
    print(f"  innen verdeckt: {before} -> {after} Flächen", flush=True)


class Part:
    def __init__(self, name, tex=1024, normal_tex=None):
        blend.reset()
        _mats.clear()
        _screw.clear()
        global _rng
        _rng = np.random.default_rng(sum(map(ord, name)))
        self.name, self.tex, self.normal_tex = name, tex, normal_tex or tex
        self.items = []
        self.pivots = {}
        self.parents = {}
        self.cull = False                                           # drop faces that nobody can see
        self.covers = ()                                            # nodes that always hide the same faces, whatever they do
        self.apart = ()                                             # nodes that must not cast occlusion on the others (variants)

    def add(self, o, mat, node=None, density=1.0, sharp=35.0):
        """node None = static. density = texel density relative to the rest."""
        if isinstance(o, (list, tuple)):
            return [self.add(x, mat, node, density, sharp) for x in o]
        self.items.append((o, mat, node, density, sharp))
        return o

    def pivot(self, node, at, parent=None):
        """Origin of a node that the view turns itself, optionally as a child of another node."""
        self.pivots[node] = Vector(at)
        self.parents[node] = parent

    def finish(self, samples=32, bake=True):
        groups = {}
        for o, mat, node, density, sharp in self.items:
            o.data.transform(TO_BLENDER)
            me = o.data
            if node is None:
                hide_underside(me)
            me.materials.clear()
            me.materials.append(mat)
            me.polygons.foreach_set("material_index", np.zeros(len(me.polygons), np.int32))
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(sharp))
            if density != 1:
                lay = me.uv_layers["A"].data
                a = np.empty(len(lay) * 2, np.float32)
                lay.foreach_get("uv", a)
                lay.foreach_set("uv", a * density)
            groups.setdefault((node, mat), []).append(o)
        if self.cull:
            solid = [(o, node) for o, mat, node, *_ in self.items if not _is_glass(mat)]
            fixed = {None, *self.covers}
            for n in sorted({node for _, node in solid}, key=str):
                hide_inside([o for o, node in solid if node == n], n in fixed, [o for o, node in solid if node != n and {node, n} <= fixed])
            for key, os_ in list(groups.items()):
                groups[key] = [o for o in os_ if len(o.data.polygons)]
                if not groups[key]:
                    del groups[key]
        objs = []
        for (node, mat), os_ in groups.items():
            o = join(os_)
            o["node"] = node or ""
            o.name = f"{node or 'fest'}_{mat.name}"
            bpy.context.view_layer.objects.active = o
            t = o.modifiers.new("t", "TRIANGULATE")
            t.keep_custom_normals = True
            w = o.modifiers.new("w", "WEIGHTED_NORMAL")
            w.keep_sharp, w.weight = True, 60
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            for md in list(o.modifiers):
                bpy.ops.object.modifier_apply(modifier=md.name)
            objs.append(o)
        baked = [o for o in objs if o.data.materials[0].get("bake")]
        tris = sum(len(o.data.polygons) for o in objs)
        for o in sorted(objs, key=lambda o: -len(o.data.polygons))[:7]:
            print(f"  {len(o.data.polygons):6d} Dreiecke {o.name}", flush=True)
        self._pack(baked)
        if bake:
            away = {n: Matrix.Translation((2.0 * (i + 1), 0, 0)) for i, n in enumerate(self.apart)}
            for o in objs:
                if o["node"] in away:
                    o.data.transform(away[o["node"]])
            clear = [o for o in objs if o not in baked and _is_glass(o.data.materials[0])]
            for o in clear:                                          # a watch glass must not darken the dial below it
                o.hide_render = True
            atlas = self._bake(baked, samples)
            for o in clear:
                o.hide_render = False
            for o in objs:
                if o["node"] in away:
                    o.data.transform(away[o["node"]].inverted())
            for o in baked:
                o.data.materials[0] = atlas
        # one object per node
        final = {}
        for o in objs:
            final.setdefault(o["node"], []).append(o)
        roots = {}
        for node, os_ in final.items():
            o = join(os_)
            o.name = o.data.name = node or "fest"
            for lay in ("M",) + (() if any(m.get("bake") or m.name == "atlas" for m in o.data.materials) else ()):
                if lay in o.data.uv_layers:
                    o.data.uv_layers.remove(o.data.uv_layers[lay])
            o.data.uv_layers["A"].name = "UVMap"
            roots[node] = o
        for node, at in self.pivots.items():
            if node not in roots:
                e = bpy.data.objects.new(node, None)
                bpy.context.scene.collection.objects.link(e)
                roots[node] = e
            # quantisation moves node origins, so the view reads this. Not "pivot": three's GLTFLoader shifts such nodes itself.
            roots[node]["gelenk"] = [float(x) for x in at]
            at = TO_BLENDER @ at
            if roots[node].data:
                roots[node].data.transform(Matrix.Translation(-at))
            roots[node].location = at
        bpy.context.view_layer.update()
        for node, parent in self.parents.items():
            if parent:
                w = roots[node].matrix_world.copy()
                roots[node].parent = roots[parent]
                roots[node].matrix_parent_inverse.identity()
                roots[node].matrix_local = roots[parent].matrix_world.inverted() @ w
        for o in list(bpy.context.scene.objects):
            if o not in roots.values():
                bpy.data.objects.remove(o)
        out = blend.export_part(self.name, self.tex)
        px = self.density * self.tex / 100
        print(f"[{self.name}] {tris} Dreiecke, {px:.0f} px/cm, {out.stat().st_size / 1e6:.2f} MB, Knoten {sorted(roots)}")
        return out

    def _pack(self, objs):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["A"]
        o0 = objs[0]
        bpy.context.view_layer.objects.active = o0

        def size(o):
            me = o.data
            uv = np.empty(len(me.loops) * 2, np.float32)
            me.uv_layers["A"].data.foreach_get("uv", uv)
            t = uv.reshape(-1, 3, 2)
            a, b = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
            return np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum()
        before = sum(size(o) for o in objs)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, margin_method="FRACTION", margin=3.0 / self.tex, shape_method="CONCAVE")
        bpy.ops.object.mode_set(mode="OBJECT")
        self.density = math.sqrt(sum(size(o) for o in objs) / before)

    def _bake(self, objs, samples):
        sc = bpy.context.scene
        _use_gpu(samples)
        sc.cycles.use_denoising = False
        sc.render.bake.margin = 6
        sc.render.bake.margin_type = "EXTEND"
        sc.render.bake.use_clear = False
        n = self.tex
        imgs = {k: bpy.data.images.new(k, n, n, float_buffer=True, alpha=True) for k in ("base", "orm", "normal")}
        for i in imgs.values():
            i.colorspace_settings.name = "Non-Color"
        mats = {o.data.materials[0] for o in objs}
        taps = {}
        for m in mats:
            nt = m.node_tree
            b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
            out = next(x for x in nt.nodes if x.type == "OUTPUT_MATERIAL")
            tgt = nt.nodes.new("ShaderNodeTexImage")
            em = nt.nodes.new("ShaderNodeEmission")
            ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
            ao.samples = 4
            ao.inputs["Distance"].default_value = 0.02
            orm = nt.nodes.new("ShaderNodeCombineColor")
            half = nt.nodes.new("ShaderNodeMapRange")               # the renderer adds its own occlusion, this is only for fine joints
            half.inputs[3].default_value = 0.45
            nt.links.new(ao.outputs["AO"], half.inputs[0])
            nt.links.new(half.outputs[0], orm.inputs[0])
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
            taps[m] = (nt, b, out, tgt, em, orm.outputs[0], base)
        # One stand-in made of everything: Cycles starts anew for every single object, which took far longer than the baking.
        for o in objs:
            o.data.uv_layers.active = o.data.uv_layers["A"]
            o.data.uv_layers["A"].active_render = True
        twins = []
        for o in objs:
            t = o.copy()
            t.data = o.data.copy()
            bpy.context.scene.collection.objects.link(t)
            twins.append(t)
            o.hide_render = True
        twin = join(twins)
        bpy.ops.object.select_all(action="DESELECT")
        twin.select_set(True)
        bpy.context.view_layer.objects.active = twin
        for key, img in imgs.items():
            sc.cycles.samples = samples if key == "orm" else 10      # only occlusion is noisy, the rest just needs smooth edges
            for m in mats:
                nt, b, out, tgt, em, orm, base = taps[m]
                tgt.image = img
                nt.nodes.active = tgt
                if key == "normal":
                    nt.links.new(b.outputs[0], out.inputs[0])
                else:
                    nt.links.new(base if key == "base" else orm, em.inputs[0])
                    nt.links.new(em.outputs[0], out.inputs[0])
            bpy.ops.object.bake(type="NORMAL" if key == "normal" else "EMIT")
        bpy.data.objects.remove(twin)
        for o in objs:
            o.hide_render = False
        work = ROOT / "pipeline" / "work" / "c"
        work.mkdir(parents=True, exist_ok=True)

        def save(key, srgb, size):
            a = np.empty(n * n * 4, np.float32)
            imgs[key].pixels.foreach_get(a)
            a = np.clip(a.reshape(n, n, 4)[::-1, :, :3], 0, 1)
            if srgb:
                a = np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
            im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
            if size != n:
                im = im.resize((size, size), Image.LANCZOS)
            f = work / f"{self.name}_{key}.png"
            im.save(f)
            i = bpy.data.images.load(str(f), check_existing=False)
            i.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
            return i
        m = bpy.data.materials.new("atlas")
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]

        def tex(img):
            x = nt.nodes.new("ShaderNodeTexImage")
            x.image = img
            return x.outputs[0]
        nt.links.new(tex(save("base", True, n)), b.inputs["Base Color"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        o = tex(save("orm", False, n))
        nt.links.new(o, sep.inputs[0])
        nt.links.new(sep.outputs[1], b.inputs["Roughness"])
        nt.links.new(sep.outputs[2], b.inputs["Metallic"])
        g = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        if not g.interface.items_tree:
            g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = g
        nt.links.new(sep.outputs[0], gn.inputs["Occlusion"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex(save("normal", False, self.normal_tex)), nm.inputs["Color"])
        nt.links.new(nm.outputs[0], b.inputs["Normal"])
        return m


# --------------------------------------------------------------------------------------------------------- preview

CHANNEL = {"rot": hexc("#C8372D"), "blau": hexc("#2C6FB0"), "gruen": hexc("#3C8C4A"), "gelb": hexc("#E0A526")}


def preview(name, views=((35, 68), (-40, 60)), size=800, samples=36, target=None, dist=None, lens=70, channel="rot", glow=0.0, pose=None, tag=""):
    """
    Studio render of the exported (uncompressed) GLB to .shots/teile-c/<name>_<i>.png. views = (azimuth, polar) in degrees like
    the game camera. pose(objects) may move nodes first.
    """
    blend.reset()
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "pipeline" / "work" / f"{name}.glb"))
    sc = bpy.context.scene
    objs = [o for o in sc.objects if o.type == "MESH"]
    lo = np.min([o.matrix_world @ Vector(c) for o in objs for c in o.bound_box], axis=0)
    hi = np.max([o.matrix_world @ Vector(c) for o in objs for c in o.bound_box], axis=0)
    for m in bpy.data.materials:
        b = m.node_tree and m.node_tree.nodes.get("Principled BSDF")
        if not b:
            continue
        if m.name.startswith("kanal"):
            c = CHANNEL["blau" if "aus" in m.name else channel]
            b.inputs["Base Color"].default_value = (*[x * (0.45 if "glas" in m.name else 1) for x in c], 1)
            if "glas" in m.name:
                b.inputs["Emission Color"].default_value = (*c, 1)
                b.inputs["Emission Strength"].default_value = glow
    if pose:
        pose({o.name: o for o in sc.objects})
    _use_gpu(samples)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    env = w.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(polyhaven.hdri("brown_photostudio_02", "2k")))
    w.node_tree.links.new(env.outputs[0], w.node_tree.nodes["Background"].inputs[0])
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
    fl = bpy.context.object
    fm = bpy.data.materials.new("boden")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.125, 0.10, 1)
    fm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    fl.data.materials.append(fm)
    c = Vector((lo + hi) / 2) if target is None else TO_BLENDER @ Vector(target)
    ext = float(np.linalg.norm(hi - lo))
    d = dist or ext * lens / 36 * 1.22
    sun = bpy.data.lights.new("k", "AREA")
    sun.energy, sun.size, sun.color = 22 * ext * ext + 1.5, ext * 0.9, (1, 0.9, 0.78)
    so = bpy.data.objects.new("k", sun)
    so.location = c + Vector((-1.1, -1.0, 1.7)) * ext * 1.6
    so.rotation_euler = (c - so.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = d
    cam.data.dof.aperture_fstop = 32
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    out = ROOT / ".shots" / "teile-c"
    out.mkdir(parents=True, exist_ok=True)
    files = []
    for i, (az, po) in enumerate(views):
        a, q = math.radians(az), math.radians(po)
        cam.location = c + Vector((math.sin(a) * math.sin(q), -math.cos(a) * math.sin(q), math.cos(q))) * d
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        f = out / f"{name}{tag}_{i}.png"
        sc.render.filepath = str(f)
        bpy.ops.render.render(write_still=True)
        files.append(f)
    if len(files) > 1:
        ims = [Image.open(f).convert("RGB") for f in files]
        s = Image.new("RGB", (size * len(ims), size))
        for i, im in enumerate(ims):
            s.paste(im, (i * size, 0))
        s.save(out / f"{name}{tag}.png")
        for f in files:
            f.unlink()
    print(f"[{name}] Vorschau {out / (name + tag + '.png')}")


def main(build, name, **kw):
    """python c_x.py [build] [preview]; default both."""
    a = [x for x in sys.argv[1:] if not x.startswith("-")]
    if not a or "build" in a:
        build()
    if not a or "preview" in a:
        preview(name, **kw)
