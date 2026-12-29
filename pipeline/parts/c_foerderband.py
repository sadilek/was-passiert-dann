"""Förderband: cast side frames with windows, canvas belt around knife-edge noses and drums, open gear train at the front."""
from scipy.spatial import ConvexHull

from c_kit import *

TOP, T = 0.1, 0.002
REP = 3                                   # texture repeats along the whole belt; the view needs the belt length only
DR = (0.1650, 0.0340, 0.0215)             # drum: x, y, radius
PIN = (0.1235, 0.0340)


def belt_loop():
    """Centre line of the belt, clockwise seen from the camera (+X on top), evenly spaced."""
    c = []
    for x, y, r in ((0.2442, TOP - 0.0058, 0.0048), (-0.2442, TOP - 0.0058, 0.0048), (DR[0], DR[1], DR[2] + T / 2), (-DR[0], DR[1], DR[2] + T / 2)):
        c += circle(r, 180, x, y)
    c = np.array(c)
    h = c[ConvexHull(c).vertices][::-1]
    i = int(np.argmin(h[:, 0] + (h[:, 1] < 0.09) * 9))
    h = np.r_[h[i:], h[:i], h[i:i + 1]]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(h, axis=0), axis=1))]
    # dense in the bends, sparse on the straights
    keep = [0]
    for k in range(1, len(h) - 1):
        a, b = h[k] - h[keep[-1]], h[min(k + 1, len(h) - 1)] - h[k]
        ang = abs(math.atan2(a[0] * b[1] - a[1] * b[0], a @ b))
        if ang > math.radians(7) or s[k] - s[keep[-1]] > 0.04 or ang > 0.02 and s[k + 1] - s[k] > 0.02 or s[k] - s[keep[-1]] > 0.02:
            keep.append(k)
    return h[keep], s[keep], s[-1]


def belt_maps(length):
    w, h = 1536, 512
    per = length / REP
    px = per / w
    x = np.arange(w) * px
    y = (np.arange(h) + 0.5) / h * 0.118
    X, Y = np.meshgrid(x, y)
    n1, n2, n3 = tile_noise((h, w), (10, 30), 1), tile_noise((h, w), (40, 120), 2), tile_noise((h, w), (170, 512), 3)
    warpx, weft = round(per / 0.0011), round(0.118 / 0.0011)
    tw = np.sin(2 * np.pi * (X / per * warpx + Y / 0.118 * weft)) * 0.5 + 0.5
    we = np.sin(2 * np.pi * (Y / 0.118 * weft * 2)) * 0.5 + 0.5
    rubber_ = np.clip((n2 * 0.55 + n1 * 0.6) - 0.35, 0, 1)
    height = (tw * 0.6 + we * 0.4) * 0.00010 * (1 - 0.5 * rubber_) + n3 * 0.00002
    base = np.array([0.40, 0.155, 0.095])[None, None] * (0.72 + 0.30 * tw + 0.16 * (n1 - 0.5) + 0.16 * (n2 - 0.5))[..., None]
    wear = np.clip(1.25 - np.abs(Y - 0.059) / 0.030, 0, 1) * np.clip(n1 * 1.5 - 0.15, 0, 1)
    base = base * (1 - 0.35 * wear[..., None]) + np.array([0.47, 0.35, 0.26]) * 0.35 * wear[..., None]
    rough = 0.70 + 0.12 * (n2 - 0.5) - 0.16 * wear
    metal = np.zeros_like(rough)
    # moulded cross ribs every ~9 mm
    k = round(per / 0.0092)
    f = np.abs((X / per * k) % 1 - 0.5) * per / k
    rib = np.clip((0.00125 - f) / 0.0007, 0, 1) * ((Y > 0.012) & (Y < 0.106))
    height += rib * 0.00028
    base = base * (1 + 0.22 * rib[..., None])
    edge = np.clip((0.0028 - f) / 0.0012, 0, 1) * (1 - rib)
    base = base * (1 - 0.35 * edge[..., None])
    # double seam in ecru thread along both edges
    for yy in (0.0050, 0.0082, 0.1098, 0.1130):
        m = round(per / 0.0042)
        t = np.abs((X / per * m) % 1 - 0.5) * 2
        st = np.clip((0.00052 - np.abs(Y - yy)) / 0.0002, 0, 1) * np.clip((0.80 - t) / 0.1, 0, 1)
        groove = np.clip((0.0010 - np.abs(Y - yy)) / 0.0005, 0, 1)
        base = base * (1 - 0.35 * groove[..., None]) * (1 - st[..., None]) + np.array([0.80, 0.70, 0.50]) * (0.85 + 0.3 * (tw - 0.5))[..., None] * st[..., None]
        height += st * 0.00022 - groove * (1 - st) * 0.00012
    # brass lacing where the ends of the belt meet
    x0 = per / 2
    seam = np.clip((0.0005 - np.abs(X - x0)) / 0.0002, 0, 1)
    flat = np.clip((0.0075 - np.abs(X - x0)) / 0.0008, 0, 1)
    height = height * (1 - flat * 0.8)
    base = base * (1 - seam[..., None] * 0.9)
    height -= seam * 0.0004
    pitch = 0.118 / 20
    q = np.abs((Y / pitch) % 1 - 0.5) * pitch
    d = np.hypot(q, np.maximum(np.abs(X - x0) - 0.0052, 0))
    hook = np.clip((0.00115 - d) / 0.00025, 0, 1) * (Y > 0.003) * (Y < 0.115)
    sh = np.clip((0.0022 - d) / 0.0011, 0, 1) * (1 - hook)
    base = base * (1 - 0.6 * sh[..., None])
    base = base * (1 - hook[..., None]) + np.array([0.90, 0.72, 0.38]) * (0.9 + 0.2 * n3[..., None]) * hook[..., None]
    rough = rough * (1 - hook) + 0.27 * hook
    metal = hook
    height = height * (1 - hook) + hook * (0.0003 + 0.0004 * np.sqrt(np.clip(1 - (d / 0.00115) ** 2, 0, 1)))
    save_maps("band", base, rough, metal, height, px)


