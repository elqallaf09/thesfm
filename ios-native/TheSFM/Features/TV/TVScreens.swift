import CoreImage.CIFilterBuiltins
import SwiftUI

/// Large rows: name, price, change, then where and when the price came from.
struct TVQuoteTable: View {
    let quotes: [TVQuote]
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        VStack(spacing: 0) {
            ForEach(quotes) { quote in
                HStack(spacing: 28) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(quote.title(language)).font(.system(size: 34, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                        if let code = quote.code { Text(verbatim: code).font(.system(size: 22)).foregroundStyle(palette.muted) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(verbatim: TVFormat.price(quote.price, currency: quote.currency)).font(.system(size: 40, weight: .semibold)).monospacedDigit()
                        if let currency = quote.currency { Text(verbatim: currency).font(.system(size: 20)).foregroundStyle(palette.muted) }
                    }
                    .lineLimit(1).minimumScaleFactor(0.7).frame(width: 270)
                    TVChange(value: quote.changePercent).frame(width: 170)
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(verbatim: quote.source ?? "—")
                        Text(evidence(quote))
                    }
                    .font(.system(size: 20)).foregroundStyle(palette.muted).lineLimit(1).minimumScaleFactor(0.8)
                    .frame(width: 210, alignment: .trailing)
                }
                .frame(maxHeight: .infinity)
                .accessibilityElement(children: .combine)
                if quote.id != quotes.last?.id { palette.line.frame(height: 1) }
            }
        }
    }

    private func evidence(_ quote: TVQuote) -> String {
        guard quote.price != nil else { return language.text("السعر غير متوفر", "Price unavailable", "Cours indisponible") }
        let time = TVFormat.clock(TVFormat.date(quote.observedAt), language: language)
        switch quote.status {
        case "closed": return language.text("إغلاق \(time)", "Close \(time)", "Clôture \(time)")
        case "stale": return language.text("قديم \(time)", "Old \(time)", "Ancien \(time)")
        case "delayed": return language.text("متأخر \(time)", "Delayed \(time)", "Différé \(time)")
        default: return time
        }
    }
}

struct TVChange: View {
    let value: Double?
    @Environment(\.tvPalette) private var palette

