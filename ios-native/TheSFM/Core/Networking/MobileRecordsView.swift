import SwiftUI
import UIKit
import UniformTypeIdentifiers

private struct MobileResource: Decodable, Identifiable {
    let id: String
    let label: [String]
    let fields: [MobileField]
    let titleKey: String
    let readOnly: Bool?
}
private struct MobileField: Decodable, Identifiable {
    var id: String { key }
    let key: String
    let label: [String]
    let type: String
    let required: Bool?
    let options: [String]?
}
private struct MobileManifest: Decodable { let resources: [MobileResource] }
private struct MobileRecordPage: Decodable { let records: [[String: MobileValue]]; let nextCursor: String? }
private enum MobileValue: Codable {
    case text(String), number(Double), bool(Bool), null
    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { self = .null }
        else if let bool = try? value.decode(Bool.self) { self = .bool(bool) }
        else if let number = try? value.decode(Double.self) { self = .number(number) }
        else { self = .text(try value.decode(String.self)) }
    }
    func encode(to encoder: Encoder) throws {
        var value = encoder.singleValueContainer()
        switch self { case .text(let text): try value.encode(text); case .number(let number): try value.encode(number); case .bool(let bool): try value.encode(bool); case .null: try value.encodeNil() }
    }
    var text: String {
        switch self { case .text(let value): return value; case .number(let value): return value.formatted(.number.locale(Locale(identifier: "en_US"))); case .bool(let value): return value ? "true" : "false"; case .null: return "" }
    }
    var editableText: String { if case .number(let value) = self { return String(value) }; return text }
    var amount: Double? {
        switch self { case .number(let value): return value.isFinite && value >= 0 ? value : nil; case .text(let value): guard let number = Double(value), number.isFinite, number >= 0 else { return nil }; return number; default: return nil }
    }
    var string: String? { if case .text(let value) = self { return value }; return nil }
}

private struct MobileCurrencyReport: Identifiable {
    let id: String
    var receivedIncome = 0.0
    var expectedIncome = 0.0
    var expenses = 0.0
    var savings = 0.0
    var debtOutstanding = 0.0
    var completedSales = 0.0
    var pendingSales = 0.0
    var paidInvoices = 0.0
    var outstandingInvoices = 0.0
    var overdueInvoices = 0.0
    var operatingExpenses = 0.0
}

private struct MobileMonthlyReport {
    let product: String
    let period: String
    let currencies: [MobileCurrencyReport]
    let counts: [(String, Int)]
    let undatedRecords: Int
    let isPartial: Bool

    static func make(product: String, period: String, records: [String: [[String: MobileValue]]], isPartial: Bool) -> MobileMonthlyReport {
        var values: [String: MobileCurrencyReport] = [:]
        var undated = 0
        func currency(_ row: [String: MobileValue]) -> String? {
            guard let value = row["currency"]?.string?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(), value.count == 3, value.allSatisfy({ $0.isASCII && $0.isLetter }) else { return nil }
            return value
        }
        func inPeriod(_ row: [String: MobileValue], _ key: String) -> Bool { row[key]?.string?.hasPrefix("\(period)-") == true }
        func add(_ row: [String: MobileValue], _ mutate: (inout MobileCurrencyReport, Double) -> Void) {
            guard let code = currency(row), let amount = row["amount"]?.amount else { return }
            var total = values[code] ?? MobileCurrencyReport(id: code)
            mutate(&total, amount); values[code] = total
        }
        func addRemainingDebt(_ row: [String: MobileValue]) {
            guard let code = currency(row), let amount = row["remaining_amount"]?.amount else { return }
            var total = values[code] ?? MobileCurrencyReport(id: code)
            total.debtOutstanding += amount; values[code] = total
        }
        if product == "finance" {
            for row in records["income"] ?? [] {
                guard inPeriod(row, "received_date") else { if row["received_date"]?.string == nil { undated += 1 }; continue }
                add(row) { total, amount in if row["status"]?.string == "expected" { total.expectedIncome += amount } else { total.receivedIncome += amount } }
            }
            for row in records["expenses"] ?? [] {
                guard inPeriod(row, "date") else { if row["date"]?.string == nil { undated += 1 }; continue }
                add(row) { $0.expenses += $1 }
            }
            for row in records["savings"] ?? [] {
                guard inPeriod(row, "saved_at") else { if row["saved_at"]?.string == nil { undated += 1 }; continue }
                add(row) { $0.savings += $1 }
            }
            for row in records["debts"] ?? [] { addRemainingDebt(row) }
        } else {
            for row in records["sales"] ?? [] {
                guard inPeriod(row, "sale_date") else { if row["sale_date"]?.string == nil { undated += 1 }; continue }
                add(row) { total, amount in if row["status"]?.string == "completed" { total.completedSales += amount } else if row["status"]?.string == "pending" { total.pendingSales += amount } }
            }
            for row in records["invoices"] ?? [] {
                guard inPeriod(row, "invoice_date") else { if row["invoice_date"]?.string == nil { undated += 1 }; continue }
                add(row) { total, amount in
                    if row["status"]?.string == "paid" { total.paidInvoices += amount }
                    else if row["status"]?.string == "sent" || row["status"]?.string == "overdue" { total.outstandingInvoices += amount; if row["status"]?.string == "overdue" { total.overdueInvoices += amount } }
                }
            }
            for row in records["operating-expenses"] ?? [] {
                guard inPeriod(row, "expense_date") else { if row["expense_date"]?.string == nil { undated += 1 }; continue }
                add(row) { $0.operatingExpenses += $1 }
            }
        }
        let count: [(String, Int)]
        if product == "finance" {
            count = [
                ("income", records["income"]?.count ?? 0),
                ("expenses", records["expenses"]?.count ?? 0),
                ("savings", records["savings"]?.count ?? 0),
                ("debts", records["debts"]?.count ?? 0),
                ("goals", records["goals"]?.count ?? 0),
            ]
        } else {
            let activeEmployees = (records["employees"] ?? []).filter { $0["status"]?.string == "active" }.count
            let openInvoices = (records["invoices"] ?? []).filter { $0["status"]?.string == "sent" || $0["status"]?.string == "overdue" }.count
            count = [
                ("projects", records["projects"]?.count ?? 0),
                ("customers", records["customers"]?.count ?? 0),
                ("suppliers", records["suppliers"]?.count ?? 0),
                ("employees", activeEmployees),
                ("invoices", openInvoices),
            ]
        }
        return MobileMonthlyReport(product: product, period: period, currencies: values.values.sorted { $0.id < $1.id }, counts: count, undatedRecords: undated, isPartial: isPartial)
    }
}

private func mobileReportLabel(_ key: String, language: String) -> String {
    let values: (String, String, String)
    switch key {
    case "income": values = ("الدخل", "Income", "Revenus")
    case "expenses": values = ("المصروفات", "Expenses", "Dépenses")
    case "savings": values = ("المدخرات", "Savings", "Épargne")
    case "debts": values = ("الديون", "Debts", "Dettes")
    case "goals": values = ("الأهداف", "Goals", "Objectifs")
    case "projects": values = ("المشاريع", "Projects", "Projets")
    case "customers": values = ("العملاء", "Customers", "Clients")
    case "suppliers": values = ("الموردون", "Suppliers", "Fournisseurs")
    case "employees": values = ("الموظفون النشطون", "Active employees", "Employés actifs")
    default: values = ("الفواتير المفتوحة", "Open invoices", "Factures ouvertes")
    }
    return language == "ar" ? values.0 : language == "fr" ? values.2 : values.1
}

