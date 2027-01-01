import Observation
import SwiftUI

/// What the map shows: its scale, turned with the Digital Crown, and its
/// middle, moved by a finger. The map page and the large map share it.
@Observable
final class MapCamera {
  /// Far to close, each twice the scale of the one before: from about 3.4 km
  /// to 200 m across the display at 47° north, the vector map from 6.8 km to
  /// 100 m
  var levels: ClosedRange<Int> { tiles.vector == nil ? 13...17 : VectorMap.levels }

  private var step = MapZoom(level: 17)
  /// Between two levels too: 16.5 is halfway from 16 to 17
  var zoom: Double { step.value }
  /// Points across the world
  var scale: CGFloat { TileMapView.scale(zoom) }
  /// For VoiceOver, 1 is the farthest
  var title: String {
    "Zoomstufe \(step.number(within: levels)) von \(MapZoom.count(within: levels))"
  }
  private let tiles: TileStore

  init(tiles: TileStore = .shared) { self.tiles = tiles }

  /// Of the crown's value, for one step: a whole level takes as much turning
  /// as a page
  static let crownStep = 1 / Double(MapZoom.stepsPerLevel)

  /// Counts the crown's steps, also those at either end: each shows the scale
  private(set) var turns = 0

  /// The middle of a map moved by hand; nil follows the position
  private(set) var movedCenter: CGPoint?
  /// The direction up when a finger moved the map: it turns no further until
  /// it follows again
  private var movedHeading = 0.0
  /// Where the finger touched, and the map's middle then. By the touch, a
  /// drag the system broke off cannot make the next one jump.
  private var grip: (finger: CGPoint, center: CGPoint)?

  func follow() {
    movedCenter = nil
    grip = nil
  }

  /// The direction that points up on the map
  func heading(course: Double?, turns: Bool) -> Double {
    guard turns else { return 0 }
    return movedCenter == nil ? course ?? 0 : movedHeading
  }

  /// Moves the map with the finger; without a hand's move it starts at the
  /// position
  func drag(from position: CGPoint, heading: Double = 0) -> some Gesture {
    DragGesture(minimumDistance: 5)
      .onChanged { [self] value in
        if grip?.finger != value.startLocation {
          grip = (value.startLocation, movedCenter ?? position)
        }
        if movedCenter == nil { movedHeading = heading }
        let start = grip?.center ?? position
        let way = MapProjection.unturned(value.translation, heading: heading)
        movedCenter = CGPoint(
          x: min(1, max(0, start.x - way.width / scale)),
          y: min(1, max(0, start.y - way.height / scale)))
      }
      .onEnded { [self] _ in grip = nil }
  }

  /// The pictures do not reach as close or as far as the vector map
  func fit() {
    step.move(by: 0, within: levels)
  }

  func zoom(in steps: Int) {
    step.move(by: steps, within: levels)
    turns += 1
  }
}

