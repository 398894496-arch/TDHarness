// Signing in, the same three ways a desk does (company-login-sms-v1, company-login-remember-v1): a text code, the
// password, or this phone's remembered sign-in. What the server hands a desk for the company share (smb_*) is never
// kept here; the gateway token lives in memory only and is asked for again at each start.
// company-phone-bind-v1: a Session is one company's (one cell): its Link, its remembered sign-in and device id, its
// saved state. The same phone number in two companies is two accounts, each signed in on its own.
import Foundation
import SwiftUI

struct Person {
    let login: String
    let role: String
    let dept: String
    var deptName: String = ""
    let gwToken: String
    /// The cell this person is signed in to: everything sent with their token goes through it, to that server only.
    let link: Link

    /// What people read (company-phone-profile-v1, the user: 「我的个人信息就应该跟电脑一样 显示 公司 管理员」): the
    /// department's name and the role in words, as the desk shows them.
    var deptText: String { deptName.isEmpty ? dept : deptName }
    var roleText: String {
        switch role {
        case "admin": return "管理员"
        case "director": return "总监"
        case "": return ""
        default: return "员工"
        }
    }
}

@MainActor
final class Session: ObservableObject {
    enum Phase { case starting, signedOut, signedIn }

    @Published var phase: Phase = .starting
    @Published var person: Person?
    @Published var note = ""
    @Published var server: String = ""
    /// company-chat-avatar-v1: the person's chat card has no picture yet; the app asks for one before anything else.
    @Published var needsAvatar = false

    let site: CompanySite
    let link: Link
    let vault: CellVault
    let prefs: CellPrefs
    private let rememberKey = "remember.token"

    init(site: CompanySite) {
        self.site = site
        link = Link.of(site)
        vault = CellVault(site.id, KeychainStore.shared)
        prefs = CellPrefs(site.id, UserDefaults.standard)
    }

    func start() async {
        phase = .starting
        note = "正在连接公司服务器…"
        let base = await link.findServer()
        server = base?.host ?? ""
        if let tok = vault.get(rememberKey), !tok.isEmpty {
            do {
                let (code, j) = try await link.postJSON("/company/login/resume", ["token": tok, "device_id": vault.deviceId])
                if code == 200, let p = take(j) {
                    person = p
                    warm(p)
                    note = ""
                    phase = .signedIn
                    return
                }
                if code == 401 || code == 403 || code == 404 { vault.delete(rememberKey) }
            } catch {
                note = (error as? LocalizedError)?.errorDescription ?? "连不上公司服务器"
                phase = .signedOut
                return
            }
        }
        note = base == nil ? (NetError.offline.errorDescription ?? "") : ""
        phase = .signedOut
    }

    /// nil when the code was sent; otherwise what to tell the person.
    func sendCode(phone: String) async -> String? {
        do {
            let (code, j) = try await link.postJSON("/company/login/sms-code", ["phone": phone])
            if code == 200 { return nil }
            // company-sms-already-sent-v1 (BIGDAY TestFlight phone, 2026-12-04: stuck on 「验证码已发送，请稍后再获取」 with no
            // box to type it in): a code went out under a minute ago and is still good (5 minutes): take the person to it.
            if code == 429, (j["error"] as? String) == "wait" { return nil }
            if code == 404 { return (j["hint"] as? String) ?? "这个手机号没有登记在公司花名册里，请找管理员登记。" }
            return (j["hint"] as? String) ?? "验证码没发出去（\(code)）"
        } catch {
            return (error as? LocalizedError)?.errorDescription
        }
    }

    func signIn(phone: String, code: String, remember: Bool) async -> String? {
        await finish("/company/login/sms", ["phone": phone, "code": code], remember: remember)
    }

    func signIn(user: String, password: String, remember: Bool) async -> String? {
        await finish("/company/login", ["username": user, "password": password], remember: remember)
    }

    private func finish(_ path: String, _ body: [String: Any], remember: Bool) async -> String? {
        var b = body
        b["device_id"] = vault.deviceId
        if remember { b["remember"] = true }
        do {
            let (code, j) = try await link.postJSON(path, b)
            guard code == 200, let p = take(j) else {
                if let h = j["hint"] as? String, !h.isEmpty { return h }
                return code == 401 || code == 403 ? "账号、密码或验证码不对" : "登录没成功（\(code)）"
            }
            if remember, let t = j["remember_token"] as? String, !t.isEmpty { vault.set(rememberKey, t) }
            if !remember { vault.delete(rememberKey) }
            person = p
            warm(p)
            server = link.base?.host ?? ""
            phase = .signedIn
            return nil
        } catch {
            return (error as? LocalizedError)?.errorDescription
        }
    }

