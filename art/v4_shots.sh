#!/bin/bash
# Render the v4 visual QA set: art/v4_shots.sh <outdir>
cd "$(dirname "$0")/.."
O=${1:-screenshots/v4-wip}; mkdir -p "$O"
S=./art/preview/shot.sh
cell() { echo "{\"sp\":\"$1\",\"yaw\":$2,\"gear\":$3,\"dist\":${4:-8},\"ty\":${5:-1.45},\"label\":\"$6\"}"; }
join() { local IFS=,; echo "$*"; }
FULL_M='{"head":"royal_crown","weapon":"dragon_blade","shield":"aegis","back":"phoenix_cape","accessory":"clover_charm"}'
FULL_L='{"head":"wizard_hat","weapon":"moon_staff","shield":"knight_shield","back":"night_cape","accessory":"cool_shades"}'
FULL_B='{"head":"iron_helm","weapon":"steel_sword","shield":"oak_shield","back":"fairy_wings","accessory":"heart_amulet"}'
# 1) full sets: plain / geared front / geared 3/4 / geared back-3/4
c=()
for p in "mochi:$FULL_M" "lumi:$FULL_L" "bamboo:$FULL_B"; do sp=${p%%:*}; g=${p#*:}
  c+=("$(cell $sp 0.3 '{}' 8 1.45 "$sp plain")" "$(cell $sp 0.15 "$g" 8.4 1.5 'full gear')" "$(cell $sp 0.9 "$g" 8.4 1.5 '3/4')" "$(cell $sp 2.5 "$g" 8.4 1.5 'back 3/4')"); done
$S "$O/full.png" "{\"w\":2400,\"h\":1800,\"cols\":4,\"cells\":[$(join "${c[@]}")]}"
# 2) headgear on every species, front + 3/4
c=()
for sp in mochi lumi bamboo; do for h in leaf_cap iron_helm wizard_hat royal_crown; do
  c+=("$(cell $sp 0.25 "{\"head\":\"$h\"}" 6.8 1.75 "$h")" "$(cell $sp 1.0 "{\"head\":\"$h\"}" 6.8 1.75 '3/4')"); done; done
$S "$O/heads.png" "{\"w\":3200,\"h\":1500,\"cols\":8,\"cells\":[$(join "${c[@]}")]}"
# 3) rarity rows
c=()
for w in twig_sword steel_sword candy_hammer moon_staff dragon_blade; do c+=("$(cell mochi 0.55 "{\"weapon\":\"$w\"}" 7.5 1.3 "$w")"); done
c+=("$(cell mochi 0.3 '{}' 7.5 1.3 '')")
for s in pot_lid oak_shield knight_shield aegis; do c+=("$(cell bamboo -0.75 "{\"shield\":\"$s\"}" 7.5 1.3 "$s")"); done
c+=("$(cell lumi 0.3 '{"back":"fairy_wings"}' 7.5 1.4 'wings front')" "$(cell lumi 0.9 '{"back":"night_cape"}' 7.5 1.4 'night cape 3/4')")
for b in red_cape night_cape phoenix_cape fairy_wings; do c+=("$(cell lumi 2.55 "{\"back\":\"$b\"}" 7.5 1.4 "$b")"); done
c+=("$(cell mochi 0.9 '{"back":"fairy_wings"}' 7.5 1.4 'wings 3/4')" "$(cell bamboo 0.25 '{"back":"phoenix_cape"}' 7.5 1.4 'phoenix front')")
for a in bell_collar cool_shades heart_amulet clover_charm; do c+=("$(cell lumi 0.2 "{\"accessory\":\"$a\"}" 6 1.25 "$a")"); done
c+=("$(cell mochi 0.2 '{"accessory":"cool_shades"}' 6 1.25 'shades')" "$(cell bamboo 0.2 '{"accessory":"clover_charm"}' 6 1.25 'clover')")
$S "$O/items.png" "{\"w\":2400,\"h\":1600,\"cols\":6,\"cells\":[$(join "${c[@]}")]}"
# 4) duel idle + lunge
A="{\"sp\":\"mochi\",\"gear\":$FULL_M}"; B="{\"sp\":\"lumi\",\"gear\":$FULL_L}"
$S "$O/duel.png" "{\"w\":1280,\"h\":800,\"duel\":{\"w\":1280,\"h\":800,\"a\":$A,\"b\":$B}}"
$S "$O/duel-lunge.png" "{\"w\":1280,\"h\":800,\"duel\":{\"w\":1280,\"h\":800,\"a\":$A,\"b\":$B,\"lunge\":\"a\"}}"
A="{\"sp\":\"bamboo\",\"gear\":$FULL_B}"
$S "$O/duel2.png" "{\"w\":1280,\"h\":800,\"duel\":{\"w\":1280,\"h\":800,\"a\":$A,\"b\":$B,\"lunge\":\"b\"}}"
# 5) close-up pairs (plain / full gear), plus a back view of the gear
for p in "mochi:$FULL_M" "lumi:$FULL_L" "bamboo:$FULL_B"; do sp=${p%%:*}; g=${p#*:}
  $S "$O/closeup-$sp.png" "{\"w\":2400,\"h\":900,\"cols\":3,\"cells\":[$(cell $sp 0.35 '{}' 7.4 1.45 'plain'),$(cell $sp 0.35 "$g" 7.6 1.5 'full gear'),$(cell $sp 2.45 "$g" 7.6 1.5 'back 3/4')]}"
done
$S "$O/thumbs.png" '{"w":1100,"h":620,"thumbs":true}'
