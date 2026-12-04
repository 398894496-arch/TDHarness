// Proof for company-schedule-v1, the desk's side of 档期 (desk/plugins/company-shell/lib/index.js and client.js).
//
// index.js: scheduleCall goes to the site's bookings only (company_ext pack "schedule", a route of letters, never the
// morning report's /daily), passes the site's answer and status on, says so in Chinese when the site cannot be reached;
// the desk's /company/schedule/call needs the page's own header.
// client.js, rendered for real (React 18 in jsdom, SCHED_NODE_MODULES: react, react-dom, jsdom) against the real people
// service (server/people-api.py with the wedding site's config, made-up people and bookings), each person a page of
// their own, as the user's acceptance asks:
//   the admin's 今天 has the four blocks in order, 待分配 and 导入; amy and bob each see their own booking only;
//   near and not yet at 定制 is yellow; the calendar dots signed green, tentative orange; 让助手做 where the site gives
//   words; 找客户 by name; amy opens her booking and moves a step: cat, on the same booking, has it on his page within
//   one poll; the admin moves amy off and bob on in the booking's sheet: amy's page drops it, bob's shows it;
//   打开文件夹 asks this computer's relay for the booking's folder; a site without 档期 keeps the 今天 it had.
// The booking's card (company-schedule-card-v2): opened, it is the column's whole page (the list is not drawn under it)
// and 返回 puts the list back where it was; red only for the step it is at when late; the empty fields on one line;
// its style uses the skin's colours (--look-*) only; one chip per person with all their roles; no names: the place
// and the site's 补… link into the fields; 改到… puts a booking at any step.
// Prints SCHEDULE_DESK_PROVE_OK=1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..");
const lib = path.join(repo, "desk", "plugins", "company-shell", "lib");

// ---- index.js: the door ----
const shell = await import(pathToFileURL(path.join(lib, "index.js")).href);
let asked = null;
const call = (out) => async (args) => { asked = args; return out; };
let r = await shell.scheduleCall("/list", { rev: 3 }, call({ ok: true, status: 200, value: { ok: true, bookings: [] } }));
assert.deepEqual(asked, { pack: "schedule", route: "/list", body: { rev: 3 } }, "the schedule pack, the route, the body");
assert.deepEqual(r, { status: 200, value: { ok: true, bookings: [] } });
r = await shell.scheduleCall("/get", null, call({ ok: false, status: 404, value: { ok: false, error: "没有这一场，或者它没有分给你。" } }));
assert.deepEqual(r, { status: 404, value: { ok: false, error: "没有这一场，或者它没有分给你。" } }, "the site's refusal, as it answered");
for (const bad of ["list", "/daily", "/../mail/send", "/List", "/x/y", "", null]) {
	asked = null;
	r = await shell.scheduleCall(bad, {}, call({ ok: true, status: 200, value: {} }));
	assert.equal(r.status, 400, "refused: " + bad);
	assert.equal(asked, null, "not sent: " + bad);
}
r = await shell.scheduleCall("/config", {}, async () => { throw new Error("down"); });
assert.equal(r.status, 502);
assert.match(r.value.error, /连不上公司服务器/);
r = await shell.scheduleCall("/config", {}, call({ ok: false, error: "ext schedule answered 404 (not JSON; is the pack installed?)" }));
assert.equal(r.status, 404, "a site without the pack: 404, the page keeps its 今天");
r = await shell.scheduleCall("/get", { id: "b-00000001" }, async () => null);
assert.equal(r.status, 502, "nothing answered");
const indexSrc = fs.readFileSync(path.join(lib, "index.js"), "utf8");
assert.ok(indexSrc.includes('path: "/company/schedule/call"') && indexSrc.includes('req.headers["x-tdh-schedule"] === "1"'), "the desk's route needs the page's header");
const clientSrc = fs.readFileSync(path.join(lib, "client.js"), "utf8");
assert.ok(clientSrc.includes('"X-TDH-Schedule": "1"') && clientSrc.includes("if (schedNow.on && schedNow.cfg) return React.createElement(SchedToday"), "client.js: the header, 今天 switches over");
const skill = fs.readFileSync(path.join(repo, "desk", "pack", "common", "skills", "company-schedule", "SKILL.md"), "utf8");
assert.ok(/^---\nname: company-schedule\n/.test(skill) && skill.includes("`pack` 填 `schedule`") && skill.includes("/advance"), "the pack carries company-schedule");
console.log("ok   index.js door, client.js header, the skill");

