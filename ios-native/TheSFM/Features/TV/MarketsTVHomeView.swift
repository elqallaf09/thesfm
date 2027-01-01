import SwiftUI

enum TVRoute: Hashable {
    case hall, sessions, settings
    case market(TVMarket)
    case news(TVChannel)
}

enum TVMarket: String, CaseIterable, Identifiable {
    case kuwait, gulf, world, assets, crypto, forex
    var id: String { rawValue }

    func title(_ language: TVLanguage) -> String {
        switch self {
        case .kuwait: return language.text("بورصة الكويت", "Boursa Kuwait", "Bourse du Koweït")
        case .gulf: return language.text("أسواق الخليج", "Gulf markets", "Marchés du Golfe")
        case .world: return language.text("أسواق العالم", "World markets", "Marchés mondiaux")
        case .assets: return language.text("عملات وسلع", "Currencies and commodities", "Devises et matières premières")
        case .crypto: return language.text("العملات الرقمية", "Crypto", "Cryptomonnaies")
        case .forex: return language.text("أسعار العملات", "Exchange rates", "Taux de change")
        }
    }

    var icon: String {
        switch self {
        case .kuwait: return "building.2"
        case .gulf: return "building.columns"
        case .world: return "globe"
        case .assets: return "circle.hexagongrid"
        case .crypto: return "bitcoinsign.circle"
        case .forex: return "dollarsign.circle"
        }
    }

    func path(page: Int) -> String {
        switch self {
        case .kuwait: return "/api/tv/snapshot?group=gulf&market=BOURSA_KUWAIT&page=\(page)&pageSize=6"
        case .gulf: return "/api/tv/snapshot?group=gulf&scene=gulf&pageSize=10"
        case .world: return "/api/tv/snapshot?group=world&scene=world&pageSize=10"
        case .assets: return "/api/tv/snapshot?group=commodities&scene=assets&pageSize=10"
        case .crypto: return "/api/tv/snapshot?group=crypto&scene=crypto&pageSize=6&page=\(page)"
        case .forex: return "/api/tv/snapshot?group=forex&page=\(page)&pageSize=6"
        }
    }

    var pagedByServer: Bool { self == .kuwait || self == .crypto || self == .forex }
    var channel: TVChannel { self == .kuwait ? .kuwait : self == .gulf ? .gulf : self == .crypto ? .crypto : self == .assets ? .metals : .latest }
}

struct MarketsTVHomeView: View {
    @AppStorage("sfm-tv-language") private var languageCode = TVLanguage.ar.rawValue
    @AppStorage("sfm-tv-theme") private var theme = "light"
    @State private var route = TVRoute.hall
    @State private var menuOpen = false
    @State private var story: TVStory?

    private var language: TVLanguage { TVLanguage(rawValue: languageCode) ?? .ar }
    private var palette: TVPalette { theme == "dark" ? .dark : .light }

    var body: some View {
        ZStack {
            palette.ground.ignoresSafeArea()
            if let story {
                TVStoryDetail(story: story) { self.story = nil }
            } else if menuOpen {
                // The remote's Menu button leaves the app from here, as tvOS expects.
                TVMenuView(route: route) { destination in
                    route = destination
                    menuOpen = false
                }
            } else {
                VStack(spacing: 24) {
                    header
                    screen.frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .padding(.horizontal, 20)
                .onExitCommand { menuOpen = true }
            }
        }
        .foregroundStyle(palette.text)
        .environment(\.tvPalette, palette)
        .environment(\.tvLanguage, language)
        .environment(\.layoutDirection, language.direction)
        .environment(\.locale, language.locale)
        .preferredColorScheme(theme == "dark" ? .dark : .light)
        .onAppear(perform: openRequestedScreen)
    }

    private var header: some View {
        HStack(spacing: 28) {
            Button { menuOpen = true } label: {
                Label(language.text("القائمة", "Menu", "Menu"), systemImage: "line.3.horizontal")
                    .font(.system(size: 28, weight: .semibold)).padding(.horizontal, 28).padding(.vertical, 16)
            }
            .buttonStyle(TVButtonStyle())
            Text(title).font(.system(size: 46, weight: .bold)).lineLimit(1).accessibilityAddTraits(.isHeader)
            Spacer()
            TimelineView(.periodic(from: .now, by: 15)) { context in
                VStack(alignment: .trailing, spacing: 0) {
                    Text(verbatim: TVFormat.clock(context.date, language: language, now: context.date)).font(.system(size: 34, weight: .semibold)).monospacedDigit()
                    Text(language.text("توقيت الكويت", "Kuwait time", "Heure du Koweït")).font(.system(size: 20)).foregroundStyle(palette.muted)
                }
            }
            Text(verbatim: "THE SFM").font(.system(size: 30, weight: .heavy)).foregroundStyle(palette.accent)
        }
        .focusSection()
    }

    private var title: String {
        switch route {
        case .hall: return language.text("صالة البورصة", "Trading hall", "Salle de marché")
        case .sessions: return language.text("أوقات الأسواق", "Market hours", "Horaires des marchés")
        case .settings: return language.text("إعدادات الشاشة", "Screen settings", "Réglages de l’écran")
        case .market(let market): return market.title(language)
        case .news(let channel): return channel.title(language)
        }
    }

    @ViewBuilder private var screen: some View {
        switch route {
        case .hall:
            HStack(spacing: 24) {
                TVHallTable().frame(maxWidth: .infinity)
                VStack(spacing: 24) {
                    TVSessionsPanel()
                    TVNewsList(channel: .latest, title: language.text("أخبار الأسواق", "Market news", "Actualités des marchés"), limit: 12, story: $story)
                }
                .frame(width: 690)
                .focusSection()
            }
        case .market(let market):
            HStack(spacing: 24) {
                TVMarketTable(market: market).id(market).frame(maxWidth: .infinity)
                TVNewsList(channel: market.channel, title: language.text("آخر الأخبار", "Latest news", "Dernières actualités"), limit: 12, story: $story)
                    .frame(width: 690).focusSection()
            }
        case .news(let channel): TVNewsList(channel: channel, title: nil, limit: 40, story: $story)
        case .sessions: TVSessionsPanel(large: true)
        case .settings: TVSettingsView(languageCode: $languageCode, theme: $theme)
        }
    }

    /// Lets the build script photograph each screen. Not compiled into a release.
    private func openRequestedScreen() {
        #if DEBUG
        guard let requested = UserDefaults.standard.string(forKey: "sfm-tv-screen") else { return }
        switch requested {
        case "menu": menuOpen = true
        case "kuwait": route = .market(.kuwait)
        case "news": route = .news(.latest)
        case "sessions": route = .sessions
        default: break
        }
        #endif
    }
}

private struct TVHallTable: View {
    @StateObject private var feed = TVFeed<TVSnapshot>()
    @State private var attempt = 0
    @Environment(\.tvLanguage) private var language

