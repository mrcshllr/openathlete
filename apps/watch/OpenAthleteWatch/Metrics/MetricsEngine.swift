import CoreLocation
import Foundation

/// Turns the sensors' samples into the figures of the data fields. Fed by
/// the workout manager as samples arrive, read once a second by `tick`.
/// Only active time counts: a pause stops time, distance and averages.
final class MetricsEngine {
  let sport: Sport
  var profile: AthleteProfile?
  /// Seconds of the rolling NGP (3, 5 or 10 minutes)
  let rollingWindow: Int

  private(set) var snapshot = MetricsSnapshot()

  // Latest values of the sensors
  private var heartRate: Double?
  private var power: Double?
  private var cyclingCadence: Double?
  private var builderDistance: Double = 0
  private var gpsDistance: Double = 0
  private var steps: Double?
  private var altitude: Double?
  private var lastLocation: CLLocation?

  // Per-second history, for windows over time and distance
  private struct Second {
    var activeTime: TimeInterval
    var distance: Double
    var altitude: Double?
    var steps: Double?
    var power: Double?
  }
  private var seconds: [Second] = []
  private let historyLength = 120

  // Running totals over active seconds
  private var totals = Totals()
  private var lapStart = Totals()
  private var lapStartTime: TimeInterval = 0

  private struct Totals {
    var activeTime: TimeInterval = 0
    var distance: Double = 0
    var ascent: Double = 0
    var descent: Double = 0
    var heartRateSum: Double = 0
    var heartRateCount: Double = 0
    var powerSum: Double = 0
    var powerCount: Double = 0
    var cadenceSum: Double = 0
    var cadenceCount: Double = 0
    /// Sums of the 30 s rolling graded speed to the 4th power, and their count
    var gradedFourth: Double = 0
    var gradedCount: Double = 0
    var powerFourth: Double = 0
    var powerFourthCount: Double = 0
    /// Seconds spent climbing, for the average rate of ascent
    var climbingTime: TimeInterval = 0
  }

  // Rolling windows of 30 s for NGP and NP
  private var gradedWindow: [Double] = []
  /// The 30 s means to the 4th power, one a second, for the rolling NGP
  private var gradedFourthHistory: [Double] = []
  private var powerWindow: [Double] = []

  // Ascent with a 2 m dead band, against the altimeter's noise
  private var altitudeReference: Double?
  private let altitudeBand = 2.0

  init(sport: Sport, profile: AthleteProfile?, rollingMinutes: Int = 5) {
    self.sport = sport
    self.profile = profile
    rollingWindow = max(3, rollingMinutes) * 60
  }

  // MARK: - Samples

  func addHeartRate(_ bpm: Double) { heartRate = bpm }
  func addPower(_ watts: Double) { power = watts }
  func addCyclingCadence(_ rpm: Double) { cyclingCadence = rpm }
  func setBuilderDistance(_ meters: Double) { builderDistance = meters }
  func setSteps(_ count: Double) { steps = count }
  func setCalories(_ kcal: Double) { snapshot.calories = kcal }
  func setStrideLength(_ meters: Double) { snapshot.strideLength = meters }
  func setGroundContactTime(_ ms: Double) { snapshot.groundContactTime = ms }
  func setVerticalOscillation(_ cm: Double) { snapshot.verticalOscillation = cm }

  /// A barometric altitude (absolute, or relative plus the GPS start)
  func setAltitude(_ meters: Double, counting: Bool) {
    altitude = meters
    guard let reference = altitudeReference else {
      altitudeReference = meters
      return
    }
    let change = meters - reference
    if change >= altitudeBand {
      if counting { totals.ascent += change }
      altitudeReference = meters
    } else if change <= -altitudeBand {
      if counting { totals.descent -= change }
      altitudeReference = meters
    }
  }

  /// A GPS fix good enough to keep: adds to the GPS distance while active
  func addLocation(_ location: CLLocation, counting: Bool) {
    defer { lastLocation = location }
    guard counting, let last = lastLocation else { return }
    let step = location.distance(from: last)
    // Jumps of a bad fix are dropped rather than added
    let elapsed = location.timestamp.timeIntervalSince(last.timestamp)
    if elapsed > 0, step / elapsed < 40 { gpsDistance += step }
  }

  // MARK: - Laps

  /// Closes the current lap at this second and starts the next one
  func newLap() {
    snapshot.lastLap = snapshot.lap
    snapshot.lapNumber += 1
    lapStart = totals
    lapStartTime = totals.activeTime
    snapshot.lap = LapMetrics(startActiveTime: totals.activeTime)
  }

  var lapDistance: Double { totals.distance - lapStart.distance }

  // MARK: - Once a second

