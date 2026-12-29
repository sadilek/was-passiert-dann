#!/bin/bash
# Builds parts of family B one after the other, next to whatever else runs: pipeline/parts/b_run.sh b_domino:domino b_glocke …
# Only one queue at a time (lock); results in pipeline/work/teile-b/log.txt.
cd "$(dirname "$0")/../.." || exit 1
mkdir -p pipeline/work/teile-b
if [ -z "$B_LOCKED" ]; then B_LOCKED=1 exec lockf -k pipeline/work/teile-b/run.lock "$0" "$@"; fi
for n in "$@"; do
  a=(); [[ $n == *:* ]] && IFS=, read -ra a <<< "${n#*:}" && n=${n%%:*}
  pipeline/.venv/bin/python "pipeline/parts/$n.py" "${a[@]}" 2>&1 | grep -E "^\[|Error|error|line [0-9]+, in|^  [A-Za-z]|Traceback" | tee -a pipeline/work/teile-b/log.txt
done
