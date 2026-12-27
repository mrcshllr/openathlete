import Foundation

/// Counts ascent and descent from one height a second.
///
/// The heights are averaged over 10 s, and the direction only turns once the
/// height has moved 3 m the other way: the noise of a sensor swings up and
/// down all the time, and each swing would count as a climb. Between two
/// turns every meter counts, from the lowest point to the highest.
struct ClimbCounter: Codable {
  private static let window = 10
  private static let turn = 3.0

  private enum Direction: String, Codable { case unknown, up, down }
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

/// The barometer's height above the start of the recording.
///
/// The sensor counts from where it was switched on: after a restart of the app
/// from zero again. The air pressure does not start over, so it tells how much
/// higher the athlete is than at the last value before.
struct Barometer: Codable {
  private var offset = 0.0
  private var last: (height: Double, pressure: Double)?
  private var hasRestarted = false

  init() {}

  /// The sensor's next value counts from a new zero
  mutating func restart() { hasRestarted = true }

  /// Pressure in kPa, as the sensor gives it
  mutating func height(relative: Double, pressure: Double) -> Double {
    if hasRestarted, let last {
      offset = last.height + Self.altitude(pressure) - Self.altitude(last.pressure) - relative
    }
    hasRestarted = false
    let height = relative + offset
    last = (height, pressure)
    return height
  }

  /// In the standard atmosphere
  private static func altitude(_ pressure: Double) -> Double {
    44330 * (1 - pow(max(pressure, 1) / 101.325, 0.1903))
  }

  private enum CodingKeys: String, CodingKey { case offset, height, pressure }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    offset = try container.decode(Double.self, forKey: .offset)
    if let height = try container.decodeIfPresent(Double.self, forKey: .height),
      let pressure = try container.decodeIfPresent(Double.self, forKey: .pressure)
    {
      last = (height, pressure)
    }
  }

  func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(offset, forKey: .offset)
    try container.encodeIfPresent(last?.height, forKey: .height)
    try container.encodeIfPresent(last?.pressure, forKey: .pressure)
  }
}

/// Puts the barometer's height above the start at its altitude above sea
/// level.
///
/// The absolute altitude (from the watch's altimeter or the GPS) is right on
/// average, but wanders by several meters as its corrections come in. The
/// barometer does not, so it gives the shape, and the absolute altitude only
/// the level: the mean difference between the two, over up to 10 minutes.
struct AltitudeLevel: Codable {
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
