import Foundation

/// A range a step asks to hold. Speeds in m/s for pace and speed.
struct StepTarget: Codable, Hashable {
  enum Kind: String, Codable { case heartRate, power, pace, speed, cadence }
  var kind: Kind
  var low: Double
  var high: Double

  var unit: String {
    switch kind {
    case .heartRate: return "bpm"
    case .power: return "W"
    case .pace: return "/km"
    case .speed: return "km/h"
    case .cadence: return "/min"
    }
  }

  var rangeText: String {
    switch kind {
    case .pace:
      // The faster pace first reads oddly: slow to fast, as on Garmin
      return "\(Format.pace(low))–\(Format.pace(high))"
    case .speed:
      return "\(Format.speed(low))–\(Format.speed(high))"
    default:
      return "\(Int(low.rounded()))–\(Int(high.rounded()))"
    }
  }

  /// The measure held against the target, named as its data field
  var label: String {
    switch kind {
    case .heartRate: return DataField.heartRate.label
    case .power: return DataField.power3s.label
    case .pace: return DataField.gradeAdjustedPace.label
    case .speed: return DataField.speed.label
    case .cadence: return DataField.cadence.label
    }
  }

  /// Its average over the step, which is a lap
  var averageField: DataField {
    switch kind {
    case .heartRate: return .lapHeartRate
    case .power: return .lapPower
    case .pace: return .lapNormalizedGradedPace
    case .speed: return .lapSpeed
    case .cadence: return .averageCadence
    }
  }

  /// The target's part of the bar, the two sides share the rest
  static let barTarget = 0.4

  /// Where a value stands on the bar, 0...1: the target in the middle, and a
  /// fifth of the limits on either side of it
  func position(_ value: Double) -> Double {
    let side = (1 - Self.barTarget) / 2
    if value < low { return side * max(0, 1 - (low - value) / (low * 0.2)) }
    if value > high { return 1 - side * max(0, 1 - (value - high) / (high * 0.2)) }
    guard high > low else { return 0.5 }
    return side + Self.barTarget * (value - low) / (high - low)
  }

  func format(_ value: Double?) -> String {
    switch kind {
    case .pace: return Format.pace(value)
    case .speed: return Format.speed(value)
    default: return Format.integer(value)
    }
  }

  /// What to do, in a word: the colour is never the only signal
  func advice(_ status: TargetStatus?) -> String {
    switch (status, kind) {
    case (.inRange?, _): return "im Ziel"
    case (.below?, .heartRate), (.below?, .power): return "steigern"
    case (.above?, .heartRate), (.above?, .power): return "zurücknehmen"
    case (.below?, _): return "schneller"
    case (.above?, _): return "langsamer"
    case (nil, _): return ""
    }
  }

  /// The ends of the bar, easy side first: the slow pace for a pace target
  var lowText: String { format(low) }
  var highText: String { format(high) }

  /// Below means too easy: too slow, too low a pulse or power
  func status(_ value: Double?) -> TargetStatus? {
    guard let value, value > 0 else { return nil }
    if value < low { return .below }
    if value > high { return .above }
    return .inRange
  }
}

/// One step as the watch runs it: repeats unrolled
struct RunStep: Codable, Hashable {
  enum Duration: Codable, Hashable {
    case time(TimeInterval)
    case distance(Double)
    case calories(Double)
    case heartRateBelow(Double)
    case heartRateAbove(Double)
    /// Until the lap button: Garmin's OPEN, the server's LAP_BUTTON and OPEN
    case lapButton
  }

  var intensity: String
  var title: String
  var note: String
  var duration: Duration
  var target: StepTarget?
  /// A target the watch cannot measure against (a % of an unset reference)
  var targetNote: String?
  /// "2/5" inside a repeat
  var repeatLabel: String?

  /// "Belastung 2/6"
  var numberedTitle: String { repeatLabel.map { "\(title) \($0)" } ?? title }

  var isRecovery: Bool { intensity == "REST" || intensity == "RECOVERY" }

  /// Its length in words, or what ends it
  var durationText: String {
    switch duration {
    case .time(let seconds): return Format.duration(seconds)
    case .distance(let meters):
      let value = Format.distance(meters)
      return "\(value.text) \(value.unit)"
    case .calories(let kcal): return "\(Int(kcal)) kcal"
    case .heartRateBelow(let bpm): return "bis Puls < \(Int(bpm))"
    case .heartRateAbove(let bpm): return "bis Puls > \(Int(bpm))"
    case .lapButton: return "bis Rundentaste"
    }
  }

