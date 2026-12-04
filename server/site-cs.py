#!/usr/bin/env python3
"""Emit Site.cs and Caddyfile from a host/share/ports dict. No office literals."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path


def zip_mark(path: Path) -> str:
    import zipfile

    with zipfile.ZipFile(path, "r") as zin:
        names = [n.replace("\\", "/") for n in zin.namelist()]
        key = "CompanyDesk/BUILD.json" if "CompanyDesk/BUILD.json" in names else "BUILD.json"
        data = json.loads(zin.read(key).decode("utf-8-sig"))
    mark = str(data.get("mark") or "")
    if len(mark) != 32:
        raise SystemExit("zip-mark-missing")
    return mark


def load_site(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        k, v = line.split(":", 1)
        data[k.strip()] = v.strip().strip('"').strip("'")
    need = ("host", "share", "login_port", "gateway_port", "company_path")
    missing = [k for k in need if k not in data]
    if missing:
        raise SystemExit("site missing: " + ",".join(missing))
    return data


def company_ca() -> Path:
    """This server's Caddy root, exported by export-ca.ps1 and packed into the clients."""
    return Path(os.environ.get("TDH_COMPANY_CA") or r"D:\dsh\runtime\company-ca.crt")


def gateway_base(site: dict[str, str]) -> str:
    # Desks go through Caddy (TLS, /gw on the login port) once the root they need to
    # trust it exists; before that, plain 8450 as before. Clients, AppHost and the
    # gateway all decide from the same file, so they never disagree.
    if company_ca().is_file():
        return "https://%s:%s/gw/v1" % (site["host"], site["login_port"])
    return "http://%s:%s/v1" % (site["host"], site["gateway_port"])


def emit_cs(site: dict[str, str]) -> str:
    host = site["host"]
    share = site["share"]
    lp = site["login_port"]
    gp = site["gateway_port"]
    company = site["company_path"]
    unc = "\\\\%s\\%s" % (host, share)
    unc_cs = unc.replace("\\", "\\\\")
    return (
        "// Generated at install. Do not commit.\n"
        "internal static class Site\n"
        "{\n"
        '    internal const string Host = "%s";\n' % host
        + '    internal const string Share = "%s";\n' % share
        + '    internal const string LoginUrl = "https://%s:%s/company/login";\n' % (host, lp)
        + '    internal const string SessionUrl = "https://%s:%s/company/sessions";\n' % (host, lp)
        + '    internal const string ZipUrl = "https://%s:%s/client/CompanyDesk-win.zip?v=login1";\n' % (host, lp)
        + '    internal const string ShareUnc = "%s";\n' % unc_cs
        + '    internal const string ShareUncFwd = "//%s/%s";\n' % (host, share)
        + '    internal const string GatewayBase = "%s";\n' % gateway_base(site)
        + '    internal const string NoProxy = "localhost,127.0.0.1,%s";\n' % host
        + '    internal const string CompanyPath = "%s";\n' % company
        + '    internal const string SmbUserFallback = "dshshare";\n'
        + "}\n"
    )


def entry_proxy(site: dict[str, str]) -> str:
    """company-mobile-entry-v1: the cloud entry's address in the company tunnel (site.yml entry_proxy, e.g. 10.0.0.1).
    Caddy takes X-Forwarded-For from it only, so the people service's sign-in throttle counts each phone's address
    instead of the entry's; the entry sets that header itself (server/cloud/tdh-entry.nginx.conf)."""
    ip = site.get("entry_proxy", "")
    if ip and not re.fullmatch(r"(?:\d{1,3}\.){3}\d{1,3}", ip):
        raise SystemExit("site entry_proxy: not an IPv4 address")
    return "\t\ttrusted_proxies static %s/32\n" % ip if ip else ""


