import ImageIO
import SwiftUI
import UIKit

/// Draws the squares and labels of a vector map from the packages of its areas
/// on the watch's disk. All of it on one queue of its own: a square takes longer than
/// a picture's frame, and the map must follow the finger meanwhile.
final class VectorMap {
  /// How long the squares took to draw, for the trial on a real watch
  struct Timing: Equatable {
    var count = 0
    var total: TimeInterval = 0
    var longest: TimeInterval = 0

    var mean: TimeInterval { count > 0 ? total / Double(count) : 0 }

    mutating func add(_ time: TimeInterval) {
      count += 1
      total += time
      longest = max(longest, time)
    }
  }

  /// A label with its picture and where that lies against the place
  struct Label: Identifiable {
    let id: PlacedLabel
    let image: UIImage
    /// From the place to the picture's top left corner
    let offset: CGPoint
  }

  /// An area on the watch: its package, the heights for the shading (the map
  /// does without them), and what is marked on it
  struct Region {
    let package: PMTiles
    let heights: PMTiles?
    let places: Set<MapPlace>

    init(map: URL, heights: URL?, places: Set<MapPlace> = Set(MapPlace.allCases)) throws {
      package = try PMTiles(map)
      self.heights = heights.flatMap { try? PMTiles($0) }
      self.places = places
    }
  }

  /// Drawn from data, the map stays sharp beyond the pictures' closest
  /// zoom.
  static let levels = 12...18

  /// Short, as the sources allow beside the map; all of them are listed in
  /// the settings
  let attribution: String

  private let regions: [Region]
  private let queue = DispatchQueue(label: "map.draw", qos: .userInitiated)
  /// Four squares of zoom 15 and all closer ones share a tile of data
  private var tiles = Recent<TileKey, VectorTile>(limit: 12)
  private var grids = Recent<TileKey, HeightGrid>(limit: 3)
  private var labelImages = Recent<MapLabel, UIImage>(limit: 300)
  private var labelSizes = Recent<MapLabel, CGSize>(limit: 1500)

  /// Where areas overlap, the first one is drawn
  init(_ regions: [Region]) {
    self.regions = regions
    attribution =
      "© OpenStreetMap" + (regions.contains { $0.heights != nil } ? " · Höhen: Mapterhorn" : "")
  }

  convenience init(map: URL, heights: URL?) throws {
    self.init([try Region(map: map, heights: heights)])
  }

  func covers(_ key: TileKey) -> Bool { region(of: key) != nil }

  /// Whether the steepness of the ground is known there
  func hasHeights(_ key: TileKey) -> Bool { region(of: key)?.heights?.covers(key) ?? false }

  private func region(of key: TileKey) -> Region? { regions.first { $0.package.covers(key) } }

  /// The square's picture, on the main queue
  func draw(
    _ key: TileKey, _ look: MapLook = MapLook(), then done: @escaping (UIImage?, TimeInterval) -> Void
  ) {
    queue.async { [self] in
      let start = ProcessInfo.processInfo.systemUptime
      // Each square leaves megabytes of pictures behind
      let image = autoreleasepool { picture(of: key, look) }
      let time = ProcessInfo.processInfo.systemUptime - start
      DispatchQueue.main.async { done(image, time) }
    }
  }

  /// The labels of the squares, on a map with so many points across the world
  /// and that direction up
  func labels(
    for keys: [TileKey], scale: CGFloat, heading: Double = 0, setup: MapSetup = MapSetup()
  ) async -> [Label] {
    await withCheckedContinuation { continuation in
      queue.async { [self] in
        continuation.resume(
          returning: autoreleasepool {
            placedLabels(for: keys, scale: scale, heading: heading, setup: setup)
          })
      }
    }
  }

  /// How steep it is at a place, in the projection's units; nil without
  /// heights there
  func slope(at world: CGPoint) async -> TerrainSlope? {
    await withCheckedContinuation { continuation in
      queue.async { [self] in
        continuation.resume(returning: autoreleasepool { measuredSlope(at: world) })
      }
    }
  }

