// company-phone-bind-v1 proof, the iPhone's side: mobile/ios/TDH/Cells.swift built with this file (swiftc) and run
// against scripts/phone-cells/servers.py (real TLS servers). scripts/prove-phone-cells.sh runs it.
//   probe <ready.json>   prints IOS_CELLS_OK=1, or IOS_CELLS_FAIL <what> and exits 1
import Foundation
import CoreImage
import CoreGraphics

func fail(_ what: String) -> Never { print("IOS_CELLS_FAIL " + what); exit(1) }
func check(_ ok: Bool, _ what: String) { if !ok { fail(what) }; print("ok  ios: " + what) }

let ready = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))) as? [String: Any] ?? [:]
let port = ready["port"] as? [String: Int] ?? [:]
let a = ready["a"] as? [String: Any] ?? [:], b = ready["b"] as? [String: Any] ?? [:]
let dir = ready["dir"] as? String ?? ""
let linkA = a["link"] as? String ?? "", linkB = b["link"] as? String ?? ""
func auth(_ name: String) -> String { (try? String(contentsOfFile: dir + "/" + name + ".auth", encoding: .utf8)) ?? "" }
func url(_ name: String, _ path: String = "") -> URL { URL(string: "https://127.0.0.1:\(port[name] ?? 0)" + path)! }

