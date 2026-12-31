import SwiftUI

/// The athlete's routes: which are on the watch, and their offline maps
struct RouteListView: View {
  /// Set before a start: a tap chooses instead of opening
  var chosen: Binding<Int?>?
  @Environment(\.dismiss) private var dismiss
  private let store = RouteStore.shared

  var body: some View {
    List {
      if let chosen {
        Button {
          chosen.wrappedValue = nil
          dismiss()
        } label: {
          row(title: "Ohne Route", detail: nil, isChosen: chosen.wrappedValue == nil)
        }
      }
      ForEach(store.routes) { route in
        if let chosen {
          Button {
            chosen.wrappedValue = route.id
            dismiss()
          } label: {
            row(title: route.name, detail: route, isChosen: chosen.wrappedValue == route.id)
          }
        } else {
          NavigationLink {
            ScrollView { RouteCard(route: route, sport: nil) }.navigationTitle("Route")
          } label: {
            row(title: route.name, detail: route, isChosen: false)
          }
        }
      }
      if store.routes.isEmpty {
        Text("Zeichne oder importiere eine Route in der OpenAthlete-App unter Einstellungen → Routen.")
          .font(.footnote).foregroundStyle(.secondary)
      }
      if let problem = store.problem {
        Text(problem).font(.footnote).foregroundStyle(.orange)
      }
    }
    .navigationTitle("Routen")
    .task { await store.refresh() }
    .refreshable { await store.refresh() }
  }

  private func row(title: String, detail: RouteSummary?, isChosen: Bool) -> some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text(title).lineLimit(2)
        if let detail {
          HStack(spacing: 4) {
            Text(detail.figures)
            if store.map(of: detail.id)?.isComplete == true {
              Image(systemName: "arrow.down.circle.fill").foregroundStyle(.green)
                .accessibilityLabel("Offline-Karte geladen")
            }
          }
          .font(.caption2).foregroundStyle(.secondary)
        }
      }
      Spacer(minLength: 0)
      if isChosen { Image(systemName: "checkmark").foregroundStyle(.tint) }
    }
  }
}

extension RouteSummary {
  /// "12,4 km · ↑ 840 m"
  var figures: String {
    String(format: "%.1f km · ↑ %.0f m", locale: Locale(identifier: "de"), distance / 1000, climb)
  }
}

/// Before the start: which route to follow, and whether its map is here
struct RouteChoice: View {
  let sport: Sport
  @Binding var routeId: Int?
  private let store = RouteStore.shared

  var body: some View {
    let route = store.routes.first { $0.id == routeId }
    VStack(spacing: 6) {
      NavigationLink {
        RouteListView(chosen: $routeId)
      } label: {
        Label(route == nil ? "Route wählen" : "Andere Route", systemImage: "map")
          .frame(maxWidth: .infinity)
      }
      if let route { RouteCard(route: route, sport: sport) }
    }
  }
}

/// A route with its offline map; before a start also with the choice of laps
struct RouteCard: View {
  let route: RouteSummary
  let sport: Sport?
  private let store = RouteStore.shared

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(route.name).font(.headline)
      Text(route.figures).font(.footnote).foregroundStyle(.secondary)
      if !route.waypoints.isEmpty {
        Text(route.waypoints.count == 1 ? "1 Wegpunkt" : "\(route.waypoints.count) Wegpunkte")
          .font(.footnote).foregroundStyle(.secondary)
      }
      if store.held[route.id] == nil {
        Label("Noch nicht auf der Uhr", systemImage: "exclamationmark.triangle")
          .font(.footnote).foregroundStyle(.orange)
      }
      RouteMapState(route: route)
      if let sport, route.waypoints.contains(where: \.lap) {
        WaypointLapsToggle(sport: sport).font(.footnote)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(8)
    .background(.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
  }
}

/// The offline map: on the watch, being loaded, or to be loaded
private struct RouteMapState: View {
  let route: RouteSummary
  @State private var confirmsRemoval = false
  private let store = RouteStore.shared

