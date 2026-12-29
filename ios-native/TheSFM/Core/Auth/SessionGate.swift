import SwiftUI
import UIKit

func sfmText(_ ar: String, _ en: String, _ fr: String) -> String {
    switch UserDefaults.standard.string(forKey: "sfm-language") {
    case "en": return en
    case "fr": return fr
    default: return ar
    }
}

/// One boundary above tab selection, pushed routes and the MFA flow.
/// Draft-bearing views can stay mounted during a local lock only.
struct SessionGate<Content: View>: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @Environment(\.scenePhase) private var phase
    @AppStorage("sfm-language") private var language = "ar"
    var keepDrafts = false
    @ViewBuilder let content: () -> Content

    var body: some View {
        let blocked = auth.isDeviceLocked || phase != .active
        ZStack {
            if auth.pendingMfaMethod != nil {
                MfaVerificationView()
            } else {
                if keepDrafts || !auth.isDeviceLocked {
                    content()
                        .id(auth.isAuthenticated ? auth.identityRevision : nil)
                        .opacity(blocked ? 0 : 1)
                        .disabled(blocked)
                        .allowsHitTesting(!blocked)
                        .accessibilityHidden(blocked)
                }
                if auth.isDeviceLocked { UnlockScreen() }
            }
            if phase != .active {
                Color(uiColor: .systemBackground).ignoresSafeArea().accessibilityHidden(true)
            }
        }
        .environment(\.locale, MoneyFormatter.locale(language))
        .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
        .background(WindowPrivacyCover())
        .onChange(of: phase, initial: true) { _, phase in
            if phase == .background { auth.enterBackground() }
            else if phase != .active { auth.lock() }
        }
    }
}

struct LoginLanguagePicker: View {
    @AppStorage("sfm-language") private var language = "ar"

    var body: some View {
        Picker(sfmText("اللغة", "Language", "Langue"), selection: $language) {
            Text("العربية").tag("ar")
            Text("English").tag("en")
            Text("Français").tag("fr")
        }
        .pickerStyle(.menu)
    }
}

private struct UnlockScreen: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        language == "ar" ? ar : language == "fr" ? fr : en
    }
    var body: some View {
        ContentUnavailableView {
            Label(tr("بياناتك محمية", "Your data is protected", "Vos données sont protégées"), systemImage: "lock.shield.fill")
        } description: {
            Text(auth.errorMessage ?? tr("أكّد هويتك لعرض بياناتك.", "Confirm your identity to continue.", "Confirmez votre identité pour continuer."))
        } actions: {
            Button(tr("فتح التطبيق", "Unlock", "Déverrouiller")) { Task { await auth.unlock() } }
                .disabled(auth.protection.challenge != nil)
            Button(tr("تسجيل الخروج", "Sign out", "Déconnexion"), role: .destructive) { auth.signOut() }
        }
    }
}

/// Shield the window synchronously, including sheets, before the OS snapshot.
private struct WindowPrivacyCover: UIViewRepresentable {
    func makeUIView(context: Context) -> Monitor { Monitor() }
    func updateUIView(_ uiView: Monitor, context: Context) {}

    final class Monitor: UIView {
        private let cover = UIView()
        override func didMoveToWindow() {
            super.didMoveToWindow()
            let center = NotificationCenter.default
            center.removeObserver(self)
            cover.removeFromSuperview()
            guard let scene = window?.windowScene else { return }
            center.addObserver(self, selector: #selector(hideContent), name: UIScene.willDeactivateNotification, object: scene)
            center.addObserver(self, selector: #selector(hideContent), name: UIScene.didEnterBackgroundNotification, object: scene)
            center.addObserver(self, selector: #selector(showContent), name: UIScene.didActivateNotification, object: scene)
            if scene.activationState != .foregroundActive { hideContent() }
        }

        @objc private func hideContent() {
            guard let window else { return }
            window.endEditing(true)
            cover.frame = window.bounds
            cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            cover.backgroundColor = .systemBackground
            cover.accessibilityViewIsModal = true
            window.addSubview(cover)
        }

        @objc private func showContent() {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.window?.windowScene?.activationState == .foregroundActive else { return }
                self.cover.removeFromSuperview()
            }
        }
    }
}
