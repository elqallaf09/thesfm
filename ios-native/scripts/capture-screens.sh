#!/bin/bash
# Build one scheme for the simulator, open its main screens and save a picture of each.
# Usage: capture-screens.sh <scheme> <output folder>
set -euo pipefail
cd "$(dirname "$0")/.."
scheme="$1"; out="$2"; work="${TMPDIR:-/tmp}/sfm-$scheme"
mkdir -p "$out"; out="$(cd "$out" && pwd)"
if [[ "$scheme" == TheSFMtv ]]; then platform="tvOS"; folder="appletvsimulator"; kind="Apple TV"
else platform="iOS"; folder="iphonesimulator"; kind="iPhone"; fi

xcodebuild -project TheSFM.xcodeproj -scheme "$scheme" -destination "generic/platform=$platform Simulator" \
  -configuration Debug -derivedDataPath "$work" CODE_SIGNING_ALLOWED=NO build
app="$(find "$work/Build/Products/Debug-$folder" -maxdepth 1 -name '*.app' | head -1)"
bundle="$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")"
device="$(xcrun simctl list devices available -j | python3 -c '
import json, sys
kind = sys.argv[1]
devices = [d for group in json.load(sys.stdin)["devices"].values() for d in group if d["name"].startswith(kind)]
print(devices[-1]["udid"])' "$kind")"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"

shot() { # name, launch arguments…
  local name="$1"; shift
  xcrun simctl terminate "$device" "$bundle" 2>/dev/null || true
  xcrun simctl launch "$device" "$bundle" "$@"
  sleep 25
  xcrun simctl io "$device" screenshot "$out/$scheme-$name.png"
}

case "$scheme" in
  TheSFMtv)
    for screen in hall menu kuwait news sessions; do shot "$screen" -sfm-tv-screen "$screen"; done
    shot hall-dark-en -sfm-tv-screen hall -sfm-tv-theme dark -sfm-tv-language en ;;
  TheSFMInvestor)
    shot home-ar -sfm-language ar
    shot analyst-ar -sfm-language ar -sfm-screen analyst
    shot analyst-fr-light -sfm-language fr -sfm-theme light -sfm-screen analyst ;;
  *) shot home-ar -sfm-language ar; shot home-en-light -sfm-language en -sfm-theme light ;;
esac
xcrun simctl shutdown "$device"
