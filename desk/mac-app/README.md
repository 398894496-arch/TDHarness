# Mac app shell (company-mac-app-v1)

What the Mac download wraps around each publish's pack. `server/publish-site-update.ps1` (step 4b)
runs `site-cs.py mac-app-zip`, which writes `TDHarness-mac.zip`: a `TDHarness/` folder holding
`TDHarness.app`, a link to `/Applications` and a short note, so a person drags the app in.

- `TDHarness`: the desk shell (Swift, WKWebView; opens the login window, starts the desk from
  `Contents/Resources/start.command`, shows its progress). Universal (arm64 + x86_64), built from
  `src/CompanyDesk.release.swift`:

      for a in arm64 x86_64; do swiftc -O -target ${a}-apple-macosx12.0 -framework Cocoa -framework WebKit -o TD-$a src/CompanyDesk.release.swift; done
      lipo -create -output TDHarness TD-arm64 TD-x86_64

  Keep the linker's own ad-hoc signature (`flags=0x20002(adhoc,linker-signed)`): do not run
  `codesign` on it. A full ad-hoc signature expects a sealed bundle, and the bundle is put together
  on the Windows server, so macOS would call the app damaged. With the linker's signature the app is
  simply unsigned: on first open the person allows it once in 系统设置 → 隐私与安全性 → 仍要打开.
  Without a prompt at all needs an Apple Developer ID and notarization.
- `Info.plist`, `AppIcon.icns` (made from `server/tdharness.ico`).
- company-mac-shell-refresh-v1: the shell and `Info.plist` also ride in the Mac pack as `mac-shell.bin` and
  `mac-shell.plist` (site-cs.py `pack_sources`); `start.command` runs `mac-shell-refresh.sh` on every open, which puts
  them in place in an installed app when they differ (next open runs them). So a change here reaches every Mac with
  the next publish; the download is no longer the only way. The x86_64 slice is linked with `-Xlinker -adhoc_codesign`
  so both slices keep the linker's own signature.
- `src/`: the shell's source as it came from the earlier client repository (dsh-saas
  `scripts/p-client-app/mac/`); `CompanyDesk.swift` and `build-mac.sh` are the older thin client,
  kept for reference.

The download page offers `TDHarness.dmg` (company-mac-dmg-v1), made on a Mac with
`scripts/build-mac-dmg.sh <CompanyDesk-mac.zip> <out.dmg> [<out TDHarness-mac.zip>]` (same app, signed whole ad hoc,
plus an Applications link) and copied to `D:\dsh\client-dist\TDHarness.dmg`; the zip stays as the fallback. An
installed desk updates itself, so the dmg is remade only when this folder changes.

- company-mac-dmg-layout-v1: the dmg opens as a window with a background (an arrow 「拖到这里安装」 from TDHarness to
  Applications, and how to get past 「无法验证开发者」) and the two icons where it points. Both are files in `dmg/`:
  `background.tiff` (1x and 2x; `scripts/make-dmg-background.py`) and the `DS_Store` Finder reads
  (`scripts/make-dmg-layout.sh`, run once on a Mac with dmgbuild in a throwaway venv). The background is found by the
  volume's name, so the volume is always `TDHarness`; building the dmg drives no Finder.
- company-mac-self-install-v1: the desk writes into its own bundle, so it cannot run from the disk image, from a
  read-only App Translocation copy (a quarantined app opened where it was downloaded) or from Downloads. Opened there
  (a double-click inside the dmg window), the shell copies itself into /Applications (~/Applications when that is not
  writable), takes the quarantine off that copy only, opens it and ejects the dmg. An installed copy of the same company
  (same `company-ca.crt`) that has run is kept and opened (it updates itself); one still quarantined (never could run:
  the damaged-signature dmg before 2026.12.02) is replaced, the old one to the Trash; another company's app of the same
  name is left alone and this one goes in as 「TDHarness 2」. Employee build only. Proof on a Mac:
  `bash scripts/prove-mac-self-install.sh` (installs into a folder of its own via `TDH_INSTALL_DIR`).
- company-mac-zip-signed-v1: the zip the server puts together on Windows (`site-cs.py mac-app-zip`) cannot be signed,
  and a downloaded (quarantined) copy of it is 「已损坏」 on macOS with no way past. With a third argument
  `build-mac-dmg.sh` also writes the signed app as `TDHarness-mac.zip`; put it beside the dmg in
  `D:\dsh\client-dist`, and publishing keeps it (`site-cs.py mac-zip-signed`) instead of building its own.
- CI: `python3 scripts/prove-mac-install.py`.

Proof: `python3 scripts/prove-mac-app-zip.py`.
