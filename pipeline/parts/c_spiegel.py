"""Spiegel: bevelled glass on a walnut board, held by brass claws, on a foot with a degree scale. Mirror faces +X at x = 0."""
from c_kit import *


def build():
    p = Part("spiegel", 1024)
    y0, y1, w = 0.04, 0.15, 0.075
    # board with a gently arched top
    o = fillet([(-0.0800, 0.0120, 0.003), (0.0800, 0.0120, 0.003), (0.0800, 0.1500, 0.006), (0.0460, 0.1575, 0.05), (0, 0.1600, 0.10), (-0.0460, 0.1575, 0.05), (-0.0800, 0.1500, 0.006)], 6, True)
    p.add(plate(o, 0.0135, (-0.01325, 0, 0), "zy", 0.0025, grain=2, res=4), wood())
    # brass tray behind the glass
    p.add(plate(rrect(2 * w + 0.0040, y1 - y0 + 0.0040, 0.003, 4, 0, (y0 + y1) / 2), 0.0016, (-0.0058, 0, 0), "zy", 0.0005), brass(), None, 0.5)
    # the glass: a flat field and a ground facet, 5 mm wide
    sp = raw("spiegel", (0.94, 0.95, 0.955), 0.015, metallic=1.0)
    f, d = 0.0058, 0.0011
    cy = (y0 + y1) / 2
    inner = [(0, cy + b, a) for a, b in rrect(2 * (w - f), y1 - y0 - 2 * f, 0.0004, 1)]
    outer = [(-d, cy + b, a) for a, b in rrect(2 * w, y1 - y0, 0.0012, 1)]
    back = [(-d - 0.0032, cy + b, a) for a, b in rrect(2 * w, y1 - y0, 0.0012, 1)]
    g = loft([back, outer, inner])
    p.add(g, sp, sharp=3)
    # claws
    for a, b, rot in ((-0.046, y1, 0), (0.046, y1, 0), (-0.046, y0, 180), (0.046, y0, 180), (-w, cy, 90), (w, cy, -90)):
        c = fillet([(-0.0050, 0.0030, 0.001), (-0.0050, -0.0020, 0.002), (-0.0028, -0.0056, 0.002), (0.0028, -0.0056, 0.002), (0.0050, -0.0020, 0.002), (0.0050, 0.0030, 0.001)], 4, True)
        q = place(plate(c, 0.0014, (0.0006, 0, 0), "zy", 0.0005), rot=("x", rot))
        p.add(place(q, (0, b, a)), brass_bright(), None, 1.2)
        q = place(box((0.0080, 0.0014, 0.0100), (-0.0032, 0.0025, 0), 0.0004), rot=("x", rot))
        p.add(place(q, (0, b, a)), brass_bright())
    # foot with scale
    p.add(loft([at_y(rrect(a, b, r, 6), y) for y, a, b, r in ((0.0022, 0.0670, 0.0870, 0.008), (0.0035, 0.0700, 0.0900, 0.009), (0.0075, 0.0700, 0.0900, 0.009), (0.0098, 0.0655, 0.0855, 0.007))]), black(chips=1.5), sharp=35)
    feet(p, [(x, z) for x in (-0.024, 0.024) for z in (-0.034, 0.034)], 0.007, 0.0028)
    p.add(lathe([(0, 0.0094), (0.0315, 0.0094), (0.0315, 0.0108, 0.0005), (0, 0.0108)], seg=72), brass_bright(), None, 1.3)
    ink = paint("gravur", (0.02, 0.012, 0.008))
    for k in range(48):
        big, mid = k % 6 == 0, k % 3 == 0
        ln = 0.0058 if big else 0.0040 if mid else 0.0025
        p.add(place(box((ln, 0.0002, 0.0007 if big else 0.0004), (0.0305 - ln / 2, 0.0109, 0), 0), rot=("y", 7.5 * k)), ink, None, 1.3)
    # clamp that carries the board
    p.add(box((0.0240, 0.0140, 0.0520), (-0.0130, 0.0172, 0), 0.0022, 3), brass())
    for z in (-0.017, 0.017):
        p.add(screw((-0.0005, 0.0180, z), (1, 0, 0), 0.0036), steel())
    p.add(plate(rrect(0.0190, 0.0070, 0.0012, 3), 0.0008, (-0.0006, 0.0180, 0), "zy", 0.0002), blued(), None, 1.3)
    p.add(text("45°", 0.0056, (0, 0.0181, 0), "zy", 0.0004), brass_bright(), None, 1.5)
    # back: wing screws and braces
    for z in (-0.044, 0.044):
        br = plate(fillet([(-0.0200, 0.0095, 0.001), (-0.0330, 0.0095, 0.002), (-0.0215, 0.0620, 0.012), (-0.0195, 0.0900, 0.002), (-0.0185, 0.0900, 0.001)][::-1], 6, True), 0.0040, (0, 0, z), "xy", 0.0010)
        p.add(br, brass())
        p.add(rivet((-0.0200, 0.1000, z), (-1, 0, 0), 0.0036, 0.0018), brass())
    p.add(lathe([(0, 0), (0.0110, 0), (0.0110, 0.0014, 0.0005), (0.0040, 0.0020), (0.0040, 0.0062, 0.001), (0, 0.0066)], (-0.0198, 0.0950, 0), (-1, 0, 0), 32), brass_bright())
    wing = fillet([(0, -0.0020, 0.001), (0, 0.0020, 0.001), (0.0040, 0.0120, 0.004), (0.0085, 0.0125, 0.004), (0.0075, 0.0030, 0.003), (0.0055, 0, 0.002), (0.0075, -0.0030, 0.003), (0.0085, -0.0125, 0.004), (0.0040, -0.0120, 0.004)], 5, True)
    p.add(place(plate([(-a, b) for a, b in wing][::-1], 0.0018, plane="xy", bevel=0.0006), (-0.0245, 0.0950, 0), ("x", 30)), brass_bright())
    p.finish()


if __name__ == "__main__":
    main(build, "spiegel", views=((50, 70), (-50, 66)))
