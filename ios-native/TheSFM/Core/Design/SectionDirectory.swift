import SwiftUI

/// Every place a section can lead to. Each app maps these to its own views.
enum SFMDestination: Hashable {
    case resource(String)
    case addResource(String)
    case reports
    case calculator(String)
    case companies(String)
    case news(String)
    case analystOverview
    case prices
    /// A section the website describes as data: its id and its parameters.
    case page(String, [String: String])
    case teams
    case decisions
    case assistant
    case account
    case sections
}

extension SFMPageLink {
    /// Record lists are the app's own screens. Everything else is a website page.
    var destination: SFMDestination {
        guard page == "resource", let id = params?["id"] else { return .page(page, params ?? [:]) }
        return params?["add"] == "1" ? .addResource(id) : .resource(id)
    }
}

struct SFMSectionItem: Identifiable {
    let id: String
    let icon: String
    let ar: String
    let en: String
    let fr: String
    let destination: SFMDestination

    var title: String { sfmText(ar, en, fr) }

    /// Opens the website section with the same id.
    init(page: String, _ icon: String, _ ar: String, _ en: String, _ fr: String) {
        self.init(page, icon, ar, en, fr, .page(page, [:]))
    }

    init(_ id: String, _ icon: String, _ ar: String, _ en: String, _ fr: String, _ destination: SFMDestination) {
        self.id = id
        self.icon = icon
        self.ar = ar
        self.en = en
        self.fr = fr
        self.destination = destination
    }

    func matches(_ query: String) -> Bool {
        query.isEmpty || [ar, en, fr].contains { $0.localizedCaseInsensitiveContains(query) }
    }
}

struct SFMSectionGroup: Identifiable {
    let id: String
    let ar: String
    let en: String
    let fr: String
    let items: [SFMSectionItem]

    var title: String { sfmText(ar, en, fr) }
}

/// Each app keeps to its own speciality. Together they cover the website menu in
/// src/components/navigationConfig.ts, apart from monthly subscriptions.
enum SectionDirectory {
    static func groups(for product: SFMProduct) -> [SFMSectionGroup] {
        switch product {
        case .finance: return finance
        case .investor: return investor
        case .business: return business
        }
    }

    private static let finance: [SFMSectionGroup] = [
        SFMSectionGroup(id: "money", ar: "المال الشخصي", en: "Personal finance", fr: "Finances personnelles", items: [
            SFMSectionItem("income", "arrow.down.circle", "الدخل", "Income", "Revenus", .resource("income")),
            SFMSectionItem("expenses", "cart", "المصاريف", "Expenses", "Dépenses", .resource("expenses")),
            SFMSectionItem("debts", "creditcard", "الديون", "Debts", "Dettes", .resource("debts")),
            SFMSectionItem("savings", "banknote", "المدخرات", "Savings", "Épargne", .resource("savings")),
            SFMSectionItem("goals", "target", "الأهداف المالية", "Financial goals", "Objectifs financiers", .resource("goals")),
            SFMSectionItem(page: "budget", "chart.pie", "الميزانية", "Budget", "Budget"),
            SFMSectionItem(page: "spending", "chart.bar", "وين راحت فلوسك؟", "Where your money went", "Où va votre argent"),
            SFMSectionItem(page: "ahead", "calendar.badge.clock", "الجاي عليك", "What is ahead", "À venir"),
            SFMSectionItem(page: "month-close", "calendar", "إقفال الشهر", "Month close", "Clôture mensuelle"),
            SFMSectionItem("reports", "chart.bar.doc.horizontal", "مركز التقارير", "Reports center", "Centre des rapports", .reports),
        ]),
        SFMSectionGroup(id: "intelligence", ar: "المساعدة والتخطيط", en: "Help and planning", fr: "Aide et planification", items: [
            SFMSectionItem("assistant", "sparkles", "مساعدي الذكي", "Smart assistant", "Assistant intelligent", .assistant),
            SFMSectionItem(page: "advisors", "person.3", "المستشارون العشرة", "Ten advisors", "Dix conseillers"),
            SFMSectionItem("compound", "chart.line.uptrend.xyaxis", "النمو المركب", "Compound growth", "Croissance composée", .calculator("compound")),
            SFMSectionItem("loan", "percent", "حاسبة القروض", "Loan calculator", "Calculateur de prêt", .calculator("loan")),
        ]),
        SFMSectionGroup(id: "giving", ar: "الزكاة والأعمال الخيرية", en: "Zakat and charity", fr: "Zakat et charité", items: giving),
        SFMSectionGroup(id: "learning", ar: "التعلّم والمراجع", en: "Learning", fr: "Apprentissage", items: [
            SFMSectionItem(page: "theories", "book", "النظريات المالية", "Financial theories", "Théories financières"),
            SFMSectionItem(page: "ebooks", "books.vertical", "كتب إلكترونية", "E-books", "Livres numériques"),
        ]),
    ]

