// Proof for company-opencli-once-v1 (BIGDAY, 2026-12-03: 「opencli一个账号一台电脑能不能不要反复提示」). A Mac that had been
// connected showed the whole 「连接浏览器」 install card again after the day's releases: Chrome was closed, and the bridge
// (OpenCLI's daemon) had been started anew; doctor only said 「extension not connected」 and that was read as 「not
// installed」. Proved here:
//   1. desk/pack/common/opencli-local.js (a stand-in OpenCLI and a stand-in bridge on a port of its own):
//      - never connected, Chrome open, bridge running a while: extension-missing at once, not known;
//      - Chrome not running: chrome-closed (not 「missing」);
//      - connected once: written down for this account on this computer (hashed: no name, no hardware id in the file);
//        after that the same account here is `known` whatever the state; another account, or another computer, is not;
//      - a bridge just started: the extension is waited for and comes back -> connected (no card at all);
//        a young bridge whose extension never comes stops waiting once the bridge is no longer young;
//      - 「重试」 (reconnect): Chrome opened when it is not running, the extension waited for whatever the bridge's age;
//      - warm(): the bridge brought up at start.
//   2. desk/pack/common/desk-hub-relay.js, the real relay process: the card's status names the account as this site and
//      the person signed in (login.name next to the token) and the computer keeps it; 「重试」 reaches reconnect; the
//      bridge is brought up when the relay starts; the agent's status (from the server) uses the same account.
//   3. desk/plugins/company-shell/lib/client.js rendered (React 18 in jsdom; OPENCLI_NODE_MODULES or SCHED_NODE_MODULES:
//      react, react-dom, jsdom — CI installs react 18.3.1, jsdom 25.0.1):
//      - never connected: the full install guide;
//      - known (by the computer, or by the page's own storage when the computer could not be asked): nothing at all
//        (company-opencli-silent-v1, the user 2026-12-03: 「又在提醒 浏览器没连上！」), no card, no steps; the page asks
//        again by itself and turns to 「浏览器已连接」; a newer extension is still one line (it needs the person's hand);
//      - when the browser is wanted (browserNeeded: 搜一批): not connected -> one toast with 「重试」, which sends reconnect;
//      - with 档期 on: 档期's own rows right under the date.
//   4. index.js: the agent's doctor says chrome-closed / a known computer instead of install steps.
// Prints OPENCLI_ONCE_PROVE_OK=1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..");
const common = path.join(repo, "desk", "pack", "common");
const lib = path.join(repo, "desk", "plugins", "company-shell", "lib");
const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "opencli-once-"));
const ok = (m) => console.log("ok   " + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

// ---- a stand-in OpenCLI: doctor answers as the file says, and is counted ----
const pkg = path.join(tmp, "pkg");
fs.mkdirSync(path.join(pkg, "dist", "src"), { recursive: true });
fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "@jackwener/opencli", version: "2.0.3" }));
fs.writeFileSync(path.join(pkg, "cli-manifest.json"), "[]");
const doctorFile = path.join(tmp, "doctor.state");
const doctorLog = path.join(tmp, "doctor.log");
fs.writeFileSync(path.join(pkg, "dist", "src", "main.js"), [
	"const fs = require('fs');",
	"const a = process.argv.slice(2);",
	"if (a[0] === 'doctor') {",
	"  fs.appendFileSync(process.env.FAKE_DOCTOR_LOG, 'doctor\\n');",
	"  const s = fs.readFileSync(process.env.FAKE_DOCTOR_FILE, 'utf8').trim();",
	"  console.log(JSON.stringify({ ok: true, data: { extensionConnected: s !== 'missing', extensionOutdated: s === 'outdated', extensionVersion: '1.0.27', latestExtensionVersion: '1.0.27' } }));",
	"  process.exit(0);",
	"}",
	"process.exit(0);",
].join("\n"));
const setDoctor = (s) => fs.writeFileSync(doctorFile, s);
const doctorCalls = () => (fs.existsSync(doctorLog) ? fs.readFileSync(doctorLog, "utf8").split("\n").filter(Boolean).length : 0);
setDoctor("missing");
const ext = path.join(tmp, "ext");
fs.mkdirSync(ext);
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify({ name: "OpenCLI", version: "1.0.27" }));
const home = path.join(tmp, "home");
const fakeChrome = path.join(tmp, "Google Chrome.app");
fs.mkdirSync(fakeChrome);

