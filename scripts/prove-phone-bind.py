#!/usr/bin/env python3
"""Proof for company-phone-bind-v1, the server's side (server/phone_bind.py, server/qr_svg.py, people-api, push.py).

- What a phone is told: the host and port from site.yml, the company root and the cloud entry's root as PEM, the
  addresses (phone-bind.json, else the host), the name (phone-bind.json, else the brand's label.txt, else TDH), the
  logo (brand mark.png, only a real PNG and only when small); nothing when there is no company root.
- The QR link carries no certificate, only their SHA-256 fingerprints (the same digits openssl prints), and the cell
  id is sha256(host + "\\n" + root fingerprint)[:24] — what the phone computes (scripts/prove-phone-cells.sh checks the
  same link on both phones).
- Addresses that are not a host, an address or an https URL are dropped; a name is cut to 40 characters and loses
  control characters.
- people-api answers GET /company/login/phone-bind (JSON) and /company/login/phone-bind.svg (the QR code) without a
  sign-in, and 404 with no root.
- Pushes carry the cell ("c") and the company's name as the alert's subtitle; a silent push gets the cell only.
- The QR symbol: the right size for its version, the three finder patterns, quiet zone in the SVG.
Prints PHONE_BIND_PROVE_OK=1.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "server"
sys.path.insert(0, str(SERVER))
import phone_bind as pb  # noqa: E402
import qr_svg  # noqa: E402
import push  # noqa: E402


def check(cond: bool, what: str) -> None:
    if not cond:
        raise SystemExit("PHONE_BIND_PROVE_FAIL " + what)
    print("ok  " + what)


def openssl(*args: str) -> bytes:
    return subprocess.run(["openssl", *args], check=True, capture_output=True).stdout


def make_ca(d: Path, name: str, cn: str) -> Path:
    key, crt = d / (name + ".key"), d / (name + ".crt")
    openssl("req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", str(key),
            "-out", str(crt), "-days", "30", "-subj", "/CN=" + cn, "-addext", "basicConstraints=critical,CA:TRUE")
    return crt


def openssl_fp(crt: Path) -> str:
    der = openssl("x509", "-in", str(crt), "-outform", "DER")
    return hashlib.sha256(der).hexdigest()


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def main() -> None:
    root = Path(tempfile.mkdtemp(prefix="tdh-phone-bind-"))
    rt = root / "runtime"
    rt.mkdir()
    brand = root / "brand"
    brand.mkdir()
    os.environ["TDH_SITE_BRAND"] = str(brand)
    os.environ.pop("TDH_COMPANY_CA", None)
    site = root / "site.yml"
    site.write_text("host: tdh-test.local\nshare: dsh-company\nlogin_port: 8443\ngateway_port: 8450\ncompany_path: x\n", encoding="utf-8")

    check(pb.info(rt, site) is None, "no company root: nothing to bind (no QR, no answer)")

    ca = make_ca(rt, "company-ca", "Test company root")
    (rt / "entry-ca").mkdir()
    entry = make_ca(rt / "entry-ca", "entry-ca", "Test entry root")
    i = pb.info(rt, site)
    ca_fp, entry_fp = openssl_fp(ca), openssl_fp(entry)
    check(i and i["host"] == "tdh-test.local" and i["port"] == 8443 and i["addresses"] == ["tdh-test.local"]
          and i["name"] == "TDH" and i["logo"] == "", "defaults: site.yml's host and port, the host as the only address, the name TDH")
    check(pb.fingerprint(i["ca"]) == ca_fp and [pb.fingerprint(p) for p in i["more_ca"]] == [entry_fp],
          "the company root and the entry root as PEM, their fingerprints what openssl says")
    t = pb.read_link(i["link"])
    check(i["link"].startswith("tdh://bind?d=") and t == {"v": 1, "name": "TDH", "host": "tdh-test.local", "port": 8443,
                                                          "addresses": ["tdh-test.local"], "ca": ca_fp, "more_ca": [entry_fp]},
          "the link carries the fingerprints, never a certificate")
    check("BEGIN" not in base64.urlsafe_b64decode(i["link"].split("d=")[1] + "==").decode(), "no PEM inside the code")
    check(i["cell"] == hashlib.sha256(("tdh-test.local\n" + ca_fp).encode()).hexdigest()[:24] and len(i["cell"]) == 24,
          "cell id = sha256(host + newline + root fingerprint), 24 hex digits")

    (brand / "label.txt").write_text("测试\x07公司" + "名" * 60, encoding="utf-8")
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
    (brand / "mark.png").write_bytes(png)
    i = pb.info(rt, site)
    check(i["name"].startswith("测试公司名") and len(i["name"]) == 40 and "\x07" not in i["name"], "the brand's name, cleaned and cut to 40")
    check(base64.b64decode(i["logo"]) == png, "the brand's mark as the logo")
    (brand / "mark.png").write_bytes(png + b"\0" * (pb.LOGO_MAX + 1))
    check(pb.info(rt, site)["logo"] == "", "a logo over the limit is left out")
    (brand / "mark.png").write_bytes(b"GIF89a....")
    check(pb.info(rt, site)["logo"] == "", "a logo that is not a PNG is left out")

    (rt / "phone-bind.json").write_text(json.dumps({"name": "甲公司", "addresses": [
        "tdh-test.local", "100.64.0.2", "https://203.0.113.7:8443", "javascript:alert(1)", "a b", "http://evil.example"]}), encoding="utf-8")
    i = pb.info(rt, site)
    check(i["name"] == "甲公司" and i["addresses"] == ["tdh-test.local", "100.64.0.2", "https://203.0.113.7:8443"],
          "phone-bind.json: its name, and only addresses that are a host, an address or an https URL")
    (rt / "phone-bind.json").write_text(json.dumps({"more_ca": []}), encoding="utf-8")
    check(pb.info(rt, site)["more_ca"] == [], "a site without a cloud entry lists no entry root")
    (rt / "phone-bind.json").write_text(json.dumps({"host": "Bad Host!"}), encoding="utf-8")
    check(pb.info(rt, site) is None, "a host that is not a name: nothing")
    (rt / "phone-bind.json").unlink()

    # The QR symbol of the link.
    i = pb.info(rt, site)
    m = qr_svg.matrix(i["link"])
    n = len(m)
    ver = (n - 17) // 4
    check(n == ver * 4 + 17 and 1 <= ver <= 40, "QR size fits its version (%d, %d modules)" % (ver, n))

    def finder(x0: int, y0: int) -> bool:
        for dy in range(7):
            for dx in range(7):
                ring = max(abs(dx - 3), abs(dy - 3))
                if m[y0 + dy][x0 + dx] != (ring != 2):
                    return False
        return True
    check(finder(0, 0) and finder(n - 7, 0) and finder(0, n - 7), "the three finder patterns")
    s = pb.svg(i)
    check(s.startswith("<svg") and ('viewBox="0 0 %d %d"' % (n + 8, n + 8)) in s and "<script" not in s, "SVG with a 4-module quiet zone, nothing active")

    # Pushes say which company.
    st = pb.stamp(i, {"aps": {"alert": {"title": "王五", "body": "你好"}, "sound": "default"}, "k": "chat", "t": "grpX"})
    check(st["c"] == i["cell"] and st["aps"]["alert"] == {"title": "王五", "body": "你好", "subtitle": i["name"]},
          "a chat push: the cell and the company's name as subtitle")
    st = pb.stamp(i, {"aps": {"content-available": 1}, "k": "read", "r": [], "b": 0})
    check(st["c"] == i["cell"] and st["aps"] == {"content-available": 1}, "a silent push: the cell only")
    check(pb.stamp(None, {"k": "ai"}) == {"k": "ai"}, "no root: the push as it was")
    sent = []
    fake_root = Path(tempfile.mkdtemp(prefix="tdh-phone-bind-push-"))
    fake_rt = fake_root / "runtime"
    fake_rt.mkdir()
    shutil.copy(rt / "company-ca.crt", fake_rt / "company-ca.crt")
    (fake_rt / "push-devices.json").write_text(json.dumps({"li": [{"token": "ab" * 32, "env": "sandbox"}]}), encoding="utf-8")
    orig_run = push.subprocess.run

    def fake_run(cmd, input=None, **kw):  # noqa: A002
        sent.append(json.loads(input))

        class R:
            stdout = json.dumps({"ok": True, "results": [{"token": "ab" * 32, "status": 200}]})
        return R()

    def one_push() -> dict:
        sent.clear()
        push.subprocess.run = fake_run
        try:
            push.send(fake_rt, {"key_file": "x"}, [{"login": "li", "kind": "chat",
                                                    "payload": {"aps": {"alert": {"title": "t", "body": "b"}}, "k": "chat"}}], node="node")
        finally:
            push.subprocess.run = orig_run
        return sent[0]["items"][0]["payload"]
    check("c" not in one_push(), "a server without a site.yml still sends, unstamped")
    shutil.copy(site, fake_root / "site.yml")
    p = one_push()
    check(p["c"] == pb.cell_id("tdh-test.local", ca_fp) and p["aps"]["alert"]["subtitle"] == i["name"],
          "push.send stamps every push with the cell and the name")

    # people-api: the two answers, no sign-in.
    api_root = Path(tempfile.mkdtemp(prefix="tdh-phone-bind-api-"))
    art = api_root / "runtime"
    (art / "caddy").mkdir(parents=True)
    (art / "roster.json").write_text(json.dumps({"owner": "test", "depts": [{"id": "company", "name": "公司"}], "people": [
        {"login": "tdh", "role": "admin", "dept": "company", "status": "active", "pid": "p-seed"}]}), encoding="utf-8")
    (art / "caddy" / "PASSWORDS.txt").write_text("tdh:seed-pass-123\n", encoding="utf-8")
    (api_root / "site.yml").write_text("host: tdh-test.local\nlogin_port: 9443\n", encoding="utf-8")
    port = free_port()
    env = dict(os.environ, TDH_ROOT=str(api_root), TDH_PEOPLE_PORT=str(port), DSH_LEASE_DIR=str(art / "lease"),
               TDH_SMB_LEDGER=str(api_root / "smb.jsonl"), TDH_CHAT_VOICE="0", TDH_CHAT_CALL="0", TDH_PUSH="0",
               TDH_CHAT_PROVISION="0", TDH_KB_ORGANIZE="0", TDH_DAILY_REPORT="0", TDH_CHAT_ASSIST="0", TDH_CHAT_ARCHIVE="0",
               TDH_ERP_SYNC="0")
    log = api_root / "api.err"
    proc = subprocess.Popen([sys.executable, str(SERVER / "people-api.py")], env=env, stdout=subprocess.DEVNULL, stderr=log.open("w"))

    def get(path: str) -> tuple:
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d%s" % (port, path), timeout=10) as r:
                return int(r.status), r.headers.get("Content-Type", ""), r.read()
        except urllib.error.HTTPError as e:
            return int(e.code), e.headers.get("Content-Type", ""), e.read()
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        code, _, body = get("/company/login/phone-bind")
        check(code == 404 and json.loads(body)["error"] == "no-ca", "people-api: 404 while the server has no root")
        shutil.copy(ca, art / "company-ca.crt")
        code, ctype, body = get("/company/login/phone-bind")
        j = json.loads(body)
        check(code == 200 and j["ok"] and j["host"] == "tdh-test.local" and j["port"] == 9443 and pb.fingerprint(j["ca"]) == ca_fp
              and pb.read_link(j["link"])["ca"] == ca_fp, "people-api: the answer without a sign-in, site.yml's port")
        code, ctype, body = get("/company/login/phone-bind.svg")
        check(code == 200 and ctype == "image/svg+xml" and body.startswith(b"<svg"), "people-api: the QR code as SVG")
    finally:
        proc.terminate()
        proc.wait(timeout=10)
    print("PHONE_BIND_PROVE_OK=1")


if __name__ == "__main__":
    main()
