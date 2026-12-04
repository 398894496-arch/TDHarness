// company-desk-hub-v1: each person's desk kernel on this server, shared by their computer and their phone.
//
// The user, 2026-11-25: 「要做成微信那样手机和电脑同步」「每个人用自己的账号」「直接做完整版」. One kernel per person
// runs here (the web profile, the same desk the computers run today); every window of that person — the computer's
// desk window, the phone — is a client of it, so a question asked on one shows on the other as it happens (the
// kernel's API gateway streams the same events to every connected window; tested 2026-11-25: 6 s).
//
//   window (127.0.0.1 page) -> that device's own relay -> https://<site>:8443/desk-hub/... (Caddy) -> this hub (4197)
//     -> the person's kernel on 127.0.0.1:<port>
//
// The relay adds `Authorization: Bearer <the person's sign-in token>`; the page never holds it. This hub:
//   - checks the token with the people service (/company/desk-hub/who, loopback + this hub's secret) and that the
//     person is switched to the server desk (runtime/desk-hub-users.json);
//   - starts the person's kernel when it is not running: as the person's own Windows account (their share account,
//     whose folder rights the share already sets), at most two starts at a time (a start is seconds of CPU on this
//     4-core server; 14 at once held ERP at 5 s, load test 2026-11-25), its home under D:\dsh\desks\<login>, its chats
//     in the person's .dsh-desk (where the computers' chats already are), the company gateway over loopback;
//   - passes requests and WebSockets on, as if from the kernel's own loopback page (Host and Origin rewritten), and
//     hands the kernel's start token on the page's first GET / so the kernel sets its own browser cookie;
//   - leaves a kernel running while any window is connected, and for 12 hours after the last one went (tasks keep
//     running with no window open: the computer off, the phone locked).
//
//   node desk_hub.js            serve (DESK_HUB_PORT, default 4197, loopback; 4190 is the manufacturing API's)
//   node desk_hub.js selftest   the routing, the start queue and the proxying against a fake people service and kernel
"use strict";
const http = require("http");
const net = require("net");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");

const ROOT = process.env.TDH_ROOT || "D:\\dsh";
const runtimeDir = () => path.join(process.env.TDH_ROOT || ROOT, "runtime");
const CFG = {
  port: Number(process.env.DESK_HUB_PORT || 4197),
  people: process.env.DESK_HUB_PEOPLE || "http://127.0.0.1:4181",
  gateway: process.env.DESK_HUB_GATEWAY || "http://127.0.0.1:8450/v1",
  desks: process.env.DESK_HUB_DESKS || path.join(ROOT, "desks"),
  pack: process.env.DESK_HUB_PACK || "",
  runtimeRoot: path.join(ROOT, "desk-runtime"),
  dist: process.env.DESK_HUB_DIST || path.join(ROOT, "client-dist"),
  site: process.env.DESK_HUB_SITE || "https://tdharness.local:8443",
  skills: process.env.DESK_HUB_SKILLS || path.join(ROOT, "company", "_skills"),
  // The folder the dsh-company share is (setup-server.ps1). company-server-share-path-v1: the kernels here read the
  // share's own name (\\<host>\dsh-company\...) as this folder; the computers' relays map this folder back to the share.
  company: process.env.DESK_HUB_COMPANY || path.join(ROOT, "company"),
  prefix: "/desk-hub",
  localPollMs: 25000, // company-opencli-local-v1: a relay's wait for the next OpenCLI call of its person
  localSeenMs: 60000, // a relay that asked within this is there
  firstPort: Number(process.env.DESK_HUB_FIRST_PORT || 17900),
  maxStarts: 2,
  startTimeoutMs: 180000,
  idleMs: 12 * 3600 * 1000,
  newPackIdleMs: 10 * 60 * 1000, // company-desk-hub-new-pack-v1: nobody connected this long, a desk on an older pack restarts
  keepPacks: 5, // company-desk-hub-prune-v1: this many unpacked releases are kept, older ones are deleted
  // company-desk-hub-warm-v1 (the user, 2026-11-25: 「手机APP启动的时候就缓存热进程」「电脑端打开APP进程也都保持热进程」):
  // the kernels of everyone switched over are started before the working day and kept through it; a kernel is only
  // stopped outside these hours, 12 h after its last window went. A first answer then costs the model's own time only.
  warmHour: Number(process.env.DESK_HUB_WARM_HOUR || 7),
  workEndHour: Number(process.env.DESK_HUB_WORK_END_HOUR || 20),
  whoCacheMs: 60000,
};

// Run as a scheduled task there is no console: the lines also go to D:\dsh\logs\desk-hub.log (DESK_HUB_LOG).
const LOG_FILE = process.env.DESK_HUB_LOG || (process.platform === "win32" ? path.join(ROOT, "logs", "desk-hub.log") : "");
function log(...a) {
  const line = new Date().toISOString() + " " + a.join(" ") + "\n";
  process.stdout.write(line);
  if (LOG_FILE) { try { fs.appendFileSync(LOG_FILE, line); } catch {} }
}
function secret() {
  try { return fs.readFileSync(path.join(runtimeDir(), "desk-hub.token"), "utf8").trim(); } catch { return ""; }
}

// ---- who is asking ------------------------------------------------------------------------------------------------
const whoCache = new Map(); // token -> {at, who}
function postJson(base, p, body, headers, timeoutMs) {
  return new Promise((resolve) => {
    const u = new URL(p, base);
    const raw = Buffer.from(JSON.stringify(body || {}));
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "POST", timeout: timeoutMs || 15000,
      headers: Object.assign({ "Content-Type": "application/json", "Content-Length": raw.length }, headers || {}) }, (res) => {
      const c = []; res.on("data", (d) => c.push(d));
      res.on("end", () => { let j = {}; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {} resolve({ status: res.statusCode, json: j }); });
    });
    req.on("error", () => resolve({ status: 0, json: {} }));
    req.on("timeout", () => { req.destroy(); resolve({ status: 0, json: {} }); });
    req.end(raw);
  });
}
async function who(token, extra) {
  if (!/^dsh_[A-Za-z0-9_-]{16,200}$/.test(token || "")) return null;
  const hit = whoCache.get(token);
  if (!extra && hit && Date.now() - hit.at < CFG.whoCacheMs) return hit.who;
  const r = await postJson(CFG.people, "/company/desk-hub/who", Object.assign({ token }, extra || {}), { "X-Desk-Hub": secret() });
  const w = r.status === 200 && r.json && r.json.ok ? r.json : null;
  if (!extra) whoCache.set(token, { at: Date.now(), who: w });
  return w;
}
function bearer(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ""));
  return m ? m[1] : "";
}

// ---- kernels ------------------------------------------------------------------------------------------------------
// login -> { state: "starting"|"up"|"down", port, token, pid, ready: Promise, clients, lastSeen, user }
const desks = new Map();
let starting = 0;
const startQueue = [];
function slot() {
  if (starting < CFG.maxStarts) { starting++; return Promise.resolve(); }
  return new Promise((r) => startQueue.push(r));
}
function release() {
  const next = startQueue.shift();
  if (next) next(); else starting--;
}
function usedPorts() { return new Set([...desks.values()].filter((d) => d.state !== "down").map((d) => d.port)); }
// A port no kernel of ours holds and nothing else on this server listens on.
function portFree(p) {
  return new Promise((resolve) => {
    const t = net.createServer();
    t.once("error", () => resolve(false));
    t.listen(p, "127.0.0.1", () => t.close(() => resolve(true)));
  });
}
async function freePort() {
  const used = usedPorts();
  for (let p = CFG.firstPort; p < CFG.firstPort + 400; p++) if (!used.has(p) && (await portFree(p))) return p;
  throw new Error("no-port");
}
function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

// The launcher seam: on the server, the person's own Windows account (desk-hub-launch.exe); in the selftest, a stand-in.
let launcher = launchAsUser;

async function ensureDesk(w) {
  const cur = desks.get(w.login);
  if (cur && cur.state === "up" && alive(cur.pid)) return cur;
  if (cur && cur.state === "starting") return cur.ready;
  const d = { state: "starting", port: 0, token: "", pid: 0, clients: 0, lastSeen: Date.now(), user: w.smb_user || "" };
  desks.set(w.login, d);
  d.ready = (async () => {
    await slot();
    const t0 = Date.now();
    try {
      d.port = await freePort();
      const started = await launcher(w, d.port);
      Object.assign(d, started, { state: "up" });
      // company-desk-hub-new-pack-v1: which published pack this kernel runs (desk-runtime\<mark>\CompanyDesk).
      if (!d.packMark) d.packMark = CFG.pack ? path.basename(path.dirname(CFG.pack)) : "";
      await pinWorkspace(d.port, w.personal);
      log("DESK_UP", w.login, "port=" + d.port, "pid=" + d.pid, "ms=" + (Date.now() - t0));
      return d;
    } catch (e) {
      d.state = "down";
      log("DESK_START_FAIL", w.login, String((e && e.message) || e));
      throw e;
    } finally {
      release();
    }
  })();
  return d.ready;
}

