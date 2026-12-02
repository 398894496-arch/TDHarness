import Cocoa
import UniformTypeIdentifiers
import WebKit

// company-operator-entry-v1：TDH 运营版（运营商和工程师用的 Mac 程序）的选客户页。
//
// 只和 CompanyDesk.release.swift、OperatorPack.swift 一起、加 -D TDH_OPERATOR 编（scripts/build-operator-app.sh）；员工版
// 不含这个文件。每家客户一个「格子」，在 ~/Library/Application Support/TDH运营/<id>/（OperatorPack.swift）：
//   pack/          那家服务器发的 Mac 包，原样（地址、公司根证书、品牌都是那家的）
//   home/          这家专用的家目录：登录、记住设备、日志都在这里，各家互不影响
//   entry-ca.crt   那家网关入口的 CA（入口的证书由它签；员工的电脑不认它，只有运营版和手机 App 认）
//   pack.next/     company-operator-update-v1：那家发了新版时在后台下好、校验过的新包，下次进这家时换上（update.log 记每次）
// sites.json 记名称、入口地址、本机端口。选好一家：外壳用那家的包启动，走服务器工作台，经那家的网关入口连：
// TDH_SITE_ADDR（入口地址）、TDH_ENTRY_CA（登录和中转都校验证书）、TDH_SERVER_DESK=1、TDH_TUNNEL=0、
// TDH_UPDATE_CHECK=0、TDH_SHARE=0（入口只放行登录、工作台和聊天：包里自己的查更新走 /client/，经入口不查；新版由运营版
// 自己经工作台取，OpUpdate）。同一时间只开一家；「切换客户」回到这页。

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
        "mark": String(OpUpdate.mark(Op.pack(s.id)).prefix(8)), "staged": !OpUpdate.staged(s.id).isEmpty,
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
        // 手动换上的包为准：之前在后台下好、还没换上的那份不要了。
        try? FileManager.default.removeItem(atPath: OpUpdate.next(id))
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
    // company-operator-update-v1：上次在这家时下好的新版包，这家的程序启动前换上。
    if OpUpdate.applyStaged(id),
       let start = try? String(contentsOfFile: (Op.pack(id) as NSString).appendingPathComponent("start.command"), encoding: .utf8),
       let host = Op.siteHost(start) {
      store.sites[i].host = host
    }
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
    opSite = s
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

  // company-operator-update-v1：工作台打开以后（已登录，有令牌）在后台查一次这家有没有新版包，之后每 30 分钟一次（原来 6 小时：
  // 客户那边发了版，运营版要等半天才看到，BIGDAY 2026-12-02）；有就下载、校验后放到 pack.next，下次进这家时换上（OpUpdate）。
  // 不弹窗，不打断正在用的这家。查的只是很小的 version.json，有新版才下载。
  func operatorWatchUpdates() {
    guard opSite != nil else { return }
    opUpdateTimer?.invalidate()
    // 晚一点再查：先让工作台的页面加载完，下载不和它抢带宽。
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.operatorCheckUpdate(tries: 20) }
    opUpdateTimer = Timer.scheduledTimer(withTimeInterval: 30 * 60, repeats: true) { [weak self] _ in self?.operatorCheckUpdate() }
  }

  func operatorCheckUpdate(tries: Int = 0) {
    // 进门后 15 秒还没登录好（没有令牌）：每 15 秒再看一次，别把这次进门的检查丢掉（原来要等下一轮定时）。
    if opSite != nil, !tokenPresent(), tries > 0 {
      DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.operatorCheckUpdate(tries: tries - 1) }
      return
    }
    guard let s = opSite, !opUpdating, tokenPresent() else { return }
    opUpdating = true
    DispatchQueue.global(qos: .utility).async {
      OpUpdate.check(s)
      DispatchQueue.main.async { self.opUpdating = false }
    }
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
.site .note { font-size: 12px; }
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
    m.textContent = s.host + " · 入口 " + s.entry + " · " + when(s.last) + (s.mark ? " · 客户端 " + s.mark : "");
    who.append(n, m);
    if (s.staged) {
      const t = document.createElement("div");
      t.className = "note";
      t.textContent = "这家发了新版客户端，已经下好，这次进入就换上";
      who.append(t);
    }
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
