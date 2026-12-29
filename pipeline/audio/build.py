"""Packs sounds and music of one edition into public/audio/<edition>/ (format: docs/TON-NOTIZEN.md).

    python pipeline/audio/build.py                 edition `pur`: pack what sfx.py, ambience.py and music.py rendered
    python pipeline/audio/build.py --all           render everything first (music about 4 minutes, effects a few seconds)
    python pipeline/audio/build.py etappen         edition `pur`: only the packs of the second volume (band2.py); nothing else changes
    python pipeline/audio/build.py plus <folder>   edition `plus` from WAV files; whatever is missing there, the game takes from `pur`

The folder for `plus` (every part of it is optional):
    klang/<id>-<n>.wav      variants 0, 1, 2 … of a sound id that exists in `pur`. A loop is exactly one period, no margins.
    musik/<piece>-<layer>.wav   layers bau, lauf, puls, spannung; musik/<piece>.wav for pieces with a single layer. Loops start on the
                            first beat and are exactly one period long, no margins and no fade-out.
    musik/stuecke.json      {"<piece>": {"bpm": 96, "meter": 4, "wechsel": 2.5}} where tempo or meter differ from `pur`;
                            wechsel = seconds of the cross-fade between bau and lauf
    mischung.json           {"bus": {"musik": 0, "effekte": 0, "raum": 0, "stimme": 0}, "pegel": {"domino*": -2, "ui_klick": 1}}, all in dB

Short sounds share one file each group (`effekte.pak`, `raum.pak`): a plain concatenation of WebM/Opus streams. klang.json
says where every variant starts, how long it is and how loud it feels (LUFS of the loudest 200 ms), so that the game can
mix in loudness units: the loudness of a file does not matter, only its content.
"""
from __future__ import annotations

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from fnmatch import fnmatch
from pathlib import Path

import numpy as np

import ambience  # noqa: F401
import band2  # noqa: F401
from dsp import OUT, SR, WORK, as_browser, encode, loudness, momentary_max, read_audio, secs
from sfx import SOUNDS

LOOP_MARGIN = 0.08
KBPS = {"bau": 72, "lauf": 80, "puls": 52, "spannung": 52, "mix": 80}
#: Music is cut into segments of about this length (s), each an Opus stream of its own, so that the game never has to decode
#: a whole piece. Every segment has some of the music before it in front (the encoder needs a run-up) and a little behind.
SEGMENT, FRONT, BACK = 6.0, 0.1, 0.05
PAK = {"sfx": "effekte.pak", "raum": "raum.pak", "hall": "effekte.pak", **{f"etappe-{n:02d}": f"etappe-{n:02d}.pak" for n in range(1, 11)}}


def put(f: Path, data: bytes) -> None:
    """Packs only take the place of the old ones together with their directory (write_index): a game that starts during a build
    must not find new packs next to old byte positions."""
    f.with_name(f.name + ".neu").write_bytes(data)


def best_cut(tracks: list[np.ndarray], length: float, margin: float) -> float:
    """Where to jump back. Every loop file holds `margin` seconds more on both sides, so the same music exists twice there,
    but Opus encodes the two copies slightly differently. Returns the start (s) at which all tracks agree best."""
    n, w = round(length * SR), 48
    lo, hi = secs(0.012), secs(2 * margin - 0.012)
    err = np.zeros(hi - lo)
    for x in tracks:
        a, b = x[lo - w:hi + w], x[lo - w + n:hi + w + n]
        gap = np.abs(a - b).reshape(len(a), -1).max(axis=1)
        d = gap + 0.1 * np.abs(a).reshape(len(a), -1).max(axis=1)
        level = np.sqrt((x ** 2).mean()) + 1e-9
        # Agreement around the cut, and above all no step at the cut itself.
        err += (np.convolve(d, np.hanning(2 * w + 1) / w, "valid")[:hi - lo] + 4 * gap[w:w + hi - lo]) / level
    return (lo + int(np.argmin(err))) / SR


