import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit

/// The public half of signing in with Google or Apple. No secret lives here:
/// Google's code needs the verifier made for this attempt, and Apple's token
/// needs the nonce made for this attempt.
enum ProviderSignIn {
    /// Which providers the website's sign-in service accepts right now.
    struct Availability {
        var google = true
        var apple = false
    }

    private struct Settings: Decodable {
        let external: [String: Bool]
    }

    static func availability() async -> Availability {
        guard let baseURL = SupabaseConfig.url, let anonKey = SupabaseConfig.anonKey else { return Availability() }
        var request = URLRequest(url: baseURL.appendingPathComponent("auth/v1/settings"), timeoutInterval: 15)
        request.setValue(anonKey, forHTTPHeaderField: "apikey")
        guard let (data, _) = try? await URLSession.shared.data(for: request),
              let settings = try? JSONDecoder().decode(Settings.self, from: data) else { return Availability() }
        return Availability(google: settings.external["google"] == true, apple: settings.external["apple"] == true)
    }

    /// 43 URL-safe characters from 32 random bytes.
    static func randomText() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            return (UUID().uuidString + UUID().uuidString).replacingOccurrences(of: "-", with: "")
        }
        return urlSafe(Data(bytes))
    }

    static func hexDigest(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private static func urlSafe(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    /// The website's /auth/app route passes the one-time code to `thesfm://auth/callback`.
    static func googleAddress(verifier: String) -> URL? {
        guard let baseURL = SupabaseConfig.url else { return nil }
        return baseURL.appendingPathComponent("auth/v1/authorize").appending(queryItems: [
            URLQueryItem(name: "provider", value: "google"),
            URLQueryItem(name: "redirect_to", value: SupabaseConfig.apiBaseURL.appendingPathComponent("auth/app").absoluteString),
            URLQueryItem(name: "code_challenge", value: urlSafe(Data(SHA256.hash(data: Data(verifier.utf8))))),
            URLQueryItem(name: "code_challenge_method", value: "s256"),
            // Someone with two Google accounts picks one every time.
            URLQueryItem(name: "prompt", value: "select_account"),
        ])
    }

    @MainActor static func code(from address: URL) async throws -> String? {
        let anchor = SignInAnchor()
        let answer: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: address, callbackURLScheme: "thesfm") { url, error in
                if let url { continuation.resume(returning: url) }
                else { continuation.resume(throwing: error ?? URLError(.badServerResponse)) }
                // Both must outlive the sheet.
                anchor.session = nil
            }
            session.presentationContextProvider = anchor
            anchor.session = session
            session.start()
        }
        return URLComponents(url: answer, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "code" }?.value
    }

    /// Closing the sheet is a choice, not a failure to report.
    static func wasCancelled(_ error: Error) -> Bool {
        if let error = error as? ASWebAuthenticationSessionError { return error.code == .canceledLogin }
        if let error = error as? ASAuthorizationError { return error.code == .canceled }
        return error is CancellationError
    }
}

private final class SignInAnchor: NSObject, ASWebAuthenticationPresentationContextProviding {
    var session: ASWebAuthenticationSession?

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }
}
