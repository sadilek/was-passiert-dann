"""DSP core of the offline sound pipeline: resonators, noise, filters, rooms, dynamics, loudness, encoding.

Mono signals are float64 arrays (n,), stereo signals (n, 2). Everything is seeded, so a rebuild gives the same files.
"""
from __future__ import annotations

import subprocess
import zlib
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, minimum_filter1d

SR = 48000
ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "pipeline" / "work" / "audio"
OUT = ROOT / "public" / "audio" / "pur"


def rng(*key) -> np.random.Generator:
    return np.random.default_rng(zlib.crc32(repr(key).encode()))


def db(x: float) -> float:
    return 10 ** (x / 20)


def to_db(x) -> float:
    return float(20 * np.log10(max(float(x), 1e-12)))


def secs(d: float) -> int:
    return max(1, int(round(d * SR)))


def tline(d: float) -> np.ndarray:
    return np.arange(secs(d)) / SR


def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def cents(c: float) -> float:
    return 2 ** (c / 1200)


# ------------------------------------------------------------------ mixing helpers

def add(dst: np.ndarray, src: np.ndarray, at: float | int, gain: float = 1.0, wrap: bool = False) -> None:
    """Adds src into dst at `at` (seconds if float, samples if int). wrap=True folds the tail back to the start."""
    i = secs(at) if isinstance(at, float) and at > 0 else int(at)
    n = len(dst)
    if wrap:
        i %= n
        pos = 0
        while pos < len(src):
            m = min(n - i, len(src) - pos)
            dst[i:i + m] += src[pos:pos + m] * gain
            pos += m
            i = 0
        return
    if i < 0:
        src = src[-i:]
        i = 0
    m = min(n - i, len(src))
    if m > 0:
        dst[i:i + m] += src[:m] * gain


def stereo(x: np.ndarray, pan: float = 0.0) -> np.ndarray:
    """Constant-power pan, -1 left … 1 right."""
    if x.ndim == 2:
        a = np.cos((pan + 1) * np.pi / 4) * np.sqrt(2)
        b = np.sin((pan + 1) * np.pi / 4) * np.sqrt(2)
        return x * np.array([a, b])
    a = (pan + 1) * np.pi / 4
    return np.column_stack([x * np.cos(a), x * np.sin(a)])


def fade(x: np.ndarray, fin: float = 0.0, fout: float = 0.0) -> np.ndarray:
    y = x.copy()
    shape = (lambda w: w[:, None]) if x.ndim == 2 else (lambda w: w)
    if fin > 0:
        n = min(secs(fin), len(y))
        y[:n] *= shape(0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n))
    if fout > 0:
        n = min(secs(fout), len(y))
        y[-n:] *= shape(0.5 + 0.5 * np.cos(np.pi * (np.arange(n) + 1) / n))
    return y


def pad(x: np.ndarray, n: int) -> np.ndarray:
    if len(x) >= n:
        return x[:n]
    return np.concatenate([x, np.zeros((n - len(x),) + x.shape[1:])])


def norm(x: np.ndarray, peak: float = 1.0) -> np.ndarray:
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


def interp_env(points: list[tuple[float, float]], n: int, exp: bool = False) -> np.ndarray:
    ts = np.array([p[0] for p in points]) * SR
    vs = np.array([p[1] for p in points], float)
    x = np.arange(n)
    if exp:
        return np.exp(np.interp(x, ts, np.log(np.maximum(vs, 1e-6))))
    return np.interp(x, ts, vs)


# ------------------------------------------------------------------ noise

def white(n: int, r: np.random.Generator) -> np.ndarray:
    return r.standard_normal(n)


