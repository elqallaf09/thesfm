import SwiftUI

private struct BusinessRefreshKey: Hashable {
    let accessToken: String?
    let isDeviceLocked: Bool
}

struct BusinessRootView: View {
    @EnvironmentObject private var authSession: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @AppStorage("sfm-theme") private var theme = "dark"
    @State private var selectedTab: BusinessTab = .home
    @State private var sectionsPath: [SFMDestination] = []

    var body: some View {
        Group {
            if authSession.isAuthenticated {
                TabView(selection: $selectedTab) {
                    BusinessHomeView(open: open)
                        .id(authSession.protection.revision)
                        .tabItem { Label(sfmText("الرئيسية", "Home", "Accueil"), systemImage: "house") }
                        .tag(BusinessTab.home)

                    // One path, kept across a lock, so Teams and Decisions drafts survive.
                    NavigationStack(path: $sectionsPath) {
                        SFMSectionsView(product: .business, title: sfmText("الأعمال", "Business", "Activité"))
                            .toolbarBackground(SFMPalette.surface, for: .tabBar)
                            .navigationDestination(for: SFMDestination.self) { BusinessDestinationView(destination: $0) }
                    }
                    .tabItem { Label(sfmText("الأعمال", "Business", "Activité"), systemImage: "briefcase") }
                    .tag(BusinessTab.sections)

                    stack { BusinessDestinationView(destination: .resource("customers")) }
                        .tabItem { Label(sfmText("العملاء", "Customers", "Clients"), systemImage: "person.2") }
                        .tag(BusinessTab.customers)

                    stack { BusinessDestinationView(destination: .assistant) }
                        .tabItem { Label(sfmText("المساعد", "Assistant", "Assistant"), systemImage: "sparkles") }
                        .tag(BusinessTab.assistant)

                    stack { SFMAccountView(product: .business) }
                        .tabItem { Label(sfmText("حسابي", "Account", "Compte"), systemImage: "person") }
                        .tag(BusinessTab.account)
                }
            } else {
                NavigationStack {
                    BusinessLoginView()
                        .sfmListGround()
                        .navigationTitle("THE SFM Business")
                        .navigationBarTitleDisplayMode(.inline)
                }
            }
        }
        .sfmProductStyle(.business, theme: theme)
        .onChange(of: authSession.identityRevision) { _, _ in
            sectionsPath = []
            selectedTab = .home
        }
    }

    private func open(_ destination: SFMDestination) {
        sectionsPath = destination == .sections ? [] : [destination]
        selectedTab = .sections
    }

    private func stack<Root: View>(@ViewBuilder _ root: @escaping () -> Root) -> some View {
        SFMTabStack(root: root) { BusinessDestinationView(destination: $0) }
    }
}

private enum BusinessTab: Hashable {
    case home, sections, customers, assistant, account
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
        case .account: SFMAccountView(product: .business)
        default: SFMSectionsView(product: .business, title: sfmText("الأعمال", "Business", "Activité"))
        }
    }
}

private struct BusinessHomeView: View {
    let open: (SFMDestination) -> Void
    @EnvironmentObject private var authSession: AuthSessionStore
    @StateObject private var summaryStore = BusinessSummaryStore()

    var body: some View {
        NavigationStack {
            BusinessDashboardView(summaryStore: summaryStore, open: open, refresh: load)
                .toolbarBackground(SFMPalette.surface, for: .tabBar)
        }
        // Sign-out can happen on any tab, so clear the summary here.
        .onChange(of: authSession.identityRevision) { _, _ in summaryStore.reset() }
        .task(id: BusinessRefreshKey(accessToken: authSession.accessToken, isDeviceLocked: authSession.isDeviceLocked)) { await load() }
    }

    @MainActor private func load() async {
        guard authSession.isAuthenticated, !authSession.isDeviceLocked else { return }
        guard let token = await authSession.validAccessToken() else {
            if !Task.isCancelled { summaryStore.markUnavailable() }
            return
        }
        await summaryStore.load(accessToken: token)
    }
}

