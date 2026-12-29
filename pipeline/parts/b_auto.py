"""
Clockwork delivery van, printed tin of the 1930s. Nodes: karosserie (body), achse1 (front) and achse2 (rear), schluessel
(key on the roof), all three turned by the view.
"""
from b_kit import *  # noqa: F403

SENF, ROT, GRUEN, DUNKEL = (188, 132, 34), (128, 32, 25), (24, 78, 82), (30, 22, 18)
WX, WZ, WR = 0.052, 0.0290, 0.018
S0 = (-0.076, 0.070)          # x range of the side picture
S1 = (0.014, 0.080)           # y range


def shape(x):
    """Half width, bottom, top and corner radius of the body at x."""
    k = lambda pts: float(np.interp(x, [q[0] for q in pts], [q[1] for q in pts]))
    w = k([(-0.0765, 0.0300), (-0.0745, 0.0325), (-0.070, 0.0335), (0.0140, 0.0335), (0.0230, 0.0310), (0.0300, 0.0250), (0.0360, 0.0222), (0.0620, 0.0205), (0.0665, 0.0195)])
    top = k([(-0.0765, 0.0720), (-0.0745, 0.0765), (-0.070, 0.0785), (-0.030, 0.0790), (0.0100, 0.0780), (0.0170, 0.0760), (0.0215, 0.0725), (0.0310, 0.0615), (0.0340, 0.0600), (0.0500, 0.0590), (0.0620, 0.0570), (0.0665, 0.0545)])
    r = k([(-0.0765, 0.006), (-0.070, 0.010), (0.0140, 0.010), (0.0300, 0.012), (0.0665, 0.012)])
    return w, 0.0205, top, r


