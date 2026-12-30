import Foundation
import Observation

/// The avalanche bulletins on the watch: for the regions of the maps on it, to
/// lay over them and to read. All on the main thread.
@Observable
final class AvalancheStore {
  static let shared = AvalancheStore(
    directory: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Avalanche", isDirectory: true))

  private(set) var report: AvalancheReport?
  /// When the server was last asked with success
  private(set) var checkedAt: Date?
  private(set) var problem: String?
  /// For the map, as of the last `layer(at:)`
  @ObservationIgnored private var layer: AvalancheLayer?
  @ObservationIgnored private var isRefreshing = false
  @ObservationIgnored private var lastTry = Date.distantPast
  @ObservationIgnored private let file: URL
  @ObservationIgnored private var isDemo = false

  /// A bulletin can be replaced during its day
  private static let refreshAfter: TimeInterval = 15 * 60

  init(directory: URL) {
    file = directory.appendingPathComponent("bulletins.json")
    #if DEBUG
      if let path = UserDefaults.standard.string(forKey: "demoAvalanche") {
        isDemo = true
        report = (try? Data(contentsOf: URL(fileURLWithPath: path)))
          .flatMap { try? AvalancheReport.read(Self.demo($0)) }
        checkedAt = Date()
        return
      }
    #endif
    // The file's date is that of the answer
    if let data = try? Data(contentsOf: file) { report = try? AvalancheReport.read(data) }
    if report != nil {
      checkedAt =
        (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date
    }
  }

  /// What may be drawn now. The same as before while nothing changed, so the
  /// map keeps its pictures.
  func layer(at date: Date = Date()) -> AvalancheLayer {
    let new = AvalancheLayer(report ?? .empty, at: date)
    if let layer, layer == new { return layer }
    layer = new
    return new
  }

  /// Asks again only after a while
  @MainActor
  func refreshIfOld() async {
    guard Date().timeIntervalSince(lastTry) > Self.refreshAfter else { return }
    await refresh()
  }

  @MainActor
  func refresh(_ account: Account = .shared) async {
    guard !isDemo, !isRefreshing, account.isSignedIn else { return }
    isRefreshing = true
    lastTry = Date()
    defer { isRefreshing = false }
    do {
      // The server does not know the region from before areas could be chosen
      let trial = VectorMapStore.shared.trialBounds.map {
        "?bbox=\($0.west),\($0.south),\($0.east),\($0.north)"
      }
      let data = try await account.load("avalanche-bulletin" + (trial ?? ""))
      take(data)
    } catch is CancellationError {
    } catch let error as URLError where error.code == .cancelled {
    } catch ServerError.status(404) {
      problem = "Dein Server kennt noch keine Lageberichte. Bringe ihn auf den neuesten Stand."
    } catch {
      problem = "Lagebericht nicht geladen: \(error.localizedDescription)"
    }
  }

  func take(_ data: Data, at date: Date = Date()) {
    do {
      let new = try AvalancheReport.read(data)
      problem = new.incomplete ? "Ein Warndienst antwortet nicht. Es kann neuere Berichte geben." : nil
      if new != report { report = new }
      checkedAt = date
      try FileManager.default.createDirectory(
        at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try data.write(to: file, options: .atomic)
    } catch {
      problem = "Lagebericht nicht lesbar: \(error.localizedDescription)"
    }
  }

  #if DEBUG
    /// The UI tests' bulletins are for days counted from today: `{day-1}`
    private static func demo(_ data: Data) -> Data {
      var text = String(decoding: data, as: UTF8.self)
      let days = UserDefaults.standard.integer(forKey: "demoAvalancheAge")
      let format = DateFormatter()
      format.locale = Locale(identifier: "en_US_POSIX")
      format.timeZone = TimeZone(identifier: "UTC")
      format.dateFormat = "yyyy-MM-dd"
      for day in -9...2 {
        let date = Date().addingTimeInterval(Double(day - days) * 86_400)
        text = text.replacingOccurrences(of: "{day\(day)}", with: format.string(from: date))
      }
      return Data(text.utf8)
    }
  #endif
}

extension AvalancheReport {
  static let empty = AvalancheReport(regions: [], bulletins: [], incomplete: false)
}
