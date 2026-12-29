"""Sound of the opening film: Adele, the score cut to the pictures, noises of the `plus` edition (missing ones from `pur`), a few of our own.

Everything is placed by the second of the clip in which it happens (PLAN in schnitt.py knows where that second went in the film).
"""
import json
import subprocess
import sys

import numpy as np

from bezahlt import CACHE, HERE

sys.path.insert(0, str(HERE.parent / "audio"))
from dsp import (ROOT, SR, add, bp, compress, convolve, db, eq, fade, hp, interp_env, limit, loudness, lp, momentary_max,  # noqa: E402
                 norm, pad, read_audio, resonate, rng, secs, shaped_noise, band_curve, slow_noise, stereo, true_peak_db, write_wav)
from instruments import MusicBox  # noqa: E402

TON = CACHE / "ton"
INDEX = {v: json.loads((ROOT / "public/audio" / v / "klang.json").read_text())["sounds"] for v in ("plus", "pur")}
# Measured in musik-1.mp3: first downbeat and length of a bar. In the film a bar lasts 0.875 s, so four of them fill a shot.
EINS, TAKT, SOLL = 1.76, 0.85738, 0.875
STIMME = {"weg": "weg-2", "rest": "rest-3"}


def klang(name: str, i: int = 0) -> np.ndarray:
    """A sound of the game as it is delivered, peak at 1."""
    v = "plus" if name in INDEX["plus"] else "pur"
    e = INDEX[v][name]
    at, size = e["v"][i % len(e["v"])][:2]
    file = TON / f"{v}-{name}-{i % len(e['v'])}.webm"
    file.write_bytes((ROOT / "public/audio" / v / e["f"]).read_bytes()[at:at + size])
    x = read_audio(file)
    file.unlink()
    return norm(x)


def laut(x: np.ndarray, lufs: float) -> np.ndarray:
    """Loudest 400 ms at this level."""
    return x * db(lufs - momentary_max(x))


def schleife(x: np.ndarray, dauer: float, naht: float = 0.25) -> np.ndarray:
    """Repeats a sound with soft seams."""
    n, k = secs(dauer), secs(naht)
    out, at = np.zeros((n + len(x), 2)), 0
    y = fade(x, naht, naht)
    while at < n:
        add(out, y, at)
        at += len(x) - k
    return out[:n]


def tonhoehe(x: np.ndarray, faktor: float) -> np.ndarray:
    """Tape speed: higher and shorter."""
    t = np.arange(0, len(x) - 1, faktor)
    return np.column_stack([np.interp(t, np.arange(len(x)), x[:, c]) for c in (0, 1)])


def partitur() -> np.ndarray:
    """The whole recording, stretched so that a bar lasts exactly 0.875 s. Pitch stays."""
    out = TON / "musik-gedehnt.wav"
    if not out.exists():
        roh = TON / "musik-roh.wav"
        write_wav(roh, read_audio(TON / "musik-1.mp3"))
        subprocess.run(["rubberband", "-q", "-3", "--time", f"{SOLL / TAKT:.6f}", str(roh), str(out)], check=True)
        roh.unlink()
    return read_audio(out)


def takte(m: np.ndarray, von: int, zahl: float, vorher: float = 0.03, nachher: float = 0.05) -> np.ndarray:
    """Bars from the stretched recording with a short lead-in for the crossfade."""
    a = EINS * SOLL / TAKT + von * SOLL
    return fade(m[secs(a - vorher):secs(a + zahl * SOLL + nachher)], vorher, nachher)


def wind(dauer: float) -> np.ndarray:
    n = secs(dauer)
    r = rng("wind")
    tief = shaped_noise(n, r, band_curve(90, 420, 2.0, -3.0), 2)
    pfeif = shaped_noise(n, r, band_curve(520, 1150, 3.0, -4.0), 2)
    gras = shaped_noise(n, r, band_curve(2500, 7000, 2.0, -3.0), 2)
    boe = 0.62 + 0.38 * slow_noise(n, r, 0.7, False)[:, None]
    return norm(tief / tief.std() * boe + 0.35 * pfeif / pfeif.std() * boe ** 3 + 0.10 * gras / gras.std() * boe ** 2)


