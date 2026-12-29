#!/bin/bash
# Shot 1, all 84 pictures, in portions, so that other jobs get their turn on the GPU in between.
# Usage: pipeline/film/aussen.sh [roh|mittel|fein] [nacht|morgen]: night for the film `pur`, dawn for `mix`. Pictures that exist are kept; delete them to render them again.
cd "$(dirname "$0")/../.." || exit 1
stufe=${1:-fein}
zeit=${2:-nacht}
aus=pipeline/work/film/$stufe/e1
[ "$zeit" = morgen ] && aus=${aus}_morgen
while [ "$(ls "$aus" 2>/dev/null | grep -c png)" -lt 84 ]; do
  vorher=$(ls "$aus" 2>/dev/null | grep -c png)
  tools/gpu.sh pipeline/.venv/bin/python pipeline/film/aussen.py --stufe "$stufe" --zeit "$zeit" --hoechstens 12 | grep BILD
  [ "$(ls "$aus" | grep -c png)" -gt "$vorher" ] || { echo "kein neues Bild, Abbruch" >&2; exit 1; }
done
echo "Einstellung 1 fertig: $aus"
