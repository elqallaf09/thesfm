import AppIntents
import Foundation

/// Reads the portfolio with the widget's own key, which can do nothing else.
struct PortfolioTodayIntent: AppIntent {
    static let title: LocalizedStringResource = "كيف محفظتي اليوم؟"
    static let description: IntentDescription? = IntentDescription("يقرأ لك قيمة محفظتك وتغيرها.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    private struct Reading: Decodable { let value: String; let direction: String?; let change: String? }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let access = SFMWidgetKey.load(), let url = URL(string: "/api/mobile/widget?lang=" + access.language, relativeTo: SupabaseConfig.apiBaseURL)?.absoluteURL else {
            return .result(dialog: "افتح التطبيق وسجل دخولك أول.")
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("Bearer \(access.key)", forHTTPHeaderField: "Authorization")
        guard let (data, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200, let reading = try? JSONDecoder().decode(Reading.self, from: data) else {
            return .result(dialog: "ما قدرت أجيب محفظتك الحين. جرّب بعد شوي.")
        }
        guard let change = reading.change, reading.direction == "up" || reading.direction == "down" else { return .result(dialog: "محفظتك \(reading.value)") }
        return .result(dialog: "محفظتك \(reading.value)، \(reading.direction == "up" ? "صاعدة" : "نازلة") \(change)")
    }
}

struct InvestorShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: PortfolioTodayIntent(), phrases: ["كيف محفظتي اليوم في \(.applicationName)", "كم محفظتي في \(.applicationName)"], shortTitle: "كيف محفظتي اليوم؟", systemImageName: "chart.pie")
    }
}
