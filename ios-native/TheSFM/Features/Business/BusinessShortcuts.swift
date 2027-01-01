import AppIntents

struct NewInvoiceIntent: AppIntent {
    static let title: LocalizedStringResource = "فاتورة جديدة"
    static let description: IntentDescription? = IntentDescription("يفتح التطبيق على فاتورة جديدة.")
    static let openAppWhenRun = true

    @MainActor func perform() async throws -> some IntentResult {
        SFMEntry.shared.pending = .page("invoice-new", [:])
        return .result()
    }
}

struct OwedIntent: AppIntent {
    static let title: LocalizedStringResource = "كم لي عند العملاء؟"
    static let description: IntentDescription? = IntentDescription("يقرأ لك آخر رقم عرضه التطبيق اليوم.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let figure = SFMWidgetFigure.load(), figure.isFromToday else {
            return .result(dialog: "افتح التطبيق مرة اليوم عشان أحسب لك الرقم.")
        }
        return .result(dialog: "\(figure.title): \(figure.value)")
    }
}

struct BusinessShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: NewInvoiceIntent(), phrases: ["فاتورة جديدة في \(.applicationName)", "سوي فاتورة في \(.applicationName)"], shortTitle: "فاتورة جديدة", systemImageName: "doc.badge.plus")
        AppShortcut(intent: OwedIntent(), phrases: ["كم لي عند العملاء في \(.applicationName)"], shortTitle: "كم لي عند العملاء؟", systemImageName: "tray.and.arrow.down")
    }
}
