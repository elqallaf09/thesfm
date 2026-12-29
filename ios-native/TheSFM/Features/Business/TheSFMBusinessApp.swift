import SwiftUI

@main
struct TheSFMBusinessApp: App {
    @StateObject private var authSession = AuthSessionStore(
        applicationName: "THE SFM Business",
        keychainService: "com.thesfm.business"
    )
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("sfm-language") private var language = "ar"

    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        [ar, en, fr][language == "ar" ? 0 : language == "fr" ? 2 : 1]
    }

    var body: some Scene {
        WindowGroup {
            TabView {
                BusinessHomeView()
                    .tabItem { Label(tr("الرئيسية", "Home", "Accueil"), systemImage: "house") }
                BusinessLockGate { MobileTeamsView() }
                    .tabItem { Label(tr("الفرق", "Teams", "Équipes"), systemImage: "person.3") }
                BusinessLockGate { MobileDecisionsView() }
                    .tabItem { Label(tr("القرارات", "Decisions", "Décisions"), systemImage: "scale.3d") }
                MobileRecordsView(product: "business")
                    .tabItem { Label(tr("إدارة الأعمال", "Records", "Dossiers"), systemImage: "briefcase") }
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
