"""Music with real instruments from Google Lyria (through OpenRouter), as raw material for klangwahl.py.

    pipeline/.venv/bin/python pipeline/audio/lyria.py                 fetch every take of volume 1 that is missing
    pipeline/.venv/bin/python pipeline/audio/lyria.py werkstatt:a2    fetch one more take of a piece
    pipeline/.venv/bin/python pipeline/audio/lyria.py --zeigen labor  print the prompt

Every call costs money and never gives the same music twice, so takes are kept: pipeline/cache/lyria/<piece>-<take>.*
Prompts contain descriptions of the music only, no names of artists or works.
"""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib import openrouter as o  # noqa: E402
from reisen import REISEN, prompt as travel  # noqa: E402
from songs import SONGS  # noqa: E402

CACHE = Path(__file__).resolve().parents[1] / "cache" / "lyria"
MODEL = "google/lyria-4"
COST = 0.10

COMMON = (
    "Purely instrumental, absolutely no vocals, no choir, no humming, no speech. Real acoustic instruments recorded close in a warm room, "
    "natural dynamics, expressive playing locked to a constant click track. No fade-in, no fade-out, no synthesizers, no sound effects. "
    "Background music for a calm puzzle game about chain-reaction machines built by an elderly inventor: "
    "warm, dry-humoured, curious, slightly quirky, never childish, never like a film trailer."
)

# Both editions of the game share composition, tempo, key and length (docs/VARIANTEN.md). What the musicians get is therefore
# a description of our own songs (songs.py): form, chord chart and how the melody moves.
MOTIF = "The theme is a short turn around the fifth of the key ({fifth}, its upper neighbour, back, its lower neighbour, back) in eighth notes that then leaps up to the root {root}"

