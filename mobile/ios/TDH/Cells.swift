// company-phone-bind-v1: one app, several companies, each in a cell of its own — never mixed up.
//
// The user, 2026-12-02: 「手机端APP 怎么解决多公司用一个app的问题 一定不能登陆混乱」. A cell is one company's server:
// its host (the name in its certificate), its addresses, its own root (and its cloud entry's root). Everything the
// phone keeps for a company is kept under that cell's id (sign-in, device id, saved chat and desk state, the web
// views' storage), and every request of a cell goes through that cell's Link, whose certificate check accepts only
// that cell's roots and host: a cell's token can only ever reach its own server.
//
// A cell is bound by scanning the company's code (server/phone_bind.py): the code carries only fingerprints; the
// certificates are fetched from the server, checked against them, and the server is then asked again over the
// checked connection. A code whose fingerprints do not match what the server hands over is refused.
//
// This file has no UIKit in it: scripts/prove-phone-cells.sh builds it on a Mac with a probe and checks it against
// two real TLS servers.
import Foundation
import Security
import CryptoKit

enum NetError: LocalizedError {
    case offline
    case server(Int, String)
    /// A request of one cell for an address that is not that cell's own (never sent).
    case elsewhere

    var errorDescription: String? {
        switch self {
        case .offline: return "暂时连不上服务器，请检查网络后再试"
        case .server(let code, let hint): return hint.isEmpty ? "服务器出错了（\(code)）" : hint
        case .elsewhere: return "这个地址不是当前公司的服务器，没有发出"
        }
    }
}

// MARK: - A company on this phone

struct CompanySite: Codable, Equatable, Identifiable {
    var id: String
    var name: String
    var host: String
    var port: Int
    var addresses: [String]
    var ca: String
    var more_ca: [String]?
    /// The company's mark, base64 PNG (from its server, checked to be a small PNG).
    var logo: String?
    /// The installer's own company (Site.json), carried over at the upgrade with its sign-in.
    var legacy: Bool?

    /// The roots a server certificate of this cell may chain to: the company's, then its public entries'.
    var roots: [String] { [ca] + (more_ca ?? []) }

    /// Where to look for the server, in order: a bare host or address on the login port, an https URL as it is. A
    /// plain http address only for the installer's own company (a local test server in Site.json).
    var candidates: [URL] {
        addresses.compactMap { a -> URL? in
            if a.contains("://") {
                guard let u = URL(string: a), let s = u.scheme?.lowercased() else { return nil }
                return s == "https" || (s == "http" && legacy == true) ? u : nil
            }
            return URL(string: "https://\(a):\(port)")
        }
    }

    var logoData: Data? { logo.flatMap { Data(base64Encoded: $0) } }
}

enum CellID {
    static func der(_ pem: String) -> Data? {
        guard let a = pem.range(of: "-----BEGIN CERTIFICATE-----"),
              let b = pem.range(of: "-----END CERTIFICATE-----", range: a.upperBound..<pem.endIndex) else { return nil }
        return Data(base64Encoded: pem[a.upperBound..<b.lowerBound].components(separatedBy: .whitespacesAndNewlines).joined())
    }

    static func hex<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }

    /// SHA-256 of the certificate (DER), lowercase hex; "" when it is not one.
    static func fingerprint(_ pem: String) -> String {
        guard let d = der(pem), SecCertificateCreateWithData(nil, d as CFData) != nil else { return "" }
        return hex(SHA256.hash(data: d))
    }

    /// The cell's id: sha256(host + "\n" + root fingerprint), 24 hex digits (server/phone_bind.py cell_id).
    static func make(host: String, caFingerprint: String) -> String {
        String(hex(SHA256.hash(data: Data((host.lowercased() + "\n" + caFingerprint.lowercased()).utf8))).prefix(24))
    }

    static func certificate(_ pem: String) -> SecCertificate? {
        der(pem).flatMap { SecCertificateCreateWithData(nil, $0 as CFData) }
    }
}

