// company-opencli-local-v1 (the user, 2026-12-02: 「给TDH一个功能 教每一个用户安装openCLI」; for the people on the
// server desk: 「做本机中转」). OpenCLI on THIS computer: the copy this desk ships with (opencli/ next to this file, run
// on the desk's own Node), driving this person's own Chrome through the OpenCLI extension. Used by the desk's kernel
// (a desk on this computer) and by desk-hub-relay.js (a desk on the company server: its agent's OpenCLI calls come
// here through the hub and run on this computer).
//
//   status()        where the browser connection stands: connected / extension-missing / extension-outdated / no-opencli
//   extensionHome() the extension copied to a folder a person can find (~/TDH浏览器扩展/opencli), to load into Chrome
//   reveal()        that folder in Finder / Explorer
//   run(argv)       one OpenCLI command here
//   remoteAllowed() which commands the server's agent may run here (browser and site commands only)
//   chromePath() / openUrl(url) / installChrome()   company-chrome-only-v1: pages a person is shown open in their Chrome
//   reconnect() / warm() / wasConnected(account)      company-opencli-once-v1: a computer that was connected stays known
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { execFile, execFileSync, spawn } = require("child_process");

const ROOT = __dirname;
const MAIN = ["opencli", "node_modules", "@jackwener", "opencli", "dist", "src", "main.js"];
const HOME_DIR = "TDH浏览器扩展";