  /// The steepest ground within reach of each place, nil without heights
  /// there. In parts: the squares of the map come in between.
  func steepest(around places: [CGPoint], reach: Double) async -> [Double?] {
    var result: [Double?] = []
    for start in stride(from: 0, to: places.count, by: 50) {
      let part = places[start..<min(places.count, start + 50)]
      result += await withCheckedContinuation { continuation in
        queue.async { [self] in
          continuation.resume(
            returning: autoreleasepool {
              part.map { measuredSlope(at: $0, reach: reach)?.steepest }
            })
        }
      }
    }
    return result
  }

  // MARK: On the queue

  private func tile(_ key: TileKey) -> VectorTile {
    if let tile = tiles[key] { return tile }
    let tile = region(of: key)?.package.tile(key).flatMap { VectorTile($0) } ?? VectorTile()
    tiles[key] = tile
    return tile
  }

  private func picture(of key: TileKey, _ look: MapLook) -> UIImage? {
    let side = TileMapView.tileSize
    guard let region = region(of: key) else { return nil }
    let source = MapPainter.source(of: key, maxZoom: region.package.maxZoom)
    let painter = MapPainter(key: key, source: source, side: side)
    let tile = tile(source)

    UIGraphicsBeginImageContextWithOptions(CGSize(width: side, height: side), true, 2)
    defer { UIGraphicsEndImageContext() }
    guard let context = UIGraphicsGetCurrentContext() else { return nil }
    context.setFillColor(MapStyle.ground(look.season).cgColor)
    context.fill(CGRect(x: 0, y: 0, width: side, height: side))
    context.setLineJoin(.round)
    for stroke in painter.strokes(MapStyle.areas(look.season), tile) { stroke.draw(in: context) }
    shade(key, from: region.heights, side: side)
    switch look.overlay {
    case .none: break
    case .slope: colourSlope(key, from: region.heights, side: side)
    case .avalanche:
      if let avalanche = look.avalanche { hatch(avalanche, key, from: region.heights, side: side) }
    }
    for stroke in painter.strokes(MapStyle.lines(look.season, hiding: look.hidden), tile) {
      stroke.draw(in: context)
    }
    return UIGraphicsGetImageFromCurrentImageContext()
  }

  /// Darkens the slopes away from the light
  private func shade(_ key: TileKey, from heights: PMTiles?, side: CGFloat) {
    guard let part = part(of: key, from: heights) else { return }
    let count = part.count
    // One value more on each side: enlarged, the squares then meet without a
    // seam
    let shade = Hillshade.shade(
      part.grid, column: part.column - 1, row: part.row - 1, side: count + 2,
      metres: Float(part.metres))
    var pixels = [UInt8](repeating: 0, count: shade.count * 4)
    // From close, the heights are too coarse for the shade: pale, it no longer
    // looks like smudges
    let strength = key.z < 16 ? 4 : key.z == 16 ? 3 : 2
    for index in shade.indices { pixels[index * 4 + 3] = UInt8(Int(shade[index]) * strength / 4) }
    let value = side / CGFloat(count)
    Self.image(pixels, side: count + 2)?.draw(
      in: CGRect(x: -value, y: -value, width: side + 2 * value, height: side + 2 * value))
  }

  /// Colours the steep slopes by their class
  private func colourSlope(_ key: TileKey, from heights: PMTiles?, side: CGFloat) {
    guard let part = part(of: key, from: heights) else { return }
    // As many pixels as the square's picture has
    let pixels = Int(side) * 2
    let colours = Slope.picture(
      part.grid, column: part.column, row: part.row, side: part.count,
      metres: Float(part.metres), pixels: pixels)
    Self.image(colours, side: pixels)?.draw(in: CGRect(x: 0, y: 0, width: side, height: side))
  }

