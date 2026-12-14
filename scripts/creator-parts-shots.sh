#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/screenshots/creator-parts-qa}"
mkdir -p "$OUT"
rm -rf /tmp/petud-creator-parts-shots
rm -f /tmp/creator-parts-shots.log
PET_SOFTWARE_GL=1 PET_DEMO=creatorpartsshots PET_USER_DATA=/tmp/petud-creator-parts-shots \
  PET_SHOT_DIR="$OUT" \
  xvfb-run -a -s "-screen 0 1280x800x24" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > /tmp/creator-parts-shots.log 2>&1 || true
rg -n "captured|CREATOR_PARTS_SHOTS|ERROR|TypeError" /tmp/creator-parts-shots.log | head -50
ls -la "$OUT" | head -40
