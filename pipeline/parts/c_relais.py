"""
Relais: a brass box with two big lamps at the inputs (−X), a bigger one at the output (+X) and between them a gate of two
striped arms that open in the middle like Tower Bridge (nodes `schranke_h` at the back, `schranke_v` in front; they lie closed,
the view lifts them). Open they uncover an arrow to the output, and the signs on the long sides are signposts to it: a relay may
be turned around. All of it has to be told apart from two metres away, where the box is no wider than a finger tip. `art_und` and
`art_nicht` are the two variants of lid and signs.
"""
import os

from c_kit import *

TOP = 0.0550
A, B = (-0.0286, TOP, -0.0178), (-0.0286, TOP, 0.0178)
OUT = (0.0258, TOP, 0.0000)
#: gate: middle, height and distance of the hinges, thickness across and upright
GX, GY, GZ, GW, GH = -0.0034, 0.0652, 0.0305, 0.0104, 0.0092


def signpost(w, h, tip, inset=0.0):
    """Outline of a sign that points to the side `tip` (±1), centred on its box; tip 0 is a plain sign."""
    a, b = w / 2 - inset, h / 2 - inset
    if not tip:
        return fillet([(-a, -b, 0.0026), (a, -b, 0.0026), (a, b, 0.0026), (-a, b, 0.0026)], 5, True)
    s, e = w / 2 - 0.42 * h - 0.45 * inset, w / 2 - 1.3 * inset
    q = [(-a, -b, 0.003), (s, -b, 0.003), (e, 0, 0.0016), (s, b, 0.003), (-a, b, 0.003)]
    return fillet(q if tip > 0 else [(-x, y, r) for x, y, r in reversed(q)], 5, True)


