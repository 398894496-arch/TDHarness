"""company-phone-presence-v1 (the user, 2026-11-28: 「手机在线也要提示在线 另外手机使用过 晚报也要有说明！」).

Who has the TDH app open on their phone now (同事 says 在线 · 手机), and who used it when (the evening report says so).

The app says it is in front (/company/ext/chat/app-seen {"front": true, "platform": "ios" | "android"}) when it comes to the
front and every minute while it stays there, and {"front": false} when it goes away. An app from before this (no
app-seen) is still seen when it opens: its 检查更新 (app-latest) and the other calls a phone makes only when someone is
using it count as a beat in front (ai-events does not: Android's watch asks that in the background too).

Kept in runtime/phone-seen/<YYYY-MM-DD>.json, one file per day: {login: {"platform": "ios", "mins": [minute, ...]}},
a minute being int(unix time / 60) the app was in front during; nothing about what was done on the phone.
"""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime
from pathlib import Path

STALE = 150          # seconds: a beat this old (the app beats every 60 s) means the app went away without saying so
SAVE_EVERY = 30      # seconds between writes of the day's file while beats come in
KEEP_DAYS = 40
PLATFORMS = ("ios", "android")
# The calls only a phone in use makes (company-phone-*), for an app without app-seen.
USING_CALLS = ("app-latest", "push", "avatar", "voice", "find", "asr", "call", "stash", "diag")


def platform_of(ua: str, given: str = "") -> str:
    """ios | android | "" from what the app says, else from its HTTP client's User-Agent (URLSession on the iPhone,
    HttpURLConnection on Android)."""
    g = str(given or "").strip().lower()
    if g in PLATFORMS:
        return g
    u = str(ua or "")
    if "TDH-iOS" in u or ("CFNetwork/" in u and "Darwin/" in u):
        return "ios"
    if "TDH-Android" in u or u.startswith("Dalvik/") or "okhttp/" in u:
        return "android"
    return ""


def _day(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d")


class PhoneSeen:
    def __init__(self, runtime: Path):
        self.dir = Path(runtime) / "phone-seen"
        self.mu = threading.Lock()
        self.live: dict = {}        # login -> {"at": ts, "front": bool, "platform": str}
        self.days: dict = {}        # day -> {login: {"platform": str, "mins": set}}
        self.dirty: set = set()
        self.saved = 0.0

    def _load(self, day: str) -> dict:
        if day not in self.days:
            got = {}
            try:
                j = json.loads((self.dir / (day + ".json")).read_text(encoding="utf-8"))
                for login, v in (j or {}).items():
                    got[str(login)] = {"platform": str(v.get("platform") or ""), "mins": set(int(m) for m in v.get("mins") or [])}
            except (OSError, ValueError, TypeError, AttributeError):
                got = {}
            self.days[day] = got
        return self.days[day]

    def _save(self, now: float, force: bool = False) -> None:
        if not self.dirty or (not force and now - self.saved < SAVE_EVERY):
            return
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            for day in sorted(self.dirty):
                rows = {k: {"platform": v["platform"], "mins": sorted(v["mins"])} for k, v in self.days.get(day, {}).items()}
                tmp = self.dir / (day + ".json.tmp")
                tmp.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
                tmp.replace(self.dir / (day + ".json"))
            self.dirty.clear()
            self.saved = now
        except OSError:
            return
        # Old days go (a phone's minutes are not kept past the reports that use them).
        keep = _day(now - KEEP_DAYS * 86400)
        for f in self.dir.glob("????-??-??.json"):
            if f.stem < keep:
                try:
                    f.unlink()
                except OSError:
                    pass
        for d in [d for d in self.days if d < keep]:
            self.days.pop(d, None)

    def beat(self, login: str, platform: str, front: bool, now: float | None = None) -> None:
        if not login or platform not in PLATFORMS:
            return
        now = time.time() if now is None else now
        with self.mu:
            self.live[login] = {"at": now, "front": bool(front), "platform": platform}
            if front:
                day = _day(now)
                row = self._load(day).setdefault(login, {"platform": platform, "mins": set()})
                row["platform"] = platform
                m = int(now // 60)
                if m not in row["mins"]:
                    row["mins"].add(m)
                    self.dirty.add(day)
            self._save(now, force=not front)

    def flush(self) -> None:
        with self.mu:
            self._save(time.time(), force=True)

    def online(self, login: str, now: float | None = None) -> dict | None:
        """{"platform", "at"} while the app is in front on that person's phone, else None."""
        now = time.time() if now is None else now
        with self.mu:
            v = self.live.get(login)
        if v and v["front"] and 0 <= now - v["at"] <= STALE:
            return {"platform": v["platform"], "at": int(v["at"])}
        return None

    def last(self, login: str) -> int:
        with self.mu:
            v = self.live.get(login)
        return int(v["at"]) if v else 0

    def usage(self, since: float, until: float) -> dict:
        """{login: {"platform", "minutes", "first", "last"}} for the minutes in [since, until) the app was in front."""
        lo, hi = int(since // 60), int(until // 60)
        out: dict = {}
        d = datetime.fromtimestamp(since).date()
        end = datetime.fromtimestamp(until).date()
        with self.mu:
            while d <= end:
                for login, v in self._load(d.isoformat()).items():
                    mins = [m for m in v["mins"] if lo <= m < hi]
                    if not mins:
                        continue
                    o = out.setdefault(login, {"platform": v["platform"], "mins": []})
                    o["mins"] += mins
                    o["platform"] = v["platform"] or o["platform"]
                d = d.fromordinal(d.toordinal() + 1)
        return {k: {"platform": v["platform"], "minutes": len(set(v["mins"])), "first": min(v["mins"]) * 60, "last": max(v["mins"]) * 60}
                for k, v in out.items()}


PHONE_NAMES = {"ios": "iPhone", "android": "安卓手机"}


def usage_text(u: dict) -> str:
    """「iPhone 约 25 分钟（09:12–17:40）」"""
    span = "%s–%s" % (datetime.fromtimestamp(u["first"]).strftime("%H:%M"), datetime.fromtimestamp(u["last"]).strftime("%H:%M"))
    return "%s 约 %d 分钟（%s）" % (PHONE_NAMES.get(u.get("platform"), "手机"), max(1, int(u.get("minutes") or 0)), span)
