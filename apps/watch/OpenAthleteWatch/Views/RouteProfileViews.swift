import SwiftUI

/// What the profile pages draw of the route that is followed. It does not
/// change during a recording.
struct RouteProfile {
  var name: String
  var heights: RouteHeights
  var waypoints: [RouteWaypoint]

  init(_ route: WatchRoute) {
    name = route.name
    heights = RouteHeights(distance: route.profile.distance, altitude: route.profile.altitude)
    waypoints = route.waypoints
  }
}

private let behind = Color(red: 1.0, green: 0.58, blue: 0.0)
private let ahead = Color(red: 0.35, green: 0.35, blue: 0.38)
private let here = Color(red: 0.04, green: 0.52, blue: 1.0)
/// By steepness (`RouteHeights.steepness`), told apart by lightness too
private let steepColors: [Color] = [
  Color(red: 1.0, green: 0.88, blue: 0.54), Color(red: 1.0, green: 0.69, blue: 0.13),
  Color(red: 0.95, green: 0.38, blue: 0.05), Color(red: 0.70, green: 0.08, blue: 0.04),
]
private let steepNames = ["< 8", "8–14", "14–20", "> 20 %"]

/// The whole route from the side: what is done, what is left, its waypoints,
/// and under it what is left to the end
struct RouteProfilePage: View {
  let profile: RouteProfile
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    RoutePictureLayout(
      title: profile.name, fields: [.endDistance, .endAscent, .endTime, .endArrival],
      values: values
    ) {
      RouteProfilePicture(profile: profile, progress: values.snapshot.route?.progress)
    }
    .accessibilityIdentifier("Routenprofil")
  }
}

/// The climb the athlete is on, or the next one ahead, coloured by its
/// steepness, and under it what is left of it. The Digital Crown zooms to the
/// stretch between its waypoints that the athlete is on.
struct RouteClimbPage: View {
  let profile: RouteProfile
  /// Zoomed to the stretch, where the climb has waypoints
  var isZoomed = false
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    if let climb = values.snapshot.route?.climb {
      let section = isZoomed ? climb.section : nil
      RoutePictureLayout(
        title: Self.title(climb, section: section),
        // To the waypoint the stretch leads to, where the WP- fields mean it
        fields: section?.isNext == true
          ? [.waypointDistance, .waypointAscent, .waypointTime, .waypointArrival]
          : [.climbDistance, .climbAscent, .climbGrade, .climbTime],
        values: values
      ) {
        VStack(spacing: 2) {
          RouteClimbPicture(
            heights: profile.heights, climb: climb, from: section?.start ?? climb.start,
            to: section?.end ?? climb.end, waypoints: profile.waypoints,
            progress: climb.isClimbing ? values.snapshot.route?.progress : nil)
          SteepnessLegend()
        }
      }
      .accessibilityIdentifier("Anstieg")
    } else {
      VStack(spacing: 6) {
        Image(systemName: "mountain.2.fill").font(.title2).foregroundStyle(.secondary)
        Text("Kein Anstieg mehr voraus").font(.headline).multilineTextAlignment(.center)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .accessibilityIdentifier("Anstieg")
    }
  }

  /// Before its foot, how far that is. Zoomed, the stretch that is shown.
  static func title(
    _ climb: RouteClimbStatus, section: RouteClimbStatus.Section? = nil
  ) -> String {
    let name = section.map { "Abschnitt bis \($0.name ?? "oben")" } ?? climb.title
    guard !climb.isClimbing else { return name }
    let ahead = Format.distance(climb.ahead)
    return "\(name) in \(ahead.text) \(ahead.unit)"
  }
}

/// A title, a picture and four values, as the data pages lie on the display
private struct RoutePictureLayout<Picture: View>: View {
  let title: String
  let fields: [DataField]
  let values: WorkoutManager.PageValues
  @ViewBuilder let picture: () -> Picture
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    GeometryReader { geometry in
      VStack(spacing: 2) {
        Text(title)
          .font(.system(size: 13, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 8)
        picture()
          .frame(height: geometry.size.height * 0.4)
          .padding(.horizontal, 6)
        MapValuesGrid(
          fields: fields, snapshot: values.snapshot, interval: values.interval,
          ngpMinutes: workout.settings.ngpMinutes,
          coloured: workout.settings.colouredValues ?? false)
      }
      // Beside the clock, as on the data pages
      .overlay(alignment: .topLeading) {
        StatusLine().offset(x: 28, y: -(geometry.safeAreaInsets.top * 0.5 + 7))
      }
    }
    // Above the page dots
    .padding(.bottom, 8)
    .ignoresSafeArea(edges: .bottom)
  }
}

