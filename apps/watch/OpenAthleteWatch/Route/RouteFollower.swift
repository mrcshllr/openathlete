import CoreLocation
import Foundation

/// What is left to a point ahead on the route
struct RouteTarget: Codable {
  var name: String
  var distance: Double
  var ascent: Double
  var descent: Double
  /// Seconds at the pace of the day
  var time: TimeInterval
}

/// What is left of a climb of the route: of the one the athlete is on, else
/// of the next one ahead, which is then all of it
struct RouteClimbStatus: Codable, Equatable {
  /// Which of the route's climbs, from 0, and how many there are
  var index: Int
  var count: Int
  /// The waypoint at its top, where there is one
  var top: String?
  /// Metres to its foot; 0 on the climb
  var ahead: Double
  var distance: Double
  var ascent: Double
  /// Percent, on average
  var grade: Double
  /// Seconds at the pace of the day
  var time: TimeInterval
  /// Where it starts and ends, in metres from the start of the route
  var start: Double
  var end: Double
  /// The stretch between its waypoints that the athlete is on, before its
  /// foot the first one; none on a climb without a waypoint below its top
  var section: Section? = nil

  struct Section: Codable, Equatable {
    var start: Double
    var end: Double
    /// The waypoint it leads to; none where it leads to the top
    var name: String?
    /// Whether that is the next waypoint, which the WP- fields count down to
    var isNext: Bool
  }

  var isClimbing: Bool { ahead <= 0 }
  /// "Anstieg bis Eckbauer", or its number among the route's climbs
  var title: String { top.map { "Anstieg bis \($0)" } ?? "Anstieg \(index + 1)/\(count)" }
}

/// Where the athlete stands on the route, for the data fields and the map
struct RouteStatus: Codable {
  /// The next waypoint; the end after the last one
  var waypoint: RouteTarget
  var end: RouteTarget
  /// Metres off the route and the way back to it, once it was left
  var offRoute: OffRoute?
  /// Metres from the start, along the route
  var progress: Double?
  /// None once the last climb is behind, or on a route without one
  var climb: RouteClimbStatus?
  /// Missing from a recording an older version began
  var overview: RouteOverview?

  struct OffRoute: Codable {
    var distance: Double
    /// Degrees from north to the nearest point of the route
    var bearing: Double
  }
}

enum RouteEvent: Equatable {
  /// The waypoint with this index was reached: along the route, or within
  /// the athlete's radius of its place
  case waypoint(Int)
  case finished
  case left
  case back
  /// The foot of the climb with this index was passed, and its top
  case climb(Int)
  case climbed(Int)
  /// The stretch of steep ground with this index is just ahead
  case steep(Int)
}

/// Finds the athlete on the route, fix by fix. Progress is measured along
/// the line, not as the crow flies: on switchbacks, loops and ways out and
/// back the line passes a place several times, and the one that continues the
/// way so far is meant.
final class RouteFollower {
  let route: WatchRoute
  /// Metres from the start, along the route
  private(set) var progress: Double = 0
  /// Whether the athlete has been on the route yet: before, nothing is
  /// "off route", as the way to its start is not
  private(set) var hasJoined = false
  private(set) var isOff = false
  private(set) var isFinished = false
  /// The next waypoint; `waypoints.count` once all are behind
  private(set) var nextWaypoint = 0
  let heights: RouteHeights
  private let overview: RouteOverview
  /// The climb the athlete is on or the next one ahead; `climbs.count` once
  /// all are behind
  private(set) var nextClimb = 0
  private(set) var isClimbing = false
  /// Beside the route; known only once the map has looked at all of it
  var steepStretches: [SteepStretch] = [] {
    didSet { toldSteep = [] }
  }
  /// Each is told once, also when the athlete is placed on the route anew
  private var toldSteep: Set<Int> = []

  private let distance: [Double]
  /// Seconds expected up to each sample, by the sport
  private let expected: [Double]
  private var total: Double { distance[distance.count - 1] }

  private var lastFix: (coordinate: CLLocationCoordinate2D, time: TimeInterval)?
  /// Active time since when no fix was on the route
  private var missingSince: TimeInterval?
  private var nearest: Match?
  /// The furthest the route was followed since the athlete was last placed
  /// on it anew: what they are behind of, they have gone back
  private var furthest = 0.0

