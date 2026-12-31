import SwiftUI
import UIKit

/// Pages this run of the app has already drawn. They show at once and refresh in
/// place. Nothing is written to the device, and a new sign-in starts empty.
@MainActor final class SFMPageMemory: ObservableObject {
    static let shared = SFMPageMemory()
    /// Rises after a saved change, so every open page loads again.
    @Published private(set) var changes = 0
    private var pages: [String: SFMPage] = [:]
    private var owner: UUID?

    func page(_ key: String, owner identity: UUID) -> SFMPage? { owner == identity ? pages[key] : nil }

    func keep(_ page: SFMPage, _ key: String, owner identity: UUID) {
        if owner != identity || pages.count > 60 { owner = identity; pages = [:] }
        pages[key] = page
    }

    func changed() { changes += 1 }
}

/// Opens one website section inside the app and keeps it current.
struct SFMPageView: View {
    let page: String
    @State private var params: [String: String]
    @EnvironmentObject private var auth: AuthSessionStore
    @AppStorage("sfm-language") private var language = "ar"
    @ObservedObject private var memory = SFMPageMemory.shared
    @Environment(\.dismiss) private var dismiss
    @State private var screen: SFMPage?
    @State private var revision = 0
    @State private var message: String?
    @State private var problem: SFMPageProblem?
    @State private var isLoading = false
    @State private var isSending = false
    @State private var confirming: PendingAction?
    @State private var prompting: PendingAction?
    @State private var reason = ""

    init(page: String, params: [String: String] = [:]) {
        self.page = page
        _params = State(initialValue: params)
    }

    private struct PendingAction {
        let action: String
        let id: String?
        let label: String
        let destructive: Bool
        let confirm: String?
        let prompt: String?
        var values: [String: String]?
    }

    private struct LoadKey: Hashable {
        let params: [String: String]
        let language: String
        let identity: UUID
        let signedIn: Bool
        let locked: Bool
        let changes: Int
    }

    var body: some View {
        if problem?.code == "UNAUTHORIZED", !auth.isAuthenticated {
            // Signing in changes the load key below, so the section opens by itself.
            SFMLoginView()
        } else {
            content
        }
    }

