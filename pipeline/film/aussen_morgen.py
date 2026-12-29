"""
Dawn over Adele's house (shot 1 of the film `mix`): glow low behind the annex, thin clouds lit from below, mist between the
hills, the last few stars. Everything is computed; the hill lines are those of the night sky over the observatory
(pipeline/envs/sternwarte_himmel.py), it is the same place. az = 0 is where the camera of the shot looks (Blender +Y).
"""
import math

import numpy as np
from scipy.ndimage import map_coordinates

import sternwarte_himmel as himmel
from lib import env

DIP = himmel.DIP
GLUT = -11.0                                                                 # azimuth where the sun will come up
VENUS = (-15.5, 17.0)
# az, el, brightness: only the brightest are left
STERNE = ((-19.5, 24.5, 0.55), (-9.0, 25.5, 0.8), (-5.5, 19.5, 0.35), (1.5, 26.0, 0.5), (16.5, 21.0, 0.45), (22.0, 25.5, 0.9),
          (28.5, 17.5, 0.35), (31.5, 23.0, 0.5), (11.0, 28.5, 0.7), (-2.0, 30.5, 0.6), (26.0, 30.0, 0.5), (-14.0, 30.5, 0.45))


def _wolke(n=2048, seed=4):
    """Tileable cloud noise, 0…1."""
    rng = np.random.default_rng(seed)
    f = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.rfftfreq(n)[None] * n)
    s = np.fft.rfft2(rng.standard_normal((n, n))) / np.maximum(f, 1.5) ** 1.75
    s[0, 0] = 0
    a = np.fft.irfft2(s, (n, n))
    lo, hi = np.quantile(a, (0.002, 0.998))
    return np.clip((a - lo) / (hi - lo), 0, 1).astype(np.float32)


_w = {}


def _rausch(x, y):
    if "n" not in _w:
        _w["n"] = _wolke()
    n = _w["n"]
    return map_coordinates(n, [np.mod(y, 1) * n.shape[0], np.mod(x, 1) * n.shape[1]], order=1, mode="wrap")


