"""Everything drawn, written and painted in the observatory: star charts, globe, painted dome, carpet, rocket plan, notes."""
import math
import pathlib
import random
import sys

import bpy  # noqa: F401  (must come before mathutils)
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib.env_draw import Sheet

from raeume3_kit import DIN, HAND, SERIF, aged, font

OUT = pathlib.Path(__file__).resolve().parents[1] / "work" / "envs" / "sternwarte" / "bilder"
NIGHT, GOLD, CREAM = (16, 28, 58), (214, 172, 92), (232, 220, 186)

# Adele's own constellations: points in a −1…1 box (y up) and the lines between them
FIGURES = {
    "Der Schraubenschlüssel": ([(-0.9, 0.9), (-0.5, 0.55), (-0.62, 0.28), (-0.95, 0.35), (-0.30, 0.38), (0.45, -0.45), (0.38, -0.72), (0.72, -0.98), (0.98, -0.72), (0.70, -0.40)],
                               [(0, 1), (1, 2), (2, 3), (1, 4), (4, 5), (5, 6), (6, 7), (7, 8), (8, 9), (9, 5)]),
    "Der Kleine Toaster": ([(-0.8, -0.6), (0.8, -0.6), (0.85, 0.30), (0.45, 0.55), (-0.45, 0.55), (-0.85, 0.30), (-0.25, 0.60), (-0.22, 0.98), (0.25, 0.95), (0.25, 0.58), (1.05, 0.0)],
                           [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 0), (6, 7), (7, 8), (8, 9), (2, 10)]),
    "Kater (schlafend)": ([(-0.95, -0.45), (-0.80, 0.05), (-0.95, 0.38), (-0.62, 0.25), (-0.38, 0.42), (-0.35, 0.05), (0.25, 0.32), (0.80, 0.02), (0.95, -0.45), (0.30, -0.62), (-0.45, -0.60), (1.25, -0.70), (0.9, -0.95)],
                          [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7), (7, 8), (8, 9), (9, 10), (10, 0), (8, 11), (11, 12)]),
    "Die Teekanne": ([(-0.55, -0.6), (0.45, -0.6), (0.62, 0.15), (0.30, 0.55), (-0.38, 0.55), (-0.70, 0.12), (-1.10, 0.45), (0.95, 0.35), (1.0, -0.15), (-0.04, 0.82)],
                     [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 0), (5, 6), (2, 7), (7, 8), (8, 1), (3, 9), (9, 4)]),
    "Der Verlorene Handschuh": ([(-0.35, -0.9), (-0.45, 0.05), (-0.95, 0.35), (-0.40, 0.42), (-0.30, 0.95), (-0.02, 0.48), (0.10, 1.0), (0.28, 0.45), (0.50, 0.85), (0.50, 0.10), (0.38, -0.9)],
                                [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7), (7, 8), (8, 9), (9, 10), (10, 0)]),
    "Der Große Knoten": ([(-1.0, -0.1), (-0.35, 0.40), (0.35, -0.35), (0.62, 0.25), (0.05, 0.62), (-0.42, -0.40), (0.30, 0.10), (1.05, -0.2)],
                         [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7)]),
    "Die Leiter": ([(-0.35, -0.95), (-0.18, 0.95), (0.35, -0.95), (0.18, 0.95), (-0.28, -0.4), (0.28, -0.4), (-0.24, 0.1), (0.24, 0.1), (-0.20, 0.6), (0.20, 0.6)],
                   [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)]),
    "Der Pfeil nach oben": ([(0.0, 1.0), (-0.32, 0.55), (0.32, 0.55), (0.0, -0.95), (-0.22, -0.7), (0.22, -0.7)], [(0, 1), (0, 2), (0, 3), (3, 4), (3, 5)]),
}


def star(d, x, y, r, fill, sx=1.0, n=5, inner=0.42, turn=0.0):
    """Star polygon; sx widens it (for maps that get squeezed later)."""
    q = []
    for i in range(2 * n):
        a = math.pi * i / n + math.pi / 2 + turn
        k = r if i % 2 == 0 else r * inner
        q.append((x + k * math.cos(a) * sx, y - k * math.sin(a)))
    d.polygon(q, fill=fill)


def figure(d, name, cx, cy, size, ink, width, dot, turn=0.0, sx=1.0):
    """Draws a constellation: lines stop short of the stars."""
    pts, lines = FIGURES[name]
    c, s = math.cos(turn), math.sin(turn)
    p = [(cx + (x * c - y * s) * size * sx, cy - (x * s + y * c) * size) for x, y in pts]
    for a, b in lines:
        (x0, y0), (x1, y1) = p[a], p[b]
        ln = math.hypot((x1 - x0) / sx, y1 - y0) or 1
        g = min(0.4, dot * 1.7 / ln)
        d.line([(x0 + (x1 - x0) * g, y0 + (y1 - y0) * g), (x1 - (x1 - x0) * g, y1 - (y1 - y0) * g)], fill=ink, width=width)
    for i, (x, y) in enumerate(p):
        star(d, x, y, dot * (1.35 if i % 4 == 0 else 1.0), ink, sx)


def note(name, w, h, lines, paper=(226, 214, 184), ink=(30, 40, 82), px=3.2, seed=3, draw=None, **k):
    s = Sheet(w, h, px, paper=paper, ink=ink, seed=seed, wobble=0.5)
    for x, y, t, z in lines:
        s.text(x, y, t, z)
    if draw:
        draw(s)
    return Image.open(s.save(OUT / f"{name}.jpg", **{"folds": (0, 1), "age": 1.0, **k})).convert("RGB")


