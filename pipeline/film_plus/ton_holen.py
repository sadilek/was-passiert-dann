"""Adele's two lines and the score of the opening film, fetched once each: pipeline/.venv/bin/python pipeline/film_plus/ton_holen.py [stimme] [rest] [musik]

Voice: the one of the game (Gemini TTS, Vindemiatrix, same direction as pipeline/audio/plus/voice.py). Music: Google Lyria like the rest
of the `plus` score, written for this cut: every scene of 3.5 s holds four bars, so all cuts fall on a downbeat.
Results: pipeline/cache/film_plus/ton/. Which take is used is decided in schnitt.py.
"""
import sys

from bezahlt import CACHE, HERE, _allow, _log, _note, openrouter as o  # noqa: F401

sys.path.insert(0, str(HERE.parent / "audio"))
from lyria import COMMON, MODEL, MOTIF, kind, sse_audio  # noqa: E402
from stimmproben import DIRECTION, GEMINI, fetch  # noqa: E402

TON = CACHE / "ton"
WORTGETREU = " Lies wortgetreu, keine Verkürzungen oder Ergänzungen. Sprich die Satzenden deutlich."
SAETZE = {
    "weg": ("Ich bin dann mal weg.", " Sie sagt es im Hinausgehen zu ihrer leeren Werkstatt, beiläufig und gut gelaunt, als ginge sie nur Brot holen."),
    "rest": ("Fast fertig. Den Rest schaffst du.", " Sie sagt es leise und mit Zutrauen zu der Person, die ihre Maschine zu Ende bauen soll. Nach „Fast fertig.“ eine kleine Pause."),
}
MUSIK = "\n".join([
    "Opening film of a game about chain-reaction machines: a marble sets off one contraption after another through an old inventor's house, faster and faster, until the chain stops dead one step before the end. "
    "D minor, fast 3/4 time felt in one, 205.7 BPM (quarter note), every bar lasts exactly 0.875 seconds, four bars are exactly 3.5 seconds. Constant tempo from the first note to the last, starts on the downbeat at 0:00 without any pickup.",
    MOTIF.format(fifth="A", root="D") + ".", "",
    "Timetable, follow it exactly:",
    "[0:00.0] 4 bars, attic: a pizzicato bass note on every downbeat, ticking wood, plucked violas on two and three, the theme on a music box. Light, curious, already in full tempo. Chords: Dm | Dm | Gm | A7",
    "[0:03.5] 4 bars, kitchen: brushes, spoons and teacups join as percussion, pizzicato strings and clarinet play the theme, bouncing. Chords: Dm | Bb | Em7b5 | A7",
    "[0:07.0] 4 bars, laboratory: marimba and cello ostinato in eighth notes, tremolo strings rise, low timpani on the downbeats, tension growing. Chords: Dm | Dm/C | Bb | A7",
    "[0:10.5] 4 bars, observatory: the climax, whole orchestra, french horns and violins sing the theme broad and bold, timpani roll, cymbal, glockenspiel. Chords: Gm | Dm/A | Em7b5 | A7",
    "[0:14.0] 3 bars: everything drops away except a dry staccato of strings and wood that runs downwards like falling dominoes, one hard accent on the downbeat of the third bar at 0:15.75.",
    "[0:16.6] sudden dead stop. Two seconds of complete silence.",
    "[0:18.7] a music box alone, very soft and slow, plays the first five notes of the theme, A, B flat, A, G, A, and does not reach the D. It ends open, like a question. Silence. End.", "",
    COMMON.replace("Background music for a calm puzzle game about chain-reaction machines built by an elderly inventor: ", "")
          .replace(", never like a film trailer", "").replace("warm, dry-humoured", "Warm, dry-humoured"),
    "The whole recording is only about 23 seconds long.",
])


# "Rest" and "fast" are English words as well: takes 1 to 3 say "Rest" with an American r. The direction has to name the sound, and a word
# before it keeps the model in German; what is not wanted is cut off in the edit.
DEUTSCH = (" Die Sprecherin ist in Hannover aufgewachsen und spricht kein Englisch. „Rest“ und „fast“ sind hier deutsche Wörter: das R in „Rest“ ist das "
           "deutsche Zäpfchen-R, hinten im Rachen gerieben wie in „Rose“ oder „Regen“, niemals ein englisches oder amerikanisches R; „fast“ hat ein "
           "kurzes, helles deutsches A wie in „Ast“.")
NEU = {
    "rest-d": "Fast fertig. Den Rest schaffst du.",
    "rest-e": "So. Fast fertig. Und den Rest, den schaffst du.",
    "rest-f": "Ich bin gleich so weit. Fast fertig. Den Rest schaffst du.",
}


def rest() -> None:
    """New takes of the last line with a German r."""
    for name, text in NEU.items():
        for take in (1, 2, 3):
            out = TON / f"{name}-{take}.wav"
            if out.exists():
                continue
            _allow(0.01)
            fetch(GEMINI, "Vindemiatrix", {"fmt": "wav", "instructions": DIRECTION + SAETZE["rest"][1] + WORTGETREU + DEUTSCH}, text, out)
            _note(f"stimme-{name}-{take}", {"art": "stimme", "model": GEMINI, "key": "", "kosten": 0.006, "geschaetzt": True, "prompt": text})


def stimme() -> None:
    for name, (text, spiel) in SAETZE.items():
        for take in (1, 2, 3):
            out = TON / f"{name}-{take}.wav"
            if out.exists():
                continue
            _allow(0.01)
            fetch(GEMINI, "Vindemiatrix", {"fmt": "wav", "instructions": DIRECTION + spiel + WORTGETREU}, text, out)
            _note(f"stimme-{name}-{take}", {"art": "stimme", "model": GEMINI, "key": "", "kosten": 0.006, "geschaetzt": True, "prompt": text})


def musik() -> None:
    for take in (1, 2):
        if next(TON.glob(f"musik-{take}.*"), None):
            continue
        _allow(0.10)
        body = {"model": MODEL, "messages": [{"role": "user", "content": MUSIK}], "modalities": ["audio", "text"], "stream": True}
        raw, _ = o.request("POST", "/chat/completions", body, est=0.10, note=f"film_plus/musik-{take}")
        audio, text = sse_audio(raw)
        if len(audio) < 100_000:
            raise RuntimeError(f"kein Ton: {text[:300]}")
        TON.mkdir(parents=True, exist_ok=True)
        (TON / f"musik-{take}.{kind(audio)}").write_bytes(audio)
        (TON / f"musik-{take}.txt").write_text(MUSIK + "\n\n---\n" + text)
        _note(f"musik-{take}", {"art": "musik", "model": MODEL, "key": "", "kosten": 0.10, "geschaetzt": True, "prompt": MUSIK})


if __name__ == "__main__":
    want = sys.argv[1:] or ["stimme", "musik"]
    if "stimme" in want:
        stimme()
    if "stimme" in want or "rest" in want:
        rest()
    if "musik" in want:
        musik()
