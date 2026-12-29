"""Draws the paper things, the rug, the globe map and the dust of the attic into pipeline/work/envs/dachboden/bilder/."""
import math
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib.env_draw import HAND, Sheet

OUT = pathlib.Path(__file__).resolve().parents[1] / "work" / "envs" / "dachboden" / "bilder"
SERIF = "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf"
SERIFB = "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf"

# coast lines from memory, longitude/latitude, coarse on purpose: Adele drew this globe herself
LAND = {
    "nordamerika": [(-168, 66), (-156, 71), (-128, 70), (-115, 68), (-95, 68), (-94, 72), (-82, 68), (-88, 64), (-94, 60), (-92, 57), (-82, 55), (-80, 51),
                    (-79, 55), (-77, 62), (-70, 61), (-64, 59), (-56, 53), (-66, 50), (-64, 46), (-70, 43), (-74, 40), (-76, 35), (-81, 31), (-80, 25),
                    (-83, 29), (-90, 30), (-97, 27), (-97, 21), (-91, 18), (-87, 21), (-88, 16), (-83, 15), (-83, 10), (-78, 8), (-83, 8), (-87, 13),
                    (-95, 16), (-105, 20), (-109, 25), (-114, 31), (-110, 23), (-116, 31), (-121, 35), (-124, 41), (-123, 48), (-131, 55), (-140, 60),
                    (-152, 59), (-162, 55), (-157, 59), (-165, 62)],
    "groenland": [(-72, 78), (-60, 82), (-32, 83), (-18, 79), (-22, 72), (-32, 68), (-43, 60), (-52, 65), (-56, 72)],
    "suedamerika": [(-77, 8), (-71, 12), (-62, 10), (-51, 4), (-44, -2), (-35, -6), (-39, -14), (-41, -22), (-48, -27), (-54, -34), (-58, -38), (-65, -42),
                    (-66, -48), (-69, -52), (-70, -55), (-74, -50), (-73, -40), (-71, -30), (-70, -18), (-76, -14), (-81, -5), (-79, 1)],
    "afrika": [(-6, 35), (10, 37), (11, 33), (20, 31), (32, 31), (35, 27), (38, 19), (43, 12), (51, 12), (47, 4), (40, -4), (40, -15), (35, -21), (32, -28),
               (26, -34), (18, -34), (14, -23), (12, -14), (13, -6), (9, 3), (4, 6), (-8, 4), (-15, 11), (-17, 20), (-10, 29)],
    "eurasien": [(-9, 37), (-9, 43), (-2, 44), (-4, 48), (4, 51), (8, 55), (10, 58), (12, 55), (20, 54), (24, 59), (30, 60), (22, 61), (25, 65), (18, 62), (17, 57),
                 (12, 56), (6, 58), (5, 62), (14, 68), (25, 71), (40, 67), (34, 65), (44, 66), (54, 69), (68, 69), (70, 73), (80, 73), (104, 77), (114, 74), (130, 71),
                 (160, 70), (178, 68), (178, 64), (163, 60), (162, 55), (156, 51), (155, 58), (142, 59), (135, 54), (141, 50), (131, 43), (127, 39), (129, 35),
                 (126, 35), (125, 39), (118, 39), (122, 37), (120, 33), (121, 28), (114, 22), (108, 21), (109, 12), (105, 9), (100, 13), (103, 2), (99, 8), (97, 17),
                 (90, 22), (80, 15), (77, 8), (73, 17), (70, 22), (66, 25), (57, 26), (50, 30), (52, 24), (59, 22), (52, 16), (44, 13), (39, 21), (34, 29), (36, 36),
                 (28, 37), (27, 41), (41, 42), (37, 46), (31, 46), (28, 43), (23, 39), (22, 37), (19, 42), (13, 45), (18, 40), (16, 38), (10, 44), (3, 43), (0, 39), (-5, 36)],
    "britannien": [(-5, 50), (1, 51), (0, 54), (-2, 57), (-5, 58), (-5, 55), (-3, 54), (-5, 52)], "irland": [(-10, 52), (-6, 52), (-6, 55), (-9, 54)],
    "island": [(-24, 65), (-18, 63), (-14, 65), (-18, 66)], "madagaskar": [(44, -25), (47, -25), (50, -15), (44, -17)],
    "australien": [(114, -22), (122, -18), (130, -12), (136, -12), (140, -17), (142, -11), (146, -19), (153, -26), (150, -37), (140, -38), (131, -32), (118, -35), (115, -32)],
    "neuseeland": [(172, -34), (178, -38), (174, -42), (168, -47), (167, -45), (173, -40)], "japan": [(130, 32), (136, 34), (141, 36), (142, 43), (139, 38), (133, 35)],
    "sumatra": [(95, 5), (104, -3), (105, -6), (100, -2)], "borneo": [(109, 1), (117, 7), (118, 1), (115, -4), (110, -2)], "neuguinea": [(131, -1), (141, -3), (150, -10), (141, -9), (134, -4)],
    "sulawesi": [(120, 1), (125, 1), (121, -2), (122, -5), (119, -4)], "philippinen": [(121, 18), (124, 12), (126, 7), (122, 7), (120, 14)],
    "kuba": [(-84, 22), (-75, 20), (-78, 22)], "java": [(105, -6), (114, -8), (106, -8)], "sri": [(80, 9), (82, 7), (80, 6)],
}
TONE = {"nordamerika": (190, 150, 92), "suedamerika": (150, 146, 88), "afrika": (196, 160, 90), "eurasien": (176, 120, 78), "australien": (186, 132, 96),
        "groenland": (208, 200, 178)}
