#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="Safari Dark Web.app"
ext="$app/Contents/PlugIns/Safari Dark Web.appex"
resources="$ext/Contents/Resources"
mkdir -p "$resources" "$ext/Contents/MacOS" "$app/Contents/"{MacOS,Resources}
files=(manifest.json theme.js theme.css popup.html popup.css popup.js compass.svg icon{48,128,512}.png moon{16,32}.png)
(cd Extension && /usr/bin/zip -q -FS ../Safari-Dark-Web.zip "${files[@]}")
zip -q -j Safari-Dark-Web.zip LICENSE
unzip -oq Safari-Dark-Web.zip -d "$resources"
cp Native/SafariDarkWeb.icns "$app/Contents/Resources/"
python3 - "$app" "$ext" <<'PY'
import plistlib, sys
for path, kind in zip(sys.argv[1:], ['APPL', 'XPC!']):
    info = dict(CFBundleName='Safari Dark Web', CFBundleExecutable='Safari Dark Web',
                CFBundlePackageType=kind, CFBundleVersion='4', CFBundleShortVersionString='1.0.3',
                CFBundleIdentifier='io.github.mikhail-krainev.SafariDarkWeb', LSMinimumSystemVersion='14.0',
                CFBundleInfoDictionaryVersion='6.0', CFBundleDevelopmentRegion='en')
    if kind == 'APPL':
        info['CFBundleIconFile'] = 'SafariDarkWeb'
    else:
        info['CFBundleIdentifier'] += '.Extension'
        info['NSExtension'] = dict(NSExtensionPointIdentifier='com.apple.Safari.web-extension',
                                   NSExtensionPrincipalClass='SafariDarkWebHandler')
    with open(path + '/Contents/Info.plist', 'wb') as out:
        plistlib.dump(info, out)
PY
flags=(-arch x86_64 -arch arm64 -mmacosx-version-min=14.0 -fobjc-arc -Os -Wall -Wextra)
clang "${flags[@]}" Native/main.m -framework Cocoa -framework SafariServices -o "$app/Contents/MacOS/Safari Dark Web"
clang "${flags[@]}" -fapplication-extension -e _NSExtensionMain Native/Handler.m -framework Foundation -o "$ext/Contents/MacOS/Safari Dark Web"
for bundle in "$ext" "$app"; do
    codesign --force --sign "${SIGN_IDENTITY:--}" --entitlements Native/sandbox.plist "$bundle"
done
codesign --verify --deep --strict "$app"
ditto -c -k --norsrc --keepParent "$app" Safari-Dark-Web-macOS.zip