def pack_sounds(out: Path, jobs: list[tuple[str, int]], load) -> dict[str, dict]:
    """Encodes the sounds, writes the .pak files and returns their directory. `load(name, i)` gives the samples."""
    tmp = WORK / "opus" / out.name
    tmp.mkdir(parents=True, exist_ok=True)

    def one(j):
        n, i = j
        s = SOUNDS[n]
        y = load(n, i)
        meta = {"d": round(len(y) / SR, 4), "l": round(momentary_max(y, 0.2), 1)}
        if s["loop"]:
            m = secs(LOOP_MARGIN)
            y = np.concatenate([y[-m:], y, y[:m]])
        f = tmp / f"{n}-{i}.webm"
        encode(y, f, s["kbps"])
        if s["loop"]:
            meta["cut"] = round(best_cut([as_browser(read_audio(f))], meta["d"], LOOP_MARGIN), 5)
        return n, i, s["group"], f.read_bytes(), meta

    with ThreadPoolExecutor(10) as ex:
        done = list(ex.map(one, jobs))
    files: dict[str, bytearray] = {}
    sounds: dict[str, dict] = {}
    for n, _, g, data, meta in done:
        buf = files.setdefault(PAK[g], bytearray())
        e = sounds.setdefault(n, {"f": PAK[g], "v": [], **({"loop": meta["cut"]} if SOUNDS[n]["loop"] else {})})
        e["v"].append([len(buf), len(data), meta["d"], meta["l"]])
        buf += data
    out.mkdir(parents=True, exist_ok=True)
    for name, buf in files.items():
        put(out / name, buf)
        print(f"{name}: {len(buf) / 1024:.0f} KB")
    return sounds


def pack_music(out: Path, name: str, stems: dict[str, np.ndarray], loop: bool, meta: dict, kbps: dict[str, int] = KBPS) -> dict:
    """Encodes the layers of a piece as musik/<name>[-<layer>].pak and returns its entry for klang.json. `stems`: samples at 48 kHz,
    a loop is exactly one period; `meta`: beat and bar in seconds, perhaps `wechsel`."""
    n = max(len(y) for y in stems.values())
    k = max(1, round(n / SR / SEGMENT)) if loop else 1
    cuts = [round(i * n / k) for i in range(k + 1)]
    front, back = secs(FRONT), secs(BACK)
    tmp = WORK / "opus" / out.name / "musik"
    tmp.mkdir(parents=True, exist_ok=True)
    (out / "musik").mkdir(parents=True, exist_ok=True)

    def one(job):
        stem, i = job
        y = stems[stem]
        y = np.concatenate([y, np.zeros((n - len(y),) + y.shape[1:])])
        ends = (y[-front:], y[:back]) if loop else (np.zeros((front,) + y.shape[1:]), np.zeros((back,) + y.shape[1:]))
        f = tmp / f"{name}-{stem}-{i}.webm"
        encode(np.concatenate([ends[0], y, ends[1]])[cuts[i]:cuts[i + 1] + front + back], f, kbps[stem])
        return f.read_bytes()

    entry = {**meta, "length": round(n / SR, 5), "loop": loop, "cuts": cuts, "margin": FRONT, "stems": {}}
    with ThreadPoolExecutor(10) as ex:
        for stem in stems:
            parts = list(ex.map(one, [(stem, i) for i in range(k)]))
            f = f"musik/{name}{'' if stem == 'mix' else '-' + stem}.pak"
            put(out / f, b"".join(parts))
            entry["stems"][stem] = {"f": f, "s": [0, *np.cumsum([len(p) for p in parts]).tolist()]}
    total = sum(np.concatenate([y, np.zeros((n - len(y),) + y.shape[1:])]) for y in stems.values())
    print(f"  {name}: {n / SR:.2f} s, {k} Abschnitte, {sum(v['s'][-1] for v in entry['stems'].values()) / 1024:.0f} KB, {loudness(total):.1f} LUFS", flush=True)
    return entry


def clean_music(out: Path, music: dict) -> None:
    used = {v["f"] for m in music.values() for v in m["stems"].values()}
    for f in (out / "musik").glob("*"):
        if f"musik/{f.name.removesuffix('.neu')}" not in used:
            f.unlink()


def write_index(out: Path, sounds: dict, music: dict, **more) -> None:
    for f in out.rglob("*.neu"):
        f.replace(f.with_suffix(""))
    (out / "klang.json").write_text(json.dumps({"rate": SR, "sounds": sounds, "music": music, **more}, ensure_ascii=False, separators=(",", ":")))
    size = lambda d: sum(f.stat().st_size for f in d.rglob("*") if f.is_file()) / 1024 / 1024
    print(f"{len(sounds)} Klänge, {len(music)} Musikstücke; {out.name} {size(out):.1f} MB, public/audio gesamt {size(OUT.parent):.1f} MB")


def rendered(want) -> dict[str, dict]:
    return pack_sounds(OUT, [(n, i) for n, s in SOUNDS.items() if want(s) for i in range(s["variants"])],
                       lambda n, i: np.load(WORK / "sfx" / f"{n}-{i}.npy").astype(float))


def etappen() -> None:
    old = json.loads((OUT / "klang.json").read_text())
    new = rendered(lambda s: s["group"].startswith("etappe"))
    keep = {n: s for n, s in old["sounds"].items() if n in SOUNDS and not SOUNDS[n]["group"].startswith("etappe")}
    write_index(OUT, {**keep, **new}, old["music"])