  // The day's pace: seconds taken on the route against those expected
  private var taken: TimeInterval = 0
  private var foreseen: TimeInterval = 0
  private let trust: TimeInterval

  /// How far a fix may lie from the line: paths are drawn this inexactly, and
  /// the GPS adds its own error in the woods
  private static let reach = 40.0
  /// Longer than this without a fix on the route: it was left
  private static let leftAfter: TimeInterval = 10
  /// A waypoint and the end count as reached this many metres before their
  /// place along the route, whatever the radius
  private static let arrival = 10.0
  /// A place also counts as reached within this many metres of it as the crow
  /// flies: a hut beside the path, a summit passed below. Only for what comes
  /// next, and only once no more than twice the radius of route is left to it:
  /// on switchbacks and on the way back the line passes near a place long
  /// before it leads there.
  var radius = arrival
  /// A waypoint this near the top of a climb gives the climb its name
  private static let named = 150.0
  /// Joining the route this far up a climb is still its foot: later, in the
  /// middle of it, there is no start to tell of
  private static let foot = 100.0
  /// Gone back this far along the route, the athlete may have turned around
  /// where the route itself later comes back the same way. Less is a few
  /// steps back or the GPS wandering during a stop.
  private static let turn = 40.0

  init(route: WatchRoute, kind: Sport.Kind) {
    self.route = route
    distance = route.profile.distance
    heights = RouteHeights(distance: route.profile.distance, altitude: route.profile.altitude)
    if let effort = Self.effort(kind) {
      expected = zip(route.profile.distance, route.track.ascent).map {
        ($0 + effort.climb * $1) / effort.speed
      }
      trust = 120
    } else {
      expected = route.track.seconds
      trust = 600
    }
    overview = RouteOverview(
      total: distance[distance.count - 1], ascent: route.track.ascent.last ?? 0,
      line: heights.line(from: 0, to: heights.total, points: 61).map(\.altitude),
      marks: route.waypoints.map { .init(name: $0.name, distance: $0.distance) })
    nextWaypoint = route.waypoints.firstIndex { $0.distance > Self.arrival }
      ?? route.waypoints.count
  }

  /// The server knows the athlete's speed on slopes from their runs. For the
  /// other sports a metre climbed counts as so many on the flat, at a speed
  /// the day corrects within minutes. The factors are ours: walking after
  /// Naismith's rule (1 h for 5 km or 600 m of climb), the others by feel.
  private static func effort(_ kind: Sport.Kind) -> (climb: Double, speed: Double)? {
    switch kind {
    case .run: return nil
    case .walk: return (8, 1.3)
    case .ski: return (10, 1.4)
    case .bike: return (15, 6.5)
    }
  }

  // MARK: - After a restart of the app

  struct State: Codable {
    var progress: Double
    var hasJoined: Bool
    var isOff: Bool
    var isFinished: Bool
    var nextWaypoint: Int
    var latitude: Double?
    var longitude: Double?
    var fixTime: TimeInterval?
    var missingSince: TimeInterval?
    var taken: TimeInterval
    var foreseen: TimeInterval
  }

  var state: State {
    State(
      progress: progress, hasJoined: hasJoined, isOff: isOff, isFinished: isFinished,
      nextWaypoint: nextWaypoint, latitude: lastFix?.coordinate.latitude,
      longitude: lastFix?.coordinate.longitude, fixTime: lastFix?.time,
      missingSince: missingSince, taken: taken, foreseen: foreseen)
  }

  func restore(_ state: State) {
    progress = state.progress
    furthest = state.progress
    hasJoined = state.hasJoined
    isOff = state.isOff
    isFinished = state.isFinished
    nextWaypoint = state.nextWaypoint
    if let latitude = state.latitude, let longitude = state.longitude, let time = state.fixTime {
      lastFix = (CLLocationCoordinate2D(latitude: latitude, longitude: longitude), time)
    }
    missingSince = state.missingSince
    taken = state.taken
    foreseen = state.foreseen
    _ = climbEvents(jumped: true)
  }

  // MARK: - Fixes

