import Foundation

/// A finished workout as the TCX file the server reads, written like the
/// iPhone app writes the ones of Apple Health (AppleHealthPlugin) but with
/// its laps: the steps of a planned session and the lap button.
struct WorkoutFile {
  struct Sample: Equatable {
    var start: Date
    var end: Date
    var value: Double
    /// From a sensor of the athlete, see SensorRecorder
    var isSensor = false
  }

  struct Fix {
    var time: Date
    var latitude: Double
    var longitude: Double
    var altitude: Double?
  }

  var start: Date
  var end: Date
  /// Running or Biking; TCX knows no other, the server is told the sport
  var tcxSport: String
  var lapStarts: [Date] = []
  var pauses: [DateInterval] = []
  var calories: Double?
  var route: [Fix] = []
  var heartRate: [Sample] = []
  var distance: [Sample] = []
  var power: [Sample] = []
  var cadence: [Sample] = []

  /// Points past this many are thinned out: the API takes 100,000 and 20 MB
  static let maxPoints = 50_000
  /// The API takes 1,000
  static let maxLaps = 1_000
  /// A sensor value is no longer shown on points this long after its sample ends
  static let holdSeconds: TimeInterval = 60

  /// The laps without a gap, from the start to the end of the workout
  var laps: [DateInterval] {
    var starts = [start]
    for next in lapStarts.sorted() {
      // The first lap starts with the workout, give or take a moment
      guard let last = starts.last, next.timeIntervalSince(last) >= 1,
        end.timeIntervalSince(next) >= 1, starts.count < Self.maxLaps
      else { continue }
      starts.append(next)
    }
    return zip(starts, starts.dropFirst() + [end]).map {
      DateInterval(start: $0, end: max($0, $1))
    }
  }

  private func activeTime(in lap: DateInterval) -> TimeInterval {
    let paused = pauses.reduce(0) { $0 + ($1.intersection(with: lap)?.duration ?? 0) }
    return max(0, lap.duration - paused)
  }

  /// Without points the server would show an activity without its series: the
  /// watch was locked, and Apple Health gave nothing away
  var hasPoints: Bool { !times.isEmpty }

  private var times: [Date] {
    var times =
      !route.isEmpty
      ? route.map(\.time)
      : !heartRate.isEmpty ? heartRate.map(\.start) : distance.map(\.end)
    times = times.filter { $0 >= start && $0 <= end }.sorted()
    if times.count > Self.maxPoints {
      let step = Int((Double(times.count) / Double(Self.maxPoints)).rounded(.up))
      times = stride(from: 0, to: times.count, by: step).map { times[$0] }
    }
    return times
  }

  func tcx() -> String {
    let laps = self.laps
    let route = self.route.sorted { $0.time < $1.time }
    let odometer = Odometer(distance.filter { $0.end >= start && $0.end <= end })
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]

    var tracks = [String](repeating: "", count: laps.count)
    var lap = 0
    var fix = 0
    var series = [Cursor(heartRate), Cursor(cadence), Cursor(power)]
    for time in times {
      while lap + 1 < laps.count, laps[lap + 1].start <= time { lap += 1 }
      var point = "<Trackpoint><Time>\(format.string(from: time))</Time>"
      while fix + 1 < route.count, route[fix + 1].time <= time { fix += 1 }
      if route.indices.contains(fix), abs(route[fix].time.timeIntervalSince(time)) < 1 {
        let here = route[fix]
        point +=
          "<Position><LatitudeDegrees>\(Self.round(here.latitude, 1e6))</LatitudeDegrees>"
          + "<LongitudeDegrees>\(Self.round(here.longitude, 1e6))</LongitudeDegrees></Position>"
        if let altitude = here.altitude {
          point += "<AltitudeMeters>\(Self.round(altitude, 10))</AltitudeMeters>"
        }
      }
      if let meters = odometer.meters(at: time) {
        point += "<DistanceMeters>\(Self.round(meters, 10))</DistanceMeters>"
      }
      if let bpm = series[0].value(at: time) {
        point += "<HeartRateBpm><Value>\(Int(bpm.rounded()))</Value></HeartRateBpm>"
      }
      if let rpm = series[1].value(at: time) {
        point += "<Cadence>\(Int(rpm.rounded()))</Cadence>"
      }
      if let watts = series[2].value(at: time) {
        point +=
          "<Extensions><TPX xmlns=\"http://www.garmin.com/xmlschemas/ActivityExtension/v2\">"
          + "<Watts>\(Int(watts.rounded()))</Watts></TPX></Extensions>"
      }
      tracks[lap] += point + "</Trackpoint>"
    }

