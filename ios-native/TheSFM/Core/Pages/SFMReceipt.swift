import Foundation

/// What a photographed receipt says. Nothing here touches the camera, so the rules can be tested alone.
struct SFMReceipt: Equatable {
    /// Written as the website reads them, the likely total first.
    let name: String
    let amounts: [String]

    private static let total = ["المجموع", "الاجمالي", "الإجمالي", "الصافي", "المطلوب", "المبلغ المستحق", "grand total", "total", "net amount", "amount due", "amount paid", "montant"]
    private static let notTotal = ["subtotal", "sub total", "sub-total", "sous-total", "المجموع الفرعي", "change", "الباقي", "cash", "نقد", "discount", "خصم", "tax", "vat", "ضريبة", "qty", "items"]
    // A price has two or three decimals. A date, a clock time, a phone number or a percentage is left out.
    private static let price = try! NSRegularExpression(pattern: #"(?<![\d.,/:\-])(\d{1,3}(?:,\d{3})+\.\d{2,3}|\d{1,6}[.,]\d{2,3})(?![\d/:%\-]|[.,]\d)"#)

    init(lines: [String]) {
        let rows = lines.map { MoneyFormatter.latinDigits($0).replacingOccurrences(of: "٫", with: ".").replacingOccurrences(of: "٬", with: ",") }
        var totals: [Decimal] = [], others: [Decimal] = []
        for row in rows {
            let words = row.lowercased(), found = Self.prices(row)
            guard !Self.notTotal.contains(where: words.contains) else { continue }
            if Self.total.contains(where: words.contains) { totals += found } else { others += found }
        }
        var seen = Set<Decimal>()
        let ordered = (totals.sorted(by: >) + others.sorted(by: >)).filter { $0 > 0 && seen.insert($0).inserted }
        amounts = ordered.prefix(4).map { NSDecimalNumber(decimal: $0).description(withLocale: Locale(identifier: "en_US_POSIX")) }
        // The shop's name is the first line that is mostly letters. Digits in it would be read as the amount.
        let shop = rows.first { row in row.filter(\.isLetter).count >= 3 && row.filter(\.isLetter).count > row.filter(\.isNumber).count * 2 } ?? ""
        name = String(shop.filter { !$0.isNumber }.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(40))
    }

    var words: String { [name, amounts.first ?? ""].filter { !$0.isEmpty }.joined(separator: " ") }

    private static func prices(_ row: String) -> [Decimal] {
        price.matches(in: row, range: NSRange(row.startIndex..., in: row)).compactMap { match in
            guard let range = Range(match.range(at: 1), in: row) else { return nil }
            let text = String(row[range])
            return Decimal(string: text.contains(".") ? text.replacingOccurrences(of: ",", with: "") : text.replacingOccurrences(of: ",", with: "."), locale: Locale(identifier: "en_US_POSIX"))
        }
    }
}
