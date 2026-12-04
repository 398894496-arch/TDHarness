// company-phone-bind-v1: the companies on this phone, the one in front, and binding another by its code.
//
// The user, 2026-12-02: 「手机端APP 怎么解决多公司用一个app的问题 一定不能登陆混乱」. One company bound: the app is as
// it was. Several: the one in front shows its mark and name at the top and can be switched; switching ends the
// chat, the notifications and the relays of the one before first, then signs in to the other with its own
// remembered sign-in. The cells, their checks and their storage are in Cells.swift.
import SwiftUI
import WebKit
import AVFoundation
import UIKit

extension CompanySite {
    /// The web views' storage of this company. The installer's own company keeps the app's old storage; every
    /// company bound since has its own (WKWebsiteDataStore(forIdentifier:), iOS 17).
    @MainActor var webStore: WKWebsiteDataStore {
        legacy == true ? .default() : WKWebsiteDataStore(forIdentifier: CellKeys(id: id).webStore)
    }

    @MainActor func dropWebStore() async {
        let s = webStore
        await s.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        if legacy != true { try? await WKWebsiteDataStore.remove(forIdentifier: CellKeys(id: id).webStore) }
    }
}

@MainActor
final class Companies: ObservableObject {
    static let shared = Companies()

    @Published private(set) var cells: [CompanySite] = []
    /// The company in front (nil: none bound yet).
    @Published private(set) var session: Session?
    /// A bind link from outside (the download page's button, a code read by the camera app): asked about first.
    @Published var incoming: String?
    @Published var switching = false

    private let book: CellBook

    private init() {
        let dir = (FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
                   ?? FileManager.default.temporaryDirectory).appendingPathComponent("TDH", isDirectory: true)
        book = CellBook(file: dir.appendingPathComponent("cells.json"))
        #if DEBUG
        DebugDrive.seedOld()
        #endif
        let bundled = Bundle.main.url(forResource: "Site", withExtension: "json").flatMap { try? Data(contentsOf: $0) }
        book.adoptBundled(bundled, secrets: KeychainStore.shared, prefs: UserDefaults.standard)
        cells = book.cells
        if let a = book.active { session = Session(site: a) }
    }

    var active: CompanySite? { session?.site }

    func start() async { await session?.start() }

    func switchTo(_ id: String) async {
        guard id != session?.site.id, let site = book.cell(id), !switching else { return }
        switching = true
        defer { switching = false }
        if let old = session { await old.leave() }
        book.activate(id)
        let s = Session(site: site)
        session = s
        await s.start()
    }

    /// A company bound (or bound again: its sign-in kept, its name, addresses and mark brought up to date), then in front.
    func bind(_ site: CompanySite) async {
        let before = book.cell(site.id)
        book.put(site)
        cells = book.cells
        guard let now = book.cell(site.id) else { return }
        if session?.site.id == site.id {
            if before != now, let old = session {
                await old.leave()
                let s = Session(site: now)
                session = s
                await s.start()
            }
            return
        }
        await switchTo(site.id)
    }

    /// A company taken off this phone: its server forgets this phone's sign-in, everything of it here is wiped.
    func remove(_ id: String) async {
        guard let site = book.cell(id) else { return }
        if session?.site.id == id, let s = session {
            await s.signOut()
            session = nil
        } else {
            await Session(site: site).forgetRemote()
        }
        book.remove(id, secrets: KeychainStore.shared, prefs: UserDefaults.standard)
        Link.drop(id)
        await site.dropWebStore()
        cells = book.cells
        if session == nil, let next = book.active {
            book.activate(next.id)
            let s = Session(site: next)
            session = s
            await s.start()
        }
    }
}

// MARK: - Showing which company

struct CompanyMark: View {
    let site: CompanySite
    var size: CGFloat = 22

    var body: some View {
        Group {
            if let d = site.logoData, let img = UIImage(data: d) {
                Image(uiImage: img).resizable().scaledToFit().padding(size * 0.12)
            } else {
                Text(String(site.name.prefix(1))).font(.system(size: size * 0.5, weight: .semibold)).foregroundStyle(Color.ink)
            }
        }
        .frame(width: size, height: size)
        .background(Color.paper, in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).stroke(Color.ink.opacity(0.12), lineWidth: 0.5))
        .accessibilityHidden(true)
    }
}

/// The company in front, and the others to switch to (in the pages' top bars when there are several; on the
/// sign-in screen always, with 添加公司).
struct CompanyMenu: View {
    @EnvironmentObject var companies: Companies
    var always = false
    /// Only the mark (a top bar with a title of its own in the middle).
    var compact = false
    @State private var adding = false

