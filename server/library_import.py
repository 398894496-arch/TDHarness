"""company-library-v1: bring pictures a site already has into the 素材库 (server/library_api.py), through the same
cleaning and scoring as anything else (server/library_ingest.py). Run with the OCR venv's Python (pypdfium2).

  python library_import.py --runtime D:\\dsh\\runtime --company D:\\dsh\\company pdf <a.pdf> [<b.pdf> ...]
      the photographs inside the company's own past PDFs (设计意向 and the like), as they were put in (no screenshot
      of a page): source 往期案例; logos and small pictures are left out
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


def pdf_pictures(pdf: Path, out: Path, min_side: int = 500) -> list[str]:
    import pypdfium2 as pdfium
    import pypdfium2.raw as pdfium_c
    from PIL import Image
    saved = []
    doc = pdfium.PdfDocument(str(pdf))
    seen = set()
    for pi in range(len(doc)):
        page = doc[pi]
        for k, obj in enumerate(page.get_objects(filter=(pdfium_c.FPDF_PAGEOBJ_IMAGE,), max_depth=4)):
            try:
                pil = obj.get_bitmap(render=False).to_pil()
            except Exception:  # noqa: BLE001 - a picture PDFium cannot hand over
                continue
            w, h = pil.size
            if min(w, h) < min_side:
                continue  # a logo, a QR code, an icon
            key = hashlib.sha1(pil.tobytes()[:200000]).hexdigest()
            if key in seen:
                continue
            seen.add(key)
            p = out / ("p%02d-%02d.jpg" % (pi + 1, k + 1))
            pil.convert("RGB").save(p, "JPEG", quality=95)
            saved.append(str(p))
        page.close()
    doc.close()
    return saved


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
    a = ap.parse_args()
    rt, co = Path(a.runtime), Path(a.company)
    inbox = lib.lib_root(co) / "收件" / time.strftime("%Y-%m-%d")
    total = 0
    if a.mode == "pdf":
        for p in a.paths:
            pdf = Path(p)
            name = re.sub(r"[^\w\u4e00-\u9fff·+-]+", "_", pdf.stem)[:60]
            out = inbox / "往期案例" / name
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
