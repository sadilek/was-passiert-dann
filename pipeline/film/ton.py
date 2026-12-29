"""
Sound of the film `mix`: Adele and the score (Lyria) from the film `plus`, cut to these pictures, and the noises of the game, placed on what
really happened in the simulation (the logs that tools/film.ts writes beside every shot). Fetches nothing.

  tools/cpu.sh pipeline/.venv/bin/python pipeline/film/ton.py [roh|mittel|fein]   → pipeline/work/film/mix/ton/vorspann.wav
"""
import json
import pathlib
import sys

import numpy as np

HIER = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HIER), str(HIER.parent / "audio")]
import instruments as ins  # noqa: E402
from dsp import ROOT, SR, add, bp, compress, convolve, db, eq, fade, hp, limit, loudness, lp, momentary_max, read_audio, rng, secs, shaped_noise, band_curve, stereo, true_peak_db, write_wav  # noqa: E402
from plan import DAUER, FPS, SCHLAG, SCHNITT, TAKT, anfang  # noqa: E402

WORK = HIER.parent / "work"
SFX = WORK / "audio" / "sfx"
FILM = WORK / "film" / "mix"
TON = FILM / "ton"
PLUS = HIER.parent / "cache" / "film_plus" / "ton"
N = secs(DAUER)

# What Adele says: file in PLUS, cut from … to … (seconds), second of the film at which the cut begins. A new take is swapped in here and
# nowhere else; between the two last lines there is half a second without speech.
ENDE = anfang("e7") + SCHLAG
STIMME = {
    "Ich bin dann mal weg.": ("weg-2.wav", 0.17, 1.55, anfang("e2") + 1.05, "werkstatt"),
    "Fast fertig.": ("rest-f-3.wav", 2.35, 3.49, ENDE + 2.02, "sternwarte"),
    "Den Rest schaffst du.": ("rest-f-3.wav", 4.06, 5.30, ENDE + 3.42, "sternwarte"),
}
# The score: bar of the recording at which a block begins, its length in bars, loudness. One block for every room; the last one breaks off
# with the last stone.
MUSIK = [("e4", 0.0, 0, 4, -18.5), ("e5", 0.0, 20, 4, -17.5), ("e6", 0.0, 32, 4, -16.0), ("e7", 0.0, 68, 4, -13.5), ("e7", SCHLAG, 72, 2, -12.5)]
EINS = 1.76 * TAKT / 0.85738  # first downbeat in musik-gedehnt.wav


class Spur:
    """A bus with its own room."""

    def __init__(self, halle: str | None = None, nass: float = 0.0):
        self.x = np.zeros((N + SR * 4, 2))
        self.halle, self.nass = halle, nass

    def fertig(self) -> np.ndarray:
        if not self.halle:
            return self.x
        ir = lade(f"hall_{self.halle}", 0)
        ir /= np.sqrt((ir ** 2).sum(0)).mean()
        w = np.column_stack([convolve(self.x[:, c], ir[:, c])[: len(self.x)] for c in (0, 1)])
        return self.x + w * self.nass


RAEUME = {"aussen": ("sternwarte", 0.25), "werkstatt": ("werkstatt", 0.35), "dachboden": ("dachboden", 0.35), "kueche": ("kueche", 0.35),
          "labor": ("labor", 0.35), "sternwarte": ("sternwarte", 0.36), "trocken": (None, 0)}
SPUREN = {k: Spur(*v) for k, v in RAEUME.items()}
_gezaehlt: dict[str, int] = {}
REGLER = {"db": 0.0}                                                     # fader of the shot that is being laid


ASTRA = json.loads((ROOT / "public" / "audio" / "plus" / "klang.json").read_text())["sounds"]


