#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/screenshots/customize-qa}"
mkdir -p "$OUT"
rm -rf /tmp/petud-customize-shots
rm -f /tmp/customize-shots.log
PET_SOFTWARE_GL=1 PET_DEMO=customizeshots PET_USER_DATA=/tmp/petud-customize-shots \
  PET_SHOT_DIR="$OUT" \
  xvfb-run -a -s "-screen 0 1280x800x24" \
  ./node_modules/.bin/electron --no-sandbox --autoplay-policy=no-user-gesture-required . \
  > /tmp/customize-shots.log 2>&1 || true
rg -n "captured|CUSTOMIZE_SHOTS|ERROR|nameIn" /tmp/customize-shots.log | head -50
ls -la "$OUT"
