import SwiftUI

/// Opens the choice of what lies over the map
struct OverlayButton: View {
  let isActive: Bool
  let action: () -> Void

  var body: some View {
    MapButton(
      symbol: "square.3.layers.3d", label: "Kartenebenen",
      tint: isActive ? .blue : .black.opacity(0.7), size: 32, action: action)
  }
}

/// What can lie over the map. In the map's own view, not a sheet: the Digital
/// Crown would not come back to the map after one.
struct OverlayChoice: View {
  let overlay: MapOverlay
  let season: MapSeason
  let choose: (MapOverlay, MapSeason) -> Void
  let onDone: () -> Void

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        HStack {
          Text("Ebenen").font(.headline)
          Spacer()
          MapButton(
            symbol: "xmark", label: "Schließen", tint: .gray.opacity(0.4), size: 28, action: onDone)
        }
        ForEach(MapOverlay.allCases) { entry in
          row(entry.title, isChosen: entry == overlay) { choose(entry, season) }
        }
        Text("Kartenbild").font(.headline).padding(.top, 6)
        ForEach(MapSeason.allCases) { entry in
          row(entry.title, isChosen: entry == season) { choose(overlay, entry) }
        }
        Text(
          "Winter: Skitouren violett, Loipen türkis, Rodelbahnen orange, Pisten in der Farbe ihrer "
            + "Schwierigkeit. Nur auf der Vektorkarte. Eine eingezeichnete Tour sagt nichts über die "
            + "Lawinengefahr.")
          .font(.caption2)
          .foregroundStyle(.secondary)
        Group {
          Text(
            "Rot schraffiert: Höhe und Richtung, die der Lagebericht nennt, ab 30°. Blass: andere Hänge "
              + "ab 30°. Auch sie sind nicht sicher.")
          Text("Grau schraffiert: Der Bericht ist abgelaufen, höchstens von vorgestern.")
          Text(
            "Aus Höhen im Abstand von etwa 13 m: Kleine Stufen fehlen. "
              + "Ersetzt weder den Lawinenlagebericht noch deinen Blick ins Gelände.")
        }
        .font(.caption2)
        .foregroundStyle(.secondary)
      }
      .padding(.horizontal, 12)
      .padding(.top, 34)
      .padding(.bottom, 30)
    }
    .background(.black)
  }

  /// Chosen, the map shows at once
  private func row(_ title: String, isChosen: Bool, choose: @escaping () -> Void) -> some View {
    Button {
      choose()
      onDone()
    } label: {
      HStack {
        Text(title)
        Spacer()
        if isChosen { Image(systemName: "checkmark").foregroundStyle(.green) }
      }
      .padding(.horizontal, 12)
      .frame(maxWidth: .infinity, minHeight: 44)
      .background(.gray.opacity(0.25), in: RoundedRectangle(cornerRadius: 10))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(isChosen ? .isSelected : [])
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
