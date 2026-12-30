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
  let chosen: MapOverlay
  /// nil leaves it as it is
  let choose: (MapOverlay?) -> Void

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        HStack {
          Text("Ebenen").font(.headline)
          Spacer()
          MapButton(symbol: "xmark", label: "Schließen", tint: .gray.opacity(0.4), size: 28) {
            choose(nil)
          }
        }
        ForEach(MapOverlay.allCases) { overlay in
          Button {
            choose(overlay)
          } label: {
            HStack {
              Text(overlay.title)
              Spacer()
              if overlay == chosen { Image(systemName: "checkmark").foregroundStyle(.green) }
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(.gray.opacity(0.25), in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(overlay == chosen ? .isSelected : [])
        }
        Text(
          "Aus Höhen im Abstand von etwa 13 m: Kleine Stufen fehlen. "
            + "Ersetzt weder den Lawinenlagebericht noch deinen Blick ins Gelände."
        )
        .font(.caption2)
        .foregroundStyle(.secondary)
      }
      .padding(.horizontal, 12)
      .padding(.top, 34)
      .padding(.bottom, 30)
    }
    .background(.black)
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
