// The phone's network around the cells (Cells.swift): which network it is on, and what goes to the server's log.
//
// company-phone-bind-v1: there is no one company server any more. Each company the phone is bound to is a cell with
// its own Link (its sessions, its certificate check, its address); every request is made through the Link of the
// cell it belongs to (a signed-in Person carries it). Site.json, made per site by make-site.sh, is only read once,
// at the upgrade from the one-company app, to become that company's cell (CellBook.adoptBundled).
// company-mobile-entry-v1: a cell's "more_ca" holds the roots of its public entries (the cloud entry for phones has
// its own CA, name-constrained to the site's host); the name checked is the same.
import Foundation
import Network

enum Net {
    private static let monitor: NWPathMonitor = {
        let m = NWPathMonitor()
        var last = ""
        m.pathUpdateHandler = { path in
            let now = "\(path.status)|" + path.availableInterfaces.map { "\($0.type)" }.joined(separator: ",")
            // From the office Wi-Fi out onto 5G the LAN name no longer answers: every cell looks again.
            if now != last { last = now; Link.forgetAll() }
        }
        m.start(queue: DispatchQueue(label: "tdh.net.path"))
        return m
    }()

    /// Started once at launch (TDHApp).
    static func watchNetwork() { _ = monitor }
}

/// company-phone-diag-v1: what went wrong on this phone, said to the server's log (who, where, the error; never what
/// anyone said or wrote), so a problem on someone's phone can be read there instead of asked for in screenshots. Said
/// to the server of the person signed in in front, through that person's own Link.
enum Diag {
    private static let lock = NSLock()
    private static var who: (link: Link, token: String)?
    private static var sent = 0

    static func bind(_ p: Person?) {
        lock.withLock { who = p.map { ($0.link, $0.gwToken) } }
    }

    static func say(_ place: String, _ what: String) {
        let w: (link: Link, token: String)? = lock.withLock {
            guard let w = who, sent < 60 else { return nil }
            sent += 1
            return w
        }
        guard let w else { return }
        Task.detached {
            _ = try? await w.link.postJSON("/company/ext/chat/diag", ["where": place, "what": String(what.prefix(400))], token: w.token, timeout: 10)
        }
    }
}
