"""
Kit of family B (chain mechanics). Shapes, baking and export come from a_kit; this file adds what only this family needs:
bone, ebony, leather, canvas, cast iron, oak, printed tin, strike plates, springs, engraved plates.
"""
import os

import a_kit
from a_kit import *  # noqa: F403
from a_kit import _wood_layers
from PIL import ImageDraw, ImageFont

WORK = a_kit.WORK = ROOT / "pipeline" / "work" / "teile-b"
SHOTS = a_kit.SHOTS = ROOT / ".shots" / "teile-b" / "studio"
FONTS = ROOT / "src" / "ui" / "fonts"
WORK.mkdir(parents=True, exist_ok=True)
DRAFT = "ENTWURF" in os.environ   # shapes only: plain colours instead of baked ones, seconds instead of minutes, not published
if DRAFT:
    WORK = a_kit.WORK = WORK / "entwurf"
    WORK.mkdir(exist_ok=True)


def _shade(self, c, k, f=1.0):
    """Like Sh.shade, but the factor may also be a socket."""
    return self.mix(c, k if isinstance(k, bpy.types.NodeSocket) or hasattr(k, "__len__") else (k, k, k), f, "MULTIPLY")


Sh.shade = _shade  # noqa: F405

# ------------------------------------------------------------------------------------------------------- materials


def stamp(name, w, h, draw):
    """Greyscale picture of w × h pixels painted with PIL at three times the size; returns the file."""
    f = WORK / f"stempel_{name}.png"
    im = Image.new("L", (w * 3, h * 3), 0)
    draw(ImageDraw.Draw(im), im)
    im.resize((w, h), Image.LANCZOS).save(f)
    return f


def font(px, name="federo.woff2"):
    return ImageFont.truetype(str(FONTS / name), int(px))


def project(s, path, origin, u, v, size, extension="CLIP"):
    """Samples a picture that lies in space: origin = its centre, u and v = unit vectors (game axes), size in metres."""
    b = lambda w: tuple(TO_BLENDER.to_3x3() @ Vector(w))
    rel = s.vadd(s.P, tuple(-x for x in b(origin)))
    c = s.vec(s.add(s.mul(s.dot(rel, b(u)), 1 / size[0]), 0.5), s.add(s.mul(s.dot(rel, b(v)), 1 / size[1]), 0.5))
    return s.image(path, c, True, extension)


@cached
def bone(name, seed_=0.0, eyes=None, height=None, tone=1.0):
    """Polished bone. eyes(s) -> mask of inlaid black, height(s) -> relief of the turned eyes (1 = surface)."""
    s = Sh(name)
    M = s.uv("M")
    age = s.ramp(s.noise(0.035, 4, 0.55, seed=seed_), 0.3, 0.75)
    col = s.mix((0.80 * tone, 0.70 * tone, 0.52 * tone), (0.70 * tone, 0.55 * tone, 0.345 * tone), age)
    # growth bands and the fine canals that tell bone from plastic
    band = s.noise(0.007, 3, 0.6, coord=M, stretch=(9, 1, 1), seed=seed_ + 1)
    col = s.shade(col, s.add(0.86, s.mul(band, 0.28)))
    canal = s.ramp(s.noise(0.00075, 1, 0.4, coord=M, stretch=(9, 1, 1), seed=seed_ + 2), 0.70, 0.80)
    where = s.ramp(s.noise(0.016, 3, seed=seed_ + 3), 0.42, 0.62)
    canal = s.mul(canal, where)
    col = s.mix(col, (0.23, 0.125, 0.05), s.mul(canal, 0.75))
    e = s.ramp(s.add(s.edge(0.003), s.mul(s.sub(s.noise(0.006, 4, seed=seed_), 0.5), 0.6)), 0.2, 0.85)
    col = s.shade(col, (0.74, 0.58, 0.40), s.mul(e, 0.55))
    # hairline cracks along the fibre, filled with old dirt
    crack = s.mul(s.ramp(s.abs(s.sub(s.noise(0.009, 2, 0.5, coord=M, stretch=(14, 1, 1), seed=seed_ + 5), 0.5)), 0.011, 0.002), s.ramp(s.noise(0.03, 2, seed=seed_ + 6), 0.52, 0.62))
    col = s.mix(col, (0.12, 0.06, 0.028), s.mul(crack, 0.55))
    c = s.ramp(s.cavity(0.004), 0.3, 0.9)
    col = s.mix(col, (0.10, 0.052, 0.024), s.mul(c, 0.6))
    rub = s.ramp(s.noise(0.02, 4, 0.6, distortion=1.4, seed=seed_ + 7), 0.42, 0.7)
    r = s.add(0.23, s.add(s.mul(rub, 0.14), s.mul(canal, 0.3)))
    scr = 0.0
    for i in range(3):
        rot = s.n("ShaderNodeVectorRotate", rotation_type="Z_AXIS")
        s.link(M, rot.inputs["Vector"])
        rot.inputs["Angle"].default_value = 0.5 + i * 1.1 + seed_
        scr = s.max(scr, s.mul(s.ramp(s.noise(0.0005, 0, 0.5, rot.outputs[0], (70, 1, 1), seed=seed_ + 20 + i), 0.72, 0.80), s.ramp(s.noise(0.012, 2, seed=seed_ + 30 + i), 0.5, 0.62)))
    r = s.add(r, s.mul(scr, 0.25))
    col = s.shade(col, (0.72, 0.62, 0.5), s.mul(scr, 0.35))
    nor = s.bump(s.inv(s.max(scr, s.max(s.mul(canal, 0.7), crack))), 0.00005, s.bump(band, 0.00002))
    if eyes:
        k = eyes(s)
        col = s.mix(col, s.mix((0.012, 0.009, 0.008), (0.05, 0.034, 0.024), s.ramp(s.noise(0.003, 3, seed=seed_), 0.45, 0.8)), k)
        r = s.lerp(r, 0.34, k)
    if height:
        nor = s.bump(height(s), 0.0011, nor)
    return s.out(col, r, 0.0, nor)