def side_picture(mirror):
    """1700 × 768 picture of one side; mirror = the side on which the front is to the left."""
    W, H = 1700, 768
    im = Image.new("RGB", (W, H), SENF)
    d = ImageDraw.Draw(im)
    X = lambda x: (x - S0[0]) / (S0[1] - S0[0]) * W
    Y = lambda y: (S1[1] - y) / (S1[1] - S1[0]) * H
    box_ = lambda x0, y0, x1, y1, r=0, **k: d.rounded_rectangle([X(x0), Y(y1), X(x1), Y(y0)], r / (S0[1] - S0[0]) * W, **k)
    # lower half petrol, a cream line between the colours
    d.rectangle([0, Y(0.0385), W, H], fill=GRUEN)
    d.rectangle([0, Y(0.0398), W, Y(0.0378)], fill=(232, 220, 194))
    d.rectangle([0, Y(0.0372), W, Y(0.0368)], fill=(200, 150, 60))
    # cargo side: framed panel with the name of the firm
    box_(-0.0700, 0.0425, -0.0135, 0.0725, 0.004, outline=ROT, width=9)
    box_(-0.0686, 0.0439, -0.0149, 0.0711, 0.003, outline=(232, 220, 194), width=4)
    t = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    q = ImageDraw.Draw(t)
    cx = X(-0.0418)
    for (s, y, size, col) in (("A. ZWIRBEL", 0.0625, 0.0125, ROT), ("ERFINDUNGEN", 0.0528, 0.0068, DUNKEL), ("FREI  HAUS", 0.0467, 0.0052, DUNKEL)):
        px = size / (S1[1] - S1[0]) * H
        f = font(px)
        wide = (X(-0.0149) - X(-0.0686)) * 0.90
        f = font(px * min(1, wide / f.getlength(s)))
        q.text((cx + 4, Y(y) + 4), s, font=f, fill=(90, 58, 14, 255), anchor="mm")
        q.text((cx, Y(y)), s, font=f, fill=col + (255,), anchor="mm")
    if mirror:
        cut_ = t.crop([int(X(-0.0686)), 0, int(X(-0.0149)), H]).transpose(Image.FLIP_LEFT_RIGHT)
        t = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        t.paste(cut_, (int(X(-0.0686)), 0))
    im.paste(t, (0, 0), t)
    # cab door with window and driver
    box_(-0.0105, 0.0215, 0.0175, 0.0735, 0.0035, outline=DUNKEL, width=4)
    glass = [(-0.0075, 0.0485), (0.0150, 0.0485), (0.0150, 0.0650), (0.0128, 0.0705), (-0.0075, 0.0705)]
    d.polygon([(X(x), Y(y)) for x, y in glass], fill=(150, 182, 186))
    d.polygon([(X(x), Y(y)) for x, y in [(-0.0075, 0.0590), (0.0020, 0.0705), (-0.0075, 0.0705)]], fill=(186, 208, 206))
    skin, cap = (214, 164, 120), (44, 52, 84)
    e = lambda x, y, a, b, c: d.ellipse([X(x - a), Y(y + b), X(x + a), Y(y - b)], fill=c)
    e(0.0005, 0.0475, 0.0065, 0.0060, (120, 40, 32))
    d.rectangle([X(-0.0075), Y(0.0485), X(0.0150), Y(0.0405)], fill=SENF)
    e(0.0020, 0.0578, 0.0036, 0.0045, skin)
    d.polygon([(X(0.0052), Y(0.0585)), (X(0.0070), Y(0.0565)), (X(0.0050), Y(0.0560))], fill=skin)
    d.pieslice([X(-0.0022), Y(0.0660), X(0.0058), Y(0.0570)], 180, 360, fill=cap)
    d.polygon([(X(0.0045), Y(0.0616)), (X(0.0092), Y(0.0608)), (X(0.0045), Y(0.0602))], fill=cap)
    d.arc([X(0.0026), Y(0.0568), X(0.0062), Y(0.0545)], 20, 160, fill=(80, 40, 20), width=6)
    e(0.0036, 0.0588, 0.0005, 0.0006, DUNKEL)
    d.line([(X(x), Y(y)) for x, y in glass + glass[:1]], fill=ROT, width=9, joint="curve")
    d.line([(X(0.0098), Y(0.0482)), (X(0.0125), Y(0.0560))], fill=DUNKEL, width=9)
    # door handle, louvres on the bonnet
    d.rounded_rectangle([X(-0.0085), Y(0.0452), X(-0.0035), Y(0.0438)], 5, fill=(236, 208, 140), outline=DUNKEL, width=3)
    for i in range(7):
        x = 0.0380 + i * 0.0036
        d.rounded_rectangle([X(x), Y(0.0540), X(x + 0.0012), Y(0.0428)], 6, fill=DUNKEL)
        d.line([(X(x + 0.0016), Y(0.0536)), (X(x + 0.0016), Y(0.0432))], fill=(226, 178, 80), width=4)
    f = WORK / f"stempel_auto{int(mirror)}.png"
    im.save(f)
    return f


def rear_picture():
    W, H = 700, 700
    im = Image.new("RGB", (W, H), SENF)
    d = ImageDraw.Draw(im)
    k = W / 0.070
    P = lambda z, y: (W / 2 + z * k, H - (y - 0.012) * k)
    d.rectangle([0, P(0, 0.0215)[1], W, H], fill=GRUEN)
    d.rounded_rectangle([*P(-0.0270, 0.0735), *P(0.0270, 0.0225)], 30, outline=ROT, width=9)
    d.line([P(0, 0.0735), P(0, 0.0225)], fill=DUNKEL, width=5)
    f = WORK / "stempel_auto_heck.png"
    im.save(f)
    return f