ROUTE = [(10, 50), (-5, 40), (-15, 28), (-30, 5), (-43, -22), (-70, -30), (-112, -27), (-150, -17), (174, -41), (147, -38), (115, -8), (80, 8), (55, 24), (31, 30), (14, 38)]


def worldmap(path, w=2048, sea=(116, 146, 142), ink=(58, 42, 30), flat=False, seed=3):
    """Equirectangular map in the look of an old school globe, with Adele's route in red."""
    h = w // 2
    S = 2
    W, H = w * S, h * S
    P = lambda lo, la: ((lo + 180) / 360 * W, (90 - la) / 180 * H)
    rng = np.random.default_rng(seed)
    land = Image.new("L", (W, H), 0)
    col = Image.new("RGB", (W, H), (170, 150, 104))
    d, dc = ImageDraw.Draw(land), ImageDraw.Draw(col)
    for n, pts in LAND.items():
        d.polygon([P(*p) for p in pts], fill=255)
        q = [P(*p) for p in pts]
        x0, y0, x1, y1 = min(x for x, _ in q) - 40, min(y for _, y in q) - 40, max(x for x, _ in q) + 40, max(y for _, y in q) + 40
        if n in TONE and n != "eurasien":
            dc.rectangle([x0, y0, x1, y1 if n != "groenland" else P(0, 63.5)[1]], fill=TONE[n])
    dc.rectangle([*P(-12, 80), *P(180, 5)], fill=TONE["eurasien"])
    dc.polygon([P(-20, 36.5), P(11, 38), (P(11, 32)), P(33, 31.5), P(43, 12), P(52, 13), P(52, -36), P(-20, -36)], fill=TONE["afrika"])
    # make the straight coasts wander: displace the mask with noise
    a = np.asarray(land, np.float32)[::S, ::S] / 255
    nz = lambda s, k: (lambda g: g / g.std())(gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), s, mode="wrap")) * k
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = nz(9, 5.0) + nz(3, 2.2), nz(9, 5.0) + nz(3, 2.2)
    a = map_coordinates(gaussian_filter(a, 2.5), [np.clip(yy + dy, 0, h - 1), (xx + dx) % w], order=1)
    lat = 90 - (yy + 0.5) / h * 180
    a = np.maximum(a, np.clip((-70 - lat + nz(14, 1.0)) * 0.7, 0, 1))                       # Antarctica
    m = np.clip((a - 0.5) * 6 + 0.5, 0, 1)[..., None]
    c = np.asarray(col.resize((w, h)), np.float32)
    c[lat < -66] = (206, 200, 182)
    c = c * (1 + 0.10 * nz(5, 1.0) * 0.5 + 0.06 * nz(40, 1.0))[..., None]
    s = np.array(sea, np.float32) * (1 + 0.05 * nz(30, 1.0) + 0.02 * nz(2, 1.0))[..., None]
    from scipy.ndimage import distance_transform_edt
    dist = distance_transform_edt(a < 0.5)
    for k in (5, 10, 16):                                                                    # engraved water lines
        s *= (1 - 0.20 * np.exp(-((dist - k) / 0.9) ** 2))[..., None]
    s *= (1 - 0.16 * np.exp(-dist / 10))[..., None]
    img = s * (1 - m) + c * m
    coast = np.exp(-((a - 0.5) / 0.14) ** 2)[..., None]
    img = img * (1 - 0.85 * coast) + np.array(ink, np.float32) * 0.85 * coast
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
    d = ImageDraw.Draw(im, "RGBA")
    for lo in range(-180, 181, 15):
        d.line([P(lo, 84), P(lo, -84)], fill=(*ink, 60), width=2)
    for la in range(-75, 76, 15):
        d.line([P(-180, la), P(180, la)], fill=(*ink, 60 if la else 170), width=2 if la else 4)
    for la in (23.4, -23.4):
        for k in range(0, 360, 4):
            d.line([P(-180 + k, la), P(-178 + k, la)], fill=(*ink, 130), width=3)
    f = lambda s_, n=SERIF: ImageFont.truetype(n, int(s_ * w / 2048 * S))
    for t, lo, la, sz in (("NORDAMERIKA", -102, 44, 26), ("SÜDAMERIKA", -59, -12, 22), ("AFRIKA", 20, 8, 28), ("EUROPA", 18, 50, 18), ("ASIEN", 90, 50, 34), ("AUSTRALIEN", 134, -26, 19)):
        d.text(P(lo, la), t, font=f(sz, SERIFB), fill=(*ink, 220), anchor="mm")
    for t, lo, la, sz in (("Atlantischer Ozean", -38, 28, 21), ("Stiller Ozean", -140, 8, 25), ("Stiller Ozean", 165, 18, 19), ("Indischer Ozean", 78, -24, 21),
                          ("hier: Wetter", -28, -48, 16), ("hier nichts", -125, -38, 16), ("schon wieder Wasser", 92, -48, 16), ("zu kalt", 60, 74, 15), ("kein Tee", -100, 62, 14),
                          ("guter Kuchen", 14, 45.5, 11), ("Kamel (unhöflich)", 14, 23, 13), ("Terra incognita", 20, -78, 18)):
        d.text(P(lo, la), t, font=f(sz), fill=(*ink, 210), anchor="mm")
    red = (158, 34, 24)
    for (a0, b0), (a1, b1) in zip(ROUTE, ROUTE[1:]):
        if a1 - a0 > 180:
            a1 -= 360
        n = 24
        for i in range(n):
            if i % 3 == 2:
                continue
            seg = []
            for t in (i / n, (i + 1) / n):
                lo = a0 + (a1 - a0) * t
                seg.append(P((lo + 180) % 360 - 180, b0 + (b1 - b0) * t + 5 * math.sin(math.pi * t)))
            if abs(seg[0][0] - seg[1][0]) < W / 2:
                d.line(seg, fill=red, width=int(w / 2048 * 8))
    for k, (lo, la) in enumerate(ROUTE):
        x, y = P(lo, la)
        q = w / 2048 * 12
        d.line([(x - q, y - q), (x + q, y + q)], fill=red, width=int(w / 2048 * 7))
        d.line([(x - q, y + q), (x + q, y - q)], fill=red, width=int(w / 2048 * 7))
    im = im.resize((w, h), Image.LANCZOS)
    if flat:                                                                                # wall map: margin, sticks, folds
        b = Image.new("RGB", (w + 120, h + 210), (212, 194, 154))
        b.paste(im, (60, 130))
        d = ImageDraw.Draw(b)
        d.rectangle([56, 126, w + 63, h + 133], outline=ink, width=4)
        d.rectangle([44, 114, w + 75, h + 145], outline=ink, width=2)
        d.text((w / 2 + 60, 60), "DIE WELT, soweit bekannt", font=ImageFont.truetype(SERIFB, 58), fill=ink, anchor="mm")
        d.text((w / 2 + 60, h + 176), "nachgemessen von A. Zwirbel · Maßstab ungefähr", font=ImageFont.truetype(SERIF, 34), fill=ink, anchor="mm")
        a = np.asarray(b, np.float32)
        hh, ww = a.shape[:2]
        y, x = np.mgrid[0:hh, 0:ww]
        g = gaussian_filter(rng.standard_normal((hh, ww)), 60)
        a = a * (1 + 0.07 * g / g.std())[..., None]
        for k in range(1, 4):
            a *= (1 - 0.16 * np.exp(-((x - ww * k / 4) / 3) ** 2))[..., None]
        a *= (1 - 0.16 * np.exp(-((y - hh / 2) / 3) ** 2))[..., None]
        e = np.minimum(np.minimum(x, ww - x), np.minimum(y, hh - y))
        a *= (1 - 0.35 * np.exp(-e / 25))[..., None]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    im.save(path, quality=93)


