#!/usr/bin/env python3
"""company-phone-bind-v1 proof fixture: real TLS servers on 127.0.0.1 for the phone apps' cell checks.

    servers.py <dir>     makes the certificates, starts the servers, writes <dir>/ready.json, serves until killed

Two companies whose servers both call themselves tdharness.local (as two real sites may), each with its own root;
company A also has a cloud entry root. Every answer at /company/login/phone-bind is made by server/phone_bind.py
itself (a runtime folder per company), so the phones are checked against what a real server says.

  a        A's server (leaf for tdharness.local from A's root)
  b        B's server (leaf for tdharness.local from B's root)
  entry    A's cloud entry (leaf from A's entry root), answering as A
  evil     an impostor: B's certificate, handing out A's roots with its own address (a code pointing here must fail)
  relay    an impostor that hands out A's answer as it is (A's roots, A's addresses): binding through it must end at
           the real A, and nothing may ever go to it afterwards
  wrong    A's root, but a leaf for another name (other.test)

Every server records the Authorization header of each request to <dir>/<name>.auth (one per line), so a proof can
show which tokens reached which server. ready.json: ports, each company's answer and link, the QR matrix of A's link.
"""
from __future__ import annotations

import json
import os
import ssl
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))
import phone_bind  # noqa: E402
import qr_svg  # noqa: E402

HOST = "tdharness.local"


def openssl(*a: str) -> None:
    subprocess.run(["openssl", *a], check=True, capture_output=True)


def ca(d: Path, name: str, extra: str = "") -> None:
    cnf = d / (name + ".cnf")
    cnf.write_text("[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=v3\n[dn]\nCN=%s\n[v3]\n"
                   "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n%s"
                   % (name, extra), encoding="ascii")
    openssl("req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", str(d / (name + ".key")),
            "-out", str(d / (name + ".crt")), "-days", "30", "-config", str(cnf))


def leaf(d: Path, name: str, by: str, dns: str) -> None:
    openssl("req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", str(d / (name + ".key")),
            "-out", str(d / (name + ".csr")), "-subj", "/CN=" + dns)
    ext = d / (name + ".ext")
    ext.write_text("basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n"
                   "subjectAltName=DNS:%s\n" % dns, encoding="ascii")
    openssl("x509", "-req", "-in", str(d / (name + ".csr")), "-CA", str(d / (by + ".crt")), "-CAkey", str(d / (by + ".key")),
            "-CAcreateserial", "-out", str(d / (name + ".crt")), "-days", "20", "-sha256", "-extfile", str(ext))


def main() -> None:
    d = Path(sys.argv[1]).resolve()
    d.mkdir(parents=True, exist_ok=True)
    ca(d, "ca-a")
    ca(d, "entry-a", "nameConstraints=critical,permitted;DNS:%s\n" % HOST)
    ca(d, "ca-b")
    leaf(d, "leaf-a", "ca-a", HOST)
    leaf(d, "leaf-b", "ca-b", HOST)
    leaf(d, "leaf-entry", "entry-a", HOST)
    leaf(d, "leaf-wrong", "ca-a", "other.test")

    socks = {}
    for name in ("a", "b", "entry", "evil", "relay", "wrong"):
        s = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        socks[name] = s
    port = {k: v.server_address[1] for k, v in socks.items()}

    def runtime(name: str, root: str, entry: str | None, addresses: list, label: str) -> dict:
        rt = d / ("rt-" + name) / "runtime"
        rt.mkdir(parents=True, exist_ok=True)
        (rt / "company-ca.crt").write_bytes((d / (root + ".crt")).read_bytes())
        (rt.parent / "site.yml").write_text("host: %s\nlogin_port: 8443\n" % HOST, encoding="utf-8")
        conf = {"name": label, "addresses": addresses, "more_ca": [str(d / (entry + ".crt"))] if entry else []}
        (rt / "phone-bind.json").write_text(json.dumps(conf, ensure_ascii=False), encoding="utf-8")
        os.environ["TDH_SITE_BRAND"] = str(d / "no-brand")
        return phone_bind.info(rt)

    a = runtime("a", "ca-a", "entry-a", ["https://127.0.0.1:%d" % port["a"], "https://127.0.0.1:%d" % port["entry"]], "甲公司")
    b = runtime("b", "ca-b", None, ["https://127.0.0.1:%d" % port["b"]], "乙公司")
    evil = dict(a, addresses=["https://127.0.0.1:%d" % port["evil"]])
    answers = {"a": a, "b": b, "entry": a, "evil": evil, "relay": a, "wrong": a}
    certs = {"a": "leaf-a", "b": "leaf-b", "entry": "leaf-entry", "evil": "leaf-b", "relay": "leaf-b", "wrong": "leaf-wrong"}
    for name, s in socks.items():
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(str(d / (certs[name] + ".crt")), str(d / (certs[name] + ".key")))
        s.socket = ctx.wrap_socket(s.socket, server_side=True)
        s.answer = answers[name]  # type: ignore[attr-defined]
        s.auth_log = d / (name + ".auth")  # type: ignore[attr-defined]
        s.auth_log.write_text("", encoding="utf-8")  # type: ignore[attr-defined]
        threading.Thread(target=s.serve_forever, daemon=True).start()
    ready = {"host": HOST, "port": port, "a": a, "b": b, "dir": str(d),
             "qr": ["".join("1" if v else "0" for v in row) for row in qr_svg.matrix(a["link"], "M")],
             "ca_b_pem": (d / "ca-b.crt").read_text(encoding="ascii")}
    tmp = d / "ready.json.tmp"
    tmp.write_text(json.dumps(ready, ensure_ascii=False), encoding="utf-8")
    tmp.replace(d / "ready.json")
    print("SERVERS_READY=" + str(d / "ready.json"), flush=True)
    threading.Event().wait()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _note(self) -> None:
        with self.server.auth_log.open("a", encoding="utf-8") as f:  # type: ignore[attr-defined]
            f.write((self.headers.get("Authorization") or "-") + " " + self.path + "\n")

    def _reply(self, code: int, obj: dict) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        self._note()
        if self.path == "/company/login/phone-bind":
            self._reply(200, self.server.answer)  # type: ignore[attr-defined]
        else:
            self._reply(200, {"ok": True, "path": self.path})

    def do_POST(self) -> None:
        self._note()
        n = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(n)
        self._reply(200, {"ok": True, "path": self.path})


if __name__ == "__main__":
    main()
