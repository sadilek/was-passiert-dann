"""Blechroboter HUGO: wind-up tin toy, the main character. Lids, head, arms and key are separate nodes for the wake-up scene."""
from c_kit import *

EYE = (0.0195, 0.2475, 0.0285)
ER = 0.0150


def skin(stations, **k):
    """Loft of rounded rectangles: (y, width, depth, radius[, z offset])."""
    return loft([at_y(rrect(s[1], s[2], s[3], 8, 0, s[4] if len(s) > 4 else 0), s[0]) for s in stations], **k)


def flat_uv(o, at, w):
    """UV set A = image over w × w metres in the x-y plane (for materials that are not baked)."""
    me = o.data
    uv = [((me.vertices[lo.vertex_index].co.x - at[0]) / w + 0.5, (me.vertices[lo.vertex_index].co.y - at[1]) / w + 0.5) for lo in me.loops]
    me.uv_layers["A"].data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    return o


def bellows(at, direction, r, n, pitch, depth=0.0016):
    """Corrugated tin tube."""
    pr = [(0, 0)] + [(r - (depth if k % 2 else 0), k * pitch / 2) for k in range(2 * n + 1)] + [(0, n * pitch)]
    return lathe(pr, at, direction, 28, 0)


def heart(s, n=36):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return [(s * 0.0625 * 16 * math.sin(a) ** 3, s * 0.0625 * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a))) for a in t][::-1]


def gauge():
    n = 512 * 3
    im, d = canvas(512, (236, 225, 200))
    c, ink = n / 2, (34, 26, 22)
    at = lambda deg, r: (c + math.cos(math.radians(deg)) * r * n, c - math.sin(math.radians(deg)) * r * n)
    d.arc([n * 0.09, n * 0.09, n * 0.91, n * 0.91], 180 - 30, 180 + 150, fill=ink, width=int(n * 0.012))
    d.arc([n * 0.09, n * 0.09, n * 0.91, n * 0.91], -45, 30, fill=(150, 40, 30), width=int(n * 0.055))
    for k in range(13):
        a = 210 - k * 20
        d.line([at(a, 0.40), at(a, 0.29 if k % 3 == 0 else 0.335)], fill=ink, width=int(n * (0.016 if k % 3 == 0 else 0.008)))
    d.text((c, n * 0.76), "MUT", font=font(n * 0.15), fill=ink, anchor="mm")
    d.line([at(-20, 0.05), at(160, 0.33)], fill=(150, 40, 30), width=int(n * 0.018))
    d.ellipse([c - n * 0.045, c - n * 0.045, c + n * 0.045, c + n * 0.045], fill=ink)
    return save_print(im, "mut")


