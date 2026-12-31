import Foundation

/// What an area's map marks, chosen in the app (MAP_POI_CATEGORIES of the
/// server) and by what one looks for: a lift is no stop, a parking place no food
enum MapPlace: String, CaseIterable {
  case water = "WATER"
  case summit = "SUMMIT"
  case food = "FOOD"
  case stop = "STOP"
  case other = "OTHER"

  /// From the kind the data names
  init(kind: String) {
    switch kind {
    case "water", "spring": self = .water
    case "peak", "saddle": self = .summit
    case "hut", "food", "shop": self = .food
    case "station", "bus", "tram": self = .stop
    default: self = .other
    }
  }
}

/// A name or a sign on the vector map
struct MapLabel: Hashable {
  enum Look: Hashable {
    case place(size: Int)
    /// A lake or a glacier
    case water
    case poi(kind: String)
    case road
    case trail(color: String)
    /// A bike route's number
    case ride(kind: String)
    case contour
  }

  var look: Look
  var text: String
  /// Under the name, the height of a summit or a hut
  var detail = ""

  /// The sign without its name, where the name has no room
  var bare: MapLabel { MapLabel(look: look, text: "") }
  var hasSign: Bool { if case .poi = look { return true } else { return false } }
}

struct PlacedLabel: Hashable {
  var label: MapLabel
  /// The place it names, in the projection's units (WebMercator)
  var world: CGPoint
}

/// Chooses the labels of a part of the map. They are placed over the finished
/// pictures and not drawn into them: so they stay upright, keep their size and
/// never break off at a square's border.
struct LabelPlacer {
  struct Candidate {
    var label: MapLabel
    var world: CGPoint
    /// Less is more important
    var priority: Int
  }

  let zoom: Int
  /// Points across the world at this zoom
  let scale: CGFloat
  /// The direction that points up on the display, in degrees
  var heading: Double = 0
  /// The size a label takes, its sign included; the sign's middle, or that of
  /// a label without one, is on the place
  let size: (MapLabel) -> CGSize

  /// Height of the signs, and so of the part above the name
  static let sign: CGFloat = 16

  func place(_ candidates: [Candidate]) -> [PlacedLabel] {
    // Always the same order: a label must not jump with the next square
    let sorted = candidates.sorted {
      ($0.priority, $0.label.text, $0.world.x, $0.world.y)
        < ($1.priority, $1.label.text, $1.world.x, $1.world.y)
    }
    let projection = MapProjection(center: .zero, scale: scale, size: .zero, heading: heading)
    var taken: [CGRect] = []
    var names: [MapLabel: [CGPoint]] = [:]
    var result: [PlacedLabel] = []
    for candidate in sorted {
      let point = projection.place(candidate.world)
      // The same street or route again only at a distance
      let distance: CGFloat = candidate.label.hasSign ? 12 : 150
      if names[candidate.label, default: []].contains(where: {
        abs($0.x - point.x) < distance && abs($0.y - point.y) < distance
      }) {
        continue
      }
      let choices = candidate.label.hasSign && !candidate.label.text.isEmpty
        ? [candidate.label, candidate.label.bare] : [candidate.label]
      for label in choices {
        let box = Self.box(label, at: point, size: size(label))
        if taken.contains(where: { $0.intersects(box) }) { continue }
        taken.append(box.insetBy(dx: -3, dy: -2))
        names[candidate.label, default: []].append(point)
        result.append(PlacedLabel(label: label, world: candidate.world))
        break
      }
    }
    return result
  }

  static func box(_ label: MapLabel, at point: CGPoint, size: CGSize) -> CGRect {
    let above = label.hasSign ? sign / 2 : size.height / 2
    return CGRect(
      x: point.x - size.width / 2, y: point.y - above, width: size.width, height: size.height)
  }

  // MARK: What the data offers