// ---- a stand-in bridge (OpenCLI's daemon): /status as `bridge` says; it can hand the extension back after n looks ----
const bridge = { ext: false, uptime: 300, polls: 0, connectAfter: 0, ageStep: 0 };
const daemon = http.createServer((req, res) => {
	assert.equal(req.headers["x-opencli"], "1", "the bridge's status needs its header");
	bridge.polls += 1;
	bridge.uptime += bridge.ageStep;
	if (bridge.connectAfter && bridge.polls >= bridge.connectAfter) { bridge.ext = true; setDoctor("connected"); }
	res.writeHead(200, { "Content-Type": "application/json" });
	res.end(JSON.stringify({ ok: true, extensionConnected: bridge.ext, uptime: bridge.uptime, profiles: [] }));
});
await new Promise((r) => daemon.listen(0, "127.0.0.1", r));
const bridgeAt = (o) => { Object.assign(bridge, { ext: false, uptime: 300, polls: 0, connectAfter: 0, ageStep: 0 }, o || {}); };

const env = {
	TDH_OPENCLI_MAIN: path.join(pkg, "dist", "src", "main.js"), TDH_OPENCLI_EXT: ext, TDH_OPENCLI_HOME: home,
	TDH_OPENCLI_DAEMON: "http://127.0.0.1:" + daemon.address().port, TDH_OPENCLI_WAIT_STEP_MS: "200",
	TDH_CHROME_PATH: fakeChrome, TDH_CHROME_RUNNING: "1", TDH_DEVICE_ID: "mac-A", TDH_CHROME_AUTO: "0",
	FAKE_DOCTOR_FILE: doctorFile, FAKE_DOCTOR_LOG: doctorLog,
};
Object.assign(process.env, env);
const localPath = path.join(common, "opencli-local.js");
const fresh = () => { delete require.cache[require.resolve(localPath)]; return require(localPath); };
let L = fresh();
const ACC = "tdh-bigday.local/郑飞飞";

