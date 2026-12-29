import SwiftUI

private struct BusinessRefreshKey: Hashable {
    let accessToken: String?
    let isDeviceLocked: Bool
}

struct BusinessHomeView: View {
    @EnvironmentObject private var authSession: AuthSessionStore
    @StateObject private var summaryStore = BusinessSummaryStore()

    var body: some View {
        NavigationStack {
            Group {
                if !authSession.isAuthenticated {
                    BusinessLoginView()
                } else if !authSession.isDeviceLocked {
                    BusinessDashboardView(summaryStore: summaryStore)
                }
            }
            .navigationTitle("THE SFM Business")
            .navigationBarTitleDisplayMode(.inline)
        }
        .tint(.purple)
        // Sign-out can happen on any tab, so clear the summary here.
        .onChange(of: authSession.identityRevision) { _, _ in summaryStore.reset() }
        .task(id: BusinessRefreshKey(accessToken: authSession.accessToken, isDeviceLocked: authSession.isDeviceLocked)) {
            guard authSession.isAuthenticated, !authSession.isDeviceLocked else { return }
            guard let token = await authSession.validAccessToken() else {
                if !Task.isCancelled { summaryStore.markUnavailable() }
                return
            }
            await summaryStore.load(accessToken: token)
        }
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
                TextField(tr("البريد الإلكتروني", "Email", "E-mail"), text: $email)
                    .textInputAutocapitalization(.never)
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
    @EnvironmentObject private var authSession: AuthSessionStore
    @ObservedObject var summaryStore: BusinessSummaryStore

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(sfmText("ملخص أعمالك", "Business overview", "Aperçu de votre activité"))
                        .font(.title2.weight(.bold))
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(sfmText("يُعرض فقط ما يملكه حسابك، دون حفظ الأرقام على الجهاز.", "Only your account data appears here. Figures are not stored on the device.", "Seules les données de votre compte sont affichées. Les chiffres ne sont pas enregistrés sur l’appareil."))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 8)
            }

            if let summary = summaryStore.summary {
                Section(sfmText("سجل الأعمال", "Business records", "Registre des activités")) {
                    BusinessMetricRow(title: sfmText("المشاريع", "Projects", "Projets"), value: summary.projectCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "folder.fill")
                    BusinessMetricRow(title: sfmText("العملاء", "Customers", "Clients"), value: summary.customerCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "person.2.fill")
                    BusinessMetricRow(title: sfmText("الموردون", "Suppliers", "Fournisseurs"), value: summary.supplierCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "truck.box.fill")
                    BusinessMetricRow(title: sfmText("الموظفون النشطون", "Active employees", "Employés actifs"), value: summary.activeEmployeeCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "person.crop.circle.badge.checkmark")
                }
                Section(sfmText("الأداء الشهري", "Monthly performance", "Résultats mensuels")) {
                    BusinessMetricRow(title: sfmText("المبيعات", "Sales", "Ventes"), value: money(summary.monthlySales, currency: summary.currency, language: language), symbol: "chart.line.uptrend.xyaxis")
                    BusinessMetricRow(title: sfmText("المصروفات التشغيلية", "Operating expenses", "Charges d’exploitation"), value: money(summary.monthlyOperatingExpenses, currency: summary.currency, language: language), symbol: "arrow.up.right.circle")
                    BusinessMetricRow(title: sfmText("الصافي التشغيلي", "Operating net", "Résultat d’exploitation"), value: money(summary.monthlyOperatingNet, currency: summary.currency, language: language), symbol: "equal.circle.fill")
                }
                Section(sfmText("الفواتير والتحصيل", "Invoices and collections", "Facturation et recouvrement")) {
                    BusinessMetricRow(title: sfmText("كل الفواتير", "All invoices", "Toutes les factures"), value: summary.invoiceCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "doc.text.fill")
                    BusinessMetricRow(title: sfmText("الفواتير المفتوحة", "Open invoices", "Factures ouvertes"), value: summary.openInvoiceCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "clock.badge.exclamationmark")
                    BusinessMetricRow(title: sfmText("المتأخر", "Overdue", "En retard"), value: summary.overdueInvoiceCount.formatted(.number.locale(MoneyFormatter.locale(language))), symbol: "exclamationmark.triangle.fill")
                    BusinessMetricRow(title: sfmText("المستحق", "Outstanding", "Montant dû"), value: money(summary.outstandingInvoiceAmount, currency: summary.currency, language: language), symbol: "banknote.fill")
                }
                Text(sfmText("آخر تحديث", "Last updated", "Dernière mise à jour") + " · \(summary.refreshedAt.formatted(.dateTime.hour().minute().locale(MoneyFormatter.locale(language))))")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else if summaryStore.isLoading {
                HStack { Spacer(); ProgressView(sfmText("جارٍ تحميل ملخص الأعمال…", "Loading business overview…", "Chargement de l’aperçu…")); Spacer() }
            } else if let errorMessage = summaryStore.errorMessage {
                ContentUnavailableView(sfmText("تعذر تحميل ملخص الأعمال", "Could not load the business overview", "Impossible de charger l’aperçu"), systemImage: "wifi.exclamationmark", description: Text(errorMessage))
            } else {
                ContentUnavailableView(sfmText("لا توجد بيانات للعرض", "No data to display", "Aucune donnée à afficher"), systemImage: "building.2")
            }

            Section {
                NavigationLink(sfmText("مركز التقارير", "Reports Center", "Centre des rapports")) {
                    MobileReportsView(product: "business")
                }
                Button(sfmText("تحديث البيانات", "Refresh data", "Actualiser les données"), systemImage: "arrow.clockwise") {
                    Task {
                        guard let token = await authSession.validAccessToken() else { return }
                        await summaryStore.load(accessToken: token)
                    }
                }
                .disabled(summaryStore.isLoading)
                Button(sfmText("تسجيل الخروج", "Sign out", "Déconnexion"), systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                    summaryStore.reset()
                    authSession.signOut()
                }
            }
        }
    }
}

private struct BusinessMetricRow: View {
    let title: String
    let value: String
    let symbol: String

    var body: some View {
        Label {
            HStack {
                Text(value).font(.headline.monospacedDigit())
                Spacer()
                Text(title)
            }
        } icon: {
            Image(systemName: symbol).foregroundStyle(.tint)
        }
        .accessibilityElement(children: .combine)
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
