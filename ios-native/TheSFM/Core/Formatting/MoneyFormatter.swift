import Foundation

enum MoneyFormatter {
    static func locale(_ language: String) -> Locale {
        Locale(identifier: language == "fr" ? "fr_FR@numbers=latn" :
               language == "en" ? "en_US@numbers=latn" : "ar_KW@numbers=latn")
    }

    static func format(_ amount: Decimal, currencyCode: String = "KWD", language: String = "ar") -> String {
        guard !amount.isNaN else { return "—" }
        let formatter = NumberFormatter()
        formatter.locale = locale(language)
        formatter.numberStyle = .currency
        formatter.currencyCode = currencyCode.uppercased()
        // Foundation uses the currency's minor unit, including BHD, JPY and KWD.
        return formatter.string(from: NSDecimalNumber(decimal: amount)) ?? "\(amount) \(currencyCode)"
    }

    static func number(_ value: Double, language: String, digits: ClosedRange<Int> = 0...6) -> String {
        guard value.isFinite else { return "—" }
        return value.formatted(.number.locale(locale(language)).precision(.fractionLength(digits)))
    }

    static func latinDigits(_ text: String) -> String {
        var result = ""
        for scalar in text.unicodeScalars {
            switch scalar.value {
            case 0x0660...0x0669: result += String(scalar.value - 0x0660)
            case 0x06F0...0x06F9: result += String(scalar.value - 0x06F0)
            default: result.unicodeScalars.append(scalar)
            }
        }
        return result
    }

    static func verificationDigits(_ text: String) -> String {
        String(latinDigits(text).filter { $0.isASCII && $0.isNumber }.prefix(6))
    }

    // Accept a decimal keypad's dot, Arabic decimal mark or French comma.
    // Only strip grouping when complete groups of three are present.
    static func parse(_ text: String, language: String) -> Double? {
        var value = latinDigits(text).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty, value.count <= 128 else { return nil }
        value = value.replacingOccurrences(of: "٫", with: ".")
        if value.contains("٬") {
            guard value.range(of: #"^[0-9]{1,3}(٬[0-9]{3})+(\.[0-9]+)?$"#, options: .regularExpression) != nil else { return nil }
            value = value.replacingOccurrences(of: "٬", with: "")
        }
        if language == "fr" {
            if value.contains(",") && value.contains(".") { return nil }
            value = value.replacingOccurrences(of: ",", with: ".")
            if value.range(of: #"^[0-9]{1,3}([ \u00a0\u202f][0-9]{3})+(\.[0-9]+)?$"#, options: .regularExpression) != nil {
                value.removeAll(where: { $0.isWhitespace })
            }
        } else if value.contains(",") {
            guard value.range(of: #"^[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$"#, options: .regularExpression) != nil else { return nil }
            value = value.replacingOccurrences(of: ",", with: "")
        }
        guard value.range(of: #"^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$"#, options: .regularExpression) != nil,
              let number = Double(value), number.isFinite else { return nil }
        return number
    }
}
