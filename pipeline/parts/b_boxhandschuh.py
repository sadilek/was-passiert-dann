"""
Boxing glove in a box. Nodes: platte, handschuh (bodies); lenker (one bar of the lazy tongs) and stange (one cross rod) are
templates around their own middle: the view makes all bars from them and lays them between box and glove.
"""
from b_kit import *  # noqa: F403

Y = 0.067


def gold(s):
    f = stamp("handschuh", 900, 360, lambda d, im: [d.text((im.width / 2, im.height * 0.36), "ZWIRBEL", font=font(im.height * 0.50), fill=255, anchor="mm"),
                                                    d.text((im.width / 2, im.height * 0.76), "★ 10 UNZEN ★".replace("★", "·"), font=font(im.height * 0.26), fill=255, anchor="mm")])
    x, y, z = s.xyz(s.P)
    top = s.ramp(z, Y + 0.020, Y + 0.030)
    return s.mul(project(s, f, (0.0500, Y + 0.045, -0.0010), (1, 0, 0), (0, 0, -1), (0.054, 0.0216)), top)


def glove(p):
    n = "handschuh"
    red_ = leather("leder_rot", (0.335, 0.020, 0.013), rough=0.33, gilt=gold)
    c = lambda x, y, z: (x, Y + y, z)
    mitt = [egg(c(0.0500, 0.004, -0.0085), (0.0450, 0.0425, 0.0385), 2.5), egg(c(0.0600, -0.0170, -0.0085), (0.0350, 0.0295, 0.0370), 2.5),
            egg(c(0.0230, 0.0, -0.0040), (0.0270, 0.0330, 0.0330), 2.2)]
    thumb = [egg(c(0.0480, 0.0060, 0.0335), (0.0270, 0.0135, 0.0130), 2.1, rot=("z", 10)), egg(c(0.0260, 0.0000, 0.0270), (0.0190, 0.0155, 0.0140), 2.0, rot=("z", 14))]
    cuff = [lathe([(0, -0.0100), (0.0318, -0.0100), (0.0330, -0.0080, 0.001), (0.0305, 0.0160, 0.01), (0, 0.0160)], c(0, 0, -0.001), (1, 0, 0), 48)]
    skin = melt(mitt + thumb + cuff, 0.0012, 9, 7600, 1.35)
    # flat face, and nothing sticks out of the collider
    co = np.empty(len(skin.data.vertices) * 3)
    skin.data.vertices.foreach_get("co", co)
    v = co.reshape(-1, 3)
    v[:, 0] = np.minimum(v[:, 0], 0.0948)
    v[:, 1] = np.clip(v[:, 1], Y - 0.0468, Y + 0.0468)
    v[:, 2] = np.clip(v[:, 2], -0.0468, 0.0468)
    skin.data.vertices.foreach_set("co", v.ravel())
    p.add(skin, red_, n, 70)
    # piped seams: around the mitt, around the thumb
    piping = leather("leder_creme", (0.62, 0.50, 0.33), rough=0.5, dark=(0.12, 0.07, 0.035))
    ang = np.linspace(-0.62 * math.pi, 0.62 * math.pi, 60)
    seam = [c(0.036 + 0.075 * math.cos(a), 0.0040 + 0.080 * math.sin(a), -0.0205) for a in ang]
    q, _ = on_skin(skin, seam, 0.0002)
    p.add(tube(spline(q[::3], 3), 0.00115, 8), piping, n, 60)
    seam = [c(0.0400 + 0.040 * math.cos(a), 0.0030 + 0.030 * math.sin(a), 0.0220) for a in np.linspace(-0.80 * math.pi, 0.80 * math.pi, 40)]
    q, nor = on_skin(skin, seam, 0.0002)
    p.add(tube(spline(q[::2], 3), 0.00100, 8), piping, n, 60)
    # stitches next to the big seam
    thread = cream(chips=0)
    for off in (-0.0038, 0.0038):
        q, _ = on_skin(skin, [c(0.036 + 0.075 * math.cos(a), 0.0040 + 0.080 * math.sin(a), -0.0205 + off) for a in np.linspace(-0.58 * math.pi, 0.58 * math.pi, 105)], 0.0001)
        for i in range(0, len(q) - 2, 3):
            if min(math.dist(q[i], q[i + 1]), math.dist(q[i + 1], q[i + 2])) < 0.0004:
                continue        # neighbours that landed on the same spot
            p.add(tube(q[i:i + 3], 0.00034, 4), thread, n)
    # cuff: hem, lacing on top
    for x, r in ((-0.0092, 0.0334), (0.0118, 0.0326)):
        q, _ = on_skin(skin, [c(x, r * math.cos(a), r * math.sin(a) - 0.001) for a in np.linspace(0, 2 * math.pi, 49)[:-1]], 0.0002)
        p.add(tube(q, 0.0013, 8, closed=True), piping, n, 60)
    lace = canvas("schnuersenkel", (0.72, 0.65, 0.52), 0.0007)
    row = [(-0.0050, 0.0055), (0.0020, 0.0060), (0.0090, 0.0065), (0.0160, 0.0070)]
    top = lambda x, z, h: tuple(on_skin(skin, [c(x, 0.050, z)], h)[0][0])
    for i, (x, z) in enumerate(row):
        for s in (-1, 1):
            q, nor = on_skin(skin, [c(x, 0.050, s * z - 0.001)], 0.0)
            p.add(aim(ring(0.0014, 0.0006, seg=16, sides=6), q[0], nor[0]), brass(), n)
        if i:
            x0, z0 = row[i - 1]
            for s in (-1, 1):
                pts = [top(x0, -s * z0 - 0.001, 0.0002), top((x0 + x) / 2 - 0.0012, -s * 0.0022 - 0.001, 0.0011 + 0.0004 * (s > 0)), top((x0 + x) / 2 + 0.0012, s * 0.0022 - 0.001, 0.0011 + 0.0004 * (s > 0)), top(x, s * z - 0.001, 0.0002)]
                p.add(tube(spline(pts, 5), 1.0, shape=[(0.0004, 0.0009), (0.0006, 0), (0.0004, -0.0009), (-0.0004, -0.0009), (-0.0006, 0), (-0.0004, 0.0009)]), lace, n)
    x, z = row[0]
    p.add(tube(spline([top(x, -z - 0.001, 0.0002), top(x, -0.001, 0.0009), top(x, z - 0.001, 0.0002)], 6), 1.0, shape=[(0.0004, 0.0009), (0.0006, 0), (0.0004, -0.0009), (-0.0004, -0.0009), (-0.0006, 0), (-0.0004, 0.0009)]), lace, n)
    # mounting plate behind the cuff
    p.add(lathe([(0, -0.0150), (0.0270, -0.0150), (0.0270, -0.0125, 0.0006), (0.0300, -0.0118, 0.0005), (0.0300, -0.0095, 0.0004), (0, -0.0095)], c(0, 0, 0), (1, 0, 0), 48), brass(), n)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        p.add(screw(c(-0.0150, 0.0215 * math.cos(a), 0.0215 * math.sin(a)), (-1, 0, 0), 0.0024), steel(), n)
    p.pivot(n, (0, Y, 0))


