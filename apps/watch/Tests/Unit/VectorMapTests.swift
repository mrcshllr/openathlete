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
      MapPainter(key: key, source: summit, side: 192).strokes(MapStyle.lines(.summer), tile)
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

  func testKnowsHowSteepThePlaceIs() async throws {
    let map = try VectorMap(map: fixture("zugspitze-map"), heights: fixture("zugspitze-height"))
    let count = CGFloat(1 << summit.z)
    let place = CGPoint(x: (CGFloat(summit.x) + 0.5) / count, y: (CGFloat(summit.y) + 0.5) / count)
    let found = await map.slope(at: place)
    let slope = try XCTUnwrap(found)
    XCTAssertGreaterThan(slope.steepest, 20)
    XCTAssertLessThan(slope.steepest, 85)
    XCTAssertGreaterThanOrEqual(slope.steepest, slope.here)
    XCTAssertTrue(map.hasHeights(summit))
    let flat = try VectorMap(map: fixture("zugspitze-map"), heights: nil)
    let nothing = await flat.slope(at: place)
    XCTAssertNil(nothing)
    XCTAssertFalse(flat.hasHeights(summit))
  }

  func testDrawsSkiToursAndPistesInWinter() {
    func line(_ use: String, _ difficulty: String = "") -> VectorTile.Feature {
      var feature = VectorTile.Feature(shape: .line, kind: "piste")
      feature.use = use
      feature.difficulty = difficulty
      feature.points = [SIMD2(0.1, 0.1), SIMD2(0.9, 0.9)]
      feature.starts = [0]
      feature.low = feature.points[0]
      feature.high = feature.points[1]
      return feature
    }
    func colors(_ feature: VectorTile.Feature, _ season: MapSeason) -> [MapStyle.Color] {
      MapPainter(key: summit, source: summit, side: 192)
        .strokes(MapStyle.lines(season), VectorTile([.way: [feature]])).map { stroke in
          switch stroke.pen {
          case .fill(let color), .line(let color, _, _): return color
          }
        }
    }
    let kinds = [
      line("skitour"), line("nordic"), line("sled"), line("downhill", "easy"),
      line("downhill", "intermediate"), line("downhill", "advanced"), line("downhill"),
    ]
    // Each once, but the ski tour with its white edge, and told apart
    XCTAssertEqual(kinds.map { colors($0, .winter).count }, [2, 1, 1, 1, 1, 1, 1])
    XCTAssertEqual(Set(kinds.map { colors($0, .winter).last }).count, kinds.count)
    // In summer all are one pale band
    XCTAssertEqual(Set(kinds.map { colors($0, .summer) }).count, 1)
  }

  func testDrawsBikeRoutesAndHidesLayers() {
    func line(_ kind: String, _ change: (inout VectorTile.Feature) -> Void = { _ in })
      -> VectorTile.Feature
    {
      var feature = VectorTile.Feature(shape: .line, kind: kind)
      feature.points = [SIMD2(0.1, 0.1), SIMD2(0.9, 0.9)]
      feature.starts = [0]
      feature.low = feature.points[0]
      feature.high = feature.points[1]
      change(&feature)
      return feature
    }
    let tile = VectorTile([
      .cycle: [line("cycle") { $0.ref = "R1" }, line("mtb") { $0.ref = "5015" }],
      .contour: [line("") { $0.elevation = 1200 }],
      .trail: [line("") { $0.ref = "801" }],
    ])
    func count(_ setup: MapSetup) -> Int {
      MapPainter(key: summit, source: summit, side: 192)
        .strokes(MapStyle.lines(setup.season, hiding: setup.hidden), tile).count
    }
    XCTAssertEqual(count(MapSetup(season: .bike)), 3)
    XCTAssertEqual(count(MapSetup(season: .bike, hidden: [.mtbRoutes])), 2)
    XCTAssertEqual(count(MapSetup(season: .bike, hidden: [.mtbRoutes, .cycleRoutes, .contours])), 0)
    // The contour line and the hiking route
    XCTAssertEqual(count(MapSetup(season: .summer)), 2)
    XCTAssertEqual(count(MapSetup(season: .summer, hidden: [.hikingRoutes])), 1)
    XCTAssertEqual(count(MapSetup(season: .winter)), 1)

    func words(_ setup: MapSetup) -> Set<String> {
      Set(LabelPlacer.candidates(in: tile, of: summit, zoom: 15, setup: setup).map(\.label.text))
    }
    XCTAssertEqual(words(MapSetup(season: .bike)), ["R1", "5015", "1200"])
    XCTAssertEqual(words(MapSetup(season: .bike, hidden: [.contours, .mtbRoutes])), ["R1"])
    XCTAssertEqual(words(MapSetup(season: .summer)), ["801", "1200"])
  }

  func testTellsRoughTrailsFromCycleways() {
    func pens(_ change: (inout VectorTile.Feature) -> Void) -> [MapStyle.Color] {
      var feature = VectorTile.Feature(shape: .line, kind: "path")
      feature.points = [SIMD2(0.1, 0.1), SIMD2(0.9, 0.9)]
      feature.starts = [0]
      feature.low = feature.points[0]
      feature.high = feature.points[1]
      change(&feature)
      return MapPainter(key: summit, source: summit, side: 192)
        .strokes(MapStyle.lines(.bike), VectorTile([.way: [feature]])).compactMap {
          if case .line(let color, _, _) = $0.pen { return color } else { return nil }
        }
    }
    let looks = [
      pens { _ in }, pens { $0.mtb = 4 }, pens { $0.bike = "yes" }, pens { $0.bike = "no" },
    ]
    XCTAssertEqual(Set(looks.map(\.last)).count, looks.count)
    XCTAssertFalse(looks.contains([]))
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

    // The same with the slope over it
    let (coloured, slopeTime) = await withCheckedContinuation { done in
      map.draw(key, MapLook(season: .winter, overlay: .slope)) { done.resume(returning: ($0, $1)) }
    }
    let slopes = try XCTUnwrap(coloured)
    XCTAssertNotEqual(slopes.pngData(), picture.pngData())
    let slopeShot = XCTAttachment(image: slopes)
    slopeShot.name = "Winter mit Hangneigung, \(Int(slopeTime * 1000)) ms"
    slopeShot.lifetime = .keepAlways
    add(slopeShot)

    let around = (0..<4).flatMap { x in
      (0..<4).map { TileKey(z: 16, x: summit.x << 2 + x, y: summit.y << 2 + $0) }
    }
    let scale = TileMapView.scale(16)
    let labels = await map.labels(for: around, scale: scale)
    XCTAssertTrue(labels.contains { $0.id.label.text == "Zugspitze" })

    // Two areas over each other: what is marked on either
    func region(_ places: Set<MapPlace>) throws -> VectorMap.Region {
      try VectorMap.Region(map: fixture("zugspitze-map"), heights: nil, places: places)
    }
    let bare = await VectorMap([try region([.water])]).labels(for: around, scale: scale)
    XCTAssertFalse(bare.contains { $0.id.label.look == .poi(kind: "peak") })
    let both = await VectorMap([try region([.water]), try region([.summit])])
      .labels(for: around, scale: scale)
    XCTAssertTrue(both.contains { $0.id.label.look == .poi(kind: "peak") })
  }

  /// A package without compression that holds one byte for each tile
  private func package(_ keys: [TileKey], bounds: [Double]) throws -> URL {
    func varint(_ value: UInt64) -> [UInt8] {
      value < 128 ? [UInt8(value)] : [UInt8(value & 127) | 128] + varint(value >> 7)
    }
    func number(_ value: Int, _ length: Int) -> [UInt8] {
      (0..<length).map { UInt8(truncatingIfNeeded: value >> (8 * $0)) }
    }
    let ids = keys.map(PMTiles.id).sorted()
    var directory = varint(UInt64(ids.count))
    for (index, id) in ids.enumerated() { directory += varint(index == 0 ? id : id - ids[index - 1]) }
    for _ in ids { directory += [1] }
    for _ in ids { directory += [1] }
    for index in ids.indices { directory += [index == 0 ? 1 : 0] }
    var file = [UInt8]("PMTiles".utf8) + [3]
    file += number(127, 8) + number(directory.count, 8)
    file += [UInt8](repeating: 0, count: 16)
    file += number(127 + directory.count, 8) + number(0, 8)
    file += number(127 + directory.count, 8) + number(ids.count, 8)
    file += [UInt8](repeating: 0, count: 25) + [1, 1, 1, 12, 14]
    file += bounds.flatMap { number(Int($0 * 10_000_000), 4) }
    file += [UInt8](repeating: 0, count: 127 - file.count) + directory
    file += [UInt8](repeating: 9, count: ids.count)
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try Data(file).write(to: url)
    addTeardownBlock { try? FileManager.default.removeItem(at: url) }
    return url
  }

  func testAStripCoversItsTilesOnly() throws {
    // Along the bottom and the right side of a square of 5 by 5 tiles
    let strip = (0..<5).map { TileKey(z: 14, x: 8690 + $0, y: 5738) }
      + (0..<4).map { TileKey(z: 14, x: 8694, y: 5734 + $0) }
    let west = 8690.0 / 16384 * 360 - 180
    let east = 8695.0 / 16384 * 360 - 180
    let package = try PMTiles(
      package(
        strip + [TileKey(z: 12, x: 8690 >> 2, y: 5738 >> 2)],
        bounds: [
          west, WebMercator.latitude(ofWorldY: 5739.0 / 16384), east,
          WebMercator.latitude(ofWorldY: 5734.0 / 16384),
        ]))
    XCTAssertTrue(package.covers(TileKey(z: 17, x: 8692 << 3 | 5, y: 5738 << 3 | 2)))
    XCTAssertFalse(package.covers(TileKey(z: 14, x: 8691, y: 5735)))
    XCTAssertFalse(package.covers(TileKey(z: 17, x: 8691 << 3, y: 5735 << 3)))
    XCTAssertTrue(package.covers(TileKey(z: 12, x: 8690 >> 2, y: 5738 >> 2)))
    XCTAssertFalse(package.covers(TileKey(z: 11, x: 8690 >> 3, y: 5738 >> 3)))

    // Looked at from a place on the strip
    let middle = try XCTUnwrap(package.middle())
    XCTAssertTrue(
      package.covers(TileKey(z: 14, x: Int(middle.x * 16384), y: Int(middle.y * 16384))))
  }

  func testMarksOnlyTheChosenPlaces() throws {
    let tile = try XCTUnwrap(
      VectorTile(XCTUnwrap(PMTiles(fixture("zugspitze-map")).tile(summit))))
    func kinds(_ places: Set<MapPlace>) -> Set<String> {
      Set(
        LabelPlacer.candidates(in: tile, of: summit, zoom: 17, places: places).compactMap {
          if case .poi(let kind) = $0.label.look { return kind } else { return nil }
        })
    }
    let all = kinds(Set(MapPlace.allCases))
    XCTAssertTrue(all.isSuperset(of: ["peak", "food"]))
    XCTAssertTrue(kinds([.summit]).isSubset(of: ["peak", "saddle"]))
    XCTAssertTrue(kinds([.summit]).contains("peak"))
    XCTAssertEqual(kinds([.food]), all.intersection(["hut", "food", "shop"]))
    XCTAssertEqual(kinds([]), [])
    XCTAssertEqual(MapPlace(kind: "tram"), .stop)
    XCTAssertEqual(MapPlace(kind: "spring"), .water)
    XCTAssertEqual(MapPlace(kind: "lift"), .other)
  }

  /// Water is looked for from further away than a restaurant
  func testMarksWaterFromAfar() {
    func signs(_ zoom: Int) -> [MapLabel] {
      let places = [("water", 2), ("spring", 4), ("food", 4)].map { kind, rank in
        VectorTile.Feature(
          shape: .point, kind: kind, name: "Dorfbrunnen", rank: rank, points: [SIMD2(0.5, 0.5)])
      }
      return LabelPlacer.candidates(in: VectorTile([.poi: places]), of: summit, zoom: zoom).map(\.label)
    }
    XCTAssertEqual(signs(12), [])
    XCTAssertEqual(signs(13), [MapLabel(look: .poi(kind: "water"), text: "")])
    XCTAssertEqual(
      signs(14), ["water", "spring"].map { MapLabel(look: .poi(kind: $0), text: "") })
    XCTAssertEqual(
      signs(16),
      ["water", "spring", "food"].map { MapLabel(look: .poi(kind: $0), text: "Dorfbrunnen") })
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
}
