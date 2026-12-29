"""Baking and export of a Room: unique textures, prop atlas, second UVs, lightmaps, panorama, GLB, env.json."""
import json
import logging
import math
import subprocess
import time

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.ndimage import distance_transform_edt

from . import blend, env_denoise, env_ktx, env_mat, env_uv
from .env import B, B2G, ROOT, log, read_hdr, write_exr

QUALITY = {                       # lightmap samples, lightmap scale, panorama samples
    "draft": (48, 0.5, 64), "mid": (256, 1.0, 256), "final": (768, 1.0, 512),
}


def _select(o):
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.hide_render = False
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def _bake_image(o, w, h, uv_layer, kind, flt=None, samples=4, margin=0, sentinel=False, data=True):
    """Bakes object o into a new float image and returns it as h×w×4 (row 0 = v 0). alpha 0 = never written if sentinel."""
    s = bpy.context.scene
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = False
    s.cycles.use_denoising = False
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.glossy_bounces = 12, 8, 4
    s.cycles.sample_clamp_indirect = 10
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    img = bpy.data.images.new("bake", w, h, float_buffer=True, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    if sentinel:
        img.pixels.foreach_set(np.full(w * h * 4, -1, np.float32))
    nodes = []
    for m in {sl.material for sl in o.material_slots}:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
        nodes.append((m, n))
    _select(o)
    o.data.uv_layers.active = o.data.uv_layers[uv_layer]
    kw = {"pass_filter": set(flt)} if flt else {}
    if kind == "NORMAL":
        kw["normal_space"] = "TANGENT"
    bpy.ops.object.bake(type=kind, uv_layer=uv_layer, margin=margin, margin_type="EXTEND", use_clear=not sentinel, **kw)
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    for m, n in nodes:
        m.node_tree.nodes.remove(n)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)


def _signature(m) -> str:
    """Hash of a node tree, to skip re-baking unchanged unique surfaces."""
    import hashlib
    out = []
    for n in m.node_tree.nodes:
        out.append(n.bl_idname)
        out.append(repr([getattr(n, k, None) for k in ("operation", "blend_type", "invert", "interpolation_type")]))
        if n.type == "TEX_IMAGE" and n.image:
            out.append(n.image.filepath)
        for i in n.inputs:
            v = getattr(i, "default_value", None)
            out.append(repr(tuple(round(x, 5) for x in v) if hasattr(v, "__len__") and not isinstance(v, str) else v))
    out += [f"{l.from_node.name}.{l.from_socket.identifier}>{l.to_node.name}.{l.to_socket.identifier}" for l in m.node_tree.links]
    return hashlib.sha1("|".join(out).encode()).hexdigest()


def bake_uniques(r, only_missing=True):
    """Turns every Layers material into plain textures (colour, normal, roughness) and swaps the material."""
    d = r.work / "tex"
    d.mkdir(exist_ok=True)
    for name, q in r.uniques.items():
        o = q["obj"]
        m = o.data.materials[0]
        w, h = q["px"]
        f = {k: d / f"{name}_{k}.png" for k in ("diff", "nor", "orm")}
        sig = f"{_signature(m)} {w}x{h} {q['w']:.4f}x{q['h']:.4f}"
        tag = d / f"{name}.sig"
        if not (tag.exists() and tag.read_text() == sig and all(x.exists() for x in f.values())):
            t = time.time()
            hidden = [x for x in r.scene.objects if x is not o and not x.hide_render]
            for x in hidden:
                x.hide_render = True
            col = _bake_image(o, w, h, "UVMap", "DIFFUSE", ["COLOR"], 8)[::-1, :, :3]
            nor = _bake_image(o, w, h, "UVMap", "NORMAL", None, 8)[::-1, :, :3]
            rgh = _bake_image(o, w, h, "UVMap", "ROUGHNESS", None, 4)[::-1, :, :1]
            for x in hidden:
                x.hide_render = False
            srgb = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.maximum(col, 1e-8) ** (1 / 2.4) - 0.055)
            orm = np.concatenate([np.ones_like(rgh), rgh, np.zeros_like(rgh)], -1)
            for k, a in (("diff", srgb), ("nor", nor), ("orm", orm)):
                Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f[k])
            tag.write_text(sig)
            log(f"Textur {name} {w}×{h} in {time.time() - t:.0f} s")
        o.data.materials[0] = _pbr(f"u_{name}", f["diff"], f["nor"], f["orm"], px=max(w, h))
        o.data.uv_layers.remove(o.data.uv_layers["Metres"])


