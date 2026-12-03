#!/usr/bin/env node
// wedding-design-intent: the 设计意向 as a PDF, laid out as the company's own 设计意向案例 are (the user, 2026-12-02:
// 「我希望一定是PDF形式给到我」「到底什么是设计意向！」): landscape 1920×1080 pages on white — the company's logo and its
// header words at the top, a thin line and its footer at the bottom — and, between them, the pages a 设计意向 has.
// Every word and picture of the company (logo, header words, footer, QR) comes in the spec, from its knowledge base;
// nothing of one company is in here. Printed by Chrome or Edge without a window. No dependencies.
//
// wedding-intent-look-v2 (2026-12-02, the user gave the first one 5/10: 「版式没有设计感，选图和标签也不行」): the
// design language of the cases — a handwritten English word, large, laid over the Chinese title (information, Pantone
// color, Direction, Inspiration, the theme's English line; the font is in fonts/, OFL, embedded so Windows and Mac show
// the same); 新人资讯, 设计主题 and 配色 on a gradient band of the theme's colour; 配色 as a staggered photo collage with
// two tiers of colour dots (3 main, 2–4 accents, no colour names); reference rows of 4–5 smaller pictures, each as wide
// as its own proportions, with white all round; new pages: 设计主题 (keywords → theme), 配色方案 A / B / C, Keyword
// 风格方向 (colour bars + 5 pictures), 材质 (a large handwritten word + 3 pictures with a reflection).
// And two checks before anything is printed: the same picture twice in one 设计意向 stops it (IMG_DUP, exit 5); a
// picture whose short side is under 1000 px is named (IMG_SMALL) — sizes read from the JPEG / PNG / WebP header here.
//
// wedding-intent-order-v3 (2026-12-02, the user: 「第一页是设计意向 下面是客户信息 第二页客户简介及婚礼风格方向 下一页展示
// 婚礼故事，或者主题的延伸 下一页就是颜色搭配等等，然后再到元素，在下一页就是活动延伸及挑选 最后到花艺的部分。最后一页是谢谢
// 观看」): the cover is 设计意向 with the date, the couple and the place under it (the theme has its own page); 新人资讯
// says the 婚礼方向; after 设计主题 an optional 主题延伸 page (the theme carried into each area: Part one 游玩区 …);
// pages marked "pick" number their pictures so the couple can pick by number; the last page is 谢谢观看. The order is
// cover, 新人资讯, 设计主题 (+ 主题延伸), 配色, then the spec's pages as written (元素, 活动延伸及挑选, 花艺), 谢谢观看.
//
// wedding-intent-standard-v4 (2026-12-03: the company's design lead picked eleven of its own 设计意向 as the standard,
// one comment each): the pages those have and this had not. "chapters": true — Wedding Design over 设计意向 on the cover,
// a 方案目录 (PART 1 基本资讯 …), and a numbered chapter page before each part (Wedding information 1, Wedding theme and
// color 2, then every { "chapter" } of the pages: 场地实景图 3, 灵感元素运用 4, "no": "3-1" / "3-2" for outdoor and
// indoor). 场地实景图 { "site" }: the place as it is, each area named on it (a box, a line to a photograph of that spot),
// before that area's 设计元素 — the comparison of the place now and what it is to become. { "style" }: DESIGN STYLE n —
// three or four words and four pictures of one way to do the ceremony. { "element" }: ·设计元素-<区>, four to six
// pictures across the page. { "story" }: 婚礼元素 — a part of the couple's story made into something the guests do.
// theme.story / theme.traits: 主题设计 — the key moments of their story and what they are like (KEYWORDS), before the theme.
//
//   node make-pdf.js <spec.json> <out.pdf>
//
// spec.json — pictures are files on this computer; one that is not there is left out, never invented. A picture is a
// path, or { "image": path, "label": "元素+做法", "focus": "35% 40%", "zoom": 1.6 } (focus/zoom: the part that matters):
// {
//   "brand":    { "logo": "…/logo.png", "nav": ["wedding", "events"], "footerLeft": "est 年份", "footerCenter": "公司名",
//                 "footerSub": "城市 / 城市", "footerRight": "example.com", "accent": "#b08d57" },
//   "band":     "#8ea3bd",                                    ← optional: the theme colour of the bands (else from 配色 A)
//   "cover":    { "date": "2023 / 12 / 09", "couple": "新郎 & 新娘", "venue": "Wedding Reception @场地",
//                 "title": "…", "en": "…", "lines": ["…"] },   ← title / en / lines show only when there is no theme page
//   "info":     { "rows": [["新郎", "…"], ["新娘", "…"], ["婚礼日期", ""], ["婚礼方向", "三四个风格词"] …],   ← "" prints 待定
//                 "lines": ["两三句短句"], "photos": ["…/a.jpg", "…/b.jpg"] },
//   "theme":    { "keywords": ["工作相识", { "text": "双向奔赴", "key": true }, …], "title": "双人舞",
//                 "en": "Together becoming the ultimate romance", "sub": "（并肩成为终极浪漫）", "lines": ["…"], "photo": "…",
//                 "parts": [ { "zone": "游玩区", "word": "我 0", "line": "我认识以及和你热络的关键事件" }, … ] },   ← 主题延伸
//   "palettes": [ { "name": "A", "main": ["#fff", "#9fb5cc", "#3f5f93"], "accent": ["#5d7f35", "#111"], "photos": ["…", "…", "…"] }, … ],
//   "palette":  { "colors": [{ "hex": "#2f3b26" }], "photos": ["…"] },   ← the older single palette, still read
//   "layout":   { "photo": "…/site.jpg", "note": "可省" },
//   "pages":    [ { "groups": [ { "title": "签到参考", "items": [ … ] }, { "title": "指引参考", "items": [ … ] } ] },
//                 { "subtitle": "大型拱门架构", "groups": [ { "title": "设计方向", "items": [ … ] } ] },   ← a direction
//                 { "keyword": "自然 / 灵动 / 留白", "colors": ["#…", …], "items": [ … 5 ] },              ← 风格方向
//                 { "material": "Curtain", "title": "帷幔", "items": [ … 3 ] },                            ← 材质
//                 { "divider": "· 主仪式区设计元素" },                                                    ← a section page
//                 { "pick": true, "groups": [ { "title": "游戏互动", "items": [ … ] } ] },   ← numbered: the couple picks
//                 { "chapter": "场地实景图", "en": "Wedding Site photos", "note": "OUTDOOR", "no": "3-1" },   ← with "chapters"
//                 { "site": "…/aerial.jpg", "title": "户外实景图", "shots": [ "…/pool.jpg" ],
//                   "marks": [ { "text": "泳池 主仪式区", "at": "40% 10%", "box": "22% 18%", "shot": 0 }, { "text": "迎宾区", "at": "60% 45%" } ] },
//                 { "style": "暮光之城 / 森林大树 / 木质椅子", "items": [ … 4 ] },                      ← DESIGN STYLE 1, 2 …
//                 { "element": "迎宾区", "items": [ … 4–6 ] },                                        ← ·设计元素-迎宾区
//                 { "story": "迷雾入场", "text": "新娘沿花瓣通道…", "items": [ … 3 ] } ],             ← 婚礼元素
//   "chapters": true | { "photos": [ "…", "…" ] },              ← 方案目录 + chapter pages; photos on the 目录
//   theme.story: [ ["一开始", "越南小饭馆蹭车"], … ], theme.traits: [ "活泼开朗", { "text": "勇敢", "key": true } ]   ← 主题设计
//   "end":      { "qr": "…/qr.png" }                              ← 谢谢观看, with the QR under it
// }
// Prints PDF_OK=<out> pages=<n> (TDH_PDF_HTML_ONLY=1: HTML_OK=<html> pages=<n>, nothing printed).
// wedding-intent-check-v1 (2026-12-03: 「想办法解决读取PDF的报错问题」 — the agent wrote its own scripts to open
// the PDF and count its pictures, and they failed on their own guesses): it checks here instead, so nothing has to read
// the PDF back. Before printing, IMG_MISSING <path> for every picture of the spec it cannot read (left out of the page);
// after, PAGE <n> <what is on it> for every page, and PROOF=<…-校样.png>: all pages, small, on one picture to look at.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { pathToFileURL } = require("url");
const { execFileSync } = require("child_process");

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fileUrl = (p) => pathToFileURL(path.resolve(String(p))).href;
const isPic = (p) => typeof p === "string" && /\.(jpe?g|png|webp|gif|bmp)$/i.test(p) && fs.existsSync(p) && fs.statSync(p).isFile();
const hexOk = (h) => /^#[0-9a-f]{6}$/i.test(String(h || ""));
const img = (p, cls) => (isPic(p) ? '<img class="' + (cls || "") + '" src="' + fileUrl(p) + '">' : "");
const px = (n) => Math.round(n) + "px";
const box = (x, y, w, h) => "left:" + px(x) + ";top:" + px(y) + ";width:" + px(w) + ";height:" + px(h);
const clean = (s) => String(s == null ? "" : s).replace(/^[·・\s]+/, "").trim();
// A picture in the spec: a path, or { image, label, focus, zoom }.
const item = (x) => (typeof x === "string" ? { image: x } : x && typeof x === "object" ? x : {});
const pics = (list, n) => (Array.isArray(list) ? list : []).map(item).filter((x) => isPic(x.image)).slice(0, n || 99);

