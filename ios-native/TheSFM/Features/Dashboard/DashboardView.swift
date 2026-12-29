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
            NavigationStack {
                HomeDashboardScreen(
                    summary: summary,
                    isLoading: isSummaryLoading,
                    errorMessage: summaryError,
                    lastUpdatedAt: lastSummaryUpdatedAt,
                    onRefresh: { Task { await loadSummary() } },
                    signOut: authSession.signOut
                )
            }
            .tabItem { Label(sfmText("الرئيسية", "Home", "Accueil"), systemImage: "house.fill") }
            .tag(MainTab.home)

            MobileRecordsView(product: "finance")
                .tabItem { Label(sfmText("أموالي", "My finances", "Mes finances"), systemImage: "wallet.pass") }
                .tag(MainTab.expenses)

            MobileReportsView(product: "finance")
                .tabItem { Label(sfmText("التقارير", "Reports", "Rapports"), systemImage: "chart.bar.doc.horizontal") }
                .tag(MainTab.reports)

            MobileFinancialCalculatorsView()
                .tabItem { Label(sfmText("الحاسبات", "Calculators", "Calculatrices"), systemImage: "function") }
                .tag(MainTab.investments)
        }
        .tint(AppTheme.Colors.accent)
        .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
        .task(id: authSession.accessToken) {
            await loadSummary()
        }
    }

    private func loadSummary() async {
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
    case home
    case expenses
    case reports
    case investments
    case projects
    case more
}

private struct HomeDashboardScreen: View {
    @AppStorage("sfm-language") private var language = "ar"
    let summary: MobileFinanceSummary?
    let isLoading: Bool
    let errorMessage: String?
    let lastUpdatedAt: Date?
    let onRefresh: () -> Void
    let signOut: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                SFMHeroSection(
                    title: sfmText("الصفحة الرئيسية", "Home", "Accueil"),
                    subtitle: sfmText("نظرة تنفيذية على أموالك والتزاماتك من بيانات THE SFM.", "An overview of your finances and obligations in THE SFM.", "Vos finances et vos engagements dans THE SFM."),
                    systemImage: "sparkles"
                )

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 14) {
                    SFMMetricTile(title: sfmText("المركز المالي", "Financial position", "Situation financière"), value: money(summary?.trackedPosition), symbol: "banknote")
                    SFMMetricTile(title: sfmText("الدخل الشهري", "Monthly income", "Revenus mensuels"), value: money(summary?.monthlyIncome), symbol: "arrow.down.left.circle")
                    SFMMetricTile(title: sfmText("المصروفات الشهرية", "Monthly expenses", "Dépenses mensuelles"), value: money(summary?.monthlyExpenses), symbol: "arrow.up.right.circle")
                    SFMMetricTile(title: sfmText("صافي الشهر", "Monthly net", "Solde du mois"), value: money(summary?.monthlyNet), symbol: "chart.line.uptrend.xyaxis")
                    SFMMetricTile(title: sfmText("الديون النشطة", "Active debts", "Dettes en cours"), value: debtCount(summary?.activeDebtCount), symbol: "creditcard.trianglebadge.exclamationmark")
                }

                if isLoading {
                    ProgressView(sfmText("جارٍ تحديث ملخصك المالي…", "Updating your financial summary…", "Mise à jour de votre bilan…"))
                        .tint(AppTheme.Colors.accent)
                } else if let errorMessage {
                    SFMActionCard(title: sfmText("تعذر تحميل البيانات", "Could not load data", "Impossible de charger les données"), bodyText: errorMessage, symbol: "wifi.exclamationmark")
                } else {
                    SFMActionCard(
                        title: sfmText("بياناتك المالية", "Your financial data", "Vos données financières"),
                        bodyText: sfmText("يعرض التطبيق ملخصًا من نفس القواعد المستخدمة في لوحة الموقع، من دون حفظ الأرقام على الجهاز.", "This summary uses the website’s calculations. Figures are not stored on the device.", "Ce bilan utilise les calculs du site. Les chiffres ne sont pas enregistrés sur l’appareil."),
                        symbol: "lock.shield"
                    )
                }

                if let lastUpdatedAt {
                    Text(sfmText("آخر تحديث", "Last updated", "Dernière mise à jour") + " · \(lastUpdatedAt.formatted(.dateTime.hour().minute().locale(MoneyFormatter.locale(language))))")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.Colors.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                Button(action: onRefresh) {
                    Label(sfmText("تحديث البيانات", "Refresh data", "Actualiser les données"), systemImage: "arrow.clockwise")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SFMSecondaryButtonStyle())

                Button(role: .destructive, action: signOut) {
                    Label(sfmText("تسجيل الخروج", "Sign out", "Déconnexion"), systemImage: "rectangle.portrait.and.arrow.right")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SFMSecondaryButtonStyle())
            }
            .padding(20)
        }
        .background(AppTheme.Colors.background.ignoresSafeArea())
        .navigationTitle("THE SFM Finance")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func money(_ amount: Double?) -> String {
        guard let amount, let currency = summary?.currency else { return "—" }
        return MoneyFormatter.format(Decimal(amount), currencyCode: currency, language: language)
    }

    private func debtCount(_ count: Int?) -> String {
        guard let count else { return "—" }
        return count.formatted(.number.locale(MoneyFormatter.locale(language)))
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

    enum CodingKeys: String, CodingKey {
        case currency
        case monthlyIncome = "monthlyIncome"
        case monthlyExpenses = "monthlyExpenses"
        case monthlyNet = "monthlyNet"
        case trackedPosition = "trackedPosition"
        case activeDebtCount = "activeDebtCount"
    }
}

