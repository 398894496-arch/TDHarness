#!/usr/bin/env node
// company-operator-update-v1 的证明（CI，Linux 也能跑）：运营版自己的那份包跟着客户服务器自动更新，下载经身份验证，
// 员工的行为不变。
//
//   node scripts/prove-operator-update.js        结尾打印 OPERATOR_UPDATE_PROVE_OK=1
//
// 1. 服务器工作台（真的 server/desk_hub.js，假的人员服务）：/desk-hub/_hub/pack/ 只给已登录、在工作台名单里的人：
//    没令牌、令牌不认识 → 401，不在 desk-hub-users.json 里 → 403；名单里的人拿到的 version.json、version.sig、
//    CompanyDesk-mac.zip 和发版目录里的一个字节都不差（签名用 pack-sign.js 真签、真验）；下载目录里别的文件
//    （Windows 包、下载页、Setup）一律 404；不是 GET/HEAD → 405；取包不启动这个人的服务器工作台；没发过包 → 404。
// 2. 运营版（desk/mac-app/src/OperatorPack.swift、Operator.swift，Swift 在 Mac 上才编得了，这里查源码；真跑一遍是
//    scripts/prove-operator-update.sh）：经入口的 /desk-hub/ 取，带登录令牌；证书只认公司根证书和入口 CA、名字是站点名；
//    用旧包的 pack-sign.pub 验签（Ed25519 公钥的格式和 pack-sign.js 导出的一致）；zip 的 sha256 和签名里的一致；
//    按「换安装包」的规矩导入（公司根证书和旧包一样）；包里的 mark 是签名里的；换包是启动前一步对调。
// 3. 员工不变：外壳里新加的都在 #if TDH_OPERATOR 里；运营版启动包时仍然关掉包自己的 /client/ 查更新。
"use strict";
const fs = require("fs");
const os = require("os");
const net = require("net");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "desk", "mac-app", "src");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "op-update-"));
let step = "";
let hub = null;

function fail(why) {
  console.log("OPERATOR_UPDATE_PROVE_FAIL " + step + ": " + why);
  if (hub) hub.kill();
  process.exit(1);
}
function ok(what) { console.log("ok " + what); }
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function req(port, method, p, token) {
  return new Promise((resolve) => {
    const r = http.request({ host: "127.0.0.1", port, method, path: p, headers: token ? { Authorization: "Bearer " + token } : {}, timeout: 20000 }, (res) => {
      const c = [];
      res.on("data", (d) => c.push(d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) }));
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", (e) => resolve({ status: 0, headers: {}, body: Buffer.from(String(e.message)) }));
    r.end();
  });
}

const OP = "dsh_operatorToken0123456789";
const EMP = "dsh_employeeToken0123456789";

