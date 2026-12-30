import Foundation

/// Where one is heading, from the GPS's course: calmed, as each fix points a
/// little elsewhere, and kept while standing, when the GPS knows none
struct MapHeading: Equatable {
  /// Degrees from north, clockwise; nil until the first steps
  private(set) var degrees: Double?
  private var east = 0.0
  private var north = 0.0

  /// Metres a second. Slower, the course is that of the fixes' noise.
  static let slowest = 0.5
  /// How much one fix weighs: a turn is taken over within some three seconds
  private static let weight = 0.35
  /// Degrees. Less than that turns nothing: the map would tremble.
  private static let step = 6.0

  mutating func update(course: Double, speed: Double) {
    guard course >= 0, speed >= Self.slowest else { return }
    let angle = course * .pi / 180
    if degrees == nil {
      (east, north) = (sin(angle), cos(angle))
    } else {
      east += (sin(angle) - east) * Self.weight
      north += (cos(angle) - north) * Self.weight
    }
    // Turned right back, for a moment there is no direction
    guard east * east + north * north > 0.01 else { return }
    var calm = atan2(east, north) * 180 / .pi
    if calm < 0 { calm += 360 }
    if let degrees, Self.difference(calm, degrees) < Self.step { return }
    degrees = calm
  }

  /// Between two directions, 0 to 180
  static func difference(_ one: Double, _ other: Double) -> Double {
    let turn = abs(one - other).truncatingRemainder(dividingBy: 360)
    return min(turn, 360 - turn)
  }
}

/// From places in the projection's units (WebMercator) to points of a view
/// that shows them around its middle, turned so that a direction points up
struct MapProjection {
  /// The place in the view's middle
  let center: CGPoint
  /// Points across the world
  let scale: CGFloat
  let size: CGSize
  /// The direction that points up
  let heading: Double
  private let cosine: CGFloat
  private let sine: CGFloat

  init(center: CGPoint, scale: CGFloat, size: CGSize, heading: Double = 0) {
    self.center = center
    self.scale = scale
    self.size = size
    self.heading = heading
    cosine = CGFloat(cos(heading * .pi / 180))
    sine = CGFloat(sin(heading * .pi / 180))
  }

  func place(_ world: CGPoint) -> CGPoint {
    let x = (world.x - center.x) * scale
    let y = (world.y - center.y) * scale
    return CGPoint(
      x: size.width / 2 + x * cosine + y * sine, y: size.height / 2 - x * sine + y * cosine)
  }

  /// A way on the display as one on the unturned map
  static func unturned(_ way: CGSize, heading: Double) -> CGSize {
    let cosine = CGFloat(cos(heading * .pi / 180))
    let sine = CGFloat(sin(heading * .pi / 180))
    return CGSize(
      width: way.width * cosine - way.height * sine, height: way.width * sine + way.height * cosine)
  }

  /// The view's middle that shows a place that many points below it
  static func center(
    showing world: CGPoint, below drop: CGFloat, scale: CGFloat, heading: Double
  ) -> CGPoint {
    let way = unturned(CGSize(width: 0, height: drop), heading: heading)
    return CGPoint(x: world.x - way.width / scale, y: world.y - way.height / scale)
  }
}
