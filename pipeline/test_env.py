"""
Small stand-in room in the exact format of docs/ENV.md. The renderer falls back to it while a world has no room yet.

    tools/gpu.sh pipeline/.venv/bin/python pipeline/test_env.py [samples]      → public/envs/_test/
    tools/gpu.sh pipeline/.venv/bin/python pipeline/test_env.py ref            → .shots/render/ref-*.png

`ref` renders the room with the sample objects of referenceSet() (src/render/engine-testkit.ts) in Cycles, path traced:
the yardstick for the real-time picture.
"""
import json
import math
import pathlib
import random
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import blend, polyhaven  # noqa: E402

REF = sys.argv[1:2] == ["ref"]
SAMPLES = int(sys.argv[1]) if len(sys.argv) > 1 and not REF else 768
OUT = blend.PUBLIC / "envs" / "_test"
OUT.mkdir(parents=True, exist_ok=True)
SUN = (0.8, -0.40, 0.30)
BOX = ((-2.6, -0.9, -1.8), (2.6, 1.9, 2.6))
random.seed(3)

blend.reset()
blend.use_gpu(SAMPLES)
scene = bpy.context.scene
col = scene.collection


def b(x, y, z):
    """three.js (Y up) → Blender (Z up)."""
    return Vector((x, -z, y))


