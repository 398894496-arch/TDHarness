// company-opencli-async-v1: an OpenCLI call (5–20 s; on a server desk it runs on the person's own computer) must not
// hold the kernel. BIGDAY 2026-12-03: with spawnSync the page, the chat and the person's next message waited the
// whole search, and the hub's requests to the kernel came back HTTP 502. This runs a slow stand-in OpenCLI through the
// opencli tool's runner and checks the kernel's event loop kept turning while it ran, and the result is unchanged.
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oc-async-"));
  const fake = path.join(dir, "fake-opencli.js");
  fs.writeFileSync(fake, [
    "const a = process.argv.slice(2);",
    "setTimeout(() => {",
    "  if (a[0] === 'fail') { process.stderr.write('auth required'); process.exit(77); }",
    "  process.stdout.write(JSON.stringify({ argv: a }));",
    "}, 1500);",
  ].join("\n"));
  process.env.OPENCLI_BIN = fake;
  delete process.env.TDH_DESK_HUB;
  const shell = await import(pathToFileURL(path.join(root, "desk/plugins/company-shell/lib/index.js")).href);

  // The loop turns while the call runs: a 50 ms tick should fire ~30 times in 1.5 s; spawnSync gave 0.
  let ticks = 0;
  const iv = setInterval(() => { ticks++; }, 50);
  const t0 = Date.now();
  const pending = shell.runOpencliAction({ action: "run", argv: ["xiaohongshu", "search", "草坪婚礼 长桌", "--limit", "4"] });
  assert.ok(pending && typeof pending.then === "function", "runOpencliAction returns a promise");
  const r = await pending;
  clearInterval(iv);
  const ms = Date.now() - t0;
  assert.ok(ms >= 1400, "waited for the call (" + ms + " ms)");
  assert.ok(ticks >= 15, "kernel kept turning while OpenCLI ran: " + ticks + " ticks in " + ms + " ms");
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.status, "run-ok");
  assert.deepStrictEqual(JSON.parse(r.log).argv, ["xiaohongshu", "search", "草坪婚礼 长桌", "--limit", "4"], "argv and Chinese text unchanged");

  // A failing call still reads as before (exit code, stderr in the log).
  const f = await shell.runOpencliAction({ action: "run", argv: ["fail"] });
  assert.strictEqual(f.ok, false);
  assert.strictEqual(f.status, "run-fail");
  assert.ok(/auth required/.test(f.log), "stderr in the log");

  // The source keeps the run path off spawnSync.
  const src = fs.readFileSync(path.join(root, "desk/plugins/company-shell/lib/index.js"), "utf8");
  const body = src.slice(src.indexOf("function spawnOpencli("), src.indexOf("function spawnOpencli(") + 600);
  assert.ok(!/spawnSync\(/.test(body), "spawnOpencli does not use spawnSync");
  for (const s of ["async function remoteOpencliStatus()", "export async function openInPersonsChrome(url)", "const o = await openInPersonsChrome(url);", "export async function runOpencliAction(args)"]) {
    assert.ok(src.includes(s), "kernel: " + s);
  }
  const hub = fs.readFileSync(path.join(root, "server/desk_hub.js"), "utf8");
  assert.ok(/headers: uh, agent: false \}/.test(hub), "hub: a fresh connection to the kernel for each request");
  assert.ok(hub.includes('log("DESK_PROXY_FAIL"'), "hub: a failed proxy says why in its log");

  fs.rmSync(dir, { recursive: true, force: true });
  console.log("OPENCLI_ASYNC_OK ticks=" + ticks + " ms=" + ms);
})().catch((e) => { console.error(e); process.exit(1); });
