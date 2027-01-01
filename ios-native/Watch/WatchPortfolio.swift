import SwiftUI

/// Pieces shared by the watch app and its widgets.
extension PortfolioReading {
    /// A watch is narrow, so the amount is shown without its currency. The marks around it
    /// keep a plus or minus before the number in Arabic.
    static func amount(_ text: String) -> String { "\u{2066}" + number(text) + "\u{2069}" }
    static func percent(_ text: String) -> String { "\u{2066}" + number(text) + "%\u{2069}" }
    /// Beside an arrow, which already says which way, the sign is dropped.
    static func size(_ percent: String) -> String { number(percent).trimmingCharacters(in: CharacterSet(charactersIn: "+-−")) + "%" }

    private static func number(_ text: String) -> String {
        text.range(of: #"[+\-−]?\d(?:[\d.,\s]*\d)?"#, options: .regularExpression).map { String(text[$0]) } ?? text
    }
}

struct WatchMove: View {
    let entry: PortfolioEntry
    let value: String
    let direction: String?

    var body: some View {
        HStack(spacing: 3) {
            Image(systemName: PortfolioLook.arrow(direction)).font(.caption2.weight(.heavy))
            Text(value).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundStyle(PortfolioLook.tone(direction))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.spoken(direction) + " " + value)
    }
}

struct WatchHolding: View {
    let entry: PortfolioEntry
    let holding: PortfolioReading.Holding

    var body: some View {
        // A long name needs the room of the symbol.
        ViewThatFits(in: .horizontal) {
            row(showsSymbol: true)
            row(showsSymbol: false)
        }
        .accessibilityElement(children: .combine)
    }

    private func row(showsSymbol: Bool) -> some View {
        HStack(spacing: 6) {
            if showsSymbol {
                Text(String(holding.symbol.prefix(3))).font(.caption2.weight(.heavy)).lineLimit(1).minimumScaleFactor(0.7)
                    .frame(width: 30, height: 20)
                    .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .accessibilityHidden(true)
            }
            Text(holding.name).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(showsSymbol ? 1 : 0.8)
            Spacer(minLength: 4)
            WatchMove(entry: entry, value: PortfolioReading.size(holding.percent), direction: holding.direction).font(.footnote.weight(.bold)).privacySensitive()
        }
    }
}
