#!/usr/bin/env bash
# company-mac-dmg-layout-v1: TDHarness.dmg 窗口的样子（desk/mac-app/dmg/DS_Store）：660×420 的窗口，只有图标视图，
# 背景是 desk/mac-app/dmg/background.tiff（scripts/make-dmg-background.py），TDHarness 在左、Applications 在右，
# 图标 112。Finder 把这些记在磁盘根目录的 .DS_Store 里；背景按「卷名 + 路径」找（卷名 TDHarness，
# /.background.tiff），所以 build-mac-dmg.sh 每次把这份 .DS_Store 和背景原样放进去就行（Chromium 的 dmg 也这样做），
# 打包时不用遥控 Finder，也不用装别的。改布局时在 Mac 上跑一次本脚本（要联网装 dmgbuild，只装在临时目录里），提交生成的 DS_Store。
#
#   scripts/make-dmg-layout.sh          写出 desk/mac-app/dmg/DS_Store，打印 DMG_LAYOUT_OK=1
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/desk/mac-app/dmg"
[ -f "$DIR/background.tiff" ] || { echo "DMG_LAYOUT_FAIL no background.tiff (scripts/make-dmg-background.py)" >&2; exit 1; }
T="$(mktemp -d)"
MNT=""
cleanup() { [ -n "$MNT" ] && hdiutil detach "$MNT" -quiet || true; rm -rf "$T"; }
trap cleanup EXIT
python3 -m venv "$T/venv" >/dev/null
"$T/venv/bin/pip" install -q "dmgbuild==1.6.7" >/dev/null 2>&1
# Only names matter here: the layout is keyed by the names in the window.
mkdir -p "$T/TDHarness.app/Contents"
cat > "$T/settings.py" <<EOF
volume_name = "TDHarness"
format = "UDRW"
filesystem = "HFS+"
files = ["$T/TDHarness.app"]
symlinks = {"Applications": "/Applications"}
background = "$DIR/background.tiff"
icon_size = 112
text_size = 13
window_rect = ((200, 160), (660, 420))
icon_locations = {"TDHarness.app": (170, 190), "Applications": (490, 190)}
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
include_icon_view_settings = True
arrange_by = None
EOF
"$T/venv/bin/dmgbuild" -s "$T/settings.py" "TDHarness" "$T/layout.dmg" >/dev/null
MNT="$T/mnt"
hdiutil attach -nobrowse -readonly -noverify -mountpoint "$MNT" "$T/layout.dmg" >/dev/null
[ -f "$MNT/.background.tiff" ] || { ls -la "$MNT" 2>&1; echo "DMG_LAYOUT_FAIL background not at /.background.tiff" >&2; exit 1; }
cp "$MNT/.DS_Store" "$DIR/DS_Store"
echo "DMG_LAYOUT=$DIR/DS_Store $(wc -c < "$DIR/DS_Store" | tr -d ' ') bytes"
echo "DMG_LAYOUT_OK=1"
