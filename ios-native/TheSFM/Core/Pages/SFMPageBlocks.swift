import Charts
import SafariServices
import SwiftUI

struct SFMPageBlockView: View {
    let block: SFMPageBlock
    let isBusy: Bool
    let perform: (SFMPageAction) -> Void
    let filter: ([String: String]) -> Void
    let send: (SFMPageForm, [String: String]) -> Void
    var page = ""
    @Environment(\.openURL) private var openURL

    var body: some View {
        switch block {
        case .hero(let item): hero(item)
        case .chips(let item): chips(item)
        case .buttons(let item): buttons(item)
        case .tiles(let item): tiles(item)
        case .balance(let item): SFMPageBalanceView(balance: item)
        case .toggle(let item): toggle(item)
        case .text(let item): text(item)
        case .split(let item): SFMPageSplitView(split: item)
        case .compare(let item): SFMPageCompareView(compare: item)
        case .headline(let item): headline(item)
        case .asset(let item): asset(item)
        case .chart(let item): SFMPageChartView(chart: item)
        case .figures(let item): figures(item)
        case .rows(let item): rows(item)
        case .bars(let item): bars(item)
        case .signals(let item): signals(item)
        case .form(let item): SFMPageFormView(form: item, isBusy: isBusy, filter: filter, send: send)
        case .columns(let item): SFMPageColumnsView(columns: item)
        case .quick(let item): SFMPageQuickView(quick: item, isHere: item.page == page, isBusy: isBusy, filter: filter)
        case .stepper(let item): SFMPageStepperView(stepper: item, filter: filter)
        case .table(let item): SFMPageTableView(table: item)
        case .reminders(let item): SFMPageRemindersView(reminders: item)
        case .document(let item): SFMPageDocumentButton(document: item)
        case .listen(let item): SFMPageListenView(listen: item)
        case .call(let item):
            if let address = SFMPage.dial(item.phone) {
                Button { openURL(address) } label: {
                    Label(item.label, systemImage: "phone.fill").font(.body.weight(.bold)).frame(maxWidth: .infinity, minHeight: 54)
                        .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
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
                if let share = item.share { ProgressView(value: min(1, max(0, share))).tint(Self.shades[0]).padding(.top, 4) }
                if let detail = item.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.heroText) }
                if let points = item.points, points.count > 2 {
                    SFMSparkline(values: points, colour: Self.shades[3], showsZero: true).frame(height: 72).padding(.vertical, 4)
                }
                if let stats = item.stats, !stats.isEmpty {
                    HStack(alignment: .top) {
                        ForEach(Array(stats.enumerated()), id: \.offset) { _, stat in
                            VStack(spacing: 2) {
                                Text(stat.value).font(.title3.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6)
                                Text(stat.label).font(.footnote).foregroundStyle(SFMPalette.heroText)
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    .padding(.top, 8)
                }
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

    @ViewBuilder private func chips(_ item: SFMPageChips) -> some View {
        let choice = Binding(get: { item.value }, set: { if $0 != item.value { filter([item.param: $0]) } })
        if let menu = item.menu {
            Menu {
                Picker(menu, selection: choice) { ForEach(item.options, id: \.value) { Text($0.label).tag($0.value) } }
            } label: {
                HStack(spacing: 6) {
                    Text(menu + sfmText(": ", ": ", " : ") + (item.options.first { $0.value == item.value }?.label ?? "")).font(.subheadline.weight(.semibold))
                    Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.semibold)).accessibilityHidden(true)
                }
                .foregroundStyle(SFMPalette.accent)
                .frame(minHeight: 44)
            }
        } else if item.grid == true {
            grid(item, choice)
        } else {
            SFMChips(options: item.options.map { ($0.value, $0.label) }, selection: choice)
        }
    }

    /// Ready lists, two by two, with the chosen one filled.
    private func grid(_ item: SFMPageChips, _ choice: Binding<String>) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(item.options, id: \.value) { option in
                let isOn = option.value == item.value
                Button { choice.wrappedValue = option.value } label: {
                    HStack(spacing: 10) {
                        if let icon = option.icon {
                            Image(systemName: SFMPageRow.symbolName(icon)).font(.body.weight(.semibold)).foregroundStyle(isOn ? SFMPalette.onAccent : SFMPalette.accent).accessibilityHidden(true)
                        }
                        Text(option.label).font(.subheadline.weight(.bold)).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(isOn ? SFMPalette.onAccent : SFMPalette.text)
                    .padding(.horizontal, 14)
                    .frame(maxWidth: .infinity, minHeight: 68)
                    .background(isOn ? SFMPalette.accent : SFMPalette.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(isBusy)
                .accessibilityAddTraits(isOn ? .isSelected : [])
            }
        }
    }

    private func toggle(_ item: SFMPageSwitch) -> some View {
        SFMPanel {
            // The website holds the setting, so the switch follows its answer.
            Toggle(isOn: Binding(get: { item.on }, set: { if $0 != item.on { perform(item.action) } })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.label).font(.body.weight(.semibold))
                    if let detail = item.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted) }
                }
            }
            .tint(SFMPalette.accent)
            .disabled(isBusy)
        }
    }

