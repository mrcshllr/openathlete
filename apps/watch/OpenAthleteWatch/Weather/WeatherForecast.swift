import Foundation

/// What falls from `time` on until the next step (weather-forecast.dto.ts).
/// Times are seconds since 1970.
struct WeatherStep: Codable, Equatable {
  var time: Double
  /// mm, snow melted
  var precipitation: Double
  /// Of it as snow, cm
  var snowfall: Double
  /// WMO code
  var code: Int

  var kind: Precipitation? { Precipitation(self) }
  var isThunderstorm: Bool { code >= 95 }
}

struct WeatherHour: Codable, Equatable {
  var time: Double
  var precipitation: Double
  var snowfall: Double
  var code: Int
  var temperature: Double
  var feelsLike: Double
  /// km/h
  var wind: Double
  /// Degrees it comes from
  var windDirection: Double
  /// The strongest of this hour
  var gusts: Double
  var freezingLevel: Double?

  var step: WeatherStep {
    WeatherStep(time: time, precipitation: precipitation, snowfall: snowfall, code: code)
  }
}

struct WeatherWarning: Codable, Equatable, Identifiable {
  var id: String
  var event: String
  var headline: String
  var isThunderstorm: Bool
  var severity: String?
  var onset: Double
  var expires: Double?

  func isOver(at date: Date) -> Bool {
    expires.map { $0 <= date.timeIntervalSince1970 } ?? false
  }

  /// The service writes in capitals: "SCHWERES GEWITTER"
  var title: String { event == event.uppercased() ? event.capitalized : event }
}

/// GET /weather-forecast
struct WeatherForecast: Codable, Equatable {
  struct Source: Codable, Equatable {
    var name: String
  }
  struct Place: Codable, Equatable {
    /// What its temperatures are for
    var altitude: Double
    var hours: [WeatherHour]
  }

  var fetchedAt: Double
  var source: Source
  /// Where the athlete was, then the places ahead on the route
  var places: [Place]
  /// The next six hours at the first place, in steps of 15 minutes
  var quarters: [WeatherStep]
  var sunsets: [Double]
  var sunrises: [Double]
  var warnings: [WeatherWarning]
  /// "dwd", "none" where nobody asked warns, or "failed"
  var warningService: String

  var isValid: Bool { places.first?.hours.isEmpty == false }
}

enum Precipitation: String, Codable {
  case rain, snow

  /// Nothing below what one would feel: 0.1 mm in the step
  init?(_ step: WeatherStep) {
    guard step.precipitation >= 0.1 || step.snowfall >= 0.1 else { return nil }
    // 7 cm of snow are 10 mm of water
    self = step.snowfall / 0.7 >= step.precipitation / 2 ? .snow : .rain
  }

  var title: String { self == .snow ? "Schnee" : "Regen" }
}

extension WeatherForecast.Place {
  /// The weather at a moment and an altitude; none beyond the last hour
  func weather(at time: Double, altitude: Double? = nil) -> WeatherHour? {
    guard let index = hours.lastIndex(where: { $0.time <= time }) ?? (hours.isEmpty ? nil : 0),
      time < hours[index].time + 3600, time > hours[index].time - 3600
    else { return nil }
    var hour = hours[index]
    if index + 1 < hours.count {
      let next = hours[index + 1]
      let share = max(0, min(1, (time - hour.time) / (next.time - hour.time)))
      func between(_ value: KeyPath<WeatherHour, Double>) -> Double {
        hour[keyPath: value] + (next[keyPath: value] - hour[keyPath: value]) * share
      }
      (hour.temperature, hour.feelsLike, hour.wind) = (
        between(\.temperature), between(\.feelsLike), between(\.wind)
      )
      if share >= 0.5 { hour.windDirection = next.windDirection }
    }
    if let altitude {
      // Climbed since it was loaded: 6.5 degrees in 1000 m, as Open-Meteo
      // brings its model to the altitude asked for
      let colder = (altitude - self.altitude) * 0.0065
      hour.temperature -= colder
      hour.feelsLike -= colder
    }
    return hour
  }
}

