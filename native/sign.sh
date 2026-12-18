#!/bin/bash
set -eu
keys=.lg-private/android
out=../LearningGoals-Android-11.apk
in=android/app/build/outputs/apk/release/app-release-unsigned.apk
zipalign -f -p 4 "$in" "$keys/aligned.apk"
apksigner sign --ks "$keys/planner.p12" --ks-key-alias planner --ks-pass "file:$keys/key.pass" --out "$out" "$keys/aligned.apk"
apksigner verify --verbose "$out"
zipalign -c 4 "$out"
aapt dump badging "$out" | grep -E "package:|sdkVersion:|targetSdkVersion:|application-label:|launchable-activity:"
unzip -p "$out" assets/public/index.html | cmp - mobile-dist/index.html
shasum -a 256 "$out"