// ---- 1. opencli-local.js ----
{
	bridgeAt();
	setDoctor("missing");
	let t = Date.now();
	let st = await L.status({ account: ACC });
	assert.equal(st.state, "extension-missing", JSON.stringify(st));
	assert.equal(st.known, false, "never connected here");
	assert.ok(Date.now() - t < 5000, "a bridge running a while is not waited on");
	assert.ok(!fs.existsSync(L.connectedFile()), "nothing written before a connection");
	process.env.TDH_CHROME_RUNNING = "0";
	st = await L.status({ account: ACC });
	assert.equal(st.state, "chrome-closed", "Chrome not running is its own state: " + JSON.stringify(st));
	assert.equal(st.known, false);
	ok("never connected: Chrome open -> extension-missing at once; Chrome closed -> chrome-closed; not known");

	process.env.TDH_CHROME_RUNNING = "1";
	setDoctor("connected");
	bridgeAt({ ext: true });
	st = await L.status({ account: ACC });
	assert.equal(st.state, "connected");
	assert.equal(st.known, true, "known once connected");
	assert.ok(st.firstConnectedAt > 0 && st.lastConnectedAt >= st.firstConnectedAt);
	const file = L.connectedFile();
	assert.equal(file, path.join(home, "TDH浏览器扩展", ".connected.json"), "kept in the person's own folder on this computer");
	const raw = fs.readFileSync(file, "utf8");
	assert.ok(!raw.includes("郑飞飞") && !raw.includes("bigday") && !raw.includes("mac-A"), "hashed: no account, no hardware id in the file: " + raw);
	assert.equal(Object.keys(JSON.parse(raw).seen).length, 1, "one record: this account on this computer");
	ok("connected once: written down for this account on this computer (hashed)");

	setDoctor("missing");
	bridgeAt();
	process.env.TDH_CHROME_RUNNING = "0";
	st = await L.status({ account: ACC });
	assert.ok(st.state === "chrome-closed" && st.known === true, "known, Chrome closed: " + JSON.stringify(st));
	process.env.TDH_CHROME_RUNNING = "1";
	st = await L.status({ account: ACC });
	assert.ok(st.state === "extension-missing" && st.known === true, "known, extension off: " + JSON.stringify(st));
	st = await L.status({ account: "tdh-bigday.local/bobi" });
	assert.equal(st.known, false, "another account on this computer is not known");
	process.env.TDH_DEVICE_ID = "mac-B";
	L = fresh();
	st = await L.status({ account: ACC });
	assert.equal(st.known, false, "the same account on another computer is not known");
	process.env.TDH_DEVICE_ID = "mac-A";
	L = fresh();
	assert.ok(L.wasConnected(ACC) && !L.wasConnected("tdh-bigday.local/bobi"), "back on the first computer: known again");
	ok("after that: known on this computer whatever the state; not for another account or another computer");

	// Upgrading from a TDH without this record: OpenCLI's own note that its extension said hello here counts once.
	const home2 = path.join(tmp, "home2");
	fs.mkdirSync(path.join(home2, ".opencli"), { recursive: true });
	fs.writeFileSync(path.join(home2, ".opencli", "update-check.json"), JSON.stringify({ latestVersion: "2.0.3", extensionLastSeenAt: 1796244548194 }));
	process.env.TDH_OPENCLI_HOME = home2;
	setDoctor("missing");
	bridgeAt();
	process.env.TDH_CHROME_RUNNING = "0";
	st = await L.status({ account: ACC });
	assert.ok(st.state === "chrome-closed" && st.known === true && st.firstConnectedAt === 1796244548194, "seeded from OpenCLI's note: " + JSON.stringify(st));
	st = await L.status({ account: "tdh-bigday.local/bobi" });
	assert.equal(st.known, false, "only once: the next account is not seeded");
	fs.rmSync(path.join(home2, "TDH浏览器扩展"), { recursive: true, force: true });
	fs.writeFileSync(path.join(home2, ".opencli", "update-check.json"), JSON.stringify({ latestVersion: "2.0.3" }));
	st = await L.status({ account: ACC });
	assert.equal(st.known, false, "no note from OpenCLI, no record: not known");
	process.env.TDH_OPENCLI_HOME = home;
	process.env.TDH_CHROME_RUNNING = "1";
	ok("upgrading: OpenCLI's own 「extension seen here」 note stands for the first account once; never without it");

	// A bridge just started (an update, a site switch): the extension's retry comes round within seconds.
	setDoctor("missing");
	bridgeAt({ uptime: 2, connectAfter: 3 });
	t = Date.now();
	st = await L.status({ account: ACC });
	assert.equal(st.state, "connected", "waited for the extension and it came back: " + JSON.stringify(st));
	assert.ok(st.waited && bridge.polls >= 3, "asked the bridge until it had the extension");
	// A young bridge whose extension never comes: stop once it is no longer young.
	setDoctor("missing");
	bridgeAt({ uptime: 2, ageStep: 15 });
	t = Date.now();
	st = await L.status({ account: ACC });
	assert.equal(st.state, "extension-missing");
	assert.ok(bridge.polls >= 2 && bridge.polls <= 6 && Date.now() - t < 8000, "stopped when the bridge was no longer young: polls=" + bridge.polls);
	ok("a bridge just started: the extension is waited for (connected without a card); not forever");

	// 「重试」: Chrome closed -> opened, then the extension waited for whatever the bridge's age.
	setDoctor("missing");
	bridgeAt({ uptime: 999, connectAfter: 2 });
	process.env.TDH_CHROME_RUNNING = "0";
	st = await L.reconnect({ account: ACC });
	assert.ok(st.chromeStarted === true, "Chrome opened: " + JSON.stringify(st));
	process.env.TDH_CHROME_RUNNING = "1";
	setDoctor("missing");
	bridgeAt({ uptime: 999, connectAfter: 3 });
	st = await L.reconnect({ account: ACC });
	assert.ok(st.state === "connected" && st.chromeStarted === false, "Chrome open: waited for the extension on an old bridge: " + JSON.stringify(st));
	ok("重试 (reconnect): Chrome opened when closed; the extension waited for on a bridge of any age");

	const before = doctorCalls();
	assert.equal(L.warm(), true);
	for (let i = 0; i < 50 && doctorCalls() === before; i++) await sleep(100);
	assert.equal(doctorCalls(), before + 1, "warm(): the bridge brought up once");
	ok("warm(): the bridge up at start, so the extension finds it before anyone asks");
}

