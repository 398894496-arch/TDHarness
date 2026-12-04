"""company-workbench-v1: 工作台, a company's back office in the desk's middle (the ERP tab) and its showcase (a tab of
its own): sales (enquiries and opportunities), orders and their calendar, the store's things, the showcase, and the
modules a company has not got data in yet, each with its real empty state.

Where the data is (server/workbench_erp.py has the ERPNext side): enquiries, opportunities, the store's things and the
showcase in ERPNext; the orders are the company's bookings (server/schedule_api.py, runtime/schedule-data.json), the
same ones the 今天 page shows, so an order moved a step here is moved there (one store, never two). A booking keeps what
an older system knew about it in "ext" (shown here, not on 今天).

Who sees what (TDH's roster, every answer made fresh): an admin sees everything; anyone else the enquiries and
opportunities they follow, receive or added, and the bookings they are on (schedule_api.sees). The store's things and
the showcase are the whole company's; an admin changes them. A contact field (phone) goes only to those who see the
record. Every change is a line in runtime/workbench-audit.jsonl (who, when, what record, which fields; never a phone).

The site's words, menus, preset filters, columns and states: runtime/workbench.json (else an industry branch's
server/industry/workbench.json; neither: the pack is off). This file knows records, fields, people and dates, never a
trade. Keys in the config (the proof's: scripts/fixtures/workbench/):
  title, tab, cases_tab, menus [{id, label, locked?}], sales_tabs, cases_tabs, labels {"opp.venue": "..."},
  opp_states / lead_states {open: [...], won, lost, review, new, converted, all: [...]}, visited (the category word),
  kinds, sources, slots, tags, lost_reasons, lost_results, hotel_coops, opp_columns / lead_columns / order_columns,
  opp_presets / lead_presets [{id, label, warn?, group?, where: [[field, op, value], ...]}], opp_pending / lead_pending,
  item_root, item_colors, case_kinds, case_tags, case_colors [{name, hex}], import {...} (server/workbench_import.py).
  where ops: eq ne in nin empty filled lte gt (numbers), day N (that day, today + N), days [a, b] (today+a..today+b),
  past (before now), older N (empty or N days ago or more), money_gt X (the largest sum in the text, 万/w counted).
  Values: "$me" (the person), "$open" "$lost" "$won" "$review" "$new" "$converted" (the states), "$visited".

POST /company/ext/workbench/<route> with the person's desk token:
  config   {}                                       the words, menus, presets' names; who I am; the people (to assign)
  home     {scope?: mine|all}                       the first page's numbers, today's chips, recent things
  opp_list / lead_list {preset?, who?, state?, visited?, q?, source?, kind?, from?, to?, sort?, desc?, page?, size?}
  opp_get / lead_get {name}                         one, with its 沟通记录 (ERPNext comments)
  opp_save / lead_save {name?, fields}              new or changed (an admin also sets followers / receptionist)
  opp_follow / lead_follow {name, note, next_contact?, visited?}   a 沟通记录: counts up, last contact now
  opp_lose / lead_lose {name, reason, back?}        lost (anyone else: to review first; an admin confirms)
  opp_convert {name}                                an order: a booking made from it (schedule_api create)
  lead_convert {name}                               an opportunity with this enquiry as its party
  order_list {stage?, service?, q?, tag?, page?, size?, sort?, brief?}    the bookings I see, as orders; counts per step (brief: a short line each)
  order_get {id}  order_advance {id, to?, back?, jump?}  order_save {id, ext}   (jump: 改到某一步, 档期's own)
  calendar {month: YYYY-MM, layers?: [orders, opps]}
  item_list {path?, group?, q?, sort?, page?, size?}  item_get {name}  item_save {name?, fields} (admin)
  case_list {kind?, tag?, color?, q?, page?, size?}   case_get {name}  case_save {name?, fields} (admin)
  task_list {}  customer_list {}  stats {days?}
  crm_list {view?: open|won|lost|all, stage?, who?, q?, source?, page?, size?, all?, brief?}   客资和机会合成一张表，一行一台客（brief：助手用的短行）
  team {days?, brief?, who?}                        按人：每个同事在跟的客户和在手的订单（全部，不截断）；员工只有自己（brief：只有数字；who：一个人）
  item_photo {name, file, thumb?, filename?}        物品的照片（管理员；base64，JPG / PNG / WebP / GIF，12 MB 以内）
  hotel_list {q?, area?, coop?, tables?}  hotel_get {name}  hotel_save {name?, fields, halls} (admin)
  hotel_photo {name, hall?, file, thumb?, width?, height?, caption?}  hotel_photo_del {name, idx}  hotel_cover {name, idx}
  hotel_delete {name} (admin)  hotel_template {} (admin: 酒店资料录入表.xlsx as base64)  hotel_import {file, dry?} (admin)
GET /company/ext/workbench/img/<item|case|hotel>/<name>?s=t|f   a thing's, a showcase's or a hotel's picture (people-api.py serves it)
"""
from __future__ import annotations

import base64
import json
import re
import threading
import time
from datetime import date, datetime, timedelta
from pathlib import Path

import schedule_api
import workbench_erp as we
import xlsx_lite

CONFIG_NAME = "workbench.json"
INDUSTRY = Path(__file__).resolve().parent / "industry"
AUDIT_NAME = "workbench-audit.jsonl"
CACHE_S = 15
PAGE_SIZES = (15, 30, 50, 100)
FIELD_MAX = 500
_MU = threading.RLock()
_CACHE: dict = {}

# A record's fields: key -> ERPNext fieldname (the rest are tdh_<key>).
STD = {
    "lead": {"customer": "first_name", "phone": "mobile_no", "source": "utm_source", "status": "status", "added_on": "creation"},
    "opp": {"title": "title", "source": "utm_source", "party": "party_name", "status": "status", "added_on": "creation"},
    "item": {"name": "name", "item_name": "item_name", "group": "item_group", "unit": "stock_uom", "note": "description",
             "image": "image", "added_on": "creation", "disabled": "disabled"},
}
CUSTOM = {"lead": [k for k, *_ in we.FIELDS["Lead"]], "opp": [k for k, *_ in we.FIELDS["Opportunity"]],
          "item": [k for k, *_ in we.FIELDS["Item"]]}
DOCTYPE = {"lead": "Lead", "opp": "Opportunity", "item": "Item"}
PEOPLE_KEYS = ("followers", "receptionist")
CONTACT_KEYS = ("phone", "groom_phone", "bride_phone", "other_contact")
NUM_KEYS = {"contacts", "qty", "price", "use_price", "length", "width", "height", "tables_n"}
CHECK_KEYS = {"consumable", "listed", "pinned"}
DT_KEYS = {"next_contact", "last_contact", "visit_at", "added_at", "converted_at", "lost_at"}
DATE_KEYS = {"event_date"}
# What a person may set on a record (the rest the pack keeps itself).
EDIT = {
    "lead": {"customer", "phone", "kind", "source", "next_contact", "note", "tables", "budget", "source_note", "last_note", "visit", "group_name"},
    "opp": {"title", "tags", "category", "event_date", "slot", "venue", "next_contact", "visit_at", "customer", "phone", "kind",
            "budget", "source", "source_note", "note", "hall", "groom", "groom_phone", "bride", "bride_phone", "planner", "tables",
            "scene", "groom_job", "bride_job", "other_contact", "guests_note", "group_name"},
    "item": {"item_name", "group", "cat2", "qty", "unit", "price", "use_price", "consumable", "listed", "length", "width", "height",
             "size_unit", "spec", "tags", "note", "pinned", "color", "path", "disabled"},
}
ADMIN_EDIT = {"lead": {"followers", "state"}, "opp": {"followers", "receptionist", "state"}, "item": set()}
ORDER_EXT = ("tags", "slot", "hall", "kind", "budget", "source", "source_note", "legacy_status", "service", "owner", "posts",
             "added_by", "added_at", "store", "city", "planner_note", "tables", "last_follow", "next_follow", "talks",
             "converted_at", "lost_at", "lost_reason", "signed_at", "opportunity", "scene", "groom_job", "bride_job", "other_contact",
             "guests_note")
ORDER_EDIT = {"tags", "slot", "hall", "kind", "budget", "source", "source_note", "planner_note", "tables", "next_follow", "scene",
              "groom_job", "bride_job", "other_contact", "guests_note"}
CASE_KEYS = ("title", "kind", "hotel", "price", "price_note", "description", "venue_note", "tags", "colors", "story", "published", "video", "music")
CASE_LIST_KEYS = ("title", "kind", "hotel", "price", "tags", "colors", "published")  # the grid's; the rest is read one case at a time
CASE_DICTS_FILE = "workbench-case-dicts.json"  # the filters' values as the old system had them (written by the import)


class Refused(Exception):
    def __init__(self, text: str, status: int = 400, **extra):
        super().__init__(text)
        self.status = status
        self.extra = extra


# ---------- the site's config ----------

def load_config(runtime: Path) -> dict:
    for f in (Path(runtime) / CONFIG_NAME, INDUSTRY / CONFIG_NAME):
        try:
            raw = json.loads(f.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        if isinstance(raw, dict) and isinstance(raw.get("menus"), list) and raw["menus"]:
            raw.setdefault("labels", {})
            for k in ("opp_states", "lead_states"):
                s = raw.get(k) if isinstance(raw.get(k), dict) else {}
                s.setdefault("open", [])
                s.setdefault("all", list(s["open"]))
                raw[k] = s
            return raw
    return {}


def label(cfg: dict, kind: str, key: str, default: str = "") -> str:
    return str(cfg["labels"].get(kind + "." + key) or default or key)


# ---------- small helpers ----------

def _admin(row: dict) -> bool:
    return str((row or {}).get("role") or "") == "admin"


def _now(ctx: dict) -> datetime:
    return ctx.get("now") or datetime.now()


def _today(ctx: dict) -> date:
    return _now(ctx).date()


def _as_dt(v) -> datetime | None:
    s = str(v or "").strip().replace("/", "-")
    if not s:
        return None
    for fmt, n in (("%Y-%m-%d %H:%M:%S", 19), ("%Y-%m-%d %H:%M", 16), ("%Y-%m-%d", 10)):
        try:
            return datetime.strptime(s[:n], fmt)
        except ValueError:
            continue
    return None


def _as_day(v) -> date | None:
    d = _as_dt(v)
    return d.date() if d else None


def _logins(v) -> list:
    return [x for x in re.split(r"[,，;；\s]+", str(v or "")) if x]


def _names(people: dict, logins) -> str:
    return "/".join(str((people.get(x) or {}).get("name") or x) for x in logins)


def money(text) -> float:
    """The largest sum written in a budget's text, 万 / w / W counted; a bare small number is taken as 万."""
    s = str(text or "")
    best = 0.0
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(万|w|W|千|k|K)?", s):
        n = float(m.group(1))
        unit = m.group(2) or ""
        if unit in ("万", "w", "W") or (not unit and n < 1000 and re.search(r"[万wW]", s)):
            n *= 10000
        elif unit in ("千", "k", "K"):
            n *= 1000
        elif not unit and n < 1000:
            n *= 10000
        best = max(best, n)
    return best


def _audit(ctx: dict, do: str, kind: str, name: str, keys=None) -> None:
    line = {"at": _now(ctx).isoformat(timespec="seconds"), "who": ctx["row"]["login"], "do": do, "kind": kind, "name": name}
    if keys:
        line["fields"] = sorted(keys)
    try:
        with (Path(ctx["runtime"]) / AUDIT_NAME).open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(line, ensure_ascii=False) + "\n")
    except OSError:
        pass


# ---------- records from ERPNext ----------

def _erp(ctx: dict):
    if ctx.get("erp") is None:
        raise Refused("ERPNext 还没接好（工作台的 ERPNext 账号还没建），请找管理员。", 409, code="erp-not-ready")
    return ctx["erp"]


def _fields(kind: str) -> list:
    out = ["name", "modified"] + list(STD[kind].values()) + ["tdh_" + k for k in CUSTOM[kind]]
    return list(dict.fromkeys(f for f in out if f != "name" or True))


def rows(ctx: dict, kind: str) -> list:
    """Every record of a kind as {key: value} (a few seconds' cache; a change here empties it)."""
    erp = _erp(ctx)
    key = (id(erp), kind)
    with _MU:
        hit = _CACHE.get(key)
        if hit and time.time() - hit[0] < CACHE_S:
            return hit[1]
    try:
        raw = erp.all(DOCTYPE[kind], _fields(kind))
    except we.ErpError as exc:
        raise Refused("ERPNext 没有回答（%s）。" % exc.why[:120] if exc.why else "ERPNext 没有回答（%s）。" % exc.status, 502) from None
    out = [_record(kind, r) for r in raw]
    if kind == "lead":
        out = [r for r in out if r.get("list") != "party"]
    with _MU:
        _CACHE[key] = (time.time(), out)
    return out


def _drop_cache(ctx: dict, kind: str) -> None:
    with _MU:
        _CACHE.pop((id(ctx.get("erp")), kind), None)


def _record(kind: str, doc: dict) -> dict:
    r = {"name": doc.get("name"), "modified": doc.get("modified")}
    for k, f in STD[kind].items():
        r[k] = doc.get(f)
    for k in CUSTOM[kind]:
        r[k] = doc.get("tdh_" + k)
    return r


def _to_doc(kind: str, fields: dict) -> dict:
    doc = {}
    for k, v in fields.items():
        if k in STD[kind]:
            if k in ("name", "added_on"):
                continue
            doc[STD[kind][k]] = v
        elif k in CUSTOM[kind]:
            doc["tdh_" + k] = v
    return doc


def _clean(kind: str, raw, allowed: set) -> dict:
    if not isinstance(raw, dict):
        raise Refused("fields 要是一组字段。")
    out = {}
    for k, v in raw.items():
        if k not in allowed:
            continue
        if k in CHECK_KEYS:
            out[k] = 1 if v in (1, True, "1", "true", "是") else 0
        elif k in NUM_KEYS:
            try:
                out[k] = float(v) if v not in (None, "") else 0
            except (TypeError, ValueError):
                raise Refused("「%s」要写数字。" % k) from None
        elif k in DT_KEYS:
            d = _as_dt(v)
            if v not in (None, "") and d is None:
                raise Refused("时间要写成 YYYY-MM-DD HH:MM：%s" % str(v)[:20])
            out[k] = d.strftime("%Y-%m-%d %H:%M:%S") if d else None
        elif k in DATE_KEYS:
            d = _as_day(v)
            if v not in (None, "") and d is None:
                raise Refused("日期要写成 YYYY-MM-DD：%s" % str(v)[:20])
            out[k] = d.isoformat() if d else None
        elif k in PEOPLE_KEYS:
            out[k] = ",".join(_logins(v) if not isinstance(v, list) else [str(x) for x in v if str(x).strip()])
        else:
            out[k] = str(v if v is not None else "").strip()[:FIELD_MAX]
    return out


def _sees(row: dict, r: dict) -> bool:
    if _admin(row):
        return True
    me = row.get("login")
    return me in _logins(r.get("followers")) or me in _logins(r.get("receptionist")) or r.get("added_by") == me


def _view(ctx: dict, kind: str, r: dict) -> dict:
    v = dict(r)
    people = ctx["people"]
    for k in PEOPLE_KEYS:
        if k in v:
            names = _names(people, _logins(v.get(k)))
            extra = str(v.get(k + "_text") or "")
            v[k + "_names"] = "/".join(x for x in (names, extra) if x)
    if kind in ("lead", "opp") and not _sees(ctx["row"], r):
        for k in CONTACT_KEYS:
            v.pop(k, None)
    v["can_edit"] = _sees(ctx["row"], r)
    return v


# ---------- preset filters ----------

def _value(cfg: dict, kind: str, v, me: str):
    states = cfg.get("opp_states" if kind == "opp" else "lead_states") or {}
    if isinstance(v, str) and v.startswith("$"):
        k = v[1:]
        if k == "me":
            return me
        if k == "visited":
            return str(cfg.get("visited") or "")
        return states.get(k, "")
    return v


def matches(cfg: dict, kind: str, r: dict, where, me: str, now: datetime) -> bool:
    today = now.date()
    for cond in where or []:
        if not isinstance(cond, list) or len(cond) < 2:
            continue
        field, op = str(cond[0]), str(cond[1])
        val = _value(cfg, kind, cond[2], me) if len(cond) > 2 else None
        got = r.get(field)
        if field in PEOPLE_KEYS:
            got_list = _logins(got)
        if op == "eq":
            ok = (val in got_list) if field in PEOPLE_KEYS else str(got or "") == str(val or "")
        elif op == "ne":
            ok = (val not in got_list) if field in PEOPLE_KEYS else str(got or "") != str(val or "")
        elif op == "in":
            ok = str(got or "") in [str(x) for x in (val if isinstance(val, list) else [val])]
        elif op == "nin":
            ok = str(got or "") not in [str(x) for x in (val if isinstance(val, list) else [val])]
        elif op in ("empty", "filled"):
            # someone not on the roster (kept as text from an import) is still someone
            has = bool(str(got or "").strip()) or (field in PEOPLE_KEYS and bool(str(r.get(field + "_text") or "").strip()))
            ok = has if op == "filled" else not has
        elif op in ("lte", "gt"):
            try:
                n = float(got or 0)
            except (TypeError, ValueError):
                n = 0
            ok = n <= float(val) if op == "lte" else n > float(val)
        elif op == "day":
            d = _as_day(got)
            ok = d is not None and d == today + timedelta(days=int(val or 0))
        elif op == "days":
            d = _as_day(got)
            a, b = (val or [0, 0])[:2]
            ok = d is not None and today + timedelta(days=int(a)) <= d <= today + timedelta(days=int(b))
        elif op == "past":
            d = _as_dt(got)
            ok = d is not None and d < now
        elif op == "older":
            d = _as_dt(got)
            ok = d is None or d <= now - timedelta(days=int(val or 0))
        elif op == "money_gt":
            ok = money(got) > float(val or 0)
        else:
            ok = True
        if not ok:
            return False
    return True


