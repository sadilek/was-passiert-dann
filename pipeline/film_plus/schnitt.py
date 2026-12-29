"""Builds the opening film from the stored clips, without any cost: pipeline/.venv/bin/python pipeline/film_plus/schnitt.py [--bild] [--ton]

Clips: pipeline/cache/film_plus/clips (clips.py). Result: public/film/plus/vorspann.mp4, 1920×1080, 24 pictures per second.
--bild / --ton: only this half anew, the other one is taken from the last run.
"""
import hashlib
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter

import schild
import ton
from bezahlt import CACHE, HERE

W, H, FPS = 1920, 1080, 24
ZIEL = HERE.parents[1] / "public/film/plus/vorspann.mp4"
BILD, KLANG = CACHE / "bild.mkv", CACHE / "ton.wav"
FONT = HERE.parents[1] / "src/ui/fonts/federo.woff2"

# shot: (clip, picture whose colours it should have, [(from, to in the clip, pictures in the film)])
PLAN = {
    1: ("e1-haus", None, [(0.0, 3.5, 84)]),
    2: ("e2-abreise", "abreise", [(0.0, 3.0, 72)]),
    3: ("e3-tuer-p", "murmel-offen", [(0.25, 1.25, 24), (1.25, 2.1, 16), (2.1, 3.42, 32)]),
    4: ("e4-dachboden", "dachboden-start", [(0.0, 3.5, 84)]),
    5: ("e5-kueche", "kueche-0", [(0.0, 3.5, 84)]),
    6: ("e6-labor2", "labor-0", [(0.1, 3.6, 84)]),
    7: ("e7-funke", "funke-0", [(0.5, 4.0, 84)]),
    8: ("e8-luecke", "luecke-0", [(0.35, 2.21, 42), (2.21, 4.0, 43), (4.0, 4.0, 35)]),
}
ANFANG = {n: sum(p[2] for k in range(1, n) for p in PLAN[k][2]) for n in range(1, 10) if n == 9 or n in PLAN}
BILDER = ANFANG[9]
TITEL = 26.35  # second at which the title begins to appear


def t(n: int, sekunde: float | None) -> float:
    """Second of the film that shows this second of the clip (None: beginning of the shot)."""
    at = ANFANG[n] / FPS
    if sekunde is None:
        return at
    for a, b, k in PLAN[n][2]:
        if sekunde <= b or (a, b, k) == PLAN[n][2][-1]:
            return at + (sekunde - a) / max(b - a, 1e-6) * k / FPS
        at += k / FPS
    raise ValueError(sekunde)


def lesen(datei) -> list[np.ndarray]:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(datei), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], check=True, capture_output=True).stdout
    return list(np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3))


def mit_schildern(clip: str) -> list[np.ndarray]:
    """The clip with our lettering; kept without loss, because following the labels takes minutes. After changes to the
    code of schild.py (not its table) delete pipeline/cache/film_plus/schilder/."""
    s = schild.SCHILDER.get(clip)
    if not s:
        return lesen(CACHE / f"clips/{clip}.mp4")
    marke = hashlib.sha256(repr(s).encode() + (CACHE / f"clips/{clip}.mp4").read_bytes() + (CACHE / f"bilder/{s.still}.png").read_bytes())
    datei = CACHE / f"schilder/{clip}-{marke.hexdigest()[:10]}.mkv"
    if not datei.exists():
        fertig = schild.ersetzen(clip, lesen(CACHE / f"clips/{clip}.mp4"))
        datei.parent.mkdir(exist_ok=True)
        halb = datei.with_suffix(".teil.mkv")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                        "-c:v", "libx264rgb", "-preset", "veryfast", "-qp", "0", str(halb)], input=b"".join(f.tobytes() for f in fertig), check=True)
        halb.rename(datei)
    return lesen(datei)


