import SwiftUI
import WidgetKit

private struct WatchProvider: TimelineProvider {
    func placeholder(in context: Context) -> PortfolioEntry {
        PortfolioEntry(date: .now, language: SFMWidgetKey.load()?.language ?? "ar", state: .reading(PortfolioReading(value: "0.000", direction: "flat", change: "0.000", changePercent: "0.00%", holdings: [])))
    }

    func getSnapshot(in context: Context, completion: @escaping (PortfolioEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(await PortfolioSource.read(allHoldings: true)) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PortfolioEntry>) -> Void) {
        // watchOS decides the exact moment. Fifteen minutes is the earliest worth asking for.
        Task { completion(Timeline(entries: [await PortfolioSource.read(allHoldings: true)], policy: .after(.now.addingTimeInterval(15 * 60)))) }
    }
}

private struct WatchPortfolioWidgetView: View {
    let entry: PortfolioEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        content
            .environment(\.layoutDirection, entry.language == "ar" ? .rightToLeft : .leftToRight)
            .containerBackground(PortfolioLook.ground, for: .widget)
    }

    @ViewBuilder private var content: some View {
        if case .reading(let reading) = entry.state {
            let arrow = PortfolioLook.arrow(reading.direction), tone = PortfolioLook.tone(reading.direction), percent = reading.changePercent.map(PortfolioReading.size) ?? "—"
            switch family {
            case .accessoryInline: Label(PortfolioReading.amount(reading.value) + " " + (reading.changePercent.map(PortfolioReading.percent) ?? ""), systemImage: arrow).privacySensitive()
            case .accessoryCircular:
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) {
                        Image(systemName: arrow).font(.caption.weight(.heavy))
                        Text(percent).font(.caption2.weight(.bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
                    }
                    .foregroundStyle(tone)
                    .padding(4)
                    .privacySensitive()
                }
                .widgetAccentable()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(entry.title + ", " + entry.spoken(reading.direction) + " " + percent)
            case .accessoryCorner:
                Image(systemName: arrow).font(.title3.weight(.bold)).foregroundStyle(tone).widgetAccentable()
                    .widgetLabel { Text(percent).privacySensitive() }
            default:
                VStack(alignment: .leading, spacing: 0) {
                    Label(entry.title, systemImage: "chart.line.uptrend.xyaxis").font(.caption.weight(.semibold)).foregroundStyle(PortfolioLook.soft).widgetAccentable()
                    Text(PortfolioReading.amount(reading.value)).font(.title3.weight(.bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                    HStack(spacing: 8) {
                        if let change = reading.change { WatchMove(entry: entry, value: PortfolioReading.amount(change), direction: reading.direction) }
                        if let percent = reading.changePercent { Text(PortfolioReading.percent(percent)).foregroundStyle(tone).lineLimit(1).minimumScaleFactor(0.7) }
                    }
                    .font(.caption.weight(.bold))
                }
                .foregroundStyle(.white)
                .privacySensitive()
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            WatchWidgetMessage(entry: entry)
        }
    }
}

private struct WatchMoversView: View {
    let entry: PortfolioEntry

    var body: some View {
        content
            .environment(\.layoutDirection, entry.language == "ar" ? .rightToLeft : .leftToRight)
            .containerBackground(PortfolioLook.ground, for: .widget)
    }

    @ViewBuilder private var content: some View {
        if case .reading(let reading) = entry.state {
            let movers = Array(reading.movers.prefix(2))
            if movers.isEmpty {
                Text(entry.text("ما تحرك شي من أسهمك اليوم", "None of your holdings moved today", "Aucun de vos titres n’a bougé")).font(.caption).foregroundStyle(.white)
            } else {
                VStack(spacing: 6) {
                    ForEach(Array(movers.enumerated()), id: \.offset) { _, holding in WatchHolding(entry: entry, holding: holding) }
                }
                .foregroundStyle(.white)
            }
        } else {
            WatchWidgetMessage(entry: entry)
        }
    }
}

private struct WatchWidgetMessage: View {
    let entry: PortfolioEntry
    @Environment(\.widgetFamily) private var family

    private var isSignedOut: Bool { if case .signedOut = entry.state { true } else { false } }

    var body: some View {
        switch family {
        case .accessoryInline: Text(entry.title)
        case .accessoryCircular, .accessoryCorner: Image(systemName: isSignedOut ? "iphone" : "wifi.slash").accessibilityLabel(text)
        default: Text(text).font(.caption).foregroundStyle(.white).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var text: String {
        isSignedOut ? entry.text("افتح SFM Investor في آيفونك", "Open SFM Investor on your iPhone", "Ouvrez SFM Investor sur votre iPhone")
            : entry.text("ما قدرنا نجيب محفظتك الآن", "Your portfolio is unavailable now", "Portefeuille indisponible")
    }
}

private struct WatchPortfolioWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.thesfm.investor.watch.portfolio", provider: WatchProvider()) { WatchPortfolioWidgetView(entry: $0) }
            .configurationDisplayName("محفظتي")
            .description("قيمة استثماراتك والصعود والنزول اليوم.")
            .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

private struct WatchMoversWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.thesfm.investor.watch.movers", provider: WatchProvider()) { WatchMoversView(entry: $0) }
            .configurationDisplayName("أكثر سهمين تحركوا")
            .description("السهمين اللي تحركوا أكثر شي في محفظتك اليوم.")
            .supportedFamilies([.accessoryRectangular])
    }
}

@main
struct SFMInvestorWatchWidgets: WidgetBundle {
    var body: some Widget {
        WatchPortfolioWidget()
        WatchMoversWidget()
    }
}
