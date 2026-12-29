"""Hotel bell on a turned walnut foot. Nodes: kuppel (dome, rocks about its bolt), knopf (plunger), kloeppel (clapper)."""
from b_kit import *  # noqa: F403


def glocke():
    p = Part("glocke", px=1024)
    # foot
    p.add(cyl(0.0425, 0.0022, (0, 0, 0), bevel=0.0006, seg=40), felt())
    p.add(lathe([(0, 0.0016), (0.0445, 0.0016), (0.0452, 0.0050, 0.0016), (0.0440, 0.0076, 0.0006), (0.0428, 0.0084, 0.0005), (0.0418, 0.0126, 0.0022), (0.0, 0.0126)], seg=64, grain="around"), walnut())
    p.add(lathe([(0, 0.012), (0.0335, 0.012), (0.0335, 0.0140, 0.0006), (0.030, 0.0148, 0.0005), (0, 0.0148)], seg=48), brass())
    # post with the spring bridge
    p.add(lathe([(0, 0.014), (0.0072, 0.014), (0.0060, 0.019, 0.001), (0.0040, 0.021, 0.001), (0.0040, 0.080, 0.0005), (0, 0.080)], seg=20), steel())
    # dome: spun brass, heavy lip, engraved band
    out = [(0.0588, 0.0168), (0.0602, 0.0180, 0.0008), (0.0604, 0.0215, 0.0012), (0.0590, 0.0232, 0.0008), (0.0583, 0.0250, 0.0010), (0.0582, 0.0380, 0.01)]
    out += [(0.0555 * math.cos(t) + 0.0018 * math.cos(t) ** 6, 0.0342 + 0.0552 * math.sin(t)) for t in np.linspace(math.radians(13), math.radians(84), 15)]
    top = out[-1]
    prof = out + [(0.0, top[1] + 0.0003), (0.0, top[1] - 0.0016)]
    prof += [(x - 0.0018, y - 0.0012) for x, y in [q[:2] for q in out[::-1]] if y > 0.026] + [(0.0565, 0.0186), (0.0588, 0.0168)]
    text_band = stamp("glocke", 2048, 128, lambda d, im: band_text(d, im))

    s = Sh("glockenmessing")
    patches = s.mul(s.ramp(s.noise(0.03, 6, 0.62), 0.42, 0.74), 0.38)
    fine = s.noise(0.003, 4, 0.6, seed=3)
    gold = s.mix((0.87, 0.60, 0.255), (0.52, 0.30, 0.10), s.mul(patches, s.add(0.55, s.mul(fine, 0.9))))
    smudge = s.ramp(s.noise(0.02, 4, 0.55, distortion=1.6, seed=9), 0.42, 0.7)
    r = s.add(s.add(0.12, s.mul(patches, 0.22)), s.add(s.mul(smudge, 0.09), s.mul(s.sub(fine, 0.5), 0.08)))
    x, y, z = s.xyz(s.P)
    ang = s.math("ARCTAN2", x, s.mul(y, -1.0))
    band = s.image(text_band, s.vec(s.add(s.mul(ang, 1 / (2 * math.pi)), 0.5), s.mul(s.sub(z, 0.0285), 1 / 0.0225)), True, "CLIP")
    lines = 0.0
    for h in (0.0282, 0.0296, 0.0496, 0.0510, 0.0790):
        lines = s.max(lines, s.band(s.sub(z, h), 0.00022, 0.00012))
    k = s.max(band, lines)
    e = s.ramp(s.add(s.edge(0.0016), s.mul(s.sub(s.noise(0.006, 4), 0.5), 0.4)), 0.14, 0.5)
    c = s.ramp(s.add(s.cavity(0.005), s.mul(s.sub(s.noise(0.008, 4), 0.5), 0.5)), 0.3, 0.9)
    col = s.mix(gold, (0.98, 0.72, 0.33), s.mul(e, 0.7))
    col = s.mix(col, (0.035, 0.020, 0.008), s.max(s.mul(c, 0.8), s.mul(k, 0.9)))
    # spun on a lathe: fine rings
    spun = s.noise(0.0008, 2, 0.5, s.vec(z, 0, 0))
    r = s.lerp(s.lerp(r, 0.7, s.mul(c, 0.8)), 0.6, k)
    mat = s.out(col, s.max(s.sub(r, 0.02), 0.08), s.inv(s.mul(s.max(c, k), 0.5)), s.bump(s.inv(k), 0.0003, s.bump(spun, 0.000012, s.bump(s.noise(0.02, 2, seed=5), 0.00012))))
    p.add(lathe(prof, seg=96, density=1.25), mat, "kuppel", 40)
    for side in (-1, 1):
        t = math.radians(28)
        rr = 0.0562
        star_badge(p, (0, 0.0342 + rr * math.sin(t) + 0.0005, side * rr * math.cos(t)), (0, math.sin(t), side * math.cos(t)), 0.0098, "kuppel")
    # collar nut and plunger
    p.add(lathe([(0, 0.0870), (0.0125, 0.0870), (0.0125, 0.0890, 0.0006), (0.0095, 0.0902, 0.0006), (0.0082, 0.0925, 0.0008), (0, 0.0925)], seg=32), brass(), "kuppel")
    p.add(lathe([(0, 0.0900), (0.0040, 0.0900), (0.0040, 0.0945, 0.0004), (0.0088, 0.0957, 0.0007), (0.0096, 0.0972, 0.0009), (0.0070, 0.0994, 0.0015), (0, 0.1002)], seg=32), brass_bright(), "knopf")
    # clapper: ball on a bent spring, visible under the rim
    arm = spline([(0.004, 0.030, 0), (0.014, 0.0265, 0), (0.028, 0.0245, 0), (0.040, 0.0205, 0)], 8)
    p.add(tube(arm, 0.0013, 8), steel(), "kloeppel")
    p.add(place(ball(0.0056, 8), (0.0445, 0.0192, 0)), brass(), "kloeppel")
    p.pivot("kuppel", (0, 0.080, 0))
    p.pivot("knopf", (0, 0.090, 0))
    p.pivot("kloeppel", (0, 0.030, 0))
    p.finish()


def band_text(d, im):
    """Runs once around the dome: the words twice, a star between them."""
    w, h = im.size
    for x in (0.0, 0.5, 1.0):
        d.text((w * x, h * 0.52), "BITTE EINMAL LÄUTEN", font=font(h * 0.66), fill=255, anchor="mm")
    for x in (0.25, 0.75):
        d.polygon([(w * x + a * h * 0.24, h * 0.5 - b * h * 0.24) for a, b in star(1.0, 0.42)], fill=255)


if __name__ == "__main__":
    main({"glocke": glocke}, {"glocke": show("glocke", ((20, 62), (-30, 84)))})
