import SwiftUI
import UIKit

/// Draws a page's own lines as an A4 PDF on the device and opens the share sheet.
struct SFMPageDocumentButton: View {
    let document: SFMPageDocument
    @AppStorage("sfm-language") private var language = "ar"
    @State private var file: SharedFile?
    @State private var failed = false

    private struct SharedFile: Identifiable {
        let url: URL
        var id: URL { url }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                file = SFMDocumentFile.write(document, language: language).map(SharedFile.init)
                failed = file == nil
            } label: {
                Label(document.label, systemImage: "square.and.arrow.up")
                    .font(.body.weight(.bold))
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if failed { Text(sfmText("تعذر تجهيز الملف. جرّب مرة ثانية.", "Could not prepare the file. Try again.", "Impossible de préparer le fichier. Réessayez.")).font(.footnote).foregroundStyle(SFMPalette.fall) }
        }
        .sheet(item: $file, onDismiss: SFMDocumentFile.removeAll) { SFMShareSheet(url: $0.url).presentationDetents([.medium, .large]) }
    }
}

private struct SFMShareSheet: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [url], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

@MainActor private enum SFMDocumentFile {
    private static let size = CGSize(width: 595, height: 842)
    private static let linesPerPage = 20
    private static var folder: URL { FileManager.default.temporaryDirectory.appendingPathComponent("sfm-documents", isDirectory: true) }

    static func removeAll() { try? FileManager.default.removeItem(at: folder) }

    static func write(_ document: SFMPageDocument, language: String) -> URL? {
        removeAll()
        let name = String(document.file.filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }.prefix(60))
        let url = folder.appendingPathComponent((name.isEmpty ? "sfm" : name) + ".pdf"), data = NSMutableData()
        var box = CGRect(origin: .zero, size: size)
        guard let consumer = CGDataConsumer(data: data), let context = CGContext(consumer: consumer, mediaBox: &box, nil) else { return nil }
        let pages = stride(from: 0, to: max(1, document.lines.count), by: linesPerPage).map { Array(document.lines.dropFirst($0).prefix(linesPerPage)) }
        for (index, lines) in pages.enumerated() {
            let sheet = SFMDocumentSheet(document: document, lines: lines, isFirst: index == 0, isLast: index == pages.count - 1)
                .frame(width: size.width, height: size.height)
                .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
                .environment(\.locale, MoneyFormatter.locale(language))
                .environment(\.colorScheme, .light)
            ImageRenderer(content: sheet).render { _, draw in
                context.beginPDFPage(nil)
                draw(context)
                context.endPDFPage()
            }
        }
        context.closePDF()
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            return url
        } catch { return nil }
    }
}

private struct SFMDocumentSheet: View {
    let document: SFMPageDocument
    let lines: [SFMPageDocumentLine]
    let isFirst: Bool
    let isLast: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(document.title).font(.system(size: isFirst ? 28 : 16, weight: .bold))
            if isFirst, let subtitle = document.subtitle { Text(subtitle).font(.system(size: 16)).foregroundStyle(.gray).padding(.top, 6) }
            Color(white: 0.8).frame(height: 1).padding(.vertical, 20)
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                HStack(alignment: .firstTextBaseline) {
                    Text(line.label).lineLimit(1).minimumScaleFactor(0.6)
                    Spacer(minLength: 16)
                    Text(line.value).monospacedDigit().lineLimit(1)
                }
                .font(.system(size: line.strong == true ? 17 : 14, weight: line.strong == true ? .bold : .regular))
                .padding(.vertical, 6)
            }
            if isLast, let note = document.note {
                Text(note).font(.system(size: 12)).foregroundStyle(.gray).lineLimit(8).padding(.top, 20)
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.black)
        .padding(48)
        .background(.white)
    }
}
