"""HDR lightmaps as KTX2 (Basis UASTC HDR 4x4, becomes BC6H on the GPU). The 6x6 variants are smaller, but the transcoder that ships with three.js cannot read them."""
import hashlib
import io
import subprocess
import tarfile
import urllib.request
from pathlib import Path

DIR = Path(__file__).resolve().parents[1] / "cache" / "basisu"
BIN = DIR / "basis_universal" / "2.50" / "bin" / "basisu"
SHA = "7cd539cf6c63cff492c5a697ac2110d232842338bcda7fe94c8b1e561ceb2820"        # Homebrew bottle, macOS 15+ on Apple silicon
URL = f"https://ghcr.io/v2/homebrew/core/basis_universal/blobs/sha256:{SHA}"


def encoder() -> Path:
    if not BIN.exists():
        DIR.mkdir(parents=True, exist_ok=True)
        # "QQ==" is the public anonymous token of the Homebrew registry
        q = urllib.request.Request(URL, headers={"User-Agent": "asset-fetcher", "Authorization": "Bearer QQ=="})
        data = urllib.request.urlopen(q, timeout=300).read()
        if hashlib.sha256(data).hexdigest() != SHA:
            raise RuntimeError("basisu: Prüfsumme stimmt nicht")
        tarfile.open(fileobj=io.BytesIO(data)).extractall(DIR, filter="data")
    return BIN


def encode(src: Path, dst: Path, level: int = 3):
    """EXR → KTX2. Row 0 of the image stays on top, as glTF texture coordinates expect (no flipY in the renderer)."""
    tmp = dst.with_suffix(".tmp.ktx2")
    p = subprocess.run([str(encoder()), "-hdr_4x4", "-uastc_level", str(level), "-file", str(src), "-output_file", str(tmp)],
                       capture_output=True, text=True)
    if p.returncode or not tmp.exists():
        raise RuntimeError(f"basisu: {p.stdout[-600:]}{p.stderr[-600:]}")
    tmp.replace(dst)
