import Cocoa
import Darwin
import WebKit

enum Desk {
  static var port: UInt16 = 17803
  static var url: URL { URL(string: "http://127.0.0.1:\(port)")! }
}

// company-operator-entry-v1：这个外壳也是「TDH 运营版」的外壳（scripts/build-operator-app.sh 加 -D TDH_OPERATOR 和
// Operator.swift 编出来）。运营版先选客户，再把下面三样指到那家的格子：包（deskRoot）、这家专用的家目录（deskHome，
// 登录状态都在里面，各家互不影响）、传给 start.command 的环境变量（deskEnv）。员工版一直是原来的值，行为不变。
var deskRoot: String? = Bundle.main.resourcePath
var deskHome: String = NSHomeDirectory()
var deskEnv: [String: String] = [:]

func portListening() -> Bool {
  var addr = sockaddr_in()
  addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
  addr.sin_family = sa_family_t(AF_INET)
  addr.sin_port = Desk.port.bigEndian
  addr.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
  let fd = socket(AF_INET, SOCK_STREAM, 0)
  guard fd >= 0 else { return false }
  defer { close(fd) }
  var timeout = timeval(tv_sec: 0, tv_usec: 400_000)
  setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
  let ok = withUnsafePointer(to: &addr) {
    $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
      connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
    }
  }
  return ok == 0
}

func listenPids() -> [pid_t] {
  let task = Process()
  task.executableURL = URL(fileURLWithPath: "/usr/sbin/lsof")
  task.arguments = ["-nP", "-iTCP:\(Desk.port)", "-sTCP:LISTEN", "-t"]
  let out = Pipe()
  task.standardOutput = out
  task.standardError = FileHandle.nullDevice
  do { try task.run() } catch { return [] }
  task.waitUntilExit()
  let text = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
  return text.split(whereSeparator: \.isNewline).compactMap {
    pid_t($0.trimmingCharacters(in: .whitespaces))
  }.filter { $0 > 1 }
}

func clearLoginFiles() {
  let rc = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8")
  for name in ["gw.token", "smb.pass", "smb.user", "login.role", "login.name"] {
    let p = (rc as NSString).appendingPathComponent(name)
    try? FileManager.default.removeItem(atPath: p)
  }
}

func tokenPresent() -> Bool {
  let p = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/gw.token")
  return FileManager.default.fileExists(atPath: p)
}

func leaseNote() -> String {
  let p = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/lease.note")
  guard let text = try? String(contentsOfFile: p, encoding: .utf8) else { return "" }
  return text.trimmingCharacters(in: .whitespacesAndNewlines)
}

func quitLease() {
  guard let root = deskRoot else { return }
  let js = (root as NSString).appendingPathComponent("desk-lease.js")
  let node = (root as NSString).appendingPathComponent("node/bin/node")
  guard FileManager.default.isExecutableFile(atPath: node),
        FileManager.default.fileExists(atPath: js) else { return }
  let task = Process()
  task.executableURL = URL(fileURLWithPath: node)
  task.arguments = [js, "quit"]
  if !deskEnv.isEmpty {
    var env = ProcessInfo.processInfo.environment
    for (k, v) in deskEnv { env[k] = v }
    task.environment = env
  }
  task.standardOutput = FileHandle.nullDevice
  task.standardError = FileHandle.nullDevice
  do {
    try task.run()
    task.waitUntilExit()
  } catch { }
}

func stopDesk() {
  for pid in listenPids() { kill(pid, SIGTERM) }
  for _ in 0..<20 {
    if listenPids().isEmpty { return }
    Thread.sleep(forTimeInterval: 0.1)
  }
  for pid in listenPids() { kill(pid, SIGKILL) }
}

func primeCompanyShare() {
  let p = (deskHome as NSString).appendingPathComponent("company")
  var isDir: ObjCBool = false
  guard FileManager.default.fileExists(atPath: p, isDirectory: &isDir), isDir.boolValue else { return }
  _ = try? FileManager.default.contentsOfDirectory(atPath: p)
}