  /// Hatches the slopes the avalanche bulletins warn of
  private func hatch(
    _ layer: AvalancheLayer, _ key: TileKey, from heights: PMTiles?, side: CGFloat
  ) {
    guard let part = part(of: key, from: heights) else { return }
    let pixels = Int(side) * 2
    let count = Double(1 << key.z)
    let picture = layer.picture(
      part.grid, column: part.column, row: part.row, side: part.count,
      metres: Float(part.metres), pixels: pixels,
      corner: SIMD2(Double(key.x) / count, Double(key.y) / count), extent: 1 / count)
    Self.image(picture, side: pixels)?.draw(in: CGRect(x: 0, y: 0, width: side, height: side))
  }

  /// Red, green, blue and alpha of each pixel, the colours multiplied by it
  private static func image(_ pixels: [UInt8], side: Int) -> UIImage? {
    guard let provider = CGDataProvider(data: Data(pixels) as CFData),
      let image = CGImage(
        width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32,
        bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
        provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    else { return nil }
    return UIImage(cgImage: image)
  }

  /// The heights under a square
  private struct HeightPart {
    let grid: HeightGrid
    let column: Int
    let row: Int
    /// Values along the square
    let count: Int
    /// Between two of them
    let metres: Double
  }

  private func part(of key: TileKey, from heights: PMTiles?) -> HeightPart? {
    guard let heights else { return nil }
    let source = MapPainter.source(of: key, maxZoom: heights.maxZoom)
    guard let grid = grid(source, from: heights) else { return nil }
    let step = key.z - source.z
    let count = grid.side >> step
    guard count > 0 else { return nil }
    let latitude = WebMercator.latitude(ofWorldY: (Double(key.y) + 0.5) / Double(1 << key.z))
    return HeightPart(
      grid: grid, column: (key.x - source.x << step) * count,
      row: (key.y - source.y << step) * count, count: count,
      metres: WebMercator.metresPerPoint(
        latitude: latitude, zoom: Double(source.z), tileSize: CGFloat(grid.side)))
  }

  private func measuredSlope(
    at world: CGPoint, reach metresAround: Double = TerrainSlope.reach
  ) -> TerrainSlope? {
    let place = TileKey(z: 14, x: Int(world.x * 16384), y: Int(world.y * 16384))
    guard let heights = region(of: place)?.heights else { return nil }
    let source = MapPainter.source(of: place, maxZoom: heights.maxZoom)
    guard let middle = grid(source, from: heights) else { return nil }
    let count = Double(1 << source.z)
    let metres = WebMercator.metresPerPoint(
      latitude: WebMercator.latitude(ofWorldY: world.y), zoom: Double(source.z),
      tileSize: CGFloat(middle.side))
    let (x, y) = (world.x * count, world.y * count)
    // The circle can reach into the squares beside
    let reach = metresAround / metres / Double(middle.side)
    var steepest: Double?
    for column in Int(floor(x - reach))...Int(floor(x + reach)) {
      for row in Int(floor(y - reach))...Int(floor(y + reach)) {
        let key = TileKey(z: source.z, x: column, y: row)
        guard let grid = key == source ? middle : grid(key, from: heights),
          let found = Slope.steepest(
            grid, x: (x - Double(column)) * Double(grid.side),
            y: (y - Double(row)) * Double(grid.side), metres: metres, reach: metresAround)
        else { continue }
        steepest = max(steepest ?? 0, found)
      }
    }
    let here = Slope.here(
      middle, x: (x - Double(source.x)) * Double(middle.side),
      y: (y - Double(source.y)) * Double(middle.side), metres: metres)
    // Between two values it can be a little steeper than at either
    return TerrainSlope(here: here, steepest: max(steepest ?? 0, here))
  }

  private func grid(_ key: TileKey, from heights: PMTiles) -> HeightGrid? {
    if let grid = grids[key] { return grid }
    guard let data = heights.tile(key), let grid = HeightGrid(picture: data) else { return nil }
    grids[key] = grid
    return grid
  }

  private func placedLabels(
    for keys: [TileKey], scale: CGFloat, heading: Double, setup: MapSetup
  ) -> [Label] {
    guard let zoom = keys.first?.z else { return [] }
    // One square more all around: a label just outside takes its room, and
    // those inside stay when the map moves on
    let columns = (keys.map(\.x).min()! - 1)...(keys.map(\.x).max()! + 1)
    let rows = (keys.map(\.y).min()! - 1)...(keys.map(\.y).max()! + 1)
    var sources: Set<TileKey> = []
    for x in columns {
      for y in rows where x >= 0 && y >= 0 && x < 1 << zoom && y < 1 << zoom {
        let key = TileKey(z: zoom, x: x, y: y)
        guard let region = region(of: key) else { continue }
        sources.insert(MapPainter.source(of: key, maxZoom: region.package.maxZoom))
      }
    }
    let count = CGFloat(1 << zoom)
    let area = CGRect(
      x: CGFloat(columns.lowerBound) / count, y: CGFloat(rows.lowerBound) / count,
      width: CGFloat(columns.count) / count, height: CGFloat(rows.count) / count)
    let candidates = sources.flatMap { source in
      // Where areas overlap, what is marked on either of them
      let places = regions.filter { $0.package.covers(source) }
        .reduce(into: Set<MapPlace>()) { $0.formUnion($1.places) }
      return LabelPlacer.candidates(
        in: tile(source), of: source, zoom: zoom, places: places, setup: setup)
    }.filter { area.contains($0.world) }
    let placer = LabelPlacer(zoom: zoom, scale: scale, heading: heading) { [self] label in
      if let size = labelSizes[label] { return size }
      let size = label.size
      labelSizes[label] = size
      return size
    }
    return placer.place(candidates).compactMap { placed in
      let known = labelImages[placed.label]
      guard let image = known ?? placed.label.picture() else { return nil }
      if known == nil { labelImages[placed.label] = image }
      let box = LabelPlacer.box(placed.label, at: .zero, size: image.size)
      return Label(id: placed, image: image, offset: box.origin)
    }
  }
}

/// Keeps what was used last
private struct Recent<Key: Hashable, Value> {
  let limit: Int
  private var values: [Key: (value: Value, used: Int)] = [:]
  private var clock = 0

