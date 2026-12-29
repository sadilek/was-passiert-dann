"""
Pen and pencil. Lines become gestures: broken at corners, slightly bowed and trembling, pressed harder on the shaded side, lifted
at the end, sometimes restated. Hatching follows the form: evenly spaced strokes traced through the direction field of the surface.
"""
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

from geo import A
from linien import resample, smooth

SS = 3  # supersampling of the ink plates


class Plate:
    """One layer of strokes (coverage 0…1), drawn supersampled."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.im = Image.new("L", (w * SS, h * SS), 0)
        self.d = ImageDraw.Draw(self.im)

    def stroke(self, p, r, a=1.0):
        """p (n, 2) centre line, r (n,) half widths in pixels, a = strength of the ink."""
        if len(p) < 2:
            return
        t = np.gradient(p, axis=0)
        n = np.stack([-t[:, 1], t[:, 0]], 1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        r = np.maximum(r, 0.12)[:, None]
        q = np.concatenate([p + n * r, (p - n * r)[::-1]]) * SS
        f = int(255 * min(1, max(0, a)))
        self.d.polygon([tuple(v) for v in q.tolist()], fill=f)
        for i in (0, -1):
            e, s = p[i] * SS, float(r[i, 0]) * SS
            if s > 1:
                self.d.ellipse([e[0] - s, e[1] - s, e[0] + s, e[1] + s], fill=f)

    def dot(self, x, y, r, a=1.0, rng=None):
        rng = rng or np.random.default_rng(int(x * 7 + y * 13))
        t = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        k = r * (1 + 0.16 * rng.normal(size=14))
        self.d.polygon([((x + kk * math.cos(b)) * SS, (y + kk * math.sin(b)) * SS) for b, kk in zip(t, k)], fill=int(255 * a))

    def fill(self, pts, a=1.0):
        self.d.polygon([(x * SS, y * SS) for x, y in pts], fill=int(255 * a))

    def array(self):
        return np.asarray(self.im.resize((self.w, self.h), Image.BOX), dtype=np.float32) / 255


def wander(rng, n, step, wave):
    """Smooth 1D noise, about unit amplitude, correlation length `wave` pixels."""
    k = max(4, int(n * step / wave) + 4)
    c = rng.normal(size=k)
    x = np.linspace(0.5, k - 2.5, n) + rng.uniform(0, 0.4)
    i = np.floor(x).astype(int)
    f = x - i
    g = lambda j: c[np.clip(j, 0, k - 1)]
    f2, f3 = f * f, f * f * f
    return 0.5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * f + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * f2 + (3 * g(i) - g(i - 1) - 3 * g(i + 1) + g(i + 2)) * f3)


class Pen:
    def __init__(self, w, h, seed=1, scale=1.0):
        self.u = scale  # 1 = picture 1600 wide
        self.rng = np.random.default_rng(seed)
        self.ink, self.fine, self.pencil, self.red = Plate(w, h), Plate(w, h), Plate(w, h), Plate(w, h)
        self.w, self.h = w, h

    # -------------------------------------------------- single gesture
    def gesture(self, p, width, plate=None, a=1.0, wob=1.0, over=0.0, start=0.55, end=0.12, press=None, taper=26):
        """Draws one stroke along p. over = how far straight ends run past the corner."""
        rng, u = self.rng, self.u
        plate = plate or self.ink
        p = A(p)
        L = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
        if L < 1.5:
            return
        step = 2.0
        if over > 0 and L > 14 * u:
            t0, t1 = p[0] - p[min(4, len(p) - 1)], p[-1] - p[-min(5, len(p))]
            o0, o1 = rng.uniform(0, over) ** 1.0, rng.uniform(0, over)
            p = np.concatenate([[p[0] + t0 / max(np.linalg.norm(t0), 1e-9) * o0], p, [p[-1] + t1 / max(np.linalg.norm(t1), 1e-9) * o1]])
            L += o0 + o1
        q, pr = resample(p, step, None if press is None else np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(press)), press)[:, None])
        n = len(q)
        if n < 3:
            q, pr = np.linspace(p[0], p[-1], 4), None
            n = 4
        t = np.gradient(q, axis=0)
        nn = np.stack([-t[:, 1], t[:, 0]], 1) / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        s = np.linspace(0, 1, n)
        k = min(1.0, L / (160 * u))
        off = wander(rng, n, step, 85 * u) * 0.75 * k + wander(rng, n, step, 22 * u) * 0.24 * min(1, L / (40 * u))
        off += np.sin(np.pi * s) * rng.normal() * 1.1 * min(1.6, L / (300 * u)) + (s - 0.5) * rng.normal() * 0.7 * k
        q = q + nn * (off * wob * u)[:, None]
        w = width * u * (1 + 0.17 * wander(rng, n, step, 60 * u) + 0.06 * wander(rng, n, step, 12 * u))
        if pr is not None:
            w = w * pr[:, 0]
        d = s * L
        tl = min(taper * u, L * 0.4)
        ease = lambda x: np.sin(np.clip(x, 0, 1) * np.pi / 2)
        w = w * (start + (1 - start) * ease(d / (tl * 0.55))) * (end + (1 - end) * ease((L - d) / tl))
        plate.stroke(q, w / 2, a)

    # -------------------------------------------------- feature lines
    def draw(self, ls, sun2=(-0.6, -0.8), width=dict(kontur=4.4, kante=2.7, fein=1.8), zref=None, restate=0.3, over=6.0, depth_fade=0.0, gap=5.0):
        """ls: linien.Line list. sun2: direction to the light in the picture (y down)."""
        rng, u = self.rng, self.u
        sun2 = A(sun2) / np.linalg.norm(sun2)
        order = sorted(ls, key=lambda l: -l.z)
        for l in order:
            xy = l.xy
            closed = getattr(l, "closed", False)
            # a small halo where a line dives under something nearer
            g = int(gap * u / 2 * rng.uniform(0.3, 1.1))
            if len(xy) > 6 * g + 6:
                xy = xy[(g if l.cut[0] else 0):len(xy) - (g if l.cut[1] else 0)]
            o = l.out[:len(xy)] if len(l.out) >= len(xy) else None
            xy = smooth(xy, 2 if l.kind != "kante" else 1, closed)
            f = 1.0
            if zref and depth_fade:
                f = float(np.clip((zref / l.z) ** depth_fade, 0.3, 1.5))
            base = width[l.kind] * l.w * f
            strength = float(np.clip(0.72 + 0.28 * f, 0.4, 1))
            for a, b in self._pieces(xy, closed):
                p = xy[a:b]
                L = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
                if L < 3 * u:
                    continue
                press = None
                if o is not None and l.kind != "fein" and len(o) >= b:
                    ln = np.linalg.norm(o[a:b], axis=1)
                    sh = -(o[a:b] @ sun2) / np.maximum(ln, 1e-6) * (ln > 0.05)
                    press = np.clip(1.0 + 0.42 * smooth(sh[:, None], 6)[:, 0], 0.55, 1.5)
                turn = self._bend(p)
                straight = turn < 0.25
                if closed and a == 0 and b == len(xy):  # ring: begin anywhere, ends overlap
                    k = rng.integers(0, len(p) - 1)
                    e = int(rng.uniform(4, 12) * u)
                    q = np.concatenate([p[k:-1], p[:k + 1], p[k + 1:k + 1 + e]])
                    pr = None if press is None else np.concatenate([press[k:-1], press[:k + 1], press[k + 1:k + 1 + e]])
                    if len(q) >= 3:
                        self.gesture(q, base, self.ink, strength, wob=0.8 if L > 200 * u else 0.45, press=pr, start=0.35)
                    continue
                ov = over * u if straight and l.kind != "fein" else 0
                ov *= min(1, L / (90 * u)) * (0.5 if l.cut != (False, False) else 1)
                self._long(p, base, strength, press, ov, 1.0 if straight else 0.7)
                if l.kind == "kontur" and L > 70 * u and rng.random() < restate:
                    i, j = sorted(rng.uniform(0, 1, 2))
                    if j - i < 0.35:
                        i, j = max(0, i - 0.25), min(1, j + 0.25)
                    q = p[int(i * (len(p) - 1)):int(j * (len(p) - 1)) + 1]
                    if len(q) > 8:
                        t = q[-1] - q[0]
                        nn = A([-t[1], t[0]]) / max(np.linalg.norm(t), 1e-9)
                        self.gesture(q + nn * rng.choice([-1, 1]) * rng.uniform(1.6, 3.2) * u, base * 0.42, self.ink, strength * 0.8, wob=1.5, over=ov * 1.6, start=0.2)

    def _long(self, p, base, strength, press, ov, wob):
        """Long lines are set down again on the way, as a hand has to."""
        rng, u = self.rng, self.u
        L = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
        if L < 420 * u or rng.random() < 0.25:
            self.gesture(p, base, self.ink, strength, wob=wob, over=ov, press=press)
            return
        n = len(p)
        c = int(n * rng.uniform(0.35, 0.65))
        lap = int(rng.uniform(-3, 9) * u)
        pr = (lambda s: None if press is None else press[s])
        a, b = slice(0, min(n, c + max(lap, 0) + 1)), slice(c - min(lap, 0), n)
        self.gesture(p[a], base, self.ink, strength, wob=wob, over=ov, press=pr(a), end=0.2)
        self.gesture(p[b] + rng.normal(size=2) * 0.7 * u, base, self.ink, strength, wob=wob, over=ov, press=pr(b), start=0.4)

    @staticmethod
    def _bend(p):
        k = max(1, len(p) // 12)
        q = p[::k]
        t = np.diff(q, axis=0)
        a = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
        return float(np.ptp(a)) if len(a) > 1 else 0.0

    @staticmethod
    def _pieces(xy, closed, ang=38):
        """Splits at corners."""
        n = len(xy)
        if n < 8:
            return [(0, n)]
        k = 3
        a = xy[k:-k] - xy[:-2 * k]
        b = xy[2 * k:] - xy[k:-k]
        c = (a * b).sum(1) / np.maximum(np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1), 1e-9)
        turn = np.degrees(np.arccos(np.clip(c, -1, 1)))
        cut, i = [0], 0
        while i < len(turn):
            if turn[i] > ang:
                j = i
                while j < len(turn) and turn[j] > ang:
                    j += 1
                cut.append(int(i + np.argmax(turn[i:j])) + k)
                i = j
            i += 1
        cut.append(n - 1)
        return [(a, b + 1) for a, b in zip(cut, cut[1:]) if b - a >= 2]

    # -------------------------------------------------- hatching
    def hatch(self, B, cam, meshes, tone, layers=((0.40, 0, 12.0, 7.5, 2.0), (0.66, 52, 11.0, 7.0, 1.7), (0.86, -38, 9.0, 6.0, 1.6)), maxlen=150, ground_tone=1.0,
              keep=None):
        """
        tone: darkness 0…1 per pixel. layers: (threshold, angle against the form direction, wide spacing, narrow spacing, width).
        """
        u, rng = self.u, self.rng
        H, W = tone.shape
        ok = B.obj != -1
        nohatch = np.array([m.hatch <= 0 for m in meshes] + [False, False])  # index −2 = ground
        ok &= ~nohatch[B.obj]
        if keep is not None:
            ok &= keep
        gain = np.array([m.hatch for m in meshes] + [ground_tone, 1.0])
        tone = tone * gain[B.obj]
        # direction field in the picture for both tangent axes
        e = 1e-3 * np.maximum(B.depth, 0.05)
        p0, _ = cam.project(B.pos)
        T1 = B.hat
        T2 = np.cross(B.nrm, B.hat)
        d1 = (cam.project(B.pos + T1 * e[..., None])[0] - p0)
        d2 = (cam.project(B.pos + T2 * e[..., None])[0] - p0)
        # foreshortened surfaces: rotated layers are mixed in the surface, not in the picture
        patch = B.patch
        nrm = B.nrm
        for li, (th, ang, wide, narrow, width) in enumerate(layers):
            c, s = math.cos(math.radians(ang)), math.sin(math.radians(ang))
            D = d1 * c + d2 * s
            D = D / np.maximum(np.linalg.norm(D, axis=-1, keepdims=True), 1e-9)
            level = np.clip((tone - th) / max(1e-6, 1 - th), 0, 1)
            sp = (wide + (narrow - wide) * np.sqrt(level)) * u
            # ragged edge: threshold wavers over the picture
            n = gaussian_filter(rng.normal(size=(H // 4 + 1, W // 4 + 1)), 5)
            n = np.kron(n / n.std(), np.ones((4, 4)))[:H, :W] * 0.035
            on = ok & (tone > th + n)
            self._layer(on, D, sp, patch, nrm, tone, th, width, maxlen * u)

    def _layer(self, on, D, sp, patch, nrm, tone, th, width, maxlen):
        rng, u = self.rng, self.u
        H, W = on.shape
        occ = np.zeros((H, W), bool)
        ys, xs = np.nonzero(on[::3, ::3])
        if len(ys) == 0:
            return
        order = rng.permutation(len(ys))
        seeds = [(float(xs[i] * 3 + 1), float(ys[i] * 3 + 1)) for i in order]
        Dx, Dy = D[..., 0], D[..., 1]
        step = 3.0
        half = maxlen / 2 / step
        discs = {}

        def disc(r):
            if r not in discs:
                y, x = np.mgrid[-r:r + 1, -r:r + 1]
                discs[r] = x * x + y * y <= (r + 0.3) ** 2
            return discs[r]

        def trace(x, y, sign, pid, jitter):
            pts = []
            xi, yi = int(x), int(y)
            dx, dy = float(Dx[yi, xi]) * sign, float(Dy[yi, xi]) * sign
            lim = half * jitter
            while len(pts) < lim:
                x += dx * step
                y += dy * step
                xi, yi = int(x), int(y)
                if not (0 <= xi < W and 0 <= yi < H) or patch[yi, xi] != pid or occ[yi, xi]:
                    break
                if not on[yi, xi]:
                    if rng.random() < 0.55:
                        break
                pts.append((x, y))
                ex, ey = float(Dx[yi, xi]), float(Dy[yi, xi])
                if ex * dx + ey * dy < 0:
                    ex, ey = -ex, -ey
                if ex * dx + ey * dy < 0.6:
                    break
                dx, dy = ex, ey
            return pts

        def try_seed(x, y):
            xi, yi = int(x), int(y)
            if not (0 <= xi < W and 0 <= yi < H) or not on[yi, xi] or occ[yi, xi]:
                return None
            pid = patch[yi, xi]
            j = rng.uniform(0.55, 1.15)
            a, b = trace(x, y, 1, pid, j), trace(x, y, -1, pid, j)
            p = b[::-1] + [(x, y)] + a
            if len(p) < 4:
                return None
            for (px, py) in p[::1]:
                r = max(1, int(sp[int(py), int(px)] * 0.86))
                x0, y0 = int(px) - r, int(py) - r
                k = disc(r)
                sx, sy = max(0, -x0), max(0, -y0)
                ex, ey = min(2 * r + 1, W - x0), min(2 * r + 1, H - y0)
                if ex > sx and ey > sy:
                    occ[y0 + sy:y0 + ey, x0 + sx:x0 + ex] |= k[sy:ey, sx:ex]
            return p

        strokes = []
        for s in seeds:
            p = try_seed(*s)
            if p is None:
                continue
            q = [p]
            strokes.append(p)
            while q:
                c = q.pop(0)
                for frac in (0.5, 0.2, 0.8):
                    i = int(frac * (len(c) - 1))
                    x, y = c[i]
                    xi, yi = int(x), int(y)
                    nx, ny = -float(Dy[yi, xi]), float(Dx[yi, xi])
                    g = float(sp[yi, xi]) * rng.uniform(0.95, 1.12)
                    for sg in (1, -1):
                        r = try_seed(x + nx * g * sg, y + ny * g * sg)
                        if r:
                            q.append(r)
                            strokes.append(r)
        for p in strokes:
            p = A(p)
            m = tone[np.clip(p[:, 1].astype(int), 0, H - 1), np.clip(p[:, 0].astype(int), 0, W - 1)]
            w = width * (0.8 + 0.55 * float(np.clip((m.mean() - th) / max(1e-6, 1 - th), 0, 1)))
            if rng.random() < 0.5:
                p = p[::-1]
            self.gesture(p, w, self.fine, rng.uniform(0.78, 0.98), wob=0.75, start=0.6, end=0.1, taper=34)

    # -------------------------------------------------- pencil and drafting marks
    def graphite(self, p, width=1.6, a=0.55, wob=0.6, over=0):
        self.gesture(p, width, self.pencil, a, wob=wob, over=over * self.u, start=0.8, end=0.5)

    def axis(self, p, q, dash=(34, 7, 5, 7), a=0.6, width=1.6):
        """Dash-dot centre line."""
        p, q, u = A(p), A(q), self.u
        L = np.linalg.norm(q - p)
        t, i = 0.0, 0
        while t < L:
            e = min(L, t + dash[i % 4] * u * self.rng.uniform(0.85, 1.15))
            if i % 2 == 0 and e - t > 1.5:
                self.graphite([p + (q - p) * t / L, p + (q - p) * e / L], width, a, 0.3)
            t, i = e, i + 1

    def measure(self, p, q, off=0, tick=9, a=0.9, width=1.7):
        """Dimension line with slanted ticks, in thin ink."""
        p, q, u = A(p), A(q), self.u
        d = (q - p) / np.linalg.norm(q - p)
        n = A([-d[1], d[0]])
        P, Q = p + n * off * u, q + n * off * u
        self.gesture([P - d * 7 * u, Q + d * 7 * u], width, self.fine, a, wob=0.6)
        for s, o in ((P, p), (Q, q)):
            k = (d + n) / math.sqrt(2) * tick * u
            self.gesture([s - k, s + k], width * 1.5, self.fine, a, wob=0.2, start=0.7, end=0.5)
            if abs(off) > 12:
                sg = math.copysign(1, off)
                self.gesture([o + n * sg * 7 * u, s + n * sg * 6 * u], width * 0.75, self.fine, a * 0.8, wob=0.4)
