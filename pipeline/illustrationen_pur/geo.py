"""
Drawing models: small meshes made for being drawn, not for being rendered.

Every surface piece carries its normals (contours are the zero set of normal · view), a hatching direction that follows the form,
and the edges a draughtswoman would draw as explicit curves with the normals of both neighbours. Units: metres, Z up, +X forward.

Profiles and sections are lists: a tuple is a corner, a list of tuples is a smooth stretch.
"""
import math

import numpy as np
import bpy  # noqa: F401  (provides mathutils)
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

A = lambda x: np.asarray(x, dtype=np.float64)


def norm(v):
    v = A(v)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Curve:
    """Feature line. n1/n2: normals of the two adjoining faces per point (None = always drawn)."""

    def __init__(self, pts, n1=None, n2=None, closed=False, kind="kante", w=1.0):
        self.pts, self.n1, self.n2, self.closed, self.kind, self.w = A(pts), n1, n2, closed, kind, w


class Mesh:
    def __init__(self, V, N, T, H, curves=(), mat="papier", **k):
        self.V, self.N, self.T, self.H = A(V), A(N), np.asarray(T, dtype=np.int64), A(H)
        self.P = k.pop("P", np.zeros(len(self.T), dtype=np.int64))  # patch index per triangle
        self.curves, self.mat = list(curves), mat
        self.sheet = k.pop("sheet", False)  # single surface seen from both sides
        self.w = k.pop("w", 1.0)            # line weight
        self.hatch = k.pop("hatch", 1.0)    # 0 = never hatched
        self.outline = k.pop("outline", True)
        self.name = k.pop("name", "")
        assert not k, k

    def copy(self):
        m = Mesh(self.V.copy(), self.N.copy(), self.T, self.H.copy(), [Curve(c.pts, c.n1, c.n2, c.closed, c.kind, c.w) for c in self.curves], self.mat, P=self.P)
        for a in ("sheet", "w", "hatch", "outline", "name"):
            setattr(m, a, getattr(self, a))
        return m


# ---------------------------------------------------------------- groups and transforms

def flat(*gs):
    out = []
    for g in gs:
        if g is None:
            continue
        out.extend([g] if isinstance(g, Mesh) else flat(*g))
    return out