/// What may come in a code or from a server.
enum BindRules {
    static func matches(_ s: String, _ re: String) -> Bool { s.range(of: re, options: .regularExpression) != nil }

    static func host(_ s: String) -> Bool { s.count <= 253 && matches(s, "^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$") }

    /// A host or address (with a port or not), or an https URL with nothing after the address.
    static func address(_ s: String) -> Bool {
        s.count <= 260 && (matches(s, "^[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?$") || matches(s, "^https://[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?/?$"))
    }

    static func fingerprint(_ s: String) -> Bool { matches(s, "^[0-9a-f]{64}$") }

    static func name(_ s: String) -> String {
        String(String(s.unicodeScalars.filter { $0.value >= 0x20 && $0.value != 0x7f }).trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
    }

    /// A small PNG (≤ 48 KB), as base64; nil otherwise.
    static func logo(_ b64: String?) -> String? {
        guard let b64, let d = Data(base64Encoded: b64), d.count <= 48 * 1024,
              d.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) else { return nil }
        return b64
    }
}

enum BindError: LocalizedError, Equatable {
    case notOurs, badCode, unreachable, fingerprint, hostMismatch, notChecked

    var errorDescription: String? {
        switch self {
        case .notOurs: return "这不是 TDH 的公司绑定码"
        case .badCode: return "绑定码读不出来，请重新扫"
        case .unreachable: return "连不上这家公司的服务器，请连上公司网络或稍后再试"
        case .fingerprint: return "服务器的证书和绑定码对不上，已拒绝绑定（二维码可能被换过）"
        case .hostMismatch: return "服务器说的地址和绑定码对不上，已拒绝绑定"
        case .notChecked: return "服务器的证书核对没通过，已拒绝绑定"
        }
    }
}

/// What a company's code carries (server/phone_bind.py ticket): where, and the fingerprints its roots must have.
struct BindTicket: Equatable {
    static let prefix = "tdh://bind?d="

    let name: String
    let host: String
    let port: Int
    let addresses: [String]
    let ca: String
    let more_ca: [String]

    var id: String { CellID.make(host: host, caFingerprint: ca) }

    static func parse(_ text: String) throws -> BindTicket {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.hasPrefix(prefix) else { throw BindError.notOurs }
        var d = String(t.dropFirst(prefix.count))
        if let cut = d.firstIndex(where: { $0 == "&" || $0 == "#" }) { d = String(d[..<cut]) }
        d = d.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while d.count % 4 != 0 { d += "=" }
        guard d.count <= 8192, let raw = Data(base64Encoded: d),
              let j = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any],
              (j["v"] as? Int) == 1,
              let host = j["host"] as? String, BindRules.host(host),
              let port = j["port"] as? Int, (1...65535).contains(port),
              let ca = j["ca"] as? String, BindRules.fingerprint(ca) else { throw BindError.badCode }
        let addresses = ((j["addresses"] as? [String]) ?? []).filter(BindRules.address).prefix(8)
        let more = (j["more_ca"] as? [String]) ?? []
        guard !addresses.isEmpty, more.count <= 4, more.allSatisfy(BindRules.fingerprint) else { throw BindError.badCode }
        return BindTicket(name: BindRules.name(j["name"] as? String ?? ""), host: host, port: port, addresses: Array(addresses),
                          ca: ca, more_ca: more)
    }
}

/// A server's answer at /company/login/phone-bind.
struct BindAnswer {
    let name: String
    let host: String
    let port: Int
    let addresses: [String]
    let ca: String
    let more_ca: [String]
    let logo: String?

    init?(_ j: [String: Any]) {
        guard (j["ok"] as? Bool) == true, let host = j["host"] as? String, let port = j["port"] as? Int,
              let ca = j["ca"] as? String else { return nil }
        name = j["name"] as? String ?? ""
        self.host = host
        self.port = port
        addresses = (j["addresses"] as? [String]) ?? []
        self.ca = ca
        more_ca = (j["more_ca"] as? [String]) ?? []
        logo = j["logo"] as? String
    }

