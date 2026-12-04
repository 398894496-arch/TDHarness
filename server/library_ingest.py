"""company-library-v1: takes pictures into the 素材库 (server/library_api.py). Run with the OCR venv's Python (Pillow,
OpenCV, NumPy, RapidOCR on ONNX Runtime): library_api.py starts it when something is queued; --once works through the
queue (runtime/library-queue/*.json) and exits.

For each picture, in this order (the user, 2026-12-03: 「入库前的标准 把关这个很重要 有水印没关系 但是要用工具把水印去掉
像素也要有一个最低标准 可以考虑超分」):
  1. read it the right way up; too small (short side < min_short, 720) → turned away, upscaling would only invent;
  2. the same picture already kept (perceptual hash, Hamming distance <= 6) → skipped;
  3. watermarks painted out: the text RapidOCR finds in the picture's margins, or anywhere when it reads like a
     watermark (小红书 / 号 / @ / ID / studio …) and is small, is masked and filled in with OpenCV's inpainting;
     big lettering in the middle (a welcome sign) is part of the scene and stays;
  4. short side under target_short (1080) → enlarged at once with a Lanczos resize, so the picture can be used right
     away, then AI-upscaled (SeedVR2, server/upscale_sr.py, when runtime/upscale.json sets it up) in one batch at the
     end of the run; the cleaned picture before the enlargement waits in runtime/library-sr/<id>.png meanwhile, and
     the note says which it got (company-upscale-v1; the user chose SeedVR2 after a side-by-side test, 2026-12-03);
  5. its colours measured (k-means in Lab, five colours and their share);
  6. the site's model (through the gateway) says 户外 / 室内, the area, the materials, a short label, and scores it
     against the company's own taste (runtime/library.json aesthetic_file): a real wedding or a render / AI picture,
     clean, feasible, the element clear. Renders, AI pictures and low scores are turned away (kept small, to look at).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import re
import shutil
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import library_api as lib  # noqa: E402
import upscale_sr  # noqa: E402

import numpy as np  # noqa: E402
import cv2  # noqa: E402
from PIL import Image, ImageOps  # noqa: E402

WATERMARK_WORDS = re.compile(r"小红书|小紅書|xiaohongshu|xhs|red\b|抖音|微博|weibo|instagram|\bins\b|pinterest|©|copyright|"
                             r"photo\s*by|摄影|攝影|工作室|studio|@|ID[:：]|号[:：]?\s*\d|\d{6,}|www\.|\.com", re.I)
_OPEN = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_OCR = None


def log(*a) -> None:
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def ocr():
    global _OCR
    if _OCR is None:
        from rapidocr_onnxruntime import RapidOCR  # the knowledge search's OCR, already on this server
        _OCR = RapidOCR()
    return _OCR


# ---- 1, 2: reading and duplicates ---------------------------------------------------------------------------------
def load(path: str) -> Image.Image:
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert("RGB")


def phash(im: Image.Image) -> str:
    g = np.asarray(im.convert("L").resize((32, 32), Image.LANCZOS), dtype=np.float32)
    d = cv2.dct(g)[:8, :8]
    bits = (d > np.median(d[1:, 1:] if d.size > 1 else d)).flatten()
    return "%016x" % int("".join("1" if b else "0" for b in bits), 2)


def hamming(a: str, b: str) -> int:
    return bin(int(a, 16) ^ int(b, 16)).count("1")


# company-library-dedupe-v1: the same picture is one picture: resized, recompressed, a thin border or a slight crop, or
# turned left to right (reposts on 小红书 do all of these). At most DUP_BITS of 64 apart; distinct pictures in BIGDAY's
# library (361, 2026-12-03) were at least 15 apart.
DUP_BITS = 8


def same_picture(ph: str, ph_mirror: str, other: str) -> bool:
    if not other:
        return False
    return hamming(ph, other) <= DUP_BITS or bool(ph_mirror and hamming(ph_mirror, other) <= DUP_BITS)


def dedupe(con, company: Path) -> int:
    """Turn away every picture kept twice: of the same picture the company's own (往期案例) stays, then the higher score,
    then the earlier one; the others say which one they repeat. An admin can bring one back."""
    rows = con.execute("SELECT id, phash, source, score, added_at FROM items WHERE status IN ('ok','pending') AND phash IS NOT NULL "
                       "ORDER BY (source='往期案例') DESC, score DESC, added_at ASC").fetchall()
    kept, n = [], 0
    for r in rows:
        src = lib.image_file(company, r["id"], "o") or lib.image_file(company, r["id"], "f")
        try:
            mirror = phash(ImageOps.mirror(load(str(src)))) if src else ""
        except Exception:  # noqa: BLE001
            mirror = ""
        hit = next((k for k in kept if same_picture(r["phash"], mirror, k["phash"])), None)
        if hit is None:
            kept.append(r)
            continue
        con.execute("UPDATE items SET status='rejected', reason=?, updated_at=? WHERE id=?",
                    ("重复：和 %s 是同一张图" % hit["id"], int(time.time()), r["id"]))
        log("DEDUPE", r["id"], "same as", hit["id"])
        n += 1
    con.commit()
    return n


# ---- 3: watermarks ------------------------------------------------------------------------------------------------
def watermark_mask(rgb: np.ndarray, boxes: list | None = None) -> tuple[np.ndarray, list]:
    """A mask (255 = paint over) of the watermarks in the picture, and what was read there. Text counts when it is
    small and in a corner or the bottom band, or reads like a watermark; text in the scene (a sign, handwriting on
    cards) does not (BIGDAY test, 2026-12-03: 「拍立得签到处」 and the guests' cards were painted out). The model's
    boxes (signatures in script, logos, platform marks: what OCR does not read) are added."""
    h, w = rgb.shape[:2]
    k = min(1.0, 1600.0 / max(h, w))
    small = cv2.resize(rgb, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA) if k < 1 else rgb
    res, _ = ocr()(cv2.cvtColor(small, cv2.COLOR_RGB2BGR))
    mask = np.zeros((h, w), np.uint8)
    found = []
    for box, text, score in res or []:
        pts = np.array(box, dtype=np.float32) / k
        x0, y0 = pts.min(axis=0)
        x1, y1 = pts.max(axis=0)
        bh = (y1 - y0) / h
        cx, cy = (x0 + x1) / 2 / w, (y0 + y1) / 2 / h
        corner = (cx < 0.3 or cx > 0.7) and (cy < 0.12 or cy > 0.88) and bh < 0.05
        bottom = cy > 0.9 and bh < 0.035
        looks = bool(WATERMARK_WORDS.search(str(text))) and bh < 0.08
        if not (looks or corner or bottom):
            continue
        # The 小红书 mark is a red badge left of the words: widen to take it too.
        padx = (x1 - x0) * (0.6 if looks else 0.25) + 6
        pady = (y1 - y0) * 0.45 + 4
        cv2.rectangle(mask, (int(max(0, x0 - padx)), int(max(0, y0 - pady))), (int(min(w - 1, x1 + padx * 0.3)), int(min(h - 1, y1 + pady))), 255, -1)
        found.append(str(text)[:40])
    for b in boxes or []:
        try:
            bx0, by0, bx1, by1 = (float(v) for v in b[:4])
        except (TypeError, ValueError):
            continue
        if not (0 <= bx0 < bx1 <= 1 and 0 <= by0 < by1 <= 1) or (bx1 - bx0) * (by1 - by0) > 0.12:
            continue  # not a box, or too big to be a mark: leave the picture alone
        px, py = (bx1 - bx0) * 0.12 * w, (by1 - by0) * 0.2 * h
        cv2.rectangle(mask, (int(max(0, bx0 * w - px)), int(max(0, by0 * h - py))), (int(min(w - 1, bx1 * w + px)), int(min(h - 1, by1 * h + py))), 255, -1)
        found.append("（模型框出的水印）")
    if found:
        mask = cv2.dilate(mask, np.ones((7, 7), np.uint8), iterations=1)
    return mask, found


def paint_out(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    radius = max(5, int(min(rgb.shape[:2]) / 160))
    out = cv2.inpaint(bgr, mask, radius, cv2.INPAINT_TELEA)
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB)


def big_mark(mask: np.ndarray) -> bool:
    """A mark OpenCV's inpainting cannot fill without a visible smear (BIGDAY test, 2026-12-03: a signature across the
    grass came out as a blurred patch): more than 0.4% of the picture, or any part taller than 2.5% of it."""
    h, w = mask.shape[:2]
    if (mask > 0).mean() > 0.004:
        return True
    n, _, stats, _ = cv2.connectedComponentsWithStats((mask > 0).astype(np.uint8))
    return any(stats[i, cv2.CC_STAT_HEIGHT] > 0.025 * h for i in range(1, n))


def repaint(runtime: Path, cfg: dict, rgb: np.ndarray, mask: np.ndarray) -> np.ndarray | None:
    """Fill a big mark with the site's image model (the same edit with a mask the 局部修改 tool uses), on a crop
    around it, and put back only the masked pixels (feathered): the rest of the picture is not touched."""
    try:
        token = (Path(runtime) / "gw-service.token").read_text(encoding="utf-8").strip()
    except OSError:
        return None
    h, w = mask.shape[:2]
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    mw, mh = x1 - x0 + 1, y1 - y0 + 1
    pad = int(max(mw, mh) * 0.6) + 48
    cx0, cy0 = max(0, x0 - pad), max(0, y0 - pad)
    cx1, cy1 = min(w, x1 + pad + 1), min(h, y1 + pad + 1)
    crop = rgb[cy0:cy1, cx0:cx1]
    cmask = mask[cy0:cy1, cx0:cx1]
    ch, cw = crop.shape[:2]
    r = cw / ch
    size = (1536, 1024) if r > 1.2 else (1024, 1536) if r < 0.83 else (1024, 1024)
    src = cv2.resize(crop, size, interpolation=cv2.INTER_CUBIC)
    m = cv2.resize(cmask, size, interpolation=cv2.INTER_NEAREST)
    rgba = np.dstack([np.zeros(size[::-1] + (3,), np.uint8), np.where(m > 0, 0, 255).astype(np.uint8)])  # transparent = change

    def data_url(arr: np.ndarray, fmt: str) -> str:
        buf = io.BytesIO()
        Image.fromarray(arr).save(buf, fmt, **({"quality": 92} if fmt == "JPEG" else {}))
        return ("data:image/jpeg;base64," if fmt == "JPEG" else "data:image/png;base64,") + base64.b64encode(buf.getvalue()).decode()
    body = {"prompt": "Remove the watermark, signature, logo or caption text inside the transparent area of the mask and "
                      "restore what would naturally be behind it (grass, fabric, flowers, wood, sky, wall), matching the "
                      "surrounding texture, light and colour, so it looks untouched. Do not add any object or text. "
                      "Everything outside the mask stays exactly as it is.",
            "image": data_url(src, "JPEG"), "mask": data_url(rgba, "PNG"), "n": 1,
            "aspect_ratio": "3:2" if size[0] > size[1] else "2:3" if size[1] > size[0] else "1:1"}
    gw = (cfg.get("gateway") or "http://127.0.0.1:8450").rstrip("/")
    req = urllib.request.Request(gw + "/images", data=json.dumps(body).encode("utf-8"), method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("Authorization", "Bearer " + token)
    try:
        with _OPEN.open(req, timeout=200) as resp:
            j = json.loads(resp.read().decode("utf-8", "replace"))
        f = (j.get("files") or [{}])[0]
        out = np.asarray(Image.open(io.BytesIO(base64.b64decode(f.get("b64") or ""))).convert("RGB"))
    except Exception as e:  # noqa: BLE001
        log("REPAINT failed", str(e)[:160])
        return None
    back = cv2.resize(out, (cw, ch), interpolation=cv2.INTER_AREA)
    soft = cv2.GaussianBlur(cv2.dilate(cmask, np.ones((9, 9), np.uint8)), (0, 0), 4).astype(np.float32)[..., None] / 255.0
    merged = (back.astype(np.float32) * soft + crop.astype(np.float32) * (1 - soft)).astype(np.uint8)
    res = rgb.copy()
    res[cy0:cy1, cx0:cx1] = merged
    return res


# ---- 4: size ------------------------------------------------------------------------------------------------------
UP_WAIT = "普通放大，等 AI 放大"
UP_AI = "AI 放大（SeedVR2）"
UP_PLAIN = "普通放大（这台服务器没装 AI 放大）"


def upscale(im: Image.Image, target_short: int) -> tuple[Image.Image, str]:
    w, h = im.size
    short = min(w, h)
    if short >= target_short:
        return im, ""
    k = target_short / short
    return im.resize((round(w * k), round(h * k)), Image.LANCZOS), UP_PLAIN


def cap_long(im: Image.Image, max_long: int) -> Image.Image:
    if max(im.size) > max_long:
        k = max_long / max(im.size)
        im = im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS)
    return im


def thumb(im: Image.Image) -> Image.Image:
    """The grid's picture (company-library-grid-v1): the middle 3:4 of it, 480x640, what a card shows on a sharp
    screen (the whole picture is in the detail view)."""
    w, h = im.size
    if w * 4 > h * 3:
        nw = max(1, round(h * 3 / 4))
        im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = max(1, round(w * 4 / 3))
        im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    return im.resize((480, 640), Image.LANCZOS) if im.size[0] > 480 else im.copy()


def redo_thumbs(con, company: Path) -> int:
    """Every kept picture's grid picture made again (from the full picture when there is one)."""
    root = lib.lib_root(company)
    n = 0
    for (iid,) in con.execute("SELECT id FROM items").fetchall():
        full, small = root / lib.SUBDIRS["f"] / (iid + ".jpg"), root / lib.SUBDIRS["t"] / (iid + ".jpg")
        src = full if full.is_file() else small if small.is_file() else None
        if src is None:
            continue
        try:
            thumb(Image.open(src).convert("RGB")).save(small, "JPEG", quality=82, optimize=True)
            n += 1
        except Exception as e:  # noqa: BLE001
            log("THUMB", iid, str(e)[:120])
    return n


