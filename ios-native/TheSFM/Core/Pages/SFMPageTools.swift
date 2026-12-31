import SwiftUI
import UserNotifications

/// Upright bars, oldest first. The last one is the reader's present.
struct SFMPageColumnsView: View {
    let columns: SFMPageColumns

    private static let second = SFMPalette.adaptive(light: 0xFDBA74, dark: 0xC2702A)

    private func colour(_ series: Int, isLast: Bool) -> Color {
        if (columns.series ?? []).count > 1 { return series == 0 ? SFMPalette.accent : Self.second }
        return isLast ? SFMPalette.accent : SFMPalette.bar
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = columns.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(alignment: .leading, spacing: 14) {
                    if let series = columns.series, series.count > 1 {
                        HStack(spacing: 16) {
                            ForEach(Array(series.enumerated()), id: \.offset) { index, name in
                                HStack(spacing: 6) {
                                    RoundedRectangle(cornerRadius: 4).fill(colour(index, isLast: false)).frame(width: 12, height: 12)
                                    Text(name)
                                }
                            }
                        }
                        .font(.footnote)
                        .accessibilityHidden(true)
                    }
                    HStack(alignment: .bottom, spacing: 8) {
                        ForEach(Array(columns.items.enumerated()), id: \.offset) { index, item in
                            column(item, isLast: index == columns.items.count - 1)
                        }
                    }
                }
            }
        }
    }

    private func column(_ item: SFMPageColumn, isLast: Bool) -> some View {
        VStack(spacing: 6) {
            if let value = item.value { Text(value).font(.caption.weight(isLast ? .bold : .regular).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6) }
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(Array(item.shares.enumerated()), id: \.offset) { index, share in
                    UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 2, bottomTrailingRadius: 2, topTrailingRadius: 6, style: .continuous)
                        .fill(colour(index, isLast: isLast))
                        .frame(maxWidth: 26)
                        .frame(height: max(3, 120 * min(1, max(0, share))))
                }
            }
            .frame(height: 120, alignment: .bottom)
            Text(item.label).font(.caption.weight(isLast ? .bold : .regular)).lineLimit(1).minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.label)
        .accessibilityValue(spoken(item))
    }

    private func spoken(_ item: SFMPageColumn) -> String {
        if let value = item.value { return value }
        return zip(columns.series ?? [], item.shares).map { "\($0) \(Int(($1 * 100).rounded()))%" }.joined(separator: ", ")
    }
}

/// One line to type or to say.
struct SFMPageQuickView: View {
    let quick: SFMPageQuick
    let isHere: Bool
    let isBusy: Bool
    let filter: ([String: String]) -> Void
    @AppStorage("sfm-language") private var language = "ar"
    @Environment(\.sfmOpen) private var open
    @StateObject private var listener = SFMListener()
    @State private var text: String
    @State private var isScanning = false
    @State private var scanProblem: String?
    @FocusState private var isTyping: Bool

    init(quick: SFMPageQuick, isHere: Bool, isBusy: Bool, filter: @escaping ([String: String]) -> Void) {
        self.quick = quick
        self.isHere = isHere
        self.isBusy = isBusy
        self.filter = filter
        _text = State(initialValue: quick.value ?? "")
    }

    private var words: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                TextField(quick.placeholder, text: $text)
                    .font(.body)
                    .submitLabel(.done)
                    .focused($isTyping)
                    .onSubmit(submit)
                    .accessibilityLabel(quick.placeholder)
                if !words.isEmpty, words != quick.value, !listener.isListening {
                    Button(quick.submit, action: submit).font(.subheadline.weight(.bold)).frame(minHeight: 44).disabled(isBusy)
                }
                if quick.scan != nil, SFMReceiptCamera.isAvailable, !listener.isListening {
                    Button { isTyping = false; scanProblem = nil; isScanning = true } label: {
                        Image(systemName: "camera").font(.body.weight(.semibold)).foregroundStyle(SFMPalette.accent)
                            .frame(width: 44, height: 44)
                            .background(SFMPalette.soft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(isBusy)
                    .accessibilityLabel(sfmText("صوّر الفاتورة", "Photograph a receipt", "Photographier un reçu"))
                }
                Button { isTyping = false; listener.toggle(language) } label: {
                    Image(systemName: listener.isListening ? "stop.fill" : "mic")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(listener.isListening ? SFMPalette.onAccent : SFMPalette.accent)
                        .frame(width: 44, height: 44)
                        .background(listener.isListening ? SFMPalette.accent : SFMPalette.soft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(isBusy)
                .accessibilityLabel(listener.isListening ? sfmText("وقف التسجيل", "Stop listening", "Arrêter l’écoute") : sfmText("قولها بصوتك", "Say it", "Dites-le"))
            }
            .padding(.leading, 16).padding(.trailing, 6)
            .frame(minHeight: 58)
            .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(listener.isListening ? SFMPalette.accent : SFMPalette.divider, lineWidth: 1))
            if let problem = listener.problem ?? scanProblem { Text(problem).font(.footnote).foregroundStyle(SFMPalette.fall) }
        }
        .fullScreenCover(isPresented: $isScanning) { SFMReceiptCamera(done: scanned).ignoresSafeArea() }
        .onChange(of: listener.words) { _, heard in if !heard.isEmpty { text = heard } }
        .onChange(of: listener.isListening) { _, on in if !on, !listener.words.isEmpty { submit() } }
        .onDisappear { listener.stop() }
    }

