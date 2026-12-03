#!/usr/bin/env node
// Proof for company-opencli-local-v1 (「教每一个用户安装openCLI」; the desks on the server use their person's own Chrome):
//   1. desk/pack/common/opencli-local.js: the extension copied to ~/TDH浏览器扩展/opencli (again only when its version
//      changes, over the same folder), the browser connection read from OpenCLI's doctor (2.x JSON and 1.x lines), one
//      command run with its exit code, and what a call from the server may run here (browser and site commands only;
//      not browser upload, plugin, external, or an external CLI such as docker).
//   2. desk/pack/common/opencli-remote.js against a stand-in hub: output and exit code as the person's computer gave
//      them; no relay there -> exit 3 and the hint.
//   3. The pieces around it: the relay asks for calls and answers the card; bin\opencli.cmd goes remote on a server
//      desk; the agent's tool and the 今天 card; publish fetches OpenCLI when a site never did.
// (The hub's queue is proved in `node server/desk_hub.js selftest`.) Prints OPENCLI_LOCAL_PROVE_OK=1.
"use strict";
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "opencli-local-"));
const ok = (m) => console.log("ok " + m);

// A stand-in OpenCLI package: dist/src/main.js answers doctor as FAKE_DOCTOR says, echoes anything else.
const pkg = path.join(tmp, "pkg");
fs.mkdirSync(path.join(pkg, "dist", "src"), { recursive: true });
fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "@jackwener/opencli", version: "2.0.3" }));
fs.writeFileSync(path.join(pkg, "cli-manifest.json"), JSON.stringify([{ site: "xiaohongshu", name: "search", access: "read" }, { site: "xiaohongshu", name: "download", access: "read" },
  { site: "xiaohongshu", name: "publish", access: "write" }, { site: "xiaohongshu", name: "delete-note", access: "write" }, { site: "xiaohongshu", name: "login", access: "write" },
  { site: "instagram", name: "user", access: "read" }, { site: "instagram", name: "like", access: "write" }]));
fs.writeFileSync(path.join(pkg, "dist", "src", "main.js"), [
  "const a = process.argv.slice(2);",
  "if (a[0] === 'doctor') {",
  "  const s = process.env.FAKE_DOCTOR || 'missing';",
  "  if (s === 'old') { console.log('Daemon: running\\nExtension: not connected'); process.exit(1); }",
  "  const d = { cliVersion: '2.0.3', extensionConnected: s !== 'missing', extensionOutdated: s === 'outdated', latestExtensionVersion: '1.0.27', extensionVersion: '1.0.27' };",
  "  console.log(JSON.stringify({ ok: true, data: d })); process.exit(0);",
  "}",
  "process.stdout.write('ARGS ' + JSON.stringify(a)); process.stderr.write('E'); process.exit(a[0] === 'fail' ? 7 : 0);",
].join("\n"));
const ext = path.join(tmp, "ext");
fs.mkdirSync(ext);
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify({ name: "OpenCLI", version: "1.0.27" }));
fs.writeFileSync(path.join(ext, "background.js"), "// v27");
const home = path.join(tmp, "home");
Object.assign(process.env, { TDH_OPENCLI_MAIN: path.join(pkg, "dist", "src", "main.js"), TDH_OPENCLI_EXT: ext, TDH_OPENCLI_HOME: home,
  // company-opencli-once-v1: not this computer's own Chrome and bridge (scripts/prove-opencli-once.mjs proves those parts).
  TDH_CHROME_RUNNING: "1", TDH_OPENCLI_DAEMON: "http://127.0.0.1:9", TDH_DEVICE_ID: "proof" });
const L = require(path.join(ROOT, "desk", "pack", "common", "opencli-local.js"));

