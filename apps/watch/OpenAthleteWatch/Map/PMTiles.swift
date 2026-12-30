import Foundation

/// A map package in one file: PMTiles version 3, all of a region's tiles
/// behind a directory (https://docs.protomaps.com/pmtiles/). The file is
/// mapped, not read: only the tiles drawn take memory. Not safe across
/// threads: each package belongs to one queue.
final class PMTiles {
  /// Degrees
  struct Bounds: Equatable {
    var west: Double
    var south: Double
    var east: Double
    var north: Double
  }

  private struct Entry {
    var id: UInt64
    /// 0: the entry leads to another directory
    var run: UInt64
    var length: UInt64
    var offset: UInt64
  }

  enum Problem: Error { case notAPackage, unknownCompression }

  let minZoom: Int
  let maxZoom: Int
  let bounds: Bounds
  /// The credits its sources ask for, as written into the package
  let attribution: String?

  private let file: Data
  private let leaves: UInt64
  private let tiles: UInt64
  private let packsDirectories: Bool
  private let packsTiles: Bool
  private let root: [Entry]
  private var leafCache: [UInt64: [Entry]] = [:]

  init(_ url: URL) throws {
    file = try Data(contentsOf: url, options: .alwaysMapped)
    guard file.count > 127, file.prefix(7) == Data("PMTiles".utf8), file[7] == 3 else {
      throw Problem.notAPackage
    }
    let header = [UInt8](file.prefix(127))
    func number(_ at: Int, _ length: Int = 8) -> UInt64 {
      (0..<length).reversed().reduce(0) { $0 << 8 | UInt64(header[at + $1]) }
    }
    func degrees(_ at: Int) -> Double {
      Double(Int32(bitPattern: UInt32(number(at, 4)))) / 10_000_000
    }
    leaves = number(40)
    tiles = number(56)
    // 1 is none, 2 is gzip
    guard (1...2).contains(header[97]), (1...2).contains(header[98]) else {
      throw Problem.unknownCompression
    }
    packsDirectories = header[97] == 2
    packsTiles = header[98] == 2
    minZoom = Int(header[100])
    maxZoom = Int(header[101])
    bounds = Bounds(
      west: degrees(102), south: degrees(106), east: degrees(110), north: degrees(114))
    guard
      let directory = Self.part(file, number(8), number(16), packed: packsDirectories),
      let entries = Self.entries(directory)
    else { throw Problem.notAPackage }
    root = entries
    let metadata = Self.part(file, number(24), number(32), packed: packsDirectories)
      .flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
    attribution = metadata?["attribution"] as? String
  }

  /// A tile's content, unpacked; nil where the package has none
  func tile(_ key: TileKey) -> Data? {
    guard key.z >= minZoom, key.z <= maxZoom else { return nil }
    let id = Self.id(key)
    var entries = root
    // The format allows three directories on the way to a tile
    for _ in 0..<4 {
      guard let entry = Self.find(id, in: entries) else { return nil }
      if entry.run > 0 {
        guard id < entry.id + entry.run else { return nil }
        return Self.part(file, tiles + entry.offset, entry.length, packed: packsTiles)
      }
      if let known = leafCache[entry.offset] {
        entries = known
      } else {
        guard
          let data = Self.part(
            file, leaves + entry.offset, entry.length, packed: packsDirectories),
          let read = Self.entries(data)
        else { return nil }
        if leafCache.count > 16 { leafCache = [:] }
        leafCache[entry.offset] = read
        entries = read
      }
    }
    return nil
  }

  /// Whether a tile, of any zoom, lies in the region at least in part
  func covers(_ key: TileKey) -> Bool {
    let count = Double(1 << key.z)
    let west = Double(key.x) / count * 360 - 180
    let north = WebMercator.latitude(ofWorldY: Double(key.y) / count)
    let south = WebMercator.latitude(ofWorldY: Double(key.y + 1) / count)
    return west < bounds.east && west + 360 / count > bounds.west
      && south < bounds.north && north > bounds.south
  }

  /// The tile's place on the Hilbert curve through all zooms
  static func id(_ key: TileKey) -> UInt64 {
    var id = ((UInt64(1) << (2 * UInt64(key.z))) - 1) / 3
    var x = key.x
    var y = key.y
    var side = (1 << key.z) >> 1
    while side > 0 {
      let right = x & side > 0 ? 1 : 0
      let down = y & side > 0 ? 1 : 0
      id += UInt64(side) * UInt64(side) * UInt64((3 * right) ^ down)
      if down == 0 {
        if right == 1 {
          x = side - 1 - (x & (side - 1))
          y = side - 1 - (y & (side - 1))
        }
        (x, y) = (y, x)
      }
      side >>= 1
    }
    return id
  }

  /// The last entry at or before the tile
  private static func find(_ id: UInt64, in entries: [Entry]) -> Entry? {
    var low = 0
    var high = entries.count
    while low < high {
      let middle = (low + high) / 2
      if entries[middle].id <= id { low = middle + 1 } else { high = middle }
    }
    return low > 0 ? entries[low - 1] : nil
  }

  private static func part(
    _ file: Data, _ offset: UInt64, _ length: UInt64, packed: Bool
  ) -> Data? {
    let size = UInt64(file.count)
    guard offset <= size, length <= size - offset else { return nil }
    let data = file.subdata(in: Int(offset)..<Int(offset + length))
    return packed ? Gzip.unpack(data) : data
  }

  private static func entries(_ data: Data) -> [Entry]? {
    data.withUnsafeBytes { bytes -> [Entry]? in
      var reader = ProtobufReader(bytes)
      guard let count = reader.varint(), count <= UInt64(data.count) else { return nil }
      var entries = [Entry](
        repeating: Entry(id: 0, run: 0, length: 0, offset: 0), count: Int(count))
      var id: UInt64 = 0
      for index in entries.indices {
        guard let step = reader.varint() else { return nil }
        id &+= step
        entries[index].id = id
      }
      for index in entries.indices {
        guard let run = reader.varint() else { return nil }
        entries[index].run = run
      }
      for index in entries.indices {
        guard let length = reader.varint() else { return nil }
        entries[index].length = length
      }
      for index in entries.indices {
        guard let offset = reader.varint() else { return nil }
        // 0: right behind the one before
        if offset > 0 {
          entries[index].offset = offset - 1
        } else if index > 0 {
          entries[index].offset = entries[index - 1].offset &+ entries[index - 1].length
        }
      }
      return entries
    }
  }
}
