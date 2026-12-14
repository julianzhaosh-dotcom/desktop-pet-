#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/screenshots/creator-qa}"
mkdir -p "$OUT"
rm -rf /tmp/petud-creator-shots
rm -f /tmp/creator-shots.log
PET_SOFTWARE_GL=1 PET_DEMO=creatorshots PET_USER_DATA=/tmp/petud-creator-shots \
  PET_SHOT_DIR="$OUT" \
  xvfb-run -a -s "-screen 0 1280x800x24" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > /tmp/creator-shots.log 2>&1 || true
rg -n "captured|CREATOR_SHOTS|ERROR" /tmp/creator-shots.log | head -40
ls -la "$OUT"
