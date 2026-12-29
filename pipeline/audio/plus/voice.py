"""Render existing diary entries. Explicit --fetch permits paid calls for missing takes."""
import hashlib
from pathlib import Path
import sys
import numpy as np
from scipy.signal import butter, sosfilt

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from stimme import texts
from stimmproben import DIRECTION, GEMINI, fetch
from dsp import db, encode, loudness, read_audio, SR

ROOT = HERE.parents[2]
CACHE = ROOT / "pipeline/cache/plus/stimme"
OUT = ROOT / "public/audio/plus/stimme"
DIRECTION += " Lies wortgetreu, keine Verkürzungen oder Ergänzungen. Sprich die Satzenden deutlich."


def prepare(f):
    x = sosfilt(butter(2, 70, 'highpass', fs=SR, output='sos'), read_audio(f,1))
    idx = np.flatnonzero(abs(x)>abs(x).max()*0.003)
    x = x[max(0,idx[0]-4800):idx[-1]+9600]
    return x * db(-18-loudness(x))


def cut(t):
    return round(t * SR)


def join(*clips):
    out = clips[0].copy()
    n = cut(.006)
    mix = np.linspace(0, 1, n)
    for clip in clips[1:]:
        out[-n:] += (clip[:n] - out[-n:]) * mix
        out = np.concatenate((out, clip[n:]))
    return out


# Remove only the marked breaths, mouth clicks and overlong silences.
# Times refer to the uncompressed trimmed recording, before any cuts.
CUTS = {
    "level-15-tipp-1-5c93d8d435": [(3.30, 3.75)],
    "level-02-tipp-1-e28303dbb8": [(0, 0.44), (5.72, 6.08)],
    "level-02-tipp-2-40fed44a04": [(2.42, 2.91), (4.59, 4.99)],
    "level-05-ziel-1ce106f317": [(1.03, 1.35)],
    "level-07-ziel-ca9fcd2879": [(1.83, 2.56)],
    "level-08-ziel-a55419393e": [(1.63, 2.014)],
    "level-10-tipp-2-1713fc56e6": [(4.93, 5.69), (9.46, 10.05)],
    "level-10-tipp-3-a85046265d": [(5.42, 6.35), (13.07, 13.8)],
    "level-12-tipp-2-edb59c8f54": [(3.47, 4.08)],
    "level-12-tipp-3-7fd94b4597": [(7.48, 7.92), (13.89, 14.4)],
    "level-13-tipp-3-98c4aad466": [(4.12, 4.53), (7.89, 8.34), (14.93, 15.72)],
    "level-13-tipp-3-795d65a040": [(4.84, 5.29), (8.34, 8.68), (11.52, 12.09)],
    "level-14-tipp-3-671edd5175": [(3.1, 3.8), (9.31, 9.86)],
    "level-17-tipp-3-e7d28a3d07": [(4.91, 5.37), (12.72, 13.52), (17.12, 17.74)],
    "level-17-tipp-3-6c550fca99": [(0, .43), (4.82, 5.24), (6.60, 6.99), (12.01, 12.78), (16.71, 17.07)],
    "level-18-tipp-3-744f59ad7f": [(8.04, 8.71)],
    "level-18-tipp-3-7474466062": [(7.52, 7.99)],
    "level-19-tipp-3-db71e00de2": [(4.68, 5.16), (13.83, 14.64), (24.39, 24.67)],
    "level-20-tipp-3-c8a27d7cc3": [(3.69, 4.13), (10.44, 11.16), (17.02, 17.73)],
    "level-01-tipp-1-4b17c183cf": [(3.62, 4.12)],
    "level-01-tipp-3-545f1452ac": [(4.56, 5.19)],
    "level-02-tipp-3-166ded8ebc": [(3.44, 3.80)],
    "level-03-ziel-ff09085155": [(1.37, 1.90)],
    "level-03-ziel-6a37886e3f": [(1.40, 2.12)],
    "level-03-tipp-1-aaf430cf41": [(2.27, 2.67), (4.60, 5.17)],
    "level-04-ziel-edaf00c4a5": [(0, .30), (2.19, 2.39), (3.72, 3.85)],
    "level-06-ziel-f5a736fb48": [(2.25, 2.79)],
    "level-06-tipp-3-4cd151158f": [(0, .66)],
    "level-08-ziel-60c5212aec": [(1.31, 1.98)],
    "level-08-tipp-1-38e4972158": [(4.78, 5.85), (7.94, 8.31)],
    "level-09-tipp-1-22bd7c674a": [(0, .56)],
    "level-10-tipp-2-4b6e8de9e3": [(7.98, 8.96)],
}


def edit(source, x):
    if source == "level-17-tipp-3-6c550fca99":
        # Tame the initial Z in „Zwei“ before the vowel.
        x[:cut(.66)] *= np.interp(np.arange(cut(.66)), [cut(.60), cut(.66)], [db(-5), 1])
    if source == "level-18-tipp-3-7474466062":
        # Keep a sentence break after „Kurve“ using room tone from before „Dort“.
        x = join(x[:cut(13.43)], x[cut(7.53):cut(7.80)], x[cut(14.24):])
    # All marks refer to the specific trimmed take, never a later script revision.
    for a, b in reversed(CUTS.get(source, [])):
        x = join(x[:cut(a)], x[cut(b):]) if a else x[cut(b):]
    if source == "level-08-ziel-60c5212aec":
        # The title begins immediately. Leave room for the first consonant.
        return np.pad(x, (cut(.24), 0))
    if source == "level-19-24456496ec":
        # Borrow the correctly spoken noun from the first hint.
        hint = prepare(CACHE / "level-19-tipp-1-4b3496177d.wav")
        return join(x[:cut(.627)], hint[cut(4.128):cut(4.735)] * 1.5, x[cut(1.20):])
    if source == "level-19-ziel-0bffaac6fe":
        other = prepare(CACHE / "level-13-ziel-f17af10b58.wav")
        return join(x[:cut(3.60)], other[cut(2.83):])
    if source == "level-13-ziel-f17af10b58":
        return x[cut(1.14):]
    if source == "level-16-tipp-3-4b995ada48":
        return join(x[:cut(6.31)], x[cut(6.74):])
    if source == "level-18-tipp-3-17fb137c85":
        return x[cut(1.53):]
    if source == "level-14-ziel-bd7c1cdc6c":
        # Reconstruct the German diphthong from "Auto".
        hint = prepare(CACHE / "level-20-tipp-1-b6cd6a1c9f.wav")
        return join(x[:cut(.092)], hint[cut(6.356):cut(6.535)], x[cut(.285):])
    if source == "level-09-db5e8aa294":
        from scipy.signal import resample_poly
        return resample_poly(x, 100, 110)
    return x


