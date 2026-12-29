"""Toy balloon (node `ballon`, origin in its centre) and the little brass weight (node `gewicht`). The string is made in
src/render/views/ballon.ts. Run: pipeline/.venv/bin/python pipeline/parts/d_ballon.py [--preview]"""
import math
import sys

import d_lib as L
from d_lib import Mat, Part, V, brass, join, lathe, tube

p = Part("ballon", px=512)

# ---------------------------------------------------------------- envelope: a sphere that runs out into the neck
R = 0.11
prof = [(R * math.sin(t), R * math.cos(t)) for t in [math.pi / 2 * i / 26 for i in range(27)]]
for i in range(1, 27):
    u = math.pi / 2 * i / 27
    prof.append((max(R * math.cos(u) ** 1.22, 0.0052), -0.1045 * math.sin(u)))
prof += [(0.0045, -0.1065), (0.0041, -0.1078)]


def folds(r, z, a):
    """Stretch folds that radiate from the neck."""
    k = max(0.0, (-z - 0.062) / 0.045) ** 2
    w = 0.6 * math.sin(a * 11 + 0.7) + 0.4 * math.sin(a * 17 + 2.1 * math.sin(a * 2))
    return r * (1 + 0.055 * k * w), z


latex = Mat("latex")
latex.m["ready"] = True
latex.set(L.srgb("#C8372D"), 0.18, 0.0, Transmission_Weight=0.35, Coat_Weight=1.0, Coat_Roughness=0.05)
skin = lathe("ballon", prof, latex.m, segs=72, warp=folds, angle=180)

# knot: two crossed bulges, then the rolled lip hanging out of it
knot = lathe("knoten", [(0.0030, -0.1062), (0.0058, -0.1080), (0.0066, -0.1105), (0.0056, -0.1130), (0.0034, -0.1144)], latex.m, segs=28,
             warp=lambda r, z, a: (r * (1 + 0.16 * math.sin(2 * a + (z + 0.11) * 900)), z + 0.0007 * math.sin(a + 0.6)), angle=180)
lip = lathe("lippe", [(0.0030, -0.1138), (0.0040, -0.1160), (0.0066, -0.1190), (0.0083, -0.1206), (0.0091, -0.1203), (0.0093, -0.1193),
                      (0.0086, -0.1188), (0.0066, -0.1178), (0.0034, -0.1150)], latex.m, segs=36,
            warp=lambda r, z, a: (r * (1 + 0.10 * math.sin(3 * a + 1.1)), z + 0.0011 * math.sin(2 * a)), angle=180)
b = join("ballon", [skin, knot, lip])
b.location = (0, 0, 0.335)

# ---------------------------------------------------------------- brass weight with a ring for the string
me = brass("messing", polish=0.6)
w = lathe("gewicht", [(0, 0), (0.0195, 0, 0.0012), (0.0195, 0.0030, 0.0010), (0.0183, 0.0042, 0.0005), (0.0183, 0.0098, 0.0014), (0.0100, 0.0112, 0.0022),
                      (0.0058, 0.0130, 0.0018), (0.0052, 0.0143, 0.0008), (0.0068, 0.0153, 0.0012), (0.0040, 0.0172, 0.0015), (0, 0.0175)], me, segs=56)
ring = [V((0.0034 * math.cos(a), 0, 0.0192 + 0.0034 * math.sin(a))) for a in [2 * math.pi * i / 24 for i in range(25)]]
join("gewicht", [w, tube("oese", ring, 0.0008, me, sides=8, caps=False)])

p.finish()
