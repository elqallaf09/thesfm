import Foundation

struct TVQuote: Decodable, Identifiable {
    let symbol: String
    let displaySymbol: String?
    let name: String
    let nameAr: String?
    let currency: String?
    let price: Double?
    let changePercent: Double?
    let source: String?
    let observedAt: String?
    let status: String?

    var id: String { symbol }
    /// Index codes such as ^GSPC mean nothing to a viewer.
    var code: String? { symbol.hasPrefix("^") ? nil : (displaySymbol?.isEmpty == false ? displaySymbol : symbol) }
    func title(_ language: TVLanguage) -> String {
        if language == .ar, let nameAr, !nameAr.isEmpty { return nameAr }
        return name
    }
}

struct TVSnapshot: Decodable {
    let summary: [TVQuote]?
    let quotes: [TVQuote]
    let directoryTotal: Int?
}

struct TVStory: Identifiable, Equatable {
    let id: String
    let title: String
    let source: String
    let publishedAt: Date
    let url: URL
}

/// The general feed answers with `stories`; topic feeds answer with `items`.
struct TVNewsPage: Decodable {
    struct Item: Decodable {
        let id: String?
        let title: String?
        let headline: String?
        let source: String?
        let sourceName: String?
        let publishedAt: String?
        let url: String?
        let shariahStatus: String?
        let priceVerified: Bool?
        let price: Double?
    }

    let stories: [Item]?
    let items: [Item]?

    /// Same acceptance rules as receiverNewsPayload on the website.
    func usable(_ channel: TVChannel) -> [TVStory] {
        var seen = Set<String>()
        return (stories ?? items ?? []).compactMap { item in
            guard let link = item.url, let url = URL(string: link), url.scheme == "https", url.host != nil,
                  let title = (item.title ?? item.headline)?.trimmingCharacters(in: CharacterSet(charactersIn: " -\n")), !title.isEmpty,
                  let source = item.source ?? item.sourceName, !source.isEmpty,
                  let date = TVFormat.date(item.publishedAt) else { return nil }
            if channel == .sharia, item.shariahStatus != "compliant" { return nil }
            if channel == .underDollar {
                guard item.priceVerified == true, let price = item.price, price > 0, price < 1 else { return nil }
            }
            guard seen.insert(link).inserted else { return nil }
            return TVStory(id: item.id ?? link, title: title, source: source, publishedAt: date, url: url)
        }
    }
}

enum TVAPI {
    static func get<Response: Decodable>(_ path: String) async throws -> Response {
        let base = SupabaseConfig.apiBaseURL
        guard let url = URL(string: path, relativeTo: base)?.absoluteURL, url.scheme == "https", url.host == base.host else { throw URLError(.badURL) }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, 200..<300 ~= http.statusCode else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(Response.self, from: data)
    }
}

/// Keeps the last good answer when a refresh fails, and says so.
@MainActor
final class TVFeed<Value>: ObservableObject {
    @Published private(set) var value: Value?
    @Published private(set) var isLoading = false
    @Published private(set) var failed = false
    private var key = ""

    func load(_ newKey: String, _ operation: () async throws -> Value) async {
        if key != newKey { key = newKey; value = nil; failed = false }
        isLoading = true
        do {
            let result = try await operation()
            guard !Task.isCancelled, key == newKey else { return }
            value = result
            failed = false
        } catch {
            guard !Task.isCancelled, key == newKey else { return }
            failed = true
        }
        isLoading = false
    }

    /// Refreshes until the view goes away.
    func follow(_ newKey: String, every seconds: UInt64, _ operation: () async throws -> Value) async {
        while !Task.isCancelled {
            await load(newKey, operation)
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
        }
    }
}

enum TVChannel: String, CaseIterable, Identifiable {
    case latest, kuwait
    case gulf, europe, asia
    case technology, banking, energy, metals, healthcare, crypto
    case gulfIPO, arabIPO, usIPO, europeIPO, ukIPO, asiaIPO
    case fed, earnings, analysts, mergers, unusual
    case sharia, growth, income, defensive, cyclical, newStocks, underDollar

    var id: String { rawValue }

