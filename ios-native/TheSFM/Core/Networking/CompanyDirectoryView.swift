import SwiftUI

private struct CompanyListing: Decodable, Identifiable {
    let id: String
    let company_name: String
    let short_description: String?
    let country: String?
    let city: String?
    let website_url: String?

    var place: String { [city, country].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ") }
    var website: URL? {
        guard let website_url, let url = URL(string: website_url), url.scheme == "https", url.host != nil else { return nil }
        return url
    }
}

private struct CompanyListingPage: Decodable {
    let ok: Bool
    let items: [CompanyListing]
}

/// Approved companies from the website directory. Nothing is filled in when it is empty.
struct CompanyDirectoryView: View {
    @State private var category: String
    @AppStorage("sfm-language") private var language = "ar"
    @State private var companies: [CompanyListing] = []
    @State private var query = ""
    @State private var isLoading = false
    @State private var failed = false

    init(category: String) { _category = State(initialValue: category) }

    private var categories: [(id: String, title: String)] {
        [
            ("investment", sfmText("استثمار", "Investment", "Investissement")),
            ("trading", sfmText("تداول", "Trading", "Trading")),
            ("accounting", sfmText("محاسبة", "Accounting", "Comptabilité")),
            ("feasibility", sfmText("دراسة جدوى", "Feasibility", "Faisabilité")),
            ("financial_consulting", sfmText("استشارات مالية", "Consulting", "Conseil")),
        ]
    }

    private var matches: [CompanyListing] {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return companies }
        return companies.filter { company in
            [company.company_name, company.short_description ?? "", company.place].contains { $0.localizedCaseInsensitiveContains(text) }
        }
    }

    var body: some View {
        SFMScreen(title: sfmText("الشركات والخدمات", "Companies and services", "Entreprises et services")) {
            SFMChips(options: categories, selection: $category)
            if isLoading {
                ProgressView().frame(maxWidth: .infinity)
            } else if failed {
                SFMNotice(
                    title: sfmText("تعذر تحميل الشركات", "Could not load companies", "Impossible de charger les entreprises"),
                    message: sfmText("تحقق من الاتصال ثم أعد المحاولة.", "Check your connection and retry.", "Vérifiez votre connexion et réessayez."),
                    retry: { Task { await load() } }
                )
            } else if matches.isEmpty {
                Text(sfmText("ما فيه شركات مسجلة هنا حالياً.", "No companies are listed here yet.", "Aucune entreprise répertoriée pour le moment."))
                    .foregroundStyle(SFMPalette.muted)
            }
            ForEach(matches) { company in
                SFMPanel {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(company.company_name).font(.headline)
                        if !company.place.isEmpty { Text(company.place).font(.footnote).foregroundStyle(SFMPalette.muted) }
                        if let summary = company.short_description, !summary.isEmpty { Text(summary).font(.subheadline) }
                        if let website = company.website {
                            Link(sfmText("موقع الشركة", "Company website", "Site de l’entreprise"), destination: website)
                                .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
                        }
                    }
                }
            }
        }
        .searchable(text: $query, prompt: sfmText("ابحث عن شركة", "Search companies", "Rechercher une entreprise"))
        .task(id: category) { await load() }
        .refreshable { await load() }
    }

    @MainActor private func load() async {
        isLoading = true
        failed = false
        companies = []
        do {
            let page: CompanyListingPage = try await APIClient.shared.get("/api/company-listings?category=\(category)")
            guard !Task.isCancelled else { return }
            companies = page.items
            failed = !page.ok
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
        }
        isLoading = false
    }
}
