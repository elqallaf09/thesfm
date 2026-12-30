import SwiftUI

private struct StripQuote: Decodable {
    let price: Double?
    let changePercent: Double?
    let available: Bool?
}

private struct StripResponse: Decodable {
    let success: Bool
    let prices: [String: StripQuote]?
}

private struct StripInstrument: Identifiable {
    let id: String
    let ar: String
    let en: String

    var title: String { sfmText(ar, en, en) }
}

/// Symbols come from src/lib/market/globalMarketStrips.ts. Prices never do:
/// a missing quote stays a dash.
private enum StripRegion: String, CaseIterable {
    case gulf, indices, us, asia, forex, commodities, crypto

    var title: String {
        switch self {
        case .gulf: return sfmText("الخليج", "Gulf", "Golfe")
        case .indices: return sfmText("المؤشرات", "Indices", "Indices")
        case .us: return sfmText("أمريكا", "US", "États-Unis")
        case .asia: return sfmText("آسيا", "Asia", "Asie")
        case .forex: return sfmText("العملات", "Forex", "Devises")
        case .commodities: return sfmText("السلع", "Commodities", "Matières premières")
        case .crypto: return sfmText("الرقمية", "Crypto", "Crypto")
        }
    }

    var stripIDs: String {
        switch self {
        case .gulf: return "kuwait_boursa,saudi_tadawul,uae_dfm"
        case .indices: return "global_indices"
        case .us: return "us_nasdaq,us_nyse"
        case .asia: return "japan_tse,hongkong_hkex"
        case .forex: return "forex"
        case .commodities: return "commodities"
        case .crypto: return "crypto"
        }
    }

    var instruments: [StripInstrument] {
        switch self {
        case .gulf: return [
            StripInstrument(id: "KFH.KW", ar: "بيت التمويل الكويتي", en: "Kuwait Finance House"),
            StripInstrument(id: "NBK.KW", ar: "بنك الكويت الوطني", en: "National Bank of Kuwait"),
            StripInstrument(id: "2222.SR", ar: "أرامكو السعودية", en: "Saudi Aramco"),
            StripInstrument(id: "1120.SR", ar: "مصرف الراجحي", en: "Al Rajhi Bank"),
            StripInstrument(id: "EMAAR.DU", ar: "إعمار العقارية", en: "Emaar Properties"),
        ]
        case .indices: return [
            StripInstrument(id: "^GSPC", ar: "إس آند بي 500", en: "S&P 500"),
            StripInstrument(id: "^DJI", ar: "داو جونز", en: "Dow Jones"),
            StripInstrument(id: "^NDX", ar: "ناسداك 100", en: "Nasdaq 100"),
            StripInstrument(id: "^FTSE", ar: "فوتسي 100", en: "FTSE 100"),
            StripInstrument(id: "^N225", ar: "نيكاي 225", en: "Nikkei 225"),
        ]
        case .us: return [
            StripInstrument(id: "AAPL", ar: "أبل", en: "Apple"),
            StripInstrument(id: "MSFT", ar: "مايكروسوفت", en: "Microsoft"),
            StripInstrument(id: "NVDA", ar: "إنفيديا", en: "Nvidia"),
            StripInstrument(id: "JPM", ar: "جي بي مورغان", en: "JPMorgan Chase"),
            StripInstrument(id: "WMT", ar: "وول مارت", en: "Walmart"),
        ]
        case .asia: return [
            StripInstrument(id: "7203.T", ar: "تويوتا", en: "Toyota Motor"),
            StripInstrument(id: "6758.T", ar: "سوني", en: "Sony Group"),
            StripInstrument(id: "0700.HK", ar: "تينسنت", en: "Tencent Holdings"),
            StripInstrument(id: "9988.HK", ar: "علي بابا", en: "Alibaba Group"),
        ]
        case .forex: return [
            StripInstrument(id: "EURUSD=X", ar: "يورو / دولار", en: "EUR/USD"),
            StripInstrument(id: "GBPUSD=X", ar: "جنيه إسترليني / دولار", en: "GBP/USD"),
            StripInstrument(id: "USDJPY=X", ar: "دولار / ين ياباني", en: "USD/JPY"),
        ]
        case .commodities: return [
            StripInstrument(id: "GC=F", ar: "الذهب", en: "Gold"),
            StripInstrument(id: "SI=F", ar: "الفضة", en: "Silver"),
            StripInstrument(id: "CL=F", ar: "النفط الخام", en: "Crude Oil (WTI)"),
            StripInstrument(id: "NG=F", ar: "الغاز الطبيعي", en: "Natural Gas"),
        ]
        case .crypto: return [
            StripInstrument(id: "BTC-USD", ar: "بيتكوين", en: "Bitcoin"),
            StripInstrument(id: "ETH-USD", ar: "إيثريوم", en: "Ethereum"),
            StripInstrument(id: "SOL-USD", ar: "سولانا", en: "Solana"),
        ]
        }
    }
}

