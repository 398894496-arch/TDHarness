// Proof for company-workbench-v1, the desk's side of 工作台 and 案例 (desk/plugins/company-shell/lib/index.js and client.js).
//
// index.js: workbenchCall goes to the site's workbench pack only (company_ext pack "workbench", a route of letters),
// passes the site's answer and status on, says so in Chinese when the site cannot be reached or has no pack; the desk's
// /company/workbench/call needs the page's own header; its pictures are GET /company/workbench/img (item or case).
// client.js, rendered for real (React 18 in jsdom; WB_NODE_MODULES: react, react-dom, jsdom) against the real people
// service with a stand-in ERPNext (scripts/fixtures/workbench/serve_site.py: made-up people and records), each person a
// page of their own, as the user asks (2026-12-03: 「ERP界面 直接就改成yowed界面」, ERPNext's own pages for admins only):
//   the ERP seat opens on 工作台's first page, every time; 设置 has 「打开 ERPNext（管理员）」 for an admin only;
//   销售管理: the preset filters with their counts, the pending line, the table, the 分类 board, a record's detail;
//   amy sees her own opportunity only; 订单管理: the orders are the bookings, the step quick links; 日历看板 starts
//   on Sunday; 仓库管理: the things with their pictures; 案例: the showcase, filtered by tag; the middle's switch puts the
//   workbench in the ERP seat where the site lists it.
// Prints WORKBENCH_DESK_PROVE_OK=1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..");
const lib = path.join(repo, "desk", "plugins", "company-shell", "lib");

// ---- index.js: the door ----
const shell = await import(pathToFileURL(path.join(lib, "index.js")).href);
let asked = null;
const call = (out) => async (args) => { asked = args; return out; };
let r = await shell.workbenchCall("/opp_list", { preset: "open" }, call({ ok: true, status: 200, value: { ok: true, rows: [] } }));
assert.deepEqual(asked, { pack: "workbench", route: "/opp_list", body: { preset: "open" } }, "the workbench pack, the route, the body");
assert.deepEqual(r, { status: 200, value: { ok: true, rows: [] } });
for (const bad of ["opp_list", "/../mail/send", "/Opp", "/x/y", "", null]) {
	asked = null;
	r = await shell.workbenchCall(bad, {}, call({ ok: true, status: 200, value: {} }));
	assert.equal(r.status, 400, "refused: " + bad);
	assert.equal(asked, null, "not sent: " + bad);
}
r = await shell.workbenchCall("/config", {}, async () => { throw new Error("down"); });
assert.equal(r.status, 502);
assert.match(r.value.error, /连不上公司服务器/);
r = await shell.workbenchCall("/config", {}, call({ ok: false, error: "ext workbench answered 405 (not JSON; is the pack installed?)" }));
assert.equal(r.status, 404, "a site without the pack's route: 404");
assert.equal(r.value.code, "workbench-off");
const indexSrc = fs.readFileSync(path.join(lib, "index.js"), "utf8");
assert.ok(indexSrc.includes('path: "/company/workbench/call"') && indexSrc.includes('req.headers["x-tdh-workbench"] === "1"'), "the desk's route needs the page's header");
assert.ok(indexSrc.includes('path: "/company/workbench/img"') && indexSrc.includes('"/company/ext/workbench/img/" + kind'), "pictures through the desk's host");
const clientSrc = fs.readFileSync(path.join(lib, "client.js"), "utf8");
assert.ok(clientSrc.includes('"X-TDH-Workbench": "1"'), "client.js sends the header");
assert.ok(/\{ id: WB_PANEL, label: wbTabLabel\("tab"\), site: "workbench" \}/.test(clientSrc) && clientSrc.includes('{ id: CASE_PANEL, label: wbTabLabel("cases"), site: "cases" }'),
	"the middle's switch: the workbench in the ERP seat, 案例");
assert.ok(clientSrc.includes('x.site !== "workbench" && x.site !== "cases"'), "a site that lists no tabs (\"*\") keeps the tabs it had");
console.log("ok   index.js door, header, pictures; the middle's switch");