    init?(data: Data) {
        guard let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
        self.init(j)
    }
}

enum Bind {
    /// The certificates a server handed over, against its code: the company root's fingerprint and every entry
    /// root's must be the code's (the same set, no more, no less), the host and port the code's. The cell that
    /// results: the code's host and port, the checked roots, the server's name, addresses and logo.
    static func check(_ t: BindTicket, _ a: BindAnswer) throws -> CompanySite {
        guard a.host.lowercased() == t.host, a.port == t.port else { throw BindError.hostMismatch }
        guard CellID.fingerprint(a.ca) == t.ca else { throw BindError.fingerprint }
        let more = a.more_ca.map(CellID.fingerprint)
        guard more.count == t.more_ca.count, Set(more) == Set(t.more_ca), !more.contains("") else { throw BindError.fingerprint }
        let addresses = Array(a.addresses.filter(BindRules.address).prefix(8))
        let name = BindRules.name(a.name)
        return CompanySite(id: t.id, name: name.isEmpty ? (t.name.isEmpty ? "TDH" : t.name) : name, host: t.host, port: t.port,
                           addresses: addresses.isEmpty ? t.addresses : addresses, ca: a.ca, more_ca: a.more_ca,
                           logo: BindRules.logo(a.logo), legacy: nil)
    }

    /// Binds the company a code names: its roots fetched (no trust yet: nothing is sent but the request), checked
    /// against the code, then the server asked again over a connection that only those roots and that host pass.
    static func run(_ t: BindTicket, timeout: TimeInterval = 8) async throws -> CompanySite {
        let open = URLSession(configuration: .ephemeral, delegate: OpenTrust(), delegateQueue: nil)
        defer { open.invalidateAndCancel() }
        let draft = CompanySite(id: t.id, name: t.name, host: t.host, port: t.port, addresses: t.addresses, ca: "", more_ca: nil)
        var refused: BindError?
        let found: CompanySite? = await withTaskGroup(of: Result<CompanySite, BindError>?.self) { g in
            for base in draft.candidates {
                g.addTask {
                    var r = URLRequest(url: base.appendingPathComponent("company/login/phone-bind"))
                    r.timeoutInterval = timeout
                    guard let (d, resp) = try? await open.data(for: r), (resp as? HTTPURLResponse)?.statusCode == 200,
                          let a = BindAnswer(data: d) else { return nil }
                    do { return .success(try check(t, a)) } catch { return .failure(error as? BindError ?? .fingerprint) }
                }
            }
            for await r in g {
                switch r {
                case .success(let s)?: g.cancelAll(); return s
                case .failure(let e)?: refused = refused ?? e
                case nil: break
                }
            }
            return nil
        }
        guard let first = found else { throw refused ?? BindError.unreachable }
        let link = Link(first)
        defer { link.close() }
        guard let (code, j) = try? await link.getJSON("/company/login/phone-bind", timeout: timeout), code == 200,
              let again = BindAnswer(j) else { throw BindError.notChecked }
        return try check(t, again)
    }
}

/// Accepts any certificate: only for fetching a server's roots to check them against a code (nothing else).
final class OpenTrust: NSObject, URLSessionDelegate {
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let t = challenge.protectionSpace.serverTrust {
            completionHandler(.useCredential, URLCredential(trust: t))
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }
}

// MARK: - The certificate check of a cell

/// A server certificate of a cell must chain to one of that cell's roots (only those, never the phone's own store)
/// and name that cell's host, whatever address was dialled (an IP through the tunnel has no name of its own).
struct CellTrust {
    let host: String
    let anchors: [SecCertificate]

