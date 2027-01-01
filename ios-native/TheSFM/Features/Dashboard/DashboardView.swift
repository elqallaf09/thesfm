import SwiftUI

struct DashboardView: View {
    @AppStorage("sfm-language") private var language = "ar"
    @State private var selectedTab: MainTab = .home
    @State private var homePath: [SFMDestination] = []

    var body: some View {
        TabView(selection: $selectedTab) {
            stack($homePath) { SFMPageView(page: "finance-today") }
                .tabItem { Label(sfmText("الرئيسية", "Home", "Accueil"), systemImage: "house") }
                .tag(MainTab.home)

            stack { SFMSectionsView(product: .finance, title: sfmText("أموالي", "My finances", "Mes finances")) }
                .tabItem { Label(sfmText("أموالي", "My finances", "Mes finances"), systemImage: "wallet.pass") }
                .tag(MainTab.sections)

            stack { FinanceDestinationView(destination: .assistant) }
                .tabItem { Label(sfmText("المساعد", "Assistant", "Assistant"), systemImage: "sparkles") }
                .tag(MainTab.assistant)

            stack { FinanceGivingScreen() }
                .tabItem { Label(sfmText("العطاء", "Giving", "Dons"), systemImage: "heart") }
                .tag(MainTab.giving)

            stack { SFMAccountView(product: .finance) }
                .tabItem { Label(sfmText("حسابي", "Account", "Compte"), systemImage: "person") }
                .tag(MainTab.account)
        }
        .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
        .sfmEntry(home: "finance-today") { path in
            homePath = path
            selectedTab = .home
        }
    }

    private func stack<Root: View>(_ path: Binding<[SFMDestination]>? = nil, @ViewBuilder _ root: @escaping () -> Root) -> some View {
        SFMTabStack(path: path, root: root) { FinanceDestinationView(destination: $0) }
    }
}

private enum MainTab: Hashable {
    case home, sections, assistant, giving, account
}

private struct FinanceDestinationView: View {
    let destination: SFMDestination

    var body: some View {
        switch destination {
        case .resource(let id): MobileResourceView(product: "finance", resourceID: id)
        case .addResource(let id): MobileResourceView(product: "finance", resourceID: id, startsAdding: true)
        case .reports: MobileReportsView(product: "finance").sfmListGround()
        case .calculator(let kind): MobileFinancialCalculatorsView(kind: kind)
        case .companies(let category): CompanyDirectoryView(category: category)
        case .assistant:
            AdvisorChatView(advisor: "finance", suggestions: [
                sfmText("كم أقدر أدخر هالشهر؟", "How much can I save this month?", "Combien puis-je épargner ce mois-ci ?"),
                sfmText("حلل مصاريفي", "Analyze my expenses", "Analyse mes dépenses"),
                sfmText("كيف أسدد ديوني أسرع؟", "How can I repay my debts faster?", "Comment rembourser plus vite mes dettes ?"),
            ])
        case .page(let page, let params): SFMPageView(page: page, params: params)
        case .account: SFMAccountView(product: .finance)
        default: SFMSectionsView(product: .finance, title: sfmText("أموالي", "My finances", "Mes finances"))
        }
    }
}

private struct FinanceGivingScreen: View {
    var body: some View {
        SFMScreen(title: sfmText("العطاء", "Giving", "Dons")) {
            Text(sfmText("الزكاة والخمس حسابان مستقلان، ولكل واحد أحكامه ومدفوعاته.", "Zakat and Khums are separate calculations with their own rules and payments.", "La zakat et le khoums sont deux calculs distincts, chacun avec ses règles et ses paiements."))
                .font(.subheadline)
                .foregroundStyle(SFMPalette.muted)
            SFMRowGroup(items: SectionDirectory.giving) { SFMSectionLink(item: $0) }
        }
    }
}

#Preview {
    DashboardView()
        .environmentObject(AuthSessionStore())
}
