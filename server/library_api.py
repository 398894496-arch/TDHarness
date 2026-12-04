"""company-library-v1: 素材库. The company's library of reference pictures: found on 小红书 / Pinterest / Instagram (and the
company's own past work), cleaned (watermark painted out, too-small ones upscaled or turned away), tagged with what
can be measured, and scored before they are kept.

The user, 2026-12-03: 「助手 ERP 再增加一个素材库 … 先分室内和户外 然后再细分区域 最后可以细分材质和颜色 风格很难说 每个人的
标准不同 我们只做可以量化的分类」「入库前的标准 把关这个很重要 有水印没关系 但是要用工具把水印去掉 像素也要有一个最低标准
可以考虑超分」. So the tags are: scene (户外 / 室内), zone (an area of the scene), materials (a fixed list), colors
(measured from the pixels, never guessed); no style.

Who: everyone at the company sees the library (it is not per wedding). Anyone likes a picture or turns it away
(淘汰); an admin brings a turned-away one back. The work on a picture (cleaning, tagging, scoring) is done by
server/library_ingest.py, run with the OCR venv's Python (it has Pillow, OpenCV, RapidOCR, ONNX Runtime).

Where: the pictures on the company share, company/_素材库/{图,缩略图,原图}/<id>.jpg (never under _handbook, so the
knowledge search does not read them); the index in runtime/library.sqlite; work waiting in runtime/library-queue/.
The site's own tags in runtime/library-taxonomy.json (an industry's list; server/library-taxonomy.example.json).

POST /company/ext/library/<route> with the person's desk token:
  facets   {}                                       the tags, counts, who may do what
  list     {scene?, zone?, materials?, colors?, status?, sort?, offset?, limit?}
  item     {id}
  feedback {id, action: good | bad | clear | delete | restore}   (like / unlike / reject still work: good / clear / delete)
  upload   {image: data URL or base64, name?, note?}  a picture someone adds (group-chat finds): 同事分享, same cleaning
  taste    {}                                       what people like and do not (their added and voted pictures)
  tag      {id, scene?, zone?, materials?, label?}  a person's correction of the tags
  ingest   {files: [...], source, source_url?, author?, likes?, scene?, zone?, label?}   pictures on the server to take in
  used     {ids: [...]}                             these went into a 设计意向
  status   {}                                       the queue and the last runs
GET /company/ext/library/img/<id>?s=t|f            the picture (t: small, f: the cleaned full one)

company-library-v2 (BIGDAY, 2026-12-04, bobi: 「素材库有两件事情要做 … 人来评分这个好还是不好 … 人可以人为删除不好的东西 …
人为可以有添加的入口 … 结合我们之后分享的东西 他也会知道我们越来越想看什么」): each person says 好 or 不好 (one vote each,
changeable), anyone deletes (turned away with their name; an admin brings it back); the default order counts the votes;
pictures people add go through the same cleaning as source 同事分享 and, like the company's own past work, are not
turned away by the model's score; what people add and like (and vote down) is summed up (taste) and given to the model
that scores new pictures, and to the assistant when it searches.
"""
from __future__ import annotations

import json
import math
import os
import re
import sqlite3
import subprocess
import sys
import time
import uuid
import base64
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import upscale_sr  # noqa: E402  (a picture's type and size from its header: the people service has no Pillow)

LIB_DIR = "_素材库"
SUBDIRS = {"f": "图", "t": "缩略图", "o": "原图"}
ID_RE = re.compile(r"^[0-9a-f]{16}$")
SOURCES = ("小红书", "Pinterest", "Instagram", "往期案例", "同事分享", "其他")
# Pictures people chose themselves: the company's own work and what colleagues add. Smaller ones are kept (upscaled) and
# the model's score never turns them away.
OWN_SOURCES = ("往期案例", "同事分享")
SORTS = ("score", "new", "used", "likes", "people")
UPLOAD_MAX = 16 * 1024 * 1024
ADMIN_ROLES = ("admin", "director")

