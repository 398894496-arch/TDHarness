import Cocoa
import UniformTypeIdentifiers
import WebKit

// company-operator-entry-v1：TDH 运营版（运营商和工程师用的 Mac 程序）的选客户页。
//
// 只和 CompanyDesk.release.swift 一起、加 -D TDH_OPERATOR 编（scripts/build-operator-app.sh）；员工版不含这个文件。
// 每家客户一个「格子」，在 ~/Library/Application Support/TDH运营/<id>/：
//   pack/          那家服务器发的 Mac 包，原样（地址、公司根证书、品牌都是那家的）
//   home/          这家专用的家目录：登录、记住设备、日志都在这里，各家互不影响
//   entry-ca.crt   那家网关入口的 CA（入口的证书由它签；员工的电脑不认它，只有运营版和手机 App 认）
// sites.json 记名称、入口地址、本机端口。选好一家：外壳用那家的包启动，走服务器工作台，经那家的网关入口连：
// TDH_SITE_ADDR（入口地址）、TDH_ENTRY_CA（登录和中转都校验证书）、TDH_SERVER_DESK=1、TDH_TUNNEL=0、
// TDH_UPDATE_CHECK=0、TDH_SHARE=0（入口只放行登录、工作台和聊天）。同一时间只开一家；「切换客户」回到这页。

struct OpSite: Codable {
  var id: String
  var name: String
  var entry: String
  var host: String
  var port: Int
  var added: String
  var last: String?
}

struct OpStore: Codable {
  var sites: [OpSite] = []
}

enum Op {
  struct Fail: Error { let why: String }

  static let base: String = {
    let lib = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?.path
      ?? (NSHomeDirectory() as NSString).appendingPathComponent("Library/Application Support")
    return (lib as NSString).appendingPathComponent("TDH运营")
  }()
  static var storePath: String { (base as NSString).appendingPathComponent("sites.json") }
  static func slot(_ id: String) -> String { (base as NSString).appendingPathComponent(id) }
  static func pack(_ id: String) -> String { (slot(id) as NSString).appendingPathComponent("pack") }
  static func home(_ id: String) -> String { (slot(id) as NSString).appendingPathComponent("home") }
  static func ca(_ id: String) -> String { (slot(id) as NSString).appendingPathComponent("entry-ca.crt") }
  static func idOK(_ id: String) -> Bool { id.range(of: "^c-[0-9a-f]{8}$", options: .regularExpression) != nil }

  static func load() -> OpStore {
    guard let d = FileManager.default.contents(atPath: storePath),
          let s = try? JSONDecoder().decode(OpStore.self, from: d) else { return OpStore() }
    return s
  }

  static func save(_ s: OpStore) throws {
    try FileManager.default.createDirectory(atPath: base, withIntermediateDirectories: true)
    let enc = JSONEncoder()
    enc.outputFormatting = [.prettyPrinted, .sortedKeys]
    try enc.encode(s).write(to: URL(fileURLWithPath: storePath), options: .atomic)
  }

  static func now() -> String { ISO8601DateFormatter().string(from: Date()) }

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

  static func ipv4OK(_ s: String) -> Bool {
    let parts = s.split(separator: ".", omittingEmptySubsequences: false)
    guard parts.count == 4 else { return false }
    return parts.allSatisfy { p in p.count <= 3 && !p.isEmpty && p.allSatisfy(\.isNumber) && (Int(p) ?? 999) <= 255 }
  }

  static func caOK(_ path: String) -> Bool {
    guard !path.isEmpty, let text = try? String(contentsOfFile: path, encoding: .utf8) else { return false }
    return text.contains("-----BEGIN CERTIFICATE-----")
  }

  static func freePort(_ store: OpStore) -> Int? {
    (17851...17899).first { p in !store.sites.contains { $0.port == p } }
  }

