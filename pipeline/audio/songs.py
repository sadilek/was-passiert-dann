"""The music of the game. One leitmotif runs through everything: the "Zwirbel", a turn around the fifth that leaps up to
the root (in D minor: A Bb A G# A | D). Every world has three stems: `bau` (always audible), `puls` (rhythm, joins when the
machine starts) and `spannung` (builds up during the run).
"""
from __future__ import annotations

import instruments as ins
from dsp import rng
from score import Chord, Ev, Song, Track, voicings

# ------------------------------------------------------------------ rooms

ROOMS = {
    "werkstatt": {"rt": {125: 0.9, 500: 0.85, 2000: 0.7, 8000: 0.4}, "size": (7, 5.5, 3.2), "pre": 14, "bright": 5200},
    "dachboden": {"rt": {125: 1.1, 500: 1.4, 2000: 1.2, 8000: 0.6}, "size": (11, 6, 3.6), "pre": 20, "bright": 4600},
    "kueche": {"rt": {125: 0.8, 500: 0.9, 2000: 0.95, 8000: 0.55}, "size": (6, 5, 3.0), "pre": 10, "bright": 6500},
    "labor": {"rt": {125: 1.8, 500: 2.0, 2000: 1.8, 8000: 0.9}, "size": (10, 8, 4.2), "pre": 24, "bright": 5600},
    "sternwarte": {"rt": {125: 2.6, 500: 3.0, 2000: 2.5, 8000: 1.1}, "size": (14, 14, 9), "pre": 34, "bright": 5000},
    "saal": {"rt": {125: 1.6, 500: 1.7, 2000: 1.4, 8000: 0.7}, "size": (16, 11, 7), "pre": 24, "bright": 5400},
}

# ------------------------------------------------------------------ accompaniment helpers


def low(pc: int, lo: int = 28) -> int:
    """Lowest pitch with this pitch class at or above lo."""
    return lo + (pc - lo) % 12


def bass_two(t: Track, chords: list[Chord], vel=0.62, lo=29, split=2.0):
    """Two-feel: root, then fifth (or the next root when the chord changes)."""
    for c in chords:
        root = low(c.bass, lo)
        t.ev.append(Ev(c.beat, min(split, c.dur) * 0.92, root, vel))
        if c.dur >= split * 2 - 1e-6:
            fifth = next((p for p in c.pcs if (p - c.root) % 12 in (6, 7, 8)), c.root)
            f = low(fifth, lo - 3)
            t.ev.append(Ev(c.beat + split, split * 0.9, f if f != root else root + 12, vel * 0.86))


def bass_walk_fill(t: Track, chords: list[Chord], r, vel=0.6, lo=29, beat=1.0):
    """Notes on the weak beats that turn the two-feel into a walking line: chord tone, then a leading tone."""
    for i, c in enumerate(chords):
        nxt = chords[(i + 1) % len(chords)]
        root, goal = low(c.bass, lo), low(nxt.bass, lo)
        third = low(c.pcs[1], root)
        k = 1
        while k * beat < c.dur - 1e-6:
            last = (k + 1) * beat >= c.dur - 1e-6
            n = goal + (1 if r.random() < 0.35 else -1) if last else third
            if n < 28:
                n += 12
            t.ev.append(Ev(c.beat + k * beat, beat * 0.8, n, vel * (0.9 if last else 0.75)))
            k += 2


def comp(t: Track, chords, vo, hits, vel=0.5, dur=None):
    """Chords on a rhythm: hits = [(beat offset in the chord, length, velocity factor)]; chords shorter than an offset skip it."""
    for c, v in zip(chords, vo):
        for off, d, g in hits:
            if off < c.dur - 1e-6:
                for m in v:
                    t.ev.append(Ev(c.beat + off, min(dur or d, c.dur - off), m, vel * g, False))


