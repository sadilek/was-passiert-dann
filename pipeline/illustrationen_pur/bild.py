"""One drawing: scene → buffers → pen, pencil, washes → density."""
import math

import numpy as np
from PIL import Image, ImageChops, ImageDraw
from scipy.ndimage import binary_dilation, gaussian_filter

import aquarell as aq
from feder import SS, Pen
from geo import A, flat, norm
from linien import Camera, buffers, lines

# clay → pigment and strength; missing = the paper stays bare
PIGMENT = {"nussbaum": ("nussbaum", 0.62), "buche": ("ocker", 0.42), "messing": ("ocker", 0.85), "petrol": ("petrol", 0.8), "rot": ("rot", 0.8), "stahl": ("grau", 0.7),
           "eisen": ("grau", 0.9), "korb": ("ocker", 0.5), "ton": ("ton", 0.8), "gruen": ("gruen", 0.8), "kupfer": ("ton", 0.7), "leder": ("nussbaum", 0.7), "chrom": ("grau", 0.3),
           "brot": ("tee", 0.6), "stroh": ("ocker", 0.6), "gummi": ("rot", 0.75), "blau": ("blau", 0.6), "mantel": ("nussbaum", 0.65), "dunkel": ("nacht", 0.8), "karton": ("tee", 0.4), "band": ("rot", 0.75), "bakelit": ("nussbaum", 0.95), "spiegel": ("blau", 0.45), "bluete": ("rot", 0.45), "ballon": ("rot", 0.85), "lack": ("petrol", 0.9),
           "wachs": ("papier", 0.5), "eis": ("blau", 0.6), "haar": ("grau", 0.35), "ocker_": ("ocker", 1.2), "fluessig": ("petrol", 0.9), "sand": ("ocker", 0.6), "tee": ("tee", 0.9), "ziegel": ("ton", 0.7), "laub": ("gruen", 0.7)}


LICHT = {"haar": 0.9, "ballon": 0.93, "stahl": 0.85, "gruen": 0.9}


