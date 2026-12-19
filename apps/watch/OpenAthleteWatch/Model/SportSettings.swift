import Foundation
import Observation

/// How many fields a page shows, and how they are arranged
enum PageLayout: Int, CaseIterable, Codable, Identifiable {
  case one = 1, two = 2, three = 3, four = 4, six = 6, eight = 8
  var id: Int { rawValue }
  var title: String { rawValue == 1 ? "1 Feld" : "\(rawValue) Felder" }
}

/// One data page: a layout and its fields, in reading order
struct DataPage: Codable, Identifiable, Hashable {
  var id = UUID()
  var layout: PageLayout
  var fields: [DataField]

  init(_ fields: [DataField]) {
    let layout = PageLayout.allCases.first { $0.rawValue >= fields.count } ?? .eight
    self.layout = layout
    self.fields = fields
    fit()
  }

  /// As many fields as the layout holds, filled with the time if short
  mutating func fit() {
    if fields.count > layout.rawValue {
      fields = Array(fields.prefix(layout.rawValue))
    }
    while fields.count < layout.rawValue { fields.append(.time) }
  }
}

/// Vibrations when a value leaves a range, outside planned sessions too
struct AlarmSettings: Codable, Hashable {
  var heartRateEnabled = false
  var heartRateLow: Double = 110
  var heartRateHigh: Double = 165
  var paceEnabled = false
  /// Seconds per kilometer: slower than this vibrates
  var paceSlowest: Double = 360
  /// Seconds per kilometer: faster than this vibrates
  var paceFastest: Double = 270
}

struct SportSettings: Codable, Hashable {
  var pages: [DataPage]
  /// Meters; nil switches the automatic lap off
  var autoLapMeters: Double?
  var showMap = true
  /// Vibrate at each step of a planned session and when off its target
  var intervalAlerts = true
  var alarms = AlarmSettings()

  /// Pages like a Suunto or Garmin default for the sport
  static func defaults(for sport: Sport) -> SportSettings {
    switch sport.kind {
    case .run:
      return SportSettings(
        pages: [
          DataPage([.heartRate, .pace, .distance, .time, .lapPace, .averagePace]),
          DataPage([.normalizedGradedPace, .gradeAdjustedPace, .power, .cadence]),
          DataPage([.altitude, .ascent, .verticalSpeed, .grade, .descent, .averageAscentSpeed]),
          DataPage([.lapNumber, .lapTime, .lapDistance, .lapPace, .lapHeartRate, .lapPower,
                    .lastLapTime, .lastLapPace]),
        ],
        autoLapMeters: sport == .trailRunning ? nil : 1000)
    case .bike:
      return SportSettings(
        pages: [
          DataPage([.speed, .heartRate, .distance, .time, .averageSpeed, .ascent]),
          DataPage([.power3s, .normalizedPower, .averagePower, .cadence]),
          DataPage([.altitude, .grade, .verticalSpeed, .ascent]),
          DataPage([.lapNumber, .lapTime, .lapDistance, .lapSpeed]),
        ],
        autoLapMeters: 5000)
    case .ski:
      return SportSettings(
        pages: [
          DataPage([.heartRate, .speed, .distance, .time, .ascent, .descent]),
          DataPage([.altitude, .verticalSpeed, .averageAscentSpeed, .grade]),
          DataPage([.lapNumber, .lapTime, .lapAscent, .lapAscentSpeed]),
        ],
        autoLapMeters: nil)
    case .walk:
      return SportSettings(
        pages: [
          DataPage([.time, .distance, .heartRate, .ascent, .altitude, .averagePace]),
          DataPage([.verticalSpeed, .averageAscentSpeed, .grade, .descent]),
          DataPage([.clock, .calories]),
        ],
        autoLapMeters: nil)
    }
  }
}

/// The settings of every sport, kept on the watch
@Observable
final class SettingsStore {
  static let shared = SettingsStore()

  private(set) var settings: [Sport: SportSettings] = [:]
  private let key = "sportSettings.v1"

  init() {
    if let data = UserDefaults.standard.data(forKey: key),
      let stored = try? JSONDecoder().decode([String: SportSettings].self, from: data)
    {
      for (raw, value) in stored {
        if let sport = Sport(rawValue: raw) { settings[sport] = value }
      }
    }
  }

  func settings(for sport: Sport) -> SportSettings {
    settings[sport] ?? .defaults(for: sport)
  }

  func update(_ sport: Sport, _ change: (inout SportSettings) -> Void) {
    var value = settings(for: sport)
    change(&value)
    for index in value.pages.indices { value.pages[index].fit() }
    settings[sport] = value
    save()
  }

  func reset(_ sport: Sport) {
    settings[sport] = nil
    save()
  }

  private func save() {
    let stored = Dictionary(uniqueKeysWithValues: settings.map { ($0.key.rawValue, $0.value) })
    if let data = try? JSONEncoder().encode(stored) {
      UserDefaults.standard.set(data, forKey: key)
    }
  }
}
