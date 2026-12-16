#!/bin/bash
# Write only the local overrides that Xcode reads. No credentials or API calls.
set -eu
cd "$(dirname "$0")/../iOS"
if [[ $# -lt 2 || $# -gt 3 || ! "$1" =~ ^[A-Z0-9]{10}$ || ! "$2" =~ ^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$ || "$2" == org.example.* || ! "${3:-4}" =~ ^[1-9][0-9]*$ ]]; then
  echo 'Usage: ./tools/configure-signing.sh TEAM_ID UNIQUE_BUNDLE_ID [BUILD_NUMBER]' >&2
  exit 2
fi
umask 077
printf 'DEVELOPMENT_TEAM = %s\nHARBOR_BUNDLE_ID = %s\nCURRENT_PROJECT_VERSION = %s\n' "$1" "$2" "${3:-4}" > Local.xcconfig
echo "Updated iOS/Local.xcconfig. Open iOS/Harbor.xcodeproj and check Signing & Capabilities."