  var body: some View {
    let stored = store.map(of: route.id)
    if store.loading.contains(route.id) {
      let part = store.maps.first { $0.routeId == route.id && !$0.isComplete }
      ProgressView(value: part?.progress ?? 0) {
        Text("Karte wird geladen").font(.footnote)
      }
      Text("Lass die App dabei offen. Unterbrochen, lädt sie beim nächsten Öffnen weiter.")
        .font(.caption2).foregroundStyle(.secondary)
    } else {
      if stored?.isComplete == true {
        Label("Karte offline bereit", systemImage: "checkmark.circle.fill")
          .font(.footnote).foregroundStyle(.green)
      }
      if let map = route.map, map.isReady,
        stored?.isComplete != true || stored?.version != map.version
      {
        Button {
          store.loadMap(route.id)
        } label: {
          Label(
            stored?.isComplete == true
              ? "Neue Karte laden (\(megabytes(map)) MB)" : "Karte laden (\(megabytes(map)) MB)",
            systemImage: "arrow.down.circle"
          )
          .font(.footnote)
        }
      } else if route.map?.status == "BUILDING" {
        Text("Der Server stellt die Karte gerade zusammen.")
          .font(.caption2).foregroundStyle(.secondary)
      } else if stored == nil {
        Text("Ohne Offline-Karte. In der App unter Routen kannst du sie bereitstellen.")
          .font(.caption2).foregroundStyle(.secondary)
      }
      if stored != nil {
        Button("Karte von der Uhr löschen", role: .destructive) { confirmsRemoval = true }
          .font(.footnote)
          .confirmationDialog("Karte von der Uhr löschen?", isPresented: $confirmsRemoval) {
            Button("Löschen", role: .destructive) { store.removeMap(route.id) }
          }
      }
      if let problem = store.problem {
        Text(problem).font(.caption2).foregroundStyle(.orange)
      }
    }
  }

  private func megabytes(_ map: RouteMapInfo) -> Int { max(1, map.bytes / 1_000_000) }
}

/// The same setting before the start and among the sport's
struct WaypointLapsToggle: View {
  let sport: Sport
  @Environment(SettingsStore.self) private var store

  var body: some View {
    Toggle(
      "Auto-Runde am Wegpunkt",
      isOn: Binding(
        get: { store.settings(for: sport).hasWaypointLaps },
        set: { value in store.update(sport) { $0.waypointLaps = value } }))
  }
}

/// How near a waypoint counts as reached: for its lap, its notice and the
/// values to the next one
struct WaypointRadiusPicker: View {
  let sport: Sport
  @Environment(SettingsStore.self) private var store

  var body: some View {
    Picker(
      "Wegpunkt erreicht ab",
      selection: Binding(
        get: { store.settings(for: sport).waypointReach },
        set: { value in store.update(sport) { $0.waypointRadius = value } })
    ) {
      ForEach(choices, id: \.self) { metres in
        Text("\(Int(metres)) m").tag(metres)
      }
    }
  }

  /// With a value set in the app that is not among the watch's
  private var choices: [Double] {
    let current = store.settings(for: sport).waypointReach
    let radii = SportSettings.waypointRadii
    return radii.contains(current) ? radii : (radii + [current]).sorted()
  }
}

// MARK: - During the recording

/// What the route has to say, for 5 s over whatever page is shown
struct RouteNotice: Identifiable {
  enum Kind {
    /// With the lap it closed, if it did, and what comes next
    case waypoint(name: String, lap: LapMetrics?, next: RouteTarget)
    case finished
    /// With the direction of travel, for the arrow
    case left(RouteStatus.OffRoute, course: Double?)
    /// At the foot of a climb, with all of it
    case climb(RouteClimbStatus)
    /// At its top, with the next one, if the route has another
    case climbed(next: RouteClimbStatus?)
    /// Shortly before steep ground beside the route, or already there
    case steep(SteepStretch, ahead: Double)
    /// So much of the route has no heights to look for steep ground in
    case steepUnknown(metres: Double)
    case weather(WeatherNotice)
  }
  let id = UUID()
  var kind: Kind
}

struct RouteNoticeOverlay: View {
  let notice: RouteNotice
  let onDismiss: () -> Void

