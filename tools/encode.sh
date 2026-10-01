#!/bin/zsh
# Final encode: build/frames/*.jpg (tools/render.mjs) + audio/mix.wav -> H.264 High / BT.709 limited range / AAC 192k,
# faststart. This is the only lossy video encode. (Frames are full-range BT.601 JPEG; without the explicit conversion
# players can show washed-out or crushed blacks.)
#   tools/encode.sh videos/<slug> ~/Movies/gladframe-<slug>/gladframe-<slug>.mp4
set -e
DIR=$1; OUT=$2
[ -n "$DIR" ] && [ -n "$OUT" ] || { echo "usage: $0 videos/<slug> out.mp4"; exit 1; }
FRAMES=$DIR/build/frames
FPS=$(cat $FRAMES/fps 2>/dev/null || echo 30)
N=$(ls $FRAMES | grep -c '^[0-9]\{5\}\.jpg$' || true)
LAST=$(ls $FRAMES | grep '^[0-9]\{5\}\.jpg$' | tail -1)
[ "$N" -gt 0 ] && [ "$LAST" = "$(printf '%05d.jpg' $((N - 1)))" ] || { echo "frames missing in $FRAMES ($N files, last $LAST): run tools/render.mjs $DIR video"; exit 1; }
mkdir -p "$(dirname "$OUT")"
ffmpeg -v error -y -framerate $FPS -i "$FRAMES/%05d.jpg" -i "$DIR/audio/mix.wav" -map 0:v -map 1:a \
  -vf "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -level 4.2 \
  -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -g 60 \
  -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt,color_space -of compact "$OUT"
