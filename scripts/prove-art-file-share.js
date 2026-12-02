// company-art-file-share-v1 (BIGDAY, 2026-12-03: 「为什么PDF不能发送给同事或者AI？还有下载！」): a file the agent handed over
// (a PDF in 工件) has 交给助手 / 转发 / 下载 beside 全部工件, as a page artifact has in its own bar. Checks the desk page
// wires them through the paths that already work for a file opened from 聊天 (landDeskFiles, forwardFile) and reads
// the file's bytes at the address its download uses.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "desk/plugins/company-shell/lib/client.js"), "utf8");
new Function(src); // parses

const fn = (name) => {
  const at = src.indexOf("function " + name + "(");
  assert.ok(at >= 0, "has " + name);
  return src.slice(at, src.indexOf("\n\t\t}\n", at));
};
const asFile = fn("artFileAsFile");
assert.ok(/fetch\(artDownloadUrl\(a\), \{ credentials: "same-origin" \}\)/.test(asFile), "bytes from the file's own download address");
assert.ok(/new File\(\[b\], name, \{ type: b\.type \|\| viewMime\(name, ""\) \}\)/.test(asFile), "keeps its name and type (a PDF stays a PDF)");
const give = fn("giveArtFileToAssistant");
assert.ok(/artNewChat\(\)/.test(give) && /landDeskFiles\(\[f\]\)/.test(give), "交给助手: a new conversation, the file in its composer");

const dock = fn("ChatDock");
assert.ok(dock.includes("const artFwdHook = React.useState(null);"), "the dock keeps which file is being forwarded");
for (const label of ['"aria-label": "交给助手", onClick: function () { giveArtFileToAssistant(artCurrent); }',
  '"aria-label": "转发", onClick: function () { artFwdHook[1](Object.assign({}, artCurrent)); }',
  '"aria-label": "下载", onClick: function () { artDownloadFile(artCurrent); }']) {
  assert.ok(dock.includes(label), "the file bar has: " + label.slice(0, 22));
}
assert.ok(/React\.createElement\(ForwardSheet, \{ item: \{ title: artFwdHook\[0\]\.name/.test(dock), "转发 opens the chat picker");
assert.ok(/artFileAsFile\(a\)\.then\(function \(f\) \{ return forwardFile\(f, topics, note\); \}\)/.test(dock), "and sends the file itself, not a page");
// The page artifact's own bar is unchanged.
assert.ok(src.includes('"aria-label": "交给助手", title: "交给助手（开一个新对话，工件放进对话框，再说要怎么改）"'), "page artifacts keep theirs");
console.log("ART_FILE_SHARE_PROVE_OK=1");