def star_chart(w=900, h=1230):
    """Planisphere in gold on Prussian blue, printed by nobody but Adele."""
    S = 2
    im = Image.new("RGB", (w * S, h * S), NIGHT)
    d = ImageDraw.Draw(im)
    rng = random.Random(8)
    cx, cy, R = w * S / 2, h * S * 0.535, w * S * 0.43
    for k, wd in ((1.0, 6), (1.035, 2), (0.985, 2)):
        d.ellipse([cx - R * k, cy - R * k, cx + R * k, cy + R * k], outline=GOLD, width=wd)
    for k in (0.33, 0.66):
        d.ellipse([cx - R * k, cy - R * k, cx + R * k, cy + R * k], outline=(74, 80, 88), width=2)
    for i in range(24):
        a = math.pi * i / 12
        d.line([(cx + R * 0.07 * math.cos(a), cy + R * 0.07 * math.sin(a)), (cx + R * 0.985 * math.cos(a), cy + R * 0.985 * math.sin(a))], fill=(52, 62, 82), width=2)
        t = Image.new("L", (120, 60), 0)
        ImageDraw.Draw(t).text((60, 30), f"{i}", font=font(34, SERIF), fill=255, anchor="mm")
        t = t.rotate(-math.degrees(a) - 90, expand=True, resample=Image.BICUBIC)
        q = (round(cx + R * 1.075 * math.cos(a) - t.width / 2), round(cy + R * 1.075 * math.sin(a) - t.height / 2))
        im.paste(Image.new("RGB", t.size, GOLD), q, t)
    # milky way: stippled band
    for i in range(5200):
        u, v = rng.uniform(-1, 1), rng.gauss(0, 0.12)
        x, y = u, 0.35 * u * u - 0.15 + v + 0.05 * math.sin(7 * u)
        x, y = x * 0.80 - y * 0.6, x * 0.6 + y * 0.80
        if x * x + y * y < 0.94:
            q = rng.uniform(0.8, 2.2)
            d.ellipse([cx + x * R - q, cy + y * R - q, cx + x * R + q, cy + y * R + q], fill=(104, 118, 146))
    for i in range(520):
        a, q = rng.uniform(0, 6.283), 0.97 * math.sqrt(rng.random())
        star(d, cx + R * q * math.cos(a), cy + R * q * math.sin(a), rng.choice((3, 3, 4, 4, 6)), (196, 186, 150))
    names = list(FIGURES)
    spots = ((-0.42, 0.50, 0.20, 0.2), (0.36, 0.60, 0.17, -0.1), (-0.02, 0.03, 0.24, 0.1), (0.62, 0.05, 0.17, 0.25), (-0.64, -0.10, 0.18, -0.2), (0.38, -0.50, 0.19, 0.4), (-0.30, -0.58, 0.18, 0.15), (0.03, -0.80, 0.12, 0.0))
    for n, (x, y, z, t) in zip(names, spots):
        px, py = cx + x * R, cy - y * R
        figure(d, n, px, py, z * R, GOLD, 5, 10, t)
        d.text((px, py + z * R * 1.18), n, font=font(38, SERIF, 2), fill=CREAM, anchor="mm", stroke_width=5, stroke_fill=NIGHT)
    d.text((cx, h * S * 0.052), "DER HIMMEL", font=font(118, SERIF), fill=GOLD, anchor="mm")
    d.text((cx, h * S * 0.093), "wie er von hier aus wirklich aussieht", font=font(44, SERIF, 2), fill=CREAM, anchor="mm")
    d.text((cx, h * S * 0.968), "Nach eigenen Beobachtungen. Amtliche Sternbilder waren gerade aus.   A. Z.", font=font(40, SERIF, 2), fill=CREAM, anchor="mm")
    d.rectangle([26, 26, w * S - 27, h * S - 27], outline=GOLD, width=5)
    d.rectangle([42, 42, w * S - 43, h * S - 43], outline=GOLD, width=2)
    return aged(im.resize((w, h), Image.LANCZOS), 5, 1.2, 0.35)


