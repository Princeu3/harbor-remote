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
# Check the built result so an unintended signing configuration cannot
# silently turn the TestFlight archive into an iPhone-only distribution.
python3 - "$app/Info.plist" <<'CHECK'
import plistlib, sys
with open(sys.argv[1], 'rb') as f:
    info = plistlib.load(f)
if not {1, 2}.issubset(info.get('UIDeviceFamily', [])):
    sys.exit('Harbor must support both iPhone and iPad')
required = {'UIInterfaceOrientation' + x for x in ('Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight')}
if not required.issubset(info.get('UISupportedInterfaceOrientations~ipad', info.get('UISupportedInterfaceOrientations', []))):
    sys.exit('The iPad release needs all four orientations')
print('Universal iPhone and iPad archive with all iPad orientations verified.')
CHECK
test -f "$app/Assets.car"
for file in app.js index.html style.css harbor.svg; do cmp "$app/Web/$file" "Web/$file"; done
echo 'Unsigned iOS archive and packaged viewer passed.'
