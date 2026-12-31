import Foundation

/// How the vector map looks. The raw value is stored in the settings: never
/// rename a case.
enum MapSeason: String, CaseIterable, Codable, Identifiable {
  case summer, winter, bike

  var id: String { rawValue }

  var title: String {
    switch self {
    case .summer: return "Sommer"
    case .winter: return "Winter"
    case .bike: return "Bike"
    }
  }

  /// What can be left out of it, WATCH_MAP_LAYERS of the server
  var layers: [MapLayer] {
    switch self {
    case .summer: return [.contours, .hikingRoutes, .pois]
    case .winter: return [.contours, .skiTours, .pistes, .nordic, .pois]
    case .bike: return [.contours, .cycleRoutes, .mtbRoutes, .pois]
    }
  }
}

/// What the vector map shows unless it is hidden. The raw value is stored in
/// the settings: never rename a case.
enum MapLayer: String, CaseIterable, Codable, Identifiable {
  case contours, hikingRoutes, cycleRoutes, mtbRoutes, skiTours, pistes, nordic, pois

  var id: String { rawValue }

  var title: String {
    switch self {
    case .contours: return "Höhenlinien"
    case .hikingRoutes: return "Wanderrouten"
    case .cycleRoutes: return "Radrouten"
    case .mtbRoutes: return "MTB-Routen"
    case .skiTours: return "Skitouren"
    case .pistes: return "Pisten"
    case .nordic: return "Loipen"
    case .pois: return "Gipfel, Hütten, Wasser"
    }
  }
}

/// How the map is set up for a sport
struct MapSetup: Equatable {
  var season = MapSeason.summer
  var overlay = MapOverlay.none
  /// Layers of the other seasons stay as they are
  var hidden: Set<MapLayer> = []

  func shows(_ layer: MapLayer) -> Bool {
    season.layers.contains(layer) && !hidden.contains(layer)
  }

  func showing(_ layer: MapLayer, _ isShown: Bool) -> MapSetup {
    var new = self
    new.hidden = isShown ? hidden.subtracting([layer]) : hidden.union([layer])
    return new
  }
}

/// How the vector map looks: which part of the data is drawn at which zoom,
/// in which order, colour and width. Made for a small display in the sun:
/// pale ground, dark thin contour lines, paths in strong red.
enum MapStyle {
  struct Color: Hashable {
    var red: Double
    var green: Double
    var blue: Double
    var alpha: Double = 1

    init(_ hex: UInt32, _ alpha: Double = 1) {
      red = Double(hex >> 16 & 0xff) / 255
      green = Double(hex >> 8 & 0xff) / 255
      blue = Double(hex & 0xff) / 255
      self.alpha = alpha
    }
  }

  /// A step of the drawing, over all of a layer's features it takes
  struct Rule {
    enum Pen {
      case fill(Color)
      case line(Color, width: Double, dash: [Double] = [])
    }

    var layer: VectorTile.Layer
    /// The zoom of the display from which it is drawn
    var from: Int
    /// and until which
    var until = 99
    var pen: Pen
    /// The layer it goes with, if that can be hidden
    var part: MapLayer?
    /// Lines keep their width on paper, contours at every zoom
    var grows = true
    var takes: (VectorTile.Feature) -> Bool = { _ in true }
  }

  static func ground(_ season: MapSeason) -> Color {
    season == .winter ? Color(0xFBFCFE) : Color(0xF5F2E8)
  }

  static func areas(_ season: MapSeason) -> [Rule] {
    season == .winter ? winterAreas : areas
  }

  static func lines(_ season: MapSeason, hiding hidden: Set<MapLayer> = []) -> [Rule] {
    let rules: [Rule]
    switch season {
    case .summer: rules = lines
    case .winter: rules = winterLines
    case .bike: rules = bikeLines
    }
    return rules.filter { rule in !(rule.part.map(hidden.contains) ?? false) }
  }

  /// Wider when closer, against the widths below at zoom 16
  static func widthFactor(_ zoom: Int) -> Double {
    switch zoom {
    case ...12: return 0.6
    case 13: return 0.7
    case 14: return 0.8
    case 15: return 0.9
    case 16: return 1
    case 17: return 1.25
    default: return 1.6
    }
  }