PIECES: dict[str, dict] = {
    "werkstatt": {
        "key": "F major", "meter": "4/4", "root": "F", "fifth": "C", "feel": "medium swing feel",
        "text": "A morning in an old wood workshop, sun through dusty windows.",
        "a": "felt piano comping, nylon guitar, soft vibraphone, upright bass in two; clarinet has the theme, cello answers in the middle",
        "b": "the same tune now jaunty: walking upright bass, brushes on snare, woodblock ticking, pizzicato strings chattering, marimba, bassoon riff, clarinet and vibraphone sharing the theme, growing steadily fuller",
    },
    "dachboden": {
        "key": "A minor", "meter": "3/4", "root": "A", "fifth": "E", "feel": "slow-swaying waltz",
        "text": "Late afternoon in a dusty attic full of trunks and forgotten toys. Wistful and a little spooky, but kind.",
        "a": "a music box has the theme over felt piano, later a lonely violin, then the piano sings alone",
        "b": "the same waltz set in motion: plucked double bass on one, pizzicato strings on two and three, ticking clock-like rim clicks, accordion, french horn countermelody, celesta runs, tremolo strings building up",
    },
    "kueche": {
        "key": "G major", "meter": "4/4", "root": "G", "fifth": "D", "feel": "bouncy swing feel",
        "text": "A bright kitchen of enamel and copper, herbs, a kettle about to boil. Cheerful, light-footed, cheeky.",
        "a": "nylon guitar on two and four and upright bass; a flute whistles the theme, then accordion takes over the middle part, a few vibraphone notes",
        "b": "the same tune with full energy: gypsy-style rhythm guitar, walking bass, brushed drums, spoons and teacups as percussion, xylophone, pizzicato strings, clarinet trills, everything bubbling up",
    },
    "labor": {
        "key": "E minor", "meter": "5/4", "root": "E", "fifth": "B", "feel": "straight, hypnotic, counted 3+2",
        "text": "Night in a private laboratory: glass flasks, copper coils, amber lamps on teal shadows. Mysterious but friendly.",
        "a": "a rolling vibraphone pattern and soft upright bass; glass harmonica has the theme, later a sly solo cello",
        "b": "the same pattern now ticking like a machine: marimba and pizzicato cello ostinato, tight closed hi-hat, small metal clicks, low timpani, xylophone sixteenths, tremolo strings, tension rising",
    },
    "sternwarte": {
        "key": "D-flat major", "meter": "6/8", "root": "D flat", "fifth": "A flat", "feel": "gently rocking, two slow beats per bar",
        "text": "Blue hour in an old observatory with an open dome, first stars, brass instruments, warm lamps. Quiet wonder.",
        "a": "harp and felt piano arpeggios, warm sustained strings, celesta sparkles; french horn has the theme, then solo cello",
        "b": "the same theme taking off: flowing string ostinato, pizzicato bass, soft timpani, glockenspiel, horns and violins broad and hopeful, swelling step by step",
    },
    "titel": {
        "key": "D minor", "meter": "3/4", "root": "D", "fifth": "A", "feel": "lively, slightly crooked waltz",
        "text": "Main title theme of the game, memorable and charming, as if a clockwork came to life.",
        "form": [(8, "intro: music box alone with the theme over a few low piano notes"), (16, "theme on felt piano, upright bass and pizzicato strings play the waltz"),
                 (16, "theme on solo violin with cello counterline, brushes join"), (16, "middle part in F major on accordion, legato strings"),
                 (16, "theme on violin an octave higher, clarinet answering, glockenspiel, tambourine: the fullest moment"),
                 (8, "clarinet winds it down"), (8, "outro: music box alone as in the intro, ending on the dominant so that it can start over")],
    },
    "abspann": {
        "key": "F major, last third in G major", "meter": "3/4", "root": "F", "fifth": "C", "feel": "contented, unhurried waltz",
        "text": "End credits: heartfelt, warm and smiling, a farewell that promises to come back.",
        "form": [(8, "intro: felt piano and a few music box notes"), (16, "theme on felt piano alone"), (16, "theme on clarinet with cello, upright bass and pizzicato strings start the waltz"),
                 (16, "middle part on accordion with strings and brushes"), (16, "theme on full violins"), (16, "modulation up to G major, theme on violins and solo violin, glockenspiel, cymbal swell: the emotional peak"),
                 (8, "outro: felt piano and music box, turning back to F major, ending on C7 so that it can start over")],
    },
}
GAP = 2  # bars of silence after a part, in which its last notes ring out; they become the seamless loop


def clock(s: float) -> str:
    s = round(s, 1)
    return f"{int(s // 60)}:{s % 60:04.1f}"