  private struct Match {
    /// Metres along the route
    var along: Double
    /// Metres from the route
    var offset: Double
    /// Metres east and north to the point of the route
    var east: Double
    var north: Double
    /// The way the route runs there, as a vector of any length
    var ahead: (east: Double, north: Double)

    func runsAgainst(_ other: Match) -> Bool {
      let dot = ahead.east * other.ahead.east + ahead.north * other.ahead.north
      let lengths = hypot(ahead.east, ahead.north) * hypot(other.ahead.east, other.ahead.north)
      return lengths > 0 && dot / lengths < -0.5
    }
  }

  /// A fix while the recording runs. `activeTime` is without the pauses.
  func update(
    _ coordinate: CLLocationCoordinate2D, accuracy: Double, activeTime: TimeInterval
  ) -> [RouteEvent] {
    let moved = lastFix.map { Self.metres(from: $0.coordinate, to: coordinate) } ?? 0
    let elapsed = lastFix.map { max(0, activeTime - $0.time) } ?? 0
    lastFix = (coordinate, activeTime)
    let reach = max(Self.reach, min(70, accuracy * 2))

    if hasJoined, missingSince == nil || activeTime - (missingSince ?? 0) < Self.leftAfter,
      let match = continuing(coordinate, moved: moved, reach: reach)
    {
      if let turned = turnedAround(on: match, at: coordinate, reach: reach) {
        // What the steps back took away was not time gained
        foreseen += value(expected, at: furthest) - value(expected, at: progress)
        if turned.along < progress {
          // Back on an earlier leg: what lies ahead of there comes again
          nextWaypoint = min(
            nextWaypoint,
            route.waypoints.firstIndex { $0.distance > turned.along + Self.arrival }
              ?? route.waypoints.count)
        }
        return advance(to: turned.along, elapsed: 0, jumped: true, at: coordinate)
      }
      return advance(to: match.along, elapsed: elapsed, jumped: false, at: coordinate)
    }
    if hasJoined, missingSince == nil { missingSince = activeTime }
    nearest = closest(to: coordinate) { $0.offset }

    // Anywhere on the route: at its start, or back on it after a detour. At
    // once only for the first time, else a parallel path would catch the
    // athlete who is still on the way.
    let mayJoin = !hasJoined || activeTime - (missingSince ?? activeTime) >= Self.leftAfter
    if mayJoin,
      let match = closest(to: coordinate, cost: { self.joinCost($0) }),
      match.offset <= reach
    {
      return advance(to: match.along, elapsed: 0, jumped: true, at: coordinate)
    }
    // Beside the route, a place can still be passed within its radius
    var events = hasJoined ? arrivals(at: coordinate) : []
    if hasJoined, !isOff, !isFinished,
      activeTime - (missingSince ?? activeTime) >= Self.leftAfter,
      (nearest?.offset ?? 0) > reach
    {
      isOff = true
      events.insert(.left, at: 0)
    }
    return events
  }

  /// The place that continues the way so far
  private func continuing(
    _ coordinate: CLLocationCoordinate2D, moved: Double, reach: Double
  ) -> Match? {
    let window = (progress - 150)...(progress + max(150, 3 * moved))
    // Each metre the place is off from where the last step should have led
    // weighs a little: enough to tell the legs of a switchback apart
    let ahead = progress + moved
    let match = closest(to: coordinate, within: window) {
      $0.offset + 0.15 * abs($0.along - ahead)
    }
    return match.flatMap { $0.offset <= reach ? $0 : nil }
  }

  /// On a way out and back, an athlete who turns before the route does walks
  /// its first leg backwards, as far as the line can tell: the way left to the
  /// end would grow all the way home. So once they have gone back far enough,
  /// they are where the route runs their way through this place: where it next
  /// comes back, else where it last led the other way (after a few steps back
  /// on the way home were taken for a turn). Only a leg as near as the one
  /// followed counts, which the next leg of a switchback is not.
  private func turnedAround(
    on match: Match, at coordinate: CLLocationCoordinate2D, reach: Double
  ) -> Match? {
    // Further with a poor position, which wanders more during a stop
    guard furthest - match.along >= max(Self.turn, reach) else { return nil }
    let fits: (Match) -> Bool = {
      $0.offset <= min(reach, match.offset + 10) && $0.runsAgainst(match)
    }
    if furthest + 1 < total,
      let next = closest(
        to: coordinate, within: (furthest + 1)...total, cost: { fits($0) ? $0.along : .infinity }),
      fits(next)
    {
      return next
    }
    if match.along > 1,
      let last = closest(
        to: coordinate, within: 0...(match.along - 1), cost: { fits($0) ? -$0.along : .infinity }),
      fits(last)
    {
      return last
    }
    return nil
  }

