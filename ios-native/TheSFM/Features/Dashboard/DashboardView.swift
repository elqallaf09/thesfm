import SwiftUI

struct DashboardView: View {
    @EnvironmentObject private var authSession: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var selectedTab: MainTab = .home
    @State private var summary: MobileFinanceSummary?
    @State private var isSummaryLoading = true
    @State private var summaryError: String?
    @State private var lastSummaryUpdatedAt: Date?

    var body: some View {
        TabView(selection: $selectedTab) {
            stack {
                FinanceHomeScreen(
                    summary: summary,
                    isLoading: isSummaryLoading,
                    errorMessage: summaryError,
                    lastUpdatedAt: lastSummaryUpdatedAt,
                    refresh: loadSummary
                )
            }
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
        .task(id: authSession.accessToken) { await loadSummary() }
        .onChange(of: selectedTab) { _, tab in
            if tab == .home { Task { await loadSummary() } }
        }
    }

    private func stack<Root: View>(@ViewBuilder _ root: @escaping () -> Root) -> some View {
        SFMTabStack(root: root) { FinanceDestinationView(destination: $0) }
    }

    @MainActor private func loadSummary() async {
        guard let token = await authSession.validAccessToken() else {
            guard !Task.isCancelled else { return }
            summary = nil
            summaryError = sfmText("تعذر التحقق من الجلسة. أعد المحاولة.", "Session check failed. Try again.", "Échec de la vérification de session. Réessayez.")
            isSummaryLoading = false
            return
        }

        isSummaryLoading = true
        summaryError = nil
        defer { isSummaryLoading = false }

        do {
            let response: MobileFinanceSummaryResponse = try await APIClient.authorized(accessToken: token)
                .get("/api/mobile/finance/summary")
            guard token.isCurrent else { return }
            guard response.ok, let receivedSummary = response.summary else {
                summaryError = sfmText("تعذر تحميل ملخصك المالي الآن.", "Could not load your financial summary.", "Impossible de charger votre bilan financier.")
                return
            }
            summary = receivedSummary
            lastSummaryUpdatedAt = .now
        } catch {
            guard token.isCurrent else { return }
            summaryError = sfmText("تعذر الاتصال ببياناتك المالية. تحقق من الشبكة ثم أعد المحاولة.", "Check your connection and try loading your finances again.", "Vérifiez votre connexion et réessayez de charger vos finances.")
        }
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

private struct FinanceHomeScreen: View {
    @AppStorage("sfm-language") private var language = "ar"
    let summary: MobileFinanceSummary?
    let isLoading: Bool
    let errorMessage: String?
    let lastUpdatedAt: Date?
    let refresh: () async -> Void

    var body: some View {
        SFMScreen(title: sfmText("مركز اليوم", "Today", "Aujourd’hui")) {
            if let errorMessage {
                SFMNotice(title: sfmText("تعذر تحميل البيانات", "Could not load data", "Impossible de charger les données"), message: errorMessage, retry: { Task { await refresh() } })
            }
            SFMHero {
                VStack(alignment: .leading, spacing: 16) {
                    SFMFigure(title: sfmText("صافي الشهر", "Monthly net", "Solde du mois"), value: money(summary?.monthlyNet), large: true, onHero: true)
                    if let share = spentShare {
                        ProgressView(value: share).tint(.white)
                            .accessibilityLabel(sfmText("نسبة المصروف من الدخل", "Share of income spent", "Part du revenu dépensée"))
                    }
                    HStack(alignment: .top, spacing: 12) {
                        SFMFigure(title: sfmText("الدخل", "Income", "Revenus"), value: money(summary?.monthlyIncome), onHero: true)
                        SFMFigure(title: sfmText("المصاريف", "Expenses", "Dépenses"), value: money(summary?.monthlyExpenses), onHero: true)
                    }
                }
            }
            .overlay(alignment: .topTrailing) { if isLoading { ProgressView().tint(.white).padding(16) } }

            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
                tile(sfmText("مصروف", "Expense", "Dépense"), "plus", "expenses", prominent: true)
                tile(sfmText("دخل", "Income", "Revenu"), "arrow.down", "income")
                tile(sfmText("ادخار", "Saving", "Épargne"), "banknote", "savings")
                tile(sfmText("هدف", "Goal", "Objectif"), "target", "goals")
            }

            SFMHeading(text: sfmText("نظرة على حسابك", "Your account at a glance", "Votre compte en bref"))
            SFMPanel(padding: 0) {
                VStack(spacing: 0) {
                    link(.resource("debts"), sfmText("الديون النشطة", "Active debts", "Dettes en cours"), count(summary?.activeDebtCount), "creditcard")
                    SFMPalette.divider.frame(height: 1)
                    link(.reports, sfmText("المركز المالي", "Financial position", "Situation financière"), money(summary?.trackedPosition), "chart.bar")
                    SFMPalette.divider.frame(height: 1)
                    link(.resource("goals"), sfmText("الأهداف المالية", "Financial goals", "Objectifs financiers"), nil, "target")
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 4)
            }

            VStack(alignment: .leading, spacing: 4) {
                if let lastUpdatedAt {
                    Text(sfmText("آخر تحديث", "Last updated", "Dernière mise à jour") + " · \(lastUpdatedAt.formatted(.dateTime.hour().minute().locale(MoneyFormatter.locale(language))))")
                }
                Text(sfmText("يعرض التطبيق ملخصًا من نفس القواعد المستخدمة في لوحة الموقع، من دون حفظ الأرقام على الجهاز.", "This summary uses the website’s calculations. Figures are not stored on the device.", "Ce bilan utilise les calculs du site. Les montants ne sont pas conservés sur l’appareil."))
            }
            .font(.footnote)
            .foregroundStyle(SFMPalette.muted)
        }
        .refreshable { await refresh() }
    }

    /// Nil when the account has no income to compare against.
    private var spentShare: Double? {
        guard let income = summary?.monthlyIncome, let expenses = summary?.monthlyExpenses, income > 0, expenses >= 0 else { return nil }
        return min(1, expenses / income)
    }

    private func tile(_ title: String, _ icon: String, _ resource: String, prominent: Bool = false) -> some View {
        NavigationLink(value: SFMDestination.addResource(resource)) { SFMTile(title: title, icon: icon, prominent: prominent) }
            .buttonStyle(.plain)
            .accessibilityLabel(sfmText("إضافة", "Add", "Ajouter") + " " + title)
    }

    private func link(_ destination: SFMDestination, _ title: String, _ value: String?, _ icon: String) -> some View {
        NavigationLink(value: destination) { SFMRow(title: title, value: value, icon: icon, showsChevron: true) }.buttonStyle(.plain)
    }

    private func money(_ amount: Double?) -> String {
        guard let amount, let currency = summary?.currency else { return "—" }
        return MoneyFormatter.format(Decimal(amount), currencyCode: currency, language: language)
    }

    private func count(_ value: Int?) -> String {
        guard let value else { return "—" }
        return value.formatted(.number.locale(MoneyFormatter.locale(language)))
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

private struct MobileFinanceSummaryResponse: Decodable {
    let ok: Bool
    let summary: MobileFinanceSummary?
}

private struct MobileFinanceSummary: Decodable {
    let currency: String?
    let monthlyIncome: Double?
    let monthlyExpenses: Double?
    let monthlyNet: Double?
    let trackedPosition: Double?
    let activeDebtCount: Int
}

#Preview {
    DashboardView()
        .environmentObject(AuthSessionStore())
}
