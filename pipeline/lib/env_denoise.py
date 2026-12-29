"""Intel Open Image Denoise through ctypes; its RTLightmap filter is made for lightmaps. Fetches the library once."""
import ctypes
import io
import pathlib
import tarfile
import urllib.request

import numpy as np

DIR = pathlib.Path(__file__).resolve().parents[1] / "cache" / "oidn"
URL = "https://github.com/RenderKit/oidn/releases/download/v2.5.1/oidn-2.5.1.arm64.macos.tar.gz"
_lib = None


def _load():
    global _lib
    if _lib:
        return _lib
    hit = list(DIR.glob("oidn-*/lib/libOpenImageDenoise.dylib"))
    if not hit:
        DIR.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(URL, headers={"User-Agent": "asset-fetcher"})
        tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(req, timeout=300).read())).extractall(DIR, filter="data")
        hit = list(DIR.glob("oidn-*/lib/libOpenImageDenoise.dylib"))
    l = ctypes.CDLL(str(hit[0]))
    p, z, c = ctypes.c_void_p, ctypes.c_size_t, ctypes.c_char_p
    for name, res, args in (
        ("oidnNewDevice", p, [ctypes.c_int]), ("oidnCommitDevice", None, [p]), ("oidnNewFilter", p, [p, c]),
        ("oidnNewBuffer", p, [p, z]), ("oidnWriteBuffer", None, [p, z, z, p]), ("oidnReadBuffer", None, [p, z, z, p]),
        ("oidnSetFilterImage", None, [p, c, p, ctypes.c_int, z, z, z, z, z]), ("oidnSetFilterBool", None, [p, c, ctypes.c_bool]),
        ("oidnCommitFilter", None, [p]), ("oidnExecuteFilter", None, [p]),
        ("oidnGetDeviceError", ctypes.c_int, [p, ctypes.POINTER(c)]), ("oidnReleaseFilter", None, [p]), ("oidnReleaseBuffer", None, [p]),
        ("oidnReleaseDevice", None, [p]),
    ):
        f = getattr(l, name)
        f.restype, f.argtypes = res, args
    _lib = l
    return l


def denoise(img: np.ndarray, kind: str = "RTLightmap") -> np.ndarray:
    """H×W×3 float32 linear HDR → denoised copy."""
    l = _load()
    h, w = img.shape[:2]
    src = np.ascontiguousarray(img, np.float32)
    dst = np.empty_like(src)
    dev = l.oidnNewDevice(0)
    l.oidnCommitDevice(dev)
    a, b = l.oidnNewBuffer(dev, src.nbytes), l.oidnNewBuffer(dev, src.nbytes)
    l.oidnWriteBuffer(a, 0, src.nbytes, src.ctypes.data)
    f = l.oidnNewFilter(dev, kind.encode())
    for name, buf in ((b"color", a), (b"output", b)):
        l.oidnSetFilterImage(f, name, buf, 3, w, h, 0, 0, 0)        # 3 = OIDN_FORMAT_FLOAT3
    if kind == "RT":
        l.oidnSetFilterBool(f, b"hdr", True)
    l.oidnCommitFilter(f)
    l.oidnExecuteFilter(f)
    msg = ctypes.c_char_p()
    if l.oidnGetDeviceError(dev, ctypes.byref(msg)):
        raise RuntimeError(f"OIDN: {msg.value}")
    l.oidnReadBuffer(b, 0, src.nbytes, dst.ctypes.data)
    for q in (a, b):
        l.oidnReleaseBuffer(q)
    l.oidnReleaseFilter(f)
    l.oidnReleaseDevice(dev)
    return dst
