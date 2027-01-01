import Foundation
import Security

/// The one figure Finance and Business show on the Home Screen, as the website worded it.
/// It is kept in the keychain the app shares with its own widget, and sign-out removes it.
/// Compiled into the three apps and into the Finance and Business widgets.
struct SFMWidgetFigure: Codable {
    let title: String
    let value: String
    let detail: String?
    let language: String
    let saved: Date

    func text(_ ar: String, _ en: String, _ fr: String) -> String { language == "ar" ? ar : language == "fr" ? fr : en }

    var isFromToday: Bool { Calendar.current.isDateInToday(saved) }

    private static let query: [String: Any]? = {
        let group = Bundle.main.object(forInfoDictionaryKey: "SFM_WIDGET_GROUP") as? String ?? ""
        guard group.hasSuffix(".finance.shared") || group.hasSuffix(".business.shared") else { return nil }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.thesfm.widget.figure",
            kSecAttrAccount as String: "today",
            kSecAttrAccessGroup as String: group,
        ]
    }()

    static func load() -> SFMWidgetFigure? {
        guard var query else { return nil }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(SFMWidgetFigure.self, from: data)
    }

    func save() {
        guard var query = Self.query, let data = try? JSONEncoder().encode(self) else { return }
        Self.remove()
        query[kSecValueData as String] = data
        // The widget also draws while the phone is locked.
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(query as CFDictionary, nil)
    }

    static func remove() {
        guard let query else { return }
        SecItemDelete(query as CFDictionary)
    }
}