/// A place ahead on the route whose weather is asked for
struct WeatherStop: Codable, Equatable {
  var name: String
  /// Metres from the start of the route
  var distance: Double
  var altitude: Double
  var latitude: Double
  var longitude: Double
}

/// The weather as the pages show it, at one moment. Part of the snapshot.
struct WeatherStatus: Codable, Equatable {
  enum Age: String, Codable {
    case current
    /// Over an hour old: shown in grey, with its time
    case old
    /// Over six hours: not shown at all
    case gone
  }

  /// The weather when the athlete comes by
  struct Stop: Codable, Equatable, Identifiable {
    var name: String
    var distance: Double
    var altitude: Double
    var arrival: Date
    var weather: WeatherHour
    var id: Double { distance }
  }

  /// Where on the way ahead it rains or snows as the athlete comes by
  struct Zone: Codable, Equatable {
    var start: Double
    var end: Double
    var kind: Precipitation
  }

  struct Storm: Codable, Equatable {
    /// Nil while it is there already
    var from: Date?
    var until: Date?
    /// The official warning it is from; else the forecast alone
    var isOfficial: Bool
  }

  var asOf: Date
  var age: Age
  /// Now, at the athlete's altitude; nil once the forecast is gone
  var now: WeatherHour?
  /// The hours from this one on
  var hours: [WeatherHour] = []
  /// The next two hours, in steps of 15 minutes
  var quarters: [WeatherStep] = []
  /// What falls now or next, from when, and until when if that is foreseen
  var falling: Falling?
  var storm: Storm?
  var warnings: [WeatherWarning] = []
  var stops: [Stop] = []
  var zones: [Zone] = []
  var sunset: Date?
  var isNight = false
  /// The way the athlete goes, for the wind
  var course: Double?
  var sourceName = ""

  struct Falling: Codable, Equatable {
    var kind: Precipitation
    var from: Date
    var until: Date?
    var isNow: Bool
    /// From the hourly forecast: the start is no better known than the hour
    var isRough = false
  }

  static let oldAfter: TimeInterval = 3600
  static let goneAfter: TimeInterval = 6 * 3600

  init(asOf: Date, age: Age) {
    self.asOf = asOf
    self.age = age
  }

  /// `arrival` tells when the athlete is at a place of the route; nil for one
  /// that is behind, or without a route
  init(
    _ forecast: WeatherForecast, stops places: [WeatherStop] = [], at date: Date,
    altitude: Double? = nil, course: Double? = nil, progress: Double? = nil,
    routeEnd: Double? = nil, arrival: (Double) -> Date? = { _ in nil }
  ) {
    let time = date.timeIntervalSince1970
    asOf = Date(timeIntervalSince1970: forecast.fetchedAt)
    let seconds = date.timeIntervalSince(asOf)
    age = seconds > Self.goneAfter ? .gone : seconds > Self.oldAfter ? .old : .current
    self.course = course
    sourceName = forecast.source.name
    sunset = forecast.sunsets.first { $0 > time }.map { Date(timeIntervalSince1970: $0) }
    let nextRise = forecast.sunrises.first { $0 > time }
    isNight =
      nextRise.map { rise in sunset.map { rise < $0.timeIntervalSince1970 } ?? true } ?? false
    // Official ones hold until they end, whatever the age of the forecast
    warnings = forecast.warnings.filter { !$0.isOver(at: date) }
    guard age != .gone, let here = forecast.places.first,
      let now = here.weather(at: time, altitude: altitude)
    else {
      if age != .gone { age = .gone }
      storm = Self.storm(warnings, [], at: date)
      return
    }
    self.now = now
    hours = here.hours.filter { $0.time + 3600 > time }
    let ahead = forecast.quarters.filter { $0.time + 900 > time }
    quarters = Array(ahead.prefix(8))
    falling = Self.falling(ahead, hours, at: date)
    storm = Self.storm(warnings, ahead + hours.map(\.step), at: date)

    // The athlete's place comes first, those of the route after it
    let known = zip(places, forecast.places.dropFirst()).map { (stop: $0, place: $1) }
    stops = known.compactMap { stop, place in
      guard let arrival = arrival(stop.distance), arrival > date,
        let weather = place.weather(at: arrival.timeIntervalSince1970)
      else { return nil }
      return Stop(
        name: stop.name, distance: stop.distance, altitude: stop.altitude, arrival: arrival,
        weather: weather)
    }
    if let progress, let routeEnd, routeEnd > progress {
      zones = Self.zones(from: progress, to: routeEnd) { metres in
        guard let there = arrival(metres) else { return nil }
        let seconds = there.timeIntervalSince1970
        let nearest = known.min { abs($0.stop.distance - metres) < abs($1.stop.distance - metres) }
        if let nearest, abs(nearest.stop.distance - metres) < metres - progress {
          return nearest.place.weather(at: seconds)?.step.kind
        }
        if let quarter = ahead.last(where: { $0.time <= seconds }), seconds < quarter.time + 900 {
          return quarter.kind
        }
        return here.weather(at: seconds)?.step.kind
      }
    }
  }

