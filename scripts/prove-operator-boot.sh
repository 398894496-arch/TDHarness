#!/usr/bin/env bash
# company-operator-entry-v1：运营版打开一家客户的整条路，在本机用真的 Mac 包走一遍（Mac 上跑，要 LFS 模板包）。
#
# 像发版那样做一个站点的 Mac 包（地址、桌面源码、站点补丁、公司根证书、封条），放进一个「格子」（pack/ 和 home/），
# 在本机 127.0.0.1:8443 起一个假的网关入口（入口 CA 签的证书；放行的路径和云入口一样：登录、/desk-hub/），
# 然后用运营版 operatorOpen 传的那组变量跑包里的 start.command（已记住设备，走 resume 登录，不用输密码）。要看到：
#   - start.command 走完，desk-boot.status 是 ready；登录、证书校验、中转、工作台都通过入口；
#   - 入口只收到放行的路径（没有 /client/ 查更新：云入口会把那种 404 记成扫描）；
#   - 登录状态写在格子的 home 里，真正的家目录里的 ~/.dsh-company-rc8 一点没动；
#   - 中转在运营版给的端口上，打开就是那家的工作台。
# 打印 OPERATOR_BOOT_OK=1；没有 LFS 包时 OPERATOR_BOOT_SKIP。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ZIP="$ROOT/client/CompanyDesk-mac.zip"
size=$(wc -c < "$ZIP" | tr -d ' ')
if (( size < 20000000 )); then echo "OPERATOR_BOOT_SKIP=lfs-pointer (run git lfs pull)"; exit 0; fi
if /usr/sbin/lsof -nP -iTCP:8443 -sTCP:LISTEN >/dev/null 2>&1; then echo "OPERATOR_BOOT_SKIP=port-8443-busy"; exit 0; fi
T="$(mktemp -d)"
ENTRY_PID=""
RELAY_PORT=17899
cleanup() {
  [ -n "$ENTRY_PID" ] && kill "$ENTRY_PID" 2>/dev/null || true
  for pid in $(/usr/sbin/lsof -nP -t -iTCP:"$RELAY_PORT" -sTCP:LISTEN 2>/dev/null || true); do kill "$pid" 2>/dev/null || true; done
  rm -rf "$T"
}
trap cleanup EXIT
fail() { echo "OPERATOR_BOOT_FAIL=$1"; exit 1; }
HOST=op-check.local

# Certificates: the company root (in the pack) and the entry's own CA (in the slot), the entry's leaf from the latter.
cd "$T"
for ca in companyca entryca; do
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$ca" -keyout "$ca.key" -out "$ca.crt" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" >/dev/null 2>&1
done
openssl req -newkey rsa:2048 -nodes -subj "/CN=$HOST" -keyout entry.key -out entry.csr >/dev/null 2>&1
printf 'subjectAltName=DNS:%s\nextendedKeyUsage=serverAuth\n' "$HOST" > entry.ext
openssl x509 -req -in entry.csr -CA entryca.crt -CAkey entryca.key -CAcreateserial -days 2 -extfile entry.ext -out entry.crt >/dev/null 2>&1
cd - >/dev/null

# The site's Mac pack, the way publish-site-update.ps1 makes it.
printf 'host: %s\nshare: dsh-company\nlogin_port: 8443\ngateway_port: 8450\ncompany_path: D:/dsh/company\n' "$HOST" > "$T/site.yml"
node "$ROOT/server/pack-sign.js" keygen --dir "$T/sign" >/dev/null
python3 "$ROOT/server/site-cs.py" --site "$T/site.yml" rewrite-zip --src "$ZIP" --out "$T/mac.zip" >/dev/null
python3 "$ROOT/server/site-cs.py" --site "$T/site.yml" overlay-zip --src "$T/mac.zip" --plugins "$ROOT/desk/plugins" >/dev/null
python3 "$ROOT/server/site-patches/apply_site_patches.py" --zip "$T/mac.zip" --patches "$ROOT/server/site-patches" \
  --pub "$T/sign/pack-sign.pub" --ca "$T/companyca.crt" >/dev/null
python3 "$ROOT/server/site-cs.py" --site "$T/site.yml" reseal-zip --src "$T/mac.zip" >/dev/null
mkdir -p "$T/x" && unzip -q "$T/mac.zip" -d "$T/x"
SLOT="$T/slot"
mkdir -p "$SLOT/home"
mv "$T/x/CompanyDesk" "$SLOT/pack"
cp "$T/entryca.crt" "$SLOT/entry-ca.crt"
[ -f "$SLOT/pack/company-ca.crt" ] || fail "no-company-ca-in-pack"
grep -q 'company-operator-entry-v1' "$SLOT/pack/mac-company-login.js" || fail "pack-without-operator-entry"