def lade(name: str, nr: int | None = None) -> np.ndarray:
    """A noise of the game, edition `mix`: from `plus` if it has one, otherwise from `pur`."""
    if nr is None:  # round robin, so that nothing sounds twice in a row
        nr = _gezaehlt.get(name, 0)
        _gezaehlt[name] = nr + 1
    if name in ASTRA:
        e = ASTRA[name]
        k = nr % len(e["v"])
        ab, lang = e["v"][k][:2]
        f = TON / f"klang-{name}-{k}.webm"
        f.write_bytes((ROOT / "public" / "audio" / "plus" / e["f"]).read_bytes()[ab:ab + lang])
        x = read_audio(f)
        f.unlink()
        return x
    alle = sorted(SFX.glob(f"{name}-*.npy"), key=lambda p: int(p.stem.rsplit("-", 1)[1]))
    if not alle:
        raise FileNotFoundError(name)
    return np.load(alle[nr % len(alle)]).astype(float)


def tempo(x: np.ndarray, f: float) -> np.ndarray:
    """Played f times as fast: f < 1 makes things bigger and heavier."""
    n = int(len(x) / f)
    at = np.arange(n) * f
    if x.ndim == 1:
        return np.interp(at, np.arange(len(x)), x)
    return np.column_stack([np.interp(at, np.arange(len(x)), x[:, c]) for c in range(x.shape[1])])


def setze(raum: str, x: np.ndarray, t: float, lufs: float, pan: float = 0.0, breite: float = 1.0) -> None:
    """Puts a sound at second t of the film so that its loudest moment measures `lufs`."""
    x = x * db(lufs + REGLER["db"] - momentary_max(x))
    if x.ndim == 1:
        x = stereo(x, pan)
    elif breite != 1:
        m = x.mean(1, keepdims=True)
        x = m + (x - m) * breite
    add(SPUREN[raum].x, x, int(round(t * SR)))


def dauer(raum: str, name: str, t0: float, t1: float, lufs: float, huelle, pan=0.0, rate=None, nr=0) -> None:
    """A loop from t0 to t1 with an envelope [(second, gain)] and optionally a changing speed [(second, factor)]."""
    x = lade(name, nr)
    n = secs(t1 - t0)
    t = np.arange(n) / SR
    v = np.interp(t, *zip(*[(a - t0, b) for a, b in rate])) if rate else np.ones(n)
    at = np.cumsum(v) % (len(x) - 1)
    y = np.interp(at, np.arange(len(x)), x) if x.ndim == 1 else np.column_stack([np.interp(at, np.arange(len(x)), x[:, c]) for c in (0, 1)])
    y = y * db(lufs + REGLER["db"] - loudness(y))
    e = np.interp(t, *zip(*[(a - t0, b) for a, b in huelle]))
    y = y * (e if y.ndim == 1 else e[:, None])
    y = fade(y, 0.02, 0.04)
    add(SPUREN[raum].x, stereo(y, pan) if y.ndim == 1 else y, int(t0 * SR))


def rolle(tempi, wege, lauter: float = 0.0) -> None:
    """
    The marble, glass on wood, as one voice across a cut. Pitch, brightness and loudness follow its speed as in the game
    (src/audio/impacts.ts, motionDrones), only softer: what rattles in the recording is evened out and the highs stay closed.
    tempi = [(second, metres per second)], wege = [(room, from, to, pan)].
    """
    t0, t1 = wege[0][1], wege[-1][2]
    n = secs(t1 - t0)
    t = np.arange(n) / SR
    v = np.interp(t, *zip(*[(a - t0, b) for a, b in tempi]))
    x = lade("roll_glas_holz", 0).mean(1)
    huelle = np.sqrt(np.convolve(x ** 2, np.ones(secs(0.02)) / secs(0.02), "same") + 1e-9)
    x = x / huelle ** 0.75
    at = np.cumsum(np.minimum(1.12, 0.72 + 0.3 * v)) % (len(x) - 1)
    y = np.interp(at, np.arange(len(x)), x)
    # a low-pass that opens with the speed: between fixed ones
    ecken = np.array([500.0, 900.0, 1500.0, 2300.0])
    lage = np.interp(500 + 1300 * v, ecken, np.arange(len(ecken)))
    y = sum(lp(y, e) * np.clip(1 - np.abs(lage - i), 0, 1) for i, e in enumerate(ecken))
    y = y * db(-loudness(y)) * 10 ** ((-34 + 15 * np.log10(np.maximum(v, 0.02) / 0.5) + lauter) / 20)
    y = fade(y, 0.25, 0.05)
    for raum, a, b, pan in wege:
        an = np.interp(t + t0, [a - 0.012, a + 0.012, b - 0.012, b + 0.012], [a <= t0, 1, 1, b >= t1])
        add(SPUREN[raum].x, stereo(y * an, pan), int(round(t0 * SR)))