  private static func falling(
    _ quarters: [WeatherStep], _ hours: [WeatherHour], at date: Date
  ) -> Falling? {
    func day(_ time: Double) -> Date { Date(timeIntervalSince1970: time) }
    if let first = quarters.firstIndex(where: { $0.kind != nil }), let kind = quarters[first].kind {
      // A dry step alone is no end
      let end = quarters.indices.first {
        $0 > first && quarters[$0].kind == nil
          && ($0 + 1 >= quarters.count || quarters[$0 + 1].kind == nil)
      }
      let isNow = quarters[first].time <= date.timeIntervalSince1970
      return Falling(
        kind: kind, from: day(quarters[first].time), until: end.map { day(quarters[$0].time) },
        isNow: isNow)
    }
    // What the quarters cover is dry
    let covered = quarters.last.map { $0.time + 900 } ?? date.timeIntervalSince1970
    guard let hour = hours.first(where: { $0.time + 3600 > covered && $0.step.kind != nil }),
      let kind = hour.step.kind
    else { return nil }
    return Falling(kind: kind, from: day(max(covered, hour.time)), isNow: false, isRough: true)
  }

  private static func storm(
    _ warnings: [WeatherWarning], _ steps: [WeatherStep], at date: Date
  ) -> Storm? {
    let time = date.timeIntervalSince1970
    let warning = warnings.first { $0.isThunderstorm }
    // Further away, it is too vague to act on
    let foreseen = steps.filter { $0.isThunderstorm && $0.time < time + 6 * 3600 }.map(\.time).min()
    guard warning != nil || foreseen != nil else { return nil }
    let from = [warning?.onset, foreseen].compactMap { $0 }.min() ?? time
    return Storm(
      from: from > time ? Date(timeIntervalSince1970: from) : nil,
      until: warning?.expires.map { Date(timeIntervalSince1970: $0) }, isOfficial: warning != nil)
  }

  /// Stretches of one kind, looked at in 40 places
  private static func zones(
    from start: Double, to end: Double, kind: (Double) -> Precipitation?
  ) -> [Zone] {
    let step = (end - start) / 40
    var found: [Zone] = []
    for index in 0..<40 {
      let from = start + Double(index) * step
      guard let kind = kind(from + step / 2) else { continue }
      if let last = found.last, last.kind == kind, last.end >= from - 1 {
        found[found.count - 1].end = from + step
      } else {
        found.append(Zone(start: from, end: from + step, kind: kind))
      }
    }
    return found
  }

  /// The place with the hardest weather ahead: thunder, then wind and cold
  var hardestStop: Stop? {
    guard stops.count > 1 else { return nil }
    func hardness(_ stop: Stop) -> Double {
      let weather = stop.weather
      return (weather.step.isThunderstorm ? 100 : 0) + weather.gusts - weather.feelsLike
        + (weather.step.kind == nil ? 0 : 10)
    }
    guard let hardest = stops.max(by: { hardness($0) < hardness($1) }) else { return nil }
    // On a calm day none is
    let weather = hardest.weather
    let isHard =
      weather.gusts >= Self.strongGusts || weather.step.kind != nil || weather.feelsLike <= -10
      || weather.step.isThunderstorm
    return isHard ? hardest : nil
  }