def pur() -> None:
    sounds = rendered(lambda s: True)
    music = {}
    for f in sorted((WORK / "meta").glob("*.json")):
        m, name = json.loads(f.read_text()), f.stem
        if name == "grammophon":
            continue
        wav = lambda k: read_audio(WORK / "wav" / (f"{name}-{k}.wav"))
        music[name] = pack_music(OUT, name, {k: wav(k) for k in m["stems"]}, m["loop"], {"beat": m["beat"], "bar": m["bar"]})
    clean_music(OUT, music)
    write_index(OUT, sounds, music)


def channels(f: Path) -> int:
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=channels", "-of", "csv=p=0", str(f)], capture_output=True, text=True, check=True)
    return min(2, int(p.stdout.split()[0].strip(",")))


def plus(src: Path) -> None:
    out = OUT.parent / "plus"
    base = json.loads((OUT / "klang.json").read_text())
    wavs: dict[str, dict[int, Path]] = {}
    for f in sorted((src / "klang").glob("*.wav")):
        n, i = f.stem.rsplit("-", 1)
        if n not in base["sounds"]:
            sys.exit(f"{f}: die Klang-Id '{n}' gibt es nicht (docs/TON-NOTIZEN.md)")
        wavs.setdefault(n, {})[int(i)] = f
    for n, v in wavs.items():
        if sorted(v) != list(range(len(v))):
            sys.exit(f"{n}: Varianten müssen lückenlos bei 0 beginnen, vorhanden {sorted(v)}")
    sounds = pack_sounds(out, [(n, i) for n, v in wavs.items() for i in sorted(v)], lambda n, i: read_audio(wavs[n][i], channels(wavs[n][i]))) if wavs else {}

    given = json.loads((src / "musik" / "stuecke.json").read_text()) if (src / "musik" / "stuecke.json").exists() else {}
    layers: dict[str, dict[str, Path]] = {}
    for f in sorted((src / "musik").glob("*.wav")):
        name, _, stem = f.stem.rpartition("-")
        if name not in base["music"]:
            name, stem = f.stem, "mix"
        if name not in base["music"]:
            sys.exit(f"{f}: das Stück '{f.stem}' gibt es nicht (docs/TON-NOTIZEN.md)")
        if stem not in KBPS:
            sys.exit(f"{f}: unbekannte Lage '{stem}', erlaubt {', '.join(KBPS)}")
        layers.setdefault(name, {})[stem] = f
    music = {}
    for name, stems in layers.items():
        ref, g = base["music"][name], given.get(name, {})
        if "mix" not in stems and "bau" not in stems:
            sys.exit(f"{name}: die Lage 'bau' fehlt")
        x = {k: read_audio(f) for k, f in stems.items()}
        lengths = {len(y) for y in x.values()}
        if len(lengths) > 1 and ref["loop"]:
            sys.exit(f"{name}: die Lagen sind verschieden lang: {({k: len(y) for k, y in x.items()})}")
        n = max(lengths)
        if ref["loop"] and abs(n / SR - ref["length"]) > 0.02:
            print(f"  Hinweis {name}: {n / SR:.3f} s, in pur {ref['length']:.3f} s; beim Umschalten wird anteilig umgerechnet")
        beat = 60 / g["bpm"] if "bpm" in g else ref["beat"]
        music[name] = pack_music(out, name, x, ref["loop"], {
            "beat": round(beat, 6), "bar": round(beat * g["meter"], 6) if "meter" in g else round(ref["bar"] / ref["beat"] * beat, 6),
            **({"wechsel": g["wechsel"]} if "wechsel" in g else {})})
    clean_music(out, music)
    mixing = json.loads((src / "mischung.json").read_text()) if (src / "mischung.json").exists() else {}
    for p in mixing.get("pegel", {}):
        if not any(fnmatch(n, p) for n in base["sounds"]):
            sys.exit(f"mischung.json: '{p}' passt auf keinen Klang")
    write_index(out, sounds, music, **{k: mixing[k] for k in ("bus", "pegel") if k in mixing})


if __name__ == "__main__":
    here = Path(__file__).parent
    if "plus" in sys.argv:
        plus(Path(sys.argv[sys.argv.index("plus") + 1]))
    elif "etappen" in sys.argv:
        etappen()
    else:
        if "--all" in sys.argv:
            subprocess.run([sys.executable, str(here / "music.py")], check=True)
            subprocess.run([sys.executable, str(here / "sfx.py")], check=True)
        pur()
