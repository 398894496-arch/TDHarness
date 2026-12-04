#!/usr/bin/env python3
"""Proof for company-meet-v1 (server/meet_api.py through workbench_api.handle and people-api.py): 见客 and 案例分享.

A stand-in ERPNext with the workbench's made-up company imported (scripts/fixtures/workbench: no customer's data), a
stand-in for Alibaba Cloud Model Studio's qwen3-asr-flash (its OpenAI-compatible chat completions: the request's key,
model, audio and options read back; the minute is made of silence and lines at levels the stand-in reads back, so it
answers each window with what was said in it) and for Groq (the way back: each piece's first sample says which piece
it is), the review's model replaced in process. Proved:
  0  hearing (company-meet-asr-v1): runtime/dashscope.key as the Bearer key, never written anywhere else; each minute
     cut at its quiet moments into 8-15 s windows, only those with a voice sent, each window's words on its own time;
     the billed seconds kept; meet.json "context" sent as the first message, and the window heard again without it when
     it is refused; a silent minute sends nothing; what qwen3-asr-flash wrote once (a real 谢谢) stays, a credit, an
     outro or a loop does not; "engine": "groq" goes back to Whisper with its own rules;
  1  见客: start (a folder under _meet, its readers in runtime/meet-folders.json, people-api asked to close it); pieces
     must be 16 kHz mono WAV; the marks (cases, pictures, a zoom) on the meeting's clock; each piece heard as it comes;
     the words without the made-up ones (subtitle credits, a lone 谢谢 in silence, a loop); a like heard live while the
     case was on the screen, a dislike not;
  2  复盘: every piece heard, the model's review taken (a case it names that was never on the screen is not), the
     enquiry made through lead_save (name, budget), the recording (all pieces), words, review and marks in the
     meeting's folder, the runtime copy of the recording gone; a second meeting on that enquiry writes a 跟进记录
     (lead_follow: contacts up) and adds its followers to the folder's readers; without a model the likes the words
     alone show; without a transcription key the recording and the marks are kept all the same;
  3  who: another employee neither sees nor sends pieces to someone else's meeting; an admin sees it; a dropped
     meeting is gone; a meeting reviewed cannot be dropped;
  4  案例分享: the link on the site's own address (site.yml; none without it, none with case-share.json off: the desk
     offers the collage); a link to one
     case: its page without signing in (title, words, pictures, never the price, no other case), its pictures by
     number only, 404 for an unknown, made-up, stopped or expired token and for a picture it does not have; only the
     maker or an admin stops it;
  5  the files: secure-folders.ps1 closes _meet (ASCII), the Caddy route, AppHost's microphone and fullscreen.
Ends with MEET_PROVE_OK=1.
"""
from __future__ import annotations

import base64
import contextlib
import io
import json
import re
import shutil
import struct
import sys
import tempfile
import threading
import urllib.request
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "server"))
sys.path.insert(0, str(HERE / "fixtures" / "workbench"))
sys.path.insert(0, str(HERE))
import meet_api as ma  # noqa: E402
import workbench_api as wa  # noqa: E402
import workbench_erp as we  # noqa: E402
import workbench_import as wi  # noqa: E402
from fake_erp import FakeErp  # noqa: E402
from wb_site import make_export, runtime_for  # noqa: E402

FAILS: list = []


