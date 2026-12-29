#!/bin/bash
# Runs a command while holding a machine-wide GPU lock, so that long Cycles jobs and fps measurements do not disturb each
# other. First come, first served, by numbered tickets (macOS file locks do not keep the order of arrival). WPD_VORRANG=1
# goes to the front: for short fps measurements and for work that others are waiting for.
# Usage: tools/gpu.sh pipeline/.venv/bin/python pipeline/envs/werkstatt.py
LOCK=/tmp/was-passiert-dann-gpu.lock
QUEUE=/tmp/was-passiert-dann-gpu.queue
mkdir -p "$QUEUE"
TICKET="$([ -n "$WPD_VORRANG" ] && echo 0 || echo 1)-$(date +%s)-$$"
: > "$QUEUE/$TICKET"

# The oldest ticket whose process is still waiting. Tickets of ended processes stay in /tmp and are skipped.
first() {
  local t
  for t in $(ls "$QUEUE" | sort); do
    if ps -o command= -p "${t##*-}" 2>/dev/null | grep -q gpu.sh; then echo "$t"; return; fi
  done
}

while [ "$(first)" != "$TICKET" ]; do sleep 2; done
while ! mkdir "$LOCK" 2>/dev/null; do
  pid=$(cat "$LOCK/pid" 2>/dev/null)
  if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$LOCK"; continue; fi
  sleep 2
done
echo $$ > "$LOCK/pid"
mv "$QUEUE/$TICKET" "$QUEUE/.erledigt"   # the next one in the queue may start waiting for the lock itself
export WPD_GPU=1
trap 'rm -rf "$LOCK"' EXIT INT TERM
"$@"