    var body: some View {
        TVPanel {
            let quotes = feed.value?.summary ?? []
            if quotes.isEmpty {
                TVFeedState(isLoading: feed.isLoading, failed: feed.failed, empty: language.text("لا توجد أسعار متاحة الآن.", "No prices available right now.", "Aucun cours disponible.")) { attempt += 1 }
            } else {
                TVQuoteTable(quotes: Array(quotes.prefix(6)))
            }
        }
        .task(id: attempt) {
            await feed.follow("hall", every: 60) { try await TVAPI.get("/api/tv/snapshot?group=global&scene=overview&pageSize=10") }
        }
    }
}

private struct TVMarketTable: View {
    let market: TVMarket
    @StateObject private var feed = TVFeed<TVSnapshot>()
    @State private var page = 0
    @State private var attempt = 0
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    private var quotes: [TVQuote] {
        guard let value = feed.value else { return [] }
        if market.pagedByServer { return Array(value.quotes.prefix(6)) }
        let all = value.quotes.isEmpty ? value.summary ?? [] : value.quotes
        return Array(all.dropFirst(page * 6).prefix(6))
    }
    private var pages: Int {
        guard let value = feed.value else { return 1 }
        let count = market.pagedByServer ? value.directoryTotal ?? value.quotes.count : value.quotes.count
        return max(1, (count + 5) / 6)
    }

    var body: some View {
        TVPanel {
            VStack(spacing: 14) {
                if quotes.isEmpty {
                    TVFeedState(isLoading: feed.isLoading, failed: feed.failed, empty: language.text("لا توجد أسعار متاحة الآن.", "No prices available right now.", "Aucun cours disponible.")) { attempt += 1 }
                } else {
                    TVQuoteTable(quotes: quotes)
                }
                if pages > 1 {
                    HStack(spacing: 24) {
                        pageButton("chevron.backward", language.text("السابق", "Previous", "Précédent"), page > 0) { page -= 1 }
                        Text(verbatim: "\(page + 1) / \(pages)").font(.system(size: 26, weight: .semibold)).monospacedDigit().foregroundStyle(palette.muted)
                            .environment(\.layoutDirection, .leftToRight)
                        pageButton("chevron.forward", language.text("التالي", "Next", "Suivant"), page < pages - 1) { page += 1 }
                    }
                    .focusSection()
                }
            }
        }
        .task(id: "\(market.pagedByServer ? page : 0)|\(attempt)") {
            let path = market.path(page: page)
            await feed.follow(market.id, every: 60) { try await TVAPI.get(path) }
        }
    }

    private func pageButton(_ icon: String, _ label: String, _ enabled: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon).font(.system(size: 26, weight: .bold)).padding(.horizontal, 30).padding(.vertical, 14) }
            .buttonStyle(TVButtonStyle()).disabled(!enabled).accessibilityLabel(label)
    }
}

