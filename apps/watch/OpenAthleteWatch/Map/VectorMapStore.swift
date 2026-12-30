import Foundation
import Observation

/// The vector maps on the watch: the areas chosen in the OpenAthlete app with
/// their files, and whether the map page draws them. All on the main thread.
@Observable
final class VectorMapStore {
  // Named: this and the tiles' store refer to each other
  static let shared: VectorMapStore = VectorMapStore(
    directory: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("VectorMap", isDirectory: true),
    loader: { MapDownloads() }, show: { TileStore.shared.show($0) })

  /// The areas as the server last listed them, those still to load too
  private(set) var areas: [MapArea] = []
  /// The version of each area that is on the watch as a whole. An older one
  /// than the server's stays until the new one is here.
  private(set) var held: [Int: String] = [:]
  /// Percent of the areas being loaded
  private(set) var loading: [Int: Int] = [:]
  private(set) var problem: String?
  /// All areas on the watch; nil without one
  private(set) var map: VectorMap?
  /// The region from before areas could be chosen, 20 x 20 km around Garmisch
  private(set) var hasTrial = false

  /// Drawn from data where there is an area, unless the pictures were chosen
  private(set) var isChosen: Bool

  /// The map to draw; nil shows the pictures
  var active: VectorMap? { isChosen ? map : nil }

  @ObservationIgnored let downloads: MapLoader?
  @ObservationIgnored private let directory: URL
  @ObservationIgnored private let defaults: UserDefaults
  @ObservationIgnored private let show: (VectorMap?) -> Void
  /// Of the files on their way
  @ObservationIgnored private var written: [MapFile: Int64] = [:]
  /// How often a file did not come, since the app was opened
  @ObservationIgnored private var refusals: [MapFile: Int] = [:]
  @ObservationIgnored private var isRefreshing = false
  @ObservationIgnored private var refreshesAgain = false
  @ObservationIgnored private var lastReport: MapAreaReport?
  @ObservationIgnored private var isReporting = false
  /// The UI tests' region takes nothing from a server
  @ObservationIgnored private var isDemo = false

  private static let choiceKey = "vectorMapChosen"
  private static let choiceDateKey = "vectorMapChosenAt"
  private static let trialFiles = ["garmisch-map.pmtiles", "garmisch-height.pmtiles", "alpen.json"]

  init(
    directory: URL, defaults: UserDefaults = .standard, loader: () -> MapLoader? = { nil },
    show: @escaping (VectorMap?) -> Void = { _ in }
  ) {
    self.directory = directory
    self.defaults = defaults
    self.show = show
    isChosen = defaults.object(forKey: Self.choiceKey) as? Bool ?? true
    #if DEBUG
      if let path = defaults.string(forKey: "demoVectorMap") {
        downloads = nil
        map = try? VectorMap(
          map: URL(fileURLWithPath: path),
          heights: URL(fileURLWithPath: path.replacingOccurrences(of: "-map", with: "-height")))
        isChosen = true
        isDemo = true
        return
      }
    #endif
    downloads = loader()
    if let data = try? Data(contentsOf: listFile),
      let list = try? JSONDecoder().decode([MapArea].self, from: data)
    {
      areas = list
    }
    if let data = try? Data(contentsOf: heldFile),
      let versions = try? JSONDecoder().decode([Int: String].self, from: data)
    {
      held = versions
    }
    downloads?.onEvent = { [weak self] file, event in self?.take(event, of: file) }
    open()
  }

  // MARK: - Files

  private var listFile: URL { directory.appendingPathComponent("areas.json") }
  private var heldFile: URL { directory.appendingPathComponent("held.json") }

  private func folder(_ areaId: Int) -> URL {
    directory.appendingPathComponent("\(areaId)", isDirectory: true)
  }

  private func url(_ file: MapFile) -> URL {
    folder(file.areaId)
      .appendingPathComponent("\(file.version)-\(file.part.rawValue).pmtiles")
  }

  private func isHere(_ file: MapFile) -> Bool {
    FileManager.default.fileExists(atPath: url(file).path)
  }

  private func makeFolder(_ folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    // It can be loaded again: no part of the backup
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var directory = directory
    try? directory.setResourceValues(values)
  }

  private func save() {
    do {
      try makeFolder(directory)
      try JSONEncoder().encode(areas).write(to: listFile, options: .atomic)
      try JSONEncoder().encode(held).write(to: heldFile, options: .atomic)
    } catch {
      problem = "Karten: \(error.localizedDescription)"
    }
  }

  /// Makes one map of all areas on the watch
  private func open() {
    var regions: [VectorMap.Region] = []
    for area in areas {
      guard let version = held[area.mapAreaId] else { continue }
      func file(_ part: MapFile.Part) -> URL {
        url(MapFile(areaId: area.mapAreaId, version: version, part: part))
      }
      if let region = try? VectorMap.Region(
        map: file(.map), heights: file(.heights), places: area.places)
      {
        regions.append(region)
      } else {
        // Broken or gone: loaded again
        held[area.mapAreaId] = nil
      }
    }
    let trial = try? VectorMap.Region(
      map: directory.appendingPathComponent(Self.trialFiles[0]),
      heights: directory.appendingPathComponent(Self.trialFiles[1]))
    hasTrial = trial != nil
    if let trial { regions.append(trial) }
    map = regions.isEmpty ? nil : VectorMap(regions)
  }

