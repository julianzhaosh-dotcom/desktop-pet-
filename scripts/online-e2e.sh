#!/bin/bash
# End-to-end: start the duel server, launch two real app instances (separate Xvfb displays), let them duel.
cd "$(dirname "$0")/.."
PORT=${PORT:-8799}
node server/duel-server.mjs $PORT > /tmp/duel-server.log 2>&1 &
SRV=$!
sleep 1
run() {
  rm -rf /tmp/petud-online-$1
  PET_SOFTWARE_GL=1 PET_DEMO="online:$1:ws://127.0.0.1:$PORT" PET_USER_DATA=/tmp/petud-online-$1 PET_SHOT_DIR=$PWD/screenshots \
    timeout 120 xvfb-run -a -s "-screen 0 1440x900x24" ./node_modules/.bin/electron --no-sandbox . 2>&1 | grep -E "ONLINE_|DEMO_ERROR" | sed "s/^/[$1] /"
}
run mochi & A=$!
run lumi & B=$!
wait $A $B
kill $SRV
echo "--- server log ---"; cat /tmp/duel-server.log
