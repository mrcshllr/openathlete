import Foundation

/// GET /watch/today: the day's sessions, zones and reference values
struct TodayResponse: Codable {
  var sessions: [PlannedSession]
  /// The week after; missing from a server older than it
  var upcoming: [PlannedSession]?
  var metrics: [String: Double]
  var zones: Zones
  /// Missing from a server older than them
  var powerRecords: [PowerRecord]?

  struct PowerRecord: Codable {
    var sport: String
    var seconds: Int
    var watts: Double
  }

  struct Zones: Codable {
    var HEARTRATE: [Zone]
    var POWER: [Zone]
    var PACE: [Zone]
  }

  /// The sessions of a day, when this was fetched for `fetched`: the days
  /// after it come from the week ahead, also without network
  func sessions(on day: String, fetched: String?) -> [PlannedSession] {
    if day == fetched { return sessions }
    return (upcoming ?? []).filter { $0.date == day }
  }

  /// Those after a day, the next first
  func sessions(after day: String) -> [PlannedSession] {
    (upcoming ?? []).filter { ($0.date ?? "") > day }
  }

  static let empty = TodayResponse(
    sessions: [], metrics: [:], zones: Zones(HEARTRATE: [], POWER: [], PACE: []))
}

struct Zone: Codable, Hashable {
  var name: String
  var min: Double
  var max: Double
  /// The sports the values are for; empty for every sport
  var sports: [String]
}

struct PlannedSession: Codable, Identifiable, Hashable {
  var eventId: Int
  /// The day it is planned for, YYYY-MM-DD
  var date: String?
  var name: String
  var sport: String
  var description: String
  var goalDuration: Double?
  var goalDistance: Double?
  /// Missing from a server older than it
  var goalAscent: Double?
  var steps: [PlannedStep]
  var id: Int { eventId }
}

/// A step in the shape of Garmin's training API (see the server's
/// watch.dto.ts): a step, or a repeat holding steps
indirect enum PlannedStep: Codable, Hashable {
  case step(Step)
  case repeatBlock(count: Int, steps: [PlannedStep])

  struct Step: Codable, Hashable {
    var stepOrder: Int
    var intensity: String
    var description: String
    var durationType: String
    var durationValue: Double?
    var targetType: String?
    var targetValueLow: Double?
    var targetValueHigh: Double?
    var targetValueType: String?
  }

  private enum CodingKeys: String, CodingKey { case type, repeatValue, steps }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    if try container.decode(String.self, forKey: .type) == "WorkoutRepeatStep" {
      self = .repeatBlock(
        count: try container.decode(Int.self, forKey: .repeatValue),
        steps: try container.decode([PlannedStep].self, forKey: .steps))
    } else {
      self = .step(try Step(from: decoder))
    }
  }

  func encode(to encoder: Encoder) throws {
    switch self {
    case .step(let step):
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode("WorkoutStep", forKey: .type)
      try step.encode(to: encoder)
    case .repeatBlock(let count, let steps):
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode("WorkoutRepeatStep", forKey: .type)
      try container.encode(count, forKey: .repeatValue)
      try container.encode(steps, forKey: .steps)
    }
  }
}

/// What the metrics need of the athlete: zones and reference values
struct AthleteProfile: Codable {
  var heartRateMax: Double?
  var heartRateZones: [Zone] = []
  var powerZones: [Zone] = []
  var ftp: Double?
  /// Over GraphicHistory.powerSpans
  var powerRecords: [Double?]?

  init(today: TodayResponse, sport: Sport) {
    heartRateMax = today.metrics["HR_MAX"]
    let isBike = sport.kind == .bike
    ftp = isBike ? today.metrics["FTP_CYCLING"] : today.metrics["FTP_RUNNING"]
    heartRateZones = Self.forSport(today.zones.HEARTRATE, sport)
    powerZones = Self.forSport(today.zones.POWER, sport)
    // Of the sport's kind: a run on a trail is measured against every run
    let records = (today.powerRecords ?? []).filter { Sport.from(server: $0.sport)?.kind == sport.kind }
    powerRecords = GraphicHistory.powerSpans.map { span in
      records.filter { $0.seconds == span }.map(\.watts).max()
    }
  }

  /// The values written for the sport, else those for every sport
  private static func forSport(_ zones: [Zone], _ sport: Sport) -> [Zone] {
    let own = zones.filter { $0.sports.contains(sport.serverSport) }
    return own.isEmpty ? zones.filter { $0.sports.isEmpty } : own
  }

  /// 1-based zone of a value, by the athlete's zones or by % of HR max
  func heartRateZone(_ bpm: Double) -> Int? {
    if !heartRateZones.isEmpty {
      return Self.zoneIndex(bpm, heartRateZones)
    }
    guard let max = heartRateMax, max > 0 else { return nil }
    let percent = bpm / max
    switch percent {
    case ..<0.6: return 1
    case ..<0.7: return 2
    case ..<0.8: return 3
    case ..<0.9: return 4
    default: return 5
    }
  }

  func powerZone(_ watts: Double) -> Int? {
    if !powerZones.isEmpty { return Self.zoneIndex(watts, powerZones) }
    guard let ftp, ftp > 0 else { return nil }
    let limits = Self.cogganLimits
    return (limits.firstIndex { watts / ftp < $0 } ?? limits.count) + 1
  }

  /// The borders of the zones above, for the graphic fields
  var heartRateScale: ZoneScale? {
    if !heartRateZones.isEmpty { return Self.scale(heartRateZones) }
    guard let max = heartRateMax, max > 0 else { return nil }
    return ZoneScale([0.6, 0.7, 0.8, 0.9].map { $0 * max })
  }

  var powerScale: ZoneScale? {
    if !powerZones.isEmpty { return Self.scale(powerZones) }
    guard let ftp, ftp > 0 else { return nil }
    return ZoneScale(Self.cogganLimits.map { $0 * ftp })
  }

  private static func scale(_ zones: [Zone]) -> ZoneScale? {
    ZoneScale(Array(zones.map { Double($0.min) }.sorted().dropFirst()))
  }

  /// Coggan's seven zones, in parts of FTP
  private static let cogganLimits = [0.55, 0.75, 0.90, 1.05, 1.20, 1.50]

  private static func zoneIndex(_ value: Double, _ zones: [Zone]) -> Int {
    let sorted = zones.sorted { $0.min < $1.min }
    if let index = sorted.lastIndex(where: { value >= $0.min }) { return index + 1 }
    return 1
  }
}
