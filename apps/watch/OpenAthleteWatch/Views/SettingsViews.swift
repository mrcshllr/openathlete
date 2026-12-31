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
      Section {
        Picker(
          "Datenseiten",
          selection: Binding(
            get: { settings.pages.count },
            set: { count in setPageCount(count) })
        ) {
          ForEach(1...SportSettings.maxPages, id: \.self) { count in Text("\(count)").tag(count) }
        }
      } footer: {
        Text("Seite antippen, dann ein Feld lange drücken, um es zu ändern.")
      }

      Section("Seiten") {
        ForEach(Array(settings.pages.enumerated()), id: \.element.id) { index, page in
          NavigationLink {
            PageEditorView(sport: sport, pageID: page.id)
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text("Seite \(index + 1) · \(page.layout.title)")
              Text(page.fields.map {
                $0.isGraphic ? $0.title : $0.label(ngpMinutes: settings.ngpMinutes)
              }.joined(separator: ", "))
                .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
            }
          }
        }
      }

      if !store.presets.isEmpty {
        Section {
          ForEach(store.presets) { preset in
            NavigationLink {
              PagePresetView(sport: sport, preset: preset)
            } label: {
              VStack(alignment: .leading, spacing: 2) {
                Text(preset.name)
                Text(preset.pages.count == 1 ? "1 Seite" : "\(preset.pages.count) Seiten")
                  .font(.caption2).foregroundStyle(.secondary)
              }
            }
          }
        } header: {
          Text("Presets")
        } footer: {
          Text("Gespeichert werden sie in der OpenAthlete-App.")
        }
      }

      Section {
        Picker(
          "Fenster",
          selection: Binding(
            get: { settings.ngpMinutes },
            set: { minutes in store.update(sport) { $0.ngpWindow = minutes } })
        ) {
          ForEach(SportSettings.ngpWindows, id: \.self) { minutes in
            Text("\(minutes) min").tag(minutes)
          }
        }
      } header: {
        Text("NGP Ø letzte Minuten")
      } footer: {
        Text(
          "So viele Minuten zählen für das Feld „NGP Ø \(settings.ngpMinutes) min“. "
            + "3 reagiert schnell auf Anstiege, 10 ist ruhig und zeigt den Trend.")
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
        WaypointLapsToggle(sport: sport)
        WaypointRadiusPicker(sport: sport)
      }

      Section("Anzeige") {
        Toggle(
          "Farbige Werte",
          isOn: Binding(
            get: { settings.colouredValues ?? false },
            set: { value in store.update(sport) { $0.colouredValues = value } }))
        Toggle(
          "Karte",
          isOn: Binding(
            get: { settings.showMap },
            set: { value in store.update(sport) { $0.showMap = value } }))
        if settings.showMap {
          Toggle(
            "Karte in Gehrichtung",
            isOn: Binding(
              get: { settings.turnsMap },
              set: { value in store.update(sport) { $0.mapHeadingUp = value } }))
          Picker(
            "Kartenebene",
            selection: Binding(
              get: { settings.overlay },
              set: { value in store.update(sport) { $0.overlay = value } })
          ) {
            ForEach(MapOverlay.allCases) { Text($0.title).tag($0) }
          }
          Picker(
            "Kartenbild",
            selection: Binding(
              get: { settings.season },
              set: { value in store.update(sport) { $0.season = value } })
          ) {
            ForEach(MapSeason.allCases) { Text($0.title).tag($0) }
          }
          MapLayerToggles(
            setup: settings.mapSetup,
            change: { setup in store.update(sport) { $0.mapSetup = setup } })
          Toggle(
            "Karte über Mobilfunk laden",
            isOn: Binding(
              get: { settings.loadsMapOnMobileData },
              set: { value in store.update(sport) { $0.mobileMapTiles = value } }))
          NavigationLink {
            MapValuesEditorView(sport: sport)
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text("Werte auf der Karte")
              Text(settings.mapValues.map { $0.label(ngpMinutes: settings.ngpMinutes) }
                .joined(separator: ", "))
                .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
            }
          }
        }
        Toggle(
          "Profil und Anstiege der Route",
          isOn: Binding(
            get: { settings.showsRouteProfile },
            set: { value in store.update(sport) { $0.routeProfile = value } }))
        Toggle(
          "Wetterseite",
          isOn: Binding(
            get: { settings.showsWeather },
            set: { value in store.update(sport) { $0.weatherPage = value } }))
        NavigationLink {
          IntervalValuesEditorView(sport: sport)
        } label: {
          VStack(alignment: .leading, spacing: 2) {
            Text("Werte auf der Intervall-Seite")
            Text(settings.intervalValues.map { $0.label(ngpMinutes: settings.ngpMinutes) }
              .joined(separator: ", "))
              .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
          }
        }
        Toggle(
          "Intervall-Hinweise",
          isOn: Binding(
            get: { settings.intervalAlerts },
            set: { value in store.update(sport) { $0.intervalAlerts = value } }))
      }

      Section {
        Toggle(
          "GPS-Sparmodus",
          isOn: Binding(
            get: { settings.hasEnduranceGps },
            set: { value in store.update(sport) { $0.enduranceGps = value } }))
      } header: {
        Text("Akku")
      } footer: {
        Text("Für lange Tage: Die Position wird mit weniger Aufwand bestimmt, Spur und Pace sind weniger genau.")
      }

      Section("Alarme") {
        NavigationLink("Puls und Pace") { AlarmSettingsView(sport: sport) }
        Toggle(
          "Abseits der Route",
          isOn: Binding(
            get: { settings.hasOffRouteAlerts },
            set: { value in store.update(sport) { $0.offRouteAlerts = value } }))
        Toggle(
          "Anstiege der Route",
          isOn: Binding(
            get: { settings.hasClimbAlerts },
            set: { value in store.update(sport) { $0.climbAlerts = value } }))
        Toggle(
          "Steiles Gelände ab 35°",
          isOn: Binding(
            get: { settings.hasSteepAlerts },
            set: { value in store.update(sport) { $0.steepAlerts = value } }))
        Toggle(
          "Wetterumschwung und Gewitter",
          isOn: Binding(
            get: { settings.hasWeatherAlerts },
            set: { value in store.update(sport) { $0.weatherAlerts = value } }))
      }

      Section {
        Button("Zurücksetzen", role: .destructive) { store.reset(sport) }
      }
    }
    .navigationTitle(sport.title)
  }

  /// More pages copy the sport's defaults; fewer drop the last ones
  private func setPageCount(_ count: Int) {
    store.update(sport) { value in
      let defaults = SportSettings.defaults(for: sport).pages
      while value.pages.count < count {
        let template = defaults[safe: value.pages.count] ?? DataPage([.time, .distance, .heartRate])
        value.pages.append(DataPage(template.fields))
      }
      if value.pages.count > count { value.pages = Array(value.pages.prefix(count)) }
    }
  }

  static func lapTitle(_ meters: Double?) -> String {
    guard let meters else { return "Aus" }
    return meters >= 1000 ? "\(Int(meters / 1000)) km" : "\(Int(meters)) m"
  }
}