    func path(_ language: TVLanguage) -> String {
        let lang = language.rawValue
        func special(_ topic: String) -> String { "/api/market/special-news?topic=\(topic)&lang=\(lang)&limit=24" }
        func stocks(_ category: String) -> String { "/api/\(category)-stocks/news?lang=\(lang)&limit=24&view=headlines" }
        switch self {
        case .latest: return "/api/tv/news?language=\(lang)"
        case .kuwait: return "/api/tv/news?language=\(lang)&channel=kuwait"
        case .technology: return "/api/tv/news?language=\(lang)&channel=technology"
        case .gulf: return "/api/gulf-news?lang=\(lang)&limit=24"
        case .europe: return "/api/europe-news?lang=\(lang)&limit=24&view=headlines"
        case .asia: return "/api/asia-market-news?lang=\(lang)&limit=24"
        case .crypto: return "/api/crypto-news?lang=\(lang)&limit=24&view=headlines"
        case .banking: return stocks("banking")
        case .energy: return stocks("energy")
        case .growth: return stocks("growth")
        case .income: return stocks("dividend")
        case .defensive: return stocks("defensive")
        case .cyclical: return stocks("cyclical")
        case .sharia: return stocks("sharia") + "&scope=compliant"
        case .metals: return special("metals-news")
        case .healthcare: return special("healthcare-stocks")
        case .gulfIPO: return special("ipo-gulf-news")
        case .arabIPO: return special("ipo-arab-news")
        case .usIPO: return special("ipo-us-news")
        case .europeIPO: return special("ipo-europe-news")
        case .ukIPO: return special("ipo-uk-news")
        case .asiaIPO: return special("ipo-asia-news")
        case .fed: return special("federal-reserve")
        case .earnings: return special("earnings-news")
        case .analysts: return special("analyst-ratings-news")
        case .mergers: return special("mergers-acquisitions-news")
        case .unusual: return special("unusual-moves-news")
        case .newStocks: return special("new-stocks")
        case .underDollar: return special("stocks-under-1")
        }
    }

    func title(_ language: TVLanguage) -> String {
        let names: (String, String, String)
        switch self {
        case .latest: names = ("آخر الأخبار", "Latest news", "Dernières actualités")
        case .kuwait: names = ("أخبار بورصة الكويت", "Boursa Kuwait news", "Actualités de la Bourse du Koweït")
        case .gulf: names = ("أسواق الخليج", "Gulf markets", "Marchés du Golfe")
        case .europe: names = ("الأسواق الأوروبية", "European markets", "Marchés européens")
        case .asia: names = ("الأسواق الآسيوية", "Asian markets", "Marchés asiatiques")
        case .technology: names = ("التكنولوجيا", "Technology", "Technologie")
        case .banking: names = ("البنوك", "Banking", "Banques")
        case .energy: names = ("الطاقة", "Energy", "Énergie")
        case .metals: names = ("المعادن", "Metals", "Métaux")
        case .healthcare: names = ("الأسهم الطبية", "Healthcare", "Santé")
        case .crypto: names = ("العملات الرقمية", "Crypto", "Cryptomonnaies")
        case .gulfIPO: names = ("اكتتابات الخليج", "Gulf IPOs", "Introductions du Golfe")
        case .arabIPO: names = ("الاكتتابات العربية", "Arab IPOs", "Introductions arabes")
        case .usIPO: names = ("الاكتتابات الأمريكية", "US IPOs", "Introductions américaines")
        case .europeIPO: names = ("الاكتتابات الأوروبية", "European IPOs", "Introductions européennes")
        case .ukIPO: names = ("الاكتتابات البريطانية", "UK IPOs", "Introductions britanniques")
        case .asiaIPO: names = ("الاكتتابات الآسيوية", "Asian IPOs", "Introductions asiatiques")
        case .fed: names = ("الفدرالي الأمريكي", "Federal Reserve", "Réserve fédérale")
        case .earnings: names = ("الأرباح والنتائج", "Earnings and results", "Bénéfices et résultats")
        case .analysts: names = ("المحللون", "Analysts", "Analystes")
        case .mergers: names = ("الاندماجات والاستحواذات", "Mergers and acquisitions", "Fusions et acquisitions")
        case .unusual: names = ("التحركات غير العادية", "Unusual moves", "Mouvements inhabituels")
        case .sharia: names = ("الأسهم الشرعية", "Sharia stocks", "Actions conformes à la charia")
        case .growth: names = ("أسهم النمو", "Growth stocks", "Valeurs de croissance")
        case .income: names = ("أسهم الدخل المرتفع", "High income stocks", "Valeurs de rendement")
        case .defensive: names = ("الأسهم الدفاعية", "Defensive stocks", "Valeurs défensives")
        case .cyclical: names = ("الأسهم الدورية", "Cyclical stocks", "Valeurs cycliques")
        case .newStocks: names = ("الأسهم الجديدة", "New listings", "Nouvelles cotations")
        case .underDollar: names = ("أسهم أقل من $1", "Stocks under $1", "Actions à moins de 1 $")
        }
        return language.text(names.0, names.1, names.2)
    }
}