func launchStartCommand() {
  guard let root = deskRoot else { return }
  let start = (root as NSString).appendingPathComponent("start.command")
  guard FileManager.default.isExecutableFile(atPath: start) else { return }
  let logDir = (deskHome as NSString).appendingPathComponent("Library/Logs")
  let logPath = (logDir as NSString).appendingPathComponent("TDHarness.log")
  try? FileManager.default.createDirectory(atPath: logDir, withIntermediateDirectories: true)
  if !FileManager.default.fileExists(atPath: logPath) {
    FileManager.default.createFile(atPath: logPath, contents: nil)
  }
  let task = Process()
  task.executableURL = URL(fileURLWithPath: "/bin/bash")
  task.arguments = [start]
  task.currentDirectoryURL = URL(fileURLWithPath: root, isDirectory: true)
  var env = ProcessInfo.processInfo.environment
  env["NO_OPEN"] = "1"
  // company-login-page-v1: this shell shows the sign-in page (desk-boot.status "login"); start.command asks no dialogs.
  env["TDH_SHELL_LOGIN_PAGE"] = "1"
  env["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin"
  for (k, v) in deskEnv { env[k] = v }
  task.environment = env
  if let handle = FileHandle(forWritingAtPath: logPath) {
    _ = try? handle.seekToEnd()
    task.standardOutput = handle
    task.standardError = handle
  }
  try? task.run()
}

func installMenus() {
  let main = NSMenu()
  let appName = "TDHarness"

  let appMenu = NSMenu()
  appMenu.addItem(withTitle: "关于 \(appName)", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
  appMenu.addItem(NSMenuItem.separator())
  appMenu.addItem(withTitle: "隐藏 \(appName)", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
  let hideOthers = NSMenuItem(
    title: "隐藏其他",
    action: #selector(NSApplication.hideOtherApplications(_:)),
    keyEquivalent: "h"
  )
  hideOthers.keyEquivalentModifierMask = [.command, .option]
  appMenu.addItem(hideOthers)
  appMenu.addItem(withTitle: "全部显示", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
  appMenu.addItem(NSMenuItem.separator())
#if TDH_OPERATOR
  operatorMenu(appMenu)
#endif
  appMenu.addItem(withTitle: "退出 \(appName)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
  let appItem = NSMenuItem()
  appItem.submenu = appMenu
  main.addItem(appItem)

  let edit = NSMenu(title: "编辑")
  edit.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
  edit.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
  edit.addItem(NSMenuItem.separator())
  edit.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
  edit.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
  edit.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
  edit.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
  let editItem = NSMenuItem(title: "编辑", action: nil, keyEquivalent: "")
  editItem.submenu = edit
  main.addItem(editItem)

  NSApp.mainMenu = main
}

// company-mac-self-install-v1 (BIGDAY, 2026-12-02: colleagues double-clicked TDHarness inside the dmg window and got
// 「请把 TDHarness 拖到「应用程序」后再打开」). The desk writes into its own bundle (updates land in Contents/Resources), so
// it cannot run from the disk image, from a read-only App Translocation copy (a quarantined app opened where it was
// downloaded) or from the Downloads folder. Opened there, the shell now installs itself: a copy into Applications (the
// user's own ~/Applications when /Applications is not writable), the download's quarantine taken off that copy only
// (this one was already let through by Gatekeeper), then opens the copy and ejects the disk image. An installed
// TDHarness of the same company (same company-ca.crt) that has run before is kept and opened (it updates itself); one
// that never could run (still quarantined: the damaged-signature dmg before 2026.12.02) is replaced, the old one to the
// Trash. Another company's app of the same name is left alone: this one goes in as 「TDHarness 2」.
enum SelfInstall {
  struct Plan {
    let target: URL      // where the desk will run from
    let copy: Bool       // false: the installed one is kept
    let replace: Bool    // copy over an installed one (it goes to the Trash)
    let eject: String?   // the disk image's mount point
  }

  @discardableResult
  static func run(_ exe: String, _ args: [String]) -> (Int32, String) {
    let t = Process()
    t.executableURL = URL(fileURLWithPath: exe)
    t.arguments = args
    let out = Pipe()
    t.standardOutput = out
    t.standardError = out
    do { try t.run() } catch { return (-1, "\(error)") }
    let data = out.fileHandleForReading.readDataToEndOfFile()
    t.waitUntilExit()
    return (t.terminationStatus, String(data: data, encoding: .utf8) ?? "")
  }

  // Where a translocated app really is (Security's SecTranslocateCreateOriginalPathForURL, looked up at run time).
  static func original(_ url: URL) -> URL {
    guard url.path.contains("/AppTranslocation/"),
          let h = dlopen("/System/Library/Frameworks/Security.framework/Security", RTLD_LAZY),
          let sym = dlsym(h, "SecTranslocateCreateOriginalPathForURL") else { return url }
    typealias Fn = @convention(c) (CFURL, UnsafeMutablePointer<Unmanaged<CFError>?>?) -> Unmanaged<CFURL>?
    let f = unsafeBitCast(sym, to: Fn.self)
    guard let u = f(url as CFURL, nil)?.takeRetainedValue() else { return url }
    return (u as URL).standardizedFileURL
  }

  // The mount point of the disk image a path is on, if it is on one.
  static func imageMount(_ path: String) -> String? {
    let (rc, out) = run("/usr/bin/hdiutil", ["info", "-plist"])
    guard rc == 0, let d = out.data(using: .utf8),
          let pl = try? PropertyListSerialization.propertyList(from: d, format: nil) as? [String: Any],
          let images = pl["images"] as? [[String: Any]] else { return nil }
    for img in images {
      for e in (img["system-entities"] as? [[String: Any]]) ?? [] {
        if let mp = e["mount-point"] as? String, path == mp || path.hasPrefix(mp + "/") { return mp }
      }
    }
    return nil
  }

  static func company(_ app: URL) -> Data? {
    let res = app.appendingPathComponent("Contents/Resources")
    if let ca = FileManager.default.contents(atPath: res.appendingPathComponent("company-ca.crt").path) { return ca }
    guard let start = try? String(contentsOf: res.appendingPathComponent("start.command"), encoding: .utf8),
          let r = start.range(of: "LOGIN_URL=\"[^\"]+\"", options: .regularExpression) else { return nil }
    return Data(start[r].utf8)
  }

  static func quarantined(_ path: String) -> Bool { getxattr(path, "com.apple.quarantine", nil, 0, 0, XATTR_NOFOLLOW) >= 0 }

  static func runnable(_ app: URL) -> Bool {
    FileManager.default.isExecutableFile(atPath: app.appendingPathComponent("Contents/Resources/start.command").path)
  }

  // nil: run here, as always.
  static func plan() -> Plan? {
    let here = Bundle.main.bundleURL.standardizedFileURL
    let from = original(here)
    let mount = imageMount(from.path)
    let downloads = (NSHomeDirectory() as NSString).appendingPathComponent("Downloads") + "/"
    guard here.path.contains("/AppTranslocation/") || mount != nil || from.path.hasPrefix(downloads) else { return nil }
    let fm = FileManager.default
    var dir = URL(fileURLWithPath: "/Applications", isDirectory: true)
    if !fm.isWritableFile(atPath: dir.path) {
      dir = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).appendingPathComponent("Applications", isDirectory: true)
      try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    // scripts/prove-mac-self-install.sh installs into a folder of its own, not the real Applications.
    if let d = ProcessInfo.processInfo.environment["TDH_INSTALL_DIR"], d.hasPrefix("/"), fm.isWritableFile(atPath: d) {
      dir = URL(fileURLWithPath: d, isDirectory: true)
    }
    let ours = company(here)
    let base = (from.lastPathComponent as NSString).deletingPathExtension
    for n in 1...20 {
      let target = dir.appendingPathComponent((n == 1 ? base : "\(base) \(n)") + ".app")
      if !fm.fileExists(atPath: target.path) { return Plan(target: target, copy: true, replace: false, eject: mount) }
      guard ours != nil, company(target) == ours else { continue }
      let fresh = quarantined(target.path) || !runnable(target)
      return Plan(target: target, copy: fresh, replace: fresh, eject: mount)
    }
    return nil
  }

  // Copy (when the plan says so) and take the quarantine off the copy. Returns why it failed, nil when done.
  static func install(_ p: Plan) -> String? {
    guard p.copy else { return nil }
    let fm = FileManager.default
    let here = Bundle.main.bundleURL.standardizedFileURL
    let tmp = p.target.deletingLastPathComponent().appendingPathComponent(".\(p.target.lastPathComponent).installing-\(getpid())")
    try? fm.removeItem(at: tmp)
    let (rc, out) = run("/usr/bin/ditto", [here.path, tmp.path])
    guard rc == 0 else {
      try? fm.removeItem(at: tmp)
      return "复制失败：" + String(out.prefix(160))
    }
    run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", tmp.path])
    if p.replace {
      guard renamex_np(tmp.path, p.target.path, UInt32(RENAME_SWAP)) == 0 else {
        try? fm.removeItem(at: tmp)
        return "换不掉已经装着的那份（\(String(cString: strerror(errno)))）"
      }
      // The old one, now at tmp, goes to the Trash under its own name.
      let aside = tmp.deletingLastPathComponent().appendingPathComponent(".tdh-old-\(getpid())", isDirectory: true)
      let old = aside.appendingPathComponent(p.target.lastPathComponent)
      try? fm.createDirectory(at: aside, withIntermediateDirectories: true)
      let named = (try? fm.moveItem(at: tmp, to: old)) != nil
      if (try? fm.trashItem(at: named ? old : tmp, resultingItemURL: nil)) == nil { try? fm.removeItem(at: named ? old : tmp) }
      try? fm.removeItem(at: aside)
    } else {
      do { try fm.moveItem(at: tmp, to: p.target) } catch {
        try? fm.removeItem(at: tmp)
        return "放不进「应用程序」（\(error.localizedDescription)）"
      }
    }
    return nil
  }

  // After this process ends: open the installed app, then eject the disk image (its window closes with it). Another
  // company's TDHarness may be running with the same bundle id: the installed one is opened by its path as a new
  // instance (-n), unless it is itself the one running (then it only comes to the front).
  static func handOver(_ p: Plan) {
    let me = getpid()
    let running = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "")
      .contains { $0.processIdentifier != me && $0.bundleURL?.standardizedFileURL.path == p.target.standardizedFileURL.path }
    let script = """
    pid=$1; app=$2; vol=$3; again=$4
    while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done
    if [ "$again" = 1 ]; then /usr/bin/open "$app"; else /usr/bin/open -n "$app"; fi
    [ -n "$vol" ] || exit 0
    for i in 1 2 3 4 5 6 7 8 9 10; do /usr/bin/hdiutil detach "$vol" -quiet && exit 0; sleep 1; done
    /usr/bin/hdiutil detach "$vol" -force -quiet
    """
    let t = Process()
    t.executableURL = URL(fileURLWithPath: "/bin/sh")
    t.arguments = ["-c", script, "sh", String(me), p.target.path, p.eject ?? "", running ? "1" : "0"]
    t.currentDirectoryURL = URL(fileURLWithPath: "/")
    t.standardOutput = FileHandle.nullDevice
    t.standardError = FileHandle.nullDevice
    try? t.run()
  }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
  var window: NSWindow!
  var web: WKWebView?
  var loginWeb: WKWebView?
  // company-login-page-v1: the waiting words on login.html#wait (a living page, not a grey line); the label stays
  // for a pack without login.html.
  var waitWeb: WKWebView?
  var lastStatus = "正在打开本机 Agent…"
  // A start that failed: said on the waiting page (its 退出 / 重新打开 come back here as "quit" / "relaunch").
  var lastFail: String?
  var status: NSTextField!
  var logoutWatch: Timer?
  var portMisses = 0
  // company-mac-self-install-v1: this process only installed the app and hands over to the installed one; quitting
  // touches nothing of the desk's.
  var handingOver = false
#if TDH_OPERATOR
  // 还在选客户、没打开任何一家时，退出不碰任何登录文件，也不停任何进程。
  var deskStarted = false
  var picker: WKWebView?
  var pickerBridge: OperatorBridge?
  // company-operator-update-v1：正在用的这家、定时查新版包（Operator.swift operatorWatchUpdates）。
  var opSite: OpSite?
  var opUpdateTimer: Timer?
  var opUpdating = false
#endif

  func applicationWillFinishLaunching(_ notification: Notification) {
    installMenus()
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    let mask: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable]
    window = NSWindow(
      contentRect: NSRect(x: 80, y: 80, width: 1280, height: 800),
      styleMask: mask,
      backing: .buffered,
      defer: false
    )
    window.title = "TDHarness"
    // company-login-page-v1: the waiting window wears the desk's page colour, so nothing flashes grey between steps.
    window.backgroundColor = NSColor(name: nil) { look in
      look.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        ? NSColor(srgbRed: 0x16 / 255.0, green: 0x16 / 255.0, blue: 0x18 / 255.0, alpha: 1)
        : NSColor(srgbRed: 0xf0 / 255.0, green: 0xf0 / 255.0, blue: 0xef / 255.0, alpha: 1)
    }
    status = NSTextField(labelWithString: "正在打开本机 Agent…")
    status.textColor = .secondaryLabelColor
    status.font = NSFont.systemFont(ofSize: 16)
    status.alignment = .center
    status.translatesAutoresizingMaskIntoConstraints = false
    window.contentView?.addSubview(status)
    if let view = window.contentView {
      NSLayoutConstraint.activate([
        status.centerXAnchor.constraint(equalTo: view.centerXAnchor),
        status.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      ])
    }
#if TDH_OPERATOR
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    operatorPick()
#else
    if selfInstall() { return }
    startDesk()
#endif
  }

  // company-mac-self-install-v1: true when this process installs the app and quits instead of starting the desk.
  func selfInstall() -> Bool {
    guard let p = SelfInstall.plan() else { return false }
    handingOver = true
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    let words = p.copy ? "正在把 TDHarness 装进「应用程序」，装好会自动打开…" : "TDHarness 已经装在「应用程序」里，正在从那里打开…"
    if p.copy { showWaitPage() }
    setStatus(words)
    DispatchQueue.global(qos: .userInitiated).async {
      let why = SelfInstall.install(p)
      DispatchQueue.main.async {
        if let why = why {
          self.handingOver = false
          self.fail("没能装进「应用程序」：\(why)。请把 TDHarness 拖到「应用程序」后再打开。")
          return
        }
        SelfInstall.handOver(p)
        NSApp.terminate(nil)
      }
    }
    return true
  }

  // company-operator-entry-v1：员工版一启动就到这里；运营版在选好客户之后才到这里。
  func startDesk() {
#if TDH_OPERATOR
    deskStarted = true
#endif
    showWaitPage()
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    // company-share-stale-v1 (BIGDAY, 2026-12-04: bobi left the office on his phone's hotspot; the icon bounced and the
    // window never came, behind 「服务器连接已中断：company」): away from the office the share mounted there is gone, and
    // reading it waits until that dialog is answered. Off the main thread, so the window and the sign-in never wait on it.
    DispatchQueue.global(qos: .utility).async { primeCompanyShare() }
    DispatchQueue.global(qos: .userInitiated).async {
      // Always run start.command. Do not open the desk just because 17803 is
      // already listening — that is the old tree, and an in-flight update
      // would look like "I clicked 更新 but nothing happened".
      // Wipe a leftover "ready" from the last run before the child starts,
      // or the first poll would load the old page while 17803 is still up.
      Self.writeBootStatus("starting")
      DispatchQueue.main.async { self.setStatus(Self.label(for: "starting")) }
      launchStartCommand()
      var ready = false
      // Ten minutes for the desk to start; the time a person spends on the sign-in page does not count.
      var waited = 0
      while waited < 600 {
        let boot = Self.readBootStatus()
        if boot == "login" {
          DispatchQueue.main.async { self.showLogin() }
          Thread.sleep(forTimeInterval: 0.3)
          continue
        }
        DispatchQueue.main.async { self.hideLogin(); self.setStatus(Self.label(for: boot)) }
        if boot == "quit" {
          DispatchQueue.main.async { NSApp.terminate(nil) }
          return
        }
        if boot == "fail" {
          DispatchQueue.main.async { self.fail(self.deskError()) }
          return
        }
        if boot == "ready" && portListening() {
          ready = true
          break
        }
        Thread.sleep(forTimeInterval: 1)
        waited += 1
      }
      if !ready {
        DispatchQueue.main.async { self.fail(self.deskError()) }
        return
      }
      DispatchQueue.main.async { self.showDesk() }
    }
  }

  static func bootStatusPath() -> String {
    (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/desk-boot.status")
  }

  static func readBootStatus() -> String {
    guard let text = try? String(contentsOfFile: bootStatusPath(), encoding: .utf8) else { return "" }
    return text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  static func writeBootStatus(_ value: String) {
    let path = bootStatusPath()
    let dir = (path as NSString).deletingLastPathComponent
    try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
    try? value.write(toFile: path, atomically: true, encoding: .utf8)
  }

  // 0.1.2 prints `dsh web: http://127.0.0.1:17803/?token=...`. The hardcoded
  // loopback URL 401s. Prefer the last printed URL; stay on loopback only.
  static func deskUrl() -> URL {
    let p = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/desk-home/web-runtime.out")
    if let text = try? String(contentsOfFile: p, encoding: .utf8) {
      for line in text.split(whereSeparator: \.isNewline).reversed() {
        let s = String(line)
        guard s.hasPrefix("dsh web: http://127.0.0.1:") else { continue }
        let rest = String(s.dropFirst("dsh web: ".count))
        let first = rest.split(separator: " ").first.map(String.init) ?? rest
        if let u = URL(string: first), u.host == "127.0.0.1" { return u }
      }
    }
    return Desk.url
  }

  // tree-restore.sh writes "<phase> <done> <total>" here while it downloads
  // and unpacks, so a 400 MB update shows movement instead of a frozen line.
  static func updatingLabel() -> String {
    let path = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/desk-boot.progress")
    let base = "正在更新公司新版，请不要关窗口…"
    guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return base }
    let parts = text.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ").map(String.init)
    guard parts.count == 3, let done = Int64(parts[1]), let total = Int64(parts[2]) else { return base }
    switch parts[0] {
    case "download":
      let mb = done / 1_048_576
      if total <= 0 { return "正在下载新版 \(mb) MB…" }
      return "正在下载新版 \(mb) / \(total / 1_048_576) MB（\(done * 100 / total)%）"
    case "install":
      if total <= 0 { return "正在安装新版…" }
      return "正在安装新版 \(done) / \(total) 个文件（\(done * 100 / total)%）"
    default:
      return base
    }
  }

  static func label(for boot: String) -> String {
    switch boot {
    case "updating": return updatingLabel()
    case "starting": return "正在打开本机 Agent…"
    case "share": return "正在连接公司盘…"
    case "lease": return "正在领取座位、同步会话…"
    case "agent": return "正在启动本机 Agent…"
    case "ready": return "正在打开工作台…"
    case "fail": return "更新失败"
    case "quit": return "已取消"
    case "kicked": return "这个账号已在其他设备登录"
    case "desk-down": return "座位已过期，请重新打开。"
    default: return "正在打开本机 Agent…"
    }
  }

  // company-login-page-v1: start.command's sign-in page (mac-login-page.js), from desk-login.url, loopback only.
  static func loginUrl() -> URL? {
    let p = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/desk-login.url")
    guard let text = try? String(contentsOfFile: p, encoding: .utf8) else { return nil }
    let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard s.hasPrefix("http://127.0.0.1:"), let u = URL(string: s), u.host == "127.0.0.1" else { return nil }
    return u
  }

  func showWaitPage() {
    guard let root = deskRoot else { return }
    let file = URL(fileURLWithPath: (root as NSString).appendingPathComponent("login.html"))
    guard FileManager.default.fileExists(atPath: file.path),
          var parts = URLComponents(url: file, resolvingAgainstBaseURL: false) else { return }
    parts.fragment = "wait"
    guard let url = parts.url else { return }
    let cfg = WKWebViewConfiguration()
    cfg.userContentController.add(self, name: "tdh")
    let w = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
    w.autoresizingMask = [.width, .height]
    w.setValue(false, forKey: "drawsBackground")
    w.navigationDelegate = self
    window.contentView?.addSubview(w)
    w.loadFileURL(url, allowingReadAccessTo: file.deletingLastPathComponent())
    waitWeb = w
    status.isHidden = true
  }

  func pushWait() {
    guard let w = waitWeb else { return }
    let words = lastStatus.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    // The steps that read and write the company share wait on its link; say so, away from the office it is slow.
    let slow = lastStatus.contains("公司盘") || lastStatus.contains("座位")
    let sub = slow ? "要读写公司盘；不在公司时会慢一些" : "第一次打开会慢一点"
    w.evaluateJavaScript("window.tdhWait && window.tdhWait(\"" + words + "\", \"" + sub + "\")", completionHandler: nil)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if webView === waitWeb {
      if let f = lastFail { pushFail(f) } else { pushWait() }
    }
  }

  func pushFail(_ text: String) {
    guard let w = waitWeb else { return }
    let words = text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"").replacingOccurrences(of: "\n", with: " ")
    w.evaluateJavaScript("window.tdhFail && window.tdhFail(\"" + words + "\")", completionHandler: nil)
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == "tdh", let what = message.body as? String else { return }
    if what == "quit" { NSApp.terminate(nil) }
    if what == "relaunch" {
      let bundle = Bundle.main.bundleURL
      let task = Process()
      task.executableURL = URL(fileURLWithPath: "/bin/sh")
      task.arguments = ["-c", "sleep 1; /usr/bin/open \"$0\"", bundle.path]
      try? task.run()
      NSApp.terminate(nil)
    }
  }

  func showLogin() {
    if loginWeb != nil { return }
    guard let url = Self.loginUrl() else { return }
    status.isHidden = true
    let cfg = WKWebViewConfiguration()
    let w = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
    w.autoresizingMask = [.width, .height]
    w.setValue(false, forKey: "drawsBackground")
    window.contentView?.addSubview(w)
    window.makeFirstResponder(w)
    w.load(URLRequest(url: url))
    loginWeb = w
  }

  func hideLogin() {
    guard let w = loginWeb else { return }
    w.removeFromSuperview()
    loginWeb = nil
    status.isHidden = waitWeb != nil
  }

  func setStatus(_ text: String) {
    status.stringValue = text
    if text != lastStatus {
      lastStatus = text
      pushWait()
    }
  }

  func deskError() -> String {
    let durable = (deskHome as NSString).appendingPathComponent(".dsh-company-rc8/desk-home/web-runtime.err")
    if let text = try? String(contentsOfFile: durable, encoding: .utf8) {
      let lines = text.split(whereSeparator: \.isNewline).map(String.init)
      if let err = lines.last(where: { $0.hasPrefix("Error:") }), !err.isEmpty {
        return err
      }
    }
    let log = (deskHome as NSString).appendingPathComponent("Library/Logs/TDHarness.log")
    if let text = try? String(contentsOfFile: log, encoding: .utf8) {
      let lines = text.split(whereSeparator: \.isNewline).map(String.init)
      let tail = Array(lines.suffix(24))
      if tail.contains(where: { $0.hasPrefix("session-mirror-fail") || $0.hasPrefix("BLOCKED=desk-lease") }) {
        return "公司盘太慢（中继）。请再开一次。"
      }
      if let err = lines.last(where: { $0.hasPrefix("Error:") }), !err.isEmpty {
        return err
      }
    }
    guard let root = deskRoot else { return "打不开本机 Agent" }
    let err = (root as NSString).appendingPathComponent("home/web-runtime.err")
    guard let text = try? String(contentsOfFile: err, encoding: .utf8) else {
      return "打不开本机 Agent"
    }
    let tail = text.split(whereSeparator: \.isNewline).suffix(6).joined(separator: "\n")
    return tail.isEmpty ? "打不开本机 Agent" : tail
  }

  func fail(_ message: String) {
    // company-login-page-v1 (the user, 2026-11-24: 「弹窗能取消都取消，全部做在开机动态里」): on the waiting page when the
    // pack has it; the system alert only for a pack without login.html.
    loginWeb?.removeFromSuperview()
    loginWeb = nil
    if waitWeb == nil { showWaitPage() }
    if waitWeb != nil {
      lastFail = message
      pushFail(message)
      return
    }
    let alert = NSAlert()
    alert.messageText = "TDHarness"
    alert.informativeText = message
    alert.runModal()
    NSApp.terminate(nil)
  }

  func leaveDeadDesk(_ why: String) {
    logoutWatch?.invalidate()
    logoutWatch = nil
    web?.removeFromSuperview()
    web = nil
    let note = leaseNote()
    let text: String
    if !note.isEmpty {
      text = note
    } else if why == "kicked" {
      text = "这个账号已在其他设备登录，本机已退出。"
    } else {
      text = "座位已过期，请重新打开。"
    }
    fail(text)
  }

  func showDesk() {
    status.removeFromSuperview()
    waitWeb?.removeFromSuperview()
    waitWeb = nil
    let cfg = WKWebViewConfiguration()
    // company-chat-call-v1: a call's sound plays as soon as it comes, not after a click.
    cfg.mediaTypesRequiringUserActionForPlayback = []
    web = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
    web!.autoresizingMask = [.width, .height]
    web!.navigationDelegate = self
    web!.uiDelegate = self
    window.contentView?.addSubview(web!)
    window.makeFirstResponder(web)
    web!.load(URLRequest(url: Self.deskUrl()))
    logoutWatch?.invalidate()
    portMisses = 0
#if TDH_OPERATOR
    operatorWatchUpdates()
#endif
    logoutWatch = Timer.scheduledTimer(withTimeInterval: 0.8, repeats: true) { [weak self] _ in
      guard let self = self else { return }
      if !tokenPresent() {
        self.logoutWatch?.invalidate()
        self.logoutWatch = nil
#if TDH_OPERATOR
        // 运营版：退出登录就回到选客户。
        self.operatorRelaunch()
#else
        NSApp.terminate(nil)
#endif
        return
      }
      let boot = Self.readBootStatus()
      if boot == "kicked" || boot == "desk-down" || boot == "fail" || boot == "quit" {
        self.leaveDeadDesk(boot)
        return
      }
      if portListening() {
        self.portMisses = 0
        return
      }
      self.portMisses += 1
      if self.portMisses >= 2 {
        Self.writeBootStatus("desk-down")
        self.leaveDeadDesk("desk-down")
      }
    }
  }

  // company-chat-voice-v1 / company-chat-call-v1: the chat page as this Mac's own relay serves it (chat-relay.js:
  // http://127.0.0.1, ports 17811-17814) records voice messages and makes calls; its microphone is allowed here
  // without WebKit asking again each time (macOS still asks once, for the app: NSMicrophoneUsageDescription).
  // company-chat-mic-frame-v1 (the user, 2026-11-25: 「每一次通话都有一个提示出来 我的mac」): on the desk the chat page is
  // a frame inside the desk's own page (127.0.0.1:17803), and WebKit names the page's origin, not the frame's: the
  // frame is looked at too. Anything else gets WebKit's own question.
  @available(macOS 12.0, *)
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
               type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    func loopback(_ o: WKSecurityOrigin) -> Bool { o.protocol == "http" && (o.host == "127.0.0.1" || o.host == "localhost") }
    func relay(_ o: WKSecurityOrigin) -> Bool { loopback(o) && (17811...17814).contains(o.port) }
    let chat = relay(origin) || (loopback(origin) && relay(frame.securityOrigin))
    decisionHandler(chat && type == .microphone ? .grant : .prompt)
  }

  // company-mac-download-v1 (the user, 2026-11-27: 「我点击下载还是不行啊！下载不了啊」): WKWebView drops every download
  // unless the app takes it; the desk's 下载 buttons (an <a download> on a blob: or the kernel's file URL) did nothing.
  // A download goes to ~/Downloads under its own name (「名字 2.ext」 when taken) and is shown in Finder when done.
  var downloadTargets: [ObjectIdentifier: URL] = [:]

  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow)
  }

  func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
               decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    var attachment = false
    if let http = navigationResponse.response as? HTTPURLResponse,
       let cd = http.value(forHTTPHeaderField: "Content-Disposition") {
      attachment = cd.lowercased().hasPrefix("attachment")
    }
    decisionHandler(attachment || !navigationResponse.canShowMIMEType ? .download : .allow)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
    download.delegate = self
  }

  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
    download.delegate = self
  }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                completionHandler: @escaping (URL?) -> Void) {
    let fm = FileManager.default
    let dir = fm.urls(for: .downloadsDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Downloads")
    var name = (suggestedFilename as NSString).lastPathComponent
    if name.isEmpty { name = "下载" }
    let base = (name as NSString).deletingPathExtension
    let ext = (name as NSString).pathExtension
    var url = dir.appendingPathComponent(name)
    var n = 2
    while fm.fileExists(atPath: url.path) {
      url = dir.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
      n += 1
    }
    downloadTargets[ObjectIdentifier(download)] = url
    completionHandler(url)
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let url = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
    NSWorkspace.shared.activateFileViewerSelecting([url])
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    downloadTargets.removeValue(forKey: ObjectIdentifier(download))
    let alert = NSAlert()
    alert.messageText = "下载没有完成"
    alert.informativeText = error.localizedDescription
    alert.runModal()
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

  func applicationWillTerminate(_ notification: Notification) {
#if TDH_OPERATOR
    guard deskStarted else { return }
#endif
    if handingOver { return }
    // The window closed on the sign-in page: mac-login-page.js and start.command end with it.
    if Self.readBootStatus() == "login" { Self.writeBootStatus("quit") }
    logoutWatch?.invalidate()
    clearLoginFiles()
    quitLease()
    stopDesk()
  }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
