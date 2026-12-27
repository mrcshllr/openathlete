import SwiftUI

/// A route as the map draws it, already projected (WebMercator)
struct MapRoute {
  struct Pin {
    var point: CGPoint
    var name: String
  }

  let points: [CGPoint]
  let pins: [Pin]
  /// The last point behind the athlete
  var progress = 0
  /// The first pin still ahead
  var nextWaypoint = 0

  init(_ route: WatchRoute) {
    points = route.profile.latlng.indices.map { WebMercator.world(route.coordinate($0)) }
    pins = route.waypoints.map { waypoint in
      let index =
        route.profile.distance.firstIndex { $0 >= waypoint.distance }
        ?? route.profile.distance.count - 1
      return Pin(point: WebMercator.world(route.coordinate(index)), name: waypoint.name)
    }
  }
}

/// The route's line, magenta ahead and pale behind, with its numbered
/// waypoints, the start and the end
struct RouteLayer: View {
  let route: MapRoute
  /// The map point of the top left corner, and the map's size in points
  let origin: CGPoint
  let scale: CGFloat

  private static let ahead = Color(red: 0.85, green: 0, blue: 0.55)

  var body: some View {
    Canvas { context, size in
      let count = route.points.count
      guard count > 1 else { return }
      let here = min(max(0, route.progress), count - 1)
      let behind = path(0...here, size: size)
      let ahead = path(here...(count - 1), size: size)
      context.stroke(behind, with: .color(.white.opacity(0.7)), style: Self.style(6))
      context.stroke(behind, with: .color(Self.ahead.opacity(0.35)), style: Self.style(3.5))
      context.stroke(ahead, with: .color(.white), style: Self.style(7))
      context.stroke(ahead, with: .color(Self.ahead), style: Self.style(4.5))

      mark(route.points[count - 1], "flag.checkered", in: &context)
      // The next one last: it lies on top where two are close
      for index in route.pins.indices.reversed() {
        pin(index, in: &context)
      }
    }
  }

  private static func style(_ width: CGFloat) -> StrokeStyle {
    StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round)
  }

  private func place(_ world: CGPoint) -> CGPoint {
    CGPoint(x: world.x * scale - origin.x, y: world.y * scale - origin.y)
  }

  /// Only what crosses the display: a long route has thousands of points, and
  /// the map must follow the finger
  private func path(_ range: ClosedRange<Int>, size: CGSize) -> Path {
    var path = Path()
    let display = CGRect(origin: .zero, size: size).insetBy(dx: -10, dy: -10)
    var last = place(route.points[range.lowerBound])
    var isOpen = false
    for index in range.dropFirst() {
      let point = place(route.points[index])
      let isLast = index == range.upperBound
      if !isLast, abs(point.x - last.x) + abs(point.y - last.y) < 2 { continue }
      let box = CGRect(
        x: min(last.x, point.x), y: min(last.y, point.y),
        width: abs(point.x - last.x) + 0.1, height: abs(point.y - last.y) + 0.1)
      if box.intersects(display) {
        if !isOpen { path.move(to: last) }
        path.addLine(to: point)
        isOpen = true
      } else {
        isOpen = false
      }
      last = point
    }
    return path
  }

  private func pin(_ index: Int, in context: inout GraphicsContext) {
    let isNext = index == route.nextWaypoint
    let radius: CGFloat = isNext ? 10 : 8
    let center = place(route.pins[index].point)
    let circle = CGRect(
      x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius)
    context.fill(Path(ellipseIn: circle.insetBy(dx: -2, dy: -2)), with: .color(.white))
    context.fill(
      Path(ellipseIn: circle),
      with: .color(index < route.nextWaypoint ? .gray : Self.ahead))
    context.draw(
      Text("\(index + 1)").font(.system(size: isNext ? 12 : 10, weight: .bold))
        .foregroundColor(.white),
      at: center)
  }

  private func mark(_ world: CGPoint, _ symbol: String, in context: inout GraphicsContext) {
    let center = place(world)
    let circle = CGRect(x: center.x - 9, y: center.y - 9, width: 18, height: 18)
    context.fill(Path(ellipseIn: circle), with: .color(.white))
    context.draw(
      Text(Image(systemName: symbol)).font(.system(size: 10, weight: .bold))
        .foregroundColor(.black),
      at: center)
  }
}
