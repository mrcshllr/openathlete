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
  static func metresPerPoint(latitude: Double, zoom: Double, tileSize: CGFloat) -> Double {
    40_075_016.686 * cos(latitude * .pi / 180) / (pow(2, zoom) * Double(tileSize))
  }
}

/// A map of tiles around a point, with the track and the position on top. It only draws: the gestures are the map page's.
struct TileMapView: View {
  /// All in the projection's units (WebMercator)
  let center: CGPoint
  /// nil shows a place without the athlete
  let position: CGPoint?
  let track: [CGPoint]
  let zoom: Double
  /// The direction that points up, in degrees: 0 is north
  var heading: Double = 0
  /// Where the athlete is heading; nil until it is known
  var course: Double?
  /// The route to follow, under the track
  var route: MapRoute?
  /// Of the vector map, and what lies over it
  var setup = MapSetup()
  var store: TileStore = .shared
  /// With the wrist down the track stays, on black: the tiles are the
  /// brightest the app shows, and the dimmed display cannot be read as a map
  @Environment(\.isLuminanceReduced) private var isDimmed

  /// Points per tile: the 256 px tiles a little larger than their pixels,
  /// so that the labels stay readable on the wrist
  static let tileSize: CGFloat = 192

  /// Points across the world
  static func scale(_ zoom: Double) -> CGFloat { CGFloat(pow(2, zoom)) * tileSize }

  var body: some View {
    GeometryReader { geometry in
      let size = geometry.size
      // Turned, the tiles fill the circle around the display
      let side = hypot(size.width, size.height)
      let turned = heading == 0 ? size : CGSize(width: side, height: side)
      let level = MapZoom.tiles(for: zoom)
      let scale = Self.scale(zoom)
      // Between two levels the tiles are drawn larger or smaller
      let tile = scale / CGFloat(1 << level)
      let projection = MapProjection(center: center, scale: scale, size: size, heading: heading)
      // The map point of the unturned tiles' top left corner
      let origin = CGPoint(
        x: center.x * scale - turned.width / 2, y: center.y * scale - turned.height / 2)
      let keys =
        isDimmed
        ? []
        : visibleTiles(origin: origin, size: turned, level: level, tile: tile)
          .filter { heading == 0 || shows($0, projection, tile: tile) }
      // Turned or scaled, the edges are smoothed: without an overlap the
      // ground would show between the tiles
      let overlap: CGFloat = heading == 0 && zoom == Double(level) ? 0 : 0.8

      ZStack(alignment: .topLeading) {
        isDimmed ? Color.black : store.vector == nil ? Color(white: 0.82) : MapStyle.ground(setup.season).color
        ZStack(alignment: .topLeading) {
          // Under the missing tiles, the coarser ones already here, enlarged
          ForEach(coarserTiles(for: keys), id: \.self) { key in
            if let image = store.images[key] {
              let side = tile * CGFloat(1 << (level - key.z))
              Image(uiImage: image)
                .resizable()
                .interpolation(.medium)
                .frame(width: side + overlap, height: side + overlap)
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
                .frame(width: tile + overlap, height: tile + overlap)
                .position(
                  x: CGFloat(key.x) * tile - origin.x + tile / 2,
                  y: CGFloat(key.y) * tile - origin.y + tile / 2)
            }
          }
        }
        .frame(width: turned.width, height: turned.height)
        .rotationEffect(.degrees(-heading))
        .position(x: size.width / 2, y: size.height / 2)
        if let vector = store.vector, !isDimmed {
          VectorLabelLayer(map: vector, keys: keys, projection: projection, setup: setup)
            .allowsHitTesting(false)
        }
        if let route {
          RouteLayer(route: route, projection: projection).allowsHitTesting(false)
        }
        Canvas { context, _ in
          // Points closer than two screen points add nothing to the line, and
          // a day's track has thousands: the map must follow the finger
          var points: [CGPoint] = []
          for (index, world) in track.enumerated() {
            let point = projection.place(world)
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
          let point = projection.place(position)
          let here = CGRect(x: point.x - 10, y: point.y - 10, width: 20, height: 20)
          // On the dimmed display the circle would be black on black
          context.fill(
            Path(ellipseIn: here.insetBy(dx: -1, dy: -1)),
            with: .color(.white.opacity(isDimmed ? 0.8 : 0.4)))
          context.fill(Path(ellipseIn: here), with: .color(.black))
          let sign =
            course.map { Self.arrow(at: point, towards: $0 - heading) }
            ?? Path(ellipseIn: here.insetBy(dx: 6, dy: 6))
          context.fill(sign, with: .color(.white))
        }
      }
      .frame(width: size.width, height: size.height)
      .clipped()
    }
    .onChange(of: look, initial: true) { store.show(look) }
    // Of the bulletins, only what may be shown at this time: one that ends
    // leaves the map without anyone's doing, also without a network
    .task(id: setup.overlay) {
      guard setup.overlay == .avalanche else { return }
      while !Task.isCancelled {
        store.show(look)
        // Beside it: without a network the answer takes its time
        Task { await AvalancheStore.shared.refreshIfOld() }
        do { try await Task.sleep(for: .seconds(15)) } catch { return }
      }
    }
  }

  private var look: MapLook {
    MapLook(
      season: setup.season, overlay: setup.overlay,
      // Of the other seasons' layers, none changes the squares
      hidden: setup.hidden.intersection(setup.season.layers),
      avalanche: setup.overlay == .avalanche ? AvalancheStore.shared.layer() : nil)
  }

  /// Into the circle of the position, pointing up at 0 degrees
  private static func arrow(at point: CGPoint, towards degrees: Double) -> Path {
    var path = Path()
    path.addLines([
      CGPoint(x: 0, y: -7), CGPoint(x: 4.8, y: 5.5), CGPoint(x: 0, y: 3), CGPoint(x: -4.8, y: 5.5),
    ])
    path.closeSubpath()
    return path.applying(
      CGAffineTransform(translationX: point.x, y: point.y).rotated(by: degrees * .pi / 180))
  }

  /// Whether a tile can reach into the turned display: those in the corners
  /// of the circle's square need no loading
  private func shows(_ key: TileKey, _ projection: MapProjection, tile: CGFloat) -> Bool {
    let count = CGFloat(1 << key.z)
    let middle = projection.place(
      CGPoint(x: (CGFloat(key.x) + 0.5) / count, y: (CGFloat(key.y) + 0.5) / count))
    let reach = tile * 0.71
    return CGRect(origin: .zero, size: projection.size).insetBy(dx: -reach, dy: -reach)
      .contains(middle)
  }

  private func coarserTiles(for keys: [TileKey]) -> [TileKey] {
    let coarser = keys.filter { store.images[$0] == nil }.compactMap(store.coarser(than:))
    return Set(coarser).sorted { ($0.z, $0.x, $0.y) < ($1.z, $1.x, $1.y) }
  }

  private func visibleTiles(origin: CGPoint, size: CGSize, level: Int, tile: CGFloat) -> [TileKey] {
    let count = 1 << level
    let firstX = max(0, Int(floor(origin.x / tile)))
    let lastX = min(count - 1, Int(floor((origin.x + size.width) / tile)))
    let firstY = max(0, Int(floor(origin.y / tile)))
    let lastY = min(count - 1, Int(floor((origin.y + size.height) / tile)))
    guard firstY <= lastY, firstX <= lastX else { return [] }
    var keys: [TileKey] = []
    for y in firstY...lastY {
      for x in firstX...lastX { keys.append(TileKey(z: level, x: x, y: y)) }
    }
    return keys
  }
}

/// The vector map's names and signs, upright over its squares. Chosen anew
/// only when other squares show or at another scale, so a finger moves
/// finished pictures.
private struct VectorLabelLayer: View {
  let map: VectorMap
  let keys: [TileKey]
  let projection: MapProjection
  let setup: MapSetup
  @State private var labels: [VectorMap.Label] = []

