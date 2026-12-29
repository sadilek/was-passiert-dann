"""
Building blocks shared by the rooms Labor and Sternwarte: curved surfaces, sweeps, laboratory glass, instruments, books, and
three texture sheets that keep the number of draw calls low:

  kit.glow    everything that shines by itself (dials, screens, liquids, bulbs), one emissive material
  kit.paper   everything printed or drawn (notes, labels, book spines, charts), one matt material
  palette     every untextured opaque `plain` material of the room, replaced by one material in finish()
"""
import math

import bpy  # must come before bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from lib import env, env_mat
from lib.env import B
from lib.env_mat import plain, tex

FONTS = "/System/Library/Fonts/Supplemental/"
HAND, CHALK, TYPE, SERIF, DIN = (FONTS + f for f in (
    "Bradley Hand Bold.ttf", "Chalkduster.ttf", "AmericanTypewriter.ttc", "Baskerville.ttc", "DIN Condensed Bold.ttf"))


def font(size, path=HAND, index=0):
    return ImageFont.truetype(path, max(4, round(size)), index=index)


def aged(img: Image.Image, seed=1, amount=1.0, edge=0.25) -> Image.Image:
    """Blotches, fibres and dark rims for paper things."""
    from scipy.ndimage import gaussian_filter
    a = np.asarray(img.convert("RGB"), np.float32) / 255
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)

    def f(s):
        g = gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), s)
        return (g - g.mean()) / (g.std() + 1e-6)
    m = min(w, h)
    k = 1 + amount * (0.025 * f(0.7) + 0.03 * f(m * 0.03) + 0.055 * f(m * 0.18))
    y, x = np.mgrid[0:h, 0:w]
    d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / m
    k *= 1 - edge * amount * np.exp(-d / 0.035)
    warm = np.array([1, 0.985, 0.95]) ** np.clip(amount * (1 + f(m * 0.1)), 0, 3)[..., None]
    return Image.fromarray((np.clip(a * k[..., None] * warm, 0, 1) * 255 + 0.5).astype(np.uint8))


def cached(path, source, fn):
    """Result of fn() kept in a file until the drawing script `source` changes (the drawings take longer than the room)."""
    import hashlib
    import pathlib
    import pickle
    sig = hashlib.sha1(pathlib.Path(source).read_bytes()).hexdigest()
    path = pathlib.Path(path)
    if path.exists():
        old, v = pickle.loads(path.read_bytes())
        if old == sig:
            return v
    v = fn()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pickle.dumps((sig, v)))
    return v


class Sheet:
    """Texture atlas that is filled while the room is being built. add() returns the UV rectangle (u0, v0, u1, v1)."""

    def __init__(self, r, name, size=4096, emission=0.0, rough=0.85, back=(0, 0, 0)):
        self.r, self.name, self.size, self.emission = r, name, size, emission
        self.img = Image.new("RGB", (size, size), back)
        self.rects = {}
        self.x = self.y = self.h = 0
        self.mat = plain(name, (0, 0, 0) if emission else (1, 1, 1), rough)
        self.mat["px"] = size
        self.mat["sheet"] = 1

    def add(self, key, img, pad=4):
        if key in self.rects:
            return self.rects[key]
        w, h = img.size
        if self.x + w + 2 * pad > self.size:
            self.x, self.y, self.h = 0, self.y + self.h, 0
        assert self.y + h + 2 * pad <= self.size, f"Bogen {self.name} ist voll bei {key}"
        x, y = self.x + pad, self.y + pad
        big = Image.new("RGB", (w + 2 * pad, h + 2 * pad))                       # bleed the border into the padding
        big.paste(img.resize((w + 2 * pad, h + 2 * pad)), (0, 0))
        big.paste(img, (pad, pad))
        self.img.paste(big, (x - pad, y - pad))
        self.x += w + 2 * pad
        self.h = max(self.h, h + 2 * pad)
        s = self.size
        self.rects[key] = (x / s, 1 - (y + h) / s, (x + w) / s, 1 - y / s)
        return self.rects[key]

    def color(self, rgb):
        """A flat swatch (linear colour 0…1, relative to the emission strength of the sheet)."""
        c = tuple(round(255 * (12.92 * v if v < 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)) for v in rgb)
        return self.add(("farbe", c), Image.new("RGB", (16, 16), c))

    def save(self):
        d = self.r.work / "tex"
        d.mkdir(parents=True, exist_ok=True)
        f = d / f"{self.name}.png"
        self.img.save(f, compress_level=2)
        nt = self.mat.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(str(f), check_existing=False)
        b = nt.nodes["Principled BSDF"]
        nt.links.new(n.outputs[0], b.inputs["Emission Color" if self.emission else "Base Color"])
        if self.emission:
            b.inputs["Emission Strength"].default_value = self.emission


class Local:
    """Local frame for furniture: x right, y up, z towards the viewer; placed at `origin`, turned by yaw."""

    def __init__(self, r, origin, yaw=0.0):
        self.r, self.o, self.yaw = r, Vector(origin), yaw
        self.m = Matrix.Translation(self.o) @ env.rot(yaw)

    def p(self, x, y, z):
        return self.m @ Vector((x, y, z))

    def box(self, name, lo, hi, mat, grain="x", bevel=0.003, lm="props", **k):
        c, s = (Vector(lo) + Vector(hi)) / 2, (Vector(hi) - Vector(lo)) / 2
        p = self.m @ c
        return self.r.box(name, p - s, p + s, mat, grain, bevel, lm, yaw=self.yaw, **k)

    def lathe(self, name, prof, mat, at, pitch=0, roll=0, **k):
        """roll=90 turns the axis towards the viewer."""
        o = self.r.lathe(name, prof, mat, (0, 0, 0), **k)
        o.data.transform(env.G2B @ self.m @ Matrix.Translation(Vector(at)) @ env.rot(0, pitch, roll) @ env.B2G)
        return o

    def tube(self, name, pts, rad, mat, **k):
        return self.r.tube(name, [self.p(*q) for q in pts], rad, mat, **k)