def _pbr(name, diff, nor, orm, px=None, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]

    def tex(p, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(str(p))
        n.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        return n.outputs[0]
    nt.links.new(tex(diff, False), b.inputs["Base Color"])
    s = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex(orm, True), s.inputs[0])
    nt.links.new(s.outputs[1], b.inputs["Roughness"])
    nt.links.new(s.outputs[2], b.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tex(nor, True), nm.inputs["Color"])
    nt.links.new(nm.outputs[0], b.inputs["Normal"])
    if px:
        m["px"] = px
    return m


# ------------------------------------------------------------------ prop atlas

def _source(sock, want=None):
    """Follows a socket back to its image: (image, channel or None, constant)."""
    chan = None
    while sock.is_linked:
        n = sock.links[0].from_node
        fs = sock.links[0].from_socket
        if n.type == "TEX_IMAGE":
            return n.image, chan
        if n.type in ("SEPARATE_COLOR", "SEPRGB"):
            chan = {"Red": 0, "Green": 1, "Blue": 2, "R": 0, "G": 1, "B": 2}[fs.name]
            sock = n.inputs[0]
        elif n.type == "NORMAL_MAP":
            sock = n.inputs["Color"]
        elif n.type == "MIX":
            sock = n.inputs[6] if n.inputs[6].is_linked else n.inputs[7]
        else:
            cand = [i for i in n.inputs if i.is_linked]
            if not cand:
                return None, None
            sock = cand[0]
    return None, None


def _pixels(img, px):
    p = bpy.path.abspath(img.filepath)
    im = Image.open(p) if p and not img.packed_file else None
    if im is None:
        w, h = img.size
        a = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(a)
        im = Image.fromarray((np.clip(a.reshape(h, w, 4)[::-1], 0, 1) * 255 + 0.5).astype(np.uint8))
    im = im.convert("RGB")
    return np.asarray(im.resize((px, px), Image.LANCZOS) if im.size != (px, px) else im, np.uint8)