# Second takes: what went wrong the first time, added to the direction of this one text.
AGAIN = {
    "erste-nehmen": " Das erste Wort ist die Aufforderung „Zieh“ mit langem I, danach „ein Teil“ in der Einzahl. Freundlich und deutlich.",
    "teil-trampolin": " Nach „Trampolin“ eine deutliche Pause. Der zweite Satz beginnt mit „Gibt“ mit klarem G und B.",
    "teil-wippe": " Beginne mit dem einzelnen Wort „Wippe“, deutlich und betont, danach eine Pause von einer halben Sekunde.",
    "level-09": " Deutlich weibliche, warme Stimme in mittlerer Lage, ruhig erzählt, nicht gehetzt.",
    "level-16-tipp-3": " Ruhig, freundlich, mit wenig Druck, klar und nicht rau, nicht tiefer als sonst.",
    "level-03-ziel": " Der zweite Satz beginnt mit dem Imperativ „Bring“, ohne T am Ende.",
    "level-05-tipp-2": " Sprich „Was dort“ deutlich mit klarem D, nicht wie „Gott“.",
    "level-09-tipp-2": " Durchgehend dieselbe warme weibliche Altstimme, nicht tiefer, gleichmäßiges Tempo.",
    "level-10-ziel": " Sprich „Frühstück ist fertig“ langsam und vollständig, jedes Wort deutlich, danach eine kurze Pause. „Murmel“ im Singular.",
    "level-13-tipp-3": " Sprich „Bande“ mit klarem N und D, nicht wie „Bange“.",
    "level-15-tipp-1": " Sprich „brennt“ mit kurzem offenem E wie in „rennt“, nicht wie „brinnt“.",
    "level-17-tipp-3": " Sprich „Zwei große Rampen“ flüssig in einem Zug, in „Rampen“ das P und die Endung „-pen“ deutlich.",
    "level-54-ziel": " Nach dem Titel „An der Kasse“ eine deutliche Pause. Dann „Bring das Grammophon zum Spielen“, das letzte Wort mit deutlicher Endung „-len“.",
    "level-62-ziel": " Beginne mit „Aufstehen“: ein kurzes klares „Auf“ mit offenem Doppellaut, dann „stehen“, in einem Zug gesprochen.",
    "level-102-ziel": " Nach dem Titel eine deutliche Pause von einer halben Sekunde, die Stimme senkt sich. Der zweite Satz ist eine Aufforderung und beginnt mit „Weck“, ohne T am Ende.",
    "level-104-ziel": " Nach dem Titel eine deutliche Pause von einer halben Sekunde, die Stimme senkt sich. Der zweite Satz ist eine Aufforderung und beginnt mit „Weck“, ohne T am Ende.",
    "level-93-tipp-1": " Sprich „nichts“ hochdeutsch mit deutlichem CH und TS, nicht „nix“.",
    "level-100-ziel": " Nach „Hundert“ eine deutliche Pause. Dann die Aufforderung „Läute die Glocke und bring die Blume zum Blühen“: „Läute“ ohne T am Ende, „bring“ einsilbig.",
    "level-45-ziel": " Nach dem Titel „Am Trapez“ eine deutliche Pause. Dann „Bring das Grammophon zum Spielen“, das letzte Wort dreisilbig gedacht, mit deutlicher Endung „-len“.",
    "level-47-ziel": " Nach dem Titel „Die Feuerwehr“ eine deutliche Pause von einer halben Sekunde, die Stimme senkt sich. Der zweite Satz ist eine Aufforderung und beginnt mit „Weck“, ohne T am Ende.",
    "level-24": " Beginne deutlich mit „Auf einer alten Burg“, jedes Wort einzeln verständlich.",
}

selected = {x for x in sys.argv[1:] if not x.startswith("-")}
for name, text in texts().items():
    if selected and name not in selected:
        continue
    if not selected and ("-ziel" in name or "-tipp-" in name):
        continue
    direction = DIRECTION + AGAIN.get(name, "")
    key = hashlib.sha256((direction+text).encode()).hexdigest()[:10]
    f = CACHE / f"{name}-{key}.wav"
    if not f.exists():
        if "--fetch" not in sys.argv:
            print("missing", name)
            continue
        fetch(GEMINI, "Vindemiatrix", {"fmt":"wav","instructions":direction}, text, f)
    x = edit(f.stem, prepare(f))
    x[:480] *= np.linspace(0,1,480)
    x[-960:] *= np.linspace(1,0,960)
    x = .85*np.tanh(x/.85)
    encode(x, OUT / (name+'.webm'), 32)
    print(name,round(len(x)/SR,2),round(loudness(x),1),flush=True)