    private var content: some View {
        SFMScreen(title: screen?.title ?? "") {
            if let message { SFMPageMessage(text: message) }
            if let problem {
                SFMNotice(
                    title: sfmText("تعذر إكمال الطلب", "Could not complete this", "Action impossible"),
                    message: problem.message ?? sfmText("تحقق من الاتصال ثم أعد المحاولة.", "Check your connection and retry.", "Vérifiez votre connexion et réessayez."),
                    retry: screen == nil ? reload : nil
                )
            }
            if let screen {
                ForEach(Array(screen.blocks.enumerated()), id: \.offset) { index, block in
                    SFMPageBlockView(block: block, isBusy: isSending || isLoading, perform: perform, filter: filter, send: send, page: page)
                        .id("\(revision)-\(index)")
                }
            } else if problem == nil {
                ProgressView().frame(maxWidth: .infinity, minHeight: 220)
            }
        }
        .overlay(alignment: .top) {
            if screen != nil, isLoading || isSending { ProgressView().padding(12).background(.regularMaterial, in: Circle()).padding(.top, 8) }
        }
        .toolbar {
            if let add = screen?.add {
                ToolbarItem(placement: .primaryAction) {
                    NavigationLink(value: add.link.destination) { Label(add.label, systemImage: "plus") }
                }
            }
        }
        .refreshable { await load() }
        .task(id: LoadKey(params: params, language: language, identity: auth.identityRevision, signedIn: auth.isAuthenticated, locked: auth.isDeviceLocked, changes: memory.changes)) { await load() }
        .confirmationDialog(confirming?.confirm ?? "", isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }), titleVisibility: .visible, presenting: confirming) { pending in
            Button(pending.label, role: pending.destructive ? .destructive : nil) { submit(pending) }
        }
        .alert(prompting?.prompt ?? "", isPresented: Binding(get: { prompting != nil }, set: { if !$0 { prompting = nil } }), presenting: prompting) { pending in
            TextField("", text: $reason)
            Button(pending.label) { submit(pending, reason: reason) }
            Button(sfmText("إلغاء", "Cancel", "Annuler"), role: .cancel) {}
        }
    }

    private func reload() { Task { await load() } }

    private func perform(_ action: SFMPageAction) {
        begin(PendingAction(action: action.action, id: action.id, label: action.label, destructive: action.destructive == true, confirm: action.confirm, prompt: action.prompt))
    }

    private func send(_ form: SFMPageForm, _ values: [String: String]) {
        begin(PendingAction(action: form.action ?? "", id: form.id, label: form.submit, destructive: false, confirm: form.confirm, prompt: nil, values: values))
    }

    private func begin(_ pending: PendingAction) {
        if pending.prompt != nil { reason = ""; prompting = pending }
        else if pending.confirm != nil { confirming = pending }
        else { submit(pending) }
    }

    /// A search or filter form starts again from the first page of results.
    private func filter(_ values: [String: String]) {
        var next = params
        next["page"] = nil
        for (key, value) in values { next[key] = value.isEmpty ? nil : value }
        if next == params { Task { await load() } } else { params = next }
    }

    private func submit(_ pending: PendingAction, reason: String? = nil) {
        let body = SFMPageRequest(action: pending.action, id: pending.id, reason: reason, values: pending.values)
        Task {
            guard !isSending, let data = try? JSONEncoder().encode(body) else { return }
            isSending = true
            defer { isSending = false }
            await run(body: data)
        }
    }

    @MainActor private func load() async {
        guard !auth.isDeviceLocked else { screen = nil; message = nil; return }
        if let known = memory.page(SFMPage.path(page, params: params, language: language), owner: auth.identityRevision) { screen = known }
        isLoading = true
        defer { isLoading = false }
        await run(body: nil)
    }

    @MainActor private func run(body: Data?) async {
        let identity = auth.identityRevision
        problem = nil
        message = nil
        #if DEBUG
        // Lets the build script photograph every kind of block. Not compiled into a release.
        if let file = UserDefaults.standard.string(forKey: "sfm-page-sample"), let data = FileManager.default.contents(atPath: file) {
            let sample = try? JSONDecoder().decode(SFMPageAnswer.self, from: data).screen
            let skipped = UserDefaults.standard.integer(forKey: "sfm-page-skip")
            screen = sample.map { SFMPage(title: $0.title, message: nil, blocks: Array($0.blocks.dropFirst(skipped))) }
            return
        }
        #endif
        do {
            var client = APIClient.shared
            if auth.isAuthenticated {
                guard let token = await auth.validAccessToken() else {
                    if !Task.isCancelled { problem = SFMPageProblem(code: "SESSION", message: auth.errorMessage) }
                    return
                }
                client = APIClient.authorized(accessToken: token)
            }
            let answer = try await client.page(SFMPage.path(page, params: params, language: language), body: body)
            guard !Task.isCancelled, identity == auth.identityRevision else { return }
            if answer.done == true {
                memory.changed()
                SFMWidgetLink.refresh()
                dismiss()
                return
            }
            screen = answer
            message = answer.message
            if let figure = answer.widget, auth.isAuthenticated { SFMWidgetLink.keep(figure, language: language) }
            if body == nil { memory.keep(answer, SFMPage.path(page, params: params, language: language), owner: identity) }
            revision += 1
            if let text = answer.message { UIAccessibility.post(notification: .announcement, argument: text) }
        } catch let failure as SFMPageProblem {
            guard !Task.isCancelled else { return }
            problem = failure
        } catch is DecodingError {
            guard !Task.isCancelled else { return }
            problem = SFMPageProblem(code: "NOT_READY", message: sfmText("هذا القسم مو جاهز على الموقع حالياً. جرّب بعد شوي.", "The website is not ready to show this section. Try again shortly.", "Le site ne peut pas encore afficher cette rubrique. Réessayez bientôt."))
        } catch {
            guard !Task.isCancelled else { return }
            problem = SFMPageProblem(code: "OFFLINE", message: nil)
        }
    }
}

private struct SFMPageMessage: View {
    let text: String

    var body: some View {
        Label(text, systemImage: "checkmark.circle.fill")
            .font(.subheadline.weight(.semibold))
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(SFMPalette.raised, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

extension SFMPageTone {
    var color: Color {
        switch self {
        case .rise: return SFMPalette.rise
        case .fall: return SFMPalette.fall
        case .muted: return SFMPalette.muted
        }
    }
}