// The desk's one workspace is the person's folder as THIS machine sees it. The computers wrote it as they see it
// (\\tdharness.local\dsh-company\emp-<login>, desk-lease.js ensureSeatWorkspaces); the kernel compares the row's path
// with the real path of its folder, so on the server that row matched nothing and the composer only said 「选择一个工作区
// 开始」. Rows for the same folder (by its last part) become one, its chats kept, the path the server's own.
function seatWorkspace(file, personal) {
  let ws = null;
  try { ws = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  if (!ws || typeof ws !== "object") ws = { unit: { name: "workspace", version: 2 } };
  if (!ws.global) ws.global = { initialized: true, workspaceIds: [], archivedSessionIds: [] };
  if (!Array.isArray(ws.global.workspaceIds)) ws.global.workspaceIds = [];
  if (!ws.tables) ws.tables = {};
  if (!ws.tables.workspaces) ws.tables.workspaces = {};
  const rows = ws.tables.workspaces;
  let real = personal;
  try { real = fs.realpathSync.native(personal); } catch {}
  const leaf = path.win32.basename(String(personal).replace(/[\\/]+$/, "")).toLowerCase();
  const mine = Object.keys(rows).filter((id) => {
    const p = String((rows[id] && rows[id].path) || "").replace(/[\\/]+$/, "");
    return p && path.win32.basename(p).toLowerCase() === leaf;
  });
  const now = new Date().toISOString();
  let keep = mine[0];
  if (!keep) {
    keep = "w-seat-" + Date.now().toString(36);
    rows[keep] = { path: real, title: "工作区", sessionIds: [], createdAt: now, updatedAt: now };
  }
  const sessions = new Set(rows[keep].sessionIds || []);
  for (const id of mine.slice(1)) {
    for (const sid of rows[id].sessionIds || []) sessions.add(sid);
    delete rows[id];
  }
  // One workspace only, the person's own folder (company-single-workspace-v1, as the computers' collapse-seats): any
  // other row (the old 团队 seat on the share's root) gives its chats to it and goes. With two, a new window (the
  // phone) asked 「选择一个工作区开始」 instead of opening the person's.
  for (const id of Object.keys(rows)) {
    if (id === keep) continue;
    for (const sid of (rows[id] && rows[id].sessionIds) || []) sessions.add(sid);
    delete rows[id];
  }
  Object.assign(rows[keep], { path: real, title: "工作区", sessionIds: [...sessions], updatedAt: now });
  ws.global.workspaceIds = [keep];
  const tmp = file + ".hub.tmp";
  fs.writeFileSync(tmp, JSON.stringify(ws, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

// The person's folder as the desk's one workspace, named 工作区 (what the computers' shell does after its start:
// AppHost.PinWorkspaces, company-single-workspace-v1). Without it the composer only says 「选择一个工作区开始」.
function kernelRpc(port, method, payload) {
  return new Promise((resolve) => {
    const raw = Buffer.from(JSON.stringify({ type: "client-request", rpcId: crypto.randomUUID(), method, payload }));
    const req = http.request({ hostname: "127.0.0.1", port, path: "/api/" + method, method: "POST", timeout: 15000,
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Length": raw.length, Host: "127.0.0.1:" + port } }, (res) => {
      const c = []; res.on("data", (x) => c.push(x));
      res.on("end", () => { let j = null; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {} resolve({ status: res.statusCode, json: j }); });
    });
    req.on("error", () => resolve({ status: 0, json: null }));
    req.on("timeout", () => { req.destroy(); resolve({ status: 0, json: null }); });
    req.end(raw);
  });
}
function findKey(o, key) {
  if (!o || typeof o !== "object") return "";
  if (typeof o[key] === "string") return o[key];
  for (const v of Object.values(o)) { const f = findKey(v, key); if (f) return f; }
  return "";
}
async function pinWorkspace(port, personal) {
  if (!personal) return;
  const r = await kernelRpc(port, "workspace.create", { path: personal });
  const id = findKey(r.json, "workspaceId");
  if (id) await kernelRpc(port, "workspace.rename", { workspaceId: id, title: "工作区" });
  log("WORKSPACE", "port=" + port, "status=" + r.status, id ? "pinned" : "no-id");
}

// Kernels a previous run of this hub started. company-desk-hub-adopt-v1 (the user's phone and Mac, 2026-11-26: every
// restart of this hub stopped everyone's desk under their hands — 「我又无法在手机端新建对话了」): a kernel that still
// answers is taken back as it is (its login from its folder, its port from its command line, its token from its
// out.log); only one that cannot be taken back, or a second one for the same person, is stopped.
function kernelAnswers(port) {
  return new Promise((resolve) => {
    const r = http.request({ hostname: "127.0.0.1", port, method: "GET", path: "/", headers: { host: "127.0.0.1:" + port }, timeout: 4000 }, (res) => { res.resume(); resolve(true); });
    r.on("error", () => resolve(false));
    r.on("timeout", () => { r.destroy(); resolve(false); });
    r.end();
  });
}
async function adoptOrphans() {
  if (process.platform !== "win32") return;
  const ps = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*\\desks\\*\\home\\profiles\\web\\overlay.yml*' } | ForEach-Object { [string]$_.ProcessId + '|' + $_.CommandLine }";
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 30000 });
  for (const line of String(r.stdout || "").split(/\r?\n/).filter(Boolean)) {
    const pid = Number(line.split("|")[0]);
    const cmd = line.slice(line.indexOf("|") + 1);
    const login = ((/[\\/]desks[\\/]([^\\/]+)[\\/]home[\\/]/i.exec(cmd) || [])[1] || "").toLowerCase();
    const port = Number((/--port\s+(\d+)/.exec(cmd) || [])[1] || 0);
    const packMark = ((/[\\/]desk-runtime[\\/]([0-9a-f]{8,64})[\\/]/i.exec(cmd) || [])[1] || "").toLowerCase();
    let token = "";
    if (login && port) {
      try {
        const t = fs.readFileSync(path.join(CFG.desks, login, "out.log"), "utf8");
        token = (new RegExp("dsh web: http://127\\.0\\.0\\.1:" + port + "/\\?token=([A-Za-z0-9_-]+)").exec(t) || [])[1] || "";
      } catch {}
    }
    if (pid && login && port && token && !desks.has(login) && await kernelAnswers(port)) {
      desks.set(login, { state: "up", port, token, pid, clients: 0, lastSeen: Date.now(), user: "", packMark });
      log("DESK_ADOPTED", login, "port=" + port, "pid=" + pid, "pack=" + (packMark.slice(0, 8) || "-"));
      continue;
    }
    if (pid) {
      spawnSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      log("ORPHAN_STOPPED", pid);
    }
  }
}

function stopDesk(login, why) {
  const d = desks.get(login);
  if (!d || d.state === "down") return;
  d.state = "down";
  if (d.pid) {
    if (process.platform === "win32") spawnSync("taskkill.exe", ["/PID", String(d.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else { try { process.kill(d.pid, "SIGTERM"); } catch {} }
  }
  log("DESK_STOP", login, why);
}

// ---- the desk program: the Windows pack this server publishes, unpacked once per release ---------------------------
// The Windows pack this server has published now (client-dist\version.json), "" when there is none.
function publishedMark() {
  let mark = "";
  try { mark = String(JSON.parse(fs.readFileSync(path.join(CFG.dist, "version.json"), "utf8")).win.mark || ""); } catch {}
  return /^[0-9a-f]{8,64}$/.test(mark) ? mark : "";
}

function ensurePack() {
  if (process.env.DESK_HUB_PACK) return process.env.DESK_HUB_PACK;
  const mark = publishedMark();
  if (!mark) throw new Error("no-published-pack");
  const dir = path.join(CFG.runtimeRoot, mark);
  const pack = path.join(dir, "CompanyDesk");
  if (!fs.existsSync(path.join(pack, "node", "node.exe"))) {
    const tmp = dir + ".unpacking-" + process.pid;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
    const r = spawnSync(tar, ["-xf", path.join(CFG.dist, "CompanyDesk-win.zip"), "-C", tmp], { stdio: "ignore", windowsHide: true, timeout: 600000 });
    if (r.status !== 0) throw new Error("unpack-failed");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
    log("PACK_UNPACKED", mark);
    prunePacks().catch(() => {});
  }
  CFG.pack = pack;
  return pack;
}

// company-desk-hub-prune-v1 (BIGDAY, the user, 2026-12-05: 「以后每一次发版 保留5个版本 其他更老的版本直接删除」): every
// release left its unpacked pack behind (a gigabyte each; 44 of them after three days). Once a new one is unpacked, the
// newest CFG.keepPacks stay and the older ones are deleted, never the published one and never one a desk still runs on.
// Half-unpacked folders of another run go too. Returns the names deleted.
async function prunePacks() {
  let names = [];
  try { names = fs.readdirSync(CFG.runtimeRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const live = new Set([publishedMark()]);
  for (const d of desks.values()) if (d.state !== "down" && d.packMark) live.add(String(d.packMark).toLowerCase());
  const packs = [];
  const gone = [];
  for (const n of names) {
    if (/^[0-9a-f]{8,64}$/.test(n)) {
      let at = 0;
      try { at = fs.statSync(path.join(CFG.runtimeRoot, n)).mtimeMs; } catch {}
      packs.push({ n, at });
    } else if (/^[0-9a-f]{8,64}\.unpacking-\d+$/.test(n) && !n.endsWith("-" + process.pid)) gone.push(n);
  }
  packs.sort((a, b) => b.at - a.at);
  packs.slice(Math.max(1, CFG.keepPacks)).forEach((p) => { if (!live.has(p.n)) gone.push(p.n); });
  const done = [];
  for (const n of gone) {
    try {
      await fs.promises.rm(path.join(CFG.runtimeRoot, n), { recursive: true, force: true, maxRetries: 2 });
      done.push(n);
    } catch (e) { log("PACK_PRUNE_FAILED", n, e && e.code ? e.code : "error"); }
  }
  if (done.length) log("PACK_PRUNED", done.length, "kept=" + (names.length - done.length));
  return done;
}

// The site's models and default as the gateway gives them to this person (the computers' model sync does the same).
function fetchModels(token) {
  return new Promise((resolve) => {
    const u = new URL(CFG.gateway.replace(/\/$/, "") + "/company-models");
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, timeout: 15000, headers: { Authorization: "Bearer " + token } }, (res) => {
      const c = []; res.on("data", (d) => c.push(d));
      res.on("end", () => {
        let j = {}; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {}
        const models = (Array.isArray(j.models) ? j.models : []).filter((m) => m && /^[A-Za-z0-9._:-]{1,80}$/.test(m.id || ""))
          .map((m) => ({ id: m.id, efforts: (m.efforts || []).filter((e) => /^[a-z]{2,10}$/.test(e)), context: Number(m.context) || 256000 }));
        resolve({ models, def: j.default || {} });
      });
    });
    req.on("error", () => resolve({ models: [], def: {} }));
    req.on("timeout", () => { req.destroy(); resolve({ models: [], def: {} }); });
  });
}

// ---- the person's desk home on this server ----------------------------------------------------------------------
function yamlPath(p) { return JSON.stringify(String(p).replace(/\\/g, "/")); }
// company-desk-hub-skills-v1 (BIGDAY, 2026-12-03: 「这不是设计意向！！！你不是都优化了吗？」): a server desk's skill catalog
// was the company's _skills alone (one site skill), so none of the pack's skills reached its agent — not company-web,
// not the industry ones (wedding-design-intent): it made its own PDF its own way. A computer's desk builds a cache at
// boot (sync-skills.js): the pack's skills with the site's _skills laid over them, a site skill replacing the bundled
// one of the same name; .replace-bundled in _skills keeps only the site's. The same here, per person, at each start.
// Where: the session's own skill row reads <home directory>/.dsh-company-rc8/skills (patches/lib/preset-patch-layout.js,
// the place start.command / start.ps1 build it), and a server desk's home directory is <base>\profile (USERPROFILE).
// The overlay's row is pointed there too; built anywhere else the session saw no skill at all (「skill … is unknown」).
function deskSkills(base) {
  const seed = CFG.pack ? path.join(CFG.pack, "skills") : "";
  const share = CFG.skills;
  const skillsIn = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(d, e.name, "SKILL.md"))).map((e) => e.name); } catch { return []; } };
  const fromSeed = skillsIn(seed);
  const fromShare = skillsIn(share);
  const onlyShare = fromShare.length > 0 && fs.existsSync(path.join(share, ".replace-bundled"));
  if (!fromSeed.length || onlyShare) return share;
  const cache = path.join(base, "profile", ".dsh-company-rc8", "skills");
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  const next = cache + ".next";
  fs.rmSync(next, { recursive: true, force: true });
  fs.mkdirSync(next, { recursive: true });
  for (const n of fromSeed) fs.cpSync(path.join(seed, n), path.join(next, n), { recursive: true });
  for (const n of fromShare) { fs.rmSync(path.join(next, n), { recursive: true, force: true }); fs.cpSync(path.join(share, n), path.join(next, n), { recursive: true }); }
  try { fs.rmSync(cache, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); fs.renameSync(next, cache); }
  catch { fs.cpSync(next, cache, { recursive: true, force: true }); fs.rmSync(next, { recursive: true, force: true }); }
  return cache;
}
function prepareHome(w) {
  const base = path.join(CFG.desks, w.login);
  const home = path.join(base, "home");
  const profile = path.join(base, "profile");
  const work = w.personal;
  if (!work || !fs.existsSync(work)) throw new Error("no-personal-folder");
  const roam = path.join(work, ".dsh-desk");
  fs.mkdirSync(path.join(roam, "sessions"), { recursive: true });
  fs.mkdirSync(path.join(roam, "storages"), { recursive: true });
  seatWorkspace(path.join(roam, "storages", "workspace.json"), work);
  if (!fs.existsSync(path.join(home, "profiles", "web", "overlay.yml"))) {
    fs.mkdirSync(base, { recursive: true });
    fs.cpSync(path.join(CFG.pack, "home"), home, { recursive: true });
  }
  // company-desk-home-refresh-v1 (2026-11-26): the person's home was copied from the pack once, the first time, and never
  // again, so every published fix to the desk's plugins (profiles/web/node_modules) stopped at the pack: the server desks
  // ran the plugins of their first day (the sidebar of 2026-10-07; 「无法下载」). On a new pack its plugins, their
  // package.json and the overlay template replace the person's (the overlay is rewritten below as on every start); the
  // person's own things there (cordis.yml, the attachments, the sign-in) stay.
  const packMark = path.basename(path.dirname(CFG.pack));
  const markFile = path.join(home, ".pack-mark");
  let hadMark = "";
  try { hadMark = fs.readFileSync(markFile, "utf8").trim(); } catch {}
  if (hadMark !== packMark) {
    const src = path.join(CFG.pack, "home", "profiles", "web");
    const dst = path.join(home, "profiles", "web");
    if (fs.existsSync(path.join(src, "node_modules"))) {
      const old = path.join(dst, "node_modules.old-" + Date.now().toString(36));
      try { fs.renameSync(path.join(dst, "node_modules"), old); } catch {}
      fs.cpSync(path.join(src, "node_modules"), path.join(dst, "node_modules"), { recursive: true });
      fs.rmSync(old, { recursive: true, force: true });
    }
    for (const f of ["package.json", "overlay.yml"]) {
      if (fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(dst, f));
    }
    fs.writeFileSync(markFile, packMark);
    log("HOME_REFRESHED", w.login, (hadMark || "-") + "->" + packMark);
  }
  // The overlay: the chats where the computers keep them, the company skills on this server's own disk.
  const ov = path.join(home, "profiles", "web", "overlay.yml");
  let t = fs.readFileSync(ov, "utf8");
  const skills = deskSkills(base);
  log("DESK_SKILLS", w.login, skills === CFG.skills ? "site-only" : fs.readdirSync(skills).length + " in " + skills);
  t = t.replace(/__DESK_SKILLS__/g, String(skills).replace(/\\/g, "/"));
  t = t.replace(/(^|\n)- id: session-persistence-jsonl\n(?:  .*\n)*/m, "$1").replace(/(^|\n)- id: storage-json\n(?:  .*\n)*/m, "$1");
  const block = "- id: session-persistence-jsonl\n  config:\n    root: " + yamlPath(path.join(roam, "sessions")) + "\n" +
    "- id: storage-json\n  config:\n    root: " + yamlPath(path.join(roam, "storages")) + "\n";
  const i = t.indexOf("- id: ");
  if (i < 0) throw new Error("overlay-no-rows");
  fs.writeFileSync(ov, t.slice(0, i) + block + t.slice(i));
  // The person's own settings patch: the company gateway over loopback, the site's models and default, the preview
  // notice already acknowledged (a server desk has nobody to click it the first time).
  const patch = path.join(home, "profiles", "web", "cordis.patch.yml");
  fs.writeFileSync(patch, userPatch(w.models || [], w.default_model || {}));
  // What the company plugins read from the signed-in person's ~/.dsh-company-rc8 (USERPROFILE points here).
  const rc = path.join(profile, ".dsh-company-rc8");
  fs.mkdirSync(rc, { recursive: true });
  const put = (n, v) => fs.writeFileSync(path.join(rc, n), String(v || "") + "\n");
  put("gw.token", w.kernel_token);
  put("login.name", w.login);
  put("login.role", w.role);
  put("site.login", w.site || "");
  put("work.personal", w.personal);
  put("work.org", w.org || "");
  if (!fs.existsSync(path.join(rc, "device.id"))) put("device.id", "server-" + w.login);
  return { base, home, profile, work, overlay: ov, skills };
}

function userPatch(models, def) {
  const list = (models.length ? models : [{ id: def.model || "gpt-6.2-sol", efforts: ["low", "medium", "high"] }]);
  const rows = list.map((m) => {
    const eff = (m.efforts && m.efforts.length ? m.efforts : ["high"]).map((e) => "              " + e + ": " + e).join("\n");
    return "          - id: " + m.id + "\n            name: " + m.id + "\n            contextWindow: " + (m.context || 256000) +
      "\n            input: [text]\n            reasoningEfforts:\n" + eff;
  }).join("\n");
  return "# company-desk-hub-v1: written by the hub at each start.\n" +
    "- id: llm-pi-ai\n  config:\n    providers:\n      office:\n        displayName: TDHarness\n        apiKeyEnv: GROK_API_KEY\n" +
    "        api: openai-completions\n        baseURL: " + CFG.gateway + "\n        reasoning: high\n        compat:\n" +
    "          supportsStore: false\n          supportsDeveloperRole: false\n          supportsReasoningEffort: true\n" +
    "          supportsUsageInStreaming: true\n        models:\n" + rows + "\n" +
    "- id: agent-default-model\n  name: \"@deepseek-ai/dsh-agent-default-model\"\n  config:\n    provider: office\n" +
    "    model: " + (def.model || list[0].id) + "\n    reasoningEffort: " + (def.effort || "high") + "\n" +
    "- id: ui-settings-general\n  name: \"@deepseek-ai/dsh-client-ui-settings-general\"\n  config:\n    welcomeNoticeVersion: 2026-09-28.1\n" +
    // The user, 2026-11-25: 「两边同时在一个会话里发消息，默认做成插话」. Enter while the agent runs steers the running turn
    // (the kernel's own default queues it as the next turn).
    "- id: ui-conversation\n  name: \"@deepseek-ai/dsh-client-ui-conversation\"\n  config:\n    busyEnter: steer\n";
}

// The kernel as the person: desk-hub-launch.exe (CreateProcessWithLogonW) with the password on stdin, never on a
// command line. It prints the started process id; the kernel's own lines go to out.log in the person's desk folder.
async function launchAsUser(w, port) {
  if (!w.smb_user || !w.smb_pass) throw new Error("no-account");
  ensurePack();
  const m = await fetchModels(w.kernel_token);
  const p = prepareHome(Object.assign({}, w, { models: m.models, default_model: m.def, site: CFG.site }));
  const node = path.join(CFG.pack, "node", "node.exe");
  let bin = path.join(CFG.pack, "prefix", "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
  if (!fs.existsSync(bin)) bin = path.join(CFG.pack, "prefix", "lib", "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
  const shim = path.join(CFG.pack, "win-junction-shim.cjs");
  const out = path.join(p.base, "out.log"), err = path.join(p.base, "err.log");
  for (const f of [out, err]) { try { fs.renameSync(f, f + ".prev"); } catch {} }
  // The person's account may write only its own desk folder here (and its folders on the share, as always).
  spawnSync("icacls.exe", [p.base, "/grant", w.smb_user + ":(OI)(CI)M", "/T", "/C", "/Q"], { stdio: "ignore", windowsHide: true });
  const env = {
    DSH_HOME: p.home, USERPROFILE: p.profile, HOME: p.profile, GROK_API_KEY: w.kernel_token,
    DSH_PERMISSION_MODE: "workspace-write", NODE_EXTRA_CA_CERTS: path.join(CFG.pack, "company-ca.crt"),
    NO_PROXY: "localhost,127.0.0.1", TDH_SERVER_DESK: "1", TDH_COMPANY_LOCAL: CFG.company,
    // company-opencli-local-v1: the kernel's `opencli` (bin\opencli.cmd, opencli-remote.js) goes here, to its person's own computer.
    TDH_DESK_HUB: "http://127.0.0.1:" + CFG.port + CFG.prefix,
  };
  const args = ["--require", shim, bin, "--profile", "web", "--patch", p.overlay, "--host", "127.0.0.1", "--port", String(port),
    "--no-open", "--trusted-host", "127.0.0.1", "--trusted-host", "localhost"];
  const job = { user: w.smb_user, password: w.smb_pass, exe: node, args, cwd: p.work, env, stdout: out, stderr: err };
  const r = spawnSync(path.join(__dirname, "desk-hub-launch.exe"), [], { input: JSON.stringify(job), encoding: "utf8", windowsHide: true, timeout: 60000 });
  const pid = Number((/PID=(\d+)/.exec(r.stdout || "") || [])[1] || 0);
  if (!pid) throw new Error("launch-failed " + String(r.stdout || "").trim() + " " + String(r.stderr || "").trim());
  const token = await waitToken(out, port, pid);
  return { pid, token };
}

async function waitToken(file, port, pid) {
  const end = Date.now() + CFG.startTimeoutMs;
  const re = new RegExp("dsh web: http://127\\.0\\.0\\.1:" + port + "/\\?token=([A-Za-z0-9_-]+)");
  while (Date.now() < end) {
    let t = "";
    try { t = fs.readFileSync(file, "utf8"); } catch {}
    const m = re.exec(t);
    if (m) return m[1];
    if (pid && !alive(pid)) throw new Error("kernel-exited");
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("kernel-start-timeout");
}

// ---- passing on ---------------------------------------------------------------------------------------------------
const HOP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "trailer", "authorization", "host", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "via", "x-desk-device"]);
function upstreamHeaders(req, d) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) h[k] = v;
  h.host = "127.0.0.1:" + d.port;
  if (h.origin) h.origin = "http://127.0.0.1:" + d.port;
  if (h.referer) { try { const r = new URL(h.referer); h.referer = "http://127.0.0.1:" + d.port + r.pathname + r.search; } catch { delete h.referer; } }
  return h;
}
// company-desk-hub-chat-v1 (the user's Mac, 2026-11-26: 「电脑客户端的聊天界面我直接打不开了」): the chat column is a page
// the kernel's own chat relay serves on ITS loopback (http://127.0.0.1:<port>/chat/?k=…). With the kernel here, that
// address on the person's computer is nothing. So the hub tells the page a path instead (/chat/?k=…, beside the desk's
// own) and passes /chat/, /v0/ and /tdh/ — requests and the chat's WebSocket — to that relay as if from its own page.
const isChatPath = (p) => /^\/(chat|v0|tdh)(\/|$)/.test(p);
function chatHeaders(req, port) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) h[k] = v;
  h.host = "127.0.0.1:" + port;
  if (h.origin) h.origin = "http://127.0.0.1:" + port;
  if (h.referer) { try { const r = new URL(h.referer); h.referer = "http://127.0.0.1:" + port + r.pathname + r.search; } catch { delete h.referer; } }
  return h;
}
// company-old-webview-v1: the pages a phone or a computer opens (the desk's own, the chat's) get desk-polyfills.js in
// front of their scripts, for a WebView older than what they are written for (an Android phone's Chrome 114).
let polyfillTag = null;
function polyfills() {
  if (polyfillTag === null) {
    try { polyfillTag = Buffer.from("<script>" + fs.readFileSync(path.join(__dirname, "desk-polyfills.js"), "utf8").replace(/<\/script/gi, "<\\/script") + "</script>"); }
    catch { polyfillTag = Buffer.alloc(0); }
  }
  return polyfillTag;
}
const isPageRequest = (req, p) => req.method === "GET" && (p === "/" || p === "/index.html" || p === "/chat/" || p === "/chat/index.html");
// A page answer with the polyfills put first in its head; anything else (not HTML, compressed, an error) as it came.
function answerPage(ures, res, h) {
  const type = String(h["content-type"] || "");
  if (ures.statusCode !== 200 || !/text\/html/i.test(type) || h["content-encoding"] || !polyfills().length) {
    res.writeHead(ures.statusCode || 502, h);
    ures.pipe(res);
    return;
  }
  const chunks = [];
  ures.on("data", (c) => chunks.push(c));
  ures.on("error", () => res.destroy());
  ures.on("end", () => {
    const html = Buffer.concat(chunks);
    const at = /<head[^>]*>/i.exec(html.toString("latin1"));
    const cut = at ? at.index + at[0].length : 0;
    const body = Buffer.concat([html.subarray(0, cut), polyfills(), html.subarray(cut)]);
    delete h["transfer-encoding"];
    h["content-length"] = String(body.length);
    res.writeHead(200, h);
    res.end(body);
  });
}
function kernelGet(d, pathName) {
  return new Promise((resolve) => {
    const r = http.request({ hostname: "127.0.0.1", port: d.port, method: "GET", path: withKernelToken(pathName, "", d, "GET"),
      headers: { host: "127.0.0.1:" + d.port, accept: "application/json" }, timeout: 20000 }, (res) => {
      const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(c) }));
    });
    r.on("error", () => resolve({ status: 0, body: Buffer.alloc(0) }));
    r.on("timeout", () => { r.destroy(); resolve({ status: 0, body: Buffer.alloc(0) }); });
    r.end();
  });
}
async function chatWhere(d) {
  const r = await kernelGet(d, "/company/chat/where");
  let j = null;
  try { j = JSON.parse(r.body.toString("utf8")); } catch {}
  const m = j && j.ok && typeof j.url === "string" ? /^http:\/\/127\.0\.0\.1:(\d+)(\/.*)$/.exec(j.url) : null;
  if (m) {
    d.chatPort = Number(m[1]);
    try { d.chatKey = new URL(m[2], "http://x").searchParams.get("k") || ""; } catch { d.chatKey = ""; }
  }
  return { status: r.status || 502, json: m ? { ok: true, url: m[2] } : (j || { ok: false, error: "relay" }) };
}
async function chatPortOf(d) {
  if (!d.chatPort) await chatWhere(d);
  return d.chatPort || 0;
}

