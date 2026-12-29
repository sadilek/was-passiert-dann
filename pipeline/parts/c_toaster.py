"""Toaster: chrome shell between bakelite end caps, streamlined like around 1950. Four slices, glowing wires in the slots."""
from c_kit import *


def section(w, y0, y1, r_top, r_bot, bulge=0.0, n=8):
    """Closed (z, y) outline."""
    return fillet([(-w, y0, r_bot), (w, y0, r_bot), (w + bulge, (y0 + y1) * 0.42, 0.2), (w, y1, r_top), (-w, y1, r_top), (-w - bulge, (y0 + y1) * 0.42, 0.2)], n, True)


def along_x(stations):
    return loft([[(x, y, z) for z, y in sec] for x, sec in stations], 0)


@cached
def crumb():
    s = Sh("krume")
    P = s.P
    big, mid = s.noise(0.05, 4, 0.55, seed=2), s.noise(0.012, 4, 0.6, seed=3)
    pore = s.cells(0.0042, seed=1)[0]
    pore2 = s.cells(0.0019, seed=4)[0]
    holes = s.max(s.ramp(pore, 0.36, 0.16), s.mul(s.ramp(pore2, 0.30, 0.12), 0.6))
    e = s.ramp(s.edge(0.012), 0.05, 0.45)
    t = s.ramp(s.add(s.add(big, s.mul(s.sub(mid, 0.5), 0.6)), s.mul(e, 0.45)), 0.30, 0.85)
    col = s.mix((0.62, 0.34, 0.12), (0.26, 0.095, 0.028), t)
    col = s.mix(col, (0.095, 0.032, 0.012), s.mul(s.ramp(t, 0.75, 1.0), 0.6))
    col = s.mix(col, tuple(x * 0.5 for x in (0.30, 0.13, 0.045)), s.mul(holes, 0.55))
    h = s.sub(s.mul(s.noise(0.003, 3, seed=6), 0.25), holes)
    return s.out(col, s.add(0.78, s.mul(mid, 0.1)), 0.0, s.bump(h, 0.0007))


@cached
def crust():
    s = Sh("kruste")
    n = s.noise(0.02, 4, 0.6)
    col = s.mix((0.085, 0.026, 0.009), (0.23, 0.083, 0.026), s.ramp(n, 0.3, 0.7))
    return s.out(col, s.add(0.62, s.mul(s.noise(0.006, 3), 0.2)), 0.0, s.bump(s.noise(0.004, 4, 0.65), 0.0004))


def bread(at):
    """One slice standing in the x-y plane, top edge at y = 0."""
    w, h = 0.0555, 0.108
    o = fillet([(-w + 0.004, -h, 0.008), (w - 0.004, -h, 0.008), (w - 0.005, -0.040, 0.02), (w, -0.026, 0.012), (w - 0.002, -0.004, 0.016), (0.030, 0.0002, 0.03), (0, -0.0012, 0.05), (-0.030, 0.0002, 0.03), (-w + 0.002, -0.004, 0.016), (-w, -0.026, 0.012), (-w + 0.005, -0.040, 0.02)], 6, True)
    c = np.array([0, -h / 2])
    inner = [tuple(c + (np.array(q) - c) * 0.955) for q in o]
    a = place(plate(o, 0.0205, plane="xy", bevel=0.0040, res=3), at)
    b = place(plate(inner, 0.0222, plane="xy", bevel=0.0012, res=2), at)
    wob = lambda x, y, z: (x + 0.0006 * math.sin(y * 210 + at[0] * 90), y + 0.0005 * math.sin(x * 170 + at[2] * 300) * (y > at[1] - 0.09), z + 0.0004 * math.sin(x * 140 + y * 120))
    return warp(a, wob), warp(b, wob)


