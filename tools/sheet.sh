#!/bin/zsh
# Tile frames side by side (324x576 each) for quick visual review.
#   tools/sheet.sh out.png a.png b.png c.png ...
set -e
OUT=$1; shift
[ $# -gt 0 ] || { echo "usage: $0 out.png frame.png..."; exit 1; }
ins=(); filt=""; labels=""; i=0
for f in "$@"; do ins+=(-i "$f"); filt+="[$i:v]scale=324:576,pad=330:576:3:0:gray[v$i];"; labels+="[v$i]"; i=$((i+1)); done
if [ $# -eq 1 ]; then ffmpeg -v error -y -i "$1" -vf scale=324:576 "$OUT"; else ffmpeg -v error -y "${ins[@]}" -filter_complex "${filt}${labels}hstack=inputs=$#" "$OUT"; fi
echo "$OUT"