    init(_ site: CompanySite) {
        host = site.host
        anchors = site.roots.compactMap(CellID.certificate)
    }

    func accepts(_ trust: SecTrust) -> Bool {
        guard !anchors.isEmpty else { return false }
        SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, host as CFString))
        SecTrustSetAnchorCertificates(trust, anchors as CFArray)
        SecTrustSetAnchorCertificatesOnly(trust, true)
        var err: CFError?
        return SecTrustEvaluateWithError(trust, &err)
    }
}

final class PinnedTrust: NSObject, URLSessionDelegate {
    let rule: CellTrust
    init(_ rule: CellTrust) { self.rule = rule }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        if rule.accepts(trust) {
            completionHandler(.useCredential, URLCredential(trust: trust))
        } else {
            #if DEBUG
            print("DEBUG_NET trust \(challenge.protectionSpace.host) refused for \(rule.host)")
            #endif
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }
}

// MARK: - The network of a cell

/// One cell's way to its server: its own sessions (its own certificate check), the address found for it, and
/// requests that can only go to that address. Made once per cell (Link.of), so a request knows its cell by the
/// Link it was made through, never by which company is in front.
final class Link: @unchecked Sendable {
    let site: CompanySite
    let session: URLSession
    /// Long-lived TLS streams (DeskRelay: the kernel's live connection stays open for hours), the same check.
    let streams: URLSession

    private let lock = NSLock()
    private var current: URL?
    private var searching: Task<URL?, Never>?

