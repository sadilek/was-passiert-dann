"""
OpenRouter access for speech, music and illustrations, with a hard budget shared by all threads.

    from lib import openrouter as o
    o.speech("Text", model="elevenlabs/eleven-v4", voice="…", out="pipeline/work/voice/01.mp3", est=0.02)
    o.image("Prompt", model="google/gemini-nano-banana-3", out="…/x.png", est=0.05)
    o.video("Prompt", model="alibaba/happywan-prime", out="…/x.mp4", seconds=4, first="start.png")   # price is looked up
    o.request("POST", "/chat/completions", {...}, est=0.10)      # everything else, e.g. music (audio output)

`est` is a cautious cost estimate in US dollars; the real cost is read back from the key afterwards. The key is read from
pipeline/.env and must never be printed, logged, committed or bundled into the game. Send only game texts and image
descriptions. Results are cached by the caller: never regenerate what already exists.

Command line: `python pipeline/lib/openrouter.py` prints what has been spent.
"""
import base64
import fcntl
import json
import pathlib
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
API = "https://openrouter.ai/api/v1"
LEDGER = ROOT / "work" / "openrouter.json"
BUDGET = 30.0  # approved by the user on 2026-12-25: sound 8 (11 since 2026-12-27), illustrations 6, opening film 15


def _key() -> str:
    for line in (ROOT / ".env").read_text().splitlines():
        if line.startswith("OPENROUTER_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise RuntimeError("OPENROUTER_API_KEY fehlt in pipeline/.env")


def _http(method: str, path: str, body=None, timeout: int = 600) -> tuple[bytes, str]:
    url = path if path.startswith("https://") else API + path
    req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode())
    # The key only ever goes to OpenRouter itself, not to signed download links.
    if url.startswith("https://openrouter.ai/"):
        req.add_header("Authorization", f"Bearer {_key()}")
    req.add_header("Content-Type", "application/json")
    req.add_header("User-Agent", "asset-fetcher")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read(), r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"OpenRouter {e.code}: {e.read()[:800].decode(errors='replace')}") from None


def used() -> float:
    """Total spend of the key in dollars, as reported by OpenRouter."""
    return float(json.loads(_http("GET", "/key")[0])["data"]["usage"])


class _Ledger:
    """File-locked reservations, so that parallel threads cannot overshoot the budget together."""

    def __enter__(self):
        LEDGER.parent.mkdir(parents=True, exist_ok=True)
        self.f = open(LEDGER, "a+")
        fcntl.flock(self.f, fcntl.LOCK_EX)
        self.f.seek(0)
        t = self.f.read()
        self.d = json.loads(t) if t else {"start": used(), "open": {}, "log": []}
        return self.d

    def __exit__(self, *exc):
        self.f.seek(0)
        self.f.truncate()
        self.f.write(json.dumps(self.d, ensure_ascii=False, indent=1))
        self.f.flush()
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()


def request(method: str, path: str, body=None, est: float = 0.1, note: str = "") -> tuple[bytes, str]:
    """Raw call → (bytes, content type). Refuses if the shared budget could be exceeded."""
    rid = str(time.time_ns())
    with _Ledger() as d:
        spent = used() - d["start"]
        reserved = sum(d["open"].values())
        if spent + reserved + est > BUDGET:
            raise RuntimeError(f"Budget erreicht: {spent:.2f} $ ausgegeben, {reserved:.2f} $ reserviert, Deckel {BUDGET:.2f} $")
        d["open"][rid] = est
    try:
        return _http(method, path, body)
    finally:
        with _Ledger() as d:
            d["open"].pop(rid, None)
            d["log"].append({"t": int(time.time()), "path": path, "model": (body or {}).get("model"), "est": est, "note": note})


def models(kind: str) -> list[dict]:
    """kind: speech | audio | image | video …"""
    return json.loads(_http("GET", f"/models?output_modalities={kind}")[0])["data"]


def _save(out, data: bytes) -> pathlib.Path:
    p = pathlib.Path(out)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)
    return p


def speech(text: str, model: str, voice: str, out, est: float = 0.03, fmt: str = "mp3", **extra) -> pathlib.Path:
    data, _ = request("POST", "/audio/speech", {"model": model, "input": text, "voice": voice, "response_format": fmt, **extra},
                      est, note=str(out))
    return _save(out, data)


def image(prompt: str, model: str, out, est: float = 0.06, **extra) -> pathlib.Path:
    data, _ = request("POST", "/images", {"model": model, "prompt": prompt, **extra}, est, note=str(out))
    d = json.loads(data)["data"][0]
    return _save(out, base64.b64decode(d["b64_json"]) if d.get("b64_json") else _http("GET", d["url"])[0])


