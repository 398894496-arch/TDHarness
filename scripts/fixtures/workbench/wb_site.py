"""A made-up company for the workbench's proofs (no customer's data): an export in the shape the site's import maps,
and a runtime with a roster, passwords, ERPNext's settings (a stand-in's address) and the bookings' config.
scripts/prove-workbench.py and scripts/fixtures/workbench/serve_site.py (the desk proof's site) use it."""
from __future__ import annotations

import csv
import json
import shutil
import struct
import zlib
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCFG = HERE.parent / "schedule" / "wedding.json"
NOW = datetime.now().replace(microsecond=0)
JPEG = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffd9")


def png(w: int, h: int, rgb: tuple) -> bytes:
    """A real (tiny, one colour) PNG, so Pillow can make a small copy of it."""
    def chunk(t, data):
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b""))


def d(n: int, fmt: str = "%Y-%m-%d") -> str:
    return (NOW + timedelta(days=n)).strftime(fmt)


def write_csv(path: Path, head: list, rows: list) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(head)
        for r in rows:
            w.writerow([r.get(h, "") for h in head])


def make_export(src: Path, cfg: dict) -> None:
    """A made-up export in the shape the site's import maps (its column names; nobody real)."""
    imp = cfg["import"]
    lead_cols = list(imp["lead"]["columns"]) + [imp["lead"]["id"]]
    write_csv(src / imp["lead"]["file"], lead_cols, [
        {"客资ID": "L1", "客户姓名": "访客一", "联系方式": "13900000001", "来源": "小程序", "状态": "待分配", "添加日期": d(-1, "%Y-%m-%d %H:%M"),
         "跟进次数": "0", "备注": "留了电话", "添加人": "阿美"},
        {"客资ID": "L2", "客户姓名": "访客二", "联系方式": "13900000002", "来源": "小程序", "状态": "待跟进", "跟进人": "阿博", "添加日期": d(-30, "%Y-%m-%d %H:%M"),
         "跟进次数": "0", "添加人": "旧同事"},
        {"客资ID": "L3", "客户姓名": "访客三", "联系方式": "1", "来源": "小程序", "状态": "已流失", "流失原因": "不需要", "添加日期": d(-90, "%Y-%m-%d %H:%M"),
         "跟进次数": "2"},
    ])
    opp_cols = list(imp["opp"]["columns"]) + [imp["opp"]["id"]]
    write_csv(src / imp["opp"]["file"], opp_cols, [
        {"机会ID": "O1", "机会标题": "海边那场", "宴会日期": d(30) + "（晚上）", "宴会场地": "海边酒店", "跟进人": "阿美/旧同事", "客户姓名": "甲&乙",
         "订单状态": "跟进中", "下次跟进时间": d(-2, "%Y-%m-%d %H:%M"), "最后跟进时间": d(-9, "%Y-%m-%d %H:%M"), "沟通次数": "3", "来源": "朋友推荐",
         "预算": "5-6w (预算)", "订单分类": "已到店", "添加日期": d(-20, "%Y-%m-%d %H:%M"), "添加人": "阿美", "类型": "婚礼"},
        {"机会ID": "O2", "机会标题": "草坪那场", "宴会日期": d(60), "宴会场地": "草坪", "跟进人": "旧同事", "订单状态": "跟进中",
         "下次跟进时间": d(1, "%Y-%m-%d %H:%M"), "沟通次数": "0", "来源": "小红书", "添加日期": d(-2, "%Y-%m-%d %H:%M"), "添加人": "阿博"},
        {"机会ID": "O3", "机会标题": "没人跟", "订单状态": "待分配", "下次跟进时间": d(-1, "%Y-%m-%d %H:%M"), "沟通次数": "0", "来源": "直客",
         "添加日期": d(-5, "%Y-%m-%d %H:%M")},
        {"机会ID": "O4", "机会标题": "流失的", "宴会日期": d(-200), "订单状态": "已流失", "流失时间": d(-150, "%Y-%m-%d %H:%M"),
         "流失原因(含备注)": "签了别家", "沟通次数": "1", "来源": "直客", "添加日期": d(-300, "%Y-%m-%d %H:%M")},
        {"机会ID": "W1", "机会标题": "成单的", "宴会日期": d(-100), "宴会场地": "城市酒店", "订单状态": "生成订单", "生成订单时间": d(-160, "%Y-%m-%d %H:%M"),
         "沟通次数": "4", "来源": "直客", "添加日期": d(-170, "%Y-%m-%d %H:%M"), "客户姓名": "丙&丁"},
    ])
    it = imp["item"]
    item_cols = list(it["columns"]) + [it["id"], it["photo_column"]]
    write_csv(src / it["file"], item_cols, [
        {"物品ID": "I1", "物品编码": "C001", "物品名称": "白色花架", "类别1": "铁艺", "类别2": "白色", "数量": "4", "单位": "个", "耗材/非耗材": "非耗材",
         "是否上架": "是", "本地照片文件名": "白色花架_1.jpeg"},
        {"物品ID": "I2", "物品编码": "C002", "物品名称": "小绿叶", "类别1": "绿色/绿植", "数量": "40", "单位": "朵", "耗材/非耗材": "耗材",
         "是否上架": "是", "本地照片文件名": "小绿叶_2.png"},
        {"物品ID": "I3", "物品编码": "C003", "物品名称": "没有照片的", "类别1": "铁艺", "数量": "1", "单位": "套", "本地照片文件名": ""},
    ])
    (src / it["photos"]).mkdir(parents=True, exist_ok=True)
    (src / it["thumbs"]).mkdir(parents=True, exist_ok=True)
    for fn in ("白色花架_1.jpeg", "小绿叶_2.png"):
        (src / it["photos"] / fn).write_bytes(JPEG + "full-".encode() + fn.encode())
        (src / it["thumbs"] / (Path(fn).stem + ".jpg")).write_bytes(JPEG + "thumb-".encode() + fn.encode())
    tree = {"caps": [{"u": "https://old.example/StoreAPI/GoodsKind/List", "r": {"data": [{"name": "分类一", "children": [
        {"name": "主仓库", "children": [{"name": "铁艺", "children": []}, {"name": "花艺", "children": [{"name": "绿色/绿植", "children": []}]}]}]}]}}]}
    (src / it["tree"]).parent.mkdir(parents=True, exist_ok=True)
    (src / it["tree"]).write_text(json.dumps(tree, ensure_ascii=False), encoding="utf-8")
    o = imp["order"]
    write_csv(src / o["file"], list(o["columns"]) + [o["id"]], [
        {"订单ID": "W1", "宴会日期": d(-100) + "（中午）", "宴会场地": "城市酒店", "新娘": "丁", "新郎": "丙", "新娘电话": "13700000001",
         "订单类型": "婚礼", "订单状态": "订单完成", "服务状态": "服务中", "岗位人员": "销售:阿美；策划:旧同事", "添加日期": d(-160, "%Y-%m-%d %H:%M"), "标签": "重要"},
        {"订单ID": "W2", "宴会日期": d(-400), "宴会场地": "山顶", "客户姓名": "戊&己", "订单状态": "已流失", "服务状态": "已流失", "流失原因": "取消了"},
        {"订单ID": "W3", "宴会场地": "没有日期的", "客户姓名": "庚", "订单状态": "意向收集中", "服务状态": "服务中"},
        {"订单ID": "W4", "宴会日期": d(-50), "宴会场地": "表里已有", "新娘": "表娘", "新郎": "表郎", "订单状态": "订单完成", "服务状态": "服务中"},
    ])
    # the showcase, in the old system's export shape: two cases (C1: three pictures, the middle one not downloaded yet, its cover one
    # of them, two videos; C2: one picture and a cover of its own) and the dictionaries of its filters
    cos = "https://cos.example/case/"
    longp = "c1/" + "9999/PcCase/00000000-1111-2222-3333-444444444444/Images/" * 2 + "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee_new.jpg"  # > 140 characters
    cases = {"meta": {"note": "made up"}, "dicts": {
        "orderTypes": [{"id": 1, "name": "婚礼"}, {"id": 2, "name": "商业庆典"}],
        "labels": [{"id": 1, "name": "户外婚礼"}, {"id": 2, "name": "小众"}, {"id": 3, "name": "法式"}],
        "colors": [{"id": 1, "hex": "#759958", "name": "绿色"}, {"id": 2, "hex": "#FFFFFF", "name": "白色"}]},
        "cases": [
            {"id": "c1-0001", "title": "花园仪式", "type": {"id": 1, "name": "婚礼"}, "labels": [{"id": 1, "name": "户外婚礼"}, {"id": 9, "name": "森系"}],
             "colors": [{"id": 1, "hex": "#759958", "name": "绿色"}, {"id": 2, "hex": "#FFFFFF", "name": "白色"}], "hotel": "花园酒店", "price": 68000,
             "priceRemark": "含花艺", "remark": None, "venueRemark": None, "storyText": "两个人在花园里认识。", "storyImages": [], "music": [{"name": "示例曲目"}],
             "createTime": "2025/03/08", "cover": cos + "c1/p1-ys.jpg", "coverOriginal": cos + "c1/p1.jpg",
             "images": [{"url": cos + "c1/p1.jpg", "thumb": cos + "c1/p1-ys.jpg", "width": 32, "height": 48}, {"url": cos + "c1/p2.jpg", "width": 60, "height": 40},
                        {"url": cos + "c1/p3.jpg", "width": 48, "height": 32}, {"url": cos + longp, "width": 50, "height": 30}],
             "videos": [{"url": "https://v.example/1.mp4", "originalUrl": "https://v.example/1o.mp4"}, {"url": "https://v.example/2.mp4"}]},
            {"id": "c2-0002", "title": "城市晚宴", "type": None, "labels": [{"id": 8, "name": "晚宴"}], "colors": [{"id": 7, "hex": "#E05050", "name": "红色"}],
             "hotel": None, "price": None, "priceRemark": "5-8万", "createTime": "2024/11/02", "cover": cos + "c2/cv-ys.jpg", "coverOriginal": cos + "c2/cv.jpg",
             "images": [{"url": cos + "c2/a.jpg", "width": 32, "height": 48}], "videos": []},
            {"id": "c3-0003", "title": "竖图婚礼", "labels": [], "colors": [], "createTime": "2024/05/01", "cover": cos + "c3/q2-ys.jpg", "coverOriginal": cos + "c3/q2.jpg",
             "images": [{"url": cos + "c3/q1.jpg", "width": 30, "height": 50}, {"url": cos + "c3/q2.jpg", "width": 36, "height": 54}], "videos": []},
        ]}
    c = imp["case"]
    (src / c["file"]).parent.mkdir(parents=True, exist_ok=True)
    (src / c["file"]).write_text(json.dumps(cases, ensure_ascii=False), encoding="utf-8")
    # sizes as the JSON says (C1's old cover p1 is upright, its first landscape p3; C2's own cover is landscape; C3 has
    # only upright ones); p2 is still downloading
    for rel, (w, hh), rgb in (("c1-0001/p1.jpg", (32, 48), (200, 40, 40)), ("c1-0001/p3.jpg", (48, 32), (40, 160, 60)),
                              ("c1-0001/" + longp.rsplit("/", 1)[-1], (50, 30), (120, 120, 200)), ("c2-0002/a.jpg", (32, 48), (40, 60, 200)),
                              ("c2-0002/cv.jpg", (60, 40), (230, 200, 40)), ("c3-0003/q1.jpg", (30, 50), (90, 30, 120)), ("c3-0003/q2.jpg", (36, 54), (30, 90, 120))):
        (src / c["photos"] / rel).parent.mkdir(parents=True, exist_ok=True)
        (src / c["photos"] / rel).write_bytes(png(w, hh, rgb))
    sched = (src / imp["schedule_csv"]).resolve()
    sched.parent.mkdir(parents=True, exist_ok=True)
    sched.write_text("日期,新娘,新郎,场地,阶段,策划\n%s,表娘,表郎,表里已有,,\n%s,新娘甲,新郎甲,酒店,设计意向,阿美\n" % (d(-50), d(90)), encoding="utf-8")


