#!/bin/bash
# Build all phone targets for an unsigned device check, or inspect a signed app.
# All generated data stays in a temporary directory. Nothing is uploaded.
set -euo pipefail
cd "$(dirname "$0")/.."

inspect() {
  local app="$1" plist="$1/Info.plist" url key
  [[ -f "$plist" ]] || { echo "Missing app Info.plist" >&2; return 1; }
  [[ -n "$(plutil -extract NSFaceIDUsageDescription raw "$plist")" ]] || return 1
  # iOS closes an app that listens without these two sentences.
  [[ -n "$(plutil -extract NSMicrophoneUsageDescription raw "$plist")" && -n "$(plutil -extract NSSpeechRecognitionUsageDescription raw "$plist")" ]] || return 1
  [[ -n "$(plutil -extract NSCameraUsageDescription raw "$plist")" ]] || return 1
  # Only the investor app reads aloud with the screen locked.
  if [[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == *.investor ]]; then
    [[ "$(plutil -extract UIBackgroundModes.0 raw "$plist")" == audio ]] || { echo "Missing background audio" >&2; return 1; }
  fi
  compgen -G "$app/PlugIns/*.appex" >/dev/null || { echo "Missing widget" >&2; return 1; }
  [[ "$(plutil -extract SFM_API_BASE_URL raw "$plist")" == "https://www.the-sfm.com" ]] || return 1
  # App Store Connect rejects or holds an upload that lacks any of these.
  [[ -f "$app/PrivacyInfo.xcprivacy" ]] || { echo "Missing privacy manifest" >&2; return 1; }
  [[ "$(plutil -extract ITSAppUsesNonExemptEncryption raw "$plist")" == false ]] || { echo "Missing encryption answer" >&2; return 1; }
  [[ -n "$(plutil -extract CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName raw "$plist")" ]] || { echo "Missing app icon" >&2; return 1; }
  if [[ "$2" != unsigned ]]; then
    url="$(plutil -extract SFM_SUPABASE_URL raw "$plist")"
    key="$(plutil -extract SFM_SUPABASE_ANON_KEY raw "$plist")"
    [[ "$url" == https://?* && "$url" != *'$('* && "$key" != *'$('* && -n "$key" && "$key" != sb_secret_* ]] ||
      { echo "Missing or invalid public Supabase configuration" >&2; return 1; }
  fi
  if [[ "$2" == signed ]]; then
    codesign --verify --strict "$app"
    codesign -dvv "$app" 2>&1 | grep -E '^TeamIdentifier=[A-Z0-9]{10}$' >/dev/null
  fi
}

if [[ "${1:-}" == --signed ]]; then
  inspect "${2:?Provide an absolute path to a signed .app}" signed
  echo "Signed application checks passed"
  exit 0
fi

# An archive that the export step signs: everything but the signature.
if [[ "${1:-}" == --configured ]]; then
  inspect "${2:?Provide an absolute path to an .app}" configured
  echo "Release configuration checks passed"
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
swiftc TheSFM/Core/Auth/ProtectionState.swift TheSFM/Core/Formatting/MoneyFormatter.swift \
  TheSFM/Core/Pages/SFMPage.swift TheSFM/Core/Pages/SFMReceipt.swift Tests/NativePolicyTests.swift -o "$work/native-policy-tests"
"$work/native-policy-tests" Tests/page-sample.json
schemes=(TheSFM TheSFMInvestor TheSFMBusiness)
if [[ $# -gt 0 ]]; then schemes=("$@"); fi
for scheme in "${schemes[@]}"; do
  xcodebuild -project TheSFM.xcodeproj -scheme "$scheme" -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$work/$scheme" CODE_SIGNING_ALLOWED=NO build
  apps=("$work/$scheme"/Build/Products/Release-iphoneos/*.app)
  [[ ${#apps[@]} -eq 1 ]]
  inspect "${apps[0]}" unsigned
done
