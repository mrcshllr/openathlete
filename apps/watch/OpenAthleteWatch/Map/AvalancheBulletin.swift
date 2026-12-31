import Foundation

/// An avalanche bulletin of a warning service, as the server hands it on
/// (avalanche-bulletin.dto.ts)
struct AvalancheBulletin: Codable, Equatable, Identifiable {
  struct Source: Codable, Equatable {
    var name: String
    var website: String
    var license: String?
  }

  struct Rating: Codable, Equatable {
    /// 1 to 5; 0 without a rating
    var level: Int
    var lower: String?
    var upper: String?
    var period: String
  }

  struct Problem: Codable, Equatable {
    var kind: String
    /// N, NE, E …
    var aspects: [String]
    var lower: String?
    var upper: String?
    var period: String
  }

  var id: String
  var regionIds: [String]
  var publishedAt: Date
  var validFrom: Date
  var validTo: Date
  var source: Source
  var dangerRatings: [Rating]
  var problems: [Problem]
  var highlights: String
  var activity: String
  var snowpack: String
  var tendency: String

  /// The highest of the day
  var level: Int { dangerRatings.map(\.level).max() ?? 0 }
}

/// A warning region with its border
struct AvalancheRegion: Codable, Equatable, Identifiable {
  var id: String
  var name: String
  /// Closed lines of longitude and latitude
  var rings: [[[Double]]]
}

/// What a bulletin is good for at a time
enum AvalancheState: Equatable {
  case valid(AvalancheBulletin)
  /// Over: the days since the one it was for, at most `AvalancheReport.oldest`
  case old(AvalancheBulletin, days: Int)
  /// None that may be drawn
  case none

  var bulletin: AvalancheBulletin? {
    switch self {
    case .valid(let bulletin), .old(let bulletin, _): return bulletin
    case .none: return nil
    }
  }
}

/// All bulletins on the watch
struct AvalancheReport: Codable, Equatable {
  var regions: [AvalancheRegion]
  var bulletins: [AvalancheBulletin]
  /// A service did not answer the server: a newer one may be missing
  var incomplete: Bool

  /// The day before yesterday: what is older never lies over the map
  static let oldest = 2

  static func read(_ data: Data) throws -> AvalancheReport {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .custom { decoder in
      let text = try decoder.singleValueContainer().decode(String.self)
      let format = ISO8601DateFormatter()
      format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      guard let date = format.date(from: text) else {
        throw DecodingError.dataCorrupted(
          .init(codingPath: decoder.codingPath, debugDescription: "No date: \(text)"))
      }
      return date
    }
    return try decoder.decode(AvalancheReport.self, from: data)
  }

  /// A region's bulletins, the newest first
  func bulletins(of regionId: String) -> [AvalancheBulletin] {
    bulletins.filter { $0.regionIds.contains(regionId) }
      .sorted { ($0.validTo, $0.publishedAt) > ($1.validTo, $1.publishedAt) }
  }

  /// The valid one always goes first. Only without one the last that was, if
  /// it is not too old.
  func state(of regionId: String, at date: Date, calendar: Calendar = .current) -> AvalancheState {
    let all = bulletins(of: regionId)
    if let valid = all.filter({ $0.validFrom <= date && date < $0.validTo })
      .max(by: { $0.publishedAt < $1.publishedAt })
    {
      return .valid(valid)
    }
    guard let last = all.first(where: { $0.validFrom < $0.validTo && $0.validTo <= date }),
      let days = calendar.dateComponents(
        [.day], from: calendar.startOfDay(for: last.validTo), to: calendar.startOfDay(for: date)
      ).day, days <= Self.oldest
    else { return .none }
    return .old(last, days: days)
  }
}

/// The slopes a bulletin warns of, ready to be laid over the map. It holds for
/// a moment: a new one is made as time passes.
struct AvalancheLayer: Equatable {
  struct Part: Equatable {
    let regionId: String
    let state: AvalancheState
    fileprivate let shape: RegionShape
    fileprivate let dangers: [Danger]

