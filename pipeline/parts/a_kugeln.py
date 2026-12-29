"""Balls: murmel, stahlkugel, gummiball, bowlingkugel. One node `kugel` each, centre at the origin of the sim body."""
import math

from a_kit import *  # noqa: F403
from PIL import ImageDraw, ImageFont

FONTS = ROOT / "src" / "ui" / "fonts"


def stamp(name, draw, px=1024):
    """Greyscale mask painted with PIL; drawn at double size."""
    f = WORK / f"stempel_{name}.png"
    WORK.mkdir(parents=True, exist_ok=True)
    im = Image.new("L", (px * 2, px * 2), 0)
    draw(ImageDraw.Draw(im), px * 2, im)
    im.resize((px, px), Image.LANCZOS).save(f)
    return f


def ring_text(im, s, radius, size, font="federo.woff2", start=90.0, spacing=1.0, inward=False, fill=255):
    """Writes along a circle; radius and size as a share of the image width, start = angle of the text's middle."""
    n = im.size[0]
    f = ImageFont.truetype(str(FONTS / font), int(size * n))
    widths = [f.getlength(c) * spacing for c in s]
    a = math.radians(start) + sum(widths) / 2 / (radius * n) * (-1 if inward else 1)
    for c, w in zip(s, widths):
        a += w / 2 / (radius * n) * (1 if inward else -1)
        t = Image.new("L", (int(size * n * 2),) * 2, 0)
        ImageDraw.Draw(t).text((t.size[0] / 2,) * 2, c, font=f, fill=fill, anchor="mm")
        t = t.rotate(math.degrees(a) + (90 if inward else -90), resample=Image.BICUBIC)
        x, y = n / 2 + math.cos(a) * radius * n, n / 2 - math.sin(a) * radius * n
        im.paste(255, (int(x - t.size[0] / 2), int(y - t.size[1] / 2)), t)
        a += w / 2 / (radius * n) * (1 if inward else -1)


def decal(s, path, axis, half):
    """Projects a mask onto the ball along ±x, ±y or ±z; `half` = half width of the image in metres."""
    x, y, z = s.xyz(s.P)                      # Blender space: z up
    sg = 1 if axis[0] == "+" else -1
    p, q, d = {"x": (y, z, x), "y": (x, z, y), "z": (x, y, z)}[axis[1]]
    flip = sg if axis[1] != "y" else -sg
    c = s.vec(s.add(s.mul(p, flip * 0.5 / half), 0.5), s.add(s.mul(q, 0.5 / half), 0.5))
    return s.mul(s.image(path, c, True, "CLIP"), s.ramp(s.mul(d, sg), 0.0, 0.002))


def murmel():
    """Lauscha core swirl: twisted ribbons in the core, fine threads under the surface, pontil marks at both poles."""
    R = 0.03
    p = Part("murmel", px=512, ao=0.002)
    colors = {"rot": srgb("#B3271C"), "weiss": srgb("#F1E8D4"), "blau": srgb("#17578F"), "gelb": srgb("#E3A32A"), "gruen": srgb("#2C7A54")}

    @cached
    def glass_paste(name):
        s = Sh(f"paste_{name}")
        c = colors[name]
        streak = s.noise(0.0012, 3, 0.6, coord=s.uv("L"), stretch=(18, 1, 1))
        return s.out(s.mix(tuple(x * 0.72 for x in c), tuple(min(1, x * 1.12) for x in c), s.ramp(streak, 0.3, 0.7)), 0.28)

    def strand(a0, r0, width, thick, turns, power, y=0.955, n=44):
        """Band through the ball from pole to pole; the middle lies at radius r0."""
        rings = []
        for i in range(n + 1):
            t = -1 + 2 * i / n
            h = R * y * math.sin(t * math.pi / 2)
            k = max(0.0, math.cos(t * math.pi / 2)) ** power
            a = a0 + turns * math.pi * t
            rho = r0 * k + 0.0004
            e = np.array([math.cos(a), 0, -math.sin(a)])
            tan = np.array([-math.sin(a), 0, -math.cos(a)])
            w = width * (0.16 + 0.84 * k)
            th = thick * (0.35 + 0.65 * k)
            c = e * rho + np.array([0, h, 0])
            rings.append([c + tan * w * math.cos(q) + e * th * math.sin(q) for q in np.linspace(0, 2 * math.pi, 10, endpoint=False)])
        return sweep(rings, [(0, 9, 0, 1.0)])

    core = ["rot", "weiss", "blau", "weiss", "gruen", "gelb"]
    for i, c in enumerate(core):
        p.add(strand(2 * math.pi * i / len(core), 0.0098, 0.0046, 0.0009, 0.82, 0.75), glass_paste(c), "kugel", sharp=80)
    p.add(strand(0, 0.0, 0.0062, 0.0062, 0.82, 0.8, n=30), glass_paste("weiss"), "kugel", sharp=80)
    for i in range(4):
        for k in (-1.5, -0.5, 0.5, 1.5):
            p.add(strand(2 * math.pi * i / 4 + k * 0.085, 0.0238, 0.00062, 0.00045, 0.82, 0.62, y=0.965, n=36),
                  glass_paste("weiss" if i % 2 else "gelb"), "kugel", sharp=80)
    glass = raw("glas", (1, 1, 1), 0.0, ior=1.5, transmission=1.0,
                # the renderer bends the view once instead of twice; a third of the real thickness looks like the real lens
                thickness=0.013, attenuation=((0.74, 0.90, 0.85), 0.03))
    p.add(ball(R, 14), glass, "kugel", sharp=180)
    p.shift("kugel", (0, R, 0))
    p.finish()