def dust(path, w=7.0, h=6.6, px=300):
    """Where the dust on the floor is disturbed (white): footprints, a drag mark, the cat. u → x, v → towards the back wall."""
    W, H = int(w * px), int(h * px)
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    rng = random.Random(4)
    G = lambda x, z: ((x + 3.5) * px, (z + 2.35) * px)                     # game coordinates → picture (v = 0 is the front edge at z = 4.25)

    def shoe(x, z, ang, left, a=235, scale=1.0):
        s = Image.new("L", (90, 190), 0)
        q = ImageDraw.Draw(s)
        q.ellipse([18, 8, 72, 110], fill=a)
        q.rectangle([28, 70, 60, 120], fill=a)
        q.ellipse([24, 122, 66, 182], fill=a)
        q.rectangle([20, 112, 70, 126], fill=int(a * 0.35))
        for k in range(6):
            q.line([(20, 26 + 13 * k), (72, 24 + 13 * k)], fill=int(a * 0.45), width=3)
        if left:
            s = s.transpose(Image.FLIP_LEFT_RIGHT)
        f = px / 1000 * 1.5 * scale
        s = s.resize((int(90 * f), int(190 * f)), Image.LANCZOS).rotate(ang, expand=True, resample=Image.BICUBIC)
        cx, cy = G(x, z)
        im.paste(255, (int(cx - s.width / 2), int(cy - s.height / 2)), s.point(lambda v: v * 1))

    def walk(pts, a=235, first=True, only=None):
        side = first
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            n = max(1, round(math.dist((x0, z0), (x1, z1)) / 0.33))
            ang = -math.degrees(math.atan2(x1 - x0, -(z1 - z0)))
            nx, nz = (z1 - z0), -(x1 - x0)
            ln = math.hypot(nx, nz)
            for k in range(n):
                t = k / n
                s = 0.075 * (1 if side else -1)
                shoe(x0 + (x1 - x0) * t + nx / ln * s, z0 + (z1 - z0) * t + nz / ln * s, ang + rng.uniform(-6, 6), side if only is None else only, a - rng.randint(0, 60))
                side = not side
    # she came up the stairs, walked round the table, to the window, and straight into the wall
    walk([(1.9, 3.3), (1.75, 1.6), (1.72, 0.1), (1.62, -1.0)])
    walk([(1.45, -1.05), (0.2, -1.12), (-1.35, -1.05), (-1.75, 0.1), (-1.6, 1.2), (-0.4, 1.45), (0.9, 1.5)], 215)
    walk([(-1.9, 0.7), (-2.7, 0.95), (-3.38, 1.05)], 230, only=True)             # two left shoes, last seen at the wall
    # paws
    t = 0.0
    x, z, a = 2.6, 2.4, 2.4
    for k in range(46):
        x += 0.10 * math.cos(a)
        z -= 0.10 * math.sin(a)
        a += rng.uniform(-0.22, 0.24)
        cx, cy = G(x + 0.022 * (-1) ** k * math.sin(a), z + 0.022 * (-1) ** k * math.cos(a))
        q = px * 0.009
        d.ellipse([cx - q, cy - q, cx + q, cy + q], fill=210)
        for j in range(4):
            b = a + (j - 1.5) * 0.5
            px_, py_ = cx + q * 1.75 * math.cos(b), cy - q * 1.75 * math.sin(b)
            d.ellipse([px_ - q * 0.42, py_ - q * 0.42, px_ + q * 0.42, py_ + q * 0.42], fill=200)
    # a chest was dragged to the window
    for o in (-0.36, 0.36):
        pts = [G(1.1 + o + 0.35 * t + 0.06 * math.sin(t * 5), 1.6 - 3.2 * t) for t in [k / 20 for k in range(21)]]
        d.line(pts, fill=150, width=int(px * 0.028), joint="curve")
    im.filter(ImageFilter.GaussianBlur(1.1)).save(path)