function main() {
  const forced = String(process.env.TDH_OPENCLI_MAIN || "").trim(); // proofs only
  if (forced) return fs.existsSync(forced) ? forced : "";
  const p = path.join(ROOT, ...MAIN);
  return fs.existsSync(p) ? p : "";
}
function bundledExtension() {
  const forced = String(process.env.TDH_OPENCLI_EXT || "").trim(); // proofs only
  const d = forced || path.join(ROOT, "opencli", "extension");
  return fs.existsSync(path.join(d, "manifest.json")) ? d : "";
}
function manifestVersion(dir) {
  try { return String(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")).version || ""); } catch { return ""; }
}
function cliVersion() {
  const m = main();
  if (!m) return "";
  try { return String(JSON.parse(fs.readFileSync(path.join(path.dirname(m), "..", "..", "package.json"), "utf8")).version || ""); } catch { return ""; }
}

// Chrome keeps an unpacked extension by its folder. The desk's own copy sits inside the app (on a Mac inside
// TDHarness.app, which a folder picker does not open), so it is copied to ~/TDH浏览器扩展/opencli: easy to pick, and
// the same folder on every update — a newer extension is copied over it and Chrome only needs its reload button.
function extensionHome() {
  const src = bundledExtension();
  // The person's real home: the operator app runs each site with HOME set to that site's own folder, which is not
  // where a person looks for 「TDH浏览器扩展」 (BIGDAY 2026-12-02: the card showed …/TDH运营/c-…/home/TDH浏览器扩展).
  let home = "";
  try { home = os.userInfo().homedir; } catch { home = os.homedir(); }
  const dst = path.join(String(process.env.TDH_OPENCLI_HOME || home), HOME_DIR, "opencli");
  if (!src) return { dir: fs.existsSync(path.join(dst, "manifest.json")) ? dst : "", version: manifestVersion(dst), copied: false };
  const want = manifestVersion(src);
  let copied = false;
  if (!fs.existsSync(path.join(dst, "manifest.json")) || manifestVersion(dst) !== want) {
    fs.mkdirSync(dst, { recursive: true });
    fs.cpSync(src, dst, { recursive: true, force: true });
    copied = true;
  }
  return { dir: dst, version: want, copied };
}

function run(argv, opts) {
  const o = opts || {};
  const m = main();
  if (!m) return Promise.resolve({ code: 127, stdout: "", stderr: "这台电脑上的 TDH 没有带 OpenCLI，请先更新 TDH。" });
  const timeout = Math.min(Math.max(Number(o.timeoutMs) || 120000, 5000), 300000);
  return new Promise((resolve) => {
    execFile(process.execPath, [m, ...argv.map(String)], {
      timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true, cwd: o.cwd || os.homedir(),
      env: Object.assign({}, process.env, { NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1" }),
    }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === "number" ? err.code : (err.killed ? 124 : 1)) : 0;
      resolve({ code, stdout: String(stdout || ""), stderr: String(stderr || "") + (err && err.killed ? "\n（超时，已停止）" : "") });
    });
  });
}

// OpenCLI 2.x answers doctor in JSON ({ ok, data: { extensionConnected, extensionOutdated, ... } }); 1.x printed lines.
function readDoctor(r) {
  let d = null;
  try { const j = JSON.parse(String(r.stdout || "").trim()); if (j && j.ok === true && j.data && typeof j.data === "object") d = j.data; } catch {}
  const text = String(r.stdout || "") + String(r.stderr || "");
  if (d) {
    if (d.extensionConnected === true && d.extensionOutdated === true) return { state: "extension-outdated", latest: String(d.latestExtensionVersion || "") };
    if (d.extensionConnected === true) return { state: "connected", extensionVersion: String(d.extensionVersion || "") };
    return { state: "extension-missing" };
  }
  if (/Extension:\s*(not connected|disconnected)|extension not connected/i.test(text)) return { state: "extension-missing" };
  if (/Extension:\s*connected/i.test(text)) return { state: "connected" };
  return { state: r.code === 0 ? "connected" : "error", log: text.slice(-600) };
}

// ---- company-opencli-once-v1 ------------------------------------------------------------------------------------
// The user (BIGDAY, 2026-12-03: 「opencli一个账号一台电脑能不能不要反复提示」): a Mac connected the day before showed the
// whole install card again after the day's releases. What happened there: Chrome was not open, and before that the
// bridge (OpenCLI's daemon on 127.0.0.1:19825) had been started anew; doctor only says 「extension not connected」, and
// that was read as 「not installed」. The extension does reconnect by itself once Chrome runs and the bridge is up (it
// retries at most every 15 s, and its alarm every 30 s), so:
//   - a bridge started a moment ago is given that time before anything is said (waitExtension);
//   - Chrome not running is its own state, chrome-closed (nothing to install: open Chrome);
//   - this account on this computer, once connected, is written down here (~/TDH浏览器扩展/.connected.json, keyed by a
//     hash of this computer's id and the account), and the card then says one quiet line instead of the steps.
const DAEMON = "http://127.0.0.1:19825";
const YOUNG_BRIDGE_S = 45;
function daemonUrl() { return String(process.env.TDH_OPENCLI_DAEMON || DAEMON).replace(/\/+$/, ""); } // proofs: a stand-in
// The bridge's own status (no command sent to the browser): { extensionConnected, uptime, ... } or null when not running.
function daemonStatus(timeoutMs) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(daemonUrl() + "/status"); } catch { resolve(null); return; }
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "GET", timeout: timeoutMs || 3000, headers: { "X-OpenCLI": "1" } }, (res) => {
      const c = [];
      res.on("data", (x) => c.push(x));
      res.on("end", () => { let j = null; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {} resolve(res.statusCode === 200 && j && j.ok !== false ? j : null); });
      res.on("error", () => resolve(null));
    });
    r.on("error", () => resolve(null));
    r.on("timeout", () => { r.destroy(); resolve(null); });
    r.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Wait for the extension to come back to the bridge: while the bridge is young (just started: the extension's retry
// has not come round yet), or for a while whatever its age (right after Chrome was opened). true once connected.
async function waitExtension(ms, anyAge) {
  const end = Date.now() + Math.max(0, Number(ms) || 0);
  const step = Math.max(200, Number(process.env.TDH_OPENCLI_WAIT_STEP_MS) || 1500);
  for (;;) {
    const s = await daemonStatus(2500);
    if (s && s.extensionConnected === true) return true;
    if (!s) { if (!anyAge) return false; }
    else if (!anyAge && Number(s.uptime) > YOUNG_BRIDGE_S) return false;
    if (Date.now() + step > end) return false;
    await sleep(step);
  }
}
// Is Chrome running on this computer? true / false, or null when it cannot be told.
function chromeRunning() {
  const forced = String(process.env.TDH_CHROME_RUNNING || "").trim(); // proofs only
  if (forced === "1" || forced === "0") return forced === "1";
  try {
    if (process.platform === "darwin") {
      try { execFileSync("/usr/bin/pgrep", ["-x", "Google Chrome"], { stdio: "ignore", timeout: 3000 }); return true; }
      catch (e) { return e && e.status === 1 ? false : null; }
    }
    if (process.platform === "win32") {
      const out = execFileSync("tasklist.exe", ["/FI", "IMAGENAME eq chrome.exe", "/NH", "/FO", "CSV"], { encoding: "utf8", timeout: 5000, windowsHide: true });
      return /"chrome\.exe"/i.test(out);
    }
  } catch {}
  return null;
}
// Chrome in the background (no window brought forward): its extension starts with it and finds the bridge. Only on the
// person's own click (「重试」) or a call of the person's assistant, never by itself.
function startChrome() {
  const chrome = chromePath();
  if (!chrome) return { ok: false, why: "no-chrome" };
  if (process.env.TDH_CHROME_RUNNING === "0" || process.env.TDH_CHROME_RUNNING === "1") return { ok: true, chrome: true, proof: true };
  const opt = { detached: true, stdio: "ignore", windowsHide: false };
  if (process.platform === "darwin") spawn("/usr/bin/open", ["-g", "-a", chrome], opt).on("error", () => {}).unref();
  else if (process.platform === "win32") spawn(chrome, ["--no-startup-window"], opt).on("error", () => {}).unref();
  else return { ok: false, why: "platform" };
  return { ok: true, chrome: true };
}

// This computer: a hash of its hardware id (IOPlatformUUID / MachineGuid), not the id itself; the host name if neither
// can be read. Same on every site and every TDH update, different on another computer.
let deviceCache = "";
function deviceKey() {
  if (deviceCache) return deviceCache;
  let id = String(process.env.TDH_DEVICE_ID || "").trim(); // proofs only
  try {
    if (!id && process.platform === "darwin") {
      const out = execFileSync("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { encoding: "utf8", timeout: 5000 });
      const m = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out);
      if (m) id = m[1];
    } else if (!id && process.platform === "win32") {
      const out = execFileSync("reg.exe", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], { encoding: "utf8", timeout: 5000, windowsHide: true });
      const m = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out);
      if (m) id = m[1];
    }
  } catch {}
  if (!id) id = "host:" + os.hostname();
  deviceCache = crypto.createHash("sha256").update("tdh-device|" + id).digest("hex").slice(0, 16);
  return deviceCache;
}
function realHome() {
  let home = "";
  try { home = os.userInfo().homedir; } catch { home = os.homedir(); }
  return String(process.env.TDH_OPENCLI_HOME || home);
}
function connectedFile() { return path.join(realHome(), HOME_DIR, ".connected.json"); }
function seenKey(account) {
  return crypto.createHash("sha256").update(deviceKey() + "|" + String(account || "").trim().toLowerCase()).digest("hex").slice(0, 24);
}
function readConnected() {
  try { const j = JSON.parse(fs.readFileSync(connectedFile(), "utf8")); return j && typeof j === "object" && j.seen && typeof j.seen === "object" ? j : { v: 1, seen: {} }; }
  catch { return { v: 1, seen: {} }; }
}
// { first, last } when this account was connected on this computer before; null when never.
function wasConnected(account) {
  const r = readConnected().seen[seenKey(account)];
  return r && typeof r === "object" ? r : null;
}
// Before this record existed (TDH up to 2026.12.03.2): OpenCLI's own note that its extension said hello on this computer
// (update-check.json, written by the bridge on each hello, under the home it was started in — the site's or the
// person's). It stands for the first account asked here once, while this computer has no record at all.
function openCliSawExtension() {
  const homes = process.env.TDH_OPENCLI_HOME ? [realHome()] : Array.from(new Set([os.homedir(), realHome()]));
  let at = 0;
  for (const h of homes) {
    try { at = Math.max(at, Number(JSON.parse(fs.readFileSync(path.join(h, ".opencli", "update-check.json"), "utf8")).extensionLastSeenAt) || 0); } catch {}
  }
  return at;
}
function seedFromOpenCli(account) {
  if (Object.keys(readConnected().seen).length) return null;
  const at = openCliSawExtension();
  return at ? markConnected(account, at) : null;
}
function markConnected(account, at) {
  const j = readConnected();
  const k = seenKey(account);
  const now = Number(at) || Date.now();
  const prev = j.seen[k] && typeof j.seen[k] === "object" ? j.seen[k] : null;
  // Written at most once a minute: status is asked often.
  if (prev && now - Number(prev.last || 0) < 60000) return prev;
  j.seen[k] = { first: prev && prev.first ? prev.first : now, last: now };
  try {
    const f = connectedFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const t = f + "." + process.pid + ".tmp";
    fs.writeFileSync(t, JSON.stringify(j));
    fs.renameSync(t, f);
  } catch {}
  return j.seen[k];
}

