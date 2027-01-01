import Foundation

/// Screens the website describes as data (src/lib/mobile/pageContract.ts). The
/// text and figures arrive finished, in the reader's language.
struct SFMPage: Decodable {
    let title: String
    let message: String?
    var add: SFMPageAdd?
    var done: Bool?
    /// The one figure this app keeps for its Home Screen widget.
    var widget: SFMPageWidget?
    let blocks: [SFMPageBlock]
}

struct SFMPageWidget: Decodable {
    let title: String
    let value: String
    let detail: String?
}

enum SFMPageTone: String, Decodable {
    case rise, fall, muted
}

struct SFMPageLink: Decodable, Hashable {
    let page: String
    let params: [String: String]?
}

struct SFMPageAdd: Decodable {
    let label: String
    let link: SFMPageLink
}

struct SFMPageAction: Decodable {
    let action: String
    let id: String?
    let label: String
    let destructive: Bool?
    let confirm: String?
    let prompt: String?
}

struct SFMPageFigure: Decodable {
    let label: String
    let value: String
    let detail: String?
    let tone: SFMPageTone?
}

struct SFMPageBadge: Decodable { let label: String; let tone: SFMPageTone? }

struct SFMPageProgress: Decodable { let share: Double; let start: String; let end: String }

/// Opens an outside address, such as a WhatsApp message, in its own app.
struct SFMPageOutside: Decodable {
    let label: String
    let url: String

    var address: URL? { SFMPage.outside(url) }
}

struct SFMPageRow: Decodable {
    let id: String
    let title: String
    let detail: String?
    let value: String?
    let valueDetail: String?
    let tone: SFMPageTone?
    let link: SFMPageLink?
    let url: String?
    let logo: String?
    let symbol: String?
    let icon: String?
    let badge: SFMPageBadge?
    let share: Double?
    let mark: Double?
    let progress: SFMPageProgress?
    let spark: [Double]?
    let button: SFMPageOutside?
    let actions: [SFMPageAction]?

    var website: URL? { SFMPage.outside(url) }
}

struct SFMPageBar: Decodable {
    let label: String
    let value: String
    let share: Double
    let tone: SFMPageTone?
}

struct SFMPageMore: Decodable { let label: String; let link: SFMPageLink }

struct SFMPageSignal: Decodable {
    let id: String
    let symbol: String
    let side: String
    let sideLabel: String
    let confidence: String
    let price: String
    let target: String
    let targetChange: String
    let stop: String
    let stopChange: String
    let position: Double
    let reasons: [String]
    let action: SFMPageAction?
    let name: String?
    let logo: String?
    let more: SFMPageMore?
}

struct SFMPageOption: Decodable {
    let value: String
    let label: String
    var icon: String?
}

struct SFMPageField: Decodable {
    let key: String
    let label: String
    let type: String
    let value: String?
    let placeholder: String?
    let required: Bool?
    let options: [SFMPageOption]?
}

struct SFMPageForm: Decodable {
    var search: Bool?
    let title: String?
    let note: String?
    let method: String
    let action: String?
    let id: String?
    let submit: String
    let confirm: String?
    let fields: [SFMPageField]
}

struct SFMPagePoint: Decodable {
    let date: String
    let label: String
    let value: Double
    let text: String
}

struct SFMPageRange: Decodable {
    let days: Int
    let label: String
}

