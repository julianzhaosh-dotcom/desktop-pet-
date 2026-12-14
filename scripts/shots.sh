#!/bin/bash
# Run the automated screenshot scenario for each pet under Xvfb.
cd "$(dirname "$0")/.."
mkdir -p screenshots
for sp in ${@:-mochi lumi bamboo}; do
  rm -rf /tmp/petud-$sp
  PET_SOFTWARE_GL=1 PET_DEMO=shots:$sp PET_USER_DATA=/tmp/petud-$sp PET_SHOT_DIR=${SHOT_DIR:-$PWD/screenshots} \
    timeout 120 xvfb-run -a -s "-screen 0 1440x900x24" ./node_modules/.bin/electron --no-sandbox . 2>&1 | grep -E "renderer|Error|error" | grep -v -E "dbus|accel_group|blocklist" 
done
