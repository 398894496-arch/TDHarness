"""company-schedule-v1: 档期, a company's bookings as cards (one booking, one card), for the desk's 今天 page and the
person's own agent.

What a booking is, its steps and the words on the page are the site's (runtime/schedule.json, below): this file knows
bookings, steps, people and dates only, never a trade. No file, or one without steps: the pack is off.

Who sees a booking (the user, 2026-12-02: 「同事只看得到分给自己的场次，别人的完全看不到」「管理员看全部」): the admins see every
booking and, apart, the ones nobody is on yet (待分配: new ones and new enquiries); everyone else only the bookings they
are on. A booking's contact fields ("contact": true) go to the people on it and the admins only. The agent asks with the
person's own token (company_ext pack "schedule"), so it reads and changes what that person may, nothing more. Every
answer is made from the store as it is at that moment: a person taken off a booking stops seeing it with their next
call, and every change counts up "rev", which the desks ask after every few seconds, so a step one person moves is on
the others' pages at once.

Each booking has a folder of its own on the company share, <company>/<folder_root>/<YYYY-MM-DD title>, with a subfolder
for each step that names one. Who opens it is written by secure-folders.ps1 from runtime/schedule-folders.json, which
only this file writes (in runtime, so nobody on the share can add themselves): the people on the booking with their own
share accounts, and the admins. A change of people runs secure-folders.ps1 and waits for it (people-api.py).

Every change is a line in runtime/schedule-audit.jsonl: who, when, which booking, what (a contact field's value is not
written, only that it changed). A booking's own lines come with it to the people who see it.

runtime/schedule.json (the server's own), else server/industry/schedule.json (an industry branch's); every key (the
proof's: scripts/fixtures/schedule/):
  {"noun": "场次",                       the word on the page (最近的<noun>)
   "tab": "档期",                         the name of the desk's 今天 tab while this is on (none: 今天), 6 characters at most
   "fill_name": "补名字",                 the link on a booking with no name yet (none: 补名字), 10 characters at most
   "title": ["a", "b"], "join": "&",     the fields that make a booking's name
   "where": "place",                     the field shown beside the date
   "fields": [{"key": "a", "label": "甲方"}, {"key": "tel", "label": "电话", "contact": true}, ...],
   "stages": [{"id": "ask", "name": "咨询"},
              {"id": "sign", "name": "签单", "signs": true},            done: the booking is signed
              {"id": "plan", "name": "排期", "due": {"from": "sign", "remind": 3, "days": 7}},
                                                                        shows up 3 days after sign was done, late after 7
              {"id": "draft", "name": "出稿", "folder": "出稿",           a subfolder in the booking's folder
               "due": {"from": "plan", "remind": 7, "days": 30, "workdays": true, "before_next": true}},
                                                                        working days (Mon-Fri) after plan was done, and
                                                                        never later than the next step that has a due
              {"id": "quote", "name": "报价", "due": {"from": "date", "days": -60, "rush": true},
               "checks": [{"id": "paid", "name": "已收款"}]},              rush: once late it is 加急, not "N days late";
                                                                        checks: things to tick on the booking
              {"id": "make", "name": "制作", "due": {"from": "date", "remind": -45, "days": -10}},
              {"id": "done", "name": "完成"}],                          the last step: the booking is over
     due "from": "date" (the booking's day), "start" (the day the booking came to this step: the step before it was
     done, or made), or a step's id (the day it was done). No "remind": it shows up ahead_days before "days". "every":
     once past "days", not late but shown again every so many days ("every_label"), until the step is done. The steps
     up to the signing one are due only while the booking is at them; the later ones once it is signed.
   "assist": {"draft": "请按 xx 技能为这一场出稿：……"},               a step's 「让助手做」 (the words the session starts with)
   "roles": [{"id": "lead", "name": "主负责"}, ...],
   "near_days": 7, "warn_before": "make",                           near and not yet at this step: yellow
   "ahead_days": 7,                                                 今天要做的 lists what is due this far ahead
   "folder_root": "_schedule", "remind_hour": 9,                     each person's due steps in the chat, from 9:00
   "import": {"columns": {"日期": "date", "甲方": "a", "状态": "status"}, "tentative": ["暂定"]}}
  runtime/schedule-settings.json (written by settings, admins): {"due": {step id: {from, days, remind, workdays, every}
  or null (no due)}} over the steps' own; the numbers an admin changes on the page.

POST /company/ext/schedule/<route> with the person's desk token:
  config   {}                                   steps, fields, roles, the words; who I am; the people (admins)
  list     {rev?}                               the bookings I see (+ unassigned for admins); {same: true} if rev is current
           {brief: true, from?, to?, all?}      the agent's: the bookings under way, a short line each (company-ext-chain-v1)
  get      {id}                                 one booking with its history
           {id, parts: [prep|day_plan|history], section?}   the agent's: only the large parts named (section: one of the day's plan)
  find     {q, date?, brief?}                   bookings whose name has q (the agent: "把甲乙推进到出稿")
  today    {}                                   my due steps (overdue and today first)
  create   {date, fields, status?, signed?, stage?, at?, team?, text?} team: admins only (anyone else is put on it as
                                                lead); text: a first special note
  update   {id, date?, status?, fields?}
  advance  {id, to?, from?, at?, back?, jump?}  to: a step (default the next); from: only if still at that step;
                                                jump (改到某一步): to either way; forward, the steps passed are done with
                                                their days not known (done[step] = null); back, as back: true
  assign   {id, team: [{login, role}]}          admins only
  archive  {id, archived?, reason?}             admins; before signing, the people on it too (the customer said no)
  check    {id, check, on?}                     tick (or untick) one of a step's checks
  settings {due?}                               admins: the steps' dues as they are; with due, change them
  note     {id, text} | {id, note, text} | {id, note, delete: true}   special notes (who wrote, who changed)
  prep     {id, item, on?}                      tick an item of the preparation table (plans.prep, counted back)
  dayplan  {id, contacts?, sections?, reset?}   the day's plan on this booking (plans.day; reset: the template)
           {id, rows?: [{section, group, row, item?, set? | delete?}], add?: [{section, group, after?, row}]}   rows changed where they are
  sheet    {q?, from?, to?}                     the meeting sheet: a row per booking under way that I see (sheet.columns)
  plan     {days?, who?, brief?}                admins: each person's bookings in hand and steps due (who: one person; brief: the numbers)
  audit    {days?}                              admins only: every change of the last days
  import   {csv, dry?, year?, status?}          admins only: a table exported as CSV (a header row the config maps;
                                                a column named as a role lists the people in it, by login or name)
  daily    {day?}                               the morning report's lines (the server's own service token, loopback)
Booking ids are b-<8 hex>; where an id is asked for, a name (q) does too when it is the only match.
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import secrets
import threading
import time
from datetime import date, datetime, timedelta
from pathlib import Path

CONFIG_NAME = "schedule.json"
INDUSTRY = Path(__file__).resolve().parent / "industry"
STORE_NAME = "schedule-data.json"
AUDIT_NAME = "schedule-audit.jsonl"
FOLDERS_NAME = "schedule-folders.json"
SETTINGS_NAME = "schedule-settings.json"
DUE_KEYS = ("from", "days", "remind", "workdays", "every")
ID_RE = re.compile(r"^b-[0-9a-f]{8}$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
STEP_RE = re.compile(r"^[a-z][a-z0-9_-]{0,23}$")
ROOT_RE = re.compile(r"^_[A-Za-z0-9._-]{1,40}$")
FIELD_MAX = 200
TEAM_MAX = 8
IMPORT_MAX = 2000
HISTORY_MAX = 60
_MU = threading.RLock()


class Refused(Exception):
    def __init__(self, text: str, status: int = 400, **extra):
        super().__init__(text)
        self.status = status
        self.extra = extra


# ---------- the site's config ----------

def load_config(runtime: Path) -> dict:
    """The server's runtime/schedule.json, else this industry's server/industry/schedule.json (an industry/* branch
    ships it, as with chat-assist-market.json); checked. {} when there is neither (the pack is off)."""
    raw = None
    for f in (Path(runtime) / CONFIG_NAME, INDUSTRY / CONFIG_NAME):
        try:
            raw = json.loads(f.read_text(encoding="utf-8-sig"))
            break
        except (OSError, ValueError):
            continue
    if not isinstance(raw, dict):
        return {}
    stages = []
    for s in raw.get("stages") or []:
        if isinstance(s, dict) and STEP_RE.match(str(s.get("id") or "")) and str(s.get("name") or "").strip():
            stages.append(dict(s, id=str(s["id"]), name=str(s["name"]).strip()))
    if len(stages) < 2 or len({s["id"] for s in stages}) != len(stages):
        return {}
    over = _read_json(Path(runtime) / SETTINGS_NAME, {}).get("due")
    for s in stages:                                    # the numbers an admin set on the page (settings)
        if not isinstance(over, dict) or s["id"] not in over:
            continue
        base = s.get("due") if isinstance(s.get("due"), dict) else None
        s["due_default"] = base
        o = over[s["id"]]
        if not isinstance(o, dict):
            s["due"] = None
            continue
        d = dict(base or {})
        for k in DUE_KEYS:
            if k in o:
                if o[k] is None:
                    d.pop(k, None)
                else:
                    d[k] = o[k]
        s["due"] = d
    fields = [dict(f, key=str(f["key"]), label=str(f.get("label") or f["key"])) for f in raw.get("fields") or []
              if isinstance(f, dict) and re.match(r"^[a-z][a-z0-9_]{0,23}$", str(f.get("key") or ""))]
    roles = [dict(r, id=str(r["id"]), name=str(r.get("name") or r["id"])) for r in raw.get("roles") or []
             if isinstance(r, dict) and STEP_RE.match(str(r.get("id") or ""))] or [{"id": "lead", "name": "负责"}]
    root = str(raw.get("folder_root") or "_schedule")
    cfg = dict(raw)
    cfg.update({
        "noun": str(raw.get("noun") or "场次"),
        "tab": "".join(ch for ch in str(raw.get("tab") or "") if ch.isprintable()).strip()[:6],
        "fill_name": "".join(ch for ch in str(raw.get("fill_name") or "") if ch.isprintable()).strip()[:10],
        "stages": stages, "fields": fields, "roles": roles,
        "title": [k for k in (raw.get("title") or []) if any(f["key"] == k for f in fields)] or [f["key"] for f in fields[:1]],
        "join": str(raw.get("join") if raw.get("join") is not None else " "),
        "near_days": int(raw.get("near_days") or 7),
        "ahead_days": int(raw.get("ahead_days") or 7),
        "folder_root": root if ROOT_RE.match(root) else "_schedule",
        "assist": raw.get("assist") if isinstance(raw.get("assist"), dict) else {},
        "sheet": _clean_sheet(raw.get("sheet"), fields, roles),
        "plans": raw.get("plans") if isinstance(raw.get("plans"), dict) else {},
    })
    return cfg


SHEET_FROM_RE = re.compile(r"^(date|stage|state|status|notes|field:[a-z][a-z0-9_]{0,23}|role:[A-Za-z0-9_-]{1,24})$")


def _clean_sheet(raw, fields: list, roles: list) -> dict:
    """company-schedule-v2: the meeting sheet (总表), a row per booking; each column says where it comes from: date,
    stage, state (the step and the progress note), status, notes (the special notes), field:<key>, role:<id>. No
    columns: the date, the fields that are not contact ones, the step and every role."""
    raw = raw if isinstance(raw, dict) else {}
    cols = []
    for c in raw.get("columns") or []:
        if isinstance(c, dict) and SHEET_FROM_RE.match(str(c.get("from") or "")) and str(c.get("label") or "").strip():
            w = c.get("width")
            cols.append({"label": str(c["label"]).strip()[:16], "from": str(c["from"]), "tone": re.sub(r"[^a-z]", "", str(c.get("tone") or ""))[:8],
                         "width": int(w) if isinstance(w, int) and 40 <= w <= 400 else 0})
    if not cols:
        cols = ([{"label": "日期", "from": "date", "tone": "", "width": 0}]
                + [{"label": f["label"], "from": "field:" + f["key"], "tone": "", "width": 0} for f in fields if not f.get("contact")]
                + [{"label": "进度", "from": "stage", "tone": "", "width": 0}]
                + [{"label": r["name"], "from": "role:" + r["id"], "tone": "", "width": 0} for r in roles])
    return {"title": str(raw.get("title") or "总表").strip()[:20], "columns": cols}


def _idx(cfg: dict, step: str) -> int:
    for i, s in enumerate(cfg["stages"]):
        if s["id"] == step:
            return i
    return -1


def _step_by(cfg: dict, key: str) -> dict | None:
    k = str(key or "").strip()
    for s in cfg["stages"]:
        if s["id"] == k or s["name"] == k:
            return s
    for s in cfg["stages"]:                                     # the name a due step goes by ("start X")
        if k and isinstance(s.get("due"), dict) and s["due"].get("label") == k:
            return s
    return None


def _signs_at(cfg: dict) -> int:
    for i, s in enumerate(cfg["stages"]):
        if s.get("signs"):
            return i
    return -1


# ---------- the store ----------

def _read_json(p: Path, default):
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default
    return data if isinstance(data, type(default)) else default


def _write_json(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, p)


def load(runtime: Path) -> dict:
    data = _read_json(Path(runtime) / STORE_NAME, {})
    if not isinstance(data.get("bookings"), list):
        data["bookings"] = []
    data["rev"] = int(data.get("rev") or 0)
    return data


def save(runtime: Path, data: dict) -> None:
    data["rev"] = int(data.get("rev") or 0) + 1
    _write_json(Path(runtime) / STORE_NAME, data)


def rev(runtime: Path) -> int:
    return load(runtime)["rev"]


def audit(runtime: Path, who: str, booking: str, do: str, what: str, changes: list | None = None) -> dict:
    line = {"at": datetime.now().isoformat(timespec="seconds"), "who": who, "booking": booking, "do": do, "what": what}
    if changes:
        line["changes"] = changes
    with (Path(runtime) / AUDIT_NAME).open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(line, ensure_ascii=False) + "\n")
    return line


def history(runtime: Path, booking: str | None = None, since: str = "") -> list:
    out = []
    try:
        with (Path(runtime) / AUDIT_NAME).open(encoding="utf-8") as fh:
            for raw in fh:
                try:
                    j = json.loads(raw)
                except ValueError:
                    continue
                if (booking is None or j.get("booking") == booking) and str(j.get("at") or "") >= since:
                    out.append(j)
    except OSError:
        pass
    return out


def folders_map(runtime: Path) -> dict:
    """runtime/schedule-folders.json: {root, folders: {name: [login, ...]}} (secure-folders.ps1 reads it)."""
    data = _read_json(Path(runtime) / FOLDERS_NAME, {})
    if not isinstance(data.get("folders"), dict):
        data["folders"] = {}
    data["root"] = str(data.get("root") or "_schedule")
    return data


def write_folders(runtime: Path, cfg: dict, data: dict) -> bool:
    """The folder readers as the bookings say now; True when they changed (secure-folders.ps1 must run)."""
    want = {"root": cfg["folder_root"], "folders": {}}
    for b in data["bookings"]:
        if b.get("folder"):
            want["folders"][b["folder"]] = sorted({m["login"] for m in b.get("team") or []})
    if folders_map(runtime) == want:
        return False
    _write_json(Path(runtime) / FOLDERS_NAME, want)
    return True


def may_open(runtime: Path, login: str, rel: str) -> bool | None:
    """For tickets.may_read: a path under the bookings' folder root opens to the people on that booking only
    (admins are let through before this); None when the path is not under it."""
    m = folders_map(runtime)
    parts = rel.split("/")
    if not parts or parts[0] != m["root"]:
        return None
    if len(parts) < 2:
        return True                                     # the root itself: everyone lists it, sees their own
    return login in (m["folders"].get(parts[1]) or [])


# ---------- who sees what ----------

def _admin(row: dict) -> bool:
    return str((row or {}).get("role") or "") == "admin"


def _on(row: dict, b: dict) -> bool:
    return any(m.get("login") == row.get("login") for m in b.get("team") or [])


def sees(row: dict, b: dict) -> bool:
    return _admin(row) or _on(row, b)


def _today(ctx: dict) -> date:
    return ctx.get("today") or date.today()


def _day(value, what: str = "日期") -> str:
    s = str(value or "").strip()
    if not DAY_RE.match(s):
        raise Refused("%s要写成 YYYY-MM-DD：%s" % (what, s[:20] or "（空）"))
    try:
        date.fromisoformat(s)
    except ValueError:
        raise Refused("没有这一天：%s" % s) from None
    return s


def title_of(cfg: dict, b: dict) -> str:
    """The names (the title fields joined); none yet (an imported row without them): the place, said so."""
    f = b.get("fields") or {}
    parts = [str(f.get(k) or "").strip() for k in cfg["title"]]
    where = str(f.get(str(cfg.get("where") or "")) or "").strip()
    return cfg["join"].join(p for p in parts if p) or (where + "（没写名字）" if where else "（未命名）")


def _as_day(v) -> date | None:
    try:
        return date.fromisoformat(str(v)[:10]) if v else None
    except ValueError:
        return None


def _anchor(cfg: dict, b: dict, frm: str, i: int = 0) -> date | None:
    if frm == "date":
        return _as_day(b.get("date"))
    if frm == "start":                                  # the day the booking came to step i
        if i <= 0:
            return _as_day(b.get("created_at"))
        frm = cfg["stages"][i - 1]["id"]
    d = _as_day((b.get("done") or {}).get(frm))
    if d is None and b.get("since") and i == _idx(cfg, b.get("stage")):
        # The step it was put at directly (advance with jump), past steps whose days are not known: from that day.
        d = _as_day(b["since"])
    return d


def add_days(d: date, n: int, workdays: bool = False) -> date:
    """d + n days; workdays: Monday to Friday only (public holidays are not known here)."""
    if not workdays or not n:
        return d + timedelta(days=n)
    step, left = (1 if n > 0 else -1), abs(n)
    while left:
        d += timedelta(days=step)
        if d.weekday() < 5:
            left -= 1
    return d


def _due_of(s: dict) -> dict | None:
    return s["due"] if isinstance(s.get("due"), dict) else None


def steps_of(cfg: dict, b: dict, today: date) -> list:
    """Each step: done (with its day when known), now (the step being worked on), todo; and for a step with a due:
    remind (the day it shows up), due (late after it), open (to do, and workable now), late, rush (late at a rush step,
    or at one that has to be done before it: 加急), again (past due at an "every" step: shown again on this day)."""
    stages = cfg["stages"]
    cur = _idx(cfg, b.get("stage"))
    si = _signs_at(cfg)
    last = len(stages) - 1
    signed = si < 0 or cur > si
    ahead = timedelta(days=cfg["ahead_days"])
    out = []
    for i, s in enumerate(stages):
        state = "done" if i < cur else ("now" if i == cur else "todo")
        row = {"id": s["id"], "name": s["name"], "state": state, "done_at": (b.get("done") or {}).get(s["id"]) if i < cur else None}
        due = _due_of(s)
        if due:
            frm = str(due.get("from") or "date")
            a = _anchor(cfg, b, frm, i)
            if a is not None:
                wd = bool(due.get("workdays"))
                d = add_days(a, int(due.get("days") or 0), wd)
                r = add_days(a, int(due["remind"]), wd) if due.get("remind") is not None else d - ahead
                row["due"], row["remind"] = d, min(r, d)
            row["due_label"] = str(due.get("label") or s["name"])
        out.append(row)
    for i, row in enumerate(out):                       # to be done before the next step that has a due
        due = _due_of(stages[i])
        if not due or not due.get("before_next"):
            continue
        nxt = next((x for x in out[i + 1:] if x.get("due")), None)
        if nxt and (row.get("due") is None or nxt["due"] < row["due"]):
            row["remind"] = min(row["remind"], nxt["due"]) if row.get("remind") else nxt["remind"]
            row["due"] = nxt["due"]
            row["capped_by"] = nxt["id"]
    for i, row in enumerate(out):
        due = _due_of(stages[i])
        if not due or row.get("due") is None:
            row.pop("due", None)
            continue
        met = i <= cur if due.get("start") else i < cur
        workable = (i == cur) if (si >= 0 and i <= si) else signed
        row["open"] = not met and workable and cur < last and not b.get("archived")
        d = row["due"]
        row["late"] = row["open"] and d < today
        cap = _due_of(stages[_idx(cfg, row["capped_by"])]) if row.get("capped_by") else None
        row["rush"] = row["late"] and bool(due.get("rush") or (cap and cap.get("rush")))
        every = int(due.get("every") or 0)
        if row["open"] and every > 0 and d < today:
            d = d + timedelta(days=-(-(today - d).days // every) * every)
            row.update(due=d, remind=d, late=False, rush=False, again=True,
                       due_label=str(due.get("every_label") or row["due_label"]))
        row["due"], row["remind"] = row["due"].isoformat(), row["remind"].isoformat()
    return out


def _names(people: dict, login: str) -> str:
    return str((people.get(login) or {}).get("name") or login)


def _checks(cfg: dict) -> list:
    """The things to tick, from the steps' "checks": [{id, name, step}]."""
    out = []
    for s in cfg["stages"]:
        for c in s.get("checks") or []:
            if isinstance(c, dict) and STEP_RE.match(str(c.get("id") or "")) and str(c.get("name") or "").strip():
                out.append({"id": str(c["id"]), "name": str(c["name"]).strip(), "step": s["id"]})
    return out


def view(cfg: dict, b: dict, row: dict, people: dict, today: date, company: str = "") -> dict:
    cur = _idx(cfg, b.get("stage"))
    steps = steps_of(cfg, b, today)
    ticked = b.get("checks") or {}
    last = len(cfg["stages"]) - 1
    contact = sees(row, b)
    fields = {}
    for f in cfg["fields"]:
        v = (b.get("fields") or {}).get(f["key"])
        if v in (None, ""):
            continue
        if f.get("contact") and not contact:
            continue
        fields[f["key"]] = v
    try:
        days_left = (date.fromisoformat(b["date"]) - today).days
    except (KeyError, ValueError):
        days_left = None
    warn_at = _idx(cfg, str(cfg.get("warn_before") or ""))
    near = days_left is not None and 0 <= days_left <= cfg["near_days"] and cur < last and not b.get("archived")
    roles = {r["id"]: r["name"] for r in cfg["roles"]}
    folder = ""
    if b.get("folder") and company:
        folder = (str(company).rstrip("/\\") + "/" + cfg["folder_root"] + "/" + b["folder"]).replace("\\", "/")
    return {
        "id": b["id"], "title": title_of(cfg, b), "date": b.get("date"), "days_left": days_left,
        "status": b.get("status") or "tentative", "stage": b.get("stage"), "stage_name": cfg["stages"][cur]["name"] if cur >= 0 else "",
        "stage_index": cur, "complete": cur == last, "archived": bool(b.get("archived")),
        "where": str((b.get("fields") or {}).get(str(cfg.get("where") or "")) or ""),
        "fields": fields, "steps": steps, "rush": any(s.get("rush") for s in steps),
        "checks": [dict(c, on=bool(ticked.get(c["id"])), at=(ticked.get(c["id"]) or {}).get("at", ""),
                        by=_names(people, (ticked.get(c["id"]) or {}).get("by", "")) if ticked.get(c["id"]) else "") for c in _checks(cfg)],
        "team": [{"login": m["login"], "name": _names(people, m["login"]), "role": m.get("role") or "",
                  "role_name": roles.get(m.get("role") or "", m.get("role") or "")} for m in b.get("team") or []],
        "near": near, "warn": near and warn_at >= 0 and cur < warn_at,
        "folder": folder, "folder_name": b.get("folder") or "",
        "mine": _on(row, b), "can_edit": sees(row, b), "can_assign": _admin(row),
        "updated_at": b.get("updated_at") or "", "updated_by": _names(people, b.get("updated_by") or "") if b.get("updated_by") else "",
        "assist_text": assist_text(cfg, b, b.get("stage") or "", company) if sees(row, b) and cur < last else "",
    }


def due_items(cfg: dict, bookings: list, people: dict, today: date, ahead: int | None = None, who: str | None = None) -> list:
    """Open steps to do (by day, so the late ones first): what 今天要做的 lists, those whose reminder day has come; with
    ahead (the chat reminders, the morning report: 0), those due by today + ahead."""
    limit = (today + timedelta(days=ahead)).isoformat() if ahead is not None else None
    out = []
    for b in bookings:
        if b.get("archived") or (who and not any(m.get("login") == who for m in b.get("team") or [])):
            continue
        team = sorted(b.get("team") or [], key=lambda m: 0 if m.get("role") == cfg["roles"][0]["id"] else 1)
        for s in steps_of(cfg, b, today):
            if not s.get("open") or (s["due"] > limit if limit else s["remind"] > today.isoformat()):
                continue
            d = date.fromisoformat(s["due"])
            out.append({"booking": b["id"], "title": title_of(cfg, b), "date": b.get("date"), "step": s["id"],
                        "step_name": s["name"], "label": s["due_label"], "due": s["due"], "late_days": max(0, (today - d).days),
                        "today": d == today, "late": s["late"], "rush": s["rush"], "again": bool(s.get("again")),
                        "who": list(dict.fromkeys(_names(people, m["login"]) for m in team)),   # one name for one with several roles
                        "assist": s["id"] in cfg["assist"], "at_step": b.get("stage") == s["id"]})
    out.sort(key=lambda x: (x["due"], x["date"] or "", x["title"]))
    return out


def assist_text(cfg: dict, b: dict, step: str, company: str) -> str:
    """A step's 「让助手做」: the site's words with {id} {title} {date} {folder} {step} and {<field>} filled in."""
    text = str(cfg["assist"].get(step) or "")
    if not text:
        return ""
    folder = (str(company).rstrip("/\\") + "/" + cfg["folder_root"] + "/" + b["folder"]).replace("\\", "/") if b.get("folder") and company else ""
    s = _step_by(cfg, step) or {"name": step}
    vals = {"id": b["id"], "title": title_of(cfg, b), "date": b.get("date") or "", "folder": folder or "（还没有文件夹）", "step": s["name"]}
    for f in cfg["fields"]:
        vals[f["key"]] = str((b.get("fields") or {}).get(f["key"]) or "未填")
    return re.sub(r"\{([a-z_]+)\}", lambda m: vals.get(m.group(1), m.group(0)), text)


def _with_assist(cfg: dict, items: list, bookings: list, company: str) -> list:
    by = {b["id"]: b for b in bookings}
    for x in items:
        if x.get("assist") and x["booking"] in by:
            x["assist_text"] = assist_text(cfg, by[x["booking"]], x["step"], company)
    return items


# ---------- changes ----------

def _find(cfg: dict, data: dict, row: dict, key, day: str = "") -> dict:
    k = str(key or "").strip()
    if not k:
        raise Refused("要说明是哪一场（id 或名字）。")
    if ID_RE.match(k):
        for b in data["bookings"]:
            if b["id"] == k and sees(row, b):
                return b
        raise Refused("没有这一场，或者它没有分给你。", 404)
    hits = [b for b in data["bookings"] if sees(row, b) and not b.get("archived") and k in title_of(cfg, b)
            and (not day or b.get("date") == day)]
    if len(hits) == 1:
        return hits[0]
    if not hits:
        raise Refused("没找到名字里有「%s」的场次（只找分给你的）。" % k[:30], 404)
    raise Refused("名字里有「%s」的有 %d 场，请说是哪一天的，或者用 id。" % (k[:30], len(hits)), 409,
                  candidates=[{"id": b["id"], "title": title_of(cfg, b), "date": b.get("date")} for b in hits[:10]])


def _clean_fields(cfg: dict, raw) -> dict:
    out = {}
    if not isinstance(raw, dict):
        return out
    known = {f["key"] for f in cfg["fields"]}
    for k, v in raw.items():
        if k not in known:
            raise Refused("没有「%s」这一项（有：%s）" % (str(k)[:20], "、".join(f["key"] + " " + f["label"] for f in cfg["fields"])))
        text = "".join(ch for ch in str(v if v is not None else "") if ch.isprintable()).strip()
        out[k] = text[:FIELD_MAX]
    return out


def _label(cfg: dict, key: str) -> str:
    if key == "date":
        return "日期"
    if key == "status":
        return "状态"
    for f in cfg["fields"]:
        if f["key"] == key:
            return f["label"]
    return key


def _contact(cfg: dict, key: str) -> bool:
    return any(f["key"] == key and f.get("contact") for f in cfg["fields"])


STATUS = {"signed": "已签", "tentative": "暂定"}


def _status(value) -> str:
    s = str(value or "").strip()
    for k, v in STATUS.items():
        if s in (k, v):
            return k
    raise Refused("状态只能是 已签 或 暂定。")


def _folder_name(cfg: dict, data: dict, b: dict, company: Path | None) -> str:
    base = "%s %s" % (b.get("date") or "", title_of(cfg, b))
    base = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", base).strip(" .")[:60].strip(" .") or b["id"]
    taken = {x.get("folder") for x in data["bookings"] if x is not b}
    name, n = base, 1
    while name in taken or (company is not None and (company / cfg["folder_root"] / name).exists()):
        n += 1
        name = "%s (%d)" % (base, n)
    return name


def ensure_folder(cfg: dict, data: dict, b: dict, company: Path | None) -> bool:
    """The booking's folder and its steps' subfolders; True when something was made."""
    if company is None or not str(company):
        return False
    if not b.get("folder"):
        b["folder"] = _folder_name(cfg, data, b, company)
    top = Path(company) / cfg["folder_root"] / b["folder"]
    made = not top.is_dir()
    for s in cfg["stages"]:
        sub = str(s.get("folder") or "").strip()
        if sub and not re.search(r'[\\/:*?"<>|]|^\.', sub):
            p = top / sub
            if not p.is_dir():
                p.mkdir(parents=True, exist_ok=True)
                made = True
    top.mkdir(parents=True, exist_ok=True)
    return made


def _team(cfg: dict, people: dict, raw) -> list:
    if not isinstance(raw, list):
        raise Refused("team 要写成 [{\"login\": \"…\", \"role\": \"…\"}]。")
    roles = {r["id"] for r in cfg["roles"]}
    names = {r["name"]: r["id"] for r in cfg["roles"]}
    out, seen = [], set()
    for m in raw:
        if isinstance(m, str):
            m = {"login": m}
        if not isinstance(m, dict):
            continue
        login = str(m.get("login") or "").strip().lower()
        if login and login not in people:
            for k, p in people.items():
                if str(p.get("name") or "") == str(m.get("login") or "").strip():
                    login = k
                    break
        p = people.get(login)
        if not p or (p.get("status") or "active") != "active":
            raise Refused("花名册里没有在职的「%s」。" % str(m.get("login") or "")[:20])
        role = str(m.get("role") or cfg["roles"][0]["id"])
        role = names.get(role, role)
        if role not in roles:
            raise Refused("没有「%s」这个分工（有：%s）。" % (role[:20], "、".join(r["name"] for r in cfg["roles"])))
        if (login, role) in seen:
            continue
        seen.add((login, role))
        out.append({"login": login, "role": role})
    if len(out) > TEAM_MAX:
        raise Refused("一场最多 %d 人。" % TEAM_MAX)
    order = [r["id"] for r in cfg["roles"]]
    return sorted(out, key=lambda m: order.index(m["role"]))               # the lead first


def _team_text(people: dict, cfg: dict, team: list) -> str:
    roles = {r["id"]: r["name"] for r in cfg["roles"]}
    return "、".join("%s（%s）" % (_names(people, m["login"]), roles.get(m.get("role"), m.get("role"))) for m in team) or "没人"


def _touch(b: dict, who: str) -> None:
    b["updated_at"] = datetime.now().isoformat(timespec="seconds")
    b["updated_by"] = who


def _move(cfg: dict, b: dict, target: int, at: str) -> None:
    """Forward to step `target`: the steps passed are done (on `at` unless they already have a day)."""
    cur = _idx(cfg, b.get("stage"))
    done = b.setdefault("done", {})
    for i in range(max(cur, 0), target):
        done.setdefault(cfg["stages"][i]["id"], at)
    b["stage"] = cfg["stages"][target]["id"]
    si = _signs_at(cfg)
    if si >= 0 and target > si:
        b["status"] = "signed"


def r_config(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    out = {"ok": True, "noun": cfg["noun"], "tab": cfg["tab"], "fill_name": cfg["fill_name"], "fields": [{"key": f["key"], "label": f["label"], "contact": bool(f.get("contact"))} for f in cfg["fields"]],
           "stages": [{"id": s["id"], "name": s["name"], "signs": bool(s.get("signs")), "folder": s.get("folder") or "",
                       "due": _due_of(s), "assist": s["id"] in cfg["assist"],
                       "checks": [c for c in _checks(cfg) if c["step"] == s["id"]]}
                      for s in cfg["stages"]],
           "roles": cfg["roles"], "where": cfg.get("where") or "", "title": cfg["title"], "near_days": cfg["near_days"],
           "warn_before": str(cfg.get("warn_before") or ""),
           "me": {"login": row.get("login"), "admin": _admin(row)}, "status": STATUS}
    if _admin(row):
        out["people"] = [{"login": k, "name": _names(ctx["people"], k), "role": v.get("role")}
                         for k, v in sorted(ctx["people"].items()) if (v.get("status") or "active") == "active"]
    return out


# company-ext-chain-v1 (BIGDAY, 2026-12-04: 「一定一定特别注意链路的健康」): the agent's tool shows it 20000 characters of an
# answer, and a booking's whole view is some 3000 (with the preparation table and the day's plan, 30000 and more): a
# list of ten bookings, or one booking read whole, reached the agent cut in the middle. So the agent asks for less:
# brief (list, find, plan): a booking as one short line; parts (get): only the parts named; rows (dayplan): one row
# changed, not the whole table sent back. The pages ask as before and get everything.
BRIEF_KEYS = ("id", "title", "date", "days_left", "status", "stage_name", "where", "rush", "archived", "complete", "mine")


def brief(v: dict) -> dict:
    out = {k: v.get(k) for k in BRIEF_KEYS}
    out["team"] = "、".join("%s（%s）" % (m["name"], m["role_name"]) if m.get("role_name") else m["name"] for m in v.get("team") or [])
    return out


def r_list(ctx, p):
    cfg, row, today = ctx["cfg"], ctx["row"], _today(ctx)
    with _MU:
        data = load(ctx["runtime"])
    if p.get("rev") is not None and str(p.get("rev")) == str(data["rev"]) and p.get("day") == today.isoformat():
        return {"ok": True, "same": True, "rev": data["rev"]}
    mine = [b for b in data["bookings"] if sees(row, b)]
    views = [view(cfg, b, row, ctx["people"], today, ctx["company"]) for b in mine]
    views.sort(key=lambda v: (v["date"] or "", v["title"]))
    if p.get("brief"):
        live = [v for v in views if not v["archived"] and not v["complete"]]
        shown = views if p.get("all") else live
        if p.get("from"):
            shown = [v for v in shown if (v["date"] or "") >= str(p["from"])]
        if p.get("to"):
            shown = [v for v in shown if (v["date"] or "9999") <= str(p["to"])]
        return {"ok": True, "day": today.isoformat(), "total": len(views), "going": len(live), "bookings": [brief(v) for v in shown],
                "due": [{k: x.get(k) for k in ("booking", "title", "date", "step_name", "label", "due", "late", "late_days", "today", "rush")}
                        for x in due_items(cfg, mine, ctx["people"], today)], "admin": _admin(row)}
    out = {"ok": True, "rev": data["rev"], "day": today.isoformat(), "bookings": views,
           "due": _with_assist(cfg, due_items(cfg, mine, ctx["people"], today), mine, ctx["company"]), "admin": _admin(row)}
    if _admin(row):
        # 待分配: nobody on it yet, still to come (new bookings and enquiries; an imported past one is not).
        out["unassigned"] = [v["id"] for v in views if not v["team"] and not v["archived"] and not v["complete"]
                             and (v["days_left"] is None or v["days_left"] >= -1)]
    return out


def crew_view(cfg: dict, b: dict, people: dict, dv: dict | None) -> dict:
    """company-schedule-crew-v1 (BIGDAY, the user, 2026-12-05: 「要区分 外部人员 比如说四大金刚 音响等等都是外部人员」): who
    works this booking, in two lists. staff: the company's own people, by their role. outside: the people and teams
    from outside the company, as the site's schedule.json marks them ("outside": true on a role, a field, or a line
    of the day plan's contacts), each with what is written for it on this booking ("" when nothing is yet)."""
    by_role: dict = {}
    for m in b.get("team") or []:
        by_role.setdefault(str(m.get("role") or ""), []).append(_names(people, m["login"]))
    known = {r["id"] for r in cfg["roles"]}
    staff, outside = [], []
    for r in cfg["roles"]:
        who = "、".join(by_role.get(r["id"]) or [])
        if r.get("outside"):
            outside.append({"what": r["name"], "who": who})
        elif who:
            staff.append({"role": r["name"], "who": who})
    staff += [{"role": k, "who": "、".join(v)} for k, v in by_role.items() if k not in known]
    for f in cfg["fields"]:
        if f.get("outside"):
            outside.append({"what": f["label"], "who": str((b.get("fields") or {}).get(f["key"]) or "")})
    written = {c["label"]: c["value"] for c in (dv or {}).get("contacts") or []}
    for c in ((cfg.get("plans") or {}).get("day") or {}).get("contacts") or []:
        if isinstance(c, dict) and c.get("outside") and str(c.get("label") or ""):
            outside.append({"what": str(c["label"]), "who": str(written.get(str(c["label"])) or "")})
    return {"staff": staff, "outside": outside}


def r_get(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
    v = view(cfg, b, row, ctx["people"], _today(ctx), ctx["company"])
    v["notes"] = [_note_view(ctx["people"], n) for n in b.get("notes") or []]
    v["prep"] = prep_view(cfg, b, _today(ctx), ctx["people"])
    v["day_plan"] = day_view(cfg, b, ctx["people"])
    v["crew"] = crew_view(cfg, b, ctx["people"], v["day_plan"])
    lines = history(ctx["runtime"], b["id"])[-HISTORY_MAX:]
    v["history"] = [{"at": h.get("at"), "who": _names(ctx["people"], h.get("who") or ""), "do": h.get("do"), "what": h.get("what"),
                     "changes": h.get("changes") or []} for h in reversed(lines)]
    if "parts" in p:
        # company-ext-chain-v1: only the large parts named (prep, day_plan, history); what was left out is said in "more".
        want = p.get("parts")
        want = set(want if isinstance(want, list) else [want]) if want else set()
        bad = want - {"prep", "day_plan", "history"}
        if bad:
            raise Refused("parts 只能是 prep、day_plan、history。")
        prep, dp = v["prep"], v["day_plan"]
        v["more"] = {"prep": {"done": prep["done"], "total": prep["total"]} if prep else None,
                     "day_plan": {"sections": [s.get("title") or "" for s in dp["sections"]], "edited": dp["edited"]} if dp else None,
                     "history": len(v["history"])}
        for k in ("prep", "day_plan", "history"):
            if k not in want:
                v.pop(k)
        v.pop("assist_text", None)
        if "day_plan" in want and dp and p.get("section") is not None:
            try:
                i = int(p.get("section"))
            except (TypeError, ValueError):
                raise Refused("section 要写第几段的序号（从 0 起）。") from None
            if not 0 <= i < len(dp["sections"]):
                raise Refused("当日流程表只有 %d 段（section 从 0 起）。" % len(dp["sections"]))
            v["day_plan"] = dict(dp, sections=[dp["sections"][i]], section=i)
    # files: the folder company-relative, so the desk's company_ext adds the path this computer opens (desk_files).
    return {"ok": True, "booking": v, "files": [cfg["folder_root"] + "/" + b["folder"]] if b.get("folder") else []}


def r_find(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    q = str(p.get("q") or "").strip()
    with _MU:
        data = load(ctx["runtime"])
    hits = [b for b in data["bookings"] if sees(row, b) and (not q or q in title_of(cfg, b) or q == b["id"])
            and (not p.get("date") or b.get("date") == p.get("date"))]
    hits.sort(key=lambda b: b.get("date") or "")
    views = [view(cfg, b, row, ctx["people"], _today(ctx), ctx["company"]) for b in hits[:30]]
    return {"ok": True, "bookings": [brief(v) for v in views] if p.get("brief") else views}


def r_today(ctx, p):
    cfg, row, today = ctx["cfg"], ctx["row"], _today(ctx)
    with _MU:
        data = load(ctx["runtime"])
    items = due_items(cfg, [b for b in data["bookings"] if sees(row, b)], ctx["people"], today,
                      ahead=int(p["ahead"]) if p.get("ahead") is not None else None,
                      who=None if (_admin(row) and not p.get("mine")) else row.get("login"))
    return {"ok": True, "day": today.isoformat(), "items": _with_assist(cfg, items, data["bookings"], ctx["company"])}


def r_create(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    who = row["login"]
    day = _day(p.get("date"), "日期")
    fields = _clean_fields(cfg, p.get("fields"))
    if not any(fields.get(k) for k in cfg["title"]):
        raise Refused("至少要写上名字（%s）。" % "、".join(_label(cfg, k) for k in cfg["title"]))
    at = _day(p.get("at"), "签单日期") if p.get("at") else _today(ctx).isoformat()
    team = _team(cfg, people, p.get("team")) if p.get("team") is not None else []
    if team and not _admin(row):
        raise Refused("只有管理员能分配人。", 403)
    if not _admin(row):
        team = [{"login": who, "role": cfg["roles"][0]["id"]}]          # what I make, I am on (an admin moves it)
    b = {"id": "b-" + secrets.token_hex(4), "date": day, "fields": fields, "status": "tentative", "stage": cfg["stages"][0]["id"],
         "done": {}, "team": team, "created_at": datetime.now().isoformat(timespec="seconds"), "created_by": who}
    si = _signs_at(cfg)
    if p.get("stage"):
        s = _step_by(cfg, p.get("stage"))
        if s is None:
            raise Refused("没有「%s」这一步。" % str(p.get("stage"))[:20])
        _move(cfg, b, _idx(cfg, s["id"]), at)
    elif p.get("signed") and si >= 0:
        _move(cfg, b, min(si + 1, len(cfg["stages"]) - 1), at)
    if p.get("status"):
        b["status"] = _status(p.get("status"))
    first = _note_text(p) if p.get("text") else ""
    if first:
        b["notes"] = [{"id": "n-" + secrets.token_hex(3), "text": first, "by": who, "at": datetime.now().isoformat(timespec="seconds")}]
    _touch(b, who)
    with _MU:
        data = load(ctx["runtime"])
        if any(x.get("date") == day and title_of(cfg, x) == title_of(cfg, b) and not x.get("archived") for x in data["bookings"]):
            raise Refused("%s 已经有「%s」这一场了。" % (day, title_of(cfg, b)), 409)
        data["bookings"].append(b)
        made = ensure_folder(cfg, data, b, ctx["company_path"])
        save(ctx["runtime"], data)
        moved = write_folders(ctx["runtime"], cfg, data)
        audit(ctx["runtime"], who, b["id"], "create", "建了这一场：%s，%s，%s" % (day, STATUS[b["status"]], cfg["stages"][_idx(cfg, b["stage"])]["name"]))
        if team:
            audit(ctx["runtime"], who, b["id"], "assign", "分给 " + _team_text(people, cfg, team))
        if first:
            audit(ctx["runtime"], who, b["id"], "note", "写了特殊备注：" + _short(first))
    ctx["folders_changed"] = moved or made
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def r_update(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"))
        changes = []
        if p.get("date") is not None:
            day = _day(p.get("date"))
            if day != b.get("date"):
                changes.append({"field": "日期", "from": b.get("date"), "to": day})
                b["date"] = day
        if p.get("status") is not None:
            st = _status(p.get("status"))
            if st != b.get("status"):
                changes.append({"field": "状态", "from": STATUS.get(b.get("status"), ""), "to": STATUS[st]})
                b["status"] = st
        for k, v in _clean_fields(cfg, p.get("fields")).items():
            old = (b.get("fields") or {}).get(k, "")
            if v == old:
                continue
            b.setdefault("fields", {})[k] = v
            changes.append({"field": _label(cfg, k), "from": "（已改，不记）" if _contact(cfg, k) else old,
                            "to": "（已改，不记）" if _contact(cfg, k) else v})
        if not changes:
            return {"ok": True, "unchanged": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "update", "改了 " + "、".join(c["field"] for c in changes), changes)
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def r_advance(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    at = _day(p.get("at"), "完成日期") if p.get("at") else _today(ctx).isoformat()
    jump = bool(p.get("jump"))           # 改到某一步: either way; the steps passed are done, their days not known
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        cur = _idx(cfg, b.get("stage"))
        if p.get("from"):
            f = _step_by(cfg, p.get("from"))
            if f is None or f["id"] != b.get("stage"):
                raise Refused("这一场已经不在「%s」了，现在是「%s」（%s 改的）。" % (
                    f["name"] if f else str(p.get("from"))[:20], cfg["stages"][cur]["name"], _names(people, b.get("updated_by") or "")), 409,
                    booking=view(cfg, b, row, people, _today(ctx), ctx["company"]))
        if p.get("to"):
            s = _step_by(cfg, p.get("to"))
            if s is None:
                raise Refused("没有「%s」这一步（有：%s）。" % (str(p.get("to"))[:20], "、".join(x["name"] for x in cfg["stages"])))
            target = _idx(cfg, s["id"])
        else:
            target = cur + 1
        if target >= len(cfg["stages"]):
            raise Refused("这一场已经是最后一步「%s」了。" % cfg["stages"][cur]["name"])
        if target == cur:
            return {"ok": True, "unchanged": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}
        if target < cur:
            if not (p.get("back") or jump):
                raise Refused("「%s」在「%s」之前；要退回去请带 back: true。" % (cfg["stages"][target]["name"], cfg["stages"][cur]["name"]))
            for i in range(target, len(cfg["stages"])):
                (b.get("done") or {}).pop(cfg["stages"][i]["id"], None)
            b["stage"] = cfg["stages"][target]["id"]
            what = ("直接改回「%s」（原来在「%s」）" if jump else "退回到「%s」（原来在「%s」）") % (cfg["stages"][target]["name"], cfg["stages"][cur]["name"])
        elif jump:
            unknown = [cfg["stages"][i]["name"] for i in range(max(cur, 0), target) if (b.get("done") or {}).get(cfg["stages"][i]["id"]) is None]
            _move(cfg, b, target, None)
            what = "直接改到「%s」（原来在「%s」）%s" % (cfg["stages"][target]["name"], cfg["stages"][cur]["name"] if cur >= 0 else "-",
                                                 "；「%s」记为做完，日期不知道" % "」「".join(unknown) if unknown else "")
        else:
            _move(cfg, b, target, at)
            passed = [cfg["stages"][i]["name"] for i in range(cur, target)]
            what = "「%s」做完，到「%s」" % ("」「".join(passed), cfg["stages"][target]["name"])
        b["since"] = _today(ctx).isoformat()
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "advance", what)
    return {"ok": True, "what": what, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def r_assign(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    if not _admin(row):
        raise Refused("只有管理员能分配人。", 403)
    team = _team(cfg, people, p.get("team"))
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        before = b.get("team") or []
        if before == team:
            return {"ok": True, "unchanged": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}
        b["team"] = team
        made = ensure_folder(cfg, data, b, ctx["company_path"])
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        moved = write_folders(ctx["runtime"], cfg, data)
        gone = sorted({m["login"] for m in before} - {m["login"] for m in team})
        audit(ctx["runtime"], row["login"], b["id"], "assign", "分给 %s%s" % (
            _team_text(people, cfg, team), ("；不再有 " + "、".join(_names(people, x) for x in gone)) if gone else ""))
    ctx["folders_changed"] = moved or made
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def r_archive(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    on = p.get("archived") is not False
    reason = "".join(ch for ch in str(p.get("reason") or "") if ch.isprintable()).strip()[:60]
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"))
        si = _signs_at(cfg)
        if not _admin(row) and not (on and si >= 0 and _idx(cfg, b.get("stage")) <= si):
            raise Refused("只有管理员能归档；没签单之前，这一场的人可以标客人不要了。", 403)
        if bool(b.get("archived")) == on:
            return {"ok": True, "unchanged": True}
        b["archived"] = on
        if on and reason:
            b["archived_why"] = reason
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "archive", ("归档" + ("：" + reason if reason else "")) if on else "取消归档")
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def r_check(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    key = str(p.get("check") or "").strip()
    c = next((x for x in _checks(cfg) if key in (x["id"], x["name"])), None)
    if c is None:
        raise Refused("没有「%s」这一项（有：%s）。" % (key[:20], "、".join(x["name"] for x in _checks(cfg)) or "无"))
    on = p.get("on") is not False
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        ticked = b.setdefault("checks", {})
        if bool(ticked.get(c["id"])) == on:
            return {"ok": True, "unchanged": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}
        if on:
            ticked[c["id"]] = {"at": _today(ctx).isoformat(), "by": row["login"]}
        else:
            ticked.pop(c["id"], None)
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "check", ("记下「%s」" if on else "取消「%s」") % c["name"])
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def _clean_due(cfg: dict, i: int, v: dict) -> dict:
    frm = str(v.get("from") or "date")
    anchors = ["date", "start"] + [s["id"] for s in cfg["stages"][:i]]
    if frm not in anchors:
        raise Refused("「%s」只能从%s起算。" % (cfg["stages"][i]["name"], "、".join(a for a in anchors)))

    def num(k, lo, hi):
        x = v.get(k)
        if x is None or x == "":
            return None
        try:
            n = int(x)
        except (TypeError, ValueError):
            raise Refused("「%s」的天数要写整数：%s" % (cfg["stages"][i]["name"], str(x)[:10])) from None
        if not lo <= n <= hi:
            raise Refused("「%s」的天数要在 %d 到 %d 之间。" % (cfg["stages"][i]["name"], lo, hi))
        return n
    days = num("days", -400, 400)
    if days is None:
        raise Refused("「%s」要写几天算超期。" % cfg["stages"][i]["name"])
    remind = num("remind", -400, 400)
    if remind is not None and remind > days:
        raise Refused("「%s」要先提醒再超期（提醒 %d，超期 %d）。" % (cfg["stages"][i]["name"], remind, days))
    return {"from": frm, "days": days, "remind": remind, "workdays": bool(v.get("workdays")), "every": num("every", 0, 180) or None}


def r_settings(ctx, p):
    """The steps' dues (admins): as they are, what the config says, and the anchors; with due, change them."""
    cfg, row = ctx["cfg"], ctx["row"]
    if not _admin(row):
        raise Refused("只有管理员能改时限。", 403)
    if p.get("due") is not None:
        if not isinstance(p["due"], dict):
            raise Refused("due 要写成 {步骤: {from, days, remind, workdays, every} 或 null 或 \"default\"}。")
        with _MU:
            cur = _read_json(Path(ctx["runtime"]) / SETTINGS_NAME, {})
            over = cur.get("due") if isinstance(cur.get("due"), dict) else {}
            names = []
            for key, v in p["due"].items():
                st = _step_by(cfg, key)
                if st is None:
                    raise Refused("没有「%s」这一步。" % str(key)[:20])
                if v == "default":
                    over.pop(st["id"], None)
                elif v is None:
                    over[st["id"]] = None
                elif isinstance(v, dict):
                    over[st["id"]] = _clean_due(cfg, _idx(cfg, st["id"]), v)
                else:
                    raise Refused("「%s」的时限写得不对。" % st["name"])
                names.append(st["name"])
            cur["due"] = over
            _write_json(Path(ctx["runtime"]) / SETTINGS_NAME, cur)
            audit(ctx["runtime"], row["login"], "-", "settings", "改了时限：" + "、".join(names), [
                {"field": st["name"], "from": "", "to": json.dumps(over.get(st["id"], "默认"), ensure_ascii=False)}
                for st in (_step_by(cfg, k) for k in p["due"])])
        cfg = load_config(ctx["runtime"])
    return {"ok": True, "stages": [{"id": s["id"], "name": s["name"], "due": _due_of(s),
                                    "default": s["due_default"] if "due_default" in s else _due_of(s), "changed": "due_default" in s}
                                   for s in cfg["stages"]],
            "anchors": [{"id": "date", "name": cfg["noun"] + "当天"}, {"id": "start", "name": "到这一步那天"}]
                       + [{"id": s["id"], "name": "「%s」做完那天" % s["name"]} for s in cfg["stages"]],
            "ahead_days": cfg["ahead_days"]}


def r_audit(ctx, p):
    if not _admin(ctx["row"]):
        raise Refused("只有管理员能看全部改动。", 403)
    days = max(1, min(int(p.get("days") or 7), 366))
    since = (datetime.now() - timedelta(days=days)).isoformat(timespec="seconds")
    with _MU:
        data = load(ctx["runtime"])
    titles = {b["id"]: "%s %s" % (b.get("date"), title_of(ctx["cfg"], b)) for b in data["bookings"]}
    lines = history(ctx["runtime"], None, since)
    return {"ok": True, "lines": [dict(h, who_name=_names(ctx["people"], h.get("who") or ""), title=titles.get(h.get("booking"), ""))
                                  for h in reversed(lines[-500:])]}


# ---------- import (a table exported as CSV) ----------

CN_DAY = re.compile(r"^(?:(\d{4})\s*年)?\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?")
NUM_DAY = re.compile(r"^(\d{4})[./\-年](\d{1,2})[./\-月](\d{1,2})")
MD_DAY = re.compile(r"^(\d{1,2})[./\-](\d{1,2})(?:[./\-](\d{2,4}))?$")


def parse_day(text: str, year: int | None = None) -> str | None:
    s = str(text or "").strip().replace("／", "/").replace("．", ".")
    if not s:
        return None
    y = mth = d = None
    m = NUM_DAY.match(s)
    if m:
        y, mth, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        m = CN_DAY.match(s)
        if m:
            y, mth, d = (int(m.group(1)) if m.group(1) else year), int(m.group(2)), int(m.group(3))
        else:
            m = MD_DAY.match(s)
            if m:
                mth, d = int(m.group(1)), int(m.group(2))
                y = int(m.group(3)) if m.group(3) else year
                if y is not None and y < 100:
                    y += 2000
    if y is None or mth is None:
        return None
    try:
        return date(y, mth, d).isoformat()
    except ValueError:
        return None


def r_import(ctx, p):
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    if not _admin(row):
        raise Refused("只有管理员能导入。", 403)
    text = str(p.get("csv") or "")
    if not text.strip():
        raise Refused("csv 是空的。")
    imp = cfg.get("import") if isinstance(cfg.get("import"), dict) else {}
    cols = {str(k).strip(): str(v) for k, v in (imp.get("columns") or {}).items()}
    for f in cfg["fields"]:
        cols.setdefault(f["label"], f["key"])
    cols.setdefault("日期", "date")
    cols.setdefault("状态", "status")
    cols.setdefault("阶段", "stage")
    cols.setdefault("签单日期", "signed_at")
    for r in cfg["roles"]:                              # a column named as a role: the people in it
        cols.setdefault(r["name"], "role:" + r["id"])
    order = [r["id"] for r in cfg["roles"]]
    field_keys = {f["key"] for f in cfg["fields"]}
    by_login = {str(k).lower(): k for k in people}
    by_name = {str(v.get("name") or "").strip().lower(): k for k, v in people.items() if str(v.get("name") or "").strip()}
    unknown = set()

    def team_of(vals):
        team = []
        for k, v in vals.items():
            if not k.startswith("role:") or k[5:] not in order:
                continue
            for nm in re.split(r"[、,，/&+;；\s]+", re.sub(r"[（(][^）)]*[）)]", " ", v)):   # "X(note)": X
                nm = nm.strip()
                if not nm:
                    continue
                login = by_login.get(nm.lower()) or by_name.get(nm.lower())
                if not login or (people[login].get("status") or "active") != "active":
                    unknown.add(nm[:20])
                    continue
                if not any(m["login"] == login and m["role"] == k[5:] for m in team):
                    team.append({"login": login, "role": k[5:]})
        return sorted(team, key=lambda m: order.index(m["role"]))[:TEAM_MAX]
    tentative = [str(x) for x in (imp.get("tentative") or ["暂定"])]
    year = int(p.get("year") or imp.get("year") or _today(ctx).year)
    default_status = _status(p.get("status") or imp.get("status") or "signed")
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    head_at, head = -1, []
    for i, r in enumerate(rows[:20]):
        keys = [cols.get(c.strip()) for c in r]
        if "date" in keys and sum(1 for k in keys if k) >= 2:
            head_at, head = i, keys
            break
    if head_at < 0:
        raise Refused("找不到表头：要有「日期」一列，以及至少一列%s。" % "、".join(f["label"] for f in cfg["fields"][:4]))
    si = _signs_at(cfg)
    last = len(cfg["stages"]) - 1
    today = _today(ctx)
    new, same, bad, no_year, no_name = [], 0, [], 0, 0
    with _MU:
        data = load(ctx["runtime"])
        have = {(b.get("date"), title_of(cfg, b)) for b in data["bookings"]}
        cur_year = year
        for n, r in enumerate(rows[head_at + 1:head_at + 1 + IMPORT_MAX], start=head_at + 2):
            vals = {head[i]: c.strip() for i, c in enumerate(r) if i < len(head) and head[i] and c.strip()}
            if not vals:
                continue
            raw_day = vals.get("date", "")
            day = parse_day(raw_day, cur_year)
            if day is None:
                if raw_day or any(vals.get(k) for k in cfg["title"]):
                    bad.append({"row": n, "why": "日期看不懂：%s" % raw_day[:20]})
                continue
            fields = {k: v[:FIELD_MAX] for k, v in vals.items() if k in field_keys}
            b = {"id": "b-" + secrets.token_hex(4), "date": day, "fields": fields, "status": default_status,
                 "stage": cfg["stages"][0]["id"], "done": {}, "team": team_of(vals),
                 "created_at": datetime.now().isoformat(timespec="seconds"), "created_by": row["login"], "imported": True}
            if not any(fields.get(k) for k in cfg["title"]):
                if not fields.get(str(cfg.get("where") or "")):
                    bad.append({"row": n, "why": "没有名字"})
                    continue
                no_name += 1                                    # a row with the place but no names: kept, by its place
            if vals.get("status"):
                b["status"] = "tentative" if any(w in vals["status"] for w in tentative) else "signed"
            st = _step_by(cfg, vals["stage"]) if vals.get("stage") else None
            if vals.get("stage") and st is None:                 # said, but not a step: say so rather than guess
                bad.append({"row": n, "why": "阶段看不懂：%s" % vals["stage"][:20]})
                continue
            if (day, title_of(cfg, b)) in have:
                same += 1
                continue
            if st is not None:
                target = _idx(cfg, st["id"])
            elif day < today.isoformat():
                target = last                                   # already held
            elif b["status"] == "signed" and si >= 0:
                target = min(si + 1, last)
            else:
                target = max(si, 0) if si > 0 else 0
            if target > 0:
                status = b["status"]
                _move(cfg, b, target, "")
                b["done"] = {k: None for k in b["done"]}         # done, day unknown
                b["status"] = status                             # as the table says
                signed_at = parse_day(vals.get("signed_at", ""), cur_year) if vals.get("signed_at") else None
                if signed_at and 0 <= si < target:
                    b["done"][cfg["stages"][si]["id"]] = signed_at
            _touch(b, row["login"])
            have.add((day, title_of(cfg, b)))
            new.append(b)
            if parse_day(raw_day) is None:                      # the year was taken as `year`
                no_year += 1
        if not p.get("dry") and new:
            data["bookings"].extend(new)
            made = False
            for b in new:
                if b["team"]:
                    made = ensure_folder(cfg, data, b, ctx["company_path"]) or made
            save(ctx["runtime"], data)
            ctx["folders_changed"] = write_folders(ctx["runtime"], cfg, data) or made
            audit(ctx["runtime"], row["login"], "-", "import", "导入 %d 场（表里已有的 %d 场没动）" % (len(new), same))
            for b in new:
                if b["team"]:
                    audit(ctx["runtime"], row["login"], b["id"], "assign", "导入时按表分给 " + _team_text(people, cfg, b["team"]))
    return {"ok": True, "dry": bool(p.get("dry")), "new": len(new), "existing": same, "bad": bad[:50], "no_year": no_year, "year": year,
            "assigned": sum(1 for b in new if b["team"]), "people_unknown": sorted(unknown)[:50], "no_name": no_name,
            "tentative": sum(1 for b in new if b["status"] == "tentative"),
            "preview": [{"date": b["date"], "title": title_of(cfg, b), "status": STATUS[b["status"]],
                         "stage": cfg["stages"][_idx(cfg, b["stage"])]["name"], "team": _team_text(people, cfg, b["team"]) if b["team"] else ""}
                        for b in new[:200]]}


# ---------- the morning report and reminders ----------

def _when(x: dict) -> str:
    return "加急" if x.get("rush") else ("已过 %d 天" % x["late_days"]) if x["late"] else "今天"


def daily_lines(cfg: dict, runtime: Path, people: dict, today: date | None = None) -> list:
    """For the morning report (daily-report.json packs): what is due today or late, and what comes this week."""
    today = today or date.today()
    with _MU:
        data = load(runtime)
    items = due_items(cfg, data["bookings"], people, today, ahead=0)
    lines = []
    for x in items:
        lines.append("%s %s「%s」%s（%s）" % (_when(x), x["title"], x["label"],
                                          "" if x["who"] else " · 待分配", "、".join(x["who"]) or "还没分人"))
    soon = [b for b in data["bookings"] if not b.get("archived") and b.get("date")
            and 0 <= (date.fromisoformat(b["date"]) - today).days <= cfg["near_days"] and _idx(cfg, b.get("stage")) < len(cfg["stages"]) - 1]
    for b in sorted(soon, key=lambda b: b["date"]):
        cur = _idx(cfg, b.get("stage"))
        lines.append("还有 %d 天：%s %s，在「%s」" % ((date.fromisoformat(b["date"]) - today).days, b["date"][5:], title_of(cfg, b),
                                               cfg["stages"][cur]["name"] if cur >= 0 else "?"))
    return lines or ["今天没有到期的节点。"]


def reminders(cfg: dict, runtime: Path, people: dict, today: date | None = None) -> dict:
    """login -> the chat message with their own due steps today (and late ones), for the people on the bookings."""
    today = today or date.today()
    with _MU:
        data = load(runtime)
    out = {}
    for login in sorted({m["login"] for b in data["bookings"] for m in b.get("team") or []}):
        if (people.get(login, {}).get("status") or "active") != "active":
            continue
        items = due_items(cfg, data["bookings"], people, today, ahead=0, who=login)
        if items:
            out[login] = "⏰ 今天要跟的%s：\n" % cfg["noun"] + "\n".join(
                "· %s %s「%s」%s" % (x["date"][5:] if x["date"] else "", x["title"], x["label"],
                                    "（%s）" % _when(x)) for x in items) + \
                "\n打开 TDH 右栏「今天」可以推进。"
    return out



# ---------- company-schedule-v2: special notes, the preparation table, the day's plan, the meeting sheet, each person's plan ----------
# (the user and the site's admin, 2026-12-04: a booking's special notes say who wrote and who changed each; the two
# tables the site gives its customers made from its templates, counted back from the day; a sheet for the team's
# meetings, a row per booking, as their own spreadsheet; each person's day for the managers.)

NOTE_MAX, NOTES_MAX = 500, 50
DAY_KEYS = ("time", "dur", "item", "detail", "who", "note")


def _plain(v, n: int) -> str:
    return "".join(ch for ch in str(v if v is not None else "") if ch.isprintable() or ch == "\n").strip()[:n]


def _short(t, n: int = 40) -> str:
    t = " ".join(str(t or "").split())
    return t if len(t) <= n else t[:n] + "…"


def _note_text(p: dict) -> str:
    t = "".join(ch for ch in str(p.get("text") or "") if ch.isprintable() or ch == "\n").strip()
    if len(t) > NOTE_MAX:
        raise Refused("一条备注最多 %d 个字。" % NOTE_MAX)
    return t


def _note_view(people: dict, n: dict) -> dict:
    return {"id": n.get("id"), "text": n.get("text") or "", "by": _names(people, n.get("by") or ""), "by_login": n.get("by") or "",
            "at": n.get("at") or "", "edits": [{"by": _names(people, e.get("by") or ""), "at": e.get("at") or ""} for e in n.get("edits") or []]}


def r_note(ctx, p):
    """Write (text), change (note + text) or remove (note + delete) a special note. The people on the booking and the
    admins write and change; a note is removed by whoever wrote it or an admin. Each change is in the audit."""
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    now = datetime.now().isoformat(timespec="seconds")
    changes = None
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        notes = b.setdefault("notes", [])
        nid = str(p.get("note") or "").strip()
        if nid:
            n = next((x for x in notes if x.get("id") == nid), None)
            if n is None:
                raise Refused("没有这条备注。", 404)
            if p.get("delete"):
                if n.get("by") != row["login"] and not _admin(row):
                    raise Refused("只有写这条备注的人和管理员能删。", 403)
                notes.remove(n)
                what = "删了%s写的特殊备注：%s" % (_names(people, n.get("by") or ""), _short(n.get("text")))
            else:
                t = _note_text(p)
                if not t:
                    raise Refused("备注是空的；要删请带 delete: true。")
                if t == n.get("text"):
                    return {"ok": True, "unchanged": True, "notes": [_note_view(people, x) for x in notes]}
                changes = [{"field": "特殊备注", "from": _short(n.get("text")), "to": _short(t)}]
                n["text"] = t
                n.setdefault("edits", []).append({"by": row["login"], "at": now})
                what = "改了%s写的特殊备注" % _names(people, n.get("by") or "")
        else:
            t = _note_text(p)
            if not t:
                raise Refused("备注是空的。")
            if len(notes) >= NOTES_MAX:
                raise Refused("一场最多 %d 条备注。" % NOTES_MAX)
            notes.append({"id": "n-" + secrets.token_hex(3), "text": t, "by": row["login"], "at": now})
            what = "写了特殊备注：" + _short(t)
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "note", what, changes)
    return {"ok": True, "notes": [_note_view(people, x) for x in notes], "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


def _month_start(d: date, n: int) -> date:
    m = d.year * 12 + (d.month - 1) + n
    return date(m // 12, m % 12 + 1, 1)


def prep_view(cfg: dict, b: dict, today: date, people: dict) -> dict | None:
    """The preparation table (plans.prep): its sections counted back from the booking's day. "months": N is the whole
    calendar month N months before the day's month; "days": N the N days before it (0: the day itself). With the ticks
    made on this booking (who, when)."""
    tpl = (cfg.get("plans") or {}).get("prep")
    if not isinstance(tpl, dict) or not tpl.get("sections"):
        return None
    d = _as_day(b.get("date"))
    done = b.get("prep_done") or {}
    out, total, ticked, now = [], 0, 0, -1
    for s in tpl["sections"]:
        if not isinstance(s, dict):
            continue
        start = end = None
        if d and isinstance(s.get("months"), int):
            start, end = _month_start(d, -s["months"]), _month_start(d, -s["months"] + 1) - timedelta(days=1)
        elif d and isinstance(s.get("days"), int):
            start, end = (d, d) if s["days"] <= 0 else (d - timedelta(days=s["days"] + 1), d - timedelta(days=1))
        state = "" if not start else "past" if end < today else "now" if start <= today else "later"
        if state == "now" and now < 0:
            now = len(out)
        items = []
        for it in s.get("items") or []:
            k = str((it or {}).get("id") or "")
            if not k:
                continue
            on = done.get(k) if isinstance(done.get(k), dict) else None
            total += 1
            ticked += bool(on)
            items.append({"id": k, "task": str(it.get("task") or ""), "note": str(it.get("note") or ""), "on": bool(on),
                          "at": (on or {}).get("at", ""), "by": _names(people, (on or {}).get("by", "")) if on else ""})
        out.append({"title": str(s.get("title") or ""), "start": start.isoformat() if start else "", "end": end.isoformat() if end else "",
                    "state": state, "items": items})
    return {"title": str(tpl.get("title") or "筹备时间表"), "cycle": str(tpl.get("cycle") or ""), "foot": str(tpl.get("foot") or ""),
            "sections": out, "now": now, "done": ticked, "total": total}


def r_prep(ctx, p):
    """Tick (or untick, on: false) an item of the preparation table on this booking."""
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    tpl = (cfg.get("plans") or {}).get("prep") or {}
    key = str(p.get("item") or "").strip()
    item = next((it for s in tpl.get("sections") or [] for it in (s.get("items") or []) if isinstance(it, dict) and key in (it.get("id"), it.get("task"))), None)
    if item is None:
        raise Refused("筹备表里没有「%s」这一项。" % key[:20], 400 if tpl else 404)
    on = p.get("on") is not False
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        done = b.setdefault("prep_done", {})
        if bool(done.get(item["id"])) != on:
            if on:
                done[item["id"]] = {"at": _today(ctx).isoformat(), "by": row["login"]}
            else:
                done.pop(item["id"], None)
            _touch(b, row["login"])
            save(ctx["runtime"], data)
            audit(ctx["runtime"], row["login"], b["id"], "prep", ("筹备表勾上「%s」" if on else "筹备表取消「%s」") % item.get("task"))
    return {"ok": True, "prep": prep_view(cfg, b, _today(ctx), people)}


def _clean_day(raw) -> list:
    secs = []
    for sec in (raw if isinstance(raw, list) else [])[:8]:
        if not isinstance(sec, dict):
            continue
        groups = []
        for g in (sec.get("groups") or [])[:20]:
            if not isinstance(g, dict):
                continue
            rows = [{k: _plain(r.get(k), 400 if k in ("detail", "note") else 80) for k in DAY_KEYS}
                    for r in (g.get("rows") or [])[:100] if isinstance(r, dict)]
            groups.append({"title": _plain(g.get("title"), 40), "rows": rows})
        secs.append({"title": _plain(sec.get("title"), 24), "groups": groups})
    return secs


def day_view(cfg: dict, b: dict, people: dict) -> dict | None:
    """The day's plan (plans.day): this booking's own copy once someone changed it, else the template; its contact
    lines filled from the booking (a field, the people in a role, the day) unless written on this booking."""
    tpl = (cfg.get("plans") or {}).get("day")
    if not isinstance(tpl, dict) or not tpl.get("sections"):
        return None
    mine = b.get("day_plan") if isinstance(b.get("day_plan"), dict) else {}
    saved = mine.get("contacts") if isinstance(mine.get("contacts"), dict) else {}
    contacts = []
    for c in tpl.get("contacts") or []:
        label = str((c or {}).get("label") or "")
        if not label:
            continue
        auto = ""
        if c.get("field"):
            auto = str((b.get("fields") or {}).get(c["field"]) or "")
        elif c.get("role"):
            auto = "、".join(_names(people, m["login"]) for m in b.get("team") or [] if m.get("role") == c["role"])
        elif c.get("date"):
            auto = str(b.get("date") or "")
        contacts.append({"label": label, "value": str(saved.get(label, auto)), "auto": auto})
    return {"title": str(tpl.get("title") or "当日流程表"), "from": _idx(cfg, str(tpl.get("from_step") or "")), "contacts": contacts,
            "sections": mine.get("sections") or _clean_day(tpl["sections"]), "edited": bool(mine.get("sections") or saved),
            "by": _names(people, mine.get("by") or "") if mine else "", "at": mine.get("at") or ""}


def r_dayplan(ctx, p):
    """Change the day's plan on this booking: contacts {label: text}, sections (the whole table); reset: back to the
    template. The people on the booking and the admins."""
    cfg, row, people = ctx["cfg"], ctx["row"], ctx["people"]
    tpl = (cfg.get("plans") or {}).get("day")
    if not isinstance(tpl, dict) or not tpl.get("sections"):
        raise Refused("这个站点没有当日流程表的模板（plans.day）。", 404)
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
        changed = []
        if p.get("reset"):
            b.pop("day_plan", None)
            what = "当日流程表恢复成模板"
        else:
            mine = dict(b.get("day_plan") or {})
            labels = {str(c.get("label")) for c in tpl.get("contacts") or [] if isinstance(c, dict)}
            if isinstance(p.get("contacts"), dict):
                mine["contacts"] = {k: _plain(v, 120) for k, v in p["contacts"].items() if k in labels}
            if p.get("sections") is not None:
                secs = _clean_day(p.get("sections"))
                if not secs:
                    raise Refused("sections 要写成 [{title, groups: [{title, rows: [{time, item, …}]}]}]。")
                mine["sections"] = secs
            if p.get("rows") is not None or p.get("add") is not None:
                # company-ext-chain-v1: one row changed where it is (the agent never sends the whole table back)
                secs = _clean_day(mine.get("sections") or tpl["sections"])
                changed = _day_rows(secs, p.get("rows"), p.get("add"))
                mine["sections"] = secs
            mine.update({"by": row["login"], "at": datetime.now().isoformat(timespec="seconds")})
            b["day_plan"] = mine
            what = "改了当日流程表"
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "dayplan", what)
    dv = day_view(cfg, b, people)
    if not p.get("reset") and (p.get("rows") is not None or p.get("add") is not None):
        out = {"ok": True, "changed": changed, "day_plan": dict({k: v for k, v in dv.items() if k not in ("sections", "contacts")},
                                                                 sections=[s.get("title") or "" for s in dv["sections"]])}
        if isinstance(p.get("contacts"), dict):         # the contact lines written in the same call, as they are now
            out["contacts"] = {c["label"]: c["value"] for c in dv["contacts"] if c["label"] in p["contacts"]}
        return out
    return {"ok": True, "day_plan": dv}


def _day_rows(secs: list, rows, add) -> list:
    """Change rows of the day's plan in place. rows: [{section, group, row, item?, set?: {time, dur, item, detail, who,
    note}, delete?}] (item: the row's own 事项 as read, so a row that moved is not changed by mistake); add: [{section,
    group, after?, row: {…}}] (after: the row it comes after, -1: before the first; none: at the end). Every index is a
    row of the table as it was read, whatever else the same call removes or adds. Returns what was changed."""
    def at(x, what):
        try:
            return int(x)
        except (TypeError, ValueError):
            raise Refused("%s 要写序号（从 0 起）。" % what) from None

    def group_of(e):
        if not isinstance(e, dict):
            raise Refused("rows / add 里每一项要写成 {section, group, …}。")
        si, gi = at(e.get("section"), "section"), at(e.get("group"), "group")
        if not 0 <= si < len(secs) or not 0 <= gi < len(secs[si]["groups"]):
            raise Refused("流程表里没有第 %d 段的第 %d 组（都从 0 起）。" % (si, gi))
        return si, gi, secs[si]["groups"][gi]
    out, gone, added = [], set(), {}
    for e in (rows if isinstance(rows, list) else [])[:100]:
        si, gi, g = group_of(e)
        ri = at(e.get("row"), "row")
        if not 0 <= ri < len(g["rows"]):
            raise Refused("「%s」这一组只有 %d 行（row 从 0 起）。" % (g["title"], len(g["rows"])))
        r = g["rows"][ri]
        if e.get("item") is not None and str(e["item"]).strip() != str(r.get("item") or "").strip():
            raise Refused("这一行不是「%s」，是「%s」：先重新读一次流程表。" % (str(e["item"])[:30], str(r.get("item") or "")[:30]), 409)
        if e.get("delete"):
            gone.add((si, gi, ri))
            out.append({"section": si, "group": gi, "row": ri, "deleted": r.get("item") or ""})
            continue
        st = e.get("set") if isinstance(e.get("set"), dict) else {}
        keys = [k for k in st if k in DAY_KEYS]
        if not keys:
            raise Refused("set 里写要改的栏：time、dur、item、detail、who、note。")
        before = {k: r.get(k) or "" for k in keys}
        for k in keys:
            r[k] = _plain(st[k], 400 if k in ("detail", "note") else 80)
        out.append({"section": si, "group": gi, "row": ri, "item": r.get("item") or "", "from": before, "to": {k: r[k] for k in keys}})
    for e in (add if isinstance(add, list) else [])[:50]:
        si, gi, g = group_of(e)
        raw = e.get("row") if isinstance(e.get("row"), dict) else {}
        new = {k: _plain(raw.get(k), 400 if k in ("detail", "note") else 80) for k in DAY_KEYS}
        if not new["item"]:
            raise Refused("新加的一行要写 item（做什么）。")
        n = len(g["rows"])
        after = n - 1 if e.get("after") is None else max(-1, min(n - 1, at(e.get("after"), "after")))
        added.setdefault((si, gi), {}).setdefault(after, []).append(new)
        out.append({"section": si, "group": gi, "after": after, "added": new["item"]})
    # every index above is a row as it was read: the rows taken out and the rows put in are placed in one pass
    for si, sec in enumerate(secs):
        for gi, g in enumerate(sec["groups"]):
            ins = added.get((si, gi), {})
            if not ins and not any(k[:2] == (si, gi) for k in gone):
                continue
            rows_ = list(ins.get(-1, []))
            for ri, r in enumerate(g["rows"]):
                if (si, gi, ri) not in gone:
                    rows_.append(r)
                rows_.extend(ins.get(ri, []))
            if len(rows_) > 100:
                raise Refused("一组最多 100 行。")
            g["rows"] = rows_
    if not out:
        raise Refused("rows 或 add 里没有要改的。")
    return out


def r_sheet(ctx, p):
    """The meeting sheet: a row per booking under way (not archived, not at the last step), by day; only the bookings
    this person sees (every one for an admin), so someone on none gets an empty sheet."""
    cfg, row, people, today = ctx["cfg"], ctx["row"], ctx["people"], _today(ctx)
    with _MU:
        data = load(ctx["runtime"])
    last = len(cfg["stages"]) - 1
    mine = sorted((b for b in data["bookings"] if sees(row, b) and not b.get("archived") and _idx(cfg, b.get("stage")) < last),
                  key=lambda b: (b.get("date") or "", title_of(cfg, b)))
    if p.get("from"):
        mine = [b for b in mine if (b.get("date") or "") >= str(p["from"])]
    if p.get("to"):
        mine = [b for b in mine if (b.get("date") or "9999") <= str(p["to"])]
    q = str(p.get("q") or "").strip()
    if q:
        mine = [b for b in mine if q in title_of(cfg, b) or q in str((b.get("fields") or {}).get(str(cfg.get("where") or "")) or "")]
    cols = cfg["sheet"]["columns"]
    rows = []
    for b in mine:
        v = view(cfg, b, row, people, today, ctx["company"])
        cells = []
        for c in cols:
            f = c["from"]
            if f == "date":
                val = b.get("date") or ""
            elif f == "stage":
                val = v["stage_name"]
            elif f == "state":
                val = "\n".join(x for x in (v["stage_name"], str((b.get("fields") or {}).get("note") or "")) if x)
            elif f == "status":
                val = STATUS.get(b.get("status") or "tentative", "")
            elif f == "notes":
                val = "\n".join(str(n.get("text") or "") for n in b.get("notes") or [])
            elif f.startswith("field:"):
                val = str(v["fields"].get(f[6:]) or "")
            else:
                val = "、".join(_names(people, m["login"]) for m in b.get("team") or [] if m.get("role") == f[5:])
            cells.append(val)
        rows.append({"id": b["id"], "cells": cells, "days_left": v["days_left"], "rush": v["rush"], "status": b.get("status") or "tentative"})
    return {"ok": True, "title": cfg["sheet"]["title"], "columns": [{"label": c["label"], "from": c["from"], "tone": c["tone"], "width": c["width"]} for c in cols],
            "rows": rows, "day": today.isoformat()}


def r_plan(ctx, p):
    """Admins: each person's work, for the managers (每人每天的工作计划): the bookings in hand, and the steps due —
    what 今天要做的 shows them (days: what is due by today + days instead)."""
    cfg, row, people, today = ctx["cfg"], ctx["row"], ctx["people"], _today(ctx)
    if not _admin(row):
        raise Refused("只有管理员能看每个人的工作计划。", 403)
    ahead = None
    if p.get("days") is not None:
        try:
            ahead = max(0, min(int(p.get("days")), 31))
        except (TypeError, ValueError):
            raise Refused("days 要写数字。")
    with _MU:
        data = load(ctx["runtime"])
    last = len(cfg["stages"]) - 1
    live = [b for b in data["bookings"] if not b.get("archived")]
    roles = {r["id"]: r["name"] for r in cfg["roles"]}
    out = []
    who = str(p.get("who") or "").strip()
    if who and who not in people:
        who = next((k for k, v in people.items() if str(v.get("name") or "") == who), who)
    for login, pr in people.items():
        if (pr.get("status") or "active") != "active" or (who and login != who):
            continue
        on = [b for b in live if any(m.get("login") == login for m in b.get("team") or [])]
        open_ = sorted((b for b in on if _idx(cfg, b.get("stage")) < last), key=lambda b: (b.get("date") or "", title_of(cfg, b)))
        items = due_items(cfg, on, people, today, ahead=ahead, who=login)
        out.append({"login": login, "name": _names(people, login), "role": pr.get("role") or "", "dept": pr.get("dept") or "",
                    "count": len(open_), "late": sum(1 for x in items if x["late"]), "today": sum(1 for x in items if x["today"]),
                    "items": [{k: x[k] for k in ("booking", "title", "date", "step", "step_name", "label", "due", "late", "late_days", "today", "rush")} for x in items],
                    "bookings": [{"id": b["id"], "date": b.get("date"), "title": title_of(cfg, b),
                                  "stage": cfg["stages"][_idx(cfg, b.get("stage"))]["name"] if _idx(cfg, b.get("stage")) >= 0 else "",
                                  "roles": [roles.get(m.get("role"), m.get("role")) for m in b.get("team") or [] if m.get("login") == login]} for b in open_]})
    out.sort(key=lambda x: (-x["count"], x["name"].lower()))
    if p.get("brief"):
        out = [{k: x[k] for k in ("login", "name", "count", "late", "today")} for x in out]
    return {"ok": True, "day": today.isoformat(), "people": out}

ROUTES = {
    "config": r_config, "list": r_list, "get": r_get, "find": r_find, "today": r_today, "create": r_create,
    "update": r_update, "advance": r_advance, "assign": r_assign, "archive": r_archive, "audit": r_audit, "import": r_import,
    "check": r_check, "settings": r_settings,
    "note": r_note, "prep": r_prep, "dayplan": r_dayplan, "sheet": r_sheet, "plan": r_plan,
}
WRITES = {"create", "update", "advance", "assign", "archive", "import", "note", "prep", "dayplan"}


def handle(route: str, payload: dict, row: dict, people: dict, runtime: Path, company: Path | str | None,
           today: date | None = None) -> tuple:
    """(status, body, ctx). ctx["folders_changed"]: secure-folders.ps1 must run (people-api.py does)."""
    ctx = {"row": row, "people": people, "runtime": Path(runtime), "today": today,
           "company": str(company or "").replace("\\", "/"), "company_path": Path(company) if company else None}
    cfg = load_config(runtime)
    if not cfg:
        return 404, {"ok": False, "error": "这个站点没有开档期（runtime/schedule.json）。"}, ctx
    ctx["cfg"] = cfg
    fn = ROUTES.get(str(route or "").strip("/"))
    if fn is None:
        return 404, {"ok": False, "error": "没有这个功能：%s（可用：%s）" % (route, "、".join(ROUTES))}, ctx
    p = payload if isinstance(payload, dict) else {}
    try:
        return 200, fn(ctx, p), ctx
    except Refused as exc:
        return exc.status, dict({"ok": False, "error": str(exc)}, **exc.extra), ctx
    except (ValueError, TypeError, KeyError) as exc:
        return 400, {"ok": False, "error": "参数不对：%s" % str(exc)[:200]}, ctx


def log_line(login: str, route: str, payload: dict, status: int) -> str:
    """Who asked what of which booking; never a field's value (the audit file has what changed)."""
    p = payload if isinstance(payload, dict) else {}
    target = str(p.get("id") or "-")[:12] if ID_RE.match(str(p.get("id") or "")) else ("name" if (p.get("q") or p.get("id")) else "-")
    return "%s %s %s %s %s" % (time.strftime("%Y-%m-%dT%H:%M:%S"), login, route, target, status)
