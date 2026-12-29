"""
Pictures on the walls, edition 'plus': python pipeline/illustrationen/wand.py [ids …]

The drawings come from the image model (zeichnen.py, cached); paper, blueprint, chalkboard and every single letter are made here.
Same aspect ratio and theme as the pictures of the room files, whose material carries extras.bild = id (docs/VARIANTEN.md).
Writes public/illustrationen/plus/wand/<id>.webp and a contact sheet .shots/illustrationen/wand.jpg.
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_dilation, gaussian_filter, label, map_coordinates, minimum_filter, zoom

from ausgeben import OUT, ROOT, level_paper, lift, load, paper, save, to_image
from zeichnen import wand

FONTS = ROOT / "src" / "ui" / "fonts"
HAND, TITLE = FONTS / "la-belle-aurore.woff2", FONTS / "federo.woff2"
SANS, ITAL, BOLD = (FONTS / f"alegreya-sans-{w}.woff2" for w in ("500", "400i", "700"))
BLUE_LINE, INK, RED = (212, 226, 236), (34, 40, 66), (168, 44, 34)


def font(f, size):
    return ImageFont.truetype(str(f), round(size))


def noise(h, w, cell, seed):
    r = np.random.default_rng(seed)
    n = r.normal(size=(h // cell + 4, w // cell + 4))
    return zoom(n, ((h + cell) / (n.shape[0] - 2), (w + cell) / (n.shape[1] - 2)), order=3)[:h, :w].astype(np.float32)


def folds(a, xs, ys, seed, light):
    """Creases of a sheet that was folded for years: a thin bright line with a soft shadow beside it."""
    h, w = a.shape[:2]
    r = np.random.default_rng(seed)
    f = np.ones((h, w), np.float32)
    for k, (v, n) in enumerate([(x * w, w) for x in xs] + [(y * h, h) for y in ys]):
        vert = k < len(xs)
        m = h if vert else w
        way = v + np.interp(np.arange(m), np.linspace(0, m, 9), r.normal(0, 1.1, 9))
        d = (np.arange(n)[None] - way[:, None]) if vert else (np.arange(n)[None] - way[:, None]).T
        g = 1 + light * np.exp(-(d / 1.3) ** 2) * (0.7 + 0.3 * noise(h, w, 24, seed + k)) - 0.05 * np.exp(-((d - 9) / 11) ** 2) + 0.03 * np.exp(-((d + 9) / 11) ** 2)
        f *= g
    return np.clip(a * f[..., None], 0, 1)


def blue(w, h, seed, tone=(38, 70, 104)):
    a = np.ones((h, w, 3), np.float32) * np.asarray(tone, np.float32) / 255
    v = 0.10 * noise(h, w, 300, seed) + 0.045 * noise(h, w, 70, seed + 1) + 0.03 * noise(h, w, 8, seed + 2) + 0.05 * gaussian_filter(np.random.default_rng(seed).normal(size=(h, w)), 0.8)
    y, x = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / (0.03 * w)
    v += 0.30 * np.exp(-e * 1.6) * (0.7 + 0.3 * noise(h, w, 40, seed + 3))      # bleached along the edges
    return np.clip(a * (1 + v[..., None] * np.array([1.2, 1.0, 0.8])), 0, 1).astype(np.float32)


class Sheet:
    """Base (paper) + drawings + lettering. Lettering keeps the drawing underneath at a distance, so that nothing crosses it."""

    def __init__(self, base, light=False, ink=INK):
        self.base, self.light, self.ink = base, light, BLUE_LINE if light else ink
        self.h, self.w = base.shape[:2]
        self.draw = np.ones((self.h, self.w, 3), np.float32)
        self.ink_layers, self.halo = {}, Image.new("L", (self.w * 2, self.h * 2), 0)
        self.seed = 1

    # -- drawings
    def picture(self, src, width, x, y, clean=None, fade=26):
        """Puts a drawing `width` px wide with its upper left corner at x, y; returns the map from its percentages to the sheet."""
        a = level_paper(load(wand(src))) if isinstance(src, str) else src
        if clean:
            a = clean(a)
        hh = round(width * a.shape[0] / a.shape[1])
        im = np.asarray(to_image(a).resize((round(width), hh), Image.LANCZOS)).astype(np.float32) / 255
        im = 1 - np.clip((1 - im) - 0.022, 0, 1) / 0.978
        X, Y = np.arange(im.shape[1]), np.arange(hh)
        f = np.minimum.outer(np.clip(np.minimum(Y, hh - 1 - Y) / fade, 0, 1), np.clip(np.minimum(X, im.shape[1] - 1 - X) / fade, 0, 1))[..., None]
        im = 1 - (1 - im) * f
        x, y = round(x), round(y)
        x0, y0, x1, y1 = max(0, x), max(0, y), min(self.w, x + im.shape[1]), min(self.h, y + hh)
        self.draw[y0:y1, x0:x1] *= im[y0 - y:y1 - y, x0 - x:x1 - x]
        return lambda px, py: (x + px / 100 * width, y + py / 100 * hh)

    # -- lettering
    def layer(self, color):
        c = color or self.ink
        if c not in self.ink_layers:
            self.ink_layers[c] = Image.new("L", (self.w * 2, self.h * 2), 0)
        return self.ink_layers[c]

    def text(self, x, y, t, size, f=HAND, anchor="ls", color=None, angle=0.0, gap=1.0, halo=9, track=0.0):
        """Several lines with \\n. x, y = anchor point of the first line on the sheet."""
        fo, lay = font(f, size * 2), self.layer(color)
        for i, line in enumerate(t.split("\n")):
            box = fo.getbbox(line, anchor=anchor)
            wide = 0.10 * size * 2 if f in (ITAL, SANS, BOLD) else 0             # the sans has very narrow word spaces
            extra = round(track * size * 2) * (len(line) - 1) + round(wide * line.count(" "))
            pw, ph = box[2] - box[0] + extra + 80, box[3] - box[1] + 80
            p = Image.new("L", (pw, ph), 0)
            d = ImageDraw.Draw(p)
            if extra:
                px = 40 - fo.getbbox(line, anchor="ls")[0]
                for part in line if track else [w for word in line.split(" ") for w in (word, " ")][:-1]:
                    d.text((px, 40 - box[1]), part, font=fo, fill=255, anchor=f"l{anchor[1]}")
                    px += fo.getlength(part) + track * size * 2 + (wide if part == " " else 0)
            else:
                d.text((40 - box[0], 40 - box[1]), line, font=fo, fill=255, anchor=anchor)
            # Offset of the anchor point inside the patch, turned with it.
            ax, ay = 40 - box[0] + (extra / 2 if anchor[0] == "m" else extra if anchor[0] == "r" else 0), 40 - box[1]
            r = math.radians(angle)
            if angle:
                q = p.rotate(angle, Image.BICUBIC, expand=True)
                dx, dy = ax - pw / 2, ay - ph / 2
                ax, ay = q.width / 2 + dx * math.cos(r) + dy * math.sin(r), q.height / 2 - dx * math.sin(r) + dy * math.cos(r)
                p = q
            lx, ly = x * 2 + math.sin(r) * i * size * 2 * gap, y * 2 + math.cos(r) * i * size * 2 * gap
            pos = (round(lx - ax), round(ly - ay))
            lay.paste(255, pos, p)
            if halo:
                g = p.point(lambda v: 255 if v > 60 else 0)
                self.halo.paste(255, pos, g)

    def path(self, pts, width=2.2, color=None):
        self.layer(color)
        ImageDraw.Draw(self.layer(color)).line([(a * 2, b * 2) for a, b in pts], fill=255, width=max(1, round(width * 2)), joint="curve")

    def leader(self, a, b, bend=0.12, end="dot", width=1.9, color=None):
        """Bowed line from the word (a) to the thing (b)."""
        dx, dy = b[0] - a[0], b[1] - a[1]
        c = ((a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend)
        pts = [((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]) for t in np.linspace(0, 1, 24)]
        self.path(pts, width, color)
        d = ImageDraw.Draw(self.layer(color))
        if end == "dot":
            d.ellipse([b[0] * 2 - 8, b[1] * 2 - 8, b[0] * 2 + 8, b[1] * 2 + 8], fill=255)
        elif end == "arrow":
            t = math.atan2(b[1] - pts[-4][1], b[0] - pts[-4][0])
            for s in (-0.42, 0.42):
                self.path([(b[0] - 17 * math.cos(t + s), b[1] - 17 * math.sin(t + s)), b], width, color)

    def rect(self, x0, y0, x1, y1, width=2.4, color=None):
        self.path([(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0), (x0 + 6, y0)], width, color)

    def dimension(self, a, b, t, size=38, at=0.5):
        """Dimension line with arrows at both ends, the figure standing on it."""
        r = math.atan2(b[1] - a[1], b[0] - a[0])
        self.path([a, b], 1.5)
        for p, s in ((a, 0), (b, math.pi)):
            for k in (-0.22, 0.22):
                self.path([p, (p[0] + 20 * math.cos(r + s + k), p[1] + 20 * math.sin(r + s + k))], 1.5)
        m = (a[0] + (b[0] - a[0]) * at + math.sin(r) * 9, a[1] + (b[1] - a[1]) * at - math.cos(r) * 9)
        self.text(*m, t, size, anchor="ms", angle=-math.degrees(r))

    def title_block(self, x0, y0, x1, y1, name, number, below, size=50):
        self.rect(x0, y0, x1, y1)
        self.path([(x0, (y0 + y1) / 2 + 4), (x1, (y0 + y1) / 2 + 4)], 1.8)
        nx = x1 - font(TITLE, size).getlength(number) - 46
        self.path([(nx, y0), (nx, (y0 + y1) / 2 + 4)], 1.8)
        self.text(x0 + 22, (y0 * 3 + y1) / 4 + 3, name, size, TITLE, "lm")
        self.text(nx + 23, (y0 * 3 + y1) / 4 + 3, number, size, TITLE, "lm")
        self.text(x0 + 22, (y0 + 3 * y1) / 4 + 7, below, size * 0.92, HAND, "lm")

    # -- printing
    def finish(self, wobble=1.0, grain=0.0, mottle=0.10):
        h, w = self.h, self.w
        halo = np.asarray(self.halo.resize((w, h), Image.BILINEAR)).astype(np.float32) / 255
        halo = np.clip(gaussian_filter(binary_dilation(halo > 0.2, iterations=7).astype(np.float32), 2.5), 0, 1)[..., None]
        ink = 1 - (1 - self.draw) * (1 - halo)
        out = self.base
        if self.light:
            cov = np.clip((1 - ink.min(-1)) * 1.12, 0, 1)
            out = self.expose(out, cov, self.ink, grain)
        else:
            out = out * ink
        y, x = np.mgrid[0:h, 0:w].astype(np.float32)
        dx, dy = noise(h, w, 26, 5) * wobble, noise(h, w, 26, 6) * wobble
        for c, lay in self.ink_layers.items():
            m = np.asarray(lay.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
            m = np.clip(map_coordinates(m, [y + dy, x + dx], order=1), 0, 1)
            m = m * (1 - mottle + mottle * np.clip(noise(h, w, 14, 7), -1, 1))
            out = self.expose(out, m, c, grain) if self.light else out * (1 - m[..., None] * (1 - np.asarray(c, np.float32) / 255 * 0.98))
        return to_image(out)

    def expose(self, a, cov, c, grain):
        if grain:
            g = noise(self.h, self.w, 3, 11) * 0.6 + np.random.default_rng(3).normal(size=cov.shape).astype(np.float32) * 0.5
            cov = np.clip(cov * (0.80 + grain * g), 0, 1) * (cov > 0.08)
            cov = gaussian_filter(cov, 0.6)
        return a * (1 - cov[..., None]) + np.asarray(c, np.float32) / 255 * cov[..., None]


def old_paper(w, h, seed, fx=(0.5,), fy=(0.5,), tone=(224, 208, 172)):
    return folds(paper(w, h, seed, tone), fx, fy, seed, 0.05)


def blueprint(w, h, seed, fx=(0.5,), fy=(0.5,), tone=(38, 70, 104), frame=26):
    s = Sheet(folds(blue(w, h, seed, tone), fx, fy, seed, 0.30), light=True)
    s.rect(frame, frame, w - frame, h - frame, 3)
    return s


def ring(s, x, y, r, seed=3, k=0.13):
    """Where the cup stood."""
    h, w = s.h, s.w
    yy, xx = np.mgrid[0:h, 0:w]
    d, t = np.hypot(xx - x, yy - y) + 1.6 * noise(h, w, 40, seed), np.arctan2(yy - y, xx - x)
    f = np.exp(-((d - r) / 3.2) ** 2) + 0.35 * np.exp(-((d - r + 9) / 9) ** 2) * (d < r)
    f *= 0.55 + 0.45 * np.sin(t * 1.0 + seed) + 0.12 * noise(h, w, 30, seed + 1)
    s.base = np.clip(s.base * (1 - k * np.clip(f, 0, 1.2)[..., None] * np.array([0.6, 1.0, 1.5])), 0, 1)


# ---------------------------------------------------------------- the pictures

def getriebe():
    s = blueprint(1700, 1202, 11)
    p = s.picture("getriebe", 1560, 40, -40)
    s.text(452, 655, "z = viele", 46)
    s.leader((560, 615), p(37.6, 53), -0.10)
    s.text(1385, 575, "Übersetzung:\ngenug", 46, gap=1.05)
    s.text(76, 500, "links herum!\n(das andere\nLinks)", 44, gap=1.05)
    s.leader((165, 450), p(13.5, 41), -0.10, "arrow")
    s.text(1420, 770, "1 Löffel,\ngeliehen", 46, gap=1.05)
    s.leader((1408, 758), p(77.6, 68), 0.10)
    s.text(p(29, 71)[0], p(29, 74)[1], "läuft rückwärts. Warum?", 52)
    s.title_block(76, 1040, 720, 1150, "Getriebe", "Nr. 7", "Messing 4 mm, entgraten", 46)
    s.text(1624, 1140, "Tee: bisher ungerührt", 46, anchor="rs")
    return s.finish()


def murmelwerk():
    s = blueprint(1700, 1201, 23, (1 / 3, 2 / 3))
    p = s.picture("murmelwerk", 1610, 40, -60)
    s.text(1010, 175, "14 Grad. Mehr traut\nsie sich nicht.", 50, gap=1.05)
    s.leader((1000, 185), p(52, 29.5), 0.12)
    s.text(455, 1010, "fällt immer daneben", 50, anchor="ls")
    s.leader((560, 965), p(34, 84), -0.10, "arrow")
    s.text(p(24.5, 47)[0], p(24.5, 47)[1], "Trichter\ngrößer!", 46, gap=1.0)
    s.leader((p(27, 54)[0], p(27, 54)[1]), p(28, 59.5), 0.05, "arrow")
    s.text(p(76, 69)[0], p(76, 69)[1], "tock tock tock …", 46, anchor="ms")
    s.text(p(89.5, 57)[0], p(89.5, 57)[1], "PLING", 48, TITLE, "ms")
    s.text(1330, 480, "hier warten", 46)
    s.leader((1320, 470), p(72, 59.6), 0.18)
    s.dimension(p(65, 87.5), p(82.5, 87.5), "8 Steine à 6 cm", 40)
    s.title_block(1010, 1040, 1624, 1150, "Murmelwerk", "Nr. 3", "A. Zwirbel, 3. Versuch", 46)
    s.text(76, 1130, "Kurbel: wer gerade da ist", 48)
    return s.finish()


def rakete():
    s = blueprint(1200, 1680, 37, (0.5,), (0.25, 0.5, 0.75))
    p = s.picture("rakete", 1060, 20, -70)
    q = lambda y, t, to, n=0: (s.text(760, y, t, 48, gap=1.0), s.leader((748, y - 14), p(*to), 0.06))
    q(330, "Kopf: leer\n(wie üblich)", (53, 21))
    q(520, "Bullauge (wozu?)", (59.5, 35))
    q(705, "Unruh aus der\nKüchenuhr", (56, 48))
    q(925, "Pulver, trocken!", (57, 63))
    q(1130, "Flossen: Blech\nvom Badeofen", (64, 74))
    s.text(172, 610, "Sessel,\nangeschraubt", 48, gap=1.0)
    s.leader((318, 592), p(42.6, 37.5), 0.08)
    s.dimension((120, p(0, 83.5)[1]), (120, p(0, 8.5)[1]), "1,20 m, ohne Hut", 46, 0.24)
    s.path([(100, p(0, 8.5)[1]), (p(48, 0)[0] - 40, p(0, 8.5)[1])], 1.2)
    s.path([(100, p(0, 83.5)[1]), (p(34, 0)[0] - 14, p(0, 83.5)[1])], 1.2)
    s.text(74, 1625, "Kuppel vorher öffnen!", 58)
    s.path([(74, 1640), (510, 1636)], 2.6)
    s.text(p(45, 0)[0] + 90, 1440, "anzünden, dann gehen.\nZügig.", 48, gap=1.0)
    s.leader((p(45, 0)[0] + 80, 1428), p(46.5, 91), 0.10)
    s.title_block(660, 1530, 1140, 1634, "Rakete", "Nr. 20", "A. Zwirbel, M 1:4", 44)
    return s.finish()


def raketenplan():
    s = blueprint(1200, 1720, 51, (0.5,), (1 / 3, 2 / 3), (22, 56, 100))
    s.text(80, 135, "Rakete, 5. Versuch", 76, TITLE)
    s.text(82, 200, "(der erste mit Fenster)", 54)
    p = s.picture("raketenplan", 1130, 30, 40)
    s.text(760, 560, "oben ist da, wo\nder Himmel ist", 50, gap=1.0)
    s.leader((880, 505), (900, 330), 0.10, "arrow")
    s.text(64, 640, "Fenster", 50)
    s.leader((205, 628), p(32.5, 38), 0.06)
    s.text(64, 860, "Proviant", 50)
    s.leader((218, 848), p(33, 51), 0.06)
    s.text(760, 830, "Hier festhalten.\nRechtzeitig los-\nlassen!", 50, gap=1.0)
    s.leader((750, 850), p(56, 61), 0.10)
    s.text(p(80, 0)[0], p(0, 88.6)[1], "hier: hinten", 50, anchor="ms")
    s.text(64, 1205, "Flosse\n(4 ×)", 50, gap=1.0)
    s.leader((190, 1210), p(25, 73), 0.06)
    s.text(80, 1600, "Versuch 1–4: siehe Loch im Schuppen", 54)
    s.text(80, 1656, "Rückkehr: nicht mein Fachgebiet", 54)
    return s.finish()


def schaltplan():
    s = blueprint(1400, 1435, 67, (0.5,), (0.5,), (36, 72, 94))
    p = s.picture("schaltplan", 1370, 20, 70)
    s.text(76, 140, "Blitzspule", 84, TITLE)
    s.text(78, 205, "Schirm bitte wieder mitnehmen", 50)
    s.text(p(60, 0)[0] + 92, p(0, 24)[1] - 165, "Abstand halten.\nNein, mehr.", 56, gap=1.0)
    s.text(76, 560, "summt in Fis\n(Nachbar: in Dur!)", 52, gap=1.0)
    s.leader((492, 600), p(42, 45), 0.12)
    s.text(76, 800, "Gurkengläser,\ngespült", 50, gap=1.0)
    s.leader((230, 860), p(24, 66), 0.05)
    s.dimension((p(62.5, 0)[0], p(0, 81.5)[1]), (p(62.5, 0)[0], p(0, 32)[1]), "1,30 m", 46)
    s.text(76, 1370, "400 Windungen, zweimal verzählt", 54)
    return s.finish()


def katapult():
    s = Sheet(old_paper(1200, 1698, 71))
    ring(s, 1010, 1290, 92)
    s.text(76, 135, "Katapult, Versuch 11", 84, TITLE)
    s.path([(76, 160), (860, 156)], 3)
    p = s.picture("katapult", 1390, -140, 110)
    s.text(1130, 1105, "Kater:\nenthält sich", 50, anchor="rs", gap=1.0)
    a, c, b = (985, 285), (1070, 120), (1158, 372)
    q = lambda t: ((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1])
    for i in range(9):
        s.path([q((i + 0.1) / 9), q((i + 0.4) / 9), q((i + 0.7) / 9)], 2.6)
    s.leader(q(0.93), b, 0, "arrow", 2.6)
    s.text(1140, 448, "zu weit", 60, anchor="rs")
    s.text(80, 1300, "Gegengewicht", 60, TITLE)
    s.path([(80, 1318), (1120, 1314)], 2)
    for i, (a, b) in enumerate((("1 Bügeleisen", "4,1 m"), ("Kater", "lehnt ab"), ("2 Bügeleisen", "Nachbar (Fenster!!)"), ("Einmachglas", "ideal"))):
        y = 1390 + i * 78
        s.text(100, y, a, 58)
        s.text(690, y, b, 58)
    s.rect(672, 1573, 822, 1642, 2.6, RED)
    s.text(850, 1625, "Glas leer?", 48, color=RED)
    return s.finish()


def fluegel():
    s = Sheet(old_paper(1700, 1202, 83))
    ring(s, 250, 1010, 88, 5)
    p = s.picture("fluegel", 1560, 125, 20, fade=60)
    s.text(70, 915, "Flügel,\nzum Umschnallen", 78, TITLE, gap=0.98)
    s.text(72, 1080, "Probeflug:\nSchuppendach, 1,5 s", 54, gap=1.0)
    s.text(70, 700, "Landung:\nKomposthaufen (gut)", 54, gap=1.0)
    s.leader((508, 745), (640, 900), -0.22, "arrow")
    s.text(1640, 130, "2. Flügel\nfehlt noch", 56, anchor="rs", gap=1.0)
    s.leader((1500, 210), p(85, 23), 0.10)
    s.text(1140, 105, "Brille nicht\nvergessen", 50, gap=1.0)
    s.leader((1126, 100), p(60.6, 18), 0.16)
    s.text(1640, 640, "flattert links", 50, anchor="rs")
    s.text(1640, 698, "mehr als rechts", 50, anchor="rs")
    return s.finish()


def eieruhr():
    def yolk(a):                                                             # the model gave the yolk the red of the accents
        h, w = a.shape[:2]
        b = a[int(h * .85):, int(w * .66):int(w * .86)]
        red = np.clip((b[..., 0] - b[..., 1]) * 3.2, 0, 1)[..., None]
        g = b.max(-1, keepdims=True) * 0.55 + b.mean(-1, keepdims=True) * 0.45
        b[:] = b * (1 - red) + np.clip(g * np.array([1.12, 0.90, 0.36]), 0, 1) * red
        return a
    s = Sheet(old_paper(1700, 1202, 97))
    ring(s, 330, 1040, 90, 7)
    s.text(76, 135, "Eieruhr, die das Ei selbst holt", 84, TITLE)
    s.path([(76, 160), (1130, 155)], 3)
    p = s.picture("eieruhr", 1640, 20, -10, yolk)
    s.text(1240, 330, "Wasser: bereit", 54)
    s.leader((1232, 318), p(66, 50.5), -0.12)
    s.text(1500, 560, "Ei: auch", 54)
    s.leader((1570, 585), p(90.4, 63.4), -0.10)
    s.text(70, 270, "3 Minuten,\nab wann?", 54, gap=1.0)
    s.leader((290, 318), p(18, 35.2), -0.12)
    s.text(76, 945, "Stand: holt das Ei.\nFindet den Topf nicht.\n(Teppich gereinigt)", 62, gap=1.12)
    s.text(1360, 1140, "Ei 1 bis 6", 50)
    s.leader((1400, 1098), p(79.8, 90.2), 0.12)
    return s.finish()


def mondkarte():
    s = Sheet(old_paper(1400, 1707, 103, (0.5,), (0.5,)))
    s.rect(34, 34, 1366, 1673, 5)
    s.rect(48, 48, 1352, 1659, 1.6)
    s.text(700, 150, "MONDKARTE", 104, TITLE, "ms", track=0.06)
    s.text(700, 212, "die Vorderseite. Hinten war gerade zu.", 58, HAND, "ms")
    p = s.picture("mondkarte", 1380, 9, 190, fade=70)
    t = lambda x, y, w, z=42, **k: s.text(*p(x, y), w, z, ITAL, "ms", gap=0.95, **k)
    t(41.5, 30.5, "Meer der\nGeduld", 46)
    t(66, 18.4, "Teepfütze", 36)
    t(22.5, 47, "Ozean der\nguten Vorsätze", 46)
    t(59, 31, "Meer der offenen\nRechnungen", 42)
    t(44, 70.5, "Bucht der\nverlegten Brille", 42)
    t(49, 57.5, "Krater, neu", 36)
    t(66, 66.0, "Krater, gestopft", 34)
    t(75, 48.6, "hier staubt es", 36)
    s.text(p(79, 0)[0] - 10, p(0, 62.5)[1], "hier parken", 56, HAND, "ms", RED)
    s.leader((p(79, 0)[0] + 6, p(0, 63.4)[1]), p(79.2, 65.8), 0.05, "arrow", 2.4, RED)
    s.text(700, 1590, "Maßstab 1 : sehr viel", 60, HAND, "ms")
    return s.finish()


def sternkarte():
    w, h = 1500, 2050
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    a = blue(w, h, 113, (15, 27, 56))
    size, x0, y0 = 1400, 50, 330
    cx, cy, r = x0 + size * .50, y0 + size * .50, size * .455
    inside = np.clip((r - np.hypot(x - cx, y - cy)) / 3, 0, 1)
    # The Milky Way, and dust everywhere.
    u = ((x - cx) * 0.55 + (y - cy) * 0.83 + 60 * noise(h, w, 330, 9)) / size
    band = np.exp(-(u / 0.12) ** 2) * np.clip(0.75 + 0.35 * noise(h, w, 90, 10), 0, 2)
    rng = np.random.default_rng(12)
    dust = gaussian_filter((rng.random((h, w)) < 0.0012 + 0.022 * band).astype(np.float32) * rng.uniform(0.3, 1, (h, w)), 0.75) * 2.4
    a = np.clip(a + (inside * (0.075 * band + 0.55 * np.clip(dust, 0, 1)))[..., None] * np.array([0.95, 0.92, 0.80]), 0, 1).astype(np.float32)
    gold = (226, 184, 104)
    s = Sheet(folds(a, (0.5,), (1 / 3, 2 / 3), 5, 0.18), light=True)
    s.ink = gold
    s.rect(34, 34, w - 34, h - 34, 5)
    s.rect(50, 50, w - 50, h - 50, 1.6)
    s.text(w / 2, 172, "DER HIMMEL", 118, TITLE, "ms", track=0.05)
    s.text(w / 2, 246, "wie er von hier aus wirklich aussieht", 64, HAND, "ms")
    p = s.picture("sternkarte", size, x0, y0)
    t = lambda px, py, n: s.text(*p(px, py), n, 42, ITAL, "ms", gap=0.92, color=(238, 214, 158))
    t(43.5, 31.2, "Kleiner Toaster")
    t(70, 34.4, "Teekanne")
    t(83, 55.8, "Großer Knoten")
    t(73, 86.0, "Pfeil nach oben")
    t(50, 64.4, "Kater (schlafend)")
    t(34.6, 84.6, "Leiter")
    t(24.6, 79, "Verlorener\nHandschuh")
    t(17.8, 53.4, "Schrauben-\nschlüssel")
    s.text(w / 2, 1880, "Nach eigenen Beobachtungen.", 62, HAND, "ms")
    s.text(w / 2, 1946, "Amtliche Sternbilder waren gerade aus.   A. Z.", 62, HAND, "ms")
    return s.finish()


def weltkarte():
    s = Sheet(old_paper(2400, 1366, 127, (0.25, 0.5, 0.75), (0.5,)))

    def sea(a):
        """Lays a wash into the oceans: everything that can be reached from open water without crossing a coast."""
        h, w = a.shape[:2]
        land = binary_dilation((a.min(-1) < 0.60) | ((a.max(-1) - a.min(-1)) > 0.055), iterations=4)
        lab, _ = label(~land)
        keep = {lab[int(h * py), int(w * px)] for px, py in ((.40, .48), (.40, .70), (.13, .48), (.66, .62), (.92, .62), (.55, .80), (.22, .80), (.10, .33),
                                                           (.245, .435), (.265, .225), (.497, .372), (.555, .39), (.57, .34), (.535, .225), (.90, .10), (.62, .10), (.615, .365))} - {0}
        m = binary_dilation(np.isin(lab, list(keep)), iterations=5)
        n = np.zeros((h, w), bool)
        n[int(h * .076):int(h * .925), int(w * .0495):int(w * .952)] = True
        m = gaussian_filter((m & n).astype(np.float32), 1.5)
        rim = np.clip(m - gaussian_filter(m, 16), 0, 1)
        v = m * (0.34 + 0.07 * noise(h, w, 240, 3) + 0.03 * noise(h, w, 50, 4)) + 0.42 * rim
        return a * (1 - np.clip(v, 0, 1)[..., None] * np.array([0.60, 0.32, 0.27]))

    p = s.picture("weltkarte", 2400, 0, 24, sea)
    s.text(1200, 88, "DIE WELT, soweit bekannt", 78, TITLE, "ms", track=0.02)
    cap = lambda x, y, t, z, tr=0.10: s.text(*p(x, y), t, z, TITLE, "ms", track=tr)
    sm = lambda x, y, t, z=36, **k: s.text(*p(x, y), t, z, ITAL, "ms", gap=0.95, **k)
    cap(20.6, 28.8, "NORDAMERIKA", 36, 0.06)
    cap(33.9, 60.5, "SÜDAMERIKA", 31, 0.02)
    cap(51.5, 50, "AFRIKA", 48)
    cap(55.9, 26.4, "EUROPA", 27, 0.03)
    cap(72, 25, "ASIEN", 64, 0.3)
    cap(82, 69.6, "AUSTRALIEN", 34, 0.02)
    sm(37.6, 46.5, "Atlantischer\nOzean", 42)
    sm(13, 52, "Stiller Ozean", 44)
    sm(67.4, 60.5, "Indischer Ozean", 42)
    sm(90.2, 37.5, "Stiller Ozean", 40)
    sm(20.5, 19.5, "kein Tee")
    sm(51, 46, "Kamel (unhöflich)", 34)
    sm(56.8, 10.2, "zu kalt", 34)
    sm(41.5, 76, "hier: Wetter")
    sm(23.2, 78, "hier nichts")
    sm(79.5, 80.5, "schon wieder Wasser")
    sm(66, 90.4, "Terra incognita (rutschig)", 40)
    sm(83.4, 46.6, "grüßt", 34)
    # The journey, in red pencil, from one station to the next.
    stops = [(51.7, 28.3), (47.2, 34.5), (43.6, 47.5), (38.6, 63.5), (33.5, 71.0), (27.6, 68.5), (22.0, 62.0), (14.6, 58.5), (5.0, 62.5)]
    east = [(51.7, 28.3), (54.6, 34.4), (59.0, 41.5), (64.4, 46.0), (69.2, 54.3), (74.6, 60.8), (77.2, 70.5), (86.0, 77.2), (92.0, 77.6), (95.2, 72.0)]
    for way in (stops, east):
        for k, (a, b) in enumerate(zip(way, way[1:])):
            a, b = p(*a), p(*b)
            dx, dy = b[0] - a[0], b[1] - a[1]
            sg = -0.16 if dx > 0 else 0.16
            c = ((a[0] + b[0]) / 2 - dy * sg, (a[1] + b[1]) / 2 + dx * sg)
            n = max(2, round(math.hypot(dx, dy) / 26))
            q = lambda t: ((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1])
            for i in range(n):
                s.path([q((i + 0.15) / n), q((i + 0.5) / n), q((i + 0.78) / n)], 3.0, RED)
            if k < len(way) - 2:
                for e in (-1, 1):
                    s.path([(b[0] - 9, b[1] - 9 * e), (b[0] + 9, b[1] + 9 * e)], 3.0, RED)
    home = p(51.7, 28.3)
    s.path([(home[0] + 11 * math.cos(t), home[1] + 11 * math.sin(t)) for t in np.linspace(0, 6.4, 20)], 3.4, RED)
    s.text(1200, 1334, "nachgemessen von A. Zwirbel, Maßstab ungefähr", 44, HAND, "ms")
    return s.finish()


def tafel():
    w, h = 1200, 1733
    wiped = zoom(noise(h, w // 8 + 1, 34, 5), (1, 8), order=1)[:h, :w]        # wiped sideways with a sleeve
    v = 0.13 * wiped + 0.09 * noise(h, w, 260, 6) + 0.05 * noise(h, w, 5, 7)
    s = Sheet(np.clip((np.array([36, 44, 43]) / 255)[None, None] * (1 + v[..., None]), 0, 1).astype(np.float32), light=True)
    s.ink = chalk = (226, 224, 212)
    s.text(600, 165, "Speiseplan", 150, HAND, "ms")
    s.path([(190, 200), (1010, 192)], 7)
    menu = (("Mo", "Suppe"), ("Di", "Suppe"), ("Mi", "Suppe von Di"), ("Do", "Experiment"), ("Fr", "Lüften"), ("Sa", "Suppe"), ("So", "Kuchen (!)"))
    for i, (a, b) in enumerate(menu):
        y = 335 + i * 126 + (34 if i > 3 else 0)
        s.text(110, y, a, 104)
        s.text(345, y, b, 104)
    s.path([(330, 694), (820, 680)], 7)
    s.text(850, 742, "nie wieder", 74, color=(214, 148, 124), angle=4)
    s.path([(100, 1200), (1100, 1190)], 5)
    s.picture("tafel", 640, 540, 1218, lambda a: np.dstack([gaussian_filter(minimum_filter(a[..., i], 6), 1.5) for i in range(3)]))
    s.text(105, 1385, "Toaster", 106)
    s.text(105, 1500, "nicht", 106)
    s.text(105, 1615, "reizen.", 106)
    s.path([(108, 1524), (300, 1518)], 7)
    return s.finish(1.4, 0.34)


def kalender():
    def calm(a):                                                             # red in the cat's ear and nose: too much of the accent
        h, w = a.shape[:2]
        b = a[int(h * .24):int(h * .46), int(w * .56):int(w * .68)]
        red = np.clip((b[..., 0] - np.maximum(b[..., 1], b[..., 2])) * 5, 0, 1)[..., None]
        b[:] = b * (1 - red) + np.clip(0.42 + 0.58 * b.max(-1, keepdims=True) * np.array([1.0, 0.84, 0.76]), 0, 1) * red
        return a
    w, h = 1040, 1400
    a = paper(w, h, 137, (232, 224, 200))
    s = Sheet(a, ink=(30, 26, 26))
    a[:190] *= np.array([0.56, 0.135, 0.11]) / np.array([0.91, 0.88, 0.78]) * (1 + 0.03 * noise(190, w, 40, 2)[..., None])
    s.base = a
    # Letters on the red band are paper that was left out.
    m = Image.new("L", (w * 2, 380), 0)
    ImageDraw.Draw(m).text((w, 196), "MAI", font=font(TITLE, 270), fill=255, anchor="mm")
    m = np.asarray(m.resize((w, 190), Image.LANCZOS)).astype(np.float32)[..., None] / 255
    a[:190] = a[:190] * (1 - m) + np.array([232, 222, 196]) / 255 * m
    s.text(520, 555, "31", 430, TITLE, "ms")
    s.picture("kalender", 800, 120, 545, calm)
    s.text(520, 1235, "Abreise. (Diesmal wirklich.)", 78, HAND, "ms", (34, 44, 98))
    s.path([(330, 1268), (710, 1268)], 1.4)
    s.text(520, 1325, "Sonnenaufgang: zu früh", 48, ITAL, "ms")
    return s.finish(0.35, mottle=0.03)


# Symbol, name, group, object (sheet, index) per column and row; the same idea as the table in the room file.
TABLE = {
    (0, 0): ("Mu", "Murmel", "a", "a0"), (10, 0): ("Ka", "Kater", "b", "a1"),
    (0, 1): ("Hz", "Holz", "a", "a2"), (1, 1): ("Ng", "Nagel", "a", "a3"), (6, 1): ("Kf", "Kaffee", "c", "a4"), (7, 1): ("Te", "Tee", "c", "a5"), (8, 1): ("Zu", "Zucker", "c", "a6"), (9, 1): ("Kr", "Krümel", "c", "a7"), (10, 1): ("To", "Toast", "c", "b19"),
    (0, 2): ("Me", "Messing", "a", "a9"), (1, 2): ("Sd", "Schnur", "a", "a10"), (2, 2): ("Kn", "Knoten", "d", "a11"), (3, 2): ("Sr", "Schraube", "d", "a12"), (4, 2): ("Ue", "Übrig", "d", "a13"), (5, 2): ("Fe", "Feder", "d", "a14"), (6, 2): ("Lm", "Leim", "e", "a15"), (7, 2): ("Fk", "Fleck", "e", "a16"), (8, 2): ("So", "Socke, 1", "e", "a17"), (9, 2): ("Br", "Brille", "e", "a8"), (10, 2): ("Kx", "Kaktus", "b", "b14"),
    (0, 3): ("Kp", "Kupfer", "a", "a18"), (1, 3): ("Gl", "Glas", "a", "a19"), (2, 3): ("Sp", "Splitter", "d", "b0"), (3, 3): ("Ol", "Öl", "d", "b1"), (4, 3): ("Rs", "Rost", "d", "b2"), (5, 3): ("Kb", "Klebeband", "d", "b3"), (6, 3): ("Pf", "Pfusch", "e", "b4"), (7, 3): ("Id", "Idee", "e", "b5"), (8, 3): ("Lf", "Löffel", "e", "b6"), (9, 3): ("Ko", "Korken", "e", "b7"), (10, 3): ("Do", "Domino", "b", "b15"),
    (0, 4): ("Bm", "Bumm", "f", "b8"), (1, 4): ("Zi", "Zisch", "f", "b9"), (2, 4): ("Q", "Qualm", "f", "b10"), (3, 4): ("Au", "Autsch", "f", "b11"), (4, 4): ("Vb", "Verband", "f", "b12"), (6, 4): ("Fl", "Flaum", "e", "b16"), (7, 4): ("Wa", "Wachs", "e", "b17"), (8, 4): ("Rr", "Rrring", "f", "b18"), (9, 4): ("X", "Kiste, zu", "f", "b13"),
}
GROUP = {"a": ((222, 190, 140), "Rohstoffe"), "b": ((160, 190, 186), "edel"), "c": ((226, 160, 128), "lebenswichtig"), "d": ((190, 194, 158), "lose Teile"), "e": ((206, 186, 172), "klebt oder fehlt"), "f": ((212, 134, 116), "Vorfälle")}


def objects(name):
    """Cuts a sheet with 5 × 4 objects into single ones, by connected ink rather than by the grid."""
    a = level_paper(load(wand(name)))
    alpha = lift(a.copy())[..., 3]
    h, w = alpha.shape
    lab, n = label(binary_dilation(alpha > 0.22, iterations=9))
    out = [np.zeros((h, w), bool) for _ in range(20)]
    ys, xs = np.mgrid[0:h, 0:w]
    count = np.bincount(lab.ravel())
    sx, sy = np.bincount(lab.ravel(), xs.ravel()) / count, np.bincount(lab.ravel(), ys.ravel()) / count
    for k in range(1, n + 1):
        if count[k] > 900:
            out[min(3, int(sy[k] / h * 4)) * 5 + min(4, int(sx[k] / w * 5))] |= lab == k
    res = []
    for m in out:
        yy, xx = np.nonzero(m)
        x0, x1, y0, y1 = xx.min(), xx.max() + 1, yy.min(), yy.max() + 1
        soft = np.clip(gaussian_filter(m[y0:y1, x0:x1].astype(np.float32), 3) * 1.6, 0, 1)[..., None]
        res.append(1 - (1 - a[y0:y1, x0:x1]) * soft)
    return res


def lehrtafel():
    w, h = 2048, 1364
    s = Sheet(old_paper(w, h, 149, (), (), (226, 212, 178)), ink=(38, 34, 40))
    things = {"a": objects("dinge-a"), "b": objects("dinge-b")}
    s.text(w / 2, 104, "PERIODENSYSTEM", 104, TITLE, "ms", track=0.05)
    s.text(w / 2, 170, "der Dinge, die man im Haus hat", 60, HAND, "ms")
    c, x0, y0 = 177, (w - 11 * 177) / 2, 206
    for n, ((x, y), (sy, nm, g, o)) in enumerate(sorted(TABLE.items(), key=lambda t: (t[0][1], t[0][0]))):
        a, b = x0 + x * c, y0 + y * c
        tone = np.array(GROUP[g][0]) / 255
        i0, j0, i1, j1 = round(a + 5), round(b + 5), round(a + c - 5), round(b + c - 5)
        s.base[j0:j1, i0:i1] *= 0.30 + 0.70 * tone * (1 + 0.035 * noise(j1 - j0, i1 - i0, 36, 200 + n)[..., None])
        s.rect(a + 5, b + 5, a + c - 5, b + c - 5, 2.6)
        im = things[o[0]][int(o[1:])]
        k = min(98 / im.shape[1], 86 / im.shape[0])
        iw, ih = im.shape[1] * k, im.shape[0] * k
        s.picture(im, iw, a + c - 14 - 49 - iw / 2, b + 92 - ih / 2, fade=1)
        s.text(a + 15, b + 56, sy, 50, TITLE, halo=0)
        s.text(a + 16, b + 80, str(n + 1), 22, SANS, halo=0)
        s.text(a + c / 2, b + c - 17, nm, 30, BOLD, "ms", halo=0)
    y = y0 + 5 * c + 46
    x = x0 + 8
    for g, (tone, nm) in GROUP.items():
        s.base[round(y - 26):round(y + 4), round(x):round(x + 40)] *= 0.30 + 0.70 * np.array(tone) / 255
        s.rect(x, y - 26, x + 40, y + 4, 2)
        s.text(x + 54, y, nm, 36, SANS, halo=0)
        x += 54 + font(SANS, 36).getlength(nm) + 50
    s.text(x0 + 8, y + 82, "Ka: edel. Reagiert mit nichts und niemandem.", 58, HAND, color=(40, 48, 100))
    s.text(w - x0 - 8, y + 150, "Lücken: noch nicht im Haus gefunden", 58, HAND, "rs", (40, 48, 100))
    return s.finish(0.7)


BILDER = {f.__name__: f for f in (getriebe, murmelwerk, rakete, katapult, weltkarte, fluegel, tafel, eieruhr, kalender, lehrtafel, schaltplan, sternkarte, mondkarte, raketenplan)}

if __name__ == "__main__":
    for i in sys.argv[1:] or BILDER:
        im = BILDER[i]()
        print(f"{i}: {im.size} {im.width / im.height:.4f} {save(im, OUT / 'wand' / f'{i}.webp', 80) // 1024} KB", flush=True)
    ims = [(i, Image.open(OUT / "wand" / f"{i}.webp").convert("RGB")) for i in BILDER if (OUT / "wand" / f"{i}.webp").exists()]
    rows, row, x = [], [], 0
    for i, im in ims:
        im = im.resize((round(560 * im.width / im.height), 560), Image.LANCZOS)
        if x + im.width > 2700 and row:
            rows, row, x = rows + [row], [], 0
        row.append((x, im))
        x += im.width + 16
    rows.append(row)
    c = Image.new("RGB", (2700, 576 * len(rows)), (120, 112, 100))
    for k, r in enumerate(rows):
        for x, im in r:
            c.paste(im, (x, k * 576))
    (ROOT / ".shots" / "illustrationen").mkdir(parents=True, exist_ok=True)
    c.save(ROOT / ".shots" / "illustrationen" / "wand.jpg", quality=90)
