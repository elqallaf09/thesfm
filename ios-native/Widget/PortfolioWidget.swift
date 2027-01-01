import AppIntents
import SwiftUI
import WidgetKit

private struct PortfolioProvider: TimelineProvider {
    func placeholder(in context: Context) -> PortfolioEntry {
        PortfolioEntry(date: .now, language: SFMWidgetKey.load()?.language ?? "ar", state: .reading(Self.sample))
    }

    func getSnapshot(in context: Context, completion: @escaping (PortfolioEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(await PortfolioSource.read()) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PortfolioEntry>) -> Void) {
        Task {
            // iOS decides the exact moment. Fifteen minutes is the earliest worth asking for.
            completion(Timeline(entries: [await PortfolioSource.read()], policy: .after(.now.addingTimeInterval(15 * 60))))
        }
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

    var body: some View {
        content
            .environment(\.layoutDirection, entry.language == "ar" ? .rightToLeft : .leftToRight)
            .containerBackground(PortfolioLook.ground, for: .widget)
    }

    @ViewBuilder private var content: some View {
        switch entry.state {
        case .reading(let reading):
            switch family {
            case .accessoryInline: Label(inline(reading), systemImage: PortfolioLook.arrow(reading.direction)).privacySensitive()
            case .accessoryRectangular: rectangular(reading)
            case .systemSmall: small(reading)
            default: wide(reading)
            }
        case .signedOut: message(entry.text("افتح التطبيق وسجل دخولك", "Open the app and sign in", "Ouvrez l’app et connectez-vous"))
        case .unavailable: message(entry.text("ما قدرنا نجيب محفظتك الآن", "Your portfolio is unavailable now", "Portefeuille indisponible"))
        }
    }

    private func inline(_ reading: PortfolioReading) -> String { [reading.value, reading.changePercent].compactMap { $0 }.joined(separator: " ") }
    private func move(_ value: String, _ direction: String?) -> some View {
        HStack(spacing: 3) {
            Image(systemName: PortfolioLook.arrow(direction)).font(.caption2.weight(.heavy))
            Text(value).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundStyle(PortfolioLook.tone(direction))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.spoken(direction) + " " + value)
    }

    private var refresh: some View {
        Button(intent: RefreshPortfolioIntent()) {
            Image(systemName: "arrow.clockwise").font(.footnote.weight(.bold)).foregroundStyle(PortfolioLook.soft).frame(width: 30, height: 30).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(entry.text("تحديث", "Refresh", "Actualiser"))
    }

    private func small(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(entry.title).font(.footnote.weight(.semibold)).foregroundStyle(PortfolioLook.soft); Spacer(); refresh }
            Spacer(minLength: 0)
            Text(reading.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5).privacySensitive()
            if let change = reading.change {
                VStack(alignment: .leading, spacing: 1) {
                    move(change, reading.direction)
                    if let percent = reading.changePercent { Text(percent).foregroundStyle(PortfolioLook.tone(reading.direction)) }
                }
                .font(.footnote.weight(.bold))
                .privacySensitive()
            }
            Text(entry.updated).font(.caption2).foregroundStyle(PortfolioLook.soft).lineLimit(1)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func wide(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(entry.title).font(.footnote.weight(.semibold)).foregroundStyle(PortfolioLook.soft)
                    Text(reading.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6).privacySensitive()
                }
                Spacer(minLength: 8)
                if let change = reading.change {
                    VStack(alignment: .trailing, spacing: 1) {
                        move(change, reading.direction)
                        if let percent = reading.changePercent { Text(percent).foregroundStyle(PortfolioLook.tone(reading.direction)) }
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
                    if family == .systemLarge { Text(holding.value).font(.caption).foregroundStyle(PortfolioLook.soft).lineLimit(1).privacySensitive() }
                    move(holding.percent, holding.direction).font(.footnote.weight(.bold)).privacySensitive()
                }
                .accessibilityElement(children: .combine)
            }
            Spacer(minLength: 0)
            Text(entry.updated).font(.caption2).foregroundStyle(PortfolioLook.soft)
        }
        .foregroundStyle(.white)
    }

    private func rectangular(_ reading: PortfolioReading) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(entry.title).font(.caption.weight(.semibold))
            Text(reading.value).font(.headline).lineLimit(1).minimumScaleFactor(0.6)
            if let percent = reading.changePercent { Label(percent, systemImage: PortfolioLook.arrow(reading.direction)).font(.caption.weight(.bold)) }
        }
        .privacySensitive()
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func message(_ text: String) -> some View {
        switch family {
        case .accessoryInline: Text(entry.title)
        case .accessoryRectangular: Text(text).font(.caption)
        default:
            VStack(alignment: .leading, spacing: 8) {
                Text(entry.title).font(.footnote.weight(.semibold)).foregroundStyle(PortfolioLook.soft)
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