def rot(ax=0.0, ay=0.0, az=0.0):
    """Degrees, applied X, then Y, then Z."""
    x, y, z = map(math.radians, (ax, ay, az))
    X = A([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Y = A([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Z = A([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
    return Z @ Y @ X


def align(d, up=(0, 0, 1)):
    """Rotation taking +Z to d."""
    z = norm(d)
    x = np.cross(up, z)
    if np.linalg.norm(x) < 1e-6:
        x = A([1, 0, 0])
    x = norm(x)
    return np.stack([x, np.cross(z, x), z], axis=1)


def move(g, pos=(0, 0, 0), r=None, s=1.0):
    """Rotated, scaled (number or per axis), then translated copy of a mesh or group."""
    R = np.eye(3) if r is None else A(r)
    S = A([s, s, s]) if np.isscalar(s) else A(s)
    M = R * S  # scales the columns
    Mi = R / S
    pos = A(pos)
    out = []
    for m in flat(g):
        c = m.copy()
        c.V = m.V @ M.T + pos
        c.N = norm(m.N @ Mi.T)
        c.H = m.H @ M.T
        c.curves = [Curve(k.pts @ M.T + pos, None if k.n1 is None else norm(k.n1 @ Mi.T), None if k.n2 is None else norm(k.n2 @ Mi.T), k.closed, k.kind, k.w)
                    for k in m.curves]
        out.append(c)
    return out


def paint(g, mat=None, **k):
    out = flat(g)
    for m in out:
        if mat:
            m.mat = mat
        for a, v in k.items():
            setattr(m, a, v)
    return out


def rings(g, axis):
    """Hatching runs in rings around the axis."""
    for m in flat(g):
        h = np.cross(m.N, norm(axis))
        m.H = np.where(np.linalg.norm(h, axis=1, keepdims=True) > 0.05, h, m.H)
    return g


def along(g, d):
    """Hatching runs along d, laid into the surface."""
    d = norm(d)
    for m in flat(g):
        h = d - m.N * (m.N @ d)[:, None]
        m.H = np.where(np.linalg.norm(h, axis=1, keepdims=True) > 0.05, h, m.H)
    return g


# ---------------------------------------------------------------- building blocks

def arc(cx, cy, r, a0, a1, n=None, ry=None):
    n = n or max(4, int(abs(a1 - a0) / 7) + 2)
    return [(cx + r * math.cos(math.radians(a)), cy + (ry or r) * math.sin(math.radians(a))) for a in np.linspace(a0, a1, n)]


def spline(pts, n=12, closed=False):
    """Catmull-Rom through points of any dimension."""
    p = A(pts)
    k = len(p)
    idx = (lambda i: i % k) if closed else (lambda i: min(max(i, 0), k - 1))
    out = []
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    for i in range(k if closed else k - 1):
        a, b, c, d = p[idx(i - 1)], p[i], p[idx(i + 1)], p[idx(i + 2)]
        if not closed:
            a = 2 * b - c if i == 0 else a
            d = 2 * c - b if i == k - 2 else d
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[:1] if closed else p[-1:])
    return np.concatenate(out)


def runs(section, closed=False):
    """Corner/smooth list → list of (n, 2) arrays, one per smooth stretch."""
    out, last, first = [], None, None
    for e in section:
        pts = [e] if isinstance(e, tuple) else [tuple(p) for p in e]
        if first is None:
            first = pts[0]
        if last is not None and math.dist(last, pts[0]) > 1e-7:
            out.append(A([last, pts[0]]))
        if len(pts) > 1:
            out.append(A(pts))
        last = pts[-1]
    if closed and math.dist(last, first) > 1e-7:
        out.append(A([last, first]))
    return out


def _run_normals(q):
    t = np.gradient(q, axis=0)
    return norm(np.stack([t[:, 1], -t[:, 0]], axis=1))


def _densify(q, step):
    """Straight two-point stretches get intermediate points, so that hatching and contours have something to hold on to."""
    if len(q) > 2 or step is None:
        return q
    n = max(2, int(math.ceil(np.linalg.norm(q[1] - q[0]) / step)) + 1)
    return q[0] + (q[1] - q[0]) * np.linspace(0, 1, min(n, 24))[:, None]


def grid(P, N, H, curves=(), mat="papier", **k):
    """Mesh from an (nu, nv, 3) grid."""
    nu, nv = P.shape[:2]
    i = np.arange(nu * nv).reshape(nu, nv)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    return Mesh(P.reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]), H.reshape(-1, 3), curves, mat, **k)


def join(ms, mat=None, **k):
    ms = flat(ms)
    V, N, T, H, P, C, o, p = [], [], [], [], [], [], 0, 0
    for m in ms:
        V.append(m.V), N.append(m.N), T.append(m.T + o), H.append(m.H), P.append(m.P + p)
        C.extend(m.curves)
        o += len(m.V)
        p += int(m.P.max(initial=0)) + 1
    r = Mesh(np.concatenate(V), np.concatenate(N), np.concatenate(T), np.concatenate(H), C, mat or ms[0].mat, P=np.concatenate(P), **k)
    r.sheet = ms[0].sheet if "sheet" not in k else k["sheet"]
    return r


def lathe(profile, seg=72, mat="papier", hatch="ring", a0=0.0, a1=360.0, crease=22, **k):
    """Body of revolution around Z. Profile (r, z) from the bottom axis outwards and up; the outside is on its right."""
    full = abs(a1 - a0) >= 360
    ang = np.radians(np.linspace(a0, a1, seg + 1))
    ca, sa = np.cos(ang), np.sin(ang)
    parts, rr = [], runs(profile)
    ns = []
    for q in rr:
        q = _densify(q, None if abs(q[0, 1] - q[-1, 1]) < 1e-9 else 0.02)
        n = _run_normals(q)
        ns.append((q, n))
        P = np.stack([q[:, 0:1] * ca, q[:, 0:1] * sa, np.repeat(q[:, 1:2], len(ang), 1)], -1)
        N = np.stack([n[:, 0:1] * ca, n[:, 0:1] * sa, np.repeat(n[:, 1:2], len(ang), 1)], -1)
        if hatch == "ring":
            H = np.broadcast_to(np.stack([-sa, ca, 0 * sa], -1), P.shape)
            if q[:, 0].min() < 1e-6 and np.abs(n[:, 1]).min() > 0.85:  # a disc: rings have no direction in the middle
                H = np.broadcast_to(A([0.94, 0.34, 0.0]), P.shape)
        else:
            t = np.gradient(q, axis=0)
            H = np.stack([t[:, 0:1] * ca, t[:, 0:1] * sa, np.repeat(t[:, 1:2], len(ang), 1)], -1)
        parts.append(grid(P, N, H.copy(), mat=mat))
    ring = lambda r, z: np.stack([r * ca, r * sa, np.full_like(ca, z)], -1)
    C = []
    for i in range(len(rr) + 1):
        a, b = ns[i - 1] if i > 0 else None, ns[i] if i < len(rr) else None
        (r, z) = b[0][0] if b else a[0][-1]
        if r < 1e-6:
            continue
        n1 = a[1][-1] if a else None
        n2 = b[1][0] if b else None
        if n1 is not None and n2 is not None and np.degrees(np.arccos(np.clip(n1 @ n2, -1, 1))) < crease:
            continue
        w = lambda n: None if n is None else ring(n[0], n[1])
        C.append(Curve(ring(r, z), w(n1), w(n2), closed=full))
    m = join(parts, mat, **k)
    if not full:
        for x in (0, -1):
            e = A([ca[x], sa[x], 0])
            for q, n in ns:
                C.append(Curve(np.outer(q[:, 0], e) + np.outer(q[:, 1], [0, 0, 1])))
    m.curves = C
    return m


def ball(r, center=(0, 0, 0), mat="stahl", axis=(0.5, -0.4, 0.75), seg=72, **k):
    m = lathe([[(r * math.sin(t), -r * math.cos(t)) for t in np.linspace(0, math.pi, 37)]], seg, mat, **k)
    m.V += A(center)
    return rings(m, axis)


def frames(path, up=(0, 0, 1), closed=False, twist=False):
    p = A(path)
    if closed:
        t = norm(np.roll(p, -1, 0) - np.roll(p, 1, 0))
    else:
        t = norm(np.gradient(p, axis=0))
    if twist:  # parallel transport, for ropes and wires
        s = np.cross(up, t[0])
        s = norm(s) if np.linalg.norm(s) > 1e-3 else norm(np.cross([1, 0.1, 0], t[0]))
        S = [s]
        for i in range(1, len(p)):
            s = s - t[i] * (s @ t[i])
            s = norm(s)
            S.append(s)
        S = A(S)
    else:
        S = norm(np.cross(A(up), t))
    return p, t, S, np.cross(t, S)


def sweep(section, path, up=(0, 0, 1), closed_path=False, closed=True, caps=True, mat="papier", hatch="along", crease=22, twist=False, sheet=False, step=0.02, scale=None, **k):
    """Section (a = left, b = up, counter-clockwise when it comes towards you) along a path."""
    path = A(path)
    if len(path) == 2 and step:
        path = path[0] + (path[1] - path[0]) * np.linspace(0, 1, max(2, min(40, int(np.linalg.norm(path[1] - path[0]) / step) + 1)))[:, None]
    if scale is not None and len(scale) != len(path):
        scale = np.interp(np.linspace(0, 1, len(path)), np.linspace(0, 1, len(scale)), scale)
    p, t, S, U = frames(path, up, closed_path, twist)
    if closed_path:
        p, t, S, U = (np.concatenate([x, x[:1]]) for x in (p, t, S, U))
    sc = np.ones(len(p)) if scale is None else A(scale)
    rr = runs(section, closed)
    parts, ns = [], []
    at = lambda q: p[:, None] + (S[:, None] * q[None, :, :1] + U[:, None] * q[None, :, 1:]) * sc[:, None, None]
    vec = lambda n: S[:, None] * n[None, :, :1] + U[:, None] * n[None, :, 1:]
    for q in rr:
        q = _densify(q, 0.03)
        n = _run_normals(q)
        ns.append((q, n))
        P, N = at(q), vec(n)
        if hatch == "along":
            H = np.broadcast_to(t[:, None], P.shape)
        else:
            H = vec(np.gradient(q, axis=0))
        parts.append(grid(P, N, H.copy(), mat=mat))
    m = join(parts, mat, sheet=sheet, **k)
    C, nr = [], len(rr)
    for i in range(nr if closed else nr + 1):
        a = ns[i - 1] if closed or i > 0 else None
        b = ns[i] if i < nr else None
        n1, n2 = (a[1][-1] if a else None), (b[1][0] if b else None)
        if n1 is not None and n2 is not None and np.degrees(np.arccos(np.clip(n1 @ n2, -1, 1))) < crease:
            continue
        q = b[0][0] if b else a[0][-1]
        w = lambda n: None if n is None else vec(n[None])[:, 0]
        C.append(Curve(at(q[None])[:, 0], w(n1), w(n2), closed=closed_path))
    if not closed_path:
        ring = np.concatenate([q if not closed or i == nr - 1 else q[:-1] for i, (q, _) in enumerate(ns)])
        for e, s in ((0, -1), (-1, 1)):
            nn = np.tile(t[e] * s, (1, 1))
            for q, n in ns:
                C.append(Curve(at(q)[e], vec(n)[e], np.repeat(nn, len(q), 0)))
            if caps and closed:
                r2 = ring[:-1] if np.allclose(ring[0], ring[-1]) else ring
                m = join([m, cap(at(r2)[e], t[e] * s, S[e] if hatch != "along" else U[e] + 0.6 * S[e], mat)], mat, sheet=sheet, **k)
    m.curves = C
    return m


def cap(P, n, h, mat="papier", holes=(), refine=True):
    """Flat polygon, triangulated."""
    loops = [A(P), *[A(q) for q in holes]]
    tri = tessellate_polygon([[Vector(v) for v in l] for l in loops])
    V = np.concatenate(loops)
    n = norm(n)
    h = A(h) - n * (n @ A(h))
    return Mesh(V, np.tile(n, (len(V), 1)), tri, np.tile(norm(h), (len(V), 1)), mat=mat)


def box(dx, dy, dz, at=(0, 0, 0), mat="buche", grain=None, base=True, **k):
    """Cuboid, centred in x and y, standing on z = 0 (base) or centred in z too."""
    z = 0 if base else -dz / 2
    sec = [(-dy / 2, z), (dy / 2, z), (dy / 2, z + dz), (-dy / 2, z + dz)]
    m = sweep(sec, [(-dx / 2, 0, 0), (dx / 2, 0, 0)], mat=mat, **k)
    m.V += A(at)
    for c in m.curves:
        c.pts = c.pts + A(at)
    # slanted parallel hatching inside each face, as in an engineer's sketch
    n = m.N
    h = np.where(np.abs(n[:, 2:]) > 0.7, A([1, 0.0, 0]), np.where(np.abs(n[:, :1]) > 0.7, A([0, 0.62, 0.78]), A([0.62, 0, 0.78])))
    m.H = h
    if grain is not None:
        along(m, grain)
    return m


def extrude(section, h, at=(0, 0, 0), holes=(), mat="papier", hatch="ring", **k):
    """Flat shape in x/y with thickness along Z. Holes: further sections, clockwise or not."""
    def side(sec, sign):
        # sweep along Z: side vector S = up × t; pick up so that section axes are x, y
        m = sweep([tuple(e) if isinstance(e, tuple) else [tuple(q) for q in e] for e in sec], [(0, 0, 0), (0, 0, h)], up=(0, 1, 0), caps=False, mat=mat,
                  hatch="ring" if hatch == "ring" else "along", step=0.02)
        return m
    outer = side(section, 1)
    loops = [np.concatenate([q[:-1] for q in runs(section, True)])]
    ms = [outer]
    for s in holes:
        m = side(s, -1)
        q = np.concatenate([q[:-1] for q in runs(s, True)])
        area = 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
        if area > 0:  # wall of a hole looks inwards
            m.N = -m.N
            for c in m.curves:
                c.n1 = c.n1 if c.n1 is None or np.abs(c.n1[0, 2]) > 0.9 else -c.n1
                c.n2 = c.n2 if c.n2 is None or np.abs(c.n2[0, 2]) > 0.9 else -c.n2
        ms.append(m)
        loops.append(q)
    C = [c for m in ms for c in m.curves]
    l3 = lambda q, z: np.concatenate([q, np.full((len(q), 1), z)], 1)
    for z, s in ((0, -1), (h, 1)):
        ms.append(cap(l3(loops[0], z), (0, 0, s), (1, 0.7, 0), mat, [l3(q, z) for q in loops[1:]]))
    r = join(ms, mat, **k)
    r.curves = C
    r.V = r.V + A(at)
    for c in r.curves:
        c.pts = c.pts + A(at)
    return r


def tube(path, r, seg=14, closed=False, mat="eisen", ends="flat", radii=None, **k):
    sec = [[(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, seg + 1)]]
    return sweep(sec, path, closed_path=closed, caps=not closed, mat=mat, hatch="ring", twist=True, crease=200, scale=radii, **k)


def cyl(r, h, at=(0, 0, 0), mat="messing", d=None, seg=48, base=True, hatch="ring", **k):
    z = 0 if base else -h / 2
    m = lathe([(0, z), (r, z), (r, z + h), (0, z + h)], seg, mat, hatch, **k)
    if d is not None:
        return move(m, at, align(d))[0]
    return move(m, at)[0]


def sheet(f, nu=40, nv=40, mat="papier", hatch=None, borders=True, **k):
    """Open surface f(u, v) → point, u and v arrays in 0…1. Drawn from both sides, border as curve."""
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing="ij")
    P = np.stack(f(u, v), -1).astype(np.float64)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = norm(np.cross(du, dv))
    H = du if hatch != "v" else dv
    C = [Curve(P[0]), Curve(P[-1]), Curve(P[:, 0]), Curve(P[:, -1])] if borders else []
    return grid(P, N, norm(H), C, mat, sheet=True, **k)


def surface(sdf, lo, hi, step, mat="haut", bones=None, **k):
    """Smooth body from a signed distance function (vectorised, (…, 3) → …) with surface nets."""
    lo, hi = A(lo), A(hi)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[i] + step * np.arange(n[i]) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    D = np.concatenate([sdf(G[i:i + 16]) for i in range(0, n[0], 16)])
    s = D < 0
    cnt = np.zeros(n - 1)
    acc = np.zeros((*(n - 1), 3))
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    sl = lambda o: tuple(slice(o[i], n[i] - 1 + o[i]) for i in range(3))
    for a in corners:
        for i in range(3):
            if a[i]:
                continue
            b = tuple(a[j] + (j == i) for j in range(3))
            da, db = D[sl(a)], D[sl(b)]
            hit = (da < 0) != (db < 0)
            t = np.where(hit, da / np.where(hit, da - db, 1), 0)
            p = np.empty((*da.shape, 3))
            for j in range(3):
                p[..., j] = a[j] + (t if j == i else 0)
            acc += p * hit[..., None]
            cnt += hit
    on = cnt > 0
    idx = -np.ones(cnt.shape, dtype=np.int64)
    idx[on] = np.arange(on.sum())
    cell = np.stack(np.nonzero(on), -1)
    V = lo + step * (cell + acc[on] / cnt[on][:, None])
    T = []
    for i in range(3):
        j, l = (i + 1) % 3, (i + 2) % 3
        a = np.take(s, range(0, n[i] - 1), i)
        b = np.take(s, range(1, n[i]), i)
        q = np.stack(np.nonzero(a != b), -1)
        q = q[(q[:, j] > 0) & (q[:, l] > 0) & (q[:, j] < n[j] - 1) & (q[:, l] < n[l] - 1)]
        c = []
        for dj, dl in ((1, 1), (0, 1), (0, 0), (1, 0)):
            o = q.copy()
            o[:, j] -= dj
            o[:, l] -= dl
            c.append(idx[tuple(o.T)])
        T += [np.stack([c[0], c[1], c[2]], 1), np.stack([c[0], c[2], c[3]], 1)]
    T = np.concatenate(T)
    T = T[(T >= 0).all(1)]
    grad = lambda p, e: np.stack([sdf(p + e * np.eye(3)[i]) - sdf(p - e * np.eye(3)[i]) for i in range(3)], -1)
    N = norm(grad(V, step * 0.7))
    for _ in range(2):  # pull the vertices onto the surface
        V = V - N * sdf(V)[:, None]
    N = norm(grad(V, step * 0.7))
    H = np.cross(N, bones(V)) if bones else np.cross(N, [0.3, 0.2, 1])
    return Mesh(V, N, T, norm(H), mat=mat, **k)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def capsule(p, a, b, ra, rb=None):
    """Round cone distance (good enough for limbs)."""
    a, b = A(a), A(b)
    rb = ra if rb is None else rb
    d = b - a
    t = np.clip(((p - a) @ d) / max(d @ d, 1e-12), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def on(m, pts, off=0.0004):
    """Projects points onto the nearest vertices' tangent planes of a mesh: for creases, nails and seams drawn on a body."""
    from scipy.spatial import cKDTree
    m = join(m) if isinstance(m, list) else m
    pts = A(pts)
    _, i = cKDTree(m.V).query(pts)
    n = m.N[i]
    return pts - n * ((pts - m.V[i]) * n).sum(-1, keepdims=True) + n * off, n
