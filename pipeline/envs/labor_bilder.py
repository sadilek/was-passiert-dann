"""Everything written and drawn in the laboratory: blackboard, labels, dials, the calculator's paper tape, notes."""
import math
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from lib.env_draw import Sheet

from raeume3_kit import CHALK, DIN, HAND, SERIF, TYPE, aged, font

OUT = pathlib.Path(__file__).resolve().parents[1] / "work" / "envs" / "labor" / "bilder"


def note(name, w, h, lines, paper=(226, 214, 184), ink=(30, 40, 82), px=3.2, seed=3, draw=None, **k):
    """Hand-written note: lines = [(x, y, text, size)]."""
    s = Sheet(w, h, px, paper=paper, ink=ink, seed=seed, wobble=0.5)
    for x, y, t, z in lines:
        s.text(x, y, t, z)
    if draw:
        draw(s)
    return Image.open(s.save(OUT / f"{name}.jpg", **{"folds": (0, 1), "age": 1.0, **k})).convert("RGB")


def blackboard():
    s = Sheet(420, 220, 5.0, paper=(27, 38, 37), ink=(226, 229, 222), seed=21, wobble=0.9)
    c = lambda x, y, t, z=11, **k: s.text(x, y, t, z, font=CHALK, **k)
    c(14, 9, "Nr. 13  Licht um die Ecke", 12.5)
    s.line([(14, 27), (196, 25)], 1.2)
    # lamp, two mirrors, photocell
    s.line([(24, 92), (52, 92), (52, 108), (24, 108)], 1.2, close=True)
    c(26, 111, "Laser", 9)
    s.line([(52, 100), (128, 100)], 1.0)
    s.line([(118, 112), (140, 88)], 2.4)
    s.line([(128, 100), (128, 58)], 1.0)
    s.line([(118, 70), (140, 46)], 2.4)
    s.line([(128, 58), (196, 58)], 1.0)
    s.line([(196, 48), (206, 48), (206, 68), (196, 68)], 1.2, close=True)
    c(186, 71, "Auge", 9)
    for x, y in ((92, 100), (128, 76), (164, 58)):
        d = (4, 0) if y != 76 else (0, -4)
        s.line([(x - d[0] - d[1], y - d[1] - d[0]), (x + d[0], y + d[1]), (x - d[0] + d[1], y - d[1] + d[0])], 1.0)
    s.circle(128, 100, 13, 0.8, 200, 180, 230)
    s.circle(128, 100, 13, 0.8, 200, 230, 270)
    c(107, 84, "a", 8)
    c(134, 84, "a", 8)
    c(24, 130, "Einfall = Ausfall", 13)
    c(24, 147, "(bei Winkeln. Nicht bei mir.)", 9, a=200)
    # the famous formula
    c(240, 12, "E = m c", 20)
    c(334, 8, "2", 11)
    c(352, 20, "c: Kaffee", 9)
    # integral
    s.curve(lambda t: (246 + 260 * (0.5 - t) ** 5 + 6 * (0.5 - t), 48 + 34 * t + 90 * (t - 0.5) ** 7), width=1.5)
    c(258, 56, "Kater dt  =  Sofa", 13)
    # plan with a hole
    for i, (t, x) in enumerate((("Kerze", 228), ("Schnur", 278), ("???", 339), ("BUMM", 376))):
        c(x, 104, t, 11)
    for x in (265, 322, 363):
        s.line([(x, 111), (x + 9, 111)], 1.0)
        s.line([(x + 6, 108), (x + 10, 111), (x + 6, 114)], 1.0)
    s.curve(lambda t: (347 + 14 * math.cos(6.9 * t), 111 + 11 * math.sin(6.9 * t)), width=1.3)
    c(290, 132, "Schritt 3: noch offen", 8.5, a=210)
    s.curve(lambda t: (332 + 8 * t, 131 - 8 * t), width=0.7)
    # calculation that got out of hand
    rows = ("7 x 13 = 91", "91 - 90 = 1", "1 = fast 0", "=> passt")
    for i, t in enumerate(rows):
        c(24, 164 + 12 * i, t, 9.5, a=225)
    s.line([(106, 163), (106, 212)], 0.8)
    # half wiped derivation, and next to it the reason
    for i, t in enumerate(("F = q ( E + v x B )", "U = R I  +  Übermut", "div B = 0   (schade)")):
        c(118, 164 + 14 * i, t, 9.5, a=120)
    c(262, 160, "NICHT", 26)
    c(262, 186, "WISCHEN!", 26)
    s.line([(262, 214), (404, 211)], 2.0)
    s.line([(266, 217), (396, 215)], 1.4)
    f = OUT / "tafel.jpg"
    s.save(f, folds=(0, 0), age=0.35)
    a = np.asarray(Image.open(f).convert("RGB"), np.float32) / 255
    h, w = a.shape[:2]
    rng = np.random.default_rng(5)
    base = np.array([27, 38, 37]) / 255
    ink = np.clip((a - base).mean(-1) / 0.62, 0, 1)
    grain = gaussian_filter(rng.standard_normal((h, w)), 1.1)
    grain /= grain.std()
    ink *= np.clip(0.78 + 0.33 * grain, 0.12, 1)                                    # chalk skips over the pores
    # old lessons: clouds of dust, swiped with the sponge in long arcs
    y, x = np.mgrid[0:h, 0:w] / w
    dust = np.zeros((h, w), np.float32)
    for i in range(34):
        cx, cy, r = rng.uniform(-0.2, 1.2), rng.uniform(-0.9, 1.4), rng.uniform(0.25, 1.1)
        d = np.abs(np.hypot(x - cx, y - cy) - r)
        dust += rng.uniform(0.02, 0.055) * np.clip(1 - d / rng.uniform(0.02, 0.05), 0, 1) ** 0.6
    n = gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), 60)
    dust *= 1 + 0.6 * n / n.std()
    wipe = np.exp(-(((x - 0.40) / 0.115) ** 2 + ((y - 0.44) / 0.045) ** 2) ** 2)      # the wiped spot
    smear = gaussian_filter(ink, (6, 45))
    ink = ink * (1 - 0.86 * wipe) + smear * wipe * 1.2
    dust += 0.10 * wipe + 0.5 * gaussian_filter(ink, 9)
    v = np.clip(dust * (0.85 + 0.15 * grain), 0, 0.5)[..., None]
    out = base * (1 - v) + np.array([0.74, 0.78, 0.76]) * v
    k = ink[..., None]
    out = out * (1 - k) + np.array([0.90, 0.92, 0.88]) * k
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(f, quality=95)
    return f