  init(limit: Int) { self.limit = limit }

  subscript(_ key: Key) -> Value? {
    mutating get {
      guard let value = values[key]?.value else { return nil }
      clock += 1
      values[key]?.used = clock
      return value
    }
    set {
      clock += 1
      values[key] = newValue.map { ($0, clock) }
      guard values.count > limit else { return }
      // A quarter at once: looking for the oldest each time would cost more
      // than it keeps
      let oldest = values.sorted { $0.value.used < $1.value.used }.prefix(max(1, limit / 4))
      for (key, _) in oldest { values[key] = nil }
    }
  }
}

extension MapStyle.Color {
  var cgColor: CGColor { CGColor(red: red, green: green, blue: blue, alpha: alpha) }
  var uiColor: UIColor { UIColor(cgColor: cgColor) }
  var color: SwiftUI.Color { SwiftUI.Color(cgColor: cgColor) }
}

extension MapStroke {
  fileprivate func draw(in context: CGContext) {
    context.beginPath()
    for index in starts.indices {
      let end = index + 1 < starts.count ? starts[index + 1] : points.count
      context.addLines(between: Array(points[starts[index]..<end]))
      if case .fill = pen { context.closePath() }
    }
    switch pen {
    case .fill(let color):
      context.setFillColor(color.cgColor)
      // Rings against each other's direction are holes
      context.fillPath(using: .winding)
    case .line(let color, let width, let dash):
      context.setStrokeColor(color.cgColor)
      context.setLineWidth(width)
      context.setLineCap(dash.isEmpty ? .round : .butt)
      context.setLineDash(phase: 0, lengths: dash.map { CGFloat($0) })
      context.strokePath()
    }
  }
}

extension HeightGrid {
  /// From a PNG tile: not every watchOS reads WebP. Its bytes are read as they are: drawn into a picture
  /// first, a colour profile could change them, and with them the heights.
  init?(picture data: Data) {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil), image.width == image.height,
      image.bitsPerComponent == 8, image.bitsPerPixel == 24 || image.bitsPerPixel == 32,
      let bytes = image.dataProvider?.data, let start = CFDataGetBytePtr(bytes),
      CFDataGetLength(bytes) >= image.bytesPerRow * (image.height - 1) + image.width * image.bitsPerPixel / 8
    else { return nil }
    let isLittle = image.bitmapInfo.intersection(.byteOrderMask) == .byteOrder32Little
    let hasAlphaFirst = [.first, .premultipliedFirst, .noneSkipFirst].contains(image.alphaInfo)
    // Red first, but for BGRA and ARGB
    let order: [Int]
    switch (image.bitsPerPixel, isLittle, hasAlphaFirst) {
    case (24, _, _), (32, false, false): order = [0, 1, 2]
    case (32, true, true): order = [2, 1, 0]
    case (32, false, true): order = [1, 2, 3]
    default: order = [3, 2, 1]
    }
    self.init(
      side: image.width, pixels: start, bytesPerRow: image.bytesPerRow,
      bytesPerPixel: image.bitsPerPixel / 8, order: order)
  }
}

