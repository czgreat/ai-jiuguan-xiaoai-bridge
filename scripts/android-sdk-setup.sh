#!/usr/bin/env bash
set -euo pipefail

ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [[ -z "$ANDROID_SDK_ROOT" || ! -d "$ANDROID_SDK_ROOT" ]]; then
  echo "Set ANDROID_SDK_ROOT or ANDROID_HOME before running this script." >&2
  exit 1
fi

SDKMANAGER_BIN="${ANDROID_SDK_ROOT}/cmdline-tools/latest/bin/sdkmanager"
if [[ ! -x "$SDKMANAGER_BIN" ]]; then
  echo "sdkmanager not found at $SDKMANAGER_BIN" >&2
  exit 1
fi

COMPILE_SDK="${ANDROID_COMPILE_SDK:-36}"
BUILD_TOOLS="${ANDROID_BUILD_TOOLS:-36.0.0}"

yes | "$SDKMANAGER_BIN" --sdk_root="$ANDROID_SDK_ROOT" --licenses >/dev/null || true
"$SDKMANAGER_BIN" --sdk_root="$ANDROID_SDK_ROOT"   "platform-tools"   "platforms;android-$COMPILE_SDK"   "build-tools;$BUILD_TOOLS"