// ---------- picture sizes, from the file's own header (no dependencies) ----------
function exifOrientation(b, t, end) {
  if (t + 8 > end) return 1;
  const le = b.toString("latin1", t, t + 2) === "II";
  const u16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const ifd = t + u32(t + 4);
  if (ifd + 2 > end) return 1;
  for (let i = 0, n = u16(ifd); i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > end) break;
    if (u16(e) === 0x0112) return u16(e + 8) || 1;
  }
  return 1;
}

function dimsOf(b) {
  if (b.length > 24 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length >= 16 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const k = b.toString("latin1", 12, 16);
    if (k === "VP8X" && b.length >= 30) return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === "VP8L" && b.length >= 25) { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
    if (k === "VP8 " && b.length >= 30) return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (b.length > 10 && b.toString("latin1", 0, 4) === "GIF8") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 26 && b.toString("latin1", 0, 2) === "BM") return { w: Math.abs(b.readInt32LE(18)), h: Math.abs(b.readInt32LE(22)) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2, turn = 1;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += 2; continue; }
      if (m === 0xd9 || m === 0xda) break;
      const len = b.readUInt16BE(i + 2);
      if (m === 0xe1 && b.toString("latin1", i + 4, i + 10) === "Exif\0\0") turn = exifOrientation(b, i + 10, Math.min(b.length, i + 2 + len));
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7);
        return turn >= 5 ? { w: h, h: w } : { w, h };   // orientations 5–8 are turned a quarter: as shown, w and h swap
      }
      i += 2 + len;
    }
  }
  return null;
}

const DIMS = new Map();
function dims(p) {
  if (!isPic(p)) return null;
  const k = path.resolve(p);
  if (!DIMS.has(k)) { let d = null; try { d = dimsOf(fs.readFileSync(k)); } catch {} DIMS.set(k, d && d.w > 0 && d.h > 0 ? d : null); }
  return DIMS.get(k);
}
const aspect = (x) => { const d = dims(x.image); return d ? Math.min(1.45, Math.max(0.62, d.w / d.h)) : 0.8; };

// ---------- colours ----------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
const rgba = (h, a) => "rgba(" + rgb(h).join(",") + "," + a + ")";
function hsl(h) {
  const [r, g, b] = rgb(h).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
  return { s, l };
}
// The colour a palette is remembered by: the most coloured one that is neither near white nor near black.
function signature(main, accent) {
  const mid = (l) => l.filter(hexOk).filter((c) => { const { l: v } = hsl(c); return v > 0.22 && v < 0.86; });
  const pool = mid(main || []).length ? mid(main) : mid(accent || []).length ? mid(accent) : (main || []).concat(accent || []).filter(hexOk);
  return pool.slice().sort((a, b) => hsl(b).s - hsl(a).s)[0] || "#9aaab5";
}

function palettesOf(spec) {
  const out = [];
  const list = Array.isArray(spec.palettes) ? spec.palettes : [];
  for (const p of list) {
    if (!p || typeof p !== "object") continue;
    const main = (p.main || []).filter(hexOk).slice(0, 3);
    const accent = (p.accent || []).filter(hexOk).slice(0, 4);
    if (main.length || accent.length || pics(p.photos).length) out.push({ name: String(p.name || ""), main, accent, photos: p.photos || [] });
  }
  const old = spec.palette;
  if (!out.length && old && typeof old === "object") {
    const colors = (old.colors || []).map((x) => (typeof x === "string" ? x : x && x.hex)).filter(hexOk);
    if (colors.length || pics(old.photos).length) out.push({ name: "", main: colors.slice(0, 3), accent: colors.slice(3, 7), photos: old.photos || [] });
  }
  if (out.length > 1) out.forEach((p, i) => { if (!p.name) p.name = "ABCDEFG"[i] || String(i + 1); });
  return out;
}

function tone(spec) {
  const pals = palettesOf(spec);
  const sig = hexOk(spec.band) ? spec.band : pals.length ? signature(pals[0].main, pals[0].accent) : "#9aaab5";
  return { sig, dk: mix(sig, "#151515", 0.5), light: mix(sig, "#ffffff", 0.3) };
}

// ---------- the handwritten font, in the page itself ----------
function scriptFace() {
  const f = path.join(__dirname, "fonts", "GreatVibes-Regular.ttf");
  try { return '@font-face { font-family: "IntentScript"; src: url(data:font/ttf;base64,' + fs.readFileSync(f).toString("base64") + ') format("truetype"); font-display: block; }'; } catch { return ""; }
}

// ---------- building blocks ----------
function frame(spec, inner, cls) {
  const b = spec.brand || {};
  const nav = (Array.isArray(b.nav) ? b.nav : []).map((w) => "<span>" + esc(w) + "</span>").join("");
  return '<section class="page ' + (cls || "") + '"><main>' + inner + '</main><header><div class="logo">' + (img(b.logo) || '<b class="wordmark">' + esc(b.footerCenter || "") + "</b>") +
    '</div><nav>' + nav + '</nav></header><footer><i>' + esc(b.footerLeft || "") + '</i><div class="mid"><b>' +
    esc(b.footerCenter || "") + "</b><small>" + esc(b.footerSub || "") + "</small></div><i>" + esc(b.footerRight || "") + "</i></footer></section>";
}