class Kit:
    def __init__(self, r, glow=4.0, glow_px=2048, paper_px=4096):
        self.r = r
        self.glow = Sheet(r, "leuchten", glow_px, emission=glow, rough=0.12)
        self.paper = Sheet(r, "papier", paper_px, back=(200, 190, 170))
        self.clear = plain("glas_labor", (0.80, 0.90, 0.88), 0.04, alpha=0.16)
        self.edge = plain("glas_rand", (0.78, 0.92, 0.90), 0.05, alpha=0.42)
        self.brown = plain("glas_braun", (0.20, 0.075, 0.018), 0.06, alpha=0.86)

    # ------------------------------------------------------------ uv helpers

    @staticmethod
    def uv(o):
        lay = o.data.uv_layers["UVMap"].data
        a = np.empty(len(lay) * 2, np.float32)
        lay.foreach_get("uv", a)
        return a.reshape(-1, 2), lay

    def to_sheet(self, o, sheet, rect):
        """Maps the object's UVs (0…1) into a rectangle of a sheet and gives it the sheet's material."""
        a, lay = self.uv(o)
        u0, v0, u1, v1 = rect
        a = np.clip(a, 0, 1) * [u1 - u0, v1 - v0] + [u0, v0]
        lay.foreach_set("uv", a.astype(np.float32).ravel())
        o.data.materials.clear()
        o.data.materials.append(sheet.mat)
        return o

    def shine(self, o):
        """Glowing things: visible and mirrored, but their light comes from a proper lamp (no fireflies, no shadow)."""
        o["lm"], o["cast"], o["nobake"] = "", 0, 1
        o.visible_shadow = o.visible_diffuse = False
        return o

    def glowing(self, o, rect):
        return self.shine(self.to_sheet(o, self.glow, rect))

    def lit(self, o, rgb):
        """Object in one glowing colour."""
        a, lay = self.uv(o)
        a[:] = 0.5
        lay.foreach_set("uv", a.ravel())
        return self.glowing(o, self.glow.color(rgb))

    # ------------------------------------------------------------- geometry

    def curved(self, name, f, w, h, nu, nv, mat, px=2048, lm="arch", dens=1.0, cuts=()):
        """
        Curved counterpart of Room.unique(): f(u, v) in metres → game point, normal = du × dv. cuts = [(point, normal)]:
        everything on the side the normal points to is removed.
        """
        r = self.r
        vs = [f(w * i / nu, h * j / nv) for j in range(nv + 1) for i in range(nu + 1)]
        fs, met, uv = [], [], []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                fs.append((a, a + 1, a + nu + 2, a + nu + 1))
                c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                met += [(w * p / nu, h * q / nv) for p, q in c]
                uv += [(p / nu, q / nv) for p, q in c]
        o = r.mesh(name, vs, fs, mat, uv, lm, True, sharp=180, dens=dens)
        m = o.data.uv_layers.new(name="Metres")
        m.data.foreach_set("uv", np.asarray(met, np.float32).ravel())
        for p, n in cuts:
            self.cut(o, p, n)
        s = px / max(w, h)
        O, U, V = Vector(f(0, 0)), Vector(f(w, 0)) - Vector(f(0, 0)), Vector(f(0, h)) - Vector(f(0, 0))
        r.uniques[name] = {"obj": o, "px": (round(w * s / 4) * 4, round(h * s / 4) * 4), "origin": O,
                           "u": U.normalized() if U.length else Vector((1, 0, 0)), "v": V.normalized(), "w": w, "h": h}
        return o

    @staticmethod
    def cut(o, *planes):
        """Removes what lies on the normal side of ALL given planes [(point, normal)] (one plane: a plain cut)."""
        bm = bmesh.new()
        bm.from_mesh(o.data)
        if isinstance(planes[0][0], (int, float)):
            planes = [planes]
        for p, n in planes:
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=B(p), plane_no=B(n), dist=1e-5)
        gone = [f for f in bm.faces if all((f.calc_center_median() - B(p)).dot(B(n)) > 0 for p, n in planes)]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bm.to_mesh(o.data)
        bm.free()

    def sweep(self, name, pts, up, profile, mat, closed=False, lm="arch", smooth=True, sharp=40, caps=True, **props):
        """
        Extrudes a closed 2D profile [(side, up)] along a path. up = constant vector or one per point ("away from the wall").
        UVs in metres: u along the path, v around the profile (grain runs along the path).
        """
        P = [Vector(p) for p in pts]
        n, k = len(P), len(profile)
        ups = [Vector(q) for q in up] if hasattr(up[0], "__len__") else [Vector(up)] * n
        size, vert = mat.get("size", 1.0), mat.get("grain", "u") == "v"
        per = [0.0]
        for a, b in zip(profile, [*profile[1:], profile[0]]):
            per.append(per[-1] + math.dist(a, b))
        vs, fs, uvs, run = [], [], [], [0.0]
        for i, p in enumerate(P):
            q0, q1 = P[(i - 1) % n if closed else max(0, i - 1)], P[(i + 1) % n if closed else min(n - 1, i + 1)]
            t = (q1 - q0).normalized()
            s = t.cross(ups[i]).normalized()
            u = s.cross(t).normalized()
            vs += [p + s * a + u * b for a, b in profile]
            run.append(run[-1] + (P[(i + 1) % n] - p).length)
        off = self.r.rng.random()
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for c in range(k):
                d = (c + 1) % k
                fs.append((i * k + c, i * k + d, j * k + d, j * k + c))
                q = [(run[i], per[c]), (run[i], per[c + 1]), (run[i + 1], per[c + 1]), (run[i + 1], per[c])]
                uvs += [((b / size + off, a / size + off) if vert else (a / size + off, b / size + off)) for a, b in q]
        if caps and not closed:
            for i, order in ((0, range(k - 1, -1, -1)), (n - 1, range(k))):
                fs.append([i * k + c for c in order])
                uvs += [(profile[c][0] / size + off, profile[c][1] / size + off) for c in order]
        o = self.r.mesh(name, vs, fs, mat, uvs, lm, smooth, sharp=sharp, **props)
        if lm:
            a = self._strips(profile, run, per, n if closed else n - 1, 0 if closed or not caps else 2)
            assert len(a) == len(o.data.loops), name
            o.data.uv_layers.new(name="LMUV", do_init=False).data.foreach_set("uv", a.ravel())
            o.data.uv_layers.active_index = 0
        if self.r._inside_out(o.data):
            o.data.flip_normals()
        return o

    @staticmethod
    def _strips(profile, run, per, m, caps, longest=2.5):
        """
        Lightmap UVs of a sweep: straight strips instead of the arcs and rings that an unwrapper makes of a moulding around
        a room (those fill only a twentieth of their rectangle). Cut every `longest` metres and at the edges of the profile.
        """
        k, gap = len(profile), 0.02 * max(run[m], per[-1])
        e = [Vector((b[0] - a[0], b[1] - a[1])) for a, b in zip(profile, [*profile[1:], profile[0]])]
        group, first = [0], [0]
        for c in range(1, k):
            if e[c].length > 1e-7 and e[c - 1].length > 1e-7 and abs(e[c - 1].angle_signed(e[c])) > 0.75:
                first.append(c)
            group.append(len(first) - 1)
        high = [(per[first[g + 1]] if g + 1 < len(first) else per[-1]) - per[first[g]] for g in range(len(first))]
        base = [sum(high[:g]) + gap * g - per[first[g]] for g in range(len(first))]
        row = sum(high) + gap * len(first)
        q, piece, x0 = [], 0, 0.0
        for i in range(m):
            if run[i + 1] - x0 > longest and run[i] > x0:
                piece, x0 = piece + 1, run[i]
            for c in range(k):
                y = piece * row + base[group[c]]
                q += [(run[i] - x0, y + per[c]), (run[i] - x0, y + per[c + 1]), (run[i + 1] - x0, y + per[c + 1]), (run[i + 1] - x0, y + per[c])]
        y = (piece + 1) * row
        lo = (min(p[0] for p in profile), min(p[1] for p in profile))
        for i in range(caps):
            q += [(p[0] - lo[0], p[1] - lo[1] + y) for p in (profile[::-1] if i == 0 else profile)]
            y += max(p[1] for p in profile) - lo[1] + gap
        a = np.array(q, np.float32)
        return a / (a.max() * 1.0001)

    @staticmethod
    def rect(w, h, bevel=0.0, base=0.0):
        """Profile for sweep(): board w wide, h high above `base`."""
        a, b = w / 2, base + h
        if not bevel:
            return [(-a, base), (a, base), (a, b), (-a, b)]
        c = bevel
        return [(-a, base), (a, base), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c)]

    @staticmethod
    def disc(rad, n=12):
        return [(rad * math.cos(6.28318 * i / n), rad * math.sin(6.28318 * i / n)) for i in range(n)]

    def ring(self, name, center, rad, thick, mat, axis=(0, 1, 0), n=48, k=10, lm="props", profile=None):
        """Torus or ring with any profile (side = along the axis, up = outwards)."""
        a = Vector(axis).normalized()
        e = a.orthogonal().normalized()
        g = a.cross(e)
        c = Vector(center)
        pts, up = [], []
        for i in range(n):
            w = 2 * math.pi * i / n
            q = e * math.cos(w) + g * math.sin(w)
            pts.append(c + q * rad)
            up.append(q)
        return self.sweep(name, pts, up, profile or self.disc(thick, k), mat, True, lm)

    def ball(self, name, center, rad, mat, lm="props", nu=32, nv=16, yaw=0, pitch=0, roll=0):
        """UV sphere with an equirectangular 0…1 mapping."""
        vs, fs, uv = [], [], []
        for j in range(nv + 1):
            t = math.pi * (j / nv - 0.5)
            for i in range(nu + 1):
                w = 2 * math.pi * i / nu
                vs.append((rad * math.cos(t) * math.cos(w), rad * math.sin(t), -rad * math.cos(t) * math.sin(w)))
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                q = [(a, i, j), (a + 1, i + 1, j), (a + nu + 2, i + 1, j + 1), (a + nu + 1, i, j + 1)]
                q = q[1:] if j == 0 and False else q
                fs.append([x[0] for x in q])
                uv += [(x[1] / nu, x[2] / nv) for x in q]
        o = self.r.mesh(name, vs, fs, mat, uv, lm, True, center, yaw, pitch, roll, sharp=180)
        if self.r._inside_out(o.data):
            o.data.flip_normals()
        return o

    def rod(self, name, a, b, rad, mat, n=12, lm="props"):
        return self.r.tube(name, [a, b], rad, mat, lm, n, smooth_path=False)

    def helix(self, name, center, rad, pitch, turns, wire, mat, n=20, k=6, lm="props", axis="y", taper=0.0, start=0.0):
        """Coil. pitch = rise per turn, taper = change of radius per turn. axis 'y' upright, 'x'/'z' lying."""
        pts = []
        for i in range(int(turns * n) + 1):
            w = 2 * math.pi * i / n + start
            q = rad + taper * i / n
            a, b, h = q * math.cos(w), q * math.sin(w), pitch * i / n
            pts.append({"y": (a, h, b), "x": (h, a, b), "z": (a, b, h)}[axis])
        c = Vector(center)
        return self.r.tube(name, [c + Vector(p) for p in pts], wire, mat, lm, k, smooth_path=False)

    # ------------------------------------------------------------ paper things

    def picture(self, key, img, center, width, yaw=0.0, tilt=0.0, curl=0.004, seg=6, roll=0.0, lm="props", glow=False, bild=None, **k):
        """
        A drawn image on paper. img may be a PIL image or None if the key is on the sheet already. bild = id of a picture that
        the game may swap (docs/VARIANTEN.md); it gets its own texture instead of a place on the sheet.
        """
        if bild:
            f = self.r.work / "bilder" / f"{key}.png"
            f.parent.mkdir(parents=True, exist_ok=True)
            img.save(f)
            return self.r.image_plane(f"bild_{key}", f, center, width, normal_yaw=yaw, roll=roll, tilt=tilt, curl=curl, seg=seg, lm=lm, bild=bild)
        s = self.glow if glow else self.paper
        rect = s.rects[key] if img is None else s.add(key, img)
        h = width * (rect[3] - rect[1]) / (rect[2] - rect[0])
        vs, fs, uv = [], [], []
        for j in range(seg + 1):
            for i in range(seg + 1):
                x, y = i / seg * 2 - 1, j / seg * 2 - 1
                z = curl * (abs(x * y) ** 2.2 * 1.2 + 0.35 * abs(y) ** 3 + 0.10 * math.sin(3 * x + 2 * y))
                vs.append((x * width / 2, y * h / 2, z))
        for j in range(seg):
            for i in range(seg):
                a = j * (seg + 1) + i
                fs.append((a, a + 1, a + seg + 2, a + seg + 1))
                uv += [(i / seg, j / seg), ((i + 1) / seg, j / seg), ((i + 1) / seg, (j + 1) / seg), (i / seg, (j + 1) / seg)]
        m = Matrix.Rotation(math.radians(tilt), 4, "Z")
        o = self.r.mesh(f"bild_{key}", [m @ Vector(v) for v in vs], fs, s.mat, uv, lm, True, center, yaw, 0, roll, sharp=180, **k)
        return self.glowing(o, rect) if glow else self.to_sheet(o, s, rect)

    def label(self, key, img, at, rad, y, w, yaw=0.0, eps=0.0006, seg=6):
        """Label bent around an upright cylinder of radius rad standing at `at`; y = height of its centre."""
        rect = self.paper.add(key, img)
        h = w * (rect[3] - rect[1]) / (rect[2] - rect[0])
        a = w / rad
        vs, fs, uv = [], [], []
        for i in range(seg + 1):
            t = (i / seg - 0.5) * a
            vs += [((rad + eps) * math.sin(t), y + s * h / 2, (rad + eps) * math.cos(t)) for s in (-1, 1)]
        for i in range(seg):
            fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
            uv += [(i / seg, 0), ((i + 1) / seg, 0), ((i + 1) / seg, 1), (i / seg, 1)]
        return self.to_sheet(self.r.mesh(f"schild_{key}", vs, fs, self.paper.mat, uv, "props", True, at, yaw, sharp=180), self.paper, rect)

    def books(self, spines, x0, x1, y, z, depth=0.17, yaw=0.0, base=(0, 0, 0), lean=0.12, height=(0.19, 0.29)):
        """
        Row of leather and linen books from local x0 to x1 on a board. spines = keys of spine images on the paper sheet.
        yaw/base place the row in the room (the spines face +Z at yaw 0, their plane is z). Returns nothing.
        """
        r, x, last = self.r, x0, None
        M = Matrix.Translation(Vector(base)) @ env.rot(yaw)
        while True:
            k = r.rng.choice([s for s in spines if s != last])
            last = k
            rect = self.paper.rects[k]
            h = r.rng.uniform(*height)
            w = min(0.062, max(0.016, h * (rect[2] - rect[0]) / (rect[3] - rect[1])))
            if x + w > x1:
                break
            d = depth * r.rng.uniform(0.82, 1.0)
            tilt = 0.0
            if r.rng.random() < lean and x + w + h * 0.12 < x1:
                tilt = -r.rng.uniform(4, 8)
            zz = z - r.rng.uniform(0, 0.012)
            self._book(M, (x, y, zz), w, h, d, rect, tilt)
            x += w + 0.0008 + (h * math.sin(math.radians(-tilt)) if tilt else 0)
            if r.rng.random() < 0.05:
                x += r.rng.uniform(0.02, 0.07)

    def _book(self, M, at, w, h, d, rect, tilt=0.0, flat=False):
        """One closed book; spine towards local +Z with raised bands, pages recessed at the other three edges."""
        r = self.r
        vs, fs, uv, mi = [], [], [], []
        u0, v0, u1, v1 = rect
        n = 5
        # spine: slightly round
        arc = [(w * (i / n), 0.12 * w * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for yy in (0, h):
            vs += [(px, yy, pz) for px, pz in arc]
        for i in range(n):
            fs.append((i, i + 1, n + 2 + i, n + 1 + i))
            uv += [(u0 + (u1 - u0) * i / n, v0), (u0 + (u1 - u0) * (i + 1) / n, v0), (u0 + (u1 - u0) * (i + 1) / n, v1), (u0 + (u1 - u0) * i / n, v1)]
        c = 0.0022 if w > 0.012 else 0.0012
        e = 0.003
        q = (u0 + (u1 - u0) * 0.12, v0 + (v1 - v0) * 0.30)                        # a quiet spot of the leather
        g = self.paper.rects["seiten"]

        def box(lo, hi, page=False):
            i0 = len(vs)
            x0, y0, z0 = lo
            x1, y1, z1 = hi
            vs.extend([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
            for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)):
                fs.append(tuple(i0 + a for a in f))
                if page:
                    uv.extend([(g[0], g[1]), (g[2], g[1]), (g[2], g[3]), (g[0], g[3])] if f[0] != 0 or f[1] != 3 else
                              [(g[0], g[1]), (g[0], g[3]), (g[2], g[3]), (g[2], g[1])])
                else:
                    uv.extend([(q[0] + 0.0004 * a, q[1] + 0.0006 * b) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])
        box((0, 0, -d), (c, h, 0))
        box((w - c, 0, -d), (w, h, 0))
        box((c, e, -d + e), (w - c, h - e, -0.001), True)
        T = M @ Matrix.Translation(Vector(at)) @ Matrix.Translation((0, 0, 0)) @ Matrix.Rotation(math.radians(tilt), 4, "Z")
        o = r.mesh("buch", [T @ Vector(v) for v in vs], fs, self.paper.mat, uv, "props", True, sharp=30)
        return o

    def stack(self, spines, x, y, z, yaw=0.0, n=4, height=(0.20, 0.27)):
        """Books lying on top of each other. Returns the height of the top."""
        r = self.r
        for i in range(n):
            k = r.rng.choice(spines)
            rect = self.paper.rects[k]
            h = r.rng.uniform(*height) * (1 - 0.05 * i)
            w = min(0.055, max(0.018, h * (rect[2] - rect[0]) / (rect[3] - rect[1])))
            d = h * 0.7
            M = Matrix.Translation((x, y + w, z)) @ env.rot(yaw + r.rng.uniform(-14, 14)) @ Matrix.Translation((-h / 2, 0, d / 2)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")
            self._book(M, (0, 0, 0), w, h, d, rect)
            y += w + 0.0006
        return y

    # ------------------------------------------------------------ glass

    def _glass(self, name, prof, at, mat=None, n=24, **k):
        return self.r.glass(self.r.lathe(name, prof, mat or self.clear, at, n=n, lm=None, **k))

    def rim(self, at, rad, t=0.0016, y=0.0, n=20):
        """Thick bright lip of a vessel."""
        return self.r.glass(self.ring("glasrand", (at[0], at[1] + y, at[2]), rad, t, self.edge, n=n, k=5, lm=None))

    def liquid(self, prof, at, key, n=20):
        """Coloured liquid: profile from bottom to top, colours run along the profile of the gradient `key` on the glow sheet."""
        o = self.r.lathe("fluessigkeit", prof, self.glow.mat, at, n=n, lm=None)
        a, lay = self.uv(o)
        a[:, 1] /= max(1e-6, a[:, 1].max())
        a[:, 0] = 0.5
        lay.foreach_set("uv", a.ravel())
        return self.glowing(o, self.glow.rects[key])

    def gradient(self, key, low, high, line=None, px=(16, 128)):
        """Colour run of a liquid (linear colours, bottom → surface). `line` = bright meniscus colour."""
        w, h = px
        t = np.linspace(1, 0, h)[:, None]
        c = np.array(low) * (1 - t) + np.array(high) * t
        if line:
            k = np.exp(-((t - 0.66) / 0.02) ** 2)
            c = c * (1 - k) + np.array(line) * k
        c = np.clip(c, 0, 1)
        s = np.where(c < 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
        self.glow.add(key, Image.fromarray((np.repeat(s[:, None], w, 1) * 255 + 0.5).astype(np.uint8)))

    def erlenmeyer(self, at, r=0.05, h=0.13, fill=0.4, liq=None, stopper=False):
        nr, nh = r * 0.36, h * 0.72
        self._glass("kolben_e", [(0, 0.002), (r * 0.93, 0), (r, 0.006), (r * 0.98, 0.014), (nr, nh), (nr, h), (nr * 1.18, h + 0.002)], at)
        self.rim(at, nr * 1.16, y=h + 0.002)
        if liq:
            f = lambda y: r * 0.965 + (nr - r) * max(0, (y - 0.014) / (nh - 0.014))
            top = nh * fill
            self.liquid([(0, 0.004), (r * 0.92, 0.004), (r * 0.955, 0.012), (f(top) - 0.0015, top), (f(top) * 0.8, top - 0.0008), (0, top - 0.001)], at, liq)
        if stopper:
            self.cork((at[0], at[1] + h - 0.006, at[2]), nr * 0.95)

    def cork(self, at, r, h=0.022):
        self.r.lathe("korken", [(0, 0), (r * 0.94, 0), (r * 1.12, h), (0, h)], plain("kork", (0.42, 0.26, 0.14), 0.9), at, n=14)

    def round_flask(self, at, r=0.06, neck=0.09, nr=0.014, fill=0.5, liq=None, tilt=0.0):
        """at = centre of the ball."""
        t0 = math.acos(nr / r)
        prof = [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(-math.pi / 2, t0, 16)]
        prof[0] = (0, -r)
        top = prof[-1][1] + neck
        self._glass("kolben_r", [*prof, (nr, prof[-1][1] + 0.01), (nr, top), (nr * 1.25, top + 0.002)], at, roll=tilt, n=28)
        if not tilt:
            self.rim(at, nr * 1.22, y=top + 0.002, n=16)
        if liq:
            q = r * 0.965
            a1 = math.asin(max(-0.98, min(0.98, 2 * fill - 1)))
            lp = [(q * math.cos(a), q * math.sin(a)) for a in np.linspace(-math.pi / 2, a1, 12)]
            lp[0] = (0, -q)
            self.liquid([*lp, (lp[-1][0] * 0.85, lp[-1][1] - 0.0012), (0, lp[-1][1] - 0.0014)], at, liq, 24)
        return at[1] + top

    def beaker(self, at, r=0.035, h=0.09, fill=0.5, liq=None):
        self._glass("becher", [(0, 0.002), (r * 0.94, 0), (r, 0.006), (r, h), (r * 1.06, h + 0.002)], at)
        self.rim(at, r * 1.05, y=h + 0.002)
        if liq:
            t = h * fill
            self.liquid([(0, 0.004), (r * 0.92, 0.004), (r * 0.955, 0.01), (r * 0.955, t), (r * 0.8, t - 0.001), (0, t - 0.0012)], at, liq)

    def tube_rack(self, x, y, z, liqs, yaw=0.0, wood=None):
        """Wooden rack with test tubes."""
        r = self.r
        n = len(liqs)
        w = 0.032 * n + 0.03
        M = Matrix.Translation((x, y, z)) @ env.rot(yaw)
        wood = wood or plain("holz_hell", (0.35, 0.20, 0.10), 0.6)

        def b(lo, hi):
            c = (Vector(lo) + Vector(hi)) / 2
            p, s = M @ c, (Vector(hi) - Vector(lo)) / 2
            r.box("gestell", p - s, p + s, wood, "x", 0.002, "props", yaw=yaw)
        b((-w / 2, 0, -0.03), (w / 2, 0.012, 0.03))
        b((-w / 2, 0.085, -0.022), (w / 2, 0.094, 0.022))
        for s in (-1, 1):
            b((s * (w / 2 - 0.008) - 0.006, 0.012, -0.022), (s * (w / 2 - 0.008) + 0.006, 0.085, 0.022))
        for i, q in enumerate(liqs):
            p = M @ Vector(((i - (n - 1) / 2) * 0.032, 0.0125, 0))
            rr, h = 0.0085, 0.125
            pr = [(0, 0), (rr * 0.5, 0.001), (rr * 0.86, 0.004), (rr, 0.0085), (rr, h), (rr * 1.15, h + 0.001)]
            self._glass("reagenz", pr, p, n=14)
            self.rim(p, rr * 1.12, 0.0010, h + 0.001, 12)
            if q:
                key, f = q if isinstance(q, tuple) else (q, 0.5)
                t = h * f
                self.liquid([(0, 0.001), (rr * 0.5, 0.0018), (rr * 0.8, 0.005), (rr * 0.92, 0.009), (rr * 0.92, t), (0, t - 0.001)], p, key, 12)

    def bottle(self, at, r=0.028, h=0.10, kind="braun", liq=None, fill=0.55, label=None, yaw=0.0, stopper="glas"):
        """Reagent bottle with ground stopper. kind: braun | klar."""
        nr = r * 0.42
        body = [(0, 0.001), (r * 0.94, 0), (r, 0.005), (r, h * 0.60), (r * 0.93, h * 0.68), (nr, h * 0.80), (nr, h * 0.93), (nr * 1.3, h * 0.95), (nr * 1.3, h * 0.98)]
        g = self._glass("flasche", body, at, self.brown if kind == "braun" else self.clear, n=20)
        if kind != "braun":
            self.rim(at, nr * 1.3, 0.0016, h * 0.97, 14)
        if liq:
            t = h * fill
            self.liquid([(0, 0.003), (r * 0.9, 0.003), (r * 0.95, 0.008), (r * 0.95, min(t, h * 0.6)), (0, min(t, h * 0.6) - 0.001)], at, liq, 18)
        if stopper == "glas":
            self._glass("stopfen", [(nr * 0.8, h * 0.95), (nr * 0.95, h * 0.99), (nr * 1.5, h * 1.05), (nr * 1.5, h * 1.10), (nr, h * 1.13), (0, h * 1.13)], at,
                        self.brown if kind == "braun" else self.edge, n=14)
        elif stopper == "kork":
            self.cork((at[0], at[1] + h * 0.90, at[2]), nr * 0.98, h * 0.12 + 0.008)
        if label:
            self.label(*label, at, r, h * 0.32, r * 1.75, yaw)
        return g

    def carboy(self, at, r=0.19, h=0.52, fill=0.6, liq=None):
        """Big glass balloon."""
        f = [(0, 0.01), (0.55, 0.0), (0.86, 0.06), (0.98, 0.18), (1.0, 0.34), (0.95, 0.50), (0.78, 0.64), (0.45, 0.75), (0.20, 0.81), (0.17, 0.86), (0.17, 0.96), (0.22, 0.97), (0.22, 1.0)]
        self._glass("ballon", [(r * a, h * b) for a, b in f], at, n=36)
        self.rim(at, r * 0.215, 0.003, h * 0.985, 20)
        if liq:
            lp = [(r * a * 0.97, h * b + 0.004) for a, b in f if b <= fill]
            self.liquid([*lp, (lp[-1][0] * 0.9, lp[-1][1] - 0.002), (0, lp[-1][1] - 0.002)], at, liq, 32)

    # ------------------------------------------------------------ instruments

    def metals(self):
        """Textured metals and woods of both rooms (each one is a draw call per lightmap)."""
        return {
            "messing": tex("rust_coarse_01", size=0.5, tint=(1.45, 1.05, 0.48), sat=0.30, contrast=0.55, metal=1.0, rough=(0.42, 0.12), name="messing", px=512),
            "kupfer": tex("rust_coarse_01", size=0.45, tint=(1.60, 0.78, 0.46), sat=0.35, contrast=0.5, metal=1.0, rough=(0.36, 0.14), name="kupfer", px=512),
            "eisen": tex("rusty_metal_02", size=0.8, tint=(0.25, 0.24, 0.24), sat=0.3, rough=(0.7, 0.2), metal=0.8, name="eisen", px=512),
            "nussbaum": tex("walnut_veneer", size=0.8, tint=(0.60, 0.485, 0.40), sat=0.85, rough=(0.70, 0.10), name="nussbaum", px=1024),
        }

    def dial_image(self, size=256, lo=0, hi=10, step=1, minor=5, unit="", needle=0.5, red=None, face=(1.0, 0.62, 0.22), title="", sweep=240, dark=False):
        """Glowing face of a round instrument: light falls off to the rim like from a bulb behind the glass."""
        S = size * 3
        im = Image.new("RGB", (S, S), (0, 0, 0))
        y, x = np.mgrid[0:S, 0:S] / S - 0.5
        d = np.hypot(x, y)
        g = np.clip(0.75 - 1.1 * d ** 2 + 0.35 * np.exp(-((y + 0.33) ** 2 + x ** 2) / 0.03), 0, 1) * (0.03 if dark else 0.24)
        c = (np.clip(np.array(face)[None, None] * g[..., None], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
        im = Image.fromarray(c)
        dr = ImageDraw.Draw(im)
        ink = tuple(int(170 * v) for v in face) if dark else (16, 9, 5)
        C, R = S / 2, S * 0.42
        ang = lambda t: math.radians(90 + sweep / 2 - sweep * t)
        pt = lambda t, k: (C + R * k * math.cos(ang(t)), C - R * k * math.sin(ang(t)))
        if red:
            q = [pt(red[0] + (red[1] - red[0]) * i / 30, 0.98) for i in range(31)]
            dr.line(q, fill=(170, 24, 10), width=int(S * 0.035), joint="curve")
        n = round((hi - lo) / step)
        for i in range(n * minor + 1):
            t = i / (n * minor)
            big = i % minor == 0
            dr.line([pt(t, 1.0), pt(t, 0.86 if big else 0.93)], fill=ink, width=max(1, int(S * (0.012 if big else 0.006))))
            if big:
                v = lo + step * (i // minor)
                dr.text(pt(t, 0.70), f"{v:g}", font=font(S * 0.075, DIN), fill=ink, anchor="mm")
        dr.text((C, C + S * 0.19), unit, font=font(S * 0.09, SERIF), fill=ink, anchor="mm")
        if title:
            dr.text((C, C + S * 0.30), title, font=font(S * 0.055, DIN), fill=ink, anchor="mm")
        a = ang(needle)
        tip = (C + R * 0.92 * math.cos(a), C - R * 0.92 * math.sin(a))
        tail = (C - R * 0.22 * math.cos(a), C + R * 0.22 * math.sin(a))
        dr.line([tail, tip], fill=(200, 40, 16) if dark else (10, 6, 4), width=int(S * 0.014))
        dr.ellipse([C - S * 0.035, C - S * 0.035, C + S * 0.035, C + S * 0.035], fill=(10, 7, 5))
        dr.ellipse([0, 0, S - 1, S - 1], outline=(6, 4, 3), width=int(S * 0.03))
        return im.resize((size, size), Image.LANCZOS)

    def dial(self, key, img, at, rad, yaw=0.0, bezel=None, depth=0.03, roll=0.0):
        """Round instrument on a panel: at = centre on the panel surface, facing yaw."""
        r = self.r
        rect = self.glow.add(key, img)
        m = Matrix.Translation(Vector(at)) @ env.rot(yaw, 0, roll)
        n = 32
        vs = [(0, 0, depth * 0.72)] + [(rad * 0.93 * math.cos(6.28318 * i / n), rad * 0.93 * math.sin(6.28318 * i / n), depth * 0.72) for i in range(n)]
        fs = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        uv = [c for i in range(n) for c in ((0.5, 0.5), *((0.5 + 0.5 * math.cos(6.28318 * j / n), 0.5 + 0.5 * math.sin(6.28318 * j / n)) for j in (i, i + 1)))]
        self.glowing(r.mesh("skala", [m @ Vector(v) for v in vs], fs, self.glow.mat, uv, None), rect)
        prof = [(rad * 0.98, 0), (rad * 1.04, 0.002), (rad * 1.04, depth * 0.6), (rad * 1.0, depth * 0.95), (rad * 0.93, depth), (rad * 0.905, depth * 0.94), (rad * 0.905, depth * 0.70)]
        q = m @ env.rot(0, 0, 90)
        o = r.lathe("fassung", prof, bezel or self.metals()["messing"], (0, 0, 0), n=36)
        o.data.transform(env.G2B @ q @ env.B2G)
        return o

    def jewel(self, at, rgb, rad=0.012, yaw=0.0, off=False):
        """Indicator lamp with a faceted glass cap."""
        m = Matrix.Translation(Vector(at)) @ env.rot(yaw) @ env.rot(0, 0, 90)
        c = self.r.lathe("fassung", [(rad * 1.35, 0), (rad * 1.35, rad * 0.35), (rad * 1.05, rad * 0.5), (rad, rad * 0.5)], plain("chrom", (0.55, 0.55, 0.54), 0.25, 1.0), n=14)
        c.data.transform(env.G2B @ m @ env.B2G)
        j = self.r.lathe("leuchte", [(rad, rad * 0.4), (rad * 0.95, rad * 1.0), (rad * 0.6, rad * 1.5), (0, rad * 1.7)], self.glow.mat, n=10, lm=None)
        j.data.transform(env.G2B @ m @ env.B2G)
        self.lit(j, tuple(v * (0.02 if off else 0.6) for v in rgb))

    def valve(self, at, h=0.10, r=0.018, warm=1.0):
        """Glowing radio valve, standing on `at`."""
        x, y, z = at
        dark = plain("bakelit", (0.020, 0.014, 0.011), 0.32)
        self.r.lathe("sockel", [(0, 0), (r * 0.98, 0), (r * 0.98, h * 0.20), (r * 0.8, h * 0.23), (0, h * 0.23)], dark, at, n=14)
        self._glass("roehre", [(r * 0.86, h * 0.21), (r, h * 0.32), (r, h * 0.78), (r * 0.8, h * 0.92), (r * 0.25, h * 0.98), (0, h)], at, n=16)
        self.r.lathe("anode", [(r * 0.50, h * 0.34), (r * 0.50, h * 0.70)], plain("anode", (0.05, 0.05, 0.055), 0.55, 0.7), at, n=8)
        self.lit(self.r.lathe("glut", [(0, h * 0.28), (r * 0.16, h * 0.28), (r * 0.16, h * 0.80), (0, h * 0.80)], self.glow.mat, at, n=6, lm=None), (1.0 * warm, 0.36 * warm, 0.06 * warm))
        self.lit(self.r.lathe("glut2", [(r * 0.56, h * 0.31), (r * 0.62, h * 0.33), (r * 0.56, h * 0.35)], self.glow.mat, at, n=10, lm=None), (0.9 * warm, 0.26 * warm, 0.03 * warm))
        self.r.lathe("getter", [(r * 0.80, h * 0.905), (r * 0.26, h * 0.968), (0, h * 0.985)], plain("getter", (0.30, 0.29, 0.28), 0.12, 1.0), at, n=14)

    # -------------------------------------------------------------- finish

    def finish(self):
        """Writes the sheets and merges all untextured opaque materials into one palette. Call last in build()."""
        r = self.r
        self.glow.save()
        self.paper.save()
        pal, order = {}, []
        N = 16
        obs = [o for o in r.scene.objects if o.type == "MESH" and not o.get("asset") and o.name not in r.uniques]
        todo = []
        for o in obs:
            for k, s in enumerate(o.material_slots):
                m = s.material
                if m is None or m.get("sheet") or m.get("asset") or m.node_tree is None:
                    continue
                if any(n.type == "TEX_IMAGE" for n in m.node_tree.nodes):
                    continue
                b = m.node_tree.nodes.get("Principled BSDF")
                if b is None or b.inputs["Alpha"].default_value < 1 or b.inputs["Emission Strength"].default_value > 0 and max(b.inputs["Emission Color"].default_value[:3]) > 0:
                    if b is None or b.inputs["Alpha"].default_value < 1 or m.name in ("glut_hell",) or m.get("keep"):
                        continue
                if m.name not in pal:
                    pal[m.name] = len(order)
                    order.append(b)
                todo.append((o, k, m.name))
        if not order:
            return
        assert len(order) <= N * N, "Palette voll"
        cell = 8
        diff, orm = np.zeros((N * cell, N * cell, 3), np.uint8), np.zeros((N * cell, N * cell, 3), np.uint8)
        srgb = lambda v: 12.92 * v if v < 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
        for i, b in enumerate(order):
            y, x = divmod(i, N)
            q = np.s_[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell]
            diff[q] = [round(255 * srgb(min(1, v))) for v in b.inputs["Base Color"].default_value[:3]]
            orm[q] = [255, round(255 * b.inputs["Roughness"].default_value), round(255 * b.inputs["Metallic"].default_value)]
        d = r.work / "tex"
        Image.fromarray(diff).save(d / "palette_diff.png")
        Image.fromarray(orm).save(d / "palette_orm.png")
        mat = plain("palette", (1, 1, 1), 0.5)
        mat["px"], mat["sheet"] = N * cell * 2, 1                     # ×2: the exporter halves the roughness map
        nt = mat.node_tree
        bs = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(d / "palette_diff.png"), check_existing=False)
        nt.links.new(t.outputs[0], bs.inputs["Base Color"])
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(d / "palette_orm.png"), check_existing=False)
        t.image.colorspace_settings.name = "Non-Color"
        s = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t.outputs[0], s.inputs[0])
        nt.links.new(s.outputs[1], bs.inputs["Roughness"])
        nt.links.new(s.outputs[2], bs.inputs["Metallic"])
        for o, k, name in todo:
            me = o.data
            i = pal[name]
            y, x = divmod(i, N)
            c = ((x + 0.5) / N, 1 - (y + 0.5) / N)
            n = len(me.polygons)
            mi, lt = np.empty(n, np.int32), np.empty(n, np.int32)
            me.polygons.foreach_get("material_index", mi)
            me.polygons.foreach_get("loop_total", lt)
            a, lay = self.uv(o)
            a[np.repeat(mi, lt) == k] = c
            lay.foreach_set("uv", a.ravel())
            me.materials[k] = mat
        env.log(f"Palette: {len(order)} Farben, Bögen: Leuchten {self.glow.y + self.glow.h} px, Papier {self.paper.y + self.paper.h} px")


def spine_images(kit, titles, seed=3, px=330):
    """Draws book spines (leather and linen with gold titles 'title|subtitle') onto the paper sheet, returns their keys."""
    import random
    rng = random.Random(seed)
    cloth = [(74, 26, 20), (26, 44, 40), (40, 30, 22), (24, 32, 54), (96, 62, 28), (58, 20, 34), (34, 48, 28), (110, 88, 58), (30, 26, 26), (128, 40, 24)]
    keys = []
    g = Image.new("RGB", (64, 24), (196, 178, 140))
    d = ImageDraw.Draw(g)
    for i in range(24):
        v = rng.randint(-26, 14)
        d.line([(0, i), (64, i)], fill=(196 + v, 178 + v, 140 + v))
    kit.paper.add("seiten", g)
    for i, t in enumerate(titles):
        c = cloth[(i * 3 + seed) % len(cloth)]
        w = rng.choice((44, 52, 60, 70, 82))
        im = Image.new("RGB", (px * 2, w * 2), c)                            # drawn lying, turned upright below
        d = ImageDraw.Draw(im)
        gold = rng.choice(((206, 164, 82), (190, 150, 76), (214, 190, 140)))
        W, H = im.size
        style = i % 3
        for x in ((0.05, 0.075, 0.90, 0.925) if style == 0 else (0.04, 0.17, 0.80, 0.94) if style == 1 else (0.06, 0.92)):
            d.line([(W * x, 0), (W * x, H)], fill=gold, width=4)
        if style == 1:                                                         # raised bands and a title field
            for x in (0.17, 0.36, 0.60, 0.80):
                d.rectangle([W * x - 7, 0, W * x + 7, H], fill=tuple(int(v * 1.35) for v in c))
                d.line([(W * x + 8, 0), (W * x + 8, H)], fill=tuple(int(v * 0.5) for v in c), width=3)
            d.rectangle([W * 0.375, 0, W * 0.585, H], fill=tuple(int(v * 0.45) for v in c))
        a, _, b = t.partition("|")
        mid = 0.48
        room = W * (0.52 if style != 1 else 0.20)
        z = min(H * (0.40 if b else 0.55), 1.9 * room / max(4, len(a)))
        d.text((W * mid, H * (0.36 if b else 0.5)), a, font=font(z, SERIF), fill=gold, anchor="mm")
        if b:
            d.text((W * mid, H * 0.70), b, font=font(min(z * 0.7, 2.0 * room / max(4, len(b))), SERIF, 2), fill=gold, anchor="mm")
        d.text((W * 0.86, H * 0.5), rng.choice(("*", "I", "II", "V", "Z", "+")), font=font(H * 0.34, SERIF), fill=gold, anchor="mm")
        im = aged(im.resize((px, w), Image.LANCZOS), 40 + i, 1.5, 0.30).rotate(-90, expand=True)
        k = f"ruecken{i}"
        kit.paper.add(k, im)
        keys.append(k)
    return keys