def zug(dauer: float) -> np.ndarray:
    """Far away in the valley: rail joints and a steam whistle, all highs lost on the way."""
    n = secs(dauer)
    r = rng("zug")
    x = np.zeros(n)
    t = np.arange(n) / SR
    for i in range(int(dauer / 0.52)):  # two axles, then two more
        for k, d in enumerate((0, 0.085, 0.24, 0.325)):
            schlag = resonate(np.r_[1.0, np.zeros(9)], [95, 170, 310, 520], [1, 0.7, 0.35, 0.15], [0.10, 0.08, 0.05, 0.03], 0.25)
            add(x, schlag, secs(0.05 + i * 0.52 + d), r.uniform(0.7, 1) * (1 if k % 2 == 0 else 0.8))
    x = norm(x) * 0.28
    env = interp_env([(0, 0), (0.75, 0), (0.95, 1), (1.45, 0.9), (1.6, 0), (1.72, 0), (1.9, 1), (2.75, 0.8), (3.2, 0)], n)
    biegen = 1 - 0.035 * np.exp(-((t - 0.75) % 0.97) / 0.07)
    for f, a in ((349, 1), (415, 0.8), (523, 0.55), (698, 0.18)):
        x += 0.16 * a * env * np.sin(2 * np.pi * np.cumsum(f * biegen * (1 + 0.0015 * np.sin(2 * np.pi * 5.1 * t))) / SR + f)
    x = lp(hp(x, 80), 900)
    r2 = rng("tal")
    k = secs(2.4)
    hall = lp(r2.standard_normal((k, 2)) * np.exp(-6.9 * np.arange(k) / k)[:, None], 1100)
    return norm(0.35 * stereo(x, -0.35)[:n] + convolve(stereo(x, -0.35), hall / np.sqrt((hall ** 2).sum()) * 0.9)[:n])


def raum(x: np.ndarray, welt: str, anteil: float) -> np.ndarray:
    """Room of the game around a sound."""
    ir = klang(f"hall_{welt}")
    ir = ir / np.sqrt((ir ** 2).sum(0).mean())
    return pad(x, len(x) + len(ir)) + anteil * pad(convolve(x, ir), len(x) + len(ir))


