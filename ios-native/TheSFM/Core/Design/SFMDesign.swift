import SwiftUI
import UIKit

/// The three phone products share one design, one accent and one ground.
enum SFMProduct: String {
    case finance, investor, business
}

enum SFMPalette {
    static let ground = adaptive(light: 0xF4F6FA, dark: 0x171C26)
    static let surface = adaptive(light: 0xFFFFFF, dark: 0x1F2632)
    static let raised = adaptive(light: 0xE9EFF5, dark: 0x2A3342)
    static let line = adaptive(light: 0xC6D1DE, dark: 0x414C5F)
    static let divider = adaptive(light: 0xDDE4EC, dark: 0x323C4C)
    static let text = adaptive(light: 0x101828, dark: 0xEAF1FB)
    static let muted = adaptive(light: 0x475569, dark: 0xA8B4CA)
    static let accent = adaptive(light: 0x4F46E5, dark: 0x8B93FA)
    /// The one panel a screen is about, and quiet accent-tinted icon tiles.
    static let hero = adaptive(light: 0x312E81, dark: 0x2B2A6B)
    static let heroText = adaptive(light: 0xC7D2FE, dark: 0xC7D2FE)
    /// Quiet bars beside the one that matters.
    static let bar = adaptive(light: 0xC7D2FE, dark: 0x414C8F)
    static let soft = adaptive(light: 0xEEF0FF, dark: 0x2A2F55)
    static let onAccent = adaptive(light: 0xFFFFFF, dark: 0x0B1130)
    static let rise = adaptive(light: 0x0369A1, dark: 0x7DD3FC)
    static let fall = adaptive(light: 0xB45309, dark: 0xFDBA74)
    static let warningText = adaptive(light: 0x8A4B0F, dark: 0xE9B65B)
    static let warningGround = adaptive(light: 0xFFF4DE, dark: 0x33270F)

    static func adaptive(light: UInt32, dark: UInt32) -> Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? color(dark) : color(light) })
    }

    private static func color(_ hex: UInt32) -> UIColor {
        UIColor(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}

enum SFMTheme {
    static func scheme(_ value: String) -> ColorScheme? {
        value == "system" ? nil : value == "light" ? .light : .dark
    }
}

/// Scrolling screen used by every redesigned tab.
struct SFMScreen<Content: View>: View {
    let title: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) { content() }
                .padding(20)
                .frame(maxWidth: 680, alignment: .leading)
                .frame(maxWidth: .infinity)
        }
        .foregroundStyle(SFMPalette.text)
        .background(SFMPalette.ground.ignoresSafeArea())
        .navigationTitle(title)
    }
}

struct SFMPanel<Content: View>: View {
    var padding: CGFloat = 18
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .sfmCard()
    }
}

struct SFMHeading: View {
    let text: String

    var body: some View {
        Text(text).font(.title3.weight(.bold)).accessibilityAddTraits(.isHeader)
    }
}

struct SFMFigure: View {
    let title: String
    let value: String
    var large = false
    var onHero = false

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.subheadline).foregroundStyle(onHero ? SFMPalette.heroText : SFMPalette.muted)
            Text(value)
                .font(large ? .largeTitle.weight(.bold) : .headline)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct SFMRow: View {
    let title: String
    var detail: String?
    var value: String?
    var valueColor: Color = SFMPalette.text
    var icon: String?
    var badge: String?
    var showsChevron = false

    var body: some View {
        HStack(spacing: 12) {
            if let icon {
                SFMIconTile(icon: icon, size: 38)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.medium)).multilineTextAlignment(.leading)
                if let detail { Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted).multilineTextAlignment(.leading) }
            }
            Spacer(minLength: 8)
            if let badge {
                Text(badge).font(.caption.weight(.semibold)).foregroundStyle(SFMPalette.muted)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(SFMPalette.raised, in: Capsule())
            }
            if let value { Text(value).font(.body.weight(.semibold).monospacedDigit()).foregroundStyle(valueColor) }
            if showsChevron {
                Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(SFMPalette.muted).accessibilityHidden(true)
            }
        }
        .frame(minHeight: 50)
        .padding(.vertical, 3)
        .contentShape(Rectangle())
    }
}

/// Rows in one bordered card with dividers between them.
struct SFMRowGroup<Item: Identifiable, Row: View>: View {
    let items: [Item]
    @ViewBuilder let row: (Item) -> Row

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                row(item)
                if index < items.count - 1 { SFMPalette.divider.frame(height: 1) }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .sfmCard()
    }
}