  /// Where to look at an area from, in the projection's units; nil for the
  /// trial region
  func middle(of areaId: Int?) -> CGPoint? {
    let file: URL
    if let areaId {
      guard let version = held[areaId] else { return nil }
      file = url(MapFile(areaId: areaId, version: version, part: .map))
    } else {
      file = directory.appendingPathComponent(Self.trialFiles[0])
    }
    return (try? PMTiles(file))?.middle()
  }

  /// Everyone whose data is in the maps on the watch. The trial region is from
  /// the same packages and names them in its own list.
  var sources: [MapArea.Source] {
    struct Info: Decodable { var attribution: [MapArea.Source] }
    let trial =
      hasTrial
      ? (try? Data(contentsOf: directory.appendingPathComponent(Self.trialFiles[2])))
        .flatMap { try? JSONDecoder().decode(Info.self, from: $0) }?.attribution ?? [] : []
    var known: Set<MapArea.Source> = []
    return (areas.filter { held[$0.mapAreaId] != nil }.flatMap(\.sources) + trial)
      .filter { known.insert($0).inserted }
  }

  /// Where the trial region is; nil without it
  var trialBounds: PMTiles.Bounds? {
    guard hasTrial else { return nil }
    return try? PMTiles(directory.appendingPathComponent(Self.trialFiles[0])).bounds
  }

  func removeTrial() {
    for name in Self.trialFiles {
      try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
    }
    open()
    show(active)
  }

  // MARK: - Map kind

  /// Chosen on the watch; the app learns of it with the next refresh
  func choose(_ isVector: Bool, at date: Date = Date()) {
    defaults.set(date, forKey: Self.choiceDateKey)
    apply(isVector)
  }

  private func apply(_ isVector: Bool) {
    let wasActive = active != nil
    isChosen = isVector
    defaults.set(isVector, forKey: Self.choiceKey)
    if wasActive != (active != nil) { show(active) }
  }

  /// The kind to send: one chosen here since the last time, or before the
  /// server kept it. That goes as very old, so that a choice made in the app
  /// meanwhile stands.
  func unsentKind(_ server: MapKindSetting) -> MapKindSetting? {
    let date: Date
    if let chosen = defaults.object(forKey: Self.choiceDateKey) as? Date {
      date = chosen
    } else if server.changedAt == nil, defaults.object(forKey: Self.choiceKey) != nil {
      date = Date(timeIntervalSince1970: 0)
    } else {
      return nil
    }
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return MapKindSetting(kind: isChosen ? "VECTOR" : "PICTURE", changedAt: format.string(from: date))
  }

  /// The server's choice stands, unless a newer one was made here while it was
  /// on its way
  func take(_ kind: MapKindSetting, sent: Date?) {
    let chosen = defaults.object(forKey: Self.choiceDateKey) as? Date
    guard chosen == sent else { return }
    defaults.removeObject(forKey: Self.choiceDateKey)
    if kind.changedAt != nil { apply(kind.isVector) }
  }

  // MARK: - From the server

  /// Takes over the areas chosen in the app, loads what is missing, removes
  /// what was removed there, and tells the server what is here
  @MainActor
  func refresh(_ account: Account = .shared) async {
    guard !isDemo else { return }
    guard account.isSignedIn else {
      problem = "Nicht angemeldet: Melde dich auf der Uhr an, dann kommen deine Karten."
      return
    }
    if isRefreshing {
      refreshesAgain = true
      return
    }
    isRefreshing = true
    defer { isRefreshing = false }
    repeat {
      refreshesAgain = false
      do {
        let list = try JSONDecoder().decode(
          MapAreaList.self, from: try await account.load("map-area"))
        let running = await downloads?.running() ?? []
        problem = nil
        take(list.areas, running: running) { try account.request($0.path) }
        let sent = defaults.object(forKey: Self.choiceDateKey) as? Date
        if let own = unsentKind(list.settings) {
          let answer = try await account.put("map-area/settings", try JSONEncoder().encode(own))
          take(try JSONDecoder().decode(MapKindSetting.self, from: answer), sent: sent)
        } else {
          take(list.settings, sent: nil)
        }
        await report(account)
      } catch is CancellationError {
        // The list was left meanwhile
      } catch let error as URLError where error.code == .cancelled {
      } catch ServerError.status(404) {
        problem = "Dein Server kennt noch keine Kartengebiete. Bringe ihn auf den neuesten Stand."
      } catch {
        problem = "Karten: \(error.localizedDescription)"
      }
    } while refreshesAgain
  }