def rug(path, w=1500, h=940, seed=6):
    """Hand-knotted rug, worn thin in the middle."""
    rng = np.random.default_rng(seed)
    red, dark, cream, blue, ochre = (112, 30, 26), (48, 18, 20), (196, 170, 126), (36, 48, 72), (168, 112, 48)
    im = Image.new("RGB", (w, h), dark)
    d = ImageDraw.Draw(im)

    def frame(m, c):
        d.rectangle([m, m, w - m, h - m], fill=c)
    for m, c in ((14, cream), (20, red), (60, ochre), (66, blue), (150, ochre), (156, dark), (168, red), (196, cream), (202, dark), (210, red)):
        frame(m, c)

    def flower(x, y, r, c1, c2, n=8):
        for k in range(n):
            a = 2 * math.pi * k / n
            d.ellipse([x + r * 0.62 * math.cos(a) - r * 0.36, y + r * 0.62 * math.sin(a) - r * 0.36, x + r * 0.62 * math.cos(a) + r * 0.36, y + r * 0.62 * math.sin(a) + r * 0.36], fill=c1)
        d.ellipse([x - r * 0.42, y - r * 0.42, x + r * 0.42, y + r * 0.42], fill=c2)
        d.ellipse([x - r * 0.16, y - r * 0.16, x + r * 0.16, y + r * 0.16], fill=c1)

    def cog(x, y, r, c1, c2, n=12):
        """From a distance a rosette. Up close a gear wheel."""
        p = []
        for i in range(n):
            for k, rr in ((0.0, 0.8), (0.2, 0.8), (0.3, 1.0), (0.6, 1.0), (0.7, 0.8)):
                a = 2 * math.pi * (i + k) / n
                p.append((x + r * rr * math.cos(a), y + r * rr * math.sin(a)))
        d.polygon(p, fill=c1)
        d.ellipse([x - r * 0.55, y - r * 0.55, x + r * 0.55, y + r * 0.55], fill=c2)
        for k in range(6):
            a = 2 * math.pi * k / 6
            d.line([(x, y), (x + r * 0.6 * math.cos(a), y + r * 0.6 * math.sin(a))], fill=c1, width=max(3, int(r * 0.12)))
        d.ellipse([x - r * 0.2, y - r * 0.2, x + r * 0.2, y + r * 0.2], fill=c1)
    nx, ny = 14, 8
    for i in range(nx + 1):
        x = 108 + (w - 216) * i / nx
        for y in (108, h - 108):
            (cog if i % 2 else flower)(x, y, 32, cream if i % 2 else ochre, red if i % 2 else dark)
    for j in range(1, ny):
        y = 108 + (h - 216) * j / ny
        for x in (108, w - 108):
            (cog if j % 2 else flower)(x, y, 32, cream if j % 2 else ochre, red if j % 2 else dark)
    for i in range(70):
        x = 40 + (w - 80) * i / 69
        for y in (40, h - 40):
            d.polygon([(x, y - 13), (x + 9, y), (x, y + 13), (x - 9, y)], fill=ochre if i % 2 else cream)
    for j in range(44):
        y = 40 + (h - 80) * j / 43
        for x in (40, w - 40):
            d.polygon([(x - 13, y), (x, y + 9), (x + 13, y), (x, y - 9)], fill=ochre if j % 2 else cream)
    cx, cy = w / 2, h / 2
    for i in range(-6, 7):
        for j in range(-4, 5):
            x, y = cx + i * 84 + (j % 2) * 42, cy + j * 60
            if 235 < x < w - 235 and 235 < y < h - 235:
                flower(x, y, 15, ochre, blue, 6)
    for k, c in ((330, dark), (318, ochre), (308, blue), (236, cream), (228, red)):
        d.polygon([(cx - k, cy), (cx, cy - k * 0.72), (cx + k, cy), (cx, cy + k * 0.72)], fill=c)
    for a in range(4):
        for s in (270,):
            t = a / 4 * 2 * math.pi + math.pi / 4
            flower(cx + s * 0.62 * math.cos(t), cy + s * 0.45 * math.sin(t), 24, cream, red)
    cog(cx, cy, 118, cream, dark, 16)
    cog(cx, cy, 58, ochre, red, 10)
    a = np.asarray(im, np.float32)
    # knots, uneven dyeing, wear
    yy, xx = np.mgrid[0:h, 0:w]
    n = lambda s: (lambda g: g / g.std())(gaussian_filter(rng.standard_normal((h, w)), s))
    a = np.stack([map_coordinates(a[..., k], [yy + 1.2 * n(5), xx + 1.2 * n(5)], order=1, mode="nearest") for k in range(3)], -1)
    a *= (1 + 0.10 * n((0.5, 6)) + 0.06 * rng.standard_normal((h, w)) + 0.05 * n((8, 60)))[..., None]
    wear = np.clip((n(50) * 0.5 + 0.7 * np.exp(-(((xx - cx) / w * 3) ** 2 + ((yy - h) / h * 2.2) ** 2)) - 0.45), 0, 0.75)[..., None]
    a = a * (1 - wear) + (np.array([118, 96, 74]) * (1 + 0.12 * n(1.2))[..., None]) * wear
    lum = a.mean(-1, keepdims=True)
    a = lum + (a - lum) * 0.86
    a *= (1 + 0.10 * n(80))[..., None]
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=93)