/// One page as it looks on the recording: the number of fields, and a long
/// press on a field to choose what it shows
struct PageEditorView: View {
  let sport: Sport
  let pageID: UUID
  @Environment(SettingsStore.self) private var store
  @Environment(\.dismiss) private var dismiss
  @State private var editingSlot: Int?

  var body: some View {
    let settings = store.settings(for: sport)
    let pages = settings.pages
    if let index = pages.firstIndex(where: { $0.id == pageID }) {
      let page = pages[index]
      ScrollView {
        VStack(spacing: 8) {
          PagePicture(page: page, sport: sport, settings: settings, scale: 0.9) { slot in
            editingSlot = slot
          }

          Text("Feld lange drücken zum Ändern").font(.caption2).foregroundStyle(.secondary)

          Picker(
            "Felder",
            selection: Binding(
              get: { page.layout },
              set: { layout in
                store.update(sport) {
                  $0.pages[index].layout = layout
                  // Rows of its own belong to the number before
                  $0.pages[index].rows = nil
                }
              })
          ) {
            ForEach(PageLayout.allCases) { layout in Text(layout.title).tag(layout) }
          }
          .frame(height: 50)
        }
      }
      .navigationTitle("Seite \(index + 1)")
      .sheet(
        isPresented: Binding(
          get: { editingSlot != nil }, set: { if !$0 { editingSlot = nil } })
      ) {
        if let slot = editingSlot, slot < page.fields.count {
          NavigationStack {
            FieldPickerView(
              selected: page.fields[slot], ngpMinutes: settings.ngpMinutes,
              picture: { FieldPicture(field: $0, slot: slot, page: page, sport: sport, settings: settings) }
            ) { chosen in
              store.update(sport) { $0.pages[index].set(chosen, at: slot) }
              editingSlot = nil
            }
          }
        }
      }
    } else {
      Text("Seite gelöscht").onAppear { dismiss() }
    }
  }
}