    static let giving: [SFMSectionItem] = [
        SFMSectionItem("zakat", "hand.raised", "الزكاة", "Zakat", "Zakat", .calculator("zakat")),
        SFMSectionItem(page: "khums", "building.columns", "الخمس", "Khums", "Khoums"),
        SFMSectionItem(page: "charity", "heart", "الأعمال الخيرية", "Charity", "Œuvres caritatives"),
        SFMSectionItem(page: "charity-projects", "hands.sparkles", "المشاريع الخيرية", "Charity projects", "Projets caritatifs"),
    ]

    private static let investor: [SFMSectionGroup] = [
        SFMSectionGroup(id: "market", ar: "الأسواق والتحليل", en: "Markets and analysis", fr: "Marchés et analyse", items: [
            SFMSectionItem("analyst", "sparkles", "المحلل الذكي", "Smart analyst", "Analyste intelligent", .analystOverview),
            SFMSectionItem("prices", "chart.line.uptrend.xyaxis", "أسعار الأسواق", "Market prices", "Cours des marchés", .prices),
            SFMSectionItem(page: "compare", "arrow.left.arrow.right", "قارن سهمين", "Compare two stocks", "Comparer deux actions"),
            SFMSectionItem(page: "markets", "globe", "دليل الأسواق", "Market directory", "Répertoire des marchés"),
            SFMSectionItem(page: "shariah", "checkmark.shield", "الأسهم الشرعية", "Shariah stocks", "Actions charia"),
            SFMSectionItem(page: "gold", "circle.hexagongrid", "توقعات الذهب", "Gold forecast", "Prévision de l’or"),
            SFMSectionItem(page: "oil", "drop", "توقعات النفط", "Oil forecast", "Prévision du pétrole"),
            SFMSectionItem(page: "real-estate", "building.2", "السوق العقاري", "Real estate market", "Marché immobilier"),
            SFMSectionItem(page: "simulator", "slider.horizontal.3", "مختبر المحاكاة", "Simulation lab", "Laboratoire de simulation"),
        ]),
        SFMSectionGroup(id: "follow", ar: "المتابعة", en: "Follow", fr: "Suivi", items: [
            SFMSectionItem(page: "portfolio", "chart.pie", "محفظتي", "My portfolio", "Mon portefeuille"),
            SFMSectionItem("watchlist", "eye", "قائمة المتابعة", "Watchlist", "Liste de suivi", .resource("watchlist")),
            SFMSectionItem("alerts", "bell", "التنبيهات", "Alerts", "Alertes", .resource("alerts")),
            SFMSectionItem(page: "calendar", "calendar", "التقويم الاقتصادي", "Economic calendar", "Calendrier économique"),
        ]),
        SFMSectionGroup(id: "trading", ar: "التداول", en: "Trading", fr: "Trading", items: [
            SFMSectionItem(page: "recommendations", "scope", "التوصيات", "Recommendations", "Recommandations"),
            SFMSectionItem(page: "performance", "chart.xyaxis.line", "أداء الصفقات", "Trade performance", "Performance des transactions"),
            SFMSectionItem(page: "command", "gauge", "القيادة", "Command", "Commande"),
            SFMSectionItem(page: "scanner", "dot.radiowaves.left.and.right", "السونار", "Sonar", "Sonar"),
            SFMSectionItem(page: "position-size", "scalemass", "كم أشتري؟", "How many shares?", "Combien d’actions ?"),
            SFMSectionItem(page: "trade-alerts", "bell.badge", "تنبيهات التداول", "Trading alerts", "Alertes de trading"),
        ]),
        SFMSectionGroup(id: "news", ar: "أخبار الأسواق", en: "Market news", fr: "Actualités des marchés", items: [
            SFMSectionItem("news-regions", "map", "الأسواق والمناطق", "Markets and regions", "Marchés et régions", .news("regions")),
            SFMSectionItem("news-ipo", "bell.badge", "الاكتتابات", "IPOs", "Introductions en bourse", .news("ipo")),
            SFMSectionItem("news-sectors", "square.grid.2x2", "القطاعات والاستراتيجيات", "Sectors and strategies", "Secteurs et stratégies", .news("sectors")),
        ]),
        SFMSectionGroup(id: "community", ar: "المجتمع والشركات", en: "Community and companies", fr: "Communauté et entreprises", items: [
            SFMSectionItem(page: "sfmer", "bubble.left.and.bubble.right", "SFMer", "SFMer", "SFMer"),
            SFMSectionItem("c-investment", "building.columns", "شركات الاستثمار", "Investment firms", "Sociétés d’investissement", .companies("investment")),
            SFMSectionItem("c-trading", "chart.line.uptrend.xyaxis", "شركات التداول", "Trading companies", "Sociétés de trading", .companies("trading")),
            SFMSectionItem(page: "integrations", "link", "التكاملات", "Integrations", "Intégrations"),
        ]),
    ]

