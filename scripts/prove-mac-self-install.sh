#!/usr/bin/env bash
# company-mac-self-install-v1 / company-mac-dmg-layout-v1 / company-mac-zip-signed-v1：本机证明（Mac 上跑，会在屏幕上开关几次
# TDHarness 的窗口，一两分钟）。
#
# 用一个小的假包（只有 start.command、等候页、公司根证书；start.command 只记下自己从哪里被打开）走 build-mac-dmg.sh，
# 出 dmg 和在 Mac 上签好名的 zip，然后：
#   1. dmg：窗口布局和背景是仓库里那两份；只有 TDHarness 和 Applications；app 的签名完整。
#   2. zip：解开后签名完整（服务器在 Windows 上拼的那种 zip 签名对不上，正是「已损坏」的原因）；site-cs.py 认得出它，
#      发版时保留它。
#   3. 真的打开（像在 dmg 窗口里双击）：装进「应用程序」（这里是 TDH_INSTALL_DIR 指的临时文件夹，真的「应用程序」不碰），
#      隔离标记去掉，从那里打开，dmg 被推出；再从 dmg 开一次：装着的那份留着直接打开；装着的那份还带着隔离标记（以前
#      打不开的）：换成新的，旧的进废纸篓；同名的是别家公司的：不动它，装成「TDHarness 2」；从「下载」里打开：也装进去。
# 真正的家目录：外壳启动时会写 ~/.dsh-company-rc8/desk-boot.status，跑完放回原样；登录状态（remember.token 等）不碰。
# 打印 MAC_SELF_INSTALL_OK=1。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if pgrep -f '\.app/Contents/MacOS/TDHarness$' >/dev/null; then echo "MAC_SELF_INSTALL_SKIP=a-TDHarness-is-running (quit it first: the test app would share its sign-in state)"; exit 0; fi
T="$(cd "$(mktemp -d)" && pwd -P)"
REAL_RC="$HOME/.dsh-company-rc8"
BOOT_BAK=""
[ -f "$REAL_RC/desk-boot.status" ] && BOOT_BAK="$(cat "$REAL_RC/desk-boot.status")"
state() { (ls -lT "$REAL_RC" 2>/dev/null | grep -v -E ' (desk-boot\.status|desk-home)$'; ls /Applications) | md5; }
BEFORE="$(state)"
kill_apps() {
  pkill -9 -f "$T/.*\.app/Contents/MacOS/TDHarness$" 2>/dev/null || true
  pkill -9 -f "^/Volumes/TDHarness[^/]*/TDHarness\.app/Contents/MacOS/TDHarness$" 2>/dev/null || true
}
cleanup() {
  kill_apps
  # Every disk image of this run still attached (mount_dmg runs in a subshell, so look them up by file).
  hdiutil info | awk -F'\t' -v t="$T/" '/^image-path/{p=substr($0, index($0, ":") + 2)} /\/Volumes\//{if (index(p, t) == 1) print $NF}' |
    while read -r m; do hdiutil detach "$m" -force -quiet 2>/dev/null || true; done
  if [ -n "$BOOT_BAK" ]; then printf '%s\n' "$BOOT_BAK" > "$REAL_RC/desk-boot.status"; fi
  # What the replace step sent to the Trash (marked by this run).
  for f in "$HOME/.Trash"/TDHarness* "$T/home/.Trash"/TDHarness*; do [ -e "$f/Contents/Resources/.prove-$$" ] && rm -rf "$f"; done
  rm -rf "$T"
}
trap cleanup EXIT
fail() { echo "MAC_SELF_INSTALL_FAIL=$1"; exit 1; }
say() { echo "ok $1"; }
APPS="$T/Apps"
LOG="$T/started.log"
mkdir -p "$APPS" "$T/home/Downloads"
: > "$LOG"