@cached
def ebony(name="ebenholz", seed_=0.0):
    s = Sh(name)
    M = s.uv("M")
    g = s.noise(0.0022, 4, 0.6, coord=M, stretch=(22, 1, 1), seed=seed_)
    col = s.mix((0.0085, 0.0062, 0.0052), (0.040, 0.0225, 0.0145), s.ramp(g, 0.42, 0.78))
    e = s.ramp(s.add(s.edge(0.002), s.mul(s.sub(s.noise(0.006, 4), 0.5), 0.6)), 0.3, 0.85)
    col = s.mix(col, (0.075, 0.045, 0.028), s.mul(e, 0.7))
    pore = s.ramp(s.noise(0.0006, 1, 0.5, coord=M, stretch=(16, 1, 1), seed=seed_ + 2), 0.64, 0.76)
    r = s.add(0.30, s.add(s.mul(s.noise(0.02, 4, seed=seed_ + 4), 0.14), s.mul(pore, 0.25)))
    return s.out(col, r, 0.0, s.bump(s.inv(pore), 0.00008, s.bump(g, 0.00003)))


@cached
def oak(name="eiche", tint=(0.74, 0.60, 0.45), size=0.42, contrast=2.1, wear=1.0, gloss=0.52, marks=None, asset="white_oak_veneer"):
    """Old oak: deep open pores, silver figure, dark corners. marks(s) -> mask of burnt-in black."""
    s = Sh(name)
    M = s.uv("M")
    u, v, _ = s.xyz(M)
    col, scan, grain = _wood_layers(s, asset, size, tint, contrast, s.vec(v, u))    # the scan has its grain upright
    big = s.ramp(s.noise(0.09, 4, coord=M, stretch=(3, 1, 1), seed=3), 0.35, 0.75)
    col = s.mix(s.shade(col, (0.72, 0.64, 0.56)), col, big)
    pore = s.ramp(s.noise(0.00085, 2, 0.6, coord=M, stretch=(20, 1, 1), seed=5), 0.58, 0.72)
    col = s.shade(col, (0.36, 0.26, 0.18), s.mul(pore, 0.8))
    split = s.mul(s.ramp(s.abs(s.sub(s.noise(0.02, 2, 0.5, coord=M, stretch=(11, 1, 1), seed=6), 0.5)), 0.010, 0.002), s.ramp(s.noise(0.07, 2, seed=8), 0.52, 0.6))
    col = s.mix(col, (0.018, 0.010, 0.006), s.mul(split, 0.9))
    e = s.ramp(s.add(s.edge(0.004), s.mul(s.sub(s.noise(0.012, 5), 0.5), 0.8)), 0.25, 0.8)
    c = s.ramp(s.add(s.cavity(0.012), s.mul(s.sub(s.noise(0.012, 4, seed=2), 0.5), 0.4)), 0.2, 0.9)
    col = s.mix(col, s.shade(col, (1.45, 1.35, 1.2)), s.mul(e, 0.55 * wear))
    col = s.mix(col, (0.014, 0.008, 0.005), s.mul(c, 0.8))
    hands = s.ramp(s.noise(0.04, 5, 0.6, distortion=1.2, seed=9), 0.4, 0.72)
    r = s.add(s.add(gloss, s.mul(s.sub(scan, 0.5), 0.2)), s.add(s.mul(hands, -0.10), s.mul(pore, 0.15)))
    dents = s.ramp(s.noise(0.016, 2, seed=11), 0.60, 0.76)
    nor = s.bump(s.inv(s.max(s.mul(pore, 0.5), split)), 0.0003, s.bump(s.inv(dents), 0.0004 * wear, s.bump(grain, 0.00012)))
    if marks:
        k = marks(s)
        col = s.mix(col, (0.012, 0.008, 0.006), s.mul(k, 0.92))
        r = s.lerp(r, 0.75, k)
        nor = s.bump(s.inv(k), 0.0008, nor)
    return s.out(col, s.max(s.min(r, 0.9), 0.25), 0.0, nor)


