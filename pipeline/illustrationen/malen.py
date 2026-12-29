"""
Paid image generation for Adele's drawings, with a content-addressed cache: the same request is never paid twice.

    raw = malen(name, prompt, refs=[path, …], aspect="5:4", resolution="1K")     # → Path of the raw picture

The cache key covers everything that influences the picture (model, prompt, parameters, bytes of the reference pictures,
`take` for a deliberate second attempt). Raw pictures live in pipeline/cache/illustrationen/<key>.<ext> (not in git), what was
asked and what it cost in pipeline/illustrationen/protokoll.json (in git). Own limit on top of the shared one: LIMIT dollars.
"""
import base64
import fcntl
import hashlib
import io
import json
import pathlib
import sys

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from lib import openrouter  # noqa: E402

CACHE = HERE.parent / "cache" / "illustrationen"
LOG = HERE / "protokoll.json"
LIMIT = 4.45                                  # 1.46 for the first edition, 3 for the second diary (docs/BAND2.md)
MODEL = "google/gemini-nano-banana-3"


def _log() -> dict:
    return json.loads(LOG.read_text()) if LOG.exists() else {}


def spent() -> float:
    return sum(e["cost"] for e in _log().values())


def _ref(path) -> str:
    """Reference pictures are sent as JPEG, long edge 1280: enough for the style, cheap in tokens."""
    im = Image.open(path)
    if im.mode == "RGBA":
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    im = im.convert("RGB")
    im.thumbnail((1280, 1280), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def malen(name: str, prompt: str, refs=(), model: str = MODEL, take: int = 0, est: float = 0.12, dry: bool = False, **params) -> pathlib.Path | None:
    refs = [pathlib.Path(r) for r in refs]
    ident = {"model": model, "prompt": prompt, "refs": [hashlib.sha256(r.read_bytes()).hexdigest()[:16] for r in refs], "take": take, **params}
    key = hashlib.sha256(json.dumps(ident, sort_keys=True).encode()).hexdigest()[:20]
    CACHE.mkdir(parents=True, exist_ok=True)
    hit = next(CACHE.glob(f"{key}.*"), None)
    if hit:
        return hit
    if dry:
        return None
    if spent() + est > LIMIT:
        raise RuntimeError(f"Eigener Deckel erreicht: {spent():.2f} $ von {LIMIT:.2f} $")
    body = {"model": model, "prompt": prompt, **params}
    if refs:
        body["input_references"] = [{"type": "image_url", "image_url": {"url": _ref(r)}} for r in refs]
    data, _ = openrouter.request("POST", "/images", body, est, note=f"illustrationen/{name}")
    d = json.loads(data)
    img = d["data"][0]
    raw = base64.b64decode(img["b64_json"]) if img.get("b64_json") else openrouter._http("GET", img["url"])[0]
    im = Image.open(io.BytesIO(raw))
    out = CACHE / f"{key}.{im.format.lower()}"
    out.write_bytes(raw)
    with open(CACHE / ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        log = _log()
        log[key] = {"name": name, "model": model, "size": im.size, "cost": float((d.get("usage") or {}).get("cost") or est), "take": take}
        LOG.write_text(json.dumps(log, ensure_ascii=False, indent=1) + "\n")
    print(f"{name}: {im.size} {im.mode} {log[key]['cost']:.3f} $ (zusammen {spent():.2f} $)", flush=True)
    return out


if __name__ == "__main__":
    print(f"{spent():.3f} $ von {LIMIT:.2f} $ für {len(_log())} Bilder")
