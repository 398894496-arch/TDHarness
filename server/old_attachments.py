"""company-old-attachments-file-v1: a batch someone asked to file while its originals were not on the server, filed once they are.

The user, 2026-11-30 (an employee: on 11-26 they sent his desk 149 drawings to put into the knowledge base; the desk then ran on
his own computer and wrote only a list of them, each named by its place in that computer's desk-home; once his desk ran
on the server it could not open any of them). The originals come back when he sends them to his desk again (the user:
no upload from the computer by itself, 「不用自动了」). An attachment is kept under the sha256 of its bytes, so the same
drawing sent again lands under the same name in the desk's store on the server.

runtime/old-attachments-file.json is {"items": [{"login", "sha256", "name", "to": [paths under company]}]}. Every round
(the people service, ten minutes, before the knowledge base's own sorting) an item whose file is now in that person's
desk store (desks/<login>/home/attachments/v1: files/<2>/<sha256>/<name>, file-objects/<2>/<sha256>, objects/<2>/<sha256>)
is copied to each of its places (a place that has it already is left; nothing outside company is written) and marked
done. The log has counts only.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import time
from pathlib import Path

HEX64 = re.compile(r"[0-9a-f]{64}")
LOGIN = re.compile(r"[A-Za-z0-9._-]+")


def _copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + ".filing")
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)


def _in_store(desks: Path, login: str, sha: str) -> Path | None:
    store = desks / login / "home" / "attachments" / "v1"
    d = store / "files" / sha[:2] / sha
    if d.is_dir():
        for p in sorted(d.iterdir()):
            if p.is_file() and not p.name.endswith(".part"):
                return p
    for p in (store / "file-objects" / sha[:2] / sha, store / "objects" / sha[:2] / sha):
        if p.is_file():
            return p
    return None


def _inside(company: Path, rel: str) -> Path | None:
    p = (company / rel).resolve()
    return p if company.resolve() in p.parents else None


def file_pending(company: Path, desks: Path, runtime: Path) -> dict:
    out = {"filed": 0, "waiting": 0}
    cfg = runtime / "old-attachments-file.json"
    try:
        j = json.loads(cfg.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return out
    changed = False
    for it in j.get("items") or []:
        if it.get("done"):
            continue
        login, sha = str(it.get("login") or ""), str(it.get("sha256") or "")
        src = _in_store(desks, login, sha) if LOGIN.fullmatch(login) and HEX64.fullmatch(sha) else None
        if src is None:
            out["waiting"] += 1
            continue
        for rel in it.get("to") or []:
            dst = _inside(company, str(rel))
            if dst is not None and not dst.exists():
                _copy(src, dst)
        it["done"] = time.strftime("%Y-%m-%dT%H:%M:%S")
        out["filed"] += 1
        changed = True
    if changed:
        tmp = cfg.with_name(cfg.name + ".tmp")
        tmp.write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, cfg)
    return out