def arp(t: Track, chords, vo, step, order, vel=0.5, dur=None, accent=0):
    """Broken chords; order indexes the voicing, values ≥ len(voicing) go up an octave, None rests."""
    for c, v in zip(chords, vo):
        n = int(round(c.dur / step))
        for i in range(n):
            o = order[i % len(order)]
            if o is None:
                continue
            m = v[o % len(v)] + 12 * (o // len(v))
            t.ev.append(Ev(c.beat + i * step, (dur or step) * 0.98, m, vel * (1.15 if accent and i % accent == 0 else 0.92), False))


def pads(t: Track, chords, vo, vel=0.5, over=1.0):
    for c, v in zip(chords, vo):
        for m in v:
            t.ev.append(Ev(c.beat, c.dur * over, m, vel, False))


def shift(evs: list[Ev], semis: int, beats: float = 0.0, vel: float = 1.0) -> list[Ev]:
    return [Ev(e.beat + beats, e.dur, e.note + semis if isinstance(e.note, int) else e.note, e.vel * vel, e.slur) for e in evs]


def bars_of(chords: list[Chord], meter: float, a: int, b: int) -> list[Chord]:
    return [c for c in chords if a * meter - 1e-6 <= c.beat < b * meter - 1e-6]


# ================================================================== Werkstatt

def werkstatt() -> Song:
    s = Song("werkstatt", 96, 4, 40, ROOMS["werkstatt"], swing=0.61)
    r = rng("werkstatt/komp")
    H = s.harmony(0, """F6 | F#dim7 | Gm7 | C7 |
        F6 | F#dim7 | Gm7 | C7 | Am7 | D7 | Gm7 C7 | F6 |
        F6 | F#dim7 | Gm7 | C7 | F7/A | Bb6 Bdim7 | F/C C7 | F6 |
        Dm | Dm7/C | Bbmaj7 | A7 | Dm | G7 | Gm7 | C7sus4 C7 |
        F6 | F#dim7 | Gm7 | Bbm6 | Am7 D7 | Gm7 C7 | F6 | Dm7 |
        Bb6 | Bbm6 | F/C | C7""")
    V = voicings(H, 50, 69, 3, drop_root=True)

    b = s.track("bass", ins.PizzBass(), "bau", -24, send=0.10, near=0.2, human=0.006, lag=0.004)
    bass_two(b, H)
    p = s.track("klavier", ins.FeltPiano(), "bau", -26.5, pan=-0.22, send=0.25, human=0.008, strum=0.008)
    for i, (c, v) in enumerate(zip(H, V)):
        # Sparse comping that never repeats exactly.
        pat = [[(0, 1.6, .9), (2.5, .6, .7)], [(1, .5, .8), (2.5, 1.2, .8)], [(0, 2.6, .85)], [(.5, .4, .7), (2, 1.4, .85)]][(i * 7 + i // 4) % 4]
        comp(p, [c], [v], pat, vel=0.40)
    A = "C4:.5 D4 C4 B3 C4:1 F4 | A4:2 -:.5 C5 Eb5' C5 | D5:1.5 Bb4:.5 G4:1, -:1 | E4:.5 F4 G4 Bb4 A4:1 G4, | C5:1.5 B4:.5 C5:1 E5 | D5:1 C5:.5 A4 F#4:2, | G4:.5 A4 Bb4 D5 C5:1 E4 | F4:3 -:1"
    A2 = "C5:.5 D5 C5 B4 C5:1 F5 | A5:1.5 F#5:.5 Eb5:1 C5, | D5:1.5 C5:.5 Bb4:1 D5 | Db5:2 Bb4:1 G4, | C5:1 E5 D5:.5 C5 A4 F#4 | Bb4:1 D5 C5:.5 Bb4 G4 E4 | F4:1 A4:.5 C5 D5:1 C5 | A4:3 -:1"
    kl = s.track("klarinette", ins.Wind("klarinette"), "bau", -22.5, pan=0.18, send=0.30, human=0.010)
    kl.seq(4, A, 0.62)
    kl.seq(28, A2, 0.70)
    kl.seq(19, "-:2 -:.5 C5:.5 A4 F4", 0.4)
    vib = s.track("vibraphon", ins.Bars("vibraphon", motor=4.6, hard=0.25), "bau", -24.5, pan=-0.05, send=0.32, human=0.009)
    vib.seq(12, "C5:.5 D5 C5 B4 C5:1 F5 | A5:2 -:.5 C5 Eb5 C5 | D5:1.5 F5:.5 D5:1 Bb4 | C5:.5 Bb4 G4 E4 C4:2 | A4:1 C5 Eb5:1.5 D5:.5 | D5:1 F5 F5:.5 D5 B4 Ab4 | A4:1 C5 Bb4:.5 G4 E4 G4 | F4:2 -:2", 0.6)
    vib.seq(0, "[A4 C5 D5]:2 -:2 | -:.5 [A4 C5 Eb5]:1.5 -:2 | [Bb4 D5 F5]:2 -:2 | -:.5 [Bb4 E5 G5]:1.5 -:1 C5:.5 D5", 0.42)
    vib.seq(36, "D5:1 F5 G5 F5 | Db5 F5 G5 F5 | C5:2 A4 | G4:1 -:3", 0.5)
    vc = s.track("cello", ins.Wind("cello"), "bau", -23.5, pan=0.28, send=0.34, human=0.012)
    vc.seq(20, "A3:3 D4:1 | F4:1.5 E4:.5 D4:2, | D4:1 C4:.5 Bb3 A3:2 | C#4:3, -:1 | A3:.5 Bb3 A3 G#3 A3:1 D4 | F4:2 D4:1 B3, | Bb3:1.5 D4:.5 F4:1 D4 | F4 D4 E4 C4", 0.62)
    vc.seq(12, "F3:4 | F#3 | G3 | E3:2 G3 | A3:4 | Bb3:2 B3 | C4 Bb3 | A3:3 -:1", 0.34)

    # puls: the workbench itself becomes the drum kit
    k = s.track("besen", ins.Kit(), "puls", -29.5, send=0.14, near=0.3, human=0.006)
    k.grid(0, 40, {"besenschlag": "..x...x.", "besen": "x...x..."}, dur=0.95, vel=0.7)
    k.grid(0, 40, {"besenschlag": ".......g......g."}, vel=0.7)
    w = s.track("werkzeug", ins.Kit(), "puls", -30, send=0.22, human=0.007, eq=(("peak", 250, 0.9, -4),))
    w.grid(0, 40, {"hammer": "....x.......x.o.", "kiste": "x.....o.x..o....", "holzblock": "...o......o...g.", "holzblock2": "......g.....o..o"}, step=0.5, vel=0.75)
    for bar in range(3, 40, 4):
        w.hit(bar * 4 + 2, "saege", 0.42, 0.6)
        w.hit(bar * 4 + 3, "saege", 0.5, 0.75)
    b2 = s.track("bass2", ins.PizzBass(), "puls", -26, send=0.10, near=0.2, human=0.006, lag=0.004)
    bass_walk_fill(b2, H, r)
    ma = s.track("marimba", ins.Bars("marimba", hard=0.35), "puls", -26, pan=0.32, send=0.24, human=0.006)
    arp(ma, H, voicings(H, 53, 72, 4), 0.5, [0, 2, 1, 3, 2, None, 1, 2], vel=0.55, accent=4)

    # spannung: pizzicato chatter, climbing violins, xylophone runs
    pz = s.track("pizz", ins.PizzSection(4), "spannung", -25, send=0.26, human=0.005)
    arp(pz, H, voicings(H, 60, 79, 4), 0.5, [3, None, 2, 3, None, 1, 2, None], vel=0.66, accent=8)
    comp(pz, H, voicings(H, 48, 62, 2), [(1.5, .4, 1), (3.5, .4, .9)], vel=0.6)
    tr = s.track("tremolo", ins.StringSection(8, mute=0.35, tremolo=9.5, attack=0.5), "spannung", -30.5, send=0.4, human=0.012, swing=False)
    pads(tr, H, voicings(H, 67, 84, 2), vel=0.5)
    xy = s.track("xylophon", ins.Bars("xylophon", hard=0.6), "spannung", -30, pan=-0.3, send=0.28, human=0.005)
    for bar in range(3, 40, 4):
        c = next(x for x in reversed(H) if x.beat <= bar * 4 + 2)
        g = low(c.pcs[2], 74)
        for i, st in enumerate((-5, -4, -3, -2, -1, 0)):
            xy.ev.append(Ev(bar * 4 + 2 + i / 3, 0.3, g + st, 0.45 + 0.06 * i, False))
    fg = s.track("fagott", ins.Wind("fagott"), "spannung", -26.5, pan=0.1, send=0.24, human=0.007)
    for c in H:
        n = low(c.bass, 41)
        for off, st, d in ((0, 0, .4), (0.5, 0, .3), (1.5, 7 if (c.root + 7) % 12 in c.pcs else 6, .4)):
            if off < c.dur:
                fg.ev.append(Ev(c.beat + off, d, n + st, 0.6 if off == 0 else 0.45, False))
    return s


# ================================================================== Dachboden

def dachboden() -> Song:
    s = Song("dachboden", 102, 3, 56, ROOMS["dachboden"], breathe=0.022)
    H = s.harmony(0, """Am | Ammaj7/G# | Am7/G | F#m7b5 |
        Am | Ammaj7/G# | Am7/G | F#m7b5 | Fmaj7 | Bm7b5 | E7 | Am | Dm | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am | E7 |
        Am | Ammaj7/G# | Am7/G | F#m7b5 | Fmaj7 | Bm7b5 | E7 | Am7 | Dm | G7 | Cmaj7 | A7/C# | Dm | E7 | Am | Am7/G |
        Fmaj7 | G7 | Em7 | Am7 | Dm7 | G7 | Cmaj7 | C7 | Fmaj7 | Fm6 | C/G | A7 | Dm7 | Bm7b5 | E7sus4 | E7 |
        Am | Fmaj7 | Bm7b5 | E7""")
    V = voicings(H, 52, 69, 3)

    pn = s.track("klavier", ins.FeltPiano(bright=0.85), "bau", -26, pan=-0.2, send=0.34, human=0.010, strum=0.012, eq=(("low", 130, 6.5),))
    for c in H:
        pn.ev.append(Ev(c.beat, 2.8, low(c.bass, 36), 0.42, False))
    comp(pn, H[:36], V[:36], [(1, 1.8, 1.0)], vel=0.30)
    comp(pn, H[52:], V[52:], [(1, 1.8, 1.0)], vel=0.28)
    # In the middle section the piano sings.
    comp(pn, H[36:52], voicings(H[36:52], 48, 62, 2), [(1, .9, 1), (2, .9, .8)], vel=0.26)
    ps = s.track("klavier-melodie", ins.FeltPiano(bright=1.1), "bau", -23, pan=-0.05, send=0.32, human=0.012)
    ps.seq(36, """A4:1 C5 E5 | D5:2 B4:1 | G4 B4 D5 | C5:2 A4:1 | F4 A4 C5 | B4:2 A4:.5 G4 | E4 F4 E4 D#4 E4 G4 | Bb4:3 |
        A4:1 C5 F5 | Ab4 C5 D5 | E5:2 C5:1 | C#5 E5 G5 | F5:1.5 E5:.5 D5:1 | D5:1.5 C5:.5 B4:1 | A4:3 | G#4:3""", 0.58)
    mb = s.track("spieluhr", ins.MusicBox(), "bau", -22.5, pan=0.15, send=0.36, near=0.5, human=0.005, swing=False)
    mb.seq(4, """E5:.5 F5 E5 D#5 E5 A5 | C6:2 B5:1 | A5:.5 B5 A5 G#5 A5 E6 | E6:1 D6 C6 | C6:2 A5:1 | B5 D6 F6 | E6:1.5 D6:.5 B5:1 | C6:2 A5:1 |
        D6 F6 A6 | G6:1.5 F6:.5 D6:1 | E6:2 G6:1 | A6:1.5 G6:.5 E6:1 | F6:1.5 E6:.5 D6:1 | G#5:1 B5 D6 | C6:2 A5:1 | B5:3""", 0.62)
    arp(mb, H[:4], voicings(H[:4], 69, 84, 3), 0.5, [0, 1, 2, 1, 2, 1], vel=0.42)
    arp(mb, H[20:36], voicings(H[20:36], 69, 86, 4), 0.5, [0, 2, 1, 3, 2, 1], vel=0.34)
    mb.seq(52, "E5:.5 F5 E5 D#5 E5 A5 | C6:2 A5:1 | -:1 D6:.5 B5 F5:1 | E5:3", 0.45)
    sg = s.track("saege", ins.Wind("saege"), "bau", -24.5, pan=0.05, send=0.50, near=0.3, human=0.016)
    sg.seq(20, """A4:2 B4:1 | C5:3 | E5:2 D5:1 | C5:3, | C5:1 D5 E5 | F5:2 D5:1 | B4:2 G#4:1 | A4:3, |
        A4:1 D5 F5 | F5:2 D5:1 | E5:3, | C#5:1 E5 G5 | F5:2 E5:1 | D5:2 B4:1 | A4:3 | ~:2 -:1""", 0.62)
    vc = s.track("cello", ins.Wind("cello"), "bau", -27.5, pan=0.3, send=0.38, human=0.014)
    vc.seq(36, "F3:3 | G3 | E3 | A3 | D3 | F3 | E3 | Bb3 | A3 | Ab3 | G3 | A3 | F3 | D3:1 E3 F3 | E3:3 | ~", 0.45)

    ck = s.track("uhr", ins.Kit(), "puls", -31, send=0.26, human=0.003, swing=False)
    ck.grid(0, 56, {"tick": "x.....", "tack": "...x.."}, step=0.5, vel=0.75)
    ck.grid(0, 56, {"zahnrad": "x..........." + "." * 12}, step=0.5, vel=0.5)
    kt = s.track("kisten", ins.Kit(), "puls", -29, send=0.24, human=0.007)
    kt.grid(0, 56, {"karton": "x.....x..o..", "kiste": "..o.x...o.x.", "holzblock2": ".....g.....o"}, vel=0.7)
    pz = s.track("pizz", ins.PizzSection(4), "puls", -25, send=0.30, human=0.007)
    comp(pz, H, voicings(H, 57, 74, 3), [(1, .5, 1.0), (2, .5, .82)], vel=0.6)
    bs = s.track("bass", ins.PizzBass(), "puls", -23.5, send=0.12, near=0.2, human=0.007)
    for i, c in enumerate(H):
        bs.ev.append(Ev(c.beat, 1.7, low(c.bass, 29), 0.68, False))
        if i % 4 == 3:
            g = low(H[(i + 1) % len(H)].bass, 29)
            bs.ev.append(Ev(c.beat + 2, 0.8, g - 1 if g > 28 else g + 1, 0.5, False))

    ce = s.track("celli", ins.PizzSection(3, 0.4, 0.2), "spannung", -26, send=0.24, human=0.005)
    arp(ce, H, voicings(H, 45, 60, 3), 0.5, [0, 1, 2, 1, 2, 1], vel=0.62, accent=3)
    tr = s.track("tremolo", ins.StringSection(9, mute=0.45, tremolo=10.5, attack=0.6), "spannung", -28.5, send=0.45, human=0.012)
    pads(tr, H, voicings(H, 64, 81, 3), vel=0.5)
    cl = s.track("celesta", ins.Bars("celesta", hard=0.4), "spannung", -28, pan=-0.35, send=0.4, human=0.005)
    for i in range(1, 56, 2):
        c, v = H[i], voicings([H[i]], 72, 91, 4)[0]
        seq = [v[3], v[2], v[1], v[0], v[1], v[2]] if i % 4 == 1 else [v[0], v[1], v[2], v[3], v[2], v[3]]
        for j, m in enumerate(seq):
            cl.ev.append(Ev(c.beat + j * 0.5, 0.5, m, 0.5, False))
    hn = s.track("horn", ins.Brass(), "spannung", -28, pan=-0.15, send=0.45, human=0.012)
    hn.seq(4, "A3:3 | G#3 | G3 | F#3 | F3 | D3 | E3 | A3", 0.5)
    hn.seq(20, "A3:3 | G#3 | G3 | F#3 | F3 | D3 | E3 | G3 | A3 | B3 | C4 | C#4 | D4 | E4:2 D4:1 | C4:3 | G3", 0.55)
    hn.seq(36, "F3:3 | G3 | G3 | A3 | A3 | B3 | C4 | Bb3 | A3 | Ab3 | G3 | A3 | A3 | B3 | B3 | G#3", 0.55)
    return s


# ================================================================== Küche

def kueche() -> Song:
    s = Song("kueche", 116, 4, 48, ROOMS["kueche"], swing=0.62)
    r = rng("kueche/komp")
    H = s.harmony(0, """G6 | E7 | Am7 | D7 |
        G6 | G6/B Bbdim7 | Am7 | D7 | Bm7 | E7 | A7 | D7 | G6 | G7/B | Cmaj7 | C#dim7 | G/D | E7 | Am7 D7 | G6 |
        C6 | Cm6 | G6 | G7 | C6 | C#dim7 | A7 | D7 |
        Em | B7 | Em | E7 | Am7 | D7 | G6 | B7 | Em | Em7/D | C#m7b5 | Cmaj7 | G/D | A7 | Am7 | D7 |
        G6 | C6 Cm6 | G/D | D7""")
    V = voicings(H, 52, 69, 4)

    b = s.track("bass", ins.PizzBass(), "bau", -24.5, send=0.08, near=0.2, human=0.006, lag=0.003)
    bass_two(b, H, vel=0.62)
    g = s.track("gitarre", ins.NylonGuitar(), "bau", -26, pan=-0.3, send=0.2, human=0.007, strum=0.011)
    for i, (c, v) in enumerate(zip(H, V)):
        comp(g, [c], [v], [(1, .7, 1.0), (3, .7, .9)] if i % 4 != 3 else [(1, .7, 1.0), (2.5, .4, .6), (3, .8, .9)], vel=0.46)
    pf = s.track("pfeifen", ins.Wind("pfeife"), "bau", -24.5, pan=0.12, send=0.32, human=0.011)
    pf.seq(4, """D5:.5 E5 D5 C#5 D5:1 G5 | B5:1.5 A5:.5 G5:1 E5, | C5:.5 E5 A5 G5 E5:1 C5 | F#5:2, -:2 | D5:1 F#5 A5 F#5 | G#5:1.5 F#5:.5 E5:2, | C#5:.5 E5 A5 G5 E5:1 C#5 | D5:3, -:1 |
        D5:.5 E5 D5 C#5 D5:1 G5 | B5:1.5 A5:.5 G5:1 F5, | E5 G5 B5 G5 | Bb5:1.5 G5:.5 E5:2, | D5:1 G5 B5 G5 | G#5 B5 D6 B5, | C6 A5 F#5 A5 | G5:3 -:1""", 0.6)
    ak = s.track("akkordeon", ins.Reeds(tremolo=8, ranks=2, dark=0.55), "bau", -24, pan=0.2, send=0.24, human=0.009)
    ak.seq(20, "E5:1.5 G5:.5 A5:1 G5 | Eb5:1.5 G5:.5 A5:1 G5 | D5:2 B4:1 D5 | F5:2 D5:1 B4 | E5:1.5 G5:.5 A5:1 G5 | Bb5 G5 E5 C#5 | E5 C#5 A4 G4 | F#4:.5 A4 C5 E5 D5:2", 0.55)
    ak.seq(28, """B4:.5 C5 B4 A#4 B4:1 E5 | F#5 D#5 B4:2 | G5:1.5 F#5:.5 E5:1 B4 | D5 B4 G#4:2 | C5:.5 D5 C5 B4 C5:1 E5 | A5 F#5 D5 C5 | B4:1.5 D5:.5 G5:2 | F#5:1 A5 D#5:2 |
        E5:1 G5 B5:2 | B5:1 A5:.5 G5 D5:2 | E5:1 G5 B5 G5 | E5:3 D5:1 | B4 D5 G5 B5 | A5:1.5 G5:.5 E5:1 C#5 | C5 E5 G5 E5 | F#5 D5 A4:2""", 0.58)
    vib = s.track("vibraphon", ins.Bars("vibraphon", motor=5.0, hard=0.3), "bau", -27, pan=-0.12, send=0.3, human=0.009)
    vib.seq(0, "-:.5 [B4 D5 E5]:1.5 -:2 | -:1 [G#4 D5 E5]:2 -:1 | -:.5 [C5 E5 G5]:1.5 -:2 | -:1 [C5 F#5 A5]:1 -:.5 D5 E5 F#5", 0.45)
    vib.seq(20, "-:2 [G4 A4 E5] | -:2 [G4 A4 Eb5] | -:.5 B4 D5 E5 G5:2 | -:2 [F4 B4 D5] | -:2 [G4 A4 E5] | -:2 [G4 Bb4 E5] | -:2 [G4 C#5 E5] | -:2 [F#4 C5]", 0.4)
    vib.seq(44, "-:.5 B4 D5 E5 G5:1 E5 | G5 E5 Eb5 C5 | D5:2 B4 | -:1 F#4:.5 A4 C5 E5 F#5 A5", 0.5)

    d = s.track("geschirr", ins.Kit(), "puls", -29, send=0.18, human=0.006)
    d.grid(0, 48, {"loeffel": "..x...x...x.o.x.", "tasse1": "x.......o..o....", "tasse2": "...o......o.....", "tasse3": "......g........o", "topf": "........x......."}, vel=0.72)
    k = s.track("besen", ins.Kit(), "puls", -30.5, send=0.12, human=0.006)
    k.grid(0, 48, {"besenschlag": "..x..gx.", "besen": "x...x..."}, dur=0.95, vel=0.7)
    s.track("trommel", ins.Kit(), "puls", -29.5, send=0.10, human=0.005).grid(0, 48, {"bass": "x...o..."}, vel=0.7)
    b2 = s.track("bass2", ins.PizzBass(), "puls", -26, send=0.08, near=0.2, human=0.006, lag=0.003)
    bass_walk_fill(b2, H, r)
    g2 = s.track("pompe", ins.NylonGuitar(muted=0.7), "puls", -26.5, pan=0.34, send=0.16, human=0.005, strum=0.006)
    comp(g2, H, V, [(0, .3, .7), (1, .22, 1.0), (1.5, .15, .45), (2, .3, .7), (3, .22, 1.0), (3.5, .15, .5)], vel=0.62)

    pz = s.track("pizz", ins.PizzSection(4), "spannung", -25, send=0.24, human=0.005)
    arp(pz, H, voicings(H, 62, 81, 4), 0.5, [0, 1, 2, 3, 2, 1, 2, None], vel=0.62, accent=4)
    xy = s.track("xylophon", ins.Bars("xylophon", hard=0.55), "spannung", -28, pan=-0.35, send=0.24, human=0.005)
    comp(xy, H, voicings(H, 72, 88, 2), [(0.5, .3, .8), (1.5, .3, 1), (2.5, .3, .8), (3.5, .3, 1)], vel=0.55)
    kl = s.track("klarinette", ins.Wind("klarinette"), "spannung", -26.5, pan=0.3, send=0.26, human=0.008)
    for bar in range(1, 48, 2):
        c = next(x for x in reversed(H) if x.beat <= bar * 4 + 2 + 1e-6)
        top = low(c.pcs[0], 67)
        for i, st in enumerate((0, -1, 0, 1, 0, -1, 0)):
            kl.ev.append(Ev(bar * 4 + 2 + i * 0.25, 0.25, top + st, 0.5 + 0.03 * i, True))
    tr = s.track("streicher", ins.StringSection(8, mute=0.3, tremolo=0, attack=0.18), "spannung", -29.5, send=0.34, human=0.012)
    pads(tr, H, voicings(H, 55, 74, 3), vel=0.55, over=0.96)
    return s


# ================================================================== Labor

def labor() -> Song:
    s = Song("labor", 112, 5, 40, ROOMS["labor"], breathe=0.010)
    H = s.harmony(0, """Em9 | Em9 | Em9 | Em9 |
        Em9 | Em9 | Cmaj7#11 | Cmaj7#11 | Am9 | Am9 | F#m7b5 | B7b9 |
        Em9 | Em9 | G6 | Bbmaj7#11 | Am9 | Abmaj7#11 | F#m7b5 | B7b9 |
        Cmaj7 | D6 | Em9 | Em9 | Cmaj7 | D6 | G6 | G6 | Am9 | Bm7 | Cmaj7#11 | B7b9 |
        Em9 | Em9 | Fmaj7#11 | Fmaj7#11 | Em9 | Em9 | Fmaj7#11 | B7b9""")
    # The laboratory hums in patterns of 3 + 2.
    vb = s.track("vibraphon", ins.Bars("vibraphon", motor=3.4, hard=0.3), "bau", -25.5, pan=-0.22, send=0.36, human=0.006)
    arp(vb, H, voicings(H, 59, 76, 4), 0.5, [0, 2, 1, 3, 2, 1, 0, 3, 1, 2], vel=0.42, accent=6, dur=1.4)
    bs = s.track("bass", ins.PizzBass(), "bau", -24.5, send=0.14, near=0.2, human=0.007)
    for c in H:
        n = low(c.bass, 28)
        bs.ev.append(Ev(c.beat, 2.7, n, 0.6, False))
        bs.ev.append(Ev(c.beat + 3, 1.8, n + 7 if (c.root + 7) % 12 in c.pcs else n + 12, 0.46, False))
    gh = s.track("glasharfe", ins.GlassHarmonica(), "bau", -24.5, pan=0.08, send=0.5, near=0.25, human=0.02)
    gh.seq(4, "B4:.5 C5 B4 A#4 B4:1 E5:2 | G5:3 F#5:2 | E5:3 B4:2 | F#5:3 E5:2 | C5:3 E5:2 | B5:3 G5:2 | A5:3 E5:2 | D#5:3 F#5:2", 0.6)
    pads(gh, H[:4], voicings(H[:4], 64, 79, 2), vel=0.34)
    pads(gh, H[20:32], voicings(H[20:32], 64, 81, 2), vel=0.30)
    gh.seq(32, "B5:5 | G5:3 F#5:2 | E5:5 | B5:3 C6:2 | B5:5 | G5:3 E5:2 | A5:5 | F#5:3 D#5:2", 0.5)
    th = s.track("theremin", ins.Wind("theremin"), "bau", -26, pan=0.24, send=0.5, near=0.25, human=0.014)
    th.seq(12, "B4:.5 C5 B4 A#4 B4:1 E5:2 | G5:3 B5:2 | D6:3 B5:2, | A5:3 E5:2 | C6:3 B5:2 | G5:3 D5:2, | C5:2 E5:1 A5:2 | B5:3 A5:2", 0.55)
    vc = s.track("cello", ins.Wind("cello"), "bau", -24.5, pan=0.2, send=0.42, human=0.014)
    vc.seq(20, "E3:3 G3:2 | F#3:3 A3:2 | B3:3 G3:2 | F#3:5, | E3:3 B3:2 | A3:3 F#3:2 | G3:3 D3:2 | E3:5, | C4:3 B3:2 | A3:3 D4:2 | E4:3 F#4:2 | D#4:5", 0.6)
    ce = s.track("celesta", ins.Bars("celesta", hard=0.6), "bau", -27, pan=-0.38, send=0.5, human=0.008)
    for i in range(3, 40, 4):
        v = voicings([H[i]], 76, 93, 4)[0]
        for j, m in enumerate([v[3], v[1], v[2], v[0]]):
            ce.ev.append(Ev(H[i].beat + 3 + j * 0.5, 0.5, m, 0.42, False))

    k = s.track("maschinen", ins.Kit(), "puls", -29.5, send=0.2, human=0.003)
    k.grid(0, 40, {"relais": "x..o..x..o..o.g...o.", "relais2": "...g.o....x...o.g...", "dampf": "............x......."}, step=0.25, dur=0.3, vel=0.72)
    k2 = s.track("schlag", ins.Kit(), "puls", -29, send=0.2, human=0.004)
    k2.grid(0, 40, {"bass": "x.....x...", "zahnrad": "......o...|.........."}, vel=0.8)
    k3 = s.track("glaeser", ins.Kit(), "puls", -33, send=0.45, human=0.006)
    k3.grid(0, 40, {"glas1": "..........|.....o....", "glas2": "....g.....|.......g.."}, vel=0.8)
    ma = s.track("marimba", ins.Bars("marimba", hard=0.3), "puls", -25.5, pan=0.34, send=0.28, human=0.004)
    arp(ma, H, voicings(H, 47, 62, 3), 0.5, [0, None, 1, 0, 2, 0, 1, None, 2, 1], vel=0.6, accent=6)
    bb = s.track("blubb", ins.Kit(), "puls", -36, send=0.4, human=0.02)
    r = rng("labor/blubb")
    for i in range(110):
        bb.hit(float(r.uniform(0, 199)), "blubb", 0.1, float(r.uniform(0.3, 0.8)))

    os = s.track("celli", ins.PizzSection(3, 0.4, -0.1), "spannung", -25.5, send=0.22, human=0.004)
    arp(os, H, voicings(H, 40, 55, 3), 0.5, [0, 0, 1, 0, 2, 1, 0, 1, 2, 1], vel=0.66, accent=6)
    tr = s.track("tremolo", ins.StringSection(9, mute=0.4, tremolo=11, attack=0.7), "spannung", -28.5, send=0.45, human=0.012)
    pads(tr, H, voicings(H, 67, 84, 3), vel=0.5)
    sp = s.track("sechzehntel", ins.Bars("xylophon", hard=0.35), "spannung", -28, pan=-0.3, send=0.3, human=0.003)
    arp(sp, H, voicings(H, 71, 88, 4), 0.25, [0, 1, 2, 1, 3, 1, 2, 1, 0, 2, 1, 3], vel=0.45, accent=12)
    pk = s.track("pauke", ins.Kit(), "spannung", -29, send=0.4, human=0.006)
    for bar in range(0, 40, 2):
        pk.hit(bar * 5, "pauke", 1, 0.8)
        pk.hit(bar * 5 + 8, "pauke", 1, 0.5)
        pk.hit(bar * 5 + 9, "pauke", 1, 0.62)
    hn = s.track("horn", ins.Brass(), "spannung", -28, pan=0.1, send=0.45, human=0.012)
    for i in range(0, 40, 2):
        a, c = H[i], H[i + 1]
        hn.ev.append(Ev(a.beat, 5, low(a.pcs[1], 52), 0.5, True))
        hn.ev.append(Ev(c.beat, 4.6, low(c.pcs[1], 52), 0.62, False))
    return s


# ================================================================== Sternwarte

def sternwarte() -> Song:
    # The beat is an eighth note, bars are 6/8.
    s = Song("sternwarte", 168, 6, 48, ROOMS["sternwarte"], breathe=0.035)
    H = s.harmony(0, """Dbmaj9 | Dbmaj9 | Gbmaj7#11 | Gbmaj7#11 |
        Dbmaj9 | Ab/C | Bbm9 | Bbm7/Ab | Gbmaj7 | Db/F | Ebm9 | Ab7sus4 |
        Dbmaj9 | Ab/C | Bbm9 | Fm7 | Gbmaj7 | Gbm6 | Db/Ab | Ab7 |
        Amaj7 | E/G# | F#m9 | Dmaj7#11 | Amaj7 | E/G# | Gmaj7#11 | Gmaj7#11 | Gbmaj7 | Fm7 | Ebm9 | Ab7 |
        Dbmaj9 | Ab/C | Bbm9 | Bbm7/Ab | Gbmaj7 | Gbm6 | Db/F | Edim7 | Ebm9 | Ab7sus4 | Dbmaj9 | Dbmaj9 |
        Gbmaj7#11 | Gbm6 | Dbmaj9 | Ab7sus4""")
    hp_ = s.track("harfe", ins.Harp(), "bau", -25, pan=-0.28, send=0.4, human=0.009)
    for c, v in zip(H, voicings(H, 53, 74, 4)):
        for j, m in enumerate([low(c.bass, 37), v[0], v[1], v[2], v[3], v[2]]):
            hp_.ev.append(Ev(c.beat + j, 3.0, m, 0.5 if j == 0 else 0.34 + 0.03 * j, False))
    pn = s.track("klavier", ins.FeltPiano(bright=1.05), "bau", -22.5, pan=0.06, send=0.42, human=0.012)
    pn.seq(4, """Ab4:1 Bb4 Ab4 G4 Ab4 Db5 | Eb5:3 C5 | Db5:2 F5:1 Ab5:3 | Ab5:2 Gb5:1 F5:3 | F5:2 Db5:1 Bb4:3 | Ab4:2 Db5:1 F5:3 | Gb5:2 F5:1 Db5:3 | Eb5:3 Db5 |
        Ab4:1 Bb4 Ab4 G4 Ab4 Db5 | Eb5:3 Ab5 | C6:2 Bb5:1 F5:3 | Ab5:2 Eb5:1 C5:3 | Bb4:2 Db5:1 F5:3 | Eb5:2 Db5:1 A4:3 | Ab4:2 Db5:1 F5:3 | Eb5:2 Gb5:1 C5:3""", 0.6)
    pn.seq(32, """[Ab4 Ab5]:1 [Bb4 Bb5] [Ab4 Ab5] [G4 G5] [Ab4 Ab5] [Db5 Db6] | [Eb5 Eb6]:3 [C5 C6] | [Db5 Db6]:2 C6:1 Ab5:3 | Bb5:2 Ab5:1 F5:3 | Db6:3 Bb5 | A5 Db6 | Ab5:2 F5:1 Db5:3 | G5:3 Bb5 |
        Bb5:2 Gb5:1 F5:3 | Eb5:2 Gb5:1 Db5:3 | C5:2 Eb5:1 Ab4:3 | F5:5 -:1""", 0.62)
    st = s.track("streicher", ins.StringSection(10, mute=0.8, attack=0.9, rel=1.2), "bau", -28, send=0.55, human=0.02)
    pads(st, H, voicings(H, 53, 72, 3), vel=0.5, over=1.0)
    hn = s.track("horn", ins.Brass(0.2), "bau", -25, pan=0.2, send=0.6, near=0.25, human=0.014)
    hn.seq(20, "C#4:3 E4 | B3:5 C#4:1 | A3:2 C#4:1 E4:3 | F#4:3 G#4, | A4 E4 | G#4:2 F#4:1 E4:3 | F#4:3 D4 | C#4 B3, | Bb3 Db4 | C4:2 Ab3:1 Eb4:3 | F4:2 Gb4:1 Bb4:3 | C5:3 Gb4", 0.6)
    ce = s.track("celesta", ins.Bars("celesta", hard=0.35), "bau", -28, pan=0.34, send=0.55, human=0.010)
    r = rng("sternwarte/funkeln")
    for i, c in enumerate(H):
        if i % 2 == 1 or 20 <= i < 32:
            v = voicings([c], 77, 97, 4)[0]
            for j in range(3):
                ce.ev.append(Ev(c.beat + [0, 2, 3, 4, 5][int(r.integers(0, 5))], 1, v[int(r.integers(0, 4))], float(r.uniform(0.25, 0.5)), False))

    zk = s.track("uhrwerk", ins.Kit(), "puls", -32, send=0.35, human=0.004)
    zk.grid(0, 48, {"tick": "x..o..", "tack": ".g..g.", "zahnrad": "x.....|......"}, step=1, vel=0.62)
    bp_ = s.track("herz", ins.Kit(), "puls", -28, send=0.3, human=0.007)
    bp_.grid(0, 48, {"pauke": "x.....|...o..", "bass": "x..o.o"}, step=1, vel=0.62)
    cb = s.track("bass", ins.PizzBass(), "puls", -24, send=0.18, near=0.2, human=0.007)
    for c in H:
        n = low(c.bass, 29)
        cb.ev += [Ev(c.beat, 2.6, n, 0.66, False), Ev(c.beat + 3, 1.6, n + 7 if (c.bass + 7) % 12 in c.pcs else n, 0.5, False), Ev(c.beat + 5, 0.8, n + 12, 0.42, False)]
    pz = s.track("pizz", ins.PizzSection(5), "puls", -25.5, send=0.35, human=0.006)
    arp(pz, H, voicings(H, 60, 79, 3), 1, [0, 1, 2, 1, 2, 1], vel=0.55, accent=3)

    vl = s.track("violinen", ins.StringSection(10, mute=0.15, attack=0.05, rel=0.12), "spannung", -26.5, send=0.4, human=0.008)
    arp(vl, H, voicings(H, 65, 84, 3), 0.5, [0, 1, 2, 1, 2, 1], vel=0.55, accent=6, dur=0.42)
    br = s.track("hoerner", ins.StringSection(6, mute=0.95, attack=0.5, rel=0.6, spread=0.4), "spannung", -28, send=0.55, human=0.015)
    pads(br, H, voicings(H, 41, 58, 2), vel=0.6)
    gl = s.track("glockenspiel", ins.Bars("glocken", hard=0.5), "spannung", -30, pan=-0.3, send=0.5, human=0.006)
    for c in H[::2]:
        v = voicings([c], 79, 98, 3)[0]
        for j, m in enumerate([v[0], v[1], v[2]]):
            gl.ev.append(Ev(c.beat + j, 1, m, 0.5, False))
    bk = s.track("becken", ins.Kit(), "spannung", -31, send=0.4, human=0.01)
    for bar in (3, 11, 19, 31, 43):
        bk.hit(bar * 6, "becken", 2.0, 0.7)
    return s


# ================================================================== title and credits

THEMA = """A4:.5 Bb4 A4 G#4 A4 D5 | F5:2 E5:1, | D5:.5 Eb5 D5 C#5 D5 G5 | Bb5:2 A5:1, | G5:1.5 F5:.5 E5:1 | A5:1.5 G5:.5 F5:1, | E5:1 D5 Bb4 | A4:2, -:1 |
    A4:.5 Bb4 A4 G#4 A4 D5 | F5:2 E5:1, | D5:.5 Eb5 D5 C#5 D5 G5 | Bb5:2 A5:1, | A5:1.5 F5:.5 D5:1 | E5:1 F5:.5 E5 C#5:1 | D5:3 | ~:2 -:1"""
MITTE = """C5:1 A5:1.5 G5:.5 | G5:1.5 E5:.5 C5:1, | D5 F5 A5 | C6:2 A5:1, | Bb5:1.5 A5:.5 F5:1 | A5:1.5 G5:.5 F5:1, | G5 F5 D5 | E5:2 C5:1, |
    C5:1 A5:1.5 G5:.5 | F5:1 Eb5 C5, | D5 F5 G5 | Db5 F5 G5, | C6:2 A5:1 | F#5 A5 C6, | Bb5 G5 E5 | C#5 E5 A4"""
H_THEMA = "Dm | Dm | Gm | Gm | C7 | F | Em7b5 | A7 | Dm | Dm | Gm | Gm | Dm/A | A7 | Dm | Dm"
H_MITTE = "F | C7/E | Dm7 | Am7 | Bbmaj7 | F/A | Gm7 | C7 | F | F7/A | Bb6 | Bbm6 | F/C | D7 | Gm7:2 C7:1 | A7"


def walzer(t_bass: Track, t_chord: Track, H, lo=29, vel=0.6, rng_=(55, 72), n=3):
    for i, c in enumerate(H):
        if abs(c.beat % 3) < 1e-6:
            up = i % 2 == 1 and H[i - 1].bass == c.bass
            fifth = next((p for p in c.pcs if (p - c.root) % 12 in (6, 7, 8)), c.root)
            t_bass.ev.append(Ev(c.beat, 1.6, low(fifth, lo - 2) if up else low(c.bass, lo), vel, False))
    for c, v in zip(H, voicings(H, rng_[0], rng_[1], n)):
        for off, g in ((1, 1.0), (2, 0.8)):
            b = c.beat + (off if c.dur >= 3 else 0)
            if c.dur < 3 and off == 2:
                continue
            for m in v:
                t_chord.ev.append(Ev(b, 0.55, m, vel * 0.8 * g, False))


def titel() -> Song:
    s = Song("titel", 132, 3, 88, ROOMS["saal"], breathe=0.028)
    H = s.harmony(0, f"""Dm | Dm | Gm | A7 | Dm | Bbmaj7 | Em7b5 | A7 | {H_THEMA} | {H_THEMA} | {H_MITTE} | {H_THEMA} |
        Bb6 | C7 | F | Dm | Gm | Em7b5 | A7sus4 | A7 | Dm | Dm | Gm | A7 | Dm | Bbmaj7 | Em7b5 | A7""")
    B = lambda a, b: bars_of(H, 3, a, b)
    mb = s.track("spieluhr", ins.MusicBox(), "mix", -23, pan=0.12, send=0.34, near=0.5, human=0.004)
    mb.seq(0, "A5:.5 Bb5 A5 G#5 A5 D6 | F6:2 E6:1 | D6:.5 Eb6 D6 C#6 D6 G6 | E6:2 C#6:1 | A5:.5 Bb5 A5 G#5 A5 D6 | F6:2 D6:1 | E6 D6 Bb5 | A5:3", 0.62)
    mb.seq(8, THEMA, 0.42, oct=1)
    mb.seq(80, "A5:.5 Bb5 A5 G#5 A5 D6 | F6:2 E6:1 | D6:.5 Eb6 D6 C#6 D6 G6 | E6:2 C#6:1 | A5:.5 Bb5 A5 G#5 A5 D6 | F6:2 D6:1 | E6:1 -:.5 D6:.5 Bb5:1 | A5:3", 0.5)
    pn = s.track("klavier", ins.FeltPiano(bright=1.1), "mix", -22, pan=-0.12, send=0.28, human=0.010, strum=0.006)
    pn.seq(8, THEMA, 0.6)
    pn.seq(56, THEMA, 0.5)
    comp(pn, B(0, 8), voicings(B(0, 8), 50, 65, 2), [(0, 2.8, 1)], vel=0.22)
    comp(pn, B(80, 88), voicings(B(80, 88), 50, 65, 3), [(0, 2.8, 1)], vel=0.28)
    bs = s.track("bass", ins.PizzBass(), "mix", -24, send=0.10, near=0.2, human=0.006)
    ch = s.track("pizz", ins.PizzSection(4), "mix", -26, send=0.26, human=0.007)
    walzer(bs, ch, B(8, 80))
    ak = s.track("akkordeon", ins.Reeds(tremolo=9, ranks=2, dark=0.5), "mix", -23, pan=0.24, send=0.26, human=0.010)
    ak.seq(40, MITTE, 0.62)
    pads(ak, B(24, 40), voicings(B(24, 40), 53, 69, 2), vel=0.22, over=0.95)
    vl = s.track("geige", ins.Wind("geige"), "mix", -23, pan=-0.2, send=0.34, human=0.012)
    vl.seq(24, THEMA, 0.62)
    vl.seq(56, THEMA, 0.66, oct=1)
    vc = s.track("cello", ins.Wind("cello"), "mix", -24.5, pan=0.3, send=0.32, human=0.012)
    vc.seq(24, "D3:3 | F3 | G3 | Bb3 | C4 | A3 | G3 | E3:2 C#3:1 | D3:3 | A3 | Bb3 | D4 | A3 | G3 | F3 | D3", 0.5)
    vc.seq(40, "F3:3 | E3 | D3 | C3 | D3 | F3 | G3 | Bb3 | A3 | A3 | Bb3 | Bb3 | A3 | C4 | Bb3 | G3:2 E3:1", 0.48)
    vc.seq(56, "F3:3 | A3 | Bb3 | D4 | E4 | C4 | Bb3 | G3:2 E3:1 | F3:3 | A3 | Bb3 | D4 | F4 | E4 | D4 | A3", 0.55)
    kl = s.track("klarinette", ins.Wind("klarinette"), "mix", -23.5, pan=0.16, send=0.3, human=0.010)
    kl.seq(72, "D5:1 F5 Bb5 | C6:1.5 Bb5:.5 G5:1 | A5:2 F5:1, | D5:2 A4:1 | Bb4 D5 G5 | Bb5 G5 E5, | D5:2 E5:1 | C#5:3", 0.6)
    kl.seq(56, "-:3 | A4:.5 Bb4 A4 G#4 A4:1 | -:3 | G4:.5 A4 G4 F#4 G4:1 | -:3 | C5:.5 D5 C5 B4 C5:1 | -:3 | E4:.5 G4 Bb4 A4 G4 E4 | -:3 | A4:.5 Bb4 A4 G#4 A4:1 | -:3 | D5:.5 Eb5 D5 C#5 D5:1 | -:3 | -:3 | -:1 A4:.5 Bb4 A4 G#4 | A4:2 -:1", 0.5)
    k = s.track("schlagwerk", ins.Kit(), "mix", -31, send=0.2, human=0.006)
    k.grid(24, 56, {"besenschlag": "..x.x.", "besen": "x.....", "holzblock": "...........o"}, dur=0.9, vel=0.6)
    k.grid(56, 16, {"bass": "x.....", "tamb": "..o.o."}, vel=0.55)
    k.grid(0, 8, {"tick": "x.....", "tack": "...x.."}, vel=0.32)
    k.grid(80, 8, {"tick": "x.....", "tack": "...x.."}, vel=0.32)
    k.hit(3 * 55, "becken", 1.36, 0.5)
    k.hit(3 * 39, "triangel", 1, 0.5)
    gl = s.track("glockenspiel", ins.Bars("glocken", hard=0.45), "mix", -29, pan=-0.35, send=0.4, human=0.006)
    arp(gl, B(56, 72), voicings(B(56, 72), 74, 92, 3), 0.5, [None, 0, 1, 2, 1, 0], vel=0.42)
    st = s.track("streicher", ins.StringSection(9, mute=0.6, attack=0.35), "mix", -28.5, send=0.45, human=0.015)
    pads(st, B(40, 80), voicings(B(40, 80), 57, 74, 3), vel=0.5)
    return s


THEMA_DUR = """C5:.5 D5 C5 B4 C5 F5 | A5:2 G5:1, | D5:.5 E5 D5 C#5 D5 G5 | Bb5:2 A5:1, | G5:1.5 F5:.5 E5:1 | A5:1.5 G5:.5 F5:1, | D5:1 F5 A5 | G5:2 E5:1, |
    C5:.5 D5 C5 B4 C5 F5 | A5:2 G5:1, | D5:.5 E5 D5 C#5 D5 G5 | Bb5:2 Db6:1, | C6:1.5 A5:.5 F5:1 | G5:1 A5:.5 G5 E5:1 | F5:3 | ~:2 -:1"""
H_DUR = "F | F/A | Gm7 | Bb6 | C7 | F | Bbmaj7 | C7sus4:2 C7:1 | F | F/A | Gm7 | Bbm6 | F/C | C7 | F | F"


def transpose_chords(text: str, st: int) -> str:
    import re
    from score import PC
    names = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    def f(m):
        return names[(PC[m[1]] + (m[2] == "#") - (m[2] == "b") + st) % 12]
    return re.sub(r"(?<![a-z])([A-G])([#b]?)(?=[^a-z]|m|dim|sus|maj|add|$)", f, text)


def abspann() -> Song:
    s = Song("abspann", 112, 3, 96, ROOMS["saal"], breathe=0.030)
    G = transpose_chords(H_DUR, 2)
    H = s.harmony(0, f"""F | Dm7 | Bbmaj7 | C7sus4 | F/A | Bbmaj7 | Gm7 | C7 | {H_DUR} | {H_DUR} | {H_MITTE.rsplit("|", 1)[0]} | C7 |
        {H_DUR.rsplit("|", 2)[0]} | F | D7 | {G} |
        Cmaj7 | Cm6 | G/D | Em7 | Am7 | D7sus4 | Gm7 | C7""")
    B = lambda a, b: bars_of(H, 3, a, b)
    pn = s.track("klavier", ins.FeltPiano(bright=1.15), "mix", -22, pan=-0.12, send=0.32, human=0.013, strum=0.010)
    pn.seq(8, THEMA_DUR, 0.55)
    for c, v in zip(B(0, 24), voicings(B(0, 24), 53, 69, 3)):
        pn.ev.append(Ev(c.beat, 2.8, low(c.bass, 36), 0.40, False))
        if c.dur >= 3:
            for j, m in enumerate([v[0], v[1], v[2], v[1]]):
                pn.ev.append(Ev(c.beat + 1 + j * 0.5, 1.5, m, 0.24, False))
    arp(pn, B(24, 88), voicings(B(24, 88), 60, 79, 3), 0.5, [0, 1, 2, 1, 2, 1], vel=0.26, dur=1.0)
    comp(pn, B(88, 96), voicings(B(88, 96), 50, 67, 4), [(0, 2.9, 1)], vel=0.34)
    pn.seq(88, "B4:1 E5 G5 | A5:2 G5:1 | D5 G5 B5 | A5:2 G5:1 | E5 C5 A4 | G4:2 A4:1 | Bb4 D5 G4 | E4:2 G4:1", 0.5)
    kl = s.track("klarinette", ins.Wind("klarinette"), "mix", -23, pan=0.18, send=0.32, human=0.012)
    kl.seq(24, THEMA_DUR, 0.6)
    kl.seq(16, "-:3 | A4:3 | Bb4 | Db5 | C5 | Bb4 | A4 | ~:2 -:1", 0.4)
    vc = s.track("cello", ins.Wind("cello"), "mix", -24, pan=0.28, send=0.36, human=0.013)
    vc.seq(24, "F3:3 | A3 | Bb3 | D4 | E4:2 C4:1 | F4:2 C4:1 | D4:3 | C4:2 Bb3:1 | A3:3 | C4 | Bb3 | G3 | A3 | Bb3 | A3 | F3", 0.5)
    vc.seq(40, "F3:3 | E3 | D3 | C3 | D3 | F3 | G3 | Bb3 | A3 | A3 | Bb3 | Bb3 | A3 | C4 | Bb3 | E3", 0.5)
    vc.seq(72, "G3:3 | B3 | C4 | E4 | F#4:2 D4:1 | G4:2 D4:1 | E4:3 | D4:2 C4:1 | B3:3 | D4 | C4 | A3 | B3 | C4 | B3 | D3", 0.6)
    ak = s.track("akkordeon", ins.Reeds(tremolo=9, ranks=2, dark=0.5), "mix", -23.5, pan=0.22, send=0.28, human=0.011)
    ak.seq(40, MITTE.rsplit("|", 1)[0] + "| E5:1 G5 Bb5", 0.6)
    pads(ak, B(56, 88), voicings(B(56, 88), 55, 70, 2), vel=0.26, over=0.95)
    vl = s.track("geigen", ins.StringSection(10, mute=0.1, attack=0.09, rel=0.2), "mix", -22.5, pan=-0.12, send=0.38, human=0.012)
    vl.seq(56, THEMA_DUR.rsplit("|", 2)[0] + "| F5:3 | F#5:2 A5:1", 0.62)
    vl.seq(72, THEMA_DUR, 0.72, tr=2)
    v2 = s.track("geige", ins.Wind("geige"), "mix", -25, pan=-0.25, send=0.36, human=0.012)
    v2.seq(72, THEMA_DUR, 0.6, tr=2)
    bs = s.track("bass", ins.PizzBass(), "mix", -24, send=0.10, near=0.2, human=0.007)
    ch = s.track("pizz", ins.PizzSection(4), "mix", -26.5, send=0.28, human=0.008)
    walzer(bs, ch, B(24, 88))
    st = s.track("streicher", ins.StringSection(9, mute=0.6, attack=0.4), "mix", -27.5, send=0.48, human=0.016)
    pads(st, B(40, 96), voicings(B(40, 96), 55, 74, 3), vel=0.5)
    mb = s.track("spieluhr", ins.MusicBox(), "mix", -26, pan=0.12, send=0.38, near=0.5, human=0.005)
    mb.seq(0, "-:3 | -:3 | -:3 | -:1 C6:.5 D6 C6 B5 | C6:1 F6:2 | -:3 | -:1 G5:.5 A5 G5 F#5 | G5:1 C6:2", 0.5)
    mb.seq(40, "-:3 | -:3 | -:3 | C6:.5 D6 C6 B5 C6:1 | -:3 | -:3 | -:3 | E6:.5 F6 E6 D#6 E6:1 | -:3 | -:3 | -:3 | G5:.5 Ab5 G5 F#5 G5:1 | -:3 | -:3 | -:3 | -:3", 0.45)
    mb.seq(88, "-:3 | -:3 | D6:.5 E6 D6 C#6 D6 G6 | -:3 | -:3 | D6:.5 E6 D6 C#6 D6:1 | -:3 | C6:.5 D6 C6 B5 C6:1", 0.45)
    k = s.track("schlagwerk", ins.Kit(), "mix", -30.5, send=0.22, human=0.006)
    k.grid(40, 48, {"besenschlag": "..x.x.", "besen": "x.....", "bass": "x....."}, dur=0.9, vel=0.55)
    k.grid(56, 32, {"tamb": "..o.o.", "triangel": "x.......................|" + "." * 24}, vel=0.5)
    k.hit(3 * 55, "becken", 1.6, 0.55)
    k.hit(3 * 71, "becken", 1.6, 0.75)
    gl = s.track("glockenspiel", ins.Bars("glocken", hard=0.45), "mix", -28, pan=-0.32, send=0.42, human=0.006)
    arp(gl, B(72, 88), voicings(B(72, 88), 76, 94, 3), 0.5, [0, None, 1, 2, 1, None], vel=0.45)
    vib = s.track("vibraphon", ins.Bars("vibraphon", motor=4.4, hard=0.25), "mix", -28, pan=0.3, send=0.36, human=0.010)
    comp(vib, B(24, 56), voicings(B(24, 56), 60, 77, 2), [(0, 2.8, 1)], vel=0.4)
    return s


WORLDS = {"werkstatt": werkstatt, "dachboden": dachboden, "kueche": kueche, "labor": labor, "sternwarte": sternwarte}
SONGS = {**WORLDS, "titel": titel, "abspann": abspann}

# ================================================================== short pieces


def erfolg(world: str) -> Song:
    """Finale of a solved level: the Zwirbel runs up and lands in the major key of the world's piece."""
    key, inst = {"werkstatt": (65, "vibraphon"), "dachboden": (69, "spieluhr"), "kueche": (67, "xylophon"), "labor": (64, "celesta"), "sternwarte": (61, "glocken")}[world]
    s = Song(f"erfolg-{world}", 126, 4, 3, ROOMS[world], loop=False, tail=2.6, breathe=0)
    k = key
    fifth = k + 7
    up = ins.MusicBox() if inst == "spieluhr" else ins.Bars(inst, hard=0.55, motor=4.8 if inst == "vibraphon" else 0)
    run = [(0, 0), (1, 2), (2, 0), (3, -1), (4, 0), (6, 5), (7, 9), (8, 12)]
    a = s.track("motiv", up, "mix", -19, pan=0.05, send=0.35, human=0.003, near=0.4)
    c = s.track("pizz", ins.PizzSection(5), "mix", -20.5, send=0.28, human=0.004)
    for st, iv in run:
        a.ev.append(Ev(st * 0.5, 0.5 if st < 8 else 3, fifth + iv, 0.6 + 0.04 * st, False))
        c.ev.append(Ev(st * 0.5, 0.4, fifth + iv - 12, 0.7, False))
    a.ev.append(Ev(4, 3, fifth + 9 + 12 - 12, 0.6, False))
    # IV – V – I underneath, the final chord rolled upwards.
    b = s.track("bass", ins.PizzBass(), "mix", -22, send=0.12, near=0.2, human=0.004)
    root = low(k % 12, 29)
    for bt, n, d in ((0, root + 5, .9), (1, root + 5, .8), (2, root + 7, .9), (3, root + 7, .8), (4, root + 12 if root < 34 else root, 3.5)):
        b.ev.append(Ev(bt, d, n, 0.75, False))
    pn = s.track("klavier", ins.FeltPiano(bright=1.3), "mix", -21.5, pan=-0.15, send=0.3, human=0.005, strum=0.018)
    for bt, ch in ((0, (5, 9, 12)), (2, (5, 11, 14)), (4, (0, 4, 7, 9, 14, 16))):
        for iv in ch:
            pn.ev.append(Ev(bt, 1.7 if bt < 4 else 4, k - 12 + iv, 0.55, False))
    st = s.track("streicher", ins.StringSection(9, mute=0.35, attack=0.12, rel=0.9), "mix", -24, send=0.5, human=0.01)
    for bt, d, ch in ((0, 2, (5, 9, 12)), (2, 2, (5, 7, 11)), (4, 3.2, (4, 7, 12, 16))):
        for iv in ch:
            st.ev.append(Ev(bt, d, k + iv, 0.6, False))
    d = s.track("schlag", ins.Kit(), "mix", -26, send=0.3, human=0.003)
    d.hit(0, "becken", 60 / 126 * 4, 0.7)
    for x in (0, 1, 2, 3):
        d.hit(x + 0.5, "tamb", .3, 0.45)
    d.hit(4, "triangel", 1, 0.9)
    d.hit(4, "pauke", 1, 0.7)
    d.hit(4, "bass", 1, 0.7)
    return s


def fehlschlag(world: str) -> Song:
    """Nothing happened: the clockwork winds down, a shrug in pizzicato."""
    key, minor = {"werkstatt": (65, 0), "dachboden": (69, 1), "kueche": (67, 0), "labor": (64, 1), "sternwarte": (61, 0)}[world]
    s = Song(f"fehlschlag-{world}", 96, 4, 1, ROOMS[world], loop=False, tail=1.6, breathe=0, tempo=[(0, 118), (2, 92), (3.2, 62), (4, 60)])
    c = s.track("pizz", ins.PizzSection(4), "mix", -21, send=0.3, human=0.005)
    f = s.track("fagott", ins.Wind("fagott"), "mix", -23, pan=0.12, send=0.3, human=0.006)
    b = s.track("bass", ins.PizzBass(), "mix", -22, send=0.12, near=0.2, human=0.005)
    third = 3 if minor else 4
    for bt, iv, v in ((0, 7, .6), (.5, 8, .55), (1, 7, .5), (1.5, 6, .45), (2, 5, .42), (2.8, third - 1 if not minor else 2, .36)):
        c.ev.append(Ev(bt, .4, key + iv, v, False))
    for bt, d, iv, v in ((0, .4, 7, .5), (.5, .4, 6, .5), (1, .4, 5, .45), (1.5, 1.4, -5, .5)):
        f.ev.append(Ev(bt, d, key - 12 + iv, v, iv != -5))
    b.ev += [Ev(0, .8, low((key + 7) % 12, 29), .6, False), Ev(1.5, 2, low((key + 7) % 12, 29), .6, False)]
    k = s.track("uhr", ins.Kit(), "mix", -28, send=0.25, human=0.002)
    for i, x in enumerate((0, .5, 1, 1.5, 2, 2.6, 3.3)):
        k.hit(x, "tick" if i % 2 == 0 else "tack", .2, .7 - .06 * i)
    return s


def grammophon() -> Song:
    """What the gramophone plays: a dance-band chorus of Adele's waltz, later pressed onto shellac by sfx.py."""
    s = Song("grammophon", 168, 3, 16, ROOMS["kueche"], breathe=0.02)
    H = s.harmony(0, H_DUR)
    v = s.track("geige", ins.Wind("geige"), "mix", -20, pan=0, send=0.2, human=0.012)
    v.seq(0, THEMA_DUR, 0.75)
    k = s.track("klarinette", ins.Wind("klarinette"), "mix", -22, send=0.2, human=0.012)
    k.seq(0, "F4:3 | C5 | Bb4 | D5 | C5 | C5 | Bb4 | C5:2 Bb4:1 | A4:3 | C5 | Bb4 | Db5 | C5 | Bb4 | A4 | ~", 0.55)
    b, c = s.track("tuba", ins.Wind("fagott"), "mix", -22, send=0.1, human=0.008), s.track("klavier", ins.FeltPiano(bright=2.2, felt=False), "mix", -22, send=0.15, human=0.008)
    walzer(b, c, H, lo=36, vel=0.7)
    d = s.track("schlag", ins.Kit(), "mix", -28, send=0.1, human=0.006)
    d.grid(0, 16, {"besenschlag": "..x.x.", "holzblock": "x.........o."}, vel=0.7)
    return s