    private func submit() {
        isTyping = false
        guard !words.isEmpty, !isBusy else { return }
        send([quick.param: words])
    }

    private func send(_ values: [String: String]) {
        if isHere {
            filter(Dictionary((quick.clear ?? []).map { ($0, "") }, uniquingKeysWith: { first, _ in first }).merging(values) { _, new in new })
        } else {
            open(.page(quick.page, values))
            text = ""
        }
    }

    private func scanned(_ receipt: SFMReceipt?) {
        isScanning = false
        guard let receipt, let key = quick.scan else { return }
        guard !receipt.amounts.isEmpty else {
            scanProblem = sfmText("ما قرينا مبلغ في الصورة. قرّب الكاميرا وأعدها، أو اكتبه.", "No amount was read. Move closer and try again, or type it.", "Aucun montant lu. Rapprochez-vous ou saisissez-le.")
            return
        }
        if isHere { text = receipt.words }
        send([quick.param: receipt.words, key: receipt.amounts.joined(separator: ",")])
    }
}

/// A number the reader moves up and down, or types.
struct SFMPageStepperView: View {
    let stepper: SFMPageStepper
    let filter: ([String: String]) -> Void
    @AppStorage("sfm-language") private var language = "ar"
    @State private var value: Double
    @State private var isTyping = false
    @State private var typed = ""

    init(stepper: SFMPageStepper, filter: @escaping ([String: String]) -> Void) {
        self.stepper = stepper
        self.filter = filter
        _value = State(initialValue: stepper.value)
    }

    var body: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 12) {
                Text(stepper.label).font(.subheadline).foregroundStyle(SFMPalette.muted)
                HStack(spacing: 12) {
                    key("minus", sfmText("أقل", "Fewer", "Moins"), enabled: value > stepper.step) { value = max(stepper.step, value - stepper.step) }
                    Button { typed = ""; isTyping = true } label: {
                        VStack(spacing: 2) {
                            Text(value == stepper.value ? stepper.text : MoneyFormatter.number(value, language: language)).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6)
                            if let detail = stepper.detail { Text(detail).font(.subheadline).foregroundStyle(SFMPalette.muted).opacity(value == stepper.value ? 1 : 0.3) }
                        }
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint(sfmText("اضغط لكتابة رقم", "Tap to type a number", "Touchez pour saisir un nombre"))
                    key("plus", sfmText("أكثر", "More", "Plus"), enabled: true) { value += stepper.step }
                }
            }
        }
        // Several quick taps become one request.
        .task(id: value) {
            guard value != stepper.value else { return }
            try? await Task.sleep(for: .milliseconds(600))
            if !Task.isCancelled { filter([stepper.param: NSDecimalNumber(value: value).stringValue]) }
        }
        .alert(stepper.label, isPresented: $isTyping) {
            TextField(stepper.text, text: $typed).keyboardType(.numberPad)
            Button(sfmText("تم", "Done", "OK")) {
                if let number = MoneyFormatter.parse(MoneyFormatter.latinDigits(typed), language: language), number >= 1 { value = number.rounded(.down) }
            }
            Button(sfmText("إلغاء", "Cancel", "Annuler"), role: .cancel) {}
        }
    }

    private func key(_ icon: String, _ label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.title3.weight(.bold)).foregroundStyle(SFMPalette.accent)
                .frame(width: 52, height: 52)
                .background(SFMPalette.soft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(label)
    }
}

