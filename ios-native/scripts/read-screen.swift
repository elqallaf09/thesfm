import AppKit
import Foundation
import Vision

// Prints the text visible in a screenshot and fails when it lacks the expected words.
// Usage: swift read-screen.swift <picture> <expected text>
let path = CommandLine.arguments[1], expected = CommandLine.arguments[2]
guard let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fatalError("Unreadable picture: \(path)")
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.recognitionLanguages = ["ar-SA", "en-US", "fr-FR"]
try VNImageRequestHandler(cgImage: image).perform([request])
let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
print("--- \((path as NSString).lastPathComponent) (\(image.width)x\(image.height))")
lines.forEach { print("  \($0)") }
guard !lines.isEmpty, expected.isEmpty || lines.contains(where: { $0.localizedCaseInsensitiveContains(expected) }) else {
    print(lines.isEmpty ? "The screen shows no text" : "Expected text not found: \(expected)")
    exit(1)
}