def sr_dir(runtime: Path) -> Path:
    return Path(runtime) / "library-sr"


# ---- 5: colours ---------------------------------------------------------------------------------------------------
def colors(im: Image.Image, n: int = 5) -> list:
    small = np.asarray(im.resize((96, max(1, round(96 * im.size[1] / im.size[0]))), Image.LANCZOS), dtype=np.uint8)
    lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, labels, centers = cv2.kmeans(lab, n, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    shares = np.bincount(labels.flatten(), minlength=n) / labels.size
    rgb = cv2.cvtColor(centers.reshape(1, -1, 3).astype(np.uint8), cv2.COLOR_LAB2RGB).reshape(-1, 3)
    out = [{"hex": "#%02X%02X%02X" % tuple(int(v) for v in c), "share": round(float(s), 3)} for c, s in zip(rgb, shares)]
    return sorted(out, key=lambda x: -x["share"])


# ---- 6: tags and score from the site's model ------------------------------------------------------------------------
def ask_model(runtime: Path, cfg: dict, tax: dict, im: Image.Image, hints: dict) -> dict:
    try:
        token = (Path(runtime) / "gw-service.token").read_text(encoding="utf-8").strip()
    except OSError:
        return {"error": "no-service-token"}
    model = cfg.get("model") or ""
    if not model:
        try:
            model = json.loads((Path(runtime) / "chat-assist.json").read_text(encoding="utf-8-sig")).get("model") or ""
        except (OSError, ValueError):
            model = ""
    model = model or "gpt-6.2-sol"
    taste = ""
    if cfg.get("aesthetic_file"):
        try:
            taste = Path(cfg["aesthetic_file"]).read_text(encoding="utf-8")[:6000]
        except OSError:
            taste = ""
    t = im.copy()
    t.thumbnail((1024, 1024))
    buf = io.BytesIO()
    t.save(buf, "JPEG", quality=85)
    zones = {s: tax.get("zones", {}).get(s, []) for s in tax.get("scenes", [])}
    ask = ("给这张婚礼现场参考图打标签和打分，只回一个 JSON，不要别的字：\n"
           '{"scene": 场景, "zone": 区域, "materials": [材质], "label": "元素+做法 的短标签，4 到 12 个字，例如 原木框架&缠绕式花艺",'
           ' "real_event": 真实做出来的婚礼现场(true/false), "render_or_ai": 效果图/渲染/AI 生成(true/false),'
           ' "cheap": 廉价感/塑料感/卡通感(true/false), "clean": 0-10 画面干净高级, "feasible": 0-10 能落地,'
           ' "clear": 0-10 要借鉴的元素一眼看得清, "taste": 0-10 符合下面这家公司的审美,'
           ' "collage": 几张图拼在一起、或是带界面的截图(true/false), "overlay_text": 后期压在画面上的大标题或文案(true/false),'
           ' "people_dominant": 人物占了画面主体、布置反而看不清(true/false),'
           ' "watermarks": [[x0,y0,x1,y1], ...] 水印、平台标志、摄影师签名、logo 的位置（0 到 1 的比例，左上角为原点）；'
           '画面里本来就有的招牌、手写卡片、指示牌不算，没有就给 []}\n'
           "场景只能是：" + "、".join(tax.get("scenes", [])) + "。\n区域只能从对应场景的表里选一个：" +
           json.dumps(zones, ensure_ascii=False) + "\n材质只能从这个表里选零到三个：" + "、".join(tax.get("materials", [])) + "\n")
    if hints.get("scene") or hints.get("zone") or hints.get("label"):
        ask += "搜这张图时用的是：" + " ".join(x for x in (hints.get("scene"), hints.get("zone"), hints.get("label")) if x) + "（只作参考，按图判断）\n"
    if taste:
        ask += "\n这家公司的审美（taste 按这个打）：\n" + taste
    # company-library-v2: what the people here added and voted on, so the model learns what they want to see more of.
    if cfg.get("people_taste"):
        ask += "\n同事们的实际偏好（taste 也参考这个）：" + str(cfg["people_taste"])[:1200] + "\n"
    body = {"model": model, "temperature": 0, "messages": [{"role": "user", "content": [
        {"type": "text", "text": ask},
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()}}]}]}
    gw = (cfg.get("gateway") or "http://127.0.0.1:8450").rstrip("/")
    req = urllib.request.Request(gw + "/v1/chat/completions", data=json.dumps(body).encode("utf-8"), method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("Authorization", "Bearer " + token)
    try:
        with _OPEN.open(req, timeout=180) as r:
            j = json.loads(r.read().decode("utf-8", "replace"))
        out = str(j["choices"][0]["message"]["content"] or "")
        m = re.search(r"\{.*\}", out, re.S)
        got = json.loads(m.group(0)) if m else {}
        return got if isinstance(got, dict) else {"error": "not-json"}
    except Exception as e:  # noqa: BLE001
        return {"error": "model: " + str(e)[:200]}


def score_of(t: dict) -> int:
    def n(k: str) -> float:
        try:
            return max(0.0, min(10.0, float(t.get(k) or 0)))
        except (TypeError, ValueError):
            return 0.0
    s = n("clean") * 2.5 + n("feasible") * 2.0 + n("clear") * 2.0 + n("taste") * 3.5
    if t.get("cheap") is True:
        s -= 25
    if t.get("people_dominant") is True:
        s -= 15
    return int(max(0, min(100, round(s))))


# ---- the whole thing for one picture ------------------------------------------------------------------------------
def take(con, runtime: Path, company: Path, cfg: dict, tax: dict, path: str, job: dict) -> dict:
    root = lib.lib_root(company)
    for d in lib.SUBDIRS.values():
        (root / d).mkdir(parents=True, exist_ok=True)
    try:
        im = load(path)
    except Exception as e:  # noqa: BLE001
        return {"file": path, "result": "unreadable", "why": str(e)[:120]}
    sw, sh = im.size
    notes: dict = {"from": os.path.basename(path)}
    ph = phash(im)
    ph_mirror = phash(ImageOps.mirror(im))
    for other_id, other in con.execute("SELECT id, phash FROM items WHERE phash IS NOT NULL").fetchall():
        if same_picture(ph, ph_mirror, other):
            # company-library-v2: someone adding a picture the library already has is saying 好 to it.
            who = str(job.get("added_by") or "")
            if job.get("source") == "同事分享" and who:
                r = con.execute("SELECT liked_by, disliked_by FROM items WHERE id=?", (other_id,)).fetchone()
                good = [x for x in json.loads(r["liked_by"] or "[]") if x != who] + [who]
                bad = [x for x in json.loads(r["disliked_by"] or "[]") if x != who]
                con.execute("UPDATE items SET liked_by=?, disliked_by=? WHERE id=?", (json.dumps(good), json.dumps(bad), other_id))
                con.commit()
            return {"file": path, "result": "duplicate", "id": other_id}
    # The company's own past work is its standard of taste: smaller pictures are kept (upscaled), and nothing of it is
    # turned away by score (the user, 2026-12-03: their cases are what the library is measured against).
    own = job.get("source") in lib.OWN_SOURCES  # company-library-v2: what colleagues add counts as the company's own choice
    min_short = int(cfg["min_short_case"] if own else cfg["min_short"])
    if min(sw, sh) < min_short:
        status, reason = "rejected", "太小：短边 %d 像素（至少 %d）" % (min(sw, sh), min_short)
        tags, score = {}, 0
    else:
        status, reason = "ok", ""
        tags = ask_model(runtime, cfg, tax, im, job)
        rgb = np.asarray(im)
        mask, words = watermark_mask(rgb, tags.get("watermarks") if isinstance(tags.get("watermarks"), list) else None)
        if words:
            fixed = repaint(runtime, cfg, rgb, mask) if big_mark(mask) else None
            if fixed is not None:
                rgb = fixed
                notes["watermark_how"] = "改图模型重画"
            else:
                rgb = paint_out(rgb, mask)
                if big_mark(mask):
                    notes["watermark_how"] = "OpenCV 修补（大水印，可能看得出）"
            notes["watermark"] = words
        im = Image.fromarray(rgb)
        pre = im
        im, how = upscale(im, int(cfg["target_short"]))
        if how:
            notes["upscaled"] = UP_WAIT if upscale_sr.config(runtime) else how
        im = cap_long(im, int(cfg["max_long"]))
        if tags.get("error"):
            status, reason = "pending", "没打上标签：" + tags["error"]
            score = 0
        else:
            score = score_of(tags)
            if own:
                pass
            elif tags.get("render_or_ai") is True:
                status, reason = "rejected", "像效果图或 AI 图"
            elif tags.get("real_event") is False:
                status, reason = "rejected", "不是真实的婚礼现场"
            elif tags.get("collage") is True:
                status, reason = "rejected", "几张图拼在一起或是截图"
            elif tags.get("overlay_text") is True:
                status, reason = "rejected", "画面上压着后期加的大字"
            elif score < int(cfg["min_score"]):
                status, reason = "rejected", "分数低：%d（至少 %d）" % (score, int(cfg["min_score"]))
    scene = tags.get("scene") if tags.get("scene") in tax.get("scenes", []) else (job.get("scene") or "")
    zones = tax.get("zones", {}).get(scene) or []
    zone = tags.get("zone") if tags.get("zone") in zones else (job.get("zone") if job.get("zone") in zones else "")
    mats = [m for m in (tags.get("materials") or []) if m in tax.get("materials", [])][:3]
    label = str(tags.get("label") or job.get("label") or "")[:40]
    cols = colors(im)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=90, optimize=True)
    data = buf.getvalue()
    iid = hashlib.sha1(data).hexdigest()[:16]
    if status == "ok" or status == "pending":
        (root / lib.SUBDIRS["f"] / (iid + ".jpg")).write_bytes(data)
        if notes.get("upscaled") == UP_WAIT:
            sr_dir(runtime).mkdir(parents=True, exist_ok=True)
            pre.save(sr_dir(runtime) / (iid + ".png"))
        try:
            shutil.copyfile(path, root / lib.SUBDIRS["o"] / (iid + Path(path).suffix.lower()))
        except OSError:
            pass
    thumb(im).save(root / lib.SUBDIRS["t"] / (iid + ".jpg"), "JPEG", quality=82, optimize=True)
    sub = {k: tags.get(k) for k in ("real_event", "render_or_ai", "cheap", "clean", "feasible", "clear", "taste", "collage", "overlay_text", "people_dominant") if k in tags}
    now = int(time.time())
    con.execute("""INSERT OR REPLACE INTO items (id, phash, status, reason, scene, zone, materials, colors, label, score, sub,
        w, h, src_w, src_h, source, source_url, author, likes, notes, added_at, added_by, used, liked_by, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'[]',?)""",
                (iid, ph, status, reason, scene, zone, json.dumps(mats, ensure_ascii=False), json.dumps(cols), label, score,
                 json.dumps(sub, ensure_ascii=False), im.size[0], im.size[1], sw, sh, job.get("source") or "其他",
                 job.get("source_url") or "", job.get("author") or "", int(job.get("likes") or 0),
                 json.dumps(notes, ensure_ascii=False), now, job.get("added_by") or "", now))
    con.commit()
    return {"file": path, "result": status, "id": iid, "score": score, "reason": reason, "notes": notes}


