import SwiftUI

@main
struct TheSFMBusinessApp: App {
    @StateObject private var authSession = AuthSessionStore(
        applicationName: "THE SFM Business",
        keychainService: "com.thesfm.business"
    )
    @AppStorage("sfm-language") private var language = "ar"

    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        [ar, en, fr][language == "ar" ? 0 : language == "fr" ? 2 : 1]
    }

    var body: some Scene {
        WindowGroup {
            SessionGate(keepDrafts: true) {
                TabView {
                    BusinessHomeView()
                        .id(authSession.protection.revision)
                        .tabItem { Label(tr("الرئيسية", "Home", "Accueil"), systemImage: "house") }
                    MobileTeamsView()
                        .tabItem { Label(tr("الفرق", "Teams", "Équipes"), systemImage: "person.3") }
                    MobileDecisionsView()
                        .tabItem { Label(tr("القرارات", "Decisions", "Décisions"), systemImage: "scale.3d") }
                    MobileRecordsView(product: "business")
                        .id(authSession.protection.revision)
                        .tabItem { Label(tr("إدارة الأعمال", "Records", "Dossiers"), systemImage: "briefcase") }
                }
            }
            .environmentObject(authSession)
        }
    }
}