def chart(song, a=0, b=None) -> str:
    """Chords per bar, four bars to a group."""
    b = b or song.bars
    bars = [" ".join(c.name for c in song.chords if abs(c.beat // song.meter - i) < 1e-6) for i in range(a, b)]
    return " || ".join(" | ".join(bars[i:i + 4]) for i in range(0, len(bars), 4))


def prompt(name: str, take: str = "a1") -> str:
    """Exact timetable in seconds plus chord chart."""
    if name in REISEN:
        return travel(REISEN[name], COMMON, MOTIF, take)
    p, song = PIECES[name], SONGS[name]()
    bar = song.beats * 60 / song.bpm / song.bars
    bpm = f"{song.bpm / 3:g} BPM (dotted quarter note), {song.bpm:g} eighth notes per minute" if song.meter == 6 else f"{song.bpm:g} BPM (quarter note)"
    out = [f"{p['text']} {p['key']}, {p['meter']} time, {bpm}, {p['feel']}. Constant tempo from beginning to end, every bar lasts exactly {bar:.3f} seconds.",
           MOTIF.format(**p) + "; it returns throughout.", "", "Timetable, follow it exactly:"]
    t = 0.0
    if "form" in p:
        k = 0
        for n, what in p["form"]:
            out.append(f"[{clock(t)}] {n} bars: {what}. Chords: {chart(song, k, k + n)}")
            k += n
            t += n * bar
        out.append(f"[{clock(t)}] silence, the last notes ring out naturally.")
    else:
        out.append(f"[{clock(t)}] Part A, {song.bars} bars, sparse and quiet, no drums: {p['a']}.")
        t += song.bars * bar
        out.append(f"[{clock(t)}] {GAP} bars of silence, the last notes of part A ring out naturally.")
        t += GAP * bar
        out.append(f"[{clock(t)}] Part B, the same {song.bars} bars and chords as part A in the same tempo, a machine has been set in motion: {p['b']}.")
        t += song.bars * bar
        out.append(f"[{clock(t)}] {GAP} bars of silence, the last notes ring out.")
        t += GAP * bar
        out.append(f"[{clock(t)}] Finale, 8 seconds: a short joyful flourish by the whole band, the theme runs upwards and lands on a bright final {p['root']} major chord that rings out. Then 3 seconds of silence.")
        t += 11
        out.append(f"[{clock(t)}] Afterword, 4 seconds: the theme once more very quietly, tired and comically deflated, sinking down (bassoon and pizzicato), a gentle shrug. Then silence. End.")
        out.append(f"Chord chart of both parts: {chart(song)}")
    return "\n".join(out + ["", COMMON])


def sse_audio(raw: bytes) -> tuple[bytes, str]:
    audio, text = b"", ""
    for line in raw.decode("utf-8", "replace").splitlines():
        if not line.startswith("data:") or line.strip() == "data: [DONE]":
            continue
        d = json.loads(line[5:])
        if "error" in d:
            raise RuntimeError(d["error"])
        for c in d.get("choices", []):
            delta = c.get("delta") or c.get("message") or {}
            text += delta.get("content") or ""
            a = delta.get("audio") or {}
            if a.get("data"):
                audio += base64.b64decode(a["data"])
            text += a.get("transcript") or ""
    return audio, text


def kind(b: bytes) -> str:
    return "mp3" if b[:3] == b"ID3" or b[:2] in (b"\xff\xfb", b"\xff\xf3") else "wav" if b[:4] == b"RIFF" else "flac" if b[:4] == b"fLaC" else "ogg" if b[:4] == b"OggS" else "pcm"


def fetch(name: str, take: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    done = [f for f in CACHE.glob(f"{name}-{take}.*") if f.suffix not in (".txt", ".sse")]
    if done:
        return done[0]
    # The sound has its own share of the budget, approved by the user (openrouter.py), which also has to pay for the voice.
    from stimme import SHARE, spent
    if spent() + COST > SHARE:
        raise RuntimeError(f"{name}-{take}: Ton bisher {spent():.2f} $ von {SHARE:.0f} $, der Anteil reicht nicht")
    body = {"model": MODEL, "messages": [{"role": "user", "content": prompt(name, take)}], "modalities": ["audio", "text"], "stream": True}
    raw, ctype = o.request("POST", "/chat/completions", body, est=COST, note=f"lyria {name}-{take}")
    audio, text = sse_audio(raw)
    if len(audio) < 100_000:
        (CACHE / f"{name}-{take}.sse").write_bytes(raw)
        raise RuntimeError(f"{name}-{take}: kein Ton ({ctype}, {len(audio)} Byte) {text[:300]}")
    f = CACHE / f"{name}-{take}.{kind(audio)}"
    f.write_bytes(audio)
    (CACHE / f"{name}-{take}.txt").write_text(prompt(name, take) + "\n\n---\n" + text)
    print(f"{f.name}: {len(audio) / 1024:.0f} KB  {text[:200]!r}", flush=True)
    return f


if __name__ == "__main__":
    want = [(a.split(":")[0], a.split(":")[1]) for a in sys.argv[1:] if ":" in a] or [(n, k) for n in PIECES for k in ("a1",)]
    if "--zeigen" in sys.argv:
        print(prompt(sys.argv[2]))
        sys.exit()
    for n, k in want:
        try:
            fetch(n, k)
        except RuntimeError as e:
            print("FEHLER", e, flush=True)
