"""Ventilator: 1930s table fan. Petrol enamel, brass blades, wire guard with S-curved spokes."""
from c_kit import *

AX = 0.18


def blade(k, n=4):
    def f(u, v):
        r = 0.013 + u * 0.090
        half = math.radians(12 + 25 * math.sin(math.pi * (0.12 + 0.80 * u ** 0.85)) - 9 * u)     # half opening angle: narrow root, full belly
        a = (v * 2 - 1) * half + math.radians(16) * u ** 1.5
        rim = 1 - 0.17 * abs(v * 2 - 1) ** 2.6 * u ** 2                                           # rounded tip
        r *= rim
        pitch = math.tan(math.radians(30 - 13 * u))
        x = r * math.sin(a - math.radians(16) * u ** 1.5) * pitch * -1 + 0.0035 * math.cos((v * 2 - 1) * 1.5)
        return (0.018 * math.tanh(x / 0.018), r * math.cos(a), r * math.sin(a))
    return place(sheet(f, 26, 22, 0.0009), (0.015, AX, 0), ("x", 360 / n * k + 20))


def spoke(k, n, x0, bulge, r0, r1, xr, swirl):
    pts = []
    for t in np.linspace(0, 1, 13):
        r = r0 + (r1 - r0) * t
        a = 2 * math.pi * k / n + math.radians(swirl) * math.sin(math.pi * t)
        x = x0 + bulge * (1 - t ** 2.6) + (xr - x0) * t ** 6 * 0
        x = xr + (x0 + bulge - xr) * (1 - t ** 3)
        pts.append((x, AX + r * math.cos(a), r * math.sin(a)))
    return pts