class Bild:
    def __init__(self, id, cam, meshes, seed=1, sun=(-0.62, -0.36, 0.8), farbe=None, ground=True, pen=1.0, rahmen=(0.06, 0.07, 0.94, 0.93), **k):
        """farbe: overrides of PIGMENT (None = leave bare). pen: factor on all line widths."""
        self.id, self.cam, self.meshes, self.seed = id, cam, flat(meshes), seed
        self.sun, self.ground, self.pen_w = sun, ground, pen
        if rahmen:
            cam.fit(self.meshes, rahmen)
        self.pig = {**PIGMENT, **(farbe or {})}
        self.o = dict(sky=0.34, sun_strength=2.6, soft=5, samples=40, tone=(0.95, 1.2), kontur=3.7, kante=2.4, fein=1.6, restate=0.28, over=6, zref=None, depth_fade=0.0,
                      layers=None, ground_tone=0.95, schatten=0.5, lamps=(), ref=None, licht=0.76, maxlen=150, bereich=None, rauh=0.02)
        self.o.update(k)
        self.u = cam.w / 1600
        self.before, self.after, self.farbflaechen = [], [], []  # hooks f(bild); the last ones return density

    # ------------------------------------------------ projected helpers for construction lines
    def P(self, p):
        return self.cam.project(A(p))[0]

    def achse(self, p, q, a=0.75, width=1.7):
        self.before.append(lambda b: b.pen.axis(b.P(p), b.P(q), a=a, width=width))

    def hilf(self, *pts, a=0.6, width=1.5, over=10):
        """Pencil construction line through 3D points."""
        self.before.append(lambda b: b.pen.graphite(b.P(pts), width, a, over=over))

    def kurve(self, f, n=60, a=0.6, width=1.5):
        self.before.append(lambda b: b.pen.graphite(b.P(np.array([f(t) for t in np.linspace(0, 1, n)])), width, a))

    def mass(self, p, q, off=0):
        """Dimension line; stops where something stands in front of it."""
        def f(b):
            pl = b.pen.fine
            old, tmp = pl.im, Image.new("L", pl.im.size, 0)
            pl.im, pl.d = tmp, ImageDraw.Draw(tmp)
            b.pen.measure(b.P(p), b.P(q), off)
            z = max(b.cam.project(A(p))[1], b.cam.project(A(q))[1])
            free = (b.B.obj < 0) | (b.B.depth > z)
            m = Image.fromarray((free * 255).astype(np.uint8)).resize(tmp.size, Image.NEAREST)
            pl.im = ImageChops.lighter(old, ImageChops.multiply(tmp, m))
            pl.d = ImageDraw.Draw(pl.im)
        self.before.append(f)

    # ------------------------------------------------
    def run(self, log=print):
        o, cam, u = self.o, self.cam, self.u
        B = self.B = buffers(self.meshes, cam, self.sun, o["sun_strength"], o["sky"], o["soft"], self.ground, samples=o["samples"], lamps=o["lamps"], ref=o["ref"])
        W, H = cam.w, cam.h
        pen = self.pen = Pen(W, H, self.seed, u * self.pen_w)
        paper = self.paper = aq.Paper(W, H, self.seed + 40, u)
        if o["bereich"]:  # the drawing ends in a wandering line instead of at the picture's edge
            y, x = np.mgrid[0:H, 0:W].astype(np.float32)
            n = aq.noise((H, W), 120 * u, np.random.default_rng(self.seed + 9), 3, 0.55)
            rand = np.minimum(np.minimum(x, W - 1 - x), np.minimum(y, H - 1 - y)) / u
            B.keep = (o["bereich"](x / W, y / H) + n * o["rauh"] > 0) & (rand > 30 + 13 * np.clip(n, -1.3, 2.5))  # never cut straight by the sheet
            B.obj[~B.keep] = -1
        # tone: darkness as the eye groups it; ground only counts where it is shaded
        lum = np.clip(B.lum, 0, 1.3)
        ob = B.obj >= 0
        dark = 1 - np.clip(lum / o["tone"][0], 0, 1) ** (1 / o["tone"][1])
        g = B.obj == -2
        ref = 0.85
        shade = np.clip(1 - lum / ref, 0, 1)
        self.shade = np.where(g, shade, 0)
        dark = np.where(g, np.clip(shade * 0.95, 0, 1), dark)
        # let the ground shadow run out towards the picture's edge
        self.dark = np.where(B.obj == -1, 0, dark)
        if self.ground:
            self._fade_ground()
        L2 = -(A([cam.R[0] @ norm(self.sun), -(cam.R[1] @ norm(self.sun))])) * -1
        for f in self.before:
            f(self)
        ls = lines(self.meshes, cam, B)
        tex = [l for l in ls if l.kind in ("textur",)]
        main = [l for l in ls if l.kind in ("kontur", "kante", "fein")]
        layers = o["layers"] or ((0.40, 0, 11.5, 7.5, 1.75), (0.66, 55, 11.0, 7.5, 1.6), (0.84, -35, 9.0, 6.5, 1.5))
        pen.hatch(B, cam, self.meshes, self.dark, layers, ground_tone=o["ground_tone"], maxlen=o["maxlen"])
        self._texture(tex)
        self._spots()
        pen.draw(main, L2, dict(kontur=o["kontur"], kante=o["kante"], fein=o["fein"]), zref=o["zref"], restate=o["restate"], over=o["over"], depth_fade=o["depth_fade"])
        self._fibres()
        for f in self.after:
            f(self)
        D = self._colour()
        ink = np.maximum(pen.ink.array(), pen.fine.array())
        D = D + aq.pencil(pen.pencil.array(), paper) + aq.ink(ink, paper)
        red = pen.red.array()
        if red.any():
            D = D + aq.ink(red, paper, 0.9, aq.dens((178, 40, 34)))
            halo = gaussian_filter(red, 9 * u) * 2.2
            D = D + (np.clip(halo, 0, 0.55) * (1 - 0.15 * paper.grain))[..., None] * aq.dens((240, 176, 160)) * 0.8
        self.D = D
        return D

    def _fade_ground(self):
        """Cast shadows end after a hand's breadth instead of filling the sheet."""
        B, u = self.B, self.u
        k = 8
        ob = gaussian_filter((B.obj >= 0).astype(np.float32)[::k, ::k], 60 * u / k)
        ob = np.kron(ob, np.ones((k, k), np.float32))[:B.obj.shape[0], :B.obj.shape[1]]
        near = np.clip(ob * 6, 0, 1)
        self.dark = np.where(B.obj == -2, self.dark * near, self.dark)

    def _texture(self, ls):
        """Weave and grain: complete in the shade, hinted at in the light."""
        pen, rng = self.pen, self.pen.rng
        H, W = self.dark.shape
        for l in ls:
            m = l.xy[len(l.xy) // 2]
            t = self.dark[int(np.clip(m[1], 0, H - 1)), int(np.clip(m[0], 0, W - 1))]
            if rng.random() > 0.16 + 1.35 * t:
                continue
            pen.gesture(l.xy, self.o["fein"] * l.w * (0.62 + 0.5 * t), pen.fine, 0.6 + 0.35 * t, wob=0.5, start=0.35, end=0.15)

    def _spots(self):
        """Solid ink on surfaces: pips, holes, screw recesses."""
        B, cam = self.B, self.cam
        rng = self.pen.rng
        H, W = B.obj.shape
        for i, m in enumerate(self.meshes):
            for c in m.curves:
                if c.kind != "fleck":
                    continue
                mid = c.pts.mean(0)
                if ((cam.pos - mid) * c.n1[0]).sum() <= 0:
                    continue
                p, z = cam.project(c.pts)
                p = p + rng.normal(size=p.shape) * 0.25 * self.u + rng.normal(size=2) * 0.5 * self.u
                x0, y0 = np.floor(p.min(0)).astype(int) - 1
                x1, y1 = np.ceil(p.max(0)).astype(int) + 2
                x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
                if x1 - x0 < 1 or y1 - y0 < 1:
                    continue
                vis = binary_dilation(B.obj[y0:y1, x0:x1] == i, iterations=1)
                if not vis.any():
                    continue
                t = Image.new("L", ((x1 - x0) * SS, (y1 - y0) * SS), 0)
                ImageDraw.Draw(t).polygon([((x - x0) * SS, (y - y0) * SS) for x, y in p], fill=int(235 * rng.uniform(0.9, 1)))
                a = np.asarray(t) * np.kron(vis, np.ones((SS, SS), np.uint8))
                box = (x0 * SS, y0 * SS, x1 * SS, y1 * SS)
                self.pen.ink.im.paste(ImageChops.lighter(self.pen.ink.im.crop(box), Image.fromarray(a.astype(np.uint8))), box)

    def _fibres(self):
        """Twist of cords: tiny slanted ticks across the visible rope; ribbons and highlights inside glass."""
        B, cam, pen = self.B, self.cam, self.pen
        H, W = B.obj.shape
        for i, m in enumerate(self.meshes):
            for c in m.curves:
                if c.kind == "faser":
                    p, z = cam.project(c.pts)
                    q = p.mean(0)
                    x, y = int(q[0]), int(q[1])
                    if not (0 <= x < W and 0 <= y < H) or z.mean() > B.depth[y, x] + 0.004:
                        continue
                    d = p[1] - p[0]
                    d = d / max(np.linalg.norm(d), 1e-6)
                    r = cam.f / z.mean() * self.rope_r(m)
                    n = A([-d[1], d[0]])
                    pen.gesture([q - n * r - d * r * 0.8, q + n * r + d * r * 0.8], self.o["fein"] * 0.75, pen.fine, 0.9, wob=0.1, start=0.6, end=0.5)
                elif c.kind == "glasfein":
                    p, z = cam.project(c.pts)
                    x, y = np.clip(p[:, 0].astype(int), 0, W - 1), np.clip(p[:, 1].astype(int), 0, H - 1)
                    if (z > B.depth[y, x] + 0.004).mean() > 0.4:
                        continue
                    pen.gesture(p, self.o["fein"] * c.w, pen.fine, 0.9, wob=0.4)

    def strahl(self, *pts, width=3.4, a=0.95, aus=0.0):
        """Light ray in red ink through 3D points, hidden behind things; one ruled, unwavering line."""
        def f(b):
            H, W = b.B.depth.shape
            legs = [(A(p), A(q), 1.0, 1.0) for p, q in zip(pts, pts[1:])]
            if aus:  # the last leg fades out in ever fainter strokes
                p, q, *_ = legs.pop()
                c = p + (q - p) * (1 - aus)
                legs.append((p, c, 1.0, 1.0))
                k = np.array([0, 0.30, 0.34, 0.55, 0.60, 0.76, 0.82, 0.93])
                legs += [(c + (q - c) * k[i], c + (q - c) * k[i + 1], 1 - 0.6 * k[i], 1 - 0.8 * k[i]) for i in range(0, 8, 2)]
            for p, q, wf, af in legs:
                P = p + (q - p) * np.linspace(0, 1, 900)[:, None]
                xy, z = b.cam.project(P)
                x, y = np.clip(xy[:, 0].astype(int), 0, W - 1), np.clip(xy[:, 1].astype(int), 0, H - 1)
                from linien import _spans
                for i, j in _spans(z <= b.B.depth[y, x] + 0.004):
                    if j - i > 6:
                        b.pen.gesture(xy[i:j], width * wf, b.pen.red, a * af, wob=0.18, start=0.8, end=0.6)
        self.after.append(f)

    def huelle(self, pts):
        """Mask of the convex hull of 3D points in the picture."""
        from scipy.spatial import ConvexHull
        q = self.P(pts)
        q = q[ConvexHull(q).vertices]
        im = Image.new("L", (self.cam.w, self.cam.h), 0)
        ImageDraw.Draw(im).polygon([tuple(p) for p in q], fill=255)
        return np.asarray(im) > 0

    def lichtbahn(self, a, b, staerke=0.75, a_=0.5):
        """Shaft of light between two quadrilaterals: hatching and washes give way, pencil edges remain."""
        def f(s):
            m = gaussian_filter(self.huelle(np.concatenate([a, b])).astype(np.float32), 2 * self.u)
            s.dark = s.dark * (1 - staerke * m)
            s.B.lum = s.B.lum * (1 - m) + m * np.maximum(s.B.lum, 0.95)
            for p, q in zip(a, b):
                s.pen.graphite(s.P([p, q]), 1.7, a_, over=4)
        self.before.append(f)

    def tusche(self, pts3, width=2.0, a=0.9, plate="fine", wob=0.7, **k):
        """Free ink stroke through 3D points (not hidden by anything)."""
        self.after.append(lambda b: b.pen.gesture(b.P(pts3), width, getattr(b.pen, plate), a, wob=wob, **k))

    def glasmaske(self, m):
        """Silhouette of a transparent body where nothing stands in front of it."""
        H, W = self.B.obj.shape
        p, z = self.cam.project(m.V)
        im = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(im)
        for t in m.T.tolist():
            d.polygon([tuple(p[i]) for i in t], fill=255)
        return (np.asarray(im) > 0) & (self.B.depth > z.mean() - 0.002)

    @staticmethod
    def rope_r(m):
        return getattr(m, "_r", None) or 0.0022

    def _colour(self):
        o, B, u, paper = self.o, self.B, self.u, self.paper
        H, W = B.obj.shape
        D = np.zeros((H, W, 3), np.float32)
        lum = gaussian_filter(np.clip(B.lum, 0, 1.5), 5 * u)
        groups = {}
        for i, m in enumerate(self.meshes):
            p = self.pig.get(m.mat)
            if p and m.mat != "glas":
                groups.setdefault((p[0], p[1], m.mat), []).append(i)
        from linien import HELL
        lut = np.zeros(len(self.meshes) + 2, bool)
        for (pig, s, mat), idx in groups.items():
            lut[:] = False
            lut[idx] = True
            mask = lut[B.obj]
            mask &= gaussian_filter((gaussian_filter(mask.astype(np.float32), 3 * u) > 0.68).astype(np.float32), 5 * u) > 0.12  # wires stay bare
            bunt = [i for i in idx if self.meshes[i].name == "bunt"]  # … unless their colour matters
            if bunt:
                lut[:] = False
                lut[bunt] = True
                D += aq.wash(gaussian_filter(lut[B.obj].astype(np.float32), 1.2 * u) * 1.5, paper, aq.FARBE[pig], s * 1.5, wobble=1.5)
            if not mask.any():
                continue
            hell = HELL.get(mat, 0.8)
            rel = lum / hell
            hi = np.quantile(rel[mask], LICHT.get(mat, o["licht"]))  # the lightest passages stay paper
            D += aq.wash(np.where(mask, np.clip(0.5 + (hi - rel) * 6, 0, 1), 0), paper, aq.FARBE[pig], s, shift=(1.5, 1.5))
            deep = mask & (rel < min(0.55, np.quantile(rel[mask], 0.3)))
            if deep.mean() > 2e-5:
                D += aq.wash(gaussian_filter(deep.astype(np.float32), 2.5 * u), paper, aq.FARBE[pig], s * 0.75, edge=0.3)
        for i, m in enumerate(self.meshes):
            if m.mat != "glas" or m.name == "hohl":
                continue
            g = self.glasmaske(m).astype(np.float32)
            if g.sum() < 20:
                continue
            y, x = np.nonzero(g)
            r = max(np.ptp(x), np.ptp(y)) / 2
            pig, st = getattr(m, "pigment", ("blau", 0.5))
            # a crescent of colour on the side away from the light, a window left white
            sh = np.roll(g, (int(-0.42 * r), int(-0.42 * r)), (0, 1))
            D += aq.wash(np.clip(g - 0.9 * sh, 0, 1), paper, aq.FARBE[pig], st)
            D += aq.wash(g, paper, aq.FARBE[pig], st * 0.35, edge=0.3)
        for f in self.farbflaechen:
            D += f(self)
        if o["schatten"]:
            m = gaussian_filter((self.dark > 0.45).astype(np.float32), 5 * u) > 0.6  # not on wires and stilts
            D += aq.wash(gaussian_filter(m.astype(np.float32), 3 * u), paper, aq.FARBE["schatten"], o["schatten"], wobble=5, edge=0.4)
        return D