# A stub pack: the shell's waiting page, a company root, and a start.command that only says where it was opened from.
mkdir -p "$T/p/CompanyDesk"
cp "$ROOT/desk/pack/common/login.html" "$T/p/CompanyDesk/login.html"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=prove-company" -keyout "$T/ca.key" -out "$T/p/CompanyDesk/company-ca.crt" >/dev/null 2>&1
cat > "$T/p/CompanyDesk/start.command" <<EOF
#!/bin/bash
echo "\$(cd "\$(dirname "\$0")" && pwd)" >> "$LOG"
EOF
chmod 755 "$T/p/CompanyDesk/start.command"
(cd "$T/p" && zip -qry "$T/pack.zip" CompanyDesk)

bash "$ROOT/scripts/build-mac-dmg.sh" "$T/pack.zip" "$T/TDHarness.dmg" "$T/TDHarness-mac.zip" | grep -q MAC_DMG_OK=1 || fail build

# 1. The disk image.
mount_dmg() {
  local m
  m="$(hdiutil attach -noverify -nobrowse "$T/TDHarness.dmg" | awk -F'\t' '/\/Volumes\//{print $NF}' | tail -1)"
  [ -d "$m/TDHarness.app" ] || fail "mount:$m"
  echo "$m"
}
M="$(mount_dmg)"
[ "$(ls -A "$M" | sort | tr '\n' ' ')" = ".DS_Store .background.tiff Applications TDHarness.app " ] || fail "dmg-items:$(ls -A "$M" | tr '\n' ' ')"
[ "$(readlink "$M/Applications")" = /Applications ] || fail "applications-link"
cmp -s "$M/.DS_Store" "$ROOT/desk/mac-app/dmg/DS_Store" || fail "layout"
cmp -s "$M/.background.tiff" "$ROOT/desk/mac-app/dmg/background.tiff" || fail "background"
codesign --verify --deep --strict "$M/TDHarness.app" || fail "dmg-app-signature"
# build-mac-dmg.sh signs the bundle again, so the bytes differ from desk/mac-app/TDHarness: look for this shell's code.
LC_ALL=C grep -q SecTranslocateCreateOriginalPathForURL "$M/TDHarness.app/Contents/MacOS/TDHarness" || fail "dmg-not-this-shell"
hdiutil detach "$M" -quiet
say "dmg: the window's layout and background, TDHarness and Applications only, the app signed whole"

# 2. The zips: the one signed here, and the one the server builds on Windows.
mkdir -p "$T/z1" "$T/z2"
ditto -x -k "$T/TDHarness-mac.zip" "$T/z1"
codesign --verify --deep --strict "$T/z1/TDHarness/TDHarness.app" || fail "zip-signature"
[ -f "$T/z1/TDHarness/安装说明.txt" ] && [ -L "$T/z1/TDHarness/应用程序" ] || fail "zip-folder"
printf 'host: prove.local\nshare: s\nlogin_port: 8443\ngateway_port: 8450\ncompany_path: c\n' > "$T/site.yml"
CS() { python3 "$ROOT/server/site-cs.py" --site "$T/site.yml" "$@"; }
CS mac-app-zip --src "$T/pack.zip" --file "$ROOT/desk/mac-app" --out "$T/server-app.zip" >/dev/null
ditto -x -k "$T/server-app.zip" "$T/z2"
if codesign --verify --deep --strict "$T/z2/TDHarness/TDHarness.app" 2>/dev/null; then fail "server-zip-unexpectedly-signed"; fi
[ "$(CS mac-zip-signed --src "$T/TDHarness-mac.zip")" = MAC_ZIP_SIGNED=1 ] || fail "signed-zip-not-recognised"
[ "$(CS mac-zip-signed --src "$T/server-app.zip")" = MAC_ZIP_SIGNED=0 ] || fail "server-zip-taken-as-signed"
say "zip made here: signed whole after unpacking, recognised (publish keeps it); the server's own zip is not (the 已损坏 one)"