def build_atlas(r, groups):
    """
    Packs the textures of all opaque single-tile prop materials into few big atlases (power-of-two tiles sized by how close
    the camera can get). groups: list of joined objects whose UV0 is remapped. Fewer draw calls, bounded texture memory.
    """
    mats, loose = {}, {}
    for o in groups:
        me = o.data
        n = len(me.polygons)
        mi = np.empty(n, np.int32)
        me.polygons.foreach_get("material_index", mi)
        ls = np.empty(n, np.int32)
        lt = np.empty(n, np.int32)
        me.polygons.foreach_get("loop_start", ls)
        me.polygons.foreach_get("loop_total", lt)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers["UVMap"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        lm = np.repeat(mi, lt)                                       # loops are stored in polygon order
        need = np.empty(n, np.float32)
        me.attributes["need"].data.foreach_get("value", need)
        ar = np.empty(n, np.float32)
        me.polygons.foreach_get("area", ar)
        u3 = np.empty(n, np.float32)
        me.attributes["uvarea"].data.foreach_get("value", u3)
        for k, sl in enumerate(o.material_slots):
            m = sl.material
            sel = lm == k
            if not sel.any() or not m.get("asset") or m.get("noatlas"):
                continue
            b = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None)
            f = mi == k
            dens = need[f].max() * math.sqrt(max(ar[f].sum(), 1e-9) / max(u3[f].sum(), 1e-9))    # texels per UV unit
            loose[m] = max(loose.get(m, 0.0), dens)
            if b is None or b.inputs["Alpha"].is_linked or b.inputs["Alpha"].default_value < 1:
                continue
            if b.inputs["Emission Strength"].default_value > 0 and (b.inputs["Emission Color"].is_linked):
                continue
            c = uv[sel]
            off = np.floor(c.min(0) + 0.002)
            c0 = c - off
            if c0.max() > 1.004:
                continue
            loose.pop(m, None)
            e = mats.setdefault(m.name, {"mat": m, "b": b, "use": [], "px": 0.0})
            e["px"] = max(e["px"], dens)
            e["use"].append((o, k, off))
    if not mats:
        return
    S = r.atlas_px
    cap = r.atlases * S * S
    lo, hi = 0.02, 4.0
    q = lambda f, e: int(2 ** min(11, max(6, round(math.log2(max(1, e["px"] * f))))))
    for _ in range(24):
        f = math.sqrt(lo * hi)
        if sum(q(f, e) ** 2 for e in mats.values()) <= cap:
            lo = f
        else:
            hi = f
    for m, dens in loose.items():                                    # glass, foliage, lamps: own textures, same texel density
        if "px" not in m:
            m["px"] = min(1024, max(128, q(lo, {"px": dens})))
    order = sorted(mats.values(), key=lambda e: -q(lo, e))
    page = [{k: np.zeros((S, S, 3), np.uint8) + np.array(v, np.uint8) for k, v in
             (("diff", (90, 80, 70)), ("nor", (128, 128, 255)), ("orm", (255, 200, 0)))} for _ in range(r.atlases)]
    # power-of-two squares in descending order fill a Morton curve without gaps
    cur = 0
    unit = 64
    n_unit = S // unit
    for e in order:
        px = q(lo, e)
        step = (px // unit) ** 2
        cur = (cur + step - 1) // step * step
        pg, idx = divmod(cur, n_unit * n_unit)
        x = y = 0
        for bit in range(10):
            x |= ((idx >> (2 * bit)) & 1) << bit
            y |= ((idx >> (2 * bit + 1)) & 1) << bit
        x, y = x * unit, y * unit
        cur += step
        b = e["b"]
        img, _ = _source(b.inputs["Base Color"])
        tile = _pixels(img, px).astype(np.float32) if img else np.zeros((px, px, 3), np.float32) + 255 * np.array(
            [max(0, 1.055 * c ** (1 / 2.4) - 0.055) for c in b.inputs["Base Color"].default_value[:3]], np.float32)
        page[pg]["diff"][y:y + px, x:x + px] = np.clip(tile, 0, 255)
        img, _ = _source(b.inputs["Normal"])
        if img:
            page[pg]["nor"][y:y + px, x:x + px] = _pixels(img, px)
        for name, ch in (("Roughness", 1), ("Metallic", 2)):
            img, c = _source(b.inputs[name])
            page[pg]["orm"][y:y + px, x:x + px, ch] = _pixels(img, px)[..., ch if c is None else c] if img else int(
                255 * b.inputs[name].default_value)
        e["page"], e["rect"] = pg, (x / S, 1 - (y + px) / S, px / S)
    used = sorted({e["page"] for e in order})
    d = r.work / "tex"
    d.mkdir(exist_ok=True)
    out = {}
    for pg in used:
        fs = {}
        for k, a in page[pg].items():
            fs[k] = d / f"atlas{pg}_{k}.png"
            Image.fromarray(a).save(fs[k], compress_level=1)
        out[pg] = _pbr(f"atlas{pg}", fs["diff"], fs["nor"], fs["orm"], px=S, double=True)
    log(f"Atlas: {len(order)} Materialien auf {len(used)} × {S}², Faktor {lo:.2f}, Belegung {cur / n_unit ** 2 / r.atlases:.0%}")
    big = [(e["mat"].name, q(lo, e)) for e in order[:12]]
    log("  größte Kacheln:", ", ".join(f"{n} {p}" for n, p in big))
    # remap
    per = {}
    for e in order:
        for o, k, off in e["use"]:
            per.setdefault(o.name, (o, []))[1].append((k, off, e))
    for o, lst in per.values():
        me = o.data
        n = len(me.polygons)
        mi, lt = np.empty(n, np.int32), np.empty(n, np.int32)
        me.polygons.foreach_get("material_index", mi)
        me.polygons.foreach_get("loop_total", lt)
        lm = np.repeat(mi, lt)
        lay = me.uv_layers["UVMap"].data
        uv = np.empty(len(me.loops) * 2, np.float32)
        lay.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        slot = {}
        for k, off, e in lst:
            x, y, sc = e["rect"]
            sel = lm == k
            uv[sel] = np.clip(uv[sel] - off, 0.001, 0.999) * sc + (x, y)
            pg = e["page"]
            if pg not in slot:
                me.materials.append(out[pg])
                slot[pg] = len(me.materials) - 1
            mi[lm_to_poly(mi, k)] = slot[pg]
        lay.foreach_set("uv", uv.ravel())
        me.polygons.foreach_set("material_index", mi)
        _drop_unused_slots(o)


def lm_to_poly(mi, k):
    return mi == k


def _drop_unused_slots(o):
    me = o.data
    n = len(me.polygons)
    mi = np.empty(n, np.int32)
    me.polygons.foreach_get("material_index", mi)
    used = sorted(set(mi.tolist()))
    mats = [me.materials[i] for i in used]
    remap = np.zeros(max(used) + 1, np.int32)
    for j, i in enumerate(used):
        remap[i] = j
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", remap[mi])
    me.update()


# ------------------------------------------------------------------ merging

def merge(r, fresh=()):
    """
    One mesh per lightmap (several materials = several draw calls), with 'LM' as second UV set. Objects with the proxy
    lm 'on:<unique>' take the lightmap texels of the surface below/behind them.
    fresh: lightmaps about to be baked. The others must keep the layout of their existing map; maps without a layout file
    are older than the fix in env_uv._whole_polygons and get the old layout.
    """
    r.layout, r.layout_ok = {}, True
    bpy.context.view_layer.update()
    groups, extra, unfolded = {}, {}, {}
    cam = np.array([0, 0.3, 0.3])
    cache = {}
    for o in [o for o in r.scene.objects if o.type == "MESH"]:
        lm = o.get("lm", "")
        key = lm.split(":")[0] if lm else ""
        me = o.data = o.data.copy()
        mw = o.matrix_world.copy()
        if o.modifiers:
            dg = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            o.modifiers.clear()
            o.data = me
        # chart cache per library mesh: same model, same scale → same charts
        me.transform(mw)
        if mw.determinant() < 0:
            me.flip_normals()
        o.matrix_world = Matrix.Identity(4)
        me.calc_loop_triangles()
        n = len(me.polygons)
        nl = len(me.loops)
        uv = np.empty(nl * 2, np.float32)
        if "UVMap" not in me.uv_layers:
            me.uv_layers.new(name="UVMap")
        me.uv_layers["UVMap"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        if "LMUV" in me.uv_layers:                                # optional: ready-made unfolded UVs in 0…1 (cloth with deep folds)
            q = np.empty(nl * 2, np.float32)
            me.uv_layers["LMUV"].data.foreach_get("uv", q)
            unfolded[o.name] = q.reshape(-1, 2)
            me.uv_layers.remove(me.uv_layers["LMUV"])
        # what the texture atlas needs to know: wanted texels per metre and UV area of every face
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        lo, hi = co.min(0), co.max(0)
        near = np.clip([0, 0.0, 0.0], lo, hi)
        d = np.linalg.norm(np.maximum(0, np.abs(near) - np.array([1.9, 1.6, 0.6])))
        need = 1500 / (0.7 + d) * float(o.get("px", 1.0))
        tri = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("loops", tri)
        tp = np.empty(len(me.loop_triangles), np.int32)
        me.loop_triangles.foreach_get("polygon_index", tp)
        ta = env_uv._area2(uv[tri.reshape(-1, 3)])
        for nme, val in (("need", np.full(n, need, np.float32)), ("uvarea", np.bincount(tp, ta, n).astype(np.float32))):
            at = me.attributes.get(nme) or me.attributes.new(nme, "FLOAT", "FACE")
            at.data.foreach_set("value", val)
        lay = me.uv_layers.new(name="LM", do_init=False)
        if not lm:
            extra.setdefault((o.get("cast", 1), bool(o.get("nobake")), bool(o.get("backdrop"))), []).append(o)
            continue
        groups.setdefault(key, []).append((o, uv))
    for key, cfg in r.lightmaps.items():
        if key not in groups:
            continue
    uvinfo = {}
    joined = {}
    affine = {}
    order = sorted(groups, key=lambda k: k == "on")
    for key in order:
        lst = groups[key]
        if key == "on":
            for o, _ in lst:
                surf = o["lm"].split(":")[1]
                host = next(k for k, v in affine.items() if surf in v)
                A = affine[host][surf]
                q = r.uniques[surf]
                me = o.data
                vi = np.empty(len(me.loops), np.int32)
                me.loops.foreach_get("vertex_index", vi)
                co = np.empty(len(me.vertices) * 3, np.float32)
                me.vertices.foreach_get("co", co)
                g = co.reshape(-1, 3) @ np.array(B2G.to_3x3()).T - np.array(q["origin"])
                c = g.mean(0)                                         # one lighting value for the whole crumb …
                small = np.linalg.norm(g.max(0) - g.min(0)) < 0.12
                p = np.stack([g @ np.array(q["u"]), g @ np.array(q["v"])], 1)
                if small:
                    p[:] = c @ np.array(q["u"]), c @ np.array(q["v"])
                p = np.clip(p, 0.01, [q["w"] - 0.01, q["h"] - 0.01])  # … larger flat things follow the surface
                luv = (np.c_[p, np.ones(len(p))] @ A)[vi]
                me.uv_layers["LM"].data.foreach_set("uv", luv.astype(np.float32).ravel())
                joined[host][0].append(o)
            continue
        t = time.time()
        cfg = r.lightmaps[key]
        items, hold, torn = [], [], 0
        known = r.work / f"lm_{key}_uv.npy"
        whole = key in fresh or known.exists() or not (r.work / f"lm_{key}.exr").exists()
        for o, uv in lst:
            src = o.get("asset")
            loops, u, tri = env_uv.charts(o.data, unfolded.get(o.name, uv if src or o.name in r.uniques else None), whole)
            items.append((u, tri, float(o.get("dens", 1.0))))
            hold.append((o, loops))
        size = cfg["size"]
        uvs, tpm = env_uv.pack(items, size, cfg.get("pad", 3))
        nch = sum(int(i[1].max()) + 1 for i in items)
        log(f"Lightmap {key}: {len(lst)} Objekte, {nch} Inseln, {tpm:.0f} Texel/m bei {size}², {time.time() - t:.0f} s")
        for (o, loops), u in zip(hold, uvs):
            lay = np.zeros((len(o.data.loops), 2), np.float32)
            lay[loops.ravel()] = u.reshape(-1, 2)
            torn += int(env_uv._torn(loops, u, len(lay), 0.1 / size).sum())
            r.layout.setdefault(key, []).append(lay[::41].copy())
            o.data.uv_layers["LM"].data.foreach_set("uv", lay.ravel())
            if o.name in r.uniques:                                   # affine map: surface metres → lightmap UV
                q = r.uniques[o.name]
                me = o.data
                vi = np.empty(len(me.loops), np.int32)
                me.loops.foreach_get("vertex_index", vi)
                co = np.empty(len(me.vertices) * 3, np.float32)
                me.vertices.foreach_get("co", co)
                g = co.reshape(-1, 3)[vi] @ np.array(B2G.to_3x3()).T - np.array(q["origin"])
                P = np.stack([g @ np.array(q["u"]), g @ np.array(q["v"]), np.ones(len(g))], 1)
                affine.setdefault(key, {})[o.name] = np.linalg.lstsq(P, lay, rcond=None)[0]
        joined[key] = ([o for o, _ in lst], size)
        r.layout[key] = np.concatenate(r.layout[key])
        if torn:
            log(f"  {key}: {torn} zerrissene Dreiecke malen Streifen über die Karte. " + ("FEHLER in env_uv" if whole else "Alter Bake: neu backen"))
        if key not in fresh and known.exists():
            old = np.load(known)
            if old.shape != r.layout[key].shape or np.abs(old - r.layout[key]).max() > 0.5 / size:
                r.layout_ok = False
                log(f"FEHLER: Die Lightmap {key} passt nicht mehr zum Aufbau (Form oder Anzahl der Objekte geändert): "
                    f"neu backen mit `bake --only {key}`")
    r.affine = affine
    out = {}
    for key, (obs, size) in joined.items():
        out[key] = (_join(obs, f"raum_{key}"), size)
        out[key][0].data["lightmap"] = key
    ex = []
    for (cast, nobake, bd), obs in extra.items():
        o = _join(obs, f"raum_ohne_{'bd' if bd else ''}{cast}{int(nobake)}")
        o.data["lightmap"] = ""
        if not cast:
            o.data["castShadow"] = False
            o.visible_shadow = o.visible_diffuse = False
        ex.append(o)
    return out, ex


def _join(obs, name):
    if len(obs) > 1:
        with bpy.context.temp_override(active_object=obs[0], selected_editable_objects=obs, selected_objects=obs, object=obs[0]):
            bpy.ops.object.join()
    obs[0].name = obs[0].data.name = name
    for k in list(obs[0].data.keys()):
        del obs[0].data[k]
    return obs[0]


# ------------------------------------------------------------------ lightmaps

def _receivers_white(mats):
    """
    For the point that is being baked every surface is white and matt (E/π for metal and dark things too), for all light
    that bounces it keeps its real material.
    """
    undo = []
    for m in mats:
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
        if not out.inputs[0].is_linked:
            continue
        src = out.inputs[0].links[0].from_socket
        lp, d, mx = nt.nodes.new("ShaderNodeLightPath"), nt.nodes.new("ShaderNodeBsdfDiffuse"), nt.nodes.new("ShaderNodeMixShader")
        d.inputs["Color"].default_value = (1, 1, 1, 1)
        nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0])
        nt.links.new(src, mx.inputs[1])
        nt.links.new(d.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs[0])
        undo.append((m, out, src, (lp, d, mx)))

    def restore():
        for m, out, src, ns in undo:
            m.node_tree.links.new(src, out.inputs[0])
            for n in ns:
                m.node_tree.nodes.remove(n)
    return restore


