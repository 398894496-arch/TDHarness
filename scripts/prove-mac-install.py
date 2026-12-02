#!/usr/bin/env python3
"""Mac 安装三件事的证明（CI，Linux 也能跑；真开 app 的那部分是 Mac 上的 scripts/prove-mac-self-install.sh）。

  python3 scripts/prove-mac-install.py        打印 MAC_INSTALL_PROVE_OK=1

1. company-mac-self-install-v1：外壳（desk/mac-app/src/CompanyDesk.release.swift）从 dmg、「下载」或隔离副本
   （AppTranslocation）打开时自己装进「应用程序」：只在员工版里（运营版不变）；装好去掉那一份的隔离标记、交给装好的那份、
   推出 dmg；交接的这个进程退出时不碰登录状态；同一家装过的留着，没跑起来过的换掉进废纸篓，别家的不动。随包发的外壳
   二进制（desk/mac-app/TDHarness）就是这份源码编的（里面有新代码的字样）。旧外壳的兜底（start.command 的提示）还在。
2. company-mac-dmg-layout-v1：dmg 窗口的背景和布局（desk/mac-app/dmg）在仓库里，build-mac-dmg.sh 放进去；布局里是
   TDHarness.app 和 Applications 两个图标、背景按卷名 TDHarness 找；背景有 1 倍和 2 倍两张。
3. company-mac-zip-signed-v1：site-cs.py mac-zip-signed 认得出 Mac 上签好的 zip（带 _CodeSignature/CodeResources），
   服务器自己拼的认不出；发版（publish-site-update.ps1）遇到线上是签好的就保留，不再用拼的覆盖。
"""
import importlib.util
import io
import re
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "desk" / "mac-app"


def check(ok: bool, what: str) -> None:
    if not ok:
        raise SystemExit("MAC_INSTALL_PROVE_FAIL " + what)
    print("ok  " + what)


def branches(src: str):
    """Each line with whether it is compiled into the operator build only, the employee build only, or both."""
    stack = []
    for n, line in enumerate(src.split("\n"), 1):
        t = line.strip()
        if t.startswith("#if"):
            stack.append("op" if t.startswith("#if TDH_OPERATOR") else "other")
            continue
        if t.startswith("#else"):
            stack[-1] = {"op": "emp", "other": "other"}.get(stack[-1], "other")
            continue
        if t.startswith("#endif"):
            stack.pop()
            continue
        yield n, line, ("op" if "op" in stack else "emp" if "emp" in stack else "both")