/// The map page: OpenTopoMap with the track and the position, and 1 to 6
/// values under it. The map keeps its size; more values are smaller ones. The
/// crown zooms, a finger moves the map, and a tap opens it on the whole
/// display. A swipe over the values turns the page.
struct MapPageView: View {
  let camera: MapCamera
  /// The enlarged map lies over it
  let isCovered: Bool
  let onEnlarge: () -> Void
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown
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
    let page = workout.pageValues(shown: isShown)
    GeometryReader { safe in
      GeometryReader { display in
        let values = display.size.height * Self.valuesShare
        VStack(spacing: 0) {
          map(clockLine: safe.safeAreaInsets.top * 0.5)
            .frame(height: display.size.height - values)
            .clipped()
          MapValuesGrid(
            fields: workout.settings.mapValues, snapshot: page.snapshot,
            interval: page.interval, ngpMinutes: workout.settings.ngpMinutes,
            coloured: workout.settings.colouredValues ?? false
          )
          .padding(.top, 2)
          .frame(height: values - Self.dotsHeight)
          // All of it turns the page, not only the figures
          .contentShape(Rectangle())
          Color.clear.frame(height: Self.dotsHeight)
        }
        .background(.black)
      }
      .ignoresSafeArea()
    }
    .task(id: camera.turns) {
      guard camera.turns > 0 else { return }
      showsScale = true
      do { try await Task.sleep(for: Self.scaleTime) } catch { return }
      showsScale = false
    }
    .onDisappear { showsScale = false }
  }

  @ViewBuilder
  private func map(clockLine: CGFloat) -> some View {
    let track = workout.trackValues(shown: isShown)
    if let position = track.position ?? track.route.last {
      // The clock's band covers the top: the position is in the middle of
      // what is left
      let turns = workout.settings.turnsMap
      let heading = camera.heading(course: track.course, turns: turns)
      // Turned, more of what lies ahead
      let center = MapProjection.center(
        showing: camera.movedCenter ?? position, below: turns ? 32 : 16, scale: camera.scale,
        heading: heading)
      TileMapView(
        center: center, position: position, track: track.route, zoom: camera.zoom,
        heading: heading, course: track.course, route: track.mapRoute,
        setup: workout.settings.mapSetup
      )
        .contentShape(Rectangle())
        // Before the pages' own swipe, which would turn the page instead
        .highPriorityGesture(camera.drag(from: position, heading: heading))
        .onTapGesture(perform: onEnlarge)
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel("Karte vergrößern")
        .accessibilityValue(camera.title)
        .overlay(alignment: .top) { ClockBand() }
        .overlay(alignment: .topLeading) {
          MapStatus().offset(x: 30, y: clockLine - 9)
        }
        .overlay(alignment: .top) {
          RouteChip().padding(.top, clockLine + 13)
        }
        .overlay(alignment: .leading) {
          if turns {
            Compass(heading: heading, size: 24).padding(.leading, 4).allowsHitTesting(false)
          }
        }
        .overlay(alignment: .bottomLeading) {
          if showsScale {
            ScaleBar(center: center, zoom: camera.zoom).padding(.leading, 8).padding(.bottom, 18)
          }
        }
        .overlay(alignment: .trailing) {
          // Above the button
          if showsScale {
            ZoomLevels(camera: camera).padding(.trailing, 5).padding(.bottom, 34)
          }
        }
        .overlay(alignment: .bottomTrailing) {
          // The enlarged map has its own; hiding this one from VoiceOver has no
          // effect inside the paged view
          if camera.movedCenter != nil, !isCovered {
            FollowButton(camera: camera, size: 34).padding(.trailing, 1).padding(.bottom, 12)
          }
        }
        .overlay(alignment: .bottom) { MapSource(center: center, notes: .warnings).padding(.bottom, 1) }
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

/// The map on the whole display, until the tick closes it
struct LargeMapView: View {
  let camera: MapCamera
  let onSetUp: () -> Void
  /// Opens the avalanche bulletins
  let onReadBulletin: () -> Void
  let onDone: () -> Void
  @Environment(WorkoutManager.self) private var workout

  /// Clear of the sources, which with a bulletin are two lines
  private var buttonsBottom: CGFloat { workout.settings.overlay == .avalanche ? 36 : 26 }

  var body: some View {
    GeometryReader { safe in
      ZStack {
        Color.black
        if let position = workout.position ?? workout.route.last {
          let turns = workout.settings.turnsMap
          let heading = camera.heading(course: workout.course, turns: turns)
          let center = MapProjection.center(
            showing: camera.movedCenter ?? position, below: turns ? 36 : 0,
            scale: camera.scale, heading: heading)
          TileMapView(
            center: center, position: position, track: workout.route, zoom: camera.zoom,
            heading: heading, course: workout.course, route: workout.mapRoute,
            setup: workout.settings.mapSetup
          )
            .contentShape(Rectangle())
            .gesture(camera.drag(from: position, heading: heading))
            .overlay(alignment: .leading) {
              Button {
                camera.follow()
                workout.turnMap(!turns)
              } label: {
                Compass(heading: heading, size: 30)
                  .frame(width: 44, height: 44)
                  .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .accessibilityLabel(
                turns ? "Karte nach Norden ausrichten" : "Karte in Gehrichtung drehen")
            }
            .overlay(alignment: .bottom) {
              VStack(spacing: 3) {
                OverlayLegend(overlay: workout.settings.overlay, center: center)
                  // Clear of the tick
                  .offset(x: -26)
                ScaleBar(center: center, zoom: camera.zoom)
                MapSource(center: center, notes: .none)
              }
              .padding(.bottom, 12)
            }
            // At the top: below, the buttons would lie over a warning
            .overlay(alignment: .top) {
              // The word about the bulletin leads to it
              Button(action: onReadBulletin) {
                OverlayNotes(center: center)
                  .padding(.bottom, 24)
                  .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .allowsHitTesting(workout.settings.overlay == .avalanche)
              .accessibilityHint("Öffnet den Lagebericht")
              .padding(.leading, 50)
              .padding(.trailing, 16)
              .padding(.top, safe.safeAreaInsets.top * 0.5 + 14)
            }
        }
      }
      .overlay(alignment: .top) { ClockBand() }
      .overlay(alignment: .topLeading) {
        Text("Karte")
          .font(.system(size: 15, weight: .semibold))
          .frame(height: 18)
          .offset(x: 30, y: safe.safeAreaInsets.top * 0.5 - 9)
      }
      .overlay(alignment: .trailing) { ZoomLevels(camera: camera).padding(.trailing, 5) }
      .overlay(alignment: .bottomLeading) {
        if camera.movedCenter != nil {
          FollowButton(camera: camera).padding(.leading, 18).padding(.bottom, buttonsBottom)
        }
      }
      .overlay(alignment: .bottomTrailing) {
        MapButton(symbol: "checkmark", label: "Fertig", tint: .blue, action: onDone)
          .padding(.trailing, 18)
          .padding(.bottom, buttonsBottom)
      }
      .overlay(alignment: .topLeading) {
        OverlayButton(isActive: workout.settings.overlay != .none, action: onSetUp)
          .padding(.leading, 8)
          .padding(.top, safe.safeAreaInsets.top * 0.5 + 10)
      }
      .ignoresSafeArea()
    }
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
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    HStack(spacing: 5) {
      if workout.state == .paused {
        Image(systemName: "pause.fill").font(.system(size: 11)).foregroundStyle(.yellow)
      } else {
        Circle().fill(.red).frame(width: 8, height: 8)
      }
      Text(Format.duration(values.snapshot.activeTime))
        .font(.system(size: 15, weight: .semibold, design: .rounded))
        .monospacedDigit()
      if !values.gpsReady {
        Image(systemName: "location.slash").font(.system(size: 11)).foregroundStyle(.orange)
      }
    }
    .fixedSize()
    .frame(height: 18)
    .allowsHitTesting(false)
  }
}

/// A dot for each whole zoom level beside the crown, close at the top, and a
/// lit mark that runs along them in the crown's finer steps
struct ZoomLevels: View {
  let camera: MapCamera

  private static let dot: CGFloat = 5
  private static let gap: CGFloat = 3
  private static let mark: CGFloat = 11

  var body: some View {
    let fromTop = CGFloat(Double(camera.levels.upperBound) - camera.zoom)
    VStack(spacing: Self.gap) {
      ForEach(camera.levels, id: \.self) { _ in
        Circle().fill(.white.opacity(0.5)).frame(width: Self.dot, height: Self.dot)
      }
    }
    .overlay(alignment: .top) {
      Capsule().fill(.green)
        .frame(width: Self.dot, height: Self.mark)
        .offset(y: fromTop * (Self.dot + Self.gap) - (Self.mark - Self.dot) / 2)
    }
    .padding(.horizontal, 3)
    .padding(.vertical, 8)
    .background(.black.opacity(0.7), in: Capsule())
    .animation(.easeOut(duration: 0.15), value: camera.zoom)
    .accessibilityElement()
    .accessibilityLabel(camera.title)
    .allowsHitTesting(false)
  }
}

/// Where north is on the map, in red
private struct Compass: View {
  let heading: Double
  let size: CGFloat

  var body: some View {
    ZStack {
      Circle().fill(.black.opacity(0.7))
      VStack(spacing: 0) {
        Triangle().fill(.red)
        Triangle().fill(.white).rotationEffect(.degrees(180))
      }
      .frame(width: size * 0.3, height: size * 0.76)
      .rotationEffect(.degrees(-heading))
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }

  private struct Triangle: Shape {
    func path(in rect: CGRect) -> Path {
      var path = Path()
      path.addLines([
        CGPoint(x: rect.midX, y: rect.minY), CGPoint(x: rect.maxX, y: rect.maxY),
        CGPoint(x: rect.minX, y: rect.maxY),
      ])
      path.closeSubpath()
      return path
    }
  }
}

/// Back to following the athlete, once a finger has moved the map
private struct FollowButton: View {
  let camera: MapCamera
  var size: CGFloat = 44

  var body: some View {
    MapButton(
      symbol: "location.fill", label: "Zu meiner Position", tint: .black.opacity(0.7), size: size
    ) {
      withAnimation(.easeOut(duration: 0.25)) { camera.follow() }
    }
  }
}

/// A round button on the map, 44 pt to hit whatever its size
struct MapButton: View {
  let symbol: String
  let label: String
  let tint: Color
  var size: CGFloat = 44
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: size * 0.42, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: size, height: size)
        .background(tint, in: Circle())
        .frame(width: 44, height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
  }
}

/// A round length and the bar it takes on the map
struct ScaleBar: View {
  let center: CGPoint
  let zoom: Double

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
struct MapSource: View {
  /// The middle of the map, in the projection's units
  let center: CGPoint
  /// About the overlay: all where there is room, none where they lie elsewhere
  var notes = Notes.all

  enum Notes { case none, warnings, all }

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
      if notes != .none { OverlayNotes(center: center, onlyWarnings: notes == .warnings) }
      // Shown at all times, as the tiles' licence asks
      Text((TileStore.shared.attributions + bulletinSource).joined(separator: "\n"))
        .font(.system(size: 8))
        .multilineTextAlignment(.center)
        .foregroundStyle(.black)
        .padding(.horizontal, 3)
        .background(.white.opacity(0.7), ignoresSafeAreaEdges: [])
    }
    .allowsHitTesting(false)
  }
  private var bulletinSource: [String] {
    let part = TileStore.shared.look.avalanche?.part(at: SIMD2(center.x, center.y))
    return part?.state.bulletin.map { [$0.source.name] } ?? []
  }
}
