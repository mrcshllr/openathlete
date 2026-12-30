import XCTest

@testable import OpenAthleteWatch

final class RouteHeightsTests: XCTestCase {
  /// A sample every 25 m
  private func heights(_ length: Double, _ altitude: (Double) -> Double) -> RouteHeights {
    let distance = stride(from: 0, through: length, by: 25).map { $0 }
    return RouteHeights(distance: distance, altitude: distance.map(altitude))
  }

  func testAClimbRunsFromItsFootToItsTop() {
    // 1 km level, 2 km up at 10 %, 1 km level
    let route = heights(4000) { 800 + max(0, min(2000, $0 - 1000)) * 0.1 }
    XCTAssertEqual(route.climbs.count, 1)
    let climb = route.climbs[0]
    // Without the level way to it and behind it
    XCTAssertEqual(climb.start, 1000, accuracy: 50)
    XCTAssertEqual(climb.end, 3000, accuracy: 50)
    XCTAssertEqual(climb.gain, 200, accuracy: 5)
    XCTAssertEqual(climb.grade, 10, accuracy: 0.5)
    XCTAssertEqual(route.lowest, 800)
    XCTAssertEqual(route.highest, 1000)
  }

  func testRollingGroundAndTheWayDownAreNoClimbs() {
    XCTAssertEqual(heights(5000) { 600 + 15 * sin($0 / 150) }.climbs, [])
    XCTAssertEqual(heights(5000) { 1500 - $0 * 0.1 }.climbs, [])
    XCTAssertEqual(heights(5000) { _ in 400 }.climbs, [])
    // 40 m up are too little, and 60 m over 3 km too gentle
    XCTAssertEqual(heights(2000) { 400 + min($0, 400) * 0.1 }.climbs, [])
    XCTAssertEqual(heights(3000) { 400 + $0 * 0.02 }.climbs, [])
    XCTAssertEqual(RouteHeights(distance: [], altitude: []).climbs, [])
  }

  func testADipDoesNotEndAClimbButAValleyDoes() {
    // Up 150 m, down by `dip` over 200 m, up 150 m again
    func twice(_ dip: Double) -> RouteHeights {
      heights(3200) { metres in
        if metres < 1500 { return 500 + metres * 0.1 }
        if metres < 1700 { return 650 - (metres - 1500) * dip / 200 }
        return 650 - dip + (metres - 1700) * 0.1
      }
    }
    XCTAssertEqual(twice(10).climbs.count, 1)
    XCTAssertEqual(twice(10).climbs[0].gain, 290, accuracy: 5)

    let split = twice(60).climbs
    XCTAssertEqual(split.count, 2)
    XCTAssertEqual(split[0].end, 1500, accuracy: 50)
    XCTAssertEqual(split[1].start, 1700, accuracy: 50)
    XCTAssertEqual(split[1].gain, 150, accuracy: 5)
  }

  func testHeightsBetweenTheSamples() {
    let route = heights(1000) { 500 + $0 * 0.2 }
    XCTAssertEqual(route.altitude(at: 512.5), 602.5, accuracy: 0.01)
    XCTAssertEqual(route.altitude(at: -10), 500)
    XCTAssertEqual(route.altitude(at: 5000), 700)
    XCTAssertEqual(route.grade(at: 500), 20, accuracy: 0.01)
    // At the ends over what there is of the route
    XCTAssertEqual(route.grade(at: 0), 20, accuracy: 0.01)

    // The last metres of a climb are as steep as the climb, whatever follows
    let peak = heights(2000) { 500 + (1000 - abs($0 - 1000)) * 0.2 }
    XCTAssertEqual(peak.grade(at: 990), 4, accuracy: 0.01)
    XCTAssertEqual(peak.grade(at: 990, within: 0...1000), 20, accuracy: 0.01)
    XCTAssertEqual(peak.grade(at: 1010, within: 1000...2000), -20, accuracy: 0.01)

    let line = route.line(from: 200, to: 600, points: 5)
    XCTAssertEqual(line.map(\.distance), [200, 300, 400, 500, 600])
    XCTAssertEqual(line.map(\.altitude), [540, 560, 580, 600, 620])
    XCTAssertTrue(route.line(from: 600, to: 600, points: 5).isEmpty)
  }

  func testTheColoursOfAClimb() {
    XCTAssertEqual([-5, 7.9, 8, 13.9, 14, 19.9, 20, 35].map(RouteHeights.steepness),
      [0, 0, 1, 1, 2, 2, 3, 3])
  }
}