/// A code like the server's, with some fields changed (a forged one).
func forged(_ link: String, _ change: (inout [String: Any]) -> Void) -> String {
    var d = String(link.dropFirst(BindTicket.prefix.count)).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while d.count % 4 != 0 { d += "=" }
    var j = (try? JSONSerialization.jsonObject(with: Data(base64Encoded: d)!)) as? [String: Any] ?? [:]
    change(&j)
    let raw = try! JSONSerialization.data(withJSONObject: j)
    return BindTicket.prefix + raw.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

final class MemSecrets: SecretStore {
    var d: [String: String] = [:]
    func get(_ key: String) -> String? { d[key] }
    func set(_ key: String, _ value: String) { d[key] = value }
    func delete(_ key: String) { d.removeValue(forKey: key) }
}

final class MemPrefs: KeyValueStore {
    var d: [String: Any] = [:]
    func object(forKey k: String) -> Any? { d[k] }
    func set(_ v: Any?, forKey k: String) { d[k] = v }
    func removeObject(forKey k: String) { d.removeValue(forKey: k) }
    func dictionaryRepresentation() -> [String: Any] { d }
}

func run() async {
    // ---- the code ----
    let tA = try! BindTicket.parse(linkA), tB = try! BindTicket.parse(linkB)
    check(tA.id == a["cell"] as? String && tB.id == b["cell"] as? String, "the cell id the phone computes is the server's")
    check(tA.host == tB.host && tA.id != tB.id, "two companies with the same host name are two cells (the root decides)")
    check(tA.ca == CellID.fingerprint(a["ca"] as? String ?? "") && tA.more_ca.count == 1, "the code holds the roots' fingerprints")
    for (bad, what) in [("tdh://bind?d=%%%", "not base64"), ("https://x/bind?d=e30", "not our link"),
                        (forged(linkA) { $0["v"] = 2 }, "another version"),
                        (forged(linkA) { $0["ca"] = "12" }, "a short fingerprint"),
                        (forged(linkA) { $0["addresses"] = ["http://127.0.0.1:1"] }, "plain http only"),
                        (forged(linkA) { $0["host"] = "Evil Host" }, "a host that is not a name")] {
        check((try? BindTicket.parse(bad)) == nil, "a code refused: " + what)
    }

    // ---- binding ----
    let siteA: CompanySite
    do { siteA = try await Bind.run(tA) } catch { fail("binding A: \(error)") }
    check(siteA.id == tA.id && siteA.name == "甲公司" && siteA.ca == a["ca"] as? String && siteA.more_ca?.count == 1,
          "A binds: its own roots, its name from its server")
    let siteB: CompanySite
    do { siteB = try await Bind.run(tB) } catch { fail("binding B: \(error)") }
    check(siteB.id == tB.id && siteB.name == "乙公司", "B binds")
    do {
        _ = try await Bind.run(try BindTicket.parse(forged(linkA) { $0["addresses"] = ["https://127.0.0.1:\(port["evil"]!)"] }))
        fail("a code pointing at an impostor (A's roots handed out, its own address, B's certificate) was bound")
    } catch let e as BindError { check(e == .notChecked, "a code pointing at an impostor that names itself is refused (its certificate is not A's)") }
    catch { fail("impostor: \(error)") }
    do {
        let viaRelay = try await Bind.run(try BindTicket.parse(forged(linkA) { $0["addresses"] = ["https://127.0.0.1:\(port["relay"]!)"] }))
        check(viaRelay == siteA && !viaRelay.addresses.contains { $0.contains(":\(port["relay"]!)") },
              "through an impostor relaying A's answer, the phone binds the real A (A's roots, A's addresses, none of the impostor's)")
    } catch { fail("relay: \(error)") }
    do {
        _ = try await Bind.run(try BindTicket.parse(forged(linkA) { $0["ca"] = tB.ca }))
        fail("a code with another root's fingerprint was bound")
    } catch let e as BindError { check(e == .fingerprint, "a code whose fingerprint is not the server's root is refused") }
    catch { fail("fingerprint: \(error)") }
    do {
        _ = try await Bind.run(try BindTicket.parse(forged(linkA) { $0["more_ca"] = [] }))
        fail("a code leaving out the entry root was bound")
    } catch let e as BindError { check(e == .fingerprint, "a code with another set of entry roots is refused") }
    catch { fail("entry set: \(error)") }
    do {
        _ = try await Bind.run(try BindTicket.parse(forged(linkA) { $0["port"] = 9443 }))
        fail("a code with another port was bound")
    } catch let e as BindError { check(e == .hostMismatch, "a code whose port is not the server's is refused") }
    catch { fail("port: \(error)") }

    // ---- each cell's requests only to its own server ----
    let la = Link(siteA), lb = Link(siteB)
    let ra = try? await la.postJSON("/company/ext/chat/diag", ["x": 1], token: "token-of-a")
    check(ra?.0 == 200 && auth("a").contains("Bearer token-of-a"), "A's request with A's token reaches A")
    let rb = try? await lb.postJSON("/company/ext/chat/diag", ["x": 1], token: "token-of-b")
    check(rb?.0 == 200 && auth("b").contains("Bearer token-of-b"), "B's request with B's token reaches B")
    do {
        _ = try await la.url("https://127.0.0.1:\(port["b"]!)/company/ext/chat/diag")
        fail("A's link built a URL for B's server")
    } catch NetError.elsewhere { check(true, "A's link will not even build a request for B's address") } catch { fail("elsewhere: \(error)") }
    var r = URLRequest(url: url("b", "/company/ext/chat/diag"))
    r.httpMethod = "POST"
    r.setValue("Bearer token-of-a", forHTTPHeaderField: "Authorization")
    do { _ = try await la.data(for: r); fail("A's link sent a request to B's address") } catch NetError.elsewhere {
        check(true, "A's link refuses a ready-made request for B's address")
    } catch { fail("data elsewhere: \(error)") }
    do { _ = try await la.session.data(for: r); fail("A's session finished a TLS handshake with B") } catch {
        check(true, "even past those checks, A's TLS check refuses B's server (same host name, other root)")
    }
    var r2 = URLRequest(url: url("wrong", "/x"))
    r2.setValue("Bearer token-of-a", forHTTPHeaderField: "Authorization")
    do { _ = try await la.session.data(for: r2); fail("A accepted a certificate of A's root for another name") } catch {
        check(true, "A's root but another name: refused")
    }
    var r3 = URLRequest(url: url("entry", "/company/login"))
    r3.setValue("Bearer token-of-a", forHTTPHeaderField: "Authorization")
    check((try? await la.session.data(for: r3)) != nil, "A's cloud entry (A's entry root) is A's")
    var r4 = URLRequest(url: url("entry", "/company/login"))
    r4.setValue("Bearer token-of-b", forHTTPHeaderField: "Authorization")
    check((try? await lb.session.data(for: r4)) == nil, "B refuses A's entry")
    var r5 = URLRequest(url: url("a", "/company/login"))
    r5.setValue("Bearer token-of-b", forHTTPHeaderField: "Authorization")
    check((try? await lb.session.data(for: r5)) == nil, "B's TLS check refuses A's server")
    let ws = lb.session.webSocketTask(with: URL(string: "wss://127.0.0.1:\(port["a"]!)/v0/channels")!)
    ws.resume()
    let wsOpened: Bool = await withCheckedContinuation { c in
        ws.sendPing { err in c.resume(returning: err == nil) }
    }
    ws.cancel()
    check(!wsOpened, "B's WebSocket to A's server does not open")
    check(!auth("b").contains("token-of-a") && !auth("wrong").contains("token-of") && !auth("evil").contains("token-of")
          && !auth("relay").contains("token-of"), "no token of A ever reached B, an impostor or the wrong-name server")
    check(!auth("a").contains("token-of-b") && !auth("entry").contains("token-of-b"), "no token of B ever reached A or A's entry")
    let found = await la.findServer()
    check(found.map { Link.sameOrigin($0, url("a")) || Link.sameOrigin($0, url("entry")) } == true, "A finds its own server")
    let abs = try? await la.url("https://\(siteA.host):8443/v0/file/s/x.jpg")
    check(abs.map { la.owns($0) } == true && abs?.path == "/v0/file/s/x.jpg", "an absolute URL naming A's own host goes to A's address")

    // ---- what is kept, per cell ----
    let sec = MemSecrets(), pre = MemPrefs()
    let va = CellVault(siteA.id, sec), vb = CellVault(siteB.id, sec)
    va.set("remember.token", "remember-a")
    let devA = va.deviceId
    check(vb.get("remember.token") == nil && vb.deviceId != devA, "B sees nothing of A's sign-in, and has its own device id")
    vb.set("remember.token", "remember-b")
    check(va.get("remember.token") == "remember-a" && vb.get("remember.token") == "remember-b", "the same name holds each cell's own value")
    check(Set(sec.d.keys.filter { $0.hasPrefix(CellKeys(id: siteA.id).prefix) }).isDisjoint(with: sec.d.keys.filter { $0.hasPrefix(CellKeys(id: siteB.id).prefix) }),
          "the two cells' keys never overlap")
    let pa = CellPrefs(siteA.id, pre), pb = CellPrefs(siteB.id, pre)
    pa.set(["grpX": 3], "tdhChatHidden.usrMe")
    check(pb.object("tdhChatHidden.usrMe") == nil, "A's saved chat state is not B's")
    check(CellKeys(id: siteA.id).webStore != CellKeys(id: siteB.id).webStore, "each cell has its own web storage")
    let file = URL(fileURLWithPath: dir + "/cells.json")
    let book = CellBook(file: file)
    book.put(siteA)
    book.put(siteB)
    book.activate(siteB.id)
    let again = CellBook(file: file)
    check(again.cells.map(\.id) == [siteA.id, siteB.id] && again.active?.id == siteB.id, "the cells and the one in front survive a restart")
    pb.set(true, "tdhRosterAvatar.me")
    again.remove(siteA.id, secrets: sec, prefs: pre)
    check(va.get("remember.token") == nil && sec.d.keys.allSatisfy { !$0.hasPrefix(CellKeys(id: siteA.id).prefix) }
          && pa.object("tdhChatHidden.usrMe") == nil, "removing A wipes everything of A")
    check(vb.get("remember.token") == "remember-b" && pb.object("tdhRosterAvatar.me") as? Bool == true && again.active?.id == siteB.id,
          "and nothing of B")

    // ---- the upgrade from the one-company app ----
    let siteJSON = try! JSONSerialization.data(withJSONObject: ["name": "TDH", "host": "tdharness.local", "port": 8443,
                                                                "addresses": ["tdharness.local"], "ca": a["ca"] as! String])
    let s1 = MemSecrets(), p1 = MemPrefs()
    s1.set("remember.token", "old-remember")
    s1.set("device.id", "ios-old-device")
    p1.set(["grpX": 2], forKey: "tdhChatHidden.usrMe")
    p1.set(true, forKey: "tdhAppearance")
    let up = CellBook(file: URL(fileURLWithPath: dir + "/up.json"))
    let legacy = up.adoptBundled(siteJSON, secrets: s1, prefs: p1)
    let lv = CellVault(legacy?.id ?? "", s1)
    check(legacy?.legacy == true && legacy?.id == tA.id && up.active?.id == legacy?.id, "upgrading: the installer's company becomes the first cell")
    check(lv.get("remember.token") == "old-remember" && lv.deviceId == "ios-old-device" && s1.get("remember.token") == nil,
          "its remembered sign-in and device id carry over (nobody signed out)")
    check(CellPrefs(legacy!.id, p1).object("tdhChatHidden.usrMe") != nil && p1.object(forKey: "tdhChatHidden.usrMe") == nil
          && p1.object(forKey: "tdhAppearance") as? Bool == true, "its saved chat state moves into the cell; the app's own settings stay")
    up.remove(legacy!.id, secrets: s1, prefs: p1)
    check(up.adoptBundled(siteJSON, secrets: s1, prefs: p1) == nil && up.cells.isEmpty, "once only: a company removed does not come back")
    let fresh = CellBook(file: URL(fileURLWithPath: dir + "/fresh.json"))
    check(fresh.adoptBundled(siteJSON, secrets: MemSecrets(), prefs: MemPrefs()) == nil && fresh.cells.isEmpty,
          "a fresh install of the shared app gets no company from the installer (it scans its own)")

    // ---- the QR code the server draws decodes to its link ----
    let rows = ready["qr"] as? [String] ?? []
    let n = rows.count, scale = 6, border = 4, side = (n + 2 * border) * scale
    var px = [UInt8](repeating: 255, count: side * side)
    for (y, row) in rows.enumerated() { for (x, c) in row.enumerated() where c == "1" {
        for dy in 0..<scale { for dx in 0..<scale { px[((y + border) * scale + dy) * side + (x + border) * scale + dx] = 0 } } } }
    let cg = CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(),
                     bitmapInfo: CGBitmapInfo(rawValue: 0), provider: CGDataProvider(data: Data(px) as CFData)!, decode: nil,
                     shouldInterpolate: false, intent: .defaultIntent)!
    let det = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
    let read = (det.features(in: CIImage(cgImage: cg)).first as? CIQRCodeFeature)?.messageString
    check(read == linkA, "the server's QR code reads back as its link (Core Image)")
    print("IOS_CELLS_OK=1")
}

let done = DispatchSemaphore(value: 0)
Task { await run(); done.signal() }
done.wait()
