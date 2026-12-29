import SwiftUI
import UIKit

/// The three phone products share one design. Only the accent changes.
enum SFMProduct: String {
    case finance, investor, business

    var accent: Color {
        switch self {
        case .finance: return SFMPalette.adaptive(light: 0x087F75, dark: 0x5EEAD4)
        case .investor: return SFMPalette.adaptive(light: 0x0369A1, dark: 0x38BDF8)
        case .business: return SFMPalette.adaptive(light: 0x6D28D9, dark: 0xA78BFA)
        }
    }
}

enum SFMPalette {
    static let ground = adaptive(light: 0xF4F6FA, dark: 0x171C26)
    static let surface = adaptive(light: 0xFFFFFF, dark: 0x1F2632)
    static let raised = adaptive(light: 0xE9EFF5, dark: 0x2A3342)
    static let line = adaptive(light: 0xC6D1DE, dark: 0x414C5F)
    static let divider = adaptive(light: 0xDDE4EC, dark: 0x323C4C)
    static let text = adaptive(light: 0x101828, dark: 0xEAF1FB)
    static let muted = adaptive(light: 0x475569, dark: 0xA8B4CA)
    static let onAccent = adaptive(light: 0xFFFFFF, dark: 0x0B0D12)
    static let rise = adaptive(light: 0x0369A1, dark: 0x7DD3FC)
    static let fall = adaptive(light: 0xB45309, dark: 0xFDBA74)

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
            .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(SFMPalette.line, lineWidth: 1))
    }
}

struct SFMHeading: View {
    let text: String

    var body: some View {
        Text(text).font(.headline).accessibilityAddTraits(.isHeader)
    }
}

struct SFMFigure: View {
    let title: String
    let value: String
    var large = false

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.subheadline).foregroundStyle(SFMPalette.muted)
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
                Image(systemName: icon).foregroundStyle(.tint).frame(width: 26).accessibilityHidden(true)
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
        .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(SFMPalette.line, lineWidth: 1))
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
                            .foregroundStyle(selected ? SFMPalette.onAccent : SFMPalette.text)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 44)
                            .background {
                                let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
                                if selected { shape.fill(.tint) } else { shape.fill(SFMPalette.raised) }
                            }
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
        .frame(maxWidth: .infinity, minHeight: 82)
        .background {
            let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
            if prominent { shape.fill(.tint) } else { shape.fill(SFMPalette.raised) }
        }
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
    /// Applied once around each product so every tab shares colours and theme.
    func sfmProductStyle(_ product: SFMProduct, theme: String) -> some View {
        tint(product.accent)
            .preferredColorScheme(SFMTheme.scheme(theme))
    }

    /// Existing List and Form screens keep native behaviour on the new ground.
    func sfmListGround() -> some View {
        scrollContentBackground(.hidden).background(SFMPalette.ground.ignoresSafeArea())
    }
}

/// One navigation stack per tab. Pushed values resolve through the app's own map.
struct SFMTabStack<Root: View, Destination: View>: View {
    @ViewBuilder let root: () -> Root
    @ViewBuilder let destination: (SFMDestination) -> Destination

    var body: some View {
        NavigationStack {
            root()
                .toolbarBackground(SFMPalette.surface, for: .tabBar)
                .navigationDestination(for: SFMDestination.self) { destination($0) }
        }
    }
}