/// A stretch of the route's heights on a drawing area
private struct ProfileChart {
  let from: Double
  let to: Double
  let size: CGSize
  private let heights: RouteHeights
  private let line: [(distance: Double, altitude: Double)]
  private let low: Double
  private let scale: CGFloat
  /// Ground under the lowest point, so that it is not a line on the rim
  private static let floor: CGFloat = 5

  /// `top` is the room above the highest point, for what is drawn over it
  init(_ heights: RouteHeights, from: Double, to: Double, in size: CGSize, top: CGFloat) {
    self.heights = heights
    self.from = from
    self.to = to
    self.size = size
    // A point every 1.5 pt is as fine as the display shows
    let line = heights.line(from: from, to: to, points: max(2, Int(size.width / 1.5)))
    let altitudes = line.map { $0.altitude }
    let low: Double = altitudes.min() ?? 0
    // Flat ground stays flat: at least 30 m from bottom to top
    let range: Double = max(30, (altitudes.max() ?? 0) - low)
    self.line = line
    self.low = low
    scale = max(0, size.height - top - Self.floor) / CGFloat(range)
  }

  var isEmpty: Bool { line.count < 2 }

  func x(_ metres: Double) -> CGFloat {
    CGFloat((min(to, max(from, metres)) - from) / (to - from)) * size.width
  }

  func point(at metres: Double) -> CGPoint {
    let within = min(to, max(from, metres))
    let above = CGFloat(heights.altitude(at: within) - low)
    return CGPoint(x: x(within), y: size.height - Self.floor - above * scale)
  }

  /// The ground under the line between two places
  func ground(from start: Double, to end: Double) -> Path {
    var path = Path()
    guard end > start else { return path }
    path.move(to: CGPoint(x: x(start), y: size.height))
    path.addLine(to: point(at: start))
    for sample in line where sample.distance > start && sample.distance < end {
      path.addLine(to: point(at: sample.distance))
    }
    path.addLine(to: point(at: end))
    path.addLine(to: CGPoint(x: x(end), y: size.height))
    path.closeSubpath()
    return path
  }

  /// Where the line's points lie, for what is drawn stretch by stretch
  var places: [Double] { line.map { $0.distance } }
}

private func positionDot(_ context: GraphicsContext, at point: CGPoint) {
  func circle(_ radius: CGFloat) -> Path {
    Path(
      ellipseIn: CGRect(
        x: point.x - radius, y: point.y - radius, width: 2 * radius, height: 2 * radius))
  }
  context.fill(circle(6), with: .color(.white))
  context.fill(circle(4), with: .color(here))
}

