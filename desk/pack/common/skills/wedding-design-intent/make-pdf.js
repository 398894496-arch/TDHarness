#!/usr/bin/env node
// wedding-design-intent: the 设计意向 as a PDF (the user, 2026-12-02: 「意向模版文件 我已经给你发过了，我希望一定是PDF形式给到
// 我」). Laid out as the company's own 设计意向案例 are: landscape 1920×1080 pages — cover, 新人资讯, 设计主题, 配色方案, one
// page per area (设计方向 / 互动签到 / 甜品区 / 就餐区 / 氛围 …) with its reference pictures and a line on each, and a
// closing page. The company's own words (header, footer, logo) come in the spec, from its knowledge base; nothing of
// one company is in here. Printed by Chrome or Edge without a window. No dependencies.
//
//   node make-pdf.js <spec.json> <out.pdf>
//
// spec.json (pictures are files on this computer; a picture that is not there is left out, not invented):
// {
//   "brand":   { "header": "wedding events party exhibition pastry", "footer": "est 2014 example.com", "logo": "D:/…/logo.png" },
//   "title":   "设计意向", "date": "2024 / 11 / 08", "couple": "新郎 & 新娘", "event": "Wedding Reception", "venue": "场地",
//   "info":    [["新郎", "…"], ["新娘", "…"], ["婚礼日期", "…"], ["婚礼地点", "…"], ["宾客人数", "…"], ["整体风格", "…"]],
//   "theme":   { "keywords": ["工作相识", "La La Land"], "title": "一句主题", "text": "两三句说明" },
//   "palettes":[{ "name": "A", "colors": [{ "hex": "#F4F1EA", "label": "PANTONE 11-0602 Snow White" }] }],
//   "sections":[{ "title": "设计方向", "en": "Direction", "subtitle": "大型拱门架构", "images": ["…/1.jpg"],
//                 "captions": ["一句"], "note": "这一组的取舍", "sources": ["小红书 @作者 链接"] }]
// }
// Prints PDF_OK=<out> pages=<n>.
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
  const logo = isPic(b.logo) ? '<img class="logo" src="' + fileUrl(b.logo) + '">' : "";
  return '<section class="page ' + (cls || "") + '"><header>' + logo + "<span>" + esc(b.header || "") + "</span></header>" +
    '<main>' + inner + "</main><footer>" + esc(b.footer || "") + "</footer></section>";
}

function pages(spec) {
  const out = [];
  out.push(frame(spec, '<div class="cover"><h1>' + esc(spec.title || "设计意向") + '</h1><div class="date">' + esc(spec.date || "") +
    '</div><div class="couple">' + esc(spec.couple || "") + '</div><div class="venue">' + esc(spec.event || "Wedding Reception") +
    (spec.venue ? " @" + esc(spec.venue) : "") + "</div></div>", "is-cover"));
  if (Array.isArray(spec.info) && spec.info.length) {
    out.push(frame(spec, '<div class="head"><b>WEDDING</b><h2>新人资讯</h2><i>basic information</i></div><table class="info">' +
      spec.info.filter((r) => Array.isArray(r) && r.length >= 2).map((r) => "<tr><th>" + esc(r[0]) + "</th><td>" + esc(r[1]) + "</td></tr>").join("") + "</table>"));
  }
  const th = spec.theme || {};
  if ((th.keywords && th.keywords.length) || th.title || th.text) {
    out.push(frame(spec, '<div class="head"><h2>设计主题</h2><i>Theme</i></div><div class="theme"><div class="kw">' +
      (th.keywords || []).map((k) => "<span>「" + esc(k) + "」</span>").join("") + '</div><div class="tt">' + esc(th.title || "") +
      '</div><p>' + esc(th.text || "") + "</p></div>"));
  }
  for (const p of Array.isArray(spec.palettes) ? spec.palettes : []) {
    const cs = (p.colors || []).filter((c) => hexOk(c.hex)).slice(0, 8);
    if (!cs.length) continue;
    out.push(frame(spec, '<div class="head"><h2>配色方案 ' + esc(p.name || "") + '</h2><i>Color</i></div><div class="sw">' +
      cs.map((c) => '<div class="chip"><div class="c" style="background:' + c.hex + '"></div><b>' + esc(c.label || "") + "</b><small>" + esc(c.hex.toUpperCase()) + "</small></div>").join("") + "</div>"));
  }
  for (const s of Array.isArray(spec.sections) ? spec.sections : []) {
    const imgs = (s.images || []).map((p, i) => ({ p, cap: (s.captions || [])[i] || "" })).filter((x) => isPic(x.p)).slice(0, 6);
    const grid = imgs.length ? '<div class="grid n' + imgs.length + '">' + imgs.map((x) => '<figure><img src="' + fileUrl(x.p) + '">' +
      (x.cap ? "<figcaption>" + esc(x.cap) + "</figcaption>" : "") + "</figure>").join("") + "</div>" : '<div class="empty">（这一组还没有图）</div>';
    out.push(frame(spec, '<div class="head"><h2>' + esc(s.title || "") + '</h2><i>' + esc(s.en || "Inspiration") + "</i>" +
      (s.subtitle ? '<em>' + esc(s.subtitle) + "</em>" : "") + "</div>" + grid +
      (s.note ? '<p class="note">' + esc(s.note) + "</p>" : "") +
      ((s.sources || []).length ? '<p class="src">参考来源：' + (s.sources || []).map(esc).join("；") + "</p>" : "")));
  }
  out.push(frame(spec, '<div class="cover"><h1 class="thanks">Thanks</h1><div class="venue">For your Watching</div></div>', "is-cover"));
  return out;
}