def enamel(text, sub="", w=300, h=90, back=(228, 220, 196), ink=(26, 24, 22), rim=(26, 24, 22), seed=1, size=0.46):
    """Small enamelled or engraved sign with two screws."""
    im = Image.new("RGB", (w * 2, h * 2), back)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, 2 * w - 9, 2 * h - 9], outline=rim, width=5)
    f = font(h * 2 * size * (0.8 if sub else 1), DIN)
    y = h * (0.80 if sub else 1.0)
    d.text((w, y + 0.05 * h), text, font=f, fill=ink, anchor="mm")
    if sub:
        d.text((w, h * 1.50), sub, font=font(h * 0.42, DIN), fill=ink, anchor="mm")
    for x in (26, 2 * w - 26):
        d.ellipse([x - 9, h - 9, x + 9, h + 9], fill=(90, 76, 50))
        d.line([x - 6, h - 4, x + 6, h + 4], fill=(40, 32, 20), width=3)
    return aged(im.resize((w, h), Image.LANCZOS), seed, 1.2, 0.35)


def bottle_label(text, seed=1, w=170, h=100):
    im = Image.new("RGB", (w * 2, h * 2), (222, 206, 168))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, 2 * w - 11, 2 * h - 11], outline=(120, 40, 30), width=5)
    ls = text.split("\n")
    z = min(0.62 * 2 * h / len(ls), 1.65 * 2 * w / max(len(t) for t in ls))
    for i, t in enumerate(ls):
        d.text((w, h + (i - (len(ls) - 1) / 2) * z * 0.95), t, font=font(z), fill=(34, 32, 60), anchor="mm")
    return aged(im.resize((w, h), Image.LANCZOS), seed, 1.4, 0.4)