  /// The labels a tile of the data offers at a zoom
  static func candidates(
    in tile: VectorTile, of key: TileKey, zoom: Int,
    places: Set<MapPlace> = Set(MapPlace.allCases), setup: MapSetup = MapSetup()
  ) -> [Candidate] {
    let count = CGFloat(1 << key.z)
    func world(_ point: SIMD2<Float>) -> CGPoint {
      CGPoint(
        x: (CGFloat(key.x) + CGFloat(point.x)) / count,
        y: (CGFloat(key.y) + CGFloat(point.y)) / count)
    }
    var result: [Candidate] = []
    func add(_ label: MapLabel, _ point: SIMD2<Float>, _ priority: Int) {
      // Beyond the border it belongs to the next tile, which has it too
      guard point.x >= 0, point.y >= 0, point.x < 1, point.y < 1 else { return }
      result.append(Candidate(label: label, world: world(point), priority: priority))
    }

    for place in tile[.place] where !place.name.isEmpty {
      guard let point = place.points.first,
        let (from, until, size) = placeZooms[place.kind], (from...until).contains(zoom)
      else { continue }
      let isWater = ["lake", "glacier"].contains(place.kind)
      add(
        MapLabel(look: isWater ? .water : .place(size: size), text: place.name), point,
        20 - size + place.rank)
    }
    for poi in tile[.poi] where setup.shows(.pois) {
      guard let point = poi.points.first, let (from, priority) = poiZooms[poi.kind],
        zoom >= from + max(0, min(2, poi.rank - 1)) || zoom >= 16,
        places.contains(MapPlace(kind: poi.kind))
      else { continue }
      // From afar the sign of a fountain is enough
      let named = zoom >= (MapPlace(kind: poi.kind) == .water ? 16 : 14) || priority < 12
      add(
        MapLabel(
          look: .poi(kind: poi.kind), text: named ? poi.name : "",
          detail: priority < 12 ? poi.elevation.map(String.init) ?? "" : ""),
        point, priority + poi.rank)
    }
    if zoom >= 14 {
      for ride in tile[.cycle] where !ride.ref.isEmpty && ride.ref.count <= 5 {
        guard setup.shows(ride.kind == "mtb" ? .mtbRoutes : .cycleRoutes) else { continue }
        middle(of: ride).map { add(MapLabel(look: .ride(kind: ride.kind), text: ride.ref), $0, 30) }
      }
      for trail in tile[.trail]
      where setup.shows(.hikingRoutes) && !trail.ref.isEmpty && trail.ref.count <= 5 {
        middle(of: trail).map {
          add(
            MapLabel(look: .trail(color: MapStyle.trailName(trail.color)), text: trail.ref), $0, 30)
        }
      }
      for line in tile[.contour] where setup.shows(.contours) {
        guard let height = line.elevation, height % 100 == 0 else { continue }
        middle(of: line).map { add(MapLabel(look: .contour, text: String(height)), $0, 50) }
      }
    }
    if zoom >= 16 {
      for way in tile[.way] where !way.name.isEmpty && !["piste", "rail"].contains(way.kind) {
        middle(of: way).map { add(MapLabel(look: .road, text: way.name), $0, 40) }
      }
    }
    return result
  }

  /// From and until which zoom, and the size of the letters
  private static let placeZooms: [String: (Int, Int, Int)] = [
    "city": (0, 16, 15), "town": (0, 16, 14), "village": (12, 17, 12), "hamlet": (14, 18, 11),
    "locality": (15, 18, 10), "lake": (13, 18, 11), "glacier": (13, 18, 11),
  ]

  /// From which zoom for the most important of its kind, and its priority
  private static let poiZooms: [String: (Int, Int)] = [
    "peak": (12, 5), "hut": (13, 6), "shelter": (15, 12), "saddle": (14, 11),
    // From where the data has them: water is looked for far ahead
    "water": (12, 12), "spring": (12, 14),
    "station": (14, 13), "lift": (15, 15), "viewpoint": (15, 16), "food": (15, 16),
    "camp": (15, 16), "hospital": (14, 13), "parking": (15, 18), "bus": (16, 19),
    "toilets": (16, 19), "shop": (15, 17), "tram": (16, 19),
  ]

  /// The point half the way along a line; none for a scrap of one
  private static func middle(of line: VectorTile.Feature) -> SIMD2<Float>? {
    guard let part = line.parts.max(by: { $0.count < $1.count }), part.count > 1 else { return nil }
    let points = line.points[part]
    var length: Float = 0
    for index in points.indices.dropFirst() { length += Self.length(points[index] - points[index - 1]) }
    guard length > 0.06 else { return nil }
    var left = length / 2
    for index in points.indices.dropFirst() {
      let step = points[index] - points[index - 1]
      let length = Self.length(step)
      if length >= left, length > 0 { return points[index - 1] + step * (left / length) }
      left -= length
    }
    return nil
  }

  private static func length(_ step: SIMD2<Float>) -> Float {
    (step.x * step.x + step.y * step.y).squareRoot()
  }
}
