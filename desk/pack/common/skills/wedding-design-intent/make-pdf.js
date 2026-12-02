#!/usr/bin/env node
// wedding-design-intent: the 设计意向 as a PDF, laid out as the company's own 设计意向案例 are (the user, 2026-12-02:
// 「我希望一定是PDF形式给到我」「到底什么是设计意向！」): landscape 1920×1080 pages on white — the company's logo and its
// header words at the top, a thin line and its footer at the bottom — and, between them, the pages a 设计意向 has:
// a cover (the theme, two lines under it, date · couple · venue), 新人资讯 (the facts, a few lines, two photos),
// 配色方案 (swatches and photos), 场地布局 (one photo of the site), then the reference pages — one or two titled
// groups side by side, each a row of real photographs with a short ·label under each — and an end page (a QR code).
// Every word and picture of the company (logo, header words, footer, QR) comes in the spec, from its knowledge base;
// nothing of one company is in here. Printed by Chrome or Edge without a window. No dependencies.
//
//   node make-pdf.js <spec.json> <out.pdf>
//
// spec.json — pictures are files on this computer; one that is not there is left out, never invented:
// {
//   "brand":   { "logo": "…/logo.png", "nav": ["wedding", "events"], "footerLeft": "est 年份", "footerCenter": "公司名",
//                "footerSub": "城市 / 城市", "footerRight": "example.com", "accent": "#b08d57" },
//   "cover":   { "title": "主题四到六字", "lines": ["一句", "一句"], "date": "2023 / 12 / 09", "couple": "新郎 & 新娘",
//                "venue": "Wedding Reception @场地" },
//   "info":    { "rows": [["新郎", "…"], ["新娘", "…"], ["婚礼日期", "…"], ["婚礼场地", "…"], ["婚礼形式", "…"], ["婚礼方向", "…"], ["婚礼主题", "…"]],
//                "lines": ["两三句短句"], "photos": ["…/a.jpg", "…/b.jpg"] },
//   "palette": { "colors": [{ "hex": "#2f3b26", "label": "可省" }], "photos": ["…"] },
//   "layout":  { "photo": "…/site.jpg", "note": "可省" },
//   "pages":   [ { "groups": [ { "title": "指引参考", "items": [{ "image": "…/1.jpg", "label": "指示标识", "focus": "35% 40%", "zoom": 1.6 }] },
//                              { "title": "签到参考", "items": [ … ] } ] },
//                { "subtitle": "大型拱门架构", "groups": [ { "title": "设计方向", "items": [ … ] } ] },   ← one direction, named top right
//                { "divider": "· 主仪式区设计元素" } ],                                                   ← a section page
//   "end":     { "qr": "…/qr.png" }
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
const { pathToFileURL } = require("url");
const { execFileSync } = require("child_process");

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fileUrl = (p) => pathToFileURL(path.resolve(String(p))).href;
const isPic = (p) => typeof p === "string" && /\.(jpe?g|png|webp|gif|bmp)$/i.test(p) && fs.existsSync(p) && fs.statSync(p).isFile();
const hexOk = (h) => /^#[0-9a-f]{6}$/i.test(String(h || ""));
const img = (p, cls) => (isPic(p) ? '<img class="' + (cls || "") + '" src="' + fileUrl(p) + '">' : "");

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

