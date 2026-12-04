#!/usr/bin/env python3
"""Proof for company-schedule-v1 (server/schedule_api.py through server/people-api.py): 档期, one card per booking.

Runs the people service on a throwaway root with the wedding site's config (scripts/fixtures/schedule/wedding.json) and
made-up people and bookings (no customer's data). Proved, as the user's acceptance asks:
  1  an admin makes two bookings and puts colleague A on one, colleague B on the other;
  2  A and B each see their own booking only: not listed, not read, not found by name, not moved, not changed;
     the admin sees both and, apart, the ones nobody is on (待分配); someone not on a booking never gets its phone;
  3  A moves a step: the next call of the other person on it (and the admin's) has it, with a new rev; a desk
     asking with the rev it has gets {same} until something changes; two moves from the same step: the second is told;
  4  each booking has its own folder with the steps' subfolders; who opens it is runtime/schedule-folders.json (what
     secure-folders.ps1 writes into NTFS: the Windows CI proves the rights themselves), and a task card cannot reach a
     booking folder its person is not on;
  5  the admin moves people: the one taken off stops seeing the booking with their very next call, the folder list
     follows, and secure-folders.ps1 is run.
Also: every change is in the audit file (who, when, what; a phone's value never), the morning report's lines (the
server's own token over loopback only), each person's own reminder, the user's steps and time limits (2026-12-03:
有客跟进 a month then 偶尔跟进; 时间推进 3-7 days after signing; 设计意向 7-30 working days after it, never later than
出图; 出图&报价 60 days before, 加急 once late; 定制 45-10 days before; 婚前会议; 布置 the day before or on the day;
a range shows up at its first number and is late after its second), the numbers an admin changes on the page, 已收中期款
ticked on the booking, 客人不要了 before signing, 让助手做 with the booking filled in, near and not yet at 定制
(yellow), going back a step, an employee's own new booking, a table exported as CSV (a title row above the header,
Chinese dates, 暂定, the people by the role columns, the signing day), and a site without the config has no 档期.
Ends with SCHEDULE_PROVE_OK=1.
"""
from __future__ import annotations

import json
import re
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
API = ROOT / "server" / "people-api.py"
CFG = HERE / "fixtures" / "schedule" / "wedding.json"
sys.path.insert(0, str(ROOT / "server"))
import schedule_api  # noqa: E402
import tickets  # noqa: E402

FAILS: list = []
TODAY = date.today()


def check(ok, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


def day(n: int) -> str:
    return (TODAY + timedelta(days=n)).isoformat()


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class Site:
    def __init__(self, root: Path, port: int):
        self.root, self.port = root, port

    def post(self, path: str, body: dict, token: str = "", xff: str = "") -> tuple:
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (self.port, path), data=json.dumps(body).encode("utf-8"), method="POST")
        req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", "Bearer " + token)
        if xff:
            req.add_header("X-Forwarded-For", xff)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")

    def login(self, who: str) -> str:
        code, j = self.post("/company/login", {"username": who, "password": "pw-" + who + "-123"})
        assert code == 200 and j.get("ok"), (who, code, j)
        return j["gw_token"]

    def s(self, token: str, route: str, body: dict | None = None) -> tuple:
        return self.post("/company/ext/schedule/" + route, body or {}, token)


