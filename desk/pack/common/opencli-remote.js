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

function call(op, argv, timeoutMs) {
  const hub = String(process.env.TDH_DESK_HUB || "").replace(/\/+$/, "");
  const token = String(process.env.GROK_API_KEY || "").trim();
  if (!hub || !token) return Promise.resolve({ status: 0, json: { ok: false, error: "no-hub", hint: "这不是服务器上的工作台，没有可转去的电脑。" } });
  const u = new URL(hub + "/_hub/local/run");
  const raw = Buffer.from(JSON.stringify({ op, argv: argv || [], timeoutMs: timeoutMs || 120000 }));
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

module.exports = { call };

if (require.main === module) {
  const args = process.argv.slice(2);
  const timeoutMs = Number(process.env.TDH_OPENCLI_TIMEOUT_MS) || 120000;
  const status = args.length === 1 && args[0] === "--tdh-status";
  const open = args.length === 2 && args[0] === "--tdh-open";
  call(status ? "status" : open ? "open" : "run", status ? [] : open ? [args[1]] : args, open ? 30000 : timeoutMs).then(({ status: code, json }) => {
    if (code !== 200) {
      process.stderr.write((json.hint || json.error || "转到你电脑上的 OpenCLI 没成功") + "\n");
      process.exit(code === 409 ? 3 : 1);
    }
    if (status || open) { process.stdout.write(JSON.stringify(json.status || {}) + "\n"); process.exit(open && !(json.status && json.status.ok) ? 2 : 0); }
    if (json.stdout) process.stdout.write(json.stdout);
    if (json.stderr) process.stderr.write(json.stderr);
    process.exit(Number.isInteger(json.code) ? json.code : 1);
  });
}
