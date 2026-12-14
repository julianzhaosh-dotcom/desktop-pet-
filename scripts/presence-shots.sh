#!/bin/bash
# Capture presence QA stills under Xvfb. Does not touch older walkthrough clips.
set -euo pipefail
cd "$(dirname "$0")/.."
SIZE="1280x800"
OUTDIR="${PET_SHOT_DIR:-$PWD/screenshots/presence-qa}"
USER_DATA="${PET_USER_DATA_PRESENCE_SHOTS:-/tmp/petud-presence-shots}"
LOG="/tmp/pet-presence-shots.log"

pick_display() {
  for n in 57 58 59 60 61 62 63; do
    if [ ! -e "/tmp/.X11-unix/X$n" ]; then
      echo "$n"
      return
    fi
  done
  echo "no free X display" >&2
  exit 1
}

DISP_NUM="$(pick_display)"
export DISPLAY=":${DISP_NUM}"
Xvfb ":$DISP_NUM" -screen 0 "${SIZE}x24" -ac +extension GLX +render -noreset &
XVFB_PID=$!
trap 'kill $XVFB_PID 2>/dev/null || true' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do
  [ -e "/tmp/.X11-unix/X$DISP_NUM" ] && break
  sleep 0.15
done
xsetroot -solid "#7eb8e0"
mkdir -p "$OUTDIR"
rm -rf "$USER_DATA"
rm -f "$LOG"

PET_SOFTWARE_GL=1 PET_DEMO=presenceshots PET_USER_DATA="$USER_DATA" PET_SHOT_DIR="$OUTDIR" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > "$LOG" 2>&1 &
ELEC_PID=$!
DEADLINE=$((SECONDS + 120))
while [ $SECONDS -lt $DEADLINE ]; do
  if grep -q "PRESENCE_SHOTS_DONE" "$LOG" 2>/dev/null; then
    echo "PRESENCE_SHOTS_DONE"
    break
  fi
  if ! kill -0 "$ELEC_PID" 2>/dev/null; then
    echo "electron exited"
    break
  fi
  sleep 0.4
done
wait "$ELEC_PID" 2>/dev/null || true
if ! grep -q "PRESENCE_SHOTS_DONE" "$LOG" 2>/dev/null; then
  echo "WARNING: PRESENCE_SHOTS_DONE not found" >&2
  tail -n 80 "$LOG" >&2 || true
  exit 1
fi
ls -l "$OUTDIR"
echo "WROTE stills in $OUTDIR"