def iron(name="eisen", **k):
    """Forged iron, blackened, rubbed bright on the edges."""
    return metal(name, (0.085, 0.080, 0.078), 0.42, edge=3.6, tarnish=0.5, dark=(0.014, 0.008, 0.005), hue=(0.95, 0.62, 0.42), hammer=k.pop("hammer", (0.009, 0.0005)), **k)


@cached
def cast_iron(name="guss", color=(0.020, 0.020, 0.021), rough=0.42, letters=None, rust=0.5):
    """Sand-cast iron under black lacquer; the lacquer is worn off on edges and raised letters."""
    s = Sh(name)
    sand = s.add(s.mul(s.noise(0.0016, 3, 0.6), 0.6), s.mul(s.noise(0.006, 3, 0.55, seed=2), 0.6))
    e = s.ramp(s.add(s.edge(0.0022), s.mul(s.sub(s.noise(0.005, 4), 0.5), 0.75)), 0.24, 0.62)
    c = s.ramp(s.add(s.cavity(0.005), s.mul(s.sub(s.noise(0.008, 4), 0.5), 0.5)), 0.25, 0.9)
    col = s.mix(color, tuple(x * 1.9 + 0.004 for x in color), s.ramp(s.noise(0.03, 5, 0.6, seed=4), 0.35, 0.75))
    bare = s.mix((0.30, 0.285, 0.27), (0.16, 0.14, 0.125), s.noise(0.003, 3, seed=5))
    col = s.mix(col, bare, e)
    red = s.mul(s.ramp(s.noise(0.011, 5, 0.65, seed=6), 0.58, 0.74), s.max(c, 0.35))
    col = s.mix(col, (0.135, 0.044, 0.014), s.mul(red, rust))
    col = s.mix(col, (0.010, 0.007, 0.005), s.mul(c, 0.7))
    r = s.lerp(s.add(rough, s.mul(s.sub(sand, 0.6), 0.25)), 0.36, e)
    r = s.lerp(r, 0.8, s.max(s.mul(red, rust), s.mul(c, 0.7)))
    return s.out(col, s.max(s.min(r, 0.92), 0.2), s.mul(e, 0.85), s.bump(sand, 0.00022))


@cached
def leather(name="leder", color=(0.36, 0.028, 0.018), rough=0.38, wear=1.0, grain=1.0, dark=(0.055, 0.010, 0.007), gilt=None, creases=1.0):
    """Waxed box calf: pebbled grain, creases, dark seams, colour rubbed off where things hit. gilt(s) -> gold blocking."""
    s = Sh(name)
    pebble = s.cells(0.0016, feature="SMOOTH_F1", smooth=0.5)
    fine = s.noise(0.0007, 3, 0.6)
    w = s.vadd(s.P, s.scale(s.noise(0.02, 3, seed=8, out=1), (0.010,) * 3))
    crease = s.ramp(s.cells(0.021, coord=w, feature="DISTANCE_TO_EDGE"), 0.055, 0.0)
    crease = s.mul(crease, s.ramp(s.noise(0.035, 3, seed=3), 0.44, 0.66))
    cloud = s.ramp(s.noise(0.028, 5, 0.6, seed=4), 0.3, 0.75)
    col = s.mix(tuple(x * 0.72 for x in color), tuple(min(1, x * 1.18) for x in color), cloud)
    e = s.ramp(s.add(s.edge(0.006), s.mul(s.sub(s.noise(0.006, 5, 0.65), 0.5), 0.9)), 0.38, 0.92)
    worn = tuple(min(1, x * 1.25 + y) for x, y in zip(color, (0.10, 0.065, 0.04)))
    col = s.mix(col, worn, s.mul(e, 0.65 * wear))
    c = s.ramp(s.add(s.cavity(0.008), s.mul(s.sub(s.noise(0.008, 3), 0.5), 0.3)), 0.25, 0.9)
    col = s.mix(col, dark, s.max(s.mul(c, 0.85), s.mul(crease, 0.65 * creases)))
    col = s.shade(col, s.add(0.82, s.mul(s.inv(pebble), 0.24)))
    shine = s.ramp(s.noise(0.022, 4, 0.55, distortion=1.5, seed=9), 0.4, 0.7)
    r = s.add(s.add(rough, s.mul(shine, 0.12)), s.add(s.mul(pebble, 0.12), s.mul(e, 0.1)))
    nor = s.bump(s.mul(s.inv(pebble), grain), 0.00022, s.bump(fine, 0.00005))
    nor = s.bump(s.inv(crease), 0.0009 * creases, nor)
    r = s.lerp(s.min(r, 0.85), 0.72, s.mul(c, 0.8))
    if not gilt:
        return s.out(col, r, 0.0, nor)
    k = gilt(s)
    gold = s.mul(k, s.ramp(s.noise(0.0035, 5, 0.7, seed=15), 0.70, 0.52))           # leaf is worn off in places
    col = s.mix(s.mix(col, dark, s.mul(k, 0.6)), (0.74, 0.47, 0.16), gold)
    return s.out(col, s.lerp(r, 0.30, gold), s.mul(gold, 0.95), s.bump(s.inv(k), 0.0005, nor))


