import Foundation

@main
struct NativePolicyTests {
    static func main() {
        var state = ProtectionState()
        let first = state.revision
        precondition(state.permits(first))
        state.lock()
        precondition(!state.permits(first))
        let canceled = state.startUnlock()!
        precondition(state.startUnlock() == nil)
        state.lock() // Transient inactive notification during authentication.
        precondition(state.finishUnlock(canceled, success: false))
        precondition(state.locked)
        let late = state.startUnlock()!
        state.reset(locked: true) // Background during authentication.
        precondition(!state.finishUnlock(late, success: true))
        precondition(state.locked)
        let fresh = state.startUnlock()!
        precondition(state.finishUnlock(fresh, success: true))
        precondition(!state.permits(first))
        let second = state.revision
        precondition(state.permits(second))
        state.lock()
        let previousOwner = state.startUnlock()!
        state.reset() // Sign-out or MFA transition.
        precondition(!state.finishUnlock(previousOwner, success: true))
        precondition(!state.permits(second))
        precondition(state.startUnlock() == nil)

        precondition(SignInIdentifier.email(for: " Name.One ") == "name.one@smart-finance.local")
        precondition(SignInIdentifier.email(for: "Me@Example.com ") == "me@example.com")
        precondition(SignInIdentifier.email(for: "  ").isEmpty)
        precondition(SignInIdentifier.displayName("abbas@smart-finance.local") == "abbas")
        precondition(SignInIdentifier.displayName("a@b.com") == "a@b.com")

        precondition(MoneyFormatter.verificationDigits("٠١٢٣٤٥") == "012345")
        precondition(MoneyFormatter.verificationDigits("۱۲٣4۵6") == "123456")
        precondition(MoneyFormatter.verificationDigits("Ⅲ²") == "")
        for (text, language, expected) in [
            ("١٬٢٣٤٫٥٦٧", "ar", 1234.567), ("۱۲.۵", "ar", 12.5),
            ("1,234.567", "en", 1234.567), ("1\u{202f}234,5", "fr", 1234.5),
            ("0,001", "fr", 0.001), ("٠", "ar", 0.0)
        ] {
            precondition(MoneyFormatter.parse(text, language: language) == expected, text)
        }
        for invalid in ["", "NaN", "Inf", "1e9", "-1", "١٫٢٫٣", "١٬٢٣", "1,23", "1,234.5.6"] {
            precondition(MoneyFormatter.parse(invalid, language: "ar") == nil, invalid)
        }
        for language in ["ar", "en", "fr"] {
            for (code, digits) in [("KWD", "1234"), ("BHD", "1234"), ("USD", "123"), ("JPY", "1")] {
                let rendered = MoneyFormatter.format(Decimal(string: "1.234", locale: Locale(identifier: "en_US_POSIX"))!,
                                                     currencyCode: code, language: language)
                precondition(String(rendered.filter { $0.isNumber }) == digits, "\(language) \(code) \(rendered)")
            }
        }
        // The sample holds every kind of block the website can send, and one it cannot yet.
        let sample = FileManager.default.contents(atPath: CommandLine.arguments[1])!
        let blocks = try! JSONDecoder().decode(SFMPageAnswer.self, from: sample).screen!.blocks
        precondition(blocks.count == 28)
        precondition(blocks.filter { if case .unknown = $0 { return true } else { return false } }.count == 1)
        precondition(SFMPage.outside("https://wa.me/965") != nil && SFMPage.outside("http://wa.me") == nil && SFMPage.outside("tel:1") == nil)
        precondition(SFMPage.path("asset", params: ["symbol": "BTC+USD", "name": "a&b"], language: "ar") == "/api/mobile/pages/asset?name=a%26b&symbol=BTC%2BUSD&lang=ar")
        precondition(SFMPage.dial("96599991234")?.absoluteString == "tel:+96599991234" && SFMPage.dial("*21#") == nil && SFMPage.dial("112") == nil)

        // Receipts, as the camera reads them.
        let cafe = SFMReceipt(lines: ["CAFE 21 KUWAIT", "31/12/2026 10:45", "Tel 2222.3333", "Latte 2 x 1.750 3.500", "Subtotal 4.750", "Discount 0.500", "TOTAL KD 4.250", "Cash 5.000", "Change 0.750"])
        precondition(cafe.name == "CAFE KUWAIT" && cafe.amounts == ["4.25", "3.5", "1.75"], "\(cafe)")
        precondition(cafe.words == "CAFE KUWAIT 4.25")
        let arabic = SFMReceipt(lines: ["جمعية المثال", "خبز ٠٫١٠٠", "المجموع ١٬٢٥٠٫٥٠٠ د.ك"])
        precondition(arabic.name == "جمعية المثال" && arabic.amounts == ["1250.5", "0.1"], "\(arabic)")
        precondition(SFMReceipt(lines: ["12.05.2026", "15.00%", "10:45"]).amounts.isEmpty)
        print("Native protection, MFA, amount parsing and currency checks passed")
    }
}
