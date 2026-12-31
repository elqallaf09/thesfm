import AVFAudio
import Foundation
import Speech

/// Turns one short sentence into text. It stops by itself after a pause, and keeps no recording.
@MainActor final class SFMListener: ObservableObject {
    @Published private(set) var isListening = false
    @Published private(set) var words = ""
    @Published private(set) var problem: String?
    private var engine: AVAudioEngine?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var pause: Task<Void, Never>?
    private var turn = 0

    func toggle(_ language: String) {
        if isListening { finish() } else { Task { await start(language) } }
    }

    /// Ends without using what was heard.
    func stop() {
        words = ""
        finish()
    }

    private func start(_ language: String) async {
        turn += 1
        let current = turn
        words = ""
        problem = nil
        let hearsSpeech = await Self.allowSpeech(), hearsVoice = await AVAudioApplication.requestRecordPermission()
        guard current == turn else { return }
        guard hearsSpeech, hearsVoice else {
            problem = sfmText("اسمح للتطبيق بالمايك والتعرف على الكلام من إعدادات الآيفون.", "Allow the microphone and speech recognition in iPhone Settings.", "Autorisez le micro et la reconnaissance vocale dans Réglages.")
            return
        }
        let tags = language == "fr" ? ["fr-FR"] : language == "en" ? ["en-US"] : ["ar-KW", "ar-SA"]
        let known = Set(SFSpeechRecognizer.supportedLocales().map { $0.identifier.replacingOccurrences(of: "_", with: "-") })
        guard let tag = tags.first(where: known.contains) ?? tags.last, let recognizer = SFSpeechRecognizer(locale: Locale(identifier: tag)), recognizer.isAvailable else { return fail() }
        let request = SFSpeechAudioBufferRecognitionRequest(), engine = AVAudioEngine()
        request.shouldReportPartialResults = true
        // The words stay on the phone whenever its language pack allows it.
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            guard Self.feed(engine, into: request) else { throw CocoaError(.featureUnsupported) }
            engine.prepare()
            try engine.start()
        } catch {
            engine.inputNode.removeTap(onBus: 0)
            return fail()
        }
        self.engine = engine
        self.request = request
        isListening = true
        wait(8)
        task = Self.recognise(recognizer, request) { [weak self] text, ended in
            Task { @MainActor in self?.heard(text, ended: ended, turn: current) }
        }
    }

    private func heard(_ text: String?, ended: Bool, turn: Int) {
        guard turn == self.turn, isListening else { return }
        if let text, !text.isEmpty, text != words { words = text; wait(1.6) }
        if ended { finish() }
    }

    private func wait(_ seconds: Double) {
        pause?.cancel()
        pause = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled { self?.finish() }
        }
    }

    private func fail() {
        problem = sfmText("تعذر تشغيل المايك الآن. اكتبها بدالها.", "The microphone is unavailable. Type it instead.", "Le micro est indisponible. Saisissez le texte.")
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func finish() {
        turn += 1
        pause?.cancel()
        guard let engine else { return }
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        self.engine = nil
        request = nil
        task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        isListening = false
    }

    // iOS calls these blocks on its own threads, so they stay off the main actor.
    private nonisolated static func allowSpeech() async -> Bool {
        await withCheckedContinuation { done in
            SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0 == .authorized) }
        }
    }

    private nonisolated static func feed(_ engine: AVAudioEngine, into request: SFSpeechAudioBufferRecognitionRequest) -> Bool {
        let format = engine.inputNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { return false }
        engine.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
        return true
    }

    private nonisolated static func recognise(_ recognizer: SFSpeechRecognizer, _ request: SFSpeechAudioBufferRecognitionRequest, heard: @escaping @Sendable (String?, Bool) -> Void) -> SFSpeechRecognitionTask {
        recognizer.recognitionTask(with: request) { result, error in
            heard(result?.bestTranscription.formattedString, result?.isFinal == true || error != nil)
        }
    }
}