def bake_lightmaps(r, maps, quality, only=()):
    samples, scale, _ = QUALITY[quality]
    blend.use_gpu(samples)
    restore = _receivers_white({s.material for o, _ in maps.values() for s in o.material_slots})
    for key, (o, size) in maps.items():
        if only and key not in only:
            continue
        t = time.time()
        n = int(size * scale)
        ind = _bake_image(o, n, n, "LM", "DIFFUSE", ["INDIRECT"], samples, sentinel=True)
        if r.sun_obj:
            r.sun_obj.hide_render = True
        dire = _bake_image(o, n, n, "LM", "DIFFUSE", ["DIRECT"], samples, sentinel=True)
        if r.sun_obj:
            r.sun_obj.hide_render = False
        a = (np.maximum(ind[..., :3], 0) + np.maximum(dire[..., :3], 0))[::-1]
        ok = (ind[..., 3] >= 0)[::-1]
        a = finish_lightmap(np.minimum(a, 24.0), ok)              # texels right next to a bulb would dwarf everything else
        write_exr(r.work / f"lm_{key}.exr", a)
        np.save(r.work / f"lm_{key}_mask.npy", np.packbits(ok))
        np.save(r.work / f"lm_{key}_uv.npy", r.layout[key])
        log(f"gebacken: {key} {n}² × {samples} in {time.time() - t:.0f} s, Mittel {a[ok].mean():.3f}, Maximum {a[ok].max():.2f}, Abdeckung {ok.mean():.0%}")
    restore()