struct InvestorRootView: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @AppStorage("sfm-theme") private var theme = "dark"

    var body: some View {
        #if DEBUG
        // Lets the build script photograph this screen. Not compiled into a release.
        if UserDefaults.standard.string(forKey: "sfm-screen") == "analyst" {
            stack { InvestorOverviewView() }.sfmProductStyle(.investor, theme: theme)
        } else { tabs }
        #else
        tabs
        #endif
    }

    private var tabs: some View {
        TabView {
            stack { InvestorHomeScreen() }
                .tabItem { Label(sfmText("الأسواق", "Markets", "Marchés"), systemImage: "chart.line.uptrend.xyaxis") }
            stack { InvestorNewsView(section: "regions") }
                .tabItem { Label(sfmText("الأخبار", "News", "Actualités"), systemImage: "newspaper") }
            stack { InvestorDestinationView(destination: .resource("holdings")) }
                .tabItem { Label(sfmText("محفظتي", "Portfolio", "Portefeuille"), systemImage: "chart.pie") }
            stack { InvestorFollowScreen() }
                .tabItem { Label(sfmText("متابعة", "Follow", "Suivi"), systemImage: "eye") }
            stack { SFMAccountView(product: .investor) }
                .tabItem { Label(sfmText("حسابي", "Account", "Compte"), systemImage: "person") }
        }
        .sfmProductStyle(.investor, theme: theme)
    }

    private func stack<Root: View>(@ViewBuilder _ root: @escaping () -> Root) -> some View {
        SFMTabStack(root: root) { InvestorDestinationView(destination: $0) }
    }
}

private struct InvestorDestinationView: View {
    let destination: SFMDestination
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"

    var body: some View {
        switch destination {
        case .resource(let id): privateArea { MobileResourceView(product: "investor", resourceID: id) }
        case .addResource(let id): privateArea { MobileResourceView(product: "investor", resourceID: id, startsAdding: true) }
        case .analystOverview: InvestorOverviewView()
        case .analysis: privateArea { InvestorAdvancedAnalysisView().sfmListGround() }
        case .marketDirectory: InvestorDashboardView(feed: .markets)
        case .calendar: InvestorDashboardView(feed: .calendar)
        case .screening: InvestorDashboardView(feed: .screening)
        case .news(let section): InvestorNewsView(section: section)
        case .symbol(let code, let name): InvestorMarketAnalysisView(instrument: InvestorInstrument(code: code, name: name), language: language).sfmListGround()
        case .companies(let category): CompanyDirectoryView(category: category)
        case .account: SFMAccountView(product: .investor)
        default: SFMSectionsView(product: .investor, title: sfmText("كل الأقسام", "All sections", "Toutes les rubriques"))
        }
    }

    @ViewBuilder private func privateArea<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        if auth.isAuthenticated {
            content()
        } else {
            SFMSignInView().navigationTitle(sfmText("تسجيل الدخول", "Sign in", "Connexion"))
        }
    }
}

private struct InvestorHomeScreen: View {
    @AppStorage("sfm-language") private var language = "ar"
    @State private var region = StripRegion.gulf.rawValue
    @State private var quotes: [String: StripQuote] = [:]
    @State private var isLoading = false
    @State private var failed = false

