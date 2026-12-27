import UIKit
import XCTest

@testable import OpenAthleteWatch

final class OfflineMapsTests: XCTestCase {
  private var directory: URL!

  override func setUp() {
    directory = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
  }

  override func tearDown() { try? FileManager.default.removeItem(at: directory) }

  private func picture(_ color: UIColor, width: CGFloat = 8) -> Data {
    UIGraphicsBeginImageContextWithOptions(CGSize(width: 8, height: 8), false, 1)
    defer { UIGraphicsEndImageContext() }
    color.setFill()
    UIRectFill(CGRect(x: 0, y: 0, width: width, height: 8))
    return UIGraphicsGetImageFromCurrentImageContext()!.pngData()!
  }

  private func map(_ version: String, next: Int?) -> StoredMap {
    StoredMap(routeId: 7, version: version, next: next, tiles: 2, bytes: 100)
  }

  func testReadsAPartOfTheServer() throws {
    // As RouteMapService.chunk packs them
    var data = Data([0, 0, 0, 3])
    data += [12, 0, 0, 8, 127, 0, 0, 5, 153, 1, 0, 0, 0, 2, 0xAA, 0xBB]
    let chunk = try XCTUnwrap(OfflineMapChunk(data))
    XCTAssertEqual(chunk.next, 3)
    XCTAssertEqual(
      chunk.tiles,
      [.init(key: TileKey(z: 12, x: 2175, y: 1433), layer: 1, image: Data([0xAA, 0xBB]))])
    XCTAssertNil(OfflineMapChunk(data.dropLast()), "Took a part that was cut short")
    XCTAssertNil(OfflineMapChunk(Data([1, 2])))
  }

  func testKeepsPartsAcrossARestart() throws {
    let key = TileKey(z: 14, x: 100, y: 200)
    let maps = OfflineMaps(directory: directory)
    try maps.add([.init(key: key, layer: 0, image: picture(.red))], to: map("a", next: 1))
    XCTAssertNotNil(maps.image(for: key))

    let again = OfflineMaps(directory: directory)
    XCTAssertEqual(again.maps, [map("a", next: 1)])
    XCTAssertEqual(again.maps[0].progress, 0.5)
    XCTAssertEqual(again.ancestor(of: TileKey(z: 16, x: 401, y: 803))?.key, key)
    XCTAssertNil(again.ancestor(of: TileKey(z: 16, x: 404, y: 803)))

    // The one built anew takes its place once it is whole
    try again.add([.init(key: key, layer: 0, image: picture(.blue))], to: map("b", next: 1))
    XCTAssertEqual(again.maps.count, 2)
    try again.add([], to: map("b", next: nil))
    XCTAssertEqual(again.maps, [map("b", next: nil)])
    again.remove(routeId: 7)
    XCTAssertNil(again.image(for: key))
    XCTAssertEqual(OfflineMaps(directory: directory).maps, [])
  }

  func testLaysTheMapsOfBothSidesOfABorderOnEachOther() throws {
    let key = TileKey(z: 14, x: 100, y: 200)
    let maps = OfflineMaps(directory: directory)
    try maps.add(
      [
        .init(key: key, layer: 0, image: picture(.red)),
        .init(key: key, layer: 1, image: picture(.blue, width: 4)),
      ], to: map("a", next: nil))
    let image = try XCTUnwrap(maps.image(for: key)?.cgImage)
    var pixels = [UInt8](repeating: 0, count: 8 * 8 * 4)
    let context = try XCTUnwrap(
      CGContext(
        data: &pixels, width: 8, height: 8, bitsPerComponent: 8, bytesPerRow: 32,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    context.draw(image, in: CGRect(x: 0, y: 0, width: 8, height: 8))
    XCTAssertGreaterThan(pixels[4 * 1 + 2], 200, "The upper map is missing")
    XCTAssertLessThan(pixels[4 * 1], 60)
    XCTAssertGreaterThan(pixels[4 * 6], 200, "The lower map does not show through")
  }
}