    var body: some View {
        if let a = companies.active, always || companies.cells.count > 1 {
            Menu {
                ForEach(companies.cells) { c in
                    Button {
                        Task { await companies.switchTo(c.id) }
                    } label: {
                        if c.id == a.id { Label(c.name, systemImage: "checkmark") } else { Text(c.name) }
                    }
                }
                Divider()
                Button { adding = true } label: { Label("添加公司", systemImage: "qrcode.viewfinder") }
            } label: {
                HStack(spacing: 6) {
                    CompanyMark(site: a, size: 22)
                    if !compact { Text(a.name).font(.subheadline.weight(.semibold)).lineLimit(1).foregroundStyle(Color.ink).frame(maxWidth: 140) }
                    if companies.cells.count > 1 { Image(systemName: "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(.secondary) }
                }
                .padding(.leading, 4).padding(.trailing, 8).padding(.vertical, 4)
                .fixedSize()
            }
            .accessibilityLabel("当前公司：\(a.name)，点按切换")
            .sheet(isPresented: $adding) { BindView(first: false).environmentObject(companies) }
        }
    }
}

/// The settings button of every page, with the company in front beside it when the phone has several.
struct TopBarLead: View {
    @Binding var showSettings: Bool
    var compact = false

    var body: some View {
        HStack(spacing: 4) {
            Button { showSettings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("设置")
            CompanyMenu(compact: compact)
        }
    }
}

/// 设置 → 公司: the companies on this phone, switch, add, remove.
struct CompaniesSection: View {
    @EnvironmentObject var companies: Companies
    var onSwitch: () -> Void
    @State private var adding = false
    @State private var removing: CompanySite?

    var body: some View {
        Section {
            ForEach(companies.cells) { c in
                HStack(spacing: 12) {
                    CompanyMark(site: c, size: 30)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.name).font(.body)
                        Text(c.host).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if c.id == companies.active?.id { Image(systemName: "checkmark").foregroundStyle(Color.ink) }
                }
                .contentShape(Rectangle())
                .onTapGesture {
                    guard c.id != companies.active?.id else { return }
                    onSwitch()
                    Task { await companies.switchTo(c.id) }
                }
                .swipeActions {
                    Button("移除", role: .destructive) { removing = c }
                }
            }
            Button { adding = true } label: { Label("添加公司", systemImage: "qrcode.viewfinder") }.foregroundStyle(.primary)
        } header: {
            Text("公司")
        } footer: {
            Text("每家公司的账号各自登录、互不相通；同一个手机号在两家公司是两个账号。切换公司时，上一家的聊天和通知先断开。左滑可从这台手机移除一家公司。")
        }
        .sheet(isPresented: $adding) { BindView(first: false).environmentObject(companies) }
        .confirmationDialog("从这台手机移除「\(removing?.name ?? "")」？", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible, presenting: removing) { c in
            Button("移除", role: .destructive) { onSwitch(); Task { await companies.remove(c.id) } }
        } message: { _ in
            Text("这家公司在这台手机上的登录、聊天记录缓存都会清掉；以后要用再扫码绑定。")
        }
    }
}

// MARK: - Binding a company by its code

struct BindView: View {
    @EnvironmentObject var companies: Companies
    @Environment(\.dismiss) private var dismiss
    /// No company yet: the whole screen, nothing to go back to.
    let first: Bool
    var link: String? = nil
    @State private var scanning = false
    @State private var busy = false
    @State private var message = ""
    @State private var ticket: BindTicket?
    @State private var done: CompanySite?
    /// A link from outside the app: shown, and bound only when the person says so.
    @State private var asking = false

    var body: some View {
        ZStack {
            DeskBackground()
            VStack(spacing: 18) {
                Spacer(minLength: 40)
                LavaDots(width: 96, height: 48).scaleEffect(busy ? 1.25 : 1)
                Text(done.map { "已绑定「\($0.name)」" } ?? (first ? "绑定你的公司" : "添加公司"))
                    .font(.title2.weight(.semibold))
                Text(done == nil ? "在电脑上的 TDH 里点「我 → 绑定手机 App」，或打开公司的下载页，用这里扫那张二维码。手机会核对公司的证书，对不上就不绑。" : "用你在这家公司的手机号登录。")
                    .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.horizontal, 28)
                if let t = ticket, done == nil {
                    VStack(spacing: 4) {
                        Text("「\(t.name.isEmpty ? t.host : t.name)」").font(.headline)
                        Text(t.host).font(.caption).foregroundStyle(.secondary)
                    }
                    .padding(.top, 4)
                }
                if !message.isEmpty {
                    Text(message).font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center).padding(.horizontal, 28)
                }
                Spacer()
                if done != nil {
                    Button { dismiss() } label: { Text("去登录").font(.body.weight(.semibold)).frame(maxWidth: .infinity).frame(height: 50) }
                        .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Color.ink).foregroundStyle(Color(uiColor: .systemBackground)).padding(.horizontal, 24)
                        .opacity(first ? 0 : 1)
                } else if asking, let t = ticket {
                    Button { asking = false; Task { await take(BindTicket.prefix, ticket: t) } } label: {
                        Text("绑定这家公司").font(.body.weight(.semibold)).frame(maxWidth: .infinity).frame(height: 50)
                    }
                    .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Color.ink).foregroundStyle(Color(uiColor: .systemBackground)).padding(.horizontal, 24)
                    Button(first ? "不绑定" : "取消") { asking = false; ticket = nil; if !first { dismiss() } }.font(.footnote).foregroundStyle(.secondary)
                } else {
                    Button { message = ""; scanning = true } label: {
                        Label("扫码绑定公司", systemImage: "qrcode.viewfinder").frame(maxWidth: .infinity).frame(height: 50)
                    }
                    .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Color.ink).foregroundStyle(Color(uiColor: .systemBackground)).padding(.horizontal, 24).disabled(busy)
                    Button("粘贴绑定链接") {
                        if let s = UIPasteboard.general.string { Task { await take(s) } } else { message = "剪贴板里没有绑定链接" }
                    }
                    .font(.footnote).disabled(busy)
                    if !first {
                        Button("取消") { dismiss() }.font(.footnote).foregroundStyle(.secondary).disabled(busy)
                    }
                }
                Spacer(minLength: 24)
            }
            .frame(maxWidth: 460)
        }
        .animation(.spring(response: 0.45, dampingFraction: 0.8), value: busy)
        // company-phone-bind-v1: the camera in this same screen, not a cover presented over the sheet (a TestFlight phone,
        // 2026-12-04: 「扫码绑定公司」 closed 添加公司 and 设置 together instead of opening the camera).
        .overlay {
            if scanning {
                QRScanner { code in
                    scanning = false
                    Task { await take(code) }
                } onCancel: { scanning = false }
                .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: scanning)
        .interactiveDismissDisabled(scanning || busy)
        .task {
            guard let link else { return }
            do { ticket = try BindTicket.parse(link); asking = true } catch { message = (error as? LocalizedError)?.errorDescription ?? "绑定码读不出来" }
        }
    }

    private func take(_ text: String, ticket given: BindTicket? = nil) async {
        guard !busy else { return }
        message = ""
        let t: BindTicket
        if let given { t = given } else {
            do { t = try BindTicket.parse(text) } catch { message = (error as? LocalizedError)?.errorDescription ?? "绑定码读不出来"; return }
        }
        ticket = t
        busy = true
        defer { busy = false }
        do {
            let site = try await Bind.run(t)
            done = site
            await companies.bind(site)
            if !first { try? await Task.sleep(nanoseconds: 900_000_000); dismiss() }
        } catch {
            message = (error as? LocalizedError)?.errorDescription ?? "没绑上，请再试一次"
        }
    }
}