def _filtered(ctx: dict, kind: str, p: dict) -> tuple:
    """(the records this person sees, after the list's own filters; the presets' counts over what they see)."""
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    me = row.get("login")
    mine = [r for r in rows(ctx, kind) if _sees(row, r)]
    presets = cfg.get(kind + "_presets") or [{"id": "all", "label": "全部"}]
    states = cfg.get(kind + "_states") or {}
    out = mine
    pid = str(p.get("preset") or "all")
    pre = next((x for x in presets if x.get("id") == pid), None)
    if pre is None and pid != "all":
        raise Refused("没有这个筛选：%s" % pid[:30])
    if pre:
        out = [r for r in out if matches(cfg, kind, r, pre.get("where"), me, now)]
    who = str(p.get("who") or "")
    if who == "follow":
        out = [r for r in out if me in _logins(r.get("followers"))]
    elif who == "added":
        out = [r for r in out if r.get("added_by") == me]
    elif who == "recv":
        out = [r for r in out if me in _logins(r.get("receptionist"))]
    st = str(p.get("state") or "")
    if st == "open":
        out = [r for r in out if r.get("state") in states.get("open", [])]
    elif st == "lost":
        out = [r for r in out if r.get("state") in (states.get("lost"), states.get("review"))]
    elif st == "won":
        out = [r for r in out if r.get("state") in (states.get("won"), states.get("converted"))]
    elif st:
        out = [r for r in out if r.get("state") == st]
    vis = str(p.get("visited") or "")
    if vis in ("yes", "no"):
        word = str(cfg.get("visited") or "")
        out = [r for r in out if (r.get("category") == word) == (vis == "yes")]
    for k in ("source", "kind", "tags"):
        if p.get(k):
            out = [r for r in out if str(p[k]) in str(r.get(k) or "")]
    if p.get("follower"):
        out = [r for r in out if str(p["follower"]) in _logins(r.get("followers"))]
    if p.get("venue"):
        out = [r for r in out if str(p["venue"]) in str(r.get("venue") or "")]
    if p.get("receptionist"):
        out = [r for r in out if str(p["receptionist"]) in _logins(r.get("receptionist"))]
    if p.get("added_by"):
        out = [r for r in out if str(r.get("added_by") or "") == str(p["added_by"])]
    if p.get("budget"):
        out = [r for r in out if str(p["budget"]) in str(r.get("budget") or "")]
    date_keys = ("event_date", "added_at", "converted_at", "last_contact", "next_contact", "lost_at", "visit_at")
    date_key = str(p.get("date_by") or "") if str(p.get("date_by") or "") in date_keys else ("event_date" if kind == "opp" else "added_at")
    if p.get("from"):
        out = [r for r in out if (_as_day(r.get(date_key)) or date.min) >= (_as_day(p["from"]) or date.min)]
    if p.get("to"):
        out = [r for r in out if (_as_day(r.get(date_key)) or date.max) <= (_as_day(p["to"]) or date.max)]
    q = str(p.get("q") or "").strip().lower()
    if q:
        keys = ("customer", "phone", "venue", "title", "note", "source_note", "followers_text")
        out = [r for r in out if any(q in str(r.get(k) or "").lower() for k in keys)
               or q in _names(ctx["people"], _logins(r.get("followers"))).lower()]
    counts = [{"id": x.get("id"), "label": x.get("label"), "warn": bool(x.get("warn")), "group": x.get("group") or "", "dot": x.get("dot") or "",
               "count": sum(1 for r in mine if matches(cfg, kind, r, x.get("where"), me, now))} for x in presets]
    pending = [{"label": x.get("label"), "preset": x.get("preset") or "", "count": sum(1 for r in mine if matches(cfg, kind, r, x.get("where"), me, now))}
               for x in cfg.get(kind + "_pending") or []]
    return out, counts, pending, (pre or {}).get("label") or (presets[0].get("label") if presets else "")


def _page(p: dict, items: list, sort_key: str, desc: bool = True) -> tuple:
    key = str(p.get("sort") or sort_key)
    d = bool(p.get("desc", desc))
    items = sorted(items, key=lambda r: (str(r.get(key) or "") == "", str(r.get(key) or "")), reverse=False)
    filled = [r for r in items if str(r.get(key) or "")]
    empty = [r for r in items if not str(r.get(key) or "")]
    filled.sort(key=lambda r: str(r.get(key) or ""), reverse=d)
    items = filled + empty
    size = int(p.get("size") or PAGE_SIZES[0])
    if size not in PAGE_SIZES:
        size = PAGE_SIZES[0]
    page = max(1, int(p.get("page") or 1))
    return items[(page - 1) * size: page * size], page, size


# ---------- routes: config, home ----------

def r_config(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    keep = ("title", "tab", "cases_tab", "menus", "sales_tabs", "cases_tabs", "labels", "opp_states", "lead_states", "visited", "kinds",
            "sources", "slots", "tags", "lost_reasons", "lost_results", "hotel_coops", "opp_columns", "lead_columns", "order_columns", "item_colors", "case_kinds",
            "case_tags", "case_colors", "note_types", "scenes", "budgets")
    out = {k: cfg.get(k) for k in keep if k in cfg}
    out.update(ok=True, me={"login": row.get("login"), "name": row.get("name") or row.get("login"), "admin": _admin(row)},
               erp=ctx.get("erp") is not None, schedule=bool(ctx.get("scfg")),
               presets={k: [{"id": x.get("id"), "label": x.get("label"), "warn": bool(x.get("warn")), "group": x.get("group") or "", "dot": x.get("dot") or ""}
                            for x in cfg.get(k + "_presets") or []] for k in ("opp", "lead")},
               page_sizes=list(PAGE_SIZES))
    if ctx.get("scfg"):
        sc = ctx["scfg"]
        out["stages"] = [{"id": s["id"], "name": s["name"]} for s in sc["stages"]]
        out["roles"] = sc.get("roles") or []
        out["noun"] = sc.get("noun") or ""
    out["people"] = [{"login": k, "name": str(v.get("name") or k), "admin": str(v.get("role") or "") == "admin"} for k, v in sorted(ctx["people"].items())
                     if (v.get("status") or "active") == "active"]
    if ctx.get("erp") is not None:
        try:
            out.update(case_facets(ctx))
        except Refused:
            pass
    return out


def _bookings(ctx: dict) -> list:
    sc = ctx.get("scfg")
    if not sc:
        return []
    with schedule_api._MU:
        data = schedule_api.load(ctx["runtime"])
    return [b for b in data["bookings"] if schedule_api.sees(ctx["row"], b)]


def _exec_state(sc: dict, b: dict, today: date) -> str:
    """执行中 / 已超期 / 即将超期 / 未开始 for an order still going ("" when over)."""
    cur = schedule_api._idx(sc, b.get("stage"))
    if b.get("archived") or cur >= len(sc["stages"]) - 1:
        return ""
    steps = schedule_api.steps_of(sc, b, today)
    now = [s for s in steps if s.get("open")]
    if any(s.get("late") for s in now):
        return "late"
    soon = [s for s in now if s.get("due") and date.fromisoformat(s["due"]) <= today + timedelta(days=3)]
    if soon:
        return "soon"
    if now and all(s.get("remind") and date.fromisoformat(s["remind"]) > today for s in now):
        return "waiting"
    return "doing"


def r_home(ctx, p):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    today = now.date()
    me = row.get("login")
    mine_only = str(p.get("scope") or "") == "mine" or not _admin(row)
    out = {"ok": True, "day": today.isoformat(), "weekday": today.isoweekday()}
    sc = ctx.get("scfg")
    bk = _bookings(ctx)
    if mine_only:
        bk = [b for b in bk if any(m.get("login") == me for m in b.get("team") or [])]
    ex = {"doing": 0, "late": 0, "soon": 0, "waiting": 0}
    if sc:
        for b in bk:
            s = _exec_state(sc, b, today)
            if s:
                ex[s] += 1
    out["exec"] = ex
    md = today.strftime("-%m-%d")
    chips = {"orders_today": sum(1 for b in bk if b.get("date") == today.isoformat() and not b.get("archived")),
             "anniversary": sum(1 for b in bk if str(b.get("date") or "").endswith(md) and str(b.get("date") or "") < today.isoformat()
                                and not b.get("archived"))}
    sales = {"open": None, "overdue": None, "new": None, "review": None}
    period = {}
    if ctx.get("erp") is not None:
        try:
            opps = [r for r in rows(ctx, "opp") if _sees(row, r)]
            if mine_only:
                opps = [r for r in opps if me in _logins(r.get("followers")) or r.get("added_by") == me or me in _logins(r.get("receptionist"))]
            st = cfg.get("opp_states") or {}
            open_ = [r for r in opps if r.get("state") in st.get("open", [])]
            sales = {"open": len(open_), "overdue": sum(1 for r in open_ if (_as_dt(r.get("next_contact")) or now) < now),
                     "new": sum(1 for r in opps if r.get("state") == st.get("new")),
                     "review": sum(1 for r in opps if r.get("state") == st.get("review"))}
            chips["opps_today"] = sum(1 for r in open_ if r.get("event_date") == today.isoformat())
            chips["plans_today"] = sum(1 for r in open_ if (_as_day(r.get("next_contact")) == today))
            days = 30 if str(p.get("days") or "") == "30" else 7
            since = now - timedelta(days=days)
            until = None
            if p.get("from"):
                since = _as_dt(p["from"]) or since
                until = (_as_dt(p.get("to")) or now) + timedelta(days=1)
                days = 0
            within = lambda v: since <= (_as_dt(v) or datetime.min) and (until is None or (_as_dt(v) or datetime.min) < until)
            won = [r for r in opps if r.get("state") == st.get("won") and within(r.get("converted_at"))]
            visited_word = str(cfg.get("visited") or "")
            period = {"days": days, "visits": None, "signed": len(won), "received": sum(
                1 for r in opps if r.get("category") == visited_word and within(r.get("visit_at") or r.get("last_contact"))),
                "amount": None}
            chips["notes_today"] = _comments_today(ctx, today)
            items = sorted(rows(ctx, "item"), key=lambda r: str(r.get("added_on") or ""), reverse=True)
            out["items"] = [{"name": r["name"], "item_name": r.get("item_name"), "group": r.get("group"), "cat2": r.get("cat2"),
                             "has_image": bool(r.get("image") or r.get("thumb"))} for r in items[:int(p.get("items") or 12)]]
        except Refused as exc:
            out["erp_error"] = str(exc)
    out["chips"] = chips
    out["sales"] = sales
    out["period"] = period
    return out


def _comments_today(ctx: dict, today: date) -> int:
    try:
        return _erp(ctx).count("Comment", [["comment_type", "=", "Comment"], ["reference_doctype", "in", ["Lead", "Opportunity"]],
                                           ["creation", ">=", today.isoformat()]])
    except (we.ErpError, Refused):
        return 0


# ---------- routes: opportunities and enquiries ----------

def _list(ctx, p, kind):
    out, counts, pending, title = _filtered(ctx, kind, p)
    page_rows, page, size = _page(p, out, "next_contact" if kind == "opp" else "added_at")
    visited_word = str(ctx["cfg"].get("visited") or "")
    summary = {"budget": {}, "kind": {}, "state": {}, "source": {}, "visited": {}, "tags": {}}
    for r in out:
        for k in ("budget", "kind", "state", "source"):
            v = str(r.get(k) or "")
            summary[k][v] = summary[k].get(v, 0) + 1
        v = "已到店" if visited_word and r.get("category") == visited_word else "未到店"
        summary["visited"][v] = summary["visited"].get(v, 0) + 1
        for t in [x for x in re.split(r"[,，、]", str(r.get("tags") or "")) if x.strip()] or [""]:
            summary["tags"][t.strip()] = summary["tags"].get(t.strip(), 0) + 1
    totals = {"count": len(out), "budget": sum(money(r.get("budget")) for r in out),
              "contacts": sum(int(float(r.get("contacts") or 0)) for r in out)}
    if p.get("all"):
        page_rows, page, size = out[:2000], 1, len(out[:2000]) or 1
    return {"ok": True, "total": len(out), "page": page, "size": size, "rows": [_view(ctx, kind, r) for r in page_rows],
            "presets": counts, "pending": pending, "title": title, "summary": summary, "totals": totals}


def r_opp_list(ctx, p):
    return _list(ctx, p, "opp")


def r_lead_list(ctx, p):
    return _list(ctx, p, "lead")


def _one(ctx, kind, name) -> dict:
    name = str(name or "")
    r = next((x for x in rows(ctx, kind) if x["name"] == name), None)
    if r is None:
        _drop_cache(ctx, kind)
        r = next((x for x in rows(ctx, kind) if x["name"] == name), None)
    if r is None or (kind in ("lead", "opp") and not _sees(ctx["row"], r)):
        raise Refused("没有这一条，或者它没有分给你。", 404)
    return r


def _comments(ctx, kind, name) -> list:
    try:
        got = _erp(ctx).all("Comment", ["name", "content", "creation", "comment_email", "owner"],
                            [["reference_doctype", "=", DOCTYPE[kind]], ["reference_name", "=", name], ["comment_type", "=", "Comment"]],
                            order_by="creation desc")
    except we.ErpError:
        return []
    out = []
    for c in got[:100]:
        text = re.sub(r"<[^>]+>", "", str(c.get("content") or ""))
        m = re.match(r"^\[([a-z0-9._-]{1,64})\]\s*", text)
        who = m.group(1) if m else ""
        body = text[m.end():] if m else text
        t = re.match(r"^【([^】]{1,80})】", body)
        out.append({"at": c.get("creation"), "who": who, "who_name": _names(ctx["people"], [who]) if who else "",
                    "types": t.group(1).split("、") if t else [], "text": body[t.end():] if t else body})
    return out


def r_opp_get(ctx, p):
    r = _one(ctx, "opp", p.get("name"))
    notes = _comments(ctx, "opp", r["name"])
    # company-workbench-crm-v1: an opportunity made from an enquiry keeps the enquiry's 沟通记录 too (a colleague who takes
    # it over reads the whole story (BIGDAY, 2026-12-04: 「以防万一比方说有同事离职 … 我可以知道这台客现在什么样的情况」)
    lead = next((x for x in rows(ctx, "lead") if x.get("opportunity") == r["name"]), None)
    if lead:
        notes = sorted(notes + [dict(n, from_lead=True) for n in _comments(ctx, "lead", lead["name"])], key=lambda n: str(n.get("at") or ""), reverse=True)
    return {"ok": True, "record": _view(ctx, "opp", r), "notes": notes}


def r_lead_get(ctx, p):
    r = _one(ctx, "lead", p.get("name"))
    return {"ok": True, "record": _view(ctx, "lead", r), "notes": _comments(ctx, "lead", r["name"])}


def _company(ctx) -> str:
    if ctx["cfg"].get("company"):
        return str(ctx["cfg"]["company"])
    got = _erp(ctx).all("Company", ["name"])
    if not got:
        raise Refused("ERPNext 里还没有公司。", 409)
    return got[0]["name"]


def _erp_status(cfg, kind, state) -> str:
    st = cfg.get(kind + "_states") or {}
    if kind == "opp":
        return "Converted" if state == st.get("won") else "Lost" if state == st.get("lost") else "Open"
    return {st.get("lost"): "Do Not Contact", st.get("converted"): "Opportunity"}.get(state, "Lead" if state == st.get("new") else "Open")


def _write(ctx, kind, name, changes: dict) -> dict:
    erp = _erp(ctx)
    doc = _to_doc(kind, changes)
    doc["tdh_by"] = ctx["row"]["login"]
    try:
        got = erp.update(DOCTYPE[kind], name, doc) if name else erp.insert(DOCTYPE[kind], doc)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status), 502 if exc.status >= 500 else 400) from None
    _drop_cache(ctx, kind)
    return got


def _replace_people(kind: str, f: dict, r: dict) -> None:
    """An admin who changes who follows (or received) a customer on the page sets the whole list: the older system's names
    kept beside it (followers_text, not on the roster) go, or the customer would still count as theirs in 按人统计."""
    for k in PEOPLE_KEYS:
        if k in f and (k + "_text") in CUSTOM[kind] and str(r.get(k + "_text") or "").strip() \
                and sorted(_logins(f[k])) != sorted(_logins(r.get(k))):
            f[k + "_text"] = ""


