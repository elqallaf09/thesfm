import Foundation
import WatchConnectivity
import WidgetKit

/// Takes the widget key from the iPhone app. That key can only read the portfolio, so
/// the watch never holds the account's own session and nothing is typed here.
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    /// Posted after the key changed, on any thread.
    static let changed = Notification.Name("sfm-watch-key")

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Asks the iPhone when this watch has no key yet.
    func ask() {
        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable, SFMWidgetKey.load() == nil else { return }
        session.sendMessage(["ask": true], replyHandler: { Self.take($0) }, errorHandler: { _ in })
    }

    private static func take(_ message: [String: Any]) {
        let saved = SFMWidgetKey.load()
        if let data = message["key"] as? Data, let access = try? JSONDecoder().decode(SFMWidgetKey.self, from: data) {
            guard access.key != saved?.key || access.language != saved?.language else { return }
            access.save()
        } else if message["signedOut"] != nil, saved != nil {
            SFMWidgetKey.remove()
        } else {
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
        NotificationCenter.default.post(name: changed, object: nil)
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        guard state == .activated else { return }
        Self.take(session.receivedApplicationContext)
        ask()
    }
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { Self.take(context) }
    func sessionReachabilityDidChange(_ session: WCSession) { ask() }
}
