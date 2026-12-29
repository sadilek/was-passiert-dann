"""
Music of the film `pur`, made with the instruments of the game (pipeline/audio): the title theme as a fast waltz, one bar
0.875 s, so that four bars last exactly as long as one shot. The dominoes play themselves (ton.py): a scale that stops one
note before the end.

  tools/cpu.sh pipeline/.venv/bin/python pipeline/film/musik.py      → pipeline/work/film/ton/musik.wav, scheu.wav
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "audio"))
import instruments as ins  # noqa: E402
from dsp import SR, loudness, write_wav  # noqa: E402
from score import Ev, Song, make_pool, mix, render_tracks, voicings  # noqa: E402
from songs import ROOMS, arp, bars_of, comp, low, pads  # noqa: E402

OUT = pathlib.Path(__file__).resolve().parents[1] / "work" / "film" / "ton"
TAKT = 3.5 / 4
BPM = 60 * 3 / TAKT

THEMA = """A4:.5 Bb4 A4 G#4 A4 D5 | F5:2 E5:1, | D5:.5 Eb5 D5 C#5 D5 G5 | Bb5:2 A5:1, | G5:1.5 F5:.5 E5:1 | A5:1.5 G5:.5 F5:1, | E5:1 D5 Bb4 | A4:2 C#5:.5 E5"""
THEMA2 = """A4:.5 Bb4 A4 G#4 A4 D5 | F5:2 E5:1, | D5:.5 Eb5 D5 C#5 D5 G5 | Bb5:2 A5:1, | A5:1.5 F5:.5 D5:1 | G5:1.5 Eb5:.5 Bb4:1, | E5:.5 F5 G5 A5 Bb5 C#6 | D6:.5 C#6 Bb5 A5 G5 E5"""
HARM = """Dm | Dm | Gm | Gm | C7 | F | Em7b5 | A7 | Dm | Dm | Gm | Gm | Dm/A | Ebmaj7 | Em7b5 | A7 | Dm"""