def moon(px=512, bright=1.0):
    """The disc of the moon with maria, craters and rays, seen in full light."""
    y, x = np.mgrid[0:px, 0:px] / (px - 1) * 2 - 1
    r2 = x * x + y * y
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    a = np.full((px, px), 0.80, np.float32)
    rng = np.random.default_rng(3)
    n = lambda s: (lambda g: g / g.std())(gaussian_filter(rng.standard_normal((px, px)).astype(np.float32), s * px / 512))
    warp = n(14) * 0.05
    for cx, cy, r, k in ((-0.32, -0.42, 0.30, 0.30), (0.20, -0.34, 0.20, 0.30), (0.36, -0.10, 0.22, 0.32), (0.62, -0.26, 0.13, 0.28), (0.58, 0.10, 0.17, 0.24), (-0.55, 0.02, 0.36, 0.26), (-0.20, 0.30, 0.20, 0.22), (-0.48, 0.42, 0.14, 0.24), (0.0, -0.66, 0.26, 0.12)):
        d = np.hypot((x - cx), (y - cy)) / r + warp / r * 0.8
        a -= k * np.clip((1.12 - d) / 0.35, 0, 1)
    a += 0.030 * n(3) + 0.020 * n(1.2)
    for _ in range(170):
        q, w, r = 0.97 * math.sqrt(rng.random()), rng.uniform(0, 6.28), 0.008 + 0.05 * rng.random() ** 5
        d = np.hypot(x - q * math.cos(w), y - q * math.sin(w)) / r
        a += 0.10 * np.exp(-((d - 1) / 0.25) ** 2) - 0.05 * (d < 0.85)
    for cx, cy, l in ((-0.08, 0.72, 0.85), (-0.34, -0.12, 0.25), (-0.62, -0.18, 0.18)):            # ray craters
        t, d = np.arctan2(y - cy, x - cx), np.hypot(x - cx, y - cy)
        ray = np.clip(np.sin(t * 9 + 1.3 * np.sin(t * 4)) * 0.5 + 0.5, 0, 1) ** 3
        a += 0.16 * ray * np.exp(-d / l * 2.2) + 0.18 * np.exp(-(d / 0.03) ** 2)
    a = np.clip(a, 0.12, 1) * (0.55 + 0.45 * z)
    c = a[..., None] * np.array([1.0, 0.975, 0.92]) * bright
    m = np.clip((1 - np.sqrt(r2)) * px / 2, 0, 1)[..., None]
    return Image.fromarray((np.clip(c * m, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8))


def globe(w=1536, h=768):
    """Celestial globe, equirectangular."""
    S = 2
    im = Image.new("RGB", (w * S, h * S), (20, 40, 62))
    d = ImageDraw.Draw(im)
    rng = random.Random(4)
    for i in range(24):
        x = w * S * i / 24
        d.line([(x, 0), (x, h * S)], fill=(96, 92, 66), width=2)
    for i in range(1, 12):
        d.line([(0, h * S * i / 12), (w * S, h * S * i / 12)], fill=(96, 92, 66), width=2 if i != 6 else 8)
    for o in (0, 7):
        d.line([(w * S * i / 200, h * S * (0.5 + 0.13 * math.sin(6.283 * i / 200)) + o) for i in range(201)], fill=GOLD, width=3)
    for i in range(700):
        t = math.asin(rng.uniform(-0.98, 0.98))
        star(d, rng.uniform(0, w * S), h * S * (0.5 - t / math.pi), rng.choice((3, 4, 5, 7)), (216, 200, 150), 1 / math.cos(t))
    for i in range(3600):
        u = rng.uniform(0, 1)
        t = 0.9 * math.sin(6.283 * u) + rng.gauss(0, 0.10)
        if abs(t) < 1.45:
            x, y = u * w * S, h * S * (0.5 - t / math.pi)
            d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(98, 112, 124))
    names = list(FIGURES)
    for i in range(14):
        t = (0.62, -0.10, -0.68)[i % 3] + rng.uniform(-0.1, 0.1)
        u = (i + 0.5) / 14
        n = names[i % len(names)]
        x, y = u * w * S, h * S * (0.5 - t / math.pi)
        figure(d, n, x, y, 118, GOLD, 5, 11, rng.uniform(-0.5, 0.5), 1 / math.cos(t))
        d.text((x, y + 150), n.replace("Der ", "").replace("Die ", ""), font=font(34, SERIF, 2), fill=CREAM, anchor="mm")
    im = im.resize((w, h), Image.LANCZOS)
    a = np.asarray(im, np.float32)
    g = np.random.default_rng(2).standard_normal((h, w)).astype(np.float32)
    k = 1 + 0.05 * gaussian_filter(g, 1) / 0.28 + 0.10 * gaussian_filter(g, 30) * 106
    a = a * k[..., None]
    a = a * (1 - 0.35 * np.clip(gaussian_filter(g, 6) * 21 - 1.2, 0, 1))[..., None] + np.array([90, 70, 40]) * 0.10
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def dome(seed, name, R, skirt, px=4096):
    """
    Mask of the painted sky inside one half of the dome (white = gold). x = azimuth 0…180°, y = way from the rail up to the zenith.
    Shapes are widened by 1/cos so that they look right on the sphere.
    """
    f = OUT / f"{name}.png"
    f.parent.mkdir(parents=True, exist_ok=True)
    w, h = math.pi * R, skirt + math.pi * R / 2
    s = px / w
    im = Image.new("L", (px, round(h * s)), 0)
    d = ImageDraw.Draw(im)
    rng = random.Random(seed)

    def place(u, v):
        el = max(0.0, (v - skirt) / R)
        return u * s, (h - v) * s, 1 / max(0.12, math.cos(el))
    names = list(FIGURES)
    rng.shuffle(names)
    taken = []
    for i in range(9):
        u, v = w * (0.06 + 0.11 * i), (1.55, 2.75, 1.95)[i % 3] + rng.uniform(-0.12, 0.12)
        x, y, k = place(u, v)
        z = 0.42 * s
        figure(d, names[i % len(names)], x, y, z, 205, max(3, round(0.009 * s)), 0.036 * s, rng.uniform(-0.35, 0.35), k)
        taken.append((u, v))
    for i in range(420):
        v = skirt * 0.6 + (h - skirt) * 0.80 * rng.random() ** 1.3
        u = rng.uniform(0, w)
        x, y, k = place(u, v)
        near = min(math.hypot((u - a) / k, v - b) for a, b in taken)
        r = (0.030 if near > 0.55 else 0.013) * rng.uniform(0.55, 1.25)
        star(d, x, y, r * s, rng.randint(170, 255), k, rng.choice((5, 5, 6, 8)), 0.40, rng.uniform(0, 1))
    # ornament band above the rail: moon phases between two lines
    for v in (0.36, 0.66):
        y = (h - v) * s
        d.line([(0, y), (px, y)], fill=215, width=round(0.012 * s))
    n = 34
    for i in range(n):
        x, y, r = (i + 0.5) / n * px, (h - 0.51) * s, 0.082 * s
        t = (i % 12) / 12 * 2 * math.pi
        d.ellipse([x - r, y - r, x + r, y + r], outline=190, width=round(0.007 * s))
        pts = []
        for j in range(33):
            a = -math.pi / 2 + math.pi * j / 32
            pts.append((x + r * math.cos(a) * (1 if t <= math.pi else -1), y + r * math.sin(a)))
        for j in range(32, -1, -1):
            a = -math.pi / 2 + math.pi * j / 32
            pts.append((x + r * math.cos(t) * math.cos(a) * (1 if t <= math.pi else -1), y + r * math.sin(a)))
        d.polygon(pts, fill=205)
    im = im.filter(ImageFilter.GaussianBlur(0.8))
    im.save(f)
    return f, w, h


