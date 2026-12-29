"""
Building blocks shared by Dachboden and Küche on top of lib/env.py: sloped roofs, windows, simulated cloth, cobwebs, globes,
clocks, jars, copper pans, herbs, bread. Same coordinates and units as everywhere (docs/ENV-HOWTO.md).
"""
import hashlib
import math
import pathlib
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter

from lib import env
from lib.env_mat import image, plain, tex

R2 = math.sqrt(2)


# ------------------------------------------------------------------- layered surfaces

def picture(L, path, u0, v0, w, h, data=False):
    """Drawing on a layered surface: lower left corner (u0, v0) in metres. Returns the sockets (colour, alpha)."""
    n = L._n("ShaderNodeTexImage", extension="CLIP")
    n.image = image(path, data)
    n.image.alpha_mode = "CHANNEL_PACKED"
    L.link(L.map((1 / w, 1 / h), (-u0 / w, -v0 / h)), n.inputs[0])
    tag = int(hashlib.md5(pathlib.Path(path).read_bytes()).hexdigest()[:5], 16) / 1e6    # new drawing → texture is baked again
    L.math("ADD", tag, 0.0)
    return n.outputs[0], n.outputs[1]


def dist(L, u, v):
    d = L._n("ShaderNodeVectorMath", operation="DISTANCE")
    L.link(L.P, d.inputs[0])
    d.inputs[1].default_value = (u, v, 0)
    return d.outputs["Value"]


def ring(L, u, v, rad, w=0.004):
    """Stain left by a cup."""
    return L.mul(L.ramp(L.math("ABSOLUTE", L.sub(dist(L, u, v), rad)), w, w * 0.2), L.ramp(L.noise(0.06, 3, offset=(u, v)), 0.35, 0.6))


def edge_distance(L, w, h):
    u, v = L.xy()
    return L.math("MINIMUM", L.math("MINIMUM", u, L.sub(w, u)), L.math("MINIMUM", v, L.sub(h, v)))


def scratches(L, lay, color, amount=0.35, angles=((17, 60), (-34, 45), (78, 50)), scale=14):
    for k, (r, st) in enumerate(angles):
        n = L._n("ShaderNodeTexNoise")
        L.link(L.map((9.0, 9.0 / st), (k * 3.1, k), r), n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, 2
        s = L.mul(L.ramp(L.math("ABSOLUTE", L.sub(n.outputs[0], 0.5)), 0.006, 0.0), L.ramp(L.noise(0.3, 4, offset=(k * 5, 2)), 0.52, 0.66))
        lay["color"] = L.mix(lay["color"], color, L.mul(s, amount))
    return lay


def unique_poly(r, name, origin, u, v, poly, w, h, mat, px=2048, lm="arch", dens=1.0):
    """Like Room.unique, but with any convex outline: poly = [(a, b), …] in metres inside w × h, counter-clockwise."""
    o, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
    ob = r.mesh(name, [o + u * a + v * b for a, b in poly], [tuple(range(len(poly)))], mat, [(a / w, b / h) for a, b in poly], lm, dens=dens)
    met = ob.data.uv_layers.new(name="Metres")
    met.data.foreach_set("uv", np.asarray(poly, np.float32).ravel())
    s = px / max(w, h)
    r.uniques[name] = {"obj": ob, "px": (round(w * s / 4) * 4, round(h * s / 4) * 4), "origin": o, "u": u, "v": v, "w": w, "h": h}
    return ob


def slab(r, name, origin, u, v, w, h, mat, holes=(), lift=0.01, t=0.03):
    """Light-tight plate behind a surface (away from the room), with the same holes. Casts shadows, is never seen."""
    o, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
    n = u.cross(v)
    us = sorted({0, w, *(x for q in holes for x in (q[0], q[2]))})
    vs = sorted({0, h, *(x for q in holes for x in (q[1], q[3]))})
    verts, faces = [], []
    for a0, a1 in zip(us, us[1:]):
        for b0, b1 in zip(vs, vs[1:]):
            if any(q[0] < (a0 + a1) / 2 < q[2] and q[1] < (b0 + b1) / 2 < q[3] for q in holes):
                continue
            k = len(verts)
            verts += [o + u * a + v * b - n * d for d in (lift, lift + t) for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))]
            faces += [tuple(k + i for i in f) for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0))]
    q = r.mesh(name, verts, faces, mat, None, None)
    q["nobake"], q["cast"] = 1, 1
    return q


def shell_box(r, name, lo, hi, mat):
    o = r.box(name, lo, hi, mat, "x", 0, None)
    o["nobake"], o["cast"] = 1, 1
    return o


# ------------------------------------------------------------------------- windows

