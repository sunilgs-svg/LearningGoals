#!/bin/bash
set -eu
app="${1:-../LearningGoals.app}"
mkdir -p "$app/Contents/"{MacOS,Resources}
tmp=$(mktemp -d)
mkdir "$tmp/AppIcon.iconset"
for n in 16 32 128 256 512;do
 sips -z $n $n public/icon-512.png --out "$tmp/AppIcon.iconset/icon_${n}x${n}.png" >/dev/null
 sips -z $((2*n)) $((2*n)) public/icon-512.png --out "$tmp/AppIcon.iconset/icon_${n}x${n}@2x.png" >/dev/null
done
node -e 'const fs=require("fs"),p=fs.readFileSync("public/icon-512.png"),h=Buffer.from("icns....ic09....");h.writeUInt32BE(16+p.length,4);h.writeUInt32BE(8+p.length,12);fs.writeFileSync(process.argv[1],Buffer.concat([h,p]))' "$app/Contents/Resources/AppIcon.icns"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>LearningGoals</string>
<key>CFBundleIdentifier</key><string>app.learninggoals.planner.mac</string>
<key>CFBundleName</key><string>LearningGoals</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleShortVersionString</key><string>1.1</string>
<key>CFBundleVersion</key><string>11</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
mkdir -p "$app/Contents/Resources/planner"; cp -R mobile-dist/. "$app/Contents/Resources/planner"
cat native/site.generated.swift native/AppleSync.swift native/Mac.swift > "$tmp/main.swift"
swiftc -module-cache-path "${LG_SWIFT_CACHE:-$tmp/cache}" "$tmp/main.swift" -o "$app/Contents/MacOS/LearningGoals"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
