#!/bin/bash
# art/poses.sh out.png [species...] -> pose strip per pet
cells=""
for sp in ${@:2}; do for p in idle sit lie sleep walk run jump play tilt excited; do cells="$cells{\"sp\":\"$sp\",\"yaw\":0.45,\"pose\":\"$p\",\"label\":\"$p\",\"dist\":10.5},"; done; done
n=$(( $# - 1 ))
./art/preview/shot.sh "$1" "{\"w\":2000,\"h\":$(( 300 * n )),\"cols\":10,\"cells\":[${cells%,}]}"