def periodic():
    """Periodic table, personal edition."""
    cols, rows, c = 11, 6, 118
    W, H = cols * c + 80, rows * c + 210
    im = Image.new("RGB", (W, H), (214, 200, 166))
    d = ImageDraw.Draw(im)
    d.text((W / 2, 56), "PERIODENSYSTEM", font=font(66, DIN), fill=(40, 34, 30), anchor="mm")
    d.text((W / 2, 108), "der Dinge, die man im Haus hat", font=font(30, SERIF, 2), fill=(70, 50, 40), anchor="mm")
    col = {"a": (150, 62, 42), "b": (42, 96, 98), "c": (186, 134, 52), "d": (92, 104, 72), "e": (120, 100, 84)}
    cells = {
        (0, 0): ("Mu", "Murmel", "a"), (10, 0): ("Ka", "Kater", "b"),
        (0, 1): ("Hz", "Holz", "a"), (1, 1): ("Ng", "Nagel", "a"), (6, 1): ("Kf", "Kaffee", "c"), (7, 1): ("Te", "Tee", "c"), (8, 1): ("Zu", "Zucker", "c"), (9, 1): ("Kr", "Krümel", "c"), (10, 1): ("Ru", "Ruhe", "b"),
        (0, 2): ("Me", "Messing", "a"), (1, 2): ("Sd", "Schnur", "a"), (2, 2): ("Kn", "Knoten", "d"), (3, 2): ("Sr", "Schraube", "d"), (4, 2): ("Ue", "übrig", "d"), (5, 2): ("Fe", "Feder", "d"), (6, 2): ("Lm", "Leim", "e"), (7, 2): ("Fk", "Fleck", "e"), (8, 2): ("St", "Staub", "e"), (9, 2): ("Fu", "Fussel", "e"), (10, 2): ("Pa", "Pause", "b"),
        (0, 3): ("Kp", "Kupfer", "a"), (1, 3): ("Gl", "Glas", "a"), (2, 3): ("Sp", "Splitter", "d"), (3, 3): ("Ol", "Öl", "d"), (4, 3): ("Rs", "Rost", "d"), (5, 3): ("Kl", "Klebe", "d"), (6, 3): ("Pf", "Pfusch", "e"), (7, 3): ("Id", "Idee", "e"), (8, 3): ("Zw", "Zwirbel", "e"), (9, 3): ("Wt", "Watte", "e"), (10, 3): ("Sf", "Schlaf", "b"),
        (0, 4): ("Bm", "Bumm", "a"), (1, 4): ("Zi", "Zisch", "a"), (3, 4): ("Q", "Qualm", "d"), (4, 4): ("Au", "Autsch", "d"), (5, 4): ("Vb", "Verband", "d"), (7, 4): ("Xy", "keine\nAhnung", "e"),
    }
    y0 = 150
    for (x, y), (sy, nm, k) in cells.items():
        a, b = 40 + x * c, y0 + y * c
        d.rectangle([a + 3, b + 3, a + c - 4, b + c - 4], fill=col[k], outline=(40, 34, 30), width=3)
        d.text((a + 10, b + 8), str(1 + x + 11 * y), font=font(18, DIN), fill=(232, 222, 196))
        d.text((a + c / 2, b + c * 0.45), sy, font=font(54, SERIF), fill=(240, 230, 204), anchor="mm")
        for i, t in enumerate(nm.split("\n")):
            d.text((a + c / 2, b + c * (0.80 if "\n" not in nm else 0.74) + 17 * i), t, font=font(20, DIN), fill=(236, 226, 200), anchor="mm")
    d.text((40 + 1.1 * c, y0 + 5.35 * c), "Ka: edel. Reagiert mit nichts und niemandem.", font=font(34), fill=(44, 44, 84), anchor="lm")
    return aged(im.filter(ImageFilter.GaussianBlur(0.6)), 8, 1.2, 0.35)