@cached
def canvas(name="leinwand", color=(0.60, 0.50, 0.355), thread=0.0011, layer="M", rough=0.86, dirt=1.0, marks=None):
    """Plain-woven sailcloth: real over-and-under relief from the UVs, darker where hands and balls touched it."""
    s = Sh(name)
    u, v, _ = s.xyz(s.uv(layer))
    a, b = s.math("DIVIDE", u, thread), s.math("DIVIDE", v, thread)
    wa, wb = s.math("SINE", s.mul(a, math.pi)), s.math("SINE", s.mul(b, math.pi))
    chk = s.math("PINGPONG", s.add(s.math("FLOOR", a), s.math("FLOOR", b)), 1.0)
    ha = s.add(s.mul(s.abs(wa), 0.6), s.mul(s.mul(s.abs(wb), s.sub(s.mul(chk, 2), 1)), 0.4))
    hb = s.add(s.mul(s.abs(wb), 0.6), s.mul(s.mul(s.abs(wa), s.sub(1, s.mul(chk, 2))), 0.4))
    h = s.max(ha, hb)
    slub = s.max(s.ramp(s.noise(0.0012, 2, coord=s.uv(layer), stretch=(30, 1, 1), seed=2), 0.6, 0.8), s.ramp(s.noise(0.0012, 2, coord=s.uv(layer), stretch=(1, 30, 1), seed=3), 0.6, 0.8))
    cloud = s.ramp(s.noise(0.03, 5, 0.6, seed=4), 0.3, 0.78)
    col = s.mix(tuple(x * 0.80 for x in color), tuple(min(1, x * 1.1) for x in color), cloud)
    col = s.shade(col, s.add(0.55, s.mul(h, 0.6)))
    col = s.mix(col, s.shade(col, 1.25), s.mul(slub, 0.5))
    stain = s.ramp(s.noise(0.05, 4, 0.6, seed=6), 0.55, 0.8)
    col = s.shade(col, (0.72, 0.60, 0.46), s.mul(stain, 0.6 * dirt))
    c = s.ramp(s.cavity(0.008), 0.25, 0.9)
    col = s.mix(col, (0.05, 0.032, 0.018), s.mul(c, 0.65 * dirt))
    if marks:
        k = marks(s)
        col = s.mix(col, s.shade(k[1], s.add(0.6, s.mul(h, 0.5))), s.mul(k[0], s.ramp(s.add(h, s.mul(s.noise(0.004, 3), 0.7)), 0.45, 0.85)))
    return s.out(col, rough, 0.0, s.bump(h, 0.00035, s.bump(slub, 0.0001)))


@cached
def tin(name, color, picture=None, rough=0.24, chips=1.0, under=(0.40, 0.385, 0.36), edge_d=0.0022):
    """
    Printed and varnished toy tin: colours come from `picture(s, base)`, worn through to bright tin along the edges, with
    a little rust where it is bare.
    """
    s = Sh(name)
    big, fine = s.noise(0.010, 3, 0.5, seed=1), s.noise(0.0017, 3, 0.6, seed=2)
    v = s.add(s.add(s.edge(edge_d), s.mul(s.sub(big, 0.5), 1.0)), s.mul(s.sub(fine, 0.5), 0.45))
    lo = 0.74 - 0.16 * (chips - 1)
    chip = s.ramp(v, lo, lo + 0.03) if chips else 0.0
    age = s.ramp(s.noise(0.04, 4, seed=6), 0.3, 0.75)
    col = s.mix(tuple(x * 0.84 for x in color), tuple(min(1, x * 1.08) for x in color), age)
    if picture:
        col = picture(s, col)
    col = s.shade(col, (0.86, 0.78, 0.62), 0.45)                                  # yellowed varnish
    crackle = s.mul(s.ramp(s.cells(0.0052, feature="DISTANCE_TO_EDGE"), 0.03, 0.0), s.ramp(s.noise(0.02, 3, seed=12), 0.5, 0.68))
    col = s.shade(col, (0.55, 0.45, 0.35), s.mul(crackle, 0.45))
    bare = s.mix(under, (0.17, 0.062, 0.022), s.ramp(s.noise(0.0035, 3, seed=8), 0.52, 0.72))
    col = s.mix(col, bare, chip)
    c = s.ramp(s.add(s.cavity(0.004), s.mul(s.sub(s.noise(0.006, 4, seed=5), 0.5), 0.6)), 0.3, 0.95)
    col = s.mix(col, (0.030, 0.018, 0.010), s.mul(c, 0.6))
    smudge = s.ramp(s.noise(0.015, 4, 0.55, distortion=2.0, seed=9), 0.45, 0.72)
    r = s.add(rough, s.add(s.mul(smudge, 0.13), s.mul(crackle, 0.2)))
    r = s.lerp(r, 0.45, chip)
    r = s.lerp(r, 0.7, s.mul(c, 0.6))
    nor = s.bump(s.noise(0.007, 2, seed=14), 0.00008)
    return s.out(col, r, s.mul(chip, 0.8), s.bump(s.inv(chip), 0.00007, nor) if chips else nor)