/// Finance and Business reports use only the protected record API and retain each recorded currency.
struct MobileReportsView: View {
    let product: String
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var period = String(Calendar.current.dateComponents([.year, .month], from: .now).year ?? 2026) + "-" + String(format: "%02d", Calendar.current.component(.month, from: .now))
    @State private var report: MobileMonthlyReport?
    @State private var isLoading = false
    @State private var failed = false
    @State private var exportURL: URL?
    private var index: Int { language == "ar" ? 0 : language == "fr" ? 2 : 1 }
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String { [ar, en, fr][index] }
    private var resourceIDs: [String] { product == "finance" ? ["income", "expenses", "savings", "debts", "goals"] : ["projects", "customers", "suppliers", "sales", "invoices", "employees", "operating-expenses"] }

    var body: some View {
        List { Group {
            Section {
                Text(tr("يعتمد هذا التقرير على سجلات حسابك المحمّلة فقط، ولا يجمع بين العملات.", "This report uses only loaded records from your account and never combines currencies.", "Ce rapport utilise uniquement les enregistrements chargés depuis votre compte et ne combine jamais les devises."))
                    .font(.footnote).foregroundStyle(.secondary)
                HStack {
                    Button(tr("الشهر السابق", "Previous month", "Mois précédent")) { changeMonth(-1) }
                    Spacer()
                    Text(period).font(.headline.monospacedDigit())
                    Spacer()
                    Button(tr("الشهر التالي", "Next month", "Mois suivant")) { changeMonth(1) }
                }
                Button(tr("تحديث من حسابي", "Refresh from my account", "Actualiser depuis mon compte"), systemImage: "arrow.clockwise") { Task { await load() } }
                    .disabled(isLoading || auth.isDeviceLocked)
            }
            if isLoading { Section { ProgressView(tr("جارٍ إعداد التقرير…", "Preparing report…", "Préparation du rapport…")) } }
            if failed { Section { Text(tr("تعذر تحميل التقرير. تحقّق من الاتصال ثم أعد المحاولة.", "Could not load the report. Check your connection and retry.", "Impossible de charger le rapport. Vérifiez la connexion puis réessayez.")).foregroundStyle(.red) } }
            if let report, auth.isAuthenticated, !auth.isDeviceLocked {
                Section(tr("بيانات الحساب المستخدمة", "Account data used", "Données du compte utilisées")) {
                    ForEach(Array(report.counts.enumerated()), id: \.offset) { _, value in LabeledContent(mobileReportLabel(value.0, language: language), value: value.1.formatted(.number.locale(MoneyFormatter.locale(language)))) }
                    if report.undatedRecords > 0 { LabeledContent(tr("سجلات بلا تاريخ تقرير", "Records without a reporting date", "Enregistrements sans date de rapport"), value: report.undatedRecords.formatted(.number.locale(MoneyFormatter.locale(language)))) }
                }
                if report.isPartial { Section { Text(tr("قد يكون التقرير جزئياً: حُمّل أول 800 سجل فقط لكل قسم. راجع السجل التفصيلي قبل استخدامه ككشف كامل.", "This report may be partial: only the first 800 records in each section were loaded. Review the detailed section before using it as a complete statement.", "Ce rapport peut être partiel : seuls les 800 premiers enregistrements de chaque section ont été chargés. Consultez le détail avant de l’utiliser comme relevé complet.")).foregroundStyle(.orange) } }
                if report.currencies.isEmpty { Section { Text(tr("لا توجد سجلات نقدية مؤرخة لهذا الشهر.", "No dated monetary records are available for this month.", "Aucun enregistrement monétaire daté n’est disponible pour ce mois.")) } }
                ForEach(report.currencies) { currency in Section(currency.id) {
                    if product == "finance" {
                        money(tr("الدخل المستلم", "Received income", "Revenus reçus"), currency.receivedIncome, currency.id); money(tr("الدخل المتوقع", "Expected income", "Revenus prévus"), currency.expectedIncome, currency.id); money(tr("المصروفات", "Expenses", "Dépenses"), currency.expenses, currency.id); money(tr("النقد بعد المصروفات", "Cash after expenses", "Trésorerie après dépenses"), currency.receivedIncome - currency.expenses, currency.id); money(tr("المدخرات المضافة", "Savings added", "Épargne ajoutée"), currency.savings, currency.id); money(tr("الدين المتبقي", "Debt remaining", "Dette restante"), currency.debtOutstanding, currency.id)
                    } else {
                        money(tr("المبيعات المكتملة", "Completed sales", "Ventes finalisées"), currency.completedSales, currency.id); money(tr("المبيعات المعلقة", "Pending sales", "Ventes en attente"), currency.pendingSales, currency.id); money(tr("مصروفات التشغيل", "Operating expenses", "Charges d’exploitation"), currency.operatingExpenses, currency.id); money(tr("صافي التشغيل", "Operating net", "Solde d’exploitation"), currency.completedSales - currency.operatingExpenses, currency.id); money(tr("الفواتير المدفوعة", "Paid invoices", "Factures payées"), currency.paidInvoices, currency.id); money(tr("الفواتير المستحقة", "Outstanding invoices", "Factures impayées"), currency.outstandingInvoices, currency.id); money(tr("الفواتير المتأخرة", "Overdue invoices", "Factures en retard"), currency.overdueInvoices, currency.id)
                    }
                } }
                Section {
                    Button(tr("إعداد PDF للمشاركة", "Prepare PDF to share", "Préparer le PDF à partager"), systemImage: "square.and.arrow.up") { export(report) }
                    if let exportURL { ShareLink(item: exportURL, preview: SharePreview("THE SFM \(product.capitalized) \(period)")) { Label(tr("مشاركة PDF", "Share PDF", "Partager le PDF"), systemImage: "square.and.arrow.up") } }
                }
            }
        }.listRowBackground(SFMPalette.surface) }
        .navigationTitle(product == "finance" ? tr("مركز التقارير", "Reports Center", "Centre des rapports") : tr("عمليات الأعمال", "Business operations", "Opérations d’affaires"))
        .task(id: period) { await load() }
        .onChange(of: auth.identityRevision) { _, _ in clearReport() }
        .onChange(of: auth.isDeviceLocked) { _, locked in if locked { clearReport() } }
        .onChange(of: language) { _, _ in removeExport() }
        .onDisappear { removeExport() }
    }

    private func removeExport() {
        if let exportURL { try? FileManager.default.removeItem(at: exportURL) }
        exportURL = nil
    }

    private func clearReport() {
        removeExport()
        report = nil
    }