def carpet(px=2048):
    """Round carpet: a clock of the year with the phases of the moon; one corner was too close to a lamp."""
    im = Image.new("RGB", (px, px), (20, 26, 48))
    d = ImageDraw.Draw(im)
    C = px / 2

    def ring(k, col, wd=0):
        r = C * k
        d.ellipse([C - r, C - r, C + r, C + r], fill=None if wd else col, outline=col if wd else None, width=wd)
    red, sand, blue = (92, 26, 24), (178, 144, 92), (22, 36, 70)
    ring(1.0, sand)
    ring(0.965, red)
    ring(0.80, sand)
    ring(0.79, blue)
    ring(0.47, sand)
    ring(0.46, red)
    ring(0.20, sand)
    ring(0.19, blue)
    for i in range(24):
        a = 2 * math.pi * i / 24
        x, y = C + C * 0.883 * math.cos(a), C + C * 0.883 * math.sin(a)
        r = C * 0.052
        if i % 2:
            star(d, x, y, r, sand, 1, 8, 0.45, -a)
        else:
            d.ellipse([x - r, y - r, x + r, y + r], fill=sand)
            k, o = r * 0.80, r * 0.42                                            # crescent, open towards the centre
            p, q = x - o * math.cos(a), y - o * math.sin(a)
            d.ellipse([p - k, q - k, p + k, q + k], fill=red)
    for i in range(12):
        a = 2 * math.pi * i / 12
        x, y = C + C * 0.635 * math.cos(a), C + C * 0.635 * math.sin(a)
        star(d, x, y, C * 0.115, sand, 1, 8, 0.30, -a)
        star(d, x, y, C * 0.060, red, 1, 8, 0.45, -a)
        b = a + math.pi / 12
        x, y = C + C * 0.635 * math.cos(b), C + C * 0.635 * math.sin(b)
        star(d, x, y, C * 0.030, sand, 1, 4, 0.4, -b)
    q = []
    for i in range(32):
        a = 2 * math.pi * i / 32
        k = C * (0.43 if i % 4 == 0 else 0.30 if i % 4 == 2 else 0.22)
        q.append((C + k * math.cos(a), C + k * math.sin(a)))
    d.polygon(q, fill=sand)
    star(d, C, C, C * 0.17, sand, 1, 12, 0.5)
    im = im.filter(ImageFilter.GaussianBlur(1.4))
    a = np.asarray(im, np.float32) / 255
    rng = np.random.default_rng(6)
    y, x = np.mgrid[0:px, 0:px]
    knot = 0.90 + 0.10 * np.sin(x * 2 * math.pi / 5) * np.sin(y * 2 * math.pi / 5)
    n = lambda s: (lambda g: g / g.std())(gaussian_filter(rng.standard_normal((px, px)).astype(np.float32), s))
    rows = gaussian_filter(rng.standard_normal((px, 1)), (1.2, 0)) * 0.10                       # every row was dyed a little differently
    a = a * (knot + 0.05 * n(1.2) + 0.05 * n(30))[..., None] * (1 + rows)[..., None]
    wear = np.clip(n(70) * 0.25 + 0.10 + 0.04 * n(4), 0, 0.5)[..., None]
    a = a * (1 - wear) + np.array([0.36, 0.30, 0.22]) * 0.62 * wear
    f = OUT / "teppich.png"
    f.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f)
    return f