  // 包根目录：有 start.command 和 mac-company-login.js 的那一层（.app 里是 Contents/Resources）。不跟链接走：
  // 磁盘映像里有一个指向「应用程序」的链接。
  static func findPackRoot(in dir: String, depth: Int = 0) -> String? {
    let fm = FileManager.default
    if fm.fileExists(atPath: (dir as NSString).appendingPathComponent("start.command")),
       fm.fileExists(atPath: (dir as NSString).appendingPathComponent("mac-company-login.js")) { return dir }
    guard depth < 6, let items = try? fm.contentsOfDirectory(atPath: dir) else { return nil }
    for name in items.sorted() where !name.hasPrefix(".") && name != "node" && name != "node_modules" {
      let p = (dir as NSString).appendingPathComponent(name)
      guard let attrs = try? fm.attributesOfItem(atPath: p), attrs[.type] as? FileAttributeType == .typeDirectory else { continue }
      if let r = findPackRoot(in: p, depth: depth + 1) { return r }
    }
    return nil
  }

  static func siteHost(_ start: String) -> String? {
    guard let r = start.range(of: "LOGIN_URL=\"https://[A-Za-z0-9.-]+:[0-9]+/company/login\"", options: .regularExpression) else {
      return nil
    }
    let s = start[r].dropFirst("LOGIN_URL=\"https://".count)
    let host = s.split(separator: ":").first.map(String.init) ?? ""
    return host.isEmpty ? nil : host
  }

