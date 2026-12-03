#!/usr/bin/env python3
"""company-library-v1: the 素材库's server side (server/library_api.py) and its wiring.

Filters by 场景 / 区域 / 材质 / 颜色 (measured colours, near a swatch), only pictures on the company share are taken
in, only an admin brings a turned-away picture back, a correction stays inside the site's tag list, pictures are
served only by a 16-hex id. Then the wiring: the people service's routes, the desk's call and picture routes, the
素材库 tab (site key library), the skill. Prints LIBRARY_PROVE_OK=1.
"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
import library_api as lib  # noqa: E402


def check(cond, what):
    if not cond:
        raise SystemExit("FAIL " + what)


def main():
    tmp = Path(tempfile.mkdtemp(prefix="lib-prove-"))
    rt, co = tmp / "runtime", tmp / "company"
    rt.mkdir()
    co.mkdir()
    (rt / "library-taxonomy.json").write_text((ROOT / "server" / "library-taxonomy.example.json").read_text(encoding="utf-8"), encoding="utf-8")
    tax = lib.taxonomy(rt)
    check("户外" in tax["scenes"] and "主仪式" in tax["zones"]["户外"] and "原木" in tax["materials"], "the example taxonomy loads")
    check(not any(k in tax for k in ("styles", "style")), "no style tags")

    con = lib.connect(rt)
    rows = [
        ("a" * 16, "ok", "户外", "主仪式", ["原木", "鲜花绿植"], [{"hex": "#F3F1EC", "share": 0.5}, {"hex": "#3E5A34", "share": 0.4}], 88),
        ("b" * 16, "ok", "户外", "签到", ["纸艺"], [{"hex": "#EBC5C8", "share": 0.7}], 75),
        ("c" * 16, "ok", "室内", "宴会桌", ["水晶", "金属"], [{"hex": "#A8262B", "share": 0.5}, {"hex": "#C8A56A", "share": 0.3}], 81),
        ("d" * 16, "rejected", "户外", "主仪式", ["原木"], [{"hex": "#F3F1EC", "share": 0.9}], 30),
    ]
    for iid, st, sc, zo, mats, cols, score in rows:
        con.execute("INSERT INTO items (id, phash, status, scene, zone, materials, colors, label, score, w, h, source, added_at, liked_by, notes, sub) "
                    "VALUES (?,?,?,?,?,?,?,?,?,1600,1200,'小红书',1,'[]','{}','{}')",
                    (iid, iid, st, sc, zo, json.dumps(mats, ensure_ascii=False), json.dumps(cols), "标签", score))
    con.commit()
    con.close()
    emp = {"login": "amy", "role": "employee"}
    adm = {"login": "boss", "role": "admin"}

    def call(route, body, who=emp):
        return lib.handle(route, body, who, rt, co)

    st, f = call("facets", {})
    check(st == 200 and f["total"] == 3 and f["counts"]["scene"]["户外"] == 2 and f["inbox"].endswith("收件"), "facets: counts of what is kept")
    st, l = call("list", {})
    check([i["id"] for i in l["items"]] == ["a" * 16, "c" * 16, "b" * 16], "kept ones, best score first; the turned-away one not listed")
    st, l = call("list", {"scene": "户外", "zone": "主仪式"})
    check([i["id"] for i in l["items"]] == ["a" * 16], "scene then area")
    st, l = call("list", {"materials": ["水晶", "金属"]})
    check([i["id"] for i in l["items"]] == ["c" * 16], "materials: all of them")
    st, l = call("list", {"colors": ["深绿"]})
    check([i["id"] for i in l["items"]] == ["a" * 16], "colours: measured share near the swatch")
    st, l = call("list", {"colors": ["浅粉"]})
    check([i["id"] for i in l["items"]] == ["b" * 16], "colours: pink")
    sh = lib.swatch_shares([{"hex": "#F5F3EE", "share": 0.6}, {"hex": "#E9C3C7", "share": 0.3}], tax["colors"])
    check(round(sh.get("白", 0), 2) == 0.6 and round(sh.get("浅粉", 0), 2) == 0.3 and "黑" not in sh, "each measured colour counts for its nearest swatch")

    # Taking in: only pictures on the company share.
    outside = tmp / "elsewhere.jpg"
    outside.write_bytes(b"x")
    st, r = call("ingest", {"files": [str(outside)], "source": "小红书"})
    check(st == 400 and not r["ok"], "a file outside the company share is not taken in")
    (co / "_素材库" / "收件").mkdir(parents=True)
    pic = co / "_素材库" / "收件" / "p.jpg"
    pic.write_bytes(b"x")
    (co / "_素材库" / "收件" / "notes.txt").write_text("x")
    st, r = call("ingest", {"files": ["_素材库/收件/p.jpg", str(co / "_素材库" / "收件" / "notes.txt"), "../escape.jpg"], "source": "小红书"})
    check(st == 200 and r["queued"] == 1, "company-relative path taken, a text file and an escape are not")
    job = json.loads(next((rt / "library-queue").glob("*.json")).read_text(encoding="utf-8"))
    check(job["files"] == [str(pic)] and job["added_by"] == "amy", "the queued job")

    # Feedback.
    st, r = call("feedback", {"id": "a" * 16, "action": "like"})
    check(st == 200 and r["item"]["liked"] and r["item"]["likes"] == 1, "like")
    st, r = call("feedback", {"id": "b" * 16, "action": "reject"})
    check(st == 200 and r["item"]["status"] == "rejected", "anyone turns one away")
    st, r = call("feedback", {"id": "b" * 16, "action": "restore"})
    check(st == 400 and "管理员" in r["error"], "an employee cannot bring it back")
    st, r = call("feedback", {"id": "b" * 16, "action": "restore"}, adm)
    check(st == 200 and r["item"]["status"] == "ok", "an admin can")

    # Corrections stay inside the site's tags.
    st, r = call("tag", {"id": "a" * 16, "zone": "吊顶灯光"})
    check(st == 400, "a zone of the other scene is refused")
    st, r = call("tag", {"id": "a" * 16, "materials": ["原木", "随便写的"], "label": "原木框架&缠绕式花艺"})
    check(st == 200 and r["item"]["materials"] == ["原木"] and r["item"]["label"] == "原木框架&缠绕式花艺" and r["item"]["edited_by"] == "amy", "tag fix")

    st, r = call("used", {"ids": ["a" * 16, "../x"]})
    check(r["n"] == 1, "used: only real ids")
    check(lib.image_file(co, "../../x", "f") is None and lib.image_file(co, "a" * 16, "f") is None, "pictures only by id, and only if there")

    # Wiring.
    pa = (ROOT / "server" / "people-api.py").read_text(encoding="utf-8")
    check('path.startswith("/company/ext/library/")' in pa and "library_api.handle(" in pa and "_library_img(" in pa, "people service routes")
    ix = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "index.js").read_text(encoding="utf-8")
    check('path: "/company/library/call"' in ix and 'path: "/company/library/img"' in ix and 'x-tdh-library' in ix, "desk routes")
    cl = (ROOT / "desk" / "plugins" / "company-shell" / "lib" / "client.js").read_text(encoding="utf-8")
    check('{ id: LIB_PANEL, label: "素材库", site: "library" }' in cl and "key: LIB_PANEL" in cl and "function LibraryPage()" in cl, "the 素材库 tab and page")
    check('"X-TDH-Library": "1"' in cl, "the page sends the header")
    sp = (ROOT / "server" / "site-patches" / "patch_site_brand.py").read_text(encoding="utf-8")
    check('"mail", "library"' in sp and "site-tabs-unknown" in sp, "a site can turn the tab on")
    sk = (ROOT / "desk" / "pack" / "common" / "skills" / "material-library" / "SKILL.md").read_text(encoding="utf-8")
    check("name: material-library" in sk and "/ingest" in sk and "/list" in sk and "/used" in sk and "立刻停" in sk, "the skill")
    # Desks outside the server reach these through the site's Caddy (company_ext routes are not let through unless
    # named): library.caddy sends both to the people service, and its installer puts it in runtime\caddy\ext.
    cad = (ROOT / "server" / "library" / "library.caddy").read_text(encoding="utf-8")
    for route in ("/company/ext/library/*", "/company/ext/upscale/*"):
        check(("handle " + route + " {") in cad, "Caddy lets " + route + " through")
    check(cad.count("reverse_proxy 127.0.0.1:4181") == 2 and cad.count("{") == cad.count("}"), "to the people service, braces balanced")
    inst = (ROOT / "server" / "library" / "install-library.ps1").read_bytes()
    check(all(b < 128 for b in inst), "installer is ASCII (Windows PowerShell 5.1)")
    it = inst.decode("ascii")
    check("caddy\\ext\\library.caddy" in it and "'validate'" in it and "LIBRARY_INSTALL_OK=1" in it, "installer copies, validates, says done")
    print("LIBRARY_PROVE_OK=1")


if __name__ == "__main__":
    main()
