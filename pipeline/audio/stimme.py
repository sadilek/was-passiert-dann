"""Checks Adele's recordings against the texts of the game and writes public/audio/plus/stimme/index.json.

    pipeline/.venv/bin/python pipeline/audio/stimme.py            check what is new or changed
    pipeline/.venv/bin/python pipeline/audio/stimme.py --alles    listen to everything again
    pipeline/.venv/bin/python pipeline/audio/stimme.py --texte    print all texts with their ids
    pipeline/.venv/bin/python pipeline/audio/stimme.py --aufnehmen [--mit-levels] [id …]
                                                                  record what is missing or whose text has changed, then check.
                                                                  Goals and hints of the levels only with --mit-levels, because
                                                                  their texts change until the very end.

The recording itself is done by plus/voice.py (Gemini TTS, voice and direction chosen by Astra), which keeps every take by the
hash of its text and never pays twice. Apart from that nothing leaves this machine, speech recognition runs locally (hoertest.py). The game only plays what is listed in index.json, so a recording
whose text has changed since, or that says something else, stays silent until there is a new one.

index.json: {"<id>": {"s": seconds, "l": LUFS, "t": hash of the text, "d": hash of the file}}
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from dsp import SR, loudness, read_audio, true_peak_db  # noqa: E402
from hoertest import distance, transcribe  # noqa: E402

VOICES = ROOT / "public" / "audio" / "plus" / "stimme"
INDEX = VOICES / "index.json"
#: Share of wrong letters. Recognisers stumble over names; more than this is a wrong or missing word.
LIMIT = 0.04

READ = """
import { ANSAGEN, STIMMEN, levelId } from './src/ui/texte.ts';
import { LEVELS } from './src/levels/index.ts';
import { allParts, cardsOf } from './src/sim/index.ts';
Object.assign(STIMMEN, ANSAGEN);
for (const p of allParts()) for (const c of cardsOf(p)) STIMMEN[`teil-${c.id}`] = `${p.name}. ${c.text}`;
for (const l of LEVELS) {
  const id = levelId(l.n);
  if (l.story.trim()) STIMMEN[id] = l.story;
  if (l.goalText.trim()) STIMMEN[`${id}-ziel`] = `${l.title}${/[.!?]$/.test(l.title) ? '' : '.'} ${l.goalText}`;
  l.hints.forEach((t, i) => t.trim() && (STIMMEN[`${id}-tipp-${i + 1}`] = t));
}
console.log(JSON.stringify(STIMMEN));
"""


def texts() -> dict[str, str]:
    """Everything Adele says, by id: letters, rooms and remarks from src/ui/texte.ts; names of the parts; note, goal and hints from the levels."""
    return json.loads(subprocess.check_output([ROOT / "node_modules" / ".bin" / "tsx", "--input-type=module", "-e", READ], cwd=ROOT, stderr=subprocess.DEVNULL))


def digest(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()[:10]


#: Share of the sound in the project's OpenRouter budget, in dollars. Raised from 8 by the user on 2026-12-27, for ten travel
#: pieces and the voice of the second notebook.
SHARE = 11.0


def spent() -> float:
    """Cautious estimate: what music and voice have cost so far. The ledger puts Gemini speech about eight times too high (50 recordings of stage 5: 0.891 $ estimated, 0.1136 $ billed)."""
    log = json.loads((ROOT / "pipeline" / "work" / "openrouter.json").read_text())["log"]
    return sum(e["est"] * (0.15 if "tts" in e["model"] and "gemini" in e["model"] else 1) for e in log if any(m in (e.get("model") or "") for m in ("lyria", "tts", "eleven", "seed-audio", "audio")))


def record(want: dict[str, str]) -> None:
    ids = [a for a in sys.argv[1:] if not a.startswith("--")]
    known = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    late = lambda k: "-ziel" in k or "-tipp-" in k
    need = [k for k, t in want.items() if known.get(k, {}).get("t") != digest(t.encode()) and (k in ids if ids else "--mit-levels" in sys.argv or not late(k))]
    letters = sum(len(want[k]) for k in need)
    # Gemini 3.8 Flash TTS: 9 $ per million tokens, 25 tokens per second, about 14 letters per second.
    cost = letters / 14 * 25 * 9e-6
    print(f"{len(need)} Aufnahmen, {letters} Zeichen, geschätzt {cost:.2f} $; Ton bisher höchstens {spent():.2f} $ von {SHARE:.0f} $")
    if spent() + cost > SHARE:
        sys.exit("Das überschreitet den Anteil für den Ton.")
    if need:
        subprocess.run([sys.executable, str(Path(__file__).with_name("plus") / "voice.py"), "--fetch", *need], check=True)


def main() -> None:
    want = texts()
    if "--aufnehmen" in sys.argv:
        record(want)
    if "--texte" in sys.argv:
        for k, t in want.items():
            print(f"{k}\n  " + t.replace("\n", "\n  "))
        return
    old = json.loads(INDEX.read_text()) if INDEX.exists() and "--alles" not in sys.argv else {}
    index, todo = {}, {}
    for k, t in want.items():
        f = VOICES / f"{k}.webm"
        if not f.exists():
            continue
        e = {"t": digest(t.encode()), "d": digest(f.read_bytes())}
        if all(old.get(k, {}).get(a) == e[a] for a in e):
            index[k] = old[k]
        else:
            todo[k] = (f, e)
    heard = transcribe([f for f, _ in todo.values()])
    # The recogniser tends to skip a single first word. With silence before it, it does not.
    with tempfile.TemporaryDirectory() as d:
        again = {}
        for k, (f, _) in todo.items():
            if distance(want[k], heard[f][0]) > LIMIT:
                again[f] = Path(d) / f"{k}.wav"
                subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-af", "adelay=1200:all=1,apad=pad_dur=1", again[f]], check=True)
        second = transcribe(list(again.values())) if again else {}
        for k, (f, _) in todo.items():
            if f in again and distance(want[k], second[again[f]][0]) < distance(want[k], heard[f][0]):
                heard[f] = second[again[f]]
    bad = []
    for k, (f, e) in todo.items():
        said, p, _ = heard[f]
        d = distance(want[k], said)
        x = read_audio(f)
        print(f"{k:16} {len(x) / SR:5.1f} s  {loudness(x):6.1f} LUFS  {true_peak_db(x):5.1f} dBTP  Abweichung {d:.3f}  p {p:.2f}{'' if d <= LIMIT else '  FALSCH'}")
        if d > LIMIT:
            bad.append(k)
            print(f"    soll: {want[k]}\n    ist:  {said}")
        else:
            index[k] = {"s": round(len(x) / SR, 2), "l": round(loudness(x), 1), **e}
    if VOICES.exists():
        INDEX.write_text(json.dumps({k: index[k] for k in want if k in index}, separators=(",", ":")))
    missing = [k for k in want if k not in index and k not in bad]
    later = [k for k in missing if "-ziel" in k or "-tipp-" in k]
    missing = [k for k in missing if k not in later]
    empty = [f"level-{n:02d}" for n in range(1, 21) if f"level-{n:02d}" not in want]
    print(f"{len(index)} von {len(want)} Texten gesprochen und geprüft"
          + (f"; Aufnahme fehlt: {', '.join(missing)}" if missing else "") + (f"; falsch: {', '.join(bad)}" if bad else "")
          + (f"; Ziele und Tipps ohne Aufnahme: {len(later)}" if later else "")
          + (f"; noch ohne Text: {', '.join(empty)}" if empty else ""))


if __name__ == "__main__":
    main()
