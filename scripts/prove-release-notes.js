#!/usr/bin/env node
// Every change to main carries its version, its release notes and the front
// page together: VERSION is a date (YYYY.MM.DD, or .N for a second release
// that day), CHANGELOG.md starts with that version, README.md, README.en.md and
// docs/BRIEF.zh.md show it.
// With BASE_REF set (a pull request), the change must also bump VERSION and
// touch CHANGELOG.md. Prints RELEASE_NOTES_OK=1 or exits 1 with the reason.
//
// company-industry-version-v1 (the user, 2026-12-02: main is the base, each
// industry's own functions are on industry/<trade>): an industry branch's
// VERSION is the main version merged into it, then -<trade>.<n>, for example
// 2026.12.02.6-manufacturing.1. n goes up by one with each pull request into
// that branch and starts again at 1 when main is merged in. The trade must be
// the branch's; the main part a version main has had (not newer than
// origin/main's). main itself never has the suffix, and only main is released.
// The branch is BASE_REF (a pull request's target), else TDH_TARGET_BRANCH,
// else the branch checked out.
"use strict";
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const fail = (why) => { console.error("RELEASE_NOTES_FAIL=" + why); process.exit(1); };
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const sh = (c) => execSync(c, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const DATE = /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/;
const INDUSTRY = /^(\d{4}\.\d{2}\.\d{2}(?:\.\d+)?)-([a-z][a-z0-9-]*)\.([1-9]\d*)$/;
const parts = (v) => v.split(".").map(Number);
// Numeric per part: 2026.10.07.10 comes after 2026.10.07.9.
const cmpDate = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
// An industry version after its main part: 2026.12.02.6-manufacturing.2 after 2026.12.02.6-manufacturing.1 after 2026.12.02.6.
const key = (v) => { const m = v.match(INDUSTRY); return m ? [m[1], Number(m[3])] : [v, 0]; };
const newer = (a, b) => { const [da, na] = key(a), [db, nb] = key(b); const d = cmpDate(da, db); return d !== 0 ? d > 0 : na > nb; };

let target = process.env.BASE_REF || process.env.TDH_TARGET_BRANCH || "";
if (!target) { try { target = sh("git rev-parse --abbrev-ref HEAD"); } catch { target = ""; } }
const trade = (target.match(/^industry\/([a-z][a-z0-9-]*)$/) || [])[1] || "";

const version = read("VERSION").trim();
if (trade) {
	const m = version.match(INDUSTRY);
	if (!m) fail("VERSION on industry/" + trade + " is <main version>-" + trade + ".<n>, like 2026.12.02.6-" + trade + ".1: " + version);
	if (m[2] !== trade) fail("VERSION names the trade " + m[2] + " but the branch is industry/" + trade + ": " + version);
	let main = "";
	try { main = sh("git show origin/main:VERSION"); } catch { main = ""; }
	if (main && DATE.test(main) && cmpDate(m[1], main) > 0) fail("VERSION's main part " + m[1] + " is newer than main's " + main);
} else if (!DATE.test(version)) fail("VERSION is not a date like 2026.10.07: " + version);
const first = (read("CHANGELOG.md").match(/^## (.+)$/m) || [])[1];
if ((first || "").trim() !== version) fail("CHANGELOG.md must start with a section for " + version + " (found " + first + ")");
// Exact version line, not a substring: 2026.10.08 is inside 2026.10.08.2.
const shown = (text, re) => { const m = text.match(re); return m ? m[1] : ""; };
const readmeV = shown(read("README.md"), /Version:\s*([0-9A-Za-z.-]+)\*\*/);
if (readmeV !== version) fail("README.md version line shows " + readmeV + ", expected " + version);
const readmeEnV = shown(read("README.en.md"), /Version:\s*([0-9A-Za-z.-]+)\*\*/);
if (readmeEnV !== version) fail("README.en.md version line shows " + readmeEnV + ", expected " + version);
const briefV = shown(read("docs/BRIEF.zh.md"), /当前版本：([0-9A-Za-z.-]+)/);
if (briefV !== version) fail("docs/BRIEF.zh.md version line shows " + briefV + ", expected " + version);

const base = process.env.BASE_REF;
if (base) {
	const changed = sh("git diff --name-only origin/" + base + "...HEAD").split("\n").filter(Boolean);
	if (changed.length) {
		if (!changed.includes("VERSION")) fail("this change does not bump VERSION");
		if (!changed.includes("CHANGELOG.md")) fail("this change does not add release notes to CHANGELOG.md");
		let old = "";
		try { old = sh("git show origin/" + base + ":VERSION"); } catch { old = ""; }
		if (old && !newer(version, old)) fail("VERSION must move forward from " + old);
	}
}
console.log("RELEASE_NOTES_OK=1 version=" + version + (trade ? " branch=industry/" + trade : ""));
