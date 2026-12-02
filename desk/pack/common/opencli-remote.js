// company-opencli-local-v1: `opencli` for a desk that runs on the company server (server/desk_hub.js sets TDH_DESK_HUB
// for its kernels; bin\opencli.cmd and the agent's opencli tool come here). The call does not run on the server: it goes
// to the hub as this desk's person (the kernel's own gateway token is theirs) and runs on their own computer, through
// that computer's relay (desk-hub-relay.js, opencli-local.js), in their own Chrome. Output and exit code as OpenCLI's.
//
//   node opencli-remote.js <opencli args...>     one OpenCLI command on the person's computer
//   node opencli-remote.js --tdh-status          that computer's browser connection, as JSON (opencli-local.js status())
//   node opencli-remote.js --tdh-open <url>      company-chrome-only-v1: show the person that page in their own Chrome
"use strict";
const http = require("http");

function call(op, argv, timeoutMs, collect) {
  const hub = String(process.env.TDH_DESK_HUB || "").replace(/\/+$/, "");
  const token = String(process.env.GROK_API_KEY || "").trim();
  if (!hub || !token) return Promise.resolve({ status: 0, json: { ok: false, error: "no-hub", hint: "这不是服务器上的工作台，没有可转去的电脑。" } });
  const u = new URL(hub + "/_hub/local/run");
  const raw = Buffer.from(JSON.stringify({ op, argv: argv || [], timeoutMs: timeoutMs || 120000, collect: !!collect }));
  return new Promise((resolve) => {
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "POST", timeout: (timeoutMs || 120000) + 40000,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "Content-Length": raw.length } }, (res) => {
      const c = []; res.on("data", (x) => c.push(x));
      res.on("end", () => { let j = null; try { j = JSON.parse(Buffer.concat(c).toString("utf8")); } catch {} resolve({ status: res.statusCode, json: j || {} }); });
    });
    r.on("error", (e) => resolve({ status: 0, json: { ok: false, error: "hub-unreachable", hint: "连不上服务器上的工作台（" + (e.code || e.message) + "）。" } }));
    r.on("timeout", () => { r.destroy(); resolve({ status: 0, json: { ok: false, error: "timeout", hint: "等你电脑上的结果超时了。" } }); });
    r.end(raw);
  });
}

// company-opencli-collect-v1: `<site> download … --output <folder on the server>`: the person's computer downloads into
// a folder of its own and sends the files back; they are written here, under the folder asked for, as this desk's person.
function outputOf(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--output" && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith("--output=")) return args[i].slice(9);
  }
  return "";
}
function collects(args) {
  const pos = args.filter((a, i) => !a.startsWith("-") && !(i > 0 && (args[i - 1] === "--output" || args[i - 1] === "--profile")));
  return pos[1] === "download" && !!outputOf(args);
}
function writeFiles(dest, files) {
  const fs = require("fs");
  const path = require("path");
  const root = path.resolve(dest);
  const saved = [];
  for (const f of files || []) {
    const rel = String(f.name || "").replace(/\\/g, "/").split("/").filter((p) => p && p !== "." && p !== "..").join(path.sep);
    if (!rel) continue;
    const p = path.join(root, rel);
    if (!p.startsWith(root + path.sep)) continue;
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.from(String(f.b64 || ""), "base64"));
    saved.push(p);
  }
  return saved;
}

module.exports = { call, collects, outputOf, writeFiles };

if (require.main === module) {
  const args = process.argv.slice(2);
  const timeoutMs = Number(process.env.TDH_OPENCLI_TIMEOUT_MS) || 120000;
  const status = args.length === 1 && args[0] === "--tdh-status";
  const open = args.length === 2 && args[0] === "--tdh-open";
  const collect = !status && !open && collects(args);
  call(status ? "status" : open ? "open" : "run", status ? [] : open ? [args[1]] : args, open ? 30000 : timeoutMs, collect).then(({ status: code, json }) => {
    if (code !== 200) {
      process.stderr.write((json.hint || json.error || "转到你电脑上的 OpenCLI 没成功") + "\n");
      process.exit(code === 409 ? 3 : 1);
    }
    if (status || open) { process.stdout.write(JSON.stringify(json.status || {}) + "\n"); process.exit(open && !(json.status && json.status.ok) ? 2 : 0); }
    if (json.stdout) process.stdout.write(json.stdout);
    if (json.stderr) process.stderr.write(json.stderr);
    if (collect) {
      let saved = [];
      try { saved = writeFiles(outputOf(args), json.files); } catch (e) { process.stderr.write("没写进 " + outputOf(args) + "：" + ((e && e.message) || e) + "\n"); process.exit(1); }
      process.stdout.write("\n" + saved.map((p) => "SAVED " + p).join("\n") + "\n");
      if (!saved.length && json.code === 0) process.stderr.write("你电脑上下载完了，但没有拿回图片（可能这条笔记没有图）。\n");
    }
    process.exit(Number.isInteger(json.code) ? json.code : 1);
  });
}
