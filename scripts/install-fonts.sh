#!/data/data/com.termux/files/usr/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
DEST="$ROOT/assets/fonts"
mkdir -p "$DEST"
if [ -f /system/fonts/Roboto-Regular.ttf ]; then
  cp /system/fonts/Roboto-Regular.ttf "$DEST/OcarlizSans-Regular.ttf"
  cp /system/fonts/Roboto-Bold.ttf "$DEST/OcarlizSans-Bold.ttf" 2>/dev/null || cp /system/fonts/Roboto-Medium.ttf "$DEST/OcarlizSans-Bold.ttf"
  echo "Ocarliz local font assets installed from Android system fonts."
else
  echo "Android Roboto fonts were not found. Place licensed TTF files named OcarlizSans-Regular.ttf and OcarlizSans-Bold.ttf in assets/fonts/."
  exit 1
fi
