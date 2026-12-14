#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/screenshots/creator-form-qa}"
mkdir -p "$OUT"
rm -rf /tmp/petud-creator-form-shots
rm -f /tmp/creator-form-shots.log
PET_SOFTWARE_GL=1 PET_DEMO=creatorformshots PET_USER_DATA=/tmp/petud-creator-form-shots \
  PET_SHOT_DIR="$OUT" \
  xvfb-run -a -s "-screen 0 1280x800x24" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > /tmp/creator-form-shots.log 2>&1 || true
rg -n "captured|CREATOR_FORM_SHOTS|ERROR|TypeError" /tmp/creator-form-shots.log | tail -60
ls "$OUT" | wc -l
