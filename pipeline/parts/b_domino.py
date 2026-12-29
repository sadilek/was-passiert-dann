"""
Dominoes. `domino.glb` holds ten different stones (nodes s0 … s9, each centred on its body origin); the view
(src/render/views/domino.ts) deals them out to domino, dominoreihe and dominokurve. `dominoriese.glb`: node stein1.
"""
from b_kit import *  # noqa: F403

H, W, D = 0.12, 0.06, 0.018
PIPS = {0: [], 1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 4: [(-1, -1), (-1, 1), (1, -1), (1, 1)],
        5: [(-1, -1), (-1, 1), (1, -1), (1, 1), (0, 0)], 6: [(-1, -1), (-1, 0), (-1, 1), (1, -1), (1, 0), (1, 1)]}
STONES = [(6, 5), (3, 1), (4, 6), (2, 5), (5, 3), (1, 4), (6, 2), (3, 4), (5, 5), (2, 1)]


def face_maps(top, bottom, name):
    """Mask of the black inlay and height of the surface for a face of 6 × 12 cm."""
    n = 512
    y, x = np.mgrid[0:2 * n, 0:n]
    u, v = (x + 0.5) / n * W - W / 2, H / 2 - (y + 0.5) / n * W
    ink, h = np.zeros_like(u), np.ones_like(u)
    k = lambda t, a, b: np.clip((t - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((t - a) / (b - a), 0, 1))
    r = 0.0044
    for half, cy in ((top, 0.0305), (bottom, -0.0305)):
        for px, py in PIPS[half]:
            d = np.hypot(u - px * 0.0165, v - cy - py * 0.0155)
            # turned eye: bead, ring groove, dished centre
            h -= 0.75 * k(d, r, r * 0.35) + 0.45 * (k(d, r * 1.62, r * 1.50) * k(d, r * 1.26, r * 1.38))
            ink = np.maximum(ink, k(d, r * 1.03, r * 0.96))
            ink = np.maximum(ink, k(d, r * 1.60, r * 1.53) * k(d, r * 1.28, r * 1.35))
    a = np.abs(v)
    on = k(np.abs(u), 0.0255, 0.0245)
    h -= 0.8 * k(a, 0.0010, 0.0003) * on
    ink = np.maximum(ink, k(a, 0.0009, 0.0004) * on)
    out = []
    for key, m in (("tinte", ink), ("hoehe", np.clip(h, 0, 1))):
        f = WORK / f"domino_{name}_{key}.png"
        Image.fromarray((m * 65535).astype(np.uint16)).save(f)
        out.append(f)
    return out


def domino():
    """All stones stand side by side along z, so that one strip of pictures and one bone material serve them all."""
    p = Part("domino", px=1408)
    step, n = 0.1, len(STONES)
    strips = []
    for k in (0, 1):
        im = Image.new("I;16", (n * 1024 // 2, 1024))
        for i, (top, bottom) in enumerate(STONES):
            im.paste(Image.open(face_maps(top, bottom, f"{top}{bottom}")[k]), (i * 512, 0))
        strips.append(WORK / f"domino_streifen{k}.png")
        im.save(strips[-1])
    # the strip shows W metres per stone, the stones stand `step` apart: shift each stone's own window with a floor()
    z0 = (n - 1) * step / 2

    def look(path):
        def f(s):
            _, y, z = s.xyz(s.P)                      # Blender: y = -z of the game
            q = s.add(s.mul(y, -1.0 / step), n / 2)
            cell = s.math("FLOOR", q)
            u = s.add(s.mul(s.sub(s.sub(q, cell), 0.5), step / W), 0.5)
            c = s.vec(s.mul(s.add(cell, u), 1 / n), s.mul(z, 1 / H))
            return s.image(path, c, True, "EXTEND")
        return f
    b, e = bone("bein", eyes=look(strips[0]), height=look(strips[1])), ebony()
    t = 0.0052
    for i in range(n):
        c = (0, H / 2, i * step - z0)
        node = f"s{i}"
        at = lambda x: (x, c[1], c[2])
        for sg in (-1, 1):
            p.add(box((t, H, W), at(sg * (D / 2 - t / 2)), 0.0011, 3, grain=1), b, node)
            # brass pin through all three layers
            p.add(lathe([(0, -0.001), (0.0032, -0.001), (0.0032, 0.0001), (0.0027, 0.0007), (0.0014, 0.0010), (0, 0.0011)], at(sg * D / 2), (sg, 0, 0), 20, 0), brass(), node)
        p.add(box((D - 2 * t + 0.0006, H - 0.0007, W - 0.0007), at(0), 0.0003, 1, grain=1), e, node)
        p.pivot(node, c)
    p.finish()


def riese():
    H, W, D = 0.3, 0.15, 0.05
    p = Part("dominoriese", px=1024)
    n = "stein1"
    pip = {1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)]}
    wood = oak(tint=(0.70, 0.52, 0.36))
    body = box((D, H, W), (0, H / 2, 0), 0.0045, 4, grain=1)
    p.add(body, wood, n)
    ir = iron()
    for y in (0.026, H - 0.026):
        loop = np.array(rrect(D + 0.0024, W + 0.0024, 0.0052, 5))
        inner = np.array(rrect(D - 0.002, W - 0.002, 0.004, 5))
        rings = []
        for o_, i_ in zip(loop, inner):
            m = lambda q, yy: (q[0], y + yy, q[1])
            rings.append([m(i_, -0.012), m(o_ * 0.996, -0.012), m(o_, -0.0112), m(o_, 0.0112), m(o_ * 0.996, 0.012), m(i_, 0.012)])
        p.add(sweep(rings, [(0, 4, 0, 1.0)], loop=True), ir, n, 30)
        for sg in (-1, 1):
            for z in (-0.055, 0.0, 0.055):
                p.add(lathe([(0, -0.0004), (0.0052, -0.0004), (0.0050, 0.0004), (0.0034, 0.0011), (0, 0.0014)], (sg * (D / 2 + 0.0011), y, z), (sg, 0, 0), 14, 0), ir, n)
    # eyes: forged nail heads in a burnt ring; middle bar
    for sg in (-1, 1):
        for cy, k in ((0.214, 3), (0.086, 2)):
            for a, b in pip[k]:
                at = (sg * D / 2, cy + b * 0.030, a * 0.036)
                p.add(lathe([(0, -0.001), (0.0150, -0.001), (0.0148, 0.0004), (0.0115, 0.0014), (0.006, 0.0019), (0, 0.0020)], at, (sg, 0, 0), 24, 0), ir, n)
        p.add(plate(rrect(W - 0.03, 0.0075, 0.0035, 5, 0, H / 2), 0.0028, (sg * (D / 2 + 0.0001), 0, 0), "zy", 0.0007), ir, n)
        for z in (-0.048, 0.048):
            p.add(rivet((sg * (D / 2 + 0.0014), H / 2, z), (sg, 0, 0), 0.0022, 0.0009), ir, n)
    p.pivot(n, (0, H / 2, 0))
    p.finish()


def shots():
    studio([("domino", (0, 0, 0), 0)], "domino", ((-62, 74), (48, 62)), target=(0, 0.06, 0), dist=0.85)


if __name__ == "__main__":
    main({"domino": domino, "dominoriese": riese}, {"domino": shots, "dominoriese": show("dominoriese")})