def crt(size=512):
    """Oscilloscope screen: the measured signal has ears."""
    S = size * 2
    y, x = np.mgrid[0:S, 0:S] / S - 0.5
    d = np.hypot(x, y)
    base = np.clip(0.16 - 0.30 * d ** 2, 0, 1) * (d < 0.5)
    im = Image.new("L", (S, S), 0)
    dr = ImageDraw.Draw(im)
    for i in range(1, 10):
        p = S * i / 10
        dr.line([(p, 0), (p, S)], fill=46, width=2)
        dr.line([(0, p), (S, p)], fill=46, width=2)
    grid = np.asarray(im, np.float32) / 255
    im = Image.new("L", (S, S), 0)
    dr = ImageDraw.Draw(im)
    pts = [(-0.5, 0.10), (-0.40, 0.10), (-0.37, 0.05), (-0.34, 0.14), (-0.31, 0.10), (-0.20, 0.10), (-0.19, -0.04), (-0.165, -0.20), (-0.10, -0.10), (0.0, -0.12), (0.06, -0.20), (0.085, -0.04),
           (0.09, 0.10), (0.20, 0.10), (0.24, 0.02), (0.27, -0.10), (0.30, -0.13), (0.335, -0.10), (0.33, -0.04), (0.35, 0.10), (0.5, 0.10)]
    dr.line([((a + 0.5) * S, (b + 0.5) * S) for a, b in pts], fill=255, width=7, joint="curve")
    t = np.asarray(im, np.float32) / 255
    t = gaussian_filter(t, 2.2)
    v = np.clip(1.25 * t + 1.5 * gaussian_filter(t, 14) + 0.7 * gaussian_filter(t, 40), 0, 1.4)
    c = base[..., None] * np.array([0.05, 0.55, 0.50]) + grid[..., None] * np.array([0.0, 0.25, 0.22]) * (d < 0.5)[..., None] + v[..., None] * np.array([0.10, 0.95, 0.80])
    c *= (d < 0.5)[..., None]
    return Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)


def lampfield(cols=14, rows=5, size=(560, 200), seed=4):
    """Panel of small lamps behind a grid, some of them lit."""
    w, h = size[0] * 2, size[1] * 2
    rng = random.Random(seed)
    a = np.zeros((h, w, 3), np.float32) + np.array([0.004, 0.006, 0.006])
    y, x = np.mgrid[0:h, 0:w]
    for i in range(cols):
        for j in range(rows):
            cx, cy = (i + 0.5) * w / cols, (j + 0.5) * h / rows
            on = rng.random() < 0.42
            c = np.array([0.05, 0.85, 0.72]) if rng.random() < 0.28 else np.array([1.0, 0.46, 0.10])
            d = np.hypot(x - cx, y - cy) / (0.30 * h / rows)
            a += (c * (1.0 if on else 0.035))[None, None] * (np.clip(1.6 - d, 0, 1) ** 0.6 * (d < 1.1))[..., None]
            if on:
                a += c[None, None] * 0.10 * np.exp(-(d / 2) ** 2)[..., None]
    return Image.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize(size, Image.LANCZOS)


