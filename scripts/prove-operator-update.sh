#!/usr/bin/env bash
# company-operator-update-v1：本机实测「服务器标记变了 → 运营版自动换包」（Mac 上跑，要 LFS 模板包，几分钟）。
#
# 像发版那样做一个站点的 Mac 包（同 prove-operator-boot.sh），发到一个假站点的下载目录（version.json 用 pack-sign.js 真签），
# 起真的服务器工作台（server/desk_hub.js，假的人员服务）和本机 127.0.0.1:8443 的假网关入口（入口 CA 签的证书；放行的路径
# 和云入口一样，/desk-hub/ 转给工作台），再用运营版里那两步的同一份代码（OperatorPack.swift，编成一个小程序）走：
#   1. 用旧包登录进去（start.command，运营版的那组变量）→ 查新版：一样，什么都不做；
#   2. 服务器发新版（--bump-mark，标记变了）→ 查新版：经入口下载、验签、核对，放到 pack.next，正在用的包没动；
#   3. 下次进这家：一步换上 → 用新包启动 start.command 到 ready，经入口打开工作台；再查：已是新版；
#   4. 换不进去的都不换，原来的包照用：version.json 被改过（签名不对）、zip 被换过（sha256 不对）、别家的包（公司根证书
#      不一样，哪怕签名是对的）、不在工作台名单里（403）、入口证书对不上（连都不连）、那家服务器还是旧版（没有这条路）；
#   5. 入口只收到放行的路径（没有 /client/）；真正的家目录和本机真的「TDH运营」格子一点没动。
# 打印 OPERATOR_UPDATE_OK=1；没有 LFS 包时 OPERATOR_UPDATE_SKIP。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ZIP="$ROOT/client/CompanyDesk-mac.zip"
size=$(wc -c < "$ZIP" | tr -d ' ')
if (( size < 20000000 )); then echo "OPERATOR_UPDATE_SKIP=lfs-pointer (run git lfs pull)"; exit 0; fi
if /usr/sbin/lsof -nP -iTCP:8443 -sTCP:LISTEN >/dev/null 2>&1; then echo "OPERATOR_UPDATE_SKIP=port-8443-busy"; exit 0; fi
T="$(mktemp -d)"
SERVERS_PID=""
RELAY_PORT=17898
stop_relay() { for pid in $(/usr/sbin/lsof -nP -t -iTCP:"$RELAY_PORT" -sTCP:LISTEN 2>/dev/null || true); do kill "$pid" 2>/dev/null || true; done; }
cleanup() {
  [ -n "$SERVERS_PID" ] && kill "$SERVERS_PID" 2>/dev/null || true
  stop_relay
  rm -rf "$T"
}
trap cleanup EXIT
fail() { echo "OPERATOR_UPDATE_FAIL=$1"; exit 1; }
say() { echo "ok $1"; }
HOST=op-check.local
OP_TOKEN=dsh_operatorProof0123456789
EMP_TOKEN=dsh_employeeProof0123456789
SITE_ID=c-0000beef
PY="python3"
CS() { $PY "$ROOT/server/site-cs.py" --site "$T/site.yml" "$@"; }

REAL_RC="$HOME/.dsh-company-rc8"
REAL_OP="$HOME/Library/Application Support/TDH运营"
# The real slots: their list and sites.json (a running operator app may be writing its own logs meanwhile).
real_state() { (ls -lT "$REAL_RC" 2>/dev/null; ls "$REAL_OP" 2>/dev/null; cat "$REAL_OP/sites.json" 2>/dev/null) | md5 || true; }
before="$(real_state)"

# Certificates: the company root (in the pack), the entry's own CA (in the slot) and its leaf; another company's root and
# another entry CA for the refusals.
cd "$T"
for ca in companyca entryca rogueca otherentry; do
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$ca" -keyout "$ca.key" -out "$ca.crt" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" >/dev/null 2>&1
done
openssl req -newkey rsa:2048 -nodes -subj "/CN=$HOST" -keyout entry.key -out entry.csr >/dev/null 2>&1
printf 'subjectAltName=DNS:%s\nextendedKeyUsage=serverAuth\n' "$HOST" > entry.ext
openssl x509 -req -in entry.csr -CA entryca.crt -CAkey entryca.key -CAcreateserial -days 2 -extfile entry.ext -out entry.crt >/dev/null 2>&1
cd - >/dev/null

