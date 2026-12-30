import Foundation

/// A ticket belongs to one continuous unlocked period, even if the
/// same account and bearer are still in use after a second unlock.
struct ProtectionState {
    private(set) var revision = UUID()
    private(set) var locked = false
    private(set) var challenge: UUID?

    mutating func reset(locked: Bool = false) {
        self.locked = locked
        revision = UUID()
        challenge = nil
    }

    mutating func lock() {
        if !locked { reset(locked: true) }
    }

    mutating func startUnlock() -> UUID? {
        guard locked, challenge == nil else { return nil }
        let id = UUID()
        challenge = id
        return id
    }

    @discardableResult
    mutating func finishUnlock(_ id: UUID, success: Bool) -> Bool {
        guard locked, challenge == id else { return false }
        challenge = nil
        if success { locked = false }
        return true
    }

    func permits(_ ticket: UUID) -> Bool {
        !locked && ticket == revision
    }
}

/// The website lets people sign in with a username. Those accounts hold this
/// address, so the apps must build the same one (src/lib/authSecurity.ts).
enum SignInIdentifier {
    static func email(for input: String) -> String {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return value.isEmpty || value.contains("@") ? value : value + "@smart-finance.local"
    }

    static func displayName(_ email: String) -> String {
        email.hasSuffix("@smart-finance.local") ? String(email.dropLast(20)) : email
    }
}