# This Mac was remembered by the site before (30-day sign-in): resume, no password typed.
RC="$SLOT/home/.dsh-company-rc8"
mkdir -p "$RC"
printf 'tdhr_%s\n' "0123456789abcdef0123456789abcdef" > "$RC/remember.token"

# The fake entry: what the cloud entry lets through, everything else 404 (and written down).
cat > "$T/entry.js" <<'EOF'
const fs = require("fs"), https = require("https");
const [key, cert, log] = process.argv.slice(2);
https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  fs.appendFileSync(log, req.method + " " + req.url + "\n");
  if (req.method === "POST" && /^\/company\/login(\/resume)?$/.test(req.url)) {
    req.resume();
    return req.on("end", () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, gw_token: "tok-op-boot", login: "op-boot", role: "admin", server_desk: true })); });
  }
  if (req.url.startsWith("/desk-hub/")) {
    if (req.headers.authorization !== "Bearer tok-op-boot") { res.writeHead(401); return res.end("{}"); }
    res.writeHead(200, { "Content-Type": req.url === "/desk-hub/_hub/status" ? "application/json" : "text/html" });
    return res.end(req.url === "/desk-hub/_hub/status" ? "{\"ok\":true,\"company\":\"D:\\\\dsh\\\\company\"}" : "<title>HUB-OK</title>");
  }
  res.writeHead(404); res.end();
}).listen(8443, "127.0.0.1", () => console.log("ENTRY_UP"));
EOF
: > "$T/entry.log"
node "$T/entry.js" "$T/entry.key" "$T/entry.crt" "$T/entry.log" > "$T/entry.out" 2>&1 &
ENTRY_PID=$!
for _ in $(seq 1 40); do grep -q ENTRY_UP "$T/entry.out" 2>/dev/null && break; sleep 0.1; done
grep -q ENTRY_UP "$T/entry.out" || fail "fake-entry-down"

REAL_RC="$HOME/.dsh-company-rc8"
before="$(ls -lT "$REAL_RC" 2>/dev/null | md5 || true)"

# Exactly what the operator app passes (desk/mac-app/src/Operator.swift operatorOpen), plus the shell's own two.
set +e
env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$SLOT/home" NO_OPEN=1 TDH_SHELL_LOGIN_PAGE=1 \
  TDH_SITE_ADDR=127.0.0.1 TDH_ENTRY_CA="$SLOT/entry-ca.crt" TDH_SERVER_DESK=1 TDH_TUNNEL=0 TDH_UPDATE_CHECK=0 \
  TDH_SHARE=0 TDH_DESK_PORT="$RELAY_PORT" \
  /bin/bash "$SLOT/pack/start.command" > "$T/start.out" 2>&1
rc=$?
set -e
after="$(ls -lT "$REAL_RC" 2>/dev/null | md5 || true)"

[ "$rc" = 0 ] || { tail -30 "$T/start.out"; fail "start-exit-$rc"; }
[ "$(tr -d '\r\n' < "$RC/desk-boot.status")" = ready ] || { tail -30 "$T/start.out"; fail "not-ready"; }
grep -q '^SERVER_DESK=1' "$T/start.out" || fail "not-server-desk"
grep -q '^TUNNEL=off' "$T/start.out" || fail "tunnel-not-off"
grep -q 'UPDATE_' "$T/start.out" && fail "update-check-ran"
grep -q 'MOUNT_FAIL\|SMB' "$T/start.out" && fail "share-mount-ran"
[ "$(tr -d '\r\n' < "$RC/gw.token")" = tok-op-boot ] || fail "token-not-in-slot"
[ "$before" = "$after" ] || fail "real-home-touched"
bad="$(grep -v -E '^(POST /company/login/resume|GET /desk-hub/_hub/status|GET /desk-hub/)$' "$T/entry.log" || true)"
[ -z "$bad" ] || { echo "$bad"; fail "entry-saw-other-paths"; }
page="$(curl -s -H "Host: 127.0.0.1:$RELAY_PORT" "http://127.0.0.1:$RELAY_PORT/")"
[ "$page" = "<title>HUB-OK</title>" ] || fail "relay-page:$page"
echo "entry saw: $(sort "$T/entry.log" | uniq -c | tr '\n' ';')"
echo "OPERATOR_BOOT_OK=1"