// ---- 2. the real relay ----
{
	const rc = path.join(tmp, "rc");
	fs.mkdirSync(rc);
	fs.writeFileSync(path.join(rc, "gw.token"), "dsh_relayToken0123456789\n");
	fs.writeFileSync(path.join(rc, "login.name"), "郑飞飞\n");
	const port = await freePort();
	const before = doctorCalls();
	setDoctor("missing");
	bridgeAt();
	const relay = spawn(process.execPath, [path.join(common, "desk-hub-relay.js"), "--site", "https://tdh-bigday.local:8443", "--connect", "127.0.0.1", "--port", String(port),
		"--token-file", path.join(rc, "gw.token"), "--ca", path.join(tmp, "no-ca.crt")], { env: Object.assign({}, process.env, { TDH_CHROME_RUNNING: "0" }), stdio: ["ignore", "pipe", "pipe"] });
	let out = "";
	relay.stdout.on("data", (x) => (out += x));
	relay.stderr.on("data", (x) => (out += x));
	for (let i = 0; i < 100 && !/RELAY_LISTEN=/.test(out); i++) await sleep(100);
	assert.match(out, /RELAY_LISTEN=/, out);
	for (let i = 0; i < 50 && doctorCalls() === before; i++) await sleep(100);
	assert.ok(doctorCalls() > before, "the relay brings the bridge up when it starts");
	const ask = (op, account) => new Promise((resolve, reject) => {
		const raw = Buffer.from(JSON.stringify({ op, account }));
		const r = http.request({ host: "127.0.0.1", port, path: "/company/opencli/local", method: "POST",
			headers: { host: "127.0.0.1:" + port, "content-type": "application/json", "x-tdh-local": "1", "content-length": raw.length } }, (res) => {
			const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve(JSON.parse(Buffer.concat(c).toString("utf8"))));
		});
		r.on("error", reject);
		r.end(raw);
	});
	let st = await ask("status", "page-said-someone-else");
	assert.ok(st.where === "relay" && st.state === "chrome-closed" && st.known === true,
		"the relay names the account itself (site + login.name), which was connected here in part 1: " + JSON.stringify(st));
	fs.writeFileSync(path.join(rc, "login.name"), "bobi\n");
	st = await ask("status", "");
	assert.equal(st.known, false, "another person signed in on this computer: not known");
	fs.writeFileSync(path.join(rc, "login.name"), "郑飞飞\n");
	bridgeAt({ uptime: 999, connectAfter: 2 });
	st = await ask("reconnect", "");
	assert.ok(st.where === "relay" && "chromeStarted" in st, "重试 reaches reconnect: " + JSON.stringify(st));
	relay.kill();
	const relaySrc = fs.readFileSync(path.join(common, "desk-hub-relay.js"), "utf8");
	assert.ok(relaySrc.includes('status: await local.status({ account: relayAccount() })'), "the agent's status (from the server) uses the same account");
	ok("relay: account = this site + the person signed in; kept across pages; 重试 -> reconnect; bridge up at start");
}

