"""Druckplatte: flat brass tread with an enamelled plate. A glass inlay in the channel colour frames the plate."""
from c_kit import *


def weight(kg):
    """Classic weight silhouette above its number."""
    body = fillet([(-0.0125, -0.0125, 0.0015), (0.0125, -0.0125, 0.0015), (0.0100, 0.0045, 0.002), (0.0045, 0.0062, 0.002), (0.0030, 0.0085, 0.0008), (-0.0030, 0.0085, 0.0008), (-0.0045, 0.0062, 0.002), (-0.0100, 0.0045, 0.002)], 4, True)
    k = {"0,2": 0.62, "1": 0.82, "3": 1.0}[kg]
    y, z0 = 0.00625, 0.0040                                         # base line of the weight
    ink = paint("farbe_dunkel", (0.028, 0.02, 0.016), 0.4)
    return [(plate([(a * k, (b + 0.0125) * k - z0) for a, b in body], 0.0005, (0, y, 0), "xz", 0.0001), ink),
            (plate(circle(0.0058 * k, 28, 0, 0.0243 * k - z0), 0.0005, (0, y, 0), "xz", 0.0001, holes=[circle(0.0034 * k, 20, 0, 0.0243 * k - z0)]), ink),
            (text(kg + " kg", 0.0150, (0, y, 0.0165), "xz", 0.0005, weight=0.00025), ink)]


def build():
    p = Part("druckplatte", 1536, 1024)
    # sloped frame, one hollow piece
    o, i = 0.15, 0.106
    frame = loft([at_y(rrect(o - 0.002, o - 0.002, 0.005, 5), 0.0), at_y(rrect(o, o, 0.006, 5), 0.0006), at_y(rrect(o - 0.002, o - 0.002, 0.005, 5), 0.0013),
                  at_y(rrect(i + 0.003, i + 0.003, 0.0032, 5), 0.0058), at_y(rrect(i, i, 0.002, 5), 0.0060), at_y(rrect(i - 0.0015, i - 0.0015, 0.002, 5), 0.0055), at_y(rrect(i - 0.0015, i - 0.0015, 0.002, 5), 0.0009)], caps=False)
    p.add(frame, brass(), sharp=25)
    p.add(box((0.146, 0.0008, 0.146), (0, 0.0006, 0), 0), blued())
    # tread ribs on the slopes: three per side, following the gradient
    for k in range(4):
        for n, w in ((0, 0.092), (1, 0.102), (2, 0.112)):
            r = 0.0562 + n * 0.0052
            y = 0.006 - (r - 0.053) * (0.0046 / 0.0205)
            rib = box((0.0016, 0.0009, w), (0, 0, 0), 0.0004, 2, 2)
            p.add(place(place(place(rib, rot=("z", -12.5)), (r, y, 0)), rot=("y", 90 * k)), brass_bright())
        c = 0.0625
        p.add(place(place(aim(screw((0, 0, 0), r=0.0034, h=0.0009), (0, 0, 0), (0.13, 1, 0.13)), (c, 0.0036, c)), rot=("y", 90 * k)), steel())
    # inlay that lights up
    a, b = 0.1035, 0.0995
    p.add(plate(rrect(a, a, 0.0022, 5), 0.004, (0, 0.0038, 0), "xz", 0.0004, holes=[rrect(b, b, 0.0018, 5)]), kanal_glas())
    p.add(box((0.0160, 0.0050, 0.0080), (0, 0.0028, -0.0745), 0.0012, 3), brass())
    p.add(cyl(0.0021, 0.0050, (0, 0.0028, -0.0780), (0, 0, -1), 0.0006, 16), kanal())

    P = "platte"
    w = 0.0985
    p.add(plate(rrect(w, w, 0.003, 6), 0.0036, (0, 0.0042, 0), "xz", 0.0009, res=3), cream(chips=1.8, edge_d=0.003), P, 1.3)
    p.add(plate(circle(0.0385, 72), 0.0006, (0, 0.0060, 0), "xz", 0.00015, holes=[circle(0.0325, 64)]), red(chips=0, orange=0.0), P, 1.3)
    p.add(plate(rrect(0.090, 0.090, 0.002, 4), 0.0005, (0, 0.0060, 0), "xz", 0.0001, holes=[rrect(0.0885, 0.0885, 0.0014, 4)]), red(chips=0, orange=0.0), P)
    for x in (-1, 1):
        for z in (-1, 1):
            p.add(rivet((x * 0.0405, 0.0060, z * 0.0405), r=0.0024, h=0.0008), brass(), P)
    p.pivot(P, (0, 0, 0))
    for node, kg in (("g02", "0,2"), ("g1", "1"), ("g3", "3")):
        for o, m in weight(kg):
            p.add(o, m, node, 1.6)
        p.pivot(node, (0, 0, 0), P)
    p.apart = ("g02", "g1", "g3")
    p.finish()


def pose(o):
    for n in ("g02", "g3"):
        o[n].hide_render = True


if __name__ == "__main__":
    main(build, "druckplatte", views=((-30, 50), (30, 72)), glow=1.5, pose=pose)
