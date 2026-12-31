import CoreLocation
import Foundation

/// A fix of the track, with the altitude it is saved with
struct TrackPoint: Codable, Equatable {
  var latitude: Double
  var longitude: Double
  var altitude: Double
  var horizontalAccuracy: Double
  var verticalAccuracy: Double
  var course: Double
  var speed: Double
  /// Seconds since 1970
  var time: Double

  init(_ location: CLLocation) {
    latitude = location.coordinate.latitude
    longitude = location.coordinate.longitude
    altitude = location.altitude
    horizontalAccuracy = location.horizontalAccuracy
    verticalAccuracy = location.verticalAccuracy
    course = location.course
    speed = location.speed
    time = location.timestamp.timeIntervalSince1970
  }

  var date: Date { Date(timeIntervalSince1970: time) }

  var location: CLLocation {
    CLLocation(
      coordinate: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
      altitude: altitude, horizontalAccuracy: horizontalAccuracy,
      verticalAccuracy: verticalAccuracy, course: course, speed: speed, timestamp: date)
  }

  // On disk eight numbers of eight bytes: one second is one short write, and
  // a file cut off in the middle of a point loses only that point
  static let size = 64

  var data: Data {
    var data = Data(capacity: Self.size)
    for value in [
      latitude, longitude, altitude, horizontalAccuracy, verticalAccuracy, course, speed, time,
    ] {
      withUnsafeBytes(of: value.bitPattern.littleEndian) { data.append(contentsOf: $0) }
    }
    return data
  }

  private init(_ values: [Double]) {
    latitude = values[0]
    longitude = values[1]
    altitude = values[2]
    horizontalAccuracy = values[3]
    verticalAccuracy = values[4]
    course = values[5]
    speed = values[6]
    time = values[7]
  }

  static func points(_ data: Data) -> [TrackPoint] {
    let bytes = [UInt8](data)
    return (0..<bytes.count / size).compactMap { index in
      let values = (0..<8).map { field in
        let start = index * size + field * 8
        return Double(
          bitPattern: (0..<8).reduce(UInt64(0)) { $0 | UInt64(bytes[start + $1]) << (8 * $1) })
      }
      return values.allSatisfy(\.isFinite) ? TrackPoint(values) : nil
    }
  }
}

/// The active time, kept beside Apple Health's own: after a recovery that one
/// counts the pauses as well (developer.apple.com/forums/thread/764691)
struct ActiveClock: Codable, Equatable {
  struct Pause: Codable, Equatable {
    var start: Date
    var end: Date?
  }

  let start: Date
  private(set) var pauses: [Pause] = []

  init(start: Date) { self.start = start }

  var isPaused: Bool { pauses.last.map { $0.end == nil } ?? false }

  mutating func pause(at date: Date) {
    guard !isPaused else { return }
    pauses.append(Pause(start: max(date, pauses.last?.end ?? start), end: nil))
  }

  mutating func resume(at date: Date) {
    guard isPaused, let last = pauses.indices.last else { return }
    pauses[last].end = max(date, pauses[last].start)
  }

  func activeTime(at date: Date) -> TimeInterval {
    let paused = pauses.reduce(0) {
      $0 + max(0, min($1.end ?? date, date).timeIntervalSince($1.start))
    }
    return max(0, date.timeIntervalSince(start) - paused)
  }
}

/// What a recording starts with and keeps to its end
struct RecordingSetup: Codable {
  var start: Date
  var sport: Sport
  var settings: SportSettings
  var profile: AthleteProfile
  var session: PlannedSession?
  var route: WatchRoute?
}

/// How far it has come, written down every few seconds
struct RecordingState: Codable {
  var savedAt: Date
  var clock: ActiveClock
  var lapStart: Date
  var laps: [DateInterval]
  var metrics: MetricsEngine
  var runner: IntervalRunner.State?
  var follower: RouteFollower.State?
  var barometer: Barometer
  var altitudeLevel: AltitudeLevel
  /// Both missing from a recording an older version began
  var pressure: PressureTrend?
  var weatherWatch: WeatherWatch?
}

/// A recording found on the watch that nobody ended
struct StoredRecording: Identifiable {
  var file: RecordingFile
  var setup: RecordingSetup
  /// Nil when it cannot be read: the track alone is still worth saving
  var state: RecordingState?
  var track: [TrackPoint]

