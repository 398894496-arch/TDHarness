#!/usr/bin/env python3
"""Proof for company-erp-site-v1: TDH's login for ERPNext on any server, not one site's (server/erp/install-erp-sso.py).

- The ERPNext site is read from its install (.env ERP_SITE_NAME); the TDH site's host and port from site.yml.
- tailnet when the site is this node's Tailscale name (its backend reaches TDH's login at <base>/tdh-sso), else site
  (at https://<site host>:<port>/erp/tdh-sso).
- erp.caddy names no site: install-erp-sso.py puts the ERPNext site in; a bad name is refused; the same routes in other
  line endings are the same.
- tdh-login.yaml: the backend's hosts entry, its CA bundle and where it is mounted.
- winhost.sh (run here, against a stand-in ip and docker): writes the Windows host's address into .env, leaves the
  backend alone when it has that address, recreates it (with tdh-login.yaml in the stack) when the address changed,
  does nothing where the site reach was not set up.
- erp-site-setup.py: the browser authorizes at <base>/tdh-sso; token and userinfo at CFG["sso"].
- erp-company-setup.py: after the wizard the defaults lang and language are the setup language (users made later take it).
- None of the ERP install's files names a site (a tailnet host).
Prints ERP_SITE_PROVE_OK=1.
"""
from __future__ import annotations

import importlib.util
import os
import re
import subprocess
import sys
import tempfile
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
ERP = HERE.parent / "server" / "erp"
FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


