import AppIntents

/// Asks for the expense, then opens the app on the filled form. Saving stays the reader's tap.
struct AddExpenseIntent: AppIntent {
    static let title: LocalizedStringResource = "سجّل مصروف"
    static let description: IntentDescription? = IntentDescription("يفتح التطبيق على مصروف جديد جاهز للحفظ.")
    static let openAppWhenRun = true

    @Parameter(title: "المصروف", requestValueDialog: "شنو المصروف وكم؟")
    var text: String

    @MainActor func perform() async throws -> some IntentResult {
        SFMEntry.shared.pending = .page("expense-add", ["text": text])
        return .result()
    }
}

struct SpendTodayIntent: AppIntent {
    static let title: LocalizedStringResource = "كم أقدر أصرف اليوم؟"
    static let description: IntentDescription? = IntentDescription("يقرأ لك آخر رقم عرضه التطبيق اليوم.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let figure = SFMWidgetFigure.load(), figure.isFromToday else {
            return .result(dialog: "افتح التطبيق مرة اليوم عشان أحسب لك الرقم.")
        }
        return .result(dialog: "\(figure.title): \(figure.value)")
    }
}

struct FinanceShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddExpenseIntent(), phrases: ["سجل مصروف في \(.applicationName)", "أضف مصروف في \(.applicationName)"], shortTitle: "سجّل مصروف", systemImageName: "plus.circle")
        AppShortcut(intent: SpendTodayIntent(), phrases: ["كم أقدر أصرف اليوم في \(.applicationName)", "كم أصرف اليوم في \(.applicationName)"], shortTitle: "كم أصرف اليوم؟", systemImageName: "banknote")
    }
}
