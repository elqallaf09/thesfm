import SwiftUI

struct AppRouter: View {
    @EnvironmentObject private var authSession: AuthSessionStore

    var body: some View {
        if authSession.isAuthenticated {
            DashboardView()
        } else {
            SFMLoginView()
        }
    }
}
