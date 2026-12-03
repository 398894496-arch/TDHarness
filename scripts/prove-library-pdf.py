#!/usr/bin/env python3
"""company-library-pdf-clean-v1: the 素材库 takes the photographs of a past PDF, not the things around them.

A PDF made here with pypdfium2: a logo on every page, a photograph with its reflection right below it, a colour
swatch, a photograph placed turned a quarter, one placed mirrored, the first photograph again, a wide photograph.
server/library_import.py must keep the photographs (turned the way the page shows them) and leave out the logo,
the reflection, the swatch and the repeat; the fade check sees a strip the page whitens at the bottom.
Prints LIBRARY_PDF_PROVE_OK=1.
"""
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
import library_import as li  # noqa: E402

import pypdfium2 as pdfium  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402


def check(cond, what):
    if not cond:
        raise SystemExit("FAIL " + what)


def photo(w, h, seed, marker=True):
    rnd = random.Random(seed)
    im = Image.new("RGB", (w, h), (rnd.randint(60, 200), rnd.randint(60, 200), rnd.randint(60, 200)))
    d = ImageDraw.Draw(im)
    for _ in range(400):
        x, y = rnd.randint(0, w), rnd.randint(0, h)
        d.ellipse((x, y, x + rnd.randint(5, 60), y + rnd.randint(5, 60)), fill=(rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255)))
    if marker:
        d.rectangle((0, 0, w // 8, h // 8), fill=(255, 0, 0))  # the bitmap's top-left corner
    return im


def place(pdf, page, pil, a, b, c, d, e, f):
    img = pdfium.PdfImage.new(pdf)
    img.set_bitmap(pdfium.PdfBitmap.from_pil(pil))
    img.set_matrix(pdfium.PdfMatrix(a, b, c, d, e, f))
    page.insert_obj(img)


def red_corner(pil):
    """Which corner the red marker ended in."""
    w, h = pil.size
    best, where = -1, ""
    for name, (x, y) in {"tl": (0, 0), "tr": (w - w // 10, 0), "bl": (0, h - h // 10), "br": (w - w // 10, h - h // 10)}.items():
        px = pil.getpixel((x + 2, y + 2))
        score = px[0] - (px[1] + px[2]) / 2
        if score > best:
            best, where = score, name
    return where


def main():
    tmp = Path(tempfile.mkdtemp(prefix="libpdf-prove-"))
    logo = photo(1300, 520, 1, marker=False)
    a_photo, strip = photo(1400, 1100, 2), photo(1400, 520, 3, marker=False)
    swatch = Image.new("RGB", (600, 600), (190, 170, 150))
    turned, mirrored, wide = photo(600, 900, 4), photo(800, 600, 5), photo(1600, 600, 6, marker=False)

    pdf = pdfium.PdfDocument.new()
    for i in range(3):
        page = pdf.new_page(1920, 1080)
        place(pdf, page, logo, 300, 0, 0, 120, 60, 940)
        if i == 0:
            place(pdf, page, a_photo, 300, 0, 0, 235, 100, 400)       # photograph: x 100-400, y 400-635
            place(pdf, page, strip, 300, 0, 0, 111, 100, 289)         # its reflection: right below, as wide
            place(pdf, page, swatch, 200, 0, 0, 200, 600, 400)
        if i == 1:
            place(pdf, page, turned, 0, 300, -200, 0, 500, 300)       # a quarter turn: the page shows it landscape
            place(pdf, page, mirrored, -400, 0, 0, 300, 1300, 300)    # mirrored left to right
            place(pdf, page, a_photo, 300, 0, 0, 235, 1400, 600)      # the first photograph again
            place(pdf, page, wide, 400, 0, 0, 150, 100, 700)
        page.gen_content()
    path = tmp / "case.pdf"
    pdf.save(str(path))
    pdf.close()

    plan = li.pdf_plan(path)
    by = {(x["page"], x["k"]): x for x in plan}
    whys = [x["why"] for x in plan]
    check(sum(1 for w in whys if w.startswith("用了 3 次")) == 3, "the logo on every page left out: %s" % whys)
    check(by[(1, 2)]["why"] == "", "the photograph kept")
    check(by[(1, 3)]["why"] == "照片下面的倒影", "the strip right below it is a reflection: %s" % by[(1, 3)]["why"])
    check(by[(1, 4)]["why"].startswith("几乎只有一种颜色"), "the colour swatch left out")
    t = by[(2, 2)]
    check(t["why"] == "" and t["pil"].size == (900, 600) and red_corner(t["pil"]) == "bl", "turned a quarter, as the page shows it: %s %s" % (t["pil"].size, red_corner(t["pil"])))
    m = by[(2, 3)]
    check(m["why"] == "" and m["pil"].size == (800, 600) and red_corner(m["pil"]) == "tr", "mirrored, as the page shows it")
    check(by[(2, 4)]["why"] == "同一张图前面已经有了", "the first photograph again: left out")
    check(by[(2, 5)]["why"] == "" and by[(2, 5)]["pil"].size == (1600, 600), "a wide photograph the page shows as it is: kept")

    # The fade check on its own: a strip the page whitens at the bottom, and one it shows as it is.
    raw = photo(600, 200, 7, marker=False)
    faded = raw.copy()
    px = faded.load()
    for y in range(200):
        k = min(1.0, y / 120)
        for x in range(600):
            r, g, b = px[x, y]
            px[x, y] = tuple(int(v + (255 - v) * k) for v in (r, g, b))
    check(li.fades_to_white(faded, raw) and not li.fades_to_white(raw, raw), "a strip faded to white on the page")
    check(not li.fades_to_white(Image.new("RGB", (600, 200), "white"), raw), "a box the page shows all white (clipped away, elsewhere): not a fade")

    out = tmp / "out"
    out.mkdir()
    saved = li.pdf_pictures(path, out)
    check(sorted(Path(p).name for p in saved) == ["p01-02.jpg", "p02-02.jpg", "p02-03.jpg", "p02-05.jpg"], "saved: %s" % saved)
    # Pictures taken by the old way (reflection, unturned) already in the 素材库: --recheck turns them away with the
    # reason and takes the turned one again; the photograph stays.
    import json
    import library_api as lib
    rt, co = tmp / "runtime", tmp / "company"
    rt.mkdir()
    root = lib.lib_root(co)
    for d in list(lib.SUBDIRS.values()) + ["收件/2026-12-03/往期案例/case"]:
        (root / d).mkdir(parents=True, exist_ok=True)
    con = lib.connect(rt)
    for iid, name, pil in (("a" * 16, "p01-02.jpg", a_photo), ("b" * 16, "p01-03.jpg", strip), ("c" * 16, "p02-02.jpg", turned)):
        f = root / "收件/2026-12-03/往期案例/case" / name
        pil.save(f, "JPEG", quality=95)
        (root / lib.SUBDIRS["o"] / (iid + ".jpg")).write_bytes(f.read_bytes())
        con.execute("INSERT INTO items (id, phash, status, scene, zone, materials, colors, label, score, w, h, src_w, src_h, source, added_at, liked_by, notes, sub) "
                    "VALUES (?,?,'ok','户外','主仪式','[]','[]','x',50,1,1,1,1,'往期案例',1,'[]','{}','{}')", (iid, iid))
    con.commit()
    con.close()
    n, again = li.recheck(rt, co, path, plan)
    con = lib.connect(rt)
    st = {r["id"][0]: (r["status"], r["reason"] or "") for r in con.execute("SELECT id, status, reason FROM items")}
    con.close()
    check(n == 2 and st["a"][0] == "ok", "the photograph stays, two turned away: %s" % st)
    check(st["b"] == ("rejected", "PDF 里照片下面的倒影"), "the reflection, with its reason")
    check(st["c"][0] == "rejected" and "按页面方向" in st["c"][1], "the unturned one turned away")
    check(len(again) == 1 and Image.open(again[0]).size == (900, 600), "and taken again the right way round")

    src = (ROOT / "server" / "library_import.py").read_text(encoding="utf-8")
    check("company-library-pdf-clean-v1" in src and "--dry-run" in src, "marker and dry run")
    print("LIBRARY_PDF_PROVE_OK=1")


if __name__ == "__main__":
    main()
