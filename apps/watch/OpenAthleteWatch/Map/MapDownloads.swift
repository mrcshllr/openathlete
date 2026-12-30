import Foundation

/// A file of a map area on the server
struct MapFile: Hashable {
  enum Part: String, CaseIterable {
    case map
    case heights = "height"
  }

  var areaId: Int
  var version: String
  var part: Part

  var path: String { "map-area/\(areaId)/file/\(part.rawValue)?version=\(version)" }

  init(areaId: Int, version: String, part: Part) {
    self.areaId = areaId
    self.version = version
    self.part = part
  }

  /// A download outlives the app: its name is all that tells which file it is
  var name: String { "\(areaId)/\(version)/\(part.rawValue)" }

  init?(name: String?) {
    let parts = name?.split(separator: "/").map(String.init) ?? []
    guard parts.count == 3, let areaId = Int(parts[0]), let part = Part(rawValue: parts[2])
    else { return nil }
    self.init(areaId: areaId, version: parts[1], part: part)
  }
}

/// What becomes of a file asked for, told on the main queue
enum MapFileEvent {
  case progress(Int64)
  /// At this place only until the call returns
  case arrived(URL)
  case refused(status: Int)
  case failed(Error)
}

/// Brings the files of map areas to the watch
protocol MapLoader: AnyObject {
  var onEvent: ((MapFile, MapFileEvent) -> Void)? { get set }
  /// The files on their way, also from before the app was last closed
  func running() async -> Set<MapFile>
  func start(_ file: MapFile, _ request: URLRequest)
  func cancel(where isUnwanted: @escaping (MapFile) -> Bool)
}

/// Loads in the background: the system goes on with the wrist down and with
/// the app closed, goes on by itself after a gap in the network, and wakes the
/// app once all files are here
final class MapDownloads: NSObject, MapLoader, URLSessionDownloadDelegate {
  static let sessionId = "maps"

  var onEvent: ((MapFile, MapFileEvent) -> Void)?
  private var session: URLSession!
  private var resumeData: [MapFile: Data] = [:]
  private var waiting: [() -> Void] = []

  override init() {
    super.init()
    let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
    // Asked for by hand: not when the watch is on its charger the next time
    configuration.isDiscretionary = false
    configuration.sessionSendsLaunchEvents = true
    configuration.httpMaximumConnectionsPerHost = 2
    session = URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
  }

  func running() async -> Set<MapFile> {
    Set(await session.allTasks.filter { $0.state == .running || $0.state == .suspended }
      .compactMap { MapFile(name: $0.taskDescription) })
  }

  func start(_ file: MapFile, _ request: URLRequest) {
    let task =
      resumeData.removeValue(forKey: file).map { session.downloadTask(withResumeData: $0) }
      ?? session.downloadTask(with: request)
    task.taskDescription = file.name
    task.resume()
  }

  func cancel(where isUnwanted: @escaping (MapFile) -> Bool) {
    for file in resumeData.keys where isUnwanted(file) { resumeData[file] = nil }
    session.getAllTasks { tasks in
      for task in tasks where MapFile(name: task.taskDescription).map(isUnwanted) ?? true {
        task.cancel()
      }
    }
  }

  /// The system woke the app for this session: called back once all it has to
  /// tell is told
  func afterEvents(_ done: @escaping () -> Void) { waiting.append(done) }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    let done = waiting
    waiting = []
    done.forEach { $0() }
  }

  func urlSession(
    _ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytes: Int64,
    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64
  ) {
    guard let file = MapFile(name: downloadTask.taskDescription) else { return }
    onEvent?(file, .progress(totalBytesWritten))
  }

  func urlSession(
    _ session: URLSession, downloadTask: URLSessionDownloadTask,
    didFinishDownloadingTo location: URL
  ) {
    guard let file = MapFile(name: downloadTask.taskDescription) else { return }
    let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
    // 206 after a gap: the file holds the part before it too
    let isHere = status == 200 || status == 206
    onEvent?(file, isHere ? .arrived(location) : .refused(status: status))
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?
  ) {
    guard let error, let file = MapFile(name: task.taskDescription) else { return }
    if (error as? URLError)?.code == .cancelled { return }
    resumeData[file] = (error as? URLError)?.downloadTaskResumeData
    onEvent?(file, .failed(error))
  }
}
