"""
Smoke puffs for src/render/vfx: 16 different billowing clouds, each lit from six sides ("six-way lighting"), so that the
game can light them with any mix of window, lamps and flames.
  public/vfx/rauch_a.webp  R = lit from the right, G = left, B = above, A = square root of the optical thickness / TMAX
  public/vfx/rauch_b.webp  R = lit from below, G = from the viewer, B = from behind
Run: pipeline/.venv/bin/python pipeline/vfx/rauch.py
"""
import pathlib

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "vfx"
N, CELL, GRID = 176, 256, 4
TMAX = 7.0  # also in src/render/vfx/smoke.ts


def spectrum_noise(rng, n, lo, slope):
    """Tileable noise whose power falls off with frequency; mean 0, standard deviation 1."""
    f = np.fft.fftfreq(n) * n
    k = np.sqrt(f[:, None, None] ** 2 + f[None, :, None] ** 2 + (np.fft.rfftfreq(n) * n)[None, None, :] ** 2)
    amp = np.where(k >= lo, np.maximum(k, 1e-3) ** -slope, 0)
    x = np.fft.irfftn(np.fft.rfftn(rng.normal(size=(n, n, n)).astype(np.float32)) * amp, s=(n, n, n), axes=(0, 1, 2))
    return (x / x.std()).astype(np.float32)


def puff(seed):
    """Density volume [z towards the viewer, y up, x right]."""
    rng = np.random.default_rng(seed)
    a = np.linspace(-1, 1, N, dtype=np.float32)
    z, y, x = np.meshgrid(a, a, a, indexing="ij")
    # curl the space itself first: billows drag threads behind them
    warp = [spectrum_noise(rng, N, 2, 2.6) * 0.085 + spectrum_noise(rng, N, 6, 2.2) * 0.022 for _ in range(3)]
    zz, yy, xx = z + warp[0], y + warp[1], x + warp[2]
    shape = np.zeros_like(x) - 9
    for i in range(15):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        c = d * rng.uniform(0.16, 0.50) if i else np.zeros(3)
        r = rng.uniform(0.26, 0.44) if i else 0.56
        q = 1 - np.sqrt((xx - c[0]) ** 2 + (yy - c[1]) ** 2 + (zz - c[2]) ** 2) / r
        shape = np.logaddexp(shape * 8, q * r / 0.42 * 8) / 8
    low = spectrum_noise(rng, N, 3, 2.3)
    mid = spectrum_noise(rng, N, 6, 2.0)
    fine = spectrum_noise(rng, N, 15, 1.8)
    billow = (np.abs(mid) - 0.7) * -0.27 + (np.abs(fine) - 0.7) * -0.14
    d = shape + 0.16 * low + billow
    # a long, soft ramp from nothing to dense: the edge has to be see-through
    dens = np.clip((d + 0.10) / 0.95, 0, 1) ** 1.7
    r = np.sqrt(x * x + y * y + z * z)
    t = np.clip((0.97 - r) / 0.42, 0, 1)
    dens *= t * t * (3 - 2 * t)
    return gaussian_filter(dens, 0.6)


def lit(dens, axis, sign, sigma):
    """Light that arrives at every cell from one direction, single scattering plus a softer, deeper part."""
    d = np.flip(dens, axis) if sign > 0 else dens
    tau = (np.cumsum(d, axis) - 0.5 * d) * sigma * 2 / N
    if sign > 0:
        tau = np.flip(tau, axis)
    return 0.62 * np.exp(-tau) + 0.38 * np.exp(-0.22 * tau)


def main():
    A = np.zeros((GRID * CELL, GRID * CELL, 4), np.float32)
    B = np.zeros((GRID * CELL, GRID * CELL, 3), np.float32)
    s = 11.0
    for i in range(GRID * GRID):
        dens = puff(100 + i)
        # diffusion: light bleeds around the billows
        dirs = {"right": (2, 1), "left": (2, -1), "top": (1, 1), "bottom": (1, -1), "front": (0, 1), "back": (0, -1)}
        step = dens * s * 2 / N
        front = np.flip(np.cumsum(np.flip(step, 0), 0), 0) - step      # optical depth between viewer (z = +1) and cell
        w = np.exp(-front) * (1 - np.exp(-step))
        alpha = w.sum(0)
        maps = {}
        for k, (ax, sg) in dirs.items():
            l = gaussian_filter(lit(dens, ax, sg, s), 1.2)
            m = (w * l).sum(0) / np.maximum(alpha, 1e-4)
            # no dark fringe: spread the colour over the empty border
            wgt = gaussian_filter(alpha, 7) + 1e-5
            far = gaussian_filter(m * alpha, 7) / wgt
            t = np.clip(alpha / 0.12, 0, 1)
            maps[k] = m * t + far * (1 - t)
        grid = (np.arange(CELL) + 0.5) / CELL * N - 0.5
        yy, xx = np.meshgrid(grid[::-1], grid, indexing="ij")          # image row 0 = top
        up = lambda q: map_coordinates(q, [yy, xx], order=3, mode="nearest")
        r, c = divmod(i, GRID)
        sl = (slice(r * CELL, (r + 1) * CELL), slice(c * CELL, (c + 1) * CELL))
        A[sl] = np.stack([up(maps["right"]), up(maps["left"]), up(maps["top"]), np.sqrt(np.clip(up(step.sum(0)), 0, TMAX) / TMAX)], -1)
        B[sl] = np.stack([up(maps["bottom"]), up(maps["front"]), up(maps["back"])], -1)
        print(i, "Dicke", round(float(step.sum(0).max()), 2), {k: round(float(v[N // 2, N // 2]), 2) for k, v in maps.items()}, flush=True)
    enc = lambda q: (np.clip(q, 0, 1) * 255 + 0.5).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(enc(A), "RGBA").save(OUT / "rauch_a.webp", quality=88, alpha_quality=92, method=6, exact=True)
    Image.fromarray(enc(B)).save(OUT / "rauch_b.webp", quality=86, method=6)
    print({p.name: f"{p.stat().st_size // 1024} KB" for p in OUT.glob("rauch_*")})
    # contact sheet: warm light from the left, cool light from above
    key = A[..., 1:2] * np.array([1.0, 0.72, 0.42]) * 0.9 + A[..., 2:3] * np.array([0.45, 0.6, 0.9]) * 0.5
    bg = np.array([0.05, 0.05, 0.055])
    cover = 1 - np.exp(-A[..., 3:] ** 2 * TMAX * np.repeat(np.repeat(np.array([[0.12], [0.3], [0.7], [1.5]]), CELL, 0), GRID * CELL, 1)[..., None])
    sheet = key * cover + bg * (1 - cover)
    (ROOT / ".shots" / "teile-d").mkdir(parents=True, exist_ok=True)
    Image.fromarray(enc(np.clip(sheet, 0, 1) ** (1 / 2.2))).save(ROOT / ".shots" / "teile-d" / "rauch.png")


main()
