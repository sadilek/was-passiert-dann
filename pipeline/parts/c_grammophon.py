"""Grammophon: walnut case, large fluted horn (red outside, gilded inside), record and tone arm as separate nodes."""
from c_kit import *

ZR = 0.01                                # centre of the record
PIV = (0.0, 0.1700, -0.1350)             # tone arm bearing


def label():
    n = 700 * 3
    im, d = canvas(700, (150, 34, 28))
    c, gold, dark = n / 2, (226, 176, 92), (40, 12, 10)
    for r, w in ((0.485, 0.008), (0.462, 0.003), (0.13, 0.003)):
        d.ellipse([c - r * n, c - r * n, c + r * n, c + r * n], outline=gold, width=int(w * n))
    for k in range(24):                                             # rays of a rising sun in the upper half
        a = math.pi * (k + 0.5) / 24
        if k % 2 == 0:
            continue
        p = [(c + math.cos(a + e) * r * n, c - math.sin(a + e) * r * n) for r, e in ((0.16, -0.03), (0.445, -0.045), (0.445, 0.045), (0.16, 0.03))]
        d.polygon(p, fill=(176, 58, 38))
    d.text((c, n * 0.235), "MORGENROT", font=font(n * 0.085), fill=gold, anchor="mm")
    d.text((c, n * 0.690), "Was passiert dann?", font=font(n * 0.074), fill=gold, anchor="mm")
    d.text((c, n * 0.775), "Foxtrott", font=font(n * 0.052), fill=gold, anchor="mm")
    d.text((n * 0.205, c), "78", font=font(n * 0.07), fill=gold, anchor="mm")
    d.text((n * 0.795, c), "UpM", font=font(n * 0.055), fill=gold, anchor="mm")
    return save_print(im, "etikett")


def horn_point(t, a, off=0.0):
    """Surface of the horn: t 0 (throat) … 1 (rim), a = angle. Axis +Y, bent towards the rear at the throat."""
    n = 10
    f = (a / (2 * math.pi) * n) % 1.0
    petal = abs(math.sin(math.pi * f)) ** 0.62                      # 0 in the creases, 1 in the middle of a petal
    k = max(0.0, (t - 0.18) / 0.82)
    r = 0.0115 + 0.0300 * t + 0.0690 * t ** 3.4
    r *= 1 + (petal - 0.62) * 0.13 * k ** 1.4
    r = r - off
    h = 0.222 * t ** 0.92 + 0.010 * (petal - 0.5) * k ** 5 - 0.008 * k ** 9
    return np.array([r * math.cos(a), h, -r * math.sin(a)])


def horn(p):
    tilt = math.radians(15)
    ax = Vector((0, math.sin(tilt), math.cos(tilt)))
    apex = Vector((0, 0.3, 0)) - ax * 0.1130
    q = Vector((0, 1, 0)).rotation_difference(ax).to_matrix().to_4x4()
    m = Matrix.Translation(apex) @ q @ Matrix.Rotation(math.radians(18), 4, "Y")
    outer = lambda u, v: horn_point(u, v * 2 * math.pi)
    inner = lambda u, v: horn_point(u, (1 - v) * 2 * math.pi, 0.0011)
    # split into two shells of one skin each so that both sides can have their own material
    for fn, mat, dens in ((outer, red(chips=0), 0.75), (inner, metal("gold_innen", (0.86, 0.58, 0.20), 0.24, edge=1.1, tarnish=0.35, dark=(0.10, 0.045, 0.012), dull=0.18, grime=1.2), 0.55)):
        o = sheet(fn, 30, 121, 0.0002)
        o.data.transform(m)
        p.add(o, mat, None, dens, 75)
    rim = [tuple(horn_point(1.0, a) * 1.0) for a in np.linspace(0, 2 * math.pi, 120, endpoint=False)]
    o = tube(rim, 0.0017, 6, closed=True)
    o.data.transform(m)
    p.add(o, brass_bright(), None, 0.8, 80)
    # gold lines on the outside of the creases
    for k in range(10):
        a = 2 * math.pi * k / 10
        line = [tuple(horn_point(t, a) + np.array([math.cos(a), 0, -math.sin(a)]) * 0.0003) for t in np.linspace(0.24, 0.985, 18)]
        o = tube(line, 0.0008, 4)
        o.data.transform(m)
        p.add(o, brass_bright(), None, 0.5, 80)
    # elbow from the bracket into the throat
    a, b = Vector((0, 0.2100, -0.1350)), apex
    path = spline([tuple(a), (0, 0.2380, -0.1350), (0, 0.2580, -0.1290), tuple(b + ax * -0.0060), tuple(b + ax * 0.0060)], 30)
    p.add(tube(path, np.linspace(0.0100, 0.0118, len(path)), 28), brass_bright(), None, 0.9, 80)
    for t, r in ((0.004, 0.0140), (0.013, 0.0136)):
        p.add(place(lathe([(0.009, 0), (r, 0, 0.0010), (r, 0.0050, 0.0010), (0.009, 0.0050)], (0, 0, 0), ax, 36), tuple(b + ax * t)), brass(), None, 0.8)
    for s in (-1, 1):
        p.add(place(lathe([(0, 0), (0.0036, 0), (0.0036, 0.0026, 0.0006), (0, 0.0030)], (0, 0, 0), (s, 0, 0), 12, 2), tuple(b + ax * 0.0105 + Vector((s * 0.0132, 0, 0)))), steel(), sharp=25)