  // 把安装包（TDHarness.app、TDHarness.dmg、下载页的 .zip）里的包放进 dest。sameAs：换包时旧包的位置，新旧包的公司根证书
  // 必须一样，防止把别家的包换进来。返回包里的服务器名。
  static func importPack(_ src: String, into dest: String, sameAs old: String? = nil) throws -> String {
    let fm = FileManager.default
    let tmp = (NSTemporaryDirectory() as NSString).appendingPathComponent("tdh-op-" + UUID().uuidString)
    try fm.createDirectory(atPath: tmp, withIntermediateDirectories: true)
    defer { try? fm.removeItem(atPath: tmp) }
    var mounted: String?
    defer { if let m = mounted { run("/usr/bin/hdiutil", ["detach", m, "-quiet", "-force"]) } }
    var searchIn = src
    switch (src as NSString).pathExtension.lowercased() {
    case "zip":
      let x = (tmp as NSString).appendingPathComponent("x")
      let (rc, out) = run("/usr/bin/ditto", ["-x", "-k", src, x])
      if rc != 0 { throw Fail(why: "解压失败：" + String(out.prefix(160))) }
      searchIn = x
    case "dmg":
      let m = (tmp as NSString).appendingPathComponent("mnt")
      let (rc, out) = run("/usr/bin/hdiutil", ["attach", "-nobrowse", "-readonly", "-noverify", "-mountpoint", m, src])
      if rc != 0 { throw Fail(why: "打不开磁盘映像：" + String(out.prefix(160))) }
      mounted = m
      searchIn = m
    default:
      break
    }
    guard let root = findPackRoot(in: searchIn) else {
      throw Fail(why: "这个文件里没有 TDHarness 的包（找不到 start.command）。请选那家下载页的 TDHarness.dmg、.zip，或装好的 TDHarness.app。")
    }
    let login = (try? String(contentsOfFile: (root as NSString).appendingPathComponent("mac-company-login.js"), encoding: .utf8)) ?? ""
    guard login.contains("company-operator-entry-v1") else {
      throw Fail(why: "这个安装包太旧，还不支持运营版（经网关入口登录要校验证书）。请先让这家服务器发一版新包，再导入。")
    }
    let start = (try? String(contentsOfFile: (root as NSString).appendingPathComponent("start.command"), encoding: .utf8)) ?? ""
    guard let host = siteHost(start) else { throw Fail(why: "读不出这个包的服务器名（start.command 里没有登录地址）。") }
    if let old = old {
      let a = fm.contents(atPath: (old as NSString).appendingPathComponent("company-ca.crt"))
      let b = fm.contents(atPath: (root as NSString).appendingPathComponent("company-ca.crt"))
      if a != nil && a != b { throw Fail(why: "这不是同一家的安装包（公司根证书不一样），没有换。") }
    }
    let staging = dest + ".new"
    try? fm.removeItem(atPath: staging)
    try fm.createDirectory(atPath: (dest as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
    let (rc, out) = run("/usr/bin/ditto", [root, staging])
    if rc != 0 {
      try? fm.removeItem(atPath: staging)
      throw Fail(why: "复制安装包失败：" + String(out.prefix(160)))
    }
    // 包是运营商自己选来导入的；去掉下载带来的隔离标记，否则包里的 node 第一次运行会被系统拦下。
    run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", staging])
    try? fm.removeItem(atPath: dest)
    try fm.moveItem(atPath: staging, toPath: dest)
    return host
  }
}

final class OperatorBridge: NSObject, WKScriptMessageHandler {
  weak var app: App?
  var busy = false

  init(app: App) {
    self.app = app
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == "op", let body = message.body as? [String: Any], let act = body["act"] as? String else { return }
    func str(_ k: String) -> String { (body[k] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    switch act {
    case "list": render()
    case "pick": pick(str("what"))
    case "add": add(name: str("name"), entry: str("entry"), pack: str("pack"), ca: str("ca"))
    case "repack": repack(str("id"))
    case "remove": remove(str("id"))
    case "open": open(str("id"))
    default: break
    }
  }

  func js(_ code: String) { app?.picker?.evaluateJavaScript(code, completionHandler: nil) }

  func lit(_ v: Any) -> String {
    guard let d = try? JSONSerialization.data(withJSONObject: v, options: [.fragmentsAllowed]),
          let s = String(data: d, encoding: .utf8) else { return "null" }
    return s
  }

  func render() {
    let list: [[String: Any]] = Op.load().sites.map { s in
      [
        "id": s.id, "name": s.name, "entry": s.entry, "host": s.host, "last": s.last ?? "",
        "ready": FileManager.default.fileExists(atPath: (Op.pack(s.id) as NSString).appendingPathComponent("start.command")),
      ]
    }
    js("window.opRender(" + lit(list) + ")")
  }

  func error(_ s: String) { js("window.opError(" + lit(s) + ")") }
  func setBusy(_ s: String?) { js("window.opBusy(" + lit(s ?? "") + ")") }

  func choose(_ what: String) -> String? {
    let p = NSOpenPanel()
    p.canChooseFiles = true
    p.canChooseDirectories = false
    p.allowsMultipleSelection = false
    p.treatsFilePackagesAsDirectories = false
    if what == "ca" {
      p.message = "选择这家网关入口的 CA 证书（entry-ca.crt）"
      let types = ["crt", "pem", "cer"].compactMap { UTType(filenameExtension: $0) }
      if !types.isEmpty { p.allowedContentTypes = types }
    } else {
      p.message = "选择这家客户的 TDHarness 安装包（TDHarness.dmg、.zip 或 TDHarness.app）"
      p.allowedContentTypes = [.applicationBundle, .zip, .diskImage]
    }
    return p.runModal() == .OK ? p.url?.path : nil
  }

  func pick(_ what: String) {
    guard !busy, let path = choose(what) else { return }
    js("window.opPicked(" + lit(what) + "," + lit(path) + ")")
  }

  func add(name: String, entry: String, pack: String, ca: String) {
    guard !busy else { return }
    if name.isEmpty || name.count > 40 { return error("请填客户名称（40 个字以内）。") }
    if !Op.ipv4OK(entry) { return error("入口地址请填这家网关入口的 IPv4 地址，例如 203.0.113.10。") }
    if pack.isEmpty { return error("请选择这家的 TDHarness 安装包。") }
    if !Op.caOK(ca) { return error("请选择这家网关入口的 CA 证书（PEM 格式，开头是 BEGIN CERTIFICATE）。") }
    let store = Op.load()
    if store.sites.contains(where: { $0.name == name }) { return error("已经有叫「\(name)」的客户了。") }
    guard let port = Op.freePort(store) else { return error("客户太多了（最多 49 家）。") }
    let id = "c-" + String(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(8)).lowercased()
    busy = true
    setBusy("正在导入「\(name)」的安装包，几百 MB，要一会儿…")
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let fm = FileManager.default
        try fm.createDirectory(atPath: Op.slot(id), withIntermediateDirectories: true)
        let host = try Op.importPack(pack, into: Op.pack(id))
        try fm.copyItem(atPath: ca, toPath: Op.ca(id))
        try fm.createDirectory(atPath: Op.home(id), withIntermediateDirectories: true)
        var now = Op.load()
        now.sites.append(OpSite(id: id, name: name, entry: entry, host: host, port: port, added: Op.now(), last: nil))
        try Op.save(now)
        DispatchQueue.main.async {
          self.busy = false
          self.setBusy(nil)
          self.js("window.opAdded()")
          self.render()
        }
      } catch {
        try? FileManager.default.removeItem(atPath: Op.slot(id))
        let why = (error as? Op.Fail)?.why ?? error.localizedDescription
        DispatchQueue.main.async {
          self.busy = false
          self.setBusy(nil)
          self.error(why)
        }
      }
    }
  }

  func repack(_ id: String) {
    guard !busy, Op.idOK(id), let s = Op.load().sites.first(where: { $0.id == id }) else { return }
    guard let path = choose("pack") else { return }
    busy = true
    setBusy("正在换「\(s.name)」的安装包…")
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let host = try Op.importPack(path, into: Op.pack(id), sameAs: Op.pack(id))
        var now = Op.load()
        if let i = now.sites.firstIndex(where: { $0.id == id }) { now.sites[i].host = host }
        try Op.save(now)
        DispatchQueue.main.async {
          self.busy = false
          self.setBusy(nil)
          self.render()
        }
      } catch {
        let why = (error as? Op.Fail)?.why ?? error.localizedDescription
        DispatchQueue.main.async {
          self.busy = false
          self.setBusy(nil)
          self.error(why)
        }
      }
    }
  }

