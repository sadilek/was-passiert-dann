#!/bin/bash
# Runs a command in one of a few machine-wide slots, so that a dozen threads do not drown the machine.
# Usage: tools/cpu.sh <command …>. Used by the npm scripts, and by pipeline/lib/slot.py for Blender scripts.
# Jobs that already hold a slot or the GPU lock (tools/gpu.sh) pass straight through: waiting there could deadlock.
[ -n "$WPD_SLOT$WPD_GPU" ] && exec "$@"
# A play tester's browser stays open for hours and mostly waits: it must not keep a slot from the others.
case "$*" in *"blind.ts dienst"*) export WPD_SLOT=1; exec nice -n 10 "$@" ;; esac
SLOTS=${WPD_SLOTS:-2} # 2 since 27.12.2026, 23:40: other work needs this Mac (before: 8); the proofs run elsewhere, see fern.sh
start=$SECONDS
told=
while :; do
  for i in $(seq "$SLOTS"); do
    LOCK=/tmp/was-passiert-dann-cpu.$i
    if mkdir "$LOCK" 2>/dev/null; then break 2; fi
    pid=$(cat "$LOCK/pid" 2>/dev/null)
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$LOCK"; fi
  done
  LOCK=
  if [ $((SECONDS - start)) -gt "${WPD_WAIT:-900}" ]; then echo "[cpu] zu lange ohne freien Platz, gestartet" >&2; break; fi
  if [ -z "$told" ] && [ $((SECONDS - start)) -gt 10 ]; then echo "[cpu] warte auf einen freien Platz (kein Fehler)" >&2; told=1; fi
  sleep 1
done
if [ -n "$LOCK" ]; then
  echo $$ > "$LOCK/pid"
  trap 'rm -rf "$LOCK"' EXIT INT TERM
fi
export WPD_SLOT=1
nice -n 10 "$@"