struct SFMChips: View {
    let options: [(id: String, title: String)]
    @Binding var selection: String

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(options, id: \.id) { option in
                    let selected = option.id == selection
                    Button { selection = option.id } label: {
                        Text(option.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(selected ? SFMPalette.ground : SFMPalette.text)
                            .padding(.horizontal, 16)
                            .frame(minHeight: 44)
                            .background(selected ? SFMPalette.text : SFMPalette.surface, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
        }
    }
}

struct SFMTile: View {
    let title: String
    let icon: String
    var prominent = false

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: icon).font(.title3.weight(.semibold)).accessibilityHidden(true)
            Text(title).font(.footnote.weight(.semibold)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.8)
        }
        .foregroundStyle(prominent ? SFMPalette.onAccent : SFMPalette.text)
        .padding(8)
        .frame(maxWidth: .infinity, minHeight: 86)
        .background(prominent ? SFMPalette.accent : SFMPalette.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: .black.opacity(0.05), radius: 10, y: 4)
    }
}

/// A tool with one line saying what it gives you.
struct SFMToolCard: View {
    let title: String
    let detail: String
    let icon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SFMIconTile(icon: icon, size: 42)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8)
                Text(detail).font(.footnote).foregroundStyle(SFMPalette.muted).lineLimit(2)
            }
            .multilineTextAlignment(.leading)
        }
        .foregroundStyle(SFMPalette.text)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .sfmCard()
        .accessibilityElement(children: .combine)
    }
}

struct SFMIconTile: View {
    let icon: String
    var size: CGFloat = 44

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: size * 0.42, weight: .semibold))
            .foregroundStyle(SFMPalette.accent)
            .frame(width: size, height: size)
            .background(SFMPalette.soft, in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// The brand-coloured panel at the top of a screen. Everything inside is light.
struct SFMHero<Content: View>: View {
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .foregroundStyle(.white)
            .padding(22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(SFMPalette.hero, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            .shadow(color: SFMPalette.hero.opacity(0.25), radius: 16, y: 8)
    }
}

struct SFMNotice: View {
    let title: String
    let message: String
    let retry: (() -> Void)?

    var body: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 10) {
                Label(title, systemImage: "wifi.exclamationmark").font(.headline)
                Text(message).font(.subheadline).foregroundStyle(SFMPalette.muted)
                if let retry {
                    Button(sfmText("إعادة المحاولة", "Retry", "Réessayer"), action: retry)
                        .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
                }
            }
        }
    }
}

extension View {
    func sfmCard() -> some View {
        background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .shadow(color: .black.opacity(0.05), radius: 12, y: 4)
    }

    /// Existing List and Form screens keep native behaviour on the shared ground.
    /// Their rows take `SFMPalette.surface` where they are declared.
    func sfmListGround() -> some View {
        scrollContentBackground(.hidden).background(SFMPalette.ground.ignoresSafeArea())
    }
}

private struct SFMOpenKey: EnvironmentKey {
    static let defaultValue: (SFMDestination) -> Void = { _ in }
}

extension EnvironmentValues {
    /// Opens a screen in the current tab without a tap on a link.
    var sfmOpen: (SFMDestination) -> Void {
        get { self[SFMOpenKey.self] }
        set { self[SFMOpenKey.self] = newValue }
    }
}

/// One navigation stack per tab. Pushed values resolve through the app's own map.
/// A tab that is opened from elsewhere, such as a widget, passes its own path.
struct SFMTabStack<Root: View, Destination: View>: View {
    private let given: Binding<[SFMDestination]>?
    private let root: () -> Root
    private let destination: (SFMDestination) -> Destination
    @State private var own: [SFMDestination] = []

    init(path: Binding<[SFMDestination]>? = nil, @ViewBuilder root: @escaping () -> Root, @ViewBuilder destination: @escaping (SFMDestination) -> Destination) {
        given = path
        self.root = root
        self.destination = destination
    }

    var body: some View {
        let path = given ?? $own
        NavigationStack(path: path) {
            root()
                .toolbarBackground(SFMPalette.surface, for: .tabBar)
                .navigationDestination(for: SFMDestination.self) { destination($0) }
        }
        .environment(\.sfmOpen) { path.wrappedValue.append($0) }
    }
}