def body(p):
    blue, line = petrol(chips=1.5, edge_d=0.004), paint("zierlinie", CREAM, 0.4)
    # shoes and legs
    for s in (-1, 1):
        x = s * 0.032
        shoe = [(0.0030, 0.0400, 0.0860), (0.0042, 0.0432, 0.0892), (0.0120, 0.0436, 0.0896), (0.0135, 0.0420, 0.0880)]
        p.add(place(skin([(y, w, d, 0.017) for y, w, d in shoe]), (x, 0, 0)), black(chips=1.3), sharp=35)
        up = [(0.0135, 0.0405, 0.0862, 0.017, 0), (0.0190, 0.0400, 0.0850, 0.017, -0.0004), (0.0245, 0.0375, 0.0760, 0.016, -0.0040), (0.0290, 0.0330, 0.0560, 0.0150, -0.0110), (0.0310, 0.0290, 0.0400, 0.0140, -0.0140)]
        p.add(place(skin(up), (x, 0, 0)), red(chips=1.4), sharp=40)
        p.add(bellows((x, 0.0290, -0.0060), (0, 1, 0), 0.0155, 9, 0.0058), nickel(), sharp=40)
        p.add(lathe([(0, 0), (0.0180, 0, 0.0008), (0.0180, 0.0030, 0.0008), (0, 0.0030)], (x, 0.0785, -0.0060), seg=32), brass())
        for z in (0.0230, 0.0310):
            p.add(rivet((x + 0.0085, 0.0262 - (z - 0.0230) * 0.22, z), (0.25, 1, 0.25), 0.0018, 0.0010), brass())
            p.add(rivet((x - 0.0085, 0.0262 - (z - 0.0230) * 0.22, z), (-0.25, 1, 0.25), 0.0018, 0.0010), brass())
    feet(p, [(s * 0.032 + a * 0.012, z) for s in (-1, 1) for a in (-1, 1) for z in (-0.030, 0.030)], 0.005, 0.0034)
    # trunk: hips, waist seam, chest, shoulders
    p.add(skin([(0.0805, 0.1060, 0.0760, 0.016), (0.0820, 0.1130, 0.0830, 0.018), (0.0880, 0.1150, 0.0850, 0.019), (0.0990, 0.1140, 0.0840, 0.019)]), red(chips=1.4), sharp=45)
    p.add(skin([(0.0985, 0.1170, 0.0870, 0.0195), (0.0990, 0.1176, 0.0876, 0.0200), (0.1030, 0.1176, 0.0876, 0.0200), (0.1035, 0.1170, 0.0870, 0.0195)]), brass_bright(), sharp=45)
    p.add(skin([(0.1030, 0.1150, 0.0850, 0.019), (0.1300, 0.1180, 0.0870, 0.020), (0.1750, 0.1200, 0.0890, 0.021), (0.1870, 0.1185, 0.0875, 0.022), (0.1950, 0.1080, 0.0780, 0.024), (0.1985, 0.0860, 0.0580, 0.022), (0.1995, 0.0600, 0.0400, 0.015)]), blue, None, 1.1, 50)
    for s in (-1, 1):                                               # folded seams along the edges of the back and front shell
        p.add(tube([(s * (0.0578 + 0.0024 * min(1, (y - 0.103) / 0.07)), y, -0.0200) for y in np.linspace(0.1050, 0.1840, 9)], 0.0010, 6), blue, None, 0.6, 80)
        for y in np.linspace(0.112, 0.178, 6):
            p.add(rivet((s * (0.0576 + 0.0022 * min(1, (y - 0.103) / 0.07)), y, -0.0270), (s, 0, 0), 0.0018, 0.0010), brass(), None, 0.7)
    # chest plate
    F = 0.0438
    ch = plate(rrect(0.0860, 0.0680, 0.0080, 6, 0, 0.1470), 0.0024, (0, 0, F), "xy", 0.0009, res=3)
    p.add(ch, cream(chips=0.8, edge_d=0.0011), None, 1.4)
    p.add(plate(rrect(0.0800, 0.0620, 0.0055, 6, 0, 0.1470), 0.0003, (0, 0, F + 0.00125), "xy", 0, [rrect(0.0782, 0.0602, 0.0046, 6, 0, 0.1470)]), red(chips=0), None, 1.4)
    Z = F + 0.0012
    for x in (-0.0375, 0.0375):
        for y in (0.1185, 0.1755):
            p.add(screw((x, y, Z), (0, 0, 1), 0.0022, 0.0009), brass())
    # heart lamp
    hx, hy = -0.0190, 0.1575
    p.add(place(plate(heart(0.0144), 0.0026, plane="xy", bevel=0.0009, holes=[heart(0.0112)], res=2), (hx, hy, Z + 0.0009)), brass_bright(), None, 1.2)
    p.add(place(plate(heart(0.0117), 0.0040, plane="xy", bevel=0.0018, res=3), (hx, hy, Z + 0.0012)), kanal_glas(), sharp=70)
    # gauge
    gx, gy = 0.0185, 0.1565
    p.add(lathe([(0.0134, 0.0010), (0.0160, -0.0004), (0.0160, 0.0022, 0.0009), (0.0147, 0.0032, 0.0008), (0.0135, 0.0026, 0.0004), (0.0134, 0.0010)], (gx, gy, Z), (0, 0, 1), 48, 3), brass_bright(), sharp=35)
    p.add(print_uv(cyl(0.0137, 0.0008, (gx, gy, Z), (0, 0, 1), 0, 40), (gx, gy, 0), (1, 0, 0), (0, 1, 0), 0.0274, 0.0274), printed("mut", gauge(), 0.35), None, 2.2)
    # buttons, name plate, star
    for k, m in enumerate((red(chips=0), mustard(chips=0), petrol(chips=0))):
        x = -0.0300 + k * 0.0105
        p.add(lathe([(0, 0), (0.0044, 0), (0.0044, 0.0010, 0.0004), (0, 0.0010)], (x, 0.1330, Z), (0, 0, 1), 24), brass_bright())
        p.add(lathe([(0, 0), (0.0033, 0), (0.0033, 0.0030, 0.0010), (0, 0.0034)], (x, 0.1330, Z), (0, 0, 1), 24), m)
    p.add(plate(rrect(0.0260, 0.0096, 0.0020), 0.0010, (-0.0195, 0.1210, Z + 0.0003), "xy", 0.0003), brass(), None, 1.4)
    p.add(text("HUGO", 0.0075, (-0.0195, 0.1210, Z + 0.0009), "xy", 0.0002, spacing=1.15), paint("gravur", (0.02, 0.012, 0.008)), None, 1.4)
    star_plate(p, (0.0190, 0.1270, Z + 0.0005), (0, 0, 1), r=0.0100)
    # shoulders and neck
    for s in (-1, 1):
        p.add(lathe([(0, 0), (0.0125, 0, 0.0010), (0.0125, 0.0020, 0.0010), (0.0090, 0.0026), (0.0090, 0.0040), (0, 0.0040)], (s * 0.0590, 0.1740, 0), (s, 0, 0), 32), brass())
    p.add(lathe([(0, 0), (0.0260, 0, 0.0008), (0.0260, 0.0024, 0.0010), (0.0215, 0.0032), (0, 0.0032)], (0, 0.1985, 0), seg=44), brass_bright())
    p.add(bellows((0, 0.2010, 0), (0, 1, 0), 0.0180, 3, 0.0042, 0.0020), nickel(), sharp=40)
    # back: key bearing, maker's plate, slots
    p.add(lathe([(0, 0), (0.0130, 0, 0.0008), (0.0130, 0.0016, 0.0007), (0.0060, 0.0022), (0, 0.0022)], (0, 0.1550, -0.0435), (0, 0, -1), 32), brass())
    for k in range(4):
        p.add(box((0.0340 - 0.003 * k, 0.0018, 0.0010), (0, 0.1290 - k * 0.0055, -0.0428), 0.0005, 1), blued())
    p.add(place(lathe([(0, 0), (0.0068, 0), (0.0068, 0.0030, 0.0006), (0.0046, 0.0036), (0.0040, 0.0052, 0.0008), (0, 0.0052)], (0, 0, 0), (0, 0, -1), 6, 2), (0, 0.0905, -0.0420)), brass(), sharp=20)