# The site's Mac pack, the way publish-site-update.ps1 makes it; then a publish with a new mark, and another company's.
printf 'host: %s\nshare: dsh-company\nlogin_port: 8443\ngateway_port: 8450\ncompany_path: D:/dsh/company\n' "$HOST" > "$T/site.yml"
node "$ROOT/server/pack-sign.js" keygen --dir "$T/sign" >/dev/null
patch() { $PY "$ROOT/server/site-patches/apply_site_patches.py" --zip "$1" --patches "$ROOT/server/site-patches" --pub "$T/sign/pack-sign.pub" --ca "$2" ${3:-} >/dev/null; }
CS rewrite-zip --src "$ZIP" --out "$T/old.zip" >/dev/null
CS overlay-zip --src "$T/old.zip" --plugins "$ROOT/desk/plugins" >/dev/null
patch "$T/old.zip" "$T/companyca.crt"
CS reseal-zip --src "$T/old.zip" >/dev/null
cp -c "$T/old.zip" "$T/new.zip" 2>/dev/null || cp "$T/old.zip" "$T/new.zip"
patch "$T/new.zip" "$T/companyca.crt" --bump-mark
CS reseal-zip --src "$T/new.zip" >/dev/null
cp -c "$T/old.zip" "$T/rogue.zip" 2>/dev/null || cp "$T/old.zip" "$T/rogue.zip"
patch "$T/rogue.zip" "$T/rogueca.crt" --bump-mark
CS reseal-zip --src "$T/rogue.zip" >/dev/null
OLD_MARK="$(CS print-mark --src "$T/old.zip" | tr -d '\r\n')"
NEW_MARK="$(CS print-mark --src "$T/new.zip" | tr -d '\r\n')"
ROGUE_MARK="$(CS print-mark --src "$T/rogue.zip" | tr -d '\r\n')"
[[ "$OLD_MARK" =~ ^[0-9a-f]{32}$ && "$NEW_MARK" =~ ^[0-9a-f]{32}$ && "$OLD_MARK" != "$NEW_MARK" && "$ROGUE_MARK" != "$OLD_MARK" ]] || fail "marks:$OLD_MARK/$NEW_MARK/$ROGUE_MARK"
say "three packs: old $OLD_MARK, new $NEW_MARK, another company's $ROGUE_MARK"

# The site's download folder; a publish puts the Mac pack in and signs version.json (as publish-site-update.ps1 step 5).
DSH="$T/dsh"
DIST="$DSH/client-dist"
mkdir -p "$DIST" "$DSH/runtime"
printf 'hub-secret-proof\n' > "$DSH/runtime/desk-hub.token"
publish() {
  cp -c "$1" "$DIST/CompanyDesk-mac.zip" 2>/dev/null || cp "$1" "$DIST/CompanyDesk-mac.zip"
  local m; m="$(CS print-mark --src "$1" | tr -d '\r\n')"
  printf '{"schema":"DSHPACK1","utc":"%s","win":{"mark":"%s","bytes":0,"file":"CompanyDesk-win.zip"},"mac":{"mark":"%s","bytes":0,"file":"CompanyDesk-mac.zip"}}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%S+00:00)" "$m" "$m" > "$DIST/version.json"
  node "$ROOT/server/pack-sign.js" sign --dist "$DIST" --dir "$T/sign" | grep -q PACK_SIGN_OK=1 || fail "sign"
}
publish "$T/old.zip"

