#!/usr/bin/env bash
# company-phone-bind-v1: one phone app, several companies, never mixed up — checked on both phones' own code against
# real TLS servers (scripts/phone-cells/servers.py: two companies that both call themselves tdharness.local, A's cloud
# entry, an impostor, a certificate for another name; their answers made by server/phone_bind.py itself).
#   iPhone:  mobile/ios/TDH/Cells.swift + scripts/phone-cells/main.swift, built with swiftc (macOS only)
#   Android: mobile/android Cells.kt, its JVM test CellsTest (gradle), against the same servers
# Both check: the code's fingerprints against the server's roots (a forged code, an impostor, another root, another
# set of entry roots, another port: refused); each cell's requests and WebSockets reach only its own server (B's
# server, the impostor and a wrong-name certificate never see A's token, and the other way round); the two cells'
# kept sign-in, device id, saved state and web storage never overlap, and removing one wipes only it; the upgrade
# from the one-company app carries its sign-in over once (a fresh install gets no company from the installer); the
# server's QR code reads back as its link (Core Image on the Mac, ZXing on Android).
# PHONE_CELLS_SKIP_IOS=1 / PHONE_CELLS_SKIP_ANDROID=1 leave one out. Prints PHONE_CELLS_OK=1.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d)"
python3 "$ROOT/scripts/phone-cells/servers.py" "$T" > "$T/servers.log" 2>&1 &
SP=$!
trap 'kill "$SP" 2>/dev/null || true; rm -rf "$T"' EXIT
for _ in $(seq 1 150); do [ -f "$T/ready.json" ] && break; sleep 0.2; done
[ -f "$T/ready.json" ] || { cat "$T/servers.log"; echo "PHONE_CELLS_FAIL servers"; exit 1; }
if [ "$(uname)" = Darwin ] && [ "${PHONE_CELLS_SKIP_IOS:-}" != 1 ]; then
  swiftc -O "$ROOT/mobile/ios/TDH/Cells.swift" "$ROOT/scripts/phone-cells/main.swift" -o "$T/probe"
  "$T/probe" "$T/ready.json"
fi
if [ "${PHONE_CELLS_SKIP_ANDROID:-}" != 1 ]; then
  rm -f "$ROOT/mobile/android/app/build/cells-test.out"
  (cd "$ROOT/mobile/android" && TDH_CELLS_READY="$T/ready.json" ./gradlew -q :app:testDebugUnitTest --tests cn.tdharness.mobile.CellsTest --console=plain)
  grep -q "ANDROID_CELLS_OK=1" "$ROOT/mobile/android/app/build/cells-test.out" || { echo "PHONE_CELLS_FAIL android"; exit 1; }
  cat "$ROOT/mobile/android/app/build/cells-test.out"
fi
echo "PHONE_CELLS_OK=1"
