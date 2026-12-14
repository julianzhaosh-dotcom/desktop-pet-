#!/bin/bash
# Visual QA screenshots for the playable v5 loop (onboarding, goals, duel, desktop).
cd "$(dirname "$0")/.."
mkdir -p screenshots
rm -rf /tmp/petud-v5
PET_SOFTWARE_GL=1 PET_DEMO=v5 PET_USER_DATA=/tmp/petud-v5 PET_SHOT_DIR=${SHOT_DIR:-$PWD/screenshots} \
  timeout 150 xvfb-run -a -s "-screen 0 1440x900x24" ./node_modules/.bin/electron --no-sandbox . 2>&1 | tee /tmp/v5-shots.log | grep -E "captured|V5_|Error|error|DEMO" | grep -v -E "dbus|accel_group|blocklist" || true
ls -la ${SHOT_DIR:-$PWD/screenshots}/v5-*.png 2>/dev/null || true
