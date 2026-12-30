import Charts
import SafariServices
import SwiftUI

struct SFMPageBlockView: View {
    let block: SFMPageBlock
    let isBusy: Bool
    let perform: (SFMPageAction) -> Void
    let filter: ([String: String]) -> Void
    let send: (SFMPageForm, [String: String]) -> Void

    var body: some View {
        switch block {
        case .hero(let item): hero(item)
        case .chips(let item): chips(item)
        case .buttons(let item): buttons(item)
        case .text(let item): text(item)
        case .headline(let item): headline(item)
        case .asset(let item): asset(item)
        case .chart(let item): SFMPageChartView(chart: item)
        case .figures(let item): figures(item)
        case .rows(let item): rows(item)
        case .bars(let item): bars(item)
        case .signals(let item): signals(item)
        case .form(let item): SFMPageFormView(form: item, isBusy: isBusy, filter: filter, send: send)
        case .unknown: EmptyView()
        }
    }

    private func hero(_ item: SFMPageHero) -> some View {
        SFMHero {
            VStack(alignment: .leading, spacing: 8) {
                Text(item.label).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                Text(item.value).font(.system(.largeTitle, weight: .bold)).lineLimit(1).minimumScaleFactor(0.5)
                if let change = item.change {
                    HStack(spacing: 8) {
                        SFMMoveLabel(text: change, tone: item.changeTone)
                        if let label = item.changeLabel { Text(label).font(.footnote).foregroundStyle(SFMPalette.heroText) }
                    }
                }
                if let detail = item.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.heroText) }
                if let segments = item.segments, segments.count > 1 { share(segments).padding(.top, 8) }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private static let shades = [Color(red: 0.65, green: 0.71, blue: 0.99), .white, Color(red: 0.99, green: 0.83, blue: 0.30), Color(red: 0.49, green: 0.83, blue: 0.99), Color(red: 0.99, green: 0.73, blue: 0.45)]

    private func share(_ segments: [SFMPageSegment]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            GeometryReader { area in
                let room = area.size.width - CGFloat(segments.count - 1) * 3 - CGFloat(segments.count) * 6
                HStack(spacing: 3) {
                    ForEach(Array(segments.enumerated()), id: \.offset) { index, segment in
                        Capsule().fill(Self.shades[index % Self.shades.count]).frame(width: 6 + max(0, room) * min(1, max(0, segment.share)))
                    }
                }
            }
            .frame(height: 10)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8, alignment: .leading)], alignment: .leading, spacing: 6) {
                ForEach(Array(segments.enumerated()), id: \.offset) { index, segment in
                    HStack(spacing: 5) {
                        Circle().fill(Self.shades[index % Self.shades.count]).frame(width: 9, height: 9)
                        Text(segment.label).lineLimit(1).minimumScaleFactor(0.7)
                        Text(segment.value).fontWeight(.bold)
                    }
                    .font(.footnote)
                }
            }
        }
    }

    private func chips(_ item: SFMPageChips) -> some View {
        SFMChips(options: item.options.map { ($0.value, $0.label) }, selection: Binding(get: { item.value }, set: { if $0 != item.value { filter([item.param: $0]) } }))
    }

    private func buttons(_ item: SFMPageButtons) -> some View {
        VStack(spacing: 10) {
            ForEach(Array(item.items.enumerated()), id: \.offset) { _, button in
                if let link = button.link {
                    NavigationLink(value: SFMDestination.page(link.page, link.params ?? [:])) { face(button) }.buttonStyle(.plain)
                } else if let action = button.action {
                    Button { perform(action) } label: { face(button) }.buttonStyle(.plain).disabled(isBusy)
                }
            }
        }
    }

    private func face(_ button: SFMPageButton) -> some View {
        let primary = button.primary == true
        return Text(button.label)
            .font(.body.weight(.bold))
            .foregroundStyle(primary ? SFMPalette.onAccent : button.action?.destructive == true ? SFMPalette.fall : SFMPalette.text)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(primary ? SFMPalette.accent : SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .contentShape(Rectangle())
    }

    @ViewBuilder private func text(_ item: SFMPageText) -> some View {
        if let title = item.title {
            SFMPanel {
                VStack(alignment: .leading, spacing: 8) {
                    SFMHeading(text: title)
                    Text(item.body).font(.body).foregroundStyle(item.muted == true ? SFMPalette.muted : SFMPalette.text).textSelection(.enabled)
                }
            }
        } else {
            Text(item.body).font(.subheadline).foregroundStyle(SFMPalette.muted).textSelection(.enabled)
        }
    }

    private func headline(_ item: SFMPageHeadline) -> some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 8) {
                Text(item.label).font(.subheadline).foregroundStyle(SFMPalette.muted)
                Text(item.value).font(.largeTitle.weight(.bold)).foregroundStyle(item.tone?.color ?? SFMPalette.text).lineLimit(2).minimumScaleFactor(0.6)
                if let share = item.share { ProgressView(value: min(1, max(0, share))) }
                if let detail = item.detail { Text(detail).font(.subheadline).foregroundStyle(SFMPalette.muted) }
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func asset(_ item: SFMPageAsset) -> some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    SFMAssetLogo(symbol: item.symbol, name: item.name, path: item.logo, size: 52)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.name).font(.headline)
                        Text(verbatim: item.symbol).font(.footnote).foregroundStyle(SFMPalette.muted)
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(item.price).font(.largeTitle.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6)
                    if let change = item.change { Text(change).font(.headline.monospacedDigit()).foregroundStyle(item.tone?.color ?? SFMPalette.muted) }
                }
                if let detail = item.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted) }
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func figures(_ item: SFMPageFigures) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = item.title { SFMHeading(text: title) }
            SFMPanel {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 12, alignment: .top), GridItem(.flexible(), spacing: 12, alignment: .top)], alignment: .leading, spacing: 16) {
                    ForEach(Array(item.items.enumerated()), id: \.offset) { _, figure in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(figure.label).font(.subheadline).foregroundStyle(SFMPalette.muted)
                            Text(figure.value).font(.headline).foregroundStyle(figure.tone?.color ?? SFMPalette.text).lineLimit(2).minimumScaleFactor(0.7)
                            if let detail = figure.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            if let note = item.note { Text(note).font(.footnote).foregroundStyle(SFMPalette.muted) }
        }
    }

    private func rows(_ item: SFMPageRows) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = item.title {
                HStack {
                    SFMHeading(text: title)
                    Spacer(minLength: 8)
                    if let total = item.total { Text(total).font(.subheadline.weight(.semibold)).foregroundStyle(SFMPalette.muted) }
                }
            }
            if item.items.isEmpty {
                if let empty = item.empty { Text(empty).font(.subheadline).foregroundStyle(SFMPalette.muted) }
            } else {
                SFMRowGroup(items: item.items.enumerated().map { SFMIndexed(id: $0.offset, value: $0.element) }) { row in
                    SFMPageRowView(row: row.value, isBusy: isBusy, perform: perform)
                }
            }
            if let note = item.note { Text(note).font(.footnote).foregroundStyle(SFMPalette.muted) }
        }
    }

    private func bars(_ item: SFMPageBars) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = item.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(item.items.enumerated()), id: \.offset) { _, bar in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(bar.label).font(.subheadline)
                                Spacer(minLength: 8)
                                Text(bar.value).font(.subheadline.weight(.semibold).monospacedDigit())
                            }
                            ProgressView(value: min(1, max(0, bar.share))).tint(bar.tone?.color)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private func signals(_ item: SFMPageSignals) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = item.title { SFMHeading(text: title) }
            if item.items.isEmpty, let empty = item.empty { Text(empty).font(.subheadline).foregroundStyle(SFMPalette.muted) }
            ForEach(Array(item.items.enumerated()), id: \.offset) { _, signal in
                SFMPageSignalView(signal: signal, isBusy: isBusy, perform: perform)
            }
        }
    }
}

