import AuthenticationServices
import Combine
import Foundation
import LocalAuthentication
import Security
import SwiftUI
import UIKit

enum NativeMfaMethod: String {
    case totp
    case email
}

@MainActor
final class AuthSessionStore: ObservableObject {
    @Published private(set) var isAuthenticated = false
    @Published private(set) var isAuthenticating = false
    @Published private(set) var protection = ProtectionState()
    var isDeviceLocked: Bool { protection.locked }
    private var localAuthentication: LAContext?
    private var signInInterrupted = false

    /// Off unless the person turns it on in the account tab.
    static let lockKey = "sfm-app-lock"
    private var lockEnabled: Bool { UserDefaults.standard.bool(forKey: Self.lockKey) }

    private func resetAccess(locked: Bool = false) {
        localAuthentication?.invalidate()
        localAuthentication = nil
        protection.reset(locked: locked)
        if locked { errorMessage = nil }
    }
    @Published private(set) var accessToken: String?
    @Published private(set) var errorMessage: String?
    /** The password-only token stays in memory; only the method is observable. */
    @Published private(set) var pendingMfaMethod: NativeMfaMethod?

    private let storage: SecureSessionStorage
    private let applicationName: String
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    @Published private var sessionGeneration = UUID()
    private var refreshTask: Task<StoredSession, Error>?
    private var mfaChallenge: PendingMfa?
    /// The website checks every request itself. This check only decides whether to
    /// ask for a code, so one answer serves a token for a few minutes.
    private var checkedToken: (value: String, until: Date)?
    var identityRevision: UUID { sessionGeneration }

    /// The username or email of the open account, read from its own token, so a
    /// person with two accounts can see which one is empty.
    var accountName: String? {
        guard isAuthenticated, let part = accessToken?.split(separator: ".").dropFirst().first else { return nil }
        var text = part.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        text += String(repeating: "=", count: (4 - text.count % 4) % 4)
        guard let data = Data(base64Encoded: text), let claims = try? decoder.decode(AccountClaims.self, from: data) else { return nil }
        return claims.email.map(SignInIdentifier.displayName)
    }

    init(applicationName: String = "THE SFM Finance", keychainService: String = "com.thesfm.finance") {
        self.applicationName = applicationName
        self.storage = SecureSessionStorage(service: keychainService)
        restoreSession()
    }

    func restoreSession() {
        mfaChallenge = nil
        pendingMfaMethod = nil
        guard let storedSession = storage.load() else {
            storage.remove()
            SFMWidgetLink.disconnect()
            isAuthenticated = false
            accessToken = nil
            return
        }

        accessToken = storedSession.accessToken
        isAuthenticated = true
        // With the lock on, token refresh, MFA checks and private reads wait for local authentication.
        resetAccess(locked: lockEnabled)
    }

    func signIn(email: String, password: String) async {
        let normalizedEmail = SignInIdentifier.email(for: email)
        guard !normalizedEmail.isEmpty, !password.isEmpty else {
            errorMessage = sfmText("أدخل البريد أو اسم المستخدم وكلمة المرور.", "Enter your email or username and password.", "Saisissez votre e-mail ou nom d’utilisateur et votre mot de passe.")
            return
        }
        guard SupabaseConfig.isConfigured else {
            errorMessage = sfmText("لم تُضبط خدمة تسجيل الدخول لهذا الإصدار بعد.", "Sign-in is not configured for this build.", "La connexion n’est pas configurée pour cette version.")
            return
        }

        await establish { [self] in
            try await requestSession(grantType: "password", body: ["email": normalizedEmail, "password": password])
        }
    }

    /// Google opens in the system's own sign-in sheet. The website hands back a
    /// one-time code that only this attempt's verifier can redeem.
    func signInWithGoogle() async {
        guard !isAuthenticating else { return }
        await establish { [self] in
            let verifier = ProviderSignIn.randomText()
            guard let address = ProviderSignIn.googleAddress(verifier: verifier) else { throw AuthenticationError.missingConfiguration }
            guard let code = try await ProviderSignIn.code(from: address) else { throw CancellationError() }
            return try await requestSession(grantType: "pkce", body: ["auth_code": code, "code_verifier": verifier])
        }
    }