function innerPath(url) {
  const u = new URL(url, "http://x");
  let p = u.pathname;
  if (p === CFG.prefix) p = "/";
  else if (p.startsWith(CFG.prefix + "/")) p = p.slice(CFG.prefix.length);
  return { p, search: u.search };
}
function withKernelToken(p, search, d, method) {
  // The kernel takes its start token only on GET / and answers with its own browser cookie.
  if (method !== "GET" || p !== "/") return p + search;
  const q = new URLSearchParams(search);
  if (!q.has("token")) q.set("token", d.token);
  return "/?" + q.toString();
}

function fail(res, code, error, hint) {
  if (res.headersSent) { try { res.destroy(); } catch {} return; }
  const body = Buffer.from(JSON.stringify({ ok: false, error, hint: hint || "" }));
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store" });
  res.end(body);
}

const DENY = {
  "no-token": [401, "没有登录"],
  "bad-token": [401, "登录过期了，请重新登录"],
  "not-server-desk": [403, "这个账号还没切到服务器上的工作台"],
};
async function admit(req) {
  if (!bearer(req)) return { deny: "no-token" };
  const w = await who(bearer(req));
  if (!w) return { deny: "bad-token" };
  if (!w.server_desk) return { deny: "not-server-desk" };
  return { w };
}

