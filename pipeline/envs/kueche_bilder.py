"""Draws tiles, jar labels, notes, the blackboard and book spines of the kitchen into pipeline/work/envs/kueche/bilder/."""
import math
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib.env_draw import HAND, Sheet

OUT = pathlib.Path(__file__).resolve().parents[1] / "work" / "envs" / "kueche" / "bilder"
SERIF = "/System/Library/Fonts/Supplemental/Times New Roman.ttf"
SERIFB = "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf"
SERIFI = "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf"

TILE = 0.13                       # edge length of a wall tile in metres
BLUE = (38, 62, 118)


# ------------------------------------------------------------------ painted tiles

class Tile:
    """Blue brush painting on one tile, unit square 0…100, drawn at 4×."""

    def __init__(self, px, seed):
        self.n, self.k = px, px * 4 / 100
        self.im = Image.new("L", (px * 4, px * 4), 0)
        self.d = ImageDraw.Draw(self.im)
        self.r = random.Random(seed)

    def line(self, pts, w=2.2, a=230):
        self.d.line([(x * self.k + self.r.uniform(-1, 1), y * self.k + self.r.uniform(-1, 1)) for x, y in pts], fill=a, width=max(1, int(w * self.k)), joint="curve")

    def poly(self, pts, a=120):
        self.d.polygon([(x * self.k, y * self.k) for x, y in pts], fill=a)

    def arc(self, x, y, r, a0=0, a1=360, w=2.0, a=230, ry=None):
        n = 40
        self.line([(x + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), y + (ry or r) * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)], w, a)

    def disc(self, x, y, r, a=150):
        k = self.k
        self.d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=a)

    def corners(self):
        for sx, sy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            q = lambda x, y: (x if not sx else 100 - x, y if not sy else 100 - y)
            self.line([q(4, 15), q(10, 13), q(14, 10), q(15, 4)], 2.4, 200)
            self.line([q(4, 8), q(9, 9), q(8, 4)], 1.8, 200)
            self.disc(*q(17, 17), 2.2, 190)

    def ground(self, y=74):
        self.line([(22, y), (38, y + 1), (60, y - 1), (79, y + 1)], 1.8, 200)
        for x in range(26, 78, 9):
            self.line([(x, y + 4), (x + 6, y + 4)], 1.2, 120)