  static func intensityTitle(_ intensity: String) -> String {
    switch intensity {
    case "WARMUP": return "Aufwärmen"
    case "COOLDOWN": return "Auslaufen"
    case "REST", "RECOVERY": return "Erholung"
    case "ACTIVE", "INTERVAL": return "Belastung"
    default: return "Training"
    }
  }

  /// Steps of the server, with repeats unrolled and targets resolved
  static func flatten(_ steps: [PlannedStep], profile: AthleteProfile?) -> [RunStep] {
    var result: [RunStep] = []
    for planned in steps {
      switch planned {
      case .step(let step):
        result.append(RunStep(step, profile: profile, repeatLabel: nil))
      case .repeatBlock(let count, let children):
        for round in 1...max(1, count) {
          for child in flatten(children, profile: profile) {
            var copy = child
            copy.repeatLabel = copy.repeatLabel ?? "\(round)/\(count)"
            result.append(copy)
          }
        }
      }
    }
    return result
  }

  init(_ step: PlannedStep.Step, profile: AthleteProfile?, repeatLabel: String?) {
    intensity = step.intensity
    title = Self.intensityTitle(step.intensity)
    note = step.description
    self.repeatLabel = repeatLabel
    let value = step.durationValue ?? 0
    if value <= 0 {
      duration = .lapButton
    } else {
      switch step.durationType {
      case "TIME", "FIXED_REST": duration = .time(value)
      case "DISTANCE": duration = .distance(value)
      case "CALORIES": duration = .calories(value)
      case "HR_LESS_THAN": duration = .heartRateBelow(value)
      case "HR_GREATER_THAN": duration = .heartRateAbove(value)
      default: duration = .lapButton
      }
    }
    (target, targetNote) = Self.target(step, profile: profile)
  }

  private static func target(_ step: PlannedStep.Step, profile: AthleteProfile?) -> (
    StepTarget?, String?
  ) {
    guard let type = step.targetType, var low = step.targetValueLow,
      var high = step.targetValueHigh
    else { return (nil, nil) }
    if step.targetValueType == "PERCENT" {
      // A % of the athlete's own reference, which the server did not have
      let reference = type == "POWER" ? profile?.ftp : profile?.heartRateMax
      guard let reference, reference > 0 else {
        let name = type == "POWER" ? "FTP" : "HFmax"
        return (nil, "\(Int(low))–\(Int(high)) % \(name)")
      }
      low = low / 100 * reference
      high = high / 100 * reference
    }
    let kind: StepTarget.Kind
    switch type {
    case "HEART_RATE": kind = .heartRate
    case "POWER": kind = .power
    case "PACE": kind = .pace
    case "SPEED": kind = .speed
    case "CADENCE": kind = .cadence
    default: return (nil, nil)
    }
    return (StepTarget(kind: kind, low: min(low, high), high: max(low, high)), nil)
  }
}

/// What the interval page and the step fields show
struct IntervalStatus {
  var step: RunStep
  var index: Int
  var count: Int
  var remainingText: String
  var remainingUnit: String
  /// 0 to 1 through a step of fixed length
  var progress: Double?
  var target: StepTarget?
  var status: TargetStatus?
  /// The measure now, m/s for pace and speed
  var value: Double?
  var currentText: String?
  var next: RunStep?
  var finished: Bool
}

/// How a finished step went: its average and the share of time on target
struct StepResult: Codable, Identifiable {
  var id: Int
  var step: RunStep
  var duration: TimeInterval
  /// The target's measure over the step (m/s for pace and speed)
  var average: Double?
  /// 0 to 1; nil for a step without a target
  var inTarget: Double?

  var averageText: String {
    guard let target = step.target else { return "--" }
    return target.format(average)
  }

  /// Garmin's weighting: the work counts fully, warm-up and recovery half,
  /// the cool-down not at all
  var weight: Double {
    switch step.intensity {
    case "COOLDOWN": return 0
    case "WARMUP", "REST", "RECOVERY": return 0.5
    default: return 1
    }
  }

  /// The share of the session spent on target, weighted by step and length
  static func score(_ results: [StepResult]) -> Double? {
    let rated = results.filter { $0.inTarget != nil && $0.weight > 0 && $0.duration > 0 }
    let total = rated.reduce(0) { $0 + $1.weight * $1.duration }
    guard total > 0 else { return nil }
    return rated.reduce(0) { $0 + ($1.inTarget ?? 0) * $1.weight * $1.duration } / total
  }
}

/// Runs a planned session step by step, by time, distance, energy, pulse or
/// lap button, and says when to change steps.
final class IntervalRunner {
  enum Event: Equatable { case none, countdown(Int), advanced, finished }

