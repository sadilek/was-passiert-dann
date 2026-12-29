"""Renders the music of the edition `pur`: python pipeline/audio/music.py [name …]

Writes pipeline/work/audio/wav/<name>-<layer>.wav (a loop is exactly one period) and work/audio/meta/<name>.json; build.py
encodes them for the game.
"""
from __future__ import annotations

import json
import sys
import time

import numpy as np

import songs
from dsp import SR, WORK, loudness, spectrogram_png, true_peak_db, write_wav
from score import make_pool, mix, render_tracks

def update_meta(name: str, entry: dict) -> None:
    f = WORK / "meta" / f"{name}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(entry, ensure_ascii=False, indent=1))


def build(name: str, pool) -> None:
    t = time.time()
    s = songs.SONGS[name]() if name in songs.SONGS else getattr(songs, name.split("-")[0])(*name.split("-")[1:])
    kind = name.split("-")[0]
    target = {"erfolg": -16.5, "fehlschlag": -20.0}.get(kind, -17.5)
    stems = mix(s, render_tracks(s, pool), pool, target)
    total = sum(stems.values())
    write_wav(WORK / "wav" / f"{name}.wav", total)
    for k, y in stems.items():
        write_wav(WORK / "wav" / f"{name}-{k}.wav", y)
    spectrogram_png(total, WORK / "png" / f"{name}.png")
    entry: dict = {"kind": kind, "loop": s.loop, "length": round(len(total) / SR, 5), "beat": round(60 / s.bpm, 6), "bar": round(60 / s.bpm * s.meter, 6),
                   "lufs": round(loudness(total), 1), "peak": round(true_peak_db(total), 1), "stems": {}}
    entry["stems"] = {k: {"lufs": round(loudness(y), 1)} for k, y in stems.items()}
    update_meta(name, entry)
    print(f"  {name}: {entry['length']:.1f} s, {entry['lufs']} LUFS, gerechnet in {time.time() - t:.0f} s", flush=True)


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    names = args or [*songs.SONGS, *(f"{k}-{w}" for w in songs.WORLDS for k in ("erfolg", "fehlschlag")), "grammophon"]
    with make_pool() as pool:
        for n in names:
            build(n, pool)


if __name__ == "__main__":
    main()
