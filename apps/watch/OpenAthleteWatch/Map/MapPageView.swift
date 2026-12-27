import Observation
import SwiftUI

/// The scale of the map, turned with the Digital Crown
@Observable
final class MapZoom {
  /// Close to far, each half the scale of the one before: from about 200 m
  /// to 3.4 km across the display at 47° north
  static let zooms = [17, 16, 15, 14, 13]

  private(set) var level = 0
  /// Counts the crown's steps, also those at either end: each shows the scale
  private(set) var turns = 0

  var zoom: Int { Self.zooms[level] }

  func zoom(in steps: Int) {
    level = min(Self.zooms.count - 1, max(0, level - steps))
    turns += 1
  }
}

/// The map page: OpenTopoMap with the track and the position, and 1 to 6
/// values under it. The map keeps its size; more values are smaller ones. The
/// crown zooms, and a tap opens the map to move it, so that a swipe always
/// turns the page.
struct MapPageView: View {
  let zoom: MapZoom
  let onMove: () -> Void
  @Environment(WorkoutManager.self) private var workout
  @State private var showsScale = false

  /// The part of the display's height under the map
  private static let valuesShare: CGFloat = 0.36
  /// How long the scale stays after a turn of the crown; the UI tests wait
  /// for a still display before they look, so it stays longer for them
  private static var scaleTime: Duration {
    #if DEBUG
      if WorkoutManager.isDemo { return .seconds(10) }
    #endif
    return .seconds(2)
  }
  /// The lowest part of it, for the page dots
  private static let dotsHeight: CGFloat = 12

  var body: some View {
    GeometryReader { safe in
      GeometryReader { display in
        let values = display.size.height * Self.valuesShare
        VStack(spacing: 0) {
          map(clockLine: safe.safeAreaInsets.top * 0.5)
            .frame(height: display.size.height - values)
            .clipped()
          MapValuesGrid(
            fields: workout.settings.mapValues, snapshot: workout.snapshot,
            interval: workout.interval, ngpMinutes: workout.settings.ngpMinutes,
            coloured: workout.settings.colouredValues ?? false
          )
          .padding(.top, 2)
          .frame(height: values - Self.dotsHeight)
          Color.clear.frame(height: Self.dotsHeight)
        }
        .background(.black)
      }
      .ignoresSafeArea()
    }
    .task(id: zoom.turns) {
      guard zoom.turns > 0 else { return }
      showsScale = true
      do { try await Task.sleep(for: Self.scaleTime) } catch { return }
      showsScale = false
    }
    .onDisappear { showsScale = false }
  }

  @ViewBuilder
  private func map(clockLine: CGFloat) -> some View {
    if let position = workout.position ?? workout.route.last {
      // The clock's band covers the top: the position is in the middle of
      // what is left
      let scale = CGFloat(1 << zoom.zoom) * TileMapView.tileSize
      let center = CGPoint(x: position.x, y: position.y - 16 / scale)
      TileMapView(center: center, position: position, track: workout.route, zoom: zoom.zoom)
        .contentShape(Rectangle())
        .onTapGesture(perform: onMove)
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel("Karte verschieben")
        .accessibilityValue("Zoomstufe \(MapZoom.zooms.count - zoom.level) von \(MapZoom.zooms.count)")
        .overlay(alignment: .top) { ClockBand() }
        .overlay(alignment: .topLeading) {
          MapStatus().offset(x: 30, y: clockLine - 9)
        }
        .overlay(alignment: .bottomLeading) {
          if showsScale {
            ScaleBar(center: center, zoom: zoom.zoom).padding(.leading, 8).padding(.bottom, 18)
          }
        }
        .overlay(alignment: .trailing) {
          if showsScale { ZoomLevels(zoom: zoom).padding(.trailing, 5) }
        }
        .overlay(alignment: .bottom) { MapSource().padding(.bottom, 1) }
        .animation(.easeOut(duration: 0.15), value: showsScale)
    } else {
      VStack(spacing: 6) {
        Image(systemName: "location.slash").font(.title2)
        Text("Warte auf GPS").font(.footnote)
      }
      .foregroundStyle(.secondary)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .overlay(alignment: .topLeading) { MapStatus().offset(x: 30, y: clockLine - 9) }
    }
  }
}