    fileprivate var isOld: Bool { if case .old = state { return true } else { return false } }
  }

  /// Regions without a bulletin that may be drawn are parts too: the map says
  /// so there
  let parts: [Part]

  init(_ report: AvalancheReport, at date: Date, calendar: Calendar = .current) {
    parts = report.regions.map { region in
      let state = report.state(of: region.id, at: date, calendar: calendar)
      return Part(
        regionId: region.id, state: state, shape: RegionShape(region.rings),
        dangers: state.bulletin?.problems.compactMap(Danger.init) ?? [])
    }
  }

  /// What is known at a place, in the projection's units; nil outside of all
  /// regions
  func part(at place: SIMD2<Double>) -> Part? { parts.first { $0.shape.contains(place) } }

  // MARK: - Drawing

  /// Cells along a square: the border of a region is not finer than that
  private static let cells = 48
  /// Named by the bulletin, today
  private static let red = MapStyle.Color(0xC1121F)
  /// The same of a bulletin that is over
  private static let grey = MapStyle.Color(0x33363B)
  /// Steep, but not named: not safe either
  static let steep = MapStyle.Color(0xF5C242)
  static let steepest = 0.4

  /// A picture as `Slope.picture`: from 30° pale, and hatched where a problem
  /// names the height and the aspect.
  /// - corner, extent: the square in the projection's units
  func picture(
    _ grid: HeightGrid, column: Int, row: Int, side: Int, metres: Float, pixels: Int,
    corner: SIMD2<Double>, extent: Double
  ) -> [UInt8] {
    var picture = [UInt8](repeating: 0, count: pixels * pixels * 4)
    let owners = owners(corner: corner, extent: extent)
    guard owners.contains(where: { $0 != nil }) else { return picture }
    let ground = Ground(
      grid, column: column, row: row, side: side, metres: metres, pixels: pixels)
    let limit = Float(tan(30 * Double.pi / 180))
    let pale = Self.bytes(Self.steep, Self.steepest)
    let line = [false: Self.bytes(Self.red, 0.85), true: Self.bytes(Self.grey, 0.85)]
    let gap = [false: Self.bytes(Self.red, 0.28), true: Self.bytes(Self.grey, 0.25)]
    for y in 0..<pixels {
      let ownerRow = y * Self.cells / pixels * Self.cells
      for x in 0..<pixels {
        guard let owner = owners[ownerRow + x * Self.cells / pixels] else { continue }
        let slope = ground.gradient(x, y)
        guard slope.x * slope.x + slope.y * slope.y >= limit * limit else { continue }
        let part = parts[owner]
        let height = ground.height(x, y)
        let sector = Self.sector(slope)
        let isNamed = part.dangers.contains { $0.holds(height: height, sector: sector) }
        // Lines from corner to corner, on through the next square
        let isLine = (x + y) % 12 < 5
        let color = !isNamed ? pale : (isLine ? line : gap)[part.isOld]!
        let pixel = (y * pixels + x) * 4
        picture[pixel] = color.0
        picture[pixel + 1] = color.1
        picture[pixel + 2] = color.2
        picture[pixel + 3] = color.3
      }
    }
    return picture
  }

  /// The part each cell of a square belongs to; nil where nothing may be drawn
  private func owners(corner: SIMD2<Double>, extent: Double) -> [Int?] {
    let near = parts.indices.filter {
      parts[$0].state != .none && parts[$0].shape.touches(corner: corner, extent: extent)
    }
    var owners = [Int?](repeating: nil, count: Self.cells * Self.cells)
    guard !near.isEmpty else { return owners }
    for y in 0..<Self.cells {
      for x in 0..<Self.cells {
        let place = SIMD2(
          corner.x + (Double(x) + 0.5) / Double(Self.cells) * extent,
          corner.y + (Double(y) + 0.5) / Double(Self.cells) * extent)
        owners[y * Self.cells + x] = near.first { parts[$0].shape.contains(place) }
      }
    }
    return owners
  }

