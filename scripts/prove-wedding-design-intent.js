#!/usr/bin/env node
// Proof for the wedding industry's 设计意向 (desk/pack/common/skills/wedding-design-intent). The user (2026-12-02):
// 「到底什么是设计意向！你给他做skill说清楚没有！」— a first try came out as a text-heavy concept deck with generated
// pictures, seating and backup plans. The skill now says what a 设计意向 is (a visual direction for the couple: a theme,
// a palette, and per area of the venue real photographs with one short ·label each) and what it is not; make-pdf.js
// lays it out as the company's own cases: logo and header words, cover, 新人资讯, 配色方案, 场地布局, reference pages of
// one or two titled groups, an end page. A picture that is not there is left out; text is text; nothing of one company is
// in the script (it all comes in the spec).
// wedding-intent-look-v2 (the next one was given 5/10: 「版式没有设计感，选图和标签也不行」): handwritten English over
// the titles (font in the skill, embedded), gradient bands, 设计主题 / 配色 A·B·C / Keyword 风格方向 / 材质 pages, rows of
// 4–5 smaller pictures at their own proportions; the same picture twice stops it (IMG_DUP, exit 5), a picture under
// 1000 px on its short side is named (IMG_SMALL); an older spec still prints; the skill writes down the rules (story →
// keywords → theme, 待定 instead of borrowed facts, 元素 + 做法 labels, 3–5 ceremony structures of 4, the picking rules).
// wedding-intent-order-v3 (the user: 「第一页是设计意向 下面是客户信息 第二页客户简介及婚礼风格方向 … 最后一页是谢谢观看」):
// the cover is 设计意向 + the couple's details, 新人资讯 names the 婚礼方向, a 主题延伸 page after 设计主题, pages to pick
// from number their pictures across the whole document, the last page is 谢谢观看; the skill lists the eight parts in order.
// Prints WEDDING_INTENT_PROVE_OK=1.
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "desk", "pack", "common", "skills", "wedding-design-intent");
const MAKE = path.join(DIR, "make-pdf.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wedding-intent-"));

// Real PNGs of a given size and colour (every picture different bytes, as real photographs are).
function crc32(buf) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function pngBytes(w, h, seed) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rowLen = 1 + w * 3, raw = Buffer.alloc(rowLen * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * rowLen + 1 + x * 3; raw[o] = seed * 37; raw[o + 1] = seed * 91; raw[o + 2] = seed * 53; }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
let seed = 1;
const pic = (n, w, h) => { const p = path.join(tmp, n + ".png"); fs.writeFileSync(p, pngBytes(w || 1200, h || 1000, seed++)); return p; };
const P = Array.from({ length: 40 }, (_, i) => pic("p" + i, i % 3 ? 1000 : 1500, i % 3 ? 1300 : 1000));
const SMALL = pic("small", 600, 450);
const run = (spec, name) => {
  const f = path.join(tmp, (name || "spec") + ".json");
  fs.writeFileSync(f, JSON.stringify(spec));
  return spawnSync(process.execPath, [MAKE, f, path.join(tmp, "o.pdf")], { env: Object.assign({}, process.env, { TDH_PDF_HTML_ONLY: "1" }), encoding: "utf8" });
};

