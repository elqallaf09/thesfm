import Foundation
import WidgetKit

/// Connects the Home Screen widget to the open account and disconnects it on sign-out.
/// Finance and Business widgets show one figure the app saved, so they need no key.
@MainActor enum SFMWidgetLink {
    private static let isInvestor = Bundle.main.bundleIdentifier == "com.thesfm.investor"
    private struct Issued: Decodable { let ok: Bool; let key: String? }

    /// Called after the key was saved or removed. The Investor app passes it on to the watch.
    static var keyChanged: () -> Void = {}

    static func refresh() {
        guard isInvestor else { return }
        WidgetCenter.shared.reloadAllTimelines()
    }

    static func connect(_ token: SessionCredential, language: String) async {
        guard isInvestor else { return }
        // Keys last 90 days. Replace one well before it ends.
        if var saved = SFMWidgetKey.load(), saved.issued.timeIntervalSinceNow > -60 * 86_400 {
            if saved.language != language {
                saved.language = language
                saved.save()
                keyChanged()
                refresh()
            }
            return
        }
        let old = SFMWidgetKey.load()
        guard let issued = try? await APIClient.authorized(accessToken: token).send("/api/mobile/widget", method: "POST", body: Data("{}".utf8), as: Issued.self), let key = issued.key else { return }
        // The account may have been closed while the key was on its way.
        guard token.isCurrent, SFMWidgetKey(key: key, issued: .now, language: language).save() else {
            revoke(key)
            return
        }
        keyChanged()
        if let old { revoke(old.key) }
        refresh()
    }

    static func keep(_ figure: SFMPageWidget, language: String) {
        SFMWidgetFigure(title: figure.title, value: figure.value, detail: figure.detail, language: language, saved: .now).save()
        WidgetCenter.shared.reloadAllTimelines()
    }

    static func disconnect() {
        SFMReminders.clear()
        SFMEntry.shared.pending = nil
        if SFMWidgetFigure.load() != nil {
            SFMWidgetFigure.remove()
            WidgetCenter.shared.reloadAllTimelines()
        }
        guard isInvestor, let saved = SFMWidgetKey.load() else { return }
        SFMWidgetKey.remove()
        keyChanged()
        revoke(saved.key)
        refresh()
    }

    private static func revoke(_ key: String) {
        guard let url = URL(string: "/api/mobile/widget", relativeTo: SupabaseConfig.apiBaseURL)?.absoluteURL else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        Task { _ = try? await URLSession.shared.data(for: request) }
    }
}