def rocket_plan():
    s = Sheet(300, 430, 3.6, paper=(20, 54, 98), ink=(224, 234, 244), seed=12, wobble=0.5)
    s.line([(8, 8), (292, 8), (292, 422), (8, 422)], 0.8, close=True)
    s.text(22, 16, "Rakete, 5. Versuch", 17)
    s.text(22, 38, "(der erste mit Fenster)", 9, 200)
    X, T, B = 135, 70, 340
    hull = lambda t: 34 * max(0.0, math.sin(math.pi * (t * 0.93) ** 0.72)) ** 0.8
    for sg in (-1, 1):
        s.curve(lambda t, sg=sg: (X + sg * hull(t), T + (B - T) * t * 0.80), width=1.2)
        s.line([(X + sg * 30, 236), (X + sg * 62, 286), (X + sg * 60, 318), (X + sg * 22, 280)], 1.1)
    s.line([(X - 14, 288), (X - 20, 308), (X + 20, 308), (X + 14, 288)], 1.0)
    s.circle(X, 134, 15, 1.2)
    s.circle(X, 134, 11, 0.7)
    s.text(X, 131, "o  o", 6, anchor="mm")
    s.curve(lambda t: (X - 5 + 10 * t, 138 + 3 * math.sin(math.pi * t)), width=0.8)
    for y in (100, 170, 230):
        s.curve(lambda t, y=y: (X - 33 + 66 * t, y + 4 * math.sin(math.pi * t)), width=0.5, a=170)
    for i, x in enumerate((-12, -4, 4, 12)):
        s.curve(lambda t, x=x: (X + x + 3 * math.sin(9 * t + x), 312 + (24 + 8 * (i % 2)) * t), width=0.7, a=190)
    for y in (103, 173, 233):
        for k in range(9):
            q = (k + 0.5) / 9
            s.circle(X - 32 + 64 * q, y + 4 * math.sin(math.pi * q), 0.8, 0.45, 190)
    for sg in (-1, 1):                                                # ribs on the fins
        for k in range(1, 4):
            s.line([(X + sg * (30 + 8 * k), 236 + 12.5 * k), (X + sg * (22 + 9.6 * k), 280 + 9.6 * k)], 0.35, 160)
    for y in range(92, 340, 14):                                      # launch tower
        s.line([(X + 84, y), (X + 98, y + 14)], 0.35, 170)
        s.line([(X + 98, y), (X + 84, y + 14)], 0.35, 170)
        s.line([(X + 84, y), (X + 98, y)], 0.35, 190)
    for x in (X + 84, X + 98):
        s.line([(x, 84), (x, 342)], 0.8)
    s.line([(X + 78, 342), (X + 104, 342)], 0.9)
    for y in (132, 214):
        s.line([(X + 84, y), (X + 33 - (y > 200) * 1.5, y + 3)], 0.7)
        s.line([(X + 84, y + 5), (X + 33 - (y > 200) * 1.5, y + 6)], 0.7)
    s.dash((X, 55), (X, 355), 0.3, 130)
    s.dim((X + 98, T), (X + 98, 308), "50 cm", -22, 9)
    for (x0, y0), (x1, y1), t in (((X - 11, 130), (52, 112), "Fenster"), ((X - 26, 190), (46, 186), "Proviant"), ((X - 46, 290), (44, 330), "Flosse (3x)"), ((X - 6, 300), (62, 362), "hier: hinten")):
        s.line([(x0, y0), (x1, y1)], 0.4, 190)
        s.text(x1 - 34, y1 - 9 if t != "hier: hinten" else y1 + 1, t, 8.5)
    s.text(196, 22, "oben ist da,", 9)
    s.text(196, 33, "wo der Himmel ist", 9)
    s.line([(188, 46), (188, 24)], 0.7)
    s.line([(184, 30), (188, 24), (192, 30)], 0.7)
    s.text(182, 350, "Hier festhalten.", 8.5)
    s.text(182, 361, "Rechtzeitig loslassen!", 8.5)
    s.text(22, 384, "Versuch 1-4: siehe Loch im Schuppen", 9.5)
    s.text(22, 398, "Rückkehr: nicht mein Fachgebiet", 9.5)
    return Image.open(s.save(OUT / "rakete.jpg", folds=(1, 2), age=1.0)).convert("RGB")


def checklist():
    s = Sheet(150, 205, 3.4, paper=(230, 220, 192), ink=(28, 36, 74), seed=31, wobble=0.6)
    s.text(12, 10, "Startliste", 17)
    s.line([(12, 31), (92, 30)], 0.9)
    rows = (("Kuppel auf", 1), ("Kater drin?  (raus)", 1), ("Lunte trocken", 1), ("Nachbarn gewarnt", 0), ("noch mal Kater", 1), ("Tee ausgetrunken", 1), ("Zielpunkt", 2), ("Streichholz", 0))
    for i, (t, k) in enumerate(rows):
        y = 42 + 16.5 * i
        s.line([(13, y), (21, y), (21, y + 8), (13, y + 8)], 0.7, close=True)
        if k == 1:
            s.line([(14, y + 3), (17, y + 8), (25, y - 4)], 1.1)
        s.text(28, y - 1.5, t, 10.5)
        if k == 2:
            s.text(80, y - 1.5, "= oben", 10.5)
    s.text(12, 180, "Rest: siehe Rückseite", 9)
    s.text(12, 191, "(Rückseite: leer)", 7.5, 190)
    return Image.open(s.save(OUT / "liste.jpg", folds=(0, 1), age=1.0)).convert("RGB")


