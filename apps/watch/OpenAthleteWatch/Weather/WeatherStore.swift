import CoreLocation
import Foundation
import Observation

/// The forecast on the watch, for a recording and just before it. Kept on the
/// watch, with the time it is from. All on the main thread.
@Observable
final class WeatherStore {
  static let shared = WeatherStore(
    directory: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Weather", isDirectory: true))

  /// What was asked for, with the answer
  struct Stored: Codable {
    var latitude: Double
    var longitude: Double
    var altitude: Double
    /// Those of the route, as `forecast.places` after its first
    var stops: [WeatherStop]
    var forecast: WeatherForecast
  }

  struct Place {
    var coordinate: CLLocationCoordinate2D
    var altitude: Double
  }

  private(set) var stored: Stored?
  private(set) var problem: String?
  @ObservationIgnored private var lastTry = Date.distantPast
  @ObservationIgnored private var isLoading = false
  @ObservationIgnored private let file: URL

  /// The models run every three hours, the first hours are corrected in between
  static let refreshAfter: TimeInterval = 30 * 60
  static let retryAfter: TimeInterval = 5 * 60
  /// Further away or higher, another forecast holds
  static let near = 5000.0
  static let level = 400.0
  /// With the athlete's own, what the server takes (WEATHER_FORECAST_MAX_PLACES)
  static let maxStops = 11

  init(directory: URL) {
    file = directory.appendingPathComponent("forecast.json")
    if let data = try? Data(contentsOf: file) {
      stored = try? JSONDecoder().decode(Stored.self, from: data)
    }
  }

  /// Whether to ask again: old, from elsewhere, or without this route's places
  func isOutdated(at place: Place, stops: [WeatherStop], now: Date = Date()) -> Bool {
    guard let stored else { return true }
    let age = now.timeIntervalSince1970 - stored.forecast.fetchedAt
    if age > Self.refreshAfter || age < -60 { return true }
    if distance(to: place) > Self.near { return true }
    if abs(place.altitude - stored.altitude) > Self.level { return true }
    // Those behind by now do not matter
    return !stops.allSatisfy(stored.stops.contains)
  }

  private func distance(to place: Place) -> Double {
    guard let stored else { return .infinity }
    return CLLocation(latitude: stored.latitude, longitude: stored.longitude).distance(
      from: CLLocation(
        latitude: place.coordinate.latitude, longitude: place.coordinate.longitude))
  }

  /// Called often; asks the server only when there is a reason, and not again
  /// at once after a failure
  func refreshIfNeeded(
    at place: Place, stops: [WeatherStop], now: Date = Date(), _ account: Account = .shared
  ) {
    guard !isLoading, account.isSignedIn, now.timeIntervalSince(lastTry) >= Self.retryAfter,
      isOutdated(at: place, stops: stops, now: now)
    else { return }
    isLoading = true
    lastTry = now
    Task { @MainActor in
      defer { isLoading = false }
      do {
        try take(await account.load(Self.path(place, stops)), place: place, stops: stops)
        // Another route or place can be asked for at once. But a server that
        // only has an old forecast itself is not asked each second.
        if !isOutdated(at: place, stops: stops) { lastTry = .distantPast }
      } catch ServerError.status(404) {
        problem = "Dein Server kennt noch kein Wetter. Bringe ihn auf den neuesten Stand."
      } catch ServerError.status(503) {
        problem = "Der Wetterdienst antwortet nicht."
      } catch is DecodingError {
        problem = "Wetter nicht lesbar."
      } catch {
        problem = "keine Verbindung"
      }
    }
  }

  static func path(_ place: Place, _ stops: [WeatherStop]) -> String {
    func text(_ latitude: Double, _ longitude: Double, _ altitude: Double) -> String {
      String(
        format: "%.4f,%.4f,%.0f", locale: Locale(identifier: "en_US_POSIX"), latitude, longitude,
        max(-500, min(9000, altitude)))
    }
    let all =
      [text(place.coordinate.latitude, place.coordinate.longitude, place.altitude)]
      + stops.prefix(maxStops).map { text($0.latitude, $0.longitude, $0.altitude) }
    return "weather-forecast?places=" + all.joined(separator: "%3B")
  }

  func take(_ data: Data, place: Place, stops: [WeatherStop]) throws {
    let forecast = try JSONDecoder().decode(WeatherForecast.self, from: data)
    guard forecast.isValid else {
      throw DecodingError.valueNotFound(
        WeatherHour.self, .init(codingPath: [], debugDescription: "no hours"))
    }
    let new = Stored(
      latitude: place.coordinate.latitude, longitude: place.coordinate.longitude,
      altitude: place.altitude, stops: Array(stops.prefix(Self.maxStops)), forecast: forecast)
    stored = new
    problem = nil
    try? FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? JSONEncoder().encode(new).write(to: file, options: .atomic)
  }

  /// From elsewhere, such as before a drive to the mountains, it is none
  func usable(at place: Place?) -> Stored? {
    guard let place else { return stored }
    return distance(to: place) <= 25_000 ? stored : nil
  }

  #if DEBUG
    /// Snow after an hour and more wind; with a storm in two hours and the
    /// official warnings
    static func demo(at now: Date, age: TimeInterval, hasStorm: Bool, stops: [WeatherStop])
      -> Stored
    {
      let asOf = now.timeIntervalSince1970 - age
      let hour = (asOf / 3600).rounded(.down) * 3600
      let quarter = (asOf / 900).rounded(.down) * 900
      let begins = (now.timeIntervalSince1970 / 900).rounded(.down) * 900 + 3600
      func hours(_ colder: Double, _ gusts: Double) -> [WeatherHour] {
        (0..<24).map { index in
          let time = hour + Double(index) * 3600
          let falls = time + 3600 > begins
          return WeatherHour(
            time: time, precipitation: falls ? 1.4 : 0, snowfall: falls ? 1.6 : 0,
            code: falls ? 73 : 3, temperature: -3 - Double(index) * 0.4 - colder,
            feelsLike: -10 - Double(index) * 0.5 - colder * 1.5, wind: 28, windDirection: 65,
            gusts: 45 + Double(min(index, 5)) * 5 + gusts, freezingLevel: 1080)
        }
      }
      let amounts = [0.2, 0.4, 0.6, 0.7]
      let quarters = (0..<24).map { index -> WeatherStep in
        let time = quarter + Double(index) * 900
        let step = Int((time - begins) / 900)
        let amount = time < begins ? 0 : amounts[min(step, 3)]
        return WeatherStep(
          time: time, precipitation: amount, snowfall: amount * 0.7,
          code: hasStorm && time >= begins + 3600 ? 95 : amount > 0 ? 73 : 3)
      }
      func warning(_ event: String, _ isThunderstorm: Bool) -> WeatherWarning {
        WeatherWarning(
          id: event, event: event, headline: "Amtliche WARNUNG vor \(event)",
          isThunderstorm: isThunderstorm, severity: "moderate", onset: begins,
          expires: begins + 3 * 3600)
      }
      return Stored(
        latitude: 47.42, longitude: 10.98, altitude: 1000, stops: stops,
        forecast: WeatherForecast(
          fetchedAt: asOf, source: .init(name: "Open-Meteo.com"),
          places: [.init(altitude: 1000, hours: hours(0, 0))]
            + stops.map {
              .init(
                altitude: $0.altitude,
                hours: hours(($0.altitude - 1000) / 80, $0.altitude > 1300 ? 15 : 0))
            },
          quarters: quarters, sunsets: [now.timeIntervalSince1970 + 3 * 3600],
          sunrises: [now.timeIntervalSince1970 + 18 * 3600],
          warnings: hasStorm
            ? [
              warning("GEWITTER", true), warning("STURMBÖEN", false), warning("STARKREGEN", false),
            ]
            : [], warningService: "dwd"))
    }

    func show(_ demo: Stored?, problem: String? = nil) {
      stored = demo
      self.problem = problem
      lastTry = .distantFuture
    }
  #endif
}