def stahlkugel():
    R = 0.035
    p = Part("stahlkugel", px=1024)

    def art(d, n, im):
        for r, w in ((0.30, 0.0045), (0.155, 0.003)):
            d.ellipse([n * (0.5 - r), n * (0.5 - r), n * (0.5 + r), n * (0.5 + r)], outline=255, width=int(n * w))
        ring_text(im, "ADELE ZWIRBEL · WERKSTATT ·", 0.227, 0.075, spacing=1.13)
        f = ImageFont.truetype(str(FONTS / "federo.woff2"), int(n * 0.17))
        d.text((n / 2, n / 2), "35", font=f, fill=255, anchor="mm")
    mark = stamp("stahl", art)
    s = Sh("stahlkugel")
    x, y, z = s.xyz(s.P)
    etched = s.max(decal(s, mark, "+z", 0.034), decal(s, mark, "-z", 0.034))
    groove = s.max(s.band(z, 0.00035, 0.00015), s.max(s.band(s.sub(z, 0.0042), 0.00016, 0.0001), s.band(s.add(z, 0.0042), 0.00016, 0.0001)))
    e = s.max(etched, groove)
    # frosted equator band and pole caps against mirror polish: shows from afar that the ball turns
    frost = s.max(s.band(z, 0.0042, 0.0001), s.ramp(s.abs(z), 0.03318, 0.03322))
    clouds = s.ramp(s.noise(0.02, 6, 0.6), 0.4, 0.75)
    prints = s.ramp(s.noise(0.012, 5, 0.6, distortion=2.2, seed=9), 0.45, 0.68)
    scr = 0.0
    for i in range(4):
        rot = s.n("ShaderNodeVectorRotate", rotation_type="EULER_XYZ")
        s.link(s.P, rot.inputs["Vector"])
        rot.inputs["Rotation"].default_value = (0.9 * i + 0.3, 1.7 * i, 0.6 * i)
        warp = s.vadd(rot.outputs[0], s.scale(s.noise(0.05, 2, seed=30 + i, out=1), (0.012,) * 3))
        scr = s.max(scr, s.mul(s.ramp(s.noise(0.00045, 0, 0.5, warp, (60, 60, 1) if i % 2 else (1, 60, 60), seed=20 + i), 0.70, 0.78), s.ramp(s.noise(0.015, 3, seed=40 + i), 0.42, 0.6)))
    col = s.mix((0.62, 0.615, 0.61), (0.47, 0.455, 0.44), s.mul(clouds, 0.55))
    col = s.mix(col, (0.055, 0.050, 0.046), s.mul(e, 0.86))
    r = s.add(0.055, s.add(s.mul(prints, 0.10), s.mul(clouds, 0.05)))
    grain = s.noise(0.0005, 2, 0.6, seed=50)
    col = s.mix(col, (0.36, 0.35, 0.34), s.mul(frost, 0.8))
    r = s.lerp(s.lerp(s.add(r, s.mul(scr, 0.22)), s.add(0.36, s.mul(grain, 0.12)), frost), 0.55, e)
    n = s.bump(s.inv(e), 0.00012, s.bump(s.inv(scr), 0.000012))
    p.add(ball(R, 20), s.out(col, r, s.sub(1.0, s.mul(e, 0.25)), n), "kugel", sharp=180)
    p.shift("kugel", (0, R, 0))
    p.finish()