def motif(kind, px, seed):
    t = Tile(px, seed)
    t.corners()
    if kind == "muehle":
        t.poly([(42, 74), (45, 46), (55, 46), (58, 74)], 110)
        t.line([(42, 74), (45, 46), (55, 46), (58, 74)])
        t.poly([(44, 46), (50, 36), (56, 46)], 200)
        for a in (20, 110, 200, 290):
            x, y = 50 + 25 * math.cos(math.radians(a)), 44 + 25 * math.sin(math.radians(a))
            nx, ny = -math.sin(math.radians(a)) * 5, math.cos(math.radians(a)) * 5
            t.line([(50, 44), (x, y)], 1.8)
            t.poly([(50 + (x - 50) * 0.3, 44 + (y - 44) * 0.3), (x, y), (x + nx, y + ny), (50 + (x - 50) * 0.3 + nx, 44 + (y - 44) * 0.3 + ny)], 130)
        t.ground()
    elif kind == "schiff":
        t.poly([(24, 60), (76, 58), (68, 71), (32, 71)], 170)
        t.line([(24, 60), (76, 58), (68, 71), (32, 71), (24, 60)])
        t.line([(49, 60), (49, 25)], 2)
        t.poly([(51, 28), (70, 52), (51, 54)], 90)
        t.line([(51, 28), (70, 52), (51, 54), (51, 28)], 1.6)
        t.poly([(47, 32), (31, 53), (47, 54)], 60)
        t.line([(47, 32), (31, 53), (47, 54), (47, 32)], 1.6)
        for x in (18, 36, 54, 70):
            t.arc(x + 5, 77, 6, 200, 340, 1.6, 180)
    elif kind == "zahnrad":
        for r, a in ((23, 230), (15, 190), (4, 230)):
            t.arc(50, 50, r, w=2.2, a=a)
        for i in range(12):
            w = i / 12 * 2 * math.pi
            t.poly([(50 + r * math.cos(w + o), 50 + r * math.sin(w + o)) for r, o in ((23, -0.13), (29, -0.09), (29, 0.09), (23, 0.13))], 200)
        for i in range(5):
            w = i / 5 * 2 * math.pi + 0.3
            t.line([(50 + 4 * math.cos(w), 50 + 4 * math.sin(w)), (50 + 15 * math.cos(w), 50 + 15 * math.sin(w))], 2)
    elif kind == "vogel":
        t.poly([(34, 52), (44, 42), (58, 44), (66, 54), (56, 62), (42, 60)], 130)
        t.arc(50, 52, 16, 0, 360, 1.8, 210, ry=10)
        t.disc(36, 45, 6, 170)
        t.line([(30, 45), (24, 47), (31, 48)], 1.6)
        t.line([(64, 50), (80, 42), (78, 50), (66, 56)], 2)
        t.line([(46, 62), (45, 72)], 1.5)
        t.line([(53, 62), (54, 72)], 1.5)
        t.line([(28, 74), (74, 72)], 2.2)
        t.line([(60, 73), (70, 66)], 1.6)
    elif kind == "blume":
        t.line([(50, 78), (49, 60), (50, 48)], 2)
        for k in range(8):
            w = k / 8 * 2 * math.pi
            t.disc(50 + 11 * math.cos(w), 38 + 11 * math.sin(w), 5.4, 140)
            t.arc(50 + 11 * math.cos(w), 38 + 11 * math.sin(w), 5.4, w=1.2, a=210)
        t.disc(50, 38, 5.5, 230)
        for s in (-1, 1):
            t.poly([(50, 68), (50 + s * 12, 58), (50 + s * 20, 60), (50 + s * 10, 68)], 130)
    elif kind == "kanne":
        t.poly([(36, 72), (39, 46), (61, 46), (64, 72)], 120)
        t.line([(36, 72), (39, 46), (61, 46), (64, 72), (36, 72)])
        t.poly([(41, 45), (46, 38), (54, 38), (59, 45)], 170)
        t.disc(50, 35, 3, 220)
        t.line([(38, 62), (26, 50), (23, 44)], 3)
        t.arc(66, 58, 9, -70, 100, 2.4)
        for x in (24, 29):
            t.line([(x, 38), (x + 3, 33), (x, 28), (x + 3, 23)], 1.3, 150)
    elif kind == "rakete":                                   # one of them does not belong to the set
        t.poly([(43, 66), (42, 44), (50, 24), (58, 44), (57, 66)], 110)
        t.line([(43, 66), (42, 44), (50, 24), (58, 44), (57, 66), (43, 66)])
        t.arc(50, 45, 4.5)
        t.line([(43, 56), (34, 68), (43, 65)], 2)
        t.line([(57, 56), (66, 68), (57, 65)], 2)
        for x in (45, 50, 55):
            t.line([(x, 69), (x + 1.5, 74), (x - 1, 79)], 1.8, 170)
    return np.asarray(t.im.resize((px, px), Image.LANCZOS), np.float32) / 255


def tile_wall(path, cols, rows, special, px=88, seed=1):
    """
    Glazed tiles, cols × rows, each TILE wide: RGB = colour, alpha = 1 (grout is darker). special = {(col, row): (motif, turn)},
    row 0 = bottom. Writes …_farbe.png and …_hoehe.png (glaze height for bump and roughness).
    """
    rng = np.random.default_rng(seed)
    W, H = cols * px, rows * px
    col = np.zeros((H, W, 3), np.float32)
    hgt = np.zeros((H, W), np.float32)
    yy, xx = np.mgrid[0:px, 0:px] / (px - 1)
    e = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)) * px
    g = lambda s, n=1.0: (lambda a: a / a.std() * n)(gaussian_filter(rng.standard_normal((px, px)), s))
    for j in range(rows):
        for i in range(cols):
            base = np.array([222, 220, 208], np.float32) * (1 + rng.normal(0, 0.022)) + rng.normal(0, 0.9, 3)
            y0, x0 = (rows - 1 - j) * px, i * px
            t = np.ones((px, px, 3), np.float32) * base
            t *= (1 + 0.012 * g(8) - 0.05 * np.exp(-e / (px * 0.03)))[..., None]
            if (i, j) in special:
                kind, turn = special[(i, j)]
                m = np.rot90(motif(kind, px, seed + i * 31 + j), turn)
                m = gaussian_filter(m, 0.5) * (0.85 + 0.10 * g(3))
                ink = np.array(BLUE, np.float32)
                k = np.clip(m, 0, 1)[..., None] * 0.92
                t = t * (1 - k) + ink * k
            if rng.random() < 0.10:                          # crazed glaze
                c = np.abs(gaussian_filter(rng.standard_normal((px, px)), 5))
                t *= (1 - 0.13 * np.exp(-(c / c.std() / 0.045) ** 2))[..., None]
            joint = np.clip((e - px * 0.011) / (px * 0.010), 0, 1)[..., None]
            grout = np.array([168, 158, 138], np.float32) * (1 + 0.06 * g(1.5))[..., None]
            if rng.random() < 0.035:                         # chipped corner
                cx, cy = rng.integers(0, 2, 2)
                d = np.hypot(xx - cx, yy - cy) * px + 2.0 * g(2)
                chip = np.clip((px * 0.13 - d) / 2, 0, 1)[..., None]
                t = t * (1 - chip) + np.array([176, 136, 106]) * chip
            col[y0:y0 + px, x0:x0 + px] = t * joint + grout * (1 - joint)
            hgt[y0:y0 + px, x0:x0 + px] = np.clip((e - px * 0.008) / (px * 0.045), 0, 1) ** 0.6 * (0.94 + 0.06 * rng.random()) + 0.012 * g(9)
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(str(path) + "_farbe.png", compress_level=2)
    Image.fromarray((np.clip(hgt, 0, 1) * 255).astype(np.uint8)).save(str(path) + "_hoehe.png", compress_level=2)


