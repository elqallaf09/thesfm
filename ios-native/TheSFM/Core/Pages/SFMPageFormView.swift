import SwiftUI

struct SFMPageFormView: View {
    let form: SFMPageForm
    let isBusy: Bool
    let filter: ([String: String]) -> Void
    let send: (SFMPageForm, [String: String]) -> Void
    @AppStorage("sfm-language") private var language = "ar"
    @State private var values: [String: String]
    @FocusState private var focused: String?

    init(form: SFMPageForm, isBusy: Bool, filter: @escaping ([String: String]) -> Void, send: @escaping (SFMPageForm, [String: String]) -> Void) {
        self.form = form
        self.isBusy = isBusy
        self.filter = filter
        self.send = send
        _values = State(initialValue: Dictionary(form.fields.map { field in
            (field.key, field.value ?? (field.type == "toggle" ? "false" : field.type == "choice" ? field.options?.first?.value ?? "" : ""))
        }, uniquingKeysWith: { first, _ in first }))
    }

    private var isComplete: Bool {
        form.fields.allSatisfy { $0.required != true || !(values[$0.key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    }

    var body: some View {
        if form.search == true, let field = form.fields.first { searchBox(field) } else { panel }
    }

    private func searchBox(_ field: SFMPageField) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").foregroundStyle(SFMPalette.muted).accessibilityHidden(true)
            TextField(field.placeholder ?? field.label, text: binding(field.key))
                .submitLabel(.search).autocorrectionDisabled().textInputAutocapitalization(.never)
                .focused($focused, equals: field.key)
                .onSubmit(submit)
                .accessibilityLabel(field.label)
            if !(values[field.key] ?? "").isEmpty {
                Button(sfmText("مسح", "Clear", "Effacer"), systemImage: "xmark.circle.fill") { values[field.key] = ""; submit() }
                    .labelStyle(.iconOnly).foregroundStyle(SFMPalette.muted).frame(minWidth: 44, minHeight: 44)
            }
        }
        .padding(.leading, 16).padding(.trailing, 6)
        .frame(minHeight: 54)
        .background(SFMPalette.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var panel: some View {
        SFMPanel {
            VStack(alignment: .leading, spacing: 14) {
                if let title = form.title { SFMHeading(text: title) }
                if let note = form.note { Text(note).font(.footnote).foregroundStyle(SFMPalette.muted) }
                ForEach(form.fields, id: \.key) { field in
                    input(field)
                }
                Button(action: submit) {
                    Text(form.submit).font(.body.weight(.bold)).foregroundStyle(SFMPalette.onAccent)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(.tint, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(isBusy || !isComplete)
                .opacity(isBusy || !isComplete ? 0.5 : 1)
            }
        }
    }

    private func submit() {
        focused = nil
        var ready = values
        for field in form.fields where field.type == "number" {
            let text = MoneyFormatter.latinDigits(ready[field.key] ?? "")
            // The website reads plain digits with a dot, whatever the keypad typed.
            ready[field.key] = MoneyFormatter.parse(text, language: language).map { NSDecimalNumber(value: $0).stringValue } ?? text
        }
        if form.method == "GET" { filter(ready) } else { send(form, ready) }
    }

    private func binding(_ key: String) -> Binding<String> {
        Binding(get: { values[key] ?? "" }, set: { values[key] = $0 })
    }

    @ViewBuilder private func input(_ field: SFMPageField) -> some View {
        switch field.type {
        case "toggle":
            Toggle(field.label, isOn: Binding(get: { values[field.key] == "true" }, set: { values[field.key] = $0 ? "true" : "false" })).frame(minHeight: 44)
        case "choice" where (field.options ?? []).contains { $0.icon != nil }:
            VStack(alignment: .leading, spacing: 8) {
                Text(field.label).font(.subheadline.weight(.semibold))
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
                    ForEach(field.options ?? [], id: \.value) { option in
                        let isOn = values[field.key] == option.value
                        Button { values[field.key] = option.value } label: {
                            VStack(spacing: 6) {
                                Image(systemName: SFMPageRow.symbolName(option.icon ?? "")).font(.body.weight(.semibold)).accessibilityHidden(true)
                                Text(option.label).font(.caption.weight(.bold)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.75)
                            }
                            .foregroundStyle(isOn ? SFMPalette.onAccent : SFMPalette.text)
                            .padding(4)
                            .frame(maxWidth: .infinity, minHeight: 72)
                            .background(isOn ? SFMPalette.accent : SFMPalette.ground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(isOn ? .isSelected : [])
                    }
                }
            }
        case "choice":
            HStack {
                Text(field.label).font(.subheadline.weight(.semibold))
                Spacer(minLength: 8)
                Picker(field.label, selection: binding(field.key)) {
                    ForEach(field.options ?? [], id: \.value) { Text($0.label).tag($0.value) }
                }
                .labelsHidden()
                .pickerStyle(.menu)
            }
            .frame(minHeight: 44)
        case "month":
            HStack {
                Text(field.label).font(.subheadline.weight(.semibold))
                Spacer(minLength: 8)
                Picker(field.label, selection: binding(field.key)) {
                    ForEach(months(including: values[field.key] ?? ""), id: \.self) { Text(monthName($0)).tag($0) }
                }
                .labelsHidden()
                .pickerStyle(.menu)
            }
            .frame(minHeight: 44)
        case "date":
            if (values[field.key] ?? "").isEmpty {
                Button(field.label, systemImage: "calendar.badge.plus") { values[field.key] = Self.day.string(from: .now) }.frame(minHeight: 44)
            } else {
                HStack {
                    DatePicker(field.label, selection: Binding(
                        get: { Self.day.date(from: values[field.key] ?? "") ?? .now },
                        set: { values[field.key] = Self.day.string(from: $0) }
                    ), displayedComponents: .date)
                    if field.required != true {
                        Button(sfmText("مسح", "Clear", "Effacer"), systemImage: "xmark.circle.fill") { values[field.key] = "" }
                            .labelStyle(.iconOnly).foregroundStyle(SFMPalette.muted).frame(minWidth: 44, minHeight: 44)
                    }
                }
            }
        default:
            VStack(alignment: .leading, spacing: 6) {
                Text(field.label).font(.subheadline.weight(.semibold)).accessibilityHidden(true)
                TextField(field.placeholder ?? "", text: binding(field.key), axis: field.type == "multiline" ? .vertical : .horizontal)
                    .lineLimit(field.type == "multiline" ? 3...8 : 1...1)
                    .keyboardType(field.type == "number" ? .decimalPad : .default)
                    .focused($focused, equals: field.key)
                    .accessibilityLabel(field.label)
                    .padding(12)
                    .frame(minHeight: 54)
                    .background(SFMPalette.ground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(SFMPalette.line, lineWidth: 1))
            }
        }
    }

    private static let day: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    /// Three years back and one ahead, newest first, as yyyy-MM.
    private func months(including current: String) -> [String] {
        let calendar = Calendar(identifier: .gregorian)
        let list = (-36...12).reversed().compactMap { calendar.date(byAdding: .month, value: $0, to: .now) }.map { String(Self.day.string(from: $0).prefix(7)) }
        return list.contains(current) ? list : [current] + list
    }

    private func monthName(_ value: String) -> String {
        guard let date = Self.day.date(from: value + "-01") else { return "—" }
        return date.formatted(.dateTime.month(.wide).year().locale(MoneyFormatter.locale(language)))
    }
}
