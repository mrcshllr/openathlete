import Foundation
import Observation

/// The athlete's routes on the watch: listed and kept while there is a
/// network, with their offline maps where they were loaded, so that all is
/// there at the start without one.
@Observable
final class RouteStore {
  static let shared = RouteStore()

  private(set) var routes: [RouteSummary] = []
  /// The offline maps on the watch, whole or in part
  private(set) var maps: [StoredMap] = []
  /// The routes whose map is being loaded
  private(set) var loading: Set<Int> = []
  private(set) var problem: String?
  /// The routes whose line is on the watch, with the state it is from
  private(set) var held: [Int: String] = [:]

  @ObservationIgnored private let directory: URL
  @ObservationIgnored private let offline: OfflineMaps
  @ObservationIgnored private var downloads: [Int: Task<Void, Never>] = [:]

  init(directory: URL? = nil, offline: OfflineMaps = .shared) {
    self.directory =
      directory
      ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Routes", isDirectory: true)
    self.offline = offline
    try? FileManager.default.createDirectory(
      at: self.directory, withIntermediateDirectories: true)
    if let data = try? Data(contentsOf: listFile),
      let list = try? JSONDecoder().decode([RouteSummary].self, from: data)
    {
      routes = list
    }
    if let data = try? Data(contentsOf: heldFile),
      let lines = try? JSONDecoder().decode([Int: String].self, from: data)
    {
      held = lines
    }
    maps = offline.maps
  }

  private var listFile: URL { directory.appendingPathComponent("list.json") }
  private var heldFile: URL { directory.appendingPathComponent("held.json") }
  private func file(_ routeId: Int) -> URL { directory.appendingPathComponent("\(routeId).json") }

  func map(of routeId: Int) -> StoredMap? {
    let own = maps.filter { $0.routeId == routeId }
    return own.first { $0.isComplete } ?? own.first
  }

  /// The route with its line, if the watch holds it
  func route(_ routeId: Int) -> WatchRoute? {
    guard let data = try? Data(contentsOf: file(routeId)),
      let route = try? JSONDecoder().decode(WatchRoute.self, from: data), route.isValid
    else { return nil }
    return route
  }

  // MARK: - From the server

  /// Takes over the server's routes and keeps their lines, so that each can
  /// be followed without network. Then goes on with maps cut short.
  @MainActor
  func refresh(_ account: Account = .shared) async {
    guard account.isSignedIn else {
      // Said, not left out: an empty list looks like no route on the server
      problem = "Nicht angemeldet: Melde dich auf der Uhr an, dann kommen deine Routen."
      return
    }
    do {
      let data = try await account.load("route")
      let list = try JSONDecoder().decode([RouteSummary].self, from: data)
      for old in routes where !list.contains(where: { $0.routeId == old.routeId }) {
        try? FileManager.default.removeItem(at: file(old.routeId))
        held[old.routeId] = nil
        removeMap(old.routeId)
      }
      routes = list
      try? data.write(to: listFile, options: .atomic)
      for summary in list where held[summary.routeId] != summary.updatedAt {
        let route = try await account.load("route/\(summary.routeId)/watch")
        try route.write(to: file(summary.routeId), options: .atomic)
        held[summary.routeId] = summary.updatedAt
        try JSONEncoder().encode(held).write(to: heldFile, options: .atomic)
      }
      problem = nil
    } catch is CancellationError {
      // The list was left meanwhile
    } catch let error as URLError where error.code == .cancelled {
    } catch ServerError.status(404) {
      problem = "Dein Server kennt noch keine Routen. Bringe ihn auf den neuesten Stand."
    } catch {
      problem = "Routen: \(error.localizedDescription)"
    }
    for map in maps where !map.isComplete { loadMap(map.routeId) }
  }

  // MARK: - Offline maps

  /// Loads the map of a route part by part, from where it stopped last
  @MainActor
  func loadMap(_ routeId: Int, _ account: Account = .shared) {
    guard downloads[routeId] == nil,
      let info = routes.first(where: { $0.routeId == routeId })?.map, info.isReady
    else { return }
    loading.insert(routeId)
    problem = nil
    downloads[routeId] = Task { @MainActor [weak self] in
      await self?.load(info, of: routeId, account)
      self?.downloads[routeId] = nil
      self?.loading.remove(routeId)
    }
  }

  @MainActor
  private func load(_ info: RouteMapInfo, of routeId: Int, _ account: Account) async {
    var map =
      maps.first { $0.routeId == routeId && $0.version == info.version }
      ?? StoredMap(
        routeId: routeId, version: info.version, next: 0, tiles: info.tiles, bytes: info.bytes)
    do {
      while let from = map.next {
        try Task.checkCancellation()
        let data = try await account.load(
          "route/\(routeId)/map/tiles?version=\(info.version)&from=\(from)")
        guard let chunk = OfflineMapChunk(data) else { throw ServerError.badServer }
        try Task.checkCancellation()
        map.next = chunk.next == 0 ? nil : chunk.next
        let part = map
        let offline = self.offline
        // Hundreds of files: not on the thread that draws
        try await Task.detached(priority: .utility) {
          try offline.add(chunk.tiles, to: part)
        }.value
        // Removed while the last part was written
        if Task.isCancelled { offline.remove(routeId: routeId) }
        maps = offline.maps
      }
      TileStore.shared.offlineMapsChanged()
    } catch is CancellationError {
    } catch ServerError.status(409) {
      // Built anew meanwhile: the next look at the routes tells the version
      offline.remove(routeId: routeId, except: maps.first { $0.isComplete }?.version)
      maps = offline.maps
      problem = "Die Karte wurde neu erstellt. Bitte noch einmal laden."
    } catch {
      problem = "Karte: \(error.localizedDescription)"
    }
  }

  @MainActor
  func removeMap(_ routeId: Int) {
    downloads[routeId]?.cancel()
    offline.remove(routeId: routeId)
    maps = offline.maps
    TileStore.shared.offlineMapsChanged()
  }
}
