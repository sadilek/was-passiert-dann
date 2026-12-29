"""
Washes, ink on fibre, paper. Everything is kept as optical density per colour channel; layers add up, the paper shines through.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates


def dens(rgb):
    """Density of a pigment that turns white paper into this colour."""
    return -np.log(np.clip(np.array(rgb, dtype=np.float32) / 255, 0.02, 0.999))


INK = dens((26, 36, 56))
INK_OLD = dens((62, 52, 44))
GRAPHITE = dens((104, 104, 106))
FARBE = {"nussbaum": dens((176, 132, 88)), "ocker": dens((224, 190, 122)), "petrol": dens((120, 164, 162)), "rot": dens((188, 82, 66)), "grau": dens((168, 172, 176)),
         "schatten": dens((158, 166, 184)), "tee": dens((190, 146, 92)), "gruen": dens((146, 166, 118)), "papier": dens((240, 224, 188)), "nacht": dens((92, 108, 132)),
         "ton": dens((206, 142, 104)), "blau": dens((146, 176, 200)), "warm": dens((244, 208, 130)), "haut": dens((226, 184, 156))}


def noise(shape, scale, rng, octaves=1, gain=0.5):
    """Smooth noise with zero mean and unit deviation; scale in pixels."""
    h, w = shape
    out = np.zeros(shape, np.float32)
    amp = 1.0
    for _ in range(octaves):
        g = rng.normal(size=(int(h / scale) + 5, int(w / scale) + 5)).astype(np.float32)
        if scale > 1.01:
            ox, oy = rng.uniform(1, 2, 2)
            g = np.asarray(Image.fromarray(g, "F").resize((w, h), Image.BICUBIC, box=(ox, oy, ox + w / scale, oy + h / scale)))
        out += g[:h, :w] * amp
        amp *= gain
        scale = max(1.0, scale / 2.1)
    # expected deviation of the interpolated field, not the one of this cut-out: small cut-outs must not be blown up
    k = sum(gain ** (2 * i) for i in range(octaves)) ** 0.5 * 0.72
    return out / k


class Paper:
    """Height field of cold-pressed sketchbook paper; the grain shows in pencil and pigment."""

    def __init__(self, w, h, seed=3, u=1.0):
        rng = np.random.default_rng(seed)
        s = (h, w)
        self.rng, self.shape, self.u = rng, s, u
        self.grain = noise(s, 5.5 * u, rng, 2, 0.7)
        fib = rng.normal(size=s).astype(np.float32)
        self.fibre = gaussian_filter(fib, (0.6 * u, 2.4 * u)) + gaussian_filter(rng.normal(size=s).astype(np.float32), (2.2 * u, 0.6 * u))
        self.fibre /= self.fibre.std()

    def part(self, s):
        q = object.__new__(Paper)
        q.rng, q.u, q.grain, q.fibre = self.rng, self.u, self.grain[s], self.fibre[s]
        q.shape = q.grain.shape
        return q


def warp(a, paper, amount, scale):
    r = paper.rng
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = noise((h, w), scale, r) * amount, noise((h, w), scale, r) * amount
    return map_coordinates(a, [y + dy, x + dx], order=1, mode="nearest")


def ink(cover, paper, strength=1.0, colour=INK, bleed=0.45):
    """Coverage → density: edges creep into the fibres, the ink pools and thins."""
    u = paper.u
    c = gaussian_filter(cover, bleed * u)
    c = np.clip((c + paper.fibre * 0.055 * (c > 0.02) - 0.18) / 0.55, 0, 1)
    pool = 0.88 + 0.16 * noise(paper.shape, 70 * u, paper.rng) + 0.05 * paper.grain
    return (c * np.clip(pool, 0.5, 1.25) * strength)[..., None] * colour


def pencil(cover, paper, strength=1.0):
    c = gaussian_filter(cover, 0.5 * paper.u)
    g = np.clip(0.62 + 0.42 * paper.grain, 0, 1.2)
    return (c * g * strength)[..., None] * GRAPHITE


def wash(mask, paper, colour, strength=1.0, **k):
    """See _wash; works on the part of the sheet that is painted. → density of the whole sheet."""
    H, W = mask.shape
    D = np.zeros((H, W, 3), np.float32)
    on = mask > 0.05
    ys, xs = np.nonzero(on.any(1))[0], np.nonzero(on.any(0))[0]
    if len(ys) == 0:
        return D
    p = int(36 * paper.u) + 4
    s = (slice(max(0, ys[0] - p), min(H, ys[-1] + p)), slice(max(0, xs[0] - p), min(W, xs[-1] + p)))
    D[s] = _wash(mask[s], paper.part(s), colour, strength, **k)
    return D


def _wash(mask, paper, colour, strength=1.0, wobble=3.0, edge=0.55, soft=0.8, flow=0.35, grain=0.10, shift=(0, 0)):
    """
    One brush load over a mask (0…1, soft masks are contoured at 0.5): the border wavers, pigment dries at the rim, settles in
    the paper's valleys and is carried unevenly by the water.
    """
    u = paper.u
    m = mask.astype(np.float32)
    if shift != (0, 0):
        m = np.roll(m, (int(shift[1] * u), int(shift[0] * u)), (0, 1))
    m = warp(gaussian_filter(m, 1.4 * u), paper, wobble * u, 42 * u)
    m = m + 0.035 * noise(paper.shape, 9 * u, paper.rng)
    s = np.clip((m - 0.5) / 0.16 + 0.5, 0, 1)
    s = gaussian_filter(s, soft * u)
    d = distance_transform_edt(m > 0.5).astype(np.float32) / u
    rim = np.exp(-d / 2.6) + 0.35 * np.exp(-d / 9.0)
    water = noise(paper.shape, 150 * u, paper.rng, 3, 0.55)
    body = np.clip(0.80 + flow * 0.62 * water, 0.25, 1.7)
    D = s * (body + edge * rim * np.clip(0.9 + 0.5 * water, 0.2, 1.6)) * (1 - grain * paper.grain)
    return np.clip(D * strength, 0, None)[..., None] * colour


def loose(paper, cx, cy, rx, ry, seed=0, rough=0.28):
    """Mask of a freely brushed patch (ellipse with a wandering border)."""
    h, w = paper.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)
    n = noise(paper.shape, 210 * paper.u, np.random.default_rng(seed + 11), 3, 0.5)
    return np.clip(0.5 + (1 - r + rough * 0.6 * n) * 2.4, 0, 1)


def stain_ring(paper, cx, cy, r, seed=0, width=5.0):
    """Ring left by a teacup: broken, doubled, with one run."""
    rng = np.random.default_rng(seed)
    h, w = paper.shape
    u = paper.u
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = x - cx, y - cy
    ang = np.arctan2(dy, dx)
    rr = np.hypot(dx, dy * 1.02)
    wob = sum(rng.normal() * 1.1 * np.cos(k * ang + rng.uniform(0, 6.28)) for k in (1, 2, 3, 5))
    d = rr - r - wob * u
    a = 0.55 + 0.45 * np.cos(ang - rng.uniform(0, 6.28)) + 0.3 * np.cos(3 * ang + rng.uniform(0, 6))
    a = np.clip(a, 0.0, 1.2)
    W = width * u * (0.7 + 0.5 * a)
    ring = np.exp(-np.clip(np.abs(d) - W * 0.5, 0, None) ** 2 / (1.1 * u) ** 2)
    rim = np.exp(-((d - W * 0.5) / (1.0 * u)) ** 2) + 0.7 * np.exp(-((d + W * 0.5) / (1.0 * u)) ** 2)
    film = np.clip(-d / (30 * u), 0, 1) * (d < 0) * 0.10
    n = np.clip(0.8 + 0.35 * noise(paper.shape, 22 * u, rng, 2), 0, 1.6)
    return ((ring * 0.42 + rim * 0.6) * a * n + film)[..., None] * dens((188, 144, 92))


def aged_paper(w, h, seed=5, u=1.0, tone=(236, 224, 196), foxing=1.0):
    """Density of an old sheet: warm, darker at the rims, laid with fibres, a few rust spots."""
    rng = np.random.default_rng(seed)
    s = (h, w)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    e = np.minimum(np.minimum(x, w - x), np.minimum(y, h - y)) / u
    base = dens(tone)
    k = 1 + 0.55 * np.exp(-e / 26) + 0.5 * np.exp(-e / 130) + 0.16 * noise(s, 420 * u, rng, 3) + 0.045 * noise(s, 7 * u, rng, 2) + 0.05 * noise(s, 1.6 * u, rng)
    D = k[..., None] * base
    n = noise(s, 34 * u, rng, 3, 0.6)
    sp = np.clip((n - 2.35) * 1.5, 0, 1) * foxing
    D = D + gaussian_filter(sp, 2.2 * u)[..., None] * dens((206, 168, 118)) * 0.7
    fib = noise(s, 2.0 * u, rng)
    D = D + (np.clip(fib - 3.1, 0, 1) * 0.25)[..., None]
    return D


def to_rgba(D):
    """Density on transparent ground: exact when multiplied onto paper, close when laid over it."""
    t = np.exp(-D)
    a = 1 - t.min(-1)
    a = np.where(a < 0.012, 0, a)
    c = np.where(a[..., None] > 0, 1 - (1 - t) / np.maximum(a, 1e-4)[..., None], 1)
    return (np.clip(np.concatenate([c, a[..., None]], -1), 0, 1) * 255 + 0.5).astype(np.uint8)


def over(D, paper_rgb=(230, 234, 224)):
    return (np.clip(np.exp(-D) * np.array(paper_rgb) / 255, 0, 1) * 255 + 0.5).astype(np.uint8)
