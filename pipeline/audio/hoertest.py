"""Listens to recordings with a local speech recogniser (Whisper large-v3-turbo through mlx, nothing leaves this machine).

    pipeline/.venv/bin/python pipeline/audio/hoertest.py <file …>
    transcribe(files) -> {file: (text, mean word probability, [(word, start, end, probability)])}
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

WORKER = """
import json, sys, mlx_whisper
out = {}
for f in sys.argv[1:]:
    r = mlx_whisper.transcribe(f, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="de", word_timestamps=True, condition_on_previous_text=False, temperature=0.0)
    out[f] = [r["text"].strip(), [(w["word"].strip(), float(w["start"]), float(w["end"]), float(w["probability"])) for s in r["segments"] for w in s["words"]]]
print("\\n@@" + json.dumps(out))
"""


def transcribe(files) -> dict:
    files = [Path(f) for f in files]
    if not files:
        return {}
    p = subprocess.run(["uv", "run", "--no-project", "--python", "3.13", "--with", "mlx-whisper", "python", "-c", WORKER, *map(str, files)],
                       capture_output=True, text=True)
    if "@@" not in p.stdout:
        raise RuntimeError(p.stderr[-2000:])
    r = json.loads(p.stdout.split("@@")[-1])
    return {f: (r[str(f)][0], sum(w[3] for w in r[str(f)][1]) / max(1, len(r[str(f)][1])), r[str(f)][1]) for f in files}


ZAHLEN = {w: str(i) for i, w in enumerate("null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf".split())}
ZAHLEN |= {"ein": "1", "einen": "1", "fünfzehn": "15", "zwanzig": "20", "dreissig": "30", "vierzig": "40", "fünfzig": "50", "hundert": "100",
           "hundertzwanzig": "120", "zweihundert": "200", "dreihundert": "300", "vierhundert": "400", "fünfhundert": "500", "tausend": "1000"}
ZAHLEN |= {"cm": "zentimeter"}
ZAHLEN |= {"weck": "weg"}  # sound the same, the recogniser cannot tell them apart


def words(t: str) -> list[str]:
    t = t.lower().replace("ß", "ss")
    return [ZAHLEN.get(w, w) for w in re.findall(r"[a-zäöü0-9]+", t)]


def distance(a: str, b: str) -> float:
    """Character edit distance of the normalised texts relative to the length: 0 = word for word."""
    a, b = "".join(words(a)), "".join(words(b))
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, cb in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (ca != cb))
    return row[-1] / max(1, len(a))


if __name__ == "__main__":
    for f, (t, p, _) in transcribe(sys.argv[1:]).items():
        print(f"{f.name}: p {p:.2f}  {t}")
