#!/usr/bin/env python3
"""Proof for company-workbench-v1 (server/workbench_api.py, workbench_erp.py, workbench_import.py through people-api.py).

A stand-in ERPNext (scripts/fixtures/workbench/fake_erp.py: Frappe's REST shape, roles per doctype) and the people
service on a throwaway root with the site's config (scripts/fixtures/workbench/wedding.json, the bookings' from
scripts/fixtures/schedule/wedding.json) and made-up people and records (no customer's data). Proved:
  1  setup: the custom fields and the showcase DocTypes are made once (a second run makes none); the pack's own ERPNext
     user gets the sales / stock / projects roles and a key kept in runtime only; the roster sync's user cannot read
     opportunities, the pack's user can;
  2  import from an exported folder: enquiries, opportunities (each with a party of its own, not in the enquiries list),
     things with their picture and small copy, past orders as done bookings (lost ones archived, no folders, the
     won opportunity linked), a bookings table through 档期's own import; counts equal the tables; a second run adds
     nothing and never overwrites what someone changed since; names not on the roster are kept and listed; undo;
  3  who sees what: an admin everything; an employee the opportunities and enquiries they follow, receive or added,
     the bookings they are on; a thing or a showcase is everyone's, changed by an admin only;
  4  the preset filters count as the site says (open, overdue, never followed, lost, won, no follower: a name not on
     the roster still counts as someone); filters, search, paging;
  5  writing: a new opportunity (an employee's follows it), a 沟通记录 (counts up, now its last contact), lost by an
     employee is 流失待审核 until an admin confirms, 生成订单 makes a booking in 档期's own store (one store: 档期's
     list has it, the order list has it, a step moved here is moved there), an enquiry made an opportunity;
  6  the calendar (orders and open opportunities on their day), the first page's numbers, 销售统计, tasks, pictures;
  7  through the people service: a site without runtime/workbench.json has no 工作台; the routes with a desk token
     (none: 401); a picture by GET; the Caddy route and install script are there (ASCII, installs the route, sets up
     ERPNext, restarts 4181), the site's brand patch knows the workbench and cases tabs.
Ends with WORKBENCH_PROVE_OK=1.
"""
from __future__ import annotations

import csv
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from contextlib import redirect_stdout
from datetime import date, datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
API = ROOT / "server" / "people-api.py"
CFG = HERE / "fixtures" / "workbench" / "wedding.json"
SCFG = HERE / "fixtures" / "schedule" / "wedding.json"
sys.path.insert(0, str(ROOT / "server"))
sys.path.insert(0, str(HERE / "fixtures" / "workbench"))
import schedule_api  # noqa: E402
import workbench_api as wa  # noqa: E402
import workbench_erp as we  # noqa: E402
import workbench_import as wi  # noqa: E402
from fake_erp import FakeErp  # noqa: E402

FAILS: list = []
NOW = datetime.now().replace(microsecond=0)
TODAY = NOW.date()
JPEG = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffd9")


