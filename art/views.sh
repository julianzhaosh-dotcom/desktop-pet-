#!/bin/bash
# art/views.sh out.png  -> 3 pets x (front, 3/4, side, back)
cells=""
for sp in mochi lumi bamboo; do for y in 0 0.7 1.57 3.0; do cells="$cells{\"sp\":\"$sp\",\"yaw\":$y},"; done; done
./art/preview/shot.sh "$1" "{\"w\":1600,\"h\":1500,\"cols\":4,\"cells\":[${cells%,}]}"