DEFAULT_TAXONOMY = {
    "scenes": ["户外", "室内"],
    "zones": {"户外": [], "室内": []},
    "materials": [],
    "colors": [
        {"name": "白", "hex": "#F3F1EC"}, {"name": "米", "hex": "#E6D8C3"}, {"name": "浅粉", "hex": "#EBC5C8"},
        {"name": "玫红", "hex": "#C2416E"}, {"name": "红", "hex": "#A8262B"}, {"name": "橙", "hex": "#D9853B"},
        {"name": "金", "hex": "#C8A56A"}, {"name": "黄", "hex": "#E8CF5A"}, {"name": "浅绿", "hex": "#A9BC95"},
        {"name": "深绿", "hex": "#3E5A34"}, {"name": "蓝", "hex": "#5F86B5"}, {"name": "紫", "hex": "#8C7AB0"},
        {"name": "木", "hex": "#9A7350"}, {"name": "黑", "hex": "#26231F"},
    ],
}


# ---- where things are ----------------------------------------------------------------------------------------------
def lib_root(company: Path) -> Path:
    return Path(company) / LIB_DIR


def db_path(runtime: Path) -> Path:
    return Path(runtime) / "library.sqlite"


def queue_dir(runtime: Path) -> Path:
    return Path(runtime) / "library-queue"


