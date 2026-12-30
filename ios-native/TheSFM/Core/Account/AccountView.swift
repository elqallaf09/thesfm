import SwiftUI

/// Sign-in for the app that can also be browsed as a guest.
struct SFMSignInView: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var email = ""
    @State private var password = ""

    var body: some View {
        Form {
            Section(sfmText("تسجيل الدخول بحساب الموقع", "Sign in with your website account", "Connexion avec le compte du site")) {
                TextField(sfmText("البريد الإلكتروني أو اسم المستخدم", "Email or username", "E-mail ou nom d’utilisateur"), text: $email)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.emailAddress)
                    .textContentType(.username)
                SecureField(sfmText("كلمة المرور", "Password", "Mot de passe"), text: $password)
                    .textContentType(.password)
                Button(auth.isAuthenticating ? sfmText("جارٍ تسجيل الدخول…", "Signing in…", "Connexion en cours…") : sfmText("تسجيل الدخول", "Sign in", "Connexion")) {
                    Task {
                        await auth.signIn(email: email, password: password)
                        password = ""
                    }
                }
                .disabled(auth.isAuthenticating || email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
            }
            if let message = auth.errorMessage {
                Section { Text(message).foregroundStyle(.red) }
            }
            Section { LoginLanguagePicker() }
        }
        .sfmListGround()
    }
}

/// Settings, help and legal links shared by the three phone apps.
struct SFMAccountView: View {
    let product: SFMProduct
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @AppStorage("sfm-theme") private var theme = "dark"
    @State private var confirmsSignOut = false

    private var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
    }

    var body: some View {
        List {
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
            }
            Section(sfmText("المساعدة", "Help", "Aide")) {
                page(sfmText("مركز المساعدة", "Help center", "Centre d’aide"), "about")
                page(sfmText("تواصل معنا", "Contact us", "Nous contacter"), "contact")
                page(sfmText("سياسة الخصوصية", "Privacy policy", "Politique de confidentialité"), "privacy")
                page(sfmText("الشروط والأحكام", "Terms and conditions", "Conditions générales"), "terms")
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
                        SFMSignInView().navigationTitle(sfmText("تسجيل الدخول", "Sign in", "Connexion"))
                    }
                }
            }
        }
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
