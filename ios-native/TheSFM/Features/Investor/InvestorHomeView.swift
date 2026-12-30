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
            StripInstrument(id: "EMAAR.AE", ar: "إعمار العقارية", en: "Emaar Properties"),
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

    var body: some View {
        #if DEBUG
        // Lets the build script photograph this screen. Not compiled into a release.
        if UserDefaults.standard.string(forKey: "sfm-screen") == "analyst" {
            stack { InvestorOverviewView() }
        } else if let page = UserDefaults.standard.string(forKey: "sfm-page") {
            stack { SFMPageView(page: page, params: ["symbol": UserDefaults.standard.string(forKey: "sfm-symbol") ?? "KFH.KW"]) }
        } else if UserDefaults.standard.string(forKey: "sfm-screen") == "login" {
            SFMLoginView()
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
            stack { SFMPageView(page: "portfolio") }
                .tabItem { Label(sfmText("محفظتي", "Portfolio", "Portefeuille"), systemImage: "chart.pie") }
            stack { InvestorFollowScreen() }
                .tabItem { Label(sfmText("متابعة", "Follow", "Suivi"), systemImage: "eye") }
            stack { SFMAccountView(product: .investor) }
                .tabItem { Label(sfmText("حسابي", "Account", "Compte"), systemImage: "person") }
        }
        .task(id: [auth.identityRevision.uuidString, language, String(auth.isAuthenticated && !auth.isDeviceLocked)]) {
            guard auth.isAuthenticated, !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
            await SFMWidgetLink.connect(token, language: language)
        }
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
        case .news(let section): InvestorNewsView(section: section)
        case .page(let page, let params): SFMPageView(page: page, params: params)
        case .companies(let category): CompanyDirectoryView(category: category)
        case .account: SFMAccountView(product: .investor)
        default: SFMSectionsView(product: .investor, title: sfmText("كل الأقسام", "All sections", "Toutes les rubriques"))
        }
    }

    @ViewBuilder private func privateArea<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        if auth.isAuthenticated {
            content()
        } else {
            SFMLoginView()
        }
    }
}

