"""company-library-v1: bring pictures a site already has into the 素材库 (server/library_api.py), through the same
cleaning and scoring as anything else (server/library_ingest.py). Run with the OCR venv's Python (pypdfium2).

  python library_import.py --runtime D:\\dsh\\runtime --company D:\\dsh\\company pdf <a.pdf> [<b.pdf> ...]
      the photographs inside the company's own past PDFs (设计意向 and the like), as they were put in (no screenshot
      of a page), turned the way the page shows them: source 往期案例. Left out (company-library-pdf-clean-v1, the
      user, 2026-12-03: 44 「长条图」 in the library were not photographs): small pictures; anything used three or
      more times in the PDF (the logo on every page, a texture); a picture of nearly one colour (a colour swatch, a
      frame's shadow); the reflection under a photograph (a strip right below it, or one the page fades to white)
  python library_import.py ... pdf --dry-run <a.pdf>   what would be taken and what left out, and why
  python library_import.py ... pdf --recheck <a.pdf>   the pictures of these PDFs already in the 素材库 (found by the
      file kept in 收件): one these rules leave out is turned away with the reason (an admin can bring it back), one
      the page shows turned is taken again the right way round
  python library_import.py --runtime ... --company ... folder <dir> [--source 小红书]
      every picture under <dir>; a folder named like an area (仪式, 签到, 甜品 ...) is passed on as the area's hint

Each PDF or folder becomes queue jobs of at most 40 pictures; the worker is started when they are queued.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import library_api as lib  # noqa: E402

PICS = (".jpg", ".jpeg", ".png", ".webp")
# A folder name as the 设计意向 skill writes them → the area it hints at (only a hint: the model looks at the picture).
ZONE_HINTS = {"仪式": "主仪式", "主仪式": "主仪式", "签到": "签到", "迎宾": "迎宾", "指引": "指引", "互动": "互动游戏",
              "游戏": "互动游戏", "甜品": "酒水甜品", "酒水": "酒水甜品", "就餐": "就餐", "长桌": "就餐", "灯光": "灯光氛围",
              "氛围": "灯光氛围", "花艺": "花艺", "观礼": "观礼路引", "路引": "观礼路引", "after": "After Party"}


def orient(pil, a: float, b: float, c: float, d: float):
    """The bitmap the way the page shows it: a PDF places an image with a matrix that may flip or turn it (PDF space
    has y going up; a bitmap's first row is its top)."""
    from PIL import Image
    if abs(a) + abs(d) >= abs(b) + abs(c):
        if a < 0:
            pil = pil.transpose(Image.FLIP_LEFT_RIGHT)
        if d < 0:
            pil = pil.transpose(Image.FLIP_TOP_BOTTOM)
    else:  # a quarter turn: the bitmap's columns run up or down the page
        pil = pil.transpose(Image.TRANSPOSE)
        if b > 0:
            pil = pil.transpose(Image.FLIP_TOP_BOTTOM)
        if c > 0:
            pil = pil.transpose(Image.FLIP_LEFT_RIGHT)
    return pil


def one_colour(pil) -> bool:
    """Nearly all of it one colour (a colour swatch, a frame's shadow, a plain backdrop), or no detail at all."""
    import numpy as np
    small = pil.convert("RGB").copy()
    small.thumbnail((128, 128))
    a = np.asarray(small, dtype=np.int16)
    med = np.median(a.reshape(-1, 3), axis=0)
    near = (np.abs(a - med).max(axis=2) < 18).mean()
    g = a.mean(axis=2)
    detail = float(np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean())
    return bool(near > 0.85 or detail < 1.5)


def under_another(box, others) -> bool:
    """A strip right below another picture, as wide, not as tall: the reflection under a photograph."""
    l, b, r, t = box
    for l2, b2, r2, t2 in others:
        over = max(0.0, min(r, r2) - max(l, l2))
        if abs(t - b2) <= 4 and over >= 0.8 * (r - l) and (t - b) <= 0.6 * (t2 - b2):
            return True
    return False


def fades_to_white(seen, raw) -> bool:
    """The page shows the top of it but whitens the bottom (a reflection faded out), while the picture itself is not
    white there. seen: the page's rendering of the picture's box; raw: the picture, at the same size."""
    import numpy as np
    def white(x):
        return float((np.asarray(x).min(axis=2) > 232).mean()) if x.size[0] and x.size[1] else 0.0
    h = seen.size[1]
    if h < 9:
        return False
    top, bottom = (0, 0, seen.size[0], h // 3), (0, h - h // 3, seen.size[0], h)
    return white(seen.crop(top)) < 0.5 and white(seen.crop(bottom)) > 0.7 and white(raw.crop(bottom)) < 0.3


def pdf_plan(pdf: Path, min_side: int = 500) -> list[dict]:
    """Every picture of the PDF large enough to look at: page, index (as numbered when saved), keep or why not, and
    the picture (turned the way the page shows it) when kept."""
    import pypdfium2 as pdfium
    import pypdfium2.raw as pdfium_c
    doc = pdfium.PdfDocument(str(pdf))
    found = []
    for pi in range(len(doc)):
        page = doc[pi]
        pw, ph = page.get_size()
        boxes = []
        here = []
        for k, obj in enumerate(page.get_objects(filter=(pdfium_c.FPDF_PAGEOBJ_IMAGE,), max_depth=4)):
            box = tuple(float(v) for v in (obj.get_bounds() if hasattr(obj, "get_bounds") else obj.get_pos()))  # pypdfium2 5 / 4
            boxes.append((k, box))
            try:
                pil = obj.get_bitmap(render=False).to_pil()
            except Exception:  # noqa: BLE001 - a picture PDFium cannot hand over
                continue
            if min(pil.size) < min_side:
                continue  # a logo, a QR code, an icon
            m = obj.get_matrix()
            here.append({"page": pi + 1, "k": k + 1, "box": box, "pil": orient(pil.convert("RGB"), m.a, m.b, m.c, m.d),
                         "key": hashlib.sha1(pil.tobytes()[:200000]).hexdigest(),
                         "turned": bool(m.a < 0 or m.d < 0 or abs(m.b) + abs(m.c) > abs(m.a) + abs(m.d))})
        rendered = None
        for x in here:
            others = [bx for k, bx in boxes if k + 1 != x["k"]]
            x["reflection"] = under_another(x["box"], others)
            w, h = x["pil"].size
            if not x["reflection"] and max(w, h) >= 2 * min(w, h):
                if rendered is None:
                    rendered = page.render(scale=1.0).to_pil().convert("RGB")
                l, b, r, t = x["box"]
                crop = (int(max(0, l)), int(max(0, ph - t)), int(min(pw, r)), int(min(ph, ph - b)))
                if crop[2] - crop[0] > 8 and crop[3] - crop[1] > 8:
                    seen = rendered.crop(crop)
                    x["reflection"] = fades_to_white(seen, x["pil"].resize(seen.size))
        found += here
        page.close()
    doc.close()
    uses = {}
    for x in found:
        uses[x["key"]] = uses.get(x["key"], 0) + 1
    seen_keys = set()
    for x in found:
        why = ""
        if uses[x["key"]] >= 3:
            why = "用了 %d 次（标志、底纹）" % uses[x["key"]]
        elif x["key"] in seen_keys:
            why = "同一张图前面已经有了"
        elif x["reflection"]:
            why = "照片下面的倒影"
        elif one_colour(x["pil"]):
            why = "几乎只有一种颜色（色块、阴影、底色）"
        seen_keys.add(x["key"])
        x["why"] = why
        if why:
            x["pil"] = None
    return found


def pdf_pictures(pdf: Path, out: Path, min_side: int = 500, dry: bool = False) -> list[str]:
    saved = []
    for x in pdf_plan(pdf, min_side):
        name = "p%02d-%02d.jpg" % (x["page"], x["k"])
        if x["why"]:
            print("SKIP", pdf.name, name, x["why"], flush=True)
            continue
        if dry:
            print("TAKE", pdf.name, name, "%dx%d" % x["pil"].size, flush=True)
            continue
        p = out / name
        x["pil"].save(p, "JPEG", quality=95)
        saved.append(str(p))
    return saved


def recheck(rt: Path, co: Path, pdf: Path, plan: list[dict]) -> tuple[int, list[str]]:
    """The 素材库's pictures from this PDF against the plan: (turned away, files to take again turned)."""
    import sqlite3
    folder = re.sub(r"[^\w\u4e00-\u9fff·+-]+", "_", pdf.stem)[:60]
    where = {}  # sha1 of a file kept in 收件 -> (page, k)
    for f in lib.lib_root(co).glob("收件/*/往期案例/" + folder + "/p*.jpg"):
        m = re.match(r"p(\d+)-(\d+)\.jpg$", f.name)
        if m:
            where[hashlib.sha1(f.read_bytes()).hexdigest()] = (int(m.group(1)), int(m.group(2)))
    by = {(x["page"], x["k"]): x for x in plan}
    con = lib.connect(rt)
    con.row_factory = sqlite3.Row
    out, again = 0, []
    redo = lib.lib_root(co) / "收件" / time.strftime("%Y-%m-%d") / "往期案例" / (folder + "-turned")
    for r in con.execute("SELECT id, status FROM items WHERE source='往期案例' AND status != 'rejected'").fetchall():
        o = lib.image_file(co, r["id"], "o")
        pos = where.get(hashlib.sha1(o.read_bytes()).hexdigest()) if o else None
        x = by.get(pos) if pos else None
        if x is None:
            continue
        if x["why"] or x["turned"]:
            reason = ("PDF 里" + x["why"]) if x["why"] else "PDF 里是转过方向摆的，已按页面方向重新入库"
            con.execute("UPDATE items SET status='rejected', reason=?, updated_at=? WHERE id=?", (reason, int(time.time()), r["id"]))
            out += 1
            print("RECHECK", pdf.name, "p%02d-%02d" % pos, r["id"], reason, flush=True)
            if not x["why"]:
                redo.mkdir(parents=True, exist_ok=True)
                p = redo / ("p%02d-%02d.jpg" % pos)
                x["pil"].save(p, "JPEG", quality=95)
                again.append(str(p))
    con.commit()
    con.close()
    return out, again


def queue(runtime: Path, company: Path, files: list[str], source: str, zone: str = "", label: str = "") -> int:
    n = 0
    for i in range(0, len(files), 40):
        st, out = lib.handle("ingest", {"files": files[i:i + 40], "source": source, "zone": zone, "label": label},
                             {"login": "import", "role": "admin"}, runtime, company)
        print("QUEUED", st, out.get("queued"), out.get("job"), out.get("worker"), out.get("error", ""), flush=True)
        n += int(out.get("queued") or 0)
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runtime", required=True)
    ap.add_argument("--company", required=True)
    ap.add_argument("mode", choices=("pdf", "folder"))
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--source", default="小红书")
    ap.add_argument("--dry-run", action="store_true", help="pdf: only say what would be taken and what left out")
    ap.add_argument("--recheck", action="store_true", help="pdf: apply these rules to the pictures already taken")
    a = ap.parse_args()
    rt, co = Path(a.runtime), Path(a.company)
    inbox = lib.lib_root(co) / "收件" / time.strftime("%Y-%m-%d")
    total = 0
    if a.mode == "pdf":
        for p in a.paths:
            pdf = Path(p)
            name = re.sub(r"[^\w\u4e00-\u9fff·+-]+", "_", pdf.stem)[:60]
            out = inbox / "往期案例" / name
            if a.dry_run:
                pdf_pictures(pdf, out, dry=True)
                continue
            if a.recheck:
                n, again = recheck(rt, co, pdf, pdf_plan(pdf))
                print("RECHECKED", pdf.name, "turned away", n, "taken again", len(again), flush=True)
                total += queue(rt, co, again, "往期案例", label="")
                continue
            out.mkdir(parents=True, exist_ok=True)
            files = pdf_pictures(pdf, out)
            print("PDF", pdf.name, "pictures", len(files), flush=True)
            total += queue(rt, co, files, "往期案例", label="")
    else:
        for d in a.paths:
            root = Path(d)
            by_zone: dict[str, list[str]] = {}
            for f in sorted(root.rglob("*")):
                if f.suffix.lower() not in PICS or not f.is_file() or re.search(r"clean|预览|sheet|校样|proof", f.name, re.I):
                    continue
                zone = ""
                for part in f.relative_to(root).parts[:-1]:
                    for k, v in ZONE_HINTS.items():
                        if k in part.lower():
                            zone = v
                by_zone.setdefault(zone, []).append(str(f))
            for zone, files in by_zone.items():
                print("FOLDER", root.name, zone or "（无区域提示）", len(files), flush=True)
                total += queue(rt, co, files, a.source if a.source in lib.SOURCES else "其他", zone=zone)
    print("IMPORT_QUEUED", total)


if __name__ == "__main__":
    main()
