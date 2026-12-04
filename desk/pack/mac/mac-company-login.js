#!/usr/bin/env node
// Roster POST like Win AppHost. IPv4 only. Bundled node. No python3 / CLT.
"use strict";

const dns = require("dns");
const fs = require("fs");
const https = require("https");
const os = require("os");
const path = require("path");
const { URL } = require("url");
// company-mac-offlan-resolve-v1: the server's name away from the office too (start.command preloads it as well).
try { require(path.join(__dirname, "mac-resolve.js")); } catch { /* an older pack without it */ }

function macWork(winPath) {
  const pth = String(winPath || "").replace(/\\/g, "/").trim();
  const key = "dsh/company";
  const i = pth.toLowerCase().indexOf(key);
  if (i < 0) return "";
  const rel = pth.slice(i + key.length).replace(/^\/+/, "");
  const root = path.join(os.homedir(), "company");
  return rel ? path.join(root, rel) : root;
}

function write(dest, text, mode) {
  fs.writeFileSync(dest, text, { encoding: "utf8" });
  if (mode) fs.chmodSync(dest, mode);
}

// Exit codes start.command tells apart (company-mac-offlan-resolve-v1); before, every failure read as a wrong password:
//   3 the server was not reached (name not found, no connection, timeout)   4 account or password wrong
//   5 too many failed tries (15 minutes)   6 the server answered something else   2 this script's own setup
const UNREACHED = 3;
const BAD_LOGIN = 4;
const TOO_MANY = 5;
const ODD = 6;
function fail(msg, code) {
  process.stderr.write(String(msg) + "\n");
  process.exit(code || 2);
}

const urlRaw = process.env.LOGIN_URL;
const tokPath = process.env.TOKFILE;
// company-login-sms-v1 / company-login-remember-v1: LOGIN_MODE password (LOGIN_USER, LOGIN_PASS), sms-code (LOGIN_PHONE:
// ask for a text code), sms (LOGIN_PHONE, LOGIN_CODE), resume (the remembered device token in remember.token), forget
// (退出登录: the token forgotten on the server and here). A sign-in asks to be remembered on this Mac (device.id, as
// desk-lease.js keeps it) unless LOGIN_REMEMBER=0. More exit codes: 7 codes are off at this site, 8 the remembered
// sign-in is over (expired, forgotten, another device). A line HINT=<words> says what the server said, for the dialog.
const SMS_OFF = 7;
const EXPIRED = 8;
const mode = process.env.LOGIN_MODE || "password";
if (!urlRaw || !tokPath) fail("login-env-missing");
const rc8 = path.dirname(tokPath);
const rememberPath = path.join(rc8, "remember.token");

function deviceId() {
  const p = path.join(rc8, "device.id");
  let id = "";
  try { id = fs.readFileSync(p, "utf8").trim(); } catch { /* first time */ }
  if (/^[A-Za-z0-9._-]{8,80}$/.test(id)) return id;
  id = "dev-" + require("crypto").randomBytes(8).toString("hex");
  fs.mkdirSync(rc8, { recursive: true });
  write(p, id + "\n", 0o600);
  return id;
}

let u;
try {
  u = new URL(urlRaw);
} catch {
  fail("login-url-bad");
}
const base = (u.pathname || "/company/login").replace(/\/+$/, "");
let route = base;
let payload;
const remember = process.env.LOGIN_REMEMBER !== "0";
if (mode === "password") {
  if (!process.env.LOGIN_USER || !process.env.LOGIN_PASS) fail("login-env-missing");
  payload = { username: process.env.LOGIN_USER, password: process.env.LOGIN_PASS };
} else if (mode === "sms-code") {
  route = base + "/sms-code";
  payload = { phone: process.env.LOGIN_PHONE || "" };
} else if (mode === "sms") {
  route = base + "/sms";
  payload = { phone: process.env.LOGIN_PHONE || "", code: process.env.LOGIN_CODE || "" };
} else if (mode === "resume" || mode === "forget") {
  route = base + "/" + mode;
  let tok = "";
  try { tok = fs.readFileSync(rememberPath, "utf8").trim(); } catch { /* none */ }
  if (mode === "forget") try { fs.unlinkSync(rememberPath); } catch { /* none */ }
  if (!/^tdhr_[0-9a-f]{32}$/.test(tok)) {
    if (mode === "forget") process.exit(0);
    fail("login-no-remember", EXPIRED);
  }
  payload = { token: tok };
} else {
  fail("login-mode-bad");
}
if (mode === "password" || mode === "sms" || mode === "resume") {
  payload.device_id = deviceId();
  if (mode !== "resume" && remember) payload.remember = true;
}
const body = JSON.stringify(payload);
const port = Number(u.port || 443);

// company-operator-entry-v1：运营版经公网网关入口登录（TDH_ENTRY_CA 是那家入口的 CA 证书文件），密码要过公网，
// 所以必须校验证书：同时认本包的公司根证书（company-ca.crt）和入口 CA，证书上的名字必须是站点名。
// 员工的包没有这个变量，照旧（在局域网 / 隧道里连）。
// company-employee-entry-v1：员工的包带了公司入口的 CA（vendor/entry-ca.crt）时，不管这次走局域网还是入口，都校验证书：
// 公司根证书或入口 CA 签的、名字是站点名的才认（离开公司时地址会换成入口，密码要过公网）。
const VENDOR_ENTRY_CA = path.join(__dirname, "vendor", "entry-ca.crt");
const ENTRY_CA = String(process.env.TDH_ENTRY_CA || "").trim() || (fs.existsSync(VENDOR_ENTRY_CA) ? VENDOR_ENTRY_CA : "");
function tlsTrust() {
  if (!ENTRY_CA) return { rejectUnauthorized: false };
  const ca = [];
  try { ca.push(fs.readFileSync(ENTRY_CA)); } catch { fail("login-entry-ca-missing"); }
  try { ca.push(fs.readFileSync(path.join(__dirname, "company-ca.crt"))); } catch { /* 只认入口 CA */ }
  return { ca, rejectUnauthorized: true };
}
const TLS_BAD = /^(?:CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_TLS_CERT|ERR_SSL|HOSTNAME_MISMATCH)/;

