"""company-phone-bind-v1: what a phone needs to bind this company in the TDH app, and the QR code that carries it.

One app serves several companies (each its own server); the phone keeps each company in a cell of its own. A cell
is bound by scanning this server's QR code (the desk's 「我 → 绑定手机 App」, the download page): it names the server
(host, port, the addresses to try) and carries the SHA-256 fingerprints of the company root and of the public
entry's root. The app then fetches the certificates (GET /company/login/phone-bind), checks them against those
fingerprints and refuses on any difference, so a forged code cannot send the phone to another server with this
company's name; from then on every request of that cell must end at those roots and name that host.

    GET /company/login/phone-bind      JSON: v, name, host, port, addresses, ca (PEM), more_ca (PEMs), logo, cell, link
    GET /company/login/phone-bind.svg  the QR code of `link`

Public on purpose (no sign-in): it holds what every installer already carries (the company root, the address).
Under /company/login/ so Caddy and the phones' cloud entry pass it as they are.

Read on each request, from this server's own files (nothing in Git names a company):
  D:\\dsh\\site.yml                       host, login_port
  D:\\dsh\\runtime\\company-ca.crt          the company root (export-ca.ps1)
  D:\\dsh\\runtime\\entry-ca\\entry-ca.crt   the phones' cloud entry root, when the site has one (cloud/entry-ca.ps1)
  D:\\dsh\\runtime\\phone-bind.json         optional: {"name", "addresses": [...], "host", "more_ca": [paths]}
  D:\\dsh\\runtime\\brand\\label.txt, mark.png   the name and the logo when phone-bind.json gives none (patch_site_brand)

The cell id (the phone's name for the cell, also in every push this server sends: "c") is the first 24 hex digits of
SHA-256(host + "\\n" + the company root's fingerprint): the same on the phone, here and in the proofs.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
from pathlib import Path

LINK_PREFIX = "tdh://bind?d="
HOST_OK = re.compile(r"^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$")
ADDR_OK = re.compile(r"^(?:https://)?[A-Za-z0-9.\-\[\]:]{1,253}/?$")
NAME_MAX = 40
LOGO_MAX = 48 * 1024
PEM_RE = re.compile(r"-----BEGIN CERTIFICATE-----(.+?)-----END CERTIFICATE-----", re.S)


def pem_der(pem: str) -> bytes | None:
    m = PEM_RE.search(pem or "")
    if not m:
        return None
    try:
        return base64.b64decode("".join(m.group(1).split()), validate=True)
    except (ValueError, TypeError):
        return None


def fingerprint(pem: str) -> str:
    der = pem_der(pem)
    return hashlib.sha256(der).hexdigest() if der else ""


def cell_id(host: str, ca_fingerprint: str) -> str:
    return hashlib.sha256((host.lower() + "\n" + ca_fingerprint.lower()).encode("utf-8")).hexdigest()[:24]


def one_pem(path: Path) -> str:
    """The first certificate in a PEM file, as the phone keeps it."""
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return ""
    m = PEM_RE.search(text)
    return m.group(0).strip() + "\n" if m and pem_der(m.group(0)) else ""


def load_site(path: Path) -> dict:
    """site.yml's flat `key: value` lines (as site-cs.py reads them)."""
    out: dict = {}
    try:
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return out
    for raw in lines:
        line = raw.split("#", 1)[0].strip()
        if ":" in line:
            k, v = line.split(":", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def _clean_name(s: str) -> str:
    s = re.sub(r"[\x00-\x1f\x7f]", "", str(s or "")).strip()
    return s[:NAME_MAX]


def _brand_dir() -> Path:
    return Path(os.environ.get("TDH_SITE_BRAND") or r"D:\dsh\runtime\brand")


def info(runtime: Path, site_yml: Path | None = None) -> dict | None:
    """What this server tells a phone; None when it has no company root yet (nothing could be checked)."""
    runtime = Path(runtime)
    ca_path = Path(os.environ.get("TDH_COMPANY_CA") or (runtime / "company-ca.crt"))
    ca = one_pem(ca_path)
    if not ca:
        return None
    site = load_site(Path(site_yml) if site_yml else runtime.parent / "site.yml")
    try:
        conf = json.loads((runtime / "phone-bind.json").read_text(encoding="utf-8-sig"))
        if not isinstance(conf, dict):
            conf = {}
    except (OSError, ValueError):
        conf = {}
    host = str(conf.get("host") or site.get("host") or "").strip().lower()
    if not HOST_OK.match(host):
        return None
    try:
        port = int(conf.get("port") or site.get("login_port") or 8443)
    except (TypeError, ValueError):
        port = 8443
    if not 0 < port < 65536:
        return None
    addresses = [str(a).strip() for a in (conf.get("addresses") or []) if ADDR_OK.match(str(a).strip())][:8] or [host]
    more_paths = conf.get("more_ca")
    if isinstance(more_paths, list):
        more_files = [Path(str(p)) for p in more_paths][:4]
    else:
        more_files = [runtime / "entry-ca" / "entry-ca.crt"]
    more = [p for p in (one_pem(f) for f in more_files) if p and p != ca]
    brand = _brand_dir()
    name = _clean_name(conf.get("name") or "")
    if not name:
        try:
            name = _clean_name((brand / "label.txt").read_text(encoding="utf-8-sig"))
        except OSError:
            name = ""
    name = name or "TDH"
    logo = ""
    try:
        raw = (brand / "mark.png").read_bytes()
        if raw[:8] == b"\x89PNG\r\n\x1a\n" and len(raw) <= LOGO_MAX:
            logo = base64.b64encode(raw).decode("ascii")
    except OSError:
        pass
    ca_fp = fingerprint(ca)
    out = {"ok": True, "v": 1, "name": name, "host": host, "port": port, "addresses": addresses, "ca": ca,
           "more_ca": more, "logo": logo, "cell": cell_id(host, ca_fp)}
    out["link"] = link(out)
    return out


def ticket(i: dict) -> dict:
    """What the QR code carries: no certificate, only the fingerprints the certificates must have."""
    return {"v": 1, "name": i["name"], "host": i["host"], "port": i["port"], "addresses": i["addresses"],
            "ca": fingerprint(i["ca"]), "more_ca": [fingerprint(p) for p in i.get("more_ca") or []]}


def link(i: dict) -> str:
    raw = json.dumps(ticket(i), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return LINK_PREFIX + base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def read_link(text: str) -> dict | None:
    """The ticket inside a link (for the proofs and the desk's own check)."""
    if not str(text or "").startswith(LINK_PREFIX):
        return None
    d = text[len(LINK_PREFIX):]
    try:
        return json.loads(base64.urlsafe_b64decode(d + "=" * (-len(d) % 4)).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None


def svg(i: dict) -> str:
    import qr_svg  # beside this file

    return qr_svg.svg(i["link"], "M")


def stamp(i: dict | None, payload: dict) -> dict:
    """A push to a phone says which company it is from: the cell ("c") and, on what people see, the company's name
    (the app may hold several; company-phone-bind-v1). `i` is info(); unchanged when this server has no root yet."""
    if not i:
        return payload
    out = dict(payload)
    out["c"] = i["cell"]
    aps = out.get("aps")
    if isinstance(aps, dict) and isinstance(aps.get("alert"), dict) and "subtitle" not in aps["alert"]:
        aps = dict(aps)
        aps["alert"] = dict(aps["alert"], subtitle=i["name"])
        out["aps"] = aps
    return out