def sign(p, node, txt, w, h, size, tip, t, at, turn):
    from PIL import ImageDraw
    ink, ground = (244, 236, 214), (18, 58, 62)
    n = int(w * 36000)
    im = canvas(n // 3, ground)[0].resize((n, int(n * h / w)))
    d = ImageDraw.Draw(im)
    m = n / w
    line = [(n / 2 + x * m, im.size[1] / 2 - y * m) for x, y in signpost(w, h, tip, 0.0013)]
    d.line([*line, *line[:2]], fill=ink, width=int(0.0008 * m), joint="curve")
    f = font(size * m)
    wide = [d.textlength(c, font=f) * 1.06 for c in txt]
    x = n / 2 - sum(wide) / 2 - tip * 0.17 * h * m                  # in the middle of the straight part
    for c, k in zip(txt, wide):
        d.text((x + k / 2, im.size[1] * 0.5), c, font=f, fill=ink, anchor="mm")
        x += k
    name = f"{txt}_{int(w * 1e4)}_{tip}"
    q = plate(signpost(w, h, tip), t, plane="xy", bevel=0.0004)
    print_uv(q, (0, 0, 0), (1, 0, 0), (0, 1, 0), w, h)
    p.add(place(place(q, at), rot=("y", turn)), printed(f"schild_{name}", save_print(im, name), 0.2, 0.5), node, 1.5)


def lamp(p, at, r, node, glas):
    """Like `jewel`, with a slim bezel and a higher dome: most of the lid belongs to the glass."""
    p.add(lathe([(0, -0.002), (r * 1.27, -0.002), (r * 1.27, 0.0022, 0.0009), (r * 1.13, 0.0036, 0.0008), (r * 1.01, 0.0030)], at, (0, 1, 0), 40), brass_bright(), node)
    prof = [(r * 1.03, 0.0022), (r * 0.98, r * 0.46), (r * 0.74, r * 0.82), (r * 0.36, r * 1.02), (0, r * 1.05)]
    p.add(lathe(prof, at, (0, 1, 0), seg=12, fil=0), glas, node, sharp=10)


def glass(name): return raw(name, (0.8, 0.8, 0.8), 0.06, coat=1.0)


def variant(p, node, txt):
    for turn, tip in ((0, 1), (180, -1)):                           # both long sides point to the output
        sign(p, node, txt, 0.0760, 0.0300, 0.0215 if len(txt) < 4 else 0.0190, tip, 0.0014, (tip * 0.0030, 0.0296, 0.0384), turn)
    for turn in (90, 270):                                          # above the cables, for a relay that is seen from its end
        sign(p, node, txt, 0.0480, 0.0150, 0.0112, 0, 0.0012, (0, 0.0382, 0.0482), turn)
    if txt == "UND":
        lamp(p, B, 0.0128, node, glass("kanal_glas_b"))
    else:                                                           # the second input is closed with a plug
        p.add(lathe([(0, -0.002), (0.0163, -0.002), (0.0163, 0.0022, 0.0009), (0.0146, 0.0036, 0.0008), (0.0122, 0.0036, 0.0008), (0.0112, 0.0026, 0.0006), (0, 0.0026)], B, (0, 1, 0), 40), brass(), node)
        p.add(place(box((0.0190, 0.0010, 0.0026), (0, 0.0028, 0), 0.0003), B, ("y", 35)), black(chips=0), node)
    p.pivot(node, (0, TOP, 0))


def build():
    p = Part("relais", 1536, 1024)
    p.cull = True
    p.apart = ("art_und", "art_nicht", "schranke_h", "schranke_v")   # the gate would leave its closed shape on lid and arrow
    # ---- base and case
    p.add(loft([at_y(rrect(2 * a, 2 * b, r, 5), y) for y, a, b, r in ((0.0024, 0.0485, 0.0385, 0.004), (0.0034, 0.0500, 0.0400, 0.005), (0.0080, 0.0500, 0.0400, 0.005), (0.0105, 0.0480, 0.0380, 0.005), (0.0110, 0.0470, 0.0370, 0.005))], caps=False), wood(size=0.24), sharp=32)
    feet(p, [(x, z) for x in (-0.040, 0.040) for z in (-0.030, 0.030)], 0.006, 0.0028)
    p.add(loft([at_y(rrect(2 * a, 2 * b, r, 7), y) for y, a, b, r in ((0.0105, 0.0475, 0.0375, 0.007), (0.0480, 0.0475, 0.0375, 0.007))], caps=False), brass(), None, 1.0)
    p.add(loft([at_y(rrect(2 * a, 2 * b, r, 7), y) for y, a, b, r in ((0.0470, 0.0475, 0.0375, 0.007), (0.0480, 0.0490, 0.0390, 0.008), (0.0530, 0.0490, 0.0390, 0.008), (TOP, 0.0475, 0.0375, 0.008), (TOP, 0.0462, 0.0362, 0.007), (TOP - 0.0008, 0.0456, 0.0356, 0.007))], caps=False), brass_bright(), None, 1.0, 35)
    p.add(plate(rrect(0.0916, 0.0716, 0.007, 6), 0.0010, (0, TOP - 0.0006, 0), "xz", 0.0002), cream(chips=0, dirt=0.5), None, 1.2)
    for x in (-0.0400, 0.0400):
        for s in (-1, 1):
            p.add(rivet((x, 0.0170, s * 0.0374), (0, 0, s), 0.0018, 0.0010), brass_bright(), None, 0.8)
            p.add(rivet((x, 0.0420, s * 0.0374), (0, 0, s), 0.0018, 0.0010), brass_bright(), None, 0.8)
    for s in (-1, 1):
        p.add(screw((0.0400, TOP - 0.0002, s * 0.0305), r=0.0024, h=0.0010), steel(), None, 1.0)
    # ---- lamps
    lamp(p, A, 0.0128, None, glass("kanal_glas_a"))
    lamp(p, OUT, 0.0148, None, glass("kanal_glas_aus"))
    # ---- the way through the gate: closed, it cuts the arrow in two
    q = [(-0.0084, -0.0165), (0.0098, 0), (-0.0084, 0.0165)]
    p.add(plate(fillet([(x, z, 0.0008) for x, z in q], 3, True), 0.0012, (GX, TOP + 0.0006, 0), "xz", 0.0003), petrol(chips=0), None, 1.2)
    # ---- gate
    for s, name in ((-1, "schranke_h"), (1, "schranke_v")):
        z = s * GZ
        for k in (-1, 1):                                           # fork, hinge and its two bosses
            x = GX + k * (GW / 2 + 0.0013)
            out = [(-0.0050, 0), (0.0050, 0), (0.0042, GY - TOP, 0.0030), (0.0030, GY - TOP + 0.0036, 0.0026), (-0.0030, GY - TOP + 0.0036, 0.0026), (-0.0042, GY - TOP, 0.0030)]
            p.add(plate(fillet([(*c[:2], *(c[2:] or (0.0004,))) for c in out], 5, True), 0.0016, (x, TOP, z), "zy", 0.0004), petrol(chips=0), None, 1.2)
            p.add(lathe([(0, 0), (0.0026, 0, 0.0005), (0.0022, 0.0011, 0.0005), (0, 0.0013)], (x + k * 0.0008, GY, z), (k, 0, 0), 16, 2), brass_bright(), None, 1.0)
        # striped arm, square like the gate of a level crossing, a little slimmer towards its tip
        n = 3
        a0, a1 = 0.0, GZ - 0.0005
        for k in range(n):
            u, v = a0 + (a1 - a0) * k / n, a0 + (a1 - a0) * (k + 1) / n
            if k == 0:
                u = -0.0038                                         # rounded heel behind the hinge
            sec = []
            for t, inset in (((u, 0.0010), (u + 0.0010, 0)) if k == 0 else ((u, 0),)) + (((v - 0.0008, 0), (v, 0.0008)) if k == n - 1 else ((v, 0),)):
                f = 1 - 0.16 * max(0, t) / a1
                sec.append([(GX + x, GY + y, z - s * t) for x, y in rrect(GW * f - 2 * inset, GH * f - 2 * inset, 0.0012, 3)])
            if s > 0:
                sec = [list(reversed(c)) for c in sec]
            light = (k + (s > 0)) % 2 == 1
            p.add(loft(sec, caps=(k == 0 or k == n - 1)), cream(chips=0, dirt=0.25) if light else red(chips=0), name, 1.6, 32)
        p.pivot(name, (GX, GY, z))
    for node, txt in (("art_und", "UND"), ("art_nicht", "NICHT")):
        variant(p, node, txt)
    # ---- cables: two in, one out
    k = black(chips=0)
    for z in (-0.0190, 0.0190):
        socket(p, (-0.0470, 0.0200, z), (-1, 0, 0), 0.0050, None, k)
    socket(p, (0.0470, 0.0200, 0), (1, 0, 0), 0.0050, None, k)
    p.finish()


def pose(o):
    """Closed on the box that is seen; `PRUEF=nicht` shows the other variant with its gate open."""
    hide = "art_und" if os.environ.get("PRUEF") == "nicht" else "art_nicht"
    for c in (o[hide], *o[hide].children):
        c.hide_render = True
    if hide == "art_und":
        for n, s in (("schranke_h", -1), ("schranke_v", 1)):
            at = TO_BLENDER @ Vector((GX, GY, s * GZ))
            turn = Matrix.Translation(at) @ Matrix.Rotation(math.radians(80 * s), 4, "X") @ Matrix.Translation(-at)
            o[n].matrix_world = turn @ o[n].matrix_world


if __name__ == "__main__":
    main(build, "relais", views=((-10, 48), (35, 60)), glow=0.6, pose=pose, tag=os.environ.get("PRUEF", ""))