const brand = { logo: pic("logo", 300, 100), nav: ["wedding", "events"], footerLeft: "est 2000", footerCenter: "STUDIO", footerSub: "城市", footerRight: "studio.example", accent: "#a08050" };
const spec = {
  brand,
  cover: { title: "在这一页相遇", en: "Two pages, one story", lines: ["一句", "两句"], date: "待定", couple: "新郎<script>x</script> & 新娘", venue: "Wedding Reception @草坪" },
  info: { rows: [["新郎", "甲"], ["新娘", "乙"], ["婚礼日期", ""], ["婚礼方向", "森系 白绿"]], lines: ["短句"], photos: [P[0], path.join(tmp, "missing.jpg")] },
  theme: { keywords: ["图书馆", "同一本书", { text: "双向奔赴", key: true }, "慢热", "旅行", "默契"], title: "在这一页相遇", en: "We met on the same page",
    sub: "（翻到同一页）", lines: ["第一行", "第二行"], photo: P[1],
    parts: [{ zone: "游玩区", word: "我 0", line: "我认识你的那件事" }, { zone: "仪式区", word: "们 1+1" }, { zone: " ", word: "", line: "" }, "bad"] },
  palettes: [
    { name: "A", main: ["#ffffff", "#a9bdd3", "#3f5f93"], accent: ["#5f8a3a", "#111111"], photos: [P[2], P[3], P[4]] },
    { main: ["#f3efe9", "#b3a2d3", "#7d66ad"], accent: ["#5f6db0", "#a7a9ac", "#7f9e5c", "#222222"], photos: [P[5], P[6], P[7], P[8]] },
  ],
  layout: { photo: path.join(tmp, "no-site.jpg") },
  pages: [
    { keyword: "自然 / 灵动 / 留白", colors: ["#f4f1ea", "#d9d4c7", "#b9c6a3", "#6f8f4e"], items: [P[9], P[10], P[11], P[12], P[13]] },
    { material: "Curtain", title: "帷幔", items: [P[14], P[15], P[16]] },
    { pick: true, groups: [{ title: "指引参考", items: [{ image: P[17], label: "指示标识" }, { image: P[18], label: "·原木迎宾牌" }] }, { title: "签到参考", items: [{ image: P[19], label: "签到唱片" }] }] },
    { groups: [{ title: "仪式参考", items: P.slice(20, 28).map((p, i) => ({ image: p, label: "元素" + i })) }] },
    { groups: [{ title: "空的", items: [{ image: path.join(tmp, "missing2.jpg"), label: "x" }] }] },
    { divider: "· 主仪式区设计元素" },
    { subtitle: "大型拱门架构", groups: [{ title: "设计方向", items: [{ image: P[28], label: "白色拱门&花艺", focus: "30% 40%", zoom: 1.6 }, { image: P[29], label: "花艺", focus: "999% x", zoom: 9 }, { image: P[30], label: "木质造型&缠绕式花艺结合" }, { image: SMALL, label: "镜面通道" }] }] },
    { pick: true, groups: [{ title: "婚礼氛围", script: "After Party", items: [{ image: P[31], label: "现场乐队" }, { image: P[32], label: "冷焰火" }] }] },
    { groups: [{ title: "花艺", items: [{ image: P[38], label: "绣球&蒲苇 垂坠式" }, { image: P[39], label: "葱花&绣球 地面花境" }] }] },
  ],
  end: { qr: pic("qr", 400, 400) },
};

