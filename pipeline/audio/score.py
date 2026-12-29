"""Score notation, humanised rendering and mixing of the music stems.

Notation (beats are quarter notes unless a song says otherwise):
    "A4:.5 Bb4 A4 | F5:2 E5:1"   pitch[:duration], the duration sticks until changed, bars are checked
    "-:1" rest   "~:2" prolongs the previous note   "[C4 E4 G4]:2" chord
    suffixes: ' staccato   ^ accent   , breath (ends a slur)
Chords: "F | Dm7 | Gm7 C7 | Bbmaj7:3 A7:1"
"""
from __future__ import annotations

import itertools
import os
import re
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field

import numpy as np

import instruments as ins
from dsp import SR, add, circ_convolve, compress, db, eq, fade, limit, loudness, make_room, rng, secs, stereo, to_db, true_peak_db

PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pitch(s: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]*)(-?\d)", s)
    if not m:
        raise ValueError(f"Note? {s}")
    return PC[m[1]] + m[2].count("#") - m[2].count("b") + 12 * (int(m[3]) + 1)


QUAL = {
    "": [0, 4, 7], "m": [0, 3, 7], "7": [0, 4, 10, 7], "maj7": [0, 4, 11, 7], "m7": [0, 3, 10, 7], "m7b5": [0, 3, 6, 10], "dim": [0, 3, 6],
    "dim7": [0, 3, 6, 9], "6": [0, 4, 9, 7], "m6": [0, 3, 9, 7], "9": [0, 4, 10, 2, 7], "maj9": [0, 4, 11, 2, 7], "m9": [0, 3, 10, 2, 7],
    "sus4": [0, 5, 7], "7sus4": [0, 5, 10, 7], "7b9": [0, 4, 10, 1, 7], "add9": [0, 4, 2, 7], "madd9": [0, 3, 2, 7], "+": [0, 4, 8], "7+": [0, 4, 10, 8],
    "maj7#11": [0, 4, 11, 6, 7], "69": [0, 4, 9, 2, 7], "mmaj7": [0, 3, 11, 7], "13": [0, 4, 10, 9, 2], "5": [0, 7], "sus2": [0, 2, 7],
}


@dataclass
class Chord:
    beat: float
    dur: float
    name: str
    root: int
    pcs: list[int]
    bass: int


def parse_chords(text: str, meter: float, start: float = 0.0) -> list[Chord]:
    out: list[Chord] = []
    beat = start
    for bar in [b.strip() for b in text.strip().strip("|").split("|")]:
        toks = bar.split()
        given = [float(t.split(":")[1]) if ":" in t else None for t in toks]
        free = [g for g in given if g is None]
        rest = (meter - sum(g for g in given if g)) / len(free) if free else 0
        b0 = beat
        for t, g in zip(toks, given):
            nm = t.split(":")[0]
            d = g if g is not None else rest
            if nm == "%":
                p = out[-1]
                out.append(Chord(beat, d, p.name, p.root, p.pcs, p.bass))
            else:
                m = re.fullmatch(r"([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?", nm)
                root = pitch(m[1] + "0") % 12
                out.append(Chord(beat, d, nm, root, [(root + i) % 12 for i in QUAL[m[2]]], pitch(m[3] + "0") % 12 if m[3] else root))
            beat += d
        if abs(beat - b0 - meter) > 1e-6:
            raise ValueError(f"Takt stimmt nicht: {bar} ({beat - b0})")
    return out


def voicings(chords: list[Chord], lo: int, hi: int, n: int, drop_root=False) -> list[list[int]]:
    """Smooth voice leading: every chord takes the inversion closest to the previous one."""
    out: list[list[int]] = []
    prev: list[int] | None = None
    for c in chords:
        pcs = [p for p in c.pcs if not (drop_root and p == c.root and len(c.pcs) > 3)]
        need = set(pcs[: min(n, len(pcs))])
        cand = [m for m in range(lo, hi + 1) if m % 12 in pcs]
        best, bs = None, 1e9
        for combo in itertools.combinations(cand, n):
            s = 6.0 * len(need - {m % 12 for m in combo})
            gaps = [b - a for a, b in zip(combo, combo[1:])]
            s += sum(3.0 for g in gaps if g < 3) + sum(0.5 * (g - 7) for g in gaps if g > 7)
            if combo[0] < 52 and gaps and gaps[0] < 5:
                s += 4
            s += sum(abs(a - b) for a, b in zip(combo, prev)) * 0.55 if prev else abs(sum(combo) / n - (lo + hi) / 2) * 0.4
            if s < bs:
                best, bs = combo, s
        prev = list(best)  # type: ignore[arg-type]
        out.append(prev)
    return out