  /// The ground, under the hill shading. Areas overlap: a glacier lies on the
  /// rock, not under it.
  private static let areas: [Rule] =
    [
      ("residential", 0xE5DDD3), ("farmland", 0xF2ECD2), ("grass", 0xE4EFC9),
      ("forest", 0xBEDBA5), ("scrub", 0xD5E5B5), ("wetland", 0xCFE6DB), ("rock", 0xD6D1C9),
      ("scree", 0xE4E0D8), ("glacier", 0xE2F2FB),
    ].map { kind, color in
      Rule(layer: .land, from: 0, pen: .fill(Color(color))) { $0.kind == kind }
    }

  /// What lies on the ground, over the hill shading
  private static let lines: [Rule] =
    contours(0xA9713A, full: 0x9A6230) + water + [
      Rule(layer: .building, from: 15, pen: .fill(Color(0xB5A595))),
      Rule(layer: .boundary, from: 0, pen: .line(Color(0x8E4FA8, 0.7), width: 1.6, dash: [7, 3, 1.5, 3])),
      // Marked hiking routes: a broad band under the path itself
    ] + trails + [
      way(["piste"], from: 13, 0x5BA8E5, 3, alpha: 0.45),
    ] + roads + [
      way(["track"], from: 13, 0xFFFFFF, 3, alpha: 0.7),
      way(["track"], from: 13, 0x7A4B1E, 1.6, dash: [7, 2.5]),
      // Pavements and steps in towns, not to be taken for a path uphill
      way(["footway"], from: 15, 0xB0605A, 1, dash: [3, 2]),
      way(["path"], from: 13, 0xFFFFFF, 3, alpha: 0.7),
      // Harder paths in shorter strokes, from T4 on in dots
      way(["path"], from: 13, 0xC8201A, 1.7, dash: [5, 2.2]) { $0.sac < 3 },
      way(["path"], from: 13, 0xC8201A, 1.7, dash: [3, 2.4]) { $0.sac == 3 },
      way(["path"], from: 13, 0x8C1010, 1.9, dash: [1.4, 2.6]) { $0.sac > 3 },
      way(["via_ferrata"], from: 13, 0x1D1D1D, 2.6, dash: [1.4, 3.4]),
      way(["via_ferrata"], from: 13, 0xC8201A, 1),
    ] + rails + [
      way(["lift"], from: 13, 0x333333, 1.2),
      way(["lift"], from: 13, 0x333333, 4, dash: [1.2, 12]),
    ]

  // MARK: Winter

  /// Snow: what grows is hardly there, the forest stays for the way through it
  private static let winterAreas: [Rule] =
    [
      ("residential", 0xE8E5E2), ("farmland", 0xF7F9FA), ("grass", 0xF5F9F7),
      ("forest", 0xCFDFD0), ("scrub", 0xE4EDE4), ("wetland", 0xEEF5F7), ("rock", 0xDFE1E5),
      ("scree", 0xEDEEF1), ("glacier", 0xD3EAF8),
    ].map { kind, color in
      Rule(layer: .land, from: 0, pen: .fill(Color(color))) { $0.kind == kind }
    }