function frame(spec, inner, cls) {
  const b = spec.brand || {};
  const nav = (Array.isArray(b.nav) ? b.nav : []).map((w) => "<span>" + esc(w) + "</span>").join("");
  return '<section class="page ' + (cls || "") + '"><header><div class="logo">' + (img(b.logo) || '<b class="wordmark">' + esc(b.footerCenter || "") + "</b>") +
    '</div><nav>' + nav + "</nav></header><main>" + inner + '</main><footer><i>' + esc(b.footerLeft || "") + '</i><div class="mid"><b>' +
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

function group(g) {
  const items = (Array.isArray(g.items) ? g.items : []).filter((x) => x && isPic(x.image)).slice(0, 6);
  if (!items.length) return "";
  return '<div class="group"><h3>' + esc(g.title || "") + '</h3><div class="row">' +
    items.map((x) => '<figure>' + framed(x) + (x.label ? "<figcaption>·" + esc(String(x.label).replace(/^[·・\s]+/, "")) + "</figcaption>" : "") + "</figure>").join("") +
    "</div></div>";
}

function pages(spec) {
  const out = [];
  const sum = [];
  out.summary = sum;
  const labels = (items) => items.filter((x) => x && isPic(x.image)).slice(0, 6).map((x) => String(x.label || "（无标签）").replace(/^[·・\s]+/, ""));
  const c = spec.cover || {};
  out.push(frame(spec, '<div class="cover"><h1>' + esc(c.title || "设计意向") + "</h1>" + (c.lines || []).map((l) => "<p>" + esc(l) + "</p>").join("") +
    '<div class="meta"><div>' + esc([c.date, c.couple].filter(Boolean).join("  ")) + "</div><div>" + esc(c.venue || "") + "</div></div></div>", "is-cover"));
  sum.push("封面「" + (c.title || "设计意向") + "」");
  const inf = spec.info || {};
  const rows = (inf.rows || []).filter((r) => Array.isArray(r) && r.length >= 2);
  if (rows.length) {
    const ph = (inf.photos || []).filter(isPic).slice(0, 2);
    out.push(frame(spec, '<div class="info"><div class="facts"><h2>新人资讯<em>information</em></h2><dl>' +
      rows.map((r) => "<div><dt>" + esc(r[0]) + "：</dt><dd>" + esc(r[1]) + "</dd></div>").join("") + '</dl></div><div class="collage">' +
      '<div class="poem">' + (inf.lines || []).map((l) => "<p>" + esc(l) + "</p>").join("") + "</div>" +
      (ph[0] ? '<div class="p1">' + img(ph[0]) + "</div>" : "") + (ph[1] ? '<div class="p2">' + img(ph[1]) + "</div>" : "") + '<div class="block"></div></div></div>'));
    sum.push("新人资讯 " + rows.length + " 行 照片 " + ph.length);
  }
  const pa = spec.palette || {};
  const colors = (pa.colors || []).filter((x) => x && hexOk(x.hex)).slice(0, 8);
  const pp = (pa.photos || []).filter(isPic).slice(0, 4);
  if (colors.length || pp.length) {
    out.push(frame(spec, '<h2 class="ptitle">配色方案</h2><div class="palette"><div class="dots">' +
      colors.map((x) => '<div class="dot"><span style="background:' + x.hex + '"></span>' + (x.label ? "<small>" + esc(x.label) + "</small>" : "") + "</div>").join("") +
      '</div><div class="row">' + pp.map((p) => "<figure>" + img(p) + "</figure>").join("") + "</div></div>"));
    sum.push("配色方案 色块 " + colors.length + " 照片 " + pp.length);
  }
  const lay = spec.layout || {};
  if (isPic(lay.photo)) { out.push(frame(spec, '<h2 class="ptitle">场地布局</h2><div class="layout">' + img(lay.photo) + (lay.note ? "<p>" + esc(lay.note) + "</p>" : "") + "</div>")); sum.push("场地布局"); }
  for (const pg of Array.isArray(spec.pages) ? spec.pages : []) {
    if (pg && typeof pg.divider === "string" && pg.divider.trim()) { out.push(frame(spec, '<div class="divider">' + esc(pg.divider) + "</div>")); sum.push("分区页「" + pg.divider.trim() + "」"); continue; }
    const kept = ((pg && pg.groups) || []).filter((g) => g && group(g)).slice(0, 2);
    const gs = kept.map(group);
    if (gs.length) {
      out.push(frame(spec, (pg.subtitle ? '<div class="sub">' + esc(pg.subtitle) + "</div>" : "") + '<div class="refs n' + gs.length + '">' + gs.join("") + "</div>"));
      sum.push((pg.subtitle ? "〔" + pg.subtitle + "〕" : "") + kept.map((g) => (g.title || "（无标题）") + " " + labels(g.items || []).length + " 张：" + labels(g.items || []).join(" / ")).join(" ｜ "));
    }
  }
  const e = spec.end || {};
  out.push(frame(spec, '<div class="end">' + (img(e.qr, "qr") || "") + "</div>", "is-end"));
  sum.push("结尾 二维码" + (isPic(e.qr) ? "" : "（缺）"));
  return out;
}

function css(accent) {
  const a = hexOk(accent) ? accent : "#a88a5a";
  return `
@page { size: 1920px 1080px; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; color: #333;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 1920px; height: 1080px; position: relative; overflow: hidden; page-break-after: always; break-after: page;
  display: flex; flex-direction: column; padding: 34px 96px 28px; background: #fff; }
.page:last-child { page-break-after: auto; break-after: auto; }
header { display: flex; align-items: center; height: 120px; }
header .logo { width: 330px; }
header .logo img { max-height: 104px; max-width: 320px; }
header .wordmark { font-size: 44px; color: ${a}; letter-spacing: 2px; }
header nav { flex: 1; display: flex; justify-content: space-around; font-size: 34px; color: #d6d6d6; letter-spacing: 1px; }
main { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 18px 0 10px; }
footer { border-top: 2px solid ${a}55; display: flex; align-items: center; justify-content: space-between; padding: 14px 110px 0; height: 90px; color: ${a}; }
footer i { font-size: 24px; font-style: italic; }
footer .mid { text-align: center; }
footer .mid b { display: block; font-size: 34px; letter-spacing: 1px; }
footer .mid small { font-size: 14px; letter-spacing: 3px; }
.cover { flex: 1; display: flex; flex-direction: column; align-items: center; text-align: center; padding-top: 50px; }
.cover h1 { font-size: 46px; font-weight: 500; letter-spacing: 6px; margin: 0 0 34px; }
.cover p { font-size: 22px; margin: 6px 0; color: #444; letter-spacing: 1px; }
.cover .meta { margin-top: auto; margin-bottom: 40px; font-size: 32px; color: #9a9a9a; line-height: 1.6; }
.info { flex: 1; display: flex; gap: 60px; }
.info .facts { flex: 1; padding: 20px 0 0 40px; }
.info h2 { font-size: 34px; font-weight: 500; letter-spacing: 8px; margin: 0 0 40px; position: relative; }
.info h2 em { font-family: "Snell Roundhand", "Brush Script MT", cursive; font-style: italic; font-weight: 400; color: #c9c9b8; font-size: 64px; margin-left: -20px; }
.info dl { margin: 0 0 0 40px; font-size: 32px; line-height: 2.05; }
.info dl div { display: flex; } .info dt { color: #333; } .info dd { margin: 0; }
.info .collage { flex: 1.1; position: relative; }
.info .poem { position: absolute; left: 0; top: 30px; width: 340px; font-size: 19px; color: #444; line-height: 1.55; }
.info .poem p { margin: 0 0 16px; }
.info .block { position: absolute; right: 60px; top: 90px; width: 400px; height: 560px; background: #74866a; z-index: 0; }
.info .p1 { position: absolute; right: 120px; top: 20px; width: 380px; height: 530px; z-index: 2; border: 6px solid #fff; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
.info .p2 { position: absolute; left: 80px; top: 280px; width: 340px; height: 360px; z-index: 3; border: 6px solid #fff; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
.info .p1 img, .info .p2 img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ptitle { font-size: 34px; font-weight: 500; margin: 0 0 24px 20px; letter-spacing: 2px; }
.palette { flex: 1; display: flex; flex-direction: column; gap: 30px; min-height: 0; }
.palette .dots { display: flex; gap: 26px; padding-left: 20px; }
.palette .dot { text-align: center; } .palette .dot span { display: block; width: 110px; height: 110px; border-radius: 50%; }
.palette .dot small { display: block; font-size: 16px; color: #888; margin-top: 8px; }
.row { flex: 1; display: flex; gap: 14px; min-height: 0; }
figure { flex: 1 1 0; margin: 0; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
figure img { width: 100%; flex: 1; min-height: 0; object-fit: cover; display: block; }
figure .pic { flex: 1; min-height: 0; overflow: hidden; display: flex; }
figure .pic img { width: 100%; height: 100%; }
figcaption { text-align: center; font-size: 22px; color: #333; padding-top: 14px; height: 50px; }
.layout { flex: 1; display: flex; flex-direction: column; align-items: center; min-height: 0; }
.layout img { flex: 1; min-height: 0; max-width: 100%; object-fit: contain; }
.layout p { font-size: 22px; color: #555; }
.refs { flex: 1; display: flex; gap: 40px; min-height: 0; }
.group { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.refs.n1 .group { padding: 0 20px; }
.group h3 { font-size: 34px; font-weight: 500; margin: 0 0 30px; letter-spacing: 2px; }
.group .row { max-height: 700px; }
.end { flex: 1; display: flex; align-items: center; justify-content: center; }
.divider { flex: 1; display: flex; align-items: center; justify-content: center; font-size: 30px; letter-spacing: 6px; color: #555; }
main { position: relative; }
.sub { position: absolute; right: 20px; top: 26px; font-size: 24px; letter-spacing: 4px; color: #777; }
.end .qr { width: 220px; height: 220px; object-fit: contain; }
`;
}

// Every picture the spec names, that this computer cannot read (a typo, a download that did not land, a wrong drive).
function missing(spec) {
  const want = [];
  const b = spec.brand || {}, inf = spec.info || {}, pa = spec.palette || {}, lay = spec.layout || {}, e = spec.end || {};
  want.push(b.logo, e.qr, lay.photo, ...(inf.photos || []), ...(pa.photos || []));
  for (const pg of Array.isArray(spec.pages) ? spec.pages : []) for (const g of (pg && pg.groups) || []) for (const x of (g && g.items) || []) want.push(x && x.image);
  return [...new Set(want.filter((p) => typeof p === "string" && p.trim() && !isPic(p)))];
}

function main() {
  const [specPath, outPath] = process.argv.slice(2);
  if (!specPath || !outPath) { console.error("usage: node make-pdf.js <spec.json> <out.pdf>"); process.exit(2); }
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  for (const m of missing(spec)) console.log("IMG_MISSING " + m);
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

if (require.main === module) main();
module.exports = { pages, browser, missing };
