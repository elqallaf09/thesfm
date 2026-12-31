import SwiftUI

struct BusinessRootView: View {
    @EnvironmentObject private var authSession: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var selectedTab: BusinessTab = .home
    @State private var homePath: [SFMDestination] = []
    @State private var sectionsPath: [SFMDestination] = []

    var body: some View {
        Group {
            if authSession.isAuthenticated {
                TabView(selection: $selectedTab) {
                    stack($homePath) { SFMPageView(page: "business-today") }
                        .tabItem { Label(sfmText("الرئيسية", "Home", "Accueil"), systemImage: "house") }
                        .tag(BusinessTab.home)

                    // One path, kept across a lock, so Teams and Decisions drafts survive.
                    stack($sectionsPath) { SFMSectionsView(product: .business, title: sfmText("الأعمال", "Business", "Activité")) }
                        .tabItem { Label(sfmText("الأعمال", "Business", "Activité"), systemImage: "briefcase") }
                        .tag(BusinessTab.sections)

                    stack { SFMPageView(page: "collect") }
                        .tabItem { Label(sfmText("الفواتير", "Invoices", "Factures"), systemImage: "doc.text") }
                        .tag(BusinessTab.invoices)

                    stack { BusinessDestinationView(destination: .assistant) }
                        .tabItem { Label(sfmText("المساعد", "Assistant", "Assistant"), systemImage: "sparkles") }
                        .tag(BusinessTab.assistant)

                    stack { SFMAccountView(product: .business) }
                        .tabItem { Label(sfmText("حسابي", "Account", "Compte"), systemImage: "person") }
                        .tag(BusinessTab.account)
                }
                .sfmEntry(home: "business-today") { path in
                    homePath = path
                    selectedTab = .home
                }
            } else {
                SFMLoginView()
            }
        }
        .onChange(of: authSession.identityRevision) { _, _ in
            homePath = []
            sectionsPath = []
            selectedTab = .home
        }
    }

    private func stack<Root: View>(_ path: Binding<[SFMDestination]>? = nil, @ViewBuilder _ root: @escaping () -> Root) -> some View {
        SFMTabStack(path: path, root: root) { BusinessDestinationView(destination: $0) }
    }
}

private enum BusinessTab: Hashable {
    case home, sections, invoices, assistant, account
}

private struct BusinessDestinationView: View {
    let destination: SFMDestination
    @EnvironmentObject private var authSession: AuthSessionStore

    var body: some View {
        switch destination {
        case .resource(let id): MobileResourceView(product: "business", resourceID: id)
        case .addResource(let id): MobileResourceView(product: "business", resourceID: id, startsAdding: true)
        case .reports:
            // Reports clear on lock. A new identity reloads them after unlocking.
            MobileReportsView(product: "business").sfmListGround().id(authSession.isDeviceLocked)
        case .teams: MobileTeamsView().sfmListGround()
        case .decisions: MobileDecisionsView().sfmListGround()
        case .companies(let category): CompanyDirectoryView(category: category)
        case .assistant:
            AdvisorChatView(advisor: "business", suggestions: [
                sfmText("كيف أداء أعمالي هالشهر؟", "How is my business doing this month?", "Comment va mon activité ce mois-ci ?"),
                sfmText("شنو أولوياتي مع الفواتير؟", "What should I prioritize in invoices?", "Quelles factures traiter en priorité ?"),
                sfmText("كيف أقلل المصروفات؟", "How can I lower expenses?", "Comment réduire les charges ?"),
            ])
        case .page(let page, let params): SFMPageView(page: page, params: params)
        case .account: SFMAccountView(product: .business)
        default: SFMSectionsView(product: .business, title: sfmText("الأعمال", "Business", "Activité"))
        }
    }
}
