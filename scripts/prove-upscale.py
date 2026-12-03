#!/usr/bin/env python3
"""company-upscale-v1: AI 放大 on the site's graphics card (server/upscale_sr.py), with a stand-in for SeedVR2's
command line (it only resizes), so no graphics card is needed.

The button's queue end to end (run → status → picture, only for the person who asked or an admin, already-large
pictures refused, no SeedVR2 set up refused), the 素材库: a new picture enlarged at once and AI-upscaled at the end of
the run (full picture and thumbnail replaced, the note says so, the original kept), the ones already kept redone,
and the wiring: people-api routes, the desk's routes, the 超分 / 还原 bar, 「看原图」. Prints UPSCALE_PROVE_OK=1.
"""
import base64
import io
import json
import sqlite3
import sys
import tempfile
import textwrap
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
import upscale_sr as up  # noqa: E402

from PIL import Image  # noqa: E402

FAKE_CLI = textwrap.dedent('''
    # Stand-in for SeedVR2's inference_cli.py: <in dir> --output <dir> --resolution <short>; resizes each png.
    import sys
    from pathlib import Path
    from PIL import Image
    a = sys.argv[1:]
    src = Path(a[0]); out = Path(a[a.index("--output") + 1]); short = int(a[a.index("--resolution") + 1])
    assert "--dit_model" in a and "--model_dir" in a and "--cache_dit" in a
    out.mkdir(parents=True, exist_ok=True)
    for p in sorted(src.glob("*.png")):
        im = Image.open(p).convert("RGB")
        k = short / min(im.size)
        w, h = round(im.size[0] * k), round(im.size[1] * k)
        im.resize((w - w % 2, h - h % 2)).save(out / p.name)
        print("\\U0001f4ca saved", p.name)  # SeedVR2 prints emoji: the runner must not break on them
''')


def check(cond, what):
    if not cond:
        raise SystemExit("FAIL " + what)


def picture(w, h, color=(200, 120, 90)):
    im = Image.new("RGB", (w, h), color)
    for x in range(0, w, 7):
        for y in range(0, h, 9):
            im.putpixel((x, y), (20, 60, 30))
    return im


