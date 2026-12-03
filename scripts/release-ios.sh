#!/usr/bin/env bash
# Build a Release (JS embedded, no Metro needed) and install it on the iPhone over USB/Wi-Fi.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

# Always Landon's iPhone, so expo never shows its device picker (which also fails
# when there is no terminal to answer it). Override with LIFTER_DEVICE="<name or UDID>".
DEVICE="${LIFTER_DEVICE:-Landons phone}"

echo ""
echo "Building Release iOS (OTA channel: preview)..."
echo "Target: $DEVICE (USB or paired Wi-Fi)."
echo ""
echo "Unlock your iPhone and keep the screen on before the install step finishes."
echo "(If the phone is locked, Expo will prompt to unlock — press Enter after unlocking.)"
echo ""

bash "$SCRIPT_DIR/patch-prompts-confirm.sh"

npx expo run:ios --device "$DEVICE" --configuration Release

echo ""
echo "Installed. JS-only changes next time: npm run update:ota -- \"what changed\""
