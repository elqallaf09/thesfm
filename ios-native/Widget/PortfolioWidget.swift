import AppIntents
import SwiftUI
import WidgetKit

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
}

private struct PortfolioEntry: TimelineEntry {
    enum State { case reading(PortfolioReading), signedOut, unavailable }
    let date: Date
    let language: String
    let state: State

    func text(_ ar: String, _ en: String, _ fr: String) -> String { language == "ar" ? ar : language == "fr" ? fr : en }
}

private struct PortfolioProvider: TimelineProvider {
    private struct Saved: Codable { let key: String; let date: Date; let reading: PortfolioReading }
    private static let savedKey = "portfolio-reading"

    func placeholder(in context: Context) -> PortfolioEntry {
        PortfolioEntry(date: .now, language: SFMWidgetKey.load()?.language ?? "ar", state: .reading(Self.sample))
    }

    func getSnapshot(in context: Context, completion: @escaping (PortfolioEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(await Self.read()) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PortfolioEntry>) -> Void) {
        Task {
            // iOS decides the exact moment. Fifteen minutes is the earliest worth asking for.
            completion(Timeline(entries: [await Self.read()], policy: .after(.now.addingTimeInterval(15 * 60))))
        }
    }

    private static func read() async -> PortfolioEntry {
        let store = UserDefaults.standard
        guard let access = SFMWidgetKey.load() else {
            store.removeObject(forKey: savedKey)
            return PortfolioEntry(date: .now, language: "ar", state: .signedOut)
        }
        // A saved reading is used only for the key, and so the account, that fetched it.
        let mark = String(access.key.suffix(6))
        let saved = store.data(forKey: savedKey).flatMap { try? JSONDecoder().decode(Saved.self, from: $0) }.flatMap { $0.key == mark ? $0 : nil }
        let base = Bundle.main.object(forInfoDictionaryKey: "SFM_API_BASE_URL") as? String ?? ""
        guard let url = URL(string: base + "/api/mobile/widget?lang=" + access.language), url.scheme == "https" else {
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

    private static let sample = PortfolioReading(value: "0.000", direction: "flat", change: "0.000", changePercent: "0.00%", holdings: [])
}

struct RefreshPortfolioIntent: AppIntent {
    static let title: LocalizedStringResource = "تحديث المحفظة"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

private struct PortfolioWidgetView: View {
    let entry: PortfolioEntry
    @Environment(\.widgetFamily) private var family

    private static let ground = Color(red: 0x31 / 255, green: 0x2E / 255, blue: 0x81 / 255)
    private static let soft = Color(red: 0xC7 / 255, green: 0xD2 / 255, blue: 0xFE / 255)
    private static let rise = Color(red: 0x7D / 255, green: 0xD3 / 255, blue: 0xFC / 255)
    private static let fall = Color(red: 0xFD / 255, green: 0xBA / 255, blue: 0x74 / 255)

    var body: some View {
        content
            .environment(\.layoutDirection, entry.language == "ar" ? .rightToLeft : .leftToRight)
            .containerBackground(Self.ground, for: .widget)
    }

    @ViewBuilder private var content: some View {
        switch entry.state {
        case .reading(let reading):
            switch family {
            case .accessoryInline: Label(inline(reading), systemImage: arrow(reading.direction)).privacySensitive()
            case .accessoryRectangular: rectangular(reading)
            case .systemSmall: small(reading)
            default: wide(reading)
            }
        case .signedOut: message(entry.text("افتح التطبيق وسجل دخولك", "Open the app and sign in", "Ouvrez l’app et connectez-vous"))
        case .unavailable: message(entry.text("ما قدرنا نجيب محفظتك الآن", "Your portfolio is unavailable now", "Portefeuille indisponible"))
        }
    }

    private var title: String { entry.text("محفظتي", "My portfolio", "Mon portefeuille") }
    private var updated: String {
        let locale = Locale(identifier: entry.language == "ar" ? "ar_KW@numbers=latn" : entry.language == "fr" ? "fr_FR" : "en_US")
        return entry.text("تحدّث ", "Updated ", "Mis à jour ") + entry.date.formatted(.dateTime.hour().minute().locale(locale))
    }

    private func inline(_ reading: PortfolioReading) -> String { [reading.value, reading.changePercent].compactMap { $0 }.joined(separator: " ") }
    private func arrow(_ direction: String?) -> String { direction == "up" ? "arrow.up" : direction == "down" ? "arrow.down" : "minus" }
    private func tone(_ direction: String?) -> Color { direction == "up" ? Self.rise : direction == "down" ? Self.fall : Self.soft }

    private func spoken(_ direction: String?) -> String {
        direction == "up" ? entry.text("صعود", "Up", "Hausse") : direction == "down" ? entry.text("نزول", "Down", "Baisse") : entry.text("بدون تغير", "Unchanged", "Inchangé")
    }

    private func move(_ value: String, _ direction: String?) -> some View {
        HStack(spacing: 3) {
            Image(systemName: arrow(direction)).font(.caption2.weight(.heavy))
            Text(value).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundStyle(tone(direction))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken(direction) + " " + value)
    }

    private var refresh: some View {
        Button(intent: RefreshPortfolioIntent()) {
            Image(systemName: "arrow.clockwise").font(.footnote.weight(.bold)).foregroundStyle(Self.soft).frame(width: 30, height: 30).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(entry.text("تحديث", "Refresh", "Actualiser"))
    }

    private func small(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(title).font(.footnote.weight(.semibold)).foregroundStyle(Self.soft); Spacer(); refresh }
            Spacer(minLength: 0)
            Text(reading.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5).privacySensitive()
            if let change = reading.change {
                VStack(alignment: .leading, spacing: 1) {
                    move(change, reading.direction)
                    if let percent = reading.changePercent { Text(percent).foregroundStyle(tone(reading.direction)) }
                }
                .font(.footnote.weight(.bold))
                .privacySensitive()
            }
            Text(updated).font(.caption2).foregroundStyle(Self.soft).lineLimit(1)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func wide(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.footnote.weight(.semibold)).foregroundStyle(Self.soft)
                    Text(reading.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6).privacySensitive()
                }
                Spacer(minLength: 8)
                if let change = reading.change {
                    VStack(alignment: .trailing, spacing: 1) {
                        move(change, reading.direction)
                        if let percent = reading.changePercent { Text(percent).foregroundStyle(tone(reading.direction)) }
                    }
                    .font(.footnote.weight(.bold))
                    .privacySensitive()
                }
                refresh
            }
            ForEach(Array(reading.holdings.prefix(family == .systemLarge ? 6 : 2).enumerated()), id: \.offset) { _, holding in
                HStack(spacing: 8) {
                    Text(String(holding.symbol.prefix(3))).font(.caption2.weight(.heavy))
                        .frame(width: 32, height: family == .systemLarge ? 32 : 24)
                        .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                        .accessibilityHidden(true)
                    Text(holding.name).font(.footnote.weight(.semibold)).lineLimit(1)
                    Spacer(minLength: 6)
                    if family == .systemLarge { Text(holding.value).font(.caption).foregroundStyle(Self.soft).lineLimit(1).privacySensitive() }
                    move(holding.percent, holding.direction).font(.footnote.weight(.bold)).privacySensitive()
                }
                .accessibilityElement(children: .combine)
            }
            Spacer(minLength: 0)
            Text(updated).font(.caption2).foregroundStyle(Self.soft)
        }
        .foregroundStyle(.white)
    }

    private func rectangular(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title).font(.caption.weight(.semibold))
            Text(reading.value).font(.headline).lineLimit(1).minimumScaleFactor(0.6)
            if let percent = reading.changePercent { Label(percent, systemImage: arrow(reading.direction)).font(.caption.weight(.bold)) }
        }
        .privacySensitive()
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func message(_ text: String) -> some View {
        switch family {
        case .accessoryInline: Text(title)
        case .accessoryRectangular: Text(text).font(.caption)
        default:
            VStack(alignment: .leading, spacing: 8) {
                Text(title).font(.footnote.weight(.semibold)).foregroundStyle(Self.soft)
                Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

private struct PortfolioWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.thesfm.investor.portfolio", provider: PortfolioProvider()) { PortfolioWidgetView(entry: $0) }
            .configurationDisplayName("محفظتي")
            .description("قيمة استثماراتك والصعود والنزول اليوم.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct SFMInvestorWidgets: WidgetBundle {
    var body: some Widget { PortfolioWidget() }
}