    init(_ site: CompanySite) {
        self.site = site
        let trust = PinnedTrust(CellTrust(site))
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 30
        c.timeoutIntervalForResource = 600
        c.httpCookieStorage = nil
        c.urlCache = nil
        c.urlCredentialStorage = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: c, delegate: trust, delegateQueue: nil)
        let s = URLSessionConfiguration.ephemeral
        s.timeoutIntervalForRequest = 24 * 3600
        s.timeoutIntervalForResource = 7 * 24 * 3600
        s.httpCookieStorage = nil
        s.urlCredentialStorage = nil
        streams = URLSession(configuration: s, delegate: trust, delegateQueue: nil)
    }

    // The one Link of each cell.
    private static let shared = NSLock()
    private static var links: [String: Link] = [:]

    static func of(_ site: CompanySite) -> Link {
        shared.withLock {
            if let l = links[site.id], l.site == site { return l }
            links[site.id]?.close()
            let l = Link(site)
            links[site.id] = l
            return l
        }
    }

    /// A cell removed: its Link ends (requests still on their way are cancelled).
    static func drop(_ id: String) {
        shared.withLock { links.removeValue(forKey: id)?.close() }
    }

    /// Another network: every cell looks for its server again.
    static func forgetAll() {
        for l in shared.withLock({ Array(links.values) }) { l.forget() }
    }

    func close() {
        session.invalidateAndCancel()
        streams.invalidateAndCancel()
    }

    var base: URL? { lock.withLock { current } }

    /// The address found is for the network it was found on: any change of network, or a failed request, makes the
    /// next one look again.
    func forget() { lock.withLock { current = nil } }

    /// The address that answers first (any HTTP answer at all), all of the cell's tried at once; one search at a time
    /// (a page opens dozens of requests; each searching on its own flooded the cloud entry's sign-in limit).
    @discardableResult
    func findServer() async -> URL? {
        let t: Task<URL?, Never> = lock.withLock {
            if let s = searching { return s }
            let s = Task { await search() }
            searching = s
            return s
        }
        let got = await t.value
        lock.withLock { if searching == t { searching = nil } }
        return got
    }

    private func search() async -> URL? {
        if let b = base, await answers(b) { return b }
        let found = await withTaskGroup(of: URL?.self) { g -> URL? in
            for u in site.candidates { g.addTask { await self.answers(u) ? u : nil } }
            for await r in g { if let u = r { g.cancelAll(); return u } }
            return nil
        }
        lock.withLock { current = found }
        return found
    }

    private func answers(_ base: URL) async -> Bool {
        var r = URLRequest(url: base.appendingPathComponent("company/login"))
        r.timeoutInterval = 4
        do {
            let (_, resp) = try await session.data(for: r)
            return resp is HTTPURLResponse
        } catch {
            #if DEBUG
            print("DEBUG_NET probe \(base.host ?? "") failed \(error)")
            #endif
            return false
        }
    }

    /// Whether `u` is one of this cell's own server addresses (scheme, host and port).
    func owns(_ u: URL) -> Bool {
        let roots = site.candidates + [base].compactMap { $0 }
        return roots.contains { Self.sameOrigin($0, u) }
    }

    static func sameOrigin(_ a: URL, _ b: URL) -> Bool {
        func port(_ u: URL) -> Int { u.port ?? (u.scheme?.lowercased() == "http" ? 80 : 443) }
        return a.scheme?.lowercased() == b.scheme?.lowercased() && a.host?.lowercased() == b.host?.lowercased() && port(a) == port(b)
    }

    /// `path` on this cell's server. An absolute URL naming one of this cell's own addresses (or its host) is taken
    /// to the address found now; any other address (a link in a message, say) is refused before anything is sent.
    func url(_ path: String) async throws -> URL {
        var b = base
        if b == nil { b = await findServer() }
        guard let root = b, let u = URL(string: path, relativeTo: root)?.absoluteURL else { throw NetError.offline }
        if Self.sameOrigin(u, root) { return u }
        let ownHost = u.host?.lowercased() == site.host.lowercased() && (u.port ?? 443) == site.port && u.scheme?.lowercased() == "https"
        guard owns(u) || ownHost, let from = URLComponents(url: u, resolvingAgainstBaseURL: false),
              var to = URLComponents(url: root, resolvingAgainstBaseURL: false) else { throw NetError.elsewhere }
        to.percentEncodedPath = from.percentEncodedPath
        to.percentEncodedQuery = from.percentEncodedQuery
        guard let again = to.url else { throw NetError.elsewhere }
        return again
    }

    /// A request built elsewhere, sent only if it is for this cell's own server.
    func data(for r: URLRequest) async throws -> (Data, URLResponse) {
        guard let u = r.url, owns(u) else { throw NetError.elsewhere }
        return try await session.data(for: r)
    }

    /// POST a JSON object; the answer as a JSON object (empty when it is not one) with its status.
    func postJSON(_ path: String, _ body: [String: Any], token: String? = nil,
                  timeout: TimeInterval = 20) async throws -> (Int, [String: Any]) {
        var r = URLRequest(url: try await url(path))
        r.httpMethod = "POST"
        r.timeoutInterval = timeout
        r.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        if let t = token { r.setValue("Bearer " + t, forHTTPHeaderField: "Authorization") }
        r.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try await send(r)
    }

    func getJSON(_ path: String, token: String? = nil, timeout: TimeInterval = 20) async throws -> (Int, [String: Any]) {
        var r = URLRequest(url: try await url(path))
        r.timeoutInterval = timeout
        if let t = token { r.setValue("Bearer " + t, forHTTPHeaderField: "Authorization") }
        return try await send(r)
    }

    private func send(_ r: URLRequest) async throws -> (Int, [String: Any]) {
        do {
            let (data, resp) = try await session.data(for: r)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            return (code, obj)
        } catch {
            forget()
            throw NetError.offline
        }
    }
}

// MARK: - What the phone keeps, per cell

/// Secrets (the Keychain in the app; a dictionary in the proofs).
protocol SecretStore: AnyObject {
    func get(_ key: String) -> String?
    func set(_ key: String, _ value: String)
    func delete(_ key: String)
}

