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
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile, spawn } = require("child_process");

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
  const dst = path.join(String(process.env.TDH_OPENCLI_HOME || os.homedir()), HOME_DIR, "opencli");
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

async function status() {
  const home = (() => { try { return extensionHome(); } catch (e) { return { dir: "", version: "", copied: false, error: String(e.message || e) }; } })();
  const base = { platform: process.platform, cli: cliVersion(), extensionDir: home.dir, extensionVersion: home.version };
  if (!main()) return Object.assign(base, { ok: false, state: "no-opencli" });
  const r = await run(["doctor"], { timeoutMs: 30000 });
  const d = readDoctor(r);
  return Object.assign(base, d, { ok: d.state === "connected" });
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

module.exports = { status, extensionHome, reveal, run, remoteAllowed, readDoctor, main, bundledExtension, HOME_DIR };
