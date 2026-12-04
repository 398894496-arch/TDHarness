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
  6b 客户跟进 (company-workbench-crm-v1): enquiries and opportunities one table, a row a customer and its step; 群名;
     流失结果 and 流失原因; the last 跟进 and who wrote it; an enquiry's notes on its opportunity; who sees what unchanged;
     按人统计: every person's whole list of customers and orders, the orders they changed; a thing's photo uploaded from
     the page; hotels (company-workbench-hotels-v1) with halls (sizes, tables) and photos, by tables, a renamed hall
     keeps its photos, an admin's only;
  7  through the people service: a site without runtime/workbench.json has no 工作台; the routes with a desk token
     (none: 401); a picture by GET; the Caddy route and install script are there (ASCII, installs the route, sets up
     ERPNext, restarts 4181), the site's brand patch knows the workbench and cases tabs.
Ends with WORKBENCH_PROVE_OK=1.
"""
from __future__ import annotations

import base64
import csv
import importlib.util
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
from wb_site import JPEG, NOW, d, make_export, png, runtime_for, write_csv  # noqa: E402,F401

FAILS: list = []
TODAY = NOW.date()


def check(ok, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


def quiet(fn, *a):
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = fn(*a)
    return rc, buf.getvalue()


def report_of(out: str) -> dict:
    rep = {}
    for line in out.splitlines():
        k, _, v = line.partition(" ")
        if k in ("LEAD", "OPP", "ITEM", "SCHEDULE", "ORDER", "CASE"):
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
    check(rc == 0 and first["schema"]["fields_made"] == sum(len(v) + 1 for v in we.FIELDS.values()) and first["schema"]["doctypes_made"] == 5,
          "setup makes the custom fields (%d), the showcase and the hotels DocTypes" % first["schema"]["fields_made"])
    labels = {f["fieldname"]: f["label"] for f in erp.all("Custom Field") if f["dt"] == "Opportunity"}
    check(labels.get("tdh_event_date") == cfg["labels"]["opp.event_date"] and labels.get("tdh_venue") == cfg["labels"]["opp.venue"],
          "the fields carry the site's labels")
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    again = json.loads(out.splitlines()[0])
    check(again["schema"]["fields_made"] == 0 and again["schema"]["doctypes_made"] == 0 and not again["user"].get("created")
          and not again["schema"].get("doctypes_changed"), "a second setup changes nothing")
    # a showcase DocType made by the first version: no video, no music, tags / colours / the small copies' paths as Data
    # (140 characters), pictures without src
    dt = erp.docs["DocType"][we.CASE_DOCTYPE]
    dt["fields"] = [dict(f, fieldtype="Data") if f["fieldname"] in ("tags", "colors", "price_note", "cover_thumb") else f for f in dt["fields"] if f["fieldname"] not in ("video", "music")]
    idt = erp.docs["DocType"][we.CASE_IMAGE_DOCTYPE]
    idt["fields"] = [dict(f, fieldtype="Data") if f["fieldname"] == "thumb" else f for f in idt["fields"] if f["fieldname"] != "src"]
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    up = json.loads(out.splitlines()[0])["schema"].get("doctypes_changed") or {}
    got = {f["fieldname"]: f for f in erp.docs["DocType"][we.CASE_DOCTYPE]["fields"]}
    check(sorted(up.get(we.CASE_DOCTYPE, [])) == sorted(["+video", "+music", "tags:Small Text", "colors:Small Text", "price_note:Small Text", "cover_thumb:Small Text"])
          and sorted(up.get(we.CASE_IMAGE_DOCTYPE, [])) == ["+src", "thumb:Small Text"] and got["tags"]["fieldtype"] == "Small Text"
          and [f["fieldname"] for f in erp.docs["DocType"][we.CASE_DOCTYPE]["fields"]][-1] == "images",
          "setup brings an older showcase DocType up: video, music and the pictures' src added (before the table), Data widened (%s)" % up)
    check("最多 140 个字符" in erp.too_long(we.CASE_IMAGE_DOCTYPE, {"caption": "x" * 141}) and not erp.too_long(we.CASE_IMAGE_DOCTYPE, {"src": "x" * 400}),
          "the stand-in ERPNext refuses a Data value over 140 characters, as ERPNext does; Small Text takes a long link")
    # the second version (on the server until 2026-12-04): the pictures' src a Data field, too short for the old system's links
    for f in idt["fields"]:
        if f["fieldname"] == "src":
            f["fieldtype"] = "Data"
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    up2 = json.loads(out.splitlines()[0])["schema"].get("doctypes_changed") or {}
    check(up2 == {we.CASE_IMAGE_DOCTYPE: ["src:Small Text"]}, "and the second version's src (Data, 140) is widened in place (%s)" % up2)
    rc, out = quiet(wi.main, ["setup", "--runtime", str(rt)])
    check(not json.loads(out.splitlines()[0])["schema"].get("doctypes_changed"), "and then leaves it alone")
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
    # the showcase (company-workbench-cases-v3): the old system's JSON, pictures as files in the company drive's case library
    cr = rep["case"]
    pil = importlib.util.find_spec("PIL") is not None
    cos = "https://cos.example/case/"
    check(cr["made"] == 3 and cr["failed"] == 0 and cr["pictures"] == 6 and cr["pictures_waiting"] == 1 and cr["erp_count"] == 3 and cr["dicts"] == {"kinds": 2, "tags": 3, "colors": 2},
          "the showcase: 3 cases, 6 pictures in, 1 not downloaded yet waits, the filters' dictionaries read (%s)" % {k: cr.get(k) for k in ("made", "failed", "pictures", "pictures_waiting", "small", "dicts")})
    check(cr["small"] == (7 if pil else 0), "a 640 px small copy of each (and of a cover of its own) when Pillow is there (%s, Pillow %s)" % (cr["small"], pil))
    cases = {x["src"]: erp.docs[we.CASE_DOCTYPE][x["name"]] for x in erp.all(we.CASE_DOCTYPE) if x.get("src")}
    c1, c2, c3 = cases["yowed:c1-0001"], cases["yowed:c2-0002"], cases["yowed:c3-0003"]
    check(c1["kind"] == "婚礼" and c1["tags"] == "户外婚礼,森系" and c1["colors"] == "绿色,白色" and c1["price"] == 68000 and c1["price_note"] == "含花艺"
          and c1["video"] == "https://v.example/1.mp4\nhttps://v.example/2.mp4" and c1["story"] == "两个人在花园里认识。" and c1["published"] == "2025-03-08"
          and c1["hotel"] == "花园酒店", "a case's fields: type, several tags and colours, price and its note, the videos' links, story, date, hotel")
    lib = company / "_cases"
    files_before = set(erp.files)
    longu = next(i["url"] for i in json.loads((src / cfg["import"]["case"]["file"]).read_text(encoding="utf-8"))["cases"][0]["images"] if len(i["url"]) > 140)
    check([(i["width"], i["height"]) for i in c1["images"]] == [(32, 48), (48, 32), (50, 30)] and all(i.get("width") for c in (c2, c3) for i in c["images"]),
          "each picture's width and height are kept (measured; the export's numbers without Pillow)")
    check([i["src"] for i in c1["images"]] == [cos + "c1/p1.jpg", cos + "c1/p3.jpg", longu] and all(i["image"].startswith("lib:花园仪式_c10001/") for i in c1["images"])
          and (lib / "花园仪式_c10001" / "p1.jpg").read_bytes() == (src / cfg["import"]["case"]["photos"] / "c1-0001" / "p1.jpg").read_bytes()
          and not any(i["image"] in erp.files for i in c1["images"]),
          "its pictures are files in the case library (<title>_<id head>/), in the old order, none in ERPNext's files")
    # the cover (company-workbench-cases-v4: the grid's cards are landscape)
    check(c1["cover"] == c1["images"][1]["image"] == "lib:花园仪式_c10001/p3.jpg" and c1["cover_thumb"] == c1["images"][1]["thumb"]
          and (c1["cover_thumb"].startswith("lib:_small/花园仪式_c10001/") if pil else c1["cover_thumb"] == ""),
          "the old cover is upright: the case's first landscape picture is the cover instead (with its small copy)")
    check(c2["price_note"] == "5-8万" and not c2.get("price") and not c2.get("kind") and c2["cover"] == "lib:城市晚宴_c20002/cv.jpg"
          and [i["src"] for i in c2["images"]] == [cos + "c2/a.jpg"], "an old cover that is landscape stays the cover, a file of its own (not one of the pictures)")
    check(c3["cover"] == "lib:竖图婚礼_c30003/q2.jpg", "a case with no landscape picture keeps its old cover (the card cuts it in the middle)")
    dic = json.loads((rt / wa.CASE_DICTS_FILE).read_text(encoding="utf-8"))
    check(dic["kinds"] == ["婚礼", "商业庆典"] and dic["tags"] == ["户外婚礼", "小众", "法式"] and dic["colors"][0] == {"name": "绿色", "hex": "#759958"},
          "the filters' dictionaries kept in runtime/%s" % wa.CASE_DICTS_FILE)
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
    c1["title"] = "改过的名字"
    (src / cfg["import"]["case"]["photos"] / "c1-0001" / "p2.jpg").write_bytes(png(60, 40, (90, 90, 90)))   # the one that was still downloading
    c3["cover"] = "/private/files/admin-picked.jpg"                                                          # an admin chose another cover
    rc, out = quiet(wi.main, ["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss"])
    rep2 = report_of(out)
    check(all(rep2[k]["made"] == 0 for k in ("lead", "opp", "item", "order", "case")) and rep2["schedule"]["new"] == 0, "a second import adds nothing")
    check(erp.docs["Opportunity"][o1["name"]]["tdh_venue"] == "改过的地点" and c1["title"] == "改过的名字", "and never overwrites what someone changed since")
    check(c1["cover"] == "lib:花园仪式_c10001/p2.jpg" and c3["cover"] == "/private/files/admin-picked.jpg",
          "the cover follows: now the first landscape picture is the one just downloaded; the cover an admin chose stays")
    # the pictures imported before their sizes were kept (2026.12.03.5): a run fills them, from the library's copy when
    # the download is gone
    for i in c1["images"]:
        i.pop("width", None), i.pop("height", None)
    shutil.rmtree(src / cfg["import"]["case"]["photos"] / "c1-0001")
    rc, out = quiet(wi.main, ["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--only", "case"])
    rep3 = report_of(out)
    check(rep3["case"]["sized"] == 4 and [(i["width"], i["height"]) for i in c1["images"]] == [(32, 48), (60, 40), (48, 32), (50, 30)] and rep3["case"]["failed"] == 0,
          "pictures imported without their sizes get them on the next run (from the library's copy; the export's numbers without Pillow) (%s)" % rep3["case"])
    check(rep2["case"]["pictures"] == 1 and rep2["case"]["pictures_kept"] == 6 and rep2["case"]["pictures_waiting"] == 0 and rep2["case"]["failed"] == 0
          and [i["src"] for i in c1["images"]] == [cos + "c1/p1.jpg", cos + "c1/p2.jpg", cos + "c1/p3.jpg", longu]
          and c1["images"][1]["image"] == "lib:花园仪式_c10001/p2.jpg" and set(erp.files) == files_before,
          "a picture downloaded since is added in its place (the old order), in the same folder; nothing copied again (%s)" % rep2["case"])
    check(len(schedule_api.load(rt)["bookings"]) == 4, "the bookings: 2 from the table, 2 past orders (no copies)")
    rc, out = quiet(wi.main, ["undo", "--runtime", str(rt), "--only", "lead,opp,item,order"])
    u = json.loads(out.splitlines()[0])
    check(u == {"order": 2, "opp": 5, "lead": 8, "item": 3} and "UNDO_DRY=1" in out, "undo says what it would remove (without --yes, nothing)")
    rc, out = quiet(wi.main, ["undo", "--runtime", str(rt), "--only", "case"])
    check(json.loads(out.splitlines()[0]) == {"case": 3} and len(erp.docs[we.CASE_DOCTYPE]) >= 3, "and the imported cases (only those)")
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
    # 改到某一步 (档期's advance with jump, the user 2026-12-03): forward and back from the order page, the same booking
    st, jf = call(rt, company, people, "bob", "order_advance", {"id": bid, "to": "make", "jump": True})
    sst, sget, _ = schedule_api.handle("get", {"id": bid}, dict(people["bob"], login="bob"), people, rt, company)
    check(st == 200 and jf["order"]["stage"] == sget["booking"]["stage"] == "make" and any("直接改到" in (h.get("what") or "") for h in sget["booking"]["history"]),
          "改到某一步 forward: 档期 has it, its history says so")
    st, jb = call(rt, company, people, "bob", "order_advance", {"id": bid, "to": "intent", "jump": True})
    check(st == 200 and jb["order"]["stage"] == "intent", "改到某一步 back")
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
    st, cf = call(rt, company, people, "cat", "case_list", {"names": [cs["record"]["name"]]})
    st, cn = call(rt, company, people, "cat", "case_list", {"order": "new", "size": 50})
    st, co = call(rt, company, people, "cat", "case_list", {"order": "old", "size": 50})
    check(cf["total"] == 1 and cf["all"] == cn["total"] and [c["name"] for c in co["rows"]] == [c["name"] for c in cn["rows"]][::-1]
          and "story" not in cn["rows"][0], "我的收藏 by names over all of them; oldest first; the grid's rows are light (no story)")
    imported = next(c for c in cn["rows"] if c["title"] == "改过的名字")  # the imported 花园仪式, renamed by someone in the module proof
    st, cg = call(rt, company, people, "cat", "case_get", {"name": imported["name"]})
    check(cg["record"]["video"].startswith("https://v.example/1") and cg["record"]["music"] == "示例曲目" and len(cg["images"]) == 4
          and [(i["width"], i["height"]) for i in cg["images"]] == [(32, 48), (60, 40), (48, 32), (50, 30)],
          "a case's detail has its video links, music and pictures")
    sst, ct, data = wa.image("case", imported["name"] + "~1", "f", rt, {}, we.service_erp(rt), company)
    sst2, ct2, data2 = wa.image("case", imported["name"], "t", rt, {}, we.service_erp(rt), company)
    check(sst == 200 and ct == "image/png" and data == (company / "_cases" / "花园仪式_c10001" / "p2.jpg").read_bytes()
          and sst2 == 200 and ct2 in ("image/jpeg", "image/png"), "a case's picture by its place, full size (the viewer), and the cover's small copy: files from the library")
    # company-case-pics-v1: the pictures as files on the company drive, for the assistant to show in the conversation.
    st, cp = call(rt, company, people, "cat", "case_get", {"name": imported["name"], "pics": 3})
    check(st == 200 and "files" not in cg and len(cp["files"]) == 3 and len(set(cp["files"])) == 3 and cp["pictures"] == {"shown": 3, "all": 4}
          and all(f.startswith("_cases/") and (company / f).is_file() for f in cp["files"])
          and all(i["file"] == "" or (company / i["file"]).is_file() for i in cp["images"]),
          "a case's pictures as files (only when asked: pics), the cover first, each once, each a file there: %s" % cp.get("files"))
    st, cl = call(rt, company, people, "cat", "case_list", {"names": [imported["name"]], "pics": True})
    check(st == 200 and cl["rows"][0]["cover_file"] and cl["files"] == [cl["rows"][0]["cover_file"]] and (company / cl["files"][0]).is_file()
          and "cover_file" not in cn["rows"][0] and "files" not in cn, "the list's covers as files, only when asked: %s" % cl.get("files"))
    st, cbad = call(rt, company, people, "cat", "case_get", {"name": imported["name"], "pics": "many"})
    check(st == 400, "pics is a number (%s)" % st)
    bad = wa.library_file(rt, company, "lib:../runtime/roster.json")
    check(bad is None, "a path out of the library is refused")
    fc = cn["facets"]
    check(fc["case_kinds"][:2] == ["婚礼", "商业庆典"] and fc["case_tags"][:3] == ["户外婚礼", "小众", "法式"] and {"森系", "晚宴"} <= set(fc["case_tags"])
          and fc["case_colors"][0]["hex"] == "#759958" and any(c["name"] == "红色" for c in fc["case_colors"]),
          "the filters: the old system's values in its order, then what the cases carry besides (nothing fixed in the code)")
    st, cfgj = call(rt, company, people, "cat", "config")
    check(cfgj["case_tags"] == fc["case_tags"], "config gives the same filter values (the form's 类型 list)")
    st, x = call(rt, company, people, "cat", "case_save", {"fields": {"title": "x"}})
    check(st == 403, "an employee does not add one")
    st, tl = call(rt, company, people, "boss", "task_list")
    check(st == 200 and tl["total"] == 0, "tasks: ERPNext's, none yet")
    sst, ct, data = wa.image("item", "C001", "t", rt, {}, we.service_erp(rt))
    sst2, ct2, data2 = wa.image("item", "C001", "f", rt, {}, we.service_erp(rt))
    check(sst == 200 and data.endswith("thumb-白色花架_1.jpeg".encode()) and ct == "image/jpeg" and data2.endswith("full-白色花架_1.jpeg".encode()), "pictures: the small copy and the full one")
    # 新增订单 (a booking in 档期's store), 订单统计, the calendar's layers, 沟通类型, the statistics' numbers
    last_year = (TODAY.replace(year=TODAY.year - 1) if not (TODAY.month == 2 and TODAY.day == 29) else TODAY.replace(year=TODAY.year - 1, day=28)).isoformat()
    st, oc = call(rt, company, people, "amy", "order_create", {"fields": {"kind": "婚礼", "date": last_year, "groom": "新郎乙", "bride": "新娘甲", "groom_phone": "13511110000",
                                                                         "venue": "去年的酒店", "hall": "二号厅", "source": "直客", "planner": "阿美的方案"}})
    o = oc.get("order") or {}
    sst, sl, _ = schedule_api.handle("list", {}, dict(people["amy"], login="amy"), people, rt, company)
    check(st == 200 and o.get("title") == "新娘甲&新郎乙" and o["ext"].get("hall") == "二号厅" and o["ext"].get("planner_note") == "阿美的方案"
          and any(m["login"] == "amy" for m in o["team"]) and any(b["id"] == o["id"] for b in sl["bookings"]),
          "新增订单: a booking in 档期 (amy is on it, her 今天 has it), its own fields beside it")
    check("13511110000" in str((o.get("fields") or {}).get("phone")), "the order's phone is the booking's contact field")
    st, x = call(rt, company, people, "amy", "order_create", {"fields": {"kind": "婚礼", "source": "直客", "groom": "x"}})
    check(st == 400, "a new order needs its day")
    st, ost = call(rt, company, people, "boss", "order_stats", {"service": "all"})
    check(st == 200 and ost["total"] >= 4 and any(x["name"] == "婚礼" for x in ost["by_kind"]) and any(x["name"] == TODAY.strftime("%Y") for x in ost["by_year"]),
          "订单统计: by kind, by year")
    st, cal = call(rt, company, people, "boss", "calendar", {"month": TODAY.strftime("%Y-%m"), "layers": ["anniv", "plans"]})
    ann = [e for e in cal["days"].get(TODAY.isoformat(), []) if e["kind"] == "anniv"]
    check(st == 200 and ann and ann[0]["years"] == 1 and ann[0]["title"] == "新娘甲&新郎乙", "the calendar's 纪念日: last year's booking on today's date")
    st, cal = call(rt, company, people, "boss", "calendar", {"month": d(-2)[:7], "layers": ["plans"]})
    check(any(e["kind"] == "plan" and e["title"] == "甲&乙" for e in cal["days"].get(d(-2), [])), "the calendar's 计划: an open opportunity's next contact")
    amys = call(rt, company, people, "amy", "opp_list", {"size": 100})[1]["rows"]
    st, fl = call(rt, company, people, "amy", "opp_follow", {"name": amys[0]["name"], "note": "约了下周见", "types": ["意向沟通", "销售跟进"]})
    check(st == 200 and fl["notes"][0]["types"] == ["意向沟通", "销售跟进"] and fl["notes"][0]["text"] == "约了下周见", "a 沟通记录 with its types")
    st, sts = call(rt, company, people, "boss", "stats", {"days": 0})
    check(st == 200 and sts["kpis"]["new"] == sts["total"] and sts["kpis"]["won"] == sts["won"] and sts["kpis"]["amount"] is None and len(sts["new_rows"]) == sts["total"],
          "销售统计: the numbers (no amounts: finance is off), the new list")
    st, al = call(rt, company, people, "boss", "opp_list", {"preset": "all", "all": True})
    check(st == 200 and len(al["rows"]) == al["total"] and al["totals"]["count"] == al["total"] and "budget" in al["summary"] and "visited" in al["summary"],
          "the board's list: every row; 结果统计 by budget, kind, state, source, visited, tags")
    st, dl = call(rt, company, people, "boss", "opp_list", {"preset": "all", "date_by": "added_at", "from": d(-3), "to": d(0)})
    check(st == 200 and dl["total"] >= 2, "filter by another date (添加日期)")
    st, c = call(rt, company, people, "boss", "config")
    check(st == 200 and c.get("roles") and c.get("note_types") and any(p["admin"] for p in c["people"]), "config: the roles (按人员), 沟通类型, who is an admin")
    prove_follow_up(rt, company, people)
    audit = (rt / wa.AUDIT_NAME).read_text(encoding="utf-8")
    check('"do": "convert"' in audit and "13600000000" not in audit, "the audit has the changes, never a phone")


def prove_follow_up(rt: Path, company: Path, people: dict) -> None:
    """The user, 2026-12-03 (1-3): clear the old ones, follow up on a rhythm (the same day, 48 hours, day 5, weekly) through
    今天 and the chat, and let the assistant write it down."""
    now = NOW
    def handle(login, route, p):
        return wa.handle(route, p, dict(people[login], login=login), people, rt, company, erp=we.service_erp(rt), now=now)
    # a new one: first contact the same day; the admin put amy on it: amy is told right away
    st, b, ctx = handle("boss", "opp_save", {"fields": {"customer": "节奏甲", "event_date": d(80), "venue": "某酒店", "followers": "amy", "source": "直客"}})
    rec = b["record"]
    check(st == 200 and rec["next_contact"][:10] == d(0) and rec["state"] == "跟进中", "a new opportunity: its first contact is today")
    told = ctx.get("notify") or []
    check(len(told) == 1 and told[0][0] == "amy" and "节奏甲" in told[0][1] and "今天先联系一次" in told[0][1], "the one put on it is told in the chat right away")
    st, b, ctx = handle("bob", "opp_save", {"fields": {"customer": "自己的客户", "event_date": d(90)}})
    check(st == 200 and not ctx.get("notify"), "nobody is told about their own new one")
    # the rhythm: no next contact given -> 2 days after the first, 3 after the second, then weekly
    st, b, _ = handle("amy", "opp_follow", {"name": rec["name"], "note": "第一次电话"})
    n1 = b["record"]["next_contact"][:10]
    st, b, _ = handle("amy", "opp_follow", {"name": rec["name"], "note": "第二次"})
    n2 = b["record"]["next_contact"][:10]
    st, b, _ = handle("amy", "opp_follow", {"name": rec["name"], "note": "第三次"})
    n3 = b["record"]["next_contact"][:10]
    check((n1, n2, n3) == (d(2), d(3), d(7)), "the rhythm: 2 days after the first, 3 after the second, then a week (%s %s %s)" % (n1, n2, n3))
    st, b, _ = handle("amy", "opp_follow", {"name": rec["name"], "note": "约好了", "next_contact": d(1, "%Y-%m-%d 10:00")})
    check(b["record"]["next_contact"].startswith(d(1)), "a next contact the person names wins")
    # an admin assigns an unassigned one: due today, the person told
    o3 = next(r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("src") == "yowed:O3")
    st, b, ctx = handle("boss", "opp_save", {"name": o3["name"], "fields": {"followers": "cat"}})
    check(st == 200 and b["record"]["state"] == "跟进中" and (ctx.get("notify") or [("",)])[0][0] == "cat", "an admin assigns 待分配: it is open, cat is told")
    # 今天: cat has it (it was due yesterday), the admin has the ones nobody has and the stalled ones
    st, t, _ = handle("cat", "today", {})
    check(st == 200 and any(x["name"] == o3["name"] for x in t["items"]) and "new" not in t, "今天: cat's own follow-ups (no admin lists)")
    st, t, _ = handle("boss", "today", {})
    check(st == 200 and isinstance(t.get("new"), list) and isinstance(t.get("stalled"), list), "今天 for an admin: 待分配 and two weeks without an order")
    st, t, _ = handle("amy", "today", {})
    check(not any(x["name"] == rec["name"] for x in t["items"]), "a follow-up done (next one tomorrow) is not in today's list")
    # the morning message: each person their own, due today or late
    r = wa.reminders(rt, people, we.service_erp(rt), now)
    check("今天要跟进的客户" in r.get("cat", "") and "节奏甲" not in r.get("amy", ""), "the morning lines: cat's due ones; amy's done one not there")
    # 清理: the dry run counts, the run closes with the reason and a batch, the undo brings them back
    st, old, _ = handle("boss", "opp_save", {"fields": {"customer": "早就办完了", "event_date": d(-30), "followers": "bob"}})
    check(st == 200 and old["record"]["state"] == "跟进中", "an open one whose day has passed (never followed)")
    st, x, _ = handle("amy", "cleanup", {})
    check(st == 403, "only an admin cleans up")
    st, dry, _ = handle("boss", "cleanup", {"dry": True})
    rules = {r["id"]: r for r in dry["rules"]}
    check(st == 200 and set(rules) == {"opp_past", "opp_nodate", "lead_old"}, "the site's three rules")
    past = rules["opp_past"]["count"]
    check(past >= 1, "an open opportunity whose day has passed and nobody followed for 90 days is found (%d)" % past)
    st, run, _ = handle("boss", "cleanup", {"rule": "opp_past", "dry": False})
    closed = [r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("batch") == run["batch"]]
    check(st == 200 and run["closed"] == past == len(closed) and all(r["state"] == "已流失" and r["lost_reason"] == "婚期已过" and r["prev_state"] for r in closed),
          "cleaned: lost with the rule's reason, the state before kept")
    st, dry2, _ = handle("boss", "cleanup", {"dry": True})
    check({r["id"]: r for r in dry2["rules"]}["opp_past"]["count"] == 0 and any(b["batch"] == run["batch"] for b in dry2["batches"]), "nothing left for that rule; the batch is listed")
    st, und, _ = handle("boss", "cleanup_undo", {"batch": run["batch"]})
    back = [r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r["name"] in {c["name"] for c in closed}]
    check(st == 200 and und["restored"] == past and all(r["state"] == c["prev_state"] and not r.get("batch") for r, c in zip(sorted(back, key=lambda r: r["name"]), sorted(closed, key=lambda r: r["name"]))),
          "the batch undone: each back to the state it had")


def b64(data: bytes) -> str:
    import base64
    return base64.b64encode(data).decode()


def prove_crm(rt: Path, company: Path, people: dict, src: Path) -> None:
    """BIGDAY 2026-12-04 (company-workbench-crm-v1, -hotels-v1): 客户跟进 one table (an enquiry not yet an opportunity, or
    the opportunity; the step it is at), 群名, 流失结果 and 流失原因, the last 跟进 and who wrote it, an enquiry's notes on
    its opportunity; 按人统计 (every customer and every order a person has, the orders they changed); a thing's photo
    from the page; hotels with their halls and photos."""
    erp_ = we.service_erp(rt)
    wa._CACHE.clear()
    leads, opps = wa.rows({"erp": erp_}, "lead"), wa.rows({"erp": erp_}, "opp")
    st, c = call(rt, company, people, "boss", "config")
    check("lost_results" not in c and c.get("hotel_coops") and c["sales_tabs"][0]["id"] == "follow" and c["sales_tabs"][1]["id"] == "team",
          "config: no 流失结果 choices (BIGDAY 12-04: just the reason, typed), the hotels' 合作情况, 客户跟进 and 按人统计 first")
    # one table
    st, al = call(rt, company, people, "boss", "crm_list", {"view": "all", "all": True})
    made = {r["name"] for r in leads if r.get("opportunity")}
    want = len(leads) - len(made) + len(opps)
    check(st == 200 and al["total"] == al["counts"]["all"] == len(al["rows"]) == want,
          "客户跟进: every customer once (%s = enquiries not made opportunities + opportunities %s)" % (al.get("total"), want))
    # company-ext-chain-v1 (the agent is shown 20000 characters of an answer): brief, a customer a short line, in pages
    st, br = call(rt, company, people, "boss", "crm_list", {"view": "all", "brief": True, "size": 15})
    check(st == 200 and br["total"] == want and br["pages"] == (want + 14) // 15 and len(br["rows"]) == min(15, want)
          and [r["name"] for r in br["rows"]] == [r["name"] for r in al["rows"][:15]] and all("phone" not in r and "can_edit" not in r for r in br["rows"])
          and all(v not in ("", None, False) for r in br["rows"] for k, v in r.items() if k != "last_note")
          and "people" not in br and br["counts"] == al["counts"], "客户跟进 brief: the same customers in the same order, a short line each, no empty fields, pages")
    st, tb = call(rt, company, people, "boss", "team", {"brief": True})
    st2, tf = call(rt, company, people, "boss", "team", {})
    check(st == 200 and tb["brief"] and [(x["login"], x["customers_n"], x["orders_n"]) for x in tb["people"]] == [(x["login"], x["customers_n"], x["orders_n"]) for x in tf["people"]]
          and all("customers" not in x and "orders" not in x and "updated" not in x for x in tb["people"]) and tb["totals"] == tf["totals"]
          and tb["unassigned_n"] == tf["unassigned_n"], "按人统计 brief: every person's numbers, none of the lists")
    one = next(x for x in tf["people"] if x["customers_n"] and not x["off_roster"])
    st, tw = call(rt, company, people, "boss", "team", {"who": one["login"]})
    check(st == 200 and len(tw["people"]) == 1 and tw["people"][0]["customers"] == one["customers"] and tw["people"][0]["orders"] == one["orders"],
          "按人统计 who: one person, every customer and order")
    st, tw = call(rt, company, people, "amy", "team", {"who": "boss"})
    check(st == 200 and [x["login"] for x in tw["people"]] in ([], ["amy"]) and all(x["login"] != "boss" for x in tw["people"]), "按人统计 who: an employee never gets another person")
    st, ob = call(rt, company, people, "boss", "order_list", {"brief": True})
    st2, of = call(rt, company, people, "boss", "order_list", {})
    check(st == 200 and ob["total"] == of["total"] and ob["pages"] >= 1 and [r["id"] for r in ob["rows"]] == [r["id"] for r in of["rows"]]
          and all("steps" not in r and "fields" not in r and set(r["ext"]) <= {"budget", "kind", "slot", "hall", "tables", "source"} for r in ob["rows"]),
          "订单 brief: the same orders, a short line each")
    check(made and not any(x["kind"] == "lead" and x["name"] in made for x in al["rows"]), "an enquiry made an opportunity is its opportunity's row, not two")
    stages = {k for k, _n in wa.CRM_STAGES} | {"lost", "review"}
    cn = al["counts"]
    check(all(x["stage"] in stages and x["stage_name"] for x in al["rows"]) and cn["open"] == sum(cn[k] for k in wa.CRM_OPEN)
          and cn["all"] == cn["open"] + cn["won"] + cn["lost"], "each row has its step; the counts add up")
    check(all(not x["followers"] for x in al["rows"] if x["stage"] == "new") and any(x["stage"] == "won" and x["booking"] for x in al["rows"]),
          "待分配 is nobody's; an order made is 已签单")
    st, op = call(rt, company, people, "boss", "crm_list", {"view": "open", "all": True})
    late = [x["overdue"] for x in op["rows"]]
    check(op["total"] == cn["open"] and all(x["stage"] in wa.CRM_OPEN for x in op["rows"]) and late == sorted(late, reverse=True), "在跟: the open ones, the late first")
    # who sees what (unchanged: an employee their own)
    st, am = call(rt, company, people, "amy", "crm_list", {"view": "all", "all": True})
    st, ao = call(rt, company, people, "amy", "opp_list", {"preset": "all", "all": True})
    st, alx = call(rt, company, people, "amy", "lead_list", {"preset": "all", "all": True})
    check({x["name"] for x in am["rows"] if x["kind"] == "opp"} == {r["name"] for r in ao["rows"]}
          and {x["name"] for x in am["rows"] if x["kind"] == "lead"} <= {r["name"] for r in alx["rows"]} and am["total"] < al["total"] and not am.get("people"),
          "amy sees in 客户跟进 exactly what she sees in 机会 and 客资 (not the others')")
    st, am2 = call(rt, company, people, "amy", "crm_list", {"view": "all", "all": True, "who": "bob"})
    check(am2["total"] == am["total"], "an employee's `who` is ignored")
    st, wa_ = call(rt, company, people, "boss", "crm_list", {"view": "all", "all": True, "who": "amy"})
    st, wn = call(rt, company, people, "boss", "crm_list", {"view": "all", "all": True, "who": "none"})
    check(wa_["total"] >= 1 and all("amy" in x["followers"] for x in wa_["rows"]) and wn["total"] >= 1 and all(not x["followers"] for x in wn["rows"])
          and any(p["login"] == "amy" for p in al.get("people") or []), "an admin: one person's customers, the ones nobody follows; the people to pick")
    # 群名, the last 跟进 and who wrote it
    mine = next(x for x in am["rows"] if x["kind"] == "opp")
    st, sv = call(rt, company, people, "amy", "opp_save", {"name": mine["name"], "fields": {"group_name": "示例群·婚礼筹备"}})
    st, fl = call(rt, company, people, "amy", "opp_follow", {"name": mine["name"], "note": "发了三个案例，客人喜欢草坪那个"})
    st, q = call(rt, company, people, "boss", "crm_list", {"view": "all", "q": "示例群"})
    row = (q.get("rows") or [{}])[0]
    check(sv["record"].get("group_name") == "示例群·婚礼筹备" and q["total"] == 1 and row["group_name"] == "示例群·婚礼筹备"
          and row["last_note"].startswith("发了三个案例") and row["last_by"] == "amy" and row["last_by_name"] == "阿美",
          "群名 kept and searched; 最近跟进: what and who")
    # 流失结果 and 流失原因
    st, nl = call(rt, company, people, "bob", "lead_save", {"fields": {"customer": "流失示例", "phone": "13700000001", "source": "小红书", "source_note": "酒店介绍来的"}})
    lname = nl["record"]["name"]
    st, l1 = call(rt, company, people, "bob", "lead_lose", {"name": lname, "result": "签了别家", "reason": "嫌贵"})
    st2, l2 = call(rt, company, people, "boss", "lead_lose", {"name": lname, "reason": "嫌贵，预算只有两万"})
    st, lq = call(rt, company, people, "boss", "crm_list", {"view": "lost", "q": "流失示例"})
    lr = (lq.get("rows") or [{}])[0]
    check(l1["record"]["state"] == "流失待审核" and l1["record"].get("lost_result") == "签了别家" and l2["record"]["state"] == "已流失"
          and l2["record"].get("lost_result") == "签了别家" and lr.get("stage") == "lost" and lr.get("lost_result") == "签了别家"
          and lr.get("lost_reason") == "嫌贵，预算只有两万" and lr.get("source_note") == "酒店介绍来的",
          "流失: the result and the reason (an admin confirming without a result keeps the one given); 来源说明 on the row")
    # an enquiry's notes go with it to its opportunity
    st, n2 = call(rt, company, people, "bob", "lead_save", {"fields": {"customer": "转机会示例", "phone": "13700000002"}})
    st, _f = call(rt, company, people, "bob", "lead_follow", {"name": n2["record"]["name"], "note": "客资时聊过预算"})
    st, cv = call(rt, company, people, "bob", "lead_convert", {"name": n2["record"]["name"]})
    st, og = call(rt, company, people, "bob", "opp_get", {"name": cv.get("opportunity")})
    check(st == 200 and any(x.get("from_lead") and x["text"] == "客资时聊过预算" for x in og.get("notes") or []),
          "the opportunity's 跟进 has what was written while it was an enquiry (marked so)")
    # 按人统计
    st, tm = call(rt, company, people, "boss", "team")
    st, crm_all = call(rt, company, people, "boss", "crm_list", {"view": "open", "all": True})
    ppl = {p["login"]: p for p in tm.get("people") or []}
    check(st == 200 and tm["admin"] and set(ppl) >= {"boss", "amy", "bob", "cat"} and tm["totals"]["customers"] == crm_all["total"],
          "按人统计: every person on the roster; the totals are 客户跟进's")
    full = all(p["customers_n"] == len(p["customers"]) == sum(1 for x in crm_all["rows"] if ((not x["followers"] and x["followers_text"]) if p["off_roster"] else p["login"] in x["followers"]))
               and p["orders_n"] == len(p["orders"]) and sum(p["by_stage"].values()) == p["customers_n"] for p in ppl.values())
    check(full, "each person's whole list: every customer they follow, every order they are on (none left out)")
    old = ppl.get("~") or {}
    check(old.get("off_roster") and old["customers_n"] >= 1 and [p["off_roster"] for p in tm["people"]] == sorted(p["off_roster"] for p in tm["people"])
          and sum(1 for p in tm["people"] if p["off_roster"]) == 1 and any(x["name"] == "旧同事" for x in old["names"])
          and not any(p["login"].startswith("~") and p["login"] != "~" for p in tm["people"]),
          "BIGDAY 12-04 (前同事): the roster's people a line each; the older system's names one line after them, its customers the ones nobody on the roster follows")
    st, al2 = call(rt, company, people, "boss", "crm_list", {"view": "all", "all": True})
    st, wo = call(rt, company, people, "boss", "crm_list", {"view": "open", "all": True, "who": "~"})
    check(wo["total"] == old["customers_n"] and all(not x["followers"] and x["followers_text"] for x in wo["rows"])
          and [p["login"] for p in al2["people"] if p.get("off_roster")] == ["~"] and not any(x["followers_text"] for x in wn["rows"]),
          "客户跟进: one 跟进人 choice for them (to give to someone); 没人跟的 are not theirs")
    ol = call(rt, company, people, "boss", "order_list", {"q": "新客"})[1]["rows"][0]
    bob = ppl["bob"]
    check(any(o["id"] == ol["id"] and o["stage_name"] for o in bob["orders"]) and any(o["id"] == ol["id"] and o["changes"] >= 3 for o in bob["updated"])
          and bob["updated_n"] == len(bob["updated"]), "bob's orders in hand and the ones he changed this week (how many changes)")
    imported = {r["id"] for r in call(rt, company, people, "boss", "order_list", {"service": "all", "all": True, "size": 100})[1]["rows"] if r.get("src")}
    check(imported and not any(o["id"] in imported for p in ppl.values() for o in p["updated"]),
          "近 7 天改过: an import's own lines (the bookings it made) are not someone's changes")
    check(tm["unassigned_n"] == len(tm["unassigned"]) == sum(1 for x in crm_all["rows"] if x["stage"] == "new"), "没人跟的: the 待分配 ones")
    st, tme = call(rt, company, people, "amy", "team")
    check(st == 200 and not tme["admin"] and [p["login"] for p in tme["people"]] == ["amy"] and tme["unassigned"] == []
          and all(o["id"] for o in tme["people"][0]["updated"]), "an employee sees only their own line")
    # the older system's names: an admin who reassigns on the page sets the whole list (the name off the roster goes);
    # the aliases file and a second import move a name to its login, so a customer counts once
    o2 = next(r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("src") == "yowed:O2")
    before = ppl["~"]["customers_n"]
    st, ra = call(rt, company, people, "boss", "opp_save", {"name": o2["name"], "fields": {"followers": "boss", "venue": o2.get("venue") or ""}})
    st2, t2 = call(rt, company, people, "boss", "team")
    p2 = {p["login"]: p for p in t2["people"]}
    check(st == 200 and not ra["record"].get("followers_text") and ra["record"]["followers_names"] == "老板"
          and (p2.get("~") or {}).get("customers_n", 0) == before - 1 and any(c["name"] == o2["name"] for c in p2["boss"]["customers"]),
          "an admin reassigns on the page: the old name goes with it (counted under the new person only)")
    st, same = call(rt, company, people, "boss", "opp_save", {"name": next(r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("src") == "yowed:O1")["name"],
                                                             "fields": {"followers": "amy", "budget": "6w"}})
    check(same["record"].get("followers_text") == "旧同事", "an edit that leaves the followers as they were keeps the old name")
    (rt / "workbench-aliases.json").write_text(json.dumps({"旧同事": "bob"}, ensure_ascii=False), encoding="utf-8")
    rc, out = quiet(wi.main, ["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss", "--only", "lead,opp"])
    wa._CACHE.clear()                       # the import is another process on a site: the service's short cache, here at once
    o1 = next(r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("src") == "yowed:O1")
    o2 = next(r for r in wa.rows({"erp": we.service_erp(rt)}, "opp") if r.get("src") == "yowed:O2")
    st3, t3 = call(rt, company, people, "boss", "team")
    p3 = {p["login"]: p for p in t3["people"]}
    check(rc == 0 and wa._logins(o1.get("followers")) == ["amy", "bob"] and not o1.get("followers_text")
          and wa._logins(o2.get("followers")) == ["boss"] and not o2.get("followers_text") and "~" not in p3
          and any(c["name"] == o1["name"] for c in p3["bob"]["customers"]),
          "an aliases file and a second import: the name goes to its login beside who was there, once; a reassigned one stays reassigned")
    (rt / "workbench-aliases.json").unlink()
    # 新增物品 with its photo (B8)
    st, ip = call(rt, company, people, "boss", "item_photo", {"name": "C002", "file": b64(JPEG), "thumb": "data:image/jpeg;base64," + b64(JPEG), "filename": "新照片.jpg"})
    url = erp.docs["Item"]["C002"].get("image") or ""
    sst, ct, data = wa.image("item", "C002", "f", rt, {}, we.service_erp(rt))
    check(st == 200 and url.endswith("新照片.jpg") and erp.files.get(url) == JPEG and data == JPEG and erp.docs["Item"]["C002"].get("tdh_thumb", "").endswith(".jpg"),
          "a thing's photo from the page: in ERPNext on the thing, its small copy too")
    st1, _x = call(rt, company, people, "amy", "item_photo", {"name": "C002", "file": b64(JPEG)})
    st2, bad = call(rt, company, people, "boss", "item_photo", {"name": "C002", "file": b64(b"MZ not a picture")})
    check(st1 == 403 and st2 == 400 and "JPG" in bad.get("error", ""), "an employee does not; what is not a picture is refused")
    # hotels (酒店 has its own fields, not a showcase's)
    hd = erp.docs["DocType"].get(we.HOTEL_DOCTYPE) or {}
    hf = {f["fieldname"]: f["fieldtype"] for f in hd.get("fields") or []}
    check(hf.get("halls") == "Table" and hf.get("photos") == "Table" and hf.get("halls_text") == "Small Text" and hf.get("tables_max") == "Int"
          and we.HOTEL_HALL_DOCTYPE in erp.docs["DocType"] and we.HOTEL_PHOTO_DOCTYPE in erp.docs["DocType"], "the hotel DocTypes: halls and photos as tables")
    halls = [{"hall": "一号厅", "length": "30米", "width": "20", "height": "8.5", "tables_min": "20", "tables_max": "30", "shape": "无柱"},
             {"hall": "二号厅", "tables_min": "10"}, {"hall": "  "}]
    st, hs = call(rt, company, people, "boss", "hotel_save", {"fields": {"title": "海边酒店", "area": "东区", "coop": "合作中", "contact_phone": "020-0000"}, "halls": halls})
    rec = hs.get("record") or {}
    hn = rec.get("name")
    check(st == 200 and rec.get("halls_text") == "一号厅 20-30 桌 · 二号厅 10 桌" and rec.get("tables_max") == 30 and len(hs["halls"]) == 2
          and hs["halls"][0]["length"] == 30.0 and hs["halls"][0]["height"] == 8.5 and hs["halls"][1]["tables_max"] == 10 and all(x["row"] for x in hs["halls"]),
          "a hotel with its halls: sizes and tables as numbers, an empty hall dropped, 宴会厅一览 and the most tables")
    check(any(x["title"] == "海边仪式" for x in hs["cases"]), "its showcases (the cases held there)")
    st, x = call(rt, company, people, "boss", "hotel_save", {"fields": {"title": "坏的"}, "halls": [{"hall": "厅", "tables_max": "很多"}]})
    check(st == 400 and "数字" in x.get("error", ""), "a size that is not a number is refused")
    st, h1 = call(rt, company, people, "cat", "hotel_list", {"tables": 25})
    st, h2 = call(rt, company, people, "cat", "hotel_list", {"tables": 31})
    st, h3 = call(rt, company, people, "cat", "hotel_list", {"q": "二号厅", "area": "东区"})
    check(h1["total"] == 1 and h2["total"] == 0 and h3["total"] == 1 and "东区" in h1["areas"] and "合作中" in h1["coops"] and not h1["admin"],
          "hotels for everyone: by how many tables, by hall, by area")
    st, x = call(rt, company, people, "cat", "hotel_save", {"name": hn, "fields": {"title": "改"}})
    st2, _y = call(rt, company, people, "cat", "hotel_photo", {"name": hn, "file": b64(JPEG)})
    check(st == 403 and st2 == 403, "an employee does not change a hotel")
    pic = png(40, 30, (200, 180, 160))
    st, p1 = call(rt, company, people, "boss", "hotel_photo", {"name": hn, "file": b64(JPEG), "thumb": b64(JPEG), "width": 1600, "height": 1000, "filename": "外观.jpg"})
    st2, p2 = call(rt, company, people, "boss", "hotel_photo", {"name": hn, "hall": "一号厅", "file": b64(pic), "width": 40, "height": 30, "filename": "一号厅.png"})
    check(st == st2 == 200 and [(x["hall"], x["cover"], x["width"]) for x in p2["photos"]] == [("", True, 1600), ("一号厅", False, 40)],
          "photos: how it looks (the first is its picture) and a hall's")
    s1, ct1, d1 = wa.image("hotel", hn, "f", rt, {}, we.service_erp(rt))
    s2, ct2, d2 = wa.image("hotel", hn + "~1", "f", rt, {}, we.service_erp(rt))
    check(s1 == s2 == 200 and d1 == JPEG and d2 == pic, "a hotel's picture and a photo by its place")
    ren = [dict(hs["halls"][0], hall="金色大厅"), hs["halls"][1]]
    st, rn = call(rt, company, people, "boss", "hotel_save", {"name": hn, "fields": {"title": "海边酒店"}, "halls": ren})
    check(st == 200 and [x["hall"] for x in rn["halls"]] == ["金色大厅", "二号厅"] and [x["hall"] for x in rn["photos"]] == ["", "金色大厅"]
          and rn["record"]["halls_text"].startswith("金色大厅"), "a hall renamed keeps its photos")
    st, cv2 = call(rt, company, people, "boss", "hotel_cover", {"name": hn, "idx": 1})
    st2, dl = call(rt, company, people, "boss", "hotel_photo_del", {"name": hn, "idx": 1})
    check(cv2["photos"][1]["cover"] and len(dl["photos"]) == 1 and dl["photos"][0]["cover"], "another picture for the list; deleting it brings back the first one")
    st, x = call(rt, company, people, "boss", "hotel_photo_del", {"name": hn, "idx": 5})
    check(st == 404, "no such photo")
    st, x = call(rt, company, people, "cat", "hotel_delete", {"name": hn})
    st2, dd = call(rt, company, people, "boss", "hotel_delete", {"name": hn})
    st3, gone = call(rt, company, people, "cat", "hotel_get", {"name": hn})
    check(st == 403 and st2 == 200 and st3 == 404, "only an admin deletes a hotel")
    audit = (rt / wa.AUDIT_NAME).read_text(encoding="utf-8")
    check('"hotel"' in audit and "13700000001" not in audit and "020-0000" not in audit, "the audit has the hotels' changes, never a phone")


def prove_hotel_excel(rt: Path, company: Path, people: dict) -> None:
    """company-workbench-hotels-v2: 酒店资料录入表.xlsx (the hotels there already), filled in elsewhere, a preview, then the
    import: hotels by name, halls by name in their hotel, empty cells change nothing, nothing deleted; read with the standard
    library alone (xlsx_lite), what other programs save included (shared strings, inline and rich text)."""
    import zipfile
    import xlsx_lite as xl
    st, a = call(rt, company, people, "boss", "hotel_save", {"fields": {"title": "甲酒店", "area": "东区", "contact": "王经理"},
                                                             "halls": [{"hall": "金厅", "length": 30, "width": 20, "tables_max": 30}, {"hall": "银厅", "tables_max": 12}]})
    an = a["record"]["name"]
    call(rt, company, people, "boss", "hotel_photo", {"name": an, "file": b64(JPEG), "filename": "a.jpg"})
    st, t = call(rt, company, people, "boss", "hotel_template")
    data = base64.b64decode(t.get("file") or "")
    sheets = dict(xl.read(data)) if st == 200 else {}
    raw = zipfile.ZipFile(io.BytesIO(data)).read("xl/worksheets/sheet1.xml").decode() if data else ""
    check(st == 200 and t["filename"].endswith(".xlsx") and list(sheets) == ["酒店", "宴会厅", "填写说明"]
          and sheets["酒店"][0][0] == "酒店名称 *" and sheets["宴会厅"][0][:3] == ["酒店名称 *", "厅名 *", "长（米）"]
          and any(r[:2] == ["甲酒店", "东区"] for r in sheets["酒店"]) and any(r[:3] == ["甲酒店", "金厅", "30"] for r in sheets["宴会厅"])
          and "dataValidation" in raw and "合作中" in raw and 'state="frozen"' in raw,
          "录入表: three sheets, the hotels and halls there already, a drop-down for 合作情况, the header row frozen")
    st1, _x = call(rt, company, people, "cat", "hotel_template")
    st2, _y = call(rt, company, people, "cat", "hotel_import", {"file": t.get("file")})
    check(st1 == 403 and st2 == 403, "an employee neither downloads nor imports")
    filled = xl.write([
        {"name": "酒店", "rows": [["酒店名称 *", "区域", "合作情况", "对接人"], ["甲酒店", "南区", "", ""], ["乙酒店", "西区", "可合作", "李"], ["", "北区"]]},
        {"name": "宴会厅", "rows": [["酒店名称 *", "厅名 *", "长（米）", "宽（米）", "最少桌", "最多桌", "说明"],
                                  ["甲酒店", "金厅", "", "", "", 35, ""], ["", "新厅", 18, 12, 8, 12, "无柱"],
                                  ["乙酒店", "大厅", "四十", 25, "", 50, ""], ["乙酒店", "", 10, "", "", "", ""]]},
        {"name": "填写说明", "rows": [["酒店名称", "厅名"], ["示例酒店", "一号厅"]]}])
    before = call(rt, company, people, "boss", "hotel_list")[1]["all"]
    st, pre = call(rt, company, people, "boss", "hotel_import", {"file": b64(filled), "dry": True})
    hs = {x["title"]: x for x in pre.get("hotels") or []}
    check(st == 200 and pre["dry"] and pre["counts"]["new"] == 1 and pre["counts"]["update"] == 1 and set(hs) == {"甲酒店", "乙酒店"}
          and hs["甲酒店"]["fields"] == ["area"] and hs["甲酒店"]["halls_new"] == 1 and hs["甲酒店"]["halls_changed"] == 1
          and len(pre["problems"]) == 3 and any("四十" in x for x in pre["problems"]) and any("没写酒店名称" in x for x in pre["problems"])
          and call(rt, company, people, "boss", "hotel_list")[1]["all"] == before,
          "the preview: one new, one changed (区域, a new hall, a hall's tables), what was not read listed; nothing written yet")
    st, run = call(rt, company, people, "boss", "hotel_import", {"file": b64(filled), "dry": False})
    lst = call(rt, company, people, "boss", "hotel_list")[1]
    a2 = call(rt, company, people, "boss", "hotel_get", {"name": an})[1]
    b2n = next(x["name"] for x in lst["rows"] if x["title"] == "乙酒店")
    b2 = call(rt, company, people, "boss", "hotel_get", {"name": b2n})[1]
    halls = {x["hall"]: x for x in a2["halls"]}
    check(st == 200 and run["done"] == 2 and not run["failed"] and lst["all"] == before + 1
          and a2["record"]["area"] == "南区" and a2["record"]["contact"] == "王经理" and set(halls) == {"金厅", "银厅", "新厅"}
          and halls["金厅"]["tables_max"] == 35 and halls["金厅"]["length"] == 30 and halls["新厅"]["tables_min"] == 8 and halls["新厅"]["note"] == "无柱"
          and len(a2["photos"]) == 1 and a2["record"]["tables_max"] == 35 and "新厅 8-12 桌" in a2["record"]["halls_text"],
          "imported: 区域 changed, an empty cell kept (对接人), a hall's tables changed (its size kept), a hall added, none deleted, the photos kept")
    check(b2["record"]["coop"] == "可合作" and [x["hall"] for x in b2["halls"]] == ["大厅"] and b2["halls"][0]["length"] is None
          and b2["halls"][0]["width"] == 25.0 and b2["record"]["tables_max"] == 50, "a new hotel with its hall (the cell that was not a number left empty)")
    st, again = call(rt, company, people, "boss", "hotel_import", {"file": b64(filled), "dry": True})
    check(again["counts"]["new"] == 0 and again["counts"]["update"] == 0 and again["counts"]["same"] == 2, "the same sheet again: nothing to change")
    # what Excel / WPS / Numbers save: shared strings (rich text, phonetic guides), inline strings, cells skipped, no row numbers
    other = io.BytesIO()
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with zipfile.ZipFile(other, "w") as z:
        z.writestr("xl/workbook.xml", '<workbook %s xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   '<sheet name="Sheet1" sheetId="1" r:id="rId9"/></sheets></workbook>' % ns)
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId9" Type="x" Target="/xl/worksheets/data.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", '<sst %s><si><t>酒店名称</t></si><si><r><t>丙</t></r><r><rPr><b/></rPr><t>酒店</t></r><rPh><t>ピン</t></rPh></si>'
                   '<si><t>厅名</t></si><si><t>最多桌</t></si></sst>' % ns)
        z.writestr("xl/worksheets/data.xml", '<worksheet %s><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>'
                   '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" t="inlineStr"><is><t>主厅</t></is></c><c r="D3"><v>40.0</v></c></row></sheetData></worksheet>' % ns)
    rd = xl.read(other.getvalue())
    check(rd == [("Sheet1", [["酒店名称", "厅名", "", "最多桌"], [], ["丙酒店", "主厅", "", "40"]])], "another program's .xlsx is read (rich text, inline text, gaps): %s" % (rd,))
    st, pre2 = call(rt, company, people, "boss", "hotel_import", {"file": b64(other.getvalue())})
    check(st == 200 and pre2["counts"]["new"] == 1 and pre2["hotels"][0]["title"] == "丙酒店" and pre2["hotels"][0]["halls_new"] == 1,
          "one sheet with the hotel and its halls together is understood too")
    st, bad = call(rt, company, people, "boss", "hotel_import", {"file": b64(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1 old xls")})
    st2, none = call(rt, company, people, "boss", "hotel_import", {"file": b64(xl.write([{"name": "x", "rows": [["名字", "电话"], ["a", "1"]]}]))})
    check(st == 400 and ".xlsx" in bad.get("error", "") and st2 == 400 and "酒店名称" in none.get("error", ""), "an old .xls and a sheet with no 酒店名称 are refused with what to do")
    for n in (an, b2n):
        call(rt, company, people, "boss", "hotel_delete", {"name": n})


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
        check(st == 200 and json.loads(raw)["total"] == 1, "cat's list is cat's (the one the admin gave him)")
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
    skill = (ROOT / "desk" / "pack" / "common" / "skills" / "company-workbench" / "SKILL.md").read_text(encoding="utf-8")
    check(skill.startswith("---\nname: company-workbench\n") and "`pack` 填 `workbench`" in skill and "/opp_follow" in skill and "截图" in skill,
          "the pack carries the assistant's skill (follow-ups, screenshots)")
    check("/team" in skill and "/crm_list" in skill and "不要只挑最急的几条" in skill and "各几单" in skill.split("---")[1],
          "the skill: 按人统计 and 客户跟进 (B1: every person, every customer and order, never only the urgent ones)")
    sk2 = (ROOT / "desk" / "pack" / "common" / "skills" / "company-schedule" / "SKILL.md").read_text(encoding="utf-8")
    check("`/team`" in sk2 and "每个人、每一场都列全" in sk2, "档期's skill sends per-person questions to /team")
    papi = (ROOT / "server" / "people-api.py").read_text(encoding="utf-8")
    idx = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "index.js").read_text(encoding="utf-8")
    check('kind not in ("item", "case", "hotel")' in papi and "/^(item|case|hotel)$/" in idx, "the picture route serves hotels' photos (the service and the desk)")
    caddy = (ROOT / "server" / "workbench" / "workbench.caddy").read_text(encoding="utf-8")
    check("handle /company/ext/workbench/*" in caddy and "127.0.0.1:4181" in caddy, "the Caddy route sends /company/ext/workbench/* to the people service")
    inst = (ROOT / "server" / "workbench" / "install-workbench.ps1").read_bytes()
    check(all(b < 128 for b in inst), "install-workbench.ps1 is ASCII (Windows PowerShell 5.1)")
    t = inst.decode("ascii")
    check("skills\\company-workbench" in t and "caddy\\ext\\workbench.caddy" in t and "workbench_import.py'), 'setup'" in t and "Autostart-PeopleApi" in t and "WORKBENCH_INSTALL_OK=1" in t,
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
        prove_crm(rt, company, people, _src)
        prove_hotel_excel(rt, company, people)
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
