"""
Turns the raw paintings into game files: python pipeline/illustrationen/ausgeben.py [ids …]

Nothing is masked: the drawings are "lifted off the paper". The paper colour is divided out and the drawing set on pure white, which
disappears because the interface lays every picture on the page with `multiply`. (Transparency would look the same at three times the
size: WebP stores alpha without loss or in visible steps.) Scenes that fill their sheet run out softly along the edges.
Writes public/illustrationen/plus/*.webp and index.json, and a contact sheet .shots/illustrationen/plus.jpg.
"""
import json
import math
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw
from scipy.ndimage import binary_dilation, binary_fill_holes, binary_opening, gaussian_filter, label, zoom

import motive as m
from malen import HERE
from zeichnen import ALL, GROUPS, bild

ROOT = HERE.parents[1]
OUT = ROOT / "public" / "illustrationen" / "plus"
SIZE = {"level": (1200, 900), "raum": (2400, 1200), "bild": (2560, 1440), "adele": (1200, 1200),
        "etappe": (2400, 1200), "brief": (1200, 1200), "einband": (900, 1200), "plan": (1200, 900)}
STRONGER = {"titel": 1.3}                    # drawn paler than the others: exponent on the light
KIND = {v["id"]: k for k, (g, *_) in GROUPS.items() for v in g}


def load(path):
    return np.asarray(Image.open(path).convert("RGB")).astype(np.float32) / 255


def level_paper(a):
    """Divides out the colour of the bare paper: a quadratic surface per channel through all pixels that look like paper."""
    h, w = a.shape[:2]
    s = a[::8, ::8]
    y, x = np.mgrid[0:s.shape[0], 0:s.shape[1]]
    x, y = x / s.shape[1] * 2 - 1, y / s.shape[0] * 2 - 1
    basis = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1).reshape(-1, 6)
    lum = s.mean(-1).ravel()
    ok = lum > np.percentile(lum, 97) - 0.05
    for _ in range(3):
        c = np.linalg.lstsq(basis[ok], s.reshape(-1, 3)[ok], rcond=None)[0]
        fit = basis @ c
        ok = np.abs(s.reshape(-1, 3) - fit).max(-1) < 0.02
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xx, yy = xx / w * 2 - 1, yy / h * 2 - 1
    paper = np.stack([np.ones_like(xx), xx, yy, xx * xx, xx * yy, yy * yy], -1) @ c.astype(np.float32)
    return np.clip(a / np.maximum(paper, 0.5), 0, 1)


# Pictures that were painted across the fold of an open sketchbook: columns the fold covers, in the raw picture.
FOLD = {"raum-werkstatt": (1274, 1289), "raum-dachboden": (1274, 1289), "raum-labor": (1274, 1289), "raum-sternwarte": (1273, 1289)}


# Scribble that looks like writing: polygons in the raw picture that are painted over with the tone around them. Belongs to the chosen take.
BLANK = {"level-54": [(1212, 310), (1331, 343), (1329, 366), (1212, 332)]}


def unfold(a, x0, x1, reach=8):
    """Bridges the fold: every pixel in the band is mixed from the two edges along the direction in which they match best."""
    L, R = a[:, x0 - 2:x0 + 1].mean(1), a[:, x1 - 1:x1 + 2].mean(1)
    h, n = len(L), x1 - x0
    t = (np.arange(n) + 0.5) / n
    y = np.arange(h)[:, None]
    best, out = np.full((h, n), np.inf), np.zeros((h, n, 3), np.float32)
    for s in range(-reach, reach + 1):
        l, r = np.clip(np.rint(y - s * t).astype(int), 0, h - 1), np.clip(np.rint(y + s * (1 - t)).astype(int), 0, h - 1)
        cost = gaussian_filter(np.abs(L[l] - R[r]).mean(-1), (3.5, 0)) + 0.0010 * abs(s)
        m = cost < best
        best[m] = cost[m]
        out[m] = (L[l] * (1 - t)[None, :, None] + R[r] * t[None, :, None])[m]
    a = a.copy()
    a[:, x0:x1] = out
    return a


def flat(id):
    """Raw picture → ink on pure white."""
    a = load(bild(id))
    if id in FOLD:                                               # the two pages of the book differ in tone as well
        m = sum(FOLD[id]) // 2
        return unfold(np.hstack([level_paper(a[:, :m]), level_paper(a[:, m:])]), *FOLD[id])
    a = level_paper(a)
    if id in BLANK:
        area = Image.new("L", a.shape[1::-1])
        ImageDraw.Draw(area).polygon(BLANK[id], fill=255)
        area = np.asarray(area) > 0
        a[area] = np.percentile(a[area], 75, axis=0)
    return a