def stueck() -> Song:
    s = Song("vorspann", BPM, 3, 17, ROOMS["saal"], loop=False, tail=2.2, breathe=0.0)
    H = s.harmony(0, HARM)
    B = lambda a, b: bars_of(H, 3, a, b)  # noqa: E731

    # 1–4 attic: music box and plucked strings; 5–8 kitchen: clarinet, crockery; 9–12 laboratory: violins, relays, horns;
    # 13–16 observatory: everything; 17: one chord, cut off by the hammer
    mb = s.track("spieluhr", ins.MusicBox(), "mix", -21.5, pan=0.10, send=0.34, near=0.5, human=0.003)
    mb.seq(0, THEMA.split("| G5:1.5")[0].rstrip(" |"), 0.66, oct=1)
    mb.seq(12, "A5:1.5 F5:.5 D5:1 | G5:1.5 Eb5:.5 Bb4:1, | E5:.5 F5 G5 A5 Bb5 C#6 | D6:.5 C#6 Bb5 A5 G5 E5", 0.5, oct=1)
    bs = s.track("bass", ins.PizzBass(), "mix", -21.5, send=0.10, near=0.2, human=0.004)
    for c in B(0, 16):
        n = low(c.bass, 29)
        bs.ev.append(Ev(c.beat, 1.3, n, 0.62 + 0.02 * (c.beat / 3), False))
        if c.beat >= 12:
            bs.ev.append(Ev(c.beat + 2, 0.7, n + 7 if (c.bass + 7) % 12 in c.pcs else n + 12, 0.42, False))
    pz = s.track("pizz", ins.PizzSection(6), "mix", -23, send=0.26, human=0.005)
    comp(pz, B(0, 8), voicings(B(0, 8), 55, 72, 3), [(1, 0.5, 0.9), (2, 0.5, 0.75)], vel=0.52)
    arp(pz, B(8, 16), voicings(B(8, 16), 57, 76, 3), 0.5, [0, 1, 2, 1, 2, 1], vel=0.55, accent=2)
    kl = s.track("klarinette", ins.Wind("klarinette"), "mix", -20.5, pan=0.16, send=0.28, human=0.006)
    kl.seq(4, THEMA.split("Bb5:2 A5:1, |")[1].strip(), 0.72)
    fg = s.track("akkordeon", ins.Reeds(tremolo=9, ranks=2, dark=0.45), "mix", -25, pan=-0.3, send=0.26, human=0.008)
    comp(fg, B(4, 12), voicings(B(4, 12), 53, 69, 3), [(1, 0.45, 0.9), (2, 0.45, 0.7)], vel=0.5)
    vl = s.track("geige", ins.Wind("geige"), "mix", -21, pan=-0.18, send=0.32, human=0.007)
    vl.seq(8, THEMA2, 0.80)
    vl2 = s.track("violinen", ins.StringSection(12, mute=0.15, attack=0.03, rel=0.10), "mix", -22, send=0.36, human=0.006)
    vl2.seq(12, "A5:1.5 F5:.5 D5:1 | G5:1.5 Eb5:.5 Bb4:1, | E5:.5 F5 G5 A5 Bb5 C#6 | D6:.5 C#6 Bb5 A5 G5 E5", 0.8)
    st = s.track("streicher", ins.StringSection(10, mute=0.35, attack=0.05, rel=0.12), "mix", -24.5, send=0.4, human=0.008)
    arp(st, B(8, 16), voicings(B(8, 16), 62, 80, 3), 0.5, [0, 2, 1, 2, 1, 2], vel=0.55, dur=0.42, accent=6)
    st.dynamics([(8, 0.6), (12, 0.85), (16, 1.15)])
    tief = s.track("celli", ins.StringSection(8, mute=0.7, attack=0.10, rel=0.2, spread=0.5), "mix", -23, send=0.35, human=0.010)
    for c in B(8, 16):
        n = low(c.bass, 38)
        tief.ev += [Ev(c.beat, 2.7, n, 0.6 + 0.02 * (c.beat / 3 - 8), False), Ev(c.beat, 2.7, n - 12, 0.5, False)]
    hn = s.track("horn", ins.Brass(0.25), "mix", -21.5, pan=0.22, send=0.45, near=0.25, human=0.008)
    hn.seq(8, "D4:3 | F4 | G4 | Bb4 | A4 | G4 | Bb4:2 G4:1 | A4:1 C#5 E5", 0.66)
    hn.dynamics([(8, 0.75), (12, 1.0), (16, 1.2)])
    pos = s.track("posaunen", ins.Brass(0.6), "mix", -23.5, pan=-0.2, send=0.4, human=0.008)
    pos.seq(12, "A2:3 | Eb3 | E3:2 G3:1 | A3:1 A2:2", 0.8)
    gl = s.track("glockenspiel", ins.Bars("glocken", hard=0.5), "mix", -27, pan=-0.35, send=0.4, human=0.004)
    arp(gl, B(12, 16), voicings(B(12, 16), 76, 95, 3), 0.5, [None, 0, 1, 2, 1, 0], vel=0.5)
    gl.seq(8, "A5:1 -:2 | F6:1 -:2 | G5:1 -:2 | Bb6:1 -:2", 0.5)
    xy = s.track("marimba", ins.Bars("marimba", hard=0.45), "mix", -25, pan=0.34, send=0.22, human=0.005)
    arp(xy, B(4, 12), voicings(B(4, 12), 60, 77, 3), 0.5, [0, 1, 2, 0, 2, 1], vel=0.5, accent=3)

    k = s.track("schlagwerk", ins.Kit(), "mix", -25.5, send=0.18, human=0.004)
    k.grid(0, 4, {"tick": "x.....", "tack": "..o.o."}, vel=0.55)
    k.grid(2, 2, {"holzblock": "..o.o.", "zahnrad": "x....."}, vel=0.45)
    k.grid(4, 4, {"besenschlag": "..x.x.", "besen": "x.....", "loeffel": "x..o.o", "tasse1": "....x.", "tasse2": "..o...", "topf": "x....."}, dur=0.8, vel=0.55)
    k.grid(8, 4, {"bass": "x.....", "relais": "..x.xo", "relais2": "x..o..", "hihat": "..x.x."}, vel=0.6)
    k.grid(12, 4, {"bass": "x.....", "tamb": "x.ooo.", "zahnrad": "x.....", "relais": "..x.x."}, vel=0.7)
    pk = s.track("pauke", ins.Kit(), "mix", -23, send=0.35, human=0.004)
    pk.grid(8, 4, {"pauke": "x....."}, vel=0.5)
    pk.grid(12, 3, {"pauke": "x...o."}, vel=0.75)
    for i in range(12):                                                      # roll into the blow of the hammer
        pk.hit(45 + i * 0.25, "pauke", 0.3, 0.30 + 0.05 * i)
    bk = s.track("becken", ins.Kit(), "mix", -25, send=0.4, human=0.004)
    bk.hit(12, "triangel", 1, 0.5)
    bk.hit(24, "becken", 1.6, 0.45)
    bk.hit(36, "becken", 2.6, 0.85)
    return s


def scheu() -> Song:
    """Three moments of a felt piano and a music box: under the farewell, and the turn without its last note at the end."""
    s = Song("vorspann_scheu", 76, 3, 5, ROOMS["werkstatt"], loop=False, tail=3.0, breathe=0.0)
    pn = s.track("klavier", ins.FeltPiano(bright=0.8), "mix", -22, pan=-0.05, send=0.45, human=0.012, strum=0.010)
    pn.seq(0, "[D3 A3]:1.5 A4:.5 Bb4 A4 | G#4:.75 A4:2.25", 0.36)
    return s


def frage() -> Song:
    """A Bb A G# A – and no D."""
    s = Song("vorspann_frage", 88, 3, 3, ROOMS["sternwarte"], loop=False, tail=3.5, breathe=0.0)
    mb = s.track("spieluhr", ins.MusicBox(), "mix", -22, send=0.55, near=0.4, human=0.004)
    mb.seq(0, "A5:.5 Bb5 A5 G#5 A5:1 | -:3 | -:3", 0.5)
    ce = s.track("celesta", ins.Bars("celesta", hard=0.3), "mix", -29, pan=0.2, send=0.6, human=0.006)
    ce.seq(0, "A4:.5 Bb4 A4 G#4 A4:1 | -:3 | -:3", 0.4)
    return s


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with make_pool() as pool:
        for name, f, lufs in (("musik", stueck, -15.5), ("scheu", scheu, -24), ("frage", frage, -23)):
            if len(sys.argv) > 1 and name not in sys.argv[1:]:
                continue
            song = f()
            y = sum(mix(song, render_tracks(song, pool), pool, lufs).values())
            write_wav(OUT / f"{name}.wav", y)
            print(OUT / f"{name}.wav", round(len(y) / SR, 2), "s", round(loudness(y), 1), "LUFS")
