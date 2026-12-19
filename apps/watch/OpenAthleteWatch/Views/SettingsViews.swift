import SwiftUI

/// The sports, each with its own pages, laps, map and alarms
struct SettingsListView: View {
  var body: some View {
    List(Sport.allCases) { sport in
      NavigationLink {
        SportSettingsView(sport: sport)
      } label: {
        Label(sport.title, systemImage: sport.symbol)
      }
    }
    .navigationTitle("Datenseiten")
  }
}

struct SportSettingsView: View {
  let sport: Sport
  @Environment(SettingsStore.self) private var store

  private static let autoLaps: [Double?] = [nil, 200, 400, 500, 1000, 2000, 5000, 10000]

  var body: some View {
    let settings = store.settings(for: sport)
    List {
      Section("Seiten") {
        ForEach(Array(settings.pages.enumerated()), id: \.element.id) { index, page in
          NavigationLink {
            PageEditorView(sport: sport, pageID: page.id)
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text("Seite \(index + 1) · \(page.layout.title)")
              Text(page.fields.map(\.label).joined(separator: ", "))
                .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
            }
          }
        }
        .onDelete { offsets in
          store.update(sport) { value in
            value.pages.remove(atOffsets: offsets)
            if value.pages.isEmpty { value.pages = [DataPage([.time])] }
          }
        }
        if settings.pages.count < 8 {
          Button {
            store.update(sport) { $0.pages.append(DataPage([.time, .distance, .heartRate, .pace])) }
          } label: {
            Label("Seite hinzufügen", systemImage: "plus")
          }
        }
      }

      Section("Runden") {
        Picker(
          "Auto-Runde",
          selection: Binding(
            get: { settings.autoLapMeters },
            set: { value in store.update(sport) { $0.autoLapMeters = value } })
        ) {
          ForEach(Self.autoLaps, id: \.self) { meters in
            Text(Self.lapTitle(meters)).tag(meters)
          }
        }
      }

      Section("Anzeige") {
        Toggle(
          "Karte",
          isOn: Binding(
            get: { settings.showMap },
            set: { value in store.update(sport) { $0.showMap = value } }))
        Toggle(
          "Intervall-Hinweise",
          isOn: Binding(
            get: { settings.intervalAlerts },
            set: { value in store.update(sport) { $0.intervalAlerts = value } }))
      }

      Section("Alarme") {
        NavigationLink("Puls und Pace") { AlarmSettingsView(sport: sport) }
      }

      Section {
        Button("Zurücksetzen", role: .destructive) { store.reset(sport) }
      }
    }
    .navigationTitle(sport.title)
  }

  static func lapTitle(_ meters: Double?) -> String {
    guard let meters else { return "Aus" }
    return meters >= 1000 ? "\(Int(meters / 1000)) km" : "\(Int(meters)) m"
  }
}

/// One page: its layout, and the field in each slot
struct PageEditorView: View {
  let sport: Sport
  let pageID: UUID
  @Environment(SettingsStore.self) private var store
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    let pages = store.settings(for: sport).pages
    if let index = pages.firstIndex(where: { $0.id == pageID }) {
      let page = pages[index]
      List {
        Picker(
          "Layout",
          selection: Binding(
            get: { page.layout },
            set: { layout in store.update(sport) { $0.pages[index].layout = layout } })
        ) {
          ForEach(PageLayout.allCases) { layout in Text(layout.title).tag(layout) }
        }
        Section("Felder") {
          ForEach(Array(page.fields.enumerated()), id: \.offset) { slot, field in
            NavigationLink {
              FieldPickerView(selected: field) { chosen in
                store.update(sport) { $0.pages[index].fields[slot] = chosen }
              }
            } label: {
              HStack {
                Text("\(slot + 1)").foregroundStyle(.secondary).frame(width: 18)
                Text(field.title).lineLimit(1)
              }
            }
          }
        }
        Section {
          if index > 0 {
            Button("Nach oben") { store.update(sport) { $0.pages.swapAt(index, index - 1) } }
          }
          if index < pages.count - 1 {
            Button("Nach unten") { store.update(sport) { $0.pages.swapAt(index, index + 1) } }
          }
        }
      }
      .navigationTitle("Seite \(index + 1)")
    } else {
      Text("Seite gelöscht").onAppear { dismiss() }
    }
  }
}