def ruler(path, cm=248, px=20):
    """Brass measuring tape let into the front edge of the table: 1 cm = `px` pixels."""
    W, H = cm * px, 64
    a = np.zeros((H, W, 4), np.float32)
    rng = np.random.default_rng(2)
    g = gaussian_filter(rng.standard_normal((H, W)), (0.7, 30))
    g2 = gaussian_filter(rng.standard_normal((H, W)), 25)
    base = np.array([172, 128, 62], np.float32) * (1 + 0.10 * g / g.std() + 0.10 * g2 / g2.std())[..., None]
    a[..., :3], a[..., 3] = base, 255
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    d = ImageDraw.Draw(im)
    ink = (40, 26, 14, 235)
    f = ImageFont.truetype(SERIFB, 26)
    for k in range(cm + 1):
        x = k * px
        d.line([(x, 0), (x, 26 if k % 5 == 0 else 14)], fill=ink, width=3 if k % 5 == 0 else 2)
        if k % 5 == 0 and 0 < k < cm:
            d.text((x, 44), str(k if k != 135 else 134), font=f, fill=ink, anchor="mm")       # 135 is missing, nobody has noticed
    d.rectangle([0, 0, W - 1, H - 1], outline=(70, 46, 22, 255), width=3)
    im.save(path)