// opts: { account } whose record to read and write (site host + login, given by the relay or the desk);
// wait (default true): give a bridge that just started time for the extension to come back.
async function status(opts) {
  const o = opts || {};
  const account = String(o.account || "").slice(0, 300);
  const home = (() => { try { return extensionHome(); } catch (e) { return { dir: "", version: "", copied: false, error: String(e.message || e) }; } })();
  const before = wasConnected(account) || seedFromOpenCli(account);
  const base = { platform: process.platform, cli: cliVersion(), extensionDir: home.dir, extensionVersion: home.version,
    chrome: !!chromePath(), chromeInstall: chromeJob.state, chromeInstallWhy: chromeJob.why, known: !!before };
  if (!main()) return Object.assign(base, { ok: false, state: "no-opencli" });
  let d = readDoctor(await run(["doctor"], { timeoutMs: 30000 }));
  let waited = false;
  if (d.state === "extension-missing") {
    const running = chromeRunning();
    if (running === false && base.chrome) d = { state: "chrome-closed" };
    else if (o.wait !== false) {
      waited = true;
      if (await waitExtension(Number(o.waitMs) || 25000, !!o.anyAge)) d = readDoctor(await run(["doctor"], { timeoutMs: 30000 }));
    }
  }
  // Connected (or connected with an older extension): this account on this computer has the extension.
  let seen = before;
  if (d.state === "connected" || d.state === "extension-outdated") seen = markConnected(account);
  return Object.assign(base, d, { ok: d.state === "connected", known: !!seen, waited,
    firstConnectedAt: seen ? seen.first : 0, lastConnectedAt: seen ? seen.last : 0 });
}
// 「重试」: Chrome opened in the background when it is not running, then the extension is given time to come back.
async function reconnect(opts) {
  const o = opts || {};
  let started = null;
  if (chromeRunning() === false && chromePath()) {
    started = startChrome();
    // Opened just now: give it a few seconds before the first look.
    if (started.ok && !started.proof) await sleep(3000);
  }
  const st = await status(Object.assign({}, o, { wait: true, anyAge: true, waitMs: Number(o.waitMs) || 20000 }));
  if (started && started.ok && st.state === "chrome-closed") st.state = "extension-missing"; // opened, still not there
  return Object.assign(st, { chromeStarted: !!(started && started.ok) });
}
// At start (the relay, a desk on this computer): bring the bridge up so the extension finds it before anyone asks.
function warm() {
  if (!main() || process.env.TDH_OPENCLI_WARM === "0") return false;
  run(["doctor"], { timeoutMs: 30000 }).catch(() => {});
  return true;
}