    let total = laps.reduce(0) { $0 + activeTime(in: $1) }
    var xml =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
      + "<TrainingCenterDatabase xmlns=\"http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2\">"
      + "<Activities><Activity Sport=\"\(tcxSport)\"><Id>\(format.string(from: start))</Id>"
    for (index, lap) in laps.enumerated() {
      let active = activeTime(in: lap)
      xml += "<Lap StartTime=\"\(format.string(from: lap.start))\">"
      xml += "<TotalTimeSeconds>\(Self.round(active, 10))</TotalTimeSeconds>"
      if !odometer.isEmpty {
        let from = odometer.covered(by: index == 0 ? .distantPast : lap.start)
        let to = odometer.covered(by: index == laps.count - 1 ? .distantFuture : lap.end)
        xml += "<DistanceMeters>\(Self.round(to - from, 10))</DistanceMeters>"
      }
      if let calories, total > 0 {
        xml += "<Calories>\(Int((calories * active / total).rounded()))</Calories>"
      }
      if !tracks[index].isEmpty { xml += "<Track>\(tracks[index])</Track>" }
      xml += "</Lap>"
    }
    return xml + "</Activity></Activities></TrainingCenterDatabase>"
  }

  private static func round(_ value: Double, _ scale: Double) -> Double {
    (value * scale).rounded() / scale
  }

  /// The watch's own measurement stops while a strap or foot pod speaks.
  /// Should one of its values still lie beside theirs, distance would count
  /// twice: only the sensor's is kept.
  static func preferringSensors(_ samples: [Sample]) -> [Sample] {
    let sensors = samples.filter(\.isSensor)
    guard !sensors.isEmpty else { return samples }
    var next = 0
    return samples.filter { sample in
      if sample.isSensor { return true }
      let middle = sample.start.addingTimeInterval(sample.end.timeIntervalSince(sample.start) / 2)
      while next < sensors.count, sensors[next].end.addingTimeInterval(2) < middle { next += 1 }
      return next == sensors.count || sensors[next].start.addingTimeInterval(-2) > middle
    }
  }

  /// The latest value of a series, asked for with times that only go up
  private struct Cursor {
    private let samples: [Sample]
    private var index = 0

    init(_ samples: [Sample]) { self.samples = samples.sorted { $0.start < $1.start } }

    mutating func value(at time: Date) -> Double? {
      while index + 1 < samples.count, samples[index + 1].start <= time { index += 1 }
      guard samples.indices.contains(index), samples[index].start <= time,
        time.timeIntervalSince(samples[index].end) <= WorkoutFile.holdSeconds
      else { return nil }
      return samples[index].value
    }
  }

  /// The distance covered, growing through each sample from its start to its end
  private struct Odometer {
    private var marks: [(time: Date, meters: Double)] = []

    init(_ samples: [Sample]) {
      var total = 0.0
      for sample in samples.sorted(by: { $0.end < $1.end }) {
        if marks.isEmpty { marks.append((sample.start, 0)) }
        total += sample.value
        marks.append((sample.end, total))
      }
    }

    var isEmpty: Bool { marks.isEmpty }

    func meters(at time: Date) -> Double? {
      guard let first = marks.first, time >= first.time else { return nil }
      return covered(by: time)
    }

    func covered(by time: Date) -> Double {
      guard let first = marks.first, time > first.time else { return 0 }
      // The first mark after the time
      var low = 0
      var high = marks.count
      while low < high {
        let middle = (low + high) / 2
        if marks[middle].time > time { high = middle } else { low = middle + 1 }
      }
      guard low < marks.count else { return marks[marks.count - 1].meters }
      let (from, a) = marks[low - 1]
      let (to, b) = marks[low]
      let span = to.timeIntervalSince(from)
      return span > 0 ? a + (b - a) * time.timeIntervalSince(from) / span : b
    }
  }
}