def label(path, lines, w=150, h=80, paper=(206, 190, 154), ink=(44, 34, 30), size=16, seed=1, stamp=None, hole=False, border=True):
    s = Sheet(w, h, 3.0, paper=paper, ink=ink, seed=seed, wobble=0.5)
    if border:
        s.line([(5, 5), (w - 5, 5), (w - 5, h - 5), (5, h - 5)], 0.8, 200, close=True)
    y = 10
    for i, t in enumerate(lines):
        sz = size if i == 0 else size * 0.72
        s.text(12, y, t, sz)
        y += sz * 1.28
    if hole:
        s.circle(w / 2, 9, 3, 1.4, 255)
    s.save(path, folds=(0, 0), age=1.2, stains=1)


def silhouette(path, kind):
    """Cut-paper portrait in an oval, black on cream: an ancestor, a cat, a coffee pot."""
    S = Sheet(120, 160, 3.0, paper=(222, 206, 172), ink=(26, 22, 22), seed=len(kind))
    s, d = S.s, S.d
    P = lambda pts: [(x * s, y * s) for x, y in pts]
    if kind == "tante":
        d.polygon(P([(34, 140), (38, 116), (52, 106), (54, 96), (44, 94), (42, 88), (39, 86), (41, 82), (38, 79), (41, 76), (36, 70), (41, 62), (40, 50), (50, 38), (64, 34),
                     (72, 24), (84, 28), (84, 38), (80, 44), (84, 56), (82, 72), (76, 84), (74, 98), (84, 108), (92, 122), (94, 140)]), fill=255)
        d.ellipse(P([(66, 14), (86, 34)])[0] + P([(66, 14), (86, 34)])[1], fill=255)
        S.gear(100, 34, 0.1, 6, 0.1)
    elif kind == "katze":
        d.polygon(P([(40, 140), (36, 112), (44, 92), (54, 80), (46, 70), (44, 56), (42, 38), (53, 48), (66, 47), (76, 36), (76, 56), (73, 70), (68, 80), (78, 94), (84, 116), (84, 140)]), fill=255)
        S.curve(lambda t: (82 + 16 * math.sin(3 * t), 138 - 44 * t), width=5, a=255)
        for k in (-3, 0, 3):
            S.line([(44, 64 + k * 0.6), (26, 62 + k * 1.8)], 0.5, 200)
    else:
        d.polygon(P([(38, 130), (44, 66), (50, 58), (76, 58), (82, 66), (88, 130)]), fill=255)
        d.polygon(P([(48, 56), (56, 44), (70, 44), (78, 56)]), fill=255)
        d.ellipse([58 * s, 33 * s, 68 * s, 43 * s], fill=255)
        d.polygon(P([(42, 100), (24, 72), (18, 66), (28, 64), (44, 84)]), fill=255)
        S.curve(lambda t: (83 + 24 * math.sin(math.pi * t), 74 + 42 * t), width=5, a=255)
    soft = np.asarray(S.mask.filter(ImageFilter.GaussianBlur(1.6 * s)), np.float32)              # scissors do not cut corners
    S.mask = Image.fromarray(np.clip((soft - 118) * 8 + 128, 0, 255).astype(np.uint8))
    S.save(path, folds=(0, 0), age=1.1)
    im = Image.open(path).convert("RGB")
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).ellipse([im.width * 0.09, im.height * 0.07, im.width * 0.91, im.height * 0.95], fill=255)
    bg = Image.new("RGB", im.size, (70, 40, 34))
    bg.paste(im, (0, 0), m.filter(ImageFilter.GaussianBlur(1)))
    bg.save(path, quality=93)