@dataclass
class Ev:
    beat: float
    dur: float
    note: int | str
    vel: float
    slur: bool = True


@dataclass
class Track:
    name: str
    inst: object
    stem: str
    lufs: float
    pan: float = 0.0
    send: float = 0.25
    near: float = 0.35
    eq: tuple = ()
    human: float = 0.007
    lag: float = 0.0
    swing: bool = True
    width: float = 1.0
    strum: float = 0.0
    ev: list[Ev] = field(default_factory=list)
    song: "Song | None" = None

    def seq(self, bar: float, text: str, vel=0.7, oct=0, tr=0, art=1.0, times=1, every=None) -> "Track":
        """Writes notation starting at `bar` (0-based). `times`/`every` repeat it every n bars."""
        meter = self.song.meter
        for k in range(times):
            t0 = (bar + (every or 0) * k) * meter
            beat, d = t0, 1.0
            last: list[Ev] = []
            for tok in re.findall(r"\[[^\]]*\][^\s]*|[^\s]+", text):
                if tok == "|":
                    x = (beat - t0) / meter
                    if abs(x - round(x)) > 1e-6:
                        raise ValueError(f"{self.song.name}/{self.name}: Taktstrich bei Schlag {(beat - t0):.3f} in: {text[:80]}")
                    continue
                m = re.fullmatch(r"(\[[^\]]*\]|~|-|[A-Za-z][A-Za-z0-9#]*)([',^]*)(?::([\d./]+))?([',^]*)", tok)
                if not m:
                    raise ValueError(f"Token? {tok}")
                if m[3]:
                    d = float(m[3]) if "/" not in m[3] else float(m[3].split("/")[0]) / float(m[3].split("/")[1])
                marks = m[2] + m[4]
                body = m[1]
                if body == "~":
                    for e in last:
                        e.dur += d
                elif body != "-":
                    names = body[1:-1].split() if body[0] == "[" else [body]
                    last = []
                    for nm in names:
                        nt = pitch(nm) + 12 * oct + tr if re.fullmatch(r"[A-G][#b]*-?\d", nm) else nm
                        v = min(1.0, vel + (0.14 if "^" in marks else 0))
                        last.append(Ev(beat, d * (0.45 if "'" in marks else art), nt, v, not ("'" in marks or "," in marks)))
                    self.ev += last
                beat += d
            x = (beat - t0) / meter
            if abs(x - round(x)) > 1e-6:
                raise ValueError(f"{self.song.name}/{self.name}: endet auf Schlag {beat - t0:.3f}: {text[-60:]}")
        return self

    def hit(self, beat: float, note, dur=0.5, vel=0.7) -> "Track":
        self.ev.append(Ev(beat, dur, pitch(note) if isinstance(note, str) and re.fullmatch(r"[A-G][#b]*-?\d", note) else note, vel, False))
        return self

    def grid(self, bar: int, bars: int, pattern: dict[str, str], step=0.5, dur=0.4, vel=0.75) -> "Track":
        """Drum grid: one character per step; x strong, o medium, . silent, digits 1–9 = velocity."""
        for name, pat in pattern.items():
            pat = pat.replace(" ", "").replace("|", "")
            for i in range(int(round(bars * self.song.meter / step))):
                c = pat[i % len(pat)]
                if c != ".":
                    v = {"x": 1.0, "o": 0.62, "g": 0.35}.get(c) or int(c) / 9
                    self.hit(bar * self.song.meter + i * step, name, dur, v * vel)
        return self

    def dynamics(self, points: list[tuple[float, float]]) -> "Track":
        """Velocity scaling over bars."""
        b = [p[0] * self.song.meter for p in points]
        for e in self.ev:
            e.vel = float(np.clip(e.vel * np.interp(e.beat, b, [p[1] for p in points]), 0.02, 1))
        return self