def protokoll(stufe: str, name: str) -> list[dict]:
    f = FILM / stufe / f"{name}.json"
    return [e for e in json.loads(f.read_text()) if e["t"] >= 0] if f.exists() else []


def erste(ev, typ, teil, ab=-1.0, sonst=None):
    return next((e["t"] for e in ev if e["typ"] == typ and e["teil"].startswith(teil) and e["t"] >= ab), sonst)


# ------------------------------------------------------------------------------------------------------------- shots

def e1(stufe):
    t0 = anfang("e1")
    n = secs(5.2)
    r = rng("film/wind")
    # two bands of moving air, each side its own; gusts over seconds
    for lo, hi, g, k in ((90, 420, -23, 0), (500, 2600, -30, 1)):
        y = shaped_noise(n, r, band_curve(lo, hi, 2.0, -3), 2)
        t = np.arange(n) / SR
        boe = 0.55 + 0.45 * np.sin(2 * np.pi * (t * 0.34 + 0.15 * k)) * np.sin(2 * np.pi * t * 0.13 + 0.8)
        y = y * boe[:, None]
        y = fade(y, 0.5, 1.5)
        setze("trocken", y[: secs(3.5 + 0.25)] * np.interp(np.arange(secs(3.75)) / SR, [0, 3.35, 3.75], [1, 1, 0])[:, None], t0, g)
    # the night train: a whistle of three pipes over the valley, and the wheels
    w = secs(1.25)
    t = np.arange(w) / SR
    p = sum(a * np.sin(2 * np.pi * np.cumsum(f * (1 - 0.012 * np.clip((t - 0.95) / 0.3, 0, 1) + 0.0015 * np.sin(2 * np.pi * 5.1 * t))) / SR + i)
            for i, (f, a) in enumerate(((349.2, 1), (440.0, 0.8), (554.4, 0.6), (698.5, 0.25), (880.0, 0.18))))
    p = p + 0.25 * bp(r.standard_normal(w), 500, 2500)
    p = p * np.interp(t, [0, 0.10, 0.95, 1.25], [0, 1, 0.9, 0])
    ruf = np.concatenate([p, np.zeros(secs(0.10)), p[secs(0.62):], np.zeros(secs(0.4))])
    ruf = lp(ruf, 1500)
    echo = np.zeros(len(ruf) + secs(1.2))
    for d, g in ((0, 1), (0.37, 0.34), (0.71, 0.22), (1.08, 0.12)):
        echo[secs(d): secs(d) + len(ruf)] += lp(ruf, 1500 - 900 * d) * g
    setze("aussen", echo, t0 + 0.55, -29, -0.45)
    takt = np.zeros(secs(3.6))
    for i in range(18):
        s = lp(bp(r.standard_normal(secs(0.09)), 90, 700) * np.exp(-np.arange(secs(0.09)) / SR * 45), 600)
        add(takt, s, i * 0.19 + (0.045 if i % 2 else 0), 0.8 if i % 2 else 1)
    setze("aussen", takt, t0 + 0.1, -40, -0.4)
    setze("aussen", lade("grille", 0), t0 + 0.1, -41)
    setze("aussen", lade("grille", 1), t0 + 1.9, -43)
    setze("aussen", lade("eule", 0), t0 + 2.35, -36)
    from aussen_zeiten import AUS
    for i, a in enumerate(sorted(set(AUS.values()))):
        setze("aussen", lp(lade("schalter"), 2600), t0 + a, -36 + i * 0.5, 0.05)