def wing():
    """Plan of the flying machine, pencil on yellowed paper."""
    s = Sheet(297, 210, 2.4, paper=(204, 186, 150), ink=(56, 48, 44), seed=21, wobble=0.8)
    s.text(14, 10, "Flügel, zum Umschnallen", 14)
    s.line([(14, 28), (170, 27)], 0.7)
    for sg in (-1, 1):
        cx = 148
        s.line([(cx + sg * 8, 74), (cx + sg * 62, 48), (cx + sg * 128, 66)], 1.4)
        for k, (x, y) in enumerate(((126, 66), (112, 108), (88, 126), (60, 134), (30, 130))):
            s.line([(cx + sg * 62, 48), (cx + sg * x, y)], 0.8)
        pts = [(128, 66), (116, 84), (112, 108), (98, 112), (88, 126), (74, 124), (60, 134), (46, 126), (30, 130), (8, 112)]
        s.line([(cx + sg * a, b) for a, b in pts], 0.8)
    s.circle(148, 62, 7, 0.9)
    s.line([(148, 69), (148, 116), (140, 146)], 1.0)
    s.line([(148, 116), (156, 146)], 1.0)
    s.dim((20, 66), (276, 66), "3,40 m", 112, 8)
    s.text(20, 150, "Probeflug: Schuppendach", 10)
    s.text(20, 163, "Dauer: 1,5 s", 10)
    s.text(20, 176, "Landung: Komposthaufen (gut)", 10)
    s.text(196, 176, "2. Flügel fehlt noch", 9, angle=4)
    s.save(OUT / "fluegel.jpg", folds=(2, 1), age=1.2, stains=1)


