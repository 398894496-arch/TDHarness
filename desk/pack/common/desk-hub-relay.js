// company-desk-hub-v1: this computer's door to its person's desk on the company server (server/desk_hub.js).
//
// The desk window keeps loading http://127.0.0.1:<port>/ as it always has (the kernel then treats it as its own
// loopback page: settings saved, no certificate the computer must trust). This relay passes every request and
// WebSocket to https://<site>/desk-hub/... with the person's sign-in token, the company CA checking the server; the
// token never reaches the page.
//
//   node desk-hub-relay.js --site https://tdharness.local:8443 [--connect <ip>] [--port 17803]
//                          [--token-file ~/.dsh-company-rc8/gw.token] [--ca company-ca.crt]
//   --connect: dial this address (the office LAN, the tunnel) while the certificate and Host stay the site's name.
// Prints RELAY_LISTEN=<port> once listening. Only Host 127.0.0.1:<port> / localhost:<port> is answered.
"use strict";
const http = require("http");
const https = require("https");
const tls = require("tls");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

function arg(n, d) { const i = process.argv.indexOf("--" + n); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
const SITE = new URL(arg("site", ""));
const PORT = Number(arg("port", "17803"));
const CONNECT = arg("connect", "");
const TOKEN_FILE = arg("token-file", path.join(os.homedir(), ".dsh-company-rc8", "gw.token"));
const CA_FILE = arg("ca", path.join(__dirname, "company-ca.crt"));
const PREFIX = "/desk-hub";

// company-operator-entry-v1：运营版经那家客户的网关入口连（TDH_ENTRY_CA 是入口 CA 的证书文件），入口用自己的 CA 签的证书，
// 所以这里除了公司根证书再认它一个（和手机 App 的 more_ca 一样）。员工的包没有这个变量，只认公司根证书。
const ENTRY_CA = String(process.env.TDH_ENTRY_CA || "").trim();
// company-employee-entry-v1 (the user, 2026-12-03: 「改，走云入口」): an employee's pack with the company's cloud entry
// carries its CA (vendor/entry-ca.crt, name-constrained to the site's name); trusted beside the company root, so the
// relay keeps the desk when the address turns to the entry (a laptop leaving the office) as well as at the office.
const VENDOR_ENTRY_CA = path.join(__dirname, "vendor", "entry-ca.crt");
const caList = [CA_FILE, ENTRY_CA, VENDOR_ENTRY_CA].filter((f, i, a) => f && a.indexOf(f) === i && fs.existsSync(f)).map((f) => fs.readFileSync(f));
if (ENTRY_CA && !fs.existsSync(ENTRY_CA)) { console.error("RELAY_ENTRY_CA_MISSING=" + ENTRY_CA); process.exit(2); }
const ca = caList.length ? caList : undefined;
const sitePort = Number(SITE.port || 443);
const dial = CONNECT || SITE.hostname;
const agent = new https.Agent({ keepAlive: true, maxSockets: 32, ca, servername: SITE.hostname });

function token() {
  try { return fs.readFileSync(TOKEN_FILE, "utf8").replace(/[\r\n]+/g, "").trim(); } catch { return ""; }
}
function hostOk(req) {
  const h = String(req.headers.host || "");
  return h === "127.0.0.1:" + PORT || h === "localhost:" + PORT;
}
const DROP = new Set(["host", "connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "authorization"]);
function headersFor(req) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!DROP.has(k)) h[k] = v;
  h.host = SITE.host;
  h.authorization = "Bearer " + token();
  return h;
}

// ---- company-local-reveal-v1 ------------------------------------------------------------------------------------
// The desk runs on the company server, so its own 「在文件管理器中显示」 opened a window on the server, and its downloads
// went through a path the server could not read (the user, 2026-11-26: 「直接不给下载按钮了 直接给一个从文件夹打开的按钮」).
// The page asks this relay instead: POST /_tdh/reveal {path}. The path is the desk's — the share's own name
// (\\<host>\dsh-company\...) or the server's folder behind it (/_hub/status "company") — and is shown here, on the
// share as this computer has it mounted: Windows \\<site host>\dsh-company\..., the Mac COMPANY_SMB_MNT (~/company).
// Nothing outside the share is shown. The custom header keeps other sites' pages out (it needs a CORS preflight, which
// this relay never grants).
const SHARE = "dsh-company";
const MAC_MNT = process.env.COMPANY_SMB_MNT || path.join(os.homedir(), "company");
let companyRoot = "";
function hubStatus() {
  return new Promise((resolve) => {
    const r = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method: "GET", path: PREFIX + "/_hub/status",
      headers: { host: SITE.host, authorization: "Bearer " + token(), accept: "application/json" }, timeout: 8000 }, (res) => {
      const c = []; res.on("data", (x) => c.push(x));
      res.on("end", () => { try { resolve(JSON.parse(Buffer.concat(c).toString("utf8"))); } catch { resolve(null); } });
    });
    r.on("error", () => resolve(null));
    r.on("timeout", () => { r.destroy(); resolve(null); });
    r.end();
  });
}
// The part of a desk path below the share, as ["emp-x", "file.png"]; null when it is not on the share.
function shareParts(p, root) {
  const s = String(p || "").replace(/\//g, "\\");
  let rest = null;
  const unc = /^\\\\[^\\]+\\([^\\]+)(?=\\|$)/.exec(s);
  if (unc && unc[1].toLowerCase() === SHARE) rest = s.slice(unc[0].length);
  else if (root) {
    const r = String(root).replace(/\//g, "\\").replace(/\\+$/, "");
    if (s.toLowerCase() === r.toLowerCase() || s.toLowerCase().startsWith(r.toLowerCase() + "\\")) rest = s.slice(r.length);
  }
  if (rest === null) return null;
  const parts = rest.split("\\").filter(Boolean);
  if (parts.some((x) => x === "." || x === ".." || /[\0"<>|?*:]/.test(x))) return null;
  return parts;
}
function localShare(parts) {
  return process.platform === "win32" ? "\\\\" + SITE.hostname + "\\" + SHARE + (parts.length ? "\\" + parts.join("\\") : "") : path.join(MAC_MNT, ...parts);
}
function exists(p) { return new Promise((resolve) => fs.stat(p, (e, st) => resolve(e ? null : st))); }
// company-local-open-v1 (the user, 2026-11-27: AI 生成的工件打不开 — on a Mac the card listed the server's Windows
// applications and opened the file on the server): open=true opens the file itself with this computer's default
// application (Mac open, Windows explorer, which hands it to its association); a file that is not there is not opened.
async function reveal(desk, open) {
  let parts = shareParts(desk, companyRoot);
  if (!parts) {
    const st = await hubStatus();
    if (st && typeof st.company === "string") companyRoot = st.company;
    parts = shareParts(desk, companyRoot);
  }
  if (!parts) return { ok: false, why: "not-on-share" };
  // The file itself selected; when it is gone, the nearest folder that is there.
  let target = localShare(parts);
  let st = await exists(target);
  if (open) {
    if (!st || st.isDirectory()) return { ok: false, why: st ? "is-folder" : "share-unreachable" };
    if (process.platform === "win32") spawn("explorer.exe", ['"' + target + '"'], { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).on("error", () => {}).unref();
    else if (process.platform === "darwin") spawn("/usr/bin/open", [target], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    else return { ok: false, why: "platform" };
    return { ok: true };
  }
  let select = !!(st && !st.isDirectory());
  while (!st && parts.length) { parts = parts.slice(0, -1); target = localShare(parts); st = await exists(target); }
  if (!st) return { ok: false, why: "share-unreachable" };
  if (process.platform === "win32") {
    const argLine = select ? '/select,"' + target + '"' : '"' + target + '"';
    spawn("explorer.exe", [argLine], { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).on("error", () => {}).unref();
  } else if (process.platform === "darwin") {
    spawn("/usr/bin/open", select ? ["-R", target] : [target], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } else return { ok: false, why: "platform" };
  return { ok: true };
}
function revealRoute(req, res) {
  const answer = (code, obj) => {
    const b = Buffer.from(JSON.stringify(Object.assign({ tdhLocal: true }, obj)));
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": b.length, "Cache-Control": "no-store" });
    res.end(b);
  };
  const origin = req.headers.origin;
  if (req.method !== "POST" || req.headers["x-tdh-local"] !== "1" ||
      (origin && origin !== "http://127.0.0.1:" + PORT && origin !== "http://localhost:" + PORT)) { answer(403, { ok: false, why: "forbidden" }); return; }
  const c = []; let n = 0;
  req.on("data", (x) => { n += x.length; if (n <= 16384) c.push(x); });
  req.on("end", async () => {
    let desk = "";
    let open = false;
    let probe = false;
    try { const j = JSON.parse(Buffer.concat(c).toString("utf8")); desk = String(j.path || ""); open = j.open === true; probe = j.probe === true; } catch {}
    // company-local-open-v1: the page asks once whether this relay is here (then it lists this computer's default app).
    if (probe && n <= 16384) { answer(200, { ok: true }); return; }
    if (!desk || n > 16384) { answer(400, { ok: false, why: "no-path" }); return; }
    try {
      const r = await reveal(desk, open);
      process.stdout.write((open ? "OPEN " : "REVEAL ") + (r.ok ? "ok" : r.why) + "\n");
      answer(200, r);
    } catch (e) { answer(200, { ok: false, why: "error" }); }
  });
}

// ---- company-chat-shot-local-v1 ---------------------------------------------------------------------------------
// 截图 in the chat column (an employee, 2026-11-27: 「点聊天界面的截图功能不好用」): the chat page asks its relay for the system's
// own screenshot (/tdh/shot). With the desk on the server, that relay is the server's: it took a screenshot of the
// server's screen, which no one sees. This relay answers it on THIS computer instead — the Mac's region selection,
// Windows' snipping overlay (the picture it leaves on the clipboard) — and hands the picture to the page
// (/tdh/picked), which holds it in the input box; it tells the chat page it can (window.TDH_SHOT).
const { execFile } = require("child_process");
const crypto = require("crypto");
const shots = new Map(); // id -> { path, at }
let shooting = false;
const WIN_SHOT = [
  "Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
  "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class TdhClip { [DllImport(\"user32.dll\")] public static extern uint GetClipboardSequenceNumber(); }'",
  "$seq = [TdhClip]::GetClipboardSequenceNumber()",
  "Start-Process 'ms-screenclip:'",
  "$t0 = Get-Date",
  "while (((Get-Date) - $t0).TotalSeconds -lt 120) {",
  "  Start-Sleep -Milliseconds 300",
  "  if ([TdhClip]::GetClipboardSequenceNumber() -ne $seq) {",
  "    Start-Sleep -Milliseconds 300",
  "    if ([System.Windows.Forms.Clipboard]::ContainsImage()) { [System.Windows.Forms.Clipboard]::GetImage().Save($env:TDH_SHOT_OUT, [System.Drawing.Imaging.ImageFormat]::Png); exit 0 }",
  "    $seq = [TdhClip]::GetClipboardSequenceNumber()",
  "  }",
  "  if (((Get-Date) - $t0).TotalSeconds -gt 3 -and -not (Get-Process ScreenClippingHost, SnippingTool -ErrorAction SilentlyContinue)) { exit 2 }",
  "}",
  "exit 1",
].join("\n");
function capture(out) {
  return new Promise((resolve) => {
    const done = () => { try { resolve(fs.statSync(out).size > 0); } catch { resolve(false); } };
    if (process.platform === "darwin") execFile("screencapture", ["-i", "-x", out], { timeout: 5 * 60 * 1000 }, done);
    else if (process.platform === "win32") execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-Command", WIN_SHOT],
      { windowsHide: true, timeout: 3 * 60 * 1000, env: Object.assign({}, process.env, { TDH_SHOT_OUT: out }) }, done);
    else resolve(false);
  });
}
function ownPage(req) {
  const o = req.headers.origin;
  return !o || o === "http://127.0.0.1:" + PORT || o === "http://localhost:" + PORT;
}
function answerJson(res, obj) {
  const b = Buffer.from(JSON.stringify(obj));
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Length": b.length, "Cache-Control": "no-store" });
  res.end(b);
}
async function shotRoute(req, res) {
  req.resume();
  if (!ownPage(req)) { res.writeHead(403); res.end("forbidden"); return; }
  if (shooting) { answerJson(res, { ok: false, error: "正在截图" }); return; }
  shooting = true;
  const out = path.join(os.tmpdir(), "tdh-shot-" + crypto.randomBytes(8).toString("hex") + ".png");
  let ok = false;
  try { ok = await capture(out); } catch { ok = false; } finally { shooting = false; }
  for (const [id, v] of shots) if (Date.now() - v.at > 10 * 60 * 1000) { shots.delete(id); try { fs.unlinkSync(v.path); } catch {} }
  if (!ok) { try { fs.unlinkSync(out); } catch {} answerJson(res, { ok: false, cancelled: true }); return; }
  const id = crypto.randomBytes(12).toString("base64url");
  shots.set(id, { path: out, at: Date.now() });
  const d = new Date();
  const two = (n) => (n < 10 ? "0" : "") + n;
  const name = "截图 " + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + "-" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + ".png";
  process.stdout.write("SHOT ok\n");
  answerJson(res, { ok: true, files: [{ id, name, size: fs.statSync(out).size, type: "image/png" }] });
}
function pickedRoute(id, res) {
  const v = shots.get(id);
  shots.delete(id);
  res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
  const rs = fs.createReadStream(v.path);
  rs.on("error", () => res.destroy());
  rs.on("close", () => { try { fs.unlinkSync(v.path); } catch {} });
  rs.pipe(res);
}
// The chat page told it can take a screenshot here (as the computer's own relay told it before the desk moved).
const SHOT_TAG = "<script>window.TDH_SHOT=1;</script>";
function chatPage(req, res) {
  const h = headersFor(req);
  delete h["accept-encoding"];
  const up = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method: "GET", path: PREFIX + req.url, headers: h }, (ures) => {
    const hh = Object.assign({}, ures.headers);
    if (hh.location && hh.location.startsWith(PREFIX + "/")) hh.location = hh.location.slice(PREFIX.length);
    if (!/text\/html/i.test(String(ures.headers["content-type"] || "")) || ures.headers["content-encoding"]) { res.writeHead(ures.statusCode || 502, hh); ures.pipe(res); return; }
    const c = [];
    ures.on("data", (x) => c.push(x));
    ures.on("end", () => {
      let html = Buffer.concat(c).toString("utf8");
      const m = /<head\b[^>]*>/i.exec(html);
      if (m) html = html.slice(0, m.index + m[0].length) + SHOT_TAG + html.slice(m.index + m[0].length);
      const body = Buffer.from(html, "utf8");
      delete hh["transfer-encoding"]; delete hh["etag"];
      hh["content-length"] = String(body.length);
      res.writeHead(ures.statusCode || 502, hh);
      res.end(body);
    });
    ures.on("error", () => res.destroy());
  });
  up.on("error", (e) => { if (res.headersSent) { res.destroy(); return; } res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }); res.end("连不上公司服务器（" + (e.code || e.message) + "）"); });
  up.end();
}

// ---- company-erp-hub-v1 ------------------------------------------------------------------------------------------
// ERPNext in the desk's frame (the user, 2026-11-27: 「ERP也挂了」): the desk on the server answers the frame's address
// with its own ERP relay, http://127.0.0.1:<port>/… on the SERVER — nothing on this computer. This relay listens on a
// second port of its own for ERPNext (a site of its own: ERPNext's pages ask for /app, /api, /assets at the root) and
// passes everything there to the hub's /_erp/, which hands it to that relay on the server (server/desk_hub.js); the
// frame's address is changed to this port as it passes.
const ERP_PORTS = [17831, 17832, 17833, 17834, 0];
let erpPort = 0;
function erpHostOk(req) {
  const h = String(req.headers.host || "");
  return erpPort > 0 && (h === "127.0.0.1:" + erpPort || h === "localhost:" + erpPort);
}
function erpWhere(req, res) {
  // Plain, to be read here.
  const wh = headersFor(req);
  delete wh["accept-encoding"];
  const up = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method: req.method, path: PREFIX + req.url, headers: wh }, (ures) => {
    const c = []; let n = 0;
    ures.on("data", (x) => { n += x.length; if (n <= 65536) c.push(x); });
    ures.on("end", () => {
      let body = Buffer.concat(c);
      try {
        const j = JSON.parse(body.toString("utf8"));
        if (j && j.ok && typeof j.url === "string" && erpPort > 0) {
          j.url = j.url.replace(/^http:\/\/127\.0\.0\.1:\d+\//, "http://127.0.0.1:" + erpPort + "/");
          body = Buffer.from(JSON.stringify(j));
        }
      } catch {}
      const h = Object.assign({}, ures.headers);
      delete h["transfer-encoding"];
      h["content-length"] = String(body.length);
      res.writeHead(ures.statusCode || 502, h);
      res.end(body);
    });
    ures.on("error", () => res.destroy());
  });
  up.on("error", (e) => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("连不上公司服务器（" + (e.code || e.message) + "）");
  });
  req.pipe(up);
}
const erpSrv = http.createServer((req, res) => {
  if (!erpHostOk(req)) { res.writeHead(421); res.end("wrong host"); return; }
  const up = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method: req.method, path: PREFIX + "/_erp" + req.url, headers: headersFor(req) }, (ures) => {
    const h = Object.assign({}, ures.headers);
    if (h.location && h.location.startsWith(PREFIX + "/_erp/")) h.location = h.location.slice(PREFIX.length + 5);
    res.writeHead(ures.statusCode || 502, h);
    ures.pipe(res);
  });
  up.setTimeout(180000, () => up.destroy());
  up.on("error", (e) => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ERP 没连上（" + (e.code || e.message) + "），请点「重新打开」");
  });
  res.on("close", () => up.destroy());
  req.pipe(up);
});
erpSrv.requestTimeout = 0;
erpSrv.on("upgrade", (req, sock, head) => {
  sock.on("error", () => {});
  if (!erpHostOk(req) || String(req.url || "").indexOf("/socket.io/") !== 0) { sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  const up = tls.connect({ host: dial, port: sitePort, servername: SITE.hostname, ca }, () => {
    const h = headersFor(req);
    h.connection = "Upgrade";
    h.upgrade = req.headers.upgrade || "websocket";
    let s = req.method + " " + PREFIX + "/_erp" + req.url + " HTTP/1.1\r\n";
    for (const [k, v] of Object.entries(h)) for (const vv of [].concat(v)) s += k + ": " + vv + "\r\n";
    up.write(s + "\r\n");
    if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  up.on("error", () => sock.destroy());
  sock.on("close", () => up.destroy());
});
(async () => {
  for (const p of ERP_PORTS) {
    const ok = await new Promise((resolve) => {
      const onErr = () => { erpSrv.off("listening", onOk); resolve(false); };
      const onOk = () => { erpSrv.off("error", onErr); resolve(true); };
      erpSrv.once("error", onErr);
      erpSrv.once("listening", onOk);
      erpSrv.listen(p, "127.0.0.1");
    });
    if (ok) { erpPort = erpSrv.address().port; process.stdout.write("RELAY_ERP=" + erpPort + "\n"); return; }
  }
})();
erpSrv.on("error", () => {});

// ---- company-opencli-local-v1 ------------------------------------------------------------------------------------
// The agent of this person's desk on the server uses THIS computer's Chrome: its OpenCLI calls wait at the hub
// (server/desk_hub.js /_hub/local/*); this relay keeps asking for the next one, runs it here with the desk's own
// OpenCLI (opencli-local.js decides what a call from the server may run) and gives the answer back. And the page's
// 「连接浏览器」 card asks here how this computer's browser stands (/company/opencli/local).
let local = null;
try { local = require(path.join(__dirname, "opencli-local.js")); } catch { local = null; }
// company-opencli-once-v1: whose browser connection this is — this site and the person signed in here (login.name
// next to the token; the share user as the desk reads it otherwise). Kept on this computer once connected.
function relayAccount() {
  const dir = path.dirname(TOKEN_FILE);
  const read = (n) => { try { return fs.readFileSync(path.join(dir, n), "utf8").trim(); } catch { return ""; } };
  let who = read("login.name");
  if (!who) { const smb = read("smb.user"); who = smb.indexOf("smb-") === 0 ? smb.slice(4) : smb; }
  return who ? String(SITE.hostname).toLowerCase() + "/" + who : "";
}
function hubCall(method, p, obj, timeoutMs) {
  return new Promise((resolve) => {
    const raw = obj ? Buffer.from(JSON.stringify(obj)) : null;
    const h = { host: SITE.host, authorization: "Bearer " + token(), accept: "application/json" };
    if (raw) { h["content-type"] = "application/json"; h["content-length"] = raw.length; }
    const r = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method, path: PREFIX + p, headers: h, timeout: timeoutMs }, (res) => {
      const c = []; res.on("data", (x) => c.push(x));
      res.on("end", () => { let j = null; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {} resolve({ status: res.statusCode, json: j }); });
      res.on("error", () => resolve({ status: 0, json: null }));
    });
    r.on("error", () => resolve({ status: 0, json: null }));
    r.on("timeout", () => { r.destroy(); resolve({ status: 0, json: null }); });
    r.end(raw || undefined);
  });
}
async function localJob(job) {
  // company-opencli-collect-v1: no shareRoot any more — a Mac's ~/company may hold ANOTHER company's share (BIGDAY
  // 2026-12-02: the operator's Mac had the Yantai share mounted there). Downloads come back with the answer instead.
  if (job.op === "status") return { id: job.id, code: 0, status: await local.status({ account: relayAccount() }) };
  // company-chrome-only-v1: a page the agent shows the person opens in their Chrome here.
  if (job.op === "open") { const o = local.openUrl(job.argv[0]); process.stdout.write("OPEN_URL " + (o.ok ? (o.chrome ? "chrome" : "system") : o.why) + "\n"); return { id: job.id, code: o.ok ? 0 : 2, status: o }; }
  const ok = local.remoteAllowed(job.argv);
  if (!ok.ok) {
    process.stdout.write("OPENCLI_REFUSED " + ok.why + "\n");
    return { id: job.id, code: 126, refused: ok.why, stderr: "这条命令不能从服务器上调到这台电脑执行（" + ok.why + "）。服务器上的助手只能用这台电脑的浏览器和 OpenCLI 支持的网站。" };
  }
  // company-opencli-collect-v1: a download for the server — written to a folder of this computer's own, then the files
  // go back with the answer and the desk on the server writes them where it asked (as its person).
  if (job.collect) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdh-collect-"));
    const argv = [];
    for (let i = 0; i < job.argv.length; i++) {
      const a = job.argv[i];
      if (a === "--output") { i++; continue; }
      if (a.startsWith("--output=")) continue;
      argv.push(a);
    }
    argv.push("--output", dir);
    const r = await local.run(argv, { timeoutMs: job.timeoutMs });
    const files = [];
    let total = 0;
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (!/\.(jpe?g|png|webp|gif|heic|mp4|mov)$/i.test(e.name)) continue;
        const size = fs.statSync(p).size;
        if (total + size > 48 * 1024 * 1024) continue;
        total += size;
        files.push({ name: path.relative(dir, p).split(path.sep).join("/"), b64: fs.readFileSync(p).toString("base64") });
      }
    })(dir);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    process.stdout.write("OPENCLI_COLLECT " + String(job.argv[0] || "") + " files=" + files.length + " code=" + r.code + "\n");
    return { id: job.id, code: r.code, stdout: r.stdout.slice(-200000), stderr: r.stderr.slice(-200000), files };
  }
  const r = await local.run(job.argv, { timeoutMs: job.timeoutMs });
  process.stdout.write("OPENCLI " + String(job.argv[0] || "") + " code=" + r.code + "\n");
  const cap = (t) => (t.length > 4 * 1024 * 1024 ? t.slice(-4 * 1024 * 1024) : t);
  return { id: job.id, code: r.code, stdout: cap(r.stdout), stderr: cap(r.stderr) };
}
async function localLoop() {
  if (!local) { process.stdout.write("OPENCLI_LOCAL=off (no opencli-local.js)\n"); return; }
  process.stdout.write("OPENCLI_LOCAL=on\n");
  // company-opencli-once-v1: the bridge up from the start, so Chrome's extension is back on it before anyone asks.
  try { if (local.warm) local.warm(); } catch {}
  for (;;) {
    const r = await hubCall("GET", "/_hub/local/next", null, 60000);
    if (r.status === 200 && r.json && typeof r.json.id === "string") {
      let out;
      try { out = await localJob(r.json); } catch (e) { out = { id: r.json.id, code: 1, stderr: "这台电脑上执行出错：" + String((e && e.message) || e) }; }
      await hubCall("POST", "/_hub/local/result", out, 30000);
      continue;
    }
    if (r.status === 204) continue;
    // Signed out, an older hub without the route (404), the server away: ask again a little later.
    await new Promise((res) => setTimeout(res, r.status === 401 || r.status === 404 ? 60000 : 5000));
  }
}
function opencliRoute(req, res) {
  if (req.method !== "POST" || req.headers["x-tdh-local"] !== "1" || !ownPage(req)) { req.resume(); res.writeHead(403); res.end("forbidden"); return; }
  const c = []; let n = 0;
  req.on("data", (x) => { n += x.length; if (n <= 4096) c.push(x); });
  req.on("end", async () => {
    let op = "";
    let page = "";
    try { const b = JSON.parse(Buffer.concat(c).toString("utf8")); op = String(b.op || ""); page = String(b.account || ""); } catch {}
    if (!local) { answerJson(res, { ok: false, state: "no-opencli" }); return; }
    const account = relayAccount() || page;
    try {
      if (op === "status") { answerJson(res, Object.assign({ where: "relay" }, await local.status({ account }))); return; }
      // company-opencli-once-v1: 「重试」 on the one-line notice.
      if (op === "reconnect" && local.reconnect) { answerJson(res, Object.assign({ where: "relay" }, await local.reconnect({ account }))); return; }
      if (op === "reveal") { answerJson(res, local.reveal()); return; }
      if (op === "install-chrome") { answerJson(res, local.installChrome({ force: true })); return; }
      answerJson(res, { ok: false, why: "op" });
    } catch (e) { answerJson(res, { ok: false, state: "error", why: String((e && e.message) || e) }); }
  });
}

