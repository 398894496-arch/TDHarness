#!/usr/bin/env node
// company-library-v2 on the desk (BIGDAY, 2026-12-04).
// B3 「切到素材库白屏，全部内容没了」 / B2 「显示这台电脑连不上公司的服务器」: bobi was on her server desk when a release
// restarted the hub (18:07) and her desk (18:11–18:12): calls got the relay's plain text or nothing, the page emptied
// itself and said the computer could not reach the server. Now a call that never reached the route is tried again and
// reported as transient, the page keeps its pictures and reconnects, and a throw while drawing shows a card, not a white
// window. And the people side: 好 / 不好 / 删除 on a card, 添加图片 (chosen, dropped, pasted), 加入素材库 on pictures in
// a conversation, 用到设计意向. The retrying call runs here against a stand-in fetch. Prints LIBRARY_V2_DESK_PROVE_OK=1.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'desk', 'plugins', 'company-shell', 'lib', 'client.js'), 'utf8');
const MEDIA = fs.readFileSync(path.join(ROOT, 'desk', 'plugins', 'company-grok-media', 'lib', 'client.js'), 'utf8');

function fn(src, name) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' found');
  const end = src.indexOf('\n\t\t}\n', at);
  return src.slice(at, end + 4);
}

function sandbox(answers) {
  const calls = [];
  const ctx = {
    calls, Promise, JSON, Math, Object, Array, String, setTimeout: (f) => f(),
    fetch: (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body), headers: opts.headers });
      const a = answers.length > 1 ? answers.shift() : answers[0];
      if (a === 'down') return Promise.reject(new Error('Failed to fetch'));
      return Promise.resolve({ status: a.status, text: () => Promise.resolve(typeof a.body === 'string' ? a.body : JSON.stringify(a.body)) });
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fn(SHELL, 'deskPost') + '\n' + fn(SHELL, 'libCall'), ctx);
  return ctx;
}