def tape():
    """What the calculator printed over night."""
    w, h = 90, 1800
    im = Image.new("RGB", (w, h), (226, 218, 194))
    d = ImageDraw.Draw(im)
    rng = random.Random(3)
    words = {5: "VIELLEICHT", 14: "EHER NICHT", 22: "FRAGEN SIE", 23: "SPAETER", 33: "VIELLEICHT", 41: "42 (?)", 52: "WO IST", 53: "ADELE", 64: "HALLO?", 75: "VIELLEICHT"}
    for i in range(86):
        t = words.get(i) or "".join(rng.choice("01") for _ in range(9))
        d.text((w / 2, 20 + i * 20.5), t, font=font(14, TYPE), fill=(50, 40, 60) if i in words else (110, 100, 110), anchor="mm")
    for i in range(0, h, 14):
        for x in (6, w - 7):
            d.ellipse([x - 2, i, x + 2, i + 4], fill=(120, 108, 90))
    return aged(im, 2, 0.6, 0.1)


def incident():
    s = Sheet(150, 110, 3.6, paper=(206, 176, 62), ink=(26, 20, 18), seed=31, wobble=0.3)
    s.line([(5, 5), (145, 5), (145, 105), (5, 105)], 1.4, close=True, straight=True)
    s.text(75, 20, "TAGE OHNE VORFALL", 13, font=DIN, anchor="mm")
    s.line([(12, 30), (138, 30)], 0.8, straight=True)
    s.text(38, 66, "14", 42, font=HAND, anchor="mm", a=170)
    s.line([(14, 80), (62, 52)], 2.0)
    s.line([(16, 54), (60, 82)], 2.0)
    s.text(86, 66, "3", 42, font=HAND, anchor="mm", a=170)
    s.line([(70, 80), (102, 52)], 2.0)
    s.text(122, 66, "0", 48, font=HAND, anchor="mm")
    s.text(75, 96, "(heute zählt nicht)", 10, font=HAND, anchor="mm")
    return Image.open(s.save(OUT / "vorfall.jpg", folds=(0, 0), age=1.3, stains=2)).convert("RGB")


