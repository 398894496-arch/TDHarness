#!/usr/bin/env python3
"""company-base-neutral-v1: the base is every company's, so no customer is in it.

The base is what every company's server and desks run: server/, desk/, mobile/, scripts/. None of it may name a
customer, its city or its trade (BIGDAY, 2026-12-02: a wedding planner's assistant described the first customer's
polyurethane screens; the ERP guide, the chat's 行情 words and the phone app's terms were that customer's too). What is
one customer's goes in its own layer: sites/<site>/ in this repository, laid over that server's D:\\dsh (sites/README.md).

The one way a customer may be named in the base: a code comment that records who reported a bug, by the customer's
code and the date, as the comments here already do: `(BIGDAY, 2026-12-02: ...)` or `（BIGDAY 2026-12-02：...）`. The
codes are CODES (never a company's name); the comment is a line comment (#, //, /*, <!--, or a line starting with *,
--, ;) or a Python docstring (a triple-quoted string that starts its own line). Not in .md, .txt or .json files: those
are read by people and by the agent as they are.

Not scanned: the proofs and their test data (scripts/prove-*, scripts/fixtures/: run in CI, installed nowhere), the
two word lists for splitting Chinese (every word of the language), files that are not text. CHANGELOG.md, docs/ and
sites/ are not the base. Before the scan the rules are tried on made-up lines (RAMDISK is not MDI; a bug report in
a string is not a comment). Prints BASE_NEUTRAL_PROVE_OK=1.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = ("server", "desk", "mobile", "scripts")
SKIP = ("scripts/prove-", "scripts/fixtures/")
WORD_LISTS = {"server/kb-lexicon.txt", "server/vendor/krouter/scripts/lexicon_zh2.txt"}
# The customers so far, where they are and what they do. A new customer adds its name, city and trade words here.
FORBIDDEN = {
    "a customer's name": r"壹通达|一通达|腾达|BIG ?DAY|(?i:bigday)",
    "a customer's city": r"烟台|龙口|珠海",
    "a customer's trade": r"聚氨酯|筛板|莫卡|生意社|婚礼|婚禮|婚庆|婚宴|婚纱",
    # ASCII trade words only as words of their own: RAMDISK, TDIR, MDIO are not them.
    "a customer's trade (raw material)": r"(?i)(?<![a-z0-9_])(?:tdi|mdi|ptmeg|moca)(?![a-z0-9_])",
}
CODES = ("BIGDAY", "烟台")
REPORT = re.compile(r"[(（]\s*(?:%s)[,，]?\s*20\d\d-\d\d-\d\d" % "|".join(CODES))
LINE_COMMENT = re.compile(r"#|//|/\*|<!--")
LINE_START_COMMENT = re.compile(r"\s*(?:\*|--|;)")
NO_COMMENTS = (".md", ".txt", ".json")


def fail(why: str) -> None:
    print("BASE_NEUTRAL_PROVE_FAIL=" + why)
    sys.exit(1)


def docstrings(text: str) -> list[tuple[int, int]]:
    """The spans of a Python file's triple-quoted strings that start their own line (docstrings, as written here)."""
    spans, pos = [], 0
    while True:
        m = re.compile(r"[rRuU]?(\"\"\"|''')").search(text, pos)
        if not m:
            return spans
        end = text.find(m.group(1), m.end())
        if end < 0:
            return spans
        line_start = text.rfind("\n", 0, m.start()) + 1
        if not text[line_start:m.start()].strip():
            spans.append((m.start(), end + 3))
        pos = end + 3


def findings(rel: str, text: str) -> list[str]:
    out = []
    docs = docstrings(text) if rel.endswith(".py") else []
    for what, pat in FORBIDDEN.items():
        for m in re.finditer(pat, text):
            line_start = text.rfind("\n", 0, m.start()) + 1
            line_end = text.find("\n", m.end())
            line = text[line_start:line_end if line_end >= 0 else len(text)]
            col = m.start() - line_start
            if m.group(0) in CODES and not rel.endswith(NO_COMMENTS):
                rep = next((r for r in REPORT.finditer(line) if r.start() <= col < r.end()), None)
                comment = (LINE_COMMENT.search(line[:col]) or LINE_START_COMMENT.match(line)
                           or any(a <= m.start() < b for a, b in docs))
                if rep and comment:
                    continue                    # a bug report's who and when, in a comment
            out.append("%s in %s:%d: %r" % (what, rel, text.count("\n", 0, m.start()) + 1, m.group(0)))
    return out


def self_test() -> None:
    ok = {
        "desk/pack/mac/mac-ramdisk.sh": 'echo "RAMDISK_DIR=$dir"; echo "RAMDISK_DEV=$dev"\n',
        "server/a.js": "// company-x-v1 (BIGDAY, 2026-12-02: 「我确定不是新版本」, after a release)\n",
        "server/b.py": '"""What it does.\n\n  tabs.txt  ...（BIGDAY 2026-12-02：「只留 助手和ERP」）\n"""\nX = 1\n',
        "scripts/c.ps1": "# company-y-v1 (烟台, 2026-11-25: the share was slow)\n",
        "desk/d.swift": "    /// Some doc\n    * (BIGDAY, 2026-12-02: double-clicked in the dmg)\n",
        "server/e.py": "x = 1  # (BIGDAY, 2026-12-02)\n",
    }
    bad = {
        "server/f.py": 'WORDS = ("行情", "tdi", "mdi")\n',
        "server/g.js": 'say("(BIGDAY, 2026-12-02: a string, not a comment)");\n',
        "server/h.py": 'PROMPT = """\n你是（BIGDAY 2026-12-02 的助手）\n"""\n',
        "server/i.md": "## 公司\n\n（BIGDAY, 2026-12-02：婚礼策划）\n",
        "server/j.js": "// 山东壹通达 (BIGDAY, 2026-12-02: a company's name is never a code)\n",
        "server/k.js": "// fixed for BIGDAY yesterday\n",
        "mobile/l.txt": "本协议是你与山东壹通达之间的约定\n",
        "server/m.json": '{"words": ["PTMEG", "莫卡"]}\n',
        "server/n.py": "# 珠海的客户\n",
        "server/o.sh": "# reported by bigday.example\n",
    }
    for rel, text in ok.items():
        if findings(rel, text):
            fail("self-test flags an allowed line %s: %s" % (rel, findings(rel, text)))
    for rel, text in bad.items():
        if not findings(rel, text):
            fail("self-test misses %s: %r" % (rel, text))
    print("BASE_NEUTRAL_RULES_OK=%d" % (len(ok) + len(bad)))


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")     # a Windows runner's console, for the names found
    self_test()
    r = subprocess.run(["git", "ls-files", "-z", "--", *BASE], cwd=ROOT, capture_output=True)
    if r.returncode != 0:
        fail("git-ls-files")
    tracked = [x for x in r.stdout.decode("utf-8").split("\0") if x]
    scanned, found = 0, []
    for rel in tracked:
        p = ROOT / rel
        if rel.startswith(SKIP) or rel in WORD_LISTS or not p.is_file():
            continue
        data = p.read_bytes()
        if b"\0" in data[:65536]:
            continue                            # not text: icons, programs, archives
        found += findings(rel, data.decode("utf-8", errors="ignore"))
        scanned += 1
    if scanned < 300:
        fail("scanned only %d files" % scanned)
    if found:
        print("\n".join(found[:40]))
        fail("customer-in-base %d" % len(found))
    print("BASE_NEUTRAL_SCANNED=%d" % scanned)
    print("BASE_NEUTRAL_PROVE_OK=1")


if __name__ == "__main__":
    main()
