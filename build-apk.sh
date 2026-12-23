#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$ROOT_DIR/web"
ANDROID_DIR="$ROOT_DIR/android"
ASSETS_WWW="$ANDROID_DIR/app/src/main/assets/www"

echo "[1/3] Building Duo Breaker web bundle..."
(cd "$WEB_DIR" && npm run build)

echo "[2/3] Syncing web/dist -> android assets/www..."
rm -rf "$ASSETS_WWW"
mkdir -p "$ASSETS_WWW"
cp -R "$WEB_DIR/dist/." "$ASSETS_WWW/"

echo "[3/3] Compiling Android debug APK..."
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
(cd "$ANDROID_DIR" && gradle --no-daemon assembleDebug)

APK_PATH="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
echo "Done! APK built at: $APK_PATH"
ls -lh "$APK_PATH"
