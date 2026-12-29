"""Laser: laboratory instrument from the early sixties. Ruby rod behind a porthole, cooling fins, ruby lens in a brass snout."""
from c_kit import *

Y = 0.095


def tube_x(stations, grain=0):
    """stations = [(x, width, height, corner radius)] around the optical axis."""
    return loft([[(x, Y + b, a) for a, b in rrect(w, h, r, 7)] for x, w, h, r in stations], grain)


def sign():
    n = 512 * 3
    im, d = canvas(512, (214, 158, 46))
    ink = (30, 24, 20)
    m = n * 0.5
    # star burst with beam in a triangle on the left; the sign is 3:1, so all x are squeezed by three
    q = lambda x, y: ((x + 0.06) * n / 3, y * n)
    d.polygon([q(0.50, 0.12), q(0.93, 0.86), q(0.07, 0.86)], fill=ink)
    d.polygon([q(0.50, 0.25), q(0.82, 0.80), q(0.18, 0.80)], fill=(214, 158, 46))
    cx, cy = 0.46, 0.60
    for k in range(12):
        a = 2 * math.pi * k / 12
        r = 0.15 if k % 2 else 0.11
        d.line([q(cx, cy), q(cx + r * math.cos(a), cy + r * math.sin(a))], fill=ink, width=int(n * 0.007))
    d.ellipse([*q(cx - 0.045, cy - 0.045), *q(cx + 0.045, cy + 0.045)], fill=ink)
    d.line([q(cx, cy), q(0.72, cy)], fill=ink, width=int(n * 0.016))
    im = im.resize((n * 3, n), Image.LANCZOS)
    from PIL import ImageDraw
    d = ImageDraw.Draw(im)
    d.rectangle([n * 0.03, n * 0.03, n * 2.97, n * 0.97], outline=ink, width=int(n * 0.014))
    d.text((n * 1.96, n * 0.35), "SCHAU NICHT", font=font(n * 0.24), fill=ink, anchor="mm")
    d.text((n * 1.96, n * 0.67), "IN DEN STRAHL", font=font(n * 0.24), fill=ink, anchor="mm")
    f = WORK / "druck_laserschild.png"
    im.resize((1024, 341), Image.LANCZOS).save(f)
    return f


