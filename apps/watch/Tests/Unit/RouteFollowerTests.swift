import CoreLocation
import XCTest

@testable import OpenAthleteWatch

final class RouteFollowerTests: XCTestCase {
  /// A route through points given in metres east and north of the start, with
  /// a sample every 25 m, 10 % uphill at 10 s a sample. Its height profile is
  /// level unless given, so that only the tests of climbs meet one.
  private func route(
    _ corners: [(Double, Double)], waypoints: [RouteWaypoint] = [],
    altitude: (Double) -> Double = { _ in 500 }
  ) -> WatchRoute {
    var latlng: [[Double]] = []
    for (from, to) in zip(corners, corners.dropFirst()) {
      let length = hypot(to.0 - from.0, to.1 - from.1)
      let steps = Int((length / 25).rounded())
      for step in 0..<steps {
        let share = Double(step) / Double(steps)
        let at = place(from.0 + share * (to.0 - from.0), from.1 + share * (to.1 - from.1))
        latlng.append([at.latitude, at.longitude])
      }
    }
    let end = place(corners[corners.count - 1].0, corners[corners.count - 1].1)
    latlng.append([end.latitude, end.longitude])
    let samples = latlng.indices.map(Double.init)
    return WatchRoute(
      routeId: 1, name: "Test", waypoints: waypoints, updatedAt: "",
      profile: .init(
        distance: samples.map { $0 * 25 }, altitude: samples.map { altitude($0 * 25) },
        latlng: latlng),
      track: .init(
        ascent: samples.map { $0 * 2.5 }, descent: samples.map { _ in 0 },
        seconds: samples.map { $0 * 10 }))
  }

  private func place(_ east: Double, _ north: Double) -> CLLocationCoordinate2D {
    CLLocationCoordinate2D(
      latitude: 47.5 + north / 111_320,
      longitude: 11 + east / (111_320 * cos(47.5 * .pi / 180)))
  }

  /// Walks along points, a fix every `step` metres and `seconds`
  @discardableResult
  private func walk(
    _ follower: RouteFollower, _ corners: [(Double, Double)], from time: inout Double,
    step: Double = 5, seconds: Double = 2
  ) -> [RouteEvent] {
    var events: [RouteEvent] = []
    for (from, to) in zip(corners, corners.dropFirst()) {
      let steps = max(1, Int(hypot(to.0 - from.0, to.1 - from.1) / step))
      for i in 1...steps {
        time += seconds
        let share = Double(i) / Double(steps)
        events += follower.update(
          place(from.0 + share * (to.0 - from.0), from.1 + share * (to.1 - from.1)),
          accuracy: 5, activeTime: time)
      }
    }
    return events
  }

  func testWaypointsAndWhatIsLeft() {
    let follower = RouteFollower(
      route: route(
        [(0, 0), (1000, 0)],
        waypoints: [
          .init(name: "Hütte", distance: 400, lap: true),
          .init(name: "Gipfel", distance: 1000, lap: true),
        ]), kind: .run)
    var time = 0.0
    var events = walk(follower, [(0, 0), (200, 0)], from: &time)
    XCTAssertEqual(events, [])
    var status = follower.status()
    XCTAssertEqual(status.waypoint.name, "Hütte")
    XCTAssertEqual(status.waypoint.distance, 200, accuracy: 3)
    XCTAssertEqual(status.waypoint.ascent, 20, accuracy: 1)
    XCTAssertEqual(status.end.distance, 800, accuracy: 3)
    // As fast as expected: 10 s for 25 m
    XCTAssertEqual(status.end.time, 320, accuracy: 5)

    events = walk(follower, [(200, 0), (450, 0)], from: &time)
    XCTAssertEqual(events, [.waypoint(0)])
    status = follower.status()
    XCTAssertEqual(status.waypoint.name, "Gipfel")

    events = walk(follower, [(450, 0), (1000, 0)], from: &time)
    XCTAssertEqual(events, [.waypoint(1), .finished])
    XCTAssertEqual(follower.status().end.distance, 0, accuracy: 11)
  }

  func testASlowDayTakesLonger() {
    let slow = RouteFollower(route: route([(0, 0), (20_000, 0)]), kind: .run)
    var time = 0.0
    // Half the expected speed for 100 min
    walk(slow, [(0, 0), (7500, 0)], from: &time, step: 5, seconds: 4)
    XCTAssertEqual(slow.dayFactor, 1.83, accuracy: 0.05)
  }