    @ViewBuilder private func money(_ title: String, _ value: Double, _ currency: String) -> some View { LabeledContent(title, value: MoneyFormatter.format(Decimal(value), currencyCode: currency, language: language)) }
    private func changeMonth(_ offset: Int) {
        let values = period.split(separator: "-").compactMap { Int($0) }
        guard values.count == 2, let date = Calendar(identifier: .gregorian).date(from: DateComponents(year: values[0], month: values[1])), let next = Calendar(identifier: .gregorian).date(byAdding: .month, value: offset, to: date) else { return }
        period = String(Calendar(identifier: .gregorian).component(.year, from: next)) + "-" + String(format: "%02d", Calendar(identifier: .gregorian).component(.month, from: next))
        clearReport()
    }
    @MainActor private func load() async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
        let revision = auth.identityRevision; let requestedPeriod = period; isLoading = true; failed = false; defer { isLoading = false }
        do {
            var loaded: [String: [[String: MobileValue]]] = [:]; var partial = false
            for resource in resourceIDs {
                var rows: [[String: MobileValue]] = []; var cursor: String?; var pages = 0
                repeat {
                    var components = URLComponents(); components.path = "/api/mobile/\(product)/records/\(resource)"; components.queryItems = [URLQueryItem(name: "limit", value: "100")]
                    if let cursor { components.queryItems?.append(URLQueryItem(name: "cursor", value: cursor)) }
                    let page: MobileRecordPage = try await APIClient.authorized(accessToken: token).get(components.string!)
                    rows.append(contentsOf: page.records); cursor = page.nextCursor; pages += 1
                } while cursor != nil && pages < 8
                partial = partial || cursor != nil; loaded[resource] = rows
            }
            guard token.isCurrent, period == requestedPeriod, revision == auth.identityRevision, auth.isAuthenticated, !auth.isDeviceLocked else { return }
            report = MobileMonthlyReport.make(product: product, period: period, records: loaded, isPartial: partial); removeExport()
        } catch { failed = true }
    }
    @MainActor private func export(_ report: MobileMonthlyReport) {
        guard auth.isAuthenticated, !auth.isDeviceLocked else { return }
        removeExport()
        do { exportURL = try MobileReportPDF.create(report: report, language: language) } catch { failed = true }
    }
}

private enum MobileReportPDF {
    static func create(report: MobileMonthlyReport, language: String) throws -> URL {
        func tr(_ ar: String, _ en: String, _ fr: String) -> String { language == "ar" ? ar : language == "fr" ? fr : en }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("the-sfm-\(report.product)-\(report.period)-\(UUID().uuidString).pdf")
        try? FileManager.default.removeItem(at: file)
        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 612, height: 792))
        try renderer.writePDF(to: file) { context in
            context.beginPage(); var y: CGFloat = 42
            let title = "THE SFM \(report.product.capitalized) — \(report.period)"
            draw(title, at: &y, font: .boldSystemFont(ofSize: 18))
            draw(language == "ar" ? "ملخص من سجلات الحساب المحمّلة فقط. العملات منفصلة." : language == "fr" ? "Synthèse tirée uniquement des enregistrements chargés. Les devises restent séparées." : "Summary derived only from loaded account records. Currencies remain separate.", at: &y, font: .systemFont(ofSize: 10))
            if report.isPartial { draw(language == "ar" ? "تنبيه: قد يكون التقرير جزئياً؛ تم تحميل أول 800 سجل فقط لكل قسم." : language == "fr" ? "Attention : le rapport peut être partiel ; seuls les 800 premiers enregistrements par section ont été chargés." : "Notice: this report may be partial; only the first 800 records in each section were loaded.", at: &y, font: .systemFont(ofSize: 10)) }
            for value in report.counts { draw("\(mobileReportLabel(value.0, language: language)): \(value.1)", at: &y, font: .systemFont(ofSize: 11)) }
            if report.undatedRecords > 0 { draw(tr("سجلات بلا تاريخ", "Undated records", "Enregistrements sans date") + " · \(report.undatedRecords)", at: &y, font: .systemFont(ofSize: 11)) }
            for currency in report.currencies {
                if y > 690 { context.beginPage(); y = 42 }
                draw(currency.id, at: &y, font: .boldSystemFont(ofSize: 14))
                let lines: [(String, Double)] = report.product == "finance" ? [
                    (tr("الدخل المستلم", "Received income", "Revenus reçus"), currency.receivedIncome),
                    (tr("الدخل المتوقع", "Expected income", "Revenus prévus"), currency.expectedIncome),
                    (tr("المصروفات", "Expenses", "Dépenses"), currency.expenses),
                    (tr("النقد بعد المصروفات", "Cash after expenses", "Trésorerie après dépenses"), currency.receivedIncome - currency.expenses),
                    (tr("المدخرات المضافة", "Savings added", "Épargne ajoutée"), currency.savings),
                    (tr("الدين المتبقي", "Debt remaining", "Dette restante"), currency.debtOutstanding)
                ] : [
                    (tr("المبيعات المكتملة", "Completed sales", "Ventes finalisées"), currency.completedSales),
                    (tr("المبيعات المعلقة", "Pending sales", "Ventes en attente"), currency.pendingSales),
                    (tr("مصروفات التشغيل", "Operating expenses", "Charges d’exploitation"), currency.operatingExpenses),
                    (tr("صافي التشغيل", "Operating net", "Solde d’exploitation"), currency.completedSales - currency.operatingExpenses),
                    (tr("الفواتير المدفوعة", "Paid invoices", "Factures payées"), currency.paidInvoices),
                    (tr("الفواتير المستحقة", "Outstanding invoices", "Factures impayées"), currency.outstandingInvoices),
                    (tr("الفواتير المتأخرة", "Overdue invoices", "Factures en retard"), currency.overdueInvoices)
                ]
                for (label, amount) in lines {
                    if y > 740 { context.beginPage(); y = 42 }
                    let value = MoneyFormatter.format(Decimal(amount), currencyCode: currency.id, language: language)
                    draw(label + " · " + value, at: &y, font: .systemFont(ofSize: 10))
                }
            }
        }
        return file
    }
    private static func draw(_ value: String, at y: inout CGFloat, font: UIFont) {
        let rect = CGRect(x: 42, y: y, width: 528, height: 38)
        value.draw(in: rect, withAttributes: [.font: font, .foregroundColor: UIColor.label]); y += 19
    }
}

/// Opens one record type from the manifest shared with the other phone clients.
/// What this run of the app has already loaded, so a list opens at once and then
/// refreshes. Nothing is written to the device, and a new sign-in starts empty.
@MainActor private enum MobileMemory {
    static var resources: [String: MobileResource] = [:]
    static var rows: [String: [[String: MobileValue]]] = [:]
    static var owner: UUID?

    static func use(_ identity: UUID) {
        if owner != identity { owner = identity; rows = [:] }
    }
}

struct MobileResourceView: View {
    let product: String
    let resourceID: String
    var startsAdding = false
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var resource: MobileResource?
    @State private var failed = false