    private static let business: [SFMSectionGroup] = [
        SFMSectionGroup(id: "business", ar: "الأعمال والمشاريع", en: "Business and projects", fr: "Entreprise et projets", items: [
            SFMSectionItem(page: "collect", "tray.and.arrow.down", "فلوسك عند العملاء", "Owed by customers", "Dû par les clients"),
            SFMSectionItem(page: "profit", "chart.bar.xaxis", "ربح وخسارة", "Profit and loss", "Résultat"),
            SFMSectionItem("projects", "folder", "مشاريعي", "My projects", "Mes projets", .resource("projects")),
            SFMSectionItem("teams", "person.3", "فرق العمل", "Teams", "Équipes", .teams),
            SFMSectionItem(page: "clients", "repeat", "العملاء والاشتراكات", "Clients and subscriptions", "Clients et abonnements"),
            SFMSectionItem(page: "offers", "rectangle.on.rectangle", "العروض الاستثمارية", "Investment offers", "Offres d’investissement"),
            SFMSectionItem(page: "companies", "building.2", "شركاتي وإضافة شركة", "My companies", "Mes entreprises"),
        ]),
        SFMSectionGroup(id: "operations", ar: "لوحة الإدارة", en: "Operations", fr: "Gestion", items: [
            SFMSectionItem("customers", "person.2", "العملاء", "Customers", "Clients", .resource("customers")),
            SFMSectionItem("suppliers", "shippingbox", "الموردون", "Suppliers", "Fournisseurs", .resource("suppliers")),
            SFMSectionItem("sales", "cart", "المبيعات", "Sales", "Ventes", .resource("sales")),
            SFMSectionItem("invoices", "doc.text", "الفواتير", "Invoices", "Factures", .resource("invoices")),
            SFMSectionItem("employees", "person.crop.rectangle", "الموظفون", "Employees", "Employés", .resource("employees")),
            SFMSectionItem("operating-expenses", "arrow.up.circle", "المصروفات التشغيلية", "Operating expenses", "Charges d’exploitation", .resource("operating-expenses")),
        ]),
        SFMSectionGroup(id: "work", ar: "إدارة العمل", en: "Work management", fr: "Gestion du travail", items: [
            SFMSectionItem("tasks", "checklist", "مركز المهام", "Tasks center", "Centre des tâches", .resource("tasks")),
            SFMSectionItem("documents", "folder.badge.person.crop", "مركز المستندات", "Documents center", "Centre des documents", .resource("documents")),
            SFMSectionItem("reports", "chart.bar.doc.horizontal", "مركز التقارير", "Reports center", "Centre des rapports", .reports),
            SFMSectionItem("decisions", "scale.3d", "محلل القرارات", "Decision analyzer", "Analyseur de décisions", .decisions),
            SFMSectionItem("assistant", "sparkles", "مساعد الأعمال", "Business assistant", "Assistant d’affaires", .assistant),
        ]),
        SFMSectionGroup(id: "companies", ar: "خدمات للشركات", en: "Business services", fr: "Services aux entreprises", items: [
            SFMSectionItem("c-accounting", "function", "شركات المحاسبة", "Accounting firms", "Cabinets comptables", .companies("accounting")),
            SFMSectionItem("c-feasibility", "doc.text.magnifyingglass", "شركات دراسة الجدوى", "Feasibility firms", "Études de faisabilité", .companies("feasibility")),
            SFMSectionItem("c-consulting", "briefcase", "شركات الاستشارات المالية", "Financial consulting", "Conseil financier", .companies("financial_consulting")),
        ]),
    ]
}

struct SFMSectionLink: View {
    let item: SFMSectionItem

    var body: some View {
        NavigationLink(value: item.destination) { SFMRow(title: item.title, icon: item.icon, showsChevron: true) }
            .buttonStyle(.plain)
    }
}

struct SFMSectionsView: View {
    let product: SFMProduct
    let title: String
    @AppStorage("sfm-language") private var language = "ar"
    @State private var query = ""

    private var groups: [SFMSectionGroup] {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return SectionDirectory.groups(for: product).compactMap { group in
            let items = group.items.filter { $0.matches(text) }
            return items.isEmpty ? nil : SFMSectionGroup(id: group.id, ar: group.ar, en: group.en, fr: group.fr, items: items)
        }
    }

    var body: some View {
        SFMScreen(title: title) {
            if groups.isEmpty {
                Text(sfmText("ما فيه قسم بهذا الاسم.", "No section matches.", "Aucune rubrique ne correspond."))
                    .foregroundStyle(SFMPalette.muted)
            }
            ForEach(groups) { group in
                VStack(alignment: .leading, spacing: 10) {
                    SFMHeading(text: group.title)
                    SFMRowGroup(items: group.items) { SFMSectionLink(item: $0) }
                }
            }
        }
        .searchable(text: $query, prompt: sfmText("ابحث عن أي قسم", "Search sections", "Rechercher une rubrique"))
        .id(language)
    }
}