  var body: some View {
    Group {
      switch notice.kind {
      case .waypoint(let name, let lap, let next): waypoint(name, lap, next)
      case .finished:
        VStack(spacing: 6) {
          Image(systemName: "flag.checkered").font(.largeTitle)
          Text("Ziel erreicht").font(.headline)
        }
      case .left(let off, let course): left(off, course)
      case .climb(let climb): self.climb(climb)
      case .climbed(let next): climbed(next)
      case .steep(let stretch, let ahead): steep(stretch, ahead)
      case .weather(let notice): WeatherNoticeView(notice: notice)
      case .steepUnknown(let metres):
        VStack(alignment: .leading, spacing: 4) {
          Label("Höhendaten fehlen", systemImage: "questionmark.circle.fill")
            .font(.headline).foregroundStyle(.orange).lineLimit(2)
          Text(
            "Auf \(Self.text(Format.distance(metres))) der Route kann die Uhr nicht vor steilem "
              + "Gelände warnen. Lade dafür ein Kartengebiet."
          )
          .font(.footnote)
        }
        .padding(10)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(.black)
    .onTapGesture(perform: onDismiss)
  }

  private func waypoint(_ name: String, _ lap: LapMetrics?, _ next: RouteTarget) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Label(name, systemImage: "mappin.circle.fill")
        .font(.headline).foregroundStyle(.pink).lineLimit(2)
      if let lap {
        Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 2) {
          GridRow {
            figure("LR-ZEIT", Format.duration(lap.time))
            figure("LR-DISTANZ", Self.text(Format.distance(lap.distance)))
          }
          GridRow {
            figure("LR-AUFSTIEG", Self.text(Format.meters(lap.ascent)))
            figure("LR-VAM Ø", Format.integer(lap.averageAscentSpeed))
          }
        }
      }
      Divider().padding(.vertical, 1)
      Text("Weiter: \(next.name)").font(.footnote.weight(.semibold)).lineLimit(1)
      Text(
        "\(Self.text(Format.distance(next.distance))) · ↑ \(Self.text(Format.meters(next.ascent))) · \(Format.duration(next.time))"
      )
      .font(.caption2).foregroundStyle(.secondary).monospacedDigit()
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private func climb(_ climb: RouteClimbStatus) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Label(climb.title, systemImage: "arrow.up.right.circle.fill")
        .font(.headline).foregroundStyle(.orange).lineLimit(2)
      Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 2) {
        GridRow {
          figure("ANST-DISTANZ", Self.text(Format.distance(climb.distance)))
          figure("ANST-AUFSTIEG", Self.text(Format.meters(climb.ascent)))
        }
        GridRow {
          figure("ANST-STEIGUNG Ø", "\(Format.integer(climb.grade)) %")
          figure("ANST-ETE", Format.duration(climb.time))
        }
      }
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private func climbed(_ next: RouteClimbStatus?) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Label("Anstieg geschafft", systemImage: "checkmark.circle.fill")
        .font(.headline).foregroundStyle(.green).lineLimit(2)
      Divider().padding(.vertical, 1)
      if let next {
        Text("Weiter: \(RouteClimbPage.title(next))")
          .font(.footnote.weight(.semibold)).lineLimit(2)
        Text(
          "\(Self.text(Format.distance(next.distance))) · ↑ \(Self.text(Format.meters(next.ascent))) · \(Format.integer(next.grade)) %"
        )
        .font(.caption2).foregroundStyle(.secondary).monospacedDigit()
      } else {
        Text("Kein Anstieg mehr voraus").font(.footnote.weight(.semibold))
      }
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private func steep(_ stretch: SteepStretch, _ ahead: Double) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Label("Steiles Gelände", systemImage: "exclamationmark.triangle.fill")
        .font(.headline).foregroundStyle(.orange).lineLimit(2)
      Text(ahead > 0 ? "in \(Self.text(Format.distance(ahead)))" : "ab hier")
        .font(.footnote.weight(.semibold))
      Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 2) {
        GridRow {
          figure("BIS ZU", "\(Int(stretch.steepest))°")
          figure("LÄNGE", Self.text(Format.distance(stretch.length)))
        }
      }
      Text("Ersetzt nicht deinen Blick ins Gelände.")
        .font(.caption2).foregroundStyle(.secondary)
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private func figure(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(label).font(.system(size: 10, weight: .semibold)).foregroundStyle(.secondary)
      Text(value).font(.system(size: 20, weight: .semibold, design: .rounded)).monospacedDigit()
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }

  private static func text(_ value: FieldValue) -> String { "\(value.text) \(value.unit)" }

  private func left(_ off: RouteStatus.OffRoute, _ course: Double?) -> some View {
    VStack(spacing: 6) {
      Text("Abseits der Route").font(.headline).foregroundStyle(.orange)
      // From where one is heading; standing, the watch only knows north
      Image(systemName: "arrow.up.circle.fill")
        .font(.system(size: 56))
        .foregroundStyle(.orange)
        .rotationEffect(.degrees(off.bearing - (course ?? 0)))
        .accessibilityHidden(true)
      Text(Self.text(Format.distance(off.distance)))
        .font(.system(size: 28, weight: .semibold, design: .rounded)).monospacedDigit()
      Text(
        course == nil
          ? "Route im \(Self.compass(off.bearing)), Pfeil von Norden aus" : "Zurück zur Route"
      )
      .font(.caption2).foregroundStyle(.secondary)
    }
  }

  static func compass(_ bearing: Double) -> String {
    let names = [
      "Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten",
    ]
    return names[Int((bearing / 45).rounded()) % 8]
  }
}

/// On the map, the next waypoint with what is left to it; off the route, how
/// far it is
struct RouteChip: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    if let route = workout.pageValues(shown: isShown).snapshot.route {
      Group {
        if let off = route.offRoute {
          let distance = Format.distance(off.distance)
          Text("Abseits \(distance.text) \(distance.unit)")
            .foregroundStyle(.black)
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .background(.orange, in: Capsule())
        } else {
          let distance = Format.distance(route.waypoint.distance)
          HStack(spacing: 4) {
            Text(route.waypoint.name).lineLimit(1)
            Text("\(distance.text) \(distance.unit)").monospacedDigit().fixedSize()
          }
          .foregroundStyle(.white)
          .padding(.horizontal, 8)
          .padding(.vertical, 2)
          .background(.black.opacity(0.7), in: Capsule())
        }
      }
      .font(.system(size: 12, weight: .semibold))
      .padding(.horizontal, 24)
      .allowsHitTesting(false)
    }
  }
}
