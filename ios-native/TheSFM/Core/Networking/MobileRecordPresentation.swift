import SwiftUI

/// What a stored code means to a reader. An unknown code is shown as it was saved.
enum MobileCode {
    private static let names: [String: (String, String, String)] = [
            "received": ("مستلم", "Received", "Reçu"), "expected": ("متوقع", "Expected", "Attendu"),
            "month": ("شهر", "Months", "Mois"), "months": ("شهر", "Months", "Mois"), "year": ("سنة", "Years", "Ans"), "years": ("سنة", "Years", "Ans"),
            "above": ("فوق السعر", "Above", "Au-dessus"), "below": ("تحت السعر", "Below", "En dessous"),
            "completed": ("مكتملة", "Completed", "Terminée"), "pending": ("معلّقة", "Pending", "En attente"), "cancelled": ("ملغاة", "Cancelled", "Annulée"), "refunded": ("مسترجعة", "Refunded", "Remboursée"),
            "draft": ("مسودة", "Draft", "Brouillon"), "sent": ("مرسلة", "Sent", "Envoyée"), "paid": ("مدفوعة", "Paid", "Payée"), "overdue": ("متأخرة", "Overdue", "En retard"),
            "active": ("نشط", "Active", "Actif"), "on_leave": ("في إجازة", "On leave", "En congé"), "inactive": ("غير نشط", "Inactive", "Inactif"),
            "todo": ("للتنفيذ", "To do", "À faire"), "doing": ("قيد التنفيذ", "In progress", "En cours"), "in_progress": ("قيد التنفيذ", "In progress", "En cours"), "done": ("مكتملة", "Done", "Terminée"),
            "rent": ("إيجار", "Rent", "Loyer"), "salaries": ("رواتب", "Salaries", "Salaires"), "subscriptions": ("اشتراكات", "Subscriptions", "Abonnements"), "operating_purchases": ("مشتريات تشغيلية", "Purchases", "Achats"),
            "marketing": ("تسويق", "Marketing", "Marketing"), "maintenance": ("صيانة", "Maintenance", "Entretien"), "shipping_delivery": ("شحن وتوصيل", "Shipping", "Livraison"), "other": ("أخرى", "Other", "Autre"),
            "debt": ("ديون", "Debt", "Dettes"), "project_expense": ("مصروف مشروع", "Project expense", "Dépense de projet"), "shopping": ("تسوق", "Shopping", "Achats"), "food": ("أكل ومطاعم", "Food", "Alimentation"),
            "transport": ("مواصلات", "Transport", "Transport"), "housing": ("سكن", "Housing", "Logement"), "bills": ("فواتير", "Bills", "Factures"), "utilities": ("كهرباء وماء", "Utilities", "Charges"), "health": ("صحة", "Health", "Santé"),
            "education": ("تعليم", "Education", "Éducation"), "entertainment": ("ترفيه", "Entertainment", "Loisirs"), "travel": ("سفر", "Travel", "Voyage"), "general": ("عام", "General", "Général"),
            "salary": ("راتب", "Salary", "Salaire"), "bonus": ("مكافأة", "Bonus", "Prime"), "business_subscription": ("اشتراك عميل", "Client subscription", "Abonnement client"), "freelance": ("عمل حر", "Freelance", "Indépendant"),
            "stock": ("سهم", "Stock", "Action"), "stocks": ("أسهم", "Stocks", "Actions"), "crypto": ("عملة رقمية", "Crypto", "Crypto"), "etf": ("صندوق", "Fund", "Fonds"), "commodity": ("سلعة", "Commodity", "Matière première"),
    ]

    static func title(_ code: String, _ language: String) -> String {
        guard let name = names[code.lowercased()] else { return code }
        return language == "ar" ? name.0 : language == "fr" ? name.2 : name.1
    }

    static func icon(_ category: String?, resource: String) -> String {
        switch category?.lowercased() {
        case "debt": return "creditcard"
        case "subscriptions", "business_subscription": return "repeat"
        case "shopping", "operating_purchases": return "cart"
        case "food": return "fork.knife"
        case "transport": return "car"
        case "housing", "rent": return "house"
        case "bills", "utilities": return "bolt"
        case "health": return "cross.case"
        case "education": return "graduationcap"
        case "travel": return "airplane"
        case "salary", "salaries", "bonus": return "banknote"
        case "marketing": return "megaphone"
        case "maintenance": return "wrench.and.screwdriver"
        default: break
        }
        switch resource {
        case "income": return "arrow.down"
        case "expenses", "operating-expenses": return "arrow.up"
        case "savings": return "banknote"
        case "goals": return "target"
        case "debts": return "creditcard"
        case "watchlist": return "eye"
        case "alerts": return "bell"
        case "projects": return "folder"
        case "customers", "employees": return "person"
        case "suppliers": return "shippingbox"
        case "sales": return "cart"
        case "invoices", "documents": return "doc.text"
        case "tasks": return "checklist"
        default: return "square.stack"
        }
    }
}

enum MobileDay {
    private static let reader: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    static func date(_ value: String) -> Date? { reader.date(from: String(value.prefix(10))) }
    static func text(_ value: String, _ language: String) -> String {
        date(value)?.formatted(.dateTime.day().month(.wide).year().locale(MoneyFormatter.locale(language))) ?? value
    }
    static func short(_ value: String, _ language: String) -> String {
        date(value)?.formatted(.dateTime.day().month(.abbreviated).locale(MoneyFormatter.locale(language))) ?? value
    }
    /// yyyy-MM, which sorts as text.
    static func month(_ value: String) -> String { String(value.prefix(7)) }
    static func monthName(_ value: String, _ language: String) -> String {
        date(value + "-01")?.formatted(.dateTime.month(.wide).year().locale(MoneyFormatter.locale(language))) ?? value
    }
    static var thisMonth: String { month(reader.string(from: .now)) }
}

/// The website keeps extra goal details as JSON in the notes column. The app reads
/// them, shows only the person's own words, and puts edits back without losing any.
struct MobileNotes {
    private var fields: [String: Any]?
    private let plain: String

    init(_ stored: String) {
        plain = stored
        let text = stored.trimmingCharacters(in: .whitespacesAndNewlines)
        fields = text.hasPrefix("{") ? (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] : nil
    }

    var text: String { fields == nil ? plain : fields?["description"] as? String ?? "" }
    var currency: String? { fields?["currency"] as? String }
    var deadline: String? { fields?["deadline"] as? String }
    var monthly: Double? { (fields?["monthlyContribution"] as? NSNumber)?.doubleValue }
    var saved: Double? { (fields?["currentAmount"] as? NSNumber)?.doubleValue }

    func storing(_ text: String, saved: Double? = nil) -> String {
        guard var fields else { return text }
        fields["description"] = text
        if let saved { fields["currentAmount"] = saved }
        guard let data = try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys]) else { return plain }
        return String(decoding: data, as: UTF8.self)
    }
}