  func remove(_ id: String) {
    guard !busy, Op.idOK(id), let s = Op.load().sites.first(where: { $0.id == id }), let win = app?.window else { return }
    let a = NSAlert()
    a.messageText = "删除客户「\(s.name)」？"
    a.informativeText = "本机这家的安装包和登录状态会移到废纸篓。客户服务器上的东西不受影响，以后可以重新添加。"
    a.alertStyle = .warning
    a.addButton(withTitle: "删除")
    a.addButton(withTitle: "取消")
    a.beginSheetModal(for: win) { r in
      guard r == .alertFirstButtonReturn else { return }
      var now = Op.load()
      now.sites.removeAll { $0.id == id }
      do {
        try Op.save(now)
        try FileManager.default.trashItem(at: URL(fileURLWithPath: Op.slot(id)), resultingItemURL: nil)
      } catch {
        self.error("删除没有完成：" + error.localizedDescription)
      }
      self.render()
    }
  }

  func open(_ id: String) {
    guard !busy, let app = app else { return }
    var store = Op.load()
    guard let i = store.sites.firstIndex(where: { $0.id == id }) else { return }
    guard FileManager.default.fileExists(atPath: (Op.pack(id) as NSString).appendingPathComponent("start.command")),
          Op.caOK(Op.ca(id)) else {
      return error("这家的安装包或入口证书不见了，请删掉这家重新添加。")
    }
    store.sites[i].last = Op.now()
    try? Op.save(store)
    app.operatorOpen(store.sites[i])
  }
}

extension App {
  func operatorPick() {
    window.title = "TDH 运营版 · 选择客户"
    status.isHidden = true
    let cfg = WKWebViewConfiguration()
    let bridge = OperatorBridge(app: self)
    cfg.userContentController.add(bridge, name: "op")
    let w = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
    w.autoresizingMask = [.width, .height]
    w.setValue(false, forKey: "drawsBackground")
    window.contentView?.addSubview(w)
    window.makeFirstResponder(w)
    w.loadHTMLString(operatorPage, baseURL: nil)
    picker = w
    pickerBridge = bridge
  }