def coil(s):
    """Blueprint of the coil in the corner: torus, windings, pickle jars as capacitors and an umbrella as the other pole."""
    P = lambda *q: s.d.polygon([(x * s.s, y * s.s) for x, y in q], fill=0)                          # wipes what lies behind
    ell = lambda x, y, rx, ry, t0=0.0, t1=1.0, **k: s.curve(lambda t: (x + rx * math.cos(2 * math.pi * (t0 + (t1 - t0) * t)), y + ry * math.sin(2 * math.pi * (t0 + (t1 - t0) * t))), **k)
    s.line([(6, 6), (194, 6), (194, 199), (6, 199)], 0.7, close=True)
    X = 100
    s.dash((X, 24), (X, 186), 0.25, 130)
    # primary, rear halves
    for k in range(4):
        for o in (0, 1.6):
            ell(X, 136 + 7 * k + o, 27, 5.5, 0.5, 1.0, width=0.45, a=170)
    # secondary
    P((X - 11, 60), (X + 11, 60), (X + 11, 160), (X - 11, 160))
    for x in (X - 11, X + 11):
        s.line([(x, 60), (x, 160)], 0.55)
    for k in range(47):
        s.curve(lambda t, y=62 + 2.06 * k: (X - 11 + 22 * t, y + 1.8 * math.sin(math.pi * t)), n=16, width=0.34, a=215)
    for k in range(4):
        for o in (0, 1.6):
            ell(X, 136 + 7 * k + o, 27, 5.5, 0.0, 0.5, width=0.55)
    # torus
    q = [(X + 38 * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), 46 + 13.5 * math.copysign(abs(math.sin(a)) ** 0.8, math.sin(a))) for a in (2 * math.pi * i / 80 for i in range(81))]
    P(*q)
    s.d.line([(x * s.s, y * s.s) for x, y in q], fill=235, width=round(0.9 * s.s), joint="curve")
    ell(X, 41.5, 15, 3.6, width=0.7)
    for k in range(1, 7):                                          # shading along the belly
        ell(X, 46, 38 - 1.1 * k, 13.5 - 1.5 * k, 0.04 + 0.018 * k, 0.40 - 0.03 * k, width=0.26, a=165)
    s.line([(X - 5, 59.5), (X + 5, 59.5), (X + 5, 63), (X - 5, 63)], 0.5, close=True)
    # socket and plank
    for lo, hi, w in (((62, 163), (138, 171), 0.7), ((18, 171), (182, 178), 0.8)):
        P(lo, (hi[0], lo[1]), hi, (lo[0], hi[1]))
        s.line([lo, (hi[0], lo[1]), hi, (lo[0], hi[1])], w, close=True)
    for k in range(54):
        s.line([(20 + 3 * k, 177.6), (22.6 + 3 * k, 171.6)], 0.2, 120)
    # pickle jars, joined by a wire
    for k in range(3):
        x = 24 + 13 * k
        s.line([(x - 4.6, 171), (x - 4.6, 149), (x - 3, 146.5), (x + 3, 146.5), (x + 4.6, 149), (x + 4.6, 171)], 0.55)
        s.line([(x - 3.6, 146.5), (x - 3.6, 143.5), (x + 3.6, 143.5), (x + 3.6, 146.5)], 0.55)
        s.line([(x, 143.5), (x, 137)], 0.5)
        s.circle(x, 136, 1.4, 0.5)
        ell(x, 155, 4.6, 1.0, 0, 0.5, width=0.35, a=170)
        for g, (dx, dy) in enumerate(((-1.6, 161), (1.4, 164), (-0.6, 167.5))):                    # still two gherkins in the first
            if k == 0 and g < 2:
                ell(x + dx, dy, 1.3, 3.0, width=0.4, a=200)
    for k in range(2):
        s.curve(lambda t, x=24 + 13 * k: (x + 13 * t, 136 + 4.5 * math.sin(math.pi * t)), width=0.4)
    s.curve(lambda t: (50 + 23 * t, 136 + 26 * t * t - 9 * math.sin(math.pi * t)), width=0.5)
    # umbrella
    U, V = 166, 100
    top = lambda t: (U - 25 + 50 * t, V - 17 * math.sin(math.pi * t) ** 0.8)
    s.curve(top, width=0.8)
    for k in range(5):
        s.curve(lambda t, a=U - 25 + 10 * k: (a + 10 * t, V - 2.6 * math.sin(math.pi * t)), n=16, width=0.55)
    for k in range(1, 5):
        s.curve(lambda t, a=U - 25 + 10 * k: (U + (a - U) * t, V - 17 + 17 * t ** 1.9), n=20, width=0.35, a=180)
    s.line([(U, V - 17), (U, V - 22)], 0.7)
    s.line([(U, V - 2), (U, 164)], 0.9)
    s.curve(lambda t: (U + 4 - 4 * math.cos(math.pi * t), 164 + 5 * math.sin(math.pi * t)), n=20, width=0.9)
    s.curve(lambda t: (U - 1 + 16 * t, 158 + 24 * t - 4 * math.sin(math.pi * t)), width=0.4)
    for k in range(3):
        s.line([(177 + 1.6 * k, 183 + 2 * k), (185 - 1.6 * k, 183 + 2 * k)], 0.5)
    # the reason for the umbrella
    for sd, (x1, y1), w in ((3, (162, 79), 0.8), (7, (147, 86), 0.55), (5, (180, 66), 0.45)):
        rng, x0, y0 = random.Random(sd), 138.5, 47
        q = [(x0 + (x1 - x0) * k / 7 + (rng.uniform(-3.6, 3.6) if 0 < k < 7 else 0), y0 + (y1 - y0) * k / 7 + (rng.uniform(-3.6, 3.6) if 0 < k < 7 else 0)) for k in range(8)]
        s.line(q, w, straight=True)
        s.line([q[3], (q[3][0] + 6, q[3][1] - 3), (q[3][0] + 8, q[3][1] + 2)], w * 0.6, 190, straight=True)
    s.dim((X - 38, 171), (X - 38, 33), "1,30 m", -5, 7)
    s.text(13, 11, "Blitzspule", 17)
    s.text(13, 33, "(Schirm bitte", 6.0, 210)
    s.text(13, 41, "zurückbringen)", 6.0, 210)
    s.text(138, 13, "Abstand halten.", 7.4)
    s.text(138, 24, "Nein, mehr.", 7.4)
    s.text(13, 70, "summt in Fis", 6.4)
    s.text(13, 79, "(Nachbar:", 6.4)
    s.text(13, 87, "in Dur!)", 6.4)
    s.line([(47, 84), (87, 98)], 0.3, 180)
    s.text(13, 116, "Gurkengläser,", 6.2)
    s.text(13, 124, "fast leer", 6.2)
    s.text(13, 184, "400 Windungen, zweimal verzählt", 8.2)


