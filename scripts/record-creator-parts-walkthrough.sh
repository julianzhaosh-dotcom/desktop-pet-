#!/bin/bash
# Record PET_DEMO=creatorparts (authored mesh ears/faces) under a private Xvfb + Pulse sink.
set -euo pipefail
cd "$(dirname "$0")/.."

SIZE="1280x800"
WIDTH=1280
HEIGHT=800
FPS=30
USER_DATA="${PET_USER_DATA_CREATOR:-/tmp/petud-creator-parts}"
OUT="${1:-$PWD/screenshots/AI-Desktop-Pet-creator-parts.mp4}"
RAW="/tmp/pet-creator-parts-walkthrough-raw.mp4"
LOG="/tmp/pet-creator-parts-walkthrough.log"
FFMPEG_LOG="/tmp/pet-creator-parts-walkthrough-ffmpeg.log"
SINK="speakers"
MODULE_ID=""
XVFB_PID=""
FFMPEG_PID=""
ELEC_PID=""

pick_display() {
  for n in 47 48 49 50 51 52 53 54 55; do
    if [ ! -e "/tmp/.X11-unix/X$n" ]; then
      echo "$n"
      return
    fi
  done
  echo "no free X display" >&2
  exit 1
}

cleanup() {
  set +e
  if [ -n "$FFMPEG_PID" ] && kill -0 "$FFMPEG_PID" 2>/dev/null; then
    kill -INT "$FFMPEG_PID" 2>/dev/null
    wait "$FFMPEG_PID" 2>/dev/null
  fi
  if [ -n "$ELEC_PID" ] && kill -0 "$ELEC_PID" 2>/dev/null; then
    kill "$ELEC_PID" 2>/dev/null
    wait "$ELEC_PID" 2>/dev/null
  fi
  if [ -n "$XVFB_PID" ] && kill -0 "$XVFB_PID" 2>/dev/null; then
    kill "$XVFB_PID" 2>/dev/null
    wait "$XVFB_PID" 2>/dev/null
  fi
  if [ -n "$MODULE_ID" ]; then
    pactl unload-module "$MODULE_ID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

DISP_NUM="$(pick_display)"
export DISPLAY=":${DISP_NUM}"
echo "Using display $DISPLAY size $SIZE"

# Use the existing Pulse null sink (loading a new module is not allowed here).
export PULSE_SINK="$SINK"
echo "Using pulse sink $SINK (monitor ${SINK}.monitor)"

Xvfb ":$DISP_NUM" -screen 0 "${SIZE}x24" -ac +extension GLX +render -noreset &
XVFB_PID=$!
for i in 1 2 3 4 5 6 7 8 9 10; do
  [ -e "/tmp/.X11-unix/X$DISP_NUM" ] && break
  sleep 0.15
done
sleep 0.2
xsetroot -solid "#7eb8e0"
echo "Xvfb pid $XVFB_PID"

rm -f "$RAW" "$LOG" "$FFMPEG_LOG"
mkdir -p "$(dirname "$OUT")"
rm -rf "$USER_DATA"

# Start capture first so we don't miss the first frames.
ffmpeg -y -hide_banner -loglevel warning \
  -thread_queue_size 4096 -f x11grab -draw_mouse 0 -video_size "$SIZE" -framerate "$FPS" -i "$DISPLAY" \
  -thread_queue_size 4096 -f pulse -i "${SINK}.monitor" \
  -c:v libx264 -pix_fmt yuv420p -preset medium -crf 19 -r "$FPS" \
  -c:a aac -b:a 128k -ar 44100 -ac 2 \
  -movflags +faststart \
  "$RAW" > "$FFMPEG_LOG" 2>&1 &
FFMPEG_PID=$!
sleep 0.6
if ! kill -0 "$FFMPEG_PID" 2>/dev/null; then
  echo "ffmpeg failed to start" >&2
  cat "$FFMPEG_LOG" >&2
  exit 1
fi
echo "ffmpeg pid $FFMPEG_PID"

PET_SOFTWARE_GL=1 PET_DEMO=creatorparts PET_USER_DATA="$USER_DATA" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > "$LOG" 2>&1 &
ELEC_PID=$!
echo "electron pid $ELEC_PID"

# Wait for the demo to finish (or time out).
DEADLINE=$((SECONDS + 220))
while [ $SECONDS -lt $DEADLINE ]; do
  if grep -q "CREATOR_PARTS_VIDEO_DONE" "$LOG" 2>/dev/null; then
    echo "CREATOR_PARTS_VIDEO_DONE seen"
    sleep 0.45
    break
  fi
  if ! kill -0 "$ELEC_PID" 2>/dev/null; then
    echo "electron exited early"
    break
  fi
  sleep 0.4
done

if ! grep -q "CREATOR_PARTS_VIDEO_DONE" "$LOG" 2>/dev/null; then
  echo "WARNING: CREATOR_PARTS_VIDEO_DONE not found in log" >&2
  tail -n 80 "$LOG" >&2 || true
fi

# Stop ffmpeg cleanly so the mp4 is finalized.
kill -INT "$FFMPEG_PID" 2>/dev/null || true
wait "$FFMPEG_PID" 2>/dev/null || true
FFMPEG_PID=""

# Let electron quit on its own; don't hang.
if kill -0 "$ELEC_PID" 2>/dev/null; then
  sleep 1
  kill "$ELEC_PID" 2>/dev/null || true
  wait "$ELEC_PID" 2>/dev/null || true
fi
ELEC_PID=""

if [ ! -s "$RAW" ]; then
  echo "raw recording missing" >&2
  cat "$FFMPEG_LOG" >&2
  exit 1
fi

echo "Raw recording:"
ffprobe -hide_banner -show_entries format=duration,size,bit_rate -show_streams -of default=nw=1 "$RAW" 2>&1 | head -80 || true

# Trim leading/trailing near-black (Xvfb before the window appears).
DETECT="$(ffmpeg -hide_banner -i "$RAW" -vf "blackdetect=d=0.15:pix_th=0.12" -an -f null - 2>&1 | grep -E "black_start|blackdetect" || true)"
echo "Blackdetect: $DETECT"

python3 "$PWD/scripts/trim-walkthrough.py" "$RAW" "$OUT" 20

ls -lh "$OUT"
ffprobe -hide_banner -show_entries format=duration,size -show_streams -of default=nw=1 "$OUT" 2>&1 | head -50 || true
echo "WROTE $OUT"