    func signInWithApple(_ result: Result<ASAuthorization, Error>, nonce: String) async {
        guard !isAuthenticating else { return }
        await establish { [self] in
            guard let credential = try result.get().credential as? ASAuthorizationAppleIDCredential,
                  let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else { throw AuthenticationError.unavailable }
            return try await requestSession(grantType: "id_token", body: ["provider": "apple", "id_token": token, "nonce": nonce])
        }
    }

    /// Every way in passes the same security check before anything is stored.
    private func establish(_ request: () async throws -> StoredSession) async {
        guard SupabaseConfig.isConfigured else {
            errorMessage = AuthenticationError.missingConfiguration.errorDescription
            return
        }
        resetForCredentialChange()
        signInInterrupted = false
        let generation = sessionGeneration

        isAuthenticating = true
        errorMessage = nil
        defer { isAuthenticating = false }

        do {
            let session = try await request()
            guard generation == sessionGeneration else { return }
            do {
                try await assertSessionSecurity(session.accessToken)
            } catch AuthenticationError.mfaRequired(let method) {
                beginMfa(method: method, session: session, generation: generation)
                return
            }
            guard generation == sessionGeneration else { return }
            save(session)
        } catch {
            guard generation == sessionGeneration, !ProviderSignIn.wasCancelled(error) else { return }
            errorMessage = (error as? AuthenticationError)?.errorDescription ?? AuthenticationError.unavailable.errorDescription
        }
    }

    /// Sends (or resends) the account's existing email-MFA code. The challenge
    /// and the first-factor session are kept in memory only.
    func sendMfaEmail() async {
        guard let pending = validPendingMfa(), pending.method == .email else {
            errorMessage = AuthenticationError.challengeExpired.errorDescription
            return
        }
        isAuthenticating = true
        errorMessage = nil
        defer { isAuthenticating = false }
        do {
            let endpoint = SupabaseConfig.apiBaseURL
                .appendingPathComponent("api")
                .appendingPathComponent("auth")
                .appendingPathComponent("mfa")
                .appendingPathComponent("mobile-email")
            let data = try await mfaRequest(endpoint, method: "POST", body: ["action": "start"], accessToken: pending.session.accessToken, includePublicKey: false)
            let response = try decoder.decode(EmailMfaStartResponse.self, from: data)
            guard !response.challenge.isEmpty, isCurrent(pending) else { throw AuthenticationError.challengeExpired }
            var updated = pending
            updated.emailChallenge = response.challenge
            mfaChallenge = updated
        } catch {
            guard pending.generation == sessionGeneration else { return }
            errorMessage = error.localizedDescription
        }
    }

    /// Verifies the website MFA factor. A resulting session is rechecked by the
    /// server before it is written to Keychain.
    func verifyMfa(code: String) async {
        let code = MoneyFormatter.latinDigits(code)
        signInInterrupted = false
        guard code.range(of: "^[0-9]{6}$", options: .regularExpression) != nil else {
            errorMessage = AuthenticationError.invalidCode.errorDescription
            return
        }
        guard let pending = validPendingMfa() else {
            errorMessage = AuthenticationError.challengeExpired.errorDescription
            return
        }
        isAuthenticating = true
        errorMessage = nil
        defer { isAuthenticating = false }
        do {
            let verified: StoredSession
            if pending.method == .totp {
                verified = try await verifyTotp(pending: pending, code: code)
            } else {
                guard let challenge = pending.emailChallenge else { throw AuthenticationError.challengeRequired }
                let endpoint = SupabaseConfig.apiBaseURL
                    .appendingPathComponent("api")
                    .appendingPathComponent("auth")
                    .appendingPathComponent("mfa")
                    .appendingPathComponent("mobile-email")
                let data = try await mfaRequest(endpoint, method: "POST", body: ["action": "verify", "challenge": challenge, "code": code], accessToken: pending.session.accessToken, includePublicKey: false)
                verified = try session(from: data)
            }
            guard isCurrent(pending) else { throw AuthenticationError.challengeExpired }
            do {
                try await assertSessionSecurity(verified.accessToken)
            } catch AuthenticationError.mfaRequired(_) {
                throw AuthenticationError.mfaNotVerified
            }
            guard isCurrent(pending) else { throw AuthenticationError.challengeExpired }
            mfaChallenge = nil
            pendingMfaMethod = nil
            save(verified)
        } catch {
            guard pending.generation == sessionGeneration else { return }
            errorMessage = error.localizedDescription
        }
    }