  /// Joining prefers the start on a loop, whose end lies in the same place,
  /// and later what lies ahead
  private func joinCost(_ match: Match) -> Double {
    guard hasJoined else { return match.offset + 0.01 * match.along }
    let ahead = match.along - progress
    return match.offset + (ahead < -200 ? 100 : 0) + 0.002 * abs(ahead)
  }

  private func closest(
    to coordinate: CLLocationCoordinate2D, within window: ClosedRange<Double>? = nil,
    cost: (Match) -> Double
  ) -> Match? {
    let points = route.profile.latlng
    let perLatitude = 111_320.0
    let perLongitude = 111_320.0 * cos(coordinate.latitude * .pi / 180)
    let first = window.map { max(0, index(before: $0.lowerBound)) } ?? 0
    var best: (match: Match, cost: Double)?
    var i = first
    while i + 1 < points.count {
      if let window, distance[i] > window.upperBound { break }
      let ax = (points[i][1] - coordinate.longitude) * perLongitude
      let ay = (points[i][0] - coordinate.latitude) * perLatitude
      let dx = (points[i + 1][1] - points[i][1]) * perLongitude
      let dy = (points[i + 1][0] - points[i][0]) * perLatitude
      let length = dx * dx + dy * dy
      let share = length > 0 ? max(0, min(1, -(ax * dx + ay * dy) / length)) : 0
      let east = ax + share * dx
      let north = ay + share * dy
      let match = Match(
        along: distance[i] + share * (distance[i + 1] - distance[i]),
        offset: (east * east + north * north).squareRoot(), east: east, north: north,
        ahead: (dx, dy))
      let value = cost(match)
      if best.map({ value < $0.cost }) ?? true { best = (match, value) }
      i += 1
    }
    return best?.match
  }

  private func advance(
    to along: Double, elapsed: TimeInterval, jumped: Bool, at coordinate: CLLocationCoordinate2D
  ) -> [RouteEvent] {
    var events: [RouteEvent] = []
    if !jumped {
      taken += elapsed
      foreseen += value(expected, at: along) - value(expected, at: progress)
    }
    progress = along
    furthest = jumped ? along : max(furthest, along)
    hasJoined = true
    missingSince = nil
    nearest = nil
    if isOff {
      isOff = false
      events.append(.back)
    }
    if jumped {
      // What a detour or a late start left out was not reached
      let waypoints = route.waypoints
      while nextWaypoint < waypoints.count,
        waypoints[nextWaypoint].distance <= progress + Self.arrival
      {
        nextWaypoint += 1
      }
      return events + climbEvents(jumped: true) + steepEvents()
    }
    return events + arrivals(at: coordinate) + climbEvents(jumped: false) + steepEvents()
  }

  /// The steep ground that begins within the next metres, or that the athlete
  /// has come onto the route beside
  private func steepEvents() -> [RouteEvent] {
    guard
      let index = steepStretches.indices.first(where: {
        !toldSteep.contains($0) && steepStretches[$0].end > progress
          && steepStretches[$0].start - SteepGround.notice <= progress
      })
    else { return [] }
    toldSteep.insert(index)
    return [.steep(index)]
  }