(async () => {
  // 1a. the extension where a person can find it
  const h1 = L.extensionHome();
  const want = path.join(home, "TDH浏览器扩展", "opencli");
  assert.strictEqual(h1.dir, want);
  assert.ok(h1.copied && fs.readFileSync(path.join(want, "background.js"), "utf8") === "// v27", "copied there");
  assert.strictEqual(L.extensionHome().copied, false, "the same version is not copied again");
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify({ name: "OpenCLI", version: "1.0.28" }));
  fs.writeFileSync(path.join(ext, "background.js"), "// v28");
  const h2 = L.extensionHome();
  assert.ok(h2.copied && h2.dir === want && fs.readFileSync(path.join(want, "background.js"), "utf8") === "// v28", "a newer one over the same folder");
  ok("extension: ~/TDH浏览器扩展/opencli, copied again only on a new version, same folder");

  // 1b. the connection
  let st0;
  for (const [fake, state] of [["missing", "extension-missing"], ["connected", "connected"], ["outdated", "extension-outdated"], ["old", "extension-missing"]]) {
    process.env.FAKE_DOCTOR = fake;
    const st = await L.status();
    assert.strictEqual(st.state, state, fake + " -> " + JSON.stringify(st));
    assert.strictEqual(st.extensionDir, want, "the card and the agent name the folder");
    assert.strictEqual(st.ok, state === "connected");
  }
  ok("status: connected / extension-missing / extension-outdated, from 2.x JSON and 1.x lines");

  // 1c. one command, its exit code
  const r = await L.run(["fail", "x"], {});
  assert.ok(r.code === 7 && r.stdout === 'ARGS ["fail","x"]' && r.stderr === "E", JSON.stringify(r));
  ok("run: argv as given, exit code and both outputs");

  // 1d. what a call from the server may run here
  const allow = [["browser", "--session", "work", "open", "https://www.xiaohongshu.com"], ["xiaohongshu", "search", "户外婚礼"], ["--profile", "p1", "instagram", "user", "x"], ["doctor"], ["--version"],
    ["xiaohongshu", "login"], ["xiaohongshu", "--help"], ["xiaohongshu", "download", "abc", "--output", path.join(tmp, "dl")], ["xiaohongshu", "download", "abc", "--output", tmp]];
  const secret = path.join(tmp, "secret.txt");
  fs.writeFileSync(secret, "x");
  allow.push(["browser", "--session", "work", "screenshot", "--path", path.join(tmp, "new-shot.png")]);
  const deny = [["browser", "upload", "/etc/passwd"], ["--profile", "p", "browser", "upload", "x"], ["browser", "--session", "work", "upload", "x"],
    ["xiaohongshu", "publish", "--images", secret], ["xiaohongshu", "publish", "--images=" + secret],
    ["xiaohongshu", "publish", "--title", "x"], ["xiaohongshu", "delete-note", "1", "--execute"], ["instagram", "like", "u"], ["plugin", "install", "x"], ["external", "register", "x"], ["docker", "ps"], ["codex", "ask"], ["completion", "bash"], [], ["a\0b"]];
  for (const a of allow) assert.ok(L.remoteAllowed(a).ok, "allowed " + JSON.stringify(a));
  for (const a of deny) assert.ok(!L.remoteAllowed(a).ok, "refused " + JSON.stringify(a));
  ok("from the server: browser and a site's read commands (and its login page) only; not publish/delete/like, upload, a file of this computer, plugin, external, docker, codex");

  // 2. opencli-remote.js against a stand-in hub
  let mode = "ok";
  let sentCollect = null;
  const hub = http.createServer((req, res) => {
    const c = []; req.on("data", (x) => c.push(x));
    req.on("end", () => {
      const b = JSON.parse(Buffer.concat(c).toString() || "{}");
      assert.strictEqual(req.headers.authorization, "Bearer dsh_kernelToken0123456789", "as the desk's person");
      assert.strictEqual(req.url, "/desk-hub/_hub/local/run");
      if (mode === "none") { res.writeHead(409, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: false, error: "no-relay", hint: "你电脑上的 TDH 现在没开" })); return; }
      if (b.op === "status") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, code: 0, status: { state: "connected", extensionDir: "C:\\Users\\a\\TDH浏览器扩展\\opencli" } })); return; }
      if (mode === "files") { sentCollect = b.collect; res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, code: 0, stdout: "done", stderr: "", files: [{ name: "note/1.jpg", b64: Buffer.from("JPG1").toString("base64") }, { name: "../../evil.jpg", b64: "eA==" }] })); return; }
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, code: 5, stdout: "OUT " + b.argv.join(" "), stderr: "ERR" }));
    });
  });
  await new Promise((r2) => hub.listen(0, "127.0.0.1", r2));
  const env = Object.assign({}, process.env, { TDH_DESK_HUB: "http://127.0.0.1:" + hub.address().port + "/desk-hub", GROK_API_KEY: "dsh_kernelToken0123456789" });
  const remote = path.join(ROOT, "desk", "pack", "common", "opencli-remote.js");
  const runR = (args) => new Promise((resolve) => {
    const p = spawn(process.execPath, [remote, ...args], { env });
    let out = "", err = "";
    p.stdout.on("data", (x) => (out += x)); p.stderr.on("data", (x) => (err += x));
    p.on("close", (code) => resolve({ code, out, err }));
  });
  const a1 = await runR(["xiaohongshu", "search", "花艺"]);
  assert.ok(a1.code === 5 && a1.out === "OUT xiaohongshu search 花艺" && a1.err === "ERR", JSON.stringify(a1));
  const a2 = await runR(["--tdh-status"]);
  assert.ok(a2.code === 0 && JSON.parse(a2.out).state === "connected", JSON.stringify(a2));
  // company-opencli-collect-v1: a download comes back and is written under the folder asked for, nothing outside it.
  const dest = path.join(tmp, "server-share", "设计意向", "张三李四", "素材", "仪式区");
  mode = "files";
  const a4 = await runR(["xiaohongshu", "download", "https://www.xiaohongshu.com/explore/x?xsec_token=t", "--output", dest]);
  assert.ok(a4.code === 0 && /SAVED /.test(a4.out), JSON.stringify(a4));
  assert.ok(fs.existsSync(path.join(dest, "note", "1.jpg")) && fs.readFileSync(path.join(dest, "note", "1.jpg"), "utf8") === "JPG1", "written under the folder asked for");
  assert.ok(!fs.existsSync(path.join(tmp, "server-share", "evil.jpg")) && !fs.existsSync(path.join(dest, "..", "evil.jpg")), "a name with .. stays inside the folder");
  assert.ok(sentCollect === true, "asked the computer to send the files back");
  mode = "none";
  const a3 = await runR(["doctor"]);
  assert.ok(a3.code === 3 && /没开/.test(a3.err), JSON.stringify(a3));
  hub.close();
  ok("opencli-remote.js: the person's computer's output and exit code; no relay -> exit 3 and why");

  // 3. the pieces around it
  const src = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
  const relay = src("desk/pack/common/desk-hub-relay.js");
  for (const s of ['"/_hub/local/next"', '"/_hub/local/result"', "local.remoteAllowed(job.argv)", 'req.url === "/company/opencli/local"', "localLoop().catch"]) assert.ok(relay.includes(s), "relay: " + s);
  const cmd = src("desk/pack/win/bin/opencli.cmd");
  assert.ok(cmd.includes('@if defined TDH_DESK_HUB (set "TDH_OCL_ENTRY=%~dp0..\\opencli-remote.js")') && /^@"%~dp0\.\.\\node\\node\.exe" "%TDH_OCL_ENTRY%" %\*$/m.test(cmd.trim().split("\n").pop()), "opencli.cmd goes remote on a server desk; node runs last");
  assert.ok(!cmd.split("\n").filter((l) => !/^@rem\b/i.test(l)).some((l) => /exit \/b/i.test(l)), "no EXIT /B: it dropped node's exit code");
  assert.ok(!/^:/m.test(cmd) && !/[^\x09\x0a\x0d\x20-\x7e]/.test(cmd), "opencli.cmd: no labels, ASCII");
  const hubSrc = src("server/desk_hub.js");
  assert.ok(hubSrc.includes('TDH_DESK_HUB: "http://127.0.0.1:" + CFG.port + CFG.prefix'), "the hub tells its kernels where it is");
  const shell = src("desk/plugins/company-shell/lib/index.js");
  for (const s of ['if (serverDeskOpencli()) return path.join(deskInstallDir(), "opencli-remote.js");', 'path: "/company/opencli/local"', "guide: opencliInstallGuide(ext, process.platform)", 'status: "no-relay"']) assert.ok(shell.includes(s), "tool: " + s);
  const client = src("desk/plugins/company-shell/lib/client.js");
  for (const s of ["function BrowserCard()", 'fetch("/company/opencli/local"', '"X-TDH-Local": "1"', "React.createElement(BrowserCard, null)", "复制扩展页地址", "打开扩展文件夹", "让助手带我装"]) assert.ok(client.includes(s), "card: " + s);
  const pub = src("server/publish-site-update.ps1");
  assert.ok(pub.includes("company-opencli-fetch-auto-v1") && pub.includes("'fetch-opencli.ps1'"), "publish fetches OpenCLI once");
  assert.ok(!/[^\x09\x0a\x0d\x20-\x7e]/.test(pub), "publish-site-update.ps1 stays ASCII");
  ok("relay, opencli.cmd, hub, tool, 今天 card, publish");

  // 4. company-chrome-only-v1: pages the person is shown open in their Chrome; the sidebar browser is off.
  const fakeChrome = path.join(tmp, "Google Chrome.app");
  fs.mkdirSync(fakeChrome);
  process.env.TDH_CHROME_PATH = fakeChrome;
  assert.strictEqual(L.chromePath(), fakeChrome);
  assert.strictEqual(L.webUrl("javascript:alert(1)"), "");
  assert.strictEqual(L.webUrl("file:///etc/passwd"), "");
  assert.strictEqual(L.webUrl("https://u:p@x.com/"), "", "no credentials in a link");
  assert.strictEqual(L.webUrl("https://www.xiaohongshu.com/explore?q=婚礼"), "https://www.xiaohongshu.com/explore?q=%E5%A9%9A%E7%A4%BC");
  assert.ok(!L.openUrl("file:///etc/passwd").ok, "only web addresses are opened");
  st0 = await L.status();
  assert.strictEqual(st0.chrome, true, "status says Chrome is there");
  process.env.TDH_CHROME_PATH = path.join(tmp, "nope");
  assert.strictEqual((await L.status()).chrome, false, "and when it is not");
  for (const os2 of ["mac", "win"]) {
    const ov = src("desk/pack/" + os2 + "/home/profiles/web/overlay.yml");
    assert.ok(/- id: ui-sidebar-browser\n  disabled: true/.test(ov), os2 + " overlay: the sidebar browser is off");
  }
  for (const s of ["function installChromeLinks()", "window.open = function", 'fetch("/company/open-url"', "installChromeLinks();", '"安装 Chrome"', "从应用商店添加", "ildkmabpimmkaediidaifkhjpohdnifk"]) assert.ok(client.includes(s), "card/links: " + s);
  for (const s of ['path: "/company/open-url"', "openInPersonsChrome(url)", "chromeShown.add(url)", "lm.ensureChromeAtStart()", 'op === "install-chrome"']) assert.ok(shell.includes(s), "kernel: " + s);
  for (const s of ['req.url === "/company/open-url"', 'job.op === "open"', "local.ensureChromeAtStart()", 'op === "install-chrome"']) assert.ok(relay.includes(s), "relay: " + s);
  assert.ok(hubSrc.includes('b.op === "open"'), "hub: open");
  const lsrc = src("desk/pack/common/opencli-local.js");
  assert.ok(/O=Google LLC/.test(lsrc) && /TeamIdentifier=EQHXZ8M8AV/.test(lsrc), "only an installer signed by Google is run");
  ok("Chrome: found, web addresses only, the sidebar browser off, links and sidebar_open to the person's Chrome, signed install");

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("OPENCLI_LOCAL_PROVE_OK=1");
})().catch((e) => { console.error("OPENCLI_LOCAL_PROVE_FAIL", e && e.stack || e); process.exit(1); });
