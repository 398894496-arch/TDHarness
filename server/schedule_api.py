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
   "title": ["a", "b"], "join": "&",     the fields that make a booking's name
   "where": "place",                     the field shown beside the date
   "fields": [{"key": "a", "label": "甲方"}, {"key": "tel", "label": "电话", "contact": true}, ...],
   "stages": [{"id": "ask", "name": "咨询"},
              {"id": "sign", "name": "签单", "signs": true},            done: the booking is signed
              {"id": "draft", "name": "出稿", "folder": "出稿",           a subfolder in the booking's folder
               "due": {"from": "sign", "days": 7}},                     7 days after sign was done
              {"id": "make", "name": "制作", "due": {"from": "date", "days": -30, "start": true, "label": "开始制作"}},
                                                                        start: the step must be reached by then
              {"id": "done", "name": "完成"}],                          the last step: the booking is over
   "assist": {"draft": "请按 xx 技能为这一场出稿：……"},               a step's 「让助手做」 (the words the session starts with)
   "roles": [{"id": "lead", "name": "主负责"}, ...],
   "near_days": 7, "warn_before": "make",                           near and not yet at this step: yellow
   "ahead_days": 7,                                                 今天要做的 lists what is due this far ahead
   "folder_root": "_schedule", "remind_hour": 9,                     each person's due steps in the chat, from 9:00
   "import": {"columns": {"日期": "date", "甲方": "a", "状态": "status"}, "tentative": ["暂定"]}}

POST /company/ext/schedule/<route> with the person's desk token:
  config   {}                                   steps, fields, roles, the words; who I am; the people (admins)
  list     {rev?}                               the bookings I see (+ unassigned for admins); {same: true} if rev is current
  get      {id}                                 one booking with its history
  find     {q, date?}                           bookings whose name has q (the agent: "把甲乙推进到出稿")
  today    {}                                   my due steps (overdue and today first)
  create   {date, fields, status?, signed?, stage?, at?, team?}      team: admins only; anyone else is put on it as lead
  update   {id, date?, status?, fields?}
  advance  {id, to?, from?, at?, back?}         to: a step (default the next); from: only if still at that step
  assign   {id, team: [{login, role}]}          admins only
  archive  {id, archived?}                      admins only
  audit    {days?}                              admins only: every change of the last days
  import   {csv, dry?, year?, status?}          admins only: a table exported as CSV (a header row the config maps)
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
    fields = [dict(f, key=str(f["key"]), label=str(f.get("label") or f["key"])) for f in raw.get("fields") or []
              if isinstance(f, dict) and re.match(r"^[a-z][a-z0-9_]{0,23}$", str(f.get("key") or ""))]
    roles = [dict(r, id=str(r["id"]), name=str(r.get("name") or r["id"])) for r in raw.get("roles") or []
             if isinstance(r, dict) and STEP_RE.match(str(r.get("id") or ""))] or [{"id": "lead", "name": "负责"}]
    root = str(raw.get("folder_root") or "_schedule")
    cfg = dict(raw)
    cfg.update({
        "noun": str(raw.get("noun") or "场次"),
        "stages": stages, "fields": fields, "roles": roles,
        "title": [k for k in (raw.get("title") or []) if any(f["key"] == k for f in fields)] or [f["key"] for f in fields[:1]],
        "join": str(raw.get("join") if raw.get("join") is not None else " "),
        "near_days": int(raw.get("near_days") or 7),
        "ahead_days": int(raw.get("ahead_days") or 7),
        "folder_root": root if ROOT_RE.match(root) else "_schedule",
        "assist": raw.get("assist") if isinstance(raw.get("assist"), dict) else {},
    })
    return cfg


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
    f = b.get("fields") or {}
    parts = [str(f.get(k) or "").strip() for k in cfg["title"]]
    return cfg["join"].join(p for p in parts if p) or "（未命名）"


def _anchor(cfg: dict, b: dict, frm: str) -> date | None:
    if frm == "date":
        v = b.get("date")
    else:
        v = (b.get("done") or {}).get(frm)
    try:
        return date.fromisoformat(str(v)) if v else None
    except ValueError:
        return None