/// The map on the whole display, moved by a finger until the tick closes it
struct MovableMapView: View {
  let zoom: MapZoom
  let onDone: () -> Void
  @Environment(WorkoutManager.self) private var workout
  /// The middle of a map moved by hand; nil follows the position
  @State private var movedCenter: CGPoint?
  @State private var dragStart: CGPoint?

  var body: some View {
    GeometryReader { safe in
      ZStack {
        Color.black
        if let position = workout.position ?? workout.route.last {
          let center = movedCenter ?? position
          TileMapView(center: center, position: position, track: workout.route, zoom: zoom.zoom)
            .contentShape(Rectangle())
            .gesture(drag(from: center))
            .overlay(alignment: .bottom) {
              VStack(spacing: 3) {
                ScaleBar(center: center, zoom: zoom.zoom)
                MapSource()
              }
              .padding(.bottom, 12)
            }
        }
      }
      .overlay(alignment: .top) { ClockBand() }
      .overlay(alignment: .topLeading) {
        Text("Bewegen")
          .font(.system(size: 15, weight: .semibold))
          .frame(height: 18)
          .offset(x: 30, y: safe.safeAreaInsets.top * 0.5 - 9)
      }
      .overlay(alignment: .trailing) { ZoomLevels(zoom: zoom).padding(.trailing, 5) }
      .overlay(alignment: .bottomLeading) {
        if movedCenter != nil {
          MapButton(symbol: "location.fill", label: "Zu meiner Position", tint: .black.opacity(0.7)) {
            withAnimation(.easeOut(duration: 0.25)) { movedCenter = nil }
          }
          .padding(.leading, 18)
          .padding(.bottom, 26)
        }
      }
      .overlay(alignment: .bottomTrailing) {
        MapButton(symbol: "checkmark", label: "Fertig", tint: .blue, action: onDone)
          .padding(.trailing, 18)
          .padding(.bottom, 26)
      }
      .ignoresSafeArea()
    }
  }

  private func drag(from center: CGPoint) -> some Gesture {
    DragGesture(minimumDistance: 5)
      .onChanged { value in
        let start = dragStart ?? center
        dragStart = start
        let scale = CGFloat(1 << zoom.zoom) * TileMapView.tileSize
        movedCenter = CGPoint(
          x: min(1, max(0, start.x - value.translation.width / scale)),
          y: min(1, max(0, start.y - value.translation.height / scale)))
      }
      .onEnded { _ in dragStart = nil }
  }
}

/// The values under the map, in one or two rows of the same height. On the
/// recording, and as the preview of the settings, where a long press picks a
/// value's field.
struct MapValuesGrid: View {
  let fields: [DataField]
  let snapshot: MetricsSnapshot
  let interval: IntervalStatus?
  let ngpMinutes: Int
  var coloured = false
  var onLongPress: ((Int) -> Void)? = nil

  /// Room the display's round corners take from the lower row
  private static let cornerInset: CGFloat = 14

  var body: some View {
    GeometryReader { geometry in
      let rows = Self.rows(fields.count)
      let height = geometry.size.height / CGFloat(rows.count)
      VStack(spacing: 0) {
        ForEach(Array(rows.enumerated()), id: \.offset) { index, slots in
          let inset = index == rows.count - 1 ? Self.cornerInset : 4
          let size = CGSize(
            width: (geometry.size.width - 2 * inset) / CGFloat(slots.count), height: height)
          let figure = slots.map { FieldCell.valueSize(value($0).text, in: size) }.max()
          HStack(spacing: 0) {
            ForEach(slots, id: \.self) { slot in
              cell(slot, size: size, figure: figure)
            }
          }
          .padding(.horizontal, inset)
          .frame(height: height)
        }
      }
    }
  }

