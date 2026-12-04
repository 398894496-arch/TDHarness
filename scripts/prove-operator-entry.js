#!/usr/bin/env node
// company-operator-entry-v1 的证明：运营版经网关入口连一家客户时，Mac 包里的三处开关做对了，员工的默认行为没变。
//
//   node scripts/prove-operator-entry.js        需要 openssl；结尾打印 OPERATOR_ENTRY_PROVE_OK=1
//
// 在本机起两个假的「入口」（HTTPS，127.0.0.1）：一个用入口 CA 签的证书，一个用来路不明的 CA 签的证书，再跑真的
// mac-resolve.js、mac-company-login.js、desk-hub-relay.js：
//   1. TDH_SITE_ADDR：站点名直接答入口地址（.local 和不是 .local 的名字都一样），不查别处。
//   2. 登录：有 TDH_ENTRY_CA 时校验证书。入口 CA 签的 → 登录成功；来路不明的 → 退出码 6、说「证书对不上」，
//      而且那台假入口一次登录请求都没收到（密码没发出去）；入口 CA 文件丢了 → 退出码 2。
//      没有 TDH_ENTRY_CA（员工的包）→ 和以前一样不校验。
//   3. 中转：有 TDH_ENTRY_CA 时认公司根证书和入口 CA，工作台页面能打开；没有它（员工）或证书来路不明 → 502。
//   4. start.command：TDH_UPDATE_CHECK=0 不查更新，TDH_SHARE=0 工作台模式下不挂共享盘。
//   5. company-employee-entry-v1（用户 2026-12-03：「改，走云入口」）：员工的包带了公司入口的 CA（vendor/entry-ca.crt）
//      时，不设变量中转也认它（离开公司地址换成入口照样连得上），登录也校验证书（来路不明的不发密码）；Windows 的
//      AppHost.cs 离开公司走入口（Host 头是站点名、证书按入口 CA 或公司根证书和站点名校验、中转 --connect 入口、
//      只用服务器上的工作台、不装隧道不挂共享盘），发布脚本只把入口地址和 CA 证书放进包（不带私钥）。
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const https = require("https");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const MAC = path.join(ROOT, "desk", "pack", "mac");
const COMMON = path.join(ROOT, "desk", "pack", "common");
const SITE = "tdh.test.local";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "op-entry-"));
let step = "";

function fail(why) {
  console.log("OPERATOR_ENTRY_PROVE_FAIL " + step + ": " + why);
  process.exit(1);
}
function ok(what) { console.log("ok " + what); }

function openssl(args) {
  const r = spawnSync("openssl", args, { cwd: tmp, encoding: "utf8" });
  if (r.status !== 0) fail("openssl " + args.join(" ") + ": " + (r.stderr || "").trim().split("\n").pop());
}
function makeCa(name) {
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=" + name,
    "-keyout", name + ".key", "-out", name + ".crt",
    "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);
}
function makeLeaf(name, ca) {
  openssl(["req", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=" + SITE, "-keyout", name + ".key", "-out", name + ".csr"]);
  fs.writeFileSync(path.join(tmp, name + ".ext"), "subjectAltName=DNS:" + SITE + "\nextendedKeyUsage=serverAuth\n");
  openssl(["x509", "-req", "-in", name + ".csr", "-CA", ca + ".crt", "-CAkey", ca + ".key", "-CAcreateserial",
    "-days", "2", "-extfile", name + ".ext", "-out", name + ".crt"]);
}
const file = (n) => path.join(tmp, n);

// The fake entry: sign-in and the desk hub, as the cloud entry passes them on.
function entry(certName) {
  const seen = { logins: 0, hub: 0 };
  const srv = https.createServer({ key: fs.readFileSync(file(certName + ".key")), cert: fs.readFileSync(file(certName + ".crt")) }, (req, res) => {
    if (req.method === "POST" && req.url === "/company/login") {
      seen.logins += 1;
      req.resume();
      req.on("end", () => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, gw_token: "tok-op-1", login: "op1", role: "admin", server_desk: true }));
      });
      return;
    }
    if (req.url.startsWith("/desk-hub/")) {
      seen.hub += 1;
      if (req.headers.authorization !== "Bearer tok-op-1") { res.writeHead(401); res.end("no token"); return; }
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end(req.url === "/desk-hub/_hub/status" ? "{\"ok\":true}" : "HUB-PAGE");
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port, seen })));
}