# The people service, the real desk hub, and the fake entry: what the cloud entry passes (sign-in, /desk-hub/), the rest 404
# and written down. Sign-in and the desk page are answered here, as in prove-operator-boot.sh; /desk-hub/_hub/pack/ goes
# to the real hub, as the entry and the company site's Caddy pass it on.
cat > "$T/servers.js" <<'EOF'
const fs = require("fs"), http = require("http"), https = require("https"), path = require("path"), { spawn } = require("child_process");
const [root, dsh, key, cert, log, opTok, empTok, oldHub] = process.argv.slice(2);
const people = http.createServer((q, s) => {
  const c = []; q.on("data", (d) => c.push(d));
  q.on("end", () => {
    let b = {}; try { b = JSON.parse(Buffer.concat(c).toString() || "{}"); } catch {}
    const map = { [opTok]: { login: "op-check", server_desk: true }, [empTok]: { login: "emp-check", server_desk: false } };
    const w = q.headers["x-desk-hub"] === "hub-secret-proof" ? map[b.token] : null;
    s.writeHead(w ? 200 : 401, { "Content-Type": "application/json" }); s.end(JSON.stringify(w ? Object.assign({ ok: true }, w) : { ok: false }));
  });
});
people.listen(0, "127.0.0.1", () => {
  const hubPort = 4600 + Math.floor(Math.random() * 300);
  const hub = spawn(process.execPath, [path.join(root, "server", "desk_hub.js")], { stdio: ["ignore", "pipe", "pipe"],
    env: Object.assign({}, process.env, { TDH_ROOT: dsh, DESK_HUB_PORT: String(hubPort), DESK_HUB_DIST: path.join(dsh, "client-dist"),
      DESK_HUB_PEOPLE: "http://127.0.0.1:" + people.address().port, DESK_HUB_WARM_HOUR: "99", DESK_HUB_DESKS: path.join(dsh, "desks") }) });
  hub.stdout.on("data", (d) => fs.appendFileSync(log + ".hub", d));
  hub.stderr.on("data", (d) => fs.appendFileSync(log + ".hub", d));
  process.on("SIGTERM", () => { hub.kill(); process.exit(0); });
  https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    fs.appendFileSync(log, req.method + " " + req.url + "\n");
    if (req.method === "POST" && /^\/company\/login(\/resume)?$/.test(req.url)) {
      req.resume();
      return req.on("end", () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, gw_token: opTok, login: "op-check", role: "admin", server_desk: true })); });
    }
    if (req.url.startsWith("/desk-hub/_hub/pack/") && fs.existsSync(oldHub)) {
      // A site's hub from before this version: the path is the person's own desk, whose page answers.
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end("<title>HUB-OK</title>");
    }
    if (req.url.startsWith("/desk-hub/_hub/pack/")) {
      const up = http.request({ host: "127.0.0.1", port: hubPort, method: req.method, path: req.url, headers: req.headers }, (ures) => { res.writeHead(ures.statusCode, ures.headers); ures.pipe(res); });
      up.on("error", () => { res.writeHead(502); res.end(); });
      return req.pipe(up);
    }
    if (req.url.startsWith("/desk-hub/")) {
      if (req.headers.authorization !== "Bearer " + opTok) { res.writeHead(401); return res.end("{}"); }
      res.writeHead(200, { "Content-Type": req.url === "/desk-hub/_hub/status" ? "application/json" : "text/html" });
      return res.end(req.url === "/desk-hub/_hub/status" ? "{\"ok\":true,\"company\":\"D:\\\\dsh\\\\company\"}" : "<title>HUB-OK</title>");
    }
    res.writeHead(404); res.end();
  }).listen(8443, "127.0.0.1", () => {
    const wait = () => http.get({ host: "127.0.0.1", port: hubPort, path: "/desk-hub/_hub/health" }, (r) => { r.resume(); console.log("SERVERS_UP"); })
      .on("error", () => setTimeout(wait, 200));
    wait();
  });
});
EOF
: > "$T/entry.log"
node "$T/servers.js" "$ROOT" "$DSH" "$T/entry.key" "$T/entry.crt" "$T/entry.log" "$OP_TOKEN" "$EMP_TOKEN" "$T/old-hub" > "$T/servers.out" 2>&1 &
SERVERS_PID=$!
for _ in $(seq 1 100); do grep -q SERVERS_UP "$T/servers.out" 2>/dev/null && break; sleep 0.1; done
grep -q SERVERS_UP "$T/servers.out" || { cat "$T/servers.out"; fail "servers-down"; }

