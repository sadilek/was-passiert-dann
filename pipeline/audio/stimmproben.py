"""Casting for Adele's voice: the same two sentences by several speech models, with measurements.

    pipeline/.venv/bin/python pipeline/audio/stimmproben.py          fetch what is missing and measure everything
    results: pipeline/cache/stimmproben/<modell>-<stimme>.wav + tabelle.txt

Speech recognition runs locally (hoertest.py), no recording is uploaded.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib import openrouter as o  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "cache" / "stimmproben"
TEXT = ("Der Laser tut, was man ihm sagt. Das Feuer tut, was es will. Löschsand steht links neben der Tür. "
        "Heute Morgen ist mir eine Rakete in den Garten gefallen. Einen halben Meter lang, noch warm.")
DIRECTION = (
    "Adele Zwirbel, Erfinderin, eine Frau Anfang sechzig, liest einen Eintrag aus ihrem Notizbuch vor, für eine einzelne Person, die sie mag. "
    "Muttersprachliches Hochdeutsch ohne Akzent. Reife, warme, etwas raue Altstimme, trocken und hellwach, mit einem Schmunzeln, das man hört, "
    "aber nie zeigt. Ruhiges Erzähltempo, kurze Pausen nach den Punkten; die Pointe beiläufig, ohne sie zu betonen. "
    "Nah am Mikrofon, leise Wohnzimmerlautstärke. Kein Werbeton, kein Märchentantenton, kein Lachen."
)
DIRECTION_EN = (
    "German woman in her early sixties, an inventor reading from her own notebook to one person she likes. Native standard German. Mature, warm, "
    "slightly husky alto; dry, wide awake, a hidden smile. Calm storytelling pace, short pauses after sentences, punch lines thrown away casually. "
    "Close to the microphone, living-room volume. No advertising tone, no fairy-tale voice, no laughing."
)
GEMINI, ELEVEN, INWORLD, SEED = "google/gemini-3.8-flash-tts", "elevenlabs/eleven-v4", "inworld/inworld-tts-2", "bytedance-seed/seed-audio-1-5"
CAST: list[tuple[str, str, dict]] = [
    *[(GEMINI, v, {"fmt": "wav", "instructions": DIRECTION}) for v in ("Gacrux", "Vindemiatrix", "Sulafat")],
    *[(ELEVEN, v, {"tag": "[dry, warm, wry, unhurried] "}) for v in ("matilda", "alice", "lily")],
    *[(INWORLD, v, {"fmt": "wav", "instructions": DIRECTION_EN}) for v in ("Heike", "Birgit", "Sabine", "Judith")],
    (SEED, "", {"prompt": f"{DIRECTION_EN} Only her voice, no music, no sound effects, dry room. She says in German: \"{{}}\""}),
]


def fetch(model: str, voice: str, extra: dict, text: str, out: Path) -> Path:
    """One recording as WAV 48 kHz mono."""
    if out.exists():
        return out
    e = dict(extra)
    fmt = e.pop("fmt", "mp3")
    text = e.pop("prompt", "{}").replace("{}", e.pop("tag", "") + text)
    body = {"model": model, "input": text, "response_format": fmt, **({"voice": voice} if voice else {}), **e}
    raw, _ = o.request("POST", "/audio/speech", body, est=0.005 + 0.0001 * len(text), note=f"stimme {out.stem}")
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".roh")
    tmp.write_bytes(raw)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-ac", "1", "-ar", "48000", "-c:a", "pcm_f32le", str(out)], check=True)
    tmp.unlink()
    return out


def pitch(x: np.ndarray, sr: int) -> np.ndarray:
    """F0 per 10 ms of the clearly voiced frames (normalised autocorrelation, 90–420 Hz)."""
    from scipy.signal import resample_poly

    x = resample_poly(x, 1, 6)
    sr //= 6
    n, hop = int(0.045 * sr), sr // 100
    lo, hi = sr // 420, sr // 90
    loud = np.sqrt(np.mean(x**2)) * 0.35
    f = []
    for i in range(0, len(x) - n - hi, hop):
        w = x[i:i + n]
        if np.sqrt(np.mean(w**2)) < loud:
            continue
        w = w - w.mean()
        c = np.array([np.dot(w, x[i + k:i + k + n]) / (np.linalg.norm(w) * np.linalg.norm(x[i + k:i + k + n]) + 1e-12) for k in range(lo, hi)])
        k = int(np.argmax(c))
        # The first strong peak, not a multiple of the period.
        first = next((j for j in range(1, len(c) - 1) if c[j] > 0.9 * c[k] and c[j] >= c[j - 1] and c[j] >= c[j + 1]), k)
        if c[first] > 0.75:
            f.append(sr / (lo + first))
    return np.array(f)


def measure(f: Path) -> dict:
    from dsp import read_audio, SR

    x = np.atleast_2d(read_audio(f))
    x = (x.T if x.shape[0] > x.shape[1] else x).mean(axis=0)
    env = np.sqrt(np.convolve(x**2, np.ones(SR // 50) / (SR // 50), "same"))[:: SR // 100]
    top = np.percentile(env, 95)
    on = np.flatnonzero(env > top * 0.03)
    a, b = on[0] / 100, on[-1] / 100
    gaps, run = [], 0
    for q in env[on[0]:on[-1]] < top * 0.05:
        run = run + 1 if q else (gaps.append(run / 100) or 0 if run > 22 else 0)
    p = pitch(x, SR)
    s = np.abs(np.fft.rfft(x))**2
    fr = np.fft.rfftfreq(len(x), 1 / SR)
    top_hz = fr[np.flatnonzero(np.convolve(s, np.ones(400) / 400, "same") > s.max() * 1e-7)[-1]]
    return {"dauer": b - a, "f0": float(np.median(p)), "spanne": float(12 * np.log2(np.percentile(p, 90) / np.percentile(p, 10))),
            "pausen": gaps, "grund": float(20 * np.log10(np.percentile(env, 3) / top + 1e-9)), "bis": float(top_hz)}


if __name__ == "__main__":
    from hoertest import transcribe, distance

    files = []
    for m, v, extra in CAST:
        f = OUT / f"{m.split('/')[1]}{'-' + v if v else ''}.wav"
        try:
            files.append(fetch(m, v, extra, TEXT, f))
        except RuntimeError as err:
            print("FEHLER", f.stem, err, flush=True)
    said = transcribe(files)
    lines = []
    for f in files:
        k = measure(f)
        lines.append(f"{f.stem:34} {k['dauer']:5.1f} s  F0 {k['f0']:4.0f} Hz  Spanne {k['spanne']:4.1f} HT  Pausen {[round(g, 2) for g in k['pausen']]}  "
                     f"Grund {k['grund']:5.0f} dB  bis {k['bis'] / 1000:4.1f} kHz  Abweichung {distance(TEXT, said[f][0]):.2f}  p {said[f][1]:.2f}  {said[f][0]}")
    (OUT / "tabelle.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