// company-chrome-only-v1: the page's links (window.open) open in this computer's Chrome.
function openUrlRoute(req, res) {
  if (req.method !== "POST" || req.headers["x-tdh-local"] !== "1" || !ownPage(req)) { req.resume(); res.writeHead(403); res.end("forbidden"); return; }
  const c = []; let n = 0;
  req.on("data", (x) => { n += x.length; if (n <= 16384) c.push(x); });
  req.on("end", () => {
    let url = "";
    try { url = String(JSON.parse(Buffer.concat(c).toString("utf8")).url || ""); } catch {}
    if (!local || n > 16384) { answerJson(res, { ok: false, why: "off" }); return; }
    const o = local.openUrl(url);
    process.stdout.write("OPEN_URL " + (o.ok ? (o.chrome ? "chrome" : "system") : o.why) + "\n");
    answerJson(res, o);
  });
}

const srv = http.createServer((req, res) => {
  if (!hostOk(req)) { res.writeHead(403); res.end("forbidden"); return; }
  if (req.url === "/_tdh/reveal") { revealRoute(req, res); return; }
  if (req.url === "/company/opencli/local") { opencliRoute(req, res); return; }
  if (req.url === "/company/open-url") { openUrlRoute(req, res); return; }
  if (req.method === "POST" && req.url === "/company/erp/where") { erpWhere(req, res); return; }
  const pathOnly = String(req.url || "").split("?")[0];
  if (req.method === "POST" && pathOnly === "/tdh/shot") { shotRoute(req, res); return; }
  if (req.method === "GET" && pathOnly === "/tdh/picked") {
    const id = new URLSearchParams(String(req.url).split("?")[1] || "").get("id") || "";
    if (shots.has(id)) { pickedRoute(id, res); return; }
  }
  if (req.method === "GET" && /^\/chat\/(tdh\/)?(\?|$)/.test(String(req.url || "")) && /text\/html/i.test(String(req.headers.accept || ""))) { chatPage(req, res); return; }
  const up = https.request({ host: dial, port: sitePort, servername: SITE.hostname, agent, method: req.method, path: PREFIX + req.url, headers: headersFor(req) }, (ures) => {
    const h = Object.assign({}, ures.headers);
    if (h.location && h.location.startsWith(PREFIX + "/")) h.location = h.location.slice(PREFIX.length);
    res.writeHead(ures.statusCode || 502, h);
    ures.pipe(res);
  });
  up.on("error", (e) => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("连不上公司服务器（" + (e.code || e.message) + "）");
  });
  res.on("close", () => up.destroy());
  req.pipe(up);
});

srv.on("upgrade", (req, sock, head) => {
  sock.on("error", () => {});
  if (!hostOk(req)) { sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  const up = tls.connect({ host: dial, port: sitePort, servername: SITE.hostname, ca }, () => {
    const h = headersFor(req);
    h.connection = "Upgrade";
    h.upgrade = req.headers.upgrade || "websocket";
    let s = req.method + " " + PREFIX + req.url + " HTTP/1.1\r\n";
    for (const [k, v] of Object.entries(h)) for (const vv of [].concat(v)) s += k + ": " + vv + "\r\n";
    up.write(s + "\r\n");
    if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  up.on("error", () => sock.destroy());
  sock.on("close", () => up.destroy());
});

srv.listen(PORT, "127.0.0.1", () => {
  process.stdout.write("RELAY_LISTEN=" + srv.address().port + "\n");
  localLoop().catch(() => {});
  // company-chrome-only-v1: a computer without Chrome gets it (the user: 「新用户默认下载chrome」).
  if (local) { try { const c = local.ensureChromeAtStart(); process.stdout.write("CHROME " + c.state + "\n"); } catch {} }
});