  let session: PlannedSession
  let steps: [RunStep]
  private(set) var index = 0
  private(set) var finished = false

  private var startTime: TimeInterval = 0
  private var startDistance: Double = 0
  private var startCalories: Double = 0
  private var lastCountdown: Int?

  // The current step's figures, for its result
  private var measuredSeconds: Double = 0
  private var inTargetSeconds: Double = 0
  private var valueSum: Double = 0
  private(set) var results: [StepResult] = []

  /// Where the step before a change stood, to take the change back
  fileprivate struct Mark: Codable {
    var index: Int
    var startTime: TimeInterval
    var startDistance: Double
    var startCalories: Double
    var measuredSeconds: Double
    var inTargetSeconds: Double
    var valueSum: Double
    var results: Int
  }
  private var marks: [Mark] = []

  init(session: PlannedSession, profile: AthleteProfile?) {
    self.session = session
    self.steps = RunStep.flatten(session.steps, profile: profile)
    finished = steps.isEmpty
  }

  // MARK: - After a restart of the app

  struct State: Codable {
    var index: Int
    var finished: Bool
    var results: [StepResult]
    /// Where the current step began, and its figures so far
    fileprivate var current: Mark
    fileprivate var marks: [Mark]
  }

  var state: State {
    State(
      index: index, finished: finished, results: results, current: currentMark, marks: marks)
  }

  func restore(_ state: State) {
    guard state.finished || steps.indices.contains(state.index) else { return }
    index = state.index
    finished = state.finished
    results = state.results
    marks = state.marks
    startTime = state.current.startTime
    startDistance = state.current.startDistance
    startCalories = state.current.startCalories
    measuredSeconds = state.current.measuredSeconds
    inTargetSeconds = state.current.inTargetSeconds
    valueSum = state.current.valueSum
  }

  var current: RunStep? { finished ? nil : steps[safe: index] }

  func begin(activeTime: TimeInterval, distance: Double, calories: Double) {
    startTime = activeTime
    startDistance = distance
    startCalories = calories
    lastCountdown = nil
    measuredSeconds = 0
    inTargetSeconds = 0
    valueSum = 0
  }

  /// Counts a second of the current step against its target
  private func measure(_ step: RunStep, metrics: MetricsEngine) {
    guard let target = step.target, let value = metrics.targetValue(for: target.kind), value > 0
    else { return }
    measuredSeconds += 1
    valueSum += value
    if target.status(value) == .inRange { inTargetSeconds += 1 }
  }

  /// The result of the step that just ended
  private func close(_ step: RunStep, activeTime: TimeInterval) -> StepResult {
    let result = StepResult(
      id: results.count, step: step, duration: max(0, activeTime - startTime),
      average: measuredSeconds > 0 ? valueSum / measuredSeconds : nil,
      inTarget: step.target != nil && measuredSeconds > 0 ? inTargetSeconds / measuredSeconds : nil)
    results.append(result)
    return result
  }

  var lastResult: StepResult? { results.last }

  /// Checks the current step; the caller closes the lap on `advanced`
  func tick(activeTime: TimeInterval, metrics: MetricsEngine) -> Event {
    guard let step = current else { return .none }
    measure(step, metrics: metrics)
    switch step.duration {
    case .time(let seconds):
      let left = Int((seconds - (activeTime - startTime)).rounded(.up))
      if left <= 0 { return advance(activeTime: activeTime, metrics: metrics) }
      if left <= 3, left != lastCountdown {
        lastCountdown = left
        return .countdown(left)
      }
    case .distance(let meters):
      if metrics.totalDistance - startDistance >= meters {
        return advance(activeTime: activeTime, metrics: metrics)
      }
    case .calories(let kcal):
      if metrics.calories - startCalories >= kcal {
        return advance(activeTime: activeTime, metrics: metrics)
      }
    case .heartRateBelow(let bpm):
      if let hr = metrics.currentHeartRate, hr < bpm, activeTime - startTime > 10 {
        return advance(activeTime: activeTime, metrics: metrics)
      }
    case .heartRateAbove(let bpm):
      if let hr = metrics.currentHeartRate, hr > bpm {
        return advance(activeTime: activeTime, metrics: metrics)
      }
    case .lapButton:
      break
    }
    return .none
  }

