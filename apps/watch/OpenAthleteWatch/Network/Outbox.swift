import Foundation
import Observation

/// A recording on its way from the watch to the server
struct OutgoingWorkout: Codable, Identifiable, Equatable {
  /// Apple Health's id of the workout: sent twice, the server keeps one
  var id: UUID
  var start: Date
  var sport: String
  var name: String

  static let boundary = "openathlete-watch-recording"

  /// The form the server takes, with the file in it
  func form(tcx: String) -> Data {
    var text = ""
    // The server takes a title of up to 100 characters, and none is an error
    let title = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
    for (key, value) in [
      ("name", title.isEmpty ? "Training" : title), ("sport", sport),
      ("workoutId", id.uuidString.lowercased()),
    ] {
      text +=
        "--\(Self.boundary)\r\nContent-Disposition: form-data; name=\"\(key)\"\r\n\r\n\(value)\r\n"
    }
    text +=
      "--\(Self.boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"workout.tcx\"\r\n"
      + "Content-Type: application/vnd.garmin.tcx+xml\r\n\r\n\(tcx)\r\n--\(Self.boundary)--\r\n"
    return Data(text.utf8)
  }

  /// What becomes of it after the server's answer (0: none)
  enum Outcome { case delivered, refused, later }

  static func outcome(of status: Int) -> Outcome {
    switch status {
    case 200..<300: return .delivered
    // Not a file the server can ever read. Apple Health's copy is left.
    case 400, 413, 422: return .refused
    // No network, signed out, or a server that does not know the watch yet
    default: return .later
    }
  }
}

/// Sends finished recordings straight to the server, without Apple Health and
/// the iPhone. Each waits in a folder of its own until the server has it; the
/// system goes on sending with the wrist down and the app closed.
@Observable
final class Outbox: NSObject, URLSessionDataDelegate {
  static let shared = Outbox()
  static let sessionId = "recordings"
  /// By then the iPhone has brought it, or nobody will
  static let keepsFor: TimeInterval = 14 * 86400

  private(set) var waiting: [OutgoingWorkout] = []
  /// The newest one could not be read by the server
  private(set) var wasRefused = false

  @ObservationIgnored private let directory: URL
  @ObservationIgnored private var isSending = false
  @ObservationIgnored private var sendsAgain = false
  /// Answers since the app was started, against sending megabytes again and
  /// again to a server that does not take them
  @ObservationIgnored private var refusals: [UUID: Int] = [:]
  @ObservationIgnored private var afterEvents: [() -> Void] = []
  @ObservationIgnored private lazy var session: URLSession = {
    let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
    configuration.isDiscretionary = false
    configuration.sessionSendsLaunchEvents = true
    return URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
  }()

  init(directory: URL? = nil) {
    self.directory =
      directory
      ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Outbox", isDirectory: true)
    super.init()
    load()
  }

  private func folder(_ id: UUID) -> URL {
    directory.appendingPathComponent(id.uuidString, isDirectory: true)
  }
  private func formFile(_ id: UUID) -> URL { folder(id).appendingPathComponent("form") }

  private func load() {
    let folders =
      (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil))
      ?? []
    waiting = folders.compactMap { folder in
      guard
        let data = try? Data(contentsOf: folder.appendingPathComponent("workout.json")),
        let workout = try? JSONDecoder().decode(OutgoingWorkout.self, from: data),
        Date().timeIntervalSince(workout.start) < Self.keepsFor
      else {
        try? FileManager.default.removeItem(at: folder)
        return nil
      }
      return workout
    }
    .sorted { $0.start < $1.start }
  }

  /// Written down at once: from here on it survives the app and the watch
  func add(_ workout: OutgoingWorkout) {
    wasRefused = false
    try? FileManager.default.createDirectory(at: folder(workout.id), withIntermediateDirectories: true)
    try? JSONEncoder().encode(workout).write(
      to: folder(workout.id).appendingPathComponent("workout.json"), options: .atomic)
    if !waiting.contains(where: { $0.id == workout.id }) { waiting.append(workout) }
  }

  func remove(_ id: UUID) {
    try? FileManager.default.removeItem(at: folder(id))
    waiting.removeAll { $0.id == id }
    refusals[id] = nil
  }

  /// Sends what waits and is not on its way already
  @MainActor
  func send() async {
    guard !isSending else {
      sendsAgain = true
      return
    }
    isSending = true
    defer { isSending = false }
    repeat {
      sendsAgain = false
      await sendOnce()
    } while sendsAgain
  }

  @MainActor
  private func sendOnce() async {
    guard !waiting.isEmpty, Account.shared.isSignedIn else { return }
    let onTheirWay = Set(await session.allTasks.compactMap(\.taskDescription))
    let open = waiting.filter {
      !onTheirWay.contains($0.id.uuidString) && refusals[$0.id, default: 0] < 3
    }
    guard !open.isEmpty else { return }
    // The system sends later, with the token it is given now: a new one
    await Account.shared.refreshToday()
    for workout in open {
      guard await write(workout), var request = try? Account.shared.request("activity-import/watch-app")
      else { continue }
      request.httpMethod = "POST"
      request.setValue(
        "multipart/form-data; boundary=\(OutgoingWorkout.boundary)",
        forHTTPHeaderField: "Content-Type")
      let task = session.uploadTask(with: request, fromFile: formFile(workout.id))
      task.taskDescription = workout.id.uuidString
      task.resume()
    }
  }

  /// The form on disk, as the system reads it from there. False while Apple
  /// Health gives nothing away: the next time.
  private func write(_ workout: OutgoingWorkout) async -> Bool {
    let form = formFile(workout.id)
    if FileManager.default.fileExists(atPath: form.path) { return true }
    return await Task.detached(priority: .utility) {
      guard let file = await WorkoutReader().file(of: workout.id) else { return false }
      // Readable with the watch locked too: it is sent from the wrist or the charger
      return
        (try? workout.form(tcx: file.tcx()).write(
          to: form, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil
    }.value
  }

  // MARK: - Answers, on the main queue

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?
  ) {
    guard let id = task.taskDescription.flatMap(UUID.init(uuidString:)) else { return }
    let status = error == nil ? (task.response as? HTTPURLResponse)?.statusCode ?? 0 : 0
    answer(status, to: id)
  }

  func answer(_ status: Int, to id: UUID) {
    guard let workout = waiting.first(where: { $0.id == id }) else { return }
    switch OutgoingWorkout.outcome(of: status) {
    case .delivered:
      remove(id)
      // It has its sport and title: nothing to correct after the iPhone
      Account.shared.dropCorrection(start: workout.start)
    case .refused:
      remove(id)
      wasRefused = true
    case .later:
      guard status != 0 else { return }
      refusals[id, default: 0] += 1
      // The token ran out on the way: once more with a new one
      guard status == 401 else { return }
      Task { @MainActor in await send() }
    }
  }

  /// The system woke the app for this session: called back once all it has to
  /// tell is told
  func whenTold(_ done: @escaping () -> Void) {
    afterEvents.append(done)
    _ = session
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    let done = afterEvents
    afterEvents = []
    done.forEach { $0() }
  }
}