def window(r, name, at, w, h, yaw, cols, rows, frame, depth=0.22, reveal=None, wings=2, sill=True, glass=(0.75, 0.80, 0.78, 0.10),
           brass=None, sill_depth=0.07, bar=0.011):
    """Window with wings and glazing bars in a reveal. at = lower left corner on the inner wall face, yaw = direction it faces."""
    m, o = env.rot(yaw), Vector(at)
    zg = -depth + 0.05

    def b(n, lo, hi, mat, grain, bevel=0.003, lm="arch", **k):
        c, s = (Vector(lo) + Vector(hi)) / 2, (Vector(hi) - Vector(lo)) / 2
        p = o + m @ c
        return r.box(f"{name}_{n}", p - s, p + s, mat, grain, bevel, lm, yaw=yaw, **k)
    if reveal:
        b("laib_l", (-0.03, -0.031, -depth), (0, h + 0.031, -0.0015), reveal, "y", 0.001)
        b("laib_r", (w, -0.031, -depth), (w + 0.03, h + 0.031, -0.0015), reveal, "y", 0.001)
        b("laib_o", (0, h, -depth), (w, h + 0.03, -0.0025), reveal, "x", 0.001)
        b("laib_u", (0, -0.03, -depth), (w, 0, -0.0025), reveal, "x", 0.001)
    if sill:
        b("brett", (-0.06, -0.005, -depth + 0.08), (w + 0.06, 0.028, sill_depth), frame, "x", 0.006, wobble=0.0008)
    f, s = 0.05, 0.042
    b("ra_l", (0, 0, zg - 0.035), (f, h, zg + 0.025), frame, "y")
    b("ra_r", (w - f, 0, zg - 0.035), (w, h, zg + 0.025), frame, "y")
    b("ra_o", (f, h - f, zg - 0.035), (w - f, h, zg + 0.025), frame, "x")
    b("ra_u", (f, 0, zg - 0.035), (w - f, f, zg + 0.025), frame, "x")
    part = (w - 2 * f) / wings
    for k in range(wings):
        x0, x1, y0, y1 = f + k * part, f + (k + 1) * part, f, h - f
        b(f"f{k}l", (x0, y0, zg - 0.02), (x0 + s, y1, zg + 0.035), frame, "y")
        b(f"f{k}r", (x1 - s, y0, zg - 0.02), (x1, y1, zg + 0.035), frame, "y")
        b(f"f{k}o", (x0 + s, y1 - s, zg - 0.02), (x1 - s, y1, zg + 0.033), frame, "x")
        b(f"f{k}u", (x0 + s, y0, zg - 0.02), (x1 - s, y0 + s * 1.3, zg + 0.033), frame, "x")
        iw, ih = part - 2 * s, y1 - y0 - 2.3 * s
        for i in range(1, cols):
            x = x0 + s + iw * i / cols
            b(f"f{k}v{i}", (x - bar, y0 + 1.3 * s, zg - 0.0135), (x + bar, y1 - s, zg + 0.0245), frame, "y", 0.004)
        for j in range(1, rows):
            y = y0 + 1.3 * s + ih * j / rows
            b(f"f{k}h{j}", (x0 + s, y - bar, zg - 0.012), (x1 - s, y + bar, zg + 0.022), frame, "x", 0.004)
    if brass:
        for k in range(1, wings):
            xm, hy = f + k * part, h * 0.46
            b(f"griff{k}a", (xm - 0.014, hy - 0.05, zg + 0.035), (xm + 0.014, hy + 0.05, zg + 0.041), brass, "y", 0.002, "props")
            b(f"griff{k}b", (xm - 0.009, hy - 0.10, zg + 0.055), (xm + 0.009, hy + 0.012, zg + 0.068), brass, "y", 0.005, "props")
            b(f"griff{k}c", (xm - 0.008, hy - 0.008, zg + 0.038), (xm + 0.008, hy + 0.008, zg + 0.06), brass, "y", 0.003, "props")
    g = b("glas", (f, f, zg - 0.002), (w - f, h - f, zg + 0.002), plain("fensterglas", glass[:3], 0.08, alpha=glass[3]), "x", 0)
    r.glass(g)
    r.portal(o + m @ Vector((w / 2, h / 2, -depth - 0.05)), m @ Vector((0, 0, 1)), w, h)


# --------------------------------------------------------------------------- cloth

def unfolded(o):
    """Cloth keeps its cut as one lightmap chart: a chart per fold would put a seam on every crease."""
    a = np.empty(len(o.data.loops) * 2, np.float32)
    o.data.uv_layers["UVMap"].data.foreach_get("uv", a)
    a = a.reshape(-1, 2)
    a = (a - a.min(0)) / (a.max(0) - a.min(0)).max()
    o.data.uv_layers.new(name="LMUV", do_init=False).data.foreach_set("uv", a.ravel())
    o.data.uv_layers.active = o.data.uv_layers["UVMap"]