  /// The lap button, or a step that is done
  @discardableResult
  func advance(activeTime: TimeInterval, metrics: MetricsEngine) -> Event {
    guard !finished, let step = current else { return .none }
    mark()
    _ = close(step, activeTime: activeTime)
    index += 1
    if index >= steps.count {
      finished = true
      return .finished
    }
    begin(activeTime: activeTime, distance: metrics.totalDistance, calories: metrics.calories)
    return .advanced
  }

  private var currentMark: Mark {
    Mark(
      index: index, startTime: startTime, startDistance: startDistance,
      startCalories: startCalories, measuredSeconds: measuredSeconds,
      inTargetSeconds: inTargetSeconds, valueSum: valueSum, results: results.count)
  }

  private func mark() { marks.append(currentMark) }

  /// Any step of the session, before or after the current one; also once all
  /// of them are done
  @discardableResult
  func jump(to target: Int, activeTime: TimeInterval, metrics: MetricsEngine) -> Bool {
    guard steps.indices.contains(target), finished || target != index else { return false }
    if let step = current {
      mark()
      _ = close(step, activeTime: activeTime)
    }
    index = target
    finished = false
    begin(activeTime: activeTime, distance: metrics.totalDistance, calories: metrics.calories)
    return true
  }

  var canGoBack: Bool { !marks.isEmpty }

  /// Back to the step before the last change. Left early, by the button, it
  /// goes on where it was, as if the button had not been pressed; at its end
  /// already, it starts anew.
  @discardableResult
  func back(activeTime: TimeInterval, metrics: MetricsEngine) -> Bool {
    guard let last = marks.popLast(), let step = steps[safe: last.index] else { return false }
    index = last.index
    finished = false
    let isOver: Bool
    switch step.duration {
    case .time(let seconds): isOver = activeTime - last.startTime >= seconds
    case .distance(let meters): isOver = metrics.totalDistance - last.startDistance >= meters
    case .calories(let kcal): isOver = metrics.calories - last.startCalories >= kcal
    case .heartRateBelow, .heartRateAbove: isOver = true
    case .lapButton: isOver = false
    }
    if isOver {
      begin(activeTime: activeTime, distance: metrics.totalDistance, calories: metrics.calories)
      return true
    }
    startTime = last.startTime
    startDistance = last.startDistance
    startCalories = last.startCalories
    measuredSeconds = last.measuredSeconds
    inTargetSeconds = last.inTargetSeconds
    valueSum = last.valueSum
    lastCountdown = nil
    // Its result was not the end of it
    results.removeLast(max(0, results.count - last.results))
    return true
  }

  /// The end of the recording inside a step: what was done of it counts in
  /// the results too
  func end(activeTime: TimeInterval) {
    guard let step = current, activeTime - startTime >= 1 else { return }
    _ = close(step, activeTime: activeTime)
    finished = true
  }

  func status(activeTime: TimeInterval, metrics: MetricsEngine) -> IntervalStatus? {
    guard let step = current else {
      guard let last = steps.last else { return nil }
      return IntervalStatus(
        step: last, index: steps.count, count: steps.count, remainingText: "Fertig",
        remainingUnit: "", progress: 1, target: nil, status: nil, value: nil, currentText: nil,
        next: nil,
        finished: true)
    }
    var remainingText = "Runde"
    var remainingUnit = ""
    var progress: Double?
    switch step.duration {
    case .time(let seconds):
      let done = activeTime - startTime
      remainingText = Format.duration(max(0, seconds - done).rounded(.up))
      progress = min(1, done / seconds)
    case .distance(let meters):
      let done = metrics.totalDistance - startDistance
      let left = Format.distance(max(0, meters - done))
      remainingText = left.text
      remainingUnit = left.unit
      progress = min(1, done / meters)
    case .calories(let kcal):
      let done = metrics.calories - startCalories
      remainingText = "\(Int(max(0, kcal - done)))"
      remainingUnit = "kcal"
      progress = min(1, done / kcal)
    case .heartRateBelow(let bpm):
      remainingText = "< \(Int(bpm))"
      remainingUnit = "bpm"
    case .heartRateAbove(let bpm):
      remainingText = "> \(Int(bpm))"
      remainingUnit = "bpm"
    case .lapButton:
      break
    }
    let value = step.target.flatMap { metrics.targetValue(for: $0.kind) }
    return IntervalStatus(
      step: step, index: index + 1, count: steps.count, remainingText: remainingText,
      remainingUnit: remainingUnit, progress: progress, target: step.target,
      status: step.target?.status(value), value: value, currentText: step.target?.format(value),
      next: steps[safe: index + 1], finished: false)
  }
}

extension Array {
  subscript(safe index: Int) -> Element? {
    indices.contains(index) ? self[index] : nil
  }
}