def finish_lightmap(a, ok):
    """Fill gaps from the nearest baked texel, denoise, and fill again so that no gap colour bleeds into the charts."""
    def fill(x):
        i = distance_transform_edt(~ok, return_distances=False, return_indices=True)
        return x[i[0], i[1]]
    a = fill(a.astype(np.float32))
    return fill(np.maximum(env_denoise.denoise(a), 0))


# ------------------------------------------------------------------ panorama

def bake_pano(r, quality, size=(2048, 1024)):
    s = r.scene
    t = time.time()
    blend.use_gpu(QUALITY[quality][2])
    s.cycles.use_adaptive_sampling = True
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.glossy_bounces = 10, 6, 4
    s.cycles.sample_clamp_indirect = 8
    cam = bpy.data.objects.new("Pano", bpy.data.cameras.new("Pano"))
    r.col.objects.link(cam)
    cam.data.type = "PANO"
    cam.data.panorama_type = "EQUIRECTANGULAR"
    cam.data.clip_start = 0.01
    cam.location = B(r.cfg["panoramaPosition"])
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = Vector((1, 0, 0)).to_track_quat("-Z", "Y")      # centre of the image = +X, as three.js expects
    s.camera = cam
    # Same light as in the lightmaps: the dimmed view behind the windows gives way to the real sky, and soft fill lights
    # become visible. Lamps listed in env.json stay hidden, the renderer adds them to moving parts itself.
    # (Extras are joined into one mesh per kind by merge(), hence the 'backdrop' name as well.)
    undo = []
    for o in s.objects:
        if o.type == "MESH" and (o.get("backdrop") or o.name.startswith("raum_ohne_bd")):
            undo.append((o, "hide_render", o.hide_render))
            o.hide_render = True
        elif o.type == "LIGHT" and o is not r.sun_obj and not o.data.cycles.is_portal:
            undo.append((o, "visible_camera", o.visible_camera))
            o.visible_camera = not o.get("dynamic")
    s.render.resolution_x, s.render.resolution_y = size
    s.render.resolution_percentage = 100
    tmp = r.work / "pano.exr"
    st = s.render.image_settings
    st.file_format, st.color_mode, st.color_depth = "OPEN_EXR", "RGB", "32"
    s.render.filepath = str(tmp)
    bpy.ops.render.render(write_still=True)
    a, _ = read_hdr(tmp)
    r.out.mkdir(parents=True, exist_ok=True)
    write_exr(r.out / "pano.hdr", a, "HDR")
    log(f"Panorama in {time.time() - t:.0f} s, Mittel {a.mean():.3f}, Maximum {a.max():.1f}")
    for o, k, v in undo:
        setattr(o, k, v)
    bpy.data.objects.remove(cam)


