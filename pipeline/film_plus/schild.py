"""Lettering on things. Video models cannot spell: they turned ERFINDUNGEN FREI HAUS and KNALLFROSCH into nonsense.

Each label is followed through its clip (affine alignment to the first picture) and replaced by the real one, taken from a still of
the game with a long lens from the same place (scenes `schild…` in szenen.ts). Light and shadow stay those of the clip.
Lettering is always ours, never the model's.
"""
from dataclasses import dataclass

import numpy as np
from PIL import Image
from scipy import ndimage as nd

from bezahlt import CACHE

FEIN = 4  # finer grid, then averaged: the stills are about four times as large as the label in the clip


@dataclass
class Schild:
    still: str
    pos: tuple
    weit: tuple  # look and field of view of the clip's first picture
    nah: tuple  # the same for the still
    flaeche: tuple  # left, top, right, bottom in the first picture: what is followed
    felder: list  # left, top, right, bottom in the still: what is replaced
    faehrt: int = 10_000  # from this picture on it is on its way
    ruck: bool = True  # may jump; without: only the fine search, which a wandering light cannot lead astray
    blitz: tuple = (0, 0)  # pictures in which nothing moves but the light: no search


SCHILDER = {
    "e4-dachboden": Schild("schild-0", (0.3, 0.2, 0.86), ((0.02, 0.215, -0.1), 40), ((0.165, 0.062, 0.1), 9), (985, 782, 1180, 902),
                           [(399, 550, 865, 775), (948, 560, 1146, 752)], 56),
    "e5-kueche": Schild("schildtoaster-0", (0.1, 0.36, 1.12), ((0.06, 0.2, -0.1), 38), ((-0.3621, 0.1004, 0.1601), 9), (255, 660, 380, 850),
                        [(893, 448, 1026, 616)]),
    "e7-funke": Schild("schildfrosch-0", (-0.94, 0.095, 0.52), ((-0.1, 0.215, -0.15), 46), ((-0.2584, -0.0049, -0.257), 9), (645, 762, 800, 862),
                       [(849, 352, 1006, 807), (1084, 334, 1312, 783)], 1, False),
    "e8-luecke": Schild("schildrakete-0", (0.3, 0.17, 0.85), ((0.3, 0.145, 0), 38), ((0.8643, 0.249, -0.1528), 9), (1728, 240, 1872, 540),
                        [(835, 180, 990, 970)], blitz=(1, 20), ruck=False),
}


def kamera(pos, blick, fov) -> np.ndarray:
    """Direction in space → pixel (homogeneous), camera of the game."""
    f = np.subtract(blick, pos)
    f = f / np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0])
    r /= np.linalg.norm(r)
    k = 540 / np.tan(np.radians(fov / 2))
    return np.array([[k, 0, -960], [0, -k, -540], [0, 0, -1]]) @ np.array([r, np.cross(r, f), -f])


def grau(f: np.ndarray) -> list[np.ndarray]:
    """Grey, from very soft to nearly sharp: the van jerks forward by up to 14 pixels more than from the picture before."""
    y = f.astype(np.float32) @ np.array([0.3, 0.59, 0.11], np.float32)
    return [nd.gaussian_filter(y, s) for s in (9.0, 4.0, 1.0)]


def ausrichten(flaeche, vor: np.ndarray, g: np.ndarray, basis: np.ndarray, p: np.ndarray, halt: float, nur_weg: bool = False) -> np.ndarray:
    """Improves the affine map p (first picture → picture g). The pattern is the picture `vor`, where the thing lies at the map `basis`."""
    x0, y0, x1, y1 = flaeche
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    dy, dx = np.mgrid[y0 - cy:y1 - cy, x0 - cx:x1 - cx].astype(np.float32)
    ort = lambda m: (m[0, 0] * dx + m[0, 1] * dy + m[0, 2] + cx, m[1, 0] * dx + m[1, 1] * dy + m[1, 2] + cy)
    drin = lambda x, y, z: (x > 2) & (x < z.shape[1] - 3) & (y > 2) & (y < z.shape[0] - 3)
    lies = lambda z, x, y: nd.map_coordinates(z, [y, x], order=1, mode="nearest")
    bx, by = ort(basis)
    t = lies(vor, bx, by)
    fest, s = p.copy(), np.array([60, 60, 1, 60, 60, 1.0])
    for _ in range(60):
        u, v = ort(p)
        ok = drin(u, v, g) & drin(bx, by, vor)
        if ok.sum() < 1200:
            return fest
        w = lies(g, u, v)
        gx, gy = (lies(g, u + 1, v) - lies(g, u - 1, v)) / 2, (lies(g, u, v + 1) - lies(g, u, v - 1)) / 2
        a, c = np.polyfit(t[ok], w[ok], 1)  # brightness and contrast change on the way through the light
        e = (w - a * t - c)[ok]
        wt = 1 / (1 + (e / 10) ** 2)
        J = np.stack([gx * dx, gx * dy, gx, gy * dx, gy * dy, gy], -1)[ok] / s
        # The shape may only change a little from one picture to the next.
        zug = np.diag([halt, halt, 0, halt, halt, 0]) * wt.sum()
        if nur_weg:
            J[:, [0, 1, 3, 4]] = 0
        d = np.linalg.solve((J * wt[:, None]).T @ J + zug + np.eye(6) * 1e-3, -J.T @ (wt * e) - zug @ ((p - fest).ravel() * s)) / s
        p = p + d.reshape(2, 3)
        if np.abs(d[[2, 5]]).max() < 0.004:
            break
    return p