def head(p):
    K = "kopf"
    shell = cream(chips=1.6, edge_d=0.004)
    p.add(skin([(0.2085, 0.0640, 0.0460, 0.018), (0.2100, 0.0780, 0.0600, 0.021), (0.2140, 0.0855, 0.0665, 0.022), (0.2200, 0.0880, 0.0690, 0.0225), (0.2620, 0.0880, 0.0690, 0.0225), (0.2690, 0.0845, 0.0655, 0.0225), (0.2745, 0.0750, 0.0560, 0.022), (0.2775, 0.0560, 0.0380, 0.0185), (0.2785, 0.0300, 0.0200, 0.0098)]), shell, K, 1.3, 50)
    p.add(skin([(0.2635, 0.0884, 0.0694, 0.0227), (0.2640, 0.0900, 0.0710, 0.0232), (0.2662, 0.0900, 0.0710, 0.0232), (0.2667, 0.0876, 0.0686, 0.0227)]), red(chips=1.2), K, 0.8, 50)
    for s in (-1, 1):
        # eye sockets, glass eyes
        x, y, z = s * EYE[0], EYE[1], EYE[2]
        p.add(lathe([(ER - 0.0002, 0.0010), (ER + 0.0046, 0), (ER + 0.0046, 0.0024, 0.0012), (ER + 0.0030, 0.0040, 0.0012), (ER + 0.0014, 0.0036, 0.0006), (ER + 0.0012, 0.0010)], (x, y, 0.0338), (0, 0, 1), 52, 3), brass_bright(), K, 1.2, 40)
        t = np.linspace(math.radians(8), math.pi / 2, 12)
        e = lathe([(ER * math.cos(a), ER * math.sin(a)) for a in t[:-1]] + [(0, ER)], (x, y, z), (0, 0, 1), 44, 0)
        p.add(flat_uv(e, (x, y), 2 * ER), raw("auge", (0.05, 0.03, 0.02), 0.04, coat=1.0), K, sharp=80)
        # ears: brass bolt with a red cap
        p.add(lathe([(0, 0), (0.0115, 0, 0.0008), (0.0115, 0.0022, 0.0010), (0.0070, 0.0030), (0.0070, 0.0062, 0.0008), (0, 0.0062)], (s * 0.0435, 0.2440, 0), (s, 0, 0), 32), brass(), K)
        p.add(lathe([(0, 0), (0.0085, 0, 0.0006), (0.0085, 0.0016, 0.0010), (0.0050, 0.0050, 0.003), (0, 0.0062)], (s * 0.0490, 0.2440, 0), (s, 0, 0), 28, 4), red(chips=1.0), K)
        # painted cheeks
        p.add(plate(circle(0.0060, 32), 0.0003, (s * 0.0280, 0.2235, 0.0346), "xy", 0), paint("baeckchen", (0.62, 0.12, 0.07), 0.42), K, 1.4)
        for q in (-0.0200, 0.0200):
            p.add(rivet((s * 0.0440, 0.2170, q), (s, -0.2, 0), 0.0016, 0.0009), brass(), K, 0.7)
    # nose and mouth: a grille with a slight smile
    p.add(lathe([(0, 0), (0.0040, 0, 0.0004), (0.0034, 0.0030, 0.0014), (0, 0.0044)], (0, 0.2372, 0.0342), (0, 0, 1), 24), red(chips=0.6), K, 1.2)
    up = lambda x: 0.2215 + 5.2 * x * x
    n = 17
    xs = np.linspace(-0.0180, 0.0180, n)
    outline = [(x, up(x) - 0.0046 * math.sqrt(max(0.0, 1 - (x / 0.0186) ** 4))) for x in xs] + [(x, up(x) + 0.0046 * math.sqrt(max(0.0, 1 - (x / 0.0186) ** 4))) for x in xs[::-1]]
    p.add(plate(outline, 0.0006, (0, 0, 0.0346), "xy", 0.0001), blued(), K, 1.3)
    p.add(tube([(x, y, 0.0350) for x, y in outline], 0.0011, 8, closed=True), brass_bright(), K, 1.0, 80)
    for x in np.linspace(-0.0125, 0.0125, 6):
        p.add(tube([(x, up(x) - 0.0044, 0.0350), (x, up(x), 0.0356), (x, up(x) + 0.0044, 0.0350)], 0.0007, 6), brass_bright(), K, 0.8, 80)
    # antenna
    p.add(lathe([(0, 0), (0.0090, 0, 0.0008), (0.0080, 0.0022, 0.0010), (0.0035, 0.0036, 0.001), (0, 0.0036)], (0, 0.2780, 0), seg=28), brass(), K)
    sp = [(0.0026 * math.cos(a), 0.2812 + 0.0010 * a / (2 * math.pi) * 1.55, 0.0026 * math.sin(a)) for a in np.linspace(0, 2 * math.pi * 6, 80)]
    p.add(tube(sp, 0.0005, 6), steel(), K, 0.6, 80)
    p.add(lathe([(0, -0.0046)] + [(0.0046 * math.cos(a), 0.0046 * math.sin(a)) for a in np.linspace(-1.35, 1.35, 11)] + [(0, 0.0046)], (0, 0.2945, 0), seg=24, fil=0), raw("antenne", (0.35, 0.04, 0.03), 0.1, coat=1.0), K, sharp=80)
    p.pivot(K, (0, 0.2085, 0))

    # lids: half domes in one node, both turn about the common axis of the eyes. Modelled open (dome upwards).
    L = "lider"
    for s in (-1, 1):
        R = ER + 0.0010
        t = np.linspace(-0.10, math.pi / 2, 12)
        pr = [((R - 0.0007) * math.cos(a), (R - 0.0007) * math.sin(a)) for a in t[::-1]] + [(R * math.cos(a), R * math.sin(a)) for a in t]
        pr[0], pr[-1] = (0, R - 0.0007), (0, R)
        p.add(lathe(pr, (s * EYE[0], EYE[1], EYE[2]), (0, 1, 0), 40, 0), petrol(chips=0), L, 1.0, 60)                 # thin sheet: worn edges would take all of it
        p.add(ring(R + 0.0002, 0.0007, (s * EYE[0], EYE[1] - 0.0012, EYE[2]), (0, 1, 0), 44, 6), brass_bright(), L, 0.8)
    p.pivot(L, (0, EYE[1], EYE[2]), K)


