// What this phone keeps in the Keychain: per company (a cell, Cells.swift CellVault) its device id and, when the
// person asked to be remembered, the device token that company's server gave (company-login-remember-v1, 30 days).
// Never a password, never the share's credentials. This device only (…ThisDeviceOnly): not in backups, not moved to
// another phone. The one-company app's own two items ("device.id", "remember.token") move into its company's cell at
// the upgrade (CellBook.adoptBundled).
import Foundation
import Security

final class KeychainStore: SecretStore {
    static let shared = KeychainStore()
    private let service = "tdh.mobile"

    func get(_ key: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key, kSecReturnData as String: true,
                                kSecMatchLimit as String: kSecMatchLimitOne]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    func set(_ key: String, _ value: String) {
        delete(key)
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key, kSecValueData as String: Data(value.utf8),
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        SecItemAdd(q as CFDictionary, nil)
    }

    func delete(_ key: String) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key]
        SecItemDelete(q as CFDictionary)
    }
}