// ---- the real people service ----
const mods = process.env.SCHED_NODE_MODULES;
assert.ok(mods && fs.existsSync(path.join(mods, "jsdom")), "SCHED_NODE_MODULES must hold react, react-dom and jsdom");
const req = createRequire(path.join(mods, "x.js"));
const { JSDOM } = req("jsdom");
const REACT = fs.readFileSync(path.join(mods, "react", "umd", "react.production.min.js"), "utf8");
const REACT_DOM = fs.readFileSync(path.join(mods, "react-dom", "umd", "react-dom.production.min.js"), "utf8");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdh-sched-desk-"));
const rt = path.join(root, "runtime");
const company = path.join(root, "company");
fs.mkdirSync(path.join(rt, "caddy"), { recursive: true });
fs.mkdirSync(company);
const PEOPLE = [["boss", "admin", "老板"], ["amy", "employee", "阿美"], ["bob", "employee", "阿博"], ["cat", "employee", "小猫"], ["vic", "employee", "访客"]];
fs.writeFileSync(path.join(rt, "roster.json"), JSON.stringify({ owner: "t", depts: [{ id: "company", name: "公司" }],
	people: PEOPLE.map(([l, role, name]) => ({ login: l, role, dept: "company", status: "active", pid: "p-" + l, name, personal: path.join(company, "emp-" + l) })) }));
fs.writeFileSync(path.join(rt, "caddy", "PASSWORDS.txt"), PEOPLE.map(([l]) => l + ":pw-" + l + "-123\n").join(""));
fs.copyFileSync(path.join(here, "fixtures", "schedule", "wedding.json"), path.join(rt, "schedule.json"));
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const off = Object.fromEntries(["TDH_NOTIFY_EVERY", "TDH_CHAT_PROVISION", "TDH_KB_ORGANIZE", "TDH_DAILY_REPORT", "TDH_CHAT_ASSIST", "TDH_CHAT_ARCHIVE",
	"TDH_CHAT_VOICE", "TDH_CHAT_CALL", "TDH_PUSH", "TDH_ERP_SYNC", "TDH_SCHEDULE_NOTIFY"].map((k) => [k, "0"]));
