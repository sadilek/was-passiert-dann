"""Draws the paper things of the rooms (blueprints, sketches, notes) with Pillow: hand-drawn lines, aged paper, folds."""
import math
import pathlib
import random

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter

HAND = "/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf"
TYPE = "/System/Library/Fonts/Supplemental/AmericanTypewriter.ttc"


class Sheet:
    """Canvas in millimetres-like units (w × h), drawn at `px` per unit with 2× supersampling."""

    font = HAND

    def __init__(self, w, h, px=2.0, paper=(22, 62, 112), ink=(222, 234, 246), seed=1, wobble=0.35, fine=1.0):
        self.w, self.h, self.s = w, h, px * 2
        self.paper, self.ink = paper, ink
        self.rng = random.Random(seed)
        self.seed = seed
        self.wob = wobble
        self.fine = fine                         # scales paper grain, folds and stains with the resolution (px / 2.2)
        self.mask = Image.new("L", (round(w * self.s), round(h * self.s)), 0)
        self.d = ImageDraw.Draw(self.mask)
        self.over = []

    def fill(self, pts, a=0):
        """Filled polygon. a=0 wipes: draw from back to front and nearer things hide what lies behind them."""
        self.d.polygon([(x * self.s, y * self.s) for x, y in pts], fill=a)

    def hatch(self, pts, angle=45, step=1.6, width=0.25, a=140, cross=False):
        """Hatching clipped to a polygon."""
        t, m = Image.new("L", self.mask.size, 0), Image.new("L", self.mask.size, 0)
        ImageDraw.Draw(m).polygon([(x * self.s, y * self.s) for x, y in pts], fill=255)
        d = ImageDraw.Draw(t)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        cx, cy, r = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, math.hypot(max(xs) - min(xs), max(ys) - min(ys)) / 2 + step
        for g in (angle, angle + 80)[: 1 + cross]:
            ux, uy = math.cos(math.radians(g)), -math.sin(math.radians(g))
            k = -r
            while k < r:
                o, e = k + self.rng.uniform(-0.12, 0.12) * step, self.rng.uniform(-0.1, 0.1) * step
                d.line([((cx - uy * o - ux * r) * self.s, (cy + ux * o - uy * r) * self.s),
                        ((cx - uy * (o + e) + ux * r) * self.s, (cy + ux * (o + e) + uy * r) * self.s)], fill=a, width=max(1, round(width * self.s)))
                k += step
        self.mask.paste(Image.composite(t, self.mask, ImageChops.multiply(m, t.point(lambda v: 255 if v else 0))))
        self.d = ImageDraw.Draw(self.mask)

    def line(self, pts, width=0.7, a=230, close=False, straight=False):
        """Polyline, redrawn the way a hand does it: slightly bowed, ends overshooting."""
        if close:
            pts = [*pts, pts[0]]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            n = max(2, int(math.dist((x0, y0), (x1, y1)) / 4))
            b = 0 if straight else self.rng.uniform(-1, 1) * self.wob
            nx, ny = -(y1 - y0), x1 - x0
            ln = math.hypot(nx, ny) or 1
            q = []
            for i in range(n + 1):
                t = i / n
                o = b * math.sin(math.pi * t) + self.rng.uniform(-0.08, 0.08)
                q.append(((x0 + (x1 - x0) * t + nx / ln * o) * self.s, (y0 + (y1 - y0) * t + ny / ln * o) * self.s))
            self.d.line(q, fill=a, width=max(1, round(width * self.s)), joint="curve")

    def dash(self, p, q, width=0.4, a=170, on=5, off=3):
        n = math.dist(p, q)
        t = 0
        while t < n:
            e = min(n, t + on)
            self.line([(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in (t, e)], width, a, straight=True)
            t += on + off

    def circle(self, x, y, r, width=0.7, a=230, start=0, end=360):
        n = max(12, int(r * 2))
        pts = [(x + r * math.cos(math.radians(start + (end - start) * i / n)), y + r * math.sin(math.radians(start + (end - start) * i / n)))
               for i in range(n + 1)]
        self.d.line([(px * self.s, py * self.s) for px, py in pts], fill=a, width=max(1, round(width * self.s)), joint="curve")

    def curve(self, f, n=60, **k):
        pts = [f(i / n) for i in range(n + 1)]
        self.d.line([(x * self.s, y * self.s) for x, y in pts], fill=k.get("a", 230), width=max(1, round(k.get("width", 0.7) * self.s)), joint="curve")

    def text(self, x, y, s, size=8, a=235, font=None, angle=0, anchor="la", bold=0.0):
        f = ImageFont.truetype(font or self.font, round(size * self.s))
        sw = round(bold * self.s)
        if angle:
            b = f.getbbox(s)
            t = Image.new("L", (b[2] + 20, b[3] + 20), 0)
            ImageDraw.Draw(t).text((10, 10), s, font=f, fill=a, stroke_width=sw)
            t = t.rotate(angle, expand=True, resample=Image.BICUBIC)
            self.mask.paste(255, (round(x * self.s), round(y * self.s)), t)
        else:
            self.d.text((x * self.s, y * self.s), s, font=f, fill=a, anchor=anchor, stroke_width=sw)

    def dim(self, p, q, label, off=8, size=6):
        """Dimension line with arrows between two points, shifted sideways by off."""
        dx, dy = q[0] - p[0], q[1] - p[1]
        n = math.hypot(dx, dy)
        nx, ny = -dy / n * off, dx / n * off
        a, b = (p[0] + nx, p[1] + ny), (q[0] + nx, q[1] + ny)
        self.line([p, (p[0] + nx * 1.2, p[1] + ny * 1.2)], 0.3, 150)
        self.line([q, (q[0] + nx * 1.2, q[1] + ny * 1.2)], 0.3, 150)
        self.line([a, b], 0.35, 190)
        for e, s in ((a, 1), (b, -1)):
            for w in (0.35, -0.35):
                ang = math.atan2(dy, dx) + w
                self.line([e, (e[0] + s * 4 * math.cos(ang), e[1] + s * 4 * math.sin(ang))], 0.35, 190)
        m = ((a[0] + b[0]) / 2 + nx / off * size * 0.55, (a[1] + b[1]) / 2 + ny / off * size * 0.55)
        ang = -math.degrees(math.atan2(dy, dx))
        if abs(ang) > 45:
            self.text(m[0] - size * 0.5, m[1] - size * 0.5 * len(label) * 0.5, label, size, 210, angle=90)
        else:
            self.text(m[0], m[1], label, size, 210, anchor="mm")

    def gear(self, x, y, r, teeth, width=0.6, hub=0.25, spokes=5):
        pts = []
        for i in range(teeth):
            for k, rr in ((0.0, r * 0.90), (0.22, r * 0.90), (0.32, r * 1.06), (0.62, r * 1.06), (0.72, r * 0.90)):
                w = 2 * math.pi * (i + k) / teeth
                pts.append((x + rr * math.cos(w), y + rr * math.sin(w)))
        self.d.line([(a * self.s, b * self.s) for a, b in [*pts, pts[0]]], fill=230, width=max(1, round(width * self.s)))
        self.circle(x, y, r * hub, width)
        self.circle(x, y, r * 0.72, width * 0.7, 190)
        self.circle(x, y, r * 0.08, width)
        for i in range(spokes):
            w = 2 * math.pi * i / spokes + 0.3
            for o in (-0.05, 0.05):
                self.line([(x + r * hub * math.cos(w + o * 3), y + r * hub * math.sin(w + o * 3)), (x + r * 0.72 * math.cos(w + o), y + r * 0.72 * math.sin(w + o))], width * 0.7, 200)
        self.dash((x - r * 1.25, y), (x + r * 1.25, y), 0.25, 130)
        self.dash((x, y - r * 1.25), (x, y + r * 1.25), 0.25, 130)

    def save(self, path, folds=(1, 1), age=1.0, stains=0):
        rng = np.random.default_rng(self.seed)
        size = (self.mask.width // 2, self.mask.height // 2)
        m = np.asarray(self.mask.resize(size, Image.LANCZOS), np.float32) / 255
        h, w = m.shape
        f = lambda s: (lambda g: (g - g.mean()) / (g.std() + 1e-6))(gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), s * self.fine))
        fine, mid, big = f(0.8), f(12), f(90)
        a = np.ones((h, w, 3), np.float32) * np.array(self.paper, np.float32) / 255
        a *= (1 + age * (0.02 * fine + 0.022 * mid + 0.06 * big))[..., None]
        ink = np.array(self.ink, np.float32) / 255
        k = np.clip(m * (0.86 + 0.10 * fine + 0.08 * mid), 0, 1)[..., None]
        a = a * (1 - k) + ink * k
        light = 1 if sum(self.paper) < 380 else -1
        for i in range(1, folds[0] + 1):
            x = w * i / (folds[0] + 1)
            g = np.exp(-((np.arange(w) - x) / (1.6 * self.fine)) ** 2)[None, :] * (0.7 + 0.3 * mid)
            a += light * 0.13 * age * g[..., None]
        for i in range(1, folds[1] + 1):
            y = h * i / (folds[1] + 1)
            g = np.exp(-((np.arange(h) - y) / (1.6 * self.fine)) ** 2)[:, None] * (0.7 + 0.3 * mid)
            a += light * 0.13 * age * g[..., None]
        edge = np.minimum.reduce([*np.meshgrid(np.minimum(np.arange(w), w - 1 - np.arange(w)), np.minimum(np.arange(h), h - 1 - np.arange(h)))])
        a *= (1 - 0.22 * age * np.exp(-edge / (0.02 * w)))[..., None]
        yy, xx = np.mgrid[0:h, 0:w]
        for _ in range(stains):
            cx, cy, r = rng.uniform(0.1, 0.9) * w, rng.uniform(0.1, 0.9) * h, rng.uniform(0.05, 0.08) * w
            d = np.hypot(xx - cx, yy - cy) + 2 * self.fine * mid
            a *= (1 - 0.25 * np.exp(-((d - r) / (0.05 * r + 1)) ** 2) - 0.06 * (d < r))[..., None] * np.array([1, 0.99, 0.96])
        pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(path, quality=94)
        return path