// company-operator-update-v1 (the user, 2026-12-02: 「客户端更新以后 我的运营版也会自动更新！」): the operator app (TDH 运营版)
// reaches a site only through its gateway entry, which passes sign-in, /desk-hub/ and the chat but not the download
// folder (/client/ stays off the internet). The app's own copy of this site's Mac pack follows the site through here
// instead: the published version.json and version.sig byte for byte, and the Mac pack they name. Only these three
// files, only to a signed-in person switched to the server desk (desk-hub-users.json), like the rest of the hub; no
// kernel is started for it. The app trusts the bytes only after checking the signature with the pack-sign.pub of the
// pack it already has, and the zip against the signed sha256 (as a desk's own update does, pack-verify.js).
const PACK_SERVED = {
  "version.json": "application/json",
  "version.sig": "text/plain; charset=utf-8",
  "CompanyDesk-mac.zip": "application/zip",
};
function servePack(req, res, w, name) {
  if (req.method !== "GET" && req.method !== "HEAD") { fail(res, 405, "method", ""); return; }
  if (!Object.prototype.hasOwnProperty.call(PACK_SERVED, name)) { fail(res, 404, "not-served", ""); return; }
  // One open file: what is sent is the file as it was when asked for, even if a publish renames a new one in meanwhile.
  const file = path.join(CFG.dist, name);
  fs.open(file, "r", (err, fd) => {
    if (err) { fail(res, 404, "not-published", "这台服务器还没有发过 Mac 包"); return; }
    fs.fstat(fd, (e2, st) => {
      if (e2 || !st.isFile()) { fs.close(fd, () => {}); fail(res, 404, "not-published", "这台服务器还没有发过 Mac 包"); return; }
      res.writeHead(200, { "Content-Type": PACK_SERVED[name], "Content-Length": st.size, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      if (req.method === "HEAD") { fs.close(fd, () => {}); res.end(); return; }
      if (name.endsWith(".zip")) log("PACK_SERVE", w.login, name, "bytes=" + st.size);
      const s = fs.createReadStream(file, { fd, autoClose: true });
      s.on("error", () => res.destroy());
      res.on("close", () => s.destroy());
      s.pipe(res);
    });
  });
}

// ---- company-opencli-local-v1 --------------------------------------------------------------------------------------
// The user (2026-12-02, the desks on the server): the agent's OpenCLI drives its person's OWN Chrome (signed in to their
// sites), not a Chrome on the server. The kernel hands an OpenCLI call here (/_hub/local/run, as its person: the kernel's
// gateway token is theirs); their computer's relay (desk-hub-relay.js) keeps asking for the next one (/_hub/local/next),
// runs it there with the desk's own OpenCLI (opencli-local.js, which also decides what may run) and gives the answer
// back (/_hub/local/result). Only that person's relay gets that person's calls; with no relay there, the kernel is
// told the computer's TDH is not open.
const locals = new Map(); // login -> { seen, waiters: [{ res, timer }], queue: [job], pending: Map(id -> { done, timer }) }
function localOf(login) {
  let L = locals.get(login);
  if (!L) { L = { seen: 0, waiters: [], queue: [], pending: new Map() }; locals.set(login, L); }
  return L;
}
function sendJson(res, code, obj) {
  if (res.headersSent || res.destroyed) return;
  const b = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": b.length, "Cache-Control": "no-store" });
  res.end(b);
}
function readBody(req, max) {
  return new Promise((resolve) => {
    const c = []; let n = 0; let over = false;
    req.on("data", (x) => { n += x.length; if (n > max) over = true; else c.push(x); });
    req.on("end", () => { if (over) { resolve(null); return; } try { resolve(JSON.parse(Buffer.concat(c).toString("utf8") || "{}")); } catch { resolve(null); } });
    req.on("error", () => resolve(null));
  });
}
function localGive(L) {
  while (L.waiters.length && L.queue.length) {
    const w = L.waiters.shift();
    clearTimeout(w.timer);
    if (w.res.destroyed || w.res.writableEnded) continue;
    const job = L.queue.shift();
    sendJson(w.res, 200, job);
  }
}
function localThere(L) { return L.waiters.length > 0 || L.pending.size > 0 || Date.now() - L.seen < CFG.localSeenMs; }
async function localRoute(req, res, login, p) {
  const L = localOf(login);
  if (p === "/_hub/local/next" && req.method === "GET") {
    req.resume();
    L.seen = Date.now();
    if (L.queue.length) { sendJson(res, 200, L.queue.shift()); return; }
    const w = { res, timer: null };
    w.timer = setTimeout(() => {
      const i = L.waiters.indexOf(w);
      if (i >= 0) L.waiters.splice(i, 1);
      L.seen = Date.now();
      if (!res.headersSent) { res.writeHead(204, { "Cache-Control": "no-store" }); res.end(); }
    }, CFG.localPollMs);
    res.on("close", () => { clearTimeout(w.timer); const i = L.waiters.indexOf(w); if (i >= 0) L.waiters.splice(i, 1); });
    L.waiters.push(w);
    return;
  }
  if (p === "/_hub/local/result" && req.method === "POST") {
    L.seen = Date.now();
    const b = await readBody(req, 72 * 1024 * 1024); // company-opencli-collect-v1: downloaded pictures come back here
    const hit = b && typeof b.id === "string" ? L.pending.get(b.id) : null;
    if (!hit) { fail(res, 404, "no-such-call", ""); return; }
    L.pending.delete(b.id);
    clearTimeout(hit.timer);
    const files = Array.isArray(b.files) ? b.files.filter((f) => f && typeof f.name === "string" && typeof f.b64 === "string").slice(0, 200) : undefined;
    hit.done(200, { ok: true, code: Number(b.code) || 0, stdout: String(b.stdout || ""), stderr: String(b.stderr || ""), status: b.status && typeof b.status === "object" ? b.status : undefined, refused: b.refused ? String(b.refused) : undefined, files });
    sendJson(res, 200, { ok: true });
    return;
  }
  if (p === "/_hub/local/run" && req.method === "POST") {
    const b = await readBody(req, 256 * 1024);
    // company-chrome-only-v1: "open" shows the person a page in their own Chrome (argv: [url]).
    const op = b && (b.op === "status" || b.op === "run" || b.op === "open") ? b.op : "";
    const argv = b && Array.isArray(b.argv) ? b.argv : [];
    if (!op || (op === "run" && (!argv.length || argv.length > 64 || argv.some((a) => typeof a !== "string" || a.length > 4000)))) { fail(res, 400, "bad-call", ""); return; }
    if (op === "open" && !(argv.length === 1 && typeof argv[0] === "string" && argv[0].length <= 4000 && /^https?:\/\/[^\s]+$/i.test(argv[0]))) { fail(res, 400, "bad-call", ""); return; }
    if (!localThere(L)) {
      // The window open (a live connection) but no relay asking: the computer's TDH is older than this (BIGDAY,
      // 2026-12-02: the agent told a person sitting in TDH to 「打开 TDH 桌面应用」).
      const d = desks.get(login);
      const open = !!(d && d.clients > 0);
      fail(res, 409, "no-relay", open
        ? "你电脑上的 TDH 还是旧版，还不能让服务器上的助手用你的浏览器：退出 TDH 再打开，按提示更新（运营版：切换客户后再进入这家）。不要让用户去找别的应用。"
        : "你电脑上的 TDH 现在没开，助手用不了你的浏览器。打开 TDH 后再试。");
      return;
    }
    const timeoutMs = Math.min(Math.max(Number(b.timeoutMs) || 120000, 5000), 300000);
    const id = crypto.randomBytes(9).toString("base64url");
    const t0 = Date.now();
    L.pending.set(id, {
      done: (code, obj) => { log("LOCAL_DONE", login, op, "code=" + (obj.code == null ? "-" : obj.code), "ms=" + (Date.now() - t0)); sendJson(res, code, obj); },
      timer: setTimeout(() => { if (L.pending.delete(id)) { log("LOCAL_TIMEOUT", login, op); fail(res, 504, "timeout", "你电脑上这一步没在时间内做完。"); } }, timeoutMs + 20000),
    });
    res.on("close", () => { const hit = L.pending.get(id); if (hit && res.destroyed) { clearTimeout(hit.timer); L.pending.delete(id); } });
    L.queue.push({ id, op, argv: op === "status" ? [] : argv, timeoutMs, collect: op === "run" && b.collect === true });
    log("LOCAL_RUN", login, op, op === "run" ? String(argv[0] || "") : "");
    localGive(L);
    return;
  }
  fail(res, 404, "no-such-route", "");
}

async function onRequest(req, res) {
  let { p, search } = innerPath(req.url);
  if (p === "/_hub/health") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return; }
  const a = await admit(req);
  if (a.deny) { const [c, h] = DENY[a.deny]; fail(res, c, a.deny, h); return; }
  if (p.startsWith("/_hub/pack/")) { servePack(req, res, a.w, p.slice("/_hub/pack/".length)); return; }
  if (p.startsWith("/_hub/local/")) { await localRoute(req, res, a.w.login, p); return; }
  if (p === "/_hub/warm") {
    // The app's launch and the computer's start ask for this: the kernel comes up while the person is still looking at
    // the screen, not when they send the first question.
    let state = "up";
    try {
      const d0 = desks.get(a.w.login);
      if (!d0 || d0.state !== "up" || !alive(d0.pid)) {
        const full = await who(bearer(req), { start: true });
        if (full) ensureDesk(full).catch(() => {});
        state = "starting";
      } else d0.lastSeen = Date.now();
    } catch { state = "down"; }
    const body = Buffer.from(JSON.stringify({ ok: true, login: a.w.login, state }));
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": body.length, "Cache-Control": "no-store" }); res.end(body);
    return;
  }
  if (p === "/_hub/status") {
    const d = desks.get(a.w.login);
    // boot: which start of the kernel this is — a page loaded from an earlier one must load again (the phone asks).
    // stream: whether the live connection the asker names (the phone's relay puts an id on its own, X-TDH-Stream) is
    // still open here (company-phone-stream-watch-v1: a connection the network dropped without a word looked open to
    // the phone, and the assistant's answers went nowhere — the user, 2026-11-26: 「对话没有响应了」).
    const sid = new URLSearchParams(search || "").get("stream") || "";
    // company: where the share is on this server (company-local-reveal-v1: the computer's relay shows a file the desk
    // names by this server's path in its own file manager, on the share).
    const out = { ok: true, login: a.w.login, state: d ? d.state : "down", clients: d ? d.clients : 0, boot: d && d.state === "up" ? String(d.pid) : "", company: CFG.company };
    if (sid) out.stream = liveStreams.has(a.w.login + " " + sid);
    const body = Buffer.from(JSON.stringify(out));
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": body.length, "Cache-Control": "no-store" }); res.end(body);
    return;
  }
  let d;
  try {
    // A start mints the kernel's own gateway token, once per start.
    d = desks.get(a.w.login);
    if (!d || d.state !== "up" || !alive(d.pid)) {
      const full = await who(bearer(req), { start: true });
      if (!full) { fail(res, 401, "bad-token", DENY["bad-token"][1]); return; }
      d = await ensureDesk(full);
    }
  } catch (e) {
    fail(res, 503, "desk-start-failed", "服务器上的工作台没能启动（" + String((e && e.message) || e).slice(0, 80) + "），请稍后重试");
    return;
  }
  d.lastSeen = Date.now();
  // company-erp-hub-v1 (the user, 2026-11-27: 「ERP也挂了」): ERPNext in the desk's frame is the kernel's own ERP relay
  // (company-shell erp-relay.js) at http://127.0.0.1:<port>/… — on THIS server, nothing on the person's computer. The
  // hub learns that port from the frame's address as it passes, and passes /_erp/* (requests and the socket) to it as
  // if from its own page; the computer's relay gives the frame a port of its own that comes here (desk-hub-relay.js).
  // Behind the sign-in token like the rest of the hub: ERPNext is not opened to the internet.
  if (p === "/company/erp/where" && req.method === "POST") { erpWhere(req, res, d, search); return; }
  if (p === "/_erp" || p.startsWith("/_erp/")) { erpPass(req, res, d, p.slice(5) || "/", search); return; }
  if (p === "/company/chat/where") {
    const w = await chatWhere(d);
    const body = Buffer.from(JSON.stringify(w.json));
    res.writeHead(w.json.ok ? 200 : 503, { "Content-Type": "application/json; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store" });
    res.end(body);
    return;
  }
  if (isChatPath(p)) {
    const cport = await chatPortOf(d);
    if (!cport) { fail(res, 503, "chat-relay", "聊天还没准备好，请稍后重试"); return; }
    // company-chat-key-heal-v1 (the user, 2026-11-26: 「我电脑端的聊天又挂了」): the chat relay's page key (?k=) is new at
    // every start of the person's kernel; a chat column opened before kept the old one and got 「请从 TDH 窗口…打开」 on
    // every request. The key keeps other programs on a computer off a loopback relay; here the person is already known
    // by their sign-in, so the key a request carries becomes the relay's current one.
    if (/[?&]k=/.test(search)) {
      if (!d.chatKey) await chatWhere(d);
      if (d.chatKey) { const q = new URLSearchParams(search); q.set("k", d.chatKey); search = "?" + q.toString(); }
    }
    const page = isPageRequest(req, p);
    const ch = chatHeaders(req, cport);
    if (page) delete ch["accept-encoding"];
    const cu = http.request({ hostname: "127.0.0.1", port: cport, method: req.method, path: p + search, headers: ch }, (ures) => {
      if (page) { answerPage(ures, res, Object.assign({}, ures.headers)); return; }
      res.writeHead(ures.statusCode || 502, ures.headers);
      ures.pipe(res);
    });
    cu.on("error", () => { d.chatPort = 0; fail(res, 502, "chat-relay", "聊天没有响应，请稍后重试"); });
    res.on("close", () => cu.destroy());
    req.pipe(cu);
    return;
  }
  const page = isPageRequest(req, p);
  const uh = upstreamHeaders(req, d);
  if (page) delete uh["accept-encoding"];
  // company-desk-hub-fresh-conn-v1 (BIGDAY, 2026-12-03): a connection of its own for each request (agent: false). A
  // kept-alive one the kernel had let go of while it was busy came back as an error, and the person saw HTTP 502 for a
  // message they had just sent; a fresh one waits for the kernel instead. Loopback, so the cost is nothing.
  const up = http.request({ hostname: "127.0.0.1", port: d.port, method: req.method, path: withKernelToken(p, search, d, req.method), headers: uh, agent: false }, (ures) => {
    const h = Object.assign({}, ures.headers);
    // company-desk-hub-cache-v1: the desk's own built files carry their content's hash in their names
    // (/assets/index-DjTxlw_T.js) but came without a word on caching, so a phone fetched them anew at every start.
    // The same word the plugin bundles already carry (their address has rev=<hash>).
    if (ures.statusCode === 200 && !h["cache-control"] && /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|css|woff2?|svg|png)$/.test(p)) {
      h["cache-control"] = "public, max-age=31536000, immutable";
    }
    if (h.location) { try { const l = new URL(h.location, "http://127.0.0.1:" + d.port); if (l.host === "127.0.0.1:" + d.port) h.location = l.pathname + l.search; } catch {} }
    if (page) { answerPage(ures, res, h); return; }
    res.writeHead(ures.statusCode || 502, h);
    ures.pipe(res);
  });
  up.on("error", (e) => {
    if (!res.writableEnded) log("DESK_PROXY_FAIL", a.w.login, req.method, p, (e && (e.code || e.message)) || "");
    fail(res, 502, "desk-unreachable", "服务器上的工作台没有响应，请稍后重试");
  });
  res.on("close", () => up.destroy());
  req.pipe(up);
}