(async () => {
  // A release: the relay answers in plain text twice, then the desk is back.
  let s = sandbox([{ status: 502, body: '连不上公司服务器（ECONNRESET）' }, { status: 502, body: '连不上公司服务器（ECONNREFUSED）' }, { status: 200, body: { ok: true, total: 3, items: [] } }]);
  let j = await s.libCall('list', { limit: 120 });
  assert.ok(j.ok && j.total === 3 && s.calls.length === 3, 'tried again until the desk answered');
  assert.strictEqual(s.calls[0].body.route, '/list');
  assert.strictEqual(s.calls[0].headers['X-TDH-Library'], '1');
  // Gone for longer: four tries, then transient (the page keeps what it shows and reconnects).
  s = sandbox(['down']);
  j = await s.libCall('facets', {});
  assert.ok(!j.ok && j.transient && s.calls.length === 4 && /重连/.test(j.error), 'transient after four tries: ' + JSON.stringify(j));
  // The desk answers with JSON: no second try, whatever it says.
  s = sandbox([{ status: 400, body: { ok: false, error: '没有这张图' } }]);
  j = await s.libCall('item', { id: 'x' });
  assert.ok(!j.ok && !j.transient && j.error === '没有这张图' && s.calls.length === 1, 'a real answer is not retried');
  // The desk could not reach the site (LAN and the cloud entry down): said so, and transient.
  s = sandbox([{ status: 502, body: { ok: false, error: '这台电脑连不上公司服务器。' } }]);
  j = await s.libCall('list', {});
  assert.ok(j.transient && /局域网和云入口/.test(j.error), 'site unreachable: ' + j.error);
  s = sandbox([{ status: 502, body: { ok: false, error: 'company-proxy socket hang up' } }]);
  j = await s.libCall('facets', {});
  assert.ok(j.transient && /局域网和云入口/.test(j.error), "the desk's own proxy failing is the same: " + j.error);
  s = sandbox([{ status: 401, body: { ok: false, error: 'bad-token' } }]);
  j = await s.libCall('list', {});
  assert.ok(/登录过期/.test(j.error) && !j.transient, 'an expired login is not retried');
  // The 案例 / 工作台 pages go through the same call.
  assert.ok(fn(SHELL, 'wbCall').includes('return deskPost("/company/workbench/call", { "X-TDH-Workbench": "1" }, route, body)'), 'wbCall retries too');

  const page = SHELL.slice(SHELL.indexOf('function LibraryPage()'), SHELL.indexOf('const MAIL_PANEL'));
  // The page keeps what it shows, reconnects, and does not say 「还没有图」 when it simply could not ask.
  assert.ok(page.includes('setList(function (old) { return old && old.items && old.items.length ? old : { items: [], total: 0, failed: true }; });'), 'a failed call keeps the pictures');
  assert.ok(/if \(!offline\) return undefined;\s+const t = setTimeout\(function \(\) \{ loadFacets\(\); loadList\(\); loadQueue\(\);/.test(page) && page.includes('}, 8000);'), 'reconnects every 8 s');
  assert.ok(page.includes('"正在重连… " + err') && page.includes('图片还没取到，连上后会自动出现。'), 'says it is reconnecting');
  // A throw while drawing: a card, not a white window.
  assert.ok(SHELL.includes('static getDerivedStateFromError(err) { return { err: err }; }') && SHELL.includes('"重新打开素材库"'), 'the 素材库 has its own error boundary');
  assert.ok(SHELL.includes('}, LibraryPanel);') && !SHELL.includes('}, LibraryPage);'), 'the panel is drawn through it');
  // 好 / 不好 / 删除.
  assert.ok(page.includes('vote(it, "good")') && page.includes('vote(it, "bad")') && page.includes('kind === "good" ? (it.liked ? "clear" : "good") : (it.disliked ? "clear" : "bad")'), '好 / 不好, pressed again to take back');
  assert.ok(page.includes('"确认删除" : "删除"') && page.includes('act(it.id, "delete")') && page.includes('setConfirmDel(it.id)'), '删除 asks for a second press');
  assert.ok(page.includes('h("option", { value: "score" }, "综合评分"), h("option", { value: "people" }, "大家觉得好")'), 'orders');
  // 添加图片: chosen, dropped, pasted; each through /upload.
  assert.ok(page.includes('type: "file", accept: "image/*", multiple: true') && page.includes('addFiles(e.target.files)'), 'chosen');
  assert.ok(page.includes('onDrop: function (e) { if (e.dataTransfer && e.dataTransfer.files') && page.includes('addFiles(e.dataTransfer.files)'), 'dropped');
  assert.ok(page.includes('document.addEventListener("paste", onPaste)') && page.includes('if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable)) return;'), 'pasted (not into a text box)');
  assert.ok(page.includes('libCall("upload", { name: f.name || "picture", image: url })'), 'through /upload');
  // 用到设计意向: into the conversation being worked in, with the ask.
  assert.ok(page.includes('"用到设计意向"') && page.includes('替换设计意向里的「 」那一块'), '用到设计意向');
  const use = SHELL.slice(SHELL.indexOf('libUseFn = function (file, line) {'), SHELL.indexOf('libGiveFn = function (file) {'));
  assert.ok(use.includes('const have = composerSessionId;') && use.includes('landDeskFiles([file], composerSessionId || undefined)') && use.includes('insertDeskTextFn(" " + line, composerSessionId || undefined, false)'), 'the current conversation, the picture and the line');
  // 加入素材库 on pictures elsewhere, only where the site has the tab.
  assert.ok(SHELL.includes('try { window.__tdhSiteTabs = SITE_TABS; } catch (err) {}'), 'the site tabs for the media plugin');
  assert.ok(MEDIA.includes('const bLib = small(button("加入素材库", false));') && MEDIA.includes('bLib.style.display = libraryOn() ? "" : "none";'), '加入素材库 on the bar, only with the 素材库');
  assert.ok(MEDIA.includes('route: "/upload"') && MEDIA.includes('"x-tdh-library": "1"') && MEDIA.includes('if (img.closest("[data-tdh-no-media-bar]")) return false;'), 'through /upload; not on the 素材库 itself');
  console.log('LIBRARY_V2_DESK_PROVE_OK=1');
})().catch((e) => { console.error(e); process.exit(1); });