_FLAT = {"weide": (0.5, 0.3, 0.13), "rute": (0.55, 0.34, 0.15), "segeltuch": (0.6, 0.5, 0.35), "leder_petrol": (0.016, 0.082, 0.088), "leder_braun": (0.17, 0.07, 0.03), "lack_schwarz": (0.012, 0.012, 0.013), "filz_rot": (0.19, 0.016, 0.014), "nussbaum": (0.17, 0.075, 0.032), "buche": (0.55, 0.33, 0.16), "esche": (0.5, 0.33, 0.18), "eiche": (0.33, 0.2, 0.1), "messing": (0.8, 0.52, 0.2), "messing_blank": (0.9, 0.62, 0.27), "stahl": (0.5, 0.5, 0.51),
         "brueniert": (0.06, 0.065, 0.08), "schmiedestahl": (0.2, 0.195, 0.19), "eisen": (0.09, 0.085, 0.08), "guss": (0.03, 0.03, 0.032), "lack_rot": (0.27, 0.02, 0.016), "lack_petrol": (0.014, 0.10, 0.11), "emaille_creme": (0.8, 0.72, 0.55), "filz": (0.05, 0.012, 0.012),
         "lack_senf": (0.58, 0.30, 0.03), "leder": (0.36, 0.03, 0.02), "leinwand": (0.6, 0.5, 0.35), "gravur": (0.02, 0.012, 0.008), "kupfer": (0.8, 0.36, 0.2), "glockenmessing": (0.85, 0.56, 0.22)}


def _flat(m):
    """Draft stand-in for a baked material."""
    if not m.get("bake"):
        return m
    key = max((k for k in _FLAT if m.name.startswith(k)), key=len, default=None)
    metallic = key in ("messing", "messing_blank", "stahl", "brueniert", "eisen", "schmiedestahl", "kupfer", "glockenmessing")
    return raw("entwurf_" + m.name, _FLAT.get(key, (0.5, 0.5, 0.5)), 0.28 if metallic else 0.5, 1.0 if metallic else 0.0)