def gummiball():
    R = 0.05
    p = Part("gummiball", px=1024)

    def art(d, n, im):
        ring_text(im, "* DER KLEINE HÜPFER * GUMMIWERK", 0.315, 0.072, spacing=1.2)
        for r, w in ((0.385, 0.006), (0.245, 0.006)):
            d.ellipse([n * (0.5 - r), n * (0.5 - r), n * (0.5 + r), n * (0.5 + r)], outline=255, width=int(n * w))
        d.polygon([(n * (0.5 + a), n * (0.5 - b)) for a, b in star(0.19, 0.45)], fill=255)
    mark = stamp("gummi", art)
    s = Sh("gummiball")
    x, y, z = s.xyz(s.P)
    raised = s.max(decal(s, mark, "+z", 0.046), decal(s, mark, "-z", 0.046))
    seam = s.band(z, 0.00035, 0.0003)
    wobble = s.mul(s.sub(s.noise(0.02, 4), 0.5), 0.0012)
    stripe = s.ramp(s.abs(s.add(s.abs(z), wobble)), 0.0088, 0.0084)
    lines = s.band(s.add(s.sub(s.abs(z), 0.0112), wobble), 0.0008, 0.0002)
    worn = s.ramp(s.add(s.noise(0.007, 7, 0.68, seed=4), s.mul(s.noise(0.05, 3, seed=6), 0.35)), 0.69, 0.80)
    cream_ = s.mul(s.max(stripe, lines), s.inv(s.mul(worn, 0.92)))
    fine = s.noise(0.0011, 5, 0.7, seed=2)
    age = s.ramp(s.noise(0.04, 5, 0.6, seed=8), 0.32, 0.75)
    base = s.mix((0.36, 0.022, 0.014), (0.235, 0.018, 0.013), age)
    col = s.mix(base, s.mix((0.72, 0.60, 0.42), (0.60, 0.47, 0.31), age), cream_)
    # chalky dust sits in the grain and around the raised print
    dust = s.mul(s.ramp(s.add(s.noise(0.014, 7, 0.66, seed=12), s.mul(s.sub(fine, 0.5), 0.35)), 0.47, 0.80), 0.42)
    halo = s.ramp(s.cavity(0.002), 0.1, 0.5)
    col = s.mix(col, (0.55, 0.43, 0.35), s.mul(s.max(dust, s.mul(halo, 0.3)), 0.62))
    col = s.mix(col, s.shade(col, (0.62, 0.56, 0.55)), s.mul(raised, 0.35))
    scuff = s.ramp(s.noise(0.0014, 2, 0.5, s.uv("M"), (18, 1, 1), seed=15), 0.68, 0.75)
    col = s.mix(col, (0.07, 0.03, 0.026), s.mul(scuff, s.mul(s.ramp(s.noise(0.02, 2, seed=16), 0.5, 0.62), 0.55)))
    r = s.add(s.add(0.50, s.mul(dust, 0.6)), s.mul(s.sub(fine, 0.5), 0.12))
    h = s.add(s.add(s.mul(raised, 1.0), s.mul(seam, 0.7)), s.mul(fine, 0.10))
    n = s.bump(h, 0.0005, s.bump(s.noise(0.012, 3, seed=5), 0.00025))
    p.add(ball(R, 22), s.out(col, s.min(r, 0.92), 0.0, n), "kugel", sharp=180)
    p.shift("kugel", (0, R, 0))
    p.finish()


