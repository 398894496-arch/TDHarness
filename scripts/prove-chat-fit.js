#!/usr/bin/env node
// Proof for the chat page on an older Mac and in the desk's narrow chat column (BIGDAY, 2026-12-04: 来电只有「拒绝」没有
// 「接听」；「发起群聊」页面文字叠在一起). In a real DOM (jsdom) with the repository's React and Tinode's own SDK
// (TINODE_SDK, JSDOM: as for prove-chat-composer.js):
// - company-chat-old-webkit-v1: pickLightDark resolves every light-dark() of app.css (nested ones, a comment's
//   "light-dark()" left alone) to the light or the dark side; where the browser has no light-dark() the page puts the
//   resolved sheet in after app.css, for the theme in force, and again when the theme changes; where it has one,
//   nothing is added. The colours an old WebKit must not lose (接听, the dialogs) have a plain value before light-dark().
// - company-chat-callbar-fit-v1: the ringing bar has 拒绝 and 接听 together in one group; the bar wraps and its words shrink,
//   it is not centred by a transform (which kept it to half the column).
// - company-chat-group-pick-v1: 发起群聊 is a list of rows (picture, name, round tick), the number picked in the title,
//   a click on a row picks it, 建群 is off until someone is picked; nothing found says so.
// With a Chrome on this machine (CHROME, or the usual places), the page is also laid out for real at 300px wide (the
// desk's chat column): 接听 and 拒绝 inside the column, the dialog's rows inside the dialog, the dialog inside the column.
// Without one that part prints CHAT_FIT_LAYOUT=skip (CI has jsdom only).
// Prints CHAT_FIT_PROVE_OK=1.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'server', 'chat', 'tdh-web');
const VENDOR = path.join(ROOT, 'server', 'chat', 'vendor');
const SDK = process.env.TINODE_SDK || '';
const JSDOM_DIR = process.env.JSDOM || '';
if (!SDK || !fs.existsSync(path.join(SDK, 'umd', 'tinode.prod.js')) || !JSDOM_DIR || !fs.existsSync(path.join(JSDOM_DIR, 'package.json'))) {
  console.error('set TINODE_SDK to a tinode-sdk@0.25.3 folder and JSDOM to a jsdom@25.0.1 folder');
  process.exit(2);
}
const { JSDOM } = require(JSDOM_DIR);
const sdk = require(path.join(SDK, 'umd', 'tinode.prod.js'));
sdk.Tinode.setDatabaseProvider({ deleteDatabase() { const r = {}; setTimeout(() => r.onsuccess && r.onsuccess({}), 0); return r; } });
const CSS_SRC = fs.readFileSync(path.join(WEB, 'app.css'), 'utf8');
const APP_SRC = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
function ok(cond, what) { assert.ok(cond, what); n++; console.log('ok  ' + what); }