// ---- the site ----
const mods = process.env.WB_NODE_MODULES;
assert.ok(mods && fs.existsSync(path.join(mods, "jsdom")), "WB_NODE_MODULES must hold react, react-dom and jsdom");
const req = createRequire(path.join(mods, "x.js"));
const { JSDOM } = req("jsdom");
const REACT = fs.readFileSync(path.join(mods, "react", "umd", "react.production.min.js"), "utf8");
const REACT_DOM = fs.readFileSync(path.join(mods, "react-dom", "umd", "react-dom.production.min.js"), "utf8");
const site = spawn(process.env.PROVE_PY || "python3", [path.join(here, "fixtures", "workbench", "serve_site.py")], { stdio: ["pipe", "pipe", "inherit"] });
const first = await new Promise((res, rej) => {
	const rl = readline.createInterface({ input: site.stdout });
	rl.once("line", (l) => res(JSON.parse(l)));
	site.once("exit", (c) => rej(new Error("the site stopped: " + c)));
});
const base = "http://127.0.0.1:" + first.port;
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const pages = [];
try {
	const post = async (p, body, token) => {
		const res = await fetch(base + p, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: JSON.stringify(body || {}) });
		return { status: res.status, body: await res.text() };
	};
	const tok = {};
	for (const l of ["boss", "amy", "cat"]) tok[l] = JSON.parse((await post("/company/login", { username: l, password: "pw-" + l + "-123" })).body).gw_token;

	const page = (who, which) => {
		const dom = new JSDOM('<!doctype html><html><head></head><body><div id="col" style="width:760px"></div><div id="col2" style="width:760px"></div></body></html>', { runScripts: "outside-only", pretendToBeVisual: true, url: "http://127.0.0.1:9/" });
		const w = dom.window;
		const seen = [];
		w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
		w.fetch = async (u, opt) => {
			const body = opt && opt.body ? JSON.parse(opt.body) : {};
			seen.push({ u: String(u), body });
			const reply = (status, obj) => ({ ok: status < 400, status, json: async () => obj, text: async () => JSON.stringify(obj) });
			if (u === "/company/workbench/call") {
				if ((opt.headers || {})["X-TDH-Workbench"] !== "1") return reply(403, { ok: false, error: "header" });
				const out = await post("/company/ext/workbench" + body.route, body.body, tok[who]);
				return reply(out.status, JSON.parse(out.body));
			}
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
		const render = () => rootEl.render(w.React.createElement(which === "cases" ? exp.CasesPage : which === "today" ? exp.TodayPane : exp.WorkbenchPage, { key: Math.random() }));
		render();
		let root2 = null;
		const p = {
			w, seen, render,
			text: () => w.document.getElementById("col").textContent,
			all: (sel) => Array.from(w.document.querySelectorAll(sel)),
			attr: (sel, a) => { const el = w.document.querySelector(sel); return el ? el.getAttribute(a) : null; },
			async until(fn, what, ms = 9000) {
				for (let t = 0; t < ms; t += 100) { if (fn()) return; await sleep(100); }
				assert.fail(who + ": " + what + "\n" + p.text().slice(0, 1500));
			},
			click(text, sel = "button") {
				const hit = p.all(sel).filter((e) => e.textContent.trim() === text || e.textContent.includes(text) || e.getAttribute("aria-label") === text);
				assert.ok(hit.length, who + ": nothing to click with " + text);
				hit[0].click();
			},
			mountWorkbench() { root2 = w.ReactDOM.createRoot(w.document.getElementById("col2")); root2.render(w.React.createElement(exp.WorkbenchPage)); },
			close() { try { rootEl.unmount(); if (root2) root2.unmount(); } catch {} w.close(); },
		};
		pages.push(p);
		return p;
	};

	// 1. The ERP seat opens on 工作台's first page; 设置 has ERPNext's own pages for an admin only.
	const boss = page("boss"), amy = page("amy");
	for (const p of [boss, amy]) await p.until(() => p.attr("[data-company-workbench]", "data-company-workbench") === "home" && p.text().includes("当前订单状态执行情况") && p.text().includes("销售简报"), "the first page");
	await boss.until(() => /销售机会\s*3/.test(boss.text()), "the admin's 销售简报 counts the open opportunities");
	assert.ok(boss.text().includes("仓库物品速查") && boss.all("img[src^='/company/workbench/img?k=item']").length >= 2, "the things with their pictures on the first page");
	boss.click("设置", "button[aria-label=设置]");
	await boss.until(() => boss.text().includes("打开 ERPNext（管理员）"), "the admin's 设置 menu");
	amy.click("设置", "button[aria-label=设置]");
	await amy.until(() => amy.text().includes("刷新"), "amy's 设置 menu");
	assert.ok(!amy.text().includes("ERPNext"), "no ERPNext for an employee");
	console.log("ok   the ERP seat opens on 工作台's first page; 打开 ERPNext（管理员） for the admin only");

	// 2. 销售管理 opens on 客户跟进 (company-workbench-crm-v1, BIGDAY 2026-12-04): enquiries and opportunities one table, a row a
	// customer and the step it is at; 按人统计: a person a row, their whole list.
	boss.click("销售管理");
	await boss.until(() => boss.all(".wb-crm tbody tr").length === 5 && /共 5 台客/.test(boss.text()), "销售管理 opens on 客户跟进");
	const crmRows = boss.all(".wb-crm tbody tr").map((tr) => tr.textContent);
	assert.ok(crmRows.some((t) => t.includes("访客一") && t.includes("待分配")) && crmRows.some((t) => t.includes("甲&乙") && t.includes("已到店")),
		"enquiries and opportunities in one table, each with its step");
	assert.equal(boss.all(".wb-crm .wb-crm-st .dots").length, 5, "each row draws its step (like the orders page)");
	assert.deepEqual(boss.all(".wb-crm thead th").map((t) => t.textContent), ["序号", "客户 · 群名", "进度", "来源", "跟进人", "婚期 · 场地", "最近跟进", "下次跟进"], "the columns: 群名 under the name, 最近跟进");
	assert.ok(/没人跟\(2\)/.test(boss.text()) && /超期未跟进\(2\)/.test(boss.text()), "待处理: nobody's, late");
	boss.click("没人跟(", ".wb-pending button");
	await boss.until(() => boss.all(".wb-crm tbody tr").length === 2 && boss.all(".wb-crm tbody tr").every((tr) => tr.textContent.includes("待分配")), "没人跟的");
	boss.click("已流失", ".wb-quick button");
	await boss.until(() => boss.all(".wb-crm tbody tr").length === 2 && boss.all(".wb-crm .wb-crm-lost").length === 2, "已流失");
	boss.click("在跟(", ".wb-quick button");
	await boss.until(() => boss.all(".wb-crm tbody tr").length === 5, "back to 在跟");
	boss.all(".wb-crm tbody tr").find((tr) => tr.textContent.includes("甲&乙")).click();
	await boss.until(() => boss.text().includes("主要信息") && boss.text().includes("群名"), "a row opens the record (群名 there)");
	boss.click("流失/删除", ".wb-sheet button");
	await boss.until(() => boss.all("input[aria-label=流失原因]").length === 1, "流失: the reason box");
	assert.ok(!boss.all("select[aria-label=流失结果]").length && !boss.all("datalist").length, "流失: one box typed in, no choices (BIGDAY 12-04)");
	boss.click("取消", ".wb-adv button");
	boss.all(".wb-sheet-h button[aria-label=返回]")[0].click();
	boss.click("按人统计", ".wb-stabs button");
	await boss.until(() => boss.all(".wb-team tbody tr").length >= 4, "按人统计: a person a row");
	assert.ok(boss.all(".wb-team thead th").map((t) => t.textContent).join("|").includes("在手订单") && boss.text().includes("没人跟的 2"), "customers and orders a person; 没人跟的");
	const gone = boss.all(".wb-team tbody tr").filter((tr) => tr.textContent.includes("不在花名册"));
	assert.ok(gone.length === 1 && gone[0].textContent.includes("旧同事 1") && boss.text().includes("前同事的客户 1"),
		"the older system's names are one line (前同事), its customers the ones to give to someone");
	boss.all(".wb-team tbody tr").find((tr) => tr.textContent.startsWith("阿美")).click();
	await boss.until(() => boss.all(".wb-team-sub").length === 1 && boss.all(".wb-team-sub .it").some((b) => b.textContent.includes("甲&乙")), "amy's whole list");
	boss.click("在客户跟进里看", ".wb-team-sub button");
	await boss.until(() => (boss.all(".wb-stabs button.on")[0] || {}).textContent?.startsWith("客户跟进") && boss.all(".wb-crm tbody tr").length === 1 && boss.text().includes("甲&乙"),
		"one click to amy's customers in 客户跟进");
	console.log("ok   销售管理: 客户跟进 (one table, a row a customer and its step, 待处理, 已流失), 按人统计 (a person's whole list, one click to their customers)");
	// the opportunities' own list stays a tab
	boss.click("机会", ".wb-stabs button");
	await boss.until(() => boss.all(".wb-presets > button").length >= 20 && boss.all(".wb-tbl tbody tr").length >= 3, "the opportunities list");
	const presets = boss.all(".wb-presets > button").map((b) => b.textContent);
	assert.ok(presets[0].startsWith("全部") && presets.some((t) => /^跟进中的客户\d+$/.test(t)) && presets.some((t) => t.startsWith("已经成单")), "the presets in the site's order, with counts");
	assert.ok(boss.all(".wb-presets .wb-dotc.red").length >= 3 && boss.all(".wb-presets .wb-dotc.green").length >= 1, "each preset's dot");
	assert.ok(/待分配\(1\)/.test(boss.text()) && /超期未跟进\(2\)/.test(boss.text()), "the pending line");
	boss.click("分类", ".wb-seg button");
	await boss.until(() => boss.all(".wb-bcol").length === 4 && boss.text().includes("未分类机会"), "the 分类 board");
	boss.click("列表", ".wb-seg button");
	await boss.until(() => boss.all(".wb-tbl tbody tr").length >= 3, "back to the list");
	boss.all(".wb-tbl tbody tr")[0].click();
	await boss.until(() => boss.text().includes("主要信息") && boss.text().includes("更多信息") && boss.text().includes("短信记录"), "a record's detail");
	assert.ok(boss.all(".wb-infobar").length === 1 && boss.all(".wb-headcard").length === 1, "the info bar and the header card");
	console.log("ok   销售管理: presets with counts and dots, the pending line, the 分类 board, a record's detail");
	amy.click("订单管理");
	await amy.until(() => amy.attr("[data-company-workbench]", "data-company-workbench") === "orders", "amy on 订单管理");
	amy.render();
	await amy.until(() => amy.attr("[data-company-workbench]", "data-company-workbench") === "home", "amy's page opens on the first page again");
	await sleep(300);
	amy.click("销售管理");
	await amy.until(() => amy.all(".wb-crm tbody tr").length >= 1, "amy's customers");
	assert.deepEqual(amy.all(".wb-crm tbody tr").map((tr) => tr.textContent.includes("甲&乙") ? "甲&乙" : tr.textContent.includes("访客一") ? "访客一" : "?").sort(), ["甲&乙", "访客一"],
		"amy sees the one she follows and the enquiry she entered, nobody else's");
	assert.ok(!amy.all("select[aria-label=跟进人]").length, "no 跟进人 filter for an employee");
	amy.click("按人统计", ".wb-stabs button");
	await amy.until(() => amy.all(".wb-team tbody tr").length === 1 && amy.text().includes("你手上的客户和订单"), "amy's 按人统计 is her own line");
	console.log("ok   amy sees her own customers only (客户跟进, 按人统计); a page opened again starts on the first page");

	// 3. 订单管理 (the bookings), 日历看板, 仓库管理.
	boss.click("订单管理");
	await boss.until(() => boss.text().includes("店内订单") && boss.all(".wb-quick button").length >= 5 && boss.all(".wb-tbl tbody tr").length >= 1, "the orders");
	assert.ok(boss.text().includes("订单就是「今天」里的场次"), "the orders are the bookings");
	// 改到某一步 in an order's detail (档期's advance with jump)
	boss.w.confirm = () => true;
	boss.all(".wb-tbl tbody tr")[0].click();
	await boss.until(() => boss.all("select[aria-label=改到某一步]").length === 1, "the order's detail has 改到某一步");
	const jumpSel = boss.all("select[aria-label=改到某一步]")[0];
	const target = Array.from(jumpSel.options).find((o) => o.value && !o.disabled && o.textContent === "定制");
	Object.getOwnPropertyDescriptor(boss.w.HTMLSelectElement.prototype, "value").set.call(jumpSel, target.value);
	jumpSel.dispatchEvent(new boss.w.Event("change", { bubbles: true }));
	await boss.until(() => boss.all(".wb-steps .n").some((e) => e.textContent.includes("定制")), "the order is now at 定制");
	console.log("ok   订单详情: 改到某一步 (档期's jump)");
	boss.all(".wb-sheet-h button[aria-label=返回]")[0].click();
	boss.click("日历看板");
	await boss.until(() => boss.all(".wb-calg2 .w").length === 7, "the calendar");
	assert.equal(boss.all(".wb-calg2 .w")[0].textContent, "星期天", "the week starts on Sunday");
	assert.ok(!boss.all(".wb-pnav button").some((b) => b.textContent.includes("消息中心")), "no 消息中心 in the menu (messages are TDH's 聊天)");
	boss.click("仓库管理");
	// company-workbench-store-v2: 列表模式, one thing a row; ⋯ holds 新增采购 / 申请出库; a picture opens in the 素材库's viewer.
	await boss.until(() => boss.all(".wb-irow img").length >= 2 && boss.all(".wb-seg button.on").some((b) => b.textContent === "列表模式"), "the store opens in 列表模式, a row a thing");
	assert.ok(boss.all(".wb-irow img").every((i) => /^\/company\/workbench\/img\?k=item&n=.+&s=t(&v=[^&]+)?$/.test(i.getAttribute("src"))), "small pictures through the desk's host (a new photo, a new address)");
	assert.ok(!boss.text().includes("闲置率 100%") && !boss.all(".wb-cards4").length, "no four cards of zeros");
	assert.ok(boss.attr("[data-company-workbench]", "data-tdh-no-media-bar") === "1", "no 超分 / 局部修改 bar on the workbench's pictures");
	boss.click("⋯", ".wb-storebar button");
	await boss.until(() => boss.all(".wb-menu button[disabled]").some((b) => b.textContent === "新增采购") && boss.all(".wb-menu button").some((b) => b.textContent === "申请出库"), "⋯ has 新增采购 and 申请出库");
	assert.ok(boss.all(".wb-storebar > .end > button").map((b) => b.textContent).join("|").includes("新增物品"), "新增物品 stays a button");
	// BIGDAY B8: the photo goes up with the new thing
	boss.click("新增物品", ".wb-storebar > .end > button");
	await boss.until(() => boss.all(".wb-photo-pick input[type=file][accept^='image']").length === 1 && boss.text().includes("添加物品"), "新增物品 has 上传照片");
	boss.all(".wb-sheet-h button[aria-label=返回]").slice(-1)[0].click();
	await boss.until(() => !boss.all(".wb-photo-pick").length, "the form closes");
	boss.all(".wb-irow button.ph:not([disabled])")[0].click();
	await boss.until(() => boss.all("[data-wb-viewer] img").some((i) => /&s=f(&v=[^&]+)?$/.test(i.getAttribute("src"))), "a picture opens large in the viewer");
	assert.ok(boss.attr("[data-wb-viewer]", "data-tdh-no-media-bar") === "1", "the viewer keeps the bar off too");
	boss.all("[data-wb-viewer] .tl-tool").find((b) => b.textContent === "关闭").click();
	await boss.until(() => !boss.all("[data-wb-viewer]").length, "the viewer closes");
	boss.click("工作模式", ".wb-seg button");
	await boss.until(() => boss.text().includes("采购入库审核 0") && boss.all(".wb-irow img").length >= 2, "工作模式: one line, then the list");
	boss.click("列表模式", ".wb-seg button");
	console.log("ok   订单管理 (the bookings, the step links), 日历看板 (Sunday first), 仓库管理 (列表模式, a row a thing, ⋯, the viewer)");

	// 3b. 今天: 要跟进的客户 (the user, 2026-12-03: follow-ups in 今天, one click to the record).
	const td = page("amy", "today");
	await td.until(() => td.text().includes("要跟进的客户") && td.text().includes("甲&乙"), "amy's 今天 has her follow-up");
	assert.ok(td.all(".cs-sc-due.is-late").some((e) => /已过 \d+ 天/.test(e.textContent)), "a late follow-up says how many days");
	assert.ok(!td.text().includes("客户待分配"), "no admin lists for amy");
	td.all(".cs-sc-row").find((e) => e.textContent.includes("甲&乙")).click();
	td.mountWorkbench();
	const col2 = () => td.w.document.getElementById("col2").textContent;
	await td.until(() => td.attr("#col2 [data-company-workbench]", "data-company-workbench") === "sales" && col2().includes("主要信息") && col2().includes("甲&乙"), "the click opens the record in the ERP tab");
	console.log("ok   今天: 要跟进的客户 (late ones say so), a click opens the record in 工作台");

	// 4. 案例.
	const cases = page("cat", "cases");
	await cases.until(() => cases.text().includes("海边仪式") && cases.text().includes("案例类型"), "the showcase");
	assert.equal(cases.all(".wb-facet").length, 3, "案例类型, 案例标签, 案例颜色: three rows");
	assert.ok(cases.all(".wb-facet").every((f) => f.querySelector(".meas") && f.querySelector(".k")), "each row measures its chips (what does not fit goes under 更多)");
	assert.ok(cases.text().includes("花园仪式") && cases.text().includes("城市晚宴"), "the imported cases are there");
	// company-workbench-cases-v4: the detail lays the pictures out at their own proportions (sizes from the import, so
	// before any has loaded), in rows of one height; a picture opens in the big viewer with 交给助手 / 转发 / 下载.
	cases.all(".wb-case").find((e) => e.textContent.includes("花园仪式")).querySelector("button.ph").click();
	await cases.until(() => cases.all(".wb-jpic").length === 3, "花园仪式's pictures in rows");
	const pics = cases.all(".wb-jpic").map((b) => ({ ar: Number(b.getAttribute("data-ar")), w: parseFloat(b.style.width), h: parseFloat(b.style.height) }));
	assert.ok(pics.every((p) => Math.abs(p.w / p.h - p.ar) < 0.05 * p.ar + 1 / p.h), "each picture keeps its proportions: " + JSON.stringify(pics));
	assert.ok(pics[0].h > pics[0].w && pics[1].w > pics[1].h && pics[2].w > pics[2].h, "the upright one stands, the landscape ones lie");
	assert.ok(cases.all(".wb-jrow").every((row) => Array.from(row.children).every((b) => b.style.height === row.style.height)), "one height in a row");
	cases.all(".wb-jpic")[0].click();
	await cases.until(() => cases.all("[data-wb-viewer] img").some((i) => /&s=f$/.test(i.getAttribute("src"))), "a picture opens large");
	// company-meet-v1: the cases' viewer is full screen: no side column, its buttons on a bar over the picture
	const side = cases.all("[data-wb-viewer] .wb-fv-bar button").map((b) => b.textContent);
	assert.ok(["交给助手", "转发", "下载"].every((x) => side.includes(x)) && /1 \/ 3 · 32×48/.test(cases.w.document.querySelector("[data-wb-viewer] .wb-fv-bar").textContent)
		&& !cases.all("[data-wb-viewer] .tl-side").length, "the big viewer has 交给助手, 转发, 下载 and says which one and its size");
	assert.equal(cases.w.document.documentElement.getAttribute("data-cs-view-full"), "1", "full screen: the desk's own columns hidden while it is open");
	assert.ok(Array.from(cases.w.document.querySelectorAll("style")).some((x) => x.textContent.includes("html[data-cs-view-full] .cs-chat-dock")), "and the rule that hides them is in");
	cases.all("[data-wb-viewer] .wb-fv-bar button").find((b) => b.getAttribute("aria-label") === "关闭").click();
	await cases.until(() => !cases.all("[data-wb-viewer]").length && cases.w.document.documentElement.getAttribute("data-cs-view-full") === null, "closed: the columns back");
	cases.all(".wb-sheet-h button[aria-label=返回]")[0].click();
	const chips = cases.all(".wb-facet > button").map((b) => b.textContent);
	assert.ok(chips.includes("商业庆典") && chips.includes("森系") && !chips.includes("户外婚礼 "), "the filters: the old system's dictionaries (商业庆典) and what the cases carry (森系), nothing fixed in the code");
	cases.click("法式", ".wb-facet button");
	await cases.until(() => cases.text().includes("没有符合条件的案例"), "filtered by a tag none has");
	cases.click("小众", ".wb-facet button");
	await cases.until(() => cases.text().includes("海边仪式"), "filtered by its tag");
	assert.ok(!cases.text().includes("上传") || cases.all(".wb-crail button[disabled]").some((b) => b.textContent.includes("上传")), "an employee cannot upload");
	console.log("ok   案例: the showcase, filtered by tag; upload is an admin's");

	// 5. 酒店 (company-workbench-hotels-v1): the hotel's own things, not a showcase's: halls, sizes, tables, photos by hall.
	cases.click("酒店", ".wb-stabs > button");
	await cases.until(() => cases.all(".wb-hotel").length === 2 && cases.text().includes("一号厅 20-30 桌"), "the hotels, each with its halls and tables");
	cases.all(".wb-hotel").find((e) => e.textContent.includes("海边酒店")).querySelector("button.ph").click();
	await cases.until(() => cases.text().includes("酒店外观") && cases.all(".wb-jpic").length === 3 && cases.text().includes("层高"), "a hotel: how it looks, the halls' table, each hall's photos");
	assert.ok(cases.text().includes("海边仪式") && !cases.text().includes("传照片"), "its showcases; no 传照片 for an employee");
	cases.all(".wb-sheet-h button[aria-label=返回]")[0].click();
	const nb = page("boss", "cases");
	await nb.until(() => nb.text().includes("海边仪式"), "the admin's 案例");
	nb.click("酒店", ".wb-stabs > button");
	await nb.until(() => nb.all(".wb-hotel").length === 2, "the admin's hotels");
	nb.click("新增酒店");
	await nb.until(() => nb.all(".wb-halls input").length >= 5 && nb.text().includes("能坐几桌"), "新增酒店: the hotel and a table of its halls");
	nb.all(".wb-sheet-h button[aria-label=返回]").slice(-1)[0].click();
	// company-workbench-hotels-v2: many at once from Excel (the toolbar, and the rail's 批量 on 酒店)
	nb.click("Excel 导入", ".wb-ctool button");
	await nb.until(() => nb.text().includes("Excel 批量录入酒店") && nb.all("input[type=file][accept^='.xlsx']").length === 1 && nb.text().includes("下载录入表"), "Excel 导入: 下载录入表, 选填好的表");
	nb.all(".wb-sheet-h button[aria-label=返回]").slice(-1)[0].click();
	await nb.until(() => !nb.text().includes("Excel 批量录入酒店"), "it closes");
	nb.all(".wb-crail button").find((b) => b.textContent.includes("批量")).click();
	await nb.until(() => nb.text().includes("Excel 批量录入酒店"), "the rail's 批量 opens it too");
	assert.ok(!cases.all(".wb-ctool button").some((b) => b.textContent.includes("Excel")) && cases.all(".wb-crail button[disabled]").some((b) => b.textContent.includes("批量")), "not for an employee");
	console.log("ok   酒店: halls and tables on the cards, a hotel's photos by hall, its showcases; 新增酒店 and Excel 导入 for an admin");
} finally {
	for (const p of pages) p.close();
	site.stdin.end();
	await new Promise((res) => { site.once("exit", res); setTimeout(res, 5000); });
}
console.log("WORKBENCH_DESK_PROVE_OK=1");