  /// Summer paths are thin: under the snow there is no telling them. What is
  /// skied comes last, over everything.
  private static let winterLines: [Rule] =
    contours(0x7F95A8, full: 0x64798C) + water + [
      Rule(layer: .building, from: 15, pen: .fill(Color(0xA9A29B))),
      Rule(layer: .boundary, from: 0, pen: .line(Color(0x8E4FA8, 0.7), width: 1.6, dash: [7, 3, 1.5, 3])),
    ] + roads + [
      way(["track"], from: 13, 0x8A7A6C, 1.3, dash: [7, 2.5]),
      way(["footway"], from: 15, 0xA39B96, 1, dash: [3, 2]),
      way(["path"], from: 14, 0x8B6F68, 1.1, dash: [4, 2.6]),
      way(["via_ferrata"], from: 14, 0x3A3A3A, 1.4, dash: [1.4, 3.4]),
    ] + rails + [
      // Downhill in the colours of its signs
      piste("downhill", 0x55606C, 3.6, .pistes) { !pisteColors.keys.contains($0.difficulty) },
    ] + pisteColors.sorted { $0.key < $1.key }.map { difficulty, color in
      piste("downhill", color, 3.6, .pistes) { $0.difficulty == difficulty }
    } + [
      piste("nordic", 0x0B8F8A, 2.2, .nordic, dash: [6, 2]),
      piste("sled", 0xE07B12, 2.6, .pistes, dash: [2.5, 2.5]),
      way(["lift"], from: 12, 0x222222, 1.6),
      way(["lift"], from: 13, 0x222222, 5, dash: [1.4, 12]),
      // On a white edge, to be seen on forest and over the slopes' colours
      piste("skitour", 0xFFFFFF, 5, .skiTours, alpha: 0.85),
      piste("skitour", 0x6A1FB0, 2.6, .skiTours, dash: [8, 2.5]),
    ]

  /// Blue, red and black, as the signs beside the pistes in the Alps
  private static let pisteColors: [String: UInt32] = [
    "novice": 0x2E9E48, "easy": 0x1F6FD6, "intermediate": 0xD7263D, "advanced": 0x1A1A1A,
    "expert": 0x1A1A1A, "freeride": 0xE0A800,
  ]

  private static func piste(
    _ use: String, _ color: UInt32, _ width: Double, _ part: MapLayer, alpha: Double = 1,
    dash: [Double] = [], _ also: @escaping (VectorTile.Feature) -> Bool = { _ in true }
  ) -> Rule {
    var rule = way(["piste"], from: 12, color, width, alpha: alpha, dash: dash) {
      $0.use == use && also($0)
    }
    rule.part = part
    return rule
  }

  // MARK: Bike

  /// For looking ahead on wheels: pale roads and quiet paths, so that the
  /// routes stand out. What thin tyres do not like is dashed.
  private static let bikeLines: [Rule] =
    contours(0xA9713A, full: 0x9A6230) + water + [
      Rule(layer: .building, from: 15, pen: .fill(Color(0xB5A595))),
      Rule(layer: .boundary, from: 0, pen: .line(Color(0x8E4FA8, 0.7), width: 1.6, dash: [7, 3, 1.5, 3])),
      // Broad bands under the ways, the mountain bike's inside the others'
      ride("cycle", 0xC2188B, 8, .cycleRoutes, alpha: 0.5),
      ride("mtb", 0xE8590C, 5, .mtbRoutes, alpha: 0.65),
    ] + roads + [
      way(["minor", "service"], from: 13, 0x8F8980, 1.2, dash: [4, 3]) { $0.surface == "unpaved" },
      way(["track"], from: 13, 0xFFFFFF, 3.2, alpha: 0.8),
      way(["track"], from: 13, 0x6B4A2B, 1.8, dash: [7, 2.5]) { $0.surface != "paved" },
      way(["track"], from: 13, 0x6B4A2B, 1.8) { $0.surface == "paved" },
      way(["footway"], from: 15, 0x9B8F88, 0.9, dash: [3, 2]) { $0.bike != "yes" },
      // Where one pushes or is not allowed to ride at all, hardly there
      way(["path"], from: 14, 0x8C8078, 1, dash: [2, 3]) { $0.bike == "no" && $0.mtb == nil },
      way(["path"], from: 13, 0xFFFFFF, 2.6, alpha: 0.7) { $0.bike != "no" || $0.mtb != nil },
      way(["path"], from: 13, 0x9A3B12, 1.5, dash: [4, 2.4]) {
        ($0.bike != "no" || $0.mtb != nil) && $0.bike != "yes" && ($0.mtb ?? 0) < 3
      },
      // Harder single trails in dots
      way(["path"], from: 13, 0x7A1010, 1.8, dash: [1.4, 2.6]) { ($0.mtb ?? 0) >= 3 },
      // Cycleways
      way(["path", "footway"], from: 13, 0xFFFFFF, 3.4) { $0.bike == "yes" && ($0.mtb ?? 0) < 3 },
      way(["path", "footway"], from: 13, 0xC2188B, 1.9) {
        $0.bike == "yes" && ($0.mtb ?? 0) < 3 && $0.surface != "unpaved"
      },
      way(["path", "footway"], from: 13, 0xC2188B, 1.9, dash: [5, 2.4]) {
        $0.bike == "yes" && ($0.mtb ?? 0) < 3 && $0.surface == "unpaved"
      },
    ] + rails + [
      way(["lift"], from: 13, 0x333333, 1.2),
      way(["lift"], from: 13, 0x333333, 4, dash: [1.2, 12]),
    ]

