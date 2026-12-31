import SwiftUI

/// A screen asked for from outside the app: a widget or Siri. It waits here until the
/// reader has signed in and unlocked, then the first tab opens it.
@MainActor final class SFMEntry: ObservableObject {
    static let shared = SFMEntry()
    @Published var pending: SFMDestination?

    /// Only screens to look at or to fill in. Nothing here saves or sends by itself.
    private static let pages: Set<String> = ["finance-today", "expense-add", "business-today", "collect", "invoice-new", "investor-today", "portfolio"]

    /// `thesfm://expense-add?category=food`, as this app's own widgets write it.
    func open(_ url: URL) {
        guard url.scheme == "thesfm", let page = url.host(), Self.pages.contains(page) else { return }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        pending = .page(page, Dictionary(items.compactMap { item in item.value.map { (item.name, $0) } }, uniquingKeysWith: { first, _ in first }))
    }
}

extension View {
    /// Placed on the tab view: hands a waiting screen to the first tab.
    func sfmEntry(home: String, open: @escaping ([SFMDestination]) -> Void) -> some View {
        modifier(SFMEntryModifier(home: home, open: open))
    }
}

private struct SFMEntryModifier: ViewModifier {
    let home: String
    let open: ([SFMDestination]) -> Void
    @ObservedObject private var entry = SFMEntry.shared

    func body(content: Content) -> some View {
        content.onChange(of: entry.pending, initial: true) { _, pending in
            guard let pending else { return }
            entry.pending = nil
            if case .page(home, _) = pending { open([]) } else { open([pending]) }
        }
    }
}