  private struct Choice: Equatable {
    var keys: [TileKey]
    var scale: CGFloat
    var heading: Double
    var setup: MapSetup
  }

  /// Names stay upright, so which have room depends on how the map is turned.
  /// In steps: they must not come and go with each small turn.
  private static func rounded(_ heading: Double) -> Double { (heading / 15).rounded() * 15 }

  var body: some View {
    Canvas { context, size in
      let display = CGRect(origin: .zero, size: size)
      for label in labels {
        let point = projection.place(label.id.world)
        let box = CGRect(
          x: point.x + label.offset.x, y: point.y + label.offset.y,
          width: label.image.size.width, height: label.image.size.height)
        if box.intersects(display) { context.draw(Image(uiImage: label.image), in: box) }
      }
    }
    .task(
      id: Choice(
        keys: keys, scale: projection.scale, heading: Self.rounded(projection.heading),
        setup: setup)
    ) {
      // A turn of the crown passes many steps: only where it rests are the
      // names chosen anew, until then the old ones move along
      do { try await Task.sleep(for: .milliseconds(60)) } catch { return }
      let covered = keys.filter(map.covers)
      let placed =
        covered.isEmpty
        ? [] : await map.labels(
          for: covered, scale: projection.scale, heading: Self.rounded(projection.heading),
          setup: setup)
      // The finger or the crown was faster: the next ones are on their way
      if !Task.isCancelled { labels = placed }
    }
  }
}
