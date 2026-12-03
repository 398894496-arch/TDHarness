#!/usr/bin/env node
// company-library-viewer-v1: the 素材库's pictures have no 超分 / 局部修改 bar; the big picture has its own tools
// (放大 / 缩小 / 适应窗口 / 1:1, wheel and pinch, drag, ← →, Esc, 下载, 转发, 交给助手) on the paths the rest of the
// desk already uses (ForwardSheet + forwardFile, artNewChat + landDeskFiles). The user, 2026-12-03: 「这里不应该出现
// 超分和局部修改 但是点击应该放大 和 缩小 转发等功能包括发给AI」. Prints LIBRARY_VIEWER_PROVE_OK=1.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const MEDIA = path.join(ROOT, 'desk', 'plugins', 'company-grok-media', 'lib', 'client.js');
const SHELL = path.join(ROOT, 'desk', 'plugins', 'company-shell', 'lib', 'client.js');

// The hover bar's own check, run on stand-in pictures: one in the 素材库 (inside data-tdh-no-media-bar), one in a chat.
let mod = null;
const sandbox = { window: { __ModuleLoader__: { load: (m) => { mod = m; } } }, URL, Math, console, location: { href: 'http://127.0.0.1:17897/', origin: 'http://127.0.0.1:17897' } };
vm.runInNewContext(fs.readFileSync(MEDIA, 'utf8'), sandbox, { filename: 'client.js' });
const T = mod.factory(() => ({})).__test;
assert.strictEqual(typeof T.eligible, 'function', 'the bar check is reachable');
function picture(inLibrary, src) {
  return {
    tagName: 'IMG', naturalWidth: 1080, naturalHeight: 1440, currentSrc: src, src,
    getBoundingClientRect: () => ({ width: 240, height: 320 }),
    closest: (sel) => (sel === '[data-tdh-no-media-bar]' && inLibrary ? {} : null),
  };
}
assert.strictEqual(T.eligible(picture(true, '/company/library/img?id=0123456789abcdef&s=t&v=34')), false, 'a 素材库 card: no 超分 / 局部修改');
assert.strictEqual(T.eligible(picture(true, '/company/library/img?id=0123456789abcdef&s=f')), false, 'the 素材库 big picture: none either');
assert.strictEqual(T.eligible(picture(false, '/sidebar/file?path=out.png')), true, 'a picture in a chat or a preview keeps the bar');
assert.strictEqual(T.eligible(picture(false, 'data:image/png;base64,AAAA')), true, 'a generated picture keeps the bar');

const src = fs.readFileSync(SHELL, 'utf8');
const page = src.slice(src.indexOf('function LibViewer(props)'), src.indexOf('const MAIL_PANEL'));
assert.ok(page.length > 1000, 'the viewer and the page found');
assert.ok(page.includes('"data-tdh-no-media-bar": "1"') && page.includes('className: "tl-root"'), 'the 素材库 page keeps the bar off');

// The viewer's tools.
for (const label of ['"‹ 上一张"', '"下一张 ›"', '"−"', '"+"', '"适应窗口"', '"1:1"', '"关闭"']) {
  assert.ok(page.includes('tool(' + label), 'tool ' + label);
}
// The actions sit at the top of the side panel, always in view.
assert.ok(page.includes('onClick: give }, "交给助手")') && page.includes('setFwd(true); } }, "转发")') && page.includes('onClick: download }, "下载")'), '交给助手 / 转发 / 下载');
// A lightbox over the whole window, its pictures also without the bar.
assert.ok(page.includes('ReactDOM.createPortal(h("div", { className: "tl-view", "data-tdh-no-media-bar": "1" }'), 'the lightbox keeps the bar off too');
assert.ok(src.includes('".tl-view { position: fixed; inset: 0;') && /tl-view \{[^"]*z-index: 1700/.test(src) && /cs-fwd-mask \{[^"]*z-index: 1800/.test(src), 'the forward sheet opens above the lightbox');
assert.ok(page.includes('addEventListener("wheel", onWheel, { passive: false })') && page.includes('e.ctrlKey ? 0.012'), 'wheel and trackpad pinch zoom');
assert.ok(page.includes('onPointerDown: down, onPointerMove: move') && page.includes('setPointerCapture'), 'drag to move');
assert.ok(page.includes('onDoubleClick: dbl'), 'double click: fit / 1:1');
for (const k of ['"Escape"', '"ArrowLeft"', '"ArrowRight"']) assert.ok(page.includes('e.key === ' + k), 'key ' + k);
assert.ok(page.includes('if (L.props.busy && L.props.busy()) return;'), 'Esc closes the forward sheet first, not the viewer');

// The paths the desk already has.
assert.ok(page.includes('h(ForwardSheet, {') && page.includes('return selFile().then(function (f) { return forwardFile(f, topics, note); })'), '转发: ForwardSheet + forwardFile');
assert.ok(page.includes('libGiveFn(f)'), '交给助手 hands the picture over');
const give = src.slice(src.indexOf('libGiveFn = function (file) {'), src.indexOf('libGiveFn = function (file) {') + 500);
assert.ok(give.includes('ctx.layout.selectPanel(null)') && give.includes('artNewChat().then(function () { return landDeskFiles([file]); })'), '交给助手: to the assistant, a new chat, landDeskFiles');
assert.ok(page.includes('a.download = selName()') && page.includes('libImg(sel.id, orig ? "o" : "f")'), '下载 / the picture shown (原图 when 看原图)');
assert.ok(page.includes('onPrev: function () { step(-1); }') && page.includes('if (j >= items.length - 5) loadMore();'), '← → through the grid, the next page when near its end');

// What was there stays.
for (const k of ['看原图', '取消点赞', '"淘汰"', '"放回库里"', 'retag(sel.id, { scene:', 'retag(sel.id, { zone:']) assert.ok(page.includes(k), 'kept: ' + k);
console.log('LIBRARY_VIEWER_PROVE_OK=1');