/// All fields, by category
struct FieldPickerView: View {
  let selected: DataField
  let onPick: (DataField) -> Void
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    List {
      ForEach(DataField.Category.allCases) { category in
        Section(category.rawValue) {
          ForEach(DataField.fields(in: category)) { field in
            Button {
              onPick(field)
              dismiss()
            } label: {
              HStack {
                Text(field.title)
                Spacer()
                if field == selected { Image(systemName: "checkmark").foregroundStyle(.tint) }
              }
            }
          }
        }
      }
    }
    .navigationTitle("Feld")
  }
}

/// Vibrations outside planned sessions: a pulse or a pace to stay within
struct AlarmSettingsView: View {
  let sport: Sport
  @Environment(SettingsStore.self) private var store

  var body: some View {
    let alarms = store.settings(for: sport).alarms
    List {
      Section("Puls") {
        Toggle("Alarm", isOn: binding(\.heartRateEnabled, alarms.heartRateEnabled))
        Stepper(
          "Min \(Int(alarms.heartRateLow))",
          value: binding(\.heartRateLow, alarms.heartRateLow), in: 60...220, step: 1)
        Stepper(
          "Max \(Int(alarms.heartRateHigh))",
          value: binding(\.heartRateHigh, alarms.heartRateHigh), in: 60...220, step: 1)
      }
      Section("Pace") {
        Toggle("Alarm", isOn: binding(\.paceEnabled, alarms.paceEnabled))
        Stepper(
          "Langsamste \(Format.pace(1000 / alarms.paceSlowest))",
          value: binding(\.paceSlowest, alarms.paceSlowest), in: 150...900, step: 5)
        Stepper(
          "Schnellste \(Format.pace(1000 / alarms.paceFastest))",
          value: binding(\.paceFastest, alarms.paceFastest), in: 120...900, step: 5)
      }
    }
    .navigationTitle("Alarme")
  }

  private func binding<T>(_ path: WritableKeyPath<AlarmSettings, T>, _ current: T) -> Binding<T> {
    Binding(
      get: { current },
      set: { value in store.update(sport) { $0.alarms[keyPath: path] = value } })
  }
}

/// The server's address and the sign-in, typed on the watch or the iPhone
struct AccountView: View {
  @Environment(Account.self) private var account
  @State private var email = ""
  @State private var password = ""
  @State private var busy = false

  var body: some View {
    @Bindable var account = account
    List {
      Section("Server") {
        TextField("https://…/api", text: $account.serverURL)
          .autocorrectionDisabled()
          .textInputAutocapitalization(.never)
      }
      if account.isSignedIn {
        Section {
          Label("Angemeldet", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
          Text("\(account.sessionsToday.count) Einheit(en) heute")
            .font(.footnote).foregroundStyle(.secondary)
          Button("Heute neu laden") { Task { await account.refreshToday() } }
          Button("Abmelden", role: .destructive) { account.signOut() }
        }
      } else {
        Section("Anmelden") {
          TextField("E-Mail", text: $email)
            .autocorrectionDisabled()
            .textInputAutocapitalization(.never)
          SecureField("Passwort", text: $password)
          Button(busy ? "…" : "Anmelden") {
            busy = true
            Task {
              await account.signIn(email: email, password: password)
              password = ""
              busy = false
            }
          }
          .disabled(busy || email.isEmpty || password.isEmpty || account.serverURL.isEmpty)
        }
      }
      if let error = account.lastError {
        Text(error).font(.footnote).foregroundStyle(.red)
      }
    }
    .navigationTitle("Konto")
  }
}
