import SwiftUI

/// One reading from /api/ai-analyst/readings, the same source as the website's analyst overview.
private struct AnalystReading: Decodable, Identifiable {
    struct Strategy: Decodable, Identifiable {
        let id: String
        let score: Double
    }

    let symbol: String
    let assetType: String
    let currency: String?
    let price: Double?
    let changePercent: Double?
    let readingAsOf: String?
    let source: String?
    let tone: String
    let trend: String?
    let rsi: Double?
    let risk: String?
    let support: Double?
    let resistance: Double?
    let regime: String?
    let agreementPercent: Double?
    let volatilityPercent: Double?
    let drawdownPercent: Double?
    let samples: Int
    let strategies: [Strategy]

    var id: String { symbol }

    var name: String {
        switch symbol {
        case "AAPL": return sfmText("أبل", "Apple", "Apple")
        case "MSFT": return sfmText("مايكروسوفت", "Microsoft", "Microsoft")
        case "NVDA": return sfmText("إنفيديا", "Nvidia", "Nvidia")
        case "SPY": return sfmText("صندوق إس آند بي 500", "S&P 500 fund", "Fonds S&P 500")
        case "GLD": return sfmText("صندوق الذهب", "Gold fund", "Fonds or")
        case "KFH.KW": return sfmText("بيت التمويل", "Kuwait Finance House", "Kuwait Finance House")
        case "BTCUSD": return sfmText("بتكوين", "Bitcoin", "Bitcoin")
        case "ETHUSD": return sfmText("إيثريوم", "Ethereum", "Ethereum")
        default: return symbol
        }
    }

    var toneTitle: String {
        switch tone {
        case "positive": return sfmText("إيجابي", "Positive", "Positive")
        case "watch": return sfmText("مراقبة", "Watch", "À surveiller")
        case "negative": return sfmText("سلبي", "Negative", "Négative")
        default: return sfmText("بيانات غير كافية", "Not enough data", "Données insuffisantes")
        }
    }

    var toneColor: Color { tone == "positive" ? SFMPalette.rise : tone == "negative" ? SFMPalette.fall : SFMPalette.muted }
}

private struct ReadingsResponse: Decodable {
    let ok: Bool
    let readings: [AnalystReading]
}

struct InvestorOverviewView: View {
    @AppStorage("sfm-language") private var language = "ar"
    @State private var readings: [AnalystReading] = []
    @State private var selected = ""
    @State private var isLoading = false
    @State private var failed = false

    private var current: AnalystReading? { readings.first { $0.symbol == selected } ?? readings.first }

    var body: some View {
        SFMScreen(title: sfmText("المحلل الذكي", "Smart analyst", "Analyste intelligent")) {
            SFMHeading(text: sfmText("قراءات الأصول", "Asset readings", "Lectures des actifs"))
            Text(sfmText("تُحسب بالقواعد نفسها لكل أصل. اختر أصلاً لعرض تفاصيله.", "The same rules score every asset. Choose one to see its details.", "Les mêmes règles notent chaque actif. Choisissez-en un pour voir le détail."))
                .font(.subheadline).foregroundStyle(SFMPalette.muted)
            if isLoading && readings.isEmpty {
                ProgressView().frame(maxWidth: .infinity, minHeight: 120)
            } else if failed && readings.isEmpty {
                SFMNotice(
                    title: sfmText("تعذر تحميل القراءات", "Could not load the readings", "Impossible de charger les lectures"),
                    message: sfmText("أعد المحاولة بعد قليل.", "Try again shortly.", "Réessayez bientôt."),
                    retry: { Task { await load() } }
                )
            } else {
                SFMRowGroup(items: readings) { item in
                    Button { selected = item.symbol } label: { row(item) }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(item.id == current?.id ? .isSelected : [])
                }
                if let current { details(current) }
            }
            NavigationLink(value: SFMDestination.page("analyst", [:])) {
                SFMPanel(padding: 14) {
                    SFMRow(title: sfmText("حلّل أي أصل وقارن واسأل", "Analyse, compare and ask", "Analyser, comparer et demander"), icon: "sparkles", showsChevron: true)
                }
            }
            .buttonStyle(.plain)
            Text(sfmText("للمعلومات، وليست توصية بالشراء أو البيع.", "For information only, not advice to buy or sell.", "À titre d’information, pas un conseil d’achat ou de vente."))
                .font(.footnote).foregroundStyle(SFMPalette.muted)
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func row(_ item: AnalystReading) -> some View {
        HStack(spacing: 10) {
            Image(systemName: item.id == current?.id ? "largecircle.fill.circle" : "circle")
                .foregroundStyle(.tint).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.name).font(.body.weight(.medium))
                Text(item.toneTitle).font(.footnote.weight(.semibold)).foregroundStyle(item.toneColor)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Text(verbatim: price(item.price, item.currency)).font(.body.weight(.semibold).monospacedDigit())
                Text(verbatim: percent(item.changePercent)).font(.footnote.monospacedDigit())
                    .foregroundStyle((item.changePercent ?? 0) > 0 ? SFMPalette.rise : (item.changePercent ?? 0) < 0 ? SFMPalette.fall : SFMPalette.muted)
            }
        }
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }

