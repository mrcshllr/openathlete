import UIKit
import XCTest

@testable import OpenAthleteWatch

/// Against a small package around the Zugspitze (Fixtures, data ©
/// OpenStreetMap contributors, heights by Mapterhorn)
final class VectorMapTests: XCTestCase {
  private let summit = TileKey(z: 14, x: 8691, y: 5734)

  private func fixture(_ name: String) throws -> URL {
    try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: "pmtiles"))
  }

  private func vectorMap() throws -> VectorMap {
    try VectorMap(map: fixture("zugspitze-map"), heights: fixture("zugspitze-height"))
  }

  func testNumbersTilesAlongTheCurve() {
    // The examples of the PMTiles specification
    XCTAssertEqual(PMTiles.id(TileKey(z: 0, x: 0, y: 0)), 0)
    XCTAssertEqual(PMTiles.id(TileKey(z: 1, x: 0, y: 0)), 1)
    XCTAssertEqual(PMTiles.id(TileKey(z: 1, x: 0, y: 1)), 2)
    XCTAssertEqual(PMTiles.id(TileKey(z: 1, x: 1, y: 1)), 3)
    XCTAssertEqual(PMTiles.id(TileKey(z: 1, x: 1, y: 0)), 4)
    XCTAssertEqual(PMTiles.id(TileKey(z: 2, x: 0, y: 0)), 5)
    XCTAssertEqual(PMTiles.id(TileKey(z: 12, x: 3423, y: 1763)), 19_078_479)
  }

  func testReadsTheData() throws {
    let package = try PMTiles(fixture("zugspitze-map"))
    XCTAssertEqual(package.maxZoom, 14)
    XCTAssertTrue(package.covers(TileKey(z: 17, x: summit.x << 3 | 4, y: summit.y << 3 | 4)))
    XCTAssertFalse(package.covers(TileKey(z: 14, x: 8800, y: 5734)))
    XCTAssertNil(package.tile(TileKey(z: 14, x: 8800, y: 5734)))

    let tile = try XCTUnwrap(VectorTile(XCTUnwrap(package.tile(summit))))
    let peak = try XCTUnwrap(tile[.poi].first { $0.name == "Zugspitze" })
    XCTAssertEqual(peak.kind, "peak")
    XCTAssertEqual(peak.elevation, 2962)
    XCTAssertFalse(tile[.contour].isEmpty)
    XCTAssertTrue(tile[.contour].allSatisfy { ($0.elevation ?? 1) % 20 == 0 })
    XCTAssertTrue(tile[.way].contains { $0.kind == "path" })
  }

  func testRefusesBrokenData() throws {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: file) }
    try Data(repeating: 7, count: 500).write(to: file)
    XCTAssertThrowsError(try PMTiles(file))
    // A download cut short: the tiles beyond the end are missing, not a crash
    try Data(contentsOf: fixture("zugspitze-map")).prefix(20_000).write(to: file)
    if let cut = try? PMTiles(file) { XCTAssertNil(cut.tile(summit)) }

    let package = try PMTiles(fixture("zugspitze-map"))
    let data = try XCTUnwrap(package.tile(summit))
    XCTAssertNil(VectorTile(data.prefix(data.count / 2)))
    XCTAssertNil(Gzip.unpack(Data(repeating: 0x1f, count: 40)))
  }

  func testLeavesOutWhatDoesNotShow() throws {
    let package = try PMTiles(fixture("zugspitze-map"))
    let tile = try XCTUnwrap(VectorTile(XCTUnwrap(package.tile(summit))))
    func points(_ key: TileKey) -> Int {
      MapPainter(key: key, source: summit, side: 192).strokes(MapStyle.lines, tile)
        .reduce(0) { $0 + $1.points.count }
    }
    let close = TileKey(z: 17, x: summit.x << 3 | 3, y: summit.y << 3 | 4)
    XCTAssertLessThan(points(close), points(TileKey(z: 15, x: summit.x << 1, y: summit.y << 1)))
  }

  func testLabelsDoNotOverlapAndTheImportantStays() {
    let label = { MapLabel(look: .poi(kind: $0), text: $1) }
    let scale: CGFloat = 1000
    let placer = LabelPlacer(zoom: 15, scale: scale) {
      $0.text.isEmpty ? CGSize(width: 16, height: 16) : CGSize(width: 80, height: 30)
    }
    let placed = placer.place([
      .init(label: label("bus", "Haltestelle"), world: CGPoint(x: 0.5, y: 0.5), priority: 19),
      .init(label: label("peak", "Zugspitze"), world: CGPoint(x: 0.505, y: 0.5), priority: 5),
      // Room for the sign, not for the name
      .init(label: label("hut", "Hütte"), world: CGPoint(x: 0.56, y: 0.5), priority: 6),
      .init(label: label("hut", "Weit weg"), world: CGPoint(x: 0.8, y: 0.5), priority: 6),
    ])
    XCTAssertEqual(placed.map(\.label.text), ["Zugspitze", "", "Weit weg"])
  }

  func testShadesTheSideAwayFromTheLight() throws {
    // A ridge from the south-west to the north-east, 10 m a step
    let side = 8
    var pixels: [UInt8] = []
    for y in 0..<side {
      for x in 0..<side {
        let height = 32768 + 1000 - abs(x + y - side + 1) * 10
        pixels += [UInt8(height >> 8), UInt8(height & 0xff), 0]
      }
    }
    let grid = try XCTUnwrap(
      HeightGrid(side: side, pixels: pixels, bytesPerRow: side * 3, bytesPerPixel: 3, order: [0, 1, 2]))
    XCTAssertEqual(grid.heights[side - 1], 1000)
    let shade = Hillshade.shade(grid, column: 0, row: 0, side: side, metres: 10)
    XCTAssertEqual(shade[1 * side + 1], 0, "The side in the light is dark")
    XCTAssertGreaterThan(shade[6 * side + 6], 30, "The side away from it is not")
  }

  func testDrawsSquaresAndLabels() async throws {
    let map = try vectorMap()
    let key = TileKey(z: 16, x: summit.x << 2 | 1, y: summit.y << 2 | 2)
    let (image, time) = await withCheckedContinuation { done in
      map.draw(key) { done.resume(returning: ($0, $1)) }
    }
    let picture = try XCTUnwrap(image)
    XCTAssertEqual(picture.size, CGSize(width: 192, height: 192))
    let shot = XCTAttachment(image: picture)
    shot.name = "Vektorkachel, \(Int(time * 1000)) ms"
    shot.lifetime = .keepAlways
    add(shot)

    let around = (0..<4).flatMap { x in
      (0..<4).map { TileKey(z: 16, x: summit.x << 2 + x, y: summit.y << 2 + $0) }
    }
    let labels = await map.labels(for: around)
    XCTAssertTrue(labels.contains { $0.id.label.text == "Zugspitze" })
  }

  /// The heights are read from the picture's bytes, whose order is Apple's to
  /// choose
  func testReadsTheHeights() throws {
    let heights = try PMTiles(fixture("zugspitze-height"))
    let data = try XCTUnwrap(heights.tile(TileKey(z: 12, x: summit.x >> 2, y: summit.y >> 2)))
    let grid = try XCTUnwrap(HeightGrid(picture: data))
    XCTAssertEqual(try XCTUnwrap(grid.heights.max()), 2950, accuracy: 25)
    XCTAssertGreaterThan(try XCTUnwrap(grid.heights.min()), 700)
  }

  func testNamesTheSourcesWithoutTags() {
    XCTAssertEqual(
      VectorMap.plain("<a href=\"https://x\">&copy; OpenStreetMap</a>"), "© OpenStreetMap")
  }
}
