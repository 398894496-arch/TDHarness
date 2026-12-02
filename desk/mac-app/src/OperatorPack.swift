import CryptoKit
import Darwin
import Foundation
import Security

// company-operator-entry-v1 / company-operator-update-v1：TDH 运营版每家客户的「格子」和格子里的包（只用 Foundation，
// 不碰界面；界面在 Operator.swift）。和 Operator.swift、CompanyDesk.release.swift 一起加 -D TDH_OPERATOR 编
// （scripts/build-operator-app.sh）；员工版不含这个文件。本机证明 scripts/prove-operator-update.sh 单独拿它编一个小程序实测。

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

  // var：本机证明（scripts/prove-operator-update.sh）把它指到临时目录；运营版里一直是这个值。
  static var base: String = {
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

  static func sitePort(_ start: String) -> Int? {
    guard let r = start.range(of: "LOGIN_URL=\"https://[A-Za-z0-9.-]+:[0-9]+/company/login\"", options: .regularExpression),
          let c = start[r].range(of: ":[0-9]+/", options: .regularExpression) else { return nil }
    return Int(start[r][c].dropFirst().dropLast())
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

// company-operator-update-v1（用户 2026-12-02：「客户端更新以后 我的运营版也会自动更新！」）：每家格子里的包跟着那家服务器走，
// 不用再手动「换安装包」。
//
// 进了一家、登录好以后（之后每 6 小时一次），在后台经那家的网关入口问服务器工作台要发版的 version.json 和 version.sig
// （/desk-hub/_hub/pack/，server/desk_hub.js；凭这次登录的令牌，只给在 desk-hub-users.json 里的人。入口本来就放行
// /desk-hub/，下载目录 /client/ 照旧不开到公网）：
//   - 证书：和登录、中转一样，只认格子里包的公司根证书和这家的入口 CA，证书上的名字必须是站点名；不走系统代理；
//   - 签名：用格子里现有的包带的 pack-sign.pub 验 version.sig，和员工一键更新的 pack-verify.js 同一套（Ed25519，签的是
//     version.json 原文）。没有公钥、签名不对，都不换；
//   - mac 那一行的 mark 和格子里 pack/BUILD.json 的一样就什么都不做。不一样就下载 CompanyDesk-mac.zip，大小和 sha256
//     必须是签名里写的；再按「换安装包」的规矩导入（Op.importPack：得是运营版能用的包，公司根证书和旧包一样），包里的
//     mark 必须是签名里那个，最后才放到 pack.next。
// 下次进这家时（这家的程序都还没启动），pack.next 和 pack 一步对调（renamex_np RENAME_SWAP），旧包删掉，再启动。正在用的
// 包从不在运行中被改。哪一步不对都只是这次不换，原来的包照用；每次的结果记在格子里的 update.log。
enum OpUpdate {
  static func next(_ id: String) -> String { (Op.slot(id) as NSString).appendingPathComponent("pack.next") }
  static func work(_ id: String) -> String { (Op.slot(id) as NSString).appendingPathComponent("update") }
  static func logPath(_ id: String) -> String { (Op.slot(id) as NSString).appendingPathComponent("update.log") }
  static let zipName = "CompanyDesk-mac.zip"

  static func note(_ id: String, _ line: String) {
    let p = logPath(id)
    let fm = FileManager.default
    if let a = try? fm.attributesOfItem(atPath: p), let n = a[.size] as? Int, n > 256 * 1024 { try? fm.removeItem(atPath: p) }
    if !fm.fileExists(atPath: p) { fm.createFile(atPath: p, contents: nil) }
    guard let h = FileHandle(forWritingAtPath: p) else { return }
    defer { try? h.close() }
    _ = try? h.seekToEnd()
    h.write(Data((Op.now() + " " + line + "\n").utf8))
  }

  static func hex(_ s: String, _ n: Int) -> Bool { s.range(of: "^[0-9a-f]{\(n)}$", options: .regularExpression) != nil }

  // 包的版本标记（BUILD.json 的 mark，发版时 publish-site-update.ps1 写进 version.json 的就是它）；读不出是 ""。
  static func mark(_ pack: String) -> String {
    guard let d = FileManager.default.contents(atPath: (pack as NSString).appendingPathComponent("BUILD.json")),
          let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
          let m = j["mark"] as? String, hex(m, 32) else { return "" }
    return m
  }

  // 下好、校验过、等着换上的那份包的标记；没有是 ""。
  static func staged(_ id: String) -> String {
    let nx = next(id)
    guard FileManager.default.fileExists(atPath: (nx as NSString).appendingPathComponent("start.command")) else { return "" }
    return mark(nx)
  }

  // 进这家之前调用：有下好的新包就一步换上。换了返回 true。
  @discardableResult
  static func applyStaged(_ id: String) -> Bool {
    let fm = FileManager.default
    let nx = next(id), cur = Op.pack(id)
    guard fm.fileExists(atPath: nx) else { return false }
    let new = staged(id)
    if new.isEmpty {
      try? fm.removeItem(atPath: nx)
      note(id, "OPUPDATE_APPLY=skip-incomplete")
      return false
    }
    let old = mark(cur)
    if fm.fileExists(atPath: cur) {
      guard renamex_np(nx, cur, UInt32(RENAME_SWAP)) == 0 else {
        note(id, "OPUPDATE_APPLY=fail-swap errno=\(errno)")
        return false
      }
      // 换下来的旧包（现在在 pack.next）先改名让开，再在后台删：几万个文件，不让「进入」等它。
      let gone = (Op.slot(id) as NSString).appendingPathComponent("pack.old-" + UUID().uuidString.prefix(8).lowercased())
      if (try? fm.moveItem(atPath: nx, toPath: gone)) != nil {
        DispatchQueue.global(qos: .utility).async { try? FileManager.default.removeItem(atPath: gone) }
      } else {
        try? fm.removeItem(atPath: nx)
      }
    } else {
      do { try fm.moveItem(atPath: nx, toPath: cur) } catch {
        note(id, "OPUPDATE_APPLY=fail-move")
        return false
      }
    }
    note(id, "OPUPDATE_APPLIED=\(new) from=\(old.isEmpty ? "-" : old)")
    return true
  }

  // 只认这家包里的公司根证书和入口 CA，名字必须是站点名（和登录 mac-company-login.js、中转 desk-hub-relay.js、手机 App 一样）。
  final class Pinned: NSObject, URLSessionDelegate {
    let host: String
    let anchors: [SecCertificate]
    init(host: String, anchors: [SecCertificate]) {
      self.host = host
      self.anchors = anchors
    }
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
      guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
            let trust = challenge.protectionSpace.serverTrust else {
        completionHandler(.performDefaultHandling, nil)
        return
      }
      // 拨的是入口的 IP，校验的是证书上的站点名。
      SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, host as CFString))
      SecTrustSetAnchorCertificates(trust, anchors as CFArray)
      SecTrustSetAnchorCertificatesOnly(trust, true)
      var err: CFError?
      if !anchors.isEmpty && SecTrustEvaluateWithError(trust, &err) {
        completionHandler(.useCredential, URLCredential(trust: trust))
      } else {
        completionHandler(.cancelAuthenticationChallenge, nil)
      }
    }
  }

  static func certs(_ path: String) -> [SecCertificate] {
    guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return [] }
    var out: [SecCertificate] = []
    for part in text.components(separatedBy: "-----BEGIN CERTIFICATE-----").dropFirst() {
      guard let end = part.range(of: "-----END CERTIFICATE-----") else { continue }
      let b64 = part[..<end.lowerBound].components(separatedBy: .whitespacesAndNewlines).joined()
      if let der = Data(base64Encoded: b64), let c = SecCertificateCreateWithData(nil, der as CFData) { out.append(c) }
    }
    return out
  }

  // pack-sign.pub：Node 导出的 Ed25519 公钥（SPKI PEM，44 字节：固定的 12 字节开头 + 32 字节公钥）。
  static func signKey(_ path: String) -> Curve25519.Signing.PublicKey? {
    guard let text = try? String(contentsOfFile: path, encoding: .utf8),
          let a = text.range(of: "-----BEGIN PUBLIC KEY-----"), let b = text.range(of: "-----END PUBLIC KEY-----"),
          a.upperBound <= b.lowerBound else { return nil }
    let b64 = text[a.upperBound..<b.lowerBound].components(separatedBy: .whitespacesAndNewlines).joined()
    let spki: [UInt8] = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]
    guard let der = Data(base64Encoded: b64), der.count == 44, Array(der.prefix(12)) == spki else { return nil }
    return try? Curve25519.Signing.PublicKey(rawRepresentation: der.suffix(32))
  }

  static func sha256(_ path: String) -> String {
    guard let h = FileHandle(forReadingAtPath: path) else { return "" }
    defer { try? h.close() }
    var hasher = SHA256()
    while true {
      let chunk: Data = autoreleasepool { h.readData(ofLength: 1 << 20) }
      if chunk.isEmpty { break }
      hasher.update(data: chunk)
    }
    return hasher.finalize().map { String(format: "%02x", $0) }.joined()
  }

  static func session(host: String, anchors: [SecCertificate]) -> URLSession {
    let cfg = URLSessionConfiguration.ephemeral
    cfg.timeoutIntervalForRequest = 60
    cfg.timeoutIntervalForResource = 3 * 3600
    cfg.urlCache = nil
    cfg.httpCookieStorage = nil
    cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
    // 和登录、中转（Node，直连）走同一条路，不经系统代理。
    cfg.connectionProxyDictionary = [
      kCFNetworkProxiesHTTPEnable as String: false,
      kCFNetworkProxiesHTTPSEnable as String: false,
      kCFNetworkProxiesSOCKSEnable as String: false,
      kCFNetworkProxiesProxyAutoConfigEnable as String: false,
    ]
    return URLSession(configuration: cfg, delegate: Pinned(host: host, anchors: anchors), delegateQueue: nil)
  }

  final class Box<T> { var v: T; init(_ v: T) { self.v = v } }

  static func request(_ url: URL, _ token: String) -> URLRequest {
    var req = URLRequest(url: url)
    req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    req.setValue("no-store", forHTTPHeaderField: "Cache-Control")
    return req
  }

  static func get(_ s: URLSession, _ url: URL, _ token: String) -> (Int, Data, String) {
    let out = Box<(Int, Data, String)>((0, Data(), ""))
    let done = DispatchSemaphore(value: 0)
    s.dataTask(with: request(url, token)) { d, r, _ in
      let h = r as? HTTPURLResponse
      out.v = (h?.statusCode ?? 0, d ?? Data(), h?.mimeType ?? "")
      done.signal()
    }.resume()
    done.wait()
    return out.v
  }

  static func download(_ s: URLSession, _ url: URL, _ token: String, to dest: String) -> Int {
    let code = Box(0)
    let done = DispatchSemaphore(value: 0)
    s.downloadTask(with: request(url, token)) { tmp, r, _ in
      code.v = (r as? HTTPURLResponse)?.statusCode ?? 0
      if code.v == 200, let tmp = tmp {
        try? FileManager.default.removeItem(atPath: dest)
        if (try? FileManager.default.moveItem(at: tmp, to: URL(fileURLWithPath: dest))) == nil { code.v = -2 }
      }
      done.signal()
    }.resume()
    done.wait()
    return code.v
  }

  // 查一次、有新版就下载校验后放到 pack.next。在后台线程调用；返回的一行也记进 update.log。
  @discardableResult
  static func check(_ s: OpSite) -> String {
    let r = checkOnce(s)
    note(s.id, r)
    return r
  }

  static func checkOnce(_ s: OpSite) -> String {
    let fm = FileManager.default
    let id = s.id
    let cur = Op.pack(id), nx = next(id), wk = work(id), tmpNext = next(id) + ".tmp"
    // 上次没做完的（换客户、退出时正在下载）先清掉。
    for p in [wk, tmpNext, tmpNext + ".new"] { try? fm.removeItem(atPath: p) }
    for n in (try? fm.contentsOfDirectory(atPath: Op.slot(id))) ?? [] where n.hasPrefix("pack.old-") {
      try? fm.removeItem(atPath: (Op.slot(id) as NSString).appendingPathComponent(n))
    }
    let tokPath = (Op.home(id) as NSString).appendingPathComponent(".dsh-company-rc8/gw.token")
    let token = ((try? String(contentsOfFile: tokPath, encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard token.range(of: "^[A-Za-z0-9._~+/=-]{8,400}$", options: .regularExpression) != nil else { return "OPUPDATE=skip-no-token" }
    guard let key = signKey((cur as NSString).appendingPathComponent("pack-sign.pub")) else { return "OPUPDATE=skip-no-sign-key" }
    let company = certs((cur as NSString).appendingPathComponent("company-ca.crt")), entry = certs(Op.ca(id))
    guard !company.isEmpty, !entry.isEmpty else { return "OPUPDATE=skip-no-ca" }
    guard let start = try? String(contentsOfFile: (cur as NSString).appendingPathComponent("start.command"), encoding: .utf8),
          let host = Op.siteHost(start), let port = Op.sitePort(start), Op.ipv4OK(s.entry),
          let verURL = URL(string: "https://\(s.entry):\(port)/desk-hub/_hub/pack/version.json"),
          let sigURL = URL(string: "https://\(s.entry):\(port)/desk-hub/_hub/pack/version.sig"),
          let zipURL = URL(string: "https://\(s.entry):\(port)/desk-hub/_hub/pack/" + zipName) else { return "OPUPDATE=skip-no-site" }
    let local = mark(cur)
    let net = session(host: host, anchors: company + entry)
    defer { net.invalidateAndCancel() }

    let (c1, ver, type) = get(net, verURL, token)
    // 0：连不上或证书对不上；401/403：登录过期或不在工作台名单里；404：那家还没发过 Mac 包。
    guard c1 == 200 else { return "OPUPDATE=skip-version-http-\(c1)" }
    // 那家服务器还是旧版：工作台没有这条路，请求落到这个人的工作台里，回的不是发版的 version.json。
    guard type == "application/json" else { return "OPUPDATE=skip-not-served type=\(type.isEmpty ? "-" : type)" }
    let (c2, sigBody, _) = get(net, sigURL, token)
    guard c2 == 200 else { return "OPUPDATE=skip-sig-http-\(c2)" }
    let sigText = (String(data: sigBody, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard let sig = Data(base64Encoded: sigText), key.isValidSignature(sig, for: ver) else { return "OPUPDATE=fail-signature" }
    guard let doc = try? JSONSerialization.jsonObject(with: ver) as? [String: Any], let row = doc["mac"] as? [String: Any],
          let want = row["mark"] as? String, hex(want, 32), let sha = row["sha256"] as? String, hex(sha, 64),
          (row["file"] as? String ?? zipName) == zipName else { return "OPUPDATE=fail-version-row" }
    let bytes = (row["bytes"] as? NSNumber)?.int64Value ?? 0

    if want == local {
      if fm.fileExists(atPath: nx) { try? fm.removeItem(atPath: nx) }
      return "OPUPDATE=up-to-date mark=\(want)"
    }
    if staged(id) == want { return "OPUPDATE=staged mark=\(want) already=1" }
    try? fm.createDirectory(atPath: wk, withIntermediateDirectories: true)
    defer { try? fm.removeItem(atPath: wk) }
    let zip = (wk as NSString).appendingPathComponent(zipName)
    let c3 = download(net, zipURL, token, to: zip)
    guard c3 == 200 else { return "OPUPDATE=skip-zip-http-\(c3)" }
    let size = ((try? fm.attributesOfItem(atPath: zip))?[.size] as? NSNumber)?.int64Value ?? -1
    guard bytes <= 0 || size == bytes else { return "OPUPDATE=fail-zip-size got=\(size) want=\(bytes)" }
    guard sha256(zip) == sha else { return "OPUPDATE=fail-zip-sha256" }
    do {
      _ = try Op.importPack(zip, into: tmpNext, sameAs: cur)
    } catch {
      try? fm.removeItem(atPath: tmpNext)
      return "OPUPDATE=fail-import " + ((error as? Op.Fail)?.why ?? error.localizedDescription)
    }
    guard mark(tmpNext) == want else {
      try? fm.removeItem(atPath: tmpNext)
      return "OPUPDATE=fail-pack-mark"
    }
    try? fm.removeItem(atPath: nx)
    do { try fm.moveItem(atPath: tmpNext, toPath: nx) } catch {
      try? fm.removeItem(atPath: tmpNext)
      return "OPUPDATE=fail-stage"
    }
    return "OPUPDATE=staged mark=\(want) from=\(local.isEmpty ? "-" : local)"
  }
}
