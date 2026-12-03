"""Task cards: who asked for what, who does it, what was handed in, and which
chat sessions worked on it.

One JSON file holds every card. The people service owns the lock and the
roster; this module owns the rules. Nothing here starts a model or touches a
desk: a card only records, and the agent reads it through the desk's
task_card tool.

Life of a card:  待提交 --submit--> 待审批 --verdict--> 已通过 (archived)
                    ^                    |         \\--> 未通过 --submit--> 待审批
                    \\---- withdraw -----/
Only the issuer and the assignee see a card (company-ticket-p2p-v1); the issuer approves it.
The issuer (or an admin) can also set a due time, hand the card to someone else,
or cancel it (已作废, archived, with a reason); anyone who sees a card can comment.
collect_notices() says who should be told what (due soon, overdue), once each per day.
"""
from __future__ import annotations

import base64
import hashlib
import json
import mimetypes
import os
import re
import shutil
import time
from datetime import datetime, timedelta
from pathlib import Path

TITLE_MAX = 80
TEXT_MAX = 20000
FILE_MAX = 12 * 1024 * 1024
FILES_PER_CARD = 60
FOLDER_SCAN_MAX = 40
EVENTS_MAX = 80
SESSION_RE = re.compile(r"^session-[A-Za-z0-9._-]{1,128}$")
OPEN_STATES = ("待提交", "未通过")
REVIEW_STATES = ("待审批",)
STATES = ("待提交", "待审批", "已通过", "未通过", "已作废")
CLOSED_STATES = ("已通过", "已作废")
COMMENT_MAX = 2000
COMMENTS_MAX = 200
SOON_MS = 24 * 3600 * 1000
HOUR_MS = 3600 * 1000


def parse_due(value) -> int:
    """Due time in ms. Accepts ms, 'YYYY-MM-DD' (end of that day, server local time),
    'YYYY-MM-DD HH:MM'; empty clears it. Anything else is refused."""
    if value in (None, "", 0):
        return 0
    if isinstance(value, (int, float)):
        if value < 1e12:                 # seconds, or nonsense: would read as 1970 and be overdue at once
            raise Refused("due")
        return int(value)
    text = str(value).strip().replace("T", " ")
    for fmt, end in (("%Y-%m-%d %H:%M", False), ("%Y-%m-%d", True)):
        try:
            d = datetime.strptime(text, fmt)
        except ValueError:
            continue
        if end:
            d = d + timedelta(hours=23, minutes=59, seconds=59)
        return int(d.timestamp() * 1000)
    raise Refused("due")


class Refused(Exception):
    """A request the rules do not allow; the message is the error code."""


class BoardUnreadable(Refused):
    """The board file exists but cannot be read. Nothing may be written over it:
    an empty board saved back would erase every card."""


def now_ms() -> int:
    return int(time.time() * 1000)


def new_id(title: str, actor: str, to: str) -> str:
    raw = "%s|%s|%s|%d|%s" % (title, actor, to, now_ms(), os.urandom(4).hex())
    return "tk-" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:10]


def clean_text(value, limit: int = TEXT_MAX) -> str:
    text = str(value or "").replace("\r\n", "\n")
    text = "".join(ch for ch in text if ch == "\n" or ch == "\t" or ch.isprintable())
    return text.strip()[:limit]


def clean_name(value) -> str:
    """A file name safe to create on Windows and to show back."""
    name = Path(str(value or "")).name
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip(" .")
    return name[:160] or "file"


