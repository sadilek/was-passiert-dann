"""
Everything in this film that costs money: pictures and clips through OpenRouter, each one paid only once.

A request is known by its name; it is made again only when prompt, model, size or source pictures change. Raw results stay in
pipeline/cache/film_plus/{bilder,clips}/<name>.*, what was asked and what it cost in pipeline/film_plus/protokoll.json (in git).

    pipeline/.venv/bin/python pipeline/film_plus/bezahlt.py        what has been spent on the film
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

CACHE = HERE.parent / "cache" / "film_plus"
LOG = HERE / "protokoll.json"
#: Own limit on top of the shared one, in dollars.
LIMIT = 15.0


def _log() -> dict:
    return json.loads(LOG.read_text()) if LOG.exists() else {}


def spent() -> float:
    return sum(e["kosten"] for e in _log().values())


def _note(name: str, entry: dict) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    with open(CACHE / ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        log = _log()
        while name in log:  # keep what earlier attempts have cost
            name += "'"
        log[name] = entry
        LOG.write_text(json.dumps(log, ensure_ascii=False, indent=1) + "\n")
    print(f"[film] {name}: {entry['kosten']:.3f} $, Film zusammen {spent():.2f} $", flush=True)


def _known(name: str, out: pathlib.Path, ident: dict) -> tuple[str, bool]:
    key = hashlib.sha256(json.dumps(ident, sort_keys=True).encode()).hexdigest()[:16]
    return key, out.exists() and any(e["key"] == key for e in _log().values())


def _allow(est: float) -> None:
    if spent() + est > LIMIT:
        raise RuntimeError(f"Eigener Deckel: {spent():.2f} $ von {LIMIT:.2f} $, noetig {est:.2f} $")


def _sha(p) -> str:
    return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()[:16]


def _jpeg(p, edge: int = 1920) -> str:
    im = Image.open(p)
    if im.mode == "RGBA":
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    im = im.convert("RGB")
    im.thumbnail((edge, edge), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=93)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def bild(name: str, prompt: str, refs=(), model: str = "google/gemini-nano-banana-3", est: float = 0.15, **params) -> pathlib.Path:
    """One 16:9 picture, 1920x1080 PNG in the cache."""
    out = CACHE / "bilder" / f"{name}.png"
    params = {"aspect_ratio": "16:9", **params}
    ident = {"model": model, "prompt": prompt, "refs": [_sha(r) for r in refs], **params}
    key, done = _known(name, out, ident)
    if done:
        return out
    _allow(est)
    body = {"model": model, "prompt": prompt, **params}
    if refs:
        body["input_references"] = [{"type": "image_url", "image_url": {"url": _jpeg(r)}} for r in refs]
    data, _ = openrouter.request("POST", "/images", body, est, note=f"film_plus/{name}")
    d = json.loads(data)
    raw = d["data"][0]
    raw = base64.b64decode(raw["b64_json"]) if raw.get("b64_json") else openrouter._http("GET", raw["url"])[0]
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    size = im.size
    h = round(im.width * 9 / 16)  # the models round their sizes
    if h <= im.height:
        im = im.crop((0, (im.height - h) // 2, im.width, (im.height - h) // 2 + h))
    else:
        w = round(im.height * 16 / 9)
        im = im.crop(((im.width - w) // 2, 0, (im.width - w) // 2 + w, im.height))
    out.parent.mkdir(parents=True, exist_ok=True)
    im.resize((1920, 1080), Image.LANCZOS).save(out)
    _note(name, {"art": "bild", "model": model, "key": key, "groesse": size, "kosten": float((d.get("usage") or {}).get("cost") or est), "prompt": prompt})
    return out


def clip(name: str, prompt: str, seconds: int, model: str, resolution: str = "1080p", first=None, last=None, refs=(), limit: float = 1.5, **extra) -> pathlib.Path:
    """One clip in the cache. An interrupted one is picked up again, not paid twice."""
    out = CACHE / "clips" / f"{name}.mp4"
    ident = {"model": model, "prompt": prompt, "s": seconds, "r": resolution, "bilder": [_sha(p) for p in (first, last, *refs) if p], **extra}
    key, done = _known(name, out, ident)
    if done:
        return out
    # A clip of that name made from something else must not be mistaken for this one.
    ticket = out.with_suffix(".job.json")
    if ticket.exists():
        t = json.loads(ticket.read_text())
        if t.get("done") or t.get("key", key) != key:
            ticket.rename(ticket.with_name(f"{name}.{t['id'][-8:]}.alt.json"))
            if out.exists():
                out.rename(out.with_name(f"{name}.{t['id'][-8:]}.alt.mp4"))
    est = openrouter.video_cost(model, seconds, resolution, bool(extra.get("audio")))
    _allow(est)
    openrouter.video(prompt, model, out, seconds, resolution, first, last, refs, est=est, limit=limit, note=f"film_plus/{name}", **extra)
    cost = json.loads(ticket.read_text()).get("cost")
    _note(name, {"art": "clip", "model": model, "key": key, "sekunden": seconds, "aufloesung": resolution,
                 "kosten": float(est if cost is None else cost), "prompt": prompt})
    return out


if __name__ == "__main__":
    for n, e in _log().items():
        print(f"{e['kosten']:7.3f} $  {n:28} {e['model']}")
    print(f"{spent():7.3f} $  Film zusammen, Deckel {LIMIT:.2f} $")