def shaped_noise(n: int, r: np.random.Generator, curve, ch: int = 1) -> np.ndarray:
    """Periodic (seamlessly looping) noise whose magnitude follows curve(freqs in Hz) → linear gain. RMS = 1."""
    f = np.fft.rfftfreq(n, 1 / SR)
    mag = np.asarray(curve(np.maximum(f, 1.0)), float)
    mag[0] = 0
    out = []
    for _ in range(ch):
        spec = mag * (r.standard_normal(len(f)) + 1j * r.standard_normal(len(f)))
        y = np.fft.irfft(spec, n)
        out.append(y / (np.sqrt(np.mean(y ** 2)) + 1e-12))
    return out[0] if ch == 1 else np.column_stack(out)


def band_curve(lo: float, hi: float, slope: float = 2.0, tilt_db_oct: float = 0.0):
    """Band-pass magnitude with soft edges (slope = filter order) and a spectral tilt."""
    def c(f):
        g = 1 / np.sqrt(1 + (lo / f) ** (2 * slope)) / np.sqrt(1 + (f / hi) ** (2 * slope))
        return g * 10 ** (tilt_db_oct * np.log2(np.maximum(f, lo) / 1000) / 20)
    return c


def bumps(base, peaks):
    """Adds resonances [(freq, q, gain_db)] to a magnitude curve."""
    def c(f):
        g = np.asarray(base(f), float)
        for fc, q, gdb in peaks:
            g = g * (1 + (db(gdb) - 1) / (1 + (q * (f / fc - fc / f)) ** 2))
        return g
    return c


def slow_noise(n: int, r: np.random.Generator, rate: float, loop: bool = True) -> np.ndarray:
    """Smooth random curve with unit RMS and energy up to `rate` Hz (periodic over n)."""
    return shaped_noise(n, r, lambda f: 1 / (1 + (f / rate) ** 4) * (f <= rate * 6))


# ------------------------------------------------------------------ filters

def lp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, min(fc, SR * 0.49), "low", fs=SR, output="sos"), x, axis=0)


def hp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, "high", fs=SR, output="sos"), x, axis=0)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, min(hi, SR * 0.49)], "band", fs=SR, output="sos"), x, axis=0)


def peak_sos(fc, q, gain_db):
    a = db(gain_db / 2)
    w = 2 * np.pi * fc / SR
    al = np.sin(w) / (2 * q)
    b = np.array([1 + al * a, -2 * np.cos(w), 1 - al * a])
    d = np.array([1 + al / a, -2 * np.cos(w), 1 - al / a])
    return np.concatenate([b / d[0], d / d[0]])[None, :]


def shelf_sos(fc, gain_db, high=True, s=0.8):
    a = db(gain_db / 2)
    w = 2 * np.pi * fc / SR
    c = np.cos(w)
    al = np.sin(w) / 2 * np.sqrt((a + 1 / a) * (1 / s - 1) + 2)
    k = 2 * np.sqrt(a) * al
    sgn = 1 if high else -1
    b = np.array([a * ((a + 1) + sgn * (a - 1) * c + k), -sgn * 2 * a * ((a - 1) + sgn * (a + 1) * c), a * ((a + 1) + sgn * (a - 1) * c - k)])
    d = np.array([(a + 1) - sgn * (a - 1) * c + k, sgn * 2 * ((a - 1) - sgn * (a + 1) * c), (a + 1) - sgn * (a - 1) * c - k])
    return np.concatenate([b / d[0], d / d[0]])[None, :]


def eq(x, *bands):
    """bands: ('peak', f, q, dB) | ('low', f, dB) | ('high', f, dB) | ('hp', f) | ('lp', f)."""
    for b in bands:
        if b[0] == "peak":
            x = signal.sosfilt(peak_sos(*b[1:]), x, axis=0)
        elif b[0] == "low":
            x = signal.sosfilt(shelf_sos(b[1], b[2], False), x, axis=0)
        elif b[0] == "high":
            x = signal.sosfilt(shelf_sos(b[1], b[2], True), x, axis=0)
        elif b[0] == "hp":
            x = hp(x, b[1])
        elif b[0] == "lp":
            x = lp(x, b[1])
    return x