def logbook():
    """Double page of the observation book."""
    s = Sheet(290, 190, 3.6, paper=(228, 216, 186), ink=(34, 34, 60), seed=17, wobble=0.4)
    for i in range(12):
        for x in (14, 156):
            s.line([(x, 34 + 12 * i), (x + 120, 34 + 12 * i)], 0.22, 90, straight=True)
    c = lambda x, i, t, z=9.0: s.text(x, 24.5 + 12 * i, t, z)
    s.text(14, 9, "Beobachtungen", 12)
    left = ("21:40  Klar. Kalt. Schön.", "22:15  Heller Fleck, links.", "22:16  Fleck bewegt sich!", "22:20  Fleck ist eine Motte.", "23:05  Saturn. Ring sitzt.", "23:30  Neuer Komet!!", "23:41  Kuchenkrümel, Linse.",
            "00:10  Krümel benannt:", "           Komet Zwirbel", "01:00  Kater auf dem Okular")
    for i, t in enumerate(left):
        c(14, i, t)
    c(156, 0, "02:20  Nichts. Viel davon.")
    c(156, 1, "03:12  Noch mehr nichts.")
    c(156, 2, "04:00  Sehr gutes Nichts.")
    figure_on(s, "Kater (schlafend)", 214, 100, 38)
    s.text(172, 140, "Neues Sternbild, gesichert.", 8.5)
    s.text(172, 151, "Muss nur einer nachmalen.", 8.5)
    im = Image.open(s.save(OUT / "logbuch.jpg", folds=(0, 0), age=0.9)).convert("RGB")
    a = np.asarray(im, np.float32)
    x = np.linspace(-1, 1, a.shape[1])
    a *= (1 - 0.45 * np.exp(-np.abs(x) / 0.025))[None, :, None]
    return Image.fromarray(a.astype(np.uint8))


def figure_on(s, name, cx, cy, size):
    pts, lines = FIGURES[name]
    p = [(cx + x * size, cy - y * size) for x, y in pts]
    for a, b in lines:
        s.line([p[a], p[b]], 0.45, 200)
    for x, y in p:
        for w in range(3):
            q = math.pi * w / 3
            s.line([(x - 2.4 * math.cos(q), y - 2.4 * math.sin(q)), (x + 2.4 * math.cos(q), y + 2.4 * math.sin(q))], 0.6)