# 3. Opened for real. Each run: open the app (as a double-click does), wait for a start.command line from where it
# should run, then stop it.
started_from() { # <app> <n lines expected>
  for _ in $(seq 1 150); do [ "$(wc -l < "$LOG" | tr -d ' ')" -ge "$2" ] && break; sleep 0.2; done
  [ "$(wc -l < "$LOG" | tr -d ' ')" -ge "$2" ] || fail "no-start-from:$1"
  [ "$(tail -1 "$LOG")" = "$1/Contents/Resources" ] || fail "started-from:$(tail -1 "$LOG") want $1"
}
gone() { for _ in $(seq 1 100); do hdiutil info | grep -q "$1\$" || return 0; sleep 0.2; done; fail "not-ejected:$1"; }
launch() { open --env TDH_INSTALL_DIR="$APPS" --env CFFIXED_USER_HOME="$T/home" "$1"; }

M="$(mount_dmg)"; launch "$M/TDHarness.app"
started_from "$APPS/TDHarness.app" 1; gone "$M"; kill_apps
[ -x "$APPS/TDHarness.app/Contents/MacOS/TDHarness" ] || fail "not-installed"
xattr -r "$APPS/TDHarness.app" | grep -q com.apple.quarantine && fail "quarantine-left"
say "from the dmg: installed into Applications, opened from there, the dmg ejected"

touch "$APPS/TDHarness.app/Contents/Resources/.prove-$$"
M="$(mount_dmg)"; launch "$M/TDHarness.app"
started_from "$APPS/TDHarness.app" 2; gone "$M"; kill_apps
[ -e "$APPS/TDHarness.app/Contents/Resources/.prove-$$" ] || fail "kept-one-replaced"
say "again from the dmg: the installed one (has run, same company) kept and opened; it updates itself"

xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Google Chrome;" "$APPS/TDHarness.app"
M="$(mount_dmg)"; launch "$M/TDHarness.app"
started_from "$APPS/TDHarness.app" 3; gone "$M"; kill_apps
[ -e "$APPS/TDHarness.app/Contents/Resources/.prove-$$" ] && fail "quarantined-one-not-replaced"
xattr "$APPS/TDHarness.app" | grep -q com.apple.quarantine && fail "quarantine-left-after-replace"
found=""
for f in "$HOME/.Trash"/TDHarness* "$T/home/.Trash"/TDHarness*; do [ -e "$f/Contents/Resources/.prove-$$" ] && found="$f"; done
[ -n "$found" ] || fail "old-not-in-trash"
say "an installed one that never could run (still quarantined): replaced, the old one in the Trash"

mv "$APPS/TDHarness.app" "$T/ours.app"
mkdir -p "$APPS/TDHarness.app/Contents/Resources"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=other" -keyout "$T/o.key" -out "$APPS/TDHarness.app/Contents/Resources/company-ca.crt" >/dev/null 2>&1
M="$(mount_dmg)"; launch "$M/TDHarness.app"
started_from "$APPS/TDHarness 2.app" 4; gone "$M"; kill_apps
[ "$(ls "$APPS/TDHarness.app/Contents/Resources")" = company-ca.crt ] || fail "other-company-touched"
say "another company's TDHarness.app there: left alone, this one installed as 「TDHarness 2」"

rm -rf "$APPS"/*
mkdir -p "$T/home/Downloads/TDHarness"
ditto "$T/z1/TDHarness/TDHarness.app" "$T/home/Downloads/TDHarness/TDHarness.app"
launch "$T/home/Downloads/TDHarness/TDHarness.app"
started_from "$APPS/TDHarness.app" 5; kill_apps
say "from Downloads (the zip unpacked there): installed and opened from Applications"

[ "$(state)" = "$BEFORE" ] || fail "real-home-or-applications-changed"
say "the real Applications and ~/.dsh-company-rc8 (sign-in state) untouched"
echo "MAC_SELF_INSTALL_OK=1"