    private var selected: StripRegion { StripRegion(rawValue: region) ?? .gulf }
    private var shortcuts: [(SFMDestination, String, String)] {
        [
            (.analystOverview, sfmText("المحلل الذكي", "Smart analyst", "Analyste intelligent"), "sparkles"),
            (.marketDirectory, sfmText("دليل الأسواق", "Market directory", "Répertoire des marchés"), "magnifyingglass"),
            (.calendar, sfmText("التقويم الاقتصادي", "Economic calendar", "Calendrier économique"), "calendar"),
            (.screening, sfmText("الأسهم الشرعية", "Shariah stocks", "Actions charia"), "checkmark.shield"),
        ]
    }

    var body: some View {
        SFMScreen(title: sfmText("الأسواق", "Markets", "Marchés")) {
            SFMChips(options: StripRegion.allCases.map { ($0.rawValue, $0.title) }, selection: $region)
            if failed {
                SFMNotice(
                    title: sfmText("تعذر تحميل الأسعار", "Could not load prices", "Impossible de charger les cours"),
                    message: sfmText("تحقق من الاتصال ثم أعد المحاولة.", "Check your connection and retry.", "Vérifiez votre connexion et réessayez."),
                    retry: { Task { await load() } }
                )
            }
            SFMRowGroup(items: selected.instruments) { instrument in
                NavigationLink(value: SFMDestination.symbol(instrument.id, instrument.title)) { row(instrument) }.buttonStyle(.plain)
            }
            .overlay(alignment: .topTrailing) { if isLoading { ProgressView().padding(12) } }
            Text(sfmText("قد تكون الأسعار متأخرة، وهي للمعلومات وليست توصية.", "Prices may be delayed. For information only, not advice.", "Les cours peuvent être différés. À titre d’information uniquement."))
                .font(.footnote).foregroundStyle(SFMPalette.muted)

            SFMHeading(text: sfmText("التحليل والمتابعة", "Analysis and follow-up", "Analyse et suivi"))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(shortcuts, id: \.0) { destination, title, icon in
                    NavigationLink(value: destination) { SFMTile(title: title, icon: icon) }.buttonStyle(.plain)
                }
            }
            NavigationLink(value: SFMDestination.sections) {
                SFMPanel(padding: 14) { SFMRow(title: sfmText("كل الأقسام", "All sections", "Toutes les rubriques"), icon: "square.grid.2x2", showsChevron: true) }
            }
            .buttonStyle(.plain)
        }
        .task(id: region) { await load() }
        .refreshable { await load() }
    }

    /// The strips endpoint quotes Boursa Kuwait in fils, as the website's strips do.
    private func priceText(_ price: Double, symbol: String) -> String {
        guard symbol.hasSuffix(".KW") else { return MoneyFormatter.number(price, language: language, digits: 2...4) }
        return MoneyFormatter.number(price, language: language, digits: 0...1) + " " + sfmText("فلس", "fils", "fils")
    }

    private func row(_ instrument: StripInstrument) -> some View {
        let quote = quotes[instrument.id]
        let usable = quote?.available == true
        let change = usable ? quote?.changePercent : nil
        let price = usable ? quote?.price : nil
        return SFMRow(
            title: instrument.title,
            detail: price.map { priceText($0, symbol: instrument.id) },
            value: change.map { ($0 > 0 ? "+" : "") + MoneyFormatter.number($0, language: "en", digits: 2...2) + "%" } ?? "—",
            valueColor: change.map { $0 > 0 ? SFMPalette.rise : $0 < 0 ? SFMPalette.fall : SFMPalette.text } ?? SFMPalette.muted
        )
    }

    @MainActor private func load() async {
        isLoading = true
        failed = false
        quotes = [:]
        do {
            let response: StripResponse = try await APIClient.shared.get("/api/market-strips?ids=\(selected.stripIDs)")
            guard !Task.isCancelled else { return }
            quotes = response.prices ?? [:]
            failed = !response.success
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
        }
        isLoading = false
    }
}

private struct InvestorFollowScreen: View {
    @AppStorage("sfm-language") private var language = "ar"

    var body: some View {
        SFMScreen(title: sfmText("متابعة", "Follow", "Suivi")) {
            ForEach(SectionDirectory.groups(for: .investor).filter { $0.id == "follow" || $0.id == "trading" }) { group in
                VStack(alignment: .leading, spacing: 10) {
                    SFMHeading(text: group.title)
                    SFMRowGroup(items: group.items) { SFMSectionLink(item: $0) }
                }
            }
        }
    }
}