def material(name, tex=None, color=(0.8, 0.8, 0.8), rough=None, metal=0.0, rough_mul=1.0, tint=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n["Principled BSDF"]
    p.inputs["Metallic"].default_value = metal
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = 0.6 if rough is None else rough
    if tex:
        maps = polyhaven.texture(tex, "2k", ("Diffuse", "nor_gl", "Rough"))
        def img(k, cs):
            i = n.new("ShaderNodeTexImage")
            i.image = bpy.data.images.load(str(maps[k]))
            i.image.colorspace_settings.name = cs
            return i
        l.new(img("Diffuse", "sRGB").outputs[0], p.inputs["Base Color"])
        if rough is None:
            l.new(img("Rough", "Non-Color").outputs[0], p.inputs["Roughness"])
        nm = n.new("ShaderNodeNormalMap")
        l.new(img("nor_gl", "Non-Color").outputs[0], nm.inputs["Color"])
        l.new(nm.outputs[0], p.inputs["Normal"])
    return m


def box(name, lo, hi, mat, lm, uv_scale=1.0, bevel=0.004, grain="x", rot=0.0):
    """Axis-aligned box given in three.js coordinates with world-scaled UVs; `grain` = axis of the texture's u."""
    c = [(a + d) / 2 for a, d in zip(lo, hi)]
    h = [(d - a) / 2 for a, d in zip(lo, hi)]
    me = bpy.data.meshes.new(name)
    v = [(sx * h[0], -sz * h[2], sy * h[1]) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.location = b(*c)
    o.rotation_euler.z = rot
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.harden_normals = True
        bpy.ops.object.modifier_apply(modifier="b")
    me = o.data
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = bevel > 0
    uv = me.uv_layers.new(name="UVMap")
    off = random.random(), random.random()
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            q = me.vertices[me.loops[li].vertex_index].co
            x, y, z = q.x, q.z, -q.y  # local three.js axes
            u, w = {0: (z, y), 2: (x, z), 1: (x, y)}[ax]
            if grain == "y" and ax != 2 or grain == "z" and ax != 1:
                u, w = w, u
            uv.data[li].uv = (u / uv_scale + off[0], w / uv_scale + off[1])
    o["lightmap"] = lm
    o.select_set(False)
    return o


table = material("Tisch", "walnut_veneer", rough=0.38)
legs = material("Beine", "walnut_veneer", rough=0.5)
floor = material("Dielen", "wood_floor_worn")
wall = material("Putz", "white_plaster_rough_01")
white = material("Lack weiss", color=(0.78, 0.76, 0.7), rough=0.35)
shelf_m = material("Eiche", "oak_veneer_01", rough=0.55)
glassy = material("Glasur", color=(0.05, 0.16, 0.17), rough=0.12)
brass = material("Messing", color=(0.78, 0.55, 0.24), rough=0.25, metal=1)
clay = material("Ton", color=(0.5, 0.19, 0.1), rough=0.75)

# table
box("tischplatte", (-1.3, -0.06, -0.7), (1.3, 0, 0.7), table, "tisch", 0.9, 0.006)
for sx in (-1, 1):
    for sz in (-1, 1):
        box("bein", (sx * 1.2 - 0.04, -0.9, sz * 0.6 - 0.04), (sx * 1.2 + 0.04, -0.06, sz * 0.6 + 0.04), legs, "deko", 0.9, 0.005, "y")
    box("zarge", (sx * 1.2 - 0.015, -0.18, -0.56), (sx * 1.2 + 0.015, -0.06, 0.56), legs, "deko", 0.9, 0.003, "z")
for sz in (-1, 1):
    box("zarge", (-1.16, -0.18, sz * 0.6 - 0.015), (1.16, -0.06, sz * 0.6 + 0.015), legs, "deko", 0.9, 0.003)

# shell: floor, ceiling, walls with a window opening on the left (x = -2.6)
(x0, y0, z0), (x1, y1, z1) = BOX
T = 0.18
box("boden", (x0 - T, y0 - T, z0 - T), (x1 + T, y0, z1 + T), floor, "raum", 1.6, 0)
box("decke", (x0 - T, y1, z0 - T), (x1 + T, y1 + T, z1 + T), wall, "raum", 1.2, 0)
box("wand_h", (x0 - T, y0, z0 - T), (x1 + T, y1, z0), wall, "raum", 1.2, 0)
box("wand_v", (x0 - T, y0, z1), (x1 + T, y1, z1 + T), wall, "raum", 1.2, 0)
box("wand_r", (x1, y0, z0), (x1 + T, y1, z1), wall, "raum", 1.2, 0)
WZ, WY = (-1.55, 0.75), (0.02, 1.62)
box("wand_l1", (x0 - T, y0, z0), (x0, y1, WZ[0]), wall, "raum", 1.2, 0)
box("wand_l2", (x0 - T, y0, WZ[1]), (x0, y1, z1), wall, "raum", 1.2, 0)
box("wand_l3", (x0 - T, y0, WZ[0]), (x0, WY[0], WZ[1]), wall, "raum", 1.2, 0)
box("wand_l4", (x0 - T, WY[1], WZ[0]), (x0, y1, WZ[1]), wall, "raum", 1.2, 0)
box("sims", (x0 - 0.02, WY[0] - 0.03, WZ[0] - 0.05), (x0 + 0.14, WY[0], WZ[1] + 0.05), white, "deko", 1, 0.006)
fx = (x0 - 0.10, x0 - 0.05)
for i in range(4):
    z = WZ[0] + (WZ[1] - WZ[0]) * i / 3
    w = 0.03 if i in (0, 3) else 0.016
    box("sprosse", (fx[0], WY[0], z - w), (fx[1], WY[1], z + w), white, "deko", 1, 0.004)
for i in range(4):
    y = WY[0] + (WY[1] - WY[0]) * i / 3
    w = 0.03 if i in (0, 3) else 0.012
    box("sprosse", (fx[0], y - w, WZ[0]), (fx[1], y + w, WZ[1]), white, "deko", 1, 0.004)
box("leiste", (x0, y0, z0), (x1, y0 + 0.12, z0 + 0.02), white, "deko", 1, 0.005)

# shelves with things on the back wall
for y in (0.35, 0.85, 1.35):
    box("regal", (-1.5, y - 0.03, z0), (1.9, y, z0 + 0.26), shelf_m, "deko", 1.2, 0.003)
    x = -1.42
    while x < 1.7:
        kind = random.choice("bbbvtk")
        if kind == "b":
            for _ in range(random.randint(3, 8)):
                w, h, d = random.uniform(0.02, 0.05), random.uniform(0.18, 0.3), random.uniform(0.13, 0.19)
                m = material(f"Buch{len(bpy.data.materials)}", color=random.choice([(0.25, 0.05, 0.04), (0.05, 0.12, 0.1), (0.4, 0.28, 0.12), (0.06, 0.07, 0.14), (0.5, 0.45, 0.35)]), rough=0.7)
                box("buch", (x, y, z0 + 0.03), (x + w, y + h, z0 + 0.03 + d), m, "deko", 1, 0.002)
                x += w + 0.002
        else:
            r, h = random.uniform(0.05, 0.08), random.uniform(0.12, 0.26)
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=h, location=b(x + r, y + h / 2, z0 + 0.13))
            o = bpy.context.active_object
            o.name = "gefaess"
            mod = o.modifiers.new("b", "BEVEL")
            mod.width, mod.segments = 0.01, 4
            bpy.ops.object.modifier_apply(modifier="b")
            bpy.ops.object.shade_smooth()
            o.data.materials.append({"v": glassy, "t": clay, "k": brass}[kind])
            o["lightmap"] = "deko"
            o.select_set(False)
            x += 2 * r
        x += random.uniform(0.04, 0.3)
box("kiste", (1.5, -0.9, -1.55), (2.2, -0.45, -1.05), shelf_m, "deko", 1, 0.008, rot=0.2)
box("kiste", (1.6, -0.45, -1.5), (2.05, -0.12, -1.12), shelf_m, "deko", 1, 0.008, rot=-0.15)

# pendant lamp, right behind the table; visible bulb plus the point light listed in env.json
LAMP = (1.55, 1.05, -1.0)
bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=0.17, radius2=0.03, depth=0.16, end_fill_type="NOTHING", location=b(LAMP[0], LAMP[1] + 0.07, LAMP[2]))
o = bpy.context.active_object
mod = o.modifiers.new("s", "SOLIDIFY")
mod.thickness = 0.004
bpy.ops.object.modifier_apply(modifier="s")
bpy.ops.object.shade_smooth_by_angle()
o.name = "schirm"
o.data.materials.append(glassy)
o["lightmap"] = "deko"
o.select_set(False)
bulb = material("Birne", color=(1, 0.8, 0.5))
p = bulb.node_tree.nodes["Principled BSDF"]
p.inputs["Emission Color"].default_value = (1, 0.62, 0.3, 1)
p.inputs["Emission Strength"].default_value = 60
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.028, location=b(*LAMP))
o = bpy.context.active_object
o.name = "birne"
bpy.ops.object.shade_smooth()
o.data.materials.append(bulb)
o.select_set(False)
box("kabel", (LAMP[0] - 0.003, LAMP[1] + 0.14, LAMP[2] - 0.003), (LAMP[0] + 0.003, y1, LAMP[2] + 0.003), glassy, "deko", 1, 0)