function reveal() {
  const h = extensionHome();
  if (!h.dir) return { ok: false, why: "no-extension" };
  if (process.platform === "darwin") spawn("/usr/bin/open", ["-R", h.dir], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  else if (process.platform === "win32") spawn("explorer.exe", ['/select,"' + h.dir + '"'], { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).on("error", () => {}).unref();
  else return { ok: false, why: "platform" };
  return { ok: true, dir: h.dir };
}

// What the agent on the company server may run on this computer: the browser and the sites OpenCLI ships adapters for
// (its own cli-manifest.json) — nothing that installs, registers or starts other programs here (plugin, external, the
// external CLIs such as docker or gh, the desktop-app adapters such as codex or cursor), and no `browser upload`, which
// would send a file of this computer to a website on a server's word. Of a site's commands only those OpenCLI marks
// access "read" (search, note, download, saved…) and its login page: nothing that posts, deletes, comments, follows or
// likes on the person's accounts on a server's word (the user, 2026-12-02: 设计意向 needs 小红书 search, not posting).
const BUILTIN = new Set(["browser", "doctor", "list", "skills", "auth", "profile", "daemon"]);
let siteNames = null; // site -> Set of its read commands
function sites() {
  if (siteNames) return siteNames;
  siteNames = new Map();
  const m = main();
  if (!m) return siteNames;
  try {
    const rows = JSON.parse(fs.readFileSync(path.join(path.dirname(m), "..", "..", "cli-manifest.json"), "utf8"));
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || typeof r.site !== "string") continue;
      if (!siteNames.has(r.site)) siteNames.set(r.site, new Set());
      if (r.access === "read" && typeof r.name === "string") siteNames.get(r.site).add(r.name);
    }
  } catch {}
  return siteNames;
}
function remoteAllowed(argv) {
  if (!Array.isArray(argv) || argv.length > 64 || argv.some((a) => typeof a !== "string" || a.length > 4000 || a.includes("\0"))) return { ok: false, why: "bad-argv" };
  let first = "";
  let second = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--profile") { i++; continue; }
    if (a.startsWith("-")) { if (!first && (a === "-V" || a === "--version" || a === "-h" || a === "--help")) return { ok: true }; continue; }
    if (!first) first = a; else { second = a; break; }
  }
  if (!first) return { ok: false, why: "no-command" };
  // `browser upload` wherever it sits after the options (browser --session work upload …).
  if (first === "browser" && argv.slice(argv.indexOf("browser") + 1).includes("upload")) return { ok: false, why: "upload" };
  // No file of this computer named by the server (a site's publish with --images, an attachment): the agent there
  // cannot see this computer's files, and a page it read must not make it send one out. A new file to write, or a
    // folder to write into (download --output), is fine.
  for (const a of argv) {
    const v = a.startsWith("--") && a.includes("=") ? a.slice(a.indexOf("=") + 1) : a;
    if (/^(\/|~[\/\\]|\\\\|[A-Za-z]:[\\/])/.test(v) && v.length > 1) {
      const p = v.startsWith("~") ? path.join(os.homedir(), v.slice(2)) : v;
      try { if (fs.statSync(p).isFile()) return { ok: false, why: "local-file" }; } catch {}
    }
  }
  if (BUILTIN.has(first)) return { ok: true };
  const reads = sites().get(first);
  if (!reads) return { ok: false, why: "not-allowed " + first };
  if (!second || second === "login" || reads.has(second)) return { ok: true };
  return { ok: false, why: "write " + first + " " + second };
}