/// The pages of a preset, and where to put them
struct PagePresetView: View {
  let sport: Sport
  let preset: PagePreset
  @Environment(SettingsStore.self) private var store
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    let settings = store.settings(for: sport)
    let pages = preset.dataPages
    List {
      Section {
        ForEach(pages) { page in
          PagePicture(page: page, sport: sport, settings: settings, scale: 0.7)
            .frame(maxWidth: .infinity)
        }
      }
      .listRowBackground(Color.clear)

      if settings.pages.count + pages.count <= SportSettings.maxPages {
        Button(pages.count == 1 ? "Als neue Seite anfügen" : "Als neue Seiten anfügen") {
          put { $0 + pages }
        }
      }
      if pages.count == 1 {
        Section("Seite ersetzen") {
          ForEach(settings.pages.indices, id: \.self) { index in
            Button("Seite \(index + 1)") {
              put { current in
                var changed = current
                if index < changed.count { changed[index] = pages[0] }
                return changed
              }
            }
          }
        }
      }
      Section {
        Button("Alle Seiten ersetzen", role: .destructive) { put { _ in pages } }
      }
    }
    .navigationTitle(preset.name)
  }

  private func put(_ change: ([DataPage]) -> [DataPage]) {
    store.update(sport) { $0.pages = change($0.pages) }
    dismiss()
  }
}

/// The values under the map: how many, and a long press to choose each
struct MapValuesEditorView: View {
  let sport: Sport

  var body: some View {
    ValuesEditorView(
      sport: sport, title: "Karte", height: 80, maxCount: SportSettings.maxMapFields,
      interval: nil, values: \.mapValues, setCount: { $0.setMapFieldCount($1) })
  }
}

/// The values of the interval page, with a step under way as the sample
struct IntervalValuesEditorView: View {
  let sport: Sport

  var body: some View {
    ValuesEditorView(
      sport: sport, title: "Intervall", height: 110, maxCount: SportSettings.maxIntervalFields,
      interval: .preview, values: \.intervalValues, setCount: { $0.setIntervalFieldCount($1) })
  }
}

/// Figures without graphics, beside something else on their page
private struct ValuesEditorView: View {
  let sport: Sport
  let title: String
  /// As high as on the recording
  let height: CGFloat
  let maxCount: Int
  let interval: IntervalStatus?
  let values: WritableKeyPath<SportSettings, [DataField]>
  let setCount: (inout SportSettings, Int) -> Void
  @Environment(SettingsStore.self) private var store
  @State private var editingSlot: Int?

  var body: some View {
    let settings = store.settings(for: sport)
    let fields = settings[keyPath: values]
    ScrollView {
      VStack(spacing: 8) {
        MapValuesGrid(
          fields: fields, snapshot: .preview(for: sport), interval: interval, ngpMinutes: settings.ngpMinutes,
          coloured: settings.colouredValues ?? false,
          onLongPress: { slot in editingSlot = slot }
        )
        .frame(height: height)
        .background(.black)
        .clipShape(RoundedRectangle(cornerRadius: 8))

        Text("Feld lange drücken zum Ändern").font(.caption2).foregroundStyle(.secondary)

        Picker(
          "Felder",
          selection: Binding(
            get: { fields.count },
            set: { count in store.update(sport) { setCount(&$0, count) } })
        ) {
          ForEach(1...maxCount, id: \.self) { count in
            Text(count == 1 ? "1 Feld" : "\(count) Felder").tag(count)
          }
        }
        .frame(height: 50)
      }
    }
    .navigationTitle(title)
    .sheet(
      isPresented: Binding(
        get: { editingSlot != nil }, set: { if !$0 { editingSlot = nil } })
    ) {
      if let slot = editingSlot, slot < fields.count {
        NavigationStack {
          FieldPickerView(
            selected: fields[slot], ngpMinutes: settings.ngpMinutes
          ) { chosen in
            store.update(sport) { $0[keyPath: values][slot] = chosen }
            editingSlot = nil
          }
        }
      }
    }
  }
}