def b64png(im):
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    tmp = Path(tempfile.mkdtemp(prefix="up-prove-"))
    rt = tmp / "runtime"
    rt.mkdir()

    # Sizes: twice as large, at least 1080, at most max_short; nothing when it is already about that large.
    check(up.target_for(564, 765, 2160) == 1128, "564 short → 1128")
    check(up.target_for(500, 400, 2160) == 1080, "small → at least 1080")
    check(up.target_for(1024, 1536, 2160) == 2048, "a generated 1024×1536 → 2048")
    check(up.target_for(1080, 1620, 2160) == 2160, "capped at max_short")
    check(up.target_for(2000, 3000, 2160) == 0, "already large: nothing")

    # Not set up: the button says so, the library does nothing.
    check(up.config(rt) is None, "no upscale.json")
    st, out = up.handle("run", {"image": b64png(picture(400, 300))}, {"login": "amy", "role": "employee"}, rt)
    check(st == 400 and "没装" in out["error"], "no SeedVR2: refused with a reason")
    st, out = up.handle("config", {}, {"login": "amy"}, rt)
    check(st == 200 and out["available"] is False, "config: not available")

    cli = tmp / "fake_cli.py"
    cli.write_text(FAKE_CLI, encoding="utf-8")
    (tmp / "models").mkdir()
    (rt / "upscale.json").write_text(json.dumps({"python": sys.executable, "cli": str(cli), "model_dir": str(tmp / "models")}), encoding="utf-8")
    check(up.config(rt)["max_short"] == 2160, "set up, default max_short")

    # One batch: each source to its destination, at the short side asked.
    a, b = tmp / "a.png", tmp / "b.jpg"
    picture(300, 450).save(a)
    picture(500, 400).convert("RGB").save(b, "JPEG")
    oks = up.run(rt, [(a, tmp / "a.out.jpg"), (b, tmp / "b.out.png"), (tmp / "missing.png", tmp / "c.out.jpg")], 1080, log=lambda *x: None)
    check(oks == [True, True, False], "two done, the missing one failed alone")
    check(min(Image.open(tmp / "a.out.jpg").size) == 1080 and Image.open(tmp / "a.out.jpg").format == "JPEG", "jpg out, short 1080")
    check(Image.open(tmp / "b.out.png").format == "PNG", "png out")
    check(not (rt / "gpu.lock").exists() and not any((rt / "upscale-work").iterdir()), "lock released, work dir cleaned")

    # The picture's size from its header only (people-api's Python has no Pillow at BIGDAY).
    for fmt, ext, kw in (("PNG", ".png", {}), ("JPEG", ".jpg", {}), ("JPEG", ".jpg", {"progressive": True}), ("WEBP", ".webp", {}),
                         ("WEBP", ".webp", {"lossless": True}), ("BMP", ".bmp", {})):
        buf = io.BytesIO()
        picture(333, 517).save(buf, fmt, **kw)
        check(up.image_size(buf.getvalue()) == (ext, 333, 517), "header size: %s %s" % (fmt, kw))
    check(up.image_size(b"GIF89a....") is None and up.image_size(b"") is None, "other files: none")
    import subprocess
    code = ("import sys; sys.modules['PIL'] = None; sys.path.insert(0, %r); import upscale_sr as u; from pathlib import Path; "
            "st, out = u.handle('run', {'image': %r}, {'login': 'amy'}, Path(%r)); print(st, out.get('ok'), out.get('error', ''))"
            % (str(ROOT / "server"), b64png(picture(300, 200)), str(rt)))
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=60)
    check(r.stdout.startswith("200 True"), "queued without Pillow in the people service: %s %s" % (r.stdout, r.stderr[-300:]))

    # The button: refused pictures.
    amy = {"login": "amy", "role": "employee"}
    st, out = up.handle("run", {"image": "data:image/png;base64,bm90IGFuIGltYWdl"}, amy, rt)
    check(st == 400 and "读不了" in out["error"], "not a picture")
    st, out = up.handle("run", {"image": b64png(picture(2100, 2600))}, amy, rt)
    check(st == 400 and "够清楚" in out["error"], "already large")
    # The button end to end: queued, the worker started in the background, done, the picture only for amy or an admin.
    st, out = up.handle("run", {"image": b64png(picture(600, 900))}, amy, rt)
    check(st == 200 and out["to_w"] == 1200 and out["to_h"] == 1800 and len(out["job"]) == 16, "queued: 600×900 → 1200×1800")
    job = out["job"]
    st, other = up.handle("status", {"job": job}, {"login": "bob", "role": "employee"}, rt)
    check(st == 404, "someone else cannot see the job")
    for _ in range(120):
        st, s = up.handle("status", {"job": job}, amy, rt)
        if s.get("state") in ("done", "failed"):
            break
        time.sleep(0.5)
    check(s.get("state") == "done", "the worker finished the job: %s" % s)
    f = up.image_file(rt, job, "amy")
    check(f is not None and Image.open(f).size == (1200, 1800), "the upscaled picture")
    check(up.image_file(rt, job, "bob") is None and up.image_file(rt, job, "boss", admin=True) is not None, "picture: owner or admin only")
    check(up.image_file(rt, "../../x", "amy") is None, "job ids only")
    st, s = up.handle("status", {"job": job}, {"login": "boss", "role": "admin"}, rt)
    check(st == 200, "an admin sees any job")

    # The 素材库: a waiting picture AI-upscaled at the end of the run, an old one redone.
    try:
        import library_api as lib
        import library_ingest as ing
    except ImportError as e:
        raise SystemExit("FAIL library worker imports: %s" % e)
    co = tmp / "company"
    co.mkdir()
    root = lib.lib_root(co)
    for d in lib.SUBDIRS.values():
        (root / d).mkdir(parents=True)
    con = lib.connect(rt)
    con.row_factory = sqlite3.Row
    small = picture(560, 760)
    for iid, notes in (("a" * 16, {"upscaled": ing.UP_WAIT}), ("b" * 16, {"upscaled": "放大（Lanczos，未装超分）"}), ("c" * 16, {})):
        big = small.resize((1080, round(760 * 1080 / 560)))
        big.save(root / lib.SUBDIRS["f"] / (iid + ".jpg"), "JPEG")
        big.copy().resize((300, 400)).save(root / lib.SUBDIRS["t"] / (iid + ".jpg"), "JPEG")
        small.save(root / lib.SUBDIRS["o"] / (iid + ".png"))
        con.execute("INSERT INTO items (id, phash, status, scene, zone, materials, colors, label, score, w, h, src_w, src_h, source, added_at, liked_by, notes, sub) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (iid, iid, "ok", "户外", "主仪式", "[]", "[]", "x", 80, big.size[0], big.size[1],
                     560 if iid != "c" * 16 else 1200, 760 if iid != "c" * 16 else 1600, "往期案例", 1, "[]", json.dumps(notes, ensure_ascii=False), "{}"))
    con.commit()
    ing.sr_dir(rt).mkdir(parents=True)
    small.save(ing.sr_dir(rt) / ("a" * 16 + ".png"))
    cfg = lib.config(rt)
    check("esrgan" not in cfg, "no Real-ESRGAN setting any more")
    lock = rt / "library-ingest.lock"
    lock.write_text("x")
    check(ing.sr_redo(con, rt, co, cfg) == 1, "redo: the plain one (b) waits, the waiting one (a) is not doubled, the large one (c) not")
    n = ing.sr_pending(con, rt, co, cfg, lock)
    check(n == 2, "two AI-upscaled: %s" % n)
    for iid in ("a" * 16, "b" * 16):
        r = con.execute("SELECT w, h, notes FROM items WHERE id=?", (iid,)).fetchone()
        check(json.loads(r["notes"])["upscaled"] == ing.UP_AI and min(r["w"], r["h"]) == 1080, "note and size for " + iid[0])
        check(Image.open(root / lib.SUBDIRS["t"] / (iid + ".jpg")).size == (480, 640), "grid picture redone: 3:4, 480x640")
        check((root / lib.SUBDIRS["o"] / (iid + ".png")).is_file(), "the original kept")
    check(not list(ing.sr_dir(rt).glob("*")), "nothing left waiting")
    check(lib.image_file(co, "a" * 16, "o").suffix == ".png" and lib.IMG_TYPES[".png"] == "image/png", "看原图: the original, its own type")
    con.close()

    # A job queued while the worker is busy upscaling (start_worker saw it running) is still taken before it leaves.
    q = lib.queue_dir(rt)
    q.mkdir(parents=True, exist_ok=True)
    (q / "a-first.json").write_text(json.dumps({"id": "first", "files": ["x.jpg"]}), encoding="utf-8")
    taken, real = [], (ing.take, ing.retry_pending, ing.sr_pending)
    def fake_sr(*a, **k):
        if not (q / "done" / "b-late.json").exists() and not (q / "b-late.json").exists():
            (q / "b-late.json").write_text(json.dumps({"id": "late", "files": ["y.jpg"]}), encoding="utf-8")
        return 0
    ing.take = lambda con, rt_, co_, cfg_, tax_, f, job: taken.append(job["id"]) or {"result": "ok"}
    ing.retry_pending = lambda *a, **k: 0
    ing.sr_pending = fake_sr
    try:
        ing.run_once(rt, co)
    finally:
        ing.take, ing.retry_pending, ing.sr_pending = real
    check(taken == ["first", "late"] and not list(q.glob("*.json")), "a job queued during the upscaling is taken too: %s" % taken)

    # The grid's pictures: the middle 3:4 of any shape; --thumbs makes them all again.
    check(ing.thumb(Image.new("RGB", (2000, 800))).size == (480, 640) and ing.thumb(Image.new("RGB", (900, 2000))).size == (480, 640), "3:4 from wide and tall")
    check(ing.thumb(Image.new("RGB", (300, 300))).size == (225, 300), "a small one is cut to 3:4, not enlarged")
    con = lib.connect(rt)
    check(ing.redo_thumbs(con, co) >= 3 and Image.open(root / lib.SUBDIRS["t"] / ("c" * 16 + ".jpg")).size == (480, 640), "--thumbs")
    con.close()
    cl2 = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "client.js").read_text(encoding="utf-8")
    check("grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); grid-auto-rows: max-content" in cl2 and "columns: 220px" not in cl2, "the 素材库 grid lines up (no CSS columns)")
    check("function loadMore()" in cl2 and "offset: list.items.length" in cl2 and "onScroll: onGridScroll" in cl2, "the next 120 when scrolled")

    # company-library-dedupe-v1: the same picture resized or turned left to right is a duplicate; another is not.
    from PIL import ImageOps
    import random
    def scene(seed):
        rnd = random.Random(seed)
        im = Image.new("RGB", (900, 1200), (rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255)))
        dr = __import__("PIL.ImageDraw", fromlist=["ImageDraw"]).Draw(im)
        for _ in range(60):
            x, y = rnd.randint(0, 800), rnd.randint(0, 1100)
            dr.rectangle((x, y, x + rnd.randint(40, 300), y + rnd.randint(40, 300)), fill=(rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255)))
        return im
    A, B = scene(11), scene(12)
    pa, pa_m = ing.phash(A), ing.phash(ImageOps.mirror(A))
    check(ing.same_picture(ing.phash(A.resize((630, 840))), "", pa), "the same picture smaller is a duplicate")
    check(ing.same_picture(ing.phash(ImageOps.mirror(A)), ing.phash(A), pa), "turned left to right is a duplicate")
    check(not ing.same_picture(ing.phash(B), ing.phash(ImageOps.mirror(B)), pa), "another picture is not")
    rt2, co2 = tmp / "rt-dup", tmp / "co-dup"
    rt2.mkdir()
    root2 = lib.lib_root(co2)
    for d in lib.SUBDIRS.values():
        (root2 / d).mkdir(parents=True)
    con = lib.connect(rt2)
    for iid, pic, source, score in (("1" * 16, A, "往期案例", 50), ("2" * 16, A.resize((700, 933)), "小红书", 92),
                                    ("3" * 16, B, "小红书", 80), ("4" * 16, ImageOps.mirror(B), "小红书", 75)):
        pic.save(root2 / lib.SUBDIRS["o"] / (iid + ".jpg"), "JPEG", quality=90)
        con.execute("INSERT INTO items (id, phash, status, scene, zone, materials, colors, label, score, w, h, src_w, src_h, source, added_at, liked_by, notes, sub) "
                    "VALUES (?,?,'ok','户外','主仪式','[]','[]','x',?,1,1,1,1,?,1,'[]','{}','{}')", (iid, ing.phash(pic), score, source))
    con.commit()
    check(ing.dedupe(con, co2) == 2, "two duplicates turned away")
    st = {r["id"][0]: (r["status"], r["reason"] or "") for r in con.execute("SELECT id, status, reason FROM items")}
    con.close()
    check(st["1"][0] == "ok" and st["2"] == ("rejected", "重复：和 " + "1" * 16 + " 是同一张图"), "the company's own stays, the repost goes: %s" % st)
    check(st["3"][0] == "ok" and st["4"][0] == "rejected" and "3" * 16 in st["4"][1], "of two posts the higher score stays, the mirrored one goes")

    # Wiring.
    pa = (ROOT / "server" / "people-api.py").read_text(encoding="utf-8")
    check('path.startswith("/company/ext/upscale/")' in pa and "upscale_sr.handle(" in pa and "_upscale_img(" in pa, "people service routes")
    check('size if size in ("f", "o") else "t"' in pa, "people service serves originals")
    ix = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "index.js").read_text(encoding="utf-8")
    check('path: "/company/upscale/call"' in ix and 'path: "/company/upscale/img"' in ix and 'path: "/company/upscale/save"' in ix and '"x-tdh-upscale"' in ix, "desk routes")
    gm = (ROOT / "desk" / "plugins" / "company-grok-media" / "lib" / "client.js").read_text(encoding="utf-8")
    check('button("超分", false)' in gm and '"还原"' in gm and "upscaleImg(img)" in gm and "restoreImg(img)" in gm and '"x-tdh-upscale": "1"' in gm, "the 超分 / 还原 bar")
    check('button("局部修改", true)' in gm and "openEditor(img)" in gm, "局部修改 still on the bar")
    cl = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "client.js").read_text(encoding="utf-8")
    check('"看原图"' in cl and 'libImg(sel.id, orig ? "o" : "f")' in cl, "看原图 in the 素材库")
    ing_src = (ROOT / "server" / "library_ingest.py").read_text(encoding="utf-8")
    check("realesrgan" not in ing_src.lower(), "Real-ESRGAN gone from the worker")
    print("UPSCALE_PROVE_OK=1")


if __name__ == "__main__":
    main()
