import SwiftUI

@main
struct TheSFMInvestorApp: App {
    @StateObject private var authSession = AuthSessionStore(applicationName: "THE SFM Investor", keychainService: "com.thesfm.investor")

    init() { SFMWatchLink.shared.start() }

    var body: some Scene {
        WindowGroup {
            SessionGate {
                InvestorRootView()
            }
            .environmentObject(authSession)
            .onOpenURL { SFMEntry.shared.open($0) }
        }
    }
}