def belt():
    c, s, length = belt_loop()
    belt_maps(length)
    d = np.roll(c, -1, 0) - np.roll(c, 1, 0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    if nrm[1, 1] < 0:
        nrm = -nrm
    # rounded edge profile: (z, height above the centre line), outside first
    prof = [(-0.0590, -0.0002), (-0.0588, 0.0006), (-0.0582, 0.0010), (0.0582, 0.0010), (0.0588, 0.0006), (0.0590, -0.0002), (0.0586, -0.0010), (-0.0586, -0.0010)]
    k, n = len(prof), len(c)
    verts = [(c[i, 0] + nrm[i, 0] * q, c[i, 1] + nrm[i, 1] * q, z) for i in range(n) for z, q in prof]
    faces, uv = [], []
    for i in range(n):
        s0, s1 = s[i], s[i + 1] if i + 1 < n else length
        for j in range(k):
            i2, j2 = (i + 1) % n, (j + 1) % k
            faces.append([i * k + j, i2 * k + j, i2 * k + j2, i * k + j2][::-1])
            v0, v1 = (prof[j][0] + 0.059) / 0.118, (prof[j2][0] + 0.059) / 0.118
            uv += [(a / length * REP, 1 - b) for a, b in ((s0, v0), (s1, v0), (s1, v1), (s0, v1))][::-1]
    me = bpy.data.meshes.new("belt")
    me.from_pydata(verts, [], faces)
    _apply(me, uv)
    bm = bmesh.new()
    bm.from_mesh(me)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    print(f"[foerderband] Bandlänge {length:.5f} m, {REP} Wiederholungen")
    o = bpy.data.objects.new("belt", me)
    bpy.context.scene.collection.objects.link(o)
    return o


def _apply(me, uv):
    for n in ("A", "M"):
        me.uv_layers.new(name=n).data.foreach_set("uv", np.asarray(uv, np.float32).ravel())


def drum(p, node):
    x, y, r = DR
    p.add(lathe([(0, -0.0600), (r - 0.0040, -0.0600, 0.001), (r - 0.0040, -0.0585), (r, -0.0585, 0.0006), (r, 0.0585, 0.0006), (r - 0.0040, 0.0585), (r - 0.0040, 0.0600, 0.001), (0, 0.0600)], (x if node else -x, y, 0), (0, 0, 1), 40, 2), steel(), node, 0.6)


def build():
    p = Part("foerderband", 2048, 1024)
    body = mustard
    L, y0, y1 = 0.24, 0.003, 0.0968
    out = rrect(2 * L, y1 - y0, 0.014, 6, 0, (y0 + y1) / 2)
    # windows: wide in the middle, wedge shaped at the ends
    win = [fillet([(-0.078, 0.018, 0.010), (0.078, 0.018, 0.010), (0.078, 0.078, 0.010), (-0.078, 0.078, 0.010)], 5, True)]
    for s in (-1, 1):
        w = [(s * 0.096, 0.014, 0.010), (s * 0.196, 0.014, 0.016), (s * 0.224, 0.050, 0.014), (s * 0.224, 0.080, 0.007), (s * 0.096, 0.080, 0.010)]
        win.append(fillet(w if s > 0 else w[::-1], 6, True))
    for s in (-1, 1):
        p.add(plate(out, 0.0032, (0, 0, s * 0.0638), "xy", 0.0006, win), body(chips=1.5), None, 0.9)
        rim = rrect(2 * L - 0.0072, y1 - y0 - 0.0072, 0.0106, 6, 0, (y0 + y1) / 2)
        p.add(plate(out, 0.0046, (0, 0, s * 0.0677), "xy", 0.0012, [rim]), body(chips=1.5), None, 0.9)
        for h in win:                                               # raised lip around the windows
            c = np.mean(h, axis=0)
            H = np.array(h)
            big = [tuple(c + (q - c) * (1 + 0.0034 / np.linalg.norm(q - c))) for q in H]
            p.add(plate(big, 0.0030, (0, 0, s * 0.0662), "xy", 0.0009, [h]), body(chips=1.5), None, 0.8)
        for x in (-0.087, 0.087):
            for y in (0.026, 0.048, 0.070):
                p.add(rivet((x, y, s * 0.0654), (0, 0, s), 0.0028, 0.0016), brass())
        for x in (-0.2285, 0.2285):
            p.add(screw((x, 0.0125, s * 0.0654), (0, 0, s), 0.0034), brass())
        # nose bearings and drum bearings
        for x in (-0.2285, 0.2285):
            p.add(lathe([(0, 0), (0.0046, 0), (0.0046, 0.0024, 0.0008), (0.0020, 0.0030, 0.0004), (0, 0.0030)], (x, 0.0885, s * 0.0650), (0, 0, s), 20), brass_bright())
        p.add(lathe([(0, 0), (0.0090, 0), (0.0090, 0.0022, 0.0008), (0.0050, 0.0030, 0.0008), (0.0040, 0.0044, 0.0008), (0, 0.0044)], (-DR[0], DR[1], s * 0.0648), (0, 0, s), 28), brass())
    # bearing bars that carry the axles across the end windows
    for sx in (-1, 1):
        for s in (-1, 1):
            p.add(plate(rrect(0.128, 0.0130, 0.004, 4, sx * 0.160, DR[1]), 0.0026, (0, 0, s * 0.0632), "xy", 0.0005), blued(), None, 0.8)
    # tie rods and noses
    for x, y in ((-0.215, 0.012), (0.215, 0.012), (-0.087, 0.012), (0.087, 0.012)):
        p.add(cyl(0.0040, 0.126, (x, y, -0.063), (0, 0, 1), 0.0002, 14), steel(), None, 0.5)
    for s in (-1, 1):
        p.add(cyl(0.0037, 0.126, (s * 0.2442, TOP - 0.0058, -0.063), (0, 0, 1), 0.0002, 16), steel(), None, 0.5)
        # guide plate between nose and frame
        p.add(box((0.020, 0.0060, 0.1240), (s * 0.2310, 0.0915, 0), 0.0008, 1, 2), blued(), None, 0.5)
    # slider bed below the carrying run
    p.add(box((0.455, 0.0030, 0.1236), (0, 0.0958, 0), 0.0006, 1), blued(), None, 0.4)
    # motor behind the middle window, shaft to the pinion
    p.add(lathe([(0, -0.040), (0.0150, -0.040, 0.004), (0.0200, -0.034, 0.003), (0.0200, 0.034, 0.003), (0.0150, 0.040, 0.004), (0, 0.040)], (0.020, 0.0440, 0), (0, 0, 1), 40, 4), black(chips=1.0), None, 0.8)
    for k in range(14):
        p.add(ring(0.0203, 0.0012, (0.020, 0.0440, -0.0228 + k * 0.0035), (0, 0, 1), 36, 6), copper_wire(), None, 0.45)
    p.add(cyl(0.0090, 0.0090, (0.020, 0.0440, 0.0385), (0, 0, 1), 0.001, 28), brass_bright())
    p.add(plate(rrect(0.034, 0.013, 0.002), 0.001, (-0.036, 0.0480, 0.0632), "xy", 0.0002), brass_bright(), None, 1.4)
    p.add(box((0.060, 0.030, 0.0030), (-0.040, 0.0480, 0.0612), 0.0008), blued(), None, 0.8)
    p.add(text("FÖRDERBAND", 0.0048, (-0.036, 0.0480, 0.0639), "xy", 0.0002), paint("gravur", (0.02, 0.012, 0.008)), None, 1.4)
    jewel(p, (-0.0600, 0.0480, 0.0632), (0, 0, 1), 0.0046)
    # round leather cord from the motor to the pinion shaft
    cord = [(0.020 + 0.0076 * math.cos(t), 0.0440 + 0.0076 * math.sin(t)) for t in np.linspace(math.radians(95), math.radians(265), 14)] + \
           [(PIN[0] + 0.0050 * math.cos(t), PIN[1] + 0.0050 * math.sin(t)) for t in np.linspace(math.radians(-95), math.radians(85), 10)]
    p.add(tube([(x, y, 0.0430) for x, y in cord], 0.0011, 7, closed=True), felt("leder", (0.10, 0.045, 0.02), 0.6), None, 0.5)
    p.add(cyl(0.0030, 0.028, (PIN[0], PIN[1], 0.0380), (0, 0, 1), 0.0003, 16), steel())
    feet(p, [(x, z) for x in (-0.20, 0.20) for z in (-0.055, 0.055)], 0.008, 0.012)
    socket(p, (-0.150, 0.0125, -0.0655), (0, 0, -1), 0.0046)

    drum(p, None)
    W = "walze"
    drum(p, W)
    x, y, _ = DR
    g = plate(gear(0.0290, 30, 0.0022), 0.0030, (x, y, 0.0671), "xy", 0.0003, [circle(0.0058, 20)[::-1]] and
              [circle(0.0048, 14, 0.0148 * math.cos(a), 0.0148 * math.sin(a)) for a in np.arange(5) * 2 * math.pi / 5], res=1)
    # outline is centred on the origin, holes too: move as one
    p.add(g, brass(), W, 0.9)
    p.add(lathe([(0, 0), (0.0068, 0), (0.0068, 0.0014, 0.0004), (0.0040, 0.0016), (0.0032, 0.0034, 0.0006), (0, 0.0036)], (x, y, 0.0680), (0, 0, 1), 6, 2), steel(), W, sharp=20)
    p.pivot(W, (x, y, 0))
    R = "ritzel"
    p.add(plate(gear(0.0140, 13, 0.0022), 0.0034, (0, 0, 0), "xy", 0.0003, res=1), steel(), R)
    p.items[-1][0].data.transform(Matrix.Translation((PIN[0], PIN[1], 0.0671)) @ Matrix.Rotation(math.pi / 13, 4, "Z"))
    p.add(lathe([(0, 0), (0.0050, 0), (0.0050, 0.0012, 0.0004), (0.0025, 0.0024, 0.0008), (0, 0.0026)], (PIN[0], PIN[1], 0.0684), (0, 0, 1), 20), brass_bright(), R)
    p.pivot(R, (PIN[0], PIN[1], 0))

    p.add(belt(), textured("band"), "band", sharp=50)
    p.finish()


if __name__ == "__main__":
    main(build, "foerderband", views=((25, 62), (-40, 78)), glow=1.5)
