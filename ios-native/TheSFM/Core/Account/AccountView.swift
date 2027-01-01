import LocalAuthentication
import SwiftUI

/// Settings, help and legal links shared by the three phone apps.
struct SFMAccountView: View {
    let product: SFMProduct
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @AppStorage("sfm-theme") private var theme = "dark"
    @AppStorage(AuthSessionStore.lockKey) private var usesLock = false
    @State private var confirmsSignOut = false

    private var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
    }

    var body: some View {
        List { Group {
            if let name = auth.accountName {
                Section { LabeledContent(sfmText("الحساب المفتوح", "Signed in as", "Compte ouvert"), value: name) }
            }
            Section(sfmText("التفضيلات", "Preferences", "Préférences")) {
                Picker(sfmText("اللغة", "Language", "Langue"), selection: $language) {
                    Text("العربية").tag("ar")
                    Text("English").tag("en")
                    Text("Français").tag("fr")
                }
                Picker(sfmText("المظهر", "Appearance", "Apparence"), selection: $theme) {
                    Text(sfmText("ليلي", "Dark", "Sombre")).tag("dark")
                    Text(sfmText("نهاري", "Light", "Clair")).tag("light")
                    Text(sfmText("حسب الجهاز", "System", "Système")).tag("system")
                }
                // The lock needs a device passcode, or nobody could open it again.
                if LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) {
                    Toggle(sfmText("قفل التطبيق ببصمة الوجه", "Lock the app with Face ID", "Verrouiller avec Face ID"), isOn: $usesLock)
                }
            }
            Section(sfmText("المساعدة", "Help", "Aide")) {
                page(sfmText("مركز المساعدة", "Help center", "Centre d’aide"), "about")
                page(sfmText("تواصل معنا", "Contact us", "Nous contacter"), "contact")
                page(sfmText("سياسة الخصوصية", "Privacy policy", "Politique de confidentialité"), "privacy")
                page(sfmText("الشروط والأحكام", "Terms and conditions", "Conditions générales"), "terms")
                page(sfmText("حذف الحساب", "Delete account", "Supprimer le compte"), "account-deletion")
            }
            Section {
                LabeledContent(sfmText("الإصدار", "Version", "Version"), value: version)
                if auth.isAuthenticated {
                    Button(sfmText("تسجيل الخروج", "Sign out", "Déconnexion"), role: .destructive) { confirmsSignOut = true }
                }
            }
            if !auth.isAuthenticated {
                Section {
                    NavigationLink(sfmText("تسجيل الدخول", "Sign in", "Connexion")) {
                        SFMLoginView()
                    }
                }
            }
        }.listRowBackground(SFMPalette.surface) }
        .sfmListGround()
        .navigationTitle(sfmText("حسابي", "Account", "Compte"))
        .confirmationDialog(sfmText("تسجيل الخروج من هذا الجهاز؟", "Sign out on this device?", "Se déconnecter de cet appareil ?"), isPresented: $confirmsSignOut, titleVisibility: .visible) {
            Button(sfmText("تسجيل الخروج", "Sign out", "Déconnexion"), role: .destructive) { auth.signOut() }
        }
    }

    @ViewBuilder private func page(_ title: String, _ path: String) -> some View {
        if let url = URL(string: "https://www.the-sfm.com/\(path)") {
            Link(destination: url) { Label(title, systemImage: "arrow.up.forward.square") }
        }
    }
}
