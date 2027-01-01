import AuthenticationServices
import SwiftUI
import UIKit

extension SFMProduct {
    /// The app this code is running in.
    static var current: SFMProduct {
        switch Bundle.main.bundleIdentifier?.split(separator: ".").last {
        case "investor": return .investor
        case "business": return .business
        default: return .finance
        }
    }

    var name: String {
        switch self {
        case .finance: return "Finance"
        case .investor: return "Investor"
        case .business: return "Business"
        }
    }

    var signInLine: String {
        switch self {
        case .finance: return sfmText("ادخل عشان تدير أموالك والتزاماتك.", "Sign in to manage your money and commitments.", "Connectez-vous pour gérer votre argent et vos engagements.")
        case .investor: return sfmText("ادخل عشان تشوف محفظتك وتنبيهاتك.", "Sign in to see your portfolio and alerts.", "Connectez-vous pour voir votre portefeuille et vos alertes.")
        case .business: return sfmText("ادخل عشان تتابع مشاريعك وعملاءك.", "Sign in to follow your projects and customers.", "Connectez-vous pour suivre vos projets et vos clients.")
        }
    }
}

/// The one sign-in screen of the three phone apps.
struct SFMLoginView: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @Environment(\.colorScheme) private var scheme
    @State private var identifier = ""
    @State private var password = ""
    @State private var showsPassword = false
    @State private var providers = ProviderSignIn.Availability()
    @State private var nonce = ""
    @FocusState private var focus: Field?

    private enum Field: Hashable { case identifier, password }
    private let product = SFMProduct.current

    private var isReady: Bool {
        !auth.isAuthenticating && !identifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !password.isEmpty
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                header
                VStack(alignment: .leading, spacing: 6) {
                    Text(sfmText("تسجيل الدخول", "Sign in", "Connexion")).font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
                    Text(product.signInLine).font(.body).foregroundStyle(SFMPalette.muted)
                }
                fields
                if let message = auth.errorMessage {
                    Label(message, systemImage: "exclamationmark.circle").font(.subheadline.weight(.medium)).foregroundStyle(SFMPalette.fall)
                }
                signInButton
                if providers.google || providers.apple { otherWays }
                footer
            }
            .padding(24)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .foregroundStyle(SFMPalette.text)
        .background(SFMPalette.ground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .task { providers = await ProviderSignIn.availability() }
    }

    private var header: some View {
        HStack(spacing: 12) {
            appIcon
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: "THE SFM").font(.headline)
                Text(verbatim: product.name).font(.subheadline).foregroundStyle(SFMPalette.muted)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 8)
            Menu {
                Picker(sfmText("اللغة", "Language", "Langue"), selection: $language) {
                    Text("العربية").tag("ar")
                    Text("English").tag("en")
                    Text("Français").tag("fr")
                }
            } label: {
                Label(sfmText("العربية", "English", "Français"), systemImage: "globe")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14).frame(minHeight: 44)
                    .background(SFMPalette.surface, in: Capsule())
                    .overlay(Capsule().stroke(SFMPalette.line, lineWidth: 1))
            }
            .foregroundStyle(SFMPalette.text)
        }
    }

    @ViewBuilder private var appIcon: some View {
        let shape = RoundedRectangle(cornerRadius: 13, style: .continuous)
        let icons = Bundle.main.object(forInfoDictionaryKey: "CFBundleIcons") as? [String: Any]
        let primary = icons?["CFBundlePrimaryIcon"] as? [String: Any]
        if let file = (primary?["CFBundleIconFiles"] as? [String])?.last, let image = UIImage(named: file) {
            Image(uiImage: image).resizable().frame(width: 52, height: 52).clipShape(shape).accessibilityHidden(true)
        } else {
            shape.fill(.tint).frame(width: 52, height: 52)
                .overlay(Image(systemName: "chart.bar.fill").foregroundStyle(SFMPalette.onAccent)).accessibilityHidden(true)
        }
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(sfmText("البريد أو اسم المستخدم", "Email or username", "E-mail ou nom d’utilisateur")).font(.subheadline.weight(.semibold)).accessibilityHidden(true)
                TextField("", text: $identifier)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($focus, equals: .identifier)
                    .onSubmit { focus = .password }
                    .accessibilityLabel(sfmText("البريد أو اسم المستخدم", "Email or username", "E-mail ou nom d’utilisateur"))
                    .modifier(InputBox(isFocused: focus == .identifier))
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(sfmText("كلمة المرور", "Password", "Mot de passe")).font(.subheadline.weight(.semibold)).accessibilityHidden(true)
                HStack(spacing: 4) {
                    Group {
                        if showsPassword { TextField("", text: $password).textInputAutocapitalization(.never).autocorrectionDisabled() }
                        else { SecureField("", text: $password) }
                    }
                    .textContentType(.password)
                    .submitLabel(.go)
                    .focused($focus, equals: .password)
                    .onSubmit(signIn)
                    .accessibilityLabel(sfmText("كلمة المرور", "Password", "Mot de passe"))
                    Button { showsPassword.toggle() } label: {
                        Image(systemName: showsPassword ? "eye.slash" : "eye").foregroundStyle(SFMPalette.muted).frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(showsPassword ? sfmText("إخفاء كلمة المرور", "Hide password", "Masquer le mot de passe") : sfmText("إظهار كلمة المرور", "Show password", "Afficher le mot de passe"))
                }
                .modifier(InputBox(isFocused: focus == .password))
                website(sfmText("نسيت كلمة المرور؟", "Forgot your password?", "Mot de passe oublié ?"), mode: "forgot")
            }
        }
    }

    private var signInButton: some View {
        Button(action: signIn) {
            Group {
                if auth.isAuthenticating { ProgressView().tint(SFMPalette.onAccent) }
                else { Text(sfmText("تسجيل الدخول", "Sign in", "Connexion")).font(.body.weight(.bold)) }
            }
            .foregroundStyle(SFMPalette.onAccent)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(.tint, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!isReady)
        .opacity(isReady || auth.isAuthenticating ? 1 : 0.55)
    }

    private var otherWays: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                SFMPalette.line.frame(height: 1)
                Text(sfmText("أو", "or", "ou")).font(.subheadline).foregroundStyle(SFMPalette.muted)
                SFMPalette.line.frame(height: 1)
            }
            if providers.google {
                // Google's own rules: its full-colour mark on white, never recoloured.
                Button { Task { await auth.signInWithGoogle() } } label: {
                    HStack(spacing: 12) {
                        Image("GoogleMark").resizable().scaledToFit().frame(width: 22, height: 22).accessibilityHidden(true)
                        Text(sfmText("المتابعة بحساب Google", "Continue with Google", "Continuer avec Google")).font(.body.weight(.semibold))
                    }
                    .foregroundStyle(Color(red: 0.12, green: 0.12, blue: 0.12))
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(scheme == .dark ? Color.clear : Color(red: 0.78, green: 0.80, blue: 0.84), lineWidth: 1))
                    .shadow(color: .black.opacity(scheme == .dark ? 0 : 0.06), radius: 6, y: 2)
                }
                .buttonStyle(.plain)
            }
            if providers.apple {
                SignInWithAppleButton(.continue) { request in
                    nonce = ProviderSignIn.randomText()
                    request.requestedScopes = [.email, .fullName]
                    request.nonce = ProviderSignIn.hexDigest(nonce)
                } onCompletion: { result in
                    Task { await auth.signInWithApple(result, nonce: nonce) }
                }
                .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
                .frame(height: 54)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                // The button keeps its first language unless it is rebuilt.
                .id("\(language)-\(scheme == .dark)")
            }
        }
        .disabled(auth.isAuthenticating)
    }

    private var footer: some View {
        VStack(spacing: 6) {
            website(sfmText("ما عندك حساب؟ أنشئ حساباً", "No account? Create one", "Pas de compte ? Créez-en un"), mode: "register")
            Text(sfmText("نفس الحساب يشتغل على الموقع والتطبيقات الثلاثة.", "One account works on the website and all three apps.", "Un seul compte pour le site et les trois applications."))
                .font(.footnote).foregroundStyle(SFMPalette.muted).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }

    private func signIn() {
        guard isReady else { return }
        focus = nil
        Task {
            await auth.signIn(email: identifier, password: password)
            if auth.isAuthenticated || auth.pendingMfaMethod != nil { password = "" }
        }
    }

    @ViewBuilder private func website(_ title: String, mode: String) -> some View {
        if let url = URL(string: "https://www.the-sfm.com/login?mode=\(mode)") {
            Link(title, destination: url).font(.subheadline.weight(.semibold)).tint(SFMPalette.accent).frame(minHeight: 44)
        }
    }
}

private struct InputBox: ViewModifier {
    let isFocused: Bool

    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 14)
            .frame(minHeight: 54)
            .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(isFocused ? SFMPalette.accent : SFMPalette.line, lineWidth: isFocused ? 2 : 1))
    }
}
