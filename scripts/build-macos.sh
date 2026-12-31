#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Kairo.app"
OUT_DIR="$ROOT_DIR/release"
STAGE="$ROOT_DIR/release/$APP_NAME"

echo "Building Kairo desktop binary for macOS..."
cd "$ROOT_DIR/desktop"
cargo build --release

rm -rf "$STAGE"
mkdir -p "$STAGE/Contents/MacOS" "$STAGE/Contents/Resources/pc-host" "$STAGE/Contents/Resources/assets" "$STAGE/Contents/Resources/runtime"

cp "$ROOT_DIR/desktop/target/release/Kairo" "$STAGE/Contents/MacOS/Kairo"
chmod +x "$STAGE/Contents/MacOS/Kairo"

cp "$ROOT_DIR/assets/kairo-logo.png" "$STAGE/Contents/Resources/assets/kairo-logo.png"
cp "$ROOT_DIR/pc-host/"*.mjs "$STAGE/Contents/Resources/pc-host/"
cp "$ROOT_DIR/pc-host/package.json" "$ROOT_DIR/pc-host/package-lock.json" "$STAGE/Contents/Resources/pc-host/"
cp -R "$ROOT_DIR/pc-host/node_modules" "$STAGE/Contents/Resources/pc-host/node_modules"
rm -f "$STAGE/Contents/Resources/pc-host/test_protocol.mjs"

NODE_PATH="$(command -v node || true)"
if [ -n "$NODE_PATH" ]; then
  cp "$NODE_PATH" "$STAGE/Contents/Resources/runtime/node"
  chmod +x "$STAGE/Contents/Resources/runtime/node"
fi

cat > "$STAGE/Contents/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Kairo</string>
  <key>CFBundleDisplayName</key><string>Kairo</string>
  <key>CFBundleIdentifier</key><string>app.kairo.desktop</string>
  <key>CFBundleVersion</key><string>1.2.0</string>
  <key>CFBundleShortVersionString</key><string>1.2.0</string>
  <key>CFBundleExecutable</key><string>Kairo</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

echo "Packaging Kairo-macOS.dmg..."
rm -f "$OUT_DIR/Kairo-macOS.dmg"
hdiutil create -volname "Kairo" -srcfolder "$STAGE" -ov -format UDZO "$OUT_DIR/Kairo-macOS.dmg"
echo "Done: $OUT_DIR/Kairo-macOS.dmg"
