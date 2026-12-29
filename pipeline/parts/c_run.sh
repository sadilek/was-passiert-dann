#!/bin/bash
# Builds and previews several parts one after the other: pipeline/parts/c_run.sh schalter magnet …
cd "$(dirname "$0")/../.." || exit 1
[[ $C_RUN ]] || C_RUN=1 exec lockf -k pipeline/work/c/run.lock "$PWD/pipeline/parts/c_run.sh" "$@"      # one at a time
for n in "$@"; do
  a=(); [[ $n == *:* ]] && a=("${n#*:}") && n=${n%%:*}
  pipeline/.venv/bin/python "pipeline/parts/c_$n.py" "${a[@]}" 2>&1 | grep -E "^\[|Error|error|line [0-9]+, in|^  [A-Za-z]|Traceback"
done
