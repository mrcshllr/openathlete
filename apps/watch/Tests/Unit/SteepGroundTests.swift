import XCTest

@testable import OpenAthleteWatch

final class SteepGroundTests: XCTestCase {
  private func ground(_ steepest: [Double?]) -> SteepGround {
    SteepGround(distance: steepest.indices.map { Double($0) * 25 }, steepest: steepest)
  }

  func testFindsTheStretchesFrom35Degrees() {
    let found = ground([20, 34.9, 35, 38, 20] + Array(repeating: 10, count: 8) + [42])
    XCTAssertEqual(
      found.stretches,
      [
        SteepStretch(start: 37.5, end: 87.5, steepest: 38),
        SteepStretch(start: 312.5, end: 325, steepest: 42),
      ])
    XCTAssertEqual(found.unknown, 0)
  }

  func testStretchesCloseToEachOtherAreOne() {
    XCTAssertEqual(
      ground([36, 10, 10, 10, 40]).stretches, [SteepStretch(start: 0, end: 100, steepest: 40)])
  }

  func testTellsWhatItDoesNotKnow() {
    let found = ground([10, nil, nil, 10])
    XCTAssertEqual(found.unknown, 50)
    XCTAssertEqual(found.stretches, [])
    XCTAssertEqual(ground([]).unknown, 0)
  }
}
