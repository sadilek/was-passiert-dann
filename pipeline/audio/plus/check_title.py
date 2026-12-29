"""Verify the two phrases of level 8 separately if Whisper skips the heading.

Run after stimme.py. The marks refer to the edited Gegengewicht take only.
Require exact agreement with both phrases before adding the usual index entry.
"""
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dsp import SR, loudness, read_audio, write_wav
from hoertest import transcribe, words
from stimme import INDEX, VOICES, digest, texts

name = "level-08-ziel"
path = VOICES / (name + ".webm")
expected = texts()[name]
data = path.read_bytes()
x = read_audio(path)
with tempfile.TemporaryDirectory() as tmp:
    clips = [Path(tmp) / "title.wav", path]
    split = round(1.42 * SR)
    write_wav(clips[0], x[:split])
    # The full take already returns the exact second sentence.
    heard = transcribe(clips)
    said = heard[path][0]
    if words(said) != words(expected):
        said = heard[clips[0]][0] + " " + said
    print(said)
    if words(said) != words(expected) or data != path.read_bytes():
        sys.exit("Getrennte Prüfung fehlgeschlagen.")
index = json.loads(INDEX.read_text())
index[name] = {"s": round(len(x) / SR, 2), "l": round(loudness(x), 1),
               "t": digest(expected.encode()), "d": digest(data)}
INDEX.write_text(json.dumps(index, separators=(",", ":")))
