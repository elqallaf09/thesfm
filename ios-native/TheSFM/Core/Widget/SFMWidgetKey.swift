import Foundation
import Security

/// What the Home Screen widget needs: a key that can only read the portfolio, and
/// the app's language. The account's own session is never shared with the widget.
/// Compiled into the Investor app and its widget.
struct SFMWidgetKey: Codable {
    let key: String
    let issued: Date
    var language: String

    private static let group: String? = {
        let value = Bundle.main.object(forInfoDictionaryKey: "SFM_WIDGET_GROUP") as? String ?? ""
        return value.hasSuffix(".investor.shared") ? value : nil
    }()

    private static func query(_ group: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.thesfm.investor.widget",
            kSecAttrAccount as String: "portfolio-read",
            kSecAttrAccessGroup as String: group,
        ]
    }

    static func load() -> SFMWidgetKey? {
        guard let group else { return nil }
        var query = Self.query(group)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(SFMWidgetKey.self, from: data)
    }

    @discardableResult func save() -> Bool {
        guard let group = Self.group, let data = try? JSONEncoder().encode(self) else { return false }
        Self.remove()
        var query = Self.query(group)
        query[kSecValueData as String] = data
        // The widget also refreshes while the phone is locked.
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(query as CFDictionary, nil) == errSecSuccess
    }

    static func remove() {
        guard let group else { return }
        SecItemDelete(query(group) as CFDictionary)
    }
}
