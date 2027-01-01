import XCTest

@testable import OpenAthleteWatch

final class MapZoomTests: XCTestCase {
  func testZoomsInQuartersOfALevelUpToTheEnds() {
    let levels = 13...17
    var zoom = MapZoom(level: 17)
    XCTAssertEqual(MapZoom.count(within: levels), 17)
    XCTAssertEqual(zoom.number(within: levels), 17)

    zoom.move(by: -1, within: levels)
    XCTAssertEqual(zoom.value, 16.75)
    XCTAssertEqual(zoom.number(within: levels), 16)
    zoom.move(by: 5, within: levels)
    XCTAssertEqual(zoom.value, 17)
    zoom.move(by: -100, within: levels)
    XCTAssertEqual(zoom.value, 13)
    XCTAssertEqual(zoom.number(within: levels), 1)
  }

  /// The pictures reach less close than the vector map
  func testComesBackIntoTheLevelsOfAnotherMap() {
    var zoom = MapZoom(level: 18)
    zoom.move(by: 0, within: 13...17)
    XCTAssertEqual(zoom.value, 17)
  }

  func testTakesTheTilesOfTheNearestLevel() {
    XCTAssertEqual([16, 16.25, 16.5, 16.75, 17].map(MapZoom.tiles), [16, 16, 16, 17, 17])
  }

  func testTheCrownCountsWholeAndPartialSteps() {
    var crown = CrownTurn()
    XCTAssertEqual(crown.steps(to: 1), 1)
    XCTAssertEqual(crown.steps(to: 1.25, of: 0.25), 1)
    XCTAssertEqual(crown.steps(to: 1.25, of: 0.25), 0)
    XCTAssertEqual(crown.steps(to: 0.25, of: 0.25), -4)
    // Off the map again, a page takes three clicks, and two back from there
    XCTAssertEqual(crown.steps(to: 0.75), 0)
    XCTAssertEqual(crown.steps(to: 1), 1)
    XCTAssertEqual(crown.steps(to: 0.75), 0)
    XCTAssertEqual(crown.steps(to: 0.5), -1)
    XCTAssertEqual(crown.steps(to: 2.25), 2)
  }
}
