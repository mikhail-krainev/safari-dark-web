#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
src="$PWD"
mkdir -p "${1:-$src}"
out="$(cd "${1:-$src}" && pwd -P)"
stage="$(mktemp -d "$out/.sdw-build.XXXXXXXX")"
# Remove only this invocation's private scratch directory. Existing builds
# are moved to .previous below, and never used as release inputs.
trap 'rmdir "$stage" 2>/dev/null || true' EXIT
app="$stage/Safari Dark Web.app"
ext="$app/Contents/PlugIns/Safari Dark Web.appex"
resources="$ext/Contents/Resources"
mkdir -p "$resources" "$ext/Contents/MacOS" "$app/Contents/"{MacOS,Resources}
files=(manifest.json theme.js theme.css popup.html popup.css popup.js compass.svg icon{48,128,512}.png moon{16,32}.png)
(cd Extension && /usr/bin/zip -q "$stage/Safari-Dark-Web.zip" "${files[@]}")
/usr/bin/zip -q -j "$stage/Safari-Dark-Web.zip" LICENSE
/usr/bin/unzip -oq "$stage/Safari-Dark-Web.zip" -d "$resources"
cp Native/SafariDarkWeb.icns "$app/Contents/Resources/"
python3 - "$app" "$ext" <<'PY'
import json, plistlib, sys
with open('Extension/manifest.json') as manifest:
    version = json.load(manifest)['version']
for path, kind in zip(sys.argv[1:], ['APPL', 'XPC!']):
    info = dict(CFBundleName='Safari Dark Web', CFBundleExecutable='Safari Dark Web',
                CFBundlePackageType=kind, CFBundleVersion='5', CFBundleShortVersionString=version,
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
ditto -c -k --norsrc --keepParent "$app" "$stage/Safari-Dark-Web-macOS.zip"
# Replace only the three documented outputs, after successful verification.
# Keep any previous output (including locally modified bundles) intact.
files=("Safari Dark Web.app" Safari-Dark-Web.zip Safari-Dark-Web-macOS.zip)
backup=
for name in "${files[@]}"; do
    if [[ -e "$out/$name" || -L "$out/$name" ]]; then
        if [[ -z "$backup" ]]; then
            mkdir -p "$out/.previous"
            backup="$(mktemp -d "$out/.previous/build.XXXXXXXX")"
        fi
        mv "$out/$name" "$backup/$name"
    fi
    mv "$stage/$name" "$out/$name"
done
printf 'Built %s\n' "$out/Safari-Dark-Web.zip" "$out/Safari-Dark-Web-macOS.zip"
if [[ -n "$backup" ]]; then printf 'Previous outputs: %s\n' "$backup"; fi
