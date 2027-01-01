import Foundation
import WatchConnectivity

/// Hands the widget key to the watch app, and takes it back on sign-out. The key can only
/// read the portfolio. The account's own session never leaves the iPhone.
final class SFMWatchLink: NSObject, WCSessionDelegate {
    static let shared = SFMWatchLink()

    @MainActor func start() {
        guard WCSession.isSupported() else { return }
        SFMWidgetLink.keyChanged = { Self.send() }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private static func message() -> [String: Any] {
        SFMWidgetKey.load().flatMap { try? JSONEncoder().encode($0) }.map { ["key": $0] } ?? ["signedOut": true]
    }

    private static func send() {
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(message())
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { Self.send() }
    func sessionWatchStateDidChange(_ session: WCSession) { Self.send() }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) { replyHandler(Self.message()) }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    // The reader moved to another watch.
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
