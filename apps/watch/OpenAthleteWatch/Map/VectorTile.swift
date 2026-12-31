import Foundation

/// Reads the few parts of protobuf the map needs
struct ProtobufReader {
  private let bytes: UnsafeRawBufferPointer
  private var at: Int
  private let end: Int

  init(_ bytes: UnsafeRawBufferPointer) {
    self.bytes = bytes
    at = 0
    end = bytes.count
  }

  private init(_ bytes: UnsafeRawBufferPointer, from start: Int, to end: Int) {
    self.bytes = bytes
    at = start
    self.end = end
  }

  var isAtEnd: Bool { at >= end }

  mutating func varint() -> UInt64? {
    var value: UInt64 = 0
    var shift: UInt64 = 0
    while at < end, shift < 64 {
      let byte = bytes[at]
      at += 1
      value |= UInt64(byte & 0x7f) << shift
      if byte < 0x80 { return value }
      shift += 7
    }
    return nil
  }

  /// The next field's number and wire type
  mutating func field() -> (number: Int, type: Int)? {
    guard !isAtEnd, let tag = varint(), tag <= UInt64(UInt32.max) else { return nil }
    return (Int(tag >> 3), Int(tag & 7))
  }

  /// A field with a length: a message, a text or packed numbers
  mutating func part() -> ProtobufReader? {
    guard let length = varint(), length <= UInt64(end - at) else { return nil }
    defer { at += Int(length) }
    return ProtobufReader(bytes, from: at, to: at + Int(length))
  }

  mutating func text() -> String? {
    guard let part = part() else { return nil }
    return String(decoding: bytes[part.at..<part.end], as: UTF8.self)
  }

  mutating func fixed(_ length: Int) -> UInt64? {
    guard end - at >= length else { return nil }
    defer { at += length }
    return (0..<length).reversed().reduce(0) { $0 << 8 | UInt64(bytes[at + $1]) }
  }

  mutating func skip(_ type: Int) -> Bool {
    switch type {
    case 0: return varint() != nil
    case 1: return fixed(8) != nil
    case 2: return part() != nil
    case 5: return fixed(4) != nil
    default: return false
    }
  }
}

/// A tile of map data (Mapbox Vector Tile 2), only with what the style draws
struct VectorTile {
  enum Layer: String, CaseIterable {
    case land, water, waterway, contour, building, way, trail, cycle, boundary, poi, place
  }

  enum Shape: Int { case point = 1, line, area }

  struct Feature {
    var shape: Shape
    var kind = ""
    var name = ""
    var ref = ""
    var color = ""
    /// Metres above the sea: of a contour line, a summit, a hut
    var elevation: Int?
    /// The hiking scale of the Swiss Alpine Club, 1 to 6
    var sac = 0
    /// 1 is the most important
    var rank = 9
    var isTunnel = false
    /// Of a piste: downhill, nordic, skitour, sled
    var use = ""
    /// Of a piste, as OpenStreetMap names it: easy, intermediate …
    var difficulty = ""
    /// Of a way: paved, unpaved, or empty where nobody said
    var surface = ""
    /// Of a way: yes where it is made for bikes, no where they are forbidden
    var bike = ""
    /// The single trail scale, 0 to 6
    var mtb: Int?
    /// 0 to 1 across the tile, a little beyond at its border
    var points: [SIMD2<Float>] = []
    /// Where each line or ring starts in `points`
    var starts: [Int] = []
    var low = SIMD2<Float>(repeating: .infinity)
    var high = SIMD2<Float>(repeating: -.infinity)

    var parts: [Range<Int>] {
      starts.indices.map {
        starts[$0]..<($0 + 1 < starts.count ? starts[$0 + 1] : points.count)
      }
    }
  }

  private(set) var layers: [Layer: [Feature]] = [:]

  subscript(_ layer: Layer) -> [Feature] { layers[layer] ?? [] }

  init(_ layers: [Layer: [Feature]] = [:]) { self.layers = layers }

  /// nil when the data is broken
  init?(_ data: Data) {
    let isRead = data.withUnsafeBytes { bytes -> Bool in
      var reader = ProtobufReader(bytes)
      while let field = reader.field() {
        if field.number == 3, field.type == 2 {
          guard let part = reader.part(), read(layer: part) else { return false }
        } else if !reader.skip(field.type) {
          return false
        }
      }
      return reader.isAtEnd
    }
    if !isRead { return nil }
  }

  fileprivate enum Value {
    case text(String)
    case number(Double)
  }