def retry_pending(con, runtime: Path, company: Path, cfg: dict, tax: dict, lock: Path, most: int = 50) -> int:
    """Pictures kept as 待打标签 (the model did not answer: the gateway was restarting, say) are asked again."""
    rows = con.execute("SELECT id, source, scene, zone, label FROM items WHERE status='pending' ORDER BY added_at LIMIT ?", (most,)).fetchall()
    n = 0
    for r in rows:
        f = lib.lib_root(company) / lib.SUBDIRS["f"] / (r["id"] + ".jpg")
        if not f.is_file():
            continue
        lock.touch()
        im = load(str(f))
        tags = ask_model(runtime, cfg, tax, im, {"scene": r["scene"], "zone": r["zone"], "label": r["label"]})
        if tags.get("error"):
            log("RETRY", r["id"], "still", tags["error"])
            break  # the model is still away: try again next run
        score = score_of(tags)
        status, reason = "ok", ""
        if r["source"] not in lib.OWN_SOURCES:
            if tags.get("render_or_ai") is True:
                status, reason = "rejected", "像效果图或 AI 图"
            elif tags.get("real_event") is False:
                status, reason = "rejected", "不是真实的婚礼现场"
            elif tags.get("collage") is True:
                status, reason = "rejected", "几张图拼在一起或是截图"
            elif tags.get("overlay_text") is True:
                status, reason = "rejected", "画面上压着后期加的大字"
            elif score < int(cfg["min_score"]):
                status, reason = "rejected", "分数低：%d（至少 %d）" % (score, int(cfg["min_score"]))
        scene = tags.get("scene") if tags.get("scene") in tax.get("scenes", []) else (r["scene"] or "")
        zones = tax.get("zones", {}).get(scene) or []
        zone = tags.get("zone") if tags.get("zone") in zones else (r["zone"] if r["zone"] in zones else "")
        mats = [m for m in (tags.get("materials") or []) if m in tax.get("materials", [])][:3]
        sub = {k: tags.get(k) for k in ("real_event", "render_or_ai", "cheap", "clean", "feasible", "clear", "taste", "collage", "overlay_text", "people_dominant") if k in tags}
        con.execute("UPDATE items SET status=?, reason=?, scene=?, zone=?, materials=?, label=?, score=?, sub=?, updated_at=? WHERE id=?",
                    (status, reason, scene, zone, json.dumps(mats, ensure_ascii=False), str(tags.get("label") or r["label"] or "")[:40], score,
                     json.dumps(sub, ensure_ascii=False), int(time.time()), r["id"]))
        con.commit()
        log("RETRY", r["id"], status, score, reason)
        n += 1
    return n


