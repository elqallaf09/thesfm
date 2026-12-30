import SwiftUI

enum TVLanguage: String, CaseIterable, Identifiable {
    case ar, en, fr
    var id: String { rawValue }
    var title: String { self == .ar ? "العربية" : self == .en ? "English" : "Français" }
    var direction: LayoutDirection { self == .ar ? .rightToLeft : .leftToRight }
    /// Prices and times always use Latin digits.
    var locale: Locale { Locale(identifier: self == .ar ? "ar_KW@numbers=latn" : self == .en ? "en_GB" : "fr_FR") }

    func text(_ ar: String, _ en: String, _ fr: String) -> String {
        self == .ar ? ar : self == .en ? en : fr
    }
}

/// The SFM TV colours used by the website's TV screens.
struct TVPalette {
    let ground, panel, raised, line, text, muted, accent, onAccent, rise, riseSoft, fall, fallSoft: Color

    static let light = TVPalette(
        ground: hex(0xF4F0E6), panel: hex(0xFFFEFA), raised: hex(0xE8ECE2), line: hex(0xCBD3C6),
        text: hex(0x17261E), muted: hex(0x4C5D52), accent: hex(0x1D6547), onAccent: hex(0xFFFEFA),
        rise: hex(0x0F6343), riseSoft: hex(0xDDEBE2), fall: hex(0xA81C36), fallSoft: hex(0xF7DFE3)
    )
    static let dark = TVPalette(
        ground: hex(0x0B1512), panel: hex(0x12201C), raised: hex(0x1B2C27), line: hex(0x31443D),
        text: hex(0xF2F6F3), muted: hex(0xA9B8B0), accent: hex(0x6FD3A4), onAccent: hex(0x0B1512),
        rise: hex(0x6FD3A4), riseSoft: hex(0x12392B), fall: hex(0xFF9AA8), fallSoft: hex(0x42202A)
    )

    private static func hex(_ value: UInt32) -> Color {
        Color(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
    }
}

private struct TVPaletteKey: EnvironmentKey { static let defaultValue = TVPalette.light }
private struct TVLanguageKey: EnvironmentKey { static let defaultValue = TVLanguage.ar }

extension EnvironmentValues {
    var tvPalette: TVPalette {
        get { self[TVPaletteKey.self] }
        set { self[TVPaletteKey.self] = newValue }
    }
    var tvLanguage: TVLanguage {
        get { self[TVLanguageKey.self] }
        set { self[TVLanguageKey.self] = newValue }
    }
}

struct TVPanel<Content: View>: View {
    @Environment(\.tvPalette) private var palette
    var padding: CGFloat = 28
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .padding(padding)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(palette.panel, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(palette.line, lineWidth: 1))
    }
}

/// One focus treatment for every control: solid accent while focused.
struct TVButtonStyle: ButtonStyle {
    var selected = false
    var plain = false

    func makeBody(configuration: Configuration) -> some View {
        Surface(label: configuration.label, selected: selected, plain: plain, pressed: configuration.isPressed)
    }

    private struct Surface: View {
        let label: ButtonStyleConfiguration.Label
        let selected: Bool
        let plain: Bool
        let pressed: Bool
        @Environment(\.isFocused) private var isFocused
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.tvPalette) private var palette
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
            label
                .foregroundStyle(isFocused ? palette.onAccent : selected ? palette.accent : palette.text)
                .background(isFocused ? palette.accent : plain ? .clear : palette.panel, in: shape)
                .overlay(shape.stroke(selected ? palette.accent : plain ? .clear : palette.line, lineWidth: selected ? 3 : 1))
                .scaleEffect(isFocused && !reduceMotion ? 1.02 : 1)
                .opacity(isEnabled ? (pressed ? 0.8 : 1) : 0.45)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: isFocused)
        }
    }
}

enum TVFormat {
    private static let threeDigitCurrencies: Set<String> = ["KWD", "BHD", "OMR", "JOD"]

    static func price(_ value: Double?, currency: String?) -> String {
        guard let value else { return "—" }
        let digits = threeDigitCurrencies.contains(currency ?? "") ? 3 : abs(value) < 10 ? 4 : 2
        return value.formatted(.number.precision(.fractionLength(digits)).locale(Locale(identifier: "en_US")))
    }

    static func change(_ value: Double?) -> String {
        guard let value else { return "—" }
        return value.formatted(.number.precision(.fractionLength(2)).sign(strategy: .always(includingZero: false)).locale(Locale(identifier: "en_US"))) + "%"
    }

    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        let fractional = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        return (try? fractional.parse(value)) ?? (try? Date.ISO8601FormatStyle().parse(value))
    }

    /// Kuwait time; the day appears only when it is not today.
    static func clock(_ date: Date?, language: TVLanguage, weekday: Bool = false, now: Date = Date()) -> String {
        guard let date else { return "—" }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = kuwait
        let formatter = DateFormatter()
        formatter.locale = language.locale
        formatter.timeZone = kuwait
        formatter.dateFormat = language == .fr ? "HH:mm" : "h:mm a"
        let time = formatter.string(from: date)
        if calendar.isDate(date, inSameDayAs: now) { return time }
        formatter.dateFormat = weekday ? "EEEE" : "d MMM"
        return "\(formatter.string(from: date)) · \(time)"
    }

    static let kuwait = TimeZone(identifier: "Asia/Kuwait")!
}