/// A dashed line up from a waypoint's place, with its number on top
private func waypointPin(
  _ context: GraphicsContext, number: Int, at foot: CGPoint, in size: CGSize, isBehind: Bool = false
) {
  var line = Path()
  line.move(to: CGPoint(x: foot.x, y: 15))
  line.addLine(to: foot)
  context.stroke(
    line, with: .color(.white.opacity(0.7)), style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
  let center = CGPoint(x: min(size.width - 6, max(6, foot.x)), y: 7)
  context.fill(
    Path(ellipseIn: CGRect(x: center.x - 6, y: center.y - 6, width: 12, height: 12)),
    with: .color(isBehind ? .gray : .pink))
  context.draw(
    Text("\(number)").font(.system(size: 9, weight: .bold)).foregroundColor(.white),
    at: center)
}

struct RouteProfilePicture: View {
  let profile: RouteProfile
  /// Metres from the start; none before the route was joined
  let progress: Double?

  /// The room of the waypoints' numbers above the profile
  private static let pins: CGFloat = 15

  var body: some View {
    Canvas { context, size in
      let total = profile.heights.total
      let chart = ProfileChart(profile.heights, from: 0, to: total, in: size, top: Self.pins)
      guard total > 0, !chart.isEmpty else { return }
      let done = min(total, max(0, progress ?? 0))
      context.fill(chart.ground(from: done, to: total), with: .color(ahead))
      context.fill(chart.ground(from: 0, to: done), with: .color(behind))

      // A number only where it has room beside the one before
      var lastNumber = -CGFloat.infinity
      for (index, waypoint) in profile.waypoints.enumerated() {
        let foot = chart.point(at: waypoint.distance)
        var line = Path()
        line.move(to: CGPoint(x: foot.x, y: Self.pins))
        line.addLine(to: foot)
        context.stroke(
          line, with: .color(.white.opacity(0.7)), style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
        guard foot.x - lastNumber >= 14 else { continue }
        lastNumber = foot.x
        let center = CGPoint(x: min(size.width - 6, max(6, foot.x)), y: 7)
        context.fill(
          Path(ellipseIn: CGRect(x: center.x - 6, y: center.y - 6, width: 12, height: 12)),
          with: .color(waypoint.distance <= done ? .gray : .pink))
        context.draw(
          Text("\(index + 1)").font(.system(size: 9, weight: .bold)).foregroundColor(.white),
          at: center)
      }
      if progress != nil { positionDot(context, at: chart.point(at: done)) }
    }
    .accessibilityElement()
    .accessibilityLabel("Höhenprofil der Route")
  }
}

struct RouteClimbPicture: View {
  let heights: RouteHeights
  let climb: RouteClimbStatus
  /// The stretch of it that is drawn, in metres from the start of the route
  let from: Double
  let to: Double
  let waypoints: [RouteWaypoint]
  /// Metres from the start of the route, on the climb; none before its foot
  let progress: Double?

  var body: some View {
    Canvas { context, size in
      // The waypoints within the stretch, with the room of their numbers
      let pins = waypoints.enumerated().filter {
        $0.element.distance > from && $0.element.distance < to
      }
      let chart = ProfileChart(heights, from: from, to: to, in: size, top: pins.isEmpty ? 7 : 15)
      guard to > from, climb.end > climb.start, !chart.isEmpty else { return }
      // Stretches of one steepness as one area: no seams between them
      let places = chart.places
      var start = places[0]
      let bounds = climb.start...climb.end
      var steepness = Self.steepness(heights, places[0], places[1], bounds)
      for index in 1..<places.count {
        let next =
          index + 1 < places.count
          ? Self.steepness(heights, places[index], places[index + 1], bounds) : nil
        if next != steepness {
          context.fill(
            chart.ground(from: start, to: places[index]), with: .color(steepColors[steepness]))
          start = places[index]
          steepness = next ?? steepness
        }
      }
      for (index, waypoint) in pins {
        waypointPin(
          context, number: index + 1, at: chart.point(at: waypoint.distance), in: size,
          isBehind: waypoint.distance <= (progress ?? -1))
      }
      if let progress, progress >= from {
        let done = min(to, progress)
        // What is done fades
        context.fill(chart.ground(from: from, to: done), with: .color(.black.opacity(0.58)))
        positionDot(context, at: chart.point(at: done))
      }
    }
    .accessibilityElement()
    .accessibilityLabel("Höhenprofil des Anstiegs")
  }

  private static func steepness(
    _ heights: RouteHeights, _ from: Double, _ to: Double, _ bounds: ClosedRange<Double>
  ) -> Int {
    RouteHeights.steepness(heights.grade(at: (from + to) / 2, within: bounds))
  }
}

/// Which colour is how steep
private struct SteepnessLegend: View {
  var body: some View {
    HStack(spacing: 5) {
      ForEach(steepColors.indices, id: \.self) { index in
        HStack(spacing: 2) {
          RoundedRectangle(cornerRadius: 1.5).fill(steepColors[index]).frame(width: 7, height: 7)
          Text(steepNames[index])
        }
      }
    }
    .font(.system(size: 9, weight: .medium))
    .foregroundStyle(.secondary)
    .lineLimit(1)
    .minimumScaleFactor(0.7)
    .accessibilityHidden(true)
  }
}
