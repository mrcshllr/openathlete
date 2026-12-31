import Foundation

/// What the graphic fields draw beyond the last 5 minutes (MetricsSnapshot's
/// `trend`). Each list is short however long the recording gets: the snapshot
/// is copied every second.
struct GraphicHistory: Codable {
  /// The last minute, a point a second
  var minute: [TrendPoint] = []
  /// The last hour, a point every 15 s
  var hour: [TrendPoint] = []
  /// The whole recording, evenly spaced
  var whole: [TrendPoint] = []
  /// Seconds for each of the last kilometers, the latest last
  var kilometers: [Double] = []
  /// How many kilometers are complete
  var kilometerCount = 0
  /// Metres an hour climbed in each of the last minutes, the latest last
  var climbRates: [Double] = []
  /// The highest average over each of `powerSpans` today; nil until it lasted
  /// that long
  var bestPower: [Double?] = Array(repeating: nil, count: powerSpans.count)
  /// How far the last lap was after as much time as the current one has taken
  var lastLapDistance: Double?

  static let powerSpans = [5, 60, 300, 1200]
  static let shownKilometers = 8
  static let shownMinutes = 10

  /// How much the pace a heartbeat fell from the first half of the recording
  /// to the second, percent. Graded pace, so that a hill in one of the halves
  /// does not count. Nil for the first 10 minutes, too short to tell.
  var decoupling: Double? {
    let points = whole.compactMap { point -> Double? in
      guard let speed = point.gradeAdjustedSpeed ?? point.speed, speed > 0.5,
        let heartRate = point.heartRate, heartRate > 0
      else { return nil }
      return speed / heartRate
    }
    guard points.count >= 40 else { return nil }
    let half = points.count / 2
    let first = points.prefix(half).reduce(0, +) / Double(half)
    let second = points.suffix(half).reduce(0, +) / Double(half)
    return first > 0 ? (first - second) / first * 100 : nil
  }
}

/// Fills the history, second by second
struct GraphicRecorder: Codable {
  private(set) var history = GraphicHistory()

  private var nextHour: TimeInterval = 0
  private var nextWhole: TimeInterval = 0
  private var wholeStep: TimeInterval = 15
  private var kilometerStart: TimeInterval = 0
  private var nextMinute: TimeInterval = 60
  private var minuteAscent = 0.0
  private var lap = Trace()
  private var lastLap: Trace?
  /// Running sums of the watts, one a second. After a restart of the app the
  /// windows begin anew: the seconds between are not known.
  private var wattSums: [Double] = [0]

  private enum CodingKeys: String, CodingKey {
    case history, nextHour, nextWhole, wholeStep, kilometerStart, nextMinute, minuteAscent
    case lap, lastLap
  }

  private static let wholePoints = 160

  /// The metres of a lap at even times, few enough for a lap of hours
  private struct Trace: Codable {
    var step: TimeInterval = 5
    var metres: [Double] = [0]

    mutating func add(_ distance: Double, at time: TimeInterval) {
      guard time >= step * Double(metres.count) else { return }
      metres.append(distance)
      if metres.count > 400 {
        metres = metres.enumerated().filter { $0.offset % 2 == 0 }.map(\.element)
        step *= 2
      }
    }

    /// The end of the lap is as far as it got
    func distance(at time: TimeInterval) -> Double {
      let place = max(0, time / step)
      let index = Int(place)
      guard index < metres.count - 1 else { return metres.last ?? 0 }
      return metres[index] + (metres[index + 1] - metres[index]) * (place - Double(index))
    }
  }