def _ensure_source(ctx, v: str) -> None:
    if not v:
        return
    try:
        we.ensure_names(_erp(ctx), "UTM Source", [v])
    except we.ErpError:
        pass


CADENCE = {"after": [2, 3, 7], "stall_days": 14, "stall_window": 60, "remind_hour": 9}


def cadence(cfg: dict) -> dict:
    c = dict(CADENCE)
    if isinstance(cfg.get("cadence"), dict):
        c.update({k: v for k, v in cfg["cadence"].items() if k in CADENCE})
    return c


def next_after(cfg: dict, contacts: int, now: datetime) -> str:
    """The next contact the cadence gives after this many (the user, 2026-12-03: the same day, 48 hours, day 5, then weekly)."""
    after = [int(x) for x in cadence(cfg)["after"]] or [7]
    days = after[min(max(contacts, 1), len(after)) - 1]
    return (now + timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")


def _tell(ctx, kind: str, r: dict, logins, why: str) -> None:
    """A chat line to each person newly on a record (people-api.py sends it from TDH助手): right away, not tomorrow."""
    me = ctx["row"].get("login")
    for x in logins:
        if x == me or x not in ctx["people"]:
            continue
        what = str(ctx["cfg"]["labels"].get(kind) or ("机会" if kind == "opp" else "客资"))
        name = r.get("customer") or r.get("title") or r.get("phone") or r.get("name")
        bits = [str(b) for b in (r.get("event_date"), r.get("venue"), r.get("source")) if b]
        ctx.setdefault("notify", []).append((x, "🔔 %s分给你了：%s%s。%s今天先联系一次，在 TDH「ERP → 销售管理」或右栏「今天」里写沟通记录。"
                                              % (what, name, "（" + " · ".join(bits) + "）" if bits else "", why)))


def r_opp_save(ctx, p):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    me = row["login"]
    allowed = EDIT["opp"] | (ADMIN_EDIT["opp"] if _admin(row) else set())
    f = _clean("opp", p.get("fields") or {}, allowed)
    st = cfg.get("opp_states") or {}
    if f.get("state") and f["state"] not in st.get("all", []):
        raise Refused("没有这个状态：%s" % f["state"])
    for k in PEOPLE_KEYS:
        if k in f and any(x not in ctx["people"] for x in _logins(f[k])):
            raise Refused("花名册里没有这个人：%s" % ",".join(x for x in _logins(f[k]) if x not in ctx["people"]))
    _ensure_source(ctx, f.get("source", ""))
    if p.get("name"):
        r = _one(ctx, "opp", p["name"])
        if not _sees(row, r):
            raise Refused("这一条没有分给你。", 403)
        if "state" in f:
            f["status"] = _erp_status(cfg, "opp", f["state"])
        added = [x for x in _logins(f.get("followers")) if x not in _logins(r.get("followers"))] if "followers" in f else []
        if added:
            if (_as_dt(r.get("next_contact")) or datetime.min) < now and "next_contact" not in f:
                f["next_contact"] = now.strftime("%Y-%m-%d %H:%M:%S")
            if r.get("state") == st.get("new") and "state" not in f:
                f["state"] = (st.get("open") or [""])[0]
                f["status"] = _erp_status(cfg, "opp", f["state"])
        _replace_people("opp", f, r)
        _write(ctx, "opp", r["name"], f)
        _audit(ctx, "update", "opp", r["name"], f.keys())
        _tell(ctx, "opp", dict(r, **f), added, "")
        return r_opp_get(ctx, {"name": r["name"]})
    if not f.get("customer") and (f.get("groom") or f.get("bride")):
        f["customer"] = "&".join(x for x in (f.get("groom"), f.get("bride")) if x)
    if not any(f.get(k) for k in ("customer", "venue", "event_date", "phone", "groom_phone", "bride_phone")):
        raise Refused("至少写上%s、%s或%s。" % (label(cfg, "opp", "customer", "客户"), label(cfg, "opp", "event_date", "日期"), label(cfg, "opp", "venue", "地点")))
    party = _write(ctx, "lead", "", {"customer": f.get("customer") or f.get("venue") or f.get("event_date") or "—", "list": "party",
                                     "phone": f.get("phone") or None, "added_by": me, "added_at": now.strftime("%Y-%m-%d %H:%M:%S")})
    f.setdefault("followers", "" if _admin(row) else me)
    f.setdefault("state", (st.get("open") or [""])[0] if f["followers"] else st.get("new", ""))
    if not f.get("title"):
        f["title"] = (f.get("event_date") or "").replace("-", "/") + (f.get("venue") or f.get("customer") or "")
    f.setdefault("next_contact", now.strftime("%Y-%m-%d %H:%M:%S"))         # 首跟: the same day
    doc = dict(f, party=party["name"], added_by=me, added_at=now.strftime("%Y-%m-%d %H:%M:%S"), contacts=0)
    erp_doc = _to_doc("opp", doc)
    erp_doc.update({"opportunity_from": "Lead", "party_name": party["name"], "company": _company(ctx),
                    "transaction_date": now.date().isoformat(), "status": _erp_status(cfg, "opp", f["state"]),
                    "opportunity_type": "Sales", "tdh_by": me})
    try:
        got = _erp(ctx).insert("Opportunity", erp_doc)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status)) from None
    _drop_cache(ctx, "opp")
    _drop_cache(ctx, "lead")
    _audit(ctx, "create", "opp", got.get("name", ""), f.keys())
    _tell(ctx, "opp", f, _logins(f.get("followers")), "")
    return r_opp_get(ctx, {"name": got["name"]})


def r_lead_save(ctx, p):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    me = row["login"]
    allowed = EDIT["lead"] | (ADMIN_EDIT["lead"] if _admin(row) else set())
    f = _clean("lead", p.get("fields") or {}, allowed)
    st = cfg.get("lead_states") or {}
    if f.get("state") and f["state"] not in st.get("all", []):
        raise Refused("没有这个状态：%s" % f["state"])
    if "followers" in f and any(x not in ctx["people"] for x in _logins(f["followers"])):
        raise Refused("花名册里没有这个人。")
    _ensure_source(ctx, f.get("source", ""))
    if p.get("name"):
        r = _one(ctx, "lead", p["name"])
        if "state" in f:
            f["status"] = _erp_status(cfg, "lead", f["state"])
        added = [x for x in _logins(f.get("followers")) if x not in _logins(r.get("followers"))] if "followers" in f else []
        if added:
            if (_as_dt(r.get("next_contact")) or datetime.min) < now and "next_contact" not in f:
                f["next_contact"] = now.strftime("%Y-%m-%d %H:%M:%S")
            if r.get("state") == st.get("new") and "state" not in f and len(st.get("open") or []) > 1:
                f["state"] = st["open"][1]
                f["status"] = _erp_status(cfg, "lead", f["state"])
        _replace_people("lead", f, r)
        _write(ctx, "lead", r["name"], f)
        _audit(ctx, "update", "lead", r["name"], f.keys())
        _tell(ctx, "lead", dict(r, **f), added, "")
        return r_lead_get(ctx, {"name": r["name"]})
    if not f.get("customer") and not f.get("phone"):
        raise Refused("至少写上%s或%s。" % (label(cfg, "lead", "customer", "姓名"), label(cfg, "lead", "phone", "电话")))
    f.setdefault("customer", f.get("phone"))
    f.setdefault("followers", "" if _admin(row) else me)
    f.setdefault("state", (st.get("open") or ["", ""])[1] if f["followers"] and len(st.get("open") or []) > 1 else st.get("new", ""))
    f.setdefault("next_contact", now.strftime("%Y-%m-%d %H:%M:%S"))         # 首跟: the same day
    f.update(list="lead", added_by=me, added_at=now.strftime("%Y-%m-%d %H:%M:%S"), contacts=0, status=_erp_status(cfg, "lead", f["state"]))
    got = _write(ctx, "lead", "", f)
    _audit(ctx, "create", "lead", got.get("name", ""), f.keys())
    _tell(ctx, "lead", f, _logins(f.get("followers")), "")
    return r_lead_get(ctx, {"name": got["name"]})


def _follow(ctx, p, kind):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    r = _one(ctx, kind, p.get("name"))
    note = str(p.get("note") or "").strip()[:2000]
    if not note:
        raise Refused("写一句这次沟通的内容。")
    types = [str(t).strip()[:12] for t in (p.get("types") if isinstance(p.get("types"), list) else []) if str(t).strip()][:6]
    try:
        _erp(ctx).insert("Comment", {"comment_type": "Comment", "reference_doctype": DOCTYPE[kind], "reference_name": r["name"],
                                     "content": "[%s] %s%s" % (row["login"], "【%s】" % "、".join(types) if types else "", note)})
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status)) from None
    ch = {"contacts": int(float(r.get("contacts") or 0)) + 1, "last_contact": now.strftime("%Y-%m-%d %H:%M:%S"),
          "last_note": note[:200], "last_by": row["login"]}
    if p.get("next_contact"):
        ch.update(_clean(kind, {"next_contact": p["next_contact"]}, {"next_contact"}))
    else:                                               # the cadence: 48 hours after the first, day 5 after the second
        ch["next_contact"] = next_after(cfg, ch["contacts"], now)
    st = cfg.get(kind + "_states") or {}
    if r.get("state") == st.get("new") and len(st.get("open") or []) > 1:
        ch["state"] = st["open"][0] if kind == "opp" else st["open"][1]
    if kind == "opp" and p.get("visited"):
        ch["category"] = str(cfg.get("visited") or "")
    if not _logins(r.get("followers")) and not _admin(row):
        ch["followers"] = row["login"]
    _write(ctx, kind, r["name"], ch)
    _audit(ctx, "follow", kind, r["name"], ch.keys())
    return (r_opp_get if kind == "opp" else r_lead_get)(ctx, {"name": r["name"]})


def r_opp_follow(ctx, p):
    return _follow(ctx, p, "opp")


def r_lead_follow(ctx, p):
    return _follow(ctx, p, "lead")


def _lose(ctx, p, kind):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    r = _one(ctx, kind, p.get("name"))
    st = cfg.get(kind + "_states") or {}
    if p.get("back"):
        if not _admin(row):
            raise Refused("只有管理员能把流失的改回来。", 403)
        ch = {"state": (st.get("open") or [""])[0], "lost_at": None}
    else:
        reason = str(p.get("reason") or "").strip()[:300]
        result = str(p.get("result") or "").strip()[:100]    # company-workbench-crm-v1: where the customer went (签了别家 …)
        if not reason:
            raise Refused("写上流失原因。")
        ch = {"state": st.get("lost") if _admin(row) or not st.get("review") else st.get("review"), "lost_reason": reason,
              "lost_at": now.strftime("%Y-%m-%d %H:%M:%S")}
        if result or not r.get("lost_result"):
            ch["lost_result"] = result
    ch["status"] = _erp_status(cfg, kind, ch["state"])
    _write(ctx, kind, r["name"], ch)
    _audit(ctx, "lose" if not p.get("back") else "unlose", kind, r["name"], ch.keys())
    return (r_opp_get if kind == "opp" else r_lead_get)(ctx, {"name": r["name"]})


def r_opp_lose(ctx, p):
    return _lose(ctx, p, "opp")


def r_lead_lose(ctx, p):
    return _lose(ctx, p, "lead")


def r_opp_convert(ctx, p):
    """生成订单: a booking (the company's 档期) made from the opportunity; the opportunity is then won."""
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    sc = ctx.get("scfg")
    if not sc:
        raise Refused("这个站点没有开档期，订单无处可建。", 409)
    r = _one(ctx, "opp", p.get("name"))
    if r.get("booking"):
        raise Refused("这条已经生成过订单了。", 409, booking=r["booking"])
    if not r.get("event_date"):
        raise Refused("先写上%s再生成订单。" % label(cfg, "opp", "event_date", "日期"))
    names = [x.strip() for x in re.split(r"[&＆、/]", str(r.get("customer") or "")) if x.strip()]
    fields = {}
    for i, k in enumerate(sc["title"]):
        if i < len(names):
            fields[k] = names[i]
    if not fields:
        fields[sc["title"][0]] = r.get("customer") or r.get("title") or r.get("venue") or "—"
    where = str(sc.get("where") or "")
    if where and r.get("venue"):
        fields[where] = r["venue"]
    if r.get("phone") and any(f["key"] == "phone" for f in sc["fields"]):
        fields["phone"] = r["phone"]
    body = {"date": r["event_date"], "fields": fields, "signed": True}
    if _admin(row) and _logins(r.get("followers")):
        body["team"] = [{"login": x, "role": sc["roles"][0]["id"]} for x in _logins(r.get("followers")) if x in ctx["people"]]
    status, res, sctx = schedule_api.handle("create", body, row, ctx["people"], ctx["runtime"], ctx.get("company"), today=_today(ctx))
    if status != 200:
        raise Refused(res.get("error") or "订单没建成。", status)
    bid = res.get("booking", {}).get("id") or res.get("id")
    ctx["folders_changed"] = bool(sctx.get("folders_changed"))
    if bid:
        _order_ext(ctx, bid, {"kind": r.get("kind"), "tags": r.get("tags"), "slot": r.get("slot"), "budget": r.get("budget"),
                              "source": r.get("source"), "source_note": r.get("source_note"), "opportunity": r["name"],
                              "converted_at": now.strftime("%Y-%m-%d %H:%M"), "added_by": row["login"]}, quiet=True)
    _write(ctx, "opp", r["name"], {"state": (cfg.get("opp_states") or {}).get("won"), "status": "Converted", "booking": bid or "",
                                   "converted_at": now.strftime("%Y-%m-%d %H:%M:%S")})
    _audit(ctx, "convert", "opp", r["name"], ["booking"])
    return {"ok": True, "booking": bid, "record": _view(ctx, "opp", _one(ctx, "opp", r["name"]))}


def r_lead_convert(ctx, p):
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    r = _one(ctx, "lead", p.get("name"))
    if r.get("opportunity"):
        raise Refused("这条已经生成过机会了。", 409, opportunity=r["opportunity"])
    st = cfg.get("opp_states") or {}
    followers = r.get("followers") or ("" if _admin(row) else row["login"])
    f = {"customer": r.get("customer"), "phone": r.get("phone"), "source": r.get("source"), "source_note": r.get("source_note"),
         "kind": r.get("kind"), "budget": r.get("budget"), "followers": followers,
         "followers_text": (r.get("followers_text") or "") if followers == (r.get("followers") or "") else "", "state": (st.get("open") or [""])[0] if followers else st.get("new", ""),
         "added_by": row["login"], "added_at": now.strftime("%Y-%m-%d %H:%M:%S"), "contacts": 0, "title": r.get("customer") or "",
         "next_contact": now.strftime("%Y-%m-%d %H:%M:%S")}
    doc = _to_doc("opp", f)
    doc.update({"opportunity_from": "Lead", "party_name": r["name"], "company": _company(ctx), "transaction_date": now.date().isoformat(),
                "status": "Open", "opportunity_type": "Sales", "tdh_by": row["login"]})
    try:
        got = _erp(ctx).insert("Opportunity", doc)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status)) from None
    lst = cfg.get("lead_states") or {}
    _write(ctx, "lead", r["name"], {"opportunity": got["name"], "state": lst.get("converted") or r.get("state")})
    _drop_cache(ctx, "opp")
    _audit(ctx, "convert", "lead", r["name"], ["opportunity"])
    return {"ok": True, "opportunity": got["name"]}


# ---------- routes: one table of customers, and who has how many (company-workbench-crm-v1) ----------
# (BIGDAY, 2026-12-04: 「我的这个待分配的这些人员和那个跟进客户是可以合二为一的」) — whether a customer came from the market's
# 小红书 or a hotel's introduction, one table; a row a customer (an enquiry not yet turned into an opportunity, or the
# opportunity), and the step it is at, like the orders page; 来源说明, 流失结果 and 流失原因, 群名, the last 跟进 and who wrote it.
# 「作为管理层 … 每个小朋友的手里现在在跟进几台客户 … 派单的时候让大家比较平均」: team, a person a row, every customer and
# every order in hand (the assistant reads the same: never only the five most urgent).

CRM_STAGES = (("new", "待分配"), ("todo", "待跟进"), ("doing", "跟进中"), ("visited", "已到店"), ("won", "已签单"))
CRM_OPEN = ("new", "todo", "doing", "visited")


def crm_names(cfg: dict) -> dict:
    own = cfg.get("crm_stages") if isinstance(cfg.get("crm_stages"), dict) else {}
    out = {k: str(own.get(k) or n) for k, n in CRM_STAGES}
    out["lost"] = str(own.get("lost") or (cfg.get("opp_states") or {}).get("lost") or "已流失")
    out["review"] = str(own.get("review") or (cfg.get("opp_states") or {}).get("review") or "流失待审核")
    return out