def build():
    p = Part("laser", 2048, 1024)
    p.cull = True
    crinkle = black(rough=0.46, orange=0.00016, chips=1.4)
    # bench
    p.add(loft([at_y(rrect(a, b, r, 6), y) for y, a, b, r in ((0.0030, 0.1760, 0.0660, 0.008), (0.0045, 0.1795, 0.0695, 0.009), (0.0140, 0.1800, 0.0700, 0.009), (0.0160, 0.1760, 0.0660, 0.008), (0.0170, 0.1680, 0.0580, 0.006),
                                                              (0.0420, 0.1640, 0.0540, 0.006), (0.0440, 0.1680, 0.0580, 0.006), (0.0550, 0.1690, 0.0590, 0.006), (0.0565, 0.1670, 0.0570, 0.005))]), crinkle, sharp=35)
    feet(p, [(x, z) for x in (-0.076, 0.076) for z in (-0.024, 0.024)], 0.008, 0.004)
    for x in (-0.078, 0.078):
        for z in (-0.024, 0.024):
            p.add(screw((x, 0.0163, z), r=0.0034), brass())
    # cradles
    for x in (-0.066, 0.052):
        c = [(-0.031, -0.0415, 0.002), (0.031, -0.0415, 0.002), (0.036, -0.030, 0.006), (0.0300, -0.0250, 0.002), (-0.0300, -0.0250, 0.002), (-0.036, -0.030, 0.006)]
        p.add(place(plate(fillet(c, 4, True), 0.0120, plane="zy", bevel=0.0012), (x, Y, 0)), brass())
    # housing: rear cap, ribbed lamp chamber, front tube
    w = 0.0790
    p.add(tube_x([(-0.1000, 0.052, 0.052, 0.018), (-0.0985, 0.062, 0.062, 0.022), (-0.0940, 0.0700, 0.0700, 0.025), (-0.0850, 0.0745, 0.0745, 0.026), (-0.0720, 0.0750, 0.0750, 0.026)]), crinkle, sharp=40)
    p.add(tube_x([(-0.0720, 0.0715, 0.0715, 0.025), (-0.0100, 0.0715, 0.0715, 0.025)]), nickel(), None, 0.7)
    for k in range(9):
        x = -0.0690 + k * 0.0070
        p.add(tube_x([(x, w - 0.0016, w - 0.0016, 0.0265), (x + 0.0007, w, w, 0.027), (x + 0.0021, w, w, 0.027), (x + 0.0028, w - 0.0016, w - 0.0016, 0.0265)]), nickel(), None, 0.6, 50)
    p.add(tube_x([(-0.0085, 0.0750, 0.0750, 0.026), (-0.0075, 0.0765, 0.0765, 0.0265), (0.0600, 0.0765, 0.0765, 0.0265), (0.0615, 0.0750, 0.0750, 0.026)]), petrol(chips=1.7), sharp=40)
    for x in (-0.0085, 0.0590):
        p.add(tube_x([(x, 0.0765, 0.0765, 0.0265), (x + 0.0006, 0.0786, 0.0786, 0.0270), (x + 0.0030, 0.0786, 0.0786, 0.0270), (x + 0.0036, 0.0765, 0.0765, 0.0265)]), brass_bright(), sharp=50)
    p.add(tube_x([(0.0615, 0.0740, 0.0740, 0.026), (0.0660, 0.0735, 0.0735, 0.026), (0.0735, 0.0640, 0.0640, 0.024), (0.0770, 0.0540, 0.0540, 0.022)]), petrol(chips=1.7), sharp=40)
    # snout and lens
    p.add(lathe([(0, -0.0010), (0.0275, -0.0010), (0.0275, 0.0030, 0.0010), (0.0225, 0.0045, 0.002), (0.0205, 0.0070, 0.002), (0.0205, 0.0180, 0.001), (0.0222, 0.0190, 0.0008), (0.0222, 0.0228, 0.0010), (0.0175, 0.0232, 0.0006), (0.0128, 0.0200), (0, 0.0200)],
                (0.0762, Y, 0), (1, 0, 0), 64, 4), brass_bright(), sharp=28)
    for k in range(36):
        p.add(place(place(box((0.0080, 0.0012, 0.0016), (0, 0, 0), 0.0003, 1), (0.0888, 0.0206, 0)), (0, Y, 0), ("x", 10 * k)), brass(), None, 0.6)
    linse = raw("linse", (0.30, 0.006, 0.012), 0.05, coat=1.0)
    p.add(lathe([(0.0129, 0), (0.0120, 0.0016), (0.0095, 0.0029), (0.0060, 0.0038), (0, 0.0042)], (0.0950, Y, 0), (1, 0, 0), 48, 0), linse, sharp=80)
    # porthole with the ruby rod
    px, pz = 0.0260, 0.0380
    p.add(lathe([(0.0105, 0.0010), (0.0165, -0.0010), (0.0165, 0.0020, 0.0010), (0.0140, 0.0034, 0.0010), (0.0112, 0.0030, 0.0006), (0.0105, 0.0010)], (px, Y, pz - 0.0004), (0, 0, 1), 44, 3), brass_bright(), sharp=35)
    p.add(cyl(0.0110, 0.0008, (px, Y, pz - 0.0004), (0, 0, 1), 0, 32), blued())
    p.add(place(lathe([(0, -0.0098), (0.0026, -0.0098, 0.0006), (0.0026, 0.0098, 0.0006), (0, 0.0098)], (0, 0, 0), (1, 0, 0), 16), (px, Y, pz + 0.0004)), linse)
    h = [(px - 0.0085 + 0.017 * t, Y + 0.0043 * math.cos(2 * math.pi * 5 * t), pz + 0.0005 + max(-0.0006, 0.0022 * math.sin(2 * math.pi * 5 * t))) for t in np.linspace(0, 1, 70)]
    p.add(tube(h, 0.00065, 6), porcelain(), sharp=80)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        p.add(rivet((px + 0.0153 * math.cos(a), Y + 0.0153 * math.sin(a), pz + 0.0018), (0, 0, 1), 0.0012, 0.0006), steel())
    # warning sign on both flanks of the bench
    for s in (-1, 1):
        o = print_uv(plate(rrect(0.0660, 0.0220, 0.0015), 0.0012, (0, 0, 0), "xy", 0.0003), (0, 0, 0), (1, 0, 0), (0, 1, 0), 0.0660, 0.0220)
        o = place(place(o, (0, 0, 0.0284), ("x", -4.6)), rot=("y", 0 if s > 0 else 180))      # the flanks lean inwards
        p.add(place(o, (0.0400, 0.0295, 0)), printed("schild", sign(), 0.35), None, 2.2)
        for x in (0.0098, 0.0702):
            p.add(rivet((x, 0.0295, s * 0.0289), (0, 0, s), 0.0012, 0.0006), brass())
    # controls: lamp, rotary switch, meter
    jewel(p, (-0.0120, 0.0295, 0.0268), (0, 0, 1), 0.0054)
    G = (-0.0420, 0.0295, 0.0268)
    p.add(lathe([(0, 0), (0.0118, 0), (0.0118, 0.0024, 0.0008), (0.0102, 0.0032, 0.0006), (0.0098, 0.0020), (0, 0.0020)], G, (0, 0, 1), 40), brass_bright(), sharp=28)
    p.add(cyl(0.0097, 0.0004, (G[0], G[1], G[2] + 0.0018), (0, 0, 1), 0, 32), cream(chips=0), None, 2.0)
    ink = paint("farbe_dunkel", (0.028, 0.02, 0.016), 0.4)
    for k in range(9):
        a = math.radians(150 - 15 * k)
        o = box((0.0022 if k % 2 == 0 else 0.0013, 0.0004, 0.0002), (0.0080, 0, 0), 0)
        p.add(place(o, (G[0], G[1] - 0.0030, G[2] + 0.0023), ("z", math.degrees(a))), red(chips=0) if k > 5 else ink, None, 2.0)
    p.add(place(box((0.0105, 0.0004, 0.0003), (0.0040, 0, 0), 0), (G[0], G[1] - 0.0030, G[2] + 0.0026), ("z", 60)), ink, None, 2.0)
    p.add(lathe([(0, 0), (0.0070, 0, 0.0006), (0.0062, 0.0066, 0.0014), (0, 0.0072)], (-0.0660, 0.0295, 0.0268), (0, 0, 1), 12, 3), bakelite(), sharp=25)
    p.add(box((0.0010, 0.0050, 0.0010), (-0.0660, 0.0328, 0.0340), 0.0003), brass_bright())
    # rear: handle bar and connection
    p.add(lathe([(0, 0), (0.0170, 0, 0.001), (0.0170, 0.0018, 0.0006), (0, 0.0018)], (-0.0996, Y, 0), (-1, 0, 0), 40), brass())
    socket(p, (-0.0885, 0.0095, 0), (-1, 0, 0), 0.0050)
    pts = spline([(-0.0800, 0.0560, -0.0140), (-0.0920, 0.0480, -0.0140), (-0.0960, 0.0640, -0.0120), (-0.0990, 0.0860, -0.0080)], 24)
    p.add(tube(pts, 0.0026, 8, chart=9), kanal_stoff(), sharp=70)
    p.finish()


def pose(o):
    b = bpy.data.materials["linse"].node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = (1, 0.02, 0.02, 1)
    b.inputs["Emission Strength"].default_value = 4


if __name__ == "__main__":
    main(build, "laser", views=((30, 66), (-35, 70)), glow=2, pose=pose)