const api = spawn(process.env.PROVE_PY || "python3", [path.join(repo, "server", "people-api.py")], {
	env: Object.assign({}, process.env, off, { TDH_ROOT: root, TDH_PEOPLE_PORT: String(port), DSH_LEASE_DIR: path.join(rt, "lease"), TDH_SMB_LEDGER: path.join(root, "ledger.jsonl") }),
	stdio: "ignore",
});
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const pages = [];
try {
	for (let i = 0; i < 100; i++) {
		const up = await new Promise((res) => { const c = net.connect(port, "127.0.0.1", () => { c.end(); res(true); }); c.on("error", () => res(false)); });
		if (up) break;
		await sleep(100);
	}
	const post = async (p, body, token) => {
		const res = await fetch("http://127.0.0.1:" + port + p, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: JSON.stringify(body || {}) });
		return { status: res.status, body: await res.text() };
	};
	const tok = {};
	for (const [l] of PEOPLE) tok[l] = JSON.parse((await post("/company/login", { username: l, password: "pw-" + l + "-123" })).body).gw_token;
	const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
	const api1 = async (who, route, body) => JSON.parse((await post("/company/ext/schedule/" + route, body, tok[who])).body);
	const mk = async (d, f, extra) => (await api1("boss", "create", Object.assign({ date: d, fields: f }, extra))).booking.id;
	const W1 = "测试甲&测试乙", W2 = "测试丙&测试丁", W3 = "测试戊&测试己";
	const w1 = await mk(day(40), { bride: "测试甲", groom: "测试乙", venue: "花园" }, { stage: "intent", at: day(-10) });
	const w2 = await mk(day(5), { bride: "测试丙", groom: "测试丁", venue: "草坪" }, { signed: true, at: day(-30) });
	await mk(day(0), { bride: "测试戊", groom: "测试己", venue: "露台" }, { stage: "follow" });
	await api1("boss", "assign", { id: w1, team: [{ login: "amy", role: "lead" }, { login: "cat", role: "design" }] });
	await api1("boss", "assign", { id: w2, team: [{ login: "bob", role: "lead" }] });

	// ---- a page per person: client.js's real TodayPane ----
	const page = (who, siteOff) => {
		const dom = new JSDOM('<!doctype html><html><head></head><body><div id="tab"></div><div id="col"></div></body></html>', { runScripts: "outside-only", pretendToBeVisual: true, url: "http://127.0.0.1:9/" });
		const w = dom.window;
		const seen = [];
		w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
		w.confirm = () => true;
		Object.defineProperty(w.HTMLElement.prototype, "scrollTop", { configurable: true, get() { return this.__top || 0; }, set(v) { this.__top = v; } });
		w.fetch = async (u, opt) => {
			const body = opt && opt.body ? JSON.parse(opt.body) : {};
			seen.push({ u: String(u), body, headers: (opt && opt.headers) || {} });
			const reply = (status, obj) => ({ ok: status < 400, status, json: async () => obj, text: async () => JSON.stringify(obj) });
			if (u === "/company/schedule/call") {
				if ((opt.headers || {})["X-TDH-Schedule"] !== "1") return reply(403, { ok: false, error: "header" });
				if (siteOff) return reply(404, { ok: false, error: "这个站点没有开档期（runtime/schedule.json）。" });
				const out = await post("/company/ext/schedule" + body.route, body.body, tok[who]);
				return reply(out.status, JSON.parse(out.body));
			}
			if (u === "/_tdh/reveal") return reply(200, { tdhLocal: true, ok: true });
			if (u === "/company/mailbox") return reply(200, { ok: true, tickets: [], people: [] });
			return reply(404, {});
		};
		w.eval(REACT);
		w.eval(REACT_DOM);
		let mod = null;
		w.__ModuleLoader__ = { load(m) { mod = m; } };
		w.eval(clientSrc);
		const any = new Proxy(function () { return null; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : any), apply: () => null });
		const exp = mod.factory((n) => (n === "react" ? w.React : n === "react-dom" ? w.ReactDOM : any));
		const rootEl = w.ReactDOM.createRoot(w.document.getElementById("col"));
		rootEl.render(w.React.createElement(exp.TodayPane));
		const tabEl = w.ReactDOM.createRoot(w.document.getElementById("tab"));
		tabEl.render(w.React.createElement(exp.SchedTabLabel));
		const p = {
			w, seen,
			text: () => w.document.getElementById("col").textContent,
			tab: () => w.document.getElementById("tab").textContent,
			all: (sel) => Array.from(w.document.querySelectorAll(sel)),
			async until(fn, what, ms = 9000) {
				for (let t = 0; t < ms; t += 100) { if (fn()) return; await sleep(100); }
				assert.fail(who + ": " + what + "\n" + p.text().slice(0, 1500));
			},
			click(text, sel = "button,[role=button],label") {
				const hit = p.all(sel).filter((e) => e.textContent.includes(text));
				assert.ok(hit.length, who + ": nothing to click with " + text);
				hit[hit.length - 1].click();
			},
			type(sel, value) {
				const el = w.document.querySelector(sel);
				Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(el, value);
				el.dispatchEvent(new w.Event("input", { bubbles: true }));
			},
			close() { try { rootEl.unmount(); tabEl.unmount(); } catch {} w.close(); },
		};
		pages.push(p);
		return p;
	};
	const boss = page("boss"), amy = page("amy"), bob = page("bob"), cat = page("cat");
	for (const p of [boss, amy, bob, cat]) await p.until(() => p.text().includes("档期日历"), "the 档期 page");
	const bt = boss.text();
	const order = ["最近的婚礼", "今天要做的", "待分配", "订单进度", "档期日历"].map((x) => bt.indexOf(x));
	assert.ok(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), "the admin's blocks in order " + order);
	// company-schedule-bar-v1: the bar is the search, 新建 and 总表; the admin's 导入 and 时限 are in 总表's own bar
	assert.ok(bt.includes(W1) && bt.includes(W2) && bt.includes(W3), "the admin sees every booking");
	assert.deepEqual(boss.all(".cs-sc-top .cs-sc-btn, .cs-sc-btn").filter((e) => ["＋ 新建", "导入", "时限", "总表"].includes(e.textContent)).map((e) => e.textContent), ["＋ 新建", "总表"], "the bar: 新建 and 总表, no 导入, no 时限");
	boss.click("总表", ".cs-sc-btn");
	await boss.until(() => boss.w.document.querySelector(".cs-st-bar"), "总表 opens");
	assert.deepEqual(Array.from(boss.w.document.querySelectorAll(".cs-st-bar .cs-st-link")).map((e) => e.textContent), ["导入", "时限"], "the admin's 导入 and 时限 in 总表's bar");
	boss.w.document.querySelector(".cs-st-close").click();
	await boss.until(() => !boss.w.document.querySelector(".cs-st"), "总表 closes");
	assert.ok(boss.all(".cs-sc-row.is-warn").some((e) => e.textContent.includes(W2)), "five days away, not at 定制: yellow");
	assert.ok(boss.all(".cs-sc-dots i").length >= 1 && boss.all(".cs-sc-dots i.is-tent").length >= 1, "the calendar dots, a tentative one orange");
	console.log("ok   the admin: four blocks in order, 待分配, 导入 and 时限 in 总表, yellow, calendar dots");
	for (const p of [boss, amy]) await p.until(() => p.tab() === "档期", "the 今天 tab carries the site's word");
	console.log("ok   with 档期 on, the column's 今天 tab is called 档期 (schedule.json \"tab\")");
	assert.ok(amy.text().includes(W1) && !amy.text().includes(W2) && !amy.text().includes(W3), "amy sees her booking only");
	assert.ok(bob.text().includes(W2) && !bob.text().includes(W1), "bob sees his booking only");
	assert.ok(!amy.text().includes("待分配") && !amy.text().includes("导入"), "no 待分配, no 导入 for an employee");
	assert.ok(amy.all(".cs-sc-ask").length === 1 && amy.all(".cs-sc-row").some((e) => e.textContent.includes("设计意向") && e.textContent.includes("让助手做")), "让助手做 on 设计意向");
	assert.ok(bob.all(".cs-sc-pill.is-rush").length >= 1 && bob.all(".cs-sc-due").some((e) => e.textContent === "加急"), "a wedding 5 days away with 出图 not done: 加急");
	console.log("ok   amy and bob each see their own booking only; 让助手做; 加急");
	amy.type(".cs-sc-q", "测试甲");
	await amy.until(() => amy.text().includes("找到的") && amy.text().includes(W1), "找客户");
	amy.type(".cs-sc-q", "测试丙");
	await amy.until(() => amy.text().includes("没有名字里有「测试丙」的场次"), "not someone else's");
	amy.type(".cs-sc-q", "");
	console.log("ok   找客户 by name, own bookings only");

	// amy moves a step; cat (same booking) sees it within one poll.
	await cat.until(() => cat.text().includes("设计意向1"), "cat: at 设计意向");
	amy.w.document.querySelector(".cs-today").scrollTop = 240;
	amy.click(W1, ".cs-sc-row");
	await amy.until(() => amy.text().includes("改动记录") && amy.text().includes("做完了，进入「确认方向」"), "amy's card");
	// company-schedule-card-v2: the card is the whole page; nothing of the list is drawn under it, so nothing to scroll to.
	assert.ok(amy.all(".cs-sc-row").length === 0 && !amy.w.document.querySelector(".cs-today") && amy.all(".cs-sk-scroll").length === 1
		&& !amy.text().includes("订单进度") && !amy.text().includes("档期日历"), "an opened card: the list is not drawn under it");
	assert.ok(amy.all(".cs-sk-card").length === 7 && amy.text().includes("现在到") && amy.text().includes("进度") && amy.text().includes("改到…")
		&& amy.text().includes("特殊备注") && amy.text().includes("婚礼筹备时间表") && !amy.text().includes("婚礼全天流程安排表"),
		"the card: head, 特殊备注, the step, 进度, 筹备时间表, 资料, 改动记录 (the day's plan only from 婚前会议)");
	// company-schedule-v2: a special note, then changed; who wrote it and who changed it on the card.
	const setText = (p, el, v) => { Object.getOwnPropertyDescriptor(p.w.HTMLTextAreaElement.prototype, "value").set.call(el, v); el.dispatchEvent(new p.w.Event("input", { bubbles: true })); };
	setText(amy, amy.w.document.querySelector(".cs-sk-nadd textarea"), "新娘对花粉过敏");
	await amy.until(() => !amy.w.document.querySelector(".cs-sk-nadd button").disabled, "添加 on");
	amy.click("添加", ".cs-sk-nadd button");
	await amy.until(() => amy.all(".cs-sk-note").some((e) => e.textContent.includes("新娘对花粉过敏") && e.textContent.includes("阿美") && e.textContent.includes("写")), "amy's note, by amy");
	amy.click("改", ".cs-sk-nmeta button");
	await amy.until(() => amy.w.document.querySelector(".cs-sk-note textarea"), "changing it");
	setText(amy, amy.w.document.querySelector(".cs-sk-note textarea"), "新娘对百合过敏");
	await amy.until(() => !amy.w.document.querySelector(".cs-sk-note .cs-sk-btn.is-main").disabled, "保存 on");
	amy.w.document.querySelector(".cs-sk-note .cs-sk-btn.is-main").click();
	await amy.until(() => amy.all(".cs-sk-note").some((e) => e.textContent.includes("新娘对百合过敏") && e.textContent.includes("改过")), "changed: who changed it");
	// 筹备时间表: counted back from the day; an item ticked with who.
	amy.click("展开", ".cs-sk-prep .cs-sk-link");
	await amy.until(() => amy.all(".cs-sk-psec").length === 11, "the table's sections");
	amy.all(".cs-sk-pitem input")[0].click();
	await amy.until(() => /（\d+\/\d+ 阿美）/.test(amy.w.document.querySelector(".cs-sk-pitem").textContent), "ticked, with who");
	assert.ok(amy.all(".cs-sk-psec .cs-sk-ptitle span").some((e) => /\d+\/\d+–\d+\/\d+/.test(e.textContent)), "each section with its days");
	console.log("ok   特殊备注 written and changed (who wrote, who changed); 筹备时间表 counted back, ticked with who");
	amy.all('[aria-label="打开文件夹"]')[0].click();
	await amy.until(() => amy.seen.some((x) => x.u === "/_tdh/reveal" && /\/_schedule\/.+测试甲&测试乙$/.test(x.body.path)), "打开文件夹 asks the relay for the booking's folder");
	amy.click("做完了，进入「确认方向」");
	await amy.until(() => amy.text().includes("做完了，进入「出图&报价」"), "amy's card after the move");
	const t0 = Date.now();
	await cat.until(() => cat.text().includes("确认方向1") && !cat.text().includes("设计意向1"), "cat has amy's move");
	console.log("ok   amy moved 设计意向 → 确认方向; cat's page had it after " + (Date.now() - t0) + " ms");
	amy.click("已收中期款", "label");
	await amy.until(() => /已收中期款（\d+\/\d+ 阿美）/.test(amy.text()), "amy ticks 已收中期款");
	assert.ok(amy.all(".cs-sk-steps li").some((li) => li.textContent.includes("定稿&报价确认")) && amy.all(".cs-sk-checkli").some((li) => li.textContent.includes("已收中期款")),
		"已收中期款 sits under its step in 进度");
	console.log("ok   已收中期款 ticked on the booking, with when and who");
	amy.click("返回", ".cs-sk-back");
	await amy.until(() => amy.w.document.querySelector(".cs-today") && amy.text().includes("档期日历"), "back to the list");
	assert.equal(amy.w.document.querySelector(".cs-today").scrollTop, 240, "back: the list where it was");
	console.log("ok   an opened card is the whole page (the list not drawn under it); 返回 puts the list back where it was");

	// The admin changes a time limit on the page (时限).
	boss.click("总表", ".cs-sc-btn");
	await boss.until(() => boss.w.document.querySelector(".cs-st-bar .cs-st-link"), "总表, for 时限");
	Array.from(boss.w.document.querySelectorAll(".cs-st-bar .cs-st-link")).find((e) => e.textContent === "时限").click();
	await boss.until(() => !boss.w.document.querySelector(".cs-st") && boss.text().includes("时限设置") && boss.text().includes("从婚礼当天算：前 3 天还没做完算超期"), "the settings sheet");
	const row = boss.all(".cs-sc-set").find((e) => e.textContent.startsWith("婚前会议"));
	const nums = Array.from(row.querySelectorAll("input[type=number]"));
	Object.getOwnPropertyDescriptor(boss.w.HTMLInputElement.prototype, "value").set.call(nums[1], "-5");
	nums[1].dispatchEvent(new boss.w.Event("input", { bubbles: true }));
	await boss.until(() => row.textContent.includes("保存"), "an edited row offers 保存");
	Array.from(row.querySelectorAll("button")).find((e) => e.textContent === "保存").click();
	await boss.until(() => { const r = boss.all(".cs-sc-set").find((e) => e.textContent.startsWith("婚前会议")); return r && r.textContent.includes("改过") && r.textContent.includes("前 5 天还没做完算超期"); }, "saved: 婚前会议 5 days before");
	const settings = JSON.parse(fs.readFileSync(path.join(rt, "schedule-settings.json"), "utf8"));
	assert.equal(settings.due.meeting.days, -5, "the server keeps the admin's number");
	boss.click("恢复默认");
	await boss.until(() => { const r = boss.all(".cs-sc-set").find((e) => e.textContent.startsWith("婚前会议")); return r && !r.textContent.includes("改过"); }, "back to the default");
	boss.click("‹ 返回");
	await boss.until(() => !boss.text().includes("时限设置"), "the settings sheet closes");
	console.log("ok   the admin changed 婚前会议 on the page, the server kept it, and put it back");

	// The admin moves amy off and bob on, in the sheet.
	boss.click(W1, ".cs-sc-row");
	await boss.until(() => boss.text().includes("改动记录"), "the admin's card");
	boss.click("", "[aria-label=更多]");
	await boss.until(() => boss.text().includes("分配负责人"), "⋯ has 分配负责人");
	boss.click("分配负责人", "[role=menuitem]");
	await boss.until(() => boss.text().includes("保存分配"), "the admin's people list");
	const arow = (name) => boss.all(".cs-sk-arow").find((e) => e.textContent.includes(name));
	boss.click("阿美", ".cs-sk-arow label");
	boss.click("阿博", ".cs-sk-arow label");
	await boss.until(() => !arow("阿美").querySelector(".cs-sk-role") && arow("阿博").querySelector(".cs-sk-role.is-on"), "amy off, bob on");
	Array.from(arow("阿博").querySelectorAll(".cs-sk-role")).find((e) => e.textContent === "策划").click();
	await boss.until(() => arow("阿博").querySelectorAll(".cs-sk-role.is-on").length === 2, "bob: two roles");
	boss.click("保存分配");
	await boss.until(() => boss.all(".cs-sk-who").some((e) => e.textContent.includes("阿博") && e.textContent.includes("主负责 · 策划")), "one chip for bob, both his roles");
	boss.click("改动记录 ·", ".cs-sk-logh");
	await boss.until(() => boss.text().includes("不再有 阿美"), "the history says amy is off");
	await amy.until(() => !amy.text().includes(W1), "amy's page drops the booking");
	await bob.until(() => bob.text().includes(W1) && bob.text().includes(W2), "bob's page has it");
	const m = JSON.parse(fs.readFileSync(path.join(rt, "schedule-folders.json"), "utf8"));
	assert.deepEqual(Object.values(m.folders).find((v) => v.includes("bob") && v.includes("cat")), ["bob", "cat"], "the folder list follows");
	console.log("ok   the admin moved amy off: her page dropped it, bob's has it, the folder list follows");

	// 改到某一步: bob puts W2 (5 days away, still at 时间推进, 加急) straight at 布置 from the card's 改到….
	boss.click("返回", ".cs-sk-back");
	bob.click(W2, ".cs-sc-row");
	await bob.until(() => bob.text().includes("改动记录") && bob.text().includes("做完了，进入「设计意向」"), "bob's card");
	const lateDays = bob.all(".cs-sk-d.is-late");
	const draftRow = bob.all(".cs-sk-steps li").find((li) => li.textContent.includes("出图&报价"));
	assert.ok(lateDays.length === 1 && lateDays[0].closest("li").className === "is-cur" && draftRow && !draftRow.querySelector(".is-late")
		&& /\d+\/\d+/.test(draftRow.textContent) && bob.all(".cs-sk-due.is-late").length === 1, "red only for the step it is at (late); later steps past their day stay grey");
	const emptyLine = bob.all(".cs-sk-empty");
	assert.ok(emptyLine.length === 1 && emptyLine[0].textContent.includes("还没填") && emptyLine[0].textContent.includes("人数") && !bob.w.document.querySelector(".cs-sk-info").textContent.includes("—"),
		"资料: the empty fields on one line, no dash rows");
	const css = bob.w.document.getElementById("company-schedule-v1").textContent.split("\n").filter((l) => l.includes(".cs-sk"));
	assert.ok(css.length > 20 && css.every((l) => !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(l)) && css.some((l) => l.includes("var(--look-card)")), "the card's style: the skin's colours (--look-*) only");
	console.log("ok   the card: red only for the step it is at; the empty fields on one line; skin colours only");
	const jumpSel = bob.all("select.cs-sc-jump")[0];
	assert.ok(jumpSel, "the sheet has 改到某一步");
	const opts = Array.from(jumpSel.options).map((o) => o.textContent);
	assert.ok(opts[0] === "改到某一步…" && opts.includes("布置") && opts.includes("完成") && opts.includes("时间推进（现在）"), "every step, the one it is at marked: " + opts.join(","));
	Object.getOwnPropertyDescriptor(bob.w.HTMLSelectElement.prototype, "value").set.call(jumpSel, "setup");
	jumpSel.dispatchEvent(new bob.w.Event("change", { bubbles: true }));
	await bob.until(() => bob.text().includes("做完了，进入「完成」"), "W2 at 布置");
	bob.click("改动记录 ·", ".cs-sk-logh");
	await bob.until(() => bob.text().includes("直接改到「布置」"), "the history says so");
	bob.click("返回", ".cs-sk-back");
	await bob.until(() => !bob.text().includes("改动记录"), "the sheet closes");
	const row2 = bob.all(".cs-sc-row").filter((e) => e.textContent.includes(W2));
	assert.ok(row2.length && row2.every((e) => !e.querySelector(".cs-sc-pill.is-rush")), "W2 no longer 加急");
	assert.ok(!bob.all(".cs-sc-row").some((e) => e.textContent.includes(W2) && e.textContent.includes("出图&报价")), "its passed steps are not due any more");
	console.log("ok   改到某一步: bob put W2 at 布置 in one go; 加急 and its passed steps are gone");
	// 当日流程表: from 婚前会议 on (W2 is at 布置 now); the contacts filled from the booking; a time changed and kept.
	bob.click(W2, ".cs-sc-row");
	await bob.until(() => bob.text().includes("婚礼全天流程安排表"), "the day's plan on W2's card");
	bob.click("展开", ".cs-sk-day .cs-sk-link");
	await bob.until(() => bob.all(".cs-sk-dtab").length === 3 && bob.all(".cs-sk-drow").length > 10, "its timelines");
	assert.ok(bob.w.document.querySelector(".cs-sk-dcontacts").textContent.includes("测试丙") && bob.w.document.querySelector(".cs-sk-dcontacts").textContent.includes("草坪"),
		"the contacts filled from the booking");
	bob.click("具体仪式流程", ".cs-sk-dtab");
	await bob.until(() => bob.all(".cs-sk-drow").some((e) => e.textContent.includes("交换戒指")), "the ceremony tab");
	bob.click("编辑", ".cs-sk-day .cs-sk-btn");
	await bob.until(() => bob.all(".cs-sk-drow.is-edit").length > 5, "editing");
	const t0in = bob.w.document.querySelector(".cs-sk-drow.is-edit input");
	Object.getOwnPropertyDescriptor(bob.w.HTMLInputElement.prototype, "value").set.call(t0in, "15:00-15:20");
	t0in.dispatchEvent(new bob.w.Event("input", { bubbles: true }));
	await bob.until(() => bob.w.document.querySelector(".cs-sk-drow.is-edit input").value === "15:00-15:20", "the new time typed");
	bob.click("保存", ".cs-sk-day .cs-sk-btn");
	await bob.until(() => bob.text().includes("改过 · 阿博") && bob.all(".cs-sk-dtime b").some((e) => e.textContent === "15:00-15:20"), "saved: changed by bob");
	bob.click("返回", ".cs-sk-back");
	await bob.until(() => !bob.text().includes("改动记录"), "the card closes");
	console.log("ok   当日流程表 from 婚前会议: filled from the booking, a time changed and kept on it");

	// 总表: the whole window, the site's columns and header tones; the admin sees every booking under way; a row opens it.
	boss.click("总表", ".cs-sc-btn");
	await boss.until(() => boss.w.document.querySelector(".cs-st tbody tr"), "the admin's 总表");
	const ths = Array.from(boss.w.document.querySelectorAll(".cs-st th")).map((e) => e.textContent);
	assert.deepEqual(ths.slice(0, 10), ["日期", "新娘", "新郎", "人数", "场地", "风格", "收款状况", "设计方向", "设计方案", "状态"], "总表's columns as the team's sheet");
	assert.ok(boss.w.document.querySelector(".cs-st th.is-grey").textContent === "收款状况" && boss.all(".cs-st th.is-blue").length >= 4, "the grey and blue headers");
	assert.ok(boss.w.document.body.textContent.includes(W1) || boss.w.document.querySelector(".cs-st tbody").textContent.includes("测试甲"), "a row per booking");
	assert.ok(boss.all(".cs-st td.is-gap").length > 0, "what is not yet arranged shows");
	Array.from(boss.w.document.querySelectorAll(".cs-st tbody tr")).find((tr) => tr.textContent.includes("测试丙")).click();
	await boss.until(() => !boss.w.document.querySelector(".cs-st") && boss.text().includes("改动记录") && boss.text().includes(W2), "a row opens its booking");
	boss.click("返回", ".cs-sk-back");
	await boss.until(() => boss.text().includes("每人工作计划"), "back");
	await bob.until(() => bob.all(".cs-sc-btn").some((e) => e.textContent === "总表"), "bob has 总表");
	bob.click("总表", ".cs-sc-btn");
	await bob.until(() => bob.w.document.querySelector(".cs-st tbody tr"), "bob's 总表");
	const bobRows = Array.from(bob.w.document.querySelectorAll(".cs-st tbody tr")).map((tr) => tr.textContent);
	assert.ok(bobRows.length === 2 && bobRows.some((t) => t.includes("测试甲")) && bobRows.some((t) => t.includes("测试丙")), "bob's 总表: his two bookings only");
	bob.click("关闭", ".cs-st-close");
	await bob.until(() => !bob.w.document.querySelector(".cs-st"), "closed");
	await amy.until(() => !amy.all(".cs-sc-btn").some((e) => e.textContent === "总表"), "amy (on none now) has no 总表");
	console.log("ok   总表: the whole window, the team's columns and header tones, gaps shown; a row opens its booking; each sees their own");
	// 每人工作计划 (the admin): who has how many in hand; open one to see their steps and bookings.
	assert.ok(!bob.text().includes("每人工作计划"), "not for an employee");
	const bobPlan = boss.all(".cs-sp-p .cs-sc-row").find((e) => e.textContent.includes("阿博"));
	assert.ok(bobPlan && bobPlan.textContent.includes("在手 2 场"), "bob: 2 in hand");
	bobPlan.click();
	await boss.until(() => boss.all(".cs-sp-detail .cs-sp-line").some((e) => e.textContent.includes("测试甲")), "bob's bookings");
	console.log("ok   每人工作计划 for the admin: how many each has in hand, their steps and bookings");
	// 新建一场 with its people (one per role, 搭建 and 音响 among them) and a note.
	boss.click("＋ 新建", ".cs-sc-btn");
	await boss.until(() => boss.all(".cs-sc-newteam select").length >= 7, "the new booking's people");
	const form = boss.w.document.querySelector(".cs-sc-sheet");
	const ins = form.querySelectorAll(".cs-sc-kv input");
	const setIn = (el, v) => { Object.getOwnPropertyDescriptor(boss.w.HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new boss.w.Event("input", { bubbles: true })); };
	setIn(ins[0], day(60));
	setIn(ins[1], "测试新");
	const pick = (label, login) => { const sel = form.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(boss.w.HTMLSelectElement.prototype, "value").set.call(sel, login); sel.dispatchEvent(new boss.w.Event("change", { bubbles: true })); };
	pick("搭建", "cat");
	pick("音响", "bob");
	setText(boss, form.querySelector(".cs-sc-newnote"), "要两个签到台");
	await boss.until(() => form.querySelector('select[aria-label="音响"]').value === "bob" && !Array.from(form.querySelectorAll(".cs-sc-btn")).find((e) => e.textContent === "建卡").disabled, "filled");
	boss.click("建卡", ".cs-sc-sheet .cs-sc-btn");
	await boss.until(() => boss.all(".cs-sk-who").some((e) => e.textContent.includes("小猫") && e.textContent.includes("搭建")) && boss.all(".cs-sk-who").some((e) => e.textContent.includes("阿博") && e.textContent.includes("音响"))
		&& boss.text().includes("要两个签到台"), "the new booking: its people and its note");
	boss.click("返回", ".cs-sk-back");
	console.log("ok   新建一场 with its people (搭建, 音响) and a note");
	// A visitor (an employee on no booking): nothing of the bookings at all.
	const vic = page("vic");
	await vic.until(() => vic.text().includes("今天要做的"), "the visitor's page");
	assert.ok(!vic.text().includes("测试") && vic.all(".cs-sc-row").length === 0 && !vic.all(".cs-sc-btn").some((e) => e.textContent === "总表") && !vic.text().includes("每人工作计划"),
		"the visitor: no booking, no 总表, no one's plan");
	console.log("ok   a visitor on no booking sees nothing of them");

	// No names yet: the place stands in, with a link straight to filling them in.
	const imp = await api1("boss", "import", { csv: "日期,新娘,新郎,场地,策划,顾问\n" + day(30) + ",,,峰景,小猫,小猫\n" });
	assert.ok(imp.ok && imp.new === 1 && imp.no_name === 1, "a booking with no names, by its place (import)");
	await cat.until(() => cat.text().includes("峰景（没写名字）"), "cat has the booking with no names");
	cat.click("峰景（没写名字）", ".cs-sc-row");
	await cat.until(() => cat.all(".cs-sk-name").length && cat.text().includes("补新人名字"), "the card");
	assert.ok(cat.all(".cs-sk-name")[0].textContent.startsWith("峰景") && cat.all(".cs-sk-who").length === 1 && cat.all(".cs-sk-who")[0].textContent.includes("策划 · 顾问"),
		"named by its place; one chip, both roles");
	cat.click("补新人名字", ".cs-sk-link");
	await cat.until(() => cat.all(".cs-sk-info input").length > 3 && cat.text().includes("保存"), "补新人名字 opens 资料 to edit");
	console.log("ok   no names: the place, 补新人名字 opens the fields; one chip per person with all their roles");

	// A site without 档期 keeps its 今天.
	const plain = page("amy", true);
	await plain.until(() => plain.text().includes("点一项打开任务卡"), "the 今天 it had");
	assert.ok(!plain.text().includes("订单进度") && !plain.text().includes("档期日历"), "no 档期 blocks there");
	await sleep(300);
	assert.equal(plain.tab(), "今天", "and its tab is still 今天");
	console.log("ok   a site without 档期 keeps the 今天 it had, and its tab is still 今天");
} finally {
	for (const p of pages) p.close();
	api.kill();
	fs.rmSync(root, { recursive: true, force: true });
}
console.log("SCHEDULE_DESK_PROVE_OK=1");
process.exit(0);