def arm(p, s):
    A = "arm_l" if s < 0 else "arm_r"
    x = s * 0.0700
    p.add(lathe([(0, -0.0100), (0.0070, -0.0088, 0.003), (0.0104, -0.0030, 0.004), (0.0104, 0.0030, 0.004), (0.0070, 0.0088, 0.003), (0, 0.0100)], (x, 0.1740, 0), (1, 0, 0), 32, 5), red(chips=1.2), A)
    p.add(lathe([(0, 0), (0.0032, 0), (0.0032, 0.0014, 0.0004), (0, 0.0016)], (x + s * 0.0098, 0.1740, 0), (s, 0, 0), 6, 2), brass(), A, sharp=20)
    p.add(bellows((x, 0.1660, 0), (0, -1, 0), 0.0078, 7, 0.0056, 0.0014), nickel(), A, 1.0, 40)
    p.add(lathe([(0, 0), (0.0090, 0, 0.0008), (0.0104, 0.0120, 0.002), (0.0104, 0.0170, 0.0008), (0, 0.0170)], (x, 0.1275, 0), (0, -1, 0), 32), petrol(chips=1.4), A)
    p.add(lathe([(0, 0), (0.0108, 0, 0.0006), (0.0108, 0.0022, 0.0006), (0, 0.0022)], (x, 0.1115, 0), (0, -1, 0), 32), brass_bright(), A)
    # gripper: an open ring that looks forward and down
    c = []
    for a in np.linspace(math.radians(118), math.radians(422), 26):
        c.append((x, 0.0985 + 0.0098 * math.sin(a), 0.0012 + 0.0098 * math.cos(a)))
    c = [(q[0], 2 * 0.0985 - q[1], q[2]) for q in c]                 # opening at the bottom
    shape = [(-0.0026, -0.0055), (0.0010, -0.0055), (0.0020, -0.0045), (0.0020, 0.0045), (0.0010, 0.0055), (-0.0026, 0.0055)]
    p.add(tube(c, 1.0, shape=[(a * 0.9, b) for a, b in shape]), red(chips=1.3), A, 1.0, 50)
    p.pivot(A, (x, 0.1740, 0))


