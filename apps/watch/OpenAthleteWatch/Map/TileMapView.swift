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

  /// Metres one map point covers at a latitude and zoom
  static func metresPerPoint(latitude: Double, zoom: Int, tileSize: CGFloat) -> Double {
    40_075_016.686 * cos(latitude * .pi / 180) / (pow(2, Double(zoom)) * Double(tileSize))
  }
}

/// A north-up map of tiles around a point, with the track and the position
/// on top. It takes no Digital Crown and no drag: the crown keeps turning
/// the recording's pages.
struct TileMapView: View {
  let center: CLLocationCoordinate2D
  let track: [CLLocationCoordinate2D]
  let zoom: Int
  var store: TileStore = .shared

  /// Points per tile: the 256 px tiles a little larger than their pixels,
  /// so that the labels stay readable on the wrist
  static let tileSize: CGFloat = 192

  var body: some View {
    GeometryReader { geometry in
      let size = geometry.size
      let tile = Self.tileSize
      let count = 1 << zoom
      let scale = CGFloat(count) * tile
      let middle = WebMercator.world(center)
      // The map point of the screen's top left corner
      let origin = CGPoint(
        x: middle.x * scale - size.width / 2, y: middle.y * scale - size.height / 2)
      let keys = visibleTiles(origin: origin, size: size, count: count)

      ZStack(alignment: .topLeading) {
        Color(white: 0.82)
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
        Canvas { context, _ in
          let points = track.map { coordinate -> CGPoint in
            let world = WebMercator.world(coordinate)
            return CGPoint(x: world.x * scale - origin.x, y: world.y * scale - origin.y)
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
          let here = CGRect(x: size.width / 2 - 7, y: size.height / 2 - 7, width: 14, height: 14)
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
