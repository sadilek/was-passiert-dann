#!/bin/bash
# Creates pipeline/.venv with Blender as a Python module.
set -e
cd "$(dirname "$0")"
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python bpy==5.3.1 numpy pillow scipy xatlas==0.0.11
