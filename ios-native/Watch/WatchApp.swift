import SwiftUI
import WatchKit

@main
struct TheSFMInvestorWatchApp: App {
    @WKApplicationDelegateAdaptor private var delegate: WatchDelegate

    var body: some Scene {
        WindowGroup { WatchPortfolioView() }
    }
}

final class WatchDelegate: NSObject, WKApplicationDelegate {
    func applicationDidFinishLaunching() { WatchLink.shared.start() }

    func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
        for task in backgroundTasks {
            guard task is WKWatchConnectivityRefreshBackgroundTask else { task.setTaskCompletedWithSnapshot(false); continue }
            // The key arrives through WatchLink while this task holds the app awake.
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { task.setTaskCompletedWithSnapshot(false) }
        }
    }
}

struct WatchPortfolioView: View {
    @Environment(\.scenePhase) private var phase
    @State private var entry: PortfolioEntry?
    @State private var isLoading = false

    private var language: String { entry?.language ?? SFMWidgetKey.load()?.language ?? "ar" }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(entry?.title ?? "محفظتي")
                .navigationBarTitleDisplayMode(.inline)
        }
        .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
        .onChange(of: phase, initial: true) { _, phase in
            guard phase == .active else { return }
            WatchLink.shared.ask()
            Task { await load() }
        }
        .onReceive(NotificationCenter.default.publisher(for: WatchLink.changed).receive(on: DispatchQueue.main)) { _ in Task { await load() } }
    }

    @ViewBuilder private var content: some View {
        if let entry {
            switch entry.state {
            case .reading(let reading): portfolio(entry, reading)
            case .signedOut: message(entry.text("افتح SFM Investor في آيفونك", "Open SFM Investor on your iPhone", "Ouvrez SFM Investor sur votre iPhone"),
                                     entry.text("الساعة تاخذ دخولك منه. ما تكتب شي هني.", "The watch takes your sign-in from it. Nothing to type here.", "La montre reprend votre connexion. Rien à saisir ici."))
            case .unavailable: message(entry.text("ما قدرنا نجيب محفظتك الآن", "Your portfolio is unavailable now", "Portefeuille indisponible"),
                                       entry.text("جرّب بعد شوي.", "Try again in a moment.", "Réessayez dans un instant."))
            }
        } else {
            ProgressView()
        }
    }

    private func portfolio(_ entry: PortfolioEntry, _ reading: PortfolioReading) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(PortfolioReading.amount(reading.value)).font(.title2.weight(.bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
                    HStack(spacing: 8) {
                        if let change = reading.change { WatchMove(entry: entry, value: PortfolioReading.amount(change), direction: reading.direction) }
                        if let percent = reading.changePercent { Text(PortfolioReading.percent(percent)).foregroundStyle(PortfolioLook.tone(reading.direction)).lineLimit(1).minimumScaleFactor(0.7) }
                    }
                    .font(.footnote.weight(.bold))
                }
                .privacySensitive()
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 12).padding(.vertical, 10)
                .background(PortfolioLook.ground, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .padding(.bottom, 4)
                ForEach(Array(reading.holdings.enumerated()), id: \.offset) { index, holding in
                    if index > 0 { Divider() }
                    WatchHolding(entry: entry, holding: holding).padding(.horizontal, 4).frame(minHeight: 38)
                }
                Button { Task { await load() } } label: {
                    HStack(spacing: 6) {
                        if isLoading { ProgressView().frame(width: 16, height: 16) } else { Image(systemName: "arrow.clockwise") }
                        Text(entry.updated)
                    }
                    .font(.footnote)
                    .frame(maxWidth: .infinity)
                }
                .disabled(isLoading)
                .accessibilityHint(entry.text("تحديث", "Refresh", "Actualiser"))
                .padding(.top, 8)
            }
        }
    }

    private func message(_ title: String, _ detail: String) -> some View {
        ScrollView {
            VStack(spacing: 8) {
                Image(systemName: "chart.line.uptrend.xyaxis").font(.title2.weight(.semibold)).foregroundStyle(.white)
                    .frame(width: 46, height: 46)
                    .background(Color(red: 0x4F / 255, green: 0x46 / 255, blue: 0xE5 / 255), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .accessibilityHidden(true)
                Text(title).font(.headline)
                Text(detail).font(.footnote).foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
        }
    }

    private func load() async {
        #if DEBUG
        // Example figures for the picture the build server takes.
        if ProcessInfo.processInfo.arguments.contains("-sfm-watch-sample") {
            entry = PortfolioEntry(date: .now, language: "ar", state: .reading(.watchSample))
            return
        }
        #endif
        guard !isLoading else { return }
        isLoading = true
        entry = await PortfolioSource.read(allHoldings: true)
        isLoading = false
    }
}

#if DEBUG
private extension PortfolioReading {
    static let watchSample = PortfolioReading(value: "4,579.702 د.ك", direction: "up", change: "+1.720 د.ك", changePercent: "+0.04%", holdings: [
        Holding(symbol: "KFH", name: "بيت التمويل الكويتي", value: "203.299 د.ك", percent: "+0.52%", direction: "up"),
        Holding(symbol: "AMD", name: "AMD", value: "36.913 د.ك", percent: "−1.10%", direction: "down"),
    ])
}
#endif