  /// 0 is north, 1 north-east …: where the slope falls to
  static func sector(_ slope: Slope.Gradient) -> Int {
    // Down is against the rise; the grid's rows run to the south
    let degrees = atan2(-slope.x, slope.y) * 180 / .pi
    return (Int((degrees / 45).rounded()) + 8) % 8
  }

  private static func bytes(
    _ color: MapStyle.Color, _ alpha: Double
  ) -> (UInt8, UInt8, UInt8, UInt8) {
    func byte(_ value: Double) -> UInt8 { UInt8((value * alpha * 255).rounded()) }
    return (byte(color.red), byte(color.green), byte(color.blue), byte(1))
  }
}

/// How the vector map is drawn, beside its data
struct MapLook: Equatable {
  var season = MapSeason.summer
  var overlay = MapOverlay.none
  var hidden: Set<MapLayer> = []
  /// What may be drawn of the bulletins now, while they are the overlay
  var avalanche: AvalancheLayer?
}

/// Where a problem of a bulletin lies
struct Danger: Equatable {
  let lower: Float
  let upper: Float
  /// Bit 0 is north, 1 north-east …
  let sectors: Int

  static let aspects = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]

  /// Nil for the lack of a problem
  init?(_ problem: AvalancheBulletin.Problem) {
    let named = problem.aspects.compactMap(Self.aspects.firstIndex)
    if problem.kind == "no_distinct_avalanche_problem", named.isEmpty { return nil }
    // Not said, or not understood: everywhere
    sectors = named.isEmpty ? 0xff : named.reduce(0) { $0 | 1 << $1 }
    // The tree line lies between 1600 and 2200 m in the eastern Alps. The end
    // that warns of more is taken.
    lower = problem.lower.map { $0 == "treeline" ? 1600 : Float($0) ?? -.infinity } ?? -.infinity
    upper = problem.upper.map { $0 == "treeline" ? 2200 : Float($0) ?? .infinity } ?? .infinity
  }

  func holds(height: Float, sector: Int) -> Bool {
    height >= lower && height <= upper && sectors >> sector & 1 == 1
  }
}

/// A region's border in the projection's units
struct RegionShape: Equatable {
  private let rings: [[SIMD2<Double>]]
  private let low: SIMD2<Double>
  private let high: SIMD2<Double>

  init(_ rings: [[[Double]]]) {
    self.rings = rings.map { ring in
      ring.filter { $0.count == 2 }.map { point in
        let latitude = point[1] * .pi / 180
        return SIMD2(
          (point[0] + 180) / 360, (1 - log(tan(latitude) + 1 / cos(latitude)) / .pi) / 2)
      }
    }
    let points = self.rings.joined()
    low = SIMD2(points.map(\.x).min() ?? 0, points.map(\.y).min() ?? 0)
    high = SIMD2(points.map(\.x).max() ?? 0, points.map(\.y).max() ?? 0)
  }

  /// By their surrounding rectangles
  func touches(corner: SIMD2<Double>, extent: Double) -> Bool {
    low.x <= corner.x + extent && corner.x <= high.x && low.y <= corner.y + extent
      && corner.y <= high.y
  }

  func contains(_ place: SIMD2<Double>) -> Bool {
    guard place.x >= low.x, place.x <= high.x, place.y >= low.y, place.y <= high.y else {
      return false
    }
    var inside = false
    for ring in rings where ring.count > 2 {
      var before = ring[ring.count - 1]
      for point in ring {
        if (point.y > place.y) != (before.y > place.y),
          place.x < (before.x - point.x) * (place.y - point.y) / (before.y - point.y) + point.x
        {
          inside.toggle()
        }
        before = point
      }
    }
    return inside
  }
}
