import SwiftUI
import WidgetKit

/// What the website answers to the widget key. Compiled into the iPhone widget, the
/// watch app and the watch widgets, so all of them read the portfolio the same way.
struct PortfolioReading: Codable {
    struct Holding: Codable {
        let symbol: String
        let name: String
        let value: String
        let percent: String
        let direction: String?
    }

    let value: String
    let direction: String?
    let change: String?
    let changePercent: String?
    let holdings: [Holding]

    /// The holdings that moved most today, either way.
    var movers: [Holding] {
        func size(_ holding: Holding) -> Double { Double(holding.percent.filter { $0.isASCII && ($0.isNumber || $0 == ".") }) ?? 0 }
        return holdings.filter { $0.direction != "flat" }.sorted { size($0) > size($1) }
    }
}

struct PortfolioEntry: TimelineEntry {
    enum State { case reading(PortfolioReading), signedOut, unavailable }
    let date: Date
    let language: String
    let state: State

    func text(_ ar: String, _ en: String, _ fr: String) -> String { language == "ar" ? ar : language == "fr" ? fr : en }

    var title: String { text("محفظتي", "My portfolio", "Mon portefeuille") }
    var updated: String {
        let locale = Locale(identifier: language == "ar" ? "ar_KW@numbers=latn" : language == "fr" ? "fr_FR" : "en_US")
        return text("تحدّث ", "Updated ", "Mis à jour ") + date.formatted(.dateTime.hour().minute().locale(locale))
    }
    func spoken(_ direction: String?) -> String {
        direction == "up" ? text("صعود", "Up", "Hausse") : direction == "down" ? text("نزول", "Down", "Baisse") : text("بدون تغير", "Unchanged", "Inchangé")
    }
}

enum PortfolioLook {
    static let ground = Color(red: 0x31 / 255, green: 0x2E / 255, blue: 0x81 / 255)
    static let soft = Color(red: 0xC7 / 255, green: 0xD2 / 255, blue: 0xFE / 255)
    static let rise = Color(red: 0x7D / 255, green: 0xD3 / 255, blue: 0xFC / 255)
    static let fall = Color(red: 0xFD / 255, green: 0xBA / 255, blue: 0x74 / 255)

    static func arrow(_ direction: String?) -> String { direction == "up" ? "arrow.up" : direction == "down" ? "arrow.down" : "minus" }
    static func tone(_ direction: String?) -> Color { direction == "up" ? rise : direction == "down" ? fall : soft }
}

enum PortfolioSource {
    private struct Saved: Codable { let key: String; let date: Date; let reading: PortfolioReading }
    private static let savedKey = "portfolio-reading"

    /// The iPhone widget has room for six holdings. The watch asks for all of them.
    static func read(allHoldings: Bool = false) async -> PortfolioEntry {
        let store = UserDefaults.standard
        guard let access = SFMWidgetKey.load() else {
            store.removeObject(forKey: savedKey)
            return PortfolioEntry(date: .now, language: "ar", state: .signedOut)
        }
        // A saved reading is used only for the key, and so the account, that fetched it.
        let mark = String(access.key.suffix(6))
        let saved = store.data(forKey: savedKey).flatMap { try? JSONDecoder().decode(Saved.self, from: $0) }.flatMap { $0.key == mark ? $0 : nil }
        let base = Bundle.main.object(forInfoDictionaryKey: "SFM_API_BASE_URL") as? String ?? ""
        guard let url = URL(string: base + "/api/mobile/widget?lang=" + access.language + (allHoldings ? "&holdings=all" : "")), url.scheme == "https" else {
            return PortfolioEntry(date: .now, language: access.language, state: .unavailable)
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        request.setValue("Bearer \(access.key)", forHTTPHeaderField: "Authorization")
        if let (data, response) = try? await URLSession.shared.data(for: request), let status = (response as? HTTPURLResponse)?.statusCode {
            if status == 401 {
                store.removeObject(forKey: savedKey)
                return PortfolioEntry(date: .now, language: access.language, state: .signedOut)
            }
            if status == 200, let reading = try? JSONDecoder().decode(PortfolioReading.self, from: data) {
                store.set(try? JSONEncoder().encode(Saved(key: mark, date: .now, reading: reading)), forKey: savedKey)
                return PortfolioEntry(date: .now, language: access.language, state: .reading(reading))
            }
        }
        // Keep the last figures with their own time when the website cannot be reached.
        if let saved { return PortfolioEntry(date: saved.date, language: access.language, state: .reading(saved.reading)) }
        return PortfolioEntry(date: .now, language: access.language, state: .unavailable)
    }
}