def mischen(t, dauer: float, takt_ende: float, steine: list[float]) -> np.ndarray:
    """t(shot, second of its clip) gives the second of the film. Returns the finished mix."""
    n = secs(dauer)
    musik, laerm, stimme = (np.zeros((n + 5 * SR, 2)) for _ in range(3))

    def g(x, at, lufs, pan=0.0, welt=None, nass=0.25):
        x = laut(x if x.ndim == 2 else stereo(x), lufs)
        x = stereo(x, pan) if pan else x
        add(laerm, raum(x, welt, nass) if welt else x, secs(at))

    def lauf(x, von, bis, lufs, huelle, pan=(0, 0), welt=None):
        """A running sound between two moments, with a level curve in dB over its length (0 … 1)."""
        d = bis - von
        x = laut(schleife(x, d), lufs)
        k = np.linspace(0, 1, len(x))
        x = fade(x * 10 ** (np.interp(k, *zip(*huelle)) / 20)[:, None], 0.04, 0.05)
        p = (np.interp(k, [0, 1], pan) + 1) * np.pi / 4
        x = x * np.column_stack([np.cos(p), np.sin(p)]) * np.sqrt(2)
        add(laerm, raum(x, welt, 0.2) if welt else x, secs(von))

    # 1 outside: wind, a train far away, the lights go out one after the other
    add(laerm, fade(laut(wind(4.4), -30), 0.5, 1.0), 0)
    add(laerm, laut(zug(3.9), -29), 0)
    for i, (c, l) in enumerate(((0.75, -34), (1.58, -32), (2.08, -31))):
        g(lp(klang("schalter", i), 2600), t(1, c) - 0.01, l - 5, 0.15, "werkstatt", 0.45)

    # 2 workshop: gloves, case, two latches
    add(laerm, fade(laut(schleife(klang("bett_werkstatt"), 6.4), -41), 0.3, 0.4), secs(t(2, None) - 0.2))
    g(lp(klang("stoff_stoff_l", 0), 3800), t(2, 0.12), -33, 0.3)
    g(lp(klang("stoff_stoff_l", 1), 4500), t(2, 0.55), -36, 0.2)
    g(klang("knarz", 1), t(2, 1.35), -39, -0.2, "werkstatt")
    g(lp(klang("holz_stoff_l", 0), 2800), t(2, 1.92), -25, -0.15, "werkstatt")
    g(klang("klack", 1), t(2, 2.32), -32, -0.3, "werkstatt")
    g(klang("klack", 2), t(2, 2.52), -31, -0.1, "werkstatt")

    # 3 the door slams, dust, silence, the marble
    zu = t(3, 0.64)
    g(tonhoehe(klang("knarz", 0), 0.8), zu - 0.45, -43, 0.4, "werkstatt")
    g(lp(klang("riese_fall", 0), 900), zu, -15, 0.1, "werkstatt", 0.5)
    g(tonhoehe(klang("holz_holz_l", 0), 0.55), zu, -17, 0.15, "werkstatt", 0.6)
    g(klang("platte", 1), zu + 0.012, -21, 0.2, "werkstatt", 0.5)
    g(klang("geschirr", 1), zu + 0.05, -48, -0.5, "werkstatt", 0.6)
    r = rng("putz")
    k = secs(1.3)
    riesel = bp((r.random(k) < 260 / SR) * r.standard_normal(k), 1800, 9000) * interp_env([(0, 0), (0.12, 1), (0.5, 0.45), (1.3, 0)], k)
    g(stereo(riesel, 0.05), zu + 0.12, -46)
    for i, (c, l) in enumerate(((0.98, -36), (1.16, -38), (1.36, -39), (1.62, -40), (1.84, -40))):
        g(klang("glas_holz_s", i), t(3, c), l - 12, -0.3)
    # Let the door decay, then leave a pocket of quiet before the marble moves.
    pause = interp_env([(0, 1), (0.29, 1), (0.58, 0.08), (0.98, 0.08), (1.32, 1)], secs(1.32))
    laerm[secs(zu):secs(zu) + len(pause)] *= pause[:, None]
    lauf(lp(klang("roll_glas_holz"), 3900), t(3, 1.96), t(4, 1.10), -30,
         [(0, -22), (0.38, -5), (0.56, 0), (0.72, -3), (1, -6)], (-0.3, 0.25))

    # 4 attic: rail, seesaw, van
    add(laerm, fade(laut(schleife(klang("bett_dachboden"), 3.6), -42), 0.05, 0.1), secs(t(4, None)))
    g(klang("glas_holz_l", 1), t(4, 1.10), -25, -0.1, "dachboden")
    g(klang("wippe_wurf", 0), t(4, 1.20), -23, -0.2, "dachboden")
    g(klang("glas_holz_s", 2), t(4, 1.34), -28, -0.15, "dachboden")
    g(klang("glas_metall_s", 1), t(4, 1.98), -29, 0.0, "dachboden")
    g(klang("auto_start"), t(4, 2.18), -24, 0.1)
    lauf(klang("auto_lauf"), t(4, 2.25), t(5, None), -28, [(0, -3), (0.5, 0), (1, -9)], (0.1, 0.8))

    # 5 kitchen
    add(laerm, fade(laut(schleife(klang("bett_kueche"), 3.6), -42), 0.05, 0.1), secs(t(5, None)))
    pop = t(5, 0.18)
    g(klang("toaster_pop", 0), pop, -18, -0.45, "kueche")
    g(klang("strom_an", 0), pop + 0.12, -31, 0.2)
    g(lp(klang("holz_holz_l", 1), 3000), t(5, 0.80), -30, -0.45, "kueche")
    v = klang("ventilator")
    lauf(np.concatenate([tonhoehe(v[:secs(0.5)], 0.55), tonhoehe(v[:secs(0.6)], 0.8), v, v]), t(5, 0.5), t(6, None), -27, [(0, -22), (0.4, -3), (1, 0)], (0.15, 0.15))
    g(klang("glocke", 1), pop + 0.05, -35, -0.4, "kueche", 0.5)

    # 6 laboratory: the beam finds its way, candle, fuse
    add(laerm, fade(laut(schleife(klang("bett_labor"), 3.6), -42), 0.05, 0.1), secs(t(6, None)))
    g(klang("laser_an"), t(6, 0.14), -20, -0.7, "labor")
    lauf(klang("laser_summ"), t(6, 0.3), t(7, None), -27, [(0, -6), (0.2, 0), (1, -3)])
    for i, (c, p) in enumerate(((0.33, -0.55), (0.44, 0.0), (0.64, 0.45), (0.75, 0.65))):
        g(tonhoehe(klang("glas_glas_s", i), 1.0 + 0.12 * i), t(6, c), -28, p, "labor", 0.6)
    g(klang("lunte_an", 0), t(6, 0.92), -29, 0.6, "labor")
    g(klang("lunte_an", 1), t(6, 1.94), -24, 0.55, "labor")
    lauf(klang("lunte"), t(6, 1.96), t(7, None) + 0.10, -26, [(0, -7), (0.35, 0), (0.9, 1), (1, -6)], (0.55, -0.3))

    # 7 the spark on its way to the firecrackers
    lauf(klang("lunte"), t(7, None) - 0.06, t(8, None), -24, [(0, -6), (0.08, -2), (0.8, 0), (1, 2)], (-0.7, -0.3), "sternwarte")

    # 8 bang, stones, nothing
    knall = t(8, None)
    for i, d in enumerate((0.0, 0.075, 0.17)):
        g(klang("knallfrosch", i), knall + d, -15 - 3 * i, -0.75 + 0.1 * i, "sternwarte", 0.7)
    for i, s in enumerate(steine[:-1]):
        g(klang("domino_klick", i), s, -22 + 0.25 * i, -0.8 + 1.0 * i / len(steine), "sternwarte", 0.3)
    g(klang("domino_fall", 3), steine[-1], -18, -0.15, "sternwarte", 0.38)
    add(laerm, fade(laut(schleife(klang("bett_sternwarte"), dauer - steine[-1]), -39), 0.5, 0.3), secs(steine[-1]))

    # The score: one block of four bars for each room, the climax breaks off with the last stone.
    m = partitur()
    start = t(4, None)
    for i, (von, lufs) in enumerate(((0, -18.5), (20, -17.5), (32, -16.0), (68, -13.5))):
        add(musik, laut(takte(m, von, 4), lufs), secs(start + i * 3.5 - 0.03))
    schluss = laut(takte(m, 72, (takt_ende - t(8, None)) / SOLL, 0.03, 0.035), -12.5)
    add(musik, raum(schluss, "sternwarte", 0.0), secs(t(8, None) - 0.03))
    nach = convolve(schluss[-secs(0.35):], fade(klang("hall_sternwarte"), 0, 0.6))
    add(musik, nach * db(-34 - momentary_max(nach)), secs(takt_ende - 0.3))
    # The first notes of the theme, left open.
    r = rng("uhr")
    for i, (note, at) in enumerate(((81, 0.0), (82, 0.36), (81, 0.72), (79, 1.08), (81, 1.56))):
        x = MusicBox().note(note, 1.5, 0.6, r)
        add(musik, raum(x * db(-36 - momentary_max(x)), "sternwarte", 0.5), secs(dauer - 2.35 + at))

    # Adele
    def sprich(name, von, bis, at, nass, welt):
        x = read_audio(TON / f"{STIMME[name]}.wav", 1)
        x = fade(x[secs(von):secs(bis)], 0.012, 0.06)
        x = eq(hp(x, 85), ("peak", 260, 0.9, 1.0), ("peak", 3200, 0.9, 1.5))
        x = compress(x, -22, 2.2, 0.008, 0.12)
        x = laut(stereo(x), -16.5)
        add(stimme, raum(x, welt, nass), secs(at))
    sprich("weg", 0.17, 1.55, t(2, None) + 0.38, 0.10, "werkstatt")
    sprich("rest", 0.48, 1.55, takt_ende + 0.52, 0.12, "sternwarte")
    sprich("rest", 2.03, 3.20, takt_ende + 1.83, 0.12, "sternwarte")

    # The score steps back a little when something loud happens.
    huelle = np.sqrt(np.maximum(lp((laerm ** 2).sum(1), 8, 1), 0))
    musik *= (1 / (1 + 1.6 * huelle))[:, None]
    mix = musik + laerm + stimme
    mix = compress(mix, -14, 1.8, 0.02, 0.2)[:n]
    mix = mix * db(-16.0 - loudness(mix))
    mix = limit(mix, -1.5)
    print(f"[ton] {loudness(mix):.1f} LUFS, Spitze {true_peak_db(mix):.1f} dB")
    return fade(mix, 0.02, 0.22)
