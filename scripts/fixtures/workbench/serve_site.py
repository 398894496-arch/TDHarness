"""The desk proof's site (scripts/prove-workbench-desk.mjs): a made-up company on a throwaway root, a stand-in ERPNext
with its records imported (scripts/fixtures/workbench/wb_site.py), a showcase, and the real people service. Prints one
JSON line {"port", "root"} when it is up, then serves until its stdin closes."""
from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
sys.path.insert(0, str(ROOT / "server"))
sys.path.insert(0, str(HERE))
import workbench_api as wa  # noqa: E402
import workbench_erp as we  # noqa: E402
import workbench_import as wi  # noqa: E402
from fake_erp import FakeErp  # noqa: E402
from wb_site import JPEG, make_export, png, runtime_for  # noqa: E402


def main() -> None:
    erp = FakeErp().start()
    erp.add_key("sync-key", "sync-secret", "tdh-sync@tdh-service.local", {"System Manager"})
    root = Path(tempfile.mkdtemp(prefix="tdh-wb-desk-"))
    rt, company = runtime_for(root, erp)
    shutil.copy(HERE / "wedding.json", rt / "workbench.json")
    cfg = wa.load_config(rt)
    src = root / "export" / "old"
    make_export(src, cfg)
    with contextlib.redirect_stdout(io.StringIO()):
        wi.main(["setup", "--runtime", str(rt)])
        wi.main(["run", "--runtime", str(rt), "--source", str(src), "--company", str(company), "--as", "boss"])
    people = wi.roster(rt)
    wa.handle("case_save", {"fields": {"title": "海边仪式", "kind": "婚礼", "tags": "小众", "colors": "白色", "hotel": "海边酒店"}},
              dict(people["boss"], login="boss"), people, rt, company, erp=we.service_erp(rt))
    # a hotel with two halls and photos (company-workbench-hotels-v1)
    boss = dict(people["boss"], login="boss")
    st, hb, _ = wa.handle("hotel_save", {"fields": {"title": "海边酒店", "area": "东区", "coop": "合作中"},
                                         "halls": [{"hall": "一号厅", "length": 30, "width": 20, "height": 8, "tables_min": 20, "tables_max": 30},
                                                   {"hall": "二号厅", "tables_max": 12}]}, boss, people, rt, company, erp=we.service_erp(rt))
    import base64
    for hall, data, w, h in (("", JPEG, 1600, 1000), ("一号厅", png(60, 40, (180, 160, 140)), 60, 40), ("一号厅", png(40, 60, (150, 170, 190)), 40, 60)):
        wa.handle("hotel_photo", {"name": hb["record"]["name"], "hall": hall, "file": base64.b64encode(data).decode(), "width": w, "height": h,
                                  "filename": "p%d%d.%s" % (w, h, "jpg" if data == JPEG else "png")}, boss, people, rt, company, erp=we.service_erp(rt))
    wa.handle("hotel_save", {"fields": {"title": "城里酒店", "area": "西区", "coop": "未合作"}, "halls": [{"hall": "大厅", "tables_max": 50}]},
              boss, people, rt, company, erp=we.service_erp(rt))
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    env = dict(os.environ, TDH_ROOT=str(root), TDH_PEOPLE_PORT=str(port), DSH_LEASE_DIR=str(rt / "lease"), TDH_SMB_LEDGER=str(root / "smb.jsonl"))
    for k in ("TDH_NOTIFY_EVERY", "TDH_CHAT_PROVISION", "TDH_KB_ORGANIZE", "TDH_DAILY_REPORT", "TDH_CHAT_ASSIST", "TDH_CHAT_ARCHIVE",
              "TDH_CHAT_VOICE", "TDH_CHAT_CALL", "TDH_PUSH", "TDH_ERP_SYNC", "TDH_SCHEDULE_NOTIFY"):
        env[k] = "0"
    api = subprocess.Popen([sys.executable, str(ROOT / "server" / "people-api.py")], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        print(json.dumps({"port": port, "root": str(root)}), flush=True)
        sys.stdin.read()
    finally:
        api.terminate()
        api.wait(5)
        erp.stop()
        shutil.rmtree(root, ignore_errors=True)


if __name__ == "__main__":
    main()