  func tick(now: Date, activeTime: TimeInterval, elapsedTime: TimeInterval, isActive: Bool) {
    let advanced = max(0, activeTime - totals.activeTime)
    totals.activeTime = activeTime
    // Apple Health's distance where it measures one, the GPS's otherwise
    // (skiing has none before watchOS 11); never backwards
    let measured =
      sport.kind == .ski || builderDistance == 0
      ? max(builderDistance, gpsDistance) : builderDistance
    totals.distance = max(totals.distance, measured)

    if isActive, advanced > 0 {
      seconds.append(
        Second(
          activeTime: activeTime, distance: totals.distance, altitude: altitude, steps: steps,
          power: power))
      if seconds.count > historyLength { seconds.removeFirst(seconds.count - historyLength) }
      accumulate(advanced)
    }
    publish(now: now, activeTime: activeTime, elapsedTime: elapsedTime)
  }

  private func accumulate(_ dt: TimeInterval) {
    if let heartRate {
      totals.heartRateSum += heartRate * dt
      totals.heartRateCount += dt
    }
    if let power {
      totals.powerSum += power * dt
      totals.powerCount += dt
      push(&powerWindow, power)
      if powerWindow.count == 30 {
        let mean = powerWindow.reduce(0, +) / 30
        totals.powerFourth += pow(mean, 4) * dt
        totals.powerFourthCount += dt
      }
    }
    if let cadence = currentCadence(), cadence > 0 {
      totals.cadenceSum += cadence * dt
      totals.cadenceCount += dt
    }
    if let graded = gradeAdjustedSpeed() ?? currentSpeed() {
      push(&gradedWindow, graded)
      if gradedWindow.count == 30 {
        let mean = gradedWindow.reduce(0, +) / 30
        totals.gradedFourth += pow(mean, 4) * dt
        totals.gradedCount += dt
        gradedFourthHistory.append(pow(mean, 4))
        if gradedFourthHistory.count > rollingWindow {
          gradedFourthHistory.removeFirst(gradedFourthHistory.count - rollingWindow)
        }
      }
    }
    if let vertical = verticalSpeed(window: 15), vertical > 90 {
      totals.climbingTime += dt
    }
  }

  private func push(_ window: inout [Double], _ value: Double) {
    window.append(value)
    if window.count > 30 { window.removeFirst() }
  }

  // MARK: - Windows

  /// The second at least `seconds` of active time before the last one
  private func second(before window: TimeInterval) -> Second? {
    guard let last = seconds.last else { return nil }
    return seconds.last { last.activeTime - $0.activeTime >= window } ?? seconds.first
  }

  /// Speed over the last seconds of movement: 10 s on foot, 5 s on a bike
  func currentSpeed() -> Double? {
    guard let last = seconds.last,
      let first = second(before: sport.kind == .bike ? 5 : 10)
    else { return nil }
    let time = last.activeTime - first.activeTime
    guard time >= 3 else { return lastLocation.map { max(0, $0.speed) } }
    return max(0, (last.distance - first.distance) / time)
  }

  /// Rise over run across the last 20 to 50 m
  func currentGrade() -> Double? {
    guard let last = seconds.last, let altitudeNow = last.altitude else { return nil }
    let run = sport.kind == .bike ? 50.0 : 20.0
    guard
      let first = seconds.last(where: {
        last.distance - $0.distance >= run && last.activeTime - $0.activeTime <= 90
      }),
      let altitudeThen = first.altitude
    else { return nil }
    let distance = last.distance - first.distance
    guard distance > 0 else { return nil }
    return max(-0.6, min(0.6, (altitudeNow - altitudeThen) / distance))
  }

  /// Metabolic cost of running on a slope, J/kg/m (Minetti et al. 2002)
  static func runningCost(_ grade: Double) -> Double {
    let i = max(-0.45, min(0.45, grade))
    return 155.4 * pow(i, 5) - 30.4 * pow(i, 4) - 43.3 * pow(i, 3) + 46.3 * i * i + 19.5 * i + 3.6
  }

  /// The flat speed costing the same effort as the current one on its slope
  func gradeAdjustedSpeed() -> Double? {
    guard let speed = currentSpeed() else { return nil }
    guard let grade = currentGrade() else { return speed }
    return speed * Self.runningCost(grade) / Self.runningCost(0)
  }

  /// Meters an hour, over a window of active time
  func verticalSpeed(window: TimeInterval = 60) -> Double? {
    guard let last = seconds.last, let altitudeNow = last.altitude,
      let first = second(before: window), let altitudeThen = first.altitude
    else { return nil }
    let time = last.activeTime - first.activeTime
    guard time >= min(window, 10) else { return nil }
    return (altitudeNow - altitudeThen) / time * 3600
  }

