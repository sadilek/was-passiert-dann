"""Shared Blender helpers. Import with sys.path pointing at pipeline/ (see run header in any script)."""
import pathlib
import subprocess

from lib import slot

slot.take()  # before bpy: loading it and everything after counts as heavy work

import bpy  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def use_gpu(samples: int = 256) -> None:
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "METAL"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True


def export_part(name: str, tex_size: int = 1024) -> pathlib.Path:
    """
    Exports the whole scene as public/models/parts/<name>.glb (metres, Y up) and compresses it.

    Blender is Z up; model with +X forward and +Z up, the exporter converts. Objects or empties named like a sim body
    ('kugel', 'stein1', 'arm' …) are driven by the simulation, everything else is static.
    """
    raw = ROOT / "pipeline" / "work" / f"{name}.glb"
    out = PUBLIC / "models" / "parts" / f"{name}.glb"
    raw.parent.mkdir(parents=True, exist_ok=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(raw), export_format="GLB", export_yup=True, export_apply=True, export_tangents=True, export_extras=True,
    )
    subprocess.run(
        ["npx", "gltf-transform", "optimize", str(raw), str(out), "--compress", "meshopt", "--texture-compress", "webp",
         "--texture-size", str(tex_size), "--flatten", "false", "--join", "false", "--instance", "false",
         "--palette", "false", "--simplify", "false", "--prune", "false"],
        cwd=ROOT, check=True, capture_output=True,
    )
    return out