def build():
    p = Part("ventilator", 2048)
    foot = lathe([(0, 0.002), (0.066, 0.002, 0.001), (0.0695, 0.005, 0.002), (0.0685, 0.0125, 0.004), (0.050, 0.0195, 0.012), (0.026, 0.0245, 0.008), (0.0168, 0.036, 0.012), (0.0135, 0.06, 0.02),
                  (0.0150, 0.088, 0.006), (0, 0.088)], (-0.01, 0, 0), seg=64, fil=6)
    # the round foot sits centred below, the neck leans back by a centimetre
    warp(foot, lambda x, y, z: (x + 0.01 * max(0.0, 1 - y / 0.03), y, z))
    p.add(foot, petrol(chips=1.4))
    p.add(lathe([(0.0655, 0.0), (0.0700, 0.0, 0.0008), (0.0700, 0.0042, 0.0012), (0.0670, 0.0048)], seg=64), brass())
    p.add(lathe([(0.0140, -0.002), (0.0192, -0.002, 0.001), (0.0205, 0.0010, 0.0014), (0.0192, 0.004, 0.001), (0.0140, 0.004)], (-0.0085, 0.0345, 0), seg=40), brass_bright())
    p.add(lathe([(0.012, 0), (0.0170, 0, 0.001), (0.0185, 0.003, 0.0015), (0.0170, 0.006, 0.001), (0.012, 0.006)], (-0.01, 0.082, 0), seg=40), brass_bright())
    # switch, lamp and plate on the foot
    f = Vector((0, 0.94, 0.34))
    jewel(p, (0.030, 0.0165, 0.034), (0.33, 0.9, 0.38), 0.0052)
    p.add(lathe([(0, 0), (0.0062, 0, 0.0008), (0.0062, 0.0022, 0.0008), (0.0030, 0.0028, 0.0008), (0.0024, 0.0080, 0.0012), (0.0034, 0.0098, 0.0016), (0, 0.0112)], (-0.030, 0.0162, 0.034), (-0.33, 0.9, 0.38), 20), brass_bright())
    lab = plate(rrect(0.030, 0.0090, 0.0044), 0.0010, (0, 0, 0), "xz", 0.0003)
    p.add(place(lab, (0, 0.0204, 0.0480), ("x", 21)), brass())
    p.add(place(text("ZEPHYR", 0.0058, (0, 0.0007, 0), "xz", 0.0003, spacing=1.15), (0, 0.0204, 0.0480), ("x", 21)), paint("gravur", (0.02, 0.012, 0.008)))
    socket(p, (-0.0685, 0.0085, 0), (-1, 0.0, 0), 0.0046)
    # motor
    m = lathe([(0, -0.0385), (0.012, -0.0380, 0.004), (0.0245, -0.0300, 0.010), (0.0290, -0.0150, 0.008), (0.0290, 0.0010, 0.002), (0.024, 0.0035, 0.002), (0.010, 0.0040), (0, 0.0040)], (0, AX, 0), (1, 0, 0), 48, 6)
    p.add(m, petrol(chips=1.0))
    p.add(lathe([(0.0285, -0.0020), (0.0305, -0.0020, 0.0006), (0.0305, 0.0012, 0.0006), (0.0285, 0.0012)], (-0.004, AX, 0), (1, 0, 0), 48), brass_bright())
    p.add(lathe([(0, 0), (0.0040, 0), (0.0034, 0.0028, 0.0010), (0, 0.0034)], (-0.0378, AX, 0), (-1, 0, 0), 16), brass_bright())
    for k in range(10):                                             # cooling slots
        a = 2 * math.pi * k / 10
        slot = box((0.0120, 0.0010, 0.0032), (0, 0, 0), 0.0004, 1)
        p.add(place(place(slot, (-0.0165, 0.0288, 0), ("z", 6)), (0, AX, 0), ("x", math.degrees(a))), blued())
    # neck up to the motor
    p.add(loft([[(-0.010 + q[0] * s0, y, q[1] * s1) for q in circle(1, 28)] for y, s0, s1 in ((0.084, 0.0135, 0.0135), (0.105, 0.0120, 0.0125), (0.130, 0.0115, 0.0145), (0.150, 0.0125, 0.0190), (0.165, 0.0130, 0.0215))]), petrol(chips=1.0), sharp=60)
    for z in (-1, 1):
        p.add(lathe([(0, 0), (0.0062, 0), (0.0062, 0.0030, 0.0010), (0, 0.0040)], (-0.0095, 0.150, z * 0.0175), (0, 0, z), 6, 2), brass(), sharp=20)
    # guard
    wire = nickel()
    n = 30
    R = 0.1165
    for x, r in ((-0.0105, 0.0026), (0.0235, 0.0026)):
        p.add(ring(R, r, (x, AX, 0), (1, 0, 0), 96, 8), wire)
    for k in range(10):
        a = 2 * math.pi * k / 10
        c = box((0.040, 0.0016, 0.0052), (0, 0, 0), 0.0005, 1)
        p.add(place(place(c, (0.0065, R + 0.0022, 0)), (0, AX, 0), ("x", math.degrees(a))), wire)
    for k in range(n):
        p.add(tube(spoke(k, n, 0.0300, 0.0110, 0.0165, R, 0.0250, 26), 0.00095, 6), wire, None, 0.4)
    for k in range(20):
        p.add(tube(spoke(k, 20, -0.0100, -0.0150, 0.028, R, -0.0120, -18), 0.00095, 6), wire, None, 0.4)
    for r, x in ((0.052, 0.0394), (0.088, 0.0342)):
        p.add(ring(r, 0.0011, (x - 0.0008, AX, 0), (1, 0, 0), 72, 6), wire, None, 0.4)
    for r, x in ((0.070, -0.0225),):
        p.add(ring(r, 0.0011, (x + 0.0008, AX, 0), (1, 0, 0), 60, 6), wire, None, 0.4)
    # badge
    p.add(lathe([(0, 0), (0.0185, 0, 0.0008), (0.0195, 0.0018, 0.0012), (0.0170, 0.0036, 0.0012), (0.0158, 0.0030), (0, 0.0030)], (0.0385, AX, 0), (1, 0, 0), 40), brass_bright())
    p.add(lathe([(0, 0), (0.0156, 0), (0.0156, 0.0006, 0.0004), (0, 0.0014)], (0.0412, AX, 0), (1, 0, 0), 40), red(chips=0), None, 1.3)
    p.add(plate(star(0.0105, 0.36, 8), 0.0009, (0.0427, AX, 0), "zy", 0.0003), brass_bright(), None, 1.3)

    N = "rotor"
    for k in range(4):
        p.add(blade(k), brass(1.15), N, 0.9, 60)
    p.add(lathe([(0, -0.0100), (0.0145, -0.0100, 0.001), (0.0150, 0.0040, 0.003), (0.0095, 0.0105, 0.004), (0, 0.0125)], (0.015, AX, 0), (1, 0, 0), 32), brass_bright(), N)
    p.pivot(N, (0.015, AX, 0))
    p.finish()


if __name__ == "__main__":
    main(build, "ventilator", views=((50, 72), (-150, 62)), glow=1.5)
