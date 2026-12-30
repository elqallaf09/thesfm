import SwiftUI

struct LoginView: View {
    @AppStorage("sfm-language") private var language = "ar"
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String {
        language == "ar" ? ar : language == "fr" ? fr : en
    }
    @EnvironmentObject private var authSession: AuthSessionStore
    @State private var usernameOrEmail = ""
    @State private var password = ""

    var body: some View {
        ZStack {
            AppTheme.Colors.background.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("THE SFM Finance")
                            .font(.system(size: 18, weight: .bold, design: .rounded))
                            .foregroundStyle(AppTheme.Colors.accent)

                        Text(tr("تسجيل الدخول", "Sign in", "Connexion"))
                            .font(.system(size: 38, weight: .heavy, design: .rounded))
                            .foregroundStyle(AppTheme.Colors.textPrimary)

                        Text(tr("ادخل إلى حسابك لإدارة أموالك والتزاماتك من التطبيق.", "Sign in to manage your finances and commitments.", "Connectez-vous pour gérer vos finances et vos engagements."))
                            .font(.system(size: 17, weight: .semibold, design: .rounded))
                            .foregroundStyle(AppTheme.Colors.textSecondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    LoginLanguagePicker()
                    SFMCard {
                        VStack(alignment: .leading, spacing: 16) {
                            TextField(tr("البريد الإلكتروني أو اسم المستخدم", "Email or username", "E-mail ou nom d’utilisateur"), text: $usernameOrEmail)
                                .textContentType(.username)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding()
                                .background(AppTheme.Colors.elevatedSurface)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                            SecureField(tr("كلمة المرور", "Password", "Mot de passe"), text: $password)
                                .textContentType(.password)
                                .padding()
                                .background(AppTheme.Colors.elevatedSurface)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                            Button {
                                Task {
                                    await authSession.signIn(email: usernameOrEmail, password: password)
                                }
                            } label: {
                                Group {
                                    if authSession.isAuthenticating {
                                        ProgressView()
                                            .tint(.white)
                                    } else {
                                        Label(tr("تسجيل الدخول", "Sign in", "Connexion"), systemImage: "arrow.backward.circle.fill")
                                    }
                                }
                                .font(.system(size: 18, weight: .bold, design: .rounded))
                                .frame(maxWidth: .infinity)
                                .padding()
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(AppTheme.Colors.accent)
                            .disabled(authSession.isAuthenticating)

                            if let errorMessage = authSession.errorMessage {
                                Text(errorMessage)
                                    .font(.system(size: 13, weight: .semibold, design: .rounded))
                                    .foregroundStyle(.red)
                                    .multilineTextAlignment(.leading)
                            }

                            Text(tr("تُحفظ جلسة تسجيل الدخول في سلسلة مفاتيح الجهاز ولا تُخزن كلمة المرور.", "Your session is stored in Keychain. Your password is never saved.", "Votre session est conservée dans le trousseau. Votre mot de passe n’est jamais enregistré."))
                                .font(.system(size: 13, weight: .medium, design: .rounded))
                                .foregroundStyle(AppTheme.Colors.textSecondary)
                                .multilineTextAlignment(.leading)
                        }
                    }
                }
                .padding(24)
            }
        }
    }
}

#Preview {
    LoginView()
        .environmentObject(AuthSessionStore())
}
