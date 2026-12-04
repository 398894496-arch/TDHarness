// Proof for company-meet-v1 on the desk (desk/plugins/company-shell/lib/client.js): 见客, the cases' full-screen viewer,
// 分享给客人. client.js rendered for real (React 18 in jsdom; MEET_NODE_MODULES or WB_NODE_MODULES: react, react-dom, jsdom)
// against the real people service with a stand-in ERPNext (scripts/fixtures/workbench/serve_site.py: made-up people and
// records), as scripts/prove-workbench-desk.mjs does. Proved:
//   the recording's pieces: 48 kHz float to 16 kHz 16-bit, a WAV the server takes (RIFF, PCM, mono, 16 kHz);
//   the collage's layout: up to 12 pictures in rows inside 1080, nothing outside, in order;
//   案例: a 「见客」 button; it asks once (开始见客); 复盘 asks the guest's name and the enquiry;
//   while a meeting is on: opening a case notes it (case_open with its title), a picture opened large notes it
//   (pic_open, its number), closing them notes that; with no meeting nothing is noted;
//   the picture large is full screen: html[data-cs-view-full] while open (the desk's columns hidden), no side column,
//   its buttons on the bar over it; gone when closed;
//   分享给客人: the card with 生成拼图 and 在线链接; with no site address the link says so and points to the collage.
//   the whole way, the microphone and the audio stood in for: 见客 with a name, the bar at the top while recording, a case
//   and a picture, 复盘: the enquiry made, the recording (16 kHz) and the marks in the meeting's folder on the server.
// Prints MEET_DESK_PROVE_OK=1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..");
const clientSrc = fs.readFileSync(path.join(repo, "desk", "plugins", "company-shell", "lib", "client.js"), "utf8");
const mods = process.env.MEET_NODE_MODULES || process.env.WB_NODE_MODULES;
assert.ok(mods && fs.existsSync(path.join(mods, "jsdom")), "MEET_NODE_MODULES (or WB_NODE_MODULES) must hold react, react-dom and jsdom");
const req = createRequire(path.join(mods, "x.js"));
const { JSDOM } = req("jsdom");
const REACT = fs.readFileSync(path.join(mods, "react", "umd", "react.production.min.js"), "utf8");
const REACT_DOM = fs.readFileSync(path.join(mods, "react-dom", "umd", "react-dom.production.min.js"), "utf8");
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