/// Options side by side, with the better figure of each line in colour.
struct SFMPageTableView: View {
    let table: SFMPageTable

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title = table.title { SFMHeading(text: title) }
            SFMPanel {
                VStack(spacing: 0) {
                    line("", table.columns, best: nil, isHeader: true)
                    ForEach(Array(table.rows.enumerated()), id: \.offset) { _, row in
                        SFMPalette.divider.frame(height: 1)
                        line(row.label, row.cells, best: row.best, isHeader: false)
                    }
                }
            }
            if let note = table.note { Text(note).font(.footnote).foregroundStyle(SFMPalette.muted) }
        }
    }

    private func line(_ label: String, _ cells: [String], best: Int?, isHeader: Bool) -> some View {
        HStack(alignment: .center, spacing: 10) {
            Text(label).font(.footnote).foregroundStyle(SFMPalette.muted).frame(maxWidth: .infinity, alignment: .leading)
            ForEach(Array(cells.enumerated()), id: \.offset) { index, cell in
                Text(cell)
                    .font(isHeader ? .footnote.weight(.bold) : .subheadline.weight(.bold).monospacedDigit())
                    .foregroundStyle(index == best ? SFMPalette.rise : SFMPalette.text)
                    .lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .accessibilityLabel(isHeader || !table.columns.indices.contains(index) ? cell : table.columns[index] + " " + cell)
            }
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
}

/// Notices this phone shows by itself. They hold only what the page listed, and sign-out removes them.
enum SFMReminders {
    private static func flag(_ id: String) -> String { "sfm-reminders-" + id }

    static func isOn(_ id: String) -> Bool { UserDefaults.standard.bool(forKey: flag(id)) }

    static func turnOn(_ block: SFMPageReminders) async -> Bool {
        guard (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true else { return false }
        UserDefaults.standard.set(true, forKey: flag(block.id))
        await schedule(block)
        return true
    }

    static func turnOff(_ id: String) async {
        UserDefaults.standard.set(false, forKey: flag(id))
        await cancel(id)
    }

    /// Replaces every waiting notice of this list, so a changed date never leaves an old one behind.
    static func schedule(_ block: SFMPageReminders) async {
        await cancel(block.id)
        let reader = ISO8601DateFormatter(), center = UNUserNotificationCenter.current()
        // iOS keeps 64 waiting notices for an app.
        for item in block.items.prefix(50) {
            guard let date = reader.date(from: item.at), date > .now else { continue }
            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default
            let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .hour, .minute], from: date)
            try? await center.add(UNNotificationRequest(identifier: flag(block.id) + "-" + item.id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)))
        }
    }

    private static func cancel(_ id: String) async {
        let center = UNUserNotificationCenter.current(), waiting = await center.pendingNotificationRequests().map(\.identifier)
        center.removePendingNotificationRequests(withIdentifiers: waiting.filter { $0.hasPrefix(flag(id) + "-") })
    }

    static func clear() {
        let store = UserDefaults.standard, center = UNUserNotificationCenter.current()
        for key in store.dictionaryRepresentation().keys where key.hasPrefix(flag("")) { store.removeObject(forKey: key) }
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
    }
}

struct SFMPageRemindersView: View {
    let reminders: SFMPageReminders
    @State private var isOn: Bool
    @State private var isRefused = false

    init(reminders: SFMPageReminders) {
        self.reminders = reminders
        _isOn = State(initialValue: SFMReminders.isOn(reminders.id))
    }

    var body: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 8) {
                Toggle(isOn: Binding(get: { isOn }, set: { change($0) })) {
                    HStack(spacing: 12) {
                        SFMIconTile(icon: "bell")
                        VStack(alignment: .leading, spacing: 2) {
                            Text(reminders.label).font(.body.weight(.semibold))
                            if let detail = reminders.detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted) }
                        }
                    }
                }
                .tint(SFMPalette.accent)
                if isRefused {
                    Text(sfmText("الإشعارات مقفلة لهذا التطبيق. افتحها من إعدادات الآيفون.", "Notifications are off for this app. Turn them on in iPhone Settings.", "Les notifications sont désactivées. Activez-les dans Réglages."))
                        .font(.footnote).foregroundStyle(SFMPalette.fall)
                }
            }
        }
        .task(id: reminders.items.map { $0.id + $0.at + $0.title + $0.body }) {
            if isOn { await SFMReminders.schedule(reminders) }
        }
    }

    private func change(_ on: Bool) {
        isOn = on
        isRefused = false
        Task {
            if !on { await SFMReminders.turnOff(reminders.id) }
            else if await !SFMReminders.turnOn(reminders) { isOn = false; isRefused = true }
        }
    }
}
