"""Fuse cord, straight and curved. Run: pipeline/.venv/bin/python pipeline/parts/d_schnur.py [--preview]"""
import math
import sys

from d_lib import Part, V, cord


def wave(s, length, seed):
    """Small sideways and upward deviation in metres; zero with zero slope at both ends, so that cords meet cleanly."""
    e = math.sin(math.pi * s / length) ** 1.5
    side = 0.0012 * math.sin(s * 47 + seed) + 0.0006 * math.sin(s * 101 + seed * 2.3)
    return e * side, e * 0.0009 * (1 + math.sin(s * 73 + seed * 1.7))


R = 0.0035

p = Part("zuendschnur")
pts = []
for i in range(76):
    s = 0.3 * i / 75
    y, z = wave(s, 0.3, 0.7)
    pts.append(V((s - 0.15, y, R + 0.0002 + z)))
cord("schnur", pts, R, wrap=(0.011, 0.011))
p.finish()

for richtung, sgn in (("links", 1), ("rechts", -1)):   # Blender's +Y is the game's -Z
    p = Part(f"zuendschnurkurve_{richtung}")
    L = math.pi / 2 * 0.15
    pts = []
    for i in range(61):
        s = L * i / 60
        a = s / 0.15
        o, z = wave(s, L, 2.1)
        pts.append(V((-0.15 + (0.15 - o) * math.sin(a), sgn * (0.15 - (0.15 - o) * math.cos(a)), R + 0.0002 + z)))
    cord("schnur", pts, R, wrap=(0.011, 0.011))
    p.finish()
