import SwiftUI

/// The map page: OpenTopoMap to the edges of the display, the track and the
/// position. A finger moves the map, plus and minus zoom, and the button in
/// the corner goes back to following the athlete. The Digital Crown stays
/// with the recording's pages, so it always leads away from the map.
struct MapPageView: View {
  @Environment(WorkoutManager.self) private var workout
  @State private var level = 0
  /// The middle of a map moved by hand; nil follows the position
  @State private var movedCenter: CGPoint?
  @State private var dragStart: CGPoint?

  /// Close to far, each half the scale of the one before: from about 200 m
  /// to 3.4 km across the display at 47° north
  static let zooms = [17, 16, 15, 14, 13]

  var body: some View {
    let zoom = Self.zooms[level]
    if let position = workout.position ?? workout.route.last {
      let center = movedCenter ?? position
      TileMapView(center: center, position: position, track: workout.route, zoom: zoom)
        .contentShape(Rectangle())
        // Before the pages' own swipe, which would turn the page instead
        .highPriorityGesture(drag(from: center, zoom: zoom))
        .onTapGesture(count: 2) { change(by: -1) }
        .ignoresSafeArea()
        // The system's clock is white, and so is much of the map
        .overlay(alignment: .top) {
          LinearGradient(
            colors: [.black.opacity(0.75), .black.opacity(0.5), .clear],
            startPoint: .top, endPoint: .bottom
          )
          .frame(height: 56)
          .frame(maxHeight: .infinity, alignment: .top)
          .ignoresSafeArea()
          .allowsHitTesting(false)
        }
        // On the clock's line, clear of the round corner and the buttons
        .overlay {
          ScaleBar(center: center, zoom: zoom)
            .padding(.leading, 22)
            .padding(.top, 18)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .ignoresSafeArea()
        }
        .overlay(alignment: .leading) {
          ZoomControl(level: level, count: Self.zooms.count, change: change)
        }
        .overlay(alignment: .bottomTrailing) {
          if movedCenter != nil {
            MapButton(symbol: "location.fill", label: "Zu meiner Position") {
              withAnimation(.easeOut(duration: 0.25)) { movedCenter = nil }
            }
          }
        }
        // In the bottom margin, below the buttons, where the corners are
        // still wide enough apart for the source line
        .overlay {
          MapFooter()
            .padding(.bottom, 12)
            .frame(maxHeight: .infinity, alignment: .bottom)
            .ignoresSafeArea()
        }
        // The next look at the map starts where the athlete is
        .onDisappear { movedCenter = nil }
    } else {
      VStack(spacing: 6) {
        Image(systemName: "location.slash").font(.title2)
        Text("Warte auf GPS").font(.footnote)
      }
      .foregroundStyle(.secondary)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  private func drag(from center: CGPoint, zoom: Int) -> some Gesture {
    DragGesture(minimumDistance: 5)
      .onChanged { value in
        let start = dragStart ?? center
        dragStart = start
        let scale = CGFloat(1 << zoom) * TileMapView.tileSize
        movedCenter = CGPoint(
          x: min(1, max(0, start.x - value.translation.width / scale)),
          y: min(1, max(0, start.y - value.translation.height / scale)))
      }
      .onEnded { _ in dragStart = nil }
  }

  private func change(by step: Int) {
    level = min(Self.zooms.count - 1, max(0, level + step))
  }
}

/// Plus, a dot for each zoom level with the current one lit, and minus
private struct ZoomControl: View {
  let level: Int
  let count: Int
  let change: (Int) -> Void

  var body: some View {
    VStack(spacing: 2) {
      MapButton(symbol: "plus", label: "Vergrößern") { change(-1) }
        .disabled(level == 0)
      VStack(spacing: 3) {
        ForEach(0..<count, id: \.self) { index in
          Capsule()
            .fill(index == level ? Color.white : Color.white.opacity(0.4))
            .frame(width: 5, height: index == level ? 11 : 5)
        }
      }
      .padding(.horizontal, 4)
      .padding(.vertical, 5)
      .background(.black.opacity(0.65), in: Capsule())
      .accessibilityElement()
      .accessibilityLabel("Zoomstufe \(count - level) von \(count)")
      MapButton(symbol: "minus", label: "Verkleinern") { change(1) }
        .disabled(level == count - 1)
    }
    .animation(.easeOut(duration: 0.15), value: level)
  }
}

/// A round button on the map: 34 pt to see, 44 pt to hit
private struct MapButton: View {
  let symbol: String
  let label: String
  let action: () -> Void
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: 16, weight: .bold))
        .foregroundStyle(.white.opacity(isEnabled ? 1 : 0.35))
        .frame(width: 34, height: 34)
        .background(.black.opacity(0.65), in: Circle())
        .frame(width: 44, height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(MapButtonStyle())
    .accessibilityLabel(label)
  }
}

/// The plain style fades a disabled button until its symbol is gone on a
/// light map
private struct MapButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.opacity(configuration.isPressed ? 0.6 : 1)
  }
}

/// A round length and the bar it takes on the map
private struct ScaleBar: View {
  let center: CGPoint
  let zoom: Int

  var body: some View {
    let metres = WebMercator.metresPerPoint(
      latitude: WebMercator.latitude(ofWorldY: center.y), zoom: zoom,
      tileSize: TileMapView.tileSize)
    let length = Self.length(under: metres * 60)
    VStack(alignment: .leading, spacing: 1) {
      Text(length >= 1000 ? "\(Int(length / 1000)) km" : "\(Int(length)) m")
        .font(.system(size: 11, weight: .semibold))
      Rectangle().frame(width: length / metres, height: 2)
    }
    .foregroundStyle(.white)
    .padding(.horizontal, 6)
    .padding(.vertical, 3)
    .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 6))
    .allowsHitTesting(false)
  }

  /// The longest of 1, 2 or 5 times a power of ten that fits
  static func length(under metres: Double) -> Double {
    let power = pow(10, floor(log10(metres)))
    return ([5, 2, 1].first { $0 * power <= metres } ?? 1) * power
  }
}

/// Distance and time, why tiles are missing, and the source of the map. On
/// its own, as it changes each second and the map does not.
private struct MapFooter: View {
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    VStack(spacing: 1) {
      // A grey map says why it is grey
      if let problem = TileStore.shared.problem {
        Text(problem)
          .font(.system(size: 11, weight: .semibold))
          .padding(.horizontal, 6)
          .background(.orange, in: Capsule())
          .foregroundStyle(.black)
      }
      let distance = Format.distance(workout.snapshot.distance)
      Text("\(distance.text) \(distance.unit) · \(Format.duration(workout.snapshot.activeTime))")
        .font(.caption2.weight(.semibold))
        .monospacedDigit()
        .padding(.horizontal, 8)
        .padding(.vertical, 2)
        .background(.black.opacity(0.65), in: Capsule())
      // Shown at all times, as the tiles' licence asks
      Text(TileStore.shared.source.attribution)
        .font(.system(size: 8))
        .foregroundStyle(.black)
        .padding(.horizontal, 3)
        .background(.white.opacity(0.7), ignoresSafeAreaEdges: [])
    }
    .allowsHitTesting(false)
  }
}