  mutating func add(
    _ point: TrendPoint, watts: Double?, seconds: TimeInterval, activeTime: TimeInterval,
    distance: Double, ascent: Double, lapTime: TimeInterval, lapDistance: Double
  ) {
    history.minute.append(point)
    if history.minute.count > 60 { history.minute.removeFirst() }
    if activeTime >= nextHour {
      nextHour = activeTime + 15
      history.hour.append(point)
      if history.hour.count > 240 { history.hour.removeFirst() }
    }
    if activeTime >= nextWhole {
      history.whole.append(point)
      // Full: every second point goes, and the next ones come half as often
      if history.whole.count >= Self.wholePoints {
        history.whole = history.whole.enumerated().filter { $0.offset % 2 == 0 }.map(\.element)
        wholeStep *= 2
      }
      nextWhole = activeTime + wholeStep
    }
    if distance >= Double(history.kilometerCount + 1) * 1000 {
      history.kilometerCount = Int(distance / 1000)
      history.kilometers.append(activeTime - kilometerStart)
      if history.kilometers.count > GraphicHistory.shownKilometers {
        history.kilometers.removeFirst()
      }
      kilometerStart = activeTime
    }
    if activeTime >= nextMinute {
      let time = activeTime - nextMinute + 60
      history.climbRates.append((ascent - minuteAscent) / time * 3600)
      if history.climbRates.count > GraphicHistory.shownMinutes {
        history.climbRates.removeFirst()
      }
      minuteAscent = ascent
      nextMinute = activeTime + 60
    }
    lap.add(lapDistance, at: lapTime)
    history.lastLapDistance = lastLap?.distance(at: lapTime)
    if let watts { addPower(watts, seconds: seconds) }
  }

  private mutating func addPower(_ watts: Double, seconds: TimeInterval) {
    let longest = GraphicHistory.powerSpans.max() ?? 0
    for _ in 0..<max(1, min(10, Int(seconds.rounded()))) {
      wattSums.append(wattSums[wattSums.count - 1] + watts)
    }
    if wattSums.count > longest + 1 { wattSums.removeFirst(wattSums.count - longest - 1) }
    let last = wattSums.count - 1
    for (index, span) in GraphicHistory.powerSpans.enumerated() where last >= span {
      let average = (wattSums[last] - wattSums[last - span]) / Double(span)
      history.bestPower[index] = max(history.bestPower[index] ?? 0, average)
    }
  }

  mutating func newLap(distance: Double, time: TimeInterval) {
    lap.metres.append(distance)
    lastLap = lap
    lap = Trace()
    history.lastLapDistance = 0
  }
}

/// A target to stay within, and the scale around it for a straight band
struct TargetBand: Codable, Equatable {
  var low: Double
  var high: Double

  /// The target takes a quarter of the band
  func position(_ value: Double) -> Double {
    let width = max(high - low, 0.0001)
    let from = low - 1.5 * width
    return max(0, min(1, (value - from) / (4 * width)))
  }

  /// The values at the band's ends
  var ends: (low: Double, high: Double) {
    let width = high - low
    return (low - 1.5 * width, high + 1.5 * width)
  }

  func status(_ value: Double) -> TargetStatus {
    value < low ? .below : value > high ? .above : .inRange
  }
}

/// What a planned session or a route asks for
struct RecordingGoals: Codable, Equatable {
  var distance: Double?
  var time: Double?
  var ascent: Double?

  enum Kind { case distance, time, ascent }

  var isEmpty: Bool { [distance, time, ascent].allSatisfy { ($0 ?? 0) <= 0 } }

  func parts(_ m: MetricsSnapshot) -> [(kind: Kind, done: Double, goal: Double)] {
    var parts: [(kind: Kind, done: Double, goal: Double)] = []
    if let distance, distance > 0 { parts.append((.distance, m.distance, distance)) }
    if let time, time > 0 { parts.append((.time, m.activeTime, time)) }
    if let ascent, ascent > 0 { parts.append((.ascent, m.ascent, ascent)) }
    return parts
  }
}

/// The whole route in small: its heights and its waypoints
struct RouteOverview: Codable {
  struct Mark: Codable {
    var name: String
    var distance: Double
  }
  var total: Double
  var ascent: Double
  /// Evenly spaced
  var line: [Double]
  var marks: [Mark]
}

extension MetricsSnapshot {
  /// Metres ahead of the last lap at the same time; negative is behind
  var lapGap: Double? { history?.lastLapDistance.map { lap.distance - $0 } }

  /// The points of the last minutes, 0 for the whole recording, and how many
  /// there are once the time is full
  func series(minutes: Int) -> (points: [TrendPoint], capacity: Int) {
    let history = self.history ?? GraphicHistory()
    switch minutes {
    case 0: return (history.whole, max(2, history.whole.count))
    case 1: return (history.minute, 60)
    case 15: return (Array(history.hour.suffix(60)), 60)
    case 60: return (history.hour, 240)
    default: return (trend, 60)
    }
  }
}