def runtime_for(root: Path, erp: FakeErp) -> tuple:
    rt, company = root / "runtime", root / "company"
    (rt / "caddy").mkdir(parents=True, exist_ok=True)
    company.mkdir(parents=True, exist_ok=True)
    people = [("boss", "admin", "老板"), ("amy", "employee", "阿美"), ("bob", "employee", "阿博"), ("cat", "employee", "小猫")]
    (rt / "roster.json").write_text(json.dumps({"owner": "test", "depts": [{"id": "company", "name": "公司"}], "people": [
        {"login": l, "role": r, "dept": "company", "status": "active", "pid": "p-" + l, "name": n, "personal": str(company / ("emp-" + l))}
        for l, r, n in people]}, ensure_ascii=False), encoding="utf-8")
    (rt / "caddy" / "PASSWORDS.txt").write_text("".join("%s:pw-%s-123\n" % (l, l) for l, _, _ in people), encoding="utf-8")
    (rt / "erp-sso.json").write_text(json.dumps({"on": True, "base": "https://site.example:8443", "client_id": "c", "client_secret": "s",
                                                  "cookie_key": "k" * 32, "email_domain": "site.example", "erp_origin": erp.url,
                                                  "api_key": "sync-key", "api_secret": "sync-secret"}), encoding="utf-8")
    shutil.copy(SCFG, rt / "schedule.json")
    return rt, company
