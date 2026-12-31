import Foundation
import UIKit

/// One picture of an offline map as the server sends it
struct OfflineTile: Equatable {
  var key: TileKey
  /// The official maps lie on each other, see-through beyond their border:
  /// the higher layer is drawn on top
  var layer: Int
  var image: Data
}

/// A part of an offline map (GET /route/:id/map/tiles), big-endian: what to
/// ask for next (0 at the end), then the tiles, each with its zoom (1 byte),
/// column, row (4 each), layer (1), length (4) and PNG
struct OfflineMapChunk {
  var next: Int
  var tiles: [OfflineTile] = []

  init?(_ data: Data) {
    let bytes = [UInt8](data)
    var at = 0
    func number(_ length: Int) -> Int? {
      guard at + length <= bytes.count else { return nil }
      defer { at += length }
      return bytes[at..<at + length].reduce(0) { $0 << 8 | Int($1) }
    }
    guard let next = number(4) else { return nil }
    self.next = next
    while at < bytes.count {
      guard let z = number(1), let x = number(4), let y = number(4), let layer = number(1),
        let length = number(4), at + length <= bytes.count
      else { return nil }
      tiles.append(
        OfflineTile(
          key: TileKey(z: z, x: x, y: y), layer: layer, image: Data(bytes[at..<at + length])))
      at += length
    }
  }
}

/// What the watch holds of a route's offline map
struct StoredMap: Codable, Equatable {
  var routeId: Int
  var version: String
  /// The tile to ask for next; nil once all are here
  var next: Int?
  /// Of the whole map
  var tiles: Int
  var bytes: Int

  var isComplete: Bool { next == nil }
  /// 0...1
  var progress: Double {
    guard let next else { return 1 }
    return tiles > 0 ? min(1, Double(next) / Double(tiles)) : 0
  }

  var folder: String { "\(routeId)-\(version)" }
}

/// The offline maps on the watch's disk, a folder of tiles for each. Kept in
/// Application Support, not in the cache: the system empties that when space
/// runs short, and the map is needed where it cannot be loaded again.
final class OfflineMaps {
  static let shared = OfflineMaps(
    directory: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Maps", isDirectory: true))

  /// The layers of the server's map sources (MAP_SOURCES), the lowest first:
  /// where two maps meet at a border, those see-through beyond it lie on top
  static let layers = [4, 3, 2, 0, 1]
  /// The zoom every map reaches; only the fine ones have one more
  /// (ROUTE_MAP_ZOOMS)
  static let closest = 16

  private let directory: URL
  private let lock = NSLock()
  private var stored: [StoredMap] = []

  init(directory: URL) {
    self.directory = directory
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    // It can be loaded again at home: no part of the backup
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var url = directory
    try? url.setResourceValues(values)
    let folders =
      (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil))
      ?? []
    stored = folders.compactMap {
      guard let data = try? Data(contentsOf: $0.appendingPathComponent("map.json")) else {
        return nil
      }
      return try? JSONDecoder().decode(StoredMap.self, from: data)
    }
  }

  var maps: [StoredMap] { lock.withLock { stored } }

  private func file(_ map: StoredMap, _ key: TileKey, _ layer: Int) -> URL {
    directory.appendingPathComponent("\(map.folder)/\(key.z)-\(key.x)-\(key.y)-\(layer).png")
  }

  /// Saves a part of a map and how far it is
  func add(_ tiles: [OfflineTile], to map: StoredMap) throws {
    let folder = directory.appendingPathComponent(map.folder, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    for tile in tiles {
      try tile.image.write(to: file(map, tile.key, tile.layer))
    }
    // Last: a part cut short is asked for again
    try JSONEncoder().encode(map)
      .write(to: folder.appendingPathComponent("map.json"), options: .atomic)
    lock.withLock {
      stored.removeAll { $0.folder == map.folder }
      stored.append(map)
    }
    // The map from before a new one was built served until now
    if map.isComplete { remove(routeId: map.routeId, except: map.version) }
  }

  func remove(routeId: Int, except version: String? = nil) {
    let old = lock.withLock {
      let old = stored.filter { $0.routeId == routeId && $0.version != version }
      stored.removeAll { old.contains($0) }
      return old
    }
    for map in old {
      try? FileManager.default.removeItem(at: directory.appendingPathComponent(map.folder))
    }
  }

  /// The layers of a tile, the lowest first; empty where no map covers it
  func layers(of key: TileKey) -> [Data] {
    for map in maps {
      let found = Self.layers.compactMap { try? Data(contentsOf: file(map, key, $0)) }
      if !found.isEmpty { return found }
    }
    return []
  }

  /// The tile as one picture
  func image(for key: TileKey) -> UIImage? {
    let images = layers(of: key).compactMap(UIImage.init(data:))
    guard let first = images.first, images.count > 1 else { return images.first }
    UIGraphicsBeginImageContextWithOptions(first.size, false, first.scale)
    defer { UIGraphicsEndImageContext() }
    for image in images { image.draw(in: CGRect(origin: .zero, size: first.size)) }
    return UIGraphicsGetImageFromCurrentImageContext()
  }

  /// The closest coarser tile that covers this one
  func ancestor(of key: TileKey) -> (key: TileKey, image: UIImage)? {
    for step in 1...4 where key.z - step >= 0 {
      let parent = TileKey(z: key.z - step, x: key.x >> step, y: key.y >> step)
      if let image = image(for: parent) { return (parent, image) }
    }
    return nil
  }
}
