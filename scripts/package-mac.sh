#!/bin/bash
# Build macOS .app (arm64 + x64) on Linux, ad-hoc sign with rcodesign, zip with symlinks preserved.
set -e
cd "$(dirname "$0")/.."
npx electron-builder --mac zip --arm64 --x64
mkdir -p dist-out
for pair in "mac-arm64:arm64" "mac:x64"; do
  d=${pair%%:*}; arch=${pair##*:}
  if command -v rcodesign >/dev/null; then rcodesign sign "dist/$d/AI Desktop Pet.app" >/dev/null; fi
  rm -f "dist-out/AI-Desktop-Pet-mac-$arch.zip"
  python3 scripts/zipdir.py "dist/$d/AI Desktop Pet.app" "dist-out/AI-Desktop-Pet-mac-$arch.zip"
done