function hintOf(j) {
  const h = j && typeof j.hint === "string" ? j.hint.replace(/[\r\n"\\]/g, " ").slice(0, 120) : "";
  if (h) process.stdout.write("HINT=" + h + "\n");
}

function signedIn(hit) {
  fs.mkdirSync(rc8, { recursive: true });
  write(tokPath, String(hit.gw_token).trim() + "\n", 0o600);
  if (hit.smb_user && hit.smb_pass) {
    write(path.join(rc8, "smb.user"), String(hit.smb_user).trim() + "\n");
    write(path.join(rc8, "smb.pass"), String(hit.smb_pass).trim() + "\n", 0o600);
  }
  const pers = macWork(hit.personal);
  const org = macWork(hit.org);
  if (pers) write(path.join(rc8, "work.personal"), pers + "\n");
  if (org) write(path.join(rc8, "work.org"), org + "\n");
  if (hit.role) write(path.join(rc8, "login.role"), String(hit.role).trim() + "\n");
        if (hit.login) write(path.join(rc8, "login.name"), String(hit.login).trim() + "\n");
  // company-remember-login-v1: the account dialog offers the last account that signed in here (a name, not a password; kept on logout).
  if (hit.login) write(path.join(rc8, "last.login"), String(hit.login).trim() + "\n");
  // company-desk-server-mode-v1: this person's desk runs on the company server; start.command starts only the relay.
  const serverDesk = path.join(rc8, "server.desk");
  if (hit.server_desk === true) write(serverDesk, "1\n");
  else { try { fs.unlinkSync(serverDesk); } catch { /* none */ } }
  if (mode === "sms" && payload.phone) write(path.join(rc8, "last.phone"), String(payload.phone).replace(/[^0-9+]/g, "") + "\n");
  // company-login-remember-v1: this Mac stays signed in for 30 days (退出登录 forgets it).
  if (hit.remember_token && /^tdhr_[0-9a-f]{32}$/.test(String(hit.remember_token))) write(rememberPath, String(hit.remember_token) + "\n", 0o600);
  process.stdout.write("LOGIN_OK=" + String(hit.login || "") + "\n");
}

dns.lookup(u.hostname, { family: 4 }, (err, addr) => {
  if (err) fail("login-unreached:" + (err.code || err.message || err), UNREACHED);
  const req = https.request(
    {
      hostname: addr,
      port,
      path: route,
      method: "POST",
      servername: u.hostname,
      headers: {
        Host: u.host,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        Connection: "close",
      },
      ...tlsTrust(),
      timeout: 20000,
    },
    (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        let hit = null;
        try {
          hit = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          hit = null;
        }
        if (res.statusCode >= 400) hintOf(hit);
        if (mode === "forget") process.exit(0);
        if (mode === "resume" && (res.statusCode === 401 || res.statusCode === 403)) {
          try { fs.unlinkSync(rememberPath); } catch { /* gone */ }
          fail("login-expired", EXPIRED);
        }
        if (res.statusCode === 401 || res.statusCode === 403) fail("login-http:" + res.statusCode, BAD_LOGIN);
        if (res.statusCode === 429) fail("login-http:429", TOO_MANY);
        // company-login-gateway-v1 (一通达, 2026-12-05: the server dropped off its cloud entry and the sign-in page said
        // 「账号或密码不对」): 502 / 504 without a JSON body is the entry (or the site's own proxy) saying the server
        // behind it did not answer. That is "not reached", not a wrong password.
        if ((res.statusCode === 502 || res.statusCode === 504 || (res.statusCode === 503 && !hit))) {
          process.stdout.write("HINT=公司服务器现在没有回应（入口连不到它）。不是账号或密码的问题，请稍后再试；一直这样请找管理员。\n");
          fail("login-gateway:" + res.statusCode, ODD);
        }
        if (res.statusCode === 503 && hit && hit.error === "sms-off") fail("login-sms-off", SMS_OFF);
        if (res.statusCode >= 400) fail("login-http:" + res.statusCode, ODD);
        if (!hit) fail("login-json", ODD);
        if (mode === "sms-code") {
          if (!hit.ok) fail("login-sms-code", ODD);
          process.stdout.write("SMS_SENT=1\n");
          process.exit(0);
        }
        if (!hit.ok || !hit.gw_token) {
          fail("login-" + String(hit.error || "no-token"), hit.error === "bad-login" ? BAD_LOGIN : ODD);
        }
        signedIn(hit);
        process.exit(0); // do not wait for a system lookup still pending (company-mac-offlan-resolve-v1)
      });
    }
  );
  req.on("timeout", () => {
    req.destroy();
    fail("login-timeout", UNREACHED);
  });
  req.on("error", (e) => {
    const code = String(e && (e.code || e.message) || e);
    if (ENTRY_CA && TLS_BAD.test(code)) {
      // 不是「连不上」：对方的证书不是这家公司或这家入口签的。不发密码，说清楚。
      process.stdout.write("HINT=入口的证书对不上（" + code.replace(/[\r\n"\\]/g, " ").slice(0, 60) + "），没有发送密码。请确认入口地址和入口证书是同一家客户的。\n");
      fail("login-tls:" + code, ODD);
    }
    fail("login-unreached:" + code, UNREACHED);
  });
  req.write(body);
  req.end();
});