    /// Removes local state before best-effort first-factor logout. This cannot
    /// revoke a previously persisted session belonging to another account.
    func cancelMfa() async {
        guard let pending = mfaChallenge else { return }
        discardPendingMfa(pending)
        guard let baseURL = SupabaseConfig.url, let anonKey = SupabaseConfig.anonKey else { return }
        let endpoint = baseURL
            .appendingPathComponent("auth")
            .appendingPathComponent("v1")
            .appendingPathComponent("logout")
            .appending(queryItems: [URLQueryItem(name: "scope", value: "local")])
        _ = try? await mfaRequest(endpoint, method: "POST", body: nil, accessToken: pending.session.accessToken, includePublicKey: true, publicKey: anonKey)
    }

    func signOut() {
        sessionGeneration = UUID()
        refreshTask?.cancel()
        refreshTask = nil
        mfaChallenge = nil
        pendingMfaMethod = nil
        storage.remove()
        SFMWidgetLink.disconnect()
        isAuthenticated = false
        accessToken = nil
        resetAccess()
        signInInterrupted = false
        errorMessage = nil
    }

    func lock() {
        if isAuthenticating { signInInterrupted = true }
        guard lockEnabled, isAuthenticated, pendingMfaMethod == nil else { return }
        protection.lock()
        errorMessage = nil
    }

    func enterBackground() {
        lock()
        // Face ID can briefly make the scene inactive. Only a real trip to
        // the background invalidates an ongoing system challenge.
        if protection.challenge != nil { resetAccess(locked: true) }
    }