# ------------------------------------------------------------------------ paper

def jar_label(path, text, sub="", paper=(232, 224, 200), ink=(40, 34, 40), seed=1):
    w, h = 300, 190
    im = Image.new("RGB", (w * 2, h * 2), paper)
    d = ImageDraw.Draw(im)
    for m, t in ((10, 5), (20, 2)):
        d.rounded_rectangle([m, m, w * 2 - m, h * 2 - m], 26, outline=ink, width=t)
    s = 110
    while ImageFont.truetype(HAND, s).getlength(text) > w * 2 - 80:
        s -= 4
    d.text((w, h * (0.92 if not sub else 0.78)), text, font=ImageFont.truetype(HAND, s), fill=ink, anchor="mm")
    if sub:
        d.text((w, h * 1.42), sub, font=ImageFont.truetype(HAND, 52), fill=ink, anchor="mm")
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32)
    rng = np.random.default_rng(seed)
    g = gaussian_filter(rng.standard_normal((h, w)), 18)
    a *= (1 + 0.07 * g / g.std())[..., None]
    yy, xx = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(xx, w - xx), np.minimum(yy, h - yy))
    a *= (1 - 0.22 * np.exp(-e / 10))[..., None]
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=93)


def blackboard(path):
    w, h = 900, 1300
    rng = np.random.default_rng(3)
    g = lambda s: (lambda a: a / a.std())(gaussian_filter(rng.standard_normal((h, w)), s))
    a = np.ones((h, w, 3), np.float32) * np.array([38, 44, 42], np.float32)
    a *= (1 + 0.05 * g(1) + 0.10 * g((8, 90)) + 0.10 * g(70))[..., None]
    a += np.clip(g((14, 60)) - 0.3, 0, 3)[..., None] * 7
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    f = lambda s: ImageFont.truetype(HAND, s)
    d.text((w / 2, 92), "Speiseplan", font=f(104), fill=240, anchor="mm")
    d.line([(150, 158), (750, 150)], fill=220, width=7)
    rows = (("Mo", "Suppe"), ("Di", "Suppe"), ("Mi", "Suppe von Di"), ("Do", "Experiment"), ("Fr", "Lüften"), ("Sa", "Suppe"), ("So", "Kuchen (!)"))
    for i, (x, t) in enumerate(rows):
        y = 215 + i * 106
        d.text((90, y), x, font=f(76), fill=225)
        d.text((255, y), t, font=f(76), fill=225)
        if i == 3:
            d.line([(245, y + 52), (650, y + 44)], fill=230, width=8)
            d.text((470, y + 62), "nie wieder", font=f(46), fill=190)
    d.line([(80, 980), (820, 972)], fill=170, width=5)
    d.text((90, 1000), "Toaster NICHT", font=f(74), fill=235)
    d.text((90, 1085), "reizen.", font=f(74), fill=235)
    d.ellipse([600, 1035, 760, 1195], outline=210, width=7)                 # an egg, or an idea
    d.line([(560, 1210), (800, 1204)], fill=200, width=6)
    d.arc([570, 1090, 790, 1290], 180, 360, fill=200, width=6)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(1.0)), np.float32) / 255
    m = np.clip(m * (0.78 + 0.22 * g(0.9)) * (0.92 + 0.10 * g(12)), 0, 1)[..., None]
    a = a * (1 - m) + np.array([226, 222, 208]) * m
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=93)