// MARK: - Labels as pictures

extension MapLabel {
  private static let halo: CGFloat = 1.5

  private var font: UIFont {
    switch look {
    case .place(let size): return .systemFont(ofSize: CGFloat(size), weight: .bold)
    case .water: return .italicSystemFont(ofSize: 11)
    case .poi: return .systemFont(ofSize: 11, weight: .semibold)
    case .road: return .systemFont(ofSize: 10, weight: .medium)
    case .trail, .ride: return .systemFont(ofSize: 9, weight: .bold)
    case .contour: return .systemFont(ofSize: 9, weight: .medium)
    }
  }

  private var color: UIColor {
    switch look {
    case .poi(let kind): return Self.sign(kind).color
    case .contour: return MapStyle.Color(0x7A4B1E).uiColor
    case .water: return MapStyle.Color(0x14588F).uiColor
    case .trail(let color): return ["white", "yellow"].contains(color) ? .black : .white
    case .ride: return .white
    default: return MapStyle.Color(0x1A1A1A).uiColor
    }
  }

  private var badge: UIColor? {
    if case .ride(let kind) = look {
      return MapStyle.Color(kind == "mtb" ? 0xC24A08 : 0xC2188B).uiColor
    }
    guard case .trail(let color) = look else { return nil }
    let colors: [String: UInt32] = [
      "white": 0xFFFFFF, "black": 0x222222, "green": 0x1F7D37, "blue": 0x2159B5,
      "yellow": 0xF2C200, "orange": 0xC96A08, "brown": 0x7A4B1E, "purple": 0x7A3A94,
      "gray": 0x666666, "red": 0xC8201A,
    ]
    return MapStyle.Color(colors[color] ?? 0xC8201A).uiColor
  }

  private static func sign(_ kind: String) -> (symbol: String, color: UIColor) {
    let signs: [String: (String, UInt32)] = [
      "peak": ("triangle.fill", 0x6B3E14), "saddle": ("chevron.up.chevron.down", 0x6B3E14),
      "hut": ("house.fill", 0xA3261B), "shelter": ("house", 0x7A4B1E),
      "water": ("drop.fill", 0x1F6FC4), "spring": ("drop", 0x1F6FC4), "parking": ("parkingsign", 0x2159B5),
      "viewpoint": ("binoculars.fill", 0x2C7A3E), "food": ("fork.knife", 0xB4560B),
      "shop": ("cart.fill", 0xB4560B),
      "station": ("train.side.front.car", 0x333333), "bus": ("bus.fill", 0x2159B5),
      "tram": ("tram.fill", 0x2159B5),
      "lift": ("cablecar.fill", 0x333333), "camp": ("tent.fill", 0x2C7A3E),
      "toilets": ("toilet.fill", 0x2159B5), "hospital": ("cross.fill", 0xC8201A),
    ]
    let (symbol, color) = signs[kind] ?? ("circle.fill", 0x555555)
    return (symbol, MapStyle.Color(color).uiColor)
  }