const r = run(spec);
assert.strictEqual(r.status, 0, r.stderr + r.stdout);
const out = r.stdout;
const m = /HTML_OK=(.+) pages=(\d+)/.exec(out);
assert.ok(m, out);
assert.strictEqual(Number(m[2]), 15, "cover, 新人资讯, 设计主题, 主题延伸, 配色 A, 配色 B, Keyword, 材质, two reference pages, a section page, a direction page, After Party, 花艺, 谢谢观看; no site photo, no empty page");
const html = fs.readFileSync(m[1], "utf8");
assert.ok(html.includes("@page { size: 1920px 1080px"), "landscape 16:9 pages");
assert.ok(!html.includes("<script>x</script>") && html.includes("&lt;script&gt;x&lt;/script&gt;"), "text stays text");
assert.ok(/<figcaption[^>]*>·指示标识<\/figcaption>/.test(html) && /<figcaption[^>]*>·原木迎宾牌<\/figcaption>/.test(html), "one ·label under each picture, never two dots");
assert.ok(html.includes('<div class="divider">· 主仪式区设计元素</div>') && html.includes('<div class="sub">大型拱门架构</div>'), "a section page; a direction named top right");
assert.ok(html.includes("object-position:30% 40%;transform-origin:30% 40%;transform:scale(1.60)"), "the element framed: focus and zoom");
assert.ok(html.includes("object-position:50% 50%;transform-origin:50% 50%;transform:scale(3.00)"), "a bad focus falls back to the middle, zoom at most 3");
const sections = html.split("<section ").slice(1);
const ceremony = sections.find((s) => s.includes(">仪式</span>"));
assert.ok(ceremony, "the 仪式 page");
assert.strictEqual((ceremony.match(/<figure class="ph/g) || []).length, 6, "at most six pictures in a group");
assert.ok(!html.includes("missing") && !html.includes("no-site") && !html.includes(">bad<"), "what is not there is left out, not invented");
for (const s of ["studio.example", "est 2000", "STUDIO", "<span>wedding</span>"]) assert.ok(html.includes(s), "the company's own words, from the spec: " + s);

// wedding-intent-look-v2: the design language.
assert.ok(/@font-face \{ font-family: "IntentScript"; src: url\(data:font\/ttf;base64,[A-Za-z0-9+/]{1000,}/.test(html), "the handwritten font travels inside the page (same on Windows and Mac)");
assert.ok(fs.statSync(path.join(DIR, "fonts", "GreatVibes-Regular.ttf")).size > 100000 && /SIL Open Font License/.test(fs.readFileSync(path.join(DIR, "fonts", "GreatVibes-OFL.txt"), "utf8")), "an OFL font, with its licence");
const hd = (zh, sc) => new RegExp('<div class="hd"[^>]*><span class="zh"[^>]*>' + zh + '</span><span class="sc"[^>]*>' + sc + "</span></div>");
assert.ok(hd("设计方向", "Direction").test(html), "a direction page: 设计方向 Direction");
assert.ok(hd("指引", "Inspiration").test(html) && hd("签到", "Inspiration").test(html) && hd("仪式", "Inspiration").test(html), "an area page: <区名> Inspiration");
assert.ok(hd("婚礼氛围", "After Party").test(html), "a page may name its own handwritten word");
assert.ok(/\.hd \.sc \{[^}]*IntentScript/.test(html), "the English words are in the handwritten font");
const page = (cls) => sections.filter((s) => s.startsWith('class="page ' + cls));
const [info] = page("is-info"), [theme] = page("is-theme"), pals = page("is-palette"), [kw] = page("is-keyword"), [mat] = page("is-material");
assert.ok(info && /class="band"[^>]*linear-gradient/.test(info) && info.includes("<b>WEDDING</b><span>basic information</span>"), "新人资讯 on a gradient band, information handwritten");
assert.ok(info.includes("<dt>婚礼日期：</dt><dd>待定</dd>"), "an unknown value prints 待定");
assert.ok(theme && /class="band"[^>]*linear-gradient/.test(theme) && theme.includes("「关 键 词」") && theme.includes("「主 题」") && theme.includes('class="arrow"'), "设计主题: keywords → theme on a band");
assert.strictEqual((theme.match(/class="kw/g) || []).length, 6, "every keyword on the page");
assert.ok(theme.includes('<div class="kw key"') && theme.includes(">We met on the same page</div>") && theme.includes(">（翻到同一页）</div>"), "the key words marked; the English line; the explanation");
assert.strictEqual(pals.length, 2, "配色方案 A and B");
assert.ok(pals[0].includes("配色方案 A") && pals[1].includes("配色方案 B"), "named A / B (B named for it)");
for (const p of pals) {
  assert.ok(/class="band"[^>]*linear-gradient/.test(p) && p.includes('<div class="pantone">PANTONE</div>') && />Color<\/div>/.test(p), "PANTONE Color, on bands");
  assert.strictEqual((p.match(/<figure class="ph/g) || []).length, 3, "three pictures in the collage");
}
const tiers = (p) => [...p.matchAll(/<div class="tier( small)?">(.*?)<\/div>/g)].map((x) => (x[2].match(/<i /g) || []).length);
assert.deepStrictEqual(tiers(pals[0]), [3, 2], "two tiers of dots: 3 main, the accents");
assert.deepStrictEqual(tiers(pals[1]), [3, 4], "up to 4 accents");
assert.ok(kw && kw.includes('<span class="lat">Keyword</span> 自然 / 灵动 / 留白') && (kw.match(/class="bar"/g) || []).length === 4 && (kw.match(/<figure class="ph/g) || []).length === 5 && kw.includes('class="refl"'), "Keyword page: words, colour bars, 5 pictures with a reflection");
assert.ok(mat && mat.includes('<div class="mword"') && mat.includes(">Curtain</div>") && mat.includes('<div class="sub">帷幔</div>') && (mat.match(/<figure class="ph/g) || []).length === 3 && (mat.match(/class="refl"/g) || []).length === 3, "材质 page: a large word, 3 pictures with reflections");
// Rows: each picture as wide as its own proportions (a landscape picture wider than an upright one), not a fixed grid.
const widths = [...ceremony.matchAll(/<figure class="ph" style="left:\d+px;top:\d+px;width:(\d+)px;height:(\d+)px/g)].map((x) => [+x[1], +x[2]]);
assert.ok(widths.length === 6 && widths.every((w) => w[1] === widths[0][1]) && widths[1][0] > widths[0][0] * 1.5, "one height, widths from the pictures: " + JSON.stringify(widths));
assert.ok(widths[0][1] <= 425, "smaller pictures, white all round: " + widths[0][1]);

// wedding-intent-order-v3: the order, the cover, 主题延伸, the numbers to pick by, 谢谢观看.
assert.deepStrictEqual(sections.map((s) => (/^class="page (is-[a-z]+)?/.exec(s) || [])[1] || "ref"),
  ["is-cover", "is-info", "is-theme", "is-parts", "is-palette", "is-palette", "is-keyword", "is-material", "is-ref", "is-ref", "ref", "is-direction", "is-ref", "is-ref", "is-end"], "the user's order");
const [cover] = page("is-cover"), [parts] = page("is-parts"), [end] = page("is-end");
assert.ok(cover.includes('<div class="cover solo"><div class="kicker">设计意向</div><div class="meta"><div>待定   新郎&lt;script&gt;x&lt;/script&gt; &amp; 新娘</div><div>Wedding Reception @草坪</div></div></div>'), "the cover: 设计意向, the couple's details under it");
assert.ok(!cover.includes("<h1>") && !cover.includes("Two pages, one story") && !cover.includes("一句"), "the theme is on its own page, not the cover");
assert.ok(hd("主题延伸", "Theme").test(parts) && parts.includes('<span class="pn">Part one</span><span class="pz">游玩区：</span><b>我 0</b></div>') && parts.includes("—— 我认识你的那件事</p>"), "主题延伸: Part one 游玩区：我 0 —— …");
assert.ok(parts.includes('<span class="pn">Part two</span><span class="pz">仪式区：</span><b>们 1+1</b></div></div>') && !parts.includes("Part three"), "an empty part is left out");
assert.deepStrictEqual([...html.matchAll(/<b class="no"[^>]*>(\d+)<\/b>/g)].map((x) => x[1]), ["01", "02", "03", "04", "05"], "pages to pick from: numbered across the document");
assert.ok(!sections.filter((s) => !/>(指引|婚礼氛围)</.test(s)).some((s) => s.includes('class="no"')), "only pages marked pick");
assert.ok(hd("花艺", "Inspiration").test(html), "花艺 Inspiration");
assert.ok(end.includes('<div class="ty"') && end.includes(">Thanks for your watching</div>") && end.includes('<div class="ty-zh">谢谢观看</div>') && end.includes('class="qr"'), "the last page: 谢谢观看, the QR under it");

const js = fs.readFileSync(MAKE, "utf8");
assert.ok(!/bigday|big day|一通达|壹通达|廣州|珠海/i.test(js), "no company in the script");

// wedding-intent-check-v1: it says itself what is missing and what is on each page, so nobody reads the PDF back.
for (const p of ["missing.jpg", "no-site.jpg", "missing2.jpg"]) assert.ok(out.includes("IMG_MISSING " + path.join(tmp, p)), "a picture it cannot read is named: " + p);
const mk = require(MAKE);
const summary = mk.pages(spec).summary;
assert.strictEqual(summary.length, 15, "one line per page");
assert.ok(summary[0] === "封面「设计意向」 待定 / 新郎<script>x</script> & 新娘 / Wedding Reception @草坪" && summary[1] === "新人资讯 4 行 照片 1 婚礼方向：森系 白绿 待定：婚礼日期" && summary[14] === "结尾 谢谢观看 二维码", summary.join(" | "));
assert.ok(summary[2] === "设计主题「在这一页相遇」 关键词 6 照片 1" && summary[3] === "主题延伸 2 段：游玩区 / 仪式区" && summary[4] === "配色方案 A 主色 3 点缀 2 照片 3" && summary[5] === "配色方案 B 主色 3 点缀 4 照片 3（多给的 1 张没放）", summary.join(" | "));
assert.ok(summary.includes("可挑选 01–03 指引参考 2 张：指示标识 / 原木迎宾牌 ｜ 签到参考 1 张：签到唱片") && summary.includes("可挑选 04–05 婚礼氛围 2 张：现场乐队 / 冷焰火"), summary.join(" | "));
assert.ok(summary.includes("风格方向 Keyword 自然 / 灵动 / 留白 色条 4 照片 5") && summary.includes("材质 Curtain「帷幔」 照片 3"), summary.join(" | "));
assert.ok(summary.some((t) => /指引参考 \d+ 张：.*指示标识/.test(t)), "a reference page lists its pictures by label");
assert.ok(summary.some((t) => t === "分区页「· 主仪式区设计元素」") && summary.some((t) => /^〔大型拱门架构〕/.test(t)), "section and direction pages named");
assert.ok(js.includes('"--screenshot=" + proof') && js.includes('"-校样.png"'), "a proof picture of all pages");

// IMG_SMALL: a picture under 1000 px on its short side is named; the big ones are not.
assert.ok(out.includes("IMG_SMALL " + SMALL + "\n") && (out.match(/IMG_SMALL /g) || []).length === 1, "IMG_SMALL for the small one only:\n" + out);
// Sizes from the file's own header: PNG, JPEG (a quarter-turned one as shown), WebP (lossy, lossless, extended).
const D = mk.dimsOf;
assert.deepStrictEqual(D(fs.readFileSync(SMALL)), { w: 600, h: 450 }, "PNG");
const exif = (turn) => { const t = Buffer.from("4d4d002a00000008000101120003000000010000000000000000", "hex"); t.writeUInt16BE(turn, 18); return Buffer.concat([Buffer.from("Exif\0\0", "latin1"), t]); };
const seg = (marker, body) => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
const sof = Buffer.from([8, 0x03, 0x20, 0x04, 0xb0, 3]); // 8 bit, height 800, width 1200
const jpeg = (turn) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")), turn ? seg(0xe1, exif(turn)) : Buffer.alloc(0), seg(0xdb, Buffer.alloc(65)), seg(0xc0, sof), Buffer.from([0xff, 0xd9])]);
assert.deepStrictEqual(D(jpeg(0)), { w: 1200, h: 800 }, "JPEG");
assert.deepStrictEqual(D(jpeg(1)), { w: 1200, h: 800 }, "JPEG, upright");
assert.deepStrictEqual(D(jpeg(6)), { w: 800, h: 1200 }, "JPEG turned a quarter (EXIF 6): as shown");
const riff = (kind, body) => { const b = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP" + kind, "latin1"), Buffer.from([body.length & 255, 0, 0, 0]), body]); return b; };
const vp8 = Buffer.alloc(20); vp8.set([0x9d, 0x01, 0x2a], 3); vp8.writeUInt16LE(1600, 6); vp8.writeUInt16LE(900, 8);
assert.deepStrictEqual(D(riff("VP8 ", vp8)), { w: 1600, h: 900 }, "WebP lossy");
const vp8l = Buffer.alloc(10); vp8l[0] = 0x2f; vp8l.writeUInt32LE(((1080 - 1) << 14) | (1920 - 1), 1);
assert.deepStrictEqual(D(riff("VP8L", vp8l)), { w: 1920, h: 1080 }, "WebP lossless");
const vp8x = Buffer.alloc(10); vp8x.writeUIntLE(2999, 4, 3); vp8x.writeUIntLE(1999, 7, 3);
assert.deepStrictEqual(D(riff("VP8X", vp8x)), { w: 3000, h: 2000 }, "WebP extended");

// IMG_DUP: the same picture twice stops it, before anything is made — the same file, or the same bytes renamed.
const twice = JSON.parse(JSON.stringify(spec));
twice.pages[6].groups[0].items.push({ image: P[9], label: "又一张" });
const d1 = run(twice, "twice");
assert.strictEqual(d1.status, 5, "exit 5: " + d1.status + d1.stdout + d1.stderr);
assert.ok(d1.stderr.includes("IMG_DUP " + P[9] + "  用了 2 次：pages[0] 自然 / 灵动 / 留白 / pages[6] 设计方向") && /PDF_FAIL/.test(d1.stderr) && !d1.stdout.includes("HTML_OK"), d1.stderr);
const copy = path.join(tmp, "copy-of-p1.png");
fs.copyFileSync(P[1], copy);
const renamed = JSON.parse(JSON.stringify(spec));
renamed.info.photos = [P[0], copy];
const d2 = run(renamed, "renamed");
assert.strictEqual(d2.status, 5, d2.stdout + d2.stderr);
assert.ok(d2.stderr.includes("IMG_DUP ") && d2.stderr.includes("同一张图的另一个文件：" + P[1]) && d2.stderr.includes("新人资讯 / 设计主题"), d2.stderr);
assert.deepStrictEqual(mk.duplicates(spec), [], "no duplicates in the good spec");

// An older spec (one palette with named colours, no theme, no new pages) still prints — without the colour names.
const old = {
  brand, cover: { title: "旧的", lines: ["一句"], date: "2026 / 12 / 20", couple: "甲 & 乙", venue: "Wedding Reception @草坪" },
  info: { rows: [["新郎", "甲"], ["新娘", "乙"]], lines: ["短句"], photos: [P[33], P[34]] },
  palette: { colors: [{ hex: "#2f3b26", label: "深绿" }, { hex: "bad" }, { hex: "#f9f8f2", label: "象牙白" }], photos: [P[35]] },
  pages: [{ groups: [{ title: "指引参考", items: [{ image: P[36], label: "指示标识" }] }] }, { subtitle: "方向一", groups: [{ title: "主仪式参考", items: [{ image: P[37], label: "花艺" }] }] }],
  end: { qr: brand.logo },
};
const o = run(old, "old");
assert.strictEqual(o.status, 0, o.stderr);
const om = /HTML_OK=(.+) pages=(\d+)/.exec(o.stdout);
assert.strictEqual(Number(om[2]), 6, "an older spec: cover, 新人资讯, 配色, two reference pages, end");
const ohtml = fs.readFileSync(om[1], "utf8");
assert.ok(ohtml.includes("配色方案</span>") && !ohtml.includes("深绿") && !ohtml.includes("象牙白") && tiers(ohtml.split("<section ").find((s) => s.includes("is-palette"))).join() === "2,0", "its palette as dots, no colour names");
assert.ok(hd("设计方向", "Direction").test(ohtml) && hd("指引", "Inspiration").test(ohtml), "its pages in the new titles");
assert.ok(ohtml.includes('<div class="cover"><div class="kicker">设计意向</div><h1>旧的</h1><p>一句</p><div class="meta">') && ohtml.includes(">谢谢观看</div>"), "no theme page: its title stays on the cover; it ends with 谢谢观看");
const os1 = mk.pages(old).summary;
assert.ok(os1[0] === "封面「设计意向」 2026 / 12 / 20 / 甲 & 乙 / Wedding Reception @草坪 主题「旧的」" && os1[1] === "新人资讯 2 行 照片 2 没写婚礼方向", os1.join(" | "));

// The skill writes down what a 设计意向 is and the rules, beforehand (no 「交付后自评」 step: the user does not want one).
const skill = fs.readFileSync(path.join(DIR, "SKILL.md"), "utf8");
for (const s of ["设计意向是什么", "视觉方向确认书", "只用真实照片", "不用 AI 生成", "元素短标签", "按上面的顺序和区域组织", "不放座位图", "方向", "截取有价值的部分", "只截取、不改图", "一定是 PDF", "make-pdf.js", "审美档案", "不要把案例 PDF 渲染成图片"]) {
  assert.ok(skill.includes(s), "the skill says: " + s);
}
for (const s of ["IMG_MISSING", "PAGE", "PROOF=", "不要自己写脚本去读 PDF", "IMG_DUP", "IMG_SMALL"]) assert.ok(skill.includes(s), "the skill says how to check: " + s);
for (const s of [
  "6–10 个关键词", "没有故事就先问，不许编", "你们是怎么认识的", "一起做过的、最难忘的一件事", "共同的爱好，或者常挂在嘴边的一句话",
  "不知道的信息写「待定」", "禁止借往期案例里的数据", "11/8",
  "元素 + 做法", "木质造型&缠绕式花艺结合", "不写诗化词", "海天借景",
  "3–5 种", "4 张同一类的图", "大型拱门架构", "板正方框架构",
  "户外婚礼必须有「互动游戏」和「婚礼氛围 / After Party」两个区",
  "配色给 2–3 套", "风格方向页", "材质页",
  "颜色跟这套配色走", "户外区只放户外的图", "水印、logo", "商品品牌", "塑料感、卡通感", "要清晰",
  "设计方向 Direction", "Inspiration", "Pantone", "两层色点",
]) assert.ok(skill.toLowerCase().includes(s.toLowerCase()), "the skill says: " + s);
assert.ok(!/自评/.test(skill), "no 交付后自评 step");
// The eight parts, in the user's order.
const order = ["1. **封面**：「设计意向」，下面是客户信息", "2. **客户简介及婚礼风格方向**", "3. **婚礼故事 / 主题延伸**", "4. **颜色搭配**", "5. **元素**", "6. **活动延伸及挑选**", "7. **花艺**", "8. **谢谢观看**"];
const at = order.map((s) => skill.indexOf(s));
assert.ok(at.every((i, k) => i > 0 && (k === 0 || i > at[k - 1])), "the skill lists the parts in order: " + JSON.stringify(at));
for (const s of ["婚礼方向", '"pick": true', "parts", "新人报编号挑", "可挑选 01–05", "没写婚礼方向"]) assert.ok(skill.includes(s), "the skill says: " + s);
fs.rmSync(tmp, { recursive: true, force: true });
console.log("WEDDING_INTENT_PROVE_OK=1");
