#!/bin/bash
# Build one scheme for the simulator, open its main screens and save a picture of each.
# Usage: capture-screens.sh <scheme> <output folder>
set -euo pipefail
cd "$(dirname "$0")/.."
scheme="$1"; out="$2"; work="${TMPDIR:-/tmp}/sfm-$scheme"
mkdir -p "$out"; out="$(cd "$out" && pwd)"
if [[ "$scheme" == TheSFMtv ]]; then platform="tvOS"; folder="appletvsimulator"; kind="Apple TV"
elif [[ "$scheme" == TheSFMInvestorWatch ]]; then platform="watchOS"; folder="watchsimulator"; kind="Apple Watch"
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
swiftc scripts/read-screen.swift -o "$work/read-screen"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"

failed=0
shot() { # name, text the screen must show, launch arguments…
  local name="$1" expected="$2"; shift 2
  xcrun simctl terminate "$device" "$bundle" 2>/dev/null || true
  xcrun simctl launch "$device" "$bundle" "$@"
  sleep 25
  xcrun simctl io "$device" screenshot "$out/$scheme-$name.png"
  "$work/read-screen" "$out/$scheme-$name.png" "$expected" || failed=1
}

case "$scheme" in
  TheSFMtv)
    # English makes the text check reliable; the Arabic pictures are for review.
    shot hall-en "S&P 500" -sfm-tv-screen hall -sfm-tv-language en
    shot menu-en "Choose what to watch" -sfm-tv-screen menu -sfm-tv-language en
    shot kuwait-en "KWD" -sfm-tv-screen kuwait -sfm-tv-language en
    shot sessions-en "Kuwait" -sfm-tv-screen sessions -sfm-tv-language en
    for screen in hall menu kuwait news sessions; do shot "$screen-ar" "" -sfm-tv-screen "$screen"; done
    shot hall-dark-en "Trading hall" -sfm-tv-screen hall -sfm-tv-theme dark -sfm-tv-language en ;;
  TheSFMInvestorWatch)
    shot portfolio-ar "4,579.702" -sfm-watch-sample
    shot first-ar "SFM Investor" ;;
  TheSFMInvestor)
    shot home-en "fils" -sfm-language en
    shot analyst-en "Bitcoin" -sfm-language en -sfm-screen analyst
    shot home-ar "" -sfm-language ar
    shot login-ar "" -sfm-language ar -sfm-screen login
    shot login-en-light "Google" -sfm-language en -sfm-theme light -sfm-screen login
    shot page-ar "" -sfm-language ar -sfm-page asset -sfm-page-sample "$PWD/Tests/page-sample.json"
    for skip in 3 5 8 11 14 17 20 22; do shot "page-$skip-ar" "" -sfm-language ar -sfm-theme light -sfm-page asset -sfm-page-skip "$skip" -sfm-page-sample "$PWD/Tests/page-sample.json"; done
    shot page-live-en "" -sfm-language en -sfm-page asset
    shot analyst-ar "" -sfm-language ar -sfm-screen analyst
    shot analyst-fr-light "Lectures" -sfm-language fr -sfm-theme light -sfm-screen analyst ;;
  *) shot home-ar "" -sfm-language ar; shot home-en-light "SFM" -sfm-language en -sfm-theme light ;;
esac
xcrun simctl shutdown "$device"
exit "$failed"