  private var lines: NSString {
    [text, detail].filter { !$0.isEmpty }.joined(separator: "\n") as NSString
  }

  private func attributes(_ color: UIColor, halo: Bool = false) -> [NSAttributedString.Key: Any] {
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    paragraph.lineBreakMode = .byWordWrapping
    paragraph.lineHeightMultiple = 0.9
    var attributes: [NSAttributedString.Key: Any] = [
      .font: font, .foregroundColor: color, .paragraphStyle: paragraph,
    ]
    if halo {
      attributes[.strokeColor] = color
      // In percent of the letters' size, half of it on either side
      attributes[.strokeWidth] = 2 * Self.halo / font.pointSize * 100
    }
    return attributes
  }

  private var textSize: CGSize {
    guard lines.length > 0 else { return .zero }
    let box = lines.boundingRect(
      with: CGSize(width: 84, height: 200), options: [.usesLineFragmentOrigin],
      attributes: attributes(.black), context: nil)
    return CGSize(width: ceil(box.width), height: ceil(box.height))
  }

  /// With the sign above, and the halo or the badge around
  var size: CGSize {
    let text = textSize
    let sign = hasSign ? LabelPlacer.sign : 0
    return CGSize(
      width: max(sign, text.width + (badge == nil ? 2 : 3) * 2 * Self.halo),
      height: sign + (text.height > 0 ? text.height + 2 * Self.halo : 0))
  }

  func picture() -> UIImage? {
    let size = size
    guard size.width > 0, size.height > 0 else { return nil }
    UIGraphicsBeginImageContextWithOptions(size, false, 2)
    defer { UIGraphicsEndImageContext() }
    if case .poi(let kind) = look { drawSign(kind, middle: size.width / 2) }
    if let badge {
      UIColor.white.setFill()
      UIBezierPath(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 4).fill()
      badge.setFill()
      UIBezierPath(
        roundedRect: CGRect(origin: .zero, size: size).insetBy(dx: 1, dy: 1), cornerRadius: 3
      ).fill()
    }
    let text = textSize
    if text.height > 0 {
      let box = CGRect(
        x: 0, y: (hasSign ? LabelPlacer.sign : 0) + Self.halo, width: size.width,
        height: text.height)
      if badge == nil {
        lines.draw(
          with: box, options: [.usesLineFragmentOrigin], attributes: attributes(.white, halo: true),
          context: nil)
      }
      lines.draw(
        with: box, options: [.usesLineFragmentOrigin], attributes: attributes(color), context: nil)
    }
    return UIGraphicsGetImageFromCurrentImageContext()
  }

  private func drawSign(_ kind: String, middle: CGFloat) {
    let sign = Self.sign(kind)
    let side = LabelPlacer.sign
    let circle = CGRect(x: middle - side / 2, y: 0, width: side, height: side)
    UIColor.white.setFill()
    UIBezierPath(ovalIn: circle).fill()
    // Without a disc what there are many of, and a spring nobody calls drinkable
    let isPlain = ["peak", "saddle", "shelter", "spring"].contains(kind)
    if !isPlain {
      sign.color.setFill()
      UIBezierPath(ovalIn: circle.insetBy(dx: 1, dy: 1)).fill()
    }
    let configuration = UIImage.SymbolConfiguration(pointSize: isPlain ? 9 : 8, weight: .bold)
    guard
      let symbol = UIImage(systemName: sign.symbol, withConfiguration: configuration)?
        .withTintColor(isPlain ? sign.color : .white, renderingMode: .alwaysOriginal)
    else { return }
    symbol.draw(
      at: CGPoint(
        x: circle.midX - symbol.size.width / 2, y: circle.midY - symbol.size.height / 2))
  }
}