def _world_mesh(o):
    a = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", a)
    return [o.matrix_world @ Vector(v) for v in a.reshape(-1, 3)], [tuple(f.vertices) for f in o.data.polygons]


def _proxy(o, voxel=0.022, grow=0.014):
    """Closed, slightly inflated stand-in for a detailed model: thin parts and gaps would tear the cloth."""
    v, f = _world_mesh(o)
    me = bpy.data.meshes.new("ersatz")
    me.from_pydata(v, [], f)
    q = bpy.data.objects.new("ersatz", me)
    bpy.context.scene.collection.objects.link(q)
    a = q.modifiers.new("dick", "SOLIDIFY")                    # open shells need a thickness before they can be voxelized
    a.thickness, a.offset = voxel * 1.6, 0
    m = q.modifiers.new("voxel", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel
    s = q.modifiers.new("glatt", "SMOOTH")
    s.factor, s.iterations = 0.5, 4
    d = q.modifiers.new("dicker", "DISPLACE")
    d.strength, d.mid_level = grow, 0.0
    bpy.context.view_layer.update()
    e = q.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = [Vector(x.co) for x in e.vertices], [tuple(x.vertices) for x in e.polygons]
    bpy.data.objects.remove(q)
    return out


def _push_out(co, rows, cols, proxies, gap=0.004, rounds=5):
    """Refining the coarse simulation cuts corners: lift the cloth off the stand-in surface again, then smooth it."""
    from mathutils.bvhtree import BVHTree
    from scipy.ndimage import gaussian_filter
    trees = [BVHTree.FromPolygons(*q) for q in proxies]
    p = np.array([env.B(v) for v in co], np.float64).reshape(rows, cols, 3)
    for k in range(rounds):
        g = np.zeros_like(p)
        for t in trees:
            for j in range(rows):
                for i in range(cols):
                    q = Vector(p[j, i])
                    loc, n, _, d = t.find_nearest(q, 0.10)
                    if loc is not None:
                        s = (q - loc).dot(n)
                        if s < gap:
                            g[j, i] = np.array(loc + n * gap - q)
        if np.abs(g).max() < 0.001:
            break
        soft = np.stack([gaussian_filter(g[..., c], 1.2, mode="nearest") for c in range(3)], -1)
        p += soft if k < rounds - 1 else g
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1).reshape(-1, 3).astype(np.float32)