@dataclass
class Song:
    name: str
    bpm: float
    meter: float
    bars: int
    room: dict
    swing: float = 0.5
    loop: bool = True
    tail: float = 0.0
    breathe: float = 0.012
    tempo: list[tuple[float, float]] | None = None
    tracks: list[Track] = field(default_factory=list)
    chords: list[Chord] = field(default_factory=list)

    def track(self, name, inst, stem, lufs, **kw) -> Track:
        t = Track(name, inst, stem, lufs, song=self, **kw)
        self.tracks.append(t)
        return t

    def harmony(self, bar: int, text: str) -> list[Chord]:
        c = parse_chords(text, self.meter, bar * self.meter)
        self.chords += c
        return c

    @property
    def beats(self) -> float:
        return self.bars * self.meter

    def sec(self, beat: float, swing=True) -> float:
        b = float(np.floor(beat + 1e-9))
        fr = beat - b
        if swing and self.swing != 0.5:
            s = self.swing
            fr = fr * 2 * s if fr < 0.5 else s + (fr - 0.5) * 2 * (1 - s)
        x = b + fr
        if self.tempo:
            # Piecewise linear tempo map, integrated numerically.
            bs = np.linspace(0, max(x, 1e-6), 400)
            return float(np.trapezoid(60 / np.interp(bs, [p[0] for p in self.tempo], [p[1] for p in self.tempo]), bs))
        return x * 60 / self.bpm + self.breathe * np.sin(2 * np.pi * x / (8 * self.meter))

    @property
    def length(self) -> float:
        return self.sec(self.beats) + self.tail


def _phrases(evs: list[tuple[float, float, int, float, bool]]):
    """Groups consecutive slurred notes."""
    out, cur = [], []
    for e in evs:
        if cur:
            p = cur[-1]
            if p[4] and abs(p[0] + p[1] - e[0]) < 0.06:
                cur[-1] = (p[0], e[0] - p[0], p[2], p[3], p[4])
                cur.append(e)
                continue
            out.append(cur)
        cur = [e]
    if cur:
        out.append(cur)
    return out


def _render_chunk(job) -> np.ndarray:
    inst, evs, n, wrap, key = job
    buf = np.zeros((n, 2))
    if getattr(inst, "monophonic", False):
        for i, ph in enumerate(evs):
            r = rng(key, i, ph[0][0])
            t0 = ph[0][0]
            y = inst.line([(e[0] - t0, e[1], e[2], e[3]) for e in ph], r)
            add(buf, y, int(t0 * SR), wrap=wrap)
    else:
        lead = getattr(inst, "lead", 0.0)
        for i, (t0, d, m, v, _s) in enumerate(evs):
            y = inst.note(m, d, v, rng(key, i, round(t0, 3), m))
            add(buf, y, int((t0 - lead) * SR), wrap=wrap)
    return buf.astype(np.float32)


def timed_events(song: Song, t: Track):
    """Beats → seconds with phrasing and human timing."""
    r = rng(song.name, t.name, "human")
    beats = song.beats
    ev = sorted(t.ev, key=lambda e: (round(e.beat, 3), e.note if isinstance(e.note, int) else 0, str(e.note)))
    # Correlated drift (a player pushes or drags for a while) plus independent jitter.
    knots = r.normal(0, 1, int(beats / 2) + 3)
    knots[-3:] = knots[0]
    out = []
    onset: dict[float, float] = {}
    rank: dict[float, int] = {}
    for e in ev:
        if e.beat >= beats - 1e-6 and song.loop:
            raise ValueError(f"{song.name}/{t.name}: Note hinter dem Ende (Schlag {e.beat})")
        k = round(e.beat, 3)
        if k not in onset:
            onset[k] = float(np.interp(e.beat / 2, np.arange(len(knots)), knots)) * 0.6 + r.normal() * 0.6
        t0 = song.sec(e.beat, t.swing) + t.lag + onset[k] * t.human + (r.normal() * t.human * 0.35)
        # Rolled chords: events of one beat are sorted from low to high.
        t0 += rank.get(k, 0) * t.strum
        rank[k] = rank.get(k, 0) + 1
        t1 = song.sec(e.beat + e.dur, t.swing) + t.lag
        bar = e.beat / song.meter
        arc = 1 + 0.06 * np.sin(np.pi * ((bar % 4) / 4)) + (0.03 if abs(bar - round(bar)) < 1e-6 else 0)
        v = float(np.clip(e.vel * arc * (1 + r.normal() * 0.05), 0.03, 1.0))
        out.append((max(0.0, t0) if not song.loop else t0, max(0.05, t1 - t0), e.note, v, e.slur))
    return out