function run(script, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], { env: Object.assign({ PATH: process.env.PATH }, env), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (c) => { out += c; });
    child.stderr.on("data", (c) => { out += c; });
    const kill = setTimeout(() => child.kill("SIGKILL"), 30000);
    child.on("close", (code) => { clearTimeout(kill); resolve({ code, out }); });
  });
}

// The relay answers only Host 127.0.0.1:<its own --port>, so it gets a real free port, as start.command gives it.
function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function relay(sitePort, env) {
  const port = await freePort();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(pack, "desk-hub-relay.js"), "--site", "https://" + SITE + ":" + sitePort,
      "--port", String(port), "--token-file", path.join(rc, "gw.token"), "--ca", path.join(pack, "company-ca.crt")], {
      env: Object.assign({ PATH: process.env.PATH, NODE_OPTIONS: "--require " + path.join(pack, "mac-resolve.js") }, base, env),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const done = (port) => { resolve({ child, port, out }); };
    child.stdout.on("data", (c) => {
      out += c;
      const m = out.match(/RELAY_LISTEN=(\d+)/);
      if (m) done(Number(m[1]));
    });
    child.stderr.on("data", (c) => { out += c; });
    child.on("close", (code) => done(0, code));
    setTimeout(() => done(0), 10000);
  });
}

function get(port, p) {
  return new Promise((resolve) => {
    const r = http.get({ host: "127.0.0.1", port, path: p, headers: { host: "127.0.0.1:" + port }, timeout: 15000 }, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { b += d; });
      res.on("end", () => resolve({ status: res.statusCode, body: b }));
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", (e) => resolve({ status: 0, body: String(e.message) }));
  });
}

// The pack as a site renders it: these files beside the company root.
const pack = path.join(tmp, "pack");
const rc = path.join(tmp, "home", ".dsh-company-rc8");
const base = { HOME: path.join(tmp, "home"), TDH_RESOLVE_SITE: SITE, TDH_SITE_ADDR: "127.0.0.1" };