def emit_caddy(site: dict[str, str]) -> str:
    host = site["host"]
    lp = site["login_port"]
    return """{
	admin off
	skip_install_trust
	local_certs
	auto_https disable_redirects
	default_sni %s
	# 员工常只输入 host:8443 不带 https://，浏览器就发明文 http。同端口识别明文请求并跳到 https。
	servers :%s {
		listener_wrappers {
			http_redirect
			tls
		}
%s	}
}

https://%s:%s, https://:%s {
	tls internal
	log {
		output file D:/dsh/logs/caddy-sec.log
	}
	handle /client/CompanyDesk-win.zip* {
		header Cache-Control "no-store"
		header Content-Disposition "attachment; filename=\\"CompanyDesk-win.zip\\""
		root * D:/dsh/client-dist
		rewrite * /CompanyDesk-win.zip
		file_server
	}
	handle /client/TDHarness-Setup.exe* {
		header Cache-Control "no-store"
		header Content-Disposition "attachment; filename=\\"TDHarness-Setup.exe\\""
		root * D:/dsh/client-dist
		rewrite * /TDHarness-Setup.exe
		file_server
	}
	handle /client* {
		header Cache-Control "no-store"
		root * D:/dsh/client-dist
		uri strip_prefix /client
		file_server
	}
	# The model gateway for desks, over this TLS listener. The gateway checks every
	# request's token itself; it trusts no address, so coming from Caddy gives nothing.
	handle_path /gw/* {
		reverse_proxy 127.0.0.1:8450 {
			flush_interval -1
			transport http {
				response_header_timeout 0
				read_timeout 0
				write_timeout 0
			}
		}
	}
	handle /company/login* {
		reverse_proxy 127.0.0.1:4181 {
			flush_interval -1
		}
	}
	handle /company/sessions* {
		reverse_proxy 127.0.0.1:4181 {
			flush_interval -1
		}
	}
	handle /company/desk-lease* {
		reverse_proxy 127.0.0.1:4181 {
			flush_interval -1
		}
	}
	handle /company/people* {
		reverse_proxy 127.0.0.1:4181 {
			header_up X-Company-Desk {company_desk}
			header_up Authorization {http.request.header.Authorization}
			header_up X-Company-Gw-Token {http.request.header.X-Company-Gw-Token}
			flush_interval -1
		}
	}
	handle /company/mailbox* {
		reverse_proxy 127.0.0.1:4181 {
			header_up Authorization {http.request.header.Authorization}
			header_up X-Company-Gw-Token {http.request.header.X-Company-Gw-Token}
			flush_interval -1
		}
	}
	handle /company/knowledge* {
		uri strip_prefix /company/knowledge
		reverse_proxy 127.0.0.1:4182 {
			flush_interval -1
		}
	}
	handle /company/ops* {
		reverse_proxy 127.0.0.1:4181 {
			flush_interval -1
		}
	}
	# Extension packs (an industry pack, a site's own tool) add their routes as
	# handle blocks in D:/dsh/runtime/caddy/ext/*.caddy. Setup re-runs rewrite this file but not that folder,
	# so their routes survive; only admins can write there (D:/dsh/runtime).
	import D:/dsh/runtime/caddy/ext/*.caddy
	handle {
		header Cache-Control "no-store"
		root * D:/dsh/client-dist
		rewrite * /index.html
		file_server
	}
}
""" % (host, lp, entry_proxy(site), host, lp, lp)


def extract_zip(src: Path, dst: Path, names: list[str]) -> int:
    import zipfile

    dst.mkdir(parents=True, exist_ok=True)
    want = {n.replace("\\", "/") for n in names}
    n = 0
    with zipfile.ZipFile(src, "r") as zin:
        for item in zin.infolist():
            name = item.filename.replace("\\", "/")
            if name not in want:
                continue
            data = zin.read(item.filename)
            (dst / Path(name).name).write_bytes(data)
            n += 1
    if n != len(want):
        raise SystemExit("extract-zip-missing")
    return n


def emit_stamp(build_json: Path) -> str:
    data = json.loads(build_json.read_text(encoding="utf-8-sig"))
    mark = str(data.get("mark") or "")
    facts = data.get("facts") if isinstance(data.get("facts"), dict) else {}
    site = str(facts.get("site") or "lan")
    issued = str(facts.get("issued_to") or "lan")
    git = str(facts.get("git") or "nogit")
    utc = str(facts.get("utc") or "")
    keyed = "true" if data.get("keyed") else "false"
    if len(mark) != 32:
        raise SystemExit("build-mark-missing")
    return (
        "internal static class BuildStamp\n"
        "{\n"
        '    internal const string Mark = "DSHWM1:%s";\n' % mark
        + '    internal const string Site = "%s";\n' % site
        + '    internal const string IssuedTo = "%s";\n' % issued
        + '    internal const string Git = "%s";\n' % git
        + '    internal const string Utc = "%s";\n' % utc
        + "    internal const bool Keyed = %s;\n" % keyed
        + "}\n"
    )


def replace_zip_member(src: Path, dst: Path, name: str, data: bytes, extra=None) -> int:
    """Replace one member that must exist; `extra` ({name: bytes}) are replaced only where present."""
    import zipfile

    name = name.replace("\\", "/")
    extra = {k.replace("\\", "/"): v for k, v in (extra or {}).items()}
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    n = 0
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w") as zout:
        for item in zin.infolist():
            cur = item.filename.replace("\\", "/")
            if cur == name:
                zout.writestr(item, data)
                n += 1
            elif cur in extra:
                zout.writestr(item, extra[cur])
            else:
                zout.writestr(item, zin.read(item.filename))
    if n != 1:
        tmp.unlink(missing_ok=True)
        raise SystemExit("replace-zip-member-missing")
    swap_in(tmp, dst)
    return n


def swap_in(tmp: Path, dst: Path, tries: int = 240, wait: float = 5.0) -> None:
    """tmp.replace(dst), waiting while Windows refuses: a pack being downloaded right now (Caddy has
    it open) cannot be replaced. 2026-11-19: a publish died here while a desk was taking the update,
    and again after 80 s: a 400 MB pack on a slow line takes minutes. Now up to 20 minutes."""
    import time
    for i in range(tries):
        try:
            tmp.replace(dst)
            return
        except PermissionError:
            if i == tries - 1:
                raise
            if i == 0 or i % 12 == 0:
                sys.stderr.write("SWAP_WAIT %s is being downloaded; waiting (%ds)\n" % (dst.name, int(i * wait)))
                sys.stderr.flush()
            time.sleep(wait)


LIVE_LAST = ("version.json", "version.sig")