def drape(r, name, center, w, h, mat, boxes=(), objects=(), floor=-0.9, seg=52, frames=90, yaw=0.0, stiff=0.5, pins=(), lm="props",
          friction=12.0, seed=1, mass=0.35, dens=1.0):
    """
    Cloth sheet w × h that falls from `center` onto boxes [(lo, hi)] (game space) and placed objects, simulated once and
    cached in pipeline/work. pins = [(u, v)] in 0…1: corners that stay where they are.
    """
    bpy.context.view_layer.update()
    key = hashlib.md5(repr((center, w, h, boxes, [(o["box"], o.get("asset")) for o in objects], floor, seg, frames, yaw, stiff, pins, friction, seed, mass)).encode()).hexdigest()[:10]
    d = r.work / "tuch"
    d.mkdir(exist_ok=True)
    f = d / f"{name}_{key}.npy"
    nx, ny = seg, max(4, round(seg * h / w))
    rng = np.random.default_rng(seed)
    proxies = [_proxy(o) for o in objects]
    if f.exists():
        co = np.load(f)
    else:
        m = env.rot(yaw)
        vs, fs = [], []
        for j in range(ny + 1):
            for i in range(nx + 1):
                p = m @ Vector(((i / nx - 0.5) * w, 0, (0.5 - j / ny) * h))
                vs.append(env.B((center[0] + p.x, center[1] + p.y + float(rng.uniform(-1, 1)) * 0.004, center[2] + p.z)))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                fs.append((a, a + 1, a + nx + 2, a + nx + 1))
        me = bpy.data.meshes.new("tuch")
        me.from_pydata(vs, [], fs)
        cloth = bpy.data.objects.new("tuch", me)
        r.col.objects.link(cloth)
        cols = []

        def collider(v, q):
            cm = bpy.data.meshes.new("stoss")
            cm.from_pydata(v, [], q)
            co_ = bpy.data.objects.new("stoss", cm)
            r.col.objects.link(co_)
            co_.modifiers.new("c", "COLLISION")
            co_.collision.thickness_outer = 0.006
            co_.collision.cloth_friction = friction
            cols.append(co_)
        for lo, hi in boxes:
            v = [env.B((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
            q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
            collider(v, q)
        for q in proxies:
            collider(*q)
        collider([env.B((x, floor, z)) for x, z in ((-9, -9), (-9, 9), (9, 9), (9, -9))], [(0, 1, 2, 3)])
        if pins:
            g = cloth.vertex_groups.new(name="pin")
            for pu, pv in pins:
                g.add([round(pv * ny) * (nx + 1) + round(pu * nx)], 1.0, "REPLACE")
        c = cloth.modifiers.new("t", "CLOTH")
        s = c.settings
        s.quality, s.mass, s.air_damping = 6, mass, 1.5
        s.tension_stiffness = s.compression_stiffness = 25
        s.shear_stiffness, s.bending_stiffness = 8, stiff
        s.bending_damping = 0.8
        if pins:
            s.vertex_group_mass = "pin"
        k = c.collision_settings
        k.collision_quality, k.distance_min = 3, 0.008
        k.use_self_collision, k.self_distance_min, k.self_friction = True, 0.006, 5
        c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
        hidden = [o for o in r.scene.objects if o.type == "MESH" and o is not cloth and o not in cols and not o.hide_viewport]
        for o in hidden:
            o.hide_viewport = True
        for t in range(1, frames + 1):
            r.scene.frame_set(t)
        dg = bpy.context.evaluated_depsgraph_get()
        ev = cloth.evaluated_get(dg).to_mesh()
        co = np.empty(len(ev.vertices) * 3, np.float32)
        ev.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        co = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
        r.scene.frame_set(1)
        for o in hidden:
            o.hide_viewport = False
        for o in (cloth, *cols):
            bpy.data.objects.remove(o)
        np.save(f, co)
        env.log(f"Tuch {name} simuliert")
    from scipy.ndimage import zoom
    grid = co.reshape(ny + 1, nx + 1, 3)                          # simulated coarsely, refined smoothly
    ny, nx = ny * 2, nx * 2
    co = np.stack([zoom(grid[..., k], ((ny + 1) / grid.shape[0], (nx + 1) / grid.shape[1]), order=3, mode="nearest", grid_mode=False) for k in range(3)], -1).reshape(-1, 3)
    if objects:
        co = _push_out(co, ny + 1, nx + 1, proxies)
    size = mat.get("size", 1.0)
    faces, uvs = [], []
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
            uvs += [(x * w / nx / size, y * h / ny / size) for x, y in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
    ob = r.mesh(name, co.tolist(), faces, mat, uvs, lm, True, sharp=180, dens=dens)
    unfolded(ob)
    lo, hi = co.min(0), co.max(0)
    ob["box"] = [float(x) for x in (*lo, *hi)]
    return ob


def towel(r, name, at, w, drop_front, drop_back, mat, yaw=0.0, rad=0.012, folds=3, amp=0.012, seed=1, lm="props"):
    """Cloth hanging over a horizontal rail. at = centre of the rail, the rail runs along X at yaw 0, front = +Z."""
    rng = random.Random(seed)
    ph = [rng.uniform(0, 6.28) for _ in range(4)]
    prof = []
    for k in range(9):
        prof.append((-rad, -drop_back * (1 - k / 8), -drop_back * (1 - k / 8)))
    for k in range(1, 8):
        a = math.pi * k / 8
        prof.append((-rad * math.cos(a), rad * math.sin(a), rad * a))
    for k in range(15):
        prof.append((rad, -drop_front * k / 14, rad * math.pi + drop_front * k / 14))
    nx = 28
    vs, fs, uv = [], [], []
    size = mat.get("size", 1.0)
    for z, y, run in prof:
        q = max(0.0, -y)
        for i in range(nx + 1):
            t = i / nx * 2 - 1
            side = 1 if z >= 0 else -1
            wob = amp * min(1, q / 0.12) * (math.sin(t * folds * 3 + ph[0]) + 0.5 * math.sin(t * folds * 5.3 + ph[1]))
            x = t * w / 2 * (1 - 0.06 * min(1, q / 0.2) * (1 + 0.5 * math.sin(ph[2] + q * 6)))
            vs.append((x, y - 0.006 * math.sin(t * 3 + ph[3]) * min(1, q / 0.1), z + side * (abs(wob) if q > 0 else 0)))
    for j in range(len(prof) - 1):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs.append((a, a + 1, a + nx + 2, a + nx + 1))
            for ii, jj in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                uv.append((ii / nx * w / size, prof[jj][2] / size))
    o = r.mesh(name, vs, fs, mat, uv, lm, True, at, yaw, sharp=180)
    o["hangs"] = 1
    unfolded(o)
    return o


# ------------------------------------------------------------------ cut-out pictures

def cutout(name, path, tint=(1, 1, 1), rough=0.9, emission=0.0):
    """Material with an image and its alpha channel (blended): cobwebs, grime on glass, lace."""
    from lib import env_mat
    if name in env_mat._cache:
        return env_mat._cache[name]
    m = plain(name, tint, rough, image_path=path)
    nt = m.node_tree
    t = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
    nt.links.new(t.outputs[1], nt.nodes["Principled BSDF"].inputs["Alpha"])
    m.surface_render_method = "BLENDED"
    return m


def draw_web(path, seed=1, corner=True, size=1024):
    """Cobweb: spokes and sagging threads from the corner (lower left) or a full orb web. White threads, thickness in alpha."""
    path = pathlib.Path(path)
    if path.exists():
        return path
    rng = random.Random(seed)
    S = size * 2
    im = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(im)
    cx, cy = (0, S) if corner else (S * 0.5, S * 0.52)
    n = 9 if corner else 17
    span = math.pi / 2 if corner else 2 * math.pi
    spokes = []
    for i in range(n):
        a = span * (i + (rng.uniform(-0.25, 0.25) if 0 < i < n - 1 or not corner else 0)) / (n - 1 if corner else n)
        ln = S * (rng.uniform(0.72, 0.97) if corner else rng.uniform(0.40, 0.49))
        spokes.append((a, ln))
        d.line([(cx, cy), (cx + ln * math.cos(a), cy - ln * math.sin(a))], fill=150, width=3)
    rings = 15 if corner else 20
    for (a0, l0), (a1, l1) in zip(spokes, spokes[1:] + ([] if corner else [(spokes[0][0] + 2 * math.pi, spokes[0][1])])):
        torn = rng.random() < 0.18
        for k in range(1, rings):
            if torn and rng.random() < 0.6:
                continue
            t = (k + rng.uniform(-0.2, 0.2)) / rings
            p0, p1 = (l0 * t, a0), (l1 * t, a1)
            q = []
            for s in range(9):
                u = s / 8
                rad = p0[0] * (1 - u) + p1[0] * u
                rad *= 1 - 0.13 * math.sin(math.pi * u)
                a = p0[1] * (1 - u) + p1[1] * u
                q.append((cx + rad * math.cos(a), cy - rad * math.sin(a)))
            d.line(q, fill=rng.randint(70, 130), width=2)
    # loose dusty threads and lumps
    for _ in range(26):
        a, t = rng.uniform(0, span), rng.uniform(0.1, 0.7)
        x, y = cx + S * t * math.cos(a) * (1 if corner else 0.5), cy - S * t * math.sin(a) * (1 if corner else 0.5)
        ln = rng.uniform(40, 200)
        d.line([(x, y), (x + rng.uniform(-20, 20), y + ln * 0.5), (x + rng.uniform(-30, 30), y + ln)], fill=80, width=2)
    m = im.resize((size, size), Image.LANCZOS)
    soft = m.filter(ImageFilter.GaussianBlur(5))
    a = np.clip(np.asarray(m, np.float32) * 1.0 + np.asarray(soft, np.float32) * 0.5, 0, 255).astype(np.uint8)
    out = np.full((size, size, 4), 235, np.uint8)
    out[..., 3] = a
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out).save(path)
    return path


def web(r, name, path, corner, ex, ey, sag=0.0):
    """Cobweb spanned from `corner` along the vectors ex and ey (their length is the size)."""
    mat = cutout("spinnweben", path)
    c, ex, ey = Vector(corner), Vector(ex), Vector(ey)
    n = ex.cross(ey).normalized()
    k = 6
    vs, fs, uv = [], [], []
    for j in range(k + 1):
        for i in range(k + 1):
            u, v = i / k, j / k
            vs.append(c + ex * u + ey * v + n * sag * math.sin(math.pi * u) * math.sin(math.pi * v) + Vector((0, -abs(sag) * 0.6 * u * v, 0)))
    for j in range(k):
        for i in range(k):
            a = j * (k + 1) + i
            fs.append((a, a + 1, a + k + 2, a + k + 1))
            uv += [(i / k, j / k), ((i + 1) / k, j / k), ((i + 1) / k, (j + 1) / k), (i / k, (j + 1) / k)]
    return r.glass(r.mesh(name, vs, fs, mat, uv, None, True, sharp=180))


# -------------------------------------------------------------------- small objects

def sphere(r, name, at, rad, mat, yaw=0, pitch=0, roll=0, n=48, lm="props", squash=1.0):
    """Ball with equirectangular UVs (0…1), for globes and fruit."""
    m = n // 2
    vs, fs, uv = [], [], []
    for j in range(m + 1):
        t = math.pi * j / m
        for i in range(n):
            p = 2 * math.pi * i / n
            vs.append((rad * math.sin(t) * math.cos(p), rad * squash * math.cos(t), -rad * math.sin(t) * math.sin(p)))
    for j in range(m):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            q = [(a, i, j), (a + n, i, j + 1), (b + n, i + 1, j + 1), (b, i + 1, j)]
            q = [x for k, x in enumerate(q) if not ((j == 0 and k == 3) or (j == m - 1 and k == 2))]
            fs.append([x[0] for x in q])
            uv += [(x[1] / n, 1 - x[2] / m) for x in q]
    return r.mesh(name, vs, fs, mat, uv, lm, True, at, yaw, pitch, roll, sharp=180)


def globe(r, name, at, rad, mapfile, wood, brass, tilt=23.4, turn=0.0, glow=0.0, yaw=0.0):
    """Table globe on a turned foot with a brass meridian. at = foot on the ground. Returns the height of the centre."""
    x, y, z = at
    h = rad * 1.62
    c = (x, y + h, z)
    mat = plain(f"globus_{pathlib.Path(mapfile).stem}{glow > 0}", (1, 1, 1), 0.42, image_path=mapfile)
    if glow:
        nt = mat.node_tree
        b, t = nt.nodes["Principled BSDF"], next(n for n in nt.nodes if n.type == "TEX_IMAGE")
        nt.links.new(t.outputs[0], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = glow
    ax = env.rot(yaw) @ Matrix.Rotation(math.radians(-tilt), 4, "Z")
    o = sphere(r, name, (0, 0, 0), rad, mat, yaw=turn)
    o.data.transform(env.G2B @ Matrix.Translation(c) @ ax @ env.B2G)
    if glow:
        o["lm"], o["nobake"] = "", 1
    pts = [Vector(c) + ax @ (Vector((math.sin(a), math.cos(a), 0)) * rad * 1.075) for a in [math.pi * k / 28 for k in range(29)]]
    r.tube(f"{name}_meridian", pts, rad * 0.028, brass, smooth_path=False)
    for s in (1, -1):
        p = Vector(c) + ax @ Vector((0, s * rad * 1.0, 0))
        q = Vector(c) + ax @ Vector((0, s * rad * 1.13, 0))
        r.tube(f"{name}_pol{s}", [p, q], rad * 0.035, brass, smooth_path=False)
    base = pts[-9]
    r.tube(f"{name}_hals", [base, (x, y + rad * 0.40, z), (x, y + rad * 0.28, z)], rad * 0.05, brass)
    r.lathe(f"{name}_fuss", [(0, 0), (rad * 0.72, 0), (rad * 0.74, rad * 0.04), (rad * 0.66, rad * 0.10), (rad * 0.52, rad * 0.13), (rad * 0.24, rad * 0.18),
                             (rad * 0.12, rad * 0.24), (rad * 0.10, rad * 0.32), (0, rad * 0.33)], wood, (x, y, z), n=36)
    return c


def dial(path, hour, minute, style=0, px=512, name="A. Zwirbel", second=None):
    """Clock face with hands, drawn once."""
    path = pathlib.Path(path)
    if path.exists():
        return path
    from PIL import ImageFont
    from lib.env_draw import TYPE
    S = px * 2
    paper = ((226, 214, 186), (236, 232, 220), (198, 176, 132), (30, 34, 38))[style]
    ink = ((36, 30, 26), (20, 22, 26), (58, 36, 20), (226, 218, 196))[style]
    im = Image.new("RGB", (S, S), paper)
    d = ImageDraw.Draw(im)
    c = S / 2
    p = lambda a, q: (c + q * c * math.sin(a), c - q * c * math.cos(a))
    for q, w in ((0.93, 5), (0.87, 3)):
        d.ellipse([c - q * c, c - q * c, c + q * c, c + q * c], outline=ink, width=w)
    for k in range(60):
        a = k / 60 * 2 * math.pi
        d.line([p(a, 0.87), p(a, 0.93)], fill=ink, width=12 if k % 5 == 0 else 4)
    if style == 1:
        f = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", int(S * 0.095))
        nums = [str(k or 12) for k in range(12)]
    else:
        f = ImageFont.truetype("/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf", int(S * 0.10))
        nums = "XII I II III IIII V VI VII VIII IX X XI".split()
    for k, t in enumerate(nums):
        a = k / 12 * 2 * math.pi
        x, y = p(a, 0.72)
        d.text((x, y), t, font=f, fill=ink, anchor="mm")
    d.text((c, c * 1.36), name, font=ImageFont.truetype(TYPE, int(S * 0.036)), fill=ink, anchor="mm")
    for a, ln, w in (((hour + minute / 60) / 12 * 2 * math.pi, 0.46, 0.040), (minute / 60 * 2 * math.pi, 0.74, 0.026)):
        n = (math.cos(a), math.sin(a))
        x0, y0 = p(a + math.pi, 0.12)
        x1, y1 = p(a, ln)
        xm, ym = p(a, ln * 0.62)
        w *= c
        d.polygon([(x0 - n[0] * w * 0.6, y0 - n[1] * w * 0.6), (xm - n[0] * w, ym - n[1] * w), (x1, y1), (xm + n[0] * w, ym + n[1] * w),
                   (x0 + n[0] * w * 0.6, y0 + n[1] * w * 0.6)], fill=ink)
    if second is not None:
        a = second / 60 * 2 * math.pi
        d.line([p(a + math.pi, 0.18), p(a, 0.82)], fill=(150, 40, 26), width=6)
    d.ellipse([c - 0.035 * S, c - 0.035 * S, c + 0.035 * S, c + 0.035 * S], fill=ink)
    a = np.asarray(im.resize((px, px), Image.LANCZOS), np.float32)
    rng = np.random.default_rng(int(hour * 60 + minute))
    from scipy.ndimage import gaussian_filter
    g = gaussian_filter(rng.standard_normal((px, px)), 40)
    g2 = gaussian_filter(rng.standard_normal((px, px)), 3)
    yy, xx = np.mgrid[0:px, 0:px] / px * 2 - 1
    a *= (1 + 0.10 * g / g.std() * 0.5 + 0.02 * g2 / g2.std() - 0.25 * np.clip(np.hypot(xx, yy) - 0.55, 0, 1))[..., None]
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=93)
    return path


def disc(r, name, at, rad, mat, yaw=0.0, n=40, lm="props", pitch=0.0, roll=0.0):
    """Flat round picture facing +Z at yaw 0, UVs cover the square image."""
    vs = [(0, 0, 0)] + [(rad * math.cos(2 * math.pi * i / n), rad * math.sin(2 * math.pi * i / n), 0) for i in range(n)]
    fs = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    uv = [(0.5 + vs[k][0] / rad / 2, 0.5 + vs[k][1] / rad / 2) for f in fs for k in f]
    return r.mesh(name, vs, fs, mat, uv, lm, False, at, yaw, pitch, roll)


def wall_clock(r, name, at, rad, face, rim, yaw=0.0, tilt=0.0, thick=0.05, glass=True):
    """Round clock hanging on a wall. at = centre on the wall face, yaw = direction it faces."""
    m = env.rot(yaw)
    p = Vector(at)
    prof = [(rad * 0.90, 0.0), (rad * 1.10, 0.0), (rad * 1.12, thick * 0.3), (rad * 1.08, thick * 0.75), (rad * 1.0, thick), (rad * 0.93, thick * 0.92), (rad * 0.90, thick * 0.55)]
    o = r.lathe(f"{name}_rand", prof, rim, (0, 0, 0), roll=90, n=44)
    o.data.transform(env.G2B @ Matrix.Translation(p) @ m @ env.B2G)
    o["hangs"] = 1
    mat = plain(f"bild_{pathlib.Path(face).stem}", (1, 1, 1), 0.55, image_path=face)
    t = Matrix.Rotation(math.radians(tilt), 4, "Z")
    q = disc(r, f"{name}_blatt", (0, 0, 0), rad * 0.915, mat)
    q.data.transform(env.G2B @ Matrix.Translation(p + m @ Vector((0, 0, thick * 0.5))) @ m @ t @ env.B2G)
    if glass:
        g = disc(r, f"{name}_glas", (0, 0, 0), rad * 0.93, plain("uhrglas", (0.8, 0.85, 0.85), 0.05, alpha=0.08), lm=None)
        g.data.transform(env.G2B @ Matrix.Translation(p + m @ Vector((0, 0, thick * 0.86))) @ m @ env.B2G)
        r.glass(g)
    return o


def book_stack(r, name, at, sizes, yaw=0.0, jitter=14, seed=1):
    """Lying books: sizes = [(width, depth, thickness, colour)], bottom to top. Returns the height of the top."""
    rng = random.Random(seed)
    x, y, z = at
    paper = plain("buchseiten", (0.62, 0.54, 0.40), 0.9)
    for k, (w, d, t, c) in enumerate(sizes):
        mat = plain(f"einband{c[0]:.2f}{c[1]:.2f}{c[2]:.2f}", c, 0.62)
        a = yaw + rng.uniform(-jitter, jitter)
        dx, dz = rng.uniform(-0.012, 0.012), rng.uniform(-0.012, 0.012)
        m = env.rot(a)
        def b(n, lo, hi, q, bev=0.0015):
            c_ = (Vector(lo) + Vector(hi)) / 2
            s = (Vector(hi) - Vector(lo)) / 2
            p = Vector((x + dx, y, z + dz)) + m @ c_
            r.box(f"{name}_{k}{n}", p - s, p + s, q, "x", bev, "props", yaw=a, segments=1)
        b("u", (-w / 2, 0, -d / 2), (w / 2, 0.003, d / 2), mat)
        b("o", (-w / 2, t - 0.003, -d / 2), (w / 2, t, d / 2), mat)
        b("r", (-w / 2 - 0.002, 0.0006, -d / 2 + 0.0006), (-w / 2 + 0.004, t - 0.0006, d / 2 - 0.0006), mat, 0.002)
        b("s", (-w / 2 + 0.004, 0.003, -d / 2 + 0.004), (w / 2 - 0.004, t - 0.003, d / 2 - 0.004), paper, 0)
        y += t + 0.0004
    return y


def tag(r, name, path, at, w, yaw=0.0, string=None, tilt=0.0, roll=0.0):
    """Paper label on a string. at = centre of the label, string = point where the thread is tied."""
    o = r.image_plane(name, path, at, w, normal_yaw=yaw, tilt=tilt, curl=0.003, seg=4, roll=roll)
    o["hangs"] = 1
    if string:
        m = env.rot(yaw)
        with Image.open(path) as im:
            h = w * im.height / im.width
        up = Vector(at) + m @ (Matrix.Rotation(math.radians(tilt), 4, "Z") @ Vector((0, h * 0.44, 0.002)))
        r.tube(f"{name}_faden", [up, (up + Vector(string)) / 2 + Vector((0, -0.006, 0.004)), string], 0.0012, plain("schnur", (0.42, 0.33, 0.22), 0.9), n=5)
    return o


def stick(r, name, path, o, yaw, w, dx=0.0, dy=0.0, tilt=0.0, face="front", off=0.0015):
    """Label glued to a placed model `o` (turned by yaw): on its front (+Z side) or 'left' / 'right' side; dx, dy from the middle."""
    lo, hi = r._bbox(o.data)
    sc = o.matrix_world.to_scale()[0]
    bx = o["box"]
    c = Vector(((bx[0] + bx[3]) / 2, (bx[1] + bx[4]) / 2, (bx[2] + bx[5]) / 2))
    d, a = ((hi[2] - lo[2]) / 2, 0) if face == "front" else ((hi[0] - lo[0]) / 2, 90 if face == "right" else -90)
    m = env.rot(yaw + a)
    q = r.image_plane(name, path, c + m @ Vector((dx, dy, d * sc + off)), w, normal_yaw=yaw + a, tilt=tilt, curl=0.0008, seg=3)
    q["hangs"] = 1
    return q


def yarn(r, name, at, rad, mat, seed=1, turns=26):
    """Ball of wool: threads wound around a sphere."""
    rng = random.Random(seed)
    c = Vector(at) + Vector((0, rad, 0))
    sphere(r, f"{name}_kern", c, rad * 0.95, mat, n=20)
    for k in range(5):
        ax = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        u = ax.orthogonal().normalized()
        v = ax.cross(u)
        pts = []
        for i in range(12 * turns // 5):
            a = i / 12 * 2 * math.pi
            off = 0.75 * math.sin(i / (12 * turns // 5) * math.pi * 3 + k)
            rr = rad * math.sqrt(max(0.05, 1 - off * off)) * 0.985
            pts.append(c + (u * math.cos(a) + v * math.sin(a)) * rr + ax * off * rad)
        r.tube(f"{name}_{k}", pts, rad * 0.045, mat, n=4, smooth_path=False)


# -------------------------------------------------------------------------- finish

def finish(r):
    """
    Puts everything with a plain colour or a single picture into the shared atlas (fewer draw calls). Colour-only parts get
    one point as texture coordinate, so they need only a tiny tile.
    """
    for m in bpy.data.materials:
        if m.get("asset") or not m.use_nodes or m.get("eigen"):
            continue
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b or b.inputs["Alpha"].is_linked or b.inputs["Alpha"].default_value < 1 or b.inputs["Emission Strength"].default_value > 0:
            continue
        imgs = [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE"]
        if not imgs:
            m["asset"], m["einfarbig"] = "eigen", 1
        elif len(imgs) == 1 and m.name.startswith(("bild_", "globus_")):
            m["asset"] = "eigen"
    for o in r.scene.objects:
        if o.type != "MESH" or o.name in r.uniques:
            continue
        if o.data.uv_layers and o.data.materials and all(m and m.get("einfarbig") for m in o.data.materials):
            uv = o.data.uv_layers[0].data
            uv.foreach_set("uv", np.full(len(uv) * 2, 0.5, np.float32))
            o["px"] = 1e-6
        elif o.data.materials and o.data.materials[0] and o.data.materials[0].name.startswith("bild_") and max(b - a for a, b in zip(*r._bbox(o.data))) < 0.30:
            # small labels: at the common density the writing blurs, and their few lightmap texels share compression blocks
            # with whatever lies next to them, which shows as coloured streaks
            o["px"], o["dens"] = 3.0, 3.0