def e2(stufe):
    """The lid falls shut, the gloves drop, Adele says goodbye, takes the case by its handle and walks off."""
    t0, zu, land, nimmt = anfang("e2"), 0.40, 0.95, 1.95
    dauer("trocken", "bett_werkstatt", t0 - 0.12, t0 + 6.4, -38, [(t0 - 0.12, 0), (t0 + 0.1, 1), (t0 + 6.0, 1), (t0 + 6.4, 0)])
    setze("werkstatt", tempo(lade("knarz", 1), 1.4)[: secs(0.4)], t0 + 0.02, -36, 0.4)
    setze("werkstatt", tempo(lade("holz_stoff_l", 1), 0.62), t0 + zu, -18, 0.35)
    setze("werkstatt", lp(tempo(lade("wumm", 0), 1.2), 500), t0 + zu, -22, 0.35)
    setze("werkstatt", lade("klack", 0), t0 + zu + 0.012, -28, 0.35)
    setze("werkstatt", lp(lade("holz_stoff_l", 0), 3500), t0 + land, -25, -0.4)
    setze("werkstatt", lp(lade("stoff_stoff_l", 0), 3800), t0 + land + 0.02, -30, -0.4)
    # the sleeve as she throws, the coat as she turns: hardly more than breath
    setze("werkstatt", lp(lade("stoff_stoff_l", 1), 3000), t0 + 0.54, -38, 0.0)
    setze("werkstatt", lp(tempo(lade("stoff_stoff_l", 2), 0.8), 2600), t0 + 1.70, -38, 0.25)
    # the handle, the leather taking the weight, steps on the boards
    setze("werkstatt", lade("klack", 1), t0 + nimmt - 0.05, -31, 0.55)
    setze("werkstatt", tempo(lade("knarz", 3), 1.2), t0 + nimmt + 0.05, -35, 0.5)
    setze("werkstatt", lp(lade("rutsch_holz", 0)[: secs(0.22)], 1800), t0 + nimmt + 0.04, -33, 0.5)
    for i in range(3):
        setze("werkstatt", lp(tempo(lade("gummi_holz_l"), 0.70), 1500), t0 + nimmt + 0.22 + i * 0.33, -27 - 1.5 * i, 0.45 + 0.1 * i)


def e3(stufe):
    """The door slams; the marble on its little cabinet begins to roll, tips over the edge, runs down and past the camera."""
    t0, zu, kante, tisch = anfang("e3"), 0.80, 1.775, 2.842
    dauer("trocken", "bett_werkstatt", t0 - 0.05, t0 + zu, -33, [(t0 - 0.05, 0), (t0, 1), (t0 + zu - 0.03, 0.2), (t0 + zu, 0)], nr=0)
    setze("werkstatt", lade("vogel_spatz", 2), t0 + 0.12, -33, 0.2)
    setze("werkstatt", tempo(lade("knarz", 2), 0.62), t0 + 0.12, -26, 0.25)
    setze("werkstatt", tempo(lade("wumm", 1), 0.72), t0 + zu, -12)
    setze("werkstatt", tempo(lade("holz_holz_l", 0), 0.50), t0 + zu, -12.5)
    setze("werkstatt", tempo(lade("riese_fall", 0), 0.75), t0 + zu + 0.002, -14.5)
    setze("werkstatt", lade("klack", 2), t0 + zu + 0.035, -19, 0.1)
    setze("werkstatt", hp(lade("geschirr", 1), 900), t0 + zu + 0.05, -29, -0.5)
    setze("werkstatt", lade("glas_holz_s", 0), t0 + zu + 0.10, -27, 0.05)
    r = rng("film/staub")
    n = secs(1.6)
    y = hp(r.standard_normal((n, 2)), 3500) * (np.exp(-np.arange(n) / SR * 2.2) * np.minimum(1, np.arange(n) / SR / 0.12))[:, None]
    setze("werkstatt", y, t0 + zu + 0.12, -38)
    # until it leaves the rail of the next shot
    t4 = anfang("e4")
    rolle([(t0 + 0.9, 0.03), (t0 + kante, 0.12), (t0 + 2.3, 0.65), (t0 + tisch, 1.15), (t4, 1.2), (t4 + 0.54, 1.35)],
          [("werkstatt", t0 + 0.9, t4, 0.05), ("dachboden", t4, t4 + 0.54, -0.25)], 4.0)
    setze("werkstatt", lade("glas_holz_s", 1), t0 + kante, -30, 0.05)
    setze("werkstatt", lade("glas_holz_l", 1), t0 + tisch, -18)