def circ_filter(x: np.ndarray, curve) -> np.ndarray:
    """Zero-phase filter that keeps loops seamless."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.asarray(curve(np.maximum(f, 1.0)), float)
    X = np.fft.rfft(x, axis=0)
    return np.fft.irfft(X * (g[:, None] if x.ndim == 2 else g), len(x), axis=0)


def circ_convolve(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Circular convolution: reverb for loops, the tail wraps around. ir may be longer than x."""
    n = len(x)
    if ir.ndim == 1:
        ir = ir[:, None]
    if x.ndim == 1:
        x = x[:, None]
    k = np.zeros((n, ir.shape[1]))
    for i in range(0, len(ir), n):
        part = ir[i:i + n]
        k[:len(part)] += part
    ch = max(x.shape[1], ir.shape[1])
    X = np.fft.rfft(np.broadcast_to(x, (n, ch)) if x.shape[1] == 1 else x, axis=0)
    K = np.fft.rfft(k, axis=0)
    y = np.fft.irfft(X * K, n, axis=0)
    return y if ch > 1 else y[:, 0]


def convolve(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    if x.ndim == 1 and ir.ndim == 1:
        return signal.oaconvolve(x, ir)
    a = x[:, None] if x.ndim == 1 else x
    b = ir[:, None] if ir.ndim == 1 else ir
    ch = max(a.shape[1], b.shape[1])
    a = np.repeat(a, ch, 1) if a.shape[1] < ch else a
    b = np.repeat(b, ch, 1) if b.shape[1] < ch else b
    return np.column_stack([signal.oaconvolve(a[:, c], b[:, c]) for c in range(ch)])


# ------------------------------------------------------------------ modal synthesis

def resonate(exc: np.ndarray, freqs, amps, t60s, dur: float) -> np.ndarray:
    """Bank of two-pole resonators driven by an excitation signal. An impulse of area 1 gives sines of the given amps."""
    n = secs(dur)
    out = np.zeros(n)
    x = pad(exc, n)
    for f, a, t in zip(freqs, amps, t60s):
        if f >= SR * 0.45 or f < 15 or abs(a) < 1e-7:
            continue
        r = 10 ** (-3 / (max(t, 1e-3) * SR))
        w = 2 * np.pi * f / SR
        # Stop once the mode has decayed by 80 dB after the excitation.
        m = min(n, len(exc) + int(1.35 * t * SR) + 64)
        out[:m] += signal.lfilter([0.0, a * r * np.sin(w)], [1.0, -2 * r * np.cos(w), r * r], x[:m])
    return out


def pulse(ms: float, power: float = 1.0) -> np.ndarray:
    """Contact force of a collision lasting `ms`, unit area. Long contact = dull, short contact = bright."""
    n = max(2, int(round(ms * SR / 1000)))
    p = np.sin(np.pi * (np.arange(n) + 0.5) / n) ** (2 * power)
    return p / p.sum()


def damped(freqs, amps, t60s, dur, r: np.random.Generator | None = None) -> np.ndarray:
    """Sum of decaying sines with random phases (used where no physical excitation is needed)."""
    t = tline(dur)
    y = np.zeros(len(t))
    for f, a, d in zip(freqs, amps, t60s):
        if f >= SR * 0.46 or abs(a) < 1e-7:
            continue
        m = min(len(t), int(1.35 * d * SR) + 64)
        ph = r.uniform(0, 2 * np.pi) if r is not None else 0.0
        y[:m] += a * np.exp(-6.908 * t[:m] / d) * np.sin(2 * np.pi * f * t[:m] + ph)
    return y


def sweep(f: np.ndarray, phase0: float = 0.0) -> np.ndarray:
    """Phase (radians) of an oscillator whose frequency follows f (Hz per sample)."""
    return 2 * np.pi * np.cumsum(f) / SR + phase0


def saturate(x: np.ndarray, drive: float = 1.0) -> np.ndarray:
    return np.tanh(x * drive) / np.tanh(drive) if drive > 0 else x


# ------------------------------------------------------------------ rooms

def make_room(seed: str, rt: dict[float, float], size=(6.0, 5.0, 2.8), src=(0.8, 0.0), pre_ms=8.0, er_db=-6.0,
              tail_db=-10.0, bright=6500.0, length: float | None = None) -> np.ndarray:
    """Stereo impulse response (without the direct sound): image-source early reflections plus a diffuse tail whose
    decay time depends on frequency (rt: {Hz: seconds}). src = (distance, pan)."""
    r = rng("room", seed)
    fs = np.array(sorted(rt))
    dur = length or max(rt.values()) * 1.15
    n = secs(dur)
    out = np.zeros((n, 2))
    # Early reflections: listener slightly off-centre, two ears 0.34 m apart (a wide, natural stereo picture).
    L = np.array(size)
    lis = L * np.array([0.47, 0.38, 0.5])
    s = lis + np.array([src[1] * 1.6, src[0], 0.1])
    for nx in range(-2, 3):
        for ny in range(-2, 3):
            for nz in range(-1, 2):
                order = abs(nx) + abs(ny) + abs(nz)
                if order == 0 or order > 4:
                    continue
                img = np.array([2 * L[i] * np.ceil(k / 2) + (-1 if k % 2 else 1) * s[i] for i, k in enumerate((nx, ny, nz))])
                for ear in (0, 1):
                    e = lis + np.array([-0.17 if ear == 0 else 0.17, 0, 0])
                    d = np.linalg.norm(img - e) + r.uniform(-0.04, 0.04)
                    side = (img[0] - e[0]) / max(d, 0.1)
                    shadow = 1 + 0.45 * (side if ear else -side)
                    i = d / 343 * SR
                    g = shadow * 0.74 ** order / max(d, 0.5)
                    # Each bounce loses highs: a short smoothing kernel that widens with the order.
                    w = 2 + 3 * order
                    k = np.hanning(w + 2)[1:-1]
                    j = int(i)
                    if j + w < n:
                        out[j:j + w, ear] += g * k / k.sum() * (1 if (nx + ny + nz) % 2 == 0 else -0.85)
    er = out
    er *= db(er_db) / (np.sqrt(np.sum(er ** 2) / 2) + 1e-12)
    # Diffuse tail: octave noise bands with their own decay.
    tail = np.zeros((n, 2))
    centers = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 14000]
    t = np.arange(n) / SR
    for c in centers:
        t60 = float(np.interp(np.log2(c), np.log2(fs), [rt[f] for f in fs]))
        nz = r.standard_normal((n, 2))
        lo, hi = c / np.sqrt(2), min(c * np.sqrt(2), 21000)
        nz = bp(nz, lo, hi, 2)
        nz /= np.sqrt(np.mean(nz ** 2)) + 1e-12
        air = 1 / np.sqrt(1 + (c / bright) ** 2)
        tail += nz * (np.exp(-6.908 * t / t60) * air * (c / 1000) ** -0.12)[:, None]
    build = np.clip((t - pre_ms / 1000) / 0.03, 0, 1) ** 1.5
    tail *= build[:, None]
    tail *= db(tail_db) / (np.sqrt(np.sum(tail ** 2) / 2) + 1e-12)
    ir = er + tail
    return fade(hp(ir, 35), 0, min(0.2, dur * 0.2))


