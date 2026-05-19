#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_SHELL_DIR="${ANDROID_SHELL_DIR:-$ROOT_DIR/android-shell}"

if [[ ! -x "$ANDROID_SHELL_DIR/gradlew" ]]; then
  echo "Missing Gradle wrapper: $ANDROID_SHELL_DIR/gradlew" >&2
  exit 1
fi

export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [[ -z "$ANDROID_SDK_ROOT" || ! -d "$ANDROID_SDK_ROOT" ]]; then
  echo "Set ANDROID_SDK_ROOT or ANDROID_HOME to a valid Android SDK directory." >&2
  exit 1
fi
export ANDROID_HOME="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"

chmod +x "$ANDROID_SHELL_DIR/gradlew"
cd "$ANDROID_SHELL_DIR"
./gradlew --no-daemon --console=plain "${@:-:app:assembleDebug}"