  private mutating func read(layer reader: ProtobufReader) -> Bool {
    var reader = reader
    var name = ""
    var features: [ProtobufReader] = []
    var keys: [String] = []
    var values: [Value] = []
    var extent: Float = 4096
    while let field = reader.field() {
      switch (field.number, field.type) {
      case (1, 2):
        guard let text = reader.text() else { return false }
        name = text
      case (2, 2):
        guard let part = reader.part() else { return false }
        features.append(part)
      case (3, 2):
        guard let text = reader.text() else { return false }
        keys.append(text)
      case (4, 2):
        guard let part = reader.part() else { return false }
        values.append(Self.value(part))
      case (5, 0):
        guard let number = reader.varint(), number > 0 else { return false }
        extent = Float(number)
      default:
        if !reader.skip(field.type) { return false }
      }
    }
    // Layers of a newer package are left out
    guard reader.isAtEnd, let layer = Layer(rawValue: name) else { return reader.isAtEnd }
    layers[layer, default: []] += features.compactMap {
      Self.feature($0, keys: keys, values: values, extent: extent)
    }
    return true
  }

  private static func value(_ reader: ProtobufReader) -> Value {
    var reader = reader
    var value = Value.text("")
    while let field = reader.field() {
      switch (field.number, field.type) {
      case (1, 2): value = .text(reader.text() ?? "")
      case (2, 5):
        value = .number(Double(Float(bitPattern: UInt32(reader.fixed(4) ?? 0))))
      case (3, 1): value = .number(Double(bitPattern: reader.fixed(8) ?? 0))
      case (4, 0), (5, 0), (7, 0):
        value = .number(Double(Int64(bitPattern: reader.varint() ?? 0)))
      case (6, 0):
        let raw = reader.varint() ?? 0
        value = .number(Double(Int64(bitPattern: raw >> 1) ^ -Int64(raw & 1)))
      default: if !reader.skip(field.type) { return value }
      }
    }
    return value
  }

  private static func feature(
    _ reader: ProtobufReader, keys: [String], values: [Value], extent: Float
  ) -> Feature? {
    var reader = reader
    var tags: ProtobufReader?
    var geometry: ProtobufReader?
    var shape: Shape?
    while let field = reader.field() {
      switch (field.number, field.type) {
      case (2, 2): tags = reader.part()
      case (3, 0): shape = reader.varint().flatMap { Shape(rawValue: Int(truncatingIfNeeded: $0)) }
      case (4, 2): geometry = reader.part()
      default: if !reader.skip(field.type) { return nil }
      }
    }
    guard let shape, let geometry else { return nil }
    var feature = Feature(shape: shape)
    guard feature.read(geometry: geometry, extent: extent) else { return nil }
    if var tags {
      while let key = tags.varint(), let value = tags.varint() {
        guard key < UInt64(keys.count), value < UInt64(values.count) else { return nil }
        feature.set(keys[Int(key)], values[Int(value)])
      }
    }
    return feature
  }
}

extension VectorTile.Feature {
  fileprivate mutating func set(_ key: String, _ value: VectorTile.Value) {
    switch (key, value) {
    case ("kind", .text(let text)): kind = text
    case ("name", .text(let text)): name = text
    case ("ref", .text(let text)): ref = text
    case ("color", .text(let text)): color = text
    case ("type", .text(let text)): use = text
    case ("difficulty", .text(let text)): difficulty = text
    case ("surface", .text(let text)): surface = text
    case ("bike", .text(let text)): bike = text
    case ("mtb", .number(let number)): mtb = Self.whole(number)
    case ("ele", .number(let number)): elevation = Self.whole(number)
    case ("ele", .text(let text)): elevation = Double(text).flatMap(Self.whole)
    case ("sac", .number(let number)): sac = Self.whole(number) ?? 0
    case ("rank", .number(let number)): rank = Self.whole(number) ?? 9
    case ("tunnel", .number(let number)): isTunnel = number != 0
    default: break
    }
  }

  private static func whole(_ number: Double) -> Int? {
    abs(number) < 1_000_000 ? Int(number.rounded()) : nil
  }

  /// Commands and steps from point to point, zigzag-coded
  fileprivate mutating func read(geometry: ProtobufReader, extent: Float) -> Bool {
    var reader = geometry
    var x: Int32 = 0
    var y: Int32 = 0
    while !reader.isAtEnd {
      guard let command = reader.varint() else { return false }
      let count = command >> 3
      switch command & 7 {
      case 1, 2:
        for _ in 0..<count {
          guard let stepX = reader.varint(), let stepY = reader.varint() else { return false }
          x &+= Self.step(stepX)
          y &+= Self.step(stepY)
          let point = SIMD2(Float(x), Float(y)) / extent
          if command & 7 == 1 { starts.append(points.count) }
          points.append(point)
          low = pointwiseMin(low, point)
          high = pointwiseMax(high, point)
        }
      // Closes a ring; the style fills areas, which closes them anyway
      case 7: break
      default: return false
      }
    }
    return !points.isEmpty && !starts.isEmpty
  }

  private static func step(_ raw: UInt64) -> Int32 {
    let value = UInt32(truncatingIfNeeded: raw)
    return Int32(bitPattern: value >> 1) ^ -Int32(bitPattern: value & 1)
  }
}
