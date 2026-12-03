"""company-erp-sso-v1, company-erp-site-v1: set up TDH's login for ERPNext on this server (run as an administrator;
idempotent).

The ERPNext install (WSL distro TDH-ERPNext-Ubuntu, compose project tdh-erpnext in /opt/tdh-erpnext) says which site it
is: ERP_SITE_NAME in its .env. ERPNext's own address is https://<that site>; the browser only ever sees it through the
desk's relay (desk/plugins/company-shell/lib/erp-relay.js, by the site's 8443 and erp.caddy). What else reaches it, and
how ERPNext's backend reaches TDH's login (the code-for-token exchange and who it is), depends on the server:
  tailnet  the site is this node's Tailscale name: Tailscale Serve sends https://<site>/tdh-sso to the people service
           with the tailnet's own certificate, and the backend resolves the name to the node's tailnet address.
  site     anything else (BIGDAY, 2026-12-02: no Tailscale on that server): the backend goes to the TDH site itself,
           https://<site.yml host>:<login_port>/erp/tdh-sso (erp.caddy), at the Windows host's address as WSL sees it
           (kept current at every start of the distro: tdh-erpnext-winhost.service), trusting the site's own root (the
           one the site's certificate verifies with) besides the usual ones. Nothing new listens anywhere.

  1. runtime/erp-sso.json: the login's settings and secrets, made once (admins only, like the rest of runtime);
     runtime/erp-roles.json: what each TDH role or department gets in ERPNext at creation (made once, then edited).
  2. ERPNext: erp-site-setup.py in the backend container (the sync's user and API key, the TDH login provider); its
     redirect address goes into the settings.
  3. erp.caddy (with this site's name) in runtime/caddy/ext: Caddy reloaded, or restarted once no model reply streams
     through it, only when the routes changed.
  4. The backend reaches TDH's login: tailnet, an extra hosts entry in private-compose.yaml (the file the stack always
     uses); site, tdh-login.yaml beside it (its hosts entry, the CA bundle), the backend recreated when they change,
     then asked to reach the login's health from inside.
  5. tailnet: Tailscale Serve https://<site>/tdh-sso -> http://127.0.0.1:4181/company/sso.
  6. The agent's ERPNext guide (skills/company-erpnext) and its reads and writes (skills/company-erpnext-data) into
     the company's _skills. This company's own ERPNext note (company-erpnext-site) is its own, written on its server.
No secret is printed; prints ERP_SSO_INSTALL_OK=1.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import socket
import ssl
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
RT = Path(os.environ.get("TDH_RUNTIME") or r"D:\dsh\runtime")
SITE_YML = Path(os.environ.get("TDH_SITE_YML") or r"D:\dsh\site.yml")
DISTRO = "TDH-ERPNext-Ubuntu"
HOME = "/opt/tdh-erpnext"
ERP_ORIGIN = "http://127.0.0.1:18080"
# The stack as it is always run (tdh-login.yaml only where the site reach made it).
STACK = ('STACK="docker compose -p tdh-erpnext -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.mariadb-secrets.yaml '
         '-f overrides/compose.redis.yaml -f private-compose.yaml -f db-initialization-fix.yaml"\n'
         '[ -f tdh-login.yaml ] && STACK="$STACK -f tdh-login.yaml"\n')
HOST_RE = re.compile(r"^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
ERP_HOST_MARK = "TDH_ERP_HOST"           # erp.caddy's stand-in for this site's ERPNext name
# Where the site's root may be (Caddy's local authority, as the user Caddy runs as; the company's own root).
ROOTS = (Path(os.environ.get("SystemRoot") or r"C:\Windows") / "System32" / "config" / "systemprofile" / "AppData" / "Roaming" / "Caddy" / "pki"
         / "authorities" / "local" / "root.crt",
         Path(os.environ.get("APPDATA") or ".") / "Caddy" / "pki" / "authorities" / "local" / "root.crt",
         RT / "company-ca.crt")
sys.path.insert(0, str(HERE.parent))
import erp_sso  # noqa: E402


# -- what this server is (pure; scripts/prove-erp-site.py tries them) ------------------------------------------------

def env_value(text: str, key: str) -> str:
    """A value of a docker compose .env file."""
    for line in str(text or "").splitlines():
        k, sep, v = line.strip().partition("=")
        if sep and k.strip() == key:
            return v.strip().strip("'\"")
    return ""


def site_yml(text: str) -> tuple[str, int]:
    """The TDH site's host and its login port, from site.yml."""
    host = re.search(r"(?m)^host:\s*['\"]?([^'\"\s#]+)", text or "")
    port = re.search(r"(?m)^login_port:\s*['\"]?(\d+)", text or "")
    return (host.group(1).lower() if host else "", int(port.group(1)) if port else 8443)