def go_live(stage: Path, live: Path) -> int:
    """company-publish-staged-v1: move a publish's finished files from `stage` into the download folder.
    Everything except version.json/version.sig goes first (new delta packs, Setup, the packs: each waits
    while a desk is still downloading the old one), then version.json and version.sig together, so the
    packs and version.json desks see disagree for moments, not for the whole publish. Delta packs no
    longer listed in the new version.json are removed afterwards."""
    files = sorted(p for p in stage.rglob("*") if p.is_file())
    first = [p for p in files if p.relative_to(stage).as_posix() not in LIVE_LAST]
    last = [stage / n for n in LIVE_LAST if (stage / n).is_file()]
    n = 0
    for p in first + last:
        dst = live / p.relative_to(stage)
        dst.parent.mkdir(parents=True, exist_ok=True)
        swap_in(p, dst)
        n += 1
        sys.stdout.write("LIVE %s\n" % p.relative_to(stage).as_posix())
    ver = live / "version.json"
    deltas = live / "delta"
    if ver.is_file() and deltas.is_dir():
        doc = json.loads(ver.read_text(encoding="utf-8-sig"))
        keep = set()
        for row in doc.values():
            if isinstance(row, dict):
                for d in (row.get("deltas") or {}).values():
                    if isinstance(d, dict) and isinstance(d.get("file"), str):
                        keep.add(d["file"].replace("\\", "/").split("/")[-1])
        for f in deltas.glob("*.zip"):
            if f.name not in keep:
                try:
                    f.unlink()
                    sys.stdout.write("LIVE_PRUNED delta/%s\n" % f.name)
                except OSError:
                    pass  # still being downloaded; the next publish removes it
    return n


def put_zip_dir(src: Path, folder: Path, prefix: str) -> int:
    """Add or replace every file of `folder` under `prefix` (e.g. CompanyDesk/vendor/); the rest is copied as is."""
    import zipfile

    prefix = prefix.replace("\\", "/")
    if prefix and not prefix.endswith("/"):
        prefix += "/"
    files = {prefix + f.name: f.read_bytes() for f in sorted(folder.iterdir()) if f.is_file()}
    if not files:
        raise SystemExit("put-zip-empty")
    tmp = src.with_suffix(src.suffix + ".tmp")
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename.replace("\\", "/") in files:
                continue
            zout.writestr(item, zin.read(item.filename))
        for name, data in files.items():
            zout.writestr(name, data)
    swap_in(tmp, src)
    return len(files)


SKILL_NAME_OK = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def put_site_skills(src: Path, skills: Path) -> list:
    """company-site-skills-in-pack-v1 (2026-11-22): this site's skills (the share's _skills) go into the pack too.
    A desk builds its skill list from the share at boot, so one that could not read the share (田总's Mac kept being
    asked about network volumes) had only the pack's own skills: no 邮箱, ERP, 生产 or 聊天 skill. Now the pack carries
    them; the share still lays over them at boot, so a skill changed on the share works on the next start where the
    share can be read, and elsewhere after the next publish. Each skill folder (one with a SKILL.md) replaces the
    pack's folder of the same name whole, as sync-skills.js does. The repository stays without them: they are this
    site's. Run after overlay-zip (which drops skills the repository does not have) and before reseal-zip."""
    import zipfile

    if not skills.is_dir():
        return []
    found = {}
    for d in sorted(skills.iterdir()):
        if not d.is_dir() or not SKILL_NAME_OK.match(d.name) or not (d / "SKILL.md").is_file():
            continue
        rows = {}
        for f in sorted(d.rglob("*")):
            rel = f.relative_to(d).as_posix()
            if not f.is_file() or f.is_symlink() or any(x.startswith(".") or x == "__MACOSX" for x in rel.split("/")):
                continue
            rows["CompanyDesk/skills/%s/%s" % (d.name, rel)] = f.read_bytes()
        found[d.name] = rows
    if not found:
        return []
    owned = tuple("CompanyDesk/skills/%s/" % n for n in found)
    tmp = src.with_suffix(src.suffix + ".tmp")
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            name = item.filename.replace("\\", "/")
            if name.startswith(owned):
                continue
            zout.writestr(item, zin.read(item.filename))
        for rows in found.values():
            for name, data in rows.items():
                zi = zipfile.ZipInfo(name, date_time=(2026, 10, 11, 0, 0, 0))
                zi.compress_type = zipfile.ZIP_DEFLATED
                zi.create_system = 3  # Unix, so a Mac keeps the mode (see overlay_zip)
                zi.external_attr = (0o100000 | 0o644) << 16
                zout.writestr(zi, data)
    swap_in(tmp, src)
    return sorted(found)