    /// company-desk-hub-warm-v1: the person's kernel on the server comes up while they look at the screen.
    private func warm(_ p: Person) {
        Task.detached { _ = try? await p.link.getJSON("/desk-hub/_hub/warm", token: p.gwToken, timeout: 20) }
        Task { await checkAvatar(p) }
    }

    /// No picture on the chat card: ask for one, and nothing else until there is one (the user, 2026-11-25: 「第一次手机
    /// 登录就要求设置头像 锁死」). A check that cannot be made is tried again, then counts as no picture.
    private func checkAvatar(_ p: Person) async {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "tdhAvatarForce") { needsAvatar = true; return }
        #endif
        var st = ChatRelay.AvatarState.unknown
        for wait in [0, 3, 8] as [UInt64] {
            if wait > 0 { try? await Task.sleep(nanoseconds: wait * 1_000_000_000) }
            st = await ChatRelay.shared.avatarState(p)
            if st != .unknown || person?.login != p.login { break }
        }
        if person?.login == p.login { needsAvatar = st != .has }
        if st == .has { await backfillRosterAvatar(p) }
    }

    /// company-phone-profile-v1 (the user: 「我登录上传了头像 就应该自动同步到我的手机端和电脑端的个人信息里」): the desk
    /// shows the roster's picture (the roster's avatar), the chats the chat card's. A picture set on this
    /// phone goes to both; one set here before this build is copied to the roster once.
    private func backfillRosterAvatar(_ p: Person) async {
        let key = "tdhRosterAvatar." + p.login
        guard (prefs.object(key) as? Bool) != true,
              let jpeg = await ChatRelay.shared.myPhoto(p) else { return }
        if await putRosterAvatar(jpeg, p) { prefs.set(true, key) }
    }

    @discardableResult
    private func putRosterAvatar(_ jpeg: Data, _ p: Person) async -> Bool {
        guard let small = Self.rosterJPEG(jpeg) else { return false }
        // /company/ext/chat/avatar, not /company/people: the cloud entry passes only the chat's paths.
        let r = try? await p.link.postJSON("/company/ext/chat/avatar", ["avatar": "data:image/jpeg;base64," + small.base64EncodedString()],
                                        token: p.gwToken, timeout: 20)
        return (r?.1["ok"] as? Bool) == true
    }

    /// 128 × 128, as the desk makes it, well under the roster's limit (60 000 characters of data URL).
    static func rosterJPEG(_ jpeg: Data) -> Data? {
        guard let img = UIImage(data: jpeg) else { return nil }
        let side: CGFloat = 128
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let out = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { _ in
            img.draw(in: CGRect(x: 0, y: 0, width: side, height: side))
        }
        var q: CGFloat = 0.85
        var data = out.jpegData(compressionQuality: q)
        while let d = data, d.count > 40 * 1024, q > 0.3 { q -= 0.1; data = out.jpegData(compressionQuality: q) }
        return data
    }

    func setAvatar(_ jpeg: Data) async -> Bool {
        guard let p = person else { return false }
        guard await ChatRelay.shared.setAvatar(jpeg, p) else { return false }
        if await putRosterAvatar(jpeg, p) { prefs.set(true, "tdhRosterAvatar." + p.login) }
        return true
    }

    private func take(_ j: [String: Any]) -> Person? {
        guard (j["ok"] as? Bool) == true, let login = j["login"] as? String, let gw = j["gw_token"] as? String,
              !login.isEmpty, !gw.isEmpty else { return nil }
        return Person(login: login, role: j["role"] as? String ?? "", dept: j["dept"] as? String ?? "",
                      deptName: j["dept_name"] as? String ?? "", gwToken: gw, link: link)
    }

    /// What the signed-in screen ends when this company leaves the front (its native chat, a call).
    var onLeave: (() -> Void)?

    /// Another company comes in front (company-phone-bind-v1): this one's chat, notifications and relays end first;
    /// its sign-in stays remembered, so coming back to it signs in again without a code.
    func leave() async {
        onLeave?()
        onLeave = nil
        await PushCenter.shared.stop()
        ChatRelay.shared.stop()
        DeskRelay.shared.stop()
        Diag.bind(nil)
        person = nil
        needsAvatar = false
        phase = .starting
    }

    /// This company's server forgets this phone's remembered sign-in (the company is taken off the phone).
    func forgetRemote() async {
        if let tok = vault.get(rememberKey) { _ = try? await link.postJSON("/company/login/forget", ["token": tok]) }
        vault.delete(rememberKey)
    }

    func signOut() async {
        onLeave?()
        onLeave = nil
        await PushCenter.shared.stop()
        if let tok = vault.get(rememberKey) {
            _ = try? await link.postJSON("/company/login/forget", ["token": tok])
        }
        vault.delete(rememberKey)
        ChatRelay.shared.stop()
        DeskRelay.shared.stop()
        Diag.bind(nil)
        needsAvatar = false
        person = nil
        phase = .signedOut
    }
}
