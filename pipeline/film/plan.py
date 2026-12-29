"""The cut of the film `mix`: order and length of the shots. Every length is a whole number of pictures at 24 per second.

From the attic on a bar of the music lasts 0.875 s (21 pictures) and every cut falls on a downbeat.
"""
FPS = 24
SCHNITT = [("e1", 84), ("e2", 72), ("e3", 72), ("e4", 84), ("e5", 84), ("e6", 84), ("e7", 204)]
TAKT = 0.875
SCHLAG = 3.5  # second of e7 at which the hammer strikes (src/film/einstellungen.ts)


def anfang(name: str) -> float:
    """Second of the film at which a shot begins."""
    n = 0
    for k, d in SCHNITT:
        if k == name:
            return n / FPS
        n += d
    raise KeyError(name)


DAUER = sum(d for _, d in SCHNITT) / FPS