def bowlingkugel():
    R = 0.09
    p = Part("bowlingkugel", px=1536, coat=(1.0, 0.025))
    s = Sh("bowlingkugel")

    def art(d, n, im):
        f = ImageFont.truetype(str(FONTS / "federo.woff2"), int(n * 0.36))
        d.text((n / 2, n * 0.40), "Adele", font=f, fill=255, anchor="mm")
        f = ImageFont.truetype(str(FONTS / "federo.woff2"), int(n * 0.17))
        d.text((n / 2, n * 0.70), "— 12 PFUND —", font=f, fill=255, anchor="mm")
    mark = stamp("bowling", art)
    # veins: warped layers of pearl in dark resin
    w1 = s.vadd(s.P, s.scale(s.vadd(s.noise(0.09, 3, 0.5, seed=1, out=1), (-0.5, -0.5, -0.5)), (0.16,) * 3))
    w2 = s.vadd(w1, s.scale(s.vadd(s.noise(0.03, 5, 0.6, w1, seed=2, out=1), (-0.5, -0.5, -0.5)), (0.03,) * 3))
    a = s.noise(0.075, 7, 0.62, w2, (1, 1, 2.4), seed=3)
    vein = s.math("POWER", s.inv(s.math("MINIMUM", s.mul(s.abs(s.sub(a, 0.5)), 9.0), 1.0)), 2.2)
    b = s.noise(0.05, 6, 0.6, w2, (1, 2, 1), seed=5)
    vein2 = s.math("POWER", s.inv(s.math("MINIMUM", s.mul(s.abs(s.sub(b, 0.52)), 14.0), 1.0)), 3.0)
    deep = s.ramp(s.noise(0.10, 5, 0.6, w1, seed=7), 0.36, 0.70)
    col = s.mix((0.006, 0.014, 0.018), (0.007, 0.046, 0.053), deep)
    col = s.mix(col, (0.022, 0.15, 0.16), s.mul(vein, 0.75))
    col = s.mix(col, (0.50, 0.46, 0.36), s.mul(vein2, 0.5))
    col = s.mix(col, (0.30, 0.05, 0.03), s.mul(s.ramp(s.noise(0.04, 5, 0.6, w2, seed=9), 0.63, 0.75), 0.55))
    m = decal(s, mark, "-y", 0.040)
    col = s.mix(col, s.mix((0.80, 0.68, 0.44), (0.62, 0.50, 0.30), s.noise(0.006, 4)), m)
    hole = s.ramp(s.cavity(0.012), 0.35, 0.9)
    col = s.shade(col, 0.25, hole)
    swirls = s.ramp(s.noise(0.0007, 1, 0.5, s.uv("M"), (26, 1, 1), seed=11), 0.70, 0.76)
    prints = s.ramp(s.noise(0.03, 5, 0.6, distortion=1.8, seed=13), 0.45, 0.7)
    r = s.add(s.add(0.16, s.mul(prints, 0.10)), s.add(s.mul(swirls, 0.12), s.mul(hole, 0.3)))
    skin = s.out(col, r, 0.0, s.bump(s.inv(m), 0.00035))
    o = ball(R, 28)
    # three finger holes, countersunk, with worn cream inserts
    d0 = np.array([0.18, 0.80, 0.57])
    d0 /= np.linalg.norm(d0)
    e1 = np.cross([0, 1, 0], d0)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d0, e1)
    holes = [(-0.0165, 0.017, 0.0115), (0.0165, 0.017, 0.0115), (0.0, -0.026, 0.0135)]
    inserts = []
    tools = []
    for hx, hy, hr in holes:
        d = d0 * math.sqrt(R * R - hx * hx - hy * hy) + e1 * hx + e2 * hy
        d /= np.linalg.norm(d)
        bore = hr + 0.0022
        tools.append(lathe([(0, -0.03), (bore, -0.03), (bore, 0.02), (0, 0.02)], d * R, d, seg=48, fil=0))
        # rim follows the ball: the insert stands flush with the surface
        top = math.sqrt(R * R - bore * bore) - R
        inserts.append(lathe([(0, -0.029), (hr, -0.029, 0.002), (hr, top - 0.0016, 0.0014), (hr + 0.0014, top + 0.0001, 0.0005), (bore, top - 0.0001), (bore, -0.0298), (0, -0.0298)], d * R, d, seg=48, fil=4))
    o = cut(o, *tools, keep_uv=True, solver="MANIFOLD")
    # the boolean leaves the bore walls of the ball behind the inserts; nobody sees them, so they get no texels
    p.add(o, skin, "kugel", sharp=50)
    q = Sh("einsatz")
    c = q.ramp(q.cavity(0.018), 0.35, 0.95)
    grime = q.ramp(q.noise(0.006, 5, 0.6), 0.4, 0.75)
    cc = q.mix((0.60, 0.47, 0.27), (0.42, 0.30, 0.15), q.mul(grime, 0.6))
    p.add(inserts, q.out(q.mix(cc, (0.02, 0.013, 0.008), c), q.add(0.32, q.mul(c, 0.4)), 0.0, q.bump(q.noise(0.004, 3), 0.00004)), "kugel", sharp=40)
    p.shift("kugel", (0, R, 0))
    p.finish()


VIEWS = ["murmel", "stahlkugel", "gummiball", "bowlingkugel"]
if __name__ == "__main__":
    main({k: globals()[k] for k in VIEWS},
         {k: (lambda k=k: studio([(k, (0, 0, 0), 0)], k, views=((25, 55), (150, 80)), samples=128)) for k in VIEWS})
