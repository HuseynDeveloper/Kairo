#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/release"
APPDIR="$OUT_DIR/Kairo.AppDir"

echo "Building Kairo desktop binary for Linux..."
cd "$ROOT_DIR/desktop"
cargo build --release

rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/bin/pc-host" "$APPDIR/usr/bin/assets" "$APPDIR/usr/bin/runtime"

cp "$ROOT_DIR/desktop/target/release/Kairo" "$APPDIR/usr/bin/Kairo"
chmod +x "$APPDIR/usr/bin/Kairo"
cp "$ROOT_DIR/assets/kairo-logo.png" "$APPDIR/kairo.png"
cp "$ROOT_DIR/assets/kairo-logo.png" "$APPDIR/usr/bin/assets/kairo-logo.png"

cp "$ROOT_DIR/pc-host/"*.mjs "$APPDIR/usr/bin/pc-host/"
cp "$ROOT_DIR/pc-host/package.json" "$ROOT_DIR/pc-host/package-lock.json" "$APPDIR/usr/bin/pc-host/"
cp -R "$ROOT_DIR/pc-host/node_modules" "$APPDIR/usr/bin/pc-host/node_modules"
rm -f "$APPDIR/usr/bin/pc-host/test_protocol.mjs"

NODE_PATH="$(command -v node || true)"
if [ -n "$NODE_PATH" ]; then
  cp "$NODE_PATH" "$APPDIR/usr/bin/runtime/node"
  chmod +x "$APPDIR/usr/bin/runtime/node"
fi

cat > "$APPDIR/AppRun" << 'EOF'
#!/usr/bin/env bash
HERE="$(dirname "$(readlink -f "${0}")")"
exec "$HERE/usr/bin/Kairo" "$@"
EOF
chmod +x "$APPDIR/AppRun"

cat > "$APPDIR/kairo.desktop" << 'EOF'
[Desktop Entry]
Type=Application
Name=Kairo
Exec=Kairo
Icon=kairo
Categories=Utility;Network;
EOF

if command -v appimagetool >/dev/null 2>&1; then
  rm -f "$OUT_DIR/Kairo-Linux-x64.AppImage"
  ARCH=x86_64 appimagetool "$APPDIR" "$OUT_DIR/Kairo-Linux-x64.AppImage"
  echo "Done: $OUT_DIR/Kairo-Linux-x64.AppImage"
else
  tar -czf "$OUT_DIR/Kairo-Linux-x64.tar.gz" -C "$OUT_DIR" Kairo.AppDir
  echo "appimagetool not found; packaged portable archive: $OUT_DIR/Kairo-Linux-x64.tar.gz"
fi