    func unlock() async {
        guard isAuthenticated, pendingMfaMethod == nil, UIApplication.shared.applicationState == .active,
              let attempt = protection.startUnlock() else { return }
        let context = LAContext()
        localAuthentication = context
        defer { if localAuthentication === context { localAuthentication = nil } }
        var policyError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &policyError) else {
            protection.finishUnlock(attempt, success: false)
            errorMessage = sfmText("فعّل رمز مرور الجهاز لاستخدام القفل الآمن.", "Set a device passcode to unlock.", "Activez le code de l’appareil pour déverrouiller.")
            return
        }
        let reason = sfmText("تأكيد هويتك لعرض بياناتك المحمية", "Verify your identity to view protected data", "Confirmez votre identité pour afficher les données protégées")
        let verified = (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "\(reason) · \(applicationName)")) == true
        let accepted = verified && !Task.isCancelled && UIApplication.shared.applicationState != .background
        guard isAuthenticated, pendingMfaMethod == nil, protection.finishUnlock(attempt, success: accepted) else { return }
        errorMessage = accepted ? nil : sfmText("تعذر تأكيد هويتك. حاول مرة أخرى.", "Could not verify your identity. Try again.", "Impossible de confirmer votre identité. Réessayez.")
    }

    private func refresh(_ storedSession: StoredSession) async {
        let generation = sessionGeneration
        do {
            if refreshTask == nil {
                refreshTask = Task { try await self.requestSession(grantType: "refresh_token", body: ["refresh_token": storedSession.refreshToken]) }
            }
            guard let task = refreshTask else { return }
            let session = try await task.value
            guard generation == sessionGeneration else { return }
            refreshTask = nil
            guard isAuthenticated else { return }
            do {
                try await assertSessionSecurity(session.accessToken)
            } catch AuthenticationError.mfaRequired(let method) {
                beginMfa(method: method, session: session, generation: generation)
                return
            }
            guard generation == sessionGeneration else { return }
            save(session)
        } catch {
            guard generation == sessionGeneration else { return }
            refreshTask = nil
            if let error = error as? AuthenticationError, case .invalidCredentials = error { signOut() }
            else { errorMessage = sfmText("تعذر تحديث الجلسة الآن. تحقق من الاتصال وأعد المحاولة.", "Check your connection and try refreshing your session again.", "Vérifiez votre connexion et réessayez d’actualiser la session.") }
        }
    }

    func validAccessToken() async -> SessionCredential? {
        let generation = sessionGeneration
        let ticket = protection.revision
        @MainActor func allowed() -> Bool {
            !Task.isCancelled && generation == sessionGeneration && protection.permits(ticket)
                && isAuthenticated && pendingMfaMethod == nil
        }
        guard allowed(), let stored = storage.load() else { return nil }
        if stored.expiresAt <= Date().addingTimeInterval(60) { await refresh(stored) }
        guard allowed(), let active = storage.load(), active.expiresAt > Date() else { return nil }
        do {
            if checkedToken?.value != active.accessToken || (checkedToken?.until ?? .distantPast) < Date() {
                try await assertSessionSecurity(active.accessToken)
                checkedToken = (active.accessToken, Date().addingTimeInterval(300))
            }
        } catch AuthenticationError.mfaRequired(let method) {
            if generation == sessionGeneration { beginMfa(method: method, session: active, generation: generation) }
            return nil
        } catch {
            if allowed() { errorMessage = error.localizedDescription }
            return nil
        }
        guard allowed(), active.accessToken == accessToken else { return nil }
        return SessionCredential(value: active.accessToken) { [weak self] in
            guard let self else { return false }
            return self.sessionGeneration == generation && self.protection.permits(ticket)
                && self.isAuthenticated && self.pendingMfaMethod == nil && self.accessToken == active.accessToken
        }
    }

    private func resetForCredentialChange() {
        sessionGeneration = UUID()
        refreshTask?.cancel()
        refreshTask = nil
        mfaChallenge = nil
        pendingMfaMethod = nil
        storage.remove()
        SFMWidgetLink.disconnect()
        isAuthenticated = false
        accessToken = nil
        resetAccess()
    }

    private func beginMfa(method: NativeMfaMethod, session: StoredSession, generation: UUID) {
        guard generation == sessionGeneration else { return }
        resetAccess()
        sessionGeneration = UUID()
        // The candidate session is never stored, published, or passed to views.
        storage.remove()
        SFMWidgetLink.disconnect()
        isAuthenticated = false
        accessToken = nil
        mfaChallenge = PendingMfa(method: method, session: session, generation: sessionGeneration)
        pendingMfaMethod = method
        errorMessage = nil
    }

    private func discardPendingMfa(_ pending: PendingMfa) {
        guard mfaChallenge?.id == pending.id else { return }
        sessionGeneration = UUID()
        refreshTask?.cancel()
        refreshTask = nil
        mfaChallenge = nil
        pendingMfaMethod = nil
        storage.remove()
        SFMWidgetLink.disconnect()
        isAuthenticated = false
        accessToken = nil
        resetAccess()
        errorMessage = nil
    }

    private func validPendingMfa() -> PendingMfa? {
        guard let pending = mfaChallenge, isCurrent(pending) else {
            mfaChallenge = nil
            pendingMfaMethod = nil
            return nil
        }
        return pending
    }

    private func isCurrent(_ pending: PendingMfa) -> Bool {
        pending.generation == sessionGeneration && mfaChallenge?.id == pending.id && pending.expiresAt > Date()
    }

    private func verifyTotp(pending: PendingMfa, code: String) async throws -> StoredSession {
        guard let baseURL = SupabaseConfig.url, let anonKey = SupabaseConfig.anonKey else { throw AuthenticationError.missingConfiguration }
        let userEndpoint = baseURL.appendingPathComponent("auth").appendingPathComponent("v1").appendingPathComponent("user")
        let userData = try await mfaRequest(userEndpoint, method: "GET", body: nil, accessToken: pending.session.accessToken, includePublicKey: true, publicKey: anonKey)
        let account = try decoder.decode(SupabaseMfaAccount.self, from: userData)
        guard let factor = account.factors.first(where: { $0.factorType == "totp" && $0.status == "verified" }), isCurrent(pending) else { throw AuthenticationError.challengeExpired }
        let factorEndpoint = baseURL.appendingPathComponent("auth").appendingPathComponent("v1").appendingPathComponent("factors").appendingPathComponent(factor.id)
        let challengeData = try await mfaRequest(factorEndpoint.appendingPathComponent("challenge"), method: "POST", body: [:], accessToken: pending.session.accessToken, includePublicKey: true, publicKey: anonKey)
        let challenge = try decoder.decode(SupabaseMfaChallenge.self, from: challengeData)
        guard !challenge.id.isEmpty, isCurrent(pending) else { throw AuthenticationError.challengeExpired }
        let verified = try await mfaRequest(factorEndpoint.appendingPathComponent("verify"), method: "POST", body: ["challenge_id": challenge.id, "code": code], accessToken: pending.session.accessToken, includePublicKey: true, publicKey: anonKey)
        return try session(from: verified)
    }

    private func assertSessionSecurity(_ token: String) async throws {
        let endpoint = SupabaseConfig.apiBaseURL.appendingPathComponent("api/mobile/session")
        guard endpoint.scheme == "https" else { throw AuthenticationError.unavailable }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "GET"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw AuthenticationError.unavailable }
        if http.statusCode == 403,
           let result = try? decoder.decode(SessionSecurityResponse.self, from: data),
           result.code == "MFA_REQUIRED",
           let method = result.mfaType.flatMap(NativeMfaMethod.init(rawValue:)) {
            throw AuthenticationError.mfaRequired(method)
        }
        guard 200..<300 ~= http.statusCode,
              (try? decoder.decode(SessionSecurityResponse.self, from: data))?.ok == true else {
            throw http.statusCode == 401 ? AuthenticationError.invalidCredentials : AuthenticationError.unavailable
        }
    }

    private func requestSession(grantType: String, body: [String: String]) async throws -> StoredSession {
        guard let baseURL = SupabaseConfig.url, let anonKey = SupabaseConfig.anonKey else {
            throw AuthenticationError.missingConfiguration
        }

        let endpoint = baseURL
            .appendingPathComponent("auth")
            .appendingPathComponent("v1")
            .appendingPathComponent("token")
            .appending(queryItems: [URLQueryItem(name: "grant_type", value: grantType)])
        guard endpoint.scheme == "https" else { throw AuthenticationError.unavailable }

        var request = URLRequest(url: endpoint)
        request.timeoutInterval = 15
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(anonKey, forHTTPHeaderField: "apikey")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw AuthenticationError.unavailable
        }
        guard 200..<300 ~= httpResponse.statusCode else {
            throw [400, 401, 403].contains(httpResponse.statusCode) ? AuthenticationError.invalidCredentials : AuthenticationError.unavailable
        }

        let responseBody = try decoder.decode(SupabaseSessionResponse.self, from: data)
        return StoredSession(
            accessToken: responseBody.accessToken,
            refreshToken: responseBody.refreshToken,
            expiresAt: Date().addingTimeInterval(TimeInterval(responseBody.expiresIn))
        )
    }

    private func session(from data: Data) throws -> StoredSession {
        let response = try decoder.decode(SupabaseSessionResponse.self, from: data)
        guard !response.accessToken.isEmpty, !response.refreshToken.isEmpty, response.expiresIn > 0 else { throw AuthenticationError.unavailable }
        return StoredSession(accessToken: response.accessToken, refreshToken: response.refreshToken, expiresAt: Date().addingTimeInterval(TimeInterval(response.expiresIn)))
    }

    private func mfaRequest(_ endpoint: URL, method: String, body: [String: Any]?, accessToken: String, includePublicKey: Bool, publicKey: String? = nil) async throws -> Data {
        guard endpoint.scheme == "https" else { throw AuthenticationError.unavailable }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        if includePublicKey {
            guard let publicKey else { throw AuthenticationError.missingConfiguration }
            request.setValue(publicKey, forHTTPHeaderField: "apikey")
        }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw AuthenticationError.unavailable }
        guard 200..<300 ~= http.statusCode else { throw mfaFailure(status: http.statusCode, data: data) }
        return data
    }

    private func mfaFailure(status: Int, data: Data) -> AuthenticationError {
        let failure = try? decoder.decode(MfaFailureResponse.self, from: data)
        switch failure?.code {
        case "INVALID_CODE", "challenge_failed": return .invalidCode
        case "CHALLENGE_EXPIRED", "CHALLENGE_REQUIRED": return .challengeExpired
        case "MFA_REQUIRED": return .mfaNotVerified
        default: return [400, 401, 403].contains(status) ? .invalidCredentials : .unavailable
        }
    }

    private func save(_ session: StoredSession) {
        guard pendingMfaMethod == nil else { return }
        guard let data = try? encoder.encode(session) else {
            errorMessage = sfmText("تعذر حفظ جلسة تسجيل الدخول بأمان.", "Could not securely save your session.", "Impossible d’enregistrer votre session en toute sécurité.")
            return
        }

        guard storage.save(data) else {
            errorMessage = sfmText("تعذر حفظ جلسة تسجيل الدخول بأمان.", "Could not securely save your session.", "Impossible d’enregistrer votre session en toute sécurité.")
            return
        }
        if lockEnabled && !isAuthenticated && signInInterrupted { resetAccess(locked: true) }
        accessToken = session.accessToken
        // Every caller has just checked this session.
        checkedToken = (session.accessToken, Date().addingTimeInterval(300))
        isAuthenticated = true
    }
}