    private func details(_ item: AnalystReading) -> some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 16) {
                SFMHeading(text: item.name)
                if item.tone == "unavailable" {
                    Text(sfmText("لا يتوفر تاريخ أسعار كافٍ لحساب قراءة لهذا الأصل حالياً.", "There is not enough price history to score this asset right now.", "L’historique de prix ne suffit pas pour noter cet actif."))
                        .foregroundStyle(SFMPalette.muted)
                } else {
                    range(item)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 14) {
                        SFMFigure(title: sfmText("الاتجاه", "Trend", "Tendance"), value: trend(item.trend))
                        SFMFigure(title: sfmText("المخاطر", "Risk", "Risque"), value: risk(item.risk))
                        SFMFigure(title: sfmText("حالة السوق", "Market state", "État du marché"), value: regime(item.regime))
                        SFMFigure(title: sfmText("توافق الاستراتيجيات", "Strategy agreement", "Accord des stratégies"), value: number(item.agreementPercent, "%", 0))
                        SFMFigure(title: sfmText("مؤشر القوة RSI", "RSI strength", "Force RSI"), value: number(item.rsi, "", 1))
                        SFMFigure(title: sfmText("التذبذب السنوي", "Yearly volatility", "Volatilité annuelle"), value: number(item.volatilityPercent, "%", 1))
                        SFMFigure(title: sfmText("أكبر تراجع", "Largest drop", "Plus forte baisse"), value: number(item.drawdownPercent, "%", 1))
                    }
                    if !item.strategies.isEmpty { strategies(item.strategies) }
                    Text(verbatim: evidence(item)).font(.footnote).foregroundStyle(SFMPalette.muted)
                }
            }
        }
    }

    /// A price axis runs low to high, left to right, in every language.
    @ViewBuilder private func range(_ item: AnalystReading) -> some View {
        if let support = item.support, let resistance = item.resistance, let last = item.price, resistance > support {
            let position = min(1, max(0, (last - support) / (resistance - support)))
            VStack(alignment: .leading, spacing: 8) {
                Text(sfmText("موقع السعر بين الدعم والمقاومة", "Price between support and resistance", "Prix entre support et résistance")).font(.subheadline.weight(.semibold))
                VStack(spacing: 6) {
                    GeometryReader { area in
                        ZStack(alignment: .leading) {
                            Capsule().fill(SFMPalette.raised).frame(height: 8)
                            Circle().fill(.tint).frame(width: 18, height: 18).offset(x: (area.size.width - 18) * position)
                        }
                        .frame(maxHeight: .infinity)
                    }
                    .frame(height: 20)
                    HStack {
                        Text(verbatim: price(support, nil))
                        Spacer()
                        Text(verbatim: price(resistance, nil))
                    }
                    .font(.footnote.monospacedDigit()).foregroundStyle(SFMPalette.muted)
                }
                .environment(\.layoutDirection, .leftToRight)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func strategies(_ items: [AnalystReading.Strategy]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(sfmText("درجات الاستراتيجيات من 100", "Strategy scores out of 100", "Notes des stratégies sur 100")).font(.subheadline.weight(.semibold))
            ForEach(items) { item in
                HStack(spacing: 12) {
                    Text(strategy(item.id)).font(.footnote).frame(width: 130, alignment: .leading)
                    ProgressView(value: min(100, max(0, item.score)), total: 100)
                    Text(verbatim: MoneyFormatter.number(item.score, language: language, digits: 0...0)).font(.footnote.weight(.semibold).monospacedDigit()).frame(width: 30, alignment: .trailing)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func strategy(_ id: String) -> String {
        switch id {
        case "trend": return sfmText("اتباع الاتجاه", "Trend following", "Suivi de tendance")
        case "momentum": return sfmText("الزخم", "Momentum", "Momentum")
        case "support_resistance": return sfmText("الدعم والمقاومة", "Support and resistance", "Support et résistance")
        case "breakout": return sfmText("الاختراق مع الحجم", "Breakout with volume", "Cassure avec volume")
        case "mean_reversion": return sfmText("العودة للمتوسط", "Mean reversion", "Retour à la moyenne")
        case "volume_confirmation": return sfmText("تأكيد الحجم", "Volume confirmation", "Confirmation du volume")
        default: return id
        }
    }

    private func trend(_ value: String?) -> String {
        switch value {
        case "bullish": return sfmText("صاعد", "Rising", "Haussière")
        case "bearish": return sfmText("هابط", "Falling", "Baissière")
        case "neutral": return sfmText("عرضي", "Sideways", "Latérale")
        default: return "—"
        }
    }

    private func risk(_ value: String?) -> String {
        switch value {
        case "low": return sfmText("منخفضة", "Low", "Faible")
        case "medium": return sfmText("متوسطة", "Medium", "Moyen")
        case "high": return sfmText("مرتفعة", "High", "Élevé")
        default: return "—"
        }
    }

    private func regime(_ value: String?) -> String {
        switch value {
        case "trending": return sfmText("باتجاه واضح", "Trending", "Directionnel")
        case "ranging": return sfmText("عرضي", "Ranging", "Latéral")
        case "mixed": return sfmText("انتقالي", "In transition", "En transition")
        default: return "—"
        }
    }

    private func price(_ value: Double?, _ currency: String?) -> String {
        guard let value else { return "—" }
        let digits = value < 10 ? 3 : 2
        return [MoneyFormatter.number(value, language: language, digits: digits...digits), currency].compactMap { $0 }.joined(separator: " ")
    }

    private func percent(_ value: Double?) -> String {
        guard let value else { return "—" }
        return (value > 0 ? "+" : "") + MoneyFormatter.number(value, language: "en", digits: 2...2) + "%"
    }

    private func number(_ value: Double?, _ suffix: String, _ digits: Int) -> String {
        value.map { MoneyFormatter.number($0, language: language, digits: digits...digits) + suffix } ?? "—"
    }

    private func evidence(_ item: AnalystReading) -> String {
        let days = sfmText("يوم تداول", "trading days", "jours de bourse")
        return ["\(item.samples) \(days)", item.readingAsOf, item.source].compactMap { $0 }.joined(separator: " · ")
    }

    @MainActor private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let response: ReadingsResponse = try await APIClient.shared.get("/api/ai-analyst/readings", timeout: 30)
            guard !Task.isCancelled else { return }
            readings = response.readings
            failed = !response.ok || response.readings.isEmpty
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
        }
    }
}
