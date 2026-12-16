#!/bin/bash
# An unsigned release build checks packaging without accessing an Apple account.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d -t harbor-check)"
trap 'rm -rf -- "$tmp"' EXIT
xcodebuild -quiet -project iOS/Harbor.xcodeproj -scheme Harbor -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$tmp/Harbor.xcarchive" \
  -derivedDataPath "$tmp/DerivedData" CODE_SIGNING_ALLOWED=NO archive
app="$tmp/Harbor.xcarchive/Products/Applications/Harbor.app"
plutil -lint "$app/Info.plist" "$app/PrivacyInfo.xcprivacy"
test -f "$app/Assets.car"
for file in app.js index.html style.css harbor.svg; do cmp "$app/Web/$file" "Web/$file"; done
echo 'Unsigned iOS archive and packaged viewer passed.'