def main() -> None:
    src = (APP / "src" / "CompanyDesk.release.swift").read_text(encoding="utf-8")
    calls = [(n, where) for n, line, where in branches(src) if re.search(r"\bif selfInstall\(\) \{ return \}", line)]
    check(calls == [(calls[0][0], "emp")] if calls else False, "the shell installs itself in the employee build only (the operator app unchanged)")
    for piece in ['here.path.contains("/AppTranslocation/")', "imageMount(from.path)", 'appendingPathComponent("Downloads")',
                  '"SecTranslocateCreateOriginalPathForURL"', 'run("/usr/bin/ditto", [here.path, tmp.path])',
                  'run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", tmp.path])', "renamex_np(tmp.path, p.target.path, UInt32(RENAME_SWAP))",
                  "fm.trashItem(at: named ? old : tmp", '/usr/bin/hdiutil detach "$vol" -quiet', "company(target) == ours",
                  "quarantined(target.path) || !runnable(target)", '/usr/bin/open -n "$app"']:
        check(piece in src, "self-install: " + piece)
    check(re.search(r"func applicationWillTerminate\(_ notification: Notification\) \{\n#if TDH_OPERATOR\n    guard deskStarted else \{ return \}\n#endif\n    if handingOver \{ return \}", src) is not None,
          "the process that hands over quits without touching the sign-in state or the desk")
    binary = (APP / "TDHarness").read_bytes()
    check(binary[:4] == b"\xca\xfe\xba\xbe" and b"SecTranslocateCreateOriginalPathForURL" in binary and "正在把 TDHarness 装进".encode() in binary,
          "desk/mac-app/TDHarness (what packs and the dmg carry) is built from this source")
    start = (ROOT / "desk" / "pack" / "mac" / "start.command").read_text(encoding="utf-8")
    check("*/AppTranslocation/*)" in start and "BLOCKED=app-translocation" in start, "an older shell still gets start.command's message")

    dmg = (ROOT / "scripts" / "build-mac-dmg.sh").read_text(encoding="utf-8")
    for piece in ['cp "$LAYOUT/DS_Store" "$SRC/.DS_Store"', 'cp "$LAYOUT/background.tiff" "$SRC/.background.tiff"', 'rm -f "$SRC/安装说明.txt"',
                  'hdiutil create -volname "TDHarness"', 'codesign --force --deep --sign - "$SRC/TDHarness.app"',
                  'ditto -c -k --keepParent TDHarness "$OUTZIP"', 'codesign --verify --deep --strict "$WORK/zipcheck/TDHarness/TDHarness.app"']:
        check(piece in dmg, "build-mac-dmg.sh: " + piece)
    ds = (APP / "dmg" / "DS_Store").read_bytes()
    check(ds[4:8] == b"Bud1" and "TDHarness.app".encode("utf-16-be") in ds and "Applications".encode("utf-16-be") in ds
          and b"Iloc" in ds and b"icvp" in ds and b"TDHarness" in ds, "the window's layout: both icons placed, the background found on the TDHarness volume")
    tif = (APP / "dmg" / "background.tiff").read_bytes()
    check(tif[:4] in (b"II*\x00", b"MM\x00*"), "the background is a TIFF")
    # Two images in it (1x and 2x): count the image directories.
    little = tif[:2] == b"II"
    u16 = lambda o: struct.unpack_from("<H" if little else ">H", tif, o)[0]
    u32 = lambda o: struct.unpack_from("<I" if little else ">I", tif, o)[0]
    off, images = u32(4), 0
    while off and images < 8:
        images += 1
        off = u32(off + 2 + 12 * u16(off))
    check(images == 2, "the background has a 1x and a 2x image")

    spec = importlib.util.spec_from_file_location("site_cs", ROOT / "server" / "site-cs.py")
    cs = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cs)
    with tempfile.TemporaryDirectory() as t:
        tp = Path(t)
        with zipfile.ZipFile(tp / "pack.zip", "w") as z:
            z.writestr("CompanyDesk/start.command", "#!/bin/bash\n")
        cs.mac_app_zip(tp / "pack.zip", APP, tp / "server.zip")
        with zipfile.ZipFile(tp / "mac.zip", "w") as z:
            z.writestr("TDHarness/TDHarness.app/Contents/MacOS/TDHarness", b"x")
            z.writestr("TDHarness/TDHarness.app/Contents/_CodeSignature/CodeResources", b"<plist/>")
        (tp / "junk.zip").write_bytes(b"not a zip")
        check(cs.mac_zip_signed(tp / "mac.zip") and not cs.mac_zip_signed(tp / "server.zip") and not cs.mac_zip_signed(tp / "junk.zip"),
              "mac-zip-signed: the Mac-signed zip yes; the server's own zip and a broken file no")
    pub = (ROOT / "server" / "publish-site-update.ps1").read_text(encoding="utf-8")
    keep = pub.find("mac-zip-signed --src $LiveAppZip")
    build = pub.find("mac-app-zip --src $MacZip")
    check(0 < keep < build and "if ($MacZipSigned) {" in pub and "} elseif ((Test-Path -LiteralPath $MacZip)" in pub,
          "publish keeps a Mac-signed TDHarness-mac.zip and builds one only when there is none")
    page = (ROOT / "server" / "download.html").read_text(encoding="utf-8")
    check("直接双击窗口里的 TDHarness 也行" in page and "TDHarness.dmg?v=dmg2" in page, "the download page says a double-click installs it")
    print("MAC_INSTALL_PROVE_OK=1")


if __name__ == "__main__":
    main()
