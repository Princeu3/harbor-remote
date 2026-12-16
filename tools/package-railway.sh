#!/bin/bash
# Build outside the checkout so the upload contains no personal files or Git history.
set -euo pipefail
if [[ $# -ne 1 || -e "$1" ]]; then
  echo "Pass a new directory path for the Railway upload." >&2
  exit 2
fi
umask 077
mkdir -p "$1"
out="$(cd "$1" && pwd)"
cd "$(dirname "$0")/.."
mkdir "$out/Web"
cp Web/{app.js,index.html,style.css,harbor.svg} "$out/Web/"
cp Railway/Dockerfile "$out/"
cd Railway
go mod verify
go test ./...
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -buildvcs=false -trimpath -ldflags='-s -w' -o "$out/harbor" .
chmod 755 "$out/harbor"
echo "Ready to deploy from $out"