/// The camera, reading QR codes until one is read (or the person cancels).
struct QRScanner: View {
    let onCode: (String) -> Void
    let onCancel: () -> Void
    @State private var denied = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if denied {
                VStack(spacing: 14) {
                    Text("TDH 没有相机权限").font(.headline).foregroundStyle(.white)
                    Text("到「设置 → TDH」打开相机，或回去用「粘贴绑定链接」。").font(.footnote).foregroundStyle(.white.opacity(0.75))
                        .multilineTextAlignment(.center).padding(.horizontal, 30)
                }
            } else {
                QRCamera(onCode: onCode).ignoresSafeArea()
                RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(.white.opacity(0.85), lineWidth: 3)
                    .frame(width: 250, height: 250)
            }
            VStack {
                Spacer()
                Text("对准电脑或下载页上的「手机绑定」二维码").font(.footnote).foregroundStyle(.white.opacity(0.85)).padding(.bottom, 12)
                Button("取消", action: onCancel).font(.body.weight(.medium)).foregroundStyle(.white)
                    .padding(.horizontal, 28).padding(.vertical, 12).background(.white.opacity(0.18), in: Capsule()).padding(.bottom, 30)
            }
        }
        .task {
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized: break
            case .notDetermined: denied = !(await AVCaptureDevice.requestAccess(for: .video))
            default: denied = true
            }
        }
    }
}

private struct QRCamera: UIViewControllerRepresentable {
    let onCode: (String) -> Void

    func makeUIViewController(context: Context) -> Controller {
        let c = Controller()
        c.onCode = onCode
        return c
    }

    func updateUIViewController(_ c: Controller, context: Context) {}

    final class Controller: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
        var onCode: ((String) -> Void)?
        private let capture = AVCaptureSession()
        private var preview: AVCaptureVideoPreviewLayer?
        private var said = false

        override func viewDidLoad() {
            super.viewDidLoad()
            view.backgroundColor = .black
            guard let cam = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: cam),
                  capture.canAddInput(input) else { return }
            capture.addInput(input)
            let out = AVCaptureMetadataOutput()
            guard capture.canAddOutput(out) else { return }
            capture.addOutput(out)
            out.setMetadataObjectsDelegate(self, queue: .main)
            out.metadataObjectTypes = [.qr]
            let p = AVCaptureVideoPreviewLayer(session: capture)
            p.videoGravity = .resizeAspectFill
            view.layer.addSublayer(p)
            preview = p
            let s = capture
            DispatchQueue.global(qos: .userInitiated).async { s.startRunning() }
        }

        override func viewDidLayoutSubviews() {
            super.viewDidLayoutSubviews()
            preview?.frame = view.bounds
        }

        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            let s = capture
            DispatchQueue.global(qos: .userInitiated).async { s.stopRunning() }
        }

        func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
            guard !said, let s = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue,
                  s.hasPrefix(BindTicket.prefix) else { return }
            said = true
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            onCode?(s)
        }
    }
}