def egg_machine():
    s = Sheet(297, 210, 2.4, paper=(214, 204, 176), ink=(48, 46, 66), seed=41, wobble=0.7)
    s.text(14, 10, "Eieruhr, die das Ei selbst holt", 14)
    s.line([(14, 28), (206, 27)], 0.7)
    s.line([(22, 150), (270, 150)], 0.9)
    s.circle(52, 92, 24, 0.9)
    for k in range(12):
        a = k / 12 * 2 * math.pi
        s.line([(52 + 20 * math.cos(a), 92 + 20 * math.sin(a)), (52 + 23 * math.cos(a), 92 + 23 * math.sin(a))], 0.6)
    s.line([(52, 92), (52, 76)], 0.9)
    s.line([(52, 92), (63, 98)], 0.9)
    s.gear(96, 112, 16, 14)
    s.gear(122, 100, 11, 10, spokes=4)
    s.line([(122, 100), (176, 62)], 1.3)
    s.line([(176, 62), (190, 76), (186, 84)], 1.1)
    s.curve(lambda t: (188 + 8 * math.cos(6.283 * t), 96 + 11 * math.sin(6.283 * t)), width=0.9)
    s.line([(214, 118), (262, 118), (256, 148), (220, 148)], 1.0, close=True)
    s.curve(lambda t: (222 + 34 * t, 112 - 3 * math.sin(t * 18)), width=0.6, a=180)
    s.text(206, 124, " Wasser", 9)
    s.text(20, 162, "Stand: holt das Ei. Findet den Topf nicht.", 10)
    s.text(20, 176, "(Teppich gereinigt)", 10)
    s.save(OUT / "eieruhr.jpg", folds=(1, 1), age=1.0, stains=2)


def recipe():
    s = Sheet(148, 210, 2.8, paper=(228, 218, 190), ink=(44, 40, 60), seed=43, wobble=0.6)
    s.text(12, 10, "Zitronenkuchen", 16)
    s.line([(12, 29), (112, 28)], 0.7)
    for i, t in enumerate(("250 g Butter", "250 g Zucker", "4 Eier (Handbetrieb)", "250 g Mehl", "3 Zitronen", "1 Prise Schießpulver", "   Backpulver!!", "", "50 min bei Mittelhitze.", "Ofen NICHT ansprechen.")):
        y = 38 + i * 15
        s.text(14, y, t, 11)
        if i == 5:
            s.line([(12, y + 8), (112, y + 6)], 1.0)
    s.save(OUT / "rezept.jpg", folds=(1, 1), age=1.2, stains=3)


def note(path, lines, w=130, h=90, seed=1, paper=(236, 228, 206), ink=(38, 44, 86), size=14):
    s = Sheet(w, h, 3.0, paper=paper, ink=ink, seed=seed, wobble=0.5)
    y = 10
    for i, t in enumerate(lines):
        s.text(11, y, t, size)
        y += size * 1.3
    s.save(path, folds=(0, 1), age=0.9, stains=1)


def calendar():
    im = Image.new("RGB", (520, 700), (232, 226, 208))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 520, 90], fill=(140, 34, 28))
    d.text((260, 46), "MAI", font=ImageFont.truetype(SERIFB, 66), fill=(236, 226, 204), anchor="mm")
    d.text((260, 350), "31", font=ImageFont.truetype(SERIFB, 330), fill=(34, 30, 30), anchor="mm")
    d.text((260, 560), "Abreise. (Diesmal wirklich.)", font=ImageFont.truetype(HAND, 34), fill=(40, 46, 96), anchor="mm")
    d.text((260, 630), "Sonnenaufgang: zu früh", font=ImageFont.truetype(SERIFI, 28), fill=(70, 62, 58), anchor="mm")
    im.save(OUT / "kalender.jpg", quality=93)


def enamel_sign(path, text, w=760, h=230, bg=(24, 44, 92), fg=(230, 228, 216)):
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([14, 14, w - 14, h - 14], 18, outline=fg, width=7)
    s = 120
    fnt = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
    while ImageFont.truetype(fnt, s).getlength(text) > w - 90:
        s -= 3
    d.text((w / 2, h / 2), text, font=ImageFont.truetype(fnt, s), fill=fg, anchor="mm")
    a = np.asarray(im, np.float32)
    rng = np.random.default_rng(len(text))
    n = gaussian_filter(rng.standard_normal((h, w)), 7)
    n /= n.std()
    yy, xx = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(xx, w - xx), np.minimum(yy, h - yy))
    for x, y in ((40, 40), (w - 40, 40), (40, h - 40), (w - 40, h - 40)):
        e = np.minimum(e, np.hypot(xx - x, yy - y) + 2)
    rust = np.clip((9 + 7 * n - e) / 4, 0, 1)[..., None]
    a = a * (1 - rust) + np.array([74, 40, 24]) * rust
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=93)