# The operator app's slot for this site, under a base of its own (never the real TDH运营), and the app's two steps built
# from the same source the app is built from.
BASE="$T/op"
SLOT="$BASE/$SITE_ID"
mkdir -p "$SLOT/home/.dsh-company-rc8" "$T/x"
printf '{"sites":[{"id":"%s","name":"本机证明","entry":"127.0.0.1","host":"%s","port":%s,"added":"2026-12-02T00:00:00Z"}]}\n' "$SITE_ID" "$HOST" "$RELAY_PORT" > "$BASE/sites.json"
unzip -q "$T/old.zip" -d "$T/x"
mv "$T/x/CompanyDesk" "$SLOT/pack"
cp "$T/entryca.crt" "$SLOT/entry-ca.crt"
printf 'tdhr_%s\n' "0123456789abcdef0123456789abcdef" > "$SLOT/home/.dsh-company-rc8/remember.token"
cp "$ROOT/scripts/operator-update-probe.swift" "$T/main.swift"
swiftc -O -target "$(uname -m)-apple-macosx12.0" -o "$T/probe" "$T/main.swift" "$ROOT/desk/mac-app/src/OperatorPack.swift" 2>&1 | grep -E "error" && fail "probe-build"
probe() { "$T/probe" "$BASE" "$1" "$SITE_ID"; }
mark_of() { $PY -c 'import json,sys; print(json.load(open(sys.argv[1]))["mark"])' "$1/BUILD.json"; }

