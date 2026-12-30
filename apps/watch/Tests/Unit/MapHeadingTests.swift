import XCTest

@testable import OpenAthleteWatch

final class MapHeadingTests: XCTestCase {
  func testFollowsATurnAndIgnoresTheNoise() throws {
    var heading = MapHeading()
    XCTAssertNil(heading.degrees)
    heading.update(course: 358, speed: 1.4)
    XCTAssertEqual(try XCTUnwrap(heading.degrees), 358, accuracy: 0.01)

    // Around north, a few degrees either way
    for course in [2.0, 355, 3, 357, 1] { heading.update(course: course, speed: 1.4) }
    XCTAssertEqual(try XCTUnwrap(heading.degrees), 358, accuracy: 0.01)

    for _ in 0..<10 { heading.update(course: 90, speed: 1.4) }
    XCTAssertLessThan(MapHeading.difference(try XCTUnwrap(heading.degrees), 90), 7)
  }

  func testKeepsTheDirectionWhileStanding() throws {
    var heading = MapHeading()
    heading.update(course: 120, speed: 1.4)
    for _ in 0..<10 {
      heading.update(course: 300, speed: 0.1)
      // The GPS says so when it knows none
      heading.update(course: -1, speed: 1.4)
    }
    XCTAssertEqual(try XCTUnwrap(heading.degrees), 120, accuracy: 0.01)
  }

  func testTurnsTheMapSoThatTheDirectionPointsUp() {
    let size = CGSize(width: 200, height: 100)
    let center = CGPoint(x: 0.5, y: 0.5)
    let east = CGPoint(x: 0.501, y: 0.5)
    let place = { (heading: Double, world: CGPoint) in
      MapProjection(center: center, scale: 10_000, size: size, heading: heading).place(world)
    }
    XCTAssertEqual(place(0, east).x, 110, accuracy: 0.01)
    XCTAssertEqual(place(0, east).y, 50, accuracy: 0.01)
    // Heading east, the east is up and the north on the left
    XCTAssertEqual(place(90, east).x, 100, accuracy: 0.01)
    XCTAssertEqual(place(90, east).y, 40, accuracy: 0.01)
    XCTAssertEqual(place(90, CGPoint(x: 0.5, y: 0.499)).x, 90, accuracy: 0.01)

    // A finger's way to the right moves the map that way too
    for heading in [0.0, 37, 90, 200] {
      let way = MapProjection.unturned(CGSize(width: 12, height: -5), heading: heading)
      let point = place(heading, CGPoint(x: 0.5 + way.width / 10_000, y: 0.5 + way.height / 10_000))
      XCTAssertEqual(point.x, 112, accuracy: 0.01)
      XCTAssertEqual(point.y, 45, accuracy: 0.01)

      // The athlete below the middle, whichever way the map is turned
      let lower = MapProjection.center(showing: east, below: 30, scale: 10_000, heading: heading)
      let shown = MapProjection(center: lower, scale: 10_000, size: size, heading: heading)
        .place(east)
      XCTAssertEqual(shown.x, 100, accuracy: 0.01)
      XCTAssertEqual(shown.y, 80, accuracy: 0.01)
    }
  }
}