def check(ok, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


def d(n: int, fmt: str = "%Y-%m-%d") -> str:
    return (NOW + timedelta(days=n)).strftime(fmt)


def write_csv(path: Path, head: list, rows: list) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(head)
        for r in rows:
            w.writerow([r.get(h, "") for h in head])


def make_export(src: Path, cfg: dict) -> None:
    """A made-up export in the shape the site's import maps (its column names; nobody real)."""
    imp = cfg["import"]
    lead_cols = list(imp["lead"]["columns"]) + [imp["lead"]["id"]]
    write_csv(src / imp["lead"]["file"], lead_cols, [
        {"客资ID": "L1", "客户姓名": "访客一", "联系方式": "13900000001", "来源": "小程序", "状态": "待分配", "添加日期": d(-1, "%Y-%m-%d %H:%M"),
         "跟进次数": "0", "备注": "留了电话", "添加人": "阿美"},
        {"客资ID": "L2", "客户姓名": "访客二", "联系方式": "13900000002", "来源": "小程序", "状态": "待跟进", "跟进人": "阿博", "添加日期": d(-30, "%Y-%m-%d %H:%M"),
         "跟进次数": "0", "添加人": "旧同事"},
        {"客资ID": "L3", "客户姓名": "访客三", "联系方式": "1", "来源": "小程序", "状态": "已流失", "流失原因": "不需要", "添加日期": d(-90, "%Y-%m-%d %H:%M"),
         "跟进次数": "2"},
    ])
    opp_cols = list(imp["opp"]["columns"]) + [imp["opp"]["id"]]
    write_csv(src / imp["opp"]["file"], opp_cols, [
        {"机会ID": "O1", "机会标题": "海边那场", "宴会日期": d(30) + "（晚上）", "宴会场地": "海边酒店", "跟进人": "阿美/旧同事", "客户姓名": "甲&乙",
         "订单状态": "跟进中", "下次跟进时间": d(-2, "%Y-%m-%d %H:%M"), "最后跟进时间": d(-9, "%Y-%m-%d %H:%M"), "沟通次数": "3", "来源": "朋友推荐",
         "预算": "5-6w (预算)", "订单分类": "已到店", "添加日期": d(-20, "%Y-%m-%d %H:%M"), "添加人": "阿美", "类型": "婚礼"},
        {"机会ID": "O2", "机会标题": "草坪那场", "宴会日期": d(60), "宴会场地": "草坪", "跟进人": "旧同事", "订单状态": "跟进中",
         "下次跟进时间": d(1, "%Y-%m-%d %H:%M"), "沟通次数": "0", "来源": "小红书", "添加日期": d(-2, "%Y-%m-%d %H:%M"), "添加人": "阿博"},
        {"机会ID": "O3", "机会标题": "没人跟", "订单状态": "待分配", "下次跟进时间": d(-1, "%Y-%m-%d %H:%M"), "沟通次数": "0", "来源": "直客",
         "添加日期": d(-5, "%Y-%m-%d %H:%M")},
        {"机会ID": "O4", "机会标题": "流失的", "宴会日期": d(-200), "订单状态": "已流失", "流失时间": d(-150, "%Y-%m-%d %H:%M"),
         "流失原因(含备注)": "签了别家", "沟通次数": "1", "来源": "直客", "添加日期": d(-300, "%Y-%m-%d %H:%M")},
        {"机会ID": "W1", "机会标题": "成单的", "宴会日期": d(-100), "宴会场地": "城市酒店", "订单状态": "生成订单", "生成订单时间": d(-160, "%Y-%m-%d %H:%M"),
         "沟通次数": "4", "来源": "直客", "添加日期": d(-170, "%Y-%m-%d %H:%M"), "客户姓名": "丙&丁"},
    ])
    it = imp["item"]
    item_cols = list(it["columns"]) + [it["id"], it["photo_column"]]
    write_csv(src / it["file"], item_cols, [
        {"物品ID": "I1", "物品编码": "C001", "物品名称": "白色花架", "类别1": "铁艺", "类别2": "白色", "数量": "4", "单位": "个", "耗材/非耗材": "非耗材",
         "是否上架": "是", "本地照片文件名": "白色花架_1.jpeg"},
        {"物品ID": "I2", "物品编码": "C002", "物品名称": "小绿叶", "类别1": "绿色/绿植", "数量": "40", "单位": "朵", "耗材/非耗材": "耗材",
         "是否上架": "是", "本地照片文件名": "小绿叶_2.png"},
        {"物品ID": "I3", "物品编码": "C003", "物品名称": "没有照片的", "类别1": "铁艺", "数量": "1", "单位": "套", "本地照片文件名": ""},
    ])
    (src / it["photos"]).mkdir(parents=True, exist_ok=True)
    (src / it["thumbs"]).mkdir(parents=True, exist_ok=True)
    for fn in ("白色花架_1.jpeg", "小绿叶_2.png"):
        (src / it["photos"] / fn).write_bytes(JPEG + "full-".encode() + fn.encode())
        (src / it["thumbs"] / (Path(fn).stem + ".jpg")).write_bytes(JPEG + "thumb-".encode() + fn.encode())
    tree = {"caps": [{"u": "https://old.example/StoreAPI/GoodsKind/List", "r": {"data": [{"name": "分类一", "children": [
        {"name": "主仓库", "children": [{"name": "铁艺", "children": []}, {"name": "花艺", "children": [{"name": "绿色/绿植", "children": []}]}]}]}]}}]}
    (src / it["tree"]).parent.mkdir(parents=True, exist_ok=True)
    (src / it["tree"]).write_text(json.dumps(tree, ensure_ascii=False), encoding="utf-8")
    o = imp["order"]
    write_csv(src / o["file"], list(o["columns"]) + [o["id"]], [
        {"订单ID": "W1", "宴会日期": d(-100) + "（中午）", "宴会场地": "城市酒店", "新娘": "丁", "新郎": "丙", "新娘电话": "13700000001",
         "订单类型": "婚礼", "订单状态": "订单完成", "服务状态": "服务中", "岗位人员": "销售:阿美；策划:旧同事", "添加日期": d(-160, "%Y-%m-%d %H:%M"), "标签": "重要"},
        {"订单ID": "W2", "宴会日期": d(-400), "宴会场地": "山顶", "客户姓名": "戊&己", "订单状态": "已流失", "服务状态": "已流失", "流失原因": "取消了"},
        {"订单ID": "W3", "宴会场地": "没有日期的", "客户姓名": "庚", "订单状态": "意向收集中", "服务状态": "服务中"},
        {"订单ID": "W4", "宴会日期": d(-50), "宴会场地": "表里已有", "新娘": "表娘", "新郎": "表郎", "订单状态": "订单完成", "服务状态": "服务中"},
    ])
    sched = (src / imp["schedule_csv"]).resolve()
    sched.parent.mkdir(parents=True, exist_ok=True)
    sched.write_text("日期,新娘,新郎,场地,阶段,策划\n%s,表娘,表郎,表里已有,,\n%s,新娘甲,新郎甲,酒店,设计意向,阿美\n" % (d(-50), d(90)), encoding="utf-8")


def runtime_for(root: Path, erp: FakeErp) -> tuple:
    rt, company = root / "runtime", root / "company"
    (rt / "caddy").mkdir(parents=True, exist_ok=True)
    company.mkdir(parents=True, exist_ok=True)
    people = [("boss", "admin", "老板"), ("amy", "employee", "阿美"), ("bob", "employee", "阿博"), ("cat", "employee", "小猫")]
    (rt / "roster.json").write_text(json.dumps({"owner": "test", "depts": [{"id": "company", "name": "公司"}], "people": [
        {"login": l, "role": r, "dept": "company", "status": "active", "pid": "p-" + l, "name": n, "personal": str(company / ("emp-" + l))}
        for l, r, n in people]}, ensure_ascii=False), encoding="utf-8")
    (rt / "caddy" / "PASSWORDS.txt").write_text("".join("%s:pw-%s-123\n" % (l, l) for l, _, _ in people), encoding="utf-8")
    (rt / "erp-sso.json").write_text(json.dumps({"on": True, "base": "https://site.example:8443", "client_id": "c", "client_secret": "s",
                                                  "cookie_key": "k" * 32, "email_domain": "site.example", "erp_origin": erp.url,
                                                  "api_key": "sync-key", "api_secret": "sync-secret"}), encoding="utf-8")
    shutil.copy(SCFG, rt / "schedule.json")
    return rt, company


def quiet(fn, *a):
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = fn(*a)
    return rc, buf.getvalue()


def report_of(out: str) -> dict:
    rep = {}
    for line in out.splitlines():
        k, _, v = line.partition(" ")
        if k in ("LEAD", "OPP", "ITEM", "SCHEDULE", "ORDER"):
            rep[k.lower()] = json.loads(v)
        if k == "NAMES_NOT_ON_ROSTER":
            rep["names"] = dict(json.loads(v))
    return rep


def prove_module(root: Path, erp: FakeErp) -> tuple:
    rt, company = runtime_for(root, erp)
    people = wi.roster(rt)
    boss = dict(people["boss"], login="boss")
    st, body, _ = wa.handle("config", {}, boss, people, rt, company, erp=None)
    check(st == 404 and body.get("code") == "workbench-off", "no runtime/workbench.json: no 工作台 (%s)" % st)
    shutil.copy(CFG, rt / "workbench.json")
    cfg = wa.load_config(rt)

    # 1. setup
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    first = json.loads(out.splitlines()[0])
    check(rc == 0 and first["schema"]["fields_made"] == sum(len(v) + 1 for v in we.FIELDS.values()) and first["schema"]["doctypes_made"] == 2,
          "setup makes the custom fields (%d) and the showcase DocTypes" % first["schema"]["fields_made"])
    labels = {f["fieldname"]: f["label"] for f in erp.all("Custom Field") if f["dt"] == "Opportunity"}
    check(labels.get("tdh_event_date") == cfg["labels"]["opp.event_date"] and labels.get("tdh_venue") == cfg["labels"]["opp.venue"],
          "the fields carry the site's labels")
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    again = json.loads(out.splitlines()[0])
    check(again["schema"]["fields_made"] == 0 and again["schema"]["doctypes_made"] == 0 and not again["user"].get("created"),
          "a second setup changes nothing")
    u = erp.docs["User"][we.SERVICE_USER]
    check({r["role"] for r in u["roles"]} == set(we.SERVICE_ROLES), "the pack's ERPNext user has the sales, stock and projects roles")
    key = json.loads((rt / we.KEY_FILE).read_text(encoding="utf-8"))
    check(bool(key.get("key") and key.get("secret")) and key["secret"] not in (rt / "workbench.json").read_text(encoding="utf-8"),
          "its key is kept in runtime/%s" % we.KEY_FILE)
    sync = we.setup_erp(rt)
    st, _ = sync.call("GET", "/api/resource/Opportunity")
    svc = we.service_erp(rt)
    st2, _ = svc.call("GET", "/api/resource/Opportunity")
    check(st == 403 and st2 == 200, "the roster sync's user cannot read opportunities (%s), the pack's user can (%s)" % (st, st2))
    check(we.service_erp(rt) is svc, "one ERPNext client per site and key (the lists' cache holds across requests)")

    # 2. import
    src = root / "export" / "old"
    make_export(src, cfg)
    erp.fail_status_on_insert["Opportunity"] = {"Converted"}
    rc, out = quiet(wi.main, ["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss"])
    rep = report_of(out)
    check("IMPORT_OK=1" in out, "the import runs through")
    check(rep["lead"]["made"] == 3 and rep["lead"]["erp_count"] == 3, "3 enquiries in, 3 in ERPNext")
    check(rep["opp"]["made"] == 5 and rep["opp"]["party_made"] == 5 and rep["opp"]["erp_count"] == 5, "5 opportunities, each with its own party")
    check(rep["item"]["made"] == 3 and rep["item"]["photos"] == 2 and rep["item"]["thumbs"] == 2 and rep["item"]["erp_with_image"] == 2,
          "3 things, 2 with their picture and small copy")
    check(rep["schedule"]["new"] == 2 and rep["schedule"]["assigned"] == 1, "the bookings table through 档期's own import (2, one assigned)")
    check(rep["order"]["made"] == 2 and rep["order"]["no_date"] == 1 and rep["order"]["same_day_and_names"] == 1 and rep["order"]["lost"] == 1
          and rep["order"]["linked_opps"] == 1, "past orders: 2 in, 1 without a day, 1 already in the table (the table wins), 1 lost")
    check("旧同事" in rep.get("names", {}) and "阿美" not in rep.get("names", {}), "names not on the roster are listed, those on it matched")
    leads = {x["tdh_src"]: x for x in erp.all("Lead") if x.get("tdh_src")}
    check(leads["yowed:L2"]["tdh_followers"] == "bob" and leads["yowed:L1"]["tdh_added_by"] == "amy", "people matched to logins by name")
    check("mobile_no" not in leads["yowed:L3"] and "1" in leads["yowed:L3"]["tdh_note"], "a contact that is not a phone number is kept in the note")
    opps = {x["tdh_src"]: x for x in erp.all("Opportunity")}
    o1 = opps["yowed:O1"]
    check(o1["tdh_event_date"] == d(30) and o1["tdh_slot"] == "晚上" and o1["tdh_followers"] == "amy" and o1["tdh_followers_text"] == "旧同事"
          and o1["tdh_budget"] == "5-6w", "an opportunity's day and part of day, its followers, its budget")
    check(opps["yowed:W1"]["status"] == "Open" and opps["yowed:W1"]["tdh_state"] == "生成订单",
          "ERPNext refused 'Converted' on a new one: kept Open, the state is ours")
    items = {x["tdh_src"]: x for x in erp.all("Item")}
    i2 = items["yowed:I2"]
    check(i2["item_group"] == "绿色／绿植" and i2["tdh_path"] == "主仓库/花艺/绿色／绿植" and i2["tdh_consumable"] == 1,
          "a category with a slash is one level (its group and path)")
    check(erp.files.get(items["yowed:I1"]["image"], b"").endswith("full-白色花架_1.jpeg".encode()) and erp.files.get(items["yowed:I1"]["tdh_thumb"], b"").endswith("thumb-白色花架_1.jpeg".encode()),
          "the picture and its small copy are the thing's files")
    data = schedule_api.load(rt)
    w1 = next(b for b in data["bookings"] if b.get("src") == "yowed:W1")
    w2 = next(b for b in data["bookings"] if b.get("src") == "yowed:W2")
    check(w1["stage"] == "done" and w1["fields"].get("bride") == "丁" and w1["ext"]["slot"] == "中午" and w1["ext"]["opportunity"] == opps["yowed:W1"]["name"]
          and w1["team"] == [{"login": "amy", "role": "lead"}] and not w1.get("folder"), "a past order: done, its names, its old fields, its post matched, no folder")
    check(w2.get("archived") and w2.get("archive_reason") == "取消了", "a lost order is archived with its reason")
    check(erp.docs["Opportunity"][opps["yowed:W1"]["name"]].get("tdh_booking") == w1["id"], "the won opportunity points at its booking")
    # someone changes things, then the import runs again
    erp.docs["Opportunity"][o1["name"]]["tdh_venue"] = "改过的地点"
    erp.docs["Opportunity"][o1["name"]]["tdh_tags"] = ""
    rc, out = quiet(wi.main, ["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss"])
    rep2 = report_of(out)
    check(all(rep2[k]["made"] == 0 for k in ("lead", "opp", "item", "order")) and rep2["schedule"]["new"] == 0, "a second import adds nothing")
    check(erp.docs["Opportunity"][o1["name"]]["tdh_venue"] == "改过的地点", "and never overwrites what someone changed since")
    check(len(schedule_api.load(rt)["bookings"]) == 4, "the bookings: 2 from the table, 2 past orders (no copies)")
    rc, out = quiet(wi.main, ["undo", "--runtime", str(rt), "--only", "lead,opp,item,order"])
    u = json.loads(out.splitlines()[0])
    check(u == {"order": 2, "opp": 5, "lead": 8, "item": 3} and "UNDO_DRY=1" in out, "undo says what it would remove (without --yes, nothing)")
    erp.fail_status_on_insert.clear()
    return rt, company, people, src


def call(rt, company, people, login, route, p=None, now=None):
    row = dict(people[login], login=login)
    st, body, ctx = wa.handle(route, p or {}, row, people, rt, company, erp=we.service_erp(rt), now=now)
    return st, body


def prove_routes(rt: Path, company: Path, people: dict) -> None:
    cfg = wa.load_config(rt)
    st, c = call(rt, company, people, "boss", "config")
    check(st == 200 and [m["label"] for m in c["menus"]][:3] == ["工作台", "销售管理", "订单管理"] and c["me"]["admin"] and c["erp"] and c["schedule"]
          and [s["name"] for s in c["stages"]][-1] == "完成", "config: the menus, me, ERPNext and 档期 on, the steps")
    # 3. who sees what
    st, a = call(rt, company, people, "boss", "opp_list", {"size": 100})
    st, m = call(rt, company, people, "amy", "opp_list", {"size": 100})
    st, b = call(rt, company, people, "bob", "opp_list", {"size": 100})
    st, ct = call(rt, company, people, "cat", "opp_list", {"size": 100})
    check(a["total"] == 5 and m["total"] == 1 and m["rows"][0]["title"] == "海边那场" and b["total"] == 1 and b["rows"][0]["title"] == "草坪那场"
          and ct["total"] == 0, "an admin sees all 5 opportunities; amy the one she follows, bob the one he added; cat none")
    st, x = call(rt, company, people, "cat", "opp_get", {"name": a["rows"][0]["name"]})
    check(st == 404, "someone else's opportunity is not read (%s)" % st)
    st, la = call(rt, company, people, "boss", "lead_list", {"size": 100})
    st, lb = call(rt, company, people, "bob", "lead_list", {"size": 100})
    check(la["total"] == 3 and lb["total"] == 1 and lb["rows"][0]["customer"] == "访客二", "enquiries: all for an admin (no parties among them), bob's for bob")
    st, oa = call(rt, company, people, "amy", "order_list", {"service": "all", "size": 100})
    check(st == 200 and [r["src"] for r in oa["rows"]] == ["", "yowed:W1"][::-1] or sorted(r["src"] for r in oa["rows"]) == ["", "yowed:W1"],
          "orders: amy has the bookings she is on (the table's one and a past one)")
    st, ib = call(rt, company, people, "cat", "item_list")
    check(st == 200 and ib["total"] == 3, "the store's things are everyone's")
    st, x = call(rt, company, people, "cat", "item_save", {"name": "C001", "fields": {"qty": 9}})
    check(st == 403, "an employee does not change a thing (%s)" % st)
    # 4. presets
    st, a = call(rt, company, people, "boss", "opp_list", {"preset": "open"})
    counts = {p["id"]: p["count"] for p in a["presets"]}
    check(a["total"] == 3 and counts["all"] == 5 and counts["open"] == 3 and counts["lost"] == 1 and counts["won"] == 1, "presets: all, open, lost, won")
    check(counts["overdue"] == 2 and counts["never"] == 2 and counts["stale7"] == 3 and counts["no_follower"] == 1 and counts["visited"] == 1
          and counts["budget2"] == 1 and counts["week_call"] == 1, "presets: overdue, never followed, 7 days, no follower (a name off the roster counts), visited, budget, next 7 days")
    check([(p["label"], p["count"], p["preset"]) for p in a["pending"]] == [("待分配", 1, "no_follower"), ("超期未跟进", 2, "overdue")], "the pending line: 待分配, 超期未跟进 (each opens its preset)")
    st, f = call(rt, company, people, "boss", "opp_list", {"q": "海边"})
    st, g = call(rt, company, people, "boss", "opp_list", {"source": "小红书"})
    st, h = call(rt, company, people, "boss", "opp_list", {"size": 15, "page": 2})
    check(f["total"] == 1 and g["total"] == 1 and h["rows"] == [] and h["page"] == 2, "search, a filter, paging")
    st, la = call(rt, company, people, "boss", "lead_list", {"preset": "open"})
    check(la["total"] == 2 and {p["id"]: p["count"] for p in la["presets"]}["lost"] == 1, "enquiry presets")
    # 5. writing
    st, n = call(rt, company, people, "bob", "opp_save", {"fields": {"customer": "新客", "event_date": d(100), "venue": "新酒店", "phone": "13600000000",
                                                                     "followers": "cat", "state": "已流失"}})
    rec = n.get("record") or {}
    check(st == 200 and rec.get("followers") == "bob" and rec.get("state") == "跟进中" and rec.get("title") == d(100).replace("-", "/") + "新酒店",
          "an employee's new opportunity: they follow it, open, its title from day and place (followers and state not theirs to set)")
    st, b = call(rt, company, people, "bob", "opp_list")
    check(b["total"] == 2, "and bob now sees it")
    st, fl = call(rt, company, people, "bob", "opp_follow", {"name": rec["name"], "note": "打了电话，周末来店", "next_contact": d(3, "%Y-%m-%d %H:%M"), "visited": True})
    r2 = fl.get("record") or {}
    check(st == 200 and r2.get("contacts") == 1 and r2.get("last_contact") and r2.get("category") == cfg["visited"] and fl["notes"][0]["text"] == "打了电话，周末来店"
          and fl["notes"][0]["who"] == "bob", "a 沟通记录: counted, last contact now, visited, the note with who")
    st, lo = call(rt, company, people, "bob", "opp_lose", {"name": rec["name"], "reason": "预算不够"})
    check(st == 200 and lo["record"]["state"] == "流失待审核", "lost by an employee: 流失待审核 first")
    st, lo = call(rt, company, people, "boss", "opp_lose", {"name": rec["name"], "reason": "预算不够"})
    check(lo["record"]["state"] == "已流失" and erp.docs["Opportunity"][rec["name"]]["status"] == "Lost", "an admin confirms: 已流失 (ERPNext Lost)")
    st, lo = call(rt, company, people, "boss", "opp_lose", {"name": rec["name"], "back": True})
    check(lo["record"]["state"] == "跟进中", "and can take it back")
    st, cv = call(rt, company, people, "bob", "opp_convert", {"name": rec["name"]})
    bid = cv.get("booking")
    sst, slist, _ = schedule_api.handle("list", {}, dict(people["bob"], login="bob"), people, rt, company)
    check(st == 200 and bid and any(x["id"] == bid and x["title"] == "新客" and x["where"] == "新酒店" for x in slist["bookings"]),
          "生成订单: a booking in 档期's own store (bob's 今天 has it)")
    check(cv["record"]["state"] == "生成订单" and cv["record"]["booking"] == bid, "the opportunity is won and points at it")
    st, again = call(rt, company, people, "bob", "opp_convert", {"name": rec["name"]})
    check(st == 409, "not twice")
    st, ol = call(rt, company, people, "bob", "order_list", {"q": "新客"})
    check(ol["total"] == 1 and ol["rows"][0]["id"] == bid and ol["rows"][0]["ext"].get("opportunity") == rec["name"], "the order list has the same booking")
    st, adv = call(rt, company, people, "bob", "order_advance", {"id": bid})
    sst, sget, _ = schedule_api.handle("get", {"id": bid}, dict(people["bob"], login="bob"), people, rt, company)
    check(st == 200 and adv["order"]["stage"] == sget["booking"]["stage"] == "intent", "a step moved here is moved in 档期 (one store)")
    st, sv = call(rt, company, people, "bob", "order_save", {"id": bid, "ext": {"hall": "一号厅", "legacy_status": "改不了"}})
    check(st == 200 and sv["order"]["ext"].get("hall") == "一号厅" and "legacy_status" not in sv["order"]["ext"], "an order's own fields (not the old system's)")
    st, x = call(rt, company, people, "cat", "order_get", {"id": bid})
    check(st == 404, "someone not on it does not read it (%s)" % st)
    st, lc = call(rt, company, people, "boss", "lead_convert", {"name": la["rows"][0]["name"]})
    lead_after = erp.docs["Lead"][la["rows"][0]["name"]]
    check(st == 200 and lc.get("opportunity") and lead_after["tdh_opportunity"] == lc["opportunity"] and lead_after["tdh_state"] == "已生成机会"
          and erp.docs["Opportunity"][lc["opportunity"]]["party_name"] == la["rows"][0]["name"], "an enquiry made an opportunity (it is the party)")
    st, nl = call(rt, company, people, "amy", "lead_save", {"fields": {"customer": "", "phone": ""}})
    check(st == 400, "a new enquiry needs a name or a phone")
    st, nl = call(rt, company, people, "amy", "lead_save", {"fields": {"phone": "13511112222", "source": "新来源"}})
    check(st == 200 and nl["record"]["followers"] == "amy" and "新来源" in erp.docs["UTM Source"], "an employee's new enquiry (a new source is made)")
    st, x = call(rt, company, people, "boss", "opp_save", {"name": cv["record"]["name"], "fields": {"followers": "nobody"}})
    check(st == 400, "followers must be on the roster")
    # 6. calendar, home, stats, items, cases, tasks
    st, cal = call(rt, company, people, "boss", "calendar", {"month": d(30)[:7]})
    kinds = {e["kind"] for e in cal["days"].get(d(30), [])}
    check(st == 200 and "opp" in kinds, "the calendar has an open opportunity on its day")
    st, cal = call(rt, company, people, "boss", "calendar", {"month": d(100)[:7]})
    check(any(e["kind"] == "order" and e["id"] == bid for e in cal["days"].get(d(100), [])) and not any(e["kind"] == "opp" for e in cal["days"].get(d(100), [])),
          "and the order on its day (its won opportunity not twice)")
    st, h = call(rt, company, people, "boss", "home")
    check(st == 200 and h["sales"]["open"] == 4 and h["sales"]["new"] == 2 and len(h["items"]) == 3 and sum(h["exec"].values()) >= 1,
          "the first page: open opportunities, 待分配 (O3 and the enquiry an admin made one, nobody on it), recent things, orders by how they stand")
    st, sts = call(rt, company, people, "boss", "stats")
    check(st == 200 and sts["total"] == 7 and any(x["name"] == "小红书" for x in sts["by_source"]), "销售统计 by source")
    st, il = call(rt, company, people, "amy", "item_list", {"path": "主仓库/花艺"})
    check(il["total"] == 1 and il["rows"][0]["item_name"] == "小绿叶" and any(t["path"] == "主仓库/花艺/绿色／绿植" for t in il["tree"]), "things by their place in the tree")
    st, il = call(rt, company, people, "amy", "item_list", {"q": "花架"})
    check(il["total"] == 1, "things by name")
    st, isv = call(rt, company, people, "boss", "item_save", {"name": "C001", "fields": {"qty": 9, "group": "新类别"}})
    check(st == 200 and isv["record"]["qty"] == 9 and "新类别" in erp.docs["Item Group"], "an admin changes a thing (a new group is made)")
    st, cs = call(rt, company, people, "boss", "case_save", {"fields": {"title": "海边仪式", "kind": "婚礼", "tags": "户外婚礼,小众", "colors": "白色", "hotel": "海边酒店", "price": "88000"}})
    check(st == 200 and cs["record"]["title"] == "海边仪式", "an admin adds a showcase")
    st, cl = call(rt, company, people, "cat", "case_list", {"tag": "小众"})
    st, cl2 = call(rt, company, people, "cat", "case_list", {"color": "金色"})
    check(cl["total"] == 1 and cl2["total"] == 0, "the showcase by tag and colour, for everyone")
    st, x = call(rt, company, people, "cat", "case_save", {"fields": {"title": "x"}})
    check(st == 403, "an employee does not add one")
    st, tl = call(rt, company, people, "boss", "task_list")
    check(st == 200 and tl["total"] == 0, "tasks: ERPNext's, none yet")
    sst, ct, data = wa.image("item", "C001", "t", rt, {}, we.service_erp(rt))
    sst2, ct2, data2 = wa.image("item", "C001", "f", rt, {}, we.service_erp(rt))
    check(sst == 200 and data.endswith("thumb-白色花架_1.jpeg".encode()) and ct == "image/jpeg" and data2.endswith("full-白色花架_1.jpeg".encode()), "pictures: the small copy and the full one")
    audit = (rt / wa.AUDIT_NAME).read_text(encoding="utf-8")
    check('"do": "convert"' in audit and "13600000000" not in audit, "the audit has the changes, never a phone")


class Site:
    def __init__(self, port: int):
        self.port = port

    def req(self, path: str, body=None, token: str = "", method: str = "POST") -> tuple:
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (self.port, path), method=method,
                                     data=json.dumps(body).encode("utf-8") if body is not None else None)
        req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", "Bearer " + token)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                raw = r.read()
                return r.status, r.headers.get("Content-Type") or "", raw
        except urllib.error.HTTPError as e:
            return e.code, e.headers.get("Content-Type") or "", e.read()

    def login(self, who: str) -> str:
        st, _, raw = self.req("/company/login", {"username": who, "password": "pw-" + who + "-123"})
        j = json.loads(raw)
        assert st == 200 and j.get("ok"), (who, st, j)
        return j["gw_token"]


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def start(root: Path, port: int):
    env = dict(os.environ, TDH_ROOT=str(root), TDH_PEOPLE_PORT=str(port), DSH_LEASE_DIR=str(root / "runtime" / "lease"),
               TDH_SMB_LEDGER=str(root / "smb.jsonl"), TDH_NOTIFY_EVERY="0", TDH_CHAT_PROVISION="0", TDH_KB_ORGANIZE="0",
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
    raise SystemExit("WORKBENCH_PROVE_FAIL people-api did not start")


def prove_service(root: Path, rt: Path) -> None:
    cfg_file = rt / "workbench.json"
    saved = cfg_file.read_bytes()
    cfg_file.unlink()
    port = free_port()
    proc = start(root, port)
    try:
        site = Site(port)
        boss = site.login("boss")
        st, _, raw = site.req("/company/ext/workbench/config", {}, boss)
        check(st == 404 and json.loads(raw).get("code") == "workbench-off", "through the people service: no config, no 工作台 (%s)" % st)
    finally:
        proc.terminate()
        proc.wait(5)
    cfg_file.write_bytes(saved)
    port = free_port()
    proc = start(root, port)
    try:
        site = Site(port)
        boss, cat = site.login("boss"), site.login("cat")
        st, _, raw = site.req("/company/ext/workbench/config", {}, "dsh_not_a_token")
        check(st == 401, "no token: 401 (%s)" % st)
        st, _, raw = site.req("/company/ext/workbench/opp_list", {"preset": "open"}, boss)
        j = json.loads(raw)
        check(st == 200 and j["total"] >= 3, "a desk token lists the opportunities (%s)" % st)
        st, _, raw = site.req("/company/ext/workbench/opp_list", {}, cat)
        check(st == 200 and json.loads(raw)["total"] == 0, "cat's list is cat's")
        st, ctype, raw = site.req("/company/ext/workbench/img/item/C001?s=t", None, cat, method="GET")
        check(st == 200 and ctype == "image/jpeg" and raw.endswith("thumb-白色花架_1.jpeg".encode()), "a picture by GET with a desk token (%s)" % st)
        st, _, raw = site.req("/company/ext/workbench/img/item/C001?s=t", None, "", method="GET")
        check(st == 401, "and not without one (%s)" % st)
        st, _, raw = site.req("/company/ext/workbench/img/item/NOPE?s=t", None, cat, method="GET")
        check(st == 404, "a thing that is not there: 404 (%s)" % st)
        log = (root / "logs" / "workbench.log").read_text(encoding="utf-8")
        check("opp_list" in log and "boss" in log, "the service logs who asked what")
    finally:
        proc.terminate()
        proc.wait(5)


def prove_files() -> None:
    caddy = (ROOT / "server" / "workbench" / "workbench.caddy").read_text(encoding="utf-8")
    check("handle /company/ext/workbench/*" in caddy and "127.0.0.1:4181" in caddy, "the Caddy route sends /company/ext/workbench/* to the people service")
    inst = (ROOT / "server" / "workbench" / "install-workbench.ps1").read_bytes()
    check(all(b < 128 for b in inst), "install-workbench.ps1 is ASCII (Windows PowerShell 5.1)")
    t = inst.decode("ascii")
    check("caddy\\ext\\workbench.caddy" in t and "workbench_import.py'), 'setup'" in t and "Autostart-PeopleApi" in t and "WORKBENCH_INSTALL_OK=1" in t,
          "the install script puts the route in, sets up ERPNext, restarts the people service")
    sys.path.insert(0, str(ROOT / "server" / "site-patches"))
    import patch_site_brand as b  # noqa: E402
    tmp = Path(tempfile.mkdtemp(prefix="tdh-wb-brand-"))
    (tmp / "tabs.txt").write_text("workbench, library cases", encoding="utf-8")
    src = '\t\tconst SITE_TABS = "*";\n'
    out, _ = b.patch(src, tmp)
    check('SITE_TABS = "workbench,library,cases"' in out, "the site's tabs know workbench and cases (%s)" % out.strip())
    shutil.rmtree(tmp, ignore_errors=True)


def main() -> None:
    erp = FakeErp().start()
    erp.add_key("sync-key", "sync-secret", "tdh-sync@tdh-service.local", {"System Manager"})
    globals()["erp"] = erp
    root = Path(tempfile.mkdtemp(prefix="tdh-workbench-"))
    try:
        rt, company, people, _src = prove_module(root, erp)
        prove_routes(rt, company, people)
        prove_service(root, rt)
        prove_files()
    finally:
        erp.stop()
    if FAILS:
        print("WORKBENCH_PROVE_FAIL %d: %s" % (len(FAILS), "; ".join(FAILS[:5])))
        sys.exit(1)
    shutil.rmtree(root, ignore_errors=True)
    print("WORKBENCH_PROVE_OK=1")


if __name__ == "__main__":
    main()
