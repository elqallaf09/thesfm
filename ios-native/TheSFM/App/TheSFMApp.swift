import SwiftUI

@main
struct TheSFMApp: App {
    @StateObject private var authSession = AuthSessionStore()

    var body: some Scene {
        WindowGroup {
            SessionGate {
                AppRouter()
            }
            .environmentObject(authSession)
            .onOpenURL { SFMEntry.shared.open($0) }
        }
    }
}
