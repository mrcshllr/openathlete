import Foundation

/// A change of the weather worth a word during the recording
enum WeatherNotice: Equatable {
  /// Rain or snow begins, or the gusts get strong
  case change(Change)
  case storm(Storm)

  struct Change: Equatable {
    /// "Schnee", "Regen" or "Starke Böen"
    var title: String
    var symbol: String
    var minutes: Int
    /// The strongest and the coldest of the next two hours
    var gusts: Double?
    var feelsLike: Double?
    /// "Am Osterfelder um 15:05 mitten im Schneefall."
    var place: String?
  }

  struct Storm: Equatable {
    var from: Date?
    var until: Date?
    var isOfficial: Bool
    /// The other official warnings
    var others: [String]
    var arrival: Date?

    /// Minutes the end of the route is reached after the storm begins
    var late: Int? {
      guard let arrival else { return nil }
      return Int((arrival.timeIntervalSince(from ?? .distantPast) / 60).rounded())
    }
  }
}

/// Says each change once: the watch must not vibrate at every new forecast
struct WeatherWatch: Codable, Equatable {
  /// Tells of rain and snow this long before
  static let ahead: TimeInterval = 20 * 60
  static let stormAhead: TimeInterval = 3 * 3600
  /// Not of the same again within
  private static let quiet: TimeInterval = 2 * 3600

  private var toldFalling: [String: Double] = [:]
  private var toldGusts: Double?
  private var toldStorm: Double?
  /// The storm's beginning when it was told: much earlier is news
  private var stormFrom: Double?

  mutating func notice(_ status: WeatherStatus, arrival: Date?, at date: Date) -> WeatherNotice? {
    let time = date.timeIntervalSince1970
    // Official warnings hold on; an old forecast's rain may long be over
    if let storm = status.storm, storm.isOfficial || status.age == .current {
      let from = storm.from?.timeIntervalSince1970 ?? time
      let isNews =
        toldStorm.map { time - $0 > 4 * 3600 } ?? true || (stormFrom ?? time) - from > 30 * 60
      if from - time <= Self.stormAhead, isNews {
        toldStorm = time
        stormFrom = from
        return .storm(
          .init(
            from: storm.from, until: storm.until, isOfficial: storm.isOfficial,
            others: status.warnings.filter { !$0.isThunderstorm }.map(\.title), arrival: arrival))
      }
    }
    guard status.age == .current, let now = status.now else { return nil }
    let next = [now] + status.hours.dropFirst().prefix(2)
    let gusts = next.map(\.gusts).max()
    let feelsLike = next.map(\.feelsLike).min()

    if let falling = status.falling {
      let isQuiet = toldFalling[falling.kind.rawValue].map { time - $0 < Self.quiet } ?? false
      if falling.isNow {
        // It falls already: nothing to tell when it begins again at once
        toldFalling[falling.kind.rawValue] = time
      } else if !falling.isRough, !isQuiet, falling.from.timeIntervalSince(date) <= Self.ahead {
        toldFalling[falling.kind.rawValue] = time
        return .change(
          .init(
            title: falling.kind.title,
            symbol: falling.kind == .snow ? "cloud.snow.fill" : "cloud.rain.fill",
            minutes: max(1, Int((falling.from.timeIntervalSince(date) / 60).rounded())),
            gusts: gusts, feelsLike: feelsLike, place: Self.place(status, falling.kind)))
      }
    }
    if now.gusts >= WeatherStatus.strongGusts {
      toldGusts = time
    } else if let hour = status.hours.dropFirst().first(where: { $0.time - time <= 1800 }),
      hour.gusts >= WeatherStatus.strongGusts,
      toldGusts.map({ time - $0 > Self.quiet }) ?? true
    {
      toldGusts = time
      return .change(
        .init(
          title: "Starke Böen", symbol: "wind",
          minutes: max(1, Int(((hour.time - time) / 60).rounded())),
          gusts: gusts, feelsLike: feelsLike, place: nil))
    }
    return nil
  }

  private static func place(_ status: WeatherStatus, _ kind: Precipitation) -> String? {
    let hit =
      status.hardestStop.flatMap { $0.weather.step.kind == kind ? $0 : nil }
      ?? status.stops.first { $0.weather.step.kind == kind }
    guard let hit else { return nil }
    return "\(hit.name) um \(Format.clock(hit.arrival)): \(kind.title)."
  }
}
