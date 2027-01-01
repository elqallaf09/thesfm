import SwiftUI
import WidgetKit

/// Home and Lock Screen widgets of the Finance and Business apps. They draw the figure
/// the app last saved and open the app; they never sign in or load anything themselves.
private let isFinance = Bundle.main.bundleIdentifier?.hasPrefix("com.thesfm.finance") == true

private struct FigureEntry: TimelineEntry {
    let date: Date
    let figure: SFMWidgetFigure?

    /// A daily allowance is only true on its own day.
    var isCurrent: Bool { figure.map { Calendar.current.isDate($0.saved, inSameDayAs: date) } ?? false }
    func text(_ ar: String, _ en: String, _ fr: String) -> String { figure?.text(ar, en, fr) ?? ar }
}

private struct FigureProvider: TimelineProvider {
    private static let sample = SFMWidgetFigure(title: isFinance ? "تقدر تصرف اليوم" : "لك عند العملاء", value: "0.000", detail: nil, language: "ar", saved: .now)

    func placeholder(in context: Context) -> FigureEntry { FigureEntry(date: .now, figure: Self.sample) }

    func getSnapshot(in context: Context, completion: @escaping (FigureEntry) -> Void) {
        completion(FigureEntry(date: .now, figure: context.isPreview ? Self.sample : SFMWidgetFigure.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FigureEntry>) -> Void) {
        let figure = SFMWidgetFigure.load(), midnight = Calendar.current.startOfDay(for: .now.addingTimeInterval(86_400))
        completion(Timeline(entries: [FigureEntry(date: .now, figure: figure), FigureEntry(date: midnight, figure: figure)], policy: .never))
    }
}

private enum FigureColour {
    static let ground = Color(red: 0x31 / 255, green: 0x2E / 255, blue: 0x81 / 255)
    static let soft = Color(red: 0xC7 / 255, green: 0xD2 / 255, blue: 0xFE / 255)
}

private extension View {
    func figureGround(_ entry: FigureEntry) -> some View {
        environment(\.layoutDirection, (entry.figure?.language ?? "ar") == "ar" ? .rightToLeft : .leftToRight)
            .containerBackground(FigureColour.ground, for: .widget)
    }
}

private struct FigureView: View {
    let entry: FigureEntry
    @Environment(\.widgetFamily) private var family

    private var hint: String {
        entry.figure == nil ? "افتح التطبيق وسجل دخولك" : entry.text("افتح التطبيق لرقم اليوم", "Open the app for today’s figure", "Ouvrez l’app pour le chiffre du jour")
    }

    /// What the customers owe stays useful the next day, with its date beside it.
    private var shown: SFMWidgetFigure? { entry.isCurrent || !isFinance ? entry.figure : nil }

    private var caption: String? {
        guard let shown else { return nil }
        if entry.isCurrent { return shown.detail }
        let locale = Locale(identifier: shown.language == "ar" ? "ar_KW@numbers=latn" : shown.language == "fr" ? "fr_FR" : "en_US")
        return entry.text("رقم يوم ", "As of ", "Au ") + shown.saved.formatted(.dateTime.day().month(.wide).locale(locale))
    }

    var body: some View {
        content.figureGround(entry).widgetURL(URL(string: isFinance ? "thesfm://finance-today" : "thesfm://collect"))
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryInline:
            Label(shown?.value ?? hint, systemImage: isFinance ? "banknote" : "tray.and.arrow.down").privacySensitive()
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                if let shown {
                    Text(shown.title).font(.caption.weight(.semibold)).lineLimit(1)
                    Text(shown.value).font(.headline).lineLimit(1).minimumScaleFactor(0.6).privacySensitive()
                    if let caption { Text(caption).font(.caption).lineLimit(1) }
                } else { Text(hint).font(.caption) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.figure?.title ?? "THE SFM").font(.footnote.weight(.semibold)).foregroundStyle(FigureColour.soft)
                Spacer(minLength: 0)
                if let shown {
                    Text(shown.value).font(.title2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.5).privacySensitive()
                    if let caption { Text(caption).font(.caption).foregroundStyle(FigureColour.soft).lineLimit(2) }
                } else {
                    Text(hint).font(.subheadline.weight(.semibold))
                }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct FigureWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.thesfm.figure", provider: FigureProvider()) { FigureView(entry: $0) }
            .configurationDisplayName(isFinance ? "تقدر تصرف اليوم" : "لك عند العملاء")
            .description(isFinance ? "كم باقي لك تصرف اليوم لين الراتب." : "المبالغ اللي ما اندفعت، وكم فاتورة متأخرة.")
            .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryInline])
    }
}

/// Four categories that open a new expense.
private struct QuickView: View {
    let entry: FigureEntry

    private struct Shortcut: Identifiable {
        let id: String
        let icon: String
        let title: String
    }

    private var shortcuts: [Shortcut] {
        [
            Shortcut(id: "food", icon: "cup.and.saucer", title: entry.text("مطاعم", "Food", "Restos")),
            Shortcut(id: "groceries", icon: "cart", title: entry.text("بقالة", "Groceries", "Courses")),
            Shortcut(id: "transport", icon: "car", title: entry.text("سيارة", "Car", "Voiture")),
            Shortcut(id: "other", icon: "ellipsis", title: entry.text("غيرها", "Other", "Autre")),
        ]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(entry.text("أضف مصروف بضغطة", "Add an expense", "Ajouter une dépense")).font(.subheadline.weight(.semibold)).foregroundStyle(FigureColour.soft)
            HStack(spacing: 10) {
                ForEach(shortcuts) { shortcut in
                    Link(destination: URL(string: "thesfm://expense-add?category=" + shortcut.id)!) {
                        VStack(spacing: 6) {
                            Image(systemName: shortcut.icon).font(.body.weight(.semibold)).frame(height: 22)
                            Text(shortcut.title).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
            }
        }
        .foregroundStyle(.white)
        .figureGround(entry)
    }
}

private struct QuickExpenseWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.thesfm.finance.quick", provider: FigureProvider()) { QuickView(entry: $0) }
            .configurationDisplayName("أضف مصروف بضغطة")
            .description("اختر التصنيف ويفتح لك المصروف جاهز.")
            .supportedFamilies([.systemMedium])
    }
}

#if SFM_FINANCE
@main
struct SFMFinanceWidgets: WidgetBundle {
    var body: some Widget {
        FigureWidget()
        QuickExpenseWidget()
    }
}
#else
@main
struct SFMBusinessWidgets: WidgetBundle {
    var body: some Widget { FigureWidget() }
}
#endif