(async () => {
  step = "setup";
  for (const ca of ["companyca", "entryca", "rogueca"]) makeCa(ca);
  makeLeaf("entry", "entryca");
  makeLeaf("rogue", "rogueca");
  fs.mkdirSync(pack, { recursive: true });
  fs.mkdirSync(rc, { recursive: true });
  for (const [dir, n] of [[MAC, "mac-resolve.js"], [MAC, "mac-company-login.js"], [COMMON, "desk-hub-relay.js"]]) {
    fs.copyFileSync(path.join(dir, n), path.join(pack, n));
  }
  fs.copyFileSync(file("companyca.crt"), path.join(pack, "company-ca.crt"));
  const good = await entry("entry");
  const rogue = await entry("rogue");

  step = "resolve";
  for (const name of [SITE, "tdh.example"]) {
    const r = spawnSync(process.execPath, ["-e", "require('dns').lookup(process.argv[1], {family:4}, (e, a) => { console.log(e ? 'ERR ' + e.code : a); process.exit(0); })", name], {
      env: Object.assign({ PATH: process.env.PATH, NODE_OPTIONS: "--require " + path.join(pack, "mac-resolve.js") }, base, { TDH_RESOLVE_SITE: name, TDH_SITE_ADDR: "203.0.113.10" }),
      encoding: "utf8", timeout: 10000,
    });
    if ((r.stdout || "").trim() !== "203.0.113.10") fail(name + " resolved to " + JSON.stringify((r.stdout || r.stderr || "").trim()));
  }
  if (fs.existsSync(path.join(rc, "site-addr.json"))) fail("site-addr.json written with a fixed address");
  ok("TDH_SITE_ADDR answers the site name with the entry address (.local and not)");

  step = "login";
  const login = (port, extra) => run(path.join(pack, "mac-company-login.js"), Object.assign({}, base, {
    LOGIN_URL: "https://" + SITE + ":" + port + "/company/login", TOKFILE: path.join(rc, "gw.token"),
    LOGIN_MODE: "password", LOGIN_USER: "op1", LOGIN_PASS: "pw-not-real", LOGIN_REMEMBER: "0",
  }, extra));
  let r = await login(good.port, { TDH_ENTRY_CA: file("entryca.crt") });
  if (r.code !== 0) fail("entry-signed sign-in exit " + r.code + " " + r.out.trim());
  if (fs.readFileSync(path.join(rc, "gw.token"), "utf8").trim() !== "tok-op-1") fail("token not written");
  if (fs.readFileSync(path.join(rc, "server.desk"), "utf8").trim() !== "1") fail("server.desk not written");
  ok("sign-in through an entry its CA signed: verified, signed in");

  r = await login(rogue.port, { TDH_ENTRY_CA: file("entryca.crt") });
  if (r.code !== 6) fail("rogue certificate exit " + r.code + " (want 6) " + r.out.trim());
  if (!/HINT=入口的证书对不上/.test(r.out)) fail("rogue certificate: no hint " + r.out.trim());
  if (rogue.seen.logins !== 0) fail("the rogue entry received a sign-in");
  ok("a certificate from another CA: refused before the password leaves (exit 6, hint)");

  r = await login(good.port, { TDH_ENTRY_CA: file("missing.crt") });
  if (r.code !== 2) fail("missing entry CA exit " + r.code + " (want 2)");
  ok("entry CA file missing: refused (exit 2)");

  r = await login(rogue.port, {});
  if (r.code !== 0 || rogue.seen.logins !== 1) fail("employee default changed: exit " + r.code + " logins " + rogue.seen.logins);
  ok("without TDH_ENTRY_CA (an employee's pack) nothing changed");
  fs.writeFileSync(path.join(rc, "gw.token"), "tok-op-1\n");

  step = "relay";
  let rl = await relay(good.port, { TDH_ENTRY_CA: file("entryca.crt") });
  if (!rl.port) fail("relay did not listen: " + rl.out.trim());
  let g = await get(rl.port, "/");
  rl.child.kill();
  if (g.status !== 200 || g.body !== "HUB-PAGE") fail("through the entry: " + g.status + " " + g.body);
  ok("relay through the entry: the desk page opens");

  rl = await relay(good.port, {});
  if (!rl.port) fail("relay (no entry CA) did not listen: " + rl.out.trim());
  g = await get(rl.port, "/");
  rl.child.kill();
  if (g.status !== 502) fail("employee relay trusted the entry: " + g.status);
  ok("relay without TDH_ENTRY_CA trusts the company root only (502)");

  rl = await relay(rogue.port, { TDH_ENTRY_CA: file("entryca.crt") });
  g = await get(rl.port, "/");
  rl.child.kill();
  if (g.status !== 502) fail("relay accepted a rogue certificate: " + g.status);
  ok("relay with TDH_ENTRY_CA still refuses another CA (502)");

  rl = await relay(good.port, { TDH_ENTRY_CA: file("missing.crt") });
  if (rl.port) { rl.child.kill(); fail("relay started without its entry CA"); }
  ok("relay with a missing entry CA does not start");

  step = "employee entry";
  fs.mkdirSync(path.join(pack, "vendor"), { recursive: true });
  fs.copyFileSync(file("entryca.crt"), path.join(pack, "vendor", "entry-ca.crt"));
  rl = await relay(good.port, {});
  g = await get(rl.port, "/");
  rl.child.kill();
  if (g.status !== 200 || g.body !== "HUB-PAGE") fail("employee pack with vendor/entry-ca.crt, through the entry: " + g.status + " " + g.body);
  rl = await relay(rogue.port, {});
  g = await get(rl.port, "/");
  rl.child.kill();
  if (g.status !== 502) fail("employee relay accepted another CA: " + g.status);
  ok("an employee's pack with the entry's CA: the relay trusts it (and still no other CA)");
  const roguePw = rogue.seen.logins;
  r = await login(rogue.port, {});
  if (r.code !== 6 || rogue.seen.logins !== roguePw || !/HINT=入口的证书对不上/.test(r.out)) fail("employee sign-in sent to another CA: exit " + r.code + " " + r.out.trim());
  r = await login(good.port, {});
  if (r.code !== 0) fail("employee sign-in through the entry: exit " + r.code + " " + r.out.trim());
  ok("an employee's pack with the entry's CA: the sign-in checks the certificate (another CA gets no password)");
  fs.rmSync(path.join(pack, "vendor"), { recursive: true, force: true });

  step = "windows";
  const ah = fs.readFileSync(path.join(ROOT, "server", "AppHost.cs"), "utf8");
  for (const [re, what] of [
    [/internal static string EntryAddr\(\)[\s\S]{0,400}VendorPath\("company-entry\.txt"\)/, "EntryAddr reads vendor\\company-entry.txt"],
    [/internal static bool ViaEntry\(\)[\s\S]{0,400}var via = !OnCompanyNet\(\);/, "ViaEntry: the entry only when the company's network is not reached"],
    [/var req = SiteRequest\(Site\.LoginUrl \+ suffix\);/, "PostLoginJson through SiteRequest"],
    [/private static LoginHit PostSignIn\(string url, string body, string user\)\s*\{\s*var req = SiteRequest\(url\);/, "PostSignIn through SiteRequest"],
    [/b\.Host = EntryAddr\(\);[\s\S]{0,200}req\.Host = u\.IsDefaultPort \? u\.Host : u\.Host \+ ":" \+ u\.Port;[\s\S]{0,80}req\.ServerCertificateValidationCallback = EntryCertOk;/, "the entry's address, the site's name in Host, its own certificate check"],
    [/private static bool EntryCertOk\(/, "EntryCertOk"],
    [/hit\.ServerDesk \|\| env == "1" \|\| ViaEntry\(\)/, "the desk on the server through the entry"],
    [/if \(ViaEntry\(\)\) args \+= " --connect \\"" \+ EntryAddr\(\) \+ "\\"";/, "the relay dials the entry"],
    [/tunnel skip via-entry/, "no tunnel enrolment through the entry"],
    [/server-desk share skip via-entry/, "no share through the entry"],
    [/本地网络和公司入口都没连上/, "the words name the entry, not Tailscale"],
  ]) if (!re.test(ah)) fail("AppHost.cs: " + what);
  const cert = (ah.match(/private static bool EntryCertOk\([\s\S]*?\n    \}\n/) || [""])[0];
  for (const s of ['VendorPath("entry-ca.crt")', 'Path.Combine(Root, "company-ca.crt")', "X509VerificationFlags.AllowUnknownCertificateAuthority", "ExtraStore.Add",
    "string.Equals(r.Thumbprint, top.Thumbprint", "string.Equals(name, Site.Host", "return ok;"]) {
    if (cert.indexOf(s) < 0) fail("AppHost.cs EntryCertOk: " + s);
  }
  ok("Windows (AppHost.cs): away from the office the sign-in and the relay go to the entry, checked; at the office as before");
  const pub = fs.readFileSync(path.join(ROOT, "server", "publish-site-update.ps1"), "utf8");
  const blk = (pub.match(/# 2e\. company-employee-entry-v1[\s\S]*?Write-Output 'ENTRY_SKIP=no-entry'/) || [""])[0];
  if (!/Copy-Item -LiteralPath \$EntryTxt -Destination \(Join-Path \$es 'company-entry\.txt'\)/.test(blk) || !/Copy-Item -LiteralPath \$EntryCa -Destination \(Join-Path \$es 'entry-ca\.crt'\)/.test(blk)
    || !/put-zip --src \$zip --file \$es --name 'CompanyDesk\/vendor\/'/.test(blk) || /entry-ca\.key|--file \$EntryDir|--file 'D:\\dsh\\runtime\\entry-ca'/.test(blk)) {
    fail("publish: the entry's address and CA staged on their own into both packs' vendor/ (never the key)");
  }
  ok("publish: company-entry.txt and entry-ca.crt staged on their own into both packs (the key never)");

  step = "start.command";
  const sc = fs.readFileSync(path.join(MAC, "start.command"), "utf8");
  if (!/if \[ "\$\{TDH_UPDATE_CHECK:-1\}" != 0 \] && \[ -f "\$ROOT\/pack-update-check\.js" \]/.test(sc)) fail("update check not behind TDH_UPDATE_CHECK");
  if (!/if \[ "\$\{TDH_SHARE:-1\}" != 0 \] && \[ -x "\$ROOT\/mac-mount-company\.sh" \]; then bash "\$ROOT\/mac-mount-company\.sh" \|\| echo "MOUNT_FAIL=server-desk"/.test(sc)) {
    fail("server-desk share mount not behind TDH_SHARE");
  }
  ok("start.command: no update check, no share mount when the operator app says so");

  good.srv.close();
  rogue.srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("OPERATOR_ENTRY_PROVE_OK=1");
  process.exit(0);
})().catch((e) => fail(e && e.stack || String(e)));