def zeitlich(bilder: list[np.ndarray], von: float, bis: float, zahl: int) -> list[np.ndarray]:
    """The stretch of a clip as `zahl` pictures. Other than real time: motion-compensated in-between pictures."""
    if bis - von < 1e-6:
        return [bilder[min(len(bilder) - 1, round(von * FPS))]] * zahl
    tempo = (bis - von) * FPS / zahl
    if abs(tempo - 1) < 0.02:
        i = round(von * FPS)
        return [bilder[min(len(bilder) - 1, i + k)] for k in range(zahl)]
    # Four times as many pictures, then the nearest one: at most an eighth of a picture off.
    a = max(0, int(von * FPS) - 1)
    b = min(len(bilder), int(bis * FPS) + 3)
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                        "-vf", "minterpolate=fps=96:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                       input=b"".join(x.tobytes() for x in bilder[a:b]), check=True, capture_output=True).stdout
    fein = np.frombuffer(p, np.uint8).reshape(-1, H, W, 3)
    # minterpolate begins with the first picture and drops what lies behind the last but one.
    return [fein[min(len(fein) - 1, round((von * FPS + k * tempo - a) * 4))].copy() for k in range(zahl)]


def farbkurven(ist: np.ndarray, soll: np.ndarray) -> np.ndarray:
    """Per channel a smooth curve that gives the first picture of the clip the colours of the picture from the game."""
    stufen = np.array([2, 10, 25, 50, 75, 90, 98])
    out = []
    for c in range(3):
        a, b = np.percentile(ist[..., c], stufen), np.percentile(soll[..., c], stufen)
        x = np.r_[0, a, 255]
        d = np.interp(np.arange(256), x, np.r_[0, np.clip(b - a, -14, 14), 0])
        d = np.convolve(np.pad(d, 24, mode="edge"), np.hanning(49) / np.hanning(49).sum(), "valid")
        out.append(np.clip(np.arange(256) + d, 0, 255))
    return np.array(out, np.float32)


def ausschnitt(f: np.ndarray, zoom: float, x: float = 0.5, y: float = 0.5, dx: float = 0, dy: float = 0) -> np.ndarray:
    """x, y: where the crop is anchored (0 = left/top … 1 = right/bottom); dx, dy: shake in pixels."""
    if zoom <= 1.0001:
        return f
    w, h = W / zoom, H / zoom
    a, b = np.clip((W - w) * x + dx, 0, W - w), np.clip((H - h) * y + dy, 0, H - h)
    return np.asarray(Image.fromarray(f).resize((W, H), Image.LANCZOS, box=(a, b, a + w, b + h)))


def titel() -> tuple[np.ndarray, np.ndarray]:
    """The title in the night sky: brass-coloured letters, premultiplied colour and coverage, both 0 … 1."""
    n = 3
    groesse, sperr = 106 * n, 5 * n
    font = ImageFont.truetype(str(FONT), groesse)
    text = "Was passiert dann?"
    breite = sum(font.getlength(c) + sperr for c in text) - sperr
    im = Image.new("L", (W * n, H * n))
    d = ImageDraw.Draw(im)
    x = 800 * n - breite / 2  # middle of the opening in the dome
    for i, c in enumerate(text):
        d.text((x, 232 * n), c, font=font, fill=255, anchor="ls")
        x += font.getlength(text[i:i + 2]) - (font.getlength(text[i + 1]) if i + 1 < len(text) else 0) + sperr
    a = np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255
    weich = lambda s: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s)), np.float32) / 255
    oben, unten = np.array([1.0, 0.93, 0.76]), np.array([0.93, 0.74, 0.43])
    k = np.clip((np.arange(H) - 140) / 105, 0, 1)[:, None, None]
    farbe = (oben * (1 - k) + unten * k) * a[..., None]
    schein = (weich(7) * 0.30 + weich(26) * 0.55)[..., None] * np.array([1.0, 0.66, 0.30]) * 0.42
    schatten = np.clip(weich(16) * 0.55, 0, 1)[..., None] * (1 - a[..., None])
    return (farbe + schein * (1 - a[..., None])).astype(np.float32), (a[..., None] + schatten).astype(np.float32)