private struct FinancePreviewScreen: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let cards: [PreviewCard]

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                SFMHeroSection(
                    title: title,
                    subtitle: subtitle,
                    systemImage: systemImage
                )

                ForEach(cards) { card in
                    SFMCard {
                        VStack(alignment: .leading, spacing: 10) {
                            Text(card.title)
                                .font(.system(.headline, design: .rounded).weight(.bold))
                                .foregroundStyle(AppTheme.Colors.textSecondary)

                            Text(card.value)
                                .font(.system(.title2, design: .rounded).weight(.heavy))
                                .foregroundStyle(AppTheme.Colors.textPrimary)

                            Text(card.note)
                                .font(.system(.subheadline, design: .rounded).weight(.semibold))
                                .foregroundStyle(AppTheme.Colors.textSecondary)
                                .multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(20)
        }
        .background(AppTheme.Colors.background.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct MoreScreen: View {
    let signOut: () -> Void

    private let links = [
        (sfmText("الدعم", "Support", "Assistance"), "questionmark.circle.fill"),
        (sfmText("الإعدادات", "Settings", "Réglages"), "gearshape.fill"),
        (sfmText("سياسة الخصوصية", "Privacy policy", "Politique de confidentialité"), "lock.fill"),
        (sfmText("الشروط والأحكام", "Terms and conditions", "Conditions générales"), "doc.text.fill"),
    ]

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                SFMHeroSection(
                    title: sfmText("المزيد", "More", "Plus"),
                    subtitle: sfmText("إعدادات الحساب، الدعم، والسياسات في واجهة واحدة واضحة.", "Account settings, support and policies.", "Réglages du compte, assistance et politiques."),
                    systemImage: "square.grid.2x2.fill"
                )

                ForEach(links, id: \.0) { item in
                    SFMActionCard(title: item.0, bodyText: sfmText("سيتم ربط هذا القسم مع شاشة الموقع المقابلة عند تفعيل التنقل الكامل.", "This section will link to the website when navigation is available.", "Cette section renverra au site lorsque la navigation sera disponible."), symbol: item.1)
                }

                Button(role: .destructive, action: signOut) {
                    Label(sfmText("تسجيل الخروج", "Sign out", "Déconnexion"), systemImage: "rectangle.portrait.and.arrow.right")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SFMSecondaryButtonStyle())
            }
            .padding(20)
        }
        .background(AppTheme.Colors.background.ignoresSafeArea())
        .navigationTitle(sfmText("المزيد", "More", "Plus"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct SFMHeroSection: View {
    let title: String
    let subtitle: String
    let systemImage: String

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Image(systemName: systemImage)
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(AppTheme.Colors.accent)
                    .frame(width: 50, height: 50)
                    .background(AppTheme.Colors.elevatedSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                Spacer()

                Text("THE SFM Finance")
                    .font(.system(.headline, design: .rounded).weight(.heavy))
                    .foregroundStyle(AppTheme.Colors.accent)
            }

            VStack(alignment: .leading, spacing: 10) {
                Text(title)
                    .font(.system(size: 38, weight: .heavy, design: .rounded))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .lineLimit(2)
                    .minimumScaleFactor(0.72)

                Text(subtitle)
                    .font(.system(.body, design: .rounded).weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textSecondary)
                    .lineSpacing(4)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(22)
        .background(AppTheme.heroGradient)
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 30, style: .continuous)
                .stroke(AppTheme.Colors.border, lineWidth: 1)
        )
    }
}

private struct SFMMetricTile: View {
    let title: String
    let value: String
    let symbol: String

    var body: some View {
        SFMCard {
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(AppTheme.Colors.accent)

                Text(title)
                    .font(.system(.subheadline, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.Colors.textSecondary)

                Text(value)
                    .font(.system(.headline, design: .rounded).weight(.heavy))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .multilineTextAlignment(.leading)
                    .minimumScaleFactor(0.78)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct SFMActionCard: View {
    let title: String
    let bodyText: String
    let symbol: String

    var body: some View {
        SFMCard {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(AppTheme.Colors.accent)
                    .frame(width: 44, height: 44)
                    .background(AppTheme.Colors.elevatedSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                VStack(alignment: .leading, spacing: 7) {
                    Text(title)
                        .font(.system(.headline, design: .rounded).weight(.heavy))
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                    Text(bodyText)
                        .font(.system(.subheadline, design: .rounded).weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.textSecondary)
                        .multilineTextAlignment(.leading)
                        .lineSpacing(3)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

private struct PreviewCard: Identifiable {
    let id = UUID()
    let title: String
    let value: String
    let note: String
}

private struct SFMSecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(.headline, design: .rounded).weight(.heavy))
            .foregroundStyle(AppTheme.Colors.textPrimary)
            .padding(.vertical, 13)
            .padding(.horizontal, 18)
            .frame(minHeight: 50)
            .background(AppTheme.Colors.elevatedSurface)
            .clipShape(RoundedRectangle(cornerRadius: AppTheme.Radius.button, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: AppTheme.Radius.button, style: .continuous)
                    .stroke(AppTheme.Colors.border, lineWidth: 1)
            )
            .opacity(configuration.isPressed ? 0.82 : 1)
    }
}

#Preview {
    DashboardView()
        .environmentObject(AuthSessionStore())
}