private struct TVSettingsView: View {
    @Binding var languageCode: String
    @Binding var theme: String
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        TVPanel(padding: 48) {
            VStack(alignment: .leading, spacing: 28) {
                Text(language.text("اللغة", "Language", "Langue")).font(.system(size: 34, weight: .bold))
                HStack(spacing: 24) {
                    ForEach(TVLanguage.allCases) { item in choice(item.title, selected: item.rawValue == languageCode) { languageCode = item.rawValue } }
                }
                .focusSection()
                Text(language.text("المظهر", "Appearance", "Apparence")).font(.system(size: 34, weight: .bold)).padding(.top, 20)
                HStack(spacing: 24) {
                    choice(language.text("فاتح", "Light", "Clair"), selected: theme != "dark") { theme = "light" }
                    choice(language.text("داكن", "Dark", "Sombre"), selected: theme == "dark") { theme = "dark" }
                }
                .focusSection()
                Spacer()
                Text(language.text("الأسعار قد تكون متأخرة. المعلومات للمتابعة وليست توصية استثمارية.", "Prices may be delayed. For information only, not investment advice.", "Les cours peuvent être différés. À titre d’information uniquement."))
                    .font(.system(size: 26)).foregroundStyle(palette.muted)
            }
        }
    }

    private func choice(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                if selected { Image(systemName: "checkmark") }
                Text(title)
            }
            .font(.system(size: 32, weight: .semibold)).frame(minWidth: 260).padding(.horizontal, 28).padding(.vertical, 22)
        }
        .buttonStyle(TVButtonStyle(selected: selected))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// The approved four-column menu. News topics open one level down.
struct TVMenuView: View {
    let route: TVRoute
    let open: (TVRoute) -> Void
    @State private var group: TVNewsGroup?
    @FocusState private var focused: TVRoute?
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        VStack(alignment: .leading, spacing: 40) {
            VStack(alignment: .leading, spacing: 4) {
                Text(group?.title(language) ?? language.text("القائمة", "Menu", "Menu")).font(.system(size: 60, weight: .bold))
                Text(language.text("اختر ما تشاهده", "Choose what to watch", "Choisissez quoi regarder")).font(.system(size: 28)).foregroundStyle(palette.muted)
            }
            if let group { topics(group) } else { columns }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .onAppear { focused = route }
    }

    private var columns: some View {
        HStack(alignment: .top, spacing: 32) {
            column(language.text("الشاشات", "Screens", "Écrans")) {
                item(.hall, language.text("صالة البورصة", "Trading hall", "Salle de marché"), "tv")
                item(.sessions, language.text("أوقات الأسواق", "Market hours", "Horaires des marchés"), "clock")
            }
            column(language.text("الأسواق", "Markets", "Marchés")) {
                ForEach(TVMarket.allCases) { item(.market($0), $0.title(language), $0.icon) }
            }
            column(language.text("الأخبار", "News", "Actualités")) {
                item(.news(.latest), TVChannel.latest.title(language), "newspaper")
                ForEach(TVNewsGroup.allCases) { entry in
                    Button { group = entry } label: {
                        row(entry.title(language), "folder", note: "\(entry.channels.count)")
                    }
                    .buttonStyle(TVButtonStyle(selected: contains(entry)))
                }
            }
            column(language.text("التخصيص", "Customization", "Personnalisation")) {
                item(.settings, language.text("إعدادات الشاشة", "Screen settings", "Réglages de l’écran"), "gearshape")
            }
        }
    }

    private func topics(_ group: TVNewsGroup) -> some View {
        VStack(alignment: .leading, spacing: 32) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 32), count: 3), spacing: 24) {
                ForEach(group.channels) { item(.news($0), $0.title(language), "dot.radiowaves.left.and.right") }
            }
            .focusSection()
            Button { self.group = nil } label: {
                Text(language.text("رجوع", "Back", "Retour")).font(.system(size: 30, weight: .semibold)).padding(.horizontal, 40).padding(.vertical, 18)
            }
            .buttonStyle(TVButtonStyle())
        }
        .onExitCommand { self.group = nil }
    }

    private func contains(_ group: TVNewsGroup) -> Bool {
        if case .news(let channel) = route { return group.channels.contains(channel) }
        return false
    }

    private func column<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(title).font(.system(size: 30, weight: .bold)).foregroundStyle(palette.muted).accessibilityAddTraits(.isHeader)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .focusSection()
    }

    private func item(_ destination: TVRoute, _ title: String, _ icon: String) -> some View {
        Button { open(destination) } label: { row(title, icon) }
            .buttonStyle(TVButtonStyle(selected: destination == route))
            .focused($focused, equals: destination)
            .accessibilityAddTraits(destination == route ? .isSelected : [])
    }

    private func row(_ title: String, _ icon: String, note: String? = nil) -> some View {
        HStack(spacing: 18) {
            Image(systemName: icon).font(.system(size: 28)).frame(width: 40).accessibilityHidden(true)
            Text(title).font(.system(size: 30, weight: .medium)).lineLimit(1).minimumScaleFactor(0.65)
            Spacer(minLength: 0)
            if let note { Text(verbatim: note).font(.system(size: 24)).opacity(0.75) }
        }
        .padding(.horizontal, 22).frame(maxWidth: .infinity, minHeight: 82)
    }
}