def taxonomy(runtime: Path) -> dict:
    try:
        t = json.loads((Path(runtime) / "library-taxonomy.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        t = {}
    out = json.loads(json.dumps(DEFAULT_TAXONOMY))
    if isinstance(t, dict):
        for k in ("scenes", "zones", "materials", "colors"):
            if k in t:
                out[k] = t[k]
    return out


def config(runtime: Path) -> dict:
    try:
        c = json.loads((Path(runtime) / "library.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        c = {}
    out = {"min_short": 720, "min_short_case": 480, "target_short": 1080, "max_long": 2400, "min_score": 70, "model": "",
           "aesthetic_file": "", "python": ""}
    if isinstance(c, dict):
        out.update({k: v for k, v in c.items() if k in out})
    return out


def connect(runtime: Path) -> sqlite3.Connection:
    p = db_path(runtime)
    p.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(p), timeout=15)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("""CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY, phash TEXT, status TEXT, reason TEXT,
        scene TEXT, zone TEXT, materials TEXT, colors TEXT, label TEXT, score INTEGER, sub TEXT,
        w INTEGER, h INTEGER, src_w INTEGER, src_h INTEGER,
        source TEXT, source_url TEXT, author TEXT, likes INTEGER,
        notes TEXT, added_at INTEGER, added_by TEXT, used INTEGER DEFAULT 0, liked_by TEXT DEFAULT '[]',
        edited_by TEXT, updated_at INTEGER)""")
    cols = {r[1] for r in con.execute("PRAGMA table_info(items)")}
    if "disliked_by" not in cols:  # company-library-v2: 不好 votes (a library made before keeps working)
        con.execute("ALTER TABLE items ADD COLUMN disliked_by TEXT DEFAULT '[]'")
    con.execute("CREATE INDEX IF NOT EXISTS items_status ON items(status)")
    con.execute("CREATE INDEX IF NOT EXISTS items_scene_zone ON items(scene, zone)")
    return con


# ---- colours: what a picture is made of, and how near a swatch is ------------------------------------------------------
def _hex_rgb(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def _lab(rgb: tuple[float, float, float]) -> tuple[float, float, float]:
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(c) for c in rgb)
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883

    def f(t: float) -> float:
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(x), f(y), f(z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def swatch_shares(colors: list, swatches: list) -> dict:
    """How much of a picture (its measured colours, [{hex, share}]) goes to each swatch: every measured colour counts
    for the swatch nearest to it (CIE76 in Lab), so 白 and 浅粉 or 白 and 米 are told apart rather than both matching."""
    sw = [(c["name"], _lab(_hex_rgb(c["hex"]))) for c in swatches if isinstance(c, dict) and str(c.get("hex", "")).startswith("#")]
    out: dict = {}
    if not sw:
        return out
    for c in colors or []:
        try:
            l = _lab(_hex_rgb(str(c.get("hex", ""))))
        except (ValueError, TypeError):
            continue
        name = min(sw, key=lambda s: math.dist(s[1], l))[0]
        out[name] = out.get(name, 0.0) + float(c.get("share") or 0)
    return out


# ---- reading -------------------------------------------------------------------------------------------------------
def _votes(r: sqlite3.Row) -> tuple[list, list]:
    try:
        bad = json.loads(r["disliked_by"] or "[]")
    except (IndexError, KeyError):
        bad = []
    return json.loads(r["liked_by"] or "[]"), bad


def _row(r: sqlite3.Row, login: str = "", full: bool = False) -> dict:
    good, bad = _votes(r)
    d = {"id": r["id"], "status": r["status"], "scene": r["scene"] or "", "zone": r["zone"] or "",
         "materials": json.loads(r["materials"] or "[]"), "colors": [c.get("hex") for c in json.loads(r["colors"] or "[]")],
         "label": r["label"] or "", "score": r["score"] or 0, "w": r["w"], "h": r["h"], "source": r["source"] or "",
         "likes": len(good), "dislikes": len(bad), "liked": login in good, "disliked": login in bad, "used": r["used"] or 0}
    if full:
        d.update({"reason": r["reason"] or "", "sub": json.loads(r["sub"] or "{}"), "color_shares": json.loads(r["colors"] or "[]"),
                  "src_w": r["src_w"], "src_h": r["src_h"], "source_url": r["source_url"] or "", "author": r["author"] or "",
                  "source_likes": r["likes"], "notes": json.loads(r["notes"] or "{}"), "added_at": r["added_at"],
                  "added_by": r["added_by"] or "", "edited_by": r["edited_by"] or ""})
    return d


def facets(con: sqlite3.Connection, tax: dict, role: str) -> dict:
    """The tags and counts; inbox / pictures: where downloads go and where kept pictures are, company-relative."""
    counts = {"scene": {}, "zone": {}, "material": {}}
    total = 0
    for r in con.execute("SELECT scene, zone, materials FROM items WHERE status='ok'"):
        total += 1
        counts["scene"][r["scene"] or ""] = counts["scene"].get(r["scene"] or "", 0) + 1
        z = (r["scene"] or "") + "/" + (r["zone"] or "")
        counts["zone"][z] = counts["zone"].get(z, 0) + 1
        for m in json.loads(r["materials"] or "[]"):
            counts["material"][m] = counts["material"].get(m, 0) + 1
    by = {s: n for s, n in con.execute("SELECT status, COUNT(*) FROM items GROUP BY status")}
    return {"ok": True, "taxonomy": tax, "counts": counts, "total": total, "rejected": by.get("rejected", 0),
            "pending": by.get("pending", 0), "admin": role in ADMIN_ROLES,
            "inbox": LIB_DIR + "/收件", "pictures": LIB_DIR + "/" + SUBDIRS["f"]}


def list_items(con: sqlite3.Connection, tax: dict, p: dict, login: str, role: str) -> dict:
    where, args = [], []
    status = str(p.get("status") or "ok")
    if status not in ("ok", "rejected", "pending"):
        status = "ok"
    where.append("status=?")
    args.append(status)
    if p.get("scene"):
        where.append("scene=?")
        args.append(str(p["scene"]))
    if p.get("zone"):
        where.append("zone=?")
        args.append(str(p["zone"]))
    if p.get("source"):
        where.append("source=?")
        args.append(str(p["source"]))
    sort = str(p.get("sort") or "score")
    # company-library-v2: the default order is the model's score with each person's 好 / 不好 counting 10 points.
    net = "(json_array_length(liked_by) - json_array_length(COALESCE(disliked_by, '[]')))"
    order = {"score": "(score + 10 * " + net + ") DESC, added_at DESC", "new": "added_at DESC", "used": "used DESC, score DESC",
             "likes": "json_array_length(liked_by) DESC, score DESC", "people": net + " DESC, score DESC"}.get(sort, "score DESC")
    rows = con.execute("SELECT * FROM items WHERE " + " AND ".join(where) + " ORDER BY " + order, args).fetchall()
    mats = [str(m) for m in (p.get("materials") or []) if m]
    if mats:
        rows = [r for r in rows if all(m in json.loads(r["materials"] or "[]") for m in mats)]
    want = [str(s) for s in (p.get("colors") or []) if s]
    if want:
        swatches = tax.get("colors", [])
        rows = [r for r in rows if all(swatch_shares(json.loads(r["colors"] or "[]"), swatches).get(w, 0) >= 0.15 for w in want)]
    total = len(rows)
    off = max(0, int(p.get("offset") or 0))
    lim = min(120, max(1, int(p.get("limit") or 60)))
    return {"ok": True, "total": total, "items": [_row(r, login) for r in rows[off:off + lim]]}


# ---- writing -------------------------------------------------------------------------------------------------------
def _under(p: Path, root: Path) -> bool:
    try:
        p.resolve().relative_to(root.resolve())
        return True
    except (ValueError, OSError):
        return False


def enqueue(runtime: Path, company: Path, p: dict, login: str) -> dict:
    files = p.get("files") or []
    if not isinstance(files, list) or not files:
        return {"ok": False, "error": "files 是要收进来的图片路径列表"}
    ok_files = []
    for f in files[:200]:
        f = str(f or "").strip()
        if not f:
            continue
        fp = Path(f) if Path(f).is_absolute() else Path(company) / f.lstrip("/\\")
        # Only pictures already on this server's company share (where downloads land), never anywhere else.
        if not _under(fp, Path(company)) or not fp.is_file():
            continue
        if fp.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp", ".bmp"):
            continue
        ok_files.append(str(fp))
    if not ok_files:
        return {"ok": False, "error": "没有能收的图片：路径要在公司盘上、是 jpg/png/webp"}
    src = str(p.get("source") or "其他")
    job = {"id": time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6], "files": ok_files,
           "source": src if src in SOURCES else "其他", "source_url": str(p.get("source_url") or "")[:500],
           "author": str(p.get("author") or "")[:120], "likes": int(p.get("likes") or 0) if str(p.get("likes") or "0").isdigit() else 0,
           "scene": str(p.get("scene") or ""), "zone": str(p.get("zone") or ""), "label": str(p.get("label") or "")[:40],
           "added_by": login, "at": int(time.time())}
    q = queue_dir(runtime)
    q.mkdir(parents=True, exist_ok=True)
    (q / (job["id"] + ".json")).write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
    started = start_worker(runtime, company)
    return {"ok": True, "queued": len(ok_files), "job": job["id"], "worker": started}


def start_worker(runtime: Path, company: Path) -> str:
    """Run library_ingest.py once in the background, if it is not already running."""
    lock = Path(runtime) / "library-ingest.lock"
    try:
        if lock.exists() and time.time() - lock.stat().st_mtime < 600:
            return "running"
    except OSError:
        pass
    py = config(runtime).get("python") or ""
    if not py:
        try:
            py = json.loads((Path(runtime) / "ocr.json").read_text(encoding="utf-8-sig")).get("python") or ""
        except (OSError, ValueError):
            py = ""
    if not py or not Path(py).exists():
        return "no-python"
    try:
        lock.write_text("starting", encoding="utf-8")  # taken before the start, so a second call right after waits
    except OSError:
        pass
    script = Path(__file__).with_name("library_ingest.py")
    kw = {}
    if os.name == "nt":
        kw["creationflags"] = 0x08000000 | 0x00000008  # CREATE_NO_WINDOW | DETACHED_PROCESS
    log = open(Path(runtime) / "library-ingest.log", "a", encoding="utf-8")
    subprocess.Popen([py, str(script), "--runtime", str(runtime), "--company", str(company), "--once"],
                     stdout=log, stderr=log, stdin=subprocess.DEVNULL, close_fds=True, **kw)
    return "started"


def feedback(con: sqlite3.Connection, p: dict, login: str, role: str) -> dict:
    r = con.execute("SELECT * FROM items WHERE id=?", (str(p.get("id") or ""),)).fetchone()
    if not r:
        return {"ok": False, "error": "没有这张图"}
    act = {"like": "good", "unlike": "clear", "reject": "delete"}.get(str(p.get("action") or ""), str(p.get("action") or ""))
    good, bad = _votes(r)
    now = int(time.time())
    if act in ("good", "bad", "clear"):
        # One vote a person: 好 or 不好, changed by pressing the other, taken back by pressing the same again (clear).
        good = [x for x in good if x != login]
        bad = [x for x in bad if x != login]
        if act == "good":
            good.append(login)
        elif act == "bad":
            bad.append(login)
        con.execute("UPDATE items SET liked_by=?, disliked_by=?, updated_at=? WHERE id=?", (json.dumps(good), json.dumps(bad), now, r["id"]))
    elif act == "delete":
        con.execute("UPDATE items SET status='rejected', reason=?, edited_by=?, updated_at=? WHERE id=?",
                    ("删除：" + login, login, now, r["id"]))
    elif act == "restore":
        if role not in ADMIN_ROLES:
            return {"ok": False, "error": "只有管理员能把淘汰的图放回来"}
        con.execute("UPDATE items SET status='ok', reason='', edited_by=?, updated_at=? WHERE id=?", (login, now, r["id"]))
    else:
        return {"ok": False, "error": "action 是 good / bad / clear / delete / restore"}
    con.commit()
    return {"ok": True, "item": _row(con.execute("SELECT * FROM items WHERE id=?", (r["id"],)).fetchone(), login, True)}


def upload(runtime: Path, company: Path, p: dict, login: str) -> dict:
    """A picture someone adds (a find from the group chat): kept in 收件/<date>/同事分享 and taken in like any other."""
    s = str(p.get("image") or "")
    if s.startswith("data:"):
        s = s.split(",", 1)[-1]
    try:
        raw = base64.b64decode(s, validate=False)
    except (ValueError, TypeError):
        raw = b""
    if not raw:
        return {"ok": False, "error": "没收到图片"}
    if len(raw) > UPLOAD_MAX:
        return {"ok": False, "error": "图片太大（16 MB 以内）"}
    got = upscale_sr.image_size(raw)
    if not got or min(got[1], got[2]) < 1:
        return {"ok": False, "error": "这不是图片（只收 JPG、PNG、WebP、BMP）"}
    ext = got[0]
    stem = re.sub(r"[^\w\u4e00-\u9fff-]+", "_", Path(str(p.get("name") or "picture")).stem)[:40] or "picture"
    who = re.sub(r"[^\w-]+", "_", login)[:24] or "someone"
    d = lib_root(company) / "收件" / time.strftime("%Y-%m-%d") / "同事分享"
    d.mkdir(parents=True, exist_ok=True)
    f = d / ("%s-%s-%s-%s%s" % (who, time.strftime("%H%M%S"), uuid.uuid4().hex[:4], stem, ext))
    f.write_bytes(raw)
    note = str(p.get("note") or "")[:40]
    out = enqueue(runtime, company, {"files": [str(f)], "source": "同事分享", "label": note}, login)
    if out.get("ok"):
        out["file"] = f.relative_to(Path(company)).as_posix()
        out["size"] = [got[1], got[2]]
    return out


def _top(counter: dict, n: int) -> list:
    return [[k, v] for k, v in sorted(counter.items(), key=lambda kv: (-kv[1], kv[0])) if k][:n]


def taste(con: sqlite3.Connection, tax: dict) -> dict:
    """What people like: the pictures they added (同事分享) and the ones they said 好 to; and what they do not: 不好 votes
    and deletions. Areas, materials, colours (by swatch) and the labels, counted; a short text for the model and the
    assistant. Measured things only, as the library's tags (no style words are made up)."""
    pos = {"zone": {}, "material": {}, "color": {}, "label": {}}
    neg = {"zone": {}, "material": {}, "color": {}, "label": {}}
    n_pos = n_neg = 0
    swatches = tax.get("colors", [])
    for r in con.execute("SELECT * FROM items"):
        good, bad = _votes(r)
        w_pos = (1 if r["source"] == "同事分享" else 0) + len(good)
        w_neg = len(bad) + (1 if str(r["reason"] or "").startswith("删除：") else 0)
        for w, acc in ((w_pos, pos), (w_neg, neg)):
            if w <= 0:
                continue
            z = ((r["scene"] or "") + " " + (r["zone"] or "")).strip()
            acc["zone"][z] = acc["zone"].get(z, 0) + w
            for m in json.loads(r["materials"] or "[]"):
                acc["material"][m] = acc["material"].get(m, 0) + w
            for name, share in swatch_shares(json.loads(r["colors"] or "[]"), swatches).items():
                if share >= 0.2:
                    acc["color"][name] = acc["color"].get(name, 0) + w
            if r["label"]:
                acc["label"][r["label"]] = acc["label"].get(r["label"], 0) + w
        n_pos += 1 if w_pos > 0 else 0
        n_neg += 1 if w_neg > 0 else 0
    liked = {k: _top(v, 8 if k != "label" else 12) for k, v in pos.items()}
    disliked = {k: _top(v, 6) for k, v in neg.items()}
    parts = []
    if n_pos:
        parts.append("同事们亲手加进来、点了「好」的图（%d 张）多是：区域 %s；材质 %s；颜色 %s；例如：%s。" % (
            n_pos, "、".join(x[0] for x in liked["zone"][:5]) or "—", "、".join(x[0] for x in liked["material"][:5]) or "—",
            "、".join(x[0] for x in liked["color"][:5]) or "—", "、".join(x[0] for x in liked["label"][:8]) or "—"))
    if n_neg:
        parts.append("点了「不好」或删掉的（%d 张）多是：区域 %s；材质 %s；例如：%s。" % (
            n_neg, "、".join(x[0] for x in disliked["zone"][:4]) or "—", "、".join(x[0] for x in disliked["material"][:4]) or "—",
            "、".join(x[0] for x in disliked["label"][:5]) or "—"))
    return {"ok": True, "liked": liked, "disliked": disliked, "n_liked": n_pos, "n_disliked": n_neg, "text": "".join(parts)}


def retag(con: sqlite3.Connection, tax: dict, p: dict, login: str) -> dict:
    r = con.execute("SELECT * FROM items WHERE id=?", (str(p.get("id") or ""),)).fetchone()
    if not r:
        return {"ok": False, "error": "没有这张图"}
    scene = str(p.get("scene", r["scene"]) or "")
    if scene and scene not in tax.get("scenes", []):
        return {"ok": False, "error": "户外 / 室内 只能是：" + "、".join(tax.get("scenes", []))}
    zone = str(p.get("zone", r["zone"]) or "")
    if zone and zone not in (tax.get("zones", {}).get(scene) or []):
        return {"ok": False, "error": "这个区域不在「" + scene + "」的区域表里"}
    mats = p.get("materials", json.loads(r["materials"] or "[]"))
    mats = [m for m in (mats or []) if m in tax.get("materials", [])]
    label = str(p.get("label", r["label"]) or "")[:40]
    con.execute("UPDATE items SET scene=?, zone=?, materials=?, label=?, edited_by=?, updated_at=? WHERE id=?",
                (scene, zone, json.dumps(mats, ensure_ascii=False), label, login, int(time.time()), r["id"]))
    con.commit()
    return {"ok": True, "item": _row(con.execute("SELECT * FROM items WHERE id=?", (r["id"],)).fetchone(), login, True)}


def mark_used(con: sqlite3.Connection, p: dict) -> dict:
    ids = [i for i in (p.get("ids") or []) if isinstance(i, str) and ID_RE.match(i)]
    for i in ids:
        con.execute("UPDATE items SET used=used+1 WHERE id=?", (i,))
    con.commit()
    return {"ok": True, "n": len(ids)}


def status(con: sqlite3.Connection, runtime: Path) -> dict:
    q = queue_dir(runtime)
    waiting = sorted(x.name for x in q.glob("*.json")) if q.exists() else []
    tail = []
    try:
        tail = (Path(runtime) / "library-ingest.log").read_text(encoding="utf-8", errors="replace").splitlines()[-20:]
    except OSError:
        pass
    by = {s: n for s, n in con.execute("SELECT status, COUNT(*) FROM items GROUP BY status")}
    return {"ok": True, "waiting": waiting, "counts": by, "log": tail}


def handle(route: str, payload: dict, row: dict, runtime: Path, company: Path) -> tuple[int, dict]:
    login = str(row.get("login") or "")
    role = str(row.get("role") or "employee")
    p = payload if isinstance(payload, dict) else {}
    tax = taxonomy(runtime)
    con = connect(runtime)
    try:
        if route == "facets":
            return 200, facets(con, tax, role)
        if route == "list":
            return 200, list_items(con, tax, p, login, role)
        if route == "item":
            r = con.execute("SELECT * FROM items WHERE id=?", (str(p.get("id") or ""),)).fetchone()
            return (200, {"ok": True, "item": _row(r, login, True)}) if r else (404, {"ok": False, "error": "没有这张图"})
        if route == "feedback":
            out = feedback(con, p, login, role)
            return (200 if out.get("ok") else 400), out
        if route == "tag":
            out = retag(con, tax, p, login)
            return (200 if out.get("ok") else 400), out
        if route == "ingest":
            out = enqueue(runtime, company, p, login)
            return (200 if out.get("ok") else 400), out
        if route == "used":
            return 200, mark_used(con, p)
        if route == "upload":
            out = upload(runtime, company, p, login)
            return (200 if out.get("ok") else 400), out
        if route == "taste":
            return 200, taste(con, tax)
        if route == "status":
            return 200, status(con, runtime)
        return 404, {"ok": False, "error": "没有这个功能：" + route}
    finally:
        con.close()


def image_file(company: Path, item_id: str, size: str) -> Path | None:
    """t the small one, f the cleaned full one, o the picture as it came in (company-upscale-v1: 「看原图」; it keeps
    its own type: .jpg, .png, .webp ...)."""
    if not ID_RE.match(item_id or ""):
        return None
    if size == "o":
        for p in sorted((lib_root(company) / SUBDIRS["o"]).glob(item_id + ".*")):
            if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".bmp") and p.is_file():
                return p
        return None
    p = lib_root(company) / SUBDIRS.get(size, "缩略图") / (item_id + ".jpg")
    return p if p.is_file() else None


IMG_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".bmp": "image/bmp"}


if __name__ == "__main__":
    # A quick look from the command line: python library_api.py <runtime> <company> <route> [json]
    rt, co, route = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    body = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
    print(json.dumps(handle(route, body, {"login": "cli", "role": "admin"}, rt, co), ensure_ascii=False, indent=1)[:4000])
