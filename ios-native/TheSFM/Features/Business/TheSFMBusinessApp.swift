import SwiftUI

@main
struct TheSFMBusinessApp: App {
    @StateObject private var authSession = AuthSessionStore(
        applicationName: "THE SFM Business",
        keychainService: "com.thesfm.business"
    )

    var body: some Scene {
        WindowGroup {
            SessionGate(keepDrafts: true) {
                BusinessRootView()
            }
            .environmentObject(authSession)
            .onOpenURL { SFMEntry.shared.open($0) }
        }
    }
}
