#!/bin/bash
# company-operator-entry-v1：在 Mac 上编出「TDH 运营版.app」（运营商和工程师用，先选客户再进那家的 TDH）。
#
#   scripts/build-operator-app.sh <输出目录>        得到 <输出目录>/TDH 运营版.app 和 TDH-operator-mac.zip
#
# 外壳和员工版是同一份源码（desk/mac-app/src/CompanyDesk.release.swift），加 -D TDH_OPERATOR、Operator.swift（选客户页）
# 和 OperatorPack.swift（每家的格子、导入包、自动更新）。
# 和员工版一样不跑 codesign，只留链接器自己的签名（见 desk/mac-app/README.md）：工程师第一次打开时在
# 系统设置 → 隐私与安全性 → 仍要打开。里面不带任何一家的包：包在运营版里按客户导入。
# 打印 OPERATOR_APP_OK=<app 路径>。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?usage: build-operator-app.sh <out-dir>}"
SRC="$ROOT/desk/mac-app/src"
NAME="TDH 运营版"
EXE="TDH-Operator"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
APP="$OUT/$NAME.app"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

# 多个文件一起编时，只有叫 main.swift 的文件可以有顶层代码。
cp "$SRC/CompanyDesk.release.swift" "$T/main.swift"
for a in arm64 x86_64; do
  extra=()
  [ "$a" = x86_64 ] && extra=(-Xlinker -adhoc_codesign)
  swiftc -O -D TDH_OPERATOR -target "$a-apple-macosx12.0" -framework Cocoa -framework WebKit \
    ${extra[@]+"${extra[@]}"} -o "$T/op-$a" "$T/main.swift" "$SRC/Operator.swift" "$SRC/OperatorPack.swift"
done
lipo -create -output "$T/$EXE" "$T/op-arm64" "$T/op-x86_64"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$T/$EXE" "$APP/Contents/MacOS/$EXE"
chmod 755 "$APP/Contents/MacOS/$EXE"
cp "$ROOT/desk/mac-app/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
PL="$APP/Contents/Info.plist"
cp "$ROOT/desk/mac-app/Info.plist" "$PL"
plutil -replace CFBundleExecutable -string "$EXE" "$PL"
plutil -replace CFBundleIdentifier -string "com.dsh.tdharness.operator" "$PL"
plutil -replace CFBundleName -string "$NAME" "$PL"
plutil -replace CFBundleDisplayName -string "$NAME" "$PL"
plutil -replace CFBundleShortVersionString -string "$(tr -d '\r\n' < "$ROOT/VERSION")" "$PL"
plutil -lint "$PL" >/dev/null

(cd "$OUT" && rm -f TDH-operator-mac.zip && /usr/bin/ditto -c -k --keepParent "$NAME.app" TDH-operator-mac.zip)
lipo -archs "$APP/Contents/MacOS/$EXE"
echo "OPERATOR_APP_OK=$APP"