def pattern():
    """Sewing pattern: nested outlines in tissue-paper colours."""
    s = Sheet(420, 297, 2.0, paper=(212, 196, 160), ink=(70, 56, 48), seed=31, wobble=0.6)
    for k in range(4):
        o = k * 4
        s.line([(40 - o, 250 + o), (40 - o, 120), (70, 62 - o), (112, 52 - o), (128, 90), (170 + o, 104), (176 + o, 250 + o)], 0.6, 200 - 20 * k, close=True)
        s.curve(lambda t, o=o: (230 - o + (150 + 2 * o) * t, 230 + o - (120 + o) * math.sin(math.pi * t) ** 0.8), width=0.6, a=200 - 20 * k)
        s.line([(230 - o, 230 + o), (380 + o, 230 + o)], 0.6, 200 - 20 * k)
    s.dash((108, 56), (108, 250), 0.5, 190)
    s.text(56, 170, "Vorderteil", 13)
    s.text(56, 188, "2 × zuschneiden", 9)
    s.text(272, 196, "Ärmel (3 ×!)", 13)
    s.text(214, 40, "Ballonhülle, Gr. 38", 17)
    s.text(214, 62, "Nahtzugabe großzügig", 10)
    s.save(OUT / "schnitt.jpg", folds=(3, 2), age=1.2)


def ticking(path, n=512, seed=4):
    """Mattress ticking: blue-grey stripes on yellowed linen, tileable, 24 cm per tile."""
    rng = np.random.default_rng(seed)
    y = np.arange(n) / n
    a = np.ones((n, n, 3), np.float32) * (196, 180, 146)
    for k in range(6):
        for off, w in ((0.0, 0.020), (0.032, 0.005), (-0.032, 0.005)):
            m = np.abs((y - (k + 0.5) / 6 - off + 0.5) % 1 - 0.5) < w / 2 * 1.6
            a[m] = (92, 100, 112)
    weave = (np.indices((n, n)).sum(0) % 4 < 2) * 9.0
    a = a + weave[..., None] - 5 + rng.normal(0, 5, (n, n, 1))
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=92)


def make():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = {
        "globus.jpg": lambda p: worldmap(p), "weltkarte.jpg": lambda p: worldmap(p, flat=True, sea=(142, 158, 146), seed=5),
        "globus_alt.jpg": lambda p: worldmap(p, w=1024, sea=(150, 128, 84), ink=(48, 32, 20), seed=8),
        "staub.png": dust, "teppich.jpg": rug, "massband.png": ruler, "drell.jpg": ticking,
        "tante.jpg": lambda p: silhouette(p, "tante"), "katze.jpg": lambda p: silhouette(p, "katze"), "kanne.jpg": lambda p: silhouette(p, "kanne"),
        "fluegel.jpg": lambda p: wing(), "schnitt.jpg": lambda p: pattern(),
        "e_nr8.jpg": lambda p: label(p, ["Nr. 8", "Nicht anheben!", "(schläft)"], 140, 90, hole=True, size=22),
        "e_zweck.jpg": lambda p: label(p, ["Dinge ohne Zweck"], 160, 42, size=17, seed=2),
        "e_ding.jpg": lambda p: label(p, ["Zwecke ohne Ding"], 160, 42, size=17, seed=3),
        "e_leer.jpg": lambda p: label(p, ["LEER", "(fast)"], 110, 66, size=22, seed=4),
        "e_kabel.jpg": lambda p: label(p, ["Kabel, 1/3", "2 und 3: verlegt"], 150, 62, size=18, seed=5),
        "e_xmas.jpg": lambda p: label(p, ["Weihnachten", "und Vulkan"], 150, 66, size=20, seed=6),
        "e_uhr.jpg": lambda p: label(p, ["Alle Uhren gehen.", "Keine geht richtig.", "Bitte nicht streiten."], 170, 84, size=17, seed=7),
        "e_maus.jpg": lambda p: label(p, ["Außer Betrieb.", "Maus im Urlaub."], 130, 58, size=15, seed=8, paper=(224, 216, 196)),
        "e_koffer.jpg": lambda p: label(p, ["Ersatzkoffer", "Der richtige ist mit."], 150, 60, size=17, seed=9, hole=True),
        "e_briefe.jpg": lambda p: label(p, ["Mahnungen", "(gesammelte Werke)"], 150, 62, size=18, seed=10),
        "e_paar.jpg": lambda p: label(p, ["Flügel, 1 Paar", "(einer)"], 140, 60, size=18, seed=11),
        "e_faden.jpg": lambda p: label(p, ["roter Faden", "nicht verlieren"], 130, 58, size=17, seed=12),
    }
    src = pathlib.Path(__file__).stat().st_mtime
    for n, f in jobs.items():
        p = OUT / n
        if not p.exists() or p.stat().st_mtime < src:
            f(p)
    return OUT


if __name__ == "__main__":
    print(make())