    var body: some View {
        Group {
            if let resource {
                MobileRecordList(product: product, resource: resource, language: language, startsAdding: startsAdding)
            } else if failed {
                ScrollView {
                    SFMNotice(
                        title: sfmText("تعذر تحميل القسم", "Could not load this section", "Impossible de charger cette rubrique"),
                        message: sfmText("تحقق من الاتصال والصلاحيات ثم أعد المحاولة.", "Check your connection and permissions, then retry.", "Vérifiez votre connexion et vos droits, puis réessayez."),
                        retry: { Task { await load() } }
                    )
                    .padding(20)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .sfmListGround()
        .task(id: auth.isDeviceLocked) { await load() }
    }

    @MainActor private func load() async {
        guard resource == nil, !auth.isDeviceLocked else { return }
        failed = false
        if let known = MobileMemory.resources["\(product)/\(resourceID)"] { resource = known; return }
        let revision = auth.identityRevision
        guard let token = await auth.validAccessToken() else {
            if !Task.isCancelled { failed = true }
            return
        }
        do {
            let manifest: MobileManifest = try await APIClient.authorized(accessToken: token).get("/api/mobile/\(product)/manifest")
            guard token.isCurrent, revision == auth.identityRevision, auth.isAuthenticated, !auth.isDeviceLocked else { return }
            for item in manifest.resources { MobileMemory.resources["\(product)/\(item.id)"] = item }
            resource = manifest.resources.first { $0.id == resourceID }
            failed = resource == nil
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

private struct MobileRecordList: View {
    let product: String
    let resource: MobileResource
    let language: String
    var startsAdding = false
    @EnvironmentObject private var auth: AuthSessionStore
    @State private var openedEditor = false
    @State private var rows: [[String: MobileValue]] = []
    @State private var cursor: String?
    @State private var failed = false
    @State private var busy = false
    @State private var editor: RecordEditorSelection?
    @State private var deleting: [String: MobileValue]?
    @State private var opened: OpenedRecord?
    @State private var attachmentRecordId: String?
    @State private var attachmentImporting = false
    @State private var businessDocumentUploading = false
    @Environment(\.openURL) private var openURL
    private var index: Int { language == "ar" ? 0 : language == "fr" ? 2 : 1 }
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String { [ar, en, fr][index] }
    /// The amount a list is about, and the date it is sorted by.
    private var amountKey: String? { resource.id == "debts" ? "remaining_amount" : resource.fields.first { $0.type == "number" }?.key }
    private var dateKey: String? {
        ["income", "expenses", "savings", "sales", "operating-expenses"].contains(resource.id) ? resource.fields.first { $0.type == "date" }?.key : nil
    }
    private var mainCurrency: String? { rows.compactMap { $0["currency"]?.string }.first }

    private func money(_ value: Double, _ row: [String: MobileValue]) -> String {
        amountText(value, row["currency"]?.string ?? MobileNotes(row["notes"]?.string ?? "").currency)
    }

    /// A record without a saved currency shows its number alone. The app never guesses one.
    private func amountText(_ value: Double, _ currency: String?) -> String {
        guard let currency, currency.count == 3 else { return MoneyFormatter.number(value, language: language, digits: 0...3) }
        return MoneyFormatter.format(Decimal(value), currencyCode: currency, language: language)
    }

    private struct Month: Identifiable { let id: String; let rows: [[String: MobileValue]] }
    private var months: [Month] {
        guard let dateKey else { return [Month(id: "", rows: rows)] }
        let groups = Dictionary(grouping: rows) { MobileDay.month($0[dateKey]?.string ?? "") }
        return groups.keys.sorted(by: >).map { key in Month(id: key, rows: groups[key]!.sorted { ($0[dateKey]?.string ?? "") > ($1[dateKey]?.string ?? "") }) }
    }

    /// A total is shown only when every record that belongs in it has been loaded.
    private func total(_ list: [[String: MobileValue]]) -> Double? {
        guard cursor == nil, let amountKey else { return nil }
        let same = list.filter { ($0["currency"]?.string ?? mainCurrency) == mainCurrency }
        guard !same.isEmpty, same.count == list.count else { return nil }
        return same.reduce(0) { $0 + ($1[amountKey]?.amount ?? 0) }
    }

    @ViewBuilder private var summary: some View {
        if dateKey != nil, let sum = total(rows.filter { MobileDay.month($0[dateKey!]?.string ?? "") == MobileDay.thisMonth }) {
            hero(tr("المسجل في ", "Recorded in ", "Enregistré en ") + MobileDay.monthName(MobileDay.thisMonth, language), sum)
        } else if resource.id == "debts", let sum = total(rows) {
            hero(tr("المتبقي عليك", "Left to pay", "Reste à payer"), sum, sum == 0 ? tr("كل ديونك مسددة.", "All your debts are paid.", "Toutes vos dettes sont payées.") : nil)
        }
    }

    private func hero(_ label: String, _ sum: Double, _ detail: String? = nil) -> some View {
        SFMHero {
            VStack(alignment: .leading, spacing: 6) {
                Text(label).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                Text(amountText(sum, mainCurrency)).font(.largeTitle.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5)
                if let detail { Text(detail).font(.subheadline).foregroundStyle(SFMPalette.heroText) }
            }
        }
        .accessibilityElement(children: .combine)
    }

    var body: some View {
        SFMScreen(title: resource.label[index]) {
            if auth.isDeviceLocked { Text(tr("الحساب مقفل", "Account locked", "Compte verrouillé")) }
            else {
                if failed {
                    SFMNotice(title: tr("تعذر التحميل", "Could not load", "Chargement impossible"), message: tr("تحقق من الاتصال ثم أعد المحاولة.", "Check your connection and retry.", "Vérifiez votre connexion et réessayez."), retry: { Task { await load() } })
                }
                if busy && rows.isEmpty { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
                if rows.isEmpty && !busy && !failed { empty }
                if !rows.isEmpty {
                    summary
                    ForEach(months) { month in
                        VStack(alignment: .leading, spacing: 10) {
                            if !month.id.isEmpty {
                                HStack {
                                    SFMHeading(text: MobileDay.monthName(month.id, language))
                                    Spacer(minLength: 8)
                                    if let sum = total(month.rows) { Text(amountText(sum, mainCurrency)).font(.subheadline.weight(.semibold)).foregroundStyle(SFMPalette.muted) }
                                }
                            }
                            SFMRowGroup(items: month.rows.enumerated().map { SFMIndexed(id: $0.offset, value: $0.element) }) { item in
                                Button { opened = item.value["id"]?.string.map(OpenedRecord.init) } label: { line(item.value) }.buttonStyle(.plain)
                            }
                        }
                    }
                    if let cursor { Button(tr("تحميل المزيد", "Load more", "Charger la suite")) { Task { await load(cursor) } }.font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 50).disabled(busy) }
                }
            }
        }
        .navigationDestination(item: $opened) { record in detail(record.id) }
        .toolbar {
            if !auth.isDeviceLocked && product == "business" && resource.id == "documents" {
                Button(tr("رفع مستند", "Upload document", "Téléverser un document"), systemImage: "arrow.up.doc") { businessDocumentUploading = true }
            }
            if !auth.isDeviceLocked && resource.readOnly != true { Button(tr("إضافة", "Add", "Ajouter"), systemImage: "plus") { editor = RecordEditorSelection(row: [:]) } }
        }
        .task(id: auth.isDeviceLocked) {
            if startsAdding, !openedEditor, !auth.isDeviceLocked, resource.readOnly != true {
                openedEditor = true
                editor = RecordEditorSelection(row: [:])
            }
            await load()
        }
        .refreshable { await load() }
        .onChange(of: auth.isDeviceLocked) { _, locked in if locked { clearPrivateState() } }
        .onChange(of: auth.identityRevision) { _, _ in clearPrivateState() }
        .sheet(item: editorBinding(onDetail: false)) { editorSheet($0) }
        .sheet(isPresented: $businessDocumentUploading) {
            MobileBusinessDocumentUpload(language: language) { await load() }
                .environmentObject(auth)
        }
    }

    private var empty: some View {
        SFMPanel {
            VStack(spacing: 12) {
                SFMIconTile(icon: MobileCode.icon(nil, resource: resource.id), size: 60)
                Text(tr("ما فيه سجلات للحين", "Nothing here yet", "Rien pour le moment")).font(.headline)
                if let name = auth.accountName { Text(tr("الحساب المفتوح: ", "Signed in as: ", "Compte ouvert : ") + name).font(.footnote).foregroundStyle(SFMPalette.muted) }
                if resource.readOnly != true {
                    Button(tr("إضافة", "Add", "Ajouter")) { editor = RecordEditorSelection(row: [:]) }.font(.body.weight(.bold)).frame(minHeight: 44)
                }
            }
            .frame(maxWidth: .infinity).padding(.vertical, 12)
        }
    }

    private func subtitle(_ row: [String: MobileValue]) -> String? {
        var parts: [String] = []
        if let code = row["category"]?.string, !code.isEmpty { parts.append(MobileCode.title(code, language)) }
        else if let who = row["creditor_name"]?.string ?? row["company"]?.string ?? row["customer_name"]?.string, !who.isEmpty { parts.append(who) }
        if let status = row["status"]?.string, !status.isEmpty { parts.append(MobileCode.title(status, language)) }
        if resource.id == "debts", let left = row["remaining_amount"]?.amount { parts.append(left == 0 ? tr("مسدد", "Paid", "Payé") : tr("متبقي", "Remaining", "Restant")) }
        if let key = resource.fields.first(where: { $0.type == "date" })?.key, let day = row[key]?.string, !day.isEmpty { parts.append(MobileDay.short(day, language)) }
        if resource.id == "alerts", let kind = row["alert_type"]?.string { parts.append(MobileCode.title(kind, language)) }
        if resource.id == "watchlist", let symbol = row["symbol"]?.string { parts.append(symbol) }
        return parts.isEmpty ? nil : parts.joined(separator: tr("، ", ", ", ", "))
    }

    private func saved(_ row: [String: MobileValue]) -> Double {
        let column = row["current_amount"]?.amount ?? 0
        // The website's form keeps the first amount in the notes and leaves the column at zero.
        return column > 0 ? column : MobileNotes(row["notes"]?.string ?? "").saved ?? 0
    }

    private func line(_ row: [String: MobileValue]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                if resource.id == "watchlist" || resource.id == "alerts", let symbol = row["symbol"]?.string { SFMAssetLogo(symbol: row["provider_symbol"]?.string ?? symbol, name: symbol, size: 44) }
                else { SFMIconTile(icon: MobileCode.icon(row["category"]?.string, resource: resource.id)) }
                VStack(alignment: .leading, spacing: 2) {
                    Text(row[resource.titleKey]?.text ?? "—").font(.body.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
                    if let subtitle = subtitle(row) { Text(subtitle).font(.footnote).foregroundStyle(SFMPalette.muted).lineLimit(1) }
                }
                Spacer(minLength: 8)
                if let amountKey, let value = row[amountKey]?.amount { Text(money(value, row)).font(.body.weight(.bold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7) }
            }
            if resource.id == "goals", let target = row["amount"]?.amount, target > 0 {
                ProgressView(value: min(1, saved(row) / target))
                Text(tr("جمعت ", "Saved ", "Épargné ") + money(saved(row), row)).font(.footnote).foregroundStyle(SFMPalette.muted)
            }
        }
        .frame(minHeight: 62)
        .padding(.vertical, resource.id == "goals" ? 10 : 3)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private struct Fact: Identifiable { let id: String; let value: String }
    private func facts(_ row: [String: MobileValue]) -> [Fact] {
        let notes = MobileNotes(row["notes"]?.string ?? "")
        var list = resource.fields.compactMap { field -> Fact? in
            guard field.key != resource.titleKey, field.key != "notes", field.type != "currency", let stored = row[field.key], !stored.text.isEmpty else { return nil }
            let value: String
            if field.key == "current_amount" { value = money(saved(row), row) }
            else if field.key == "duration", let unit = row["duration_unit"]?.string { value = stored.text + " " + MobileCode.title(unit, language) }
            else if field.key == "duration_unit" { return nil }
            else if field.type == "number", let amount = stored.amount { value = field.key == "quantity" ? stored.text : money(amount, row) }
            else if field.type == "date" { value = MobileDay.text(stored.text, language) }
            else if field.type == "boolean" { value = stored.text == "true" ? tr("نعم", "Yes", "Oui") : tr("لا", "No", "Non") }
            else { value = field.type == "choice" || ["category", "status", "asset_type"].contains(field.key) ? MobileCode.title(stored.text, language) : stored.text }
            return Fact(id: field.label[index], value: value)
        }
        if let monthly = notes.monthly, monthly > 0 { list.append(Fact(id: tr("القسط الشهري", "Monthly amount", "Versement mensuel"), value: money(monthly, row))) }
        if let deadline = notes.deadline, !deadline.isEmpty { list.append(Fact(id: tr("الموعد", "Deadline", "Échéance"), value: MobileDay.text(deadline, language))) }
        return list
    }

    @ViewBuilder private func detail(_ id: String) -> some View {
        if let row = rows.first(where: { $0["id"]?.string == id }) {
            SFMScreen(title: row[resource.titleKey]?.text ?? resource.label[index]) {
                if resource.id == "goals", let target = row["amount"]?.amount, target > 0 {
                    SFMHero {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(tr("جمعت من الهدف", "Saved so far", "Épargné à ce jour")).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                            Text(money(saved(row), row)).font(.largeTitle.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5)
                            ProgressView(value: min(1, saved(row) / target)).tint(.white)
                            Text(tr("من ", "of ", "sur ") + money(target, row)).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                        }
                    }
                } else if let amountKey, let value = row[amountKey]?.amount { hero(resource.fields.first { $0.key == amountKey }?.label[index] ?? "", row, value) }
                SFMRowGroup(items: facts(row)) { fact in
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(fact.id).foregroundStyle(SFMPalette.muted)
                        Spacer(minLength: 8)
                        Text(fact.value).fontWeight(.semibold).multilineTextAlignment(.trailing).textSelection(.enabled)
                    }
                    .frame(minHeight: 50)
                    .accessibilityElement(children: .combine)
                }
                let notes = MobileNotes(row["notes"]?.string ?? "").text
                if !notes.isEmpty { SFMPanel { VStack(alignment: .leading, spacing: 6) { SFMHeading(text: tr("ملاحظات", "Notes", "Notes")); Text(notes).textSelection(.enabled) } } }
                files(row, id)
                if resource.readOnly != true {
                    wide(tr("تعديل", "Edit", "Modifier"), primary: true) { editor = RecordEditorSelection(row: row) }
                    wide(tr("حذف", "Delete", "Supprimer"), destructive: true) { deleting = row }
                }
                if failed { Text(tr("تعذر الطلب. أعد المحاولة.", "Request failed. Retry.", "Échec de la requête. Réessayez.")).foregroundStyle(SFMPalette.fall) }
            }
            .navigationBarTitleDisplayMode(.inline)
            .fileImporter(isPresented: $attachmentImporting, allowedContentTypes: [.pdf, .png, .jpeg, .webP], allowsMultipleSelection: false) { result in
                let recordId = attachmentRecordId
                attachmentRecordId = nil
                guard let recordId, case let .success(urls) = result, let url = urls.first else { return }
                Task { await uploadAttachment(url, recordId: recordId) }
            }
            .sheet(item: editorBinding(onDetail: true)) { editorSheet($0) }
            .confirmationDialog(tr("حذف السجل من حساب الموقع؟", "Delete from website account?", "Supprimer du compte du site ?"), isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
                Button(tr("حذف", "Delete", "Supprimer"), role: .destructive) { if let id = deleting?["id"] { Task { do { try await mutate("DELETE", body: ["id": id]); deleting = nil; opened = nil; await load() } catch { failed = true } } } }
            }
        }
    }

    /// A sheet must open from the screen on top, so the list and the detail each own one.
    private func editorBinding(onDetail: Bool) -> Binding<RecordEditorSelection?> {
        Binding(get: { (opened != nil) == onDetail ? editor : nil }, set: { editor = $0 })
    }

    private func editorSheet(_ selection: RecordEditorSelection) -> some View {
        MobileRecordEditor(resource: resource, row: selection.row, language: language) { values in
            try await mutate(selection.row["id"] == nil ? "POST" : "PATCH", body: values.merging(selection.row["id"].map { ["id": $0] } ?? [:], uniquingKeysWith: { _, new in new }))
            editor = nil; await load()
        }
    }

    private func hero(_ label: String, _ row: [String: MobileValue], _ value: Double) -> some View {
        SFMHero {
            VStack(alignment: .leading, spacing: 6) {
                Text(label).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                Text(money(value, row)).font(.largeTitle.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func wide(_ title: String, primary: Bool = false, destructive: Bool = false, _ action: @escaping () -> Void) -> some View {
        Button(role: destructive ? .destructive : nil, action: action) {
            Text(title).font(.body.weight(.bold))
                .foregroundStyle(primary ? SFMPalette.onAccent : destructive ? SFMPalette.fall : SFMPalette.text)
                .frame(maxWidth: .infinity, minHeight: 54)
                .background(primary ? SFMPalette.accent : SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain).disabled(busy)
    }

    @ViewBuilder private func files(_ row: [String: MobileValue], _ id: String) -> some View {
        if product == "finance", (resource.id == "income" || resource.id == "expenses") {
            if let name = (resource.id == "income" ? row["attachment_name"]?.string : row["receipt_file_name"]?.string), !name.isEmpty {
                wide(tr("عرض المرفق", "View attachment", "Voir la pièce jointe") + " · " + name) { Task { await openAttachment(id) } }
                wide(tr("إزالة المرفق", "Remove attachment", "Supprimer la pièce jointe"), destructive: true) { Task { await detachAttachment(id) } }
            } else {
                wide(tr("إرفاق ملف", "Attach file", "Joindre un fichier")) { attachmentRecordId = id; attachmentImporting = true }
            }
        }
        if product == "business", resource.id == "documents" {
            wide(tr("عرض المستند", "View document", "Voir le document"), primary: true) { Task { await openAttachment(id) } }
        }
    }

    private func clearPrivateState() {
        editor = nil
        deleting = nil
        opened = nil
        rows = []
        cursor = nil
        attachmentRecordId = nil
        attachmentImporting = false
        businessDocumentUploading = false
    }

    @MainActor private func load(_ after: String? = nil) async {
        let revision = auth.identityRevision
        let memoryKey = "\(product)/\(resource.id)"
        guard !auth.isDeviceLocked else { return }
        MobileMemory.use(revision)
        if after == nil, rows.isEmpty, let known = MobileMemory.rows[memoryKey] { rows = known }
        busy = true; failed = false; defer { busy = false }
        guard let token = await auth.validAccessToken() else { return }
        do {
            var components = URLComponents(); components.path = "/api/mobile/\(product)/records/\(resource.id)"; components.queryItems = [URLQueryItem(name: "limit", value: "50")]
            if let after { components.queryItems?.append(URLQueryItem(name: "cursor", value: after)) }
            let page: MobileRecordPage = try await APIClient.authorized(accessToken: token).get(components.string!)
            guard token.isCurrent && revision == auth.identityRevision && auth.isAuthenticated && !auth.isDeviceLocked else { return }
            rows = after == nil ? page.records : rows + page.records; cursor = page.nextCursor
            if after == nil { MobileMemory.use(revision); MobileMemory.rows[memoryKey] = page.records }
        } catch { failed = true }
    }
    @MainActor private func mutate(_ method: String, body: [String: MobileValue]) async throws {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { throw APIClientError.invalidResponse }
        try await APIClient.authorized(accessToken: token).send("/api/mobile/\(product)/records/\(resource.id)", method: method, body: JSONEncoder().encode(body))
    }
    @MainActor private func openAttachment(_ recordId: String) async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
        busy = true; failed = false; defer { busy = false }
        do {
            let result: MobileAttachmentAccess = try await APIClient.authorized(accessToken: token).get(attachmentPath(recordId))
            guard token.isCurrent else { return }
            guard result.attachment.url.scheme == "https", result.attachment.url.host != nil else { throw APIClientError.invalidResponse }
            openURL(result.attachment.url)
        } catch { failed = true }
    }
    @MainActor private func detachAttachment(_ recordId: String) async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
        busy = true; failed = false; defer { busy = false }
        do {
            try await APIClient.authorized(accessToken: token).send(attachmentPath(recordId), method: "DELETE", body: Data())
            await load()
        } catch { failed = true }
    }
    @MainActor private func uploadAttachment(_ url: URL, recordId: String) async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
        busy = true; failed = false; defer { busy = false }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let values = try url.resourceValues(forKeys: [.contentTypeKey, .fileSizeKey])
            guard let contentType = values.contentType, [.pdf, .png, .jpeg, .webP].contains(where: { contentType.conforms(to: $0) }), let mimeType = contentType.preferredMIMEType, let size = values.fileSize, size > 0, size <= 10 * 1024 * 1024 else { throw APIClientError.invalidResponse }
            let data = try Data(contentsOf: url, options: .mappedIfSafe)
            guard data.count == size else { throw APIClientError.invalidResponse }
            try await APIClient.authorized(accessToken: token).upload("/api/mobile/finance/records/\(resource.id)/attachment", fields: ["recordId": recordId], file: MultipartFile(name: url.lastPathComponent, mimeType: mimeType, data: data))
            await load()
        } catch { failed = true }
    }
    private func attachmentPath(_ recordId: String) -> String {
        "/api/mobile/\(product)/records/\(resource.id)/attachment?recordId=\(recordId)"
    }
}
private struct MobileAttachmentAccess: Decodable { let attachment: MobileSignedAttachment }
private struct MobileSignedAttachment: Decodable { let url: URL }
private struct MobileProjectOption: Identifiable { let id: String; let name: String }
private struct MobileBusinessDocumentUpload: View {
    let language: String
    let saved: () async -> Void
    @EnvironmentObject private var auth: AuthSessionStore
    @Environment(\.dismiss) private var dismiss
    @State private var projects: [MobileProjectOption] = []
    @State private var projectId = ""
    @State private var title = ""
    @State private var category = "business_plan"
    @State private var notes = ""
    @State private var fileURL: URL?
    @State private var importing = false
    @State private var loading = false
    @State private var failed = false

    private let categories = ["business_plan", "contract", "license", "invoice", "receipt", "supplier", "employee", "report", "financial", "legal", "other"]
    private var index: Int { language == "ar" ? 0 : language == "fr" ? 2 : 1 }
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String { [ar, en, fr][index] }
    private var acceptedTypes: [UTType] { ["pdf", "png", "jpg", "jpeg", "webp", "doc", "docx", "xls", "xlsx"].compactMap { UTType(filenameExtension: $0) } }
    private func categoryLabel(_ value: String) -> String {
        let labels: [String: [String]] = [
            "business_plan": ["خطة عمل", "Business plan", "Plan d'affaires"], "contract": ["عقد", "Contract", "Contrat"], "license": ["ترخيص", "License", "Licence"], "invoice": ["فاتورة", "Invoice", "Facture"], "receipt": ["إيصال", "Receipt", "Reçu"], "supplier": ["مورد", "Supplier", "Fournisseur"], "employee": ["موظف", "Employee", "Employé"], "report": ["تقرير", "Report", "Rapport"], "financial": ["مالي", "Financial", "Financier"], "legal": ["قانوني", "Legal", "Juridique"], "other": ["أخرى", "Other", "Autre"],
        ]
        return labels[value]?[index] ?? labels["other"]![index]
    }

    var body: some View {
        NavigationStack {
            Form { Group {
                if loading { ProgressView() }
                if projects.isEmpty && !loading { Text(tr("لا توجد مشاريع. أنشئ مشروعاً من حساب الموقع أولاً.", "No projects are available. Create a project in your website account first.", "Aucun projet disponible. Créez d'abord un projet dans votre compte web.")) }
                else { Picker(tr("المشروع", "Project", "Projet"), selection: $projectId) { ForEach(projects, id: \.id) { Text($0.name).tag($0.id) } } }
                TextField(tr("عنوان المستند", "Document title", "Titre du document"), text: $title)
                Picker(tr("التصنيف", "Category", "Catégorie"), selection: $category) { ForEach(categories, id: \.self) { Text(categoryLabel($0)).tag($0) } }
                TextField(tr("ملاحظات", "Notes", "Notes"), text: $notes, axis: .vertical).lineLimit(2...5)
                Button(fileURL == nil ? tr("اختيار ملف", "Choose file", "Choisir un fichier") : fileURL!.lastPathComponent, systemImage: "doc") { importing = true }.disabled(loading)
                if failed { Text(tr("تعذر رفع المستند. تحقق من الملف والصلاحية وحاول مجدداً.", "The document could not be uploaded. Check the file and permissions, then try again.", "Impossible de téléverser le document. Vérifiez le fichier et les droits puis réessayez.")).foregroundStyle(.red) }
            }.listRowBackground(SFMPalette.surface) }
            .navigationTitle(tr("رفع مستند", "Upload document", "Téléverser un document"))
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button(tr("رفع", "Upload", "Téléverser")) { Task { await upload() } }.disabled(loading || projectId.isEmpty || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || fileURL == nil) }
                ToolbarItem(placement: .cancellationAction) { Button(tr("إلغاء", "Cancel", "Annuler")) { dismiss() }.disabled(loading) }
            }
        }
        .task { await loadProjects() }
        .onChange(of: auth.isDeviceLocked) { _, locked in
            if locked { importing = false; projects = []; fileURL = nil; dismiss() }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: acceptedTypes, allowsMultipleSelection: false) { result in
            if case let .success(urls) = result { fileURL = urls.first }
        }
    }

    @MainActor private func loadProjects() async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken() else { return }
        loading = true; failed = false; defer { loading = false }
        do {
            let page: MobileRecordPage = try await APIClient.authorized(accessToken: token).get("/api/mobile/business/records/projects?limit=100")
            guard token.isCurrent else { return }
            projects = page.records.compactMap { row in guard let id = row["id"]?.string else { return nil }; return MobileProjectOption(id: id, name: row["name"]?.string ?? id) }
            projectId = projects.first?.id ?? ""
        } catch { failed = true }
    }

    @MainActor private func upload() async {
        guard !auth.isDeviceLocked, let token = await auth.validAccessToken(), let fileURL else { return }
        loading = true; failed = false; defer { loading = false }
        let scoped = fileURL.startAccessingSecurityScopedResource()
        defer { if scoped { fileURL.stopAccessingSecurityScopedResource() } }
        do {
            let values = try fileURL.resourceValues(forKeys: [.contentTypeKey, .fileSizeKey])
            guard let contentType = values.contentType, acceptedTypes.contains(where: { contentType.conforms(to: $0) }), let mimeType = contentType.preferredMIMEType, let size = values.fileSize, size > 0, size <= 10 * 1024 * 1024 else { throw APIClientError.invalidResponse }
            let data = try Data(contentsOf: fileURL, options: .mappedIfSafe)
            guard data.count == size else { throw APIClientError.invalidResponse }
            try await APIClient.authorized(accessToken: token).upload("/api/mobile/business/records/documents/attachment", fields: ["projectId": projectId, "title": title.trimmingCharacters(in: .whitespacesAndNewlines), "category": category, "notes": notes.trimmingCharacters(in: .whitespacesAndNewlines)], file: MultipartFile(name: fileURL.lastPathComponent, mimeType: mimeType, data: data))
            guard token.isCurrent else { return }
            await saved(); dismiss()
        } catch { failed = true }
    }
}
private struct RecordEditorSelection: Identifiable { let id = UUID(); let row: [String: MobileValue] }
private struct OpenedRecord: Hashable, Identifiable { let id: String }

/// Mirrors the public website calculators. Values stay on-device and never
/// create account records; users must supply a verified nisab and currency.
struct MobileFinancialCalculatorsView: View {
    @AppStorage("sfm-language") private var language = "ar"
    @State private var kind = "zakat"; @State private var principal = ""; @State private var rate = ""; @State private var years = ""; @State private var monthly = ""; @State private var nisab = ""; @State private var goldNisab: String?

    init(kind: String = "zakat") { _kind = State(initialValue: kind) }

    private var index: Int { language == "ar" ? 0 : language == "fr" ? 2 : 1 }
    private func tr(_ ar: String, _ en: String, _ fr: String) -> String { [ar, en, fr][index] }
    private func number(_ value: String) -> Double? { MoneyFormatter.parse(value, language: language) }
    private var result: Double? {
        guard let value = number(principal), value >= 0 else { return nil }
        if kind == "zakat" { guard let threshold = number(nisab), threshold > 0 else { return nil }; return value >= threshold ? value * 0.025 : 0 }
        guard let annual = number(rate), annual >= 0, annual <= 100, let term = number(years), term > 0, term <= 100 else { return nil }
        let months = (term * 12).rounded(); guard months >= 1 else { return nil }; let monthlyRate = annual / 1200
        if kind == "loan" { return monthlyRate == 0 ? value / months : value * monthlyRate / (1 - pow(1 + monthlyRate, -months)) }
        guard let contribution = number(monthly), contribution >= 0 else { return nil }
        return monthlyRate == 0 ? value + contribution * months : value * pow(1 + monthlyRate, months) + contribution * (pow(1 + monthlyRate, months) - 1) / monthlyRate
    }
    var body: some View {
        SFMScreen(title: tr("الحاسبات المالية", "Financial calculators", "Calculateurs financiers")) {
            SFMChips(options: [("zakat", tr("الزكاة", "Zakat", "Zakat")), ("compound", tr("نمو مركب", "Compound growth", "Croissance composée")), ("loan", tr("قرض", "Loan", "Prêt"))], selection: $kind)
            SFMHero {
                VStack(alignment: .leading, spacing: 6) {
                    Text(kind == "zakat" ? tr("زكاتك", "Your zakat", "Votre zakat") : kind == "loan" ? tr("القسط الشهري", "Monthly payment", "Mensualité") : tr("المبلغ في نهاية المدة", "Amount at the end", "Montant final")).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                    Text(result.map { MoneyFormatter.number($0, language: language, digits: 2...3) } ?? "—").font(.largeTitle.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5)
                    Text(hint).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                }
            }
            .accessibilityElement(children: .combine)
            SFMPanel {
                VStack(alignment: .leading, spacing: 16) {
                    input(kind == "zakat" ? tr("أموالك بعد خصم الديون", "Your wealth after debts", "Votre patrimoine après dettes") : kind == "loan" ? tr("مبلغ القرض", "Loan amount", "Montant du prêt") : tr("المبلغ اللي تبدأ فيه", "Starting amount", "Montant de départ"), $principal)
                    if kind == "zakat" {
                        input(tr("النصاب", "Nisab", "Nisab"), $nisab)
                        if let goldNisab {
                            Text(tr("حسبناه من سعر الذهب الآن: 85 غرام = \(goldNisab) د.ك. تقدر تغيره.", "From the gold price now: 85 g = KWD \(goldNisab). You can change it.", "Selon le cours de l’or : 85 g = \(goldNisab) KWD. Modifiable.")).font(.footnote).foregroundStyle(SFMPalette.muted)
                        }
                    } else {
                        input(tr("النسبة السنوية %", "Yearly rate %", "Taux annuel %"), $rate)
                        input(tr("عدد السنوات", "Years", "Années"), $years)
                        if kind == "compound" { input(tr("كم تضيف كل شهر", "Added each month", "Ajout mensuel"), $monthly) }
                    }
                }
            }
            Text(kind == "zakat" ? tr("الزكاة 2.5% إذا بلغ مالك النصاب ومرت عليه سنة هجرية كاملة.", "Zakat is 2.5% once your wealth reaches the nisab and a full lunar year has passed.", "La zakat est de 2,5 % lorsque le nisab est atteint et qu’une année lunaire est passée.") : tr("حساب تقديري، والأرقام ما تنحفظ.", "An estimate. It does not create a record or a recommendation.", "Estimation. Les chiffres ne sont pas enregistrés."))
                .font(.footnote).foregroundStyle(SFMPalette.muted)
        }
        .task { await loadNisab() }
    }

    private var hint: String {
        guard number(principal) != nil else { return tr("اكتب الأرقام تحت وتطلع النتيجة هنا.", "Enter the figures below to see the result.", "Saisissez les chiffres ci-dessous.") }
        if kind == "zakat", let result { return result == 0 ? tr("مالك أقل من النصاب، فما عليك زكاة.", "Below the nisab, so no zakat is due.", "En dessous du nisab, aucune zakat n’est due.") : tr("2.5% من أموالك", "2.5% of your wealth", "2,5 % de votre patrimoine") }
        return result == nil ? tr("كمّل باقي الخانات.", "Fill in the other fields.", "Complétez les autres champs.") : tr("بنفس عملة المبلغ اللي كتبته", "In the currency you entered", "Dans la devise saisie")
    }

    private func input(_ label: String, _ text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline.weight(.semibold)).accessibilityHidden(true)
            TextField("0", text: text).keyboardType(.decimalPad).font(.title3.weight(.semibold)).accessibilityLabel(label)
                .padding(.horizontal, 14).frame(minHeight: 54)
                .background(SFMPalette.ground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(SFMPalette.line, lineWidth: 1))
        }
    }

    private struct MetalPrices: Decodable { struct Metal: Decodable { let price: Double; let currency: String }; let gold: Metal? }

    /// The website's own rule: 85 grams of gold at today's price.
    @MainActor private func loadNisab() async {
        guard goldNisab == nil, let prices: MetalPrices = try? await APIClient.shared.get("/api/market/metals?currency=KWD"), let gold = prices.gold, gold.currency == "KWD", gold.price > 0 else { return }
        let text = MoneyFormatter.number(gold.price * 85, language: "en", digits: 0...3).replacingOccurrences(of: ",", with: "")
        goldNisab = text
        if nisab.isEmpty { nisab = text }
    }
}
private struct MobileRecordEditor: View {
    let resource: MobileResource
    let row: [String: MobileValue]
    let language: String
    let save: ([String: MobileValue]) async throws -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var failed = false
    @State private var busy = false
    private var index: Int { language == "ar" ? 0 : language == "fr" ? 2 : 1 }
    private var notes: MobileNotes { MobileNotes(row["notes"]?.string ?? "") }

