import SwiftUI

@main
struct TheSFMApp: App {
    @StateObject private var authSession = AuthSessionStore()
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("sfm-language") private var language = "ar"

    var body: some Scene {
        WindowGroup {
            AppRouter()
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
