import SwiftUI

/// Which map the map page shows, and the vector map's trial region
struct MapSettingsView: View {
  private let store = VectorMapStore.shared
  private let tiles = TileStore.shared

  var body: some View {
    List {
      Section {
        kind("Bildkarte", isVector: false)
        kind("Vektorkarte", isVector: true).disabled(store.map == nil)
      } header: {
        Text("Kartenart")
      } footer: {
        Text("Außerhalb des geladenen Gebiets zeigt auch die Vektorkarte die Bildkarte.")
      }
      Section {
        if store.isLoading {
          HStack {
            ProgressView().frame(width: 24)
            Text("Lädt. Die App muss offen bleiben.").font(.footnote)
          }
        } else {
          if store.map != nil {
            LabeledContent("Größe") { Text("\(max(1, store.bytes / 1_000_000)) MB") }
          }
          Button(store.map == nil ? "Karte laden" : "Neu laden", systemImage: "arrow.down.circle") {
            store.load()
          }
          if store.map != nil {
            Button("Löschen", role: .destructive) { store.remove() }
          }
        }
        if let problem = store.problem {
          Text(problem).font(.footnote).foregroundStyle(.red)
        }
      } header: {
        Text(VectorMapStore.regionName)
      } footer: {
        Text("Versuch mit etwa 20 × 20 km.")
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
    .navigationTitle("Karte")
  }

  private func kind(_ title: String, isVector: Bool) -> some View {
    Button {
      store.choose(isVector)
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

/// Everyone whose data is in the vector map
private struct MapSourcesView: View {
  private let store = VectorMapStore.shared

  var body: some View {
    List {
      Section {
        ForEach(store.sources, id: \.self) { source in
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
  }
}