def sr_pending(con, runtime: Path, company: Path, cfg: dict, lock: Path, batch: int = 40) -> int:
    """AI-upscale the pictures waiting in runtime/library-sr (cleaned, before the plain enlargement), in batches: the
    full picture and its thumbnail are replaced, the note says 「AI 放大（SeedVR2）」. One that keeps failing for three
    days keeps its plain enlargement."""
    d = sr_dir(runtime)
    if not d.is_dir():
        return 0
    if not upscale_sr.config(runtime):
        return 0
    root = lib.lib_root(company)
    target = int(cfg["target_short"])
    n = 0
    tried = set()
    while True:
        waiting = [p for p in sorted(d.glob("*.png")) if p.stem not in tried and lib.ID_RE.match(p.stem)][:batch]
        if not waiting:
            break
        lock.touch()
        outs = [d / (p.stem + ".out.jpg") for p in waiting]
        oks = upscale_sr.run(runtime, list(zip(waiting, outs)), target, log)
        for p, out, ok in zip(waiting, outs, oks):
            tried.add(p.stem)
            r = con.execute("SELECT notes FROM items WHERE id=?", (p.stem,)).fetchone()
            if r is None:
                p.unlink(missing_ok=True)
                out.unlink(missing_ok=True)
                continue
            notes = json.loads(r["notes"] or "{}")
            if ok:
                im = cap_long(Image.open(out).convert("RGB"), int(cfg["max_long"]))
                buf = io.BytesIO()
                im.save(buf, "JPEG", quality=90, optimize=True)
                (root / lib.SUBDIRS["f"] / (p.stem + ".jpg")).write_bytes(buf.getvalue())
                thumb(im).save(root / lib.SUBDIRS["t"] / (p.stem + ".jpg"), "JPEG", quality=82, optimize=True)
                notes["upscaled"] = UP_AI
                con.execute("UPDATE items SET w=?, h=?, notes=?, updated_at=? WHERE id=?",
                            (im.size[0], im.size[1], json.dumps(notes, ensure_ascii=False), int(time.time()), p.stem))
                p.unlink(missing_ok=True)
                n += 1
            elif time.time() - p.stat().st_mtime > 3 * 86400:
                notes["upscaled"] = "普通放大（AI 放大没成功）"
                con.execute("UPDATE items SET notes=? WHERE id=?", (json.dumps(notes, ensure_ascii=False), p.stem))
                p.unlink(missing_ok=True)
            out.unlink(missing_ok=True)
            con.commit()
        log("SR", sum(oks), "of", len(waiting), "AI-upscaled")
        if not any(oks):
            break  # the card or SeedVR2 is not working now: the rest waits for the next run
    return n


