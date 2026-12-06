#!/bin/bash
# Run from project root in WSL after vite build --outDir .tmp/mobile-web.
set -eu
sdk=/usr/lib/android-sdk/platforms/android-23/android.jar
out=$(mktemp -d)
mkdir "$out/classes"
javac --release 8 -classpath "$sdk" -d "$out/classes" android/MainActivity.java
java -cp "$HOME/chalk-dx.jar" com.android.dx.command.Main --dex --output="$out/classes.dex" "$out/classes"
aapt package -M android/AndroidManifest.xml -I "$sdk" -S android/res -A "${1:-.tmp/mobile-web}" -F "$out/base.apk"
zip -jq "$out/base.apk" "$out/classes.dex"
zipalign 4 "$out/base.apk" "$out/aligned.apk"
keys="$HOME/.local/share/chalkpost"
umask 077
mkdir -p "$keys"
if [ ! -f "$keys/mobile.p12" ]; then
    openssl rand -hex 32 > "$keys/pass"
    keytool -genkeypair -keystore "$keys/mobile.p12" -storepass:file "$keys/pass" \
        -alias mobile -keyalg RSA -keysize 3072 -validity 10000 -dname CN=ChalkPost
fi
apksigner sign --ks "$keys/mobile.p12" --ks-pass "file:$keys/pass" --out "$out/app.apk" "$out/aligned.apk"
apksigner verify --verbose "$out/app.apk"
zipalign -c 4 "$out/app.apk"
# WebView needs network state to report airplane mode before the first page loads.
if ! aapt dump permissions "$out/app.apk" | grep -Fq "name='android.permission.ACCESS_NETWORK_STATE'"; then
    echo "Missing ACCESS_NETWORK_STATE. Offline startup cannot detect airplane mode." >&2
    exit 1
fi
cp "$out/app.apk" ChalkPost.apk