// ---- company-erp-hub-v1 --------------------------------------------------------------------------------------------
function erpWhere(req, res, d, search) {
  // Plain, to be read here (the kernel compresses for a browser that says it can take it).
  const uh = upstreamHeaders(req, d);
  delete uh["accept-encoding"];
  const up = http.request({ hostname: "127.0.0.1", port: d.port, method: "POST", path: withKernelToken("/company/erp/where", search, d, "POST"),
    headers: uh }, (ures) => {
    const c = []; let n = 0;
    ures.on("data", (x) => { n += x.length; if (n <= 65536) c.push(x); });
    ures.on("end", () => {
      const body = Buffer.concat(c);
      try {
        const j = JSON.parse(body.toString("utf8"));
        const m = j && j.ok && typeof j.url === "string" ? /^http:\/\/127\.0\.0\.1:(\d+)\//.exec(j.url) : null;
        if (m) d.erpPort = Number(m[1]);
      } catch {}
      const h = Object.assign({}, ures.headers);
      delete h["transfer-encoding"];
      h["content-length"] = String(body.length);
      res.writeHead(ures.statusCode || 502, h);
      res.end(body);
    });
    ures.on("error", () => res.destroy());
  });
  up.on("error", () => fail(res, 502, "desk-unreachable", "服务器上的工作台没有响应，请稍后重试"));
  req.pipe(up);
}
function erpHeaders(req, port) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) h[k] = v;
  const own = "http://127.0.0.1:" + port;
  h.host = "127.0.0.1:" + port;
  if (h.origin) h.origin = own;
  if (h.referer) { try { const r = new URL(h.referer); h.referer = own + r.pathname.replace(/^\/desk-hub\/_erp/, "").replace(/^\/_erp/, "") + r.search; } catch { delete h.referer; } }
  return h;
}
function erpPass(req, res, d, rest, search) {
  if (!d.erpPort) { fail(res, 409, "erp-not-open", "ERP 还没在工作台里打开过，请点「重新打开」"); return; }
  const port = d.erpPort;
  const up = http.request({ hostname: "127.0.0.1", port, method: req.method, path: rest + (search || ""), headers: erpHeaders(req, port) }, (ures) => {
    const h = Object.assign({}, ures.headers);
    if (h.location) { try { const l = new URL(h.location, "http://127.0.0.1:" + port); if (l.host === "127.0.0.1:" + port) h.location = l.pathname + l.search + l.hash; } catch {} }
    res.writeHead(ures.statusCode || 502, h);
    ures.pipe(res);
  });
  up.setTimeout(180000, () => up.destroy());
  up.on("error", () => { d.erpPort = 0; if (!res.headersSent) fail(res, 502, "erp-unreachable", "ERP 没有响应，请点「重新打开」"); else res.destroy(); });
  res.on("close", () => up.destroy());
  req.pipe(up);
}