def steps_of(cfg: dict, b: dict, today: date) -> list:
    """Each step: done (with its day when known), now (the step being worked on), todo; and its due day. Steps are due
    only once the booking is signed (past the signing step): an enquiry has nothing late."""
    cur = _idx(cfg, b.get("stage"))
    si = _signs_at(cfg)
    signed = si < 0 or cur > si
    out = []
    for i, s in enumerate(cfg["stages"]):
        state = "done" if i < cur else ("now" if i == cur else "todo")
        row = {"id": s["id"], "name": s["name"], "state": state, "done_at": (b.get("done") or {}).get(s["id"]) if i < cur else None}
        due = s.get("due") if isinstance(s.get("due"), dict) else None
        if due:
            a = _anchor(cfg, b, str(due.get("from") or "date"))
            if a is not None:
                d = a + timedelta(days=int(due.get("days") or 0))
                row["due"] = d.isoformat()
                row["due_label"] = str(due.get("label") or s["name"])
                met = i <= cur if due.get("start") else i < cur
                row["open"] = signed and not met and cur < len(cfg["stages"]) - 1 and not b.get("archived")
                row["late"] = row["open"] and d < today
        out.append(row)
    return out


def _names(people: dict, login: str) -> str:
    return str((people.get(login) or {}).get("name") or login)


def view(cfg: dict, b: dict, row: dict, people: dict, today: date, company: str = "") -> dict:
    cur = _idx(cfg, b.get("stage"))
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
        "fields": fields, "steps": steps_of(cfg, b, today),
        "team": [{"login": m["login"], "name": _names(people, m["login"]), "role": m.get("role") or "",
                  "role_name": roles.get(m.get("role") or "", m.get("role") or "")} for m in b.get("team") or []],
        "near": near, "warn": near and warn_at >= 0 and cur < warn_at,
        "folder": folder, "folder_name": b.get("folder") or "",
        "mine": _on(row, b), "can_edit": sees(row, b), "can_assign": _admin(row),
        "updated_at": b.get("updated_at") or "", "updated_by": _names(people, b.get("updated_by") or "") if b.get("updated_by") else "",
        "assist_text": assist_text(cfg, b, b.get("stage") or "", company) if sees(row, b) and cur < last else "",
    }