  private func value(_ slot: Int) -> FieldValue {
    fields[slot].value(snapshot, interval: interval)
  }

  @ViewBuilder
  private func cell(_ slot: Int, size: CGSize, figure: CGFloat?) -> some View {
    let field = fields[slot]
    let content = FieldCell(
      field: field, label: value(slot).label ?? field.label(ngpMinutes: ngpMinutes),
      value: value(slot), size: size,
      tint: coloured ? field.tint : .primary, rowFigure: figure
    )
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .contentShape(Rectangle())
    if let onLongPress {
      content
        .overlay(RoundedRectangle(cornerRadius: 4).stroke(.white.opacity(0.25), lineWidth: 0.5))
        .onLongPressGesture(minimumDuration: 0.5) { onLongPress(slot) }
    } else {
      content
    }
  }

  /// The slots of each row, in reading order (watchMapRows in
  /// watch-settings.dto.ts)
  static func rows(_ count: Int) -> [[Int]] {
    switch count {
    case ...1: return [[0]]
    case 2: return [[0, 1]]
    case 3: return [[0, 1], [2]]
    case 4: return [[0, 1], [2, 3]]
    case 5: return [[0, 1, 2], [3, 4]]
    default: return [[0, 1, 2], [3, 4, 5]]
    }
  }
}

/// Dark behind the system's clock, which is white, as much of the map is
private struct ClockBand: View {
  var body: some View {
    LinearGradient(
      stops: [
        .init(color: .black, location: 0), .init(color: .black.opacity(0.8), location: 0.6),
        .init(color: .clear, location: 1),
      ],
      startPoint: .top, endPoint: .bottom
    )
    .frame(height: 54)
    .allowsHitTesting(false)
  }
}

/// The recording's state and its time, on the clock's line. On its own, as it
/// changes each second and the map does not.
private struct MapStatus: View {
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    HStack(spacing: 5) {
      if workout.state == .paused {
        Image(systemName: "pause.fill").font(.system(size: 11)).foregroundStyle(.yellow)
      } else {
        Circle().fill(.red).frame(width: 8, height: 8)
      }
      Text(Format.duration(workout.snapshot.activeTime))
        .font(.system(size: 15, weight: .semibold, design: .rounded))
        .monospacedDigit()
      if !workout.gpsReady {
        Image(systemName: "location.slash").font(.system(size: 11)).foregroundStyle(.orange)
      }
    }
    .fixedSize()
    .frame(height: 18)
    .allowsHitTesting(false)
  }
}

/// A dot for each zoom level beside the crown, the current one lit, close at
/// the top
private struct ZoomLevels: View {
  let zoom: MapZoom

  var body: some View {
    VStack(spacing: 3) {
      ForEach(MapZoom.zooms.indices, id: \.self) { index in
        Capsule()
          .fill(index == zoom.level ? Color.green : Color.white.opacity(0.5))
          .frame(width: 5, height: index == zoom.level ? 13 : 5)
      }
    }
    .padding(.horizontal, 3)
    .padding(.vertical, 5)
    .background(.black.opacity(0.7), in: Capsule())
    .animation(.easeOut(duration: 0.15), value: zoom.level)
    .accessibilityElement()
    .accessibilityLabel("Zoomstufe \(MapZoom.zooms.count - zoom.level) von \(MapZoom.zooms.count)")
    .allowsHitTesting(false)
  }
}

private struct MapButton: View {
  let symbol: String
  let label: String
  let tint: Color
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: 18, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: 44, height: 44)
        .background(tint, in: Circle())
        .contentShape(Circle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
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
    .background(.black.opacity(0.7), in: RoundedRectangle(cornerRadius: 6))
    .allowsHitTesting(false)
  }

  /// The longest of 1, 2 or 5 times a power of ten that fits
  static func length(under metres: Double) -> Double {
    let power = pow(10, floor(log10(metres)))
    return ([5, 2, 1].first { $0 * power <= metres } ?? 1) * power
  }
}

/// Why tiles are missing, and the source of the map
private struct MapSource: View {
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
