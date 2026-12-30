import Foundation
import Observation

/// The vector map on the watch: its files, whether it is chosen, and how fast
/// it draws. One region for now, 20 x 20 km around Garmisch, to try on a real
/// watch whether the map is fluid and what it costs.
@Observable
final class VectorMapStore {
  static let shared = VectorMapStore(
    directory: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("VectorMap", isDirectory: true))

  /// A file of the region: the map, the heights its shading comes from, or
  /// the list of sources
  enum Part: String, CaseIterable {
    case map = "garmisch-map.pmtiles"
    case heights = "garmisch-height.pmtiles"
    case sources = "alpen.json"
  }

  struct Source: Decodable, Hashable {
    var name: String
    var producer: String
    var license: String
  }

  private struct Info: Decodable {
    var attribution: [Source]
  }

  static let regionName = "Garmisch und Zugspitze"
  private static let server = URL(
    string: "https://github.com/mrcshllr/openathlete/releases/download/karten/")!

  /// nil until its file is here
  private(set) var map: VectorMap?
  private(set) var bytes = 0
  /// Named in full, as their licences ask
  private(set) var sources: [Source] = []
  private(set) var isLoading = false
  private(set) var problem: String?

  /// The pictures stay the choice where nothing else is set
  private(set) var isChosen: Bool

  @ObservationIgnored private let directory: URL
  @ObservationIgnored private let defaults: UserDefaults
  @ObservationIgnored private var download: Task<Void, Never>?
  private static let choiceKey = "vectorMapChosen"

  /// The map to draw; nil shows the pictures
  var active: VectorMap? { isChosen ? map : nil }

  init(directory: URL, defaults: UserDefaults = .standard) {
    self.directory = directory
    self.defaults = defaults
    isChosen = defaults.bool(forKey: Self.choiceKey)
    #if DEBUG
      // The UI tests' region
      if let path = defaults.string(forKey: "demoVectorMap") {
        map = try? VectorMap(
          map: URL(fileURLWithPath: path),
          heights: URL(fileURLWithPath: path.replacingOccurrences(of: "-map", with: "-height")))
        isChosen = true
        return
      }
    #endif
    open()
  }

  func choose(_ isChosen: Bool) {
    self.isChosen = isChosen
    defaults.set(isChosen, forKey: Self.choiceKey)
    TileStore.shared.show(active)
  }

  private func file(_ part: Part) -> URL { directory.appendingPathComponent(part.rawValue) }

  private func open() {
    let heights = file(.heights)
    let hasHeights = FileManager.default.fileExists(atPath: heights.path)
    map = try? VectorMap(map: file(.map), heights: hasHeights ? heights : nil)
    let info = (try? Data(contentsOf: file(.sources)))
      .flatMap { try? JSONDecoder().decode(Info.self, from: $0) }
    sources = info?.attribution ?? []
    bytes = Part.allCases.reduce(0) { sum, part in
      let values = try? file(part).resourceValues(forKeys: [.fileSizeKey])
      return sum + (values?.fileSize ?? 0)
    }
  }

  @MainActor
  func load() {
    guard !isLoading else { return }
    isLoading = true
    problem = nil
    download = Task { @MainActor in
      do {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // It can be loaded again: no part of the backup
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var folder = directory
        try? folder.setResourceValues(values)
        // The map last: with its file the region is complete
        for part in [Part.sources, .heights, .map] {
          let (file, response) = try await URLSession.shared.download(
            from: Self.server.appendingPathComponent(part.rawValue))
          guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw URLError(.badServerResponse)
          }
          try Task.checkCancellation()
          // Beside the old file until it is known to be a map: one in use
          // stays readable after it is replaced
          if part == .sources {
            _ = try JSONDecoder().decode(Info.self, from: Data(contentsOf: file))
          } else {
            _ = try PMTiles(file)
          }
          let target = self.file(part)
          try? FileManager.default.removeItem(at: target)
          try FileManager.default.moveItem(at: file, to: target)
        }
        open()
        // Loaded to be looked at
        choose(true)
      } catch {
        if !Task.isCancelled { problem = "Karte: \(error.localizedDescription)" }
      }
      isLoading = false
    }
  }

  @MainActor
  func remove() {
    download?.cancel()
    try? FileManager.default.removeItem(at: directory)
    map = nil
    sources = []
    bytes = 0
    choose(false)
  }
}