private struct BusinessLoginView: View {
    @AppStorage("sfm-language") private var language = "ar"
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        language == "ar" ? ar : language == "fr" ? fr : en
    }
    @EnvironmentObject private var authSession: AuthSessionStore
    @State private var email = ""
    @State private var password = ""

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    Label(tr("مساحة عملك", "Your workspace", "Votre espace de travail"), systemImage: "building.2.fill")
                        .font(.title2.weight(.bold))
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(tr("اعرض ملخص المشاريع والعملاء والفواتير والمبيعات من سجلات حسابك المحمية.", "View projects, customers, invoices and sales from your private records.", "Consultez les projets, clients, factures et ventes de votre compte."))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                }
                .padding(.vertical, 8)
            }
            Section { LoginLanguagePicker() }
            Section(tr("تسجيل الدخول", "Sign in", "Connexion")) {
                TextField(tr("البريد الإلكتروني أو اسم المستخدم", "Email or username", "E-mail ou nom d’utilisateur"), text: $email)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.emailAddress)
                    .multilineTextAlignment(.leading)
                SecureField(tr("كلمة المرور", "Password", "Mot de passe"), text: $password)
                    .multilineTextAlignment(.leading)
                Button(authSession.isAuthenticating ? tr("جارٍ تسجيل الدخول…", "Signing in…", "Connexion en cours…") : tr("تسجيل الدخول", "Sign in", "Connexion")) {
                    Task { await authSession.signIn(email: email, password: password) }
                }
                .disabled(authSession.isAuthenticating || email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
            }
            if let errorMessage = authSession.errorMessage {
                Section { Text(errorMessage).foregroundStyle(.red) }
            }
            Section {
                Text(tr("تُحفظ الجلسة في Keychain الخاص بالتطبيق؛ لا تُحفظ كلمة المرور.", "The app stores your session in Keychain and never saves your password.", "L’app conserve votre session dans le trousseau et n’enregistre jamais votre mot de passe."))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

private struct BusinessDashboardView: View {
    @AppStorage("sfm-language") private var language = "ar"
    @ObservedObject var summaryStore: BusinessSummaryStore
    let open: (SFMDestination) -> Void
    let refresh: () async -> Void

    private var summary: MobileBusinessSummary? { summaryStore.summary }

    var body: some View {
        SFMScreen(title: sfmText("أعمالي", "My business", "Mon activité")) {
            if let message = summaryStore.errorMessage {
                SFMNotice(title: sfmText("تعذر تحميل ملخص الأعمال", "Could not load the business overview", "Impossible de charger l’aperçu"), message: message, retry: { Task { await refresh() } })
            }
            SFMPanel {
                VStack(alignment: .leading, spacing: 16) {
                    SFMFigure(title: sfmText("صافي التشغيل هذا الشهر", "Operating net this month", "Résultat d’exploitation du mois"), value: amount(summary?.monthlyOperatingNet), large: true)
                    HStack(alignment: .top, spacing: 12) {
                        SFMFigure(title: sfmText("المبيعات", "Sales", "Ventes"), value: amount(summary?.monthlySales))
                        SFMFigure(title: sfmText("المصروفات", "Expenses", "Charges"), value: amount(summary?.monthlyOperatingExpenses))
                    }
                }
            }
            .overlay(alignment: .topTrailing) { if summaryStore.isLoading { ProgressView().padding(16) } }

            SFMHeading(text: sfmText("يحتاج متابعة", "Needs follow-up", "À suivre"))
            card([
                BusinessLink(.resource("invoices"), sfmText("الفواتير المتأخرة", "Overdue invoices", "Factures en retard"), count(summary?.overdueInvoiceCount), alert: (summary?.overdueInvoiceCount ?? 0) > 0),
                BusinessLink(.resource("invoices"), sfmText("المبالغ المستحقة", "Outstanding amount", "Montant dû"), amount(summary?.outstandingInvoiceAmount)),
                BusinessLink(.resource("tasks"), sfmText("مركز المهام", "Tasks center", "Centre des tâches"), nil),
            ])

            SFMHeading(text: sfmText("أدوات العمل", "Work tools", "Outils de travail"))
            card([
                BusinessLink(.resource("projects"), sfmText("مشاريعي", "My projects", "Mes projets"), count(summary?.projectCount)),
                BusinessLink(.resource("customers"), sfmText("العملاء", "Customers", "Clients"), count(summary?.customerCount)),
                BusinessLink(.resource("suppliers"), sfmText("الموردون", "Suppliers", "Fournisseurs"), count(summary?.supplierCount)),
                BusinessLink(.resource("employees"), sfmText("الموظفون النشطون", "Active employees", "Employés actifs"), count(summary?.activeEmployeeCount)),
                BusinessLink(.teams, sfmText("فرق العمل", "Teams", "Équipes"), nil),
                BusinessLink(.decisions, sfmText("محلل القرارات", "Decision analyzer", "Analyseur de décisions"), nil),
                BusinessLink(.reports, sfmText("مركز التقارير", "Reports center", "Centre des rapports"), nil),
                BusinessLink(.sections, sfmText("كل الأقسام", "All sections", "Toutes les rubriques"), nil),
            ])

            VStack(alignment: .leading, spacing: 4) {
                if let summary {
                    Text(sfmText("آخر تحديث", "Last updated", "Dernière mise à jour") + " · \(summary.refreshedAt.formatted(.dateTime.hour().minute().locale(MoneyFormatter.locale(language))))")
                }
                Text(sfmText("يُعرض فقط ما يملكه حسابك، دون حفظ الأرقام على الجهاز.", "Only your account data appears here. Figures are not stored on the device.", "Seules les données de votre compte sont affichées. Elles ne sont pas conservées sur l’appareil."))
            }
            .font(.footnote)
            .foregroundStyle(SFMPalette.muted)
        }
        .refreshable { await refresh() }
    }

    private func card(_ links: [BusinessLink]) -> some View {
        SFMRowGroup(items: links) { item in
            Button { open(item.destination) } label: {
                SFMRow(title: item.title, value: item.value, valueColor: item.alert ? SFMPalette.fall : SFMPalette.text, showsChevron: true)
            }
            .buttonStyle(.plain)
        }
    }

    private func amount(_ value: Double?) -> String {
        money(value, currency: summary?.currency, language: language)
    }

    private func count(_ value: Int?) -> String {
        guard let value else { return "—" }
        return value.formatted(.number.locale(MoneyFormatter.locale(language)))
    }
}

private struct BusinessLink: Identifiable {
    let destination: SFMDestination
    let title: String
    let value: String?
    let alert: Bool

    var id: String { title }

    init(_ destination: SFMDestination, _ title: String, _ value: String?, alert: Bool = false) {
        self.destination = destination
        self.title = title
        self.value = value
        self.alert = alert
    }
}

@MainActor
private final class BusinessSummaryStore: ObservableObject {
    @Published private(set) var summary: MobileBusinessSummary?
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?

    func load(accessToken: SessionCredential) async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let response: BusinessSummaryResponse = try await APIClient.authorized(accessToken: accessToken)
                .get("/api/mobile/business/summary")
            guard accessToken.isCurrent else { return }
            guard response.ok, let summary = response.summary else {
                throw BusinessSummaryError.unavailable
            }
            self.summary = summary
        } catch {
            guard accessToken.isCurrent else { return }
            errorMessage = sfmText("تعذر الاتصال ببيانات أعمالك. تحقق من الشبكة ثم أعد المحاولة.", "Could not load your business data. Check your connection and retry.", "Vérifiez votre connexion et réessayez de charger les données.")
        }
    }

    func markUnavailable() {
        summary = nil
        isLoading = false
        errorMessage = sfmText("تعذر التحقق من الجلسة. أعد المحاولة.", "Session check failed. Try again.", "Échec de la vérification de session. Réessayez.")
    }

    func reset() {
        summary = nil
        errorMessage = nil
        isLoading = false
    }
}

private struct BusinessSummaryResponse: Decodable {
    let ok: Bool
    let summary: MobileBusinessSummary?
}

private struct MobileBusinessSummary: Decodable {
    let currency: String?
    let projectCount: Int
    let customerCount: Int
    let supplierCount: Int
    let activeEmployeeCount: Int
    let invoiceCount: Int
    let openInvoiceCount: Int
    let overdueInvoiceCount: Int
    let outstandingInvoiceAmount: Double?
    let monthlySales: Double?
    let monthlyOperatingExpenses: Double?
    let monthlyOperatingNet: Double?
    let refreshedAt: Date
}

private enum BusinessSummaryError: Error {
    case unavailable
}

private func money(_ amount: Double?, currency: String?, language: String) -> String {
    guard let amount, amount.isFinite, let currency else { return "—" }
    return MoneyFormatter.format(Decimal(amount), currencyCode: currency, language: language)
}