/// The live connections that carry an id (login + " " + id), while they are open.
const liveStreams = new Set();

async function onUpgrade(req, sock, head) {
  sock.on("error", () => {});
  let { p, search } = innerPath(req.url);
  const a = await admit(req);
  if (a.deny) { sock.end("HTTP/1.1 " + DENY[a.deny][0] + " Denied\r\nConnection: close\r\n\r\n"); return; }
  let d = desks.get(a.w.login);
  // A page's live connection coming back after the kernel stopped (the hub's restart, an idle stop) starts it again, as
  // a request does (the user's phone, 2026-11-26: 「我又无法在手机端新建对话了」 — only the WebSocket kept knocking).
  if (!d || d.state !== "up" || !alive(d.pid)) {
    try {
      const full = await who(bearer(req), { start: true });
      d = full ? await ensureDesk(full) : null;
    } catch { d = null; }
    if (!d || d.state !== "up") { sock.end("HTTP/1.1 503 Desk Not Started\r\nConnection: close\r\n\r\n"); return; }
  }
  // company-erp-hub-v1: ERPNext's own socket (socket.io), to the kernel's ERP relay.
  if (p.startsWith("/_erp/")) {
    const port = d.erpPort;
    if (!port) { sock.end("HTTP/1.1 409 ERP Not Open\r\nConnection: close\r\n\r\n"); return; }
    const eu = net.connect(port, "127.0.0.1");
    eu.on("error", () => sock.destroy());
    eu.on("connect", () => {
      const h = erpHeaders(req, port);
      h.connection = "Upgrade";
      h.upgrade = req.headers.upgrade || "websocket";
      let hd = req.method + " " + p.slice(5) + search + " HTTP/1.1\r\n";
      for (const [k, v] of Object.entries(h)) for (const vv of [].concat(v)) hd += k + ": " + vv + "\r\n";
      eu.write(hd + "\r\n");
      if (head && head.length) eu.write(head);
      eu.pipe(sock); sock.pipe(eu);
      sock.on("close", () => eu.destroy()); eu.on("close", () => sock.destroy());
    });
    return;
  }
  const chat = isChatPath(p);
  const cport = chat ? await chatPortOf(d) : 0;
  if (chat && !cport) { sock.end("HTTP/1.1 503 Chat Not Ready\r\nConnection: close\r\n\r\n"); return; }
  if (chat && /[?&]k=/.test(search) && d.chatKey) { const q = new URLSearchParams(search); q.set("k", d.chatKey); search = "?" + q.toString(); }
  const up = net.connect(chat ? cport : d.port, "127.0.0.1");
  up.on("error", () => { if (chat) d.chatPort = 0; sock.destroy(); });
  up.on("connect", () => {
    const h = chat ? chatHeaders(req, cport) : upstreamHeaders(req, d);
    h.connection = "Upgrade";
    h.upgrade = req.headers.upgrade || "websocket";
    let head2 = req.method + " " + (chat ? p + search : p + search) + " HTTP/1.1\r\n";
    for (const [k, v] of Object.entries(h)) for (const vv of [].concat(v)) head2 += k + ": " + vv + "\r\n";
    up.write(head2 + "\r\n");
    if (head && head.length) up.write(head);
    d.clients++;
    d.lastSeen = Date.now();
    if (d.clients === 1) writePresence();
    let closed = false;
    // company-desk-hub-wslog-v1: how a live connection ended (which side first, how long, how much each way), so a
    // phone whose assistant cannot send can be read here; no content.
    const t0 = Date.now(); let toKernel = 0, toClient = 0;
    sock.on("data", (x) => { toKernel += x.length; }); up.on("data", (x) => { toClient += x.length; });
    const done = (by) => () => {
      if (closed) return; closed = true; d.clients = Math.max(0, d.clients - 1); d.lastSeen = Date.now();
      if (d.clients === 0) writePresence();
      log("WS_CLOSE", a.w.login, p, "by=" + by, "ms=" + (Date.now() - t0), "toKernel=" + toKernel, "toClient=" + toClient);
    };
    sock.on("close", done("client")); up.on("close", done("kernel"));
    const sid = String(req.headers["x-tdh-stream"] || "").slice(0, 64);
    if (sid) {
      const key = a.w.login + " " + sid;
      liveStreams.add(key);
      const gone = () => liveStreams.delete(key);
      sock.on("close", gone); up.on("close", gone);
      // Either side gone ends the other too (a half-closed pair would keep the id alive).
      sock.on("close", () => up.destroy()); up.on("close", () => sock.destroy());
    }
    log("WS_OPEN", a.w.login, p);
    up.pipe(sock); sock.pipe(up);
  });
}

// company-desk-hub-presence-v1 (the user, 2026-11-26: 「为什么我后台看不到谁在线了？我自己都不在线了」): 同事's 在线 was the
// computers' seat heartbeat (desk_lease.py), and a person on the server desk holds no seat. Here a person with a page
// connected (a computer's window, the phone) is online; runtime/desk-hub-presence.json says so for people-api.py:
// { at, online: { login: last unix second with a page connected } }, written every 15 s and when a page comes or goes.
const presence = {};
const presenceFile = () => path.join(runtimeDir(), "desk-hub-presence.json");
function loadPresence() {
  try {
    const j = JSON.parse(fs.readFileSync(presenceFile(), "utf8"));
    for (const [k, v] of Object.entries((j && j.online) || {})) if (Number(v) > 0) presence[k] = Number(v);
  } catch {}
}
let presenceWriting = false;
function writePresence() {
  const now = Math.floor(Date.now() / 1000);
  for (const [login, d] of desks) if (d.clients > 0) presence[login] = now;
  if (presenceWriting) return;
  presenceWriting = true;
  const file = presenceFile(), tmp = file + ".tmp-" + process.pid;
  fs.promises.writeFile(tmp, JSON.stringify({ at: now, online: presence }))
    .then(() => fs.promises.rename(tmp, file))
    .catch(() => {})
    .finally(() => { presenceWriting = false; });
}

function idleSweep() {
  for (const [login, d] of desks) {
    if (d.state === "up" && !alive(d.pid)) { d.state = "down"; log("DESK_GONE", login); continue; }
    const h = new Date().getHours();
    const working = h >= CFG.warmHour && h < CFG.workEndHour;
    if (!working && d.state === "up" && d.clients === 0 && Date.now() - d.lastSeen > CFG.idleMs) stopDesk(login, "idle");
  }
}

// company-desk-hub-new-pack-v1 (BIGDAY, 2026-12-02: 「我确定不是新版本」, after a release): the download page had the
// new pack, the server desks did not. A kernel keeps the pack it started on; the hub's restart takes running kernels
// back as they are (company-desk-hub-adopt-v1) and only an idle stop off work ends one, so the people on the server
// desk ran the old plugins (settings, brand, chat) until a reboot. Now a desk on an older pack than the published one,
// with no window or phone connected for CFG.newPackIdleMs, is stopped and started again at once on the published pack
// (its scheduled tasks keep running); a desk in use is left alone until nobody is on it.
let newPackBusy = false;
async function newPackSweep() {
  if (process.env.DESK_HUB_PACK || newPackBusy) return;
  const cur = publishedMark();
  if (!cur) return;
  newPackBusy = true;
  try {
    for (const [login, d] of [...desks]) {
      if (d.state !== "up" || !d.packMark || d.packMark === cur) continue;
      if (d.clients > 0 || Date.now() - d.lastSeen < CFG.newPackIdleMs) continue;
      stopDesk(login, "new-pack " + d.packMark.slice(0, 8) + "->" + cur.slice(0, 8));
      await warmOne(login);
    }
  } finally {
    newPackBusy = false;
  }
}