def crm_stage(cfg: dict, kind: str, r: dict) -> str:
    st = cfg.get(kind + "_states") or {}
    s = str(r.get("state") or "")
    if s and s == st.get("lost"):
        return "lost"
    if s and s == st.get("review"):
        return "review"
    if kind == "opp" and (r.get("booking") or (s and s == st.get("won"))):
        return "won"
    if kind == "opp" and cfg.get("visited") and r.get("category") == cfg.get("visited"):
        return "visited"
    if not _logins(r.get("followers")) and not r.get("followers_text"):
        return "new"
    if int(float(r.get("contacts") or 0)) <= 0:
        return "todo"
    return "doing"


def _crm_row(ctx: dict, kind: str, r: dict, now: datetime, names: dict) -> dict:
    v = _view(ctx, kind, r)
    stage = crm_stage(ctx["cfg"], kind, r)
    nc = _as_dt(r.get("next_contact"))
    last_by = str(r.get("last_by") or "")
    return {
        "kind": kind, "name": r["name"], "customer": str(r.get("customer") or r.get("title") or v.get("phone") or "（没写名字）"),
        "phone": v.get("phone") or "", "source": r.get("source") or "", "source_note": r.get("source_note") or "",
        "followers": _logins(r.get("followers")), "followers_names": v.get("followers_names") or "",
        "followers_text": _text_names(r.get("followers_text")),
        "stage": stage, "stage_name": names.get(stage, stage), "stage_index": next((i for i, (k, _n) in enumerate(CRM_STAGES) if k == stage), -1),
        "event_date": r.get("event_date") or "", "venue": " ".join(x for x in (r.get("venue"), r.get("hall")) if x),
        "group_name": r.get("group_name") or "", "last_note": r.get("last_note") or "",
        "last_by": last_by, "last_by_name": _names(ctx["people"], [last_by]) if last_by else "",
        "last_contact": r.get("last_contact") or "", "next_contact": r.get("next_contact") or "",
        "overdue": bool(nc and nc < now and stage in CRM_OPEN), "contacts": int(float(r.get("contacts") or 0)),
        "added_at": r.get("added_at") or "", "converted_at": r.get("converted_at") or "", "lost_at": r.get("lost_at") or "",
        "lost_result": r.get("lost_result") or "", "lost_reason": r.get("lost_reason") or "", "budget": r.get("budget") or "",
        "kind_word": r.get("kind") or "", "booking": r.get("booking") or "", "can_edit": v["can_edit"],
    }


def _text_names(v) -> list:
    """The names an older system had for whoever followed a customer and that are not on the roster (followers_text)."""
    return list(dict.fromkeys(x for x in re.split(r"[/,，;；、\s]+", str(v or "")) if x))


def off_roster(rows_: list) -> list:
    """Each such name and its customers, the most still going first (按人统计's line of former colleagues lists them)."""
    by: dict = {}
    for c in rows_:
        for n in c["followers_text"]:
            by.setdefault(n, []).append(c)
    return sorted(by.items(), key=lambda x: (-sum(1 for c in x[1] if c["stage"] in CRM_OPEN), x[0]))


def crm_rows(ctx: dict) -> list:
    """Every customer this person sees: the enquiries not yet opportunities, and the opportunities."""
    now, names = _now(ctx), crm_names(ctx["cfg"])
    row = ctx["row"]
    out = [_crm_row(ctx, "lead", r, now, names) for r in rows(ctx, "lead") if not r.get("opportunity") and _sees(row, r)]
    out += [_crm_row(ctx, "opp", r, now, names) for r in rows(ctx, "opp") if _sees(row, r)]
    return out


