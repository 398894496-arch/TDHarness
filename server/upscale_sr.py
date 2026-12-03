"""company-upscale-v1: AI 放大 (SeedVR2) on the site's graphics card, for the 素材库 worker (server/library_ingest.py)
and for the 超分 button on any picture in a desk (people-api: POST /company/ext/upscale/<route>, GET
/company/ext/upscale/img/<job>).

The site's runtime/upscale.json says where SeedVR2 is (the user chose SeedVR2 3B after a side-by-side test,
2026-12-03; Real-ESRGAN was removed):
  {"python": "D:\\dsh\\tools\\seedvr2\\venv\\Scripts\\python.exe", "cli": "D:\\dsh\\tools\\seedvr2\\code\\inference_cli.py",
   "model_dir": "D:\\dsh\\tools\\seedvr2\\models", "dit_model": "seedvr2_ema_3b_fp8_e4m3fn.safetensors", "max_short": 2160}
Without it (or with a path missing) nothing is upscaled by AI: the 素材库 keeps its plain enlargement and the button
says the site has no AI upscaling. One SeedVR2 runs at a time on the card (runtime/gpu.lock); it loads the model once
per batch (about 12 s), then takes about 5 s a picture at short side 1080.

  python upscale_sr.py --runtime D:\\dsh\\runtime --once      the button's queue (people-api starts it)
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import uuid
from pathlib import Path

JOB_RE_LEN = 16
DEFAULT_FLAGS = ["--dit_offload_device", "cpu", "--vae_offload_device", "cpu", "--cache_dit", "--cache_vae",
                 "--vae_encode_tiled", "--vae_decode_tiled"]
MAX_IN_SIDE = 4096          # a picture sent to the button: longest side
MAX_IN_BYTES = 16 * 1024 * 1024
KEEP_SECONDS = 2 * 86400    # the button's pictures stay this long on the server


def image_size(raw: bytes) -> tuple | None:
    """(extension, width, height) from a PNG / JPEG / WebP / BMP file's header, or None. people-api runs on a Python
    without Pillow (BIGDAY: the system Python 3.12), so the button's picture is checked here by its header only; the
    queue's worker (the OCR venv, with Pillow) opens it."""
    try:
        if raw[:8] == b"\x89PNG\r\n\x1a\n" and raw[12:16] == b"IHDR":
            w, h = struct.unpack(">II", raw[16:24])
            return ".png", w, h
        if raw[:2] == b"\xff\xd8":
            i = 2
            while i + 9 < len(raw):
                if raw[i] != 0xFF:
                    i += 1
                    continue
                m = raw[i + 1]
                if m in (0xD8, 0x01, 0xFF) or 0xD0 <= m <= 0xD7:
                    i += 2 if m != 0xFF else 1
                    continue
                n = struct.unpack(">H", raw[i + 2:i + 4])[0]
                if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack(">HH", raw[i + 5:i + 9])
                    return ".jpg", w, h
                i += 2 + n
            return None
        if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
            kind = raw[12:16]
            if kind == b"VP8 ":
                return ".webp", struct.unpack("<H", raw[26:28])[0] & 0x3FFF, struct.unpack("<H", raw[28:30])[0] & 0x3FFF
            if kind == b"VP8L":
                bits = int.from_bytes(raw[21:25], "little")
                return ".webp", (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
            if kind == b"VP8X":
                return ".webp", 1 + int.from_bytes(raw[24:27], "little"), 1 + int.from_bytes(raw[27:30], "little")
            return None
        if raw[:2] == b"BM":
            w, h = struct.unpack("<ii", raw[18:26])
            return ".bmp", w, abs(h)
    except (struct.error, IndexError):
        return None
    return None


def config(runtime: Path) -> dict | None:
    """SeedVR2 as the site set it up, or None (not set up, or a path is missing)."""
    try:
        c = json.loads((Path(runtime) / "upscale.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None
    if not isinstance(c, dict):
        return None
    for k in ("python", "cli", "model_dir"):
        if not c.get(k) or not Path(str(c[k])).exists():
            return None
    c.setdefault("dit_model", "seedvr2_ema_3b_fp8_e4m3fn.safetensors")
    c["max_short"] = int(c.get("max_short") or 2160)
    return c


class GpuLock:
    """One SeedVR2 at a time on the card: the 素材库 worker and the button's queue both take this. A lock older than
    30 minutes is a crashed run and is taken over."""

    def __init__(self, runtime: Path, wait: float = 1800):
        self.path = Path(runtime) / "gpu.lock"
        self.wait = wait

    def __enter__(self):
        end = time.time() + self.wait
        while True:
            try:
                fd = os.open(str(self.path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                os.write(fd, str(os.getpid()).encode())
                os.close(fd)
                return self
            except FileExistsError:
                try:
                    if time.time() - self.path.stat().st_mtime > 1800:
                        self.path.unlink()
                        continue
                except OSError:
                    continue
                if time.time() > end:
                    raise TimeoutError("显卡一直被占着")
                time.sleep(2)

    def __exit__(self, *exc):
        try:
            self.path.unlink()
        except OSError:
            pass
        return False


def run(runtime: Path, items: list, short: int, log=print) -> list:
    """Upscale each (source picture, destination file) to the short side `short` in one SeedVR2 run. Destination
    .jpg is written as JPEG, anything else as PNG. Returns one True/False per item."""
    cfg = config(runtime)
    if not cfg or not items:
        return [False] * len(items)
    from PIL import Image, ImageOps
    work = Path(runtime) / "upscale-work" / uuid.uuid4().hex[:12]
    src_dir, out_dir = work / "in", work / "out"
    src_dir.mkdir(parents=True)
    out_dir.mkdir()
    names = []
    for i, (src, _dst) in enumerate(items):
        name = "%03d.png" % i
        try:
            ImageOps.exif_transpose(Image.open(src)).convert("RGB").save(src_dir / name)
            names.append(name)
        except Exception as e:  # noqa: BLE001 - an unreadable picture fails alone
            log("SR unreadable", src, str(e)[:120])
            names.append("")
    oks = [False] * len(items)
    try:
        if any(names):
            cmd = [cfg["python"], cfg["cli"], str(src_dir), "--output", str(out_dir), "--model_dir", cfg["model_dir"],
                   "--dit_model", cfg["dit_model"], "--resolution", str(int(short)), "--cuda_device", "0"]
            cmd += [str(f) for f in (cfg.get("flags") or DEFAULT_FLAGS)]
            kw = {"creationflags": 0x08000000} if os.name == "nt" else {}  # CREATE_NO_WINDOW
            # SeedVR2 prints emoji; into a file on a Chinese Windows (GBK) that is a UnicodeEncodeError and it quits.
            kw["env"] = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUTF8="1")
            t = time.time()
            with GpuLock(runtime):
                with open(Path(runtime) / "upscale.log", "a", encoding="utf-8", errors="replace") as lf:
                    lf.write("\n==== %s %d pictures to %d\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), len(items), short))
                    lf.flush()
                    try:
                        r = subprocess.run(cmd, cwd=str(Path(cfg["cli"]).parent), stdout=lf, stderr=lf,
                                           stdin=subprocess.DEVNULL, timeout=300 + 120 * len(items), **kw)
                        rc = r.returncode
                    except (OSError, subprocess.SubprocessError) as e:
                        lf.write("SR failed to run: %s\n" % e)
                        rc = -1
            log("SR batch", len(items), "to", short, "rc", rc, "in %.0fs" % (time.time() - t))
            for i, (_src, dst) in enumerate(items):
                if not names[i]:
                    continue
                got = out_dir / names[i]
                if not got.is_file():
                    found = list(out_dir.rglob(names[i][:-4] + "*.png"))
                    got = found[0] if found else got
                if not got.is_file():
                    continue
                try:
                    im = Image.open(got).convert("RGB")
                    dst = Path(dst)
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    tmp = dst.with_name(dst.name + ".part")
                    if dst.suffix.lower() in (".jpg", ".jpeg"):
                        im.save(tmp, "JPEG", quality=92, optimize=True)
                    else:
                        im.save(tmp, "PNG")
                    os.replace(tmp, dst)
                    oks[i] = True
                except Exception as e:  # noqa: BLE001
                    log("SR write failed", dst, str(e)[:120])
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return oks


# ---- the 超分 button: a small queue under runtime/upscale-queue --------------------------------------------------
def qdir(runtime: Path) -> Path:
    return Path(runtime) / "upscale-queue"


def target_for(w: int, h: int, max_short: int) -> int:
    """The short side a picture of w x h is upscaled to: twice as large, at least 1080, at most max_short.
    0 when it is already about as large as that (nothing worth doing)."""
    short = min(int(w), int(h))
    t = min(int(max_short), max(1080, short * 2))
    t -= t % 2
    return t if t >= short * 1.2 else 0


def _job_file(runtime: Path, job: str) -> Path | None:
    if len(job) != JOB_RE_LEN or any(c not in "0123456789abcdef" for c in job):
        return None
    return qdir(runtime) / (job + ".json")


def _read(p: Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _write(p: Path, d: dict) -> None:
    tmp = p.with_name(p.name + ".part")
    tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def enqueue(runtime: Path, image: str, login: str) -> tuple:
    cfg = config(runtime)
    if not cfg:
        return 400, {"ok": False, "error": "这台服务器还没装 AI 放大"}
    s = str(image or "")
    if s.startswith("data:"):
        s = s.split(",", 1)[-1]
    try:
        raw = base64.b64decode(s, validate=False)
    except (ValueError, TypeError):
        raw = b""
    if not raw:
        return 400, {"ok": False, "error": "没收到图片"}
    if len(raw) > MAX_IN_BYTES:
        return 400, {"ok": False, "error": "图片太大（16 MB 以内）"}
    got = image_size(raw)
    if not got or min(got[1], got[2]) < 1:
        return 400, {"ok": False, "error": "读不了这张图（只收 PNG、JPEG、WebP、BMP）"}
    ext, w, h = got
    if max(w, h) > MAX_IN_SIDE:
        return 400, {"ok": False, "error": "这张图已经很大了（最长边超过 %d）" % MAX_IN_SIDE}
    t = target_for(w, h, cfg["max_short"])
    if not t:
        return 400, {"ok": False, "error": "这张图已经够清楚了（短边 %d）" % min(w, h)}
    k = t / min(w, h)
    q = qdir(runtime)
    q.mkdir(parents=True, exist_ok=True)
    job = uuid.uuid4().hex[:JOB_RE_LEN]
    (q / (job + ".in" + ext)).write_bytes(raw)
    ahead = sum(1 for p in q.glob("*.json") if _read(p).get("state") in ("queued", "running"))
    _write(q / (job + ".json"), {"job": job, "login": login, "w": w, "h": h, "short": t, "src": job + ".in" + ext,
                                 "to_w": round(w * k), "to_h": round(h * k), "state": "queued", "at": int(time.time())})
    started = start_worker(runtime)
    return 200, {"ok": True, "job": job, "w": w, "h": h, "to_w": round(w * k), "to_h": round(h * k),
                 "ahead": ahead, "worker": started}


def status(runtime: Path, job: str, login: str, admin: bool = False) -> tuple:
    p = _job_file(runtime, str(job or ""))
    d = _read(p) if p else {}
    if not d or (d.get("login") != login and not admin):
        return 404, {"ok": False, "error": "没有这个放大任务"}
    out = {k: d.get(k) for k in ("job", "state", "w", "h", "to_w", "to_h", "error")}
    out["ok"] = True
    if d.get("state") == "queued":
        out["ahead"] = sum(1 for x in qdir(runtime).glob("*.json")
                           if _read(x).get("state") in ("queued", "running") and _read(x).get("at", 0) < d.get("at", 0))
        if not _worker_alive(runtime):
            out["worker"] = start_worker(runtime)  # the worker died with a job left: start it again
    return 200, out


def image_file(runtime: Path, job: str, login: str, admin: bool = False) -> Path | None:
    p = _job_file(runtime, str(job or ""))
    d = _read(p) if p else {}
    if not d or d.get("state") != "done" or (d.get("login") != login and not admin):
        return None
    f = qdir(runtime) / (d["job"] + ".out.jpg")
    return f if f.is_file() else None


def handle(route: str, payload: dict, row: dict, runtime: Path) -> tuple:
    try:
        return _handle(route, payload, row, runtime)
    except Exception as e:  # noqa: BLE001 - an answer, not a dropped connection
        return 500, {"ok": False, "error": "放大服务出错：" + str(e)[:200]}


def _handle(route: str, payload: dict, row: dict, runtime: Path) -> tuple:
    login = str(row.get("login") or "")
    admin = str(row.get("role") or "") in ("admin", "director")
    p = payload if isinstance(payload, dict) else {}
    if route == "config":
        cfg = config(runtime)
        return 200, {"ok": True, "available": bool(cfg), "max_short": (cfg or {}).get("max_short", 0)}
    if route == "run":
        return enqueue(runtime, p.get("image") or "", login)
    if route == "status":
        return status(runtime, str(p.get("job") or ""), login, admin)
    return 404, {"ok": False, "error": "not-found"}


def _worker_alive(runtime: Path) -> bool:
    lock = Path(runtime) / "upscale-worker.lock"
    try:
        return time.time() - lock.stat().st_mtime < 900
    except OSError:
        return False


def start_worker(runtime: Path) -> str:
    """Run this file's queue once in the background, if it is not already running."""
    if _worker_alive(runtime):
        return "running"
    lock = Path(runtime) / "upscale-worker.lock"
    try:
        py = json.loads((Path(runtime) / "ocr.json").read_text(encoding="utf-8-sig")).get("python") or ""
    except (OSError, ValueError):
        py = ""
    py = py if py and Path(py).exists() else sys.executable
    try:
        lock.write_text("starting", encoding="utf-8")  # taken before the start, so a second call right after waits
    except OSError:
        pass
    kw = {}
    if os.name == "nt":
        kw["creationflags"] = 0x08000000 | 0x00000008  # CREATE_NO_WINDOW | DETACHED_PROCESS
    log = open(Path(runtime) / "upscale.log", "a", encoding="utf-8")
    subprocess.Popen([py, str(Path(__file__).resolve()), "--runtime", str(runtime), "--once"],
                     stdout=log, stderr=log, stdin=subprocess.DEVNULL, close_fds=True, **kw)
    return "started"


def run_queue(runtime: Path) -> int:
    q = qdir(runtime)
    q.mkdir(parents=True, exist_ok=True)
    lock = Path(runtime) / "upscale-worker.lock"
    lock.write_text(str(os.getpid()), encoding="utf-8")
    n = 0
    try:
        while True:
            jobs = [(p, _read(p)) for p in sorted(q.glob("*.json"))]
            todo = [(p, d) for p, d in jobs if d.get("state") == "queued"]
            if not todo:
                break
            short = todo[0][1]["short"]
            group = [(p, d) for p, d in todo if d.get("short") == short][:20]
            for p, d in group:
                d["state"] = "running"
                _write(p, d)
            lock.touch()
            oks = run(runtime, [(q / d.get("src", d["job"] + ".png"), q / (d["job"] + ".out.jpg")) for _p, d in group], short)
            for (p, d), ok in zip(group, oks):
                d["state"] = "done" if ok else "failed"
                if not ok:
                    d["error"] = "放大没成功（显卡忙或出错），再点一次试试"
                d["done_at"] = int(time.time())
                _write(p, d)
                n += 1
        # the button's pictures are kept two days
        for f in q.iterdir():
            try:
                if time.time() - f.stat().st_mtime > KEEP_SECONDS:
                    f.unlink()
            except OSError:
                pass
    finally:
        try:
            lock.unlink()
        except OSError:
            pass
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runtime", required=True)
    ap.add_argument("--once", action="store_true")
    a = ap.parse_args()
    print(time.strftime("%Y-%m-%d %H:%M:%S"), "UPSCALE_QUEUE_DONE", run_queue(Path(a.runtime)), flush=True)


if __name__ == "__main__":
    main()