def key(p):
    S = "schluessel"
    zb = -0.0450
    p.add(cyl(0.0030, 0.0110, (0, 0.1550, zb), (0, 0, -1), 0.0004, 16), steel(), S)
    p.add(lathe([(0, 0), (0.0052, 0), (0.0052, 0.0030, 0.0006), (0, 0.0030)], (0, 0.1550, zb - 0.0060), (0, 0, -1), 20), brass_bright(), S)
    w = fillet([(-0.0040, -0.0022, 0.001), (0.0040, -0.0022, 0.001), (0.0100, -0.0100, 0.006), (0.0220, -0.0100, 0.0095), (0.0220, 0.0100, 0.0095), (0.0100, 0.0100, 0.006), (0.0040, 0.0060, 0.002), (-0.0040, 0.0060, 0.002), (-0.0100, 0.0100, 0.006), (-0.0220, 0.0100, 0.0095), (-0.0220, -0.0100, 0.0095), (-0.0100, -0.0100, 0.006)], 6, True)
    holes = [circle(0.0048, 22, sx * 0.0150, 0) for sx in (-1, 1)]
    # wings stand in the x-z plane, squeezed so that the key stays short
    w = [(a, b * 0.62) for a, b in w]
    holes = [[(a, b * 0.62) for a, b in h] for h in holes]
    p.add(place(plate(w, 0.0024, plane="xz", bevel=0.0008, holes=holes), (0, 0.1550, zb - 0.0115)), brass_bright(), S)
    p.pivot(S, (0, 0.1550, zb))


def build():
    p = Part("roboter", 2048)
    p.cull = True
    p.apart = ("lider",)                                            # they rest inside the head and would come out black
    body(p)
    head(p)
    for s in (-1, 1):
        arm(p, s)
    key(p)
    p.finish()


def awake(o):
    e = bpy.data.materials["auge"].node_tree.nodes["Principled BSDF"]
    e.inputs["Emission Color"].default_value = (1, 0.50, 0.10, 1)
    e.inputs["Emission Strength"].default_value = 2.5
    for x in o.values():
        x.rotation_mode = "XYZ"
    o["lider"].rotation_euler.x = math.radians(-8)
    o["arm_l"].rotation_euler.x = math.radians(-150)
    o["kopf"].rotation_euler.y = math.radians(-6)


def asleep(o):
    for x in o.values():
        x.rotation_mode = "XYZ"
    o["lider"].rotation_euler.x = math.radians(68)
    o["kopf"].rotation_euler.x = math.radians(12)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:]]
    if not a or "build" in a:
        build()
    if not a or "preview" in a:
        preview("roboter", views=((24, 76), (-38, 70)), glow=2.0, pose=awake)
        preview("roboter", views=((0, 82), (150, 68)), glow=0.0, pose=asleep, tag="_schlaf")
