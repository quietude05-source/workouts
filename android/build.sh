#!/usr/bin/env bash
# Builds the installable Android file from the web app: android/build.sh <output.apk>
#
# Needs (Ubuntu): apt install aapt apksigner zipalign dalvik-exchange openjdk-21-jdk-headless
#   ANDROID_JAR    an Android 14 android.jar, or org.robolectric:android-all:14-robolectric-10818077 from Maven Central
#   CHAZE_KEYSTORE the app's signing key. Phones only accept an update signed with the same key. Never commit it.
#   CHAZE_KEYPASS  its password
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
out="$(realpath -m "$1")"
: "${ANDROID_JAR:?}" "${CHAZE_KEYSTORE:?}" "${CHAZE_KEYPASS:?}"
# Raise both for every new APK that is handed out.
VERSION_CODE=1
VERSION_NAME=1.0

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/assets/web" "$work/classes"

# the packed copy of the web app
cp "$here/bridge.js" "$work/assets/"
(cd "$root" && cp -r --parents index.html manifest.webmanifest css js cards icons/*.png icons/*.svg icons/favicon.ico "$work/assets/web/")

aapt package -f -M "$here/AndroidManifest.xml" -S "$here/res" -A "$work/assets" -I "$ANDROID_JAR" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -F "$work/app.apk"
javac -nowarn --release 8 -Xlint:-options -cp "$ANDROID_JAR" -d "$work/classes" "$here"/src/app/chaze/journal/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$work/classes.dex" "$work/classes"
(cd "$work" && aapt add app.apk classes.dex >/dev/null)
zipalign -f 4 "$work/app.apk" "$work/aligned.apk"
apksigner sign --ks "$CHAZE_KEYSTORE" --ks-pass env:CHAZE_KEYPASS --min-sdk-version 24 --out "$out" "$work/aligned.apk"
rm -f "$out.idsig"
echo "built $out"