/// A page as the recording draws it, with sample values, then shrunk: drawn
/// smaller, a graphic could take its small form where the recording has room
struct PagePicture: View {
  let page: DataPage
  let sport: Sport
  let settings: SportSettings
  let scale: CGFloat
  var onLongPress: ((Int) -> Void)? = nil

  var body: some View {
    let size = DataPageView.size
    DataPageGrid(
      page: page, snapshot: .preview(for: sport), interval: nil, ngpMinutes: settings.ngpMinutes,
      coloured: settings.colouredValues ?? false, cornerInset: DataPageView.cornerInset,
      onLongPress: onLongPress
    )
    .frame(width: size.width, height: size.height)
    .scaleEffect(scale)
    .frame(width: size.width * scale, height: size.height * scale)
    .background(.black)
    .clipShape(RoundedRectangle(cornerRadius: 40 * scale))
  }
}

/// A graphic field in small, in the form it gets in that slot of the page
struct FieldPicture: View {
  let field: DataField
  let slot: Int
  let page: DataPage
  let sport: Sport
  let settings: SportSettings
  private static let room = CGSize(width: 68, height: 48)

  var body: some View {
    let snapshot = MetricsSnapshot.preview(for: sport)
    let size = cellSize
    let scale: CGFloat = min(Self.room.width / size.width, Self.room.height / size.height)
    GraphicCell(
      field: field, label: field.label(ngpMinutes: settings.ngpMinutes),
      value: field.value(snapshot, interval: nil), snapshot: snapshot, interval: nil, size: size,
      tint: settings.colouredValues == true ? field.tint : .primary,
      style: page.fields[safe: slot] == field ? page.style(slot) : nil
    )
    .frame(width: size.width, height: size.height)
    .scaleEffect(scale)
    .frame(width: Self.room.width, height: Self.room.height)
    .background(.black, in: RoundedRectangle(cornerRadius: 6))
    .accessibilityHidden(true)
  }

  /// With the field in its slot: a graphic gives its row more height
  private var cellSize: CGSize {
    var changed = page
    if changed.fields.indices.contains(slot) { changed.set(field, at: slot) }
    return DataPageGrid.cellSize(
      slot: slot, page: changed, in: DataPageView.size, cornerInset: DataPageView.cornerInset)
  }
}

/// All fields by rubric; a field of several rubrics is listed in each
struct FieldPickerView: View {
  let selected: DataField
  var ngpMinutes: Int = 5
  /// Draws a graphic field; without it there are none to choose, as on the
  /// map, which has no room for them
  var picture: ((DataField) -> FieldPicture)? = nil
  let onPick: (DataField) -> Void
  @Environment(\.dismiss) private var dismiss

  private var withGraphics: Bool { picture != nil }

  var body: some View {
    List {
      ForEach(DataField.Category.allCases.filter { withGraphics || $0 != .graphic }) { category in
        Section(category.rawValue) {
          ForEach(DataField.fields(in: category).filter { withGraphics || !$0.isGraphic }) { field in
            Button {
              onPick(field)
              dismiss()
            } label: {
              HStack {
                if field.isGraphic, let picture { picture(field) }
                VStack(alignment: .leading, spacing: 2) {
                  Text(field.title(ngpMinutes: ngpMinutes))
                  if let explanation = field.explanation(ngpMinutes: ngpMinutes) {
                    Text(explanation).font(.caption2).foregroundStyle(.secondary)
                  }
                }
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
        TextField("https://…", text: $account.serverURL)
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
      if let built = AppBuild.date {
        Section("App auf der Uhr") {
          LabeledContent("Stand") {
            Text(built, format: .dateTime.day().month().hour().minute())
          }
        }
      }
    }
    .navigationTitle("Konto")
  }
}

/// When the app on the watch was built, to tell an old one from a new one:
/// the version stays the same from one transfer by Xcode to the next
enum AppBuild {
  static let date: Date? = {
    // The newest file: a debug build keeps its code beside the executable
    let files = try? FileManager.default.contentsOfDirectory(
      at: Bundle.main.bundleURL, includingPropertiesForKeys: [.contentModificationDateKey])
    return files?
      .compactMap { try? $0.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate }
      .max()
  }()
}
