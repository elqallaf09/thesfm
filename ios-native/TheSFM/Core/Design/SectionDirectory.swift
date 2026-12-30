import SwiftUI

/// Every place a section can lead to. Each app maps these to its own views.
enum SFMDestination: Hashable {
    case resource(String)
    case addResource(String)
    case reports
    case calculator(String)
    case companies(String)
    case news(String)
    case marketDirectory
    case calendar
    case screening
    case analystOverview
    case analysis
    case symbol(String, String)
    case teams
    case decisions
    case assistant
    case account
    case sections
}

struct SFMSectionItem: Identifiable {
    let id: String
    let icon: String
    let ar: String
    let en: String
    let fr: String
    /// `nil` means the website has it and this app does not yet.
    let destination: SFMDestination?

    var title: String { sfmText(ar, en, fr) }

    init(_ id: String, _ icon: String, _ ar: String, _ en: String, _ fr: String, _ destination: SFMDestination? = nil) {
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

/// Mirrors the website menu in src/components/navigationConfig.ts.
enum SectionDirectory {
    static func groups(for product: SFMProduct) -> [SFMSectionGroup] {
        switch product {
        case .finance: return finance + [learning, companies, account]
        case .investor: return investor + [learning, companies, account]
        case .business: return business + [learning, companies, account]
        }
    }

    private static let finance: [SFMSectionGroup] = [
        SFMSectionGroup(id: "money", ar: "المال الشخصي", en: "Personal finance", fr: "Finances personnelles", items: [
            SFMSectionItem("month-close", "calendar", "إقفال الشهر", "Month close", "Clôture mensuelle"),
            SFMSectionItem("income", "arrow.down.circle", "الدخل", "Income", "Revenus", .resource("income")),
            SFMSectionItem("expenses", "cart", "المصاريف", "Expenses", "Dépenses", .resource("expenses")),
            SFMSectionItem("subscriptions", "repeat", "الاشتراكات الشهرية", "Monthly subscriptions", "Abonnements mensuels"),
            SFMSectionItem("debts", "creditcard", "الديون", "Debts", "Dettes", .resource("debts")),
            SFMSectionItem("savings", "banknote", "المدخرات", "Savings", "Épargne", .resource("savings")),
            SFMSectionItem("goals", "target", "الأهداف المالية", "Financial goals", "Objectifs financiers", .resource("goals")),
            SFMSectionItem("holdings", "chart.pie", "الاستثمارات", "Investments", "Investissements", .resource("holdings")),
        ]),
        SFMSectionGroup(id: "intelligence", ar: "الذكاء المالي", en: "Financial intelligence", fr: "Intelligence financière", items: [
            SFMSectionItem("assistant", "sparkles", "مساعدي الذكي", "Smart assistant", "Assistant intelligent", .assistant),
            SFMSectionItem("advisors", "person.3", "المستشارون العشرة", "Ten advisors", "Dix conseillers"),
            SFMSectionItem("simulator", "slider.horizontal.3", "مختبر المحاكاة", "Simulation lab", "Laboratoire de simulation"),
            SFMSectionItem("decisions", "scale.3d", "محلل القرارات", "Decision analyzer", "Analyseur de décisions"),
        ]),
        SFMSectionGroup(id: "giving", ar: "الزكاة والأعمال الخيرية", en: "Zakat and charity", fr: "Zakat et charité", items: giving),
        SFMSectionGroup(id: "work", ar: "إدارة العمل", en: "Work management", fr: "Gestion du travail", items: [
            SFMSectionItem("reports", "chart.bar.doc.horizontal", "مركز التقارير", "Reports center", "Centre des rapports", .reports),
            SFMSectionItem("documents", "folder", "مركز المستندات", "Documents center", "Centre des documents"),
            SFMSectionItem("tasks", "checklist", "مركز المهام", "Tasks center", "Centre des tâches"),
        ]),
        SFMSectionGroup(id: "calculators", ar: "الحاسبات", en: "Calculators", fr: "Calculatrices", items: [
            SFMSectionItem("compound", "chart.line.uptrend.xyaxis", "النمو المركب", "Compound growth", "Croissance composée", .calculator("compound")),
            SFMSectionItem("loan", "percent", "حاسبة القروض", "Loan calculator", "Calculateur de prêt", .calculator("loan")),
        ]),
    ]

    static let giving: [SFMSectionItem] = [
        SFMSectionItem("zakat", "hand.raised", "الزكاة", "Zakat", "Zakat", .calculator("zakat")),
        SFMSectionItem("khums", "building.columns", "الخمس", "Khums", "Khoums"),
        SFMSectionItem("charity", "heart", "الأعمال الخيرية", "Charity", "Œuvres caritatives"),
        SFMSectionItem("charity-projects", "hands.sparkles", "المشاريع الخيرية", "Charity projects", "Projets caritatifs"),
    ]

    private static let investor: [SFMSectionGroup] = [
        SFMSectionGroup(id: "market", ar: "الاستثمار والسوق", en: "Investing and markets", fr: "Investissement et marchés", items: [
            SFMSectionItem("analyst", "sparkles", "المحلل الذكي", "Smart analyst", "Analyste intelligent", .analystOverview),
            SFMSectionItem("directory", "globe", "مركز الأسواق العالمية", "Global markets", "Marchés mondiaux", .marketDirectory),
            SFMSectionItem("holdings", "chart.pie", "الاستثمارات", "Investments", "Investissements", .resource("holdings")),
            SFMSectionItem("advisors", "person.3", "المستشارون العشرة", "Ten advisors", "Dix conseillers"),
            SFMSectionItem("simulator", "slider.horizontal.3", "مختبر المحاكاة", "Simulation lab", "Laboratoire de simulation"),
            SFMSectionItem("sfmer", "bubble.left.and.bubble.right", "SFMer", "SFMer", "SFMer"),
            SFMSectionItem("real-estate", "building.2", "مركز السوق العقاري", "Real estate market", "Marché immobilier"),
        ]),
        SFMSectionGroup(id: "forecast", ar: "محركات التوقعات", en: "Forecast engines", fr: "Moteurs de prévision", items: [
            SFMSectionItem("gold", "circle.hexagongrid", "محرك توقعات الذهب", "Gold forecast engine", "Moteur de prévision de l’or"),
            SFMSectionItem("oil", "drop", "محرك توقعات النفط", "Oil forecast engine", "Moteur de prévision du pétrole"),
        ]),
        SFMSectionGroup(id: "news", ar: "أخبار الأسواق", en: "Market news", fr: "Actualités des marchés", items: [
            SFMSectionItem("news-regions", "map", "الأسواق والمناطق", "Markets and regions", "Marchés et régions", .news("regions")),
            SFMSectionItem("news-ipo", "bell.badge", "الاكتتابات", "IPOs", "Introductions en bourse", .news("ipo")),
            SFMSectionItem("news-sectors", "square.grid.2x2", "القطاعات والاستراتيجيات", "Sectors and strategies", "Secteurs et stratégies", .news("sectors")),
        ]),
        SFMSectionGroup(id: "follow", ar: "المتابعة", en: "Follow", fr: "Suivi", items: [
            SFMSectionItem("watchlist", "eye", "قائمة المتابعة", "Watchlist", "Liste de suivi", .resource("watchlist")),
            SFMSectionItem("alerts", "bell", "التنبيهات", "Alerts", "Alertes", .resource("alerts")),
            SFMSectionItem("calendar", "calendar", "التقويم الاقتصادي", "Economic calendar", "Calendrier économique", .calendar),
            SFMSectionItem("sharia", "checkmark.shield", "الأسهم الشرعية", "Shariah stocks", "Actions charia", .screening),
            SFMSectionItem("recommendations", "scope", "التوصيات", "Recommendations", "Recommandations"),
            SFMSectionItem("performance", "chart.xyaxis.line", "أداء الصفقات", "Trade performance", "Performance des transactions"),
        ]),
        SFMSectionGroup(id: "trading", ar: "التداول", en: "Trading", fr: "Trading", items: [
            SFMSectionItem("command", "gauge", "القيادة", "Command", "Commande"),
            SFMSectionItem("scanner", "dot.radiowaves.left.and.right", "ماسح الذكاء", "AI scanner", "Scanner IA"),
        ]),
    ]

    private static let business: [SFMSectionGroup] = [
        SFMSectionGroup(id: "business", ar: "الأعمال والمشاريع", en: "Business and projects", fr: "Entreprise et projets", items: [
            SFMSectionItem("projects", "folder", "مشاريعي", "My projects", "Mes projets", .resource("projects")),
            SFMSectionItem("teams", "person.3", "فرق العمل", "Teams", "Équipes", .teams),
            SFMSectionItem("offers", "rectangle.on.rectangle", "العروض الاستثمارية", "Investment offers", "Offres d’investissement"),
            SFMSectionItem("client-subscriptions", "repeat", "العملاء والاشتراكات", "Clients and subscriptions", "Clients et abonnements"),
            SFMSectionItem("companies-mine", "building.2", "شركاتي", "My companies", "Mes entreprises"),
            SFMSectionItem("company-submit", "plus.rectangle", "إضافة شركة", "Add a company", "Ajouter une entreprise"),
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
            SFMSectionItem("decisions", "scale.3d", "محلل القرارات", "Decision analyzer", "Analyseur de décisions", .decisions),
            SFMSectionItem("reports", "chart.bar.doc.horizontal", "مركز التقارير", "Reports center", "Centre des rapports", .reports),
            SFMSectionItem("documents", "folder.badge.person.crop", "مركز المستندات", "Documents center", "Centre des documents", .resource("documents")),
            SFMSectionItem("tasks", "checklist", "مركز المهام", "Tasks center", "Centre des tâches", .resource("tasks")),
        ]),
        SFMSectionGroup(id: "intelligence", ar: "الذكاء المالي", en: "Financial intelligence", fr: "Intelligence financière", items: [
            SFMSectionItem("assistant", "sparkles", "مساعدي الذكي", "Smart assistant", "Assistant intelligent", .assistant),
            SFMSectionItem("advisors", "person.3.sequence", "المستشارون العشرة", "Ten advisors", "Dix conseillers"),
            SFMSectionItem("simulator", "slider.horizontal.3", "مختبر المحاكاة", "Simulation lab", "Laboratoire de simulation"),
        ]),
    ]

    private static let learning = SFMSectionGroup(id: "learning", ar: "التعلّم والمراجع", en: "Learning", fr: "Apprentissage", items: [
        SFMSectionItem("theories", "book", "النظريات المالية", "Financial theories", "Théories financières"),
        SFMSectionItem("ebooks", "books.vertical", "كتب إلكترونية", "E-books", "Livres numériques"),
    ])

    private static let companies = SFMSectionGroup(id: "companies", ar: "الشركات والخدمات", en: "Companies and services", fr: "Entreprises et services", items: [
        SFMSectionItem("c-investment", "building.columns", "شركات الاستثمار", "Investment firms", "Sociétés d’investissement", .companies("investment")),
        SFMSectionItem("c-trading", "chart.line.uptrend.xyaxis", "شركات التداول", "Trading companies", "Sociétés de trading", .companies("trading")),
        SFMSectionItem("c-accounting", "function", "شركات المحاسبة", "Accounting firms", "Cabinets comptables", .companies("accounting")),
        SFMSectionItem("c-feasibility", "doc.text.magnifyingglass", "شركات دراسة الجدوى", "Feasibility firms", "Études de faisabilité", .companies("feasibility")),
        SFMSectionItem("c-consulting", "briefcase", "شركات الاستشارات المالية", "Financial consulting", "Conseil financier", .companies("financial_consulting")),
    ])

    private static let account = SFMSectionGroup(id: "account", ar: "الحساب", en: "Account", fr: "Compte", items: [
        SFMSectionItem("account", "person.crop.circle", "حسابي", "My account", "Mon compte", .account),
        SFMSectionItem("integrations", "link", "التكاملات", "Integrations", "Intégrations"),
    ])
}

struct SFMSectionLink: View {
    let item: SFMSectionItem

    var body: some View {
        if let destination = item.destination {
            NavigationLink(value: destination) { SFMRow(title: item.title, icon: item.icon, showsChevron: true) }
                .buttonStyle(.plain)
        } else {
            SFMRow(title: item.title, icon: item.icon, badge: sfmText("قريباً", "Soon", "Bientôt"))
                .opacity(0.7)
                .accessibilityElement(children: .combine)
        }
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
