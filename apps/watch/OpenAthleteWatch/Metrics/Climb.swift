import Foundation

/// Counts ascent and descent from one height a second.
///
/// The heights are averaged over 10 s, and the direction only turns once the
/// height has moved 3 m the other way: the noise of a sensor swings up and
/// down all the time, and each swing would count as a climb. Between two
/// turns every meter counts, from the lowest point to the highest.
struct ClimbCounter {
  private static let window = 10
  private static let turn = 3.0

  private enum Direction { case unknown, up, down }
  private var direction = Direction.unknown
  private var recent: [Double] = []
  private var low = Double.infinity
  private var high = -Double.infinity

  /// Forgets the height, not what was counted: the next one starts afresh
  mutating func restart() { self = ClimbCounter() }

  /// The meters this second adds to the ascent and to the descent
  mutating func add(_ height: Double) -> (ascent: Double, descent: Double) {
    recent.append(height)
    if recent.count > Self.window { recent.removeFirst() }
    guard recent.count >= Self.window / 2 else { return (0, 0) }
    // Without the lowest and the highest: a gust of wind on the sensor
    // is one of them
    let steady =
      (recent.reduce(0, +) - (recent.min() ?? 0) - (recent.max() ?? 0)) / Double(recent.count - 2)

    if direction != .up, steady - low >= Self.turn {
      let climbed = steady - low
      direction = .up
      high = steady
      return (climbed, 0)
    }
    if direction != .down, high - steady >= Self.turn {
      let dropped = high - steady
      direction = .down
      low = steady
      return (0, dropped)
    }
    switch direction {
    case .up:
      let climbed = max(0, steady - high)
      high = max(high, steady)
      return (climbed, 0)
    case .down:
      let dropped = max(0, low - steady)
      low = min(low, steady)
      return (0, dropped)
    case .unknown:
      low = min(low, steady)
      high = max(high, steady)
      return (0, 0)
    }
  }
}

/// Puts the barometer's height above the start at its altitude above sea
/// level.
///
/// The absolute altitude (from the watch's altimeter or the GPS) is right on
/// average, but wanders by several meters as its corrections come in. The
/// barometer does not, so it gives the shape, and the absolute altitude only
/// the level: the mean difference between the two, over up to 10 minutes.
struct AltitudeLevel {
  private static let longest = 600.0
  private var count = 0.0
  private var offset: Double?

  /// Both heights at the same moment, about once a second
  mutating func compare(absolute: Double, barometer: Double) {
    let difference = absolute - barometer
    count = min(count + 1, Self.longest)
    offset = offset.map { $0 + (difference - $0) / count } ?? difference
  }

  /// Nil until an absolute altitude has come in
  func altitude(barometer: Double) -> Double? { offset.map { $0 + barometer } }
}