struct SFMPageText: Decodable { let title: String?; let body: String; let muted: Bool?; var warning: Bool? }
struct SFMPageSplitPart: Decodable { let label: String; let amount: String; let value: String; let share: Double }
struct SFMPageSplit: Decodable { let title: String?; let items: [SFMPageSplitPart] }
struct SFMPageCompareLine: Decodable { let label: String; let value: String; let tone: SFMPageTone?; let points: [Double] }
struct SFMPageCompare: Decodable { let title: String?; let note: String?; let start: String; let end: String; let lines: [SFMPageCompareLine] }
struct SFMPageHeadline: Decodable { let label: String; let value: String; let detail: String?; let tone: SFMPageTone?; let share: Double? }
struct SFMPageAsset: Decodable { let symbol: String; let name: String; let logo: String; let price: String; let change: String?; let detail: String?; let tone: SFMPageTone? }
struct SFMPageMark: Decodable { let value: Double; let text: String }
struct SFMPageChart: Decodable { let title: String?; let points: [SFMPagePoint]; let ranges: [SFMPageRange]; let mark: SFMPageMark? }
struct SFMPageFigures: Decodable { let title: String?; let note: String?; let items: [SFMPageFigure] }
struct SFMPageRows: Decodable { let title: String?; let note: String?; let empty: String?; let total: String?; let items: [SFMPageRow] }
struct SFMPageSegment: Decodable { let label: String; let value: String; let share: Double }
struct SFMPageStat: Decodable { let label: String; let value: String }
struct SFMPageTile: Decodable { let label: String; let icon: String; let link: SFMPageLink }
struct SFMPageTiles: Decodable { let title: String?; let items: [SFMPageTile] }
struct SFMPageHero: Decodable { let label: String; let value: String; let change: String?; let changeTone: SFMPageTone?; let changeLabel: String?; let detail: String?; let segments: [SFMPageSegment]?; let share: Double?; let stats: [SFMPageStat]?; let points: [Double]? }
struct SFMPageBalancePart: Decodable { let label: String; let value: String; let share: Double }
struct SFMPageBalance: Decodable { let title: String?; let items: [SFMPageBalancePart] }
struct SFMPageSwitch: Decodable { let label: String; let detail: String?; let on: Bool; let action: SFMPageAction }
struct SFMPageChips: Decodable { let menu: String?; let grid: Bool?; let param: String; let value: String; let options: [SFMPageOption] }
struct SFMPageButton: Decodable { let label: String; let primary: Bool?; let link: SFMPageLink?; let action: SFMPageAction?; let url: String? }
struct SFMPageButtons: Decodable { let items: [SFMPageButton] }
struct SFMPageBars: Decodable { let title: String?; let items: [SFMPageBar] }
struct SFMPageSignals: Decodable { let title: String?; let empty: String?; let items: [SFMPageSignal] }

struct SFMPageColumn: Decodable { let label: String; let value: String?; let shares: [Double] }
struct SFMPageColumns: Decodable { let title: String?; let series: [String]?; let items: [SFMPageColumn] }
struct SFMPageQuick: Decodable { let placeholder: String; let value: String?; let submit: String; let page: String; let param: String; let clear: [String]?; var scan: String? }
struct SFMPageStepper: Decodable { let label: String; let text: String; let detail: String?; let value: Double; let step: Double; let param: String }
struct SFMPageTableRow: Decodable { let label: String; let cells: [String]; let best: Int? }
struct SFMPageTable: Decodable { let title: String?; let note: String?; let columns: [String]; let rows: [SFMPageTableRow] }
struct SFMPageSpoken: Decodable { let label: String; let text: String }
struct SFMPageListen: Decodable { let title: String; let parts: [SFMPageSpoken] }
struct SFMPageCall: Decodable { let label: String; let phone: String }
struct SFMPageReminder: Decodable { let id: String; let title: String; let body: String; let at: String }
struct SFMPageReminders: Decodable { let id: String; let label: String; let detail: String?; let items: [SFMPageReminder] }
struct SFMPageDocumentLine: Decodable { let label: String; let value: String; let strong: Bool? }
struct SFMPageDocument: Decodable { let label: String; let file: String; let title: String; let subtitle: String?; let lines: [SFMPageDocumentLine]; let note: String? }