/// Opens an outside page over the app, so closing it returns to the same place.
struct SFMWebLink<Label: View>: View {
    private let address: URL
    private let label: Label
    @State private var isOpen = false

    init(_ address: URL, @ViewBuilder label: () -> Label) {
        self.address = address
        self.label = label()
    }

    var body: some View {
        Button { isOpen = true } label: { label }
            .buttonStyle(.plain)
            .sheet(isPresented: $isOpen) { SFMBrowser(address: address).ignoresSafeArea() }
    }
}

private struct SFMBrowser: UIViewControllerRepresentable {
    let address: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let browser = SFSafariViewController(url: address)
        browser.preferredControlTintColor = UIColor(SFMPalette.accent)
        return browser
    }

    func updateUIViewController(_ browser: SFSafariViewController, context: Context) {}
}

/// An arrow and an amount, for the brand-coloured panels.
struct SFMMoveLabel: View {
    let text: String
    let tone: SFMPageTone?

    var body: some View {
        let colour = tone == .rise ? Color(red: 0.73, green: 0.90, blue: 0.99) : tone == .fall ? Color(red: 1, green: 0.84, blue: 0.67) : .white
        HStack(spacing: 5) {
            if let tone, tone != .muted { Image(systemName: tone == .rise ? "arrow.up" : "arrow.down").font(.caption.weight(.bold)) }
            Text(text).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundStyle(colour)
        .padding(.horizontal, 11).padding(.vertical, 5)
        .background(colour.opacity(0.18), in: Capsule())
    }
}

struct SFMIndexed<Value>: Identifiable {
    let id: Int
    let value: Value
}

private struct SFMPageRowView: View {
    let row: SFMPageRow
    let isBusy: Bool
    let perform: (SFMPageAction) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let link = row.link {
                NavigationLink(value: SFMDestination.page(link.page, link.params ?? [:])) { label(icon: "chevron.forward") }.buttonStyle(.plain)
            } else if let website = row.website {
                SFMWebLink(website) { label(icon: "arrow.up.forward") }
            } else {
                label(icon: nil)
            }
            if let actions = row.actions, !actions.isEmpty {
                HStack(spacing: 18) {
                    ForEach(Array(actions.enumerated()), id: \.offset) { _, action in
                        Button(action.label, role: action.destructive == true ? .destructive : nil) { perform(action) }
                            .font(.subheadline.weight(.semibold))
                            .frame(minHeight: 44)
                            .disabled(isBusy)
                    }
                }
            }
        }
    }

    private var kindIcon: String? {
        switch row.icon {
        case "property": return "house"
        case "crypto": return "bitcoinsign.circle"
        case "metal": return "diamond"
        case "stock": return "chart.bar"
        case .some: return "square.stack"
        case nil: return nil
        }
    }

    private func label(icon: String?) -> some View {
        HStack(spacing: 12) {
            if let logo = row.logo { SFMAssetLogo(symbol: row.symbol ?? row.title, name: row.symbol ?? row.title, path: logo, size: 44) }
            else if let kindIcon { SFMIconTile(icon: kindIcon) }
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title).font(.body.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
                if let detail = row.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted).multilineTextAlignment(.leading) }
            }
            Spacer(minLength: 8)
            if row.value != nil || row.valueDetail != nil {
                VStack(alignment: .trailing, spacing: 2) {
                    if let value = row.value { Text(value).font(.body.weight(.semibold).monospacedDigit()).foregroundStyle(row.valueDetail == nil ? row.tone?.color ?? SFMPalette.text : SFMPalette.text).lineLimit(1).minimumScaleFactor(0.7) }
                    if let detail = row.valueDetail { Text(detail).font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(row.tone?.color ?? SFMPalette.muted) }
                }
                .multilineTextAlignment(.trailing)
            }
            if let icon { Image(systemName: icon).font(.footnote.weight(.semibold)).foregroundStyle(SFMPalette.muted).accessibilityHidden(true) }
        }
        .frame(minHeight: 50)
        .padding(.vertical, 4)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