def moon_map(w=820, h=1000):
    """Old print: tinted seas under an engraving, whose lines follow the globe and swell in the dark parts."""
    N = 1440
    paper = np.array([222, 208, 172], np.float32)
    im = Image.new("RGB", (w * 2, h * 2), (222, 208, 172))
    d = ImageDraw.Draw(im)
    ink = (52, 38, 28)
    a = np.asarray(moon(N).convert("L"), np.float32) / 255
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / (N / 2 - 0.5) - 1
    rr = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - rr * rr, 0.0, 1))
    flat = np.clip((a / np.maximum((0.55 + 0.45 * z) ** (1 / 2.2), 0.3) - 0.62) / 0.34, 0, 1)         # tone without the darkening of the limb
    sea = gaussian_filter(1 - flat, 5)
    shade = np.clip(0.92 * (1 - flat) + 0.5 * np.clip((0.35 - z) / 0.35, 0, 1) + 0.10, 0, 1)
    lat = np.arcsin(np.clip(y, -1, 1)) + 0.05 * np.sqrt(np.clip(1 - y * y, 0, 1)) * (x * x)
    f = np.abs(((lat * 62) % 1) - 0.5) * 2                                                            # 0 in the middle of a line
    line = np.clip((shade * 0.80 - f) * 5 + 0.5, 0, 1)
    wash = np.clip(sea * 1.15, 0, 1)[..., None] * 0.62
    c = paper * 1.03 * (1 - wash) + np.array([112, 124, 104], np.float32) * wash
    c = c * (1 - 0.62 * line[..., None]) + np.array(ink, np.float32) * 0.62 * line[..., None]
    m = np.clip((1 - rr) * N / 2, 0, 1)[..., None]
    c = np.clip(c, 0, 255) * m + paper * (1 - m)
    im.paste(Image.fromarray(c.astype(np.uint8)), (w - N // 2, 270))
    R, cx, cy = N / 2, w, 270 + N / 2
    rng = random.Random(5)
    for k in range(26):                                                                               # engraved craters: rim, shadow inside, rays of short strokes
        q, t = 0.9 * math.sqrt(rng.random()), rng.uniform(0, 6.283)
        r = R * (0.012 + 0.045 * rng.random() ** 3)
        if k == 0:
            q, t, r = 0.70, 1.64, R * 0.040                                                           # the new one
        px, py, sq = cx + q * R * math.cos(t), cy + q * R * math.sin(t), math.sqrt(1 - q * q)
        e = [px - r, py - r * max(0.5, sq), px + r, py + r * max(0.5, sq)]
        d.ellipse(e, fill=(206, 190, 152), outline=ink, width=4)
        d.chord(e, 130, 290, fill=(104, 88, 68))
        for i in range(14):
            b = 2 * math.pi * i / 14
            d.line([(px + 1.18 * r * math.cos(b), py + 1.18 * r * sq * math.sin(b)), (px + (1.5 + 0.3 * (i % 2)) * r * math.cos(b), py + (1.5 + 0.3 * (i % 2)) * r * sq * math.sin(b))], fill=ink, width=2)
    d.ellipse([cx - R - 2, cy - R - 2, cx + R + 2, cy + R + 2], outline=ink, width=7)
    d.ellipse([cx - R - 22, cy - R - 22, cx + R + 22, cy + R + 22], outline=ink, width=2)
    for i in range(72):
        t = math.pi * i / 36
        k = 34 if i % 6 == 0 else 22
        d.line([(cx + (R + 4) * math.cos(t), cy + (R + 4) * math.sin(t)), (cx + (R + k) * math.cos(t), cy + (R + k) * math.sin(t))], fill=ink, width=3)
    d.text((w, 112), "MONDKARTE", font=font(132, SERIF), fill=ink, anchor="mm")
    d.text((w, 200), "die Vorderseite. Hinten war gerade zu.", font=font(50, SERIF, 2), fill=ink, anchor="mm")
    for tx, px, py, sz in (("Meer der Geduld", -0.34, -0.42, 60), ("Meer der offenen\nRechnungen", 0.40, -0.05, 52), ("Ozean der\nguten Vorsätze", -0.56, 0.05, 54), ("Teepfütze", 0.60, -0.32, 46), ("Bucht der\nverlegten Brille", -0.20, 0.35, 50), ("Krater, neu", -0.05, 0.80, 46)):
        d.multiline_text((cx + px * R, cy + py * R), tx, font=font(sz, SERIF, 2), fill=(38, 26, 20), anchor="mm", align="center", stroke_width=9, stroke_fill=(216, 201, 164))
    q = (cx + 0.40 * R, cy + 0.52 * R)
    d.ellipse([q[0] - 28, q[1] - 28, q[0] + 28, q[1] + 28], outline=(158, 28, 18), width=10)
    d.line([(q[0] - 12, q[1] - 12), (q[0] + 12, q[1] + 12)], fill=(158, 28, 18), width=8)
    d.line([(q[0] + 12, q[1] - 12), (q[0] - 12, q[1] + 12)], fill=(158, 28, 18), width=8)
    d.text((q[0] + 10, q[1] + 72), "hier parken", font=font(74, HAND), fill=(158, 28, 18), anchor="mm", stroke_width=7, stroke_fill=(216, 201, 164))
    d.text((w, 1888), "Maßstab 1 : sehr viel", font=font(56, SERIF, 2), fill=ink, anchor="mm")
    d.rectangle([24, 24, 2 * w - 25, 2 * h - 25], outline=ink, width=7)
    d.rectangle([40, 40, 2 * w - 41, 2 * h - 41], outline=ink, width=2)
    return aged(im.resize((round(w * 1.4), round(h * 1.4)), Image.LANCZOS), 9, 1.5, 0.4)


def photo(kind, seed):
    """Glass plate photographs of mixed success."""
    rng = np.random.default_rng(seed)
    h, w = 260, 330
    y, x = np.mgrid[0:h, 0:w]
    a = np.full((h, w), 0.06, np.float32)
    if kind == "spuren":
        for i in range(60):
            r, t0 = rng.uniform(10, 330), rng.uniform(0, 6.28)
            d, t = np.hypot(x - 130, y - 90), np.arctan2(y - 90, x - 130)
            a += rng.uniform(0.2, 0.9) * np.exp(-((d - r) / 0.8) ** 2) * (np.mod(t - t0, 6.283) < 0.55)
    elif kind == "daumen":
        a += 0.75 * np.clip(1.3 - np.hypot((x - 250) / 130, (y - 190) / 150), 0, 1) ** 0.5
        a += 0.08 * np.sin(np.hypot(x - 260, y - 260) / 3.2) * (np.hypot((x - 250) / 130, (y - 190) / 150) < 1)
    elif kind == "saturn":
        a += 0.8 * (np.hypot(x - 165, y - 130) < 40)
        u, v = (x - 165) * 0.94 + (y - 130) * 0.34, -(x - 165) * 0.34 + (y - 130) * 0.94
        e = np.hypot(u, v / 0.28)
        a += 0.7 * ((e > 55) & (e < 82) & ~((np.hypot(x - 165, y - 130) < 40) & (v < 0)))
    elif kind == "kater":
        a += 0.25
        a -= 0.28 * (np.hypot((x - 165) / 105, (y - 220) / 90) < 1)
        a -= 0.28 * (np.hypot((x - 165) / 58, (y - 120) / 50) < 1)
        for s in (-1, 1):
            a -= 0.28 * ((np.abs(x - 165 - s * 38) < (y - 40) * 0.42) & (y > 40) & (y < 95))
            a += 1.2 * np.exp(-(((x - 165 - s * 22) / 7) ** 2 + ((y - 118) / 5) ** 2))
    for _ in range(40):
        a += rng.uniform(0.2, 1) * np.exp(-(((x - rng.uniform(0, w)) ** 2 + (y - rng.uniform(0, h)) ** 2) / 1.6))
    a = gaussian_filter(np.clip(a, 0, 1), 1.0) + 0.02 * rng.standard_normal((h, w))
    c = np.clip(a, 0, 1)[..., None] * np.array([232, 214, 184]) + 12
    im = Image.new("RGB", (w + 30, h + 74), (226, 216, 192))
    im.paste(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)), (15, 15))
    t = {"spuren": "Sterne (ich: gewackelt)", "daumen": "Mein Daumen, 3 Uhr", "saturn": "Saturn. Echt!", "kater": "Störung im Nordwesten"}[kind]
    ImageDraw.Draw(im).text(((w + 30) / 2, h + 44), t, font=font(29), fill=(34, 34, 60), anchor="mm")
    return aged(im, seed, 0.8, 0.2)