# The site opened in the operator app: exactly what operatorOpen passes to start.command.
start_site() {
  stop_relay
  set +e
  env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$SLOT/home" NO_OPEN=1 TDH_SHELL_LOGIN_PAGE=1 \
    TDH_SITE_ADDR=127.0.0.1 TDH_ENTRY_CA="$SLOT/entry-ca.crt" TDH_SERVER_DESK=1 TDH_TUNNEL=0 TDH_UPDATE_CHECK=0 \
    TDH_SHARE=0 TDH_DESK_PORT="$RELAY_PORT" \
    /bin/bash "$SLOT/pack/start.command" > "$T/start.out" 2>&1
  local rc=$?
  set -e
  [ "$rc" = 0 ] || { tail -30 "$T/start.out"; fail "start-exit-$rc"; }
  [ "$(tr -d '\r\n' < "$SLOT/home/.dsh-company-rc8/desk-boot.status")" = ready ] || { tail -30 "$T/start.out"; fail "not-ready"; }
  [ "$(curl -s -H "Host: 127.0.0.1:$RELAY_PORT" "http://127.0.0.1:$RELAY_PORT/")" = "<title>HUB-OK</title>" ] || fail "relay-page"
}

# 1. Signed in on the old pack; the site has published nothing newer.
start_site
[ "$(tr -d '\r\n' < "$SLOT/home/.dsh-company-rc8/gw.token")" = "$OP_TOKEN" ] || fail "token-not-in-slot"
r="$(probe check)"; echo "  $r"
[ "$r" = "OPUPDATE=up-to-date mark=$OLD_MARK" ] || fail "first-check:$r"
[ ! -e "$SLOT/pack.next" ] || fail "staged-without-new"
say "signed in on the old pack; same mark on the server: nothing to do"

# 2. The site publishes a new version: the mark changed.
publish "$T/new.zip"
r="$(probe check)"; echo "  $r"
[ "$r" = "OPUPDATE=staged mark=$NEW_MARK from=$OLD_MARK" ] || fail "stage:$r"
[ "$(mark_of "$SLOT/pack")" = "$OLD_MARK" ] || fail "pack-changed-while-in-use"
[ "$(mark_of "$SLOT/pack.next")" = "$NEW_MARK" ] || fail "staged-mark"
cmp -s "$SLOT/pack.next/company-ca.crt" "$T/companyca.crt" || fail "staged-company-ca"
[ ! -e "$SLOT/update" ] || fail "download-left-behind"
grep -q "PACK_SERVE op-check CompanyDesk-mac.zip" "$T/entry.log.hub" || fail "hub-did-not-serve"
r="$(probe check)"; echo "  $r"
[ "$r" = "OPUPDATE=staged mark=$NEW_MARK already=1" ] || fail "restage:$r"
say "new mark on the server: downloaded through the entry, verified, staged as pack.next; the pack in use untouched"

# 3. Next time the site is opened: the staged pack goes in before anything starts, then the site starts on it.
stop_relay
rm -f "$SLOT/home/.dsh-company-rc8/gw.token"
r="$(probe apply)"; echo "  $r"
[ "$r" = "OPUPDATE_APPLY=1 mark=$NEW_MARK" ] || fail "apply:$r"
[ ! -e "$SLOT/pack.next" ] || fail "pack.next-left"
start_site
[ "$(mark_of "$SLOT/pack")" = "$NEW_MARK" ] || fail "not-running-new"
r="$(probe check)"; echo "  $r"
[ "$r" = "OPUPDATE=up-to-date mark=$NEW_MARK" ] || fail "after-apply:$r"
ls "$SLOT" | grep -q '^pack.old-' && fail "old-pack-left"
say "opened again: swapped in one step, start.command on the new pack to ready, the desk opens; up to date"

# 4. What must not go in: the pack in use stays, nothing staged.
unchanged() { [ "$(mark_of "$SLOT/pack")" = "$NEW_MARK" ] && [ ! -e "$SLOT/pack.next" ] || fail "changed-after:$1"; }
publish "$T/old.zip"
$PY - "$DIST/version.json" <<'EOF'
import json, sys
p = sys.argv[1]; d = json.load(open(p)); d["mac"]["mark"] = "f" * 32
open(p, "w").write(json.dumps(d, separators=(",", ":")) + "\n")
EOF
r="$(probe check)"; echo "  $r"; [ "$r" = "OPUPDATE=fail-signature" ] || fail "tampered-json:$r"; unchanged json
publish "$T/old.zip"
$PY - "$DIST/CompanyDesk-mac.zip" <<'EOF'
import sys
p = sys.argv[1]; f = open(p, "r+b"); f.seek(1 << 20); b = f.read(1); f.seek(1 << 20); f.write(bytes([b[0] ^ 0xFF])); f.close()
EOF
r="$(probe check)"; echo "  $r"; [ "$r" = "OPUPDATE=fail-zip-sha256" ] || fail "tampered-zip:$r"; unchanged zip
publish "$T/rogue.zip"
r="$(probe check)"; echo "  $r"; [[ "$r" == "OPUPDATE=fail-import 这不是同一家的安装包"* ]] || fail "rogue:$r"; unchanged rogue
publish "$T/old.zip"
printf '%s\n' "$EMP_TOKEN" > "$SLOT/home/.dsh-company-rc8/gw.token"
r="$(probe check)"; echo "  $r"; [ "$r" = "OPUPDATE=skip-version-http-403" ] || fail "not-on-list:$r"; unchanged list
printf '%s\n' "$OP_TOKEN" > "$SLOT/home/.dsh-company-rc8/gw.token"
cp "$SLOT/entry-ca.crt" "$T/entry-ca.keep"
cp "$T/otherentry.crt" "$SLOT/entry-ca.crt"
n0=$(wc -l < "$T/entry.log")
r="$(probe check)"; echo "  $r"; [ "$r" = "OPUPDATE=skip-version-http-0" ] || fail "rogue-entry:$r"; unchanged tls
[ "$(wc -l < "$T/entry.log")" = "$n0" ] || fail "request-sent-over-unchecked-tls"
cp "$T/entry-ca.keep" "$SLOT/entry-ca.crt"
touch "$T/old-hub"
r="$(probe check)"; echo "  $r"; [[ "$r" == "OPUPDATE=skip-not-served type=text/html" ]] || fail "old-hub:$r"; unchanged old-hub
rm -f "$T/old-hub"
say "refused, the pack in use kept: version.json altered, zip altered, another company's pack (signed), not on the desk list, an entry certificate from another CA (nothing sent), a site whose hub is older (no such path)"

# 5. The entry saw only what it lets through; the real home and the real operator slots were not touched.
bad="$(grep -v -E '^(POST /company/login/resume|GET /desk-hub/_hub/status|GET /desk-hub/|GET /desk-hub/_hub/pack/(version\.json|version\.sig|CompanyDesk-mac\.zip))$' "$T/entry.log" || true)"
[ -z "$bad" ] || { echo "$bad"; fail "entry-saw-other-paths"; }
after="$(real_state)"
[ "$before" = "$after" ] || fail "real-home-touched"
echo "entry saw: $(sort "$T/entry.log" | uniq -c | tr '\n' ';')"
say "the entry saw only sign-in and /desk-hub/ (no /client/); the real ~/.dsh-company-rc8 and TDH运营 untouched"
echo "OPERATOR_UPDATE_OK=1"