def reach_of(site: str, tailnet: str) -> str:
    """tailnet when the ERPNext site is this node's Tailscale name, else site."""
    return "tailnet" if site and tailnet and site == tailnet.rstrip(".").lower() else "site"


def sso_for(reach: str, base: str, host: str, port: int) -> str:
    """TDH's login as ERPNext's backend reaches it (the browser always uses <base>/tdh-sso through the desk)."""
    return base + "/tdh-sso" if reach == "tailnet" else "https://%s:%d/erp/tdh-sso" % (host, port)


def caddy_routes(template: str, erp_host: str) -> str:
    if not HOST_RE.match(erp_host):
        raise ValueError("not a host name: %r" % erp_host)
    return template.replace(ERP_HOST_MARK, erp_host)


def same_text(a: str, b: str) -> bool:
    norm = lambda s: "\n".join(x.rstrip() for x in str(s or "").lstrip("\ufeff").replace("\r\n", "\n").split("\n")).strip()
    return norm(a) == norm(b)


LOGIN_OVERLAY = """# company-erp-site-v1 (written by TDH's install-erp-sso.py; run again rather than edit): ERPNext's backend reaches the
# TDH site for TDH's login, at the Windows host's address as WSL sees it (TDH_WINDOWS_IP in .env, kept current by
# tdh-erpnext-winhost.service), trusting the site's own root besides the usual ones (tdh-ca-bundle.pem).
services:
  backend:
    extra_hosts:
      - "${TDH_SITE_HOST:?}:${TDH_WINDOWS_IP:?}"
    environment:
      REQUESTS_CA_BUNDLE: /etc/tdh-erpnext/ca-bundle.pem
    volumes:
      - /opt/tdh-erpnext/tdh-ca-bundle.pem:/etc/tdh-erpnext/ca-bundle.pem:ro
"""

# At every start of the distro: the Windows host's address (WSL's default route, NAT networking) into .env, and the
# backend recreated when the address it has is not that one any more.
WINHOST_SH = """#!/bin/bash
# company-erp-site-v1 (written by TDH's install-erp-sso.py): the backend's way to the TDH site follows the Windows
# host's address, which WSL may change at a start.
set -eu
cd "${TDH_ERP_HOME:-/opt/tdh-erpnext}"
[ -f tdh-login.yaml ] || exit 0
host=$(sed -n 's/^TDH_SITE_HOST=//p' .env | tail -1)
gw=$(ip -4 route show default | awk '{print $3; exit}')
[ -n "$host" ] && [ -n "$gw" ] || { echo "winhost: no site host or no default route"; exit 0; }
if ! grep -qx "TDH_WINDOWS_IP=$gw" .env; then
  { grep -v '^TDH_WINDOWS_IP=' .env || true; echo "TDH_WINDOWS_IP=$gw"; } > .env.new
  cat .env.new > .env
  rm -f .env.new
fi
for i in $(seq 1 90); do docker inspect tdh-erpnext-backend-1 >/dev/null 2>&1 && break; sleep 2; done
have=$(docker inspect -f '{{range .HostConfig.ExtraHosts}}{{.}} {{end}}' tdh-erpnext-backend-1 2>/dev/null || true)
case " $have " in *" $host:$gw "*) echo "winhost: $host is $gw already"; exit 0 ;; esac
%(stack)s
$STACK up -d --no-deps --pull never backend
echo "winhost: backend now reaches $host at $gw"
""" % {"stack": STACK.rstrip("\n")}

WINHOST_UNIT = """[Unit]
Description=TDH ERPNext: the backend reaches the TDH site at the Windows host's current address
After=docker.service network-online.target
Wants=network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/opt/tdh-erpnext/winhost.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
"""


# -- doing it ---------------------------------------------------------------------------------------------------------

def wsl(script: str, timeout: int = 600) -> str:
    r = subprocess.run(["wsl.exe", "-d", DISTRO, "-u", "root", "--exec", "/bin/bash", "-s"], input=script.encode("utf-8"),
                       capture_output=True, timeout=timeout)
    out = r.stdout.decode("utf-8", "replace")
    if r.returncode != 0:
        raise SystemExit("WSL step failed (%d): %s" % (r.returncode, (out + r.stderr.decode("utf-8", "replace"))[-600:]))
    return out