/// Plain settings (UserDefaults in the app; a dictionary in the proofs).
protocol KeyValueStore: AnyObject {
    func object(forKey defaultName: String) -> Any?
    func set(_ value: Any?, forKey defaultName: String)
    func removeObject(forKey defaultName: String)
    func dictionaryRepresentation() -> [String: Any]
}

extension UserDefaults: KeyValueStore {}

/// The names a cell's things are kept under: "c.<id>.<name>". Another cell's names never come out of it.
struct CellKeys {
    let id: String
    var prefix: String { "c." + id + "." }
    func key(_ name: String) -> String { prefix + name }

    /// The web views' storage of this cell (WKWebsiteDataStore(forIdentifier:)): a UUID from the id.
    var webStore: UUID {
        let h = Array(SHA256.hash(data: Data(("webstore\n" + id).utf8)))
        return UUID(uuid: (h[0], h[1], h[2], h[3], h[4], h[5], (h[6] & 0x0f) | 0x40, h[7], (h[8] & 0x3f) | 0x80, h[9], h[10], h[11],
                           h[12], h[13], h[14], h[15]))
    }
}

/// A cell's secrets: its remembered sign-in and its own device id.
struct CellVault {
    static let names = ["remember.token", "device.id"]
    let keys: CellKeys
    let store: SecretStore

    init(_ id: String, _ store: SecretStore) { keys = CellKeys(id: id); self.store = store }

    func get(_ name: String) -> String? { store.get(keys.key(name)) }
    func set(_ name: String, _ value: String) { store.set(keys.key(name), value) }
    func delete(_ name: String) { store.delete(keys.key(name)) }
    func wipe() { for n in Self.names { delete(n) } }

    /// One id per company on this phone (the server ties a remembered sign-in to it; another company never sees it).
    var deviceId: String {
        if let d = get("device.id"), !d.isEmpty { return d }
        let d = "ios-" + UUID().uuidString.lowercased()
        set("device.id", d)
        return d
    }
}

/// A cell's plain settings (saved chat and desk state).
struct CellPrefs {
    /// Keys of the one-company app, carried into the installer's company's cell at the upgrade.
    static let oldPrefixes = ["tdhChatHidden.", "tdhSessions.", "tdhRosterAvatar."]
    let keys: CellKeys
    let store: KeyValueStore

    init(_ id: String, _ store: KeyValueStore) { keys = CellKeys(id: id); self.store = store }

    func object(_ name: String) -> Any? { store.object(forKey: keys.key(name)) }
    func set(_ value: Any?, _ name: String) { store.set(value, forKey: keys.key(name)) }
    func remove(_ name: String) { store.removeObject(forKey: keys.key(name)) }
    func wipe() { for k in store.dictionaryRepresentation().keys where k.hasPrefix(keys.prefix) { store.removeObject(forKey: k) } }
}

// MARK: - The cells on this phone

/// The cells (Application Support/TDH/cells.json; no secret in it: the roots and addresses are in every installer).
final class CellBook {
    struct State: Codable {
        var active: String = ""
        var cells: [CompanySite] = []
        /// The installer's company has been carried over ("-": there was nothing to carry): never again, so a cell
        /// the person removed does not come back.
        var bundled: String = ""
    }

    let file: URL
    private(set) var state = State()

    init(file: URL) {
        self.file = file
        if let d = try? Data(contentsOf: file), let s = try? JSONDecoder().decode(State.self, from: d) { state = s }
    }

    var cells: [CompanySite] { state.cells }
    var active: CompanySite? { state.cells.first { $0.id == state.active } ?? state.cells.first }
    func cell(_ id: String) -> CompanySite? { state.cells.first { $0.id == id } }

