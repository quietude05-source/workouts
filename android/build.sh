#!/usr/bin/env bash
# Builds the installable Android file from the web app: android/build.sh <output.apk>
#
# Needs Java 17 or newer, curl and unzip. Google's build tools are downloaded once, to $CHAZE_TOOLS.
#   CHAZE_KEYSTORE the app's signing key. Phones only accept an update signed with the same key. Never commit it.
#   CHAZE_KEYPASS  its password
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
out="$(realpath -m "$1")"
: "${CHAZE_KEYSTORE:?}" "${CHAZE_KEYPASS:?}"
# Raise both for every new APK that is handed out.
VERSION_CODE=1
VERSION_NAME=1.0

tools="${CHAZE_TOOLS:-$HOME/.cache/chaze-android}"
mkdir -p "$tools"
fetch() { # <sha1> <file> <url>
  [ -f "$tools/$2" ] || { curl -fsSL -o "$tools/$2.part" "$3"; mv "$tools/$2.part" "$tools/$2"; }
  echo "$1  $tools/$2" | sha1sum -c --quiet
}
google=https://dl.google.com/android/repository
maven=https://dl.google.com/dl/android/maven2/androidx
fetch d6d58e0c6925a9e4d9a541e84cd1f405c2f9d2a9 build-tools.zip "$google/build-tools_r34-linux.zip"
fetch 1f2e9478d6a7601425ceaa553311dc43191f103d platform.zip "$google/platform-34-ext7_r03.zip"
fetch 952ea5c16ab05a40f3b95c68e38c56cdc1ef2e97 webkit.aar "$maven/webkit/webkit/1.12.1/webkit-1.12.1.aar"
fetch 57136ff68ee784c6e19db34ed4a175338fadfde1 annotation.jar "$maven/annotation/annotation/1.2.0/annotation-1.2.0.jar"
[ -d "$tools/android-14" ] || unzip -q "$tools/build-tools.zip" -d "$tools"
[ -d "$tools/android-34" ] || unzip -q "$tools/platform.zip" -d "$tools"
[ -f "$tools/webkit.jar" ] || unzip -p "$tools/webkit.aar" classes.jar > "$tools/webkit.jar"
bin="$tools/android-14"
android="$tools/android-34/android.jar"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/assets/web" "$work/classes" "$work/dex"

# the packed copy of the web app
cp "$here/bridge.js" "$work/assets/"
(cd "$root" && cp -r --parents index.html manifest.webmanifest css js cards icons/*.png icons/*.svg icons/favicon.ico "$work/assets/web/")

"$bin/aapt2" compile --dir "$here/res" -o "$work/res.zip"
mkdir "$work/gen"
"$bin/aapt2" link -o "$work/app.apk" --java "$work/gen" -I "$android" --manifest "$here/AndroidManifest.xml" -A "$work/assets" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" "$work/res.zip"
# -parameters: without the names, this d8 stops on classes compiled by Java 21
javac -nowarn -parameters --release 8 -Xlint:-options -Xlint:-deprecation -cp "$android:$tools/webkit.jar:$tools/annotation.jar" \
  -d "$work/classes" "$here"/src/app/chaze/journal/*.java "$work/gen/app/chaze/journal/R.java"
"$bin/d8" --release --min-api 24 --lib "$android" --classpath "$tools/annotation.jar" --output "$work/dex" \
  $(find "$work/classes" -name '*.class') "$tools/webkit.jar"
(cd "$work/dex" && zip -q "$work/app.apk" classes.dex)
"$bin/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
"$bin/apksigner" sign --ks "$CHAZE_KEYSTORE" --ks-pass env:CHAZE_KEYPASS --out "$out" "$work/aligned.apk"
rm -f "$out.idsig"
echo "built $out"