def make():
    """All images as {key: PIL image}; the blackboard is a file of its own."""
    OUT.mkdir(parents=True, exist_ok=True)
    p = {}
    p["zettel"] = note("zettel", 148, 105, [(12, 10, "Bin in Lissabon.", 16), (12, 33, "Strom bitte anlassen,", 13), (12, 52, "Rechner fürchtet sich sonst.", 9.8), (92, 78, "A. Z.", 14)], seed=5)
    p["tee"] = note("tee", 105, 74, [(10, 8, "Kolben 1: Tee", 13), (10, 26, "Kolben 2: kein Tee", 11), (10, 47, "Verwechslung: 1x", 11)], paper=(218, 206, 160), seed=6)
    p["loescher"] = note("loescher", 80, 60, [(8, 8, "leer.", 16), (8, 32, "(siehe Vorfall 14)", 8.5)], paper=(224, 216, 196), ink=(120, 24, 20), seed=8, folds=(0, 0))
    p["ente"] = note("ente", 100, 52, [(8, 6, "Exemplar 7", 14), (8, 28, "schwimmt. Rätselhaft.", 9)], seed=9, folds=(0, 0))
    p["croissant"] = note("croissant", 100, 52, [(8, 6, "Probe 3", 14), (8, 28, "Tag 212: unverändert", 8.6)], seed=10, folds=(0, 0))

    p["spule"] = note("spule", 200, 205, [], paper=(24, 68, 92), ink=(222, 234, 246), draw=coil, seed=12, px=5.0, folds=(1, 1))
    for i, t in enumerate(("H2O\n(evtl.)", "Säure", "Tee", "kein Tee", "Grün", "Grüner", "Flecken", "gegen\nFlecken", "Glibber II", "Zucker?", "Äther", "Kleister", "Blitz\nkonz.", "Essig", "Nacht\n30%", "Reserve")):
        p[f"etikett{i}"] = bottle_label(t, i + 1)
    for i, (t, sub) in enumerate((("LICHT", ""), ("MEHR LICHT", ""), ("ZU VIEL LICHT", ""), ("KAFFEE", ""), ("NACHBAR", "bitte aus lassen"), ("WARUM?", ""), ("HAUPTSCHALTER", "vielleicht"), ("GEFAHR", "ab hier"))):
        p[f"schild{i}"] = enamel(t, sub, 330 if len(t) > 9 else 220, 74 if not sub else 96, *(((160, 32, 22), (236, 226, 200), (236, 226, 200)) if t == "GEFAHR" else ()), seed=i + 2)
    p["typ"] = enamel("ZWIRBEL  RECHNER II", "rechnet, hat aber Zweifel", 520, 120, (30, 28, 26), (206, 160, 80), (206, 160, 80), 4)
    p["perioden"] = periodic()
    p["streifen"] = tape()
    p["vorfall"] = incident()
    return p
