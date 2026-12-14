#!/bin/bash
# Build every installer and collect them in dist-out/.
set -e
cd "$(dirname "$0")/.."
VER=$(node -p "require('./package.json').version")
rm -rf dist dist-out && mkdir -p dist-out
./scripts/package-mac.sh
npx electron-builder --win portable zip --x64
npx electron-builder --linux AppImage --x64
cp "dist/AI Desktop Pet ${VER}.exe" dist-out/AI-Desktop-Pet-win-portable.exe
cp "dist/AI Desktop Pet-${VER}-win.zip" dist-out/AI-Desktop-Pet-win-x64.zip
cp "dist/AI Desktop Pet-${VER}.AppImage" dist-out/AI-Desktop-Pet-linux-x86_64.AppImage
cp README.md dist-out/README.md
# chat-friendly parts of the Apple Silicon zip (each < 90 MB); rejoin with: cat AI-Desktop-Pet-mac-arm64.zip.part-* > AI-Desktop-Pet-mac-arm64.zip
split -b 85M dist-out/AI-Desktop-Pet-mac-arm64.zip dist-out/AI-Desktop-Pet-mac-arm64.zip.part-
# source archive
rm -f dist-out/AI-Desktop-Pet-source.zip
python3 scripts/zip-source.py
(cd dist-out && sha256sum * > SHA256SUMS.txt)
ls -la dist-out