    var body: some View {
        let rising = (value ?? 0) > 0, falling = (value ?? 0) < 0
        HStack(spacing: 8) {
            if rising || falling { Image(systemName: rising ? "arrow.up.right" : "arrow.down.right").font(.system(size: 20, weight: .bold)) }
            Text(verbatim: TVFormat.change(value)).font(.system(size: 28, weight: .semibold)).monospacedDigit()
        }
        .environment(\.layoutDirection, .leftToRight)
        .foregroundStyle(rising ? palette.rise : falling ? palette.fall : palette.muted)
        .padding(.horizontal, 16).padding(.vertical, 8)
        .background(rising ? palette.riseSoft : falling ? palette.fallSoft : palette.raised, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .lineLimit(1).fixedSize()
    }
}

/// Loading, failure and empty states share one place in a panel.
struct TVFeedState: View {
    let isLoading: Bool
    let failed: Bool
    let empty: String
    let retry: () -> Void
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        VStack(spacing: 24) {
            if isLoading {
                ProgressView()
            } else {
                Text(failed ? language.text("تعذر تحميل البيانات الآن.", "The data could not be loaded.", "Impossible de charger les données.") : empty)
                    .font(.system(size: 30)).foregroundStyle(palette.muted).multilineTextAlignment(.center)
                Button(action: retry) {
                    Text(language.text("إعادة المحاولة", "Try again", "Réessayer")).font(.system(size: 28, weight: .semibold)).padding(.horizontal, 32).padding(.vertical, 16)
                }
                .buttonStyle(TVButtonStyle())
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct TVNewsList: View {
    let channel: TVChannel
    let title: String?
    let limit: Int
    @Binding var story: TVStory?
    @StateObject private var feed = TVFeed<[TVStory]>()
    @State private var attempt = 0
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        TVPanel {
            VStack(alignment: .leading, spacing: 12) {
                if let title {
                    Text(title).font(.system(size: 30, weight: .bold)).accessibilityAddTraits(.isHeader)
                }
                if let stories = feed.value, !stories.isEmpty {
                    ScrollView {
                        LazyVStack(spacing: 4) {
                            ForEach(stories.prefix(limit)) { item in
                                Button { story = item } label: { TVStoryRow(story: item) }.buttonStyle(TVButtonStyle(plain: true))
                            }
                        }
                        .padding(.horizontal, 6)
                    }
                    .padding(.horizontal, -6)
                } else {
                    TVFeedState(isLoading: feed.isLoading, failed: feed.failed, empty: language.text("لا توجد أخبار متاحة حالياً.", "No news available right now.", "Aucune actualité disponible.")) { attempt += 1 }
                }
            }
        }
        .task(id: "\(channel.id)|\(language.rawValue)|\(attempt)") {
            await feed.follow("\(channel.id)|\(language.rawValue)", every: 180) {
                let page: TVNewsPage = try await TVAPI.get(channel.path(language))
                return page.usable(channel)
            }
        }
    }
}

private struct TVStoryRow: View {
    let story: TVStory
    @Environment(\.tvLanguage) private var language

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(story.title).font(.system(size: 28, weight: .semibold)).lineLimit(2).multilineTextAlignment(.leading)
            Text(verbatim: "\(story.source) · \(TVFormat.clock(story.publishedAt, language: language))").font(.system(size: 21)).opacity(0.8).lineLimit(1)
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Apple TV has no browser, so the original story opens on a phone.
struct TVStoryDetail: View {
    let story: TVStory
    let close: () -> Void
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        ZStack {
            palette.ground.ignoresSafeArea()
            HStack(alignment: .center, spacing: 80) {
                VStack(alignment: .leading, spacing: 28) {
                    Text(verbatim: "\(story.source) · \(TVFormat.clock(story.publishedAt, language: language))").font(.system(size: 28)).foregroundStyle(palette.muted)
                    Text(story.title).font(.system(size: 52, weight: .bold)).lineLimit(7).minimumScaleFactor(0.7)
                    Button(action: close) {
                        Text(language.text("رجوع", "Back", "Retour")).font(.system(size: 30, weight: .semibold)).padding(.horizontal, 40).padding(.vertical, 18)
                    }
                    .buttonStyle(TVButtonStyle())
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(spacing: 20) {
                    if let code = Self.qrCode(story.url.absoluteString) {
                        Image(decorative: code, scale: 1).interpolation(.none).resizable().scaledToFit().frame(width: 320, height: 320)
                            .padding(24).background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                    }
                    Text(language.text("امسح الرمز لقراءة الخبر من مصدره", "Scan to read the story at its source", "Scannez pour lire l’article à la source"))
                        .font(.system(size: 26)).foregroundStyle(palette.muted).multilineTextAlignment(.center).frame(width: 400)
                }
            }
            .padding(100)
        }
        .foregroundStyle(palette.text)
        .onExitCommand(perform: close)
    }

    private static func qrCode(_ text: String) -> CGImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        return CIContext().createCGImage(output, from: output.extent)
    }
}

struct TVSessionsPanel: View {
    var large = false
    @Environment(\.tvPalette) private var palette
    @Environment(\.tvLanguage) private var language

    var body: some View {
        TVPanel {
            TimelineView(.periodic(from: .now, by: 30)) { context in
                VStack(alignment: .leading, spacing: 8) {
                    if !large { Text(language.text("أوقات الأسواق", "Market hours", "Horaires des marchés")).font(.system(size: 30, weight: .bold)).accessibilityAddTraits(.isHeader) }
                    Text(language.text("حسب جدول التداول وبتوقيت الكويت. الحالة تقديرية.", "By timetable, in Kuwait time. Status is estimated.", "Selon les horaires, à l’heure du Koweït. État estimé."))
                        .font(.system(size: large ? 28 : 21)).foregroundStyle(palette.muted)
                    ForEach(TVSession.all) { session in row(session, now: context.date) }
                }
            }
        }
    }

    private func row(_ session: TVSession, now: Date) -> some View {
        let state = session.state(at: now)
        let verb = state.open ? language.text("يغلق", "Closes", "Ferme") : language.text("يفتح", "Opens", "Ouvre")
        return HStack(spacing: 18) {
            Text(verbatim: session.flag).accessibilityHidden(true)
            Text(session.title(language)).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .leading)
            Text(state.open ? language.text("مفتوح", "Open", "Ouvert") : language.text("مغلق", "Closed", "Fermé"))
                .foregroundStyle(state.open ? palette.rise : palette.muted).frame(width: large ? 180 : 110, alignment: .leading)
            Text(verbatim: "\(verb) \(TVFormat.clock(state.change, language: language, weekday: true, now: now))")
                .monospacedDigit().foregroundStyle(palette.muted).lineLimit(1).minimumScaleFactor(0.7).frame(width: large ? 460 : 270, alignment: .trailing)
        }
        .font(.system(size: large ? 38 : 26))
        .frame(maxHeight: .infinity)
        .accessibilityElement(children: .combine)
    }
}
