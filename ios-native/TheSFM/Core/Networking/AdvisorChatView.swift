import SwiftUI

private struct AdvisorMessage: Codable, Identifiable {
    var id = UUID()
    let role: String
    let content: String

    private enum CodingKeys: String, CodingKey { case role, content }
}

private struct AdvisorRequest: Encodable {
    let advisor: String
    let currency: String
    let locale: String
    let messages: [AdvisorMessage]
}

private struct AdvisorReply: Decodable {
    let ok: Bool
    let text: String?
}

private struct AdvisorAccount: Decodable {
    struct Profile: Decodable {
        let preferred_currency: String?
        let default_currency: String?
    }
    let profile: Profile?
}

/// Chat grounded in the owner's records. The server loads those records,
/// applies the AI allowance and returns text only.
struct AdvisorChatView: View {
    let advisor: String
    let suggestions: [String]
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @State private var messages: [AdvisorMessage] = []
    @State private var question = ""
    @State private var currency: String?
    @State private var isSending = false
    @State private var failed = false
    @State private var request: Task<Void, Never>?

    private var trimmed: String { question.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(sfmText("يجاوب من بيانات حسابك. راجع الأرقام قبل أي قرار مالي.", "Answers use your account data. Check the figures before any financial decision.", "Les réponses utilisent les données de votre compte. Vérifiez les chiffres avant toute décision."))
                        .font(.subheadline).foregroundStyle(SFMPalette.muted)
                    if messages.isEmpty { welcome }
                    ForEach(messages) { bubble($0).id($0.id) }
                    if isSending {
                        HStack(spacing: 10) {
                            ProgressView()
                            Text(sfmText("جارٍ التحليل…", "Analyzing…", "Analyse…")).foregroundStyle(SFMPalette.muted)
                        }
                    }
                    if failed {
                        SFMNotice(
                            title: sfmText("ما وصل الرد", "No reply", "Pas de réponse"),
                            message: sfmText("المساعد غير متاح الآن، أو وصلت حد الاستخدام لهذا الشهر.", "The assistant is unavailable, or you reached this month’s limit.", "L’assistant est indisponible ou vous avez atteint la limite du mois."),
                            retry: messages.last?.role == "user" ? { start() } : nil
                        )
                    }
                }
                .padding(20)
                .frame(maxWidth: 680, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .onChange(of: messages.count) { _, _ in
                if let last = messages.last { proxy.scrollTo(last.id, anchor: .bottom) }
            }
        }
        .foregroundStyle(SFMPalette.text)
        .background(SFMPalette.ground.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) { composer }
        .navigationTitle(sfmText("مساعدي الذكي", "Smart assistant", "Assistant intelligent"))
        .toolbar {
            if !messages.isEmpty {
                Button(sfmText("محادثة جديدة", "New chat", "Nouvelle discussion"), systemImage: "square.and.pencil") { reset() }
            }
        }
        .onChange(of: auth.identityRevision) { _, _ in reset() }
        .onChange(of: auth.isDeviceLocked) { _, locked in if locked { cancel() } }
        .onDisappear { cancel() }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 14) {
            SFMHero {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "sparkles").font(.title.weight(.semibold)).accessibilityHidden(true)
                    Text(sfmText("اسألني عن فلوسك", "Ask about your money", "Posez une question sur vos finances")).font(.title2.weight(.bold))
                }
            }
            SFMHeading(text: sfmText("جرّب تسأل", "Try asking", "Essayez"))
            SFMRowGroup(items: suggestions.enumerated().map { SFMIndexed(id: $0.offset, value: $0.element) }) { item in
                Button { question = item.value; send() } label: { SFMRow(title: item.value, icon: "text.bubble", showsChevron: true) }
                    .buttonStyle(.plain)
                    .disabled(isSending)
            }
        }
    }

    private var composer: some View {
        VStack(spacing: 10) {
            HStack(alignment: .bottom, spacing: 10) {
                TextField(sfmText("اكتب سؤالك", "Type your question", "Écrivez votre question"), text: $question, axis: .vertical)
                    .lineLimit(1...4)
                    .padding(14)
                    .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(SFMPalette.line, lineWidth: 1))
                Button(action: send) {
                    Image(systemName: "arrow.up").font(.headline).foregroundStyle(SFMPalette.onAccent)
                        .frame(width: 50, height: 50)
                        .background(.tint, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .disabled(isSending || trimmed.isEmpty)
                .opacity(isSending || trimmed.isEmpty ? 0.5 : 1)
                .accessibilityLabel(sfmText("إرسال", "Send", "Envoyer"))
            }
        }
        .foregroundStyle(SFMPalette.text)
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .background(SFMPalette.ground)
    }

    private func bubble(_ message: AdvisorMessage) -> some View {
        let mine = message.role == "user"
        return Text(message.content)
            .foregroundStyle(mine ? SFMPalette.onAccent : SFMPalette.text)
            .textSelection(.enabled)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background {
                let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
                if mine { shape.fill(.tint) } else { shape.fill(SFMPalette.raised) }
            }
            .frame(maxWidth: 520, alignment: mine ? .leading : .trailing)
            .frame(maxWidth: .infinity, alignment: mine ? .leading : .trailing)
    }

    private func send() {
        guard !isSending, !trimmed.isEmpty else { return }
        messages.append(AdvisorMessage(role: "user", content: String(trimmed.prefix(2_000))))
        question = ""
        start()
    }

    private func start() {
        request?.cancel()
        request = Task { await ask() }
    }

    private func cancel() {
        request?.cancel()
        request = nil
        isSending = false
    }

    private func reset() {
        cancel()
        messages = []
        question = ""
        failed = false
        currency = nil
    }

    @MainActor private func ask() async {
        isSending = true
        failed = false
        defer { if !Task.isCancelled { isSending = false } }
        guard let token = await auth.validAccessToken() else {
            if !Task.isCancelled { failed = true }
            return
        }
        let client = APIClient.authorized(accessToken: token)
        do {
            if currency == nil {
                let account: AdvisorAccount = try await client.get("/api/mobile/account")
                currency = account.profile?.preferred_currency ?? account.profile?.default_currency
            }
            let body = AdvisorRequest(advisor: advisor, currency: currency ?? "KWD", locale: language, messages: Array(messages.suffix(20)))
            let reply = try await client.send("/api/mobile/centers/advisor", method: "POST", body: JSONEncoder().encode(body), as: AdvisorReply.self, timeout: 60)
            guard token.isCurrent else { return }
            guard reply.ok, let text = reply.text, !text.isEmpty else {
                failed = true
                return
            }
            messages.append(AdvisorMessage(role: "assistant", content: String(text.prefix(3_900))))
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}