def sr_redo(con, runtime: Path, company: Path, cfg: dict) -> int:
    """The pictures already kept with a plain enlargement wait for AI upscaling too. The cleaned picture before the
    enlargement is the one as it came in when nothing was painted out, otherwise the kept one sized back down."""
    root = lib.lib_root(company)
    target = int(cfg["target_short"])
    sr_dir(runtime).mkdir(parents=True, exist_ok=True)
    n = 0
    for r in con.execute("SELECT id, src_w, src_h, notes FROM items WHERE status IN ('ok','pending')").fetchall():
        notes = json.loads(r["notes"] or "{}")
        if min(r["src_w"] or 0, r["src_h"] or 0) >= target or notes.get("upscaled") == UP_AI:
            continue
        if notes.get("upscaled") == UP_WAIT and (sr_dir(runtime) / (r["id"] + ".png")).is_file():
            continue  # already waiting
        orig = lib.image_file(company, r["id"], "o")
        full = root / lib.SUBDIRS["f"] / (r["id"] + ".jpg")
        try:
            if orig is not None and not notes.get("watermark"):
                pre = load(str(orig))
            elif full.is_file():
                pre = Image.open(full).convert("RGB").resize((int(r["src_w"]), int(r["src_h"])), Image.LANCZOS)
            else:
                continue
        except Exception as e:  # noqa: BLE001
            log("SR redo unreadable", r["id"], str(e)[:120])
            continue
        pre.save(sr_dir(runtime) / (r["id"] + ".png"))
        notes["upscaled"] = UP_WAIT
        con.execute("UPDATE items SET notes=? WHERE id=?", (json.dumps(notes, ensure_ascii=False), r["id"]))
        n += 1
    con.commit()
    return n


