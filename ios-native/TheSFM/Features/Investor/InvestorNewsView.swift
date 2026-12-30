import SwiftUI

private struct NewsTopic: Identifiable {
    let id: String
    let path: String
    let ar: String
    let en: String
    let fr: String

    var title: String { sfmText(ar, en, fr) }

    static func special(_ topic: String, _ ar: String, _ en: String, _ fr: String) -> NewsTopic {
        NewsTopic(id: topic, path: "/api/market/special-news?topic=\(topic)", ar: ar, en: en, fr: fr)
    }

    static func category(_ category: String, _ ar: String, _ en: String, _ fr: String) -> NewsTopic {
        NewsTopic(id: category, path: "/api/stock-categories/news?category=\(category)", ar: ar, en: en, fr: fr)
    }

    static func feed(_ feed: String, _ ar: String, _ en: String, _ fr: String) -> NewsTopic {
        NewsTopic(id: feed, path: "/api/\(feed)?limit=30", ar: ar, en: en, fr: fr)
    }

    /// The website's three news groups, in the same order.
    static func topics(_ section: String) -> [NewsTopic] {
        switch section {
        case "ipo": return [
            .special("ipo-gulf-news", "الخليجية", "Gulf", "Golfe"),
            .special("ipo-arab-news", "العربية", "Arab", "Monde arabe"),
            .special("ipo-us-news", "الأمريكية", "US", "États-Unis"),
            .special("ipo-europe-news", "الأوروبية", "Europe", "Europe"),
            .special("ipo-asia-news", "الآسيوية", "Asia", "Asie"),
            .special("ipo-uk-news", "البريطانية", "UK", "Royaume-Uni"),
        ]
        case "sectors": return [
            .category("energy", "الطاقة", "Energy", "Énergie"),
            .special("metals-news", "المعادن", "Metals", "Métaux"),
            .special("healthcare-stocks", "الأسهم الطبية", "Healthcare", "Santé"),
            .special("new-stocks", "الأسهم الجديدة", "New stocks", "Nouvelles actions"),
            .special("stocks-under-1", "أقل من 1$", "Under $1", "Moins de 1 $"),
            .special("earnings-news", "الأرباح والنتائج", "Earnings", "Résultats"),
            .special("analyst-ratings-news", "المحللون", "Analyst ratings", "Avis d’analystes"),
            .special("mergers-acquisitions-news", "الاندماجات والاستحواذات", "Mergers", "Fusions"),
            .special("unusual-moves-news", "التحركات غير العادية", "Unusual moves", "Mouvements inhabituels"),
            .category("banking", "البنوك", "Banking", "Banques"),
            .category("sharia", "الأسهم الشرعية", "Shariah", "Charia"),
            .category("growth", "النمو", "Growth", "Croissance"),
            .category("defensive", "الدفاعية", "Defensive", "Défensives"),
            .category("cyclical", "الدورية", "Cyclical", "Cycliques"),
            .category("dividend", "الدخل المرتفع", "Dividend", "Dividendes"),
        ]
        default: return [
            .feed("gulf-news", "الخليج", "Gulf", "Golfe"),
            .feed("tech-news", "التقنية", "Technology", "Technologie"),
            .feed("europe-news", "أوروبا", "Europe", "Europe"),
            .feed("asia-market-news", "آسيا", "Asia", "Asie"),
            .feed("crypto-news", "العملات الرقمية", "Crypto", "Crypto"),
            .special("federal-reserve", "الفيدرالي الأمريكي", "Federal Reserve", "Réserve fédérale"),
        ]
        }
    }
}

private struct NewsPage: Decodable {
    let items: [InvestorPublicFeedItem]?
}

struct InvestorNewsView: View {
    @State private var section: String
    @State private var topicID: String
    @AppStorage("sfm-language") private var language = "ar"
    @State private var items: [InvestorPublicFeedItem] = []
    @State private var isLoading = false
    @State private var failed = false

    init(section: String) {
        _section = State(initialValue: section)
        _topicID = State(initialValue: NewsTopic.topics(section)[0].id)
    }

    private var sections: [(id: String, title: String)] {
        [
            ("regions", sfmText("المناطق", "Regions", "Régions")),
            ("ipo", sfmText("الاكتتابات", "IPOs", "Introductions")),
            ("sectors", sfmText("القطاعات والاستراتيجيات", "Sectors", "Secteurs")),
        ]
    }

    private var topics: [NewsTopic] { NewsTopic.topics(section) }