def case(p):
    w = wood(size=0.42)
    p.add(loft([at_y(rrect(2 * a, 2 * a, r, 5), y) for y, a, r in ((0.0050, 0.1470, 0.006), (0.0065, 0.1495, 0.007), (0.0170, 0.1500, 0.007), (0.0195, 0.1485, 0.007), (0.0215, 0.1450, 0.006), (0.0260, 0.1425, 0.005), (0.0300, 0.1415, 0.004))], caps=False), w, None, 0.9, 32)
    p.add(loft([at_y(rrect(0.2790, 0.2790, 0.004, 3), y) for y in (0.0290, 0.1170)], caps=False), w, None, 1.0)
    p.add(loft([at_y(rrect(2 * a, 2 * a, r, 5), y) for y, a, r in ((0.1140, 0.1410, 0.004), (0.1165, 0.1425, 0.005), (0.1190, 0.1470, 0.006), (0.1215, 0.1488, 0.007), (0.1240, 0.1500, 0.007), (0.1330, 0.1500, 0.007), (0.1365, 0.1480, 0.006), (0.1385, 0.1440, 0.005))], caps=False), w, None, 0.9, 32)
    feet(p, [(x, z) for x in (-0.125, 0.125) for z in (-0.125, 0.125)], 0.014, 0.0055)
    # framed panels, corner beads
    for k in range(4):
        r = ("y", 90 * k)
        panel = plate(rrect(0.2180, 0.0600, 0.003, 4, 0, 0.0730), 0.0060, (0, 0, 0.1400), "xy", 0.0028, grain=0, res=3)
        p.add(place(panel, rot=r), wood("walnut_veneer", 0.30, (0.92, 0.70, 0.52), name="fuellung"), None, 1.0)
        fr = plate(rrect(0.2360, 0.0760, 0.004, 4, 0, 0.0730), 0.0050, (0, 0, 0.1405), "xy", 0.0016, [rrect(0.2230, 0.0640, 0.003, 4, 0, 0.0730)], res=2)
        p.add(place(fr, rot=r), wood(size=0.42), None, 0.9)
        p.add(place(tube([(x, y, 0.1405) for x, y in rrect(0.2210, 0.0620, 0.003, 3, 0, 0.0730)], 0.0010, 6, closed=True), rot=r), brass_bright(), None, 0.6)
        col = lathe([(0, 0.0290), (0.0070, 0.0290, 0.001), (0.0070, 0.0330, 0.001), (0.0052, 0.0350, 0.001), (0.0060, 0.0730, 0.06), (0.0052, 0.1100, 0.001), (0.0070, 0.1120, 0.001), (0.0070, 0.1160, 0.001), (0, 0.1160)], seg=24, fil=4, grain="axis")
        p.add(place(place(col, (0.1395, 0, 0.1395)), rot=r), black(chips=0.8), None, 0.8)
        for y in (0.0340, 0.1110):
            p.add(place(place(ring(0.0062, 0.0011, seg=24, sides=6), (0.1395, y, 0.1395)), rot=r), brass_bright(), None, 0.6)
    # front: star, lamp, sound of the maker
    star_plate(p, (0, 0.0770, 0.1433), (0, 0, 1), r=0.0170)
    p.add(plate(rrect(0.0560, 0.0105, 0.0052), 0.0010, (0, 0.0505, 0.1434), "xy", 0.0003), brass(), None, 1.4)
    p.add(text("MORGENROT", 0.0066, (0, 0.0505, 0.1440), "xy", 0.0002, spacing=1.1), paint("gravur", (0.02, 0.012, 0.008)), None, 1.4)
    jewel(p, (0.0850, 0.0730, 0.1430), (0, 0, 1), 0.0070)
    p.add(lathe([(0, 0), (0.0098, 0, 0.001), (0.0085, 0.0070, 0.0014), (0, 0.0076)], (-0.0850, 0.0730, 0.1428), (0, 0, 1), 14, 3), bakelite(), sharp=25)
    p.add(box((0.0012, 0.0070, 0.0012), (-0.0850, 0.0775, 0.1502), 0.0003), brass_bright())
    socket(p, (0.0900, 0.0400, -0.1395), (0, 0, -1), 0.0060)
    # motor board in dark felt, with brass edge
    p.add(plate(rrect(0.2860, 0.2860, 0.004, 4), 0.0020, (0, 0.1386, 0), "xz", 0.0006, [circle(0.1150, 64, 0, -ZR)]), felt("filzplatte", (0.020, 0.045, 0.030)), None, 0.6)
    p.add(tube(at_y(rrect(0.2870, 0.2870, 0.004, 4), 0.1390), 0.0012, 6, closed=True), brass_bright(), None, 0.5)
    for x, z in ((0.132, 0.132), (-0.132, 0.132), (0.132, -0.132), (-0.132, -0.132)):
        p.add(screw((x, 0.1398, z), r=0.0040), brass())
    # crank
    y, z = 0.0730, 0.0300
    p.add(lathe([(0, 0), (0.0130, 0, 0.001), (0.0130, 0.0024, 0.001), (0.0060, 0.0034), (0.0060, 0.0060, 0.0008), (0, 0.0060)], (0.1425, y, z), (1, 0, 0), 36), brass())
    p.add(cyl(0.0034, 0.0170, (0.1440, y, z), (1, 0, 0), 0.0004, 18), steel())
    crank = plate(fillet([(-0.0060, -0.0060, 0.006), (0.0060, -0.0060, 0.006), (0.0044, 0.0400, 0.02), (0.0050, 0.0650, 0.005), (-0.0050, 0.0650, 0.005), (-0.0044, 0.0400, 0.02)], 6, True), 0.0040, plane="zy", bevel=0.0012)
    p.add(place(place(crank, rot=("x", 118)), (0.1590, y, z)), nickel())
    d = Matrix.Rotation(math.radians(118), 3, "X") @ Vector((0, 0.0600, 0))
    p.add(lathe([(0, 0), (0.0046, 0, 0.001), (0.0066, 0.0080, 0.004), (0.0070, 0.0180, 0.004), (0.0050, 0.0250, 0.003), (0, 0.0262)], (0.1610, y + d.y, z + d.z), (1, 0, 0), 28, 4, "axis"), wood(size=0.22, tint=(0.40, 0.26, 0.20), rough=(0.25, 0.10)))
    # bracket behind the platter
    p.add(lathe([(0, 0.1385), (0.0215, 0.1385, 0.0015), (0.0215, 0.1425, 0.0015), (0.0140, 0.1450, 0.003), (0.0118, 0.1500, 0.002), (0.0118, 0.1580, 0.001), (0, 0.1580)], (0, 0, PIV[2]), seg=48), brass(), sharp=30)
    p.add(lathe([(0, 0.1820), (0.0125, 0.1820, 0.001), (0.0135, 0.1850, 0.001), (0.0118, 0.1880, 0.001), (0.0105, 0.2110), (0, 0.2110)], (0, 0, PIV[2]), seg=40), brass(), sharp=30)
    p.add(cyl(0.0060, 0.0300, (0, 0.1550, PIV[2]), bevel=0, seg=20), steel())