def e4(stufe):
    """Rail, target of the seesaw, the ball flies, hits the clockwork car, the car drives off."""
    t0 = anfang("e4")
    ev = protokoll(stufe, "e4")
    trifft = erste(ev, "impact", "murmel", 0.5, 0.875)
    wirft = erste(ev, "launch", "wippe", 0, 0.99)
    auto = erste(ev, "trigger", "aufziehauto", 0, 1.47)
    dauer("trocken", "bett_dachboden", t0, t0 + 3.5, -40, [(t0, 1), (t0 + 3.5, 1)])
    setze("dachboden", lade("glas_holz_l", 0), t0 + trifft, -17, -0.2)
    setze("dachboden", lade("wippe_wurf", 0), t0 + wirft - 0.02, -18, -0.05)
    setze("dachboden", lade("gummi_holz_s", 0), t0 + wirft, -27, 0.1)
    setze("dachboden", lade("gummi_metall_l", 0), t0 + auto, -18, 0.1)
    setze("dachboden", lade("auto_start", 0), t0 + auto, -21, 0.1)
    for e in ev:
        if e["typ"] == "impact" and e["teil"].startswith("murmel") and e["t"] > trifft + 0.05 and e["staerke"] > 0.5:
            setze("dachboden", lade("glas_holz_s"), t0 + e["t"], -27 + 3 * np.log2(e["staerke"]), -0.2)
        if e["typ"] == "impact" and e["teil"].startswith("gummiball") and e["t"] > auto + 0.15 and e["staerke"] > 0.4:
            setze("dachboden", lade("gummi_holz_l"), t0 + e["t"], -27 + min(3, 3 * np.log2(e["staerke"])), -0.5)
    dauer("dachboden", "auto_lauf", t0 + auto + 0.05, t0 + 3.56, -22, [(t0 + auto + 0.05, 0.3), (t0 + auto + 0.5, 1), (t0 + 3.4, 1.2), (t0 + 3.56, 0)], pan=0.2)


def e5(stufe):
    """The car runs into the switch, current through the cable, the toaster glows, throws toast and marble."""
    t0 = anfang("e5")
    ev = protokoll(stufe, "e5")
    an = erste(ev, "signal", "schalter", 0, 0.875)
    pop = erste(ev, "launch", "toaster", 0, 2.625)
    dauer("trocken", "bett_kueche", t0, t0 + 3.5, -39, [(t0, 1), (t0 + 3.5, 1)])
    dauer("kueche", "auto_lauf", t0 - 0.03, t0 + an + 0.75, -22, [(t0 - 0.03, 0.8), (t0 + an, 1), (t0 + an + 0.1, 0.7), (t0 + an + 0.75, 0)], pan=-0.25, rate=[(t0, 1), (t0 + an, 1), (t0 + an + 0.75, 0.6)])
    setze("kueche", lade("metall_metall_s", 0), t0 + an - 0.05, -26, -0.15)
    setze("kueche", lade("schalter", 0), t0 + an, -16.5, -0.1)
    setze("kueche", lade("strom_an", 0), t0 + an + 0.01, -21, 0.05)
    dauer("kueche", "toaster_heiz", t0 + an + 0.15, t0 + pop, -26, [(t0 + an + 0.15, 0), (t0 + an + 0.6, 0.6), (t0 + pop, 1.5)], pan=0.1)
    setze("kueche", lade("toaster_pop", 0), t0 + pop, -14, 0.08)
    setze("kueche", lade("feder", 0), t0 + pop, -24, 0.08)
    n = secs(0.45)
    y = bp(rng("film/flug").standard_normal(n), 300, 1800) * np.interp(np.arange(n) / SR, [0, 0.08, 0.45], [0, 1, 0]) ** 1.5
    setze("kueche", y, t0 + pop + 0.02, -30, 0.1)