  func testSwitchbacks() {
    // Legs 30 m apart: closer than a fix may lie from the line
    let legs: [(Double, Double)] = [
      (0, 0), (500, 0), (500, 30), (0, 30), (0, 60), (500, 60),
    ]
    let follower = RouteFollower(route: route(legs), kind: .run)
    var time = 0.0
    walk(follower, [(0, 0), (500, 0), (500, 30), (250, 30)], from: &time)
    // Beside the middle leg, 8 m to the side of the first
    XCTAssertEqual(follower.progress, 780, accuracy: 30)
    let events = walk(follower, [(250, 22), (0, 25), (0, 60), (500, 55)], from: &time)
    XCTAssertEqual(events, [.finished])
  }

  func testALoopStartsAtItsStart() {
    let loop: [(Double, Double)] = [(0, 0), (500, 0), (500, 500), (0, 500), (0, 0)]
    let follower = RouteFollower(route: route(loop), kind: .run)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(3, 0), (50, 0)], from: &time), [])
    XCTAssertEqual(follower.progress, 50, accuracy: 5)
    XCTAssertEqual(walk(follower, Array(loop.dropFirst()), from: &time).last, .finished)
  }

  func testAWayOutAndBack() {
    let way: [(Double, Double)] = [(0, 0), (1000, 0), (0, 0)]
    let follower = RouteFollower(
      route: route(way, waypoints: [.init(name: "Wende", distance: 1000, lap: true)]), kind: .run)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (600, 0)], from: &time), [])
    XCTAssertEqual(follower.progress, 600, accuracy: 10)
    XCTAssertEqual(walk(follower, [(600, 0), (1000, 0), (600, 0)], from: &time), [.waypoint(0)])
    XCTAssertEqual(follower.progress, 1400, accuracy: 30)
  }

  func testTurningBeforeTheRouteDoes() {
    let way: [(Double, Double)] = [(0, 0), (1000, 0), (0, 0)]
    for short in [5.0, 20, 60, 300] {
      let follower = RouteFollower(
        route: route(way, waypoints: [.init(name: "Wende", distance: 1000, lap: true)]), kind: .run)
      var time = 0.0
      let out = walk(follower, [(0, 0), (1000 - short, 0)], from: &time)
      // Within its 10 m the turn was reached, further off it is left out
      XCTAssertEqual(out, short <= 10 ? [.waypoint(0)] : [], "\(short) m short")
      let back = walk(follower, [(1000 - short, 0), (400, 0)], from: &time, step: 3, seconds: 1)
      XCTAssertEqual(back, [], "\(short) m short")
      XCTAssertEqual(follower.progress, 1600, accuracy: 10, "\(short) m short")
      XCTAssertEqual(follower.status().end.distance, 400, accuracy: 10, "\(short) m short")
      XCTAssertEqual(follower.status().waypoint.name, "Ziel")
      XCTAssertEqual(walk(follower, [(400, 0), (0, 0)], from: &time), [.finished])
    }
  }

  func testAFewStepsBackAreNotATurn() {
    let way: [(Double, Double)] = [(0, 0), (1000, 0), (0, 0)]
    let follower = RouteFollower(
      route: route(way, waypoints: [.init(name: "Wende", distance: 1000, lap: true)]), kind: .run)
    var time = 0.0
    // 30 m back for a glove on the way out
    walk(follower, [(0, 0), (600, 0), (570, 0)], from: &time)
    XCTAssertEqual(follower.progress, 570, accuracy: 10)
    XCTAssertEqual(walk(follower, [(570, 0), (1000, 0)], from: &time), [.waypoint(0)])
  }

  func testGoingBackOnAWayOutAndBackFindsItsLegAgain() {
    let way: [(Double, Double)] = [(0, 0), (1000, 0), (0, 0)]
    let follower = RouteFollower(
      route: route(way, waypoints: [.init(name: "Wende", distance: 1000, lap: true)]), kind: .run)
    var time = 0.0
    // 80 m back on the way out reads as a turn, until the way leads on
    walk(follower, [(0, 0), (600, 0), (520, 0)], from: &time)
    XCTAssertEqual(follower.progress, 1480, accuracy: 10)
    XCTAssertEqual(walk(follower, [(520, 0), (700, 0)], from: &time), [])
    XCTAssertEqual(follower.progress, 700, accuracy: 10)
    XCTAssertEqual(follower.status().waypoint.name, "Wende")
    XCTAssertEqual(walk(follower, [(700, 0), (1000, 0), (500, 0)], from: &time), [.waypoint(0)])
    // And 80 m back up on the way home, then down for good
    XCTAssertEqual(walk(follower, [(500, 0), (580, 0), (0, 0)], from: &time), [.finished])
    XCTAssertEqual(follower.progress, 2000, accuracy: 10)
  }

  func testGoingBackWhereTheRouteDoesNotIsGoingBack() {
    // One way, and switchbacks whose next leg lies 30 m beside
    let legs: [(Double, Double)] = [(0, 0), (500, 0), (500, 30), (0, 30)]
    let follower = RouteFollower(route: route(legs), kind: .run)
    var time = 0.0
    walk(follower, [(0, 0), (400, 0), (200, 0)], from: &time)
    XCTAssertEqual(follower.progress, 200, accuracy: 10)
    XCTAssertEqual(follower.status().end.distance, 830, accuracy: 10)
  }

  func testLeavingAndComingBack() throws {
    let follower = RouteFollower(
      route: route(
        [(0, 0), (2000, 0)],
        waypoints: [
          .init(name: "Ausgelassen", distance: 500, lap: true),
          .init(name: "Danach", distance: 1500, lap: true),
        ]), kind: .run)
    var time = 0.0
    walk(follower, [(0, 0), (300, 0)], from: &time)
    XCTAssertEqual(walk(follower, [(300, 0), (300, 150)], from: &time), [.left])
    let off = try XCTUnwrap(follower.status().offRoute)
    XCTAssertEqual(off.distance, 150, accuracy: 5)
    XCTAssertEqual(off.bearing, 180, accuracy: 5)
    // Around the first waypoint, which is then not reached
    let events = walk(follower, [(300, 150), (800, 150), (800, 0), (900, 0)], from: &time)
    XCTAssertEqual(events, [.back])
    XCTAssertNil(follower.status().offRoute)
    XCTAssertEqual(follower.status().waypoint.name, "Danach")
    XCTAssertEqual(follower.progress, 900, accuracy: 10)
  }

  func testAWiderRadiusReachesAWaypointEarlier() {
    let waypoints: [RouteWaypoint] = [.init(name: "Hütte", distance: 400, lap: true)]
    let line: [(Double, Double)] = [(0, 0), (1000, 0)]
    let narrow = RouteFollower(route: route(line, waypoints: waypoints), kind: .run)
    let wide = RouteFollower(route: route(line, waypoints: waypoints), kind: .run)
    wide.radius = 50
    var time = 0.0
    XCTAssertEqual(walk(narrow, [(0, 0), (345, 0)], from: &time), [])
    XCTAssertEqual(walk(narrow, [(345, 0), (355, 0)], from: &time), [])
    XCTAssertEqual(walk(narrow, [(355, 0), (395, 0)], from: &time), [.waypoint(0)])
    time = 0
    XCTAssertEqual(walk(wide, [(0, 0), (345, 0)], from: &time), [])
    XCTAssertEqual(walk(wide, [(345, 0), (355, 0)], from: &time), [.waypoint(0)])
    XCTAssertEqual(wide.status().waypoint.name, "Ziel")
    // Not a second time at its place
    XCTAssertEqual(walk(wide, [(355, 0), (500, 0)], from: &time), [])
  }

  func testAWaypointPassedBesideTheRouteCountsWithinItsRadius() {
    let waypoints: [RouteWaypoint] = [
      .init(name: "Hütte", distance: 500, lap: true),
      .init(name: "Danach", distance: 1500, lap: true),
    ]
    let line: [(Double, Double)] = [(0, 0), (2000, 0)]
    // Off the route 80 m before the hut, past it 45 m to the side
    let around: [(Double, Double)] = [(420, 0), (420, 45), (560, 45)]
    let wide = RouteFollower(route: route(line, waypoints: waypoints), kind: .run)
    wide.radius = 50
    var time = 0.0
    walk(wide, [(0, 0), (420, 0)], from: &time)
    XCTAssertEqual(walk(wide, around, from: &time), [.left, .waypoint(0)])
    XCTAssertEqual(wide.status().waypoint.name, "Danach")
    XCTAssertEqual(walk(wide, [(560, 45), (600, 0), (700, 0)], from: &time), [.back])

    // Without a radius the line alone decides, and the hut is left out
    let narrow = RouteFollower(route: route(line, waypoints: waypoints), kind: .run)
    time = 0
    walk(narrow, [(0, 0), (420, 0)], from: &time)
    XCTAssertEqual(walk(narrow, around, from: &time), [.left])
    XCTAssertEqual(walk(narrow, [(560, 45), (600, 0), (700, 0)], from: &time), [.back])
    XCTAssertEqual(narrow.status().waypoint.name, "Danach")
  }

  func testARadiusDoesNotReachAcrossSwitchbacks() {
    // The waypoint lies 30 m above the first leg, 970 m of route further on
    let legs: [(Double, Double)] = [(0, 0), (500, 0), (500, 30), (0, 30)]
    let follower = RouteFollower(
      route: route(legs, waypoints: [.init(name: "Oben", distance: 1000, lap: true)]), kind: .run)
    follower.radius = 50
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (500, 0), (500, 30), (100, 30)], from: &time), [])
    XCTAssertEqual(walk(follower, [(100, 30), (70, 30)], from: &time), [.waypoint(0)])
  }

  func testTheEndCountsWithinTheRadiusToo() {
    let follower = RouteFollower(
      route: route([(0, 0), (1000, 0)], waypoints: [.init(name: "Gipfel", distance: 1000, lap: true)]),
      kind: .run)
    follower.radius = 100
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (890, 0)], from: &time), [])
    // Together, so that the end does not close a second lap
    XCTAssertEqual(walk(follower, [(890, 0), (910, 0)], from: &time), [.waypoint(0), .finished])
    XCTAssertEqual(walk(follower, [(910, 0), (1000, 0)], from: &time), [])
  }

  func testTheWayToTheStartIsNotOffRoute() {
    let follower = RouteFollower(route: route([(0, 0), (1000, 0)]), kind: .run)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, -800), (0, -100)], from: &time), [])
    XCTAssertNil(follower.status().offRoute)
    XCTAssertEqual(walk(follower, [(0, -100), (0, 0), (100, 0)], from: &time), [])
    XCTAssertEqual(follower.progress, 100, accuracy: 10)
  }

  // MARK: - Climbs

  /// 1 km level, 2 km up at 10 %, 1 km level
  private static func hill(_ metres: Double) -> Double {
    500 + max(0, min(2000, metres - 1000)) * 0.1
  }

  func testTheFootAndTheTopOfAClimbAreTold() {
    let follower = RouteFollower(
      route: route(
        [(0, 0), (4000, 0)], waypoints: [.init(name: "Gipfel", distance: 3050, lap: true)],
        altitude: Self.hill), kind: .run)
    XCTAssertEqual(follower.heights.climbs.count, 1)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (900, 0)], from: &time), [])

    // Ahead: all of it, and how far its foot is
    var climb = follower.status().climb
    XCTAssertEqual(climb?.title, "Anstieg bis Gipfel")
    XCTAssertEqual(climb?.isClimbing, false)
    XCTAssertEqual(climb?.ahead ?? 0, 100, accuracy: 30)
    XCTAssertEqual(climb?.distance ?? 0, 2000, accuracy: 30)
    XCTAssertEqual(climb?.grade ?? 0, 10, accuracy: 0.5)

    XCTAssertEqual(walk(follower, [(900, 0), (2000, 0)], from: &time), [.climb(0)])
    climb = follower.status().climb
    XCTAssertEqual(climb?.isClimbing, true)
    XCTAssertEqual(climb?.distance ?? 0, 1000, accuracy: 30)
    XCTAssertEqual(climb?.grade ?? 0, 10, accuracy: 0.5)
    // The route's own sums, as the fields to a waypoint: 2.5 m a sample
    XCTAssertEqual(climb?.ascent ?? 0, 100, accuracy: 5)
    XCTAssertGreaterThan(climb?.time ?? 0, 0)

    XCTAssertEqual(
      walk(follower, [(2000, 0), (3100, 0)], from: &time), [.climbed(0), .waypoint(0)])
    XCTAssertNil(follower.status().climb)
    XCTAssertEqual(walk(follower, [(3100, 0), (4000, 0)], from: &time), [.finished])
  }

  func testSteepGroundIsToldAheadAndOnce() {
    let follower = RouteFollower(route: route([(0, 0), (4000, 0)]), kind: .run)
    follower.steepStretches = [
      SteepStretch(start: 1000, end: 1200, steepest: 38),
      SteepStretch(start: 3000, end: 3100, steepest: 41),
    ]
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (850, 0)], from: &time), [])
    XCTAssertEqual(walk(follower, [(850, 0), (950, 0)], from: &time), [.steep(0)])
    // Off the route and back beside the same ground: not again
    XCTAssertEqual(
      walk(follower, [(950, 0), (950, 300), (1100, 0), (2800, 0)], from: &time)
        .filter { $0 == .steep(0) || $0 == .steep(1) }, [])
    XCTAssertEqual(walk(follower, [(2800, 0), (3200, 0)], from: &time), [.steep(1)])
  }

  func testSteepGroundBesideTheStartIsTold() {
    let follower = RouteFollower(route: route([(0, 0), (4000, 0)]), kind: .run)
    follower.steepStretches = [SteepStretch(start: 0, end: 300, steepest: 36)]
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (50, 0)], from: &time), [.steep(0)])
  }

  func testAClimbIsReadStretchByStretchBetweenItsWaypoints() {
    // A hut on the climb, the summit at its top, and a lake long before it
    let waypoints: [RouteWaypoint] = [
      .init(name: "See", distance: 300, lap: true),
      .init(name: "Hütte", distance: 1800, lap: true),
      .init(name: "Gipfel", distance: 3000, lap: true),
    ]
    let follower = RouteFollower(
      route: route([(0, 0), (4000, 0)], waypoints: waypoints, altitude: Self.hill), kind: .run)
    var time = 0.0
    walk(follower, [(0, 0), (100, 0)], from: &time)
    // Before its foot the first stretch, which the next waypoint does not end
    var section = follower.status().climb?.section
    XCTAssertEqual(section?.start ?? 0, 1000, accuracy: 30)
    XCTAssertEqual(section?.end, 1800)
    XCTAssertEqual(section?.name, "Hütte")
    XCTAssertEqual(section?.isNext, false)

    walk(follower, [(100, 0), (1400, 0)], from: &time)
    XCTAssertEqual(follower.status().climb?.section?.isNext, true)
    XCTAssertEqual(follower.status().waypoint.name, "Hütte")

    // Past the hut the stretch to the top, whose waypoint names the climb
    walk(follower, [(1400, 0), (2000, 0)], from: &time)
    section = follower.status().climb?.section
    XCTAssertEqual(section?.start, 1800)
    XCTAssertEqual(section?.end ?? 0, 3000, accuracy: 30)
    XCTAssertNil(section?.name)
    XCTAssertEqual(section?.isNext, false)
    XCTAssertEqual(follower.status().climb?.title, "Anstieg bis Gipfel")

    // Without a waypoint below the top there is nothing to zoom to
    let plain = RouteFollower(
      route: route([(0, 0), (4000, 0)], waypoints: [waypoints[2]], altitude: Self.hill),
      kind: .run)
    time = 0
    walk(plain, [(0, 0), (1500, 0)], from: &time)
    XCTAssertNotNil(plain.status().climb)
    XCTAssertNil(plain.status().climb?.section)
  }

  func testARouteThatStartsUphillTellsItsClimb() {
    let follower = RouteFollower(
      route: route([(0, 0), (2000, 0)], altitude: { 500 + $0 * 0.1 }), kind: .run)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (100, 0)], from: &time), [.climb(0)])
    XCTAssertEqual(follower.status().climb?.title, "Anstieg 1/1")
  }

  func testJoiningInTheMiddleOfAClimbTellsNoFoot() {
    let follower = RouteFollower(
      route: route([(0, 0), (4000, 0)], altitude: Self.hill), kind: .run)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(2000, -300), (2000, 0), (2500, 0)], from: &time), [])
    XCTAssertEqual(follower.status().climb?.isClimbing, true)
    XCTAssertEqual(walk(follower, [(2500, 0), (3200, 0)], from: &time), [.climbed(0)])
  }

  func testAClimbIsFoundAgainAfterARestart() {
    let planned = route([(0, 0), (4000, 0)], altitude: Self.hill)
    let follower = RouteFollower(route: planned, kind: .run)
    var time = 0.0
    walk(follower, [(0, 0), (2000, 0)], from: &time)

    let restored = RouteFollower(route: planned, kind: .run)
    restored.restore(follower.state)
    XCTAssertEqual(restored.status().climb?.isClimbing, true)
    XCTAssertEqual(walk(restored, [(2000, 0), (3200, 0)], from: &time), [.climbed(0)])
  }

  func testTurningBeforeTheTopLeavesTheClimbBehind() {
    // Up 2 km and down the same way; the athlete turns 300 m below the top
    let follower = RouteFollower(
      route: route(
        [(0, 0), (2000, 0), (0, 0)], altitude: { 500 + (2000 - abs($0 - 2000)) * 0.1 }),
      kind: .run)
    XCTAssertEqual(follower.heights.climbs.count, 1)
    var time = 0.0
    XCTAssertEqual(walk(follower, [(0, 0), (1700, 0)], from: &time), [.climb(0)])
    XCTAssertEqual(walk(follower, [(1700, 0), (1000, 0)], from: &time), [])
    XCTAssertEqual(follower.progress, 3000, accuracy: 30)
    XCTAssertNil(follower.status().climb)
  }

  func testABrokenRouteIsRefused() {
    var broken = route([(0, 0), (100, 0)])
    XCTAssertTrue(broken.isValid)
    broken.track.ascent.removeLast()
    XCTAssertFalse(broken.isValid)
  }
}
