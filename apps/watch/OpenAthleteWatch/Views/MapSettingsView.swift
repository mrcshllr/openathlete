import SwiftUI

/// The vector maps on the watch, chosen in the OpenAthlete app, and which kind
/// of map the map page shows
struct MapSettingsView: View {
  private let store = VectorMapStore.shared
  private let tiles = TileStore.shared

  var body: some View {
    List {
      if let problem = store.problem {
        Text(problem).font(.footnote).foregroundStyle(.red)
      }
      Section {
        ForEach(store.areas) { area in
          if store.held[area.mapAreaId] != nil, store.isChosen {
            NavigationLink {
              MapRegionView(areaId: area.mapAreaId)
            } label: {
              row(area)
            }
          } else {
            row(area)
          }
        }
        if store.hasTrial { trial }
      } header: {
        Text("Gebiete")
      } footer: {
        Text(
          "Neue Gebiete wählst du in der OpenAthlete-App: Einstellungen, Apple Watch, Karten.")
      }
      Section {
        kind("Vektorkarte", isVector: true)
        kind("Bildkarte", isVector: false)
      } header: {
        Text("Kartenart")
      } footer: {
        Text("Außerhalb deiner Gebiete zeigt auch die Vektorkarte die Bildkarte.")
      }
      if !store.sources.isEmpty {
        NavigationLink("Quellen") { MapSourcesView() }
      }
      if tiles.timing.count > 0 {
        Section {
          LabeledContent("Kacheln") { Text("\(tiles.timing.count)") }
          LabeledContent("Im Schnitt") { Text(Self.milliseconds(tiles.timing.mean)) }
          LabeledContent("Längste") { Text(Self.milliseconds(tiles.timing.longest)) }
        } header: {
          Text("Zeichnen")
        } footer: {
          Text("Seit dem Öffnen der App.")
        }
      }
    }
    .navigationTitle("Karten")
    .refreshable { await store.refresh() }
    .task {
      await store.refresh()
      // An area just chosen in the app takes the server some seconds to cut
      while !Task.isCancelled {
        do { try await Task.sleep(for: .seconds(8)) } catch { return }
        if store.areas.contains(where: { $0.status == "BUILDING" }) { await store.refresh() }
      }
    }
  }

  private func row(_ area: MapArea) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(area.name)
      if let percent = store.loading[area.mapAreaId] {
        ProgressView(value: Double(percent), total: 100).tint(.green)
        Text("Lädt, \(percent) %").font(.caption2).foregroundStyle(.secondary)
      } else {
        Text(state(of: area)).font(.caption2)
          .foregroundStyle(area.status == "FAILED" ? Color.orange : Color.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }

  private func state(of area: MapArea) -> String {
    switch area.status {
    case "BUILDING": return "Wird erstellt"
    case "FAILED":
      return area.failure == "OUTSIDE" ? "Dafür gibt es keine Karte" : "Nicht erstellt, siehe App"
    default:
      return store.held[area.mapAreaId] == nil
        ? "Noch nicht geladen" : "\(max(1, area.bytes / 1_000_000)) MB"
    }
  }

  @ViewBuilder private var trial: some View {
    if store.isChosen {
      NavigationLink("Garmisch (Versuch)") { MapRegionView(areaId: nil) }
    } else {
      Text("Garmisch (Versuch)")
    }
    Button("Versuch löschen", role: .destructive) { store.removeTrial() }
  }

  private func kind(_ title: String, isVector: Bool) -> some View {
    Button {
      store.choose(isVector)
      Task { await store.refresh() }
    } label: {
      HStack {
        Text(title)
        Spacer()
        if store.isChosen == isVector { Image(systemName: "checkmark").foregroundStyle(.green) }
      }
    }
    .accessibilityAddTraits(store.isChosen == isVector ? .isSelected : [])
  }

  private static func milliseconds(_ time: TimeInterval) -> String {
    "\(Int((time * 1000).rounded())) ms"
  }
}

/// An area without a recording, to look around in from anywhere: the crown
/// zooms, a finger moves the map
struct MapRegionView: View {
  /// nil is the trial region
  let areaId: Int?
  @State private var start: CGPoint?
  @State private var camera = MapCamera()
  @State private var crown = 0.0
  @State private var crownTurn = CrownTurn()
  @State private var isSettingUp = false
  /// To look around with; each sport has its own for the recording
  @AppStorage("mapRegionOverlay") private var overlay = MapOverlay.none
  @AppStorage("mapRegionSeason") private var season = MapSeason.summer
  @State private var hidden: Set<MapLayer> = []
  @FocusState private var hasCrown: Bool

  var body: some View {
    Group {
      if let start {
        map(from: start)
      } else {
        ProgressView()
      }
    }
    .onAppear {
      if start == nil { start = VectorMapStore.shared.middle(of: areaId) }
      // The whole area's middle is seen best from a little higher
      if camera.turns == 0 { camera.zoom(in: -3 * MapZoom.stepsPerLevel) }
    }
  }

  private func map(from start: CGPoint) -> some View {
    let center = camera.movedCenter ?? start
    return TileMapView(
      center: center, position: nil, track: [], zoom: camera.zoom,
      setup: MapSetup(season: season, overlay: overlay, hidden: hidden)
    )
      .contentShape(Rectangle())
      .highPriorityGesture(camera.drag(from: start))
      .overlay(alignment: .bottom) {
        VStack(spacing: 3) {
          OverlayLegend(overlay: overlay, center: center)
          ScaleBar(center: center, zoom: camera.zoom)
          MapSource(center: center)
        }
        .padding(.bottom, 12)
      }
      .overlay(alignment: .trailing) { ZoomLevels(camera: camera).padding(.trailing, 5) }
      .overlay(alignment: .leading) {
        OverlayButton(isActive: overlay != .none) { isSettingUp = true }.padding(.leading, 4)
      }
      .ignoresSafeArea()
      .sheet(
        isPresented: $isSettingUp,
        onDismiss: {
          hasCrown = true
          camera.fit()
        }
      ) {
        MapSetupView(
          setup: MapSetup(season: season, overlay: overlay, hidden: hidden),
          change: {
            season = $0.season
            overlay = $0.overlay
            hidden = $0.hidden
          })
      }
      .focusable()
      .focused($hasCrown)
      .onAppear { hasCrown = true }
      .digitalCrownRotation(
        $crown, from: -CrownTurn.range, through: CrownTurn.range, by: MapZoom.crownStep,
        sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true
      )
      .digitalCrownAccessory(.hidden)
      .onChange(of: crown) { _, value in
        let steps = crownTurn.steps(to: value, of: MapZoom.crownStep)
        if steps != 0 { camera.zoom(in: steps) }
      }
  }
}

/// Everyone whose data is in the vector map
private struct MapSourcesView: View {
  @State private var sources: [MapArea.Source] = []

  var body: some View {
    List {
      Section {
        ForEach(sources, id: \.self) { source in
          VStack(alignment: .leading, spacing: 2) {
            Text(source.name).font(.footnote.weight(.semibold))
            Text(source.producer).font(.caption2)
            Text(source.license).font(.caption2).foregroundStyle(.secondary)
          }
        }
      } footer: {
        Text(
          "Verändert: Höhen von Mapterhorn umgerechnet, Höhenlinien daraus berechnet und geglättet.")
      }
    }
    .navigationTitle("Quellen")
    .onAppear { sources = VectorMapStore.shared.sources }
  }
}
