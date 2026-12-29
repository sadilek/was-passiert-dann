"""
Camera, picture buffers and visible lines of a scene of geo.Mesh.

`buffers()` lets Cycles write the index of the visible triangle per pixel; position, normal and hatching direction follow from
that exactly. A second, small render of the scene in plain clay gives light and shadow. `lines()` returns the visible feature
lines and contours as 2D polylines with weight.
"""
import math
import os
import pathlib
import tempfile

import bpy
import numpy as np
from scipy.ndimage import maximum_filter

from geo import A, Curve, flat, join, norm

KLEIN = 1.0  # < 1: quick preview

# paint → (brightness of the clay, used for tone)
HELL = {"papier": 0.9, "buche": 0.78, "nussbaum": 0.5, "messing": 0.62, "eisen": 0.16, "stahl": 0.3, "kupfer": 0.5, "creme": 0.92, "rot": 0.42, "petrol": 0.32,
        "leder": 0.45, "glas": 0.95, "haut": 0.95, "stoff": 0.85, "karton": 0.65, "ton": 0.6, "gruen": 0.5, "gummi": 0.42, "elfenbein": 0.95, "chrom": 0.72,
        "wachs": 0.95, "brot": 0.66, "korb": 0.68, "dunkel": 0.1, "putz": 0.9, "boden": 0.8, "eis": 0.95, "tinte": 0.1, "blau": 0.4, "stroh": 0.8, "mantel": 0.38, "band": 0.8, "bakelit": 0.2, "spiegel": 0.8, "bluete": 0.8, "ballon": 0.5, "lack": 0.3, "haar": 0.8, "papier_": 0.92, "ocker_": 0.7, "fluessig": 0.5, "sand": 0.75, "blech": 0.7, "tee": 0.4, "ziegel": 0.55, "laub": 0.5, "kupfer_": 0.62, "rauch": 0.95, "gras": 0.6}
HELL = {k: v ** 0.62 for k, v in HELL.items()}  # hatching means shade first, local colour second


