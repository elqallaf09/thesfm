#!/bin/bash
# Archive the phone apps on a Mac and upload them to TestFlight.
# Signing uses the Apple account added in Xcode (Settings > Accounts), so no
# certificate, password or API key is read or stored here.
#
# SFM_SUPABASE_URL=… SFM_SUPABASE_ANON_KEY=… bash ios-native/scripts/testflight.sh [scheme…]
# Schemes default to TheSFM TheSFMInvestor TheSFMBusiness. Set SFM_TEAM_ID when
# the Xcode account belongs to more than one paid team.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "$1" >&2; exit 1; }
[[ "$(uname)" == Darwin ]] || fail "Run this on a Mac."
xcodebuild -version >/dev/null 2>&1 || fail "Install Xcode and open it once, then run: sudo xcode-select -s /Applications/Xcode.app"
[[ "$(xcrun --sdk iphoneos --show-sdk-version | cut -d. -f1)" -ge 26 ]] || fail "Update Xcode: App Store Connect needs the iOS 26 SDK or later."
[[ "${SFM_SUPABASE_URL:-}" == https://?* && -n "${SFM_SUPABASE_ANON_KEY:-}" ]] || fail "Set SFM_SUPABASE_URL and the public SFM_SUPABASE_ANON_KEY."
[[ "$SFM_SUPABASE_ANON_KEY" != sb_secret_* ]] || fail "That is a secret key. Use the public one."

team="${SFM_TEAM_ID:-}"
if [[ -z "$team" ]]; then
  teams="$( { defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier; defaults read com.apple.dt.Xcode IDEProvisioningTeams; true; } 2>/dev/null |
    sed -nE 's/^ *teamID = "?([A-Z0-9]{10})"?;/\1/p' | sort -u)"
  [[ "$(grep -c . <<<"$teams")" == 1 ]] || fail "Could not pick a team. Found: ${teams:-none}. Add your Apple account in Xcode > Settings > Accounts, then run again with SFM_TEAM_ID=your team ID."
  team="$teams"
fi
[[ "$team" =~ ^[A-Z0-9]{10}$ ]] || fail "SFM_TEAM_ID must have 10 letters and digits."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
build="$(date -u +%Y%m%d%H%M)"
cat > "$work/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$team</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
  <key>uploadSymbols</key><true/>
</dict></plist>
PLIST

schemes=(TheSFM TheSFMInvestor TheSFMBusiness)
if [[ $# -gt 0 ]]; then schemes=("$@"); fi
for scheme in "${schemes[@]}"; do
  echo "== $scheme: building version for the App Store (build $build)"
  xcodebuild -quiet -project TheSFM.xcodeproj -scheme "$scheme" -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$work/$scheme.xcarchive" -derivedDataPath "$work/$scheme" \
    -allowProvisioningUpdates DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build" \
    SFM_SUPABASE_URL="$SFM_SUPABASE_URL" SFM_SUPABASE_ANON_KEY="$SFM_SUPABASE_ANON_KEY" archive
  apps=("$work/$scheme.xcarchive/Products/Applications"/*.app)
  bash scripts/check-release.sh --signed "${apps[0]}"
  echo "== $scheme: uploading to App Store Connect"
  xcodebuild -exportArchive -archivePath "$work/$scheme.xcarchive" -exportOptionsPlist "$work/export.plist" \
    -exportPath "$work/$scheme-export" -allowProvisioningUpdates
  echo "== $scheme: uploaded"
done
echo "Done. Apple usually needs a few minutes to process a build before it appears in TestFlight."