private struct SFMPageSignalView: View {
    let signal: SFMPageSignal
    let isBusy: Bool
    let perform: (SFMPageAction) -> Void

    private var tone: Color { signal.side == "buy" ? SFMPalette.rise : SFMPalette.fall }

    var body: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    Text(verbatim: signal.symbol).font(.title3.weight(.bold))
                    Text(signal.sideLabel).font(.footnote.weight(.semibold)).foregroundStyle(tone)
                        .padding(.horizontal, 10).padding(.vertical, 4).background(SFMPalette.raised, in: Capsule())
                    Spacer(minLength: 8)
                    Text(signal.confidence).font(.footnote).foregroundStyle(SFMPalette.muted)
                }
                Text(signal.price).font(.title2.weight(.bold))
                // A price axis runs low to high, left to right, in every language.
                GeometryReader { area in
                    ZStack(alignment: .leading) {
                        Capsule().fill(SFMPalette.raised).frame(height: 8)
                        Circle().fill(.tint).frame(width: 16, height: 16).offset(x: (area.size.width - 16) * min(1, max(0, signal.position)))
                    }
                    .frame(maxHeight: .infinity)
                }
                .frame(height: 18)
                .environment(\.layoutDirection, .leftToRight)
                .accessibilityHidden(true)
                HStack(alignment: .top, spacing: 12) {
                    level(sfmText("الهدف", "Target", "Objectif"), signal.target, signal.targetChange)
                    level(sfmText("وقف الخسارة", "Stop", "Stop"), signal.stop, signal.stopChange)
                }
                ForEach(Array(signal.reasons.enumerated()), id: \.offset) { _, reason in
                    Label(reason, systemImage: "checkmark").font(.footnote).foregroundStyle(SFMPalette.muted)
                }
                if let action = signal.action {
                    Button(action.label) { perform(action) }.font(.subheadline.weight(.semibold)).frame(minHeight: 44).disabled(isBusy)
                }
            }
        }
    }

    private func level(_ title: String, _ value: String, _ change: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.footnote).foregroundStyle(SFMPalette.muted)
            Text(value).font(.headline.monospacedDigit())
            Text(change).font(.footnote.monospacedDigit()).foregroundStyle(SFMPalette.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// A verified company logo from the website, or the first letters of its name.
struct SFMAssetLogo: View {
    let symbol: String
    let name: String
    var path: String?
    var size: CGFloat = 38

    private var address: URL? {
        let fallback = symbol.addingPercentEncoding(withAllowedCharacters: .alphanumerics).map { "/api/mobile/logo/\($0)" }
        return (path ?? fallback).flatMap { URL(string: $0, relativeTo: SupabaseConfig.apiBaseURL)?.absoluteURL }
    }

    /// A ticker reads better than one letter; a name keeps its first letter.
    private var letters: String {
        let code = name.trimmingCharacters(in: CharacterSet(charactersIn: "^ "))
        let isTicker = !code.isEmpty && code.allSatisfy { $0.isASCII && ($0.isUppercase || $0.isNumber) }
        return String(code.prefix(isTicker ? 3 : 1))
    }

    var body: some View {
        AsyncImage(url: address) { phase in
            if let image = phase.image {
                image.resizable().scaledToFit().padding(size * 0.12).background(Color.white)
            } else {
                Text(verbatim: letters)
                    .font(.system(size: size * (letters.count > 1 ? 0.3 : 0.42), weight: .bold))
                    .foregroundStyle(SFMPalette.muted)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(SFMPalette.raised)
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).stroke(SFMPalette.divider, lineWidth: 1))
        .accessibilityHidden(true)
    }
}

private struct SFMPageChartView: View {
    let chart: SFMPageChart
    @State private var days: String
    @State private var picked: Date?

    private struct Point: Identifiable {
        let id: Int
        let date: Date
        let source: SFMPagePoint
    }

    private let points: [Point]

    init(chart: SFMPageChart) {
        self.chart = chart
        let reader = DateFormatter()
        reader.locale = Locale(identifier: "en_US_POSIX")
        reader.timeZone = TimeZone(identifier: "UTC")
        reader.dateFormat = "yyyy-MM-dd"
        points = chart.points.enumerated().compactMap { index, point in
            reader.date(from: String(point.date.prefix(10))).map { Point(id: index, date: $0, source: point) }
        }
        _days = State(initialValue: (chart.ranges.first { $0.days >= 90 } ?? chart.ranges.last).map { String($0.days) } ?? "")
    }

    private var visible: [Point] {
        guard let last = points.last?.date, let window = Double(days) else { return points }
        return points.filter { $0.date >= last.addingTimeInterval(-window * 86_400) }
    }

    private var selected: Point? {
        guard let picked else { return nil }
        return visible.min { abs($0.date.timeIntervalSince(picked)) < abs($1.date.timeIntervalSince(picked)) }
    }

    var body: some View {
        let shown = visible
        let low = shown.map(\.source.value).min() ?? 0
        let high = shown.map(\.source.value).max() ?? 1
        let margin = max((high - low) * 0.08, abs(high) * 0.001)
        SFMPanel {
            VStack(alignment: .leading, spacing: 12) {
                if let title = chart.title { SFMHeading(text: title) }
                if let point = selected ?? shown.last {
                    HStack {
                        Text(point.source.text).font(.headline.monospacedDigit())
                        Spacer(minLength: 8)
                        Text(point.source.label).font(.footnote).foregroundStyle(SFMPalette.muted)
                    }
                }
                Chart {
                    ForEach(shown) { point in
                        LineMark(x: .value("date", point.date), y: .value("price", point.source.value))
                            .foregroundStyle(SFMPalette.accent)
                            .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    }
                    if let selected {
                        RuleMark(x: .value("date", selected.date)).foregroundStyle(SFMPalette.line)
                        PointMark(x: .value("date", selected.date), y: .value("price", selected.source.value)).foregroundStyle(SFMPalette.accent)
                    }
                }
                .chartYScale(domain: (low - margin)...(high + margin))
                .chartXAxis(.hidden)
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { _ in AxisGridLine().foregroundStyle(SFMPalette.divider); AxisValueLabel().foregroundStyle(SFMPalette.muted) } }
                .chartXSelection(value: $picked)
                .frame(height: 200)
                .environment(\.layoutDirection, .leftToRight)
                .accessibilityLabel(chart.title ?? sfmText("حركة السعر", "Price history", "Historique du cours"))
                if chart.ranges.count > 1 { SFMChips(options: chart.ranges.map { (String($0.days), $0.label) }, selection: $days) }
            }
        }
    }
}