private struct SupabaseSessionResponse: Decodable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
    }
}

private struct AccountClaims: Decodable { let email: String? }

private struct StoredSession: Codable {
    let accessToken: String
    let refreshToken: String
    let expiresAt: Date
}

private struct PendingMfa {
    let id = UUID()
    let method: NativeMfaMethod
    let session: StoredSession
    let generation: UUID
    let expiresAt = Date().addingTimeInterval(10 * 60)
    var emailChallenge: String?
}

private struct SessionSecurityResponse: Decodable {
    let ok: Bool?
    let code: String?
    let mfaType: String?
}

private struct EmailMfaStartResponse: Decodable { let challenge: String }
private struct SupabaseMfaAccount: Decodable { let factors: [SupabaseMfaFactor] }
private struct SupabaseMfaFactor: Decodable {
    let id: String
    let factorType: String
    let status: String
    enum CodingKeys: String, CodingKey { case id, factorType = "factor_type", status }
}
private struct SupabaseMfaChallenge: Decodable { let id: String }
private struct MfaFailureResponse: Decodable { let code: String? }

private enum AuthenticationError: LocalizedError {
    case missingConfiguration
    case unavailable
    case invalidCredentials
    case mfaRequired(NativeMfaMethod)
    case invalidCode
    case challengeExpired
    case challengeRequired
    case mfaNotVerified