def folgen(bilder: list[np.ndarray], s: Schild) -> list[np.ndarray]:
    """For every picture the affine map (2×3, around the middle of the area) from the first picture to this one."""
    g = [grau(b) for b in bilder]
    out = [np.array([[1, 0, 0], [0, 1, 0]], float)]
    for i in range(1, len(g)):
        p = out[-1].copy()
        if s.blitz[0] <= i < s.blitz[1]:
            out.append(p)
            continue
        if i > 1:
            p[:, 2] += out[-1][:, 2] - out[-2][:, 2]
        # While it stands, always against the first picture (no drift), on the move from picture to picture.
        steht = i < s.faehrt
        vor, basis = (g[0], out[0]) if steht else (g[i - 1], out[-1])
        for stufe in range(0 if s.ruck else 2, 3):
            p = ausrichten(s.flaeche, vor[stufe], g[i][stufe], basis, p, 0.2 if steht else 1.0, stufe < 2)
        out.append(p)
    return out


def ersetzen(name: str, bilder: list[np.ndarray]) -> list[np.ndarray]:
    s = SCHILDER.get(name)
    if not s:
        return bilder
    still = np.asarray(Image.open(CACHE / f"bilder/{s.still}.png").convert("RGB"), np.float32)
    # Same place, other lens: a homography. It maps the clip's first picture to the still.
    zum_still = kamera(s.pos, *s.nah) @ np.linalg.inv(kamera(s.pos, *s.weit))
    x0, y0, x1, y1 = s.flaeche
    mitte = np.array([[1, 0, -(x0 + x1) / 2], [0, 1, -(y0 + y1) / 2], [0, 0, 1]])
    out = []
    for b, p in zip(bilder, folgen(bilder, s)):
        f = b.astype(np.float32)
        weg = np.linalg.inv(mitte) @ np.vstack([p, [0, 0, 1]]) @ mitte  # first picture → this one
        h = zum_still @ np.linalg.inv(weg)
        for l, o, r, u in s.felder:
            q = np.linalg.inv(h) @ np.array([[l, r, r, l], [o, o, u, u], [1, 1, 1, 1]], float)
            q = q[:2] / q[2]
            ax, ay = np.maximum(0, q.min(1).astype(int) - 14)
            bx, by = np.minimum([b.shape[1], b.shape[0]], q.max(1).astype(int) + 15)
            if bx - ax < 18 or by - ay < 18:
                continue
            gy, gx = np.mgrid[0:(by - ay) * FEIN, 0:(bx - ax) * FEIN]
            w = np.tensordot(h, np.stack([ax + (gx + 0.5) / FEIN - 0.5, ay + (gy + 0.5) / FEIN - 0.5, np.ones(gx.shape)]), 1)
            U, V = w[0] / w[2], w[1] / w[2]
            mitteln = lambda z: z.reshape(by - ay, FEIN, bx - ax, FEIN).mean((1, 3))
            echt = np.stack([mitteln(nd.map_coordinates(still[..., c], [V, U], order=1, mode="nearest")) for c in range(3)], -1)
            innen = mitteln((np.minimum.reduce([U - l, r - U, V - o, u - V]) > 0).astype(np.float32))
            maske = nd.gaussian_filter(innen, 0.8)[..., None]
            feld = f[ay:by, ax:bx]
            # Brightness and colour of the light from the clip, everything finer from the still.
            glatt = lambda z: nd.gaussian_filter(z * innen[..., None], (9, 9, 0)) / np.maximum(nd.gaussian_filter(innen, 9), 1e-3)[..., None]
            licht = np.clip((glatt(feld) + 2) / (glatt(echt) + 2), 0.3, 4)
            f[ay:by, ax:bx] = feld * (1 - maske) + echt * licht * maske
        out.append(np.clip(f + 0.5, 0, 255).astype(np.uint8))
    return out