  /// The foot and the top of the climbs that this fix passes. Placed anew on
  /// the route, the athlete is on the climb that lies there without having
  /// passed anything, except close above its foot: a route often starts
  /// uphill.
  private func climbEvents(jumped: Bool) -> [RouteEvent] {
    let climbs = heights.climbs
    if jumped {
      let here = climbs.firstIndex { $0.end - Self.arrival > progress } ?? climbs.count
      if here != nextClimb {
        nextClimb = here
        isClimbing = false
      }
    }
    var events: [RouteEvent] = []
    while nextClimb < climbs.count {
      let climb = climbs[nextClimb]
      if progress >= climb.end - Self.arrival {
        if isClimbing, !jumped { events.append(.climbed(nextClimb)) }
        isClimbing = false
        nextClimb += 1
        continue
      }
      if !isClimbing, progress >= climb.start {
        isClimbing = true
        if !jumped || progress - climb.start <= Self.foot { events.append(.climb(nextClimb)) }
      }
      break
    }
    return events
  }

  /// The waypoints, and the end, that this fix reaches
  private func arrivals(at coordinate: CLLocationCoordinate2D) -> [RouteEvent] {
    var events: [RouteEvent] = []
    let waypoints = route.waypoints
    while nextWaypoint < waypoints.count,
      isReached(waypoints[nextWaypoint].distance, from: coordinate)
    {
      events.append(.waypoint(nextWaypoint))
      nextWaypoint += 1
    }
    // The end after its waypoints, as the last of them is often the end
    if !isFinished, nextWaypoint == waypoints.count, isReached(total, from: coordinate) {
      isFinished = true
      events.append(.finished)
    }
    return events
  }

  private func isReached(_ metres: Double, from coordinate: CLLocationCoordinate2D) -> Bool {
    if metres <= progress + Self.arrival { return true }
    guard radius > Self.arrival, metres <= progress + 2 * radius else { return false }
    return Self.metres(from: coordinate, to: place(at: metres)) <= radius
  }

  private func place(at metres: Double) -> CLLocationCoordinate2D {
    let points = route.profile.latlng
    let i = index(before: metres)
    guard i + 1 < points.count, distance[i + 1] > distance[i] else {
      return CLLocationCoordinate2D(latitude: points[i][0], longitude: points[i][1])
    }
    let share = max(0, min(1, (metres - distance[i]) / (distance[i + 1] - distance[i])))
    return CLLocationCoordinate2D(
      latitude: points[i][0] + (points[i + 1][0] - points[i][0]) * share,
      longitude: points[i][1] + (points[i + 1][1] - points[i][1]) * share)
  }

  // MARK: - What is left

  func status() -> RouteStatus {
    let end = target("Ziel", at: total)
    let waypoint =
      nextWaypoint < route.waypoints.count
      ? target(route.waypoints[nextWaypoint].name, at: route.waypoints[nextWaypoint].distance)
      : end
    let off = isOff ? nearest.map {
      RouteStatus.OffRoute(
        distance: $0.offset,
        bearing: (atan2($0.east, $0.north) * 180 / .pi + 360).truncatingRemainder(dividingBy: 360))
    } : nil
    return RouteStatus(
      waypoint: waypoint, end: end, offRoute: off, progress: progress, climb: climb(nextClimb),
      overview: overview)
  }

  /// What is left of a climb, from where the athlete is or from its foot
  func climb(_ index: Int) -> RouteClimbStatus? {
    let climbs = heights.climbs
    guard climbs.indices.contains(index) else { return nil }
    let climb = climbs[index]
    let from = min(climb.end, max(progress, climb.start))
    let left = climb.end - from
    let top = route.waypoints
      .filter { abs($0.distance - climb.end) <= Self.named }
      .min { abs($0.distance - climb.end) < abs($1.distance - climb.end) }
    return RouteClimbStatus(
      index: index, count: climbs.count, top: top?.name,
      ahead: max(0, climb.start - progress), distance: left,
      ascent: max(0, value(route.track.ascent, at: climb.end) - value(route.track.ascent, at: from)),
      grade: left > 0
        ? max(0, heights.altitude(at: climb.end) - heights.altitude(at: from)) / left * 100 : 0,
      time: max(0, value(expected, at: climb.end) - value(expected, at: from)) * dayFactor,
      start: climb.start, end: climb.end, section: section(of: climb))
  }