  func operatorOpen(_ s: OpSite) {
    deskRoot = Op.pack(s.id)
    deskHome = Op.home(s.id)
    try? FileManager.default.createDirectory(atPath: deskHome, withIntermediateDirectories: true)
    Desk.port = UInt16(s.port)
    deskEnv = [
      "HOME": deskHome,
      "TDH_SITE_ADDR": s.entry,
      "TDH_ENTRY_CA": Op.ca(s.id),
      "TDH_SERVER_DESK": "1",
      "TDH_TUNNEL": "0",
      "TDH_UPDATE_CHECK": "0",
      "TDH_SHARE": "0",
      "TDH_DESK_PORT": String(s.port),
    ]
    window.title = "TDH 运营版 · " + s.name
    picker?.configuration.userContentController.removeScriptMessageHandler(forName: "op")
    picker?.removeFromSuperview()
    picker = nil
    pickerBridge = nil
    startDesk()
  }

  @objc func operatorSwitch(_ sender: Any?) {
    operatorRelaunch()
  }

  func operatorRelaunch() {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/bin/sh")
    task.arguments = ["-c", "sleep 1; /usr/bin/open -n \"$0\"", Bundle.main.bundleURL.path]
    try? task.run()
    NSApp.terminate(nil)
  }
}

func operatorMenu(_ menu: NSMenu) {
  let item = NSMenuItem(title: "切换客户…", action: #selector(App.operatorSwitch(_:)), keyEquivalent: "k")
  item.keyEquivalentModifierMask = [.command, .shift]
  menu.addItem(item)
  menu.addItem(NSMenuItem.separator())
}

let operatorPage = #"""
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<style>
:root { color-scheme: light dark; --bg: #f0f0ef; --card: #ffffff; --ink: #1d1d1f; --mute: #6e6e73; --line: #e2e2e0; --btn: #1d1d1f; --btnink: #ffffff; --bad: #c0392b; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #161618; --card: #222225; --ink: #f2f2f2; --mute: #9a9aa0; --line: #333337; --btn: #f2f2f2; --btnink: #161618; --bad: #ff6b5b; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 -apple-system, "PingFang SC", sans-serif; }
main { max-width: 720px; margin: 0 auto; padding: 48px 24px; }
h1 { font-size: 24px; font-weight: 600; margin: 0 0 4px; }
.sub { color: var(--mute); margin: 0 0 28px; }
.site { display: flex; align-items: center; gap: 16px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; margin-bottom: 10px; cursor: default; }
.site:hover { border-color: var(--mute); }
.site .who { flex: 1; min-width: 0; }
.site .name { font-size: 17px; font-weight: 600; }
.site .meta { color: var(--mute); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button { font: inherit; border-radius: 8px; padding: 6px 14px; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; }
button.go { background: var(--btn); color: var(--btnink); border-color: var(--btn); font-weight: 600; padding: 7px 20px; }
button.link { border: none; color: var(--mute); padding: 6px 8px; }
button:disabled { opacity: .45; cursor: default; }
.empty { color: var(--mute); padding: 24px 0; }
.add { margin-top: 24px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px; display: none; }
.add.on { display: block; }
.row { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
.row label { width: 96px; color: var(--mute); flex: none; }
.row input { flex: 1; font: inherit; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); }
.row .file { flex: 1; color: var(--mute); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hint { color: var(--mute); font-size: 12px; margin: -4px 0 12px 106px; }
.err { color: var(--bad); min-height: 20px; margin-top: 12px; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
#busy { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: none; align-items: center; justify-content: center; }
#busy.on { display: flex; }
#busy div { background: var(--card); color: var(--ink); padding: 18px 24px; border-radius: 12px; }
</style>
</head>
<body>
<main>
  <h1>选择客户</h1>
  <p class="sub">进入哪一家的 TDH。进去以后就是那家服务器上的 TDH；换一家请用菜单「切换客户」（⇧⌘K）。</p>
  <div id="list"></div>
  <div class="bar">
    <button id="show-add">＋ 添加客户</button>
  </div>
  <div class="add" id="add">
    <div class="row"><label>客户名称</label><input id="name" maxlength="40" placeholder="例如：某某工厂"></div>
    <div class="row"><label>网关入口</label><input id="entry" placeholder="入口的 IPv4 地址，例如 203.0.113.10"></div>
    <div class="hint">这家云服务器上网关入口的公网地址（端口和这家服务器一样）。</div>
    <div class="row"><label>安装包</label><span class="file" id="pack-name">还没选</span><button data-pick="pack">选择…</button></div>
    <div class="hint">这家下载页的 TDHarness.dmg 或 .zip，或装好的 TDHarness.app。</div>
    <div class="row"><label>入口证书</label><span class="file" id="ca-name">还没选</span><button data-pick="ca">选择…</button></div>
    <div class="hint">这家服务器上的 D:\dsh\runtime\entry-ca\entry-ca.crt。</div>
    <div class="bar"><button class="link" id="cancel">取消</button><button class="go" id="do-add">添加</button></div>
  </div>
  <div class="err" id="err"></div>
</main>
<div id="busy"><div id="busy-text"></div></div>
<script>
const post = (o) => window.webkit.messageHandlers.op.postMessage(o);
const $ = (id) => document.getElementById(id);
const picked = { pack: "", ca: "" };
function when(iso) {
  if (!iso) return "还没进过";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return "上次 " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}
window.opRender = (list) => {
  const box = $("list");
  box.textContent = "";
  if (!list.length) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "还没有客户。点「添加客户」，填这家的网关入口，选这家的安装包和入口证书。";
    box.appendChild(e);
    $("add").classList.add("on");
    return;
  }
  for (const s of list) {
    const row = document.createElement("div");
    row.className = "site";
    const who = document.createElement("div");
    who.className = "who";
    const n = document.createElement("div");
    n.className = "name";
    n.textContent = s.name;
    const m = document.createElement("div");
    m.className = "meta";
    m.textContent = s.host + " · 入口 " + s.entry + " · " + when(s.last);
    who.append(n, m);
    const go = document.createElement("button");
    go.className = "go";
    go.textContent = "进入";
    go.disabled = !s.ready;
    go.onclick = () => post({ act: "open", id: s.id });
    const re = document.createElement("button");
    re.className = "link";
    re.textContent = "换安装包";
    re.onclick = () => post({ act: "repack", id: s.id });
    const rm = document.createElement("button");
    rm.className = "link";
    rm.textContent = "删除";
    rm.onclick = () => post({ act: "remove", id: s.id });
    row.ondblclick = () => { if (s.ready) post({ act: "open", id: s.id }); };
    row.append(who, re, rm, go);
    box.appendChild(row);
  }
};
window.opPicked = (what, path) => {
  picked[what] = path;
  $(what + "-name").textContent = path.split("/").pop();
};
window.opError = (msg) => { $("err").textContent = msg; };
window.opBusy = (msg) => {
  $("busy-text").textContent = msg;
  $("busy").classList.toggle("on", !!msg);
  if (msg) $("err").textContent = "";
};
window.opAdded = () => {
  $("name").value = "";
  $("entry").value = "";
  picked.pack = picked.ca = "";
  $("pack-name").textContent = $("ca-name").textContent = "还没选";
  $("add").classList.remove("on");
};
$("show-add").onclick = () => { $("add").classList.add("on"); $("name").focus(); };
$("cancel").onclick = () => { $("add").classList.remove("on"); $("err").textContent = ""; };
for (const b of document.querySelectorAll("[data-pick]")) b.onclick = () => post({ act: "pick", what: b.dataset.pick });
$("do-add").onclick = () => {
  $("err").textContent = "";
  post({ act: "add", name: $("name").value, entry: $("entry").value, pack: picked.pack, ca: picked.ca });
};
post({ act: "list" });
</script>
</body>
</html>
"""#