// Before the working day (and at the hub's own start inside it), everyone switched over gets a running kernel.
let warmedOn = "";
async function warmOne(login) {
  const d = desks.get(login);
  if (d && (d.state === "up" || d.state === "starting")) return;
  const r = await postJson(CFG.people, "/company/desk-hub/who", { login, start: true }, { "X-Desk-Hub": secret() });
  const w = r.status === 200 && r.json && r.json.ok && r.json.server_desk ? r.json : null;
  if (!w) { log("WARM_SKIP", login, "status=" + r.status); return; }
  try { await ensureDesk(w); } catch {}
}
async function warmAll(why) {
  let users = [];
  try { users = JSON.parse(fs.readFileSync(path.join(runtimeDir(), "desk-hub-users.json"), "utf8")); } catch {}
  if (!Array.isArray(users)) return;
  // company-desk-hub-all-v1: "*" (everyone switched) is not a login: only the names in the list are started early.
  for (const login of users) if (login !== "*") await warmOne(login);
  log("WARM_ALL", why, users.length);
}
function warmTick() {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const h = now.getHours();
  if (h >= CFG.warmHour && h < CFG.workEndHour && warmedOn !== day) { warmedOn = day; warmAll("day").catch(() => {}); }
}

function serve() {
  setTimeout(warmTick, 5000).unref();
  setInterval(warmTick, 60 * 1000).unref();
  const srv = http.createServer((req, res) => { onRequest(req, res).catch((e) => fail(res, 500, "hub-error", String(e && e.message))); });
  srv.on("upgrade", (req, sock, head) => { onUpgrade(req, sock, head).catch(() => sock.destroy()); });
  // The kernels still running are taken back before anything is served (no second kernel for the same person).
  adoptOrphans().catch((e) => log("ADOPT_FAIL", String(e && e.message))).then(() => {
    srv.listen(CFG.port, "127.0.0.1", () => log("DESK_HUB_LISTEN", "127.0.0.1:" + CFG.port));
  });
  setInterval(idleSweep, 5 * 60 * 1000).unref();
  setInterval(() => { newPackSweep().catch(() => {}); }, 5 * 60 * 1000).unref();
  loadPresence();
  setInterval(writePresence, 15 * 1000).unref();
  return srv;
}