# Way of the light in the laboratory: (second of the shot, metres), the same as in src/film/einstellungen.ts. Mirrors at 1.25, 1.55, 2.65 and 3.0 m.
SPIEGEL = [(0.875, 0.55), (1.05, 0.6), (1.40, -0.5), (1.52, -0.55)]


def e6(stufe):
    """The marble falls on the plate, the laser gets its current, four mirrors, the wick, the fuse."""
    t0 = anfang("e6")
    ev = protokoll(stufe, "e6")
    platte = erste(ev, "signal", "druckplatte", 0, 0.27)
    licht = erste(ev, "ignite", "kerze", 0, 1.75)
    lunte = erste(ev, "ignite", "zuendschnur", 0, 2.125)
    dauer("trocken", "bett_labor", t0, t0 + 3.5, -38, [(t0, 1), (t0 + 3.5, 1)])
    setze("labor", lade("glas_metall_l", 0), t0 + platte - 0.02, -18, -0.3)
    setze("labor", lade("platte", 0), t0 + platte, -20, -0.3)
    setze("labor", lade("laser_an", 0), t0 + platte + 0.10, -18, -0.2)
    dauer("labor", "laser_summ", t0 + 0.42, t0 + 3.55, -26, [(t0 + 0.42, 0.2), (t0 + 0.9, 0.9), (t0 + licht, 1.1), (t0 + 2.3, 0.45), (t0 + 3.5, 0.35), (t0 + 3.55, 0)])
    for i, (t, pan) in enumerate(SPIEGEL):  # each mirror rings a step higher, a broken D minor chord
        setze("labor", blend_ping(74 + (0, 3, 7, 12)[i]), t0 + t, -21, pan)
    setze("labor", lade("anzuenden", 0), t0 + licht, -19, 0.1)
    # the spark runs down the cord that is wound around the candle
    dauer("labor", "lunte", t0 + licht + 0.08, t0 + lunte + 0.05, -26, [(t0 + licht + 0.08, 0), (t0 + licht + 0.2, 0.8), (t0 + lunte, 1), (t0 + lunte + 0.05, 0)], pan=0.05)
    setze("labor", lade("lunte_an", 0), t0 + lunte, -20, 0.1)
    dauer("labor", "lunte", t0 + lunte, t0 + 3.53, -20, [(t0 + lunte, 0.3), (t0 + lunte + 0.4, 1), (t0 + 3.47, 1.2), (t0 + 3.53, 0)], pan=0.1)


def blend_ping(m: int) -> np.ndarray:
    """A mirror hit by light: glass bell with a short breath."""
    r = rng("film/ping", m)
    x = ins.Bars("glocken", hard=0.7).note(m, 0.5, 0.7, r)
    x = x if x.ndim == 1 else x.mean(1)
    n = secs(0.12)
    x = x.copy()
    x[:n] += 0.10 * hp(r.standard_normal(n), 5000) * np.exp(-np.arange(n) / SR * 40) * np.abs(x).max()
    return x[: secs(1.4)] * np.interp(np.arange(min(len(x), secs(1.4))) / SR, [0, 0.9, 1.4], [1, 0.4, 0])