  /// Marked routes; a package from before them has none
  private static func ride(
    _ kind: String, _ color: UInt32, _ width: Double, _ part: MapLayer, alpha: Double
  ) -> Rule {
    Rule(
      layer: .cycle, from: 12, pen: .line(Color(color, alpha), width: width), part: part
    ) { $0.kind == kind }
  }

  // MARK: In all

  private static func contours(_ color: UInt32, full: UInt32) -> [Rule] {
    [
      // Every 20 m; paler from afar, where a steep face would turn brown
      Rule(
        layer: .contour, from: 14, until: 14, pen: .line(Color(color, 0.4), width: 0.4),
        part: .contours, grows: false
      ) { !isFull($0) },
      Rule(
        layer: .contour, from: 15, pen: .line(Color(color, 0.55), width: 0.6), part: .contours,
        grows: false
      ) { !isFull($0) },
      Rule(
        layer: .contour, from: 12, pen: .line(Color(full, 0.75), width: 0.9), part: .contours,
        grows: false
      ) { isFull($0) },
    ]
  }

  private static let water: [Rule] = [
    Rule(layer: .waterway, from: 14, pen: .line(Color(0x4A9BD1), width: 1.1)) {
      $0.kind != "river"
    },
    Rule(layer: .waterway, from: 0, pen: .line(Color(0x4A9BD1), width: 2.4)) {
      $0.kind == "river"
    },
    Rule(layer: .water, from: 0, pen: .fill(Color(0x8CC6EA))),
    Rule(layer: .water, from: 14, pen: .line(Color(0x4A9BD1), width: 0.7)),
  ]

  /// With a dark edge, the great ones on top
  private static let roads: [Rule] = [
    way(["service"], from: 15, 0x9B958C, 2.4),
    way(["minor"], from: 13, 0x8F8980, 4),
    way(["major"], from: 0, 0xA88324, 5),
    way(["motorway"], from: 0, 0xA85A1E, 6.4),
    way(["service"], from: 15, 0xFFFFFF, 1.4),
    way(["minor"], from: 13, 0xFFFFFF, 2.8),
    way(["major"], from: 0, 0xFFDC73, 3.8),
    way(["motorway"], from: 0, 0xF7A25B, 5),
  ]

  private static let rails: [Rule] = [
    Rule(layer: .way, from: 14, pen: .line(Color(0x4A4A4A, 0.5), width: 1.2, dash: [3, 3])) {
      $0.kind == "rail" && $0.isTunnel
    },
    way(["rail"], from: 0, 0x4A4A4A, 2.2),
    way(["rail"], from: 14, 0xFFFFFF, 1, dash: [5, 5]),
  ]

  /// The stronger lines at each full 100 m
  private static func isFull(_ contour: VectorTile.Feature) -> Bool {
    contour.elevation.map { $0 % 100 == 0 } ?? false
  }

  private static func way(
    _ kinds: Set<String>, from: Int, _ color: UInt32, _ width: Double, alpha: Double = 1,
    dash: [Double] = [], _ also: @escaping (VectorTile.Feature) -> Bool = { _ in true }
  ) -> Rule {
    Rule(
      layer: .way, from: from,
      pen: .line(Color(color, alpha), width: width, dash: dash)
    ) { kinds.contains($0.kind) && !$0.isTunnel && also($0) }
  }

  /// The colours of the signs on the trees
  private static let trailColors: [(String, UInt32)] = [
    ("white", 0xFFFFFF), ("black", 0x3A3A3A), ("green", 0x2E9E48), ("blue", 0x2B6FD6),
    ("yellow", 0xF2C200), ("orange", 0xF08A1D), ("brown", 0x8A5A2B), ("purple", 0x8E4FA8), ("gray", 0x8A8A8A),
    ("red", 0xE0342B),
  ]