def _glatt(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def farbe(az, el, k):
    """Linear radiance; k = 0 at the start of the shot, 1 at its end, when the horizon has become brighter."""
    e = np.clip(el + DIP * np.clip(1 - el / 30, 0, 1), -90, 90)
    p = np.maximum(e, 0)
    da = np.mod(az - GLUT + 180, 360) - 180
    eng, weit = np.exp(-(da / 36) ** 2)[..., None], np.exp(-(da / 85) ** 2)[..., None]
    ab = lambda h: np.exp(-p / h)[..., None]                                 # noqa: E731
    v = lambda *c: np.array(c, np.float32)                                   # noqa: E731
    zenit, hoch, saum = v(0.010, 0.030, 0.105), v(0.055, 0.120, 0.240), v(0.200, 0.190, 0.255)
    c = zenit + (hoch - zenit) * ab(24) + (saum - hoch) * ab(8)
    c = c * (0.80 + 0.35 * k)
    glut = v(3.20, 0.92, 0.02) * ab(2.6) + v(0.95, 0.34, 0.085) * ab(6.0)
    c = c + (eng * glut + weit * (v(0.25, 0.120, 0.055) * ab(9) + v(0.045, 0.060, 0.045) * ab(18))) * (0.32 + 1.18 * k)
    # thin high clouds on a plane, so that they crowd towards the horizon
    r = 1 / np.tan(np.radians(np.maximum(e, 0.4) + 1.6))
    x, y = r * np.sin(np.radians(az)), r * np.cos(np.radians(az))
    x, y = x * 0.94 + y * 0.34 + 0.004 * k, y * 0.94 - x * 0.34
    warp = _rausch(x * 0.05 + 0.31, y * 0.07) - 0.5
    f = _rausch(x * 0.030 + 0.02 * warp, y * 0.105 + 0.10 * warp) * 0.72 + _rausch(x * 0.16 + 0.5, y * 0.42 + 0.2 * warp) * 0.28
    m = (_glatt(f, 0.46, 0.80) * _glatt(e, 1.0, 4.5) * (1 - 0.75 * _glatt(e, 14, 34)))[..., None]
    licht = v(0.150, 0.130, 0.190) + (weit * v(0.46, 0.165, 0.095) + eng * v(0.95, 0.27, 0.070) * ab(12)) * (0.45 + 0.90 * k)
    c = c * (1 - 0.55 * m) + licht * 0.62 * m
    # hills with mist between them
    hell = 0.70 + 0.55 * k
    lagen = ((101, 1.6, 0.55, 17.0, v(0.150, 0.150, 0.210)), (202, 0.1, 0.62, 12.0, v(0.070, 0.078, 0.115)), (303, -3.4, 0.80, 9.0, v(0.022, 0.030, 0.040)))
    for i, (seed, base, amp, sc, col) in enumerate(lagen):
        h = glatt = himmel._ridge(az, seed, base, amp, sc) - DIP
        if i:
            h = h + np.abs(himmel._ridge(az, seed + 7, 0, 1, 0.16)) * (0.10 if i == 1 else 0.20)
        a = np.clip((h - el) / (0.05 + 0.03 * (2 - i)) + 0.5, 0, 1)[..., None]
        tief = np.clip((glatt - el) / (2.2 + 1.4 * i), 0, 1)[..., None]
        dunst = (v(0.120, 0.120, 0.170) + weit * v(0.13, 0.055, 0.025)) * (1.0, 0.80, 0.34)[i]
        koerper = col * (1 - tief) + dunst * tief + eng * v(0.115, 0.045, 0.014) * (1 - tief) * (1.0, 0.45, 0.12)[i]
        c = c * (1 - a) + koerper * hell * a
    return c


def bild(w, k):
    """Whole sky as an equirectangular picture, in the layout that aussen.himmel_welt() expects."""
    a = np.zeros((w // 2, w, 3), np.float32)
    az = (np.arange(w) + 0.5) / w * 360 - 90
    el = 90 - (np.arange(w // 2) + 0.5) / (w // 2) * 180
    for y0 in range(0, w // 2, 256):
        A, E = np.meshgrid(az, el[y0:y0 + 256])
        a[y0:y0 + 256] = farbe(A, E, k)
    px = 360 / w
    punkte = [(p, q, max(0.040, px * 0.62), np.array([0.92, 0.97, 1.05]) * 2.3 * s * (1 - 0.62 * k)) for p, q, s in STERNE]
    punkte += [(*VENUS, max(0.062, px * 0.8), np.array([1.0, 0.97, 0.90]) * 9.0 * (1 - 0.35 * k)), (*VENUS, 0.34, np.array([1.0, 0.97, 0.92]) * 0.075)]
    # the valley wakes up: a handful of windows and the street lamps, pale already
    punkte += [(p, q, max(s, px * 0.7), c * 0.75 * (1 - 0.3 * k)) for p, q, s, c in himmel.village()[::2]]
    for p, q, s, c in punkte:
        col, row = (p + 90) / px - 0.5, (90 - q) / px - 0.5
        r = int(s / px * 4) + 2
        st = 1 / max(0.15, math.cos(math.radians(q)))
        yy, xx = np.mgrid[int(row) - r:int(row) + r + 1, int(col - r * st):int(col + r * st) + 1]
        d = np.hypot(yy - row, (xx - col) / st) * px / s
        a[yy, xx % w] += (np.exp(-d ** 2 * 1.4)[..., None] * c).astype(np.float32)
    return a


def dateien(ordner, w):
    aus = []
    for name, k in (("frueh", 0.0), ("spaet", 1.0)):
        pfad = ordner / f"himmel_morgen_{name}_{w}.exr"
        if not pfad.exists():
            pfad.parent.mkdir(parents=True, exist_ok=True)
            env.write_exr(pfad, bild(w, k))
        aus.append(pfad)
    return aus
