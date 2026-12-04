#!/usr/bin/env python3
"""company-skills-map-v1: the assistant's skills name only routes the server really has.

(BIGDAY, 2026-12-04: 「是不是要根据现在的所有界面和功能 给TDH写一下技能 … 把所有功能和界面连接起来」) The pack's skills
tell the assistant which company_ext route does what. A route a skill names and the server does not have is a call that
fails in front of a person; a route the server has and no skill names is a function the assistant cannot use. This
reads the skills (desk/pack/common/skills) and the packs' own route tables (server/workbench_api.py with meet_api.py,
schedule_api.py, library_api.py) and checks:

  1. every `/route` a skill writes in backticks is a route of the pack(s) that skill is for; `/opp_*` means at least one
     route with that beginning;
  2. every route of those packs is named by some skill, or is in PAGE_ONLY with the reason the assistant does not call it;
  3. the skills that are every company's (company-*) have none of the words scripts/prove-base-neutral.py forbids, and
     neither has wedding-flow (its trade is in its name and its steps, not in a customer's words);
  4. each skill's description fits the catalog (the model sees the description only, 500 characters at most: its
     kernel's catalogDescriptionMaxLength) and a function skill's says when to use it (用户说 … 时先读这个);
  5. the map (company-map) names every function skill, and each function skill says what to do where the pack is off;
  6. the chain (company-ext-chain-v1; the user, 2026-12-04: 「一定一定特别注意链路的健康」, after an assistant that called
     company_ext went on to glob the share for the same thing, was refused and retried): every function skill says the
     data comes from its routes only, never from a search of the share, and what to say for each kind of refusal; the
     same is in the agent's standing instructions (EXT_CHAIN_PROMPT) and in the glob refusal; no two skills that load
     claim the same words in whenToUse.

Prints SKILLS_MAP_PROVE_OK=1.
"""
from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "desk" / "pack" / "common" / "skills"
sys.path.insert(0, str(ROOT / "server"))

import meet_api  # noqa: E402
import schedule_api  # noqa: E402
import workbench_api  # noqa: E402

LIBRARY = set(re.findall(r'if route == "([a-z_]+)"', (ROOT / "server" / "library_api.py").read_text(encoding="utf-8")))
PACKS = {
    "workbench": set(workbench_api.ROUTES) | set(meet_api.ROUTES),
    "schedule": set(schedule_api.ROUTES),
    "library": LIBRARY,
    "chat": {"list", "read", "search"},
}
# Which packs a skill's routes are of.
SKILL_PACKS = {
    "company-workbench": ("workbench", "schedule"),     # an order is a booking: moving it a step is 档期's /advance
    "company-showroom": ("workbench",),
    "company-meet": ("workbench",),
    "company-schedule": ("schedule", "workbench"),      # per-person questions go to the workbench's /team
    "material-library": ("library",),
    "company-map": ("workbench", "schedule", "library", "chat"),
    "wedding-flow": ("workbench", "schedule", "library"),
}
# Routes the page calls and the assistant does not, and why.
PAGE_ONLY = {
    "workbench": {
        "meet_start": "recording starts on the page (the microphone is the person's)",
        "meet_chunk": "the page sends the recording", "meet_mark": "the page sends what was on the screen",
        "meet_review": "复盘 is pressed by the person who recorded", "meet_drop": "the person drops their own recording",
        "item_photo": "a picture is chosen on the page", "hotel_photo": "pictures are chosen on the page",
        "hotel_photo_del": "on the page, looking at the picture", "hotel_cover": "on the page, looking at the picture",
        "hotel_template": "a file the page downloads", "hotel_import": "an Excel file the page uploads, with its preview",
        "task_list": "ERPNext's own tasks: the menu is not in use; task cards are the task_card tool",
        "customer_list": "ERPNext's own customers: the menu is not in use; customers are crm_list",
    },
    "schedule": set(),
    "library": set(),
    "chat": set(),
}
NEUTRAL = ("company-workbench", "company-showroom", "company-meet", "company-schedule", "company-map", "wedding-flow")
FUNCTION_SKILLS = ("company-workbench", "company-showroom", "company-meet", "company-schedule", "material-library")
ROUTE = re.compile(r"`(/[a-z_]+\*?)`")
checks = 0


def fail(why: str) -> None:
    print("SKILLS_MAP_PROVE_FAIL=" + why)
    sys.exit(1)


def check(cond, what: str) -> None:
    global checks
    if not cond:
        fail(what)
    checks += 1


def skill(name: str) -> str:
    return (SKILLS / name / "SKILL.md").read_text(encoding="utf-8")


def front(text: str) -> dict:
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not m:
        return {}
    return dict((k.strip(), v.strip()) for k, v in (line.split(":", 1) for line in m.group(1).splitlines() if ":" in line))


