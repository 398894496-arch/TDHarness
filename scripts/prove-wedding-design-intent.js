#!/usr/bin/env node
// Proof for the wedding industry's 设计意向 (desk/pack/common/skills/wedding-design-intent): the skill delivers a PDF laid
// out as the company's own 设计意向案例 (the user, 2026-12-02: 「我希望一定是PDF形式给到我」), through make-pdf.js: pages
// follow the content (cover, 新人资讯, 设计主题, each 配色方案, each area, closing), a picture that is not there is left
// out, text is text, and nothing of one company is in the script (header, footer and logo come in the spec).
// Prints WEDDING_INTENT_PROVE_OK=1.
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
const pics = [1, 2, 3].map((i) => { const p = path.join(tmp, "p" + i + ".png"); fs.writeFileSync(p, png); return p; });
const spec = {
  brand: { header: "studio header", footer: "studio footer" },
  date: "2026 / 12 / 20", couple: "新郎<script>x</script> & 新娘", venue: "草坪",
  info: [["新郎", "甲"], ["新娘", "乙"]],
  theme: { keywords: ["相识"], title: "t", text: "x" },
  palettes: [{ name: "A", colors: [{ hex: "#F4F1EA", label: "白" }, { hex: "nothex", label: "bad" }] }],
  sections: [{ title: "设计方向", en: "Direction", images: [pics[0], path.join(tmp, "missing.jpg"), pics[1]], captions: ["a", "b", "c"] },
             { title: "互动签到", images: [pics[2]] }],
};
fs.writeFileSync(path.join(tmp, "spec.json"), JSON.stringify(spec));
const out = execFileSync(process.execPath, [path.join(DIR, "make-pdf.js"), path.join(tmp, "spec.json"), path.join(tmp, "o.pdf")],
  { env: Object.assign({}, process.env, { TDH_PDF_HTML_ONLY: "1" }), encoding: "utf8" });
const m = /HTML_OK=(.+) pages=(\d+)/.exec(out);
assert.ok(m, out);
assert.strictEqual(Number(m[2]), 7, "cover, info, theme, palette A, two areas, closing");
const html = fs.readFileSync(m[1], "utf8");
assert.ok(html.includes("@page { size: 1920px 1080px"), "landscape 16:9 pages");
assert.ok(!html.includes("<script>x</script>") && html.includes("&lt;script&gt;x&lt;/script&gt;"), "text stays text");
assert.strictEqual((html.match(/<figure>/g) || []).length, 3, "the missing picture is left out, not invented");
assert.ok(!html.includes("nothex"), "only real colour codes");
assert.ok(html.includes("studio header") && html.includes("studio footer"), "the company's own header and footer, from the spec");
const js = fs.readFileSync(path.join(DIR, "make-pdf.js"), "utf8");
assert.ok(!/bigday|一通达|壹通达/i.test(js), "no company in the script");
const skill = fs.readFileSync(path.join(DIR, "SKILL.md"), "utf8");
assert.ok(/一定是 PDF/.test(skill) && skill.includes("make-pdf.js") && skill.includes("设计意向案例"), "the skill delivers the PDF in the company's own layout");
fs.rmSync(tmp, { recursive: true, force: true });
console.log("WEDDING_INTENT_PROVE_OK=1");
