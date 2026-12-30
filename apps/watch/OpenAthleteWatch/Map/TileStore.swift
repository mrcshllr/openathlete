import Foundation
import Observation
import UIKit

/// A map tile of the usual web grid: zoom, column, row
struct TileKey: Hashable {
  let z: Int
  let x: Int
  let y: Int
}

/// Where the tiles come from. Apple's map on the watch takes no other tiles
/// (MKTileOverlay is not on watchOS), so the map page draws them itself.
struct TileSource {
  let name: String
  /// With {s} for a subdomain, {z}, {x} and {y}
  let template: String
  let subdomains: [String]
  let maxZoom: Int
  /// Shown on the map, as the licence asks
  let attribution: String

  func url(for key: TileKey) -> URL? {
    let subdomain = subdomains.isEmpty ? "" : subdomains[(key.x + key.y) % subdomains.count]
    return URL(
      string:
        template
        .replacingOccurrences(of: "{s}", with: subdomain)
        .replacingOccurrences(of: "{z}", with: String(key.z))
        .replacingOccurrences(of: "{x}", with: String(key.x))
        .replacingOccurrences(of: "{y}", with: String(key.y)))
  }

  /// Topographic: contour lines and hill shading, up to zoom 17
  /// (https://wiki.openstreetmap.org/wiki/OpenTopoMap), CC-BY-SA
  static let openTopoMap = TileSource(
    name: "opentopomap",
    template: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    subdomains: ["a", "b", "c"],
    maxZoom: 17,
    attribution: "© OpenStreetMap · SRTM · OpenTopoMap")
}

/// The tiles of the map page: in memory while shown, from an offline map
/// where one covers the place, else on the watch's disk in the app's cache,
/// from the network only when missing or old.
///
/// The public tile servers allow showing and caching what is looked at,
/// not downloading areas ahead (OSM tile usage policy): tiles are fetched
/// one by one as the map needs them, never prefetched. Each request names
/// the app, as the servers ask.
@Observable
final class TileStore {
  static let shared: TileStore = TileStore(source: .openTopoMap, vector: VectorMapStore.shared.active)

  let source: TileSource
  /// What the map can draw now; reading it in a view redraws on arrival
  private(set) var images: [TileKey: UIImage] = [:]

  /// Those of them that came from an offline map
  private var offline: Set<TileKey> = []

  /// Why tiles are missing, in a few words for the map; nil when they load
  private(set) var problem: String?

  /// The vector map in place of the pictures, where it covers the place
  private(set) var vector: VectorMap?
  /// What lies over it
  private(set) var overlay = MapOverlay.none
  /// The bulletins' slopes, while they are the overlay
  private(set) var avalanche: AvalancheLayer?
  /// How long its squares took
  private(set) var timing = VectorMap.Timing()
  /// Squares to draw, the one asked for last at the end
  @ObservationIgnored private var toDraw: [TileKey] = []
  @ObservationIgnored private var isDrawing = false
  /// The zoom the map shows: squares of another one need no drawing any more
  @ObservationIgnored private var zoom = 0

  @ObservationIgnored private var loading: Set<TileKey> = []
  /// During a recording, when the battery counts: no tile is renewed
  @ObservationIgnored private var isSparing = false
  /// and none comes over mobile data, the most expensive way
  @ObservationIgnored private var sparesMobileData = false
  @ObservationIgnored private var failed: [TileKey: Date] = [:]
  /// When the map last drew each tile: the longest unused leaves the memory
  @ObservationIgnored private var used: [TileKey: Date] = [:]
  @ObservationIgnored private let directory: URL
  @ObservationIgnored private let session: URLSession
  @ObservationIgnored private let maps: OfflineMaps
  @ObservationIgnored private let disk = DispatchQueue(label: "tiles.disk", qos: .utility)

  /// A tile older than this is fetched again when the network allows; until
  /// then, and offline, the old one is shown. The servers ask for 7 days at
  /// least.
  private static let refreshAfter: TimeInterval = 30 * 24 * 3600
  /// The cache stays under this; the oldest tiles go first
  private static let diskLimit = 150 * 1024 * 1024
  /// Tiles kept in memory
  private static let memoryLimit = 60
  /// A tile that failed is tried again after this
  private static let retryAfter: TimeInterval = 10

  init(source: TileSource, maps: OfflineMaps = .shared, vector: VectorMap? = nil) {
    self.source = source
    self.vector = vector
    self.maps = maps
    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    directory = caches.appendingPathComponent("Tiles/\(source.name)", isDirectory: true)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)

    let configuration = URLSessionConfiguration.default
    configuration.httpAdditionalHeaders = [
      "User-Agent": "OpenAthleteWatch/1.0 (+https://github.com/mrcshllr/openathlete)"
    ]
    // The store keeps the tiles itself, on disk
    configuration.urlCache = nil
    configuration.timeoutIntervalForRequest = 20
    configuration.waitsForConnectivity = false
    session = URLSession(configuration: configuration)