// ---- 3. client.js rendered ----
const mods = process.env.OPENCLI_NODE_MODULES || process.env.SCHED_NODE_MODULES;
const clientSrc = fs.readFileSync(path.join(lib, "client.js"), "utf8");
assert.ok(/"\.cs-browser-line \{[^"]*white-space: nowrap;/.test(clientSrc), "the line stays one line (nowrap, ellipsis)");
if (!mods || !fs.existsSync(path.join(mods, "jsdom"))) {
	console.log("skip render: set OPENCLI_NODE_MODULES (react, react-dom, jsdom) to render the card");
} else {
	const req = createRequire(path.join(mods, "x.js"));
	const { JSDOM } = req("jsdom");
	const REACT = fs.readFileSync(path.join(mods, "react", "umd", "react.production.min.js"), "utf8");
	const REACT_DOM = fs.readFileSync(path.join(mods, "react-dom", "umd", "react-dom.production.min.js"), "utf8");
	const wedding = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "schedule", "wedding.json"), "utf8"));
	// answers: list of status answers in order (the last one repeats); sched: 档期 on.
	const page = (answers, o) => {
		const opt0 = o || {};
		const dom = new JSDOM('<!doctype html><html><head></head><body><div id="col"></div></body></html>', { runScripts: "outside-only", pretendToBeVisual: true, url: "http://127.0.0.1:17852/" });
		const w = dom.window;
		const asked = [];
		if (opt0.knownHere) w.localStorage.setItem("tdh.browser.known.-", "1");
		w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
		w.fetch = async (u, opt) => {
			const body = opt && opt.body ? JSON.parse(opt.body) : {};
			const reply = (status, obj) => ({ ok: status < 400, status, json: async () => obj, text: async () => JSON.stringify(obj) });
			if (u === "/company/opencli/local") {
				assert.equal((opt.headers || {})["X-TDH-Local"], "1");
				asked.push(body.op);
				const n = asked.filter((x) => x === "status" || x === "reconnect").length;
				const a = body.op === "reconnect" && opt0.onReconnect ? opt0.onReconnect : answers[Math.min(n - 1, answers.length - 1)];
				return reply(200, Object.assign({ platform: "darwin", chrome: true, extensionDir: "/Users/x/TDH浏览器扩展/opencli" }, a));
			}
			if (u === "/company/schedule/call" && opt0.sched) {
				if (body.route === "/config") return reply(200, Object.assign({ ok: true }, wedding));
				if (body.route === "/list") return reply(200, { ok: true, rev: 1, day: "2026-12-03", bookings: [], due: [], admin: true });
			}
			return reply(404, { ok: false });
		};
		w.eval(REACT);
		w.eval(REACT_DOM);
		let mod = null;
		w.__ModuleLoader__ = { load(m) { mod = m; } };
		w.eval(clientSrc);
		const any = new Proxy(function () { return null; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : any), apply: () => null });
		const exp = mod.factory((n) => (n === "react" ? w.React : n === "react-dom" ? w.ReactDOM : any));
		w.ReactDOM.createRoot(w.document.getElementById("col")).render(w.React.createElement(exp.TodayPane));
		w.__need = () => exp.browserNeeded();
		const p = {
			w, asked,
			text: () => w.document.getElementById("col").textContent,
			q: (sel) => w.document.querySelector("#col " + sel),
			all: (sel) => Array.from(w.document.querySelectorAll("#col " + sel)),
			async until(fn, what, ms = 9000) {
				for (let t = 0; t < ms; t += 100) { if (fn()) return; await sleep(100); }
				assert.fail(what + "\n" + p.text().slice(0, 1200));
			},
		};
		return p;
	};
	const full = (p) => !!p.q("section.cs-browser") && p.text().includes("从应用商店添加") && p.text().includes("让助手带我装");

	// never connected: the whole guide
	let p = page([{ ok: false, state: "extension-missing", known: false }]);
	await p.until(() => full(p), "never connected: the full install guide");
	assert.ok(!p.q(".cs-browser-line"), "no quiet line for a computer never connected");
	p = page([{ ok: false, state: "chrome-closed", known: false }]);
	await p.until(() => full(p) && p.text().includes("Chrome 现在没开着"), "never connected, Chrome closed: the guide, saying Chrome is closed");
	ok("render: never connected -> the full install guide (and that Chrome is closed, when it is)");

	// known, Chrome closed: nothing on the page (company-opencli-silent-v1); asks again by itself; comes back connected
	p = page([{ ok: false, state: "chrome-closed", known: true }, { ok: true, state: "connected", known: true }]);
	await p.until(() => p.asked.length >= 1 && p.text().includes("今天"), "known: the page asked");
	await sleep(300);
	assert.ok(!p.q(".cs-browser-line") && !p.text().includes("没连上") && !p.q("section.cs-browser") && !p.text().includes("从应用商店添加"),
		"known, Chrome closed: no line, no card, no steps: " + p.text().slice(0, 200));
	await p.until(() => p.text().includes("浏览器已连接"), "the page asked again by itself and is connected", 14000);
	assert.deepEqual(p.asked.slice(0, 2), ["status", "status"], "asked again by itself (status, not opening Chrome): " + p.asked);
	ok("render: known, Chrome closed -> nothing shown; retried by itself in the background -> 浏览器已连接");

	// known, the extension off / the computer could not be asked: nothing either
	p = page([{ ok: false, state: "extension-missing", known: true }]);
	await p.until(() => p.asked.length >= 1, "asked");
	await sleep(300);
	assert.ok(!p.q(".cs-browser-line") && !p.q("section.cs-browser"), "known, extension not connected: nothing");
	p = page([{ ok: false, state: "error" }], { knownHere: true });
	await p.until(() => p.asked.length >= 1, "asked");
	await sleep(300);
	assert.ok(!p.q(".cs-browser-line") && !p.q("section.cs-browser"), "known by the page's own storage, the computer not reachable: nothing");
	ok("render: known, extension not connected or the computer not reachable -> nothing");

	// a newer extension: still one line (the person has to refresh it)
	p = page([{ ok: false, state: "extension-outdated", known: true }]);
	await p.until(() => !!p.q(".cs-browser-line"), "outdated: one line");
	assert.equal(p.q(".cs-browser-line").textContent, "浏览器扩展有新版 · 怎么刷新");
	ok("render: a newer extension -> 「浏览器扩展有新版 · 怎么刷新」 (needs the person's hand)");

	// the browser wanted (搜一批): not connected -> a toast with 「重试」 -> reconnect
	p = page([{ ok: false, state: "chrome-closed", known: true }], { onReconnect: { ok: true, state: "connected", known: true, chromeStarted: true } });
	await p.until(() => p.asked.length >= 1, "asked");
	await p.w.eval("window.__need()");
	await p.until(() => !!p.w.document.querySelector(".cs-toast.is-browser .cs-toast-act"), "a toast with 重试");
	assert.match(p.w.document.querySelector(".cs-toast.is-browser").textContent, /Chrome 没开着/);
	p.w.document.querySelector(".cs-toast.is-browser .cs-toast-act").click();
	await p.until(() => p.asked.includes("reconnect") && Array.from(p.w.document.querySelectorAll(".cs-toast")).some((e) => e.textContent.includes("浏览器连上了")), "重试 reconnected");
	ok("browser wanted (搜一批) and not connected -> one toast with 「重试」 -> reconnect -> 「浏览器连上了」");

	// with 档期: 档期's rows right under the date, nothing between
	p = page([{ ok: false, state: "chrome-closed", known: true }], { sched: true });
	await p.until(() => !!p.q(".cs-sc-top") && p.asked.length >= 1, "档期 on");
	await sleep(300);
	const kids = Array.from(p.q(".cs-today").children).map((e) => e.className.split(" ")[0]);
	assert.deepEqual(kids.slice(0, 2), ["cs-today-date", "cs-sc-top"], "date, then 档期: " + kids.join(","));
	assert.ok(!p.q("section.cs-browser") && !p.q(".cs-browser-line"), "nothing pushing 档期 down");
	ok("render: with 档期 -> 档期 right under the date");
}

// ---- 4. index.js: the agent's doctor ----
{
	const shell = fs.readFileSync(path.join(lib, "index.js"), "utf8");
	for (const s of ['status: "chrome-closed"', 'status: "extension-off"', "lm.reconnect({ account })", "lm.status({ account })", "deskOpencliAccount()", "if (lm.warm) lm.warm();"]) assert.ok(shell.includes(s), "index.js: " + s);
	ok("index.js: doctor says chrome-closed / extension-off (a known computer) instead of install steps; route and warm");
}

daemon.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log("OPENCLI_ONCE_PROVE_OK=1");
process.exit(0);