def lithograph(s, base):
    """Side pictures from both sides, rear picture from behind, plain colours elsewhere."""
    g = s.n("ShaderNodeNewGeometry")
    nx, ny, nz = s.xyz(g.outputs["True Normal"])            # Blender: x forward, y = -z of the game
    x, y, z = s.xyz(s.P)
    mid = ((S0[0] + S0[1]) / 2, (S1[0] + S1[1]) / 2, 0)
    size = (S0[1] - S0[0], S1[1] - S1[0])
    b = lambda path, origin, u, v, sz: s.image(path, picture_uv(s, origin, u, v, sz), False, "EXTEND")
    near = b(side_picture(False), mid, (1, 0, 0), (0, 1, 0), size)
    far = b(side_picture(True), mid, (1, 0, 0), (0, 1, 0), size)
    back = b(rear_picture(), (0, 0.047, 0), (0, 0, 1), (0, 1, 0), (0.070, 0.070))
    lin = lambda c: tuple(((v / 255 + 0.055) / 1.055) ** 2.4 for v in c)
    roof = s.mix(lin((232, 220, 194)), lin(SENF), s.ramp(x, 0.0200, 0.0204))
    col = s.mix(roof, near, s.ramp(s.mul(ny, -1.0), 0.40, 0.42))
    col = s.mix(col, far, s.ramp(ny, 0.40, 0.42))
    col = s.mix(col, back, s.ramp(s.mul(nx, -1.0), 0.72, 0.74))
    # windscreen
    ws = s.mul(s.ramp(nx, 0.35, 0.40), s.mul(s.ramp(x, 0.0195, 0.0200), s.ramp(x, 0.0315, 0.0310)))
    pane = s.mul(s.ramp(s.abs(y), 0.0232, 0.0228), s.ramp(s.abs(y), 0.0008, 0.0012))
    inner = s.mul(pane, s.mul(s.ramp(z, 0.0635, 0.0639), s.ramp(z, 0.0735, 0.0731)))
    cab = s.mix(lin(SENF), lin((232, 220, 194)), s.ramp(z, 0.0398, 0.0397))
    cab = s.mix(cab, lin(GRUEN), s.ramp(z, 0.0379, 0.0378))
    col = s.mix(col, s.mix(cab, lin(ROT), s.ramp(z, 0.0596, 0.0600)), ws)
    return s.mix(col, s.mix((0.26, 0.42, 0.44), (0.50, 0.63, 0.62), s.ramp(s.add(s.mul(y, 0.7), z), 0.060, 0.076)), s.mul(ws, inner))


def picture_uv(s, origin, u, v, size):
    b = lambda w: tuple(TO_BLENDER.to_3x3() @ Vector(w))
    rel = s.vadd(s.P, tuple(-c for c in b(origin)))
    return s.vec(s.add(s.mul(s.dot(rel, b(u)), 1 / size[0]), 0.5), s.add(s.mul(s.dot(rel, b(v)), 1 / size[1]), 0.5))


def fender(p, m, n):
    """One pressed strip on either side: over the front wheel, along the running board, over the rear wheel."""
    R = WR + 0.0042
    arcs = lambda cx, a0, a1, k: [(cx + R * math.cos(math.radians(a)), WR + R * math.sin(math.radians(a))) for a in np.linspace(a0, a1, k)]
    path = arcs(WX, 2, 150, 15) + [(0.0275, 0.0165), (0.0200, 0.0138), (0.0, 0.0134), (-0.0200, 0.0138), (-0.0275, 0.0165)] + arcs(-WX, 30, 176, 15)
    pts = spline([(x, y, 0) for x, y in path], 3)
    for sg in (-1, 1):
        zc = 0.0298
        half = 0.0092
        prof = [(0.0004, -half), (0.0007, -half * 0.5), (0.0010, 0.0), (0.0006, half * 0.55), (-0.0006, half * 0.86), (-0.0030, half), (-0.0036, half), (-0.0036, half - 0.0007), (-0.0016, half * 0.80), (-0.0006, half * 0.5), (-0.0002, 0.0), (-0.0004, -half)]
        sh = []
        for q, (x, y, _) in enumerate(pts):
            a, b = pts[max(0, q - 1)], pts[min(len(pts) - 1, q + 1)]
            t = np.array([b[0] - a[0], b[1] - a[1]])
            t /= np.linalg.norm(t)
            nrm = np.array([t[1], -t[0]])                  # path runs from front to back: outward normal
            nrm = nrm if nrm[1] > 0 or abs(nrm[1]) < 0.02 and nrm[0] * (x - math.copysign(WX, x)) > 0 else -nrm
            sh.append([(x + nrm[0] * h, y + nrm[1] * h, sg * (zc + w)) for h, w in prof])
        p.add(sweep(sh, [(0, len(prof) - 1, 0, 1.0)]), m, n, 50)
        # running board mat with ribs
        for i in range(5):
            p.add(box((0.0380, 0.0007, 0.0010), (0.0, 0.0147, sg * (0.0245 + i * 0.0027)), 0.0002), paint("gummi_matte", (0.02, 0.018, 0.017), 0.7), n)