def r_crm_list(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    names = crm_names(cfg)
    all_rows = crm_rows(ctx)
    base = all_rows
    who = str(p.get("who") or "")
    if who and _admin(row):                 # an admin looks at one person's customers, or at those no one follows
        if who == "none":
            base = [c for c in base if not c["followers"] and not c["followers_text"]]
        elif who == "~":                    # followed by nobody on the roster now, only by names off it (former colleagues)
            base = [c for c in base if not c["followers"] and c["followers_text"]]
        elif who.startswith("~"):           # one such name
            base = [c for c in base if who[1:] in c["followers_text"]]
        else:
            base = [c for c in base if who in c["followers"]]
    if p.get("source"):
        base = [c for c in base if c["source"] == str(p["source"])]
    q = str(p.get("q") or "").strip().lower()
    if q:
        base = [c for c in base if q in " ".join(str(c.get(k) or "") for k in ("customer", "phone", "group_name", "venue", "source_note", "last_note", "followers_names")).lower()]
    counts = {k: sum(1 for c in base if c["stage"] == k) for k in names}
    counts["lost"] += counts.pop("review", 0)
    counts["open"] = sum(counts[k] for k in CRM_OPEN)
    counts["overdue"] = sum(1 for c in base if c["overdue"])
    counts["all"] = len(base)
    view = str(p.get("view") or "open")
    out = base
    if view == "open":
        out = [c for c in out if c["stage"] in CRM_OPEN]
    elif view == "won":
        out = [c for c in out if c["stage"] == "won"]
    elif view == "lost":
        out = [c for c in out if c["stage"] in ("lost", "review")]
    if p.get("stage"):
        out = [c for c in out if c["stage"] == str(p["stage"])]
    if p.get("overdue"):
        out = [c for c in out if c["overdue"]]
    if view == "won":
        out.sort(key=lambda c: str(c["converted_at"] or c["added_at"]), reverse=True)
    elif view == "lost":
        out.sort(key=lambda c: str(c["lost_at"] or c["added_at"]), reverse=True)
    else:                                   # the late ones first, then the next to call, then the newest without a plan
        out.sort(key=lambda c: (0 if c["overdue"] else 1, str(c["next_contact"] or "9999"), "" if c["added_at"] else "~"))
    size = int(p.get("size") or 30)
    size = size if size in PAGE_SIZES else 30
    page = max(1, int(p.get("page") or 1))
    if p.get("all"):
        page, size = 1, max(1, min(len(out), 3000))
    people = []
    if _admin(row):
        for login, v in sorted(ctx["people"].items()):
            if (v.get("status") or "active") != "active":
                continue
            n = sum(1 for c in all_rows if login in c["followers"] and c["stage"] in CRM_OPEN)
            people.append({"login": login, "name": str(v.get("name") or login), "open": n})
        gone = sum(1 for c in all_rows if not c["followers"] and c["followers_text"] and c["stage"] in CRM_OPEN)
        if gone:
            people.append({"login": "~", "name": "不在花名册（前同事）", "open": gone, "off_roster": True})
    page_rows = out[(page - 1) * size: page * size]
    if p.get("brief"):                      # company-ext-chain-v1: a customer a short line (the agent's tool shows 20000 characters)
        keys = ("kind", "name", "customer", "stage_name", "followers_names", "event_date", "venue", "group_name", "next_contact", "overdue",
                "last_contact", "last_by_name", "lost_at", "lost_reason", "lost_result", "booking")
        page_rows = [dict({k: c[k] for k in keys if c.get(k) not in ("", None, False)}, last_note=str(c.get("last_note") or "")[:80]) for c in page_rows]
        return {"ok": True, "total": len(out), "page": page, "size": size, "pages": (len(out) + size - 1) // size, "rows": page_rows, "counts": counts}
    return {"ok": True, "total": len(out), "page": page, "size": size, "rows": page_rows,
            "counts": counts, "stages": [{"id": k, "name": names[k]} for k, _n in CRM_STAGES] + [{"id": "lost", "name": names["lost"]}],
            "people": people, "admin": _admin(row)}


def r_team(ctx, p):
    """Who has what: every person (an admin sees all; anyone else, themselves), every customer they follow that is still
    going and every order (a booking of 档期) they are on and that is not done; the customers no one follows; and the
    orders each one changed in the last `days` days (from the booking log: which, how many changes, when last)."""
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    admin = _admin(row)
    now = _now(ctx)
    month = now.strftime("%Y-%m")
    days = max(1, min(_num(p.get("days"), True) or 7, 366))
    crm = crm_rows(ctx)
    sc = ctx.get("scfg")
    bookings, touched = [], {}
    if sc:
        with schedule_api._MU:
            data = schedule_api.load(ctx["runtime"])
        by_id = {b.get("id"): b for b in data["bookings"]}
        since = (datetime.now() - timedelta(days=days)).isoformat(timespec="seconds")
        for line in schedule_api.history(ctx["runtime"], None, since):
            who, b = str(line.get("who") or ""), by_id.get(line.get("booking"))
            if not who or b is None or (not admin and (who != row["login"] or not schedule_api.sees(row, b))):
                continue
            if (line.get("do") == "create" and b.get("src")) or str(line.get("what") or "").startswith("导入时"):
                continue                    # an import's own lines (the bookings it made from a table or an older system)
            t = touched.setdefault(who, {}).setdefault(b["id"], {"id": b["id"], "title": schedule_api.title_of(sc, b), "date": b.get("date") or "",
                                                                  "changes": 0, "last_at": "", "last_what": ""})
            t["changes"] += 1
            if str(line.get("at") or "") >= t["last_at"]:
                t["last_at"], t["last_what"] = str(line.get("at") or ""), str(line.get("what") or "")[:80]
        last = len(sc["stages"]) - 1
        for b in data["bookings"]:
            if b.get("archived") or schedule_api._idx(sc, b.get("stage")) >= last:
                continue
            if not admin and not schedule_api.sees(row, b):
                continue
            i = schedule_api._idx(sc, b.get("stage"))
            bookings.append({"id": b.get("id"), "title": schedule_api.title_of(sc, b), "date": b.get("date") or "",
                             "stage_name": sc["stages"][i]["name"] if 0 <= i < len(sc["stages"]) else str(b.get("stage") or ""),
                             "where": str((b.get("fields") or {}).get(sc.get("where") or "") or ""),
                             "team": [(m.get("login"), m.get("role")) for m in b.get("team") or [] if isinstance(m, dict)],
                             "owners_text": _text_names((b.get("ext") or {}).get("owner") if isinstance(b.get("ext"), dict) else "")})
        bookings.sort(key=lambda x: (x["date"], x["title"]))
    role_names = {r["id"]: r["name"] for r in (sc or {}).get("roles") or []}
    logins = [k for k, v in sorted(people.items()) if (v.get("status") or "active") == "active"] if admin else [row["login"]]
    out = []

    def line(login: str, name: str, mine: list, orders: list, off: bool) -> dict:
        going = [c for c in mine if c["stage"] in CRM_OPEN]
        going.sort(key=lambda c: (0 if c["overdue"] else 1, str(c["next_contact"] or "9999")))
        return {
            "login": login, "name": name, "off_roster": off,
            "customers_n": len(going), "orders_n": len(orders), "overdue_n": sum(1 for c in going if c["overdue"]),
            "updated": sorted(touched.get(login, {}).values(), key=lambda t: t["last_at"], reverse=True),
            "by_stage": {k: sum(1 for c in going if c["stage"] == k) for k in CRM_OPEN},
            "won_month": sum(1 for c in mine if c["stage"] == "won" and str(c["converted_at"])[:7] == month),
            "lost_month": sum(1 for c in mine if c["stage"] == "lost" and str(c["lost_at"])[:7] == month),
            "customers": [{k: c[k] for k in ("kind", "name", "customer", "stage", "stage_name", "next_contact", "overdue", "event_date", "venue", "group_name", "last_contact")}
                          for c in going],
            "orders": orders,
        }

    def order(b: dict, roles: str) -> dict:
        return dict({k: b[k] for k in ("id", "title", "date", "stage_name", "where")}, roles=roles)
    for login in logins:
        out.append(line(login, str((people.get(login) or {}).get("name") or login), [c for c in crm if login in c["followers"]],
                        [order(b, "/".join(role_names.get(r, r or "") for lg, r in b["team"] if lg == login))
                         for b in bookings if any(lg == login for lg, _r in b["team"])], False))
    # BIGDAY 12-04 (「这些名字有很多是我前同事 … 按公司现在在职人员」): a line a person on the roster; the older system's
    # names off it are one line, the customers no one on the roster follows now (to give to someone), with the names
    if admin:
        gone = [c for c in crm if not c["followers"] and c["followers_text"]]
        if any(c["stage"] in CRM_OPEN for c in gone):
            ln = line("~", "不在花名册（前同事）", gone, [], True)
            ln["names"] = [{"name": n, "open": sum(1 for c in cs if c["stage"] in CRM_OPEN and not c["followers"])}
                           for n, cs in off_roster(gone)]
            ln["names"] = [x for x in ln["names"] if x["open"]]
            out.append(ln)
    out.sort(key=lambda x: (x["off_roster"], -(x["customers_n"] + x["orders_n"]), x["name"]))
    nobody = [{k: c[k] for k in ("kind", "name", "customer", "stage_name", "added_at", "source")} for c in crm if c["stage"] == "new"] if admin else []
    for x in out:
        x["updated_n"] = len(x["updated"])
    # company-ext-chain-v1: the agent's tool shows 20000 characters of an answer; with every customer and order of every
    # person this is far more. brief: the numbers of each person; who: one person, everything.
    who = str(p.get("who") or "").strip()
    if who:
        out = [x for x in out if x["login"] == who or x["name"] == who]
    if p.get("brief"):
        out = [{k: x[k] for k in ("login", "name", "off_roster", "customers_n", "orders_n", "overdue_n", "updated_n", "by_stage", "won_month", "lost_month")} for x in out]
        nobody_n, nobody = len(nobody), nobody[:20]
        return {"ok": True, "admin": admin, "days": days, "brief": True, "people": out, "unassigned": nobody, "unassigned_n": nobody_n,
                "totals": {"customers": sum(1 for c in crm if c["stage"] in CRM_OPEN), "orders": len(bookings),
                           "overdue": sum(1 for c in crm if c["overdue"])}}
    return {"ok": True, "admin": admin, "days": days, "people": out, "unassigned": nobody, "unassigned_n": len(nobody),
            "totals": {"customers": sum(1 for c in crm if c["stage"] in CRM_OPEN), "orders": len(bookings),
                       "overdue": sum(1 for c in crm if c["overdue"])}}


# ---------- routes: orders (the company's bookings) ----------

def _order_view(ctx, b) -> dict:
    sc = ctx["scfg"]
    v = schedule_api.view(sc, b, ctx["row"], ctx["people"], _today(ctx), ctx.get("company") or "")
    ext = b.get("ext") if isinstance(b.get("ext"), dict) else {}
    v["ext"] = {k: ext.get(k) for k in ORDER_EXT if ext.get(k) not in (None, "")}
    v["src"] = b.get("src") or ""
    v["owner_names"] = "/".join(m["name"] for m in v["team"]) or v["ext"].get("owner", "")
    v["exec"] = _exec_state(sc, b, _today(ctx))
    v["created_at"] = b.get("created_at") or ""
    return v


def _scfg(ctx):
    if not ctx.get("scfg"):
        raise Refused("这个站点没有开档期（订单就是档期的场次）。", 404, code="schedule-off")
    return ctx["scfg"]


def r_order_list(ctx, p):
    sc = _scfg(ctx)
    bk = _bookings(ctx)
    views = [_order_view(ctx, b) for b in bk]
    service = str(p.get("service") or "on")
    stages = [{"id": s["id"], "name": s["name"], "count": sum(1 for v in views if v["stage"] == s["id"] and not v["archived"])} for s in sc["stages"]]
    counts = {"on": sum(1 for v in views if not v["archived"]), "lost": sum(1 for v in views if v["archived"]), "review": 0, "all": len(views),
              "exec": {k: sum(1 for v in views if v["exec"] == k) for k in ("doing", "late", "soon", "waiting")}}
    if service == "on":
        views = [v for v in views if not v["archived"]]
    elif service == "lost":
        views = [v for v in views if v["archived"]]
    elif service == "review":
        views = []
    if p.get("stage"):
        views = [v for v in views if v["stage"] == p["stage"]]
    if p.get("exec"):
        views = [v for v in views if v["exec"] == p["exec"]]
    if p.get("tag"):
        views = [v for v in views if str(p["tag"]) in str(v["ext"].get("tags") or "")]
    dkey = (lambda v: str(v["ext"].get("added_at") or v["created_at"] or "")[:10]) if p.get("date_by") == "added" else (lambda v: v["date"] or "")
    if p.get("from"):
        views = [v for v in views if dkey(v) >= str(p["from"])]
    if p.get("to"):
        views = [v for v in views if (dkey(v) or "9999") <= str(p["to"])]
    if p.get("mine"):
        views = [v for v in views if v["mine"]]
    q = str(p.get("q") or "").strip().lower()
    if q:
        views = [v for v in views if q in (v["title"] + " " + v["where"] + " " + str(v["ext"].get("hall") or "") + " " + v["owner_names"]).lower()]
    desc = bool(p.get("desc", True))
    views.sort(key=lambda v: (v["date"] or "", v["title"]), reverse=desc)
    size = int(p.get("size") or 15)
    size = size if size in PAGE_SIZES else 15
    page = max(1, int(p.get("page") or 1))
    if p.get("all"):
        page, size = 1, max(1, min(len(views), 2000))
    page_rows = views[(page - 1) * size: page * size]
    if p.get("brief"):                      # company-ext-chain-v1: an order a short line
        page_rows = [dict({k: v[k] for k in ("id", "date", "title", "where", "stage_name", "owner_names", "exec", "status", "archived", "days_left")},
                          ext={k: v["ext"][k] for k in ("budget", "kind", "slot", "hall", "tables", "source") if v["ext"].get(k)}) for v in page_rows]
    return {"ok": True, "total": len(views), "page": page, "size": size, "pages": (len(views) + size - 1) // size, "rows": page_rows,
            "stages": stages, "counts": counts}


def r_order_get(ctx, p):
    _scfg(ctx)
    status, res, _ = schedule_api.handle("get", {"id": p.get("id")}, ctx["row"], ctx["people"], ctx["runtime"], ctx.get("company"),
                                         today=_today(ctx))
    if status != 200:
        raise Refused(res.get("error") or "没有这一场。", status)
    with schedule_api._MU:
        data = schedule_api.load(ctx["runtime"])
    b = next((x for x in data["bookings"] if x["id"] == res["booking"]["id"]), None)
    v = _order_view(ctx, b)
    v["history"] = res["booking"].get("history") or []
    return {"ok": True, "order": v, "files": res.get("files") or []}


def r_order_advance(ctx, p):
    _scfg(ctx)
    body = {k: p[k] for k in ("id", "to", "from", "back", "jump") if k in p}
    status, res, sctx = schedule_api.handle("advance", body, ctx["row"], ctx["people"], ctx["runtime"], ctx.get("company"), today=_today(ctx))
    ctx["folders_changed"] = bool(sctx.get("folders_changed"))
    if status != 200:
        raise Refused(res.get("error") or "没推进成。", status)
    return r_order_get(ctx, {"id": p.get("id")})


def _order_ext(ctx, bid: str, ext: dict, quiet: bool = False) -> None:
    sc = ctx["scfg"]
    with schedule_api._MU:
        data = schedule_api.load(ctx["runtime"])
        b = next((x for x in data["bookings"] if x["id"] == bid), None)
        if b is None or not schedule_api.sees(ctx["row"], b):
            raise Refused("没有这一场，或者它没有分给你。", 404)
        cur = b.setdefault("ext", {})
        changed = []
        for k, v in ext.items():
            if k in ORDER_EXT and v not in (None,) and str(cur.get(k) or "") != str(v or ""):
                cur[k] = str(v)[:FIELD_MAX] if v != "" else ""
                changed.append(k)
        if not changed:
            return
        b["updated_at"] = datetime.now().isoformat(timespec="seconds")
        b["updated_by"] = ctx["row"]["login"]
        schedule_api.save(ctx["runtime"], data)
        if not quiet:
            schedule_api.audit(ctx["runtime"], ctx["row"]["login"], bid, "update",
                               "改了 " + "、".join(label(ctx["cfg"], "order", k) for k in changed))
    del sc


def r_order_save(ctx, p):
    _scfg(ctx)
    ext = p.get("ext") if isinstance(p.get("ext"), dict) else {}
    _order_ext(ctx, str(p.get("id") or ""), {k: v for k, v in ext.items() if k in ORDER_EDIT})
    if isinstance(p.get("fields"), dict) or p.get("date"):
        body = {"id": p.get("id")}
        if isinstance(p.get("fields"), dict):
            body["fields"] = p["fields"]
        if p.get("date"):
            body["date"] = p["date"]
        status, res, _ = schedule_api.handle("update", body, ctx["row"], ctx["people"], ctx["runtime"], ctx.get("company"), today=_today(ctx))
        if status != 200:
            raise Refused(res.get("error") or "没改成。", status)
    _audit(ctx, "update", "order", str(p.get("id") or ""), list(ext.keys()) + list((p.get("fields") or {}).keys()))
    return r_order_get(ctx, {"id": p.get("id")})


def r_order_create(ctx, p):
    """新增订单: a booking in 档期's store (signed), with the order's own fields kept beside it."""
    sc, row, now = _scfg(ctx), ctx["row"], _now(ctx)
    f = p.get("fields") if isinstance(p.get("fields"), dict) else {}
    day = _as_day(f.get("date"))
    if not day:
        raise Refused("写上%s。" % label(ctx["cfg"], "order", "date", "日期"))
    keys = {x["key"] for x in sc["fields"]}
    fields = {}
    for k in ("bride", "groom"):
        if k in keys and str(f.get(k) or "").strip():
            fields[k] = str(f[k]).strip()[:schedule_api.FIELD_MAX]
    if not any(fields.get(k) for k in sc["title"]) and str(f.get("customer") or "").strip():
        fields[sc["title"][0]] = str(f["customer"]).strip()[:schedule_api.FIELD_MAX]
    where = str(sc.get("where") or "")
    if where and str(f.get("venue") or "").strip():
        fields[where] = str(f["venue"]).strip()[:schedule_api.FIELD_MAX]
    phones = " / ".join(x for x in (" ".join(str(f.get(a) or "").strip() for a in pair).strip()
                                    for pair in (("groom", "groom_phone"), ("bride", "bride_phone"))) if any(ch.isdigit() for ch in x))
    if phones and "phone" in keys:
        fields["phone"] = phones[:schedule_api.FIELD_MAX]
    if str(f.get("tables") or "").strip() and "guests" in keys:
        fields["guests"] = str(f["tables"]).strip()[:schedule_api.FIELD_MAX]
    body = {"date": day.isoformat(), "fields": fields, "signed": True}
    status, res, sctx = schedule_api.handle("create", body, row, ctx["people"], ctx["runtime"], ctx.get("company"), today=_today(ctx))
    if status != 200:
        raise Refused(res.get("error") or "订单没建成。", status)
    bid = res["booking"]["id"]
    ctx["folders_changed"] = bool(sctx.get("folders_changed"))
    ext = {k: f.get(k) for k in ("kind", "slot", "hall", "budget", "source", "source_note", "tables", "scene", "groom_job", "bride_job",
                                 "other_contact", "guests_note") if str(f.get(k) or "").strip()}
    if str(f.get("planner") or "").strip():
        ext["planner_note"] = f["planner"]
    ext.update(added_by=row["login"], added_at=now.strftime("%Y-%m-%d %H:%M"))
    _order_ext(ctx, bid, ext, quiet=True)
    _audit(ctx, "create", "order", bid, list(ext.keys()) + list(fields.keys()))
    return r_order_get(ctx, {"id": bid})


def r_order_stats(ctx, p):
    """订单统计: the bookings this person sees, by step (going ones, late or not), kind, source, person, year."""
    sc = _scfg(ctx)
    today = _today(ctx)
    views = [_order_view(ctx, b) for b in _bookings(ctx)]
    if str(p.get("service") or "on") == "on":
        views = [v for v in views if not v["archived"]]
    elif p.get("service") == "lost":
        views = [v for v in views if v["archived"]]
    if p.get("from"):
        views = [v for v in views if (v["date"] or "") >= str(p["from"])]
    if p.get("to"):
        views = [v for v in views if (v["date"] or "9999") <= str(p["to"])]

    def count(vals):
        out: dict = {}
        for v in vals:
            out[v or "（未填）"] = out.get(v or "（未填）", 0) + 1
        return [{"name": k, "count": n} for k, n in sorted(out.items(), key=lambda x: -x[1])]
    going = [v for v in views if not v["complete"] and not v["archived"]]
    by_stage = [{"name": s["name"], "normal": sum(1 for v in going if v["stage"] == s["id"] and v["exec"] != "late"),
                 "late": sum(1 for v in going if v["stage"] == s["id"] and v["exec"] == "late")} for s in sc["stages"][:-1]]
    people = []
    for v in views:
        people.extend([m["name"] for m in v["team"]] or [""])
    return {"ok": True, "total": len(views), "by_stage": by_stage, "by_kind": count(v["ext"].get("kind") for v in views),
            "by_source": count(v["ext"].get("source") for v in views), "by_person": count(people),
            "by_venue": count(v["where"] for v in views)[:15],
            "by_year": count(str(v["date"] or "")[:4] for v in views), "today": today.isoformat()}


def r_calendar(ctx, p):
    month = str(p.get("month") or _today(ctx).strftime("%Y-%m"))
    if not re.fullmatch(r"\d{4}-\d{2}", month):
        raise Refused("month 要写成 YYYY-MM。")
    layers = p.get("layers") if isinstance(p.get("layers"), list) else ["orders", "opps"]
    days: dict = {}
    if "orders" in layers and ctx.get("scfg"):
        for b in _bookings(ctx):
            if str(b.get("date") or "").startswith(month):
                v = _order_view(ctx, b)
                days.setdefault(v["date"], []).append({"kind": "order", "id": v["id"], "title": v["title"], "where": v["where"],
                                                        "slot": v["ext"].get("slot", ""), "stage": v["stage_name"], "status": v["status"],
                                                        "archived": v["archived"], "complete": v["complete"], "mine": v["mine"]})
    if "anniv" in layers and ctx.get("scfg"):
        md = month[5:]
        for b in _bookings(ctx):
            d = str(b.get("date") or "")
            if d[5:7] == md and d[:4] < month[:4] and not b.get("archived"):
                day = month + d[7:10]
                try:
                    date.fromisoformat(day)
                except ValueError:
                    continue
                days.setdefault(day, []).append({"kind": "anniv", "id": b["id"], "title": schedule_api.title_of(ctx["scfg"], b),
                                                  "where": str((b.get("fields") or {}).get(str(ctx["scfg"].get("where") or "")) or ""),
                                                  "years": int(month[:4]) - int(d[:4]), "since": d})
    if ("plans" in layers or "records" in layers) and ctx.get("erp") is not None:
        st = ctx["cfg"].get("opp_states") or {}
        seen = {}
        for kind in ("opp", "lead"):
            for r in rows(ctx, kind):
                if _sees(ctx["row"], r):
                    seen[r["name"]] = (kind, r)
        if "plans" in layers:
            for name, (kind, r) in seen.items():
                nc = str(r.get("next_contact") or "")
                if nc.startswith(month) and r.get("state") in (st.get("open", []) if kind == "opp" else (ctx["cfg"].get("lead_states") or {}).get("open", [])):
                    days.setdefault(nc[:10], []).append({"kind": "plan", "of": kind, "id": name, "title": r.get("customer") or r.get("title") or "",
                                                         "where": r.get("venue") or "", "slot": nc[11:16], "stage": "客户跟进"})
        if "records" in layers:
            try:
                got = _erp(ctx).all("Comment", ["reference_doctype", "reference_name", "creation"],
                                    [["comment_type", "=", "Comment"], ["reference_doctype", "in", ["Lead", "Opportunity"]],
                                     ["creation", ">=", month + "-01"], ["creation", "<=", month + "-31 23:59:59"]])
            except we.ErpError:
                got = []
            for c in got:
                hit = seen.get(c.get("reference_name"))
                if hit:
                    days.setdefault(str(c.get("creation"))[:10], []).append({"kind": "record", "of": hit[0], "id": c.get("reference_name"),
                                                                              "title": hit[1].get("customer") or hit[1].get("title") or "",
                                                                              "where": hit[1].get("venue") or "", "slot": str(c.get("creation"))[11:16]})
    if "opps" in layers and ctx.get("erp") is not None:
        st = ctx["cfg"].get("opp_states") or {}
        for r in rows(ctx, "opp"):
            if not _sees(ctx["row"], r) or not str(r.get("event_date") or "").startswith(month) or r.get("booking"):
                continue
            if r.get("state") not in st.get("open", []):
                continue
            days.setdefault(r["event_date"], []).append({"kind": "opp", "id": r["name"], "title": r.get("customer") or r.get("title") or "",
                                                         "where": r.get("venue") or "", "slot": r.get("slot") or "", "stage": r.get("state") or ""})
    return {"ok": True, "month": month, "days": days}


# ---------- routes: the store's things, the showcase ----------

def r_item_list(ctx, p):
    items = [r for r in rows(ctx, "item") if not int(r.get("disabled") or 0)]
    tree: dict = {}
    for r in items:
        path = str(r.get("path") or r.get("group") or "")
        parts = [x for x in path.split("/") if x]
        for i in range(1, len(parts) + 1):
            k = "/".join(parts[:i])
            tree[k] = tree.get(k, 0) + 1
    out = items
    if p.get("path"):
        pre = str(p["path"]).strip("/")
        out = [r for r in out if str(r.get("path") or r.get("group") or "") == pre or str(r.get("path") or "").startswith(pre + "/")]
    if p.get("group"):
        out = [r for r in out if r.get("group") == p["group"]]
    if p.get("cat2"):
        out = [r for r in out if str(r.get("cat2") or "") == str(p["cat2"])]
    if p.get("color"):
        out = [r for r in out if str(p["color"]) in (str(r.get("color") or "") + str(r.get("group") or "") + str(r.get("cat2") or ""))]
    q = str(p.get("q") or "").strip().lower()
    if q:
        out = [r for r in out if q in (str(r.get("item_name") or "") + " " + str(r.get("name") or "") + " " + str(r.get("note") or "")
                                        + " " + str(r.get("tags") or "")).lower()]
    sort = str(p.get("sort") or "recent")
    if sort == "name":
        out = sorted(out, key=lambda r: str(r.get("item_name") or ""))
    elif sort == "price":
        out = sorted(out, key=lambda r: -float(r.get("price") or 0))
    elif sort == "qty":
        out = sorted(out, key=lambda r: -float(r.get("qty") or 0))
    else:
        out = sorted(out, key=lambda r: (not int(r.get("pinned") or 0), str(r.get("added_on") or "")), reverse=False)
        out = sorted(out, key=lambda r: str(r.get("added_on") or ""), reverse=True)
        out = sorted(out, key=lambda r: not int(r.get("pinned") or 0))
    size = int(p.get("size") or 30)
    size = size if size in (10, 15, 20, 30, 50, 100) else 30
    page = max(1, int(p.get("page") or 1))
    page_rows = out[(page - 1) * size: page * size]
    return {"ok": True, "total": len(out), "page": page, "size": size, "all": len(items),
            "tree": [{"path": k, "count": v} for k, v in sorted(tree.items())],
            "cat2s": sorted({str(r.get("cat2")) for r in items if r.get("cat2")}),
            "rows": [dict(r, has_image=bool(r.get("image") or r.get("thumb"))) for r in page_rows], "admin": _admin(ctx["row"])}


def r_item_get(ctx, p):
    r = _one(ctx, "item", p.get("name"))
    return {"ok": True, "record": dict(r, has_image=bool(r.get("image") or r.get("thumb"))), "admin": _admin(ctx["row"])}


def r_item_save(ctx, p):
    if not _admin(ctx["row"]):
        raise Refused("只有管理员能改物品。", 403)
    f = _clean("item", p.get("fields") or {}, EDIT["item"])
    if f.get("group"):
        we.ensure_names(_erp(ctx), "Item Group", [f["group"]], {"parent_item_group": str(ctx["cfg"].get("item_root") or "All Item Groups")})
    if f.get("unit"):
        we.ensure_names(_erp(ctx), "UOM", [f["unit"]])
    if p.get("name"):
        r = _one(ctx, "item", p["name"])
        _write(ctx, "item", r["name"], f)
        _audit(ctx, "update", "item", r["name"], f.keys())
        return r_item_get(ctx, {"name": r["name"]})
    if not f.get("item_name"):
        raise Refused("写上物品名称。")
    code = str((p.get("fields") or {}).get("name") or "").strip() or "T" + datetime.now().strftime("%y%m%d%H%M%S")
    doc = _to_doc("item", f)
    doc.update({"item_code": code, "item_group": f.get("group") or str(ctx["cfg"].get("item_root") or "All Item Groups"),
                "stock_uom": f.get("unit") or "Nos", "is_stock_item": 1, "tdh_by": ctx["row"]["login"]})
    try:
        got = _erp(ctx).insert("Item", doc)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status)) from None
    _drop_cache(ctx, "item")
    _audit(ctx, "create", "item", got.get("name", ""), f.keys())
    return r_item_get(ctx, {"name": got["name"]})


# ---------- pictures sent from the page company-workbench-crm-v1 (BIGDAY, 2026-12-04, B8: 「新增物品就直接上传了」) ----------
# The page sends a picture as base64 (made smaller on the person's computer first, with a small copy beside it); it goes
# to ERPNext as the record's file. JPG, PNG, WebP or GIF, 12 MB at most.
PHOTO_MAX = 12 * 1024 * 1024


def _picture(p: dict, key: str) -> bytes | None:
    s = str(p.get(key) or "")
    if not s:
        return None
    if s.startswith("data:"):
        s = s.split(",", 1)[-1]
    try:
        b = base64.b64decode(s, validate=True)
    except (ValueError, TypeError):
        raise Refused("图片没读出来，请重新选一次。") from None
    if len(b) > PHOTO_MAX:
        raise Refused("图片太大（超过 12 MB），请换一张小一点的。")
    if not (b[:3] == b"\xff\xd8\xff" or b[:8] == b"\x89PNG\r\n\x1a\n" or b[8:12] == b"WEBP" or b[:4] == b"GIF8"):
        raise Refused("只收 JPG、PNG、WebP、GIF 图片。")
    return b


