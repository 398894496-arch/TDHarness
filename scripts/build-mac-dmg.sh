#!/usr/bin/env bash
# The Mac installer people expect (company-mac-dmg-v1): TDHarness.dmg, which opens as a window with
# TDHarness.app and the Applications folder side by side, to drag one onto the other.
# A .dmg can only be made on a Mac (hdiutil), and publishing runs on the Windows server, so this runs
# on any Mac from a published pack and the result goes into the server's download folder:
#
#   scripts/build-mac-dmg.sh <CompanyDesk-mac.zip> <out.dmg> [<out TDHarness-mac.zip>]
#
# The window (company-mac-dmg-layout-v1): a background with an arrow 「拖到这里安装」 from TDHarness to Applications and
# the icons where it points (desk/mac-app/dmg: background.tiff and the DS_Store Finder reads, made by
# scripts/make-dmg-background.py and scripts/make-dmg-layout.sh; the volume is always named TDHarness, which the
# background's alias names). Double-clicking TDHarness in the window works too: the app installs itself into
# Applications and ejects this disk image (company-mac-self-install-v1).
#
# With a third argument, the same signed app also goes out as TDHarness-mac.zip (company-mac-zip-signed-v1): the zip
# the Windows server builds at each publish cannot be signed there, so a quarantined copy of it is "已损坏" on macOS.
# Put this one in the server's download folder beside the dmg; publish-site-update.ps1 then keeps it.
#
# The app inside is the same as in TDHarness-mac.zip (site-cs.py mac-app-zip: desk/mac-app around
# the pack). It need not be rebuilt on every publish: an installed desk takes newer packs itself on
# its first start. Rebuild it when desk/mac-app changes. Prints MAC_DMG_OK=1.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
PACK="${1:?usage: build-mac-dmg.sh <CompanyDesk-mac.zip> <out.dmg> [<out TDHarness-mac.zip>]}"
OUT="${2:?usage: build-mac-dmg.sh <CompanyDesk-mac.zip> <out.dmg> [<out TDHarness-mac.zip>]}"
OUTZIP="${3:-}"
LAYOUT="$HERE/desk/mac-app/dmg"
[ -f "$LAYOUT/DS_Store" ] && [ -f "$LAYOUT/background.tiff" ] || { echo "MAC_DMG_FAIL no window layout in desk/mac-app/dmg" >&2; exit 1; }
command -v hdiutil >/dev/null || { echo "MAC_DMG_FAIL needs macOS (hdiutil)" >&2; exit 2; }
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
printf 'host: dmg.local\nshare: s\nlogin_port: 8443\ngateway_port: 8450\ncompany_path: c\n' > "$WORK/site.yml"
python3 "$HERE/server/site-cs.py" --site "$WORK/site.yml" mac-app-zip --src "$PACK" --file "$HERE/desk/mac-app" --out "$WORK/app.zip"
mkdir "$WORK/stage"
ditto -x -k "$WORK/app.zip" "$WORK/stage"
SRC="$WORK/stage/TDHarness"
[ -x "$SRC/TDHarness.app/Contents/MacOS/TDHarness" ] || { echo "MAC_DMG_FAIL app missing" >&2; exit 1; }
[ -f "$SRC/TDHarness.app/Contents/Resources/start.command" ] || { echo "MAC_DMG_FAIL pack missing" >&2; exit 1; }
# Packs published before site-cs.py marked new entries as Unix files carry scripts without their execute
# bit (a zip written on Windows says "MS-DOS"). The scripts at the top of the pack must run.
find "$SRC/TDHarness.app/Contents/Resources" -maxdepth 1 -type f \( -name '*.sh' -o -name '*.command' \) -exec chmod 755 {} +
# The pack went into Contents/Resources after the shell was built, so the shell's own (linker) signature no longer
# covers the bundle: macOS then calls a downloaded copy "已损坏，无法打开" and offers no way past it
# (BIGDAY, 2026-12-02). Sign the whole bundle ad hoc: Gatekeeper then says only "无法验证开发者", which
# 系统设置 → 隐私与安全性 → 仍要打开 gets past, as the download page says.
command -v codesign >/dev/null || { echo "MAC_DMG_FAIL needs codesign" >&2; exit 2; }
codesign --force --deep --sign - "$SRC/TDHarness.app"
codesign --verify --deep --strict "$SRC/TDHarness.app" || { echo "MAC_DMG_FAIL signature" >&2; exit 1; }
if [ -n "$OUTZIP" ]; then
  # The folder as the server's zip has it (TDHarness/: the app, a link 应用程序 and 安装说明.txt), the signature kept.
  rm -f "$OUTZIP"
  (cd "$WORK/stage" && ditto -c -k --keepParent TDHarness "$OUTZIP")
  mkdir "$WORK/zipcheck"
  ditto -x -k "$OUTZIP" "$WORK/zipcheck"
  codesign --verify --deep --strict "$WORK/zipcheck/TDHarness/TDHarness.app" || { echo "MAC_DMG_FAIL zip signature" >&2; exit 1; }
  echo "MAC_APP_ZIP=$OUTZIP $(du -h "$OUTZIP" | cut -f1)"
fi
# The window says what the note says; only the app and Applications in it.
rm -f "$SRC/安装说明.txt"
cp "$LAYOUT/DS_Store" "$SRC/.DS_Store"
cp "$LAYOUT/background.tiff" "$SRC/.background.tiff"
# In a disk image the Finder shows the link by its own name; "Applications" is what Mac users expect.
rm -f "$SRC/应用程序"
ln -s /Applications "$SRC/Applications"
rm -f "$OUT"
hdiutil create -volname "TDHarness" -srcfolder "$SRC" -fs HFS+ -format UDZO -imagekey zlib-level=9 -ov "$OUT" >/dev/null
hdiutil verify "$OUT" >/dev/null
echo "MAC_DMG=$OUT $(du -h "$OUT" | cut -f1)"
echo "MAC_DMG_OK=1"