const CSS = `
@page { size: 1920px 1080px; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; color: #2b2b2b;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 1920px; height: 1080px; position: relative; overflow: hidden; page-break-after: always; break-after: page;
  display: flex; flex-direction: column; padding: 56px 96px 48px; background: #fbfaf7; }
.page:last-child { page-break-after: auto; break-after: auto; }
header { display: flex; align-items: center; gap: 18px; height: 40px; font-size: 18px; letter-spacing: 6px; color: #8a8378; text-transform: lowercase; }
header .logo { height: 40px; }
footer { height: 30px; font-size: 16px; letter-spacing: 3px; color: #a49d92; }
main { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 18px 0; }
.cover { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.cover h1 { font-size: 132px; font-weight: 300; letter-spacing: 28px; margin: 0 0 36px; color: #3a362f; }
.cover .thanks { letter-spacing: 12px; }
.cover .date { font-size: 34px; letter-spacing: 10px; color: #8a8378; }
.cover .couple { font-size: 46px; margin: 34px 0 14px; letter-spacing: 4px; }
.cover .venue { font-size: 30px; color: #6f6a61; letter-spacing: 3px; }
.head { display: flex; align-items: baseline; gap: 22px; margin-bottom: 26px; }
.head b { font-size: 30px; letter-spacing: 8px; color: #8a8378; font-weight: 400; }
.head h2 { font-size: 56px; margin: 0; font-weight: 500; letter-spacing: 6px; }
.head i { font-size: 30px; color: #a49d92; font-style: italic; }
.head em { font-style: normal; font-size: 32px; color: #5e584f; margin-left: 12px; padding-left: 22px; border-left: 2px solid #d8d2c6; }
.info { margin: 40px auto 0; font-size: 36px; border-collapse: collapse; min-width: 1000px; }
.info th { text-align: right; color: #8a8378; font-weight: 400; padding: 18px 40px 18px 0; white-space: nowrap; }
.info td { padding: 18px 0; border-bottom: 1px solid #e4ded3; }
.theme { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.theme .kw span { display: inline-block; font-size: 52px; margin: 0 18px 26px; color: #4a453d; }
.theme .tt { font-size: 40px; font-style: italic; color: #7b7469; margin: 20px 0; }
.theme p { font-size: 30px; line-height: 1.8; max-width: 1300px; color: #5e584f; }
.sw { flex: 1; display: flex; gap: 36px; align-items: center; justify-content: center; }
.chip { width: 210px; text-align: center; }
.chip .c { height: 420px; border-radius: 6px; box-shadow: 0 6px 24px rgba(0,0,0,.08); margin-bottom: 18px; }
.chip b { display: block; font-size: 20px; font-weight: 500; }
.chip small { font-size: 18px; color: #8a8378; }
.grid { flex: 1; display: grid; gap: 22px; min-height: 0; }
.grid.n1 { grid-template-columns: 1fr; } .grid.n2 { grid-template-columns: 1fr 1fr; } .grid.n3 { grid-template-columns: 1fr 1fr 1fr; }
.grid.n4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; } .grid.n5, .grid.n6 { grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 1fr 1fr; }
figure { margin: 0; position: relative; overflow: hidden; border-radius: 4px; background: #eee9df; min-height: 0; }
figure img { width: 100%; height: 100%; object-fit: cover; display: block; }
figcaption { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 18px; font-size: 22px; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.55)); }
.note { font-size: 24px; color: #5e584f; margin: 18px 0 0; }
.src { font-size: 16px; color: #a49d92; margin: 8px 0 0; }
.empty { flex: 1; display: flex; align-items: center; justify-content: center; font-size: 30px; color: #b8b1a5; }
`;

function main() {
  const [specPath, outPath] = process.argv.slice(2);
  if (!specPath || !outPath) { console.error("usage: node make-pdf.js <spec.json> <out.pdf>"); process.exit(2); }
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const ps = pages(spec);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "tdh-intent-"));
  const html = path.join(work, "intent.html");
  fs.writeFileSync(html, '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>' + CSS + "</style></head><body>" + ps.join("\n") + "</body></html>");
  if (process.env.TDH_PDF_HTML_ONLY === "1") { console.log("HTML_OK=" + html + " pages=" + ps.length); return; }
  const b = browser();
  if (!b) { console.error("PDF_FAIL no Chrome or Edge on this computer"); process.exit(3); }
  const out = path.resolve(outPath);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync(b, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--allow-file-access-from-files",
    "--user-data-dir=" + path.join(work, "profile"), "--no-pdf-header-footer", "--print-to-pdf-no-header", "--virtual-time-budget=15000",
    "--print-to-pdf=" + out, fileUrl(html)], { stdio: "ignore", timeout: 180000, windowsHide: true });
  if (!fs.existsSync(out) || fs.statSync(out).size < 1000) { console.error("PDF_FAIL nothing printed"); process.exit(4); }
  try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  console.log("PDF_OK=" + out + " pages=" + ps.length);
}

if (require.main === module) main();
module.exports = { pages, browser };