    var body: some View {
        NavigationStack {
            SFMScreen(title: row.isEmpty ? ["إضافة: ", "Add: ", "Ajouter : "][index] + resource.label[index] : ["تعديل", "Edit", "Modifier"][index]) {
                if failed { SFMNotice(title: ["ما انحفظ", "Not saved", "Non enregistré"][index], message: ["تحقق من القيم والاتصال.", "Check values and connection.", "Vérifiez les valeurs et la connexion."][index], retry: nil) }
                SFMPageFormView(form: form, isBusy: busy, filter: { _ in }, send: { _, values in Task { await submit(values) } })
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(["إلغاء", "Cancel", "Annuler"][index]) { dismiss() }.disabled(busy) } }
        }
        .interactiveDismissDisabled(busy)
    }

    private static let currencies = ["KWD", "SAR", "AED", "QAR", "BHD", "OMR", "USD", "EUR", "GBP"]
    private static let categories = ["expenses": ["food", "shopping", "transport", "housing", "bills", "health", "education", "entertainment", "travel", "subscriptions", "debt", "other"], "income": ["salary", "bonus", "freelance", "business_subscription", "rent", "other"]]

    private var form: SFMPageForm {
        SFMPageForm(title: nil, note: nil, method: "POST", action: nil, id: nil, submit: ["حفظ", "Save", "Enregistrer"][index], confirm: nil, fields: resource.fields.map { field in
            var value = row[field.key].map { stored in stored.amount.flatMap { field.type == "number" ? NSDecimalNumber(value: $0).stringValue : nil } ?? stored.editableText } ?? ""
            var type = field.key == "notes" ? "multiline" : field.type == "number" ? "number" : field.type == "date" ? "date" : field.type == "boolean" ? "toggle" : "text"
            var choices = field.type == "currency" ? Self.currencies : field.key == "category" ? Self.categories[resource.id] : field.options
            if field.key == "notes" { value = notes.text }
            if field.key == "current_amount", row["current_amount"]?.amount ?? 0 == 0, let saved = notes.saved { value = NSDecimalNumber(value: saved).stringValue }
            if field.key == "duration_unit", let known = choices, !known.contains(value), known.contains(value + "s") { value += "s" }
            if field.type == "date" { value = value.isEmpty && row.isEmpty ? Self.today : String(value.prefix(10)) }
            if let known = choices {
                type = "choice"
                if value.isEmpty, field.key != "category" || field.required == true { value = known.first ?? "" }
                if !known.contains(value) { choices = [value] + known }
            }
            return SFMPageField(key: field.key, label: field.label[index], type: type, value: value, placeholder: field.required == true ? nil : ["اختياري", "Optional", "Facultatif"][index], required: field.required,
                                options: choices?.map { SFMPageOption(value: $0, label: $0.isEmpty ? "—" : field.type == "currency" ? $0 : MobileCode.title($0, language)) })
        })
    }

    private static var today: String { ISO8601DateFormatter.string(from: .now, timeZone: .current, formatOptions: [.withFullDate]) }

    @MainActor private func submit(_ values: [String: String]) async {
        var body: [String: MobileValue] = [:]; failed = false
        for field in resource.fields {
            let raw = (values[field.key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if field.key == "notes" {
                let stored = notes.storing(raw, saved: values["current_amount"].flatMap { MoneyFormatter.parse($0, language: "en") })
                if !stored.isEmpty || row["notes"]?.string != nil { body["notes"] = .text(stored) }
                continue
            }
            if raw.isEmpty { if field.required == true { failed = true; return }; continue }
            if field.type == "number" { guard let number = MoneyFormatter.parse(raw, language: "en"), number >= 0 else { failed = true; return }; body[field.key] = .number(number) }
            else if field.type == "boolean" { body[field.key] = .bool(raw == "true") }
            else { body[field.key] = .text(field.type == "currency" ? raw.uppercased() : raw) }
        }
        busy = true; defer { busy = false }
        do { try await save(body) } catch { failed = true }
    }
}
