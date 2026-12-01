#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_JAR:?Set ANDROID_JAR to SDK platforms/android-35/android.jar}"
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to SDK build-tools/35.0.0}"
: "${SHOP_KEYSTORE:?Set SHOP_KEYSTORE to the release keystore path}"
: "${SHOP_SIGNING_ALIAS:?Set SHOP_SIGNING_ALIAS}"
: "${SHOP_SIGNING_PASSWORD:?Set SHOP_SIGNING_PASSWORD}"
tools="$ANDROID_BUILD_TOOLS"
version_code="${SHOP_VERSION_CODE:-1}"
version_name="${SHOP_VERSION_NAME:-1.0.0}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/assets/web"
npm run build
cp dist/{index.html,app.js,style.css,icon.svg} "$work/assets/web/"
"$tools/aapt2" compile --dir android/res -o "$work/resources.zip"
"$tools/aapt2" link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml \
  --version-code "$version_code" --version-name "$version_name" \
  -A "$work/assets" -o "$work/base.apk" "$work/resources.zip"
javac --release 11 -classpath "$ANDROID_JAR" -d "$work/classes" android/src/in/shopdesk/app/MainActivity.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --min-api 30 --lib "$ANDROID_JAR" --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q "$work/base.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$work/base.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$SHOP_KEYSTORE" --ks-key-alias "$SHOP_SIGNING_ALIAS" \
  --ks-pass env:SHOP_SIGNING_PASSWORD --out dist/shopdesk.apk "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs dist/shopdesk.apk
rm -f dist/shopdesk.apk.idsig