SPICES = [("Zimt", ""), ("Kümmel", ""), ("Nelken", ""), ("Pfeffer", ""), ("Salz", ""), ("Auch Salz", ""), ("Nicht Salz", "!"), ("Paprika", "laut"), ("Muskat", ""), ("Lorbeer", ""), ("Anis", ""),
          ("Schwefel", "falsches Regal"), ("Natron", ""), ("Vanille", ""), ("Senfkorn", ""), ("Eisenfeilsp.", "nicht streuen")]
STORES = [("Mehl", "Typ 405"), ("Zucker", ""), ("Grieß", ""), ("Linsen", ""), ("Erbsen", "gezählt: 811"), ("Reis", ""), ("Knöpfe", ""), ("Kaffee", "Notvorrat"), ("Nudeln", ""), ("Bohnen", "")]


def slug(t):
    return "".join(c if c.isalnum() else "_" for c in t.lower().replace("ü", "ue").replace("ö", "oe").replace("ß", "ss").replace("ä", "ae"))


def check_cloth(path, ink, cells=8, n=768, seed=1):
    """Kitchen check: two yarn colours, half tones where they cross, visible twill. Tileable, `cells` pairs per tile."""
    rng = np.random.default_rng(seed)
    q = np.arange(n) // (n // (cells * 2)) % 2
    tw = (np.indices((n, n)).sum(0) % 6 < 3)
    f = np.where(tw, q[None, :], q[:, None]).astype(np.float32)
    f = f * 0.62 + (q[None, :] + q[:, None]) * 0.19
    a = np.array((226, 220, 204), np.float32) * (1 - f[..., None]) + np.array(ink, np.float32) * f[..., None]
    a *= 1 + (np.where(tw, 0.03, -0.03) + rng.normal(0, 0.02, (n, n)))[..., None]
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=92)


def make():
    OUT.mkdir(parents=True, exist_ok=True)
    src = pathlib.Path(__file__).stat().st_mtime
    rng = random.Random(8)
    kinds = ["muehle", "schiff", "blume", "vogel", "kanne", "zahnrad"]

    def specials(cols, rows, step, extra):
        q = {}
        for j in range(rows):
            for i in range(cols):
                if (i * 2 + j * 5) % step == 0 and rng.random() < 0.9:
                    q[(i, j)] = (kinds[(i * 7 + j * 3) % len(kinds)], 0)
        q.update(extra)
        return q
    jobs = {}
    walls = {"fliesen_h": (50, 14, 9, {(27, 9): ("rakete", 0), (15, 8): ("vogel", 2)}), "fliesen_s": (24, 14, 9, {(9, 9): ("schiff", 1)})}
    for n, (c, w, st, ex) in walls.items():
        jobs[f"{n}_farbe.png"] = lambda p, n=n, c=c, w=w, st=st, ex=ex: tile_wall(OUT / n, c, w, specials(c, w, st, ex), seed=len(n) + c)
    for i, (t, s) in enumerate(SPICES + STORES):
        jobs[f"g_{slug(t)}.jpg"] = lambda p, t=t, s=s, i=i: jar_label(p, t, s, seed=i)
    jobs["tafel.jpg"] = blackboard
    jobs["karo_rot.jpg"] = lambda p: check_cloth(p, (158, 34, 30))
    jobs["karo_blau.jpg"] = lambda p: check_cloth(p, (52, 86, 132), 6, seed=2)
    jobs["eieruhr.jpg"] = lambda p: egg_machine()
    jobs["rezept.jpg"] = lambda p: recipe()
    jobs["kalender.jpg"] = lambda p: calendar()
    jobs["z_keks.jpg"] = lambda p: note(p, ["Die Kekse sind", "abgezählt.", "(17)"], seed=2)
    jobs["z_ruehren.jpg"] = lambda p: note(p, ["Rührwerk Nr. 11:", "rührt.", "Hört nicht auf.", "Feder abwarten."], 130, 100, seed=3)
    jobs["z_giessen.jpg"] = lambda p: note(p, ["Kräuter gießen!", "Kaktus: reden", "genügt."], 120, 84, seed=5)
    jobs["s_kueche.jpg"] = lambda p: enamel_sign(p, "LABOR 2")
    jobs["s_heiss.jpg"] = lambda p: enamel_sign(p, "HEISS (MEISTENS)", 760, 170, (222, 218, 204), (140, 30, 24))
    for n, f in jobs.items():
        p = OUT / n
        if not p.exists() or p.stat().st_mtime < src:
            f(p)
    return OUT


if __name__ == "__main__":
    print(make())
