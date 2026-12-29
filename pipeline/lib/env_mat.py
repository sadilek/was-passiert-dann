"""Materials for rooms: tileable scans on own geometry, and layered 'unique' surfaces that get baked to textures."""
import pathlib

import bpy
import numpy as np
from PIL import Image

from . import polyhaven

_cache: dict = {}
used: set = set()          # texture assets of this room, for docs/CREDITS.md


def reset() -> None:
    _cache.clear()
    used.clear()


def image(path, data: bool = False) -> bpy.types.Image:
    key = ("img", str(path), data)
    if key not in _cache:
        img = bpy.data.images.load(str(path), check_existing=False)
        img.colorspace_settings.name = "Non-Color" if data else "sRGB"
        _cache[key] = img
    return _cache[key]


def tile_size(asset: str) -> float:
    """Metres that one repetition of a Poly Haven texture covers (from its metadata)."""
    d = polyhaven.CACHE / "_textures.json"
    if not d.exists():
        d.parent.mkdir(parents=True, exist_ok=True)
        d.write_bytes(polyhaven._get("https://api.polyhaven.com/assets?t=textures"))
    import json
    dims = json.loads(d.read_text()).get(asset, {}).get("dimensions") or [2000]
    return dims[0] / 1000 or 2.0


def _adjust(src: pathlib.Path, dst: pathlib.Path, tint, sat, gamma, contrast) -> pathlib.Path:
    if dst.exists() and dst.stat().st_mtime > src.stat().st_mtime:
        return dst
    a = (np.asarray(Image.open(src).convert("RGB"), np.float32) / 255) ** 2.2
    lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    a = lum[..., None] + (a - lum[..., None]) * sat
    m = a.mean((0, 1))
    a = m + (a - m) * contrast
    a = np.clip(a * np.asarray(tint, np.float32), 0, 1) ** (gamma / 2.2)
    dst.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(dst, quality=95)
    return dst


def _orm(maps: dict, dst: pathlib.Path, rough, metal) -> pathlib.Path:
    tag = dst.with_suffix(".txt")
    sig = f"{rough} {metal}"
    if dst.exists() and tag.exists() and tag.read_text() == sig:
        return dst
    r = np.asarray(Image.open(maps["Rough"]).convert("L"), np.float32) / 255
    ao = np.asarray(Image.open(maps["AO"]).convert("L"), np.float32) / 255 if "AO" in maps else np.ones_like(r)
    if metal is None:
        me = np.asarray(Image.open(maps["Metal"]).convert("L"), np.float32) / 255 if "Metal" in maps else np.zeros_like(r)
    else:
        me = np.full_like(r, metal)
    r = np.clip(r * rough[0] + rough[1], 0.04, 1)
    dst.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.stack([ao, r, me], -1) * 255 + 0.5).astype(np.uint8)).save(dst, quality=95)
    tag.write_text(sig)
    return dst