def lift(a, floor=(0.022, 0.07)):
    """White-to-alpha → RGBA float. Below `floor` it is paper grain and disappears."""
    alpha = 1 - a.min(-1)
    soft = lambda v, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo) / (hi - lo), 0, 1))
    # Grain sits alone, faint pencil has darker neighbours. A pale wash is judged by its surroundings, or its edge would fray.
    k = np.maximum(soft(alpha, *floor) * np.clip((gaussian_filter(alpha, 1.6) - 0.012) / 0.02, 0, 1), soft(gaussian_filter(alpha, 5), 0.016, 0.05))
    # In washes the grain of the paper only costs bytes.
    calm = gaussian_filter(alpha, 1.2)
    even = 1 - np.clip(np.abs(alpha - calm) / 0.03, 0, 1)
    alpha = alpha + (calm - alpha) * even
    rgb = np.where(alpha[..., None] > 0.004, (a - (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.004), 1.0)
    alpha = alpha * k
    # Colour of nearly transparent pixels is noise: take it from the neighbourhood, compresses far better and never shows.
    w = np.clip(alpha, 0, 1)[..., None] + 1e-5
    soft = np.stack([gaussian_filter(rgb[..., i] * w[..., 0], 3) for i in range(3)], -1) / gaussian_filter(w[..., 0], 3)[..., None]
    t = np.clip(alpha / 0.12, 0, 1)[..., None]
    return np.dstack([np.clip(rgb * t + soft * (1 - t), 0, 1), alpha])


def specks(rgba, least=90):
    """Removes stray dots far away from the drawing."""
    mask = binary_dilation(rgba[..., 3] > 0.06, iterations=3)
    lab, n = label(mask)
    size = np.bincount(lab.ravel())
    drop = size < least * 4
    drop[0] = False
    rgba[..., 3] *= ~drop[lab]
    return rgba


def frame(rgba, ratio, margin=0.035):
    """Crops to the drawing and pads to the aspect ratio. Faint construction lines may be cut."""
    mask = binary_dilation(rgba[..., 3] > 0.3, iterations=2)
    lab, n = label(mask)
    size = np.bincount(lab.ravel())
    big = np.isin(lab, np.nonzero(size > 400)[0]) & (lab > 0)
    ys, xs = np.nonzero(big)
    h, w = rgba.shape[:2]
    pad = margin * max(xs.max() - xs.min(), ys.max() - ys.min())
    x0, x1, y0, y1 = xs.min() - pad, xs.max() + pad, ys.min() - pad, ys.max() + pad
    if (x1 - x0) / (y1 - y0) < ratio:
        d = ((y1 - y0) * ratio - (x1 - x0)) / 2
        x0, x1 = x0 - d, x1 + d
    else:
        d = ((x1 - x0) / ratio - (y1 - y0)) / 2
        y0, y1 = y0 - d, y1 + d
    x0, x1, y0, y1 = (round(v) for v in (x0, x1, y0, y1))
    out = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
    out[..., :3] = 1
    sx0, sy0, sx1, sy1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    out[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    # Where the sheet itself ended inside the frame, the lines run out softly.
    return out, (sx0 - x0, sy0 - y0, sx1 - x0, sy1 - y0)


def fade(rgba, box, px):
    x0, y0, x1, y1 = box
    h, w = rgba.shape[:2]
    X, Y = np.arange(w), np.arange(h)
    fx = np.clip(np.minimum(X - x0, x1 - 1 - X) / px, 0, 1)
    fy = np.clip(np.minimum(Y - y0, y1 - 1 - Y) / px, 0, 1)
    f = np.minimum.outer(fy, fx)
    rgba[..., 3] *= f * f * (3 - 2 * f)
    return rgba


def to_image(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def resize(im, size):
    """Premultiplied, so that no light fringes creep in."""
    if im.mode != "RGBA":
        return im.resize(size, Image.LANCZOS)
    return im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def paper(w, h, seed=1, tone=(236, 225, 199)):
    """Yellowed drawing paper: mottled, fibrous, darker towards the edges, a few foxing spots."""
    r = np.random.default_rng(seed)

    def noise(cell):
        n = r.normal(size=(h // cell + 3, w // cell + 3))
        return zoom(n, (h / (n.shape[0] - 2), w / (n.shape[1] - 2)), order=3)[:h, :w]

    v = 0.010 * noise(260) + 0.007 * noise(60) + 0.004 * noise(9) + 0.010 * gaussian_filter(r.normal(size=(h, w)), (0.6, 1.6))
    y, x = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / (0.10 * h)
    v -= 0.075 * np.exp(-e * 2.2) * (1 + 0.35 * noise(120))
    c = np.asarray(tone, np.float32) / 255
    a = c * (1 + v[..., None] * np.array([0.8, 1.0, 1.5]))
    for _ in range(26):
        cx, cy, rad = r.uniform(0, w), r.uniform(0, h), r.uniform(1.5, 7) * h / 1440
        d = np.hypot(x - cx, y - cy)
        a *= 1 - (0.13 * r.uniform(0.3, 1) * np.exp(-(d / rad) ** 2))[..., None] * np.array([0.4, 0.8, 1.2])
    return np.clip(a, 0, 1).astype(np.float32)


GRAIN = 1.0                                  # how much of the grain goes


def cover(id):
    """A closed book, cut out along its edge and upright in the middle of the sheet → RGBA. The construction lines around it go."""
    a = level_paper(load(bild(id)))
    book = binary_opening(binary_fill_holes(a.min(-1) < 0.72), iterations=9)
    lab, _ = label(book)
    book = lab == np.bincount(lab.ravel())[1:].argmax() + 1
    ys, xs = np.nonzero(book)
    # One pixel inside the contour, so that no light rim of paper shows on the dark background.
    alpha = np.clip((gaussian_filter(book.astype(np.float32), 1.6) - 0.55) / 0.35, 0, 1)
    pad = 4
    y0, y1, x0, x1 = ys.min() - pad, ys.max() + pad, xs.min() - pad, xs.max() + pad
    w, h = SIZE["einband"]
    # The grain of the leather is almost half of the bytes: only leather is smoothed, not the things on it, not seams and scratches.
    blur = lambda v, k: np.dstack([gaussian_filter(v[..., i], k) for i in range(3)])
    calm = blur(a, 2.4)
    leather = np.clip(2 - np.abs(blur(a, 4) - np.median(a[book], axis=0)).max(-1) / 0.09, 0, 1)
    even = 1 - np.clip(np.abs(gaussian_filter(a.mean(-1), 0.8) - calm.mean(-1)) / 0.05 - 0.75, 0, 1)
    a = a + (calm - a) * (GRAIN * leather * even)[..., None]
    im = to_image(np.dstack([a, alpha])[y0:y1, x0:x1])
    k = min(w / im.width, h / im.height)
    im = resize(im, (round(im.width * k), round(im.height * k)))
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(im, ((w - im.width) // 2, (h - im.height) // 2))
    return out


def produce(id):
    kind = KIND[id]
    if kind == "einband":
        return cover(id)
    a = flat(id) ** STRONGER.get(id, 1.0)
    w, h = SIZE[kind]
    rgba = lift(a)
    if kind in ("raum", "bild", "etappe"):
        return resize(to_image(fade(rgba, (0, 0, rgba.shape[1], rgba.shape[0]), 46)), (w, h))
    out, box = frame(specks(rgba), w / h)
    return resize(to_image(fade(out, box, 14)), (w, h))


def on_white(im):
    a = np.asarray(im).astype(np.float32) / 255
    return to_image(1 - a[..., 3:] * (1 - a[..., :3]))


def save(im, path, q=88):
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=q, method=6)                   # transparency, where there is any, without loss
    return path.stat().st_size


PAGE = (230, 234, 224)                     # --papier of the notebook


def contact(out, ids):
    rows, y = [], 0
    for k, c, ww in (("level", 5, 448), ("raum", 2, 1120), ("bild", 2, 1120), ("adele", 5, 448), ("etappe", 2, 1120), ("brief", 5, 448), ("einband", 5, 448), ("plan", 10, 224), ):
        g = [i for i in ids if KIND[i] == k]
        hh = round(ww * SIZE[k][1] / SIZE[k][0]) + 24
        for n, i in enumerate(g):
            rows.append((i, n % c * ww, y + n // c * hh, ww, hh - 24))
        y += math.ceil(len(g) / c) * hh
    s = Image.new("RGB", (2240, y), PAGE)
    d = ImageDraw.Draw(s)
    for i, x, yy, ww, hh in rows:
        f = OUT / f"{i}.webp"
        if not f.exists():
            continue
        if KIND[i] == "einband":
            s.paste((22, 28, 38), (x, yy, x + ww, yy + hh))
            c = resize(Image.open(f), (ww, hh))
            s.paste(c, (x, yy), c)
            c = resize(Image.open(f), (60, 80))                  # as small as on the button
            s.paste(c, (x + ww - 66, yy + 6), c)
            d.text((x + 6, yy + hh + 5), i, fill=(120, 40, 30))
            continue
        s.paste(ImageChops.multiply(resize(Image.open(f).convert("RGB"), (ww, hh)), Image.new("RGB", (ww, hh), PAGE)), (x, yy))
        d.text((x + 6, yy + hh + 5), i, fill=(120, 40, 30))
    out.parent.mkdir(parents=True, exist_ok=True)
    s.save(out, quality=90)


if __name__ == "__main__":
    want = sys.argv[1:] or list(ALL)
    for i in want:
        im = produce(i) if KIND[i] == "einband" else on_white(produce(i))
        print(f"{i}: {im.size} {save(im, OUT / f'{i}.webp') // 1024} KB", flush=True)
    index = {}
    for i, (v, *_) in ALL.items():
        f = OUT / f"{i}.webp"
        if f.exists():
            w, h = Image.open(f).size
            index[i] = {"datei": f.name, "breite": w, "hoehe": h, "alt": v["alt"], **({"alpha": True} if KIND[i] == "einband" else {})}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    second = lambda i: KIND[i] in ("etappe", "brief", "einband", "plan")
    contact(ROOT / ".shots" / "illustrationen" / "plus.jpg", [i for i in ALL if not second(i)])
    contact(ROOT / ".shots" / "illustrationen" / "band2.jpg", [i for i in ALL if second(i)])
    print(f"zusammen {sum(f.stat().st_size for f in OUT.rglob('*.webp')) / 1e6:.2f} MB, {len(index)} Bilder")
