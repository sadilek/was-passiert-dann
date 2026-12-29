"""Second UV set: charts per object (own UVs if they do not overlap, else xatlas), then one tight pack per lightmap."""
import math

import numpy as np
import xatlas
from PIL import Image, ImageDraw
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def tri_data(me):
    """Triangles of a Blender mesh: corner loop indices (T×3), positions (T×3×3) in the mesh's own space."""
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    loops = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get("loops", loops)
    vi = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", vi)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    return loops.reshape(n, 3), vi, co.reshape(-1, 3)


def _area2(uv):
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    return np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2


def _overlaps(uv, n=768) -> bool:
    """True if the UV triangles overlap or leave 0…1."""
    if uv.min() < -0.002 or uv.max() > 1.002:
        return True
    p = uv * n
    img = Image.new("L", (n + 1, n + 1))
    d = ImageDraw.Draw(img)
    for t in p.reshape(-1, 6).tolist():
        d.polygon(t, fill=1)
    covered = float(np.asarray(img).sum())
    # PIL also paints the outline: subtract about half the outline of the outer borders by comparing with a tolerance
    return _area2(p).sum() > covered * 1.02


def _weld(uvw):
    """Corner array (N×k) → (unique rows, index per corner)."""
    q = np.round(uvw * 65536).astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return first, inv.ravel()


def _torn(loops, uv, n, eps):
    """Triangles with a corner whose UV differs from the UV another triangle of the same polygon has at that corner."""
    lo, hi = np.full((n, 2), np.inf), np.full((n, 2), -np.inf)
    np.minimum.at(lo, loops.ravel(), uv.reshape(-1, 2))
    np.maximum.at(hi, loops.ravel(), uv.reshape(-1, 2))
    return ((hi - lo)[loops] > eps).any((1, 2))


def _whole_polygons(me, loops, pos, uv):
    """
    xatlas works on triangles and may put the two halves of a quad into different charts. Blender stores one UV per polygon
    corner, so one half would end up stretched across the whole map. Such polygons get a flat chart of their own.
    """
    tp = np.empty(len(loops), np.int32)
    me.loop_triangles.foreach_get("polygon_index", tp)
    bad = np.unique(tp[_torn(loops, uv, len(me.loops), 1e-3)])
    if not len(bad):
        return uv
    k = np.isin(tp, bad)
    idx = np.searchsorted(bad, tp[k])
    p = pos[k].astype(np.float64)
    nrm = np.zeros((len(bad), 3))
    np.add.at(nrm, idx, np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True).clip(1e-12)
    a = np.eye(3)[np.abs(nrm).argmin(1)]
    t = np.cross(nrm, a)
    t /= np.linalg.norm(t, axis=1, keepdims=True).clip(1e-12)
    b = np.cross(nrm, t)
    flat = np.stack([np.einsum("tcx,tx->tc", p, t[idx]), np.einsum("tcx,tx->tc", p, b[idx])], 2)
    flat[..., 0] += (uv.max() + 1000 * (idx + 1))[:, None]             # far away from everything: stays a chart of its own
    uv = uv.copy()
    uv[k] = flat
    return uv