  /// A long climb is easier to read stretch by stretch: from its foot or the
  /// waypoint behind to the waypoint ahead or its top. The waypoint at the
  /// top is not one on the climb: the whole climb leads to it.
  private func section(of climb: RouteClimb) -> RouteClimbStatus.Section? {
    let waypoints = route.waypoints
    let inner = waypoints.indices.filter {
      waypoints[$0].distance > climb.start + Self.arrival
        && waypoints[$0].distance < climb.end - Self.named
    }
    guard !inner.isEmpty else { return nil }
    let ahead = inner.first { $0 >= nextWaypoint }
    let behind = inner.last { $0 < nextWaypoint }
    return RouteClimbStatus.Section(
      start: behind.map { waypoints[$0].distance } ?? climb.start,
      end: ahead.map { waypoints[$0].distance } ?? climb.end,
      name: ahead.map { waypoints[$0].name }, isNext: ahead == nextWaypoint)
  }

  /// How much longer than expected today takes, from the way so far. At the
  /// start it is the expectation itself: a few minutes say little.
  var dayFactor: Double {
    max(0.3, min(4, (taken + trust) / max(1, foreseen + trust)))
  }

  private func target(_ name: String, at metres: Double) -> RouteTarget {
    let ascent = route.track.ascent
    let descent = route.track.descent
    return RouteTarget(
      name: name,
      distance: max(0, metres - progress),
      ascent: max(0, value(ascent, at: metres) - value(ascent, at: progress)),
      descent: max(0, value(descent, at: metres) - value(descent, at: progress)),
      time: max(0, value(expected, at: metres) - value(expected, at: progress)) * dayFactor)
  }

  /// Active seconds until the athlete is at a place of the route; nil for one
  /// that is behind
  func time(to metres: Double) -> TimeInterval? {
    guard metres > progress, !isFinished else { return nil }
    return max(0, value(expected, at: min(total, metres)) - value(expected, at: progress))
      * dayFactor
  }

  /// The places whose weather matters: the waypoints, the end and the highest
  /// point. Of more than `count`, those spread best over the way.
  func weatherStops(_ count: Int) -> [WeatherStop] {
    var places = route.waypoints.filter { $0.distance > Self.arrival && $0.distance < total - Self.named }
      .map { (name: $0.name, metres: $0.distance) }
    if let top = route.profile.altitude.indices.max(by: {
      route.profile.altitude[$0] < route.profile.altitude[$1]
    }) {
      let metres = distance[top]
      if metres > Self.named, metres < total - Self.named,
        !places.contains(where: { abs($0.metres - metres) <= 2 * Self.named })
      {
        places.append((name: "Höchster Punkt", metres: metres))
      }
    }
    places.sort { $0.metres < $1.metres }
    while places.count > count - 1 {
      // The one nearest to the one before it
      let gaps = places.indices.map { places[$0].metres - ($0 > 0 ? places[$0 - 1].metres : 0) }
      places.remove(at: gaps.indices.min { gaps[$0] < gaps[$1] } ?? 0)
    }
    let last = route.waypoints.last { $0.distance >= total - Self.named }
    places.append((name: last?.name ?? "Ziel", metres: total))
    return places.map { place in
      let coordinate = self.place(at: place.metres)
      return WeatherStop(
        name: place.name, distance: place.metres, altitude: heights.altitude(at: place.metres),
        latitude: coordinate.latitude, longitude: coordinate.longitude)
    }
  }

  /// The last sample at or before a distance
  func index(before metres: Double) -> Int {
    var low = 0
    var high = distance.count - 1
    while low < high {
      let middle = (low + high + 1) / 2
      if distance[middle] <= metres { low = middle } else { high = middle - 1 }
    }
    return low
  }

  private func value(_ values: [Double], at metres: Double) -> Double {
    let i = index(before: metres)
    guard i + 1 < values.count, distance[i + 1] > distance[i] else { return values[i] }
    let share = max(0, min(1, (metres - distance[i]) / (distance[i + 1] - distance[i])))
    return values[i] + (values[i + 1] - values[i]) * share
  }

  private static func metres(
    from a: CLLocationCoordinate2D, to b: CLLocationCoordinate2D
  ) -> Double {
    let x = (b.longitude - a.longitude) * 111_320 * cos(a.latitude * .pi / 180)
    let y = (b.latitude - a.latitude) * 111_320
    return (x * x + y * y).squareRoot()
  }
}