def e7(stufe):
    """Fuse, thread, hammer, stones, gap, silence. Returns the seconds of the film at which the hammer strikes and the last stone lies."""
    t0 = anfang("e7")
    ev = protokoll(stufe, "e7")
    faden = erste(ev, "ignite", "pendelhammer", 0, 2.22)
    ab = erste(ev, "cut", "pendelhammer", 0, 2.625)
    schlag = erste(ev, "impact", "pendelhammer", ab, SCHLAG)
    flach = LIEGT
    dauer("trocken", "bett_sternwarte", t0, t0 + 8.5, -41, [(t0, 1), (t0 + 8.5, 1)])
    dauer("sternwarte", "lunte", t0 - 0.03, t0 + faden + 0.06, -19.5, [(t0 - 0.03, 0.9), (t0 + 0.1, 1.1), (t0 + faden, 0.9), (t0 + faden + 0.06, 0)], pan=0.05, nr=0)
    dauer("sternwarte", "lunte", t0 + faden, t0 + ab + 0.03, -24, [(t0 + faden, 1), (t0 + ab, 1.3), (t0 + ab + 0.03, 0)], pan=-0.1, rate=[(t0 + faden, 1.25), (t0 + ab, 1.25)])
    setze("sternwarte", lade("seil_schnitt", 0), t0 + ab, -18, -0.1)
    n = secs(schlag - ab)
    r = rng("film/schwung")
    k = np.arange(n) / n
    y = bp(r.standard_normal(n), 110, 800) * np.interp(k, [0, 0.35, 0.9, 1], [0, 0.15, 1, 0.3]) ** 1.6
    setze("sternwarte", y, t0 + ab, -23, 0.05)
    setze("sternwarte", tempo(lade("knarz", 0), 0.8), t0 + ab + 0.08, -31, 0.1)
    # the blow
    setze("sternwarte", fade(tempo(lade("riese_fall", 1), 0.8)[: secs(1.0)], 0, 0.7), t0 + schlag, -17, 0)
    setze("sternwarte", fade(tempo(lade("wumm", 2), 0.85)[: secs(0.9)], 0, 0.6), t0 + schlag, -17.5)
    setze("sternwarte", lade("domino_fall", 0), t0 + schlag, -19)
    # fifteen stones
    zeiten: list[float] = []
    for e in ev:
        if e["typ"] == "impact" and e["teil"].startswith("domino") and e["staerke"] > 0.25 and (not zeiten or e["t"] - zeiten[-1] > 0.030):
            zeiten.append(e["t"])
    for i, t in enumerate(zeiten):
        laut = i / max(1, len(zeiten) - 1)
        pan = float(np.interp(laut, [0, 0.4, 1], [-0.1, 0.25, 0.15]))
        setze("sternwarte", lade("domino_klick"), t0 + t, -24 + 2.5 * laut, pan)
        setze("sternwarte", lade("domino_fall"), t0 + t + 0.10, -30 + 2 * laut, pan)
    setze("sternwarte", lade("domino_fall", 3), t0 + flach, -18, 0.1)
    setze("sternwarte", tempo(lade("holz_holz_l", 2), 0.8), t0 + flach + 0.004, -23, 0.1)
    print("Hammer", round(t0 + schlag, 3), "Steine", len(zeiten), "der letzte liegt", round(t0 + flach, 3))
    # nothing; a clock; the pen in the sky, under her voice
    setze("sternwarte", lade("uhr_tick", 0), t0 + flach + 0.42, -40, 0.5)
    rf = rng("film/feder")
    for a, b in ((2.1, 2.85), (3.5, 4.3)):
        n = secs(b - a)
        t = np.arange(n) / SR
        y = bp(rf.standard_normal(n), 1800, 6500) * np.clip(np.sin(2 * np.pi * (t * 8.5 + 0.25 * np.sin(t * 9))) + 0.45, 0, 1) ** 1.5
        setze("sternwarte", fade(y, 0.02, 0.05), t0 + SCHLAG + a, -43, -0.25)
    return t0 + schlag, t0 + flach


LIEGT = 5.27  # second of e7 at which the last stone lies flat (seen in the pictures)


def partitur(schluss: float) -> np.ndarray:
    m = read_audio(PLUS / "musik-gedehnt.wav")
    out = np.zeros((N + 4 * SR, 2))
    for i, (name, ab, von, zahl, lufs) in enumerate(MUSIK):
        t = anfang(name) + ab
        a = EINS + von * TAKT
        letzter = i == len(MUSIK) - 1
        lang = schluss - t if letzter else zahl * TAKT
        x = fade(m[secs(a - 0.03): secs(a + lang + (0.035 if letzter else 0.05))], 0.03, 0.035 if letzter else 0.05)
        x = x * db(lufs - momentary_max(x))
        add(out, x, secs(t - 0.03))
        if letzter:  # what the observatory keeps of it
            hall = convolve(x[-secs(0.35):], fade(lade("hall_sternwarte", 0), 0, 0.6))
            add(out, hall * db(-34 - momentary_max(hall)), secs(schluss - 0.3))
    # The first notes of the theme on a music box, left open.
    r = rng("uhr")
    for note, at in ((81, 0.0), (82, 0.36), (81, 0.72), (79, 1.08), (81, 1.56)):
        x = ins.MusicBox().note(note, 1.5, 0.6, r)
        x = stereo(x) if x.ndim == 1 else x
        add(out, x * db(-36 - momentary_max(x)), secs(DAUER - 2.35 + at))
    return out