def _pic_name(p: dict, data: bytes, fallback: str) -> str:
    ext = ".png" if data[:4] == b"\x89PNG" else ".webp" if data[8:12] == b"WEBP" else ".gif" if data[:4] == b"GIF8" else ".jpg"
    stem = re.sub(r"[\\/:*?\"<>|\x00-\x1f\s]+", "_", Path(str(p.get("filename") or "")).stem).strip("._")[:60] or fallback
    return stem + ext


def r_item_photo(ctx, p):
    if not _admin(ctx["row"]):
        raise Refused("只有管理员能改物品。", 403)
    r = _one(ctx, "item", p.get("name"))
    full = _picture(p, "file")
    if not full:
        raise Refused("选一张照片。")
    small = _picture(p, "thumb")
    erp = _erp(ctx)
    fname = _pic_name(p, full, "item-" + str(r["name"]))
    try:
        url = erp.upload("Item", r["name"], fname, full, "image")
        turl = erp.upload("Item", r["name"], "t-" + Path(fname).stem + ".jpg", small) if small else ""
    except we.ErpError as exc:
        raise Refused("照片没传上去：%s" % (exc.why or exc.status), 502) from None
    _write(ctx, "item", r["name"], {"image": url, "thumb": turl})
    _audit(ctx, "photo", "item", r["name"], ["image"])
    return r_item_get(ctx, {"name": r["name"]})


def case_rows(ctx) -> list:
    erp = _erp(ctx)
    key = (id(erp), "case")
    with _MU:
        hit = _CACHE.get(key)
        if hit and time.time() - hit[0] < CACHE_S:
            return hit[1]
    try:
        got = erp.all(we.CASE_DOCTYPE, ["name", "modified", "creation", "cover", "cover_thumb"] + list(CASE_LIST_KEYS))
    except we.ErpError as exc:
        if exc.status in (403, 404):
            got = []
        else:
            raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    with _MU:
        _CACHE[key] = (time.time(), got)
    return got


def case_facets(ctx, cs=None) -> dict:
    """company-workbench-cases-v3: 案例's filters: the old system's values in its order (runtime/workbench-case-dicts.json,
    from the import; else the site config's case_kinds / case_tags / case_colors), then what the cases carry that those
    do not name, most used first. Nothing is fixed in the code."""
    cfg = ctx["cfg"]
    try:
        d = json.loads((Path(ctx["runtime"]) / CASE_DICTS_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    base = {"kinds": d.get("kinds") or cfg.get("case_kinds") or [], "tags": d.get("tags") or cfg.get("case_tags") or [],
            "colors": d.get("colors") or cfg.get("case_colors") or []}
    cs = case_rows(ctx) if cs is None else cs
    seen = {"kinds": {}, "tags": {}, "colors": {}}
    for c in cs:
        for key, f in (("kinds", "kind"), ("tags", "tags"), ("colors", "colors")):
            for x in re.split(r"[,，、]", str(c.get(f) or "")):
                x = x.strip()
                if x:
                    seen[key][x] = seen[key].get(x, 0) + 1
    hexes = {str(c.get("name")): c.get("hex") for c in cfg.get("item_colors") or [] if isinstance(c, dict)}
    out = {}
    for key in ("kinds", "tags", "colors"):
        names = [x if isinstance(x, str) else str((x or {}).get("name") or "") for x in base[key]]
        hexes.update({str(x.get("name")): x.get("hex") for x in base[key] if isinstance(x, dict) and x.get("hex")})
        extra = [n for n, _ in sorted(seen[key].items(), key=lambda kv: -kv[1]) if n not in names]
        full = [n for n in names if n] + extra
        out["case_" + key] = [{"name": n, "hex": hexes.get(n) or "#c8c8c8", "count": seen[key].get(n, 0)} for n in full] if key == "colors" else full
    return out


def r_case_list(ctx, p):
    cs = case_rows(ctx)
    out = cs
    for k, f in (("kind", "kind"), ("tag", "tags"), ("color", "colors")):
        if p.get(k):
            out = [c for c in out if str(p[k]) in [x.strip() for x in re.split(r"[,，、]", str(c.get(f) or ""))]]
    q = str(p.get("q") or "").strip().lower()
    if q:
        out = [c for c in out if q in (str(c.get("title") or "") + " " + str(c.get("hotel") or "")).lower()]
    if isinstance(p.get("names"), list):                     # 我的收藏 (the names are kept on the person's desk)
        want = {str(x) for x in p["names"][:2000]}
        out = [c for c in out if c.get("name") in want]
    out = sorted(out, key=lambda c: str(c.get("published") or c.get("creation") or ""), reverse=p.get("order") != "old")
    size = int(p.get("size") or 30)
    size = size if size in (15, 20, 30, 50, 100) else 30
    page = max(1, int(p.get("page") or 1))
    rows = [dict(c, has_image=bool(c.get("cover") or c.get("cover_thumb"))) for c in out[(page - 1) * size: page * size]]
    res = {"ok": True, "total": len(out), "all": len(cs), "page": page, "size": size, "admin": _admin(ctx["row"]),
           "facets": case_facets(ctx, cs) if page == 1 else None, "rows": rows}
    if p.get("pics"):
        # company-case-pics-v1: each case's cover as a file on the company drive (cover_file, company-relative; files
        # is the same list for the desk to add the path this computer opens: desk_files, same order).
        for r in rows:
            r["cover_file"] = _pic_rel(ctx, r.get("cover_thumb"), r.get("cover"))
        res["files"] = [r["cover_file"] for r in rows if r["cover_file"]]
    return res


def _pic_rel(ctx, *refs) -> str:
    """company-case-pics-v1: where a case picture is on the company drive, company-relative ("" when it is not a file
    there: ERPNext's own attachment, or gone). The first ref that is a file wins (the small copy before the original)."""
    cfg = load_config(Path(ctx["runtime"])) or {}
    lib = str(cfg.get("case_library") or "_cases")
    for ref in refs:
        if str(ref or "").startswith("lib:") and library_file(ctx["runtime"], ctx.get("company"), ref) is not None:
            return lib + "/" + str(ref)[4:].replace("\\", "/")
    return ""


def r_case_get(ctx, p):
    name = str(p.get("name") or "")
    if not name:
        raise Refused("要 name。")
    try:
        doc = _erp(ctx).get(we.CASE_DOCTYPE, name)
    except we.ErpError as exc:
        raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    if not doc:
        raise Refused("没有这个案例。", 404)
    images = [{"idx": i, "caption": x.get("caption") or "", "width": int(x.get("width") or 0), "height": int(x.get("height") or 0)}
              for i, x in enumerate(doc.get("images") or [])]
    out = {"ok": True, "record": {k: doc.get(k) for k in ("name", "cover", "creation", "modified") + CASE_KEYS}, "images": images,
           "admin": _admin(ctx["row"])}
    if p.get("pics") is not None:
        # company-case-pics-v1 (BIGDAY, the user, 2026-12-05: 「助手回复 长图或者在线链接 或者工件都可以怎么方便怎么来」): the
        # pictures as files on the company drive (the small copies), for the assistant to show in the conversation.
        # files: company-relative, the desk's company_ext adds the path this computer opens (desk_files), same order.
        try:
            want = max(1, min(20, int(p.get("pics") or 8)))
        except (TypeError, ValueError):
            raise Refused("pics 要写张数（1 到 20）。") from None
        files = []
        cover = _pic_rel(ctx, doc.get("cover_thumb"), doc.get("cover"))
        if cover:
            files.append(cover)
        for i, x in enumerate(doc.get("images") or []):
            rel = _pic_rel(ctx, x.get("thumb"), x.get("image"))
            images[i]["file"] = rel
            # the cover is one of the pictures: not twice (its small copy and the picture's are the same file)
            if rel and rel not in files and Path(rel).stem != Path(cover).stem and len(files) < want:
                files.append(rel)
        out["files"] = files[:want]
        out["pictures"] = {"shown": len(out["files"]), "all": len(images)}
    return out


def r_case_save(ctx, p):
    if not _admin(ctx["row"]):
        raise Refused("只有管理员能改案例。", 403)
    raw = p.get("fields") if isinstance(p.get("fields"), dict) else {}
    f = {k: (str(v).strip()[:4000] if v is not None else "") for k, v in raw.items() if k in CASE_KEYS}
    if "price" in f:
        try:
            f["price"] = float(f["price"] or 0)
        except ValueError:
            raise Refused("价格要写数字。") from None
    f["by"] = ctx["row"]["login"]
    erp = _erp(ctx)
    try:
        if p.get("name"):
            got = erp.update(we.CASE_DOCTYPE, str(p["name"]), f)
        else:
            if not f.get("title"):
                raise Refused("写上案例名称。")
            got = erp.insert(we.CASE_DOCTYPE, f)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status)) from None
    with _MU:
        _CACHE.pop((id(erp), "case"), None)
    _audit(ctx, "update" if p.get("name") else "create", "case", got.get("name", ""), f.keys())
    return r_case_get(ctx, {"name": got["name"]})


# ---------- routes: hotels (company-workbench-hotels-v1) ----------
# A hotel of its own (ERPNext: TDH Hotel), not a showcase: what it looks like (photos with no hall), its halls (name, size,
# height, how many tables) and each hall's photos. Everyone reads; an admin adds and changes them on the page
# (BIGDAY, 2026-12-04: 「酒店资源这个我可以直接上传」): the hotel's fields, the halls in a small table, photos per hall.

HOTEL_KEYS = ("title", "area", "address", "coop", "kinds", "contact", "contact_phone", "price_note", "note")
HALL_KEYS = ("hall", "length", "width", "height", "area", "tables_min", "tables_max", "shape", "note")
HALL_NUM = {"length", "width", "height", "area"}
HALL_INT = {"tables_min", "tables_max"}
HOTEL_LIST_KEYS = ("title", "area", "address", "coop", "kinds", "halls_text", "tables_max")


def hotel_rows(ctx) -> list:
    erp = _erp(ctx)
    key = (id(erp), "hotel")
    with _MU:
        hit = _CACHE.get(key)
        if hit and time.time() - hit[0] < CACHE_S:
            return hit[1]
    try:
        got = erp.all(we.HOTEL_DOCTYPE, ["name", "modified", "cover", "cover_thumb"] + list(HOTEL_LIST_KEYS))
    except we.ErpError as exc:
        if exc.status in (403, 404):
            got = []
        else:
            raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    with _MU:
        _CACHE[key] = (time.time(), got)
    return got


def _num(v, whole: bool = False):
    s = str(v if v is not None else "").strip()
    if not s:
        return None
    m = re.search(r"\d+(?:\.\d+)?", s.replace(",", ""))
    if not m:
        raise Refused("「%s」要写数字。" % s[:20])
    return int(float(m.group(0))) if whole else float(m.group(0))


def _halls_text(halls: list) -> str:
    out = []
    for hl in halls:
        t = ""
        if hl.get("tables_max"):
            t = ("%s-%s 桌" % (hl["tables_min"], hl["tables_max"])) if hl.get("tables_min") and hl["tables_min"] != hl["tables_max"] else "%s 桌" % hl["tables_max"]
        out.append(" ".join(x for x in (hl.get("hall") or "", t) if x))
    return " · ".join(x for x in out if x)[:1000]


def r_hotel_list(ctx, p):
    hs = hotel_rows(ctx)
    out = hs
    q = str(p.get("q") or "").strip().lower()
    if q:
        out = [h for h in out if q in " ".join(str(h.get(k) or "") for k in ("title", "area", "address", "halls_text", "kinds")).lower()]
    for k in ("area", "coop"):
        if p.get(k):
            out = [h for h in out if str(h.get(k) or "") == str(p[k])]
    if p.get("tables"):
        need = _num(p["tables"], True) or 0
        out = [h for h in out if int(h.get("tables_max") or 0) >= need]
    out = sorted(out, key=lambda h: (str(h.get("area") or "~"), str(h.get("title") or "")))
    areas = sorted({str(h.get("area")) for h in hs if h.get("area")})
    coops = list(dict.fromkeys(list(ctx["cfg"].get("hotel_coops") or ["合作中", "可合作", "未合作"]) + sorted({str(h.get("coop")) for h in hs if h.get("coop")})))
    return {"ok": True, "total": len(out), "all": len(hs), "admin": _admin(ctx["row"]), "areas": areas, "coops": coops,
            "rows": [dict(h, has_image=bool(h.get("cover") or h.get("cover_thumb"))) for h in out]}


def _hotel_doc(ctx, name) -> dict:
    try:
        doc = _erp(ctx).get(we.HOTEL_DOCTYPE, str(name or ""))
    except we.ErpError as exc:
        raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    if not doc:
        raise Refused("没有这家酒店。", 404)
    return doc


def r_hotel_get(ctx, p):
    doc = _hotel_doc(ctx, p.get("name"))
    halls = [{k: x.get(k) for k in HALL_KEYS} | {"row": x.get("name")} for x in doc.get("halls") or []]
    photos = [{"idx": i, "hall": x.get("hall") or "", "caption": x.get("caption") or "", "width": int(x.get("width") or 0),
               "height": int(x.get("height") or 0), "cover": bool(doc.get("cover") and x.get("image") == doc.get("cover"))}
              for i, x in enumerate(doc.get("photos") or [])]
    title = str(doc.get("title") or "")
    cases = []
    if title:
        try:
            cases = [{"name": c["name"], "title": c.get("title"), "has_image": bool(c.get("cover") or c.get("cover_thumb"))}
                     for c in case_rows(ctx) if title in str(c.get("hotel") or "")][:24]
        except Refused:
            cases = []
    return {"ok": True, "record": {k: doc.get(k) for k in ("name", "cover", "modified", "halls_text", "tables_max") + HOTEL_KEYS},
            "halls": halls, "photos": photos, "cases": cases, "admin": _admin(ctx["row"])}


def _hotel_admin(ctx):
    if not _admin(ctx["row"]):
        raise Refused("只有管理员能改酒店资料。", 403)


def r_hotel_save(ctx, p):
    _hotel_admin(ctx)
    raw = p.get("fields") if isinstance(p.get("fields"), dict) else {}
    f = {k: str(raw.get(k) if raw.get(k) is not None else "").strip()[:2000] for k in HOTEL_KEYS if k in raw}
    halls = []
    for x in (p.get("halls") if isinstance(p.get("halls"), list) else [])[:40]:
        if not isinstance(x, dict) or not str(x.get("hall") or "").strip():
            continue
        hl = {"hall": str(x["hall"]).strip()[:120], "shape": str(x.get("shape") or "").strip()[:120], "note": str(x.get("note") or "").strip()[:1000]}
        for k in HALL_NUM:
            hl[k] = _num(x.get(k))
        for k in HALL_INT:
            hl[k] = _num(x.get(k), True)
        if hl.get("tables_max") is None and hl.get("tables_min") is not None:
            hl["tables_max"] = hl["tables_min"]
        if x.get("row"):
            hl["name"] = str(x["row"])
        halls.append(hl)
    f["halls_text"] = _halls_text(halls)
    f["tables_max"] = max([int(hl.get("tables_max") or 0) for hl in halls] or [0])
    f["by"] = ctx["row"]["login"]
    erp = _erp(ctx)
    try:
        if p.get("name"):
            doc = _hotel_doc(ctx, p["name"])
            renamed = {x.get("name"): x.get("hall") for x in doc.get("halls") or []}
            ch = dict(f, halls=halls)
            # a hall renamed keeps its photos
            moves = {renamed[hl["name"]]: hl["hall"] for hl in halls if hl.get("name") in renamed and renamed[hl["name"]] != hl["hall"]}
            if moves:
                ch["photos"] = [dict(x, hall=moves.get(x.get("hall"), x.get("hall"))) for x in doc.get("photos") or []]
            got = erp.update(we.HOTEL_DOCTYPE, doc["name"], ch)
        else:
            if not f.get("title"):
                raise Refused("写上酒店名称。")
            got = erp.insert(we.HOTEL_DOCTYPE, dict(f, halls=halls))
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status), 502 if exc.status >= 500 else 400) from None
    with _MU:
        _CACHE.pop((id(erp), "hotel"), None)
    _audit(ctx, "update" if p.get("name") else "create", "hotel", got.get("name", ""), list(f.keys()) + ["halls"])
    return r_hotel_get(ctx, {"name": got["name"]})


def r_hotel_photo(ctx, p):
    _hotel_admin(ctx)
    doc = _hotel_doc(ctx, p.get("name"))
    full = _picture(p, "file")
    if not full:
        raise Refused("选一张照片。")
    small = _picture(p, "thumb")
    hall = str(p.get("hall") or "").strip()[:120]
    erp = _erp(ctx)
    fname = _pic_name(p, full, "hotel")
    try:
        url = erp.upload(we.HOTEL_DOCTYPE, doc["name"], fname, full)
        turl = erp.upload(we.HOTEL_DOCTYPE, doc["name"], "t-" + Path(fname).stem + ".jpg", small) if small else ""
    except we.ErpError as exc:
        raise Refused("照片没传上去：%s" % (exc.why or exc.status), 502) from None
    row = {"hall": hall, "image": url, "thumb": turl, "caption": str(p.get("caption") or "").strip()[:120]}
    for k in ("width", "height"):
        try:
            row[k] = max(0, int(float(p.get(k) or 0)))
        except (TypeError, ValueError):
            row[k] = 0
    ch = {"photos": list(doc.get("photos") or []) + [row]}
    if not doc.get("cover") and not hall:              # the first photo of how it looks is its picture in the list
        ch["cover"], ch["cover_thumb"] = url, turl
    try:
        erp.update(we.HOTEL_DOCTYPE, doc["name"], ch)
    except we.ErpError as exc:
        raise Refused("ERPNext 没收下：%s" % (exc.why or exc.status), 502) from None
    with _MU:
        _CACHE.pop((id(erp), "hotel"), None)
    _audit(ctx, "photo", "hotel", doc["name"], ["photos"])
    return r_hotel_get(ctx, {"name": doc["name"]})