def start(root: Path, port: int, ledger: Path):
    env = dict(os.environ, TDH_ROOT=str(root), TDH_PEOPLE_PORT=str(port), DSH_LEASE_DIR=str(root / "runtime" / "lease"),
               TDH_SMB_LEDGER=str(ledger), TDH_NOTIFY_EVERY="0", TDH_CHAT_PROVISION="0", TDH_KB_ORGANIZE="0",
               TDH_DAILY_REPORT="0", TDH_CHAT_ASSIST="0", TDH_CHAT_ARCHIVE="0", TDH_CHAT_VOICE="0", TDH_CHAT_CALL="0",
               TDH_PUSH="0", TDH_ERP_SYNC="0", TDH_SCHEDULE_NOTIFY="0")
    proc = subprocess.Popen([sys.executable, str(API)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            return proc
        except OSError:
            time.sleep(0.1)
    proc.kill()
    raise SystemExit("SCHEDULE_PROVE_FAIL people-api did not start")


def main() -> None:
    root = Path(tempfile.mkdtemp(prefix="tdh-schedule-"))
    runtime, company = root / "runtime", root / "company"
    (runtime / "caddy").mkdir(parents=True)
    company.mkdir()
    people = [("boss", "admin", "老板"), ("amy", "employee", "阿美"), ("bob", "employee", "阿博"),
              ("cat", "employee", "小猫"), ("dan", "director", "老丹"), ("vic", "employee", "访客")]
    (runtime / "roster.json").write_text(json.dumps({"owner": "test", "depts": [{"id": "company", "name": "公司"}], "people": [
        {"login": l, "role": r, "dept": "company", "status": "active", "pid": "p-" + l, "name": n,
         "personal": str(company / ("emp-" + l))} for l, r, n in people]}, ensure_ascii=False), encoding="utf-8")
    (runtime / "caddy" / "PASSWORDS.txt").write_text("".join("%s:pw-%s-123\n" % (l, l) for l, _, _ in people), encoding="utf-8")
    (runtime / "gw-service.token").write_text("dsh_service_for_the_proof_0001\n", encoding="utf-8")
    ledger = root / "smb-ledger.jsonl"
    port = free_port()

    # No config: no 档期 on this site.
    proc = start(root, port, ledger)
    site = Site(root, port)
    try:
        boss = site.login("boss")
        code, j = site.s(boss, "list")
        check(code == 404 and "schedule.json" in j.get("error", ""), "a site without runtime/schedule.json has no 档期 (%s)" % code)
    finally:
        proc.terminate()
        proc.wait(5)
    shutil.copy(CFG, runtime / "schedule.json")
    port = free_port()
    proc = start(root, port, ledger)
    site = Site(root, port)
    try:
        prove(site, root, runtime, company, ledger)
    finally:
        proc.terminate()
        proc.wait(5)
    if FAILS:
        print("SCHEDULE_PROVE_FAIL %d: %s" % (len(FAILS), "; ".join(FAILS[:5])))
        sys.exit(1)
    shutil.rmtree(root, ignore_errors=True)
    print("SCHEDULE_PROVE_OK=1")


def prove(site: Site, root: Path, runtime: Path, company: Path, ledger: Path) -> None:
    boss, amy, bob, cat, dan = (site.login(x) for x in ("boss", "amy", "bob", "cat", "dan"))
    code, c = site.s(boss, "config")
    check(code == 200 and c["noun"] == "婚礼" and [x["name"] for x in c["stages"]] == ["有客跟进", "签单", "时间推进", "设计意向", "确认方向", "出图&报价", "定稿&报价确认", "定制", "婚前会议", "布置", "完成"]
          and c["me"]["admin"] and len(c["people"]) == 6, "config: the site's word, the user's steps (and 完成), the people for an admin")
    check(c["tab"] == "档期", "config: the name of the desk's 今天 tab while 档期 is on (the site's word)")
    check(c["fill_name"] == "补新人名字", "config: the site's words for a booking with no name yet")
    check([x["checks"] for x in c["stages"] if x["checks"]] == [[{"id": "mid_paid", "name": "已收中期款", "step": "final"}]],
          "config: 定稿&报价确认 has 已收中期款 to tick")
    code, c2 = site.s(amy, "config")
    check(code == 200 and "people" not in c2 and not c2["me"]["admin"], "config: no roster for an employee")
    code, j = site.s("dsh_not_a_token", "list")
    check(code == 401, "no token, no bookings (%s)" % code)

    # 1. The admin makes two bookings and puts A (amy) on one, B (bob) on the other.
    code, j = site.s(boss, "create", {"date": day(40), "signed": True, "fields": {"bride": "测试甲", "groom": "测试乙", "phone": "13800000001",
                                                                             "venue": "海边酒店", "style": "森系", "guests": "120"}})
    check(code == 200 and j["booking"]["stage"] == "plan" and j["booking"]["status"] == "signed", "a signed booking starts at 时间推进")
    w1 = j["booking"]["id"]
    code, j = site.s(boss, "create", {"date": day(5), "signed": True, "at": day(-20), "fields": {"bride": "测试丙", "groom": "测试丁",
                                                                                              "phone": "13800000002", "venue": "草坪"}})
    w2 = j["booking"]["id"]
    check(code == 200 and j["booking"]["near"] and j["booking"]["warn"], "five days away and not at 定制: near and yellow")
    code, j = site.s(boss, "list")
    check(set(j["unassigned"]) == {w1, w2}, "both new bookings wait in 待分配 for the admin")
    code, j = site.s(amy, "list")
    check(code == 200 and j["bookings"] == [], "before anyone is put on them, an employee sees no booking")
    code, a1 = site.s(boss, "assign", {"id": w1, "team": [{"login": "amy", "role": "lead"}, {"login": "cat", "role": "设计"}]})
    code2, a2 = site.s(boss, "assign", {"id": w2, "team": ["bob"]})
    check(code == 200 and code2 == 200 and [m["login"] for m in a1["booking"]["team"]] == ["amy", "cat"], "the admin puts amy and cat on one, bob on the other")
    code, j = site.s(boss, "assign", {"id": w1, "team": [{"login": "cat", "role": "design"}, {"login": "amy", "role": "lead"}]})
    check(code == 200 and j.get("unchanged") and [m["login"] for m in j["booking"]["team"]] == ["amy", "cat"], "the lead first, whatever the order given")
    check(a1["booking"]["team"][1]["role"] == "design", "a role by its name (设计)")
    code, j = site.s(amy, "assign", {"id": w1, "team": ["amy", "dan"]})
    check(code == 403, "only an admin moves people (%s)" % code)
    code, j = site.s(boss, "assign", {"id": w1, "team": ["nobody"]})
    check(code == 400, "someone not on the roster is refused")

    # 2. Each sees their own.
    code, la = site.s(amy, "list")
    code, lb = site.s(bob, "list")
    code, ld = site.s(dan, "list")
    code, lx = site.s(boss, "list")
    check([b["id"] for b in la["bookings"]] == [w1], "amy sees only her booking")
    check([b["id"] for b in lb["bookings"]] == [w2], "bob sees only his booking")
    check(ld["bookings"] == [], "a director on no booking sees none")
    check({b["id"] for b in lx["bookings"]} == {w1, w2} and lx["unassigned"] == [], "the admin sees both; nothing left in 待分配")
    check(la["bookings"][0]["fields"].get("phone") == "13800000001", "the people on a booking see its phone")
    for route, body in (("get", {"id": w2}), ("advance", {"id": w2}), ("update", {"id": w2, "fields": {"style": "x"}}),
                        ("get", {"q": "测试丙"}), ("advance", {"q": "测试丙", "to": "final"})):
        code, j = site.s(amy, route, body)
        check(code == 404 and "测试丙" not in json.dumps(j, ensure_ascii=False).replace("「测试丙」", ""), "amy cannot %s bob's booking (%s)" % (route, code))
    code, j = site.s(amy, "find", {"q": "测试"})
    check([b["id"] for b in j["bookings"]] == [w1], "find by name only finds amy's own")
    code, j = site.s(amy, "today", {})
    check(all(x["booking"] == w1 for x in j["items"]), "amy's 今天要做的 has only her booking")

    # 3. amy moves a step; cat (on the same booking) and the admin see it with their next call.
    code, cl = site.s(cat, "list")
    rev0 = cl["rev"]
    code, j = site.s(cat, "list", {"rev": rev0, "day": cl["day"]})
    check(j.get("same") is True, "asking with the rev it has: nothing new")
    code, j = site.s(amy, "advance", {"id": w1, "from": "plan"})
    check(code == 200 and j["booking"]["stage"] == "intent" and "设计意向" in j["what"], "时间推进 done: the booking is at 设计意向")
    code, j = site.s(cat, "list", {"rev": rev0, "day": cl["day"]})
    check(not j.get("same") and j["rev"] > rev0 and j["bookings"][0]["stage"] == "intent", "cat's next call has the new step")
    check(j["bookings"][0]["updated_by"] == "阿美", "and who moved it")
    code, j = site.s(boss, "get", {"id": w1})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check(st["plan"]["state"] == "done" and st["plan"]["done_at"] == TODAY.isoformat() and st["intent"]["state"] == "now",
          "the admin sees 时间推进 done today, 设计意向 now")
    check(st["intent"]["due"] == day(40 - 60) and st["intent"]["rush"], "设计意向 of a wedding 40 days away: by 出图's day (gone: 加急)")
    far = schedule_api.steps_of(schedule_api.load_config(runtime), {"date": day(300), "stage": "intent", "done": {"sign": day(-3), "plan": TODAY.isoformat()}}, TODAY)
    fi = {s["id"]: s for s in far}["intent"]
    check(fi["remind"] == schedule_api.add_days(TODAY, 7, True).isoformat() and fi["due"] == schedule_api.add_days(TODAY, 30, True).isoformat()
          and not fi["late"], "设计意向 of a far wedding: 7 to 30 working days after 时间推进")
    check(any(h["do"] == "advance" and h["who"] == "阿美" for h in j["booking"]["history"]), "the booking's history says amy did it")
    code, j = site.s(cat, "advance", {"id": w1, "from": "plan"})
    check(code == 409 and j["booking"]["stage"] == "intent", "a second move from 时间推进 is told it already moved (%s)" % code)
    code, j = site.s(amy, "advance", {"id": w1, "from": "intent"})
    check(code == 200 and j["booking"]["stage"] == "direction" and "确认方向" in j["what"], "设计意向 done: the booking stops at 确认方向")
    code, j = site.s(amy, "advance", {"q": "测试甲", "to": "定稿&报价确认"})
    check(code == 200 and j["booking"]["stage"] == "final", "by name: 推进到定稿&报价确认")
    code, j = site.s(amy, "advance", {"id": w1, "to": "intent"})
    check(code == 400, "going back needs back: true")
    code, j = site.s(amy, "advance", {"id": w1, "to": "draft", "back": True})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check(code == 200 and j["booking"]["stage"] == "draft" and st["draft"]["done_at"] is None and st["direction"]["state"] == "done",
          "back to 出图&报价: later steps undone, earlier kept")

    # Steps due (w2: the wedding in 5 days, signed 20 days ago, still at 时间推进).
    code, j = site.s(bob, "get", {"id": w2})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check(st["plan"]["remind"] == day(-17) and st["plan"]["due"] == day(-13) and st["plan"]["late"] and not st["plan"]["rush"],
          "时间推进: shows up 3 days after signing, late after 7")
    check(st["draft"]["due"] == day(5 - 60) and st["draft"]["late"] and st["draft"]["rush"], "出图&报价 60 days before; once late: 加急")
    check(st["intent"]["due"] == day(5 - 60) and st["intent"]["rush"], "设计意向 (时间推进 not done yet): by 出图's day, so 加急 too")
    check(st["final"]["due"] == day(5 - 45) and st["final"]["late"] and not st["final"]["rush"], "定稿&报价确认 by 45 days before")
    check(st["make"]["remind"] == day(5 - 45) and st["make"]["due"] == day(5 - 10), "定制: from 45 days before, late after 10 days before")
    check(st["meeting"]["due"] == day(5 - 3) and not st["meeting"]["late"], "婚前会议 3 days before (the default the user can change)")
    check(st["setup"]["remind"] == day(4) and st["setup"]["due"] == day(5), "布置: the day before or on the day")
    check(j["booking"]["rush"], "the booking says 加急")
    code, j = site.s(bob, "list")
    due = j["due"]
    check([x["due"] for x in due] == sorted(x["due"] for x in due) and due and due[0]["late"], "今天要做的: by day, the late ones first")
    check(not any(x["step"] == "setup" for x in due), "布置 is not listed before the day before")
    check(any(x["step"] == "meeting" and not x["late"] for x in due), "婚前会议 listed ahead of its day")
    it = next((x for x in due if x["step"] == "plan"), {})
    check(it.get("late") and it.get("late_days") == 13 and it.get("who") == ["阿博"], "时间推进 13 days late, with who does it")
    it = next((x for x in due if x["step"] == "intent"), {})
    check(it.get("rush") and it.get("assist") and w2 in it.get("assist_text", "") and "测试丙&测试丁" in it["assist_text"]
          and "_schedule/" in it["assist_text"] and "{" + "title}" not in it["assist_text"], "让助手做: the site's words with the booking filled in")
    check(not any(x.get("assist") for x in due if x["step"] != "intent"), "让助手做 only where the site gives words")
    code, j = site.s(bob, "advance", {"id": w2, "to": "make"})
    code, j = site.s(bob, "list")
    b2 = j["bookings"][0]
    check(b2["near"] and not b2["warn"], "at 定制: still near, no longer yellow")
    check(not any(x["step"] in ("plan", "intent", "direction", "draft", "final") for x in j["due"]), "steps passed are not due any more")

    # 4. Folders.
    m = json.loads((runtime / "schedule-folders.json").read_text(encoding="utf-8"))
    names = {b["id"]: b["folder_name"] for b in lx["bookings"]}
    check(m["root"] == "_schedule" and m["folders"].get(names[w1]) == ["amy", "cat"] and m["folders"].get(names[w2]) == ["bob"],
          "who opens each folder: the people on it")
    f1 = company / "_schedule" / names[w1]
    check(all((f1 / sub).is_dir() for sub in ("设计意向", "出图", "定稿")), "the folder has the steps' subfolders")
    check(names[w1].startswith(day(40)) and "测试甲&测试乙" in names[w1], "the folder is named by the day and the names")
    check(la["bookings"][0]["folder"].endswith("/_schedule/" + names[w1]), "the desk gets the folder's path")
    acts = [json.loads(x).get("action") for x in ledger.read_text(encoding="utf-8").splitlines()]
    check("secure-folders" in acts, "a change of people runs secure-folders.ps1")
    board = tickets.Board(runtime / "tickets.json", company)
    rel1, rel2 = "_schedule/%s/设计意向/a.pdf" % names[w1], "_schedule/%s/出图/b.pdf" % names[w2]
    who = lambda l: {"login": l, "role": "employee", "dept": "company"}  # noqa: E731
    check(board.may_read(who("amy"), {}, rel1) and not board.may_read(who("amy"), {}, rel2), "a task card: amy reaches her booking's folder, not bob's")
    check(board.may_read({"login": "boss", "role": "admin"}, {}, rel2), "an admin reaches every booking's folder")

    # 5. The admin moves people: amy off, bob on.
    n_before = acts.count("secure-folders")
    code, j = site.s(boss, "assign", {"id": w1, "team": [{"login": "bob", "role": "lead"}, {"login": "cat", "role": "design"}]})
    check(code == 200 and j.get("folder_ready") is True, "moved: the answer comes after the folder rights")
    code, j = site.s(amy, "list")
    check(j["bookings"] == [] and j["due"] == [], "amy's very next call: the booking is gone")
    code, j = site.s(amy, "get", {"id": w1})
    check(code == 404, "and she cannot read it by id")
    code, j = site.s(bob, "list")
    check({b["id"] for b in j["bookings"]} == {w1, w2}, "bob sees it at once")
    m = json.loads((runtime / "schedule-folders.json").read_text(encoding="utf-8"))
    check(m["folders"][names[w1]] == ["bob", "cat"], "the folder list follows")
    check(not board.may_read(who("amy"), {}, rel1), "amy's task cards lose the folder too")
    acts = [json.loads(x).get("action") for x in ledger.read_text(encoding="utf-8").splitlines()]
    check(acts.count("secure-folders") > n_before, "secure-folders.ps1 ran again")

    # Changes are written down: who, when, what; never a phone's value.
    code, j = site.s(bob, "update", {"id": w1, "fields": {"phone": "13800000009", "style": "复古"}, "status": "暂定"})
    check(code == 200 and j["booking"]["status"] == "tentative", "bob changes fields and the status")
    lines = [json.loads(x) for x in (runtime / "schedule-audit.jsonl").read_text(encoding="utf-8").splitlines()]
    upd = [x for x in lines if x["do"] == "update"][-1]
    check(upd["who"] == "bob" and upd["booking"] == w1 and upd["at"][:10] == TODAY.isoformat(), "the audit line: who, when, which")
    check({c["field"] for c in upd["changes"]} == {"联系电话", "风格", "状态"} and "13800000009" not in json.dumps(upd)
          and any(c["field"] == "风格" and c["to"] == "复古" for c in upd["changes"]), "what changed; a phone's value is not written")
    check(any(x["do"] == "assign" and "不再有 阿美" in x["what"] for x in lines), "the audit says who was taken off")
    log = (root / "logs" / "schedule.log").read_text(encoding="utf-8")
    check("13800000" not in log and "测试" not in log, "the request log has no names or phones")
    code, j = site.s(boss, "audit", {"days": 1})
    check(code == 200 and len(j["lines"]) >= 6, "the admin reads every change")
    code, j = site.s(bob, "audit", {})
    check(code == 403, "an employee does not")

    # An employee's own new booking: they are on it; an admin's without people waits in 待分配.
    code, j = site.s(amy, "create", {"date": day(90), "fields": {"bride": "测试戊", "groom": "测试己"}})
    w4 = j["booking"]["id"]
    check(code == 200 and [m["login"] for m in j["booking"]["team"]] == ["amy"] and j["booking"]["stage"] == "follow"
          and j["booking"]["status"] == "tentative", "amy's new enquiry: she is on it, 有客跟进, 暂定")
    code, j = site.s(amy, "create", {"date": day(90), "fields": {"bride": "测试戊", "groom": "测试己"}})
    check(code == 409, "the same booking twice is refused")
    code, j = site.s(boss, "create", {"date": day(120), "stage": "follow", "fields": {"bride": "测试庚"}})
    w5 = j["booking"]["id"]
    code, j = site.s(boss, "get", {"id": w5})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check([k for k, s in st.items() if s.get("open")] == ["follow"] and st["follow"]["remind"] == TODAY.isoformat()
          and st["follow"]["due"] == day(30) and st["follow"]["due_label"] == "持续跟进", "an enquiry: 持续跟进 for a month, nothing later due")
    cfg0 = schedule_api.load_config(runtime)
    for age, shown in ((44, True), (45, False), (58, True)):
        b = {"date": day(200), "stage": "follow", "done": {}, "created_at": day(-age) + "T10:00:00"}
        sf = schedule_api.steps_of(cfg0, b, TODAY)[0]
        check(sf["open"] and not sf["late"] and sf.get("again") and sf["due_label"] == "偶尔跟进" and (sf["remind"] == TODAY.isoformat()) == shown,
              "past the month: 偶尔跟进 every 14 days, never late (made %d days ago: %s today)" % (age, "shown" if shown else "not"))
    code, j = site.s(amy, "archive", {"id": w4, "reason": "客人不要了"})
    check(code == 200 and j["booking"]["archived"], "before signing, the person on it marks 客人不要了")
    code, j = site.s(cat, "archive", {"id": w1})
    check(code == 403, "a signed booking: only an admin archives it (%s)" % code)
    code, j = site.s(amy, "archive", {"id": w4, "archived": False})
    check(code == 403, "and only an admin brings one back")
    code, j = site.s(boss, "list")
    check(j["unassigned"] == [w5], "待分配: the admin's new enquiry, not amy's")
    code, j = site.s(boss, "archive", {"id": w5})
    code, j = site.s(boss, "list")
    check(j["unassigned"] == [], "archived: out of 待分配")

    # The morning report and each person's reminder.
    code, j = site.post("/company/ext/schedule/daily", {}, "dsh_service_for_the_proof_0001")
    check(code == 200 and j["title"].startswith("今天到期的婚礼") and any("测试丙&测试丁" in x for x in j["lines"]), "早报: the steps due, with who")
    code, j = site.post("/company/ext/schedule/daily", {}, "dsh_service_for_the_proof_0001", xff="10.0.0.9")
    check(code == 403, "早报's door: not through the site's entry")
    code, j = site.post("/company/ext/schedule/daily", {}, bob)
    check(code == 403, "早报's door: not with a person's token")
    cfg = schedule_api.load_config(runtime)
    ppl = {l: {"login": l, "name": n, "status": "active"} for l, _, n in
           [("boss", 0, "老板"), ("amy", 0, "阿美"), ("bob", 0, "阿博"), ("cat", 0, "小猫"), ("dan", 0, "老丹")]}
    rem = schedule_api.reminders(cfg, runtime, ppl)
    check(set(rem) <= {"bob", "cat"} and "bob" in rem and "测试甲&测试乙" in rem["bob"] and "已过" in rem["bob"], "reminders: each person their own steps due")
    check("加急" in rem["bob"], "reminders say 加急")

    # 已收中期款: ticked on the booking by the people on it.
    code, j = site.s(bob, "check", {"id": w1, "check": "已收中期款"})
    ck = {c["id"]: c for c in j["booking"]["checks"]}
    check(code == 200 and ck["mid_paid"]["on"] and ck["mid_paid"]["by"] == "阿博" and ck["mid_paid"]["at"] == TODAY.isoformat(), "bob ticks 已收中期款")
    code, j = site.s(cat, "get", {"id": w1})
    check(any(c["id"] == "mid_paid" and c["on"] for c in j["booking"]["checks"]) and any(h["do"] == "check" and h["who"] == "阿博" for h in j["booking"]["history"]),
          "cat sees it, and who ticked it")
    code, j = site.s(amy, "check", {"id": w1, "check": "mid_paid"})
    check(code == 404, "someone not on the booking cannot")
    code, j = site.s(bob, "check", {"id": w1, "check": "乱写"})
    check(code == 400, "an unknown check is refused")
    code, j = site.s(bob, "check", {"id": w1, "check": "mid_paid", "on": False})
    check(code == 200 and not any(c["on"] for c in j["booking"]["checks"]), "and untick it")

    # The numbers an admin changes (settings).
    code, j = site.s(amy, "settings", {})
    check(code == 403, "only an admin reads or changes the time limits")
    code, j = site.s(boss, "settings", {})
    sd = {x["id"]: x for x in j["stages"]}
    check(code == 200 and sd["make"]["due"]["remind"] == -45 and not sd["make"]["changed"] and any(a["id"] == "start" for a in j["anchors"]),
          "settings: each step's due and where it can count from")
    code, j = site.s(boss, "settings", {"due": {"婚前会议": {"from": "date", "days": -5, "remind": -12}}})
    check(code == 200 and {x["id"]: x for x in j["stages"]}["meeting"]["changed"], "the admin moves 婚前会议 to 5 days before")
    code, j = site.s(bob, "get", {"id": w2})
    sm = {s["id"]: s for s in j["booking"]["steps"]}["meeting"]
    check(sm["due"] == day(0) and sm["remind"] == day(-7), "every booking follows at once")
    for bad_due, why in (({"from": "date", "days": -10, "remind": -3}, "reminder after late"), ({"from": "setup", "days": 1}, "a later step to count from"),
                         ({"from": "date", "days": "x"}, "not a number"), ({"from": "date"}, "no days")):
        code, j = site.s(boss, "settings", {"due": {"meeting": bad_due}})
        check(code == 400, "settings refuse %s (%s)" % (why, code))
    code, j = site.s(boss, "settings", {"due": {"meeting": "default"}})
    check(code == 200 and not {x["id"]: x for x in j["stages"]}["meeting"]["changed"], "back to the default")
    lines = [json.loads(x) for x in (runtime / "schedule-audit.jsonl").read_text(encoding="utf-8").splitlines()]
    check(sum(1 for x in lines if x["do"] == "settings" and x["who"] == "boss") == 2, "the audit has who changed the time limits")
    check(schedule_api.add_days(date(2026, 12, 4), 1, True) == date(2026, 12, 7) and schedule_api.add_days(date(2026, 12, 7), -1, True) == date(2026, 12, 4),
          "working days skip the weekend")
    check("amy" not in rem, "no reminder about a booking one is no longer on")

    # Import: a table exported as CSV (made-up rows).
    csv_text = ("档期表,,,,\n日期,新娘,新郎,场地,状态\n"
                "%d/3/8,测试一,测试二,花园,\n" % (TODAY.year + 1) +
                "3月9日,测试三,测试四,酒店,暂定\n"
                "%s,测试五,测试六,教堂,\n" % day(-30) +
                "下周,测试七,测试八,,\n,,,,\n")
    code, j = site.s(amy, "import", {"csv": csv_text})
    check(code == 403, "only an admin imports")
    code, j = site.s(boss, "import", {"csv": csv_text, "dry": True, "year": TODAY.year + 1})
    check(code == 200 and j["dry"] and j["new"] == 3 and j["tentative"] == 1 and len(j["bad"]) == 1, "a dry run: 3 new, 1 暂定, 1 bad date (%s)" % json.dumps({k: j.get(k) for k in ("new", "tentative", "bad", "error")}, ensure_ascii=False))
    check(j["no_year"] == 1 and j["year"] == TODAY.year + 1, "a dry run says how many dates had no year, and which year they were given")
    code, j = site.s(boss, "list")
    n0 = len(j["bookings"])
    code, j = site.s(boss, "import", {"csv": csv_text, "year": TODAY.year + 1})
    pv = {p["title"]: p for p in j["preview"]}
    check(code == 200 and j["new"] == 3 and pv["测试五&测试六"]["stage"] == "完成" and pv["测试一&测试二"]["stage"] == "时间推进"
          and pv["测试三&测试四"]["status"] == "暂定" and pv["测试三&测试四"]["stage"] == "签单", "imported: past ones 完成, signed ones at 时间推进, 暂定 kept")
    code, j = site.s(boss, "list")
    check(len(j["bookings"]) == n0 + 3 and len(j["unassigned"]) == 2, "the coming imported bookings wait in 待分配")
    code, j = site.s(boss, "import", {"csv": csv_text, "year": TODAY.year + 1})
    check(j["new"] == 0 and j["existing"] == 3, "importing again adds nothing")
    staged = ("日期,新娘,新郎,阶段\n%d/5/1,测试九,测试十,持续跟进\n%d/5/2,测试十一,测试十二,随便写\n%d/5/3,测试十三,测试十四,定稿&报价确认\n"
              % (TODAY.year + 1, TODAY.year + 1, TODAY.year + 1))
    code, j = site.s(boss, "import", {"csv": staged, "dry": True})
    pv = {p["title"]: p for p in j.get("preview", [])}
    check(code == 200 and j["new"] == 2 and pv["测试九&测试十"]["stage"] == "有客跟进" and pv["测试十三&测试十四"]["stage"] == "定稿&报价确认"
          and [b["why"] for b in j["bad"]] == ["阶段看不懂：随便写"], "a 阶段 column: a step's name or its due name; one it can't read is listed, not guessed")
    # The people by the role columns (a login or a name on the roster), the signing day.
    teamed = ("DATE,NAME-新娘,NAME-新郎,PLACE,狀態,策划,设计,執行,签单日期\n"
              "%s,测试子,测试丑,花园,出意向,阿美(主),CAT,某某人/bob,%s\n" % (day(100), day(-6)) +
              "%s,,,湖边草坪,等意向,,,,\n%s,,,,,,,,\n" % (day(101), day(102)))
    code, j = site.s(boss, "import", {"csv": teamed, "dry": True})
    check(j.get("no_name") == 1 and any(x["title"] == "湖边草坪（没写名字）" for x in j["preview"]) and [b["why"] for b in j["bad"]] == ["没有名字"],
          "a row with the place but no names is kept by its place (and said so); one with neither is not")
    j["preview"] = [x for x in j["preview"] if x["title"] != "湖边草坪（没写名字）"]
    check(code == 200 and j["new"] == 2 and j["assigned"] == 1 and j["people_unknown"] == ["某某人"]
          and j["preview"][0]["team"] == "阿美（策划）、小猫（设计）、阿博（现场执行）", "the role columns: on the roster by name or login (any case, a note in brackets dropped); one it does not have is listed")
    code, j = site.s(boss, "import", {"csv": teamed})
    check(code == 200 and j.get("folder_ready") is True, "imported with people: the folder rights are made before the answer")
    code, j = site.s(amy, "find", {"q": "测试子"})
    b6 = (j.get("bookings") or [{}])[0]
    st = {s["id"]: s for s in b6.get("steps", [])}
    check(b6.get("fields", {}).get("note") == "出意向" and st.get("sign", {}).get("done_at") == day(-6) and st.get("plan", {}).get("due") == day(1),
          "amy sees it at once; 狀態 kept as 进度备注; 时间推进 counted from the signing day")
    m = json.loads((runtime / "schedule-folders.json").read_text(encoding="utf-8"))
    check(m["folders"].get(b6.get("folder_name")) == ["amy", "bob", "cat"], "the folder list has the imported booking's people")
    check(schedule_api.parse_day("2026年12月20日") == "2026-12-20" and schedule_api.parse_day("12/20/26") == "2026-12-20"
          and schedule_api.parse_day("12.20", 2027) == "2027-12-20" and schedule_api.parse_day("2026-2-30") is None, "dates as tables write them")

    # 改到某一步 (advance with jump; the user, 2026-12-03: 「加上」): an imported booking that is really further on, put right
    # in one go. The wedding in 2 days, signed 40 days ago, still at 设计意向: everything after it is late and 加急.
    code, j = site.s(boss, "create", {"date": day(2), "signed": True, "at": day(-40), "stage": "intent",
                                      "team": [{"login": "dan", "role": "lead"}], "fields": {"bride": "测试寅", "groom": "测试卯", "venue": "山顶"}})
    w7 = j["booking"]["id"]
    code, j = site.s(dan, "today", {})
    mine7 = [x for x in j["items"] if x["booking"] == w7]
    check(code == 200 and len(mine7) >= 4 and any(x.get("rush") for x in mine7), "two days away at 设计意向: %d steps due, 加急 among them" % len(mine7))
    code, j = site.s(cat, "advance", {"id": w7, "to": "setup", "jump": True})
    check(code == 404, "someone not on the booking cannot put it at another step (%s)" % code)
    code, lr = site.s(boss, "list")
    rev0 = lr["rev"]
    code, j = site.s(dan, "advance", {"id": w7, "to": "布置", "jump": True})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check(code == 200 and j["booking"]["stage"] == "setup" and all(st[k]["state"] == "done" and st[k]["done_at"] is None
          for k in ("intent", "direction", "draft", "final", "make", "meeting")) and st["sign"]["done_at"] == day(-40)
          and st["setup"]["state"] == "now", "forward to 布置: the steps passed done, days not known; the signing day kept")
    check("直接改到「布置」" in j["what"] and "原来在「设计意向」" in j["what"] and "日期不知道" in j["what"], "the answer says from where to where")
    check(not j["booking"]["rush"], "no longer 加急")
    data = json.loads((runtime / "schedule-data.json").read_text(encoding="utf-8"))
    b7 = next(b for b in data["bookings"] if b["id"] == w7)
    check(b7["done"].get("draft", "x") is None and b7["done"].get("intent", "x") is None and b7["since"] == TODAY.isoformat(),
          "stored as done[step] = null, and the day it was put there")
    code, j = site.s(boss, "list", {"rev": rev0, "day": lr["day"]})
    check(not j.get("same") and j["rev"] > rev0 and next(b for b in j["bookings"] if b["id"] == w7)["stage"] == "setup", "the others see it with their next call")
    code, j = site.s(dan, "today", {})
    check(not [x for x in j["items"] if x["booking"] == w7], "its 今天要做的 are gone (布置 shows up the day before)")
    lines = [json.loads(x) for x in (runtime / "schedule-audit.jsonl").read_text(encoding="utf-8").splitlines()]
    a7 = [x for x in lines if x["booking"] == w7 and x["do"] == "advance"]
    check(a7 and a7[-1]["who"] == "dan" and "设计意向" in a7[-1]["what"] and "布置" in a7[-1]["what"], "the audit: who, from which step to which")
    code, j = site.s(dan, "advance", {"id": w7, "to": "draft", "jump": True})
    st = {s["id"]: s for s in j["booking"]["steps"]}
    check(code == 200 and j["booking"]["stage"] == "draft" and st["draft"]["state"] == "now" and st["make"]["state"] != "done"
          and st["direction"]["state"] == "done" and "直接改回「出图&报价」" in j["what"] and "原来在「布置」" in j["what"],
          "back to 出图&报价 (no back: true needed): it and the later steps undone, the earlier kept")
    check(j["booking"]["rush"], "and 加急 again: 出图 is late")
    code, j = site.s(dan, "advance", {"id": w7, "to": "draft", "jump": True})
    check(code == 200 and j.get("unchanged"), "to the step it is at: nothing changes")
    # An enquiry put at 设计意向: signed (as passing 签单 always is), and 设计意向's days count from today.
    code, j = site.s(boss, "create", {"date": day(200), "stage": "follow", "team": ["dan"], "fields": {"bride": "测试辰"}})
    w8 = j["booking"]["id"]
    check(j["booking"]["status"] == "tentative", "an enquiry is 暂定")
    code, j = site.s(dan, "advance", {"id": w8, "to": "intent", "jump": True})
    si = {s["id"]: s for s in j["booking"]["steps"]}["intent"]
    check(code == 200 and j["booking"]["status"] == "signed" and si["remind"] == schedule_api.add_days(TODAY, 7, True).isoformat()
          and si["due"] == schedule_api.add_days(TODAY, 30, True).isoformat(), "past 签单: 已签; 设计意向 7 to 30 working days from today")

    # company-schedule-v2 (2026-12-04: the site's admin's list): special notes, 搭建 and 音响, people at 新建, the
    # preparation table and the day's plan, the meeting sheet, each person's plan. vic is a visitor: an employee on no
    # booking, who must see nothing of them, the sheet included.
    vic = site.login("vic")
    code, c = site.s(boss, "config")
    check({"搭建", "音响", "现场执行"} <= {r["name"] for r in c["roles"]}, "roles: 搭建, 音响 and 现场执行 with the others")
    code, j = site.s(boss, "create", {"date": day(120), "signed": True, "text": "新娘对花粉过敏",
                                      "fields": {"bride": "测试申", "groom": "测试酉", "venue": "花园", "scheme": "方案一"},
                                      "team": [{"login": "amy", "role": "设计"}, {"login": "bob", "role": "策划"}, {"login": "cat", "role": "顾问"},
                                               {"login": "dan", "role": "搭建"}, {"login": "amy", "role": "音响"}, {"login": "bob", "role": "现场执行"}]})
    w10 = j["booking"]["id"]
    got = {(m["login"], m["role"]) for m in j["booking"]["team"]}
    check(code == 200 and {("amy", "design"), ("bob", "planner"), ("cat", "consult"), ("dan", "build"), ("amy", "sound"), ("bob", "exec")} <= got,
          "新建 with its people: 设计, 策划, 顾问, 搭建, 音响, 现场执行")
    code, g = site.s(amy, "get", {"id": w10})
    check(code == 200 and [n["text"] for n in g["booking"]["notes"]] == ["新娘对花粉过敏"] and g["booking"]["notes"][0]["by"] == "老板",
          "新建 with a note: the first special note, by who made the booking")
    code, j = site.s(amy, "note", {"id": w10, "text": "签到台要两张"})
    n2 = j["notes"][-1]["id"] if code == 200 else ""
    check(code == 200 and j["notes"][-1]["by"] == "阿美" and j["notes"][-1]["at"][:10] == TODAY.isoformat(), "amy (on it) writes a note: who and when")
    code, j = site.s(bob, "note", {"id": w10, "note": n2, "text": "签到台要三张"})
    nn = {n["id"]: n for n in j.get("notes", [])}
    check(code == 200 and nn[n2]["text"] == "签到台要三张" and nn[n2]["by"] == "阿美" and [e["by"] for e in nn[n2]["edits"]] == ["阿博"],
          "bob changes it: still amy's note, and bob changed it")
    code, j = site.s(bob, "note", {"id": w10, "note": n2, "delete": True})
    check(code == 403, "bob cannot remove amy's note")
    for who_, body in ((vic, {"id": w10, "text": "x"}), (vic, {"id": w10, "note": n2, "text": "x"})):
        code, j = site.s(who_, "note", body)
        check(code == 404, "the visitor cannot write or change a note (%s)" % code)

    # company-ext-chain-v1 (2026-12-04: the agent is shown 20000 characters of an answer): ask for less. A booking read
    # whole with its tables is longer than that; in parts it is not, and one row of the day's plan is changed where it is.
    code, whole = site.s(amy, "get", {"id": w10})
    code, base = site.s(amy, "get", {"id": w10, "parts": []})
    bb = base["booking"]
    check(code == 200 and len(json.dumps(whole, ensure_ascii=False)) > 20000 and len(json.dumps(base, ensure_ascii=False)) < 8000,
          "get whole is over the agent's 20000 characters; get with parts: [] is a fraction of it")
    check(all(k not in bb for k in ("prep", "day_plan", "history", "assist_text")) and bb["notes"] and bb["steps"]
          and bb["more"]["prep"]["total"] == whole["booking"]["prep"]["total"] and len(bb["more"]["day_plan"]["sections"]) == len(whole["booking"]["day_plan"]["sections"])
          and bb["more"]["history"] == len(whole["booking"]["history"]), "parts: []: the booking, its notes and steps, and what the three large parts hold")
    code, j = site.s(amy, "get", {"id": w10, "parts": ["prep"]})
    check(code == 200 and j["booking"]["prep"] == whole["booking"]["prep"] and "day_plan" not in j["booking"], "parts: [prep]: the preparation table only")
    code, j = site.s(amy, "get", {"id": w10, "parts": ["day_plan"], "section": 1})
    dp = j["booking"]["day_plan"]
    check(code == 200 and dp["sections"] == [whole["booking"]["day_plan"]["sections"][1]] and dp["section"] == 1 and dp["contacts"]
          and len(json.dumps(j, ensure_ascii=False)) < 14000, "parts: [day_plan], section: 1: that section of the day's plan, with the contacts")
    code, j = site.s(amy, "get", {"id": w10, "parts": "history"})
    check(code == 200 and j["booking"]["history"] == whole["booking"]["history"], "parts: history")
    for body in ({"id": w10, "parts": ["all"]}, {"id": w10, "parts": ["day_plan"], "section": 9}, {"id": w10, "parts": ["day_plan"], "section": "x"}):
        code, j = site.s(amy, "get", body)
        check(code == 400, "get: a part or a section that is not there is refused (%s)" % code)
    sec0 = whole["booking"]["day_plan"]["sections"][0]
    r1 = sec0["groups"][0]["rows"][1]
    code, j = site.s(amy, "dayplan", {"id": w10, "rows": [{"section": 0, "group": 0, "row": 1, "item": r1["item"], "set": {"time": "6:30", "who": "新郎本人", "x": "y"}}]})
    check(code == 200 and j["changed"] == [{"section": 0, "group": 0, "row": 1, "item": r1["item"], "from": {"time": r1["time"], "who": r1["who"]},
                                           "to": {"time": "6:30", "who": "新郎本人"}}]
          and j["day_plan"]["edited"] and j["day_plan"]["sections"] == [s["title"] for s in whole["booking"]["day_plan"]["sections"]]
          and "contacts" not in j["day_plan"], "dayplan rows: one row changed, the answer says from what to what (and is short)")
    code, after = site.s(amy, "get", {"id": w10})
    s2 = after["booking"]["day_plan"]["sections"]
    want = json.loads(json.dumps(whole["booking"]["day_plan"]["sections"]))
    want[0]["groups"][0]["rows"][1].update(time="6:30", who="新郎本人")
    check(s2 == want, "dayplan rows: every other row, group and section is as it was")
    code, j = site.s(amy, "dayplan", {"id": w10, "rows": [{"section": 0, "group": 0, "row": 0, "item": "不是这一行", "set": {"time": "1:00"}}]})
    check(code == 409 and "不是" in j["error"], "dayplan rows: a row that is not the one named is not changed (409)")
    for body in ({"rows": [{"section": 0, "group": 0, "row": 999, "set": {"time": "1"}}]}, {"rows": [{"section": 7, "group": 0, "row": 0, "set": {"time": "1"}}]},
                 {"rows": [{"section": 0, "group": 0, "row": 0, "set": {"x": "1"}}]}, {"rows": []}, {"add": [{"section": 0, "group": 0, "row": {"time": "1:00"}}]}):
        code, j = site.s(amy, "dayplan", dict(body, id=w10))
        check(code == 400, "dayplan rows: out of range, nothing to set, or a new row without its item is refused (%s %s)" % (code, body))
    n_rows = len(s2[0]["groups"][0]["rows"])
    code, j = site.s(amy, "dayplan", {"id": w10, "add": [{"section": 0, "group": 0, "after": 1, "row": {"time": "6:45", "item": "加的一行", "who": "策划"}}],
                                      "rows": [{"section": 0, "group": 0, "row": 0, "delete": True}]})
    code2, after = site.s(amy, "get", {"id": w10, "parts": ["day_plan"], "section": 0})
    rows_ = after["booking"]["day_plan"]["sections"][0]["groups"][0]["rows"]
    check(code == 200 and len(rows_) == n_rows and rows_[0]["time"] == "6:30" and rows_[1]["item"] == "加的一行" and rows_[1]["time"] == "6:45"
          and rows_[2] == s2[0]["groups"][0]["rows"][2] and {"deleted", "added"} <= {k for c_ in j["changed"] for k in c_},
          "dayplan: a row removed and a row added after the row named, both counted in the table as it was read")
    code, j = site.s(vic, "dayplan", {"id": w10, "rows": [{"section": 0, "group": 0, "row": 0, "set": {"time": "1"}}]})
    check(code == 404, "the visitor cannot change a row")
    lab = next(c["label"] for c in whole["booking"]["day_plan"]["contacts"] if not c["auto"])
    code, j = site.s(amy, "dayplan", {"id": w10, "contacts": {lab: "海滨路 8 号", "没有这一栏": "x"}, "rows": [{"section": 0, "group": 0, "row": 0, "set": {"note": "带伞"}}]})
    check(code == 200 and j["contacts"] == {lab: "海滨路 8 号"} and j["changed"][0]["to"] == {"note": "带伞"}, "dayplan: a row and a contact line in one call, both answered")
    site.s(amy, "dayplan", {"id": w10, "reset": True})
    code, full = site.s(boss, "list", {})
    code, bl = site.s(boss, "list", {"brief": True})
    going = [v for v in full["bookings"] if not v["archived"] and not v["complete"]]
    check(code == 200 and bl["total"] == len(full["bookings"]) and bl["going"] == len(going) == len(bl["bookings"])
          and set(bl["bookings"][0]) == set(schedule_api.BRIEF_KEYS) | {"team"} and "steps" not in bl["bookings"][0]
          and len(json.dumps(bl, ensure_ascii=False)) * 3 < len(json.dumps(full, ensure_ascii=False)), "list brief: the bookings under way, a short line each")
    one = next(v for v in bl["bookings"] if v["id"] == w10)
    check("阿美（设计）" in one["team"] and one["title"] == "测试申&测试酉", "list brief: the name and who is on it, in words")
    code, j = site.s(boss, "list", {"brief": True, "all": True})
    check(len(j["bookings"]) == bl["total"], "list brief, all: the finished and archived ones too")
    code, j = site.s(boss, "list", {"brief": True, "from": day(119), "to": day(121)})
    check([v["id"] for v in j["bookings"]] == [w10], "list brief: from and to")
    code, j = site.s(vic, "list", {"brief": True})
    check(code == 200 and j["bookings"] == [] and j["total"] == 0, "list brief: the visitor sees none")
    code, j = site.s(amy, "find", {"q": "测试申", "brief": True})
    check(code == 200 and [v["id"] for v in j["bookings"]] == [w10] and "steps" not in j["bookings"][0], "find brief")
    code, sh = site.s(boss, "sheet", {})
    code, j = site.s(boss, "sheet", {"q": "测试申"})
    check(code == 200 and [r["id"] for r in j["rows"]] == [w10] and len(sh["rows"]) > 1, "sheet: q")
    code, j = site.s(boss, "sheet", {"from": day(119), "to": day(121)})
    check([r["id"] for r in j["rows"]] == [w10], "sheet: from and to")
    code, pl = site.s(boss, "plan", {})
    code, j = site.s(boss, "plan", {"brief": True})
    check(code == 200 and len(j["people"]) == len(pl["people"]) and set(j["people"][0]) == {"login", "name", "count", "late", "today"}, "plan brief: each person's numbers")
    code, j = site.s(boss, "plan", {"who": "阿美"})
    check(code == 200 and [x["login"] for x in j["people"]] == ["amy"] and j["people"][0]["bookings"], "plan who: one person, by name or login")
    code, j = site.s(amy, "note", {"id": w10, "text": "长" * 501})
    check(code == 400, "500 characters at most")
    lines = [json.loads(x) for x in (runtime / "schedule-audit.jsonl").read_text(encoding="utf-8").splitlines()]
    nl = [x for x in lines if x["booking"] == w10 and x["do"] == "note"]
    check(len(nl) == 3 and nl[-1]["who"] == "bob" and "改了阿美写的特殊备注" in nl[-1]["what"] and nl[-1]["changes"][0]["to"] == "签到台要三张",
          "the audit: who wrote, who changed whose note, from what to what")
    code, j = site.s(amy, "note", {"id": w10, "note": n2, "delete": True})
    check(code == 200 and [n["text"] for n in j["notes"]] == ["新娘对花粉过敏"], "amy removes her own")

    # The preparation table, counted back from the day as the template does (a wedding on 1/1: 八个月 is 5/1-5/31,
    # 一星期 12/24-12/31).
    cfg = schedule_api.load_config(runtime)
    pv = schedule_api.prep_view(cfg, {"date": "2027-01-01"}, date(2026, 12, 4), {})
    secs = {x["title"]: x for x in pv["sections"]}
    check((secs["婚礼倒计时八个月"]["start"], secs["婚礼倒计时八个月"]["end"]) == ("2026-05-01", "2026-05-31")
          and (secs["婚礼倒计时一个月"]["start"], secs["婚礼倒计时一个月"]["end"]) == ("2026-12-01", "2026-12-31")
          and (secs["婚礼倒计时一星期"]["start"], secs["婚礼倒计时一星期"]["end"]) == ("2026-12-24", "2026-12-31")
          and secs["婚礼大囍之日"]["start"] == "2027-01-01" and secs["婚礼项目预定情况"]["start"] == "", "筹备表: each section's days counted back from the wedding")
    check(pv["sections"][pv["now"]]["title"] == "婚礼倒计时一个月" and secs["婚礼倒计时八个月"]["state"] == "past" and secs["婚礼大囍之日"]["state"] == "later"
          and pv["total"] == 62 and pv["done"] == 0, "12/4 for a 1/1 wedding: 倒计时一个月 now, the earlier ones past; 62 items")
    code, j = site.s(amy, "prep", {"id": w10, "item": "确认婚礼设计意向"})
    check(code == 200 and j["prep"]["done"] == 1 and any(it["on"] and it["by"] == "阿美" for x in j["prep"]["sections"] for it in x["items"]),
          "amy ticks an item: who and when")
    code, j = site.s(vic, "prep", {"id": w10, "item": "p01"})
    check(code == 404, "the visitor cannot")
    code, j = site.s(amy, "prep", {"id": w10, "item": "乱写"})
    check(code == 400, "an item the table does not have")

    # The day's plan: the template, filled from the booking; changed on this booking only.
    code, g = site.s(bob, "get", {"id": w10})
    dp = g["booking"]["day_plan"]
    ct = {x["label"]: x["value"] for x in dp["contacts"]}
    check(g["booking"]["prep"]["done"] == 1 and len(g["booking"]["prep"]["sections"]) == 11, "the booking carries its 筹备表")
    check(ct["新娘"] == "测试申" and ct["新郎"] == "测试酉" and ct["婚宴地址"] == "花园" and ct["婚礼策划师"] == "阿博" and ct["婚宴时间"] == day(120)
          and [x["title"] for x in dp["sections"]] == ["男方当日行程", "女方当日行程", "具体仪式流程"] and dp["from"] == schedule_api._idx(cfg, "meeting")
          and not dp["edited"], "当日流程表: the template's three timelines, the contacts filled from the booking; shown from 婚前会议")
    check(not re.search(r"1[3-9]\d{9}", json.dumps(dp, ensure_ascii=False)), "no phone number from the template")
    # company-schedule-crew-v1: who works the booking, the company's own people apart from the people from outside.
    crew = g["booking"]["crew"]
    check(crew["staff"] == [{"role": "策划", "who": "阿博"}, {"role": "顾问", "who": "小猫"}, {"role": "设计", "who": "阿美"},
                             {"role": "现场执行", "who": "阿博"}],
          "crew: the company's own people by role, in the site's order: %s" % crew["staff"])
    check([o["what"] for o in crew["outside"]] == ["搭建", "音响", "灯光", "花艺", "摄像团队（男家）", "摄像团队（女家）", "摄影团队（男家）", "摄影团队（女家）", "化妆师", "司仪团队"]
          and [o["who"] for o in crew["outside"][:2]] == ["老丹", "阿美"] and all(o["who"] == "" for o in crew["outside"][2:]),
          "crew: the people from outside (搭建, 音响, 灯光, 花艺, 四大金刚), each with what is written for it, empty when nothing is: %s" % crew["outside"])
    code, j = site.s(amy, "dayplan", {"id": w10, "contacts": {"司仪团队": "测试司仪"}})
    code, g2 = site.s(bob, "get", {"id": w10, "parts": []})
    check(code == 200 and {o["what"]: o["who"] for o in g2["booking"]["crew"]["outside"]}["司仪团队"] == "测试司仪" and "day_plan" not in g2["booking"],
          "crew: a contact line written on the booking is who does it; the short answer (parts) has it too")
    code, j = site.s(amy, "dayplan", {"id": w10, "reset": True})
    secs = dp["sections"]
    secs[0]["groups"][0]["rows"][1]["time"] = "6:30"
    code, j = site.s(amy, "dayplan", {"id": w10, "contacts": {"新人地址": "测试路 1 号", "不在模板里": "x"}, "sections": secs})
    jd = j.get("day_plan") or {}
    check(code == 200 and jd["edited"] and jd["sections"][0]["groups"][0]["rows"][1]["time"] == "6:30"
          and {x["label"]: x["value"] for x in jd["contacts"]}["新人地址"] == "测试路 1 号" and jd["by"] == "阿美", "amy changes a time and an address: kept on this booking, with who")
    code, j = site.s(vic, "dayplan", {"id": w10, "reset": True})
    check(code == 404, "the visitor cannot")
    code, j = site.s(amy, "dayplan", {"id": w10, "reset": True})
    check(code == 200 and not j["day_plan"]["edited"] and j["day_plan"]["sections"][0]["groups"][0]["rows"][1]["time"] == "7:00", "back to the template")
    check(any(x["do"] == "dayplan" and x["who"] == "amy" for x in (json.loads(y) for y in (runtime / "schedule-audit.jsonl").read_text(encoding="utf-8").splitlines())),
          "the audit has the day's plan changes")

    # The meeting sheet (总表): a row per booking under way that one sees, as the team's own sheet.
    data = json.loads((runtime / "schedule-data.json").read_text(encoding="utf-8"))
    last = schedule_api._idx(cfg, cfg["stages"][-1]["id"])
    under_way = lambda who: {b["id"] for b in data["bookings"] if not b.get("archived") and schedule_api._idx(cfg, b["stage"]) < last  # noqa: E731
                             and (who is None or any(m["login"] == who for m in b.get("team") or []))}
    code, sh = site.s(boss, "sheet")
    labels = [x["label"] for x in sh["columns"]]
    check(code == 200 and sh["title"] == "客户总表" and labels[:10] == ["日期", "新娘", "新郎", "人数", "场地", "风格", "收款状况", "设计方向", "设计方案", "状态"]
          and {"设计", "秘书", "策划", "顾问", "现场执行", "音响", "搭建", "特殊备注"} <= set(labels), "总表: the columns of the team's own sheet")
    check({x["tone"] for x in sh["columns"] if x["label"] in ("灯光", "花艺", "音响", "搭建", "现场执行")} == {"blue"} and sh["columns"][6]["tone"] == "grey",
          "总表: the blue and grey headers as theirs")
    r10 = dict(zip(labels, next(r for r in sh["rows"] if r["id"] == w10)["cells"]))
    check(r10["新娘"] == "测试申" and r10["设计方案"] == "方案一" and r10["搭建"] == "老丹" and r10["音响"] == "阿美" and r10["策划"] == "阿博"
          and r10["特殊备注"] == "新娘对花粉过敏" and r10["状态"].startswith("时间推进"), "a row: fields, the people by role, the step, the special notes")
    check({r["id"] for r in sh["rows"]} == under_way(None) and [r["cells"][0] for r in sh["rows"]] == sorted(r["cells"][0] for r in sh["rows"]),
          "the admin: every booking under way (not archived, not done), by day")
    code, sa = site.s(amy, "sheet")
    check(code == 200 and {r["id"] for r in sa["rows"]} == under_way("amy") and w10 in {r["id"] for r in sa["rows"]}, "amy's 总表: her bookings only")
    code, sv = site.s(vic, "sheet")
    code2, lv = site.s(vic, "list")
    code3, tv = site.s(vic, "today")
    check(code == 200 and sv["rows"] == [] and lv["bookings"] == [] and lv["due"] == [] and tv["items"] == [] and "unassigned" not in lv,
          "the visitor: an empty 总表, no bookings, nothing due")

    # Each person's plan, for the admins.
    code, pl = site.s(boss, "plan")
    byp = {x["login"]: x for x in pl.get("people", [])}
    d10 = next((b for b in byp.get("dan", {}).get("bookings", []) if b["id"] == w10), {})
    check(code == 200 and d10.get("roles") == ["搭建"] and byp["dan"]["count"] == len(under_way("dan")), "每人工作计划: dan has the booking as 搭建, and how many in hand")
    check(byp["amy"]["count"] == len(under_way("amy")) and all(x["booking"] in under_way("amy") | {b["id"] for b in data["bookings"] if any(m["login"] == "amy" for m in b.get("team") or [])}
                                                              for x in byp["amy"]["items"]), "each person's steps due are on their own bookings")
    check(byp["vic"]["count"] == 0 and byp["vic"]["items"] == [] and byp["vic"]["bookings"] == [], "the visitor: nothing in hand")
    check([x["count"] for x in pl["people"]] == sorted((x["count"] for x in pl["people"]), reverse=True), "the most in hand first")
    b10 = next(b for b in json.loads((runtime / "schedule-data.json").read_text(encoding="utf-8"))["bookings"] if b["id"] == w10)
    its = schedule_api.due_items(cfg, [b10], {l: {"login": l, "name": n} for l, n in (("amy", "阿美"), ("bob", "阿博"), ("cat", "小猫"), ("dan", "老丹"))}, TODAY, ahead=400)
    check(its and all(x["who"].count("阿美") == 1 and x["who"].count("阿博") == 1 for x in its), "one with two roles is named once in what is due")
    for who_ in (amy, vic):
        code, j = site.s(who_, "plan")
        check(code == 403, "only an admin reads everyone's plan (%s)" % code)


if __name__ == "__main__":
    main()
