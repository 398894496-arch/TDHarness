#!/usr/bin/env node
// Proof for the wedding industry's 设计意向 (desk/pack/common/skills/wedding-design-intent). The user (2026-12-02):
// 「到底什么是设计意向！你给他做skill说清楚没有！」— a first try came out as a text-heavy concept deck with generated
// pictures, seating and backup plans. The skill now says what a 设计意向 is (a visual direction for the couple: a theme,
// a palette, and per area of the venue real photographs with one short ·label each) and what it is not; make-pdf.js
// lays it out as the company's own cases: logo and header words, cover, 新人资讯, 配色方案, 场地布局, reference pages of
// one or two titled groups, an end page. A picture that is not there is left out; text is text; nothing of one company is
// in the script (it all comes in the spec). Prints WEDDING_INTENT_PROVE_OK=1.
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "desk", "pack", "common", "skills", "wedding-design-intent");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wedding-intent-"));
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6300010000050001" + "0d0a2db40000000049454e44ae426082", "hex");
const pic = (n) => { const p = path.join(tmp, n + ".png"); fs.writeFileSync(p, png); return p; };
const P = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => pic("p" + i));
const spec = {
  brand: { logo: pic("logo"), nav: ["wedding", "events"], footerLeft: "est 2000", footerCenter: "STUDIO", footerSub: "城市", footerRight: "studio.example", accent: "#a08050" },
  cover: { title: "在这一页相遇", lines: ["一句", "两句"], date: "2026 / 12 / 20", couple: "新郎<script>x</script> & 新娘", venue: "Wedding Reception @草坪" },
  info: { rows: [["新郎", "甲"], ["新娘", "乙"], ["婚礼方向", "森系 白绿"]], lines: ["短句"], photos: [P[0], path.join(tmp, "missing.jpg"), P[1]] },
  palette: { colors: [{ hex: "#2f3b26" }, { hex: "bad" }], photos: [P[2]] },
  layout: { photo: path.join(tmp, "no-site.jpg") },
  pages: [
    { groups: [{ title: "指引参考", items: [{ image: P[3], label: "指示标识" }, { image: P[4], label: "·原木迎宾牌" }] }, { title: "签到参考", items: [{ image: P[5], label: "签到唱片" }] }] },
    { groups: [{ title: "仪式参考", items: P.concat(P).map((p, i) => ({ image: p, label: "元素" + i })) }] },
    { groups: [{ title: "空的", items: [{ image: path.join(tmp, "missing2.jpg"), label: "x" }] }] },
    { divider: "· 主仪式区设计元素" },
    { subtitle: "大型拱门架构", groups: [{ title: "设计方向", items: [{ image: P[6], label: "白色拱门", focus: "30% 40%", zoom: 1.6 }, { image: P[7], label: "花艺", focus: "999% x", zoom: 9 }] }] },
  ],
  end: { qr: pic("qr") },
};
fs.writeFileSync(path.join(tmp, "spec.json"), JSON.stringify(spec));
const out = execFileSync(process.execPath, [path.join(DIR, "make-pdf.js"), path.join(tmp, "spec.json"), path.join(tmp, "o.pdf")],
  { env: Object.assign({}, process.env, { TDH_PDF_HTML_ONLY: "1" }), encoding: "utf8" });
const m = /HTML_OK=(.+) pages=(\d+)/.exec(out);
assert.ok(m, out);
assert.strictEqual(Number(m[2]), 8, "cover, 新人资讯, 配色方案, two reference pages, a section page, a direction page, end; no site photo, no empty page");
const html = fs.readFileSync(m[1], "utf8");
assert.ok(html.includes("@page { size: 1920px 1080px"), "landscape 16:9 pages");
assert.ok(!html.includes("<script>x</script>") && html.includes("&lt;script&gt;x&lt;/script&gt;"), "text stays text");
assert.ok(html.includes("<figcaption>·指示标识</figcaption>") && html.includes("<figcaption>·原木迎宾牌</figcaption>"), "one ·label under each picture, never two dots");
assert.strictEqual((html.match(/<h3>/g) || []).length, 4, "group titles: 指引参考, 签到参考, 仪式参考, 设计方向");
assert.ok(html.includes('<div class="divider">· 主仪式区设计元素</div>') && html.includes('<div class="sub">大型拱门架构</div>'), "a section page; a direction named top right");
assert.ok(html.includes("object-position:30% 40%;transform-origin:30% 40%;transform:scale(1.60)"), "the element framed: focus and zoom");
assert.ok(html.includes("object-position:50% 50%;transform-origin:50% 50%;transform:scale(3.00)"), "a bad focus falls back to the middle, zoom at most 3");
const ceremony = html.slice(html.indexOf("<h3>仪式参考</h3>"));
assert.strictEqual((ceremony.slice(0, ceremony.indexOf("</section>")).match(/<figure>/g) || []).length, 6, "at most six pictures in a group");
assert.ok(!html.includes("missing") && !html.includes("no-site") && !html.includes(">bad<"), "what is not there is left out, not invented");
for (const s of ["studio.example", "est 2000", "STUDIO", "<span>wedding</span>"]) assert.ok(html.includes(s), "the company's own words, from the spec: " + s);
const js = fs.readFileSync(path.join(DIR, "make-pdf.js"), "utf8");
assert.ok(!/bigday|big day|一通达|壹通达|廣州|珠海/i.test(js), "no company in the script");
const skill = fs.readFileSync(path.join(DIR, "SKILL.md"), "utf8");
for (const s of ["设计意向是什么", "视觉方向确认书", "只用真实照片", "不用 AI 生成", "元素短标签", "按区域组织", "不放座位图", "方向", "截取有价值的部分", "只截取、不改图", "一定是 PDF", "make-pdf.js", "审美档案", "不要把案例 PDF 渲染成图片"]) {
  assert.ok(skill.includes(s), "the skill says: " + s);
}
// wedding-intent-check-v1: it says itself what is missing and what is on each page, so nobody reads the PDF back.
for (const p of ["missing.jpg", "no-site.jpg", "missing2.jpg"]) assert.ok(out.includes("IMG_MISSING " + path.join(tmp, p)), "a picture it cannot read is named: " + p);
const mk = require(path.join(DIR, "make-pdf.js"));
const summary = mk.pages(spec).summary;
assert.strictEqual(summary.length, 8, "one line per page");
assert.ok(/^封面「/.test(summary[0]) && /^新人资讯 3 行 照片 2$/.test(summary[1]) && /^结尾 二维码/.test(summary[7]), summary.join(" | "));
assert.ok(summary.some((t) => /指引参考 \d+ 张：.*指示标识/.test(t)), "a reference page lists its pictures by label");
assert.ok(summary.some((t) => t === "分区页「· 主仪式区设计元素」") && summary.some((t) => /^〔大型拱门架构〕/.test(t)), "section and direction pages named");
for (const s of ["IMG_MISSING", "PAGE", "PROOF=", "不要自己写脚本去读 PDF"]) assert.ok(skill.includes(s), "the skill says how to check: " + s);
assert.ok(js.includes('"--screenshot=" + proof') && js.includes('"-校样.png"'), "a proof picture of all pages");
fs.rmSync(tmp, { recursive: true, force: true });
console.log("WEDDING_INTENT_PROVE_OK=1");