# light: sun + bright sky
sun = bpy.data.objects.new("Sonne", bpy.data.lights.new("Sonne", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 9.0, (1, 0.83, 0.62), math.radians(1.0)
d = b(*SUN).normalized()
sun.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
col.objects.link(sun)
w = bpy.data.worlds.new("Himmel")
scene.world = w
w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs[0].default_value, bg.inputs[1].default_value = (0.62, 0.78, 1.0, 1), 5.0
scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 8, 6
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False

if REF:
    def plain(name, color, rough, metal=0.0):
        return material(name, color=color, rough=rough, metal=metal)

    def sphere(x, y, z, radius, mat):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=64, radius=radius, location=b(x, y, z))
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(mat)

    for name, size, pos, color, rough in (
            ("ref_a", (0.10, 0.20, 0.05), (-0.10, 0.10, 0.15), (0.70, 0.45, 0.22), 0.5),
            ("ref_b", (0.015, 0.10, 0.05), (0.15, 0.05, 0.20), (0.80, 0.76, 0.68), 0.4),
            ("ref_c", (0.015, 0.10, 0.05), (0.20, 0.05, 0.20), (0.03, 0.18, 0.12), 0.4),
            ("ref_d", (0.12, 0.12, 0.12), (0.55, 0.06, -0.15), (0.60, 0.06, 0.05), 0.35)):
        lo = [pos[i] - size[i] / 2 for i in range(3)]
        hi = [pos[i] + size[i] / 2 for i in range(3)]
        box(name, lo, hi, plain(name, color, rough), "ref", 1, 0)
    sphere(-0.45, 0.06, 0.20, 0.06, plain("ref_grau", (0.5, 0.5, 0.5), 0.6))
    sphere(0.38, 0.05, 0.25, 0.05, plain("ref_chrom", (0.95, 0.95, 0.95), 0.08, 1.0))
    sphere(-0.62, 0.05, -0.10, 0.05, plain("ref_messing", (0.88, 0.62, 0.28), 0.25, 1.0))
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    col.objects.link(cam)
    scene.camera = cam
    cam.data.sensor_fit, cam.data.angle, cam.data.clip_start = "VERTICAL", math.radians(40), 0.01
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1600, 900, 100
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.cycles.samples, scene.cycles.use_denoising = 512, True
    for name, target, az, polar, dist in (("a", (0, 0.1, 0), 12, 62, 2.3), ("b", (0.1, 0.05, 0.15), -18, 70, 0.9)):
        a, p = math.radians(az), math.radians(polar)
        t = Vector(target)
        eye = t + dist * Vector((math.sin(p) * math.sin(a), math.cos(p), math.sin(p) * math.cos(a)))
        cam.location = b(*eye)
        cam.rotation_euler = (b(*t) - b(*eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(blend.ROOT / ".shots" / "render" / f"ref-{name}.png")
        bpy.ops.render.render(write_still=True)
    sys.exit()

# join per lightmap + material, unwrap the second UV set per lightmap
bpy.ops.object.select_all(action="DESELECT")
lms = {"tisch": 1024, "raum": 1024, "deko": 1024}
for lm in lms:
    group = [o for o in scene.objects if o.type == "MESH" and o.get("lightmap") == lm]
    for o in group:
        for ul in o.data.uv_layers:
            ul.name = "UVMap"
        o.data.uv_layers.new(name="Lightmap")
        o.data.uv_layers.active_index = 1
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")

    img = bpy.data.images.new(lm, lms[lm], lms[lm], float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    for o in group:
        for s in o.material_slots:
            nt = s.material.node_tree
            t = nt.nodes.get("LM") or nt.nodes.new("ShaderNodeTexImage")
            t.name, t.image = "LM", img
            nt.nodes.active = t
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    total = 0
    for passes, sun_on in (({"INDIRECT"}, True), ({"DIRECT"}, False)):  # everything except the sun's direct light
        sun.hide_render = not sun_on
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, margin=12, use_clear=True)
        a = np.empty(lms[lm] ** 2 * 4, np.float32)
        img.pixels.foreach_get(a)
        total = total + a
    sun.hide_render = False
    total[3::4] = 1
    img.pixels.foreach_set(total)
    s = scene.render.image_settings
    s.file_format, s.color_depth, s.exr_codec, s.color_mode = "OPEN_EXR", "16", "ZIP", "RGB"
    img.save_render(str(OUT / f"lm_{lm}.exr"))
    print("baked", lm, float(total.reshape(-1, 4)[:, :3].mean()))
    for o in group:
        for s in o.material_slots:
            t = s.material.node_tree.nodes.get("LM")
            if t:
                s.material.node_tree.nodes.remove(t)
    by_mat = {}
    for o in group:
        by_mat.setdefault(o.material_slots[0].material.name, []).append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for objs in by_mat.values():
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        bpy.ops.object.select_all(action="DESELECT")

raw = blend.ROOT / "pipeline" / "work" / "test_env.glb"
raw.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_yup=True, export_extras=True, export_tangents=True, export_lights=False)
subprocess.run(["npx", "gltf-transform", "optimize", str(raw), str(OUT / "room.glb"), "--compress", "meshopt", "--texture-compress", "webp",
                "--texture-size", "2048", "--join", "false", "--instance", "false", "--flatten", "false", "--palette", "false", "--simplify", "false", "--prune", "false"],
               cwd=blend.ROOT, check=True)

# reflection panorama from above the table; image centre = +X, right = +Z (three.js equirect convention)
cam = bpy.data.objects.new("Pano", bpy.data.cameras.new("Pano"))
cam.data.type = "PANO"
cam.data.panorama_type = "EQUIRECTANGULAR"
cam.location = b(0, 0.35, 0)
cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
col.objects.link(cam)
scene.camera = cam
r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = 2048, 1024, 100
scene.view_settings.view_transform = "Raw"
r.image_settings.file_format, r.image_settings.color_mode = "HDR", "RGB"
r.filepath = str(OUT / "pano.hdr")
scene.cycles.samples = min(SAMPLES, 512)
bpy.ops.render.render(write_still=True)

(OUT / "env.json").write_text(json.dumps({
    "format": "exr", "exposure": 1.0,
    "keyLight": {"type": "directional", "direction": SUN, "color": [1, 0.83, 0.62], "intensity": 9.0, "angularRadius": 0.5},
    "lights": [{"name": "Pendelleuchte", "position": LAMP, "color": [1, 0.62, 0.3], "intensity": 1.6, "flicker": 0}],
    "panorama": "pano.hdr", "panoramaPosition": [0, 0.35, 0],
    "parallaxBox": {"min": BOX[0], "max": BOX[1]},
    "godrays": {"density": 0.6, "color": [1, 0.9, 0.7]},
    "dust": {"count": 400, "min": [-2, 0, -1.5], "max": [2, 1.6, 1.5], "color": [1, 0.9, 0.7]},
    "grade": {"temperature": 0.08, "contrast": 1.06, "saturation": 1.06, "lift": [0, 0, 0], "vignette": 0.25},
    "cameraBounds": {"min": [-2.3, 0.05, -0.6], "max": [2.3, 1.7, 2.4]},
    "defaultCamera": {"target": [0, 0.1, 0], "azimuth": 12, "polar": 62, "distance": 2.3},
}, indent=1))
print("done", OUT)