def calendar():
    """Moon calendar for a month that has no name."""
    w, h = 520, 640
    im = Image.new("RGB", (w * 2, h * 2), (230, 220, 194))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w * 2, 190], fill=(34, 44, 74))
    d.text((w, 95), "Mondkalender", font=font(96, SERIF), fill=GOLD, anchor="mm")
    for i in range(30):
        x, y, r = 130 + (i % 6) * 156, 300 + (i // 6) * 192, 50
        t = i / 30 * 2 * math.pi
        d.ellipse([x - r, y - r, x + r, y + r], fill=(38, 44, 64))
        sg = 1 if t <= math.pi else -1
        q = [(x + sg * r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 24)]
        q += [(x + sg * r * math.cos(t) * math.cos(a), y + r * math.sin(a)) for a in np.linspace(math.pi / 2, -math.pi / 2, 24)]
        d.polygon(q, fill=(236, 226, 196))
        d.text((x, y + 78), str(i + 1), font=font(38, SERIF), fill=(50, 44, 40), anchor="mm")
        if i < 13:
            d.line([(x - 44, y + 44), (x + 44, y - 44)], fill=(160, 40, 26), width=7)
    d.text((w * 1.02, 1236), "ab hier Vollmond, bis ich wieder da bin", font=font(46), fill=(160, 40, 26), anchor="mm")
    return aged(im.resize((w, h), Image.LANCZOS), 14, 1.0, 0.3)


def plate(text, sub="", w=300, h=84, seed=1):
    """Engraved brass plate."""
    im = Image.new("RGB", (w * 2, h * 2), (164, 122, 56))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, 2 * w - 11, 2 * h - 11], outline=(60, 38, 14), width=4)
    d.text((w, h * (0.78 if sub else 1.0)), text, font=font(h * (0.74 if sub else 0.92), SERIF), fill=(38, 22, 8), anchor="mm")
    if sub:
        d.text((w, h * 1.45), sub, font=font(h * 0.40, SERIF, 2), fill=(38, 22, 8), anchor="mm")
    for x in (26, 2 * w - 26):
        d.ellipse([x - 8, h - 8, x + 8, h + 8], fill=(88, 60, 24))
    return aged(im.resize((w, h), Image.LANCZOS), seed, 1.6, 0.4)


def card(text, w=190, h=76, seed=1):
    im = Image.new("RGB", (w * 2, h * 2), (228, 216, 184))
    d = ImageDraw.Draw(im)
    z = min(h * 1.0, 3.1 * w / max(3, len(text)))
    d.text((w, h), text, font=font(z), fill=(34, 36, 70), anchor="mm")
    return aged(im.resize((w, h), Image.LANCZOS), seed, 1.2, 0.35)


def make():
    OUT.mkdir(parents=True, exist_ok=True)
    p = {"sternkarte": star_chart(), "mondkarte": moon_map(), "rakete": rocket_plan(), "liste": checklist(), "logbuch": logbook(), "kalender": calendar(), "globus": globe()}
    p["mond"] = moon(384, 1.0)
    for i, k in enumerate(("spuren", "daumen", "saturn", "kater")):
        p[f"foto{i}"] = photo(k, 40 + i)
    p["kuppel"] = note("kuppel", 130, 92, [(10, 9, "Kuppel NICHT", 14), (10, 27, "mehr drehen!", 14), (10, 50, "(quietscht. Und einmal", 9.5), (10, 62, "sind die Bücher mit.)", 9.5), (98, 76, "A. Z.", 9)], seed=4)
    p["anhaenger"] = note("anhaenger", 90, 60, [(8, 8, "Bitte nicht", 11), (8, 21, "anfassen.", 11), (8, 38, "Gilt auch für mich.", 7.5)], seed=5)
    p["post"] = note("post", 150, 95, [(10, 9, "Bin gut angekommen.", 11), (10, 25, "Wo, klärt sich noch.", 11), (10, 47, "Der Mond ist hier derselbe,", 9.5), (10, 59, "ich habe nachgesehen.", 9.5), (104, 76, "Adele", 12)], paper=(222, 212, 190), seed=6, folds=(0, 0))
    p["fund"] = note("fund", 96, 62, [(8, 8, "gefunden: 1 Stern", 9.5), (8, 21, "verloren: 1 Socke", 9.5), (8, 38, "Tausche.", 10)], seed=7, folds=(0, 0))
    p["orrery"] = plate("Sonnensystem", "Stand: Dienstag", 300, 84, 3)
    p["startpult"] = plate("Startpult", "nur im Ernstfall. Oder am Sonntag.", 340, 84, 4)
    p["fernrohr"] = plate("Zwirbel & Zwirbel", "Fernrohre und Nahrohre", 300, 84, 5)
    for i, t in enumerate(("Nord", "Süd", "Oben", "Unten", "Milchstraße", "weiß nicht", "Kekse", "Komet?", "Pluto")):
        p[f"karte{i}"] = card(t, seed=60 + i)
    return p


if __name__ == "__main__":
    p = make()
    f, *_ = dome(5, "kuppel_rechts", 3.6, 0.65)
    p["dome"] = Image.open(f).convert("RGB")
    p["teppich"] = Image.open(carpet())
    W, x, y, h = 2400, 0, 0, 0
    s = Image.new("RGB", (W, 2300), (90, 90, 90))
    for k, im in p.items():
        im = im.copy()
        im.thumbnail((590, 560))
        if x + im.width > W:
            x, y, h = 0, y + h + 8, 0
        s.paste(im, (x, y))
        x += im.width + 8
        h = max(h, im.height)
    s.crop((0, 0, W, min(2300, y + h))).save(".shots/raeume3/sw_bilder.jpg", quality=88)