    func save() {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let d = try? JSONEncoder().encode(state) { try? d.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    }

    /// A cell bound or bound again (same id: its name, addresses and logo brought up to date; its sign-in kept).
    func put(_ s: CompanySite) {
        if let i = state.cells.firstIndex(where: { $0.id == s.id }) {
            var n = s
            n.legacy = state.cells[i].legacy
            state.cells[i] = n
        } else {
            state.cells.append(s)
        }
        save()
    }

    func activate(_ id: String) {
        guard cell(id) != nil else { return }
        state.active = id
        save()
    }

    /// A cell removed, with everything kept under its names.
    func remove(_ id: String, secrets: SecretStore, prefs: KeyValueStore) {
        CellVault(id, secrets).wipe()
        CellPrefs(id, prefs).wipe()
        state.cells.removeAll { $0.id == id }
        if state.active == id { state.active = state.cells.first?.id ?? "" }
        save()
    }

    /// company-legacy-name-v1 (the user, 2026-12-04: 「为什么列表里一个是TDH 一个是BIGDAY 不应该是…一通达吗」): the cell carried
    /// over from the one-company app keeps the name the installer's Site.json gives now (an earlier one said only "TDH").
    func renameBundled(_ siteJSON: Data?) {
        guard let d = siteJSON, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
              let host = j["host"] as? String, let ca = j["ca"] as? String, !CellID.fingerprint(ca).isEmpty else { return }
        let name = BindRules.name(j["name"] as? String ?? "")
        let id = CellID.make(host: host, caFingerprint: CellID.fingerprint(ca))
        guard !name.isEmpty, let i = state.cells.firstIndex(where: { $0.id == id && $0.legacy == true && $0.name != name }) else { return }
        state.cells[i].name = name
        save()
    }

    /// The one-company app's own company (its Site.json) becomes the first cell, once, when this phone used that app
    /// (its sign-in or device id in the Keychain, or its saved state): the remembered sign-in, the device id and the
    /// saved state move to that cell's names, so nobody is signed out by the upgrade. A phone that never used it
    /// (a fresh install of the shared app) gets no cell from the installer: it binds its own company by its code.
    @discardableResult
    func adoptBundled(_ siteJSON: Data?, secrets: SecretStore, prefs: KeyValueStore) -> CompanySite? {
        renameBundled(siteJSON)
        guard state.bundled.isEmpty else { return nil }
        guard let d = siteJSON, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
              let host = j["host"] as? String, !host.isEmpty, let ca = j["ca"] as? String,
              !CellID.fingerprint(ca).isEmpty else {
            state.bundled = "-"
            save()
            return nil
        }
        let used = CellVault.names.contains { secrets.get($0) != nil }
            || prefs.dictionaryRepresentation().keys.contains { k in CellPrefs.oldPrefixes.contains { k.hasPrefix($0) } }
        guard used else {
            state.bundled = "-"
            save()
            return nil
        }
        let id = CellID.make(host: host, caFingerprint: CellID.fingerprint(ca))
        let site = CompanySite(id: id, name: BindRules.name(j["name"] as? String ?? "").isEmpty ? "TDH" : BindRules.name(j["name"] as? String ?? ""),
                               host: host, port: j["port"] as? Int ?? 8443, addresses: (j["addresses"] as? [String]) ?? [host],
                               ca: ca, more_ca: j["more_ca"] as? [String], logo: nil, legacy: true)
        if cell(id) == nil { state.cells.insert(site, at: 0) }
        if state.active.isEmpty || cell(state.active) == nil { state.active = id }
        save()
        // Moved after the cell is saved: a start cut short here moves the rest next time (bundled is still empty).
        let vault = CellVault(id, secrets)
        for n in CellVault.names {
            if let v = secrets.get(n) {
                if vault.get(n) == nil { vault.set(n, v) }
                secrets.delete(n)
            }
        }
        let cp = CellPrefs(id, prefs)
        for (k, v) in prefs.dictionaryRepresentation() where CellPrefs.oldPrefixes.contains(where: { k.hasPrefix($0) }) {
            if cp.object(k) == nil { cp.set(v, k) }
            prefs.removeObject(forKey: k)
        }
        state.bundled = id
        save()
        return cell(id)
    }
}
