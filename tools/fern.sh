#!/bin/bash
# Runs a CPU-only tool on another machine, so that the proofs do not slow down this one. The simulation is bit-identical there.
# Usage: npm run levels -- 66 --cheese 1000, or tools/fern.sh .shots/etappe05/lab/versuch.ts for a trial script (prints only,
# files it writes stay on the other machine)
# The file .fern (not in git) lists the machines, one per line, best first: <ssh name> <runs at the same time>. The first one
# with a free place gets the run, then this machine if it has one, then the shortest queue. Without .fern, or when none
# answers, the tool runs here. Every run gets its own copy of the sources: editing files during a run is safe.
# WPD_HIER=1 forces a local run, WPD_FERN=<ssh name> a certain machine.
cd "$(dirname "$0")/.." || exit 1
export WPD_ENTWURF=1
SSH=(ssh -n -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=30)
BASE=wpd-rechnen.noindex # Spotlight leaves folders with this ending alone
ID=lauf-$(date +%s)-$$
here() { exec tools/cpu.sh npx tsx "$@"; }
{ [ ! -s .fern ] || [ -n "$WPD_HIER" ]; } && here "$@"

HOST= FAR= short=
while read -r name slots; do
  slots=${slots:-4}
  [ -z "$name" ] || { [ -n "$WPD_FERN" ] && [ "$WPD_FERN" != "$name" ]; } && continue
  runs=$("${SSH[@]}" "$name" "ps -Awwo command= | grep -o 'lauf-[0-9-]*/tools/cpu' | sort -u | wc -l" 2>/dev/null) || { echo "[fern] $name antwortet nicht" >&2; continue; }
  queue=$((runs * 100 / slots))
  if [ -z "$short" ] || [ "$queue" -lt "$short" ]; then short=$queue HOST=$name FAR=$slots; fi
  [ "$queue" -lt 100 ] && { HOST=$name FAR=$slots; break; }
done < .fern
[ -z "$HOST" ] && here "$@"
if [ "$short" -ge 100 ] && [ -z "$WPD_FERN" ] && [ "$(ls -d /tmp/was-passiert-dann-cpu.* 2>/dev/null | wc -l)" -lt "${WPD_SLOTS:-0}" ]; then here "$@"; fi # 0 since 27.12.2026: never here while the others answer (before: 8)

RUN=$BASE/$ID
# The brackets keep pkill from finding the shell it was started from.
TMP=
clean() { "${SSH[@]}" "$HOST" "pkill -f '[l]${ID#l}/'; rm -rf ~/'$RUN'" 2>/dev/null; [ -n "$TMP" ] && rm -rf "$TMP"; }
trap clean EXIT; trap 'exit 130' INT TERM HUP
"${SSH[@]}" "$HOST" "mkdir -p $RUN" && rsync -az src tools package.json package-lock.json tsconfig.json "$HOST:$RUN/" || exit 1
# A trial script outside src and tools comes along with the scripts next to it.
case "$1" in .shots/*) rsync -azmR --include='*/' --include='*.ts' --include='*.json' --exclude='*' "$(dirname "$1")" "$HOST:$RUN/" || exit 1 ;; esac
# The run stands on its own feet over there and writes to files; this end only reads along. If the connection breaks, the run
# goes on, and the rest is fetched as soon as the machine answers again (once a proof of an hour was lost that way).
TMP=$(mktemp -d); OUT=$TMP/aus; : > "$OUT"
cat > "$TMP/lauf.sh" <<END
#!/bin/bash
export PATH=\$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:\$PATH
cd ~/$RUN || exit 1
{
  # The dependencies are installed once per package-lock.json and shared by all runs.
  deps=~/$BASE/deps-\$(shasum package-lock.json | cut -c1-12)
  until [ -f \$deps/fertig ]; do
    if mkdir \$deps 2>/dev/null; then cp package.json package-lock.json \$deps/ && (cd \$deps && npm ci --ignore-scripts --no-audit --no-fund >&2) && touch \$deps/fertig || { rm -rf \$deps; echo 1 > ende; exit 1; }
    else sleep 2; fi
  done
  ln -s \$deps/node_modules node_modules
  WPD_ENTWURF=1 WPD_SLOTS=$FAR WPD_WAIT=7200 ~/$RUN/tools/cpu.sh ~/$RUN/node_modules/.bin/tsx $(printf '%q ' "$@")
} > aus 2> err
echo \$? > ende
END
rsync -a "$TMP/lauf.sh" "$HOST:$RUN/" && "${SSH[@]}" "$HOST" "cd $RUN && touch aus err && { nohup bash ~/$RUN/lauf.sh </dev/null >/dev/null 2>&1 & }" || exit 1

# far <commands>: runs them over there, again and again for up to two hours if the connection fails. They end with 0 themselves.
far() {
  local since=$SECONDS told= rc
  while :; do
    "${SSH[@]}" "$HOST" "cd $RUN 2>/dev/null || exit 97; ${1//@/$(($(wc -c < "$OUT") + 1))}" > >(tee -a "$OUT") & wait $!
    rc=$?
    sleep 0.3 # tee
    case $rc in 0 | 97) return $rc ;; esac
    [ $((SECONDS - since)) -gt 7200 ] && { echo "[fern] $HOST ist seit zwei Stunden weg, aufgegeben" >&2; return 1; }
    [ -z "$told" ] && { echo "[fern] $HOST antwortet gerade nicht, der Lauf dort geht weiter (kein Fehler)" >&2; told=1; }
    sleep 15
  done
}
# When this end was stopped and its folder over there is gone, the reader must not wait for ever.
far 'tail -c +@ -f aus & t=$!; until [ -f ende ] || [ ! -f aus ]; do sleep 1; done; sleep 1; kill $t; [ -f ende ] || exit 97; exit 0' || exit 1
"${SSH[@]}" "$HOST" "cat $RUN/err >&2; exit \$(cat $RUN/ende)"