def aufziehauto():
    p = Part("aufziehauto", px=1024)
    n = "karosserie"
    litho = tin("blech_druck", tuple(((v / 255 + 0.055) / 1.055) ** 2.4 for v in SENF), lithograph, chips=1.05)
    # body: one skin through cross-sections, hollow wheel arches cut out
    xs = [-0.0765, -0.0758, -0.0745, -0.0725, -0.0700, -0.060, -0.045, -0.030, -0.015, 0.0, 0.0100, 0.0140, 0.0170, 0.0200, 0.0215, 0.0240, 0.0270, 0.0300, 0.0320, 0.0340, 0.0370, 0.0440, 0.0520, 0.0600, 0.0635, 0.0665]
    rings = []
    for x in xs:
        w, y0, y1, r = shape(x)
        c = rrect(2 * w, 2 * (y1 - y0), r, 6, 0, y0)                    # lower half is cut off below
        ring_ = [(x, max(y, y0), -z) for z, y in c]
        rings.append(ring_)
    K = len(rings[0])
    body = sweep(rings, [(0, K - 1, 0, 1.25)])
    body = project_uv(body, 0, 1.25)
    for x in (-WX, WX):
        body = cut(body, cyl(WR + 0.0038, 0.1, (x, WR, -0.05), (0, 0, 1), 0, 40), keep_uv=False, grain=0, density=1.25)
    p.add(body, litho, n, 38)
    dark = paint("unterboden", (0.018, 0.015, 0.013), 0.65)
    p.add(box((0.128, 0.0050, 0.0330), (-0.004, 0.0188, 0), 0.0006), dark, n)
    # seams: folded edges with tabs
    for x in (-0.0118, 0.0190):
        w, y0, y1, r = shape(x)
        c = [(x, y, -z) for z, y in rrect(2 * w + 0.0006, 2 * (y1 - y0) + 0.0006, r, 6, 0, y0) if y > 0.0390]
        c.sort(key=lambda q: math.atan2(q[1] - 0.0390, q[2]))
        p.add(tube(c, 0.0006, 6), brass(), n)
    fender(p, tin("blech_kotfluegel", (0.013, 0.080, 0.086), None, chips=0.15), n)
    # radiator with shell and mesh
    w, y0, y1, r = shape(0.0665)
    shell = fillet([(-0.0150, 0.0180, 0.002), (0.0150, 0.0180, 0.002), (0.0172, 0.0440, 0.008), (0.0125, 0.0560, 0.007), (-0.0125, 0.0560, 0.007), (-0.0172, 0.0440, 0.008)], 6, True)
    hole = fillet([(-0.0126, 0.0205, 0.002), (0.0126, 0.0205, 0.002), (0.0145, 0.0430, 0.006), (0.0100, 0.0520, 0.005), (-0.0100, 0.0520, 0.005), (-0.0145, 0.0430, 0.006)], 6, True)
    p.add(plate(shell, 0.0040, (0.0678, 0, 0), "zy", 0.0010, holes=[hole]), brass_bright(), n)
    p.add(plate(hole, 0.0010, (0.0672, 0, 0), "zy", 0.0002), dark, n)
    for i in range(9):
        z = -0.0124 + i * 0.0031
        h = 0.0520 - abs(z) * 0.62
        p.add(cyl(0.00055, h - 0.0205, (0.0684, 0.0205, z), bevel=0, seg=6), brass(), n)
    p.add(lathe([(0, 0), (0.0030, 0), (0.0026, 0.0018, 0.0005), (0.0012, 0.0026, 0.0004), (0.0012, 0.0036, 0.0003), (0, 0.0042)], (0.0668, 0.0555, 0), seg=16, fil=2), brass_bright(), n)
    # headlamps
    for s in (-1, 1):
        z = s * 0.0262
        p.add(lathe([(0, -0.0085), (0.0022, -0.0080, 0.001), (0.0050, -0.0030, 0.003), (0.0060, 0.0014, 0.0004), (0.0060, 0.0030, 0.0005), (0.0050, 0.0032)], (0.0650, 0.0440, z), (1, 0, 0), 28, 3), brass(), n)
        p.add(lathe([(0, 0.0020), (0.0051, 0.0020), (0.0051, 0.0027, 0.0003), (0.0030, 0.0036), (0, 0.0040)], (0.0650, 0.0440, z), (1, 0, 0), 24, 2), raw("scheinwerfer", (0.93, 0.90, 0.80), 0.08, 0.0, coat=1.0), n)
        p.add(tube([(0.0610, 0.0395, z), (0.0605, 0.0380, z * 0.9), (0.0590, 0.0365, z * 0.8)], 0.0012, 8), steel(), n)
    # push bar on two struts, the part that hits first
    p.add(tube([(0.0755, 0.0580, z) for z in np.linspace(-0.0290, 0.0290, 9)], 0.0040, 14), steel(), n)
    for s in (-1, 1):
        p.add(ball_cap((0.0755, 0.0580, s * 0.0290), (0, 0, s), 0.0040), steel(), n)
        p.add(tube(spline([(0.0745, 0.0560, s * 0.0195), (0.0740, 0.0400, s * 0.0200), (0.0715, 0.0240, s * 0.0195), (0.0600, 0.0190, s * 0.0160)], 6), 1.0, shape=[(0.0008, 0.0022), (0.0012, 0.0016), (0.0012, -0.0016), (0.0008, -0.0022), (-0.0008, -0.0022), (-0.0012, -0.0016), (-0.0012, 0.0016), (-0.0008, 0.0022)]), steel(), n)
    # rear: the mark of every trigger, a lamp and a number plate
    rear_target(p, n)
    p.add(plate(rrect(0.0200, 0.0062, 0.001, 3, 0, 0.0178), 0.0008, (-0.0772, 0, 0), "zy", 0.0002), paint("nummernschild", (0.78, 0.70, 0.52), 0.35), n)
    p.add(place(text("AZ 1934", 0.0046, (0, 0, 0), "zy", 0.0001, res=1), (-0.0777, 0.0178, 0), ("y", 180)), engraved(), n)
    # roof: spring bearing, drip rails, tabs
    p.add(lathe([(0, 0.0780), (0.0085, 0.0780), (0.0085, 0.0796, 0.0004), (0.0048, 0.0806, 0.0006), (0, 0.0806)], (-0.045, 0, 0), seg=28), brass(), n)
    for i in range(3):
        a = 2 * math.pi * i / 3
        p.add(rivet((-0.045 + 0.0067 * math.cos(a), 0.0796, 0.0067 * math.sin(a)), r=0.0009, h=0.0005, seg=8), steel(), n)
    p.pivot(n, (0, 0, 0))
    # axles with tin wheels and rubber tyres
    tyre, rim = paint("gummi_reifen", (0.022, 0.020, 0.019), 0.62), tin("blech_rad", (0.27, 0.021, 0.014), None, chips=1.2)
    for k, x in ((1, WX), (2, -WX)):
        a = f"achse{k}"
        p.add(cyl(0.0014, 0.0560, (x, WR, -0.0280), (0, 0, 1), 0.0002, 12), steel(), a)
        for s in (-1, 1):
            c = (x, WR, s * WZ)
            p.add(lathe([(0.0118, -0.0040), (0.0150, -0.0046, 0.001), (0.0172, -0.0032, 0.0015), (WR, -0.0010, 0.001), (WR, 0.0010, 0.001), (0.0172, 0.0032, 0.0015), (0.0150, 0.0046, 0.001), (0.0118, 0.0040), (0.0118, -0.0040)], c, (0, 0, s), 44, 2), tyre, a)
            p.add(lathe([(0, -0.0030), (0.0124, -0.0030), (0.0128, 0.0036, 0.0005), (0.0116, 0.0044, 0.0005), (0.0104, 0.0022, 0.0008), (0.0062, 0.0014, 0.001), (0.0040, 0.0034, 0.001), (0, 0.0036)], c, (0, 0, s), 40, 2), rim, a)
            for i in range(6):
                t = 2 * math.pi * i / 6
                p.add(cyl(0.0016, 0.0006, (c[0] + 0.0084 * math.cos(t), c[1] + 0.0084 * math.sin(t), c[2] + s * 0.0014), (0, 0, s), 0.0001, 10), dark, a)
            p.add(lathe([(0, 0), (0.0036, 0), (0.0030, 0.0014, 0.0006), (0, 0.0020)], (c[0], c[1], c[2] + s * 0.0034), (0, 0, s), 20, 2), brass_bright(), a)
        p.pivot(a, (x, WR, 0))
    # key: butterfly with two holes
    a = "schluessel"
    wing = fillet([(-0.0026, 0.0905, 0.001), (-0.0060, 0.0925, 0.002), (-0.0150, 0.0920, 0.005), (-0.0168, 0.0995, 0.005), (-0.0110, 0.1055, 0.005), (-0.0040, 0.1010, 0.003), (0.0040, 0.1010, 0.003), (0.0110, 0.1055, 0.005), (0.0168, 0.0995, 0.005), (0.0150, 0.0920, 0.005), (0.0060, 0.0925, 0.002), (0.0026, 0.0905, 0.001)], 6, True)
    p.add(place(plate(wing, 0.0022, (0, 0, 0), "xy", 0.0006, holes=[circle(0.0030, 20, -0.0106, 0.0985), circle(0.0030, 20, 0.0106, 0.0985)]), (-0.045, 0, 0)), brass(), a)
    p.add(lathe([(0, 0.0790), (0.0024, 0.0790), (0.0024, 0.0870, 0.0004), (0.0034, 0.0880, 0.0004), (0.0034, 0.0915, 0.0008), (0.0020, 0.0930), (0, 0.0930)], (-0.045, 0, 0), seg=20), brass(), a)
    p.pivot(a, (-0.045, 0.080, 0))
    p.finish()


def ball_cap(at, direction, r):
    return lathe([(0, -0.001), (r, -0.001)] + [(r * math.cos(t), r * math.sin(t)) for t in np.linspace(0, math.pi / 2, 6)], at, direction, 14, 0)


def rear_target(p, n):
    """Cream disc with a red ring on the rear doors: push here."""
    at, back = (-0.0762, 0.0450, 0), (-1, 0, 0)
    p.add(lathe([(0, -0.0010), (0.0185, -0.0010), (0.0185, 0.0008, 0.0005), (0, 0.0008)], at, back, 44, 2), cream(chips=1.5), n)
    p.add(lathe([(0.0108, 0), (0.0142, 0), (0.0142, 0.0010, 0.0001), (0.0108, 0.0010, 0.0001)], at, back, 44, 1), red(chips=0.6), n)
    p.add(lathe([(0, 0), (0.0045, 0), (0.0045, 0.0010, 0.0001), (0, 0.0010)], at, back, 28, 1), red(chips=0.6), n)


if __name__ == "__main__":
    main({"aufziehauto": aufziehauto}, {"aufziehauto": show("aufziehauto", ((38, 66), (-135, 66)))})