def charts(me, uv0: np.ndarray | None, whole=True):
    """
    Returns per-corner UVs in METRES (chart area = surface area) and the chart id of every triangle.
    me: mesh whose space is metric. uv0: per-loop UVs to reuse if possible. whole=False: layout of bakes before 25 Dec 2026.
    """
    loops, vi, co = tri_data(me)
    T = len(loops)
    pos = co[vi[loops]]                                    # T×3×3
    a3 = np.linalg.norm(np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0]), axis=1) / 2
    uv = None
    if uv0 is not None:
        c = uv0[loops]
        au = _area2(c)
        if not _overlaps(c) and (au[a3 > 1e-9] > 1e-12).mean() > 0.97:
            uv = c.astype(np.float64)
    if uv is None:
        at = xatlas.Atlas()
        first, inv = _weld(pos.reshape(-1, 3))
        at.add_mesh(pos.reshape(-1, 3)[first].astype(np.float32), inv.reshape(-1, 3).astype(np.uint32))
        co_ = xatlas.ChartOptions()
        co_.max_cost = 6.0
        co_.normal_deviation_weight = 1.0
        at.generate(co_, xatlas.PackOptions())
        _, ind, uvs = at.get_mesh(0)
        uv = (uvs[ind] * [at.width, at.height]).astype(np.float64)
        assert len(uv) == T, "xatlas dropped faces"
        if whole:
            uv = _whole_polygons(me, loops, pos, uv)
    # connected charts: corners welded by position and uv
    key = np.concatenate([pos.reshape(-1, 3), uv.reshape(-1, 2) * (10 if uv.max() < 2 else 0.02)], 1)
    _, inv = _weld(key)
    f = inv.reshape(-1, 3)
    n = inv.max() + 1
    g = coo_matrix((np.ones(T * 2), (np.r_[f[:, 0], f[:, 0]], np.r_[f[:, 1], f[:, 2]])), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    tri = lab[f[:, 0]]
    _, tri = np.unique(tri, return_inverse=True)
    k = tri.max() + 1
    s3, su = np.bincount(tri, a3, k), np.bincount(tri, _area2(uv), k)
    s = np.sqrt(np.maximum(s3, 1e-10) / np.maximum(su, 1e-14))
    uv = uv * s[tri][:, None, None]
    return loops, uv, tri


def pack(items, size: int, pad: int = 3):
    """
    items: list of (corner uvs in metres T×3×2, chart ids, density factor). Finds the largest common texel density that fits
    everything into size². Returns (list of corner uvs 0…1, texels per metre).
    """
    def attempt(tpm):
        rects, owner = [], []
        for i, (uv, tri, dens) in enumerate(items):
            k = tri.max() + 1
            lo, hi = np.full((k, 2), 1e18), np.full((k, 2), -1e18)
            for c in range(3):
                for ax in range(2):
                    np.minimum.at(lo[:, ax], tri, uv[:, c, ax])
                    np.maximum.at(hi[:, ax], tri, uv[:, c, ax])
            ext = (hi - lo) * tpm * dens
            # every chart covers at least two texels in each direction, otherwise the bake may miss it completely
            scale = np.where(ext < 2.0, 2.0 / np.maximum(ext, 1e-9), 1.0)
            rects.append(np.ceil(np.maximum(ext, 2.0)).astype(int) + pad + 1)
            owner.append((lo, scale))
        allr = np.concatenate(rects)
        pos = _skyline(allr, size)
        if pos is None:
            return None
        out, q = [], 0
        for i, (uv, tri, dens) in enumerate(items):
            k = len(rects[i])
            lo, scale = owner[i]
            p = pos[q:q + k]
            rot = p[:, 2] > 0
            loc = (uv - lo[tri][:, None]) * tpm * dens * scale[tri][:, None]
            loc = np.where(rot[tri][:, None, None], loc[..., ::-1], loc)
            out.append((loc + p[tri][:, None, :2] + (pad + 1) / 2) / size)
            q += k
        return out

    area = sum((np.bincount(t, _area2(u)).sum()) * d * d for u, t, d in items)
    hi = math.sqrt(size * size / area) * 1.0
    lo, best = 0.0, None
    x = hi * 0.72
    for _ in range(9):
        r = attempt(x)
        if r:
            lo, best = x, (r, x)
        else:
            hi = x
        x = (lo + hi) / 2 if lo else x * 0.85
        if lo and hi / lo < 1.02:
            break
    assert best, "Lightmap läuft über"
    return best


def _skyline(rects, size):
    """Shelf packing, charts laid down (w ≥ h) and sorted by height; small ones fill the ends of earlier shelves. N×3 or None."""
    w, h = rects[:, 0].copy(), rects[:, 1].copy()
    r = w < h
    w[r], h[r] = h[r], w[r].copy()
    if w.max() > size:
        return None
    out = np.zeros((len(rects), 3))
    end, top = np.full(size, size + 1, np.int64), np.zeros(size, np.int64)       # used width and y of every shelf
    n = y = 0
    for i in np.lexsort((-w, -h)):
        wi, hi = int(w[i]), int(h[i])
        k = int(np.argmax(end[:n + 1] + wi <= size)) if n else 0
        if not n or end[k] + wi > size:
            if y + hi > size:
                return None
            k, n = n, n + 1
            end[k], top[k] = 0, y
            y += hi
        out[i] = (end[k], top[k], r[i])
        end[k] += wi
    return out