def _hotel_photo_at(doc: dict, p: dict) -> int:
    try:
        i = int(p.get("idx"))
    except (TypeError, ValueError):
        i = -1
    if not 0 <= i < len(doc.get("photos") or []):
        raise Refused("没有这张照片。", 404)
    return i


def r_hotel_photo_del(ctx, p):
    _hotel_admin(ctx)
    doc = _hotel_doc(ctx, p.get("name"))
    i = _hotel_photo_at(doc, p)
    photos = list(doc.get("photos") or [])
    gone = photos.pop(i)
    ch = {"photos": photos}
    if gone.get("image") and gone.get("image") == doc.get("cover"):
        nxt = next((x for x in photos if not x.get("hall")), photos[0] if photos else {})
        ch["cover"], ch["cover_thumb"] = nxt.get("image") or "", nxt.get("thumb") or ""
    _erp(ctx).update(we.HOTEL_DOCTYPE, doc["name"], ch)
    with _MU:
        _CACHE.pop((id(ctx["erp"]), "hotel"), None)
    _audit(ctx, "photo-delete", "hotel", doc["name"], ["photos"])
    return r_hotel_get(ctx, {"name": doc["name"]})


def r_hotel_cover(ctx, p):
    _hotel_admin(ctx)
    doc = _hotel_doc(ctx, p.get("name"))
    x = (doc.get("photos") or [])[_hotel_photo_at(doc, p)]
    _erp(ctx).update(we.HOTEL_DOCTYPE, doc["name"], {"cover": x.get("image") or "", "cover_thumb": x.get("thumb") or ""})
    with _MU:
        _CACHE.pop((id(ctx["erp"]), "hotel"), None)
    return r_hotel_get(ctx, {"name": doc["name"]})


def r_hotel_delete(ctx, p):
    _hotel_admin(ctx)
    doc = _hotel_doc(ctx, p.get("name"))
    try:
        _erp(ctx).delete(we.HOTEL_DOCTYPE, doc["name"])
    except we.ErpError as exc:
        raise Refused("ERPNext 没删掉：%s" % (exc.why or exc.status), 502) from None
    with _MU:
        _CACHE.pop((id(ctx["erp"]), "hotel"), None)
    _audit(ctx, "delete", "hotel", doc["name"], ["title"])
    return {"ok": True, "deleted": doc["name"]}


# ---------- hotels in one Excel sheet (company-workbench-hotels-v2) ----------
# 「酒店资源这个我可以直接上传 … 需要一个合适的上传格式」: an admin downloads 酒店资料录入表.xlsx (the hotels there already,
# a sheet 酒店 a row a hotel, a sheet 宴会厅 a row a hall, a sheet 填写说明), fills it in Excel / WPS / Numbers, uploads it:
# first a preview (new, changed, the same; what could not be read), then the import. Hotels by their name, halls by the
# hall's name in that hotel; a cell left empty changes nothing, nothing is deleted. Photos stay on the page.

HOTEL_HEAD = [("title", "酒店名称 *", 22), ("area", "区域", 10), ("address", "地址", 28), ("coop", "合作情况", 10), ("kinds", "场地类型", 20),
              ("contact", "对接人", 10), ("contact_phone", "对接电话", 15), ("price_note", "场地费用", 22), ("note", "说明", 30)]
HALL_HEAD = [("title", "酒店名称 *", 22), ("hall", "厅名 *", 14), ("length", "长（米）", 9), ("width", "宽（米）", 9), ("height", "层高（米）", 10),
             ("area", "面积（㎡）", 10), ("tables_min", "最少桌", 8), ("tables_max", "最多桌", 8), ("shape", "柱子 / 形状", 16), ("note", "说明", 30)]
HEAD_WORDS = {
    "酒店名称": ("hotel", "title"), "酒店名": ("hotel", "title"), "酒店": ("hotel", "title"), "名称": ("hotel", "title"),
    "区域": ("hotel", "area"), "地区": ("hotel", "area"), "地址": ("hotel", "address"), "合作情况": ("hotel", "coop"), "合作": ("hotel", "coop"),
    "场地类型": ("hotel", "kinds"), "类型": ("hotel", "kinds"), "对接人": ("hotel", "contact"), "联系人": ("hotel", "contact"),
    "对接电话": ("hotel", "contact_phone"), "联系电话": ("hotel", "contact_phone"), "电话": ("hotel", "contact_phone"),
    "场地费用": ("hotel", "price_note"), "费用": ("hotel", "price_note"), "价格": ("hotel", "price_note"),
    "厅名": ("hall", "hall"), "宴会厅": ("hall", "hall"), "厅": ("hall", "hall"), "宴会厅名称": ("hall", "hall"),
    "长": ("hall", "length"), "宽": ("hall", "width"), "层高": ("hall", "height"), "高": ("hall", "height"), "面积": ("hall", "area"),
    "最少桌": ("hall", "tables_min"), "最少桌数": ("hall", "tables_min"), "最多桌": ("hall", "tables_max"), "最多桌数": ("hall", "tables_max"),
    "桌数": ("hall", "tables_max"), "能坐几桌": ("hall", "tables_max"), "柱子/形状": ("hall", "shape"), "柱子": ("hall", "shape"), "形状": ("hall", "shape"),
}
NOTE_WORDS = ("说明", "备注")
IMPORT_MAX = 300


def _head_word(cell: str) -> str:
    return re.sub(r"[\s*＊]|[(（][^)）]*[)）]", "", str(cell or "")).replace("／", "/")


def _hotel_sheets(sheets: list) -> tuple:
    """{name: {"fields": {...}, "halls": {hall: {...}}, "rows": [where]}} and the problems, from every sheet that has a
    酒店名称 column (a sheet of hotels, of halls, or both in one)."""
    hotels: dict = {}
    problems: list = []
    for sname, rows in sheets:
        if str(sname).strip() == "填写说明":
            continue
        at, cols = -1, {}
        for i, row in enumerate(rows[:6]):
            words = [_head_word(c) for c in row]
            if any(HEAD_WORDS.get(w) == ("hotel", "title") for w in words):
                at = i
                has_hall = any(HEAD_WORDS.get(w) == ("hall", "hall") for w in words)
                for ci, w in enumerate(words):
                    if w in NOTE_WORDS:
                        cols[ci] = ("hall" if has_hall else "hotel", "note")
                    elif w in HEAD_WORDS:
                        cols[ci] = HEAD_WORDS[w]
                break
        if at < 0:
            continue
        last = ""
        for ri in range(at + 1, len(rows)):
            row = rows[ri]
            vals: dict = {}
            for ci, key in cols.items():
                v = str(row[ci]).strip() if ci < len(row) and row[ci] is not None else ""
                if v:
                    vals[key] = v
            if not vals:
                continue
            where = "「%s」第 %d 行" % (sname, ri + 1)
            title = vals.get(("hotel", "title"), "")
            hall = vals.get(("hall", "hall"), "")
            if not title and hall and last:
                title = last                        # the hotel's name written once over its halls (a merged cell)
            if not title:
                problems.append(where + "：没写酒店名称，这一行没导")
                continue
            last = title
            h = hotels.setdefault(title[:140], {"fields": {}, "halls": {}, "rows": []})
            h["rows"].append(where)
            for (scope, key), v in vals.items():
                if scope == "hotel" and key != "title":
                    h["fields"][key] = v[:2000]
            hall_vals = {k: v for (scope, k), v in vals.items() if scope == "hall" and k != "hall"}
            if hall_vals and not hall:
                problems.append(where + "：写了厅的尺寸或桌数，但没写厅名，这几格没导")
                continue
            if not hall:
                continue
            one = h["halls"].setdefault(hall[:120], {"hall": hall[:120]})
            for k, v in hall_vals.items():
                if k in HALL_NUM or k in HALL_INT:
                    try:
                        one[k] = _num(v, k in HALL_INT)
                    except Refused:
                        label = next(x[1] for x in HALL_HEAD if x[0] == k)
                        problems.append("%s：「%s」写的是「%s」，要写数字，这一格没导" % (where, label, v[:20]))
                else:
                    one[k] = v[:1000]
    return hotels, problems


def _num_eq(a, b) -> bool:
    try:
        return float(a) == float(b)
    except (TypeError, ValueError):
        return str(a or "") == str(b or "")


def _hotel_plan(ctx, hotels: dict) -> list:
    have = {str(r.get("title") or "").strip(): r for r in hotel_rows(ctx)}
    plan = []
    for title, h in hotels.items():
        old = have.get(title.strip())
        doc = _hotel_doc(ctx, old["name"]) if old else {}
        fields = {k: v for k, v in h["fields"].items() if str(doc.get(k) or "").strip() != v}
        halls = [{k: x.get(k) for k in HALL_KEYS} | {"name": x.get("name")} for x in doc.get("halls") or []]
        by = {str(x.get("hall") or "").strip(): x for x in halls}
        new_h = changed_h = 0
        for name, one in h["halls"].items():
            cur = by.get(name.strip())
            if cur is None:
                if one.get("tables_max") is None and one.get("tables_min") is not None:
                    one["tables_max"] = one["tables_min"]
                halls.append(dict(one))
                new_h += 1
                continue
            diff = {k: v for k, v in one.items() if k != "hall" and not _num_eq(cur.get(k), v)}
            if diff:
                cur.update(diff)
                changed_h += 1
        action = "new" if not old else "update" if fields or new_h or changed_h else "same"
        plan.append({"title": title, "name": (old or {}).get("name") or "", "action": action, "fields": fields, "halls": halls,
                     "halls_new": new_h, "halls_changed": changed_h, "rows": h["rows"]})
    return plan


def r_hotel_template(ctx, p):
    _hotel_admin(ctx)
    cfg = ctx["cfg"]
    coops = list(cfg.get("hotel_coops") or ["合作中", "可合作", "未合作"])
    hotels = sorted(hotel_rows(ctx), key=lambda h: (str(h.get("area") or "~"), str(h.get("title") or "")))
    h_rows = [[x[1] for x in HOTEL_HEAD]]
    l_rows = [[x[1] for x in HALL_HEAD]]
    for h in hotels:
        doc = _hotel_doc(ctx, h["name"])
        h_rows.append([doc.get(k) or "" for k, _l, _w in HOTEL_HEAD])
        for x in doc.get("halls") or []:
            l_rows.append([doc.get("title") or ""] + [x.get(k) if x.get(k) not in (None, 0, 0.0) or k == "hall" else "" for k, _l, _w in HALL_HEAD[1:]])
    guide = [["怎么填"], ["一家酒店在「酒店」页填一行：酒店名称一定要写，其他不知道的空着。"],
             ["每个厅在「宴会厅」页填一行：先写它是哪家酒店（和「酒店」页的名称一字不差），再写厅名、尺寸、能坐几桌。"],
             ["同一家酒店的几个厅，酒店名称可以只在第一行写（下面几行空着，或合并单元格），会自动接上。"],
             ["长、宽、层高、面积、桌数只写数字（36、8.5）；只知道一个桌数就写在「最多桌」。"],
             ["这张表里已经有现在系统里的酒店和厅，可以直接改：再上传时按酒店名称和厅名对上，填了的格子会更新，空着的格子不改，不会删掉任何酒店或厅。"],
             ["照片不放在表里：导入后在酒店里按「酒店外观」和每个厅点「传照片」，一次可以选多张。"],
             ["存成 .xlsx（Excel、WPS、Numbers 都行），在「案例 → 酒店 → Excel 导入」上传，先看预览，确认后再导入。"],
             [""], ["例子（只是样子，这一页的内容不会导入）"],
             ["酒店名称", "厅名", "长（米）", "宽（米）", "层高（米）", "面积（㎡）", "最少桌", "最多桌", "柱子 / 形状"],
             ["示例酒店", "一号厅", 36, 24, 9, 864, 30, 45, "无柱"], ["", "二号厅", 20, 14, 5.5, "", 10, 16, "两根柱"]]
    data = xlsx_lite.write([
        {"name": "酒店", "rows": h_rows, "widths": [x[2] for x in HOTEL_HEAD], "lists": {3: coops}},
        {"name": "宴会厅", "rows": l_rows, "widths": [x[2] for x in HALL_HEAD]},
        {"name": "填写说明", "rows": guide, "header": True, "widths": [22, 14, 9, 9, 10, 10, 8, 8, 16], "grey": [11, 12]},
    ])
    return {"ok": True, "filename": "酒店资料录入表.xlsx", "file": base64.b64encode(data).decode(), "hotels": len(hotels)}


def r_hotel_import(ctx, p):
    _hotel_admin(ctx)
    raw = str(p.get("file") or "")
    if raw.startswith("data:"):
        raw = raw.split(",", 1)[-1]
    try:
        data = base64.b64decode(raw, validate=True)
    except (ValueError, TypeError):
        raise Refused("表没读出来，请重新选一次。") from None
    if len(data) > PHOTO_MAX:
        raise Refused("表太大了（超过 12 MB）。")
    try:
        sheets = xlsx_lite.read(data)
    except xlsx_lite.XlsxError as exc:
        raise Refused(str(exc)) from None
    hotels, problems = _hotel_sheets(sheets)
    if not hotels:
        raise Refused("表里没找到酒店：要有一列「酒店名称」（用「下载录入表」下载的表最稳）。")
    if len(hotels) > IMPORT_MAX:
        raise Refused("一次最多导 %d 家酒店，这张表有 %d 家。" % (IMPORT_MAX, len(hotels)))
    plan = _hotel_plan(ctx, hotels)
    view = [{"title": x["title"], "action": x["action"], "fields": sorted(x["fields"]), "halls": len(x["halls"]),
             "halls_new": x["halls_new"], "halls_changed": x["halls_changed"], "where": x["rows"][0]} for x in plan]
    counts = {k: sum(1 for x in plan if x["action"] == k) for k in ("new", "update", "same")}
    counts["halls_new"] = sum(x["halls_new"] for x in plan)
    counts["halls_changed"] = sum(x["halls_changed"] for x in plan)
    if p.get("dry", True):
        return {"ok": True, "dry": True, "hotels": view, "counts": counts, "problems": problems}
    erp = _erp(ctx)
    done, failed = 0, []
    for x in plan:
        if x["action"] == "same":
            continue
        halls = x["halls"][:40]
        ch = dict(x["fields"], halls=halls, halls_text=_halls_text(halls),
                  tables_max=max([int(hl.get("tables_max") or 0) for hl in halls] or [0]), by=ctx["row"]["login"])
        try:
            if x["name"]:
                erp.update(we.HOTEL_DOCTYPE, x["name"], ch)
            else:
                erp.insert(we.HOTEL_DOCTYPE, dict(ch, title=x["title"]))
            done += 1
        except we.ErpError as exc:
            failed.append("%s：%s" % (x["title"], exc.why or exc.status))
    with _MU:
        _CACHE.pop((id(erp), "hotel"), None)
    _audit(ctx, "import", "hotel", "-", ["%d" % done] + [k for k, v in counts.items() if v])
    return {"ok": True, "dry": False, "done": done, "failed": failed, "counts": counts, "problems": problems}


def r_task_list(ctx, p):
    try:
        got = _erp(ctx).all("Task", ["name", "subject", "status", "exp_start_date", "exp_end_date", "priority", "modified"], order_by="modified desc")
    except we.ErpError as exc:
        raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    return {"ok": True, "total": len(got), "rows": got[:200]}


def r_customer_list(ctx, p):
    try:
        got = _erp(ctx).all("Customer", ["name", "customer_name", "customer_group", "creation"], order_by="creation desc")
    except we.ErpError as exc:
        raise Refused("ERPNext 没有回答（%s）。" % exc.status, 502) from None
    return {"ok": True, "total": len(got), "rows": got[:200]}