(async () => {
  step = "publish";
  // A site's download folder after a publish: the packs, the page, version.json and its signature (pack-sign.js).
  const rootDir = path.join(tmp, "dsh");
  const dist = path.join(rootDir, "client-dist");
  const sign = path.join(tmp, "sign");
  fs.mkdirSync(path.join(rootDir, "runtime"), { recursive: true });
  fs.mkdirSync(dist, { recursive: true });
  const secret = "hub-secret-" + crypto.randomBytes(6).toString("hex");
  fs.writeFileSync(path.join(rootDir, "runtime", "desk-hub.token"), secret);
  const macZip = crypto.randomBytes(3 * 1024 * 1024 + 17);
  fs.writeFileSync(path.join(dist, "CompanyDesk-mac.zip"), macZip);
  fs.writeFileSync(path.join(dist, "CompanyDesk-win.zip"), crypto.randomBytes(4096));
  fs.writeFileSync(path.join(dist, "TDHarness-Setup.exe"), "setup");
  fs.writeFileSync(path.join(dist, "index.html"), "<title>download</title>");
  const mark = crypto.randomBytes(16).toString("hex");
  fs.writeFileSync(path.join(dist, "version.json"), JSON.stringify({ schema: "DSHPACK1", utc: new Date().toISOString(),
    win: { mark: crypto.randomBytes(16).toString("hex"), bytes: 4096, file: "CompanyDesk-win.zip" },
    mac: { mark, bytes: macZip.length, file: "CompanyDesk-mac.zip" } }) + "\n");
  for (const args of [["keygen", "--dir", sign], ["sign", "--dist", dist, "--dir", sign]]) {
    const r = spawnSync(process.execPath, [path.join(ROOT, "server", "pack-sign.js"), ...args], { encoding: "utf8" });
    if (r.status !== 0) fail("pack-sign " + args[0] + ": " + (r.stdout + r.stderr).trim());
  }
  const verBytes = fs.readFileSync(path.join(dist, "version.json"));
  const sigBytes = fs.readFileSync(path.join(dist, "version.sig"));
  const pub = crypto.createPublicKey(fs.readFileSync(path.join(sign, "pack-sign.pub"), "utf8"));
  if (!crypto.verify(null, verBytes, pub, Buffer.from(sigBytes.toString("utf8").trim(), "base64"))) fail("the publish does not verify");
  const row = JSON.parse(verBytes.toString("utf8")).mac;
  if (row.sha256 !== crypto.createHash("sha256").update(macZip).digest("hex")) fail("signed sha256 is not the zip's");
  ok("a site's publish: version.json signed, the Mac pack's sha256 in it");

  step = "hub";
  // The people service the hub asks who a token is (company-desk-hub-v1): op1 is on desk-hub-users.json, emp1 is not.
  const starts = [];
  const people = http.createServer((q, s) => {
    const c = [];
    q.on("data", (d) => c.push(d));
    q.on("end", () => {
      let b = {};
      try { b = JSON.parse(Buffer.concat(c).toString("utf8") || "{}"); } catch {}
      if (b.start) starts.push(b.token || b.login);
      const map = { [OP]: { login: "op1", server_desk: true }, [EMP]: { login: "emp1", server_desk: false } };
      const w = q.headers["x-desk-hub"] === secret ? map[b.token] : null;
      s.writeHead(w ? 200 : 401, { "Content-Type": "application/json" });
      s.end(JSON.stringify(w ? Object.assign({ ok: true }, w) : { ok: false }));
    });
  });
  await new Promise((r) => people.listen(0, "127.0.0.1", r));
  const port = await freePort();
  hub = spawn(process.execPath, [path.join(ROOT, "server", "desk_hub.js")], {
    env: Object.assign({}, process.env, { TDH_ROOT: rootDir, DESK_HUB_PORT: String(port), DESK_HUB_DIST: dist, DESK_HUB_LOG: "",
      DESK_HUB_PEOPLE: "http://127.0.0.1:" + people.address().port, DESK_HUB_DESKS: path.join(tmp, "desks"), DESK_HUB_WARM_HOUR: "99" }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let hubOut = "";
  hub.stdout.on("data", (d) => { hubOut += d; });
  hub.stderr.on("data", (d) => { hubOut += d; });
  for (let i = 0; i < 100 && !/DESK_HUB_LISTEN/.test(hubOut); i++) await new Promise((r) => setTimeout(r, 100));
  if (!/DESK_HUB_LISTEN/.test(hubOut)) fail("hub did not listen: " + hubOut.trim());

  const P = "/desk-hub/_hub/pack/";
  let r = await req(port, "GET", P + "version.json");
  if (r.status !== 401) fail("no token: " + r.status);
  r = await req(port, "GET", P + "CompanyDesk-mac.zip", "dsh_nobodyToken0123456789");
  if (r.status !== 401) fail("unknown token: " + r.status);
  r = await req(port, "GET", P + "CompanyDesk-mac.zip", EMP);
  if (r.status !== 403) fail("not on the server desk: " + r.status);
  ok("no token / unknown token → 401; signed in but not on desk-hub-users.json → 403");

  r = await req(port, "GET", P + "version.json", OP);
  if (r.status !== 200 || !r.body.equals(verBytes)) fail("version.json: " + r.status);
  if (!/^application\/json/.test(r.headers["content-type"] || "") || r.headers["cache-control"] !== "no-store") fail("version.json headers");
  const sig = await req(port, "GET", P + "version.sig", OP);
  if (sig.status !== 200 || !sig.body.equals(sigBytes)) fail("version.sig: " + sig.status);
  if (!crypto.verify(null, r.body, pub, Buffer.from(sig.body.toString("utf8").trim(), "base64"))) fail("what the hub sent does not verify");
  r = await req(port, "GET", P + "CompanyDesk-mac.zip", OP);
  if (r.status !== 200 || !r.body.equals(macZip) || Number(r.headers["content-length"]) !== macZip.length) fail("mac zip: " + r.status + " " + r.body.length);
  if (crypto.createHash("sha256").update(r.body).digest("hex") !== row.sha256) fail("mac zip sha256");
  r = await req(port, "HEAD", P + "CompanyDesk-mac.zip", OP);
  if (r.status !== 200 || Number(r.headers["content-length"]) !== macZip.length || r.body.length) fail("HEAD: " + r.status);
  ok("on the list: version.json, version.sig and CompanyDesk-mac.zip byte for byte; the signature verifies; HEAD has the size");

  for (const name of ["CompanyDesk-win.zip", "index.html", "TDHarness-Setup.exe", "%2e%2e%2fCompanyDesk-win.zip", "version.json%00", "", "sub/version.json"]) {
    r = await req(port, "GET", P + name, OP);
    if (r.status !== 404) fail(JSON.stringify(name) + " → " + r.status);
  }
  r = await req(port, "POST", P + "version.json", OP);
  if (r.status !== 405) fail("POST → " + r.status);
  ok("nothing else from the download folder (Windows pack, page, Setup, odd names → 404); POST → 405");
  if (starts.length) fail("a kernel start was asked for: " + starts.join(","));
  ok("serving the pack starts no one's desk on the server");

  fs.renameSync(path.join(dist, "CompanyDesk-mac.zip"), path.join(dist, "CompanyDesk-mac.zip.away"));
  r = await req(port, "GET", P + "CompanyDesk-mac.zip", OP);
  if (r.status !== 404) fail("unpublished zip → " + r.status);
  ok("no Mac pack published → 404");
  hub.kill();
  hub = null;
  people.close();

  step = "operator app";
  const pack = fs.readFileSync(path.join(SRC, "OperatorPack.swift"), "utf8");
  const ui = fs.readFileSync(path.join(SRC, "Operator.swift"), "utf8");
  const shell = fs.readFileSync(path.join(SRC, "CompanyDesk.release.swift"), "utf8");
  const build = fs.readFileSync(path.join(ROOT, "scripts", "build-operator-app.sh"), "utf8");
  const need = (text, what, list) => { for (const s of list) if (!text.includes(s)) fail(what + ": missing " + JSON.stringify(s)); };
  need(pack, "the way in", ['"https://\\(s.entry):\\(port)/desk-hub/_hub/pack/version.json"', '"https://\\(s.entry):\\(port)/desk-hub/_hub/pack/version.sig"',
    '"https://\\(s.entry):\\(port)/desk-hub/_hub/pack/" + zipName', 'req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")', ".dsh-company-rc8/gw.token"]);
  const code = pack.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  if (/\/client\//.test(code)) fail("the operator app asks /client/");
  ok("through the entry's /desk-hub/ (which it already passes), with this sign-in's token; never /client/");
  need(pack, "the certificate", ["SecPolicyCreateSSL(true, host as CFString)", "SecTrustSetAnchorCertificates(trust, anchors as CFArray)",
    "SecTrustSetAnchorCertificatesOnly(trust, true)", 'certs((cur as NSString).appendingPathComponent("company-ca.crt")), entry = certs(Op.ca(id))',
    "session(host: host, anchors: company + entry)", "kCFNetworkProxiesHTTPSEnable as String: false"]);
  ok("the certificate: the company root and the entry CA only, the site's name, no system proxy");
  need(pack, "the signature", ['signKey((cur as NSString).appendingPathComponent("pack-sign.pub"))', "key.isValidSignature(sig, for: ver)",
    '(row["file"] as? String ?? zipName) == zipName', "guard sha256(zip) == sha", "guard bytes <= 0 || size == bytes"]);
  // The Swift side reads the raw Ed25519 key out of the SPKI PEM pack-sign.js writes: the same 12 bytes in front.
  const der = crypto.createPublicKey(fs.readFileSync(path.join(sign, "pack-sign.pub"), "utf8")).export({ type: "spki", format: "der" });
  const prefix = (/let spki: \[UInt8\] = \[([^\]]+)\]/.exec(pack) || [])[1] || "";
  const want = Array.from(der.subarray(0, 12)).map((b) => "0x" + b.toString(16).padStart(2, "0")).join(", ");
  if (der.length !== 44 || prefix !== want) fail("pack-sign.pub is " + der.length + " bytes starting " + want + ", the app expects " + prefix);
  ok("signature: the old pack's pack-sign.pub over version.json as sent (as pack-verify.js); the zip's size and sha256 as signed");
  need(pack, "the import", ["Op.importPack(zip, into: tmpNext, sameAs: cur)", "guard mark(tmpNext) == want", "try fm.moveItem(atPath: tmpNext, toPath: nx)"]);
  need(pack, "importPack", ['if a != nil && a != b { throw Fail(why: "这不是同一家的安装包（公司根证书不一样），没有换。") }', 'login.contains("company-operator-entry-v1")']);
  need(pack, "the swap", ["renamex_np(nx, cur, UInt32(RENAME_SWAP)) == 0"]);
  ok("import: an operator-ready pack of the same company root, its mark the signed one, staged whole; the swap is one step");
  const open = ui.slice(ui.indexOf("  func open(_ id: String) {"), ui.indexOf("extension App {"));
  if (!(open.indexOf("OpUpdate.applyStaged(id)") > 0 && open.indexOf("OpUpdate.applyStaged(id)") < open.indexOf("app.operatorOpen(store.sites[i])"))) {
    fail("the staged pack is not put in place before the site starts");
  }
  if (!/"TDH_UPDATE_CHECK": "0"/.test(ui)) fail("the pack's own /client/ update check is not off through the entry");
  need(ui, "the watch", ["func operatorWatchUpdates()", "tokenPresent()", "OpUpdate.check(s)", "try? FileManager.default.removeItem(atPath: OpUpdate.next(id))"]);
  if (!build.includes('"$SRC/OperatorPack.swift"')) fail("build-operator-app.sh does not compile OperatorPack.swift");
  // company-operator-ats-v1: through a real entry (an IP, the site's name on the certificate) ATS refused before the
  // pinning ran; the operator app has ATS's default checks off, the staff app keeps them.
  if (!build.includes(`plutil -replace NSAppTransportSecurity -json '{"NSAllowsArbitraryLoads":true}' "$PL"`)) fail("the operator app keeps ATS's default checks: the entry's IP is refused (-1200)");
  const staffPlist = fs.readFileSync(path.join(ROOT, "desk", "mac-app", "Info.plist"), "utf8");
  if (!/<key>NSAllowsLocalNetworking<\/key>/.test(staffPlist) || /NSAllowsArbitraryLoads/.test(staffPlist)) fail("the staff app's ATS changed");
  ok("ATS: the operator's own pinning decides (the entry is an IP); the staff app's ATS as it was");
  ok("the app: the staged pack goes in before the site starts; checks after sign-in; a hand-picked pack drops a staged one");

  step = "employees";
  // Everything the operator app added to the shared shell sits inside #if TDH_OPERATOR.
  // A stack of the #if branches the line is in: true where that branch is the operator build's only.
  const stack = [];
  shell.split("\n").forEach((line, n) => {
    const t = line.trim();
    if (/^#if\b/.test(t)) { stack.push(/^#if TDH_OPERATOR\b/.test(t)); return; }
    if (/^#else\b/.test(t)) { stack.push(stack.pop() === true ? false : null); return; }
    if (/^#endif\b/.test(t)) { stack.pop(); return; }
    if (!stack.includes(true) && /\b(OpUpdate|OpSite|operatorWatchUpdates|opSite|opUpdate\w*|Op\.)/.test(line)) fail("shell line " + (n + 1) + " outside #if TDH_OPERATOR: " + t);
  });
  if (!/#if TDH_OPERATOR\n    operatorWatchUpdates\(\)\n#endif/.test(shell)) fail("the watch is not behind TDH_OPERATOR");
  ok("the employees' shell: nothing new outside #if TDH_OPERATOR");

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("OPERATOR_UPDATE_PROVE_OK=1");
  process.exit(0);
})().catch((e) => fail(e && e.stack || String(e)));