  /// - running: the files on their way already
  func take(
    _ list: [MapArea], running: Set<MapFile>, request: (MapFile) throws -> URLRequest
  ) {
    let before = areas
    areas = list
    let removed = Set(held.keys).union(before.map(\.mapAreaId)).subtracting(list.map(\.mapAreaId))
    for areaId in removed {
      held[areaId] = nil
      loading[areaId] = nil
      try? FileManager.default.removeItem(at: folder(areaId))
    }
    let wanted = Set(list.filter(\.isReady).flatMap(\.files).map(\.file))
    if running.contains(where: { !wanted.contains($0) }) {
      downloads?.cancel { !wanted.contains($0) }
    }
    written = written.filter { wanted.contains($0.key) }
    if before != list { save() }
    // A new name changes nothing on the map
    func look(_ areas: [MapArea]) -> [String] {
      areas.filter { held[$0.mapAreaId] != nil }.map { "\($0.mapAreaId) \($0.pois)" }
    }
    if !removed.isEmpty || look(before) != look(list) {
      open()
      show(active)
    }

    for area in list {
      guard area.isReady, held[area.mapAreaId] != area.version else {
        loading[area.mapAreaId] = nil
        continue
      }
      // The last file came just before the app was closed
      if complete(area) { continue }
      do {
        for (file, _) in area.files where !isHere(file) && !running.contains(file) {
          downloads?.start(file, try request(file))
        }
        count(area)
      } catch {
        problem = "Karten: \(error.localizedDescription)"
      }
    }
  }

  /// Once an area's files are all here, they take the place of the old ones
  private func complete(_ area: MapArea) -> Bool {
    let files = area.files.map(\.file)
    guard !files.isEmpty, files.allSatisfy(isHere) else { return false }
    held[area.mapAreaId] = area.version
    loading[area.mapAreaId] = nil
    save()
    let names = Set(files.map { url($0).lastPathComponent })
    let folder = folder(area.mapAreaId)
    for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    where !names.contains(name) {
      try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
    }
    open()
    show(active)
    return true
  }

  private func count(_ area: MapArea) {
    let here = area.files.reduce(0) { sum, entry in
      sum + (isHere(entry.file) ? entry.bytes : min(entry.bytes, Int(written[entry.file] ?? 0)))
    }
    // 100 is said once it can be used
    let percent = min(99, here * 100 / max(1, area.bytes))
    if loading[area.mapAreaId] != percent { loading[area.mapAreaId] = percent }
  }

  func take(_ event: MapFileEvent, of file: MapFile) {
    // Removed or cut anew meanwhile
    guard let area = areas.first(where: { $0.mapAreaId == file.areaId }),
      let bytes = area.files.first(where: { $0.file == file })?.bytes
    else { return }
    switch event {
    case .progress(let count):
      written[file] = count
      self.count(area)
      tellProgress()
    case .arrived(let place):
      written[file] = nil
      do {
        // Beside the old map until it is known to be one: that stays readable
        // while it is shown
        let size = try place.resourceValues(forKeys: [.fileSizeKey]).fileSize
        guard size == bytes else { throw URLError(.cannotDecodeContentData) }
        _ = try PMTiles(place)
        try makeFolder(folder(area.mapAreaId))
        try? FileManager.default.removeItem(at: url(file))
        try FileManager.default.moveItem(at: place, to: url(file))
        refusals[file] = nil
        if !complete(area) { count(area) }
        tellProgress()
      } catch {
        retry(file, "Karte: \(error.localizedDescription)")
      }
    case .refused(let status):
      written[file] = nil
      retry(file, "Karte: Server antwortet \(status)")
    case .failed(let error):
      retry(file, "Karte: \(error.localizedDescription)")
    }
  }

  /// The token ran out, the area was cut anew, the network broke off: the
  /// server's list tells what to do. After a few times only when the app is
  /// opened or the list pulled.
  private func retry(_ file: MapFile, _ reason: String) {
    let count = refusals[file, default: 0] + 1
    refusals[file] = count
    guard count <= 3 else {
      problem = reason
      loading[file.areaId] = nil
      return
    }
    Task { @MainActor [weak self] in await self?.refresh() }
  }

  // MARK: - To the server

  var currentReport: MapAreaReport {
    MapAreaReport(
      areas: areas.compactMap { area in
        if let percent = loading[area.mapAreaId] {
          return .init(mapAreaId: area.mapAreaId, version: area.version, progress: percent)
        }
        return held[area.mapAreaId].map {
          .init(mapAreaId: area.mapAreaId, version: $0, progress: 100)
        }
      })
  }

  private func tellProgress() {
    guard currentReport.isNews(after: lastReport) else { return }
    Task { @MainActor [weak self] in await self?.report() }
  }

  @MainActor
  func report(_ account: Account = .shared) async {
    guard !isDemo, !isReporting, account.isSignedIn else { return }
    isReporting = true
    defer { isReporting = false }
    // What changed while it was sent goes out right after
    while currentReport.isNews(after: lastReport) {
      let report = currentReport
      do {
        try await account.put("map-area/watch", try JSONEncoder().encode(report))
        lastReport = report
      } catch { return }
    }
  }
}
