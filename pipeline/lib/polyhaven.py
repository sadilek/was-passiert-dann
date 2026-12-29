"""Cached downloads of CC0 assets from Poly Haven. Everything lands in pipeline/cache/polyhaven/<id>/."""
import json
import pathlib
import urllib.request

CACHE = pathlib.Path(__file__).resolve().parents[1] / "cache" / "polyhaven"
_UA = {"User-Agent": "asset-fetcher"}


def _get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=_UA), timeout=120) as r:
        return r.read()


def files(asset: str) -> dict:
    f = CACHE / asset / "files.json"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(_get(f"https://api.polyhaven.com/files/{asset}"))
    return json.loads(f.read_text())


def _fetch(url: str, dest: pathlib.Path) -> pathlib.Path:
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        tmp.write_bytes(_get(url))
        tmp.rename(dest)
    return dest


def model(asset: str, res: str = "2k") -> pathlib.Path:
    """Downloads the glTF version with its textures; returns the .gltf path (import with bpy.ops.import_scene.gltf)."""
    entry = files(asset)["gltf"][res]["gltf"]
    base = CACHE / asset / res
    for rel, inc in entry.get("include", {}).items():
        _fetch(inc["url"], base / rel)
    return _fetch(entry["url"], base / entry["url"].rsplit("/", 1)[1])


def texture(asset: str, res: str = "2k", maps=("Diffuse", "nor_gl", "Rough", "AO", "Metal", "Displacement"), fmt: str = "jpg") -> dict:
    """Downloads the texture maps that exist; returns {map: path}."""
    fs = files(asset)
    out = {}
    for m in maps:
        entry = fs.get(m, {}).get(res, {})
        e = entry.get(fmt) or entry.get("png") or entry.get("jpg")
        if e:
            out[m] = _fetch(e["url"], CACHE / asset / res / e["url"].rsplit("/", 1)[1])
    return out


def hdri(asset: str, res: str = "4k") -> pathlib.Path:
    e = files(asset)["hdri"][res]
    e = e.get("hdr") or e["exr"]
    return _fetch(e["url"], CACHE / asset / e["url"].rsplit("/", 1)[1])