def adele() -> np.ndarray:
    out = np.zeros((N + 4 * SR, 2))
    for satz, (datei, von, bis, t, welt) in STIMME.items():
        x = fade(read_audio(PLUS / datei, 1)[secs(von): secs(bis)], 0.012, 0.06)
        x = eq(hp(x, 85), ("peak", 260, 0.9, 1.0), ("peak", 3200, 0.9, 1.5))
        x = compress(x, -22, 2.2, 0.008, 0.12)
        x = stereo(x) if x.ndim == 1 else x
        x = x * db(-16.5 - momentary_max(x))
        ir = lade(f"hall_{welt}", 0)
        ir = ir / np.sqrt((ir ** 2).sum(0).mean())
        add(out, x, secs(t))
        add(out, convolve(x, ir) * 0.11, secs(t))
        print(f"Stimme {t:6.2f}–{t + bis - von:5.2f}  {datei}  {satz}")
    return out


def main():
    stufe = sys.argv[1] if len(sys.argv) > 1 else "fein"
    TON.mkdir(parents=True, exist_ok=True)
    for f, regler in ((e1, 0), (e2, -3), (e3, -4), (e4, -5), (e5, -4.5), (e6, -4)):
        REGLER["db"] = regler
        f(stufe)
    REGLER["db"] = -2.5
    schlag, schluss = e7(stufe)
    musik, stimme = partitur(schluss), adele()
    geraeusch = sum(s.fertig() for s in SPUREN.values())[: len(musik)]
    # effects that matter push the music down for a moment, and Adele pushes everything
    p = np.sqrt(np.convolve((hp(geraeusch, 150) ** 2).sum(1), np.ones(secs(0.05)) / secs(0.05), "same") + 1e-12)
    duck = np.clip((20 * np.log10(p + 1e-9) + 24) / 12, 0, 1) * 3.0
    k = np.exp(-np.arange(secs(0.35)) / SR / 0.10)
    duck = np.convolve(duck, k / k.sum(), "full")[: len(duck)]
    q = np.sqrt(np.convolve((stimme ** 2).sum(1), np.ones(secs(0.12)) / secs(0.12), "same") + 1e-12)
    unter = np.clip((20 * np.log10(q + 1e-9) + 40) / 15, 0, 1) * 4.0
    y = (geraeusch + musik * (10 ** (-duck / 20))[:, None]) * (10 ** (-unter / 20))[:, None] + stimme
    y = compress(y[:N], -14, 1.7, 0.02, 0.2)
    y = fade(y, 0.25, 0.25)
    y = y * db(-16.0 - loudness(y))
    y = limit(y, -1.5)
    write_wav(TON / "vorspann.wav", y)
    write_wav(TON / "geraeusch.wav", geraeusch[:N])
    write_wav(TON / "stimme.wav", stimme[:N])
    print(f"{len(y) / SR:.2f} s, {loudness(y):.1f} LUFS, Spitze {true_peak_db(y):.1f} dBTP")
    for name, bilder in SCHNITT:
        a = secs(anfang(name))
        b = a + secs(bilder / FPS)
        print(f"  {name}: Geräusch {loudness(geraeusch[a:b]):6.1f}  Musik {loudness(musik[a:b]):6.1f}  Stimme {loudness(stimme[a:b]):6.1f}  Summe {loudness(y[a:b]):6.1f} LUFS")


if __name__ == "__main__":
    main()
