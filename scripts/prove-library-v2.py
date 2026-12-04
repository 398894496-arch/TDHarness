#!/usr/bin/env python3
"""company-library-v2: the 素材库's people side (server/library_api.py, server/library_ingest.py).

BIGDAY, 2026-12-04 (bobi): 人来评分好还是不好、人可以删除不好的；人为可以有添加的入口（群里分享的好图），系统从这些分享里学大家
越来越想看什么. Proved here: one 好 / 不好 vote a person (switching, taking back; the old like / unlike / reject still
work), anyone deletes with their name and only an admin brings it back, the default order counts the votes, an older
library gets the new column, a picture someone adds is checked by its header (the people service has no Pillow), kept
in 收件/<date>/同事分享 and queued as 同事分享 by that person, the taste summed up from what people add and vote, and
the intake treating 同事分享 like the company's own work and giving the model the taste. Prints LIBRARY_V2_PROVE_OK=1.
"""
import base64
import io
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
import library_api as lib  # noqa: E402


def check(cond, what):
    if not cond:
        raise SystemExit("FAIL " + what)


def png(w=640, h=800):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (200, 180, 160)).save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    tmp = Path(tempfile.mkdtemp(prefix="lib2-prove-"))
    rt, co = tmp / "runtime", tmp / "company"
    rt.mkdir()
    co.mkdir()
    (rt / "library-taxonomy.json").write_text((ROOT / "server" / "library-taxonomy.example.json").read_text(encoding="utf-8"), encoding="utf-8")

    # An older library (no 不好 column) keeps working: connect adds it.
    old = sqlite3.connect(str(rt / "library.sqlite"))
    old.execute("""CREATE TABLE items (id TEXT PRIMARY KEY, phash TEXT, status TEXT, reason TEXT, scene TEXT, zone TEXT, materials TEXT,
        colors TEXT, label TEXT, score INTEGER, sub TEXT, w INTEGER, h INTEGER, src_w INTEGER, src_h INTEGER, source TEXT, source_url TEXT,
        author TEXT, likes INTEGER, notes TEXT, added_at INTEGER, added_by TEXT, used INTEGER DEFAULT 0, liked_by TEXT DEFAULT '[]',
        edited_by TEXT, updated_at INTEGER)""")
    rows = [("a" * 16, "户外", "主仪式", ["原木", "鲜花绿植"], [{"hex": "#F3F1EC", "share": 0.6}], 95, "小红书", "原木框架"),
            ("b" * 16, "户外", "签到", ["纸艺"], [{"hex": "#EBC5C8", "share": 0.7}], 80, "小红书", "纸艺签到墙"),
            ("c" * 16, "室内", "宴会桌", ["水晶"], [{"hex": "#A8262B", "share": 0.5}], 88, "Instagram", "水晶烛台"),
            ("d" * 16, "户外", "主仪式", ["布幔纱幔"], [{"hex": "#F3F1EC", "share": 0.8}], 70, "同事分享", "白纱拱门")]
    for iid, sc, zo, mats, cols, score, src, label in rows:
        old.execute("INSERT INTO items (id, phash, status, scene, zone, materials, colors, label, score, w, h, source, added_at, notes, sub) "
                    "VALUES (?,?,'ok',?,?,?,?,?,?,1080,1440,?,1,'{}','{}')", (iid, iid, sc, zo, json.dumps(mats, ensure_ascii=False), json.dumps(cols), label, score, src))
    old.commit()
    old.close()
    con = lib.connect(rt)
    check("disliked_by" in {r[1] for r in con.execute("PRAGMA table_info(items)")}, "an older library gets the 不好 column")
    con.close()

    amy, bob, boss = {"login": "amy", "role": "employee"}, {"login": "bob", "role": "employee"}, {"login": "boss", "role": "admin"}

    def call(route, body, who=amy):
        return lib.handle(route, body, who, rt, co)

    # One vote a person.
    st, r = call("feedback", {"id": "b" * 16, "action": "good"})
    check(st == 200 and r["item"]["likes"] == 1 and r["item"]["liked"] and not r["item"]["disliked"], "好")
    st, r = call("feedback", {"id": "b" * 16, "action": "bad"})
    check(r["item"]["likes"] == 0 and r["item"]["dislikes"] == 1 and r["item"]["disliked"], "switching to 不好 takes the 好 away")
    st, r = call("feedback", {"id": "b" * 16, "action": "clear"})
    check(r["item"]["likes"] == 0 and r["item"]["dislikes"] == 0, "taking the vote back")
    st, r = call("feedback", {"id": "b" * 16, "action": "like"}, bob)
    check(r["item"]["likes"] == 1 and r["item"]["liked"], "the old like still works (bob)")
    call("feedback", {"id": "b" * 16, "action": "good"})
    st, r = call("feedback", {"id": "a" * 16, "action": "bad"})
    call("feedback", {"id": "a" * 16, "action": "bad"}, bob)

    # The default order counts the votes (10 points each); 大家觉得好 is the votes alone.
    st, l = call("list", {})
    ids = [i["id"][0] for i in l["items"]]
    check(ids == ["b", "c", "a", "d"], "default order: b 80 + 2 好 = 100, c 88, a 95 - 2 不好 = 75, d 70: %s" % ids)
    by = {i["id"][0]: i for i in l["items"]}
    check(by["b"]["likes"] == 2 and by["a"]["dislikes"] == 2 and by["a"]["disliked"] and not by["a"]["liked"], "a card carries the counts and my own vote")
    st, l = call("list", {"sort": "people"})
    check(l["items"][0]["id"] == "b" * 16 and l["items"][-1]["id"] == "a" * 16, "大家觉得好")

    # Anyone deletes, with their name; only an admin brings it back.
    st, r = call("feedback", {"id": "a" * 16, "action": "delete"}, bob)
    check(st == 200 and r["item"]["status"] == "rejected" and r["item"]["reason"] == "删除：bob", "deleted, with who")
    st, r = call("feedback", {"id": "a" * 16, "action": "restore"})
    check(st == 400 and "管理员" in r["error"], "an employee cannot bring it back")
    st, r = call("feedback", {"id": "a" * 16, "action": "restore"}, boss)
    check(st == 200 and r["item"]["status"] == "ok", "an admin can")
    call("feedback", {"id": "c" * 16, "action": "reject"})
    check(lib.connect(rt).execute("SELECT reason FROM items WHERE id=?", ("c" * 16,)).fetchone()[0] == "删除：amy", "the old reject is a delete")

    # Adding a picture (a find from the group chat).
    st, r = call("upload", {"image": "data:image/png;base64," + base64.b64encode(b"not a picture").decode(), "name": "x.png"})
    check(st == 400 and "不是图片" in r["error"], "not a picture: refused")
    st, r = call("upload", {"image": ""})
    check(st == 400, "nothing: refused")
    st, r = call("upload", {"image": png(), "name": "群里看到的 拱门.png", "note": "白纱拱门"})
    check(st == 200 and r["queued"] == 1 and r["size"] == [640, 800], "a picture: queued (%s)" % r)
    f = co / r["file"]
    check(f.is_file() and f.parent.name == "同事分享" and f.parent.parent.parent.name == "收件" and f.name.startswith("amy-") and f.suffix == ".png", "kept in 收件/<date>/同事分享 by amy: %s" % r["file"])
    job = json.loads(next((rt / "library-queue").glob("*.json")).read_text(encoding="utf-8"))
    check(job["source"] == "同事分享" and job["added_by"] == "amy" and job["label"] == "白纱拱门" and job["files"] == [str(f)], "queued as 同事分享 by amy")
    check("同事分享" in lib.SOURCES and lib.OWN_SOURCES == ("往期案例", "同事分享"), "同事分享 is a source, and one of the company's own")

    # The people service runs on a Python without Pillow: adding still works there.
    code = ("import sys; sys.modules['PIL'] = None; sys.path.insert(0, %r); import library_api as l; from pathlib import Path; "
            "st, r = l.handle('upload', {'image': %r, 'name': 'p.png'}, {'login': 'amy'}, Path(%r), Path(%r)); print(st, r.get('ok'), r.get('error', ''))"
            % (str(ROOT / "server"), png(300, 200), str(rt), str(co)))
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=60)
    check(out.stdout.startswith("200 True"), "added without Pillow: %s %s" % (out.stdout, out.stderr[-300:]))

    # What people like, summed up: added (同事分享) and 好 count for, 不好 and deleted against.
    st, t = call("taste", {})
    check(st == 200 and t["n_liked"] == 2 and t["n_disliked"] >= 2, "liked: b (2 好) and d (added); disliked: a (2 不好), c (deleted): %s" % t)
    zones = dict(map(tuple, t["liked"]["zone"]))
    check(zones.get("户外 签到") == 2 and zones.get("户外 主仪式") == 1, "areas weighted by votes: %s" % zones)
    check("纸艺" in dict(map(tuple, t["liked"]["material"])) and "白纱拱门" in dict(map(tuple, t["liked"]["label"])), "materials and labels")
    check("户外 主仪式" in dict(map(tuple, t["disliked"]["zone"])) and "水晶" in dict(map(tuple, t["disliked"]["material"])), "what they vote down")
    check(t["text"].startswith("同事们亲手加进来、点了「好」的图（2 张）") and "点了「不好」或删掉的" in t["text"], "a text for the model and the assistant")

    # The intake: 同事分享 like the company's own work (smaller kept, never turned away by score), the taste in the prompt,
    # a picture already kept counts as that person's 好.
    ing = (ROOT / "server" / "library_ingest.py").read_text(encoding="utf-8")
    check('own = job.get("source") in lib.OWN_SOURCES' in ing and 'if r["source"] not in lib.OWN_SOURCES:' in ing, "同事分享 is not turned away by score")
    check('cfg["people_taste"] = lib.taste(' in ing and 'if cfg.get("people_taste"):' in ing and "同事们的实际偏好" in ing, "the taste goes into the scoring prompt")
    check('job.get("source") == "同事分享" and who' in ing and 'good = [x for x in json.loads(r["liked_by"] or "[]") if x != who] + [who]' in ing, "adding one already kept is a 好")

    # The skills.
    ml = (ROOT / "desk" / "pack" / "common" / "skills" / "material-library" / "SKILL.md").read_text(encoding="utf-8")
    check("`/taste`" in ml and "`/upload`" in ml and "同事分享" in ml and "dislikes" in ml, "material-library: taste, adding, votes")
    wi = (ROOT / "desk" / "pack" / "common" / "skills" / "wedding-design-intent" / "SKILL.md").read_text(encoding="utf-8")
    check("## 7. 用素材库的图替换某一块" in wi and "没写清楚就先问一句是哪一块" in wi and "只换这一张" in wi and "`/used`" in wi, "wedding-design-intent: replacing one picture")
    print("LIBRARY_V2_PROVE_OK=1")


if __name__ == "__main__":
    main()
