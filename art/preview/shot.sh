#!/bin/bash
# usage: art/preview/shot.sh out.png '<json cfg>'
cd "$(dirname "$0")/../.."
timeout 90 xvfb-run -a -s "-screen 0 3200x2400x24" ./node_modules/.bin/electron --no-sandbox art/preview/main.js "$1" "$2" 2>&1 | grep -E "\[r\]|WROTE|rror" | grep -v -E "dbus|GPU|gpu" | head -20
