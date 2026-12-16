#!/usr/bin/env bash
# Regenerate every Android launcher icon and splash screen from the source art.
#
#   bash scripts/gen-android-icons.sh
#
# Requires ImageMagick. android/icon-source.png must stay square with the mark
# centred and confined to roughly the middle 60% of the frame, otherwise it will
# be clipped by the circular adaptive-icon mask on API 26+.

set -euo pipefail

cd "$(dirname "$0")/.."

SRC=android/icon-source.png
RES=android/app/src/main/res
INK='#142242'   # game background, also the splash colour
EDGE='#172842'  # sampled from the source art, used as the adaptive-icon backdrop

if ! command -v convert >/dev/null 2>&1; then
  echo "ImageMagick (convert) is required" >&2
  exit 1
fi
test -f "$SRC" || { echo "missing $SRC" >&2; exit 1; }

# Legacy launcher icons (API <= 25) plus their circular variants.
for spec in "mdpi 48" "hdpi 72" "xhdpi 96" "xxhdpi 144" "xxxhdpi 192"; do
  set -- $spec
  density=$1 size=$2 half=$((size / 2))
  convert "$SRC" -resize "${size}x${size}" -filter point \
    "$RES/mipmap-$density/ic_launcher.png"
  convert "$SRC" -resize "${size}x${size}" -filter point \
    \( -size "${size}x${size}" xc:none -fill white -draw "circle $half,$half $half,0" \) \
    -compose CopyOpacity -composite \
    "$RES/mipmap-$density/ic_launcher_round.png"
done

# Adaptive icon foreground (a 108dp canvas at every density), kept full bleed.
for spec in "mdpi 108" "hdpi 162" "xhdpi 216" "xxhdpi 324" "xxxhdpi 432"; do
  set -- $spec
  convert "$SRC" -resize "${2}x${2}" -filter point \
    "$RES/mipmap-$1/ic_launcher_foreground.png"
done

# The splash is a flat colour on purpose: a bitmap background is stretched to the
# window, and only a uniform image survives that in both orientations.
for splash in $(find "$RES" -name 'splash.png'); do
  convert -size 480x320 "xc:$INK" "$splash"
done

# Keep the adaptive-icon backdrop in step with the art it sits behind.
sed -i "s/#[0-9A-Fa-f]\{6\}/$EDGE/" "$RES/values/ic_launcher_background.xml"

echo "Android icons and splash screens regenerated."