  private static let trails: [Rule] = trailColors.map { name, color in
    Rule(
      layer: .trail, from: 13, pen: .line(Color(color, 0.42), width: 6), part: .hikingRoutes
    ) {
      trailName($0.color) == name
    }
  }

  /// The colour's name; of a mixed one, the closest that has a name
  static func trailName(_ color: String) -> String {
    let name = color.lowercased()
    guard name.hasPrefix("#"), let hex = UInt32(name.dropFirst(), radix: 16), name.count == 7
    else { return trailColors.contains { $0.0 == name } ? name : "red" }
    let wanted = Color(hex)
    func distance(_ other: UInt32) -> Double {
      let other = Color(other)
      return pow(wanted.red - other.red, 2) + pow(wanted.green - other.green, 2)
        + pow(wanted.blue - other.blue, 2)
    }
    return trailColors.min { distance($0.1) < distance($1.1) }!.0
  }
}

/// A line or an area ready to draw: all of a rule's features in one stroke,
/// which costs far less than one for each
struct MapStroke {
  var pen: MapStyle.Rule.Pen
  /// In points from the top left corner of the picture
  var points: [CGPoint] = []
  /// Where each part starts
  var starts: [Int] = []
}

/// Turns map data into the strokes of one square of the map
struct MapPainter {
  let key: TileKey
  /// The data's tile, of the same zoom or, enlarged, of a coarser one
  let source: TileKey
  let side: CGFloat

  /// The data's tile for a square of the map
  static func source(of key: TileKey, maxZoom: Int) -> TileKey {
    let step = max(0, key.z - maxZoom)
    return TileKey(z: key.z - step, x: key.x >> step, y: key.y >> step)
  }

  func strokes(_ rules: [MapStyle.Rule], _ tile: VectorTile) -> [MapStroke] {
    let step = key.z - source.z
    let scale = Float(1 << step)
    let corner = SIMD2(Float(key.x - source.x << step), Float(key.y - source.y << step))
    let factor = MapStyle.widthFactor(key.z)
    return rules.compactMap { rule in
      guard key.z >= rule.from, key.z <= rule.until else { return nil }
      var stroke = MapStroke(pen: rule.pen)
      // The part of the data's tile that shows, with half a broad line
      var margin: Float = 0.001
      var isArea = true
      if case .line(let color, let width, let dash) = rule.pen {
        let grown = rule.grows ? factor : 1
        stroke.pen = .line(color, width: width * grown, dash: dash.map { $0 * grown })
        margin = Float(width * grown) / Float(side)
        isArea = false
      }
      let low = (corner - margin) / scale
      let high = (corner + 1 + margin) / scale
      for feature in tile[rule.layer] {
        // An area's line is its edge; a line has no area
        guard isArea ? feature.shape == .area : feature.shape != .point else { continue }
        guard feature.high.x >= low.x, feature.high.y >= low.y, feature.low.x <= high.x,
          feature.low.y <= high.y, rule.takes(feature)
        else { continue }
        for part in feature.parts {
          add(feature.points[part], to: &stroke, scale: scale, corner: corner)
        }
      }
      return stroke.points.isEmpty ? nil : stroke
    }
  }

  /// Leaves out points closer than half a screen point to the last
  private func add(
    _ points: ArraySlice<SIMD2<Float>>, to stroke: inout MapStroke, scale: Float,
    corner: SIMD2<Float>
  ) {
    guard points.count > 1 else { return }
    stroke.starts.append(stroke.points.count)
    let side = Float(side)
    var last = SIMD2<Float>(repeating: .infinity)
    for index in points.indices {
      let point = (points[index] * scale - corner) * side
      if index < points.endIndex - 1, index > points.startIndex,
        abs(point.x - last.x) + abs(point.y - last.y) < 0.5
      {
        continue
      }
      last = point
      stroke.points.append(CGPoint(x: CGFloat(point.x), y: CGFloat(point.y)))
    }
  }
}