# ------------------------------------------------------------------ dynamics and loudness

def compress(x: np.ndarray, thresh_db: float, ratio: float, attack=0.01, release=0.15, knee=6.0, makeup=0.0, loop=False) -> np.ndarray:
    """RMS-ish bus compressor. Detector runs on 1-ms blocks; loop=True warms up on the end of the signal."""
    b = 48
    m = np.max(np.abs(x), axis=1) if x.ndim == 2 else np.abs(x)
    n = len(m)
    k = int(np.ceil(n / b))
    pw = np.sqrt(np.add.reduceat(m ** 2, np.arange(0, n, b)) / b)
    lv = 20 * np.log10(pw + 1e-9)
    over = lv - thresh_db
    g = np.where(over < -knee / 2, 0, np.where(over > knee / 2, over, (over + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1)
    aa, ar = np.exp(-b / SR / attack), np.exp(-b / SR / release)
    out = np.empty(k)
    s = 0.0
    seq = list(g)
    if loop:
        for v in seq[-1500:]:
            c = aa if v < s else ar
            s = c * s + (1 - c) * v
    for i, v in enumerate(seq):
        c = aa if v < s else ar
        s = c * s + (1 - c) * v
        out[i] = s
    if loop:
        xp = np.concatenate([[-b / 2], np.arange(k) * b + b / 2, [k * b + b / 2]])
        fp = np.concatenate([[out[-1]], out, [out[0]]])
    else:
        xp, fp = np.arange(k) * b + b / 2, out
    gain = 10 ** ((np.interp(np.arange(n), xp, fp) + makeup) / 20)
    return x * (gain[:, None] if x.ndim == 2 else gain)


def limit(x: np.ndarray, ceiling_db: float = -1.0, look_ms: float = 4.0, loop: bool = False) -> np.ndarray:
    """Look-ahead peak limiter on 4x-oversampled peaks."""
    c = db(ceiling_db)
    a = x if x.ndim == 2 else x[:, None]
    up = np.abs(signal.resample_poly(a, 4, 1, axis=0)).max(axis=1)
    pk = up[: len(a) * 4].reshape(-1, 4).max(axis=1)
    g = np.minimum(1.0, c / np.maximum(pk, 1e-9))
    if g.min() >= 1.0:
        return x
    w = secs(look_ms / 1000) | 1
    mode = "wrap" if loop else "nearest"
    g = minimum_filter1d(g, 2 * w + 1, mode=mode)
    k = np.hanning(2 * w + 3)[1:-1]
    k /= k.sum()
    h = len(k) // 2
    ext = np.concatenate([g[-h:], g, g[:h]]) if loop else np.concatenate([np.full(h, g[0]), g, np.full(h, g[-1])])
    g = np.convolve(ext, k, "valid")
    return x * (g[:, None] if x.ndim == 2 else g)


_KW = None


def _kweight(x):
    global _KW
    if _KW is None:
        # BS.1770 pre-filter and RLB filter for 48 kHz.
        _KW = np.array([
            [1.53512485958697, -2.69169618940638, 1.19839281085285, 1.0, -1.69065929318241, 0.73248077421585],
            [1.0, -2.0, 1.0, 1.0, -1.99004745483398, 0.99007225036621]])
    return signal.sosfilt(_KW, x, axis=0)


def loudness(x: np.ndarray) -> float:
    """Integrated loudness in LUFS (BS.1770 gating). Mono counts as one channel."""
    y = _kweight(x if x.ndim == 2 else x[:, None])
    w = secs(0.4)
    if len(y) < w:
        y = pad(y, w)
    p = np.cumsum(np.concatenate([[0], np.sum(y ** 2, axis=1)]))
    h = secs(0.1)
    st = np.arange(0, len(y) - w + 1, h)
    e = (p[st + w] - p[st]) / w
    l = -0.691 + 10 * np.log10(e + 1e-15)
    k = e[l > -70]
    if not len(k):
        return -99.0
    rel = -0.691 + 10 * np.log10(np.mean(k)) - 10
    k = e[(l > -70) & (l > rel)]
    return float(-0.691 + 10 * np.log10(np.mean(k)))


def momentary_max(x: np.ndarray, win: float = 0.4) -> float:
    """Loudest 400-ms (or `win`) window in LUFS: how loud a one-shot feels."""
    y = _kweight(x if x.ndim == 2 else x[:, None])
    w = secs(win)
    y = pad(y, max(len(y), w))
    p = np.cumsum(np.concatenate([[0], np.sum(y ** 2, axis=1)]))
    e = (p[w:] - p[:-w]) / w
    return float(-0.691 + 10 * np.log10(e.max() + 1e-15))


def true_peak_db(x: np.ndarray) -> float:
    return to_db(np.max(np.abs(signal.resample_poly(x, 4, 1, axis=0))))


# ------------------------------------------------------------------ files

def as_browser(x: np.ndarray) -> np.ndarray:
    """Chrome's Opus decoder starts 24 samples later than ffmpeg's (measured); loop points must fit what the game plays."""
    return x[24:]


def write_wav(path: Path, x: np.ndarray) -> None:
    from scipy.io import wavfile
    path.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(path, SR, x.astype(np.float32))


def read_audio(path: Path, ch: int = 2) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", str(ch), "-ar", str(SR), "-"],
                         check=True, capture_output=True).stdout
    y = np.frombuffer(raw, np.float32).astype(float)
    return y.reshape(-1, 2) if ch == 2 else y


def encode(x: np.ndarray, path: Path, kbps: int) -> int:
    """Opus in WebM. Returns the size in bytes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    ch = x.shape[1] if x.ndim == 2 else 1
    # TPDF dither is irrelevant for Opus, which takes float input.
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-", "-map_metadata", "-1",
                    "-fflags", "+bitexact", "-flags", "+bitexact", "-c:a", "libopus", "-b:a", f"{kbps}k", "-vbr", "on",
                    "-compression_level", "10", "-frame_duration", "20", "-f", "webm", str(path)],
                   input=x.astype(np.float32).tobytes(), check=True)
    return path.stat().st_size


def spectrogram_png(x: np.ndarray, path: Path, height: int = 512, width: int = 1600, fmax: float = 20000, floor: float = -100) -> None:
    """Log-frequency spectrogram for looking at sounds (magma-like map, no matplotlib needed)."""
    from PIL import Image, ImageDraw
    m = x.mean(axis=1) if x.ndim == 2 else x
    nfft = 4096
    hop = max(1, len(m) // width)
    m = np.concatenate([np.zeros(nfft // 2), m, np.zeros(nfft)])
    w = np.hanning(nfft)
    cols = []
    for i in range(width):
        seg = m[i * hop:i * hop + nfft]
        if len(seg) < nfft:
            break
        cols.append(np.abs(np.fft.rfft(seg * w)) / (nfft / 4))
    S = 20 * np.log10(np.array(cols).T + 1e-9)
    f = np.geomspace(30, fmax, height)[::-1]
    idx = f / (SR / nfft)
    lo = idx.astype(int)
    fr = (idx - lo)[:, None]
    img = S[lo] * (1 - fr) + S[lo + 1] * fr
    v = np.clip((img - floor) / (-floor), 0, 1)
    stops = np.array([[0, 0, 4], [60, 15, 110], [150, 45, 125], [225, 85, 95], [252, 160, 110], [252, 253, 191]], float)
    p = v * (len(stops) - 1)
    a = np.clip(p.astype(int), 0, len(stops) - 2)
    rgb = stops[a] * (1 - (p - a)[..., None]) + stops[a + 1] * (p - a)[..., None]
    im = Image.fromarray(rgb.astype(np.uint8))
    d = ImageDraw.Draw(im)
    for fm in (100, 1000, 10000):
        y = int(np.argmin(np.abs(f - fm)))
        d.line([(0, y), (12, y)], fill=(255, 255, 255))
        d.text((14, y - 5), str(fm), fill=(255, 255, 255))
    total = len(x) / SR
    step = max(0.1, 10 ** np.floor(np.log10(total / 4)))
    k = 0.0
    while k < total:
        d.line([(int(k / total * len(cols)), height - 6), (int(k / total * len(cols)), height)], fill=(255, 255, 255))
        k += step
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)