def due_items(cfg: dict, bookings: list, people: dict, today: date, ahead: int | None = None, who: str | None = None) -> list:
    """Open steps due by today + ahead (overdue first, then by day): what 今天要做的 lists."""
    ahead = cfg["ahead_days"] if ahead is None else ahead
    limit = today + timedelta(days=ahead)
    out = []
    for b in bookings:
        if b.get("archived") or (who and not any(m.get("login") == who for m in b.get("team") or [])):
            continue
        team = sorted(b.get("team") or [], key=lambda m: 0 if m.get("role") == cfg["roles"][0]["id"] else 1)
        for s in steps_of(cfg, b, today):
            if not s.get("open") or s["due"] > limit.isoformat():
                continue
            d = date.fromisoformat(s["due"])
            out.append({"booking": b["id"], "title": title_of(cfg, b), "date": b.get("date"), "step": s["id"],
                        "step_name": s["name"], "label": s["due_label"], "due": s["due"], "late_days": max(0, (today - d).days),
                        "today": d == today, "late": d < today, "who": [_names(people, m["login"]) for m in team],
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
    out = {"ok": True, "noun": cfg["noun"], "fields": [{"key": f["key"], "label": f["label"], "contact": bool(f.get("contact"))} for f in cfg["fields"]],
           "stages": [{"id": s["id"], "name": s["name"], "signs": bool(s.get("signs")), "folder": s.get("folder") or "",
                       "due": s.get("due") if isinstance(s.get("due"), dict) else None, "assist": s["id"] in cfg["assist"]}
                      for s in cfg["stages"]],
           "roles": cfg["roles"], "where": cfg.get("where") or "", "title": cfg["title"], "near_days": cfg["near_days"],
           "warn_before": str(cfg.get("warn_before") or ""),
           "me": {"login": row.get("login"), "admin": _admin(row)}, "status": STATUS}
    if _admin(row):
        out["people"] = [{"login": k, "name": _names(ctx["people"], k), "role": v.get("role")}
                         for k, v in sorted(ctx["people"].items()) if (v.get("status") or "active") == "active"]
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
    out = {"ok": True, "rev": data["rev"], "day": today.isoformat(), "bookings": views,
           "due": _with_assist(cfg, due_items(cfg, mine, ctx["people"], today), mine, ctx["company"]), "admin": _admin(row)}
    if _admin(row):
        # 待分配: nobody on it yet, still to come (new bookings and enquiries; an imported past one is not).
        out["unassigned"] = [v["id"] for v in views if not v["team"] and not v["archived"] and not v["complete"]
                             and (v["days_left"] is None or v["days_left"] >= -1)]
    return out


def r_get(ctx, p):
    cfg, row = ctx["cfg"], ctx["row"]
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"), str(p.get("date") or ""))
    v = view(cfg, b, row, ctx["people"], _today(ctx), ctx["company"])
    lines = history(ctx["runtime"], b["id"])[-HISTORY_MAX:]
    v["history"] = [{"at": h.get("at"), "who": _names(ctx["people"], h.get("who") or ""), "do": h.get("do"), "what": h.get("what"),
                     "changes": h.get("changes") or []} for h in reversed(lines)]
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
    return {"ok": True, "bookings": [view(cfg, b, row, ctx["people"], _today(ctx), ctx["company"]) for b in hits[:30]]}


def r_today(ctx, p):
    cfg, row, today = ctx["cfg"], ctx["row"], _today(ctx)
    with _MU:
        data = load(ctx["runtime"])
    items = due_items(cfg, [b for b in data["bookings"] if sees(row, b)], ctx["people"], today,
                      ahead=int(p.get("ahead") if p.get("ahead") is not None else cfg["ahead_days"]),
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
            if not p.get("back"):
                raise Refused("「%s」在「%s」之前；要退回去请带 back: true。" % (cfg["stages"][target]["name"], cfg["stages"][cur]["name"]))
            for i in range(target, len(cfg["stages"])):
                (b.get("done") or {}).pop(cfg["stages"][i]["id"], None)
            b["stage"] = cfg["stages"][target]["id"]
            what = "退回到「%s」（原来在「%s」）" % (cfg["stages"][target]["name"], cfg["stages"][cur]["name"])
        else:
            _move(cfg, b, target, at)
            passed = [cfg["stages"][i]["name"] for i in range(cur, target)]
            what = "「%s」做完，到「%s」" % ("」「".join(passed), cfg["stages"][target]["name"])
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
    if not _admin(row):
        raise Refused("只有管理员能归档。", 403)
    on = p.get("archived") is not False
    with _MU:
        data = load(ctx["runtime"])
        b = _find(cfg, data, row, p.get("id") or p.get("q"))
        if bool(b.get("archived")) == on:
            return {"ok": True, "unchanged": True}
        b["archived"] = on
        _touch(b, row["login"])
        save(ctx["runtime"], data)
        audit(ctx["runtime"], row["login"], b["id"], "archive", "归档" if on else "取消归档")
    return {"ok": True, "booking": view(cfg, b, row, people, _today(ctx), ctx["company"])}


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
    new, same, bad, no_year = [], 0, [], 0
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
            fields = {k: v[:FIELD_MAX] for k, v in vals.items() if k not in ("date", "status", "stage")}
            b = {"id": "b-" + secrets.token_hex(4), "date": day, "fields": fields, "status": default_status,
                 "stage": cfg["stages"][0]["id"], "done": {}, "team": [], "created_at": datetime.now().isoformat(timespec="seconds"),
                 "created_by": row["login"], "imported": True}
            if not any(fields.get(k) for k in cfg["title"]):
                bad.append({"row": n, "why": "没有名字"})
                continue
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
            _touch(b, row["login"])
            have.add((day, title_of(cfg, b)))
            new.append(b)
            if parse_day(raw_day) is None:                      # the year was taken as `year`
                no_year += 1
        if not p.get("dry") and new:
            data["bookings"].extend(new)
            save(ctx["runtime"], data)
            audit(ctx["runtime"], row["login"], "-", "import", "导入 %d 场（表里已有的 %d 场没动）" % (len(new), same))
    return {"ok": True, "dry": bool(p.get("dry")), "new": len(new), "existing": same, "bad": bad[:50], "no_year": no_year, "year": year,
            "tentative": sum(1 for b in new if b["status"] == "tentative"),
            "preview": [{"date": b["date"], "title": title_of(cfg, b), "status": STATUS[b["status"]],
                         "stage": cfg["stages"][_idx(cfg, b["stage"])]["name"]} for b in new[:200]]}


# ---------- the morning report and reminders ----------

def daily_lines(cfg: dict, runtime: Path, people: dict, today: date | None = None) -> list:
    """For the morning report (daily-report.json packs): what is due today or late, and what comes this week."""
    today = today or date.today()
    with _MU:
        data = load(runtime)
    items = due_items(cfg, data["bookings"], people, today, ahead=0)
    lines = []
    for x in items:
        lines.append("%s %s「%s」%s（%s）" % ("已过 %d 天" % x["late_days"] if x["late"] else "今天", x["title"], x["label"],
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
                                    "（已过 %d 天）" % x["late_days"] if x["late"] else "（今天）") for x in items) + \
                "\n打开 TDH 右栏「今天」可以推进。"
    return out


ROUTES = {
    "config": r_config, "list": r_list, "get": r_get, "find": r_find, "today": r_today, "create": r_create,
    "update": r_update, "advance": r_advance, "assign": r_assign, "archive": r_archive, "audit": r_audit, "import": r_import,
}
WRITES = {"create", "update", "advance", "assign", "archive", "import"}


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