def video_cost(model: str, seconds: int, resolution: str = "1080p", audio: bool = False, size: tuple[int, int] = (1920, 1080)) -> float:
    """Dollars for one clip, from the live price list (GET /videos/models). Raises if the list has no price we understand."""
    entry = next((m for m in json.loads(_http("GET", "/videos/models")[0])["data"] if m["id"] == model), None)
    if not entry:
        raise RuntimeError(f"{model}: kein Videomodell bei OpenRouter")
    sku = {k: float(v) for k, v in entry["pricing_skus"].items()}
    res, sound = resolution.lower(), "with_audio" if audio else "without_audio"
    if "video_tokens" in sku:  # tokens = width x height x 24 fps x seconds / 1024
        per = sku.get(f"video_tokens_{res}", sku["video_tokens"])
        return size[0] * size[1] * 24 * seconds / 1024 * per
    for key, factor in ((f"duration_seconds_{sound}_{res}", 1), (f"duration_seconds_{sound}", 1), ("duration_seconds_with_audio_" + res, 1),
                        ("duration_seconds_with_audio", 1), (f"duration_seconds_{res}", 1), ("duration_seconds", 1),
                        (f"video_output_seconds_{res}", 1), (f"cents_per_video_output_second_{res}", 0.01),
                        (f"cents_per_second_output_high_{res}", 0.01), (f"cents_per_second_output_{res}", 0.01), ("cents_per_second_output", 0.01)):
        if key in sku:
            return seconds * sku[key] * factor + sku.get("cents_per_image_input", 0) * 0.02
    raise RuntimeError(f"{model}: Preisliste unbekannter Art {sorted(sku)}")


def _data_url(path) -> str:
    p = pathlib.Path(path)
    kind = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}[p.suffix.lower()]
    return f"data:{kind};base64," + base64.b64encode(p.read_bytes()).decode()


def video(prompt: str, model: str, out, seconds: int, resolution: str = "1080p", first=None, last=None, references=(), audio: bool = False,
          est: float | None = None, limit: float | None = None, note: str = "", timeout: int = 1800, **extra) -> pathlib.Path:
    """
    One clip, from text or from a first (and last) picture; `references` are pictures for the look only.

    The cost is worked out from the live price list before the call (`est` overrides it) and refused above `limit`. Clips are made
    in the background: the job id is written to `<out>.job.json` at once, so that an interrupted call picks up the paid clip
    instead of ordering it again. The real cost is noted there and in the ledger.
    """
    out = pathlib.Path(out)
    ticket = out.with_suffix(".job.json")
    est = video_cost(model, seconds, resolution, audio) if est is None else est
    if limit is not None and est > limit:
        raise RuntimeError(f"{model}: {est:.2f} $ geschaetzt, erlaubt {limit:.2f} $")
    print(f"[video] {model} {seconds} s {resolution}: rund {est:.2f} $", flush=True)
    rid = f"video-{time.time_ns()}"
    job = json.loads(ticket.read_text()) if ticket.exists() else None
    with _Ledger() as d:
        spent, reserved = used() - d["start"], sum(d["open"].values())
        if not job and spent + reserved + est > BUDGET:
            raise RuntimeError(f"Budget erreicht: {spent:.2f} $ ausgegeben, {reserved:.2f} $ reserviert, Deckel {BUDGET:.2f} $")
        d["open"][rid] = est  # held until the clip is finished, because it is only charged then
    cost, state = None, "nicht angenommen"
    try:
        if not job:
            frames = [{"type": "image_url", "image_url": {"url": _data_url(p)}, "frame_type": t}
                      for p, t in ((first, "first_frame"), (last, "last_frame")) if p]
            body = {"model": model, "prompt": prompt, "duration": seconds, "resolution": resolution, "aspect_ratio": "16:9",
                    "generate_audio": audio, **({"frame_images": frames} if frames else {}),
                    **({"input_references": [{"type": "image_url", "image_url": {"url": _data_url(p)}} for p in references]} if references else {}), **extra}
            job = json.loads(_http("POST", "/videos", body)[0])
            job = {"id": job["id"], "polling_url": job.get("polling_url") or f"{API}/videos/{job['id']}", "model": model, "est": est}
            _save(ticket, json.dumps(job, indent=1).encode())
        end = time.time() + timeout
        while True:
            time.sleep(10)
            try:
                d = json.loads(_http("GET", job["polling_url"], timeout=60)[0])
            except (OSError, RuntimeError) as e:  # a hiccup of the line; the job goes on without us
                if time.time() > end:
                    raise
                print(f"[video] {type(e).__name__}, neuer Versuch", flush=True)
                continue
            state, cost = d["status"], (d.get("usage") or {}).get("cost")
            if state == "completed":
                break
            if state in ("failed", "cancelled", "expired"):
                ticket.rename(ticket.with_suffix(".fehler.json"))
                raise RuntimeError(f"{model}: {state}: {str(d.get('error'))[:400]}")
            if time.time() > end:
                raise RuntimeError(f"{model}: nach {timeout} s noch {state}, spaeter mit demselben Aufruf abholen")
        _save(out, _http("GET", d["unsigned_urls"][0])[0])
        _save(ticket, json.dumps({**job, "cost": cost, "done": True}, indent=1).encode())
        return out
    finally:
        with _Ledger() as d:
            d["open"].pop(rid, None)
            d["log"].append({"t": int(time.time()), "path": "/videos", "model": model, "est": est, "cost": cost, "state": state, "note": note or str(out)})


if __name__ == "__main__":
    with _Ledger() as led:
        print(f"ausgegeben {used() - led['start']:.3f} $ von {BUDGET:.2f} $, {len(led['log'])} Aufrufe, offen {led['open']}")
