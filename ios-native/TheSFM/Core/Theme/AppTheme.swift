import SwiftUI
import UIKit

enum AppTheme {
    enum Colors {
        static let background = SFMPalette.ground
        static let surface = SFMPalette.surface
        static let elevatedSurface = SFMPalette.raised
        static let accent = Color(red: 0.10, green: 0.82, blue: 0.82)
        static let accentBlue = Color(red: 0.12, green: 0.58, blue: 1.00)
        static let textPrimary = SFMPalette.text
        static let textSecondary = SFMPalette.muted
        static let border = SFMPalette.line
    }

    enum Radius {
        static let card: CGFloat = 24
        static let button: CGFloat = 18
    }

    static var heroGradient: LinearGradient {
        LinearGradient(
            colors: [Colors.surface, Colors.elevatedSurface.opacity(0.95)],
            startPoint: .topTrailing,
            endPoint: .bottomLeading
        )
    }
}

struct SFMCard<Content: View>: View {
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        content
            .padding(20)
            .background(AppTheme.Colors.surface)
            .clipShape(RoundedRectangle(cornerRadius: AppTheme.Radius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: AppTheme.Radius.card, style: .continuous)
                    .stroke(AppTheme.Colors.border, lineWidth: 1)
            )
    }
}
