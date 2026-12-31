import SwiftUI

/// Opens the map's settings
struct OverlayButton: View {
  let isActive: Bool
  let action: () -> Void

  var body: some View {
    MapButton(
      symbol: "square.3.layers.3d", label: "Karte einstellen",
      tint: isActive ? .blue : .black.opacity(0.7), size: 32, action: action)
  }
}

/// The map's look, its layers and what lies over it, as a sheet. Each choice
/// counts at once, for the next time too; it stays open until it is closed.
struct MapSetupView: View {
  let setup: MapSetup
  let change: (MapSetup) -> Void
  /// North up or turned with the athlete; nil where nobody moves
  var turns: Binding<Bool>?
  /// The avalanche bulletins can be read from here
  var hasBulletins = false
  @Environment(\.dismiss) private var dismiss
  private let store = VectorMapStore.shared

  var body: some View {
    NavigationStack {
      List {
        if store.map != nil {
          Section("Kartenart") {
            row("Vektorkarte", isChosen: store.isChosen) { store.choose(true) }
            row("Bildkarte", isChosen: !store.isChosen) { store.choose(false) }
          }
        }
        if store.active != nil {
          looks
          layers
          overlays
        } else {
          Text(
            "Kartenbild, Ebenen und Hangneigung gibt es auf der Vektorkarte. Gebiete dafür wählst "
              + "du in der OpenAthlete-App: Einstellungen, Apple Watch, Karten.")
            .font(.footnote).foregroundStyle(.secondary)
        }
        if hasBulletins {
          NavigationLink {
            AvalancheListView()
          } label: {
            Label("Lawinenlagebericht", systemImage: "mountain.2")
          }
        }
        if let turns {
          Section("Ausrichtung") {
            Toggle("In Gehrichtung", isOn: turns)
          }
        }
      }
      .navigationTitle("Karte")
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button {
            dismiss()
          } label: {
            Image(systemName: "checkmark")
          }
          .accessibilityLabel("Karte übernehmen")
        }
      }
    }
  }

  private var looks: some View {
    Section {
      ForEach(MapSeason.allCases) { season in
        row(season.title, isChosen: season == setup.season) { change(\.season, season) }
      }
    } header: {
      Text("Kartenbild")
    } footer: {
      switch setup.season {
      case .summer: EmptyView()
      case .winter:
        Text(
          "Skitouren violett, Loipen türkis, Rodelbahnen orange, Pisten in der Farbe ihrer "
            + "Schwierigkeit. Eine eingezeichnete Tour sagt nichts über die Lawinengefahr.")
      case .bike:
        Text(
          "Radrouten und Radwege pink, MTB-Routen orange, unbefestigte Wege gestrichelt, schwere "
            + "Trails ab S3 gepunktet. Fehlen die Routen, tippe beim Gebiet in der App auf „Karte aktualisieren“.")
      }
    }
  }

  private var layers: some View {
    Section("Auf der Karte") { MapLayerToggles(setup: setup, change: change) }
  }

  private var overlays: some View {
    Section {
      ForEach(MapOverlay.allCases) { overlay in
        row(overlay.title, isChosen: overlay == setup.overlay) { change(\.overlay, overlay) }
      }
    } header: {
      Text("Hänge")
    } footer: {
      VStack(alignment: .leading, spacing: 6) {
        Text(
          "Rot schraffiert: Höhe und Richtung, die der Lagebericht nennt, ab 30°. Blass: andere "
            + "Hänge ab 30°. Auch sie sind nicht sicher.")
        Text("Grau schraffiert: Der Bericht ist abgelaufen, höchstens von vorgestern.")
        Text(
          "Aus Höhen im Abstand von etwa 13 m: Kleine Stufen fehlen. "
            + "Ersetzt weder den Lawinenlagebericht noch deinen Blick ins Gelände.")
      }
    }
  }

  private func change<Value>(_ part: WritableKeyPath<MapSetup, Value>, _ value: Value) {
    var new = setup
    new[keyPath: part] = value
    change(new)
  }

  private func row(_ title: String, isChosen: Bool, choose: @escaping () -> Void) -> some View {
    Button(action: choose) {
      HStack {
        Text(title)
        Spacer()
        if isChosen { Image(systemName: "checkmark").foregroundStyle(.green) }
      }
    }
    .accessibilityAddTraits(isChosen ? .isSelected : [])
  }
}