enum TVNewsGroup: String, CaseIterable, Identifiable {
    case regions, sectors, ipos, results, stockTypes
    var id: String { rawValue }

    var channels: [TVChannel] {
        switch self {
        case .regions: return [.gulf, .europe, .asia]
        case .sectors: return [.technology, .banking, .energy, .metals, .healthcare, .crypto]
        case .ipos: return [.gulfIPO, .arabIPO, .usIPO, .europeIPO, .ukIPO, .asiaIPO]
        case .results: return [.fed, .earnings, .analysts, .mergers, .unusual]
        case .stockTypes: return [.sharia, .growth, .income, .defensive, .cyclical, .newStocks, .underDollar]
        }
    }

    func title(_ language: TVLanguage) -> String {
        switch self {
        case .regions: return language.text("حسب المنطقة", "By region", "Par région")
        case .sectors: return language.text("حسب القطاع", "By sector", "Par secteur")
        case .ipos: return language.text("الاكتتابات", "IPOs", "Introductions en bourse")
        case .results: return language.text("الفدرالي والأرباح", "Fed and earnings", "Fed et résultats")
        case .stockTypes: return language.text("أنواع الأسهم", "Stock types", "Types d’actions")
        }
    }
}

/// Published hours and closures from src/lib/markets-tv/sessions.ts and
/// sessionTimeline.ts. A timetable estimate, never a live market status.
struct TVSession: Identifiable {
    let id: String
    let flag: String
    let names: (String, String, String)
    let zone: TimeZone
    let periods: [(start: Int, end: Int)]
    let sundayToThursday: Bool
    var closed: Set<String> = []
    var earlyClose: [String: Int] = [:]

    func title(_ language: TVLanguage) -> String { language.text(names.0, names.1, names.2) }

    func state(at now: Date) -> (open: Bool, change: Date?) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let today = calendar.startOfDay(for: now)
        for offset in 0..<21 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { continue }
            let parts = calendar.dateComponents([.year, .month, .day, .weekday], from: day)
            let key = String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
            let weekend: Set<Int> = sundayToThursday ? [6, 7] : [7, 1]
            if weekend.contains(parts.weekday ?? 0) || closed.contains(key) { continue }
            for period in periods {
                let end = min(period.end, earlyClose[key] ?? period.end)
                guard end > period.start,
                      let opens = calendar.date(bySettingHour: period.start / 60, minute: period.start % 60, second: 0, of: day),
                      let closes = calendar.date(bySettingHour: end / 60, minute: end % 60, second: 0, of: day) else { continue }
                if now < opens { return (false, opens) }
                if now < closes { return (true, closes) }
            }
        }
        return (false, nil)
    }

    static let all: [TVSession] = [
        TVSession(id: "XKUW", flag: "🇰🇼", names: ("بورصة الكويت", "Boursa Kuwait", "Bourse du Koweït"), zone: TimeZone(identifier: "Asia/Kuwait")!, periods: [(540, 780)], sundayToThursday: true),
        TVSession(id: "XSAU", flag: "🇸🇦", names: ("تداول السعودية", "Saudi Exchange", "Bourse saoudienne"), zone: TimeZone(identifier: "Asia/Riyadh")!, periods: [(600, 900)], sundayToThursday: true),
        TVSession(id: "XLON", flag: "🇬🇧", names: ("بورصة لندن", "London Stock Exchange", "Bourse de Londres"), zone: TimeZone(identifier: "Europe/London")!, periods: [(480, 990)], sundayToThursday: false,
                  closed: ["2026-12-25", "2026-12-28", "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28"],
                  earlyClose: ["2026-12-24": 750, "2026-12-31": 750, "2027-12-24": 750, "2027-12-31": 750]),
        TVSession(id: "XNYS", flag: "🇺🇸", names: ("بورصة نيويورك", "New York Stock Exchange", "Bourse de New York"), zone: TimeZone(identifier: "America/New_York")!, periods: [(570, 960)], sundayToThursday: false,
                  closed: ["2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"],
                  earlyClose: ["2026-12-24": 780, "2027-11-26": 780]),
        TVSession(id: "XTKS", flag: "🇯🇵", names: ("بورصة طوكيو", "Tokyo Stock Exchange", "Bourse de Tokyo"), zone: TimeZone(identifier: "Asia/Tokyo")!, periods: [(540, 690), (750, 930)], sundayToThursday: false,
                  closed: ["2026-12-31", "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-22", "2027-04-29", "2027-05-03", "2027-05-04", "2027-05-05", "2027-07-19", "2027-08-11", "2027-09-20", "2027-09-23", "2027-10-11", "2027-11-03", "2027-11-23", "2027-12-31"]),
    ]
}
