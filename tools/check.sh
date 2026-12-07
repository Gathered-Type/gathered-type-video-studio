#!/bin/zsh
# QA a finished MP4: duration/format, loudness (target -14 LUFS, true peak <= -1 dBFS),
# and a contact sheet of frames at the given times.
#   tools/check.sh out.mp4 videos/<slug>/check 0 2.5 7 12 20 28.9
set -e
MP4=$1; OUTDIR=$2; shift 2
mkdir -p "$OUTDIR"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,pix_fmt,color_space -of compact "$MP4"
ffmpeg -v info -i "$MP4" -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "^\s+I:|Peak:"
frames=()
for t in "$@"; do ffmpeg -v error -y -ss $t -i "$MP4" -frames:v 1 "$OUTDIR/f$t.png"; frames+=("$OUTDIR/f$t.png"); done
[ ${#frames} -gt 0 ] && "$(dirname "$0")/sheet.sh" "$OUTDIR/sheet.png" "${frames[@]}"