// The part of a picture that matters (the user, 2026-12-02: 「截取有用和有价值的部分」): focus = where that element is in
// the picture (x% y%), zoom = how much to enlarge it (1–3); the picture itself is not altered.
function framed(x) {
  if (!isPic(x.image)) return "";
  const f = /^\s*(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%\s*$/.exec(String(x.focus || ""));
  const pos = f ? Math.min(100, +f[1]) + "% " + Math.min(100, +f[2]) + "%" : "50% 50%";
  const z = Math.min(3, Math.max(1, Number(x.zoom) || 1));
  return '<div class="pic"><img src="' + fileUrl(x.image) + '" style="object-position:' + pos + ";transform-origin:" + pos + (z > 1 ? ";transform:scale(" + z.toFixed(2) + ")" : "") + '"></div>';
}

// A picture at a place; with a reflection under it (as the cases show their pictures on a mirror floor).
function photo(x, X, Y, W, H, o) {
  o = o || {};
  let h = '<figure class="ph' + (o.cls ? " " + o.cls : "") + '" style="' + box(X, Y, W, H) + '">' + framed(x) + "</figure>";
  if (o.reflect) h += '<div class="refl" style="' + box(X, Y + H + 3, W, Math.min(o.reflect, H)) + '"><div class="flip" style="height:' + px(H) + '">' + framed(x) + "</div></div>";
  return h;
}

// A row of pictures, each as wide as its own proportions, all one height (at most hmax), centred in [x, x + w].
function row(items, x, y, w, hmax, o) {
  o = o || {};
  const gap = o.gap == null ? 10 : o.gap;
  const as = items.map(aspect);
  const sum = as.reduce((a, b) => a + b, 0) || 1;
  const h = Math.min(hmax, (w - gap * (items.length - 1)) / sum);
  const total = sum * h + gap * (items.length - 1);
  let cx = x + (w - total) / 2;
  if (o.vcenter) y += Math.round((hmax - h) / 2); // a row shorter than its room sits in the middle of it
  let html = "";
  const under = y + h + (o.reflect ? o.reflect + 6 : 0);
  // One line under each picture, one size for the whole row: a long label makes the row's labels smaller rather than
  // taking a second line.
  const fs = Math.max(16, Math.min(23, ...items.map((it, i) => (it.label ? Math.floor((as[i] * h + gap + 4) / [...("·" + clean(it.label))].length) - 3 : 23))));
  items.forEach((it, i) => {
    const wi = as[i] * h;
    html += photo(it, cx, y, wi, h, { reflect: o.reflect });
    if (o.num) html += '<b class="no" style="left:' + px(cx + 12) + ";top:" + px(y + 12) + '">' + String(o.num + i).padStart(2, "0") + "</b>";
    if (it.label && o.labels !== false) html += '<figcaption style="' + box(cx - gap / 2 - 2, under + 20, wi + gap + 4, 70) + ";font-size:" + px(fs) + ";letter-spacing:" + px(fs >= 21 ? 3 : 1) + '">·' + esc(clean(it.label)) + "</figcaption>";
    cx += wi + gap;
  });
  return { html, h, bottom: under + (items.some((it) => it.label) && o.labels !== false ? 70 : 0) };
}

// A Chinese title with a handwritten English word, large, laid over its last character, on the same baseline — the
// way the cases title their pages (设计方向 Direction, 互动签到 Inspiration).
function heading(zh, sc, x, y, o) {
  o = o || {};
  const size = o.size || 40, ls = o.ls == null ? 8 : o.ls, ss = o.script || 104;
  return '<div class="hd" style="left:' + px(x) + ";top:" + px(y) + '"><span class="zh" style="font-size:' + px(size) + ";letter-spacing:" + px(ls) + '">' + esc(zh) + "</span>" +
    (sc ? '<span class="sc" style="font-size:' + px(ss) + ";margin-left:" + px(-(ls + size * 0.12)) + '">' + esc(sc) + "</span>" : "") + "</div>";
}
const cjkW = (s, size, ls) => [...String(s)].reduce((n, c) => n + (/[\x00-\xff]/.test(c) ? size * 0.55 : size + ls), 0);

const region = (t) => String(t || "").replace(/\s*参考\s*$/, "").trim() || String(t || "");

// ---------- pages ----------
// 设计意向, and under it the couple's details: the date and their names, the place. With a theme page the theme is
// there, not here; an older spec without one keeps its title, English line and lines on the cover.
function coverPage(spec, t, themed) {
  const c = spec.cover || {};
  const meta = '<div class="meta"><div>' + esc([c.date, c.couple].filter(Boolean).join("   ")) + "</div><div>" + esc(c.venue || "") + "</div></div>";
  // With chapters (the newer cases): Wedding Design, large, over 设 计 意 向.
  if (spec.chapters) return frame(spec, '<div class="cover solo std"><div class="wd">Wedding Design</div><div class="kicker">设计意向</div>' + meta + "</div>", "is-cover");
  if (themed) return frame(spec, '<div class="cover solo"><div class="kicker">设计意向</div>' + meta + "</div>", "is-cover");
  const en = c.en || "";
  const title = c.title && c.title !== "设计意向" ? '<h1>' + esc(c.title) + "</h1>" : "";
  return frame(spec, '<div class="cover"><div class="kicker">设计意向</div>' + title + (en ? '<div class="en" style="color:' + t.dk + '">' + esc(en) + "</div>" : "") +
    (c.lines || []).map((l) => "<p>" + esc(l) + "</p>").join("") + meta + "</div>", "is-cover");
}

function infoPage(spec, t, rows) {
  const inf = spec.info || {};
  const ph = pics(inf.photos, 2);
  let h = '<div class="band" style="' + box(60, 250, 1860, 650) + ";background:linear-gradient(90deg," + rgba(t.sig, 0) + " 0%," + rgba(t.light, 0.3) + " 30%," + rgba(t.light, 0.95) + ' 100%)"></div>';
  h += '<h2 class="info-t">新人资讯</h2><dl class="facts">' + rows.map((r) => "<div><dt>" + esc(r[0]) + "：</dt><dd>" + esc(String(r[1] == null ? "" : r[1]).trim() || "待定") + "</dd></div>").join("") + "</dl>";
  h += '<div class="wed"><b>WEDDING</b><span>basic information</span></div>';
  if ((inf.lines || []).length) h += '<div class="poem" style="color:' + t.dk + '">' + inf.lines.map((l) => "<p>" + esc(l) + "</p>").join("") + "</div>";
  if (ph[0]) h += photo(ph[0], 1312, 318, 410, 530, { cls: "card" });
  if (ph[1]) h += photo(ph[1], 1035, 600, 300, 260, { cls: "card" });
  return { html: frame(spec, h, "is-info"), photos: ph.length };
}

// Keywords from the couple's story, scattered on the left; the theme on the right.
const SLOTS = [[375, 405], [662, 428], [470, 492], [590, 520], [362, 572], [662, 612], [408, 672], [742, 698], [340, 742], [520, 782]];
function themePage(spec, t) {
  const th = spec.theme || {};
  const kws = (Array.isArray(th.keywords) ? th.keywords : []).map((k) => (typeof k === "string" ? { text: k } : k || {})).filter((k) => String(k.text || "").trim()).slice(0, 10);
  const ph = pics([th.photo], 1)[0];
  let h = '<div class="hd plain" style="left:150px;top:190px"><span class="zh" style="font-size:42px;letter-spacing:6px">设计主题</span></div>';
  h += '<div class="qt" style="left:470px;top:272px">「关 键 词」</div><div class="qt" style="left:' + (ph ? 1135 : 1290) + 'px;top:272px">「主 题」</div>';
  h += '<div class="band" style="' + box(240, 345, 1520, 500) + ";background:linear-gradient(90deg," + rgba(t.sig, 0.62) + " 0%," + rgba(t.sig, 0.3) + " 42%," + rgba(t.sig, 0.06) + " 78%," + rgba(t.sig, 0) + ' 100%)"></div>';
  h += '<div class="vt">wedding theme</div>';
  const n = kws.length;
  kws.forEach((k, i) => {
    const s = SLOTS[n > 1 ? Math.round((i * (SLOTS.length - 1)) / (n - 1)) : 4];
    const wd = cjkW(k.text, 30, 3);
    h += '<div class="kw' + (k.key ? " key" : "") + '" style="left:' + px(Math.max(300, Math.min(s[0], 835 - wd))) + ";top:" + px(s[1]) + '">' + esc(k.text) + "</div>";
  });
  h += '<svg class="arrow" style="left:850px;top:588px" width="150" height="20" viewBox="0 0 150 20"><path d="M0 10 H146 M136 4 L146 10 L136 16" fill="none" stroke="#222" stroke-width="2"/></svg>';
  const cx = ph ? 1060 : 1080, cw = ph ? 380 : 660;
  if (th.en) h += '<div class="th-en" style="left:1035px;top:352px;width:720px;color:' + t.dk + '">' + esc(th.en) + "</div>";
  h += '<div class="th-col" style="left:' + px(cx) + ";top:440px;width:" + px(cw) + '">' + (th.title ? '<div class="th-t">' + esc(th.title) + "</div>" : "") +
    (th.sub ? '<div class="th-s">' + esc(th.sub) + "</div>" : "") +
    '<div class="th-l" style="color:' + t.dk + '">' + (th.lines || []).map((l) => "<p>" + esc(l) + "</p>").join("") + "</div></div>";
  if (ph) h += photo(ph, 1452, 432, 305, 395, {});
  return { html: frame(spec, h, "is-theme"), n, photo: !!ph };
}

// 主题延伸: the theme carried into each area, one part to a line, on stepped bands (Part one 游玩区：我 0 —— …).
const PART = ["one", "two", "three", "four", "five"];
const partsOf = (th) => (Array.isArray(th && th.parts) ? th.parts : []).filter((p) => p && typeof p === "object" && [p.zone, p.word, p.line].some((v) => String(v || "").trim())).slice(0, 5);
function partsPage(spec, t, parts) {
  let h = heading("主题延伸", "Theme", 150, 186);
  const step = Math.min(165, 560 / parts.length);
  parts.forEach((p, i) => {
    const x = i % 2 ? 760 : 560, y = 340 + i * step;
    h += '<div class="band" style="' + box(x - 220, y - 16, 1340, step - 22) + ";background:linear-gradient(90deg," + rgba(t.light, 0) + " 0%," + rgba(t.light, 0.55) + " 30%," + rgba(t.light, 0.22) + " 75%," + rgba(t.light, 0) + ' 100%)"></div>';
    h += '<div class="part" style="left:' + px(x) + ";top:" + px(y) + '"><div><span class="pn">Part ' + PART[i] + "</span>" +
      (String(p.zone || "").trim() ? '<span class="pz">' + esc(String(p.zone).trim()) + "：</span>" : "") + (String(p.word || "").trim() ? "<b>" + esc(String(p.word).trim()) + "</b>" : "") + "</div>" +
      (String(p.line || "").trim() ? '<p style="color:' + t.dk + '">—— ' + esc(String(p.line).trim()) + "</p>" : "") + "</div>";
  });
  return frame(spec, h, "is-parts");
}

function palettePage(spec, p) {
  const sig = signature(p.main, p.accent);
  const dk = mix(sig, "#151515", 0.35);
  const b2 = mix(sig, "#9aa4aa", 0.55);
  const ph = pics(p.photos, 3);
  let h = '<div class="hd plain" style="left:150px;top:190px"><span class="zh" style="font-size:42px;letter-spacing:6px">配色方案' + (p.name ? " " + esc(p.name) : "") + "</span></div>";
  h += '<div class="band" style="' + box(0, 373, 1320, 217) + ";background:linear-gradient(90deg," + sig + " 0%," + rgba(sig, 0.85) + " 12%," + rgba(sig, 0.35) + " 55%," + rgba(sig, 0) + ' 100%)"></div>';
  h += '<div class="band" style="' + box(1060, 576, 860, 230) + ";background:linear-gradient(90deg," + rgba(b2, 0.12) + " 0%," + rgba(b2, 0.55) + " 45%," + b2 + ' 100%)"></div>';
  // Each picture where its shape fits: the most upright one tall on the left, the widest one low in the middle (on a
  // reflection), the other small with a white edge between them.
  const order = ph.map((x, i) => [aspect(x), i]).sort((a, b) => a[0] - b[0]).map((v) => ph[v[1]]);
  const tall = order[0], wide = order.length > 1 ? order[order.length - 1] : null, mid = order.length > 2 ? order[1] : null;
  if (tall) h += photo(tall, 150, 305, 430, 575, {});
  if (mid) h += photo(mid, 565, 335, 250, 262, { cls: "card" });
  if (wide) {
    const d = dims(wide.image), a = d ? Math.min(2.2, Math.max(0.62, d.w / d.h)) : 1, hw = a >= 1.25 ? 246 : 330, ww = Math.min(520, Math.max(250, hw * a));
    h += photo(wide, 612, 823 - hw, ww, hw, { reflect: 80 });
  }
  h += '<div class="pantone">PANTONE</div><div class="color" style="color:' + mix(sig, "#ffffff", 0.12) + '">Color</div>';
  if (p.name) h += '<div class="pname" style="color:' + dk + '">' + esc(p.name) + "</div>";
  const dot = (c, d) => '<i style="width:' + px(d) + ";height:" + px(d) + ";background:" + c + '"></i>';
  h += '<div class="dots" style="left:1225px;top:545px"><div class="tier">' + p.main.map((c) => dot(c, 126)).join("") + '</div><div class="tier small">' + p.accent.map((c) => dot(c, 78)).join("") + "</div></div>";
  return { html: frame(spec, h, "is-palette"), photos: ph.length, extra: Math.max(0, pics(p.photos).length - 3) };
}

function keywordPage(spec, pg) {
  const items = pics(pg.items, 6);
  const colors = (pg.colors || []).filter(hexOk).slice(0, 5);
  let h = '<div class="kwline"><span class="lat">Keyword</span> ' + esc(pg.keyword) + "</div>";
  const bw = 168, gap = 12, bx = 1748 - colors.length * bw - Math.max(0, colors.length - 1) * gap;
  colors.forEach((c, i) => { h += '<i class="bar" style="' + box(bx + i * (bw + gap), 290, bw, 42) + ";background:" + c + '"></i>'; });
  const labels = items.some((x) => x.label);
  h += row(items, 150, 362, 1600, labels ? 360 : 392, { gap: 26, reflect: labels ? 70 : 110 }).html;
  return { html: frame(spec, h, "is-keyword"), items, colors: colors.length };
}

function materialPage(spec, pg) {
  const items = pics(pg.items, 4);
  const word = String(pg.material || "").trim();
  const size = Math.max(110, Math.min(230, 1500 / Math.max(5, word.length)));
  let h = '<div class="mword" style="font-size:' + px(size) + '">' + esc(word) + "</div>";
  if (pg.title) h += '<div class="sub">' + esc(pg.title) + "</div>";
  const labels = items.some((x) => x.label);
  h += row(items, 760, 300, 1040, labels ? 420 : 465, { gap: 16, reflect: labels ? 70 : 110 }).html;
  return { html: frame(spec, h, "is-material"), items };
}

// One or two titled groups of pictures. A page with a subtitle is a direction (设计方向 Direction, its name top
// right); any other page is an area: 「<区名> Inspiration」. num: the number of its first picture on a page to pick
// from (0: no numbers).
function refPage(spec, pg, kept, num) {
  const direction = !!(pg.subtitle && String(pg.subtitle).trim());
  let h = "";
  if (kept.length === 1) {
    const g = kept[0];
    const zh = direction ? "设计方向" : region(g.title) || "设计方向";
    const sc = pg.script || g.script || (direction || /设计方向/.test(zh) ? "Direction" : "Inspiration");
    h += heading(zh, sc, 150, 186);
    const items = pics(g.items, 6);
    const labels = items.some((x) => x.label);
    const hmax = labels ? 425 : 460;
    const top = labels ? 350 : 362;
    h += row(items, 200, top, 1520, hmax, { gap: 10, num }).html;
  } else {
    kept.forEach((g, i) => {
      const x = i === 0 ? 150 : 1000;
      h += heading(region(g.title), g.script || "Inspiration", x, 196, { size: 34, ls: 6, script: 92 });
      h += row(pics(g.items, 4), x, 372, 770, 400, { gap: 10, num: num && (i ? num + pics(kept[0].items, 4).length : num) }).html;
    });
  }
  if (direction) h += '<div class="sub">' + esc(pg.subtitle) + "</div>";
  return frame(spec, h, direction ? "is-direction" : "is-ref");
}

// ---------- wedding-intent-standard-v4: the pages of the newer cases ----------
// The chapters (spec.chapters): 基本资讯 and 主题及配色 by themselves, then every { "chapter": … } of the pages; a page
// before any chapter of the pages gets 灵感元素运用. no: "3-1" / "3-2" for one chapter in two places (outdoor, indoor).
function chaptersOf(spec, hasInfo, hasTheme) {
  if (!spec.chapters) return null;
  const list = [];
  let n = 0;
  const add = (c, at) => {
    const given = String(c.no || "").trim();
    const major = given ? parseInt(given, 10) || n + 1 : ++n;
    if (major > n) n = major;
    list.push(Object.assign({}, c, { no: given || String(major), major, at }));
  };
  if (hasInfo) add({ zh: "婚礼基本资讯", en: "Wedding information", toc: "基本资讯", tocEn: "Basic information" }, "info");
  if (hasTheme) add({ zh: "婚礼主题及配色", en: "Wedding theme and color", toc: "主题及配色", tocEn: "Theme and color" }, "theme");
  let open = false;
  (Array.isArray(spec.pages) ? spec.pages : []).forEach((pg, i) => {
    if (!pg || typeof pg !== "object") return;
    const zh = typeof pg.chapter === "string" ? pg.chapter.trim() : "";
    if (zh) {
      add({ zh, en: String(pg.en || "").trim(), note: String(pg.note || "").trim(), toc: String(pg.toc || zh).trim(), tocEn: String(pg.tocEn || pg.en || "").trim(), no: pg.no }, i);
      open = true;
    } else if (!open) {
      add({ zh: "灵感元素运用", en: "Wedding inspiration element", toc: "灵感元素运用", tocEn: "Inspiration element" }, "before:" + i);
      open = true;
    }
  });
  return list;
}

function chapterPage(spec, c) {
  const zh = "·" + c.zh + (c.note ? "（" + c.note + "）" : "");
  return frame(spec, '<div class="ch-en">' + esc(c.en) + '</div><div class="ch-zh">' + esc(zh) + '</div><div class="ch-no">' + esc(c.no) + "</div>", "is-chapter");
}

// 方案目录: PART 1 基本资讯 Basic information …, a line, one or two pictures (or DESIGN Catalogue when there are none).
function tocPage(spec, t, chapters) {
  const seen = new Set();
  const parts = chapters.filter((c) => !seen.has(c.major) && seen.add(c.major));
  const ph = pics((typeof spec.chapters === "object" && spec.chapters.photos) || [], 2);
  let h = '<div class="toc">' + parts.map((c) => '<div><span class="tp">PART ' + c.major + "</span><b>" + esc(c.toc) + '</b><span class="te">' + esc(c.tocEn || "") + "</span></div>").join("") + '</div><i class="toc-line"></i>';
  if (ph.length) {
    if (ph[1]) h += photo(ph[1], 1300, 290, 480, 640, {});
    else h += '<div class="band" style="' + box(1300, 290, 480, 640) + ";background:linear-gradient(160deg," + rgba(t.light, 0.95) + "," + rgba(t.light, 0.35) + ')"></div>';
    h += photo(ph[0], 1130, 350, 460, 600, { cls: "card" });
  } else {
    h += '<div class="toc-design"><b>DESIGN</b><span>Catalogue</span></div>';
  }
  return { html: frame(spec, h, "is-toc"), parts, photos: ph.length };
}

// 故事 (主题设计): the couple's key moments down the left (一开始 —— …), what they are like on the right, KEYWORDS.
const TRAITS = [[1430, 360], [1190, 420], [1580, 448], [1340, 516], [1160, 576], [1600, 584], [1380, 646], [1200, 712], [1560, 716]];
function storyPage(spec, t, story, traits) {
  let h = '<div class="hd plain" style="left:150px;top:190px"><span class="zh" style="font-size:42px;letter-spacing:6px">主题设计</span></div>';
  h += '<div class="qt" style="left:470px;top:282px">关 键 节 点</div><div class="qt" style="left:1330px;top:282px">情 绪 传 递</div>';
  h += '<div class="band" style="' + box(150, 352, 980, 470) + ";background:linear-gradient(90deg," + rgba(t.sig, 0.55) + " 0%," + rgba(t.sig, 0.25) + " 55%," + rgba(t.sig, 0) + ' 100%)"></div>';
  h += '<div class="band" style="' + box(640, 800, 1280, 112) + ";background:linear-gradient(90deg," + rgba(t.sig, 0) + " 0%," + rgba(t.sig, 0.45) + " 45%," + rgba(t.sig, 0.7) + ' 100%)"></div><div class="kwbig">KEYWORDS</div>';
  const step = Math.min(50, 430 / Math.max(1, story.length));
  story.forEach((s, i) => {
    const y = 378 + i * step;
    if (s.when) h += '<div class="node" style="right:' + px(1920 - 640) + ";top:" + px(y) + '">' + esc(s.when) + "</div>";
    h += '<div class="node" style="left:650px;top:' + px(y) + '">—— ' + esc(s.what) + "</div>";
  });
  traits.forEach((k, i) => {
    const s = TRAITS[traits.length > 1 ? Math.round((i * (TRAITS.length - 1)) / (traits.length - 1)) : 4];
    h += '<div class="trait' + (k.key ? " key" : "") + '" style="left:' + px(Math.min(s[0], 1760 - cjkW(k.text, k.key ? 48 : 30, 4))) + ";top:" + px(s[1]) + '">' + esc(k.text) + "</div>";
  });
  return frame(spec, h, "is-story");
}
const storyOf = (th) => (Array.isArray(th && th.story) ? th.story : []).map((s) => {
  if (Array.isArray(s)) return { when: String(s[0] || "").trim(), what: String(s[1] || "").trim() };
  const m = /^(.*?)\s*[—–-]{2,}\s*(.*)$/.exec(String(s || "").trim());
  return m ? { when: m[1].trim(), what: m[2].trim() } : { when: "", what: String(s || "").trim() };
}).filter((s) => s.what).slice(0, 9);
const traitsOf = (th) => (Array.isArray(th && th.traits) ? th.traits : []).map((k) => (typeof k === "string" ? { text: k } : k || {})).filter((k) => String(k.text || "").trim()).slice(0, 9);

// 场地实景图 — what the place looks like now, each area named on it, a line from an area to a photograph of that spot;
// the area's 设计元素 pages come after it, so the couple sees the place as it is and what it is to become.
const pct = (s) => { const m = /^\s*(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%\s*$/.exec(String(s || "")); return m ? [Math.min(100, +m[1]), Math.min(100, +m[2])] : null; };
function sitePage(spec, pg) {
  const main = pics([pg.site], 1)[0];
  const shots = pics(pg.shots, 3);
  const color = hexOk(pg.color) ? pg.color : "#d2453a";
  const title = String(pg.title || "场地实景图").trim();
  let h = '<div class="hd plain" style="left:150px;top:196px"><span class="zh" style="font-size:36px;letter-spacing:4px">·' + esc(title) + "</span></div>";
  const d = dims(main.image), a = d ? d.w / d.h : 1.5;
  const aw = shots.length ? 1130 : 1620, ah = 610;
  let W = aw, H = W / a;
  if (H > ah) { H = ah; W = H * a; }
  const X = 150 + (aw - W) / 2, Y = 290 + (ah - H) / 2;
  h += photo({ image: main.image }, X, Y, W, H, {});
  const sh = [];
  if (shots.length) {
    const gap = 12, each = (ah - gap * (shots.length - 1)) / shots.length;
    shots.forEach((s, i) => {
      const w = Math.min(450, Math.max(220, each * aspect(s))), sx = 1320 + (450 - w), sy = 290 + i * (each + gap);
      h += photo(s, sx, sy, w, each, {});
      sh.push({ x: sx, y: sy + each / 2 });
    });
  }
  let lines = "";
  const marks = (Array.isArray(pg.marks) ? pg.marks : []).filter((m) => m && String(m.text || "").trim() && pct(m.at)).slice(0, 8);
  marks.forEach((m) => {
    const [mx, my] = pct(m.at), x = X + (W * mx) / 100, y = Y + (H * my) / 100, b = pct(m.box);
    if (b) h += '<i class="mkbox" style="' + box(x, y, (W * b[0]) / 100, (H * b[1]) / 100) + ";border-color:" + color + '"></i>';
    h += '<b class="mk" style="left:' + px(b ? x + 10 : x) + ";top:" + px(b ? y + 10 : y) + ";color:" + color + (b ? "" : ";transform:translate(-50%,-50%)") + '">' + esc(String(m.text).trim()) + "</b>";
    const to = sh[Number.isInteger(m.shot) ? m.shot : -1];
    if (to) {
      const fx = b ? x + (W * b[0]) / 100 : x, fy = b ? y + (H * b[1]) / 200 : y;
      lines += '<circle cx="' + Math.round(fx) + '" cy="' + Math.round(fy) + '" r="6" fill="' + color + '"/><path d="M' + Math.round(fx) + " " + Math.round(fy) + " H" + Math.round(to.x - 26) + " V" + Math.round(to.y) + " H" + Math.round(to.x) + '" fill="none" stroke="' + color + '" stroke-width="3"/>';
    }
  });
  if (lines) h += '<svg class="lines" width="1920" height="1080" viewBox="0 0 1920 1080">' + lines + "</svg>";
  return { html: frame(spec, h, "is-site"), title, marks: marks.map((m) => String(m.text).trim()), shots: shots.length, linked: (lines.match(/<path/g) || []).length };
}

// 设计风格 (DESIGN STYLE n): three or four words for one way of doing the ceremony, four pictures of it, full width.
function stylePage(spec, pg, no, num) {
  const items = pics(pg.items, 5);
  const words = String(pg.style).split(/\s*[\/／]\s*/).map((w) => w.trim()).filter(Boolean);
  let h = '<div class="st-head"><span class="ds">Design style ' + no + '</span><span class="sz">' + esc(String(pg.title || "设计风格").trim()) + '</span><span class="sk">' + esc(words.join(" / ")) + "</span></div>";
  const labels = items.some((x) => x.label);
  h += row(items, 60, 330, 1800, labels ? 470 : 560, { gap: 8, num, vcenter: true }).html;
  return { html: frame(spec, h, "is-style"), items, words };
}

// ·设计元素-<区>: one area (or one thing of an area: 仪式区 纱帘元素, 大型立体 logo), four to six pictures, full width.
function elementPage(spec, pg, num) {
  const items = pics(pg.items, 6);
  const name = String(pg.element).trim();
  let h = '<div class="hd plain" style="left:150px;top:196px"><span class="zh" style="font-size:40px;letter-spacing:3px">·设计元素-' + esc(name) + "</span></div>";
  const labels = items.some((x) => x.label);
  h += row(items, 60, labels ? 300 : 318, 1800, labels ? 500 : 570, { gap: 8, num, vcenter: true }).html;
  return { html: frame(spec, h, "is-element"), items, name };
}

// 婚礼元素: a part of the couple's story made into something the guests do or see (迷雾入场, 旅行记忆互动) — a few
// lines on a band, three pictures.
function storyElementPage(spec, t, pg) {
  const items = pics(pg.items, 3);
  let h = heading("婚礼元素", "Inspiration", 150, 186);
  h += '<div class="band" style="' + box(0, 360, 1060, 440) + ";background:linear-gradient(90deg," + rgba(t.light, 0) + " 0%," + rgba(t.light, 0.75) + " 30%," + rgba(t.light, 0.95) + ' 100%)"></div>';
  h += '<div class="story-t">' + esc(String(pg.story).trim()) + '</div><div class="story-x" style="color:' + t.dk + '">' + esc(String(pg.text || "").trim()) + "</div>";
  const at = [[1060, 290, 420, 600, ""], [1440, 300, 340, 290, "card"], [1400, 610, 380, 280, "card"]];
  items.forEach((x, i) => { h += photo(x, at[i][0], at[i][1], at[i][2], at[i][3], { cls: at[i][4] }); });
  return { html: frame(spec, h, "is-story-element"), items };
}

function pages(spec) {
  const out = [];
  const sum = [];
  out.summary = sum;
  const t = tone(spec);
  const labels = (items) => pics(items, 6).map((x) => clean(x.label) || "（无标签）");
  let picked = 0; // pictures numbered so far on the pages to pick from
  const c = spec.cover || {};
  const themed = !!(spec.theme && (Array.isArray(spec.theme.keywords) || spec.theme.title));
  const story = storyOf(spec.theme), traits = traitsOf(spec.theme);
  const rows = ((spec.info || {}).rows || []).filter((r) => Array.isArray(r) && r.length >= 1 && String(r[0] || "").trim());
  const chapters = chaptersOf(spec, rows.length > 0, themed || story.length > 1 || palettesOf(spec).length > 0);
  let styleNo = 0; // DESIGN STYLE 1, 2, … — counted again after each chapter page
  const chapterAt = (at) => {
    for (const ch of (chapters || []).filter((x) => x.at === at)) {
      out.push(chapterPage(spec, ch));
      sum.push("章节 " + ch.no + " " + (ch.en ? ch.en + " " : "") + "·" + ch.zh + (ch.note ? "（" + ch.note + "）" : ""));
      styleNo = 0;
    }
  };
  out.push(coverPage(spec, t, themed));
  sum.push("封面「设计意向」 " + [c.date, c.couple, c.venue].map((v) => String(v || "").trim() || "（空）").join(" / ") + (!themed && c.title ? " 主题「" + c.title + "」" : ""));
  if (chapters && chapters.length) {
    const r = tocPage(spec, t, chapters);
    out.push(r.html);
    sum.push("方案目录 " + r.parts.map((p) => "PART " + p.major + " " + p.toc).join(" / ") + " 照片 " + r.photos);
  }
  chapterAt("info");
  if (rows.length) {
    const r = infoPage(spec, t, rows);
    out.push(r.html);
    const val = (x) => String(x[1] == null ? "" : x[1]).trim();
    const tbd = rows.filter((x) => !val(x)).map((x) => x[0]);
    const dir = rows.find((x) => /方向|风格/.test(x[0]));
    sum.push("新人资讯 " + rows.length + " 行 照片 " + r.photos + (dir && val(dir) ? " 婚礼方向：" + val(dir) : dir ? "" : " 没写婚礼方向") + (tbd.length ? " 待定：" + tbd.join("、") : ""));
  }
  chapterAt("theme");
  if (story.length > 1) {
    out.push(storyPage(spec, t, story, traits));
    sum.push("故事 关键节点 " + story.length + " 条 情绪传递 " + traits.length + " 个");
  }
  if (themed) {
    const r = themePage(spec, t);
    out.push(r.html);
    sum.push("设计主题「" + (spec.theme.title || "") + "」 关键词 " + r.n + (r.photo ? " 照片 1" : " 照片 0"));
    const parts = partsOf(spec.theme);
    if (parts.length) {
      out.push(partsPage(spec, t, parts));
      sum.push("主题延伸 " + parts.length + " 段：" + parts.map((p) => String(p.zone || p.word || "").trim() || "（无区名）").join(" / "));
    }
  }
  for (const p of palettesOf(spec)) {
    const r = palettePage(spec, p);
    out.push(r.html);
    sum.push("配色方案" + (p.name ? " " + p.name : "") + " 主色 " + p.main.length + " 点缀 " + p.accent.length + " 照片 " + r.photos + (r.extra ? "（多给的 " + r.extra + " 张没放）" : ""));
  }
  const lay = spec.layout || {};
  if (isPic(lay.photo)) {
    out.push(frame(spec, heading("场地布局", "", 150, 205) + '<div class="layout">' + img(lay.photo) + (lay.note ? "<p>" + esc(lay.note) + "</p>" : "") + "</div>"));
    sum.push("场地布局");
  }
  const numbered = (n, num) => (num ? "可挑选 " + String(num).padStart(2, "0") + "–" + String(num + n - 1).padStart(2, "0") + " " : "");
  (Array.isArray(spec.pages) ? spec.pages : []).forEach((pg, i) => {
    if (!pg || typeof pg !== "object") return;
    chapterAt("before:" + i);
    chapterAt(i);
    if (typeof pg.chapter === "string" && pg.chapter.trim()) return;
    if (isPic(pg.site)) {
      const r = sitePage(spec, pg);
      out.push(r.html);
      sum.push("场地实景图「" + r.title + "」 标注 " + r.marks.length + " 处" + (r.marks.length ? "：" + r.marks.join(" / ") : "") + " 现场照片 " + r.shots + " 张" + (r.linked ? "（连线 " + r.linked + " 条）" : ""));
      return;
    }
    if (typeof pg.style === "string" && pg.style.trim()) {
      const n = pics(pg.items, 5).length;
      if (!n) return;
      const num = pg.pick ? picked + 1 : 0;
      const r = stylePage(spec, pg, ++styleNo, num);
      if (pg.pick) picked += n;
      out.push(r.html);
      sum.push(numbered(n, num) + "设计风格 " + styleNo + "「" + r.words.join(" / ") + "」 " + n + " 张");
      return;
    }
    if (typeof pg.element === "string" && pg.element.trim()) {
      const n = pics(pg.items, 6).length;
      if (!n) return;
      const num = pg.pick ? picked + 1 : 0;
      const r = elementPage(spec, pg, num);
      if (pg.pick) picked += n;
      out.push(r.html);
      sum.push(numbered(n, num) + "设计元素-" + r.name + " " + n + " 张：" + labels(pg.items).join(" / "));
      return;
    }
    if (typeof pg.story === "string" && pg.story.trim()) {
      const r = storyElementPage(spec, t, pg);
      if (r.items.length) { out.push(r.html); sum.push("婚礼元素「" + pg.story.trim() + "」 " + [...String(pg.text || "").trim()].length + " 字 照片 " + r.items.length); }
      return;
    }
    legacyPage(pg);
  });
  function legacyPage(pg) {
    if (typeof pg.divider === "string" && pg.divider.trim()) {
      out.push(frame(spec, '<div class="band" style="' + box(330, 470, 1260, 140) + ";background:linear-gradient(90deg," + rgba(t.sig, 0) + "," + rgba(t.sig, 0.35) + " 50%," + rgba(t.sig, 0) + ')"></div><div class="divider">' + esc(pg.divider) + "</div>"));
      sum.push("分区页「" + pg.divider.trim() + "」");
      return;
    }
    if (typeof pg.keyword === "string" && pg.keyword.trim()) {
      const r = keywordPage(spec, pg);
      if (r.items.length) { out.push(r.html); sum.push("风格方向 Keyword " + pg.keyword.trim() + " 色条 " + r.colors + " 照片 " + r.items.length); }
      return;
    }
    if (typeof pg.material === "string" && pg.material.trim()) {
      const r = materialPage(spec, pg);
      if (r.items.length) { out.push(r.html); sum.push("材质 " + pg.material.trim() + (pg.title ? "「" + pg.title + "」" : "") + " 照片 " + r.items.length); }
      return;
    }
    const kept = (pg.groups || []).filter((g) => g && pics(g.items).length).slice(0, 2);
    if (kept.length) {
      const n = kept.length === 1 ? pics(kept[0].items, 6).length : kept.reduce((a, g) => a + pics(g.items, 4).length, 0);
      const num = pg.pick ? picked + 1 : 0;
      out.push(refPage(spec, pg, kept, num));
      if (pg.pick) picked += n;
      const each = (g) => (kept.length === 1 ? labels(g.items) : labels(g.items).slice(0, 4));
      sum.push((num ? "可挑选 " + String(num).padStart(2, "0") + "–" + String(picked).padStart(2, "0") + " " : "") + (pg.subtitle ? "〔" + pg.subtitle + "〕" : "") +
        kept.map((g) => (g.title || "（无标题）") + " " + each(g).length + " 张：" + each(g).join(" / ")).join(" ｜ "));
    }
  }
  // The last page: 谢谢观看, with the company's QR under it.
  const e = spec.end || {};
  const qr = img(e.qr, "qr");
  out.push(frame(spec, '<div class="thanks"><div class="ty" style="color:' + t.sig + '">Thanks for your watching</div><div class="ty-zh">谢谢观看</div>' + qr + "</div>", "is-end"));
  sum.push("结尾 谢谢观看" + (qr ? " 二维码" : "（没有二维码）"));
  return out;
}

function css(accent) {
  const a = hexOk(accent) ? accent : "#a88a5a";
  const SERIF = '"Songti SC", "STSong", "Source Han Serif SC", "Noto Serif CJK SC", "SimSun", serif';
  const LATIN = '"Didot", "Bodoni 72", "Bodoni MT", "Playfair Display", "Times New Roman", serif';
  const SANS = '"Avenir Next", "Avenir", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const SCRIPT = '"IntentScript", "Snell Roundhand", "Brush Script MT", cursive';
  return scriptFace() + `
@page { size: 1920px 1080px; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: ${SERIF}; color: #222; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 1920px; height: 1080px; position: relative; overflow: hidden; page-break-after: always; break-after: page; background: #fff; }
.page:last-child { page-break-after: auto; break-after: auto; }
main { position: absolute; inset: 0; }
main > * { position: absolute; }
header { position: absolute; left: 96px; right: 90px; top: 48px; height: 110px; display: flex; align-items: center; z-index: 5; }
header .logo { width: 400px; }
header .logo img { max-height: 104px; max-width: 320px; display: block; }
header .wordmark { font-size: 44px; color: ${a}; letter-spacing: 2px; font-family: ${SANS}; }
header nav { flex: 1; display: flex; justify-content: space-between; font: 300 38px ${SANS}; color: #c2c2c2; letter-spacing: 1px; padding-top: 8px; }
footer { position: absolute; left: 160px; right: 160px; top: 922px; border-top: 1.5px solid ${a}66; display: flex; align-items: center; justify-content: space-between; padding: 14px 110px 0; height: 110px; color: ${a}; font-family: ${SANS}; }
footer i { font-size: 27px; font-style: italic; width: 320px; }
footer i:last-child { text-align: right; }
footer .mid { text-align: center; }
footer .mid b { display: block; font-size: 36px; letter-spacing: 1px; font-weight: 700; }
footer .mid small { font-size: 15px; letter-spacing: 4px; }
.band { z-index: 0; }
figure.ph { margin: 0; overflow: hidden; z-index: 2; background: #f3f3f3; }
figure.ph.card { border: 4px solid #fff; box-shadow: 0 10px 26px rgba(0,0,0,.22); z-index: 3; }
.pic { width: 100%; height: 100%; overflow: hidden; display: flex; }
.pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
.refl { overflow: hidden; z-index: 1; }
.refl .flip { transform: scaleY(-1); }
.refl::after { content: ""; position: absolute; inset: 0; background: linear-gradient(rgba(255,255,255,.55), #fff 88%); }
figcaption { text-align: center; font-size: 23px; letter-spacing: 3px; color: #2a2a2a; line-height: 1.45; z-index: 2; }
.hd { z-index: 3; white-space: nowrap; line-height: 1; }
.hd .zh { position: relative; z-index: 2; font-weight: 400; color: #1c1c1c; }
.hd .sc { position: relative; z-index: 1; font-family: ${SCRIPT}; color: #1e1e1e; }
.sub { right: 150px; top: 214px; font-size: 31px; letter-spacing: 9px; color: #222; z-index: 3; }
/* cover */
.cover { left: 0; right: 0; top: 0; bottom: 0; text-align: center; }
.cover .kicker { position: absolute; left: 0; right: 0; top: 215px; font-size: 34px; letter-spacing: 12px; color: #2a2a2a; }
.cover h1 { position: absolute; left: 0; right: 0; top: 330px; margin: 0; font-size: 70px; font-weight: 400; letter-spacing: 22px; }
.cover .en { position: absolute; left: 0; right: 0; top: 438px; font: 70px/1 ${SCRIPT}; }
.cover p { position: relative; top: 560px; margin: 0 0 12px; font-size: 25px; letter-spacing: 3px; color: #666; }
.cover .meta { position: absolute; left: 0; right: 0; top: 742px; font-size: 31px; letter-spacing: 7px; color: #8e8e8e; line-height: 1.75; }
.cover.solo .kicker { top: 372px; font-size: 52px; letter-spacing: 20px; color: #1e1e1e; }
.cover.solo .meta { top: 700px; }
/* 新人资讯 */
.info-t { left: 200px; top: 300px; margin: 0; font-size: 44px; font-weight: 400; letter-spacing: 6px; z-index: 2; }
.facts { left: 200px; top: 410px; margin: 0; font-size: 31px; line-height: 60px; z-index: 2; }
.facts div { display: flex; } .facts dt { color: #222; letter-spacing: 2px; } .facts dd { margin: 0 0 0 10px; }
.wed { left: 985px; top: 270px; z-index: 4; }
.wed b { display: block; font: 300 84px/1 ${LATIN}; letter-spacing: 1px; color: #151515; }
.wed span { position: absolute; left: 150px; top: 50px; font: 74px/1 ${SCRIPT}; color: #fff; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.12); }
.poem { left: 900px; top: 440px; width: 380px; font-size: 26px; line-height: 1.8; letter-spacing: 1px; z-index: 2; }
.poem p { margin: 0 0 10px; }
/* 设计主题 */
.qt { font-size: 36px; letter-spacing: 4px; z-index: 2; }
.vt { left: -45px; top: 560px; width: 560px; transform: rotate(-90deg); transform-origin: 50% 50%; text-align: center; white-space: nowrap; font: 300 68px/1 ${LATIN}; letter-spacing: 2px; color: #1a1a1a; z-index: 2; }
.kw { font-size: 30px; letter-spacing: 3px; white-space: nowrap; z-index: 2; }
.kw.key { text-decoration: underline; text-underline-offset: 8px; text-decoration-thickness: 1.5px; }
.arrow { z-index: 2; }
.th-en { font: 56px/1.1 ${SCRIPT}; text-align: center; white-space: nowrap; z-index: 2; text-shadow: 0 1px 0 rgba(255,255,255,.6); }
.th-col { text-align: center; z-index: 2; }
.th-t { font-size: 38px; letter-spacing: 8px; margin-bottom: 18px; }
.th-s { font-size: 30px; letter-spacing: 3px; margin-bottom: 30px; }
.th-l { font-size: 24px; line-height: 1.95; letter-spacing: 2px; }
.th-l p { margin: 0; }
/* 主题延伸 */
.part { z-index: 2; white-space: nowrap; }
.part .pn { font: italic 28px ${LATIN}; letter-spacing: 2px; color: #444; margin-right: 26px; }
.part .pz { font-size: 30px; letter-spacing: 4px; }
.part b { font-weight: 400; font-size: 42px; letter-spacing: 8px; margin-left: 14px; }
.part p { margin: 14px 0 0 150px; font-size: 25px; letter-spacing: 3px; }
/* 配色 */
.pantone { left: 1000px; top: 318px; font: 300 92px/1 ${LATIN}; letter-spacing: 4px; color: #111; z-index: 3; }
.color { left: 1318px; top: 300px; font: 190px/1 ${SCRIPT}; z-index: 2; opacity: .8; }
.pname { left: 760px; top: 395px; font: 300px/1 ${SCRIPT}; z-index: 4; opacity: .9; }
.dots { z-index: 3; }
.dots .tier { display: flex; align-items: center; gap: 16px; }
.dots .tier.small { margin: 16px 0 0 70px; gap: 14px; }
.dots i { display: block; border-radius: 50%; box-shadow: 0 8px 14px rgba(0,0,0,.28), inset 0 0 0 1px rgba(0,0,0,.05); }
/* Keyword 风格方向 */
.kwline { left: 96px; top: 252px; font-size: 46px; letter-spacing: 2px; color: #b8b8b8; z-index: 2; }
.kwline .lat { font: 46px ${LATIN}; letter-spacing: 1px; }
.bar { z-index: 2; }
/* 材质 */
.mword { left: 70px; top: 340px; width: 700px; height: 360px; display: flex; align-items: center; justify-content: center; text-align: center; font-family: ${SCRIPT}; line-height: 1; color: #d2d2d2; z-index: 2; }
/* others */
.layout { left: 160px; right: 160px; top: 300px; bottom: 190px; display: flex; flex-direction: column; align-items: center; }
.layout img { flex: 1; min-height: 0; max-width: 100%; object-fit: contain; }
.layout p { font-size: 22px; color: #555; }
.divider { left: 0; right: 0; top: 505px; text-align: center; font-size: 40px; letter-spacing: 10px; color: #333; z-index: 2; }
.no { z-index: 4; min-width: 46px; height: 46px; padding: 0 8px; border-radius: 23px; background: rgba(255,255,255,.9); color: #222; font: 24px/46px ${LATIN}; text-align: center; letter-spacing: 1px; box-shadow: 0 2px 6px rgba(0,0,0,.18); }
.thanks { left: 0; right: 0; top: 250px; text-align: center; z-index: 2; }
.thanks .ty { font: 132px/1.15 ${SCRIPT}; white-space: nowrap; }
.thanks .ty-zh { margin-top: 40px; font-size: 40px; letter-spacing: 18px; color: #333; }
.thanks .qr { display: block; margin: 46px auto 0; width: 170px; height: 170px; object-fit: contain; }
/* wedding-intent-standard-v4 */
.cover.std .wd { position: absolute; left: 0; right: 0; top: 280px; font: 300 112px/1 ${LATIN}; letter-spacing: 1px; color: #3a3430; }
.cover.std .kicker { top: 438px; font-size: 46px; letter-spacing: 26px; }
.cover.std .meta { top: 735px; color: #2a2a2a; }
.ch-en { left: 230px; width: 1060px; top: 452px; text-align: center; font: 300 82px/1 ${LATIN}; color: #111; white-space: nowrap; z-index: 2; }
.ch-zh { left: 230px; width: 1060px; top: 568px; text-align: center; font-size: 42px; letter-spacing: 4px; color: #1a1a1a; z-index: 2; }
.ch-no { left: 1300px; width: 520px; top: 368px; text-align: center; font: 300 250px/1 ${LATIN}; color: ${a}; white-space: nowrap; z-index: 2; }
.toc { left: 160px; width: 500px; top: 282px; height: 630px; display: flex; flex-direction: column; justify-content: space-around; text-align: right; z-index: 2; }
.toc div { display: flex; flex-direction: column; gap: 10px; }
.toc .tp { font: 300 30px/1 ${LATIN}; letter-spacing: 1px; color: #333; }
.toc b { font-weight: 400; font-size: 34px; letter-spacing: 3px; color: #222; }
.toc .te { font: 300 30px/1 ${LATIN}; color: #333; }
.toc-line { left: 700px; top: 275px; width: 3px; height: 640px; background: #4a4a4a; z-index: 2; }
.toc-design { left: 900px; top: 470px; z-index: 2; }
.toc-design b { display: block; font: 300 92px/1 ${LATIN}; letter-spacing: 2px; color: #222; }
.toc-design span { display: block; margin: -36px 0 0 -70px; font: 140px/1 ${SCRIPT}; color: ${a}; }
.node { font-size: 26px; letter-spacing: 3px; line-height: 1.2; white-space: nowrap; z-index: 2; }
.trait { font-size: 30px; letter-spacing: 4px; white-space: nowrap; z-index: 2; }
.trait.key { font-size: 48px; letter-spacing: 6px; }
.kwbig { left: 1080px; top: 806px; font: 300 108px/1 ${LATIN}; letter-spacing: 6px; color: #fff; z-index: 3; }
figure.ph.site { background: #eee; }
.mkbox { border: 3px solid; z-index: 4; }
.mk { z-index: 5; padding: 6px 14px; border-radius: 4px; background: rgba(255,255,255,.88); font-size: 26px; letter-spacing: 2px; font-weight: 400; white-space: nowrap; }
svg.lines { left: 0; top: 0; z-index: 4; pointer-events: none; }
.st-head { left: 150px; top: 200px; display: flex; align-items: baseline; gap: 36px; white-space: nowrap; color: ${a}; z-index: 3; }
.st-head .ds { font: 300 64px/1 ${LATIN}; font-variant: small-caps; letter-spacing: 2px; }
.st-head .sz { font-size: 50px; letter-spacing: 10px; }
.st-head .sk { font-size: 34px; letter-spacing: 6px; }
.story-t { left: 200px; top: 410px; font-size: 42px; letter-spacing: 6px; z-index: 2; }
.story-x { left: 200px; top: 490px; width: 720px; font-size: 27px; line-height: 1.9; letter-spacing: 2px; z-index: 2; }
`;
}

// ---------- the checks before printing ----------
// Every picture the spec names that goes on a page (not the logo or the QR), with where it goes.
function refs(spec) {
  const out = [];
  const add = (x, where) => { const it = item(x); if (typeof it.image === "string" && it.image.trim()) out.push({ path: it.image, where }); };
  const inf = spec.info || {}, th = spec.theme || {}, lay = spec.layout || {};
  (inf.photos || []).forEach((p) => add(p, "新人资讯"));
  if (th.photo) add(th.photo, "设计主题");
  (Array.isArray(spec.palettes) ? spec.palettes : []).forEach((p, i) => ((p && p.photos) || []).forEach((x) => add(x, "配色方案 " + ((p && p.name) || "ABCDEFG"[i]))));
  ((spec.palette || {}).photos || []).forEach((x) => add(x, "配色方案"));
  if (lay.photo) add(lay.photo, "场地布局");
  if (spec.chapters && typeof spec.chapters === "object") (spec.chapters.photos || []).forEach((x) => add(x, "方案目录"));
  (Array.isArray(spec.pages) ? spec.pages : []).forEach((pg, i) => {
    if (!pg || typeof pg !== "object") return;
    const name = pg.subtitle || pg.keyword || pg.material || pg.style || (pg.element ? "设计元素-" + pg.element : "") || pg.story || pg.title || "";
    if (pg.site) add(pg.site, "pages[" + i + "] " + name);
    (pg.shots || []).forEach((x) => add(x, "pages[" + i + "] " + name));
    (pg.items || []).forEach((x) => add(x, "pages[" + i + "] " + name));
    (pg.groups || []).forEach((g) => ((g && g.items) || []).forEach((x) => add(x, "pages[" + i + "] " + ((g && g.title) || name))));
  });
  return out;
}

// Every picture the spec names, that this computer cannot read (a typo, a download that did not land, a wrong drive).
function missing(spec) {
  const b = spec.brand || {}, e = spec.end || {};
  const want = [b.logo, e.qr].concat(refs(spec).map((r) => r.path));
  return [...new Set(want.filter((p) => typeof p === "string" && p.trim() && !isPic(p)))];
}

// The same picture used twice in one 设计意向 (the same file, or the same bytes under another name): one entry per
// picture, with every place it is used.
function duplicates(spec) {
  const seen = new Map();
  for (const r of refs(spec)) {
    if (!isPic(r.path)) continue;
    let key;
    try { key = crypto.createHash("sha1").update(fs.readFileSync(r.path)).digest("hex"); } catch { continue; }
    if (!seen.has(key)) seen.set(key, { path: r.path, paths: [], where: [] });
    const g = seen.get(key);
    if (!g.paths.includes(r.path)) g.paths.push(r.path);
    g.where.push(r.where);
  }
  return [...seen.values()].filter((g) => g.where.length > 1);
}

// Pictures too small to print sharp: the short side under 1000 px.
function small(spec) {
  const out = [];
  for (const r of refs(spec)) {
    const d = dims(r.path);
    if (d && Math.min(d.w, d.h) < 1000 && !out.includes(r.path)) out.push(r.path);
  }
  return out;
}

function main() {
  const [specPath, outPath] = process.argv.slice(2);
  if (!specPath || !outPath) { console.error("usage: node make-pdf.js <spec.json> <out.pdf>"); process.exit(2); }
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  for (const m of missing(spec)) console.log("IMG_MISSING " + m);
  const dup = duplicates(spec);
  if (dup.length) {
    for (const d of dup) console.error("IMG_DUP " + d.path + "  用了 " + d.where.length + " 次：" + d.where.join(" / ") + (d.paths.length > 1 ? "（同一张图的另一个文件：" + d.paths.slice(1).join("、") + "）" : ""));
    console.error("PDF_FAIL 同一张图用了两次：每张图在整份设计意向里只能出现一次，换一张再生成");
    process.exit(5);
  }
  for (const s of small(spec)) console.log("IMG_SMALL " + s);
  const ps = pages(spec);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "tdh-intent-"));
  const html = path.join(work, "intent.html");
  fs.writeFileSync(html, '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>' + css((spec.brand || {}).accent) + "</style></head><body>" + ps.join("\n") + "</body></html>");
  if (process.env.TDH_PDF_HTML_ONLY === "1") { console.log("HTML_OK=" + html + " pages=" + ps.length); return; }
  const b = browser();
  if (!b) { console.error("PDF_FAIL no Chrome or Edge on this computer"); process.exit(3); }
  const out = path.resolve(outPath);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Chrome on a Mac can print the whole PDF and still exit non-zero (a display-link error on its way out): the PDF on
  // disk is what counts, not the exit code.
  try { fs.rmSync(out, { force: true }); } catch {}
  let why = "";
  try {
    execFileSync(b, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(work, "profile"), "--no-pdf-header-footer", "--print-to-pdf-no-header", "--virtual-time-budget=15000",
      "--print-to-pdf=" + out, fileUrl(html)], { stdio: ["ignore", "ignore", "pipe"], timeout: 180000, windowsHide: true });
  } catch (e) { why = String((e && e.stderr) || (e && e.message) || "").trim().split(/\r?\n/).slice(-3).join(" "); }
  if (!fs.existsSync(out) || fs.statSync(out).size < 1000) { console.error("PDF_FAIL nothing printed " + why); process.exit(4); }
  // The proof: the same pages on screen, a quarter size, one under another, in one picture.
  const proof = out.replace(/\.pdf$/i, "") + "-校样.png";
  try {
    execFileSync(b, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--allow-file-access-from-files",
      "--user-data-dir=" + path.join(work, "profile"), "--hide-scrollbars", "--force-device-scale-factor=0.25", "--virtual-time-budget=15000",
      "--window-size=1920," + (1080 * ps.length), "--screenshot=" + proof, fileUrl(html)], { stdio: "ignore", timeout: 180000, windowsHide: true });
  } catch {}
  try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  const mb = fs.statSync(out).size / 1048576;
  console.log("PDF_OK=" + out + " pages=" + ps.length + " size=" + mb.toFixed(1) + "MB");
  if (mb > 40) console.log("PDF_BIG 图太大：把放进去的图先转成 JPEG、最长边 2000 像素以内（webp / png 原图会让 PDF 变成几十上百 MB），再生成一次");
  ps.summary.forEach((t, i) => console.log("PAGE " + (i + 1) + " " + t));
  if (fs.existsSync(proof) && fs.statSync(proof).size > 1000) console.log("PROOF=" + proof);
}

function browser() {
  const forced = String(process.env.TDH_PDF_BROWSER || "").trim();
  if (forced) return forced;
  const c = process.platform === "darwin"
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    : process.platform === "win32"
      ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [path.join(d, "Google", "Chrome", "Application", "chrome.exe"), path.join(d, "Microsoft", "Edge", "Application", "msedge.exe")])
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return c.find((p) => fs.existsSync(p)) || "";
}

if (require.main === module) main();
module.exports = { pages, browser, missing, duplicates, small, dims, dimsOf, palettesOf };