  /// From here on, gusts are orange and worth a word: Beaufort 8 begins at 62
  static let strongGusts = 60.0
}

// MARK: - In words

extension WeatherStatus {
  /// "Schnee ab 14:15"
  var fallingText: String {
    guard let falling else { return "Vorerst trocken" }
    let title = falling.kind.title
    if falling.isNow {
      return falling.until.map { "\(title) bis \(Format.clock($0))" } ?? "\(title) hält an"
    }
    return "\(title) ab \(falling.isRough ? "etwa " : "")\(Format.clock(falling.from))"
  }

  /// How the wind changes within the next three hours, where it matters
  private var windText: String? {
    guard let gusts = now?.gusts else { return nil }
    let later = hours.dropFirst().prefix(3).map(\.gusts)
    guard let most = later.max(), let least = later.last else { return nil }
    if most >= gusts + 10, most >= 40 { return "Wind nimmt zu" }
    if gusts >= 40, least <= gusts - 15 { return "Wind lässt nach" }
    return nil
  }

  var stormText: String? {
    storm.map { $0.from.map { "Gewitter ab etwa \(Format.clock($0))" } ?? "Gewitter jetzt möglich" }
  }

  /// One sentence for the weather page
  var sentence: String { [fallingText, windText].compactMap { $0 }.joined(separator: ", ") }

  /// "vor 1:30 h"
  func ageText(at date: Date) -> String {
    let minutes = max(0, Int(date.timeIntervalSince(asOf) / 60))
    return minutes < 60
      ? "vor \(minutes) min" : String(format: "vor %d:%02d h", minutes / 60, minutes % 60)
  }

  /// Where the wind comes from, seen by the athlete; from the compass while
  /// they stand
  var windFrom: String { now.map { Self.windWords(from: $0.windDirection, course: course) } ?? "" }

  static func windWords(from direction: Double, course: Double?) -> String {
    let names =
      course == nil
      ? [
        "aus Norden", "aus Nordost", "aus Osten", "aus Südost", "aus Süden", "aus Südwest",
        "aus Westen", "aus Nordwest",
      ]
      : [
        "von vorn", "von rechts vorn", "von rechts", "von rechts hinten", "von hinten",
        "von links hinten", "von links", "von links vorn",
      ]
    let angle = (direction - (course ?? 0) + 720).truncatingRemainder(dividingBy: 360)
    return names[Int((angle / 45).rounded()) % 8]
  }

  /// "−3°", with a real minus
  static func degrees(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "--" }
    let whole = Int(value.rounded())
    return "\(whole < 0 ? "−" : "")\(abs(whole))°"
  }

  /// SF Symbol of a WMO code
  static func symbol(_ code: Int, isNight: Bool = false) -> String {
    switch code {
    case 0: return isNight ? "moon.stars.fill" : "sun.max.fill"
    case 1, 2: return isNight ? "cloud.moon.fill" : "cloud.sun.fill"
    case 45, 48: return "cloud.fog.fill"
    case 51...57: return "cloud.drizzle.fill"
    case 65, 82: return "cloud.heavyrain.fill"
    case 61...67, 80, 81: return "cloud.rain.fill"
    case 71...77, 85, 86: return "cloud.snow.fill"
    case 95...: return "cloud.bolt.rain.fill"
    default: return "cloud.fill"
    }
  }

  static func name(_ code: Int) -> String {
    switch code {
    case 0: return "Klar"
    case 1, 2: return "Leicht bewölkt"
    case 45, 48: return "Nebel"
    case 51...57: return "Nieselregen"
    case 61...67, 80...82: return "Regen"
    case 71...77, 85, 86: return "Schnee"
    case 95...: return "Gewitter"
    default: return "Bewölkt"
    }
  }
}
