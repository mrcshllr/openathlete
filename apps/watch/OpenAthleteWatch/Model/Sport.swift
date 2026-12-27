import HealthKit

/// The sports the watch records, each with the Apple Health type it is saved
/// as and the OpenAthlete sport it becomes on the server.
enum Sport: String, CaseIterable, Codable, Identifiable, Hashable, Sendable {
  case running
  case trailRunning
  case skiTouring
  case nordicClassic
  case nordicSkating
  case roadBike
  case gravelBike
  case mountainBike
  case hiking
  case mountaineering

  var id: String { rawValue }

  /// How the sport moves: decides pace or speed, and the default pages
  enum Kind { case run, bike, ski, walk }

  var kind: Kind {
    switch self {
    case .running, .trailRunning: return .run
    case .roadBike, .gravelBike, .mountainBike: return .bike
    case .skiTouring, .nordicClassic, .nordicSkating: return .ski
    case .hiking, .mountaineering: return .walk
    }
  }

  var title: String {
    switch self {
    case .running: return "Laufen"
    case .trailRunning: return "Trailrunning"
    case .skiTouring: return "Skitour"
    case .nordicClassic: return "Langlauf klassisch"
    case .nordicSkating: return "Langlauf Skating"
    case .roadBike: return "Rennrad"
    case .gravelBike: return "Gravel"
    case .mountainBike: return "Mountainbike"
    case .hiking: return "Wandern"
    case .mountaineering: return "Bergsteigen"
    }
  }

  var symbol: String {
    switch self {
    case .running: return "figure.run"
    case .trailRunning: return "figure.run.circle"
    case .skiTouring: return "figure.skiing.crosscountry"
    case .nordicClassic, .nordicSkating: return "figure.skiing.crosscountry"
    case .roadBike, .gravelBike: return "bicycle"
    case .mountainBike: return "figure.outdoor.cycle"
    case .hiking: return "figure.hiking"
    case .mountaineering: return "mountain.2"
    }
  }

  /// Apple Health knows fewer sports: the closest type, corrected on the
  /// server after the import (see Corrections)
  var activityType: HKWorkoutActivityType {
    switch self {
    case .running, .trailRunning: return .running
    case .roadBike, .gravelBike, .mountainBike: return .cycling
    case .skiTouring, .nordicClassic, .nordicSkating: return .crossCountrySkiing
    case .hiking, .mountaineering: return .hiking
    }
  }

  /// OpenAthlete's sport (SportType)
  var serverSport: String {
    switch self {
    case .running: return "RUNNING"
    case .trailRunning: return "TRAIL_RUNNING"
    case .skiTouring: return "BACKCOUNTRY_SKI"
    case .nordicClassic, .nordicSkating: return "NORDIC_SKI"
    case .roadBike: return "CYCLING"
    case .gravelBike: return "GRAVEL_RIDE"
    case .mountainBike: return "MOUNTAIN_BIKE_RIDE"
    case .hiking, .mountaineering: return "HIKING"
    }
  }

  /// Pace (min/km) rather than speed (km/h)
  var showsPace: Bool { kind == .run || kind == .walk }

  /// The sport a planned session of the server is recorded as
  static func from(server sport: String) -> Sport? {
    switch sport {
    case "RUNNING", "VIRTUAL_RUN": return .running
    case "TRAIL_RUNNING": return .trailRunning
    case "BACKCOUNTRY_SKI", "SNOWSHOE": return .skiTouring
    case "NORDIC_SKI", "ROLLER_SKI": return .nordicClassic
    case "CYCLING", "VIRTUAL_RIDE", "E_BIKE_RIDE": return .roadBike
    case "GRAVEL_RIDE": return .gravelBike
    case "MOUNTAIN_BIKE_RIDE", "E_MOUNTAIN_BIKE_RIDE": return .mountainBike
    case "HIKING", "WALK": return .hiking
    default: return nil
    }
  }

  /// A title for the recording, as the Suunto and Garmin apps name theirs
  func recordingName(at date: Date) -> String {
    let hour = Calendar.current.component(.hour, from: date)
    let part: String
    switch hour {
    case 5..<11: part = "Morgen"
    case 11..<14: part = "Mittag"
    case 14..<18: part = "Nachmittag"
    case 18..<22: part = "Abend"
    default: part = "Nacht"
    }
    return "\(title) am \(part)"
  }
}
