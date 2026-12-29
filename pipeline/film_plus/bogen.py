"""Contact sheet: python pipeline/film_plus/bogen.py out.jpg [--b width] [--n columns] pictures… or one clip [--t 0,0.5,…]"""
import pathlib
import subprocess
import sys

from PIL import Image, ImageDraw

a = sys.argv[1:]
opt = lambda k, d: a[a.index(k) + 1] if k in a else d
width, columns, times = int(opt("--b", 640)), int(opt("--n", 3)), opt("--t", None)
files = [x for i, x in enumerate(a[1:], 1) if not x.startswith("--") and not a[i - 1].startswith("--")]
pictures = []
for f in files:
    if f.endswith(".mp4"):
        meta = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], text=True)
        d = float(meta)
        for t in [float(x) for x in times.split(",")] if times else [d * (i + 0.5) / 9 for i in range(9)]:
            raw = subprocess.check_output(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", f, "-frames:v", "1", "-vf", f"scale={width}:-2", "-f", "image2pipe", "-c:v", "png", "-"])
            import io
            pictures.append((f"{pathlib.Path(f).stem} {t:.2f}", Image.open(io.BytesIO(raw)).convert("RGB")))
    else:
        im = Image.open(f).convert("RGB")
        pictures.append((pathlib.Path(f).stem, im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)))
h = max(im.height for _, im in pictures)
rows = -(-len(pictures) // columns)
sheet = Image.new("RGB", (columns * width, rows * h), "black")
draw = ImageDraw.Draw(sheet)
for i, (name, im) in enumerate(pictures):
    x, y = i % columns * width, i // columns * h
    sheet.paste(im, (x, y))
    draw.text((x + 6, y + 4), name, fill="yellow", stroke_width=2, stroke_fill="black")
sheet.save(a[0], quality=88)