def load():
    sys.modules.setdefault("erp_sso", types.SimpleNamespace(ROLES={}))
    spec = importlib.util.spec_from_file_location("install_erp_sso", ERP / "install-erp-sso.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def winhost(m, home: Path, gw: str, have: str) -> tuple[str, str]:
    """Runs winhost.sh in home with ip saying gw and docker saying the backend has the hosts entries have."""
    bin_ = home / "bin"
    bin_.mkdir(exist_ok=True)
    (bin_ / "ip").write_text("#!/bin/sh\necho 'default via %s dev eth0 proto kernel'\n" % gw)
    (bin_ / "docker").write_text("#!/bin/sh\nif [ \"$1\" = inspect ]; then\n  case \"$*\" in *ExtraHosts*) echo '%s';; esac\n  exit 0\nfi\n"
                                 "echo \"$*\" >> \"%s/docker.log\"\n" % (have, home))
    for f in ("ip", "docker"):
        os.chmod(bin_ / f, 0o755)
    sh = home / "winhost.sh"
    sh.write_text(m.WINHOST_SH)
    env = dict(os.environ, PATH=str(bin_) + os.pathsep + os.environ.get("PATH", ""), TDH_ERP_HOME=str(home))
    r = subprocess.run(["bash", str(sh)], env=env, capture_output=True, text=True, timeout=60)
    log = (home / "docker.log").read_text() if (home / "docker.log").exists() else ""
    return r.stdout + r.stderr, log


def main() -> None:
    m = load()
    env = "ERPNEXT_VERSION=v16.60.0@sha256:0f\nERP_SITE_NAME=erp.site.example\nDB_PASSWORD_SECRETS_FILE=/opt/x\n"
    check(m.env_value(env, "ERP_SITE_NAME") == "erp.site.example" and m.env_value(env, "NOPE") == "", "the ERPNext site from its .env")
    check(m.site_yml("host: tdh.site.example\nshare: x\nlogin_port: 8443\n") == ("tdh.site.example", 8443), "the TDH site's host and port from site.yml")
    check(m.site_yml("host: 'Box.Example'\n") == ("box.example", 8443), "site.yml: quoted host, the usual port")
    check(m.reach_of("node.tailnet.example", "node.tailnet.example.") == "tailnet", "a site that is this node's tailnet name: tailnet")
    check(m.reach_of("erp.site.example", "") == "site" and m.reach_of("erp.site.example", "other.tailnet.example") == "site",
          "no Tailscale, or another name: the TDH site")
    check(m.sso_for("tailnet", "https://node.tailnet.example", "h.example", 8443) == "https://node.tailnet.example/tdh-sso",
          "tailnet: the backend uses <base>/tdh-sso")
    check(m.sso_for("site", "https://erp.site.example", "tdh.site.example", 8443) == "https://tdh.site.example:8443/erp/tdh-sso",
          "site: the backend uses the TDH site's /erp/tdh-sso")

    tpl = (ERP / "erp.caddy").read_text(encoding="utf-8")
    check(("header_up Host %s\n" % m.ERP_HOST_MARK) in tpl and ("header_up X-Forwarded-Host %s\n" % m.ERP_HOST_MARK) in tpl
          and not re.search(r"\.ts\.net\b", tpl), "erp.caddy names no site (its Host is the stand-in)")
    out = m.caddy_routes(tpl, "erp.site.example")
    check("header_up Host erp.site.example" in out and "header_up X-Forwarded-Host erp.site.example" in out and m.ERP_HOST_MARK not in out,
          "erp.caddy gets the ERPNext site's name")
    check("handle_path /erp/tdh-sso/*" in out and "rewrite * /company/sso{path}" in out, "erp.caddy keeps TDH's login under /erp/tdh-sso")
    for bad in ("evil.example\n}\nhandle /x {", "", "nodot", "a b.example"):
        try:
            m.caddy_routes(tpl, bad)
            check(False, "refuses the name %r" % bad)
        except ValueError:
            pass
    check(m.same_text(out, "﻿" + out.replace("\n", "\r\n") + "\r\n") and not m.same_text(out, out.replace("erp.site", "erp2.site")),
          "the same routes in other line endings are the same; another name is not")

    ov = m.LOGIN_OVERLAY
    try:
        import yaml  # noqa: PLC0415
        doc = yaml.safe_load(ov)["services"]["backend"]
        check(doc["extra_hosts"] == ["${TDH_SITE_HOST:?}:${TDH_WINDOWS_IP:?}"] and doc["environment"]["REQUESTS_CA_BUNDLE"] == "/etc/tdh-erpnext/ca-bundle.pem"
              and doc["volumes"] == ["/opt/tdh-erpnext/tdh-ca-bundle.pem:/etc/tdh-erpnext/ca-bundle.pem:ro"], "tdh-login.yaml: hosts entry, CA bundle, its mount")
    except ImportError:
        check("REQUESTS_CA_BUNDLE: /etc/tdh-erpnext/ca-bundle.pem" in ov and "${TDH_WINDOWS_IP:?}" in ov, "tdh-login.yaml: hosts entry, CA bundle")
    check("-f tdh-login.yaml" in m.STACK and "db-initialization-fix.yaml" in m.STACK, "the stack takes tdh-login.yaml where it is")
    check("ExecStart=/opt/tdh-erpnext/winhost.sh" in m.WINHOST_UNIT and "After=docker.service" in m.WINHOST_UNIT, "winhost runs at every start, after Docker")

    with tempfile.TemporaryDirectory() as d:
        home = Path(d)
        (home / ".env").write_text("ERP_SITE_NAME=erp.site.example\nTDH_SITE_HOST=tdh.site.example\n")
        say, log = winhost(m, home, "172.20.0.1", "")
        check("winhost" not in say and not log and "TDH_WINDOWS_IP" not in (home / ".env").read_text(), "no tdh-login.yaml: winhost does nothing")
        (home / "tdh-login.yaml").write_text(m.LOGIN_OVERLAY)
        say, log = winhost(m, home, "172.20.0.1", "tdh.site.example:172.20.0.1 ")
        check("TDH_WINDOWS_IP=172.20.0.1" in (home / ".env").read_text() and not log and "already" in say,
              "winhost writes the address; a backend that has it is left alone")
        say, log = winhost(m, home, "172.27.48.1", "tdh.site.example:172.20.0.1 ")
        envt = (home / ".env").read_text()
        check(envt.count("TDH_WINDOWS_IP=") == 1 and "TDH_WINDOWS_IP=172.27.48.1" in envt, "a new address replaces the old in .env")
        check("up -d --no-deps --pull never backend" in log and "-f tdh-login.yaml" in log and "-f private-compose.yaml" in log,
              "the backend is recreated with the whole stack and tdh-login.yaml: " + log.strip()[-120:])

    setup = (ERP / "erp-site-setup.py").read_text(encoding="utf-8")
    check('"authorize_url": base + "/tdh-sso/authorize"' in setup and '"access_token_url": sso + "/token"' in setup
          and '"api_endpoint": sso + "/userinfo"' in setup and 'CFG.get("sso") or base + "/tdh-sso"' in setup,
          "erp-site-setup: the browser at <base>/tdh-sso, the backend at CFG[sso]")
    comp = (ERP / "erp-company-setup.py").read_text(encoding="utf-8")
    check('frappe.db.set_default("lang", CFG["language"])' in comp and 'frappe.db.set_default("language", CFG["language"])' in comp
          and comp.index("set_default(\"language\"") > comp.index("setup_complete({"), "after the wizard, new users' language is the setup language")
    inst = (ERP / "install-erp-sso.py").read_text(encoding="utf-8")
    check('"sso": sso' in inst and 'install_routes(site)' in inst, "the installer passes sso on and installs the routes")
    for f in ("install-erp-sso.py", "erp.caddy", "erp-site-setup.py", "erp-company-setup.py", "../erp_sso.py", "../erp_data.py"):
        t = (ERP / f).read_text(encoding="utf-8")
        check(not re.search(r"[a-z0-9-]+\.tail[0-9a-f]{4,}\.ts\.net", t), "names no tailnet host: " + f)

    if FAILS:
        print("ERP_SITE_PROVE_FAIL=%d" % len(FAILS))
        sys.exit(1)
    print("ERP_SITE_PROVE_OK=1")


if __name__ == "__main__":
    main()
