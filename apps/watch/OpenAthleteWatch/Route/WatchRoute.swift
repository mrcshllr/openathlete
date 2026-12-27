import CoreLocation
import Foundation

/// A place on the route with a name; the watch counts down to the next one
struct RouteWaypoint: Codable, Hashable {
  var name: String
  /// Metres from the start
  var distance: Double
  /// Whether a new lap starts there
  var lap: Bool
}

/// The offline map the server has built for a route
struct RouteMapInfo: Codable, Hashable {
  /// BUILDING, READY or FAILED
  var status: String
  var tiles: Int
  var bytes: Int
  /// Another one than the watch holds: the map was built anew
  var version: String
  var attribution: String

  var isReady: Bool { status == "READY" }
}

/// GET /route: a route without its line
struct RouteSummary: Codable, Hashable, Identifiable {
  var routeId: Int
  var name: String
  var distance: Double
  var climb: Double
  var descent: Double
  var waypoints: [RouteWaypoint]
  var updatedAt: String
  var map: RouteMapInfo?
  var id: Int { routeId }
}

/// GET /route/:id/watch: a route with, at each of its samples (one every
/// 25 m), what has been climbed, descended and spent since the start
struct WatchRoute: Codable {
  struct Profile: Codable {
    var distance: [Double]
    var altitude: [Double]
    /// Latitude and longitude
    var latlng: [[Double]]
  }
  struct Track: Codable {
    var ascent: [Double]
    var descent: [Double]
    /// Seconds in motion at the athlete's own running speed on each slope
    var seconds: [Double]
  }

  var routeId: Int
  var name: String
  var waypoints: [RouteWaypoint]
  var updatedAt: String
  var profile: Profile
  var track: Track

  /// Whether all the lists belong together: a route that does not hold must
  /// not end a recording
  var isValid: Bool {
    let count = profile.distance.count
    return count > 1 && profile.latlng.count == count
      && profile.latlng.allSatisfy { $0.count == 2 }
      && track.ascent.count == count && track.descent.count == count
      && track.seconds.count == count
  }

  func coordinate(_ index: Int) -> CLLocationCoordinate2D {
    CLLocationCoordinate2D(
      latitude: profile.latlng[index][0], longitude: profile.latlng[index][1])
  }
}