def compare(r, tolerance=1.6):
    """
    Checks that moving parts (lit by the panorama) and the room (lit by the lightmaps) get the same light: irradiance on an
    upward surface at the panorama position against the lightmap of the table around its centre. Lamps from env.json are
    added to the panorama side, because the renderer adds them in real time. Returns False if they differ by more than
    `tolerance`, None if there is nothing to compare.
    """
    hit = None
    for name, q in r.uniques.items():
        n = q["u"].cross(q["v"])
        p = Vector((0, 0, 0)) - q["origin"]
        a, b = p.dot(q["u"]), p.dot(q["v"])
        if n.y > 0.99 and abs(q["origin"].y) < 0.02 and 0 < a < q["w"] and 0 < b < q["h"]:
            hit = (name, a, b)
    key = next((k for k, v in r.affine.items() if hit and hit[0] in v), None)
    lm, pano = r.work / f"lm_{key}.exr", r.out / "pano.hdr"
    if key is None or not lm.exists() or not pano.exists():
        log("Abgleich übersprungen: keine Tischfläche mit Lightmap oder kein Panorama")
        return None
    img, h = read_hdr(lm)
    A = r.affine[key][hit[0]]
    g = np.stack(np.meshgrid(np.linspace(-0.3, 0.3, 13) + hit[1], np.linspace(-0.3, 0.3, 13) + hit[2]), -1).reshape(-1, 2)
    uv = np.c_[g, np.ones(len(g))] @ A
    px = np.clip((uv * [img.shape[1], -h] + [0, h]).astype(int), 0, h - 1)
    table = img[px[:, 1], px[:, 0]].mean(0)
    p, H = read_hdr(pano)
    th = (np.arange(H // 2) + 0.5) / H * math.pi
    w = np.cos(th) * np.sin(th) * (math.pi / H) * (2 * math.pi / p.shape[1]) / math.pi
    up = (p[: H // 2] * w[:, None, None]).sum((0, 1))
    pos = np.array(r.cfg["panoramaPosition"], float)
    lamps = np.zeros(3)
    for l in r.cfg["lights"]:
        d = np.array(l["position"]) - pos
        if d[1] > 0:
            lamps += np.array(l["color"]) * l["intensity"] * d[1] / np.linalg.norm(d) ** 3 / math.pi
    luma = np.array([0.2126, 0.7152, 0.0722])
    f = float((up + lamps) @ luma / max(table @ luma, 1e-6))
    ok = 1 / tolerance < f < tolerance
    log(f"Abgleich Panorama/Lightmap: {(up + lamps) @ luma:.3f} (davon Lampen {lamps @ luma:.3f}) zu {table @ luma:.3f} auf dem Tisch, "
        f"Faktor {f:.2f} {'ok' if ok else 'FEHLER (soll 1, erlaubt bis ' + str(tolerance) + ')'}")
    return ok


# ------------------------------------------------------------------ export

def split_pictures(maps, extras):
    """Cuts pictures with a 'bild' id (Room.image_plane) out of the joined meshes, so that the game can swap their texture."""
    out = []
    for o in [o for o, _ in maps.values()] + extras:
        ids = {i: s.material["bild"] for i, s in enumerate(o.material_slots) if s.material and s.material.get("bild")}
        if not ids:
            continue
        for i, name in ids.items():
            me = o.data.copy()
            me.name = f"bild_{name}"
            _keep_faces(me, lambda m, i=i: m == i)
            p = bpy.data.objects.new(me.name, me)
            o.users_collection[0].objects.link(p)
            _drop_unused_slots(p)
            me["bild"] = name                                # 'lightmap' came along with the copy
            out.append(p)
        _keep_faces(o.data, lambda m: m not in ids)
        _drop_unused_slots(o)
    if out:
        log("austauschbare Bilder:", ", ".join(p.data["bild"] for p in out))
    return out


def _keep_faces(me, test):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not test(f.material_index)], context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.update()


def export(r, maps, extras, pictures=()):
    t = time.time()
    r.out.mkdir(parents=True, exist_ok=True)
    keep = [o for o, _ in maps.values()] + extras + list(pictures)
    for o in list(r.scene.objects):
        if o not in keep:
            bpy.data.objects.remove(o)
    for o in keep:
        for n in ("need", "uvarea"):
            a = o.data.attributes.get(n)
            if a:
                o.data.attributes.remove(a)
        lays = o.data.uv_layers
        lays.active = lays["UVMap"]
        lays["UVMap"].active_render = True
        if o in extras:
            lays.remove(lays["LM"])
    for m in {s.material for o in keep for s in o.material_slots if s.material}:
        if m.get("game_color"):                          # see env_mat.plain
            m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*m["game_color"], 1)
            del m["game_color"]
    raw = r.work / "room.glb"
    logging.disable(logging.WARNING)
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_yup=True, export_apply=False, export_tangents=False,
                              export_extras=True, export_cameras=False, export_lights=False, export_attributes=False,
                              export_vertex_color="NONE", export_animations=False)
    logging.disable(logging.NOTSET)
    p = subprocess.run(["node", str(ROOT / "pipeline" / "lib" / "env_export.mjs"), str(raw), str(r.out / "room.glb")],
                       cwd=ROOT, capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(p.stdout + p.stderr)
    print(p.stdout, end="")
    r.cfg["lightmaps"] = {k: f"lm_{k}.{r.cfg['format']}" for k in maps}
    for k in maps:
        src = r.work / f"lm_{k}.exr"
        if not src.exists():
            continue
        if r.cfg["format"] == "ktx2":
            dst = r.work / f"lm_{k}.ktx2"
            if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
                env_ktx.encode(src, dst)
            src = dst
        (r.out / src.name).write_bytes(src.read_bytes())
    for f in r.out.glob("lm_*"):                         # maps of an earlier bake: other format, or renamed
        if f.name not in r.cfg["lightmaps"].values():
            f.unlink()
    (r.out / "env.json").write_text(json.dumps(r.cfg, indent=2, ensure_ascii=False) + "\n")
    write_credits(r)
    log(f"exportiert in {time.time() - t:.0f} s:")
    for f in sorted(r.out.iterdir()):
        log(f"  {f.name:24s} {f.stat().st_size / 1e6:7.2f} MB")


def write_credits(r):
    """Keeps this room's block in docs/CREDITS.md up to date (everything from Poly Haven, CC0)."""
    p = ROOT / "docs" / "CREDITS.md"
    s = p.read_text() if p.exists() else "# Quellen\n"
    a, b = f"<!-- raum:{r.world} -->", f"<!-- /raum:{r.world} -->"
    kinds = {k: sorted(n for n, v in r.credits.items() if v == k) for k in ("Modell", "HDRI")}
    kinds["Textur"] = sorted(env_mat.used)
    block = "\n".join([a, f"## Raum {r.world.capitalize()}", "", "Poly Haven (polyhaven.com), CC0:", ""]
                      + [f"- {name}: " + ", ".join(f"`{x}`" for x in kinds[k]) for k, name in
                         (("Modell", "Modelle"), ("Textur", "Texturen"), ("HDRI", "HDRI")) if kinds[k]] + [b])
    s = s[: s.index(a)] + block + s[s.index(b) + len(b):] if a in s and b in s else s.rstrip() + "\n\n" + block + "\n"
    p.write_text(s)


def run(r, cmd, quality, only):
    blend.use_gpu(4)
    # draft stays EXR (exact, no encoding time); an export keeps what the last bake wrote
    if cmd == "bake":
        r.cfg["format"] = "exr" if quality == "draft" else "ktx2"
    elif (r.out / "env.json").exists():
        r.cfg["format"] = json.loads((r.out / "env.json").read_text())["format"]
    bake_uniques(r)
    if cmd == "pano":
        bake_pano(r, quality)
        merge(r)
        return compare(r)
    maps, extras = merge(r, (only or tuple(r.lightmaps)) if cmd == "bake" else ())
    if cmd == "bake":
        bake_lightmaps(r, maps, quality, only)
        if not only:
            bake_pano(r, quality)
    pics = split_pictures(maps, extras)
    build_atlas(r, [o for o, _ in maps.values()] + [o for o in extras if o.data.get("castShadow", True)])
    ok = compare(r)
    export(r, maps, extras, pics)
    return ok and r.layout_ok