private struct InvestorHomeScreen: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var region = StripRegion.gulf.rawValue
    @State private var quotes: [String: StripQuote] = [:]
    @State private var isLoading = false
    @State private var failed = false

    private var selected: StripRegion { StripRegion(rawValue: region) ?? .gulf }
    private struct Tool: Identifiable {
        let destination: SFMDestination
        let title: String
        let detail: String
        let icon: String
        var id: SFMDestination { destination }
    }

    private var tools: [Tool] {
        [
            Tool(destination: .analystOverview, title: sfmText("المحلل الذكي", "Smart analyst", "Analyste intelligent"), detail: sfmText("قراءة أي سهم", "Read any stock", "Lire toute action"), icon: "sparkles"),
            Tool(destination: .page("shariah", [:]), title: sfmText("الأسهم الشرعية", "Shariah stocks", "Actions charia"), detail: sfmText("متوافق أو لا", "Compliant or not", "Conforme ou non"), icon: "checkmark.shield"),
            Tool(destination: .page("calendar", [:]), title: sfmText("التقويم", "Calendar", "Calendrier"), detail: sfmText("أحداث الأسبوع", "This week’s events", "Événements de la semaine"), icon: "calendar"),
            Tool(destination: .page("recommendations", [:]), title: sfmText("التوصيات", "Recommendations", "Recommandations"), detail: sfmText("إشارات آخر مسح", "Latest scan signals", "Signaux du dernier scan"), icon: "scope"),
        ]
    }

    var body: some View {
        SFMScreen(title: sfmText("الأسواق", "Markets", "Marchés")) {
            if auth.isAuthenticated { InvestorPortfolioStrip() }
            SFMChips(options: StripRegion.allCases.map { ($0.rawValue, $0.title) }, selection: $region)
            if failed {
                SFMNotice(
                    title: sfmText("تعذر تحميل الأسعار", "Could not load prices", "Impossible de charger les cours"),
                    message: sfmText("تحقق من الاتصال ثم أعد المحاولة.", "Check your connection and retry.", "Vérifiez votre connexion et réessayez."),
                    retry: { Task { await load() } }
                )
            }
            SFMRowGroup(items: selected.instruments) { instrument in
                NavigationLink(value: SFMDestination.page("asset", ["symbol": instrument.id, "name": instrument.title])) { row(instrument) }.buttonStyle(.plain)
            }
            .overlay(alignment: .topTrailing) { if isLoading { ProgressView().padding(12) } }
            Text(sfmText("قد تكون الأسعار متأخرة، وهي للمعلومات وليست توصية.", "Prices may be delayed. For information only, not advice.", "Les cours peuvent être différés. À titre d’information uniquement."))
                .font(.footnote).foregroundStyle(SFMPalette.muted)

            HStack {
                SFMHeading(text: sfmText("أدواتك", "Your tools", "Vos outils"))
                Spacer(minLength: 8)
                NavigationLink(sfmText("كل الأقسام", "All sections", "Toutes les rubriques"), value: SFMDestination.sections)
                    .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(tools) { tool in
                    NavigationLink(value: tool.destination) { SFMToolCard(title: tool.title, detail: tool.detail, icon: tool.icon) }.buttonStyle(.plain)
                }
            }
        }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                NavigationLink(value: SFMDestination.page("markets", [:])) { Label(sfmText("ابحث عن سهم", "Find a stock", "Trouver une action"), systemImage: "magnifyingglass") }
            }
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
        return HStack(spacing: 12) {
            SFMAssetLogo(symbol: instrument.id, name: instrument.title, size: 44)
            Text(instrument.title).font(.body.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Text(price.map { priceText($0, symbol: instrument.id) } ?? "—").font(.body.weight(.bold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
                if let change {
                    HStack(spacing: 4) {
                        if change != 0 { Image(systemName: change > 0 ? "arrow.up" : "arrow.down").font(.caption2.weight(.bold)) }
                        Text((change > 0 ? "+" : "") + MoneyFormatter.number(change, language: "en", digits: 2...2) + "%")
                    }
                    .font(.footnote.weight(.semibold).monospacedDigit())
                    .foregroundStyle(change > 0 ? SFMPalette.rise : change < 0 ? SFMPalette.fall : SFMPalette.muted)
                }
            }
        }
        .frame(minHeight: 66)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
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

/// The portfolio's value above the markets. It stays out of the way until it loads.
private struct InvestorPortfolioStrip: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @ObservedObject private var memory = SFMPageMemory.shared
    @AppStorage("sfm-language") private var language = "ar"
    @State private var hero: SFMPageHero?

    var body: some View {
        Group {
            if let hero {
                NavigationLink(value: SFMDestination.page("portfolio", [:])) {
                    SFMHero {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(sfmText("محفظتك", "Your portfolio", "Votre portefeuille")).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                                Text(hero.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6)
                                if let change = hero.change { SFMMoveLabel(text: change, tone: hero.changeTone) }
                            }
                            Spacer(minLength: 8)
                            Image(systemName: "chevron.forward").font(.body.weight(.semibold)).accessibilityHidden(true)
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .task(id: "\(language)-\(memory.changes)-\(auth.identityRevision)") { await load() }
    }

    @MainActor private func load() async {
        let path = SFMPage.path("portfolio", params: [:], language: language), identity = auth.identityRevision
        if let known = memory.page(path, owner: identity) { show(known) }
        guard let token = await auth.validAccessToken(), let page = try? await APIClient.authorized(accessToken: token).page(path, body: nil),
              !Task.isCancelled, identity == auth.identityRevision else { return }
        memory.keep(page, path, owner: identity)
        show(page)
    }

    private func show(_ page: SFMPage) {
        hero = page.blocks.compactMap { if case .hero(let item) = $0 { return item } else { return nil } }.first
    }
}

/// How many signals are open, above the trading tools. Hidden for accounts without trading.
private struct InvestorSignalsStrip: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @ObservedObject private var memory = SFMPageMemory.shared
    @AppStorage("sfm-language") private var language = "ar"
    @State private var hero: SFMPageHero?

    var body: some View {
        Group {
            if let hero {
                NavigationLink(value: SFMDestination.page("recommendations", [:])) {
                    SFMHero {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(hero.label).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                            Text(hero.value).font(.title2.weight(.bold))
                            HStack(spacing: 6) {
                                Text(sfmText("شوف التوصيات", "See the signals", "Voir les signaux"))
                                Image(systemName: "chevron.forward").accessibilityHidden(true)
                            }
                            .font(.subheadline.weight(.semibold))
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .task(id: "\(language)-\(auth.identityRevision)") { await load() }
    }

    @MainActor private func load() async {
        let path = SFMPage.path("signals-brief", params: [:], language: language), identity = auth.identityRevision
        if let known = memory.page(path, owner: identity) { show(known) } else { hero = nil }
        guard let token = await auth.validAccessToken(), let page = try? await APIClient.authorized(accessToken: token).page(path, body: nil),
              !Task.isCancelled, identity == auth.identityRevision else { return }
        memory.keep(page, path, owner: identity)
        show(page)
    }

    private func show(_ page: SFMPage) {
        hero = page.blocks.compactMap { if case .hero(let item) = $0 { return item } else { return nil } }.first
    }
}

private struct InvestorFollowScreen: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"

    private func tool(_ page: String, _ title: String, _ detail: String, _ icon: String) -> some View {
        NavigationLink(value: SFMDestination.page(page, [:])) { SFMToolCard(title: title, detail: detail, icon: icon) }.buttonStyle(.plain)
    }

    var body: some View {
        SFMScreen(title: sfmText("متابعة", "Follow", "Suivi")) {
            if auth.isAuthenticated { InvestorSignalsStrip() }
            SFMHeading(text: sfmText("التداول", "Trading", "Trading"))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                tool("recommendations", sfmText("التوصيات", "Signals", "Signaux"), sfmText("شراء وبيع بأهداف", "Buys and sells with targets", "Achats et ventes avec objectifs"), "scope")
                tool("scanner", sfmText("السونار", "Sonar", "Sonar"), sfmText("ابحث في السوق الأمريكي", "Search the US market", "Chercher sur le marché américain"), "dot.radiowaves.left.and.right")
                tool("performance", sfmText("أداء الصفقات", "Trade results", "Résultats"), sfmText("صفقاتك ونتائجها", "Your trades and results", "Vos transactions"), "chart.line.uptrend.xyaxis")
                tool("command", sfmText("القيادة", "Command", "Commande"), sfmText("ملخص السوق", "Market summary", "Résumé du marché"), "chart.bar")
            }
            ForEach(SectionDirectory.groups(for: .investor).filter { $0.id == "follow" }) { group in
                VStack(alignment: .leading, spacing: 10) {
                    SFMHeading(text: group.title)
                    SFMRowGroup(items: group.items.filter { $0.id != "portfolio" }) { SFMSectionLink(item: $0) }
                }
            }
        }
    }
}