/// What the vector map shows in the look that is chosen
struct MapLayerToggles: View {
  let setup: MapSetup
  let change: (MapSetup) -> Void

  var body: some View {
    ForEach(setup.season.layers) { layer in
      Toggle(
        layer.title,
        isOn: Binding(get: { setup.shows(layer) }, set: { change(setup.showing(layer, $0)) }))
    }
  }
}

/// The colours of the slope, each with the degrees it begins at
struct SlopeLegend: View {
  var body: some View {
    HStack(spacing: 0) {
      ForEach(Slope.classes, id: \.from) { entry in
        Text("\(entry.from)°")
          .font(.system(size: 8, weight: .bold))
          .foregroundStyle(entry.from < 40 ? .black : .white)
          .frame(width: 17, height: 12)
          .background(entry.color.color)
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 3))
    .accessibilityElement()
    .accessibilityLabel("Hangneigung ab 30 Grad, in Farben")
    .allowsHitTesting(false)
  }
}

/// What the colours over the map mean
struct OverlayLegend: View {
  let overlay: MapOverlay
  /// The middle of the map, in the projection's units
  let center: CGPoint

  var body: some View {
    switch overlay {
    case .none: EmptyView()
    case .slope: SlopeLegend()
    case .avalanche:
      HStack(spacing: 4) {
        switch TileStore.shared.look.avalanche?.part(at: SIMD2(center.x, center.y))?.state {
        case .valid: swatch(.red, "im Bericht")
        case .old: swatch(.gray, "im alten Bericht")
        default: EmptyView()
        }
        swatch(AvalancheLayer.steep.color, "ab 30°")
      }
      .padding(.horizontal, 4)
      .padding(.vertical, 2)
      .background(.black.opacity(0.7), in: RoundedRectangle(cornerRadius: 4))
      .accessibilityElement(children: .combine)
      .allowsHitTesting(false)
    }
  }

  private func swatch(_ color: Color, _ text: String) -> some View {
    HStack(spacing: 2) {
      Rectangle().fill(color).frame(width: 7, height: 7)
      Text(text).font(.system(size: 8, weight: .semibold)).foregroundStyle(.white)
    }
  }
}

/// A line over the map about its overlay
struct OverlayNote: Equatable {
  enum Urgency { case plain, missing, outdated }

  var text: String
  var urgency: Urgency
}

extension OverlayNote {
  init(_ state: AvalancheState) {
    switch state {
    case .valid(let bulletin):
      let level = bulletin.level > 0 ? "Stufe \(bulletin.level)" : "Lagebericht"
      self.init(text: "\(level), bis \(AvalancheText.time(bulletin.validTo))", urgency: .plain)
    case .old(_, let days):
      self.init(
        text: "Lagebericht von \(AvalancheText.ago(days)), abgelaufen", urgency: .outdated)
    case .none:
      self.init(text: "Kein aktueller Lagebericht", urgency: .missing)
    }
  }
}

/// What there is to say about the overlay in the middle of the map
struct OverlayNotes: View {
  let center: CGPoint
  var onlyWarnings = false

  var body: some View {
    if let note = TileStore.shared.overlayNote(at: center),
      !onlyWarnings || note.urgency != .plain
    {
      OverlayNoteView(note: note).allowsHitTesting(false)
    }
  }
}

struct OverlayNoteView: View {
  let note: OverlayNote

  var body: some View {
    Text(note.text)
      .font(.system(size: 11, weight: .bold))
      .multilineTextAlignment(.center)
      .padding(.horizontal, 6)
      .padding(.vertical, 1)
      .background(background, in: RoundedRectangle(cornerRadius: 6))
      .foregroundStyle(note.urgency == .missing ? .black : .white)
      .accessibilityIdentifier("overlay-note")
  }

  private var background: Color {
    switch note.urgency {
    case .plain: return .black.opacity(0.7)
    case .missing: return .orange
    case .outdated: return Color(red: 0.78, green: 0.05, blue: 0.1)
    }
  }
}