    var body: some View {
        SFMScreen(title: sfmText("أخبار الأسواق", "Market news", "Actualités des marchés")) {
            SFMChips(options: sections, selection: $section)
            SFMChips(options: topics.map { ($0.id, $0.title) }, selection: $topicID)
            if isLoading {
                ProgressView(sfmText("جارٍ تحميل الأخبار…", "Loading news…", "Chargement des actualités…")).frame(maxWidth: .infinity)
            } else if failed {
                SFMNotice(
                    title: sfmText("تعذر تحميل الأخبار", "Could not load news", "Impossible de charger les actualités"),
                    message: sfmText("المصدر غير متاح الآن. أعد المحاولة بعد قليل.", "The source is unavailable. Try again shortly.", "La source est indisponible. Réessayez bientôt."),
                    retry: { Task { await load() } }
                )
            } else if items.isEmpty {
                Text(sfmText("ما فيه أخبار في هذا القسم الآن.", "No news in this section right now.", "Aucune actualité dans cette rubrique."))
                    .foregroundStyle(SFMPalette.muted)
            }
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in story(item) }
        }
        .onChange(of: section) { _, value in topicID = NewsTopic.topics(value)[0].id }
        .task(id: "\(topicID)|\(language)") { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder private func story(_ item: InvestorPublicFeedItem) -> some View {
        let url = item.originalURL.flatMap(URL.init(string:)).flatMap { $0.scheme == "https" && $0.host != nil ? $0 : nil }
        let content = SFMPanel(padding: 16) {
            VStack(alignment: .leading, spacing: 8) {
                Text(item.title ?? "—").font(.headline).multilineTextAlignment(.leading)
                if let summary = item.summary, !summary.isEmpty, summary != item.title {
                    Text(summary).font(.subheadline).foregroundStyle(SFMPalette.muted).lineLimit(3).multilineTextAlignment(.leading)
                }
                Text([item.source, published(item.date)].compactMap { $0 }.joined(separator: " · "))
                    .font(.footnote).foregroundStyle(SFMPalette.muted)
            }
        }
        if let url {
            Link(destination: url) { content }.buttonStyle(.plain)
                .accessibilityHint(sfmText("يفتح المصدر الأصلي", "Opens the original source", "Ouvre la source originale"))
        } else {
            content
        }
    }

    private func published(_ value: String?) -> String? {
        guard let value else { return nil }
        let fractional = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        guard let date = (try? fractional.parse(value)) ?? (try? Date.ISO8601FormatStyle().parse(value)) else { return String(value.prefix(10)) }
        return date.formatted(.dateTime.day().month(.abbreviated).hour().minute().locale(MoneyFormatter.locale(language)))
    }

    @MainActor private func load() async {
        guard let topic = topics.first(where: { $0.id == topicID }) else { return }
        isLoading = true
        failed = false
        items = []
        do {
            let page: NewsPage = try await APIClient.shared.get(topic.path + (topic.path.contains("?") ? "&" : "?") + "lang=\(language)", timeout: 25)
            guard !Task.isCancelled else { return }
            items = Array((page.items ?? []).prefix(40))
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
        }
        isLoading = false
    }
}

/// One story as the website sends it. Nothing is filled in when a field is missing.
struct InvestorPublicFeedItem: Decodable, Identifiable {
    private let stableID: String?
    private let fallbackID: String
    let title: String?
    let summary: String?
    let symbol: String?
    let source: String?
    let date: String?
    let country: String?
    let currency: String?
    let status: String?
    let actual: InvestorFeedScalar?
    let forecast: InvestorFeedScalar?
    let previous: InvestorFeedScalar?
    let originalURL: String?

    var id: String { stableID ?? symbol ?? title ?? fallbackID }

    private enum CodingKeys: String, CodingKey {
        case id, title, headline, translatedTitle, eventName, name, displayName, summary, translatedSummary
        case symbol, displaySymbol, source, sourceName, provider, screeningSource, publishedAt, dateTimeUtc, dateTime, lastScreenedAt
        case country, currency, shariahStatus, actual, forecast, previous, originalUrl, canonicalUrl, url, sourceUrl
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        func text(_ keys: [CodingKeys]) -> String? {
            for key in keys {
                if let value = try? values.decode(String.self, forKey: key), !value.isEmpty { return value }
                if let value = try? values.decode(InvestorFeedScalar.self, forKey: key), !value.text.isEmpty { return value.text }
            }
            return nil
        }
        stableID = text([.id])
        title = text([.translatedTitle, .title, .headline, .eventName, .displayName, .name])
        summary = text([.translatedSummary, .summary])
        symbol = text([.displaySymbol, .symbol])
        source = text([.sourceName, .source, .provider, .screeningSource])
        date = text([.publishedAt, .dateTimeUtc, .dateTime, .lastScreenedAt])
        country = text([.country])
        currency = text([.currency])
        status = text([.shariahStatus])
        actual = try? values.decode(InvestorFeedScalar.self, forKey: .actual)
        forecast = try? values.decode(InvestorFeedScalar.self, forKey: .forecast)
        previous = try? values.decode(InvestorFeedScalar.self, forKey: .previous)
        originalURL = text([.originalUrl, .canonicalUrl, .url, .sourceUrl])
        fallbackID = UUID().uuidString
    }
}

struct InvestorFeedScalar: Decodable {
    let text: String
    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { text = "" }
        else if let string = try? value.decode(String.self) { text = string }
        else if let number = try? value.decode(Double.self) { text = MoneyFormatter.number(number, language: "en", digits: 0...10) }
        else if let boolean = try? value.decode(Bool.self) { text = boolean ? "true" : "false" }
        else { text = "" }
    }
}
