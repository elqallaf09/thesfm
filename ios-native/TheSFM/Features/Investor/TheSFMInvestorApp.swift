import SwiftUI

@main
struct TheSFMInvestorApp: App {
    @StateObject private var authSession = AuthSessionStore(applicationName: "THE SFM Investor", keychainService: "com.thesfm.investor")
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("sfm-language") private var language = "ar"

    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        [ar, en, fr][language == "ar" ? 0 : language == "fr" ? 2 : 1]
    }

    var body: some Scene {
        WindowGroup {
            TabView {
                NavigationStack { InvestorAdvancedAnalysisView() }
                    .tabItem { Label(tr("تحليل", "Analysis", "Analyse"), systemImage: "sparkles") }
                InvestorDashboardView()
                    .tabItem { Label(tr("الأسواق", "Markets", "Marchés"), systemImage: "chart.line.uptrend.xyaxis") }
                MobileRecordsView(product: "investor")
                    .tabItem { Label(tr("حسابي والمحفظة", "Account", "Compte"), systemImage: "wallet.pass") }
            }
            .environmentObject(authSession)
            .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
            .onChange(of: scenePhase) { _, phase in
                if phase != .active {
                    authSession.lock()
                }
            }
        }
    }
}
