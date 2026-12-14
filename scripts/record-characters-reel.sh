#!/bin/bash
# Record a short, intentionally silent character reel (1280x800 H.264+AAC).
# Does not overwrite older walkthrough mp4s.
set -euo pipefail
cd "$(dirname "$0")/.."

SIZE="1280x800"
FPS=30
OUT="${1:-$PWD/screenshots/AI-Desktop-Pet-characters.mp4}"
RAW="/tmp/pet-characters-reel-raw.mp4"
LOG="/tmp/pet-characters-reel.log"
FFMPEG_LOG="/tmp/pet-characters-reel-ffmpeg.log"
XVFB_PID=""
FFMPEG_PID=""
ELEC_PID=""

pick_display() {
  for n in 61 62 63 64 65 66 67 68 69; do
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
}
trap cleanup EXIT

DISP_NUM="$(pick_display)"
export DISPLAY=":${DISP_NUM}"
echo "Using display $DISPLAY size $SIZE"

Xvfb ":$DISP_NUM" -screen 0 "${SIZE}x24" -ac +extension GLX +render -noreset &
XVFB_PID=$!
for i in 1 2 3 4 5 6 7 8 9 10; do
  [ -e "/tmp/.X11-unix/X$DISP_NUM" ] && break
  sleep 0.15
done
sleep 0.2
xsetroot -solid "#fdf6f0"
echo "Xvfb pid $XVFB_PID"

mkdir -p "$(dirname "$OUT")"
rm -f "$RAW" "$LOG" "$FFMPEG_LOG"

./node_modules/.bin/electron --no-sandbox art/preview/reel-main.js >"$LOG" 2>&1 &
ELEC_PID=$!
echo "electron pid $ELEC_PID"

for i in $(seq 1 40); do
  if grep -q "REEL_READY" "$LOG" 2>/dev/null; then
    echo "reel ready after ${i} checks"
    break
  fi
  sleep 0.25
done
if ! grep -q "REEL_READY" "$LOG" 2>/dev/null; then
  echo "reel did not become ready" >&2
  cat "$LOG" >&2
  exit 1
fi
# Let the first painted frames settle, then record a full looping cycle.
sleep 0.35

# Intentionally silent AAC (character-art pass; no forced soundtrack).
# Explicit duration so anullsrc cannot truncate the encode with -shortest.
ffmpeg -y -hide_banner -loglevel warning \
  -thread_queue_size 4096 -f x11grab -draw_mouse 0 -video_size "$SIZE" -framerate "$FPS" -i "$DISPLAY" \
  -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100:d=21 \
  -t 21 \
  -c:v libx264 -pix_fmt yuv420p -preset medium -crf 19 -r "$FPS" \
  -c:a aac -b:a 64k -ar 44100 -ac 2 \
  -movflags +faststart \
  "$RAW" >"$FFMPEG_LOG" 2>&1 &
FFMPEG_PID=$!
sleep 0.4
if ! kill -0 "$FFMPEG_PID" 2>/dev/null; then
  echo "ffmpeg failed to start" >&2
  cat "$FFMPEG_LOG" >&2
  exit 1
fi
echo "ffmpeg pid $FFMPEG_PID"

# Wait for ffmpeg to finish its -t 21 (plus a small pad).
for i in $(seq 1 40); do
  if ! kill -0 "$FFMPEG_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done
wait "$FFMPEG_PID" 2>/dev/null || true
FFMPEG_PID=""

kill "$ELEC_PID" 2>/dev/null || true
wait "$ELEC_PID" 2>/dev/null || true
ELEC_PID=""

if [ ! -s "$RAW" ]; then
  echo "raw video missing" >&2
  cat "$FFMPEG_LOG" >&2
  exit 1
fi

# Copy to the final path without touching older walkthrough names.
ffmpeg -y -hide_banner -loglevel warning -i "$RAW" -c copy -movflags +faststart "$OUT"
ls -l "$OUT"
ffprobe -hide_banner -show_streams -show_format "$OUT" 2>&1 | rg "codec_name|width|height|duration|nb_streams|sample_rate|bit_rate" | head -40