def weich(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def bild() -> None:
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-preset", "fast", "-crf", "6", "-pix_fmt", "yuv444p", str(BILD)], stdin=subprocess.PIPE)
    r = np.random.default_rng(1967)
    korn = [gaussian_filter(r.normal(0, 3.2, (H, W)).astype(np.float32), 0.6) for _ in range(6)]
    schrift, deckung = titel()
    ende = np.asarray(Image.open(CACHE / "bilder/luecke2-4.png").convert("RGB"), np.float32)
    nr = 0
    for n, (clip, vorbild, stuecke) in PLAN.items():
        roh = mit_schildern(clip)
        if vorbild:
            soll = np.asarray(Image.open(CACHE / f"bilder/{vorbild}.png").convert("RGB").resize((W, H), Image.LANCZOS))
            kurven = farbkurven(roh[0], soll)
        else:
            kurven = np.tile(np.arange(256, dtype=np.float32), (3, 1))
        folge = [f for a, b, k in stuecke for f in zeitlich(roh, a, b, k)]
        for i, f in enumerate(folge):
            sek, rel = nr / FPS, i / FPS
            zittern = lambda seit, px: px * np.exp(-max(0.0, rel - seit) / 0.11) * (rel >= seit) * np.array([np.sin(rel * 71), np.cos(rel * 57)])
            if n == 1:
                f = ausschnitt(f, 1 + 0.035 * i / len(folge), 0.62, 0.55)
            elif n == 2:  # keeps the chin at the upper right out of the picture
                f = ausschnitt(f, 1.075 + 0.03 * i / len(folge), 0.0, 1.0)
            elif n == 3:
                f = ausschnitt(f, 1.02, 0.5, 0.5, *zittern(t(3, 0.64) - t(3, None), 11))
            g = np.stack([kurven[c][f[..., c]] for c in range(3)], -1)
            if n == 8:
                an = weich((rel - (t(8, 3.4) - t(8, None))) / 0.8)
                if an > 0:
                    g = g * (1 - an) + ende * an
                # The flash of the bang carries over from the shot before.
                g = g + (255 - g) * np.array([1.0, 0.82, 0.55], np.float32) * (0.75 * np.exp(-rel / 0.045) if rel < 0.25 else 0)
                if sek > TITEL:
                    # Lights up from left to right; the sky behind the letters steps back a little.
                    q = np.clip((sek - TITEL - 0.75 * (np.arange(W) - 300) / 1000) / 0.45, 0, 1)
                    da = (q * q * (3 - 2 * q))[None, :, None]
                    g = g * (1 - deckung * da) + 255 * schrift * da * (1 + 0.5 * np.sin(np.pi * q)[None, :, None])
            if n == 1:
                g = g * weich(rel / 0.7)
            g = g + korn[nr % 6][..., None] * (0.35 + 0.65 * np.exp(-((g.mean(-1, keepdims=True) - 90) / 90) ** 2)) * (1 if n < 8 or rel < 3.4 else 0.8)
            enc.stdin.write(np.clip(g + 0.5, 0, 255).astype(np.uint8).tobytes())
            nr += 1
        print(f"[schnitt] Einstellung {n}: bis {nr / FPS:.2f} s", flush=True)
    enc.stdin.close()
    if enc.wait():
        raise SystemExit("ffmpeg")


def klang() -> None:
    # Moments at which a stone meets the next one, second of the clip. Read off the single pictures.
    steine = [t(8, s) for s in (0.60, 0.71, 0.82, 0.93, 1.04, 1.15, 1.26, 1.37, 1.48, 1.59, 1.70, 2.205)]
    ton.write_wav(KLANG, ton.mischen(t, BILDER / FPS, t(8, 2.205), steine))


def film() -> None:
    ZIEL.parent.mkdir(parents=True, exist_ok=True)
    lauf = ["-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-level", "4.1", "-b:v", "6300k", "-maxrate", "12M", "-bufsize", "18M",
            "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-g", "48", "-r", str(FPS),
            "-vf", "scale=out_color_matrix=bt709:out_range=tv"]
    pfad = str(CACHE / "x264")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(BILD), *lauf, "-pass", "1", "-passlogfile", pfad, "-an", "-f", "null", "-"], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(BILD), "-i", str(KLANG), "-map", "0:v", "-map", "1:a", *lauf, "-pass", "2", "-passlogfile", pfad,
                    "-c:a", "aac", "-b:a", "224k", "-map_metadata", "-1", "-movflags", "+faststart", str(CACHE / "vorspann.mp4")], check=True)
    # The game looks for the file: it must never find half a film.
    shutil.copy(CACHE / "vorspann.mp4", ZIEL.with_suffix(".teil"))
    ZIEL.with_suffix(".teil").replace(ZIEL)
    print(f"[schnitt] {ZIEL}: {ZIEL.stat().st_size / 1e6:.1f} MB, {BILDER / FPS:.2f} s")


if __name__ == "__main__":
    nur = [a for a in sys.argv[1:] if a in ("--bild", "--ton")]
    if not nur or "--bild" in nur:
        bild()
    if not nur or "--ton" in nur:
        klang()
    film()