def take_jobs(q: Path, done: Path, con, runtime: Path, company: Path, cfg: dict, tax: dict, lock: Path) -> int:
    """Every queued job, one after another; a job is claimed by renaming it, so a second worker skips it."""
    n = 0
    while True:
        jobs = sorted(q.glob("*.json"))
        if not jobs:
            return n
        src = jobs[0]
        jp = src.with_suffix(".working")
        try:
            src.rename(jp)
        except OSError:
            time.sleep(1)
            continue
        try:
            job = json.loads(jp.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            jp.rename(done / (src.name + ".bad"))
            continue
        results = []
        for f in job.get("files", []):
            lock.touch()
            r = take(con, runtime, company, cfg, tax, f, job)
            log(job.get("id"), r.get("result"), r.get("id", ""), r.get("score", ""), r.get("reason", ""), os.path.basename(f))
            results.append(r)
            n += 1
        job["results"] = results
        job["finished"] = int(time.time())
        (done / src.name).write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
        jp.unlink(missing_ok=True)


def run_once(runtime: Path, company: Path, redo: bool = False) -> int:
    q = lib.queue_dir(runtime)
    done = q / "done"
    done.mkdir(parents=True, exist_ok=True)
    lock = Path(runtime) / "library-ingest.lock"
    lock.write_text(str(os.getpid()), encoding="utf-8")
    cfg = lib.config(runtime)
    try:  # company-library-v2: the people's taste, summed up once a run, goes into the scoring prompt
        _c = lib.connect(runtime)
        cfg["people_taste"] = lib.taste(_c, lib.taxonomy(runtime)).get("text", "")
        _c.close()
    except Exception as e:  # noqa: BLE001
        log("TASTE", str(e)[:120])
    tax = lib.taxonomy(runtime)
    con = lib.connect(runtime)
    n = 0
    try:
        while True:
            n += take_jobs(q, done, con, runtime, company, cfg, tax, lock)
            n += retry_pending(con, runtime, company, cfg, tax, lock)
            if redo:
                log("SR redo", sr_redo(con, runtime, company, cfg), "pictures waiting")
                redo = False
            sr_pending(con, runtime, company, cfg, lock)
            # Pictures queued while the AI upscaling ran found this worker still running (library_api.start_worker
            # did not start another): take them too before leaving (BIGDAY, 2026-12-03: two were left waiting).
            if not any(q.glob("*.json")):
                break
    finally:
        con.close()
        lock.unlink(missing_ok=True)
    return n


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--runtime", required=True)
    ap.add_argument("--company", required=True)
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--sr-redo", action="store_true", help="also AI-upscale the pictures kept with a plain enlargement")
    ap.add_argument("--thumbs", action="store_true", help="only make every grid picture again (3:4, 480x640) and exit")
    ap.add_argument("--dedupe", action="store_true", help="only turn away pictures kept twice (see dedupe) and exit")
    a = ap.parse_args()
    if a.dedupe:
        c = lib.connect(Path(a.runtime))
        log("DEDUPE_DONE", dedupe(c, Path(a.company)))
        c.close()
        raise SystemExit(0)
    if a.thumbs:
        c = lib.connect(Path(a.runtime))
        log("THUMBS_DONE", redo_thumbs(c, Path(a.company)))
        c.close()
        raise SystemExit(0)
    log("LIBRARY_INGEST_DONE", run_once(Path(a.runtime), Path(a.company), a.sr_redo))