    var errorDescription: String? {
        switch self {
        case .missingConfiguration:
            return sfmText("لم تُضبط خدمة تسجيل الدخول لهذا الإصدار بعد.", "Sign-in is not configured for this build.", "La connexion n’est pas configurée pour cette version.")
        case .unavailable:
            return sfmText("تعذر الاتصال بخدمة تسجيل الدخول. حاول مرة أخرى.", "Could not reach the sign-in service. Try again.", "Service de connexion inaccessible. Réessayez.")
        case .invalidCredentials:
            return sfmText("بيانات الدخول غير صحيحة.", "Incorrect sign-in details.", "Identifiants incorrects.")
        case .mfaRequired(_):
            return sfmText("يلزم تحقق إضافي قبل عرض البيانات الخاصة.", "Additional account verification is required before private data can be displayed.", "Une vérification supplémentaire est nécessaire pour afficher les données privées.")
        case .invalidCode:
            return sfmText("رمز التحقق غير صحيح. حاول مرة أخرى.", "The verification code is incorrect. Try again.", "Code incorrect. Réessayez.")
        case .challengeExpired:
            return sfmText("انتهت صلاحية التحقق. سجّل الدخول مجددًا.", "Verification expired. Sign in again.", "Vérification expirée. Reconnectez-vous.")
        case .challengeRequired:
            return sfmText("أرسل رمزًا إلى البريد أولًا.", "Send an email code first.", "Envoyez d’abord un code par e-mail.")
        case .mfaNotVerified:
            return sfmText("لم يكتمل التحقق الإضافي.", "Additional verification did not complete.", "La vérification supplémentaire a échoué.")
        }
    }
}