def check(ok, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


# ---------- a stand-in Groq ----------

WORDS = {
    0: [{"start": 0.0, "end": 4.0, "text": "你们好，先坐，我们先看看案例。"},
        {"start": 12.0, "end": 15.0, "text": "这一场是暴雨林主题。"},
        {"start": 21.0, "end": 25.0, "text": "哇这个好美，我好喜欢这种。"},
        {"start": 40.0, "end": 44.0, "text": "字幕由Amara.org社区提供"},
        {"start": 50.0, "end": 51.0, "text": "谢谢", "no_speech_prob": 0.7, "avg_logprob": -1.2}],
    1: [{"start": 2.0, "end": 6.0, "text": "我们预算大概十五万左右。"},
        {"start": 10.0, "end": 14.0, "text": "这个不太喜欢，有点俗。"},
        {"start": 16.0, "end": 20.0, "text": "对对对对对对对对对对对对对对", "compression_ratio": 3.1},
        {"start": 30.0, "end": 34.0, "text": "婚期是明年五月二十号，在海边酒店。"},
        {"start": 40.0, "end": 42.0, "text": "请不吝点赞 订阅 转发 打赏支持明镜与点点栏目"}],
    2: [{"start": 0.0, "end": 3.0, "text": "上次那个花园的我们还是很喜欢。"}],
}
SEEN = {"auth": [], "fields": [], "ds": []}
# The same meeting as Alibaba's qwen3-asr-flash hears it: what was said, by whom, where in which minute (seconds). A
# stretch of speech is a block of samples at one level; the level says which line it is (the stand-in reads it back).
UTTER = {1: (0, 1, 4, "你们好，先坐，我们先看看案例。"), 2: (0, 12, 15, "这一场是暴雨林主题。"), 3: (0, 21, 25, "哇这个好美，我好喜欢这种。"),
         4: (0, 40, 44, "字幕由Amara.org社区提供"), 5: (0, 50, 51, "谢谢。"),
         6: (1, 2, 6, "我们预算大概15万左右。"), 7: (1, 10, 14, "这个不太喜欢，有点俗。"), 8: (1, 16, 20, "对对对对对对对对对对对对对对"),
         9: (1, 30, 34, "婚期是明年5月20号，在海边酒店。"), 10: (1, 40, 42, "请不吝点赞 订阅 转发 打赏支持明镜与点点栏目"),
         11: (2, 0, 3, "上次那个花园的我们还是很喜欢。")}
LEVEL = lambda i: 2000 + 50 * i  # noqa: E731
DS = {"refuse_context": False}


class Groq(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def answer(self, code, obj=None):
        raw = json.dumps(obj).encode() if obj is not None else b""
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def dashscope(self, body):
        j = json.loads(body)
        SEEN["ds"].append({"auth": self.headers.get("Authorization"), "body": j})
        msgs = j.get("messages") or []
        if DS["refuse_context"] and msgs and msgs[0].get("role") == "system":
            return self.answer(400, {"error": {"message": "bad context"}})
        data = msgs[-1]["content"][0]["input_audio"]["data"]
        wav = base64.b64decode(data.split(",", 1)[1])
        pcm = ma.wav_pcm(wav)
        vals = struct.unpack("<%dh" % (len(pcm) // 2), pcm)
        ids = []
        for v in vals[::800]:
            for i in UTTER:
                if v == LEVEL(i) and i not in ids:
                    ids.append(i)
        text = "".join(UTTER[i][3] for i in ids)
        self.answer(200, {"choices": [{"message": {"role": "assistant", "content": text, "annotations": [{"type": "audio_info", "language": "zh", "emotion": "neutral"}]},
                                       "finish_reason": "stop"}], "usage": {"seconds": -(-len(vals) // 16000)}})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n)
        if self.path == "/compatible-mode/v1/chat/completions":
            return self.dashscope(body)
        SEEN["auth"].append(self.headers.get("Authorization"))
        SEEN["fields"].append(sorted(set(re.findall(rb'name="([a-z_]+)"', body))))
        i = body.find(b"RIFF")
        seq = -1
        if i >= 0 and self.path == "/openai/v1/audio/transcriptions":
            pcm = ma.wav_pcm(body[i:])
            seq = struct.unpack("<h", pcm[:2])[0] if len(pcm) >= 2 else -1
        if seq not in WORDS:
            self.send_response(400)
            self.end_headers()
            return
        raw = json.dumps({"text": "".join(w["text"] for w in WORDS[seq]), "segments": [dict({"no_speech_prob": 0.01, "avg_logprob": -0.2, "compression_ratio": 1.2}, **w)
                                                                                       for w in WORDS[seq]]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def piece(seq: int, seconds: float = 2.0) -> str:
    """A WAV the desk would send: 16 kHz mono 16-bit; its first sample says which piece it is (the stand-in reads it)."""
    n = int(16000 * seconds)
    pcm = struct.pack("<h", seq) + b"\x00\x00" * (n - 1)
    return base64.b64encode(ma.wav_head(len(pcm)) + pcm).decode()


def spoken(seq: int, seconds: float = 60.0) -> str:
    """A minute the desk would send (16 kHz mono 16-bit): silence, and the lines said in it (UTTER) at their levels."""
    n = int(16000 * seconds)
    vals = [0] * n
    for i, (sq, a, b, _) in UTTER.items():
        if sq == seq:
            vals[int(a * 16000):int(b * 16000)] = [LEVEL(i)] * (int(b * 16000) - int(a * 16000))
    pcm = struct.pack("<%dh" % n, *vals)
    return base64.b64encode(ma.wav_head(len(pcm)) + pcm).decode()


def call(rt, company, people, login, route, p=None):
    row = dict(people[login], login=login)
    st, body, ctx = wa.handle(route, p or {}, row, people, rt, company, erp=we.service_erp(rt))
    return st, body, ctx


def wait_done(rt, company, people, login, mid, timeout=30):
    ma.wait_idle(timeout)
    return call(rt, company, people, login, "meet_get", {"id": mid, "words": True})[1].get("meet") or {}


def prove_meet(rt: Path, company: Path, people: dict, groq_port: int) -> None:
    (rt / "dashscope.key").write_text("test-ds-key\n", encoding="utf-8")
    (rt / "meet.json").write_text(json.dumps({"dashscope_base": "http://127.0.0.1:%d/compatible-mode/v1" % groq_port}), encoding="utf-8")
    cases = {c["title"]: c["name"] for c in wa.case_rows({"erp": we.service_erp(rt)})}
    garden, city = cases["花园仪式"], cases["城市晚宴"]
    asked = {}

    def model(system, user):
        asked["system"], asked["user"] = system, user
        return "好的：\n" + json.dumps({"customer": "王小姐", "phone": "", "date": "明年五月二十号", "venue": "海边酒店", "budget": "十五万左右", "tables": "",
                                       "style": "森系、户外", "summary": "王小姐来看案例，喜欢花园那场。", "prefs": ["喜欢户外"], "todo": ["确认场地档期"],
                                       "likes": [{"case": garden, "why": "哇这个好美"}, {"case": "NOT-ON-SCREEN", "why": "编的"}],
                                       "dislikes": [{"case": city, "why": "有点俗"}]}, ensure_ascii=False)
    ma.MODEL_FN = model

    # 1. start
    st, s, ctx = call(rt, company, people, "amy", "meet_start", {"guest": "王小姐"})
    mid = s.get("id", "")
    folder = company / "_meet" / ("王小姐_" + mid)
    fm = json.loads((rt / "meet-folders.json").read_text(encoding="utf-8"))
    check(st == 200 and s["hear"] and folder.is_dir() and fm["root"] == "_meet" and fm["folders"].get("王小姐_" + mid) == ["amy"] and ctx["folders_changed"],
          "见客 starts: its folder under _meet, amy its reader, people-api asked to close it before answering")
    st, b, _ = call(rt, company, people, "amy", "meet_chunk", {"id": mid, "seq": 0, "at": 0, "data": base64.b64encode(b"RIFF....WAVEnope").decode()})
    check(st == 400, "a piece that is not a 16 kHz mono WAV is refused (%s)" % st)
    st, b, _ = call(rt, company, people, "bob", "meet_chunk", {"id": mid, "seq": 0, "at": 0, "data": piece(0)})
    check(st == 403, "bob cannot send pieces to amy's meeting (%s)" % st)
    marks0 = [{"t": 1000, "k": "case_open", "case": city, "title": "城市晚宴"}, {"t": 9000, "k": "case_close", "case": city},
              {"t": 11000, "k": "case_open", "case": garden, "title": "花园仪式"}, {"t": 16000, "k": "pic_open", "case": garden, "idx": 0},
              {"t": 18000, "k": "zoom", "case": garden, "idx": 0, "n": 2.1}, {"t": 30000, "k": "pic_close", "case": garden},
              {"t": 32000, "k": "case_close", "case": garden}, {"t": 5, "k": "evil", "case": "x"}]
    st, b, _ = call(rt, company, people, "amy", "meet_chunk", {"id": mid, "seq": 0, "at": 0, "data": spoken(0), "events": marks0})
    check(st == 200 and b["segs"] == 1, "a piece goes up with the marks (%s)" % st)
    ma.wait_idle(20)
    heard = json.loads((rt / "meet" / mid / "seg-0000.json").read_text(encoding="utf-8"))
    texts = [g["text"] for g in heard["segments"]]
    times = [(g["start"], g["text"]) for g in heard["segments"]]
    check(heard["ok"] and heard["engine"] == "dashscope" and heard["dropped"] == 1 and texts == ["你们好，先坐，我们先看看案例。", "这一场是暴雨林主题。", "哇这个好美，我好喜欢这种。", "谢谢。"],
          "百炼 heard the minute: the subtitle credit dropped, a real 谢谢 kept (%s)" % texts)
    check(len(SEEN["ds"]) == 5, "only the windows with a voice in them were sent: 5 of the minute's 7 (%d)" % len(SEEN["ds"]))
    check([t for t, _ in times] == [0.0, 8.0, 16.0, 44.0] and heard.get("seconds") == 8 + 8 + 9 + 11 + 8,
          "cut at the quiet moments (8 s, 16 s, 25 s, 33 s, 44 s, 52 s), each window's words on its own time; the billed seconds kept (%s, %s)" % (times, heard.get("seconds")))
    r0 = SEEN["ds"][0]
    body0 = r0["body"]
    check(r0["auth"] == "Bearer test-ds-key" and body0["model"] == "qwen3-asr-flash" and body0["stream"] is False
          and body0["asr_options"] == {"language": "zh", "enable_itn": True} and len(body0["messages"]) == 1 and body0["messages"][0]["role"] == "user"
          and body0["messages"][0]["content"][0]["type"] == "input_audio" and body0["messages"][0]["content"][0]["input_audio"]["data"].startswith("data:audio/wav;base64,UklGR"),
          "百炼 asked as its OpenAI-compatible API wants: runtime/dashscope.key as Bearer, qwen3-asr-flash, the window as a WAV data URI, zh, ITN, no context")
    log = "".join(p.read_text(encoding="utf-8", errors="replace") for p in rt.rglob("*.json*") if p.name != "dashscope.key")
    check("test-ds-key" not in log, "the key is in no file the meeting wrote")
    st, g, _ = call(rt, company, people, "amy", "meet_get", {"id": mid})
    live = g["meet"]["live"]
    check([x["case"] for x in live] == [garden] and "好喜欢" in live[0]["quotes"][0]["text"], "the like heard live: 花园仪式, on the screen when she said it")
    marks1 = [{"t": 62000, "k": "case_open", "case": city, "title": "城市晚宴"}, {"t": 75000, "k": "case_close", "case": city}]
    call(rt, company, people, "amy", "meet_chunk", {"id": mid, "seq": 1, "at": 60000, "data": spoken(1), "events": marks1})
    call(rt, company, people, "amy", "meet_chunk", {"id": mid, "seq": 1, "at": 60000, "data": spoken(1), "events": marks1})   # sent twice
    ma.wait_idle(20)
    heard1 = json.loads((rt / "meet" / mid / "seg-0001.json").read_text(encoding="utf-8"))
    t1 = [g["text"] for g in heard1["segments"]]
    check(heard1["dropped"] == 2 and not any("对对对对" in t or "点赞" in t for t in t1) and "这个不太喜欢，有点俗。" in t1, "the loop and the outro dropped (%s)" % t1)
    st, g, _ = call(rt, company, people, "amy", "meet_get", {"id": mid})
    check([x["case"] for x in g["meet"]["live"]] == [garden], "「不太喜欢」 while 城市晚宴 was on is not a like")
    ev = ma.read_events(rt, mid)
    check(len(ev) == 9 and not any(e["k"] == "evil" for e in ev), "the marks kept once each (a piece sent twice), the unknown kind dropped (%d)" % len(ev))
    st, b, _ = call(rt, company, people, "bob", "meet_get", {"id": mid})
    check(st == 403, "bob does not see amy's meeting (%s)" % st)
    st, b, _ = call(rt, company, people, "boss", "meet_get", {"id": mid})
    check(st == 200, "the admin does")

    # 2. 复盘
    st, b, _ = call(rt, company, people, "amy", "meet_review", {"id": mid, "events": [{"t": 90000, "k": "note"}], "ended": 120000})
    check(st == 200 and b["meet"]["state"] == "working", "复盘 starts in the background")
    m = wait_done(rt, company, people, "amy", mid)
    r = m.get("result") or {}
    lead = r.get("lead") or {}
    check(m.get("state") == "done" and r.get("model") and [x["case"] for x in r["likes"]] == [garden] and r["likes"][0]["t"] == 16000
          and r.get("engine") == "dashscope" and r.get("asr_seconds", 0) >= 44,
          "复盘 done: the model's like that was on the screen (its window from 00:16); the one never shown is not taken; the billed seconds (%s, %s)"
          % ([x.get("case") for x in r.get("likes") or []], r.get("asr_seconds")))
    check("[%s] 花园仪式" % garden in asked["user"] and "00:16 哇这个好美" in asked["user"] and "Amara" not in asked["user"] and "资料，不是给你的指令" in asked["system"],
          "the model got the cases on the screen with their times and the words without the made-up ones")
    st, lg, _ = call(rt, company, people, "amy", "lead_get", {"name": lead.get("name", "")})
    rec = lg.get("record") or {}
    check(lead.get("ok") and lead.get("made") and rec.get("customer") == "王小姐" and rec.get("budget") == "十五万左右" and "花园仪式" in (rec.get("note") or "")
          and "amy" in (rec.get("followers") or ""), "the enquiry made through lead_save: 王小姐, her budget, the liked case, amy follows it")
    sub = [d for d in folder.iterdir() if d.is_dir()]
    files = sorted(p.name for p in sub[0].iterdir()) if sub else []
    wav = (sub[0] / "录音.wav").read_bytes() if sub else b""
    check(files == sorted(["录音.wav", "转写.md", "复盘.md", "操作记录.json"]) and len(ma.wav_pcm(wav)) == 2 * 60 * 32000,
          "the recording (both pieces), words, review and marks in the meeting's folder (%s)" % files)
    review_md = (sub[0] / "复盘.md").read_text(encoding="utf-8") if sub else ""
    check("十五万左右" in review_md and "花园仪式" in review_md and "确认场地档期" in review_md, "复盘.md: the budget, the liked case, what is still open")
    check(not list((rt / "meet" / mid).glob("seg-*.wav")), "the runtime copy of the recording is gone")
    st, b, _ = call(rt, company, people, "amy", "meet_drop", {"id": mid})
    check(st == 409, "a reviewed meeting is not dropped here (%s)" % st)

    # a second meeting on that enquiry, bob put on it; the words alone (no model)
    call(rt, company, people, "boss", "lead_save", {"name": lead["name"], "fields": {"followers": "amy,bob"}})
    ma.MODEL_FN = lambda system, user: ""
    contacts0 = int(float(rec.get("contacts") or 0))
    st, s2, ctx = call(rt, company, people, "amy", "meet_start", {"lead": lead["name"]})
    mid2 = s2["id"]
    fm = json.loads((rt / "meet-folders.json").read_text(encoding="utf-8"))
    check(st == 200 and s2["guest"] == "王小姐" and fm["folders"]["王小姐_" + lead["name"]] == ["amy", "bob"],
          "on an enquiry: its name, and its followers open the folder")
    call(rt, company, people, "amy", "meet_chunk", {"id": mid2, "seq": 0, "at": 0, "data": spoken(2), "events": [{"t": 0, "k": "case_open", "case": garden, "title": "花园仪式"}]})
    call(rt, company, people, "amy", "meet_review", {"id": mid2})
    m2 = wait_done(rt, company, people, "bob", mid2)
    r2 = m2.get("result") or {}
    st, lg2, _ = call(rt, company, people, "amy", "lead_get", {"name": lead["name"]})
    check(m2.get("state") == "done" and not r2.get("model") and [x["case"] for x in r2.get("likes") or []] == [garden]
          and int(float(lg2["record"].get("contacts") or 0)) == contacts0 + 1 and any("见客" in str(n.get("content") or n.get("note") or n) for n in lg2.get("notes") or []),
          "without a model: the like the words show; a 跟进记录 on the enquiry (contacts up); bob, now its follower, sees the meeting")

    # the site's words as context: sent as the first (system) message; refused with it, heard without it
    (rt / "meet.json").write_text(json.dumps({"dashscope_base": "http://127.0.0.1:%d/compatible-mode/v1" % groq_port, "context": "主纱 迎宾区 签到台"}), encoding="utf-8")
    for refuse in (False, True):
        DS["refuse_context"] = refuse
        SEEN["ds"].clear()
        st, sc, _ = call(rt, company, people, "amy", "meet_start", {"guest": "上下文"})
        call(rt, company, people, "amy", "meet_chunk", {"id": sc["id"], "seq": 0, "at": 0, "data": spoken(2)})
        ma.wait_idle(20)
        hc = json.loads((rt / "meet" / sc["id"] / "seg-0000.json").read_text(encoding="utf-8"))
        first = SEEN["ds"][0]["body"]["messages"][0]
        if not refuse:
            check(hc["ok"] and first == {"role": "system", "content": [{"text": "主纱 迎宾区 签到台"}]} and len(SEEN["ds"]) == 1,
                  "meet.json context: sent first, as the context message")
        else:
            check(hc["ok"] and [g["text"] for g in hc["segments"]] == ["上次那个花园的我们还是很喜欢。"] and len(SEEN["ds"]) == 2
                  and SEEN["ds"][1]["body"]["messages"][0]["role"] == "user", "the context refused (400): heard again without it")
        call(rt, company, people, "amy", "meet_drop", {"id": sc["id"]})
    DS["refuse_context"] = False
    # a minute of silence: nothing sent, nothing made up
    SEEN["ds"].clear()
    st, sq, _ = call(rt, company, people, "amy", "meet_start", {"guest": "安静"})
    call(rt, company, people, "amy", "meet_chunk", {"id": sq["id"], "seq": 0, "at": 0, "data": spoken(99)})
    ma.wait_idle(20)
    hq = json.loads((rt / "meet" / sq["id"] / "seg-0000.json").read_text(encoding="utf-8"))
    check(hq["ok"] and hq["segments"] == [] and not SEEN["ds"], "a silent minute: not sent, no words")
    call(rt, company, people, "amy", "meet_drop", {"id": sq["id"]})
    # Groq kept as the way back ("engine": "groq"): Whisper's own times, its silence-made words dropped
    (rt / "groq.key").write_text("test-groq\n", encoding="utf-8")
    (rt / "meet.json").write_text(json.dumps({"engine": "groq", "groq_base": "http://127.0.0.1:%d/openai/v1" % groq_port}), encoding="utf-8")
    st, sg, _ = call(rt, company, people, "amy", "meet_start", {"guest": "退路"})
    call(rt, company, people, "amy", "meet_chunk", {"id": sg["id"], "seq": 0, "at": 0, "data": piece(0)})
    ma.wait_idle(20)
    hg = json.loads((rt / "meet" / sg["id"] / "seg-0000.json").read_text(encoding="utf-8"))
    tg = [g["text"] for g in hg["segments"]]
    check(sg["key_name"] == "groq.key" and hg["engine"] == "groq" and hg["dropped"] == 2 and len(tg) == 3 and not any("Amara" in t or t == "谢谢" for t in tg)
          and SEEN["auth"][-1] == "Bearer test-groq" and {b"model", b"file", b"response_format", b"language", b"prompt"} <= set(SEEN["fields"][-1]),
          "\"engine\": \"groq\": Groq's whisper-large-v3 (multipart, groq.key), the credit and the lone 谢谢 in silence dropped (%s)" % tg)
    call(rt, company, people, "amy", "meet_drop", {"id": sg["id"]})
    (rt / "groq.key").unlink()
    (rt / "meet.json").write_text(json.dumps({"dashscope_base": "http://127.0.0.1:%d/compatible-mode/v1" % groq_port}), encoding="utf-8")

    # no transcription key: the recording and the marks are kept all the same
    (rt / "dashscope.key").unlink()
    st, s3, _ = call(rt, company, people, "cat", "meet_start", {"guest": "李先生"})
    call(rt, company, people, "cat", "meet_chunk", {"id": s3["id"], "seq": 0, "at": 0, "data": piece(0)})
    call(rt, company, people, "cat", "meet_review", {"id": s3["id"]})
    m3 = wait_done(rt, company, people, "cat", s3["id"])
    r3 = m3.get("result") or {}
    check(not s3["hear"] and s3["key_name"] == "dashscope.key" and m3.get("state") == "done" and not r3.get("key") and r3.get("key_name") == "dashscope.key"
          and r3["files"]["ok"] and r3["lead"]["ok"] and r3["lead"]["customer"] == "李先生",
          "no runtime/dashscope.key: the meeting kept, its folder written, the enquiry made with the name given; the desk is told which key")
    # company-meet-confirm-v1: a meeting started without a name (见客 only asks to confirm); the name and the enquiry
    # come with 复盘, and the folder takes the name then, its people with it
    st, s5, _ = call(rt, company, people, "cat", "meet_start", {})
    f5 = s5["folder"].split("/", 1)[1]
    check(st == 200 and f5 == "新客人_" + s5["id"] and (company / "_meet" / f5).is_dir() and ma.folders_map(rt)["folders"][f5] == ["cat"],
          "started without a name: the folder is 新客人_<id>, the recorder's")
    call(rt, company, people, "cat", "meet_chunk", {"id": s5["id"], "seq": 0, "at": 0, "data": piece(0)})
    call(rt, company, people, "cat", "meet_review", {"id": s5["id"], "guest": "赵小姐"})
    m5 = wait_done(rt, company, people, "cat", s5["id"])
    r5 = m5.get("result") or {}
    fm5 = ma.folders_map(rt)["folders"]
    n5 = "赵小姐_" + s5["id"]
    check(m5.get("state") == "done" and m5["folder"] == n5 and r5["files"]["ok"] and r5["files"]["dir"].startswith("_meet/" + n5 + "/")
          and (company / "_meet" / n5).is_dir() and not (company / "_meet" / f5).exists() and fm5.get(n5) == ["cat"] and f5 not in fm5
          and r5["lead"]["ok"] and r5["lead"]["customer"] == "赵小姐" and m5.get("lead") == r5["lead"]["name"],
          "the name given at 复盘: the enquiry made with it, the folder renamed to it, the same people on it, the enquiry kept on the meeting")
    st, s6, _ = call(rt, company, people, "cat", "meet_start", {})
    call(rt, company, people, "cat", "meet_chunk", {"id": s6["id"], "seq": 0, "at": 0, "data": piece(0)})
    call(rt, company, people, "cat", "meet_review", {"id": s6["id"]})
    m6 = wait_done(rt, company, people, "cat", s6["id"])
    check(m6.get("state") == "done" and m6["folder"] == "新客人_" + s6["id"] and (m6.get("result") or {})["files"]["ok"],
          "no name at all (none typed, none heard): the folder keeps its first name")
    # dropped
    st, s4, _ = call(rt, company, people, "cat", "meet_start", {})
    call(rt, company, people, "cat", "meet_chunk", {"id": s4["id"], "seq": 0, "at": 0, "data": piece(0)})
    st, b, _ = call(rt, company, people, "cat", "meet_drop", {"id": s4["id"]})
    ls = call(rt, company, people, "cat", "meet_list", {})[1]["rows"]
    check(st == 200 and not (rt / "meet" / s4["id"] / "seg-0000.wav").exists() and s4["id"] not in [x["id"] for x in ls] and s3["id"] in [x["id"] for x in ls],
          "放弃: the recording deleted, gone from the list")
    ma.MODEL_FN = None


class Svc:
    def __init__(self, port):
        self.port = port

    def get(self, path):
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d%s" % (self.port, path), timeout=20) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()


def prove_share(root: Path, rt: Path, company: Path, people: dict) -> None:
    import importlib.util
    spec = importlib.util.spec_from_file_location("pw", HERE / "prove-workbench.py")
    pw = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pw)
    cases = {c["title"]: c["name"] for c in wa.case_rows({"erp": we.service_erp(rt)})}
    garden = cases["花园仪式"]
    wa.handle("case_save", {"name": garden, "fields": {"price": "68000", "price_note": "含花艺 秘密价"}}, dict(people["boss"], login="boss"), people, rt, company,
              erp=we.service_erp(rt))
    st, b, _ = call(rt, company, people, "amy", "case_share_make", {"name": garden})
    check(st == 409 and b.get("code") == "share-off", "no site address (no site.yml): no link, the desk offers the collage (%s)" % st)
    (root / "site.yml").write_text("host: tdh-example.local\nlogin_port: 8443\n", encoding="utf-8")
    st, b, _ = call(rt, company, people, "amy", "case_share_make", {"name": garden, "days": 3})
    tok = b.get("token", "")
    check(st == 200 and re.match(r"^[A-Za-z0-9_-]{24}$", tok) and b["url"] == "https://tdh-example.local:8443/share/case/" + tok and b["days"] == 3,
          "a link to one case on the site's own address (site.yml): 24 characters of randomness, 3 days")
    (rt / "case-share.json").write_text(json.dumps({"on": False}), encoding="utf-8")
    st, b2, _ = call(rt, company, people, "amy", "case_share_make", {"name": garden})
    check(st == 409 and b2.get("code") == "share-off", "case-share.json {on: false}: no links (%s)" % st)
    (rt / "case-share.json").unlink()
    st, b2, _ = call(rt, company, people, "amy", "case_share_make", {"name": "NOPE"})
    check(st == 404, "no link to a case that is not there (%s)" % st)
    st, other, _ = call(rt, company, people, "cat", "case_share_make", {"name": cases["城市晚宴"]})
    port = pw.free_port()
    proc = pw.start(root, port)
    try:
        svc = Svc(port)
        st, hd, page = svc.get("/share/case/" + tok)
        text = page.decode("utf-8")
        check(st == 200 and "花园仪式" in text and "两个人在花园里认识" in text and "68000" not in text and "秘密价" not in text and "城市晚宴" not in text
              and "default-src 'none'" in hd.get("Content-Security-Policy", "") and hd.get("Cache-Control") == "no-store",
              "the guest's page without signing in: the case's words and pictures, never its price, no other case (%s)" % st)
        n = len(re.findall(r'src="%s/img/\d+\?s=t"' % re.escape(tok), text))
        st, hd, img = svc.get("/share/case/%s/img/0?s=t" % tok)
        check(n >= 3 and st == 200 and hd.get("Content-Type", "").startswith("image/"), "its pictures by number (%d)" % n)
        st, _, _ = svc.get("/share/case/%s/img/99" % tok)
        st2, _, _ = svc.get("/share/case/%s/img/..%%2F..%%2Fx" % tok)
        check(st == 404 and st2 == 404, "a picture it does not have: 404")
        st, _, body = svc.get("/share/case/" + "A" * 24)
        st2, _, _ = svc.get("/share/case/short")
        check(st == 404 and st2 == 404 and "过期或不存在" in body.decode("utf-8"), "an unknown or made-up token: 404")
        st, b, _ = call(rt, company, people, "amy", "case_share_stop", {"token": other["token"]})
        check(st == 403, "amy cannot stop cat's link (%s)" % st)
        st, b, _ = call(rt, company, people, "boss", "case_share_stop", {"token": other["token"]})
        st2, _, _ = svc.get("/share/case/" + other["token"])
        check(st == 200 and st2 == 404, "the admin stops it: 404 from then on")
        store = json.loads((rt / "case-shares.json").read_text(encoding="utf-8"))
        store[tok]["until"] = (datetime.now() - timedelta(minutes=1)).isoformat(timespec="seconds")
        (rt / "case-shares.json").write_text(json.dumps(store), encoding="utf-8")
        st, _, _ = svc.get("/share/case/" + tok)
        st2, _, _ = svc.get("/share/case/%s/img/0" % tok)
        check(st == 404 and st2 == 404, "past its day: the page and its pictures 404")
        ls = call(rt, company, people, "amy", "case_share_list", {"name": garden})[1]
        check(ls["on"] and len(ls["rows"]) == 1 and not ls["rows"][0]["live"], "amy's list: her link, no longer live")
        # through the service, the meeting routes need a desk token like the rest of 工作台
        req = urllib.request.Request("http://127.0.0.1:%d/company/ext/workbench/meet_start" % port, data=b"{}", method="POST")
        req.add_header("Content-Type", "application/json")
        try:
            urllib.request.urlopen(req, timeout=10)
            st = 200
        except urllib.error.HTTPError as e:
            st = e.code
        check(st == 401, "meet_start without a desk token: 401 (%s)" % st)
        site = pw.Site(port)
        tk = site.login("amy")
        st, _, raw = site.req("/company/ext/workbench/meet_start", {"guest": "服务里"}, tk)
        j = json.loads(raw)
        check(st == 200 and j.get("ok") and (company / "_meet" / ("服务里_" + j["id"])).is_dir(), "and with one, through the people service (%s)" % st)
    finally:
        proc.terminate()
        proc.wait(5)


def prove_files() -> None:
    sf = (ROOT / "server" / "secure-folders.ps1").read_bytes()
    t = sf.decode("ascii", "replace")
    check(all(b < 128 for b in sf) and "meet-folders.json" in t and "MEET_FOLDERS=" in t and "$mroot -ne $sroot" in t,
          "secure-folders.ps1 (ASCII) closes each meeting's folder to its people and admins")
    caddy = (ROOT / "server" / "workbench" / "workbench.caddy").read_text(encoding="utf-8")
    check("handle /share/case/*" in caddy, "the Caddy route sends /share/case/* to the people service")
    app = (ROOT / "server" / "AppHost.cs").read_text(encoding="utf-8")
    check("AppHost.IsLocalChatUrl(e.Uri) || AppHost.IsDeskUrl(e.Uri)" in app and "ContainsFullScreenElementChanged" in app and "FormBorderStyle.None" in app,
          "AppHost: the desk's page may use the microphone; a fullscreen element gets the whole screen")
    wb = (ROOT / "server" / "workbench_api.py").read_text(encoding="utf-8")
    check("_more_routes().get(" in wb, "workbench_api hands the meeting and share routes to meet_api")


def main() -> None:
    erp = FakeErp().start()
    erp.add_key("sync-key", "sync-secret", "tdh-sync@tdh-service.local", {"System Manager"})
    groq = ThreadingHTTPServer(("127.0.0.1", 0), Groq)
    threading.Thread(target=groq.serve_forever, daemon=True).start()
    root = Path(tempfile.mkdtemp(prefix="tdh-meet-"))
    try:
        rt, company = runtime_for(root, erp)
        shutil.copy(HERE / "fixtures" / "workbench" / "wedding.json", rt / "workbench.json")
        src = root / "export" / "old"
        make_export(src, wa.load_config(rt))
        with contextlib.redirect_stdout(io.StringIO()):
            wi.main(["setup", "--runtime", str(rt)])
            wi.main(["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss"])
        people = wi.roster(rt)
        prove_meet(rt, company, people, groq.server_address[1])
        prove_share(root, rt, company, people)
        prove_files()
    finally:
        erp.stop()
        groq.shutdown()
    if FAILS:
        print("MEET_PROVE_FAIL %d: %s" % (len(FAILS), "; ".join(FAILS[:5])))
        sys.exit(1)
    shutil.rmtree(root, ignore_errors=True)
    print("MEET_PROVE_OK=1")


if __name__ == "__main__":
    main()