class Part(a_kit.Part):
    """
    Same interface as a_kit.Part, but bakes one object per MATERIAL instead of one per node and material: every object is a
    full Cycles run, and parts with many moving nodes took ten minutes. The nodes are cut apart again afterwards.
    """

    def finish(self, samples=10):
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.kernel_optimization_level = "OFF"
        nodes, groups = [], {}
        if DRAFT:
            self.items = [(o, [_flat(m) for m in mats], node, sharp) for o, mats, node, sharp in self.items]
        for o, mats, node, sharp in self.items:
            node = node or ""
            if node not in nodes:
                nodes.append(node)
            me = o.data
            co = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", co)
            if not np.isfinite(co).all():
                raise ValueError(f"{self.name}: invalid point in an object of {mats[0].name}")     # would ruin all UVs
            me.transform(TO_BLENDER)
            idx = np.zeros(len(me.polygons), np.int32)
            if len(mats) > 1:
                me.polygons.foreach_get("material_index", idx)
            me.materials.clear()
            for m in mats:
                me.materials.append(m)
            me.polygons.foreach_set("material_index", idx)
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(sharp))
            me.attributes.new("node", "INT", "FACE").data.foreach_set("value", np.full(len(me.polygons), nodes.index(node), np.int32))
            groups.setdefault(tuple(m.name for m in mats), []).append(o)
        objs = []
        for names, os_ in groups.items():
            o = join(os_)
            o.name = names[0]
            t = o.modifiers.new("t", "TRIANGULATE")
            t.keep_custom_normals = True
            w = o.modifiers.new("w", "WEIGHTED_NORMAL")
            w.keep_sharp, w.weight = True, 60
            objs.append(apply(o))
        baked = [o for o in objs if all(m.get("bake") for m in o.data.materials)]
        self.density = 0
        if baked:
            self._pack(baked)
            atlas = self._bake(baked, samples)
            for o in baked:
                o.data.materials.clear()
                o.data.materials.append(atlas)
                o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
        # one object per node and exported material
        done = {}
        for o in ([join(baked)] if baked else []) + [o for o in objs if o not in baked]:
            mats = list(o.data.materials)
            idx = np.empty(len(o.data.polygons), np.int32)
            o.data.attributes["node"].data.foreach_get("value", idx)
            for k in sorted(set(idx.tolist())):
                bm = bmesh.new()
                bm.from_mesh(o.data)
                bm.faces.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[f for f, i in zip(bm.faces, idx) if i != k], context="FACES")
                me = bpy.data.meshes.new("k")
                bm.to_mesh(me)
                bm.free()
                for m in mats:
                    if m.name not in [x.name for x in me.materials if x]:
                        me.materials.append(m)
                c = bpy.data.objects.new("k", me)
                bpy.context.scene.collection.objects.link(c)
                done.setdefault(nodes[k], []).append(c)
            bpy.data.objects.remove(o)
        for node, os_ in done.items():
            o = join(os_)
            o.name = o.data.name = node or "fest"
            for lay in ("M", "L"):
                o.data.uv_layers.remove(o.data.uv_layers[lay])
            o.data.uv_layers["A"].name = "UVMap"
            # sharp_edge has to stay: the custom normals are stored relative to the smooth fans between the sharp edges
            if "node" in o.data.attributes:
                o.data.attributes.remove(o.data.attributes["node"])
            if node in self.pivots:
                at = TO_BLENDER @ self.pivots[node]
                o.data.transform(Matrix.Translation(-at))
                o.location = at
                o["pivot"] = [float(x) for x in self.pivots[node]]     # quantization moves node origins, so the view reads this
        for name in [n for n in self.pivots if n not in done]:
            e = bpy.data.objects.new(name, None)
            bpy.context.scene.collection.objects.link(e)
            e.location = TO_BLENDER @ self.pivots[name]
        raw_glb = WORK / f"{self.name}.glb"
        out = (WORK / "klein" if DRAFT else blend.PUBLIC / "models" / "parts") / f"{self.name}.glb"
        out.parent.mkdir(exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(raw_glb), export_format="GLB", export_yup=True, export_apply=True, export_tangents=False, export_extras=True)
        r = subprocess.run(["node", str(ROOT / "pipeline/parts/d_export.mjs"), str(raw_glb), str(out)], cwd=ROOT, check=True, capture_output=True, text=True)
        print(f"[{self.name}] {r.stdout.strip().splitlines()[-1]}, {self.density * self.px / 100:.0f} px/cm, Knoten {sorted(n or 'fest' for n in done)}, {time.time() - self.t:.0f} s", flush=True)
        return out


def engraved(): return paint("gravur", (0.020, 0.012, 0.008), 0.55)


# ------------------------------------------------------------------------------------------------------ components


def helix(r, turns, length, wire, at=(0, 0, 0), direction=(0, 1, 0), per=20, sides=8, flat=0.9, density=1.0):
    """Coil spring along `direction`, both ends ground flat (the last turns lie close together)."""
    n = int(turns * per)
    pts = []
    for i in range(n + 1):
        t = i / n * turns
        rise = np.interp(t, [0, flat, turns - flat, turns], [0, wire * 2.1 * flat, length - wire * 2.1 * flat, length])
        a = 2 * math.pi * t
        pts.append((r * math.cos(a), rise, -r * math.sin(a)))
    return aim(tube(pts, wire, sides, density=density), at, direction)


def hexagon(r):
    return [(r * math.cos(i * math.pi / 3), r * math.sin(i * math.pi / 3)) for i in range(6)]


def nut(at, direction=(0, 1, 0), r=0.004, h=0.003, turn=0.0):
    """Hexagon nut with a domed end of the bolt."""
    o = [lathe([(0, 0), (r, 0, r * 0.12), (r, h, r * 0.16), (0, h)], seg=6, fil=2), lathe([(0, h * 0.9), (r * 0.5, h * 0.9), (r * 0.5, h * 1.25, r * 0.1), (r * 0.25, h * 1.42), (0, h * 1.45)], seg=14, fil=2)]
    return [aim(place(x, rot=("y", turn)), at, direction) for x in o]


def washer(at, direction=(0, 1, 0), r=0.005, h=0.0009, bore=0.0):
    prof = [(bore, 0), (r, 0, h * 0.3), (r, h, h * 0.4), (bore, h)]
    return lathe(prof, at, direction, seg=28, fil=2)


def bearing(p, at, axis=(0, 0, 1), r=0.007, w=0.004, mat=None, node=None):
    """Turned brass bush with a steel pin that ends in a slotted head."""
    a = np.array(axis, float)
    p.add(lathe([(0, 0), (r * 1.25, 0), (r * 1.25, w * 0.35, w * 0.12), (r, w * 0.5, w * 0.1), (r, w, w * 0.2), (0, w)], at, axis, 32), mat or brass(), node)
    p.add(screw(tuple(np.array(at) + a * w), axis, r * 0.55, r * 0.22), steel(), node)


def feet(p, pts, r=0.007, h=0.0025, mat=None):
    for x, z in pts:
        p.add(cyl(r, h, (x, 0, z), bevel=0.0006, seg=14), mat or felt())