def r_stats(ctx, p):
    """销售统计: the opportunities this person sees, by source, by follower, by kind, by month added; won and lost."""
    cfg, now = ctx["cfg"], _now(ctx)
    st = cfg.get("opp_states") or {}
    days = int(p.get("days") or 0)
    opps = [r for r in rows(ctx, "opp") if _sees(ctx["row"], r)]
    if days > 0:
        since = now - timedelta(days=days)
        opps = [r for r in opps if (_as_dt(r.get("added_at")) or datetime.min) >= since]
    if p.get("from"):
        a, b = _as_dt(p["from"]) or datetime.min, (_as_dt(p.get("to")) or now) + timedelta(days=1)
        opps = [r for r in opps if a <= (_as_dt(r.get("added_at")) or datetime.min) < b]
    if p.get("follower"):
        opps = [r for r in opps if str(p["follower"]) in _logins(r.get("followers"))]

    def by(key, split=False):
        out: dict = {}
        for r in opps:
            vals = _logins(r.get(key)) if split else [str(r.get(key) or "")]
            if split and not vals:
                vals = [""]
            for v in vals:
                name = _names(ctx["people"], [v]) if split and v else (v or "（未填）")
                d = out.setdefault(name, {"name": name, "total": 0, "won": 0, "lost": 0})
                d["total"] += 1
                d["won"] += r.get("state") == st.get("won")
                d["lost"] += r.get("state") == st.get("lost")
        return sorted(out.values(), key=lambda d: -d["total"])
    months: dict = {}
    for r in opps:
        m = str(r.get("added_at") or "")[:7]
        if m:
            months[m] = months.get(m, 0) + 1
    won_n = sum(1 for r in opps if r.get("state") == st.get("won"))
    visited_word = str(cfg.get("visited") or "")
    kpis = {"new": len(opps), "won": won_n, "amount": None, "rate": round(won_n * 100.0 / len(opps), 1) if opps else None,
            "lost": sum(1 for r in opps if r.get("state") == st.get("lost")), "visited": sum(1 for r in opps if r.get("category") == visited_word),
            "paid": None}
    new_rows = [{"name": r["name"], "date": r.get("event_date"), "venue": r.get("venue"), "customer": r.get("customer"), "kind": r.get("kind"),
                 "source": r.get("source"), "budget": r.get("budget"), "followers": _names(ctx["people"], _logins(r.get("followers"))) or r.get("followers_text"),
                 "added_at": r.get("added_at"), "added_by": _names(ctx["people"], [r["added_by"]]) if r.get("added_by") in ctx["people"] else r.get("added_by")}
                for r in sorted(opps, key=lambda r: str(r.get("added_at") or ""), reverse=True)[:100]]
    return {"ok": True, "kpis": kpis, "new_rows": new_rows, "total": len(opps), "won": won_n,
            "lost": sum(1 for r in opps if r.get("state") == st.get("lost")),
            "open": sum(1 for r in opps if r.get("state") in st.get("open", [])),
            "by_source": by("source"), "by_follower": by("followers", True), "by_kind": by("kind"),
            "by_month": [{"month": k, "count": v} for k, v in sorted(months.items())[-24:]]}


def _open_states(cfg, kind) -> list:
    return list((cfg.get(kind + "_states") or {}).get("open") or [])


def follow_items(ctx, who: str | None, until: datetime) -> list:
    """Open enquiries and opportunities whose next contact is due by `until` (late first), of `who` (None: everyone's)."""
    out = []
    for kind in ("opp", "lead"):
        opens = _open_states(ctx["cfg"], kind)
        for r in rows(ctx, kind):
            if r.get("state") not in opens:
                continue
            if who is not None and who not in _logins(r.get("followers")):
                continue
            nc = _as_dt(r.get("next_contact"))
            if nc is None or nc > until:
                continue
            out.append({"kind": kind, "name": r["name"], "title": r.get("customer") or r.get("title") or r.get("phone") or r["name"],
                        "sub": " · ".join(str(x) for x in (r.get("event_date"), r.get("venue"), r.get("source")) if x),
                        "due": nc.strftime("%Y-%m-%d %H:%M"), "late_days": max(0, (until.date() - nc.date()).days),
                        "contacts": int(float(r.get("contacts") or 0)), "who": _names(ctx["people"], _logins(r.get("followers")))})
    out.sort(key=lambda x: x["due"])
    return out


def r_today(ctx, p):
    """要跟进的客户: my enquiries and opportunities due today or late; an admin also sees the ones nobody has yet and the
    opportunities two weeks old without an order (the cadence's stall_days, within stall_window)."""
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    end = now.replace(hour=23, minute=59, second=59)
    me = row.get("login")
    out = {"ok": True, "items": follow_items(ctx, me, end)[:100]}
    if _admin(row):
        c = cadence(cfg)
        new = []
        for kind in ("opp", "lead"):
            st = cfg.get(kind + "_states") or {}
            new += [{"kind": kind, "name": r["name"], "title": r.get("customer") or r.get("title") or r.get("phone") or r["name"],
                     "sub": " · ".join(str(x) for x in (r.get("added_at"), r.get("source")) if x), "added_at": r.get("added_at")}
                    for r in rows(ctx, kind) if r.get("state") in _open_states(cfg, kind) and not _logins(r.get("followers"))
                    and not str(r.get("followers_text") or "").strip() and r.get("state") == st.get("new")]
        stalled = []
        for r in rows(ctx, "opp"):
            a = _as_dt(r.get("added_at"))
            if r.get("state") in _open_states(cfg, "opp") and a and now - timedelta(days=int(c["stall_window"])) <= a <= now - timedelta(days=int(c["stall_days"])):
                stalled.append({"kind": "opp", "name": r["name"], "title": r.get("customer") or r.get("title") or r["name"],
                                "sub": "%d 天了还没签 · %s" % ((now - a).days, r.get("followers_names") or _names(ctx["people"], _logins(r.get("followers"))) or "没人跟")})
        # nobody on them yet: the recent ones by name, the older ones a number (they belong to 旧数据清理)
        recent = now - timedelta(days=int(c["stall_window"]))
        fresh = [x for x in new if (_as_dt(x.get("added_at")) or datetime.min) >= recent]
        out["new"] = fresh[:50]
        out["new_older"] = len(new) - len(fresh)
        out["stalled"] = stalled[:50]
    return out


def _cleanup_rules(cfg) -> list:
    return [r for r in (cfg.get("cleanup") or []) if isinstance(r, dict) and r.get("id") and r.get("kind") in ("opp", "lead")]


def r_cleanup(ctx, p):
    """清理旧数据 (admins): {dry: true} says how many each of the site's rules would close, with a few names; {rule, dry: false}
    closes them as lost with the rule's reason, keeps their state before in tdh_prev_state and the batch in tdh_batch (undo)."""
    cfg, row, now = ctx["cfg"], ctx["row"], _now(ctx)
    if not _admin(row):
        raise Refused("只有管理员能清理。", 403)
    rules = _cleanup_rules(cfg)
    if p.get("dry", True):
        out = []
        for rule in rules:
            hit = [r for r in rows(ctx, rule["kind"]) if matches(cfg, rule["kind"], r, rule.get("where"), row["login"], now)]
            out.append({"id": rule["id"], "kind": rule["kind"], "label": rule.get("label") or rule["id"], "reason": rule.get("reason") or "",
                        "count": len(hit), "sample": [r.get("customer") or r.get("title") or r.get("phone") or r["name"] for r in hit[:8]]})
        batches = {}
        for kind in ("opp", "lead"):
            for r in rows(ctx, kind):
                if r.get("batch"):
                    b = batches.setdefault(r["batch"], {"batch": r["batch"], "count": 0, "reason": r.get("lost_reason") or ""})
                    b["count"] += 1
        return {"ok": True, "rules": out, "batches": sorted(batches.values(), key=lambda b: b["batch"], reverse=True)}
    rule = next((x for x in rules if x["id"] == p.get("rule")), None)
    if rule is None:
        raise Refused("没有这条清理规则。")
    kind = rule["kind"]
    st = cfg.get(kind + "_states") or {}
    batch = "c-" + now.strftime("%Y%m%d%H%M%S")
    hit = [r for r in rows(ctx, kind) if matches(cfg, kind, r, rule.get("where"), row["login"], now)]
    done = 0
    for r in hit:
        _write(ctx, kind, r["name"], {"state": st.get("lost"), "status": _erp_status(cfg, kind, st.get("lost")), "prev_state": r.get("state") or "",
                                      "batch": batch, "lost_reason": rule.get("reason") or "清理", "lost_at": now.strftime("%Y-%m-%d %H:%M:%S")})
        done += 1
    _audit(ctx, "cleanup", kind, batch, [rule["id"], str(done)])
    return {"ok": True, "batch": batch, "closed": done}


def r_cleanup_undo(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    if not _admin(row):
        raise Refused("只有管理员能撤回。", 403)
    batch = str(p.get("batch") or "")
    if not re.fullmatch(r"c-\d{14}", batch):
        raise Refused("没有这一批。")
    back = 0
    for kind in ("opp", "lead"):
        for r in rows(ctx, kind):
            if r.get("batch") != batch:
                continue
            prev = r.get("prev_state") or (_open_states(cfg, kind) or [""])[0]
            _write(ctx, kind, r["name"], {"state": prev, "status": _erp_status(cfg, kind, prev), "prev_state": "", "batch": "", "lost_reason": "", "lost_at": None})
            back += 1
    _audit(ctx, "cleanup_undo", "-", batch, [str(back)])
    return {"ok": True, "batch": batch, "restored": back}


def reminders(runtime: Path, people: dict, erp, now: datetime | None = None) -> dict:
    """login -> the morning's chat lines (people-api.py adds them to the 档期 ones): their enquiries and opportunities due
    today or late; for an admin, how many nobody has yet."""
    cfg = load_config(runtime)
    if not cfg or erp is None:
        return {}
    now = now or datetime.now()
    ctx = {"row": {"login": "", "role": "admin"}, "people": people, "runtime": Path(runtime), "now": now, "erp": erp, "cfg": cfg, "scfg": {}}
    out = {}
    mine: dict = {}
    for kind in ("opp", "lead"):
        opens = _open_states(cfg, kind)
        try:
            recs = rows(ctx, kind)
        except Refused:
            return {}
        for r in recs:
            nc = _as_dt(r.get("next_contact"))
            if r.get("state") not in opens or nc is None or nc.date() > now.date():
                continue
            for login in _logins(r.get("followers")):
                mine.setdefault(login, []).append((nc, r))
    for login, lst in mine.items():
        if (people.get(login, {}).get("status") or "active") != "active":
            continue
        lst.sort(key=lambda x: x[0])
        lines = ["· %s%s%s" % (r.get("customer") or r.get("title") or r.get("phone") or "", "（%s）" % r["venue"] if r.get("venue") else "",
                               "，已过 %d 天" % (now.date() - nc.date()).days if nc.date() < now.date() else "，今天") for nc, r in lst[:10]]
        out[login] = "📞 今天要跟进的客户（%d）：\n%s%s\n在 TDH「ERP → 销售管理」或右栏「今天」写沟通记录，下一次会按节奏自动排好。" % (
            len(lst), "\n".join(lines), "\n……还有 %d 个" % (len(lst) - 10) if len(lst) > 10 else "")
    return out


ROUTES = {
    "config": r_config, "home": r_home,
    "opp_list": r_opp_list, "opp_get": r_opp_get, "opp_save": r_opp_save, "opp_follow": r_opp_follow, "opp_lose": r_opp_lose,
    "opp_convert": r_opp_convert,
    "lead_list": r_lead_list, "lead_get": r_lead_get, "lead_save": r_lead_save, "lead_follow": r_lead_follow, "lead_lose": r_lead_lose,
    "lead_convert": r_lead_convert,
    "order_list": r_order_list, "order_get": r_order_get, "order_advance": r_order_advance, "order_save": r_order_save,
    "order_create": r_order_create, "order_stats": r_order_stats,
    "calendar": r_calendar,
    "item_list": r_item_list, "item_get": r_item_get, "item_save": r_item_save, "item_photo": r_item_photo,
    "case_list": r_case_list, "case_get": r_case_get, "case_save": r_case_save,
    "crm_list": r_crm_list, "team": r_team,
    "hotel_list": r_hotel_list, "hotel_get": r_hotel_get, "hotel_save": r_hotel_save, "hotel_photo": r_hotel_photo,
    "hotel_photo_del": r_hotel_photo_del, "hotel_cover": r_hotel_cover, "hotel_delete": r_hotel_delete,
    "hotel_template": r_hotel_template, "hotel_import": r_hotel_import,
    "task_list": r_task_list, "customer_list": r_customer_list, "stats": r_stats,
    "today": r_today, "cleanup": r_cleanup, "cleanup_undo": r_cleanup_undo,
}


def _more_routes() -> dict:
    """company-meet-v1: 见客 and 案例分享 (server/meet_api.py), the same door and the same person."""
    import meet_api
    return meet_api.ROUTES


def handle(route: str, payload: dict, row: dict, people: dict, runtime: Path, company: Path | str | None = None,
           erp=None, now: datetime | None = None) -> tuple:
    """(status, body, ctx). erp: the pack's ERPNext (workbench_erp.service_erp), None when not set up. ctx["folders_changed"]:
    a booking was made or its people changed (people-api.py runs secure-folders.ps1)."""
    ctx = {"row": dict(row or {}), "people": people or {}, "runtime": Path(runtime), "now": now, "erp": erp,
           "company": company, "folders_changed": False}
    cfg = load_config(runtime)
    if not cfg:
        return 404, {"ok": False, "error": "这个站点没有开工作台（runtime/workbench.json）。", "code": "workbench-off"}, ctx
    ctx["cfg"] = cfg
    ctx["scfg"] = schedule_api.load_config(runtime)
    fn = ROUTES.get(str(route or "").strip("/")) or _more_routes().get(str(route or "").strip("/"))
    if fn is None:
        return 404, {"ok": False, "error": "没有这个功能：%s" % str(route)[:40]}, ctx
    p = payload if isinstance(payload, dict) else {}
    try:
        return 200, fn(ctx, p), ctx
    except Refused as exc:
        return exc.status, dict({"ok": False, "error": str(exc)}, **exc.extra), ctx
    except we.ErpError as exc:
        return 502, {"ok": False, "error": "ERPNext 没有回答（%s）。" % (exc.why or exc.status)}, ctx
    except (ValueError, TypeError, KeyError) as exc:
        return 400, {"ok": False, "error": "参数不对：%s" % str(exc)[:200]}, ctx


# ---------- pictures ----------

def library_file(runtime: Path, company, ref: str) -> Path | None:
    """company-workbench-cases-v3: a case picture kept as a file ("lib:<path>") in the company drive's case library."""
    rel = str(ref or "")[4:].replace("\\", "/")
    if not rel or rel.startswith("/") or ".." in rel.split("/"):
        return None
    cfg = load_config(Path(runtime)) or {}
    root = (Path(company) if company else Path(runtime).parent / "company") / str(cfg.get("case_library") or "_cases")
    p = (root / rel).resolve()
    try:
        p.relative_to(root.resolve())
    except ValueError:
        return None
    return p if p.is_file() else None


def image(kind: str, name: str, size: str, runtime: Path, row: dict, erp, company=None) -> tuple:
    """(status, content type, bytes) of a thing's picture (item) or a showcase's (case: cover, or images/<n>)."""
    if erp is None:
        return 409, "text/plain", b""
    try:
        if kind == "item":
            doc = erp.get("Item", name)
            url = (doc or {}).get("tdh_thumb") if size == "t" else None
            url = url or (doc or {}).get("image")
        elif kind == "case":
            base, _, idx = name.partition("~")
            doc = erp.get(we.CASE_DOCTYPE, base)
            if idx:
                imgs = (doc or {}).get("images") or []
                i = int(idx) if idx.isdigit() else -1
                one = imgs[i] if 0 <= i < len(imgs) else {}
                url = (one.get("thumb") if size == "t" else None) or one.get("image")
            else:
                url = ((doc or {}).get("cover_thumb") if size == "t" else None) or (doc or {}).get("cover")
        elif kind == "hotel":                            # company-workbench-hotels-v1: its picture, or photos/<n>
            base, _, idx = name.partition("~")
            doc = erp.get(we.HOTEL_DOCTYPE, base)
            if idx:
                ps = (doc or {}).get("photos") or []
                i = int(idx) if idx.isdigit() else -1
                one = ps[i] if 0 <= i < len(ps) else {}
                url = (one.get("thumb") if size == "t" else None) or one.get("image")
            else:
                url = ((doc or {}).get("cover_thumb") if size == "t" else None) or (doc or {}).get("cover")
        else:
            return 404, "text/plain", b""
    except we.ErpError:
        return 502, "text/plain", b""
    if not url:
        return 404, "text/plain", b""
    if str(url).startswith("lib:"):
        p = library_file(runtime, company, url)
        if p is None:
            return 404, "text/plain", b""
        data = p.read_bytes()
        ct = "image/png" if data[:4] == b"\x89PNG" else "image/webp" if data[8:12] == b"WEBP" else "image/gif" if data[:4] == b"GIF8" else "image/jpeg"
        return 200, ct, data
    st, ct, data = erp.file(url)
    if st != 200 or not data:
        return 404 if st in (403, 404) else 502, "text/plain", b""
    if not ct.startswith("image/"):
        ct = "image/png" if data[:4] == b"\x89PNG" else "image/webp" if data[8:12] == b"WEBP" else "image/jpeg"
    return 200, ct, data


def log_line(login: str, route: str, payload: dict, status: int) -> str:
    p = payload if isinstance(payload, dict) else {}
    target = str(p.get("name") or p.get("id") or "-")[:40]
    return "%s %s %s %s %s" % (time.strftime("%Y-%m-%dT%H:%M:%S"), login, route, re.sub(r"\s", "_", target), status)