def put_zip_archive(src: Path, archive: Path, prefix: str, keep: list) -> int:
    """Put the files of a vendor's own release archive (.zip, .tar.gz, or a folder) under `prefix` in a pack,
    as the vendor shipped them: the archive's top folder is dropped, and Unix mode bits are kept
    (a Mac binary unpacked on this Windows server would lose them). `keep` lists what to take:
    a path (`cua-driver.exe`) or a folder (`CuaDriver.app/`) relative to that top folder. What
    the pack had under `prefix` before is dropped, so an update leaves no stale files."""
    import stat
    import tarfile
    import zipfile

    prefix = prefix.replace("\\", "/")
    if not prefix.endswith("/"):
        prefix += "/"

    def wanted(rel):
        return any(rel == k or (k.endswith("/") and rel.startswith(k)) for k in keep)

    files = []  # (relative name, bytes, mode)
    name = archive.name.lower()
    if archive.is_dir():
        # A folder already laid out as the pack wants it (fetch-opencli.ps1 builds one): no top
        # folder to drop. Built on Windows, so there are no mode bits to keep: plain files.
        for f in sorted(archive.rglob("*")):
            if f.is_file():
                rel = f.relative_to(archive).as_posix()
                if wanted(rel):
                    files.append((rel, f.read_bytes(), 0o644))
    elif name.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            for i in z.infolist():
                n = i.filename.replace("\\", "/")
                if n.endswith("/"):
                    continue
                rel = n.split("/", 1)[1] if "/" in n else n
                if wanted(rel):
                    mode = (i.external_attr >> 16) & 0o777 or (0o755 if rel.endswith(".exe") else 0o644)
                    files.append((rel, z.read(i), mode))
    elif name.endswith((".tar.gz", ".tgz")):
        with tarfile.open(archive, "r:gz") as t:
            for m in t.getmembers():
                if m.issym() or m.islnk():
                    raise SystemExit("put-zip-archive-link-not-supported:" + m.name)
                if not m.isfile():
                    continue
                rel = m.name.split("/", 1)[1] if "/" in m.name else m.name
                if wanted(rel):
                    files.append((rel, t.extractfile(m).read(), m.mode & 0o777))
    else:
        raise SystemExit("put-zip-archive-unknown-kind:" + archive.name)
    missing = [k for k in keep if not any(f[0] == k or (k.endswith("/") and f[0].startswith(k)) for f in files)]
    if missing:
        raise SystemExit("put-zip-archive-missing:" + ",".join(missing))
    tmp = src.with_suffix(src.suffix + ".tmp")
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename.replace("\\", "/").startswith(prefix):
                continue
            zout.writestr(item, zin.read(item.filename))
        for rel, data, mode in sorted(files):
            zi = zipfile.ZipInfo(prefix + rel, date_time=(2026, 10, 11, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 3  # Unix, so unzip on a Mac applies the mode bits
            zi.external_attr = (stat.S_IFREG | mode) << 16
            zout.writestr(zi, data)
    swap_in(tmp, src)
    return len(files)


MAC_APP_README = """把 TDHarness 拖到旁边的「应用程序」里，就装好了。
也可以直接双击 TDHarness：它会自己装进「应用程序」，再从那里打开。

第一次打开：双击 TDHarness。系统说「无法验证开发者」时，
打开「系统设置 → 隐私与安全性」，在下面找到 TDHarness，点「仍要打开」，以后就不用了。
（老一点的 macOS：在 TDHarness 图标上点右键，选「打开」。）

装好以后客户端会自己更新，不用再来下载。
"""


def mac_app_zip(src: Path, app_dir: Path, out: Path, name: str = "TDHarness") -> int:
    """The Mac download a person drags to install (company-mac-app-v1): a folder holding
    <name>.app, a link to /Applications and a short note. The app is the desk shell in app_dir
    (desk/mac-app: the WKWebView launcher, ad-hoc signed on its own, Info.plist, icon) around this
    publish's pack (src, CompanyDesk-mac.zip) as Contents/Resources, modes and links as shipped.
    Updates then land in Resources the way they do for a desk installed by hand."""
    import stat
    import zipfile

    top = name + "/"
    contents = top + name + ".app/Contents/"
    tmp = out.with_suffix(out.suffix + ".tmp")
    n = 0

    def put(zout, arcname, data, mode, link=False):
        zi = zipfile.ZipInfo(arcname, date_time=(2026, 10, 11, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_STORED if link else zipfile.ZIP_DEFLATED
        zi.create_system = 3
        zi.external_attr = ((stat.S_IFLNK if link else stat.S_IFREG) | mode) << 16
        zout.writestr(zi, data)

    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        put(zout, contents + "Info.plist", (app_dir / "Info.plist").read_bytes(), 0o644)
        put(zout, contents + "MacOS/" + name, (app_dir / "TDHarness").read_bytes(), 0o755)
        put(zout, contents + "Resources/AppIcon.icns", (app_dir / "AppIcon.icns").read_bytes(), 0o644)
        put(zout, top + "应用程序", b"/Applications", 0o755, link=True)
        put(zout, top + "安装说明.txt", MAC_APP_README.encode("utf-8"), 0o644)
        for item in zin.infolist():
            rel = item.filename.replace("\\", "/")
            if not rel.startswith("CompanyDesk/") or rel == "CompanyDesk/" or rel.endswith("/"):
                continue
            zi = zipfile.ZipInfo(contents + "Resources/" + rel[len("CompanyDesk/"):], date_time=item.date_time)
            zi.compress_type = item.compress_type
            zi.create_system = item.create_system
            zi.external_attr = item.external_attr
            zout.writestr(zi, zin.read(item.filename))
            n += 1
    swap_in(tmp, out)
    return n


def mac_zip_signed(src: Path) -> bool:
    """company-mac-zip-signed-v1: a TDHarness-mac.zip made on a Mac (build-mac-dmg.sh, third argument) carries the app's
    whole signature (Contents/_CodeSignature/CodeResources); the one mac_app_zip writes here cannot. A publish keeps the
    signed one: a quarantined copy of the unsigned one is 「已损坏，无法打开」 on macOS, with no way past it."""
    import zipfile

    try:
        with zipfile.ZipFile(src) as z:
            return any(n.replace("\\", "/").endswith(".app/Contents/_CodeSignature/CodeResources") for n in z.namelist())
    except (OSError, zipfile.BadZipFile):
        return False


MAC_TREE_RUN = (
    b"# Tree check is log-only. Do not pop on a dirty local tree (hot plant).\n"
    b"# Update already ran before the desk started.\n"
    b'if [ -f "$ROOT/tree-check.js" ] && [ -f "$ROOT/BUILD.json" ]; then\n'
    b'  TREE_OUT="$("$NODEBIN" "$ROOT/tree-check.js" --root "$ROOT" || true)"\n'
    b"  printf '%s\\n' \"$TREE_OUT\"\n"
    b"fi\n"
)
MAC_TREE_SKIP = (
    b"# Tree check hashes ~30k files. Do not run it on open.\n"
    b'echo "tree-check skip-on-open"\n'
)
WIN_TREE_RUN = (
    b"$treeJs = Join-Path $Root 'tree-check.js'\r\n"
    b"if ((Test-Path -LiteralPath $treeJs) -and (Test-Path -LiteralPath (Join-Path $Root 'BUILD.json'))) {\r\n"
    b"  $treeOut = & $Node $treeJs --root $Root 2>&1 | Out-String\r\n"
    b"  Write-Output $treeOut\r\n"
    b"}\r\n"
)
WIN_TREE_SKIP = (
    b"Write-Output 'tree-check skip-on-open'\r\n"
)


OFFICE_HOST = ".".join(["192", "168", "1", "15"]).encode("ascii")
SEED_PEOPLE = (
    "\t\tconst PEOPLE = [\n"
    "\t\t  {\n"
    '\t\t    "login": "tdh",\n'
    '\t\t    "role": "admin",\n'
    '\t\t    "dept": "company",\n'
    '\t\t    "status": "active",\n'
    '\t\t    "workspace": "D:/dsh/company",\n'
    '\t\t    "org": "D:/dsh/company",\n'
    '\t\t    "personal": "D:/dsh/company/_office",\n'
    '\t\t    "pid": "p-tdh-seed"\n'
    "\t\t  }\n"
    "\t\t];\n"
)


def patch_company_shell(name: str, data: bytes, host: str) -> tuple[bytes, int]:
    path = name.replace("\\", "/")
    if "company-shell/" not in path:
        return data, 0
    n = 0
    host_b = host.encode("ascii")
    if OFFICE_HOST in data:
        data = data.replace(OFFICE_HOST, host_b)
        n += 1
    if path.endswith("client.js"):
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            return data, n
        begin = text.find("// @@PEOPLE_ROSTER_BEGIN")
        end = text.find("// @@PEOPLE_ROSTER_END")
        if begin >= 0 and end > begin:
            head = text[: begin + len("// @@PEOPLE_ROSTER_BEGIN")]
            tail = text[end:]
            text = head + "\n" + SEED_PEOPLE + "\t\t" + tail
            n += 1
        if 'label: "订阅"' in text:
            text = text.replace('label: "订阅"', 'label: "模型"', 1)
            n += 1
        if 'keep["订阅"] = 1;' in text and 'keep["模型"] = 1;' not in text:
            text = text.replace('keep["订阅"] = 1;', 'keep["模型"] = 1;\n\t\t\t\t\t\tkeep["订阅"] = 1;')
            n += 1
        if "React.createElement(\"h2\", null, \"订阅\")" in text:
            text = text.replace(
                "React.createElement(\"h2\", null, \"订阅\")",
                "React.createElement(\"h2\", null, \"模型\")",
                1,
            )
            n += 1
        data = text.encode("utf-8")
    return data, n


MAC_LOGIN_NAME = (
    b'  if (hit.login) write(path.join(rc8, "login.name"), String(hit.login).trim() + "\\n");\n'
)
MAC_LOGIN_SITE = (
    b'  if (hit.login) write(path.join(rc8, "login.name"), String(hit.login).trim() + "\\n");\n'
    b'  try {\n'
    b'    const site = String(urlRaw || "").replace(/\\/company\\/login\\/?$/i, "");\n'
    b'    if (site) write(path.join(rc8, "site.login"), site + "\\n");\n'
    b'  } catch (e) {}\n'
)


def patch_mac_login(name: str, data: bytes) -> tuple[bytes, int]:
    base = name.rsplit("/", 1)[-1]
    if base != "mac-company-login.js":
        return data, 0
    if b"site.login" in data:
        return data, 0
    if MAC_LOGIN_NAME in data:
        return data.replace(MAC_LOGIN_NAME, MAC_LOGIN_SITE, 1), 1
    crlf = MAC_LOGIN_NAME.replace(b"\n", b"\r\n")
    if crlf in data:
        return data.replace(crlf, MAC_LOGIN_SITE.replace(b"\n", b"\r\n"), 1), 1
    return data, 0


def skip_open_tree_check(name: str, data: bytes) -> tuple[bytes, int]:
    base = name.rsplit("/", 1)[-1]
    if base == "start.command":
        if MAC_TREE_RUN in data:
            return data.replace(MAC_TREE_RUN, MAC_TREE_SKIP), 1
        if b"tree-check skip-on-open" in data:
            return data, 0
        if b'tree-check.js" --root' in data:
            raise SystemExit("mac-start-tree-check-unpatched")
    if base == "start.ps1":
        if WIN_TREE_RUN in data:
            return data.replace(WIN_TREE_RUN, WIN_TREE_SKIP), 1
        if b"tree-check skip-on-open" in data:
            return data, 0
    return data, 0


def rewrite_zip(src: Path, dst: Path, host: str) -> int:
    import zipfile

    mark = b"{{TDH_HOST}}"
    host_b = host.encode("ascii")
    n = 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w") as zout:
        for item in zin.infolist():
            name = item.filename.replace("\\", "/")
            base = name.rsplit("/", 1)[-1]
            if base == "employee.auth":
                n += 1
                continue
            if name.endswith(".exe.new"):
                n += 1
                continue
            data = zin.read(item.filename)
            shell = "company-shell/" in name
            if "node_modules" not in name or shell:
                data, k = site_rewrite(name, data, host)
                n += k
            zout.writestr(item, data)
    swap_in(tmp, dst)
    return n


def site_rewrite(name: str, data: bytes, host: str) -> tuple[bytes, int]:
    """The per-site rewrites of one pack member: address, tree check, seed people, Mac login."""
    n = 0
    mark = b"{{TDH_HOST}}"
    if mark in data:
        data = data.replace(mark, host.encode("ascii"))
        n += 1
    for fn in (skip_open_tree_check, lambda nm, d: patch_company_shell(nm, d, host), patch_mac_login):
        data, k = fn(name, data)
        n += k
    return data, n


# Where a pack keeps each plugin: the plugin tree and the web profile's copy.
PLUGIN_HOMES = ("CompanyDesk/plugins/", "CompanyDesk/home/profiles/web/node_modules/")


def pack_platform(names) -> str:
    if "CompanyDesk/start.ps1" in names:
        return "win"
    if "CompanyDesk/start.command" in names:
        return "mac"
    raise SystemExit("overlay-unknown-pack")


def pack_sources(pack: Path, plat: str) -> dict:
    """desk/pack: {member name: file}. common/ first, then the platform's own files."""
    out = {}
    for sub in ("common", plat):
        root = pack / sub
        if not root.is_dir():
            continue
        for f in sorted(root.rglob("*")):
            if f.is_file() and not f.name.startswith("._") and f.name != ".DS_Store":
                out["CompanyDesk/" + f.relative_to(root).as_posix()] = f
    # company-mac-shell-refresh-v1: the Mac app's own shell rides in the pack, so a Mac installed once follows it
    # (mac-shell-refresh.sh, from start.command); the download's app is made from the same two files (mac_app_zip).
    shell = pack.parent / "mac-app"
    if plat == "mac" and (shell / "TDHarness").is_file() and (shell / "Info.plist").is_file():
        out["CompanyDesk/mac-shell.bin"] = shell / "TDHarness"
        out["CompanyDesk/mac-shell.plist"] = shell / "Info.plist"
    return out


# company-entry-only-v2 (the user, 2026-12-05: the old remote network is retired for good): packs are patched in place
# from publish to publish, so the join key, the address note, the two installers and the join script an earlier
# publish put into a pack would stay in it for ever. Each overlay drops them.
RETIRED_PACK_FILES = {
    "CompanyDesk/vendor/employee.auth",
    "CompanyDesk/vendor/company-tailnet.txt",
    "CompanyDesk/vendor/tailscale-setup.msi",
    "CompanyDesk/vendor/Tailscale.pkg",
    "CompanyDesk/mac-join-off-lan.sh",
}


def overlay_zip(src: Path, plugins: Path, host: str) -> int:
    """Put this repository's desk source into a pack: every plugin in `plugins` (desk/plugins)
    replaces the pack's copy in both places a pack keeps it, and every file in the sibling
    desk/pack (common/ plus win/ or mac/) replaces or adds that file. The skills folder is
    owned whole: template skills the source no longer has are dropped. New files get the same
    site rewrites as rewrite_zip. The repository is what sites run; the LFS template supplies
    the kernel, runtimes and bundled tools."""
    import zipfile

    names = sorted(d.name for d in plugins.iterdir() if (d / "package.json").is_file())
    if not names:
        raise SystemExit("overlay-no-plugins:" + str(plugins))
    pack = plugins.parent / "pack"
    tmp = src.with_suffix(src.suffix + ".tmp")
    n = 0

    was = {}  # template entries the source replaces: keep their mode bits (start.command runs)

    def put(zout, name, data):
        data, _ = site_rewrite(name, data, host)
        zi = zipfile.ZipInfo(name, date_time=(2026, 10, 11, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_DEFLATED
        old = was.get(name)
        if old is not None and old.create_system == 3 and (old.external_attr >> 16) & 0o170000:
            zi.external_attr, zi.create_system = old.external_attr, old.create_system
        else:
            # A regular Unix file (0o100000 = S_IFREG), made by Unix (3): without create_system=3 a zip
            # written on the Windows server says "MS-DOS" and unzip/ditto on a Mac drop the mode, so a new
            # script (2026-11-19) arrived without its execute bit. An entry an earlier
            # publish wrote that way is repaired here too, keeping its permission bits.
            mode = ((old.external_attr >> 16) & 0o777) if old is not None else 0
            if not mode:
                mode = 0o755 if name.endswith((".sh", ".command")) or name.startswith("CompanyDesk/bin/") else 0o644
            zi.create_system = 3
            zi.external_attr = (0o100000 | mode) << 16
        zout.writestr(zi, data)

    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w") as zout:
        members = [i.filename.replace("\\", "/") for i in zin.infolist()]
        files = pack_sources(pack, pack_platform(set(members))) if pack.is_dir() else {}
        owned_skills = any(k.startswith("CompanyDesk/skills/") for k in files)
        # Folder entries stay where the source still has files under them.
        keep_dirs = set()
        for k in list(files) + [h + nm + "/" + f.relative_to(plugins / nm).as_posix()
                                for h in PLUGIN_HOMES for nm in names for f in (plugins / nm).rglob("*") if f.is_file()]:
            parts = k.split("/")[:-1]
            keep_dirs.update("/".join(parts[:i]) + "/" for i in range(1, len(parts) + 1))
        present = set()
        for item in zin.infolist():
            name = item.filename.replace("\\", "/")
            if name.endswith("/") and name in keep_dirs:
                zout.writestr(item, b"")
                continue
            hit = next(((h, nm) for h in PLUGIN_HOMES for nm in names if name.startswith(h + nm + "/")), None)
            if hit:
                present.add(hit)
                was[name] = item
                continue
            if name in files or (owned_skills and name.startswith("CompanyDesk/skills/")):
                was[name] = item
                continue
            if name in RETIRED_PACK_FILES:      # company-entry-only-v2: what earlier publishes put in, taken out
                n += 1
                continue
            zout.writestr(item, zin.read(item.filename))
        for home, nm in sorted(present):
            root = plugins / nm
            for f in sorted(root.rglob("*")):
                if not f.is_file() or f.name.startswith("._") or f.name == ".DS_Store":
                    continue
                put(zout, home + nm + "/" + f.relative_to(root).as_posix(), f.read_bytes())
                n += 1
        for name, f in sorted(files.items()):
            put(zout, name, f.read_bytes())
            n += 1
        missing = [nm for nm in names if not any((h, nm) in present for h in PLUGIN_HOMES)]
        if missing:
            raise SystemExit("overlay-plugin-not-in-pack:" + ",".join(missing))
    swap_in(tmp, src)
    return n


def retarget_zip(src: Path, dst: Path, old: str, new: str) -> int:
    import re
    import zipfile

    pat = re.compile(re.escape(old.encode("ascii")) + rb"(?![0-9A-Za-z-])")
    new_b = new.encode("ascii")
    n = 0
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    with zipfile.ZipFile(src, "r") as zin, zipfile.ZipFile(tmp, "w") as zout:
        for item in zin.infolist():
            name = item.filename.replace("\\", "/")
            # 残留的 TDHarness.exe.new 会被客户端自更新换成正式 exe；它是旧编译，地址是占位符，一启动就崩。
            if name.endswith(".exe.new"):
                n += 1
                continue
            data = zin.read(item.filename)
            if ("node_modules" not in name or "company-shell/" in name) and not name.endswith(".exe"):
                data, k = pat.subn(new_b, data)
                n += k
            zout.writestr(item, data)
    swap_in(tmp, dst)
    return n


def reseal_zip(src: Path) -> int:
    """包内文件改过之后重算 BUILD.json 的 files 清单和封条（与 build-stamp.py seal 同算法）。
    客户现场没有公司 watermark.key（也不该有），封条改为站点级 sha256，并注明 seal_kind。"""
    import hashlib
    import zipfile

    skip_base = {"BUILD.json", ".DS_Store"}
    with zipfile.ZipFile(src, "r") as zin:
        infos = zin.infolist()
        names = [i.filename.replace("\\", "/") for i in infos]
        key = "CompanyDesk/BUILD.json" if "CompanyDesk/BUILD.json" in names else "BUILD.json"
        body = json.loads(zin.read(key).decode("utf-8-sig"))
        root = key[: -len("BUILD.json")]
        files = {}
        for info in infos:
            name = info.filename.replace("\\", "/")
            if name.endswith("/") or not name.startswith(root):
                continue
            rel = name[len(root):]
            parts = rel.split("/")
            if rel in skip_base or any(x == "__MACOSX" or x.startswith("._") or x == ".DS_Store" for x in parts):
                continue
            data = zin.read(info.filename)
            if ((info.external_attr >> 16) & 0o170000) == 0o120000:
                files[rel] = hashlib.sha256(b"symlink:" + data).hexdigest()
            else:
                files[rel] = hashlib.sha256(data).hexdigest()
    body.pop("seal", None)
    body["files"] = files
    body["seal_kind"] = "site-sha256"
    canon = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    body["seal"] = hashlib.sha256(canon).hexdigest()
    replace_zip_member(src, src, key, (json.dumps(body, indent=2) + "\n").encode("utf-8"))
    return len(files)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", required=True)
    ap.add_argument(
        "cmd",
        choices=("emit-cs", "emit-caddy", "emit-stamp", "print", "print-mark", "rewrite-zip", "overlay-zip", "retarget-zip", "reseal-zip", "extract-zip", "replace-zip", "put-zip", "put-zip-archive", "put-site-skills", "mac-app-zip", "mac-zip-signed", "go-live"),
    )
    ap.add_argument("--out")
    ap.add_argument("--src")
    ap.add_argument("--names")
    ap.add_argument("--name")
    ap.add_argument("--file")
    ap.add_argument("--old")
    ap.add_argument("--plugins")
    ap.add_argument("--archive")
    ap.add_argument("--keep", help="put-zip-archive: comma-separated paths or folders/ inside the archive")
    ap.add_argument("--if-present", action="append", default=[], metavar="NAME=FILE",
                    help="replace-zip: also replace NAME with FILE when the pack has it")
    args = ap.parse_args()
    site = load_site(Path(args.site))
    if args.cmd == "print":
        for k in ("host", "share", "login_port", "gateway_port", "company_path"):
            sys.stdout.write("%s=%s\n" % (k, site[k]))
        return
    if args.cmd == "print-mark":
        if not args.src:
            raise SystemExit("print-mark needs --src")
        sys.stdout.write(zip_mark(Path(args.src)) + "\n")
        return
    if args.cmd == "rewrite-zip":
        if not args.src or not args.out:
            raise SystemExit("rewrite-zip needs --src and --out")
        n = rewrite_zip(Path(args.src), Path(args.out), site["host"])
        sys.stdout.write("REWRITE_HITS=%s\n" % n)
        return
    if args.cmd == "overlay-zip":
        if not args.src or not args.plugins:
            raise SystemExit("overlay-zip needs --src and --plugins")
        n = overlay_zip(Path(args.src), Path(args.plugins), site["host"])
        sys.stdout.write("OVERLAY_FILES=%s\n" % n)
        return
    if args.cmd == "retarget-zip":
        if not args.src or not args.out or not args.old:
            raise SystemExit("retarget-zip needs --src --out --old")
        n = retarget_zip(Path(args.src), Path(args.out), args.old, site["host"])
        sys.stdout.write("RETARGET_HITS=%s\n" % n)
        return
    if args.cmd == "reseal-zip":
        if not args.src:
            raise SystemExit("reseal-zip needs --src")
        sys.stdout.write("RESEALED_FILES=%s\n" % reseal_zip(Path(args.src)))
        return
    if args.cmd == "extract-zip":
        if not args.src or not args.out or not args.names:
            raise SystemExit("extract-zip needs --src --out --names")
        names = [x.strip() for x in args.names.split(",") if x.strip()]
        n = extract_zip(Path(args.src), Path(args.out), names)
        sys.stdout.write("EXTRACT=%s\n" % n)
        return
    if args.cmd == "put-zip":
        if not args.src or not args.file or not args.name:
            raise SystemExit("put-zip needs --src --file <folder> --name <prefix in the zip>")
        n = put_zip_dir(Path(args.src), Path(args.file), args.name)
        sys.stdout.write("PUT=%s\n" % n)
        return
    if args.cmd == "put-site-skills":
        if not args.src or not args.file:
            raise SystemExit("put-site-skills needs --src <pack zip> --file <the share's _skills>")
        got = put_site_skills(Path(args.src), Path(args.file))
        sys.stdout.write("SITE_SKILLS=%s %s\n" % (len(got), ",".join(got)))
        return
    if args.cmd == "go-live":
        if not args.src or not args.out:
            raise SystemExit("go-live needs --src <stage folder> --out <download folder>")
        n = go_live(Path(args.src), Path(args.out))
        sys.stdout.write("GO_LIVE_FILES=%s\n" % n)
        return
    if args.cmd == "mac-app-zip":
        if not args.src or not args.out or not args.file:
            raise SystemExit("mac-app-zip needs --src <CompanyDesk-mac.zip> --file <desk/mac-app> --out <TDHarness-mac.zip>")
        n = mac_app_zip(Path(args.src), Path(args.file), Path(args.out), args.name or "TDHarness")
        sys.stdout.write("MAC_APP_FILES=%s\n" % n)
        return
    if args.cmd == "mac-zip-signed":
        if not args.src:
            raise SystemExit("mac-zip-signed needs --src <TDHarness-mac.zip>")
        sys.stdout.write("MAC_ZIP_SIGNED=%d\n" % (1 if mac_zip_signed(Path(args.src)) else 0))
        return
    if args.cmd == "put-zip-archive":
        if not args.src or not args.archive or not args.name or not args.keep:
            raise SystemExit("put-zip-archive needs --src --archive --name <prefix in the zip> --keep a,b/")
        keep = [x.strip() for x in args.keep.split(",") if x.strip()]
        n = put_zip_archive(Path(args.src), Path(args.archive), args.name, keep)
        sys.stdout.write("PUT_ARCHIVE=%s\n" % n)
        return
    if args.cmd == "replace-zip":
        if not args.src or not args.out or not args.name or not args.file:
            raise SystemExit("replace-zip needs --src --out --name --file")
        extra = {}
        for pair in args.if_present:
            k, _, v = pair.partition("=")
            extra[k] = Path(v).read_bytes()
        n = replace_zip_member(Path(args.src), Path(args.out), args.name, Path(args.file).read_bytes(), extra)
        sys.stdout.write("REPLACE=%s\n" % n)
        return
    if args.cmd == "emit-cs":
        text = emit_cs(site)
    elif args.cmd == "emit-caddy":
        text = emit_caddy(site)
    elif args.cmd == "emit-stamp":
        if not args.src:
            raise SystemExit("emit-stamp needs --src")
        text = emit_stamp(Path(args.src))
    else:
        raise SystemExit("bad-cmd")
    if not args.out:
        raise SystemExit("need --out")
    Path(args.out).write_text(text, encoding="utf-8")
    sys.stdout.write("WROTE=" + args.out + "\n")


if __name__ == "__main__":
    main()