def tex(asset: str, res: str = "2k", size: float | None = None, tint=(1, 1, 1), sat=1.0, gamma=1.0, contrast=1.0,
        rough=(1.0, 0.0), metal=None, normal=1.0, px: int | None = None, name: str | None = None):
    """
    Tileable scan as a glTF-safe Principled material. `size` = metres per repetition (default: real size of the scan).
    Colour changes are burnt into a copy of the texture, so the exported GLB looks like the preview.
    `px` caps the exported resolution. The material carries `size`, which Room.box() etc. use for metre-true UVs.
    """
    name = name or asset
    if name in _cache:
        return _cache[name]
    maps = polyhaven.texture(asset, res)
    used.add(asset)
    work = polyhaven.CACHE.parent / "adjusted"
    plain = tuple(tint) == (1, 1, 1) and sat == gamma == contrast == 1.0
    sig = "_".join(f"{v:.3g}" for v in (*tint, sat, gamma, contrast))
    diff = maps["Diffuse"] if plain else _adjust(maps["Diffuse"], work / f"{asset}_{res}_{sig}.jpg", tint, sat, gamma, contrast)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]

    def node(path, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = image(path, data)
        return n
    nt.links.new(node(diff, False).outputs[0], b.inputs["Base Color"])
    if "Rough" in maps:
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        orm = _orm(maps, work / f"{name}_{res}_orm.jpg", rough, metal)
        nt.links.new(node(orm, True).outputs[0], sep.inputs[0])
        nt.links.new(sep.outputs[1], b.inputs["Roughness"])
        nt.links.new(sep.outputs[2], b.inputs["Metallic"])
    if "nor_gl" in maps:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal
        nt.links.new(node(maps["nor_gl"], True).outputs[0], nm.inputs["Color"])
        nt.links.new(nm.outputs[0], b.inputs["Normal"])
    m["size"] = size or tile_size(asset)
    if px:
        m["px"] = px
    _cache[name] = m
    return m


def plain(name: str, color, rough=0.5, metal=0.0, emission=None, strength=0.0, alpha=1.0, image_path=None, game_color=None):
    """
    Untextured (or one-image) material. `emission` makes it glow in game and in Cycles.
    game_color: other base colour in the game only, while the bake keeps `color`. For surfaces right next to a lamp, whose
    lightmap is so bright that they burn out to a flat white patch (the inside of a lamp shade).
    """
    if name in _cache:
        return _cache[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if image_path:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = image(image_path)
        m.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    m["size"] = 1.0
    if game_color:
        m["game_color"] = game_color
    _cache[name] = m
    return m


class Layers:
    """
    Small node DSL for layered surfaces (plaster over brick, grime, stains …). Coordinates `P` are metres on the surface
    (u, v), so layers keep their real scale. The result is baked by Room.unique(); it never reaches the GLB as nodes.

        L = Layers("wand")
        brick, plaster = L.scan("brick_wall_02"), L.scan("plastered_wall_03")
        mask = L.ramp(L.noise(0.9, detail=6), 0.55, 0.6)
        L.out(L.blend(plaster, brick, mask), bump=mask, bump_height=-0.006)
    """

    def __init__(self, name: str):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        uv = self.nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "Metres"
        self.P = uv.outputs[0]

    def _n(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, v, socket):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, socket)
        elif isinstance(v, (int, float)) and socket.type in ("RGBA", "VECTOR"):
            socket.default_value = (v, v, v, 1) if socket.type == "RGBA" else (v, v, v)
        elif isinstance(v, (tuple, list)) and socket.type == "RGBA":
            socket.default_value = (*v[:3], 1)
        else:
            socket.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        n = self._n("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.link(a, n.inputs[0])
        self.link(b, n.inputs[1])
        return n.outputs[0]

    def mul(self, a, b): return self.math("MULTIPLY", a, b)
    def add(self, a, b): return self.math("ADD", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)
    def max(self, a, b): return self.math("MAXIMUM", a, b)
    def inv(self, a): return self.math("SUBTRACT", 1.0, a)

    def xy(self):
        s = self._n("ShaderNodeSeparateXYZ")
        self.link(self.P, s.inputs[0])
        return s.outputs[0], s.outputs[1]

    def map(self, scale=(1, 1), offset=(0, 0), rot=0.0, warp=None):
        n = self._n("ShaderNodeMapping")
        self.link(self.P if warp is None else warp, n.inputs[0])
        n.inputs["Location"].default_value = (*offset, 0)
        n.inputs["Rotation"].default_value = (0, 0, np.radians(rot))
        n.inputs["Scale"].default_value = (*scale, 1)
        return n.outputs[0]

    def noise(self, size=1.0, detail=4.0, rough=0.55, stretch=(1, 1), offset=(0, 0), distortion=0.0):
        """fBm noise 0…1 whose features are about `size` metres large; `stretch` lengthens them along u or v."""
        n = self._n("ShaderNodeTexNoise")
        self.link(self.map((1 / size / stretch[0], 1 / size / stretch[1]), offset), n.inputs["Vector"])
        n.inputs["Scale"].default_value = 1
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = distortion
        return n.outputs[0]

    def ramp(self, v, lo, hi):
        """Smoothstep from 0 at `lo` to 1 at `hi` (lo > hi inverts)."""
        n = self._n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.link(v, n.inputs[0])
        if lo > hi:
            n.inputs[1].default_value, n.inputs[2].default_value = hi, lo
            return self.inv(n.outputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = lo, hi
        return n.outputs[0]

    def mix(self, a, b, f, mode="MIX"):
        n = self._n("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.link(f, n.inputs[0])
        self.link(a, n.inputs[6])
        self.link(b, n.inputs[7])
        return n.outputs[2]

    def scan(self, asset, res="2k", size=None, rot=0.0, offset=(0, 0), tint=(1, 1, 1), sat=1.0, val=1.0, rough=(1.0, 0.0), normal=1.0):
        """A scanned material as a layer: dict with color, rough, normal, height, ao."""
        maps = polyhaven.texture(asset, res)
        used.add(asset)
        s = 1 / (size or tile_size(asset))
        vec = self.map((s, s), offset, rot)

        def t(key, data=True):
            if key not in maps:
                return None
            n = self._n("ShaderNodeTexImage")
            n.image = image(maps[key], data)
            self.link(vec, n.inputs[0])
            return n.outputs[0]
        hsv = self._n("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = sat
        hsv.inputs["Value"].default_value = val
        self.link(t("Diffuse", False), hsv.inputs["Color"])
        col = self.mix(hsv.outputs[0], tint, 1.0, "MULTIPLY") if tuple(tint) != (1, 1, 1) else hsv.outputs[0]
        r = self.add(self.mul(t("Rough"), rough[0]), rough[1])
        nor = t("nor_gl")
        if rot and nor is not None:       # turn the tangent-space vector with the texture
            nor = self._rotate_normal(nor, -rot)
        if normal != 1.0 and nor is not None:
            nor = self.mix((0.5, 0.5, 1.0), nor, normal)
        return {"color": col, "rough": r, "normal": nor, "height": t("Displacement"), "ao": t("AO")}

    def _rotate_normal(self, nor, deg):
        sub = self._n("ShaderNodeVectorMath", operation="SUBTRACT")
        self.link(nor, sub.inputs[0])
        sub.inputs[1].default_value = (0.5, 0.5, 0)
        rot = self._n("ShaderNodeVectorRotate", rotation_type="Z_AXIS")
        self.link(sub.outputs[0], rot.inputs[0])
        rot.inputs["Angle"].default_value = np.radians(deg)
        add = self._n("ShaderNodeVectorMath", operation="ADD")
        self.link(rot.outputs[0], add.inputs[0])
        add.inputs[1].default_value = (0.5, 0.5, 0)
        return add.outputs[0]

    def hash(self, v, seed=0.0):
        """Random 0…1 per integer value."""
        n = self._n("ShaderNodeTexWhiteNoise", noise_dimensions="1D")
        self.link(self.add(v, seed), n.inputs["W"])
        return n.outputs[0]

    def boards(self, asset, width=0.15, length=None, along="u", gap=0.002, res="2k", size=None, grain="u", tone=0.25, tint=(1, 1, 1),
               sat=1.0, val=1.0, rough=(1.0, 0.0), normal=1.0, seed=0.0, depth=0.003):
        """
        Boards cut from a seamless wood scan: every board gets its own piece of the scan and its own tone, with dark gaps.
        along = surface axis the boards run along, grain = texture axis the grain runs along, length = distance of butt
        joints (None = full length). Returns (layer, gap mask, bump) – feed bump to out().
        """
        maps = polyhaven.texture(asset, res)
        used.add(asset)
        s = 1 / (size or tile_size(asset))
        u, v = self.xy()
        a, c = (u, v) if along == "u" else (v, u)
        q = self.math("DIVIDE", c, width)
        row = self.math("FLOOR", q)
        fr = self.math("FRACT", q)
        bid = row
        edge = self.math("MINIMUM", fr, self.inv(fr))
        edge = self.mul(edge, width)                                   # metres to the next long edge
        if length:
            p = self.add(self.math("DIVIDE", a, length), self.mul(self.hash(row, seed + 7.7), 1.0))
            bid = self.add(row, self.mul(self.math("FLOOR", p), 131.0))
            fp = self.math("FRACT", p)
            edge = self.math("MINIMUM", edge, self.mul(self.math("MINIMUM", fp, self.inv(fp)), length))
        h1, h2, h3 = self.hash(bid, seed), self.hash(bid, seed + 3.3), self.hash(bid, seed + 5.1)
        ta = self.add(self.mul(a, s), h1)
        tc = self.add(self.mul(c, s), h2)
        cb = self._n("ShaderNodeCombineXYZ")
        self.link(ta if grain == "u" else tc, cb.inputs[0])
        self.link(tc if grain == "u" else ta, cb.inputs[1])
        turn = 0 if grain == along else 90

        def t(key, data=True):
            if key not in maps:
                return None
            n = self._n("ShaderNodeTexImage")
            n.image = image(maps[key], data)
            self.link(cb.outputs[0], n.inputs[0])
            return n.outputs[0]
        hsv = self._n("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = sat
        self.link(self.mul(val, self.add(1 - tone / 2, self.mul(h3, tone))), hsv.inputs["Value"])
        self.link(self.add(0.496, self.mul(h1, 0.008)), hsv.inputs["Hue"])
        self.link(t("Diffuse", False), hsv.inputs["Color"])
        col = self.mix(hsv.outputs[0], tint, 1.0, "MULTIPLY")
        nor = t("nor_gl")
        if nor is not None and turn:
            nor = self._rotate_normal(nor, 90 if along == "v" else -90)
        if nor is not None and normal != 1.0:
            nor = self.mix((0.5, 0.5, 1.0), nor, normal)
        g = self.ramp(edge, gap * 1.2, gap * 0.4)
        bump = self.ramp(edge, 0.0, max(gap * 2.5, depth))             # rounded board edges
        lay = {"color": self.mix(col, (0.02, 0.014, 0.01), g), "rough": self.add(self.mul(t("Rough"), rough[0]), rough[1]),
               "normal": nor, "height": t("Displacement"), "ao": t("AO")}
        return lay, g, bump

    def spots(self, points):
        """Mask with soft discs at given places: points = [(u, v, radius, softness)], metres."""
        out = 0.0
        for u, v, rad, soft in points:
            d = self._n("ShaderNodeVectorMath", operation="DISTANCE")
            self.link(self.P, d.inputs[0])
            d.inputs[1].default_value = (u, v, 0)
            out = self.max(out, self.ramp(d.outputs["Value"], rad + soft, rad - soft))
        return out

    def blend(self, a: dict, b: dict, f) -> dict:
        """Layer b over layer a where f = 1."""
        out = {}
        for k in a:
            if a[k] is None or b.get(k) is None:
                out[k] = a[k]
            elif k in ("color", "normal"):
                out[k] = self.mix(a[k], b[k], f)
            else:
                out[k] = self.add(self.mul(a[k], self.inv(f)), self.mul(b[k], f))
        return out

    def tint(self, a: dict, color, f, rough=None) -> dict:
        """Multiplies a stain/grime colour into a layer; optionally pulls roughness to `rough`."""
        out = dict(a)
        out["color"] = self.mix(a["color"], color, f, "MULTIPLY")
        if rough is not None:
            out["rough"] = self.add(self.mul(a["rough"], self.inv(f)), self.mul(rough, f))
        return out

    def out(self, a: dict, bump=None, bump_height=0.004):
        """Final layer. `bump` (0…1) carves/raises edges by `bump_height` metres on top of the scanned normals."""
        self.link(a["color"], self.b.inputs["Base Color"])
        self.link(a["rough"], self.b.inputs["Roughness"])
        nor = None
        if a["normal"] is not None:
            nm = self._n("ShaderNodeNormalMap")
            nm.uv_map = "UVMap"
            self.link(a["normal"], nm.inputs["Color"])
            nor = nm.outputs[0]
        if bump is not None:
            bn = self._n("ShaderNodeBump")
            self.link(bump, bn.inputs["Height"])
            bn.inputs["Distance"].default_value = abs(bump_height)
            bn.invert = bump_height < 0
            if nor is not None:
                self.link(nor, bn.inputs["Normal"])
            nor = bn.outputs[0]
        if nor is not None:
            self.link(nor, self.b.inputs["Normal"])
        return self.m
