"""Kippschalter: knife switch on a walnut plinth. The enamelled strike plate throws two copper blades into brass jaws."""
from c_kit import *

PIV = (-0.015, 0.01, 0)
REST, THROWN = 17, -28


def lever(o):
    return place(o, PIV, ("z", REST))


def build():
    p = Part("schalter", 1024)
    # plinth and contact block
    p.add(box((0.086, 0.006, 0.07), (0.007, 0.0045, 0), 0.0018, 3), wood())
    feet(p, [(-0.028, -0.026), (-0.028, 0.026), (0.042, -0.026), (0.042, 0.026)], 0.005, 0.002)
    block = box((0.044, 0.023, 0.062), (0.0275, 0.0185, 0), 0.0025, 3)
    p.add(block, bakelite())
    for x in (0.0115, 0.0435):
        for z in (-0.025, 0.025):
            p.add(screw((x, 0.030, z), r=0.0032), brass())
    # jaws: two springy leaves per blade
    for z in (-0.016, 0.016):
        p.add(box((0.016, 0.002, 0.012), (0.031, 0.031, z), 0.0005), brass())
        for s in (-1, 1):
            leaf = spline([(s * 0.0044, 0.0008), (s * 0.0042, 0.004), (s * 0.0021, 0.010), (s * 0.0040, 0.0165)], 15)
            p.add(strip(leaf, 0.0009, 0.013, (0.031, 0.0312, z), "zy"), copper(), sharp=50)
        p.add(screw((0.0215, 0.0312, z), r=0.0022, h=0.001), brass())
    jewel(p, (0.0435, 0.0295, 0), r=0.0052)
    # hinge
    for z in (-0.027, 0.027):
        cheek = plate(fillet([(-0.009, -0.003), (0.009, -0.003), (0.009, 0.004, 0.003), (0.0045, 0.0115, 0.0045), (-0.0045, 0.0115, 0.0045), (-0.009, 0.004, 0.003)], 5, True),
                      0.0022, (PIV[0], 0.0068, z), "xy", 0.0005)
        p.add(cheek, brass())
    p.add(place(cyl(0.0024, 0.062, (0, -0.031, 0), bevel=0.0006, seg=16), PIV, ("x", 90)), steel())
    for z, d in ((-0.0285, -1), (0.0285, 1)):
        p.add(lathe([(0, 0), (0.0042, 0), (0.0042, 0.002, 0.0006), (0, 0.0024)], (PIV[0], PIV[1], z), (0, 0, d), 6, 2), brass(), sharp=20)
    # cable gland at the back
    socket(p, (0.036, 0.014, -0.031), (0, 0, -1), 0.0052)
    # name plate
    p.add(plate(rrect(0.030, 0.0085, 0.002), 0.001, (0.0275, 0.0185, 0.0312), "xy", 0.0003), brass_bright())
    p.add(text("EIN · AUS", 0.0052, (0.0275, 0.0186, 0.0319), "xy", 0.0002), paint("gravur", (0.02, 0.012, 0.008)))

    # ---- lever
    L = "hebel"
    face = plate(rrect(0.070, 0.088, 0.011, 8, 0, 0.060), 0.0085, (0, 0, 0), "zy", 0.0022, res=4)
    p.add(lever(face), cream(chips=2.0, edge_d=0.004), L, 1.4)
    p.add(lever(place(ring(0.0235, 0.0032, direction=(1, 0, 0), seg=64, sides=10, squash=1.0), (-0.0042, 0.060, 0), scale=(0.35, 1, 1))), red(chips=0.6), L, 1.4)
    p.add(lever(lathe([(0, -0.001), (0.0085, -0.001), (0.0085, 0.0004, 0.0003), (0.006, 0.0011, 0.0006), (0, 0.0013)], (-0.0042, 0.060, 0), (-1, 0, 0), 32)), red(chips=0.6), L)
    for y in (0.0235, 0.0965):
        for z in (-0.028, 0.028):
            p.add(lever(rivet((-0.0042, y, z), (-1, 0, 0), 0.0023, 0.0011)), brass(), L)
            p.add(lever(rivet((0.0042, y, z), (1, 0, 0), 0.0023, 0.0011)), brass(), L)
    for z in (-0.016, 0.016):
        # strap that carries the blade, from the axle up the back of the plate
        strap = plate(fillet([(-0.0045, -0.0045, 0.0045), (0.0045, -0.0045, 0.0045), (0.0045, 0.075, 0.003), (-0.0045, 0.075, 0.003)], 5, True), 0.0018, (0.0050, 0, z), "zy", 0.0004)
        p.add(lever(strap), brass(), L)
        p.add(lever(cyl(0.0045, 0.009, (0, 0, z - 0.0045), (0, 0, 1), 0.0006, 20)), brass(), L)
        # copper blade
        blade = plate(fillet([(0.004, 0.027, 0.001), (0.012, 0.029, 0.004), (0.0345, 0.0395, 0.004), (0.0325, 0.0505, 0.003), (0.017, 0.056, 0.010), (0.010, 0.069, 0.004), (0.004, 0.071, 0.001)], 6, True),
                      0.0026, (0, 0, z), "xy", 0.0006)
        p.add(lever(blade), copper(), L)
        for y in (0.034, 0.064):
            p.add(lever(rivet((0.0072, y, z + 0.0012), (0, 0, 1), 0.0016, 0.0008)), brass(), L)
    # turned handle bar
    bar = lathe([(0, -0.0335), (0.0052, -0.0335, 0.001), (0.0056, -0.030, 0.001), (0.0068, -0.027, 0.003), (0.0073, 0, 0.03), (0.0068, 0.027, 0.003), (0.0056, 0.030, 0.001),
                 (0.0052, 0.0335, 0.001), (0, 0.0335)], (0, 0.113, 0), (0, 0, 1), 32, 5, "axis")
    p.add(lever(bar), wood(size=0.22, tint=(0.55, 0.36, 0.27), rough=(0.25, 0.12)), L)
    for s in (-1, 1):
        p.add(lever(lathe([(0, 0), (0.0062, 0), (0.0062, 0.002, 0.0008), (0.003, 0.0042, 0.002), (0, 0.0044)], (0, 0.113, s * 0.0318), (0, 0, s), 24)), brass_bright(), L)
        p.add(lever(plate(fillet([(-0.003, 0.098), (0.003, 0.098), (0.0045, 0.110, 0.004), (0.003, 0.119, 0.003), (-0.003, 0.119, 0.003), (-0.0045, 0.110, 0.004)], 4, True), 0.0022, (0, 0, s * 0.020), "xy", 0.0005)), brass(), L)
    p.finish()


if __name__ == "__main__":
    main(build, "schalter", views=((-50, 62), (45, 60)), glow=2.0)
