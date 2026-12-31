import SwiftUI
import Vision
import VisionKit

/// Photographs a receipt and reads it on the phone. The picture is dropped as soon as it is read.
struct SFMReceiptCamera: UIViewControllerRepresentable {
    let done: (SFMReceipt?) -> Void

    static var isAvailable: Bool { VNDocumentCameraViewController.isSupported }

    func makeCoordinator() -> Coordinator { Coordinator(done: done) }
    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let camera = VNDocumentCameraViewController()
        camera.delegate = context.coordinator
        return camera
    }
    func updateUIViewController(_ camera: VNDocumentCameraViewController, context: Context) {}

    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let done: (SFMReceipt?) -> Void
        init(done: @escaping (SFMReceipt?) -> Void) { self.done = done }

        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { done(nil) }
        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) { done(SFMReceipt(lines: [])) }
        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            let pages = (0..<min(scan.pageCount, 3)).compactMap { scan.imageOfPage(at: $0).cgImage }, done = done
            Task { @MainActor in done(SFMReceipt(lines: await SFMReceiptReader.lines(pages))) }
        }
    }
}

enum SFMReceiptReader {
    static func lines(_ pages: [CGImage]) async -> [String] {
        await Task.detached(priority: .userInitiated) { pages.flatMap(read) }.value
    }

    private static func read(_ page: CGImage) -> [String] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        let known = (try? request.supportedRecognitionLanguages()) ?? []
        let wanted = ["ar-SA", "en-US"].filter(known.contains)
        if !wanted.isEmpty { request.recognitionLanguages = wanted }
        guard (try? VNImageRequestHandler(cgImage: page).perform([request])) != nil else { return [] }
        // A label and its price are two pieces on one height, so pieces at the same height become one line.
        var rows: [(y: CGFloat, height: CGFloat, pieces: [(x: CGFloat, text: String)])] = []
        for item in (request.results ?? []).sorted(by: { $0.boundingBox.midY > $1.boundingBox.midY }) {
            guard let text = item.topCandidates(1).first?.string else { continue }
            let box = item.boundingBox
            if let last = rows.last, abs(last.y - box.midY) < min(last.height, box.height) * 0.6 { rows[rows.count - 1].pieces.append((box.minX, text)) }
            else { rows.append((box.midY, box.height, [(box.minX, text)])) }
        }
        return rows.map { row in row.pieces.sorted { $0.x < $1.x }.map(\.text).joined(separator: " ") }
    }
}