    private func tiles(_ item: SFMPageTiles) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = item.title { SFMHeading(text: title) }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                ForEach(Array(item.items.enumerated()), id: \.offset) { _, tile in
                    NavigationLink(value: tile.link.destination) { SFMTile(title: tile.label, icon: SFMPageRow.symbolName(tile.icon)) }.buttonStyle(.plain)
                }
            }
        }
    }

    private func buttons(_ item: SFMPageButtons) -> some View {
        let row = item.items.count == 2 ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 10))
        return row {
            ForEach(Array(item.items.enumerated()), id: \.offset) { _, button in
                if let link = button.link {
                    NavigationLink(value: link.destination) { face(button) }.buttonStyle(.plain)
                } else if let action = button.action {
                    Button { perform(action) } label: { face(button) }.buttonStyle(.plain).disabled(isBusy)
                } else if let address = SFMPage.outside(button.url) {
                    Button { openURL(address) } label: { face(button) }.buttonStyle(.plain)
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
        if item.warning == true {
            VStack(alignment: .leading, spacing: 4) {
                if let title = item.title { Text(title).font(.body.weight(.bold)) }
                Text(item.body).font(.subheadline)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .foregroundStyle(SFMPalette.warningText)
            .background(SFMPalette.warningGround, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .accessibilityElement(children: .combine)
        } else if let title = item.title {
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
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                main
                if let button = row.button, let address = button.address {
                    Button { openURL(address) } label: {
                        Text(button.label).font(.subheadline.weight(.bold)).foregroundStyle(SFMPalette.onAccent)
                            .padding(.horizontal, 14).frame(minHeight: 44)
                            .background(SFMPalette.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(button.label + " " + row.title)
                }
            }
            if let progress = row.progress {
                VStack(spacing: 6) {
                    ProgressView(value: min(1, max(0, progress.share))).tint(row.tone == .fall ? SFMPalette.fall : SFMPalette.accent).accessibilityHidden(true)
                    HStack {
                        Text(progress.start)
                        Spacer(minLength: 8)
                        Text(progress.end)
                    }
                    .font(.footnote.monospacedDigit()).foregroundStyle(SFMPalette.muted)
                }
                .padding(.bottom, 8)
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

    @ViewBuilder private var main: some View {
        if let link = row.link {
            NavigationLink(value: link.destination) { label(icon: row.button == nil ? "chevron.forward" : nil) }.buttonStyle(.plain)
        } else if let website = row.website {
            SFMWebLink(website) { label(icon: "arrow.up.forward") }
        } else {
            label(icon: nil)
        }
    }

    private var kindIcon: String? { row.icon.map(SFMPageRow.symbolName) }

    private func label(icon: String?) -> some View {
        HStack(spacing: 12) {
            if let logo = row.logo { SFMAssetLogo(symbol: row.symbol ?? row.title, name: row.symbol ?? row.title, path: logo, size: 44) }
            else if let kindIcon { SFMIconTile(icon: kindIcon) }
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title).font(.body.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
                if row.detail != nil || row.badge != nil {
                    HStack(spacing: 8) {
                        if let detail = row.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted).multilineTextAlignment(.leading) }
                        if let badge = row.badge { SFMBadge(text: badge.label, tone: badge.tone) }
                    }
                }
            }
            Spacer(minLength: 8)
            if let spark = row.spark, spark.count > 3 {
                SFMSparkline(values: spark, colour: row.tone?.color ?? SFMPalette.muted).frame(width: 56, height: 26)
            }
            if let mark = row.mark, let share = row.share {
                SFMMarkedBar(text: row.valueDetail, share: share, mark: mark)
            } else if row.value != nil || row.valueDetail != nil {
                VStack(alignment: .trailing, spacing: 2) {
                    if let value = row.value { Text(value).font(.body.weight(.semibold).monospacedDigit()).foregroundStyle(row.valueDetail == nil ? row.tone?.color ?? SFMPalette.text : SFMPalette.text).lineLimit(1).minimumScaleFactor(0.7) }
                    if let detail = row.valueDetail {
                        HStack(spacing: 6) {
                            Text(detail).font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(row.tone?.color ?? SFMPalette.muted)
                            if let share = row.share { ProgressView(value: min(1, max(0, share))).frame(width: 36).accessibilityHidden(true) }
                        }
                    }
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

/// A small line of recent figures, oldest on the left in every language.
struct SFMSparkline: View {
    let values: [Double]
    let colour: Color
    var showsZero = false

    var body: some View {
        GeometryReader { area in
            let low = min(values.min() ?? 0, showsZero ? 0 : .infinity), high = max(values.max() ?? 1, showsZero ? 0 : -.infinity)
            let room = CGSize(width: area.size.width - 4, height: area.size.height - 4)
            let height = { (value: Double) -> CGFloat in 2 + room.height * (high == low ? 0.5 : CGFloat((high - value) / (high - low))) }
            ZStack {
                if showsZero {
                    Path { path in
                        path.move(to: CGPoint(x: 0, y: height(0)))
                        path.addLine(to: CGPoint(x: area.size.width, y: height(0)))
                    }
                    .stroke(colour.opacity(0.35), style: StrokeStyle(lineWidth: 1, dash: [4, 5]))
                }
                Path { path in
                    for (index, value) in values.enumerated() {
                        let point = CGPoint(x: 2 + room.width * CGFloat(index) / CGFloat(max(1, values.count - 1)), y: height(value))
                        if index == 0 { path.move(to: point) } else { path.addLine(to: point) }
                    }
                }
                .stroke(colour, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
        }
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityHidden(true)
    }
}

/// How close a figure is to the line it has to reach.
private struct SFMMarkedBar: View {
    let text: String?
    let share: Double
    let mark: Double

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            if let text { Text(text).font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(SFMPalette.muted).lineLimit(1).minimumScaleFactor(0.7) }
            GeometryReader { area in
                ZStack(alignment: .leading) {
                    Capsule().fill(SFMPalette.raised).frame(height: 8)
                    Capsule().fill(.tint).frame(width: area.size.width * min(1, max(0, share)), height: 8)
                    Rectangle().fill(SFMPalette.text).frame(width: 2, height: 14).offset(x: area.size.width * min(1, max(0, mark)) - 1)
                }
                .frame(maxHeight: .infinity)
            }
            .frame(height: 14)
            .accessibilityHidden(true)
        }
        .frame(width: 124)
    }
}

/// Bars that leave the middle: support to one side, weakness to the other.
private struct SFMPageBalanceView: View {
    let balance: SFMPageBalance

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = balance.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(Array(balance.items.enumerated()), id: \.offset) { _, part in
                        let colour = part.share > 0 ? SFMPalette.rise : part.share < 0 ? SFMPalette.fall : SFMPalette.muted
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text(part.label).font(.subheadline.weight(.semibold))
                                Spacer(minLength: 8)
                                Text(part.value).font(.footnote.weight(.semibold)).foregroundStyle(colour)
                            }
                            GeometryReader { area in
                                let half = area.size.width / 2, length = half * min(1, abs(part.share))
                                ZStack(alignment: .leading) {
                                    Capsule().fill(SFMPalette.raised).frame(height: 8)
                                    Capsule().fill(colour).frame(width: length, height: 8).offset(x: part.share < 0 ? half - length : half)
                                    Rectangle().fill(SFMPalette.muted).frame(width: 2, height: 14).offset(x: half - 1)
                                }
                                .frame(maxHeight: .infinity)
                            }
                            .frame(height: 14)
                            .accessibilityHidden(true)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }
}

/// How one total divides, with a line of words for each part.
private struct SFMPageSplitView: View {
    let split: SFMPageSplit
    private static let colours = [SFMPalette.accent, Color.cyan, Color.orange, Color.green, Color.pink, Color.gray]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = split.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(alignment: .leading, spacing: 14) {
                    GeometryReader { area in
                        let room = area.size.width - CGFloat(split.items.count - 1) * 3 - CGFloat(split.items.count) * 6
                        HStack(spacing: 3) {
                            ForEach(Array(split.items.enumerated()), id: \.offset) { index, part in
                                Capsule().fill(Self.colours[index % Self.colours.count]).frame(width: 6 + max(0, room) * min(1, max(0, part.share)))
                            }
                        }
                    }
                    .frame(height: 14)
                    .accessibilityHidden(true)
                    ForEach(Array(split.items.enumerated()), id: \.offset) { index, part in
                        HStack(spacing: 10) {
                            Circle().fill(Self.colours[index % Self.colours.count]).frame(width: 11, height: 11)
                            Text(part.label).lineLimit(1).minimumScaleFactor(0.8)
                            Spacer(minLength: 8)
                            Text(part.amount).foregroundStyle(SFMPalette.muted).lineLimit(1).minimumScaleFactor(0.7)
                            Text(part.value).fontWeight(.bold).frame(minWidth: 56, alignment: .trailing)
                        }
                        .font(.subheadline.monospacedDigit())
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }
}

/// The reader's own line against another over the same days, both in percent.
private struct SFMPageCompareView: View {
    let compare: SFMPageCompare

    private func colour(_ index: Int) -> Color { index == 0 ? SFMPalette.accent : SFMPalette.muted }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = compare.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(compare.lines.enumerated()), id: \.offset) { index, line in
                        HStack(spacing: 8) {
                            Capsule().fill(colour(index)).frame(width: 18, height: 4)
                            Text(line.label)
                            Text(line.value).fontWeight(.bold).monospacedDigit().foregroundStyle(line.tone?.color ?? SFMPalette.text)
                        }
                        .font(.subheadline)
                        .accessibilityElement(children: .combine)
                    }
                    lines.frame(height: 160)
                    HStack {
                        Text(compare.start)
                        Spacer(minLength: 8)
                        Text(compare.end)
                    }
                    .font(.footnote).foregroundStyle(SFMPalette.muted)
                    // Oldest on the left in every language, like the lines above.
                    .environment(\.layoutDirection, .leftToRight)
                    if let note = compare.note { Text(note).font(.footnote).foregroundStyle(SFMPalette.muted) }
                }
            }
        }
    }

    private var lines: some View {
        GeometryReader { area in
            let all = compare.lines.flatMap(\.points) + [0]
            let low = all.min() ?? 0, high = all.max() ?? 1
            let height = { (value: Double) -> CGFloat in 2 + (area.size.height - 4) * (high == low ? 0.5 : CGFloat((high - value) / (high - low))) }
            ZStack {
                Path { path in
                    path.move(to: CGPoint(x: 0, y: height(0)))
                    path.addLine(to: CGPoint(x: area.size.width, y: height(0)))
                }
                .stroke(SFMPalette.line, style: StrokeStyle(lineWidth: 1, dash: [4, 5]))
                ForEach(Array(compare.lines.enumerated().reversed()), id: \.offset) { index, line in
                    Path { path in
                        for (step, value) in line.points.enumerated() {
                            let point = CGPoint(x: 2 + (area.size.width - 4) * CGFloat(step) / CGFloat(max(1, line.points.count - 1)), y: height(value))
                            if step == 0 { path.move(to: point) } else { path.addLine(to: point) }
                        }
                    }
                    .stroke(colour(index), style: StrokeStyle(lineWidth: index == 0 ? 2.5 : 2, lineCap: .round, lineJoin: .round))
                }
            }
        }
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityHidden(true)
    }
}

/// Buy, sell or wait, in a word.
struct SFMBadge: View {
    let text: String
    let tone: SFMPageTone?

    var body: some View {
        Text(text).font(.footnote.weight(.bold)).foregroundStyle(tone?.color ?? SFMPalette.muted).lineLimit(1)
            .padding(.horizontal, 10).padding(.vertical, 3)
            .background((tone?.color ?? SFMPalette.muted).opacity(0.13), in: Capsule())
    }
}

private struct SFMPageSignalView: View {
    let signal: SFMPageSignal
    let isBusy: Bool
    let perform: (SFMPageAction) -> Void

    private var tone: SFMPageTone { signal.side == "buy" ? .rise : .fall }
    /// How far the price has come from the stop towards the target.
    private var progress: Double { min(1, max(0, signal.side == "buy" ? signal.position : 1 - signal.position)) }

    var body: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    SFMAssetLogo(symbol: signal.symbol, name: signal.symbol, path: signal.logo, size: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(signal.name ?? signal.symbol).font(.headline).lineLimit(2)
                        Text(verbatim: signal.name == nil ? signal.confidence : signal.symbol).font(.footnote).foregroundStyle(SFMPalette.muted)
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 4) {
                        Text(signal.price).font(.title3.weight(.bold).monospacedDigit())
                        SFMBadge(text: signal.sideLabel, tone: tone)
                    }
                }
                .accessibilityElement(children: .combine)
                GeometryReader { area in
                    let reach = (area.size.width - 18) * progress
                    ZStack(alignment: .leading) {
                        Capsule().fill(SFMPalette.raised).frame(height: 10)
                        Capsule().fill(.tint).frame(width: reach + 9, height: 10)
                        Circle().fill(.tint).overlay(Circle().stroke(SFMPalette.surface, lineWidth: 3)).frame(width: 18, height: 18).offset(x: reach)
                    }
                    .frame(maxHeight: .infinity)
                }
                .frame(height: 18)
                .accessibilityHidden(true)
                HStack(alignment: .top, spacing: 12) {
                    level(sfmText("وقف الخسارة", "Stop", "Stop"), signal.stop, signal.stopChange, .fall, .leading)
                    level(sfmText("الهدف", "Target", "Objectif"), signal.target, signal.targetChange, .rise, .trailing)
                }
                ForEach(Array(signal.reasons.enumerated()), id: \.offset) { _, reason in
                    Text(reason).font(.footnote).foregroundStyle(SFMPalette.muted)
                }
                if signal.action != nil || signal.more != nil {
                    HStack(spacing: 10) {
                        if let action = signal.action {
                            Button { perform(action) } label: { face(action.label, SFMPalette.onAccent, SFMPalette.accent) }.buttonStyle(.plain).disabled(isBusy)
                        }
                        if let more = signal.more {
                            NavigationLink(value: more.link.destination) { face(more.label, SFMPalette.accent, SFMPalette.soft) }.buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }

    private func face(_ text: String, _ colour: Color, _ ground: Color) -> some View {
        Text(text).font(.subheadline.weight(.bold)).foregroundStyle(colour)
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(ground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .contentShape(Rectangle())
    }

    private func level(_ title: String, _ value: String, _ change: String, _ tone: SFMPageTone, _ side: HorizontalAlignment) -> some View {
        VStack(alignment: side, spacing: 2) {
            Text(title).font(.footnote).foregroundStyle(SFMPalette.muted)
            Text(value).font(.headline.monospacedDigit())
            Text(change).font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(tone.color)
        }
        .frame(maxWidth: .infinity, alignment: side == .leading ? .leading : .trailing)
        .accessibilityElement(children: .combine)
    }
}

extension SFMPageRow {
    /// The picture for an icon name sent by the website.
    static func symbolName(_ icon: String) -> String {
        switch icon {
        case "property": return "house"
        case "crypto": return "bitcoinsign.circle"
        case "metal": return "diamond"
        case "stock", "bars": return "chart.bar"
        case "target": return "scope"
        case "radar": return "dot.radiowaves.left.and.right"
        case "trend": return "chart.line.uptrend.xyaxis"
        case "up": return "arrow.up.right"
        case "bell": return "bell"
        case "calendar": return "calendar"
        case "scale": return "scalemass"
        case "eye": return "eye"
        case "food": return "cup.and.saucer"
        case "groceries": return "cart"
        case "transport": return "car"
        case "shopping", "sale": return "bag"
        case "utilities": return "bolt"
        case "housing": return "house"
        case "health": return "heart"
        case "education": return "graduationcap"
        case "entertainment": return "gamecontroller"
        case "subscriptions": return "repeat"
        case "debt": return "creditcard"
        case "income": return "arrow.down.circle"
        case "invoice": return "doc.text"
        case "people": return "person.2"
        case "task": return "checklist"
        case "check": return "checkmark.circle"
        case "caution": return "exclamationmark.triangle"
        case "spark": return "sparkles"
        case "news": return "newspaper"
        default: return "square.stack"
        }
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

    /// A level far from every price would flatten the line, so only its words show.
    private func mark(_ low: Double, _ high: Double) -> SFMPageMark? {
        chart.mark.flatMap { $0.value >= low * 0.6 && $0.value <= high * 1.6 ? $0 : nil }
    }

    private var selected: Point? {
        guard let picked else { return nil }
        return visible.min { abs($0.date.timeIntervalSince(picked)) < abs($1.date.timeIntervalSince(picked)) }
    }

    var body: some View {
        let shown = visible
        let low = shown.map(\.source.value).min() ?? 0
        let high = shown.map(\.source.value).max() ?? 1
        let level = mark(low, high)
        let floor = min(low, level?.value ?? low), top = max(high, level?.value ?? high)
        let margin = max((top - floor) * 0.08, abs(top) * 0.001, 0.0001)
        let isSteps = chart.ranges.isEmpty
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
                    if isSteps {
                        ForEach(shown) { point in
                            AreaMark(x: .value("date", point.date), yStart: .value("floor", floor - margin), yEnd: .value("price", point.source.value))
                                .foregroundStyle(SFMPalette.soft)
                                .interpolationMethod(.stepEnd)
                        }
                    }
                    ForEach(shown) { point in
                        LineMark(x: .value("date", point.date), y: .value("price", point.source.value))
                            .foregroundStyle(SFMPalette.accent)
                            .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                            .interpolationMethod(isSteps ? .stepEnd : .linear)
                    }
                    if let level {
                        RuleMark(y: .value("level", level.value)).foregroundStyle(SFMPalette.fall).lineStyle(StrokeStyle(lineWidth: 1.5, dash: [5, 5]))
                    }
                    if let selected {
                        RuleMark(x: .value("date", selected.date)).foregroundStyle(SFMPalette.line)
                        PointMark(x: .value("date", selected.date), y: .value("price", selected.source.value)).foregroundStyle(SFMPalette.accent)
                    }
                }
                .chartYScale(domain: (floor - margin)...(top + margin))
                .chartXAxis(.hidden)
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { _ in AxisGridLine().foregroundStyle(SFMPalette.divider); AxisValueLabel().foregroundStyle(SFMPalette.muted) } }
                .chartXSelection(value: $picked)
                .frame(height: 200)
                .environment(\.layoutDirection, .leftToRight)
                .accessibilityLabel(chart.title ?? sfmText("حركة السعر", "Price history", "Historique du cours"))
                if let mark = chart.mark {
                    Label { Text(mark.text) } icon: { Image(systemName: "line.horizontal.3").foregroundStyle(SFMPalette.fall).accessibilityHidden(true) }
                        .font(.footnote.weight(.semibold)).foregroundStyle(SFMPalette.muted)
                }
                if isSteps, let first = shown.first, let last = shown.last {
                    // The plot runs left to right in every language, so its ends do too.
                    HStack { Text(first.source.label); Spacer(minLength: 8); Text(last.source.label) }
                        .font(.footnote).foregroundStyle(SFMPalette.muted).environment(\.layoutDirection, .leftToRight)
                }
                if chart.ranges.count > 1 { SFMChips(options: chart.ranges.map { (String($0.days), $0.label) }, selection: $days) }
            }
        }
    }
}
