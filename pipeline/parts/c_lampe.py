"""Lampe: large globe bulb with a carbon filament on a turned walnut foot. Goal part, so it wears the star."""
from c_kit import *

CY = 0.22


def glass_profile():
    R = 0.0798
    a0 = math.radians(-66)
    pts = [(0.0176, 0.1360), (0.0178, 0.1410), (0.0205, 0.1455, 0.012)]
    pts += [(R * math.cos(t), CY + R * math.sin(t)) for t in np.linspace(a0, math.pi / 2, 30)[:-1]]
    return fillet(pts + [(0, CY + R)], 6)


def coil(path, R, wire, per_metre):
    """Helix around a path."""
    P = np.array(path)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = int(s[-1] * per_metre * 7)
    q = np.linspace(0, s[-1], n)
    C = np.stack([np.interp(q, s, P[:, i]) for i in range(3)], 1)
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    ref = np.array([0.35, 0.2, 0.92])
    U = np.cross(T, ref)
    U /= np.linalg.norm(U, axis=1)[:, None]
    V = np.cross(T, U)
    a = 2 * math.pi * q * per_metre
    return tube([tuple(x) for x in C + R * (np.cos(a)[:, None] * U + np.sin(a)[:, None] * V)], wire, 3)


def build():
    p = Part("lampe", 1024)
    foot = lathe([(0, 0.0022), (0.0560, 0.0022, 0.001), (0.0598, 0.0050, 0.003), (0.0600, 0.0150, 0.003), (0.0570, 0.0180, 0.001), (0.0560, 0.0195, 0.0010), (0.0550, 0.0260, 0.008), (0.0440, 0.0345, 0.012), (0.0330, 0.0375, 0.004), (0.0300, 0.0400, 0.001), (0, 0.0400)], seg=80, fil=5)
    p.add(project_uv(foot, 0), wood(), sharp=30)
    p.add(lathe([(0, 0), (0.0540, 0, 0.001), (0.0540, 0.0025), (0, 0.0025)], seg=48), felt())
    p.add(ring(0.0572, 0.0011, (0, 0.0181, 0), seg=80, sides=8), brass_bright())
    star_plate(p, (0, 0.0100, 0.0594), (0, 0, 1), r=0.0092)
    # column and holder
    p.add(lathe([(0, 0.0395), (0.0250, 0.0395, 0.0010), (0.0258, 0.0425, 0.0014), (0.0200, 0.0465, 0.004), (0.0140, 0.0520, 0.006), (0.0118, 0.0640, 0.012), (0.0128, 0.0740, 0.003), (0.0165, 0.0765, 0.0014), (0.0165, 0.0795, 0.0014), (0.0130, 0.0815, 0.002),
                 (0.0180, 0.0880, 0.008), (0.0205, 0.0945, 0.003), (0.0205, 0.1000)], seg=56, fil=5), brass(), sharp=28)
    p.add(lathe([(0.0150, 0.0990), (0.0216, 0.0990, 0.0012), (0.0220, 0.1060, 0.002), (0.0212, 0.1090, 0.0010), (0.0150, 0.1090)], seg=48), porcelain())
    p.add(lathe([(0.0150, 0.1085), (0.0210, 0.1085, 0.0006), (0.0210, 0.1240, 0.0010), (0.0220, 0.1255, 0.0010), (0.0220, 0.1330, 0.0014), (0.0198, 0.1350, 0.001), (0.0150, 0.1350)], seg=56), brass_bright(), sharp=28)
    for k in range(40):                                             # knurled collar
        p.add(place(place(box((0.0010, 0.0062, 0.0014), (0, 0, 0), 0.0003, 1), (0.0221, 0.1292, 0)), rot=("y", 9 * k)), brass_bright(), None, 0.6)
    # threaded base of the bulb
    p.add(lathe([(0.0150, 0.1340)] + [(0.0178 + (0.0009 if k % 2 else -0.0006), 0.1348 + k * 0.0011) for k in range(6)] + [(0.0160, 0.1415)], seg=48, fil=0), nickel(), sharp=60)
    # key switch
    p.add(cyl(0.0022, 0.0130, (0.0195, 0.1165, 0), (1, 0, 0), 0.0004, 12), steel())
    p.add(plate(fillet([(-0.0055, -0.0040, 0.003), (0.0055, -0.0040, 0.003), (0.0055, 0.0040, 0.003), (-0.0055, 0.0040, 0.003)], 5, True), 0.0022, (0.0360, 0.1165, 0), "xy", 0.0008), bakelite())
    jewel(p, (0.0330, 0.0360, 0.0290), (0.42, 0.85, 0.40), 0.0050)
    socket(p, (0, 0.0100, -0.0590), (0, 0, -1), 0.0050)
    # glass stem, support wires
    st = raw("stiel", (0.92, 0.95, 0.93), 0.08, transmission=1.0)
    st["hohl"] = 1
    gl = raw("glas", (1.0, 1.0, 1.0), 0.015, transmission=1.0)
    gl["hohl"] = 1
    p.add(lathe([(0.0150, 0.1400), (0.0110, 0.1470, 0.006), (0.0050, 0.1580, 0.008), (0.0040, 0.1800, 0.004), (0.0052, 0.1850, 0.002), (0.0040, 0.1890, 0.002), (0.0024, 0.1920), (0.0022, 0.2280), (0.0036, 0.2310, 0.001), (0.0030, 0.2350, 0.001), (0, 0.2360)], seg=20, fil=4), st, sharp=60)
    n, D = 6, "draht"                                               # own node: these hairs must not throw shadows
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        p.add(tube([(0.002 * c, 0.2325, 0.002 * s), (0.014 * c, 0.2415, 0.014 * s), (0.0235 * c, 0.2480, 0.0235 * s), (0.0262 * c, 0.2475, 0.0262 * s)], 0.00042, 5), nickel(), D, 0.5)
        b = a + math.pi / n
        c, s = math.cos(b), math.sin(b)
        p.add(tube([(0.004 * c, 0.1850, 0.004 * s), (0.013 * c, 0.1830, 0.013 * s), (0.0215 * c, 0.1860, 0.0215 * s), (0.0235 * c, 0.1890, 0.0235 * s)], 0.00042, 5), nickel(), D, 0.5)
    for s in (-1, 1):
        p.add(tube(spline([(s * 0.0030, 0.1500, 0), (s * 0.0034, 0.1800, 0), (s * 0.0060, 0.1930, 0.004 * s), (s * 0.0170, 0.1900, 0.013 * s)], 14), 0.0005, 5), copper(), D, 0.5)
    # filament zigzag: up to the crown of hooks and down again
    zz = []
    for k in range(n):
        for a, y, r in ((2 * math.pi * k / n, 0.2470, 0.0258), (2 * math.pi * (k + 0.5) / n, 0.1890, 0.0232)):
            zz.append((r * math.cos(a), y, r * math.sin(a)))
    zz = zz[:-1]
    path = []
    for a, b in zip(zz[:-1], zz[1:]):
        path += [tuple(np.array(a) + (np.array(b) - a) * t) for t in np.linspace(0, 1, 6)[:-1]]
    path.append(zz[-1])
    p.add(coil(path, 0.00125, 0.00040, 480), raw("wendel", (0.03, 0.026, 0.025), 0.8), sharp=80)
    p.add(lathe(glass_profile(), seg=72, fil=0), gl, sharp=80)
    p.finish()


def pose(o):
    for m in bpy.data.materials:
        b = m.node_tree and m.node_tree.nodes.get("Principled BSDF")
        if m.name == "wendel":
            b.inputs["Emission Color"].default_value = (1, 0.36, 0.08, 1)
            b.inputs["Emission Strength"].default_value = 60


if __name__ == "__main__":
    main(build, "lampe", views=((20, 74), (-50, 60)), glow=1.5, pose=pose)
