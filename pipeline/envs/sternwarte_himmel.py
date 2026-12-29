"""
The sky over the observatory: late blue hour, Milky Way (from the CC0 HDRI rogland_clear_night), hills with a village, all as
one function of the view direction. Used three times: as light (equirect EXR), as the two glowing panels behind the slit,
and for the crisp stars that are real geometry.

Directions in game space (x right, y up, z to the camera). az = degrees to the right of "straight behind the table" (−z).
"""
import pathlib
import sys

import bpy  # noqa: F401  (must come before mathutils)
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib import env, polyhaven

HDRI = "rogland_clear_night"
MOON = (-10.0, 46.0)                                    # az, el in degrees
CENTER = 0.478                                         # column of the HDRI (0…1) that stands behind the table
LIFT = 11.0                                            # the lowest 11 degrees of the HDRI (rocks, trees) are skipped
DIP = 3.0                                              # we look down on the valley: the horizon lies this much below eye level
_cache = {}


def dirs(az, el):
    a, e = np.radians(az), np.radians(el)
    return np.stack([np.cos(e) * np.sin(a), np.sin(e), -np.cos(e) * np.cos(a)], -1)


def _milky():
    """Milky Way without the grey air glow: median per height removed, contrast raised, kept in linear light."""
    if "m" not in _cache:
        a, _ = env.read_hdr(polyhaven.hdri(HDRI, "8k"))
        a = np.minimum(a, 3.0)
        H, W = a.shape[:2]
        half = a[:H // 2 + 40]
        soft = np.stack([gaussian_filter(half[..., k], 2.0, mode=("nearest", "wrap")) for k in range(3)], -1)
        row = np.percentile(soft[:, ::8], 30, axis=1)
        row = gaussian_filter(row, (40, 0))[:, None]
        _cache["m"] = np.maximum(half - row * 1.04, 0) / 0.30
        _cache["H"], _cache["W"] = H, W
    return _cache["m"]


def _ridge(az, seed, base, amp, scale):
    """Height of a hill line in degrees."""
    rng = np.random.default_rng(seed)
    x = az / scale
    y = np.zeros_like(x)
    for o in range(8):
        f, ph = 2 ** o * 0.7, rng.uniform(0, 6.28, 2)
        y += (np.sin(x * f + ph[0]) + 0.6 * np.sin(x * f * 1.37 + ph[1])) * 0.52 ** o
    return base + amp * y


def _noise(shape, s, seed):
    g = gaussian_filter(np.random.default_rng(seed).standard_normal(shape).astype(np.float32), s)
    return g / (g.std() + 1e-9)


def color(az, el, stars=True, detail=True):
    """Linear radiance for arrays of az / el (degrees)."""
    e = np.clip(el + DIP * np.clip(1 - el / 30, 0, 1), -90, 90)
    t = np.clip(e / 90, 0, 1)
    # air: deep blue above, brighter towards the horizon, the last warm light of the day low in the left
    zen, mid, hor = np.array([0.0030, 0.0085, 0.032]), np.array([0.0055, 0.029, 0.100]), np.array([0.026, 0.100, 0.205])
    k1 = np.exp(-np.maximum(e, 0) / 7.0)[..., None]
    k2 = np.exp(-np.maximum(e, 0) / 34.0)[..., None]
    c = zen * (1 - k2) + mid * k2 * (1 - k1) + hor * k1
    da = (np.mod(az + 26 + 180, 360) - 180)
    glow = np.exp(-(da / 44) ** 2)[..., None]
    c = c + glow * (np.array([0.62, 0.225, 0.050]) * np.exp(-np.maximum(e, 0) / 1.9)[..., None] + np.array([0.120, 0.052, 0.024]) * np.exp(-np.maximum(e, 0) / 5.0)[..., None])
    # Milky Way
    m = _milky()
    H, W = _cache["H"], _cache["W"]
    u = np.mod(CENTER + az / 360, 1) * W - 0.5
    v = (0.5 - (LIFT + e * (90 - LIFT) / 90) / 180) * H - 0.5
    s = np.stack([map_coordinates(m[..., k], [np.clip(v, 0, m.shape[0] - 1), u], order=1, mode="nearest") for k in range(3)], -1)
    soft = s if stars else np.minimum(s, 0.6)
    fade = np.clip((e + 0.5) / 11, 0, 1)[..., None]                       # drowned by the horizon light, and free of the HDRI's rocks
    c = c + soft * fade * np.array([0.130, 0.142, 0.180])
    # halo of the moon
    d = dirs(az, el) @ dirs(np.array(MOON[0]), np.array(MOON[1]))
    ang = np.degrees(np.arccos(np.clip(d, -1, 1)))
    c = c + np.array([0.55, 0.70, 1.0]) * (0.34 * np.exp(-ang / 1.5) + 0.060 * np.exp(-ang / 6.0) + 0.012 * np.exp(-ang / 22.0))[..., None]
    # three hill lines with mist between them; below them the dark valley
    layers = ((101, 1.6, 0.55, 17.0, (0.022, 0.052, 0.082)), (202, 0.1, 0.62, 12.0, (0.011, 0.028, 0.045)), (303, -3.4, 0.80, 9.0, (0.0045, 0.0115, 0.017)))
    for i, (seed, base, amp, sc, col) in enumerate(layers):
        h = _ridge(az, seed, base, amp, sc) - DIP
        if detail and i:                                               # forest edge: ragged, single firs on the nearest line
            f = np.abs(_ridge(az * 1.0, seed + 7, 0, 1, 0.16)) * (0.10 if i == 1 else 0.20)
            h = h + f
        w = 0.035 + 0.03 * (2 - i)
        a = np.clip((h - el) / w + 0.5, 0, 1)[..., None]
        depth = np.clip((h - el) / (2.4 + 1.6 * i), 0, 1)[..., None]
        mist = np.array([0.045, 0.085, 0.120]) * (0.85, 0.55, 0.22)[i]
        body = np.array(col) * (1 - depth) + mist * depth
        body = body + glow * np.array([0.030, 0.012, 0.004]) * (1 - depth) * (1.0, 0.5, 0.2)[i]
        c = c * (1 - a) + body * a
    return c


def village(seed=5):
    """Lights of the valley: [(az, el, size in degrees, rgb)]. A street, a few farms, and a church tower with a clock."""
    rng = np.random.default_rng(seed)
    out = []
    warm = lambda: np.array([1.0, rng.uniform(0.46, 0.64), rng.uniform(0.14, 0.30)])
    for i in range(46):
        a = rng.normal(9, 5.5)
        out.append((a, -2.05 - DIP + 0.020 * (a - 9) + rng.normal(0, 0.30), rng.uniform(0.028, 0.055), warm() * rng.uniform(0.25, 1.0)))
    for i in range(15):
        a = -4 + 1.75 * i
        out.append((a, -1.35 - DIP + 0.35 * np.sin(a * 0.13), 0.030, np.array([1.0, 0.60, 0.24]) * 0.55))
    for a, e in ((-21, -1.2), (-20.6, -1.25), (-33, 0.0), (27, 0.25), (31, -1.5), (-12, -2.6), (-45, -1.4), (41, -0.6)):
        out.append((a, e - DIP, 0.045, warm() * 0.8))
    out.append((11.3, -0.78 - DIP, 0.075, np.array([0.8, 1.0, 0.85]) * 0.75))
    return out


def equirect(path, w=1024, gain=1.0):
    """Sky as light source, without the moon disc."""
    az = (np.arange(w) + 0.5) / w * 360 - 90                          # Blender: column 0.25 looks to game −z
    el = 90 - (np.arange(w // 2) + 0.5) / (w // 2) * 180
    A, E = np.meshgrid(az, el)
    c = color(A, E, stars=False, detail=False) * gain
    env.write_exr(path, c.astype(np.float32))
    return path


def panel(az, el, peak, path, lights=False, gain=1.0, seed=1):
    """Renders a grid of directions to an 8-bit picture whose white is `peak`; dithered against banding."""
    c = np.zeros((*az.shape, 3), np.float32)
    n = 512
    for y in range(0, az.shape[0], n):
        c[y:y + n] = color(az[y:y + n], el[y:y + n])
    if lights:
        px = abs(el[1, 0] - el[0, 0])
        for a, e, s, rgb in village():
            col = (a - az[0, 0]) / (az[0, 1] - az[0, 0])
            row = (el[0, 0] - e) / px
            r = max(1.0, s / px)
            k = int(r * 9)
            y0, x0 = int(row) - k, int(col) - k
            if y0 < 0 or x0 < 0 or y0 + 2 * k >= c.shape[0] or x0 + 2 * k >= c.shape[1]:
                continue
            yy, xx = np.mgrid[y0:y0 + 2 * k, x0:x0 + 2 * k]
            d = np.hypot(yy - row, xx - col) / r
            c[y0:y0 + 2 * k, x0:x0 + 2 * k] += (rgb * (1.6 * np.clip(1.4 - d, 0, 1)[..., None] + 0.10 * np.exp(-d / 2.2)[..., None])).astype(np.float32)
    v = np.clip(c * gain / peak, 0, 1)
    v = np.where(v < 0.0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055) * 255
    v += np.random.default_rng(seed).uniform(-0.9, 0.9, v.shape[:2])[..., None]
    Image.fromarray(np.clip(v + 0.5, 0, 255).astype(np.uint8)).save(path, compress_level=3)
    return path


def stars(n=2600, seed=7):
    """Bright stars for real geometry: arrays az, el, radius (degrees), rgb. Denser along the Milky Way."""
    rng = np.random.default_rng(seed)
    y = rng.uniform(np.sin(np.radians(4)), 1, n * 6)
    el, az = np.degrees(np.arcsin(y)), rng.uniform(-180, 180, n * 6)
    m = _milky()
    H, W = _cache["H"], _cache["W"]
    lum = gaussian_filter(m.mean(-1), 40)
    p = lum[np.clip(((0.5 - (LIFT + el * (90 - LIFT) / 90) / 180) * H).astype(int), 0, m.shape[0] - 1), (np.mod(CENTER + az / 360, 1) * W).astype(int) % W]
    keep = rng.random(len(el)) < np.clip(0.10 + p * 1.1, 0, 1) * np.clip((el - 3) / 14, 0.1, 1)
    az, el = az[keep][:n], el[keep][:n]
    mag = rng.pareto(1.7, len(az))                                      # few bright ones, many faint ones
    mag = np.clip(mag / 5, 0.02, 1)
    d = np.degrees(np.arccos(np.clip(dirs(az, el) @ dirs(np.array(MOON[0]), np.array(MOON[1])), -1, 1)))
    ok = d > 3.5
    az, el, mag = az[ok], el[ok], mag[ok]
    t = rng.normal(0, 1, len(az))
    rgb = np.stack([np.clip(0.80 + 0.20 * t, 0.55, 1), np.clip(0.86 + 0.04 * t, 0.7, 1), np.clip(1.0 - 0.22 * t, 0.5, 1)], -1)
    # a few constellations people know, placed where the slit shows them: the Plough, Cassiopeia, Orion's belt would be too southern
    plough = [(0, 0), (4.2, -0.8), (8.6, 0.6), (12.6, 0.2), (13.4, -4.6), (19.2, -5.2), (20.4, -0.2)]
    for a, e in plough:
        az, el = np.append(az, 14 - a * 0.9), np.append(el, 29 - e * 0.9)
        mag, rgb = np.append(mag, 0.80), np.vstack([rgb, [0.9, 0.95, 1.0]])
    return az, el, 0.020 + 0.060 * mag ** 0.6, rgb * (0.35 + 0.65 * mag)[:, None]


if __name__ == "__main__":
    import bpy  # noqa: F401
    az, el = np.meshgrid(np.linspace(-55, 55, 1400), np.linspace(75, -18, 1180))
    panel(az, el, 1.0, ".shots/raeume3/himmel.png", True)
    im = Image.open(".shots/raeume3/himmel.png")
    d = ImageDraw.Draw(im)
    for a, e, r, c in zip(*stars()):
        x, y = (a + 55) / 110 * 1400, (75 - e) / 93 * 1180
        q = max(0.7, r * 12)
        if 0 < x < 1400 and 0 < y < 1180:
            d.ellipse([x - q, y - q, x + q, y + q], fill=tuple(int(255 * v) for v in np.clip(c, 0, 1) ** 0.5))
    im.save(".shots/raeume3/himmel.jpg", quality=92)