struct MfaVerificationView: View {
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var code = ""

    private func text(_ ar: String, _ en: String, _ fr: String) -> String {
        language == "fr" ? fr : language == "en" ? en : ar
    }

    var body: some View {
        let method = auth.pendingMfaMethod
        ZStack {
            SFMPalette.ground.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(.tint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(text("تحقق إضافي", "Additional verification", "Vérification supplémentaire"))
                        .font(.largeTitle.weight(.bold))
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(method == .totp
                        ? text("أدخل الرمز من تطبيق المصادقة لإكمال تسجيل الدخول.", "Enter the code from your authenticator app to finish signing in.", "Saisissez le code de votre application d’authentification pour terminer la connexion.")
                        : text("أرسل رمزاً إلى بريد حسابك ثم أدخله لإكمال تسجيل الدخول.", "Send a code to your account email, then enter it to finish signing in.", "Envoyez un code à l’adresse e-mail de votre compte, puis saisissez-le pour terminer la connexion."))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                    if method == .email {
                        Button(text("إرسال أو إعادة إرسال الرمز", "Send or resend code", "Envoyer ou renvoyer le code")) {
                            Task { await auth.sendMfaEmail() }
                        }
                        .buttonStyle(.bordered)
                        .disabled(auth.isAuthenticating)
                    }
                    TextField(text("رمز التحقق", "Verification code", "Code de vérification"), text: $code)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                        .multilineTextAlignment(.center)
                        .font(.title2.monospacedDigit())
                        .onChange(of: code) { _, value in code = MoneyFormatter.verificationDigits(value) }
                        .padding()
                        .background(SFMPalette.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    Button {
                        Task { await auth.verifyMfa(code: code) }
                    } label: {
                        if auth.isAuthenticating { ProgressView().frame(maxWidth: .infinity) }
                        else { Text(text("تحقق", "Verify", "Vérifier")).frame(maxWidth: .infinity) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(auth.isAuthenticating || code.count != 6 || method == nil)
                    if let error = auth.errorMessage {
                        Text(error)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    Button(text("إلغاء والعودة لتسجيل الدخول", "Cancel and return to sign in", "Annuler et revenir à la connexion"), role: .destructive) {
                        Task { await auth.cancelMfa() }
                    }
                    .disabled(auth.isAuthenticating)
                    .frame(maxWidth: .infinity)
                }
                .padding(24)
                .frame(maxWidth: 620)
            }
        }
        .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
    }
}

private struct SecureSessionStorage {
    private let service: String
    private let account = "supabase-session"

    init(service: String) {
        self.service = service
    }

    func load() -> StoredSession? {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(StoredSession.self, from: data)
    }

    func save(_ data: Data) -> Bool {
        let deleteStatus = SecItemDelete(baseQuery as CFDictionary)
        guard deleteStatus == errSecSuccess || deleteStatus == errSecItemNotFound else {
            return false
        }

        var query = baseQuery
        query[kSecValueData as String] = data
        query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(query as CFDictionary, nil) == errSecSuccess
    }

    func remove() {
        _ = SecItemDelete(baseQuery as CFDictionary)
    }

    private var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}