def record(p):
    N, y = "platte", 0.1480
    # platter with stroboscope dots, felt, record, label, spindle
    p.add(lathe([(0.1170, 0.1408), (0.1225, 0.1408, 0.001), (0.1245, 0.1420, 0.001), (0.1245, 0.1464, 0.001), (0.1225, 0.1476, 0.001), (0.1170, 0.1476)], (0, 0, ZR), seg=120), nickel(), N, 0.8, 30)
    for k in range(60):
        a = 2 * math.pi * k / 60
        p.add(place(place(box((0.0006, 0.0024, 0.0040), (0.1245, 0.1442, 0), 0), rot=("y", math.degrees(a))), (0, 0, ZR)), blued(), N, 0.5)
    r0, r1 = 0.0400, 0.1200
    vin = raw("vinyl", (0.012, 0.012, 0.013), 0.32)
    prof = [(r0 - 0.0010, y + 0.0014), (r1 - 0.0010, y + 0.0014), (r1, y + 0.0008), (r1 - 0.0006, y - 0.0002)]
    seg = 128
    verts, faces, uv = [], [], []
    for r, h in prof:
        verts += [(r * math.cos(2 * math.pi * i / seg), h, ZR - r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    for j in range(len(prof) - 1):
        for i in range(seg):
            i2 = (i + 1) % seg
            faces.append([j * seg + i, (j + 1) * seg + i, (j + 1) * seg + i2, j * seg + i2])
            rr = [(q[0] - r0) / (r1 - r0) for q in prof]
            uv += [(i / seg, rr[j]), (i / seg, rr[j + 1]), ((i + 1) / seg, rr[j + 1]), ((i + 1) / seg, rr[j])]
    me = bpy.data.meshes.new("vinyl")
    me.from_pydata(verts, [], faces)
    for n in ("A", "M"):
        me.uv_layers.new(name=n).data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    o = bpy.data.objects.new("vinyl", me)
    bpy.context.scene.collection.objects.link(o)
    if me.polygons[0].normal.y < 0:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
    p.add(o, vin, N, 1.0, 40)
    e = lathe([(r0, y), (r0, y + 0.0015, 0.0002), (0, y + 0.0015)], (0, 0, ZR), seg=72, fil=2)
    p.add(print_uv(e, (0, 0, ZR), (1, 0, 0), (0, 0, -1), 2 * r0, 2 * r0), printed("etikett", label(), 0.6), N, 1.5)
    p.add(lathe([(0, y), (0.0036, y), (0.0034, y + 0.0070, 0.0010), (0, y + 0.0085)], (0, 0, ZR), seg=20), brass_bright(), N)
    p.pivot(N, (0, y, ZR))


def tonearm(p):
    N = "tonarm"
    x, y, z = PIV
    p.add(lathe([(0, 0.1585), (0.0120, 0.1585, 0.001), (0.0130, 0.1620, 0.001), (0.0130, 0.1770, 0.001), (0.0120, 0.1815, 0.001), (0, 0.1815)], (x, 0, z), seg=40), brass_bright(), N, sharp=30)
    # modelled along +Z; the view swings it over the record
    path = spline([(0, y, z + 0.0040), (0, y + 0.0010, z + 0.0350), (0, y + 0.0060, z + 0.0900), (0, y + 0.0095, z + 0.1500), (0, y + 0.0080, z + 0.1900), (0, y + 0.0060, z + 0.2050)], 44)
    p.add(tube(path, np.interp(np.linspace(0, 1, len(path)), [0, 0.2, 1], [0.0080, 0.0068, 0.0050]), 20), nickel(), N, 1.0, 80)
    e = Vector((0, y + 0.0060, z + 0.2050))
    p.add(lathe([(0.003, 0), (0.0072, 0, 0.0008), (0.0072, 0.0070, 0.0008), (0.003, 0.0070)], tuple(e - Vector((0, 0, 0.0050))), (0, 0, 1), 28), brass_bright(), N)
    # sound box, tilted, with mica disc and needle
    c = e + Vector((0.0040, -0.0040, 0.0080))
    p.add(lathe([(0, 0), (0.0165, 0, 0.0010), (0.0178, 0.0030, 0.0015), (0.0178, 0.0068, 0.0010), (0.0160, 0.0080, 0.0008), (0.0148, 0.0064), (0, 0.0064)], tuple(c), (1, 0, 0), 48, 4), brass_bright(), N, 1.2, 30)
    p.add(cyl(0.0147, 0.0004, tuple(c + Vector((0.0062, 0, 0))), (1, 0, 0), 0, 36), paint("glimmer", (0.34, 0.26, 0.17), 0.22), N, 1.2)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        p.add(rivet(tuple(c + Vector((0.0078, 0.0166 * math.cos(a), 0.0166 * math.sin(a)))), (1, 0, 0), 0.0015, 0.0009), steel(), N)
    p.add(tube([tuple(c + Vector((0.0072, 0.0010, 0))), tuple(c + Vector((0.0086, -0.0080, 0.0010))), tuple(c + Vector((0.0070, -0.0165, 0.0020)))], 0.0009, 6), steel(), N)
    tip = Vector((c.x + 0.0060, 0.1497, c.z + 0.0040))
    p.add(tube([tuple(c + Vector((0.0070, -0.0155, 0.0020))), tuple(tip)], np.array([0.0011, 0.0003]), 8), steel(), N)
    p.pivot(N, PIV)
    print("[grammophon] Nadel bei", [round(v, 4) for v in tip])


def build():
    p = Part("grammophon", 2048)
    p.cull = True
    p.covers = ("platte",)
    p.apart = ("tonarm",)
    case(p)
    horn(p)
    record(p)
    tonearm(p)
    p.finish()


def pose(o):
    o["tonarm"].rotation_mode = "XYZ"
    o["tonarm"].rotation_euler.z = math.radians(24)


if __name__ == "__main__":
    main(build, "grammophon", views=((26, 68), (-140, 60)), glow=2, pose=pose)