const site = spawn(process.env.PROVE_PY || "python3", [path.join(here, "fixtures", "workbench", "serve_site.py")], { stdio: ["pipe", "pipe", "inherit"] });
const first = await new Promise((res, rej) => {
	const rl = readline.createInterface({ input: site.stdout });
	rl.once("line", (l) => res(JSON.parse(l)));
	site.once("exit", (c) => rej(new Error("the site stopped: " + c)));
});
const base = "http://127.0.0.1:" + first.port;
let dom = null;
try {
	const post = async (p, body, token) => {
		const res = await fetch(base + p, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: JSON.stringify(body || {}) });
		return { status: res.status, body: await res.text() };
	};
	const tok = JSON.parse((await post("/company/login", { username: "amy", password: "pw-amy-123" })).body).gw_token;
	dom = new JSDOM('<!doctype html><html><head></head><body><div id="col" style="width:760px"></div></body></html>', { runScripts: "outside-only", pretendToBeVisual: true, url: "http://127.0.0.1:9/" });
	const w = dom.window;
	w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
	w.fetch = async (u, opt) => {
		const body = opt && opt.body ? JSON.parse(opt.body) : {};
		const reply = (status, obj) => ({ ok: status < 400, status, json: async () => obj, text: async () => JSON.stringify(obj) });
		if (u === "/company/workbench/call") {
			const out = await post("/company/ext/workbench" + body.route, body.body, tok);
			return reply(out.status, JSON.parse(out.body));
		}
		return reply(404, {});
	};
	let asked = 0;
	w.document.documentElement.requestFullscreen = () => { asked += 1; return Promise.resolve(); };
	w.eval(REACT);
	w.eval(REACT_DOM);
	let mod = null;
	w.__ModuleLoader__ = { load(m) { mod = m; } };
	w.eval(clientSrc);
	const any = new Proxy(function () { return null; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : any), apply: () => null });
	const exp = mod.factory((n) => (n === "react" ? w.React : n === "react-dom" ? w.ReactDOM : any));

	// ---- the pieces and the collage ----
	const f32 = new Float32Array(48000);
	for (let i = 0; i < f32.length; i++) f32[i] = i < 24000 ? 0.5 : -0.5;
	const down = exp.meetDown(f32, 48000);
	assert.equal(down.length, 16000, "a second at 48 kHz is 16000 samples");
	assert.ok(Math.abs(down[100] - 0.5 * 0x7fff) < 2 && Math.abs(down[15000] + 0.5 * 0x8000) < 2, "the level kept");
	const wav = exp.meetWav(down);
	const dv = new DataView(wav.buffer);
	const tag = (at) => String.fromCharCode(...wav.slice(at, at + 4));
	assert.ok(tag(0) === "RIFF" && tag(8) === "WAVE" && tag(12) === "fmt " && tag(36) === "data" && dv.getUint16(20, true) === 1 && dv.getUint16(22, true) === 1
		&& dv.getUint32(24, true) === 16000 && dv.getUint16(34, true) === 16 && dv.getUint32(40, true) === 32000 && wav.length === 44 + 32000, "a 16 kHz mono 16-bit WAV");
	const sizes = [[4000, 3000], [3000, 4500], [1920, 1080], [1080, 1920], [800, 800], [5000, 2000], [3000, 4000], [4000, 3000], [3000, 4500], [1000, 1000], [1200, 900], [900, 1200], [4000, 3000], [3000, 4000]];
	const plan = exp.collagePlan(sizes.map(([width, height], i) => ({ i, width, height })), 150);
	assert.equal(plan.cells.length, 12, "twelve pictures at most");
	assert.ok(plan.w === 1080 && plan.cells.every((c) => c.x >= plan.pad && c.x + c.w <= 1080 - plan.pad + 1 && c.y >= plan.pad + 150 && c.y + c.h <= plan.h), "all inside the picture");
	assert.equal(JSON.stringify(Array.from(plan.cells, (c) => c.it.i)), JSON.stringify([...Array(12).keys()]), "in the case's order");
	console.log("ok   the pieces (16 kHz mono WAV) and the collage's layout");

	// ---- 案例 ----
	const root = w.ReactDOM.createRoot(w.document.getElementById("col"));
	root.render(w.React.createElement(exp.CasesPage));
	const all = (sel) => Array.from(w.document.querySelectorAll(sel));
	const text = () => w.document.body.textContent;
	const until = async (fn, what, ms = 9000) => { for (let t = 0; t < ms; t += 100) { if (fn()) return; await sleep(100); } assert.fail(what + "\n" + text().slice(0, 1500)); };
	await until(() => text().includes("花园仪式"), "the showcase");
	const go = all("button.wb-meet-go")[0];
	assert.ok(go && go.textContent.includes("见客"), "a 见客 button on the cases' bar");
	go.click();
	// company-meet-confirm-v1: 见客 asks once (nothing to type with the guests at the door); company-meet-css-v1: its
	// stylesheet is there before the first meeting, or the card sits unstyled at the end of the page
	await until(() => text().includes("开始见客") && text().includes("现在开始见客？") && !all(".cs-meet-card input").length, "the start card: a question, nothing to fill in");
	assert.ok(w.document.getElementById("cs-meet-css") && w.document.getElementById("cs-meet-css").textContent.includes(".cs-meet-mask { position: fixed"), "the card's stylesheet is in before any meeting");
	all(".cs-meet-card button").find((b) => b.textContent === "取消").click();
	await until(() => !text().includes("开始见客"), "the start card closes");
	console.log("ok   见客: the button and its start card");

	// no meeting: nothing noted
	const st = exp.meetState;
	const openCase = async () => {
		all(".wb-case").find((e) => e.textContent.includes("花园仪式")).querySelector("button.ph").click();
		await until(() => all(".wb-jpic").length === 3, "花园仪式 open");
	};
	await openCase();
	assert.equal(st.marks.length, 0, "no meeting: nothing noted");
	all(".wb-sheet-h button[aria-label=返回]")[0].click();
	await until(() => !all(".wb-jpic").length, "closed");

	// a meeting on (as meetStart leaves it once the microphone is open): the case and the pictures noted
	Object.assign(st, { on: true, phase: "rec", t0: Date.now() - 5000, marks: [] });
	await openCase();
	const open1 = st.marks.find((m) => m.k === "case_open");
	assert.ok(open1 && open1.title === "花园仪式" && open1.case && open1.t >= 5000, "case_open with the case, its title, on the meeting's clock");
	all(".wb-jpic")[1].click();
	await until(() => all("[data-wb-viewer=full]").length === 1, "the picture large");
	const pic = st.marks.find((m) => m.k === "pic_open");
	assert.ok(pic && pic.case === open1.case && pic.idx === 1, "pic_open: which picture");
	// full screen
	assert.equal(w.document.documentElement.getAttribute("data-cs-view-full"), "1", "the desk's columns hidden while it is open");
	assert.equal(asked, 1, "the screen asked for");
	assert.ok(!all("[data-wb-viewer] .tl-side").length && all("[data-wb-viewer] .wb-fv-bar").length === 1, "no side column; the buttons on the bar over the picture");
	const css = Array.from(w.document.querySelectorAll("style")).map((s) => s.textContent).join("\n");
	assert.ok(/html\[data-cs-view-full\] \.cs-chat-dock, html\[data-cs-view-full\] \[data-rightbar-col\]/.test(css) && css.includes(".tl-view.wb-full"), "its styles are in");
	all("[data-wb-viewer] .wb-fv-bar button").find((b) => b.getAttribute("aria-label") === "关闭").click();
	await until(() => !all("[data-wb-viewer]").length, "the viewer closes");
	assert.equal(w.document.documentElement.getAttribute("data-cs-view-full"), null, "the columns back");
	assert.ok(st.marks.some((m) => m.k === "pic_close" && m.idx === 1), "pic_close noted");
	console.log("ok   while a meeting is on: the case and the picture noted; the picture large is full screen");

	// 分享给客人
	all(".wb-sheet-h button").find((b) => b.textContent === "分享给客人").click();
	await until(() => all("[data-wb-share]").length === 1 && text().includes("生成拼图") && text().includes("在线链接"), "the share card");
	assert.ok(st.marks.some((m) => m.k === "share" && m.title === "花园仪式"), "sharing during a meeting is noted");
	all("[data-wb-share] button").find((b) => b.textContent === "在线链接").click();
	await until(() => text().includes("在线链接没开") && text().includes("生成拼图"), "no site address: says so, points to the collage");
	all("[data-wb-share] button").find((b) => b.textContent === "关闭").click();
	all(".wb-sheet-h button[aria-label=返回]")[0].click();
	await until(() => st.marks.some((m) => m.k === "case_close"), "case_close noted");
	Object.assign(st, { on: false, phase: "", marks: [], t0: 0 });
	st.subs.slice().forEach((f) => f());
	await until(() => all("button.wb-meet-go").length === 1, "the 见客 button back");
	console.log("ok   分享给客人: 生成拼图 and 在线链接 (off without the site's address)");

	// The whole way, the microphone and the audio stood in for: 见客 → a case and a picture → 复盘 → the enquiry made.
	let node = null;
	w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) };
	w.AudioContext = class {
		constructor() { this.sampleRate = 48000; this.destination = {}; }
		createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
		createScriptProcessor() { node = { connect() {}, disconnect() {}, onaudioprocess: null }; return node; }
		close() { return Promise.resolve(); }
	};
	all("button.wb-meet-go")[0].click();
	await until(() => all(".cs-meet-card button").some((b) => b.textContent === "开始见客"), "the start card again");
	all(".cs-meet-card button").find((b) => b.textContent === "开始见客").click();
	await until(() => st.on && st.id && all(".cs-meet-bar").length === 1 && text().includes("见客中"), "recording: the bar at the top, the meeting made");
	assert.ok(!all("button.wb-meet-go").length, "no second 见客 while one is on");
	const tone = new Float32Array(4096).map((_, i) => Math.sin(i / 8) * 0.3);
	for (let i = 0; i < 40; i++) node.onaudioprocess({ inputBuffer: { getChannelData: () => tone } });
	await openCase();
	all(".wb-jpic")[0].click();
	await until(() => all("[data-wb-viewer=full]").length === 1, "a picture large during the meeting");
	all("[data-wb-viewer] .wb-fv-bar button").find((b) => b.getAttribute("aria-label") === "关闭").click();
	// 复盘 asks who the guests were and which enquiry (both may stay empty); 继续见客 goes back to the recording
	all(".cs-meet-bar button").find((b) => b.textContent === "复盘").click();
	await until(() => all("input[aria-label=客人称呼]").length === 1 && all("input[aria-label=搜客资]").length === 1 && st.phase === "rec", "复盘's card: the name, the enquiry; still recording");
	all(".cs-meet-card button").find((b) => b.textContent === "继续见客").click();
	await until(() => !all("input[aria-label=客人称呼]").length && st.phase === "rec", "继续见客: back to the recording");
	all(".cs-meet-bar button").find((b) => b.textContent === "复盘").click();
	await until(() => all("input[aria-label=客人称呼]").length === 1, "复盘's card again");
	const name = all("input[aria-label=客人称呼]")[0];
	Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(name, "示例客人");
	name.dispatchEvent(new w.Event("input", { bubbles: true }));
	await until(() => all("input[aria-label=客人称呼]")[0].value === "示例客人", "the name typed");
	all(".cs-meet-card button").find((b) => b.textContent === "开始复盘").click();
	await until(() => st.phase === "done" && text().includes("见客复盘"), "复盘 done", 20000);
	const card = all(".cs-meet-card").map((e) => e.textContent).join(" ");
	assert.ok(/已新建客资：示例客人/.test(card) && /公司盘 _meet\/示例客人_/.test(card) && card.includes("花园仪式") && card.includes("服务器还没有转写密钥"),
		"the result: the enquiry made, the files in the meeting's folder, the case looked at; no key said plainly\n" + card);
	const folder = fs.readdirSync(path.join(first.root, "company", "_meet")).find((d) => d.startsWith("示例客人_"));
	const sub = fs.readdirSync(path.join(first.root, "company", "_meet", folder))[0];
	const rec = fs.readFileSync(path.join(first.root, "company", "_meet", folder, sub, "录音.wav"));
	const marks = JSON.parse(fs.readFileSync(path.join(first.root, "company", "_meet", folder, sub, "操作记录.json"), "utf8"));
	assert.ok(rec.length === 44 + 40 * Math.floor(4096 / 3) * 2 && marks.events.some((e) => e.k === "case_open" && e.title === "花园仪式") && marks.events.some((e) => e.k === "pic_open"),
		"on the server: the recording (16 kHz) and the marks in the meeting's folder (" + rec.length + ")");
	all(".cs-meet-card button").find((b) => b.textContent === "关闭").click();
	await until(() => !st.on && !all(".cs-meet-bar, .cs-meet-card").length, "closed: the bar gone");
	console.log("ok   the whole way: 见客, a case and a picture, 复盘, the enquiry and the meeting's folder");
	root.unmount();
} finally {
	try { if (dom) dom.window.close(); } catch {}
	site.stdin.end();
	site.kill();
}
console.log("MEET_DESK_PROVE_OK=1");
process.exit(0);
