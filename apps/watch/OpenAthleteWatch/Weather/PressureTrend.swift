import Foundation

/// How the air pressure changes, from the watch's own barometer: what is left
/// of a forecast without a connection. Brought to sea level, as climbing
/// lowers the pressure a hundred times more than the weather does.
struct PressureTrend: Codable, Equatable {
  struct Point: Codable, Equatable {
    var time: Double
    /// hPa at sea level
    var pressure: Double
    var altitude: Double
  }
  enum Direction: String, Codable { case falling, steady, rising, unclear }

  /// Means of 5 minutes, for 3 hours
  private(set) var points: [Point] = []
  private var sum = Point(time: 0, pressure: 0, altitude: 0)
  private var count = 0.0
  private var began: Double?

  static let step: TimeInterval = 300
  static let span: TimeInterval = 3 * 3600
  /// Less than this long says nothing about the weather
  static let shortest: TimeInterval = 45 * 60

  /// `pressure` in hPa. The air's temperature matters in the mountains; a
  /// guess for the season's middle is wrong by 4 hPa in 1000 m.
  mutating func add(pressure: Double, altitude: Double, temperature: Double, at date: Date) {
    guard pressure > 300, pressure < 1100, altitude > -500, altitude < 9000 else { return }
    let time = date.timeIntervalSince1970
    let start = began ?? time
    began = start
    sum.pressure += Self.seaLevel(pressure, altitude: altitude, temperature: temperature)
    sum.altitude += altitude
    count += 1
    guard time - start >= Self.step else { return }
    points.append(
      Point(time: time, pressure: sum.pressure / count, altitude: sum.altitude / count))
    points.removeAll { $0.time < time - Self.span - Self.step }
    sum = Point(time: 0, pressure: 0, altitude: 0)
    count = 0
    began = time
  }

  /// The international barometric formula
  static func seaLevel(_ pressure: Double, altitude: Double, temperature: Double) -> Double {
    let lapse = 0.0065 * altitude
    return pressure * pow(1 - lapse / (temperature + lapse + 273.15), -5.257)
  }

  var hours: Double {
    guard let first = points.first, let last = points.last else { return 0 }
    return (last.time - first.time) / 3600
  }

  /// hPa since the first point
  var change: Double? {
    guard hours * 3600 >= Self.shortest, let first = points.first, let last = points.last else {
      return nil
    }
    return last.pressure - first.pressure
  }

  var direction: Direction? {
    guard let change else { return nil }
    let altitudes = points.map(\.altitude)
    let climbed = (altitudes.max() ?? 0) - (altitudes.min() ?? 0)
    // An error of 5 degrees in the air's temperature is 2 hPa in 1000 m
    let doubt = climbed * 0.002
    let limit = max(hours * 0.5, 0.8)
    if abs(change) < limit { return doubt > limit ? .unclear : .steady }
    if abs(change) < doubt { return .unclear }
    return change < 0 ? .falling : .rising
  }
}

extension PressureTrend.Direction {
  var title: String {
    switch self {
    case .falling: return "fällt"
    case .steady: return "gleich"
    case .rising: return "steigt"
    case .unclear: return "unklar"
    }
  }
}
