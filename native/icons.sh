#!/bin/bash
set -eu
resize(){ sips -z "$1" "$1" public/icon-512.png --out "$2" >/dev/null; }
resize 1024 ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
for file in ios/App/App/Assets.xcassets/Splash.imageset/*.png android/app/src/main/res/drawable*/splash.png;do cp public/icon-512.png "$file";done
for spec in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
 folder=android/app/src/main/res/mipmap-${spec%:*}
 for icon in ic_launcher ic_launcher_round ic_launcher_foreground;do resize "${spec#*:}" "$folder/$icon.png";done
done