class Board:
    def __init__(self, path: Path, company: Path):
        self.path = path
        self.company = company
        self.files_root = company / "_control" / "tickets"

    # -- storage -----------------------------------------------------------
    def load(self) -> dict:
        """The board, or an empty one when there is no file yet. A file that is
        there but unreadable raises: returning an empty board would let the next
        change save it over every card."""
        if not self.path.exists():
            return {"tickets": []}
        try:
            data = json.loads(self.path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            raise BoardUnreadable("board-unreadable")
        if not isinstance(data, dict) or not isinstance(data.get("tickets"), list):
            raise BoardUnreadable("board-unreadable")
        return data

    def save(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if self.path.is_file():
            # The last good board, for when the live one is damaged by hand or disk.
            shutil.copy2(self.path, self.path.with_suffix(".bak"))
        os.replace(tmp, self.path)

    # -- who may see / do what ---------------------------------------------
    # company-ticket-p2p-v1: a card is between the one who issued it and the one who does it, and
    # nobody else, whatever their role (2026-11-19: an admin saw a card sent to someone else; the rule
    # was "admins see every card, a director sees the dept's"). Roles still decide who may issue to whom.
    @staticmethod
    def can_see(who: dict, card: dict) -> bool:
        login = who.get("login")
        return bool(login) and (card.get("to") == login or card.get("from") == login)

    @staticmethod
    def can_review(who: dict, card: dict) -> bool:
        """The issuer approves. A card someone gave themselves is their own to-do: nobody else
        sees it, so they close it themselves."""
        return bool(who.get("login")) and card.get("from") == who.get("login")

    @staticmethod
    def may_issue(who: dict, target: dict) -> bool:
        if target.get("status") == "disabled":
            return False
        if target.get("login") == who.get("login"):
            return True
        role = who.get("role")
        if role == "admin":
            return True
        if role == "director":
            return target.get("dept") == who.get("dept") and target.get("role") != "admin"
        return False

    # -- views ---------------------------------------------------------------
    def task_folder(self, people: dict, card: dict) -> Path | None:
        who = people.get(card.get("to") or "")
        personal = str((who or {}).get("personal") or "").strip()
        if not personal:
            return None
        return Path(personal.replace("\\", "/")) / "tasks" / card["id"]

    def folder_files(self, people: dict, card: dict) -> list:
        folder = self.task_folder(people, card)
        if folder is None or not folder.is_dir():
            return []
        rows = []
        try:
            entries = sorted(folder.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True)
        except OSError:
            return []
        for f in entries[:FOLDER_SCAN_MAX]:
            if not f.is_file() or f.name.startswith("."):
                continue
            rel = self.rel(f)
            if rel is None:
                continue
            st = f.stat()
            rows.append({"name": f.name, "path": rel, "kind": "任务文件夹", "size": st.st_size,
                         "meta": size_text(st.st_size) + " · 任务文件夹", "at": int(st.st_mtime * 1000)})
        return rows

    def view(self, card: dict, who: dict, people: dict) -> dict:
        t = dict(card)
        official = bool(t.get("archived"))
        t["archived"] = official or who.get("login") in (t.get("hidden_by") or [])
        t["archive_locked"] = official
        listed = {f.get("path") for f in t.get("files") or []}
        extra = [f for f in self.folder_files(people, card) if f["path"] not in listed]
        t["files"] = list(t.get("files") or []) + extra
        folder = self.task_folder(people, card)
        t["folder"] = str(folder).replace("\\", "/") if folder is not None else ""
        t["sessionIds"] = [s.get("id") for s in t.get("sessions") or [] if s.get("id")]
        t["may"] = self.abilities(who, card)
        due = int(t.get("due") or 0)
        t["overdue"] = bool(due) and t.get("state") in OPEN_STATES and now_ms() > due
        t.setdefault("comments", [])
        t.pop("hidden_by", None)
        t.pop("reminded", None)
        return t

    def abilities(self, who: dict, card: dict) -> dict:
        login = who.get("login")
        role = who.get("role")
        state = card.get("state")
        # Only the assignee writes the report and hands it in; an admin does not
        # hand in someone else's work (and then approve it).
        mine = card.get("to") == login
        issuer = card.get("from") == login or role == "admin"
        live = state not in CLOSED_STATES
        return {
            "set_due": issuer and live,
            "reassign": issuer and state in OPEN_STATES,
            "cancel": issuer and live,
            "comment": True,
            "edit_assignment": issuer and state in OPEN_STATES,
            "edit_summary": mine and state in OPEN_STATES,
            "submit": mine and state in OPEN_STATES,
            "withdraw": mine and state in ("待审批", "未通过"),
            "review": state in REVIEW_STATES and self.can_review(who, card),
            "files": (mine or issuer) and state in OPEN_STATES,
            "archive_all": issuer,
        }

    def visible(self, who: dict, people: dict) -> list:
        rows = [c for c in self.load()["tickets"] if self.can_see(who, c)]
        rows.sort(key=lambda c: -int(c.get("updated_at") or c.get("created_at") or 0))
        return [self.view(c, who, people) for c in rows]

    def owner_of(self, people: dict, rel: str) -> dict | None:
        """The person whose own folder holds rel: their personal folder, or their
        personal memory under content/emp-<login>."""
        parts = rel.split("/")
        for p in people.values():
            personal = str((p or {}).get("personal") or "").strip()
            if personal:
                mine = self.rel(Path(personal.replace("\\", "/")))
                if mine and (rel == mine or rel.startswith(mine + "/")):
                    return p
        name = ""
        if parts[0].startswith("emp-"):
            name = parts[0][4:]
        elif parts[0] == "content" and len(parts) > 2 and parts[1].startswith("emp-"):
            name = parts[1][4:]
        if name:
            return people.get(name) or {"login": name, "dept": None}
        return None

    def may_read(self, who: dict, people: dict, rel: str) -> bool:
        """Who may open a company-share path, the same table secure-folders.ps1
        writes into NTFS (docs/SERVER.md, Who opens which folder). The people
        service reads with the server's rights, so a card must not reach further
        than the person asking could on the share."""
        role = who.get("role")
        if role == "admin":
            return True
        parts = rel.split("/")
        top = parts[0]
        if top == "_office":
            return False
        if top == "_handbook" and len(parts) > 3 and parts[1] == "_people":
            # company-kb-people-v1: a folder for named people opens to the readers in its readers.json only.
            try:
                j = json.loads((self.company / "_handbook" / "_people" / parts[2] / "readers.json").read_text(encoding="utf-8"))
                return who.get("login") in [str(x) for x in (j.get("readers") or [])]
            except (OSError, ValueError, AttributeError):
                return False
        if top == "_handbook" and len(parts) > 2 and parts[1] != "_company":
            return parts[1] == who.get("dept")
        # company-schedule-v1: a booking's folder opens to the people on it only (runtime/schedule-folders.json, the
        # list secure-folders.ps1 writes into NTFS; the runtime folder is beside the tickets file).
        try:
            m = json.loads((self.path.parent / "schedule-folders.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            m = None
        if isinstance(m, dict) and top == str(m.get("root") or "_schedule"):
            return len(parts) < 2 or who.get("login") in ((m.get("folders") or {}).get(parts[1]) or [])
        if top == "_control" and len(parts) > 2 and parts[1] == "tickets":
            try:
                return self.can_see(who, self.find(self.load()["tickets"], parts[2]))
            except Refused:
                return False
        owner = self.owner_of(people, rel)
        if owner is not None:
            if owner.get("login") == who.get("login"):
                return True
            return role == "director" and owner.get("dept") is not None and owner.get("dept") == who.get("dept")
        return True

    def on_card_area(self, people: dict, card: dict, rel: str) -> bool:
        """The card's own task folder and its upload folder."""
        areas = [self.rel(self.files_root / card["id"])]
        folder = self.task_folder(people, card)
        if folder is not None:
            areas.append(self.rel(folder))
        return any(a and (rel == a or rel.startswith(a + "/")) for a in areas)

    def rel(self, path: Path) -> str | None:
        try:
            return path.resolve().relative_to(self.company.resolve()).as_posix()
        except (OSError, ValueError):
            return None

    # -- changes -------------------------------------------------------------
    def apply(self, action: str, who: dict, people: dict, body: dict) -> dict:
        """Run one action. Returns {"ticket": id?, "card": view?, ...extra}."""
        data = self.load()
        cards = data["tickets"]
        login = who.get("login") or ""

        if action == "issue":
            target = people.get(str(body.get("to") or login))
            if target is None:
                raise Refused("no-such-person")
            if not self.may_issue(who, target):
                raise Refused("issue-role")
            title = clean_text(body.get("title"), TITLE_MAX)
            if not title:
                raise Refused("title")
            card = {
                "id": new_id(title, login, target["login"]),
                "title": title,
                "from": login,
                "to": target["login"],
                "dept": target.get("dept") or "",
                "state": "待提交",
                "assignment": clean_text(body.get("assignment")) or title,
                "summary": "",
                "files": [],
                "sessions": [],
                "archived": False,
                "hidden_by": [],
                "created_at": now_ms(),
                "due": parse_due(body.get("due")),
                "comments": [],
                "events": [],
            }
            self.event(card, login, "下达给 " + target["login"] if target["login"] != login else "新建")
            cards.append(card)
            folder = self.task_folder(people, card)
            if folder is not None:
                try:
                    folder.mkdir(parents=True, exist_ok=True)
                except OSError:
                    pass
            self.save(data)
            return {"ticket": card["id"], "card": self.view(card, who, people)}

        card = self.find(cards, body.get("ticket"))
        if not self.can_see(who, card):
            raise Refused("ticket-missing")
        may = self.abilities(who, card)
        out: dict = {"ticket": card["id"]}

        if action == "rename":
            if not may["edit_assignment"]:
                raise Refused("rename-role")
            title = clean_text(body.get("title"), TITLE_MAX)
            if not title:
                raise Refused("title")
            self.event(card, login, "改名为「%s」" % title)
            card["title"] = title
        elif action == "edit":
            changed = False
            if "assignment" in body:
                if not may["edit_assignment"]:
                    raise Refused("assignment-locked")
                card["assignment"] = clean_text(body.get("assignment"))
                changed = True
            if "summary" in body:
                if not may["edit_summary"]:
                    raise Refused("summary-locked")
                card["summary"] = clean_text(body.get("summary"))
                changed = True
            if not changed:
                raise Refused("edit-empty")
        elif action == "submit":
            if not may["submit"]:
                raise Refused("submit-role")
            if "summary" in body:
                card["summary"] = clean_text(body.get("summary"))
            if not card.get("summary"):
                raise Refused("summary-empty")
            for name in body.get("names") or []:
                self.attach_named(card, people, str(name))
            card["state"] = "待审批"
            card["submitted_by"] = login
            card["submitted_at"] = now_ms()
            card["verdict"] = ""
            self.event(card, login, "提交验收")
        elif action == "verdict":
            if not may["review"]:
                raise Refused("verdict-role")
            passed = bool(body.get("passed"))
            reason = clean_text(body.get("reason"), 2000)
            if not passed and not reason:
                raise Refused("verdict-reason")
            card["state"] = "已通过" if passed else "未通过"
            card["verdict"] = reason or "通过"
            card["approver"] = login
            card["verdict_at"] = now_ms()
            if passed:
                card["archived"] = True
            self.event(card, login, ("通过" if passed else "打回") + ("：" + reason if reason else ""))
        elif action == "withdraw":
            if not may["withdraw"]:
                raise Refused("withdraw-role")
            card["state"] = "待提交"
            card["submitted_by"] = ""
            self.event(card, login, "撤回修改")
        elif action == "archive":
            archived = bool(body.get("archived"))
            if may["archive_all"]:
                card["archived"] = archived
                card["hidden_by"] = []
            else:
                hidden = [x for x in card.get("hidden_by") or [] if x != login]
                if archived:
                    hidden.append(login)
                card["hidden_by"] = hidden
            self.event(card, login, "归档" if archived else "取消归档")
        elif action == "set-due":
            if not may["set_due"]:
                raise Refused("due-role")
            card["due"] = parse_due(body.get("due"))
            card["reminded"] = {}
            self.event(card, login, "截止改为 " + fmt_ms(card["due"]) if card["due"] else "取消截止时间")
        elif action == "reassign":
            if not may["reassign"]:
                raise Refused("reassign-role")
            target = people.get(str(body.get("to") or ""))
            if target is None:
                raise Refused("no-such-person")
            if not self.may_issue(who, target) or target["login"] == card.get("to"):
                raise Refused("issue-role")
            card["to"] = target["login"]
            card["dept"] = target.get("dept") or ""
            card["reminded"] = {}
            folder = self.task_folder(people, card)
            if folder is not None:
                try:
                    folder.mkdir(parents=True, exist_ok=True)
                except OSError:
                    pass
            self.event(card, login, "改派给 " + target["login"])
        elif action == "cancel":
            if not may["cancel"]:
                raise Refused("cancel-role")
            reason = clean_text(body.get("reason"), 2000)
            if not reason:
                raise Refused("cancel-reason")
            card["state"] = "已作废"
            card["archived"] = True
            card["verdict"] = reason
            self.event(card, login, "作废：" + reason)
        elif action == "comment":
            text = clean_text(body.get("text"), COMMENT_MAX)
            if not text:
                raise Refused("comment-empty")
            rows = list(card.get("comments") or [])
            rows.append({"t": now_ms(), "who": login, "text": text})
            card["comments"] = rows[-COMMENTS_MAX:]
        elif action == "bind-session":
            sid = str(body.get("session") or "")
            if not SESSION_RE.match(sid):
                raise Refused("session")
            # A session works on one card at a time.
            for other in cards:
                if other is not card and any(s.get("id") == sid for s in other.get("sessions") or []):
                    other["sessions"] = [s for s in other["sessions"] if s.get("id") != sid]
                    other["updated_at"] = now_ms()
            rows = [s for s in card.get("sessions") or [] if s.get("id") != sid]
            title = clean_text(body.get("title"), 120) or sid
            rows.append({"id": sid, "title": title, "account": login, "at": now_ms()})
            card["sessions"] = rows
            self.event(card, login, "关联会话「%s」" % title)
        elif action == "unbind-session":
            sid = str(body.get("session") or "")
            before = len(card.get("sessions") or [])
            card["sessions"] = [s for s in card.get("sessions") or [] if s.get("id") != sid]
            if len(card["sessions"]) != before:
                self.event(card, login, "取消关联一个会话")
        elif action == "attach-file":
            if not may["files"]:
                raise Refused("files-locked")
            rel = self.safe_rel(body.get("path"))
            if rel is None:
                raise Refused("file-path")
            if not self.may_read(who, people, rel):
                raise Refused("file-path")
            self.add_file(card, {"name": clean_name(body.get("name") or rel.split("/")[-1]), "path": rel,
                                 "kind": clean_text(body.get("kind"), 20) or "文件",
                                 "meta": clean_text(body.get("meta"), 80) or "已挂上", "at": now_ms()})
            self.event(card, login, "挂上文件 " + rel.split("/")[-1])
        elif action == "detach-file":
            if not may["files"]:
                raise Refused("files-locked")
            name = str(body.get("name") or "")
            rel = str(body.get("path") or "")
            card["files"] = [f for f in card.get("files") or []
                             if not ((rel and f.get("path") == rel) or (name and not rel and f.get("name") == name))]
            self.event(card, login, "取下文件 " + (name or rel.split("/")[-1]))
        elif action == "upload":
            if not may["files"]:
                raise Refused("files-locked")
            try:
                raw = base64.b64decode(str(body.get("content") or ""), validate=True)
            except (ValueError, TypeError):
                raise Refused("upload-content")
            if not raw or len(raw) > FILE_MAX:
                raise Refused("upload-size")
            name = clean_name(body.get("name"))
            dest_dir = self.files_root / card["id"]
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / name
            stem, ext = os.path.splitext(name)
            n = 2
            while dest.exists():
                dest = dest_dir / ("%s-%d%s" % (stem, n, ext))
                n += 1
            dest.write_bytes(raw)
            rel = self.rel(dest) or ""
            self.add_file(card, {"name": dest.name, "path": rel, "kind": "上传", "size": len(raw),
                                 "meta": size_text(len(raw)) + " · 已上传", "at": now_ms()})
            self.event(card, login, "上传 " + dest.name)
        else:
            raise Refused("action-unknown")

        card["updated_at"] = now_ms()
        self.save(data)
        out["card"] = self.view(card, who, people)
        return out

    def read_file(self, who: dict, people: dict, tid, rel) -> tuple[bytes, str]:
        cards = self.load()["tickets"]
        card = self.find(cards, tid)
        if not self.can_see(who, card):
            raise Refused("ticket-missing")
        rel = self.safe_rel(rel)
        if rel is None:
            raise Refused("file-path")
        listed = {f.get("path") for f in card.get("files") or []} | {f["path"] for f in self.folder_files(people, card)}
        if rel not in listed:
            raise Refused("file-not-on-card")
        # A card made before this check may list a path its reader could not open
        # on the share; files in the card's own folders are the hand-in itself.
        if not self.on_card_area(people, card, rel) and not self.may_read(who, people, rel):
            raise Refused("file-not-on-card")
        path = self.company / rel
        if not path.is_file():
            raise Refused("file-missing")
        if path.stat().st_size > FILE_MAX:
            raise Refused("file-too-big")
        return path.read_bytes(), mimetypes.guess_type(path.name)[0] or "application/octet-stream"

    def card_of_session(self, who: dict, people: dict, sid: str) -> dict | None:
        for card in self.load()["tickets"]:
            if any(s.get("id") == sid for s in card.get("sessions") or []) and self.can_see(who, card):
                return self.view(card, who, people)
        return None

    # -- helpers -------------------------------------------------------------
    @staticmethod
    def find(cards: list, tid) -> dict:
        for c in cards:
            if c.get("id") == str(tid or ""):
                return c
        raise Refused("ticket-missing")

    @staticmethod
    def event(card: dict, who: str, what: str) -> None:
        rows = list(card.get("events") or [])
        rows.append({"t": now_ms(), "who": who, "what": what})
        card["events"] = rows[-EVENTS_MAX:]

    def safe_rel(self, raw) -> str | None:
        text = str(raw or "").strip().replace("\\", "/")
        if not text:
            return None
        p = Path(text)
        if not p.is_absolute():
            p = self.company / text
        return self.rel(p)

    @staticmethod
    def add_file(card: dict, row: dict) -> None:
        files = [f for f in card.get("files") or [] if f.get("path") != row["path"]]
        files.append(row)
        if len(files) > FILES_PER_CARD:
            raise Refused("files-full")
        card["files"] = files

    def attach_named(self, card: dict, people: dict, name: str) -> None:
        """Hand-in names produced by a linked session: look in the task folder,
        then the assignee's own workspace (two levels), and attach the first match."""
        name = clean_name(name)
        folder = self.task_folder(people, card)
        roots = [folder] if folder is not None else []
        who = people.get(card.get("to") or "") or {}
        personal = str(who.get("personal") or "").strip()
        if personal:
            roots.append(Path(personal.replace("\\", "/")))
        for root in roots:
            if root is None or not root.is_dir():
                continue
            hits = [root / name] + list(root.glob("*/" + name))
            for hit in hits:
                if hit.is_file():
                    rel = self.rel(hit)
                    if rel:
                        self.add_file(card, {"name": hit.name, "path": rel, "kind": "交付",
                                             "meta": size_text(hit.stat().st_size) + " · 随提交挂上", "at": now_ms()})
                        return


def fmt_ms(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000).strftime("%Y-%m-%d %H:%M") if ms else ""


def collect_notices(board: "Board", people: dict, now: int | None = None) -> list[dict]:
    """Who to tell what about due times, once per card and kind per day. Marks what it
    returns as told and saves, so call it under the people service's lock.
    Kinds: soon (due within 24h: the assignee), hour (a due with a time of day, within the hour: the
    assignee; company-chat-tasks-v1), overdue (the assignee and the issuer)."""
    now = now or now_ms()
    day = datetime.fromtimestamp(now / 1000).strftime("%Y-%m-%d")
    data = board.load()
    out: list[dict] = []
    for card in data["tickets"]:
        due = int(card.get("due") or 0)
        if not due or card.get("state") not in OPEN_STATES:
            continue
        told = card.setdefault("reminded", {})
        timed = datetime.fromtimestamp(due / 1000).strftime("%H:%M:%S") != "23:59:59"
        if now > due:
            kind = "overdue"
        elif timed and due - now <= HOUR_MS:
            kind = "" if told.get("hour") else "hour"        # once; not a second "soon" after it
        else:
            kind = "soon" if due - now <= SOON_MS else ""
        if not kind or told.get(kind) == day:
            continue
        told[kind] = day
        to = [card.get("to")] + ([card.get("from")] if kind == "overdue" and card.get("from") != card.get("to") else [])
        word = {"overdue": "已超期", "hour": "一小时内到期", "soon": "快到期"}[kind]
        owner = (people.get(card.get("to")) or {}).get("name") or card.get("to")
        for login in to:
            if login in people:
                out.append({"to": login, "kind": kind, "ticket": card["id"],
                            "text": "任务卡%s：「%s」截止 %s，负责人 %s，状态 %s" % (
                                word, card.get("title"), fmt_ms(due), owner, card.get("state"))})
    if out:
        board.save(data)
    return out


def digest(board: "Board", people: dict, now: int | None = None, viewer: str | None = None) -> str:
    """One morning page: open cards per person, overdue first, and what waits for review. With a
    viewer, only the cards that person issued or does (company-ticket-p2p-v1)."""
    now = now or now_ms()
    rows = [c for c in board.load()["tickets"] if c.get("state") not in CLOSED_STATES
            and (viewer is None or viewer in (c.get("from"), c.get("to")))]
    if not rows:
        return ""
    lines = ["任务卡日报 %s：进行中 %d 张" % (datetime.fromtimestamp(now / 1000).strftime("%m-%d"), len(rows))]
    late = [c for c in rows if c.get("due") and c.get("state") in OPEN_STATES and now > int(c["due"])]
    review = [c for c in rows if c.get("state") in REVIEW_STATES]
    if late:
        lines.append("超期 %d 张：" % len(late))
        lines += ["- %s「%s」截止 %s" % (c.get("to"), c.get("title"), fmt_ms(int(c["due"]))) for c in late[:30]]
    if review:
        lines.append("等审批 %d 张：" % len(review))
        lines += ["- %s「%s」" % (c.get("to"), c.get("title")) for c in review[:30]]
    by = {}
    for c in rows:
        by[c.get("to")] = by.get(c.get("to"), 0) + 1
    lines.append("按人：" + "，".join("%s %d" % (k, v) for k, v in sorted(by.items(), key=lambda kv: -kv[1])))
    return "\n".join(lines)


def size_text(n: int) -> str:
    if n < 1024:
        return "%d B" % n
    if n < 1024 * 1024:
        return "%d KB" % round(n / 1024)
    return "%.1f MB" % (n / 1024 / 1024)