// ---- selftest -----------------------------------------------------------------------------------------------------
async function selftest() {
  const assert = require("assert");
  const sec = "hub-secret-" + crypto.randomBytes(4).toString("hex");
  const tmp = fs.mkdtempSync(path.join(require("os").tmpdir(), "desk-hub-"));
  fs.mkdirSync(path.join(tmp, "runtime"));
  fs.writeFileSync(path.join(tmp, "runtime", "desk-hub.token"), sec);
  // fake people service
  const people = http.createServer((req, res) => {
    const c = []; req.on("data", (x) => c.push(x));
    req.on("end", () => {
      const b = JSON.parse(Buffer.concat(c).toString() || "{}");
      const ok = req.headers["x-desk-hub"] === sec;
      const map = { dsh_aliceToken0123456789: { login: "alice", server_desk: true, personal: "/tmp/alice" }, dsh_bobbyToken0123456789: { login: "bob", server_desk: false } };
      const w = ok ? map[b.token] : null;
      const body = JSON.stringify(w ? Object.assign({ ok: true, kernel_token: b.start ? "dsh_kernel" : undefined }, w) : { ok: false });
      res.writeHead(w ? 200 : 401, { "Content-Type": "application/json" }); res.end(body);
    });
  });
  await new Promise((r) => people.listen(0, "127.0.0.1", r));
  // fake kernel: answers with what it saw; echoes on a raw upgrade
  const seen = [];
  const kernel = http.createServer((req, res) => {
    seen.push({ url: req.url, host: req.headers.host, origin: req.headers.origin, auth: req.headers.authorization, method: req.method });
    if (req.url.startsWith("/company/erp/where")) { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, url: "http://127.0.0.1:" + erpFake.address().port + "/tdh-sso/start?t=abcdefghij" })); return; }
    if (req.url === "/api/workspace.create") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ type: "result", result: { workspaceId: "ws-1" } })); return; }
    if (req.url.startsWith("/?")) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end("<!doctype html><html><head><title>d</title><script>boot()</script></head><body></body></html>"); return; }
    res.writeHead(200, { "Content-Type": "text/plain" }); res.end("kernel:" + req.url);
  });
  kernel.on("upgrade", (req, sock) => { seen.push({ ws: req.url, host: req.headers.host, origin: req.headers.origin }); sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"); sock.on("data", (d) => sock.write("echo:" + d)); });
  await new Promise((r) => kernel.listen(0, "127.0.0.1", r));
  const kport = kernel.address().port;
  // company-erp-hub-v1: the kernel's ERP relay, as the hub reaches it
  const erpSeen = [];
  const erpFake = http.createServer((req, res) => {
    erpSeen.push({ url: req.url, host: req.headers.host, origin: req.headers.origin, auth: req.headers.authorization, cookie: req.headers.cookie });
    if (req.url === "/go") { res.writeHead(302, { Location: "http://127.0.0.1:" + erpFake.address().port + "/app?x=1" }); res.end(); return; }
    res.writeHead(200, { "Content-Type": "text/plain" }); res.end("erp:" + req.url);
  });
  await new Promise((r) => erpFake.listen(0, "127.0.0.1", r));
  Object.assign(CFG, { people: "http://127.0.0.1:" + people.address().port, port: 0, maxStarts: 2 });
  process.env.TDH_ROOT = tmp;
  let launches = 0;
  launcher = async (w) => { launches++; await new Promise((r) => setTimeout(r, 300)); return { pid: process.pid, token: "KTOK", port: kport }; };
  // the stand-in kernel listens on its own port: the fake launcher hands it back
  const realEnsure = ensureDesk;
  const srv = serve();
  await new Promise((r) => srv.on("listening", r));
  const hport = srv.address().port;
  const get = (p, tok, hdr) => new Promise((resolve) => {
    http.get({ hostname: "127.0.0.1", port: hport, path: p, headers: Object.assign(tok ? { Authorization: "Bearer " + tok } : {}, hdr || {}) }, (res) => {
      const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() }));
    });
  });
  // secret from the test runtime
  const origSecret = secret;
  assert.strictEqual((await get("/desk-hub/_hub/health")).status, 200);
  assert.strictEqual((await get("/desk-hub/")).status, 401, "no token");
  assert.strictEqual((await get("/desk-hub/", "dsh_nobodyToken0123456789")).status, 401, "unknown token");
  assert.strictEqual((await get("/desk-hub/", "dsh_bobbyToken0123456789")).status, 403, "not on the server desk");
  // two windows at once: one start
  const [r1, r2] = await Promise.all([get("/desk-hub/", "dsh_aliceToken0123456789", { Origin: "http://127.0.0.1:17803" }), get("/desk-hub/api/x?y=1", "dsh_aliceToken0123456789")]);
  assert.strictEqual(r1.status, 200); assert.strictEqual(r2.status, 200);
  // company-old-webview-v1: the page gets the polyfills before its own first script; other answers untouched.
  assert.ok(/<head><script>[\s\S]*company-old-webview-v1[\s\S]*<\/script><title>d<\/title><script>boot\(\)/.test(r1.body), "polyfills first in the page's head");
  assert.strictEqual(r2.body, "kernel:/api/x?y=1", "an API answer untouched");
  assert.strictEqual(launches, 1, "one start for two windows");
  const first = seen.find((s) => s.url.startsWith("/?"));
  assert.ok(first && /token=KTOK/.test(first.url), "GET / carries the kernel's start token");
  assert.strictEqual(first.host, "127.0.0.1:" + desks.get("alice").port);
  assert.strictEqual(first.origin, "http://127.0.0.1:" + desks.get("alice").port, "origin as the kernel's own page");
  assert.ok(!seen.some((s) => s.auth), "the sign-in token never reaches the kernel");
  assert.ok(seen.some((s) => s.url === "/api/workspace.rename"), "the workspace pinned and named");
  assert.ok(seen.some((s) => s.url === "/api/x?y=1"), "prefix taken off, query kept");
  // a WebSocket passes both ways
  const echoed = await new Promise((resolve) => {
    const s = net.connect(hport, "127.0.0.1", () => {
      s.write("GET /desk-hub/api/remote.mux HTTP/1.1\r\nHost: 127.0.0.1:17803\r\nOrigin: http://127.0.0.1:17803\r\nAuthorization: Bearer dsh_aliceToken0123456789\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: x\r\nSec-WebSocket-Version: 13\r\n\r\n");
    });
    let buf = "";
    s.on("data", (d) => { buf += d.toString(); if (buf.includes("101") && !buf.includes("echo:")) s.write("ping1"); if (buf.includes("echo:ping1")) { s.end(); resolve(buf); } });
    setTimeout(() => resolve(buf), 3000);
  });
  assert.ok(/101 Switching/.test(echoed) && /echo:ping1/.test(echoed), "websocket both ways");
  const wsSeen = seen.find((s) => s.ws);
  assert.strictEqual(wsSeen.ws, "/api/remote.mux"); assert.strictEqual(wsSeen.origin, "http://127.0.0.1:" + desks.get("alice").port);
  // company-erp-hub-v1: before the frame's address passed, ERP is not open; after, /_erp/* reaches the kernel's relay
  assert.strictEqual((await get("/desk-hub/_erp/app", "dsh_aliceToken0123456789")).status, 409, "ERP not opened yet");
  const where = await new Promise((resolve) => {
    const rq = http.request({ hostname: "127.0.0.1", port: hport, method: "POST", path: "/desk-hub/company/erp/where",
      headers: { Authorization: "Bearer dsh_aliceToken0123456789", Origin: "http://127.0.0.1:17803", "X-TDH-ERP": "1" } }, (res) => {
      const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() }));
    });
    rq.end("{}");
  });
  assert.strictEqual(where.status, 200);
  assert.ok(JSON.parse(where.body).url.indexOf("/tdh-sso/start?t=abcdefghij") > 0, "the frame's address passes unchanged");
  const ea = await get("/desk-hub/_erp/api/method/ping?a=1", "dsh_aliceToken0123456789", { Origin: "http://127.0.0.1:17831", Referer: "http://127.0.0.1:17831/app/home", Cookie: "sid=s1" });
  assert.strictEqual(ea.body, "erp:/api/method/ping?a=1", "prefix off, query kept");
  const es = erpSeen[erpSeen.length - 1];
  assert.strictEqual(es.host, "127.0.0.1:" + erpFake.address().port, "as from the relay's own page");
  assert.strictEqual(es.origin, "http://127.0.0.1:" + erpFake.address().port);
  assert.strictEqual(es.cookie, "sid=s1", "ERPNext's cookie passes");
  assert.ok(!erpSeen.some((x) => x.auth), "the sign-in token never reaches ERP");
  const eg = await new Promise((resolve) => http.get({ hostname: "127.0.0.1", port: hport, path: "/desk-hub/_erp/go", headers: { Authorization: "Bearer dsh_aliceToken0123456789" } },
    (res) => { res.resume(); resolve(res.headers.location); }));
  assert.strictEqual(eg, "/app?x=1", "the relay's own address comes back as a path");
  erpFake.close();
  // company-desk-hub-new-pack-v1: a desk on an older pack is restarted once nobody is on it; in use, or already on the
  // published pack, it is left alone. (pid 0: the stand-in kernel is this process.)
  {
    const dist = path.join(tmp, "dist");
    fs.mkdirSync(dist, { recursive: true });
    const saved = { dist: CFG.dist, ms: CFG.newPackIdleMs };
    Object.assign(CFG, { dist, newPackIdleMs: 60000 });
    fs.writeFileSync(path.join(dist, "version.json"), JSON.stringify({ win: { mark: "b".repeat(32) } }));
    const d = desks.get("alice");
    assert.ok(d && d.state === "up", "alice's desk is up");
    const was = { pid: d.pid, clients: d.clients, lastSeen: d.lastSeen };
    Object.assign(d, { pid: 0, packMark: "a".repeat(32), clients: 1, lastSeen: Date.now() - 3600000 });
    await newPackSweep();
    assert.strictEqual(d.state, "up", "someone connected: not stopped");
    Object.assign(d, { clients: 0, lastSeen: Date.now() });
    await newPackSweep();
    assert.strictEqual(d.state, "up", "just left: not stopped yet");
    Object.assign(d, { packMark: "b".repeat(32), lastSeen: Date.now() - 3600000 });
    await newPackSweep();
    assert.strictEqual(d.state, "up", "already on the published pack: not stopped");
    d.packMark = "a".repeat(32);
    await newPackSweep();
    assert.strictEqual(d.state, "down", "older pack, nobody on it: stopped");
    Object.assign(d, was, { state: "up" });
    Object.assign(CFG, { dist: saved.dist, newPackIdleMs: saved.ms });
  }
  // company-desk-hub-prune-v1: the newest five unpacked releases stay; older ones go, but not the published one and
  // not one a desk still runs on; another run's half-unpacked folder goes.
  {
    const rr = path.join(tmp, "desk-runtime-prune");
    const dist = path.join(tmp, "dist-prune");
    fs.mkdirSync(dist, { recursive: true });
    const mk = (ch) => ch.repeat(32);
    const all = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(mk);          // 1 the oldest … 9 the newest
    all.forEach((n, i) => {
      fs.mkdirSync(path.join(rr, n, "CompanyDesk"), { recursive: true });
      fs.writeFileSync(path.join(rr, n, "CompanyDesk", "x.txt"), "x");
      const t = new Date(Date.now() - (all.length - i) * 3600000);
      fs.utimesSync(path.join(rr, n), t, t);
    });
    fs.mkdirSync(path.join(rr, mk("a") + ".unpacking-1"), { recursive: true });
    fs.mkdirSync(path.join(rr, "not-a-pack"), { recursive: true });
    fs.writeFileSync(path.join(dist, "version.json"), JSON.stringify({ win: { mark: mk("2") } }));
    const saved = { dist: CFG.dist, runtimeRoot: CFG.runtimeRoot };
    Object.assign(CFG, { dist, runtimeRoot: rr });
    const d = desks.get("alice");
    const was = d.packMark;
    d.packMark = mk("1");
    const gone = await prunePacks();
    assert.deepStrictEqual(gone.slice().sort(), [mk("3"), mk("4"), mk("a") + ".unpacking-1"].sort(), "older than the newest five go, a stale half-unpacked folder goes");
    assert.deepStrictEqual(fs.readdirSync(rr).sort(), [mk("1"), mk("2"), mk("5"), mk("6"), mk("7"), mk("8"), mk("9"), "not-a-pack"].sort(),
      "kept: the newest five, the one a desk runs on, the published one, and what is not a pack");
    d.packMark = was;
    Object.assign(CFG, saved);
  }
  // company-opencli-local-v1: an OpenCLI call of alice's kernel runs on alice's computer (her relay), and only there.
  {
    const postT = (p, tok, obj) => new Promise((resolve) => {
      const raw = Buffer.from(JSON.stringify(obj));
      const r = http.request({ hostname: "127.0.0.1", port: hport, path: p, method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", "Content-Length": raw.length } }, (res) => {
        const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() }));
      });
      r.end(raw);
    });
    const A = "dsh_aliceToken0123456789";
    const dA = desks.get("alice");
    const clientsWas = dA.clients;
    dA.clients = 0;
    const none = await postT("/desk-hub/_hub/local/run", A, { op: "run", argv: ["doctor"] });
    assert.strictEqual(none.status, 409, "no relay asked yet: " + none.body);
    assert.ok(/没开/.test(JSON.parse(none.body).hint), "no window either: the computer's TDH is not open");
    dA.clients = 1;
    const old = await postT("/desk-hub/_hub/local/run", A, { op: "run", argv: ["doctor"] });
    assert.ok(old.status === 409 && /旧版/.test(JSON.parse(old.body).hint) && !/没开/.test(JSON.parse(old.body).hint), "a window open but no relay asking: that TDH is older, not closed");
    dA.clients = clientsWas;
    const savedPoll = CFG.localPollMs;
    CFG.localPollMs = 300;
    assert.strictEqual((await get("/desk-hub/_hub/local/next", A)).status, 204, "nothing to do: 204 after the wait");
    CFG.localPollMs = 5000;
    const next = get("/desk-hub/_hub/local/next", A);
    await new Promise((r) => setTimeout(r, 100));
    const run = postT("/desk-hub/_hub/local/run", A, { op: "run", argv: ["xiaohongshu", "search", "户外婚礼"], timeoutMs: 5000 });
    const job = JSON.parse((await next).body);
    assert.strictEqual(job.op, "run");
    assert.deepStrictEqual(job.argv, ["xiaohongshu", "search", "户外婚礼"], "the call as the kernel gave it");
    assert.strictEqual((await postT("/desk-hub/_hub/local/result", A, { id: "nope", code: 0 })).status, 404, "no such call");
    assert.strictEqual((await postT("/desk-hub/_hub/local/result", A, { id: job.id, code: 3, stdout: "OUT", stderr: "ERR" })).status, 200);
    const got = await run;
    assert.strictEqual(got.status, 200);
    const gj = JSON.parse(got.body);
    assert.ok(gj.ok && gj.code === 3 && gj.stdout === "OUT" && gj.stderr === "ERR", "the relay's answer comes back as it was: " + got.body);
    // company-opencli-collect-v1: a download asks the relay to send the files back; they come back to the kernel.
    const next2 = get("/desk-hub/_hub/local/next", A);
    await new Promise((r) => setTimeout(r, 100));
    const run2 = postT("/desk-hub/_hub/local/run", A, { op: "run", argv: ["xiaohongshu", "download", "u", "--output", "D:/x"], collect: true, timeoutMs: 5000 });
    const job2 = JSON.parse((await next2).body);
    assert.strictEqual(job2.collect, true, "collect passed to the relay");
    await postT("/desk-hub/_hub/local/result", A, { id: job2.id, code: 0, files: [{ name: "a.jpg", b64: "QQ==" }] });
    assert.deepStrictEqual(JSON.parse((await run2).body).files, [{ name: "a.jpg", b64: "QQ==" }], "the files come back to the kernel");
    assert.strictEqual((await postT("/desk-hub/_hub/local/run", A, { op: "run", argv: [] })).status, 400, "no command");
    assert.strictEqual((await postT("/desk-hub/_hub/local/run", A, { op: "shell", argv: ["ls"] })).status, 400, "only run, status and open");
    assert.strictEqual((await postT("/desk-hub/_hub/local/run", A, { op: "open", argv: ["file:///etc/passwd"] })).status, 400, "open: web addresses only");
    assert.strictEqual((await postT("/desk-hub/_hub/local/run", "dsh_bobbyToken0123456789", { op: "run", argv: ["doctor"] })).status, 403, "not on the server desk");
    CFG.localPollMs = savedPoll;
  }
  // a WebSocket for someone without a running desk is refused
  void realEnsure; void origSecret;
  srv.close(); people.close(); kernel.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  // company-desk-hub-skills-v1: a server desk's skills are the pack's with the site's _skills laid over them
  {
    const sp = path.join(tmp, "skpack");
    const sh = path.join(tmp, "skshare");
    const sb = path.join(tmp, "skbase");
    const mk = (d, n, body) => { fs.mkdirSync(path.join(d, n), { recursive: true }); fs.writeFileSync(path.join(d, n, "SKILL.md"), body); };
    mk(path.join(sp, "skills"), "company-web", "pack web");
    mk(path.join(sp, "skills"), "wedding-design-intent", "pack wedding");
    fs.writeFileSync(path.join(sp, "skills", "wedding-design-intent", "make-pdf.js"), "// pdf");
    mk(sh, "company-web", "site web");
    mk(sh, "company-chat-history", "site chat");
    fs.mkdirSync(path.join(sh, "notes"));
    const keep = [CFG.pack, CFG.skills];
    CFG.pack = sp; CFG.skills = sh;
    const c = deskSkills(sb);
    assert.strictEqual(c, path.join(sb, "profile", ".dsh-company-rc8", "skills"), "where the session's skill row reads (the person's home directory)");
    assert.deepStrictEqual(fs.readdirSync(c).sort(), ["company-chat-history", "company-web", "wedding-design-intent"], "pack + site skills, no non-skill folders");
    assert.strictEqual(fs.readFileSync(path.join(c, "company-web", "SKILL.md"), "utf8"), "site web", "a site skill replaces the bundled one");
    assert.ok(fs.existsSync(path.join(c, "wedding-design-intent", "make-pdf.js")), "a skill's own files come with it");
    fs.rmSync(path.join(sp, "skills", "wedding-design-intent"), { recursive: true });
    deskSkills(sb);
    assert.ok(!fs.existsSync(path.join(c, "wedding-design-intent")), "a skill gone from the pack does not linger");
    fs.writeFileSync(path.join(sh, ".replace-bundled"), "");
    assert.strictEqual(deskSkills(sb), sh, ".replace-bundled: the site's alone");
    CFG.pack = keep[0]; CFG.skills = keep[1];
  }
  console.log("DESK_HUB_SELFTEST_OK");
  process.exit(0);
}

if (require.main === module) {
  if (process.argv[2] === "selftest") {
    // The selftest's secret file lives in its own runtime folder.
    process.env.TDH_ROOT = process.env.TDH_ROOT || "";
    selftest().catch((e) => { console.error("DESK_HUB_SELFTEST_FAIL", e && e.stack || e); process.exit(1); });
  } else {
    serve();
  }
}
module.exports = { userPatch, innerPath, withKernelToken, seatWorkspace };
