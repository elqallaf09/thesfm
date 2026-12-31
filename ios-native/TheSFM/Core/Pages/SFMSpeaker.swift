import AVFAudio
import MediaPlayer
import SwiftUI

/// Reads a page's short texts aloud with the phone's own voice, and keeps going while the screen is locked.
@MainActor final class SFMSpeaker: NSObject, ObservableObject {
    static let shared = SFMSpeaker()

    @Published private(set) var title: String?
    @Published private(set) var index = 0
    @Published private(set) var isPlaying = false
    private var parts: [SFMPageSpoken] = []
    private var language = "ar"
    private let voice = AVSpeechSynthesizer()
    private var current: ObjectIdentifier?
    private var hasControls = false

    private override init() {
        super.init()
        voice.delegate = self
        Self.watchInterruptions { [weak self] in Task { @MainActor in self?.pause() } }
    }

    func toggle(_ block: SFMPageListen, language: String) {
        guard title == block.title else {
            title = block.title
            parts = block.parts
            self.language = language
            return speak(0)
        }
        if isPlaying { pause() } else { resume() }
    }

    func move(_ step: Int) {
        guard title != nil else { return }
        let next = index + step
        if parts.indices.contains(next) { speak(next) } else if step < 0 { speak(0) } else { stop() }
    }

    func stop() {
        current = nil
        title = nil
        index = 0
        isPlaying = false
        voice.stopSpeaking(at: .immediate)
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func speak(_ position: Int) {
        guard parts.indices.contains(position) else { return stop() }
        current = nil
        voice.stopSpeaking(at: .immediate)
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .spokenAudio)
            try session.setActive(true)
        } catch { return stop() }
        addControls()
        let line = AVSpeechUtterance(string: parts[position].text)
        line.voice = Self.bestVoice(language)
        line.postUtteranceDelay = 0.4
        index = position
        current = ObjectIdentifier(line)
        isPlaying = true
        voice.speak(line)
        show()
    }

    private func pause() {
        guard isPlaying else { return }
        voice.pauseSpeaking(at: .word)
        isPlaying = false
        show()
    }

    private func resume() {
        guard title != nil, !isPlaying else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        // iOS can drop a paused sentence. The part then starts again.
        guard voice.isPaused, voice.continueSpeaking() else { return speak(index) }
        isPlaying = true
        show()
    }

    private func finished(_ line: ObjectIdentifier) {
        guard line == current else { return }
        if parts.indices.contains(index + 1) { speak(index + 1) } else { stop() }
    }

    /// The card on the locked screen names the part, never a figure.
    private func show() {
        guard let title, parts.indices.contains(index) else { return }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: parts[index].label, MPMediaItemPropertyArtist: title,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
    }

    private func addControls() {
        guard !hasControls else { return }
        hasControls = true
        let centre = MPRemoteCommandCenter.shared()
        Self.answer(centre.playCommand) { [weak self] in Task { @MainActor in self?.resume() } }
        Self.answer(centre.pauseCommand) { [weak self] in Task { @MainActor in self?.pause() } }
        Self.answer(centre.nextTrackCommand) { [weak self] in Task { @MainActor in self?.move(1) } }
        Self.answer(centre.previousTrackCommand) { [weak self] in Task { @MainActor in self?.move(-1) } }
    }

    private static func bestVoice(_ language: String) -> AVSpeechSynthesisVoice? {
        let found = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix(language) }
        return found.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: language == "ar" ? "ar-SA" : language == "fr" ? "fr-FR" : "en-US")
    }

    // iOS calls these blocks on its own threads, so they stay off the main actor.
    private nonisolated static func answer(_ command: MPRemoteCommand, _ work: @escaping @Sendable () -> Void) {
        command.addTarget { _ in work(); return .success }
    }

    private nonisolated static func watchInterruptions(_ work: @escaping @Sendable () -> Void) {
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { note in
            if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { work() }
        }
    }
}

extension SFMSpeaker: AVSpeechSynthesizerDelegate {
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let line = ObjectIdentifier(utterance)
        Task { @MainActor in self.finished(line) }
    }
}

struct SFMPageListenView: View {
    let listen: SFMPageListen
    @AppStorage("sfm-language") private var language = "ar"
    @ObservedObject private var speaker = SFMSpeaker.shared

    private var isMine: Bool { speaker.title == listen.title }
    private var isPlaying: Bool { isMine && speaker.isPlaying }

    var body: some View {
        SFMHero {
            VStack(spacing: 16) {
                VStack(spacing: 4) {
                    Text(listen.title).font(.headline)
                    if listen.parts.indices.contains(isMine ? speaker.index : 0) {
                        Text(listen.parts[isMine ? speaker.index : 0].label).font(.subheadline).foregroundStyle(SFMPalette.heroText)
                    }
                }
                HStack(spacing: 28) {
                    key("backward.fill", sfmText("السابق", "Previous", "Précédent"), size: 48) { speaker.move(-1) }.disabled(!isMine).opacity(isMine ? 1 : 0.4)
                    key(isPlaying ? "pause.fill" : "play.fill", isPlaying ? sfmText("إيقاف مؤقت", "Pause", "Pause") : sfmText("شغّل", "Play", "Lire"), size: 72) { speaker.toggle(listen, language: language) }
                    key("forward.fill", sfmText("التالي", "Next", "Suivant"), size: 48) { speaker.move(1) }.disabled(!isMine).opacity(isMine ? 1 : 0.4)
                }
                // Playback keys keep their order in every language.
                .environment(\.layoutDirection, .leftToRight)
                Text(sfmText("الصوت من آيفونك نفسه، ويكمل والشاشة مقفلة.", "Your iPhone reads it, and keeps going when the screen is locked.", "Votre iPhone lit le texte, même écran verrouillé."))
                    .font(.footnote).foregroundStyle(SFMPalette.heroText).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
        }
        // The lock screen also hides this page. Only leaving it on purpose stops the voice.
        .onDisappear { if isMine, UIApplication.shared.applicationState == .active { speaker.stop() } }
    }

    private func key(_ icon: String, _ label: String, size: CGFloat, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(size > 60 ? .title.weight(.bold) : .body.weight(.bold))
                .frame(width: size, height: size)
                .background(.white.opacity(size > 60 ? 0.24 : 0.12), in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}
