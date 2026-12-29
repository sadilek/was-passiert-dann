"""
Blender's AgX view transform (look "Medium High Contrast", the one the room previews use) as a 3D table for the renderer.

    pipeline/.venv/bin/python pipeline/agx_lut.py      → public/textures/agx.bin

N³ RGB triples, uint16 little endian, red fastest. Axis: log2(linear / 0.18) from LO to HI (see src/render/post-grade.ts).
"""
import pathlib
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import numpy as np  # noqa: E402

from lib import blend  # noqa: E402

N, LO, HI = 40, -10.0, 6.5
axis = 0.18 * 2.0 ** (LO + (HI - LO) * np.arange(N) / (N - 1))
axis[0] = 0.0
bl, gr, re = np.meshgrid(axis, axis, axis, indexing="ij")
flat = np.stack([re, gr, bl, np.ones_like(re)], -1).reshape(-1, 4).astype(np.float32)
img = bpy.data.images.new("lut", N * N, N, float_buffer=True)
img.pixels.foreach_set(flat.ravel())
scene = bpy.context.scene
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
s = scene.render.image_settings
s.file_format, s.color_mode, s.color_depth, s.tiff_codec = "TIFF", "RGB", "16", "NONE"
scene.render.dither_intensity = 0
tmp = pathlib.Path(tempfile.mkdtemp()) / "lut.tif"
img.save_render(str(tmp), scene=scene)
back = bpy.data.images.load(str(tmp))
back.colorspace_settings.name = "Non-Color"
out = np.empty(N ** 3 * 4, np.float32)
back.pixels.foreach_get(out)
rgb = np.clip(out.reshape(-1, 4)[:, :3], 0, 1)
path = blend.PUBLIC / "textures" / "agx.bin"
path.parent.mkdir(parents=True, exist_ok=True)
(rgb * 65535 + 0.5).astype("<u2").tofile(path)
grey = np.interp(np.log2(np.array([0.02, 0.18, 0.5, 2.0]) / 0.18), LO + (HI - LO) * np.arange(N) / (N - 1),
                 rgb.reshape(N, N, N, 3)[range(N), range(N), range(N), 1])
print("grey 0.02 0.18 0.5 2.0 →", (grey * 255).round(1), path.stat().st_size, "bytes, 16 bit steps:", len(np.unique(rgb)))