class Camera:
    def __init__(self, at, az, el, dist, lens=60, size=(1600, 1200), shift=(0, 0), roll=0):
        """az 0 = looking along +Y (from the front), positive turns the viewer to the right; el = height angle in degrees."""
        a, e = math.radians(az), math.radians(el)
        self.at = A(at)
        back = A([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
        self.pos = self.at + back * dist
        self.w, self.h = int(size[0] * KLEIN), int(size[1] * KLEIN)
        self.f = lens / 36 * self.w
        fwd = -back
        right = norm(np.cross(fwd, [0, 0, 1]))
        up = np.cross(right, fwd)
        c, s = math.cos(math.radians(roll)), math.sin(math.radians(roll))
        self.R = np.stack([right * c + up * s, up * c - right * s, fwd])  # rows
        self.shift = shift  # in picture widths
        self.lens = lens

    def fit(self, meshes, box=(0.07, 0.08, 0.93, 0.92), skip=("schatten",)):
        """Zooms and shifts the picture so that the meshes fill the box (fractions of the picture)."""
        P = np.concatenate([np.concatenate([m.V, *[c.pts for c in m.curves[:0]]]) for m in meshes if m.name not in skip])
        self.shift = (0, 0)
        q, _ = self.project(P)
        lo, hi = q.min(0), q.max(0)
        bw, bh = (box[2] - box[0]) * self.w, (box[3] - box[1]) * self.h
        k = min(bw / (hi[0] - lo[0]), bh / (hi[1] - lo[1]))
        self.f *= k
        self.lens *= k
        q, _ = self.project(P)
        c = (q.min(0) + q.max(0)) / 2
        t = np.array([(box[0] + box[2]) / 2 * self.w, (box[1] + box[3]) / 2 * self.h])
        self.shift = tuple(((t - c) / self.w).tolist())
        return self

    def cam(self, p):
        return (A(p) - self.pos) @ self.R.T

    def project(self, p):
        q = self.cam(p)
        z = np.maximum(q[..., 2], 1e-6)
        return np.stack([self.w / 2 + self.f * q[..., 0] / z + self.shift[0] * self.w, self.h / 2 - self.f * q[..., 1] / z + self.shift[1] * self.w], -1), q[..., 2]

    def rays(self, x, y):
        d = np.stack([(x - self.w / 2 - self.shift[0] * self.w) / self.f, -(y - self.h / 2 - self.shift[1] * self.w) / self.f, np.ones_like(x)], -1)
        return d @ self.R  # not normalised: depth 1 along the view axis

    def blender(self, scene):
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(c)
        from mathutils import Matrix
        R = self.R
        c.matrix_world = Matrix([[R[0][i], R[1][i], -R[2][i], self.pos[i]] for i in range(3)] + [[0, 0, 0, 1]])
        c.data.sensor_width = 36
        c.data.sensor_fit = "HORIZONTAL"
        c.data.lens = self.lens
        c.data.clip_start, c.data.clip_end = 0.005, 500
        c.data.shift_x, c.data.shift_y = -self.shift[0], self.shift[1]
        scene.camera = c


def _object(name, m, material, collection, fid=None):
    me = bpy.data.meshes.new(name)
    # triangles without area (centre of a body of revolution) would spoil the shading normals around them
    a, b, c = (m.V[m.T[:, i]] for i in range(3))
    da = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    ok = np.flatnonzero(da > 1e-9 * max(1e-9, np.median(da) / 1e-6)) if len(m.T) else np.zeros(0, int)
    T = m.T[ok]
    me.vertices.add(len(m.V))
    me.vertices.foreach_set("co", m.V.astype(np.float32).ravel())
    me.loops.add(len(T) * 3)
    me.loops.foreach_set("vertex_index", T.astype(np.int32).ravel())
    me.polygons.add(len(T))
    me.polygons.foreach_set("loop_start", np.arange(0, len(T) * 3, 3, dtype=np.int32))
    if fid is not None:
        a = me.attributes.new("fid", "FLOAT_COLOR", "FACE")
        c = np.zeros((len(T), 4), np.float32)
        c[:, 0] = fid + 1 + ok
        a.data.foreach_set("color", c.ravel())
    me.update()
    me.polygons.foreach_set("use_smooth", np.ones(len(T), bool))
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    collection.objects.link(o)
    return o


def _render(scene, path):
    s = scene.render.image_settings
    s.file_format, s.color_depth, s.color_mode = "OPEN_EXR", "32", "RGB"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(str(path))
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * im.channels, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, im.channels)[::-1].copy()
    bpy.data.images.remove(im)
    os.unlink(path)
    return a


class Buffers:
    keep = None  # bool map: where anything may be drawn at all


def buffers(meshes, cam, sun=(-0.5, -0.55, 0.9), sun_strength=2.6, sky=0.55, soft=6, ground=True, tone_res=0.5, samples=48, lamps=(), ref=None):
    """→ Buffers: obj, patch (int maps, -1 = nothing, obj -2 = ground), depth, pos, nrm, hat, lum (light × clay)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Raw"
    cam.blender(sc)
    solid = [(i, m) for i, m in enumerate(meshes) if m.mat != "glas" and m.name != "schatten"]

    emit = bpy.data.materials.new("fid")
    nt = emit.node_tree if emit.node_tree else None
    if nt is None:
        emit.use_nodes = True
        nt = emit.node_tree
    nt.nodes.clear()
    at, em, ou = nt.nodes.new("ShaderNodeAttribute"), nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
    at.attribute_name = "fid"
    nt.links.new(at.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], ou.inputs["Surface"])

    clay = {}
    def material(hell):
        if hell not in clay:
            m = bpy.data.materials.new(f"ton{hell}")
            if not m.node_tree:
                m.use_nodes = True
            t = m.node_tree
            t.nodes.clear()
            d, o = t.nodes.new("ShaderNodeBsdfDiffuse"), t.nodes.new("ShaderNodeOutputMaterial")
            d.inputs["Color"].default_value = (hell, hell, hell, 1)
            t.links.new(d.outputs[0], o.inputs["Surface"])
            clay[hell] = m
        return clay[hell]

    objs, start, off = [], {}, 0
    for i, m in enumerate(meshes):
        if m.mat != "glas" and m.name != "schatten":
            start[i] = off
            objs.append((_object(f"m{i}", m, emit, sc.collection, off), m))
            off += len(m.T)
        else:
            o = _object(f"m{i}", m, emit, sc.collection)
            o.visible_camera = False
            o.hide_render = True
            objs.append((o, m))
    tmp = pathlib.Path(tempfile.mkdtemp())
    w = bpy.data.worlds.new("w")
    sc.world = w
    if not w.node_tree:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0, 0, 0, 1)
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = cam.w, cam.h, 100
    c = sc.cycles
    c.samples, c.use_adaptive_sampling, c.use_denoising, c.pixel_filter_type, c.filter_width = 1, False, False, "BOX", 0.01
    c.max_bounces = 0
    fid = np.rint(_render(sc, tmp / "f.exr")[..., 0]).astype(np.int64) - 1

    B = Buffers()
    H, W = fid.shape
    y, x = np.mgrid[0:H, 0:W].astype(np.float64) + 0.5
    ray = cam.rays(x, y)
    B.obj = np.full((H, W), -1, np.int32)
    B.patch = np.full((H, W), -1, np.int32)
    B.depth = np.full((H, W), 1e6)
    B.pos, B.nrm, B.hat = (np.zeros((H, W, 3)) for _ in range(3))
    hit = fid >= 0
    if solid:
        V0 = np.cumsum([0] + [len(m.V) for _, m in solid])
        V = np.concatenate([m.V for _, m in solid])
        N = np.concatenate([m.N for _, m in solid])
        Hh = np.concatenate([m.H for _, m in solid])
        T = np.concatenate([m.T + v for (_, m), v in zip(solid, V0)])
        oid = np.concatenate([np.full(len(m.T), i) for i, m in solid])
        pat, k = [], 0
        for _, m in solid:
            pat.append(m.P + k)
            k += int(m.P.max(initial=0)) + 1
        pat = np.concatenate(pat)
        f = fid[hit]
        a, b, d = V[T[f, 0]], V[T[f, 1]], V[T[f, 2]]
        n = np.cross(b - a, d - a)
        rr = ray[hit]
        den = (n * rr).sum(-1)
        t = (n * (a - cam.pos)).sum(-1) / np.where(np.abs(den) < 1e-20, 1e-20, den)
        p = cam.pos + rr * t[:, None]
        nn = (n * n).sum(-1)
        wb = (np.cross(p - a, d - a) * n).sum(-1) / np.maximum(nn, 1e-30)
        wc = (np.cross(b - a, p - a) * n).sum(-1) / np.maximum(nn, 1e-30)
        wb, wc = np.clip(wb, 0, 1), np.clip(wc, 0, 1)
        wa = np.clip(1 - wb - wc, 0, 1)
        mix = lambda X: X[T[f, 0]] * wa[:, None] + X[T[f, 1]] * wb[:, None] + X[T[f, 2]] * wc[:, None]
        nr = norm(mix(N))
        nr = np.where(((nr * rr).sum(-1) > 0)[:, None], -nr, nr)
        B.obj[hit], B.patch[hit], B.depth[hit] = oid[f], pat[f], t
        B.pos[hit], B.nrm[hit], B.hat[hit] = p, nr, norm(mix(Hh))
    if ground:
        t = -cam.pos[2] / np.where(np.abs(ray[..., 2]) < 1e-9, 1e-9, ray[..., 2])
        g = ~hit & (ray[..., 2] < -1e-3) & (t > 0) & (t < 40)
        B.obj[g] = -2
        B.patch[g] = -2
        B.depth[g] = t[g]
        B.pos[g] = cam.pos + ray[g] * t[g][:, None]
        B.nrm[g] = (0, 0, 1)
        B.hat[g] = cam.R[0] + 0.12 * cam.R[2] * np.array([1, 1, 0])

    # clay render
    for o, m in objs:
        o.hide_render = False
        if m.name == "luft":  # walls and roofs that must not take the light away
            o.visible_shadow = o.visible_diffuse = False
        o.data.materials.clear()
        o.data.materials.append(material(HELL.get(m.mat, 0.8)))
    if ground:
        S = 60
        o = _object("boden", join_plane(S), material(0.85), sc.collection)
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = sky
    L = bpy.data.objects.new("sonne", bpy.data.lights.new("sonne", "SUN"))
    L.data.energy, L.data.angle = sun_strength, math.radians(soft)
    from mathutils import Vector
    L.rotation_euler = Vector(sun).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(L)
    for pos, power, rad in lamps:
        P = bpy.data.objects.new("lampe", bpy.data.lights.new("lampe", "POINT"))
        P.data.energy, P.data.shadow_soft_size = power, rad
        P.location = pos
        sc.collection.objects.link(P)
    r.resolution_x, r.resolution_y = int(cam.w * tone_res), int(cam.h * tone_res)
    c.samples, c.use_denoising, c.filter_width, c.max_bounces, c.pixel_filter_type = samples, True, 1.5, 3, "BLACKMAN_HARRIS"
    c.denoiser = "OPENIMAGEDENOISE"
    lum = _render(sc, tmp / "t.exr")[..., 0]
    from scipy.ndimage import zoom
    B.lum = zoom(lum, (H / lum.shape[0], W / lum.shape[1]), order=1)[:H, :W]
    ref = ref or sun_strength / math.pi * norm(A(sun))[2] + sky  # sunlit white ground
    B.lum = B.lum / ref
    B.sun = norm(A(sun))
    os.rmdir(tmp)
    return B


def join_plane(S):
    from geo import Mesh
    return Mesh([[-S, -S, 0], [S, -S, 0], [S, S, 0], [-S, S, 0]], [[0, 0, 1]] * 4, [[0, 1, 2], [0, 2, 3]], [[1, 0, 0]] * 4)


# ---------------------------------------------------------------- lines

class Line:
    """Visible stretch: 2D points, kind ('kontur' | 'kante' | 'fein'), weight, depth, outward direction of the shape (for the shaded side)."""

    def __init__(self, xy, kind, w, z, out, obj, cut):
        self.xy, self.kind, self.w, self.z, self.out, self.obj, self.cut = xy, kind, w, z, out, obj, cut


def contours(m, cam):
    """Zero set of normal · view on a triangle mesh as chained 3D polylines, back-facing (concave) stretches removed."""
    g = ((cam.pos - m.V) * m.N).sum(1)
    if len(m.T) == 0:
        return []
    G = g[m.T]
    s = G > 0
    k = s.sum(1)
    sel = (k == 1) | (k == 2)
    T, G, s = m.T[sel], G[sel], s[sel]
    if len(T) == 0:
        return []
    odd = np.where(s.sum(1) == 1, s.argmax(1), (~s).argmax(1))
    r = np.arange(len(T))
    a, b, c = T[r, odd], T[r, (odd + 1) % 3], T[r, (odd + 2) % 3]
    ga, gb, gc = g[a], g[b], g[c]
    t1, t2 = ga / (ga - gb), ga / (ga - gc)
    p1, p2 = m.V[a] + (m.V[b] - m.V[a]) * t1[:, None], m.V[a] + (m.V[c] - m.V[a]) * t2[:, None]
    n1, n2 = m.N[a] + (m.N[b] - m.N[a]) * t1[:, None], m.N[a] + (m.N[c] - m.N[a]) * t2[:, None]
    if not m.sheet:
        # convex towards the viewer? derivative of g along the view direction within the surface
        e1, e2 = m.V[b] - m.V[a], m.V[c] - m.V[a]
        n = np.cross(e1, e2)
        nn = np.maximum((n * n).sum(1), 1e-30)
        grad = (np.cross(n, e1) * (gc - ga)[:, None] - np.cross(n, e2) * (gb - ga)[:, None]) / nn[:, None]
        v = cam.pos - m.V[a]
        ok = (grad * v).sum(1) > 0
    else:
        ok = np.ones(len(T), bool)
    ei = lambda i, j: (np.minimum(i, j) * 10_000_000 + np.maximum(i, j))
    k1, k2 = ei(a, b)[ok], ei(a, c)[ok]
    p1, p2, n1, n2 = p1[ok], p2[ok], n1[ok], n2[ok]
    # weld seams of grids: identical positions get the same key
    q = np.concatenate([p1, p2])
    size = max(np.ptp(m.V, axis=0).max(), 1e-6)
    _, inv = np.unique(np.rint(q / (size * 2e-5)).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    i1, i2 = inv[:len(p1)], inv[len(p1):]
    P, Nn = np.zeros((inv.max() + 1 if len(inv) else 0, 3)), np.zeros((inv.max() + 1 if len(inv) else 0, 3))
    P[inv], Nn[inv] = q, np.concatenate([n1, n2])
    nb = {}
    for u, v in zip(i1.tolist(), i2.tolist()):
        if u != v:
            nb.setdefault(u, []).append(v)
            nb.setdefault(v, []).append(u)
    out, used = [], set()
    def walk(s0, s1):
        ch = [s0, s1]
        used.add((s0, s1)), used.add((s1, s0))
        while True:
            u = ch[-1]
            nx = [w for w in nb[u] if (u, w) not in used]
            if not nx or (len(nb[u]) > 2 and len(ch) > 2 and False):
                return ch
            d = P[u] - P[ch[-2]]
            w = max(nx, key=lambda w: float(d @ (P[w] - P[u])) / (np.linalg.norm(P[w] - P[u]) + 1e-12)) if len(nx) > 1 else nx[0]
            used.add((u, w)), used.add((w, u))
            ch.append(w)
            if w == s0:
                return ch
    starts = [u for u, l in nb.items() if len(l) == 1] + list(nb)
    for u in starts:
        for w in nb[u]:
            if (u, w) not in used:
                ch = walk(u, w)
                out.append(Curve(P[ch], n1=norm(Nn[ch]), closed=ch[0] == ch[-1], kind="kontur", w=m.w))
    return out


def resample(p, step, *extra):
    d = np.linalg.norm(np.diff(p, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(d)])
    n = max(2, int(round(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    f = lambda q: np.stack([np.interp(t, s, q[:, j]) for j in range(q.shape[1])], 1)
    return (f(p), *[None if e is None else f(e) for e in extra])


def smooth(p, k, closed=False):
    if k < 1 or len(p) < 5:
        return p
    q = np.concatenate([p[-1 - k:-1], p, p[1:k + 1]]) if closed else np.concatenate([2 * p[0] - p[k:0:-1] if len(p) > k else p[:0], p, 2 * p[-1] - p[-2:-k - 2:-1] if len(p) > k else p[:0]])
    if len(q) < len(p) + 2 * k:
        return p
    w = np.hanning(2 * k + 3)[1:-1]
    w /= w.sum()
    return np.stack([np.convolve(q[:, j], w, "valid") for j in range(p.shape[1])], 1)


def lines(meshes, cam, B, step=2.0, tol=0.0015):
    """All visible lines of the scene."""
    H, W = B.depth.shape
    far = np.maximum(maximum_filter(B.depth, 3), B.depth)
    obj_near = B.obj
    out = []
    for i, m in enumerate(meshes):
        if m.name == "schatten":
            continue
        cs = [*m.curves, *(contours(m, cam) if m.outline else [])]
        for c in cs:
            if len(c.pts) < 2:
                continue
            q = cam.cam(c.pts)
            if q[:, 2].min() < 0.01:
                continue
            xy, z = cam.project(c.pts)
            if xy[:, 0].max() < -40 or xy[:, 0].min() > W + 40 or xy[:, 1].max() < -40 or xy[:, 1].min() > H + 40:
                continue
            L = np.linalg.norm(np.diff(xy, axis=0), axis=1).sum()
            if L < 2.5:
                continue
            kind = np.zeros(len(xy))  # 1 = contour
            v = cam.pos - c.pts
            onorm = c.n1
            if c.kind == "kontur":
                kind[:] = 1
            elif c.kind == "kante" and c.n1 is not None and c.n2 is not None and not m.sheet:
                g1, g2 = (np.broadcast_to(c.n1, v.shape) * v).sum(1), (np.broadcast_to(c.n2, v.shape) * v).sum(1)
                both = (g1 < 0) & (g2 < 0)
                if both.all() and m.mat != "glas":
                    continue
                kind = ((g1 < 0) != (g2 < 0)).astype(float)
                onorm = np.where((g1 < 0)[:, None], c.n1, c.n2)
            elif c.kind == "kante":
                kind[:] = 1
                onorm = None
            zc = z[:, None]
            nn = np.zeros((len(xy), 3)) if onorm is None else np.broadcast_to(onorm, (len(xy), 3)).copy()
            o2 = np.stack([nn @ cam.R[0], -(nn @ cam.R[1])], 1)
            xy, zc, o2, kk = resample(xy, step, zc, o2, kind[:, None])
            zc, kk = zc[:, 0], kk[:, 0]
            xi, yi = np.floor(xy[:, 0]).astype(int), np.floor(xy[:, 1]).astype(int)
            inside = (xi >= 0) & (yi >= 0) & (xi < W) & (yi < H)
            xi, yi = np.clip(xi, 0, W - 1), np.clip(yi, 0, H - 1)
            vis = (zc <= far[yi, xi] + tol + 0.0012 * zc) | ~inside
            if m.mat == "glas":
                vis = zc <= B.depth[yi, xi] + 0.004
            if B.keep is not None:
                vis &= B.keep[yi, xi] & inside
            # tiny interruptions are noise
            vis = _heal(vis, 3)
            for a, b in _spans(vis):
                if b - a < 3:
                    continue
                if c.closed and a == 0 and b == len(vis) and True:
                    pass
                seg = slice(a, b)
                hid = (a > 0, b < len(vis))
                k = "fein" if c.kind == "fein" else ("kontur" if np.median(kk[seg]) > 0.5 else "kante")
                out.append(Line(xy[seg], k, c.w * m.w, float(np.median(zc[seg])), o2[seg], i, hid))
                out[-1].closed = c.closed and a == 0 and b == len(vis)
            if c.closed and len(vis) and vis[0] and vis[-1] and not vis.all():
                # stitch the two halves over the seam
                l = [k for k in out[-8:] if k.obj == i]
                A0 = next((k for k in l if np.allclose(k.xy[0], xy[0])), None)
                A1 = next((k for k in l if np.allclose(k.xy[-1], xy[-1])), None)
                if A0 is not None and A1 is not None and A0 is not A1:
                    A1.xy, A1.out = np.concatenate([A1.xy, A0.xy[1:]]), np.concatenate([A1.out, A0.out[1:]])
                    A1.cut = (True, True)
                    out.remove(A0)
    return out


def _spans(v):
    d = np.diff(np.concatenate([[0], v.astype(int), [0]]))
    return list(zip(np.nonzero(d == 1)[0].tolist(), np.nonzero(d == -1)[0].tolist()))


def _heal(v, n):
    v = v.copy()
    for a, b in _spans(~v):
        if b - a <= n and a > 0 and b < len(v):
            v[a:b] = True
    return v