  /// Steps a minute from Apple Health's step count, or the bike's sensor
  private func currentCadence() -> Double? {
    if sport.kind == .bike { return cyclingCadence }
    guard let last = seconds.last, let stepsNow = last.steps,
      let first = second(before: 10), let stepsThen = first.steps
    else { return nil }
    let time = last.activeTime - first.activeTime
    guard time >= 5 else { return nil }
    return max(0, (stepsNow - stepsThen) / time * 60)
  }

  private func power3s() -> Double? {
    let recent = seconds.suffix(3).compactMap(\.power)
    return recent.isEmpty ? nil : recent.reduce(0, +) / Double(recent.count)
  }

  // MARK: - Snapshot

  private func publish(now: Date, activeTime: TimeInterval, elapsedTime: TimeInterval) {
    var m = snapshot
    m.clock = now
    m.activeTime = activeTime
    m.elapsedTime = elapsedTime
    m.distance = totals.distance

    let speed = currentSpeed()
    m.speed = speed
    if let speed { m.maxSpeed = max(m.maxSpeed ?? 0, speed) }
    m.averageSpeed = activeTime > 10 ? totals.distance / activeTime : nil
    m.gradeAdjustedSpeed = gradeAdjustedSpeed()
    m.normalizedGradedSpeed =
      totals.gradedCount > 0 ? pow(totals.gradedFourth / totals.gradedCount, 0.25) : nil
    // The same calculation over the last minutes only; shown once a third
    // of the window is there
    m.rollingNormalizedGradedSpeed =
      gradedFourthHistory.count >= rollingWindow / 3
      ? pow(gradedFourthHistory.reduce(0, +) / Double(gradedFourthHistory.count), 0.25) : nil

    m.heartRate = heartRate
    m.averageHeartRate = average(totals.heartRateSum, totals.heartRateCount)
    if let heartRate { m.maxHeartRate = max(m.maxHeartRate ?? 0, heartRate) }
    m.heartRateZone = heartRate.flatMap { profile?.heartRateZone($0) }
    if let heartRate, let max = profile?.heartRateMax, max > 0 {
      m.heartRatePercentMax = heartRate / max * 100
    } else {
      m.heartRatePercentMax = nil
    }

    m.power = power
    m.power3s = power3s()
    m.averagePower = average(totals.powerSum, totals.powerCount)
    m.normalizedPower =
      totals.powerFourthCount > 0 ? pow(totals.powerFourth / totals.powerFourthCount, 0.25) : nil
    if let power { m.maxPower = max(m.maxPower ?? 0, power) }
    m.powerZone = (m.power3s ?? power).flatMap { profile?.powerZone($0) }

    m.cadence = currentCadence()
    m.averageCadence = average(totals.cadenceSum, totals.cadenceCount)

    m.altitude = altitude
    m.ascent = totals.ascent
    m.descent = totals.descent
    m.grade = currentGrade()
    m.verticalSpeed = verticalSpeed()
    m.averageAscentSpeed =
      totals.climbingTime > 30 ? totals.ascent / totals.climbingTime * 3600 : nil

    m.lap = lapMetrics()
    snapshot = m
  }

  private func lapMetrics() -> LapMetrics {
    let time = totals.activeTime - lapStart.activeTime
    let distance = totals.distance - lapStart.distance
    let ascent = totals.ascent - lapStart.ascent
    let climbing = totals.climbingTime - lapStart.climbingTime
    let gradedCount = totals.gradedCount - lapStart.gradedCount
    return LapMetrics(
      startActiveTime: lapStartTime,
      time: time,
      distance: distance,
      ascent: ascent,
      descent: totals.descent - lapStart.descent,
      averageSpeed: time > 3 ? distance / time : nil,
      averageHeartRate: average(
        totals.heartRateSum - lapStart.heartRateSum,
        totals.heartRateCount - lapStart.heartRateCount),
      averagePower: average(
        totals.powerSum - lapStart.powerSum, totals.powerCount - lapStart.powerCount),
      normalizedGradedSpeed: gradedCount > 0
        ? pow((totals.gradedFourth - lapStart.gradedFourth) / gradedCount, 0.25) : nil,
      averageAscentSpeed: climbing > 15 ? ascent / climbing * 3600 : nil)
  }

  private func average(_ sum: Double, _ count: Double) -> Double? {
    count > 0 ? sum / count : nil
  }

  // MARK: - Values for targets and alarms

  /// A step's target is read on a steadier value than the raw sample
  func targetValue(for kind: StepTarget.Kind) -> Double? {
    switch kind {
    case .heartRate: return heartRate
    case .power: return power3s() ?? power
    // Pace targets read the 10 s NGP, the same figure as the NGP field: a
    // hill does not throw the athlete out of the target
    case .pace: return gradeAdjustedSpeed()
    case .speed: return currentSpeed()
    case .cadence: return currentCadence()
    }
  }

  var currentHeartRate: Double? { heartRate }
  var totalDistance: Double { totals.distance }
  var calories: Double { snapshot.calories ?? 0 }
}