    disk.async { [directory] in Self.trim(directory) }
  }

  func spare(mobileData: Bool) {
    isSparing = true
    sparesMobileData = mobileData
    // What mobile data was refused is asked for again
    failed = [:]
  }

  func spareNothing() {
    isSparing = false
    sparesMobileData = false
    failed = [:]
  }

  /// Changes between the vector map and the pictures
  func show(_ vector: VectorMap?) {
    self.vector = vector
    drawAnew()
  }

  /// - avalanche: what may be drawn of the bulletins now
  func show(_ overlay: MapOverlay, avalanche: AvalancheLayer? = nil) {
    let avalanche = overlay == .avalanche ? avalanche : nil
    guard overlay != self.overlay || avalanche != self.avalanche else { return }
    self.overlay = overlay
    self.avalanche = avalanche
    if vector != nil { drawAnew() }
  }

  /// What has to be known of the overlay at a place. Where it has nothing to
  /// show, steep ground would look harmless without a word.
  func overlayNote(at world: CGPoint) -> OverlayNote? {
    guard overlay != .none else { return nil }
    let key = TileKey(z: 14, x: Int(world.x * 16384), y: Int(world.y * 16384))
    guard vector?.hasHeights(key) == true else {
      return OverlayNote(text: "\(overlay.title): hier keine Daten", urgency: .missing)
    }
    guard overlay == .avalanche else { return nil }
    return OverlayNote(avalanche?.part(at: SIMD2(world.x, world.y))?.state ?? .none)
  }

  private func drawAnew() {
    toDraw = []
    loading = []
    timing = .init()
    offlineMapsChanged()
  }

  /// The tile if it is at hand; otherwise it is asked for, and `images`
  /// changes when it arrives
  func image(for key: TileKey) -> UIImage? {
    used[key] = Date()
    zoom = key.z
    if let image = images[key] { return image }
    load(key)
    return nil
  }

  /// The closest coarser tile in memory that covers this one, to show until
  /// it arrives
  func coarser(than key: TileKey) -> TileKey? {
    for step in 1...4 where key.z - step >= 0 {
      let parent = TileKey(z: key.z - step, x: key.x >> step, y: key.y >> step)
      if images[parent] != nil {
        used[parent] = Date()
        return parent
      }
    }
    return nil
  }

  /// The sources of what is in memory, as their licences ask
  var attributions: [String] {
    if let vector, images.keys.allSatisfy(vector.covers) { return [vector.attribution] }
    return (vector.map { [$0.attribution] } ?? [])
      + (offline.isEmpty ? [] : [Self.offlineAttribution])
      + (images.count > offline.count || images.isEmpty ? [source.attribution] : [])
  }

  /// The official maps the server builds the offline maps from (MAP_SOURCES)
  private static let offlineAttribution = "© Bayer. Vermessungsverwaltung · BKG\nDatenquelle: basemap.at"

  /// A map was loaded or removed: what is in memory is looked up again
  func offlineMapsChanged() {
    images = [:]
    offline = []
    failed = [:]
  }

  private func file(for key: TileKey) -> URL {
    directory.appendingPathComponent("\(key.z)-\(key.x)-\(key.y).png")
  }

  private func load(_ key: TileKey) {
    guard !loading.contains(key) else { return }
    if let failedAt = failed[key], Date().timeIntervalSince(failedAt) < Self.retryAfter { return }
    let isDrawn = vector?.covers(key) ?? false
    if !isDrawn, key.z > source.maxZoom {
      // Closer than the pictures go: the closest one, enlarged
      let parent = TileKey(z: key.z - 1, x: key.x >> 1, y: key.y >> 1)
      if images[parent] == nil { load(parent) }
      return
    }
    loading.insert(key)
    if let vector, isDrawn {
      toDraw.append(key)
      drawNext(of: vector)
      return
    }
    let file = file(for: key)
    let url = source.url(for: key)
    let sparing = self.isSparing
    let mobileData = !sparesMobileData

    disk.async { [weak self, maps] in
      // An offline map first, with network too: it is the finer one, and
      // costs neither time nor battery
      if let image = maps.image(for: key) {
        DispatchQueue.main.async {
          self?.show(key, image, done: true, offline: true)
          self?.report(nil)
        }
        return
      }
      let covering = maps.ancestor(of: key)
      if let covering {
        DispatchQueue.main.async {
          self?.show(covering.key, covering.image, done: false, offline: true)
        }
        // Closer than the map goes: enlarged, it is still the better one
        if key.z > OfflineMaps.closest, covering.key.z == OfflineMaps.closest {
          DispatchQueue.main.async { self?.finish(key, failed: true) }
          return
        }
      }
      let attributes = try? FileManager.default.attributesOfItem(atPath: file.path)
      let modified = attributes?[.modificationDate] as? Date
      let stored = (try? Data(contentsOf: file)).flatMap(UIImage.init(data:))
      let old = modified.map { Date().timeIntervalSince($0) > Self.refreshAfter } ?? true
      if let stored {
        // An old tile is renewed after the recording: it shows the same map
        let renews = old && !sparing
        DispatchQueue.main.async { self?.show(key, stored, done: !renews) }
        if !renews { return }
      }
      guard let url else {
        DispatchQueue.main.async { self?.finish(key, failed: stored == nil) }
        return
      }
      self?.fetch(
        key, from: url, to: file, hadStored: stored != nil || covering != nil,
        mobileData: mobileData)
    }
  }

  /// One square after the other, so that a turn of the crown can call off
  /// those still waiting
  private func drawNext(of vector: VectorMap) {
    guard !isDrawing else { return }
    while let key = toDraw.popLast() {
      guard key.z == zoom else {
        loading.remove(key)
        continue
      }
      isDrawing = true
      let (overlay, avalanche) = (overlay, avalanche)
      vector.draw(key, overlay: overlay, avalanche: avalanche) { [weak self] image, time in
        guard let self else { return }
        self.isDrawing = false
        guard let now = self.vector else { return }
        // Changed meanwhile, the square was asked for again
        if now === vector, overlay == self.overlay, avalanche == self.avalanche {
          self.timing.add(time)
          if let image {
            self.show(key, image, done: true, drawn: true)
          } else {
            self.finish(key, failed: true)
          }
          self.report(nil)
        }
        self.drawNext(of: now)
      }
      return
    }
  }

  private func fetch(
    _ key: TileKey, from url: URL, to file: URL, hadStored: Bool, mobileData: Bool
  ) {
    var request = URLRequest(url: url)
    request.allowsCellularAccess = mobileData
    request.allowsExpensiveNetworkAccess = mobileData
    session.dataTask(with: request) { [weak self] data, response, error in
      guard let self else { return }
      if let data, (response as? HTTPURLResponse)?.statusCode == 200,
        let image = UIImage(data: data)
      {
        self.disk.async { try? data.write(to: file, options: .atomic) }
        DispatchQueue.main.async {
          self.show(key, image, done: true)
          self.report(nil)
        }
      } else {
        // Offline or refused: a stored tile stays on screen
        let status = (response as? HTTPURLResponse)?.statusCode
        let reason = (error as? URLError)?.networkUnavailableReason
        let problem =
          reason == .cellular || reason == .expensive
          ? "Karte: Mobilfunk aus"
          : error != nil ? "Karte: kein Netz" : "Karte: Server meldet \(status ?? 0)"
        DispatchQueue.main.async {
          self.finish(key, failed: !hadStored)
          if !hadStored { self.report(problem) }
        }
      }
    }.resume()
  }

  private func show(
    _ key: TileKey, _ image: UIImage, done: Bool, offline fromMap: Bool = false,
    drawn: Bool = false
  ) {
    // A picture still on its way when the vector map took its place
    if !drawn, let vector, vector.covers(key) { return }
    if images.count >= Self.memoryLimit {
      // Never one on screen: it would be loaded again at once
      let drop = images.keys.min {
        (used[$0] ?? .distantPast) < (used[$1] ?? .distantPast)
      }
      if let drop {
        images[drop] = nil
        used[drop] = nil
        offline.remove(drop)
      }
    }
    images[key] = image
    if fromMap { offline.insert(key) } else { offline.remove(key) }
    if used[key] == nil { used[key] = Date() }
    if done { finish(key, failed: false) }
  }

  private func report(_ problem: String?) {
    if self.problem != problem { self.problem = problem }
  }

  private func finish(_ key: TileKey, failed didFail: Bool) {
    loading.remove(key)
    if didFail { failed[key] = Date() } else { failed[key] = nil }
  }

  /// Keeps the cache under its limit, oldest tiles first
  private static func trim(_ directory: URL) {
    let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey]
    guard
      let files = try? FileManager.default.contentsOfDirectory(
        at: directory, includingPropertiesForKeys: keys)
    else { return }
    var entries = files.compactMap { url -> (URL, Date, Int)? in
      guard let values = try? url.resourceValues(forKeys: Set(keys)) else { return nil }
      return (url, values.contentModificationDate ?? .distantPast, values.fileSize ?? 0)
    }
    var total = entries.reduce(0) { $0 + $1.2 }
    guard total > diskLimit else { return }
    entries.sort { $0.1 < $1.1 }
    for (url, _, size) in entries where total > diskLimit {
      try? FileManager.default.removeItem(at: url)
      total -= size
    }
  }
}