def save(path: Path, data: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def tailnet_name() -> str:
    try:
        r = subprocess.run(["tailscale.exe", "status", "--json"], capture_output=True, timeout=20)
        return str((json.loads(r.stdout.decode("utf-8", "replace") or "{}").get("Self") or {}).get("DNSName") or "").rstrip(".").lower()
    except (OSError, ValueError, subprocess.SubprocessError):
        return ""


def site_root(host: str, port: int) -> str:
    """The PEM of the root the TDH site's certificate verifies with (as the backend will check it: by name)."""
    for p in ROOTS:
        try:
            pem = p.read_text(encoding="utf-8-sig")
        except OSError:
            continue
        if "BEGIN CERTIFICATE" not in pem:
            continue
        ctx = ssl.create_default_context(cadata=pem)
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=8) as s, ctx.wrap_socket(s, server_hostname=host):
                return pem.strip() + "\n"
        except (OSError, ssl.SSLError):
            continue
    raise SystemExit("no root here verifies the TDH site's certificate for %s:%d" % (host, port))


def install_routes(erp_host: str) -> str:
    """erp.caddy with this site's name into Caddy's extensions; Caddy reloaded (or restarted) only when it changed."""
    text = caddy_routes((HERE / "erp.caddy").read_text(encoding="utf-8"), erp_host)
    ext = RT / "caddy" / "ext" / "erp.caddy"
    try:
        old = ext.read_text(encoding="utf-8-sig")
    except OSError:
        old = None
    if old is not None and same_text(old, text):
        return "unchanged"
    caddy, cfile = RT / "caddy" / "caddy.exe", RT / "caddy" / "Caddyfile"
    ext.parent.mkdir(parents=True, exist_ok=True)
    ext.write_text(text, encoding="utf-8")
    r = subprocess.run([str(caddy), "validate", "--config", str(cfile), "--adapter", "caddyfile"], capture_output=True, timeout=60)
    if r.returncode != 0:
        if old is None:
            ext.unlink()
        else:
            ext.write_text(old, encoding="utf-8")
        raise SystemExit("Caddy refused the ERPNext routes: " + (r.stdout + r.stderr).decode("utf-8", "replace")[-400:])
    if not re.search(r"(?m)^\s*admin\s+off\b", cfile.read_text(encoding="utf-8-sig")):
        r = subprocess.run([str(caddy), "reload", "--config", str(cfile), "--adapter", "caddyfile"], capture_output=True, timeout=60)
        if r.returncode != 0:
            raise SystemExit("Caddy reload failed: " + (r.stdout + r.stderr).decode("utf-8", "replace")[-300:])
        return "reloaded"
    # No admin endpoint: restarted once no model reply is streaming through it (3 minutes at most), as the mail's install.
    ps = r"""
$pids = @(Get-Process -Name caddy -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
for ($i = 0; $i -lt 90; $i++) {
  $busy = @(Get-NetTCPConnection -RemotePort 8450 -State Established -ErrorAction SilentlyContinue | Where-Object { $pids -contains $_.OwningProcess }).Count
  if ($busy -eq 0) { break }
  Start-Sleep 2
}
Stop-ScheduledTask -TaskName 'Autostart-Caddy-8443'
Start-Sleep 1
Start-ScheduledTask -TaskName 'Autostart-Caddy-8443'
for ($j = 0; $j -lt 30; $j++) {
  if (Get-NetTCPConnection -LocalPort 8443 -State Listen -ErrorAction SilentlyContinue) { 'CADDY_UP waited ' + ($i * 2); exit 0 }
  Start-Sleep 1
}
'CADDY_DOWN'; exit 1
"""
    r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps], capture_output=True, timeout=300)
    if r.returncode != 0:
        raise SystemExit("Caddy did not come back after its restart")
    return "restarted (" + r.stdout.decode("utf-8", "replace").strip().splitlines()[-1] + "s)"