def build():
    p = Part("toaster", 2048, 1024)
    p.cull = True
    # base and end caps in one material
    p.add(loft([at_y(rrect(a, b, 0.012, 6), y) for y, a, b in ((0.0030, 0.272, 0.152), (0.0045, 0.277, 0.157), (0.0130, 0.280, 0.160), (0.0185, 0.279, 0.159), (0.0205, 0.275, 0.155), (0.0205, 0.250, 0.150))]), bakelite(), sharp=30)
    feet(p, [(x, z) for x in (-0.115, 0.115) for z in (-0.06, 0.06)], 0.010, 0.004)
    sec = lambda d, top=0.0: section(0.0772 - d, 0.0195, 0.1985 - d - top, 0.024, 0.003, 0.0030)
    for s in (-1, 1):
        st = [(s * 0.1130, sec(0)), (s * 0.1290, sec(0)), (s * 0.1335, sec(0.0008)), (s * 0.1372, sec(0.0036)), (s * 0.1392, sec(0.0080)), (s * 0.1398, sec(0.0130))]
        p.add(along_x(st if s > 0 else st[::-1]), bakelite(), sharp=32)
        # grip: three ribs and a shadow gap
        for k in range(3):
            y = 0.128 + k * 0.0105
            p.add(place(lathe([(0, -0.045), (0.0036, -0.045, 0.0030), (0.0042, 0, 0.05), (0.0036, 0.045, 0.0030), (0, 0.045)], (0, 0, 0), (0, 0, 1), 14, 4), (s * 0.1382, y, 0)), bakelite())
    # chrome shell with the two slots
    shell = along_x([(-0.1160, sec(-0.0002)), (0.1160, sec(-0.0002))])
    tools = [box((0.2290, 0.300, 0.0300), (0, 0.0700 + 0.150, s * 0.0230), 0) for s in (-1, 1)]
    shell = cut(shell, *tools)
    p.add(shell, chrome(), None, 1.0, 32)
    for s in (-1, 1):                                               # rolled lips
        lip = [(x, 0.1987, z + s * 0.0230) for x, z in rrect(0.2300, 0.0310, 0.0022, 5)]
        p.add(tube(lip, 0.0012, 8, closed=True), chrome(), None, 0.8, 70)
    for x in (-0.1165, 0.1165):                                     # beads that cover the joints
        c = section(0.0777, 0.0200, 0.1992, 0.0244, 0.003, 0.0030, 6)
        p.add(tube([(x, y, z) for z, y in c], 0.0016, 8, closed=True), chrome(), None, 0.6)
    # speed lines, embossed
    for s in (-1, 1):
        for k in range(5):
            y, w = 0.1610 - k * 0.0085, 0.196 - k * 0.0160
            p.add(place(tube(spline([(-w / 2, 0, 0), (-w / 2 + 0.003, 0, 0.0014), (0, 0, 0.0016), (w / 2 - 0.003, 0, 0.0014), (w / 2, 0, 0)], 16), 0.0021, 8), (0, y, s * 0.0786)), chrome(), None, 0.8)
    # slot interior: mica boards, wires, guides
    glut = raw("glut", (0.10, 0.055, 0.04), 0.55, metallic=0.6)
    for s in (-1, 1):
        z0 = s * 0.0230
        p.add(box((0.2290, 0.0030, 0.0300), (0, 0.0700, z0), 0), blued(), None, 0.3)
        for t in (-1, 1):
            z = z0 + t * 0.0147
            p.add(box((0.2280, 0.1240, 0.0008), (0, 0.1310, z), 0), paint("glimmer", (0.24, 0.17, 0.10), 0.35), None, 0.5)
            pts = []
            for k in range(23):
                x = -0.108 + k * 0.216 / 22
                ys = (0.080, 0.1885) if k % 2 == 0 else (0.1885, 0.080)
                pts += [(x, ys[0], z - t * 0.0011), (x, ys[1], z - t * 0.0011)]
            p.add(tube(pts, 0.00062, 4), glut, sharp=80)
        for x in (-0.1145, 0.1145):
            p.add(box((0.0010, 0.1240, 0.0300), (x, 0.1310, z0), 0), blued(), None, 0.3)
    # front: louvres with the glow behind, dial, lamp, emblem
    p.add(box((0.0900, 0.0380, 0.0004), (-0.0480, 0.0550, 0.0797), 0), glut)
    lou = plate(rrect(0.1000, 0.0470, 0.006, 5), 0.0024, (-0.0480, 0.0550, 0.0803), "xy", 0.0008, [rrect(0.0860 - abs(k) * 0.004, 0.0034, 0.0016, 4, 0, k * 0.0080) for k in (-2, -1, 0, 1, 2)])
    p.add(lou, chrome(), None, 1.2, 32)
    for k in (-2, -1, 0, 1, 2):
        p.add(box((0.0860 - abs(k) * 0.004, 0.0012, 0.0030), (-0.0480, 0.0550 + k * 0.0080 + 0.0022, 0.0812), 0.0005, 1), chrome(), None, 0.8)
    D = (0.0640, 0.0550, 0.0795)
    p.add(lathe([(0, 0), (0.0245, 0), (0.0245, 0.0022, 0.0010), (0.0222, 0.0030, 0.0008), (0.0215, 0.0020), (0, 0.0020)], D, (0, 0, 1), 56), chrome(), sharp=28)
    p.add(lathe([(0, 0), (0.0214, 0), (0.0214, 0.0003), (0, 0.0005)], (D[0], D[1], D[2] + 0.0020), (0, 0, 1), 48), cream(chips=0), None, 1.5)
    ink = paint("farbe_dunkel", (0.028, 0.02, 0.016), 0.4)
    z = D[2] + 0.0026
    for ang in (90, 35):                                            # up / forward arrows
        a = math.radians(ang)
        d, q = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
        t0, t1, t2 = d * 0.0120, d * 0.0160, d * 0.0200
        o = [tuple(D[:2] + v) for v in (t0 - q * 0.0009, t1 - q * 0.0009, t1 - q * 0.0028, t2, t1 + q * 0.0028, t1 + q * 0.0009, t0 + q * 0.0009)]
        p.add(plate(o, 0.0003, (0, 0, z), "xy", 0.00005), red(chips=0), None, 1.5)
    p.add(text("WURF", 0.0056, (D[0], D[1] - 0.0145, z), "xy", 0.0002), ink, None, 1.5)
    jewel(p, (0.0640, 0.0930, 0.0793), (0, 0, 1), 0.0052)
    p.add(text("Sonntag", 0.0165, (-0.0480, 0.0980, 0.0800), "xy", 0.0016, 0.0003), red(chips=0), None, 1.2)
    socket(p, (0.0800, 0.0120, -0.0790), (0, 0, -1), 0.0055)
    # slot for the lever
    p.add(box((0.0010, 0.1020, 0.0060), (0.1396, 0.1000, 0.0520), 0.0002, 1), blued())

    W = "waehler"
    p.add(lathe([(0, 0), (0.0088, 0, 0.0006), (0.0080, 0.0060, 0.0014), (0, 0.0066)], (D[0], D[1], D[2] + 0.0024), (0, 0, 1), 28), bakelite(), W)
    p.add(plate(fillet([(-0.0016, -0.0080, 0.001), (0.0016, -0.0080, 0.001), (0.0011, 0.0108, 0.0008), (-0.0011, 0.0108, 0.0008)], 3, True), 0.0030, (D[0], D[1], D[2] + 0.0080), "xy", 0.0007), brass_bright(), W)
    p.pivot(W, D)

    H = "hebel"
    p.add(box((0.0080, 0.0035, 0.0035), (0.1420, 0.0600, 0.0520), 0.0006), steel(), H)
    p.add(loft([[(x, 0.0600 + a, 0.0520 + b) for a, b in rrect(h, w, min(h, w) * 0.42, 5)] for x, h, w in ((0.1430, 0.0080, 0.0230), (0.1440, 0.0108, 0.0262), (0.1480, 0.0122, 0.0278), (0.1520, 0.0108, 0.0262), (0.1532, 0.0080, 0.0230))], 2), bakelite(), H, sharp=40)
    p.pivot(H, (0.1396, 0.0600, 0.0520))

    B = "toast"
    for sz in (-1, 1):
        for sx in (-1, 1):
            a, b = bread((sx * 0.0580, 0.2000, sz * 0.0230))
            p.add(a, crust(), B, 0.8)
            p.add(b, crumb(), B, 0.8)
    p.apart = (B,)
    p.finish()


def pose(o):
    if "glut" in bpy.data.materials:
        b = bpy.data.materials["glut"].node_tree.nodes["Principled BSDF"]
        b.inputs["Emission Color"].default_value = (1, 0.16, 0.02, 1)
        b.inputs["Emission Strength"].default_value = 9
    o["toast"].location.z += 0.0375


if __name__ == "__main__":
    main(build, "toaster", views=((28, 62), (60, 48)), glow=1.5, pose=pose)