def plaque(p, s, at, w, h, plane="xy", size=None, node=None, rivets=True, up=0.0):
    """Little engraved brass plate; `at` = middle of its back."""
    n = Vector({"xy": (0, 0, 1), "zy": (1, 0, 0), "xz": (0, 1, 0), "-zy": (-1, 0, 0), "-xy": (0, 0, -1)}[plane])
    pl = plane.lstrip("-")
    turn = ("y", 180) if plane[0] == "-" else None
    front = lambda d: Vector(at) + n * d
    p.add(plate(rrect(w, h, h * 0.22), 0.0011, tuple(front(0.0005)), pl, 0.0003), brass_bright(), node)
    p.add(text(s, size or h * 0.62, tuple(front(0.00115) + Vector((0, up, 0))), pl, 0.0002, rot=turn, res=2, density=1.6), engraved(), node)
    if rivets:
        u = Vector({"xy": (1, 0, 0), "zy": (0, 0, 1), "xz": (1, 0, 0)}[pl])
        for sg in (-1, 1):
            p.add(rivet(tuple(front(0.001) + u * sg * (w / 2 - h * 0.18)), tuple(n), h * 0.075, h * 0.045, 8), brass(), node)


def number(p, n, at, plane="xy", w=0.026, h=0.0075, node=None):
    """Adele's inventory number."""
    plaque(p, f"Nº {n}", at, w, h, plane, node=node)


def strike_plate(p, x, rod=0.022, node="platte", y=0.067, mat=None):
    """
    The plate every trigger of this family has: cream enamel with a dark red ring and dot, front face at local x, pushed in
    by 12 mm. A guide rod of the given length runs forward into the machine.
    """
    f = x + 0.0002
    p.add(plate(rrect(0.0896, 0.1085, 0.014, 8, 0, 0.0652), 0.0086, (f + 0.0043, 0, 0), "zy", 0.0024, res=4, density=1.2), cream(chips=1.9, edge_d=0.004), node, 1.4)
    p.add(place(ring(0.0245, 0.0034, direction=(1, 0, 0), seg=64, sides=10), (f + 0.0002, 0.0655, 0), scale=(0.32, 1, 1)), red(chips=0.5), node, 80)
    p.add(lathe([(0, -0.001), (0.0092, -0.001), (0.0092, 0.0003, 0.0003), (0.0066, 0.0009, 0.0006), (0, 0.0011)], (f, 0.0655, 0), (-1, 0, 0), 32), red(chips=0.5), node)
    for yy in (0.0215, 0.1095):
        for z in (-0.0355, 0.0355):
            p.add(rivet((f + 0.0001, yy, z), (-1, 0, 0), 0.0024, 0.0009), brass(), node)
    # back: riveted cross stay, boss and rod
    b = f + 0.0086
    p.add(plate(rrect(0.074, 0.013, 0.005, 5, 0, y), 0.0024, (b + 0.0011, 0, 0), "zy", 0.0006), brass(), node)
    p.add(plate(rrect(0.013, 0.074, 0.005, 5, 0, y), 0.0020, (b + 0.0009, 0, 0), "zy", 0.0006), brass(), node)
    for dy, dz in ((0, 0.031), (0, -0.031), (0.031, 0), (-0.031, 0)):
        p.add(rivet((b + 0.0021, y + dy, dz), (1, 0, 0), 0.0022, 0.0011), brass(), node)
    p.add(lathe([(0, 0), (0.0095, 0), (0.0095, 0.003, 0.0008), (0.0062, 0.0045, 0.001), (0.0062, 0.008, 0.001), (0, 0.008)], (b + 0.002, y, 0), (1, 0, 0), 32), brass(), node)
    p.add(cyl(0.0034, rod, (b + 0.006, y, 0), (1, 0, 0), 0.0006, 20), mat or steel(), node)


def wrap(o, r, at=(0, 0, 0)):
    """Bends something flat in the xy plane (facing +Z) around an upright cylinder of radius r."""
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    x, y, z = co.reshape(-1, 3).T
    a, q = x / r, r + z
    me.vertices.foreach_set("co", np.stack([q * np.sin(a) + at[0], y + at[1], q * np.cos(a) + at[2]], 1).ravel())
    me.update()
    return o


def star_badge(p, at, direction, r=0.0095, node=None, turn=0.0):
    """Goal badge: brass disc with a raised star, facing `direction`; the star points up."""
    d = Vector(direction).normalized()
    side = Vector((0, 1, 0)).cross(d).normalized() if abs(d.y) < 0.99 else Vector((1, 0, 0))
    up = d.cross(side)
    m = Matrix((side, up, d)).transposed().to_4x4()
    m = Matrix.Translation(at) @ m
    p.add(place(lathe([(0, -0.001), (r, -0.001), (r, 0.0008, 0.0004), (r * 0.9, 0.0013, 0.0003), (r * 0.82, 0.0006, 0.0003), (0, 0.0006)], direction=(0, 0, 1), seg=36, fil=2), m), brass(), node)
    p.add(place(plate(star(r * 0.70, 0.46, turn=90 + turn), 0.0011, (0, 0, 0.0009), "xy", 0.0004, res=1), m), brass_bright(), node, 25)
    p.add(place(cyl(r * 0.8, 0.0003, (0, 0, 0.00045), (0, 0, 1), 0.0001, 28), m), red(chips=0), node)