enum SFMPageBlock: Decodable {
    case hero(SFMPageHero)
    case chips(SFMPageChips)
    case buttons(SFMPageButtons)
    case tiles(SFMPageTiles)
    case balance(SFMPageBalance)
    case toggle(SFMPageSwitch)
    case text(SFMPageText)
    case split(SFMPageSplit)
    case compare(SFMPageCompare)
    case headline(SFMPageHeadline)
    case asset(SFMPageAsset)
    case chart(SFMPageChart)
    case figures(SFMPageFigures)
    case rows(SFMPageRows)
    case bars(SFMPageBars)
    case signals(SFMPageSignals)
    case form(SFMPageForm)
    case columns(SFMPageColumns)
    case quick(SFMPageQuick)
    case stepper(SFMPageStepper)
    case table(SFMPageTable)
    case reminders(SFMPageReminders)
    case document(SFMPageDocument)
    case listen(SFMPageListen)
    case call(SFMPageCall)
    /// A kind added to the website after this app was released. It is skipped.
    case unknown

    private enum CodingKeys: String, CodingKey { case kind }

    init(from decoder: Decoder) throws {
        switch try decoder.container(keyedBy: CodingKeys.self).decode(String.self, forKey: .kind) {
        case "hero": self = .hero(try SFMPageHero(from: decoder))
        case "chips": self = .chips(try SFMPageChips(from: decoder))
        case "tiles": self = .tiles(try SFMPageTiles(from: decoder))
        case "buttons": self = .buttons(try SFMPageButtons(from: decoder))
        case "balance": self = .balance(try SFMPageBalance(from: decoder))
        case "switch": self = .toggle(try SFMPageSwitch(from: decoder))
        case "text": self = .text(try SFMPageText(from: decoder))
        case "split": self = .split(try SFMPageSplit(from: decoder))
        case "compare": self = .compare(try SFMPageCompare(from: decoder))
        case "headline": self = .headline(try SFMPageHeadline(from: decoder))
        case "asset": self = .asset(try SFMPageAsset(from: decoder))
        case "chart": self = .chart(try SFMPageChart(from: decoder))
        case "figures": self = .figures(try SFMPageFigures(from: decoder))
        case "rows": self = .rows(try SFMPageRows(from: decoder))
        case "bars": self = .bars(try SFMPageBars(from: decoder))
        case "signals": self = .signals(try SFMPageSignals(from: decoder))
        case "form": self = .form(try SFMPageForm(from: decoder))
        case "columns": self = .columns(try SFMPageColumns(from: decoder))
        case "quick": self = .quick(try SFMPageQuick(from: decoder))
        case "stepper": self = .stepper(try SFMPageStepper(from: decoder))
        case "table": self = .table(try SFMPageTable(from: decoder))
        case "reminders": self = .reminders(try SFMPageReminders(from: decoder))
        case "document": self = .document(try SFMPageDocument(from: decoder))
        case "listen": self = .listen(try SFMPageListen(from: decoder))
        case "call": self = .call(try SFMPageCall(from: decoder))
        default: self = .unknown
        }
    }
}

struct SFMPageAnswer: Decodable {
    let ok: Bool
    let screen: SFMPage?
    let code: String?
    let message: String?
}

/// Why a page did not open, in words the website wrote for the reader.
struct SFMPageProblem: Error {
    let code: String
    let message: String?
}

struct SFMPageRequest: Encodable {
    let action: String
    let id: String?
    let reason: String?
    let values: [String: String]?
}

extension SFMPage {
    /// A number to dial. Anything but 8 to 15 digits is refused, so a page can never dial a service code.
    static func dial(_ phone: String) -> URL? {
        guard (8...15).contains(phone.count), phone.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        return URL(string: "tel:+" + phone)
    }

    /// Only secure addresses ever leave the app.
    static func outside(_ text: String?) -> URL? {
        guard let text, let address = URL(string: text), address.scheme == "https", address.host != nil else { return nil }
        return address
    }

    /// `/api/mobile/pages/{page}` with the page's own parameters.
    static func path(_ page: String, params: [String: String], language: String) -> String {
        var components = URLComponents()
        components.path = "/api/mobile/pages/\(page)"
        components.queryItems = params.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } + [URLQueryItem(name: "lang", value: language)]
        // A plus sign would reach the server as a space.
        components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return components.string ?? "/api/mobile/pages/\(page)"
    }
}
