import CoreLocation
import SwiftUI

/// Web Mercator, the projection of the tiles: 0 to 1 across the world
enum WebMercator {
  static func world(_ coordinate: CLLocationCoordinate2D) -> CGPoint {
    let latitude = max(-85.0511, min(85.0511, coordinate.latitude)) * .pi / 180
    return CGPoint(
      x: (coordinate.longitude + 180) / 360,
      y: (1 - log(tan(latitude) + 1 / cos(latitude)) / .pi) / 2)
  }

  static func latitude(ofWorldY y: Double) -> Double {
    atan(sinh(.pi * (1 - 2 * y))) * 180 / .pi
  }

  /// Metres one map point covers at a latitude and zoom
  static func metresPerPoint(latitude: Double, zoom: Int, tileSize: CGFloat) -> Double {
    40_075_016.686 * cos(latitude * .pi / 180) / (pow(2, Double(zoom)) * Double(tileSize))
  }
}

/// A north-up map of tiles around a point, with the track and the position
/// on top. It only draws: the gestures are the map page's.
struct TileMapView: View {
  /// All in the projection's units (WebMercator)
  let center: CGPoint
  /// nil shows a place without the athlete
  let position: CGPoint?
  let track: [CGPoint]
  let zoom: Int
  /// The route to follow, under the track
  var route: MapRoute?
  var store: TileStore = .shared
  /// With the wrist down the track stays, on black: the tiles are the
  /// brightest the app shows, and the dimmed display cannot be read as a map
  @Environment(\.isLuminanceReduced) private var isDimmed

  /// Points per tile: the 256 px tiles a little larger than their pixels,
  /// so that the labels stay readable on the wrist
  static let tileSize: CGFloat = 192

  var body: some View {
    GeometryReader { geometry in
      let size = geometry.size
      let tile = Self.tileSize
      let count = 1 << zoom
      let scale = CGFloat(count) * tile
      // The map point of the screen's top left corner
      let origin = CGPoint(
        x: center.x * scale - size.width / 2, y: center.y * scale - size.height / 2)
      let keys = isDimmed ? [] : visibleTiles(origin: origin, size: size, count: count)

      ZStack(alignment: .topLeading) {
        isDimmed ? Color.black : store.vector == nil ? Color(white: 0.82) : MapStyle.ground.color
        // Under the missing tiles, the coarser ones already here, enlarged
        ForEach(coarserTiles(for: keys), id: \.self) { key in
          if let image = store.images[key] {
            let side = tile * CGFloat(1 << (zoom - key.z))
            Image(uiImage: image)
              .resizable()
              .interpolation(.medium)
              .frame(width: side, height: side)
              .position(
                x: CGFloat(key.x) * side - origin.x + side / 2,
                y: CGFloat(key.y) * side - origin.y + side / 2)
          }
        }
        ForEach(keys, id: \.self) { key in
          if let image = store.image(for: key) {
            Image(uiImage: image)
              .resizable()
              .interpolation(.medium)
              .frame(width: tile, height: tile)
              .position(
                x: CGFloat(key.x) * tile - origin.x + tile / 2,
                y: CGFloat(key.y) * tile - origin.y + tile / 2)
          }
        }
        if let vector = store.vector, !isDimmed {
          VectorLabelLayer(map: vector, keys: keys, origin: origin, scale: scale)
            .allowsHitTesting(false)
        }
        if let route {
          RouteLayer(route: route, origin: origin, scale: scale).allowsHitTesting(false)
        }
        Canvas { context, _ in
          // Points closer than two screen points add nothing to the line, and
          // a day's track has thousands: the map must follow the finger
          var points: [CGPoint] = []
          for (index, world) in track.enumerated() {
            let point = CGPoint(x: world.x * scale - origin.x, y: world.y * scale - origin.y)
            if let last = points.last, index < track.count - 1,
              abs(point.x - last.x) + abs(point.y - last.y) < 2
            {
              continue
            }
            points.append(point)
          }
          if points.count > 1 {
            var path = Path()
            path.addLines(points)
            context.stroke(
              path, with: .color(.white),
              style: StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round))
            context.stroke(
              path, with: .color(.orange),
              style: StrokeStyle(lineWidth: 3.5, lineCap: .round, lineJoin: .round))
          }
          guard let position else { return }
          let here = CGRect(
            x: position.x * scale - origin.x - 7, y: position.y * scale - origin.y - 7,
            width: 14, height: 14)
          context.fill(Path(ellipseIn: here.insetBy(dx: -2.5, dy: -2.5)), with: .color(.white))
          context.fill(Path(ellipseIn: here), with: .color(.blue))
        }
      }
      .frame(width: size.width, height: size.height)
      .clipped()
    }
  }

  private func coarserTiles(for keys: [TileKey]) -> [TileKey] {
    let coarser = keys.filter { store.images[$0] == nil }.compactMap(store.coarser(than:))
    return Set(coarser).sorted { ($0.z, $0.x, $0.y) < ($1.z, $1.x, $1.y) }
  }

  private func visibleTiles(origin: CGPoint, size: CGSize, count: Int) -> [TileKey] {
    let tile = Self.tileSize
    let firstX = max(0, Int(floor(origin.x / tile)))
    let lastX = min(count - 1, Int(floor((origin.x + size.width) / tile)))
    let firstY = max(0, Int(floor(origin.y / tile)))
    let lastY = min(count - 1, Int(floor((origin.y + size.height) / tile)))
    guard firstY <= lastY, firstX <= lastX else { return [] }
    var keys: [TileKey] = []
    for y in firstY...lastY {
      for x in firstX...lastX { keys.append(TileKey(z: zoom, x: x, y: y)) }
    }
    return keys
  }
}

/// The vector map's names and signs, upright over its squares. Chosen anew
/// only when other squares show, so a finger moves finished pictures.
private struct VectorLabelLayer: View {
  let map: VectorMap
  let keys: [TileKey]
  let origin: CGPoint
  let scale: CGFloat
  @State private var labels: [VectorMap.Label] = []

  var body: some View {
    Canvas { context, size in
      let display = CGRect(origin: .zero, size: size)
      for label in labels {
        let box = CGRect(
          x: label.id.world.x * scale - origin.x + label.offset.x,
          y: label.id.world.y * scale - origin.y + label.offset.y,
          width: label.image.size.width, height: label.image.size.height)
        if box.intersects(display) { context.draw(Image(uiImage: label.image), in: box) }
      }
    }
    .task(id: keys) {
      let covered = keys.filter(map.covers)
      let placed = covered.isEmpty ? [] : await map.labels(for: covered)
      // The finger or the crown was faster: the next ones are on their way
      if !Task.isCancelled { labels = placed }
    }
  }
}