  var id: Date { setup.start }

  /// The last moment known of it
  var end: Date {
    max(state?.savedAt ?? setup.start, track.last?.date ?? setup.start)
  }

  var clock: ActiveClock { state?.clock ?? ActiveClock(start: setup.start) }
  var activeTime: TimeInterval { clock.activeTime(at: end) }
  var distance: Double { state?.metrics.totalDistance ?? 0 }
}

/// The recordings on the watch, a folder for each until it is in Apple
/// Health. Usually none, during a recording one; more only after a crash.
struct RecordingStore {
  static let shared = RecordingStore()

  let directory: URL

  init(directory: URL? = nil) {
    self.directory =
      directory
      ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Recordings", isDirectory: true)
  }

  private var folders: [URL] {
    (try? FileManager.default.contentsOfDirectory(
      at: directory, includingPropertiesForKeys: nil)) ?? []
  }

  var isEmpty: Bool { folders.isEmpty }

  func begin(_ setup: RecordingSetup) -> RecordingFile {
    let name = String(Int(setup.start.timeIntervalSince1970 * 1000))
    let file = RecordingFile(directory.appendingPathComponent(name, isDirectory: true))
    file.begin(setup)
    return file
  }

  /// The newest first. Without its setup a recording is of no use and removed.
  func recordings() -> [StoredRecording] {
    folders.compactMap { folder in
      let file = RecordingFile(folder)
      guard let recording = file.read() else {
        file.delete()
        return nil
      }
      return recording
    }
    .sorted { $0.setup.start > $1.setup.start }
  }
}

/// The files of one recording. Written on a queue of its own, not on the
/// thread that draws.
final class RecordingFile {
  private let folder: URL
  private let queue = DispatchQueue(label: "recording", qos: .utility)
  private var track: FileHandle?

  init(_ folder: URL) { self.folder = folder }

  private var setupFile: URL { folder.appendingPathComponent("setup.plist") }
  private var stateFile: URL { folder.appendingPathComponent("state.plist") }
  private var trackFile: URL { folder.appendingPathComponent("track.bin") }

  // A property list: JSON has no infinity, which the metrics count with
  private static func encode<T: Encodable>(_ value: T) -> Data? {
    let encoder = PropertyListEncoder()
    encoder.outputFormat = .binary
    return try? encoder.encode(value)
  }

  private static func decode<T: Decodable>(_ type: T.Type, _ file: URL) -> T? {
    (try? Data(contentsOf: file)).flatMap { try? PropertyListDecoder().decode(type, from: $0) }
  }

  func begin(_ setup: RecordingSetup) {
    let data = Self.encode(setup)
    // Before anything looks for recordings: one without a setup is removed
    queue.sync {
      try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try? data?.write(to: setupFile, options: .atomic)
    }
  }

  func append(_ point: TrackPoint) {
    let data = point.data
    queue.async { [self] in
      openTrack()
      try? track?.write(contentsOf: data)
    }
  }

  private func openTrack() {
    guard track == nil else { return }
    if !FileManager.default.fileExists(atPath: trackFile.path) {
      FileManager.default.createFile(atPath: trackFile.path, contents: nil)
    }
    track = try? FileHandle(forUpdating: trackFile)
    // A point cut off by the crash would shift all those behind it
    if let end = try? track?.seekToEnd() {
      let whole = end - end % UInt64(TrackPoint.size)
      if whole != end { try? track?.truncate(atOffset: whole) }
    }
  }

  func save(_ state: RecordingState) {
    guard let data = Self.encode(state) else { return }
    queue.async { [self] in
      try? data.write(to: stateFile, options: .atomic)
      // Out of the memory of the system too: it may be the watch that stops
      try? track?.synchronize()
    }
  }

  func read() -> StoredRecording? {
    queue.sync {
      guard let setup = Self.decode(RecordingSetup.self, setupFile) else { return nil }
      return StoredRecording(
        file: self, setup: setup, state: Self.decode(RecordingState.self, stateFile),
        track: TrackPoint.points((try? Data(contentsOf: trackFile)) ?? Data()))
    }
  }

  /// At once: a recording saved or thrown away must not be offered again
  func delete() {
    queue.sync {
      try? track?.close()
      track = nil
      try? FileManager.default.removeItem(at: folder)
    }
  }
}