def main() -> None:
    spec = importlib.util.spec_from_file_location("base_neutral", ROOT / "scripts" / "prove-base-neutral.py")
    bn = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bn)

    named = {p: set() for p in PACKS}
    for name, packs in SKILL_PACKS.items():
        text = skill(name)
        have = set().union(*(PACKS[p] for p in packs))
        tokens = set(ROUTE.findall(text))
        check(tokens, "%s names no route at all" % name)
        for tok in sorted(tokens):
            r = tok[1:]
            if r.endswith("*"):
                hits = {x for x in have if x.startswith(r[:-1])}
                check(hits, "%s: `%s` is no route's beginning in %s" % (name, tok, "/".join(packs)))
            else:
                hits = {r} if r in have else set()
                check(hits, "%s: `%s` is not a route of %s" % (name, tok, "/".join(packs)))
            for p in packs:
                named[p] |= hits & PACKS[p]
    # 2. nothing the server has is left out without a reason
    for p, routes in PACKS.items():
        if p == "chat":
            continue                                # read by the agent's standing instructions (CHAT_HISTORY_PROMPT)
        for r in sorted(routes):
            skip = PAGE_ONLY[p]
            check(r in named[p] or r in skip, "%s route %s: no skill names it and PAGE_ONLY has no reason" % (p, r))
        for r in PAGE_ONLY[p]:
            check(r in routes, "PAGE_ONLY names %s/%s, which the server no longer has" % (p, r))
    # the recording's routes are named only to say: do not call them
    meet = skill("company-meet")
    check("不要调 `/meet_start`" in meet and "只能由同事在页面上做" in meet, "company-meet: recording is the person's, on the page")

    # 3. every company's skills name no customer, city or trade
    for name in NEUTRAL:
        got = bn.findings("desk/pack/common/skills/%s/SKILL.md" % name, skill(name))
        check(not got, "%s is not neutral: %s" % (name, got[:3]))

    # 4. the catalog shows the description, 500 characters of it
    for d in sorted(SKILLS.iterdir()):
        if not (d / "SKILL.md").is_file():
            continue
        f = front(skill(d.name))
        check(f.get("name") == d.name, "%s: its name is not its folder's" % d.name)
        desc = re.sub(r"\s+", " ", f.get("description", "")).strip()
        check(0 < len(desc) <= 500, "%s: description is %d characters (the catalog cuts at 500)" % (d.name, len(desc)))
    for name in FUNCTION_SKILLS + ("company-map", "wedding-flow"):
        f = front(skill(name))
        check("时先读这个" in f["description"] and "用户" in f["description"], "%s: the description does not say when to use it" % name)
        check(len([w for w in f.get("whenToUse", "").split(",") if w.strip()]) >= 10, "%s: whenToUse has too few of the words people say" % name)

    # 5. the map and the packs that are off
    cmap = skill("company-map")
    for name in FUNCTION_SKILLS + ("company-mail",):
        check(name in cmap, "company-map does not send anyone to %s" % name)
    check("不能替用户打开 TDH 里的页面" in cmap and "desk_files" in cmap and "先看再写" in cmap, "company-map: pages, folders, preview before writing")
    for name in ("company-workbench", "company-showroom", "company-meet", "company-schedule", "company-map", "wedding-flow"):
        check("404" in skill(name) and "没有开" in skill(name), "%s does not say what a site without the pack answers" % name)
    flow = skill("wedding-flow")
    for other in ("company-meet", "company-workbench", "company-schedule", "company-showroom", "material-library", "wedding-design-intent", "company-map"):
        check(other in flow, "wedding-flow does not name %s" % other)
    heads = [flow.find("\n### " + h) for h in ("1. 见客复盘", "2. 客资", "3. 签单", "4. 筹备时间表", "5. 设计意向", "6. 出图和报价", "7. 定稿",
                                                "8. 婚前会议和当日流程表", "9. 布置")]
    check(all(i > 0 for i in heads) and heads == sorted(heads), "wedding-flow: the nine steps in their order")
    # 6. the chain
    for name in FUNCTION_SKILLS:
        s = skill(name)
        check("## 链路：每次都照这个走" in s and "不要用 glob、grep、read、ls" in s and "不是盘里的文件" in s,
              "%s does not say: the routes only, never a search of the share" % name)
        check("## 出错时怎么说" in s and all(w in s for w in ("403", "这个站点没有开", "is the pack installed", "没有这个功能", "502", "停下", "同一个调用不要重复第二次")),
              "%s does not say what to tell the person for each refusal" % name)
    for name in ("company-map", "wedding-flow"):
        check("不要用 glob、grep、read、ls" in skill(name) and "ok: false" in skill(name), "%s: the chain" % name)
    idx = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "index.js").read_text(encoding="utf-8")
    m = re.search(r'export const EXT_CHAIN_PROMPT = (.*?);\n', idx, re.S)
    check(m and all(w in m.group(1) for w in ("company_ext", "skill 工具", "不要猜 pack 和 route", "glob、grep、read、ls", "SKILL.md", "只有管理员能",
                                              "这个站点没有开", "is the pack installed", "没有这个功能", "同一个调用不要重复第二次")),
          "index.js: EXT_CHAIN_PROMPT says the chain")
    check('name: "company-ext-chain"' in idx and "\taddExtChainSection(ctx);" in idx, "index.js: the chain is one of the agent's standing sections")
    g = re.search(r'export const SHARE_GLOB_REFUSAL =(.*?);\n', idx, re.S)
    check(g and "用 company_ext 按技能写的路由取" in g.group(1) and "skill 工具按名字直接加载" in g.group(1), "index.js: the glob refusal sends the agent to the skill and its routes")
    retired = set(re.findall(r'"(company-[a-z]+)"', re.search(r"export const HANDBOOK_SKILLS = new Set\(\[(.*?)\]\)", idx, re.S).group(1)))
    check(len(retired) == 9, "index.js: nine handbook skills")
    words: dict = {}
    for d in sorted(SKILLS.iterdir()):
        if not (d / "SKILL.md").is_file() or d.name in retired:
            continue
        for w in re.split(r"[,，]", front(skill(d.name)).get("whenToUse", "")):
            w = w.strip().rstrip(".")
            if w:
                words.setdefault(w, []).append(d.name)
    twice = {w: ns for w, ns in words.items() if len(ns) > 1}
    check(not twice, "whenToUse: the same words in two skills: %s" % twice)
    print("SKILLS_MAP_CHECKS=%d" % checks)
    print("SKILLS_MAP_PROVE_OK=1")


if __name__ == "__main__":
    main()