def moulding(size, at=(0, 0, 0), lip=0.004, r=0.004):
    """Wooden plinth with an ogee edge; `at` = centre of its base, size = outer (x, height, z)."""
    w, h, d = size
    prof = fillet([(0, 0), (0, h * 0.42, lip * 0.25), (-lip * 0.35, h * 0.46), (-lip * 0.35, h * 0.54, lip * 0.1), (-lip * 0.55, h * 0.60, lip * 0.3), (-lip, h, lip * 0.35), (-lip * 1.8, h)], 3)
    rings = []
    for off, y in prof:
        rings.append([(x + at[0], y + at[1], -z + at[2]) for x, z in rrect(w + 2 * off, d + 2 * off, max(r + off, 0.0008), 4)])
    K = len(rings[0])
    q = K // 4
    return sweep(rings, [(i * q, (i + 1) * q - 1, 0, 1.0) for i in range(4)], caps=True)


def show(name, views=((-38, 66), (42, 62)), **k):
    if DRAFT:
        k = {"size": 760, "samples": 20, **k}
    return lambda: studio([(name, (0, 0, 0), 0)], ("entwurf_" if DRAFT else "") + name, views, **k)


def tray(p, at, half, rim, wall, node, floor=0.0035, r=0.018, mat=None):
    """Square dish with round corners; `at` = middle of the top of its floor, half = inner half width. Lined with felt."""
    x, y, z = at
    o = half + wall
    m = mat or walnut()
    p.add(plate(rrect(2 * o, 2 * o, r + wall, 7, x, z), rim + floor, (0, y + (rim - floor) / 2, 0), "xz", 0.0014, holes=[rrect(2 * half, 2 * half, r, 7, x, z)]), m, node)
    p.add(plate(rrect(2 * o - 0.002, 2 * o - 0.002, r + wall - 0.001, 7, x, z), floor * 0.9, (0, y - floor * 0.62, 0), "xz", 0.0006), m, node)
    p.add(plate(rrect(2 * half + 0.001, 2 * half + 0.001, r, 7, x, z), 0.0008, (0, y - 0.0004, 0), "xz", 0.0002), felt("filz_rot", (0.19, 0.016, 0.014)), node)


def target(p, at, r, node=None):
    """The mark of every trigger, lying flat: cream enamel disc with a dark red ring and dot; `at` = middle of its top."""
    x, y, z = at
    p.add(lathe([(0, -0.004), (r, -0.004), (r, 0, 0.0007), (0, 0)], at, seg=56), cream(chips=1.6), node)
    for a, b in ((r * 0.62, r * 0.80), (0.0, r * 0.26)):
        p.add(lathe([(a, -0.001), (b, -0.001), (b, 0.0003, 0.0001), (a, 0.0003, 0.0001 if a else 0)] if a else [(0, -0.001), (b, -0.001), (b, 0.0003, 0.0001), (0, 0.0003)], at, seg=56, fil=1), red(chips=0.6), node)
    p.add(ring(r + 0.0006, 0.0011, (x, y - 0.0004, z), (0, 1, 0), 56, 8), brass(), node)


def melt(solids, voxel=0.0013, smooth=10, tris=9000, density=1.0):
    """Union of solids, melted into one soft skin (padded leather, cast shapes); UVs are projected."""
    o = join(solids)
    r = o.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    m = o.modifiers.new("s", "SMOOTH")
    m.factor, m.iterations = 0.5, smooth
    apply(o)
    d = o.modifiers.new("d", "DECIMATE")
    d.ratio = min(1.0, tris / max(1, 2 * len(o.data.polygons)))
    apply(o)
    return project_uv(o, 0, density)


def egg(at, half, power=2.0, n=40, rot=None):
    """Superellipsoid: power 2 = ellipsoid, higher = boxier."""
    o = ball(1.0, n)
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    v = co.reshape(-1, 3)
    v /= (np.abs(v) ** power).sum(1, keepdims=True) ** (1 / power)
    me.vertices.foreach_set("co", (v * np.array(half)).ravel())
    return place(o, at, rot)


def on_skin(o, pts, lift=0.0):
    """Moves points onto the surface of o (closest point) and `lift` above it. Returns points and normals."""
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    bm.from_mesh(o.data)
    t = BVHTree.FromBMesh(bm)
    bm.free()
    out, nor = [], []
    for q in pts:
        c, n, _, _ = t.find_nearest(Vector(q))
        out.append(tuple(c + n * lift))
        nor.append(tuple(n))
    return out, nor