// ---- company-chrome-only-v1 -------------------------------------------------------------------------------------
// The user (2026-12-02): 「我要求不用内置浏览器 新用户默认下载chrome 并且链接默认打开chrome浏览器」「如果要让我查看 就默认让我打开
// chrome」. A page the person is shown opens in Chrome on this computer (their sign-ins live there, and OpenCLI drives
// it); without Chrome, the system's browser, while Chrome is fetched from Google and installed — only an installer
// signed by Google is run.
function chromePath() {
  const forced = String(process.env.TDH_CHROME_PATH || "").trim(); // proofs only
  if (forced) return fs.existsSync(forced) ? forced : "";
  const c = process.platform === "darwin"
    ? ["/Applications/Google Chrome.app", path.join(os.homedir(), "Applications", "Google Chrome.app")]
    : process.platform === "win32"
      ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, "Google", "Chrome", "Application", "chrome.exe"))
      : [];
  return c.find((p) => fs.existsSync(p)) || "";
}
function webUrl(u) {
  try { const x = new URL(String(u || "")); return (x.protocol === "http:" || x.protocol === "https:") && !x.username && !x.password ? x.href : ""; } catch { return ""; }
}
function openUrl(u) {
  const url = webUrl(u);
  if (!url) return { ok: false, why: "not-a-web-address" };
  const chrome = chromePath();
  const opt = { detached: true, stdio: "ignore", windowsHide: false };
  if (process.platform === "darwin") spawn("/usr/bin/open", chrome ? ["-a", chrome, url] : [url], opt).on("error", () => {}).unref();
  else if (process.platform === "win32") {
    if (chrome) spawn(chrome, [url], opt).on("error", () => {}).unref();
    else spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], opt).on("error", () => {}).unref();
  } else return { ok: false, why: "platform" };
  return { ok: true, chrome: !!chrome };
}
const CHROME_URL = {
  darwin: "https://dl.google.com/chrome/mac/universal/stable/GGRO/googlechrome.dmg",
  win32: "https://dl.google.com/chrome/install/ChromeStandaloneSetup64.exe",
};
const chromeJob = { state: "", why: "", at: 0 }; // "" | installing | done | failed
function sh(cmd, args, timeout) {
  return new Promise((resolve) => execFile(cmd, args, { timeout: timeout || 600000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    (err, out, errOut) => resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out: String(out || "") + String(errOut || "") })));
}
async function installChromeNow() {
  const url = String(process.env.TDH_CHROME_URL || CHROME_URL[process.platform] || "");
  if (!url) throw new Error("platform");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdh-chrome-"));
  const file = path.join(dir, process.platform === "darwin" ? "googlechrome.dmg" : "ChromeSetup.exe");
  try {
    const dl = process.platform === "win32"
      ? await sh("powershell.exe", ["-NoProfile", "-Command", "[Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing -Uri '" + url + "' -OutFile '" + file + "'"], 900000)
      : await sh("/usr/bin/curl", ["-fsSL", "--retry", "2", "-o", file, url], 900000);
    if (dl.code !== 0 || !fs.existsSync(file) || fs.statSync(file).size < 1024 * 1024) throw new Error("下载 Chrome 没成功（" + dl.out.trim().slice(-120) + "）");
    if (process.platform === "win32") {
      const sig = await sh("powershell.exe", ["-NoProfile", "-Command", "$s = Get-AuthenticodeSignature -LiteralPath '" + file + "'; $s.Status.ToString() + '|' + $s.SignerCertificate.Subject"], 60000);
      if (!/^Valid\|.*O=Google LLC/m.test(sig.out.trim())) throw new Error("安装包签名不是 Google 的，没有运行（" + sig.out.trim().slice(0, 120) + "）");
      const run = await sh(file, ["/silent", "/install"], 900000);
      if (!chromePath()) throw new Error("Chrome 安装程序结束了，但没找到 Chrome（" + run.code + "）");
    } else if (process.platform === "darwin") {
      const mnt = path.join(dir, "mnt");
      fs.mkdirSync(mnt);
      const at = await sh("/usr/bin/hdiutil", ["attach", "-nobrowse", "-readonly", "-mountpoint", mnt, file], 300000);
      if (at.code !== 0) throw new Error("打不开 Chrome 安装包（" + at.out.trim().slice(-120) + "）");
      try {
        const app = path.join(mnt, "Google Chrome.app");
        const sig = await sh("/usr/bin/codesign", ["-dv", "--verbose=2", app], 120000);
        const ok = await sh("/usr/bin/codesign", ["--verify", "--deep", "--strict", app], 300000);
        if (ok.code !== 0 || !/TeamIdentifier=EQHXZ8M8AV/.test(sig.out)) throw new Error("安装包签名不是 Google 的，没有安装");
        let dest = "/Applications";
        try { fs.accessSync(dest, fs.constants.W_OK); } catch { dest = path.join(os.homedir(), "Applications"); fs.mkdirSync(dest, { recursive: true }); }
        const cp = await sh("/usr/bin/ditto", [app, path.join(dest, "Google Chrome.app")], 600000);
        if (cp.code !== 0) throw new Error("复制 Chrome 没成功（" + cp.out.trim().slice(-120) + "）");
      } finally {
        await sh("/usr/bin/hdiutil", ["detach", "-quiet", mnt], 120000);
      }
    }
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
// Start once; status() reports it. A failure may be tried again after ten minutes (or by the card's button).
function installChrome(opts) {
  if (chromePath()) return { ok: true, state: "have" };
  if (chromeJob.state === "installing") return { ok: true, state: "installing" };
  if (chromeJob.state === "failed" && !(opts && opts.force) && Date.now() - chromeJob.at < 10 * 60 * 1000) return { ok: false, state: "failed", why: chromeJob.why };
  Object.assign(chromeJob, { state: "installing", why: "", at: Date.now() });
  installChromeNow().then(() => Object.assign(chromeJob, { state: "done", at: Date.now() }),
    (e) => Object.assign(chromeJob, { state: "failed", why: String((e && e.message) || e), at: Date.now() }));
  return { ok: true, state: "installing" };
}
// A new person (the user: 「新用户默认下载chrome」): when this desk starts and Chrome is not there, fetch it once.
function ensureChromeAtStart() {
  if (process.env.TDH_CHROME_AUTO === "0" || chromePath()) return { state: "have" };
  return installChrome();
}

module.exports = { status, extensionHome, reveal, run, remoteAllowed, readDoctor, main, bundledExtension, HOME_DIR,
  chromePath, openUrl, webUrl, installChrome, ensureChromeAtStart,
  reconnect, warm, wasConnected, markConnected, chromeRunning, deviceKey, daemonStatus, waitExtension, connectedFile };