def boxhandschuh():
    p = Part("boxhandschuh", px=1536)
    x0, x1, H, W, T = -0.076, 0.100, 0.140, 0.060, 0.006
    wood, br = walnut(), brass()
    cx, lx = (x0 + x1) / 2, x1 - x0
    # boards with finger joints on the front and back edges
    top_ = lambda y: p.add(plate(rrect(lx, 2 * W, 0.0012, 2, cx, 0), T, (0, y, 0), "xz", 0.0010, grain=0), wood)
    top_(H - T / 2)
    top_(T / 2 + 0.0008)
    for s in (-1, 1):
        p.add(plate(rrect(lx, H - 2 * T + 0.0004, 0.0008, 2, cx, H / 2), T, (0, 0, s * (W - T / 2)), "xy", 0.0006, grain=0), wood)
        # lacquered panel in a brass frame
        z = s * W
        p.add(plate(rrect(0.128, 0.092, 0.008, 6, cx, H / 2), 0.0016, (0, 0, z), "xy", 0.0006), petrol(chips=0.1), None)
        p.add(plate(rrect(0.136, 0.100, 0.010, 6, cx, H / 2), 0.0018, (0, 0, z), "xy", 0.0005, holes=[rrect(0.126, 0.090, 0.007, 6, cx, H / 2)]), br)
        for dx in (-0.0655, 0.0655):
            for dy in (-0.0475, 0.0475):
                p.add(screw((cx + dx, H / 2 + dy, z + s * 0.0009), (0, 0, s), 0.0016, 0.0005), steel())
    for s in (-1, 1):
        plaque(p, "RECHTE GERADE", (cx, H / 2 + 0.026, s * (W + 0.0008)), 0.074, 0.0135, "xy" if s > 0 else "-xy")
        a = fillet([(0.030, 0), (0.010, 0.0150, 0.001), (0.0135, 0.0050), (-0.030, 0.0050, 0.001), (-0.030, -0.0050, 0.001), (0.0135, -0.0050), (0.010, -0.0150, 0.001)], 3, True)
        p.add(plate([(cx + u, H / 2 - 0.012 + v) for u, v in a], 0.0010, (0, 0, s * (W + 0.0010)), "xy", 0.0003), brass_bright(), None, 30)
    # back wall with a bush for the rod
    p.add(plate(rrect(2 * (W - T), H - 2 * T, 0.001, 2, 0, H / 2), T, (x0 + T / 2, 0, 0), "zy", 0.0006, grain=2), wood)
    p.add(lathe([(0, 0), (0.0095, 0), (0.0095, 0.0014, 0.0004), (0.0068, 0.0026, 0.0006), (0, 0.0026)], (x0 + 0.0002, Y, 0), (-1, 0, 0), 32), br)
    p.add(lathe([(0, 0), (0.0200, 0), (0.0200, 0.0030, 0.0006), (0.0120, 0.0044, 0.0008), (0, 0.0044)], (x0 + T - 0.0002, Y, 0), (1, 0, 0), 32), br)
    # brass edge around the mouth of the box, corners at the back
    fr = plate(rrect(2 * W + 0.0016, H + 0.0008, 0.004, 5, 0, H / 2 + 0.0004), 0.0085, (x1 - 0.0042, 0, 0), "zy", 0.0006, holes=[rrect(2 * W - 2 * T - 0.0006, H - 2 * T - 0.0006, 0.0015, 3, 0, H / 2)])
    p.add(fr, br)
    for z in (-0.045, 0.0, 0.045):
        p.add(screw((x1 - 0.0045, H + 0.0008, z), (0, 1, 0), 0.0018, 0.0006), steel())
    for z in (-W, W):
        for y in (0.028, H - 0.028):
            s = math.copysign(1, z)
            p.add(screw((x1 - 0.0045, y, z + s * 0.0008), (0, 0, s), 0.0018, 0.0006), steel())
    for sz in (-1, 1):
        for y0, sy in ((0.0008, 1), (H, -1)):
            o = plate(fillet([(0, 0, 0.001), (0.022, 0, 0.003), (0.017, sy * 0.009, 0.004), (0.009, sy * 0.017, 0.004), (0, sy * 0.022, 0.003)], 4, True), 0.0012, (0, 0, 0), "xy", 0.0003)
            p.add(place(o, (x0 - 0.0003, y0, sz * W)), br)
            for dx, dy in ((0.0150, 0.0040), (0.0040, 0.0150)):
                p.add(screw((x0 + dx, y0 + sy * dy, sz * (W + 0.0006)), (0, 0, sz), 0.0015, 0.0005), steel())
    feet(p, [(x0 + 0.014, -0.046), (x0 + 0.014, 0.046), (x1 - 0.014, -0.046), (x1 - 0.014, 0.046)], 0.007, 0.0012)
    number(p, 3, (cx + 0.05, H / 2 - 0.0565, W), w=0.022, h=0.0068)
    glove(p)
    # templates for the lazy tongs
    L = 0.0835
    o = plate(fillet([(-L / 2 - 0.0046, -0.0046, 0.0045), (L / 2 + 0.0046, -0.0046, 0.0045), (L / 2 + 0.0046, 0.0046, 0.0045), (-L / 2 - 0.0046, 0.0046, 0.0045)], 5, True), 0.0022, (0, 0, 0), "xy", 0.0006)
    p.add(o, steel(brushed=0.00002), "lenker")
    p.pivot("lenker", (0, 0, 0))
    p.add(lathe([(0, -0.0262), (0.0040, -0.0262, 0.0006), (0.0040, -0.0246, 0.0004), (0.0022, -0.0244), (0.0022, -0.0175), (0.0030, -0.0172), (0.0030, 0.0172), (0.0022, 0.0175), (0.0022, 0.0244), (0.0040, 0.0246, 0.0004), (0.0040, 0.0262, 0.0006), (0, 0.0262)], (0, 0, 0), (0, 0, 1), 14, 2), br, "stange")
    p.pivot("stange", (0, 0, 0))
    strike_plate(p, -0.1, 0.0085)
    p.finish()


def out(sc):
    """For the preview: glove in front of the box."""
    for o in sc.objects:
        if o.name.startswith("handschuh"):
            o.location.x += 0.17


if __name__ == "__main__":
    main({"boxhandschuh": boxhandschuh}, {"boxhandschuh": show("boxhandschuh", ((35, 50), (-35, 74)), extra=out)})