def render_tracks(song: Song, pool: ProcessPoolExecutor, only: set[str] | None = None) -> dict[str, np.ndarray]:
    n = secs(song.length)
    futs: dict[str, list] = {}
    for t in song.tracks:
        if only and t.name not in only:
            continue
        evs = timed_events(song, t)
        if getattr(t.inst, "monophonic", False):
            evs = _phrases(evs)
        k = max(1, min(6, len(evs) // 60))
        size = int(np.ceil(len(evs) / k)) if evs else 1
        futs[t.name] = [pool.submit(_render_chunk, (t.inst, evs[i:i + size], n, song.loop, f"{song.name}/{t.name}/{i}")) for i in range(0, len(evs), size)]
    return {k: np.sum([f.result().astype(float) for f in v], axis=0) if v else np.zeros((n, 2)) for k, v in futs.items()}


def _strip(job) -> tuple[np.ndarray, np.ndarray]:
    """Channel strip: body resonance, EQ, level, pan, own early reflections. Returns dry signal and tail send."""
    y, t, song_name, room, loop = job
    inst = t["inst"]
    if getattr(inst, "body", None):
        y = y + inst.wet * circ_convolve(y, ins.body_ir(*inst.body))
    warm = (("low", 105, 5.0), ("peak", 210, 1.0, -2.5)) if isinstance(inst, ins.PizzBass) else ()
    y = eq(np.concatenate([y[-SR:], y]) if loop else y, ("hp", 30), *warm, *t["eq"])
    y = y[SR:] if loop else y
    l = loudness(y)
    y = y * db(t["lufs"] - l) if l > -90 else y
    if t["width"] != 1.0:
        mid = y.mean(axis=1, keepdims=True)
        y = mid + (y - mid) * t["width"]
    y = stereo(y, t["pan"])
    er_ir = make_room(f"{song_name}/{t['name']}", room["rt"], room["size"], (1.2 + 3.0 * t["send"], t["pan"]), er_db=0, tail_db=-60, length=0.13)
    er = circ_convolve(y, er_ir) if loop else np.column_stack([np.convolve(y[:, c], er_ir[:, c])[: len(y)] if len(y) < 1000 else _fftc(y[:, c], er_ir[:, c]) for c in (0, 1)])
    return (y + er * t["near"]).astype(np.float32), (y * t["send"]).astype(np.float32)


def _fftc(a, b):
    from scipy.signal import oaconvolve
    return oaconvolve(a, b)[: len(a)]


def sheen(y: np.ndarray, loop: bool) -> np.ndarray:
    """Air above 5 kHz: a shelf plus a trace of harmonics made from the presence band, as an analogue chain would add."""
    z = np.concatenate([y[-SR:], y]) if loop else y
    pres = eq(z, ("hp", 2200), ("lp", 7000))
    lvl = np.sqrt(np.mean(pres ** 2)) + 1e-9
    harm = eq(np.tanh(pres / (3 * lvl)) * 3 * lvl - pres, ("hp", 5000), ("hp", 5000))
    z = eq(z, ("high", 4800, 5.5)) + 0.6 * harm
    return z[SR:] if loop else z


def mix(song: Song, raw: dict[str, np.ndarray], pool: ProcessPoolExecutor, full_lufs=-17.5, quiet=False) -> dict[str, np.ndarray]:
    """Balances the tracks and returns the finished stems; their sum hits full_lufs."""
    n = secs(song.length)
    jobs = {t.name: pool.submit(_strip, (raw[t.name], {"name": t.name, "inst": t.inst, "lufs": t.lufs, "pan": t.pan, "send": t.send, "near": t.near, "eq": t.eq, "width": t.width}, song.name, song.room, song.loop))
            for t in song.tracks if t.name in raw and t.ev}
    stems: dict[str, np.ndarray] = {}
    sends: dict[str, np.ndarray] = {}
    for t in song.tracks:
        if t.name not in jobs:
            continue
        dry, snd = jobs[t.name].result()
        stems.setdefault(t.stem, np.zeros((n, 2)))
        sends.setdefault(t.stem, np.zeros((n, 2)))
        stems[t.stem] += dry
        sends[t.stem] += snd
    tail = make_room(song.name + "/hall", song.room["rt"], song.room["size"], er_db=-60, tail_db=0, pre_ms=song.room.get("pre", 18), bright=song.room.get("bright", 5200) * 1.6)
    for k in stems:
        wet = circ_convolve(sends[k], tail) if song.loop else np.column_stack([_fftc(sends[k][:, c], tail[:, c]) for c in (0, 1)])
        # Keep the low end of the room clean.
        wet = eq(np.concatenate([wet[-SR:], wet]) if song.loop else wet, ("hp", 140))
        stems[k] += wet[SR:] if song.loop else wet
    total = sum(stems.values())
    g = db(full_lufs - loudness(total))
    out = {}
    for k, y in stems.items():
        y = y * g
        if k != "puls":
            y = sheen(y, song.loop)
        # Gentle glue and tape-like rounding of the loudest peaks.
        y = compress(y, -20, 1.7, 0.025, 0.25, knee=10, loop=song.loop)
        y = np.tanh(y * 1.15) / 1.15
        out[k] = y
    total = sum(out.values())
    g2 = db(full_lufs - loudness(total))
    pk = true_peak_db(total * g2)
    for k in out:
        out[k] = limit(out[k] * g2, -2.0, loop=song.loop)
    if not song.loop:
        for k in out:
            out[k] = fade(out[k], 0.0, min(1.5, song.tail * 0.5))
    if not quiet:
        parts = "  ".join(f"{k} {loudness(v):.1f}" for k, v in out.items())
        print(f"{song.name}: {song.length:.2f} s  gesamt {loudness(sum(out.values())):.1f} LUFS  Spitze {pk:.1f} dBTP  [{parts}]", flush=True)
    return out


def check_melody(song: Song, t: Track, lo_dur=0.75) -> list[str]:
    """My ears on paper: lists long or accented notes that rub against the harmony."""
    out = []
    for e in t.ev:
        if isinstance(e.note, str):
            continue
        ch = next((c for c in reversed(song.chords) if c.beat <= e.beat + 1e-6), None)
        if ch is None or (e.dur < lo_dur and abs(e.beat - round(e.beat)) > 1e-6) or e.beat >= ch.beat + ch.dur:
            continue
        iv = (e.note - ch.root) % 12
        pc = e.note % 12
        if pc in ch.pcs:
            continue
        clash = [p for p in ch.pcs if (pc - p) % 12 == 1]
        kind = "REIBT" if clash else "Spannung"
        if e.dur >= lo_dur or clash:
            out.append(f"  Takt {e.beat // song.meter + 1:.0f} Schlag {e.beat % song.meter + 1:g}: {name(e.note)} ({e.dur:g}) über {ch.name}: {kind} ({iv})")
    return out


def name(m: int) -> str:
    return ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"][m % 12] + str(m // 12 - 1)


def make_pool() -> ProcessPoolExecutor:
    import multiprocessing as mp
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    os.environ.setdefault("VECLIB_MAXIMUM_THREADS", "1")
    return ProcessPoolExecutor(max(2, (os.cpu_count() or 4) - 4), mp_context=mp.get_context("spawn"))