// A page as the relay serves it; lightDark: what the browser says of light-dark(); theme: ?theme=.
function page(lightDark, theme) {
  const dom = new JSDOM('<!DOCTYPE html><html><head><link rel="stylesheet" href="app.css?v=1"></head><body><div id="root"></div></body></html>', {
    url: 'https://tdh.example/chat/tdh/?k=pagekey' + (theme ? '&theme=' + theme : '') + '&look=today', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  w.tinode = sdk;
  w.TDH_CHAT_KEY = 'AQ' + 'x'.repeat(30);
  w.CSS = { supports: (p, v) => (/light-dark\(/.test(String(v)) ? lightDark : true) };
  w.fetched = [];
  w.fetch = (u) => { w.fetched.push(String(u)); return Promise.resolve({ ok: true, text: () => Promise.resolve(CSS_SRC) }); };
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.eval(fs.readFileSync(path.join(VENDOR, 'react.production.min.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(VENDOR, 'react-dom.production.min.js'), 'utf8'));
  w.eval(APP_SRC);
  return w;
}

// The people a page knows (no server: the page stays offline, its caches are stood in for).
function people(w, names) {
  const C = w.__tdhChat;
  const map = {};
  const list = names.map((fn, i) => ({
    name: 'usrP' + i, public: { fn }, seq: 0, read: 0, isGroupType: () => false, isP2PType: () => true, isChannelType: () => false,
    latestMessage: () => null, acs: { isMuted: () => false }, touched: new Date(), private: null, isSubscribed: () => false, subscribers() {},
  }));
  list.forEach((t) => { map[t.name] = t; });
  C.client.getMeTopic = () => ({ contacts: (cb) => list.forEach(cb), pinnedTopicRank: () => 0 });
  C.client.getTopic = (k) => map[k];
  C.S.meId = 'usrME'; C.S.status = 'ready';
  return map;
}

function cssUnits() {
  const w = page(true);
  const pick = w.__tdhChat.fn.pickLightDark;
  ok(pick('a { color: light-dark(#111, #eee); }', false) === 'a { color: #111; }' && pick('a { color: light-dark(#111, #eee); }', true) === 'a { color: #eee; }',
    'light-dark(): the light side, the dark side');
  ok(pick('b { box-shadow: light-dark(0 1px 2px rgba(0, 0, 0, .1), 0 1px 2px rgba(0, 0, 0, .3)), 0 0 0 1px light-dark(#fff, #000); }', true)
    === 'b { box-shadow: 0 1px 2px rgba(0, 0, 0, .3), 0 0 0 1px #000; }', 'light-dark(): commas inside rgba(), two in one value');
  ok(pick('/* through light-dark(): x */ c { color: light-dark(red, blue); }', false) === '/* through light-dark(): x */ c { color: red; }',
    'a comment\'s "light-dark()" is left alone and what follows is still resolved');
  ok(pick('d { color: light-dark(red, blue', false) === 'd { color: light-dark(red, blue', 'a cut-short one is left as it is');
  for (const dark of [false, true]) {
    const out = pick(CSS_SRC, dark);
    ok(!/light-dark\(/.test(out.replace(/\/\*[\s\S]*?\*\//g, '')), 'app.css has no light-dark() left (' + (dark ? 'dark' : 'light') + ')');
    ok(out.split('{').length === CSS_SRC.split('{').length && out.split('}').length === CSS_SRC.split('}').length, 'app.css keeps all its rules (' + (dark ? 'dark' : 'light') + ')');
  }
  ok(/--panel: #ffffff;/.test(pick(CSS_SRC, false)) && /--panel: #232324;/.test(pick(CSS_SRC, true)), 'the palette: white panels by day, dark ones at night');
  // What must show even with no light-dark() and no second sheet: a plain value first, light-dark() after it.
  const rule = (sel) => { const m = new RegExp('\\n' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(CSS_SRC); return m ? m[1] : ''; };
  const plainFirst = (body, prop) => { const i = body.indexOf(prop + ': light-dark('); const j = body.search(new RegExp(prop + ': (?!light-dark)')); return j >= 0 && (i < 0 || j < i); };
  ok(plainFirst(rule('.callbar .cb-yes'), 'background') && /color: #fff/.test(rule('.callbar .cb-yes')), '接听: a green of its own before light-dark(), white words');
  ok(/background: var\(--red\)/.test(rule('.callbar .cb-no')) && /--red: #f25a5a/.test(CSS_SRC), '拒绝: red, no light-dark()');
  ok(plainFirst(rule('.dialog'), 'background') && /backdrop-filter: blur/.test(rule('.dialog')), 'the dialogs: frosted glass, with a background of their own');
  ok(plainFirst(rule('.callbar'), 'background') && /backdrop-filter: blur/.test(rule('.callbar')), 'the call bar: frosted glass, with a background of its own');
  ok(!/translateX\(-50%\)/.test(rule('.callbar')) && /flex-wrap: wrap/.test(rule('.callbar')) && /fit-content/.test(rule('.callbar')),
    'the call bar wraps, as wide as it needs, no transform keeping it to half the column');
  ok(/min-width: 0/.test(rule('.callbar b')) && /min-width: 0/.test(rule('.callbar .cb-line')) && /flex: none/.test(rule('.callbar .cb-acts')),
    'the call bar: the name and words shrink, the buttons do not');
  ok(!/#[0-9a-f]{3,6}.*grey|background: #fff;/i.test(rule('.dialog .btn.primary')) && /#2f6fe4/.test(rule('.dialog .btn.primary')), '建群: the brand blue, not grey and white');
}

async function oldWebKit() {
  const w = page(false);
  await wait(30);
  const st = w.document.querySelector('style[data-tdh-compat="light-dark"]');
  ok(st && w.document.querySelector('link[href*="app.css"]').nextSibling === st, 'no light-dark(): the resolved sheet goes in right after app.css');
  ok(w.fetched.length === 1 && /app\.css\?v=1$/.test(w.fetched[0]), 'it reads app.css as the page links it');
  ok(!/light-dark\(/.test(st.textContent.replace(/\/\*[\s\S]*?\*\//g, '')) && /--panel: #ffffff;/.test(st.textContent), 'the light side, the system being light');
  ok(w.document.documentElement.dataset.compat === 'light-dark', 'the page says so (data-compat)');
  w.document.documentElement.dataset.theme = 'dark';
  await wait(10);
  ok(/--panel: #232324;/.test(st.textContent), 'the desk turning dark turns it dark');
  w.document.documentElement.dataset.theme = 'light';
  await wait(10);
  ok(/--panel: #ffffff;/.test(st.textContent), 'and light again');
  const d = page(false, 'dark');
  await wait(30);
  ok(/--panel: #232324;/.test(d.document.querySelector('style[data-tdh-compat]').textContent), '?theme=dark from the start: the dark side');
  const m = page(true);
  await wait(30);
  ok(!m.document.querySelector('style[data-tdh-compat]') && m.fetched.length === 0, 'with light-dark(): nothing added, nothing read');
  ok(m.__tdhChat.fn.lightDarkMissing() === false && w.__tdhChat.fn.lightDarkMissing() === true, 'lightDarkMissing asks the browser');
}

async function callBar() {
  const w = page(true);
  const C = w.__tdhChat;
  people(w, ['一位名字很长很长的同事（婚礼顾问部）', 'Bobi']);
  C.S.call = { topic: 'usrP0', dir: 'in', state: 'ringing', started: 0 };
  C.bump();
  await wait(30);
  const bar = w.document.querySelector('.callbar.ring');
  const acts = bar && bar.querySelector('.cb-acts');
  const btns = acts ? [...acts.querySelectorAll('button')].map((b) => b.textContent) : [];
  ok(bar && bar.getAttribute('data-call-state') === 'ringing' && btns.join('|') === '拒绝|接听', 'ringing: 拒绝 and 接听 together in one group');
  ok(acts.querySelector('.cb-yes').textContent === '接听' && acts.querySelector('.cb-no').textContent === '拒绝', '接听 is the green one, 拒绝 the red one');
  // company-chat-ring-v1: a call coming in is a card (the name large beside a pulsing phone, the two buttons half its
  // width each), rings as a phone does, and tells the desk around it so the column turns to 聊天
  const rule = (sel) => { const m = new RegExp('\\n' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(CSS_SRC); return m ? m[1] : ''; };
  const who = bar.querySelector('.cb-who');
  ok(who && who.querySelector('b') && who.querySelector('.cb-line').textContent === '邀请你语音通话' && /来电$/.test(bar.getAttribute('aria-label') || ''), 'ringing: the caller and the line together, named for a screen reader');
  ok(/animation: tc-ring-ic/.test(rule('.callbar.ring .cb-ic')) && /flex: 1 1 0/.test(rule('.callbar.ring .cb-acts button')) && /@keyframes tc-ring-ic/.test(CSS_SRC)
    && !/light-dark/.test(rule('.callbar.ring') + rule('.callbar.ring .cb-ic')), 'the card: a pulsing phone, 拒绝 and 接听 half its width each, plain colours');
  ok(/function ringTone\(\)/.test(APP_SRC) && /c\.dir === "in" \? ringTone : ding/.test(APP_SRC), 'a call coming in rings with its own tone, louder than a message');
  ok(/type: "tdh-chat-call", ringing: on/.test(APP_SRC) && (APP_SRC.match(/callTell\(\);/g) || []).length >= 2, 'the desk is told when it rings and when it stops');
  const DESK_SRC = fs.readFileSync(path.join(__dirname, '..', 'desk', 'plugins', 'company-shell', 'lib', 'client.js'), 'utf8');
  ok(/m\.type === "tdh-chat-call"\) \{ if \(m\.ringing\) window\.dispatchEvent\(new CustomEvent\("tdh-dock-page", \{ detail: "chat" \}\)\)/.test(DESK_SRC)
    && /addEventListener\("tdh-dock-page", turn\)/.test(DESK_SRC), 'the desk turns its column to 聊天 on a call (from the chat frame only)');
  C.S.call = { topic: 'usrP1', dir: 'out', state: 'live', started: Date.now() - 5000, tx: true };
  C.bump();
  await wait(30);
  const live = w.document.querySelector('.callbar.live .cb-acts');
  ok(live && [...live.querySelectorAll('button')].map((b) => b.textContent).join('|') === '静音|挂断', 'in a call: 静音 and 挂断 together');
}

async function groupDialog() {
  const w = page(true);
  const C = w.__tdhChat;
  people(w, ['Bobi', '张三三', '黄思思', '李策划（顾问部）']);
  C.S.dialog = { kind: 'group' };
  C.bump();
  await wait(30);
  const doc = w.document;
  const dlg = doc.querySelector('.veil .dialog');
  ok(dlg && dlg.querySelector('h3').textContent === '发起群聊', '发起群聊 opens');
  const rows = [...dlg.querySelectorAll('.pick label')];
  ok(rows.length === 4 && rows.every((r) => r.querySelector('.a') && r.querySelector('.nm') && r.querySelector('.ck') && r.querySelector('input[type=checkbox]')),
    'one row per person: picture, name, round tick (and the checkbox behind it)');
  ok(rows.every((r) => r.children[0].classList.contains('a') && r.children[1].classList.contains('nm')), 'picture first, then the name');
  const make = () => [...dlg.querySelectorAll('.acts button')].find((b) => /建群/.test(b.textContent));
  ok(make().disabled && !dlg.querySelector('h3 .cnt'), 'nobody picked: 建群 is off, no count');
  rows[0].querySelector('input').click();
  rows[2].querySelector('input').click();
  await wait(10);
  const on = [...dlg.querySelectorAll('.pick label.on .nm')].map((x) => x.textContent);
  ok(on.join('|') === [rows[0], rows[2]].map((r) => r.querySelector('.nm').textContent).join('|'), 'a click picks the row (and marks it)');
  ok(dlg.querySelector('h3 .cnt').textContent === '已选 2 人' && !make().disabled && make().textContent === '建群（2 人）', 'the count in the title and on 建群');
  rows[0].querySelector('input').click();
  await wait(10);
  ok(dlg.querySelectorAll('.pick label.on').length === 1 && dlg.querySelector('h3 .cnt').textContent === '已选 1 人', 'a second click takes the pick back');
  const search = dlg.querySelectorAll('input.field')[1];
  ok(search.placeholder === '搜索同事', 'the search says who it finds');
  const set = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
  set.call(search, '没有这个人');
  search.dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(10);
  ok(dlg.querySelector('.pick .none') && /没有找到/.test(dlg.querySelector('.pick .none').textContent) && !dlg.querySelector('.pick label'), 'nothing found says so');
}

// The real layout, in a Chrome on this machine: 300px wide as the desk's chat column, light-dark() taken away as an old
// WebKit has it (CSS.supports says no, the linked sheet has none) so the page's own second sheet is what colours it.
function layout() {
  const cands = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const chrome = cands.find((c) => c && fs.existsSync(c));
  if (!chrome) { console.log('CHAT_FIT_LAYOUT=skip'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-fit-'));
  fs.writeFileSync(path.join(tmp, 'app.css'), CSS_SRC.replace(/light-dark\(/g, 'no-light-dark('));
  const sdkFile = path.join(SDK, 'umd', 'tinode.prod.js');
  const inner = (mode) => `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><link rel="stylesheet" href="app.css?v=1">
<script>CSS.supports = function (p, v) { return !/light-dark/.test(String(v)); }; window.fetch = function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(${JSON.stringify(CSS_SRC)}); } }); };
history.replaceState(null, "", location.pathname + "?k=x&look=today");</script></head><body><div id="root"></div>
<script src="file://${path.join(VENDOR, 'react.production.min.js')}"></script><script src="file://${path.join(VENDOR, 'react-dom.production.min.js')}"></script>
<script src="file://${sdkFile}"></script><script>window.TDH_CHAT_KEY = "x";</script><script src="file://${path.join(WEB, 'app.js')}"></script>
<script>setTimeout(function () {
  var C = window.__tdhChat, names = ["一位名字很长很长的同事（婚礼顾问部）", "Bobi", "张三三", "黄思思", "李策划（顾问部）", "王设计", "陈秘书", "刘搭建", "赵音响", "周现场", "吴财务", "郑仓库"], map = {};
  var list = names.map(function (fn, i) { return { name: "usrP" + i, public: { fn: fn }, seq: 0, read: 0, isGroupType: function () { return false; }, isP2PType: function () { return true; }, isChannelType: function () { return false; },
    latestMessage: function () { return null; }, acs: { isMuted: function () { return false; } }, touched: new Date(), private: null, isSubscribed: function () { return false; }, subscribers: function () {} }; });
  list.forEach(function (t) { map[t.name] = t; });
  C.client.getMeTopic = function () { return { contacts: function (cb) { list.forEach(cb); }, pinnedTopicRank: function () { return 0; } }; };
  C.client.getTopic = function (k) { return map[k]; };
  C.S.meId = "usrME"; C.S.status = "ready";
  ${mode === 'ring' ? 'C.S.call = { topic: "usrP0", dir: "in", state: "ringing", started: 0 };' : 'C.S.dialog = { kind: "group" };'}
  C.bump();
}, 200);</script></body></html>`;
  const outer = `<!DOCTYPE html><html><body style="margin:0"><iframe id="r" src="ring.html" style="border:0;width:300px;height:640px"></iframe><iframe id="g" src="group.html" style="border:0;width:300px;height:640px"></iframe>
<pre id="out"></pre><script>
function box(e) { var r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; }
function bg(w, e) { return w.getComputedStyle(e).backgroundColor; }
setTimeout(function () {
  var o = {};
  try {
    var rw = document.getElementById("r").contentWindow, rd = rw.document;
    o.ringW = rw.innerWidth;
    var yes = rd.querySelector(".cb-yes"), no = rd.querySelector(".cb-no"), bar = rd.querySelector(".callbar");
    o.yes = box(yes); o.no = box(no); o.bar = box(bar); o.yesBg = bg(rw, yes); o.barBg = bg(rw, bar);
    var gw = document.getElementById("g").contentWindow, gd = gw.document;
    o.groupW = gw.innerWidth;
    var dlg = gd.querySelector(".dialog"), pick = gd.querySelector(".dialog .pick");
    o.dlg = box(dlg); o.pick = box(pick); o.dlgBg = bg(gw, dlg);
    o.rows = Array.prototype.map.call(gd.querySelectorAll(".pick label"), function (l) { var n = l.querySelector(".nm"), k = l.querySelector(".ck"); return { row: box(l), nm: box(n), ck: box(k) }; });
    o.acts = box(gd.querySelector(".dialog .acts"));
  } catch (e) { o.err = String(e); }
  document.getElementById("out").textContent = "FIT=" + JSON.stringify(o);
}, 1500);
</script></body></html>`;
  fs.writeFileSync(path.join(tmp, 'ring.html'), inner('ring'));
  fs.writeFileSync(path.join(tmp, 'group.html'), inner('group'));
  fs.writeFileSync(path.join(tmp, 'index.html'), outer);
  let dumped = '';
  try {
    dumped = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--user-data-dir=' + path.join(tmp, 'profile'),
      '--virtual-time-budget=5000', '--window-size=800,700', '--dump-dom', 'file://' + path.join(tmp, 'index.html')], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const m = /FIT=(\{.*?\})<\/pre>/.exec(dumped.replace(/&quot;/g, '"'));
  assert.ok(m, 'the layout page answered');
  const o = JSON.parse(m[1]);
  assert.ok(!o.err, o.err);
  const W = o.ringW;
  ok(W === 300 && o.groupW === 300, 'laid out 300px wide (the desk\'s chat column)');
  ok(o.yes.r <= W && o.yes.l >= 0 && o.no.r <= W && o.no.l >= 0, '接听 and 拒绝 inside the column: ' + JSON.stringify({ no: o.no, yes: o.yes }));
  ok(o.yes.r <= o.bar.r && o.yes.b <= o.bar.b && o.bar.l >= 0 && o.bar.r <= W, '…and inside the bar');
  ok(o.yesBg === 'rgb(26, 127, 55)' && !/rgba\(0, 0, 0, 0\)|transparent/.test(o.barBg), '接听 green, the bar not see-through, with no light-dark(): ' + o.yesBg + ' / ' + o.barBg);
  ok(o.dlg.l >= 0 && o.dlg.r <= W && !/rgba\(0, 0, 0, 0\)|transparent/.test(o.dlgBg), 'the dialog inside the column, with a background: ' + o.dlgBg);
  const inPick = o.rows.filter((r) => r.row.t >= o.pick.t && r.row.b <= o.pick.b);
  ok(o.rows.length === 12 && inPick.length >= 3, 'the rows scroll inside the list (' + inPick.length + ' in sight)');
  ok(o.rows.every((r) => r.nm.r <= r.ck.l && r.ck.r <= o.dlg.r), 'each name ends before its tick, each tick inside the dialog');
  ok(o.rows.every((r, i) => i === 0 || r.row.t >= o.rows[i - 1].row.b - 1), 'no row over another');
  ok(o.pick.b <= o.acts.t + 1 && o.acts.b <= o.dlg.b + 1, 'the list ends above 取消 / 建群');
}

(async () => {
  cssUnits();
  await oldWebKit();
  await callBar();
  await groupDialog();
  layout();
  console.log('CHAT_FIT_PROVE_OK=1 (' + n + ' checks)');
  process.exit(0);
})().catch((e) => { console.error('CHAT_FIT_PROVE_FAIL ' + (e && e.message)); process.exit(1); });
