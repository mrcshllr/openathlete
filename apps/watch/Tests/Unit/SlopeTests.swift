import XCTest

@testable import OpenAthleteWatch

final class SlopeTests: XCTestCase {
  /// Heights by column and row, coded as the map's tiles
  private func grid(side: Int, _ height: (Double, Double) -> Double) throws -> HeightGrid {
    var pixels: [UInt8] = []
    for y in 0..<side {
      for x in 0..<side {
        let value = Int(((height(Double(x), Double(y)) + 32768) * 256).rounded())
        pixels += [UInt8(value >> 16 & 0xff), UInt8(value >> 8 & 0xff), UInt8(value & 0xff)]
      }
    }
    return try XCTUnwrap(
      HeightGrid(side: side, pixels: pixels, bytesPerRow: side * 3, bytesPerPixel: 3, order: [0, 1, 2]))
  }

  /// Rises to the north-east by that many degrees, 13 m between two values
  private func plane(_ degrees: Double, side: Int = 16) throws -> HeightGrid {
    let rise = tan(degrees * .pi / 180) * 13 / 2.0.squareRoot()
    return try grid(side: side) { x, y in 1500 + (x - y) * rise }
  }

  private func pixel(_ picture: [UInt8], _ index: Int) -> [UInt8] {
    Array(picture[index * 4..<index * 4 + 4])
  }

  func testMeasuresAPlaneUpToTheEdge() throws {
    for degrees in [0.0, 12, 34, 60] {
      let grid = try plane(degrees)
      for (x, y) in [(8.0, 8.0), (0.2, 0.2), (15.9, 7.5), (3.3, 15.9)] {
        XCTAssertEqual(Slope.here(grid, x: x, y: y, metres: 13), degrees, accuracy: 0.1)
      }
      let steepest = try XCTUnwrap(Slope.steepest(grid, x: 8, y: 8, metres: 13))
      XCTAssertEqual(steepest, degrees, accuracy: 0.1)
    }
  }

  func testColoursByClass() throws {
    XCTAssertEqual(Slope.classes.map(\.from), [30, 35, 40, 45, 50])
    func colour(_ degrees: Double) throws -> [UInt8] {
      let picture = Slope.picture(
        try plane(degrees), column: 4, row: 8, side: 4, metres: 13, pixels: 10)
      XCTAssertEqual(picture.count, 400)
      XCTAssertEqual(Set((0..<100).map { pixel(picture, $0) }).count, 1, "A plane has one colour")
      return pixel(picture, 0)
    }
    XCTAssertEqual(try colour(29.5), [0, 0, 0, 0])
    let alpha = UInt8((Slope.opacity * 255).rounded())
    for (index, entry) in Slope.classes.enumerated() {
      let expected = [entry.color.red, entry.color.green, entry.color.blue, 1].map {
        UInt8(($0 * Slope.opacity * 255).rounded())
      }
      XCTAssertEqual(expected[3], alpha)
      XCTAssertEqual(try colour(Double(entry.from) + 0.3), expected)
      let end = index + 1 < Slope.classes.count ? Double(Slope.classes[index + 1].from) : 80
      XCTAssertEqual(try colour(end - 0.3), expected)
    }
  }

  /// Flat in the west, 45° in the east: the squares of both halves together
  /// are the picture of the whole
  func testSquaresMeetWithoutASeam() throws {
    let grid = try grid(side: 16) { x, _ in 1000 + max(0, x - 7) * 13 }
    let whole = Slope.picture(grid, column: 0, row: 0, side: 16, metres: 13, pixels: 32)
    let west = Slope.picture(grid, column: 0, row: 0, side: 8, metres: 13, pixels: 16)
    let east = Slope.picture(grid, column: 8, row: 0, side: 8, metres: 13, pixels: 16)
    for column in 0..<16 {
      XCTAssertEqual(pixel(west, column), pixel(whole, column))
      XCTAssertEqual(pixel(east, column), pixel(whole, column + 16))
    }
    XCTAssertEqual(pixel(west, 0)[3], 0)
    XCTAssertGreaterThan(pixel(east, 15)[3], 0)
  }

  func testFindsTheSteepestAround() throws {
    // A wall 4 values (52 m) wide from column 40 on
    let grid = try grid(side: 64) { x, _ in 1000 + min(4, max(0, x - 40)) * 26 }
    XCTAssertEqual(Slope.here(grid, x: 36, y: 32, metres: 13), 0, accuracy: 0.1)
    XCTAssertEqual(try XCTUnwrap(Slope.steepest(grid, x: 30, y: 32, metres: 13)), 0, accuracy: 0.1)
    XCTAssertEqual(try XCTUnwrap(Slope.steepest(grid, x: 38.5, y: 32, metres: 13)), 63.4, accuracy: 0.5)
    // From the square beside
    XCTAssertNotNil(Slope.steepest(grid, x: -2, y: 32, metres: 13))
    XCTAssertNil(Slope.steepest(grid, x: -8, y: 32, metres: 13))
  }

  func testUsesTheHeightsOnlyWhereAFieldShowsThem() {
    var settings = SportSettings.defaults(for: .skiTouring)
    XCTAssertFalse(settings.showsTerrainSlope)
    settings.mapValues = [.distance, .slopeAround]
    XCTAssertTrue(settings.showsTerrainSlope)
    settings.showMap = false
    XCTAssertFalse(settings.showsTerrainSlope)
    settings.pages[0].fields[0] = .slopeHere
    XCTAssertTrue(settings.showsTerrainSlope)
  }
}
