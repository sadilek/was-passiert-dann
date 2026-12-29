"""Cloth: a square net of particles hung on the tip of a slender body, relaxed against that body and the ground, drawn as a sheet."""
import pathlib

import numpy as np
from scipy.ndimage import gaussian_filter

from geo import A, Curve, grid, norm

WORK = pathlib.Path(__file__).resolve().parents[1] / "work" / "illu-pur"


def fallen(name, radius, spitze, size, n=61, steps=900, yaw=12, dicke=0.004, flossen=None, seed=4, boden=0.0):
    """radius(z): body of revolution around Z. flossen(z): reach of four blades at 45°, 135° … The centre of the cloth is pierced by the tip at height `spitze`.
    → (n, n, 3) points."""
    f = WORK / f"tuch-{name}.npy"
    if f.exists():
        return np.load(f)
    rng = np.random.default_rng(seed)
    c = np.linspace(-size / 2, size / 2, n)
    X, Y = np.meshgrid(c, c, indexing="ij")
    a = np.radians(yaw)
    P = np.stack([X * np.cos(a) - Y * np.sin(a), X * np.sin(a) + Y * np.cos(a), np.full_like(X, spitze)], -1)
    # start as a steep, slightly wavy tent, so that the folds do not have to be found from a flat disc
    r = np.hypot(P[..., 0], P[..., 1])
    th = np.arctan2(P[..., 1], P[..., 0])
    ph = rng.uniform(0, 6.28, 4)
    welle = 0.16 * np.sin(5 * th + ph[0]) + 0.12 * np.sin(8 * th + ph[1]) + 0.08 * np.sin(13 * th + ph[2])
    rho = r * (0.45 + welle)
    P[..., 0], P[..., 1] = rho * np.cos(th), rho * np.sin(th)
    P[..., 2] = np.maximum(spitze - np.sqrt(np.maximum(r ** 2 - rho ** 2, 0)), boden + dicke)
    Q = P.copy()
    d = c[1] - c[0]
    paare = [((1, 0), d, 1.0), ((0, 1), d, 1.0), ((1, 1), d * 2 ** 0.5, 0.55), ((1, -1), d * 2 ** 0.5, 0.55), ((2, 0), 2 * d, 0.10), ((0, 2), 2 * d, 0.10)]

    def schnitt(o):
        a_, b_ = [], []
        for v in o:
            a_.append(slice(0, n - v) if v >= 0 else slice(-v, n))
            b_.append(slice(v, n) if v >= 0 else slice(0, n + v))
        return tuple(a_), tuple(b_)

    m = n // 2
    g = 9.81 * 0.004 ** 2 * 0.6
    for s in range(steps):
        V = (P - Q) * (0.985 if s < steps * 0.7 else 0.93)
        Q = P.copy()
        P = P + V
        P[..., 2] -= g
        for _ in range(14):
            for o, L, k in paare:
                ia, ib = schnitt(o)
                e = P[ib] - P[ia]
                l = np.linalg.norm(e, axis=-1, keepdims=True)
                # over-relaxed Jacobi step, halved because every point has neighbours on both sides
                w = 0.5 * k * 0.5 * (l - L) / np.maximum(l, 1e-9) * e
                if k < 0.2:
                    w = np.where(l < L, w, 0)
                P[ia] += w
                P[ib] -= w
            P[m, m] = (0, 0, spitze)
            r = np.hypot(P[..., 0], P[..., 1])
            z = P[..., 2]
            R = np.where(z < spitze, radius(np.clip(z, 0, spitze)) + dicke, 0)
            if flossen is not None:
                th = np.arctan2(P[..., 1], P[..., 0])
                dt = th % (np.pi / 2) - np.pi / 4
                quer = np.abs(np.sin(dt)) * r
                R = np.maximum(R, (flossen(np.clip(z, 0, spitze)) + dicke) * np.clip(1.25 - quer / 0.014, 0, 1))
            k = np.where(r < R, R / np.maximum(r, 1e-6), 1)
            hit = k > 1
            P[..., 0] *= k
            P[..., 1] *= k
            low = P[..., 2] < boden + dicke
            P[..., 2] = np.where(low, boden + dicke, P[..., 2])
            # friction: what touches something hardly slides
            Q = np.where((hit | low)[..., None], Q + (P - Q) * 0.45, Q)
        P[m, m] = (0, 0, spitze)
    WORK.mkdir(parents=True, exist_ok=True)
    np.save(f, P)
    return P


def stoff(P, mat="stoff", fein=4, glatt=0.7, **k):
    """Grid of points → sheet with hem line, fold lines along the crests, hatching across the folds."""
    from scipy.ndimage import zoom
    Q = np.stack([zoom(gaussian_filter(P[..., i], glatt), fein, order=3) for i in range(3)], -1)
    du, dv = np.gradient(Q, axis=0), np.gradient(Q, axis=1)
    N = norm(np.cross(du, dv))
    # hatching follows the fall of the cloth
    H = A([0, 0, -1.0]) - N * -N[..., 2:]
    H = np.where(np.linalg.norm(H, axis=-1, keepdims=True) > 0.12, H, du)
    H = np.stack([gaussian_filter(norm(H)[..., i], 5) for i in range(3)], -1)
    rand = np.concatenate([Q[0], Q[1:, -1], Q[-1, -2::-1], Q[-2::-1, 0]])
    s = 5
    saum = np.concatenate([Q[s, s:-s], Q[s + 1:-s, -s - 1], Q[-s - 1, -s - 2:s - 1:-1], Q[-s - 2:s - 1:-1, s]])
    C = [Curve(rand, w=1.1), Curve(saum, kind="fein", w=0.6)]
    return grid(Q, N, norm(H), C, mat, sheet=True, **k)


def rakete(H=0.50, z0=0.013, size=0.63, spitze=0.982):
    """The sheet over teile2.rakete() standing on its plate."""
    r = 0.043

    def radius(z):
        s = np.clip((z - z0 - 0.030) / (H - 0.060), -0.05, 1)
        return r * np.where(s < 0.45, 0.80 + 0.20 * np.sin(np.clip(s / 0.45, 0, 1) * np.pi / 2), np.sqrt(np.clip(1 - (np.clip(s - 0.45, 0, 1) / 0.56) ** 2.1, 0.012, 1)))

    fl = lambda z: np.interp(z - z0, [0.0, 0.045, 0.090, 0.125, 0.126], [0.086, 0.078, 0.060, 0.038, 0.0])
    return fallen("rakete", radius, H * spitze - 0.006 + z0, size, yaw=38, dicke=0.0075, flossen=fl)