def main() -> None:
    site = env_value(wsl("cat %s/.env\n" % HOME), "ERP_SITE_NAME").lower()
    if not HOST_RE.match(site):
        raise SystemExit("ERPNext's .env names no site (ERP_SITE_NAME): is ERPNext installed in %s?" % DISTRO)
    base = "https://" + site
    reach = reach_of(site, tailnet_name())
    host, port = site_yml(SITE_YML.read_text(encoding="utf-8-sig")) if SITE_YML.exists() else ("", 8443)
    if reach == "site" and not HOST_RE.match(host):
        raise SystemExit("site.yml names no host for the TDH site")
    sso = sso_for(reach, base, host, port)
    print("0 ERPNext site %s, its backend reaches TDH's login by the %s (%s)" % (site, "tailnet" if reach == "tailnet" else "TDH site", sso))

    cfgf = RT / "erp-sso.json"
    try:
        cfg = json.loads(cfgf.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        cfg = {}
    cfg.update({"on": True, "base": base, "client_id": cfg.get("client_id") or "tdh-erpnext", "email_domain": "tdharness.local",
                "erp_origin": ERP_ORIGIN, "reach": reach})
    for k in ("client_secret", "cookie_key", "api_secret"):
        cfg[k] = cfg.get(k) or secrets.token_urlsafe(32)
    cfg["api_key"] = cfg.get("api_key") or secrets.token_hex(8)
    save(cfgf, cfg)
    if not (RT / "erp-roles.json").exists():
        save(RT / "erp-roles.json", erp_sso.ROLES)
    print("1 settings ready (secrets kept in runtime, not shown)")

    setup = "CFG = " + json.dumps({"site": site, "base": base, "sso": sso, "sync_user": "tdh-sync@tdh-service.local", "api_key": cfg["api_key"],
                                   "api_secret": cfg["api_secret"], "client_id": cfg["client_id"], "client_secret": cfg["client_secret"]}) + "\n"
    setup += (HERE / "erp-site-setup.py").read_text(encoding="utf-8")
    script = ("cd %s && docker exec -i tdh-erpnext-backend-1 bash -c 'cd /home/frappe/frappe-bench/sites && ../env/bin/python -' <<'TDHPY'\n" % HOME
              + setup + "\nTDHPY\n")
    got = wsl(script)
    m = re.search(r"^SETUP (\{.*\})$", got, re.M)
    if not m:
        raise SystemExit("ERPNext setup gave no result: " + got[-400:])
    res = json.loads(m.group(1))
    print("2 ERPNext:", json.dumps(res, ensure_ascii=False))
    if not res.get("authorize_ok") or not str(res.get("redirect_uri", "")).startswith(base + "/api/method/"):
        raise SystemExit("ERPNext's TDH login is not as expected")
    cfg["redirect_uri"] = res["redirect_uri"]
    save(cfgf, cfg)
    print("3 the site's ERPNext routes (erp.caddy): " + install_routes(site))

    if reach == "tailnet":
        ip = subprocess.run(["tailscale.exe", "ip", "-4"], capture_output=True).stdout.decode().split()[0]
        entry = "%s:%s" % (site, ip)
        patch = r"""set -eu
cd %(home)s
%(stack)s
f=private-compose.yaml
if ! grep -q '%(entry)s' "$f"; then
  cp -n "$f" "$f.bak-sso"
  python3 - "$f" '%(entry)s' <<'TDHPY'
import sys
p, entry = sys.argv[1], sys.argv[2]
lines = open(p).read().split("\n")
lines = [l for l in lines if "extra_hosts" not in l and "ts.net:" not in l]
i = lines.index("  backend:")
lines[i + 1:i + 1] = ["    extra_hosts:", '      - "' + entry + '"']
open(p, "w").write("\n".join(lines))
TDHPY
  $STACK config --quiet
  $STACK up -d --no-deps --pull never backend
fi
for i in $(seq 1 40); do curl -fsS --max-time 3 http://127.0.0.1:18080/api/method/ping | grep -q pong && break; sleep 2; done
docker exec tdh-erpnext-backend-1 getent hosts %(site)s | awk '{print "backend resolves the tailnet name: " ($1 != "" ? "yes" : "no")}'
""" % {"home": HOME, "entry": entry, "stack": STACK, "site": site}
        print("4", wsl(patch).strip().splitlines()[-1])
    else:
        root = site_root(host, port)
        files = {"tdh-login.yaml": LOGIN_OVERLAY, "winhost.sh": WINHOST_SH, "tdh-site-root.pem": root}
        put = "".join("cat > %s/%s.new <<'TDHFILE'\n%sTDHFILE\n" % (HOME, n, t if t.endswith("\n") else t + "\n") for n, t in files.items())
        patch = r"""set -eu
cd %(home)s
%(put)s
changed=0
for f in tdh-login.yaml winhost.sh tdh-site-root.pem; do
  if ! cmp -s "$f.new" "$f"; then mv -f "$f.new" "$f"; changed=1; else rm -f "$f.new"; fi
done
chmod 0755 winhost.sh
chmod 0644 tdh-site-root.pem tdh-login.yaml
sed -i '/^TDH_SITE_HOST=/d' .env
echo "TDH_SITE_HOST=%(host)s" >> .env
grep -q '^TDH_WINDOWS_IP=' .env || echo "TDH_WINDOWS_IP=$(ip -4 route show default | awk '{print $3; exit}')" >> .env
# The usual roots (the backend's own, from its image) and the site's: the backend's bundle for every https it opens.
ca=$(docker exec tdh-erpnext-backend-1 /home/frappe/frappe-bench/env/bin/python -c 'import certifi; print(certifi.where())')
docker exec tdh-erpnext-backend-1 cat "$ca" > tdh-ca-bundle.pem.new
grep -q 'BEGIN CERTIFICATE' tdh-ca-bundle.pem.new
cat tdh-site-root.pem >> tdh-ca-bundle.pem.new
chmod 0644 tdh-ca-bundle.pem.new
if ! cmp -s tdh-ca-bundle.pem.new tdh-ca-bundle.pem; then mv -f tdh-ca-bundle.pem.new tdh-ca-bundle.pem; changed=1; else rm -f tdh-ca-bundle.pem.new; fi
cat > /etc/systemd/system/tdh-erpnext-winhost.service <<'TDHFILE'
%(unit)sTDHFILE
systemctl daemon-reload
systemctl enable tdh-erpnext-winhost.service >/dev/null 2>&1
%(stack)s
$STACK config --quiet
if [ "$changed" = 1 ] || ! docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' tdh-erpnext-backend-1 | grep -q '^REQUESTS_CA_BUNDLE='; then
  $STACK up -d --no-deps --pull never backend
fi
./winhost.sh
for i in $(seq 1 60); do curl -fsS --max-time 3 http://127.0.0.1:18080/api/method/ping | grep -q pong && break; sleep 2; done
docker exec tdh-erpnext-backend-1 /home/frappe/frappe-bench/env/bin/python -c '
import json, sys, requests
try:
    ok = requests.get(sys.argv[1] + "/health", timeout=15).json().get("ok") is True
except Exception as e:
    ok = False; print("backend to the TDH site: " + type(e).__name__)
print("backend reaches TDH login at the TDH site: " + ("yes" if ok else "no"))
' '%(sso)s'
""" % {"home": HOME, "put": put, "host": host, "unit": WINHOST_UNIT, "stack": STACK, "sso": sso}
        last = wsl(patch).strip().splitlines()[-1]
        print("4", last)
        if not last.endswith(": yes"):
            raise SystemExit("ERPNext's backend does not reach TDH's login at " + sso)

    if reach == "tailnet":
        st = json.loads(subprocess.run(["tailscale.exe", "serve", "status", "--json"], capture_output=True).stdout.decode() or "{}")
        handlers = ((st.get("Web") or {}).get(site + ":443") or {}).get("Handlers") or {}
        if (handlers.get("/tdh-sso") or {}).get("Proxy") != "http://127.0.0.1:4181/company/sso":
            r = subprocess.run(["tailscale.exe", "serve", "--bg", "--https=443", "--set-path=/tdh-sso", "--yes", "http://127.0.0.1:4181/company/sso"],
                               capture_output=True)
            if r.returncode != 0:
                raise SystemExit("Tailscale Serve failed: " + r.stderr.decode("utf-8", "replace")[-300:])
        st = json.loads(subprocess.run(["tailscale.exe", "serve", "status", "--json"], capture_output=True).stdout.decode() or "{}")
        handlers = ((st.get("Web") or {}).get(site + ":443") or {}).get("Handlers") or {}
        funnel = any(bool(v) for v in (st.get("AllowFunnel") or {}).values())
        print("5 serve: / -> %s; /tdh-sso -> %s; funnel %s" % ((handlers.get("/") or {}).get("Proxy"), (handlers.get("/tdh-sso") or {}).get("Proxy"), funnel))
        if funnel or (handlers.get("/") or {}).get("Proxy") != ERP_ORIGIN:
            raise SystemExit("Tailscale Serve is not as expected")

    for name in ("company-erpnext", "company-erpnext-data"):        # the guide; the agent's reads and writes
        skills = Path(os.environ.get("TDH_COMPANY") or r"D:\dsh\company") / "_skills" / name
        skills.mkdir(parents=True, exist_ok=True)
        (skills / "SKILL.md").write_bytes((HERE / "skills" / name / "SKILL.md").read_bytes())
    print("6 skills company-erpnext, company-erpnext-data in _skills (desks take them at their next start)")
    print("ERP_SSO_INSTALL_OK=1")


if __name__ == "__main__":
    main()
